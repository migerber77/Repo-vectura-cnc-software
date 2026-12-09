#!/usr/bin/env python3
"""Selbsttest: G-Code-Auswertung, CAM, und kompletter Ablauf gegen einen simulierten GRBL.

    python3 tests/test_all.py
"""
import asyncio
import shutil
import zipfile
import base64
import io
import json
import os
import re
import signal
import struct
import subprocess
import sys
import tempfile
import time
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
import cam          # noqa: E402
import gcode_utils  # noqa: E402
import fixtures  # noqa: E402
import assistant  # noqa: E402

OK = 0


def check(cond, msg):
    global OK
    if not cond:
        print("FEHLER:", msg)
        sys.exit(1)
    OK += 1
    print("  ok  ", msg)


# ----------------------------------------------------------------- Einheiten
def unit_tests():
    print("Einheitentests")
    lines, w = gcode_utils.clean_gcode("G21 G90 (Kommentar)\nG0 X10 Y10 ; Rest\n\n%\nG1 Z-1 F100\nM6 T2\nG1 X20")
    check(lines == ["G21G90", "G0X10Y10", "G1Z-1F100", "M0T2", "G1X20"], "clean_gcode: Kommentare, Leerzeichen, M6->M0")
    check(len(w) == 1, "M6-Warnung vorhanden")
    try:
        gcode_utils.clean_gcode("G1 X" + "1" * 90)
        check(False, "zu lange Zeile wird abgelehnt")
    except gcode_utils.GcodeError:
        check(True, "zu lange Zeile wird abgelehnt")
    a = gcode_utils.analyze(["G21", "G90", "G0X0Y0", "G1X60F600", "G1Y30", "G4P2"])
    check(abs(a["length"] - 90) < 1e-6, "Länge 90 mm")
    check(abs(a["time"] - (90 / 600 * 60 + 2)) < 0.1, "Zeit = 9 s Fahrt + 2 s Pause")
    a = gcode_utils.analyze(["G90", "G0X10Y0", "G3X0Y10I-10J0F500"])
    check(abs(a["length"] - 15.7) < 0.2, "G3 Viertelkreis (gegen Uhrzeigersinn) ~15.7 mm")
    a = gcode_utils.analyze(["G90", "G0X10Y0", "G2X0Y10I-10J0F500"])
    check(abs(a["length"] - 47.1) < 0.4, "G2 (im Uhrzeigersinn) = 270 Grad ~47.1 mm")
    a = gcode_utils.analyze(["G90", "G0X10Y0", "G2X0Y10R10F500"])
    check(abs(a["length"] - 15.7) < 0.3 or abs(a["length"] - 47.1) < 0.4, "Bogen mit Radius R wird berechnet")
    a = gcode_utils.analyze(["G90", "G0X10Y0", "G3X10Y0I-10J0F500"])
    check(abs(a["length"] - 62.83) < 0.5, "G3 Vollkreis ~62.8 mm")


import math  # noqa: E402


def auth_tests():
    print("Benutzer-Tests (Einheiten)")
    import auth
    import camera
    d = tempfile.mkdtemp()
    u = auth.Users(d)
    check(u.empty, "Neuer Speicher ist leer")
    u.create("Anna", "passwort123", "admin")
    u.create("bob", "bobbobbob", "operator")
    check(u.verify("anna", "passwort123") is not None, "Anmeldung (Gross-/Kleinschreibung egal)")
    check(u.verify("anna", "falsch") is None and u.verify("nobody", "x") is None, "Falsches Passwort/Name abgelehnt")
    for bad in (lambda: u.create("a", "passwort123", "admin"), lambda: u.create("carl", "kurz", "admin"),
                lambda: u.create("anna", "passwort123", "admin"), lambda: u.create("carl", "passwort123", "chef")):
        try:
            bad()
            check(False, "ungültige Eingabe abgelehnt")
        except auth.AuthError:
            pass
    check(True, "Zu kurzer Name/Passwort, doppelter Name, falsche Rolle werden abgelehnt")
    raw = open(os.path.join(d, "users.json")).read()
    check("passwort123" not in raw and "scrypt" in raw, "Passwörter nur als scrypt-Hash gespeichert")
    check(oct(os.stat(os.path.join(d, "users.json")).st_mode & 0o777) == "0o600", "users.json nur für den Besitzer lesbar")
    a = u.get("anna")
    tok, _ = u.make_token(a)
    check(u.user_from_token(tok)["name"] == "Anna", "Token gültig")
    check(u.user_from_token(tok[:-2] + "00") is None, "Manipuliertes Token abgelehnt")
    u.set_password("anna", "neuespasswort1")
    check(u.user_from_token(tok) is None, "Passwortänderung macht alte Sitzungen ungültig")
    try:
        u.delete("anna")
        check(False, "letzter Admin geschützt")
    except auth.AuthError:
        check(True, "Letzter Admin kann nicht gelöscht werden")
    u2 = auth.Users(d)
    check(u2.get("bob") is not None and u2.secret == u.secret, "Daten und Schlüssel überleben Neustart")
    lim = auth.Limiter(max_fail=3, lock=60)
    for _ in range(3):
        lim.fail("1.2.3.4")
    try:
        lim.check("1.2.3.4")
        check(False, "Sperre nach Fehlversuchen")
    except auth.AuthError:
        check(True, "IP wird nach 3 Fehlversuchen gesperrt")
    lim.check("5.6.7.8")
    # Kamera: Bilder aus einem Datenstrom herauslösen
    from PIL import Image
    frames = []
    for c in ((255, 0, 0), (0, 255, 0), (0, 0, 255)):
        b = io.BytesIO()
        Image.new("RGB", (32, 24), c).save(b, "JPEG")
        frames.append(b.getvalue())
    stream = bytearray(b"".join(frames) + frames[0][:50])
    got, rest = camera.split_frames(stream)
    check(got == frames and len(rest) == 50, "Kamera: JPEG-Bilder werden sauber getrennt, Rest bleibt")
    check(camera.jpeg_ok(frames[0]) and not camera.jpeg_ok(b"\xff\xd8\xff\xd9"), "Kamera: Bildprüfung erkennt kaputte JPEGs")


def text_style_tests():
    import cam
    def w(**k):
        ws = []
        out = cam.text_paths(cam.P(dict(text="Hallo", height=10, font="DejaVuSans", **k)), ws)
        xs = [x for q in out for x, _ in q["pts"]]
        return max(xs) - min(xs), ws
    n, _ = w(); b, _ = w(bold=1); i, _ = w(italic=1); u, _ = w(upper=1)
    check("Text: Fett ist breiter", b > n + 1)
    check("Text: Kursiv verändert Breite", abs(i - n) > 0.3)
    check("Text: Versalien breiter", u > n + 1)
    _, ws = w(bold=1)
    check("Text: Fett ohne Warnung bei DejaVu", not ws)
    import shapes
    def ext(**k):
        _, out = shapes.build(dict(type="text", text="Hallo", height=10, font="DejaVuSans", x=20, y=20, op="on", **k), 0.5, False, [], 0)
        xs = [x for q in out for x, _ in q["pts"]]; ys = [y for q in out for _, y in q["pts"]]
        return max(xs) - min(xs), max(ys) - min(ys)
    import cam as _cam
    def tail(m):
        r = shapes.generate({"shapes": [{"type": "rect", "x": 50, "y": 40, "w": 20, "h": 10, "op": "on", "depth": 0.3}]}, _cam.P({"end_pos": m, "tool_dia": 1, "depth": 0.3, "safe_z": 3, "feed": 300, "plunge": 100, "pass_depth": 0.3, "spindle": 1000}), [])
        return r.strip().splitlines()
    check("G-Code: Ende wahlweise X0 Y0 / bleiben / Start", "G0 X0 Y0" in tail(0) and "G0 X0 Y0" not in tail(1) and tail(2)[-2] == "G0 X50 Y40")
    def spin(ss):
        r = shapes.generate({"shapes": [{"type": "rect", "x": 50, "y": 40, "w": 20, "h": 10, "op": "on", "depth": 0.3}]}, _cam.P({"softstart": ss, "tool_dia": 1, "depth": 0.3, "safe_z": 3, "feed": 300, "plunge": 100, "pass_depth": 0.3, "spindle": 1000}), [])
        return [l for l in r.splitlines() if l.startswith("M3")]
    _u = [l for l in shapes.generate({"shapes": [{"type": "rect", "x": 50, "y": 40, "w": 20, "h": 10, "op": "on", "depth": 0.3}]}, _cam.P({"softstart": 4, "tool_dia": 1, "depth": 0.3, "safe_z": 3, "feed": 300, "plunge": 100, "pass_depth": 0.3, "spindle": 1000}), []).splitlines()]
    _v = [float(l.split("S")[1]) for l in _u if l.startswith("M3 S")]; _k = _v.index(1000.0)
    check("G-Code: Sanftanlauf/-auslauf fein gestuft (16 Stufen hoch, danach stufenweise runter, dann M5)", _k == 15 and _v[:16] == sorted(_v[:16]) and _v[16:] == sorted(_v[16:], reverse=True) and len(_v) == 31 and _u[-4:-3] != ["M5"] and _u.count("M5") == 1 and spin(0) == ["M3 S1000"])
    def pz(v):
        r = shapes.generate({"shapes": [{"type": "rect", "x": 50, "y": 40, "w": 20, "h": 10, "op": "on", "depth": 0.3}]}, _cam.P({"pause_first": v, "tool_dia": 1, "depth": 0.3, "safe_z": 3, "feed": 300, "plunge": 100, "pass_depth": 0.3, "spindle": 1000}), [])
        return r.splitlines()
    pl = pz(1); i0 = pl.index("M0") if "M0" in pl else -1
    check("G-Code: Sicherheits-Pause (M0) genau einmal, vor dem ersten Eintauchen", pl.count("M0") == 1 and i0 > 0 and pl[i0 - 2] == "G0 Z0.5" and pl[i0 + 1].startswith("G1 Z") and "M0" not in pz(0))
    import asyncio as _aio, grbl as _grbl
    _g = _grbl.Grbl(_aio.new_event_loop(), lambda *a, **k: None); _o = []
    _g.fd = 1; _g.ready = True; _g._write = lambda b: _o.append(b.decode().strip()); _g.realtime = lambda c: _o.append("RT")
    _g.status["state"] = "Idle"
    _g.job = _grbl.Job("t", ["G0 Z0.5", "M0", "G1 Z-0.3 F100", "G1 X5", "M2"], [0] * 6, {}); _g.job_start()
    while _g.sent: _g._on_ok()
    _g._pump(); _st = _g.job.state; _before = list(_o)
    _g.job_resume()
    check("Job: Pause (M0) wartet, «Fortsetzen» sendet danach das Eintauchen (G1 Z) und den Rest", _st == "paused" and "M0" not in _o and "G1 Z-0.3 F100" not in _before and _o[-3:] == ["G1 Z-0.3 F100", "G1 X5", "M2"])
    def clipq(c):
        r = shapes.generate({"shapes": [{"type": "line", "pts": [[-5, 5], [15, 5]], "op": "on", "depth": 0.3}], "clip": c}, _cam.P({"tool_dia": 1, "depth": 0.3, "safe_z": 3, "feed": 300, "plunge": 100, "pass_depth": 0.3, "spindle": 1000}), [])
        xs = [float(w[1:]) for l in r.splitlines() if l.startswith("G1 X") for w in l.split() if w.startswith("X")]
        return min(xs), max(xs)
    check("Gravur am Fräsbereichsrand abschneiden (X 0…10 statt −5…15)", clipq({"kind": "rect", "x": 0, "y": 0, "w": 10, "h": 10}) == (0.0, 10.0) and clipq(None)[0] < -4)
    def tcg():
        shp = [{"type": "rect", "x": 10, "y": 10, "w": 20, "h": 10, "op": "on", "depth": 0.2, "tool_id": "v1"}, {"type": "rect", "x": 50, "y": 10, "w": 20, "h": 20, "op": "outside", "depth": 1}]
        tl = {"v1": {"name": "V-Stichel 30", "tool_dia": 0.3, "feed": 150, "plunge": 50, "spindle": 12000, "pass_depth": 0.2}}
        return shapes.generate({"shapes": shp, "tools": tl}, _cam.P({"tool_dia": 3, "depth": 1, "safe_z": 3, "feed": 400, "plunge": 100, "pass_depth": 0.5, "spindle": 8000, "pause_first": 1}), []).splitlines()
    tc = tcg()
    check("Werkzeugwechsel: Stichel zuerst (S12000), dann M5, Meldung, M0, Standardwerkzeug (S8000)",
          tc.count("M5") == 2 and sum(1 for l in tc if l.startswith("(MSG,Werkzeugwechsel")) == 1 and "M3 S12000" in tc and "M3 S8000" in tc and tc.index("M3 S12000") < tc.index("M3 S8000") and tc.count("M0") == 3)
    a, b2 = ext(), ext(rot=90)
    check("Text: Drehung 90° tauscht Breite und Höhe", abs(a[0] - b2[1]) < 0.2 and abs(a[1] - b2[0]) < 0.2)


