"""CAM für GRBL: Text, SVG, Bild und Planfräsen -> G-Code.

Alle Masse in mm. Das Werkstück-Nullpunkt-Konzept: Das Design liegt mit seiner
linken unteren Ecke auf X0/Y0 (plus Versatz). Z0 ist die Materialoberfläche.
"""
import base64
import glob
import io
import math
import gcode_utils
import os
import re
import xml.etree.ElementTree as ET

import numpy as np
from PIL import Image, ImageDraw, ImageOps
from fontTools.pens.basePen import BasePen
from fontTools.ttLib import TTFont


class CamError(Exception):
    pass


# --------------------------------------------------------------------------
# Parameter
# --------------------------------------------------------------------------
class P:
    def __init__(self, d):
        self.d = d or {}

    def f(self, k, default, lo=None, hi=None):
        v = self.d.get(k, default)
        try:
            v = float(v)
        except (TypeError, ValueError):
            v = float(default)
        if v != v:
            v = float(default)
        if lo is not None and v < lo:
            v = lo
        if hi is not None and v > hi:
            v = hi
        return v

    def s(self, k, default=""):
        v = self.d.get(k, default)
        return default if v is None else str(v)

    def b(self, k, default=False):
        v = self.d.get(k, default)
        if isinstance(v, str):
            return v.lower() in ("1", "true", "on", "ja", "yes")
        return bool(v)


def fmt(v):
    s = ("%.3f" % v).rstrip("0").rstrip(".")
    return "0" if s in ("-0", "") else s


# --------------------------------------------------------------------------
# G-Code-Erzeuger
# --------------------------------------------------------------------------
class GB:
    def __init__(self, p, title):
        self.p = p
        self.laser = p.s("tool", "mill") == "laser"
        self.lines = []
        self.paused = False      # Sicherheits-Pause schon eingefügt?
        self.first_xy = None     # erster Fahrweg in XY (für «am Ende zum Start»)
        self.F = None
        self.z = None            # aktuelle Z-Höhe (None = unbekannt)
        self.ox = p.f("x0", 0)
        self.oy = p.f("y0", 0)
        self.safe = p.f("safe_z", 3.0, 0.5, 100)
        self.clear = min(p.f("clear_z", 0.5, 0.1, 50), self.safe)
        self.feed = p.f("feed", 300, 1, 20000)
        self.plunge = p.f("plunge", 100, 1, 20000)
        self.spindle = p.f("spindle", 1000, 0, 100000)
        self.power = p.f("power", 500, 0, 100000)
        self.g("(%s)" % title)
        self.g("G21 G90 G94 G17")
        if self.laser:
            self.g("M4 S%s" % fmt(self.power))
        else:
            self.g("G0 Z%s" % fmt(self.safe))
            self.z = self.safe
            self.spindle_on()

    def spindle_on(self):
        p = self.p
        if self.spindle > 0:
                    soft = p.f("softstart", 4.0, 0, 60)   # Sanftanlauf: Drehzahl in Stufen hochfahren, schont das Netzteil (Steuerung resettet sonst)
                    if soft > 0.05 and self.spindle > 100:
                        for ln in gcode_utils.spindle_ramp(self.spindle, soft, True, fmt):
                            self.g(ln)
                        self.g("G4 P%s" % fmt(p.f("spinup", 2.0, 0, 30)))
                    else:
                        self.g("M3 S%s" % fmt(self.spindle))
                        self.g("G4 P%s" % fmt(p.f("spinup", 2.0, 0, 30)))

    def spindle_off(self):
        """Spindel aus: bei Sanftanlauf auch stufenlos herunterfahren, sonst sofort M5."""
        soft = self.p.f("softstart", 4.0, 0, 60)
        if soft > 0.05 and self.spindle > 100:
            for ln in gcode_utils.spindle_ramp(self.spindle, soft, False, fmt):
                self.g(ln)
        else:
            self.g("M5")

    def tool_change(self, name, p):
        """Werkzeugwechsel: hochfahren, Spindel aus, Pause (Weiter-Knopf), danach Spindel wieder an."""
        if self.laser:
            return
        self.lift()
        self.g("G0 Z%s" % fmt(self.safe))
        self.z = self.safe
        if self.spindle > 0:
            self.spindle_off()
        safe_name = "".join(ch for ch in name if ch.isalnum() or ch in " -_.")[:40]
        self.g("(MSG,Werkzeugwechsel: %s - wechseln und Z neu nullen, dann Weiter)" % safe_name)
        self.g("M0")
        self.p = p
        self.feed = p.f("feed", 300, 1, 20000)
        self.plunge = p.f("plunge", 100, 1, 20000)
        self.spindle = p.f("spindle", 1000, 0, 100000)
        self.F = None
        self.paused = False
        self.spindle_on()

    def g(self, s):
        self.lines.append(s)

    def finish(self):
        if self.laser:
            self.g("M5")
        else:
            self.g("G0 Z%s" % fmt(self.safe))
            if self.spindle > 0:
                self.spindle_off()
        mode = int(self.p.f("end_pos", 0, 0, 2))   # 0 = X0 Y0, 1 = stehen bleiben (nur hochfahren), 2 = zurück zum Start der Fräsbahn
        if mode == 0:
            self.g("G0 X0 Y0")
        elif mode == 2 and self.first_xy is not None:
            self.g("G0 X%s Y%s" % (fmt(self.first_xy[0]), fmt(self.first_xy[1])))
        self.g("M2")
        return "\n".join(self.lines) + "\n"

    # Mill-Primitive ---------------------------------------------------------
    def lift(self, height=None):
        if self.laser:
            return
        h = self.safe if height is None else height
        if self.z is None or self.z < h - 1e-9:
            self.g("G0 Z%s" % fmt(h))
            self.z = h

    def travel(self, x, y, hop=None):
        self.lift(hop)
        if self.first_xy is None:
            self.first_xy = (x + self.ox, y + self.oy)
        self.g("G0 X%s Y%s" % (fmt(x + self.ox), fmt(y + self.oy)))

    def down(self, z):
        """Eintauchen auf Tiefe z (negativ)."""
        if self.laser:
            return
        if self.z is None or self.z > self.clear + 1e-9:
            self.g("G0 Z%s" % fmt(self.clear))
        if z < self.clear and not self.paused and self.p.f("pause_first", 0, 0, 1) >= 0.5:
            self.paused = True                      # Sicherheits-Pause: Fräser steht knapp über dem Material, Weiter-Knopf setzt fort
            if self.z is None or abs(self.z - self.clear) > 1e-9:
                self.g("G0 Z%s" % fmt(self.clear))
            self.g("(MSG,Pause: Fraeser steht %s mm ueber dem Material - pruefen, dann Weiter)" % fmt(self.clear))
            self.g("M0")
        if z < self.clear:
            self.g("G1 Z%s F%s" % (fmt(z), fmt(self.plunge)))
            self.F = self.plunge
        self.z = z

    def cut(self, x, y, z=None):
        s = "G1 X%s Y%s" % (fmt(x + self.ox), fmt(y + self.oy))
        if z is not None and not self.laser:
            s += " Z%s" % fmt(z)
            self.z = z
        if self.F != self.feed:
            s += " F%s" % fmt(self.feed)
            self.F = self.feed
        self.g(s)


