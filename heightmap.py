"""Höhenkarte (Auto-Leveling), Wiederaufnahme nach Abbruch und Start-Prüfung. Reine Funktionen, ohne Server."""
import math
import re

_WORD = re.compile(r"([A-Za-z])\s*([-+]?(?:\d+\.?\d*|\.\d+))")


class HmError(Exception):
    pass


# ----------------------------------------------------------------- Höhenkarte
def grid(x0, y0, x1, y1, step):
    if x1 < x0:
        x0, x1 = x1, x0
    if y1 < y0:
        y0, y1 = y1, y0
    step = max(0.5, float(step))
    nx = max(2, int(math.ceil((x1 - x0) / step - 1e-9)) + 1)
    ny = max(2, int(math.ceil((y1 - y0) / step - 1e-9)) + 1)
    if nx * ny > 400:
        raise HmError("Zu viele Messpunkte (%d, max. 400). Raster gröber wählen." % (nx * ny))
    xs = [x0 + (x1 - x0) * i / (nx - 1) for i in range(nx)]
    ys = [y0 + (y1 - y0) * j / (ny - 1) for j in range(ny)]
    return xs, ys


def serpentine(xs, ys):
    """Messreihenfolge (Schlangenlinie): [(i, j, x, y)]"""
    out = []
    for j, y in enumerate(ys):
        idx = range(len(xs)) if j % 2 == 0 else range(len(xs) - 1, -1, -1)
        for i in idx:
            out.append((i, j, xs[i], y))
    return out


def make_map(xs, ys, raw):
    """raw[j][i] = gemessene Z (Arbeitskoordinaten). Gespeichert wird relativ zum Punkt unten links."""
    ref = raw[0][0]
    return {"xs": [round(v, 4) for v in xs], "ys": [round(v, 4) for v in ys],
            "z": [[round(v - ref, 4) for v in row] for row in raw]}


def _clamp_index(arr, v):
    if v <= arr[0]:
        return 0, 0.0
    if v >= arr[-1]:
        return len(arr) - 2, 1.0
    lo, hi = 0, len(arr) - 1
    while hi - lo > 1:
        mid = (lo + hi) // 2
        if arr[mid] <= v:
            lo = mid
        else:
            hi = mid
    return lo, (v - arr[lo]) / (arr[lo + 1] - arr[lo])


def height(hm, x, y):
    i, fx = _clamp_index(hm["xs"], x)
    j, fy = _clamp_index(hm["ys"], y)
    z = hm["z"]
    a = z[j][i] * (1 - fx) + z[j][i + 1] * fx
    b = z[j + 1][i] * (1 - fx) + z[j + 1][i + 1] * fx
    return a * (1 - fy) + b * fy


def stats(hm):
    flat = [v for row in hm["z"] for v in row]
    return {"min": min(flat), "max": max(flat), "range": max(flat) - min(flat), "points": len(flat)}