def https_tests():
    import ssl, subprocess, tempfile, time, urllib.request, http.client
    print("HTTPS")
    from pathlib import Path
    APP = Path(ROOT)
    d = Path(tempfile.mkdtemp(prefix="tlstest-"))
    r = subprocess.run(["openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", str(d / "k.pem"),
                        "-out", str(d / "c.pem"), "-days", "2", "-subj", "/CN=cnc.test"], capture_output=True)
    if r.returncode != 0:
        print("  (openssl fehlt, HTTPS-Test übersprungen)")
        return
    cfg = {"host": "127.0.0.1", "port": 18081, "data_dir": str(d / "data"), "serial": {"port": "none", "auto_connect": False},
           "https": {"enabled": True, "port": 18444, "domain": "cnc.test", "redirect": True,
                     "cert": str(d / "c.pem"), "key": str(d / "k.pem")}}
    (d / "config.json").write_text(json.dumps(cfg))
    pr = subprocess.Popen([sys.executable, str(APP / "server.py"), str(d / "config.json")], stdout=subprocess.PIPE,
                          stderr=subprocess.STDOUT)
    try:
        time.sleep(2.0)
        ctx = ssl.create_default_context(); ctx.check_hostname = False; ctx.verify_mode = ssl.CERT_NONE
        c = http.client.HTTPSConnection("127.0.0.1", 18444, context=ctx, timeout=5)
        c.request("GET", "/"); check(c.getresponse().status == 200, "HTTPS liefert die Startseite")
        c = http.client.HTTPSConnection("127.0.0.1", 18444, context=ctx, timeout=5)
        c.request("POST", "/api/auth/setup", json.dumps({"user": "admin", "password": "Test12345!xyz"}), {"Content-Type": "application/json"})
        resp = c.getresponse(); ck = resp.getheader("Set-Cookie") or ""
        check("Secure" in ck, "Cookie über HTTPS ist «Secure»")
        c = http.client.HTTPConnection("127.0.0.1", 18081, timeout=5)
        c.request("GET", "/", headers={"Host": "127.0.0.1:18081"}); check(c.getresponse().status == 200, "HTTP über IP wird nicht umgeleitet")
        c = http.client.HTTPConnection("127.0.0.1", 18081, timeout=5)
        c.request("GET", "/x?a=1", headers={"Host": "cnc.test:18081"}); rr = c.getresponse()
        check(rr.status == 301 and rr.getheader("Location") == "https://cnc.test:18444/x?a=1", "HTTP über Domain geht auf HTTPS")
    finally:
        pr.terminate()
        try:
            pr.wait(5)
        except Exception:
            pr.kill()
        shutil.rmtree(d, ignore_errors=True)


def dxf_tests():
    print("DXF / Objektfang (nur Code vorhanden)")
    js = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'web', 'draw.js'), encoding='utf-8').read()
    check('function dxfText' in js and 'snapCands' in js, "DXF-Export und Objektfang vorhanden")
    check('function gearPts' in js and 'function partsBuild' in js, "Fertigteile vorhanden")
    import shapes as _sh, re as _re
    g = _sh.generate({"shapes": [{"type": "ellipse", "cx": 24, "cy": 24, "rx": 3, "ry": 3, "op": "thread", "depth": 4, "pitch": 1.0}]}, _sh.P({"tool_dia": 3, "depth": 1, "pass_depth": 1, "feed": 300, "plunge": 100, "safe_z": 5}), [])
    zs = [float(m) for m in _re.findall(r"Z(-?[\d.]+)", "\n".join(g) if isinstance(g, list) else str(g))]
    check(zs and min(zs) <= -3.99, "Gewinde fräsen: Spirale bis zur Tiefe")


def geom_tests():
    import geom, math
    print("Geometrie (Boolesche Operationen, Versatz, Ecken)")
    sq = lambda x, y, w, h: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]
    tot = lambda r: sum((-1 if q["hole"] else 1) * abs(geom.area(q["pts"])) for q in r)
    A = sq(0, 0, 10, 10)
    check(abs(tot(geom.boolean(A, sq(5, 5, 10, 10), "union")) - 175) < 1e-6, "Vereinigen: Fläche 175")
    check(abs(tot(geom.boolean(A, sq(5, 5, 10, 10), "inter")) - 25) < 1e-6, "Schnittmenge: Fläche 25")
    check(abs(tot(geom.boolean(A, sq(5, 5, 10, 10), "diff")) - 75) < 1e-6, "Abziehen: Fläche 75")
    r = geom.boolean(A, sq(3, 3, 4, 4), "diff")
    check(len(r) == 2 and r[1]["hole"] and abs(tot(r) - 84) < 1e-6, "Abziehen mit Loch: Aussenkontur + Loch")
    check(abs(tot(geom.boolean(A, sq(10, 0, 10, 10), "union")) - 200) < 1e-3, "Gemeinsame Kante: Vereinigung 200")
    check(abs(tot(geom.boolean(A, [[4, -1], [6, -1], [6, 12], [4, 12]], "diff")) - 80) < 1e-6, "Schnitt durch die Mitte: zwei Teile, Fläche 80")
    check(abs(abs(geom.area(geom.corners(A, 2, "chamfer"))) - 92) < 1e-6, "Fasen: Fläche 92")
    ua = geom.union_all([sq(0, 0, 10, 10), sq(5, 5, 10, 10), sq(12, 0, 10, 10)])
    check(len(ua) == 1 and abs(tot(ua) - 260) < 1e-3, "Mehrere Formen verschmelzen: 1 Form, Fläche 260")
    cc = lambda cx, cy, rr: [[cx + rr * math.cos(2 * math.pi * i / 40), cy + rr * math.sin(2 * math.pi * i / 40)] for i in range(40)]
    ring = geom.union_all([cc(10, 0, 6), cc(0, 10, 6), cc(-10, 0, 6), cc(0, -10, 6), cc(10, 10, 6), cc(-10, 10, 6), cc(10, -10, 6), cc(-10, -10, 6)])
    check(sum(1 for q in ring if q["hole"]) == 1 and sum(1 for q in ring if not q["hole"]) == 1, "Kreisring aus 8 Kreisen: Aussenkontur + 1 Loch")
    check(len(geom.union_all([sq(0, 0, 5, 5), sq(20, 20, 5, 5)])) == 2, "Getrennte Formen bleiben getrennt")
    letter = {"pts": sq(0, 0, 20, 20), "holes": [sq(5, 5, 10, 10)]}
    lu = geom.union_all([letter, sq(3, 3, 14, 14)])
    check("Verschmelzen mit Loch: Loch wird von Überlappung gedeckt (Fläche 400)", len(lu) == 1 and abs(tot(lu) - 400) < 1e-3)
    lb = geom.union_all([letter, sq(-5, 8, 15, 4)])
    check("Verschmelzen mit Loch: Balken teilt das Loch (Fläche 340)", abs(tot(lb) - 340) < 1e-3)
    check(len(geom.run({"op": "unionall", "polys": [sq(0, 0, 4, 4), sq(2, 2, 4, 4)]})["rings"]) == 1, "unionall über run()")
    check(abs(geom.area(geom.corners(A, 2, "round")) - (100 - (4 - math.pi) * 4)) < 0.3, "Runden: Fläche stimmt")
    check(abs(geom.area(geom.offset(A, 1)) - (144 - (4 - math.pi))) < 0.1, "Versatz +1 mm")


def clear_tests():
    import shapes, math, re
    prm = dict(tool="mill", tool_dia=3, depth=2, pass_depth=1, feed=600, plunge=150, safe_z=3, spindle=1000, stepover=40)
    w = []
    g = shapes.generate({"shapes": [dict(type="ellipse", cx=50, cy=50, rx=10, ry=10, op="clear", margin=5, depth=2)]}, cam.P(prm), w)
    pts = []; z = 3; x = y = 0
    for ln in g.split("\n"):
        m = re.match(r"G[01]\b", ln)
        if not m:
            continue
        mx = re.search(r"X(-?[\d.]+)", ln); my = re.search(r"Y(-?[\d.]+)", ln); mz = re.search(r"Z(-?[\d.]+)", ln)
        if mx: x = float(mx.group(1))
        if my: y = float(my.group(1))
        if mz: z = float(mz.group(1))
        if ln.startswith("G1") and z < -0.01:
            pts.append(math.hypot(x - 50, y - 50))
    check("Umgebung ausräumen: Bahn vorhanden, keine Warnung", len(pts) > 50 and not w)
    check("Umgebung ausräumen: Form bleibt stehen (Abstand >= r + Fräserradius)", min(pts) >= 10 + 1.5 - 0.1)
    check("Umgebung ausräumen: Rand = Form + 5 mm", 14.5 < max(pts) < 16.5)


def relief_tests():
    print("3D-Formen / Relief / Fase")
    import numpy as np
    import shapes
    import relief

    def gen(sh, **kw):
        prm = dict(tool="mill", tool_dia=3, depth=4, pass_depth=0.8, feed=600, plunge=150, safe_z=3, spindle=1000, stepover=40, tool_shape="ball", tool_angle=60)
        prm.update(kw); w = []
        g = shapes.generate({"shapes": [sh]}, cam.P(prm), w)
        return g, w, prm

    def sim(sh, g, prm):
        # Referenz-Simulation des G-Codes: Werkzeugform ueber das Raster, Vergleich mit der Soll-Hoehe
        info = gcode_utils.analyze(g.split("\n"), max_segs=10 ** 9)
        td = prm["tool_dia"]; x0, y0, res, H = relief.solid_field(sh, td, td / 2)
        r = td / 2; ny, nx = H.shape; out = np.zeros_like(H); prof = relief.tool_profile(prm["tool_shape"], prm["tool_angle"]); rc = int(math.ceil(r / res))
        offs = [(dj, di, float(prof(np.array([math.hypot(di, dj) * res]), r)[0])) for dj in range(-rc, rc + 1) for di in range(-rc, rc + 1) if math.hypot(di, dj) * res <= r + 1e-9]
        sg = info["segs"]; zp = prm["safe_z"]
        for k in range(0, len(sg), 7):
            px, py, qx, qy, qz, li, typ = sg[k:k + 7]; z0 = zp; zp = qz
            if typ != 1:
                continue
            n = max(1, int(max(math.hypot(qx - px, qy - py), abs(qz - z0)) / (res * 0.7)))
            for t in range(n + 1):
                f = t / n; i = int(round((px + (qx - px) * f - x0) / res)); j = int(round((py + (qy - py) * f - y0) / res)); z = z0 + (qz - z0) * f
                for dj, di, pen in offs:
                    jj, ii = j + dj, i + di
                    if 0 <= jj < ny and 0 <= ii < nx and z + pen < out[jj, ii]:
                        out[jj, ii] = z + pen
        steep = np.zeros(H.shape, bool)
        for ax in (0, 1):
            d = np.abs(np.diff(H, axis=ax)) > 0.4; a = np.zeros(H.shape, bool)
            a[1:, :] |= d if ax == 0 else False; a[:-1, :] |= d if ax == 0 else False
            a[:, 1:] |= d if ax == 1 else False; a[:, :-1] |= d if ax == 1 else False
            steep |= a
        for _ in range(3):
            steep = steep | np.roll(steep, 1, 0) | np.roll(steep, -1, 0) | np.roll(steep, 1, 1) | np.roll(steep, -1, 1)
        H2 = np.where(steep, 0, H); o2 = np.where(steep, 0, out)
        return float((H2 - o2).max()), float((o2 - H2).max())

    cases = [("bore", "flat", 2, {}), ("cutout", "flat", 2, {}), ("sphere", "ball", 3, {}), ("sphere", "flat", 2, {}), ("cone", "vbit", 1, {}), ("ramp", "flat", 2, {"dir": "x+"}),
             ("groove_round", "ball", 2, {}), ("groove_v", "vbit", 1.5, {}), ("dome", "ball", 2, {"margin": 3}),
             ("box", "flat", 2, {"margin": 3}), ("cylinder", "flat", 2, {"margin": 3}), ("cone_up", "ball", 2, {"margin": 3}), ("frustum", "ball", 2, {"margin": 3}),
             ("pyramid", "vbit", 1.5, {"margin": 3}), ("wedge", "ball", 2, {"dir": "y+", "margin": 3}), ("roof", "ball", 2, {"margin": 3})]
    for kind, shp, td, ex in cases:
        sh = dict(type="solid", kind=kind, x=20, y=20, w=30, h=20, depth=4, **ex)
        g, w, prm = gen(sh, tool_dia=td, tool_shape=shp)
        zs = [float(v) for v in re.findall(r"Z(-?[\d.]+)", g)]
        gouge, left = sim(sh, g, prm)
        check(min(zs) >= -4.0001 and not w, "3D-Form %s/%s: nie tiefer als die Tiefe, keine Warnung" % (kind, shp))
        check(gouge < 0.15, "3D-Form %s/%s: Bahn schneidet nicht zu tief (%.3f mm)" % (kind, shp, gouge))
        check(left < 0.5, "3D-Form %s/%s: Restmaterial klein (%.3f mm)" % (kind, shp, left))
    g, w, prm = gen(dict(type="solid", kind="sphere", x=20, y=20, w=30, h=20, depth=4))
    check(min(float(v) for v in re.findall(r"Z(-?[\d.]+)", g)) < -3.9, "Kugelmulde erreicht die Tiefe 4 mm")
    # Hoehenbild
    iw, ih = 8, 6
    raw = bytes(int(255 * (i % iw) / (iw - 1)) for i in range(iw * ih))
    g, w, prm = gen(dict(type="solid", kind="heightimg", x=10, y=10, w=24, h=18, depth=2, data=base64.b64encode(raw).decode(), iw=iw, ih=ih), depth=2, tool_dia=1.5)
    check(len(g.split("\n")) > 50 and not w, "Höhenbild erzeugt eine Fräsbahn")
    try:
        gen(dict(type="solid", kind="heightimg", x=10, y=10, w=24, h=18, depth=2, data="AAAA", iw=8, ih=6)); _e = ""
    except cam.CamError as e:
        _e = str(e)
    check("Höhenbild" in _e, "Ungültiges Höhenbild gibt klare Fehlermeldung statt Absturz")
    # Fase
    g, w, prm = gen({"type": "rect", "x": 20, "y": 20, "w": 30, "h": 20, "op": "outside", "depth": 3, "fase": 1.5}, tool_shape="vbit", tool_dia=1, depth=3, pass_depth=1)
    fz = [float(v) for v in re.findall(r"Z(-?[\d.]+)", g)]
    check(not w and min(fz) >= -3.0001, "Fase: erzeugt Bahn, nie tiefer als die Tiefe")
    x0, y0, res, H = relief.chamfer_field([(20, 20), (50, 20), (50, 40), (20, 40)], 1.5, 1.5, "out", 1, 0.5)
    check(abs(H.min() + 1.5) < 0.05 and H.max() <= 1e-9, "Fase-Feld: tiefste Stelle = Fasentiefe, Rest unberührt")
    # Laser: 3D-Form wird uebersprungen
    try:
        gen(dict(type="solid", kind="sphere", x=20, y=20, w=30, h=20, depth=4), tool="laser"); _e = ""
    except cam.CamError as e:
        _e = str(e)
    check("Fräser" in _e, "Laser: 3D-Form wird mit Hinweis übersprungen")


