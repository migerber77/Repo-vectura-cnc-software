"""Geometrie-Helfer für das Zeichnen: Boolesche Operationen, Versatz, Ecken runden/fasen.

Nur Standardbibliothek. Polygone sind Listen von [x, y]-Punkten (geschlossen, ohne Wiederholung des Startpunkts).
"""
import math

EPS = 1e-9


def area(p):
    return sum(p[i][0] * p[(i + 1) % len(p)][1] - p[(i + 1) % len(p)][0] * p[i][1] for i in range(len(p))) / 2.0


def clean(pts):
    out = []
    for q in pts:
        q = (float(q[0]), float(q[1]))
        if not out or abs(out[-1][0] - q[0]) > EPS or abs(out[-1][1] - q[1]) > EPS:
            out.append(q)
    if len(out) > 1 and abs(out[0][0] - out[-1][0]) < EPS and abs(out[0][1] - out[-1][1]) < EPS:
        out.pop()
    return out


def inside(pt, poly):
    x, y = pt
    c = False
    j = len(poly) - 1
    for i in range(len(poly)):
        xi, yi = poly[i]
        xj, yj = poly[j]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi:
            c = not c
        j = i
    return c


class _N:
    __slots__ = ("x", "y", "next", "prev", "inter", "neighbor", "alpha", "entry", "visited")

    def __init__(self, x, y, inter=False, alpha=0.0):
        self.x, self.y, self.inter, self.alpha = x, y, inter, alpha
        self.next = self.prev = self.neighbor = None
        self.entry = False
        self.visited = False


def _ring(pts):
    nodes = [_N(x, y) for x, y in pts]
    for i, n in enumerate(nodes):
        n.next = nodes[(i + 1) % len(nodes)]
        n.prev = nodes[i - 1]
    return nodes


def _seg_inter(a, b, c, d):
    """Schnittpunkt der Strecken a-b und c-d: (t, u) oder None; 'deg' bei Berührung/Überlappung."""
    r = (b[0] - a[0], b[1] - a[1])
    s = (d[0] - c[0], d[1] - c[1])
    den = r[0] * s[1] - r[1] * s[0]
    qp = (c[0] - a[0], c[1] - a[1])
    if abs(den) < 1e-12:
        if abs(qp[0] * r[1] - qp[1] * r[0]) < 1e-9 * (1 + abs(r[0]) + abs(r[1])):
            return "deg" if (r[0] * s[0] + r[1] * s[1]) != 0 else None   # kollinear
        return None
    t = (qp[0] * s[1] - qp[1] * s[0]) / den
    u = (qp[0] * r[1] - qp[1] * r[0]) / den
    e = 1e-9
    if t < -e or t > 1 + e or u < -e or u > 1 + e:
        return None
    if t < e or t > 1 - e or u < e or u > 1 - e:
        return "deg"
    return t, u


def _clip_once(sub, clp, keep_in_sub, keep_in_clp):
    """Greiner-Hormann. Gibt Liste von Ringen zurück oder 'deg' bei Sonderfall."""
    S, C = _ring(sub), _ring(clp)
    ins_s, ins_c = {}, {}
    found = False
    for i in range(len(sub)):
        a, b = sub[i], sub[(i + 1) % len(sub)]
        for j in range(len(clp)):
            c, d = clp[j], clp[(j + 1) % len(clp)]
            r = _seg_inter(a, b, c, d)
            if r == "deg":
                return "deg"
            if r:
                t, u = r
                x, y = a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])
                ns, nc = _N(x, y, True, t), _N(x, y, True, u)
                ns.neighbor, nc.neighbor = nc, ns
                ins_s.setdefault(i, []).append(ns)
                ins_c.setdefault(j, []).append(nc)
                found = True
    if not found:
        return []
    for ring, ins in ((S, ins_s), (C, ins_c)):
        for i, lst in ins.items():
            lst.sort(key=lambda n: n.alpha)
            cur = ring[i]
            nxt = ring[(i + 1) % len(ring)]
            for n in lst:
                n.prev, cur.next = cur, n
                cur = n
            cur.next = nxt
            # prev von nxt
        # prev-Zeiger neu setzen
        start = ring[0]
        n = start
        while True:
            n.next.prev = n
            n = n.next
            if n is start:
                break
    for ring, other in ((S, clp), (C, sub)):
        status = inside((ring[0].x, ring[0].y), other)
        n = ring[0]
        while True:
            if n.inter:
                n.entry = not status
                status = not status
            n = n.next
            if n is ring[0]:
                break
    rings = []
    starts = [n for lst in ins_s.values() for n in lst]
    for st in starts:
        if st.visited:
            continue
        pts = []
        cur = st
        which = "S"
        guard = 0
        while True:
            guard += 1
            if guard > 100000:
                return "deg"
            cur.visited = True
            cur.neighbor.visited = True
            keep = keep_in_sub if which == "S" else keep_in_clp
            fwd = (cur.entry == keep)
            pts.append((cur.x, cur.y))
            cur = cur.next if fwd else cur.prev
            while not cur.inter:
                pts.append((cur.x, cur.y))
                cur = cur.next if fwd else cur.prev
                guard += 1
                if guard > 100000:
                    return "deg"
            cur = cur.neighbor
            which = "C" if which == "S" else "S"
            if cur is st or cur is st.neighbor:
                break
        if len(pts) >= 3:
            rings.append(pts)
    return rings