def depth_levels(p):
    depth = p.f("depth", 0.3, 0.001, 100)
    step = p.f("pass_depth", depth, 0.01, 100)
    n = int(math.ceil(depth / step - 1e-9))
    return [min(depth, step * (i + 1)) for i in range(max(1, n))]


def order_paths(paths):
    n = len(paths)
    if n < 2 or n > 20000:
        return paths
    S = np.array([p["pts"][0] for p in paths], dtype=float)
    E = np.array([p["pts"][-1] for p in paths], dtype=float)
    closed = np.array([p["closed"] for p in paths])
    used = np.zeros(n, bool)
    cur = np.array([0.0, 0.0])
    out = []
    for _ in range(n):
        ds = np.hypot(S[:, 0] - cur[0], S[:, 1] - cur[1])
        de = np.hypot(E[:, 0] - cur[0], E[:, 1] - cur[1])
        de[closed] = np.inf
        ds[used] = np.inf
        de[used] = np.inf
        i = int(ds.argmin())
        j = int(de.argmin())
        if ds[i] <= de[j]:
            k, rev = i, False
        else:
            k, rev = j, True
        used[k] = True
        p = paths[k]
        if rev:
            p = {"pts": p["pts"][::-1], "closed": p["closed"]}
            cur = S[k]
        else:
            cur = E[k]
        out.append(p)
    return out


def hop_height(gb, dist, tool_d):
    return gb.clear if dist < max(8.0, tool_d * 4) else gb.safe


def emit_contours(gb, paths, p):
    """Konturen abfahren. Mehrere Tiefenschritte pro Pfad."""
    paths = order_paths(paths)
    depths = depth_levels(p)
    tool_d = p.f("tool_dia", 0.3, 0.01, 50)
    last = None
    for pth in paths:
        pts = pth["pts"]
        if len(pts) < 2:
            continue
        if gb.laser:
            n = int(p.f("passes", 1, 1, 50))
            gb.travel(pts[0][0], pts[0][1])
            for k in range(n):
                seq = pts if (k % 2 == 0 or pth["closed"]) else pts[::-1]
                if k and pth["closed"]:
                    gb.cut(seq[0][0], seq[0][1])
                for q in seq[1:]:
                    gb.cut(q[0], q[1])
            continue
        hop = None
        if last is not None:
            hop = hop_height(gb, math.hypot(pts[0][0] - last[0], pts[0][1] - last[1]), tool_d)
        gb.travel(pts[0][0], pts[0][1], hop)
        D = depths[-1]
        tabs = int(p.f("tabs", 0, 0, 50)) if pth["closed"] else 0
        tab_w = p.f("tab_width", 3.0, 0.5, 50)
        tab_h = p.f("tab_height", 1.0, 0.1, 50)
        use_tabs = tabs > 0 and D > tab_h + 0.05
        ramp = p.f("ramp", 0, 0, 200) if pth["closed"] else 0
        for k, d in enumerate(depths):
            seq = pts if (k % 2 == 0 or pth["closed"]) else pts[::-1]
            z = -d
            rest = seq
            if ramp > 0:
                start_z = -depths[k - 1] if k else 0.0
                rest, ramp_pts = ramp_down(gb, seq, start_z, z, ramp)
            else:
                gb.down(z)
                ramp_pts = []
            if use_tabs and z < -(D - tab_h) - 1e-9:
                cut_with_tabs(gb, rest, z, -(D - tab_h), tabs, tab_w)
            else:
                for q in rest[1:]:
                    gb.cut(q[0], q[1])
            if ramp_pts:
                for q in ramp_pts[1:]:             # Rampe auf Tiefe nachfahren
                    gb.cut(q[0], q[1])
                if k < len(depths) - 1:            # zurück zum Anfang (Nut ist schon frei)
                    for q in ramp_pts[::-1][1:]:
                        gb.cut(q[0], q[1])
        last = (pts[0][0], pts[0][1]) if pth["closed"] else (
            (pts[-1][0], pts[-1][1]) if len(depths) % 2 else (pts[0][0], pts[0][1]))


def _zmove(gb, z):
    gb.g("G1 Z%s F%s" % (fmt(z), fmt(gb.plunge)))
    gb.F = gb.plunge
    gb.z = z


def split_path(pts, dist):
    """Polylinie bei Länge dist teilen: (Anfang bis dist, Rest ab dist)."""
    acc = 0.0
    head = [pts[0]]
    for i in range(1, len(pts)):
        a, b = pts[i - 1], pts[i]
        seg = math.hypot(b[0] - a[0], b[1] - a[1])
        if acc + seg >= dist - 1e-9 and seg > 0:
            t = (dist - acc) / seg
            m = (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)
            return head + [m], [m] + list(pts[i:])
        head.append(b)
        acc += seg
    return head, [pts[-1]]


