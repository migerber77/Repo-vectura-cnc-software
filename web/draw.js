(() => {
'use strict';
const C = window.CNC;
const $ = s => document.querySelector(s);
const $$ = s => Array.from(document.querySelectorAll(s));

const OPS = [['on', 'Auf der Linie'], ['outside', 'Aussen herum'], ['inside', 'Innen'], ['pocket', 'Tasche (ausräumen)'], ['clear', 'Umgebung ausräumen (Form bleibt stehen)'], ['helix', 'Loch fräsen (Spirale, nur Kreis)'], ['thread', 'Gewinde fräsen (Gewindefräser, nur Kreis)'], ['none', 'Keine (Hilfslinie)']];
const SOLIDS = [['bore', 'Bohrung'], ['cutout', 'Abfräsung'], ['sphere', 'Kugelmulde'], ['cone', 'Kegelsenkung'], ['ramp', 'Rampe / Schräge'], ['groove_round', 'Runde Rinne'], ['groove_v', 'V-Rinne'],
  ['dome', 'Kugel / Halbkugel'], ['box', 'Quader'], ['cube', 'Würfel'], ['cylinder', 'Zylinder'], ['cone_up', 'Kegel'], ['frustum', 'Kegelstumpf'], ['pyramid', 'Pyramide'], ['wedge', 'Keil'], ['roof', 'Satteldach'], ['heightimg', 'Höhenbild']];
const SOLID_RAISED = ['dome', 'box', 'cylinder', 'cone_up', 'frustum', 'pyramid', 'wedge', 'roof'];   // erhaben: Material rundherum wird abgetragen
const SOLID_DIR4 = ['ramp', 'wedge'], SOLID_DIR2 = ['groove_round', 'groove_v', 'roof'];
const SOLID_ICON = {   // Linien-Bilder (24×24)
  bore: '<ellipse cx="12" cy="7" rx="7" ry="3"/><path d="M5 7v10a7 3 0 0 0 14 0V7"/>', cutout: '<path d="M3 8h5v6h8V8h5"/><path d="M8 14v3h8v-3" opacity=".5"/>',
  sphere: '<path d="M4 9h16"/><path d="M5 9a7 7 0 0 0 14 0"/><path d="M8.5 12.5a4 4 0 0 0 4 2.5"/>',
  cone: '<ellipse cx="12" cy="7" rx="8" ry="3"/><path d="M4 7l8 13 8-13"/>',
  ramp: '<path d="M3 18h18V7z"/><path d="M3 18l5 3h13"/><path d="M21 7v11"/>',
  groove_round: '<path d="M2 8h5a5 5 0 0 0 10 0h5"/><path d="M2 12h3M19 12h3" opacity=".5"/>',
  groove_v: '<path d="M2 8h6l4 10 4-10h6"/>',
  dome: '<path d="M3 17a9 9 0 0 1 18 0z"/><ellipse cx="12" cy="17" rx="9" ry="2.5"/>',
  box: '<path d="M12 3l8 4v10l-8 4-8-4V7z"/><path d="M12 11l8-4M12 11v10M12 11L4 7"/>',
  cube: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M12 12l8-4.5M12 12v9M12 12L4 7.5"/>',
  cylinder: '<ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v11a7 3 0 0 0 14 0V6"/>',
  cone_up: '<path d="M12 3L5 18M12 3l7 15"/><path d="M5 18a7 3 0 0 0 14 0 7 3 0 0 0-14 0z"/>',
  frustum: '<ellipse cx="12" cy="5.5" rx="4" ry="1.7"/><path d="M8 5.5L4 18M16 5.5L20 18"/><path d="M4 18a8 3 0 0 0 16 0"/>',
  pyramid: '<path d="M12 3l9 15-9 3-9-3z"/><path d="M12 3v18"/>',
  wedge: '<path d="M3 17L19 8v8l-8 5z"/><path d="M19 8l-8 5v8M11 13L3 17"/>',
  roof: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/><path d="M12 4v3" opacity=".5"/>',
  heightimg: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 16l5-5 4 4 3-3 6 6"/><circle cx="16" cy="9" r="1.5"/>'
};
const solidSvg = (k, n) => '<svg class="si" viewBox="0 0 24 24" width="' + (n || 30) + '" height="' + (n || 30) + '" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (SOLID_ICON[k] || '') + '</svg>';
const OPCOL = { solid: '#4fd1c5', on: '#7cc0ff', outside: '#ffb454', inside: '#5be09b', pocket: '#c792ea', helix: '#e07be0', thread: '#f08fb0', drill: '#ff6b6b', none: '#7a8794' };
const TOOLHINT = {
  area: 'Fläche ausfräsen: Rechteck aufziehen. Es wird komplett ausgeräumt, die Fräsbahn rechnet die Software gleich aus.',
  areapoly: 'Freie Fläche ausfräsen: Eckpunkte antippen, Doppeltippen oder Enter schliesst die Fläche. Sie wird komplett ausgeräumt.',
  measure: 'Messen: zwei Punkte antippen, es wird genau dort gemessen, wo du klickst. Haken «Messen frei» weg = rastet auf Ecken, Mitten, Bohrlöcher und Ränder ein. Ein dritter Tipp startet neu.',
  select: 'Form antippen = auswählen und ziehen. Leere Fläche ziehen = verschieben, zwei Finger / Mausrad = zoomen.',
  hand: 'Ziehen = Ansicht verschieben, zwei Finger / Mausrad = zoomen.',
  rect: 'Ziehen: Rechteck aufziehen.', circle: 'Ziehen: von der Mitte nach aussen (Kreis).', ellipse: 'Ziehen: Rahmen der Ellipse aufziehen.',
  line: 'Ziehen: Linie von A nach B.', polygon: 'Punkte antippen. Fertig: Doppelklick, Enter oder Knopf »Fertig«. Erster Punkt = schliessen.',
  polyline: 'Punkte antippen (offene Linie). Fertig: Doppelklick, Enter oder Knopf »Fertig«.',
  text: 'Antippen, wo der Text beginnen soll (Grundlinie links).', drill: 'Antippen: Bohrung setzen.'
};
const SETTINGS_KEYS = ['tool', 'tool_dia', 'depth', 'pass_depth', 'feed', 'plunge', 'safe_z', 'spindle', 'stepover', 'power', 'passes', 'tabs', 'tab_width', 'tab_height', 'ramp', 'tool_shape', 'tool_angle', 'end_pos', 'softstart', 'pause_first'];

const D = {
  shapes: [], sel: -1, tool: 'select', snap: 1,
  view: { s: 3, ox: 30, oy: 300 },
  undo: [], redo: [], temp: null, poly: null, hover: null,
  path: null, showPath: true, showRapid: false, showRoute: true, gcode: '', drag: null,
  stock: { w: 300, h: 180, t: 10 }
};
const cv = $('#dCanvas'), ctx = cv.getContext('2d');
const V3 = { on: false, R: [1, 0, 0, 0, 1, 0, 0, 0, 1], zoom: 1, drag: null, px: 0, py: 0, rc: null };   // 3D-Ansicht des Tisches (im Hauptfeld)
let dpr = 1, W = 300, H = 300, inited = false;

// ------------------------------------------------------------------ Geometrie
function rot(pts, deg, cx, cy) {
  if (!deg) return pts;
  const c = Math.cos(deg * Math.PI / 180), s = Math.sin(deg * Math.PI / 180);
  return pts.map(([x, y]) => [cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c]);
}
function segN(r) { return Math.max(24, Math.min(200, Math.ceil(2 * Math.PI / Math.acos(Math.max(-1, 1 - 0.05 / Math.max(r, 0.1)))))); }
function polyOf(s) {
  if (s.type === 'solid' && ['sphere', 'cone', 'dome', 'cylinder', 'cone_up', 'frustum', 'bore'].includes(s.kind)) {   // Rundkörper: Kreis/Ellipse statt Rechteck
    const rx = s.w / 2, ry = s.h / 2, cx0 = s.x + rx, cy0 = s.y + ry, n = segN(Math.max(rx, ry)), pts = [];
    for (let i = 0; i < n; i++) pts.push([cx0 + rx * Math.cos(2 * Math.PI * i / n), cy0 + ry * Math.sin(2 * Math.PI * i / n)]);
    return { pts: rot(pts, s.rot || 0, cx0, cy0), closed: true };
  }
  if (s.type === 'rect' || s.type === 'solid') {
    const { x, y, w, h } = s, r = Math.max(0, Math.min(s.r || 0, w / 2, h / 2));
    let pts;
    if (r < 1e-6) pts = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
    else {
      pts = []; const k = 8;
      [[x + w - r, y + r, -90], [x + w - r, y + h - r, 0], [x + r, y + h - r, 90], [x + r, y + r, 180]].forEach(([cx, cy, a0]) => {
        for (let i = 0; i <= k; i++) { const a = (a0 + 90 * i / k) * Math.PI / 180; pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); }
      });
    }
    return { pts: rot(pts, s.rot || 0, x + w / 2, y + h / 2), closed: true };
  }
  if (s.type === 'ellipse') {
    const n = segN(Math.max(s.rx, s.ry)), pts = [];
    for (let i = 0; i < n; i++) pts.push([s.cx + s.rx * Math.cos(2 * Math.PI * i / n), s.cy + s.ry * Math.sin(2 * Math.PI * i / n)]);
    return { pts: rot(pts, s.rot || 0, s.cx, s.cy), closed: true };
  }
  if (s.type === 'line' || s.type === 'polyline') return { pts: s.pts, closed: false };
  if (s.type === 'polygon') return { pts: s.pts, closed: true };
  return null;
}
const mctx = document.createElement('canvas').getContext('2d');
const tfont = (s, px) => (s.italic ? 'italic ' : '') + (s.bold ? 'bold ' : '') + px + 'px sans-serif';
const ttxt = s => s.upper ? String(s.text || '').toUpperCase() : String(s.text || '');
// Echte Umrisse des Textes (Schrift, Fett/Kursiv, Bogen) vom Server – Vorschau stimmt dadurch mit der Fräsbahn überein
const TP = { cache: {}, pend: {} };
function textKey(s) { return JSON.stringify([s.text, s.height, s.font, s.align, s.letter_spacing, s.bold, s.italic, s.upper, s.line_spacing_factor, s.arc, s.arc_dir]); }
function textPaths(s) {
  const k = textKey(s); if (TP.cache[k]) return TP.cache[k];
  if (!TP.pend[k]) {
    TP.pend[k] = true;
    C.api('POST', 'textpath', { text: s.text, height: s.height, font: s.font, align: s.align, letter_spacing: s.letter_spacing, bold: s.bold, italic: s.italic, upper: s.upper, line_spacing_factor: s.line_spacing_factor, arc: s.arc, arc_dir: s.arc_dir, x: 0, y: 0 })
      .then(r => { TP.cache[k] = r; }).catch(() => { TP.cache[k] = { paths: [], closed: [], failed: true }; })
      .finally(() => { delete TP.pend[k]; redraw(); });
  }
  return null;
}
function tXf(s) {   // Textpunkt (lokal) -> Welt: Versatz, Spiegeln, Drehen um den Ankerpunkt
  const ax = +s.mirror_axis || 0, pvx = s.mirror ? 2 * ax - s.x : s.x, a = (+s.rot || 0) * Math.PI / 180, c = Math.cos(a), sn = Math.sin(a);
  return (x, y) => { let X0 = x + s.x, Y0 = y + s.y; if (s.mirror) X0 = 2 * ax - X0; if (a) { const dx = X0 - pvx, dy = Y0 - s.y; X0 = pvx + dx * c - dy * sn; Y0 = s.y + dx * sn + dy * c; } return [X0, Y0]; };
}
function textRotBox(s, b) {
  if (!s.rot) return b; const f = tXf({ x: s.x, y: s.y, rot: s.rot }), ax = +s.mirror_axis || 0, pvx = s.mirror ? 2 * ax - s.x : s.x, a = s.rot * Math.PI / 180, c = Math.cos(a), sn = Math.sin(a);
  const cs = [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]].map(([x, y]) => [pvx + (x - pvx) * c - (y - s.y) * sn, s.y + (x - pvx) * sn + (y - s.y) * c]);
  return [Math.min(...cs.map(q => q[0])), Math.min(...cs.map(q => q[1])), Math.max(...cs.map(q => q[0])), Math.max(...cs.map(q => q[1]))];
}
function textBox(s) { return textRotBox(s, textBox0(s)); }
function textBox0(s) {
  const tp = textPaths(s);
  if (tp && tp.paths.length) {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    tp.paths.forEach(p => p.forEach(([x, y]) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }));
    const b = [s.x + x0, s.y + y0, s.x + x1, s.y + y1];
    return s.mirror ? [2 * s.mirror_axis - b[2], b[1], 2 * s.mirror_axis - b[0], b[3]] : b;
  }
  if (s.arc > 0.5) {
    mctx.font = tfont(s, s.height / 0.716);
    const txt = ttxt(s).replace(/\n/g, ' '), R = s.arc, down = s.arc_dir === 'down';
    const W = [...txt].reduce((a, ch) => a + mctx.measureText(ch).width + (s.letter_spacing || 0), 0), half = Math.min(Math.PI, W / R / 2);
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (let i = 0; i <= 24; i++) for (const r of [R - (down ? s.height : 0), R + (down ? 0 : s.height)]) {
      const th = -half + 2 * half * i / 24, px = s.x + Math.sin(th) * r, py = s.y + (down ? -1 : 1) * Math.cos(th) * r;
      x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py);
    }
    return [x0, y0, x1, y1];
  }
  mctx.font = tfont(s, s.height / 0.716);
  const lines = ttxt(s).split('\n');
  const w = Math.max(...lines.map(l => mctx.measureText(l).width), s.height * 0.5);
  const lh = s.height / 0.716 * 1.2;
  const b = [s.x, s.y - (lines.length - 1) * lh - s.height * 0.25, s.x + w, s.y + s.height * 1.0];
  return s.mirror ? [2 * s.mirror_axis - b[2], b[1], 2 * s.mirror_axis - b[0], b[3]] : b;
}
function bbox(s) {
  if (s.type === 'drill') return [s.x, s.y, s.x, s.y];
  if (s.type === 'text') return textBox(s);
  if (s.type === 'ellipse' && !s.rot) return [s.cx - s.rx, s.cy - s.ry, s.cx + s.rx, s.cy + s.ry];
  const p = polyOf(s).pts;
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  p.forEach(([x, y]) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); });
  return [x0, y0, x1, y1];
}
function distSeg(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
  let t = l2 ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}
function inPoly(p, pts) {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    if ((pts[i][1] > p[1]) !== (pts[j][1] > p[1]) && p[0] < (pts[j][0] - pts[i][0]) * (p[1] - pts[i][1]) / (pts[j][1] - pts[i][1]) + pts[i][0]) c = !c;
  }
  return c;
}
function hit(s, p, tol) {
  if (s.type === 'drill') return Math.hypot(p[0] - s.x, p[1] - s.y) <= tol + 1.5;
  if (s.type === 'text') { const b = textBox(s); return p[0] >= b[0] && p[0] <= b[2] && p[1] >= b[1] && p[1] <= b[3]; }
  const g = polyOf(s), pts = g.pts, n = pts.length;
  for (let i = 0; i < n - (g.closed ? 0 : 1); i++) if (distSeg(p, pts[i], pts[(i + 1) % n]) <= tol) return true;
  return g.closed && inPoly(p, pts);
}
function moveShape(s, dx, dy) {
  if (s.type === 'text' && s.mirror) { s.mirror_axis += dx / 2; s.y += dy; return; }   // gespiegelter Text: Block wandert mit
  if ('x' in s) { s.x += dx; s.y += dy; }
  if ('cx' in s) { s.cx += dx; s.cy += dy; }
  if (s.pts) s.pts = s.pts.map(([x, y]) => [x + dx, y + dy]);
}
const clone = o => JSON.parse(JSON.stringify(o));
// Zugehörige Formen (Bohrungen, Abfräsungen …, die auf eine Form gesetzt wurden) hängen über parent/uid daran
const newUid = () => 'u' + Math.random().toString(36).slice(2, 9);
function kidIdx(uid, acc) { acc = acc || []; if (!uid) return acc; D.shapes.forEach((k, i) => { if (k.parent === uid && !acc.includes(i)) { acc.push(i); kidIdx(k.uid, acc); } }); return acc; }
function hostOfSel() { const s = D.shapes[D.sel]; if (!s) return null; return (s.parent && D.shapes.find(h => h.uid === s.parent)) || s; }
function moveWithKids(s, dx, dy) { moveShape(s, dx, dy); kidIdx(s.uid).forEach(i => { if (D.shapes[i] !== s) moveShape(D.shapes[i], dx, dy); }); }
const r3 = v => Math.round(v * 1000) / 1000;
// Mehrfachauswahl und Gruppen: D.multi = gewählte Formen (Objekte), Gruppe = gleiche Kennung «grp»
const newGrp = () => 'g' + Math.random().toString(36).slice(2, 9);
function selList() {
  const m = (D.multi || []).filter(o => D.shapes.includes(o)), cur = D.shapes[D.sel];
  if (m.length > 1 && cur && m.includes(cur)) return m;
  return cur ? [cur] : [];
}
function setSel(list) {
  list = list.filter((o, i) => o && D.shapes.includes(o) && list.indexOf(o) === i);
  D.multi = list.length > 1 ? list : [];
  D.sel = list.length ? D.shapes.indexOf(list[list.length - 1]) : -1;
}
const grpMembers = s => (s.grp ? D.shapes.filter(o => o.grp === s.grp && !o.hidden && !o.locked) : [s]);
function listBox(list) {
  const b = [1e9, 1e9, -1e9, -1e9];
  list.forEach(o => { const q = bbox(o); b[0] = Math.min(b[0], q[0]); b[1] = Math.min(b[1], q[1]); b[2] = Math.max(b[2], q[2]); b[3] = Math.max(b[3], q[3]); });
  return b;
}
function withKids(list) {   // gewählte Formen samt ihren Löchern/Abfräsungen (ohne Doppelte)
  const out = [...list];
  list.forEach(o => kidIdx(o.uid).forEach(i => { if (!out.includes(D.shapes[i])) out.push(D.shapes[i]); }));
  return out;
}

// ------------------------------------------------------------------ Ansicht
const FLX = () => (((C.getCfg() || {}).machine || {}).flip_x ? -1 : 1);
const FLY = () => (((C.getCfg() || {}).machine || {}).flip_y ? -1 : 1);
const X = x => D.view.ox + FLX() * x * D.view.s;
const Y = y => D.view.oy - FLY() * y * D.view.s;
const wx = px => FLX() * (px - D.view.ox) / D.view.s;
const wy = py => FLY() * (D.view.oy - py) / D.view.s;
// Rechteck in Weltkoordinaten -> Pixelrechteck (auch bei gespiegelter Ansicht)
const RC = (x, y, w, h) => { const a = X(x), b = X(x + w), c = Y(y), d = Y(y + h); return [Math.min(a, b), Math.min(c, d), Math.abs(b - a), Math.abs(d - c)]; };
function mach() { const m = (C.getCfg().machine) || {}; return { x: m.x || 300, y: m.y || 180, z: m.z || 45 }; }
function fit() {
  const m = mach();
  const s = Math.min((W - 40) / m.x, (H - 40) / m.y);
  D.view.s = Math.max(0.2, s);
  D.view.ox = (W - FLX() * m.x * D.view.s) / 2; D.view.oy = (H + FLY() * m.y * D.view.s) / 2;
  redraw();
}
function zoomAt(px, py, f) {
  const v = D.view, ns = Math.max(0.2, Math.min(400, v.s * f)), k = ns / v.s;
  v.ox = px - (px - v.ox) * k; v.oy = py - (py - v.oy) * k; v.s = ns;
  redraw();
}
function resize() {
  const r = cv.getBoundingClientRect();
  if (!r.width) return;
  dpr = window.devicePixelRatio || 1; W = r.width; H = r.height;
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  if (!inited) { inited = true; fit(); } else redraw();
  updateTableInfo();
}
new ResizeObserver(resize).observe(cv);

// ------------------------------------------------------------------ Zeichnen
function gridStep() {
  const steps = [0.1, 0.5, 1, 5, 10, 50, 100, 500];
  return steps.find(s => s * D.view.s >= 14) || 500;
}
function drawShape(s, sel, temp) {
  const col = OPCOL[s.type === 'drill' ? 'drill' : (s.type === 'solid' ? 'solid' : (s.op || 'on'))];
  ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = sel ? 2.6 : 1.6; ctx.setLineDash(temp || s.op === 'none' ? [5, 4] : []);
  if (s.type === 'drill') {
    const x = X(s.x), y = Y(s.y), r = Math.max(4, (C.getSettings().tool_dia || 1) / 2 * D.view.s);
    ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.moveTo(x - r - 3, y); ctx.lineTo(x + r + 3, y); ctx.moveTo(x, y - r - 3); ctx.lineTo(x, y + r + 3); ctx.stroke();
  } else if (s.type === 'text') {
    const tp = textPaths(s);
    ctx.save(); const xf = tXf(s);
    if (tp && tp.paths.length) {
      ctx.beginPath();
      tp.paths.forEach((pts, i) => { pts.forEach(([x, y], k) => { const w = xf(x, y); k ? ctx.lineTo(X(w[0]), Y(w[1])) : ctx.moveTo(X(w[0]), Y(w[1])); }); if (tp.closed[i]) ctx.closePath(); });
      if (s.op === 'pocket') { ctx.save(); ctx.globalAlpha = 0.55; ctx.fill('evenodd'); ctx.restore(); }
      ctx.stroke();
    }
    if (s.arc > 0.5) { ctx.beginPath(); ctx.setLineDash([2, 4]); ctx.arc(X(s.mirror ? 2 * s.mirror_axis - s.x : s.x), Y(s.y), s.arc * D.view.s, 0, 7); ctx.globalAlpha = 0.35; ctx.stroke(); ctx.globalAlpha = 1; }
    ctx.restore();
  } else {
    const g = polyOf(s);
    ctx.beginPath();
    g.pts.forEach(([x, y], i) => i ? ctx.lineTo(X(x), Y(y)) : ctx.moveTo(X(x), Y(y)));
    if (g.closed) ctx.closePath();
    if (g.closed && (s.op === 'pocket' || s.op === 'helix' || s.op === 'thread' || s.type === 'solid')) {
      // Taschen: dezente Schraffur statt deckender Fläche (mehrere Formen übereinander färben den Tisch nicht mehr zu)
      ctx.save(); ctx.clip(); ctx.globalAlpha = 0.08; ctx.fill(); ctx.globalAlpha = 0.55; ctx.lineWidth = 1; ctx.beginPath();
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; g.pts.forEach(([x, y]) => { const px = X(x), py = Y(y); x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py); });
      for (let k = x0 - (y1 - y0); k < x1; k += 7) { ctx.moveTo(k, y1); ctx.lineTo(k + (y1 - y0), y0); }
      ctx.stroke(); ctx.restore();
      ctx.beginPath(); g.pts.forEach(([x, y], i) => i ? ctx.lineTo(X(x), Y(y)) : ctx.moveTo(X(x), Y(y))); ctx.closePath();   // Umriss für die Kontur unten neu aufbauen
    }
    ctx.stroke();
    if (s.op === 'clear' && g.closed) {   // Rand der freigeräumten Umgebung
      const b = bbox(s), mg = s.margin == null ? 5 : s.margin;
      ctx.save(); ctx.setLineDash([6, 4]); ctx.globalAlpha = 0.8; ctx.strokeRect(X(b[0] - mg), Y(b[3] + mg), (b[2] - b[0] + 2 * mg) * D.view.s, (b[3] - b[1] + 2 * mg) * D.view.s); ctx.restore();
    }
    if (s.type === 'solid') solidMark(s);
    else if (s.fase > 0) { ctx.save(); ctx.setLineDash([2, 3]); ctx.globalAlpha = 0.6; ctx.lineWidth = 1; ctx.stroke(); ctx.restore(); }
  }
  ctx.setLineDash([]);
}
function solidMark(s) {
  // Hilfslinien in der 2D-Vorschau: Mitte bzw. Gefälle-Richtung
  const cx = s.x + s.w / 2, cy = s.y + s.h / 2, a = (s.rot || 0) * Math.PI / 180;
  const P = (u, v) => [X(cx + u * Math.cos(a) - v * Math.sin(a)), Y(cy + u * Math.sin(a) + v * Math.cos(a))];
  ctx.save(); ctx.setLineDash([]); ctx.lineWidth = 1.2; ctx.globalAlpha = 0.85;
  ctx.beginPath();
  const k = s.kind;
  if (k === 'ramp' || k === 'wedge') {
    const d = s.dir || 'x+', vx = d[0] === 'x' ? (d[1] === '-' ? -1 : 1) : 0, vy = d[0] === 'y' ? (d[1] === '-' ? -1 : 1) : 0;
    const L = (vx ? s.w : s.h) * 0.3; let p = P(-vx * L, -vy * L), q = P(vx * L, vy * L);
    ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]);
    const t = Math.atan2(q[1] - p[1], q[0] - p[0]); ctx.lineTo(q[0] - 7 * Math.cos(t - .4), q[1] - 7 * Math.sin(t - .4)); ctx.moveTo(q[0], q[1]); ctx.lineTo(q[0] - 7 * Math.cos(t + .4), q[1] - 7 * Math.sin(t + .4));
  } else if (k === 'groove_round' || k === 'groove_v' || k === 'roof') {
    const alongX = (s.dir || 'x')[0] === 'x', L = (alongX ? s.w : s.h) / 2;
    const p = alongX ? P(-L, 0) : P(0, -L), q = alongX ? P(L, 0) : P(0, L); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]);
  } else {
    const c = P(0, 0), r = Math.max(2, Math.min(s.w, s.h) * D.view.s * 0.18);
    ctx.arc(c[0], c[1], r, 0, 7); ctx.moveTo(c[0] - r - 3, c[1]); ctx.lineTo(c[0] + r + 3, c[1]); ctx.moveTo(c[0], c[1] - r - 3); ctx.lineTo(c[0], c[1] + r + 3);
  }
  ctx.stroke(); ctx.restore();
}
function handlesOf(s) {
  if ((s.type === 'rect' || s.type === 'ellipse' || s.type === 'solid') && !(s.rot)) {
    const b = bbox(s), mx = (b[0] + b[2]) / 2, my = (b[1] + b[3]) / 2;
    return [['nw', b[0], b[3]], ['n', mx, b[3]], ['ne', b[2], b[3]], ['e', b[2], my], ['se', b[2], b[1]], ['s', mx, b[1]], ['sw', b[0], b[1]], ['w', b[0], my]]
      .map(([id, x, y]) => ({ id, x, y }));
  }
  if (s.type === 'text' && !s.mirror && !s.arc && !s.rot) { const b = textBox(s); return [{ id: 'tsz', x: b[2], y: b[3] }, { id: 'tsz', x: b[2], y: b[1] }]; }
  if (s.pts) return s.pts.map((p, i) => ({ id: 'v' + i, x: p[0], y: p[1] }));
  return [];
}
function redraw() {
  if (!inited) return;
  if (V3.on) { draw3d(); return; }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = '#0d1014'; ctx.fillRect(0, 0, W, H);
  const m = mach();
  // Arbeitsbereich
  ctx.fillStyle = '#2b323a'; ctx.fillRect(...RC(0, 0, m.x, m.y));   // Nutgrund
  { const n = 5, pitch = m.y / n, gap = Math.min(6, pitch * 0.18);   // Aluminium-Profilplatte: 5 Leisten mit T-Nuten
    for (let i = 0; i < n; i++) {
      const y0 = i * pitch + (i ? gap / 2 : 0), y1 = (i + 1) * pitch - (i < n - 1 ? gap / 2 : 0), q = RC(0, y0, m.x, y1 - y0);
      const gr = ctx.createLinearGradient(0, q[1], 0, q[1] + q[3]); gr.addColorStop(0, '#d2d8de'); gr.addColorStop(0.5, '#c2c9d0'); gr.addColorStop(1, '#b0b8c0');
      ctx.fillStyle = gr; ctx.fillRect(...q);
      ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillRect(q[0], q[1], q[2], 1);
    } }
  // Raster
  const gs = gridStep();
  ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(25,50,90,0.30)'; ctx.beginPath();
  for (let x = Math.ceil(Math.min(wx(0), wx(W)) / gs) * gs; x <= Math.max(wx(0), wx(W)); x += gs) { ctx.moveTo(Math.round(X(x)) + 0.5, 0); ctx.lineTo(Math.round(X(x)) + 0.5, H); }
  for (let y = Math.ceil(Math.min(wy(0), wy(H)) / gs) * gs; y <= Math.max(wy(0), wy(H)); y += gs) { ctx.moveTo(0, Math.round(Y(y)) + 0.5); ctx.lineTo(W, Math.round(Y(y)) + 0.5); }
  ctx.stroke();
  ctx.strokeStyle = '#3b4756'; ctx.strokeRect(...RC(0, 0, m.x, m.y));
  ctx.strokeStyle = '#3b9eff'; ctx.beginPath(); ctx.moveTo(X(0), Y(0)); ctx.lineTo(X(0) + FLX() * 26, Y(0)); ctx.moveTo(X(0), Y(0)); ctx.lineTo(X(0), Y(0) - FLY() * 26); ctx.stroke();
  ctx.fillStyle = '#3b9eff'; ctx.font = '11px sans-serif'; ctx.fillText('X', X(0) + FLX() * 28 - 3, Y(0) + 4); ctx.fillText('Y', X(0) - 4, Y(0) - FLY() * 30);
  // Lineal-Beschriftung
  ctx.fillStyle = '#5c6a79'; ctx.font = '10px sans-serif';
  const lab = gs * D.view.s >= 40 ? gs : gs * 5;
  for (let x = Math.ceil(0 / lab) * lab; x <= m.x; x += lab) ctx.fillText(String(r3(x)), X(x) + 2, Y(0) + 11 * FLY() + (FLY() < 0 ? -2 : 0));
  for (let y = lab; y <= m.y; y += lab) ctx.fillText(String(r3(y)), X(0) - 24 * FLX() - (FLX() < 0 ? 12 : 0), Y(y) + 3);
  ctx.fillStyle = '#7c8a99'; ctx.font = '11px sans-serif'; ctx.textAlign = 'right';
  ctx.fillText('Frästisch ' + r3(m.x) + ' × ' + r3(m.y) + ' mm', X(m.x) - 4, Y(m.y) + 13); ctx.textAlign = 'left';
  drawFixtures();
  drawMat();
  drawZone();
  // Formen
  ctx.shadowColor = 'rgba(0,0,0,0.75)'; ctx.shadowBlur = 3;   // dunkler Rand, damit Formen auf dem hellen Tisch lesbar bleiben
  const SS = new Set(selList()); D.shapes.forEach(s => { if (!s.hidden) drawShape(s, SS.has(s), false); });
  ctx.shadowBlur = 0; ctx.shadowColor = 'transparent';
  outOfTable().forEach(i => { const b = bbox(D.shapes[i]); ctx.strokeStyle = '#ff4d5a'; ctx.lineWidth = 1.5; ctx.setLineDash([4, 3]); { const q = RC(b[0], b[1], b[2] - b[0], b[3] - b[1]); ctx.strokeRect(q[0] - 3, q[1] - 3, q[2] + 6, q[3] + 6); } ctx.setLineDash([]); });
  if (D.temp) drawShape(D.temp, false, true);
  if (D.poly) {
    const col = OPCOL.on; ctx.strokeStyle = col; ctx.lineWidth = 1.6; ctx.setLineDash([5, 4]); ctx.beginPath();
    D.poly.pts.forEach(([x, y], i) => i ? ctx.lineTo(X(x), Y(y)) : ctx.moveTo(X(x), Y(y)));
    if (D.hover) ctx.lineTo(X(D.hover[0]), Y(D.hover[1]));
    ctx.stroke(); ctx.setLineDash([]);
    D.poly.pts.forEach(([x, y]) => { ctx.fillStyle = col; ctx.fillRect(X(x) - 3, Y(y) - 3, 6, 6); });
  }
  // Werkzeugweg
  if (D.path && D.showPath) drawPath();
  drawMachine();
  // Auswahl
  const SL = selList(), s = SL.length === 1 ? SL[0] : null;
  if (SL.length > 1) {
    const b = listBox(SL), q = RC(b[0], b[1], b[2] - b[0], b[3] - b[1]);
    ctx.save(); ctx.strokeStyle = '#3b9eff'; ctx.lineWidth = 1.2; ctx.setLineDash([6, 4]); ctx.strokeRect(q[0] - 4, q[1] - 4, q[2] + 8, q[3] + 8); ctx.setLineDash([]);
    [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]].forEach(([hx, hy]) => { const hq = D.touch ? 9 : 5; ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.rect(X(hx) - hq, Y(hy) - hq, 2 * hq, 2 * hq); ctx.fill(); ctx.stroke(); });
    ctx.fillStyle = '#3b9eff'; ctx.font = '11px sans-serif'; ctx.fillText(SL.length + ' Formen' + (SL.every(o => o.grp && o.grp === SL[0].grp) ? ' (Gruppe)' : ''), q[0] - 4, q[1] - 8); ctx.restore();
  }
  if (D.drag && D.drag.mode === 'marquee') {
    const a = D.drag.a, c = D.drag.b, q = RC(Math.min(a[0], c[0]), Math.min(a[1], c[1]), Math.abs(c[0] - a[0]), Math.abs(c[1] - a[1]));
    ctx.save(); ctx.fillStyle = 'rgba(59,158,255,0.12)'; ctx.strokeStyle = '#3b9eff'; ctx.lineWidth = 1; ctx.setLineDash([4, 3]); ctx.fillRect(...q); ctx.strokeRect(...q); ctx.restore();
  }
  if (s) {
    handlesOf(s).forEach(h => { ctx.fillStyle = '#fff'; ctx.strokeStyle = '#3b9eff'; ctx.lineWidth = 1.5; ctx.beginPath(); { const q = D.touch ? 9 : 5; ctx.rect(X(h.x) - q, Y(h.y) - q, 2 * q, 2 * q); } ctx.fill(); ctx.stroke(); });
    if (s.type === 'text') { const b = textBox(s); ctx.strokeStyle = '#3b9eff55'; ctx.strokeRect(...RC(b[0], b[1], b[2] - b[0], b[3] - b[1])); }
  }
  // Bemassung der gewählten Form und Messstrecke
  const dimLine = (x1, y1, x2, y2, txt, off, vert) => {
    ctx.save(); ctx.strokeStyle = '#ffd166'; ctx.fillStyle = '#ffd166'; ctx.lineWidth = 1; ctx.font = '11px sans-serif'; ctx.setLineDash([]);
    const ox = vert ? off : 0, oy = vert ? 0 : off;
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x1 + ox, y1 + oy); ctx.moveTo(x2, y2); ctx.lineTo(x2 + ox, y2 + oy);
    ctx.moveTo(x1 + ox, y1 + oy); ctx.lineTo(x2 + ox, y2 + oy); ctx.stroke();
    [[x1 + ox, y1 + oy], [x2 + ox, y2 + oy]].forEach(([px, py]) => { ctx.beginPath(); ctx.moveTo(px - (vert ? 0 : 0), py - (vert ? 4 : 4)); ctx.lineTo(px + (vert ? 0 : 0), py + 4); ctx.moveTo(px - 4, py); ctx.lineTo(px + 4, py); ctx.stroke(); });
    ctx.textAlign = 'center'; const mx = (x1 + x2) / 2 + ox + (vert ? 14 : 0), my = (y1 + y2) / 2 + oy + (vert ? 4 : -4);
    ctx.fillStyle = '#0d1014'; const w = ctx.measureText(txt).width + 6; ctx.fillRect(mx - w / 2, my - 11, w, 14); ctx.fillStyle = '#ffd166'; ctx.fillText(txt, mx, my); ctx.restore();
  };
  if (D.dims && s && s.type !== 'drill') {
    const b = bbox(s), w = b[2] - b[0], hh = b[3] - b[1];
    if (w > 1e-6) dimLine(X(b[0]), Y(b[1]), X(b[2]), Y(b[1]), (s.type === 'ellipse' && Math.abs(w - hh) < 0.01 ? 'Ø ' : '') + r3(w) + ' mm', 20, false);
    if (hh > 1e-6 && !(s.type === 'ellipse' && Math.abs(w - hh) < 0.01)) dimLine(X(b[2]), Y(b[1]), X(b[2]), Y(b[3]), r3(hh) + ' mm', 22, true);
    ctx.save(); ctx.fillStyle = '#ffd166'; ctx.font = '10px sans-serif'; ctx.fillText('X ' + r3(b[0]) + '  Y ' + r3(b[1]), X(b[0]), Y(b[3]) - 6); ctx.restore();
  }
  if (D.tool === 'measure' && D.meas) {
    const a = D.meas.a, bb = D.meas.b || D.hover;
    if (bb) {
      const dx = bb[0] - a[0], dy = bb[1] - a[1], dist = Math.hypot(dx, dy), ang = Math.atan2(dy, dx) * 180 / Math.PI;
      ctx.save(); ctx.strokeStyle = '#ffd166'; ctx.fillStyle = '#ffd166'; ctx.lineWidth = 1.5; ctx.setLineDash([6, 4]);
      ctx.beginPath(); ctx.moveTo(X(a[0]), Y(a[1])); ctx.lineTo(X(bb[0]), Y(bb[1])); ctx.stroke(); ctx.setLineDash([]);
      [a, bb].forEach(q => { ctx.beginPath(); ctx.arc(X(q[0]), Y(q[1]), 4, 0, 7); ctx.fill(); });
      if (Math.abs(dx) > 0.005 && Math.abs(dy) > 0.005) {   // Katheten ΔX / ΔY
        ctx.save(); ctx.globalAlpha = 0.55; ctx.setLineDash([2, 4]); ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(X(a[0]), Y(a[1])); ctx.lineTo(X(bb[0]), Y(a[1])); ctx.lineTo(X(bb[0]), Y(bb[1])); ctx.stroke();
        ctx.setLineDash([]); ctx.globalAlpha = 1; ctx.font = '11px sans-serif'; ctx.textAlign = 'center';
        ctx.fillText(r3(Math.abs(dx)), (X(a[0]) + X(bb[0])) / 2, Y(a[1]) + (dy > 0 ? -5 : 13));
        ctx.textAlign = bb[0] > a[0] ? 'left' : 'right'; ctx.fillText(r3(Math.abs(dy)), X(bb[0]) + (bb[0] > a[0] ? 5 : -5), (Y(a[1]) + Y(bb[1])) / 2);
        ctx.restore();
      }
      const txt = r3(dist) + ' mm   ΔX ' + r3(dx) + '   ΔY ' + r3(dy) + '   ' + r3(ang) + '°';
      ctx.font = '12px sans-serif'; const w = ctx.measureText(txt).width + 10, mx = (X(a[0]) + X(bb[0])) / 2, my = (Y(a[1]) + Y(bb[1])) / 2 - 12;
      ctx.fillStyle = '#0d1014'; ctx.fillRect(mx - w / 2, my - 12, w, 17); ctx.fillStyle = '#ffd166'; ctx.textAlign = 'center'; ctx.fillText(txt, mx, my + 1);
      ctx.restore();
      $('#dHint').textContent = 'Messung: ' + txt;
    }
  }
  // Fadenkreuz-Anzeige
  if (D.hover && D.tool !== 'select' && D.tool !== 'hand') {
    ctx.strokeStyle = '#ffffff44'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(X(D.hover[0]) - 8, Y(D.hover[1])); ctx.lineTo(X(D.hover[0]) + 8, Y(D.hover[1]));
    ctx.moveTo(X(D.hover[0]), Y(D.hover[1]) - 8); ctx.lineTo(X(D.hover[0]), Y(D.hover[1]) + 8); ctx.stroke();
    if (D.hoverKind) { const hx = X(D.hover[0]), hy = Y(D.hover[1]); ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 2; ctx.strokeRect(hx - 5, hy - 5, 10, 10); ctx.fillStyle = '#ffd166'; ctx.font = '11px sans-serif'; ctx.fillText(D.hoverKind, hx + 9, hy - 8); }
    $('#dCoord').textContent = 'X ' + r3(D.hover[0]).toFixed(2) + '  Y ' + r3(D.hover[1]).toFixed(2);
  }
}
// ------------------------------------------------------------------ Frästisch-Grösse
// ------------------------------------------------------------------ Spannmittel (Schrauben/Klemmen)
let FX = [], fxPlace = '', FXSEL = -1;
function fxLoad() { FX = JSON.parse(JSON.stringify((C.getCfg() || {}).fixtures || [])); fxRender(); }
function toolR() { return Math.max(0.2, (getSettings().tool_dia || 1) / 2); }
function drawFixtures() {
  const tr = getSettings().tool === 'laser' ? 0 : toolR();
  FX.forEach(f => {
    ctx.save(); ctx.fillStyle = '#ff4d5a40'; ctx.strokeStyle = '#ff4d5a'; ctx.lineWidth = 1.5;
    let lx, ly;
    if (f.type === 'rect') {
      ctx.fillRect(...RC(f.x, f.y, f.w, f.h)); ctx.strokeRect(...RC(f.x, f.y, f.w, f.h));
      ctx.setLineDash([4, 3]); ctx.strokeRect(...RC(f.x - tr, f.y - tr, f.w + 2 * tr, f.h + 2 * tr)); lx = X(f.x); ly = Y(f.y + f.h) - 3;
    } else {
      ctx.beginPath(); ctx.arc(X(f.x), Y(f.y), f.r * D.view.s, 0, 7); ctx.fill(); ctx.stroke();
      ctx.setLineDash([4, 3]); ctx.beginPath(); ctx.arc(X(f.x), Y(f.y), (f.r + tr) * D.view.s, 0, 7); ctx.stroke(); lx = X(f.x) + f.r * D.view.s + 3; ly = Y(f.y) - 3;
      ctx.setLineDash([]); ctx.beginPath(); ctx.moveTo(X(f.x) - 4, Y(f.y)); ctx.lineTo(X(f.x) + 4, Y(f.y)); ctx.moveTo(X(f.x), Y(f.y) - 4); ctx.lineTo(X(f.x), Y(f.y) + 4); ctx.stroke();
    }
    ctx.setLineDash([]); ctx.fillStyle = '#ff9aa2'; ctx.font = '10px sans-serif'; ctx.fillText((f.name || 'Spannmittel') + ' ↑' + f.z, lx, ly);
    if (FX.indexOf(f) === FXSEL) {
      ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 2; ctx.setLineDash([]);
      if (f.type === 'rect') ctx.strokeRect(...RC(f.x, f.y, f.w, f.h)); else { ctx.beginPath(); ctx.arc(X(f.x), Y(f.y), f.r * D.view.s, 0, 7); ctx.stroke(); }
      ctx.fillStyle = '#ffd166'; fxHandles(f).forEach(([, hx, hy]) => ctx.fillRect(X(hx) - 4, Y(hy) - 4, 8, 8));
    }
    ctx.restore();
  });
  (D.coll || []).forEach(([x, y]) => { ctx.strokeStyle = '#ff2030'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(X(x) - 6, Y(y) - 6); ctx.lineTo(X(x) + 6, Y(y) + 6); ctx.moveTo(X(x) + 6, Y(y) - 6); ctx.lineTo(X(x) - 6, Y(y) + 6); ctx.stroke(); });
}
function fxRender() {
  const ul = $('#fxList'); ul.innerHTML = '';
  FX.forEach((f, i) => {
    const li = document.createElement('li'); li.className = 'fxc' + (i === FXSEL ? ' sel' : '');
    const num = (k, lab, hint, val) => '<label class="fxf"><span>' + lab + '</span><span class="fxi"><input data-k="' + k + '" type="number" step="any" value="' + (val != null ? val : (f[k] != null ? f[k] : '')) + '"><em>mm</em></span>' + (hint ? '<small>' + hint + '</small>' : '') + '</label>';
    const rect = f.type === 'rect', z = +f.z || 0, d = +f.d > 0 ? Math.min(+f.d, Math.max(z, 0.1)) : z;
    const sc = 40 / Math.max(z, 1), svg = '<svg class="fxs" viewBox="0 0 125 64" aria-hidden="true"><line x1="6" y1="52" x2="104" y2="52" stroke="#8aa" stroke-width="1.5"/><text x="8" y="61" font-size="8" fill="#8aa" text-anchor="start">Z0 = Werkstück</text><rect x="30" y="' + (52 - z * sc) + '" width="50" height="' + Math.max(2, d * sc) + '" fill="#e05560" stroke="#ffd166"/><line x1="90" y1="52" x2="90" y2="' + (52 - z * sc) + '" stroke="#ffd166" stroke-width="1"/><text x="93" y="' + (52 - z * sc / 2 + 3) + '" font-size="9" fill="#ffd166">Höhe</text></svg>';
    li.innerHTML = '<div class="fxh"><b>' + (rect ? '▭ Klemme' : '◯ Schraube') + '</b><input data-k="name" type="text" value="' + String(f.name || '').replace(/"/g, '&quot;') + '" placeholder="Name"><button class="b-danger" type="button">Löschen</button></div>' +
      '<div class="fxg"><div class="fxgrp"><h5>Position <small>(von der Tischecke)</small></h5>' + num('x', 'X', 'von links') + num('y', 'Y', 'von vorne') + '</div>' +
      '<div class="fxgrp"><h5>Grösse</h5>' + (rect ? num('w', 'Länge', 'links–rechts (X)') + num('h', 'Breite', 'vorne–hinten (Y)') : num('r', 'Durchmesser', 'rund', r3((+f.r || 0) * 2))) + '</div>' +
      '<div class="fxgrp"><h5>Höhe</h5>' + num('z', 'Höhe', 'Oberkante über Z0') + num('d', 'Dicke', '0 = bis zum Tisch') + svg + '</div></div>';
    li.onclick = ev => { if (FXSEL !== i && !ev.target.closest('button')) { FXSEL = i; D.sel = -1; fxRender(); redraw(); } };
    li.querySelectorAll('input').forEach(inp => inp.onchange = () => {
      const k = inp.dataset.k; if (k === 'name') f.name = inp.value;
      else { const v = parseFloat(inp.value) || 0; f[k] = k === 'r' ? Math.max(0.25, v / 2) : (k === 'w' || k === 'h' ? Math.max(1, v) : v); }
      D.coll = null; fxRender(); redraw();
    });
    li.querySelector('button').onclick = () => { FX.splice(i, 1); FXSEL = -1; fxRender(); redraw(); };
    ul.appendChild(li);
  });
  if (!FX.length) ul.innerHTML = '<li class="muted">Keine Spannmittel eingetragen. Oben «Schraube» oder «Klemme» wählen und auf den Tisch tippen.</li>';
}
function fxHandles(f) { return f.type === 'rect' ? [['sw', f.x, f.y], ['se', f.x + f.w, f.y], ['ne', f.x + f.w, f.y + f.h], ['nw', f.x, f.y + f.h]] : [['r', f.x + f.r, f.y]]; }
function fxHit(p, tol) {
  for (let i = FX.length - 1; i >= 0; i--) {
    const f = FX[i];
    if (f.type === 'rect' ? (p[0] >= f.x - tol && p[0] <= f.x + f.w + tol && p[1] >= f.y - tol && p[1] <= f.y + f.h + tol) : Math.hypot(p[0] - f.x, p[1] - f.y) <= f.r + tol) return i;
  }
  return -1;
}
let fxDrag = null;
const fxSnap = v => (D.snap > 0 ? Math.round(v / D.snap) * D.snap : v);
cv.addEventListener('pointerdown', ev => {
  if (fxPlace || pickMode || V3.on || D.tool !== 'select' || ev.button !== 0 || !FX.length) return;
  const r = cv.getBoundingClientRect(), p = [wx(ev.clientX - r.left), wy(ev.clientY - r.top)], tol = 8 / D.view.s;
  let mode = null, idx = -1;
  if (FXSEL >= 0 && FX[FXSEL]) { const h = fxHandles(FX[FXSEL]).find(([, hx, hy]) => Math.hypot(hx - p[0], hy - p[1]) <= tol * 1.3); if (h) { mode = h[0]; idx = FXSEL; } }
  if (!mode) {
    const i = fxHit(p, 0), onShape = D.shapes.some(s => !s.hidden && !s.locked && hit(s, p, tol));
    if (i >= 0 && (!onShape || i === FXSEL)) { mode = 'move'; idx = i; }
  }
  if (!mode) { if (FXSEL >= 0) { FXSEL = -1; redraw(); } return; }
  ev.stopImmediatePropagation(); ev.preventDefault();
  FXSEL = idx; D.sel = -1; renderProps(); updateButtons(); fxRender();
  fxDrag = { idx, mode, p0: p, o: clone(FX[idx]), moved: false };
  try { cv.setPointerCapture(ev.pointerId); } catch (e) { }
  redraw();
}, true);
cv.addEventListener('pointermove', ev => {
  if (!fxDrag) return; ev.stopImmediatePropagation();
  const r = cv.getBoundingClientRect(), p = [wx(ev.clientX - r.left), wy(ev.clientY - r.top)], f = FX[fxDrag.idx], o = fxDrag.o, m = fxDrag.mode;
  fxDrag.moved = true;
  if (m === 'move') { f.x = r3(fxSnap(o.x + p[0] - fxDrag.p0[0])); f.y = r3(fxSnap(o.y + p[1] - fxDrag.p0[1])); }
  else if (m === 'r') f.r = Math.max(0.5, r3(fxSnap(Math.hypot(p[0] - o.x, p[1] - o.y))));
  else {
    const ax = m.includes('w') ? o.x + o.w : o.x, ay = m.includes('s') ? o.y + o.h : o.y, bx = fxSnap(p[0]), by = fxSnap(p[1]);
    f.x = r3(Math.min(ax, bx)); f.y = r3(Math.min(ay, by)); f.w = Math.max(1, r3(Math.abs(bx - ax))); f.h = Math.max(1, r3(Math.abs(by - ay)));
  }
  D.coll = null; redraw();
}, true);
const fxEnd = ev => { if (!fxDrag) return; const d = fxDrag; fxDrag = null; if (d.moved) { fxRender(); C.toast('Spannmittel geändert. Zum Behalten unten «Speichern» tippen.'); } redraw(); };
cv.addEventListener('pointerup', fxEnd, true); cv.addEventListener('pointercancel', fxEnd, true);
document.addEventListener('keydown', ev => {
  if (FXSEL < 0 || !FX[FXSEL] || !$('#tab-draw').classList.contains('active') || /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return;
  if (ev.key === 'Delete' || ev.key === 'Backspace') { ev.preventDefault(); FX.splice(FXSEL, 1); FXSEL = -1; fxRender(); redraw(); }
});
C.fxLoad = fxLoad;
function fxAdd(type) { fxPlace = type; $('#dHint').textContent = 'Tippe auf den Tisch, wo das Spannmittel liegt.'; C.toast('Auf den Tisch tippen'); }
$('#fxAddC').onclick = () => fxAdd('circle'); $('#fxAddR').onclick = () => fxAdd('rect');
$('#fxSave').onclick = async () => {
  try { const r = await C.api('POST', 'fixtures', { fixtures: FX }); C.getCfg().fixtures = r.fixtures; FX = r.fixtures; fxRender(); redraw(); C.toast('Spannmittel gespeichert (' + FX.length + ')'); }
  catch (e) { C.toast(e.message, true); }
};
cv.addEventListener('pointerdown', ev => {
  if (!fxPlace) return; ev.stopImmediatePropagation(); ev.preventDefault();
  const r = cv.getBoundingClientRect(), x = r3(wx(ev.clientX - r.left)), y = r3(wy(ev.clientY - r.top));
  FX.push(fxPlace === 'rect' ? { id: 'f' + Date.now(), name: 'Klemme', type: 'rect', x: r3(x - 10), y: r3(y - 5), w: 20, h: 10, z: 10, d: 3 } : { id: 'f' + Date.now(), name: 'Schraube', type: 'circle', x, y, r: 5, z: 10 , d: 8 });
  fxPlace = ''; $('#dHint').textContent = 'Zahlen unter «Spannmittel» anpassen, dann «Speichern».'; fxRender(); redraw();
}, true);

// ------------------------------------------------------------------ Fräser-Position, Punkt wählen, nullen
let pickMode = false;
function machPos() {
  const st = C.getStatus ? C.getStatus() : null, cn = C.getConn ? C.getConn() : null;
  if (!st || !st.wpos || !cn || !cn.connected) return null;
  return st.wpos;
}
function drawRoute(w) {   // Fräsbahn in Rot, mit Anfahrt vom grünen Kreuz zum ersten Schnitt
  const s = D.path.segs, n = Math.floor(s.length / 7); let first = -1;
  for (let i = 0; i < n; i++) if (s[i * 7 + 6] !== 0) { first = i * 7; break; }
  if (first < 0) return;
  ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath();
  for (let i = 0; i < n; i++) { const o = i * 7; if (s[o + 6] === 0) continue; ctx.moveTo(X(s[o]), Y(s[o + 1])); ctx.lineTo(X(s[o + 2]), Y(s[o + 3])); }
  ctx.strokeStyle = '#ff3b3b'; ctx.lineWidth = Math.max(1.6, Math.min(3, (C.getSettings().tool_dia || 1) * D.view.s)); ctx.stroke();
  const ax = X(w[0]), ay = Y(w[1]), bx = X(s[first]), by = Y(s[first + 1]);
  if (Math.hypot(bx - ax, by - ay) > 3) {   // Anfahrt
    ctx.setLineDash([7, 5]); ctx.lineWidth = 2; ctx.strokeStyle = '#ff7a3b'; ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke(); ctx.setLineDash([]);
    const a = Math.atan2(by - ay, bx - ax); ctx.fillStyle = '#ff7a3b'; ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx - 10 * Math.cos(a - 0.4), by - 10 * Math.sin(a - 0.4)); ctx.lineTo(bx - 10 * Math.cos(a + 0.4), by - 10 * Math.sin(a + 0.4)); ctx.closePath(); ctx.fill();
    ctx.font = '11px sans-serif'; ctx.fillText('Anfahrt', (ax + bx) / 2 + 6, (ay + by) / 2 - 6);
  }
  ctx.fillStyle = '#ff3b3b'; ctx.beginPath(); ctx.arc(bx, by, 4, 0, 7); ctx.fill(); ctx.font = '11px sans-serif'; ctx.fillText('Start Fräsbahn', bx + 7, by - 7);
  ctx.restore();
}
function drawMachine() {
  const w = machPos();
  if (w && D.path && D.showPath && D.showRoute) drawRoute(w);
  if (D.pick) {
    const x = X(D.pick[0]), y = Y(D.pick[1]);
    ctx.save(); ctx.strokeStyle = '#ffb020'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, 8, 0, 7); ctx.moveTo(x - 13, y); ctx.lineTo(x + 13, y); ctx.moveTo(x, y - 13); ctx.lineTo(x, y + 13); ctx.stroke();
    ctx.fillStyle = '#ffb020'; ctx.font = '11px sans-serif'; ctx.fillText(r3(D.pick[0]) + ' / ' + r3(D.pick[1]), x + 11, y - 9);
    if (w) { ctx.setLineDash([4, 4]); ctx.strokeStyle = '#ffb02080'; ctx.beginPath(); ctx.moveTo(X(w[0]), Y(w[1])); ctx.lineTo(x, y); ctx.stroke(); }
    ctx.restore();
  }
  if (!w) return;
  const x = X(w[0]), y = Y(w[1]), r = Math.max(4, toolR() * D.view.s);
  ctx.save(); ctx.strokeStyle = '#35e08a'; ctx.fillStyle = '#35e08a33'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x - r - 8, y); ctx.lineTo(x + r + 8, y); ctx.moveTo(x, y - r - 8); ctx.lineTo(x, y + r + 8); ctx.stroke();
  ctx.fillStyle = '#35e08a'; ctx.font = '11px sans-serif'; ctx.fillText('Fräser ' + w[0].toFixed(2) + ' / ' + w[1].toFixed(2) + '  Z ' + w[2].toFixed(2), x + r + 6, y + r + 12);
  ctx.restore();
}
function machUi() {
  const w = machPos(), on = !!w;
  $('#dMachPos').textContent = on ? 'Fräser: X ' + w[0].toFixed(3) + '   Y ' + w[1].toFixed(3) + '   Z ' + w[2].toFixed(3) : 'Nicht verbunden';
  $('#dGoPoint').disabled = !(on && D.pick); $('#dZeroHere').disabled = !(on && D.pick);
  $('#dPickInfo').textContent = D.pick ? 'Gewählter Punkt: X ' + r3(D.pick[0]) + '  Y ' + r3(D.pick[1]) : 'Kein Punkt gewählt.';
  $('#dPick').classList.toggle('on', pickMode);
}
$('#dPick').onclick = () => { pickMode = !pickMode; $('#dHint').textContent = pickMode ? 'Tippe auf den Punkt in der Zeichnung (rastet an Ecken und Mittelpunkten ein).' : ''; cv.style.cursor = pickMode ? 'crosshair' : ''; if (pickMode) C.toast('Jetzt in der Zeichnung auf die Stelle tippen, wo der Fräser steht'); machUi(); };
cv.addEventListener('pointerdown', ev => {
  if (!pickMode) return; ev.stopImmediatePropagation(); ev.preventDefault();
  const p = evPt(ev); D.pick = snapPt([wx(p[0]), wy(p[1])], -1).map(r3); pickMode = false; cv.style.cursor = ''; $('#dHint').textContent = ''; machUi(); redraw();
}, true);
$('#dGoPoint').onclick = () => {
  if (!D.pick) return; const sz = getSettings().safe_z || 3;
  if (!confirm('Fräser nach X ' + D.pick[0] + '  Y ' + D.pick[1] + ' fahren?\n\nEr hebt zuerst auf Z ' + sz + ' und fährt dann seitlich. Spindel vorher aus.')) return;
  C.send({ cmd: 'goto', z: sz }); C.send({ cmd: 'goto', x: D.pick[0], y: D.pick[1] }); C.toast('Fräser fährt zum Punkt');
};
$('#dZeroHere').onclick = () => {
  if (!D.pick) return;
  if (!confirm('Die aktuelle Fräser-Stelle als Punkt X ' + D.pick[0] + '  Y ' + D.pick[1] + ' der Zeichnung festlegen?\n\nDanach stimmt die Zeichnung mit dem Werkstück überein und die Fräsbahn wird berechnet.')) return;
  C.send({ cmd: 'zero_to', x: D.pick[0], y: D.pick[1] });
  C.toast('Nullpunkt gesetzt, Bahn wird berechnet'); setTimeout(() => $('#dGo').click(), 900);
};
function dJog(ax, sign) {
  const cont = $('#dJogStep').value === 'cont', st = cont ? (ax === 'Z' ? 20 : 50) : (+$('#dJogStep').value || 1);
  const sl = $(ax === 'Z' ? '#jogZ' : '#jogXY');
  C.send({ cmd: 'jog', axes: { [ax]: sign * st }, feed: (sl && +sl.value) || (ax === 'Z' ? 200 : 800) });
  return cont;
}
$$('.dj').forEach(b => {
  let held = false;
  const stop = () => { b.classList.remove('act'); if (held) { held = false; C.send({ cmd: 'jogcancel' }); } };
  b.addEventListener('pointerdown', ev => { ev.preventDefault(); b.classList.add('act'); if (dJog(b.dataset.a, +b.dataset.s)) { held = true; try { b.setPointerCapture(ev.pointerId); } catch (e) {} } });
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(n => b.addEventListener(n, stop));
  b.addEventListener('contextmenu', ev => ev.preventDefault());
});
let dKeyHeld = false;
const keyJogOn = () => $('#dKeyJog').checked && $('#tab-draw').classList.contains('active') && !(document.activeElement && document.activeElement.matches('textarea, select, input:not([type=checkbox]):not([type=range]):not([type=button])'));
document.addEventListener('keydown', ev => {
  if (!keyJogOn() || ev.repeat) return;
  const m = { ArrowRight: ['X', 1], ArrowLeft: ['X', -1], ArrowUp: ['Y', 1], ArrowDown: ['Y', -1], PageUp: ['Z', 1], PageDown: ['Z', -1] }[ev.key];
  if (!m) return; ev.preventDefault(); ev.stopImmediatePropagation(); if (dJog(m[0], m[1])) dKeyHeld = true;
}, true);
document.addEventListener('keyup', () => { if (dKeyHeld) { dKeyHeld = false; C.send({ cmd: 'jogcancel' }); } });
const _prevMsg = C.onMsg;
let _lastMach = 0;
C.onMsg = m => {
  if (_prevMsg) _prevMsg(m);
  if (m.type !== 'status' && m.type !== 'conn' && m.type !== 'hello') return;
  const t = Date.now(); if (t - _lastMach < 120) return; _lastMach = t;
  if (document.querySelector('#tab-draw').classList.contains('active')) { machUi(); redraw(); }
};

function outOfTable() {
  const m = mach(), e = 0.001, out = [];
  D.shapes.forEach((s, i) => { const b = bbox(s); if (b[0] < -e || b[1] < -e || b[2] > m.x + e || b[3] > m.y + e) out.push(i); });
  return out;
}
function shapesBox() {
  let b = null;
  D.shapes.forEach(s => { const c = bbox(s); b = b ? [Math.min(b[0], c[0]), Math.min(b[1], c[1]), Math.max(b[2], c[2]), Math.max(b[3], c[3])] : c.slice(); });
  return b;
}
function updateTableInfo() {
  const m = mach(), b = shapesBox(), el = $('#dTable'), w = $('#dOut');
  el.textContent = 'Tisch ' + r3(m.x) + '×' + r3(m.y) + ' mm' + (b ? ' · Zeichnung ' + r3(b[2] - b[0]) + '×' + r3(b[3] - b[1]) + ' mm' : '') + ' · ';
  const o = outOfTable();
  w.classList.toggle('hidden', !o.length);
  if (o.length) w.textContent = o.length + ' Objekt(e) liegen ausserhalb des Frästisches (rot gestrichelt). Mit «Auf Tisch zentrieren» verschieben oder anpassen.';
}
// Geometrie für das Kamerabild (Arbeitskoordinaten mm)
C.getDrawGeo = () => ({
  shapes: D.shapes.filter(s => s.op !== 'none' && !s.hidden).map(s => {
    if (s.type === 'drill') return { drill: [s.x, s.y] };
    if (s.type === 'text') { const b = textBox(s); return { pts: [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]], closed: true, op: s.op }; }
    const g = polyOf(s); return { pts: g.pts, closed: g.closed, op: s.op };
  }),
  path: D.path ? D.path.segs : null
});

// ------------------------------------------------------------------ Ebenen-Liste
const LTYPE = { solid: '3D-Form', rect: 'Rechteck', ellipse: 'Kreis/Ellipse', line: 'Linie', polyline: 'Linienzug', polygon: 'Polygon', text: 'Text', drill: 'Bohrung' };
const LI = {
  eye: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
  eyeOff: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3l18 18M10.6 6.2A9.8 9.8 0 0112 6c6 0 10 6 10 6a17 17 0 01-3.2 3.8M6.5 7.5C3.8 9.3 2 12 2 12s4 7 10 7a9.5 9.5 0 004-.9"/></svg>',
  lock: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 018 0v3"/></svg>',
  unlock: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 017.5-2"/></svg>',
};
function layerName(s, i) {
  if (s.name) return s.name;
  const b = bbox(s), w = r3(b[2] - b[0]), h = r3(b[3] - b[1]);
  if (s.type === 'text') return 'Text «' + String(s.text || '').replace(/\n/g, ' ').slice(0, 18) + '»';
  if (s.type === 'drill') return 'Bohrung';
  if (s.type === 'solid') return ((SOLIDS.find(o => o[0] === s.kind) || [0, '3D-Form'])[1]) + ' ' + w + '×' + h;
  if (s.type === 'ellipse') return (Math.abs(w - h) < 0.01 ? 'Kreis Ø' + w : 'Ellipse ' + w + '×' + h);
  return (LTYPE[s.type] || s.type) + ' ' + w + '×' + h;
}
function renderLayers() {
  const ul = $('#dLayers'); if (!ul) return;
  ul.innerHTML = '';
  if (!D.shapes.length) { ul.innerHTML = '<li class="muted">Noch keine Formen</li>'; return; }
  for (let i = D.shapes.length - 1; i >= 0; i--) {
    const s = D.shapes[i], li = document.createElement('li'); li.className = 'lay' + (selList().includes(s) ? ' sel' : '') + (s.hidden ? ' off' : '');
    const col = OPCOL[s.type === 'drill' ? 'drill' : (s.type === 'solid' ? 'solid' : (s.op || 'on'))] || '#888';
    const mk = (cls, html, title, fn, dis) => { const b = document.createElement('button'); b.className = cls; b.innerHTML = html; b.title = title; if (dis) b.disabled = true; b.onclick = ev => { ev.stopPropagation(); fn(); }; return b; };
    const dot = document.createElement('i'); dot.className = 'ldot'; dot.style.background = col; dot.title = 'Bearbeitung: ' + (OPS.find(o => o[0] === (s.op || 'on')) || ['', s.op])[1];
    const nm = document.createElement('span'); nm.className = 'nm'; nm.textContent = (s.grp ? '⛓ ' : '') + layerName(s, i); if (s.grp) nm.title = 'Teil einer Gruppe';
    nm.ondblclick = ev => { ev.stopPropagation(); const v = prompt('Name der Ebene (leer = automatisch)', s.name || ''); if (v !== null) { pushUndo(); if (v.trim()) s.name = v.trim(); else delete s.name; changed(); } };
    li.append(
      mk('lb', s.hidden ? LI.eyeOff : LI.eye, s.hidden ? 'Einblenden' : 'Ausblenden (wird nicht gefräst)', () => { pushUndo(); s.hidden = !s.hidden; if (s.hidden && D.sel === i) D.sel = -1; changed(); }),
      mk('lb', s.locked ? LI.lock : LI.unlock, s.locked ? 'Entsperren' : 'Sperren', () => { pushUndo(); s.locked = !s.locked; changed(); }),
      dot, nm,
      mk('lb', '▲', 'Nach vorne', () => { pushUndo(); [D.shapes[i], D.shapes[i + 1]] = [D.shapes[i + 1], D.shapes[i]]; if (D.sel === i) D.sel = i + 1; else if (D.sel === i + 1) D.sel = i; changed(); }, i === D.shapes.length - 1),
      mk('lb', '▼', 'Nach hinten', () => { pushUndo(); [D.shapes[i], D.shapes[i - 1]] = [D.shapes[i - 1], D.shapes[i]]; if (D.sel === i) D.sel = i - 1; else if (D.sel === i - 1) D.sel = i; changed(); }, i === 0),
      mk('lb', '✕', 'Löschen', () => { pushUndo(); D.shapes.splice(i, 1); D.sel = -1; changed(); }));
    li.onclick = ev => {
      const cur = selList(), mem = grpMembers(s).filter(o => o !== s).concat([s]);
      if (ev.shiftKey || ev.ctrlKey || ev.metaKey || D.multiMode) setSel(cur.includes(s) ? cur.filter(o => !mem.includes(o)) : cur.filter(o => !mem.includes(o)).concat(mem));
      else setSel(mem);
      renderProps(); updateButtons(); redraw(); renderLayers();
    };
    ul.appendChild(li);
  }
}
renderLayers();

// ------------------------------------------------------------------ Vorlagen
function applySettings(st) {
  if (!st) return;
  SETTINGS_KEYS.forEach(k => { const e = $('#ds_' + k); if (e && st[k] != null) e.value = st[k]; });
  if (st.drill) $('#ds_tool').value = 'drill';
  C.store('cnc-draw-settings', getSettings()); toolUi();
}
const TPL = {
  name() { const m = mach(), cx = m.x / 2, cy = m.y / 2; return [
    { type: 'text', x: cx, y: cy - 4, text: 'NAME', height: 10, font: 'DejaVuSans', align: 'center', letter_spacing: 0, op: 'on', depth: 0.3 },
    { type: 'drill', x: cx - 36, y: cy, depth: 3 }, { type: 'drill', x: cx + 36, y: cy, depth: 3 },
    { type: 'rect', x: cx - 40, y: cy - 12.5, w: 80, h: 25, op: 'outside', depth: 3 }]; },
  key() { const m = mach(), cx = m.x / 2, cy = m.y / 2; return [
    { type: 'text', x: cx + 4, y: cy - 3, text: 'NAME', height: 8, font: 'DejaVuSans', align: 'center', letter_spacing: 0, op: 'on', depth: 0.3 },
    { type: 'ellipse', cx: cx - 20, cy: cy, rx: 3, ry: 3, op: 'inside', depth: 3 },
    { type: 'rect', x: cx - 30, y: cy - 10, w: 60, h: 20, op: 'outside', depth: 3 }]; },
  round() { const m = mach(), cx = m.x / 2, cy = m.y / 2; return [
    { type: 'text', x: cx, y: cy, text: 'OBEN STEHT HIER', height: 7, font: 'DejaVuSans', align: 'center', letter_spacing: 0, arc: 34, arc_dir: 'up', op: 'on', depth: 0.3 },
    { type: 'text', x: cx, y: cy, text: 'UNTEN', height: 7, font: 'DejaVuSans', align: 'center', letter_spacing: 0, arc: 34, arc_dir: 'down', op: 'on', depth: 0.3 },
    { type: 'text', x: cx, y: cy - 4, text: 'LOGO', height: 8, font: 'DejaVuSans', align: 'center', letter_spacing: 0, op: 'on', depth: 0.3 },
    { type: 'ellipse', cx: cx, cy: cy, rx: 45, ry: 45, op: 'outside', depth: 3 }]; },
};
$$('#dTplBuilt button').forEach(b => b.onclick = () => {
  pushUndo(); if ($('#dTplClear').checked) D.shapes = [];
  TPL[b.dataset.tpl]().forEach(s => D.shapes.push(s)); D.sel = -1; changed(); fit(); redraw();
  C.toast('Vorlage eingefügt. Texte und Masse in den Eigenschaften anpassen; Tiefe 3 mm bei Ausschnitten = Materialdicke.');
});
async function refreshTemplates() {
  try {
    const { templates } = await C.api('GET', 'templates');
    const ul = $('#dTplList'); ul.innerHTML = '';
    if (!templates.length) { ul.innerHTML = '<li class="muted">Noch keine eigenen Vorlagen</li>'; return; }
    templates.forEach(f => {
      const li = document.createElement('li');
      const nm = Object.assign(document.createElement('span'), { className: 'nm', textContent: f.name });
      const bl = Object.assign(document.createElement('button'), { textContent: 'Laden' });
      bl.onclick = async () => {
        try {
          const d = await C.api('GET', 'templates/' + encodeURIComponent(f.name));
          pushUndo(); const add = d.shapes || [];
          if ($('#dTplClear').checked) D.shapes = []; add.forEach(s => D.shapes.push(s));
          D.sel = -1; if (d.stock) D.stock = d.stock; applySettings(d.settings); changed(); fit(); redraw(); C.toast('Vorlage geladen: ' + f.name);
        } catch (e) { C.toast(e.message, true); }
      };
      const bd = Object.assign(document.createElement('button'), { textContent: '✕', title: 'Löschen' });
      bd.onclick = async () => { if (confirm('Vorlage ' + f.name + ' löschen?')) { await C.api('DELETE', 'templates/' + encodeURIComponent(f.name)); refreshTemplates(); } };
      li.append(nm, bl, bd); ul.appendChild(li);
    });
  } catch (e) { /* ignorieren */ }
}
$('#dTplSave').onclick = async () => {
  const name = ($('#dTplName').value || '').trim();
  if (!name) return C.toast('Bitte einen Namen eingeben', true);
  if (!D.shapes.length) return C.toast('Die Zeichnung ist leer', true);
  try { await C.api('PUT', 'templates/' + encodeURIComponent(name), docJson()); C.toast('Vorlage gespeichert'); $('#dTplName').value = ''; refreshTemplates(); } catch (e) { C.toast(e.message, true); }
};
// ------------------------------------------------------------------ QR-Code
$('#dQrGo').onclick = () => {
  const txt = $('#dQrText').value; if (!txt.trim()) { C.toast('Bitte einen Inhalt eingeben', true); return; }
  let q; try { q = QRGen.encode(txt, $('#dQrEcc').value); } catch (e) { $('#dQrInfo').textContent = e.message; C.toast(e.message, true); return; }
  const N = q.size, size = Math.max(5, +$('#dQrSize').value || 30), mod = size / N, tool = getSettings().tool_dia || 1, want = $('#dQrMode').value === 'dark';
  const m = mach(), ox = m.x / 2 - size / 2, oy = m.y / 2 - size / 2, depth = getSettings().depth || 0.3;
  const mg = want ? 0 : 2, NN = N + 2 * mg;                 // bei «helle Module» wird zusätzlich ein heller Rahmen (Ruhezone) gefräst
  const on = (r, c) => { const rr = r - mg, cc = c - mg; return (rr < 0 || cc < 0 || rr >= N || cc >= N) ? !want : q.modules[rr][cc] === want; };
  // waagerechte Läufe, senkrecht gleiche Läufe zu Rechtecken zusammenfassen
  const open = new Map(), rects = [];
  for (let r = 0; r <= NN; r++) {
    const runs = new Map();
    if (r < NN) for (let c = 0; c < NN;) { if (!on(r, c)) { c++; continue; } let e = c; while (e < NN && on(r, e)) e++; runs.set(c + ':' + e, [c, e]); c = e; }
    open.forEach((o, k) => { if (runs.has(k)) runs.delete(k); else { rects.push(o); open.delete(k); } });
    runs.forEach((v, k) => open.set(k, { c0: v[0], c1: v[1], r0: r, r1: r + 1 }));
    open.forEach(o => { o.r1 = r + 1; });
  }
  pushUndo();
  rects.forEach(o => D.shapes.push({ type: 'rect', x: r3(ox + (o.c0 - mg) * mod), y: r3(oy + (NN - mg - o.r1) * mod), w: r3((o.c1 - o.c0) * mod), h: r3((o.r1 - o.r0) * mod), op: 'pocket', depth, qr: true }));
  D.sel = -1; changed(); renderProps(); fit(); redraw();
  const warn = mod < tool * 1.5 ? ' ACHTUNG: Ein Modul ist ' + mod.toFixed(2) + ' mm, der Fräser ' + tool + ' mm – der Code wird kaum lesbar. Grösser machen oder dünneren Fräser/Gravierstichel nehmen.' : '';
  $('#dQrInfo').textContent = 'QR-Code ' + N + '×' + N + ' Module (Version ' + q.version + '), Modulgrösse ' + mod.toFixed(2) + ' mm, ' + rects.length + ' Taschen eingefügt.' + warn;
  C.toast('QR-Code eingefügt (' + rects.length + ' Taschen)', !!warn);
};
// ------------------------------------------------------------------ Bild / Logo -> Kontur
let imgSrc = null;
$('#dImgFile').onchange = () => {
  const f = $('#dImgFile').files[0]; if (!f) return;
  const u = URL.createObjectURL(f), im = new Image();
  im.onload = () => { imgSrc = im; $('#dImgGo').disabled = false; $('#dImgInfo').textContent = 'Bild geladen (' + im.naturalWidth + ' × ' + im.naturalHeight + ' px). Einstellungen wählen und «Konturen erzeugen».'; URL.revokeObjectURL(u); };
  im.onerror = () => { $('#dImgInfo').textContent = 'Das Bild lässt sich nicht lesen.'; URL.revokeObjectURL(u); };
  im.src = u;
};
function traceBitmap(bw, W, H) {
  // Randkanten (Objekt rechts, Bildkoordinaten y nach unten) -> geschlossene Schleifen
  const out = new Map(), key = (x, y) => y * (W + 1) + x;
  const add = (x0, y0, x1, y1) => { const k = key(x0, y0); (out.get(k) || out.set(k, []).get(k)).push([x1, y1, false]); };
  const at = (x, y) => x >= 0 && y >= 0 && x < W && y < H && bw[y * W + x];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!bw[y * W + x]) continue;
    if (!at(x, y - 1)) add(x, y, x + 1, y);
    if (!at(x + 1, y)) add(x + 1, y, x + 1, y + 1);
    if (!at(x, y + 1)) add(x + 1, y + 1, x, y + 1);
    if (!at(x - 1, y)) add(x, y + 1, x, y);
  }
  const loops = [];
  out.forEach((list, k0) => {
    list.forEach(e0 => {
      if (e0[2]) return;
      const sx = k0 % (W + 1), sy = Math.floor(k0 / (W + 1)), pts = [[sx, sy]]; let e = e0, guard = 0;
      while (e && !e[2] && guard++ < 5e6) {
        e[2] = true; const nx = e[0], ny = e[1];
        if (nx === sx && ny === sy) break;
        pts.push([nx, ny]);
        const nxt = out.get(key(nx, ny)); e = nxt ? nxt.find(q => !q[2]) : null;
      }
      if (pts.length >= 4) loops.push(pts);
    });
  });
  return loops;
}
function smoothLoop(p, it) {
  for (let k = 0; k < it; k++) p = p.map((q, i) => { const a = p[(i + p.length - 1) % p.length], b = p[(i + 1) % p.length]; return [(a[0] + 2 * q[0] + b[0]) / 4, (a[1] + 2 * q[1] + b[1]) / 4]; });
  return p;
}
function dpSimplify(pts, tol) {
  const n = pts.length; if (n < 4) return pts;
  const keep = new Uint8Array(n); keep[0] = keep[n - 1] = 1;
  const st = [[0, n - 1]];
  while (st.length) {
    const [a, b] = st.pop(); let md = 0, mi = -1; const A = pts[a], B = pts[b], dx = B[0] - A[0], dy = B[1] - A[1], L = Math.hypot(dx, dy) || 1e-9;
    for (let i = a + 1; i < b; i++) { const d = Math.abs((pts[i][0] - A[0]) * dy - (pts[i][1] - A[1]) * dx) / L; if (d > md) { md = d; mi = i; } }
    if (md > tol && mi > 0) { keep[mi] = 1; st.push([a, mi], [mi, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}
$('#dImgGo').onclick = () => {
  if (!imgSrc) return;
  const W0 = imgSrc.naturalWidth, H0 = imgSrc.naturalHeight, sc = Math.min(1, 700 / Math.max(W0, H0));
  const W = Math.max(8, Math.round(W0 * sc)), H = Math.max(8, Math.round(H0 * sc));
  const c = document.createElement('canvas'); c.width = W + 2; c.height = H + 2;
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, W + 2, H + 2); g.drawImage(imgSrc, 1, 1, W, H);
  const d = g.getImageData(0, 0, W + 2, H + 2).data, thr = +$('#dImgThr').value || 128, inv = $('#dImgInv').checked, w2 = W + 2, h2 = H + 2;
  const bw = new Uint8Array(w2 * h2);
  for (let i = 0; i < bw.length; i++) { const gray = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2]; bw[i] = (gray < thr) !== inv ? 1 : 0; }
  for (let x = 0; x < w2; x++) { bw[x] = 0; bw[(h2 - 1) * w2 + x] = 0; } for (let y = 0; y < h2; y++) { bw[y * w2] = 0; bw[y * w2 + w2 - 1] = 0; }
  const mm = Math.max(1, +$('#dImgW').value || 60), mmpx = mm / W, tol = Math.max(0.02, +$('#dImgTol').value || 0.15) / mmpx;
  let loops = traceBitmap(bw, w2, h2);
  const areaOf = p => { let a = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a += p[i][0] * q[1] - q[0] * p[i][1]; } return a / 2; };
  const mode = $('#dImgMode').value;
  let items = loops.map(p => ({ p, a: areaOf(p) })).filter(o => Math.abs(o.a) >= 6);
  const holes = items.filter(o => o.a < 0).length;
  if (mode === 'pocket') items = items.filter(o => o.a > 0);
  items.sort((p, q) => Math.abs(q.a) - Math.abs(p.a)); items = items.slice(0, 400);
  if (!items.length) { $('#dImgInfo').textContent = 'Keine Konturen gefunden. Schwelle ändern oder «Hell und dunkel vertauschen» ausprobieren.'; return; }
  const m = mach(), ox = m.x / 2 - mm / 2, oy = m.y / 2 - (H * mmpx) / 2, depth = C.getSettings().depth || 1;
  pushUndo(); let cnt = 0;
  items.forEach(o => {
    let p = smoothLoop(o.p, 2); let fi = 0, fd = -1; p.forEach((q, i) => { const dd = (q[0] - p[0][0]) ** 2 + (q[1] - p[0][1]) ** 2; if (dd > fd) { fd = dd; fi = i; } });
    const h1 = dpSimplify(p.slice(0, fi + 1), tol), h2 = dpSimplify(p.slice(fi).concat([p[0]]), tol); p = h1.concat(h2.slice(1, -1));
    if (p.length < 3) return;
    const pts = p.map(([x, y]) => [r3(ox + (x - 1) * mmpx), r3(oy + (H - (y - 1)) * mmpx)]);
    D.shapes.push({ type: 'polygon', pts, op: mode, depth }); cnt++;
  });
  D.sel = D.shapes.length - 1; changed(); renderProps();
  $('#dImgInfo').textContent = cnt + ' Konturen eingefügt (' + r3(mm) + ' × ' + r3(H * mmpx) + ' mm, in der Tischmitte)' + (mode === 'pocket' && holes ? '; ACHTUNG: ' + holes + ' Innenloch/-löcher werden mit ausgefräst (Taschen kennen keine Inseln) – bei Logos mit Löchern «Linien» wählen' : '') + '. Rückgängig mit Strg+Z.';
  C.toast(cnt + ' Konturen aus dem Bild eingefügt');
};

// ------------------------------------------------------------------ Wenden / Rückseite
function mirrorShape(s, a) {
  if (s.type === 'rect' || s.type === 'solid') { s.x = r3(2 * a - s.x - s.w); if (s.dir && s.dir[0] === 'x' && s.dir[1]) s.dir = 'x' + (s.dir[1] === '+' ? '-' : '+'); if (s.rot) s.rot = -s.rot; }
  else if (s.type === 'ellipse') { s.cx = r3(2 * a - s.cx); if (s.rot) s.rot = -s.rot; }
  else if (s.type === 'text') { if (s.mirror) { delete s.mirror; delete s.mirror_axis; } else { s.mirror = true; s.mirror_axis = a; } }
  else if (s.type === 'drill') s.x = r3(2 * a - s.x);
  else if (s.pts) s.pts = s.pts.map(([x, y]) => [r3(2 * a - x), y]);
}
const flipAxis = () => { const v = parseFloat($('#dFlipAx').value); return isFinite(v) ? v : mach().x / 2; };
$('#dFlipDo').onclick = () => {
  if (!D.shapes.length) return C.toast('Die Zeichnung ist leer', true);
  const a = flipAxis(); pushUndo();
  D.shapes.forEach(s => { mirrorShape(s, a); if (s.ref) { if (s.op === 'none') delete s.op; else s.op = 'none'; } });
  changed(); C.toast('Zeichnung um X = ' + r3(a) + ' mm gespiegelt (Passbohrungen werden auf der Rückseite nicht nochmals gebohrt)');
};
$('#dFlipPins').onclick = () => {
  const b = shapesBox(); if (!b) return C.toast('Erst die Zeichnung anlegen', true);
  const a = flipAxis(), m = mach(), ext = Math.max(Math.abs(b[0] - a), Math.abs(b[2] - a)) + 8, y = r3((b[1] + b[3]) / 2);
  if (a - ext < 0 || a + ext > m.x) C.toast('Achtung: Die Passbohrungen liegen ausserhalb des Tisches', true);
  pushUndo();
  [-1, 1].forEach(k => D.shapes.push({ type: 'drill', x: r3(a + k * ext), y, depth: C.getSettings().depth || 1, ref: true }));
  D.sel = D.shapes.length - 1; changed();
  C.toast('2 Passbohrungen gesetzt (Abstand ' + r3(ext) + ' mm von der Achse)');
};

// ------------------------------------------------------------------ Spezialformen
function specialPts(kind, w, n) {
  const R = w / 2, P = [];
  const reg = k => { for (let i = 0; i < k; i++) { const a = Math.PI / 2 + i * 2 * Math.PI / k; P.push([R * Math.cos(a), R * Math.sin(a)]); } };
  if (kind === 'hex') reg(6); else if (kind === 'oct') reg(8); else if (kind === 'tri') reg(3);
  else if (kind === 'star') { for (let i = 0; i < n * 2; i++) { const a = Math.PI / 2 + i * Math.PI / n, r = i % 2 ? R * 0.4 : R; P.push([r * Math.cos(a), r * Math.sin(a)]); } }
  else if (kind === 'heart') {
    for (let i = 0; i < 72; i++) { const t = i / 72 * 2 * Math.PI; P.push([16 * Math.pow(Math.sin(t), 3), 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)]); }
    const k = w / 32; return P.map(([x, y]) => [x * k, (y + 2.5) * k]);
  }
  else if (kind === 'arrow') return [[-.5, -.15], [.1, -.15], [.1, -.35], [.5, 0], [.1, .35], [.1, .15], [-.5, .15]].map(([x, y]) => [x * w, y * w]);
  else if (kind === 'cross') { const a = w * 0.17, h = w / 2; return [[-a, -h], [a, -h], [a, -a], [h, -a], [h, a], [a, a], [a, h], [-a, h], [-a, a], [-h, a], [-h, -a], [-a, -a]]; }
  else if (kind === 'gear') {
    const ro = R, rr = R * 0.8, k = Math.max(6, n);
    for (let i = 0; i < k; i++) { const a0 = i * 2 * Math.PI / k, d = 2 * Math.PI / k; [[0, rr], [0.12, ro], [0.38, ro], [0.5, rr], [0.75, rr]].forEach(([f, r]) => P.push([r * Math.cos(a0 + f * d), r * Math.sin(a0 + f * d)])); }
  }
  return P;
}
const SP_ICON = {
  star: '<path d="M12 3l2.7 5.8 6.3.7-4.7 4.3 1.3 6.2L12 17l-5.6 3 1.3-6.2L3 9.5l6.3-.7z"/>', heart: '<path d="M12 20S4 14.5 4 9a4 4 0 018-1.5A4 4 0 0120 9c0 5.500-8 11-8 11z"/>',
  hex: '<path d="M12 3l7.800 4.500v9L12 21l-7.800-4.500v-9z"/>', oct: '<path d="M8.500 3h7L21 8.500v7L15.500 21h-7L3 15.500v-7z"/>', tri: '<path d="M12 4l9 16H3z"/>',
  arrow: '<path d="M3 10h11V5l7 7-7 7v-5H3z"/>', cross: '<path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6z"/>',
  gear: '<circle cx="12" cy="12" r="3.500"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.600 5.600l2.100 2.100M16.300 16.300l2.100 2.100M18.400 5.600l-2.100 2.100M7.700 16.300l-2.100 2.100"/><circle cx="12" cy="12" r="7"/>', slot: '<rect x="3" y="8" width="18" height="8" rx="4"/>' };
const FORMS = [['rect', 'Rechteck'], ['square', 'Quadrat'], ['circle', 'Kreis'], ['ellipse', 'Ellipse'], ['tri', 'Dreieck'], ['hex', 'Sechseck'], ['oct', 'Achteck'], ['star', 'Stern'], ['heart', 'Herz'], ['arrow', 'Pfeil'], ['cross', 'Kreuz'], ['gear', 'Zahnrad'], ['slot', 'Langloch'], ['line', 'Linie'], ['drill', 'Bohrung (Punkt)'], ['hole', 'Bohrloch Ø'], ['pocket', 'Abfräsung']];
SP_ICON.hole = '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="3.5" stroke-dasharray="2 2"/>'; SP_ICON.pocket = '<rect x="3" y="6" width="18" height="12" rx="1"/><path d="M3 11l6-5M3 16l11-10M8 18l12-11M14 18l7-6" stroke-width="1"/>';
SP_ICON.rect = '<rect x="3" y="6" width="18" height="12" rx="1"/>'; SP_ICON.square = '<rect x="5" y="5" width="14" height="14" rx="1"/>'; SP_ICON.circle = '<circle cx="12" cy="12" r="8"/>';
SP_ICON.ellipse = '<ellipse cx="12" cy="12" rx="9" ry="5.5"/>'; SP_ICON.line = '<path d="M4 19L20 5"/><circle cx="4" cy="19" r="1.3"/><circle cx="20" cy="5" r="1.3"/>'; SP_ICON.drill = '<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="8" stroke-dasharray="2 3"/>';
let foKind = 'rect';
(function () {
  const g = $('#dFoGrid');
  FORMS.forEach(([k, t]) => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'sg'; b.dataset.k = k; b.title = t;
    b.innerHTML = '<svg class="ti" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (SP_ICON[k] || '') + '</svg>' + t;
    b.onclick = () => {
      foKind = k; $$('#dFoGrid .sg').forEach(x => x.classList.toggle('on', x === b)); $('#dFoAdd').textContent = t + ' einfügen';
      $('#dFoH').oninput = () => { $('#dFoH').dataset.touched = '1'; };
      $('#dFoH').disabled = ['square', 'circle', 'drill', 'line', 'hole', 'gear'].includes(k); $('#dFoH').dataset.touched = '';
      $('#dFoH').title = 'Höhe der Form. Höhe der Form in Y-Richtung. Bei Quadrat und Kreis gesperrt (immer gleich wie die Breite). Die Materialdicke gehört ins Feld «Tiefe».';
      if (k === 'gear') $('#dFoN').value = 12; if (k === 'star') $('#dFoN').value = 5; $('#dFoW').disabled = k === 'drill';
      if (k === 'hole') { $('#dFoW').value = 8; $('#dFoD').value = 5; $('#dFoOp').value = 'helix'; }
      if (k === 'pocket') { $('#dFoW').value = 20; $('#dFoH').value = 12; $('#dFoD').value = 3; $('#dFoOp').value = 'pocket'; }
    };
    g.appendChild(b);
  });
  g.firstChild.classList.add('on'); $('#dFoAdd').textContent = 'Rechteck einfügen';
})();
function rotateSel(deg) {
  const t = D.shapes[D.sel]; if (!t) return C.toast('Zuerst eine Form anklicken', true);
  pushUndo();
  if (t.type === 'rect' || t.type === 'ellipse' || t.type === 'solid') t.rot = r3((((t.rot || 0) + deg) % 360 + 360) % 360);
  else if (t.pts) { const b = bbox(t), mx = (b[0] + b[2]) / 2, my = (b[1] + b[3]) / 2, a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); t.pts = t.pts.map(([x, y]) => [r3(mx + (x - mx) * c - (y - my) * s), r3(my + (x - mx) * s + (y - my) * c)]); }
  else return;
  changed();
}
$('#d3dRotL').onclick = () => rotateSel(15); $('#d3dRotR').onclick = () => rotateSel(-15);
$('#dFoAdd').onclick = () => {
  const k = foKind, w = Math.max(0.5, +$('#dFoW').value || 40), hIn = Math.max(0.5, +$('#dFoH').value || 25), n = Math.max(3, Math.min(40, Math.round(+$('#dFoN').value || 5)));
  const rot = +$('#dFoR').value || 0, op = $('#dFoOp').value, m = mach(), h = ['rect', 'ellipse', 'slot', 'pocket'].includes(k) ? hIn : w;
  const host = ['hole', 'pocket', 'drill'].includes(k) ? hostOfSel() : null, hb = host ? bbox(host) : null, cx = r3(hb ? (hb[0] + hb[2]) / 2 : m.x / 2), cy = r3(hb ? (hb[1] + hb[3]) / 2 : m.y / 2), depthIn = +$('#dFoD').value || 0;
  const rotPts = pts => { const a = rot * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); return pts.map(([x, y]) => [x * c - y * s, x * s + y * c]); };
  let sh;
  if (k === 'rect' || k === 'square' || k === 'pocket') sh = { type: 'rect', x: r3(cx - w / 2), y: r3(cy - h / 2), w: r3(w), h: r3(h), r: 0 };
  else if (k === 'slot') sh = { type: 'rect', x: r3(cx - w / 2), y: r3(cy - hIn / 2), w: r3(w), h: r3(hIn), r: r3(Math.min(w, hIn) / 2) };
  else if (k === 'circle' || k === 'ellipse' || k === 'hole') sh = { type: 'ellipse', cx, cy, rx: r3(w / 2), ry: r3(h / 2) };
  else if (k === 'line') sh = { type: 'line', pts: rotPts([[-w / 2, 0], [w / 2, 0]]).map(([x, y]) => [r3(cx + x), r3(cy + y)]) };
  else if (k === 'drill') sh = { type: 'drill', x: cx, y: cy };
  else sh = { type: 'polygon', pts: rotPts(fitBox(specialPts(k, w, n), w, hIn, !!$('#dFoH').dataset.touched)).map(([x, y]) => [r3(cx + x), r3(cy + y)]) };
  if (rot && (sh.type === 'rect' || sh.type === 'ellipse')) sh.rot = rot;
  if (host) { if (!host.uid) host.uid = newUid(); sh.parent = host.uid; }
  D.area = false; addShape(sh);
  const t = D.shapes[D.sel]; if (depthIn > 0) t.depth = depthIn; if (op === 'clear') t.margin = Math.max(0, +$('#dFoM').value || 5);
  if (k === 'hole') t.op = 'helix'; if (k === 'pocket') t.op = 'pocket';
  if (t.type !== 'drill' && t.type !== 'line') t.op = op; else if (t.type === 'line') t.op = 'on';
  changed();
  if (op === 'pocket' && t.type !== 'drill' && t.type !== 'line') { C.toast('Fläche ausfräsen: Bahn wird berechnet …'); setTimeout(() => { const g = $('#dGo'); if (g && !g.disabled) g.click(); }, 60); }
};
// ------------------------------------------------------------------ Motive (Galerie): Umrisse aus Grundformen, per Marching Squares in Polygone verwandelt
const MOT_C = (n, cx, cy, R, r, rot) => { const p = []; for (let i = 0; i < 2 * n; i++) { const a = (rot + i * 180 / n) * Math.PI / 180, rr = i % 2 ? r : R; p.push([cx + rr * Math.cos(a), cy + rr * Math.sin(a)]); } return p; };
const MOT_FLAKE = () => { const L = []; for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3, c = Math.cos(a), s = Math.sin(a), pt = (t, o, q) => [50 + c * t - s * o * q, 50 + s * t + c * o * q];
  L.push([pt(0, 0, 1), pt(46, 0, 1)]); [[30, 12], [18, 8]].forEach(([t, b]) => { L.push([pt(t, 0, 1), pt(t + b, b, 1)]); L.push([pt(t, 0, 1), pt(t + b, b, -1)]); }); L.push([pt(46, 0, 1), pt(52, 5, 1)], [pt(46, 0, 1), pt(52, 5, -1)]); } return L; };
const P5=(cx,cy,R,a)=>[0,1,2,3,4].map(k=>[cx+R*Math.cos((a+72*k)*Math.PI/180),cy+R*Math.sin((a+72*k)*Math.PI/180)]);
const ARC=(cx,cy,rx,ry,a1,a2)=>{const q=[];for(let a=a1;a<=a2;a+=8)q.push([cx+rx*Math.cos(a*Math.PI/180),cy+ry*Math.sin(a*Math.PI/180)]);return q;};
const CRES=(cx,cy,rx,ry,a1,a2,th)=>ARC(cx,cy,rx,ry,a1,a2).concat(ARC(cx,cy+th,rx,ry,a1,a2).reverse());
const HEARTP=(x,y,k)=>[['-',['c',x-4*k,y+2*k,5*k]],['-',['c',x+4*k,y+2*k,5*k]],['-',['p',[[x-8.6*k,y],[x+8.6*k,y],[x,y-11*k]]]]];
const FL=(ox,oy,sx,sy,sw)=>{const L=[],R=[];for(let i=0;i<=40;i++){const t=i/40,y=100*t,w=40*Math.pow(Math.sin(Math.PI*Math.pow(t,0.6)),0.85),c=50+sw*Math.sin(t*Math.PI*1.5)*t;L.push([ox+(c-w-50)*sx+50*sx*0,oy+y*sy]);R.push([ox+(c+w-50)*sx,oy+y*sy]);}return L.concat(R.reverse());};
const EGG=()=>{const q=[];for(let a=0;a<360;a+=6){const t=a*Math.PI/180;q.push([50+37*Math.sin(t)*(1-0.16*Math.cos(t)),50+47*Math.cos(t)]);}return q;};
const ZIG=(x0,x1,y,h,th)=>{const u=[],d=[];let k=0;for(let x=x0;x<=x1+0.01;x+=6,k++){u.push([x,y+(k%2?h:0)]);d.push([x,y+(k%2?h:0)-th]);}return u.concat(d.reverse());};
const FACE=[['+',['c',50,50,48]]];
const MOT = [
  ['pfote', 'Pfote', [0, 0, 100, 100], [['+', ['e', 50, 30, 25, 20, 0]], ['+', ['e', 15, 58, 9, 14, -22]], ['+', ['e', 37, 77, 9, 14, -8]], ['+', ['e', 63, 77, 9, 14, 8]], ['+', ['e', 85, 58, 9, 14, 22]]]],
  ['knochen', 'Knochen', [0, 15, 100, 85], [['+', ['r', 50, 50, 64, 22, 0]], ['+', ['c', 17, 36, 12]], ['+', ['c', 17, 64, 12]], ['+', ['c', 83, 36, 12]], ['+', ['c', 83, 64, 12]]]],
  ['katze', 'Katze', [0, 5, 100, 100], [['+', ['e', 50, 42, 40, 34, 0]], ['+', ['p', [[12, 55], [14, 100], [44, 72]]]], ['+', ['p', [[88, 55], [86, 100], [56, 72]]]], ['-', ['e', 33, 48, 6, 8, 0]], ['-', ['e', 67, 48, 6, 8, 0]], ['+', ['p', [[50, 36], [43, 42], [57, 42]]]]], [[[8, 40], [28, 36]], [[8, 30], [28, 32]], [[92, 40], [72, 36]], [[92, 30], [72, 32]]]],
  ['hase', 'Hase', [0, 0, 100, 100], [['+', ['e', 50, 32, 32, 30, 0]], ['+', ['e', 35, 76, 9, 24, 8]], ['+', ['e', 65, 76, 9, 24, -8]], ['-', ['e', 38, 38, 4, 5, 0]], ['-', ['e', 62, 38, 4, 5, 0]], ['+', ['e', 50, 28, 5, 3.5, 0]]]],
  ['baer', 'Bär', [0, 5, 100, 100], [['+', ['c', 50, 45, 36]], ['+', ['c', 20, 80, 13]], ['+', ['c', 80, 80, 13]], ['-', ['c', 50, 33, 15]], ['+', ['e', 50, 37, 6, 4.5, 0]], ['-', ['c', 36, 55, 4]], ['-', ['c', 64, 55, 4]]]],
  ['fisch', 'Fisch', [0, 25, 100, 78], [['+', ['e', 42, 50, 40, 22, 0]], ['+', ['p', [[70, 50], [100, 76], [100, 24]]]], ['-', ['c', 22, 56, 3.5]]]],
  ['schmetterling', 'Schmetterling', [0, 5, 100, 100], [['+', ['e', 27, 66, 25, 20, 28]], ['+', ['e', 73, 66, 25, 20, -28]], ['+', ['e', 32, 33, 17, 13, -28]], ['+', ['e', 68, 33, 17, 13, 28]], ['+', ['e', 50, 48, 4, 28, 0]], ['-', ['c', 27, 66, 8]], ['-', ['c', 73, 66, 8]]], [[[50, 74], [38, 96]], [[50, 74], [62, 96]]]],
  ['eule', 'Eule', [0, 0, 100, 100], [['+', ['e', 50, 44, 34, 44, 0]], ['+', ['p', [[20, 66], [24, 98], [44, 84]]]], ['+', ['p', [[80, 66], [76, 98], [56, 84]]]], ['-', ['c', 36, 60, 12]], ['+', ['c', 36, 60, 5]], ['-', ['c', 64, 60, 12]], ['+', ['c', 64, 60, 5]], ['+', ['p', [[50, 52], [44, 42], [56, 42]]]]]],
  ['haus', 'Haus', [0, 8, 100, 100], [['+', ['r', 50, 36, 64, 46, 0]], ['+', ['p', [[4, 57], [50, 98], [96, 57]]]], ['+', ['r', 76, 84, 10, 24, 0]], ['+', ['r', 50, 10.5, 96, 5, 0]], ['-', ['r', 50, 24, 16, 22, 0]], ['-', ['c', 50, 35, 8]], ['+', ['c', 55, 24, 1.8]], ['-', ['r', 26, 42, 14, 14, 0]], ['-', ['r', 74, 42, 14, 14, 0]], ['+', ['r', 26, 42, 2, 14, 0]], ['+', ['r', 26, 42, 14, 2, 0]], ['+', ['r', 74, 42, 2, 14, 0]], ['+', ['r', 74, 42, 14, 2, 0]], ['-', ['c', 50, 68, 7]], ['+', ['r', 50, 68, 2, 14, 0]], ['+', ['r', 50, 68, 14, 2, 0]]]],
  ['tanne', 'Tannenbaum', [0, 0, 100, 100], [['+', ['p', [[50, 100], [28, 70], [72, 70]]]], ['+', ['p', [[50, 82], [20, 48], [80, 48]]]], ['+', ['p', [[50, 62], [10, 22], [90, 22]]]], ['+', ['r', 50, 11, 14, 22, 0]]]],
  ['laubbaum', 'Laubbaum', [0, 0, 100, 100], [['+', ['c', 50, 70, 26]], ['+', ['c', 30, 58, 20]], ['+', ['c', 70, 58, 20]], ['+', ['p', [[44, 10], [56, 10], [54, 52], [46, 52]]]], ['+', ['p', [[36, 4], [64, 4], [60, 14], [40, 14]]]]]],
  ['schneemann', 'Schneemann', [0, 0, 100, 106], [['+', ['c', 50, 20, 20]], ['+', ['c', 50, 51, 15]], ['+', ['c', 50, 75, 11]], ['+', ['r', 50, 89, 24, 3.5, 0]], ['+', ['r', 50, 98, 14, 14, 0]], ['-', ['c', 46, 77, 1.6]], ['-', ['c', 54, 77, 1.6]], ['-', ['c', 50, 56, 2]], ['-', ['c', 50, 49, 2]], ['-', ['c', 50, 42, 2]]], [[[50, 74], [64, 72.5], [50, 71.5]], [[37, 54], [14, 66], [10, 74]], [[63, 54], [86, 66], [90, 74]]]],
  ['schneestern', 'Schneestern', [0, 0, 100, 100], [['+', ['s', 6, 50, 50, 50, 16, 90]], ['-', ['c', 50, 50, 5]]]],
  ['schneeflocke', 'Schneeflocke', [0, 0, 100, 100], [], MOT_FLAKE],
  ['stern5', 'Stern', [0, 0, 100, 100], [['+', ['s', 5, 50, 50, 49, 20, 90]]]],
  ['stern8', 'Weihnachtsstern', [0, 0, 100, 100], [['+', ['s', 8, 50, 50, 50, 20, 90]], ['-', ['c', 50, 50, 5]]]],
  ['mond', 'Mond', [0, 0, 100, 100], [['+', ['c', 50, 50, 46]], ['-', ['c', 68, 56, 38]]]],
  ['sonne', 'Sonne', [0, 0, 100, 100], [['+', ['c', 50, 50, 24]], ['+', ['s', 16, 50, 50, 50, 33, 0]]]],
  ['wolke', 'Wolke', [5, 15, 100, 85], [['+', ['c', 30, 40, 18]], ['+', ['c', 52, 52, 24]], ['+', ['c', 75, 42, 17]], ['+', ['r', 52, 33, 64, 22, 0]]]],
  ['blume', 'Blume', [0, 0, 100, 100], [].concat([0, 1, 2, 3, 4, 5].map(i => ['+', ['e', 50 + 26 * Math.cos(i * Math.PI / 3), 50 + 26 * Math.sin(i * Math.PI / 3), 22, 11, i * 60]]), [['+', ['c', 50, 50, 12]]])],
  ['kleeblatt', 'Kleeblatt', [0, 0, 100, 100], [['+', ['c', 36, 64, 17]], ['+', ['c', 64, 64, 17]], ['+', ['c', 36, 38, 17]], ['+', ['c', 64, 38, 17]], ['+', ['p', [[48, 36], [52, 36], [60, 2], [54, 2]]]]]],
  ['tropfen', 'Tropfen', [0, 0, 100, 100], [['+', ['c', 50, 34, 30]], ['+', ['p', [[50, 100], [22, 44], [78, 44]]]]]],
  ['blatt', 'Blatt', [0, 0, 100, 100], [['+', ['c', 14, 50, 50]], ['&', ['c', 86, 50, 50]]], [[[50, 2], [50, 22]]]],
  ['pilz', 'Pilz', [0, 0, 100, 100], [['+', ['e', 50, 56, 48, 42, 0]], ['&', ['r', 50, 75, 110, 50, 0]], ['+', ['r', 50, 30, 24, 40, 0]], ['-', ['c', 30, 70, 6]], ['-', ['c', 56, 80, 5]], ['-', ['c', 72, 64, 5]]]],
  ['glocke', 'Glocke', [0, 0, 100, 100], [['+', ['e', 50, 62, 30, 36, 0]], ['+', ['r', 50, 34, 62, 10, 0]], ['+', ['c', 50, 14, 8]], ['+', ['c', 50, 98, 3]]]],
  ['geschenk', 'Geschenk', [0, 0, 100, 100], [['+', ['r', 50, 36, 74, 56, 0]], ['+', ['r', 50, 70, 86, 14, 0]], ['-', ['r', 50, 36, 10, 56, 0]], ['-', ['r', 50, 70, 10, 14, 0]], ['+', ['e', 36, 86, 14, 7, 25]], ['+', ['e', 64, 86, 14, 7, -25]]]],
  ['lebkuchen', 'Lebkuchenmann', [0, 0, 100, 100], [['+', ['c', 50, 82, 15]], ['+', ['e', 50, 56, 19, 27, 0]], ['+', ['r', 37.5, 27, 15, 31.4, -16.7]], ['+', ['c', 41, 42, 7.5]], ['+', ['c', 33, 12, 7.5]], ['+', ['r', 62.5, 27, 15, 31.4, 16.7]], ['+', ['c', 59, 42, 7.5]], ['+', ['c', 67, 12, 7.5]], ['+', ['r', 24, 72, 29, 11, -16]], ['+', ['c', 10, 76, 5.5]], ['+', ['r', 76, 72, 29, 11, 16]], ['+', ['c', 90, 76, 5.5]], ['-', ['p', [[50, 8], [47, 34], [53, 34]]]], ['-', ['c', 44, 85, 2.2]], ['-', ['c', 56, 85, 2.2]], ['-', ['p', CRES(50, 82, 7, 5, 205, 335, 2)]], ['-', ['c', 50, 62, 2.8]], ['-', ['c', 50, 51, 2.8]], ['-', ['c', 50, 40, 2.8]]]],
  ['kerze', 'Kerze', [0, 0, 100, 100], [['+', ['r', 50, 36, 26, 66, 0]], ['+', ['e', 50, 82, 8, 14, 0]], ['+', ['r', 50, 4, 44, 6, 0]]]],
  ['schluessel', 'Schlüssel', [0, 20, 100, 80], [['+', ['c', 24, 50, 22]], ['-', ['c', 24, 50, 10]], ['+', ['r', 62, 50, 70, 10, 0]], ['+', ['r', 80, 40, 7, 14, 0]], ['+', ['r', 92, 42, 7, 10, 0]]]],
  ['auto', 'Auto', [0, 10, 100, 70], [['+', ['r', 50, 36, 94, 20, 0]], ['+', ['p', [[24, 44], [34, 64], [68, 64], [80, 44]]]], ['-', ['p', [[30, 46], [37, 60], [48, 60], [48, 46]]]], ['-', ['p', [[52, 46], [52, 60], [65, 60], [74, 46]]]], ['+', ['c', 25, 26, 11]], ['+', ['c', 75, 26, 11]], ['-', ['c', 25, 26, 5]], ['-', ['c', 75, 26, 5]]]],
  ['fussball', 'Fussball', [0, 0, 100, 100], [['+', ['c', 50, 50, 48]], ['-', ['p', P5(50, 50, 14, 90)]]].concat([0, 1, 2, 3, 4].map(k => ['-', ['p', P5(50 + 55 * Math.cos((90 + 72 * k + 36) * Math.PI / 180), 50 + 55 * Math.sin((90 + 72 * k + 36) * Math.PI / 180), 14, 90 + 72 * k + 36 + 180)]])), () => { const L = []; for (let k = 0; k < 5; k++) { const a = (90 + 72 * k) * Math.PI / 180, b = (90 + 72 * k + 36) * Math.PI / 180; L.push([[50 + 14 * Math.cos(a), 50 + 14 * Math.sin(a)], [50 + 38 * Math.cos(a), 50 + 38 * Math.sin(a)]]); } return L; }],
  ['basketball', 'Basketball', [0, 0, 100, 100], [['+', ['c', 50, 50, 48]]], () => { const arc = cx => { const p = []; for (let t = -1.2; t <= 1.2; t += 0.04) { const x = cx + (cx < 50 ? 1 : -1) * 62 * Math.cos(t), y = 50 + 62 * Math.sin(t); if (Math.hypot(x - 50, y - 50) < 47.5) p.push([x, y]); } return p; }; return [[[50, 3], [50, 97]], [[3, 50], [97, 50]], arc(-26), arc(126)]; }],
  ['herz', 'Herz', [0, 0, 100, 90], [['+', ['c', 32, 62, 24]], ['+', ['c', 68, 62, 24]], ['+', ['p', [[10, 52], [90, 52], [50, 2]]]]]],
  ['krone', 'Krone', [0, 10, 100, 90], [['+', ['p', [[10, 18], [10, 66], [32, 44], [50, 76], [68, 44], [90, 66], [90, 18]]]], ['+', ['c', 10, 70, 5]], ['+', ['c', 50, 80, 5]], ['+', ['c', 90, 70, 5]], ['-', ['c', 30, 30, 4]], ['-', ['c', 50, 30, 4]], ['-', ['c', 70, 30, 4]]]],
  ['blitz', 'Blitz', [0, 0, 100, 100], [['+', ['p', [[60, 100], [18, 48], [42, 48], [30, 0], [82, 58], [56, 58]]]]]],
  ['anker', 'Anker', [0, 0, 100, 100], [['+', ['c', 50, 40, 40]], ['-', ['c', 50, 40, 31]], ['&', ['r', 50, 20, 100, 40, 0]], ['+', ['p', [[0, 42], [20, 42], [10, 56]]]], ['+', ['p', [[80, 42], [100, 42], [90, 56]]]], ['+', ['r', 50, 52, 8, 80, 0]], ['+', ['r', 50, 70, 40, 7, 0]], ['+', ['c', 50, 90, 9]], ['-', ['c', 50, 90, 3.5]]]],
  ['kreuz', 'Kreuz', [0, 0, 100, 100], [['+', ['r', 50, 48, 22, 96, 0]], ['+', ['r', 50, 66, 64, 22, 0]]]],
  ['sprechblase', 'Sprechblase', [0, 0, 100, 95], [['+', ['e', 50, 58, 46, 32, 0]], ['+', ['p', [[24, 40], [16, 4], [52, 32]]]]]],
  ['smiley', 'Smiley', [0, 0, 100, 100], [['+', ['c', 50, 50, 48]], ['-', ['c', 35, 62, 6]], ['-', ['c', 65, 62, 6]]], () => { const p = []; for (let a = 200; a <= 340; a += 8) p.push([50 + 30 * Math.cos(a * Math.PI / 180), 48 + 30 * Math.sin(a * Math.PI / 180)]); return [p]; }],
  ['peace', 'Peace', [0, 0, 100, 100], [['+', ['c', 50, 50, 48]], ['-', ['c', 50, 50, 40]]], () => [[[50, 10], [50, 90]], [[50, 50], [18, 82]], [[50, 50], [82, 82]]]],
  ['berge', 'Berge', [0, 0, 100, 90], [['+', ['p', [[0, 0], [34, 66], [48, 46], [68, 84], [100, 0]]]]], [[[26, 52], [34, 44], [40, 56]], [[60, 70], [68, 62], [74, 72]]]],
  ['segelboot', 'Segelboot', [0, 0, 100, 100], [['+', ['p', [[8, 22], [92, 22], [76, 2], [24, 2]]]], ['+', ['p', [[48, 28], [48, 98], [14, 28]]]], ['+', ['p', [[54, 28], [54, 82], [88, 28]]]], ['+', ['r', 51, 60, 2.4, 76, 0]]]],
  ['kastenwagen', 'Lieferwagen von vorne', [0, 0, 100, 100], [['+', ['r', 50, 50, 76, 80, 0]], ['+', ['r', 9, 16, 8, 24, 0]], ['+', ['r', 91, 16, 8, 24, 0]], ['+', ['r', 7, 62, 5, 10, 0]], ['+', ['r', 93, 62, 5, 10, 0]],
    ['-', ['r', 50, 66, 56, 26, 0]], ['+', ['r', 50, 66, 3, 26, 0]], ['-', ['r', 50, 86, 64, 2, 0]],
    ['-', ['c', 27, 38, 7]], ['+', ['c', 27, 38, 3.2]], ['-', ['c', 73, 38, 7]], ['+', ['c', 73, 38, 3.2]],
    ['-', ['r', 43, 41, 4, 12, 0]], ['-', ['r', 50, 41, 4, 12, 0]], ['-', ['r', 57, 41, 4, 12, 0]],
    ['-', ['r', 50, 25, 22, 6, 0]], ['-', ['r', 50, 16.5, 66, 2.4, 0]]]],
  ['fahrrad', 'Fahrrad', [0, 5, 100, 80], [['+', ['c', 24, 32, 22]], ['-', ['c', 24, 32, 18]], ['+', ['c', 76, 32, 22]], ['-', ['c', 76, 32, 18]]], [[[24, 32], [44, 32], [62, 64], [32, 64], [24, 32]], [[44, 32], [32, 64]], [[62, 64], [76, 32]], [[62, 64], [58, 76], [70, 76]], [[28, 68], [40, 68]]]],
  ['flugzeug', 'Flugzeug', [0, 0, 100, 100], [['+', ['e', 50, 50, 6, 48, 0]], ['+', ['p', [[46, 62], [2, 36], [2, 28], [46, 44]]]], ['+', ['p', [[54, 62], [98, 36], [98, 28], [54, 44]]]], ['+', ['p', [[46, 14], [28, 6], [28, 1], [46, 8]]]], ['+', ['p', [[54, 14], [72, 6], [72, 1], [54, 8]]]]]],
  ['rakete', 'Rakete', [0, 0, 100, 100], [['+', ['e', 50, 58, 16, 40, 0]], ['+', ['p', [[34, 36], [14, 8], [36, 22]]]], ['+', ['p', [[66, 36], [86, 8], [64, 22]]]], ['-', ['c', 50, 64, 7]], ['+', ['e', 50, 9, 7, 10, 0]]]],
  ['apfel', 'Apfel', [0, 10, 100, 100], [['+', ['c', 36, 46, 30]], ['+', ['c', 64, 46, 30]], ['+', ['r', 52, 84, 4, 18, -12]], ['+', ['e', 66, 90, 12, 5, 25]]]],
  ['tasse', 'Tasse', [0, 0, 100, 100], [['+', ['c', 78, 44, 18]], ['-', ['c', 78, 44, 10]], ['+', ['r', 40, 42, 56, 64, 0]], ['+', ['r', 40, 7, 76, 8, 0]]], [[[30, 82], [26, 88], [30, 94]], [[46, 82], [42, 88], [46, 94]]]],
  ['noten', 'Noten', [0, 0, 100, 90], [['+', ['e', 26, 16, 12, 8.5, 20]], ['+', ['e', 70, 12, 12, 8.5, 20]], ['+', ['r', 36.5, 46, 4, 60, 0]], ['+', ['r', 80.5, 42, 4, 60, 0]], ['+', ['p', [[34.5, 76], [82.5, 72], [82.5, 62], [34.5, 66]]]]]],
  ['hammer', 'Hammer', [0, 0, 100, 100], [['+', ['r', 50, 38, 9, 76, 0]], ['+', ['r', 50, 86, 44, 18, 0]], ['+', ['p', [[72, 92], [92, 86], [72, 78]]]]]],
  ['kuerbis', 'Kürbis', [0, 0, 100, 100], [['+', ['e', 50, 42, 46, 34, 0]], ['+', ['r', 52, 80, 8, 16, -14]], ['-', ['p', [[28, 52], [40, 52], [34, 64]]]], ['-', ['p', [[60, 52], [72, 52], [66, 64]]]], ['-', ['p', [[30, 34], [40, 26], [50, 32], [60, 26], [70, 34], [62, 22], [38, 22]]]]]],
  ['geist', 'Geist', [0, 0, 100, 100], [['+', ['c', 50, 62, 32]], ['+', ['p', [[18, 62], [18, 6], [30, 20], [40, 6], [50, 20], [60, 6], [70, 20], [82, 6], [82, 62]]]], ['-', ['c', 38, 66, 6]], ['-', ['c', 62, 66, 6]], ['-', ['e', 50, 46, 7, 9, 0]]]],
  ['zuckerstange', 'Zuckerstange', [0, 0, 100, 100], [['+', ['c', 48, 72, 22]], ['-', ['c', 48, 72, 10]], ['&', ['r', 48, 86, 60, 28, 0]], ['+', ['r', 30, 36, 12, 72, 0]]], [[[24, 10], [36, 18]], [[24, 26], [36, 34]], [[24, 42], [36, 50]], [[24, 58], [36, 66]]]],
  ['kugel', 'Weihnachtskugel', [0, 0, 100, 106], [['+', ['c', 50, 40, 36]], ['+', ['r', 50, 80, 16, 10, 0]], ['+', ['c', 50, 96, 7]], ['-', ['c', 50, 96, 3]]], [[[16, 46], [33, 38], [50, 46], [67, 38], [84, 46]], [[17, 32], [33, 24], [50, 32], [67, 24], [83, 32]]]],
  ['trophae', 'Pokal', [0, 0, 100, 100], [['+', ['p', [[24, 94], [76, 94], [70, 56], [58, 42], [42, 42], [30, 56]]]], ['+', ['r', 50, 34, 12, 18, 0]], ['+', ['r', 50, 18, 40, 10, 0]], ['+', ['c', 18, 76, 12]], ['-', ['c', 18, 76, 6]], ['+', ['c', 82, 76, 12]], ['-', ['c', 82, 76, 6]]]],
  ['pinguin', 'Pinguin', [0, 0, 100, 100], [['+', ['e', 50, 44, 30, 42, 0]], ['+', ['c', 50, 84, 15]], ['-', ['e', 50, 38, 18, 28, 0]], ['-', ['c', 43, 88, 2.4]], ['-', ['c', 57, 88, 2.4]], ['+', ['e', 36, 4, 10, 5, 0]], ['+', ['e', 64, 4, 10, 5, 0]], ['+', ['p', [[22, 56], [8, 32], [24, 36]]]], ['+', ['p', [[78, 56], [92, 32], [76, 36]]]]], [[[44, 78], [50, 70], [56, 78]]]],
  ['marienkaefer', 'Marienkäfer', [0, 0, 100, 100], [['+', ['c', 50, 42, 38]], ['+', ['e', 50, 84, 18, 12, 0]], ['-', ['c', 34, 50, 6]], ['-', ['c', 66, 50, 6]], ['-', ['c', 40, 26, 5]], ['-', ['c', 60, 26, 5]]], [[[50, 80], [50, 6]], [[42, 94], [34, 100]], [[58, 94], [66, 100]]]],
  ['biene', 'Biene', [0, 0, 100, 100], [['+', ['e', 50, 38, 28, 22, 0]], ['+', ['e', 50, 66, 14, 12, 0]], ['+', ['e', 36, 80, 10, 18, 25]], ['+', ['e', 64, 80, 10, 18, -25]], ['+', ['p', [[78, 38], [96, 38], [78, 32]]]]], [[[40, 18], [40, 58]], [[52, 16], [52, 60]], [[64, 20], [64, 56]]]],
  ['kaktus', 'Kaktus', [0, 0, 100, 100], [['+', ['r', 50, 6, 44, 12, 0]], ['+', ['r', 50, 48, 22, 76, 0]], ['+', ['c', 50, 86, 11]], ['+', ['r', 26, 52, 22, 9, 0]], ['+', ['r', 20, 62, 9, 28, 0]], ['+', ['c', 20, 76, 4.5]], ['+', ['r', 74, 40, 22, 9, 0]], ['+', ['r', 80, 52, 9, 28, 0]], ['+', ['c', 80, 66, 4.5]]]],
  ['sonnenblume', 'Sonnenblume', [0, 0, 100, 100], [].concat([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map(i => ['+', ['e', 50 + 34 * Math.cos(i * Math.PI / 6), 50 + 34 * Math.sin(i * Math.PI / 6), 16, 8, i * 30]]), [['+', ['c', 50, 50, 24]], ['-', ['c', 50, 50, 17]]])],
  ['ente', 'Ente', [0, 20, 100, 90], [['+', ['e', 45, 38, 34, 22, 0]], ['+', ['p', [[8, 42], [0, 62], [24, 48]]]], ['+', ['c', 70, 66, 17]], ['+', ['p', [[84, 70], [100, 62], [84, 57]]]], ['-', ['c', 75, 70, 3]], ['-', ['e', 44, 36, 20, 10, 10]], ['+', ['e', 44, 36, 14, 5.5, 10]]]],
  ['schildkroete', 'Schildkröte', [0, 15, 100, 75], [['+', ['e', 46, 38, 38, 30, 0]], ['&', ['r', 46, 60, 100, 44, 0]], ['+', ['r', 46, 36, 76, 6, 0]], ['+', ['e', 86, 46, 11, 8, 20]], ['+', ['c', 92, 50, 7]], ['+', ['e', 28, 29, 8, 8, 0]], ['+', ['e', 64, 29, 8, 8, 0]], ['+', ['p', [[8, 40], [0, 34], [9, 34]]]], ['-', ['c', 95, 52, 1.8]], ['-', ['r', 32, 52, 2, 22, 0]], ['-', ['r', 46, 52, 2, 22, 0]], ['-', ['r', 60, 52, 2, 22, 0]], ['-', ['r', 46, 50, 36, 2, 0]]]],
  ['wal', 'Wal', [0, 5, 100, 90], [['+', ['e', 44, 38, 40, 22, 0]], ['+', ['p', [[76, 40], [98, 66], [94, 40], [98, 14], [76, 34]]]], ['-', ['c', 18, 44, 2.6]], ['+', ['p', [[26, 58], [30, 76], [22, 76]]]], ['+', ['c', 26, 82, 4]], ['+', ['c', 17, 84, 3]], ['+', ['c', 35, 84, 3]]]],
  ['tulpe', 'Tulpe', [0, 0, 100, 85], [['+', ['p', [[30, 50], [30, 78], [40, 64], [50, 82], [60, 64], [70, 78], [70, 50], [60, 38], [40, 38]]]], ['+', ['r', 50, 22, 6, 40, 0]], ['+', ['e', 32, 20, 16, 6, 40]], ['+', ['e', 68, 20, 16, 6, -40]]]],
  ['burg', 'Burg', [0, 0, 100, 90], [['+', ['r', 50, 38, 70, 56, 0]], ['+', ['r', 21, 72, 12, 14, 0]], ['+', ['r', 40, 72, 12, 14, 0]], ['+', ['r', 60, 72, 12, 14, 0]], ['+', ['r', 79, 72, 12, 14, 0]], ['-', ['p', [[42, 10], [42, 30], [50, 38], [58, 30], [58, 10]]]], ['-', ['r', 28, 50, 7, 12, 0]], ['-', ['r', 72, 50, 7, 12, 0]], ['-', ['r', 50, 58, 7, 12, 0]]]],
  ['leuchtturm', 'Leuchtturm', [0, 0, 100, 100], [['+', ['p', [[34, 8], [66, 8], [58, 70], [42, 70]]]], ['+', ['r', 50, 74, 34, 6, 0]], ['+', ['r', 50, 84, 18, 12, 0]], ['+', ['p', [[38, 90], [50, 100], [62, 90]]]], ['+', ['r', 50, 5, 64, 6, 0]], ['-', ['r', 50, 46, 6, 9, 0]], ['-', ['r', 50, 26, 7, 9, 0]], ['-', ['c', 50, 84, 3.5]]]],
  ['uhr', 'Uhr', [0, 0, 100, 100], [].concat([['+', ['c', 50, 50, 46]], ['-', ['c', 50, 50, 40]], ['+', ['r', 50, 60, 4, 22, 0]], ['+', ['r', 58, 50, 22, 4, 0]], ['+', ['c', 50, 50, 5]]], [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map(i => ['+', ['r', 50 + 32 * Math.cos(i * Math.PI / 6), 50 + 32 * Math.sin(i * Math.PI / 6), 3, 7, i * 30 + 90]]))],
  ['zahnrad', 'Zahnrad', [0, 0, 100, 100], [['+', ['s', 12, 50, 50, 49, 39, 0]], ['-', ['c', 50, 50, 16]], ['-', ['c', 50, 74, 6]], ['-', ['c', 50, 26, 6]], ['-', ['c', 74, 50, 6]], ['-', ['c', 26, 50, 6]]]],
  ['diamant', 'Diamant', [0, 0, 100, 80], [['+', ['p', [[20, 80], [80, 80], [100, 58], [50, 0], [0, 58]]]]], [[[0, 58], [100, 58]], [[20, 80], [34, 58], [50, 0], [66, 58], [80, 80]], [[34, 58], [50, 80], [66, 58]]]],
  ['gitarre', 'Gitarre', [20, 0, 80, 100], [['+', ['c', 50, 26, 24]], ['+', ['c', 50, 52, 17]], ['-', ['c', 25, 39, 7]], ['-', ['c', 75, 39, 7]], ['-', ['c', 50, 30, 8]], ['+', ['r', 50, 78, 9, 36, 0]], ['+', ['p', [[42, 90], [58, 90], [60, 100], [40, 100]]]], ['-', ['r', 50, 16, 16, 2.4, 0]], ['-', ['c', 45, 95, 1.6]], ['-', ['c', 55, 95, 1.6]]].concat([66, 72, 78, 84].map(y => ['-', ['r', 50, y, 9, 1.2, 0]]))],
  ['regenschirm', 'Regenschirm', [0, 0, 100, 100], [['+', ['c', 50, 56, 42]], ['&', ['r', 50, 81, 110, 50, 0]], ['-', ['c', 17, 56, 10]], ['-', ['c', 39, 56, 10]], ['-', ['c', 61, 56, 10]], ['-', ['c', 83, 56, 10]], ['+', ['c', 39.5, 14, 10.5]], ['-', ['c', 39.5, 14, 5.5]], ['-', ['r', 39.5, 26, 30, 24, 0]], ['+', ['r', 50, 38, 5, 48, 0]], ['+', ['p', [[46, 94], [50, 100], [54, 94]]]], ['-', ['r', 50, 78, 2, 30, 0]], ['-', ['r', 40.8, 80.0, 2, 26.3, -30.1]], ['-', ['r', 59.2, 80.0, 2, 26.3, 30.1]]]],
  ['osterei', 'Osterei', [0, 0, 100, 100], [['+', ['p', EGG()]], ['-', ['r', 50, 58, 62, 3, 0]], ['-', ['p', ZIG(20, 80, 40, 6, 3)]], ['-', ['s', 6, 50, 83, 7, 3.5, 90]], ['-', ['c', 40, 70, 2.4]], ['-', ['c', 50, 70, 2.4]], ['-', ['c', 60, 70, 2.4]], ['-', ['c', 34, 21, 2.8]], ['-', ['c', 44, 21, 2.8]], ['-', ['c', 56, 21, 2.8]], ['-', ['c', 66, 21, 2.8]]]],
  ['stiefel', 'Nikolausstiefel', [0, 0, 100, 100], [['+', ['p', [[26, 86], [58, 86], [58, 36], [76, 34], [90, 24], [94, 8], [26, 4]]]], ['+', ['c', 84, 16, 12]], ['+', ['r', 42, 91, 42, 14, 0]], ['-', ['r', 42, 82, 42, 2.4, 0]], ['-', ['s', 5, 42, 58, 8, 3.2, 90]]]],
  ['hund', 'Hund', [0, 0, 100, 100], [['+', ['e', 46, 54, 34, 17, 0]], ['+', ['c', 80, 70, 13]], ['+', ['e', 90, 66, 8, 6, 0]], ['+', ['p', [[62, 54], [68, 80], [88, 76], [82, 54]]]], ['+', ['p', [[70, 82], [62, 58], [76, 66]]]], ['+', ['r', 22, 24, 8, 30, 0]], ['+', ['r', 34, 24, 8, 30, 0]], ['+', ['r', 60, 24, 8, 30, 0]], ['+', ['r', 72, 24, 8, 30, 0]], ['+', ['p', [[14, 56], [2, 76], [8, 78], [22, 62]]]], ['-', ['c', 84, 73, 2]], ['-', ['p', [[70, 74], [66, 58], [74, 62]]]]]],
  ['fuchs', 'Fuchs', [0, 0, 100, 100], [['+', ['p', [[10, 100], [38, 78], [62, 78], [90, 100], [84, 52], [50, 4], [16, 52]]]], ['-', ['e', 36, 56, 5, 7, 20]], ['-', ['e', 64, 56, 5, 7, -20]], ['+', ['c', 50, 12, 5]]]],
  ['schaf', 'Schaf', [0, 0, 100, 85], [['+', ['c', 28, 52, 17]], ['+', ['c', 44, 60, 19]], ['+', ['c', 62, 58, 18]], ['+', ['c', 72, 46, 16]], ['+', ['c', 46, 42, 20]], ['+', ['c', 26, 38, 14]], ['-', ['c', 88, 50, 14]], ['+', ['e', 90, 50, 9, 12, 0]], ['+', ['e', 80, 60, 9, 4, 25]], ['-', ['c', 93, 54, 1.8]], ['+', ['r', 30, 14, 6, 28, 0]], ['+', ['r', 46, 14, 6, 28, 0]], ['+', ['r', 64, 14, 6, 28, 0]], ['+', ['r', 76, 14, 6, 28, 0]]]],
  ['raupe', 'Raupe', [0, 10, 100, 80], [].concat([0, 1, 2, 3, 4].map(i => ['+', ['c', 12 + i * 16, 38 + (i % 2) * 6, 11]]), [['+', ['c', 88, 44, 13]], ['-', ['c', 92, 48, 2.5]], ['-', ['c', 83, 48, 2.5]], ['-', ['e', 88, 38, 5, 2, 0]]], [0, 1, 2, 3, 4].map(i => ['+', ['r', 12 + i * 16, 24, 3, 12, 0]]), [['+', ['r', 88, 28, 3, 12, 0]]]), [[[84, 55], [80, 72]], [[93, 55], [97, 72]]]],
  ['ahorn', 'Ahornblatt', [0, 0, 100, 100], [['+', ['p', [[50, 100], [58, 76], [74, 82], [70, 58], [94, 66], [82, 46], [100, 36], [74, 30], [78, 12], [58, 22], [54, 8], [54, 0], [46, 0], [46, 8], [42, 22], [22, 12], [26, 30], [0, 36], [18, 46], [6, 66], [30, 58], [26, 82], [42, 76]]]]]],
  ['flamme', 'Flamme', [0, 0, 100, 100], [['+', ['p', FL(50, 0, 1, 1, 12)]], ['+', ['p', FL(22, 0, 0.5, 0.55, -10)]], ['+', ['p', FL(80, 0, 0.45, 0.45, 10)]], ['-', ['p', FL(50, 6, 0.5, 0.5, 6)]], ['+', ['p', FL(50, 10, 0.26, 0.28, 4)]]]],
  ['mandala', 'Mandala', [0, 0, 100, 100], [].concat([0, 1, 2, 3, 4, 5, 6, 7].map(i => ['+', ['e', 50 + 30 * Math.cos(i * Math.PI / 4), 50 + 30 * Math.sin(i * Math.PI / 4), 16, 6, i * 45]]), [['+', ['c', 50, 50, 16]], ['-', ['c', 50, 50, 10]], ['+', ['c', 50, 50, 4]]])],
  ['calavera', 'Calavera (Día de Muertos)', [0, 0, 100, 100], [['+', ['e', 50, 60, 38, 38, 0]], ['+', ['r', 50, 26, 46, 40, 0]], ['-', ['s', 8, 34, 60, 13, 8, 0]], ['-', ['s', 8, 66, 60, 13, 8, 0]], ['+', ['c', 34, 60, 4]], ['+', ['c', 66, 60, 4]], ['-', ['p', [[50, 49], [43, 36], [57, 36]]]], ['-', ['s', 6, 50, 83, 7, 3.5, 90]], ['-', ['c', 24, 44, 3]], ['-', ['c', 76, 44, 3]], ['-', ['c', 26, 76, 2.4]], ['-', ['c', 74, 76, 2.4]], ['-', ['r', 50, 22, 34, 2.4, 0]]].concat([34, 42, 50, 58, 66].map(x => ['-', ['r', x, 13, 2.4, 14, 0]]))],
  ['totenkopf', 'Totenkopf', [0, 0, 100, 100], [['+', ['e', 50, 62, 37, 36, 0]], ['+', ['r', 50, 28, 36, 32, 0]], ['-', ['c', 33, 58, 11]], ['-', ['c', 67, 58, 11]], ['-', ['p', [[50, 46], [44, 34], [56, 34]]]]].concat([38, 46, 54, 62].map(x => ['-', ['r', x, 14, 2.4, 14, 0]]))],
  ['piraten', 'Totenkopf mit Knochen', [0, 0, 100, 100], [['+', ['r', 50, 50, 100, 9, 35]], ['+', ['r', 50, 50, 100, 9, -35]]].concat([[1, 1], [-1, -1], [1, -1], [-1, 1]].map(([a, b]) => ['+', ['c', 50 + a * 41, 50 + b * 28.7, 6.5]]), [['+', ['e', 50, 62, 25, 24, 0]], ['+', ['r', 50, 40, 24, 20, 0]], ['-', ['c', 40, 60, 7]], ['-', ['c', 60, 60, 7]], ['-', ['p', [[50, 52], [46, 44], [54, 44]]]], ['-', ['r', 44, 36, 2, 9, 0]], ['-', ['r', 50, 36, 2, 9, 0]], ['-', ['r', 56, 36, 2, 9, 0]]])],
  ['rose', 'Rose', [0, 0, 100, 100], [0, 1, 2, 3, 4].map(i => ['+', ['c', 50 + 28 * Math.cos((90 + 72 * i) * Math.PI / 180), 50 + 28 * Math.sin((90 + 72 * i) * Math.PI / 180), 20]]).concat([['-', ['c', 50, 50, 24]], ['+', ['c', 50, 50, 20]], ['-', ['c', 50, 50, 15]], ['+', ['c', 50, 50, 11]], ['-', ['c', 50, 50, 6]], ['+', ['c', 50, 50, 2.5]]])],
  ['ringelblume', 'Ringelblume', [0, 0, 100, 100], [].concat([...Array(14).keys()].map(i => ['+', ['e', 50 + 35 * Math.cos(i * Math.PI / 7), 50 + 35 * Math.sin(i * Math.PI / 7), 16, 6.5, i * 360 / 14]]), [['-', ['c', 50, 50, 22]]], [...Array(8).keys()].map(i => ['+', ['e', 50 + 12 * Math.cos((i + .5) * Math.PI / 4), 50 + 12 * Math.sin((i + .5) * Math.PI / 4), 8, 4.5, (i + .5) * 45]]))],
  ['fledermaus', 'Fledermaus', [0, 0, 100, 100], [['+', ['e', 50, 50, 8, 14, 0]], ['+', ['c', 50, 66, 8]], ['+', ['p', [[43, 70], [43, 84], [50, 72]]]], ['+', ['p', [[57, 70], [57, 84], [50, 72]]]], ['+', ['p', [[43, 62], [2, 80], [10, 60], [4, 40], [22, 48], [30, 34], [42, 46]]]], ['+', ['p', [[57, 62], [98, 80], [90, 60], [96, 40], [78, 48], [70, 34], [58, 46]]]], ['-', ['c', 46.5, 67, 1.6]], ['-', ['c', 53.5, 67, 1.6]]]],
  ['spinne', 'Spinne', [0, 0, 100, 100], [['+', ['c', 50, 42, 15]], ['+', ['c', 50, 64, 9]], ['-', ['c', 46.5, 66, 1.6]], ['-', ['c', 53.5, 66, 1.6]]], () => { const L = [[[42, 66], [26, 90], [8, 90]], [[41, 61], [16, 74], [2, 64]], [[37, 50], [14, 48], [2, 32]], [[40, 38], [22, 26], [10, 6]]]; return L.concat(L.map(l => l.map(([x, y]) => [100 - x, y]))); }],
  ['spinnennetz', 'Spinnennetz', [0, 0, 100, 100], [], () => { const L = [], P = (r, a) => [50 + r * Math.cos(a), 50 + r * Math.sin(a)]; for (let k = 0; k < 8; k++) L.push([[50, 50], P(48, k * Math.PI / 4)]); [12, 22, 34, 48].forEach(r => { const q = []; for (let k = 0; k < 8; k++) { q.push(P(r, k * Math.PI / 4)); q.push(P(r * 0.86, (k + .5) * Math.PI / 4)); } q.push(q[0]); L.push(q); }); return L; }],
  ['smilyl', 'Smiley lachend', [0, 0, 100, 100], FACE.concat([['-', ['e', 36, 62, 5, 8, 0]], ['-', ['e', 64, 62, 5, 8, 0]], ['-', ['p', ARC(50, 46, 28, 26, 180, 360)]]])],
  ['smilyw', 'Smiley zwinkernd', [0, 0, 100, 100], FACE.concat([['-', ['e', 36, 62, 5, 8, 0]], ['-', ['e', 64, 62, 8, 2.2, 0]], ['-', ['p', CRES(50, 52, 28, 24, 200, 340, 5)]]])],
  ['smilyc', 'Smiley cool', [0, 0, 100, 100], FACE.concat([['-', ['r', 32, 62, 26, 14, 0]], ['-', ['r', 68, 62, 26, 14, 0]], ['-', ['r', 50, 66, 8, 3, 0]], ['-', ['p', CRES(50, 52, 26, 22, 205, 335, 5)]]])],
  ['smilys', 'Smiley traurig', [0, 0, 100, 100], FACE.concat([['-', ['c', 35, 62, 5.5]], ['-', ['c', 65, 62, 5.5]], ['-', ['p', CRES(50, 20, 24, 16, 25, 155, -5)]]])],
  ['smilyo', 'Smiley überrascht', [0, 0, 100, 100], FACE.concat([['-', ['c', 35, 64, 6]], ['-', ['c', 65, 64, 6]], ['-', ['e', 50, 30, 9, 12, 0]]])],
  ['smilyz', 'Smiley Zunge', [0, 0, 100, 100], FACE.concat([['-', ['e', 36, 62, 5, 8, 0]], ['-', ['e', 64, 62, 5, 8, 0]], ['-', ['p', ARC(50, 46, 28, 24, 180, 360)]], ['+', ['e', 54, 30, 9, 12, 0]]])],
  ['smilyh', 'Smiley verliebt', [0, 0, 100, 100], FACE.concat(HEARTP(33, 62, 1), HEARTP(67, 62, 1), [['-', ['p', CRES(50, 50, 28, 24, 200, 340, 5)]]])],
  ['smilyk', 'Smiley schlafend', [0, 0, 100, 100], FACE.concat([['-', ['p', CRES(35, 66, 10, 6, 200, 340, 3.5)]], ['-', ['p', CRES(65, 66, 10, 6, 200, 340, 3.5)]], ['-', ['e', 50, 30, 6, 4.5, 0]]])],
  ['maennlein', 'Männlein', [0, 0, 100, 100], [['+', ['c', 50, 90, 9]], ['+', ['r', 50, 66, 44, 34, 0]], ['-', ['r', 37, 62, 2, 26, 0]], ['-', ['r', 63, 62, 2, 26, 0]], ['+', ['r', 43, 25, 11, 48, 0]], ['+', ['r', 57, 25, 11, 48, 0]]]],
  ['weiblein', 'Weiblein', [0, 0, 100, 100], [['+', ['c', 50, 90, 9]], ['+', ['p', [[30, 82], [70, 82], [70, 72], [64, 62], [84, 28], [16, 28], [36, 62], [30, 72]]]], ['+', ['r', 43, 14, 8, 26, 0]], ['+', ['r', 57, 14, 8, 26, 0]]]],
  ['kind', 'Kind', [0, 0, 100, 100], [['+', ['c', 50, 76, 11]], ['+', ['r', 50, 52, 30, 28, 0]], ['-', ['r', 38.5, 49, 2, 22, 0]], ['-', ['r', 61.5, 49, 2, 22, 0]], ['+', ['r', 44, 19, 9, 38, 0]], ['+', ['r', 56, 19, 9, 38, 0]]]],
];
const MOT_CAT = [
  ['Smileys', ['smiley', 'smilyl', 'smilyw', 'smilyc', 'smilys', 'smilyo', 'smilyz', 'smilyh', 'smilyk']],
  ['Menschen', ['maennlein', 'weiblein', 'kind']],
  ['Tiere', ['pfote', 'katze', 'hund', 'hase', 'baer', 'fuchs', 'schaf', 'fisch', 'wal', 'pinguin', 'eule', 'ente', 'schmetterling', 'biene', 'marienkaefer', 'raupe', 'schildkroete']],
  ['Pflanzen und Natur', ['blume', 'rose', 'tulpe', 'sonnenblume', 'ringelblume', 'kleeblatt', 'blatt', 'ahorn', 'laubbaum', 'tanne', 'kaktus', 'pilz', 'tropfen', 'flamme', 'blitz', 'sonne', 'mond', 'wolke', 'berge']],
  ['Weihnachten und Ostern', ['schneemann', 'schneestern', 'schneeflocke', 'stern8', 'glocke', 'geschenk', 'lebkuchen', 'kerze', 'kugel', 'zuckerstange', 'stiefel', 'osterei']],
  ['Halloween und Totenkopf', ['kuerbis', 'geist', 'fledermaus', 'spinne', 'spinnennetz', 'calavera', 'totenkopf', 'piraten', 'knochen']],
  ['Technik und Fahrzeuge', ['zahnrad', 'schluessel', 'hammer', 'uhr', 'auto', 'kastenwagen', 'fahrrad', 'flugzeug', 'rakete', 'segelboot', 'anker']],
  ['Gebäude', ['haus', 'burg', 'leuchtturm']],
  ['Sport und Musik', ['fussball', 'basketball', 'trophae', 'gitarre', 'noten']],
  ['Symbole und Sonstiges', ['herz', 'krone', 'kreuz', 'sprechblase', 'peace', 'stern5', 'diamant', 'mandala', 'regenschirm', 'tasse', 'apfel']],
];
const MOT_CACHE = {};
function motField(ops, x, y) {
  const sd = (pts, x, y) => { let inside = false, d = 1e9; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [x1, y1] = pts[j], [x2, y2] = pts[i]; if ((y1 > y) !== (y2 > y) && x < (x2 - x1) * (y - y1) / (y2 - y1) + x1) inside = !inside; const dx = x2 - x1, dy = y2 - y1, t = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy || 1))); d = Math.min(d, Math.hypot(x - x1 - t * dx, y - y1 - t * dy)); } return inside ? d : -d; };
  const val = pr => {
    const k = pr[0];
    if (k === 'c') return pr[3] - Math.hypot(x - pr[1], y - pr[2]);
    if (k === 'e' || k === 'r') {
      const a = -(pr[5] || 0) * Math.PI / 180, dx = x - pr[1], dy = y - pr[2], u = dx * Math.cos(a) - dy * Math.sin(a), v = dx * Math.sin(a) + dy * Math.cos(a);
      if (k === 'e') return (1 - Math.hypot(u / pr[3], v / pr[4])) * Math.min(pr[3], pr[4]);
      return Math.min(pr[3] / 2 - Math.abs(u), pr[4] / 2 - Math.abs(v));
    }
    return sd(k === 's' ? MOT_C(pr[1], pr[2], pr[3], pr[4], pr[5], pr[6]) : pr[1], x, y);
  };
  let f = -1e9;
  for (const [o, pr] of ops) { const g = val(pr); f = o === '+' ? Math.max(f, g) : o === '-' ? Math.min(f, -g) : Math.min(f, g); }
  return f;
}
function motGeom(key) {
  if (MOT_CACHE[key]) return MOT_CACHE[key];
  const m = MOT.find(q => q[0] === key), [x0, y0, x1, y1] = m[2], N = 150, sx = (x1 - x0) / N, sy = (y1 - y0) / N, ex = x0 - 2 * sx, ey = y0 - 2 * sy, M = N + 4, F = [];
  for (let j = 0; j <= M; j++) { const row = []; for (let i = 0; i <= M; i++) row.push(m[3].length ? motField(m[3], ex + i * sx, ey + j * sy) : -1); F.push(row); }
  const segs = [], pt = (kind, i, j) => { const a = kind === 'h' ? [F[j][i], F[j][i + 1]] : [F[j][i], F[j + 1][i]], t = a[0] / (a[0] - a[1]); return kind === 'h' ? [ex + (i + t) * sx, ey + j * sy] : [ex + i * sx, ey + (j + t) * sy]; };
  const T = { 1: [[3, 0]], 2: [[0, 1]], 3: [[3, 1]], 4: [[1, 2]], 6: [[0, 2]], 7: [[3, 2]], 8: [[2, 3]], 9: [[0, 2]], 11: [[1, 2]], 12: [[1, 3]], 13: [[0, 1]], 14: [[3, 0]] };
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
    const a = F[j][i] > 0, b = F[j][i + 1] > 0, c = F[j + 1][i + 1] > 0, d = F[j + 1][i] > 0, id = a | b << 1 | c << 2 | d << 3; if (id === 0 || id === 15) continue;
    const keyOf = e => e === 0 ? 'h' + i + ',' + j : e === 1 ? 'v' + (i + 1) + ',' + j : e === 2 ? 'h' + i + ',' + (j + 1) : 'v' + i + ',' + j;
    const ptOf = e => e === 0 ? pt('h', i, j) : e === 1 ? pt('v', i + 1, j) : e === 2 ? pt('h', i, j + 1) : pt('v', i, j);
    let list = T[id]; if (id === 5 || id === 10) { const cen = (F[j][i] + F[j][i + 1] + F[j + 1][i + 1] + F[j + 1][i]) > 0; list = id === 5 ? (cen ? [[0, 1], [2, 3]] : [[3, 0], [1, 2]]) : (cen ? [[3, 0], [1, 2]] : [[0, 1], [2, 3]]); }
    list.forEach(([e1, e2]) => segs.push([keyOf(e1), keyOf(e2), ptOf(e1), ptOf(e2)]));
  }
  const by = new Map(); segs.forEach((s, n) => { [s[0], s[1]].forEach(k => { if (!by.has(k)) by.set(k, []); by.get(k).push(n); }); });
  const used = new Array(segs.length).fill(false), loops = [];
  for (let n = 0; n < segs.length; n++) {
    if (used[n]) continue; used[n] = true; const pts = [segs[n][2]]; let cur = segs[n][3], ck = segs[n][1];
    for (;;) { pts.push(cur); const nx = (by.get(ck) || []).find(q => !used[q]); if (nx === undefined) break; used[nx] = true; const s = segs[nx]; if (s[0] === ck) { cur = s[3]; ck = s[1]; } else { cur = s[2]; ck = s[0]; } }
    if (pts.length > 4) loops.push(pts);
  }
  const dp = (p, e) => { if (p.length < 3) return p; let md = 0, mi = 0; const [a, b] = [p[0], p[p.length - 1]], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1e-9; for (let i = 1; i < p.length - 1; i++) { const d = Math.abs(dy * p[i][0] - dx * p[i][1] + b[0] * a[1] - b[1] * a[0]) / L; if (d > md) { md = d; mi = i; } } return md > e ? dp(p.slice(0, mi + 1), e).slice(0, -1).concat(dp(p.slice(mi), e)) : [a, b]; };
  const simp = p => { const q = p.slice(0, -1), h = Math.floor(q.length / 2), e = 0.12 * (x1 - x0) / 100, A = dp(q.slice(0, h + 1), e), B = dp(q.slice(h).concat([q[0]]), e); return A.slice(0, -1).concat(B.slice(0, -1)); };
  const polys = loops.map(l => simp(l)).filter(p => p.length >= 3);
  const inside = (p, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) if ((poly[i][1] > p[1]) !== (poly[j][1] > p[1]) && p[0] < (poly[j][0] - poly[i][0]) * (p[1] - poly[i][1]) / (poly[j][1] - poly[i][1]) + poly[i][0]) c = !c; return c; };
  const out = polys.map((p, i) => ({ pts: p, hole: polys.filter((q, k) => k !== i && inside(p[0], q)).length % 2 === 1 }));
  const lines = m[4] ? (typeof m[4] === 'function' ? m[4]() : m[4]) : [];
  return (MOT_CACHE[key] = { polys: out, lines, box: m[2] });
}
function motSvg(key) {
  const g = motGeom(key), [x0, y0, x1, y1] = g.box, w = x1 - x0, h = y1 - y0, d = g.polys.map(p => 'M' + p.pts.map(([x, y]) => (x - x0).toFixed(1) + ' ' + (y1 - y).toFixed(1)).join('L') + 'Z').join('') ;
  const ln = g.lines.map(l => '<path d="M' + l.map(([x, y]) => (x - x0).toFixed(1) + ' ' + (y1 - y).toFixed(1)).join('L') + '" fill="none" stroke="currentColor" stroke-width="' + (w / 45).toFixed(2) + '" stroke-linecap="round"/>').join('');
  return '<svg class="ti" viewBox="-2 -2 ' + (w + 4) + ' ' + (h + 4) + '" style="width:54px;height:54px"><path d="' + d + '" fill="currentColor" fill-rule="evenodd" fill-opacity=".85"/>' + ln + '</svg>';
}
let motKind = 'pfote', motBuilt = false;
function motBuild() {
  if (motBuilt) return; motBuilt = true; const g = $('#dMtGrid');
  const inCat = new Set(); MOT_CAT.forEach(c => c[1].forEach(k => inCat.add(k)));
  const rest = MOT.filter(m => !inCat.has(m[0])).map(m => m[0]);
  const cats = MOT_CAT.map(c => [c[0], c[1]]); if (rest.length) cats.push(['Symbole und Sonstiges', rest]);
  const add = m => { const b = document.createElement('button'); b.type = 'button'; b.className = 'sg'; b.dataset.k = m[0]; b.title = m[1]; b.innerHTML = motSvg(m[0]) + m[1];
    b.onclick = () => { motKind = m[0]; $$('#dMtGrid .sg').forEach(x => x.classList.toggle('on', x === b)); $('#dMtAdd').textContent = m[1] + ' einfügen'; }; if (m[0] === motKind) b.classList.add('on'); g.appendChild(b); };
  cats.forEach(([name, keys]) => {
    const list = keys.map(k => MOT.find(m => m[0] === k)).filter(Boolean); if (!list.length) return;
    const h = document.createElement('div'); h.className = 'mcat'; h.textContent = name; g.appendChild(h); list.forEach(add);
  });
}
$('#dMtAdd').onclick = () => {
  motBuild(); const g = motGeom(motKind), [x0, y0, x1, y1] = g.box, W = Math.max(2, +$('#dMtW').value || 40), s = W / (x1 - x0), rot = (+$('#dMtR').value || 0) * Math.PI / 180, op = $('#dMtOp').value, depthIn = +$('#dMtD').value || 0, mir = $('#dMtMir').checked, m = mach();
  const cx = m.x / 2, cy = m.y / 2, c = Math.cos(rot), sn = Math.sin(rot), mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
  const tf = ([x, y]) => { let u = (x - mx) * s, v = (y - my) * s; if (mir) u = -u; return [r3(cx + u * c - v * sn), r3(cy + u * sn + v * c)]; };
  const made = []; pushUndo();
  g.polys.forEach(p => { if (p.hole && op !== 'on') return; made.push({ type: 'polygon', pts: p.pts.map(tf), op: p.hole ? 'on' : op }); });
  g.lines.forEach(l => made.push({ type: 'polyline', pts: l.map(tf), op: 'on' }));
  if (!made.length) return;
  D.area = false; made.forEach(sh => { addShape(sh); const t = D.shapes[D.sel]; t.op = sh.op; if (depthIn > 0) t.depth = depthIn; });
  changed(); C.toast(made.length > 1 ? made.length + ' Teile eingefügt (jeweils einzeln verschiebbar)' : 'Motiv eingefügt');
};
$('#dSoAdd').onclick = () => {
  let kind = $('#dSolid').value, w = Math.max(1, +$('#dSoW').value || 30), h = Math.max(1, +$('#dSoH').value || 30), d = Math.max(0.1, +$('#dSoD').value || 3), m = mach();
  if (kind === 'cube') { kind = 'box'; h = w; d = w; }
  if (kind === 'bore') h = w;
  const host = (kind === 'bore' || kind === 'cutout') ? hostOfSel() : null, hb = host ? bbox(host) : null;
  const mx = hb ? (hb[0] + hb[2]) / 2 : m.x / 2, my = hb ? (hb[1] + hb[3]) / 2 : m.y / 2;
  const s = { type: 'solid', kind, x: r3(mx - w / 2), y: r3(my - h / 2), w: r3(w), h: r3(h) };
  if (SOLID_DIR4.includes(kind)) s.dir = 'x+'; if (kind === 'groove_round' || kind === 'groove_v' || kind === 'roof') s.dir = 'x';
  if (SOLID_RAISED.includes(kind)) s.margin = 4;
  const hostS = host; if (hostS) { if (!hostS.uid) hostS.uid = newUid(); s.parent = hostS.uid; }
  addShape(s); const t = D.shapes[D.sel]; t.depth = d; changed(); renderProps();
};
// ------------------------------------------------------------------ Norm-Teile (Löcher, Senkungen, Passfedernut)
const NORM = {
  M: ['M3', 'M4', 'M5', 'M6', 'M8', 'M10', 'M12'],
  through: { M3: 3.4, M4: 4.5, M5: 5.5, M6: 6.6, M8: 9, M10: 11, M12: 13.5 },            // ISO 273 mittel
  core: { M3: 2.5, M4: 3.3, M5: 4.2, M6: 5, M8: 6.8, M10: 8.5, M12: 10.2 },              // Kernloch metrisches Regelgewinde
  cbore: { M3: [6.5, 3.4], M4: [8, 4.4], M5: [10, 5.4], M6: [11, 6.5], M8: [15, 8.6], M10: [18, 10.8], M12: [20, 12.8] },   // DIN 974-1 (Ø, Tiefe)
  cskD: { M3: 6.9, M4: 9.2, M5: 11.5, M6: 13.9, M8: 18.2, M10: 22.6, M12: 27.1 },        // Kopf Ø Senkschraube + Spiel
  shafts: [8, 10, 12, 14, 16, 18, 20, 22, 24, 25, 28, 30, 32, 35, 38, 40, 42, 45, 48, 50],
  key: d => d <= 8 ? [2, 1.2] : d <= 10 ? [3, 1.8] : d <= 12 ? [4, 2.5] : d <= 17 ? [5, 3] : d <= 22 ? [6, 3.5] : d <= 30 ? [8, 4] : d <= 38 ? [10, 5] : d <= 44 ? [12, 5] : [14, 5.5]   // b × t1
};
function normParts() {
  const kind = $('#dNoKind').value, sz = $('#dNoSize').value, dep = Math.max(0.1, +$('#dNoD').value || 3);
  const hole = (d, depth, cx, cy) => ({ type: 'ellipse', cx: r3(cx), cy: r3(cy), rx: r3(d / 2), ry: r3(d / 2), op: 'helix', depth });
  const out = [], info = [];
  if (kind === 'through') { const d = NORM.through[sz]; out.push([0, 0, hole(d, dep, 0, 0)]); info.push('Loch Ø ' + d + ' mm für ' + sz); }
  else if (kind === 'core') { const d = NORM.core[sz]; out.push([0, 0, hole(d, dep, 0, 0)]); info.push('Kernloch Ø ' + d + ' mm für ' + sz + ' (Gewinde von Hand schneiden)'); }
  else if (kind === 'cbore') {
    const [D, t] = NORM.cbore[sz], dh = NORM.through[sz];
    out.push([0, 0, { type: 'ellipse', cx: 0, cy: 0, rx: D / 2, ry: D / 2, op: 'pocket', depth: t }]);
    out.push([0, 0, hole(dh, Math.max(dep, t + 0.5), 0, 0)]);
    info.push('Senkung Ø ' + D + ' × ' + t + ' mm tief, Durchgangsloch Ø ' + dh + ' mm (Tiefe «Tiefe mm», mind. ' + r3(t + 0.5) + ')');
  } else if (kind === 'csk') {
    const D = NORM.cskD[sz], dh = NORM.through[sz], t = r3((D - dh) / 2);
    out.push([0, 0, { type: 'solid', kind: 'cone', cx: 0, cy: 0, w: D, h: D, depth: t }]);
    out.push([0, 0, hole(dh, Math.max(dep, t + 0.5), 0, 0)]);
    info.push('Kegelsenkung Ø ' + D + ' mm, ' + t + ' mm tief (90°), Durchgangsloch Ø ' + dh + ' mm');
  } else if (kind === 'pcd') {
    const n = Math.max(2, Math.min(64, Math.round(+$('#dNoN').value || 6))), R = Math.max(1, (+$('#dNoPCD').value || 40) / 2), a0 = (+$('#dNoA0').value || 0) * Math.PI / 180, d = NORM.through[sz];
    for (let i = 0; i < n; i++) { const a = a0 + i * 2 * Math.PI / n; out.push([0, 0, hole(d, dep, R * Math.cos(a), R * Math.sin(a))]); }
    info.push(n + ' Löcher Ø ' + d + ' mm auf Teilkreis Ø ' + r3(R * 2) + ' mm');
  } else if (kind === 'grid') {
    const c = Math.max(1, Math.round(+$('#dNoCols').value || 2)), r = Math.max(1, Math.round(+$('#dNoRows').value || 2)), dx = +$('#dNoDx').value || 20, dy = +$('#dNoDy').value || 20, d = NORM.through[sz];
    for (let j = 0; j < r; j++) for (let i = 0; i < c; i++) out.push([0, 0, hole(d, dep, (i - (c - 1) / 2) * dx, (j - (r - 1) / 2) * dy)]);
    info.push(c * r + ' Löcher Ø ' + d + ' mm im Raster ' + dx + ' × ' + dy + ' mm');
  } else if (kind === 'key') {
    const sd = +sz, [b, t1] = NORM.key(sd), L = Math.max(b, +$('#dNoLen').value || 20);
    out.push([0, 0, { type: 'rect', x: -L / 2, y: -b / 2, w: L, h: b, r: b / 2, op: 'pocket', depth: t1 }]);
    info.push('Passfedernut für Welle Ø ' + sd + ' mm: Breite ' + b + ', Tiefe ' + t1 + ', Länge ' + L + ' mm (Form A, runde Enden)');
  }
  return { parts: out, info: info.join('; '), kind };
}
function normSync() {
  const kind = $('#dNoKind').value, sel = $('#dNoSize'), key = kind === 'key', old = sel.value;
  const opts = key ? NORM.shafts.map(v => [String(v), 'Ø ' + v + ' mm']) : NORM.M.map(v => [v, v]);
  if (sel.dataset.mode !== (key ? 'k' : 'm')) { sel.innerHTML = opts.map(o => '<option value="' + o[0] + '">' + o[1] + '</option>').join(''); sel.dataset.mode = key ? 'k' : 'm'; sel.value = key ? '20' : 'M6'; }
  else if (old) sel.value = old;
  $('#dNoSizeLbl').textContent = key ? 'Wellen-Ø' : (['pcd', 'grid'].includes(kind) ? 'Loch für' : 'Schraube');
  $$('#dNoExtra [data-for]').forEach(l => l.classList.toggle('hidden', l.dataset.for !== kind));
  $('#dNoExtra').classList.toggle('hidden', !['key', 'pcd', 'grid'].includes(kind));
  const dd = { through: 3, core: 8, cbore: 6, csk: 6, pcd: 3, grid: 3, key: 0 };
  if ($('#dNoD').dataset.kind !== kind) { $('#dNoD').dataset.kind = kind; if (kind !== 'key') $('#dNoD').value = dd[kind]; }
  $('#dNoD').closest('label').classList.toggle('hidden', key);
  $('#dNoInfo').textContent = normParts().info;
}
['dNoKind', 'dNoSize', 'dNoD', 'dNoLen', 'dNoN', 'dNoPCD', 'dNoA0', 'dNoCols', 'dNoRows', 'dNoDx', 'dNoDy'].forEach(id => $('#' + id).addEventListener('input', normSync));
$('#dNoKind').addEventListener('change', normSync);
$('#dNoAdd').onclick = () => {
  const np = normParts(), m = mach(), host = hostOfSel(), hb = host ? bbox(host) : null;
  const cx = hb ? (hb[0] + hb[2]) / 2 : m.x / 2, cy = hb ? (hb[1] + hb[3]) / 2 : m.y / 2;
  if (host && !host.uid) host.uid = newUid();
  pushUndo();
  const first = D.shapes.length;
  np.parts.forEach(([, , s]) => {
    if (s.type === 'ellipse') { s.cx = r3(s.cx + cx); s.cy = r3(s.cy + cy); }
    else if (s.type === 'rect') { s.x = r3(s.x + cx); s.y = r3(s.y + cy); }
    else if (s.type === 'solid') { s.x = r3(cx - s.w / 2); s.y = r3(cy - s.h / 2); delete s.cx; delete s.cy; }
    if (host) s.parent = host.uid;
    D.shapes.push(s);
  });
  D.sel = D.shapes.length - 1; D.area = false; setTool('select'); changed(); renderProps();
  C.toast(np.parts.length + ' Teil(e) eingefügt: ' + np.info.slice(0, 140));
};
normSync();

// ------------------------------------------------------------------ Fräsbereich (Rohteil): Rechteck oder Kreis
D.zone = null;
function zoneBox(z) { return z.kind === 'circle' ? [z.x - z.w / 2, z.y - z.w / 2, z.x + z.w / 2, z.y + z.w / 2] : [z.x, z.y, z.x + z.w, z.y + z.h]; }   // circle: x,y = Mitte, w = Ø
function inZone(p, z) {
  if (z.kind === 'circle') return Math.hypot(p[0] - z.x, p[1] - z.y) <= z.w / 2 + 0.01;
  return p[0] >= z.x - 0.01 && p[0] <= z.x + z.w + 0.01 && p[1] >= z.y - 0.01 && p[1] <= z.y + z.h + 0.01;
}
function outOfZone() {
  const z = D.zone; if (!z || !z.kind) return [];
  const out = [];
  D.shapes.forEach((s, i) => {
    if (s.hidden || s.op === 'none') return;
    let pts;
    if (s.type === 'drill') pts = [[s.x, s.y]]; else { const g = polyOf(s); pts = g ? g.pts : null; }
    if (!pts) { const b = bbox(s); pts = [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]]; }
    if (pts.some(p => !inZone(p, z))) out.push(i);
  });
  return out;
}
function drawMat() {   // Geschlossene Formen (Kontur / Aussen) und der Fräsbereich in der Farbe des gewählten Materials
  ctx.save(); ctx.fillStyle = rgbs(matC()[1], 1); ctx.globalAlpha = 0.92;
  D.shapes.forEach(s => {
    if (s.hidden || !['rect', 'ellipse', 'polygon'].includes(s.type) || !['on', 'outside', 'none', undefined].includes(s.op)) return;
    const g = polyOf(s); if (!g || !g.closed || g.pts.length < 3) return;
    ctx.fillStyle = s.mat ? s.mat.hex : rgbs(matC()[1], 1);
    ctx.beginPath(); g.pts.forEach((p, i) => { i ? ctx.lineTo(X(p[0]), Y(p[1])) : ctx.moveTo(X(p[0]), Y(p[1])); }); ctx.closePath(); ctx.fill();
  });
  ctx.restore();
  const z = D.zone && D.zone.kind ? D.zone : null; if (!z) return;
  ctx.save(); ctx.fillStyle = rgbs(matC()[1], 1); ctx.globalAlpha = 0.92; ctx.beginPath();
  if (z.kind === 'circle') ctx.arc(X(z.x), Y(z.y), z.w / 2 * D.view.s, 0, 7);
  else ctx.rect(Math.min(X(z.x), X(z.x + z.w)), Math.min(Y(z.y), Y(z.y + z.h)), Math.abs(X(z.x + z.w) - X(z.x)), Math.abs(Y(z.y + z.h) - Y(z.y)));
  ctx.fill(); ctx.restore();
}
function drawZone() {
  const z = D.zone; if (!z || !z.kind) return;
  ctx.save();
  ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 2; ctx.setLineDash([8, 5]); ctx.fillStyle = 'rgba(255,209,102,0.10)';
  ctx.beginPath();
  if (z.kind === 'circle') ctx.arc(X(z.x), Y(z.y), z.w / 2 * D.view.s, 0, 7);
  else { const b = zoneBox(z); ctx.rect(Math.min(X(b[0]), X(b[2])), Math.min(Y(b[1]), Y(b[3])), Math.abs(X(b[2]) - X(b[0])), Math.abs(Y(b[3]) - Y(b[1]))); }
  ctx.fill(); ctx.stroke(); ctx.setLineDash([]);
  ctx.fillStyle = '#ffd166'; ctx.font = '11px sans-serif';
  const b = zoneBox(z); ctx.fillText('Fräsbereich ' + (z.kind === 'circle' ? 'Ø ' + r3(z.w) : r3(z.w) + ' × ' + r3(z.h)) + ' mm', Math.min(X(b[0]), X(b[2])) + 4, Math.min(Y(b[1]), Y(b[3])) - 5);
  outOfZone().forEach(i => { const bb = bbox(D.shapes[i]); ctx.strokeStyle = '#ff5252'; ctx.lineWidth = 1.5; ctx.setLineDash([4, 3]); ctx.strokeRect(Math.min(X(bb[0]), X(bb[2])) - 3, Math.min(Y(bb[1]), Y(bb[3])) - 3, Math.abs(X(bb[2]) - X(bb[0])) + 6, Math.abs(Y(bb[3]) - Y(bb[1])) + 6); });
  ctx.restore();
}
function zoneUi() {
  const z = D.zone, kind = z ? z.kind : '';
  $('#zKind').value = kind || '';
  $('#zNums').classList.toggle('hidden', !kind);
  $('#zHW').classList.toggle('hidden', kind !== 'circle' ? false : true);
  $('#zL1').textContent = kind === 'circle' ? 'Mitte X' : 'X links'; $('#zL2').textContent = kind === 'circle' ? 'Mitte Y' : 'Y unten'; $('#zL3').textContent = kind === 'circle' ? 'Ø' : 'Breite';
  ['zFromSel', 'zCenter', 'zCut', 'zFit'].forEach(id => $('#' + id).disabled = !kind && id !== 'zFromSel' && id !== 'zCenter');
  $('#zClip').checked = !!(z && z.clip);
  if (kind) { $('#zT').value = z.t || ''; $('#zX').value = r3(z.x); $('#zY').value = r3(z.y); $('#zW').value = r3(z.w); if (kind === 'rect') $('#zH').value = r3(z.h); }
  const o = outOfZone();
  $('#zInfo').textContent = !kind ? '' : (o.length ? o.length + ' Form(en) liegen ausserhalb des Fräsbereichs (rot gestrichelt).' : (D.shapes.length ? 'Alle Formen liegen im Fräsbereich.' : ''));
}
function zoneSet(z) { D.zone = z; zoneUi(); C.store('cnc-draw-zone', z); redraw(); }
$('#zClip').onchange = () => { const z = D.zone; if (!z) return; zoneSet(Object.assign({}, z, { clip: $('#zClip').checked })); if ($('#zClip').checked) C.toast('Gravur wird am Rand des Fräsbereichs abgeschnitten (nur Linien-Bearbeitungen, keine Flächen)'); };
$('#zKind').onchange = () => {
  const k = $('#zKind').value, m = mach();
  if (!k) return zoneSet(null);
  const old = D.zone || {};
  zoneSet(Object.assign(k === 'circle' ? { kind: 'circle', x: old.x != null ? old.x : m.x / 2, y: old.y != null ? old.y : m.y / 2, w: Math.min(old.w || 50, m.y) } : { kind: 'rect', x: old.x != null && old.kind === 'rect' ? old.x : (m.x - 80) / 2, y: old.y != null && old.kind === 'rect' ? old.y : (m.y - 50) / 2, w: old.kind === 'rect' ? old.w : 80, h: old.kind === 'rect' ? old.h : 50 }, old.t ? { t: old.t } : {}));
};
['zX', 'zY', 'zW', 'zH', 'zT'].forEach(id => $('#' + id).onchange = () => {
  const z = D.zone; if (!z) return; const v = parseFloat($('#' + id).value); if (!isFinite(v)) { if (id === 'zT') { delete z.t; return zoneSet(Object.assign({}, z)); } return zoneUi(); }
  if (id === 'zT') z.t = Math.max(0, v); else if (id === 'zX') z.x = v; else if (id === 'zY') z.y = v; else if (id === 'zW') z.w = Math.max(1, v); else z.h = Math.max(1, v);
  zoneSet(Object.assign({}, z));
});
$('#zFromSel').onclick = () => {
  const s = D.shapes[D.sel]; if (!s) return C.toast('Zuerst eine Form (z. B. das Plättchen) auswählen', true);
  const b = bbox(s), w = b[2] - b[0], h = b[3] - b[1];
  const tt = s.depth > 0 && s.op !== 'none' ? { t: s.depth } : {};
  if (s.type === 'ellipse' && Math.abs(w - h) < 0.05) zoneSet(Object.assign({ kind: 'circle', x: r3((b[0] + b[2]) / 2), y: r3((b[1] + b[3]) / 2), w: r3(w) }, tt));
  else zoneSet(Object.assign({ kind: 'rect', x: r3(b[0]), y: r3(b[1]), w: r3(w), h: r3(h) }, tt));
  C.toast('Fräsbereich = Grösse der gewählten Form');
};
$('#zCenter').onclick = () => { const m = mach(), z = D.zone; if (!z) return; zoneSet(z.kind === 'circle' ? Object.assign({}, z, { x: m.x / 2, y: m.y / 2 }) : Object.assign({}, z, { x: r3((m.x - z.w) / 2), y: r3((m.y - z.h) / 2) })); };
$('#zFit').onclick = () => {
  const z = D.zone, b = shapesBox(); if (!z || !b) return;
  const zb = zoneBox(z); pushUndo();
  const dx = (zb[0] + zb[2]) / 2 - (b[0] + b[2]) / 2, dy = (zb[1] + zb[3]) / 2 - (b[1] + b[3]) / 2;
  D.shapes.forEach(s => { if (!s.locked) moveShape(s, dx, dy); }); changed();
};
$('#zCut').onclick = () => {
  const z = D.zone; if (!z) return; pushUndo();
  const dp = Math.max(0.1, +z.t || +(D.shapes[D.sel] || {}).depth || 3);
  const s = z.kind === 'circle' ? { type: 'ellipse', cx: z.x, cy: z.y, rx: r3(z.w / 2), ry: r3(z.w / 2), op: 'outside', depth: dp } : { type: 'rect', x: z.x, y: z.y, w: z.w, h: z.h, r: 0, op: 'outside', depth: dp };
  D.shapes.push(s); D.sel = D.shapes.length - 1; changed(); renderProps(); C.toast('Aussenkontur des Fräsbereichs eingefügt (Tiefe ' + dp + ' mm, bitte anpassen)');
};
try { const zs = C.load('cnc-draw-zone', null); if (zs && zs.kind) D.zone = zs; } catch (e) { }
zoneUi();

// ------------------------------------------------------------------ Fertigteile: Zahnrad, Zahnstange, Zinken, Gewinde, T-Nut, Platte, Flansch
const STEIG = { 3: 0.5, 4: 0.7, 5: 0.8, 6: 1, 8: 1.25, 10: 1.5, 12: 1.75, 16: 2, 20: 2.5 };   // metrisches Regelgewinde
const PT = {
  gear: { nums: [['Modul', 1.5, 0.1], ['Zähnezahl', 20, 1], ['Eingriffswinkel °', 20, 1], ['Bohrung Ø mm', 6, 0.5], ['Dicke mm', 5, 0.5]] },
  rack: { nums: [['Modul', 1.5, 0.1], ['Zähne', 8, 1], ['Körperhöhe mm', 6, 0.5], ['Eingriffswinkel °', 20, 1], ['Dicke mm', 5, 0.5]] },
  fingers: { nums: [['Länge mm', 60, 1], ['Zinkenbreite ca. mm', 8, 0.5], ['Zinkenlänge (Materialdicke) mm', 6, 0.5], ['Teilhöhe mm', 30, 1], ['Spiel mm', 0.1, 0.05], ['Plattendicke mm', 6, 0.5]] },
  dovetail: { nums: [['Länge mm', 60, 1], ['Anzahl Schwänze', 3, 1], ['Schwanzlänge mm', 8, 0.5], ['Teilhöhe mm', 30, 1], ['Spiel mm', 0.1, 0.05], ['Plattendicke mm', 6, 0.5]], extra: ['Winkel °', 10, 1] },
  thread: { nums: [['Nenn-Ø mm', 6, 1], ['Steigung mm (0 = Tabelle)', 0, 0.05], ['Gewindetiefe mm', 8, 0.5]], sel: ['Art', ['Innengewinde', 'Aussengewinde']] },
  tslot: { nums: [['Nutbreite mm', 6, 0.5], ['Kopfbreite mm', 11, 0.5], ['Kopfhöhe mm', 3.5, 0.1], ['Nuttiefe mm', 8, 0.5], ['Länge mm', 40, 1]] },
  tnut: { nums: [['Nutbreite mm', 8, 0.5], ['Länge mm', 20, 1], ['Dicke mm', 5, 0.5]], sel: ['Schraube', ['M3', 'M4', 'M5', 'M6', 'M8', 'M10']] },
  plate: { nums: [['Breite mm', 80, 1], ['Höhe mm', 50, 1], ['Loch-Ø mm', 5, 0.5], ['Randabstand mm', 6, 0.5], ['Eckenradius mm', 5, 0.5], ['Dicke mm', 6, 0.5]] },
  flange: { nums: [['Aussen-Ø mm', 80, 1], ['Bohrung-Ø mm', 20, 1], ['Lochkreis-Ø mm', 60, 1], ['Anzahl Löcher', 4, 1], ['Loch-Ø mm', 6, 0.5], ['Dicke mm', 6, 0.5]] }
};
function gearPts(m, z, al) {
  const r = m * z / 2, rb = r * Math.cos(al), ra = r + m, rf = Math.max(r - 1.25 * m, 0.2 * m), r0 = Math.max(rb, rf), N = 7;
  const inv = a => Math.tan(a) - a;
  const th = rho => Math.max(0.01, Math.PI / (2 * z) + inv(al) - inv(Math.acos(Math.min(1, rb / rho))));
  const P = (rho, a) => [rho * Math.cos(a), rho * Math.sin(a)], out = [];
  for (let i = 0; i < z; i++) {
    const c = 2 * Math.PI * i / z;
    if (rf < rb) out.push(P(rf, c - th(rb)));
    for (let k = 0; k <= N; k++) { const rho = r0 + (ra - r0) * k / N; out.push(P(rho, c - th(rho))); }
    out.push(P(ra, c));
    for (let k = N; k >= 0; k--) { const rho = r0 + (ra - r0) * k / N; out.push(P(rho, c + th(rho))); }
    if (rf < rb) out.push(P(rf, c + th(rb)));
    out.push(P(rf, c + Math.PI / z));
  }
  return out;
}
function jointPts(L, p, len, H, s, hrF, htF, pinRoot, pinTip, tails) {
  // tails: Zinken am oberen Rand auf geraden Feldern (true) oder auf ungeraden Feldern (false), gegen den Uhrzeigersinn
  const n = Math.round(L / p), pts = [[0, 0], [L, 0], [L, H]], cl = x => Math.max(0, Math.min(L, x));
  for (let i = n - 1; i >= 0; i--) {
    if ((i % 2 === 0) !== tails) continue;
    const cx = (i + 0.5) * p, hr = tails ? hrF : pinRoot, ht = tails ? htF : pinTip;
    pts.push([cl(cx + hr - s / 2), H], [cl(cx + ht - s / 2), H + len], [cl(cx - ht + s / 2), H + len], [cl(cx - hr + s / 2), H]);
  }
  pts.push([0, H]);
  return pts;
}
function partsBuild() {
  const kind = $('#dPtKind').value, cfg = PT[kind], v = [...$$('#dPtNums input')].map(e => parseFloat(e.value)), sel = $('#dPtSel').value;
  const n = (i, lo, hi, def) => { const x = v[i]; return isFinite(x) ? Math.max(lo, Math.min(hi, x)) : def; };
  const out = [], inf = [], ell = (cx, cy, d, op, depth) => ({ type: 'ellipse', cx, cy, rx: r3(d / 2), ry: r3(d / 2), op, depth });
  const poly = (pts, op, depth) => ({ type: 'polygon', pts: pts.map(q => [r3(q[0]), r3(q[1])]), op, depth });
  let note = '';
  if (kind === 'gear') {
    const m = n(0, 0.2, 10, 1.5), z = Math.round(n(1, 6, 200, 20)), al = n(2, 10, 30, 20) * Math.PI / 180, bd = n(3, 0, 1e4, 6), t = n(4, 0.1, 100, 5);
    out.push(poly(gearPts(m, z, al), 'outside', t));
    if (bd > 0) out.push(ell(0, 0, bd, bd > 12 ? 'inside' : 'helix', t));
    note = 'Zahnrad m ' + m + ', z ' + z + ': Teilkreis Ø ' + r3(m * z) + ', Aussen-Ø ' + r3(m * (z + 2)) + ', Fuss-Ø ' + r3(m * (z - 2.5)) + ' mm' + (z < 17 ? ' (z < 17: Unterschnitt, nicht korrigiert)' : '');
  } else if (kind === 'rack') {
    const m = n(0, 0.2, 10, 1.5), nz = Math.round(n(1, 2, 100, 8)), B = n(2, 1, 100, 6), al = n(3, 10, 30, 20) * Math.PI / 180, t = n(4, 0.1, 100, 5), p = Math.PI * m, tn = Math.tan(al);
    const hb = p / 4 + 1.25 * m * tn, ht = Math.max(0.05, p / 4 - m * tn), pts = [[0, 0], [nz * p, 0], [nz * p, B]];
    for (let i = nz - 1; i >= 0; i--) { const cx = (i + 0.5) * p; pts.push([cx + hb, B], [cx + ht, B + 2.25 * m], [cx - ht, B + 2.25 * m], [cx - hb, B]); }
    out.push(poly(pts, 'outside', t));
    note = 'Zahnstange m ' + m + ', Teilung ' + r3(p) + ' mm, Länge ' + r3(nz * p) + ' mm';
  } else if (kind === 'fingers' || kind === 'dovetail') {
    const L = n(0, 10, 1000, 60), len = n(2, 1, 100, kind === 'fingers' ? 6 : 8), H = n(3, 5, 500, 30), s = n(4, 0, 1, 0.1), t = n(5, 0.1, 100, 6);
    let p, hr, ht, pr, pt, nt;
    if (kind === 'fingers') { const k = Math.max(3, 2 * Math.round((L / n(1, 2, 200, 8) - 1) / 2) + 1); p = L / k; hr = ht = p / 2; pr = pt = p / 2; nt = (k + 1) / 2; }
    else { nt = Math.round(n(1, 2, 20, 3)); p = L / (2 * nt - 1); const a = Math.max(0, Math.min(25, n(6, 0, 25, 10))) * Math.PI / 180; ht = p / 2; hr = Math.max(0.3, p / 2 - len * Math.tan(a)); pr = p - ht; pt = p - hr; }
    const A = jointPts(L, p, len, H, s, hr, ht, pr, pt, true), B = jointPts(L, p, len, H, s, hr, ht, pr, pt, false).map(q => [q[0], q[1] + H + len + 8]);
    out.push(poly(A, 'outside', t), poly(B, 'outside', t));
    note = (kind === 'fingers' ? 'Fingerzinken: ' : 'Schwalbenschwanz: ') + nt + ' Zinken/Schwänze, Teilung ' + r3(p) + ' mm. Teil unten hat Zinken auf den äusseren Feldern, Teil oben dazwischen. Spiel gilt pro Fuge.';
  } else if (kind === 'thread') {
    const D = n(0, 2, 60, 6), P = v[1] > 0 ? v[1] : (STEIG[Math.round(D)] || Math.max(0.2, D / 8)), d = n(2, 0.5, 100, 8), ext = sel === 'Aussengewinde';
    if (!ext) { const core = r3(D - 1.0825 * P); out.push(ell(0, 0, core, 'helix', d + 0.5)); }
    const th = ell(0, 0, D, 'thread', d); th.pitch = P; if (ext) th.ext = true; out.push(th);
    note = (ext ? 'Aussengewinde M' : 'Innengewinde M') + D + ' × ' + P + ' (Rechtsgewinde)' + (ext ? ': Bolzen Ø ' + D + ' vorher drehen oder fräsen.' : ': Kernloch Ø ' + r3(D - 1.0825 * P) + ' wird mitgefräst.') + ' Gewindefräser nötig, Fräser-Ø im Menü einstellen.';
  } else if (kind === 'tslot') {
    const a = n(0, 2, 50, 6), b = Math.max(a + 1, n(1, 3, 80, 11)), hk = n(2, 0.5, 50, 3.5), dp = n(3, 1, 100, 8), L = n(4, 5, 1000, 40);
    out.push({ type: 'rect', x: -L / 2, y: -a / 2, w: L, h: a, r: 0, op: 'pocket', depth: dp });
    out.push({ type: 'rect', x: -L / 2, y: -b / 2, w: L, h: b, r: 0, op: 'none', depth: hk });
    note = 'T-Nut: Hals ' + a + ' mm breit, ' + dp + ' mm tief wird gefräst. Den Hinterschnitt (Kopf ' + b + ' mm, ' + hk + ' mm hoch, strichlierte Hilfslinie) fräst du mit einem T-Nutenfräser nach.';
  } else if (kind === 'tnut') {
    const a = n(0, 3, 50, 8), L = n(1, 5, 500, 20), t = n(2, 0.5, 50, 5), sd = parseFloat(sel.slice(1)), core = NORM.core[sel] || 5;
    out.push({ type: 'rect', x: -(a - 0.2) / 2, y: -L / 2, w: r3(a - 0.2), h: L, r: 0.5, op: 'outside', depth: t }, ell(0, 0, core, 'helix', t + 0.5));
    note = 'Nutenstein ' + r3(a - 0.2) + ' × ' + L + ' × ' + t + ' mm mit Kernloch Ø ' + core + ' für ' + sel + ' (Gewinde von Hand oder mit Gewindefräser).';
  } else if (kind === 'plate') {
    const W = n(0, 5, 1000, 80), Hh = n(1, 5, 1000, 50), d = n(2, 1, 50, 5), e = n(3, d / 2 + 0.5, 100, 6), r = n(4, 0, Math.min(W, Hh) / 2, 5), t = n(5, 0.1, 100, 6);
    out.push({ type: 'rect', x: -W / 2, y: -Hh / 2, w: W, h: Hh, r: r3(r), op: 'outside', depth: t });
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([sx, sy]) => out.push(ell(sx * (W / 2 - e), sy * (Hh / 2 - e), d, 'helix', t)));
    note = 'Platte ' + W + ' × ' + Hh + ' × ' + t + ' mm, 4 Löcher Ø ' + d + ' mm, ' + e + ' mm vom Rand (Lochmitte)';
  } else if (kind === 'flange') {
    const OD = n(0, 5, 1000, 80), bd = n(1, 0, 1000, 20), pcd = n(2, 2, 1000, 60), k = Math.round(n(3, 0, 64, 4)), d = n(4, 1, 100, 6), t = n(5, 0.1, 100, 6);
    out.push(ell(0, 0, OD, 'outside', t));
    if (bd > 0) out.push(ell(0, 0, bd, bd > 12 ? 'inside' : 'helix', t));
    for (let i = 0; i < k; i++) { const a = 2 * Math.PI * i / k + Math.PI / 4 * 0; out.push(ell(r3(pcd / 2 * Math.cos(a)), r3(pcd / 2 * Math.sin(a)), d, 'helix', t)); }
    note = 'Flansch Ø ' + OD + ', Bohrung Ø ' + bd + ', ' + k + ' Löcher Ø ' + d + ' auf Lochkreis Ø ' + pcd + ' mm' + (pcd / 2 + d / 2 > OD / 2 ? ' (Achtung: Löcher ragen über den Rand)' : '');
  }
  return { shapes: out, info: note };
}
function partsSync() {
  const kind = $('#dPtKind').value, cfg = PT[kind], rows = [...$$('#dPtNums label')];
  if ($('#dPtNums').dataset.kind !== kind) {
    $('#dPtNums').dataset.kind = kind;
    const all = cfg.nums.concat(cfg.extra ? [cfg.extra] : []);
    rows.forEach((l, i) => { const d = all[i]; l.classList.toggle('hidden', !d); if (d) { l.querySelector('span').textContent = d[0]; const e = l.querySelector('input'); e.value = d[1]; e.step = d[2]; } });
    $('#dPtSelW').classList.toggle('hidden', !cfg.sel);
    if (cfg.sel) { $('#dPtSelL').textContent = cfg.sel[0]; $('#dPtSel').innerHTML = cfg.sel[1].map(o => '<option>' + o + '</option>').join(''); if (kind === 'tnut') $('#dPtSel').value = 'M6'; }
  }
  try { $('#dPtInfo').textContent = partsBuild().info; } catch (e) { $('#dPtInfo').textContent = ''; }
}
$('#dPtKind').addEventListener('change', partsSync); $('#dPtSel').addEventListener('change', partsSync);
$('#dPtNums').addEventListener('input', partsSync);
$('#dPtAdd').onclick = () => {
  const r = partsBuild(), m = mach(); if (!r.shapes.length) return;
  const g = { x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9 };
  r.shapes.forEach(s => { const b = bbox(s); g.x0 = Math.min(g.x0, b[0]); g.y0 = Math.min(g.y0, b[1]); g.x1 = Math.max(g.x1, b[2]); g.y1 = Math.max(g.y1, b[3]); });
  const dx = m.x / 2 - (g.x0 + g.x1) / 2, dy = m.y / 2 - (g.y0 + g.y1) / 2;
  pushUndo();
  r.shapes.forEach(s => { moveShape(s, dx, dy); if ('cx' in s) { s.cx = r3(s.cx); s.cy = r3(s.cy); } if ('x' in s) { s.x = r3(s.x); s.y = r3(s.y); } if (s.pts) s.pts = s.pts.map(q => [r3(q[0]), r3(q[1])]); });
  // Löcher/Kerben gehören zum Teil davor: Folgeformen hängen an der ersten Form, die ein Teil ist (outside / pocket)
  let host = null;
  r.shapes.forEach((s, i) => {
    if (i === 0 || s.op === 'outside') { host = s; s.uid = newUid(); }
    else if (host) s.parent = host.uid;
    D.shapes.push(s);
  });
  D.sel = D.shapes.length - r.shapes.length; D.area = false; setTool('select'); changed(); renderProps();
  C.toast('Eingefügt: ' + r.info.slice(0, 120));
};
partsSync();

// ------------------------------------------------------------------ Bearbeiten: Kopieren, Spiegeln, Ausrichten, Boolesche Operationen, Versatz, Ecken
const edMsg = (t, err) => { const e = $('#dEdMsg'); e.textContent = t || ''; e.style.color = err ? '#ff8b8b' : ''; if (t) C.toast(t, !!err); };
function fillRef() {
  const sel = $('#dEdRef'), old = sel.value, cur = D.shapes[D.sel];
  sel.innerHTML = '<option value="">– keine (Tischmitte) –</option>';
  D.shapes.forEach((s, i) => {
    if (s === cur) return;
    if (!s.uid) s.uid = newUid();
    const o = document.createElement('option'); o.value = s.uid; o.textContent = layerName(s, i); sel.appendChild(o);
  });
  if ([...sel.options].some(o => o.value === old)) sel.value = old;
}
$('#dEdRef').addEventListener('focus', fillRef); $('#dEdRef').addEventListener('mousedown', fillRef);
const refShape = () => { const v = $('#dEdRef').value; return v ? D.shapes.find(s => s.uid === v) : null; };
const selOrWarn = () => { const s = D.shapes[D.sel]; if (!s) { edMsg('Zuerst eine Form anklicken', true); return null; } return s; };
const bboxC = b => [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
// Transformation einer Form: {k:'move',dx,dy} | {k:'rot',a,cx,cy} | {k:'mir',ax:'v'|'h',pos}
function applyTf(s, tf) {
  const P = ([x, y]) => {
    if (tf.k === 'move') return [x + tf.dx, y + tf.dy];
    if (tf.k === 'rot') { const a = tf.a * Math.PI / 180, c = Math.cos(a), sn = Math.sin(a); return [tf.cx + (x - tf.cx) * c - (y - tf.cy) * sn, tf.cy + (x - tf.cx) * sn + (y - tf.cy) * c]; }
    return tf.ax === 'v' ? [2 * tf.pos - x, y] : [x, 2 * tf.pos - y];
  };
  if (s.type === 'rect' || s.type === 'solid') {
    const [cx, cy] = P([s.x + s.w / 2, s.y + s.h / 2]); s.x = r3(cx - s.w / 2); s.y = r3(cy - s.h / 2);
    if (tf.k === 'rot') s.rot = r3((((s.rot || 0) + tf.a) % 360 + 360) % 360);
    if (tf.k === 'mir') { if (s.rot) s.rot = r3((360 - s.rot) % 360); if (s.dir) { const m = tf.ax === 'v' ? { 'x+': 'x-', 'x-': 'x+' } : { 'y+': 'y-', 'y-': 'y+' }; s.dir = m[s.dir] || s.dir; } }
  } else if (s.type === 'ellipse') {
    const [cx, cy] = P([s.cx, s.cy]); s.cx = r3(cx); s.cy = r3(cy);
    if (tf.k === 'rot') s.rot = r3((((s.rot || 0) + tf.a) % 360 + 360) % 360);
    if (tf.k === 'mir' && s.rot) s.rot = r3((360 - s.rot) % 360);
  } else if (s.type === 'drill') { const [x, y] = P([s.x, s.y]); s.x = r3(x); s.y = r3(y); }
  else if (s.pts) s.pts = s.pts.map(p => P(p).map(r3));
  else if (s.type === 'text') {
    if (tf.k === 'mir') {
      if (tf.ax === 'h') return false;
      if (!s.mirror) { s.mirror = true; s.mirror_axis = r3(tf.pos); } else { s.x = r3(s.x + 2 * (tf.pos - s.mirror_axis)); s.mirror = false; delete s.mirror_axis; }
    } else { const b = textBox(s), [cx, cy] = bboxC(b), [nx, ny] = P([cx, cy]); moveShape(s, nx - cx, ny - cy); }
  }
  return true;
}
// Gruppe = Form + zugehörige Löcher/Abfräsungen; Kopie bekommt neue Kennungen
function cloneGroup(i) {
  const idx = [i, ...kidIdx(D.shapes[i].uid).filter(k => k !== i)], map = {};
  const host = D.shapes[i]; if (!host.uid) host.uid = newUid();
  const cp = idx.map(k => { const c = clone(D.shapes[k]); delete c.grp; if (c.uid) { const nu = newUid(); map[c.uid] = nu; c.uid = nu; } return c; });
  cp.forEach((c, n) => { if (c.parent && map[c.parent]) c.parent = map[c.parent]; else if (n > 0) c.parent = map[host.uid]; });
  if (!cp[0].uid) { cp[0].uid = newUid(); map[host.uid] = cp[0].uid; cp.forEach((c, n) => { if (n > 0) c.parent = cp[0].uid; }); }
  return cp;
}
function tfGroup(arr, tf) { let ok = true; arr.forEach(s => { if (applyTf(s, tf) === false) ok = false; }); return ok; }
function groupBox(i) {
  const idx = [i, ...kidIdx(D.shapes[i].uid)], b = [1e9, 1e9, -1e9, -1e9];
  idx.forEach(k => { const q = bbox(D.shapes[k]); b[0] = Math.min(b[0], q[0]); b[1] = Math.min(b[1], q[1]); b[2] = Math.max(b[2], q[2]); b[3] = Math.max(b[3], q[3]); });
  return b;
}
$('#dEdArr').onclick = () => {
  const s = selOrWarn(); if (!s) return;
  const host = D.shapes[D.shapes.indexOf(hostOfSel())] ? hostOfSel() : s, hi = D.shapes.indexOf(host);
  const nx = Math.max(1, Math.round(+$('#dEdNx').value || 1)), ny = Math.max(1, Math.round(+$('#dEdNy').value || 1)), dx = +$('#dEdDx').value || 0, dy = +$('#dEdDy').value || 0;
  if (nx * ny > 400) return edMsg('Zu viele Kopien (max. 400)', true);
  if (nx * ny < 2) return edMsg('Spalten × Zeilen muss mindestens 2 sein', true);
  pushUndo(); let n = 0;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    if (!i && !j) continue;
    const g = cloneGroup(hi); tfGroup(g, { k: 'move', dx: i * dx, dy: j * dy }); g.forEach(c => D.shapes.push(c)); n++;
  }
  D.sel = D.shapes.length - 1; changed(); renderProps(); edMsg(n + ' Kopien erzeugt');
};
$('#dEdPol').onclick = () => {
  const s = selOrWarn(); if (!s) return;
  const host = hostOfSel(), hi = D.shapes.indexOf(host), n = Math.max(2, Math.round(+$('#dEdPn').value || 2)), tot = +$('#dEdPa').value || 360, m = mach();
  let c;
  const mode = $('#dEdPc').value, rf = refShape();
  if (mode === 'ref') { if (!rf) return edMsg('Referenzform wählen (Mittelpunkt des Kreises)', true); c = bboxC(groupBox(D.shapes.indexOf(rf))); }
  else if (mode === 'table') c = [m.x / 2, m.y / 2]; else c = [+$('#dEdPx').value || 0, +$('#dEdPy').value || 0];
  const step = Math.abs(tot) >= 360 ? tot / n : tot / (n - 1);
  pushUndo();
  for (let i = 1; i < n; i++) {
    const g = cloneGroup(hi), a = step * i;
    if ($('#dEdPr').checked) tfGroup(g, { k: 'rot', a, cx: c[0], cy: c[1] });
    else { const bb = groupBox(hi), [mx, my] = bboxC(bb), ar = a * Math.PI / 180, nx = c[0] + (mx - c[0]) * Math.cos(ar) - (my - c[1]) * Math.sin(ar), ny = c[1] + (mx - c[0]) * Math.sin(ar) + (my - c[1]) * Math.cos(ar); tfGroup(g, { k: 'move', dx: nx - mx, dy: ny - my }); }
    g.forEach(q => D.shapes.push(q));
  }
  D.sel = D.shapes.length - 1; changed(); renderProps(); edMsg((n - 1) + ' Kopien im Kreis erzeugt');
};
$('#dEdMir').onclick = () => {
  const s = selOrWarn(); if (!s) return;
  const host = hostOfSel(), hi = D.shapes.indexOf(host), ax = $('#dEdMa').value, pm = $('#dEdMp').value, m = mach(), bb = groupBox(hi);
  let pos;
  if (pm === 'edge') pos = ax === 'v' ? bb[2] : bb[3];
  else if (pm === 'self') pos = ax === 'v' ? (bb[0] + bb[2]) / 2 : (bb[1] + bb[3]) / 2;
  else if (pm === 'ref') { const rf = refShape(); if (!rf) return edMsg('Referenzform wählen', true); const rb = groupBox(D.shapes.indexOf(rf)); pos = ax === 'v' ? (rb[0] + rb[2]) / 2 : (rb[1] + rb[3]) / 2; }
  else pos = ax === 'v' ? m.x / 2 : m.y / 2;
  const keep = $('#dEdMk').checked && pm !== 'self';
  pushUndo();
  if (keep) { const g = cloneGroup(hi); if (!tfGroup(g, { k: 'mir', ax, pos })) return edMsg('Text lässt sich nur links↔rechts spiegeln', true); g.forEach(q => D.shapes.push(q)); D.sel = D.shapes.length - 1; }
  else { const idx = [hi, ...kidIdx(host.uid)]; if (!tfGroup(idx.map(k => D.shapes[k]), { k: 'mir', ax, pos })) return edMsg('Text lässt sich nur links↔rechts spiegeln', true); }
  changed(); renderProps(); edMsg('Gespiegelt');
};
$$('#tab-draw [data-al]').forEach(b => b.onclick = () => {
  const s = selOrWarn(); if (!s) return;
  const host = hostOfSel(), hi = D.shapes.indexOf(host), bb = groupBox(hi), rf = refShape(), m = mach();
  const rb = rf ? groupBox(D.shapes.indexOf(rf)) : [0, 0, m.x, m.y], k = b.dataset.al;
  let dx = 0, dy = 0;
  if (k === 'l') dx = rb[0] - bb[0]; if (k === 'r') dx = rb[2] - bb[2]; if (k === 'cx') dx = (rb[0] + rb[2]) / 2 - (bb[0] + bb[2]) / 2;
  if (k === 'b') dy = rb[1] - bb[1]; if (k === 't') dy = rb[3] - bb[3]; if (k === 'cy') dy = (rb[1] + rb[3]) / 2 - (bb[1] + bb[3]) / 2;
  pushUndo(); moveWithKids(host, dx, dy); changed(); renderProps();
});
function polyFor(s) {
  if (!['rect', 'ellipse', 'polygon'].includes(s.type)) { edMsg('Das geht nur mit Rechteck, Kreis/Ellipse und Polygon (nicht mit Text, Linie oder 3D-Körper)', true); return null; }
  return polyOf(s).pts.map(p => [p[0], p[1]]);
}
const newPoly = (src, pts) => { const o = { type: 'polygon', pts: pts.map(p => [r3(p[0]), r3(p[1])]), op: src.op || 'on', depth: src.depth }; if (src.margin) o.margin = src.margin; return o; };
async function geomCall(body) { try { return await C.api('POST', 'geom', body); } catch (e) { edMsg(e.message, true); return null; } }
async function boolOp(op) {
  const a = selOrWarn(); if (!a) return; const b = refShape(); if (!b) return edMsg('Zuerst eine Referenzform wählen (zweite Form)', true);
  const pa = polyFor(a), pb = polyFor(b); if (!pa || !pb) return;
  const r = await geomCall({ op, a: pa, b: pb }); if (!r) return;
  if (!r.rings.length) return edMsg('Das Ergebnis ist leer', true);
  pushUndo();
  const ia = D.shapes.indexOf(a), ib = D.shapes.indexOf(b), kids = (a.uid ? kidIdx(a.uid) : []).filter(k => k !== ia && k !== ib).map(k => D.shapes[k]);
  let holes = 0;
  const res = r.rings.map(g => { const o = newPoly(a, g.pts); if (g.hole) { o.op = 'inside'; o.hole = true; holes++; } return o; });
  const first = res.find((o, n) => !r.rings[n].hole) || res[0]; first.uid = newUid();
  res.forEach(o => { if (o !== first) o.parent = first.uid; });
  kids.forEach(k => { k.parent = first.uid; });
  if ($('#dEdDel').checked) { const drop = new Set([a, b]); D.shapes = D.shapes.filter(s => !drop.has(s)); }
  res.forEach(o => D.shapes.push(o));
  D.sel = D.shapes.indexOf(first); changed(); renderProps();
  edMsg(res.length + (res.length > 1 ? ' Formen erzeugt' : ' Form erzeugt') + (holes ? ' (Loch als Innenkontur)' : ''));
}
$('#dEdU').onclick = () => boolOp('union'); $('#dEdD').onclick = () => boolOp('diff'); $('#dEdI').onclick = () => boolOp('inter');
$('#dEdOff').onclick = async () => {
  const s = selOrWarn(); if (!s) return; const p = polyFor(s); if (!p) return;
  const r = await geomCall({ op: 'offset', a: p, d: +$('#dEdOf').value || 0 }); if (!r) return;
  pushUndo(); const o = newPoly(s, r.rings[0].pts); if (s.parent) o.parent = s.parent; D.shapes.push(o); D.sel = D.shapes.length - 1; changed(); renderProps(); edMsg('Versatz-Form erzeugt');
};
async function cornerOp(mode) {
  const s = selOrWarn(); if (!s) return; const p = polyFor(s); if (!p) return;
  if (s.type === 'ellipse') return edMsg('Ein Kreis hat keine Ecken', true);
  const r = await geomCall({ op: mode, a: p, d: +$('#dEdCr').value || 1 }); if (!r) return;
  pushUndo();
  const keep = { uid: s.uid, parent: s.parent, op: s.op, depth: s.depth, margin: s.margin, name: s.name };
  Object.keys(s).forEach(k => delete s[k]);
  Object.assign(s, { type: 'polygon', pts: r.rings[0].pts.map(q => [r3(q[0]), r3(q[1])]) }); Object.keys(keep).forEach(k => { if (keep[k] !== undefined) s[k] = keep[k]; });
  changed(); renderProps(); edMsg(mode === 'round' ? 'Ecken gerundet' : 'Ecken gefast');
}
$('#dEdRound').onclick = () => cornerOp('round'); $('#dEdCham').onclick = () => cornerOp('chamfer');

// Bilder-Auswahl der 3D-Formen
(() => {
  const grid = $('#dSolidGrid'); if (!grid) return;
  SOLIDS.filter(o => o[0] !== 'heightimg').forEach(([k, t], i, arr) => {
    if (k === 'dome') { const sep = document.createElement('div'); sep.className = 'sgsep'; sep.textContent = 'Erhaben (Material rundherum wird abgetragen)'; grid.appendChild(sep); }
    if (i === 0) { const sep = document.createElement('div'); sep.className = 'sgsep'; sep.textContent = 'Bohren / Abfräsen (kommt in die Mitte der gewählten Form)'; grid.appendChild(sep); }
    if (k === 'sphere') { const sep = document.createElement('div'); sep.className = 'sgsep'; sep.textContent = 'Vertieft'; grid.appendChild(sep); }
    const b = document.createElement('button'); b.type = 'button'; b.className = 'sg'; b.dataset.k = k; b.title = t; b.innerHTML = solidSvg(k, 34) + '<span>' + t + '</span>';
    b.onclick = () => {
      $('#dSolid').value = k; grid.querySelectorAll('.sg').forEach(e => e.classList.toggle('on', e === b));
      if (k === 'bore') { $('#dSoW').value = 8; $('#dSoH').value = 8; $('#dSoD').value = 5; }
      if (k === 'cutout') { $('#dSoW').value = 15; $('#dSoH').value = 10; $('#dSoD').value = 3; }
      if (k === 'cube') { $('#dSoW').value = 25; $('#dSoH').value = 25; $('#dSoD').value = 25; }
      $('#dSoAdd').textContent = t + ' einfügen';
    };
    grid.appendChild(b);
  });
})();
$('#dHeightImg').onchange = async ev => {
  const f = ev.target.files[0]; ev.target.value = ''; if (!f) return;
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(f); });
    const k = Math.min(1, 160 / Math.max(img.width, img.height)), iw = Math.max(2, Math.round(img.width * k)), ih = Math.max(2, Math.round(img.height * k));
    const cv = document.createElement('canvas'); cv.width = iw; cv.height = ih; const c2 = cv.getContext('2d'); c2.drawImage(img, 0, 0, iw, ih);
    const px = c2.getImageData(0, 0, iw, ih).data, g = new Uint8Array(iw * ih);
    for (let i = 0; i < iw * ih; i++) g[i] = Math.round(0.299 * px[4 * i] + 0.587 * px[4 * i + 1] + 0.114 * px[4 * i + 2]);
    let bin = ''; g.forEach(v => { bin += String.fromCharCode(v); });
    const m = mach(), w = Math.min(60, m.x * 0.8), h = r3(w * ih / iw);
    addShape({ type: 'solid', kind: 'heightimg', x: r3(m.x / 2 - w / 2), y: r3(m.y / 2 - h / 2), w: r3(w), h, data: btoa(bin), iw, ih, invert: false });
    D.shapes[D.sel].depth = Math.min(3, C.getSettings().depth || 1); changed(); renderProps();
    C.toast('Höhenbild eingefügt (' + iw + '×' + ih + ' Punkte). Hell = hoch, dunkel = tief.');
  } catch (e) { C.toast('Bild konnte nicht gelesen werden', true); }
};
$('#dPocketSel').onclick = () => {
  const s = D.shapes[D.sel];
  if (!s) return C.toast('Erst eine Form markieren', true);
  if (!['rect', 'circle', 'ellipse', 'polygon'].includes(s.type)) return C.toast('Ausfräsen geht nur bei geschlossenen Formen (Rechteck, Kreis, Ellipse, Polygon)', true);
  pushUndo(); s.op = 'pocket'; changed(); renderProps();
  setTimeout(() => { const g = $('#dGo'); if (g && !g.disabled) g.click(); }, 60);
};
$('#dAreaAll').onclick = () => {
  const m = mach(), ex = D.shapes.findIndex(s => s.type === 'rect' && s.op === 'pocket' && !s.rot && Math.abs(s.x) < 0.01 && Math.abs(s.y) < 0.01 && Math.abs(s.w - m.x) < 0.01 && Math.abs(s.h - m.y) < 0.01);
  if (ex >= 0) { D.sel = ex; renderProps(); updateButtons(); redraw(); C.toast('Ganze Tischfläche ist schon markiert'); return; }   // keine übereinanderliegenden Kopien
  pushUndo();
  D.shapes.push({ type: 'rect', x: 0, y: 0, w: m.x, h: m.y, op: 'pocket', depth: C.getSettings().depth || 1 }); D.sel = D.shapes.length - 1; changed();
  C.toast('Ganze Tischfläche markiert (Planfräsen)');
};
$('#dCenter').onclick = () => {
  const b = shapesBox(); if (!b) return C.toast('Die Zeichnung ist leer', true);
  const m = mach(), w = b[2] - b[0], h = b[3] - b[1];
  if (w > m.x + 0.001 || h > m.y + 0.001) C.toast('Zeichnung ist grösser als der Tisch (' + r3(w) + '×' + r3(h) + ' mm)', true);
  pushUndo();
  const dx = r3((m.x - w) / 2 - b[0]), dy = r3((m.y - h) / 2 - b[1]);
  D.shapes.forEach(s => moveShape(s, dx, dy)); changed();
};
function drawPath() {
  const s = D.path.segs, n = Math.floor(s.length / 7), zmin = Math.min(D.path.bbox[2], -0.001);
  const cols = ['#e7d28a', '#e8bf59', '#e8a73a', '#e08a2b', '#cf6a1f'];
  const g = [[], [], [], [], [], []];
  for (let i = 0; i < n; i++) {
    const o = i * 7;
    if (s[o + 6] === 0) { if (D.showRapid) g[5].push(o); continue; }
    const z = s[o + 4];
    g[z >= -0.001 ? 0 : Math.min(4, 1 + Math.floor(Math.min(1, z / zmin) * 3.999))].push(o);
  }
  ctx.lineCap = 'round';
  g.forEach((arr, k) => {
    if (!arr.length) return;
    ctx.beginPath();
    arr.forEach(o => { ctx.moveTo(X(s[o]), Y(s[o + 1])); ctx.lineTo(X(s[o + 2]), Y(s[o + 3])); });
    if (k === 5) { ctx.strokeStyle = '#5c6a79'; ctx.setLineDash([3, 3]); ctx.lineWidth = 0.8; }
    else { ctx.strokeStyle = cols[k]; ctx.setLineDash([]); ctx.lineWidth = Math.max(1, Math.min(2.4, (C.getSettings().tool_dia || 1) * D.view.s)); }
    ctx.stroke();
  });
  ctx.setLineDash([]);
}

// ------------------------------------------------------------------ Änderungen / Undo
function snapshot() { return JSON.stringify({ shapes: D.shapes, sel: D.sel }); }
function pushUndo() { D.undo.push(snapshot()); if (D.undo.length > 100) D.undo.shift(); D.redo = []; updateButtons(); }
function restore(js) { const o = JSON.parse(js); D.shapes = o.shapes; D.sel = o.sel < D.shapes.length ? o.sel : -1; D.multi = []; const c = D.shapes[D.sel]; if (c && c.grp) setSel(grpMembers(c).filter(x => x !== c).concat([c])); changed(true); }
function undo() { if (!D.undo.length) return; D.redo.push(snapshot()); restore(D.undo.pop()); updateButtons(); }
function redo() { if (!D.redo.length) return; D.undo.push(snapshot()); restore(D.redo.pop()); updateButtons(); }
let saveTimer = null;
function changed(keepPath) {
  D.coll = null; D.gen = (D.gen || 0) + 1;
  setTimeout(updateTableInfo, 0); setTimeout(zoneUi, 0);
  if (!keepPath || true) { D.path = null; D.gcode = ''; $('#dLoad').disabled = true; $('#dSaveNc').disabled = true; $('#dSimBtn').disabled = true; }
  renderProps(); updateButtons(); redraw();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => C.store('cnc-draw-autosave', { shapes: D.shapes, stock: D.stock }), 400);
}
function updateButtons() {
  $('#dUndo').disabled = !D.undo.length; $('#dRedo').disabled = !D.redo.length;
  $('#dDup').disabled = $('#dDel').disabled = D.sel < 0;
  { const n = selList().length; $('#dGroup').disabled = n < 2; $('#dMerge').disabled = n < 2; $('#dUngroup').disabled = !selList().some(o => o.grp); $('#dMulti').classList.toggle('on', !!D.multiMode); }
  $('#dCount').textContent = D.shapes.length + ' Form' + (D.shapes.length === 1 ? '' : 'en');
  $('#dFinish').classList.toggle('hidden', !D.poly);
}
function fitBox(pts, w, h, on) {
  if (!on) return pts;
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const sx = (x1 - x0) > 1e-9 ? w / (x1 - x0) : 1, sy = (y1 - y0) > 1e-9 ? h / (y1 - y0) : 1, mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
  return pts.map(([x, y]) => [(x - mx) * sx, (y - my) * sy]);
}
function addShape(s) {
  pushUndo();
  s.depth = C.getSettings().depth || 1;
  { const md = +($('#dMoD') || {}).value || 0; if (md > 0 && ['rect', 'ellipse', 'polygon', 'line', 'polyline', 'drill'].includes(s.type)) s.depth = md; }
  const area = D.area && (s.type === 'rect' || s.type === 'polygon');
  if (s.type !== 'drill') s.op = area ? 'pocket' : (s.op || 'on');
  D.shapes.push(s); D.sel = D.shapes.length - 1;
  setTool('select'); changed();
  if (area) { C.toast('Fläche markiert: Fräsbahn wird berechnet …'); setTimeout(() => { const g = $('#dGo'); if (g && !g.disabled) g.click(); }, 60); }
}

// ------------------------------------------------------------------ Eigenschaften
const FIELDS = {
  rect: [['x', 'X'], ['y', 'Y'], ['w', 'Breite'], ['h', 'Höhe'], ['r', 'Eckenradius'], ['rot', 'Drehung °']],
  ellipse: [['cx', 'Mitte X'], ['cy', 'Mitte Y'], ['rx', 'Radius X'], ['ry', 'Radius Y'], ['rot', 'Drehung °']],
  text: [['x', 'X'], ['y', 'Y'], ['height', 'Schriftgrösse mm (Grossbuchstaben)']],
  drill: [['x', 'X'], ['y', 'Y']],
  solid: [['x', 'X'], ['y', 'Y'], ['w', 'Breite'], ['h', 'Länge'], ['rot', 'Drehung °']]
};
function numInput(label, key, val, step) {
  const l = document.createElement('label'); l.textContent = label;
  const i = document.createElement('input'); i.type = 'number'; i.step = step || 0.1; i.dataset.k = key; i.value = r3(val);
  l.appendChild(i); return l;
}
function renderProps() {
  try { renderLayers(); } catch (e) { /* noch nicht initialisiert */ }
  const box = $('#dProps'), s = D.shapes[D.sel], SLm = selList();
  box.innerHTML = '';
  if (SLm.length > 1) {
    const grouped = SLm.every(o => o.grp && o.grp === SLm[0].grp);
    box.innerHTML = '<div class="small"><b>' + SLm.length + ' Formen gewählt</b>' + (grouped ? ' (Gruppe)' : '') + '</div><div class="small muted">Verschieben: eine der Formen ziehen. «Gruppieren» hält sie dauerhaft zusammen, «Verschmelzen» macht daraus eine einzige Form (nur Rechtecke, Kreise, Polygone).</div>' +
      '<div class="row wrap" style="gap:6px;margin-top:6px"><button type="button" data-mg="group">Gruppieren</button><button type="button" data-mg="ungroup">Gruppe lösen</button><button type="button" data-mg="merge" class="b-ok">Verschmelzen</button></div>' +
      '<div class="row wrap" style="gap:6px;margin-top:6px;align-items:center"><label class="inl">Grösse % <input id="mgScale" type="number" value="100" min="1" max="1000" step="5" style="width:70px"></label><button type="button" data-mg="scale">Skalieren</button></div>' +
      '<div class="row wrap" style="gap:6px;margin-top:6px;align-items:center"><label class="inl">Drehen ° <input id="mgRot" type="number" value="45" step="5" style="width:70px"></label><button type="button" data-mg="rot">Drehen</button><button type="button" data-mg="r90">90°</button><button type="button" data-mg="r180">180°</button><button type="button" data-mg="r270">270°</button></div>' +
      '<div class="small muted" style="margin-top:4px">Skalieren/Drehen um die Mitte der Auswahl. Die vier Eckpunkte der Auswahl ziehen = Grösse ändern (Umschalt = frei verzerren).</div>';
    box.querySelector('[data-mg=group]').onclick = groupSel; box.querySelector('[data-mg=ungroup]').onclick = ungroupSel; box.querySelector('[data-mg=merge]').onclick = mergeSel;
    box.querySelector('[data-mg=scale]').onclick = () => scaleSel(+$('#mgScale').value); box.querySelector('[data-mg=rot]').onclick = () => rotateSel(+$('#mgRot').value);
    [90, 180, 270].forEach(a => { box.querySelector('[data-mg=r' + a + ']').onclick = () => rotateSel(a); });
    return;
  }
  if (!s) { box.innerHTML = '<div class="muted small">Keine Form ausgewählt. Wähle eine Form oder zeichne eine neue.</div>'; return; }
  if (s.type === 'text') txSync(s);
  const names = { rect: 'Rechteck', ellipse: 'Kreis / Ellipse', line: 'Linie', polyline: 'Linienzug', polygon: 'Polygon', text: 'Text', drill: 'Bohrung', solid: '3D-Form' };
  const h = document.createElement('div'); h.className = 'small'; h.innerHTML = (s.type === 'solid' ? solidSvg(s.kind, 22) + ' ' : '') + '<b>' + (s.type === 'solid' ? ((SOLIDS.find(o => o[0] === s.kind) || [0, '3D-Form'])[1]) : names[s.type]) + '</b>'; box.appendChild(h);
  const g = document.createElement('div'); g.className = 'formgrid'; box.appendChild(g);
  if (s.type === 'text') {
    const l = document.createElement('label'); l.className = 'full'; l.textContent = 'Text';
    const t = document.createElement('textarea'); t.dataset.k = 'text'; t.value = s.text || ''; t.rows = 2; l.appendChild(t); g.appendChild(l);
    const f = document.createElement('label'); f.textContent = 'Schriftart';
    const sel = document.createElement('select'); sel.dataset.k = 'font';
    (C.getFonts().length ? C.getFonts() : ['DejaVuSans']).forEach(n => { const o = document.createElement('option'); o.value = n; o.textContent = n; sel.appendChild(o); });
    sel.value = s.font || 'DejaVuSans'; f.appendChild(sel); g.appendChild(f);
    const al = document.createElement('label'); al.textContent = 'Ausrichtung';
    const as = document.createElement('select'); as.dataset.k = 'align';
    [['left', 'Links'], ['center', 'Mitte'], ['right', 'Rechts']].forEach(([v, t]) => { const o = document.createElement('option'); o.value = v; o.textContent = t; as.appendChild(o); });
    as.value = s.align || 'left'; al.appendChild(as); g.appendChild(al);
    g.appendChild(numInput('Zeichenabstand mm', 'letter_spacing', s.letter_spacing || 0));
    g.appendChild(numInput('Zeilenabstand (Faktor)', 'line_spacing_factor', s.line_spacing_factor || 1.2, 0.1));
    const st = document.createElement('div'); st.className = 'full row wrap';
    [['bold', '<b>Fett</b>'], ['italic', '<i>Kursiv</i>'], ['upper', 'VERSALIEN']].forEach(([k, t]) => { const l = document.createElement('label'); l.className = 'inl'; l.innerHTML = '<input type="checkbox" data-k="' + k + '"' + (s[k] ? ' checked' : '') + '> ' + t; st.appendChild(l); });
    g.appendChild(st);
    // Textform: gerade / Bogen oben / Bogen unten (Mitte des Textes bleibt beim Umschalten an Ort und Stelle)
    const tf = document.createElement('label'); tf.className = 'full'; tf.textContent = 'Textform';
    const tfs = document.createElement('select');
    [['straight', 'Gerade'], ['up', 'Bogen oben (aussen lesbar)'], ['down', 'Bogen unten (innen lesbar)']].forEach(([v, t]) => { const o = document.createElement('option'); o.value = v; o.textContent = t; tfs.appendChild(o); });
    tfs.value = s.arc > 0.5 ? (s.arc_dir === 'down' ? 'down' : 'up') : 'straight'; tf.appendChild(tfs); g.appendChild(tf);
    tfs.onchange = () => {
      pushUndo(); const b = textBox(s), cxm = (b[0] + b[2]) / 2, was = s.arc > 0.5, wasDown = s.arc_dir === 'down', R0 = s.arc, v = tfs.value;
      if (was) { s.y = r3(wasDown ? s.y - R0 : s.y + R0); }   // zurück auf gerade Grundlinie
      if (v === 'straight') { delete s.arc; delete s.arc_dir; }
      else { const R = was ? R0 : Math.max(10, Math.round(s.height * 4)); s.arc = R; s.arc_dir = v; s.align = 'center'; s.x = r3(was ? s.x : cxm); s.y = r3(v === 'down' ? s.y + R : s.y - R); }
      D.path = null; changed(); renderProps();
    };
    if (s.arc > 0.5) {
      const rl = document.createElement('label'); rl.className = 'full'; rl.textContent = 'Krümmung (Radius ' + s.arc + ' mm, kleiner = stärker gebogen)';
      const rg = document.createElement('input'); rg.type = 'range'; rg.min = Math.max(5, Math.round(s.height)); rg.max = 200; rg.step = 1; rg.value = Math.min(200, s.arc); rl.appendChild(rg); g.appendChild(rl);
      rg.oninput = () => { const R = +rg.value, d = R - s.arc; s.y = r3(s.arc_dir === 'down' ? s.y + d : s.y - d); s.arc = R; rl.firstChild.textContent = 'Krümmung (Radius ' + R + ' mm, kleiner = stärker gebogen)'; D.path = null; redraw(); fillProps(); };
      rg.onchange = () => { changed(); renderProps(); };
    }
    const rl2 = document.createElement('label'); rl2.className = 'full'; rl2.textContent = 'Drehung ' + Math.round(s.rot || 0) + '°';
    const rg2 = document.createElement('input'); rg2.type = 'range'; rg2.min = 0; rg2.max = 359; rg2.step = 1; rg2.value = Math.round(s.rot || 0); rl2.appendChild(rg2); g.appendChild(rl2);
    rg2.oninput = () => { rl2.firstChild.textContent = 'Drehung ' + rg2.value + '°'; };
    rg2.onchange = () => txSetRot(+rg2.value);
    const rb = document.createElement('div'); rb.className = 'full row wrap';
    [0, 90, 180, 270].forEach(d => { const b = document.createElement('button'); b.type = 'button'; b.textContent = d + '°'; if (Math.round(s.rot || 0) === d) b.classList.add('on'); b.onclick = () => txSetRot(d); rb.appendChild(b); }); g.appendChild(rb);
    const ml = document.createElement('label'); ml.className = 'inl full'; ml.innerHTML = '<input type="checkbox"' + (s.mirror ? ' checked' : '') + '> Spiegelverkehrt (links ⇄ rechts)'; g.appendChild(ml);
    ml.firstChild.onchange = () => {
      pushUndo(); const cx0 = s.arc > 0.5 ? s.x : (() => { const b = textBox(s); return (b[0] + b[2]) / 2; })();
      if (s.mirror) { delete s.mirror; delete s.mirror_axis; } else { s.mirror = true; s.mirror_axis = r3(cx0); }
      D.path = null; changed(); renderProps();
    };
    g.appendChild(numInput('Bogenradius mm (0 = gerade)', 'arc', s.arc || 0));
    const ad = document.createElement('label'); ad.textContent = 'Auf dem Bogen';
    const ads = document.createElement('select'); ads.dataset.k = 'arc_dir';
    [['up', 'Oben (aussen lesbar)'], ['down', 'Unten (innen lesbar)']].forEach(([v, t]) => { const o = document.createElement('option'); o.value = v; o.textContent = t; ads.appendChild(o); });
    ads.value = s.arc_dir || 'up'; ad.appendChild(ads); g.appendChild(ad);
    if (s.arc > 0.5) { const hn = document.createElement('div'); hn.className = 'small muted full'; hn.textContent = 'Bei Bogentext ist X/Y der Kreismittelpunkt. Die Vorschau ist angenähert, die Fräsbahn folgt exakt dem Kreis.'; g.appendChild(hn); }
  }
  if (s.type === 'ellipse') {
    [['cx', 'Mitte X', s.cx], ['cy', 'Mitte Y', s.cy]].forEach(([k, l, v]) => g.appendChild(numInput(l, k, v)));
    if (Math.abs(s.rx - s.ry) < 1e-6) g.appendChild(numInput('Durchmesser mm', 'v_d', 2 * s.rx));
    else { g.appendChild(numInput('Durchmesser X mm', 'v_dx', 2 * s.rx)); g.appendChild(numInput('Durchmesser Y mm', 'v_dy', 2 * s.ry)); }
    g.appendChild(numInput('Radius X mm', 'rx', s.rx)); g.appendChild(numInput('Radius Y mm', 'ry', s.ry)); g.appendChild(numInput('Drehung °', 'rot', s.rot || 0));
  } else if (s.type === 'line' && s.pts && s.pts.length === 2) {
    const [a, b] = s.pts, L = Math.hypot(b[0] - a[0], b[1] - a[1]), A = Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI;
    [['v_x1', 'Start X', a[0]], ['v_y1', 'Start Y', a[1]], ['v_x2', 'Ende X', b[0]], ['v_y2', 'Ende Y', b[1]], ['v_len', 'Länge mm', L], ['v_ang', 'Winkel ° (0 = nach rechts)', A]].forEach(([k, l, v]) => g.appendChild(numInput(l, k, v)));
  } else if (FIELDS[s.type]) FIELDS[s.type].forEach(([k, l]) => g.appendChild(numInput(l, k, s[k] || 0)));
  else {
    const b = bbox(s);
    [['bx', 'X', b[0]], ['by', 'Y', b[1]], ['bw', 'Breite', b[2] - b[0]], ['bh', 'Höhe', b[3] - b[1]]].forEach(([k, l, v]) => g.appendChild(numInput(l, k, v)));
  }
  if (s.type === 'solid') {
    const mkSel = (label, key, opts, val) => { const l = document.createElement('label'); l.textContent = label; const e = document.createElement('select'); e.dataset.k = key; opts.forEach(([v, t]) => { const o = document.createElement('option'); o.value = v; o.textContent = t; e.appendChild(o); }); e.value = val; l.appendChild(e); g.appendChild(l); };
    mkSel('Art', 'kind', SOLIDS.filter(o => o[0] !== 'heightimg' || s.kind === 'heightimg'), s.kind || 'sphere');
    if (SOLID_DIR4.includes(s.kind)) mkSel(s.kind === 'wedge' ? 'Höchste Seite in Richtung' : 'Gefälle nach unten in Richtung', 'dir', [['x+', 'rechts (+X)'], ['x-', 'links (−X)'], ['y+', 'hinten (+Y)'], ['y-', 'vorne (−Y)']], s.dir || 'x+');
    if (SOLID_DIR2.includes(s.kind)) mkSel(s.kind === 'roof' ? 'First (Kante oben)' : 'Verlauf', 'dir', [['x', 'in X-Richtung'], ['y', 'in Y-Richtung']], (s.dir || 'x')[0]);
    if (SOLID_RAISED.includes(s.kind)) { const ml = numInput('Freiräumen rundherum mm', 'margin', s.margin == null ? 3 : s.margin, 0.5); ml.title = 'So breit wird das Material um den Körper bis auf die Tiefe abgetragen.'; g.appendChild(ml); }
    if (s.kind === 'heightimg') {
      const l = document.createElement('label'); l.className = 'full'; l.innerHTML = '<span><input type="checkbox" data-k="invert"' + (s.invert ? ' checked' : '') + '> Hell = tief (umkehren)</span>'; g.appendChild(l);
    }
  } else if (s.type !== 'drill') {
    const l = document.createElement('label'); l.textContent = 'Bearbeitung';
    const sel = document.createElement('select'); sel.dataset.k = 'op';
    OPS.forEach(([v, t]) => { const o = document.createElement('option'); o.value = v; o.textContent = t; sel.appendChild(o); });
    sel.value = s.op || 'on'; l.appendChild(sel); g.appendChild(l);
  }
  { const tl = (C.getShopTools && C.getShopTools()) || [];   // Werkzeug aus der Bibliothek für diese Form (Werkzeugwechsel im G-Code)
    if (tl.length) {
      const l = document.createElement('label'); l.textContent = 'Werkzeug'; l.title = 'Leer = Standard aus «Fräsen». Mit verschiedenen Werkzeugen gibt es im G-Code eine Pause zum Wechseln (danach Z neu nullen).';
      const sel = document.createElement('select'); sel.dataset.k = 'tool_id';
      [['', 'Standard (Einstellungen «Fräsen»)']].concat(tl.map(t => [String(t.id), t.name + ' (Ø ' + t.dia + ')'])).forEach(([v, t]) => { const o = document.createElement('option'); o.value = v; o.textContent = t; sel.appendChild(o); });
      sel.value = s.tool_id != null && tl.some(t => String(t.id) === String(s.tool_id)) ? String(s.tool_id) : ''; l.appendChild(sel); g.appendChild(l);
    } }
  if (s.type === 'text') {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'full'; b.textContent = 'In Konturen umwandeln';
    b.title = 'Aus dem Text werden Polygone (Buchstabenumrisse, Innenflächen als Loch). Dann lassen sie sich mit anderen Formen verschmelzen oder abziehen, der Text lässt sich danach aber nicht mehr als Text ändern.';
    b.onclick = textToShapes; g.appendChild(b);
  }
  if (s.type !== 'solid' && s.op === 'clear') { const ml = numInput('Freiräumen rundherum mm', 'margin', s.margin == null ? 5 : s.margin, 0.5); ml.title = 'So breit wird das Material rund um die Form bis auf die Tiefe abgetragen. Die Form bleibt stehen.'; g.appendChild(ml); }
  if (s.type === 'ellipse' && s.op === 'thread') {
    const pl = numInput('Steigung mm', 'pitch', s.pitch == null ? 1 : s.pitch, 0.05); pl.title = 'Gewindesteigung, z. B. M6 = 1.0, M8 = 1.25. Kreis-Ø = Nenn-Ø des Gewindes. Braucht einen Gewindefräser (Fräser-Ø im Menü einstellen). Innengewinde: Kernloch vorher bohren.'; g.appendChild(pl);
    const el = document.createElement('label'); el.className = 'inl full'; el.innerHTML = '<span><input type="checkbox" data-k="ext"' + (s.ext ? ' checked' : '') + '> Aussengewinde (Bolzen)</span>'; g.appendChild(el);
  }
  if (['rect', 'ellipse', 'polygon'].includes(s.type)) {
    const ml = document.createElement('label'); ml.className = 'full'; ml.innerHTML = '<span>Material (Farbe)</span>';
    const sel = document.createElement('select'); sel.innerHTML = '<option value="">Standard</option>' + matList().map((o, i) => '<option value="' + i + '">' + o.name + '</option>').join('');
    const cur = s.mat ? matList().findIndex(o => o.hex === s.mat.hex) : -1; sel.value = cur >= 0 ? String(cur) : '';
    sel.onchange = () => setShapeMat(D.sel, sel.value === '' ? null : matList()[+sel.value]); ml.appendChild(sel); g.appendChild(ml);
  }
  g.appendChild(numInput(s.type === 'solid' ? 'Tiefe / Höhe mm' : 'Tiefe mm', 'depth', s.depth == null ? 0.3 : s.depth, 0.05));
  if (['rect', 'ellipse', 'polygon'].includes(s.type) && (s.op || 'on') !== 'none') {
    const fw = numInput('Fase / Abschrägung Breite mm (0 = aus)', 'fase', s.fase || 0, 0.1); fw.title = 'Schräge Kante rund um die Form (45° bei gleicher Tiefe). Braucht V-Stichel oder Kugelfräser für saubere Kante.'; g.appendChild(fw);
    if (s.fase > 0) {
      g.appendChild(numInput('Fase Tiefe mm', 'fase_depth', s.fase_depth == null ? s.fase : s.fase_depth, 0.1));
      const l = document.createElement('label'); l.textContent = 'Fase liegt'; const e = document.createElement('select'); e.dataset.k = 'fase_side';
      [['auto', 'automatisch'], ['out', 'ausserhalb der Kontur'], ['in', 'innerhalb der Kontur']].forEach(([v, t]) => { const o = document.createElement('option'); o.value = v; o.textContent = t; e.appendChild(o); });
      e.value = s.fase_side || 'auto'; l.appendChild(e); g.appendChild(l);
    }
  }
  if (['rect', 'ellipse', 'polygon'].includes(s.type) && ['pocket', 'inside', 'outside'].includes(s.op || 'on')) {
    const tl = numInput('Wandwinkel ° (0 = senkrecht)', 'taper', s.taper || 0, 1); tl.title = 'Schräge Wand: Tasche/Loch wird nach unten kleiner, Aussenkontur nach unten grösser. Kleine Zustellung = glattere Wand.'; g.appendChild(tl);
  }
  box.appendChild(Object.assign(document.createElement('div'), { className: 'small muted', textContent: opHelp(s) }));
  // Raster-Kopie
  const dt = document.createElement('details'); dt.innerHTML = '<summary>Als Raster kopieren</summary><div class="formgrid">' +
    '<label>Anzahl X <input id="arNx" type="number" value="3" min="1" max="50"></label><label>Anzahl Y <input id="arNy" type="number" value="1" min="1" max="50"></label>' +
    '<label>Abstand X mm <input id="arDx" type="number" value="20" step="0.5"></label><label>Abstand Y mm <input id="arDy" type="number" value="20" step="0.5"></label></div><button id="arGo">Kopien erzeugen</button>';
  box.appendChild(dt);
  $('#arGo').onclick = () => {
    const nx = Math.max(1, Math.min(50, +$('#arNx').value || 1)), ny = Math.max(1, Math.min(50, +$('#arNy').value || 1));
    const dx = +$('#arDx').value || 0, dy = +$('#arDy').value || 0;
    if (nx * ny > 400) return C.toast('Zu viele Kopien (max. 400)', true);
    pushUndo();
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) if (i || j) { const c = clone(s); moveShape(c, i * dx, j * dy); D.shapes.push(c); }
    changed();
  };
}
function opHelp(s) {
  if (s.type === 'solid') return 'Echte 3D-Form: die Bahn folgt der Oberfläche (Schruppen in Stufen, dann Schlichten). Am besten mit Kugelfräser oder V-Stichel; Werkzeugform unter «Einstellungen» wählen.';
  if (s.type === 'drill') return 'Bohrt an dieser Stelle (in Zustellschritten mit Spänebrechen).';
  return { on: 'Der Fräser fährt genau auf der Linie.', outside: 'Fräser läuft aussen um die Form (Fräserradius wird ausgeglichen). Für Ausschneiden.',
    inside: 'Fräser läuft innen an der Kante (Fräserradius ausgeglichen). Für Löcher und Ausschnitte.',
    pocket: 'Die ganze Fläche wird ausgeräumt.', clear: 'Das Material rund um die Form wird bis zur Tiefe weggefräst, die Form selbst bleibt stehen (z. B. Zahnrad, Logo).', helix: 'Für Löcher, die grösser als dein Bohrer sind: der Fräser fährt spiralförmig nach unten und räumt das Loch aus. Nur bei einem Kreis.', none: 'Wird nicht gefräst, nur zur Orientierung.' }[s.op || 'on'];
}
$('#dProps').addEventListener('change', ev => {
  const el = ev.target, k = el.dataset.k, s = D.shapes[D.sel];
  if (!s || !k) return;
  pushUndo();
  if (el.type === 'checkbox') s[k] = el.checked;
  else if (el.tagName === 'INPUT') {
    let v = parseFloat(el.value);
    if (!isFinite(v)) { renderProps(); return; }
    if (['w', 'h', 'rx', 'ry', 'height', 'bw', 'bh'].includes(k)) v = Math.max(0.1, v);
    if (k === 'depth') v = Math.max(0.001, v);
    if (k.startsWith('v_')) {
      if (s.type === 'ellipse') { if (v <= 0) { renderProps(); return; } if (k === 'v_d') { s.rx = s.ry = v / 2; } else if (k === 'v_dx') s.rx = v / 2; else s.ry = v / 2; }
      else if (s.type === 'line') {
        let [a, b] = s.pts; const L = Math.hypot(b[0] - a[0], b[1] - a[1]), A = Math.atan2(b[1] - a[1], b[0] - a[0]);
        if (k === 'v_x1') a = [v, a[1]]; else if (k === 'v_y1') a = [a[0], v]; else if (k === 'v_x2') b = [v, b[1]]; else if (k === 'v_y2') b = [b[0], v];
        else if (k === 'v_len' && v > 0) b = [a[0] + Math.cos(A) * v, a[1] + Math.sin(A) * v];
        else if (k === 'v_ang') { const r = v * Math.PI / 180; b = [a[0] + Math.cos(r) * L, a[1] + Math.sin(r) * L]; }
        s.pts = [a, b].map(p => [r3(p[0]), r3(p[1])]);
      }
      changed(); return;
    }
    if (k === 'fase' && v < 0) v = 0;
    if (k === 'taper') v = Math.max(0, Math.min(60, v));
    if (k === 'bx' || k === 'by' || k === 'bw' || k === 'bh') {
      const b = bbox(s);
      if (k === 'bx') moveShape(s, v - b[0], 0);
      if (k === 'by') moveShape(s, 0, v - b[1]);
      if (k === 'bw' && b[2] - b[0] > 1e-9) { const f = v / (b[2] - b[0]); s.pts = s.pts.map(([x, y]) => [b[0] + (x - b[0]) * f, y]); }
      if (k === 'bh' && b[3] - b[1] > 1e-9) { const f = v / (b[3] - b[1]); s.pts = s.pts.map(([x, y]) => [x, b[1] + (y - b[1]) * f]); }
    } else s[k] = v;
  } else if (k === 'dir' && s.type === 'solid' && ['groove_round', 'groove_v'].includes(s.kind)) s[k] = el.value;
  else if (k === 'fase_side' && el.value === 'auto') delete s[k];
  else if (k === 'tool_id' && !el.value) delete s[k];
  else s[k] = el.value;
  if (k === 'kind' && s.type === 'solid') { if (SOLID_DIR4.includes(s.kind)) s.dir = /^[xy][+-]$/.test(s.dir || '') ? s.dir : 'x+'; else if (SOLID_DIR2.includes(s.kind)) s.dir = (s.dir || 'x')[0]; else delete s.dir; }
  if (k === 'dir' && s.type === 'solid' && SOLID_DIR4.includes(s.kind) && el.value.length === 1) s.dir = el.value + '+';
  if (k === 'fase' || k === 'kind') { changed(); renderProps(); return; }
  changed();
});

// ------------------------------------------------------------------ Werkzeuge
function setTool(t) {
  const real = t === 'area' ? 'rect' : (t === 'areapoly' ? 'polygon' : t);   // «Fläche» = Rechteck/Polygon mit Bearbeitung «Tasche»
  D.area = t === 'area' || t === 'areapoly';
  if (D.poly && real !== D.tool) D.poly = null;
  D.tool = real; D.temp = null; if (real !== 'measure') D.meas = null;
  if (V3.on && real !== 'select' && real !== 'hand') exit3d();
  $$('#tab-draw [data-tool]').forEach(b => b.classList.toggle('on', b.dataset.tool === t));
  $('#dHint').textContent = TOOLHINT[t] || '';
  cv.style.cursor = t === 'hand' ? 'grab' : (t === 'select' ? 'default' : 'crosshair');
  updateButtons(); redraw();
}
$$('#tab-draw [data-tool]').forEach(b => b.onclick = () => setTool(b.dataset.tool));
// Paletten-Reiter: Formen / Schrift / 3D-Körper / Norm-Teile / Bild & QR / Wenden
function showPalette(p) {
  $$('#dPalTabs button').forEach(b => b.classList.toggle('on', b.dataset.p === p));
  $$('#tab-draw .ppanel').forEach(e => e.classList.toggle('hidden', e.dataset.p !== p));
  if (p === 'text') fillFonts();
  if (p === 'motive') motBuild();
  if (p === 'edit') fillRef();
}
$$('#dPalTabs button').forEach(b => b.onclick = () => showPalette(b.dataset.p));
function fillFonts() {
  const sel = $('#dTxFont'), list = C.getFonts().length ? C.getFonts() : ['DejaVuSans'];
  if (sel.options.length === list.length) return;
  const cur = sel.value || 'DejaVuSans'; sel.innerHTML = '';
  list.forEach(n => { const o = document.createElement('option'); o.value = n; o.textContent = n; sel.appendChild(o); });
  sel.value = list.includes(cur) ? cur : list[0];
}
// Schrift-Reiter zeigt die Werte des markierten Textes und ändert ihn live
let txLast = -1;
function txSync(s) {
  const set = (id, v, chk) => { const e = $(id); if (e) { if (chk) e.checked = !!v; else if (e.value !== String(v)) e.value = v; } };
  set('#dTxText', s.text || ''); if ($('#dTxFont') && [...$('#dTxFont').options].some(o => o.value === (s.font || 'DejaVuSans'))) set('#dTxFont', s.font || 'DejaVuSans');
  set('#dTxH', s.height); set('#dTxAlign', s.align || 'left'); set('#dTxOp', s.op || 'on'); set('#dTxSp', s.letter_spacing || 0); set('#dTxLs', s.line_spacing_factor || 1.2); set('#dTxArc', s.arc || 0);
  set('#dTxRot', s.rot || 0); set('#dTxB', s.bold, 1); set('#dTxI', s.italic, 1); set('#dTxU', s.upper, 1);
  if (txLast !== D.sel) { txLast = D.sel; if (typeof showPalette === 'function') showPalette('text'); }
}
function txApply(k, v) {
  const s = D.shapes[D.sel]; if (!s || s.type !== 'text') return;
  if (k === 'text' && !String(v).trim()) return;
  if (v === '' || v == null) delete s[k]; else s[k] = v;
  D.path = null; changed();
}
function txSetRot(deg) {   // Text um seine Mitte drehen
  const s = D.shapes[D.sel]; if (!s || s.type !== 'text') return;
  deg = ((Math.round(deg * 10) / 10) % 360 + 360) % 360;
  const b0 = textBox(s), c0 = [(b0[0] + b0[2]) / 2, (b0[1] + b0[3]) / 2];
  pushUndo(); if (deg) s.rot = deg; else delete s.rot;
  const b1 = textBox(s); moveShape(s, c0[0] - (b1[0] + b1[2]) / 2, c0[1] - (b1[1] + b1[3]) / 2);
  D.path = null; changed(); renderProps();
}
$('#dTxRot').addEventListener('change', () => txSetRot(+$('#dTxRot').value || 0));
$$('#dTxRotBtns [data-rot]').forEach(b => b.onclick = () => { const s = D.shapes[D.sel]; if (s && s.type === 'text') txSetRot(+b.dataset.rot); else C.toast('Zuerst einen Text anklicken', true); });
[['#dTxText', 'text', e => e.value], ['#dTxFont', 'font', e => e.value], ['#dTxH', 'height', e => Math.max(0.5, +e.value || 0.5)], ['#dTxAlign', 'align', e => e.value], ['#dTxOp', 'op', e => e.value],
 ['#dTxSp', 'letter_spacing', e => +e.value || 0], ['#dTxLs', 'line_spacing_factor', e => Math.max(0.5, +e.value || 1.2)], ['#dTxB', 'bold', e => e.checked || ''], ['#dTxI', 'italic', e => e.checked || ''], ['#dTxU', 'upper', e => e.checked || '']]
  .forEach(([id, k, f]) => { const e = $(id); if (e) e.addEventListener(e.tagName === 'TEXTAREA' || e.type === 'number' ? 'input' : 'change', () => txApply(k, f(e))); });
$('#dTxArc').addEventListener('input', () => {
  const s = D.shapes[D.sel]; if (!s || s.type !== 'text') return; const R = +$('#dTxArc').value || 0;
  if (R > 0.5 && !(s.arc > 0.5)) { const b = textBox(s); s.arc_dir = 'up'; s.align = 'center'; s.x = r3((b[0] + b[2]) / 2); s.y = r3(s.y - R); $('#dTxAlign').value = 'center'; }
  else if (R <= 0.5 && s.arc > 0.5) { s.y = r3(s.arc_dir === 'down' ? s.y - s.arc : s.y + s.arc); delete s.arc_dir; }
  else if (R > 0.5) s.y = r3(s.arc_dir === 'down' ? s.y + (R - s.arc) : s.y - (R - s.arc));
  if (R > 0.5) s.arc = R; else delete s.arc;
  D.path = null; changed(); renderProps();
});
$('#dTxAdd').onclick = () => {
  const text = $('#dTxText').value; if (!text.trim()) return C.toast('Bitte zuerst einen Text eingeben', true);
  const m = mach(), s = { type: 'text', x: 0, y: 0, text, height: Math.max(0.5, +$('#dTxH').value || 10), font: $('#dTxFont').value || 'DejaVuSans', align: $('#dTxAlign').value,
    letter_spacing: +$('#dTxSp').value || 0, line_spacing_factor: Math.max(0.5, +$('#dTxLs').value || 1.2), bold: $('#dTxB').checked, italic: $('#dTxI').checked, upper: $('#dTxU').checked, op: $('#dTxOp').value };
  const arc = +$('#dTxArc').value || 0; if (arc > 0.5) { s.arc = arc; s.arc_dir = 'up'; }
  { const rt = ((+$('#dTxRot').value || 0) % 360 + 360) % 360; if (rt) s.rot = rt; }
  ['bold', 'italic', 'upper'].forEach(k => { if (!s[k]) delete s[k]; });
  const b = textBox(s); s.x = r3(arc > 0.5 ? m.x / 2 : m.x / 2 - (b[0] + b[2]) / 2); s.y = r3(arc > 0.5 ? m.y / 2 : m.y / 2 - (b[1] + b[3]) / 2);
  D.area = false; addShape(s); D.shapes[D.sel].op = $('#dTxOp').value; changed();
};

D.osnap = C.load('cnc-draw-osnap', true) !== false; D.dims = false; D.meas = null;
function snapCands(s) {
  const out = [];
  if (s.type === 'drill') return [[s.x, s.y, 'Mitte']];
  if (s.type === 'text') return [[s.x, s.y, 'Start']];
  const g = polyOf(s); if (!g) return out;
  const pts = g.pts;
  if (s.type === 'ellipse') {
    out.push([s.cx, s.cy, 'Mitte']);
    const a = (s.rot || 0) * Math.PI / 180;
    [[1, 0], [0, 1], [-1, 0], [0, -1]].forEach(([u, v]) => { const x = s.rx * u, y = s.ry * v; out.push([s.cx + x * Math.cos(a) - y * Math.sin(a), s.cy + x * Math.sin(a) + y * Math.cos(a), 'Quadrant']); });
    return out;
  }
  const corner = s.type === 'rect' && s.r ? [] : (s.type === 'rect' ? pts.slice(0, 4) : pts);
  corner.forEach(q => out.push([q[0], q[1], 'Ecke']));
  if (s.type === 'rect' && s.r) pts.forEach((q, i) => { if (i % 9 === 0 || i % 9 === 8) out.push([q[0], q[1], 'Ecke']); });
  const n = pts.length;
  if (s.type === 'rect' || s.type === 'polygon' || s.type === 'line' || s.type === 'polyline') {
    const base = s.type === 'rect' && s.r ? pts : (s.type === 'rect' ? pts.slice(0, 4) : pts), m = base.length;
    for (let i = 0; i < (g.closed ? m : m - 1); i++) { const a = base[i], b = base[(i + 1) % m]; out.push([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 'Kantenmitte']); }
  }
  if (g.closed) { const b = bbox(s); out.push([(b[0] + b[2]) / 2, (b[1] + b[3]) / 2, 'Mitte']); }
  return out;
}
function snapPt(p, skip) {
  if (D.tool === 'measure' && D.mfree) { D.hoverKind = ''; return p; }   // Messen frei: genau der geklickte Punkt
  const tol = 10 / D.view.s;
  let best = null, bd = tol; D.hoverKind = '';
  if (D.osnap) {
    const rank = { Ecke: 0, Mitte: 0.2, Start: 0, Quadrant: 0.3, Kantenmitte: 0.45 };
    D.shapes.forEach((s, i) => {
      if (i === skip || s.hidden) return;
      snapCands(s).forEach(q => { const d = Math.hypot(q[0] - p[0], q[1] - p[1]) + (rank[q[2]] || 0) / D.view.s; if (d < bd) { bd = d; best = q; } });
    });
  }
  if (D.tool === 'measure' && D.osnap) {   // Messen: zusätzlich an Fräsbereich und Tisch (Ecken, Mitten, Rand) einrasten
    const cand = (x, y, kind, pen) => { const d = Math.hypot(x - p[0], y - p[1]) + pen / D.view.s; if (d < bd) { bd = d; best = [x, y, kind]; } };
    const rectSnap = (b, name) => {
      [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]].forEach(q => cand(q[0], q[1], name + '-Ecke', 0));
      [[(b[0] + b[2]) / 2, b[1]], [(b[0] + b[2]) / 2, b[3]], [b[0], (b[1] + b[3]) / 2], [b[2], (b[1] + b[3]) / 2]].forEach(q => cand(q[0], q[1], name + '-Mitte', 0.3));
      const x = Math.min(Math.max(p[0], b[0]), b[2]), y = Math.min(Math.max(p[1], b[1]), b[3]);   // nächster Punkt auf dem Rand
      const pts = [[x, b[1]], [x, b[3]], [b[0], y], [b[2], y]];
      let bp = null, bdd = 1e9; pts.forEach(q => { const dd = Math.hypot(q[0] - p[0], q[1] - p[1]); if (dd < bdd) { bdd = dd; bp = q; } });
      if (bp) cand(bp[0], bp[1], name + 'rand', 0.8);
    };
    const z = D.zone && D.zone.kind ? D.zone : null;
    if (z && z.kind === 'circle') {
      cand(z.x, z.y, 'Fräsbereich-Mitte', 0);
      [[1, 0], [0, 1], [-1, 0], [0, -1]].forEach(([u, v]) => cand(z.x + u * z.w / 2, z.y + v * z.w / 2, 'Fräsrand', 0.3));
      const dd = Math.hypot(p[0] - z.x, p[1] - z.y); if (dd > 1e-6) cand(z.x + (p[0] - z.x) / dd * z.w / 2, z.y + (p[1] - z.y) / dd * z.w / 2, 'Fräsrand', 0.8);
    } else if (z) rectSnap(zoneBox(z), 'Fräs');
    const m = mach(); if (m && m.x && m.y) rectSnap([0, 0, m.x, m.y], 'Tisch');
  }
  if (best) { D.hoverKind = best[2]; return [best[0], best[1]]; }
  if (D.snap > 0 && D.tool !== 'measure') return [Math.round(p[0] / D.snap) * D.snap, Math.round(p[1] / D.snap) * D.snap];
  return p;
}
function evPt(ev) { const r = cv.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top]; }
const ptrs = new Map();
let pinch = null;

cv.addEventListener('pointerdown', ev => {
  ev.preventDefault();
  try { cv.setPointerCapture(ev.pointerId); } catch (e) { /* ignorieren */ }
  const sp = evPt(ev); ptrs.set(ev.pointerId, sp);
  if (ptrs.size === 2) {                       // Zwei Finger: zoomen/schieben
    D.drag = null; D.temp = null;
    const [a, b] = [...ptrs.values()];
    pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), mx: (a[0] + b[0]) / 2, my: (a[1] + b[1]) / 2 };
    return;
  }
  if (ptrs.size > 2) return;
  const raw = [wx(sp[0]), wy(sp[1])], tol = (D.touch ? 18 : 8) / D.view.s;
  const t = D.tool;
  if (ev.button === 2) {                      // rechte Maustaste: schieben, ohne Bewegung = Kontextmenü
    if (D.poly && D.poly.pts.length >= (D.tool === 'polygon' ? 3 : 2)) { finishPoly(); return; }
    D.drag = { mode: 'pan', sx: sp[0], sy: sp[1], ox: D.view.ox, oy: D.view.oy, rc: true, cx: ev.clientX, cy: ev.clientY, raw }; cv.style.cursor = 'grabbing'; return;
  }
  if (ev.button === 1 || t === 'hand') { D.drag = { mode: 'pan', sx: sp[0], sy: sp[1], ox: D.view.ox, oy: D.view.oy }; cv.style.cursor = 'grabbing'; return; }
  if (t === 'select') {
    const SL0 = selList(), s = SL0.length === 1 ? SL0[0] : null, addMode = ev.shiftKey || ev.ctrlKey || ev.metaKey || D.multiMode;
    if (s && !s.locked && !s.hidden) {
      const h = handlesOf(s).find(h => Math.abs(X(h.x) - sp[0]) <= (D.touch ? 22 : 9) && Math.abs(Y(h.y) - sp[1]) <= (D.touch ? 22 : 9));
      if (h) { pushUndo(); D.drag = { mode: 'handle', id: h.id, orig: clone(s) }; return; }
    }
    if (SL0.length > 1) {   // Eckpunkte der Mehrfachauswahl: Grösse ändern
      const gb = listBox(SL0), hs = D.touch ? 22 : 10, cs = [[gb[0], gb[1], gb[2], gb[3]], [gb[2], gb[1], gb[0], gb[3]], [gb[2], gb[3], gb[0], gb[1]], [gb[0], gb[3], gb[2], gb[1]]];
      const c = cs.find(q => Math.abs(X(q[0]) - sp[0]) <= hs && Math.abs(Y(q[1]) - sp[1]) <= hs);
      if (c) { pushUndo(); D.drag = { mode: 'gscale', ax: c[2], ay: c[3], hx: c[0], hy: c[1], items: withKids(SL0).map(o => [o, clone(o)]) }; return; }
    }
    let idx = -1;
    for (let i = D.shapes.length - 1; i >= 0; i--) if (!D.shapes[i].hidden && !D.shapes[i].locked && hit(D.shapes[i], raw, tol)) { idx = i; break; }
    if (idx >= 0) {
      const hs = D.shapes[idx], mem = grpMembers(hs).filter(o => o !== hs).concat([hs]), cur = selList();
      if (addMode) {   // Umschalt/Strg-Klick oder «Mehrfach»: zur Auswahl hinzufügen bzw. entfernen
        setSel(cur.includes(hs) ? cur.filter(o => !mem.includes(o)) : cur.filter(o => !mem.includes(o)).concat(mem));
        renderProps(); updateButtons(); redraw(); return;
      }
      if (cur.length > 1 && cur.includes(hs)) D.sel = idx; else setSel(mem);
      renderProps(); updateButtons();
      const sl = selList();
      if (sl.length > 1) D.drag = { mode: 'mmove', start: raw, items: withKids(sl).map(o => [o, clone(o)]), pushed: false };
      else D.drag = { mode: 'move', start: raw, orig: clone(D.shapes[idx]), pushed: false };
    } else if (addMode) { D.drag = { mode: 'marquee', a: raw, b: raw, base: ev.shiftKey || ev.ctrlKey || ev.metaKey ? SL0 : [] }; }
    else { setSel([]); renderProps(); updateButtons(); D.drag = { mode: 'pan', sx: sp[0], sy: sp[1], ox: D.view.ox, oy: D.view.oy }; }
    redraw(); return;
  }
  const p = snapPt(raw, -1);
  if (t === 'measure') { if (!D.meas || D.meas.b) D.meas = { a: [p[0], p[1]], b: null }; else D.meas.b = [p[0], p[1]]; redraw(); return; }
  if (t === 'drill') { addShape({ type: 'drill', x: r3(p[0]), y: r3(p[1]) }); return; }
  if (t === 'text') { addShape({ type: 'text', x: r3(p[0]), y: r3(p[1]), text: 'Text', height: 10, font: 'DejaVuSans', align: 'left', letter_spacing: 0 }); setTimeout(() => { const e = $('#dProps textarea'); if (e) { e.focus(); e.select(); } }, 50); return; }
  if (t === 'polygon' || t === 'polyline') {
    if (!D.poly) D.poly = { pts: [[p[0], p[1]]], closed: t === 'polygon' };
    else {
      const f = D.poly.pts[0];
      if (t === 'polygon' && D.poly.pts.length >= 3 && Math.hypot(X(f[0]) - sp[0], Y(f[1]) - sp[1]) < 12) { finishPoly(); return; }
      const l = D.poly.pts[D.poly.pts.length - 1];
      if (Math.hypot(l[0] - p[0], l[1] - p[1]) > 1e-6) D.poly.pts.push([p[0], p[1]]);
    }
    updateButtons(); redraw(); return;
  }
  D.drag = { mode: 'create', start: p, tool: t };
});

function finishPoly() {
  const p = D.poly; D.poly = null;
  const need = D.tool === 'polygon' ? 3 : 2;
  if (!p || p.pts.length < need) { updateButtons(); redraw(); return; }
  addShape({ type: D.tool, pts: p.pts.map(q => [r3(q[0]), r3(q[1])]) });
}
$('#dFinish').onclick = finishPoly;
cv.addEventListener('dblclick', ev => {
  if (D.poly) { if (D.poly.pts.length > 1) D.poly.pts.pop(); finishPoly(); }
});

cv.addEventListener('pointermove', ev => {
  const sp = evPt(ev);
  if (ptrs.has(ev.pointerId)) ptrs.set(ev.pointerId, sp);
  if (pinch && ptrs.size === 2) {
    const [a, b] = [...ptrs.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
    D.view.ox += mx - pinch.mx; D.view.oy += my - pinch.my;
    if (pinch.d > 5) zoomAt(mx, my, d / pinch.d); else redraw();
    pinch = { d, mx, my }; return;
  }
  const raw = [wx(sp[0]), wy(sp[1])];
  D.hover = D.tool === 'select' || D.tool === 'hand' ? null : snapPt(raw, -1);
  const dr = D.drag;
  if (!dr) { if (D.poly || D.tool !== 'select') redraw(); return; }
  if (dr.mode === 'pan') { D.view.ox = dr.ox + sp[0] - dr.sx; D.view.oy = dr.oy + sp[1] - dr.sy; redraw(); return; }
  if (dr.mode === 'marquee') { dr.b = raw; redraw(); return; }
  if (dr.mode === 'gscale') {
    const p = snapPt(raw, -1), bx = dr.hx - dr.ax, by = dr.hy - dr.ay;
    let sx = Math.abs(bx) > 1e-9 ? (p[0] - dr.ax) / bx : 1, sy = Math.abs(by) > 1e-9 ? (p[1] - dr.ay) / by : 1;
    sx = Math.max(0.02, sx); sy = Math.max(0.02, sy);
    if (!ev.shiftKey) { const k = Math.max(0.02, Math.hypot(p[0] - dr.ax, p[1] - dr.ay) / Math.hypot(bx, by)); sx = sy = k; }
    dr.items.forEach(([o, orig]) => { Object.keys(o).forEach(k => delete o[k]); Object.assign(o, clone(orig)); xfShape(o, { k: 'scale', sx, sy, ax: dr.ax, ay: dr.ay }); });
    D.path = null; $('#dCoord').textContent = 'Grösse ' + Math.round(sx * 100) + (Math.abs(sx - sy) > 1e-6 ? ' × ' + Math.round(sy * 100) : '') + ' %'; redraw(); return;
  }
  if (dr.mode === 'mmove') {
    if (!dr.pushed) { pushUndo(); dr.pushed = true; }
    let dx = raw[0] - dr.start[0], dy = raw[1] - dr.start[1];
    if (D.snap > 0) { const b = bbox(dr.items[0][1]); dx = Math.round((b[0] + dx) / D.snap) * D.snap - b[0]; dy = Math.round((b[1] + dy) / D.snap) * D.snap - b[1]; }
    dr.items.forEach(([o, orig]) => { Object.assign(o, clone(orig)); moveShape(o, dx, dy); });
    D.path = null; redraw(); return;
  }
  if (dr.mode === 'move') {
    if (!dr.pushed) { pushUndo(); dr.pushed = true; }
    const s = D.shapes[D.sel]; Object.assign(s, clone(dr.orig));
    let dx = raw[0] - dr.start[0], dy = raw[1] - dr.start[1];
    if (D.snap > 0) { const b = bbox(dr.orig); dx = Math.round((b[0] + dx) / D.snap) * D.snap - b[0]; dy = Math.round((b[1] + dy) / D.snap) * D.snap - b[1]; }
    if (!dr.kids) dr.kids = kidIdx(dr.orig.uid).map(i => [i, clone(D.shapes[i])]);
    dr.kids.forEach(([i, o]) => { D.shapes[i] = clone(o); moveShape(D.shapes[i], dx, dy); });
    moveShape(s, dx, dy); D.path = null; redraw(); fillProps(); return;
  }
  if (dr.mode === 'handle') {
    const s = D.shapes[D.sel], p = snapPt(raw, D.sel), o = dr.orig;
    if (dr.id === 'tsz') {
      const b = textBox(o), w0 = Math.max(0.01, b[2] - b[0]), h0 = Math.max(0.01, b[3] - b[1]);
      const ax = o.align === 'center' ? (b[0] + b[2]) / 2 : o.align === 'right' ? b[2] : b[0], dx = o.align === 'right' ? ax - b[0] : b[2] - ax;
      const k = Math.max(0.05, Math.max(o.align === 'right' ? (ax - p[0]) / Math.max(0.01, dx) : (p[0] - ax) / Math.max(0.01, dx), Math.abs(p[1] - b[1]) / h0 * 0));
      s.height = Math.max(0.5, r3(o.height * k)); if (o.letter_spacing) s.letter_spacing = r3(o.letter_spacing * k);
      D.path = null; redraw(); fillProps(); return;
    }
    if (dr.id[0] === 'v') s.pts[+dr.id.slice(1)] = [r3(p[0]), r3(p[1])];
    else {
      const b = bbox(o); let [x0, y0, x1, y1] = b; const id = dr.id;
      if (id.includes('w')) x0 = Math.min(p[0], x1 - 0.1); if (id.includes('e')) x1 = Math.max(p[0], x0 + 0.1);
      if (id.includes('s')) y0 = Math.min(p[1], y1 - 0.1); if (id.includes('n')) y1 = Math.max(p[1], y0 + 0.1);
      if (s.type === 'rect' || s.type === 'solid') Object.assign(s, { x: r3(x0), y: r3(y0), w: r3(x1 - x0), h: r3(y1 - y0) });
      else Object.assign(s, { cx: r3((x0 + x1) / 2), cy: r3((y0 + y1) / 2), rx: r3((x1 - x0) / 2), ry: r3((y1 - y0) / 2) });
    }
    D.path = null; redraw(); fillProps(); return;
  }
  if (dr.mode === 'create') {
    const a = dr.start, b = snapPt(raw, -1);
    if (dr.tool === 'rect') D.temp = { type: 'rect', op: D.area ? 'pocket' : 'on', x: Math.min(a[0], b[0]), y: Math.min(a[1], b[1]), w: Math.abs(b[0] - a[0]), h: Math.abs(b[1] - a[1]) };
    if (dr.tool === 'ellipse') D.temp = { type: 'ellipse', op: 'on', cx: (a[0] + b[0]) / 2, cy: (a[1] + b[1]) / 2, rx: Math.abs(b[0] - a[0]) / 2, ry: Math.abs(b[1] - a[1]) / 2 };
    if (dr.tool === 'circle') { const r = Math.hypot(b[0] - a[0], b[1] - a[1]); D.temp = { type: 'ellipse', op: 'on', cx: a[0], cy: a[1], rx: r, ry: r }; }
    if (dr.tool === 'line') D.temp = { type: 'line', op: 'on', pts: [a, b] };
    $('#dCoord').textContent = dr.tool === 'line' ? 'Länge ' + Math.hypot(b[0] - a[0], b[1] - a[1]).toFixed(2) + ' mm'
      : (dr.tool === 'circle' ? 'Radius ' + Math.hypot(b[0] - a[0], b[1] - a[1]).toFixed(2) + ' mm' : 'B ' + Math.abs(b[0] - a[0]).toFixed(2) + '  H ' + Math.abs(b[1] - a[1]).toFixed(2));
    redraw();
  }
});
function fillProps() {   // Zahlenfelder live nachführen, ohne das Panel neu zu bauen
  const s = D.shapes[D.sel]; if (!s) return;
  const b = bbox(s);
  $$('#dProps [data-k]').forEach(el => {
    if (el === document.activeElement || el.tagName !== 'INPUT') return;
    const k = el.dataset.k; let v = s[k];
    if (k === 'bx') v = b[0]; if (k === 'by') v = b[1]; if (k === 'bw') v = b[2] - b[0]; if (k === 'bh') v = b[3] - b[1];
    if (v != null) el.value = r3(v);
  });
}
function endDrag(ev) {
  ptrs.delete(ev.pointerId);
  if (ptrs.size < 2) pinch = null;
  const dr = D.drag; D.drag = null;
  cv.style.cursor = D.tool === 'hand' ? 'grab' : (D.tool === 'select' ? 'default' : 'crosshair');
  if (!dr) return;
  if (dr.rc && ev.type === 'pointerup' && Math.hypot(ev.clientX - dr.cx, ev.clientY - dr.cy) < 5) { openCtx(ev.clientX, ev.clientY, dr.raw); return; }
  if (dr.mode === 'create' && D.temp && ev.type === 'pointerup') {
    const t = D.temp; D.temp = null;
    const ok = t.type === 'line' ? Math.hypot(t.pts[1][0] - t.pts[0][0], t.pts[1][1] - t.pts[0][1]) > 0.1
      : t.type === 'rect' ? t.w > 0.1 && t.h > 0.1 : t.rx > 0.05 && t.ry > 0.05;
    if (ok) {
      delete t.op; t.op = 'on';
      if (t.pts) t.pts = t.pts.map(q => [r3(q[0]), r3(q[1])]);
      ['x', 'y', 'w', 'h', 'cx', 'cy', 'rx', 'ry'].forEach(k => { if (k in t) t[k] = r3(t[k]); });
      addShape(t);
    } else redraw();
  } else if (dr.mode === 'marquee') {
    const a = dr.a, c = dr.b, x0 = Math.min(a[0], c[0]), x1 = Math.max(a[0], c[0]), y0 = Math.min(a[1], c[1]), y1 = Math.max(a[1], c[1]);
    if (ev.type === 'pointerup' && (x1 - x0) * D.view.s > 4 && (y1 - y0) * D.view.s > 4) {
      let hit = D.shapes.filter(o => { if (o.hidden || o.locked) return false; const b = bbox(o); return b[0] >= x0 && b[2] <= x1 && b[1] >= y0 && b[3] <= y1; });
      hit.slice().forEach(o => grpMembers(o).forEach(g => { if (!hit.includes(g)) hit.push(g); }));
      setSel(dr.base.filter(o => !hit.includes(o)).concat(hit)); renderProps(); updateButtons();
    }
  } else if (dr.mode === 'move' || dr.mode === 'handle' || dr.mode === 'mmove' || dr.mode === 'gscale') changed();
  D.temp = null; redraw();
}
// Touch-Gesten: langes Drücken = Menü, Doppeltipp auf leere Fläche = alles zeigen, Zwei-Finger-Tipp = Rückgängig, Drei-Finger-Tipp = Wiederholen
const tg = { t: new Map(), maxN: 0, t0: 0, moved: false, lp: null, lpFired: false, last: null };
cv.addEventListener('pointerdown', ev => {
  D.touch = ev.pointerType === 'touch';
  if (!D.touch) return;
  const hint = $('#dTouchHint'); if (hint) hint.classList.remove('hidden');
  if (tg.t.size === 0) { tg.maxN = 0; tg.moved = false; tg.lpFired = false; tg.t0 = performance.now(); }
  tg.t.set(ev.pointerId, [ev.clientX, ev.clientY]); tg.maxN = Math.max(tg.maxN, tg.t.size);
  clearTimeout(tg.lp);
  if (tg.t.size === 1 && D.tool === 'select') {
    const x = ev.clientX, y = ev.clientY, sp = evPt(ev), raw = [wx(sp[0]), wy(sp[1])];
    tg.lp = setTimeout(() => {
      if (tg.moved || tg.t.size !== 1) return;
      D.drag = null; tg.lpFired = true; if (navigator.vibrate) navigator.vibrate(25); openCtx(x, y, raw);
    }, 550);
  }
}, true);
cv.addEventListener('pointermove', ev => {
  const o = tg.t.get(ev.pointerId); if (!o) return;
  if (Math.hypot(ev.clientX - o[0], ev.clientY - o[1]) > 10) { tg.moved = true; clearTimeout(tg.lp); }
}, true);
function tgEnd(ev) {
  if (!tg.t.has(ev.pointerId)) return;
  tg.t.delete(ev.pointerId); clearTimeout(tg.lp);
  if (tg.t.size) return;
  const tap = !tg.moved && !tg.lpFired && ev.type === 'pointerup' && performance.now() - tg.t0 < 300;
  if (!tap) return;
  if (tg.maxN === 2) { C.toast('Rückgängig'); undo(); }
  else if (tg.maxN === 3) { C.toast('Wiederholen'); redo(); }
  else if (tg.maxN === 1) {
    const now = performance.now(), l = tg.last;
    if (l && now - l.t < 350 && Math.hypot(ev.clientX - l.x, ev.clientY - l.y) < 30 && !D.poly && (D.tool === 'select' || D.tool === 'hand')) {
      const sp = evPt(ev), raw = [wx(sp[0]), wy(sp[1])];
      if (!D.shapes.some(o => !o.hidden && hit(o, raw, 18 / D.view.s))) { fit(); redraw(); }
      tg.last = null;
    } else tg.last = { t: now, x: ev.clientX, y: ev.clientY };
  }
}
cv.addEventListener('pointerup', tgEnd, true); cv.addEventListener('pointercancel', tgEnd, true);
cv.addEventListener('contextmenu', ev => ev.preventDefault());
function openMatMenu(x, y, idx) {
  closeCtx();
  const m = document.createElement('div'); m.id = 'dCtx'; m.className = 'ctxmenu';
  const add = (t, f, hex) => { const b = document.createElement('button'); b.innerHTML = (hex ? '<i style="display:inline-block;width:12px;height:12px;border-radius:3px;margin-right:8px;vertical-align:-1px;background:' + hex + '"></i>' : '') + t; b.onclick = () => { closeCtx(); f(); }; m.appendChild(b); };
  add('Standard (wie «Material» oben)', () => setShapeMat(idx, null));
  matList().forEach(o => add(o.name, () => setShapeMat(idx, o), o.hex));
  document.body.appendChild(m); m.style.maxHeight = (innerHeight - 20) + 'px'; m.style.overflowY = 'auto';
  m.style.left = Math.min(x, innerWidth - m.offsetWidth - 6) + 'px'; m.style.top = Math.max(4, Math.min(y, innerHeight - m.offsetHeight - 6)) + 'px';
  setTimeout(() => document.addEventListener('pointerdown', function h(e) { if (!m.contains(e.target)) { closeCtx(); } document.removeEventListener('pointerdown', h, true); }, true), 0);
}
function closeCtx() { const m = $('#dCtx'); if (m) m.remove(); }
function openCtx(x, y, raw) {
  closeCtx();
  let idx = -1; for (let i = D.shapes.length - 1; i >= 0; i--) if (!D.shapes[i].hidden && !D.shapes[i].locked && hit(D.shapes[i], raw, 8 / D.view.s)) { idx = i; break; }
  if (idx >= 0) { D.sel = idx; renderProps(); updateButtons(); redraw(); }
  const items = [];
  if (D.poly) items.push(['Polygon abbrechen', () => { D.poly = null; updateButtons(); redraw(); }]);
  if (D.sel >= 0 && ['rect', 'ellipse', 'polygon'].includes(D.shapes[D.sel].type)) items.push(['Material …', () => openMatMenu(x, y, D.sel)]);
  if (D.sel >= 0) items.push(['Duplizieren', dup], ['Löschen', del], ['Auswahl aufheben', () => { D.sel = -1; renderProps(); updateButtons(); redraw(); }]);
  items.push(['Rückgängig', undo], ['Wiederholen', redo], ['Ansicht einpassen', () => { fit(); redraw(); }]);
  const m = document.createElement('div'); m.id = 'dCtx'; m.className = 'ctxmenu';
  items.forEach(([t, f]) => { const b = document.createElement('button'); b.textContent = t; b.onclick = () => { closeCtx(); f(); }; m.appendChild(b); });
  document.body.appendChild(m);
  m.style.left = Math.min(x, innerWidth - m.offsetWidth - 6) + 'px'; m.style.top = Math.min(y, innerHeight - m.offsetHeight - 6) + 'px';
  setTimeout(() => document.addEventListener('pointerdown', function h(e) { if (!m.contains(e.target)) { closeCtx(); } document.removeEventListener('pointerdown', h, true); }, true), 0);
}
cv.addEventListener('pointerup', endDrag);
cv.addEventListener('pointercancel', endDrag);
cv.addEventListener('pointerleave', () => { D.hover = null; if (!D.drag) redraw(); });
cv.addEventListener('wheel', ev => { ev.preventDefault(); const p = evPt(ev); zoomAt(p[0], p[1], ev.deltaY < 0 ? 1.15 : 1 / 1.15); }, { passive: false });
document.addEventListener('keydown', ev => {
  if (!$('#tab-draw').classList.contains('active')) return;
  if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return;
  const k = ev.key;
  if ((ev.ctrlKey || ev.metaKey) && k.toLowerCase() === 'z') { ev.preventDefault(); ev.shiftKey ? redo() : undo(); return; }
  if ((ev.ctrlKey || ev.metaKey) && k.toLowerCase() === 'y') { ev.preventDefault(); redo(); return; }
  if ((ev.ctrlKey || ev.metaKey) && k.toLowerCase() === 'd') { ev.preventDefault(); dup(); return; }
  if ((ev.ctrlKey || ev.metaKey) && k.toLowerCase() === 'a') { ev.preventDefault(); setSel(D.shapes.filter(o => !o.hidden && !o.locked && !o.parent)); renderProps(); updateButtons(); redraw(); return; }
  if ((ev.ctrlKey || ev.metaKey) && k.toLowerCase() === 'g') { ev.preventDefault(); ev.shiftKey ? ungroupSel() : groupSel(); return; }
  if (k === 'Enter' && D.poly) { finishPoly(); return; }
  if (k === 'Escape') { D.poly = null; D.temp = null; D.drag = null; setTool('select'); return; }
  if ((k === 'Delete' || k === 'Backspace') && D.sel >= 0) { ev.preventDefault(); del(); return; }
  const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[k];
  if (arrows && D.sel >= 0 && !keyJogOn()) { ev.preventDefault(); const st = D.snap || 0.1; pushUndo(); withKids(selList()).forEach(o => moveShape(o, arrows[0] * st, arrows[1] * st)); changed(); }
});
function dup() {
  const sl = selList(); if (!sl.length) return; pushUndo();
  if (sl.length === 1) { const c = clone(sl[0]); delete c.uid; delete c.grp; moveShape(c, 5, -5); D.shapes.push(c); D.sel = D.shapes.length - 1; D.multi = []; changed(); return; }
  const um = {}, gm = {}, cps = sl.map(o => { const c = clone(o); if (o.uid) { um[o.uid] = c.uid = newUid(); } if (o.grp) c.grp = gm[o.grp] = gm[o.grp] || newGrp(); moveShape(c, 5, -5); return c; });
  cps.forEach(c => { if (c.parent && um[c.parent]) c.parent = um[c.parent]; else delete c.parent; });
  cps.forEach(c => D.shapes.push(c)); setSel(cps); changed();
}
function del() {
  if (D.sel < 0) return; pushUndo();
  const sl = selList(), rm = new Set();
  sl.forEach(o => { rm.add(D.shapes.indexOf(o)); kidIdx(o.uid).forEach(i => rm.add(i)); });
  D.shapes = D.shapes.filter((_, i) => !rm.has(i)); D.sel = -1; D.multi = []; changed();
  if (rm.size > 1) C.toast((rm.size - 1) + ' zugehörige Bohrung(en)/Fräsung(en) mit gelöscht');
}
function textToShapes() {
  const s = D.shapes[D.sel]; if (!s || s.type !== 'text') return;
  const tp = textPaths(s); if (!tp) return C.toast('Der Text wird noch geladen – gleich nochmal drücken', true);
  if (!tp.paths.length) return C.toast('Der Text hat keine Umrisse', true);
  const xf = tXf(s), rings = tp.paths.map((pts, i) => ({ pts: pts.map(([x, y]) => { const w = xf(x, y); return [r3(w[0]), r3(w[1])]; }), closed: !!tp.closed[i] }));
  const inP = (pt, pts) => { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const a = pts[i], b = pts[j]; if ((a[1] > pt[1]) !== (b[1] > pt[1]) && pt[0] < (b[0] - a[0]) * (pt[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
  const cl = rings.filter(r => r.closed && r.pts.length >= 3);
  cl.forEach(r => { r.area = Math.abs(r.pts.reduce((a, p, i) => { const q = r.pts[(i + 1) % r.pts.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0) / 2); });
  cl.forEach(r => { r.cont = cl.filter(o => o !== r && o.area > r.area && inP(r.pts[0], o.pts)); });
  cl.forEach(r => { r.depth = r.cont.length; });
  pushUndo();
  const op = s.op || 'on', g = newGrp(), out = [];
  cl.forEach(r => { if (r.depth % 2 === 0) { const o = { type: 'polygon', pts: r.pts, op, depth: s.depth, grp: g }; if (s.margin) o.margin = s.margin; r.shape = o; out.push(o); } });
  cl.forEach(r => { if (r.depth % 2 === 1) { const par = r.cont.filter(o => o.depth === r.depth - 1).sort((a, b) => a.area - b.area)[0]; if (!par || !par.shape) return; if (!par.shape.uid) par.shape.uid = newUid(); out.push({ type: 'polygon', pts: r.pts, op: op === 'pocket' ? 'inside' : op, depth: s.depth, hole: true, parent: par.shape.uid, grp: g }); } });
  rings.filter(r => !r.closed && r.pts.length >= 2).forEach(r => out.push({ type: 'polyline', pts: r.pts, op: op === 'pocket' ? 'on' : op, depth: s.depth, grp: g }));
  const at = D.shapes.indexOf(s); D.shapes.splice(at, 1, ...out); setSel(out); changed();
  C.toast('Text in ' + out.length + ' Kontur(en) umgewandelt (als Gruppe)');
}
// Gruppen/Mehrfachauswahl skalieren und drehen
function toPolygon(s) {   // Rechteck/Kreis -> Polygon (nötig, wenn eine ungleiche Skalierung gedrehte Formen verzerrt)
  const keep = { uid: s.uid, parent: s.parent, grp: s.grp, hole: s.hole, op: s.op, depth: s.depth, margin: s.margin, name: s.name, tool_id: s.tool_id, locked: s.locked };
  const pts = polyOf(s).pts.map(p => [p[0], p[1]]);
  Object.keys(s).forEach(k => delete s[k]); Object.assign(s, { type: 'polygon', pts }); Object.keys(keep).forEach(k => { if (keep[k] !== undefined) s[k] = keep[k]; });
}
function xfShape(s, T) {
  const sc = T.k === 'scale', a = T.a || 0, ca = Math.cos(a * Math.PI / 180), sa = Math.sin(a * Math.PI / 180);
  const P = p => sc ? [T.ax + (p[0] - T.ax) * T.sx, T.ay + (p[1] - T.ay) * T.sy] : [T.cx + (p[0] - T.cx) * ca - (p[1] - T.cy) * sa, T.cy + (p[0] - T.cx) * sa + (p[1] - T.cy) * ca];
  const kk = sc ? (T.sx + T.sy) / 2 : 1, uni = !sc || Math.abs(T.sx - T.sy) < 1e-9;
  if (['rect', 'ellipse'].includes(s.type) && sc && s.rot && !uni) toPolygon(s);
  if (s.type === 'polygon' || s.type === 'polyline' || s.type === 'line') { s.pts = s.pts.map(p => { const q = P(p); return [r3(q[0]), r3(q[1])]; }); return; }
  if (s.type === 'drill') { const q = P([s.x, s.y]); s.x = r3(q[0]); s.y = r3(q[1]); return; }
  if (s.type === 'rect' || s.type === 'solid') {
    if (sc) { const q = P([s.x, s.y]); s.x = r3(q[0]); s.y = r3(q[1]); s.w = r3(s.w * T.sx); s.h = r3(s.h * T.sy); if (s.r) s.r = r3(s.r * kk); }
    else { const q = P([s.x + s.w / 2, s.y + s.h / 2]); s.x = r3(q[0] - s.w / 2); s.y = r3(q[1] - s.h / 2); s.rot = r3((((s.rot || 0) + a) % 360 + 360) % 360); if (!s.rot) delete s.rot; }
    return;
  }
  if (s.type === 'ellipse') {
    const q = P([s.cx, s.cy]); s.cx = r3(q[0]); s.cy = r3(q[1]);
    if (sc) { s.rx = r3(s.rx * T.sx); s.ry = r3(s.ry * T.sy); } else { s.rot = r3((((s.rot || 0) + a) % 360 + 360) % 360); if (!s.rot) delete s.rot; }
    return;
  }
  if (s.type === 'text') {
    if (sc) {
      const q = P([s.x, s.y]); s.x = r3(q[0]); s.y = r3(q[1]); s.height = Math.max(0.5, r3(s.height * kk));
      if (s.letter_spacing) s.letter_spacing = r3(s.letter_spacing * kk);
      if (s.arc) s.arc = r3(s.arc * kk);
      if (s.mirror) s.mirror_axis = r3(T.ax + (s.mirror_axis - T.ax) * T.sx);
    } else {
      if (s.mirror) return;
      const q = P([s.x, s.y]); s.x = r3(q[0]); s.y = r3(q[1]); s.rot = r3((((s.rot || 0) + a) % 360 + 360) % 360); if (!s.rot) delete s.rot;
    }
  }
}
function xfList(list, T) { list.forEach(o => xfShape(o, T)); D.path = null; }
function scaleSel(pct) {
  const sl = selList(); if (sl.length < 2 || !(pct > 0)) return;
  const b = listBox(sl), k = pct / 100; pushUndo(); xfList(withKids(sl), { k: 'scale', sx: k, sy: k, ax: (b[0] + b[2]) / 2, ay: (b[1] + b[3]) / 2 }); changed();
}
function rotateSel(deg) {
  const sl = selList(); if (sl.length < 2 || !isFinite(deg) || !deg) return;
  const b = listBox(sl), all = withKids(sl), skip = all.filter(o => o.type === 'text' && o.mirror).length;
  pushUndo(); xfList(all, { k: 'rot', a: deg, cx: (b[0] + b[2]) / 2, cy: (b[1] + b[3]) / 2 }); changed();
  if (skip) C.toast(skip + ' gespiegelte(r) Text(e) lässt/lassen sich nicht mitdrehen', true);
}
function groupSel() {
  const sl = selList(); if (sl.length < 2) return C.toast('Zuerst mindestens zwei Formen wählen (Umschalt-Klick oder «Mehrfach»)', true);
  pushUndo(); const g = newGrp(); sl.forEach(o => { o.grp = g; }); changed(); C.toast(sl.length + ' Formen gruppiert – sie lassen sich jetzt zusammen verschieben');
}
function ungroupSel() {
  const sl = selList().filter(o => o.grp); if (!sl.length) return C.toast('Die Auswahl enthält keine Gruppe', true);
  pushUndo(); sl.forEach(o => { delete o.grp; }); changed(); C.toast('Gruppe gelöst');
}
async function mergeSel() {
  const sl = selList(); if (sl.length < 2) return C.toast('Zuerst mindestens zwei Formen wählen (Umschalt-Klick oder «Mehrfach»)', true);
  const ok = sl.filter(o => ['rect', 'ellipse', 'polygon'].includes(o.type));
  if (ok.length < 2) return C.toast('Verschmelzen geht nur mit Rechteck, Kreis/Ellipse und Polygon (nicht mit Text, Linie oder 3D-Körper)', true);
  const isHoleKid = o => o.hole && o.parent && ok.some(p => p.uid === o.parent), solids = ok.filter(o => !isHoleKid(o));
  if (solids.length < 2) return C.toast('Mindestens zwei Formen (Löcher zählen nicht einzeln) wählen', true);
  const P2 = o => polyOf(o).pts.map(p => [p[0], p[1]]);
  let r; try { r = await C.api('POST', 'geom', { op: 'unionall', polys: solids.map(o => ({ pts: P2(o), holes: o.uid ? ok.filter(h => isHoleKid(h) && h.parent === o.uid).map(P2) : [] })) }); } catch (e) { return C.toast(e.message, true); }
  if (!r || !r.rings.length) return C.toast('Das Ergebnis ist leer', true);
  pushUndo();
  const first0 = D.shapes.filter(o => solids.includes(o))[0], outs = r.rings.filter(g => !g.hole), holes = r.rings.filter(g => g.hole);
  const res = outs.map(g => { const o = newPoly(first0, g.pts); o.uid = newUid(); return o; });
  const inPoly = (pt, pts) => { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const a = pts[i], b = pts[j]; if ((a[1] > pt[1]) !== (b[1] > pt[1]) && pt[0] < (b[0] - a[0]) * (pt[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
  holes.forEach(h => { const o = newPoly(first0, h.pts); o.op = first0.op === 'pocket' ? 'inside' : (first0.op || 'on'); o.hole = true; const k = outs.findIndex(g => inPoly(h.pts[0], g.pts)); o.parent = res[k >= 0 ? k : 0].uid; res.push(o); });
  const kids = withKids(ok).filter(o => !ok.includes(o) && ok.some(p => p.uid && o.parent === p.uid));
  kids.forEach(k => { k.parent = res[0].uid; });
  D.shapes = D.shapes.filter(o => !ok.includes(o));
  if (outs.length > 1) { const g = newGrp(); res.forEach(o => { o.grp = g; }); }
  res.forEach(o => D.shapes.push(o));
  setSel(outs.length > 1 ? res : [res[0]]); changed();
  C.toast(ok.length + ' Formen verschmolzen' + (outs.length > 1 ? ' – ' + outs.length + ' getrennte Teile (als Gruppe)' : '') + (holes.length ? ', ' + holes.length + ' Loch/Löcher als Innenkontur' : '') + (ok.length < sl.length ? ' (' + (sl.length - ok.length) + ' Form(en) ohne Verschmelzen übrig)' : ''));
}
$('#dGroup').onclick = groupSel; $('#dUngroup').onclick = ungroupSel; $('#dMerge').onclick = mergeSel;
$('#dMulti').onclick = () => { D.multiMode = !D.multiMode; updateButtons(); C.toast(D.multiMode ? 'Mehrfach an: Formen antippen zum Hinzufügen/Entfernen, auf leere Fläche ziehen = Rahmen' : 'Mehrfach aus'); };
$('#dDup').onclick = dup; $('#dDel').onclick = del; $('#dUndo').onclick = undo; $('#dRedo').onclick = redo;
$('#dFit').onclick = fit;
$('#dSnap').onchange = () => { D.snap = parseFloat($('#dSnap').value) || 0; C.store('cnc-draw-snap', D.snap); };
$('#dZoomIn').onclick = () => zoomAt(W / 2, H / 2, 1.3); $('#dZoomOut').onclick = () => zoomAt(W / 2, H / 2, 1 / 1.3);
$('#dPathToggle').onchange = () => { D.showPath = $('#dPathToggle').checked; redraw(); };
$('#dRouteToggle').onchange = () => { D.showRoute = $('#dRouteToggle').checked; redraw(); };
$('#dRapidToggle').onchange = () => { D.showRapid = $('#dRapidToggle').checked; redraw(); };

// ------------------------------------------------------------------ Fräs-Einstellungen
function getSettings() {
  const o = {};
  SETTINGS_KEYS.forEach(k => { const e = $('#ds_' + k); o[k] = e ? (e.tagName === 'SELECT' && (k === 'tool' || k === 'tool_shape') ? e.value : parseFloat(e.value)) : undefined; });
  o.drill = o.tool === 'drill'; if (o.drill) o.tool = 'mill';   // Bohrer = Fräser-Betrieb mit Bohr-Oberfläche
  return o;
}
function initSettings() {
  const def = Object.assign({ tool: 'mill', tool_shape: 'flat', tool_angle: 60, tool_dia: 1, depth: 1, pass_depth: 0.5, feed: 300, plunge: 100, safe_z: 3, spindle: 1000, stepover: 40, power: 500, passes: 1, tabs: 0, tab_width: 3, tab_height: 1, ramp: 0, end_pos: 0, softstart: 4, pause_first: 1 }, C.getCfg().cam_defaults || {});
  const saved = C.load('cnc-draw-settings', {});
  SETTINGS_KEYS.forEach(k => { const e = $('#ds_' + k); if (e) e.value = saved[k] != null ? saved[k] : def[k]; });
  if (saved.drill) $('#ds_tool').value = 'drill';
  $('#ds_tool_shape').onchange = () => { toolUi(); C.store('cnc-draw-settings', getSettings()); };
  $('#ds_tool').onchange = () => { toolUi(); if ($('#ds_tool').value === 'drill') setTool('drill'); };
  $$('#dSettings input').forEach(e => e.onchange = () => C.store('cnc-draw-settings', getSettings()));
  $('#ds_tool').addEventListener('change', () => C.store('cnc-draw-settings', getSettings()));
  toolUi();
}
function toolUi() {
  const laser = $('#ds_tool').value === 'laser', drill = $('#ds_tool').value === 'drill';
  $$('#dSettings .mill').forEach(e => e.classList.toggle('hidden', laser));
  $$('#dSettings .nodrill').forEach(e => { if (drill) e.classList.add('hidden'); });
  $('#ds_drillHint').classList.toggle('hidden', !drill);
  $$('#dSettings .laser').forEach(e => e.classList.toggle('hidden', !laser));
  const aw = $('#ds_angWrap'); if (aw) aw.classList.toggle('hidden', laser || $('#ds_tool_shape').value !== 'vbit');
}
C.getSettings = getSettings;

// ------------------------------------------------------------------ Berechnen
function usedTools() {   // Werkzeuge der Bibliothek, die in der Zeichnung vorkommen
  const lib = (C.getShopTools && C.getShopTools()) || [], out = {};
  D.shapes.forEach(s => { if (s.hidden || s.tool_id == null) return; const t = lib.find(x => String(x.id) === String(s.tool_id)); if (t) out[String(t.id)] = { name: t.name, tool_dia: t.dia, feed: t.feed, plunge: t.plunge, spindle: t.spindle, pass_depth: t.pass_depth, stepover: t.stepover, tool_shape: t.type === 'ball' ? 'ball' : (t.angle > 0 ? 'vbit' : 'flat'), tool_angle: t.angle || undefined }; });
  return out;
}
$('#dGo').onclick = async () => {
  const btn = $('#dGo'), info = $('#dInfo'), warn = $('#dWarn');
  if (!D.shapes.length) { C.toast('Die Zeichnung ist leer', true); return; }
  if (outOfZone().length && !(D.zone && D.zone.clip) && !confirm(outOfZone().length + ' Form(en) liegen ausserhalb des Fräsbereichs.\n\nTrotzdem berechnen?')) return;
  if (outOfTable().length && !confirm(outOfTable().length + ' Objekt(e) liegen ausserhalb des Frästisches und würden gegen die Maschinengrenzen fahren.\n\nTrotzdem berechnen?')) return;
  btn.disabled = true; btn.textContent = 'Rechne …'; info.textContent = ''; warn.classList.add('hidden');
  const gen0 = D.gen;
  try {
    const st = getSettings(); C.store('cnc-draw-settings', st);
    const r = await C.api('POST', 'cam', Object.assign({ kind: 'shapes', shapes: D.shapes.filter(s => !s.hidden), clip: D.zone && D.zone.clip && D.zone.kind ? D.zone : null, tools: usedTools() }, st));
    if (gen0 !== D.gen) return;     // Zeichnung wurde inzwischen geändert: veraltetes Ergebnis verwerfen
    D.gcode = r.gcode; const i = r.info, bb = i.bbox;
    D.path = { segs: i.segs, bbox: bb }; D.coll = r.collisions || [];
    info.textContent = i.lines + ' Zeilen, ' + (bb[3] - bb[0]).toFixed(1) + ' × ' + (bb[4] - bb[1]).toFixed(1) + ' mm, max. Tiefe ' + (-bb[2]).toFixed(2) + ' mm, Dauer ≈ ' + C.fmtTime(i.time);
    warn.textContent = (r.warnings || []).join(' '); warn.classList.toggle('hidden', !(r.warnings || []).length); warn.classList.toggle('err', !!(r.collisions || []).length);
    $('#dLoad').disabled = false; $('#dSaveNc').disabled = false; $('#dSimBtn').disabled = false;
    if (V3.on) V3.t = Math.max(+$('#d3dT').value || 10, -bb[2] + 0.1);
    redraw();
  } catch (e) { info.textContent = e.message; C.toast(e.message, true); }
  finally { btn.disabled = false; btn.textContent = 'Berechnen'; }
};
async function saveNc() {
  const name = ($('#dNcName').value || 'zeichnung.nc').trim();
  const r = await C.api('POST', 'files/' + encodeURIComponent(name), D.gcode, true);
  return r.name;
}
$('#dSaveNc').onclick = async () => { try { C.toast((await saveNc()) + ' gespeichert'); C.refreshFiles(); } catch (e) { C.toast(e.message, true); } };
$('#dLoad').onclick = async () => { try { C.loadJob(await saveNc()); } catch (e) { C.toast(e.message, true); } };

// ------------------------------------------------------------------ Zeichnungen speichern / laden / SVG
function docJson() { return { version: 1, shapes: D.shapes, settings: getSettings(), stock: D.stock, zone: D.zone || null }; }
async function refreshDrawings() {
  try {
    const { drawings } = await C.api('GET', 'drawings');
    const ul = $('#dDrawings'); ul.innerHTML = '';
    if (!drawings.length) { ul.innerHTML = '<li class="muted">Noch keine gespeicherten Zeichnungen</li>'; return; }
    drawings.forEach(f => {
      const li = document.createElement('li');
      const nm = Object.assign(document.createElement('span'), { className: 'nm', textContent: f.name });
      const bl = Object.assign(document.createElement('button'), { textContent: 'Laden' });
      bl.onclick = async () => {
        try {
          const d = await C.api('GET', 'drawings/' + encodeURIComponent(f.name));
          pushUndo(); D.shapes = d.shapes || []; D.sel = -1; if (d.stock) D.stock = d.stock; zoneSet(d.zone && d.zone.kind ? d.zone : null);
          $('#dName').value = f.name; changed(); C.toast('Geladen: ' + f.name);
        } catch (e) { C.toast(e.message, true); }
      };
      const bd = Object.assign(document.createElement('button'), { textContent: '✕', title: 'Löschen' });
      bd.onclick = async () => { if (confirm(f.name + ' löschen?')) { await C.api('DELETE', 'drawings/' + encodeURIComponent(f.name)); refreshDrawings(); } };
      li.append(nm, bl, bd); ul.appendChild(li);
    });
  } catch (e) { /* ignorieren */ }
}
$('#dSave').onclick = async () => {
  const name = ($('#dName').value || '').trim();
  if (!name) return C.toast('Bitte einen Namen eingeben', true);
  try { await C.api('PUT', 'drawings/' + encodeURIComponent(name), docJson()); C.toast('Gespeichert'); refreshDrawings(); } catch (e) { C.toast(e.message, true); }
};
$('#dClear').onclick = () => { if (!D.shapes.length || confirm('Die ganze Zeichnung löschen?')) { pushUndo(); D.shapes = []; D.sel = -1; changed(); } };
$('#dSvgIn').onchange = async ev => {
  const f = ev.target.files[0]; ev.target.value = '';
  if (!f) return;
  try {
    const b64 = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(f); });
    const r = await C.api('POST', 'draw/svg', { file_b64: b64, width: +$('#dSvgW').value || 0 });
    pushUndo();
    r.paths.forEach(p => { const s = { type: p.closed ? 'polygon' : 'polyline', pts: p.pts.map(q => [q[0] + 5, q[1] + 5]), op: 'on', depth: getSettings().depth }; D.shapes.push(s); });
    D.sel = -1; changed(); fit();
    C.toast(r.paths.length + ' Linien importiert' + (r.unsupported.length ? ' (nicht unterstützt: ' + r.unsupported.join(', ') + ')' : ''), r.unsupported.length > 0);
  } catch (e) { C.toast(e.message, true); }
};
$('#dSvgOut').onclick = () => {
  const m = mach(); let body = '';
  D.shapes.forEach(s => {
    const col = OPCOL[s.type === 'drill' ? 'drill' : (s.op || 'on')], st = 'fill="none" stroke="' + col + '" stroke-width="0.3"';
    if (s.type === 'drill') body += '<circle cx="' + s.x + '" cy="' + (m.y - s.y) + '" r="' + ((getSettings().tool_dia || 1) / 2) + '" ' + st + '/>';
    else if (s.type === 'text') body += '<text x="' + s.x + '" y="' + (m.y - s.y) + '" font-size="' + (s.height / 0.716) + '" fill="' + col + '">' + String(s.text).replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</text>';
    else { const g = polyOf(s); body += '<' + (g.closed ? 'polygon' : 'polyline') + ' points="' + g.pts.map(p => r3(p[0]) + ',' + r3(m.y - p[1])).join(' ') + '" ' + st + '/>'; }
  });
  const svg = '<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="' + m.x + 'mm" height="' + m.y + 'mm" viewBox="0 0 ' + m.x + ' ' + m.y + '">\n' + body + '\n</svg>\n';
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' })); a.download = ($('#dName').value || 'zeichnung') + '.svg'; a.click();
};

$('#dOsnap').checked = D.osnap; $('#dOsnap').onchange = () => { D.osnap = $('#dOsnap').checked; C.store('cnc-draw-osnap', D.osnap); };
D.mfree = C.load('cnc-draw-mfree', true) !== false; $('#dMfree').checked = D.mfree; $('#dMfree').onchange = () => { D.mfree = $('#dMfree').checked; C.store('cnc-draw-mfree', D.mfree); };
$('#dDims').onchange = () => { D.dims = $('#dDims').checked; redraw(); };
// DXF-Export (ASCII, Millimeter): Konturen als Polylinien, Kreise und Bohrungen als Kreise, Schrift als Umrisse
function dxfText() {
  const lay = s => ({ on: 'KONTUR', outside: 'AUSSEN', inside: 'INNEN', pocket: 'TASCHE', clear: 'UMGEBUNG', helix: 'LOCH', thread: 'GEWINDE', drill: 'BOHRUNG', none: 'NICHT_FRAESEN' }[s.type === 'drill' ? 'drill' : (s.op || 'on')] || '0');
  const out = ['0', 'SECTION', '2', 'HEADER', '9', '$ACADVER', '1', 'AC1009', '9', '$INSUNITS', '70', '4', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES'];
  const poly = (pts, closed, layer) => {
    if (pts.length < 2) return;
    out.push('0', 'POLYLINE', '8', layer, '66', '1', '70', closed ? '1' : '0');
    pts.forEach(p => out.push('0', 'VERTEX', '8', layer, '10', String(r3(p[0])), '20', String(r3(p[1])), '30', '0'));
    out.push('0', 'SEQEND', '8', layer);
  };
  const circle = (cx, cy, r, layer) => out.push('0', 'CIRCLE', '8', layer, '10', String(r3(cx)), '20', String(r3(cy)), '30', '0', '40', String(r3(r)));
  D.shapes.forEach(s => {
    if (s.hidden) return; const L = lay(s);
    if (s.type === 'drill') circle(s.x, s.y, (getSettings().tool_dia || 1) / 2, L);
    else if (s.type === 'text') {
      const tp = textPaths(s); if (!tp) return;
      { const xf = tXf(s); tp.paths.forEach((pts, i) => poly(pts.map(([x, y]) => xf(x, y)), tp.closed[i], L)); }
    }
    else if (s.type === 'ellipse' && Math.abs(s.rx - s.ry) < 1e-6) circle(s.cx, s.cy, s.rx, L);
    else { const g = polyOf(s); if (g) poly(g.pts, g.closed, L); }
  });
  out.push('0', 'ENDSEC', '0', 'EOF');
  return out.join('\n') + '\n';
}
C.dxf = dxfText;
$('#dDxfOut').onclick = () => {
  if (!D.shapes.length) return C.toast('Nichts zu exportieren', true);
  if (D.shapes.some(s => s.type === 'text' && !textPaths(s))) { C.toast('Schrift wird geladen, bitte gleich nochmals', true); return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([dxfText()], { type: 'application/dxf' })); a.download = ($('#dName').value || 'zeichnung') + '.dxf'; a.click();
};

// ------------------------------------------------------------------ 3D-Ansicht des Werkzeugwegs
C.v3 = V3; C.dstate = D; C.dchanged = changed;   // für Tests
function need3dPath() {
  if ($('#d3dBody').checked && !D.path && D.shapes.length && !D.shapes.every(s => s.type === 'solid')) { const g = $('#dGo'); if (g && !g.disabled) g.click(); }
}
// Drehmatrix Welt -> Ansicht (Zeilen: rechts, oben, zum Betrachter). Einheitsmatrix = Blick von oben.
const mmul = (A, B) => { const C = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) C[i * 3 + j] = A[i * 3] * B[j] + A[i * 3 + 1] * B[3 + j] + A[i * 3 + 2] * B[6 + j]; return C; };
const rotA = (k, a) => { const c = Math.cos(a), s = Math.sin(a), t = 1 - c, [x, y, z] = k; return [t * x * x + c, t * x * y - s * z, t * x * z + s * y, t * x * y + s * z, t * y * y + c, t * y * z - s * x, t * x * z - s * y, t * y * z + s * x, t * z * z + c]; };
function rFromYP(yaw, pitch) {
  const ya = yaw * Math.PI / 180, pa = pitch * Math.PI / 180, cy = Math.cos(ya), sy = Math.sin(ya), cp = Math.cos(pa), sp = Math.sin(pa);
  return [cy, -sy, 0, sp * sy, sp * cy, cp, -cp * sy, -cp * cy, sp];
}
function enter3d(yaw, pitch) {
  // Start deckungsgleich mit der 2D-Ansicht: gleicher Massstab, gleiche Lage, gleiche Rasterweite
  const m3 = mach(), base = Math.min(W, H * 1.25) * 0.62 / Math.hypot(m3.x, m3.y);
  V3.on = true; V3.R = rFromYP(yaw, pitch); V3.zoom = D.view.s / base; V3.px = X(m3.x / 2) - W / 2; V3.py = Y(m3.y / 2) - H / 2; V3.grid = gridStep();
  V3.t = Math.max(+$('#d3dT').value || 10, D.path ? -D.path.bbox[2] + 0.1 : 0.1);
  $('#d3dBar').classList.remove('hidden'); $('#d3dView').value = '';
  cv.style.cursor = 'default'; redraw(); need3dPath();
}
function exit3d() {
  V3.on = false; V3.drag = null; V3.rc = null; $('#d3dBar').classList.add('hidden'); $('#d3dSpin').checked = false; cancelAnimationFrame(spin);
  redraw(); updateTableInfo();
}
function toggle3d() { if (V3.on) exit3d(); else enter3d(-35, 50); }
function table3d(g, P2, dep, below) {
  // Frästisch: Aluminium-Profilplatte mit 5 Leisten und T-Nuten dazwischen, Raster darüber
  const m = mach(), n = 5, pitch = m.y / n, gap = Math.min(6, pitch * 0.18), Hh = 15, poly = (pts, fill, stroke) => {
    g.beginPath(); pts.forEach(([x, y, z], i) => { const p = P2(x, y, z); i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]); }); g.closePath();
    g.fillStyle = fill; g.fill(); if (stroke) { g.strokeStyle = stroke; g.lineWidth = 0.8; g.stroke(); }
  };
  const sl = []; for (let i = 0; i < n; i++) sl.push([i * pitch + (i ? gap / 2 : 0), (i + 1) * pitch - (i < n - 1 ? gap / 2 : 0)]);
  for (let i = 0; i < n - 1; i++) poly([[0, sl[i][1], -Hh * 0.6], [m.x, sl[i][1], -Hh * 0.6], [m.x, sl[i + 1][0], -Hh * 0.6], [0, sl[i + 1][0], -Hh * 0.6]], '#3a424a');   // Nutgrund
  const order = sl.map((y, i) => [dep(m.x / 2, (y[0] + y[1]) / 2, 0), i]).sort((a, b) => b[0] - a[0]);
  order.forEach(([, i]) => {
    const [y0, y1] = sl[i], z1 = -Hh, faces = [
      [[[0, y0, 0], [m.x, y0, 0], [m.x, y0, z1], [0, y0, z1]], '#8e969d', dep(m.x / 2, y0, z1 / 2)],
      [[[0, y1, 0], [m.x, y1, 0], [m.x, y1, z1], [0, y1, z1]], '#a2a9b0', dep(m.x / 2, y1, z1 / 2)],
      [[[0, y0, 0], [0, y1, 0], [0, y1, z1], [0, y0, z1]], '#9ba3aa', dep(0, (y0 + y1) / 2, z1 / 2)],
      [[[m.x, y0, 0], [m.x, y1, 0], [m.x, y1, z1], [m.x, y0, z1]], '#9ba3aa', dep(m.x, (y0 + y1) / 2, z1 / 2)],
      [[[0, y0, 0], [m.x, y0, 0], [m.x, y1, 0], [0, y1, 0]], '#c8ced4', dep(m.x / 2, (y0 + y1) / 2, 0)]];
    faces.sort((a, b) => b[2] - a[2]).forEach(([pts, col]) => poly(pts, col, 'rgba(70,80,90,0.55)'));
  });
  if (below) return;
  // Raster über dem Tisch (alle 10 mm, alle 50 mm kräftiger)
  const gs = V3.grid || 10;
  for (const [step, a, w] of [[gs, 0.3, 0.7], [gs * 5, 0.5, 1.1]]) {
    g.strokeStyle = 'rgba(20,45,85,' + a + ')'; g.lineWidth = w; g.beginPath();
    for (let x = 0; x <= m.x + 1e-6; x += step) { const p = P2(x, 0, 0), q = P2(x, m.y, 0); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); }
    for (let y = 0; y <= m.y + 1e-6; y += step) { const p = P2(0, y, 0), q = P2(m.x, y, 0); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); }
    g.stroke();
  }
  // mm-Beschriftung am Tischrand: wandert beim Drehen mit und liegt immer an der dem Betrachter näheren Kante
  const px = (a, b) => Math.hypot(P2(a[0], a[1], 0)[0] - P2(b[0], b[1], 0)[0], P2(a[0], a[1], 0)[1] - P2(b[0], b[1], 0)[1]);
  const st = [10, 25, 50, 100, 200].find(v => v * (px([0, 0], [m.x, 0]) / m.x) >= 44) || 200;
  const yN = dep(m.x / 2, 0, 0) <= dep(m.x / 2, m.y, 0) ? 0 : m.y, xN = dep(0, m.y / 2, 0) <= dep(m.x, m.y / 2, 0) ? 0 : m.x;
  const oy = yN === 0 ? -1 : 1, ox = xN === 0 ? -1 : 1, off = Math.max(5, m.y * 0.03);
  g.save(); g.font = '11px sans-serif'; g.fillStyle = 'rgba(205,218,235,0.95)'; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let x = 0; x <= m.x + 1e-6; x += st) { const p = P2(x, yN + oy * off, 0); g.fillText(String(Math.round(x * 100) / 100), p[0], p[1]); }
  for (let y = st; y <= m.y + 1e-6; y += st) { const p = P2(xN + ox * off, y, 0); g.fillText(String(Math.round(y * 100) / 100), p[0], p[1]); }
  g.restore();
}
function raised3d(g, P2, dep, s) {
  const cutters = D.shapes.filter(q => isCutter(q) && q.x + q.w / 2 >= s.x && q.x + q.w / 2 <= s.x + s.w && q.y + q.h / 2 >= s.y && q.y + q.h / 2 <= s.y + s.h);
  // Erhabener Körper als echter 3D-Körper, der auf dem Tisch steht (Fusspunkt Z=0, Höhe = Tiefe)
  const a = s.w / 2, b = s.h / 2, d = Math.max(0.1, s.depth || 1), k = s.kind, cx = s.x + a, cy = s.y + b, rot = (s.rot || 0) * Math.PI / 180, c = Math.cos(rot), sn = Math.sin(rot);
  const dir = s.dir || 'x+', cl = (v, lo, hi) => Math.max(lo, Math.min(hi, v)), round = ['dome', 'cylinder', 'cone_up', 'frustum'].includes(k);
  const cs = Math.max(0.4, Math.max(s.w, s.h) / (V3.drag ? 26 : 56)), nu = Math.ceil(a / cs) + 1, nv = Math.ceil(b / cs) + 1;
  const hz = (u, v) => {
    const rn2 = (u / a) ** 2 + (v / b) ** 2;
    if (round) { if (rn2 > 1) return 0; const rn = Math.sqrt(rn2); return d * (k === 'cylinder' ? 1 : k === 'cone_up' ? 1 - rn : k === 'frustum' ? cl((1 - rn) / 0.5, 0, 1) : Math.sqrt(1 - rn2)); }
    if (Math.abs(u) > a + 1e-9 || Math.abs(v) > b + 1e-9) return 0;
    let hp = 1;
    if (k === 'pyramid') hp = 1 - Math.max(Math.abs(u) / a, Math.abs(v) / b);
    else if (k === 'wedge') hp = 1 - (dir === 'x+' ? (u + a) / s.w : dir === 'x-' ? (a - u) / s.w : dir === 'y+' ? (v + b) / s.h : (b - v) / s.h);
    else if (k === 'roof') hp = 1 - ((s.dir || 'x') !== 'y' ? Math.abs(v) / b : Math.abs(u) / a);
    return d * cl(hp, 0, 1);
  };
  const W = 2 * nu + 1, Hn = 2 * nv + 1, Z = new Float32Array(W * Hn), PX = new Float32Array(W * Hn), PY = new Float32Array(W * Hn);
  for (let j = 0; j < Hn; j++) for (let i = 0; i < W; i++) {
    const u = (i - nu) * cs, v = (j - nv) * cs, id = j * W + i;
    Z[id] = hz(u, v); PX[id] = cx + u * c - v * sn; PY[id] = cy + u * sn + v * c;
    if (Z[id] > 0) cutters.forEach(q => {      // Bohrungen / Abfräsungen in diesem Körper
      const qa = q.w / 2, qb = q.h / 2, qr = (q.rot || 0) * Math.PI / 180, ex = PX[id] - (q.x + qa), ey = PY[id] - (q.y + qb), qu = ex * Math.cos(qr) + ey * Math.sin(qr), qv = -ex * Math.sin(qr) + ey * Math.cos(qr);
      const inside = q.kind === 'bore' ? (qu / qa) ** 2 + (qv / qb) ** 2 <= 1 : Math.abs(qu) <= qa && Math.abs(qv) <= qb;
      if (inside) Z[id] = Math.min(Z[id], Math.max(0, d - Math.max(0.05, q.depth || 1)));
    });
  }
  const cells = [];
  for (let j = 0; j < Hn - 1; j++) for (let i = 0; i < W - 1; i++) {
    const i0 = j * W + i, i1 = i0 + 1, i2 = i0 + W + 1, i3 = i0 + W;
    if (Z[i0] <= 0 && Z[i1] <= 0 && Z[i2] <= 0 && Z[i3] <= 0) continue;
    cells.push([i0, i1, i2, i3, dep((PX[i0] + PX[i2]) / 2, (PY[i0] + PY[i2]) / 2, (Z[i0] + Z[i2]) / 2)]);
  }
  cells.sort((p, q) => q[4] - p[4]);
  g.lineWidth = 0.6; g.lineJoin = 'round';
  cells.forEach(([i0, i1, i2, i3]) => {
    const A = [PX[i0], PY[i0], Z[i0]], B = [PX[i1], PY[i1], Z[i1]], Dd = [PX[i3], PY[i3], Z[i3]];
    const e1 = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], e2 = [Dd[0] - A[0], Dd[1] - A[1], Dd[2] - A[2]];
    let n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]; const nl = Math.hypot(n[0], n[1], n[2]) || 1; n = n.map(v => v / nl);
    if (n[2] < 0) n = n.map(v => -v);
    const sh = Math.max(0.35, Math.min(1.2, 0.55 + 0.5 * (n[0] * -0.5 + n[1] * 0.6 + n[2] * 0.62)));
    const col = rgbs(matC()[1], sh);
    g.beginPath(); [i0, i1, i2, i3].forEach((id, t) => { const p = P2(PX[id], PY[id], Z[id]); t ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]); }); g.closePath();
    g.fillStyle = col; g.strokeStyle = col; g.fill(); g.stroke();
  });
}
// Material in 3D: der Fräsbereich, sonst automatisch die äusserste Kontur (Kreis oder Rechteck), die alle anderen Formen umschliesst
// Materialfarben der 3D-Ansicht: Oberfläche (c0) und Farbe in der Tiefe (c1)
const MATS = { nuss: ['Nussbaum', [132, 90, 60], [46, 29, 20]], ahorn: ['Ahorn hell', [226, 198, 152], [128, 96, 62]], eiche: ['Eiche', [196, 152, 98], [96, 64, 38]], alu: ['Aluminium', [178, 186, 196], [72, 80, 92]], messing: ['Messing', [204, 164, 62], [96, 70, 22]], schwarz: ['Acryl schwarz', [56, 60, 68], [176, 182, 194]], weiss: ['Kunststoff weiss', [234, 236, 240], [118, 128, 148]], blau: ['Alu blau eloxiert', [62, 112, 192], [18, 38, 88]] };
V3.mat = C.load('cnc-draw-mat', 'nuss'); V3.custom = C.load('cnc-draw-matc', null);
if (V3.mat === 'custom' && !(V3.custom && /^#[0-9a-f]{6}$/i.test(V3.custom.hex))) V3.mat = 'nuss';
if (V3.mat !== 'custom' && !MATS[V3.mat]) V3.mat = 'nuss';
function customMat() {   // Farbe eines im Reiter Fräsen gewählten Materials (Hex): Oberfläche = Farbe, Tiefe = dunkler (bei dunklen Materialien heller)
  const h = V3.custom.hex, c0 = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), lum = 0.3 * c0[0] + 0.59 * c0[1] + 0.11 * c0[2];
  return [V3.custom.name, c0, lum < 90 ? c0.map(v => Math.min(255, v + 120)) : c0.map(v => v * 0.45)];
}
const matC = () => V3.ov ? [V3.ov.name, hexRgb(V3.ov.hex), hexRgb(V3.ov.hex).map(v => v * 0.45)] : (V3.mat === 'custom' ? customMat() : MATS[V3.mat]);
const hex2 = c => '#' + c.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
function matList() {   // alle wählbaren Materialien: Darstellungsfarben + Materialien aus dem Reiter Fräsen
  const a = Object.values(MATS).map(v => ({ name: v[0], hex: hex2(v[1]) })), seen = new Set(a.map(x => x.name));
  (C.materials || []).forEach(m => { if (!seen.has(m.n)) a.push({ name: m.n, hex: m.c }); });
  return a;
}
const hexRgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
function setShapeMat(i, m) { const s = D.shapes[i]; if (!s) return; pushUndo(); if (m) s.mat = { hex: m.hex, name: m.name }; else delete s.mat; changed(); }
C.setMaterial = (hex, name) => {   // wird beim Wählen eines Materials im Reiter Fräsen aufgerufen
  if (!/^#[0-9a-f]{6}$/i.test(hex || '')) return;
  V3.custom = { hex, name: 'Fräsen: ' + name }; V3.mat = 'custom'; C.store('cnc-draw-matc', V3.custom); C.store('cnc-draw-mat', 'custom'); fillMatSel(); redraw();
};
const rgbs = (c, f) => 'rgb(' + Math.min(255, c[0] * f | 0) + ',' + Math.min(255, c[1] * f | 0) + ',' + Math.min(255, c[2] * f | 0) + ')';
function fillMatSel() {
  $('#d3dMat').innerHTML = (V3.custom ? '<option value="custom">' + V3.custom.name + '</option>' : '') + Object.entries(MATS).map(([k, v]) => '<option value="' + k + '">' + v[0] + '</option>').join(''); $('#d3dMat').value = V3.mat;
}
fillMatSel();
$('#d3dMat').onchange = () => { V3.mat = $('#d3dMat').value; C.store('cnc-draw-mat', V3.mat); redraw(); };
function matZone() {
  if (D.zone && D.zone.kind) return D.zone;
  const L = D.shapes.filter(s => !s.hidden && s.type !== 'solid');
  let best = null, ba = 0;
  L.forEach(s => {
    if (!(s.type === 'rect' || (s.type === 'ellipse' && Math.abs(s.rx - s.ry) < 1e-6)) || s.rot || (s.r && s.type === 'rect')) return;
    if (['pocket', 'clear', 'helix', 'thread', 'inside'].includes(s.op)) return;
    const b = bbox(s);
    if (!L.every(o => { const c = bbox(o); return c[0] >= b[0] - 0.01 && c[1] >= b[1] - 0.01 && c[2] <= b[2] + 0.01 && c[3] <= b[3] + 0.01; })) return;
    const a = (b[2] - b[0]) * (b[3] - b[1]); if (a > ba) { ba = a; best = s; }
  });
  if (!best) return null;
  const b = bbox(best), t = Object.assign(best.depth > 0 ? { t: best.depth } : {}, best.mat ? { mat: best.mat } : {});
  return Object.assign(best.type === 'ellipse' ? { kind: 'circle', x: (b[0] + b[2]) / 2, y: (b[1] + b[3]) / 2, w: b[2] - b[0] } : { kind: 'rect', x: b[0], y: b[1], w: b[2] - b[0], h: b[3] - b[1] }, t);
}
function stock3d(g, P2, dep, T) {
  // Rohling: Quader auf dem Tisch (Oberseite Z=0), nur im Bereich der Formen
  const z = matZone();
  if (z && z.kind === 'circle') {   // rundes Plättchen: Seitenflächen + Oberseite
    const N = 72, r = z.w / 2, ring = (zz) => Array.from({ length: N }, (_, i) => [z.x + r * Math.cos(2 * Math.PI * i / N), z.y + r * Math.sin(2 * Math.PI * i / N), zz]);
    const top = ring(0), bot = ring(-T), faces = [];
    for (let i = 0; i < N; i++) { const k = (i + 1) % N; faces.push([[top[i], top[k], bot[k], bot[i]], rgbs(matC()[1], 0.75), dep((top[i][0] + top[k][0]) / 2, (top[i][1] + top[k][1]) / 2, -T / 2)]); }
    faces.sort((a, b) => b[2] - a[2]);
    faces.push([top, rgbs(matC()[1], 1), 1e9]);
    faces.forEach(([pts, col, d]) => { g.beginPath(); pts.forEach(([x, y, zz], i) => { const p = P2(x, y, zz); i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]); }); g.closePath(); g.fillStyle = col; g.fill(); if (d === 1e9) { g.strokeStyle = 'rgba(60,45,25,0.6)'; g.lineWidth = 0.8; g.stroke(); } });
    return;
  }
  const sb = z ? [z.x, z.y, z.x + z.w, z.y + z.h] : shapesBox(), m = mach(); if (!sb) return;
  const pad = z ? 0 : 5, x0 = Math.max(0, sb[0] - pad), y0 = Math.max(0, sb[1] - pad), x1 = Math.min(m.x, sb[2] + pad), y1 = Math.min(m.y, sb[3] + pad);
  const faces = [
    [[[x0, y0, 0], [x1, y0, 0], [x1, y0, -T], [x0, y0, -T]], rgbs(matC()[1], 0.68), dep((x0 + x1) / 2, y0, -T / 2)],
    [[[x0, y1, 0], [x1, y1, 0], [x1, y1, -T], [x0, y1, -T]], rgbs(matC()[1], 0.78), dep((x0 + x1) / 2, y1, -T / 2)],
    [[[x0, y0, 0], [x0, y1, 0], [x0, y1, -T], [x0, y0, -T]], rgbs(matC()[1], 0.72), dep(x0, (y0 + y1) / 2, -T / 2)],
    [[[x1, y0, 0], [x1, y1, 0], [x1, y1, -T], [x1, y0, -T]], rgbs(matC()[1], 0.72), dep(x1, (y0 + y1) / 2, -T / 2)],
    [[[x0, y0, 0], [x1, y0, 0], [x1, y1, 0], [x0, y1, 0]], rgbs(matC()[1], 1), dep((x0 + x1) / 2, (y0 + y1) / 2, 0)]];
  faces.sort((a, b) => b[2] - a[2]).forEach(([pts, col]) => {
    g.beginPath(); pts.forEach(([x, y, z], i) => { const p = P2(x, y, z); i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]); }); g.closePath();
    g.fillStyle = col; g.fill(); g.strokeStyle = 'rgba(60,45,25,0.6)'; g.lineWidth = 0.8; g.stroke();
  });
}
const anaOnly3 = () => D.shapes.length > 0 && D.shapes.every(s => s.type === 'solid');
function body3d(g, P2, dep) {
  // Werkstück-Oberfläche aus der Abtrags-Simulation als schattiertes Gitter (hinten zuerst gezeichnet)
  const f = anaOnly3() ? solidsField() : simField(), m = mach(), sb0 = shapesBox(), span = sb0 ? Math.max(sb0[2] - sb0[0], sb0[3] - sb0[1]) + 10 : Math.max(m.x, m.y), cell = Math.max(f.res, Math.min(Math.max(m.x, m.y) / (V3.drag ? 70 : 120), span / (V3.drag ? 45 : 90))), k = Math.max(1, Math.round(cell / f.res)), h2 = Math.floor(k / 2);
  const gx = Math.floor((f.nx - 1) / k), gy = Math.floor((f.ny - 1) / k), W = gx + 1, Z = new Float32Array(W * (gy + 1));
  for (let j = 0; j <= gy; j++) for (let i = 0; i <= gx; i++) {
    let z = 0; const ci = i * k, cj = j * k;
    for (let b = Math.max(0, cj - h2); b <= Math.min(f.ny - 1, cj + h2); b++) for (let a = Math.max(0, ci - h2); a <= Math.min(f.nx - 1, ci + h2); a++) { const v = f.hgt[b * f.nx + a]; if (v < z) z = v; }
    Z[j * W + i] = z;
  }
  const sb = shapesBox(); if (!sb) return;
  const wx0 = Math.max(0, sb[0] - 5), wy0 = Math.max(0, sb[1] - 5), wx1 = Math.min(m.x, sb[2] + 5), wy1 = Math.min(m.y, sb[3] + 5);
  const cs = k * f.res, order = [];
  for (let j = 0; j < gy; j++) for (let i = 0; i < gx; i++) if ((i + .5) * cs >= wx0 && (i + .5) * cs <= wx1 && (j + .5) * cs >= wy0 && (j + .5) * cs <= wy1) order.push([i, j, dep((i + .5) * cs, (j + .5) * cs, 0)]);
  order.sort((a, b) => b[2] - a[2]);
  const zm = Math.min(-0.001, f.zmin), L = [-0.5, 0.6, 0.62];
  g.lineWidth = 0.6; g.lineJoin = 'round';
  order.forEach(([i, j]) => {
    const z00 = Z[j * W + i], z10 = Z[j * W + i + 1], z01 = Z[(j + 1) * W + i], z11 = Z[(j + 1) * W + i + 1], x = i * cs, y = j * cs;
    const dx = ((z10 + z11) - (z00 + z01)) / (2 * cs), dy = ((z01 + z11) - (z00 + z10)) / (2 * cs);
    const sh = Math.max(0.3, Math.min(1.25, (-dx * L[0] - dy * L[1] + L[2]) / Math.hypot(dx, dy, 1) * 1.15)), d = Math.min(1, -((z00 + z10 + z01 + z11) / 4) / -zm);
    const c0 = matC()[1], c1 = matC()[2], col = rgbs([c0[0] + (c1[0] - c0[0]) * d, c0[1] + (c1[1] - c0[1]) * d, c0[2] + (c1[2] - c0[2]) * d], sh);
    const a = P2(x, y, z00), b = P2(x + cs, y, z10), c = P2(x + cs, y + cs, z11), e = P2(x, y + cs, z01);
    g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.lineTo(c[0], c[1]); g.lineTo(e[0], e[1]); g.closePath();
    g.fillStyle = col; g.strokeStyle = col; g.fill(); g.stroke();
  });
}
function fixtures3d(g, P2, dep, zb0, part, ref) {   // Spannmittel als Quader/Zylinder von der Tischoberfläche (zb) bis zur Höhe z
  const dRef = dep(ref[0], ref[1], 0), faces = [];
  FX.forEach((f, i) => {
    const cx = f.type === 'rect' ? f.x + f.w / 2 : f.x, cy = f.type === 'rect' ? f.y + f.h / 2 : f.y, far = dep(cx, cy, 0) > dRef;
    if ((part === 'far') !== far) return;
    const zt = Math.max(zb0 + 0.5, +f.z || 0), sel = i === FXSEL, zb = +f.d > 0 ? Math.max(zb0, zt - f.d) : zb0;
    const side = (pts, k) => faces.push([pts, k, dep((pts[0][0] + pts[2][0]) / 2, (pts[0][1] + pts[2][1]) / 2, (zb + zt) / 2), sel]);
    if (f.type === 'rect') {
      const x0 = f.x, x1 = f.x + f.w, y0 = f.y, y1 = f.y + f.h;
      side([[x0, y0, zb], [x1, y0, zb], [x1, y0, zt], [x0, y0, zt]], 0.62); side([[x0, y1, zb], [x1, y1, zb], [x1, y1, zt], [x0, y1, zt]], 0.8);
      side([[x0, y0, zb], [x0, y1, zb], [x0, y1, zt], [x0, y0, zt]], 0.7); side([[x1, y0, zb], [x1, y1, zb], [x1, y1, zt], [x1, y0, zt]], 0.7);
      faces.push([[[x0, y0, zt], [x1, y0, zt], [x1, y1, zt], [x0, y1, zt]], 1, dep(cx, cy, zt) - 1e-3, sel]);
    } else {
      const N = 36, r = f.r, ring = z => Array.from({ length: N }, (_, k) => [f.x + r * Math.cos(2 * Math.PI * k / N), f.y + r * Math.sin(2 * Math.PI * k / N), z]);
      const b = ring(zb), t = ring(zt);
      for (let k = 0; k < N; k++) { const n = (k + 1) % N, a = 2 * Math.PI * (k + 0.5) / N; faces.push([[b[k], b[n], t[n], t[k]], 0.62 + 0.3 * Math.cos(a - 2.2), dep((b[k][0] + b[n][0]) / 2, (b[k][1] + b[n][1]) / 2, (zb + zt) / 2), sel]); }
      faces.push([t, 1, dep(f.x, f.y, zt) - 1e-3, sel]);
    }
  });
  faces.sort((a, b) => b[2] - a[2]).forEach(([pts, k, , sel]) => {
    g.beginPath(); pts.forEach(([x, y, z], i) => { const p = P2(x, y, z); i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]); }); g.closePath();
    g.fillStyle = 'rgb(' + (210 * k | 0) + ',' + (70 * k | 0) + ',' + (78 * k | 0) + ')'; g.fill(); g.strokeStyle = sel ? '#ffd166' : 'rgba(60,20,24,0.7)'; g.lineWidth = sel ? 1.6 : 0.8; g.stroke();
  });
}
function draw3d() {
  const r = { width: W, height: H }, g = ctx; g.setTransform(dpr, 0, 0, dpr, 0, 0); g.setLineDash([]); g.globalAlpha = 1; g.textAlign = 'start'; g.lineCap = 'butt';
  g.fillStyle = '#0d1014'; g.fillRect(0, 0, r.width, r.height);
  const m = mach(), cx = m.x / 2, cy = m.y / 2, R = V3.R, below = R[8] < 0;
  const DC = Math.hypot(m.x, m.y) * 2.2;
  const mz = matZone(); V3.ov = mz && mz.mat ? mz.mat : null; const T = mz && mz.t > 0 ? mz.t : Math.max(V3.t || 10, ...D.shapes.map(q => (q.op === 'none' || q.hidden ? 0 : (q.depth || 0)) + 0.1)), anaOnly = D.shapes.length > 0 && D.shapes.every(s => s.type === 'solid'), recessed = D.shapes.some(s => s.type === 'solid' && !s.hidden && !SOLID_RAISED.includes(s.kind) && !onHost(s)), body = $('#d3dBody').checked && (anaOnly || D.path);
  const vw = (x, y, z) => { const p = x - cx, q = y - cy; return [R[0] * p + R[1] * q + R[2] * z, R[3] * p + R[4] * q + R[5] * z, R[6] * p + R[7] * q + R[8] * z]; };
  const proj = (x, y, z) => { const v = vw(x, y, z), f = DC / Math.max(DC * 0.2, DC - v[2]); return [v[0] * f, v[1] * f]; };   // Zentralperspektive
  const dep = (x, y, z) => -vw(x, y, z)[2];
  // feste Skalierung (Tischmitte = Drehpunkt), damit der Tisch beim Drehen nicht «atmet»
  const sc = V3.zoom * Math.min(r.width, r.height * 1.25) * 0.62 / Math.hypot(m.x, m.y);
  const ox = r.width / 2 + (V3.px || 0), oy = r.height / 2 + (V3.py || 0);
  const P2 = (x, y, z) => { const p = proj(x, y, z); return [ox + p[0] * sc, oy - p[1] * sc]; };
  { // Tischplatte / Rohling (Oberseite)
    const Ts = body && !below && (!anaOnly || recessed) ? T : 0;      // Rohling liegt auf dem Tisch: Tischoberfläche bei Z = -Materialdicke
    table3d(g, Ts ? (x, y, z) => P2(x, y, z - Ts) : P2, Ts ? (x, y, z) => dep(x, y, z - Ts) : dep, below);
    const sbx = shapesBox(), refC = sbx ? [(sbx[0] + sbx[2]) / 2, (sbx[1] + sbx[3]) / 2] : [m.x / 2, m.y / 2];
    V3.fx = { zb: -Ts, ref: refC };
    if (!below) fixtures3d(g, P2, dep, -Ts, 'far', refC);
    if (Ts) stock3d(g, P2, dep, Ts);
    V3.map = { ox, oy, sc, cx, cy, DC };
    if (below) { rings3d(g, P2, dep, cx, cy, Math.hypot(m.x, m.y) * 0.56); return; }
  if (body && (!anaOnly || recessed)) {
    const z = matZone();
    g.save();
    if (z) {   // Oberfläche nur im Fräsbereich zeigen
      g.beginPath();
      if (z.kind === 'circle') for (let i = 0; i <= 72; i++) { const a = 2 * Math.PI * i / 72, p = P2(z.x + z.w / 2 * Math.cos(a), z.y + z.w / 2 * Math.sin(a), 0); i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]); }
      else [[z.x, z.y], [z.x + z.w, z.y], [z.x + z.w, z.y + z.h], [z.x, z.y + z.h]].forEach(([x, y], i) => { const p = P2(x, y, 0); i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]); });
      g.closePath(); g.clip();
    }
    body3d(g, P2, dep); g.restore();
  }
  fixtures3d(g, P2, dep, V3.fx.zb, 'near', V3.fx.ref);
  if (body && anaOnly) D.shapes.filter(q => !q.hidden && SOLID_RAISED.includes(q.kind)).map(q => [dep(q.x + q.w / 2, q.y + q.h / 2, 0), q]).sort((p, q) => q[0] - p[0]).forEach(([, q]) => raised3d(g, P2, dep, q));
  const o0 = P2(0, 0, 0), ax = P2(25, 0, 0), ay = P2(0, 25, 0);
    g.lineWidth = 2; g.strokeStyle = '#e5534b'; g.beginPath(); g.moveTo(o0[0], o0[1]); g.lineTo(ax[0], ax[1]); g.stroke();
    g.strokeStyle = '#3fb950'; g.beginPath(); g.moveTo(o0[0], o0[1]); g.lineTo(ay[0], ay[1]); g.stroke();
    g.fillStyle = '#e5534b'; g.fillText('X', ax[0] + 4, ax[1]); g.fillStyle = '#3fb950'; g.fillText('Y', ay[0] + 4, ay[1]);
  }
  D.shapes.filter(s => !s.hidden).forEach(sh => {   // gezeichnete Formen auf der Tischoberfläche
    g.strokeStyle = OPCOL[sh.type === 'drill' ? 'drill' : (sh.type === 'solid' ? 'solid' : (sh.op || 'on'))] || '#8ab4f8'; g.lineWidth = sh === D.shapes[D.sel] ? 2.8 : 1.4; g.beginPath();
    if (sh.type === 'drill') { const q = P2(sh.x, sh.y, 0); g.arc(q[0], q[1], Math.max(2, sc * (getSettings().tool_dia || 1) / 2), 0, 7); }
    else if (sh.type === 'text') {
      const tp = textPaths(sh); if (!tp) return;
      const xf = tXf(sh); g.beginPath(); tp.paths.forEach((pts, i) => { pts.forEach(([x, y], k) => { const w = xf(x, y), q = P2(w[0], w[1], 0); k ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]); }); if (tp.closed[i]) g.closePath(); });
      g.stroke(); return;
    }
    else { const gm = polyOf(sh); gm.pts.forEach((pt, i) => { const q = P2(pt[0], pt[1], 0); i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]); }); if (gm.closed) g.closePath(); }
    g.stroke();
  });
  if (!D.path || body) { rings3d(g, P2, dep, cx, cy, Math.hypot(m.x, m.y) * 0.56); return; }
  const s = D.path.segs, n = Math.floor(s.length / 7), zmin = Math.min(D.path.bbox[2], -0.001);
  const step = V3.drag && n > 40000 ? Math.ceil(n / 40000) : 1;
  const cols = ['#e7d28a', '#e8bf59', '#e8a73a', '#e08a2b', '#cf6a1f'], grp = [[], [], [], [], []];
  for (let i = 0; i < n; i += step) {
    const o = i * 7;
    if (s[o + 6] === 0 || (s[o] === s[o + 2] && s[o + 1] === s[o + 3])) continue;
    const z = s[o + 4];
    grp[z >= -0.001 ? 0 : Math.min(4, 1 + Math.floor(Math.min(1, z / zmin) * 3.999))].push(o);
  }
  g.lineWidth = 1.2; g.lineCap = 'round';
  grp.forEach((arr, k) => {
    if (!arr.length) return; g.beginPath(); g.strokeStyle = cols[k];
    arr.forEach(o => { const a = P2(s[o], s[o + 1], s[o + 4]), b = P2(s[o + 2], s[o + 3], s[o + 4]); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); });
    g.stroke();
  });
  rings3d(g, P2, dep, cx, cy, Math.hypot(m.x, m.y) * 0.56);
}
function rings3d(g, P2, dep, cx, cy, rr) {
  // Drehringe: rot = um X, grün = um Y, blau = um Z. Ring anfassen und ziehen = um diese Achse drehen.
  const N = 72, d0 = dep(cx, cy, 0), defs = [['x', '#ff4d4d', [0, 1, 0], [0, 0, 1], [1, 0, 0]], ['y', '#3fdc6a', [0, 0, 1], [1, 0, 0], [0, 1, 0]], ['z', '#4c8dff', [1, 0, 0], [0, 1, 0], [0, 0, 1]]];
  V3.rings = [];
  g.save(); g.lineCap = 'round'; g.setLineDash([]);
  defs.forEach(([name, col, e1, e2, axis]) => {
    const pts = [];
    for (let i = 0; i <= N; i++) { const t = 2 * Math.PI * i / N, c = Math.cos(t) * rr, s2 = Math.sin(t) * rr, x = cx + c * e1[0] + s2 * e2[0], y = cy + c * e1[1] + s2 * e2[1], z = c * e1[2] + s2 * e2[2]; const p = P2(x, y, z); pts.push([p[0], p[1], dep(x, y, z) < d0]); }
    V3.rings.push({ name, axis, pts });
    for (const front of [false, true]) {
      g.strokeStyle = col; g.globalAlpha = front ? 0.95 : 0.3; g.lineWidth = front ? 2.6 : 1.4; g.beginPath(); let pen = false;
      for (let i = 0; i < N; i++) { const a = pts[i], b = pts[i + 1], isF = (a[2] && b[2]); if (isF !== front) { pen = false; continue; } if (!pen) { g.moveTo(a[0], a[1]); pen = true; } g.lineTo(b[0], b[1]); }
      g.stroke();
    }
  });
  g.restore();
}
$('#d3dBtn').onclick = toggle3d;
// ------------------------------------------------------------------ Abtrag-Vorschau
const isCutter = q => q.type === 'solid' && !q.hidden && (q.kind === 'bore' || q.kind === 'cutout');
const onHost = q => isCutter(q) && D.shapes.some(r => r.type === 'solid' && !r.hidden && SOLID_RAISED.includes(r.kind) && q.x + q.w / 2 >= r.x && q.x + q.w / 2 <= r.x + r.w && q.y + q.h / 2 >= r.y && q.y + q.h / 2 <= r.y + r.h);
function solidsField() {
  // Sofortige 3D-Ansicht der 3D-Körper direkt aus den Massen (ohne G-Code-Berechnung)
  const key = JSON.stringify(D.shapes.filter(s => s.type === 'solid' && !s.hidden && !SOLID_RAISED.includes(s.kind) && !onHost(s)));
  if (D.anaCache && D.anaCache.key === key) return D.anaCache;
  const m = mach(), res = 0.4, nx = Math.ceil(m.x / res), ny = Math.ceil(m.y / res), hgt = new Float32Array(nx * ny);
  const cl = (v, a, b) => Math.max(a, Math.min(b, v));
  D.shapes.forEach(s => {
    if (s.type !== 'solid' || s.hidden || SOLID_RAISED.includes(s.kind) || onHost(s)) return;   // erhabene Körper stehen separat auf dem Tisch
    const k = s.kind, a = s.w / 2, b = s.h / 2, d = Math.max(0.001, s.depth || 1), raised = SOLID_RAISED.includes(k), mg = raised ? (s.margin == null ? 3 : s.margin) : 0;
    const cx = s.x + a, cy = s.y + b, rot = (s.rot || 0) * Math.PI / 180, c = Math.cos(rot), sn = Math.sin(rot), ext = Math.hypot(a + mg, b + mg);
    const i0 = Math.max(0, Math.floor((cx - ext) / res)), i1 = Math.min(nx - 1, Math.ceil((cx + ext) / res)), j0 = Math.max(0, Math.floor((cy - ext) / res)), j1 = Math.min(ny - 1, Math.ceil((cy + ext) / res));
    const round = ['sphere', 'cone', 'dome', 'cylinder', 'cone_up', 'frustum', 'bore'].includes(k), dir = s.dir || (k === 'roof' || k.startsWith('groove') ? 'x' : 'x+');
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const dx = (i + .5) * res - cx, dy = (j + .5) * res - cy, u = dx * c + dy * sn, v = -dx * sn + dy * c;
      let H = 0;
      const insR = Math.abs(u) <= a && Math.abs(v) <= b, mIn = Math.abs(u) <= a + mg && Math.abs(v) <= b + mg;
      if (round) {
        const rn2 = (u / a) ** 2 + (v / b) ** 2, ins = rn2 < 1, rn = Math.sqrt(Math.min(rn2, 1));
        if (k === 'sphere') { if (ins) { if (d <= a) { const R = (a * a + d * d) / (2 * d), r = rn * a; H = -(Math.sqrt(Math.max(R * R - r * r, 0)) - (R - d)); } else H = -d * Math.sqrt(1 - rn * rn); } }
        else if (k === 'cone') { if (ins) H = -d * (1 - rn); }
        else if (k === 'bore') { if (ins) H = -d; }
        else { const hp = k === 'cone_up' ? 1 - rn : k === 'cylinder' ? 1 : k === 'frustum' ? cl((1 - rn) / 0.5, 0, 1) : Math.sqrt(1 - rn * rn); H = ins ? -d * (1 - hp) : (mIn ? -d : 0); }
      } else if (k === 'box' || k === 'pyramid' || k === 'wedge' || k === 'roof') {
        let hp = 1;
        if (k === 'pyramid') hp = 1 - Math.max(Math.abs(u) / a, Math.abs(v) / b);
        else if (k === 'wedge') hp = 1 - (dir === 'x+' ? (u + a) / s.w : dir === 'x-' ? (a - u) / s.w : dir === 'y+' ? (v + b) / s.h : (b - v) / s.h);
        else if (k === 'roof') hp = 1 - (dir !== 'y' ? Math.abs(v) / b : Math.abs(u) / a);
        hp = cl(hp, 0, 1); H = insR ? -d * (1 - hp) : (mIn ? -d : 0);
      } else if (k === 'cutout') { if (insR) H = -d;
      } else if (k === 'ramp') {
        if (insR) H = -d * cl(dir === 'x+' ? (u + a) / s.w : dir === 'x-' ? (a - u) / s.w : dir === 'y+' ? (v + b) / s.h : (b - v) / s.h, 0, 1);
      } else if (k === 'groove_round' || k === 'groove_v') {
        const ax = dir !== 'y', L = ax ? a : b, Wd = ax ? b : a, lon = ax ? u : v, lat = ax ? v : u;
        if (Math.abs(lon) <= L && Math.abs(lat) <= Wd) { const q = cl(Math.abs(lat) / Wd, 0, 1);
          if (k === 'groove_v') H = -d * (1 - q); else if (d <= Wd) { const R = (Wd * Wd + d * d) / (2 * d), r = q * Wd; H = -(Math.sqrt(Math.max(R * R - r * r, 0)) - (R - d)); } else H = -d * Math.sqrt(1 - q * q); }
      } else if (insR) H = -d * 0.5;   // Höhenbild: nur angedeutet, genaue Form nach «Berechnen»
      if (H < hgt[j * nx + i]) hgt[j * nx + i] = H;
    }
  });
  let zmin = 0; for (let i = 0; i < hgt.length; i++) if (hgt[i] < zmin) zmin = hgt[i];
  D.anaCache = { key, hgt, nx, ny, res, zmin };
  return D.anaCache;
}
function simField() {
  const st = getSettings(), key = (st.tool_dia || 1) + '|' + st.tool_shape + '|' + st.tool_angle;
  if (D.simCache && D.simCache.path === D.path && D.simCache.key === key) return D.simCache;
  const m = mach(), toolD = Math.max(0.1, st.tool_dia || 1), r = toolD / 2;
  const shp = st.tool_shape || 'flat', half = Math.max(5, Math.min(75, (st.tool_angle || 60) / 2)) * Math.PI / 180;
  const prof = d => shp === 'ball' ? r - Math.sqrt(Math.max(0, r * r - d * d)) : (shp === 'vbit' ? d / Math.tan(half) : 0);   // Höhe der Werkzeugfläche über der Spitze
  const res = Math.max(0.2, Math.max(m.x, m.y) / 700), nx = Math.ceil(m.x / res), ny = Math.ceil(m.y / res);
  const hgt = new Float32Array(nx * ny);
  const s = D.path.segs, n = Math.floor(s.length / 7);
  let total = 0;
  for (let i = 0; i < n; i++) if (s[i * 7 + 6] === 1) total += Math.hypot(s[i * 7 + 2] - s[i * 7], s[i * 7 + 3] - s[i * 7 + 1]);
  const step = Math.max(res, r * 0.5, total / 2500000);
  const rc = Math.ceil(r / res);
  const stamp = (x, y, z) => {
    const cx = Math.round(x / res), cy = Math.round(y / res);
    for (let j = -rc; j <= rc; j++) { const yy = cy + j; if (yy < 0 || yy >= ny) continue;
      for (let k = -rc; k <= rc; k++) { const xx = cx + k; if (xx < 0 || xx >= nx) continue;
        if (k * k + j * j > rc * rc) continue; const id = yy * nx + xx, zz = shp === 'flat' ? z : z + prof(Math.hypot(k, j) * res); if (zz < hgt[id]) hgt[id] = Math.min(0, zz); } }
  };
  let zprev = 0;
  for (let i = 0; i < n; i++) {
    const o = i * 7, z1 = s[o + 4], z0 = zprev; zprev = z1;
    if (s[o + 6] !== 1 || Math.min(z0, z1) >= -1e-6) continue;
    const L = Math.hypot(s[o + 2] - s[o], s[o + 3] - s[o + 1]), k = Math.max(1, Math.ceil(L / step));
    for (let t = 0; t <= k; t++) { const f = t / k; stamp(s[o] + (s[o + 2] - s[o]) * f, s[o + 1] + (s[o + 3] - s[o + 1]) * f, Math.min(0, z0 + (z1 - z0) * f)); }
  }
  let zmin = 0, vol = 0; for (let i = 0; i < hgt.length; i++) { if (hgt[i] < zmin) zmin = hgt[i]; vol -= hgt[i]; }
  vol *= res * res;
  D.simCache = { path: D.path, key, hgt, nx, ny, res, zmin, vol };
  return D.simCache;
}
function runSim() {
  if (!D.path) return;
  const { hgt, nx, ny, res, zmin, vol } = simField();
  const cvs = $('#simCanvas'), W2 = nx, H2 = ny; cvs.width = W2; cvs.height = H2; cvs.style.aspectRatio = W2 + '/' + H2;
  const c = cvs.getContext('2d'), img = c.createImageData(W2, H2), fx = FLX() < 0, fy = FLY() > 0;
  const L = [-0.5, 0.6, 0.62];
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
    const h = hgt[y * nx + x], gx = (hgt[y * nx + Math.min(nx - 1, x + 1)] - hgt[y * nx + Math.max(0, x - 1)]) / (2 * res), gy = (hgt[Math.min(ny - 1, y + 1) * nx + x] - hgt[Math.max(0, y - 1) * nx + x]) / (2 * res);
    const nl = Math.hypot(gx, gy, 1), sh = Math.max(0.35, Math.min(1.25, (-gx * L[0] - gy * L[1] + L[2]) / nl * 1.15));
    const d = zmin < 0 ? Math.min(1, -h / -zmin) : 0;
    const R = (214 - 150 * d) * sh, G = (170 - 90 * d) * sh, B = (110 + 60 * d) * sh;
    const px = fx ? nx - 1 - x : x, py = fy ? ny - 1 - y : y;   // Y nach oben (bzw. gespiegelt wie die Ansicht)
    const o = (py * nx + px) * 4; img.data[o] = Math.min(255, R); img.data[o + 1] = Math.min(255, G); img.data[o + 2] = Math.min(255, B); img.data[o + 3] = 255;
  }
  c.putImageData(img, 0, 0);
  $('#simInfo').textContent = 'Tiefste Stelle ' + (-zmin).toFixed(2) + ' mm · Abtrag ca. ' + (vol / 1000).toFixed(2) + ' cm³ · Auflösung ' + res.toFixed(2) + ' mm';
}
$('#dSimBtn').onclick = () => { $('#simModal').classList.remove('hidden'); setTimeout(runSim, 30); };
$('#simClose').onclick = () => $('#simModal').classList.add('hidden');
$('#d3dClose').onclick = exit3d;
$('#d3dT').onchange = () => { V3.t = Math.max(+$('#d3dT').value || 10, D.path ? -D.path.bbox[2] + 0.1 : 0.1); draw3d(); };
$('#d3dBody').onchange = () => { draw3d(); need3dPath(); };
let spin = 0;
$('#d3dSpin').onchange = () => {
  cancelAnimationFrame(spin);
  const tick = () => { if (!$('#d3dSpin').checked || !V3.on) return; if (!V3.drag) { V3.R = mmul(V3.R, rotA([0, 0, 1], 0.012)); draw3d(); } spin = requestAnimationFrame(tick); };
  if ($('#d3dSpin').checked) tick();
};
$('#d3dView').onchange = () => { const v = $('#d3dView').value.split(','); V3.R = rFromYP(+v[0], +v[1]); draw3d(); };
(() => {
  const c = cv;
  const world = e => {   // Mausposition -> Tischkoordinate auf der Ebene z = 0 (Strahl durch die Kamera, Zentralperspektive)
    const M = V3.map, r = c.getBoundingClientRect(), R = V3.R; if (!M || Math.abs(R[8]) < 0.15) return null;
    const a = (e.clientX - r.left - M.ox) / M.sc, b = (M.oy - (e.clientY - r.top)) / M.sc;
    const den = R[2] * a + R[5] * b - R[8] * M.DC, t = -R[8] * M.DC / den; if (!isFinite(t) || t <= 0) return null;
    const va = t * a, vb = t * b, vc = M.DC * (1 - t);
    return [M.cx + R[0] * va + R[3] * vb + R[6] * vc, M.cy + R[1] * va + R[4] * vb + R[7] * vc];
  };
  const ringAt = e => {   // Drehring unter der Maus?
    const r = c.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top; let best = null;
    (V3.rings || []).forEach(rg => rg.pts.forEach((p, i) => { if (i === 0 || i >= rg.pts.length - 1) return; const d = Math.hypot(p[0] - mx, p[1] - my); if (d < 10 && (!best || d < best.d)) best = { d, rg, i }; }));
    if (!best) return null;
    const P = best.rg.pts, dt = 2 * Math.PI / (P.length - 1), a = P[best.i - 1], b = P[best.i + 1];
    return { axis: best.rg.axis, sx: (b[0] - a[0]) / (2 * dt), sy: (b[1] - a[1]) / (2 * dt), name: best.rg.name };
  };
  const startRot = e => { V3.drag = { x: e.clientX, y: e.clientY, R0: V3.R.slice(), px: V3.px || 0, py: V3.py || 0, pan: e.button === 1 || e.shiftKey }; };
  const stop = e => { e.stopImmediatePropagation(); e.preventDefault(); };
  // Capture-Phase: im 3D-Modus gehören alle Mausereignisse des Hauptfelds der 3D-Ansicht
  c.addEventListener('pointerdown', e => {
    if (!V3.on) { if (e.button === 2) V3.rc = { x: e.clientX, y: e.clientY }; return; }
    stop(e); try { c.setPointerCapture(e.pointerId); } catch (x) { /* ignorieren */ }
    if (e.button === 0 && !e.shiftKey) {
      const rg = ringAt(e);
      if (rg) { V3.drag = { ring: rg, x: e.clientX, y: e.clientY, R0: V3.R.slice() }; return; }
      const w = world(e);
      if (w) for (let i = D.shapes.length - 1; i >= 0; i--) {
        const s = D.shapes[i]; if (s.hidden || s.locked) continue;
        if (hit(s, w, 3 / V3.map.sc)) {
          D.sel = i; renderProps(); redraw();
          V3.drag = { move: true, idx: i, start: w, orig: clone(s), moved: false, x: e.clientX, y: e.clientY }; return;
        }
      }
    }
    startRot(e); if (e.button === 0 && !e.shiftKey) V3.drag.empty = true;
  }, true);
  c.addEventListener('pointermove', e => {
    if (!V3.on) {
      if (V3.rc && (e.buttons & 2) && Math.hypot(e.clientX - V3.rc.x, e.clientY - V3.rc.y) > 5) {   // rechte Taste gehalten + gezogen = Tisch kippen/drehen
        ptrs.delete(e.pointerId); D.drag = null; D.temp = null; V3.rc = null;
        enter3d(0, 90); startRot({ clientX: e.clientX - 0, clientY: e.clientY, button: 2, shiftKey: false }); V3.drag.x = e.clientX; V3.drag.y = e.clientY; stop(e);
      }
      return;
    }
    stop(e);
    if (!V3.drag) return;
    if (V3.drag.move) {
      const w = world(e), dr = V3.drag; if (!w) return;
      let dx = w[0] - dr.start[0], dy = w[1] - dr.start[1];
      if (!dr.moved && Math.hypot(e.clientX - dr.x, e.clientY - dr.y) < 4) return;
      if (D.snap > 0) { const b = bbox(dr.orig); dx = Math.round((b[0] + dx) / D.snap) * D.snap - b[0]; dy = Math.round((b[1] + dy) / D.snap) * D.snap - b[1]; }
      if (!dr.moved) { dr.moved = true; pushUndo(); }
      if (!dr.kids) dr.kids = kidIdx(dr.orig.uid).map(i => [i, clone(D.shapes[i])]);
      dr.kids.forEach(([i, o]) => { D.shapes[i] = clone(o); moveShape(D.shapes[i], dx, dy); });
      D.shapes[dr.idx] = clone(dr.orig); moveShape(D.shapes[dr.idx], dx, dy); redraw(); return;
    }
    if (V3.drag.pan) { V3.px = V3.drag.px + e.clientX - V3.drag.x; V3.py = V3.drag.py + e.clientY - V3.drag.y; draw3d(); return; }
    if (V3.drag.ring) {   // Ring: Drehung um die Achse, Winkel aus der Mausbewegung entlang des Rings
      const rg = V3.drag.ring, mx = e.clientX - V3.drag.x, my = e.clientY - V3.drag.y, n2 = rg.sx * rg.sx + rg.sy * rg.sy;
      if (n2 > 1e-6) V3.R = mmul(V3.drag.R0, rotA(rg.axis, (mx * rg.sx + my * rg.sy) / n2));
      draw3d(); return;
    }
    const th = (e.clientX - V3.drag.x) * 0.012, ph = (e.clientY - V3.drag.y) * 0.012;   // Kugel-Drehung (Trackball): beliebig in alle Richtungen
    V3.R = mmul(mmul(rotA([1, 0, 0], ph), rotA([0, 1, 0], th)), V3.drag.R0); draw3d();
  }, true);
  const up = e => {
    V3.rc = null;
    if (!V3.on) return;
    stop(e);
    const dr = V3.drag; if (!dr) return; V3.drag = null;
    if (dr.move && dr.moved) { changed(); need3dPath(); }
    else if (dr.empty && Math.hypot(e.clientX - dr.x, e.clientY - dr.y) < 4) exit3d();   // Klick ins Leere = zurück zur Draufsicht (2D)
    else draw3d();
  };
  c.addEventListener('pointerup', up, true); c.addEventListener('pointercancel', up, true);
  c.addEventListener('wheel', e => { if (!V3.on) return; stop(e); V3.zoom = Math.max(0.3, Math.min(8, V3.zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15))); draw3d(); }, { passive: false, capture: true });
})();

// ------------------------------------------------------------------ Start
C.onTab = name => {
  if (name !== 'draw') return;
  setTimeout(() => { resize(); if (!initSettings.done) { initSettings(); initSettings.done = true; refreshDrawings(); refreshTemplates(); } redraw(); }, 30);
};
(() => {
  const a = C.load('cnc-draw-autosave', null);
  if (a && Array.isArray(a.shapes)) { const seen = new Set(); D.shapes = a.shapes.filter(s => { const k = JSON.stringify(s); if (seen.has(k)) return false; seen.add(k); return true; }); if (a.stock) D.stock = a.stock; }   // genau doppelte Formen (z. B. mehrfach «Ganzer Tisch») entfallen
  D.snap = C.load('cnc-draw-snap', 1); $('#dSnap').value = String(D.snap);
  if ($('#dSnap').value !== String(D.snap)) { D.snap = 1; $('#dSnap').value = '1'; }
  setTool('select'); renderProps(); updateButtons();
})();
window.CNC.draw = D;


// ------------------------------------------------------------------ Frästisch kalibrieren (4 Ecken)
(function () {
  const KEY = 'cnc-tbl-cal', names = ['lo', 'ro', 'lu', 'ru'];
  let cal = {}; try { cal = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { cal = {}; }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(cal)); } catch (e) {} };
  const mean = a => a.reduce((s, v) => s + v, 0) / a.length;
  function result() {
    if (!names.every(n => cal[n])) return null;
    const xl = mean([cal.lo.m[0], cal.lu.m[0]]), xr = mean([cal.ro.m[0], cal.ru.m[0]]);
    const yb = mean([cal.lo.m[1], cal.ro.m[1]]), yt = mean([cal.lu.m[1], cal.ru.m[1]]);
    const skew = Math.max(Math.abs(cal.lo.m[0] - cal.lu.m[0]), Math.abs(cal.ro.m[0] - cal.ru.m[0]), Math.abs(cal.lo.m[1] - cal.ro.m[1]), Math.abs(cal.lu.m[1] - cal.ru.m[1]));
    const fx = xr < xl, fy = yt < yb;           // Achse läuft physisch rückwärts (X nach links / Y nach vorn)
    return { x: r3(Math.abs(xr - xl)), y: r3(Math.abs(yt - yb)), mx: r3(fx ? xr : xl), my: r3(fy ? yt : yb), fx, fy, skew: r3(skew) };
  }
  function ui() {
    names.forEach(n => { const e = $('#calv_' + n), c = cal[n]; e.textContent = c ? 'X ' + c.w[0].toFixed(2) + '  Y ' + c.w[1].toFixed(2) : '–'; e.parentElement.classList.toggle('done', !!c); });
    const r = result(), cn = C.getConn ? C.getConn() : null;
    $('#calApply').disabled = !r;
    $('#calGo').disabled = !(cal.lo && cn && cn.connected);
    if (!r) { const n = names.filter(k => cal[k]).length; $('#calRes').textContent = n ? n + ' von 4 Ecken gesetzt.' : 'Noch keine Ecken gesetzt.'; return; }
    const bad = r.x < 10 || r.y < 10 || r.x > 2000 || r.y > 2000;
    $('#calRes').textContent = 'Fläche: ' + r.x + ' × ' + r.y + ' mm' + (r.fx ? ' · X läuft nach links (Ansicht gespiegelt)' : '') + (r.fy ? ' · Y läuft nach vorn (Ansicht gespiegelt)' : '') + (r.skew > 1 ? '  ⚠ Ecken weichen bis ' + r.skew + ' mm von einem Rechteck ab (Fräser schief gefahren?)' : '') + (bad ? '  ⚠ unplausibel' : '');
  }
  names.forEach(n => $('.calc[data-c=' + n + ']').onclick = () => {
    const st = C.getStatus ? C.getStatus() : null, cn = C.getConn ? C.getConn() : null;
    if (!st || !st.wpos || !st.mpos || !cn || !cn.connected) return C.toast('Nicht mit der Fräse verbunden', true);
    cal[n] = { w: st.wpos.slice(0, 2), m: st.mpos.slice(0, 2) }; save(); ui(); redraw();
  });
  const flipSave = async () => {
    const m = C.getCfg().machine, v = { flip_x: $('#calFlipX').checked, flip_y: $('#calFlipY').checked };
    try { await C.api('POST', 'config', { machine: v }); Object.assign(m, v); fit(); updateTableInfo(); } catch (e) { C.toast(e.message, true); }
  };
  $('#calFlipX').onchange = flipSave; $('#calFlipY').onchange = flipSave;
  $('#calRot').onclick = () => { $('#calFlipX').checked = !$('#calFlipX').checked; $('#calFlipY').checked = !$('#calFlipY').checked; flipSave(); };
  const syncFlip = () => { const m = (C.getCfg() || {}).machine || {}; $('#calFlipX').checked = !!m.flip_x; $('#calFlipY').checked = !!m.flip_y; };
  syncFlip(); C.onTab && (function () { const p = C.onTab; C.onTab = t => { p(t); if (t === 'draw') syncFlip(); }; })();
  $('#calReset').onclick = () => { cal = {}; save(); ui(); redraw(); };
  $('#calGo').onclick = () => {
    if (!cal.lo) return;
    C.send({ cmd: 'goto', x: cal.lo.w[0], y: cal.lo.w[1] });
  };
  $('#calApply').onclick = async () => {
    const r = result(); if (!r) return;
    if (r.x < 10 || r.y < 10 || r.x > 2000 || r.y > 2000) return C.toast('Werte unplausibel – bitte Ecken neu setzen', true);
    if (r.skew > 1 && !confirm('Die Ecken liegen nicht sauber im Rechteck (Abweichung ' + r.skew + ' mm). Trotzdem übernehmen?')) return;
    try {
      await C.api('POST', 'config', { machine: { x: r.x, y: r.y, flip_x: r.fx, flip_y: r.fy, table: { mx: r.mx, my: r.my } } });
      const m = C.getCfg().machine; m.x = r.x; m.y = r.y; m.flip_x = r.fx; m.flip_y = r.fy; m.table = { mx: r.mx, my: r.my };
      $('#calFlipX').checked = r.fx; $('#calFlipY').checked = r.fy;
      if ($('#calZero').checked) C.send({ cmd: 'zero_at', x: r.mx, y: r.my });
      C.toast('Tisch ' + r.x + ' × ' + r.y + ' mm übernommen'); fit(); updateTableInfo();
      ['#mX', '#mY'].forEach((id, i) => { const e = document.querySelector(id); if (e) e.value = i ? r.y : r.x; });
      cal = {}; save(); ui();
    } catch (e) { C.toast(e.message, true); }
  };
  const prevDraw = drawMachine;
  drawMachine = function () {
    prevDraw();
    names.forEach(n => {
      const c = cal[n]; if (!c) return;
      const x = X(c.w[0]), y = Y(c.w[1]);
      ctx.save(); ctx.strokeStyle = '#5ab0ff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x - 9, y); ctx.lineTo(x + 9, y); ctx.moveTo(x, y - 9); ctx.lineTo(x, y + 9); ctx.stroke();
      ctx.fillStyle = '#5ab0ff'; ctx.font = '11px sans-serif'; ctx.fillText(n.toUpperCase(), x + 7, y - 7); ctx.restore();
    });
  };
  const prevUi = machUi; machUi = function () { prevUi(); ui(); };
  ui();
})();

// ------------------------------------------------------------------ Einklappbare Karten
(() => {
  const key = 'cnc-card-fold', st = C.load(key, null) || { Vorlagen: 1, Zeichnung: 1, 'Fräsbereich (Rohteil)': 1, 'Spannmittel auf dem Tisch': 1 };
  $$('#tab-draw .card > h3').forEach(h => {
    if (h.closest('.drawcard')) return;
    const name = h.textContent.trim(), card = h.parentElement; h.classList.add('foldh'); h.title = 'Zum Ein-/Ausklappen anklicken';
    card.classList.toggle('folded', !!st[name]);
    h.onclick = () => { const f = card.classList.toggle('folded'); st[name] = f ? 1 : 0; C.store(key, st); };
  });
})();
})();