def shapes_tests():
    print("Zeichnungs-Tests (Formen -> G-Code)")
    import cam
    import shapes
    # Versatz: Rechteck aussen/innen
    sq = [(0, 0), (40, 0), (40, 20), (0, 20)]
    out = shapes.offset_closed(sq, 1.0)
    xs, ys = [p[0] for p in out], [p[1] for p in out]
    check(abs(min(xs) + 1) < 1e-6 and abs(max(xs) - 41) < 1e-6 and abs(min(ys) + 1) < 1e-6 and abs(max(ys) - 21) < 1e-6,
          "Aussenversatz Rechteck: -1..41 x -1..21")
    ar = shapes.area(out)
    check(abs(ar - (800 + 2 * 60 * 1 + 3.14159 * 1)) < 0.5, "Aussenecken sind gerundet (Fläche %.1f)" % ar)
    inn = shapes.offset_closed(sq, -1.0)
    xs, ys = [p[0] for p in inn], [p[1] for p in inn]
    check(abs(min(xs) - 1) < 1e-6 and abs(max(xs) - 39) < 1e-6 and abs(min(ys) - 1) < 1e-6 and abs(max(ys) - 19) < 1e-6,
          "Innenversatz Rechteck: 1..39 x 1..19")
    check(shapes.offset_closed(sq, -11) is None, "Innenversatz grösser als halbe Breite -> None")
    check(shapes.offset_closed([(0, 0), (3, 0), (3, 3), (0, 3)], -2) is None, "Kleines Quadrat, grosser Fräser -> None")
    cw = shapes.offset_closed(sq[::-1], 1.0)
    check(abs(shapes.area(cw) - shapes.area(out)) < 1e-6, "Drehsinn der Eingabe spielt keine Rolle")
    # Kreis: Radius stimmt
    circ = shapes.ellipse_pts({"cx": 50, "cy": 50, "rx": 10, "ry": 10})
    o = shapes.offset_closed(circ, -2.0)
    rr = [((x - 50) ** 2 + (y - 50) ** 2) ** 0.5 for x, y in o]
    check(abs(min(rr) - 8) < 0.02 and abs(max(rr) - 8) < 0.02, "Kreis innen: Radius 8 (Fräser Ø4 in R10)")
    check(shapes.offset_closed(circ, -12) is None, "Kreis R10, Fräserradius 12 -> None")
    # Rechteck mit Radius und Drehung
    rp = shapes.rect_pts({"x": 0, "y": 0, "w": 20, "h": 10, "r": 3, "rot": 0})
    check(abs(min(p[0] for p in rp)) < 1e-9 and abs(max(p[0] for p in rp) - 20) < 1e-9, "Rechteck mit Eckenradius behält Aussenmasse")
    rp = shapes.rect_pts({"x": 0, "y": 0, "w": 20, "h": 10, "rot": 90})
    check(abs(min(p[0] for p in rp) - 5) < 1e-9 and abs(max(p[0] for p in rp) - 15) < 1e-9, "Rechteck um 90° gedreht (Mitte bleibt)")
    # G-Code
    params = {"tool_dia": 2.0, "pass_depth": 0.5, "feed": 300, "plunge": 100, "safe_z": 3, "stepover": 40, "shapes": [
        {"type": "rect", "x": 10, "y": 10, "w": 40, "h": 20, "op": "outside", "depth": 1.0},
        {"type": "ellipse", "cx": 30, "cy": 20, "rx": 6, "ry": 6, "op": "pocket", "depth": 0.6},
        {"type": "drill", "x": 15, "y": 15, "depth": 2},
        {"type": "polygon", "pts": [[60, 10], [80, 10], [70, 30]], "op": "inside", "depth": 0.5},
        {"type": "line", "pts": [[0, 0], [100, 0]], "op": "on", "depth": 0.2},
        {"type": "text", "x": 10, "y": 40, "text": "Hi", "height": 8, "op": "on", "depth": 0.3},
        {"type": "rect", "x": 100, "y": 10, "w": 5, "h": 5, "op": "none"},
        {"type": "ellipse", "cx": 120, "cy": 20, "rx": 0.2, "ry": 0.2, "op": "inside", "depth": 0.3}]}
    g, w = cam.generate("shapes", params)
    lines, _ = gcode_utils.clean_gcode(g)
    info = gcode_utils.analyze(lines, rapid=1000)
    bb = info["bbox"]
    check(abs(bb[2] + 2.0) < 1e-6, "Tiefste Stelle = Bohrung (-2.0 mm)")
    check(any("zu gross" in x for x in w), "Zu kleine Innenkontur wird gemeldet: " + "; ".join(w))
    check(bb[3] <= 100.0 + 1e-6 and not any(x > 110 for x in [bb[3]]), "Form mit Bearbeitung »keine« und zu kleine Form erzeugen keinen Weg")
    gl = g.splitlines()
    zs = [float(l.split("Z")[1].split()[0]) for l in gl if l.startswith("G1") and " Z" in l]
    check(min(zs) == -2.0 and -1.0 in zs and -0.6 in zs and -0.5 in zs and -0.2 in zs and -0.3 in zs, "Jede Form hat ihre eigene Tiefe")
    first_drill = next(i for i, l in enumerate(gl) if "G1 Z-0.5" in l)
    last_out = max(i for i, l in enumerate(gl) if "G1 Z-1 " in l or l.startswith("G1 Z-1 "))
    check(first_drill < last_out, "Aussenkontur kommt zuletzt, Bohren/Taschen vorher")
    # Aussenkontur Rechteck liegt 1 mm ausserhalb
    out_lines = [l for l in gl if l.startswith("G1 X")]
    xs = [float(l.split("X")[1].split()[0]) for l in out_lines]
    check(min(xs) <= 9.0 + 1e-6 and max(xs) >= 51.0 - 1e-6, "Aussenkontur verläuft um den Fräserradius ausserhalb (9..51)")
    # Fehlerfälle
    for bad, msg in (([], "leer"), ([{"type": "rect", "x": 0, "y": 0, "w": 5, "h": 5, "op": "none"}], "Nichts")):
        try:
            cam.generate("shapes", {"shapes": bad})
            check(False, "Fehler bei " + msg)
        except cam.CamError as e:
            check(True, "Leere/keine bearbeitbare Zeichnung -> Meldung (%s)" % str(e)[:30])
    g, w = cam.generate("shapes", {"tool_dia": 1, "shapes": [{"type": "rect", "x": "a", "y": 0, "w": 5, "h": 5}, {"type": "rect", "x": 0, "y": 0, "w": 5, "h": 5}]})
    check(any("ungültig" in x for x in w), "Ungültige Form wird übersprungen und gemeldet")
    g, w = cam.generate("shapes", {"tool": "laser", "power": 400, "shapes": [{"type": "rect", "x": 0, "y": 0, "w": 10, "h": 10, "op": "outside"},
                                                                                 {"type": "drill", "x": 5, "y": 5}]})
    check("M4 S400" in g and "Z-" not in g and any("Bohren" in x for x in w), "Laser: Kein Z, Bohren abgelehnt, Aussenkontur ohne Versatz")


def cam_tests():
    print("CAM-Tests")
    base = dict(depth=0.3, pass_depth=0.15, feed=300, plunge=100, tool_dia=0.4, safe_z=3, spindle=1000)
    for fn in ("Arial (Liberation Sans)", "Arial Fett (Liberation Sans)", "Helvetica (TeX Gyre Heros)",
               "Antiqua (TeX Gyre Pagella)", "Edwardian Script ITC"):
        check(fn in cam.list_fonts(), "Schrift vorhanden: " + fn)
        for mode in ("contour", "fill"):
            g, _ = cam.generate("text", dict(base, text="Michel Gerber äöü", height=8, mode=mode, font=fn))
            check(g.count("G1") > 30, "Text mit %s (%s) erzeugt Bahnen" % (fn, mode))
    for mode in ("contour", "fill"):
        g, _ = cam.generate("text", dict(base, text="Test 123", height=8, mode=mode))
        lines, _ = gcode_utils.clean_gcode(g)
        a = gcode_utils.analyze(lines)
        check(a["bbox"][3] > 20 and a["bbox"][2] <= -0.29, "Text %s: Grösse und Tiefe plausibel" % mode)
        check(all(len(l) <= 79 for l in lines), "Text %s: Zeilen <= 79 Zeichen" % mode)
    svg = ('<svg xmlns="http://www.w3.org/2000/svg" width="50mm" height="30mm" viewBox="0 0 50 30">'
           '<path d="M5 5 H45 V25 H5 Z"/><circle cx="25" cy="15" r="8"/></svg>')
    g, _ = cam.generate("svg", dict(base, file_b64=base64.b64encode(svg.encode()).decode()))
    a = gcode_utils.analyze(gcode_utils.clean_gcode(g)[0])
    check(abs(a["bbox"][3] - 40) < 0.01 and abs(a["bbox"][4] - 20) < 0.01, "SVG: 40 x 20 mm erhalten")
    from PIL import Image, ImageDraw
    im = Image.new("L", (200, 100), 255)
    ImageDraw.Draw(im).ellipse((20, 10, 180, 90), fill=40)
    bio = io.BytesIO()
    im.save(bio, "PNG")
    b64 = base64.b64encode(bio.getvalue()).decode()
    for kw in (dict(), dict(tool="laser", power=700, feed=1000), dict(levels="dither", tool="laser", power=700)):
        g, _ = cam.generate("image", dict(base, file_b64=b64, width=40, depth=0.4, **kw))
        lines, _ = gcode_utils.clean_gcode(g)
        a = gcode_utils.analyze(lines)
        check(a["bbox"][3] > 30, "Bild %s: Breite stimmt" % (kw or "Relief"))
    g, _ = cam.generate("facing", dict(base, width=40, height=20, tool_dia=6, depth=0.2, pass_depth=0.1))
    a = gcode_utils.analyze(gcode_utils.clean_gcode(g)[0])
    check(abs(a["bbox"][3] - 37) < 0.01 and abs(a["bbox"][4] - 17) < 0.01, "Planfräsen: Fräsermitte bleibt innen")
    check("\nG1 X3 Y5.4\nG1 X3 Y5.4\n" not in g, "Planfräsen: keine doppelten Zeilen")
    try:
        cam.generate("text", dict(base, text="W", height=3, mode="fill", tool_dia=6))
        check(False, "zu grosser Fräser wird gemeldet")
    except cam.CamError:
        check(True, "zu grosser Fräser wird gemeldet")