def ramp_down(gb, seq, z0, z1, length):
    """Schräg eintauchen: auf den ersten `length` mm der Kontur von z0 nach z1. Gibt (Rest, Rampenstück) zurück."""
    total = sum(math.hypot(b[0] - a[0], b[1] - a[1]) for a, b in zip(seq, seq[1:]))
    L = min(length, total / 2.0)
    if L <= 0.05 or z1 >= z0:
        gb.down(z1)
        return seq, []
    head, rest = split_path(seq, L)
    if gb.z is None or gb.z > gb.clear + 1e-9:
        gb.g("G0 Z%s" % fmt(gb.clear))
    if z0 < gb.clear:
        _zmove(gb, z0)
    acc = 0.0
    for a, b in zip(head, head[1:]):
        acc += math.hypot(b[0] - a[0], b[1] - a[1])
        zz = z0 + (z1 - z0) * min(1.0, acc / L)
        gb.cut(b[0], b[1], zz)
    return rest, head


def cut_with_tabs(gb, pts, z, ztab, n, width):
    """Geschlossene Kontur fräsen und an n Stellen Haltestege (Höhe bis ztab) stehen lassen."""
    total = sum(math.hypot(b[0] - a[0], b[1] - a[1]) for a, b in zip(pts, pts[1:]))
    if total < n * width * 2:
        for q in pts[1:]:
            gb.cut(q[0], q[1])
        return
    ivs = [((k + 0.5) * total / n - width / 2.0, (k + 0.5) * total / n + width / 2.0) for k in range(n)]
    cz = z
    acc = 0.0
    for a, b in zip(pts, pts[1:]):
        seg = math.hypot(b[0] - a[0], b[1] - a[1])
        if seg <= 1e-9:
            continue
        cuts = sorted({acc + seg} | {v for iv in ivs for v in iv if acc < v < acc + seg})
        s0 = acc
        for s1 in cuts:
            mid = (s0 + s1) / 2.0
            want = ztab if any(lo <= mid <= hi for lo, hi in ivs) else z
            t1 = (s1 - acc) / seg
            q = (a[0] + (b[0] - a[0]) * t1, a[1] + (b[1] - a[1]) * t1)
            if want != cz:
                _zmove(gb, want)
                cz = want
            gb.cut(q[0], q[1])
            s0 = s1
        acc += seg
    if cz != z:
        _zmove(gb, z)

def emit_runs(gb, runs, p):
    """Schraffur-Linien (Taschenfräsen). Tiefenschritt aussen, Linien innen."""
    tool_d = p.f("tool_dia", 0.3, 0.01, 50)
    if gb.laser:
        for _ in range(int(p.f("passes", 1, 1, 50))):
            for a, b in runs:
                gb.travel(a[0], a[1])
                gb.cut(b[0], b[1])
        return
    for d in depth_levels(p):
        last = None
        for a, b in runs:
            hop = None
            if last is not None:
                hop = hop_height(gb, math.hypot(a[0] - last[0], a[1] - last[1]), tool_d)
            gb.travel(a[0], a[1], hop)
            gb.down(-d)
            gb.cut(b[0], b[1])
            last = b


# --------------------------------------------------------------------------
# Füllung per Pixelmaske
# --------------------------------------------------------------------------
def _smin(a, w):
    """Gleitendes Minimum der Fenstergrösse w entlang der letzten Achse (Rand = 0)."""
    r = w // 2
    ap = np.pad(a, ((0, 0), (r, r)))
    m = ap
    cur = 1
    while cur * 2 <= w:
        m = np.minimum(m[:, : m.shape[1] - cur], m[:, cur:])
        cur *= 2
    if cur < w:
        d = w - cur
        m = np.minimum(m[:, : m.shape[1] - d], m[:, d:])
    return m


def erode(mask, r_px):
    if r_px <= 0:
        return mask
    w = 2 * r_px + 1
    m = _smin(mask, w)
    m = _smin(np.ascontiguousarray(m.T), w).T
    return np.ascontiguousarray(m)


def paths_bbox(paths):
    xs = [q[0] for p in paths for q in p["pts"]]
    ys = [q[1] for p in paths for q in p["pts"]]
    if not xs:
        raise CamError("Keine Konturen gefunden")
    return min(xs), min(ys), max(xs), max(ys)


def fill_runs(paths, p):
    tool_d = p.f("tool_dia", 0.3, 0.01, 50)
    laser = p.s("tool", "mill") == "laser"
    if laser:
        stepover = p.f("line_spacing", 0.1, 0.02, 5)
        r_tool = 0.0
    else:
        stepover = max(0.02, tool_d * p.f("stepover", 40, 5, 100) / 100.0)
        r_tool = tool_d / 2.0
    minx, miny, maxx, maxy = paths_bbox(paths)
    res = max(0.02, min(0.1, (stepover if laser else tool_d) / 5.0))
    while ((maxx - minx) / res + 4) * ((maxy - miny) / res + 4) > 30e6:
        res *= 1.5
    margin = int(math.ceil(r_tool / res)) + 2
    W = int(math.ceil((maxx - minx) / res)) + 2 * margin + 1
    H = int(math.ceil((maxy - miny) / res)) + 2 * margin + 1
    mask = np.zeros((H, W), np.uint8)
    for pth in paths:
        if len(pth["pts"]) < 3:
            continue
        pix = [((x - minx) / res + margin, (maxy - y) / res + margin) for x, y in pth["pts"]]
        px = [a for a, _ in pix]
        py = [b for _, b in pix]
        x0, y0 = int(math.floor(min(px))) - 1, int(math.floor(min(py))) - 1
        x1, y1 = int(math.ceil(max(px))) + 2, int(math.ceil(max(py))) + 2
        x0, y0 = max(0, x0), max(0, y0)
        x1, y1 = min(W, x1), min(H, y1)
        if x1 <= x0 or y1 <= y0:
            continue
        im = Image.new("L", (x1 - x0, y1 - y0), 0)
        ImageDraw.Draw(im).polygon([(a - x0, b - y0) for a, b in pix], fill=1)
        mask[y0:y1, x0:x1] ^= np.asarray(im, dtype=np.uint8)
    r_px = int(round(r_tool / res))
    mask = erode(mask, r_px)
    step_px = max(1, int(round(stepover / res)))
    rows = list(range(H - 1, -1, -step_px))
    runs = []
    flip = False
    for i in rows:
        row = mask[i]
        if not row.any():
            continue
        d = np.diff(np.concatenate(([0], row, [0])).astype(np.int8))
        st = np.flatnonzero(d == 1)
        en = np.flatnonzero(d == -1) - 1
        y = maxy - (i - margin) * res
        seg = [((minx + (a - margin) * res, y), (minx + (b - margin) * res, y)) for a, b in zip(st, en)]
        if flip:
            seg = [(b, a) for a, b in reversed(seg)]
        flip = not flip
        runs.extend(seg)
    if not runs:
        raise CamError("Fräser/Strahl ist für diese Form zu gross, es bleibt keine Fläche übrig. "
                       "Kleineren Fräserdurchmesser wählen.")
    return runs