def apply_map(lines, hm, seg=None):
    """Z-Werte aller Fahrten um die gemessene Höhe korrigieren. Nur G0/G1 im G90/G21-Modus."""
    xs, ys = hm["xs"], hm["ys"]
    if seg is None:
        seg = max(0.5, min((xs[-1] - xs[0]) / (len(xs) - 1), (ys[-1] - ys[0]) / (len(ys) - 1)) / 2.0)
    x = y = z = 0.0
    motion = 0
    absmode = True
    out = []
    for n, raw in enumerate(lines):
        code = raw.split(";")[0]
        words = _WORD.findall(code)
        vals = {}
        gs = []
        for k, v in words:
            k = k.upper()
            if k == "G":
                gs.append(float(v))
            elif k != "M":
                vals[k] = float(v)
        has_move = False
        for g in gs:
            if g in (0, 1):
                motion = int(g)
            elif g in (2, 3):
                raise HmError("Zeile %d: Kreisbögen (G2/G3) werden von der Höhenkarte nicht unterstützt." % (n + 1))
            elif g == 90:
                absmode = True
            elif g == 91:
                raise HmError("Zeile %d: Relative Maße (G91) werden von der Höhenkarte nicht unterstützt." % (n + 1))
            elif g == 20:
                raise HmError("Zeile %d: Zoll (G20) wird von der Höhenkarte nicht unterstützt." % (n + 1))
            elif int(g) == 38:
                raise HmError("Zeile %d: Antast-Befehle (G38) können nicht korrigiert werden." % (n + 1))
        if not any(a in vals for a in "XYZ") or any(g in (4, 10, 28, 30, 53, 92) for g in gs):
            out.append(raw)
            continue
        nx = vals.get("X", x)
        ny = vals.get("Y", y)
        nz = vals.get("Z", z)
        # übrige Wörter (F, S, M ...) bleiben erhalten
        rest = []
        for k, v in re.findall(r"([A-Za-z])\s*([-+]?(?:\d+\.?\d*|\.\d+))", code):
            if k.upper() not in "XYZ" and not (k.upper() == "G" and float(v) in (0, 1)):
                rest.append("%s%s" % (k.upper(), v))
        mcodes = [m for m in re.findall(r"\bM\d+", code, re.I)]
        gword = "G%d" % motion
        dx, dy = nx - x, ny - y
        dist = math.hypot(dx, dy)
        n_seg = 1 if (motion == 0 or dist < 1e-9) else max(1, int(math.ceil(dist / seg)))
        for s in range(1, n_seg + 1):
            t = s / n_seg
            px, py = x + dx * t, y + dy * t
            pz = (z + (nz - z) * t) + height(hm, px, py)
            parts = [gword]
            if "X" in vals or "Y" in vals or n_seg > 1:
                parts += ["X%s" % _f(px), "Y%s" % _f(py)]
            parts.append("Z%s" % _f(pz))
            if s == 1:
                parts += rest
            out.append(" ".join(parts))
        x, y, z = nx, ny, nz
    return out


def _f(v):
    s = ("%.4f" % v).rstrip("0").rstrip(".")
    return s if s not in ("", "-0") else "0"


# ---------------------------------------------------------- Wiederaufnahme
def resume_lines(lines, n, plunge_feed=None):
    """G-Code ab Zeile n (0-basiert) neu aufbauen: Zustand herstellen, anfahren, weiterfräsen."""
    if n <= 0 or n >= len(lines):
        raise HmError("Zeile %d liegt ausserhalb des Auftrags (1 bis %d)." % (n + 1, len(lines)))
    x = y = z = None
    feed = None
    spindle = None
    spin_on = False
    spin_cmd = "M3"
    absmode = True
    motion = 0
    zmax = None
    for ln in lines:
        for k, v in _WORD.findall(ln.split(";")[0]):
            if k.upper() == "Z":
                zv = float(v)
                zmax = zv if zmax is None else max(zmax, zv)
    plunge = plunge_feed
    for i, raw in enumerate(lines[:n]):
        code = raw.split(";")[0]
        vals = {}
        gs = []
        ms = []
        for k, v in _WORD.findall(code):
            k = k.upper()
            if k == "G":
                gs.append(float(v))
            elif k == "M":
                ms.append(int(float(v)))
            else:
                vals[k] = float(v)
        for g in gs:
            if g in (0, 1):
                motion = int(g)
            elif g == 90:
                absmode = True
            elif g == 91:
                absmode = False
        for m in ms:
            if m in (3, 4):
                spin_on, spin_cmd = True, "M%d" % m
            elif m in (5, 2, 30):
                spin_on = False
        if "S" in vals:
            spindle = vals["S"]
        if "F" in vals:
            feed = vals["F"]
            if "Z" in vals and "X" not in vals and "Y" not in vals and motion == 1:
                plunge = vals["F"]
        if not absmode and any(a in vals for a in "XYZ"):
            raise HmError("Fortsetzen geht nur mit absoluten Koordinaten (G90).")
        if any(g in (2, 3) for g in gs) and not any(a in vals for a in "XYZ"):
            continue
        if any(a in vals for a in "XYZ") and not any(g in (4, 10, 28, 30, 53, 92) for g in gs):
            if "X" in vals:
                x = vals["X"]
            if "Y" in vals:
                y = vals["Y"]
            if "Z" in vals:
                z = vals["Z"]
    if x is None or y is None:
        raise HmError("Vor Zeile %d gibt es noch keine Fahrt, dort einfach den ganzen Auftrag starten." % (n + 1))
    safe = max(zmax if zmax is not None else 3.0, 1.0)
    out = ["(Fortsetzung ab Zeile %d)" % (n + 1), "G21 G90 G94 G17"]
    if spin_on:
        out.append("%s S%s" % (spin_cmd, _f(spindle if spindle is not None else 1000)))
        out.append("G4 P2")
    out.append("G0 Z%s" % _f(safe))
    out.append("G0 X%s Y%s" % (_f(x), _f(y)))
    if z is not None and z < safe - 1e-9:
        out.append("G1 Z%s F%s" % (_f(z), _f(plunge or 100)))
    if feed:
        out.append("F%s" % _f(feed))
    return out + list(lines[n:])


