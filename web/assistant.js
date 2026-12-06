// Hilfe-Assistent: Chat-Fenster mit Wissensbasis (offline) und optionaler KI
(function () {
'use strict';
const C = window.CNC, $ = s => document.querySelector(s);
const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const TABN = { control: 'Steuerung', job: 'Auftrag', draw: 'Fräsen & CAM', cam: 'Fräsen & CAM', console: 'Konsole', shop: 'Werkstatt', settings: 'Einstellungen', manual: 'Handbuch' };
let topicsAll = [], hist = [], aiOn = false, lastQ = '', inited = false;
function md(t) {
  const lines = esc(t).split('\n'); let out = '', ul = false;
  const inl = s => s.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`([^`]+)`/g, '<code>$1</code>');
  lines.forEach(l => {
    if (/^\s*(-|\d+\.)\s+/.test(l)) { if (!ul) { out += '<ul>'; ul = true; } out += '<li>' + inl(l.replace(/^\s*(-|\d+\.)\s+/, '')) + '</li>'; }
    else { if (ul) { out += '</ul>'; ul = false; } if (l.trim()) out += '<p>' + inl(l) + '</p>'; }
  });
  return out + (ul ? '</ul>' : '');
}
function add(cls, html, tab, anchor) {
  const box = $('#asMsgs'), d = document.createElement('div'); d.className = 'asm ' + cls; d.innerHTML = html;
  if (tab && TABN[tab]) { const b = document.createElement('button'); b.className = 'asopen'; b.textContent = 'Reiter «' + TABN[tab] + '» öffnen'; b.onclick = () => { C.showTab(tab); if (anchor) setTimeout(() => { const t = document.querySelector('#manualBox [id="' + anchor + '"]'); if (t) t.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 400); }; if (anchor) b.textContent = 'Im Handbuch öffnen'; d.appendChild(b); }
  box.appendChild(d); box.scrollTop = box.scrollHeight; return d;
}
// Maskottchen: Pupillen folgen dem Zeiger, Mund bewegt sich beim Antworten
let talkT = 0;
function talk(ms) { const m = document.querySelectorAll('.mascot'); m.forEach(e => e.classList.add('talk')); clearTimeout(talkT); if (ms) talkT = setTimeout(() => m.forEach(e => e.classList.remove('talk')), ms); }
document.addEventListener('pointermove', ev => {
  document.querySelectorAll('.mascot').forEach(svg => {
    const r = svg.getBoundingClientRect(); if (!r.width) return;
    const dx = ev.clientX - (r.left + r.width / 2), dy = ev.clientY - (r.top + r.height * 0.4), d = Math.hypot(dx, dy) || 1, k = Math.min(1, d / 120) * 2.3;
    svg.querySelectorAll('.pup').forEach(p => p.setAttribute('transform', 'translate(' + (dx / d * k).toFixed(2) + ' ' + (dy / d * k).toFixed(2) + ')'));
  });
});
async function ask(q, ai) {
  q = (q || '').trim(); if (!q) return;
  lastQ = q; add('u', esc(q)); hist.push({ role: 'user', text: q });
  const wait = add('b', '<p class="muted">Ich suche …</p>'); talk(0);
  try {
    const r = await C.api('POST', 'assistant', { q, ai: !!ai, history: hist.slice(0, -1), lang: (window.CNC_I18N && window.CNC_I18N.lang) || 'de' });
    wait.remove(); talk(Math.min(6000, 1200 + (r.ai ? r.ai.length : (r.answers[0] ? r.answers[0].text.length : 0)) * 15)); aiOn = r.ai_available; $('#asAi').classList.toggle('hidden', !aiOn);
    r.answers.forEach(a => add('b', '<h4>' + esc(a.t) + '</h4>' + md(a.text), a.tab, a.anchor));
    if (r.ai) { add('b ai', '<div class="aitag">KI-Antwort</div>' + md(r.ai)); hist.push({ role: 'assistant', text: r.ai }); }
    else if (r.answers.length) hist.push({ role: 'assistant', text: r.answers[0].text });
    if (r.note) add('b', '<p class="muted">' + esc(r.note) + '</p>');
    if (!r.answers.length && !r.ai) add('b', '<p>Dazu habe ich nichts Passendes. Versuch es mit anderen Worten oder wähle ein Thema unten.' + (aiOn ? '' : ' (Für freie Fragen kann im Reiter Einstellungen ein KI-Schlüssel eingetragen werden.)') + '</p>');
  } catch (e) { wait.remove(); talk(1200); add('b', '<p>' + esc(e.message) + '</p>'); }
}
async function chips() {
  try {
    const r = await C.api('GET', 'assistant/topics'); topicsAll = r.topics || []; aiOn = r.ai; $('#asAi').classList.toggle('hidden', !aiOn);
    const box = $('#asChips'); box.innerHTML = '';
    ['alu-gravieren', 'z-null', 'fraeser-bricht', 'vorschub-drehzahl', 'masse', 'alarm', 'sicherheit', 'platine', 'holz', 'spannen'].forEach(id => {
      const t = r.topics.find(x => x.id === id); if (!t) return;
      const b = document.createElement('button'); b.textContent = t.t.replace(/ \(.*\)/, ''); b.onclick = () => ask(t.t); box.appendChild(b);
    });
  } catch (e) {}
}
async function diag() {
  try {
    const r = await C.api('GET', 'assistant/diagnose');
    add('u', 'Lage prüfen');
    r.tips.forEach(t => { const d = add('b', '<p>' + esc(t.text) + '</p>'); if (t.kb) { const b = document.createElement('button'); b.className = 'asopen'; b.textContent = 'Mehr: ' + t.kb.t; b.onclick = () => ask(t.kb.t); d.appendChild(b); } });
  } catch (e) { add('b', '<p>' + esc(e.message) + '</p>'); }
}
function open() {
  $('#asPanel').classList.remove('hidden'); $('#asBtn').classList.add('hidden');
  if (!inited) { inited = true; talk(2500); add('b', '<p>Hallo! Ich bin dein Werkstatt-Helfer. Tippe deine Frage, schon nach dem ersten Buchstaben bekommst du Vorschläge.</p>'); chips(); }
  setTimeout(() => $('#asInput').focus(), 50);
}
// Vorschläge beim Tippen: ab dem ersten Buchstaben, Treffer in Titel und Stichwörtern
const fold = t => String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss');
let sugEl = null, sugI = -1;
function sugHide() { if (sugEl) sugEl.classList.add('hidden'); sugI = -1; }
function sugShow() {
  const inp = $('#asInput'); const q = fold(inp.value.trim());
  if (!sugEl) { sugEl = document.createElement('div'); sugEl.id = 'asSug'; sugEl.className = 'assug hidden'; inp.parentNode.parentNode.insertBefore(sugEl, inp.parentNode); }
  if (!q) return sugHide();
  const sc = topicsAll.map(t => {
    const ti = fold(t.t), words = ti.split(/[^a-z0-9$]+/); let s = 0;
    if (ti.startsWith(q)) s = 9; else if (words.some(w => w.startsWith(q))) s = 7; else if (ti.includes(q)) s = 4;
    else if ((t.k || []).some(k => fold(k).startsWith(q))) s = 5; else if ((t.k || []).some(k => fold(k).includes(q))) s = 2;
    return [s, t];
  }).filter(x => x[0]).sort((a, b) => b[0] - a[0]).slice(0, 5);
  sugEl.innerHTML = ''; sugI = -1;
  if (!sc.length) return sugHide();
  sc.forEach(([, t]) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t.t; b.onmousedown = ev => ev.preventDefault(); b.onclick = () => { inp.value = ''; sugHide(); ask(t.t); }; sugEl.appendChild(b); });
  sugEl.classList.remove('hidden');
}
document.addEventListener('input', ev => { if (ev.target && ev.target.id === 'asInput') sugShow(); });
document.addEventListener('keydown', ev => {
  if (!ev.target || ev.target.id !== 'asInput' || !sugEl || sugEl.classList.contains('hidden')) return;
  const bs = [...sugEl.querySelectorAll('button')];
  if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') { ev.preventDefault(); sugI = (sugI + (ev.key === 'ArrowDown' ? 1 : -1) + bs.length) % bs.length; bs.forEach((b, i) => b.classList.toggle('on', i === sugI)); }
  else if (ev.key === 'Enter' && sugI >= 0) { ev.preventDefault(); ev.stopImmediatePropagation(); bs[sugI].click(); }
  else if (ev.key === 'Escape') sugHide();
}, true);
document.addEventListener('click', ev => { if (!ev.target.closest || !ev.target.closest('.asin,#asSug')) sugHide(); });
function close() { $('#asPanel').classList.add('hidden'); $('#asBtn').classList.remove('hidden'); }
// Hilfe-Knopf: frei verschiebbar (Position wird gemerkt), damit er keinen Text verdeckt
(function () {
  const b = $('#asBtn'); let st = null, moved = false;
  try { const p = JSON.parse(localStorage.getItem('cnc-as-pos') || 'null'); if (p) { b.style.left = p.l + 'px'; b.style.top = p.t + 'px'; b.style.bottom = 'auto'; } } catch (e) {}
  b.addEventListener('pointerdown', ev => { const r = b.getBoundingClientRect(); st = { x: ev.clientX, y: ev.clientY, l: r.left, t: r.top }; moved = false; try { b.setPointerCapture(ev.pointerId); } catch (e) {} });
  b.addEventListener('pointermove', ev => {
    if (!st) return; const dx = ev.clientX - st.x, dy = ev.clientY - st.y;
    if (!moved && Math.hypot(dx, dy) < 6) return; moved = true;
    const l = Math.max(0, Math.min(innerWidth - b.offsetWidth, st.l + dx)), t = Math.max(0, Math.min(innerHeight - b.offsetHeight, st.t + dy));
    b.style.left = l + 'px'; b.style.top = t + 'px'; b.style.bottom = 'auto';
  });
  const end = () => { if (st && moved) { try { localStorage.setItem('cnc-as-pos', JSON.stringify({ l: parseFloat(b.style.left), t: parseFloat(b.style.top) })); } catch (e) {} } st = null; };
  b.addEventListener('pointerup', end); b.addEventListener('pointercancel', end);
  b.addEventListener('click', ev => { if (moved) { ev.stopImmediatePropagation(); ev.preventDefault(); moved = false; } }, true);
  addEventListener('resize', () => { const r = b.getBoundingClientRect(); if (r.right > innerWidth) b.style.left = Math.max(0, innerWidth - b.offsetWidth) + 'px'; if (r.bottom > innerHeight) b.style.top = Math.max(0, innerHeight - b.offsetHeight) + 'px'; });
})();
$('#asBtn').onclick = open; $('#asClose').onclick = close;
$('#asSend').onclick = () => { const i = $('#asInput'); const q = i.value; i.value = ''; ask(q); };
$('#asInput').addEventListener('keydown', e => { if (e.key === 'Enter') $('#asSend').click(); });
$('#asDiag').onclick = diag; $('#asAi').onclick = () => { if (lastQ) ask(lastQ, true); else C.toast('Erst eine Frage stellen'); };
$('#aiSave').onclick = async () => {
  try { await C.api('POST', 'config', { assistant: { ai_key: $('#aiKey').value, ai_model: $('#aiModel').value } }); C.toast('Gespeichert'); $('#aiKey').value = $('#aiKey').value ? '********' : ''; chips(); }
  catch (e) { C.toast(e.message, true); }
};
const prev = C.onMsg;
C.onMsg = m => {
  if (prev) prev(m);
  if (m.type === 'hello') {
    if ($('#asPanel').classList.contains('hidden')) $('#asBtn').classList.remove('hidden');
    const a = m.assistant || {}; $('#aiKey').value = a.ai ? '********' : ''; $('#aiModel').value = a.ai_model || '';
  }
};
})();