def normalize(paths, p):
    minx, miny, _, _ = paths_bbox(paths)
    return [{"pts": [(x - minx, y - miny) for x, y in q["pts"]], "closed": q["closed"]} for q in paths]


def vector_gcode(paths, p, title):
    if not paths:
        raise CamError("Keine Konturen gefunden")
    paths = normalize(paths, p)
    minx, miny, maxx, maxy = paths_bbox(paths)
    gb = GB(p, title)
    mode = p.s("mode", "contour")
    if mode == "fill":
        runs = fill_runs(paths, p)
        emit_runs(gb, runs, p)
    else:
        emit_contours(gb, paths, p)
    gb.g("(Grösse %.2f x %.2f mm)" % (maxx - minx, maxy - miny))
    return gb.finish()


# --------------------------------------------------------------------------
# Text
# --------------------------------------------------------------------------
_FONT_CACHE = None


def font_dirs():
    here = os.path.dirname(os.path.abspath(__file__))
    return [os.path.join(here, "fonts"), os.path.join(here, "bundled_fonts"), "/usr/share/fonts", "/usr/local/share/fonts",
            os.path.expanduser("~/.fonts"), os.path.expanduser("~/.local/share/fonts")]


def list_fonts(refresh=False):
    global _FONT_CACHE
    if _FONT_CACHE is not None and not refresh:
        return _FONT_CACHE
    found = {}
    for d in font_dirs():
        for ext in ("ttf", "otf", "TTF", "OTF"):
            for path in glob.glob(os.path.join(d, "**", "*." + ext), recursive=True):
                name = os.path.splitext(os.path.basename(path))[0]
                if "ersatz" in name.lower():      # alte Ersatzschriften (z. B. aus früheren Versionen) nicht mehr anbieten
                    continue
                if name not in found:
                    found[name] = path
    _FONT_CACHE = dict(sorted(found.items(), key=lambda kv: kv[0].lower()))
    return _FONT_CACHE


def ui_font_names():
    """Namen für die Schriftliste: ohne Fett-/Kursiv-Varianten (dafür gibt es die Häkchen Fett / Kursiv)."""
    return [n for n in list_fonts() if not re.search(r"bold|italic|oblique|fett|kursiv", n, re.I)]


class FlatPen(BasePen):
    def __init__(self, glyphset, scale, ox, oy, out, shear=0.0):
        super().__init__(glyphset)
        self.s, self.ox, self.oy, self.out, self.cur, self.sh = scale, ox, oy, out, None, shear

    def _t(self, pt):
        return (self.ox + (pt[0] + pt[1] * self.sh) * self.s, self.oy + pt[1] * self.s)

    def _moveTo(self, pt):
        self.cur = [self._t(pt)]

    def _lineTo(self, pt):
        self.cur.append(self._t(pt))

    def _curveToOne(self, p1, p2, p3):
        p0 = self.cur[-1]
        q1, q2, q3 = self._t(p1), self._t(p2), self._t(p3)
        ln = (math.hypot(q1[0] - p0[0], q1[1] - p0[1]) + math.hypot(q2[0] - q1[0], q2[1] - q1[1])
              + math.hypot(q3[0] - q2[0], q3[1] - q2[1]))
        n = max(4, min(48, int(ln / 0.15) + 1))
        for i in range(1, n + 1):
            t = i / n
            u = 1 - t
            self.cur.append((u ** 3 * p0[0] + 3 * u * u * t * q1[0] + 3 * u * t * t * q2[0] + t ** 3 * q3[0],
                             u ** 3 * p0[1] + 3 * u * u * t * q1[1] + 3 * u * t * t * q2[1] + t ** 3 * q3[1]))

    def _closePath(self):
        if self.cur and len(self.cur) > 2:
            if self.cur[0] != self.cur[-1]:
                self.cur.append(self.cur[0])
            self.out.append({"pts": self.cur, "closed": True})
        self.cur = None

    def _endPath(self):
        if self.cur and len(self.cur) > 1:
            self.out.append({"pts": self.cur, "closed": False})
        self.cur = None


_STYLE_WORDS = re.compile(r"bold|fett|black|heavy|semibold|italic|oblique|kursiv|regular|book|roman|[^a-z0-9]")


def _fam_key(name):
    return _STYLE_WORDS.sub("", name.lower())


