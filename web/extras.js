// Werkstatt (Werkzeuge, Wartung), Höhenkarte, Fortsetzen, Start-Prüfung, Werkzeugwechsel, Meldungen
(function () {
'use strict';
const C = window.CNC, $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
let shop = { tools: [], maint: [], log: [], active_tool: '', total_h: 0 };
const canWrite = () => { const m = C.getMe(); return m && m.role !== 'viewer'; };


// ------------------------------------------------------------ Werkzeug-Symbole und Katalog
const TYPE_NAME = { flat: 'Schaftfräser (2 Schneiden)', single: 'Einschneider', upcut: 'Spiralfräser aufwärts', downcut: 'Spiralfräser abwärts', comp: 'Kompressionsfräser',
  corn: 'Maisfräser', ball: 'Kugelfräser', bull: 'Torusfräser', vbit: 'V-Stichel', engr: 'Gravierstichel (flache Spitze)', chamfer: 'Fasenfräser',
  drill: 'Bohrer', face: 'Planfräser', laser: 'Laser' };
function toolSvg(type, angle, cls) {
  const ST = '#aebccb', SH = '#667585', DK = '#1b2129', ED = '#d9e3ee';
  let b = '<rect x="21" y="2" width="18" height="30" rx="2" fill="' + SH + '"/><rect x="21" y="30" width="18" height="3" fill="#4d5967"/>';
  const lines = (n, x0, x1, y0, y1, st) => { let o = ''; for (let i = 0; i < n; i++) { const y = y0 + (y1 - y0) * i / (n - 1 || 1); o += '<line x1="' + x0 + '" y1="' + (y + st) + '" x2="' + x1 + '" y2="' + y + '" stroke="' + DK + '" stroke-width="2"/>'; } return o; };
  const body = (x0, x1, y0, y1) => '<rect x="' + x0 + '" y="' + y0 + '" width="' + (x1 - x0) + '" height="' + (y1 - y0) + '" fill="' + ST + '"/>';
  switch (type) {
    case 'flat': b += body(23, 37, 33, 80) + lines(6, 23, 37, 40, 78, 7) + '<rect x="23" y="78" width="14" height="3" fill="' + ED + '"/>'; break;
    case 'single': b += body(24, 36, 33, 80) + '<path d="M24 36 Q36 50 36 60 Q36 70 28 80" fill="none" stroke="' + DK + '" stroke-width="2.5"/>' + '<rect x="24" y="78" width="12" height="3" fill="' + ED + '"/>'; break;
    case 'upcut': b += body(23, 37, 33, 80) + lines(5, 23, 37, 42, 76, 10) + '<rect x="23" y="78" width="14" height="3" fill="' + ED + '"/><path d="M30 38 L30 30" stroke="#35e08a" stroke-width="2" marker-end="url(#a)"/>'; break;
    case 'downcut': b += body(23, 37, 33, 80) + lines(5, 23, 37, 42, 76, -10) + '<rect x="23" y="78" width="14" height="3" fill="' + ED + '"/>'; break;
    case 'comp': b += body(23, 37, 33, 80) + lines(3, 23, 37, 40, 56, 9) + lines(3, 23, 37, 62, 78, -9) + '<line x1="22" y1="58" x2="38" y2="58" stroke="#ffd24a" stroke-width="1.5"/>'; break;
    case 'corn': b += body(22, 38, 33, 80) + (() => { let o = ''; for (let y = 38; y < 78; y += 6) for (let x = 24; x < 38; x += 6) o += '<rect x="' + (x + ((y / 6) % 2 ? 3 : 0)) + '" y="' + y + '" width="3" height="3" fill="' + DK + '"/>'; return o; })() + '<rect x="22" y="78" width="16" height="3" fill="' + ED + '"/>'; break;
    case 'ball': b += body(23, 37, 33, 68) + '<path d="M23 68 A7 7 0 0 0 37 68 Z" fill="' + ST + '"/>' + lines(4, 23, 37, 38, 64, 6) + '<circle cx="30" cy="68" r="7" fill="none" stroke="' + ED + '" stroke-width="1"/>'; break;
    case 'bull': b += body(23, 37, 33, 76) + '<path d="M23 76 Q23 82 28 82 L32 82 Q37 82 37 76 Z" fill="' + ST + '"/>' + lines(5, 23, 37, 38, 72, 7); break;
    case 'vbit': { const half = Math.max(8, Math.min(70, angle || 60)) / 2, w = Math.min(9, Math.tan(half * Math.PI / 180) * 38);
      b += '<path d="M' + (30 - 9) + ' 33 L' + (30 + 9) + ' 33 L' + (30 + 9) + ' 42 L' + (30 + Math.max(1, w * 0.1)) + ' 90 L' + (30 - Math.max(1, w * 0.1)) + ' 90 L' + (30 - 9) + ' 42 Z" fill="' + ST + '"/>' +
        '<path d="M30 91 L' + (30 - 9) + ' 42 M30 91 L' + (30 + 9) + ' 42" stroke="' + DK + '" stroke-width="1.2" opacity=".6"/>'; break; }
    case 'engr': b += '<path d="M21 33 L39 33 L39 44 L32 90 L28 90 L21 44 Z" fill="' + ST + '"/><rect x="28" y="88" width="4" height="3" fill="' + ED + '"/>'; break;
    case 'chamfer': b += '<path d="M23 33 L37 33 L37 52 L43 78 L17 78 L23 52 Z" fill="' + ST + '"/>' + lines(4, 18, 42, 62, 76, 5) + '<rect x="17" y="76" width="26" height="3" fill="' + ED + '"/>'; break;
    case 'drill': b += body(23, 37, 33, 70) + '<path d="M23 70 L30 90 L37 70 Z" fill="' + ST + '"/>' + lines(5, 23, 37, 38, 68, 8); break;
    case 'face': b += '<rect x="21" y="2" width="18" height="30" rx="2" fill="' + SH + '"/><rect x="12" y="46" width="36" height="22" rx="3" fill="' + ST + '"/><rect x="12" y="66" width="36" height="3" fill="' + ED + '"/>' + [16, 24, 32, 40].map(x => '<rect x="' + x + '" y="62" width="4" height="7" fill="' + DK + '"/>').join('') + '<rect x="26" y="33" width="8" height="13" fill="' + SH + '"/>'; break;
    case 'laser': b = '<rect x="18" y="4" width="24" height="40" rx="3" fill="' + SH + '"/><rect x="26" y="44" width="8" height="8" fill="#4d5967"/><path d="M30 54 L30 90" stroke="#ff4d5a" stroke-width="3"/><path d="M24 90 L36 90" stroke="#ffb3b8" stroke-width="2"/>'; break;
    default: b += body(23, 37, 33, 80);
  }
  return '<svg class="' + (cls || '') + '" viewBox="0 0 60 96" xmlns="http://www.w3.org/2000/svg">' + b + '</svg>';
}
// Katalog: typische Startwerte für kleine Portalfräsen (3018, ca. 10 000 U/min)
const CATALOG = [
  { g: 'Schaftfräser', type: 'flat', name: 'Schaftfräser 1 mm', dia: 1, flutes: 2, feed: 350, plunge: 100, spindle: 10000, pass_depth: 0.25, stepover: 40, use: 'Feine Konturen, Platinen-Ausschnitte, Kunststoff, Weichholz' },
  { g: 'Schaftfräser', type: 'flat', name: 'Schaftfräser 2 mm', dia: 2, flutes: 2, feed: 500, plunge: 120, spindle: 10000, pass_depth: 0.4, stepover: 40, use: 'Allrounder für Holz, Kunststoff, Alu (mit Kühlung/Öl)' },
  { g: 'Schaftfräser', type: 'flat', name: 'Schaftfräser 3.175 mm (1/8")', dia: 3.175, flutes: 2, feed: 700, plunge: 150, spindle: 10000, pass_depth: 0.6, stepover: 45, use: 'Taschen und Ausschnitte in Holz, MDF, Plexi' },
  { g: 'Schaftfräser', type: 'flat', name: 'Schaftfräser 6 mm', dia: 6, flutes: 2, feed: 900, plunge: 200, spindle: 10000, pass_depth: 1, stepover: 45, use: 'Grosse Flächen und tiefe Nuten (Spindelleistung beachten!)' },
  { g: 'Schaftfräser', type: 'single', name: 'Einschneider 3.175 mm', dia: 3.175, flutes: 1, feed: 800, plunge: 150, spindle: 10000, pass_depth: 0.7, stepover: 45, use: 'Aluminium, Kunststoff, Plexiglas: grosse Spankammer, wenig Schmieren' },
  { g: 'Spiralfräser', type: 'upcut', name: 'Spiral aufwärts 3.175 mm', dia: 3.175, flutes: 2, feed: 700, plunge: 150, spindle: 10000, pass_depth: 0.6, stepover: 45, use: 'Holz, Hartholz: zieht Späne nach oben, Unterkante sauber' },
  { g: 'Spiralfräser', type: 'downcut', name: 'Spiral abwärts 3.175 mm', dia: 3.175, flutes: 2, feed: 700, plunge: 150, spindle: 10000, pass_depth: 0.6, stepover: 45, use: 'Furnier, Sperrholz, beschichtete Platten: Oberkante sauber' },
  { g: 'Spiralfräser', type: 'comp', name: 'Kompressionsfräser 3.175 mm', dia: 3.175, flutes: 2, feed: 650, plunge: 150, spindle: 10000, pass_depth: 0.8, stepover: 45, use: 'Beschichtetes Sperrholz, Möbelplatten: oben und unten sauber' },
  { g: 'Spiralfräser', type: 'corn', name: 'Maisfräser 2 mm', dia: 2, flutes: 0, feed: 450, plunge: 120, spindle: 10000, pass_depth: 0.4, stepover: 40, use: 'Platinen (FR4), Kohlefaser, Glasfaser: rundum schneidend, staubt, Absaugung!' },
  { g: 'Formfräser', type: 'ball', name: 'Kugelfräser 1 mm', dia: 1, flutes: 2, feed: 300, plunge: 80, spindle: 10000, pass_depth: 0.2, stepover: 15, use: '3D-Relief, Bild-Gravur (Graustufen), Formen' },
  { g: 'Formfräser', type: 'ball', name: 'Kugelfräser 3.175 mm', dia: 3.175, flutes: 2, feed: 500, plunge: 120, spindle: 10000, pass_depth: 0.5, stepover: 15, use: 'Relief-Schlichten, Mulden, gerundete Nuten' },
  { g: 'Formfräser', type: 'bull', name: 'Torusfräser 3.175 mm', dia: 3.175, flutes: 2, feed: 600, plunge: 120, spindle: 10000, pass_depth: 0.5, stepover: 35, use: 'Taschen mit gerundetem Boden, stabiler als Kugel' },
  { g: 'Formfräser', type: 'chamfer', name: 'Fasenfräser 45°', dia: 6, angle: 90, flutes: 2, feed: 500, plunge: 120, spindle: 10000, pass_depth: 0.5, stepover: 30, use: 'Kanten brechen, Fasen an Platten' },
  { g: 'Gravieren', type: 'vbit', name: 'V-Stichel 20°', dia: 0.1, angle: 20, flutes: 2, feed: 250, plunge: 80, spindle: 10000, pass_depth: 0.1, stepover: 30, use: 'Sehr feine Schrift/Linien (Spitze 0.1 mm), Metall-/Kunststoffschilder' },
  { g: 'Gravieren', type: 'vbit', name: 'V-Stichel 30°', dia: 0.2, angle: 30, flutes: 2, feed: 300, plunge: 100, spindle: 10000, pass_depth: 0.15, stepover: 30, use: 'Schrift und Logos, Platinen-Isolation (Leiterbahnen)' },
  { g: 'Gravieren', type: 'vbit', name: 'V-Stichel 60°', dia: 0.2, angle: 60, flutes: 2, feed: 350, plunge: 100, spindle: 10000, pass_depth: 0.2, stepover: 30, use: 'Breitere Gravuren, Holzschilder, V-Nuten' },
  { g: 'Gravieren', type: 'vbit', name: 'V-Stichel 90°', dia: 0.3, angle: 90, flutes: 2, feed: 400, plunge: 100, spindle: 10000, pass_depth: 0.25, stepover: 30, use: 'Breite flache Gravur, Anfasen, Schriftzüge in Holz' },
  { g: 'Gravieren', type: 'engr', name: 'Gravierstichel flach 0.2 mm', dia: 0.2, angle: 20, flutes: 1, feed: 250, plunge: 80, spindle: 10000, pass_depth: 0.1, stepover: 30, use: 'Konstante Strichbreite (flache Spitze): Messing, Alu, Plastik' },
  { g: 'Bohrer', type: 'drill', name: 'Bohrer 0.5 mm', dia: 0.5, flutes: 2, feed: 30, plunge: 30, spindle: 10000, pass_depth: 0.3, stepover: 40, use: 'Feinste Platinen-Löcher (IC-Beinchen), sehr zerbrechlich: langsam, in kleinen Stufen' },
  { g: 'Bohrer', type: 'drill', name: 'Bohrer 0.8 mm', dia: 0.8, flutes: 2, feed: 45, plunge: 45, spindle: 10000, pass_depth: 0.5, stepover: 40, use: 'Platinen-Löcher für Widerstände und Dioden' },
  { g: 'Bohrer', type: 'drill', name: 'Bohrer 1 mm', dia: 1, flutes: 2, feed: 60, plunge: 60, spindle: 10000, pass_depth: 0.8, stepover: 40, use: 'Standard-Platinenloch, kleine Bohrungen in Kunststoff und Holz (in Stufen bohren)' },
  { g: 'Bohrer', type: 'drill', name: 'Bohrer 1.5 mm', dia: 1.5, flutes: 2, feed: 80, plunge: 80, spindle: 10000, pass_depth: 1, stepover: 40, use: 'Anschlüsse, Stifte, Vorbohren für kleine Schrauben' },
  { g: 'Bohrer', type: 'drill', name: 'Bohrer 2 mm', dia: 2, flutes: 2, feed: 100, plunge: 100, spindle: 10000, pass_depth: 1.2, stepover: 40, use: 'Vorbohren für Schrauben, Stifte, Löcher in Holz/Kunststoff' },
  { g: 'Bohrer', type: 'drill', name: 'Bohrer 2.5 mm', dia: 2.5, flutes: 2, feed: 110, plunge: 110, spindle: 10000, pass_depth: 1.5, stepover: 40, use: 'Schraubenlöcher M2.5, Holz und Plexi' },
  { g: 'Bohrer', type: 'drill', name: 'Bohrer 3 mm', dia: 3, flutes: 2, feed: 120, plunge: 120, spindle: 10000, pass_depth: 1.8, stepover: 40, use: 'Schraubenlöcher M3 (3.2 mm wäre Durchgang). Passt gerade noch in die 3.175-mm-Spannzange' },
  { g: 'Bohrer', type: 'drill', name: 'Bohrer 3.175 mm (1/8")', dia: 3.175, flutes: 2, feed: 120, plunge: 120, spindle: 10000, pass_depth: 2, stepover: 40, use: '1/8"-Bohrer, passt in die 3.175-mm-Spannzange (Schaft 3.175 mm)' },
  { g: 'Bohrer', type: 'drill', name: 'Bohrer 3.5 mm', dia: 3.5, flutes: 2, feed: 130, plunge: 130, spindle: 10000, pass_depth: 2, stepover: 40, use: 'Durchgangsloch für M3-Schrauben (nur mit passender 3.5/4-mm-Spannzange oder abgesetztem Schaft)' },
  { g: 'Bohrer', type: 'drill', name: 'Bohrer 4 mm', dia: 4, flutes: 2, feed: 140, plunge: 140, spindle: 10000, pass_depth: 2.5, stepover: 40, use: 'Grösste Bohrung für kleine 3018-Spindeln (Spannzange 4 mm); grössere Löcher besser mit Schaftfräser kreisförmig fräsen' },
  { g: 'Sonstige', type: 'face', name: 'Planfräser 12 mm', dia: 12, flutes: 3, feed: 600, plunge: 150, spindle: 10000, pass_depth: 0.3, stepover: 70, use: 'Opferplatte planen, grosse Flächen abfräsen' },
  { g: 'Sonstige', type: 'laser', name: 'Laser (Diodenlaser)', dia: 0.2, flutes: 0, feed: 800, plunge: 800, spindle: 1000, pass_depth: 1, stepover: 50, use: 'Gravur/Schnitt dünner Materialien; Schutzbrille tragen, $32=1' },
];
let catFilter = 'Alle';
function renderCatalog() {
  const f = $('#catFilter'), g = $('#catGrid'); if (!f) return;
  const groups = ['Alle'].concat([...new Set(CATALOG.map(c => c.g))]);
  f.innerHTML = ''; groups.forEach(n => { const b = document.createElement('button'); b.textContent = n; if (n === catFilter) b.classList.add('on'); b.onclick = () => { catFilter = n; renderCatalog(); }; f.appendChild(b); });
  g.innerHTML = '';
  CATALOG.filter(c => catFilter === 'Alle' || c.g === catFilter).forEach(c => {
    const d = document.createElement('div'); d.className = 'catcard';
    d.innerHTML = toolSvg(c.type, c.angle) + '<b>' + esc(c.name) + '</b><div class="muted small">' + TYPE_NAME[c.type] + '</div><div class="use">' + esc(c.use) + '</div>' +
      '<div class="vals">Ø ' + c.dia + (c.angle ? ' · ' + c.angle + '°' : '') + ' · F' + c.feed + ' · Z ' + c.pass_depth + '</div>';
    if (canWrite()) {
      const row = document.createElement('div'); row.className = 'row';
      const b = document.createElement('button'); b.textContent = 'In Bibliothek'; b.className = 'b-ok';
      b.onclick = async () => { try { await C.api('POST', 'shop/tools', c); C.toast('«' + c.name + '» übernommen'); loadShop(); } catch (e) { C.toast(e.message, true); } };
      row.appendChild(b); d.appendChild(row);
    }
    g.appendChild(d);
  });
}
(function () { const sel = $('#t_type'); if (!sel) return; Object.keys(TYPE_NAME).forEach(k => { const o = document.createElement('option'); o.value = k; o.textContent = TYPE_NAME[k]; sel.appendChild(o); }); })();

// ------------------------------------------------------------ Werkstatt
C.getShopTools = () => shop.tools || [];
async function loadShop() {
  try { shop = await C.api('GET', 'shop'); } catch (e) { return; }
  renderShop(); renderCatalog(); fillLibSelects();
  const worn = (shop.tools || []).filter(t => t.id === shop.active_tool && t.wear && t.wear.level === 'over');
  if (worn.length && !loadShop.warned) { loadShop.warned = true; C.toast('Werkzeug «' + worn[0].name + '» hat die Standzeit erreicht – bitte wechseln.', true); }
}
function fmtH(h) { return h >= 1 ? h.toFixed(1) + ' h' : Math.round(h * 60) + ' min'; }
function renderShop() {
  const ul = $('#toolList'); ul.innerHTML = '';
  shop.tools.forEach(t => {
    const li = document.createElement('li');
    const act = t.id === shop.active_tool;
    li.innerHTML = '<span>' + toolSvg(t.type, t.angle, 'toolico') + '<b>' + (act ? '● ' : '○ ') + esc(t.name) + '</b> <span class="muted small">' + (TYPE_NAME[t.type] || '') + ' · Ø ' + t.dia + ' mm' + (t.angle ? ' · ' + t.angle + '°' : '') + ' · F' + t.feed + ' · ' + fmtH(t.hours || 0) + '</span></span>';
    const w = t.wear || { level: 'none', pct: 0 };
    if (w.level !== 'none' || (t.cut_m || 0) > 0) {
      const col = { ok: '#35b36b', warn: '#e8a73a', over: '#e5534b', none: '#5b6877' }[w.level];
      const bar = document.createElement('div'); bar.className = 'wearbar'; bar.title = 'Verschleiss';
      bar.innerHTML = '<div class="wearfill" style="width:' + Math.min(100, w.pct) + '%;background:' + col + '"></div><span class="small">' + (w.level === 'none' ? '' : w.pct + ' % · ') + 'Schnittweg ' + (t.cut_m >= 100 ? Math.round(t.cut_m) : (t.cut_m || 0).toFixed(1)) + ' m' + (t.limit_m ? ' von ' + t.limit_m + ' m' : '') + (t.limit_h ? ' · Standzeit ' + fmtH(t.hours || 0) + ' von ' + t.limit_h + ' h' : '') + (w.level === 'over' ? ' · <b style="color:#ff8a8f">wechseln!</b>' : '') + '</span>';
      li._bar = bar;
    }
    const mk = (txt, fn, cls) => { const b = document.createElement('button'); b.textContent = txt; if (cls) b.className = cls; b.onclick = fn; li.appendChild(b); };
    if (canWrite()) {
      if (!act) mk('Aktiv', async () => { await C.api('POST', 'shop/active', { id: t.id }); loadShop(); });
      mk('Bearbeiten', () => editTool(t));
      mk('Neu (Zähler 0)', async () => { if (confirm('Betriebsstunden und Schnittweg dieses Werkzeugs auf 0 setzen (Fräser getauscht)?')) { await C.api('POST', 'shop/tools/' + t.id + '/reset', {}); loadShop(); } });
      mk('Löschen', async () => { if (confirm('Werkzeug «' + t.name + '» löschen?')) { await C.api('DELETE', 'shop/tools/' + t.id); loadShop(); } }, 'b-danger');
    }
    if (li._bar) li.appendChild(li._bar);
    ul.appendChild(li);
  });
  if (!shop.tools.length) ul.innerHTML = '<li class="muted">Noch keine Werkzeuge.</li>';
  const due = shop.maint.filter(m => m.due).length;
  $('#statBox').innerHTML = 'Betriebsstunden gesamt: <b>' + fmtH(shop.total_h) + '</b> · Aufträge: <b>' + shop.jobs + '</b> (fertig: ' + shop.jobs_done + ')' +
    (due ? ' · <b style="color:#ff8a8f">' + due + ' Wartung fällig</b>' : '');
  const ml = $('#maintList'); ml.innerHTML = '';
  shop.maint.forEach(m => {
    const li = document.createElement('li');
    li.innerHTML = '<span' + (m.due ? ' style="color:#ff8a8f"' : '') + '><b>' + esc(m.name) + '</b><br><span class="muted small">alle ' + m.every_h + ' h · ' +
      (m.due ? 'ÜBERFÄLLIG seit ' + fmtH(-m.due_in) : 'fällig in ' + fmtH(m.due_in)) + '</span></span>';
    if (canWrite()) {
      const b = document.createElement('button'); b.textContent = 'Erledigt'; b.className = m.due ? 'b-warn' : ''; b.onclick = async () => { await C.api('POST', 'shop/maint/' + m.id + '/done', {}); loadShop(); }; li.appendChild(b);
      const d = document.createElement('button'); d.textContent = '✕'; d.title = 'Löschen'; d.onclick = async () => { if (confirm('Aufgabe löschen?')) { await C.api('DELETE', 'shop/maint/' + m.id); loadShop(); } }; li.appendChild(d);
    }
    ml.appendChild(li);
  });
  const jl = $('#jobLog'); jl.innerHTML = '';
  shop.log.slice().reverse().slice(0, 10).forEach(j => {
    const li = document.createElement('li'); const d = new Date(j.t * 1000);
    li.innerHTML = '<span><b>' + esc(j.name) + '</b> <span class="muted small">' + d.toLocaleDateString('de-CH') + ' ' + d.toLocaleTimeString('de-CH', { hour: '2-digit', minute: '2-digit' }) + ' · ' + j.min + ' Min. · ' + ({ done: 'fertig', stopped: 'gestoppt', error: 'Fehler' }[j.state] || j.state) + (j.tool ? ' · ' + esc(j.tool) : '') + '</span></span>';
    jl.appendChild(li);
  });
  if (!shop.log.length) jl.innerHTML = '<li class="muted">Noch keine Aufträge.</li>';
}
function editTool(t) {
  const d = $('#toolEdit'); d.open = true;
  ['id', 'name', 'type', 'dia', 'angle', 'flutes', 'feed', 'plunge', 'spindle', 'pass_depth', 'stepover', 'notes', 'limit_h', 'limit_m'].forEach(k => { $('#t_' + k).value = t && t[k] != null ? t[k] : (k.startsWith('limit') ? 0 : ''); });
  if (!t) { $('#t_type').value = 'flat'; $('#t_dia').value = 1; $('#t_feed').value = 300; $('#t_plunge').value = 100; $('#t_spindle').value = 10000; $('#t_pass_depth').value = 0.3; $('#t_stepover').value = 40; $('#t_angle').value = 0; $('#t_flutes').value = 2; }
  $('#t_name').focus();
}
$('#toolNew').onclick = () => editTool(null);
$('#toolSave').onclick = async () => {
  const o = {}; ['id', 'name', 'type', 'dia', 'angle', 'flutes', 'feed', 'plunge', 'spindle', 'pass_depth', 'stepover', 'notes', 'limit_h', 'limit_m'].forEach(k => { o[k] = $('#t_' + k).value; });
  try { await C.api('POST', 'shop/tools', o); C.toast('Werkzeug gespeichert'); editTool(null); loadShop(); } catch (e) { C.toast(e.message, true); }
};
$('#mtAdd').onclick = async () => {
  try { await C.api('POST', 'shop/maint', { name: $('#mt_name').value, every_h: +$('#mt_h').value || 50 }); $('#mt_name').value = ''; loadShop(); } catch (e) { C.toast(e.message, true); }
};

// Bibliothek -> CAM / Zeichnen
const LIB_KEYS = ['tool_dia', 'feed', 'plunge', 'spindle', 'pass_depth', 'stepover'];
const machine = () => (C.getCfg().machine) || {};
function rpmToS(rpm, laser) {
  const smax = machine().spindle_max || 1000, rmax = machine().rpm_max || 10000;
  if (laser) return Math.min(smax, rpm);
  return Math.max(0, Math.min(smax, Math.round(rpm / rmax * smax)));
}
const libVal = (t, k) => k === 'tool_dia' ? t.dia : (k === 'spindle' ? rpmToS(t.spindle, t.type === 'laser') : t[k]);
function fillLibSelects() {
  $$('.libSel').forEach(sel => {
    const cur = sel.value; sel.innerHTML = '<option value="">– Werkzeug übernehmen –</option>';
    shop.tools.forEach(t => { const o = document.createElement('option'); o.value = t.id; o.textContent = t.name + ' (Ø ' + t.dia + ')'; sel.appendChild(o); });
    sel.value = cur;
  });
}
function descOf(t) { if (t.notes) return t.notes; let c = CATALOG.find(x => x.name === t.name); if (!c) c = CATALOG.filter(x => x.type === t.type).sort((p, q) => (Math.abs(p.dia - t.dia) + Math.abs((p.angle || 0) - (t.angle || 0)) / 10) - (Math.abs(q.dia - t.dia) + Math.abs((q.angle || 0) - (t.angle || 0)) / 10))[0]; return c ? c.use : ''; }
function toolById(id) { return shop.tools.find(t => t.id === id); }
function wireLib(sel, apply) {
  sel.onchange = async () => {
    const t = toolById(sel.value); if (!t) return;
    apply(t); C.toast('Werte von «' + t.name + '» übernommen');
    try { await C.api('POST', 'shop/active', { id: t.id }); shop.active_tool = t.id; renderShop(); } catch (e) {}
    sel.value = '';
  };
}
// Zeichnen
const applyDraw = t => {
  LIB_KEYS.forEach(k => { const e = $('#ds_' + k); if (e) { e.value = libVal(t, k); e.dispatchEvent(new Event('change')); } });
  const ts = $('#ds_tool_shape'); if (ts) { ts.value = t.type === 'ball' ? 'ball' : (t.type === 'vbit' || t.type === 'engr' || t.type === 'chamfer' ? 'vbit' : 'flat'); if (t.angle) { const an = $('#ds_tool_angle'); if (an) an.value = t.angle; } ts.dispatchEvent(new Event('change')); }
  const tt = $('#ds_tool'); if (tt) { tt.value = t.type === 'laser' ? 'laser' : (t.type === 'drill' ? 'drill' : 'mill'); tt.dispatchEvent(new Event('change')); }
  if (t.depth != null) { const e = $('#ds_depth'); e.value = t.depth; e.dispatchEvent(new Event('change')); const w = vWidth(t, t.depth); if (w) { const f = $('#ds_tool_dia'); f.value = +w.toFixed(3); f.dispatchEvent(new Event('change')); } }
};
let camApplier = null;
$('#ds_mat').onclick = () => openMat(applyDraw);
$('#ds_lib').onclick = () => openPick(applyDraw);
// Bild-Auswahl
let pickApply = null;
function openPick(apply) {
  pickApply = apply; const g = $('#pickGrid'); g.innerHTML = '';
  shop.tools.forEach(t => {
    const d = document.createElement('div'); d.className = 'catcard'; d.style.cursor = 'pointer';
    d.innerHTML = toolSvg(t.type, t.angle) + '<b>' + (t.id === shop.active_tool ? '● ' : '') + esc(t.name) + '</b><div class="muted small">' + (TYPE_NAME[t.type] || '') + '</div><div class="vals">Ø ' + t.dia + (t.angle ? ' · ' + t.angle + '°' : '') + ' · F' + t.feed + '</div><div class="use">' + esc(descOf(t)) + '</div>';
    d.onclick = async () => { $('#pickModal').classList.add('hidden'); pickApply(t); C.toast('Werte von «' + t.name + '» übernommen'); try { await C.api('POST', 'shop/active', { id: t.id }); shop.active_tool = t.id; renderShop(); } catch (e) {} };
    g.appendChild(d);
  });
  // Katalog-Werkzeuge (u. a. alle Bohrer), die noch nicht in der Bibliothek sind: Auswahl nimmt sie automatisch in die Bibliothek auf
  const have = new Set(shop.tools.map(t => t.name));
  const more = CATALOG.filter(c => !have.has(c.name));
  if (more.length && canWrite()) {
    const h = document.createElement('div'); h.className = 'full muted small'; h.style.gridColumn = '1/-1'; h.textContent = 'Weitere aus dem Katalog (wird beim Auswählen in die Bibliothek aufgenommen)'; g.appendChild(h);
    more.forEach(c => {
      const d = document.createElement('div'); d.className = 'catcard'; d.style.cursor = 'pointer';
      d.innerHTML = toolSvg(c.type, c.angle) + '<b>' + esc(c.name) + '</b><div class="muted small">' + (TYPE_NAME[c.type] || '') + '</div><div class="vals">Ø ' + c.dia + (c.angle ? ' · ' + c.angle + '°' : '') + ' · F' + c.feed + '</div><div class="use">' + esc(c.use) + '</div>';
      d.onclick = async () => {
        $('#pickModal').classList.add('hidden');
        try {
          const t = (await C.api('POST', 'shop/tools', c)).tool;
          await C.api('POST', 'shop/active', { id: t.id }); await loadShop();
          pickApply(Object.assign({}, c, t)); C.toast('«' + c.name + '» in die Bibliothek aufgenommen und übernommen');
        } catch (e) { C.toast(e.message, true); }
      };
      g.appendChild(d);
    });
  }
  if (!shop.tools.length && !more.length) g.innerHTML = '<div class="muted">Noch keine Werkzeuge.</div>';
  $('#pickModal').classList.remove('hidden');
}
$('#pickClose').onclick = () => $('#pickModal').classList.add('hidden');
// CAM: Auswahl über dem gemeinsamen Formular
(function () {
  const host = $('#camFormCommon'); if (!host) return;
  const l = document.createElement('label'); l.className = 'full libwrap'; l.innerHTML = '<button type="button" class="libBtn">Aus Bibliothek wählen …</button>';
  host.parentNode.insertBefore(l, host);
  const applyCam = t => { const v = {}; LIB_KEYS.forEach(k => { v[k] = libVal(t, k); }); v.tool = t.type === 'laser' ? 'laser' : 'mill'; if (t.depth != null) { v.depth = t.depth; const w = vWidth(t, t.depth); if (w) v.tool_dia = +w.toFixed(3); } C.applyToCam(v); };
  camApplier = applyCam;
  const mb = document.createElement('button'); mb.type = 'button'; mb.textContent = 'Material wählen → Werkzeug vorschlagen …'; mb.className = 'b-ok'; mb.onclick = () => openMat(applyCam); l.appendChild(mb);
  l.querySelector('.libBtn').onclick = () => openPick(applyCam);
})();

// ------------------------------------------------------------ Werkzeugwechsel
let wc = 0;
function wcShow() {
  const m = $('#wcModal'), s = $('#wcStep'), pick = $('#wcPick'), next = $('#wcNext');
  m.classList.remove('hidden'); pick.classList.add('hidden');
  if (wc === 0) { s.innerHTML = '<b>1/3</b> Spindel aus, Z fährt hoch. Danach den Fräser wechseln.'; next.textContent = 'Spindel aus, Z hoch'; }
  if (wc === 1) {
    s.innerHTML = '<b>2/3</b> Neuen Fräser einspannen. Dann das Werkzeug wählen und Weiter drücken.';
    pick.classList.remove('hidden'); const sel = $('#wcTool'); sel.innerHTML = '<option value="">(keine Änderung)</option>';
    shop.tools.forEach(t => { const o = document.createElement('option'); o.value = t.id; o.textContent = t.name; if (t.id === shop.active_tool) o.selected = true; sel.appendChild(o); });
    next.textContent = 'Weiter';
  }
  if (wc === 2) { s.innerHTML = '<b>3/3</b> Z-Nullpunkt neu setzen: Antast-Sonde (Platte) unter den Fräser legen und anklemmen. Die Maschine tastet Z an. Plattendicke und Weg stehen unter Steuerung → Z-Sonde.'; next.textContent = 'Z jetzt antasten'; }
}
$('#toolChange').onclick = () => { wc = 0; wcShow(); };
$('#wcCancel').onclick = () => $('#wcModal').classList.add('hidden');
$('#wcNext').onclick = async () => {
  if (wc === 0) { C.send({ cmd: 'spindle', on: false }); C.send({ cmd: 'goto', z: +(C.getCfg().cam_defaults || {}).safe_z || 10 }); wc = 1; wcShow(); return; }
  if (wc === 1) { const id = $('#wcTool').value; if (id) { try { await C.api('POST', 'shop/active', { id }); shop.active_tool = id; renderShop(); } catch (e) {} } wc = 2; wcShow(); return; }
  if (wc === 2) { const pe = $('#probeGo') || $('[data-cmd="probe"]'); if (pe) pe.click(); else C.toast('Z-Sonde-Knopf unter Steuerung benutzen', true); $('#wcModal').classList.add('hidden'); }
};


// ------------------------------------------------------------ Material -> Werkzeug-Vorschläge
// Je Material und Arbeit: passendes Katalog-Werkzeug mit Startwerten (3018, ca. 10 000 U/min). Am Reststück testen!
const M_OPS = { engrave: 'Gravieren', cut: 'Ausschneiden / Konturen', pocket: 'Tasche / Fläche' };
const MATERIALS = [
  { id: 'soft', cool: ['nein', "Kein Kühlen nötig. Späne absaugen oder wegblasen (Brandgefahr bei Stau)."], rpm: 10000, n: 'Weichholz', s: 'Kiefer, Fichte, Linde', c: '#d9b36c', tip: 'Brandspuren: Vorschub erhöhen. Quer zur Faser reisst es leicht aus: Konturen zuerst, dann Ausschnitt.',
    engrave: [['V-Stichel 60°', { depth: 0.5, feed: 600, plunge: 150 }], ['V-Stichel 90°', { depth: 0.5, feed: 700, plunge: 150 }], ['Laser (Diodenlaser)', { feed: 800, depth: 0 }]],
    cut: [['Spiral aufwärts 3.175 mm', { feed: 800, pass_depth: 0.8 }], ['Schaftfräser 2 mm', { feed: 600, pass_depth: 0.5 }]],
    pocket: [['Schaftfräser 3.175 mm (1/8")', { feed: 800, pass_depth: 0.8 }], ['Planfräser 12 mm', { feed: 800, pass_depth: 0.5 }]] },
  { id: 'hard', cool: ['nein', "Kein Kühlen nötig. Scharfer Fräser, Späne absaugen; bei Brandspuren Vorschub erhöhen."], rpm: 10000, n: 'Hartholz', s: 'Buche, Eiche, Nuss, Ahorn', c: '#8a5a33', tip: 'Langsamer zustellen als bei Weichholz. Scharfer Fräser, sonst brennt es. Bei Eiche/Nuss etwas weniger Vorschub.',
    engrave: [['V-Stichel 60°', { depth: 0.3, feed: 400, plunge: 100 }], ['V-Stichel 30°', { depth: 0.3, feed: 300, plunge: 80 }]],
    cut: [['Spiral aufwärts 3.175 mm', { feed: 600, pass_depth: 0.4 }], ['Schaftfräser 2 mm', { feed: 450, pass_depth: 0.3 }]],
    pocket: [['Schaftfräser 3.175 mm (1/8")', { feed: 600, pass_depth: 0.4 }], ['Torusfräser 3.175 mm', { feed: 550, pass_depth: 0.4 }]] },
  { id: 'ply', cool: ['nein', "Kein Kühlen nötig. Absaugen, Leim im Sperrholz stumpft den Fräser."], rpm: 10000, n: 'Sperrholz / Furnier', s: 'Multiplex, Birke, beschichtet', c: '#c9a46a', tip: 'Abwärts-Spiral oder Kompressionsfräser für saubere Oberkante. Haltestege setzen, Teil mit Klebeband sichern.',
    engrave: [['V-Stichel 60°', { depth: 0.3, feed: 500, plunge: 120 }], ['Laser (Diodenlaser)', { feed: 800, depth: 0 }]],
    cut: [['Spiral abwärts 3.175 mm', { feed: 800, pass_depth: 0.8 }], ['Kompressionsfräser 3.175 mm', { feed: 750, pass_depth: 1 }]],
    pocket: [['Schaftfräser 3.175 mm (1/8")', { feed: 700, pass_depth: 0.6 }]] },
  { id: 'mdf', cool: ['nein', "Nicht kühlen oder befeuchten. Stattdessen Absaugung und Staubmaske."], rpm: 10000, n: 'MDF / HDF', s: 'Faserplatte', c: '#b79a74', tip: 'Staubt stark und ist gesundheitsschädlich: Absaugung und Staubmaske. Fräser wird schnell stumpf.',
    engrave: [['V-Stichel 90°', { depth: 0.5, feed: 700, plunge: 150 }]],
    cut: [['Spiral abwärts 3.175 mm', { feed: 800, pass_depth: 0.8 }], ['Kompressionsfräser 3.175 mm', { feed: 750, pass_depth: 1 }]],
    pocket: [['Schaftfräser 6 mm', { feed: 900, pass_depth: 1 }], ['Planfräser 12 mm', { feed: 800, pass_depth: 0.5 }]] },
  { id: 'acryl', cool: ['empfohlen', "Druckluft oder ein leichter Luftstrom gegen Schmelzen. Kein Alkohol, Öl oder Reiniger auf Acryl: Spannungsrisse."], rpm: 8000, n: 'Acryl / Plexiglas', s: 'PMMA, gegossen oder extrudiert', c: '#7fd3e8', tip: 'Schmilzt der Span, Vorschub erhöhen und Drehzahl senken. Schutzfolie dran lassen. Luft zum Kühlen. Gravur von der Rückseite wirkt sauber.',
    engrave: [['V-Stichel 60°', { depth: 0.2, feed: 350, plunge: 100 }], ['V-Stichel 30°', { depth: 0.2, feed: 300, plunge: 80 }]],
    cut: [['Einschneider 3.175 mm', { feed: 700, pass_depth: 0.4 }], ['Schaftfräser 2 mm', { feed: 500, pass_depth: 0.3 }]],
    pocket: [['Einschneider 3.175 mm', { feed: 700, pass_depth: 0.4 }]] },
  { id: 'plastic', cool: ['empfohlen', "Druckluft gegen Schmelzen und Verkleben der Späne. Kein Öl."], rpm: 7000, n: 'Kunststoff hart', s: 'PVC, POM, ABS, PET-G', c: '#9bb0c4', tip: 'Einschneider mit schnellem Vorschub. POM ist gutmütig, ABS und PVC schmieren eher. PVC-Staub und -Dämpfe nicht einatmen.',
    engrave: [['V-Stichel 60°', { depth: 0.2, feed: 400, plunge: 100 }]],
    cut: [['Einschneider 3.175 mm', { feed: 800, pass_depth: 0.5 }]],
    pocket: [['Einschneider 3.175 mm', { feed: 800, pass_depth: 0.5 }]] },
  { id: 'alu', cool: ['ja', "Manuell kühlen/schmieren: Schneidöl oder Spiritus mit Pinsel oder Sprühflasche alle paar Minuten auf die Stelle, Späne mit Druckluft wegblasen. Trocken verklebt der Fräser."], rpm: 10000, n: 'Aluminium', s: 'blank, Blech, Profil', c: '#c2ccd6', tip: 'Ein Tropfen Schneidöl oder Spiritus. Späne wegblasen. Dünn zustellen, Material sehr fest spannen. Die 3018 ist für Alu an der Grenze.',
    engrave: [['V-Stichel 30°', { depth: 0.1, feed: 150, plunge: 50 }], ['Gravierstichel flach 0.2 mm', { depth: 0.08, feed: 150, plunge: 50 }]],
    cut: [['Einschneider 3.175 mm', { feed: 350, pass_depth: 0.2, plunge: 80 }], ['Schaftfräser 2 mm', { feed: 300, pass_depth: 0.15, plunge: 60 }]],
    pocket: [['Einschneider 3.175 mm', { feed: 350, pass_depth: 0.2, plunge: 80, stepover: 30 }]] },
  { id: 'eloxal', cool: ['empfohlen', "Ein Tropfen Öl oder Spiritus an der Spitze, nur sparsam. Beim Laser nicht nötig."], rpm: 10000, n: 'Alu eloxiert / lackiert', s: 'Schilder, Gehäuse', c: '#4a6fa5', tip: 'Nur die Schicht anritzen (0.03–0.05 mm). Das blanke Metall darunter gibt den Kontrast. Der Diodenlaser markiert eloxiertes/lackiertes Alu.',
    engrave: [['V-Stichel 30°', { depth: 0.05, feed: 200, plunge: 60 }], ['Laser (Diodenlaser)', { feed: 600, depth: 0 }]],
    cut: [['Einschneider 3.175 mm', { feed: 350, pass_depth: 0.2, plunge: 80 }]] },
  { id: 'brass', cool: ['empfohlen', "Ein Tropfen Schneidöl an der Spitze hält die Kante sauber. Trocken geht es für kurze Gravuren."], rpm: 9000, n: 'Messing', s: 'Schilder, Gravur', c: '#d4b03a', tip: 'Sehr genaues Z-Null (Spitze liegt auf). Ein Tropfen Öl. Messing ist gutmütiger als Alu.',
    engrave: [['Gravierstichel flach 0.2 mm', { depth: 0.08, feed: 150, plunge: 50 }], ['V-Stichel 30°', { depth: 0.08, feed: 150, plunge: 50 }]],
    cut: [['Schaftfräser 2 mm', { feed: 250, pass_depth: 0.1, plunge: 60 }], ['Schaftfräser 1 mm', { feed: 200, pass_depth: 0.08, plunge: 50 }]],
    pocket: [['Schaftfräser 2 mm', { feed: 250, pass_depth: 0.1, plunge: 60 }]] },
  { id: 'copper', cool: ['ja', "Manuell schmieren: Schneidöl oder Spiritus auf die Stelle, Kupfer schmiert sonst und verklebt den Fräser."], rpm: 8000, n: 'Kupfer', s: 'Blech, Platte', c: '#c8743f', tip: 'Weich und schmierig: scharfer Stichel, Öl, flach zustellen.',
    engrave: [['V-Stichel 30°', { depth: 0.05, feed: 150, plunge: 50 }]],
    cut: [['Schaftfräser 1 mm', { feed: 200, pass_depth: 0.08, plunge: 50 }]] },
  { id: 'pcb', cool: ['nein', "Trocken fräsen, kein Öl oder Wasser. Absaugung ist Pflicht (Glasfaserstaub)."], rpm: 10000, n: 'Platine (FR4)', s: 'kupferkaschiert, Pertinax', c: '#2f8a57', tip: 'Platine muss plan liegen: Höhenkarte messen und anwenden (Steuerung). FR4-Staub ist schädlich: Absaugung, Staubmaske.',
    engrave: [['V-Stichel 20°', { depth: 0.08, feed: 200, plunge: 60 }], ['V-Stichel 30°', { depth: 0.1, feed: 200, plunge: 60 }]],
    cut: [['Maisfräser 2 mm', { feed: 350, pass_depth: 0.4 }], ['Bohrer 1 mm', { feed: 60, pass_depth: 0.8 }]] },
  { id: 'carbon', cool: ['nein', "Trocken fräsen, nicht nass machen. Absaugung ist Pflicht, Staub ist gesundheitsschädlich."], rpm: 10000, n: 'Kohlefaser / GFK', s: 'Platten, Pertinax-ähnlich', c: '#3b3f46', tip: 'Feiner Faserstaub, gesundheitsschädlich: Absaugung zwingend. Hartmetall-Maisfräser, Fräser wird schnell stumpf.',
    cut: [['Maisfräser 2 mm', { feed: 300, pass_depth: 0.3 }]] },
  { id: 'balsa', cool: ['nein', "Kein Kühlen nötig. Nicht zu fest spannen, Staub absaugen."], rpm: 8000, n: 'Balsa / Kork / Schaum', s: 'Modellbau, weich', c: '#e6d2a0', tip: 'Sehr weich: hoher Vorschub, scharfer Fräser, sonst reisst es. Nicht zu fest spannen.',
    cut: [['Spiral aufwärts 3.175 mm', { feed: 1000, pass_depth: 1 }], ['Schaftfräser 2 mm', { feed: 800, pass_depth: 0.8 }]],
    engrave: [['V-Stichel 90°', { depth: 0.5, feed: 900, plunge: 200 }]] },
];
CNC.materials = MATERIALS;
let matApply = null, matSel = null, matOp = 'engrave';
function openMat(apply) {
  matApply = apply; matSel = null; $('#matStep1').classList.remove('hidden'); $('#matStep2').classList.add('hidden');
  const g = $('#matGrid'); g.innerHTML = '';
  MATERIALS.forEach(m => { const d = document.createElement('div'); d.className = 'mattile'; d.innerHTML = '<i style="background:' + m.c + '"></i><div><b>' + esc(m.n) + '</b><small>' + esc(m.s) + '</small></div>'; d.onclick = () => pickMat(m); g.appendChild(d); });
  $('#matModal').classList.remove('hidden');
}
function pickMat(m) {
  matSel = m; if (window.CNC && CNC.setMaterial) CNC.setMaterial(m.c, m.n); $('#matStep1').classList.add('hidden'); $('#matStep2').classList.remove('hidden'); $('#matName').textContent = m.n;
  matOp = m[matOp] ? matOp : (['engrave', 'cut', 'pocket'].find(k => m[k]) || 'engrave'); renderMat();
}
function renderMat() {
  const m = matSel, ops = $('#matOps'); ops.innerHTML = '';
  Object.keys(M_OPS).forEach(k => { const b = document.createElement('button'); b.textContent = M_OPS[k]; if (!m[k]) b.disabled = true; if (k === matOp) b.classList.add('on'); b.onclick = () => { matOp = k; renderMat(); }; ops.appendChild(b); });
  $('#matTip').textContent = m.tip + ' Werte sind Startwerte, am Reststück testen.';
  const rec = $('#matRec'); rec.innerHTML = '';
  (m[matOp] || []).forEach(([name, ov], i) => {
    const base = CATALOG.find(c => c.name === name); if (!base) return;
    const t = Object.assign({}, base, ov); if (ov.spindle == null && base.type !== 'laser') t.spindle = m.rpm;
    const d = document.createElement('div'); d.className = 'catcard matrec';
    const dep = t.depth != null && matOp === 'engrave' ? ' · Tiefe ' + t.depth : '';
    const eff = t.type === 'vbit' || t.type === 'engr' || t.type === 'chamfer' ? null : t.dia;
    const vc = eff && t.type !== 'laser' ? Math.PI * eff * t.spindle / 1000 : null;
    const fz = t.flutes > 0 && t.type !== 'laser' ? t.feed / (t.spindle * t.flutes) : null;
    const speed = t.type === 'laser' ? 'Laser-Leistung S ' + t.spindle + ' · Vorschub F' + t.feed
      : 'Drehzahl <b>' + t.spindle.toLocaleString('de-CH') + ' U/min</b> (S ' + rpmToS(t.spindle) + ')<br>Fräsgeschwindigkeit (Vorschub) <b>' + t.feed + ' mm/min</b>, Eintauchen ' + t.plunge +
        (vc ? '<br>Schnittgeschwindigkeit ca. ' + vc.toFixed(0) + ' m/min' : '') + (fz ? ' · Zahnvorschub ' + fz.toFixed(3) + ' mm' : '');
    const lvl = m.cool[0], tag = { nein: ['Kühlen: nicht nötig', 'coolno'], empfohlen: ['Kühlen: empfohlen', 'coolmid'], ja: ['Manuell kühlen: erforderlich', 'coolyes'] }[lvl];
    d.innerHTML = (i === 0 ? '<div class="aitag">Empfehlung</div>' : '<div class="muted small">Alternative</div>') + toolSvg(t.type, t.angle) + '<b>' + esc(t.name) + '</b><div class="vals">Ø ' + t.dia + (t.angle ? ' · ' + t.angle + '°' : '') + ' · Zustellung ' + t.pass_depth + dep + '</div>' +
      '<div class="matspeed">' + speed + '</div><div class="coolbadge ' + tag[1] + '">' + tag[0] + '</div>' + (lvl !== 'nein' || i === 0 ? '<div class="cooltxt">' + esc(m.cool[1]) + '</div>' : '');
    const b = document.createElement('button'); b.className = 'b-ok'; b.textContent = 'Übernehmen';
    b.onclick = async () => {
      const full = Object.assign({}, t);
      if (matOp === 'cut' || matOp === 'pocket' || full.type === 'laser') full.depth = undefined;
      $('#matModal').classList.add('hidden'); matApply(full); C.toast(m.n + ': ' + t.name + ' übernommen' + (m.cool[0] === 'ja' ? ' – Manuell kühlen!' : ''));
      C.store('cnc-last-mat', { name: m.n, cool: m.cool });
      try {   // in Bibliothek aufnehmen (falls nicht vorhanden) und aktiv setzen
        let lib = shop.tools.find(x => x.name === t.name);
        if (!lib && canWrite()) { const r = await C.api('POST', 'shop/tools', base); lib = r.tool; }
        if (lib) { await C.api('POST', 'shop/active', { id: lib.id }); }
        loadShop();
      } catch (e) {}
    };
    d.appendChild(b); rec.appendChild(d);
  });
}
$('#matBack').onclick = () => { $('#matStep1').classList.remove('hidden'); $('#matStep2').classList.add('hidden'); };
$('#matClose').onclick = () => $('#matModal').classList.add('hidden');

// ------------------------------------------------------------ Höhenkarte
let hmState = { running: false, done: 0, total: 0, error: '' }, hmMaps = [];
async function loadHm() {
  try { const r = await C.api('GET', 'heightmaps'); hmMaps = r.maps; hmState = r.status; } catch (e) { return; }
  renderHm();
}
function renderHm() {
  const pct = hmState.total ? Math.round(hmState.done / hmState.total * 100) : 0;
  $('#hmBar').style.width = pct + '%'; $('#hmPct').textContent = hmState.running ? hmState.done + ' / ' + hmState.total : pct + ' %';
  const m = $('#hmMsg'); m.textContent = hmState.error || ''; m.classList.toggle('hidden', !hmState.error); m.classList.toggle('err', !!hmState.error);
  $('#hmMeasure').disabled = hmState.running; $('#hmStop').disabled = !hmState.running;
  const ul = $('#hmList'); ul.innerHTML = '';
  hmMaps.forEach(h => {
    const li = document.createElement('li');
    li.innerHTML = '<span><b>' + esc(h.name) + '</b> <span class="muted small">' + h.nx + '×' + h.ny + ' Punkte · Unterschied ' + h.range + ' mm</span></span>';
    const mk = (t, fn, cls) => { const b = document.createElement('button'); b.textContent = t; if (cls) b.className = cls; b.onclick = fn; li.appendChild(b); };
    mk('Ansehen', () => showHm(h.name));
    mk('Auf Auftrag', async () => {
      try { const r = await C.api('POST', 'heightmap/apply', { name: h.name }); C.toast('Karte angewendet: ' + r.name); C.refreshFiles(); C.showTab('job'); } catch (e) { C.toast(e.message, true); }
    }, 'b-ok');
    mk('Löschen', async () => { if (confirm('Höhenkarte löschen?')) { await C.api('DELETE', 'heightmaps/' + encodeURIComponent(h.name)); loadHm(); } }, 'b-danger');
    ul.appendChild(li);
  });
}
async function showHm(name) {
  const cv = $('#hmCanvas'); cv.classList.remove('hidden');
  const hm = await C.api('GET', 'heightmaps/' + encodeURIComponent(name));
  const w = cv.clientWidth || 300, h = 160, dpr = window.devicePixelRatio || 1; cv.width = w * dpr; cv.height = h * dpr;
  const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
  const flat = hm.z.flat(), lo = Math.min(...flat), hi = Math.max(...flat), nx = hm.xs.length, ny = hm.ys.length;
  const cw = (w - 20) / nx, ch = (h - 20) / ny;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const t = hi > lo ? (hm.z[j][i] - lo) / (hi - lo) : 0.5;
    g.fillStyle = 'hsl(' + (220 - 220 * t) + ',70%,45%)'; g.fillRect(10 + i * cw, h - 10 - (j + 1) * ch, cw - 1, ch - 1);
    if (cw > 34) { g.fillStyle = '#fff'; g.font = '10px sans-serif'; g.fillText(hm.z[j][i].toFixed(2), 12 + i * cw, h - 14 - j * ch); }
  }
  g.fillStyle = '#9fb0c2'; g.font = '11px sans-serif'; g.fillText('blau = tief (' + lo.toFixed(2) + ') … rot = hoch (' + hi.toFixed(2) + ' mm)', 10, 10);
}
$('#hmFromJob').onclick = () => {
  const j = C.getJob(); const m = (C.getCfg().machine) || { x: 300, y: 180 };
  api_preview().then(bb => { if (!bb) { $('#hm_x0').value = 0; $('#hm_y0').value = 0; $('#hm_x1').value = m.x; $('#hm_y1').value = m.y; return; }
    $('#hm_x0').value = Math.floor(bb[0]); $('#hm_y0').value = Math.floor(bb[1]); $('#hm_x1').value = Math.ceil(bb[3]); $('#hm_y1').value = Math.ceil(bb[4]); });
};
async function api_preview() { try { const p = await C.api('GET', 'job/preview'); return p.segs && p.segs.length ? p.bbox : null; } catch (e) { return null; } }
$('#hmMeasure').onclick = async () => {
  const v = k => +$('#hm_' + k).value;
  if (!confirm('Messung starten? Die Maschine fährt das Raster ab und tastet an jedem Punkt nach unten (Sonde anklemmen, Z-Nullpunkt auf der Oberfläche unten links).')) return;
  try { await C.api('POST', 'heightmap/measure', { x0: v('x0'), y0: v('y0'), x1: v('x1'), y1: v('y1'), step: v('step'), depth: v('depth'), feed: v('feed'), lift: v('lift'), name: $('#hm_name').value }); hmState = { running: true, done: 0, total: 1, error: '' }; renderHm(); }
  catch (e) { C.toast(e.message, true); }
};
$('#hmStop').onclick = () => C.api('POST', 'heightmap/stop', {}).catch(() => {});

// ------------------------------------------------------------ Fortsetzen
$('#jobResumeFrom').onclick = () => {
  const n = +$('#resumeLine').value; if (!(n >= 1)) return C.toast('Bitte eine Zeilennummer eintragen', true);
  if (!confirm('Auftrag ab Zeile ' + n + ' vorbereiten?\n\nDie Maschine fährt danach zur Stelle (erst hoch, dann seitlich, dann runter). Nullpunkt und Werkstück dürfen sich seit dem Abbruch nicht verändert haben.')) return;
  C.send({ cmd: 'job_resume_from', line: n });
};
function updateResumeHint(j) {
  const inp = $('#resumeLine'); if (!j || !inp) return;
  if (['stopped', 'error', 'done'].includes(j.state) && j.acked > 0 && !inp.dataset.touched) inp.value = Math.max(1, j.acked - 3);
  if (j.state === 'loaded' && !inp.dataset.touched) inp.value = '';
}
$('#resumeLine').addEventListener('input', () => { $('#resumeLine').dataset.touched = '1'; });

// ------------------------------------------------------------ Start-Prüfung
function startJob() { C.send({ cmd: 'job_start' }); }
$('#jobStart').onclick = async () => {
  const j = C.getJob();
  let pf = null; try { pf = await C.api('GET', 'job/preflight'); } catch (e) { return C.toast(e.message, true); }
  if (!pf.enabled && !pf.items.length) { if (confirm('Auftrag »' + j.name + '« starten?')) startJob(); return; }
  if (!pf.enabled) { if (confirm(pf.items.map(i => '• ' + i.text).join('\n') + '\n\nTrotzdem starten?')) startJob(); return; }
  $('#preInfo').textContent = '«' + pf.job + '» · ' + pf.lines + ' Zeilen' + (pf.tool ? ' · Werkzeug: ' + pf.tool : '');
  $('#preWarn').innerHTML = pf.items.map(i => '<div class="msg err">' + esc(i.text) + '</div>').join('');
  $$('.preCoolRow').forEach(e => e.remove());
  const lm = C.load('cnc-last-mat', null), pc = $('#preCool'); pc.innerHTML = '';
  if (lm && lm.cool && lm.cool[0] !== 'nein') {
    const l = document.createElement('label'); l.className = 'chk preCoolRow'; l.innerHTML = '<input type="checkbox" class="preChk"> ' + (lm.cool[0] === 'ja' ? 'Kühlung/Schmierung für ' : 'Kühlung (empfohlen) für ') + esc(lm.name) + ' bereit (' + esc(lm.cool[1].split('.')[0]) + ')';
    pc.appendChild(l); l.querySelector('input').onchange = chkAll;
  }
  $$('.preChk').forEach(c => { c.checked = false; }); $('#preGo').disabled = true;
  $('#preModal').classList.remove('hidden');
};
const chkAll = () => { $('#preGo').disabled = !$$('.preChk').every(x => x.checked); };
$$('.preChk').forEach(c => { c.onchange = chkAll; });
$('#preNo').onclick = () => $('#preModal').classList.add('hidden');
$('#preGo').onclick = () => { $('#preModal').classList.add('hidden'); startJob(); };

// ------------------------------------------------------------ Meldungen (Einstellungen)
function fillNotify() {
  const n = (C.getCfg().notify) || {}; if (!n.events) return;
  $('#nf_enabled').checked = !!n.enabled;
  ['done', 'error', 'alarm', 'estop', 'maint'].forEach(k => { $('#nf_' + k).checked = !!n.events[k]; });
  $('#nf_ntfy').value = n.ntfy_url || ''; $('#nf_hook').value = n.webhook_url || '';
  const s = n.smtp || {}; $('#nf_host').value = s.host || ''; $('#nf_port').value = s.port || 587; $('#nf_sec').value = s.security || 'starttls';
  $('#nf_user').value = s.user || ''; $('#nf_pw').value = s.password || ''; $('#nf_from').value = s.from || ''; $('#nf_to').value = s.to || '';
}
function readNotify() {
  const ev = {}; ['done', 'error', 'alarm', 'estop', 'maint'].forEach(k => { ev[k] = $('#nf_' + k).checked; });
  return { enabled: $('#nf_enabled').checked, events: ev, ntfy_url: $('#nf_ntfy').value, webhook_url: $('#nf_hook').value,
    smtp: { host: $('#nf_host').value, port: +$('#nf_port').value || 587, security: $('#nf_sec').value, user: $('#nf_user').value, password: $('#nf_pw').value, from: $('#nf_from').value, to: $('#nf_to').value } };
}
$('#nfSave').onclick = async () => { try { const nv = readNotify(); await C.api('POST', 'config', { notify: nv }); Object.assign(C.getCfg().notify || {}, nv); C.toast('Meldungen gespeichert'); } catch (e) { C.toast(e.message, true); } };
$('#nfTest').onclick = async () => {
  const m = $('#nfMsg'); m.textContent = 'Sende …';
  try { const r = await C.api('POST', 'notify/test', readNotify()); m.textContent = r.results.map(x => x.kanal + ': ' + (x.fehler ? 'Fehler – ' + x.fehler : 'OK')).join(' · '); }
  catch (e) { m.textContent = e.message; }
};


// ------------------------------------------------------------ Kamera-Kalibrierung (Pixel -> mm)
// Kamera fest über dem Tisch. Werkzeugspitze an mehrere Stellen fahren, jeweils im Bild anklicken -> affine Abbildung.
const CAL_KEY = 'cnc-cam-cal';
let cal = C.load(CAL_KEY, { pts: [], M: null, err: null });
function solve3(A, b) {   // 3x3 Gauss
  const m = A.map((r, i) => r.concat(b[i]));
  for (let c = 0; c < 3; c++) {
    let p = c; for (let r = c + 1; r < 3; r++) if (Math.abs(m[r][c]) > Math.abs(m[p][c])) p = r;
    if (Math.abs(m[p][c]) < 1e-9) return null; [m[c], m[p]] = [m[p], m[c]];
    for (let r = 0; r < 3; r++) if (r !== c) { const f = m[r][c] / m[c][c]; for (let k = c; k < 4; k++) m[r][k] -= f * m[c][k]; }
  }
  return [m[0][3] / m[0][0], m[1][3] / m[1][1], m[2][3] / m[2][2]];
}
function fitCal() {
  const P = cal.pts; if (P.length < 3) { cal.M = null; cal.err = null; return; }
  const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], bx = [0, 0, 0], by = [0, 0, 0];
  P.forEach(p => { const r = [p.u, p.v, 1]; for (let i = 0; i < 3; i++) { for (let j = 0; j < 3; j++) A[i][j] += r[i] * r[j]; bx[i] += r[i] * p.x; by[i] += r[i] * p.y; } });
  const cx = solve3(A, bx), cy = solve3(A, by);
  if (!cx || !cy) { cal.M = null; cal.err = 'Punkte liegen auf einer Linie – bitte andere Stellen wählen.'; return; }
  cal.M = [cx, cy];
  let e = 0; P.forEach(p => { const q = px2mm(p.u, p.v); e = Math.max(e, Math.hypot(q[0] - p.x, q[1] - p.y)); });
  cal.err = e;
}
function px2mm(u, v) { const M = cal.M; return [M[0][0] * u + M[0][1] * v + M[0][2], M[1][0] * u + M[1][1] * v + M[1][2]]; }
function mm2px(x, y) {   // Umkehrung der Affinen
  const M = cal.M, a = M[0][0], b = M[0][1], c = M[0][2], d = M[1][0], e = M[1][1], f = M[1][2], det = a * e - b * d;
  if (Math.abs(det) < 1e-12) return null; return [(e * (x - c) - b * (y - f)) / det, (-d * (x - c) + a * (y - f)) / det];
}
function saveCal() { C.store(CAL_KEY, cal); }
function setupCalCard(card) {
  const box = card.querySelector('.camBox'), row = document.createElement('div'); row.className = 'row op';
  const bCal = document.createElement('button'); bCal.textContent = 'Kalibrieren';
  const bGo = document.createElement('button'); bGo.textContent = 'Klick-Fahrt';
  const bZ = document.createElement('button'); bZ.textContent = 'Nullpunkt klicken';
  const bX = document.createElement('button'); bX.textContent = 'Abbrechen'; bX.classList.add('hidden');
  row.append(bCal, bGo, bZ, bX); card.appendChild(row);
  const ovRow = document.createElement('div'); ovRow.className = 'row wrap small';
  ovRow.innerHTML = '<label><input type="checkbox" class="ovShapes"> Zeichnung im Kamerabild zeigen</label> <label><input type="checkbox" class="ovPath"> Fräsbahn zeigen</label>';
  card.appendChild(ovRow);
  const ovS = ovRow.querySelector('.ovShapes'), ovP = ovRow.querySelector('.ovPath');
  try { ovS.checked = localStorage.getItem('cnc-ov-s') === '1'; ovP.checked = localStorage.getItem('cnc-ov-p') === '1'; } catch (e) {}
  ovS.onchange = ovP.onchange = () => { try { localStorage.setItem('cnc-ov-s', ovS.checked ? '1' : '0'); localStorage.setItem('cnc-ov-p', ovP.checked ? '1' : '0'); } catch (e) {} draw(); };
  const info = document.createElement('div'); info.className = 'small muted'; card.appendChild(info);
  const ov = document.createElement('canvas'); ov.className = 'trkCanvas calCanvas'; ov.style.pointerEvents = 'none'; box.appendChild(ov);
  let mode = null;
  function status() {
    info.textContent = cal.M ? 'Kalibriert mit ' + cal.pts.length + ' Punkten, grösste Abweichung ' + cal.err.toFixed(2) + ' mm. Kamera darf sich nicht mehr bewegen.'
      : 'Nicht kalibriert (' + cal.pts.length + ' von mind. 3 Punkten). ' + (cal.err && typeof cal.err === 'string' ? cal.err : '');
    bGo.disabled = bZ.disabled = !cal.M;
  }
  function draw() {
    const w = box.clientWidth, h = box.clientHeight; if (ov.width !== w || ov.height !== h) { ov.width = w; ov.height = h; }
    const c = ov.getContext('2d'); c.clearRect(0, 0, w, h);
    cal.pts.forEach((p, i) => { c.strokeStyle = '#ffd24a'; c.lineWidth = 2; c.beginPath(); c.arc(p.u * w, p.v * h, 7, 0, 7); c.stroke(); c.fillStyle = '#ffd24a'; c.font = '11px sans-serif'; c.fillText(String(i + 1), p.u * w + 9, p.v * h - 6); });
    if (cal.M) { // Maschinenbereich einzeichnen
      const m = C.getCfg().machine || {}, st = C.getStatus(); if (st && m.x) {
        const off = [st.mpos[0] - st.wpos[0], st.mpos[1] - st.wpos[1]];   // Arbeits- -> Maschinenkoordinaten
        c.strokeStyle = '#3b9eff88'; c.lineWidth = 1.5; c.beginPath();
        [[0, 0], [m.x, 0], [m.x, m.y], [0, m.y], [0, 0]].forEach(([x, y], i) => { const q = mm2px(x + off[0], y + off[1]); if (!q) return; i ? c.lineTo(q[0] * w, q[1] * h) : c.moveTo(q[0] * w, q[1] * h); });
        c.stroke();
        // Zeichnung / Fräsbahn über dem Livebild (Arbeits- -> Maschinenkoordinaten -> Pixel)
        const geo = (ovS.checked || ovP.checked) && C.getDrawGeo ? C.getDrawGeo() : null;
        const px = (x, y) => { const q = mm2px(x + off[0], y + off[1]); return q ? [q[0] * w, q[1] * h] : null; };
        if (geo && ovP.checked && geo.path) {
          const s = geo.path, n = Math.floor(s.length / 7), k = Math.max(1, Math.floor(n / 30000));
          c.strokeStyle = '#ffb454cc'; c.lineWidth = 1; c.beginPath();
          for (let i = 0; i < n; i += k) { const o = i * 7; if (s[o + 6] !== 1 || s[o + 4] >= 0) continue; const a = px(s[o], s[o + 1]), b = px(s[o + 2], s[o + 3]); if (a && b) { c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); } }
          c.stroke();
        }
        if (geo && ovS.checked) {
          c.strokeStyle = '#35e08a'; c.lineWidth = 1.6; c.setLineDash([]);
          geo.shapes.forEach(sh => {
            if (sh.drill) { const a = px(sh.drill[0], sh.drill[1]); if (a) { c.beginPath(); c.arc(a[0], a[1], 5, 0, 7); c.moveTo(a[0] - 8, a[1]); c.lineTo(a[0] + 8, a[1]); c.moveTo(a[0], a[1] - 8); c.lineTo(a[0], a[1] + 8); c.stroke(); } return; }
            c.beginPath(); let st = false;
            sh.pts.forEach(([x, y]) => { const a = px(x, y); if (!a) return; st ? c.lineTo(a[0], a[1]) : c.moveTo(a[0], a[1]); st = true; });
            if (sh.closed) c.closePath(); c.stroke();
          });
        }
      }
    }
  }
  setInterval(draw, 500);
  function arm(m, text) { mode = m; bX.classList.remove('hidden'); ov.style.pointerEvents = 'auto'; ov.style.cursor = 'crosshair'; info.textContent = text; }
  function disarm() { mode = null; bX.classList.add('hidden'); ov.style.pointerEvents = 'none'; status(); }
  bX.onclick = disarm;
  bCal.onclick = () => {
    if (cal.pts.length && confirm('Bisherige Kalibrierung behalten und Punkt hinzufügen?\n\nAbbrechen = neu beginnen')) { /* weiter */ } else { cal = { pts: [], M: null, err: null }; saveCal(); }
    arm('cal', 'Fahre die Werkzeugspitze an eine Stelle (Tisch verteilt, mind. 3 nicht in einer Linie) und klicke im Bild genau auf die Spitze.');
  };
  bGo.onclick = () => arm('go', 'Klicke im Bild auf den Zielpunkt. Die Spitze fährt dorthin (X/Y).');
  bZ.onclick = () => arm('zero', 'Klicke im Bild auf den Punkt, der X0/Y0 werden soll.');
  ov.addEventListener('pointerdown', async ev => {
    if (!mode) return; ev.preventDefault();
    const r = ov.getBoundingClientRect(), u = (ev.clientX - r.left) / r.width, v = (ev.clientY - r.top) / r.height, st = C.getStatus();
    if (!st) return;
    if (mode === 'cal') {
      cal.pts.push({ u, v, x: st.mpos[0], y: st.mpos[1] }); fitCal(); saveCal(); disarm();
      C.toast(cal.M ? 'Kalibriert (Abweichung ' + cal.err.toFixed(2) + ' mm)' : 'Punkt ' + cal.pts.length + ' gespeichert'); draw(); return;
    }
    if (!cal.M) return disarm();
    const q = px2mm(u, v), off = [st.mpos[0] - st.wpos[0], st.mpos[1] - st.wpos[1]];
    if (mode === 'go') {
      const wxy = [q[0] - off[0], q[1] - off[1]], m = C.getCfg().machine || {};
      if (m.x && (wxy[0] < -0.01 || wxy[1] < -0.01 || wxy[0] > m.x + 0.01 || wxy[1] > m.y + 0.01) && (m.origin === 'corner')) { C.toast('Ziel liegt ausserhalb des Tisches', true); disarm(); return; }
      if (confirm('Werkzeug nach X ' + wxy[0].toFixed(2) + '  Y ' + wxy[1].toFixed(2) + ' fahren?\n\nDie Fahrt erfolgt in der aktuellen Höhe. Fräser vorher auf sichere Höhe anheben!')) C.send({ cmd: 'goto', x: +wxy[0].toFixed(3), y: +wxy[1].toFixed(3) });
    } else if (mode === 'zero') {
      if (confirm('Dort X0 / Y0 setzen?\n(Maschinenposition ' + q[0].toFixed(2) + ' / ' + q[1].toFixed(2) + ')\n\nDie Maschine fährt nicht, nur der Nullpunkt (G54) verschiebt sich.')) C.send({ cmd: 'zero_at', x: +q[0].toFixed(3), y: +q[1].toFixed(3) });
    }
    disarm();
  });
  status();
}
$$('.camCard').forEach(setupCalCard);