def boolean(a, b, op):
    """op: 'union' | 'inter' | 'diff' (a minus b). Rückgabe: Liste {pts, hole}."""
    a, b = clean(a), clean(b)
    if len(a) < 3 or len(b) < 3:
        raise ValueError("Zu wenige Punkte")
    if area(a) < 0:
        a = a[::-1]
    if area(b) < 0:
        b = b[::-1]
    keep = {"union": (False, False), "inter": (True, True), "diff": (False, True)}[op]
    bb = b
    res = None
    for k in range(6):
        res = _clip_once(a, bb, keep[0], keep[1])
        if res != "deg":
            break
        dx, dy = 1.7e-6 * (k + 1), 1.1e-6 * (k + 1)       # B minimal verschieben, wenn Kanten sich berühren
        bb = [(x + dx, y + dy) for x, y in b]
    if res == "deg":
        raise ValueError("Die Formen berühren sich so, dass die Operation nicht berechnet werden kann")
    if res == []:                                           # keine Schnittpunkte: Lage zueinander prüfen
        a_in_b = inside(a[0], bb)
        b_in_a = inside(bb[0], a)
        if op == "union":
            return [{"pts": [list(p) for p in (b if a_in_b else a)], "hole": False}] if (a_in_b or b_in_a) \
                else [{"pts": [list(p) for p in a], "hole": False}, {"pts": [list(p) for p in b], "hole": False}]
        if op == "inter":
            if a_in_b:
                return [{"pts": [list(p) for p in a], "hole": False}]
            if b_in_a:
                return [{"pts": [list(p) for p in b], "hole": False}]
            return []
        if a_in_b:
            return []
        if b_in_a:
            return [{"pts": [list(p) for p in a], "hole": False}, {"pts": [list(p) for p in b], "hole": True}]
        return [{"pts": [list(p) for p in a], "hole": False}]
    out = []
    for r in res:
        r = clean(r)
        if len(r) >= 3 and abs(area(r)) > 1e-9:
            out.append(r)
    # Loch = Ring, der in einem anderen Ring liegt
    rings = []
    for i, r in enumerate(out):
        hole = any(j != i and inside(r[0], o) and abs(area(o)) > abs(area(r)) for j, o in enumerate(out))
        rings.append({"pts": [list(p) for p in r], "hole": hole})
    return rings


def offset(pts, d):
    import shapes
    r = shapes.offset_closed([tuple(p) for p in pts], d)
    if not r:
        raise ValueError("Der Versatz lässt die Form verschwinden")
    return [list(p) for p in r]


def corners(pts, r, mode="round"):
    """Ecken runden ('round', Radius r) oder fasen ('chamfer', Länge r) eines geschlossenen Polygons."""
    pts = clean(pts)
    n = len(pts)
    if n < 3:
        raise ValueError("Zu wenige Punkte")
    if r <= 0:
        return [list(p) for p in pts]
    ccw = area(pts) > 0
    out = []
    for i in range(n):
        p0, p1, p2 = pts[i - 1], pts[i], pts[(i + 1) % n]
        v1 = (p0[0] - p1[0], p0[1] - p1[1])
        v2 = (p2[0] - p1[0], p2[1] - p1[1])
        l1, l2 = math.hypot(*v1), math.hypot(*v2)
        if l1 < EPS or l2 < EPS:
            out.append(p1)
            continue
        u1, u2 = (v1[0] / l1, v1[1] / l1), (v2[0] / l2, v2[1] / l2)
        cosang = max(-1.0, min(1.0, u1[0] * u2[0] + u1[1] * u2[1]))
        ang = math.acos(cosang)                              # Winkel zwischen den Kanten
        if ang > math.pi - 0.03 or ang < 0.03:               # praktisch gerade oder Spitze
            out.append(p1)
            continue
        lim = 0.5 * min(l1, l2)
        if mode == "chamfer":
            t = min(r, lim)
            out.append((p1[0] + u1[0] * t, p1[1] + u1[1] * t))
            out.append((p1[0] + u2[0] * t, p1[1] + u2[1] * t))
            continue
        t = r / math.tan(ang / 2)
        rr = r
        if t > lim:
            t = lim
            rr = t * math.tan(ang / 2)
        a1 = (p1[0] + u1[0] * t, p1[1] + u1[1] * t)
        a2 = (p1[0] + u2[0] * t, p1[1] + u2[1] * t)
        bis = (u1[0] + u2[0], u1[1] + u2[1])
        bl = math.hypot(*bis)
        if bl < EPS:
            out.append(p1)
            continue
        dist = rr / math.sin(ang / 2)
        c = (p1[0] + bis[0] / bl * dist, p1[1] + bis[1] / bl * dist)
        s1 = math.atan2(a1[1] - c[1], a1[0] - c[0])
        s2 = math.atan2(a2[1] - c[1], a2[0] - c[0])
        da = (s2 - s1 + math.pi) % (2 * math.pi) - math.pi
        k = max(2, int(math.ceil(abs(da) / (2 * math.acos(max(-1.0, min(1.0, 1 - 0.03 / max(rr, 0.05))))))))
        for j in range(k + 1):
            a = s1 + da * j / k
            out.append((c[0] + rr * math.cos(a), c[1] + rr * math.sin(a)))
    return [list(p) for p in clean(out)]


