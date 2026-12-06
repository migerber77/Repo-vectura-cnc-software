"""Spannmittel (Schrauben, Klemmen) auf dem Frästisch. Der Fräser darf nicht hinein fahren.
Koordinaten = Arbeitskoordinaten (bei Nullpunkt = Tischecke also Tischkoordinaten).
Eine Sperrzone gilt für alle Fahrten, bei denen die Fräserspitze tiefer als ihre Höhe z liegt
(z = Höhe der Oberkante über dem Nullpunkt Z0)."""
import math


def clean(lst):
    out = []
    for i, f in enumerate(lst if isinstance(lst, list) else []):
        try:
            t = "rect" if f.get("type") == "rect" else "circle"
            o = {"id": str(f.get("id") or ("f%d" % i))[:20], "name": str(f.get("name", ""))[:40], "type": t,
                 "x": float(f["x"]), "y": float(f["y"]), "z": float(f.get("z", 10)), "d": max(0.0, min(500.0, float(f.get("d", 0) or 0)))}
            if t == "circle":
                o["r"] = max(0.5, min(500.0, float(f.get("r", 5))))
            else:
                o["w"] = max(1.0, min(2000.0, float(f.get("w", 20))))
                o["h"] = max(1.0, min(2000.0, float(f.get("h", 20))))
            if not all(math.isfinite(v) for k, v in o.items() if isinstance(v, float)):
                continue
            out.append(o)
        except (KeyError, TypeError, ValueError, AttributeError):
            continue
    return out[:60]


def _seg_point_dist(ax, ay, bx, by, px, py):
    dx, dy = bx - ax, by - ay
    l2 = dx * dx + dy * dy
    t = 0.0 if l2 == 0 else max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / l2))
    return math.hypot(ax + t * dx - px, ay + t * dy - py)


def _seg_hits_rect(ax, ay, bx, by, x0, y0, x1, y1):
    """Liang-Barsky: schneidet die Strecke das Rechteck?"""
    t0, t1 = 0.0, 1.0
    dx, dy = bx - ax, by - ay
    for p, q in ((-dx, ax - x0), (dx, x1 - ax), (-dy, ay - y0), (dy, y1 - ay)):
        if p == 0:
            if q < 0:
                return False
        else:
            r = q / p
            if p < 0:
                if r > t1:
                    return False
                t0 = max(t0, r)
            else:
                if r < t0:
                    return False
                t1 = min(t1, r)
    return t0 <= t1


def hits(fx, ax, ay, az, bx, by, bz, tool_r):
    if min(az, bz) >= fx["z"]:
        return False
    if fx["type"] == "circle":
        return _seg_point_dist(ax, ay, bx, by, fx["x"], fx["y"]) <= fx["r"] + tool_r
    return _seg_hits_rect(ax, ay, bx, by, fx["x"] - tool_r, fx["y"] - tool_r, fx["x"] + fx["w"] + tool_r, fx["y"] + fx["h"] + tool_r)


def check(segs, fixtures, tool_r, limit=20):
    """segs: flache Liste (x0,y0,x1,y1,z1,zeile,typ ...) wie gcode_utils.analyze; z0 = z1 des Vorgängers. Gibt (Namen, Punkte) zurück."""
    if not fixtures:
        return [], []
    names, pts, seen = [], [], set()
    prev_z = None
    for i in range(0, len(segs) - 6, 7):
        ax, ay, bx, by, bz = segs[i], segs[i + 1], segs[i + 2], segs[i + 3], segs[i + 4]
        az = bz if prev_z is None else prev_z
        prev_z = bz
        for fx in fixtures:
            if hits(fx, ax, ay, az, bx, by, bz, tool_r):
                key = fx["id"]
                if key not in seen:
                    seen.add(key)
                    names.append(fx["name"] or ("Spannmittel bei X%g Y%g" % (fx["x"], fx["y"])))
                if len(pts) < limit:
                    cx = fx["x"] if fx["type"] == "circle" else fx["x"] + fx["w"] / 2.0
                    cy = fx["y"] if fx["type"] == "circle" else fx["y"] + fx["h"] / 2.0
                    dx, dy = bx - ax, by - ay
                    l2 = dx * dx + dy * dy
                    t = 0.0 if l2 == 0 else max(0.0, min(1.0, ((cx - ax) * dx + (cy - ay) * dy) / l2))
                    pts.append([round(ax + t * dx, 2), round(ay + t * dy, 2)])
    return names, pts


def message(names):
    return "Kollision mit Spannmittel: " + ", ".join(names) + ". Der Fräser würde dort hinein fahren."
