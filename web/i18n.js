// Sprachumschaltung (DE/EN/FR/IT/ES). Deutsche Texte im HTML/JS sind die Schlüssel;
// die Übersetzungen liegen in lang/<xx>.js ({exact, frag}). Nicht Übersetztes bleibt deutsch.
(function () {
  const LANGS = { de: 'Deutsch', en: 'English', fr: 'Français', it: 'Italiano', es: 'Español' };
  let cur = 'de';
  try { cur = localStorage.getItem('cnc_lang') || ''; } catch (e) {}
  if (!LANGS[cur]) { const n = (navigator.language || 'de').slice(0, 2).toLowerCase(); cur = LANGS[n] ? n : 'de'; }
  let dict = null, fragKeys = [];
  const store = new WeakMap(), astore = new WeakMap();
  const SKIP = { SCRIPT: 1, STYLE: 1, TEXTAREA: 1, CANVAS: 1 };
  const ATTRS = ['title', 'placeholder', 'aria-label'];
  let obs = null;

  function tr(s) {
    if (!dict || typeof s !== 'string') return s;
    const m = s.match(/^(\s*)([\s\S]*?)(\s*)$/); const core = m[2];
    if (!core) return s;
    let t = dict.exact[core.replace(/\s+/g, ' ')];
    if (t == null) {
      if (core.length < 8) return s;
      t = core; let ch = false;
      for (const k of fragKeys) if (t.indexOf(k) >= 0) { t = t.split(k).join(dict.frag[k]); ch = true; }
      if (!ch) return s;
    }
    return m[1] + t + m[3];
  }
  function inManual(n) { const e = n.nodeType === 1 ? n : n.parentElement; return !!(e && e.closest && e.closest('[data-notr]')); }
  function doText(n) {
    const v = n.nodeValue; let r = store.get(n);
    if (!r || v !== r.out) { if (cur === 'de') return; r = { src: v, out: v }; }
    const o = cur === 'de' ? r.src : tr(r.src);
    r.out = o; store.set(n, r);
    if (n.nodeValue !== o) n.nodeValue = o;
  }
  function doAttrs(el) {
    for (const a of ATTRS) {
      if (!el.hasAttribute(a)) continue;
      let m = astore.get(el); if (!m) { m = {}; astore.set(el, m); }
      const v = el.getAttribute(a); let r = m[a];
      if (!r || v !== r.out) r = { src: v, out: v };
      if (cur === 'de' && !m[a]) continue;
      const o = cur === 'de' ? r.src : tr(r.src);
      r.out = o; m[a] = r;
      if (v !== o) el.setAttribute(a, o);
    }
  }
  function walk(root) {
    if (!root || inManual(root)) return;
    if (root.nodeType === 3) { doText(root); return; }
    if (root.nodeType !== 1) return;
    if (SKIP[root.tagName]) { if (root.tagName === 'TEXTAREA') doAttrs(root); return; }
    doAttrs(root);
    for (let c = root.firstChild; c; c = c.nextSibling) walk(c);
  }
  function run(fn) { if (obs) obs.disconnect(); try { fn(); } finally { if (obs) obs.observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS }); } }
  function startObs() {
    obs = new MutationObserver(recs => run(() => {
      for (const r of recs) {
        if (r.type === 'childList') r.addedNodes.forEach(walk);
        else if (r.type === 'characterData') { if (!inManual(r.target)) doText(r.target); }
        else if (r.type === 'attributes') { if (!inManual(r.target)) doAttrs(r.target); }
      }
    }));
    obs.observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  }
  function loadDict(l) {
    return new Promise(res => {
      if (l === 'de') { dict = null; fragKeys = []; return res(); }
      const set = () => { dict = (window.CNC_LANG || {})[l] || null; fragKeys = dict ? Object.keys(dict.frag).sort((a, b) => b.length - a.length) : []; res(); };
      if (window.CNC_LANG && window.CNC_LANG[l]) return set();
      const s = document.createElement('script'); s.src = 'lang/' + l + '.js'; s.onload = set; s.onerror = () => { dict = null; res(); };
      document.head.appendChild(s);
    });
  }
  async function setLang(l, silent) {
    if (!LANGS[l]) l = 'de';
    cur = l; try { localStorage.setItem('cnc_lang', l); } catch (e) {}
    await loadDict(l);
    document.documentElement.lang = l;
    run(() => walk(document.body));
    document.querySelectorAll('.langSel').forEach(s => { s.value = l; });
    loadManual();
    if (!silent) window.dispatchEvent(new CustomEvent('cnc-lang', { detail: l }));
  }
  async function loadManual() {
    const box = document.getElementById('manualBox'); if (!box) return;
    const l = cur;
    try {
      const r = await fetch('manual/' + l + '.html', { cache: 'no-cache' });
      if (!r.ok) throw 0;
      const h = (await r.text()).split('{L}').join(l);
      if (l !== cur) return;
      box.innerHTML = h;
      box.querySelectorAll('a[href^="#"]').forEach(a => a.addEventListener('click', ev => {
        ev.preventDefault(); const t = box.querySelector('[id="' + a.getAttribute('href').slice(1) + '"]'); if (t) t.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }));
    } catch (e) { box.textContent = '–'; }
  }
  // alert/confirm/prompt übersetzen
  ['alert', 'confirm', 'prompt'].forEach(n => { const o = window[n].bind(window); window[n] = function (m, d) { return o(tr(String(m)), d); }; });

  function mkSelects() {
    document.querySelectorAll('.langSel').forEach(s => {
      if (s.options.length) return;
      Object.keys(LANGS).forEach(k => { const o = document.createElement('option'); o.value = k; o.textContent = LANGS[k]; s.appendChild(o); });
      s.value = cur; s.setAttribute('aria-label', 'Language'); s.addEventListener('change', () => setLang(s.value));
    });
  }
  window.CNC_I18N = { t: tr, setLang, get lang() { return cur; }, LANGS };
  function init() { mkSelects(); startObs(); setLang(cur, true); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
