"""G-Code bereinigen und für Vorschau/Zeitschätzung auswerten."""
import math
import re

_PAREN = re.compile(r"\([^)]*\)")
_WORD = re.compile(r"([A-Z])\s*(-?\d+\.?\d*|-?\.\d+)")
_M6 = re.compile(r"M0*6(?!\d)")


class GcodeError(Exception):
    pass


def clean_gcode(text):
    """Kommentare/Leerzeichen entfernen. Gibt (Zeilen, Warnungen) zurück."""
    lines, warns, too_long = [], [], []
    m6 = False
    for no, raw in enumerate(text.splitlines(), 1):
        s = _PAREN.sub("", raw).split(";", 1)[0]
        s = re.sub(r"\s+", "", s).upper()
        if not s or s == "%":
            continue
        if _M6.search(s):
            s = _M6.sub("M0", s)
            m6 = True
        if len(s) > 79:
            too_long.append(no)
            continue
        lines.append(s)
    if too_long:
        raise GcodeError("Zeilen zu lang für GRBL (max. 79 Zeichen): " + ", ".join(map(str, too_long[:10])))
    if m6:
        warns.append("Werkzeugwechsel (M6) wurde durch M0 (Pause) ersetzt. Weiter mit »Fortsetzen«.")
    if not lines:
        raise GcodeError("Die Datei enthält keinen G-Code")
    return lines, warns


def arc_points(x0, y0, x1, y1, cx, cy, cw, z0, z1, tol=0.05):
    r = math.hypot(x0 - cx, y0 - cy)
    a0 = math.atan2(y0 - cy, x0 - cx)
    a1 = math.atan2(y1 - cy, x1 - cx)
    if cw:
        if a1 >= a0 - 1e-9:
            a1 -= 2 * math.pi
    else:
        if a1 <= a0 + 1e-9:
            a1 += 2 * math.pi
    sweep = a1 - a0
    if r > tol:
        step = 2 * math.acos(max(0.0, min(1.0, 1 - tol / r)))
        n = int(math.ceil(abs(sweep) / max(step, 1e-3)))
    else:
        n = 2
    n = max(2, min(n, 720))
    pts = []
    for i in range(1, n + 1):
        a = a0 + sweep * i / n
        pts.append((cx + r * math.cos(a), cy + r * math.sin(a), z0 + (z1 - z0) * i / n))
    pts[-1] = (x1, y1, z1)
    return pts


