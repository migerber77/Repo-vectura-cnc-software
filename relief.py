"""Höhenfeld-Fräsen: 3D-Formen (Mulden, Kegel, Rampen, Rinnen, Kuppel), Höhenbild und Fasen.

Jede Form wird als Höhenfeld z(x, y) <= 0 gerechnet (0 = Oberfläche). Daraus entsteht für das Werkzeug
(Flach, Kugel oder V) das Bahn-Höhenfeld: Das Werkzeug darf die Fläche nirgends unterschneiden.
Gefräst wird in Z-Ebenen (Schruppen mit Aufmass) und zum Schluss ein feines Schlichten, jeweils zeilenweise.
"""
import base64
import math

import numpy as np

import cam
from cam import CamError

RAISED = ("dome", "box", "cylinder", "cone_up", "frustum", "pyramid", "wedge", "roof")   # erhabene Körper: Material rundherum wird abgetragen
SOLID_KINDS = ("sphere", "cone", "ramp", "groove_round", "groove_v", "heightimg", "bore", "cutout") + RAISED
ELLIPSE_KINDS = ("sphere", "cone", "dome", "cylinder", "cone_up", "frustum", "bore")
MAX_CELLS = 300000


def _num(s, k, d=0.0, lo=None, hi=None):
    try:
        v = float(s.get(k, d))
    except (TypeError, ValueError):
        v = float(d)
    if v != v:
        v = float(d)
    if lo is not None:
        v = max(lo, v)
    if hi is not None:
        v = min(hi, v)
    return v


def _grid(x0, y0, x1, y1, res):
    nx = int(math.ceil((x1 - x0) / res)) + 1
    ny = int(math.ceil((y1 - y0) / res)) + 1
    xs = x0 + (np.arange(nx) + 0.0) * res
    ys = y0 + (np.arange(ny) + 0.0) * res
    X, Y = np.meshgrid(xs, ys)
    return X, Y


def _res_for(tool_d, w, h):
    res = min(0.4, max(0.08, tool_d / 8.0))
    return max(res, math.sqrt(max(w * h, 1e-6) / MAX_CELLS))


