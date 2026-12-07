"""GRBL-Anbindung ohne Fremdbibliotheken (nur os/termios/asyncio).

Implementiert das "Character-Counting"-Streaming von GRBL 1.1:
Es werden so viele Zeilen gesendet, bis der 127-Byte-Empfangspuffer des
Controllers voll ist; jedes "ok"/"error" gibt Platz frei.
"""
import asyncio
import collections
import errno
import glob
import os
import re
import termios
import time

_M0 = re.compile(r"M0*(?!\d)")

RX_BUFFER = 127
SAFE_RX = 120  # kleine Reserve

ERRORS = {
    1: "G-Code-Buchstabe ohne Zahl", 2: "Zahlenformat ungültig", 3: "$-Befehl unbekannt",
    4: "Negativer Wert", 5: "Referenzfahrt ist nicht aktiviert ($22)", 6: "Schrittimpuls < 3 µs",
    7: "EEPROM-Lesefehler", 8: "$-Befehl nur im Leerlauf", 9: "Gesperrt (Alarm): $X oder $H nötig",
    10: "Soft-Limit braucht Referenzfahrt", 11: "Zeile zu lang", 12: "Wert über maximaler Schrittrate",
    13: "Sicherheitstür offen", 14: "Zeile zu lang für EEPROM", 15: "Jog-Ziel ausserhalb des Verfahrwegs",
    16: "Ungültiger Jog-Befehl", 17: "Laser-Modus braucht PWM-Spindel",
    20: "Unbekannter oder nicht unterstützter G-Code", 21: "Werkzeuglängenkorrektur nicht unterstützt",
    22: "Vorschub nicht gesetzt", 23: "G-Code-Befehl braucht ganze Zahl", 24: "Zwei Befehle brauchen Achsen",
    25: "G-Code-Befehl doppelt in Zeile", 26: "Achsenwörter fehlen", 27: "Zeilennummer ungültig",
    28: "Wert fehlt", 29: "G59.x nicht unterstützt", 30: "G53 nur mit G0/G1", 31: "Unerwartete Achsenwörter",
    32: "Bogen ohne Achsenwörter", 33: "Bewegungsziel ungültig", 34: "Bogenradius ungültig",
    35: "Bogen ohne I/J/K", 36: "Ungenutzte Wörter in Zeile", 37: "Werkzeuglängenkorrektur: ungültige Achse",
    38: "Werkzeugnummer zu gross",
}
ALARMS = {
    1: "Hard-Limit ausgelöst", 2: "Soft-Limit: Ziel ausserhalb des Verfahrwegs",
    3: "Reset während der Bewegung, Position evtl. verloren", 4: "Sonde: unerwarteter Zustand",
    5: "Sonde hat nicht ausgelöst", 6: "Referenzfahrt abgebrochen", 7: "Referenzfahrt: Tür",
    8: "Referenzfahrt: Endschalter nicht freigegeben", 9: "Referenzfahrt: Endschalter nicht gefunden",
}


def list_ports():
    ports = []
    for pat in ("/dev/serial/by-id/*", "/dev/ttyUSB*", "/dev/ttyACM*", "/dev/ttyAMA*"):
        for p in sorted(glob.glob(pat)):
            if p not in ports:
                ports.append(p)
    for p in os.environ.get("CNC_EXTRA_PORTS", "").split(":"):   # z. B. virtuelle Ports (socat/pty) zum Testen
        if p and p not in ports:
            ports.append(p)
    return ports


class Job:
    def __init__(self, name, lines, cum_time, info):
        self.name = name
        self.lines = lines
        self.total = len(lines)
        self.cum = cum_time
        self.info = info
        self.state = "loaded"   # loaded | running | paused | done | stopped | error
        self.next = 0
        self.acked = 0
        self.t0 = 0.0
        self.t_end = 0.0
        self.msg = ""
        self.idle_hits = 0
        self.user = ""

    def summary(self):
        now = time.time()
        if self.state in ("running", "paused"):
            elapsed = now - self.t0
        elif self.t0:
            elapsed = (self.t_end or now) - self.t0
        else:
            elapsed = 0
        est = float(self.info.get("time", 0) or 0)
        done_t = self.cum[self.acked - 1] if (self.acked > 0 and self.cum) else 0
        return {
            "name": self.name, "state": self.state, "total": self.total, "acked": self.acked,
            "sent": self.next, "elapsed": round(elapsed, 1), "est_total": round(est, 1),
            "remaining": round(max(0.0, est - done_t), 1), "msg": self.msg, "user": self.user,
        }


