"""Zeichnung (Formen) -> G-Code. 2.5D: jede Form hat ihre eigene Tiefe und Bearbeitungsart.

Formen (alle Masse in mm, Y nach oben, Nullpunkt unten links):
  rect    x, y, w, h, r (Eckenradius), rot (Grad um die Mitte)
  ellipse cx, cy, rx, ry, rot
  line    pts [[x,y],[x,y]]         polyline pts [[x,y],...]       polygon pts [[x,y],...]
  text    x, y, text, height, font, align, letter_spacing  (x/y = Grundlinie links)
  drill   x, y                      (Bohrung, mit Spänebrechen in Zustellschritten)
Bearbeitung (op): on (auf der Linie), outside, inside (mit Fräserradius-Ausgleich),
                  pocket (Fläche ausräumen), drill, none (nur Konstruktion)
"""
import math

import cam
import relief
from cam import CamError, P, GB

MAX_SHAPES = 2000
PRIO = {"drill": 0, "helix": 1, "thread": 1.2, "pocket": 1, "relief": 1.5, "inside": 2, "on": 3, "outside": 4}   # Reihenfolge: innen zuerst, Aussenkontur zuletzt
OPS = set(PRIO) | {"none", "clear"}


def seg_count(r, err=0.02):
    r = max(r, 0.01)
    if r <= err:
        return 16
    a = math.acos(max(-1.0, min(1.0, 1 - err / r)))
    return int(max(16, min(720, math.ceil(2 * math.pi / max(a, 1e-3)))))


def area(pts):
    s = 0.0
    for i in range(len(pts)):
        x0, y0 = pts[i - 1]
        x1, y1 = pts[i]
        s += x0 * y1 - x1 * y0
    return s / 2.0


def rotate(pts, deg, cx, cy):
    if not deg:
        return pts
    c, s = math.cos(math.radians(deg)), math.sin(math.radians(deg))
    return [(cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c) for x, y in pts]


def num(d, k, default=None, lo=-1e5, hi=1e5):
    v = d.get(k, default)
    if v is None:
        raise ValueError(k)
    v = float(v)
    if v != v or v < lo or v > hi:
        raise ValueError(k)
    return v