def solid_field(s, tool_d, tool_r):
    """Höhenfeld einer 3D-Form. Liefert (x0, y0, res, H) mit H[ny, nx] (Z <= 0)."""
    kind = s.get("kind")
    if kind not in SOLID_KINDS:
        raise CamError("Unbekannte 3D-Form «%s»." % kind)
    x, y, w, h = _num(s, "x"), _num(s, "y"), _num(s, "w", 10, 0.2, 2000), _num(s, "h", 10, 0.2, 2000)
    d = _num(s, "depth", 1, 0.001, 100)
    rot = math.radians(_num(s, "rot", 0))
    cx, cy = x + w / 2, y + h / 2
    margin = _num(s, "margin", 3, 0, 100) if kind in RAISED else 0.0
    half = math.hypot(w / 2 + margin, h / 2 + margin)
    pad = tool_r + 0.6
    res = _res_for(tool_d, 2 * (half + pad), 2 * (half + pad))
    ext = half + pad if rot else None
    if ext is None:
        X, Y = _grid(cx - w / 2 - margin - pad, cy - h / 2 - margin - pad, cx + w / 2 + margin + pad, cy + h / 2 + margin + pad, res)
    else:
        X, Y = _grid(cx - ext, cy - ext, cx + ext, cy + ext, res)
    x0, y0 = float(X[0, 0]), float(Y[0, 0])
    dx, dy = X - cx, Y - cy
    c, sn = math.cos(rot), math.sin(rot)
    u = dx * c + dy * sn          # lokale Koordinaten (um die Mitte gedreht)
    v = -dx * sn + dy * c
    a, b = w / 2, h / 2
    H = np.zeros_like(X)
    if kind in ELLIPSE_KINDS:
        rn2 = (u / a) ** 2 + (v / b) ** 2
        ins = rn2 < 1.0
        rn = np.sqrt(np.minimum(rn2, 1.0))
        if kind == "sphere":
            if d <= a:
                R = (a * a + d * d) / (2 * d)
                r = rn * a
                H = np.where(ins, -(np.sqrt(np.maximum(R * R - r * r, 0)) - (R - d)), 0.0)
            else:
                H = np.where(ins, -d * np.sqrt(1 - rn * rn), 0.0)
        elif kind == "cone":
            H = np.where(ins, -d * (1 - rn), 0.0)
        elif kind == "bore":      # Bohrung / runde Ausfräsung mit flachem Boden
            H = np.where(ins, -d, 0.0)
        else:   # erhabene Rundkörper: Material rundherum wird bis -d abgetragen
            m_in = (np.abs(u) <= a + margin) & (np.abs(v) <= b + margin)
            if kind == "cone_up":
                hp = 1 - rn
            elif kind == "cylinder":
                hp = np.ones_like(rn)
            elif kind == "frustum":
                hp = np.clip((1 - rn) / 0.5, 0, 1)      # obere Fläche = halber Durchmesser
            else:                                       # dome (Halbkugel / Kuppel)
                hp = np.sqrt(1 - rn * rn)
            H = np.where(ins, -d * (1 - hp), np.where(m_in, -d, 0.0))
    elif kind in ("box", "pyramid", "wedge", "roof"):
        ins = (np.abs(u) <= a) & (np.abs(v) <= b)
        m_in = (np.abs(u) <= a + margin) & (np.abs(v) <= b + margin)
        if kind == "box":
            hp = np.ones_like(u)
        elif kind == "pyramid":
            hp = 1 - np.maximum(np.abs(u) / a, np.abs(v) / b)
        elif kind == "wedge":
            dr = str(s.get("dir", "x+"))
            if dr in ("x+", "x-"):
                hp = 1 - ((u + a) / w if dr == "x+" else (a - u) / w)
            else:
                hp = 1 - ((v + b) / h if dr == "y+" else (b - v) / h)
        else:   # roof: First in X-Richtung (dir x) oder Y (dir y)
            hp = 1 - (np.abs(v) / b if str(s.get("dir", "x")) != "y" else np.abs(u) / a)
        hp = np.clip(hp, 0, 1)
        H = np.where(ins, -d * (1 - hp), np.where(m_in, -d, 0.0))
    elif kind == "cutout":        # Abfräsung / rechteckige Tasche mit flachem Boden
        H = np.where((np.abs(u) <= a) & (np.abs(v) <= b), -d, 0.0)
    elif kind == "ramp":
        ins = (np.abs(u) <= a) & (np.abs(v) <= b)
        dr = str(s.get("dir", "x+"))
        if dr in ("x+", "x-"):
            t = (u + a) / w if dr == "x+" else (a - u) / w
        else:
            t = (v + b) / h if dr == "y+" else (b - v) / h
        H = np.where(ins, -d * np.clip(t, 0, 1), 0.0)
    elif kind in ("groove_round", "groove_v"):
        along_x = str(s.get("dir", "x")) != "y"
        L, Wd = (a, b) if along_x else (b, a)
        lon, lat = (u, v) if along_x else (v, u)
        ins = (np.abs(lon) <= L) & (np.abs(lat) <= Wd)
        q = np.clip(np.abs(lat) / Wd, 0, 1)
        if kind == "groove_v":
            H = np.where(ins, -d * (1 - q), 0.0)
        elif d <= Wd:
            R = (Wd * Wd + d * d) / (2 * d)
            r = q * Wd
            H = np.where(ins, -(np.sqrt(np.maximum(R * R - r * r, 0)) - (R - d)), 0.0)
        else:
            H = np.where(ins, -d * np.sqrt(1 - q * q), 0.0)
    elif kind == "heightimg":
        try:
            raw = base64.b64decode(s.get("data", ""))
            iw, ih = int(s.get("iw", 0)), int(s.get("ih", 0))
            img = np.frombuffer(raw, dtype=np.uint8)
            if iw < 2 or ih < 2 or img.size != iw * ih or iw * ih > 1000000:
                raise ValueError
            img = img.reshape(ih, iw).astype(float) / 255.0
        except (ValueError, TypeError):
            raise CamError("Höhenbild: ungültige Bilddaten.")
        ins = (np.abs(u) <= a) & (np.abs(v) <= b)
        px = np.clip(((u + a) / w) * (iw - 1), 0, iw - 1)
        py = np.clip(((b - v) / h) * (ih - 1), 0, ih - 1)    # Bildzeile 0 = oben (+Y)
        x0i, y0i = np.floor(px).astype(int), np.floor(py).astype(int)
        x1i, y1i = np.minimum(x0i + 1, iw - 1), np.minimum(y0i + 1, ih - 1)
        fx, fy = px - x0i, py - y0i
        val = (img[y0i, x0i] * (1 - fx) * (1 - fy) + img[y0i, x1i] * fx * (1 - fy) + img[y1i, x0i] * (1 - fx) * fy + img[y1i, x1i] * fx * fy)
        if s.get("invert"):
            val = 1.0 - val
        H = np.where(ins, -d * (1.0 - val), 0.0)
    return x0, y0, res, H