_WORD = re.compile(r"[GM]\d+(?:\.\d+)?", re.I)


def marlin_split(line):
    """Marlin führt pro Zeile nur einen G/M-Befehl aus. «G90 G21 X1» wird zu «G90» und «G21 X1»."""
    line = line.strip()
    pos = [m.start() for m in _WORD.finditer(line)]
    if len(pos) <= 1:
        return [line] if line else []
    if pos[0] > 0:
        pos[0] = 0
    out = [line[a:b].strip() for a, b in zip(pos, pos[1:] + [len(line)])]
    return [x for x in out if x]


def marlin_translate(text):
    """GRBL-Befehle der Oberfläche in Marlin-Zeilen übersetzen."""
    t = text.strip()
    u = t.upper()
    if u.startswith("$J="):
        rest = t[3:]
        axes = " ".join(re.findall(r"[XYZ]-?[\d.]+", rest, re.I))
        f = re.search(r"F([\d.]+)", rest, re.I)
        return ["G91", "G1 %s%s" % (axes, (" F" + f.group(1)) if f else ""), "G90"]
    if u == "$X":
        return ["M999"]
    if u == "$H":
        return ["G28"]
    if u == "$$":
        return ["M503"]
    if u in ("$#", "$G"):
        return []
    m = re.match(r"^G10\s+L20\s+P\d+\s+(.*)$", t, re.I)
    if m:
        return ["G92 " + m.group(1)]
    out = []
    for x in marlin_split(t):
        out.append(x)
    return out


