// Hue curves: four curves that change colour by colour, drawn in the panel like the tone curves. Hue against hue
// turns one colour toward another (the greens of grass toward yellow); Hue against saturation makes one colour richer
// or greyer (a blue sky deeper, a red sign quieter); Hue against brightness lightens or darkens one colour (skies
// darker by a stop); Brightness against saturation makes the dark or light parts greyer or richer. Each runs across
// the colour wheel (or from black to white), level in the middle where it changes nothing. Click to add a point (a
// first point brings two still points either side, so only nearby colours move), drag it, double-click it to take
// it out. Greys never change. Pictures, clips, any layer, and adjustment layers for everything under them. Agents use
// hue_curves.
const HueCurves = (() => {
  const KINDS = [['hh', 'Hue vs hue'], ['hs', 'Hue vs saturation'], ['hl', 'Hue vs brightness'], ['ls', 'Brightness vs saturation']];
  DEFAULTS.hueCurves = null; LABEL.hueCurves = 'Hue curves';
  for (const [t, ks] of Object.entries(PROPS)) if (ks.includes('blur') && t !== 'group' && t !== 'camera') ks.push('hueCurves');
  GROUPS.push(['Hue curves', ['hueCurves']]);
  const PANEL = window.PANEL_HTML || (window.PANEL_HTML = {});
  const ptsOf = (o, k) => Array.isArray(o.hueCurves?.[k]) ? o.hueCurves[k].filter(p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)) : [];
  const flat = P => !P.length || P.every(p => Math.abs(p[1] - .5) < .002);
  const on = o => KINDS.some(([k]) => !flat(ptsOf(o, k)));
  const wants = L => on(L.p);
  // a curve's value at x in 0 to 1, through its points: round the wheel for hue (the last point leads back to the
  // first), held level past the ends for brightness
  function value(P, x, wrap) {
    const n = P.length; if (!n) return .5; if (n === 1) return P[0][1];
    const S = P.slice().sort((a, b) => a[0] - b[0]);
    let E;
    if (wrap) { x = ((x % 1) + 1) % 1; E = [...S.slice(-2).map(p => [p[0] - 1, p[1]]), ...S, ...S.slice(0, 2).map(p => [p[0] + 1, p[1]])]; }
    else { if (x <= S[0][0]) return S[0][1]; if (x >= S[n - 1][0]) return S[n - 1][1]; E = [S[0], ...S, S[n - 1]]; }
    let i = 1; while (i < E.length - 3 && !(x < E[i + 1][0])) i++;
    const p0 = E[i - 1], p1 = E[i], p2 = E[i + 1], p3 = E[i + 2], d = Math.max(1e-6, p2[0] - p1[0]);
    const t = Math.max(0, Math.min(1, (x - p1[0]) / d));
    // a smooth curve that never overshoots its points (a flat stretch stays flat, a peak stays the peak)
    const sec = (a, b) => (b[1] - a[1]) / Math.max(1e-6, b[0] - a[0]), slope = (da, db) => da * db <= 0 ? 0 : 2 / (1 / da + 1 / db);
    const dA = sec(p0, p1), dB = sec(p1, p2), dC = sec(p2, p3), m1 = slope(dA, dB) * d, m2 = slope(dB, dC) * d;
    const t2 = t * t, t3 = t2 * t, y = (2 * t3 - 3 * t2 + 1) * p1[1] + (t3 - 2 * t2 + t) * m1 + (-2 * t3 + 3 * t2) * p2[1] + (t3 - t2) * m2;
    return Math.max(0, Math.min(1, y));
  }
  const tables = new WeakMap();
  function tablesOf(o) {
    const hc = o.hueCurves; let T = hc && tables.get(hc); const sig = JSON.stringify(hc);
    if (T && T.sig === sig) return T;
    T = { sig }; for (const [k] of KINDS) { const P = ptsOf(o, k), N = k === 'ls' ? 256 : 360; T[k] = flat(P) ? null : Float32Array.from({ length: N }, (_, i) => value(P, i / (k === 'ls' ? 255 : 360), k !== 'ls')); }
    if (hc) tables.set(hc, T); return T;
  }
  function apply(a, rg, o) {
    if (!on(o) || rg.w < 1 || rg.h < 1) return;
    const T = tablesOf(o), img = a.getImageData(rg.x, rg.y, rg.w, rg.h), D = img.data;
    for (let j = 0; j < D.length; j += 4) { if (!D[j + 3]) continue;
      const r = D[j] / 255, g = D[j + 1] / 255, b = D[j + 2] / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), c = mx - mn;
      if (mx <= 0) continue;
      let h = 0; if (c > 1e-6) h = mx === r ? ((g - b) / c + 6) % 6 : mx === g ? (b - r) / c + 2 : (r - g) / c + 4; h *= 60;
      const s = c / mx, v = mx, Y = .299 * r + .587 * g + .114 * b, hi = Math.round(h) % 360, w = Math.min(1, s / .12), wt = w * w * (3 - 2 * w);
      let R = r, G = g, B = b, f = 1, lum = 1;
      // the hue turned, saturation and value kept
      if (T.hh && wt) { const H2 = (((h + (T.hh[hi] - .5) * 360 * wt) % 360) + 360) % 360 / 60, C = v * s, X = C * (1 - Math.abs(H2 % 2 - 1)), m = v - C, sx = Math.floor(H2);
        [R, G, B] = sx === 0 ? [C, X, 0] : sx === 1 ? [X, C, 0] : sx === 2 ? [0, C, X] : sx === 3 ? [0, X, C] : sx === 4 ? [X, 0, C] : [C, 0, X]; R += m; G += m; B += m; }
      // richer or greyer toward the pixel's own brightness, so greying a colour does not lighten it
      if (T.hs && wt) f *= 1 + (T.hs[hi] * 2 - 1) * wt;
      if (T.ls) f *= T.ls[Math.max(0, Math.min(255, Math.round(Y * 255)))] * 2;
      if (f !== 1) { const Y2 = .299 * R + .587 * G + .114 * B; R = Y2 + (R - Y2) * f; G = Y2 + (G - Y2) * f; B = Y2 + (B - Y2) * f; }
      if (T.hl && wt) lum = 2 ** ((T.hl[hi] - .5) * 4 * wt);
      D[j] = Math.max(0, Math.min(255, Math.round(R * lum * 255))); D[j + 1] = Math.max(0, Math.min(255, Math.round(G * lum * 255))); D[j + 2] = Math.max(0, Math.min(255, Math.round(B * lum * 255))); }
    a.putImageData(img, rg.x, rg.y);
  }
  // ----- the panel: the four curves, one shown at a time -----
  let kind = 'hh', press = null;
  PANEL.hueCurves = L => `<div class="curves huecurves" data-huecurves><div class="seg">${KINDS.map(([k, l]) => `<button data-huekind="${k}" class="${kind === k ? 'on' : ''}">${l}</button>`).join('')}
</div>
    <canvas width="456" height="260"></canvas><p class="note">Click to add a point and drag it up or down. Double-click a point, or drag it off the side, to remove it.</p>
    <div class="btnrow"><button class="tb small" data-huereset title="Make the curve shown level again">Reset this curve</button></div></div>`;
  const css = document.createElement('style'); css.textContent = '.huecurves .seg{flex-wrap:wrap;gap:6px}.huecurves canvas{aspect-ratio:456/260}.huecurves .btnrow{margin-top:8px;justify-content:flex-start}.huecurves .btnrow .tb{flex:none;width:auto;padding:0 12px}'; document.head.append(css);
  function draw() {
    const L = cur(), el = document.querySelector('#props [data-huecurves] canvas'); if (!L || !el) return;
    const c = el.getContext('2d'), W = el.width, H = el.height, band = 18, h = H - band - 6;
    c.clearRect(0, 0, W, H); c.fillStyle = '#1b1b1b'; c.fillRect(0, 0, W, h);
    // what runs along the bottom: the colour wheel, or black to white
    for (let x = 0; x < W; x++) { c.fillStyle = kind === 'ls' ? `hsl(0,0%,${x / (W - 1) * 100}%)` : `hsl(${x / W * 360},85%,55%)`; c.fillRect(x, h + 6, 1, band); }
    c.strokeStyle = 'rgba(255,255,255,.12)'; c.lineWidth = 2; c.setLineDash([6, 6]); c.beginPath(); c.moveTo(0, h / 2); c.lineTo(W, h / 2); c.stroke(); c.setLineDash([]);
    c.strokeStyle = 'rgba(255,255,255,.06)'; c.beginPath(); for (let i = 1; i < 6; i++) { c.moveTo(W * i / 6, 0); c.lineTo(W * i / 6, h); } c.stroke();
    const P = ptsOf(L.p, kind); c.strokeStyle = '#e8e8e8'; c.lineWidth = 3; c.beginPath();
    for (let x = 0; x <= W; x += 2) { const y = h - value(P, x / W, kind !== 'ls') * h; x ? c.lineTo(x, y) : c.moveTo(x, y); } c.stroke();
    for (const [x, y] of P) { c.beginPath(); c.arc(x * W, h - y * h, 9, 0, Math.PI * 2); c.fillStyle = '#111'; c.fill(); c.lineWidth = 3; c.strokeStyle = '#e8e8e8'; c.stroke(); }
  }
  const props = document.getElementById('props');
  props.addEventListener('click', e => {
    const b = e.target.closest('[data-huecurves] [data-huekind], [data-huecurves] [data-huereset]'), L = cur(); if (!b || !L) return;
    if (b.dataset.huekind) { kind = b.dataset.huekind; b.parentNode.querySelectorAll('[data-huekind]').forEach(x => x.classList.toggle('on', x === b)); draw(); return; }
    if (L.p.hueCurves?.[kind]) { L.p.hueCurves = { ...L.p.hueCurves }; delete L.p.hueCurves[kind]; commit(); refresh(); draw(); }
  });
  props.addEventListener('pointerdown', e => {
    const el = e.target.closest('[data-huecurves] canvas'), L = cur(); if (!el || !L || e.button) return;
    e.preventDefault();
    const r0 = el.getBoundingClientRect(), hh = (el.height - 24) / el.height;
    const at = ev => { const r = el.getBoundingClientRect(); return [(ev.clientX - r.left) / r.width, 1 - (ev.clientY - r.top) / (r.height * hh)]; };
    const hc = L.p.hueCurves = { ...(L.p.hueCurves || {}) }, P = hc[kind] = ptsOf(L.p, kind).map(p => [...p]);
    const [x0, y0] = at(e), tol = 12 / r0.width;
    let i = P.findIndex(([x, y]) => Math.hypot(x - x0, (y - y0) * hh * r0.height / r0.width) < tol * 1.4);
    const again = press && press.kind === kind && press.i === i && i >= 0 && performance.now() - press.at < 400;
    press = { kind, i, at: performance.now() };
    if (again) { P.splice(i, 1); press = null; commit(); refresh(); draw(); return; }
    if (i < 0) {
      // a new point on the curve where it was clicked; on an empty curve, two still points either side keep the
      // change to the colours nearby
      const y = value(P, x0, kind !== 'ls');
      if (flat(P)) { const sp = 1 / 12; for (const dx of [-sp, sp]) { let x = x0 + dx; if (kind !== 'ls') x = (x + 1) % 1; else if (x < 0 || x > 1) continue; P.push([x, .5]); } }
      P.push([Math.max(0, Math.min(1, x0)), y]); i = P.length - 1;
    }
    let off = false;
    const move = ev => { const [x, y] = at(ev); off = x < -.08 || x > 1.08 || y < -.15 || y > 1.15;
      P[i] = [Math.max(0, Math.min(kind === 'ls' ? 1 : .9999, x)), Math.max(0, Math.min(1, y))]; render(); draw(); };
    const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); if (off) P.splice(i, 1); commit(); refresh(); draw(); };
    addEventListener('pointermove', move); addEventListener('pointerup', up); render(); draw();
  });
  let queued = 0; new MutationObserver(() => { if (queued) return; queued = requestAnimationFrame(() => { queued = 0; if (document.querySelector('#props [data-huecurves] canvas')) draw(); }); }).observe(props, { childList: true, subtree: true });
  // ----- agents: a curve by its name, its points as the change at each colour -----
  const NAMES = { hue_hue: 'hh', hue_saturation: 'hs', hue_brightness: 'hl', brightness_saturation: 'ls' };
  Object.assign(LIVE.ops, {
    hue_curves: a => {
      const L = S.layers.find(l => l.id === +a.layer) || S.layers.find(l => l.name === a.layer); if (!L) throw new Error(`No layer ${JSON.stringify(a.layer)}`);
      if (!PROPS[L.type]?.includes('hueCurves')) throw new Error(`${L.name} cannot take hue curves`);
      if (a.reset) L.p.hueCurves = null;
      if (a.curve != null) {
        const k = NAMES[a.curve]; if (!k) throw new Error(`curve is ${Object.keys(NAMES).join(', ')}`);
        // x: hue in degrees (0 to 360), or brightness 0 to 100; y: degrees -180 to 180, saturation % 0 to 200, stops -2 to 2
        const xr = k === 'ls' ? [0, 100] : [0, 360], yr = k === 'hh' ? [-180, 180] : k === 'hl' ? [-2, 2] : [0, 200];
        if (!Array.isArray(a.points) || !a.points.every(q => Array.isArray(q) && q.length === 2 && +q[0] >= xr[0] && +q[0] <= xr[1] && +q[1] >= yr[0] && +q[1] <= yr[1]))
          throw new Error(`points are [${k === 'ls' ? 'brightness 0 to 100' : 'hue 0 to 360'}, ${k === 'hh' ? 'turn -180 to 180' : k === 'hl' ? 'stops -2 to 2' : 'saturation % 0 to 200'}] pairs`);
        const P = a.points.map(([x, y]) => [k === 'ls' ? +x / 100 : (+x % 360) / 360, k === 'hh' ? .5 + +y / 360 : k === 'hl' ? .5 + +y / 4 : +y / 200]);
        L.p.hueCurves = { ...(L.p.hueCurves || {}), [k]: P };
      }
      commit(); refresh(); draw();
      const used = KINDS.filter(([k]) => !flat(ptsOf(L.p, k))).map(([, l]) => l.toLowerCase());
      return { ok: true, message: used.length ? `${L.name}: ${used.join(', ')}` : `${L.name}: no hue curves` };
    },
  });
  return { apply, on, wants, value, draw };
})();