def analyze(lines, rapid=1500.0, max_segs=120000):
    """Bahn nachrechnen. Liefert Bounding-Box, Zeit, Länge, Vorschau-Segmente
    und je Zeile die kumulierte Zeit."""
    x = y = z = 0.0
    absmode = True
    inch = False
    motion = 0
    feed = 0.0
    segs = []
    cum = []
    t = 0.0
    length = 0.0
    bb = [1e18, 1e18, 1e18, -1e18, -1e18, -1e18]
    cut_seen = False
    warn_nofeed = False

    def grow(px, py, pz):
        if px < bb[0]: bb[0] = px
        if py < bb[1]: bb[1] = py
        if pz < bb[2]: bb[2] = pz
        if px > bb[3]: bb[3] = px
        if py > bb[4]: bb[4] = py
        if pz > bb[5]: bb[5] = pz

    for li, s in enumerate(lines):
        words = _WORD.findall(s)
        if not words:
            cum.append(t)
            continue
        vals = {}
        gs = []
        for k, v in words:
            f = float(v)
            if k == "G":
                gs.append(f)
            elif k != "M":
                vals[k] = f
        probe = False
        dwell = False
        for g in gs:
            gi = int(g)
            if g == 0: motion = 0
            elif g == 1: motion = 1
            elif g == 2: motion = 2
            elif g == 3: motion = 3
            elif gi == 90 and g == 90: absmode = True
            elif gi == 91 and g == 91: absmode = False
            elif g == 20: inch = True
            elif g == 21: inch = False
            elif g == 4: dwell = True
            elif gi == 38: probe = True
        k = 25.4 if inch else 1.0
        if "F" in vals:
            feed = vals["F"] * k
        if dwell:
            t += vals.get("P", 0.0)
            cum.append(t)
            continue
        if not any(a in vals for a in "XYZ"):
            cum.append(t)
            continue
        mo = 1 if probe else motion
        nx = (vals["X"] * k if absmode else x + vals["X"] * k) if "X" in vals else x
        ny = (vals["Y"] * k if absmode else y + vals["Y"] * k) if "Y" in vals else y
        nz = (vals["Z"] * k if absmode else z + vals["Z"] * k) if "Z" in vals else z
        pts = []
        if mo in (0, 1):
            pts = [(nx, ny, nz)]
        else:
            if "I" in vals or "J" in vals:
                cx = x + vals.get("I", 0.0) * k
                cy = y + vals.get("J", 0.0) * k
            elif "R" in vals:
                r = vals["R"] * k
                dx, dy = nx - x, ny - y
                d = math.hypot(dx, dy)
                if d < 1e-9:
                    pts = [(nx, ny, nz)]
                    cx = cy = None
                else:
                    disc = 4 * r * r - dx * dx - dy * dy
                    h = -math.sqrt(max(disc, 0.0)) / d
                    if mo == 3:
                        h = -h
                    if r < 0:
                        h = -h
                    cx = x + 0.5 * (dx - dy * h)
                    cy = y + 0.5 * (dy + dx * h)
            else:
                cx = cy = None
            if cx is not None:
                pts = arc_points(x, y, nx, ny, cx, cy, mo == 2, z, nz)
            elif not pts:
                pts = [(nx, ny, nz)]
        px, py, pz = x, y, z
        typ = 0 if mo == 0 else 1
        for (qx, qy, qz) in pts:
            d = math.sqrt((qx - px) ** 2 + (qy - py) ** 2 + (qz - pz) ** 2)
            if d > 0:
                segs.append((px, py, qx, qy, qz, li, typ))
                if typ == 0:
                    t += d / rapid * 60.0
                else:
                    length += d
                    cut_seen = True
                    grow(px, py, pz)
                    grow(qx, qy, qz)
                    if feed > 0:
                        t += d / feed * 60.0
                    else:
                        warn_nofeed = True
            px, py, pz = qx, qy, qz
        x, y, z = nx, ny, nz
        cum.append(t)

    if bb[0] > bb[3]:
        bb = [0, 0, 0, 0, 0, 0]
    # Vorschau ausdünnen
    n = len(segs)
    step = max(1, int(math.ceil(n / float(max_segs))))
    flat = []
    for i, sg in enumerate(segs):
        if step > 1 and sg[6] == 1 and i % step:
            continue
        flat.extend((round(sg[0], 2), round(sg[1], 2), round(sg[2], 2), round(sg[3], 2),
                     round(sg[4], 2), sg[5], sg[6]))
    return {
        "bbox": [round(v, 3) for v in bb],
        "time": round(t, 1),
        "length": round(length, 1),
        "lines": len(lines),
        "nseg": n,
        "segs": flat,
        "cum": cum,
        "warn_nofeed": warn_nofeed and not cut_seen,
    }


def spindle_ramp(top, secs, up=True, fmt=lambda v: ("%g" % v)):
    """Drehzahl fein gestuft hoch- bzw. herunterfahren (ca. 4 Stufen pro Sekunde, 5 bis 40 Stufen).
    Gibt G-Code-Zeilen zurück. Herunterfahren endet mit M5."""
    n = max(5, min(40, int(round(secs * 4))))
    dt = round(secs / (n - 1), 2)
    out = []
    if up:
        for i in range(1, n + 1):
            out.append("M3 S%s" % fmt(round(top * i / n)))
            if i < n:
                out.append("G4 P%s" % fmt(dt))
    else:
        for i in range(n - 1, 0, -1):
            out.append("M3 S%s" % fmt(round(top * i / n)))
            out.append("G4 P%s" % fmt(dt))
        out.append("M5")
    return out
