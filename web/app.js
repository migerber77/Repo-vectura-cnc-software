(() => {
'use strict';
const $ = s => document.querySelector(s);
const $$ = s => Array.from(document.querySelectorAll(s));

let ws = null, cfg = {}, status = null, job = null, conn = {}, settings = {}, parserState = '';
let jogStep = 10, previewName = null, lastGcode = '', camKind = 'svg', fonts = [];
let jobInfo = null, me = null;

// ---------------------------------------------------------------- Hilfen
function toast(msg, err) {
  const t = $('#toast');
  t.textContent = msg;
  t.className = 'toast' + (err ? ' err' : '');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.add('hidden'), err ? 6000 : 2500);
}
function fmtTime(s) {
  s = Math.max(0, Math.round(s || 0));
  const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60;
  return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0');
}
function store(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
function load(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
async function api(method, path, body, raw) {
  const opt = { method };
  if (body !== undefined) opt.body = raw ? body : JSON.stringify(body);
  const r = await fetch('/api/' + path, opt);
  const txt = await r.text();
  let data = null;
  try { data = JSON.parse(txt); } catch (e) { data = txt; }
  if (r.status === 401 && !path.startsWith('auth/')) { me = null; showAuth(); }
  if (!r.ok) throw new Error((data && data.error) || txt || r.statusText);
  return data;
}
function send(o) {
  if (me && me.role === 'viewer' && o.cmd !== 'ping') return;
  if (ws && ws.readyState === 1) ws.send(JSON.stringify(o));
  else toast('Keine Verbindung zum Server', true);
}

// ---------------------------------------------------------------- Vorschau
class Preview {
  constructor(cv, opts) {
    this.cv = cv; this.ctx = cv.getContext('2d'); this.opts = opts || {};
    this.segs = []; this.bbox = [0, 0, 0, 0, 0, 0]; this.n = 0; this.doneIdx = 0; this.tool = null;
    this.base = document.createElement('canvas'); this.done = document.createElement('canvas');
    this.dirty = true; this.pending = false;
    new ResizeObserver(() => { this.dirty = true; this.schedule(); }).observe(cv);
  }
  set(segs, bbox) {
    this.segs = segs || []; this.n = Math.floor(this.segs.length / 7); this.bbox = bbox || [0, 0, 0, 0, 0, 0];
    this.doneIdx = 0; this.dirty = true; this.schedule();
  }
  setTool(x, y) { this.tool = [x, y]; this.schedule(); }
  setProgress(line) {
    if (this.dirty) return;      // wird nach dem Layout in draw() nachgeholt
    let lo = 0, hi = this.n;
    const s = this.segs;
    while (lo < hi) { const m = (lo + hi) >> 1; if (s[m * 7 + 5] < line) lo = m + 1; else hi = m; }
    if (lo < this.doneIdx) { this.doneIdx = 0; this.clear(this.done); }
    if (lo !== this.doneIdx) { this.paint(this.done, this.doneIdx, lo, true); this.doneIdx = lo; this.schedule(); }
  }
  schedule() { if (!this.pending) { this.pending = true; requestAnimationFrame(() => { this.pending = false; this.draw(); }); } }
  clear(c) { c.getContext('2d').clearRect(0, 0, c.width, c.height); }
  layout() {
    const cv = this.cv, dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = cv.clientWidth, h = cv.clientHeight;
    if (!w || !h) return false;
    for (const c of [cv, this.base, this.done]) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    this.dpr = dpr; this.w = w; this.h = h;
    let [x0, y0, , x1, y1] = this.bbox;
    x0 = Math.min(x0, 0); y0 = Math.min(y0, 0);
    let bw = Math.max(x1 - x0, 1), bh = Math.max(y1 - y0, 1);
    const m = 24;
    this.s = Math.min((w - 2 * m) / bw, (h - 2 * m) / bh);
    this.ox = m + ((w - 2 * m) - bw * this.s) / 2 - x0 * this.s;
    this.oy = h - m - ((h - 2 * m) - bh * this.s) / 2 + y0 * this.s;
    return true;
  }
  X(x) { return this.ox + x * this.s; }
  Y(y) { return this.oy - y * this.s; }
  paint(canvas, i0, i1, done) {
    const c = canvas.getContext('2d');
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const zmin = Math.min(this.bbox[2], -0.001);
    const cols = done ? ['#8fe6bb', '#5fdc9b', '#3fd08a', '#2fb877', '#249a63']
                      : ['#e7d28a', '#e8bf59', '#e8a73a', '#e08a2b', '#cf6a1f'];
    const groups = [[], [], [], [], [], []];
    const s = this.segs;
    for (let i = i0; i < i1; i++) {
      const o = i * 7;
      if (s[o + 6] === 0) { if (!done) groups[5].push(o); continue; }
      const z = s[o + 4];
      const b = z >= -0.001 ? 0 : Math.min(4, 1 + Math.floor(Math.min(1, z / zmin) * 3.999));
      groups[b].push(o);
    }
    c.lineWidth = Math.max(1, Math.min(2.2, 0.35 * this.s)); c.lineCap = 'round';
    for (let g = 0; g < 6; g++) {
      if (!groups[g].length) continue;
      c.beginPath();
      for (const o of groups[g]) { c.moveTo(this.X(s[o]), this.Y(s[o + 1])); c.lineTo(this.X(s[o + 2]), this.Y(s[o + 3])); }
      if (g === 5) { c.strokeStyle = '#4d5964'; c.lineWidth = 0.7; c.setLineDash([3, 3]); }
      else { c.strokeStyle = cols[g]; c.setLineDash([]); c.lineWidth = Math.max(1, Math.min(2.2, 0.35 * this.s)); }
      c.stroke();
    }
    c.setLineDash([]);
  }
  draw() {
    if (this.dirty) {
      if (!this.layout()) return;
      this.dirty = false;
      this.clear(this.base); this.clear(this.done);
      this.paint(this.base, 0, this.n, false);
      this.doneIdx = 0;
      if (this.progLine) this.setProgress(this.progLine);
    }
    const c = this.ctx;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.clearRect(0, 0, this.w, this.h);
    // Raster
    const steps = [1, 5, 10, 50, 100, 500];
    const st = steps.find(v => v * this.s > 28) || 500;
    const [bx0, by0, , bx1, by1] = this.bbox;
    const gx0 = Math.floor(Math.min(bx0, 0) / st) * st, gy0 = Math.floor(Math.min(by0, 0) / st) * st;
    c.strokeStyle = '#1a2129'; c.lineWidth = 1; c.beginPath();
    for (let x = gx0; x <= bx1 + st; x += st) { c.moveTo(this.X(x), 0); c.lineTo(this.X(x), this.h); }
    for (let y = gy0; y <= by1 + st; y += st) { c.moveTo(0, this.Y(y)); c.lineTo(this.w, this.Y(y)); }
    c.stroke();
    // Nullpunkt
    c.strokeStyle = '#3b9eff'; c.lineWidth = 1.5; c.beginPath();
    c.moveTo(this.X(0) - 8, this.Y(0)); c.lineTo(this.X(0) + 8, this.Y(0));
    c.moveTo(this.X(0), this.Y(0) - 8); c.lineTo(this.X(0), this.Y(0) + 8); c.stroke();
    c.drawImage(this.base, 0, 0, this.w, this.h);
    c.drawImage(this.done, 0, 0, this.w, this.h);
    if (this.n) {
      c.fillStyle = '#8b98a7'; c.font = '12px system-ui';
      c.fillText((bx1 - bx0).toFixed(1) + ' × ' + (by1 - by0).toFixed(1) + ' mm, Tiefe ' + (-this.bbox[2]).toFixed(2) + ' mm', 8, this.h - 8);
    } else {
      c.fillStyle = '#5b6672'; c.font = '14px system-ui'; c.textAlign = 'center';
      c.fillText(this.opts.empty || 'Keine Vorschau', this.w / 2, this.h / 2); c.textAlign = 'left';
    }
    if (this.tool && this.opts.tool) {
      const x = this.X(this.tool[0]), y = this.Y(this.tool[1]);
      c.strokeStyle = '#ff5d5d'; c.lineWidth = 2; c.beginPath(); c.arc(x, y, 7, 0, 7); c.moveTo(x - 12, y); c.lineTo(x + 12, y);
      c.moveTo(x, y - 12); c.lineTo(x, y + 12); c.stroke();
    }
  }
  progress(line) { this.progLine = line; this.setProgress(line); }
}
let jobPrev, camPrev;

// ---------------------------------------------------------------- Tabs
function showTab(name) {
  const btn = $('#tabs button[data-tab="' + name + '"]');
  const role = me ? me.role : '';
  if (!btn || (btn.classList.contains('admin') && role !== 'admin') || (btn.classList.contains('op') && !(role === 'operator' || role === 'admin'))) name = 'control';
  const navName = name === 'cam' ? 'draw' : name;     // «Import & CAM» gehört zum Reiter «Fräsen»
  $$('#tabs button').forEach(b => b.classList.toggle('active', b.dataset.tab === navName));
  $$('.tab').forEach(t => t.classList.toggle('active', t.id === 'tab-' + name));
  if (name === 'job') { jobPrev.dirty = true; jobPrev.schedule(); refreshFiles(); }
  if (name === 'cam') { camPrev.dirty = true; camPrev.schedule(); }
  if (name === 'console') { const l = $('#log'); l.scrollTop = l.scrollHeight; }
  if (name === 'settings') { renderSettings(); loadCamStatus(); loadUpdate(); loadHttps(); }
  if (name === 'users') { loadUsers(); loadAudit(); }
  $$('#dnav [data-tab]').forEach(b => b.classList.toggle('active', b.dataset.tab === navName));
  curTab = name; camUpdate();
  if (window.CNC && window.CNC.onTab) window.CNC.onTab(name);
  if (window.CNC && window.CNC.onTab) window.CNC.onTab(name);
  store('cnc-tab', name);
}
$$('#tabs button').forEach(b => b.onclick = () => showTab(b.dataset.tab));
$$('.fmode button').forEach(b => b.onclick = () => showTab(b.dataset.go));

// ---------------------------------------------------------------- Menü
function drawer(open) { $('#drawer').classList.toggle('hidden', !open); }
$('#menuBtn').onclick = () => drawer(true);
$('#drawerBack').onclick = () => drawer(false);
$$('#dnav [data-tab]').forEach(b => b.onclick = () => { showTab(b.dataset.tab); drawer(false); });
$('#dAccount').onclick = () => { drawer(false); $('#userBtn').click(); };
$('#dLogout').onclick = () => { drawer(false); $('#logoutBtn').click(); };
$('#dAbout').onclick = () => {
  drawer(false);
  $('#aboutMachine').textContent = ((cfg.machine || {}).name || '–') + ((cfg.machine || {}).x ? '  (' + cfg.machine.x + ' × ' + cfg.machine.y + ' × ' + cfg.machine.z + ' mm)' : '');
  $('#aboutGrbl').textContent = (conn && conn.connected && conn.version) ? conn.version : 'nicht verbunden';
  $('#aboutModal').classList.remove('hidden');
};
$('#aboutClose').onclick = () => $('#aboutModal').classList.add('hidden');
$('#aboutModal').addEventListener('click', e => { if (e.target.id === 'aboutModal') $('#aboutModal').classList.add('hidden'); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') { drawer(false); $('#aboutModal').classList.add('hidden'); } });
function setVersion() { $$('.ver').forEach(e => e.textContent = cfg.version || '–'); }

// ---------------------------------------------------------------- WebSocket
function connectWS() {
  if (!me) return;
  const w = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws');
  ws = w;
  w.onopen = () => { $('#connPill').title = ''; };
  w.onmessage = e => handle(JSON.parse(e.data));
  w.onclose = async () => {
    if (ws !== w) return;
    setConnPill(false, 'Server weg');
    $('#statePill').textContent = '–'; $('#statePill').className = 'pill';
    try { const s = await api('GET', 'auth/state'); if (!s.user) { me = null; showAuth(s.setup_needed); return; } } catch (e) {}
    setTimeout(connectWS, 1500);
  };
}
let curTab = 'control';

// ---------------------------------------------------------------- Anmeldung
const ROLE_DE = { viewer: 'Betrachter', operator: 'Bediener', admin: 'Admin' };
function applyUser(u) {
  me = u;
  document.body.classList.remove('r-viewer', 'r-operator', 'r-admin');
  if (u) document.body.classList.add('r-' + u.role);
  const b = $('#userBtn');
  $('#dAccName').textContent = u ? u.name + ' · ' + ROLE_DE[u.role] : 'Konto';
  b.classList.toggle('hidden', !u);
  if (u) b.textContent = u.name + ' · ' + ROLE_DE[u.role];
  if (u && !fonts.length && typeof loadFonts === 'function') loadFonts();
  $('#estop').classList.toggle('hidden', !u);
}
let setupMode = false;
function showAuth(setup) {
  if (typeof setup === 'boolean') setupMode = setup;
  applyUser(null);
  if (ws) { const w = ws; ws = null; try { w.close(); } catch (e) {} }
  camUpdate();
  $('#authTitle').textContent = setupMode ? 'Ersteinrichtung' : 'Anmelden';
  $('#authHint').textContent = setupMode ? 'Noch kein Benutzer vorhanden. Lege jetzt den ersten Admin an.' : '';
  $('#auPw2Row').classList.toggle('hidden', !setupMode);
  $('#auPw2').required = setupMode;
  $('#auPw').autocomplete = setupMode ? 'new-password' : 'current-password';
  $('#authGo').textContent = setupMode ? 'Admin anlegen' : 'Anmelden';
  $('#authErr').classList.add('hidden');
  $('#accountModal').classList.add('hidden');
  $('#authOverlay').classList.remove('hidden');
  setTimeout(() => $('#auUser').focus(), 50);
}
$('#authForm').onsubmit = async ev => {
  ev.preventDefault();
  const err = $('#authErr'), go = $('#authGo');
  err.classList.add('hidden');
  const user = $('#auUser').value.trim(), password = $('#auPw').value;
  try {
    if (setupMode && password !== $('#auPw2').value) throw new Error('Die Passwörter stimmen nicht überein.');
    go.disabled = true;
    const r = await api('POST', setupMode ? 'auth/setup' : 'auth/login', { user, password, remember: $('#auRemember').checked });
    $('#auPw').value = ''; $('#auPw2').value = '';
    $('#authOverlay').classList.add('hidden');
    applyUser(r.user); connectWS();
  } catch (e) { err.textContent = e.message; err.classList.remove('hidden'); }
  finally { go.disabled = false; }
};
$('#userBtn').onclick = () => {
  $('#accName').textContent = me.name; $('#accRole').textContent = 'Rolle: ' + ROLE_DE[me.role];
  $('#pwOld').value = ''; $('#pwNew').value = '';
  $('#accountModal').classList.remove('hidden');
};
$('#accClose').onclick = () => $('#accountModal').classList.add('hidden');
$('#pwForm').onsubmit = async ev => {
  ev.preventDefault();
  try {
    await api('POST', 'auth/password', { old: $('#pwOld').value, new: $('#pwNew').value });
    $('#accountModal').classList.add('hidden'); toast('Passwort geändert');
  } catch (e) { toast(e.message, true); }
};
$('#logoutBtn').onclick = async () => {
  try { await api('POST', 'auth/logout', {}); } catch (e) {}
  showAuth(false);
};
async function boot() {
  try {
    const s = await api('GET', 'auth/state');
    if (s.user) { applyUser(s.user); connectWS(); } else showAuth(s.setup_needed);
  } catch (e) { setTimeout(boot, 2000); }
}

// ---------------------------------------------------------------- Benutzerverwaltung
async function loadUsers() {
  try {
    const r = await api('GET', 'users');
    const t = $('#userTable'); t.innerHTML = '';
    r.users.forEach(u => {
      const tr = document.createElement('tr');
      const n = document.createElement('td'); n.textContent = u.name; n.style.width = 'auto'; n.style.color = 'var(--text)'; n.style.fontFamily = 'inherit';
      const rd = document.createElement('td'), sel = document.createElement('select'); sel.className = 'userrole';
      r.roles.forEach(x => { const o = document.createElement('option'); o.value = x; o.textContent = ROLE_DE[x]; sel.appendChild(o); });
      sel.value = u.role;
      sel.onchange = async () => { try { await api('PUT', 'users/' + encodeURIComponent(u.name), { role: sel.value }); toast('Rolle geändert'); loadAudit(); }
        catch (e) { toast(e.message, true); loadUsers(); } };
      rd.appendChild(sel);
      const bd = document.createElement('td'); bd.style.whiteSpace = 'nowrap';
      const bp = document.createElement('button'); bp.textContent = 'Passwort'; bp.style.minHeight = '34px';
      bp.onclick = async () => {
        const pw = prompt('Neues Passwort für ' + u.name + ' (min. 8 Zeichen):');
        if (!pw) return;
        try { await api('PUT', 'users/' + encodeURIComponent(u.name), { password: pw }); toast('Passwort gesetzt'); loadAudit(); } catch (e) { toast(e.message, true); }
      };
      const bx = document.createElement('button'); bx.textContent = '✕'; bx.title = 'Löschen'; bx.style.minHeight = '34px';
      bx.onclick = async () => {
        if (!confirm(u.name + ' wirklich löschen?')) return;
        try { await api('DELETE', 'users/' + encodeURIComponent(u.name)); loadUsers(); loadAudit(); } catch (e) { toast(e.message, true); }
      };
      bd.append(bp, ' ', bx); tr.append(n, rd, bd); t.appendChild(tr);
    });
  } catch (e) { toast(e.message, true); }
}
async function loadAudit() {
  try {
    const r = await api('GET', 'audit');
    const d = $('#auditList'); d.textContent = '';
    r.audit.forEach(a => {
      const row = document.createElement('div');
      row.textContent = a.time + '  ' + a.user + ': ' + a.text;
      d.appendChild(row);
    });
    if (!r.audit.length) d.textContent = 'Noch keine Einträge';
  } catch (e) { /* ignorieren */ }
}
$('#auditReload').onclick = loadAudit;
$('#userAdd').onsubmit = async ev => {
  ev.preventDefault();
  try {
    await api('POST', 'users', { name: $('#uaName').value.trim(), password: $('#uaPw').value, role: $('#uaRole').value });
    $('#uaName').value = ''; $('#uaPw').value = ''; toast('Benutzer angelegt'); loadUsers(); loadAudit();
  } catch (e) { toast(e.message, true); }
};

// ---------------------------------------------------------------- Kamera
let camTimer = null;
function camBoxes() { return $$('.camCard'); }
function camAvailable() { return !!(me && ((cfg.camera && cfg.camera.enabled) || cfg.camera_url)); }
function camUpdate() {
  clearTimeout(camTimer);
  camBoxes().forEach(card => {
    const img = card.querySelector('img'), err = card.querySelector('.camErr');
    const show = camAvailable() && card.dataset.tab === curTab;
    card.classList.toggle('hidden', !(camAvailable() && ['control', 'job'].includes(card.dataset.tab)) );
    if (!show) { if (img.getAttribute('src')) img.removeAttribute('src'); return; }
    if (!img.getAttribute('src')) {
      err.classList.add('hidden');
      img.onload = () => err.classList.add('hidden');
      img.onerror = async () => {
        img.removeAttribute('src');
        let txt = 'Kein Kamerabild';
        if (!cfg.camera_url) { try { const s = await api('GET', 'camera/status'); txt = s.error || (s.ffmpeg ? txt : 'ffmpeg ist nicht installiert'); } catch (e) {} }
        err.textContent = txt; err.classList.remove('hidden');
        camTimer = setTimeout(camUpdate, 6000);
      };
      img.src = cfg.camera_url || ('/camera/stream?' + Date.now());
    }
  });
}
function toggleCamBig(card) {
  const on = !card.classList.contains('big');
  $$('.camCard.big').forEach(c => c.classList.remove('big'));
  card.classList.toggle('big', on);
  document.body.classList.toggle('camBigOpen', on);
  const b = card.querySelector('.camBig'); if (b) b.textContent = (window.CNC_I18N ? window.CNC_I18N.t : x => x)(on ? 'Bild verkleinern' : 'Bild vergrössern');
}
document.addEventListener('keydown', ev => { if (ev.key === 'Escape') { const c = document.querySelector('.camCard.big'); if (c) toggleCamBig(c); } });
document.addEventListener('click', ev => {
  const card = ev.target.closest('.camCard');
  if (!card) return;
  if (ev.target.classList.contains('camCross')) card.querySelector('.cross').classList.toggle('hidden');
  if (ev.target.classList.contains('camBig')) toggleCamBig(card);
  if (ev.target.classList.contains('camSnap')) {
    const a = document.createElement('a'); a.href = '/camera/snapshot.jpg'; a.download = 'kamera-' + Date.now() + '.jpg'; a.click();
  }
});
async function loadCamStatus() {
  if (!me || me.role !== 'admin') return;
  try {
    const s = await api('GET', 'camera/status');
    const sel = $('#cDev'), cur = (cfg.camera && cfg.camera.device) || 'auto';
    sel.innerHTML = '';
    [['auto', 'Automatisch (erste Kamera)']].concat(s.devices.map(d => [d, d.replace('/dev/v4l/by-id/', '')])).forEach(([v, t]) => {
      const o = document.createElement('option'); o.value = v; o.textContent = t; sel.appendChild(o);
    });
    sel.value = [...sel.options].some(o => o.value === cur) ? cur : 'auto';
    $('#camStatus').textContent = (s.ffmpeg ? '' : 'ffmpeg fehlt (sudo apt install ffmpeg). ') +
      (s.devices.length ? s.devices.length + ' Kamera-Gerät(e) gefunden.' : 'Keine Kamera unter /dev/video* gefunden.') +
      (s.running ? ' Stream läuft (' + s.mode + ', ' + s.viewers + ' Zuschauer).' : '') + (s.error ? ' Fehler: ' + s.error : '');
  } catch (e) { $('#camStatus').textContent = e.message; }
}
$('#camTest').onclick = loadCamStatus;

// ---------------------------------------------------------------- Update
function updMsg(t, err) { const m = $('#updMsg'); m.textContent = t; m.classList.toggle('err', !!err); m.classList.toggle('hidden', !t); }
async function loadUpdate() {
  if (!me || me.role !== 'admin') return;
  try {
    const r = await api('GET', 'update/info');
    $('#updVer').textContent = r.version; $('#updUrl').value = r.url || '';
    const ul = $('#updBackups'); ul.innerHTML = '';
    if (!r.backups.length) ul.innerHTML = '<li class="muted">Noch keine Sicherung</li>';
    r.backups.forEach(b => {
      const li = document.createElement('li');
      const nm = document.createElement('span'); nm.className = 'nm'; nm.textContent = b.name.replace(/^backup-|\.zip$/g, '');
      const bt = document.createElement('button'); bt.textContent = 'Zurückrollen';
      bt.onclick = () => { if (confirm('Auf ' + nm.textContent + ' zurückrollen? Die Station startet neu.')) doUpdate('update/rollback', JSON.stringify({ name: b.name }), true); };
      li.append(nm, bt); ul.appendChild(li);
    });
  } catch (e) { /* ignorieren */ }
}
async function doUpdate(path, body, raw) {
  updMsg('Wird geprüft und eingespielt …');
  try {
    const r = await api('POST', path, body === undefined ? {} : body, raw);
    updMsg('Version ' + r.new + ' eingespielt (vorher ' + r.old + '). Die Station startet neu …');
    waitRestart();
  } catch (e) { updMsg(e.message, true); }
}
function waitRestart() {
  let tries = 0;
  const poll = async () => {
    tries++;
    try { await new Promise(r => setTimeout(r, tries === 1 ? 2500 : 1500)); const r = await fetch('/api/auth/state'); if (r.ok) { location.reload(); return; } } catch (e) {}
    if (tries < 40) poll(); else updMsg('Neustart dauert ungewöhnlich lange. Seite neu laden oder Dienst prüfen.', true);
  };
  poll();
}
$('#updFile').onchange = async ev => {
  const f = ev.target.files[0]; ev.target.value = '';
  if (!f) return;
  if (!confirm(f.name + ' einspielen? Die Station startet danach neu.')) return;
  await doUpdate('update/upload', await f.arrayBuffer(), true);
};
$('#updSaveUrl').onclick = async () => { try { await api('POST', 'config', { update_url: $('#updUrl').value.trim() }); toast('Adresse gespeichert'); } catch (e) { toast(e.message, true); } };
$('#updCheck').onclick = async () => {
  try {
    await api('POST', 'config', { update_url: $('#updUrl').value.trim() });
    updMsg('Prüfe …');
    const r = await api('POST', 'update/check', {});
    updMsg(r.newer ? 'Neue Version verfügbar: ' + r.available + ' (installiert: ' + r.current + '). «Von GitHub aktualisieren» spielt sie ein.' : 'Du hast bereits die neuste Version (' + r.current + ').');
  } catch (e) { updMsg(e.message, true); }
};
$('#updFromUrl').onclick = async () => {
  if (!confirm('Update von GitHub (bzw. eigener Adresse) laden und einspielen? Die Station startet danach neu.')) return;
  try { await api('POST', 'config', { update_url: $('#updUrl').value.trim() }); } catch (e) { return updMsg(e.message, true); }
  doUpdate('update/url', {});
};
$('#saveCam').onclick = async () => {
  try {
    await api('POST', 'config', { camera: { enabled: $('#cEn').checked, device: $('#cDev').value, size: $('#cSize').value,
      fps: +$('#cFps').value || 15, format: $('#cFmt').value }, camera_url: $('#mCam').value.trim() });
    toast('Kamera gespeichert'); setTimeout(loadCamStatus, 1500);
  } catch (e) { toast(e.message, true); }
};

function handle(m) {
  if (window.CNC && window.CNC.onMsg) window.CNC.onMsg(m);
  switch (m.type) {
    case 'hello':
      if (m.user) applyUser(m.user);
      cfg = m; conn = m.conn; status = m.status; job = m.job; settings = m.settings || {}; parserState = m.parser || '';
      applyConfig(); renderConn(); renderStatus(); renderJob(); renderPorts(m.ports); renderSettings(); refreshFiles();
      loadPreview();
      showTab(load('cnc-tab', 'control'));
      break;
    case 'status': status = m.status; if (m.job) job = m.job; renderStatus(); renderJob(); break;
    case 'conn': conn = m; renderConn(); renderEstop(); break;
    case 'line': logLine(m.dir, m.text); break;
    case 'settings': settings = m.settings; if ($('#tab-settings').classList.contains('active')) renderSettings(); break;
    case 'parser': parserState = m.text; $('#parserState').textContent = 'Modalstatus: ' + parserState; break;
    case 'job': {
      const nameChanged = !job || job.name !== m.name;
      job = m; renderJob();
      if (m.state === 'loaded' || nameChanged) loadPreview();
      if (m.state === 'done') toast('Auftrag fertig');
      break;
    }
    case 'alarm': $('#alarmText').textContent = 'ALARM ' + m.code + ': ' + m.text; $('#alarmBar').classList.remove('hidden'); break;
    case 'error': toast(m.text, true); logLine('err', m.text); break;
    case 'config': cfg = Object.assign(cfg, m); applyConfig(); break;
    case 'auth_lost': boot(); break;
    case 'role_changed': api('GET', 'auth/state').then(s => { if (s.user) { applyUser(s.user); showTab(curTab); } else showAuth(s.setup_needed); }); break;
  }
}

// ---------------------------------------------------------------- Rendering
const STATE_DE = { Idle: 'Bereit', Run: 'Läuft', Hold: 'Pause', Jog: 'Verfahren', Alarm: 'ALARM', Door: 'Tür offen',
  Check: 'Prüfmodus', Home: 'Referenzfahrt', Sleep: 'Ruhe', Getrennt: 'Getrennt', Verbinde: 'Verbinde …' };
function setConnPill(on, txt) { const p = $('#connPill'); p.textContent = txt; p.className = 'pill ' + (on ? 'on' : 'off'); }
function renderConn() {
  if (conn.connected) setConnPill(true, conn.ready ? 'Verbunden' : 'Warte …'); else setConnPill(false, 'Getrennt');
  $('#versionInfo').textContent = conn.connected ? ((conn.port || '') + (conn.version ? '  |  ' + conn.version : '')) : '';
  updateButtons();
}
function renderStatus() {
  if (!status) return;
  const s = status;
  ['x', 'y', 'z'].forEach((a, i) => {
    $('#w' + a).textContent = s.wpos[i].toFixed(3);
    $('#m' + a).textContent = s.mpos[i].toFixed(2);
  });
  const p = $('#statePill');
  p.textContent = STATE_DE[s.state] || s.state;
  p.className = 'pill st-' + s.state.toLowerCase();
  $('#liveFeed').textContent = Math.round(s.feed); $('#liveSpindle').textContent = Math.round(s.spindle);
  $('#ovF').textContent = s.ov[0]; $('#ovR').textContent = s.ov[1]; $('#ovS').textContent = s.ov[2];
  $('#alarmBar').classList.toggle('hidden', s.state !== 'Alarm');
  renderEstop();
  if (s.state === 'Alarm' && !$('#alarmText').textContent.startsWith('ALARM ')) $('#alarmText').textContent = 'Maschine gesperrt (Alarm)';
  if (s.state !== 'Alarm') $('#alarmText').textContent = 'Alarm';
  jobPrev.setTool(s.wpos[0], s.wpos[1]);
  updateButtons();
}
function renderJob() {
  const j = job;
  if (!j) { $('#jobName').textContent = ''; $('#jobState').textContent = 'kein Auftrag'; updateButtons(); return; }
  const stDe = { loaded: 'Geladen', running: 'Läuft', paused: 'Pausiert', done: 'Fertig', stopped: 'Gestoppt', error: 'Fehler' };
  $('#jobName').textContent = j.name;
  $('#jobState').textContent = stDe[j.state] || j.state;
  const pct = j.total ? Math.min(100, j.acked / j.total * 100) : 0;
  $('#jobBar').style.width = pct + '%';
  $('#jobPct').textContent = (j.state === 'done' ? 100 : Math.floor(pct)) + ' %';
  $('#jobLines').textContent = j.acked + ' / ' + j.total;
  $('#jobElapsed').textContent = j.t0 === 0 && j.state === 'loaded' ? '–' : fmtTime(j.elapsed);
  $('#jobRemain').textContent = j.state === 'loaded' ? '≈ ' + fmtTime(j.est_total) : (j.state === 'done' ? '0:00' : '≈ ' + fmtTime(j.remaining));
  const m = $('#jobMsg');
  m.textContent = j.msg || ''; m.className = 'msg' + (j.state === 'error' ? ' err' : '') + (j.msg ? '' : ' hidden');
  jobPrev.progress(j.state === 'done' ? j.total : j.acked);
  updateButtons();
}
function renderEstop() {
  const on = !!((conn && conn.estop) || (status && status.state === 'Alarm' && conn && conn.connected));
  const b = $('#estop');
  b.classList.toggle('on', on);
  b.title = on ? 'NOT-HALT ausgelöst – tippen zum Quittieren' : 'NOT-HALT: stoppt sofort';
  if (!on) $('#estopAsk').classList.add('hidden');
}
$('#estop').onclick = () => {
  if ($('#estop').classList.contains('on')) { $('#estopAsk').classList.toggle('hidden'); return; }
  send({ cmd: 'estop' });
};
$('#estopAck').onclick = () => { $('#estopAsk').classList.add('hidden'); send({ cmd: 'unlock' }); };
$('#estopNo').onclick = () => $('#estopAsk').classList.add('hidden');
function updateButtons() {
  const c = conn.connected && conn.ready, s = status ? status.state : '', js = job ? job.state : '';
  const running = js === 'running', paused = js === 'paused';
  $('#jobStart').disabled = !c || !job || running || paused || s !== 'Idle';
  $('#jobPause').disabled = !running;
  $('#jobResume').disabled = !(paused || (js === 'running' && s.startsWith('Hold')));
  $('#jobStop').disabled = !(running || paused);
  $('#jobFrame').disabled = !c || !job || running || paused || s !== 'Idle';
  $('#connectBtn').disabled = conn.connected; $('#disconnectBtn').disabled = !conn.connected || running || paused;
  const lock = !c || running || paused;
  $$('.pad button, [data-zero], #zTouch, #gotoZero, #gotoSafe, #spOn, #spOff, #dSpOn, #dSpOff, #dGotoZero, #dGotoSafe, #probeBtn, [data-cmd=home]').forEach(b => b.disabled = lock);
}
async function loadPreview() {
  try {
    const p = await api('GET', 'job/preview');
    if (p.name !== previewName) previewName = p.name;
    jobPrev.set(p.segs, p.bbox);
    jobPrev.progLine = 0;
    $('#jobSize').textContent = p.nseg ? (p.bbox[3] - p.bbox[0]).toFixed(1) + ' × ' + (p.bbox[4] - p.bbox[1]).toFixed(1) : '–';
    if (job) jobPrev.progress(job.state === 'done' ? job.total : job.acked);
  } catch (e) { /* ignorieren */ }
}
function applyConfig() {
  setVersion();
  const m = cfg.machine || {};
  $('#machineName').textContent = m.name || '';
  $('#mName').value = m.name || ''; $('#mX').value = m.x; $('#mY').value = m.y; $('#mZ').value = m.z; $('#mRapid').value = m.rapid; $('#mOrigin').value = m.origin || 'free'; $('#mSmax').value = m.spindle_max || 1000; $('#mRpm').value = m.rpm_max || 10000; $('#mPre').checked = cfg.preflight !== false;
  $('#mCam').value = cfg.camera_url || '';
  if (cfg.serial) { if (cfg.serial.protocol) $('#protoSel').value = cfg.serial.protocol; if (cfg.serial.baud) $('#baudSel').value = String(cfg.serial.baud); }
  if (m.jog_feed && !applyConfig.done && !load('#jogXY', null)) { $('#jogXY').value = m.jog_feed; speedLabels(); }
  applyConfig.done = true;
  const c = cfg.camera || {};
  $('#cEn').checked = !!c.enabled; $('#cSize').value = c.size || '640x480'; $('#cFps').value = c.fps || 15; $('#cFmt').value = c.format || 'auto';
  camUpdate();
  buildCamForms();
}
function renderPorts(ports) {
  const sel = $('#portSel'), cur = sel.value || (cfg.serial && cfg.serial.port) || 'auto';
  sel.innerHTML = '';
  const add = (v, t) => { const o = document.createElement('option'); o.value = v; o.textContent = t; sel.appendChild(o); };
  add('auto', 'Automatisch (erster Port)');
  (ports || []).forEach(p => add(p, p.replace('/dev/serial/by-id/', '')));
  sel.value = [...sel.options].some(o => o.value === cur) ? cur : 'auto';
}

// ---------------------------------------------------------------- Konsole
const MAXLOG = 600;
function logLine(dir, text) {
  const l = $('#log');
  const near = l.scrollHeight - l.scrollTop - l.clientHeight < 40;
  const d = document.createElement('div');
  d.className = dir; d.textContent = (dir === 'tx' ? '> ' : dir === 'err' ? '! ' : dir === 'info' ? '# ' : '') + text;
  l.appendChild(d);
  while (l.childElementCount > MAXLOG) l.removeChild(l.firstChild);
  if (near) l.scrollTop = l.scrollHeight;
}
const hist = []; let hpos = 0;
$('#consoleForm').onsubmit = e => {
  e.preventDefault();
  const i = $('#consoleIn'), v = i.value.trim();
  if (!v) return;
  hist.push(v); hpos = hist.length; send({ cmd: 'send', line: v }); i.value = '';
};
$('#consoleIn').onkeydown = e => {
  if (e.key === 'ArrowUp' && hpos > 0) { $('#consoleIn').value = hist[--hpos]; e.preventDefault(); }
  if (e.key === 'ArrowDown') { hpos = Math.min(hist.length, hpos + 1); $('#consoleIn').value = hist[hpos] || ''; e.preventDefault(); }
};

// ---------------------------------------------------------------- Steuerung
$$('[data-cmd]').forEach(b => b.onclick = () => {
  const c = b.dataset.cmd;
  if (c === 'reset' && !confirm('Controller zurücksetzen? Eine laufende Bewegung wird abgebrochen.')) return;
  send({ cmd: c });
});
$('#zTouch').onclick = () => { const o = Math.max(0, +$('#zPaper').value || 0); if (confirm('Spitze liegt jetzt auf dem Material' + (o ? ' (mit ' + o + ' mm Papier)' : '') + '?\nZ wird auf 0 gesetzt.')) send({ cmd: 'zero_z', offset: o }); };
$$('[data-zero]').forEach(b => b.onclick = () => send({ cmd: 'zero', axes: b.dataset.zero }));
$$('[data-ov]').forEach(b => b.onclick = () => { const [w, a] = b.dataset.ov.split(':'); send({ cmd: 'override', what: w, action: a }); });
const softV = () => { const e = document.querySelector('#ds_softstart'); return e && e.value !== '' ? +e.value : 4; };
$('#spOn').onclick = () => send({ cmd: 'spindle', on: true, s: rpmToS(+$('#spindleS').value), soft: softV() });
$('#spOff').onclick = () => send({ cmd: 'spindle', on: false, soft: softV() });
$('#dSpOn').onclick = () => send({ cmd: 'spindle', on: true, s: rpmToS(+$('#dSpS').value), soft: softV() });
$('#dSpOff').onclick = () => send({ cmd: 'spindle', on: false, soft: softV() });
function safeZ() { return +((cfg.cam_defaults || {}).safe_z || 5); }
$('#gotoSafe').onclick = () => send({ cmd: 'goto', z: safeZ() });
$('#gotoZero').onclick = $('#dGotoZero').onclick = () => { send({ cmd: 'goto', z: safeZ() }); send({ cmd: 'goto', x: 0, y: 0 }); };
$('#dGotoSafe').onclick = () => send({ cmd: 'goto', z: safeZ() });
$('#probeBtn').onclick = () => {
  if (!confirm('Sonde angeschlossen und Fräser über der Platte? Die Maschine fährt nach unten bis zum Kontakt.')) return;
  send({ cmd: 'probe', plate: +$('#prPlate').value, depth: +$('#prDepth').value, feed: +$('#prFeed').value, lift: +$('#prLift').value });
};
$$('#stepRow button').forEach(b => b.onclick = () => {
  jogStep = b.dataset.step === 'cont' ? 'cont' : +b.dataset.step;
  $$('#stepRow button').forEach(x => x.classList.toggle('on', x === b));
  $('#stepCustom').value = '';
});
$('#stepCustom').oninput = () => {
  const v = parseFloat($('#stepCustom').value);
  if (v > 0 && v <= 200) { jogStep = v; $$('#stepRow button').forEach(x => x.classList.remove('on')); }
};
function speedLabels() {
  const f = (id, lbl) => { const v = +$(id).value; $(lbl).textContent = (v / 60).toFixed(1) + ' mm/s (' + v + ' mm/min)'; store(id, v); };
  f('#jogXY', '#xyLbl'); f('#jogZ', '#zLbl');
}
['#jogXY', '#jogZ'].forEach(id => { const s = load(id, null); if (s) $(id).value = s; $(id).oninput = speedLabels; });
speedLabels();
// Schnellwahl: Spindeldrehzahl (Prozent der max. Drehzahl) und Verfahrgeschwindigkeit
function rpmMax() { return +((cfg.machine || {}).rpm_max) || 8000; }
function rpmToS(r) { return Math.round(Math.min(Math.max(r, 0), rpmMax()) * smaxV() / rpmMax()); }
function smaxV() { return +((cfg.machine || {}).spindle_max) || 1000; }
let spBase = 0;   // Bezugsdrehzahl: die zuletzt von Hand eingegebene Zahl; die Tasten nehmen davon 25/50/75/100 %
const spBaseV = () => spBase || +$('#spindleS').value || rpmMax();
$$('.presets[data-sp]').forEach(row => {
  const inp = $('#' + row.dataset.sp);
  inp.addEventListener('input', ev => {
    if (!ev.isTrusted) return;
    const v = +inp.value; if (v > 0) spBase = v;
    $$('.presets[data-sp]').forEach(r => { const o = $('#' + r.dataset.sp); if (o !== inp) o.value = inp.value; });
    $$('.presets button').forEach(b => b.lab && b.lab());
  });
  [['25 %', .25], ['50 %', .5], ['75 %', .75], ['100 %', 1]].forEach(([t, f]) => {
    const b = document.createElement('button'); b.className = 'small';
    b.lab = () => { b.textContent = t + ' · ' + Math.round(spBaseV() * f); }; b.lab();
    b.onclick = () => { const v = Math.round(spBaseV() * f); $$('.presets[data-sp]').forEach(r => { $('#' + r.dataset.sp).value = v; }); };
    row.appendChild(b);
  });
});
[['#jogXY', 1500], ['#jogZ', 500]].forEach(([id]) => {
  const r = $(id).closest('.slrow'), row = document.createElement('div'); row.className = 'row presets';
  [['Langsam', .05], ['Mittel', .25], ['Schnell', .6], ['Max', 1]].forEach(([t, f]) => {
    const b = document.createElement('button'); b.textContent = (window.CNC_I18N ? window.CNC_I18N.t(t) : t); b.className = 'small'; b.dataset.i18n = t;
    b.onclick = () => { const e = $(id), st = +e.step || 1, v = Math.round((+e.max) * f / st) * st; e.value = Math.max(+e.min, v); speedLabels(); };
    row.appendChild(b);
  });
  r.after(row);
});
function jogMove(dirs) {   // dirs: ['X+','Y-',...]
  const axes = {}; let hasZ = false;
  dirs.forEach(d => {
    const ax = d[0], sign = d[1] === '+' ? 1 : -1;
    const st = jogStep === 'cont' ? (ax === 'Z' ? 20 : 50) : jogStep;
    axes[ax] = sign * st; if (ax === 'Z') hasZ = true;
  });
  send({ cmd: 'jog', axes, feed: +(hasZ ? $('#jogZ').value : $('#jogXY').value) || 500 });
}
$$('[data-jog]').forEach(b => {
  const dirs = b.dataset.jog.split(' ');
  let held = false;
  const stop = () => { b.classList.remove('act'); if (held) { held = false; send({ cmd: 'jogcancel' }); } };
  b.addEventListener('pointerdown', ev => {
    ev.preventDefault();
    b.classList.add('act');
    jogMove(dirs);
    if (jogStep === 'cont') { held = true; try { b.setPointerCapture(ev.pointerId); } catch (e) {} }
  });
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(n => b.addEventListener(n, stop));
  b.addEventListener('contextmenu', ev => ev.preventDefault());
});
let keyHeld = null;
document.addEventListener('keydown', e => {
  if (!$('#tab-control').classList.contains('active')) return;
  if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return;
  const map = { ArrowRight: 'X+', ArrowLeft: 'X-', ArrowUp: 'Y+', ArrowDown: 'Y-', PageUp: 'Z+', PageDown: 'Z-' };
  const d = map[e.key];
  if (!d || e.repeat) return;
  e.preventDefault();
  jogMove([d]);
  if (jogStep === 'cont') keyHeld = d;
});
document.addEventListener('keyup', e => { if (keyHeld) { keyHeld = null; send({ cmd: 'jogcancel' }); } });

// ---------------------------------------------------------------- Auftrag
$('#jobStart').onclick = () => {
  if (confirm('Auftrag »' + (job ? job.name : '') + '« starten?\n\nNullpunkt gesetzt, Werkstück gespannt, Spindel-Drehzahl bereit?')) send({ cmd: 'job_start' });
};
$('#jobPause').onclick = () => send({ cmd: 'job_pause' });
$('#jobResume').onclick = () => send({ cmd: 'job_resume' });
$('#jobStop').onclick = () => { if (confirm('Auftrag wirklich stoppen?')) send({ cmd: 'job_stop' }); };
$('#jobFrame').onclick = () => {
  if (confirm('Rahmen des Auftrags in X/Y abfahren?\nFräser vorher auf sichere Höhe anheben und Spindel ausschalten!')) send({ cmd: 'frame' });
};
async function refreshFiles() {
  try {
    const { files } = await api('GET', 'files');
    const ul = $('#fileList'); ul.innerHTML = '';
    if (!files.length) { ul.innerHTML = '<li class="muted">Noch keine Dateien</li>'; return; }
    files.forEach(f => {
      const li = document.createElement('li');
      const nm = document.createElement('span'); nm.className = 'nm'; nm.textContent = f.name; nm.title = f.name;
      const sz = document.createElement('span'); sz.className = 'sz'; sz.textContent = (f.size / 1024).toFixed(f.size > 10240 ? 0 : 1) + ' kB';
      const bl = document.createElement('button'); bl.textContent = 'Laden';
      bl.onclick = () => loadJob(f.name);
      const dl = document.createElement('a'); dl.href = '/api/files/' + encodeURIComponent(f.name); dl.textContent = '↓'; dl.title = 'Herunterladen';
      const bd = document.createElement('button'); bd.textContent = '✕'; bd.title = 'Löschen';
      bd.onclick = async () => { if (confirm(f.name + ' löschen?')) { await api('DELETE', 'files/' + encodeURIComponent(f.name)); refreshFiles(); } };
      li.append(nm, sz, bl, dl, bd); ul.appendChild(li);
    });
  } catch (e) { toast(e.message, true); }
}
async function loadJob(name) {
  try {
    jobInfo = await api('POST', 'job/load', { name });
    (jobInfo.warnings || []).forEach(w => toast(w, true));
    showTab('job');
  } catch (e) { toast(e.message, true); }
}
$('#fileUp').onchange = async e => {
  for (const f of e.target.files) {
    try { await api('POST', 'files/' + encodeURIComponent(f.name), await f.text(), true); toast(f.name + ' hochgeladen'); }
    catch (err) { toast(f.name + ': ' + err.message, true); }
  }
  e.target.value = ''; refreshFiles();
};

// ---------------------------------------------------------------- Einstellungen
const DESC = { 0: 'Schrittimpuls µs', 1: 'Leerlaufverzögerung ms', 2: 'Schritt-Invert (Maske)', 3: 'Richtung-Invert (Maske)', 4: 'Enable-Invert',
  5: 'Limit-Pins invertieren', 6: 'Sonde invertieren', 10: 'Statusbericht (Maske)', 11: 'Junction-Abweichung mm', 12: 'Bogentoleranz mm',
  13: 'Anzeige in Zoll', 20: 'Soft-Limits', 21: 'Hard-Limits', 22: 'Referenzfahrt aktiv', 23: 'Referenzrichtung (Maske)', 24: 'Referenz fein mm/min',
  25: 'Referenz suchen mm/min', 26: 'Referenz Entprellen ms', 27: 'Referenz Abstand mm', 30: 'Spindel max S', 31: 'Spindel min S', 32: 'Laser-Modus',
  100: 'X Schritte/mm', 101: 'Y Schritte/mm', 102: 'Z Schritte/mm', 110: 'X max. mm/min', 111: 'Y max. mm/min', 112: 'Z max. mm/min',
  120: 'X Beschleunigung mm/s²', 121: 'Y Beschleunigung mm/s²', 122: 'Z Beschleunigung mm/s²', 130: 'X Verfahrweg mm', 131: 'Y Verfahrweg mm', 132: 'Z Verfahrweg mm' };
function renderSettings() {
  const t = $('#settingsTable'); t.innerHTML = '';
  const ids = Object.keys(settings).map(Number).sort((a, b) => a - b);
  if (!ids.length) { t.innerHTML = '<tr><td class="muted">Noch keine Daten. Zuerst verbinden, dann »Neu laden«.</td></tr>'; return; }
  ids.forEach(id => {
    const tr = document.createElement('tr');
    const a = document.createElement('td'); a.textContent = '$' + id;
    const d = document.createElement('td'); d.className = 'desc'; d.textContent = DESC[id] || '';
    const v = document.createElement('td'); const i = document.createElement('input'); i.value = settings[id]; i.inputMode = 'decimal';
    i.onchange = () => {
      if (!/^-?\d+(\.\d+)?$/.test(i.value.trim())) { toast('Ungültiger Wert', true); i.value = settings[id]; return; }
      if (!confirm('$' + id + ' (' + (DESC[id] || '') + ') von ' + settings[id] + ' auf ' + i.value.trim() + ' ändern?')) { i.value = settings[id]; return; }
      send({ cmd: 'setting', id, value: i.value.trim() });
    };
    v.appendChild(i); tr.append(a, d, v); t.appendChild(tr);
  });
}
$('#settingsReload').onclick = () => send({ cmd: 'send', line: '$$' });
$('#connectBtn').onclick = () => send({ cmd: 'connect', port: $('#portSel').value, baud: +$('#baudSel').value, protocol: $('#protoSel').value });
$('#disconnectBtn').onclick = () => send({ cmd: 'disconnect' });
$('#portsRefresh').onclick = async () => { const r = await api('GET', 'ports'); renderPorts(r.ports); toast(r.ports.length + ' Port(s) gefunden'); };
$('#saveProfile').onclick = async () => {
  try {
    await api('POST', 'config', { machine: { name: $('#mName').value, x: +$('#mX').value, y: +$('#mY').value, z: +$('#mZ').value, rapid: +$('#mRapid').value, origin: $('#mOrigin').value, spindle_max: +$('#mSmax').value || 1000, rpm_max: +$('#mRpm').value || 10000 }, preflight: $('#mPre').checked,
      serial: { port: $('#portSel').value, baud: +$('#baudSel').value, protocol: $('#protoSel').value } });
    toast('Gespeichert');
  } catch (e) { toast(e.message, true); }
};

// ---------------------------------------------------------------- CAM
const MODE = { id: 'mode', label: 'Art', type: 'select', opts: [['contour', 'Kontur (Gravur)'], ['fill', 'Fläche füllen']], def: 'contour' };
const KIND_FIELDS = {
  text: () => [
    { id: 'text', label: 'Text (mehrere Zeilen möglich)', type: 'textarea', full: 1, def: 'Hallo' },
    { id: 'font', label: 'Schriftart', type: 'select', opts: fonts.map(f => [f, f]), def: 'DejaVuSans' },
    { id: 'height', label: 'Höhe der Grossbuchstaben mm', def: 10 },
    { id: 'align', label: 'Ausrichtung', type: 'select', opts: [['left', 'Links'], ['center', 'Mitte'], ['right', 'Rechts']], def: 'left' },
    { id: 'letter_spacing', label: 'Zusätzl. Zeichenabstand mm', def: 0 }, MODE],
  svg: () => [
    { id: 'file', label: 'Vektor-Datei (SVG, DXF, PDF)', type: 'file', accept: '.svg,.dxf,.pdf,image/svg+xml,application/pdf', full: 1 },
    { id: 'width', label: 'Breite mm (0 = Originalgrösse)', def: 0 }, MODE],
  image: () => [
    { id: 'file', label: 'Bild (PNG, JPG, BMP …)', type: 'file', accept: 'image/*', full: 1 },
    { id: 'width', label: 'Breite mm', def: 60 },
    { id: 'levels', label: 'Umsetzung', type: 'select', opts: [['gray', 'Graustufen'], ['binary', 'Schwarz-Weiss'], ['dither', 'Gerastert (Laser)']], def: 'gray' },
    { id: 'threshold', label: 'Schwelle % dunkel', def: 50, when: v => v.levels === 'binary' },
    { id: 'gamma', label: 'Gamma (höher = heller)', def: 1, when: v => v.levels === 'gray' },
    { id: 'line_spacing', label: 'Zeilenabstand mm', def: 0.25 },
    { id: 'res_x', label: 'Auflösung in X mm', def: 0.1 },
    { id: 'invert', label: 'Invertieren', type: 'check', def: false },
    { id: 'autocontrast', label: 'Kontrast automatisch', type: 'check', def: true }],
  facing: () => [
    { id: 'width', label: 'Fläche Breite X mm', def: 100 },
    { id: 'height', label: 'Fläche Tiefe Y mm', def: 60 }],
};
const COMMON = () => [
  { id: 'tool', label: 'Werkzeug', type: 'select', opts: [['mill', 'Fräser / Stichel'], ['laser', 'Laser ($32=1)']], def: 'mill' },
  { id: 'depth', label: 'Tiefe mm', def: 0.3, when: v => v.tool === 'mill' },
  { id: 'pass_depth', label: 'Tiefe je Durchgang mm', def: 0.15, when: v => v.tool === 'mill' && camKind !== 'image' },
  { id: 'tool_dia', label: 'Fräser-Ø / Strichbreite mm', def: 0.4, when: v => v.tool === 'mill' && camKind !== 'image' },
  { id: 'stepover', label: 'Überlappung (Bahnabstand %)', def: 40, when: v => v.tool === 'mill' && camKind !== 'image' && (camKind === 'facing' || v.mode === 'fill') },
  { id: 'feed', label: 'Vorschub mm/min', def: 300 },
  { id: 'plunge', label: 'Eintauchen mm/min', def: 100, when: v => v.tool === 'mill' },
  { id: 'spindle', label: 'Spindel S', def: 1000, when: v => v.tool === 'mill' },
  { id: 'safe_z', label: 'Sichere Höhe Z mm', def: 3, when: v => v.tool === 'mill' },
  { id: 'clear_z', label: 'Freiheit über Material mm', def: 0.5, when: v => v.tool === 'mill' },
  { id: 'power', label: 'Laser-Leistung S (max)', def: 500, when: v => v.tool === 'laser' },
  { id: 'power_min', label: 'Laser-Leistung S (min)', def: 0, when: v => v.tool === 'laser' && camKind === 'image' },
  { id: 'passes', label: 'Durchgänge', def: 1, when: v => v.tool === 'laser' && camKind !== 'image' },
  { id: 'line_spacing', label: 'Linienabstand Laser mm', def: 0.1, key: 'line_spacing_laser', when: v => v.tool === 'laser' && camKind !== 'image' && v.mode === 'fill' },
  { id: 'tabs', label: 'Haltestege (Anzahl, 0 = keine)', def: 0, when: v => v.tool === 'mill' && camKind === 'svg' },
  { id: 'tab_width', label: 'Steg-Breite mm', def: 3, when: v => v.tool === 'mill' && camKind === 'svg' && +v.tabs > 0 },
  { id: 'tab_height', label: 'Steg-Höhe mm', def: 1, when: v => v.tool === 'mill' && camKind === 'svg' && +v.tabs > 0 },
  { id: 'ramp', label: 'Rampe mm (0 = senkrecht eintauchen)', def: 0, when: v => v.tool === 'mill' && camKind !== 'image' && camKind !== 'facing' },
  { id: 'x0', label: 'Versatz X mm', def: 0 },
  { id: 'y0', label: 'Versatz Y mm', def: 0 },
];
let camVals = load('cnc-cam', {});
function buildField(f, host) {
  const w = document.createElement('label');
  w.dataset.fid = f.id;
  if (f.full) w.className = 'full';
  const key = f.key || f.id;
  const cd = (cfg.cam_defaults || {});
  let val = camVals[key] !== undefined ? camVals[key] : (cd[f.id] !== undefined && !f.type ? cd[f.id] : f.def);
  let el;
  if (f.type === 'textarea') { el = document.createElement('textarea'); el.value = val; }
  else if (f.type === 'select') {
    el = document.createElement('select');
    (f.opts || []).forEach(([v, t]) => { const o = document.createElement('option'); o.value = v; o.textContent = t; el.appendChild(o); });
    el.value = val;
    if (el.value !== String(val) && el.options.length) el.selectedIndex = 0;
  } else if (f.type === 'check') {
    w.className = 'chk'; el = document.createElement('input'); el.type = 'checkbox'; el.checked = !!val;
    w.appendChild(el); w.appendChild(document.createTextNode(' ' + f.label));
    el.dataset.key = key; el.dataset.check = '1'; host.appendChild(w); el.onchange = camChanged; w.f = f; return w;
  } else if (f.type === 'file') {
    el = document.createElement('input'); el.type = 'file'; el.accept = f.accept || '';
  } else { el = document.createElement('input'); el.type = 'number'; el.step = 'any'; el.value = val; el.inputMode = 'decimal'; }
  el.dataset.key = key;
  w.appendChild(document.createTextNode(f.label)); w.appendChild(el);
  el.onchange = camChanged; if (f.type !== 'file') el.oninput = camChanged;
  w.f = f; host.appendChild(w); return w;
}
function readVals() {
  const v = {};
  $$('#camFormKind [data-key], #camFormCommon [data-key]').forEach(el => {
    if (el.type === 'file') return;
    v[el.dataset.key] = el.dataset.check ? el.checked : (el.type === 'number' ? (el.value === '' ? '' : +el.value) : el.value);
  });
  return v;
}
function camChanged() {
  const v = readVals();
  Object.assign(camVals, v); store('cnc-cam', camVals);
  applyWhen(v);
}
function applyWhen(v) {
  $$('#camFormKind label, #camFormCommon label').forEach(l => { if (l.f && l.f.when) l.classList.toggle('hidden', !l.f.when(v)); });
}
function buildCamForms() {
  const k = $('#camFormKind'), c = $('#camFormCommon');
  k.innerHTML = ''; c.innerHTML = '';
  KIND_FIELDS[camKind]().forEach(f => buildField(f, k));
  COMMON().forEach(f => {
    // Bild: line_spacing kommt aus dem Bildformular; Laser-Linienabstand nur bei Vektoren
    buildField(f, c);
  });
  applyWhen(readVals());
  const hasDepthInfo = camKind !== 'image';
  void hasDepthInfo;
}
$$('#camKind button').forEach(b => b.onclick = () => {
  camKind = b.dataset.kind; $$('#camKind button').forEach(x => x.classList.toggle('on', x === b)); buildCamForms();
});
$('#vCalc').onclick = () => {
  const v = readVals(), a = +$('#vAngle').value, tip = +$('#vTip').value;
  const d = (+v.depth || 0.3), w = tip + 2 * d * Math.tan(a * Math.PI / 360);
  const el = $('#camFormCommon [data-key=tool_dia]'); if (el) { el.value = w.toFixed(2); camChanged(); }
  toast('Strichbreite bei ' + d + ' mm Tiefe: ' + w.toFixed(2) + ' mm');
};
function readFileB64(file) {
  return new Promise((res, rej) => {
    const r = new FileReader(); r.onload = () => res(r.result.split(',')[1]); r.onerror = () => rej(new Error('Datei nicht lesbar')); r.readAsDataURL(file);
  });
}
$('#camGo').onclick = async () => {
  const btn = $('#camGo');
  try {
    const v = readVals();
    // Bild: eigener Zeilenabstand; Laser-Vektor: Linienabstand
    const body = Object.assign({ kind: camKind }, v);
    if (camKind !== 'image' && v.tool === 'laser') body.line_spacing = v.line_spacing_laser || v.line_spacing || 0.1;
    const fileEl = $('#camFormKind input[type=file]');
    if (fileEl) {
      if (!fileEl.files.length) { toast('Bitte zuerst eine Datei wählen', true); return; }
      if (fileEl.files[0].size > 15e6) { toast('Datei zu gross (max. 15 MB)', true); return; }
      body.file_b64 = await readFileB64(fileEl.files[0]);
    }
    btn.disabled = true; btn.textContent = 'Rechne …';
    $('#camInfo').textContent = '';
    const r = await api('POST', 'cam', body);
    lastGcode = r.gcode;
    const i = r.info, bb = i.bbox;
    $('#camInfo').textContent = i.lines + ' Zeilen, ' + (bb[3] - bb[0]).toFixed(1) + ' × ' + (bb[4] - bb[1]).toFixed(1) + ' mm, Tiefe ' +
      (-bb[2]).toFixed(2) + ' mm, Dauer ≈ ' + fmtTime(i.time) + ', Schnittlänge ' + (i.length / 1000).toFixed(2) + ' m';
    const w = $('#camWarn'); w.textContent = (r.warnings || []).join(' '); w.classList.toggle('hidden', !(r.warnings || []).length);
    camPrev.set(i.segs, bb);
    $('#camLoad').disabled = false; $('#camSave').disabled = false;
  } catch (e) { toast(e.message, true); $('#camInfo').textContent = e.message; }
  finally { btn.disabled = false; btn.textContent = 'Berechnen'; }
};
async function saveCam() {
  let name = ($('#camName').value || 'gravur.nc').trim();
  const r = await api('POST', 'files/' + encodeURIComponent(name), lastGcode, true);
  return r.name;
}
$('#camSave').onclick = async () => { try { const n = await saveCam(); toast(n + ' gespeichert'); refreshFiles(); } catch (e) { toast(e.message, true); } };
$('#camLoad').onclick = async () => { try { const n = await saveCam(); await loadJob(n); } catch (e) { toast(e.message, true); } };

// ---------------------------------------------------------------- HTTPS
function htMsg(t, err) { const m = $('#htMsg'); m.textContent = t; m.classList.toggle('err', !!err); m.classList.toggle('hidden', !t); }
async function loadHttps() {
  if (!me || me.role !== 'admin') return;
  try {
    const r = await api('GET', 'https/info');
    $('#htOn').checked = r.enabled; $('#htDomain').value = r.domain || ''; $('#htPort').value = r.port; $('#htRedir').checked = r.redirect;
    let t = r.active ? 'HTTPS ist aktiv auf Port ' + r.port + '.' : (r.enabled ? 'HTTPS ist eingeschaltet, startete aber nicht (Zertifikat prüfen).' : 'HTTPS ist aus.');
    t += r.cert_found ? ' Zertifikat gefunden' + (r.expires ? ', gültig bis ' + r.expires : '') + '.' : ' Noch kein Zertifikat vorhanden.';
    if (location.protocol === 'https:') t += ' Diese Seite ist verschlüsselt.';
    $('#httpsState').textContent = t;
  } catch (e) { /* ignorieren */ }
}
$('#htSave').onclick = async () => {
  if (!confirm('HTTPS-Einstellungen speichern? Die Station startet neu.')) return;
  try {
    await api('POST', 'https/save', { enabled: $('#htOn').checked, domain: $('#htDomain').value.trim(), port: +$('#htPort').value, redirect: $('#htRedir').checked });
    htMsg('Gespeichert. Die Station startet neu …'); waitRestart();
  } catch (e) { htMsg(e.message, true); }
};

// ---------------------------------------------------------------- Start
jobPrev = new Preview($('#jobCanvas'), { tool: true, empty: 'Noch kein Auftrag geladen' });
camPrev = new Preview($('#camCanvas'), { tool: false, empty: 'Hier erscheint die Vorschau nach »Berechnen«' });
function loadFonts() { api('GET', 'fonts').then(r => { fonts = r.fonts; buildCamForms(); if (window.CNC && CNC.onFonts) CNC.onFonts(); }).catch(() => {}); }
buildCamForms();
window.CNC = { api, toast, showTab, loadJob, refreshFiles, fmtTime, store, load, send, getCfg: () => cfg, getFonts: () => fonts, getMe: () => me, getJob: () => job, getStatus: () => status, getConn: () => conn, applyToCam: v => { Object.assign(camVals, v); store('cnc-cam', camVals); buildCamForms(); } };
boot();
})();