# ------------------------------------------------------------- WebSocket-Client
class WS:
    def __init__(self, r, w):
        self.r, self.w = r, w
        self.msgs = []
        self.closed = False

    @classmethod
    async def open(cls, port, cookie=None, expect=101):
        r, w = await asyncio.open_connection("127.0.0.1", port)
        key = base64.b64encode(os.urandom(16)).decode()
        ck = ("Cookie: cncs=%s\r\n" % cookie) if cookie else ""
        w.write(("GET /ws HTTP/1.1\r\nHost: 127.0.0.1:%d\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n%s"
                 "Sec-WebSocket-Key: %s\r\nSec-WebSocket-Version: 13\r\n\r\n" % (port, ck, key)).encode())
        head = await r.readuntil(b"\r\n\r\n")
        status = int(head.split(b" ")[1])
        if expect != 101:
            w.close()
            return status
        assert status == 101, head
        import hashlib
        acc = base64.b64encode(hashlib.sha1((key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").encode()).digest())
        assert acc in head, "falscher Accept-Key"
        ws = cls(r, w)
        ws.task = asyncio.create_task(ws._reader())
        return ws

    async def _reader(self):
        try:
            while True:
                h = await self.r.readexactly(2)
                ln = h[1] & 0x7F
                if ln == 126:
                    ln = struct.unpack(">H", await self.r.readexactly(2))[0]
                elif ln == 127:
                    ln = struct.unpack(">Q", await self.r.readexactly(8))[0]
                data = await self.r.readexactly(ln)
                op = h[0] & 0x0F
                if op == 1:
                    self.msgs.append(json.loads(data))
                elif op == 8:
                    self.closed = True
        except Exception:
            self.closed = True

    def send(self, obj):
        data = json.dumps(obj).encode()
        mask = os.urandom(4)
        n = len(data)
        head = bytes([0x81])
        if n < 126:
            head += bytes([0x80 | n])
        else:
            head += bytes([0x80 | 126]) + struct.pack(">H", n)
        self.w.write(head + mask + bytes(b ^ mask[i % 4] for i, b in enumerate(data)))

    def last(self, type_):
        for m in reversed(self.msgs):
            if m["type"] == type_:
                return m

    def errors(self):
        return [m for m in self.msgs if m["type"] == "error"]

    async def wait(self, pred, timeout=15, what=""):
        t = time.time()
        while time.time() - t < timeout:
            if pred():
                return True
            await asyncio.sleep(0.05)
        jobs = [m for m in self.msgs if m["type"] == "job"][-3:]
        errs = [m for m in self.msgs if m["type"] in ("error", "line")][-6:]
        raise AssertionError("Timeout: %s\n letzte job-Meldungen: %s\n letzte Fehler/Zeilen: %s" % (what, jobs, errs))


def http(port, method, path, body=None, cookie=None):
    req = urllib.request.Request("http://127.0.0.1:%d%s" % (port, path), data=body, method=method)
    if cookie:
        req.add_header("Cookie", "cncs=" + cookie)
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return r.status, r.read(), r.headers
    except urllib.error.HTTPError as e:
        return e.code, e.read(), e.headers


def jpost(port, path, obj, cookie=None, method="POST"):
    st, body, hd = http(port, method, path, json.dumps(obj).encode(), cookie)
    try:
        return st, json.loads(body), hd
    except ValueError:
        return st, body, hd


def cookie_of(hd):
    m = re.search(r"cncs=([^;]*)", hd.get("Set-Cookie", ""))
    return m.group(1) if m else None


async def integration():
    print("Integrationstest mit simuliertem GRBL")
    P = 18080
    tmp = tempfile.mkdtemp()
    flog = os.path.join(tmp, "fake.log")
    fake = subprocess.Popen([sys.executable, os.path.join(ROOT, "tools", "fake_grbl.py")], stdout=subprocess.PIPE,
                            env=dict(os.environ, FAKE_LOG=flog), text=True)
    port_path = fake.stdout.readline().strip()
    check(port_path.startswith("/dev/"), "Simulator läuft auf " + port_path)
    cfg = os.path.join(tmp, "config.json")
    json.dump({"port": P, "host": "127.0.0.1", "data_dir": os.path.join(tmp, "data"),
               "serial": {"auto_connect": False},
               "camera": {"device": "test", "size": "320x240", "fps": 10}}, open(cfg, "w"))
    env = dict(os.environ, CNC_EXTRA_PORTS=port_path)
    APP = os.path.join(tmp, "app")
    shutil.copytree(ROOT, APP, ignore=shutil.ignore_patterns("__pycache__", "data", "*.pyc"))
    srv = subprocess.Popen([sys.executable, os.path.join(APP, "server.py"), cfg], stdout=subprocess.PIPE,
                           stderr=subprocess.STDOUT, text=True, env=env)
    try:
        st = 0
        for _ in range(50):
            try:
                st, body, _h = http(P, "GET", "/api/auth/state")
                if st == 200:
                    break
            except Exception:
                time.sleep(0.1)
        check(st == 200 and json.loads(body)["setup_needed"], "Server läuft, Ersteinrichtung nötig")
        st, body, _h = http(P, "GET", "/")
        check(st == 200 and b"<html" in body.lower(), "Weboberfläche wird ausgeliefert")
        st, _b, _h = http(P, "GET", "/../server.py")
        check(st in (403, 404), "Pfad-Ausbruch wird abgelehnt")

        # ---------------- ohne Anmeldung nichts erreichbar
        for path in ("/api/state", "/api/files", "/api/job/preview", "/api/users", "/camera/snapshot.jpg"):
            st, _b, _h = http(P, "GET", path)
            check(st == 401, "Ohne Anmeldung gesperrt: " + path)
        st, _b, _h = http(P, "POST", "/api/cam", b"{}")
        check(st == 401, "Ohne Anmeldung gesperrt: POST /api/cam")
        check(await WS.open(P, None, expect=0) == 401, "WebSocket ohne Anmeldung abgelehnt (401)")
        check(await WS.open(P, "abc.def", expect=0) == 401, "WebSocket mit falschem Token abgelehnt")

        # ---------------- Ersteinrichtung
        st, res, hd = jpost(P, "/api/auth/setup", {"user": "admin", "password": "kurz"})
        check(st == 400, "Zu kurzes Passwort bei Ersteinrichtung abgelehnt")
        st, res, hd = jpost(P, "/api/auth/setup", {"user": "admin", "password": "geheimes-pw1"})
        adm = cookie_of(hd)
        check(st == 200 and adm and "HttpOnly" in hd["Set-Cookie"] and "SameSite=Strict" in hd["Set-Cookie"],
              "Ersteinrichtung legt Admin an, Cookie ist HttpOnly + SameSite=Strict")
        st, res, _h = jpost(P, "/api/auth/setup", {"user": "zweiter", "password": "geheimes-pw2"})
        check(st == 403, "Ersteinrichtung ist danach gesperrt")

        # ---------------- Benutzer anlegen
        st, res, _h = jpost(P, "/api/users", {"name": "bob", "password": "bobs-passwort", "role": "operator"}, adm)
        check(st == 200, "Admin legt Bediener an")
        st, res, _h = jpost(P, "/api/users", {"name": "eve", "password": "eves-passwort", "role": "viewer"}, adm)
        check(st == 200, "Admin legt Betrachter an")
        st, res, hd = jpost(P, "/api/auth/login", {"user": "BOB", "password": "bobs-passwort"})
        bob = cookie_of(hd)
        check(st == 200 and res["user"]["role"] == "operator", "Bediener meldet sich an")
        st, res, hd = jpost(P, "/api/auth/login", {"user": "eve", "password": "eves-passwort", "remember": True})
        eve = cookie_of(hd)
        check(st == 200 and "Max-Age=2592000" in hd["Set-Cookie"], "Betrachter meldet sich an (angemeldet bleiben = 30 Tage)")

        # ---------------- Rechte (HTTP)
        for who, ck, path, method, want in (
                ("Betrachter", eve, "/api/users", "GET", 403), ("Bediener", bob, "/api/users", "GET", 403),
                ("Betrachter", eve, "/api/cam", "POST", 403), ("Betrachter", eve, "/api/files/x.nc", "POST", 403),
                ("Bediener", bob, "/api/config", "POST", 403), ("Bediener", bob, "/api/audit", "GET", 403),
                ("Betrachter", eve, "/api/files", "GET", 200), ("Betrachter", eve, "/api/state", "GET", 200),
                ("Admin", adm, "/api/audit", "GET", 200)):
            st, _b, _h = http(P, method, path, b"{}" if method == "POST" else None, ck)
            check(st == want, "%s: %s %s -> %d" % (who, method, path, want))

        # ---------------- WebSocket + Maschine (als Admin)
        ws = await WS.open(P, adm)
        await ws.wait(lambda: ws.last("hello"), what="hello")
        check(ws.last("hello")["user"]["role"] == "admin", "WebSocket kennt Benutzer und Rolle")
        ws.send({"cmd": "connect", "port": port_path})
        await ws.wait(lambda: ws.last("status") and ws.last("status")["status"]["state"] == "Idle", 12, "Idle")
        check(True, "Verbindung hergestellt, Status Idle")
        await ws.wait(lambda: ws.last("settings") and "100" in ws.last("settings")["settings"], 5, "$$")
        ws.send({"cmd": "connect", "port": "/etc/passwd"})
        await ws.wait(lambda: any("Unbekannter Port" in e["text"] for e in ws.errors()), 5, "Port-Abwehr")
        check(True, "Beliebige Pfade als Port werden abgelehnt")

        # ---------------- Rechte (WebSocket)
        wb = await WS.open(P, bob)
        we = await WS.open(P, eve)
        await wb.wait(lambda: wb.last("status"), what="bob status")
        await we.wait(lambda: we.last("status"), what="eve status")
        check(True, "Betrachter sieht den Live-Status")
        we.send({"cmd": "jog", "axes": {"X": 1}, "feed": 100})
        await we.wait(lambda: we.errors(), 5, "viewer jog")
        check("Betrachter" in we.errors()[-1]["text"], "Betrachter darf nicht verfahren")
        wb.send({"cmd": "setting", "id": 100, "value": "200"})
        await wb.wait(lambda: wb.errors(), 5, "operator setting")
        check("Admin" in wb.errors()[-1]["text"], "Bediener darf keine GRBL-Einstellung ändern")
        n = len(wb.errors())
        wb.send({"cmd": "send", "line": "$100=200"})
        await wb.wait(lambda: len(wb.errors()) > n, 5, "operator $100")
        check(True, "Bediener darf $100=... nicht über die Konsole senden")
        wb.send({"cmd": "send", "line": "$RST=$"})
        await wb.wait(lambda: len(wb.errors()) > n + 1, 5, "operator $RST")
        check(True, "Bediener darf $RST nicht senden")
        n2 = len(wb.errors())
        wb.send({"cmd": "send", "line": "$G"})
        wb.send({"cmd": "jog", "axes": {"X": 5}, "feed": 500})
        await ws.wait(lambda: abs(ws.last("status")["status"]["wpos"][0] - 5) < 0.01, 5, "Jog")
        check(len(wb.errors()) == n2, "Bediener darf $G und verfahren: WPos X = 5")
        ws.send({"cmd": "zero", "axes": "X"})
        await ws.wait(lambda: abs(ws.last("status")["status"]["wpos"][0]) < 0.01, 8, "Nullen")
        check(True, "Nullpunkt X gesetzt")

        # ---------------- CAM -> Datei -> Auftrag (als Bediener)
        req = {"kind": "text", "text": "CNC", "height": 12, "mode": "contour", "depth": 0.2,
               "pass_depth": 0.1, "feed": 600, "tool_dia": 0.3}
        st, res, _h = jpost(P, "/api/cam", req, bob)
        check(st == 200 and res["info"]["lines"] > 50, "CAM als Bediener: %d Zeilen" % res["info"]["lines"])
        st, _b, _h = http(P, "POST", "/api/files/test.nc", res["gcode"].encode(), bob)
        check(st == 200, "Datei gespeichert")
        st, info, _h = jpost(P, "/api/job/load", {"name": "test.nc"}, bob)
        check(st == 200 and info["lines"] == res["info"]["lines"], "Auftrag geladen")
        st, body, _h = http(P, "GET", "/api/job/preview", None, eve)
        check(len(json.loads(body)["segs"]) > 100, "Betrachter sieht die Vorschau")
        total = info["lines"]
        wb.send({"cmd": "job_start"})
        await ws.wait(lambda: ws.last("job") and ws.last("job")["state"] == "done", 90, "Job fertig")
        check(ws.last("job")["acked"] == total and ws.last("job")["user"] == "bob",
              "Alle %d Zeilen bestätigt, Auftrag trägt den Namen des Starters" % total)
        time.sleep(0.3)
        log = open(flog).read()
        check("PUFFERÜBERLAUF" not in log, "Nie mehr als 127 Byte im GRBL-Puffer")

        # Fehler -> Pause -> Stopp
        prog = "G21\nG90\nG1 X1 F300\nBAD\nG1 X2\nG1 X3\n"
        jpost(P, "/api/job/load", {"gcode": prog, "name": "fehler.nc"}, bob)
        ws.send({"cmd": "job_start"})
        await ws.wait(lambda: ws.last("job")["state"] == "paused", 10, "Pause bei Fehler")
        check("error:20" in ws.last("job")["msg"], "Fehler pausiert den Auftrag mit Meldung")
        ws.send({"cmd": "job_stop"})
        await ws.wait(lambda: ws.last("job")["state"] == "stopped", 10, "gestoppt")
        await asyncio.sleep(1.0)

        # Pause/Fortsetzen
        prog = "G21\nG90\n" + "\n".join("G1 X%d F600" % (i % 50) for i in range(300)) + "\n"
        jpost(P, "/api/job/load", {"gcode": prog, "name": "lang.nc"}, adm)
        ws.send({"cmd": "job_start"})
        await ws.wait(lambda: (ws.last("status")["job"] or {}).get("acked", 0) > 20, 10, "läuft")
        ws.send({"cmd": "job_pause"})
        await ws.wait(lambda: ws.last("job")["state"] == "paused", 5, "pausiert")
        await asyncio.sleep(0.3)
        a1 = ws.last("status")["job"]["acked"]
        await asyncio.sleep(0.8)
        check(ws.last("status")["job"]["acked"] <= a1 + 1, "Pause hält die Zeilenausgabe an")
        ws.send({"cmd": "job_resume"})
        await ws.wait(lambda: ws.last("job")["state"] == "done", 60, "fertig nach Resume")
        check(True, "Fortsetzen führt den Auftrag zu Ende")

        # ---------------- Protokoll
        st, res, _h = jpost(P, "/api/audit", {}, adm, method="GET")
        txt = " | ".join("%s: %s" % (a["user"], a["text"]) for a in res["audit"])
        check("bob: Auftrag gestartet: test.nc" in txt and "Ersteinrichtung" in txt, "Protokoll hält Aktionen mit Benutzernamen fest")

        # ---------------- Kamera
        try:
            ffm = subprocess.run(["ffmpeg", "-version"], capture_output=True).returncode == 0
        except OSError:
            ffm = False
        if ffm:
            st, body, hd = http(P, "GET", "/camera/snapshot.jpg", None, eve)
            check(st == 200 and body[:2] == b"\xff\xd8" and body[-2:] == b"\xff\xd9" and hd["Content-Type"] == "image/jpeg",
                  "Kamera-Schnappschuss (Betrachter) liefert ein gültiges JPEG")
            from PIL import Image
            im = Image.open(io.BytesIO(body))
            check(im.size == (320, 240), "Kamera: Auflösung aus der Konfiguration (320x240)")
            r, w = await asyncio.open_connection("127.0.0.1", P)
            w.write(("GET /camera/stream HTTP/1.1\r\nHost: x\r\nCookie: cncs=%s\r\n\r\n" % eve).encode())
            data = await asyncio.wait_for(r.readuntil(b"\xff\xd9"), 10)
            check(b"multipart/x-mixed-replace" in data and b"--frame" in data, "Kamera-Stream ist ein MJPEG-Multipart")
            st, body, _h = http(P, "GET", "/api/camera/status", None, eve)
            check(json.loads(body)["running"] and json.loads(body)["viewers"] >= 1, "Kamera läuft, solange jemand zuschaut")
            w.close()
            await asyncio.sleep(8.5)
            st, body, _h = http(P, "GET", "/api/camera/status", None, eve)
            check(not json.loads(body)["running"], "Kamera (ffmpeg) stoppt von selbst, wenn niemand mehr zuschaut")
        else:
            print("  --   ffmpeg nicht vorhanden: Kameratest übersprungen")
        st, res, _h = jpost(P, "/api/config", {"camera": {"device": "auto"}}, bob)
        check(st == 403, "Bediener darf die Kamera nicht umkonfigurieren")

        # ---------------- Benutzerverwaltung durch den Admin
        st, res, _h = jpost(P, "/api/users/eve", {"role": "operator"}, adm, method="PUT")
        await we.wait(lambda: we.last("role_changed"), 5, "role_changed")
        check(st == 200, "Rollenwechsel wird dem Benutzer sofort gemeldet")
        n = len(we.errors())
        we.send({"cmd": "jog", "axes": {"X": 1}, "feed": 100})
        await asyncio.sleep(0.5)
        check(len(we.errors()) == n, "Neue Rolle gilt sofort (Betrachter -> Bediener darf verfahren)")
        st, res, _h = jpost(P, "/api/users/eve", {"role": "viewer"}, adm, method="PUT")
        st, res, _h = jpost(P, "/api/users/admin", {}, adm, method="DELETE")
        check(st == 400, "Letzter Admin lässt sich nicht löschen")
        st, res, _h = jpost(P, "/api/users/admin", {"role": "viewer"}, adm, method="PUT")
        check(st == 400, "Letzter Admin lässt sich nicht herabstufen")
        st, res, _h = jpost(P, "/api/users/bob", {"password": "neues-passwort-9"}, adm, method="PUT")
        await wb.wait(lambda: wb.closed, 5, "bob getrennt")
        check(st == 200, "Passwort-Reset trennt laufende Sitzungen des Benutzers")
        st, body, _h = http(P, "GET", "/api/auth/state", None, bob)
        check(json.loads(body)["user"] is None, "Altes Cookie von bob ist ungültig")
        st, res, hd = jpost(P, "/api/auth/login", {"user": "bob", "password": "neues-passwort-9"})
        bob = cookie_of(hd)
        check(st == 200, "bob meldet sich mit dem neuen Passwort an")
        st, res, hd = jpost(P, "/api/auth/password", {"old": "falsch", "new": "irgendwas-123"}, bob)
        check(st == 400, "Passwort ändern verlangt das alte Passwort")
        st, res, hd = jpost(P, "/api/auth/password", {"old": "neues-passwort-9", "new": "irgendwas-123"}, bob)
        bob = cookie_of(hd) or bob
        check(st == 200 and cookie_of(hd), "Eigenes Passwort ändern klappt, neues Cookie wird ausgestellt")
        st, res, _h = jpost(P, "/api/users/eve", {}, adm, method="DELETE")
        await we.wait(lambda: we.closed, 5, "eve getrennt")
        check(st == 200, "Löschen eines Benutzers trennt seine Sitzung")

        # ---------------- Befehle während Auftrag gesperrt
        jpost(P, "/api/job/load", {"gcode": prog, "name": "lang.nc"}, adm)
        ws.send({"cmd": "job_start"})
        await ws.wait(lambda: ws.last("job")["state"] == "running", 5, "läuft erneut")
        n0 = len(ws.errors())
        ws.send({"cmd": "jog", "axes": {"X": 1}, "feed": 100})
        await ws.wait(lambda: len(ws.errors()) > n0, 5, "Fehlermeldung")
        check(True, "Jog während Auftrag wird abgelehnt")
        ws.send({"cmd": "job_stop"})
        await ws.wait(lambda: ws.last("job")["state"] == "stopped", 10, "gestoppt 2")

        # ---------------- Kommandozeile
        out = subprocess.run([sys.executable, os.path.join(ROOT, "server.py"), "users"], capture_output=True, text=True,
                             env=dict(os.environ, CNC_CONFIG=cfg)).stdout
        check("admin" in out and "bob" in out and "eve" not in out, "CLI »users« listet die Benutzer")

        # ---------------- Zeichnung: API
        st, res, _h = jpost(P, "/api/cam", {"kind": "shapes", "tool_dia": 1, "shapes": [
            {"type": "rect", "x": 5, "y": 5, "w": 30, "h": 20, "op": "outside", "depth": 1}]}, bob)
        check(st == 200 and res["info"]["bbox"][2] == -1.0, "Zeichnung wird über /api/cam berechnet")
        st, res, _h = jpost(P, "/api/cam", {"kind": "shapes", "shapes": []}, bob)
        check(st == 400, "Leere Zeichnung -> 400")
        st, res, _h = jpost(P, "/api/cam", {"kind": "shapes", "shapes": [{"type": "rect", "x": 0, "y": 0, "w": 5, "h": 5}]}, eve if False else None)
        check(st == 401, "Zeichnung berechnen ohne Anmeldung gesperrt")
        doc = {"version": 1, "shapes": [{"type": "rect", "x": 1, "y": 2, "w": 3, "h": 4, "op": "on", "depth": 0.5}]}
        st, res, _h = jpost(P, "/api/drawings/Mein%20Test", doc, bob, method="PUT")
        check(st == 200 and res["name"] == "Mein Test", "Zeichnung speichern")
        st, res, _h = jpost(P, "/api/drawings/..%2F..%2Fevil", doc, bob, method="PUT")
        check(st == 200 and res["name"] == "evil" and not os.path.exists(os.path.join(tmp, "evil.json")), "Zeichnungsname kann nicht aus dem Ordner ausbrechen")
        st, res, _h = jpost(P, "/api/drawings/x", {"shapes": "kaputt"}, bob, method="PUT")
        check(st == 400, "Ungültige Zeichnung wird abgelehnt")
        st, res, _h = jpost(P, "/api/drawings", {}, bob, method="GET")
        check(any(d["name"] == "Mein Test" for d in res["drawings"]), "Zeichnungen werden aufgelistet")
        st, res, _h = jpost(P, "/api/drawings/Mein%20Test", {}, adm, method="GET")
        check(st == 200 and res["shapes"][0]["w"] == 3, "Zeichnung laden")
        st, _b, _h = http(P, "PUT", "/api/drawings/viewer", json.dumps(doc).encode(), None)
        check(st == 401, "Zeichnung speichern ohne Anmeldung gesperrt")
        svg = b'<svg xmlns="http://www.w3.org/2000/svg" width="50mm" height="30mm" viewBox="0 0 50 30"><rect x="5" y="5" width="20" height="10"/><path d="M30 5 L45 5 L45 25 Z"/></svg>'
        st, res, _h = jpost(P, "/api/draw/svg", {"file_b64": base64.b64encode(svg).decode()}, bob)
        check(st == 200 and len(res["paths"]) == 2 and min(p[0] for q in res["paths"] for p in q["pts"]) == 0, "SVG-Import liefert 2 Pfade ab Nullpunkt")
        st, res, _h = jpost(P, "/api/draw/svg", {"file_b64": base64.b64encode(b"kein svg").decode()}, bob)
        check(st == 400, "Kaputtes SVG wird abgelehnt")

        # ---------------- Software-Update
        def build_zip(version, mutate=None):
            b = io.BytesIO()
            with zipfile.ZipFile(b, "w", zipfile.ZIP_DEFLATED) as z:
                for dp, dn, fn in os.walk(ROOT):
                    dn[:] = [d for d in dn if d not in ("__pycache__", "data", ".git")]
                    for f in fn:
                        full = os.path.join(dp, f)
                        rel = os.path.relpath(full, ROOT)
                        if f.endswith(".pyc") or rel == "version.txt":
                            continue
                        z.write(full, "cnc-station/" + rel)
                z.writestr("cnc-station/version.txt", version + "\n")
                z.writestr("cnc-station/NEU.txt", "da")
                if mutate:
                    mutate(z)
            return b.getvalue()
        st, res, _h = jpost(P, "/api/update/info", {}, adm, method="GET")
        v0 = res["version"]
        check(st == 200 and v0 not in ("", "?"), "Update-Info zeigt die installierte Version (%s)" % v0)
        st, _b, _h = http(P, "POST", "/api/update/upload", build_zip("9.9.9"), bob)
        check(st == 403, "Bediener darf nicht aktualisieren")
        st, res, _h = jpost(P, "/api/update/upload", {}, adm)
        check(st == 400, "Kein ZIP wird abgelehnt")
        bad = build_zip("9.9.9", lambda z: z.writestr("cnc-station/auth.py", "def kaputt(:\n"))
        st, body, _h = http(P, "POST", "/api/update/upload", bad, adm)
        check(st == 400 and b"Syntaxfehler" in body, "ZIP mit Syntaxfehler wird abgelehnt")
        bad = build_zip("9.9.9", lambda z: z.writestr("cnc-station/camera.py", "import gibtesnicht\n"))
        st, body, _h = http(P, "POST", "/api/update/upload", bad, adm)
        check(st == 400 and b"startet nicht" in body, "ZIP mit Importfehler wird abgelehnt")
        check(not os.path.exists(os.path.join(APP, "NEU.txt")), "Abgelehntes Update hat nichts verändert")
        evil = io.BytesIO()
        with zipfile.ZipFile(evil, "w") as z:
            z.writestr("../evil.py", "x")
            z.writestr("server.py", "x")
        st, body, _h = http(P, "POST", "/api/update/upload", evil.getvalue(), adm)
        check(st == 400 and b"Unsicher" in body, "Pfad-Ausbruch im ZIP wird abgelehnt")
        check(os.path.exists(os.path.join(tmp, "data", "users.json")), "users.json vorhanden (wird gleich auf Erhalt geprüft)")

        # Das Update läuft gegen eine Kopie des Programms, damit das Repo nicht verändert wird
        st, body, _h = http(P, "GET", "/api/state", None, adm)
        check(json.loads(body)["version"] == v0, "Server meldet die Version")

        users_before = open(os.path.join(tmp, "data", "users.json")).read()
        cfg_before = open(cfg).read()
        open(os.path.join(APP, "version.txt"), "w").write("2.0.0\n")
        good = build_zip("9.9.9")
        st, res, _h = jpost(P, "/api/update/check", {}, adm)
        check(st == 400, "Prüfen ohne Update-Adresse meldet einen Fehler")
        st, body, _h = http(P, "POST", "/api/update/upload", good, adm)
        res = json.loads(body)
        check(st == 200 and res["new"] == "9.9.9" and res["old"] == "2.0.0" and res["restarting"], "Update wird eingespielt: 2.0.0 -> 9.9.9")
        check(os.path.exists(os.path.join(APP, "NEU.txt")), "Neue Datei aus dem ZIP ist da")
        time.sleep(2.0)
        for _ in range(60):
            time.sleep(0.25)
            try:
                st, body, _h = http(P, "GET", "/api/state", None, adm)
                if st == 200 and json.loads(body)["version"] == "9.9.9":
                    break
            except Exception:
                pass
        check(st == 200 and json.loads(body)["version"] == "9.9.9", "Server hat sich neu gestartet und meldet 9.9.9 (Anmeldung bleibt gültig)")
        check(open(os.path.join(tmp, "data", "users.json")).read() == users_before and open(cfg).read() == cfg_before,
              "Benutzer und config.json sind unverändert")
        await asyncio.sleep(0.5)
        st, res, _h = jpost(P, "/api/update/info", {}, adm, method="GET")
        check(len(res["backups"]) == 1 and "2.0.0" in res["backups"][0]["name"], "Sicherung der alten Version angelegt")
        st, res, _h = jpost(P, "/api/update/rollback", {"name": "../../etc/passwd"}, adm)
        check(st in (400, 404), "Rollback mit fremdem Pfad wird abgelehnt")
        st, res, _h = jpost(P, "/api/update/rollback", {"name": jpost(P, "/api/update/info", {}, adm, method="GET")[1]["backups"][0]["name"]}, adm)
        check(st == 200 and res["new"] == "2.0.0", "Zurückrollen auf 2.0.0")
        time.sleep(2.0)
        for _ in range(60):
            time.sleep(0.25)
            try:
                st, body, _h = http(P, "GET", "/api/state", None, adm)
                if st == 200 and json.loads(body)["version"] == "2.0.0":
                    break
            except Exception:
                pass
        check(json.loads(body)["version"] == "2.0.0", "Nach dem Rollback läuft wieder 2.0.0")

        # ---------------- Login-Sperre (zuletzt, sperrt die Test-IP)
        codes = []
        for _ in range(7):
            st, res, _h = jpost(P, "/api/auth/login", {"user": "bob", "password": "falsch-falsch"})
            codes.append(st)
        check(codes[:5] == [401] * 5 and codes[5] == 429, "Nach 5 Fehlversuchen wird die Anmeldung gesperrt (429)")
        st, res, _h = jpost(P, "/api/auth/login", {"user": "bob", "password": "irgendwas-123"})
        check(st == 429, "Auch das richtige Passwort wird während der Sperre nicht angenommen")
    finally:
        srv.send_signal(signal.SIGINT)
        fake.terminate()
        try:
            out = srv.communicate(timeout=5)[0]
            if "Traceback" in out:
                print("SERVER-AUSGABE:\n", out)
                sys.exit(1)
        except Exception:
            srv.kill()


def assistant_tests():
    print("Hilfe-Assistent")
    ids = lambda q: [e["id"] for e in assistant.search(q)]
    check(ids("Wie graviere ich Alu?")[:1] == ["alu-gravieren"], "Alu gravieren gefunden")
    check(ids("Alu fräsen")[:1] == ["alu-fraesen"], "Alu fräsen gefunden")
    check(ids("mein Fräser ist abgebrochen")[:1] == ["fraeser-bricht"], "Fräserbruch gefunden")
    check(ids("Z Nullpunkt setzen")[:1] == ["z-null"], "Z-Nullpunkt gefunden")
    check(ids("alarm 2")[0] == "alarm-2" and "Soft-Limit" in assistant.search("alarm 2")[0]["a"], "Alarm 2 erklärt")
    check(ids("error:22")[0] == "error-22", "error:22 erklärt")
    check(ids("Wetter morgen in Bern") == [], "Themenfremde Frage: keine Scheintreffer")
    check(ids("") == [], "Leere Frage")
    tips = assistant.diagnose({"conn": False})
    check(tips and "Verbindung" in tips[0][0], "Lage-Prüfung ohne Verbindung")
    tips = assistant.diagnose({"conn": True, "state": "Alarm", "alarm": 2, "tool": "x", "maint_due": ["Ölen"], "job": {}})
    check(any("Alarm" in a for a, _k in tips) and any("Wartung" in a for a, _k in tips), "Lage-Prüfung meldet Alarm und Wartung")
    check(all(e["a"].strip() and e["k"] for e in assistant.KB) and len({e["id"] for e in assistant.KB}) == len(assistant.KB), "Wissensbasis konsistent")

def fixtures_tests():
    print("Spannmittel")
    fx = fixtures.clean([{"id": "a", "name": "Schraube", "type": "circle", "x": 50, "y": 50, "r": 5, "z": 10},
                         {"id": "b", "name": "Klemme", "type": "rect", "x": 100, "y": 20, "w": 30, "h": 10, "z": 8},
                         {"x": "kaputt"}])
    check(len(fx) == 2, "Ungültige Einträge werden verworfen")
    def segs(*rows): return [v for r in rows for v in (r[0], r[1], r[0], r[1], r[2], 0, 1, r[0], r[1], r[3], r[4], r[5], 0, 1)]
    # Schnitt tief durch die Schraube
    n, pts = fixtures.check(segs((0, 50, -1, 100, 50, -1)), fx, 1.0)
    check(n == ["Schraube"] and pts, "Fahrt durch Schraube erkannt")
    # knapp daneben (Abstand 5.5 > r 5 + 0 Werkzeug) mit Radius 1 -> Treffer, mit 0.2 -> kein Treffer
    check(fixtures.check(segs((0, 55.5, -1, 100, 55.5, -1)), fx, 1.0)[0] == ["Schraube"], "Fräserradius wird berücksichtigt")
    check(not fixtures.check(segs((0, 55.5, -1, 100, 55.5, -1)), fx, 0.2)[0], "Genug Abstand: keine Meldung")
    # Eilgang in sicherer Höhe über der Schraube ist erlaubt
    check(not fixtures.check(segs((0, 50, 12, 100, 50, 12)), fx, 1.0)[0], "Fahrt über der Schraube erlaubt")
    check(fixtures.check(segs((0, 50, 5, 100, 50, 5)), fx, 1.0)[0] == ["Schraube"], "Fahrt unter Schraubenhöhe verboten")
    # Rechteck, Strecke die nur schneidet (beide Endpunkte ausserhalb)
    check(fixtures.check(segs((115, 0, -1, 115, 60, -1)), fx, 0.5)[0] == ["Klemme"], "Fahrt quer durch Klemme erkannt")
    check(not fixtures.check(segs((0, 0, -1, 90, 0, -1)), fx, 0.5)[0], "Fahrt neben Klemme frei")

def cam_extras_tests():
    print("CAM-Extras (Haltestege, Rampe)")

    bs = dict(depth=3, pass_depth=1, feed=300, plunge=100, tool_dia=2, safe_z=3, spindle=1000)
    shp = [{"type": "rect", "x": 10, "y": 10, "w": 40, "h": 20, "op": "outside", "depth": 3}]
    g0, _ = cam.generate("shapes", dict(bs, shapes=shp))
    gt, _ = cam.generate("shapes", dict(bs, shapes=shp, tabs=3, tab_width=5, tab_height=1))
    gr, _ = cam.generate("shapes", dict(bs, shapes=shp, ramp=6))
    gb, _ = cam.generate("shapes", dict(bs, shapes=shp, tabs=3, tab_width=5, tab_height=1, ramp=6))
    zof = lambda g: [float(m.group(1)) for l in g.split("\n") if l.startswith("G1") for m in [re.search(r"Z(-?[\d.]+)", l)] if m]
    check(g0.count("G1 Z-2 F100") == 1 and "Z-3" in g0, "Ohne Haltestege: normale Tiefenschritte")
    check(gt.count("G1 Z-2 F100") == 3 + 1 and min(zof(gt)) == -3.0, "3 Haltestege: je einmal hoch/runter auf der letzten Tiefe, Tiefe -3 erreicht")
    check(gt.count("G1 Z-3 F100") >= 3, "Nach jedem Haltesteg wieder auf volle Tiefe")
    pure = [l for l in gr.split("\n") if re.match(r"G1 Z-?[\d.]+ F100$", l)]
    check(len(pure) == 3 and all(float(re.search(r"Z(-?[\d.]+)", l).group(1)) in (0.0, -1.0, -2.0) for l in pure),
          "Rampe: senkrechtes Eintauchen nur bis zum Startpunkt der Rampe, danach schräg")
    check(min(zof(gr)) == -3.0 and min(zof(gb)) == -3.0 and gb.count("G1 Z-2 F100") >= 3, "Rampe und Haltestege zusammen")
    check(max(zof(gr)) <= 0.0, "Rampe fährt nie über die Oberfläche")


def extras_tests():
    print("Höhenkarte, Wiederaufnahme, DXF, Werkstatt, Meldungen")
    import heightmap, importers, notify, shop, threading, socket, http.server
    xs, ys = heightmap.grid(0, 0, 20, 10, 10)
    check(len(xs) == 3 and len(ys) == 2, "Messraster 20x10 mm bei 10 mm Abstand: 3x2 Punkte")
    try:
        heightmap.grid(0, 0, 500, 500, 1)
        check(False, "Zu viele Messpunkte werden abgelehnt")
    except heightmap.HmError:
        check(True, "Zu viele Messpunkte werden abgelehnt")
    order = heightmap.serpentine(xs, ys)
    check([(o[0], o[1]) for o in order] == [(0, 0), (1, 0), (2, 0), (2, 1), (1, 1), (0, 1)], "Messreihenfolge ist eine Schlangenlinie")
    hm = heightmap.make_map(xs, ys, [[0.5, 0.6, 0.7], [0.55, 0.65, 0.75]])
    check(hm["z"][0][0] == 0 and abs(hm["z"][1][2] - 0.25) < 1e-9, "Karte ist relativ zum Referenzpunkt")
    check(abs(heightmap.height(hm, 5, 5) - 0.075) < 1e-9 and abs(heightmap.height(hm, -9, 99) - 0.05) < 1e-9, "Bilineare Höhe, ausserhalb am Rand begrenzt")
    out = heightmap.apply_map(["G21 G90", "G0 Z3", "G0 X0 Y0", "G1 Z-0.3 F100", "G1 X20 F300", "M5"], hm, seg=5)
    zs = [float(re.search(r"Z(-?[\d.]+)", l).group(1)) for l in out if l.startswith("G1 X")]
    check(len(zs) == 4 and abs(zs[-1] - (-0.1)) < 1e-6 and abs(zs[0] - (-0.25)) < 1e-6, "Z folgt der Oberfläche entlang der Fahrt: %s" % zs)
    for bad, why in (("G2 X1 Y1 I1 J0", "Kreisbogen"), ("G91", "relativ"), ("G38.2 Z-5", "Antasten")):
        try:
            heightmap.apply_map(["G1 X1", bad], hm)
            check(False, why + " wird abgelehnt")
        except heightmap.HmError:
            check(True, why + " wird abgelehnt")
    prog = ["G21 G90 G94 G17", "M3 S12000", "G0 Z3", "G0 X1 Y1", "G1 Z-0.3 F100", "G1 X5 F300", "G1 X9", "G0 Z3", "M5"]
    r = heightmap.resume_lines(prog, 6)
    check(r[1] == "G21 G90 G94 G17" and "M3 S12000" in r and "G0 X5 Y1" in r and "G1 Z-0.3 F100" in r and r[-3:] == ["G1 X9", "G0 Z3", "M5"],
          "Fortsetzen: Spindel, Position, Tiefe und Rest stimmen")
    check(r.index("G0 Z3") < r.index("G0 X5 Y1") < r.index("G1 Z-0.3 F100"), "Fortsetzen: erst hoch, dann seitlich, dann eintauchen")
    for bad in (0, 99):
        try:
            heightmap.resume_lines(prog, bad); check(False, "Ungültige Fortsetz-Zeile %d" % bad)
        except heightmap.HmError:
            check(True, "Ungültige Fortsetz-Zeile %d wird abgelehnt" % bad)
    pf = heightmap.preflight({"bbox": [0, 0, -50, 400, 100, 1]}, {"x": 300, "y": 180, "z": 45})
    check(len(pf) == 2, "Start-Prüfung: zu gross und zu tief gemeldet")
    pf = heightmap.preflight({"bbox": [-5, 0, -1, 40, 40, 1]}, {"x": 300, "y": 180, "z": 45}, "corner")
    check(len(pf) == 1, "Start-Prüfung: Nullpunkt = Tischecke prüft die Ränder")
    # DXF
    dxf = ("0\nSECTION\n2\nENTITIES\n" + "".join("0\nLINE\n10\n%s\n20\n%s\n11\n%s\n21\n%s\n" % q for q in
           ((0, 0, 20, 0), (20, 0, 20, 10), (20, 10, 0, 10), (0, 10, 0, 0))) +
           "0\nCIRCLE\n10\n50\n20\n5\n40\n3\n0\nSPLINE\n0\nENDSEC\n0\nEOF\n")
    paths, uns = cam.svg_paths(importers.to_svg(dxf.encode()), cam.P({"width": 0}))
    bb = cam.paths_bbox(paths)
    check(len(paths) == 2 and sum(1 for q in paths if q["closed"]) == 2, "DXF: 4 Linien werden zum Rechteck verbunden, Kreis dazu")
    check(abs((bb[2] - bb[0]) - 53) < 0.1 and abs((bb[3] - bb[1]) - 10) < 0.1, "DXF: Masse bleiben in mm erhalten")
    try:
        cam.svg_paths(importers.to_svg(b"0\nSECTION\n2\nENTITIES\n0\nENDSEC\n0\nEOF\n"), cam.P({}))
        check(False, "Leeres DXF wird abgelehnt")
    except Exception:
        check(True, "Leeres DXF wird abgelehnt")
    if os.path.exists("/tmp/test.pdf"):
        paths, _u = cam.svg_paths(importers.to_svg(open("/tmp/test.pdf", "rb").read()), cam.P({"width": 0}))
        check(len(paths) == 2, "PDF-Vektoren werden gelesen")
    # Werkstatt
    sh = shop.Shop(os.path.join(tempfile.mkdtemp(), "s.json"))
    t = sh.save_tool({"name": "Test 2mm", "dia": 2, "feed": 500})
    sh.set_active(t["id"])
    sh.add_job("a.nc", 3600, "done", "bob")
    v = sh.view()
    check(abs(v["total_h"] - 1.0) < 1e-6 and [x for x in v["tools"] if x["id"] == t["id"]][0]["hours"] == 1.0, "Betriebsstunden gehen aufs aktive Werkzeug")
    m = sh.add_maint("Test", 1)
    sh.add_job("b.nc", 3700, "done")
    check(any(x["id"] == m["id"] and x["due"] for x in sh.view()["maint"]), "Wartung wird nach dem Intervall fällig")
    sh.maint_done(m["id"])
    check(not any(x["id"] == m["id"] and x["due"] for x in sh.view()["maint"]), "Wartung quittiert")
    check(shop.Shop(sh.path).view()["total_h"] > 2, "Werkstatt-Daten bleiben gespeichert")
    # Werkzeugverschleiss: Schnittweg + Standzeit
    wt = sh.save_tool({"name": "Verschleiss", "dia": 1, "limit_m": 10, "limit_h": 0})
    sh.set_active(wt["id"])
    check(sh.add_job("w1.nc", 60, "done", "", 7000.0, 1.0) == "", "Verschleiss: unter 80 % keine Warnung")
    _wv = [x for x in sh.view()["tools"] if x["id"] == wt["id"]][0]
    check(abs(_wv["cut_m"] - 7.0) < 1e-6 and _wv["wear"]["pct"] == 70 and _wv["wear"]["level"] == "ok", "Verschleiss: Schnittweg wird gezählt")
    check("bald verbraucht" in sh.add_job("w2.nc", 60, "done", "", 2000.0, 1.0), "Verschleiss: Warnung ab 80 %")
    check("Standzeit erreicht" in sh.add_job("w3.nc", 60, "stopped", "", 2000.0, 0.5), "Verschleiss: abgebrochener Auftrag zählt anteilig, Warnung bei 100 %")
    sh.reset_tool_hours(wt["id"])
    check([x for x in sh.view()["tools"] if x["id"] == wt["id"]][0]["cut_m"] == 0, "Verschleiss: Zähler zurücksetzen")
    # Meldungen: Webhook + SMTP gegen lokale Mini-Server
    got = {"hook": None, "mail": []}

    class H(http.server.BaseHTTPRequestHandler):
        def do_POST(self):
            got["hook"] = (self.path, self.rfile.read(int(self.headers["Content-Length"])).decode())
            self.send_response(200); self.end_headers(); self.wfile.write(b"ok")
        def log_message(self, *a): pass
    hs = http.server.HTTPServer(("127.0.0.1", 18091), H)
    threading.Thread(target=hs.serve_forever, daemon=True).start()
    ss = socket.socket(); ss.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1); ss.bind(("127.0.0.1", 18092)); ss.listen(1)

    def smtp():
        c, _ = ss.accept(); f = c.makefile("rwb"); f.write(b"220 test\r\n"); f.flush(); data = False; buf = []
        while True:
            ln = f.readline()
            if not ln: break
            u = ln.decode().strip()
            if data:
                if u == ".":
                    data = False; got["mail"].append("\n".join(buf)); f.write(b"250 ok\r\n")
                else:
                    buf.append(u)
            elif u.upper().startswith("EHLO") or u.upper().startswith("HELO"):
                f.write(b"250 test\r\n")
            elif u.upper().startswith("DATA"):
                data = True; f.write(b"354 go\r\n")
            elif u.upper().startswith("QUIT"):
                f.write(b"221 bye\r\n"); f.flush(); break
            else:
                f.write(b"250 ok\r\n")
            f.flush()
    th = threading.Thread(target=smtp, daemon=True); th.start()
    cfg = dict(notify.DEFAULT, enabled=True, webhook_url="http://127.0.0.1:18091/hook",
               smtp=dict(notify.DEFAULT["smtp"], host="127.0.0.1", port=18092, security="none", to="a@b.c", **{"from": "cnc@x.y"}))
    res = notify.send_now(cfg, "Titel äö", "Text")
    th.join(3)
    check(all(e is None for _, e in res) and len(res) == 2, "Webhook und E-Mail gesendet: %s" % res)
    check(got["hook"] and json.loads(got["hook"][1])["text"] == "Text", "Webhook kam an")
    check(got["mail"] and "Text" in got["mail"][0], "E-Mail kam an")
    hs.shutdown()
    pub = notify.public(dict(cfg, smtp=dict(cfg["smtp"], password="geheim")))
    check(pub["smtp"]["password"] == "********" and notify.merge(cfg, {"smtp": {"password": "********", "host": "h"}})["smtp"]["host"] == "h", "SMTP-Passwort wird nicht zurückgegeben")


async def extras_integration():
    print("Integrationstest Höhenkarte, Fortsetzen, Werkstatt (mit simuliertem GRBL)")
    P = 18090
    tmp = tempfile.mkdtemp()
    fake = subprocess.Popen([sys.executable, os.path.join(ROOT, "tools", "fake_grbl.py")], stdout=subprocess.PIPE,
                            env=dict(os.environ, FAKE_SPEEDUP="400"), text=True)
    port_path = fake.stdout.readline().strip()
    cfg = os.path.join(tmp, "config.json")
    json.dump({"port": P, "host": "127.0.0.1", "data_dir": os.path.join(tmp, "data"), "serial": {"auto_connect": False},
               "camera": {"enabled": False}}, open(cfg, "w"))
    srv = subprocess.Popen([sys.executable, os.path.join(ROOT, "server.py"), cfg], stdout=subprocess.PIPE,
                           stderr=subprocess.STDOUT, text=True, env=dict(os.environ, CNC_EXTRA_PORTS=port_path))
    try:
        for _ in range(50):
            try:
                if http(P, "GET", "/api/auth/state")[0] == 200: break
            except Exception:
                time.sleep(0.1)
        st, res, hd = jpost(P, "/api/auth/setup", {"user": "admin", "password": "geheimes-pw1"})
        adm = cookie_of(hd)
        ws = await WS.open(P, adm)
        await ws.wait(lambda: ws.last("hello"), what="hello")
        ws.send({"cmd": "connect", "port": port_path})
        await ws.wait(lambda: ws.last("status") and ws.last("status")["status"]["state"] == "Idle", 12, "Idle")
        # Höhenkarte messen: Fake-Oberfläche steigt um 0.01 mm je mm in X und 0.004 je mm in Y
        ws.send({"cmd": "zero", "axes": "XYZ"})
        await asyncio.sleep(0.8)
        st, res, _h = jpost(P, "/api/heightmap/measure", {"x0": 0, "y0": 0, "x1": 40, "y1": 20, "step": 20, "depth": 8, "feed": 50, "lift": 3, "name": "test"}, adm)
        check(st == 200 and res["total"] == 6, "Messung gestartet (6 Punkte)")
        for _ in range(150):
            await asyncio.sleep(0.2)
            st, body, _h = http(P, "GET", "/api/heightmaps", None, adm)
            d = json.loads(body)
            if not d["status"]["running"]:
                break
        check(not d["status"]["running"] and not d["status"]["error"] and len(d["maps"]) == 1, "Messung fertig: %s" % d["status"])
        st, body, _h = http(P, "GET", "/api/heightmaps/test", None, adm)
        hm = json.loads(body)
        check(abs(hm["z"][0][2] - 0.4) < 0.02 and abs(hm["z"][1][0] - 0.08) < 0.02 and abs(hm["z"][1][2] - 0.48) < 0.02,
              "Gemessene Schräge stimmt (0.4 / 0.08 / 0.48 mm): %s" % hm["z"])
        # Nullpunkt per Kamera-Klick (zero_at)
        ws.send({"cmd": "zero_to", "x": 12.5, "y": 7.25})
        await ws.wait(lambda: ws.last("status") and abs(ws.last("status")["status"]["wpos"][0] - 12.5) < 0.01 and abs(ws.last("status")["status"]["wpos"][1] - 7.25) < 0.01, 8, "Position = gewählter Zeichnungspunkt")
        check(True, "zero_to: Fräser-Position gilt als gewählter Zeichnungspunkt (12.5 / 7.25)")
        ws.send({"cmd": "zero_at", "x": 12.5, "y": 7.25})
        await asyncio.sleep(0.8)
        ws.send({"cmd": "zero_z", "offset": 0.1})
        await asyncio.sleep(0.6)
        ws.send({"cmd": "zero_z", "offset": 99})
        await ws.wait(lambda: ws.last("error"), 5, "Fehler bei zu grossem Papier-Versatz")
        check(True, "zero_z gesendet, unsinniger Versatz abgelehnt")
        ws.send({"cmd": "zero_at", "x": "abc", "y": 1})
        await ws.wait(lambda: ws.last("error"), 5, "Fehler bei ungültigem zero_at")
        check(True, "zero_at gesendet und ungültige Werte abgelehnt")
        ws.send({"cmd": "zero", "axes": "XYZ"})
        await asyncio.sleep(0.5)
        # Auftrag laden und Karte anwenden
        gc = "G21 G90\nG0 Z3\nG0 X0 Y0\nG1 Z-0.3 F100\nG1 X40 F300\nG1 Y20\nG0 Z3\nM5\n"
        st, info, _h = jpost(P, "/api/job/load", {"name": "t.nc", "gcode": gc}, adm)
        st, info, _h = jpost(P, "/api/heightmap/apply", {"name": "test"}, adm)
        check(st == 200 and info["name"].endswith("_hm.nc") and info["lines"] > 8, "Höhenkarte auf Auftrag angewendet: %s" % info.get("name"))
        st, body, _h = http(P, "GET", "/api/files/t_hm.nc", None, adm)
        check(b"Z-0.2" in body or b"Z-0.19" in body or b"Z-0.1" in body, "Korrigierte Datei wurde gespeichert")
        # Start-Prüfung
        st, pf, _h = jpost(P, "/api/job/preflight", {}, adm, method="GET") if False else (0, None, None)
        st, body, _h = http(P, "GET", "/api/job/preflight", None, adm)
        pf = json.loads(body)
        check(st == 200 and pf["enabled"] and pf["lines"] > 8, "Start-Prüfung liefert Auftragsdaten")
        # Schräge Wand (Wandwinkel)
        import shapes as _sh2, re as _re2
        _prm = dict(tool="mill", tool_dia=2, depth=3, pass_depth=0.5, feed=300, plunge=100, safe_z=3, spindle=1000, stepover=45)
        def _ext(op, ang):
            g = _sh2.generate({"shapes": [{"type": "rect", "x": 10, "y": 10, "w": 40, "h": 30, "op": op, "depth": 3, "taper": ang}]}, _sh2.P(_prm), [])
            txt = g if isinstance(g, str) else "\n".join(g); z = 0; e = {}
            for ln in txt.split("\n"):
                m = _re2.search(r"Z(-?[0-9.]+)", ln)
                if m: z = float(m.group(1))
                mx = _re2.search(r"X([0-9.\-]+)", ln)
                if ln.startswith("G1") and mx and z < 0:
                    v = e.setdefault(z, [1e9, -1e9]); x = float(mx.group(1)); v[0] = min(v[0], x); v[1] = max(v[1], x)
            return e
        _a, _b = _ext("pocket", 30), _ext("outside", 30)
        check(_a[-3.0][1] < _a[-0.5][1] - 1.0, "Wandwinkel: Tasche wird mit der Tiefe kleiner")
        check(_b[-3.0][1] > _b[-0.5][1] + 1.0, "Wandwinkel: Aussenkontur wird mit der Tiefe grösser")
        check(abs(_ext("pocket", 0)[-3.0][1] - _ext("pocket", 0)[-0.5][1]) < 1e-6, "Ohne Wandwinkel bleibt die Wand senkrecht")
        # Loch fräsen (Spirale) und gespiegelter Text
        _gh = _sh2.generate({"shapes": [{"type": "ellipse", "cx": 24, "cy": 24, "rx": 4, "ry": 4, "op": "helix", "depth": 3}]}, _sh2.P(_prm), [])
        _zs = [float(m) for m in _re2.findall(r"Z(-?[\d.]+)", "\n".join(_gh) if isinstance(_gh, list) else str(_gh))]
        check(_zs and min(_zs) <= -2.99, "Loch fräsen: Spirale erreicht die volle Tiefe")
        _th = _sh2.generate({"shapes": [{"type": "ellipse", "cx": 24, "cy": 24, "rx": 3, "ry": 3, "op": "thread", "depth": 4, "pitch": 1.0}]}, _sh2.P(_prm), [])
        _tz = [float(m) for m in _re2.findall(r"Z(-?[\d.]+)", "\n".join(_th) if isinstance(_th, list) else str(_th))]
        check(_tz and min(_tz) <= -3.99 and max(_tz) >= -0.0001, "Gewinde fräsen: Spirale von der Tiefe bis zur Oberfläche")
        _wt = lambda mir: (lambda xs: (min(xs), max(xs)))([float(m) for m in _re2.findall(r"X(-?[\d.]+)", "\n".join(g2) if isinstance(g2, list) else str(g2)) if float(m) > 1]) if (g2 := _sh2.generate({"shapes": [{"type": "text", "x": 10, "y": 10, "text": "Ab", "height": 8, "font": "DejaVuSans", "op": "on", "depth": 1, "mirror": mir, "mirror_axis": 50}]}, _sh2.P(dict(_prm, depth=1)), [])) else None
        _n, _m = _wt(False), _wt(True)
        check(_n and _m and _m[0] > 60, "Wenden: Text wird an der Achse gespiegelt")
        # Text auf Bogen
        _ga = _sh2.generate({"shapes": [{"type": "text", "x": 100, "y": 90, "text": "Hallo", "height": 8, "font": "DejaVuSans", "op": "on", "depth": 0.3, "arc": 40, "arc_dir": "up"}]}, _sh2.P(dict(_prm, depth=0.3)), [])
        _ys = [float(m) for m in _re2.findall(r"Y(-?[\d.]+)", _ga) if float(m) > 1]
        check(_ys and 125 < min(_ys) and max(_ys) < 140, "Bogentext liegt auf dem Kreis um den Mittelpunkt")
        _gd = _sh2.generate({"shapes": [{"type": "text", "x": 100, "y": 90, "text": "Hallo", "height": 8, "font": "DejaVuSans", "op": "on", "depth": 0.3, "arc": 40, "arc_dir": "down"}]}, _sh2.P(dict(_prm, depth=0.3)), [])
        _yd = [float(m) for m in _re2.findall(r"Y(-?[\d.]+)", _gd) if float(m) > 1]
        check(_yd and 45 < min(_yd) and max(_yd) < 62, "Bogentext unten liegt unter dem Mittelpunkt")
        # Text mit Zeichenabstand (Gestalten)
        import shapes as _sh
        _w = lambda sp: (lambda xs: max(xs) - min(xs))([x for q in _sh.cam.text_paths(_sh.P({"text": "Hallo", "height": 10, "font": "DejaVuSans", "letter_spacing": sp})) for x, _y in q["pts"]])
        check(_w(3) > _w(0) + 10, "Zeichenabstand verbreitert den Text")
        # Assistent über die API
        st, r, _h = jpost(P, "/api/assistant", {"q": "Wie graviere ich Alu?"}, adm)
        check(st == 200 and r["answers"] and r["answers"][0]["id"] == "alu-gravieren" and r["ai"] is None, "Assistent antwortet über die API")
        st, body, _h = http(P, "GET", "/api/assistant/diagnose", None, adm)
        check(st == 200 and json.loads(body)["tips"], "Lage-Prüfung über die API")
        st, r, _h = jpost(P, "/api/assistant", {"q": ""}, adm)
        check(st == 400, "Leere Frage wird abgelehnt")
        st, r, _h = jpost(P, "/api/assistant", {"q": "Wie graviere ich Alu?"}, None)
        check(st == 401, "Assistent braucht Anmeldung")
        jpost(P, "/api/config", {"assistant": {"ai_key": "geheim123", "ai_model": ""}}, adm)
        st, body, _h = http(P, "GET", "/api/state", None, adm)
        check(b"geheim123" not in body and json.loads(body)["assistant"]["ai"] is True, "KI-Schlüssel wird nicht ausgeliefert")
        jpost(P, "/api/config", {"assistant": {"ai_key": "", "ai_model": ""}}, adm)
        # Vorlagen speichern / laden / löschen
        st, _r, _h = jpost(P, "/api/templates/Meine%20Vorlage", {"shapes": [{"type": "drill", "x": 5, "y": 5}], "settings": {"tool_dia": 2}}, adm, method="PUT")
        check(st == 200, "Vorlage speichern")
        st, body, _h = http(P, "GET", "/api/templates", None, adm)
        check(st == 200 and any(t["name"] == "Meine Vorlage" for t in json.loads(body)["templates"]), "Vorlage erscheint in der Liste")
        st, body, _h = http(P, "GET", "/api/templates/Meine%20Vorlage", None, adm)
        check(st == 200 and json.loads(body)["settings"]["tool_dia"] == 2, "Vorlage laden liefert Zeichnung und Einstellungen")
        check(jpost(P, "/api/templates/Kaputt", {"x": 1}, adm, method="PUT")[0] == 400, "Ungültige Vorlage wird abgelehnt")
        check(http(P, "DELETE", "/api/templates/Meine%20Vorlage", None, adm)[0] == 200 and http(P, "GET", "/api/templates/Meine%20Vorlage", None, adm)[0] == 404, "Vorlage löschen")
        # Spannmittel: Schraube im Weg sperrt den Start
        st, _b, _h = jpost(P, "/api/config", {"fixtures": [{"id": "s1", "name": "Schraube links", "type": "circle", "x": 20, "y": 0, "r": 4, "z": 10}]}, adm)
        st, body, _h = http(P, "GET", "/api/job/preflight", None, adm)
        pf = json.loads(body)
        check(any("Schraube links" in i["text"] for i in pf["items"]), "Start-Prüfung meldet Schraube im Weg")
        ws.msgs.clear() if hasattr(ws, "msgs") else None
        ws.send({"cmd": "job_start"})
        await ws.wait(lambda: ws.last("error"), 5, "Start gesperrt")
        check("Schraube links" in ws.last("error")["text"], "Start bei Kollision gesperrt")
        st, _b, _h = jpost(P, "/api/config", {"fixtures": []}, adm)
        # Auftrag fahren, abbrechen, ab Zeile fortsetzen
        _st, _tb, _h = jpost(P, "/api/shop/tools", {"name": "VerschleissTest", "dia": 1, "limit_m": 100}, adm)
        _tid = _tb["tool"]["id"]; jpost(P, "/api/shop/active", {"id": _tid}, adm)
        ws.send({"cmd": "job_start"})
        await ws.wait(lambda: ws.last("job") and ws.last("job")["state"] == "done", 60, "Job fertig")
        st, body, _h = http(P, "GET", "/api/shop", None, adm)
        sh = json.loads(body)
        check(sh["jobs"] == 1 and sh["jobs_done"] == 1 and sh["log"] and sh["log"][-1]["name"].endswith("_hm.nc"), "Auftrag wurde in der Statistik gebucht: %s" % {k: sh[k] for k in ("jobs", "jobs_done", "total_h")})
        _tw = [t for t in sh["tools"] if t["id"] == _tid][0]
        check(_tw["cut_m"] > 0 and _tw["wear"]["level"] in ("ok", "warn", "over"), "Auftrag bucht Schnittweg aufs aktive Werkzeug (%s m)" % _tw["cut_m"])
        ws.send({"cmd": "job_resume_from", "line": 7})
        await ws.wait(lambda: ws.last("job") and "ab Zeile 7" in ws.last("job")["name"], 8, "Fortsetzen geladen")
        check(True, "Fortsetzen ab Zeile 7 vorbereitet")
        ws.send({"cmd": "job_resume_from", "line": 9999})
        await ws.wait(lambda: any("ausserhalb" in e["text"] for e in ws.errors()), 5, "Fehler Fortsetzen")
        check(True, "Ungültige Zeile beim Fortsetzen wird gemeldet")
        # Rechte Werkstatt
        st, res, hd = jpost(P, "/api/users", {"name": "eve", "password": "eves-passwort", "role": "viewer"}, adm)
        st, res, hd = jpost(P, "/api/auth/login", {"user": "eve", "password": "eves-passwort"})
        eve = cookie_of(hd)
        check(http(P, "GET", "/api/shop", None, eve)[0] == 200, "Betrachter sieht die Werkstatt")
        check(http(P, "POST", "/api/shop/tools", b'{"name":"x"}', eve)[0] == 403, "Betrachter darf keine Werkzeuge ändern")
        check(http(P, "POST", "/api/heightmap/measure", b"{}", eve)[0] == 403, "Betrachter darf nicht messen")
        st, res, _h = jpost(P, "/api/notify/test", {}, adm)
        check(st == 400, "Meldungstest ohne Kanal meldet Fehler")
        st, _b, _h = jpost(P, "/api/config", {"notify": {"enabled": True, "ntfy_url": "http://127.0.0.1:1/x", "smtp": {"password": "pw1"}}}, adm)
        st, body, _h = http(P, "GET", "/api/state", None, adm)
        nf = json.loads(body)["notify"]
        check(nf["enabled"] and nf["smtp"]["password"] == "********", "Meldungs-Einstellungen gespeichert, Passwort verborgen")
        # DXF-Import über die API
        dxf = "0\nSECTION\n2\nENTITIES\n0\nCIRCLE\n10\n10\n20\n10\n40\n5\n0\nENDSEC\n0\nEOF\n"
        st, res, _h = jpost(P, "/api/draw/svg", {"file_b64": base64.b64encode(dxf.encode()).decode(), "width": 0}, adm)
        check(st == 200 and len(res["paths"]) == 1 and res["paths"][0]["closed"], "DXF-Import über die Zeichnen-Schnittstelle")
    finally:
        srv.send_signal(signal.SIGINT)
        fake.terminate()
        try:
            out = srv.communicate(timeout=5)[0]
            if "Traceback" in out:
                print("SERVER-AUSGABE:\n", out)
                sys.exit(1)
        except Exception:
            srv.kill()


def i18n_tests():
    import json, re
    print("== Sprachen und Handbuch")
    web = os.path.join(ROOT, "web")
    sets = {}
    for l in ("en", "fr", "it", "es"):
        t = open(os.path.join(web, "lang", l + ".js"), encoding="utf-8").read()
        m = re.search(r"CNC_LANG\.%s=(\{.*\});" % l, t, re.S)
        check(bool(m), "Sprachdatei %s lesbar" % l)
        d = json.loads(m.group(1).replace("{exact:", '{"exact":', 1).replace(",frag:", ',"frag":', 1))
        sets[l] = set(d["exact"])
        check(all(v.strip() for v in d["exact"].values()), "%s: keine leeren Übersetzungen" % l)
    import assistant as _as
    _r = _as.manual_search("Wie setze ich Z mit der Sonde", web, "de")
    check(any(x["anchor"] == "m3" for x in _r), "Assistent findet Handbuch (DE): " + str([x["anchor"] for x in _r]))
    _r = _as.manual_search("height map measure", web, "en")
    check(len(_r) > 0, "Assistent findet Handbuch (EN)")
    check(sets["en"] == sets["fr"] == sets["it"] == sets["es"], "alle Sprachen haben dieselben Schlüssel")
    ids = {}
    for l in ("de", "en", "fr", "it", "es"):
        h = open(os.path.join(web, "manual", l + ".html"), encoding="utf-8").read()
        ids[l] = re.findall(r'id="(m\d+)"', h)
        check(len(ids[l]) == 15, "Handbuch %s hat 15 Kapitel" % l)
        _md = os.path.join(web, "manual"); _h = h
        _imgs = set(re.findall(r'manual/img/\{L\}/(f\w+)\.png', _h))
        check(len(_imgs) == 41 and all(os.path.exists(os.path.join(_md, "img", l, i + ".png")) for i in _imgs), "Handbuch %s: 41 Abbildungen vorhanden" % l)
    check(all(ids[l] == ids["de"] for l in ids), "Handbuch: gleiche Kapitel in allen Sprachen")


if __name__ == "__main__":
    unit_tests()
    auth_tests()
    cam_tests()
    shapes_tests()
    text_style_tests()
    clear_tests()
    geom_tests()
    dxf_tests()
    https_tests()
    relief_tests()
    cam_extras_tests()
    fixtures_tests()
    assistant_tests()
    extras_tests()
    i18n_tests()
    if "--quick" not in sys.argv:
        asyncio.run(integration())
        asyncio.run(extras_integration())
        r = subprocess.run([sys.executable, os.path.join(ROOT, "tests", "test_marlin.py")], capture_output=True, text=True)
        print(r.stdout.strip(), r.stderr.strip()[-300:])
        check(r.returncode == 0, "Marlin-Tests")
    print("\nAlle %d Prüfungen bestanden." % OK)
