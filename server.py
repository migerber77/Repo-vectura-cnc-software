#!/usr/bin/env python3
"""Vectura CNC Software: Web-Steuerung für GRBL-Fräsen (z. B. TTC3018 Pro) auf dem Raspberry Pi.

Läuft ohne Docker und ohne Fremdbibliotheken für den Server (Python 3.9+).
Für das CAM-Modul werden python3-pil, python3-numpy und python3-fonttools benötigt,
für die USB-Webcam zusätzlich ffmpeg.

Benutzer verwalten ohne Browser (z. B. Passwort vergessen):
    python3 server.py users | useradd NAME ROLLE | passwd NAME | setrole NAME ROLLE | userdel NAME
"""
import asyncio
import base64
import contextvars
import copy
import getpass
import hashlib
import json
import os
import re
import ssl
import struct
import sys
import time
from pathlib import Path
from urllib.parse import unquote, urlsplit

import auth
import camera as camera_mod
import gcode_utils
import grbl
import heightmap
import fixtures
import assistant
import notify
import shop as shop_mod
import updater

APP_DIR = Path(__file__).resolve().parent
WEB_DIR = APP_DIR / "web"

DEFAULT_CONFIG = {
    "host": "0.0.0.0",
    "port": 8080,
    "serial": {"port": "auto", "baud": 115200, "protocol": "grbl", "auto_connect": True},
    "data_dir": "data",
    "camera_url": "",
    "update_url": "",
    "https": {"enabled": False, "port": 8443, "domain": "", "redirect": True,
              "cert": "data/tls/fullchain.pem", "key": "data/tls/privkey.pem"},
    "camera": {"enabled": True, "device": "auto", "size": "640x480", "fps": 15, "format": "auto", "command": ""},
    "machine": {
        "name": "TTC3018 Pro",
        "x": 300, "y": 180, "z": 45,
        "rapid": 1000,
        "spindle_max": 1000,
        "rpm_max": 8000,
        "jog_feed": 800,
        "origin": "free",
    },
    "preflight": True,
    "fixtures": [],
    "assistant": {"ai_key": "", "ai_model": ""},
    "notify": notify.DEFAULT,
    "cam_defaults": {
        "tool": "mill", "depth": 0.3, "pass_depth": 0.15, "feed": 300, "plunge": 100,
        "safe_z": 3, "clear_z": 0.5, "spindle": 1000, "tool_dia": 0.4, "stepover": 40,
        "power": 500, "passes": 1,
    },
}

MAX_BODY = 25 * 1024 * 1024
MIME = {".html": "text/html; charset=utf-8", ".js": "application/javascript; charset=utf-8",
        ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml",
        ".png": "image/png", ".ico": "image/x-icon"}
SAFE_DOLLAR = re.compile(r"^\$(\$|G|#|I|C|X|H|J=.*)$", re.I)   # $-Befehle, die auch Bediener senden dürfen


class HttpError(Exception):
    def __init__(self, status, msg):
        super().__init__(msg)
        self.status = status
        self.msg = msg


def deep_merge(a, b):
    out = copy.deepcopy(a)
    for k, v in (b or {}).items():
        if isinstance(v, dict) and isinstance(out.get(k), dict):
            out[k] = deep_merge(out[k], v)
        else:
            out[k] = v
    return out


def load_config(path):
    path = Path(path)
    cfg = copy.deepcopy(DEFAULT_CONFIG)
    if path.exists():
        try:
            cfg = deep_merge(DEFAULT_CONFIG, json.loads(path.read_text("utf-8")))
        except Exception as e:
            print("config.json fehlerhaft, Standardwerte werden verwendet:", e, file=sys.stderr)
    cfg.pop("auth", None)     # alter Basic-Auth-Eintrag, ersetzt durch Benutzerverwaltung
    m = cfg.get("machine", {})
    if m.get("name") == "TTC3018 Pro" and m.get("rpm_max") == 10000:
        m["rpm_max"] = 8000   # alter Vorgabewert, die TTC3018 Pro dreht maximal 8000 U/min
    return cfg


class App:
    def __init__(self, config_path):
        self.config_path = Path(config_path)
        self.config = load_config(self.config_path)
        d = Path(self.config["data_dir"])
        self.data_dir = d if d.is_absolute() else APP_DIR / d
        self.jobs_dir = self.data_dir / "jobs"
        self.jobs_dir.mkdir(parents=True, exist_ok=True)
        self.users = auth.Users(self.data_dir)
        self.limiter = auth.Limiter()
        self.audit = auth.Audit(self.data_dir)
        self.camera = camera_mod.Camera(lambda: self.config.get("camera"))
        self.clients = set()
        self.loop = None
        self.grbl = None
        self.preview = None
        self.user_disconnected = False
        self.shop = shop_mod.Shop(str(self.data_dir / "shop.json"))
        self.hm_dir = self.data_dir / "heightmaps"
        self.hm_dir.mkdir(parents=True, exist_ok=True)
        self.hm_status = {"running": False, "done": 0, "total": 0, "error": "", "name": ""}
        self.hm_stop = False
        self._estop_seen = False
        self._maint_told = set()

    def save_config(self):
        self.config_path.write_text(json.dumps(self.config, indent=2, ensure_ascii=False), "utf-8")

    # ------------------------------------------------------------ Broadcast
    def emit(self, type_, **data):
        msg = json.dumps(dict(data, type=type_), ensure_ascii=False)
        frame = ws_frame(msg.encode())
        dead = []
        for c in self.clients:
            tr = c.transport
            if tr is None or tr.is_closing() or tr.get_write_buffer_size() > 2_000_000:
                dead.append(c)
                continue
            c.write(frame)
        for c in dead:
            self.clients.discard(c)
            c.close()
        try:
            self._after_emit(type_, data)
        except Exception as e:          # Meldungen dürfen den Betrieb nie stören
            print("Hook-Fehler:", e, file=sys.stderr)

    def _log(self, text):
        self.emit("line", dir="err", text=text)

    def _after_emit(self, type_, d):
        cfg = self.config.get("notify", {})
        if type_ == "job" and d.get("state") in ("done", "error", "stopped"):
            j = self.grbl.job if self.grbl else None
            if j is not None and not getattr(j, "booked", False) and j.t0:
                j.booked = True
                frac = 1.0 if d["state"] == "done" else (j.acked / float(j.total) if j.total else 0.0)
                alert = self.shop.add_job(j.name, max(0.0, (j.t_end or time.time()) - j.t0), d["state"], d.get("user", ""),
                                          float((j.info or {}).get("length", 0) or 0), frac)
                if alert:
                    self._log(alert)
                if d["state"] == "done":
                    notify.fire(cfg, "done", "Auftrag «%s» ist fertig (%s Min.)." % (j.name, round(d["elapsed"] / 60.0, 1)), self._log)
                elif d["state"] == "error":
                    notify.fire(cfg, "error", "Auftrag «%s» wurde abgebrochen: %s" % (j.name, d.get("msg", "")), self._log)
                for m in self.shop.due():
                    if m["id"] not in self._maint_told:
                        self._maint_told.add(m["id"])
                        notify.fire(cfg, "maint", "Wartung fällig: %s" % m["name"], self._log)
        elif type_ == "alarm":
            notify.fire(cfg, "alarm", "Alarm: %s" % d.get("text", ""), self._log)
        elif type_ == "conn":
            if d.get("estop") and not self._estop_seen:
                notify.fire(cfg, "estop", "NOT-HALT wurde ausgelöst.", self._log)
            self._estop_seen = bool(d.get("estop"))

    def notify_user(self, name, type_, close=False):
        frame = ws_frame(json.dumps({"type": type_}).encode())
        for c in list(self.clients):
            if c.user.lower() == name.lower():
                c.write(frame)
                if close:
                    c.write(ws_frame(b"", 8))
                    c.close()
                    self.clients.discard(c)

    # ---------------------------------------------------------- Dateien
    @staticmethod
    def safe_name(name):
        name = os.path.basename(unquote(name)).strip()
        name = re.sub(r"[^\w .\-]", "_", name, flags=re.UNICODE)
        if not name or name.startswith("."):
            raise ValueError("Ungültiger Dateiname")
        if not re.search(r"\.(nc|gcode|gc|ngc|tap|txt|cnc)$", name, re.I):
            name += ".nc"
        return name[:80]

    def list_files(self):
        out = []
        for p in sorted(self.jobs_dir.iterdir(), key=lambda q: q.stat().st_mtime, reverse=True):
            if p.is_file():
                st = p.stat()
                out.append({"name": p.name, "size": st.st_size, "mtime": int(st.st_mtime)})
        return out

    def assistant_context(self):
        g = self.grbl
        j = g.job.summary() if g.job else {}
        return {"conn": bool(g.connected and g.ready), "state": (g.status or {}).get("state", ""), "alarm": getattr(g, "last_alarm", 0),
                "estop": g.estopped, "job": j, "maint_due": [m["name"] for m in self.shop.due()],
                "tool": self.shop.tool_name(self.shop.d.get("active_tool", "")), "origin": self.config["machine"].get("origin", "free")}

    def tool_radius(self):
        t = None
        for x in self.shop.d.get("tools", []):
            if x["id"] == self.shop.d.get("active_tool"):
                t = x
        d = t["dia"] if t else float(self.config.get("cam_defaults", {}).get("tool_dia", 1.0))
        return max(0.2, d / 2.0)

    def collisions(self, segs, tool_r=None):
        return fixtures.check(segs, self.config.get("fixtures", []), self.tool_radius() if tool_r is None else tool_r)

    def load_job(self, name, text):
        lines, warns = gcode_utils.clean_gcode(text)
        rapid = float(self.config["machine"].get("rapid", 1000))
        info = gcode_utils.analyze(lines, rapid=rapid)
        cum = info.pop("cum")
        segs = info.pop("segs")
        self.preview = {"name": name, "segs": segs, "bbox": info["bbox"], "nseg": info["nseg"]}
        job = grbl.Job(name, lines, cum, info)
        self.grbl.job_load(job)
        m = self.config["machine"]
        bb = info["bbox"]
        if bb[3] - bb[0] > m["x"] + 0.01 or bb[4] - bb[1] > m["y"] + 0.01 or bb[2] < -m["z"]:
            warns.append("Der Auftrag ist grösser als der Arbeitsbereich der Maschine (%s x %s x %s mm)."
                         % (m["x"], m["y"], m["z"]))
        if info.pop("warn_nofeed", False):
            warns.append("Kein Vorschub (F) im G-Code gesetzt.")
        names, _pts = self.collisions(segs)
        if names:
            warns.append(fixtures.message(names))
        return dict(info, name=name, warnings=warns)