# ----------------------------------------------------------- Start-Prüfung
def preflight(info, machine, origin="free"):
    """Hinweise vor dem Start. Gibt eine Liste von (stufe, text) zurück; stufe = 'warn' oder 'info'."""
    out = []
    bb = info.get("bbox") or [0] * 6
    w, h = bb[3] - bb[0], bb[4] - bb[1]
    mx, my, mz = machine.get("x", 300), machine.get("y", 180), machine.get("z", 45)
    if w > mx + 0.01 or h > my + 0.01:
        out.append(("warn", "Der Auftrag (%.1f × %.1f mm) ist grösser als der Frästisch (%s × %s mm)." % (w, h, mx, my)))
    if origin == "corner" and (bb[0] < -0.01 or bb[1] < -0.01 or bb[3] > mx + 0.01 or bb[4] > my + 0.01):
        out.append(("warn", "Der Auftrag liegt nicht ganz innerhalb 0 bis %s / 0 bis %s mm (Nullpunkt = Tischecke)." % (mx, my)))
    if bb[2] < -mz:
        out.append(("warn", "Die Frästiefe (%.1f mm) ist grösser als der Z-Verfahrweg (%s mm)." % (-bb[2], mz)))
    if info.get("warn_nofeed"):
        out.append(("warn", "Im G-Code ist kein Vorschub (F) gesetzt."))
    return out


# ------------------------------------------------------------ Messlauf (async)
import asyncio


async def measure(g, p, progress, stopped):
    """Raster antasten (GRBL G38.2). g = Grbl-Objekt. progress(i, n), stopped() -> bool."""
    if g.proto != "grbl":
        raise HmError("Die Höhenkarte funktioniert nur mit GRBL.")
    xs, ys = grid(p["x0"], p["y0"], p["x1"], p["y1"], p["step"])
    pts = serpentine(xs, ys)
    raw = [[0.0] * len(xs) for _ in ys]
    lift, depth, feed = p["lift"], p["depth"], p["feed"]
    g.send("G90")
    for k, (i, j, x, y) in enumerate(pts):
        if stopped():
            raise HmError("Messung abgebrochen.")
        g.send("G0 Z%s" % _f(lift))
        g.send("G0 X%s Y%s" % (_f(x), _f(y)))
        seq = g.prb_seq
        g.send("G38.2 Z%s F%s" % (_f(-depth), _f(feed)))
        t0 = asyncio.get_running_loop().time()
        while g.prb_seq == seq:
            await asyncio.sleep(0.05)
            if stopped():
                raise HmError("Messung abgebrochen.")
            if g.status["state"] == "Alarm":
                raise HmError("Kein Kontakt bei X%s Y%s (Alarm). Sonde/Klemme prüfen und Tiefe vergrössern." % (_f(x), _f(y)))
            if asyncio.get_running_loop().time() - t0 > 180 or not g.connected:
                raise HmError("Keine Antwort der Maschine beim Antasten.")
        px, py, pz, ok = g.prb
        if not ok:
            raise HmError("Kein Kontakt bei X%s Y%s." % (_f(x), _f(y)))
        raw[j][i] = pz - g.status["wco"][2]
        progress(k + 1, len(pts))
    g.send("G0 Z%s" % _f(lift))
    g.send("G0 X%s Y%s" % (_f(xs[0]), _f(ys[0])))
    return make_map(xs, ys, raw)