// ------------------------------------------------------------ Gravier-Tiefe wählen
const DEPTHS = [0.05, 0.1, 0.15, 0.2, 0.3, 0.5, 1, 2];
function activeTool() { return shop.tools.find(t => t.id === shop.active_tool) || null; }
function vWidth(t, d) { return t && t.angle > 0 ? t.dia + 2 * d * Math.tan(t.angle * Math.PI / 360) : null; }
function setupEngr(box) {
  const kind = box.dataset.t, chips = box.querySelector('.engrChips'), info = box.querySelector('.engrInfo'), win = box.querySelector('.engrW');
  const depthEl = () => kind === 'cam' ? document.querySelector('#camFormCommon [data-key=depth]') : $('#ds_depth');
  const getD = () => { const e = depthEl(); return e ? +e.value || 0 : 0; };
  function setD(d) {
    const t = activeTool(), w = vWidth(t, d);
    if (kind === 'cam') { const v = { depth: d }; if (w) v.tool_dia = +w.toFixed(3); C.applyToCam(v); }
    else { const e = $('#ds_depth'); e.value = d; e.dispatchEvent(new Event('change')); if (w) { const f = $('#ds_tool_dia'); f.value = +w.toFixed(3); f.dispatchEvent(new Event('change')); } }
    refresh();
  }
  function refresh() {
    const d = getD(), t = activeTool(), w = vWidth(t, d);
    [...chips.children].forEach(b => b.classList.toggle('on', Math.abs(+b.dataset.d - d) < 1e-6));
    info.textContent = 'Tiefe ' + d + ' mm' + (t ? ' · Werkzeug: ' + t.name : ' · kein Werkzeug gewählt') + (w ? ' → Strichbreite ca. ' + w.toFixed(2) + ' mm' : (t ? ' (kein V-Stichel: Breite = Werkzeug-Ø)' : ''));
  }
  DEPTHS.forEach(d => { const b = document.createElement('button'); b.type = 'button'; b.textContent = d + ' mm'; b.dataset.d = d; b.onclick = () => setD(d); chips.appendChild(b); });
  box.querySelector('.engrW2D').onclick = () => {
    const t = activeTool(), want = +win.value;
    if (!t || !(t.angle > 0)) return C.toast('Zuerst einen V-Stichel (mit Winkel) als Werkzeug wählen', true);
    if (!(want > t.dia)) return C.toast('Die Breite muss grösser als die Spitze (' + t.dia + ' mm) sein', true);
    setD(+((want - t.dia) / (2 * Math.tan(t.angle * Math.PI / 360))).toFixed(3));
  };
  document.addEventListener('input', e => { if (e.target.matches('#camFormCommon [data-key=depth], #ds_depth')) refresh(); });
  document.addEventListener('change', e => { if (e.target.matches('#camFormCommon [data-key=depth], #ds_depth')) refresh(); });
  setInterval(refresh, 1500);
  refresh();
}
$$('.engr').forEach(setupEngr);