# ======================================================================
# WebSocket-Hilfen
# ======================================================================
def ws_frame(payload, opcode=1):
    n = len(payload)
    if n < 126:
        head = bytes([0x80 | opcode, n])
    elif n < 65536:
        head = bytes([0x80 | opcode, 126]) + struct.pack(">H", n)
    else:
        head = bytes([0x80 | opcode, 127]) + struct.pack(">Q", n)
    return head + payload


async def ws_read(reader):
    msg = b""
    first_op = None
    while True:
        h = await reader.readexactly(2)
        fin = h[0] & 0x80
        op = h[0] & 0x0F
        masked = h[1] & 0x80
        ln = h[1] & 0x7F
        if ln == 126:
            ln = struct.unpack(">H", await reader.readexactly(2))[0]
        elif ln == 127:
            ln = struct.unpack(">Q", await reader.readexactly(8))[0]
        if ln > 4 * 1024 * 1024:
            raise ConnectionError("Nachricht zu gross")
        mask = await reader.readexactly(4) if masked else None
        data = await reader.readexactly(ln) if ln else b""
        if mask and ln:
            m = (mask * (ln // 4 + 1))[:ln]
            data = (int.from_bytes(data, "big") ^ int.from_bytes(m, "big")).to_bytes(ln, "big")
        if op >= 8:
            return op, data
        if first_op is None:
            first_op = op
        msg += data
        if fin:
            return first_op, msg


class Client:
    def __init__(self, reader, writer, user):
        self.reader = reader
        self.writer = writer
        self.transport = writer.transport
        self.user = user["name"]
        self.ver = user.get("ver", 1)

    def write(self, data):
        try:
            self.writer.write(data)
        except Exception:
            pass

    def close(self):
        try:
            self.writer.close()
        except Exception:
            pass


# ======================================================================
# HTTP
# ======================================================================
STATUS_TEXT = {200: "OK", 204: "No Content", 400: "Bad Request", 401: "Unauthorized", 403: "Forbidden",
               404: "Not Found", 405: "Method Not Allowed", 409: "Conflict", 413: "Payload Too Large", 502: "Bad Gateway",
               429: "Too Many Requests", 500: "Internal Server Error", 503: "Service Unavailable"}


def http_response(status, body=b"", ctype="text/plain; charset=utf-8", headers=None):
    if isinstance(body, str):
        body = body.encode()
    h = [f"HTTP/1.1 {status} {STATUS_TEXT.get(status, '')}", f"Content-Type: {ctype}",
         f"Content-Length: {len(body)}", "Connection: close", "Cache-Control: no-store"]
    for k, v in (headers or {}).items():
        h.append(f"{k}: {v}")
    return ("\r\n".join(h) + "\r\n\r\n").encode() + body


def jresp(obj, status=200, headers=None):
    return http_response(status, json.dumps(obj, ensure_ascii=False), "application/json; charset=utf-8", headers)


IS_TLS = contextvars.ContextVar("is_tls", default=False)


def cookie(token, max_age=None):
    c = f"{auth.COOKIE}={token}; Path=/; HttpOnly; SameSite=Strict"
    if IS_TLS.get():
        c += "; Secure"
    if max_age is not None:
        c += f"; Max-Age={max_age}"
    return {"Set-Cookie": c}


def need(user, role="viewer"):
    if not user:
        raise HttpError(401, "Bitte anmelden")
    if auth.RANK[user["role"]] < auth.RANK[role]:
        raise HttpError(403, "Dafür fehlt dir die Berechtigung")


def jbody(body):
    try:
        d = json.loads(body or b"{}")
    except ValueError:
        raise HttpError(400, "Ungültige Anfrage")
    if not isinstance(d, dict):
        raise HttpError(400, "Ungültige Anfrage")
    return d


async def handle(app, reader, writer):
    peer = writer.get_extra_info("peername")
    ip = peer[0] if peer else "?"
    try:
        try:
            head = await asyncio.wait_for(reader.readuntil(b"\r\n\r\n"), 15)
        except (asyncio.IncompleteReadError, asyncio.LimitOverrunError, asyncio.TimeoutError):
            return
        lines = head.decode("latin-1").split("\r\n")
        try:
            method, target, _ = lines[0].split(" ", 2)
        except ValueError:
            return
        headers = {}
        for ln in lines[1:]:
            if ":" in ln:
                k, v = ln.split(":", 1)
                headers[k.strip().lower()] = v.strip()
        url = urlsplit(target)
        path = url.path
        user = app.users.from_headers(headers)
        tls = writer.get_extra_info("ssl_object") is not None or headers.get("x-forwarded-proto", "") == "https"
        IS_TLS.set(tls)
        red = https_redirect(app, tls, headers, target)
        if red:
            writer.write(http_response(301, "Weiter zu HTTPS", headers={"Location": red}))
            await writer.drain()
            return

        if headers.get("upgrade", "").lower() == "websocket" and path == "/ws":
            origin = headers.get("origin")
            if origin and urlsplit(origin).netloc != headers.get("host"):
                writer.write(http_response(403, "Falscher Ursprung"))
            elif not user:
                writer.write(http_response(401, "Bitte anmelden"))
            else:
                await handle_ws(app, reader, writer, headers, user)
                return
            await writer.drain()
            return
        if path in ("/camera/stream", "/camera/snapshot.jpg"):
            try:
                need(user, "viewer")
            except HttpError as e:
                writer.write(http_response(e.status, e.msg))
                await writer.drain()
                return
            if path == "/camera/stream":
                await serve_camera_stream(app, writer)
            else:
                fr = await app.camera.snapshot()
                if fr:
                    writer.write(http_response(200, fr, "image/jpeg"))
                else:
                    writer.write(http_response(503, app.camera.error or "Kein Bild"))
                await writer.drain()
            return

        body = b""
        n = int(headers.get("content-length", "0") or 0)
        if n > MAX_BODY:
            writer.write(http_response(413, "Zu gross"))
            await writer.drain()
            return
        if n:
            body = await asyncio.wait_for(reader.readexactly(n), 120)
        resp = await route(app, method, path, body, user, ip, headers)
        writer.write(resp)
        await writer.drain()
    except (ConnectionError, asyncio.IncompleteReadError, asyncio.TimeoutError):
        pass
    except Exception as e:
        print("HTTP-Fehler:", repr(e), file=sys.stderr)
        try:
            writer.write(http_response(500, "Interner Fehler: %s" % e))
            await writer.drain()
        except Exception:
            pass
    finally:
        try:
            writer.close()
        except Exception:
            pass


async def serve_camera_stream(app, writer):
    cam = app.camera
    q = await cam.subscribe()
    try:
        writer.write(b"HTTP/1.1 200 OK\r\nContent-Type: multipart/x-mixed-replace; boundary=frame\r\n"
                     b"Cache-Control: no-store\r\nConnection: close\r\n\r\n")
        await writer.drain()
        while True:
            frame = await asyncio.wait_for(q.get(), 15)
            writer.write(b"--frame\r\nContent-Type: image/jpeg\r\nContent-Length: %d\r\n\r\n" % len(frame)
                         + frame + b"\r\n")
            await asyncio.wait_for(writer.drain(), 10)
    except (ConnectionError, asyncio.TimeoutError, OSError):
        pass
    finally:
        cam.unsubscribe(q)


async def route(app, method, path, body, user, ip, headers):
    if path.startswith("/api/"):
        try:
            return await api(app, method, path[5:], body, user, ip)
        except HttpError as e:
            return jresp({"error": e.msg}, e.status)
        except auth.AuthError as e:
            return jresp({"error": str(e)}, 400)
        except (ValueError, gcode_utils.GcodeError) as e:
            return jresp({"error": str(e)}, 400)
        except RuntimeError as e:
            return jresp({"error": str(e)}, 409)
    if method != "GET":
        return http_response(405, "Nicht erlaubt")
    if path == "/favicon.ico":
        return http_response(204)
    if path == "/":
        path = "/index.html"
    f = (WEB_DIR / path.lstrip("/")).resolve()
    if WEB_DIR.resolve() not in f.parents or not f.is_file():
        return http_response(404, "Nicht gefunden")
    return http_response(200, f.read_bytes(), MIME.get(f.suffix.lower(), "application/octet-stream"))


def public_config(app):
    c = app.config
    return {"version": updater.current_version(), "machine": c["machine"], "cam_defaults": c["cam_defaults"], "camera_url": c.get("camera_url", ""),
            "camera": {k: c["camera"].get(k) for k in ("enabled", "device", "size", "fps", "format", "command")},
            "serial": c["serial"], "preflight": c.get("preflight", True), "fixtures": c.get("fixtures", []),
            "notify": notify.public(c.get("notify", notify.DEFAULT)),
            "assistant": {"ai": bool(c.get("assistant", {}).get("ai_key")), "ai_model": c.get("assistant", {}).get("ai_model", "")}}


def whoami(user):
    return {"name": user["name"], "role": user["role"]} if user else None


async def api(app, method, p, body, user, ip):
    g = app.grbl
    loop = asyncio.get_running_loop()

    # Status für das kleine Fräsen-Display (tools/status_display.py): nur vom Gerät selbst, ohne Anmeldung
    if p == "display" and method == "GET" and ip in ("127.0.0.1", "::1"):
        st = g.status or {}
        return jresp({"version": updater.current_version(), "conn": g.public_state(), "state": st.get("state", ""),
                      "wpos": st.get("wpos"), "mpos": st.get("mpos"), "feed": st.get("feed"), "spindle": st.get("spindle"),
                      "job": g.job.summary() if g.job else None})

    # ---------------------------------------------------------- Anmeldung
    if p == "auth/state":
        return jresp({"setup_needed": app.users.empty, "user": whoami(user)})
    if p == "auth/setup" and method == "POST":
        if not app.users.empty:
            raise HttpError(403, "Die Ersteinrichtung ist bereits erfolgt")
        req = jbody(body)
        await loop.run_in_executor(None, app.users.create, req.get("user"), req.get("password"), "admin")
        u = app.users.get(req.get("user", "").strip())
        tok, age = app.users.make_token(u, False)
        app.audit.log(u["name"], "Ersteinrichtung: Admin angelegt (%s)" % ip)
        return jresp({"user": whoami(u)}, headers=cookie(tok, age))
    if p == "auth/login" and method == "POST":
        req = jbody(body)
        try:
            app.limiter.check(ip)
        except auth.AuthError as e:
            raise HttpError(429, str(e))
        u = await loop.run_in_executor(None, app.users.verify, req.get("user"), req.get("password"))
        if not u:
            app.limiter.fail(ip)
            app.audit.log(str(req.get("user", ""))[:32], "Anmeldung fehlgeschlagen (%s)" % ip)
            raise HttpError(401, "Benutzername oder Passwort falsch")
        app.limiter.ok(ip)
        tok, age = app.users.make_token(u, bool(req.get("remember")))
        app.audit.log(u["name"], "Angemeldet (%s)" % ip)
        return jresp({"user": whoami(u)}, headers=cookie(tok, age if age else None))
    if p == "auth/logout" and method == "POST":
        if user:
            app.audit.log(user["name"], "Abgemeldet")
        return jresp({"ok": True}, headers=cookie("", 0))
    if p == "auth/password" and method == "POST":
        need(user)
        req = jbody(body)
        if not await loop.run_in_executor(None, app.users.verify, user["name"], req.get("old")):
            raise HttpError(400, "Das aktuelle Passwort stimmt nicht")
        await loop.run_in_executor(None, app.users.set_password, user["name"], req.get("new"))
        u = app.users.get(user["name"])
        tok, age = app.users.make_token(u, False)
        app.audit.log(user["name"], "Eigenes Passwort geändert")
        return jresp({"ok": True}, headers=cookie(tok, age))

    # ------------------------------------------------------------ Benutzer
    if p == "users" and method == "GET":
        need(user, "admin")
        return jresp({"users": app.users.public(), "roles": list(auth.ROLES)})
    if p == "users" and method == "POST":
        need(user, "admin")
        req = jbody(body)
        await loop.run_in_executor(None, app.users.create, req.get("name"), req.get("password"), req.get("role"))
        app.audit.log(user["name"], "Benutzer angelegt: %s (%s)" % (req.get("name"), req.get("role")))
        return jresp({"ok": True})
    if p.startswith("users/"):
        need(user, "admin")
        name = unquote(p[6:])
        if method == "PUT":
            req = jbody(body)
            if "role" in req:
                app.users.set_role(name, req["role"])
                app.audit.log(user["name"], "Rolle von %s -> %s" % (name, req["role"]))
                app.notify_user(name, "role_changed")
            if req.get("password"):
                await loop.run_in_executor(None, app.users.set_password, name, req["password"])
                app.audit.log(user["name"], "Passwort von %s gesetzt" % name)
                app.notify_user(name, "auth_lost", close=True)
            return jresp({"ok": True})
        if method == "DELETE":
            app.users.delete(name)
            app.audit.log(user["name"], "Benutzer gelöscht: %s" % name)
            app.notify_user(name, "auth_lost", close=True)
            return jresp({"ok": True})
    if p == "audit":
        need(user, "admin")
        return jresp({"audit": app.audit.tail(200)})

    # ------------------------------------------------------------ Update
    if p.startswith("update/"):
        need(user, "admin")
        sub = p[7:]
        if sub == "info":
            return jresp({"version": updater.current_version(), "url": app.config.get("update_url", ""), "default_url": DEFAULT_UPDATE_URL,
                          "backups": updater.list_backups(app.data_dir), "busy": bool(g.job and g.job.state in ("running", "paused"))})
        if method != "POST":
            raise HttpError(405, "Nicht erlaubt")
        if sub in ("upload", "url", "rollback") and g.job and g.job.state in ("running", "paused"):
            raise HttpError(409, "Während eines Auftrags wird nicht aktualisiert.")
        if sub == "upload":
            data = body
        elif sub in ("url", "check"):
            url = update_url(app)
            if not re.match(r"^https?://", url):
                raise HttpError(400, "Keine Update-Adresse eingetragen (https://…zip).")
            data = await loop.run_in_executor(None, download, url)
        elif sub == "rollback":
            name = os.path.basename(str(jbody(body).get("name", "")))
            f = app.data_dir / "backup" / name
            if not re.match(r"^backup-[\w.\-]+\.zip$", name) or not f.is_file():
                raise HttpError(404, "Sicherung nicht gefunden")
            data = f.read_bytes()
        else:
            raise HttpError(404, "Unbekannte API")
        try:
            if sub == "check":
                new = updater.peek_version(data)
                cur = updater.current_version()
                return jresp({"current": cur, "available": new, "newer": ver_key(new) > ver_key(cur), "source": url})
            res = await loop.run_in_executor(None, updater.apply_zip, data, updater.APP_DIR, app.data_dir)
        except updater.UpdateError as e:
            raise HttpError(400, str(e))
        app.audit.log(user["name"], "Software-Update %s -> %s (%s, %d Dateien)" % (res["old"], res["new"], sub, res["files"]))
        loop.call_later(0.7, restart_now, app)
        return jresp(dict(res, restarting=True))

    if p.startswith("https/"):
        need(user, "admin")
        hc = app.config.get("https", {})
        cert, key = tls_paths(app)
        if p == "https/info":
            return jresp({"enabled": bool(hc.get("enabled")), "active": bool(getattr(app, "tls_active", False)),
                          "port": int(hc.get("port", 8443)), "domain": hc.get("domain", ""),
                          "redirect": bool(hc.get("redirect", True)), "cert_found": cert.is_file() and key.is_file(),
                          "expires": cert_expiry(app), "cert_path": str(cert)})
        if p == "https/save" and method == "POST":
            req = jbody(body)
            dom = str(req.get("domain", "")).strip().lower()
            if dom and not re.match(r"^[a-z0-9]([a-z0-9.\-]*[a-z0-9])?$", dom):
                raise HttpError(400, "Ungültiger Domainname")
            try:
                port = int(fnum(req.get("port", 8443), 1, 65535))
            except (ValueError, TypeError):
                raise HttpError(400, "Ungültiger Port")
            if port == int(app.config.get("port", 8080)):
                raise HttpError(400, "Der HTTPS-Port muss sich vom HTTP-Port unterscheiden")
            if req.get("enabled") and not (cert.is_file() and key.is_file()):
                raise HttpError(400, "Zertifikat nicht gefunden (%s). Zuerst tools/https-setup.sh ausführen." % cert)
            app.config["https"] = dict(hc, enabled=bool(req.get("enabled")), port=port, domain=dom,
                                       redirect=bool(req.get("redirect", True)))
            app.save_config()
            app.audit.log(user["name"], "HTTPS-Einstellungen gespeichert (%s)" % ("an" if req.get("enabled") else "aus"))
            loop.call_later(0.7, restart_now, app)
            return jresp({"ok": True, "restarting": True})
        raise HttpError(404, "Unbekannte API")

    # --------------------------------------------------------------- Rest
    need(user, "viewer")
    if p == "state" and method == "GET":
        return jresp(dict(public_config(app), ports=grbl.list_ports(), **g.snapshot(),
                          settings=g.settings, parser=g.parser, offsets=g.offsets, user=whoami(user)))
    if p == "ports":
        return jresp({"ports": grbl.list_ports()})
    if p == "fonts":
        import cam
        return jresp({"fonts": cam.ui_font_names()})
    if p == "camera/status":
        return jresp(app.camera.status())
    if p == "files" and method == "GET":
        return jresp({"files": app.list_files()})
    if p.startswith("files/"):
        name = app.safe_name(p[6:])
        f = app.jobs_dir / name
        if method == "GET":
            if not f.is_file():
                return http_response(404, "Nicht gefunden")
            return http_response(200, f.read_bytes(), "text/plain; charset=utf-8",
                                 {"Content-Disposition": f'attachment; filename="{name}"'})
        need(user, "operator")
        if method in ("POST", "PUT"):
            text = body.decode("utf-8", "replace")
            gcode_utils.clean_gcode(text)
            f.write_bytes(body)
            app.audit.log(user["name"], "Datei gespeichert: %s" % name)
            return jresp({"ok": True, "name": name})
        if method == "DELETE":
            if f.is_file():
                f.unlink()
                app.audit.log(user["name"], "Datei gelöscht: %s" % name)
            return jresp({"ok": True})
    if p == "job/preview":
        return jresp(app.preview or {"segs": [], "bbox": [0] * 6, "name": ""})
    if p == "job/load" and method == "POST":
        need(user, "operator")
        req = jbody(body)
        if "gcode" in req:
            name = app.safe_name(req.get("name") or "cam.nc")
            info = app.load_job(name, req["gcode"])
        else:
            name = app.safe_name(req.get("name", ""))
            f = app.jobs_dir / name
            if not f.is_file():
                return jresp({"error": "Datei nicht gefunden"}, 404)
            info = app.load_job(name, f.read_text("utf-8", "replace"))
        app.audit.log(user["name"], "Auftrag geladen: %s" % name)
        return jresp(info)
    if p == "geom" and method == "POST":           # Boolesche Operationen, Versatz, Ecken runden/fasen
        need(user, "viewer")
        import geom
        try:
            return jresp(geom.run(jbody(body)))
        except (ValueError, TypeError, KeyError, ZeroDivisionError) as e:
            raise HttpError(400, str(e) or "Berechnung nicht möglich")
    if p == "textpath" and method == "POST":      # Umrisse eines Textes (für die Vorschau mit der echten Schrift)
        need(user, "viewer")
        import shapes
        sh = jbody(body)
        if not isinstance(sh, dict):
            return jresp({"error": "Ungültig"}, 400)
        sh = dict(sh, type="text", op="on")
        w = []
        try:
            _op, paths = shapes.build(sh, 0.0, False, w, 0)
        except Exception as e:
            return jresp({"error": str(e)}, 400)
        out = [[[round(float(x), 3), round(float(y), 3)] for x, y in q["pts"]] + ([] if not q.get("closed") else []) for q in paths[:2000]]
        return jresp({"paths": out, "closed": [bool(q.get("closed")) for q in paths[:2000]], "warnings": w})
    if p == "cam" and method == "POST":
        need(user, "operator")
        if g.job and g.job.state in ("running", "paused"):
            return jresp({"error": "Während eines Auftrags wird nicht gerechnet, damit der Vorschub nicht ruckelt."}, 409)
        import cam
        req = jbody(body)
        kind = req.pop("kind", "")
        try:
            gcode, warns = await loop.run_in_executor(None, cam.generate, kind, req)
        except cam.CamError as e:
            return jresp({"error": str(e)}, 400)
        lines, w2 = gcode_utils.clean_gcode(gcode)
        info = await loop.run_in_executor(None, lambda: gcode_utils.analyze(
            lines, rapid=float(app.config["machine"].get("rapid", 1000))))
        info.pop("cum", None)
        m = app.config["machine"]
        bb = info["bbox"]
        if bb[3] - bb[0] > m["x"] + 0.01 or bb[4] - bb[1] > m["y"] + 0.01:
            warns.append("Das Design ist grösser als der Arbeitsbereich (%s x %s mm)." % (m["x"], m["y"]))
        trad = max(0.2, float(req.get("tool_dia") or 1.0) / 2.0) if req.get("tool") != "laser" else 0.0
        cn, cpts = app.collisions(info["segs"], trad)
        if cn:
            warns.append(fixtures.message(cn))
        return jresp({"gcode": gcode, "info": info, "warnings": warns + w2, "collisions": cpts})
    if p == "draw/svg" and method == "POST":
        need(user, "operator")
        import cam
        req = jbody(body)
        try:
            raw = cam._file(req)
            paths, unsup = await loop.run_in_executor(None, cam.svg_paths, raw, cam.P({"width": req.get("width", 0)}))
        except cam.CamError as e:
            return jresp({"error": str(e)}, 400)
        mx, my, _, _ = cam.paths_bbox(paths)
        total = 0
        out = []
        for q in paths:
            pts = [[round(x - mx, 3), round(y - my, 3)] for x, y in q["pts"]]
            if q["closed"] and len(pts) > 1 and pts[0] == pts[-1]:
                pts.pop()
            total += len(pts)
            if total > 60000:
                return jresp({"error": "Das SVG ist zu komplex (über 60 000 Punkte)."}, 400)
            out.append({"pts": pts, "closed": q["closed"]})
        return jresp({"paths": out, "unsupported": unsup})
    if p == "drawings" and method == "GET":
        d = app.data_dir / "drawings"
        files = []
        if d.is_dir():
            for f in sorted(d.glob("*.json"), key=lambda q: q.stat().st_mtime, reverse=True):
                files.append({"name": f.stem, "size": f.stat().st_size, "mtime": int(f.stat().st_mtime)})
        return jresp({"drawings": files})
    if p.startswith("drawings/"):
        name = re.sub(r"[^\w .\-]", "_", os.path.basename(unquote(p[9:])), flags=re.UNICODE).strip(" .")[:60]
        if name.lower().endswith(".json"):
            name = name[:-5]
        if not name:
            raise HttpError(400, "Ungültiger Name")
        f = app.data_dir / "drawings" / (name + ".json")
        if method == "GET":
            if not f.is_file():
                raise HttpError(404, "Zeichnung nicht gefunden")
            return http_response(200, f.read_bytes(), "application/json; charset=utf-8")
        need(user, "operator")
        if method in ("POST", "PUT"):
            d = jbody(body)
            if not isinstance(d.get("shapes"), list) or len(d["shapes"]) > 5000:
                raise HttpError(400, "Ungültige Zeichnung")
            f.parent.mkdir(exist_ok=True)
            f.write_bytes(body)
            app.audit.log(user["name"], "Zeichnung gespeichert: %s" % name)
            return jresp({"ok": True, "name": name})
        if method == "DELETE":
            if f.is_file():
                f.unlink()
                app.audit.log(user["name"], "Zeichnung gelöscht: %s" % name)
            return jresp({"ok": True})
    if p == "templates" and method == "GET":
        d = app.data_dir / "templates"
        files = []
        if d.is_dir():
            for f in sorted(d.glob("*.json"), key=lambda q: q.stat().st_mtime, reverse=True):
                files.append({"name": f.stem, "size": f.stat().st_size, "mtime": int(f.stat().st_mtime)})
        return jresp({"templates": files})
    if p.startswith("templates/"):
        name = re.sub(r"[^\w .\-]", "_", os.path.basename(unquote(p[10:])), flags=re.UNICODE).strip(" .")[:60]
        if name.lower().endswith(".json"):
            name = name[:-5]
        if not name:
            raise HttpError(400, "Ungültiger Name")
        f = app.data_dir / "templates" / (name + ".json")
        if method == "GET":
            if not f.is_file():
                raise HttpError(404, "Vorlage nicht gefunden")
            return http_response(200, f.read_bytes(), "application/json; charset=utf-8")
        need(user, "operator")
        if method in ("POST", "PUT"):
            d = jbody(body)
            if not isinstance(d.get("shapes"), list) or len(d["shapes"]) > 5000:
                raise HttpError(400, "Ungültige Vorlage")
            f.parent.mkdir(exist_ok=True)
            f.write_bytes(body)
            app.audit.log(user["name"], "Vorlage gespeichert: %s" % name)
            return jresp({"ok": True, "name": name})
        if method == "DELETE":
            if f.is_file():
                f.unlink()
                app.audit.log(user["name"], "Vorlage gelöscht: %s" % name)
            return jresp({"ok": True})

    # ------------------------------------------------------ Werkstatt (Werkzeuge, Wartung)
    if p == "shop" and method == "GET":
        return jresp(app.shop.view())
    if p.startswith("shop/"):
        need(user, "operator")
        parts = p.split("/")
        try:
            if p == "shop/tools" and method == "POST":
                t = app.shop.save_tool(jbody(body))
                app.audit.log(user["name"], "Werkzeug gespeichert: %s" % t["name"])
                return jresp({"ok": True, "tool": t})
            if len(parts) == 3 and parts[1] == "tools" and method == "DELETE":
                app.shop.delete_tool(parts[2])
                return jresp({"ok": True})
            if p == "shop/active" and method == "POST":
                app.shop.set_active(str(jbody(body).get("id", "")))
                return jresp({"ok": True})
            if len(parts) == 4 and parts[1] == "tools" and parts[3] == "reset" and method == "POST":
                app.shop.reset_tool_hours(parts[2])
                return jresp({"ok": True})
            if p == "shop/maint" and method == "POST":
                r = jbody(body)
                return jresp({"ok": True, "item": app.shop.add_maint(r.get("name", ""), r.get("every_h", 50))})
            if len(parts) == 4 and parts[1] == "maint" and parts[3] == "done" and method == "POST":
                app.shop.maint_done(parts[2])
                app._maint_told.discard(parts[2])
                app.audit.log(user["name"], "Wartung erledigt")
                return jresp({"ok": True})
            if len(parts) == 3 and parts[1] == "maint" and method == "DELETE":
                app.shop.delete_maint(parts[2])
                return jresp({"ok": True})
        except ValueError as e:
            return jresp({"error": str(e)}, 400)
    # ------------------------------------------------------ Meldungen
    if p.startswith("assistant"):
        need(user, "viewer")
        if p == "assistant/topics":
            return jresp({"topics": assistant.topics(), "ai": bool(app.config.get("assistant", {}).get("ai_key"))})
        ctx = app.assistant_context()
        if p == "assistant/diagnose":
            return jresp({"tips": [{"text": a, "kb": assistant.entry(k) and {"id": k, "t": assistant.entry(k)["t"]} if k and assistant.entry(k) else None} for a, k in assistant.diagnose(ctx)]})
        if p == "assistant" and method == "POST":
            req = jbody(body)
            q = str(req.get("q", "")).strip()[:500]
            if not q:
                raise ValueError("Bitte eine Frage eingeben")
            hits = assistant.search(q)
            try:
                mh = assistant.manual_search(q, WEB_DIR, str(req.get("lang", "de")))
            except Exception:
                mh = []
            hits = hits + mh
            acfg = app.config.get("assistant", {})
            ai_text, note = None, ""
            if acfg.get("ai_key") and (req.get("ai") or not hits):
                kb_text = "\n\n".join(h["a"] for h in hits[:2])
                ctx_text = "; ".join(a for a, _k in assistant.diagnose(ctx))
                try:
                    ai_text = await loop.run_in_executor(None, assistant.ask_ai, acfg, q, ctx_text, kb_text, req.get("history"))
                except ValueError as e:
                    note = str(e)
            return jresp({"answers": [{"id": h["id"], "t": h["t"], "text": h["a"], "tab": h.get("tab"), "anchor": h.get("anchor")} for h in hits], "ai": ai_text, "note": note,
                          "ai_available": bool(acfg.get("ai_key"))})
    if p == "fixtures" and method == "POST":
        need(user, "operator")
        app.config["fixtures"] = fixtures.clean(jbody(body).get("fixtures", []))
        app.save_config()
        app.audit.log(user["name"], "Spannmittel gespeichert (%d)" % len(app.config["fixtures"]))
        return jresp({"ok": True, "fixtures": app.config["fixtures"]})
    if p == "notify/test" and method == "POST":
        need(user, "admin")
        cfg = notify.merge(app.config.get("notify", notify.DEFAULT), jbody(body))
        res = await loop.run_in_executor(None, notify.send_now, cfg, "Vectura CNC Software: Test", "Testmeldung von Vectura CNC Software.")
        if not res:
            return jresp({"error": "Kein Kanal eingerichtet (Push-URL, Webhook oder SMTP-Server)."}, 400)
        return jresp({"results": [{"kanal": a, "fehler": b} for a, b in res]})
    # ------------------------------------------------------ Start-Prüfung
    if p == "job/preflight":
        if not g.job:
            return jresp({"error": "Kein Auftrag geladen"}, 400)
        info = gcode_utils.analyze(g.job.lines, rapid=float(app.config["machine"].get("rapid", 1000)))
        items = heightmap.preflight(info, app.config["machine"], app.config["machine"].get("origin", "free"))
        due = app.shop.due()
        if due:
            items.append(("warn", "Wartung fällig: " + ", ".join(m["name"] for m in due)))
        cn, _p = app.collisions(info["segs"])
        if cn:
            items.append(("warn", fixtures.message(cn)))
        for t in app.shop.view()["tools"]:
            if t["id"] == app.shop.d.get("active_tool", "") and t["wear"]["level"] in ("warn", "over"):
                items.append(("warn", "Werkzeug «%s» ist zu %d %% verbraucht%s." % (t["name"], t["wear"]["pct"], " – Standzeit erreicht, bitte wechseln" if t["wear"]["level"] == "over" else "")))
        tool = app.shop.tool_name(app.shop.d.get("active_tool", ""))
        return jresp({"items": [{"level": a, "text": b} for a, b in items], "enabled": app.config.get("preflight", True),
                      "tool": tool, "job": g.job.name, "lines": g.job.total, "bbox": info["bbox"]})
    # ------------------------------------------------------ Höhenkarte
    if p == "heightmaps" and method == "GET":
        maps = []
        for f in sorted(app.hm_dir.glob("*.json")):
            try:
                hm = json.loads(f.read_text("utf-8"))
                st = heightmap.stats(hm)
                maps.append({"name": f.stem, "x": [hm["xs"][0], hm["xs"][-1]], "y": [hm["ys"][0], hm["ys"][-1]],
                             "nx": len(hm["xs"]), "ny": len(hm["ys"]), "range": round(st["range"], 3),
                             "min": st["min"], "max": st["max"], "mtime": int(f.stat().st_mtime)})
            except (OSError, ValueError, KeyError):
                continue
        return jresp({"maps": maps, "status": app.hm_status})
    if p.startswith("heightmaps/"):
        name = re.sub(r"[^\w\-]", "_", unquote(p[11:]))[:40]
        f = app.hm_dir / (name + ".json")
        if method == "GET":
            if not f.is_file():
                return http_response(404, "Nicht gefunden")
            return http_response(200, f.read_bytes(), "application/json")
        need(user, "operator")
        if method == "DELETE":
            if f.is_file():
                f.unlink()
            return jresp({"ok": True})
    if p == "heightmap/measure" and method == "POST":
        need(user, "operator")
        r = jbody(body)
        if not g.connected or not g.ready or g.status["state"] != "Idle":
            return jresp({"error": "Maschine muss verbunden und bereit sein."}, 409)
        if g.job and g.job.state in ("running", "paused"):
            return jresp({"error": "Es läuft ein Auftrag."}, 409)
        if app.hm_status.get("running"):
            return jresp({"error": "Es läuft bereits eine Messung."}, 409)
        try:
            prm = dict(x0=fnum(r.get("x0", 0), -2000, 2000), y0=fnum(r.get("y0", 0), -2000, 2000),
                       x1=fnum(r.get("x1", 50), -2000, 2000), y1=fnum(r.get("y1", 50), -2000, 2000),
                       step=fnum(r.get("step", 10), 0.5, 500), depth=fnum(r.get("depth", 5), 0.5, 50),
                       feed=fnum(r.get("feed", 30), 1, 500), lift=fnum(r.get("lift", 3), 0.5, 50))
            heightmap.grid(prm["x0"], prm["y0"], prm["x1"], prm["y1"], prm["step"])
        except heightmap.HmError as e:
            return jresp({"error": str(e)}, 400)
        name = re.sub(r"[^\w\-]", "_", str(r.get("name") or "hoehenkarte").strip())[:40] or "hoehenkarte"
        app.hm_stop = False
        app.hm_status = {"running": True, "done": 0, "total": 0, "error": "", "name": name}

        def prog(i, n):
            app.hm_status.update(done=i, total=n)
            app.emit("heightmap", **app.hm_status)

        async def run():
            try:
                hm = await heightmap.measure(g, prm, prog, lambda: app.hm_stop)
                (app.hm_dir / (name + ".json")).write_text(json.dumps(hm), "utf-8")
                app.hm_status.update(running=False, error="")
                app.audit.log(user["name"], "Höhenkarte gemessen: %s (Unterschied %.2f mm)" % (name, heightmap.stats(hm)["range"]))
            except heightmap.HmError as e:
                app.hm_status.update(running=False, error=str(e))
                if not g.status["state"] == "Alarm":
                    g.send("G0 Z%s" % ("%g" % prm["lift"]))
            except Exception as e:
                app.hm_status.update(running=False, error="Fehler: %s" % e)
            app.emit("heightmap", **app.hm_status)
        app.hm_status["total"] = len(heightmap.serpentine(*heightmap.grid(prm["x0"], prm["y0"], prm["x1"], prm["y1"], prm["step"])))
        loop.create_task(run())
        app.audit.log(user["name"], "Höhenkarte gestartet: %s" % name)
        return jresp({"ok": True, "total": app.hm_status["total"]})
    if p == "heightmap/stop" and method == "POST":
        need(user, "operator")
        app.hm_stop = True
        return jresp({"ok": True})
    if p == "heightmap/apply" and method == "POST":
        need(user, "operator")
        r = jbody(body)
        name = re.sub(r"[^\w\-]", "_", str(r.get("name", "")))[:40]
        f = app.hm_dir / (name + ".json")
        if not f.is_file():
            return jresp({"error": "Höhenkarte nicht gefunden"}, 404)
        if not g.job:
            return jresp({"error": "Zuerst einen Auftrag laden."}, 400)
        if g.job.state in ("running", "paused"):
            return jresp({"error": "Es läuft gerade ein Auftrag."}, 409)
        hm = json.loads(f.read_text("utf-8"))
        try:
            new = heightmap.apply_map(g.job.lines, hm)
        except heightmap.HmError as e:
            return jresp({"error": str(e)}, 400)
        base = re.sub(r"(_hm)+(\.\w+)?$", "", g.job.name.rsplit(".", 1)[0]) if "." in g.job.name else g.job.name
        newname = app.safe_name(base + "_hm.nc")
        text = "(Höhenkarte %s angewendet)\n" % name + "\n".join(new) + "\n"
        (app.jobs_dir / newname).write_text(text, "utf-8")
        info = app.load_job(newname, text)
        app.audit.log(user["name"], "Höhenkarte %s auf Auftrag angewendet -> %s" % (name, newname))
        return jresp(info)
    if p == "config" and method == "POST":
        need(user, "admin")
        req = jbody(body)
        if isinstance(req.get("notify"), dict):
            app.config["notify"] = notify.merge(app.config.get("notify", notify.DEFAULT), req["notify"])
        if "fixtures" in req:
            app.config["fixtures"] = fixtures.clean(req["fixtures"])
        if isinstance(req.get("assistant"), dict):
            a = app.config.setdefault("assistant", {})
            k = str(req["assistant"].get("ai_key", "")).strip()
            if k != "********":
                a["ai_key"] = k[:300]
            a["ai_model"] = str(req["assistant"].get("ai_model", "")).strip()[:60]
        if "preflight" in req:
            app.config["preflight"] = bool(req["preflight"])
        if isinstance(req.get("machine"), dict) and "origin" in req["machine"] and req["machine"]["origin"] not in ("free", "corner"):
            req["machine"]["origin"] = "free"
        for key in ("machine", "cam_defaults", "serial", "camera"):
            if isinstance(req.get(key), dict):
                app.config[key] = deep_merge(app.config[key], req[key])
        if "update_url" in req:
            app.config["update_url"] = str(req["update_url"]).strip()[:300]
        if "camera_url" in req:
            app.config["camera_url"] = str(req["camera_url"])[:300]
        if "camera" in req:
            app.camera.restart()
        app.save_config()
        app.audit.log(user["name"], "Einstellungen gespeichert (%s)" % ", ".join(k for k in req))
        app.emit("config", **public_config(app))
        return jresp({"ok": True})
    return http_response(404, "Unbekannte API")


# ======================================================================
# WebSocket-Verbindung
# ======================================================================
async def handle_ws(app, reader, writer, headers, user):
    key = headers.get("sec-websocket-key")
    if not key:
        writer.write(http_response(400, "Kein WebSocket-Schlüssel"))
        await writer.drain()
        return
    acc = base64.b64encode(hashlib.sha1((key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").encode()).digest()).decode()
    writer.write(("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
                  f"Sec-WebSocket-Accept: {acc}\r\n\r\n").encode())
    await writer.drain()
    c = Client(reader, writer, user)
    app.clients.add(c)
    g = app.grbl
    c.write(ws_frame(json.dumps(dict(type="hello", **public_config(app), ports=grbl.list_ports(),
                                     settings=g.settings, parser=g.parser, offsets=g.offsets,
                                     user=whoami(user), **g.snapshot()), ensure_ascii=False).encode()))
    try:
        while True:
            op, data = await ws_read(reader)
            if op == 8:
                c.write(ws_frame(b"", 8))
                break
            if op == 9:
                c.write(ws_frame(data, 10))
                continue
            if op != 1:
                continue
            try:
                msg = json.loads(data.decode("utf-8"))
                await command(app, msg, c)
            except (RuntimeError, ValueError, gcode_utils.GcodeError, auth.AuthError, PermissionError) as e:
                c.write(ws_frame(json.dumps({"type": "error", "text": str(e)}, ensure_ascii=False).encode()))
    except (asyncio.IncompleteReadError, ConnectionError, OSError):
        pass
    finally:
        app.clients.discard(c)
        c.close()


DEFAULT_UPDATE_URL = "https://github.com/migerber77/Repo-vectura-cnc-software/archive/refs/heads/main.zip"


def update_url(app):
    return app.config.get("update_url", "").strip() or DEFAULT_UPDATE_URL


def ver_key(v):
    return tuple(int(x) if x.isdigit() else 0 for x in re.findall(r"\d+|[A-Za-z]+", str(v)))


def download(url, limit=50 * 1024 * 1024):
    import urllib.request
    req = urllib.request.Request(url, headers={"User-Agent": "CNC-Studio-Updater"})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            data = r.read(limit + 1)
    except Exception as e:
        raise HttpError(502, "Download fehlgeschlagen: %s" % e)
    if len(data) > limit:
        raise HttpError(413, "Download zu gross")
    return data


def restart_now(app):
    print("Neustart nach Update …", flush=True)
    try:
        app.grbl.disconnect()
    except Exception:
        pass
    updater.restart()


def fnum(v, lo=-1e6, hi=1e6):
    v = float(v)
    if v != v or v < lo or v > hi:
        raise ValueError("Zahl ausserhalb des erlaubten Bereichs")
    return v


def need_idle(g, what="Das"):
    if g.job and g.job.state in ("running", "paused"):
        raise RuntimeError(f"{what} ist während eines Auftrags gesperrt")


async def command(app, m, client):
    g = app.grbl
    cmd = m.get("cmd")
    u = app.users.get(client.user)
    if not u or u.get("ver", 1) != client.ver:
        client.write(ws_frame(json.dumps({"type": "auth_lost"}).encode()))
        raise PermissionError("Sitzung abgelaufen. Bitte neu anmelden.")
    role = u["role"]
    if cmd == "ping":
        return
    if cmd == "estop":                      # Sicherheitsfunktion: darf jeder angemeldete Benutzer auslösen
        g.estop()
        app.audit.log(u["name"], "NOT-HALT ausgelöst")
        return
    if role == "viewer":
        raise PermissionError("Als Betrachter darfst du nur zusehen.")
    if cmd == "setting" and role != "admin":
        raise PermissionError("GRBL-Einstellungen darf nur ein Admin ändern.")
    who = u["name"]
    A = app.audit.log

    if cmd == "connect":
        port = m.get("port") or "auto"
        if port == "auto":
            ports = grbl.list_ports()
            if not ports:
                raise RuntimeError("Kein serieller Port gefunden. USB-Kabel der Fräse angesteckt?")
            port = ports[0]
        if port not in grbl.list_ports():
            raise RuntimeError("Unbekannter Port: %s" % port)
        app.user_disconnected = False
        g.connect(port, int(m.get("baud") or 115200), str(m.get("protocol") or app.config["serial"].get("protocol", "grbl")))
        A(who, "Verbindung hergestellt: %s" % port)
    elif cmd == "disconnect":
        need_idle(g, "Trennen")
        app.user_disconnected = True
        g.disconnect()
        A(who, "Verbindung getrennt")
    elif cmd == "send":
        need_idle(g, "Manuelle Eingabe")
        line = str(m.get("line", "")).strip()
        if line.startswith("$") and role != "admin" and not SAFE_DOLLAR.match(line):
            raise PermissionError("Dieser $-Befehl darf nur ein Admin senden.")
        if line.startswith("$") or line.lower() == "reset":
            A(who, "Konsole: %s" % line)
        g.send(line)
    elif cmd == "jog":
        need_idle(g, "Verfahren")
        feed = fnum(m.get("feed", 500), 1, 20000)
        parts = []
        for ax in "XYZ":
            if ax in m.get("axes", {}):
                parts.append("%s%s" % (ax, ("%.3f" % fnum(m["axes"][ax], -2000, 2000)).rstrip("0").rstrip(".")))
        if not parts:
            raise ValueError("Keine Achse angegeben")
        g.send("$J=G91 G21 %s F%s" % (" ".join(parts), ("%g" % feed)))
    elif cmd == "jogcancel":
        g.jog_cancel()
    elif cmd == "hold":
        g.hold()
        A(who, "Halt")
    elif cmd == "resume":
        g.resume()
        A(who, "Weiter")
    elif cmd == "reset":
        g.reset()
        A(who, "Reset")
    elif cmd == "unlock":
        need_idle(g)
        g.send("$X")
        g.estop_clear()
        A(who, "Entsperrt / NOT-HALT quittiert")
    elif cmd == "home":
        need_idle(g, "Referenzfahrt")
        g.send("$H")
        A(who, "Referenzfahrt")
    elif cmd == "zero":
        need_idle(g, "Nullpunkt setzen")
        axes = "".join(a for a in str(m.get("axes", "XYZ")).upper() if a in "XYZ")
        if not axes:
            raise ValueError("Keine Achse angegeben")
        g.send("G10 L20 P1 " + " ".join(a + "0" for a in axes))
        A(who, "Nullpunkt gesetzt: %s" % axes)
    elif cmd == "zero_to":
        need_idle(g, "Nullpunkt setzen")
        zx, zy = fnum(m.get("x"), -5000, 5000), fnum(m.get("y"), -5000, 5000)
        if getattr(g, "proto", "grbl") == "marlin":
            g.send("G92 X%.3f Y%.3f" % (zx, zy))
        else:
            g.send("G10 L20 P1 X%.3f Y%.3f" % (zx, zy))
        A(who, "Fräser-Position als Zeichnungspunkt X%.3f Y%.3f gesetzt" % (zx, zy))
    elif cmd == "zero_z":
        need_idle(g, "Nullpunkt setzen")
        off = fnum(m.get("offset", 0), 0, 5)
        g.send("G10 L20 P1 Z%g" % off)
        A(who, "Z-Nullpunkt von Hand gesetzt (Spitze liegt auf, Versatz %g mm)" % off)
    elif cmd == "zero_at":
        need_idle(g, "Nullpunkt setzen")
        mx, my = fnum(m.get("x"), -5000, 5000), fnum(m.get("y"), -5000, 5000)
        if getattr(g, "proto", "grbl") != "grbl":
            raise ValueError("Nur mit GRBL möglich")
        g.send("G10 L2 P1 X%.3f Y%.3f" % (mx, my))
        A(who, "Nullpunkt X/Y per Kamera-Klick gesetzt")
    elif cmd == "goto":
        need_idle(g, "Fahren")
        parts = ["%s%g" % (a, fnum(m[a.lower()], -2000, 2000)) for a in "XYZ" if a.lower() in m]
        if not parts:
            raise ValueError("Kein Ziel")
        g.send("G90 G0 " + " ".join(parts))
    elif cmd == "spindle":
        need_idle(g, "Spindel")
        if m.get("on"):
            sv = fnum(m.get("s", 1000), 0, 100000); soft = fnum(m.get("soft", 4), 0, 60)
            if soft > 0.05 and sv > 100 and g.proto != "marlin":   # Sanftanlauf: fein gestuft hochfahren
                for ln in gcode_utils.spindle_ramp(sv, soft, True, lambda v: "%g" % v):
                    g.send(ln)
            else:
                g.send("M3 S%g" % sv)
            g.spindle_s = sv
            A(who, "Spindel ein")
        else:
            soft = fnum(m.get("soft", 4), 0, 60)
            cur = max(float((g.status or {}).get("spindle") or 0), 0.0) or float(getattr(g, "spindle_s", 0) or 0)
            if soft > 0.05 and cur > 100 and g.proto != "marlin":   # Sanftauslauf
                for ln in gcode_utils.spindle_ramp(cur, soft, False, lambda v: "%g" % v):
                    g.send(ln)
            else:
                g.send("M5")
            g.spindle_s = 0
            A(who, "Spindel aus")
    elif cmd == "override":
        what, act = m.get("what"), m.get("action")
        codes = {
            "feed": {"reset": 0x90, "+10": 0x91, "-10": 0x92, "+1": 0x93, "-1": 0x94},
            "rapid": {"reset": 0x95, "50": 0x96, "25": 0x97},
            "spindle": {"reset": 0x99, "+10": 0x9A, "-10": 0x9B, "+1": 0x9C, "-1": 0x9D, "toggle": 0x9E},
        }
        if what not in codes or act not in codes[what]:
            raise ValueError("Ungültige Übersteuerung")
        g.realtime(codes[what][act])
    elif cmd == "probe":
        need_idle(g, "Z-Sonde")
        thick = fnum(m.get("plate", 0), -50, 50)
        depth = fnum(m.get("depth", 20), 1, 100)
        feed = fnum(m.get("feed", 30), 1, 500)
        lift = fnum(m.get("lift", 5), 0, 50)
        for line in ("G91 G21", "G38.2 Z-%g F%g" % (depth, feed), "G10 L20 P1 Z%g" % thick,
                     "G0 Z%g" % lift, "G90"):
            g.send(line)
        A(who, "Z-Sonde")
    elif cmd == "frame":
        need_idle(g, "Rahmen")
        if not app.preview:
            raise RuntimeError("Kein Auftrag geladen")
        b = app.preview["bbox"]
        for line in ("G90 G21", "G0 X%g Y%g" % (b[0], b[1]), "G0 X%g Y%g" % (b[3], b[1]),
                     "G0 X%g Y%g" % (b[3], b[4]), "G0 X%g Y%g" % (b[0], b[4]), "G0 X%g Y%g" % (b[0], b[1])):
            g.send(line)
        A(who, "Rahmen abgefahren")
    elif cmd == "job_resume_from":
        need_idle(g, "Fortsetzen")
        if not g.job:
            raise RuntimeError("Kein Auftrag geladen")
        if g.job.state in ("running", "paused"):
            raise RuntimeError("Der Auftrag läuft noch")
        n = int(fnum(m.get("line", 1), 1, 10_000_000)) - 1
        try:
            new = heightmap.resume_lines(g.job.lines, n)
        except heightmap.HmError as e:
            raise RuntimeError(str(e))
        base = re.sub(r" \(ab Zeile \d+\)$", "", g.job.name)
        text = "\n".join(new) + "\n"
        info = app.load_job("%s (ab Zeile %d)" % (base, n + 1), text)
        A(who, "Fortsetzen vorbereitet ab Zeile %d" % (n + 1))
    elif cmd == "job_start":
        if g.job and app.config.get("fixtures"):
            cn, _p = app.collisions(gcode_utils.analyze(g.job.lines, rapid=float(app.config["machine"].get("rapid", 1000)), max_segs=10**9)["segs"])
            if cn:
                raise ValueError(fixtures.message(cn) + " Start gesperrt: Spannmittel verschieben/entfernen oder Auftrag ändern.")
        g.job_start()
        g.job.user = who
        g.emit("job", **g.job.summary())
        A(who, "Auftrag gestartet: %s" % g.job.name)
    elif cmd == "job_pause":
        g.job_pause()
        A(who, "Auftrag pausiert")
    elif cmd == "job_resume":
        g.job_resume()
        A(who, "Auftrag fortgesetzt")
    elif cmd == "job_stop":
        g.job_stop()
        A(who, "Auftrag gestoppt")
    elif cmd == "setting":
        need_idle(g, "Einstellungen ändern")
        sid = int(m.get("id"))
        if not 0 <= sid <= 140:
            raise ValueError("Ungültige Einstellung")
        val = str(m.get("value", "")).strip()
        if not re.match(r"^-?\d+(\.\d+)?$", val):
            raise ValueError("Ungültiger Wert")
        g.send("$%d=%s" % (sid, val))
        g.send("$$")
        A(who, "GRBL-Einstellung $%d = %s" % (sid, val))
    else:
        raise ValueError("Unbekannter Befehl: %s" % cmd)


# ======================================================================
async def autoconnect(app):
    s = app.config["serial"]
    if not s.get("auto_connect", True):
        return
    while True:
        await asyncio.sleep(3)
        g = app.grbl
        if g.connected or app.user_disconnected:
            continue
        ports = grbl.list_ports()
        port = s.get("port", "auto")
        if port == "auto":
            port = ports[0] if ports else None
        elif port not in ports and not os.path.exists(port):
            port = None
        if port:
            try:
                g.connect(port, int(s.get("baud", 115200)), str(s.get("protocol", "grbl")))
            except RuntimeError as e:
                print("Autoverbindung:", e, file=sys.stderr)


def tls_paths(app):
    h = app.config.get("https", {})
    def p(v):
        v = Path(str(v))
        return v if v.is_absolute() else APP_DIR / v
    return p(h.get("cert", "data/tls/fullchain.pem")), p(h.get("key", "data/tls/privkey.pem"))


def make_ssl_context(app):
    cert, key = tls_paths(app)
    ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    ctx.minimum_version = ssl.TLSVersion.TLSv1_2
    ctx.load_cert_chain(str(cert), str(key))
    return ctx


def https_redirect(app, tls, headers, target):
    """HTTP -> HTTPS, aber nur wenn der Aufruf über den eingetragenen Domainnamen kam
    (über die IP-Adresse würde das Zertifikat nicht passen)."""
    h = app.config.get("https", {})
    if tls or not (h.get("enabled") and h.get("redirect") and h.get("domain") and getattr(app, "tls_active", False)):
        return None
    host = headers.get("host", "").split(":")[0].lower()
    if host != str(h["domain"]).lower():
        return None
    port = int(h.get("port", 443))
    return "https://%s%s%s" % (host, "" if port == 443 else ":%d" % port, target)


def cert_expiry(app):
    """Ablaufdatum des Zertifikats (ISO-Text) oder None. Braucht das Programm openssl."""
    import subprocess
    cert, _ = tls_paths(app)
    if not cert.is_file():
        return None
    try:
        r = subprocess.run(["openssl", "x509", "-enddate", "-noout", "-in", str(cert)],
                           capture_output=True, text=True, timeout=5)
        t = r.stdout.strip().split("=", 1)[1]
        import datetime
        d = datetime.datetime.strptime(t.replace("  ", " "), "%b %d %H:%M:%S %Y %Z")
        return d.strftime("%Y-%m-%d")
    except Exception:
        return None


async def cert_reloader(app, ctx):
    """Lädt das Zertifikat täglich neu: nach einer Erneuerung durch Let's Encrypt ist kein Neustart nötig."""
    last = None
    while True:
        await asyncio.sleep(3600)
        try:
            cert, key = tls_paths(app)
            m = (cert.stat().st_mtime, key.stat().st_mtime)
            if m != last:
                if last is not None:
                    ctx.load_cert_chain(str(cert), str(key))
                    print("HTTPS-Zertifikat neu geladen.", flush=True)
                last = m
        except Exception as e:
            print("Zertifikat konnte nicht neu geladen werden:", e, file=sys.stderr, flush=True)


async def main(config_path):
    app = App(config_path)
    app.loop = asyncio.get_running_loop()
    app.grbl = grbl.Grbl(app.loop, app.emit)
    server = await asyncio.start_server(lambda r, w: handle(app, r, w), app.config["host"], app.config["port"],
                                        limit=1 << 20)
    app.tls_active = False
    hc = app.config.get("https", {})
    if hc.get("enabled"):
        try:
            ctx = make_ssl_context(app)
            tserver = await asyncio.start_server(lambda r, w: handle(app, r, w), app.config["host"],
                                                 int(hc.get("port", 8443)), limit=1 << 20, ssl=ctx)
            app.tls_active = True
            app.tls_server = tserver
            asyncio.create_task(tserver.serve_forever())
            asyncio.create_task(cert_reloader(app, ctx))
            print("HTTPS aktiv auf Port %d%s" % (int(hc.get("port", 8443)),
                  " (%s)" % hc["domain"] if hc.get("domain") else ""), flush=True)
        except Exception as e:
            print("HTTPS konnte nicht gestartet werden (%s). Es läuft nur HTTP." % e, file=sys.stderr, flush=True)
    asyncio.create_task(autoconnect(app))
    print("Vectura CNC Software läuft auf http://%s:%d  (Daten: %s)" % (
        app.config["host"] if app.config["host"] != "0.0.0.0" else "<IP des Pi>", app.config["port"], app.data_dir),
        flush=True)
    if app.users.empty:
        print("Noch kein Benutzer vorhanden: Beim ersten Aufruf im Browser den Admin anlegen "
              "(oder: python3 server.py useradd NAME admin).", flush=True)
    async with server:
        await server.serve_forever()


def cli(args, config_path):
    cfg = load_config(config_path)
    d = Path(cfg["data_dir"])
    users = auth.Users(d if d.is_absolute() else APP_DIR / d)
    c = args[0]

    def pw(prompt="Passwort: "):
        a = getpass.getpass(prompt)
        if a != getpass.getpass("Wiederholen: "):
            sys.exit("Die Passwörter stimmen nicht überein.")
        return a
    try:
        if c == "users":
            for u in users.public():
                print("%-20s %s" % (u["name"], u["role"]))
        elif c == "useradd" and len(args) == 3:
            users.create(args[1], pw(), args[2])
            print("Benutzer angelegt.")
        elif c == "passwd" and len(args) == 2:
            users.set_password(args[1], pw("Neues Passwort: "))
            print("Passwort geändert.")
        elif c == "setrole" and len(args) == 3:
            users.set_role(args[1], args[2])
            print("Rolle geändert.")
        elif c == "userdel" and len(args) == 2:
            users.delete(args[1])
            print("Benutzer gelöscht.")
        else:
            sys.exit(__doc__)
    except auth.AuthError as e:
        sys.exit("Fehler: %s" % e)


if __name__ == "__main__":
    argv = sys.argv[1:]
    env_cfg = os.environ.get("CNC_CONFIG")
    if argv and argv[0] in ("users", "useradd", "passwd", "setrole", "userdel"):
        cli(argv, env_cfg or str(APP_DIR / "config.json"))
        sys.exit(0)
    cfg = env_cfg or (argv[0] if argv else str(APP_DIR / "config.json"))
    try:
        asyncio.run(main(cfg))
    except KeyboardInterrupt:
        pass
