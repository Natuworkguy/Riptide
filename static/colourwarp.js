// The colour warper: a grid laid over the colour wheel (twelve hues round it, four rings out from grey to full
// colour), and any point of it dragged to another place on the wheel, so the colours there turn and grow richer or
// greyer, and the colours round it follow smoothly, while those far off stay put. One drag turns green leaves to
// autumn orange, or a sky's cyan to a deeper blue, without a mask. The pixel's brightness is kept. Under Colour
// warper on pictures, clips and adjustment layers. Agents use colour_warp.
const ColourWarp = (() => {
  const NH = 12, RINGS = [0, .25, .5, .75, 1];
  DEFAULTS.cwarp = null; LABEL.cwarp = 'Colour warper';
  for (const [t, ks] of Object.entries(PROPS)) if (ks.includes('blur') && t !== 'group' && t !== 'camera') ks.push('cwarp');
  GROUPS.push(['Colour warper', ['cwarp']]);
  // a point's move: [hue turn in degrees, saturation change], keyed "hue index,ring index" (ring 1 to 4)
  const movesOf = o => o.cwarp && typeof o.cwarp === 'object' && o.cwarp.m && typeof o.cwarp.m === 'object' ? o.cwarp.m : {};
  const moved = o => Object.values(movesOf(o)).some(v => Array.isArray(v) && (Math.abs(v[0]) > .05 || Math.abs(v[1]) > .002));
  const on = o => moved(o);
  (window.FINISH_WANTS ||= []).push(L => moved(L.p));
  const mv = (M, hi, ri) => { if (ri <= 0) return [0, 0]; const v = M[`${((hi % NH) + NH) % NH},${ri}`]; return Array.isArray(v) ? v : [0, 0]; };
  // the move at hue H (degrees) and saturation S (0 to 1), from the four grid points round it
  function moveAt(M, h, s) {
    const fh = h / (360 / NH), h0 = Math.floor(fh), th = fh - h0; let r0 = 0; while (r0 < RINGS.length - 2 && s > RINGS[r0 + 1]) r0++;
    const tr = Math.max(0, Math.min(1, (s - RINGS[r0]) / (RINGS[r0 + 1] - RINGS[r0])));
    const a = mv(M, h0, r0), b = mv(M, h0 + 1, r0), c = mv(M, h0, r0 + 1), d = mv(M, h0 + 1, r0 + 1);
    return [0, 1].map(k => (a[k] * (1 - th) + b[k] * th) * (1 - tr) + (c[k] * (1 - th) + d[k] * th) * tr);
  }
  function apply(a, under, rg, o) {
    if (!on(o) || !rg || rg.w < 1 || rg.h < 1) return; const M = movesOf(o);
    const img = a.getImageData(rg.x, rg.y, rg.w, rg.h), D = img.data;
    for (let j = 0; j < D.length; j += 4) { if (!D[j + 3]) continue;
      const r = D[j] / 255, g = D[j + 1] / 255, b = D[j + 2] / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), c = mx - mn; if (mx <= 0 || c < 1e-4) continue;
      let h = mx === r ? ((g - b) / c + 6) % 6 : mx === g ? (b - r) / c + 2 : (r - g) / c + 4; h *= 60; const s = c / mx, v = mx;
      const [dh, ds] = moveAt(M, h, s); if (Math.abs(dh) < .01 && Math.abs(ds) < .0005) continue;
      const H = ((h + dh) % 360 + 360) % 360 / 60, S2 = Math.max(0, Math.min(1, s + ds)), C = v * S2, X = C * (1 - Math.abs(H % 2 - 1)), m = v - C, sx = Math.floor(H) % 6;
      let [R, G, B] = sx === 0 ? [C, X, 0] : sx === 1 ? [X, C, 0] : sx === 2 ? [0, C, X] : sx === 3 ? [0, X, C] : sx === 4 ? [X, 0, C] : [C, 0, X]; R += m; G += m; B += m;
      // the brightness it had, kept
      const dY = (.299 * r + .587 * g + .114 * b) - (.299 * R + .587 * G + .114 * B); R += dY; G += dY; B += dY;
      D[j] = Math.max(0, Math.min(255, Math.round(R * 255))); D[j + 1] = Math.max(0, Math.min(255, Math.round(G * 255))); D[j + 2] = Math.max(0, Math.min(255, Math.round(B * 255))); }
    a.putImageData(img, rg.x, rg.y);
  }
  (window.SHEET_FIXES ||= []).push(apply);

  // ----- the panel: the wheel with its grid, points dragged on it -----
  const PANEL = (window.PANEL_HTML ||= {});
  PANEL.cwarp = () => `<div class="curves cwarp" data-cwarp><canvas width="440" height="440"></canvas><p class="note">Drag a point of the grid to move its colours: round the wheel turns them, in and out makes them greyer or richer. Double-click a point to put it back.</p>
    <div class="btnrow"><button class="tb small" data-cwreset title="Put every point back">Reset the grid</button></div></div>`;
  const css = document.createElement('style'); css.textContent = '.cwarp canvas{width:100%;aspect-ratio:1;display:block;margin:6px 0 8px;border-radius:8px}.cwarp .btnrow{margin-top:8px;justify-content:flex-start}.cwarp .btnrow .tb{flex:none;width:auto;padding:0 12px}'; document.head.appendChild(css);
  let wheel = null, press = null;
  const polar = (W, hdeg, s) => { const R = W / 2 - 18, a = hdeg * Math.PI / 180; return [W / 2 + Math.cos(a) * R * s, W / 2 - Math.sin(a) * R * s]; };
  function where(M, hi, ri) { const [dh, ds] = mv(M, hi, ri); return [hi * 360 / NH + dh, Math.max(0, Math.min(1.08, RINGS[ri] + ds))]; }
  function draw() {
    const L = cur(), el = document.querySelector('#props [data-cwarp] canvas'); if (!L || !el) return;
    const c = el.getContext('2d'), W = el.width, R = W / 2 - 18, M = movesOf(L.p);
    if (!wheel) { wheel = c.createImageData(W, W); for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) { const dx = x - W / 2, dy = W / 2 - y, s = Math.hypot(dx, dy) / R; if (s > 1) continue;
        const h = ((Math.atan2(dy, dx) * 180 / Math.PI) + 360) % 360 / 60, C = s * .85, X = C * (1 - Math.abs(h % 2 - 1)), m = .85 - C, k = Math.floor(h) % 6, [r, g, b] = k === 0 ? [C, X, 0] : k === 1 ? [X, C, 0] : k === 2 ? [0, C, X] : k === 3 ? [0, X, C] : k === 4 ? [X, 0, C] : [C, 0, X], i = (y * W + x) * 4;
        wheel.data[i] = (r + m) * 255; wheel.data[i + 1] = (g + m) * 255; wheel.data[i + 2] = (b + m) * 255; wheel.data[i + 3] = 255; } }
    c.clearRect(0, 0, W, W); c.putImageData(wheel, 0, 0);
    c.lineWidth = 1.5; c.strokeStyle = 'rgba(20,20,20,.65)';
    for (let ri = 1; ri < RINGS.length; ri++) { c.beginPath(); for (let hi = 0; hi <= NH; hi++) { const [hd, s] = where(M, hi, ri), [x, y] = polar(W, hd, s); hi ? c.lineTo(x, y) : c.moveTo(x, y); } c.stroke(); }
    for (let hi = 0; hi < NH; hi++) { c.beginPath(); c.moveTo(W / 2, W / 2); for (let ri = 1; ri < RINGS.length; ri++) { const [hd, s] = where(M, hi, ri), [x, y] = polar(W, hd, s); c.lineTo(x, y); } c.stroke(); }
    for (let hi = 0; hi < NH; hi++) for (let ri = 1; ri < RINGS.length; ri++) { const [hd, s] = where(M, hi, ri), [x, y] = polar(W, hd, s), on_ = !!M[`${hi},${ri}`];
      c.beginPath(); c.arc(x, y, on_ ? 7 : 5, 0, Math.PI * 2); c.fillStyle = on_ ? '#ffffff' : 'rgba(255,255,255,.75)'; c.fill(); c.lineWidth = 2; c.strokeStyle = '#111'; c.stroke(); }
  }
  const props = document.getElementById('props');
  new MutationObserver(() => draw()).observe(props, { childList: true, subtree: true });
  const atEv = (el, e) => { const r = el.getBoundingClientRect(), W = el.width; return [(e.clientX - r.left) / r.width * W, (e.clientY - r.top) / r.height * W]; };
  props.addEventListener('pointerdown', e => {
    const el = e.target.closest('[data-cwarp] canvas'), L = cur(); if (!el || !L || e.button) return; e.preventDefault();
    const W = el.width, M = movesOf(L.p), [px, py] = atEv(el, e); let best = null, bd = 14 * W / el.getBoundingClientRect().width;
    for (let hi = 0; hi < NH; hi++) for (let ri = 1; ri < RINGS.length; ri++) { const [hd, s] = where(M, hi, ri), [x, y] = polar(W, hd, s), d = Math.hypot(x - px, y - py); if (d < bd) { bd = d; best = [hi, ri]; } }
    if (!best) return; commit(); press = { L, el, hi: best[0], ri: best[1] }; try { el.setPointerCapture(e.pointerId); } catch {}
  });
  props.addEventListener('pointermove', e => {
    if (!press) return; const { L, el, hi, ri } = press, W = el.width, R = W / 2 - 18, [px, py] = atEv(el, e), dx = px - W / 2, dy = W / 2 - py;
    const hd = (Math.atan2(dy, dx) * 180 / Math.PI + 360) % 360, s = Math.min(1.08, Math.hypot(dx, dy) / R), base = hi * 360 / NH;
    let dh = ((hd - base + 540) % 360) - 180; dh = Math.max(-150, Math.min(150, dh));
    const m = { ...movesOf(L.p), [`${hi},${ri}`]: [Math.round(dh * 10) / 10, Math.round((s - RINGS[ri]) * 1000) / 1000] }; L.p.cwarp = { m }; draw(); render();
  });
  props.addEventListener('pointerup', () => { if (!press) return; press = null; refresh(); });
  props.addEventListener('dblclick', e => {
    const el = e.target.closest('[data-cwarp] canvas'), L = cur(); if (!el || !L) return; const W = el.width, M = movesOf(L.p), [px, py] = atEv(el, e);
    for (const k of Object.keys(M)) { const [hi, ri] = k.split(',').map(Number), [hd, s] = where(M, hi, ri), [x, y] = polar(W, hd, s); if (Math.hypot(x - px, y - py) < 14) { commit(); const m = { ...M }; delete m[k]; L.p.cwarp = Object.keys(m).length ? { m } : null; refresh(); draw(); return; } }
  });
  props.addEventListener('click', e => { if (!e.target.closest('[data-cwreset]')) return; const L = cur(); if (!L) return; commit(); L.p.cwarp = null; refresh(); draw(); });

  Object.assign(LIVE.ops, {
    colour_warp: a => {
      const L = S.layers.find(l => String(l.id) === String(a?.layer) || l.name === a?.layer); if (!L) throw new Error(`No layer ${JSON.stringify(a?.layer)}`);
      if (!PROPS[L.type]?.includes('cwarp')) throw new Error(`${L.name} cannot take a colour warp`);
      commit(); if (a.reset) L.p.cwarp = null;
      const m = { ...movesOf(L.p) };
      for (const q of a.moves || []) {
        if (!(Array.isArray(q?.from) && q.from.length === 2 && Array.isArray(q?.to) && q.to.length === 2 && [...q.from, ...q.to].every(Number.isFinite))) throw new Error('each move is { from: [hue°, saturation 0-1], to: [hue°, saturation 0-1] }');
        const hi = Math.round((((q.from[0] % 360) + 360) % 360) / (360 / NH)) % NH, ri = Math.max(1, Math.min(4, Math.round(q.from[1] * 4)));
        const dh = ((q.to[0] - hi * 360 / NH + 540) % 360) - 180; m[`${hi},${ri}`] = [Math.round(Math.max(-150, Math.min(150, dh)) * 10) / 10, Math.round((Math.max(0, Math.min(1.08, q.to[1])) - RINGS[ri]) * 1000) / 1000];
      }
      L.p.cwarp = Object.keys(m).length ? { m } : null; refresh(true);
      return { ok: true, layer: L.name, points_moved: Object.keys(m).length, grid: { hues: NH, rings: RINGS.slice(1) } };
    },
  });
  return { apply, moveAt, on };
})();