def resolve_font(name, bold, italic):
    """Wählt zur Schrift die passende Fett-/Kursiv-Variante derselben Familie.
    Liefert (Pfad, schräg_stellen, fett_fehlt)."""
    fonts = list_fonts()
    path = fonts.get(name) or fonts.get("DejaVuSans") or (next(iter(fonts.values())) if fonts else None)
    if path is None or not (bold or italic):
        return path, False, False
    key = _fam_key(name if name in fonts else "DejaVuSans")
    fam = [(n, pth) for n, pth in fonts.items() if _fam_key(n) == key]

    def flags(n):
        low = n.lower()
        return (bool(re.search(r"bold|fett|black|heavy", low)), bool(re.search(r"italic|oblique|kursiv", low)))
    for n, pth in fam:
        if flags(n) == (bool(bold), bool(italic)):
            return pth, False, False
    if italic:      # Kursiv fehlt -> schräg stellen (12°), Fett nach Möglichkeit behalten
        for n, pth in fam:
            if flags(n) == (bool(bold), False):
                return pth, True, False
        return path, True, bool(bold)
    return path, False, True    # Fett gewünscht, aber keine Fett-Variante installiert


def text_paths(p, warnings=None):
    text = p.s("text", "").replace("\r", "")
    if p.d.get("upper"):
        text = text.upper()
    if not text.strip():
        raise CamError("Bitte einen Text eingeben")
    name = p.s("font", "")
    path, shear_it, bold_missing = resolve_font(name, bool(p.d.get("bold")), bool(p.d.get("italic")))
    if bold_missing and warnings is not None:
        warnings.append("Schrift «%s» hat keine Fett-Variante; es wird normal gefräst. Eine Fett-Schrift (z. B. «Arial Fett») wählen." % (name or "DejaVuSans"))
    if path is None:
        raise CamError("Keine Schriftarten gefunden (Paket fonts-dejavu-core installieren)")
    try:
        font = TTFont(path, fontNumber=0, lazy=True)
    except Exception as e:
        raise CamError("Schrift lässt sich nicht laden: %s" % e)
    gs = font.getGlyphSet()
    cmap = font.getBestCmap() or {}
    upm = font["head"].unitsPerEm
    cap = 0
    try:
        cap = getattr(font["OS/2"], "sCapHeight", 0) or 0
    except Exception:
        pass
    if not cap:
        cap = 0.7 * upm
    height = p.f("height", 10, 0.5, 1000)
    scale = height / cap
    spacing = p.f("letter_spacing", 0, -5, 50)
    line_pitch = upm * scale * p.f("line_spacing_factor", 1.2, 0.5, 4)
    hmtx = font["hmtx"]
    align = p.s("align", "left")
    out = []
    lines = text.split("\n")
    widths = []
    for ln in lines:
        w = 0.0
        for ch in ln:
            g = cmap.get(ord(ch))
            adv = hmtx[g][0] if g in hmtx.metrics else upm * 0.3
            w += adv * scale + spacing
        widths.append(max(0.0, w - spacing))
    maxw = max(widths) if widths else 0
    for i, ln in enumerate(lines):
        x = {"left": 0.0, "center": (maxw - widths[i]) / 2, "right": maxw - widths[i]}.get(align, 0.0)
        y = -i * line_pitch
        for ch in ln:
            g = cmap.get(ord(ch))
            if g is None or g not in gs:
                x += upm * 0.3 * scale + spacing
                continue
            pen = FlatPen(gs, scale, x, y, out, 0.2126 if shear_it else 0.0)
            gs[g].draw(pen)
            x += hmtx[g][0] * scale + spacing
    if not out:
        raise CamError("Der Text enthält keine darstellbaren Zeichen")
    return out


# --------------------------------------------------------------------------
# SVG
# --------------------------------------------------------------------------
_NUM = re.compile(r"[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?")
_IDENT = (1, 0, 0, 1, 0, 0)


def _mul(m1, m2):
    a1, b1, c1, d1, e1, f1 = m1
    a2, b2, c2, d2, e2, f2 = m2
    return (a1 * a2 + c1 * b2, b1 * a2 + d1 * b2, a1 * c2 + c1 * d2, b1 * c2 + d1 * d2,
            a1 * e2 + c1 * f2 + e1, b1 * e2 + d1 * f2 + f1)


def _transform(s):
    m = _IDENT
    for name, args in re.findall(r"(\w+)\s*\(([^)]*)\)", s or ""):
        a = [float(x) for x in _NUM.findall(args)]
        t = _IDENT
        try:
            if name == "translate":
                t = (1, 0, 0, 1, a[0], a[1] if len(a) > 1 else 0)
            elif name == "scale":
                t = (a[0], 0, 0, a[1] if len(a) > 1 else a[0], 0, 0)
            elif name == "rotate":
                r = math.radians(a[0])
                c, sn = math.cos(r), math.sin(r)
                t = (c, sn, -sn, c, 0, 0)
                if len(a) == 3:
                    t = _mul(_mul((1, 0, 0, 1, a[1], a[2]), t), (1, 0, 0, 1, -a[1], -a[2]))
            elif name == "matrix":
                t = tuple(a[:6])
            elif name == "skewX":
                t = (1, 0, math.tan(math.radians(a[0])), 1, 0, 0)
            elif name == "skewY":
                t = (1, math.tan(math.radians(a[0])), 0, 1, 0, 0)
        except IndexError:
            pass
        m = _mul(m, t)
    return m


def _apply(m, pts):
    a, b, c, d, e, f = m
    return [(a * x + c * y + e, b * x + d * y + f) for x, y in pts]