def _ring0(pts):
    c = clean(pts)
    if len(c) < 3 or abs(area(c)) < 1e-9:
        return None
    return c if area(c) > 0 else c[::-1]


def _pieces(h, other_outer, other_holes):
    """Teile des Lochs h, die nach dem Verschmelzen mit der anderen Form (Aussenkontur + Löcher) leer bleiben."""
    out = []
    try:
        for r in boolean(h, other_outer, "diff"):
            if not r["hole"]:
                out.append([tuple(q) for q in r["pts"]])
    except ValueError:
        out.append(h)
    for oh in other_holes:
        try:
            for r in boolean(h, oh, "inter"):
                if not r["hole"]:
                    out.append([tuple(q) for q in r["pts"]])
        except ValueError:
            pass
    return out


def union_all(polys):
    """Vereinigt viele geschlossene Formen (jede ggf. mit Löchern: {"pts", "holes"}). Rückgabe: Liste {pts, hole}."""
    pool = []                                                # Einträge: [Aussenring, [Löcher]]
    for e in polys:
        pts = e.get("pts") if isinstance(e, dict) else e
        r = _ring0(pts or [])
        if r is None:
            continue
        hs = [h for h in (_ring0(x) for x in (e.get("holes") or [])) if h] if isinstance(e, dict) else []
        pool.append([r, hs])
    if not pool:
        raise ValueError("Zu wenige Formen")
    bbs = lambda r: (min(x for x, _ in r), min(y for _, y in r), max(x for x, _ in r), max(y for _, y in r))
    again = True
    while again and len(pool) > 1:
        again = False
        for i in range(len(pool)):
            bi = bbs(pool[i][0])
            for j in range(i + 1, len(pool)):
                bj = bbs(pool[j][0])
                if bi[2] < bj[0] - 1e-6 or bj[2] < bi[0] - 1e-6 or bi[3] < bj[1] - 1e-6 or bj[3] < bi[1] - 1e-6:
                    continue
                A, B = pool[i], pool[j]
                try:
                    res = boolean(A[0], B[0], "union")
                except ValueError:
                    continue
                outs = [r for r in res if not r["hole"]]
                if len(outs) != 1:
                    continue
                holes = [[tuple(q) for q in r["pts"]] for r in res if r["hole"]]
                for h in A[1]:
                    holes += _pieces(h, B[0], B[1])
                for h in B[1]:
                    holes += _pieces(h, A[0], A[1])
                pool[i] = [[tuple(q) for q in outs[0]["pts"]], [h for h in (_ring0(x) for x in holes) if h]]
                del pool[j]
                again = True
                break
            if again:
                break
    out = []
    for r, hs in pool:
        out.append({"pts": [list(q) for q in r], "hole": False})
        out += [{"pts": [list(q) for q in h], "hole": True} for h in hs]
    return out


def run(req):
    """Eingang für den Server: {op, a, b, d}."""
    op = req.get("op")
    if op == "unionall":
        polys = req.get("polys") or []
        if len(polys) > 80:
            raise ValueError("Zu viele Formen (max. 80)")
        return {"rings": union_all(polys)}
    a = req.get("a") or []
    if op in ("union", "inter", "diff"):
        return {"rings": boolean(a, req.get("b") or [], op)}
    d = float(req.get("d", 0))
    if op == "offset":
        return {"rings": [{"pts": offset(a, d), "hole": False}]}
    if op in ("round", "chamfer"):
        return {"rings": [{"pts": corners(a, abs(d), op), "hole": False}]}
    raise ValueError("Unbekannte Operation")
