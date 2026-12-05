"""DXF- und PDF-Import: wird in SVG umgewandelt und läuft danach durch die vorhandene SVG-Verarbeitung."""
import math
import os
import re
import shutil
import subprocess
import tempfile


class ImportError_(Exception):
    pass


def to_svg(data):
    """Bytes einer SVG-, DXF- oder PDF-Datei -> SVG-Bytes. SVG bleibt unverändert."""
    head = data[:2000].lstrip()
    if head.startswith(b"%PDF"):
        return pdf_to_svg(data)
    low = head.lower()
    if low.startswith(b"<?xml") or low.startswith(b"<svg") or b"<svg" in data[:4000].lower():
        return data
    if re.match(rb"^\s*0\s*\r?\n\s*SECTION", data[:200]) or b"ENTITIES" in data[:2_000_000]:
        return dxf_to_svg(data.decode("utf-8", "replace") if not _is_cp(data) else data.decode("cp1252", "replace"))
    return data


def _is_cp(data):
    try:
        data.decode("utf-8")
        return False
    except UnicodeDecodeError:
        return True


# ------------------------------------------------------------------ PDF
def pdf_to_svg(data):
    exe = shutil.which("pdftocairo")
    if not exe:
        raise ImportError_("PDF-Import braucht das Programm pdftocairo: sudo apt install poppler-utils")
    d = tempfile.mkdtemp(prefix="cncpdf-")
    try:
        src, dst = os.path.join(d, "in.pdf"), os.path.join(d, "out.svg")
        with open(src, "wb") as f:
            f.write(data)
        r = subprocess.run([exe, "-svg", "-f", "1", "-l", "1", src, dst], capture_output=True, timeout=60)
        if r.returncode != 0 or not os.path.exists(dst):
            raise ImportError_("PDF konnte nicht umgewandelt werden: " + r.stderr.decode("utf-8", "replace")[:150])
        with open(dst, "rb") as f:
            return f.read()
    except subprocess.TimeoutExpired:
        raise ImportError_("PDF-Umwandlung dauerte zu lange")
    finally:
        shutil.rmtree(d, ignore_errors=True)


# ------------------------------------------------------------------ DXF
def _pairs(text):
    lines = text.replace("\r", "").split("\n")
    i = 0
    n = len(lines)
    while i + 1 < n:
        try:
            code = int(lines[i].strip())
        except ValueError:
            i += 1
            continue
        yield code, lines[i + 1].strip()
        i += 2


def _arc_pts(cx, cy, r, a0, a1, tol=0.05):
    """Gegen den Uhrzeigersinn von a0 nach a1 (Grad)."""
    while a1 <= a0:
        a1 += 360.0
    sweep = math.radians(a1 - a0)
    step = 2 * math.acos(max(-1, 1 - tol / max(r, tol)))
    n = max(4, int(math.ceil(sweep / max(step, 0.02))))
    return [(cx + r * math.cos(math.radians(a0) + sweep * k / n), cy + r * math.sin(math.radians(a0) + sweep * k / n)) for k in range(n + 1)]