def rect_pts(s):
    x, y = num(s, "x"), num(s, "y")
    w, h = num(s, "w", lo=0.01), num(s, "h", lo=0.01)
    r = max(0.0, min(num(s, "r", 0, 0, 1e4), w / 2, h / 2))
    if r < 1e-6:
        pts = [(x, y), (x + w, y), (x + w, y + h), (x, y + h)]
    else:
        k = max(4, seg_count(r) // 4)
        pts = []
        for (cx, cy, a0) in ((x + w - r, y + r, -90), (x + w - r, y + h - r, 0), (x + r, y + h - r, 90), (x + r, y + r, 180)):
            for i in range(k + 1):
                a = math.radians(a0 + 90.0 * i / k)
                pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return rotate(pts, num(s, "rot", 0, -3600, 3600), x + w / 2, y + h / 2)


def ellipse_pts(s):
    cx, cy = num(s, "cx"), num(s, "cy")
    rx, ry = num(s, "rx", lo=0.01), num(s, "ry", lo=0.01)
    n = seg_count(max(rx, ry))
    pts = [(cx + rx * math.cos(2 * math.pi * i / n), cy + ry * math.sin(2 * math.pi * i / n)) for i in range(n)]
    return rotate(pts, num(s, "rot", 0, -3600, 3600), cx, cy)


def point_list(s):
    raw = s.get("pts")
    if not isinstance(raw, list) or len(raw) < 2 or len(raw) > 20000:
        raise ValueError("pts")
    pts = []
    for q in raw:
        x, y = float(q[0]), float(q[1])
        if not (abs(x) < 1e5 and abs(y) < 1e5):
            raise ValueError("pts")
        if not pts or abs(pts[-1][0] - x) > 1e-9 or abs(pts[-1][1] - y) > 1e-9:
            pts.append((x, y))
    return pts


def dedupe_closed(pts):
    out = []
    for p in pts:
        if not out or abs(out[-1][0] - p[0]) > 1e-9 or abs(out[-1][1] - p[1]) > 1e-9:
            out.append(p)
    if len(out) > 1 and abs(out[0][0] - out[-1][0]) < 1e-9 and abs(out[0][1] - out[-1][1]) < 1e-9:
        out.pop()
    return out


def offset_closed(pts, d):
    """Versetzt ein geschlossenes Polygon um d (d > 0 nach aussen, d < 0 nach innen).
    Gibt None zurück, wenn die Form dabei zusammenfällt (Werkzeug zu gross)."""
    pts = dedupe_closed(pts)
    n = len(pts)
    if n < 3 or abs(area(pts)) < 1e-9:
        return None
    if area(pts) < 0:
        pts = pts[::-1]
    step = 2 * math.acos(max(-1.0, min(1.0, 1 - 0.02 / max(abs(d), 0.05))))
    groups = []
    for i in range(n):
        p0, p1, p2 = pts[i - 1], pts[i], pts[(i + 1) % n]
        e1 = (p1[0] - p0[0], p1[1] - p0[1])
        e2 = (p2[0] - p1[0], p2[1] - p1[1])
        l1, l2 = math.hypot(*e1), math.hypot(*e2)
        e1 = (e1[0] / l1, e1[1] / l1)
        e2 = (e2[0] / l2, e2[1] / l2)
        n1, n2 = (e1[1], -e1[0]), (e2[1], -e2[0])
        cross = e1[0] * e2[1] - e1[1] * e2[0]
        dot = e1[0] * e2[0] + e1[1] * e2[1]
        convex = cross > 0
        if abs(cross) < 1e-9 and dot > 0:
            groups.append([(p1[0] + d * n1[0], p1[1] + d * n1[1])])
            continue
        if (d > 0) == convex or 1 + dot < 0.05:
            a1 = math.atan2(d * n1[1], d * n1[0])
            a2 = math.atan2(d * n2[1], d * n2[0])
            da = (a2 - a1 + math.pi) % (2 * math.pi) - math.pi
            k = max(1, int(math.ceil(abs(da) / step)))
            g = []
            for j in range(k + 1):
                a = a1 + da * j / k
                g.append((p1[0] + abs(d) * math.cos(a), p1[1] + abs(d) * math.sin(a)))
            groups.append(g)
        else:
            mx, my = n1[0] + n2[0], n1[1] + n2[1]
            groups.append([(p1[0] + d * mx / (1 + dot), p1[1] + d * my / (1 + dot))])
    if d < 0:                                   # Kanten dürfen sich nicht umkehren
        for i in range(n):
            a = groups[i][-1]
            b = groups[(i + 1) % n][0]
            e = (pts[(i + 1) % n][0] - pts[i][0], pts[(i + 1) % n][1] - pts[i][1])
            if (b[0] - a[0]) * e[0] + (b[1] - a[1]) * e[1] <= 1e-9:
                return None
    out = [q for g in groups for q in g]
    if d < 0 and area(out) <= 0:
        return None
    return out


def closed_path(pts):
    return {"pts": list(pts) + [pts[0]], "closed": True}


def build(s, tool_r, laser, warnings, idx):
    """Gibt (op, [Pfade]) zurück. Pfad = {"pts", "closed"}."""
    t = s.get("type")
    op = s.get("op", "on")
    if op not in OPS:
        op = "on"
    label = "Form %d" % (idx + 1)
    if op == "none":
        return op, []
    if t == "drill":
        if laser:
            warnings.append(label + ": Bohren geht nur mit Fräser, übersprungen.")
            return "none", []
        return "drill", [{"pts": [(num(s, "x"), num(s, "y"))], "closed": False}]
    if t == "text":
        paths = cam.text_paths(P({"text": s.get("text", ""), "height": s.get("height", 10), "font": s.get("font", ""),
                                  "align": s.get("align", "left"),
                                  "letter_spacing": s.get("letter_spacing", 0), "bold": s.get("bold"), "italic": s.get("italic"),
                                  "upper": s.get("upper"), "line_spacing_factor": s.get("line_spacing_factor", 1.2)}), warnings)
        x, y = num(s, "x"), num(s, "y")
        R = num(s, "arc", 0)
        if R > 0.5 and paths:                      # Text auf Bogen: (x,y) ist der Kreismittelpunkt
            def _dense(pts, closed):
                out = []
                seq = list(pts) + ([pts[0]] if closed and pts else [])
                for i, (ax_, ay_) in enumerate(seq):
                    if i:
                        bx_, by_ = seq[i - 1]
                        k = int(math.hypot(ax_ - bx_, ay_ - by_) / 0.4)
                        out.extend((bx_ + (ax_ - bx_) * j / (k + 1), by_ + (ay_ - by_) * j / (k + 1)) for j in range(1, k + 1))
                    out.append((ax_, ay_))
                return out[:-1] if closed and pts else out
            paths = [{"pts": _dense(q["pts"], q["closed"]), "closed": q["closed"]} for q in paths]
            xs = [px for q in paths for px, _py in q["pts"]]
            mid = (min(xs) + max(xs)) / 2
            down = s.get("arc_dir") == "down"
            def _w(px, py):
                th = (px - mid) / R
                r = R - py if down else R + py
                return (math.sin(th) * r, -math.cos(th) * r) if down else (math.sin(th) * r, math.cos(th) * r)
            paths = [{"pts": [_w(px, py) for px, py in q["pts"]], "closed": q["closed"]} for q in paths]
        if s.get("mirror"):
            ax = num(s, "mirror_axis", 0)
            paths = [{"pts": [(2 * ax - (px + x), py + y) for px, py in q["pts"]], "closed": q["closed"]} for q in paths]
        else:
            paths = [{"pts": [(px + x, py + y) for px, py in q["pts"]], "closed": q["closed"]} for q in paths]
        trot = num(s, "rot", 0, -3600, 3600)
        if trot:   # Drehung um den Ankerpunkt (bei Bogentext: Kreismitte)
            pvx = (2 * num(s, "mirror_axis", 0) - x) if s.get("mirror") else x
            paths = [{"pts": rotate(q["pts"], trot, pvx, y), "closed": q["closed"]} for q in paths]
        if op in ("inside", "outside"):
            warnings.append(label + ": Text wird auf der Linie gefräst (aussen/innen gibt es nur für Formen).")
            op = "on"
        return op, paths
    if t == "rect":
        pts = rect_pts(s)
    elif t == "ellipse":
        pts = ellipse_pts(s)
    elif t in ("line", "polyline", "polygon"):
        pts = point_list(s)
        if t == "polygon":
            pts = dedupe_closed(pts)
            if len(pts) < 3:
                raise ValueError("pts")
        else:
            if op in ("inside", "outside", "pocket"):
                warnings.append(label + ": Offene Linie wird auf der Linie gefräst.")
            return "on", [{"pts": pts, "closed": False}]
    else:
        raise ValueError("type")
    pts = dedupe_closed(pts)
    if op in ("helix", "thread"):
        if t != "ellipse" or abs(num(s, "rx") - num(s, "ry")) > 0.01 or laser:
            warnings.append(label + ": «Loch fräsen» / «Gewinde fräsen» geht nur mit Fräser bei einem Kreis (Rx = Ry), übersprungen.")
            return "none", []
        return op, [closed_path(pts)]
    if op == "clear":          # Umgebung ausräumen: Form bleibt als Insel stehen, rundherum (Rand) wird bis zur Tiefe weggefräst
        if laser:
            warnings.append(label + ": «Umgebung ausräumen» geht nur mit Fräser, übersprungen.")
            return "none", []
        mg = num(s, "margin", 5, 0, 200)
        xs = [q[0] for q in pts]; ys = [q[1] for q in pts]
        x0, x1, y0, y1 = min(xs) - mg - tool_r, max(xs) + mg + tool_r, min(ys) - mg - tool_r, max(ys) + mg + tool_r
        outer = closed_path([(x0, y0), (x1, y0), (x1, y1), (x0, y1)])
        isl = closed_path(pts); isl["island"] = True
        return "pocket", [outer, isl]
    if op == "pocket":
        return op, [closed_path(pts)]
    if op in ("inside", "outside") and tool_r > 0:
        q = offset_closed(pts, tool_r if op == "outside" else -tool_r)
        if q is None:
            warnings.append(label + ": Fräser ist zu gross für die Innenkontur, übersprungen.")
            return "none", []
        return op, [closed_path(q)]
    return "on" if op in ("inside", "outside") else op, [closed_path(pts)]


def _ring(gb, cx, cy, r, z0, z1, rev_from=0.0):
    """Ein voller Kreis um (cx, cy) mit Radius r, Z geht linear von z0 nach z1 (Spirale) oder bleibt konstant."""
    n = max(24, min(360, int(math.ceil(2 * math.pi / math.acos(max(-1.0, 1 - 0.02 / max(r, 0.1)))))))
    for k in range(1, n + 1):
        a = rev_from + 2 * math.pi * k / n
        gb.cut(cx + r * math.cos(a), cy + r * math.sin(a), z0 + (z1 - z0) * k / n)


def helix_hole(gb, cx, cy, R, tool_r, pd, label, warnings):
    """Loch fräsen: Spiral-Einstieg am Rand, je Schicht ein voller Ring, dann von aussen nach innen ausräumen."""
    Rc = R - tool_r
    if Rc < 0.05:
        warnings.append(label + ": Der Fräser ist grösser als das Loch (Ø %.2f mm), übersprungen." % (2 * R))
        return
    step_mm = max(0.05, 2 * tool_r * pd.f("stepover", 40, 5, 100) / 100.0)
    z_prev = 0.0
    for z in cam.depth_levels(pd):
        gb.travel(cx + Rc, cy)
        gb.down(-z_prev)
        _ring(gb, cx, cy, Rc, -z_prev, -z)      # Spirale nach unten
        _ring(gb, cx, cy, Rc, -z, -z)           # Ring auf Tiefe (Rest der Spirale wegnehmen)
        r = Rc - step_mm
        while r > 0.05:
            gb.cut(cx + r, cy, -z)
            _ring(gb, cx, cy, r, -z, -z)
            r -= step_mm
        if Rc > tool_r * 0.5:
            gb.cut(cx, cy, -z)
        z_prev = z


def thread_mill(gb, cx, cy, R, tool_r, depth, pitch, external, label, warnings):
    """Gewinde fräsen mit Gewindefräser: Spirale, pro Umdrehung steigt Z um die Steigung (Rechtsgewinde, von unten nach oben).
    R = Nenn-Radius des Gewindes. Innen: Bahn bei R - Fräserradius, Aussen: bei R + Fräserradius."""
    pitch = max(0.1, pitch)
    Rp = R + tool_r if external else R - tool_r
    if Rp < 0.05:
        warnings.append(label + ": Gewindefräser ist grösser als das Gewinde, übersprungen.")
        return
    n = max(1, int(math.ceil(depth / pitch - 1e-9)))
    gb.travel(cx + Rp, cy)
    gb.down(-depth)
    for i in range(n):
        z0 = -depth + i * pitch
        _ring(gb, cx, cy, Rp, z0, min(0.0, z0 + pitch))
    _ring(gb, cx, cy, Rp, 0.0, 0.0)


def outline_pts(s):
    """Umriss einer geschlossenen Form (rect, ellipse, polygon) oder None."""
    t = s.get("type")
    if t == "rect":
        pts = rect_pts(s)
    elif t == "ellipse":
        pts = ellipse_pts(s)
    elif t == "polygon":
        pts = point_list(s)
    else:
        return None
    pts = dedupe_closed(pts)
    return pts if len(pts) >= 3 else None


def taper_layers(s, op, depth, pass_d, tool_r, label, warnings):
    """Schräge Wand: je Schicht ein eigener Umriss. Liefert [(z, Umriss-Punkte)].
    pocket/inside: Umriss wird mit der Tiefe kleiner, outside: grösser (Wand läuft nach aussen weg)."""
    ang = num(s, "taper", 0, 0, 60)
    if ang <= 0.05 or op not in ("pocket", "inside", "outside"):
        return None
    pts = outline_pts(s)
    if pts is None:
        warnings.append(label + ": Wandwinkel gibt es nur bei geschlossenen Formen (Rechteck, Kreis, Ellipse, Polygon).")
        return None
    k = math.tan(math.radians(ang))
    h = max(0.01, min(pass_d, depth))
    n = int(math.ceil(depth / h - 1e-9))
    layers = []
    for i in range(max(1, n)):
        z = min(depth, h * (i + 1))
        d = z * k
        if op == "outside":
            o = offset_closed(pts, d)
        else:
            o = offset_closed(pts, -d) if d > 1e-9 else pts
        if o is None or (op != "outside" and abs(area(o)) < 1e-6):
            warnings.append(label + ": Die schräge Wand läuft bei %.2f mm Tiefe zusammen, tiefer wird nicht gefräst." % (z - h if z - h > 0 else 0))
            break
        if op == "inside" and offset_closed(o, -tool_r) is None:
            warnings.append(label + ": Fräser ist für die schräge Wand ab %.2f mm Tiefe zu gross, tiefer wird nicht gefräst." % (z - h if z - h > 0 else 0))
            break
        layers.append((z, o))
    return layers or None


def generate(params, p, warnings):
    shapes = params.get("shapes")
    if not isinstance(shapes, list) or not shapes:
        raise CamError("Die Zeichnung ist leer.")
    if len(shapes) > MAX_SHAPES:
        raise CamError("Zu viele Formen (max. %d)." % MAX_SHAPES)
    laser = p.s("tool", "mill") == "laser"
    tool_d = p.f("tool_dia", 0.3, 0.01, 50)
    tool_r = 0.0 if laser else tool_d / 2.0
    default_depth = p.f("depth", 0.3, 0.001, 100)
    tasks = []
    layered = {}
    fields = {}
    for i, s in enumerate(shapes):
        if not isinstance(s, dict):
            continue
        if s.get("type") == "solid":
            if s.get("op") == "none":
                continue
            if laser:
                warnings.append("Form %d: 3D-Formen gehen nur mit Fräser, übersprungen." % (i + 1))
                continue
            try:
                fld = relief.solid_field(s, tool_d, tool_r)
            except (cam.CamError, KeyError, TypeError, ValueError) as e:
                warnings.append("Form %d: %s" % (i + 1, e))
                continue
            fields[i] = fld
            x0_, y0_, res_, H_ = fld
            rect = [(x0_, y0_), (x0_ + H_.shape[1] * res_, y0_), (x0_ + H_.shape[1] * res_, y0_ + H_.shape[0] * res_), (x0_, y0_ + H_.shape[0] * res_), (x0_, y0_)]
            tasks.append((PRIO["relief"], i, "relief", float(-H_.min()) or 0.001, [{"pts": rect, "closed": True}]))
            continue
        try:
            op, paths = build(s, tool_r, laser, warnings, i)
            depth = num(s, "depth", default_depth, 0.001, 100)
        except cam.CamError as e:
            warnings.append("Form %d: %s" % (i + 1, e))
            continue
        except (KeyError, TypeError, ValueError, IndexError):
            warnings.append("Form %d übersprungen: ungültige Werte." % (i + 1))
            continue
        if paths and op != "none" and not laser and num(s, "fase", 0, 0, 50) > 0.01 and s.get("type") in ("rect", "ellipse", "polygon"):
            pts_ = outline_pts(s)
            if pts_ is None:
                warnings.append("Form %d: Fase geht nur bei geschlossenen Formen." % (i + 1))
            else:
                fw = num(s, "fase", 0, 0.01, 50)
                side = s.get("fase_side") if s.get("fase_side") in ("in", "out") else ("in" if op == "outside" else "out")
                try:
                    fl = relief.chamfer_field(pts_, fw, num(s, "fase_depth", fw, 0.01, 50), side, tool_d, tool_r)
                except (cam.CamError, ValueError) as e:
                    warnings.append("Form %d: %s" % (i + 1, e))
                    fl = None
                if fl:
                    j_ = 100000 + i
                    fields[j_] = fl
                    xa, ya, ra, Ha = fl
                    rect = [(xa, ya), (xa + Ha.shape[1] * ra, ya), (xa + Ha.shape[1] * ra, ya + Ha.shape[0] * ra), (xa, ya + Ha.shape[0] * ra), (xa, ya)]
                    tasks.append((PRIO["relief"], j_, "relief", float(-Ha.min()) or 0.001, [{"pts": rect, "closed": True}]))
        if paths and op != "none":
            if op in ("pocket", "inside", "outside") and not laser and isinstance(s, dict) and num(s, "taper", 0, 0, 60) > 0.05:
                lay = taper_layers(s, op, depth, p.f("pass_depth", depth, 0.01, 100), tool_r, "Form %d" % (i + 1), warnings)
                if lay:
                    layered[i] = lay
            tasks.append((PRIO[op], i, op, depth, paths))
    if not tasks:
        raise CamError("Nichts zu fräsen: Bei allen Formen ist die Bearbeitung »keine« oder sie sind ungültig." + ((" " + " ".join(warnings)) if warnings else ""))
    xs = [x for t in tasks for q in t[4] for x, _ in q["pts"]]
    ys = [y for t in tasks for q in t[4] for _, y in q["pts"]]
    if min(xs) < -0.01 or min(ys) < -0.01:
        warnings.append("Teile liegen ausserhalb des Arbeitsbereichs (negative Koordinaten). Nullpunkt prüfen.")
    gb = GB(p, "Zeichnung (%d Formen)" % len(tasks))
    tasks.sort(key=lambda t: (t[0], t[1]))
    base = dict(p.d)
    i = 0
    while i < len(tasks):
        prio, _, op, depth, _ = tasks[i]
        if op == "relief":
            x0_, y0_, res_, H_ = fields[tasks[i][1]]
            idx_ = tasks[i][1] % 100000
            relief.emit_relief(gb, x0_, y0_, res_, H_, P(dict(base)), tool_d, tool_r,
                               ("Fase an Form %d" if tasks[i][1] >= 100000 else "3D-Form %d") % (idx_ + 1), warnings)
            i += 1
            continue
        if op == "thread":
            s = shapes[tasks[i][1]]
            thread_mill(gb, num(s, "cx"), num(s, "cy"), num(s, "rx"), tool_r, depth, num(s, "pitch", 1.0, 0.1, 10), bool(s.get("ext")),
                        "Form %d" % (tasks[i][1] + 1), warnings)
            i += 1
            continue
        if op == "helix":
            s = shapes[tasks[i][1]]
            helix_hole(gb, num(s, "cx"), num(s, "cy"), num(s, "rx"), tool_r, P(dict(base, depth=depth, pass_depth=min(depth, p.f("pass_depth", depth, 0.01, 100)))),
                       "Form %d" % (tasks[i][1] + 1), warnings)
            i += 1
            continue
        if tasks[i][1] in layered:
            for z, o in layered[tasks[i][1]]:
                pz = P(dict(base, depth=z, pass_depth=z, tabs=0, ramp=0))
                if op == "pocket":
                    try:
                        cam.emit_runs(gb, cam.fill_runs([closed_path(o)], pz), pz)
                    except CamError as e:
                        warnings.append("Form %d: %s" % (tasks[i][1] + 1, e))
                        break
                    if p.b("pocket_finish", True):
                        fo = offset_closed(o, -tool_r) if tool_r > 0 else o
                        if fo:
                            cam.emit_contours(gb, [closed_path(fo)], pz)
                else:
                    fo = offset_closed(o, tool_r if op == "outside" else -tool_r) if tool_r > 0 else o
                    if fo:
                        cam.emit_contours(gb, [closed_path(fo)], pz)
            i += 1
            continue
        grp = [tasks[i]]
        j = i + 1
        while j < len(tasks) and tasks[j][0] == prio and tasks[j][1] not in layered and abs(tasks[j][3] - depth) < 1e-9 and op in ("on", "inside", "outside"):
            grp.append(tasks[j])
            j += 1
        i = j
        pd = P(dict(base, depth=depth, pass_depth=min(depth, p.f("pass_depth", depth, 0.01, 100))))
        if op not in ("inside", "outside"):
            pd = P(dict(pd.d, tabs=0))         # Haltestege nur beim Ausschneiden
        if op == "drill":
            for t in grp:
                x, y = t[4][0]["pts"][0]
                gb.travel(x, y)
                last = None
                for d in cam.depth_levels(pd):
                    if last is not None:
                        gb.g("G0 Z%s" % cam.fmt(gb.clear))
                        gb.z = gb.clear
                    gb.down(-d)
                    last = d
            continue
        if op == "pocket":
            for t in grp:
                try:
                    runs = cam.fill_runs(t[4], pd)
                except CamError as e:
                    warnings.append("Form %d: %s" % (t[1] + 1, e))
                    continue
                cam.emit_runs(gb, runs, pd)
                if not laser and p.b("pocket_finish", True):
                    fin = []
                    for q in t[4]:
                        pts = q["pts"][:-1] if q["closed"] else q["pts"]
                        o = offset_closed(pts, tool_r if q.get("island") else -tool_r) if q["closed"] and len(pts) > 2 else None
                        if o:
                            fin.append(closed_path(o))
                    if fin:
                        cam.emit_contours(gb, fin, P(dict(pd.d, pass_depth=depth)))
            continue
        paths = [q for t in grp for q in t[4]]
        cam.emit_contours(gb, paths, pd)
    return gb.finish()
