// Path blur: a picture blurred along lines you draw on it, as if things moved along them: a car's light trails
// round a bend, water swirling round a rock, hair swept one way. Each pixel is smeared along the line nearest to it
// (between lines, the way blends smoothly from one to the next). Under Path blur on pictures, clips and adjustment
// layers: Length px (how far the smear reaches; it keys) and Draw paths, which lets you drag the lines on the
// picture. Agents use path_blur.
const PathBlur = (() => {
  const KEYS = ['pbAmt', 'pbPaths'];
  Object.assign(DEFAULTS, { pbAmt: 40, pbPaths: null }); Object.assign(LABEL, { pbAmt: 'Length px', pbPaths: 'Paths' });
  for (const [t, ks] of Object.entries(PROPS)) if (ks.includes('blur') && t !== 'group' && t !== 'camera') ks.push(...KEYS);
  GROUPS.push(['Path blur', KEYS]); ANIM.push('pbAmt');
  const pathsOf = o => Array.isArray(o.pbPaths) ? o.pbPaths.filter(P => Array.isArray(P) && P.length >= 2 && P.every(q => Array.isArray(q) && q.length === 2 && q.every(Number.isFinite))) : [];
  const on = o => pathsOf(o).length > 0 && +o.pbAmt > .5;
  (window.FINISH_WANTS ||= []).push(L => pathsOf(L.p).length > 0 && (+L.p.pbAmt > .5 || !!L.keys.pbAmt?.length));
  (window.PANEL_HTML ||= {}).pbPaths = L => `<div class="btnrow wide fbpins"><button class="tb small${mode?.L === L ? ' on' : ''}" data-pbdraw title="Drag lines on the picture: it is smeared along them">Draw paths</button><span class="note">${pathsOf(L.p).length} path${pathsOf(L.p).length === 1 ? '' : 's'}</span></div>`;
  // the way to smear at each point, from the paths' pieces, as a doubled angle so a line and its reverse agree
  function field(P, W, H, G) {
    const gw = Math.ceil(W / G) + 1, gh = Math.ceil(H / G) + 1, F = new Float32Array(gw * gh * 2), segs = [];
    for (const path of P) for (let i = 1; i < path.length; i++) { const [ax, ay] = path[i - 1], [bx, by] = path[i], L = Math.hypot(bx - ax, by - ay); if (L > .5) segs.push([ax, ay, bx, by, (bx - ax) / L, (by - ay) / L]); }
    for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) { const x = gx * G, y = gy * G; let c = 0, s = 0, w = 0;
      for (const [ax, ay, bx, by, ux, uy] of segs) { const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2))), d2 = (x - ax - t * (bx - ax)) ** 2 + (y - ay - t * (by - ay)) ** 2, q = 1 / (d2 + G * G);
        c += q * (ux * ux - uy * uy); s += q * 2 * ux * uy; w += q; }
      const j = (gy * gw + gx) * 2; F[j] = c / w; F[j + 1] = s / w; }
    return { F, gw, gh, G };
  }
  function apply(A, rg, o, box, k) {
    if (!on(o) || rg.w < 2 || rg.h < 2) return;
    const P = pathsOf(o).map(path => path.map(([x, y]) => [box.x + box.w * x / 100 - rg.x, box.y + box.h * y / 100 - rg.y])), W = rg.w, H = rg.h;
    const len = Math.max(1, +o.pbAmt * k), N = Math.max(3, Math.min(28, Math.ceil(len / 3))), { F, gw, G } = field(P, W, H, 12);
    const img = A.c.getImageData(rg.x, rg.y, W, H), S0 = new Float32Array(img.data), D = img.data;
    const sample = (x, y, out) => { x = Math.max(0, Math.min(W - 1.001, x)); y = Math.max(0, Math.min(H - 1.001, y)); const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0, i = (y0 * W + x0) * 4, i2 = i + W * 4;
      for (let q = 0; q < 4; q++) out[q] += (S0[i + q] * (1 - fx) + S0[i + 4 + q] * fx) * (1 - fy) + (S0[i2 + q] * (1 - fx) + S0[i2 + 4 + q] * fx) * fy; };
    const acc = [0, 0, 0, 0];
    for (let y = 0; y < H; y++) { const fy = y / G, y0 = Math.min(Math.floor(fy), Math.ceil(H / G) - 1), ty = fy - y0;
      for (let x = 0; x < W; x++) { const fx = x / G, x0 = Math.min(Math.floor(fx), gw - 2), tx = fx - x0, j = (y0 * gw + x0) * 2;
        const c = (F[j] * (1 - tx) + F[j + 2] * tx) * (1 - ty) + (F[j + gw * 2] * (1 - tx) + F[j + gw * 2 + 2] * tx) * ty, s = (F[j + 1] * (1 - tx) + F[j + 3] * tx) * (1 - ty) + (F[j + gw * 2 + 1] * (1 - tx) + F[j + gw * 2 + 3] * tx) * ty;
        const m = Math.hypot(c, s); if (m < 1e-4) continue; const a = Math.atan2(s, c) / 2, ux = Math.cos(a), uy = Math.sin(a), st = len / (N - 1);
        acc[0] = acc[1] = acc[2] = acc[3] = 0; for (let n = 0; n < N; n++) { const d = -len / 2 + n * st; sample(x + ux * d, y + uy * d, acc); }
        const i = (y * W + x) * 4; for (let q = 0; q < 4; q++) D[i + q] = acc[q] / N; } }
    A.c.putImageData(img, rg.x, rg.y);
  }
  (window.BOX_FIXES ||= []).push({ on, apply });
  // drawing the paths: drag on the picture, each drag one path
  let mode = null;
  function start(L) {
    stop(); const bar = document.createElement('div'); bar.className = 'weave-bar fbpin-bar';
    bar.innerHTML = `<span>Path blur: drag lines on the picture, the way things move</span><button class="btn" data-a="undo">Take off the last</button><button class="btn" data-a="clear">Clear</button><button class="btn primary" data-a="done">Done</button>`;
    document.body.appendChild(bar); { const r = cv.getBoundingClientRect(); bar.style.left = Math.max(8, r.left + 8) + 'px'; bar.style.top = Math.max(8, r.top + 8) + 'px'; }
    const box = () => { const b = canvasBox(L, time); return { x: b.x - b.ex, y: b.y - b.ey, w: 2 * b.ex, h: 2 * b.ey }; };
    const toP = ([x, y]) => { const b = box(); return [Math.round((x - b.x) / b.w * 1000) / 10, Math.round((y - b.y) / b.h * 1000) / 10]; };
    const down = e => { if (e.button !== 0) return; e.preventDefault(); e.stopImmediatePropagation(); mode.cur = [toP(toCanvas(e))]; try { cv.setPointerCapture(e.pointerId); } catch {} render(); };
    const move = e => { if (!mode?.cur) return; e.stopImmediatePropagation(); const q = toP(toCanvas(e)), l = mode.cur[mode.cur.length - 1]; if (Math.hypot(q[0] - l[0], q[1] - l[1]) >= 1.5) { mode.cur.push(q); render(); } };
    const up = e => { if (!mode?.cur) return; e.stopImmediatePropagation(); const P = mode.cur; mode.cur = null; if (P.length >= 2) { commit(); L.p.pbPaths = [...pathsOf(L.p), P]; refresh(); } else render(); };
    const key = e => { if (e.key === 'Escape' || e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); stop(); } };
    bar.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.a === 'done') return stop();
      commit(); if (b.dataset.a === 'undo') L.p.pbPaths = pathsOf(L.p).slice(0, -1); if (b.dataset.a === 'clear') L.p.pbPaths = null; if (!pathsOf(L.p).length) L.p.pbPaths = null; refresh(); });
    cv.addEventListener('pointerdown', down, true); cv.addEventListener('pointermove', move, true); cv.addEventListener('pointerup', up, true); addEventListener('keydown', key, true); cv.style.cursor = 'crosshair';
    mode = { L, bar, down, move, up, key, cur: null, box }; refresh(); status('Drag lines on the picture the way things should smear');
  }
  function stop() { if (!mode) return; const m = mode; cv.removeEventListener('pointerdown', m.down, true); cv.removeEventListener('pointermove', m.move, true); cv.removeEventListener('pointerup', m.up, true); removeEventListener('keydown', m.key, true); m.bar.remove(); cv.style.cursor = ''; mode = null; refresh(); }
  // the paths shown while drawing them: a line each with an arrowhead at its end
  (window.UI_MARKS ||= []).push((c, k) => {
    if (!mode) return; const b = mode.box(), at = ([x, y]) => [b.x + b.w * x / 100, b.y + b.h * y / 100];
    for (const P of [...pathsOf(mode.L.p), ...(mode.cur?.length >= 2 ? [mode.cur] : [])]) { const Q = P.map(at); c.save(); c.lineWidth = 3 * k; c.strokeStyle = 'rgba(0,0,0,.5)'; c.lineJoin = c.lineCap = 'round';
      for (const [w, col] of [[4 * k, 'rgba(0,0,0,.5)'], [2 * k, '#ffffff']]) { c.lineWidth = w; c.strokeStyle = col; c.beginPath(); Q.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.stroke();
        const [x1, y1] = Q[Q.length - 1], [x0, y0] = Q[Math.max(0, Q.length - 3)], a = Math.atan2(y1 - y0, x1 - x0), s = 10 * k; c.beginPath(); c.moveTo(x1 - Math.cos(a - .5) * s, y1 - Math.sin(a - .5) * s); c.lineTo(x1, y1); c.lineTo(x1 - Math.cos(a + .5) * s, y1 - Math.sin(a + .5) * s); c.stroke(); }
      c.restore(); }
  });
  document.getElementById('props')?.addEventListener('click', e => { if (!e.target.closest('[data-pbdraw]')) return; e.stopPropagation(); const L = cur(); if (!L) return; mode?.L === L ? stop() : start(L); });
  Object.assign(LIVE.ops, {
    path_blur: a => {
      const L = S.layers.find(l => String(l.id) === String(a?.layer) || l.name === a?.layer); if (!L) throw new Error(`No layer ${JSON.stringify(a?.layer)}`);
      if (!PROPS[L.type]?.includes('pbPaths')) throw new Error(`${L.name} cannot take a path blur`);
      if (a.paths != null && !(Array.isArray(a.paths) && a.paths.every(P => Array.isArray(P) && P.length >= 2 && P.every(q => Array.isArray(q) && q.length === 2 && q.every(Number.isFinite))))) throw new Error('paths is a list of lines, each a list of [x %, y %] points across and down the layer, two or more');
      if (a.length != null && !(+a.length >= 0 && +a.length <= 400)) throw new Error('length is 0 to 400 px');
      commit(); if (a.paths != null) L.p.pbPaths = a.paths.length ? a.paths : null; if (a.length != null) L.p.pbAmt = +a.length; refresh(true);
      return { ok: true, layer: L.name, paths: pathsOf(L.p).length, length: L.p.pbAmt };
    },
  });
  return { apply, on, field };
})();