// ------------------------------------------------------------ Verdrahtung
const prevTab = C.onTab;
C.onTab = name => {
  if (prevTab) prevTab(name);
  if (name === 'shop') loadShop();
  if (name === 'control') loadHm();
  if (name === 'settings') fillNotify();
};
const prevMsg = C.onMsg;
C.onMsg = m => {
  if (prevMsg) prevMsg(m);
  if (m.type === 'hello') { if (C.fxLoad) C.fxLoad(); loadShop(); loadHm(); fillNotify(); updateResumeHint(m.job); }
  if (m.type === 'heightmap') { hmState = m; renderHm(); if (!m.running) loadHm(); }
  if (m.type === 'job') { updateResumeHint(m); if (['done', 'stopped', 'error'].includes(m.state)) setTimeout(loadShop, 600); }
};

// ------------------------------------------------------------ Maschinenauswahl (Bilder sind Zeichnungen, keine Fotos)
const MACHINES = [
  { id: 'ttc3018', brand: 'Two Trees', name: 'TTC3018 Pro', kind: 'small', col: '#2f6fd0', x: 300, y: 180, z: 45, rapid: 1000, rpm: 10000, spW: '≈ 100–200 W', ctrl: 'GRBL (USB)', note: 'Die Maschine dieser Installation. Typische 3018-Bauweise mit Spindel an einer Säule.' },
  { id: 'genmitsu3018', brand: 'Genmitsu', name: '3018-PROVer V2', kind: 'small', col: '#e0702b', x: 285, y: 180, z: 40, rapid: 2000, rpm: 10000, spW: '≈ 200 W', ctrl: 'GRBL 1.1 (USB)', note: 'Herstellerangabe 11,2 × 7,1 × 1,6 Zoll. Mit Endschaltern und Not-Aus.' },
  { id: 'vevor3018', brand: 'VEVOR', name: '3018, 500-W-Spindel', kind: 'small', col: '#d4372c', x: 300, y: 180, z: 80, rapid: 1500, rpm: 12000, spW: '500 W', ctrl: 'GRBL, Offline-Steuerung', note: 'Herstellerangabe 300 × 180 × 80 mm.' },
  { id: 'twotrees450', brand: 'Two Trees', name: 'TTC450 / TTC450 Pro', kind: 'htype', col: '#3a8f5c', x: 460, y: 460, z: 80, rapid: 800, rpm: 8000, spW: '80 W (500 W optional)', ctrl: 'ESP32/DLC32, GRBL-kompatibel', note: 'Herstellerangabe 460 × 460 × 80 mm, langsam (≈ 800 mm/min).' },
  { id: 'twotrees6050', brand: 'Two Trees', name: 'TTC6050', kind: 'htype', col: '#3a8f5c', x: 600, y: 500, z: 100, rapid: 1500, rpm: 12000, spW: '500 W', ctrl: 'GRBL-kompatibel', note: 'Herstellerangabe 600 × 500 × 100 mm.' },
  { id: 'vevor4040', brand: 'VEVOR', name: '4040, 100-W-Spindel', kind: 'htype', col: '#d4372c', x: 400, y: 400, z: 95, rapid: 1500, rpm: 10000, spW: '100 W', ctrl: 'GRBL (USB)', note: 'Herstellerangabe 15,75 × 15,75 × 3,74 Zoll.' },
  { id: 'prover4030', brand: 'Genmitsu', name: 'PROVerXL 4030 V2', kind: 'router', col: '#e0702b', x: 400, y: 300, z: 110, rapid: 5000, rpm: 10000, spW: '400 W', ctrl: 'GRBL 1.1h (USB)', note: 'Kugelumlaufspindeln, Closed-Loop-Motoren, bis 5000 mm/min.' },
  { id: 'prover6050', brand: 'Genmitsu', name: 'PROVerXL 6050 Plus', kind: 'router', col: '#e0702b', x: 600, y: 500, z: 115, rapid: 5000, rpm: 10000, spW: '≈ 400 W', ctrl: 'GRBL (USB)', note: 'Herstellerangabe 600 × 500 × 115 mm.' },
  { id: 'cnc6040', brand: 'China-Standard', name: 'CNC 6040 (800 W wassergekühlt)', kind: 'bridge', col: '#2b7fb8', x: 600, y: 400, z: 75, rapid: 3000, rpm: 24000, spW: '800 W – 2,2 kW (Frequenzumrichter)', ctrl: 'oft Mach3/LPT oder eigene USB-Karte – für diese Software GRBL-Umbau nötig', note: 'Arbeitsbereich je nach Händler 600 × 400 × 65–80 mm (manche geben X und Y vertauscht an: bei Bedarf tauschen).' },
  { id: 'cnc6040v', brand: 'VEVOR', name: 'CNC 6040, 4-Achs', kind: 'bridge', col: '#d4372c', x: 400, y: 600, z: 75, rapid: 3000, rpm: 24000, spW: '800 W (24000 U/min)', ctrl: 'eigene USB-Steuerkarte – GRBL-Umbau nötig', note: 'Herstellerangabe 395 × 600 × 75 mm.' },
  { id: 'shapeoko4', brand: 'Carbide 3D', name: 'Shapeoko 4 Standard', kind: 'rail', col: '#c9a227', x: 444.5, y: 444.5, z: 101.6, rapid: 5000, rpm: 24000, spW: 'Trimmfräse (Compact Router)', ctrl: 'Carbide Motion (GRBL-basiert)', note: 'Herstellerangabe 17,5 × 17,5 × 4 Zoll. Die XL-Version hat 838 × 444 mm.' },
  { id: 'shapeoko4xl', brand: 'Carbide 3D', name: 'Shapeoko 4 XL', kind: 'rail', col: '#c9a227', x: 838.2, y: 444.5, z: 101.6, rapid: 5000, rpm: 24000, spW: 'Trimmfräse', ctrl: 'Carbide Motion (GRBL-basiert)', note: 'Herstellerangabe 33 × 17,5 × 4 Zoll.' },
  { id: 'workbee1010', brand: 'OpenBuilds', name: 'WorkBee 1010', kind: 'rail', col: '#8a8f98', x: 824, y: 780, z: 122, rapid: 3000, rpm: 24000, spW: 'Trimmfräse oder Spindel (frei wählbar)', ctrl: 'GRBL (xPro/BlackBox)', note: 'Angabe des Händlers: 824 × 780 × 122 mm.' },
  { id: 'workbee1050', brand: 'OpenBuilds', name: 'WorkBee 1050', kind: 'rail', col: '#8a8f98', x: 317, y: 762, z: 122, rapid: 3000, rpm: 24000, spW: 'Trimmfräse oder Spindel', ctrl: 'GRBL', note: 'Schmale Bauform, 317 × 762 × 122 mm.' }
];
function machSvg(m, w) {
  const f = m.col, d = '#26303b', l = '#aebccb', sw = 3;
  let b = '<rect x="6" y="94" width="148" height="6" rx="2" fill="#3d4854"/>';                         // Grundplatte
  b += '<rect x="22" y="84" width="116" height="10" rx="2" fill="#6b7886"/>';                          // Tisch
  b += '<path d="M34 89h92" stroke="#3d4854" stroke-width="1.5" stroke-dasharray="6 5"/>';           // T-Nuten
  if (m.kind === 'small') {   // 3018: Säule hinten, Spindel an der Säule
    b += '<rect x="108" y="24" width="14" height="62" rx="2" fill="' + f + '"/><rect x="92" y="38" width="22" height="30" rx="3" fill="' + d + '"/><rect x="82" y="44" width="14" height="20" rx="3" fill="' + l + '"/><path d="M86 64l3 16 3-16z" fill="' + l + '"/>';
  } else if (m.kind === 'bridge') {   // 6040: schweres Portal mit grosser, wassergekühlter Spindel
    b += '<rect x="22" y="30" width="14" height="56" fill="' + f + '"/><rect x="124" y="30" width="14" height="56" fill="' + f + '"/><rect x="22" y="24" width="116" height="14" rx="2" fill="' + f + '"/><rect x="66" y="38" width="28" height="22" rx="2" fill="' + d + '"/><rect x="68" y="50" width="24" height="26" rx="5" fill="#4aa3d6"/><rect x="74" y="76" width="12" height="6" fill="' + l + '"/><path d="M78 82l2 6 2-6z" fill="' + l + '"/>';
  } else if (m.kind === 'rail') {   // Shapeoko/WorkBee: offener Rahmen, Portal auf Schienen, Trimmfräse
    b += '<rect x="14" y="76" width="132" height="6" fill="' + f + '"/><rect x="22" y="40" width="10" height="38" fill="' + f + '"/><rect x="128" y="40" width="10" height="38" fill="' + f + '"/><rect x="22" y="36" width="116" height="10" rx="2" fill="' + f + '"/><rect x="68" y="44" width="24" height="14" fill="' + d + '"/><rect x="70" y="56" width="20" height="20" rx="4" fill="#d84b3a"/><rect x="76" y="76" width="8" height="6" fill="' + l + '"/><path d="M78 82l2 6 2-6z" fill="' + l + '"/>';
  } else {   // htype (Two Trees / VEVOR): Portal mit dicker Querstrebe, Display
    b += '<rect x="26" y="32" width="12" height="54" fill="' + f + '"/><rect x="122" y="32" width="12" height="54" fill="' + f + '"/><rect x="26" y="28" width="108" height="12" rx="2" fill="' + f + '"/><rect x="70" y="40" width="22" height="18" rx="2" fill="' + d + '"/><rect x="72" y="54" width="18" height="20" rx="5" fill="' + l + '"/><path d="M78 74l3 12 3-12z" fill="' + l + '"/><rect x="40" y="12" width="20" height="13" rx="2" fill="#10151b" stroke="' + f + '"/>';
  }
  return '<svg viewBox="0 0 160 106" width="' + (w || 96) + '" height="' + Math.round((w || 96) * 106 / 160) + '" aria-hidden="true">' + b + '</svg>';
}
(function () {
  const grid = $('#mGrid'); if (!grid) return;
  const info = $('#mInfo');
  const sizeTxt = m => m.x + ' × ' + m.y + ' × ' + m.z + ' mm';
  MACHINES.forEach(m => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'sg'; b.dataset.id = m.id; b.title = m.brand + ' ' + m.name;
    b.innerHTML = machSvg(m, 96) + '<b>' + esc(m.name) + '</b><span class="muted">' + esc(m.brand) + '</span><span class="muted">' + sizeTxt(m) + '</span>';
    b.onclick = () => {
      grid.querySelectorAll('.sg').forEach(e => e.classList.toggle('on', e === b));
      info.innerHTML = '<div class="mach-info">' + machSvg(m, 150) + '<div><b>' + esc(m.brand + ' ' + m.name) + '</b><br>Arbeitsbereich: ' + sizeTxt(m) + '<br>Spindel: ' + esc(m.spW) + ', ' + m.rpm + ' U/min<br>Steuerung: ' + esc(m.ctrl) + '<br><span class="muted small">' + esc(m.note) + '</span></div></div>' +
        '<div class="row"><button type="button" id="mUse" class="b-ok">In Felder übernehmen</button><button type="button" id="mUseSave">Übernehmen und speichern</button></div>';
      const fill = () => { $('#mName').value = m.brand === 'China-Standard' ? m.name : m.brand + ' ' + m.name; $('#mX').value = m.x; $('#mY').value = m.y; $('#mZ').value = m.z; $('#mRapid').value = m.rapid; $('#mRpm').value = m.rpm; };
      $('#mUse').onclick = () => { fill(); C.toast('Werte eingetragen – unten «Speichern» drücken'); };
      $('#mUseSave').onclick = () => { fill(); $('#saveProfile').click(); };
    };
    grid.appendChild(b);
  });
})();
})();