class Grbl:
    def __init__(self, loop, emit):
        self.loop = loop
        self.emit = emit
        self.fd = None
        self.port = None
        self.baud = 115200
        self._rx = b""
        self._tx = b""
        self._writer_on = False
        self.ready = False
        self.version = ""
        self.status = self._blank_status("Getrennt")
        self.settings = {}
        self.parser = ""
        self.offsets = {}
        self.manual = collections.deque()
        self.sent = collections.deque()   # (n, kind, idx, text)
        self.buffer_used = 0
        self.job = None
        self._poll_task = None
        self._wake_task = None
        self._stop_task = None
        self.last_rx = 0.0
        self.proto = "grbl"          # "grbl" oder "marlin"
        self._mpos_prev = None
        self._moved_t = 0.0
        self._feed_ov = 100
        self.estopped = False        # NOT-HALT ausgelöst und noch nicht quittiert
        self.prb = None              # letzte Antastung: (x, y, z, ok)
        self.prb_seq = 0

    # ------------------------------------------------------------------ Status
    @staticmethod
    def _blank_status(state):
        return {"state": state, "sub": "", "mpos": [0.0, 0.0, 0.0], "wpos": [0.0, 0.0, 0.0],
                "wco": [0.0, 0.0, 0.0], "feed": 0, "spindle": 0, "ov": [100, 100, 100],
                "buf": [0, 0], "pins": ""}

    @property
    def connected(self):
        return self.fd is not None

    def public_state(self):
        return {"connected": self.connected, "ready": self.ready, "port": self.port,
                "baud": self.baud, "version": self.version, "protocol": self.proto,
                "estop": self.estopped}

    def snapshot(self):
        return {"conn": self.public_state(), "status": self.status,
                "job": self.job.summary() if self.job else None}

    # -------------------------------------------------------------- Verbindung
    def connect(self, port, baud=115200, proto="grbl"):
        if self.fd is not None:
            self.disconnect()
        self.estopped = False
        self.proto = proto if proto in ("grbl", "marlin") else "grbl"
        self._mpos_prev = None
        self._moved_t = 0.0
        self._feed_ov = 100
        try:
            fd = os.open(port, os.O_RDWR | os.O_NOCTTY | os.O_NONBLOCK)
        except OSError as e:
            raise RuntimeError(f"Port {port} lässt sich nicht öffnen: {e.strerror}")
        try:
            attrs = termios.tcgetattr(fd)
            iflag, oflag, cflag, lflag, _is, _os, cc = attrs
            iflag = 0
            oflag = 0
            lflag = 0
            cflag &= ~(termios.CSIZE | termios.PARENB | termios.CSTOPB | getattr(termios, "CRTSCTS", 0))
            cflag |= termios.CS8 | termios.CREAD | termios.CLOCAL
            speed = getattr(termios, "B%d" % baud, None)
            if speed is None:
                raise RuntimeError(f"Baudrate {baud} nicht unterstützt")
            cc[termios.VMIN] = 1
            cc[termios.VTIME] = 0
            termios.tcsetattr(fd, termios.TCSANOW, [iflag, oflag, cflag, lflag, speed, speed, cc])
            termios.tcflush(fd, termios.TCIOFLUSH)
        except (termios.error, RuntimeError) as e:
            os.close(fd)
            raise RuntimeError(f"Port {port}: {e}")
        self.fd = fd
        self.port = port
        self.baud = baud
        self._rx = b""
        self._tx = b""
        self.ready = False
        self.version = ""
        self.sent.clear()
        self.manual.clear()
        self.buffer_used = 0
        self.status = self._blank_status("Verbinde")
        self.loop.add_reader(fd, self._on_readable)
        self._poll_task = self.loop.create_task(self._poll())
        self._wake_task = self.loop.create_task(self._wake())
        self.emit("conn", **self.public_state())
        self.emit("line", dir="info", text=f"Verbunden mit {port} ({baud} Baud, {'Marlin' if self.proto == 'marlin' else 'GRBL'})")

    def disconnect(self, reason=None):
        if self.fd is None:
            return
        fd = self.fd
        self.fd = None
        try:
            self.loop.remove_reader(fd)
            if self._writer_on:
                self.loop.remove_writer(fd)
        except Exception:
            pass
        self._writer_on = False
        try:
            os.close(fd)
        except OSError:
            pass
        for t in (self._poll_task, self._wake_task, self._stop_task):
            if t:
                t.cancel()
        self._poll_task = self._wake_task = self._stop_task = None
        self.ready = False
        self.sent.clear()
        self.manual.clear()
        self.buffer_used = 0
        if self.job and self.job.state in ("running", "paused"):
            self.job.state = "error"
            self.job.msg = reason or "Verbindung getrennt"
            self.job.t_end = time.time()
        self.status = self._blank_status("Getrennt")
        self.emit("conn", **self.public_state())
        self.emit("line", dir="err" if reason else "info", text=reason or "Verbindung getrennt")
        self._emit_status()

    def _lost(self, why):
        self.disconnect(f"Verbindung verloren: {why}")

    async def _wake(self):
        # Arduino-Boards resetten beim Öffnen und melden sich selbst. Andere Boards
        # bekommen einen Soft-Reset, damit sie die Begrüssung senden.
        await asyncio.sleep(2.0 if self.proto == "grbl" else 3.0)
        if self.fd is not None and not self.ready and self.proto == "marlin":
            self._write(b"M115\n")        # Marlin meldet sich auf M115, auch wenn der Start schon vorbei ist
            await asyncio.sleep(1.5)
            if self.fd is not None and not self.ready:
                self.emit("line", dir="err", text="Keine Antwort vom Controller. Richtiger Port/Baudrate? (Marlin meist 115200)")
            return
        if self.fd is not None and not self.ready:
            self._write(b"\x18")
            await asyncio.sleep(1.5)
            if self.fd is not None and not self.ready:
                self.emit("line", dir="err", text="Keine Antwort vom Controller. Richtiger Port/Baudrate? ($ = 115200)")

    async def _poll(self):
        try:
            while self.fd is not None:
                if self.ready and self.proto == "grbl":
                    self._write(b"?")
                elif self.ready and not any(e[1] == "p" for e in self.sent) and self.buffer_used + 5 <= SAFE_RX:
                    self._write(b"M114\n")           # Marlin kennt kein «?», Position per M114
                    self.sent.append((5, "p", -1, "M114"))
                    self.buffer_used += 5
                await asyncio.sleep(0.25 if self.proto == "grbl" else 0.4)
        except asyncio.CancelledError:
            pass

    # ------------------------------------------------------------- Seriell I/O
    def _write(self, data):
        if self.fd is None:
            return
        self._tx += data
        self._flush()

    def _flush(self):
        if self.fd is None:
            return
        while self._tx:
            try:
                n = os.write(self.fd, self._tx)
            except BlockingIOError:
                if not self._writer_on:
                    self.loop.add_writer(self.fd, self._flush)
                    self._writer_on = True
                return
            except OSError as e:
                self._lost(e.strerror or str(e))
                return
            self._tx = self._tx[n:]
        if self._writer_on:
            self.loop.remove_writer(self.fd)
            self._writer_on = False

    def _on_readable(self):
        if self.fd is None:
            return
        try:
            data = os.read(self.fd, 4096)
        except BlockingIOError:
            return
        except OSError as e:
            self._lost(e.strerror or str(e))
            return
        if not data:
            return
        self.last_rx = time.time()
        self._rx += data
        while b"\n" in self._rx:
            raw, self._rx = self._rx.split(b"\n", 1)
            line = raw.decode("utf-8", "replace").strip()
            if line:
                self._on_line(line)
        if len(self._rx) > 4096:
            self._rx = b""

    # ----------------------------------------------------------- Zeilen lesen
    def _marlin_line(self, line):
        low = line.lower()
        if not self.ready and (low.startswith(("start", "echo:marlin", "marlin", "firmware_name")) or low == "ok"):
            self.version = line if not low.startswith("start") else (self.version or "Marlin")
            self.ready = True
            self.emit("conn", **self.public_state())
            if low == "ok":
                self.emit("line", dir="rx", text="ok (Controller antwortet)")
            else:
                self.emit("line", dir="rx", text=line)
            self._pump()
            return
        if low == "ok" or low.startswith("ok "):
            self._on_ok()
            return
        m = re.match(r"^X:(-?[\d.]+)\s+Y:(-?[\d.]+)\s+Z:(-?[\d.]+)", line)
        if m:
            pos = [float(m.group(i)) for i in (1, 2, 3)]
            if self._mpos_prev is not None and any(abs(a - b) > 0.0005 for a, b in zip(pos, self._mpos_prev)):
                self._moved_t = time.time()
            self._mpos_prev = pos
            s = self.status
            s["mpos"] = pos[:]
            s["wpos"] = pos[:]
            s["state"] = "Run" if (time.time() - self._moved_t < 0.9 or any(e[1] != "p" for e in self.sent)) else "Idle"
            self._job_watch()
            self._emit_status()
            return
        if low.startswith(("echo:busy", "busy:", "wait", "echo:enqueueing", "compiled:", "resend")):
            return
        if "printer halted" in low or "kill()" in low:
            self.status["state"] = "Alarm"
            self.emit("line", dir="err", text=line)
            self.emit("alarm", code=0, text="Marlin angehalten (M999 oder «Entsperren» zum Neustart)")
            if self.job and self.job.state in ("running", "paused"):
                self.job.state = "error"
                self.job.msg = "Marlin angehalten: " + line
                self.job.t_end = time.time()
                self.emit("job", **self.job.summary())
            self._emit_status()
            return
        if low.startswith("error:"):
            self.emit("line", dir="err", text=line)
            return
        self.emit("line", dir="rx", text=line)

    def _on_line(self, line):
        if self.proto == "marlin":
            self._marlin_line(line)
            return
        if line.startswith("<") and line.endswith(">"):
            self._parse_status(line)
            return
        if line == "ok":
            self._on_ok()
            return
        if line.startswith("error:"):
            self._on_error(line)
            return
        if line.startswith("ALARM:"):
            self._on_alarm(line)
            return
        if line.startswith("Grbl ") or line.startswith("GrblHAL") or line.startswith("[FluidNC"):
            self._on_greeting(line)
            return
        m = re.match(r"^\$(\d+)=(.*)$", line)
        if m:
            self.settings[m.group(1)] = m.group(2)
            self.emit("settings", settings=self.settings)
            return
        if line.startswith("[GC:"):
            self.parser = line[4:-1]
            self.emit("parser", text=self.parser)
            return
        m = re.match(r"^\[(G5[4-9]|G28|G30|G92|TLO|PRB):(.*)\]$", line)
        if m:
            self.offsets[m.group(1)] = m.group(2)
            if m.group(1) == "PRB":
                try:
                    nums, _, flag = m.group(2).partition(":")
                    x, y, z = [float(v) for v in nums.split(",")][:3]
                    self.prb = (x, y, z, flag.strip() == "1")
                    self.prb_seq += 1
                except ValueError:
                    pass
                self.emit("line", dir="info", text="Sonde: " + m.group(2))
            else:
                self.emit("offsets", offsets=self.offsets)
            return
        self.emit("line", dir="rx", text=line)

    def _on_greeting(self, line):
        self.version = line
        first = not self.ready
        self.ready = True
        self.sent.clear()
        self.buffer_used = 0
        self._tx = b""
        if self.job and self.job.state in ("running", "paused"):
            self.job.state = "error"
            self.job.msg = "Controller wurde zurückgesetzt"
            self.job.t_end = time.time()
        self.emit("line", dir="rx", text=line)
        self.emit("conn", **self.public_state())
        if not first:   # Steuerung hat neu gestartet (z.B. Spannungseinbruch beim Spindelstart): Maschinenposition ist verloren
            self.emit("error", text="Die Steuerung wurde zurückgesetzt. Die Position ist verloren: Fräser neu ausrichten und X/Y/Z neu nullen, bevor du startest!")
        if first:
            self.manual.extend(["$$", "$#", "$G"])
        self._pump()

    def _parse_status(self, line):
        parts = line[1:-1].split("|")
        s = self.status
        state, _, sub = parts[0].partition(":")
        s["state"] = state
        s["sub"] = sub
        got_m = got_w = False
        for p in parts[1:]:
            k, _, v = p.partition(":")
            try:
                if k == "MPos":
                    s["mpos"] = [float(x) for x in v.split(",")][:3]
                    got_m = True
                elif k == "WPos":
                    s["wpos"] = [float(x) for x in v.split(",")][:3]
                    got_w = True
                elif k == "WCO":
                    s["wco"] = [float(x) for x in v.split(",")][:3]
                elif k == "Bf":
                    s["buf"] = [int(x) for x in v.split(",")]
                elif k == "FS":
                    f, sp = v.split(",")[:2]
                    s["feed"], s["spindle"] = float(f), float(sp)
                elif k == "F":
                    s["feed"] = float(v)
                elif k == "Ov":
                    s["ov"] = [int(x) for x in v.split(",")]
                elif k == "Pn":
                    s["pins"] = v
            except ValueError:
                pass
        if got_m:
            s["wpos"] = [round(a - b, 3) for a, b in zip(s["mpos"], s["wco"])]
        elif got_w:
            s["mpos"] = [round(a + b, 3) for a, b in zip(s["wpos"], s["wco"])]
        if "Pn" not in line:
            s["pins"] = ""
        self._job_watch()
        self._emit_status()

    def _emit_status(self):
        self.emit("status", status=self.status, job=self.job.summary() if self.job else None)

    # ------------------------------------------------------------- Antworten
    def _on_ok(self):
        if not self.sent:
            return
        n, kind, idx, _text = self.sent.popleft()
        self.buffer_used = max(0, self.buffer_used - n)
        if kind == "j" and self.job:
            self.job.acked = max(self.job.acked, idx + 1)
        self._pump()

    def _on_error(self, line):
        try:
            code = int(line.split(":")[1])
        except (IndexError, ValueError):
            code = 0
        desc = ERRORS.get(code, "Unbekannter Fehler")
        if not self.sent:
            self.emit("line", dir="err", text=f"{line} ({desc})")
            return
        n, kind, idx, text = self.sent.popleft()
        self.buffer_used = max(0, self.buffer_used - n)
        if kind == "j" and self.job:
            self.job.acked = max(self.job.acked, idx + 1)
            if self.job.state == "running":
                self._write(b"!")
                self.job.state = "paused"
                self.job.msg = f"Fehler in Zeile {idx + 1}: {text}  ({line}: {desc}). Vorschub angehalten."
                self.emit("job", **self.job.summary())
            self.emit("line", dir="err", text=f"Zeile {idx + 1} »{text}«: {line} ({desc})")
        else:
            self.emit("line", dir="err", text=f"»{text}«: {line} ({desc})")
        self._pump()

    def _on_alarm(self, line):
        try:
            code = int(line.split(":")[1])
        except (IndexError, ValueError):
            code = 0
        desc = ALARMS.get(code, "Unbekannter Alarm")
        self.last_alarm = code
        self.emit("line", dir="err", text=f"{line} ({desc})")
        self.emit("alarm", code=code, text=desc)
        if self.job and self.job.state in ("running", "paused"):
            self.job.state = "error"
            self.job.msg = f"Alarm {code}: {desc}"
            self.job.t_end = time.time()
            self.emit("job", **self.job.summary())

    # ---------------------------------------------------------------- Pumpe
    def _pump(self):
        if not self.ready or self.fd is None:
            return
        while True:
            if self.manual:
                text, kind, idx, src = self.manual[0], "m", -1, "m"
            elif self.job and self.job.state == "running" and self.job.next < self.job.total:
                text, kind, idx, src = self.job.lines[self.job.next], "j", self.job.next, "j"
            else:
                break
            if src == "j" and _M0.match(text):
                # Programm-Pause (M0): nicht an GRBL senden, sondern selbst warten, bis die Maschine
                # alles abgearbeitet hat und steht. «Fortsetzen» sendet dann einfach die nächsten Zeilen.
                if self.sent or not self.status["state"].startswith("Idle"):
                    break
                self.job.next += 1
                self.job.acked = max(self.job.acked, idx + 1)
                self.job.state = "paused"
                self.job.msg = "Pause (M0): Maschine steht. Prüfen, dann «Fortsetzen» drücken."
                self.emit("job", **self.job.summary())
                break
            n = len(text) + 1
            if self.sent and self.buffer_used + n > SAFE_RX:
                break
            if src == "m":
                self.manual.popleft()
                self.emit("line", dir="tx", text=text)
            else:
                self.job.next += 1
            self._write(text.encode() + b"\n")
            self.sent.append((n, kind, idx, text))
            self.buffer_used += n

    def _job_watch(self):
        job = self.job
        if not job or job.state != "running":
            return
        st = self.status["state"]
        if job.next < job.total and _M0.match(job.lines[job.next]):
            self._pump()          # wartet auf M0: sobald die Maschine steht, pausieren
            if job.state != "running":
                return
        if st == "Alarm":
            job.state = "error"
            job.msg = "Alarm während des Auftrags"
            job.t_end = time.time()
            self.emit("job", **job.summary())
            return
        if job.acked >= job.total and st == "Idle":
            job.idle_hits += 1
            if job.idle_hits >= 2:
                job.state = "done"
                job.t_end = time.time()
                job.msg = ""
                self.emit("job", **job.summary())
        else:
            job.idle_hits = 0

    # ------------------------------------------------------------- Befehle
    def send(self, text):
        """Eine Zeile (Konsole/Makro) senden. Echtzeit-Zeichen gehen sofort raus."""
        text = text.strip()
        if not text:
            return
        if self.fd is None:
            raise RuntimeError("Nicht verbunden")
        if text in ("?", "!", "~") and self.proto == "marlin":
            if text == "!":
                self.hold()
            elif text == "~":
                self.resume()
            return
        if text in ("?", "!", "~"):
            self._write(text.encode())
            return
        if text == "\x18" or text.lower() == "reset":
            self.reset()
            return
        if len(text) > 79:
            raise RuntimeError("Zeile länger als 79 Zeichen")
        if not self.ready:
            raise RuntimeError("Controller noch nicht bereit")
        if self.proto == "marlin":
            lines = marlin_translate(text)
            if any(l.upper().startswith("G92") for l in lines):
                self._mpos_prev = None          # Nullpunkt verschoben: kein «Bewegung»
            self.manual.extend(lines)
        else:
            self.manual.append(text)
        self._pump()

    def realtime(self, byte):
        if self.fd is None:
            raise RuntimeError("Nicht verbunden")
        if self.proto == "marlin":
            if byte in (0x18, 0x85):
                self._marlin_quickstop()
            elif 0x90 <= byte <= 0x94:
                d = {0x90: None, 0x91: 10, 0x92: -10, 0x93: 1, 0x94: -1}[byte]
                self._feed_ov = 100 if d is None else max(10, min(500, self._feed_ov + d))
                self.manual.append("M220 S%d" % self._feed_ov)
                self._pump()
            else:
                raise RuntimeError("Diese Übersteuerung kennt Marlin nicht")
            return
        self._write(bytes([byte]))

    def _marlin_quickstop(self):
        """M410: Bewegungspuffer leeren, sofort anhalten. Position bleibt erhalten."""
        self.manual.clear()
        self._write(b"M410\n")
        self.sent.clear()
        self.buffer_used = 0

    def hold(self):
        if self.proto == "marlin":
            if self.job and self.job.state == "running":
                self.job.state = "paused"       # es werden keine neuen Zeilen mehr gesendet
                self.emit("job", **self.job.summary())
            return
        self.realtime(ord("!"))
        if self.job and self.job.state == "running":
            self.job.state = "paused"
            self.emit("job", **self.job.summary())

    def resume(self):
        if self.proto != "marlin":
            self.realtime(ord("~"))
        if self.job and self.job.state == "paused":
            self.job.state = "running"
            self.job.msg = ""
            self.emit("job", **self.job.summary())
            self._pump()

    def reset(self):
        self.realtime(0x18)
        self.manual.clear()
        if self.job and self.job.state in ("running", "paused"):
            self.job.state = "stopped"
            self.job.t_end = time.time()
            self.emit("job", **self.job.summary())

    def estop(self):
        """NOT-HALT: sofort anhalten, Spindel aus, Auftrag abbrechen. Bleibt markiert, bis quittiert wird."""
        if self.fd is None:
            raise RuntimeError("Nicht verbunden")
        self.estopped = True
        self.manual.clear()
        if self.proto == "marlin":
            self._marlin_quickstop()
            self._write(b"M5\n")
        else:
            self._write(b"\x18")          # Soft-Reset: stoppt Achsen und Spindel sofort
            self._write(b"\x18")
        if self.job and self.job.state in ("running", "paused"):
            self.job.state = "stopped"
            self.job.msg = "NOT-HALT"
            self.job.t_end = time.time()
            self.emit("job", **self.job.summary())
        self.emit("line", dir="err", text="NOT-HALT ausgelöst")
        self.emit("conn", **self.public_state())

    def estop_clear(self):
        if self.estopped:
            self.estopped = False
            self.emit("conn", **self.public_state())

    def jog_cancel(self):
        self.realtime(0x85)
        self.manual.clear()

    # --------------------------------------------------------------- Auftrag
    def job_load(self, job):
        if self.job and self.job.state in ("running", "paused"):
            raise RuntimeError("Es läuft gerade ein Auftrag")
        if self.proto == "marlin":
            self._marlin_job(job)
        self.job = job
        self.emit("job", **job.summary())

    @staticmethod
    def _marlin_job(job):
        lines, cum = [], []
        for i, ln in enumerate(job.lines):
            for part in marlin_split(ln.split(";")[0] if ";" in ln else ln):
                lines.append(part)
                cum.append(job.cum[i] if i < len(job.cum) else 0)
        job.lines, job.cum, job.total = lines, cum, len(lines)

    def job_start(self):
        j = self.job
        if self.fd is None or not self.ready:
            raise RuntimeError("Nicht verbunden")
        if not j:
            raise RuntimeError("Kein Auftrag geladen")
        if j.state in ("running", "paused"):
            raise RuntimeError("Auftrag läuft bereits")
        st = self.status["state"]
        if st != "Idle":
            raise RuntimeError(f"Maschine nicht bereit (Status: {st}). Bei Alarm zuerst entsperren ($X).")
        j.state = "running"
        j.next = 0
        j.acked = 0
        j.msg = ""
        j.t0 = time.time()
        j.t_end = 0.0
        j.idle_hits = 0
        self.emit("job", **j.summary())
        self._pump()

    def job_pause(self):
        if self.job and self.job.state == "running":
            self.hold()

    def job_resume(self):
        if self.job and self.job.state == "paused":
            self.resume()
        elif self.job and self.job.state == "running" and self.status["state"].startswith("Hold"):
            self.realtime(ord("~"))   # Pause durch M0 im Programm

    def job_stop(self):
        j = self.job
        if not j or j.state not in ("running", "paused"):
            return
        j.state = "stopped"
        j.t_end = time.time()
        j.msg = "Vom Benutzer gestoppt"
        self.manual.clear()
        self.emit("job", **j.summary())
        if self._stop_task:
            self._stop_task.cancel()
        self._stop_task = self.loop.create_task(self._stop_sequence())

    async def _stop_sequence(self):
        """Erst sanft anhalten (Feed Hold), dann Reset: Position bleibt erhalten."""
        try:
            if self.proto == "marlin":
                self._marlin_quickstop()
                await asyncio.sleep(0.3)
                self.manual.append("M5")
                self._pump()
                return
            self._write(b"!")
            for _ in range(20):
                await asyncio.sleep(0.15)
                if self.status["state"].startswith("Hold") or self.status["state"] == "Idle":
                    break
            self._write(b"\x18")
        except asyncio.CancelledError:
            pass