def _arc(x1, y1, rx, ry, phi, fa, fs, x2, y2, us):
    if rx == 0 or ry == 0 or (x1 == x2 and y1 == y2):
        return [(x2, y2)]
    rx, ry = abs(rx), abs(ry)
    ph = math.radians(phi)
    cp, sp = math.cos(ph), math.sin(ph)
    dx, dy = (x1 - x2) / 2, (y1 - y2) / 2
    x1p = cp * dx + sp * dy
    y1p = -sp * dx + cp * dy
    lam = x1p ** 2 / rx ** 2 + y1p ** 2 / ry ** 2
    if lam > 1:
        s = math.sqrt(lam)
        rx *= s
        ry *= s
    num = rx ** 2 * ry ** 2 - rx ** 2 * y1p ** 2 - ry ** 2 * x1p ** 2
    den = rx ** 2 * y1p ** 2 + ry ** 2 * x1p ** 2
    co = math.sqrt(max(0, num / den)) if den else 0
    if fa == fs:
        co = -co
    cxp = co * rx * y1p / ry
    cyp = -co * ry * x1p / rx
    cx = cp * cxp - sp * cyp + (x1 + x2) / 2
    cy = sp * cxp + cp * cyp + (y1 + y2) / 2

    def ang(ux, uy, vx, vy):
        a = math.atan2(ux * vy - uy * vx, ux * vx + uy * vy)
        return a
    th1 = ang(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry)
    dth = ang((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry)
    if not fs and dth > 0:
        dth -= 2 * math.pi
    elif fs and dth < 0:
        dth += 2 * math.pi
    n = int(max(6, min(180, abs(dth) * max(rx, ry) * us / 0.15)))
    pts = []
    for i in range(1, n + 1):
        t = th1 + dth * i / n
        x = cp * rx * math.cos(t) - sp * ry * math.sin(t) + cx
        y = sp * rx * math.cos(t) + cp * ry * math.sin(t) + cy
        pts.append((x, y))
    pts[-1] = (x2, y2)
    return pts


def parse_path(d, us):
    """SVG-Pfad -> Liste (Punkte, geschlossen). us = mm pro Einheit (für Glättung)."""
    res = []
    i, n = 0, len(d or "")
    x = y = sx = sy = 0.0
    cur = []
    lastc = None
    lastq = None
    cmd = None
    ws = re.compile(r"[\s,]*")

    def skip():
        nonlocal i
        i = ws.match(d, i).end()

    def number():
        nonlocal i
        skip()
        m = _NUM.match(d, i)
        if not m:
            raise ValueError
        i = m.end()
        return float(m.group())

    def flag():
        nonlocal i
        skip()
        if i < n and d[i] in "01":
            i += 1
            return int(d[i - 1])
        raise ValueError

    def bez(p0, p1, p2, p3):
        ln = math.hypot(p1[0] - p0[0], p1[1] - p0[1]) + math.hypot(p2[0] - p1[0], p2[1] - p1[1]) \
            + math.hypot(p3[0] - p2[0], p3[1] - p2[1])
        k = int(max(4, min(80, ln * us / 0.15 + 1)))
        out = []
        for j in range(1, k + 1):
            t = j / k
            u = 1 - t
            out.append((u ** 3 * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t ** 3 * p3[0],
                        u ** 3 * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t ** 3 * p3[1]))
        return out

    def flush(closed):
        nonlocal cur
        if len(cur) > 1:
            res.append((cur, closed))
        cur = []

    try:
        while True:
            skip()
            if i >= n:
                break
            ch = d[i]
            if ch.isalpha():
                cmd = ch
                i += 1
                if cmd in "Zz":
                    if cur:
                        cur.append((sx, sy))
                    flush(True)
                    x, y = sx, sy
                    lastc = lastq = None
                    continue
            elif cmd is None:
                break
            rel = cmd.islower()
            c = cmd.upper()
            if c == "M":
                nx, ny = number(), number()
                if rel:
                    nx += x
                    ny += y
                flush(False)
                x, y, sx, sy = nx, ny, nx, ny
                cur = [(x, y)]
                cmd = "l" if rel else "L"
                lastc = lastq = None
            elif c == "L":
                nx, ny = number(), number()
                if rel:
                    nx += x
                    ny += y
                x, y = nx, ny
                cur.append((x, y))
                lastc = lastq = None
            elif c == "H":
                nx = number()
                x = x + nx if rel else nx
                cur.append((x, y))
                lastc = lastq = None
            elif c == "V":
                ny = number()
                y = y + ny if rel else ny
                cur.append((x, y))
                lastc = lastq = None
            elif c == "C":
                v = [number() for _ in range(6)]
                if rel:
                    v = [v[0] + x, v[1] + y, v[2] + x, v[3] + y, v[4] + x, v[5] + y]
                cur.extend(bez((x, y), (v[0], v[1]), (v[2], v[3]), (v[4], v[5])))
                lastc = (v[2], v[3])
                lastq = None
                x, y = v[4], v[5]
            elif c == "S":
                v = [number() for _ in range(4)]
                if rel:
                    v = [v[0] + x, v[1] + y, v[2] + x, v[3] + y]
                c1 = (2 * x - lastc[0], 2 * y - lastc[1]) if lastc else (x, y)
                cur.extend(bez((x, y), c1, (v[0], v[1]), (v[2], v[3])))
                lastc = (v[0], v[1])
                lastq = None
                x, y = v[2], v[3]
            elif c in "QT":
                if c == "Q":
                    v = [number() for _ in range(4)]
                    if rel:
                        v = [v[0] + x, v[1] + y, v[2] + x, v[3] + y]
                    q = (v[0], v[1])
                    ex, ey = v[2], v[3]
                else:
                    ex, ey = number(), number()
                    if rel:
                        ex += x
                        ey += y
                    q = (2 * x - lastq[0], 2 * y - lastq[1]) if lastq else (x, y)
                c1 = (x + 2 / 3 * (q[0] - x), y + 2 / 3 * (q[1] - y))
                c2 = (ex + 2 / 3 * (q[0] - ex), ey + 2 / 3 * (q[1] - ey))
                cur.extend(bez((x, y), c1, c2, (ex, ey)))
                lastq = q
                lastc = None
                x, y = ex, ey
            elif c == "A":
                rx, ry, ph = number(), number(), number()
                fa, fs = flag(), flag()
                ex, ey = number(), number()
                if rel:
                    ex += x
                    ey += y
                cur.extend(_arc(x, y, rx, ry, ph, fa, fs, ex, ey, us))
                x, y = ex, ey
                lastc = lastq = None
            else:
                break
    except ValueError:
        pass
    flush(False)
    return res


def _ulen(s, default=None):
    if s is None:
        return default
    m = re.match(r"\s*([-+]?(?:\d+\.?\d*|\.\d+))\s*(mm|cm|in|pt|pc|px|%)?", s)
    if not m or m.group(2) == "%":
        return default
    f = {"mm": 1, "cm": 10, "in": 25.4, "pt": 25.4 / 72, "pc": 25.4 / 6, "px": 25.4 / 96, None: 25.4 / 96}
    return float(m.group(1)) * f[m.group(2)]


def _local(tag):
    return tag.split("}", 1)[1] if "}" in tag else tag


def svg_paths(data, p):
    import importers
    try:
        data = importers.to_svg(data)
    except importers.ImportError_ as e:
        raise CamError(str(e))
    try:
        root = ET.fromstring(data)
    except ET.ParseError as e:
        raise CamError("SVG nicht lesbar: %s" % e)
    if _local(root.tag) != "svg":
        raise CamError("Das ist keine SVG-Datei")
    us = 25.4 / 96
    vb = re.findall(r"[-+]?\d*\.?\d+(?:[eE][-+]?\d+)?", root.get("viewBox", ""))
    wmm = _ulen(root.get("width"))
    if len(vb) == 4 and float(vb[2]) > 0:
        us = (wmm / float(vb[2])) if wmm else us
    skip_tags = {"defs", "clipPath", "mask", "symbol", "pattern", "metadata", "title", "desc",
                 "style", "marker", "script"}
    out = []
    unsupported = set()

    def hidden(el):
        st = el.get("style", "")
        return el.get("display") == "none" or "display:none" in st.replace(" ", "")

    def add(m, pts, closed):
        t = _apply(m, pts)
        if closed and t and t[0] != t[-1]:
            t.append(t[0])
        if len(t) > 1:
            out.append({"pts": [(x * us, -y * us) for x, y in t], "closed": closed})

    def walk(el, m):
        tag = _local(el.tag)
        if tag in skip_tags or hidden(el):
            return
        m = _mul(m, _transform(el.get("transform")))
        try:
            if tag == "path":
                for pts, closed in parse_path(el.get("d", ""), us):
                    add(m, pts, closed)
            elif tag == "rect":
                x, y = float(el.get("x", 0)), float(el.get("y", 0))
                w, h = float(el.get("width", 0)), float(el.get("height", 0))
                if w > 0 and h > 0:
                    add(m, [(x, y), (x + w, y), (x + w, y + h), (x, y + h)], True)
            elif tag in ("circle", "ellipse"):
                cx, cy = float(el.get("cx", 0)), float(el.get("cy", 0))
                if tag == "circle":
                    rx = ry = float(el.get("r", 0))
                else:
                    rx, ry = float(el.get("rx", 0)), float(el.get("ry", 0))
                if rx > 0 and ry > 0:
                    k = int(max(24, min(360, 2 * math.pi * max(rx, ry) * us / 0.3)))
                    add(m, [(cx + rx * math.cos(2 * math.pi * j / k), cy + ry * math.sin(2 * math.pi * j / k))
                            for j in range(k)], True)
            elif tag == "line":
                add(m, [(float(el.get("x1", 0)), float(el.get("y1", 0))),
                        (float(el.get("x2", 0)), float(el.get("y2", 0)))], False)
            elif tag in ("polyline", "polygon"):
                v = [float(x) for x in _NUM.findall(el.get("points", ""))]
                pts = list(zip(v[0::2], v[1::2]))
                add(m, pts, tag == "polygon")
            elif tag in ("text", "image", "use"):
                unsupported.add(tag)
        except (TypeError, ValueError):
            pass
        for ch in el:
            walk(ch, m)

    start = _IDENT
    if len(vb) == 4:
        start = (1, 0, 0, 1, -float(vb[0]), -float(vb[1]))
    walk(root, start)
    if not out:
        msg = "Keine Linien im SVG gefunden."
        if unsupported:
            msg += " Nicht unterstützt: %s. Text in Inkscape zuerst in Pfade umwandeln (Pfad > Objekt in Pfad)." \
                % ", ".join(sorted(unsupported))
        raise CamError(msg)
    width = p.f("width", 0, 0, 5000)
    if width > 0:
        minx, miny, maxx, maxy = paths_bbox(out)
        if maxx - minx > 1e-9:
            f = width / (maxx - minx)
            out = [{"pts": [(x * f, y * f) for x, y in q["pts"]], "closed": q["closed"]} for q in out]
    return out, sorted(unsupported)


# --------------------------------------------------------------------------
# Bild (Raster)
# --------------------------------------------------------------------------
def load_image(data):
    try:
        im = Image.open(io.BytesIO(data))
        im.load()
    except Exception as e:
        raise CamError("Bild nicht lesbar: %s" % e)
    if im.mode in ("RGBA", "LA") or (im.mode == "P" and "transparency" in im.info):
        im = im.convert("RGBA")
        bg = Image.new("RGBA", im.size, (255, 255, 255, 255))
        bg.alpha_composite(im)
        im = bg
    return im.convert("L")


def _runs(row):
    idx = np.flatnonzero(np.diff(row)) + 1
    starts = np.concatenate(([0], idx))
    ends = np.concatenate((idx - 1, [len(row) - 1]))
    return starts, ends, row[starts]


def raster_gcode(data, p):
    laser = p.s("tool", "mill") == "laser"
    im = load_image(data)
    width = p.f("width", 50, 1, 2000)
    height = width * im.height / im.width
    lsp = p.f("line_spacing", 0.1 if laser else 0.25, 0.02, 5)
    resx = p.f("res_x", 0.1, 0.02, 5)
    cols = max(2, int(round(width / resx)))
    rows = max(1, int(round(height / lsp)))
    if cols * rows > 6_000_000:
        raise CamError("Bild bei dieser Auflösung zu gross (%d x %d Punkte). "
                       "Zeilenabstand oder Auflösung vergrössern." % (cols, rows))
    px = width / cols
    py = height / rows
    im = im.resize((cols, rows), Image.LANCZOS)
    if p.b("autocontrast", True):
        im = ImageOps.autocontrast(im, cutoff=1)
    mode = p.s("levels", "gray")
    if mode == "dither":
        arr = (np.asarray(im.convert("1")) == 0).astype(np.float32)
    else:
        arr = 1.0 - np.asarray(im, dtype=np.float32) / 255.0
        if mode == "binary":
            arr = (arr >= p.f("threshold", 50, 1, 99) / 100.0).astype(np.float32)
        else:
            arr = arr ** p.f("gamma", 1.0, 0.2, 5)
    if p.b("invert", False):
        arr = 1.0 - arr
    arr[arr < 0.02] = 0.0

    gb = GB(p, "Bild %.1f x %.1f mm" % (width, height))
    if laser:
        smax = p.f("power", 500, 1, 100000)
        smin = p.f("power_min", 0, 0, smax)
        q = np.where(arr > 0, np.round(smin + arr * (smax - smin)), 0).astype(np.int32)
        gb.g("G1 F%s" % fmt(gb.feed))
        gb.F = gb.feed
        for n, i in enumerate(range(rows - 1, -1, -1)):
            row = q[i]
            if not row.any():
                continue
            st, en, val = _runs(row)
            segs = list(zip(st.tolist(), en.tolist(), val.tolist()))
            while segs and segs[0][2] == 0:
                segs.pop(0)
            while segs and segs[-1][2] == 0:
                segs.pop()
            y = (rows - 1 - i + 0.5) * py
            if n % 2:
                segs = [(b, a, v) for a, b, v in reversed(segs)]
            first = segs[0]
            xs = (first[0] if n % 2 == 0 else first[0] + 1) * px
            gb.g("G0 X%s Y%s" % (fmt(xs + gb.ox), fmt(y + gb.oy)))
            for a, b, v in segs:
                xe = (b + 1) * px if n % 2 == 0 else b * px
                if v == 0:
                    gb.g("G0 X%s" % fmt(xe + gb.ox))
                else:
                    gb.g("G1 X%s S%s" % (fmt(xe + gb.ox), fmt(v)))
        return gb.finish()

    depth = p.f("depth", 0.5, 0.01, 50)
    zstep = max(0.01, depth / 40.0)
    zq = np.round(arr * depth / zstep).astype(np.int32)
    cur = None
    last = [None, None, None]
    first = True
    for n, i in enumerate(range(rows - 1, -1, -1)):
        y = (rows - 1 - i + 0.5) * py
        st, en, val = _runs(zq[i])
        pts = []
        for a, b, v in zip(st.tolist(), en.tolist(), val.tolist()):
            z = -v * zstep
            pts.append(((a + 0.5) * px, z))
            if b != a:
                pts.append(((b + 0.5) * px, z))
        if n % 2:
            pts.reverse()
        for k, (x, z) in enumerate(pts):
            if first:
                gb.travel(x, y)
                gb.down(z)
                last = [x, y, z]
                first = False
                continue
            if k == 0 and abs(last[0] - x) < 1e-6 and abs(last[1] - y) < 1e-6 and abs(last[2] - z) < 1e-9:
                continue
            s = "G1"
            if abs(last[0] - x) > 1e-6:
                s += " X%s" % fmt(x + gb.ox)
            if abs(last[1] - y) > 1e-6:
                s += " Y%s" % fmt(y + gb.oy)
            if abs(last[2] - z) > 1e-6:
                s += " Z%s" % fmt(z)
            if s == "G1":
                continue
            if gb.F != gb.feed:
                s += " F%s" % fmt(gb.feed)
                gb.F = gb.feed
            gb.g(s)
            last = [x, y, z]
    gb.z = last[2]
    return gb.finish()


# --------------------------------------------------------------------------
# Planfräsen
# --------------------------------------------------------------------------
def facing_gcode(p):
    w = p.f("width", 100, 1, 2000)
    h = p.f("height", 60, 1, 2000)
    tool_d = p.f("tool_dia", 6, 0.1, 50)
    if tool_d > min(w, h):
        raise CamError("Fräser ist grösser als die Fläche")
    step = tool_d * p.f("stepover", 40, 5, 95) / 100.0
    r = tool_d / 2.0
    x0, x1 = r, w - r
    ys = []
    y = r
    while y < h - r - 1e-6:
        ys.append(y)
        y += step
    ys.append(h - r)
    gb = GB(p, "Planfräsen %.1f x %.1f mm" % (w, h))
    if gb.laser:
        raise CamError("Planfräsen gibt es nur mit Fräser")
    depths = depth_levels(p)
    for d in depths:
        gb.travel(x0, ys[0])
        gb.down(-d)
        cx = x0
        for k, y in enumerate(ys):
            if k:
                gb.cut(cx, y)          # seitlicher Versatz an der Kante
            cx = x1 if cx == x0 else x0
            gb.cut(cx, y)
    return gb.finish()


# --------------------------------------------------------------------------
# Einstieg
# --------------------------------------------------------------------------
def generate(kind, params):
    p = P(params)
    warnings = []
    if kind == "text":
        paths = text_paths(p)
        g = vector_gcode(paths, p, "Text: " + p.s("text", "")[:30].replace("\n", " ").replace("(", "").replace(")", ""))
    elif kind == "svg":
        raw = _file(params)
        paths, unsup = svg_paths(raw, p)
        if unsup:
            warnings.append("Nicht unterstützte SVG-Elemente übersprungen: " + ", ".join(unsup))
        g = vector_gcode(paths, p, "SVG")
    elif kind == "image":
        g = raster_gcode(_file(params), p)
    elif kind == "facing":
        g = facing_gcode(p)
    elif kind == "shapes":
        import shapes
        g = shapes.generate(params, p, warnings)
    else:
        raise CamError("Unbekannte Art: %s" % kind)
    return g, warnings


def _file(params):
    b = (params or {}).get("file_b64")
    if not b:
        raise CamError("Bitte eine Datei auswählen")
    if "," in b[:100]:
        b = b.split(",", 1)[1]
    try:
        return base64.b64decode(b)
    except Exception:
        raise CamError("Datei konnte nicht gelesen werden")
