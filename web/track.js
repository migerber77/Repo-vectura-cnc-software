// Werkzeug-Verfolgung im Kamerabild. Läuft komplett im Browser (der Pi wird nicht belastet).
// Muster: Klick auf die Werkzeugspitze, das Muster wird von Bild zu Bild wiedergefunden.
// Farbe: Klick auf eine Markierung (z. B. farbiger Punkt an der Spindel), ihr Schwerpunkt wird verfolgt.
(function () {
  'use strict';
  const W = 320, T = 21, R = 26;               // Arbeitsbreite, Mustergrösse, Suchradius (Arbeitspixel)
  const off = document.createElement('canvas');
  const octx = off.getContext('2d', { willReadFrequently: true });

  function Tracker(card) {
    const box = card.querySelector('.camBox'), img = box.querySelector('img');
    const row = card.querySelector('.row');
    const cv = document.createElement('canvas'); cv.className = 'trkCanvas'; box.appendChild(cv);
    const info = document.createElement('div'); info.className = 'small muted trkInfo hidden'; card.appendChild(info);
    const bP = document.createElement('button'); bP.textContent = 'Werkzeug verfolgen';
    const bC = document.createElement('button'); bC.textContent = 'Farbmarke';
    const bS = document.createElement('button'); bS.textContent = 'Stopp'; bS.classList.add('hidden');
    row.append(bP, bC, bS);

    let mode = null, picking = false, timer = null;
    let tpl = null, col = null, pos = null, trail = [], score = 0, lost = 0, H = 0;

    function frame() {
      if (!img.getAttribute('src') || !img.complete || !img.naturalWidth) return null;
      H = Math.round(W * img.naturalHeight / img.naturalWidth);
      off.width = W; off.height = H;
      octx.drawImage(img, 0, 0, W, H);
      try { return octx.getImageData(0, 0, W, H).data; }
      catch (e) { throw new Error('Das Kamerabild kommt von einer fremden Adresse, die Verfolgung geht nur mit der eingebauten Webcam.'); }
    }
    function gray(d) {
      const g = new Uint8Array(W * H);
      for (let i = 0, j = 0; j < g.length; i += 4, j++) g[j] = (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8;
      return g;
    }
    function patch(g, cx, cy) {
      const h = T >> 1, p = new Float32Array(T * T); let s = 0;
      for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const v = g[(cy - h + y) * W + cx - h + x]; p[y * T + x] = v; s += v; }
      s /= T * T; for (let i = 0; i < p.length; i++) p[i] -= s; return p;
    }
    // Suche mit Nullmittel-SAD (unempfindlich gegen Helligkeitsänderung)
    function match(g, x0, y0, x1, y1, step) {
      const h = T >> 1; let best = 1e9, bx = 0, by = 0;
      x0 = Math.max(h, x0); y0 = Math.max(h, y0); x1 = Math.min(W - h - 1, x1); y1 = Math.min(H - h - 1, y1);
      for (let cy = y0; cy <= y1; cy += step) for (let cx = x0; cx <= x1; cx += step) {
        let s = 0; for (let y = 0; y < T; y++) { const o = (cy - h + y) * W + cx - h; for (let x = 0; x < T; x++) s += g[o + x]; }
        const m = s / (T * T); let sad = 0;
        for (let y = 0; y < T && sad < best * T * T; y++) { const o = (cy - h + y) * W + cx - h;
          for (let x = 0; x < T; x++) sad += Math.abs(g[o + x] - m - tpl[y * T + x]); }
        sad /= T * T; if (sad < best) { best = sad; bx = cx; by = cy; }
      }
      return { x: bx, y: by, s: best };
    }
    function step() {
      if (card.classList.contains('hidden') || !img.getAttribute('src')) { draw(); return; }
      let d; try { d = frame(); } catch (e) { stop(); info.textContent = e.message; info.classList.remove('hidden'); return; }
      if (!d || !mode || picking || !pos) { draw(); return; }
      let nx, ny;
      if (mode === 'tpl') {
        const g = gray(d), px = Math.round(pos.x), py = Math.round(pos.y);
        let m = lost > 3 ? match(g, 0, 0, W, H, 3) : match(g, px - R, py - R, px + R, py + R, 1);
        if (lost > 3) m = match(g, m.x - 3, m.y - 3, m.x + 3, m.y + 3, 1);
        score = m.s;
        if (m.s > 26) { lost++; draw(); return; }
        lost = 0; nx = m.x; ny = m.y;
        if (m.s < 9) { const p = patch(g, nx, ny); for (let i = 0; i < tpl.length; i++) tpl[i] += (p[i] - tpl[i]) * 0.04; }
      } else {
        let sx = 0, sy = 0, n = 0; const t2 = col.t * col.t;
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
          const i = (y * W + x) * 4, dr = d[i] - col.r, dg = d[i + 1] - col.g, db = d[i + 2] - col.b;
          if (dr * dr + dg * dg + db * db < t2) { sx += x; sy += y; n++; }
        }
        score = n;
        if (n < 3) { lost++; draw(); return; }
        lost = 0; nx = sx / n; ny = sy / n;
      }
      pos = pos && lost === 0 ? { x: pos.x * 0.4 + nx * 0.6, y: pos.y * 0.4 + ny * 0.6 } : { x: nx, y: ny };
      trail.push({ x: pos.x, y: pos.y }); if (trail.length > 70) trail.shift();
      draw();
    }
    function draw() {
      const w = box.clientWidth, h = box.clientHeight;
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
      const c = cv.getContext('2d'); c.clearRect(0, 0, w, h);
      if (!mode) return;
      const k = w / W;
      if (picking) { info.textContent = 'Klicke jetzt im Kamerabild auf ' + (mode === 'tpl' ? 'die Werkzeugspitze.' : 'die Farbmarke.'); info.classList.remove('hidden'); return; }
      if (!pos) return;
      const ok = lost === 0;
      c.lineWidth = 2; c.strokeStyle = 'rgba(80,200,255,.7)'; c.beginPath();
      trail.forEach((p, i) => i ? c.lineTo(p.x * k, p.y * k) : c.moveTo(p.x * k, p.y * k)); c.stroke();
      const x = pos.x * k, y = pos.y * k, r = (mode === 'tpl' ? T : 14) * k * (mode === 'tpl' ? 0.8 : 1);
      c.strokeStyle = ok ? '#35e08a' : '#ff5c5c'; c.lineWidth = 2;
      c.strokeRect(x - r, y - r, 2 * r, 2 * r);
      c.beginPath(); c.moveTo(x - r - 8, y); c.lineTo(x + r + 8, y); c.moveTo(x, y - r - 8); c.lineTo(x, y + r + 8); c.stroke();
      const dx = Math.round(pos.x - W / 2), dy = Math.round(pos.y - H / 2);
      const q = mode === 'tpl' ? Math.max(0, Math.round(100 - score * 3)) : Math.min(100, score);
      info.classList.remove('hidden');
      info.textContent = ok
        ? 'Werkzeug bei ' + Math.round(pos.x) + ' / ' + Math.round(pos.y) + ' (Bildpunkte) · zur Bildmitte ' + (dx >= 0 ? '+' : '') + dx + ' / ' + (dy >= 0 ? '+' : '') + dy + ' · ' + (mode === 'tpl' ? 'Übereinstimmung ' + q + ' %' : q + ' Farbpunkte')
        : 'Werkzeug verloren – suche weiter … (bei Bedarf Stopp und neu anklicken)';
    }
    function begin(m) { stop(); mode = m; picking = true; cv.classList.add('pick'); bS.classList.remove('hidden'); draw(); timer = setInterval(step, 100); }
    function stop() {
      clearInterval(timer); timer = null; mode = null; picking = false; pos = null; trail = []; lost = 0;
      cv.classList.remove('pick'); bS.classList.add('hidden'); info.classList.add('hidden'); draw();
    }
    cv.addEventListener('pointerdown', ev => {
      if (!picking) return;
      let d; try { d = frame(); } catch (e) { stop(); info.textContent = e.message; info.classList.remove('hidden'); return; }
      if (!d) return;
      const r = cv.getBoundingClientRect(), k = W / r.width, h = T >> 1;
      const cx = Math.min(W - h - 1, Math.max(h, Math.round((ev.clientX - r.left) * k)));
      const cy = Math.min(H - h - 1, Math.max(h, Math.round((ev.clientY - r.top) * k)));
      if (mode === 'tpl') { tpl = patch(gray(d), cx, cy); }
      else { let R0 = 0, G0 = 0, B0 = 0, n = 0;
        for (let y = cy - 2; y <= cy + 2; y++) for (let x = cx - 2; x <= cx + 2; x++) { const i = (y * W + x) * 4; R0 += d[i]; G0 += d[i + 1]; B0 += d[i + 2]; n++; }
        col = { r: R0 / n, g: G0 / n, b: B0 / n, t: 60 }; }
      pos = { x: cx, y: cy }; trail = []; lost = 0; picking = false; cv.classList.remove('pick'); ev.preventDefault();
    });
    bP.onclick = () => begin('tpl'); bC.onclick = () => begin('col'); bS.onclick = stop;
    new MutationObserver(() => { if (!img.getAttribute('src') && mode) stop(); }).observe(img, { attributes: true, attributeFilter: ['src'] });
  }
  document.querySelectorAll('.camCard').forEach(Tracker);
})();