def _inside(X, Y, pts):
    ins = np.zeros(X.shape, bool)
    n = len(pts)
    for i in range(n):
        x1, y1 = pts[i]
        x2, y2 = pts[(i + 1) % n]
        if y1 == y2:
            continue
        cond = ((y1 > Y) != (y2 > Y)) & (X < (x2 - x1) * (Y - y1) / (y2 - y1) + x1)
        ins ^= cond
    return ins


def chamfer_field(pts, width, depth, side, tool_d, tool_r):
    """Fase um einen geschlossenen Umriss. side 'in' = innerhalb (Bauteilkante), 'out' = ausserhalb (Taschen-/Lochkante)."""
    xs = [p[0] for p in pts]
    ys = [p[1] for p in pts]
    pad = tool_r + 0.6 + (width if side == "out" else 0.0)
    x0, y0, x1, y1 = min(xs) - pad, min(ys) - pad, max(xs) + pad, max(ys) + pad
    res = _res_for(tool_d, x1 - x0, y1 - y0)
    X, Y = _grid(x0, y0, x1, y1, res)
    dist = np.full(X.shape, 1e9)
    n = len(pts)
    for i in range(n):
        ax, ay = pts[i]
        bx, by = pts[(i + 1) % n]
        ex, ey = bx - ax, by - ay
        l2 = ex * ex + ey * ey
        t = np.zeros_like(X) if l2 < 1e-12 else np.clip(((X - ax) * ex + (Y - ay) * ey) / l2, 0, 1)
        dist = np.minimum(dist, np.hypot(X - ax - t * ex, Y - ay - t * ey))
    ins = _inside(X, Y, pts)
    zone = ins if side == "in" else ~ins
    H = np.where(zone & (dist < width), -depth * (1.0 - dist / width), 0.0)
    return float(X[0, 0]), float(Y[0, 0]), res, H


def tool_profile(shape, ang):
    """Funktion d -> Eintauchverlust p(d) für Flach-, Kugel- und V-Fräser (d = Abstand von der Achse)."""
    if shape == "ball":
        return lambda d, r: r - np.sqrt(np.maximum(r * r - d * d, 0))
    if shape == "vbit":
        k = 1.0 / math.tan(math.radians(max(5.0, min(170.0, ang))) / 2)
        return lambda d, r: d * k
    return lambda d, r: np.zeros_like(d)


def compensate(H, res, tool_r, shape, ang):
    """Bahn-Höhenfeld: höchster Wert unter dem Werkzeug (abzüglich Werkzeugprofil)."""
    if tool_r <= 0:
        return H.copy()
    rr = max(1, int(math.ceil(tool_r / res)))
    prof = tool_profile(shape, ang)
    ny, nx = H.shape
    Z = np.full_like(H, -1e9)
    P = np.pad(H, rr, mode="constant", constant_values=0.0)
    for dj in range(-rr, rr + 1):
        for di in range(-rr, rr + 1):
            d = math.hypot(di, dj) * res
            if d > tool_r + 1e-9:
                continue
            pen = float(prof(np.array([d]), tool_r)[0])
            Z = np.maximum(Z, P[rr + dj: rr + dj + ny, rr + di: rr + di + nx] - pen)
    return np.minimum(Z, 0.0)