def _bulge(p0, p1, b):
    """Bogenpunkte zwischen p0 und p1 für Bulge b (ohne p0)."""
    if abs(b) < 1e-9:
        return [p1]
    dx, dy = p1[0] - p0[0], p1[1] - p0[1]
    c = math.hypot(dx, dy)
    if c < 1e-12:
        return [p1]
    theta = 4 * math.atan(b)
    r = c / (2 * math.sin(abs(theta) / 2))
    mx, my = (p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2
    h = r * math.cos(theta / 2)
    nx, ny = -dy / c, dx / c
    cx, cy = (mx + nx * h, my + ny * h) if b > 0 else (mx - nx * h, my - ny * h)
    a0 = math.atan2(p0[1] - cy, p0[0] - cx)
    n = max(3, int(abs(theta) / 0.15))
    out = []
    for k in range(1, n + 1):
        a = a0 + theta * k / n
        out.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    out[-1] = p1
    return out


def dxf_entities(text):
    """Liest Linien, Polylinien, Kreise, Bögen, Ellipsen. Gibt (paths, skipped, scale) zurück."""
    ents = []
    cur = None
    in_ent = False
    insunits = 4
    pend_var = None
    skipped = {}
    verts_poly = None
    for code, val in _pairs(text):
        if code == 9:
            pend_var = val
            continue
        if pend_var == "$INSUNITS" and code == 70:
            try:
                insunits = int(val)
            except ValueError:
                pass
            pend_var = None
        if code == 0:
            if cur is not None and in_ent:
                ents.append(cur)
            cur = None
            if val == "ENDSEC":
                in_ent = False
            if val == "SECTION":
                continue
            if in_ent or val in ("LINE", "LWPOLYLINE", "POLYLINE", "VERTEX", "SEQEND", "CIRCLE", "ARC", "ELLIPSE", "SPLINE",
                                 "INSERT", "TEXT", "MTEXT", "HATCH", "POINT", "DIMENSION"):
                if in_ent:
                    cur = {"t": val, "d": []}
            continue
        if code == 2 and val == "ENTITIES":
            in_ent = True
            continue
        if cur is not None:
            cur["d"].append((code, val))
    paths = []

    def f(d, c, default=0.0):
        for k, v in d:
            if k == c:
                try:
                    return float(v)
                except ValueError:
                    return default
        return default

    poly = None
    for e in ents:
        t, d = e["t"], e["d"]
        if t == "LINE":
            paths.append(([(f(d, 10), f(d, 20)), (f(d, 11), f(d, 21))], False))
        elif t == "CIRCLE":
            paths.append((_arc_pts(f(d, 10), f(d, 20), f(d, 40), 0, 360), True))
        elif t == "ARC":
            paths.append((_arc_pts(f(d, 10), f(d, 20), f(d, 40), f(d, 50), f(d, 51)), False))
        elif t == "ELLIPSE":
            cx, cy, mx, my, ratio = f(d, 10), f(d, 20), f(d, 11), f(d, 21), f(d, 40, 1.0)
            a0, a1 = f(d, 41, 0.0), f(d, 42, 2 * math.pi)
            if a1 <= a0:
                a1 += 2 * math.pi
            ma = math.hypot(mx, my)
            rot = math.atan2(my, mx)
            n = max(24, int((a1 - a0) / 0.08))
            pts = []
            for k in range(n + 1):
                a = a0 + (a1 - a0) * k / n
                ex, ey = ma * math.cos(a), ma * ratio * math.sin(a)
                pts.append((cx + ex * math.cos(rot) - ey * math.sin(rot), cy + ex * math.sin(rot) + ey * math.cos(rot)))
            paths.append((pts, abs((a1 - a0) - 2 * math.pi) < 1e-6))
        elif t == "LWPOLYLINE":
            closed = (int(f(d, 70)) & 1) == 1
            vs = []
            cur_v = None
            for k, v in d:
                if k == 10:
                    cur_v = [float(v), 0.0, 0.0]
                    vs.append(cur_v)
                elif k == 20 and cur_v is not None:
                    cur_v[1] = float(v)
                elif k == 42 and cur_v is not None:
                    cur_v[2] = float(v)
            if len(vs) >= 2:
                pts = [(vs[0][0], vs[0][1])]
                seq = vs + ([vs[0]] if closed else [])
                for a, b in zip(seq, seq[1:]):
                    pts += _bulge((a[0], a[1]), (b[0], b[1]), a[2])
                if closed:
                    pts.pop()
                paths.append((pts, closed))
        elif t == "POLYLINE":
            poly = {"closed": (int(f(d, 70)) & 1) == 1, "v": []}
        elif t == "VERTEX" and poly is not None:
            poly["v"].append((f(d, 10), f(d, 20), f(d, 42)))
        elif t == "SEQEND" and poly is not None:
            vs = poly["v"]
            if len(vs) >= 2:
                pts = [(vs[0][0], vs[0][1])]
                seq = vs + ([vs[0]] if poly["closed"] else [])
                for a, b in zip(seq, seq[1:]):
                    pts += _bulge((a[0], a[1]), (b[0], b[1]), a[2])
                if poly["closed"]:
                    pts.pop()
                paths.append((pts, poly["closed"]))
            poly = None
        elif t in ("SPLINE", "INSERT", "HATCH", "TEXT", "MTEXT", "DIMENSION"):
            skipped[t] = skipped.get(t, 0) + 1
    scale = {1: 25.4, 2: 304.8, 4: 1.0, 5: 10.0, 6: 1000.0}.get(insunits, 1.0)
    return paths, skipped, scale


def _join(paths, tol=0.01):
    """Einzelne Linien/Bögen an gemeinsamen Endpunkten zu Ketten verbinden."""
    closed = [p for p in paths if p[1]]
    open_ = [list(p[0]) for p in paths if not p[1]]
    out = list(closed)

    def near(a, b):
        return abs(a[0] - b[0]) <= tol and abs(a[1] - b[1]) <= tol
    while open_:
        chain = open_.pop()
        grew = True
        while grew:
            grew = False
            for i, o in enumerate(open_):
                if near(chain[-1], o[0]):
                    chain += o[1:]
                elif near(chain[-1], o[-1]):
                    chain += o[::-1][1:]
                elif near(chain[0], o[-1]):
                    chain = o[:-1] + chain
                elif near(chain[0], o[0]):
                    chain = o[::-1][:-1] + chain
                else:
                    continue
                open_.pop(i)
                grew = True
                break
        if len(chain) > 2 and near(chain[0], chain[-1]):
            out.append((chain[:-1], True))
        else:
            out.append((chain, False))
    return out


def dxf_to_svg(text):
    paths, skipped, scale = dxf_entities(text)
    if not paths:
        raise ImportError_("Im DXF wurden keine Linien, Polylinien, Kreise oder Bögen gefunden.")
    paths = _join(paths)
    pts_all = [(x * scale, -y * scale) for p, _ in paths for x, y in p]      # SVG hat Y nach unten
    minx = min(p[0] for p in pts_all); maxx = max(p[0] for p in pts_all)
    miny = min(p[1] for p in pts_all); maxy = max(p[1] for p in pts_all)
    w, h = max(maxx - minx, 0.01), max(maxy - miny, 0.01)
    body = []
    for p, closed in paths:
        d = "M" + " L".join("%.4f,%.4f" % (x * scale, -y * scale) for x, y in p) + (" Z" if closed else "")
        body.append('<path d="%s" fill="none" stroke="#000"/>' % d)
    note = ""
    if skipped:
        note = "<!-- übersprungen: %s -->" % ", ".join("%s x%d" % kv for kv in skipped.items())
    return ('<svg xmlns="http://www.w3.org/2000/svg" width="%.4fmm" height="%.4fmm" viewBox="%.4f %.4f %.4f %.4f">%s%s</svg>'
            % (w, h, minx, miny, w, h, note, "".join(body))).encode("utf-8")