def _rdp(xs, zs, tol):
    n = len(xs)
    if n < 3:
        return list(range(n))
    keep = [False] * n
    keep[0] = keep[-1] = True
    st = [(0, n - 1)]
    while st:
        a, b = st.pop()
        if b <= a + 1:
            continue
        dx, dz = xs[b] - xs[a], zs[b] - zs[a]
        L = math.hypot(dx, dz) or 1e-12
        md, mi = 0.0, -1
        for i in range(a + 1, b):
            dd = abs((xs[i] - xs[a]) * dz - (zs[i] - zs[a]) * dx) / L
            if dd > md:
                md, mi = dd, i
        if md > tol:
            keep[mi] = True
            st.append((a, mi))
            st.append((mi, b))
    return [i for i in range(n) if keep[i]]


def _emit_pass(gb, x0, y0, res, need, zt, step_cells, label_flip):
    """Eine Zeilenbahn: need = Bool-Maske (hier fräsen), zt = Soll-Z. Zeilen in X, im Zickzack."""
    ny, nx = zt.shape
    rows = list(range(0, ny, step_cells))
    if rows[-1] != ny - 1 and need[ny - 1].any():
        rows.append(ny - 1)
    xs_all = x0 + np.arange(nx) * res
    flip = False
    pts_total = 0
    for j in rows:
        m = need[j]
        if not m.any():
            continue
        idx = np.nonzero(m)[0]
        # zusammenhängende Läufe
        breaks = np.nonzero(np.diff(idx) > 1)[0]
        starts = np.concatenate(([0], breaks + 1))
        ends = np.concatenate((breaks, [len(idx) - 1]))
        runs = [(idx[s], idx[e]) for s, e in zip(starts, ends)]
        if flip:
            runs = runs[::-1]
        y = y0 + j * res
        for (i0, i1) in runs:
            xs = xs_all[i0:i1 + 1].tolist()
            zs = zt[j, i0:i1 + 1].tolist()
            if flip:
                xs, zs = xs[::-1], zs[::-1]
            keep = _rdp(xs, zs, 0.004)
            gb.travel(xs[0], y, hop=gb.clear)
            gb.down(zs[0])
            for k in keep[1:]:
                gb.cut(xs[k], y, zs[k])
            pts_total += len(keep)
        flip = not flip
    return pts_total


def emit_relief(gb, x0, y0, res, H, p, tool_d, tool_r, label, warnings):
    shape = p.s("tool_shape", "flat")
    ang = p.f("tool_angle", 60, 5, 170)
    Z = compensate(H, res, tool_r, shape, ang)
    zmin = float(Z.min())
    if zmin > -1e-3:
        warnings.append(label + ": nichts zu fräsen (Tiefe zu klein oder die Form ist flacher als der Fräser).")
        return
    pd = p.f("pass_depth", 0.3, 0.01, 100)
    stepover = max(res, tool_d * p.f("stepover", 40, 5, 100) / 100.0)
    fine = max(res, min(stepover, tool_d * 0.2))
    if shape == "flat":
        fine = max(res, min(stepover, tool_d * 0.4))
    leave = min(0.15, pd * 0.5)
    rough = np.minimum(Z + leave, 0.0)
    k_rough = max(1, int(round(stepover / res)))
    k_fine = max(1, int(round(fine / res)))
    levels = []
    k = 1
    while -pd * k > float(rough.min()) + 1e-9:
        levels.append(-pd * k)
        k += 1
    levels.append(float(rough.min()))
    lines0 = len(gb.lines)
    prev = 0.0
    for L in levels:
        need = rough < prev - 1e-4
        if need.any():
            _emit_pass(gb, x0, y0, res, need, np.maximum(rough, L), k_rough, False)
        prev = L
    need = Z < -1e-4
    _emit_pass(gb, x0, y0, res, need, Z, k_fine, False)
    gb.lift()
    n = len(gb.lines) - lines0
    if n > 400000:
        warnings.append(label + ": sehr viele Zeilen (%d). Gröberes Werkzeug oder grössere Überlappung wählen." % n)
