// Extend a picture: more room round a photo, filled with more of what is in it (sky, grass, a wall, sand), so a
// landscape photo becomes tall for a phone, or a tight crop gets room for words. Each side grows by a share of the
// picture, or the picture grows to a shape (16:9, 9:16, square, 4:5, 3:2) with it in the middle, at the top or at a
// side. The new edge is built from the picture itself, square by square, from the bits that fit best (the same way
// Fill from around works), so it carries on the picture's own texture; it does not invent new things in it. The layer
// keeps its place on the canvas and grows round it; the picture becomes a new one in the media (one step of undo).
// Right-click a picture layer > Extend the picture…; agents use extend_picture.
const Extend = (() => {
  const SHAPES = [['16:9', 16 / 9], ['9:16', 9 / 16], ['1:1', 1], ['4:5', 4 / 5], ['3:2', 3 / 2], ['2:3', 2 / 3]];
  const MOST = 6e6;
  const sizeOf = im => [im.naturalWidth || im.width, im.naturalHeight || im.height];
  const canDo = L => L?.type === 'image' && !!L.p.asset;
  // how much each side grows, in the picture's own pixels, for a shape and where the picture sits in it
  function forShape(w, h, ratio, sit = 'middle') {
    let W = w, H = h; if (w / h < ratio) W = Math.round(h * ratio); else H = Math.round(w / ratio);
    const ax = W - w, ay = H - h, fx = sit === 'left' ? 0 : sit === 'right' ? 1 : .5, fy = sit === 'top' ? 0 : sit === 'bottom' ? 1 : .5;
    return { left: Math.round(ax * fx), right: ax - Math.round(ax * fx), top: Math.round(ay * fy), bottom: ay - Math.round(ay * fy) };
  }
  // the new edge's colours eased to meet the picture's own where they touch, the difference carried smoothly out
  // into the new edge (a membrane over a coarse grid, settled small first), so no line shows where the picture ended
  function seam(g, W, H, hole) {
    const im = g.getImageData(0, 0, W, H), d = im.data, f = Math.max(2, Math.round(Math.sqrt(W * H / 160000))), gw = Math.ceil(W / f), gh = Math.ceil(H / f), N = gw * gh;
    const sum = new Float32Array(N * 3), cnt = new Float32Array(N), open = new Uint8Array(N);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (!hole[i]) continue; const c = ((y / f) | 0) * gw + ((x / f) | 0); open[c] = 1;
      for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, y > 0 ? i - W : -1, y < H - 1 ? i + W : -1]) if (j >= 0 && !hole[j]) { for (let k = 0; k < 3; k++) sum[c * 3 + k] += d[j * 4 + k] - d[i * 4 + k]; cnt[c]++; } }
    const fixed = new Uint8Array(N), v = new Float32Array(N * 3); for (let c = 0; c < N; c++) if (cnt[c]) { fixed[c] = 1; for (let k = 0; k < 3; k++) v[c * 3 + k] = sum[c * 3 + k] / cnt[c]; }
    // settled on halved grids first, each finer one starting from the coarser answer
    const solve = (gw, gh, open, fixed, v, init, iters) => { const N = gw * gh, a = init || new Float32Array(N * 3); for (let c = 0; c < N; c++) if (fixed[c]) for (let k = 0; k < 3; k++) a[c * 3 + k] = v[c * 3 + k];
      const b = new Float32Array(N * 3);
      for (let it = 0; it < iters; it++) { for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) { const c = y * gw + x; if (!open[c] || fixed[c]) { for (let k = 0; k < 3; k++) b[c * 3 + k] = a[c * 3 + k]; continue; }
          let s0 = 0, s1 = 0, s2 = 0, n = 0; for (const q of [x > 0 ? c - 1 : -1, x < gw - 1 ? c + 1 : -1, y > 0 ? c - gw : -1, y < gh - 1 ? c + gw : -1]) if (q >= 0 && open[q]) { s0 += a[q * 3]; s1 += a[q * 3 + 1]; s2 += a[q * 3 + 2]; n++; }
          if (n) { b[c * 3] = s0 / n; b[c * 3 + 1] = s1 / n; b[c * 3 + 2] = s2 / n; } }
        a.set(b); }
      return a; };
    const levels = [{ gw, gh, open, fixed, v }];
    while (levels[levels.length - 1].gw > 48 && levels[levels.length - 1].gh > 48) { const L0 = levels[levels.length - 1], w2 = Math.ceil(L0.gw / 2), h2 = Math.ceil(L0.gh / 2), o2 = new Uint8Array(w2 * h2), f2 = new Uint8Array(w2 * h2), s2 = new Float32Array(w2 * h2 * 3), n2 = new Float32Array(w2 * h2);
      for (let y = 0; y < L0.gh; y++) for (let x = 0; x < L0.gw; x++) { const c = y * L0.gw + x, c2 = (y >> 1) * w2 + (x >> 1); if (L0.open[c]) o2[c2] = 1; if (L0.fixed[c]) { f2[c2] = 1; n2[c2]++; for (let k = 0; k < 3; k++) s2[c2 * 3 + k] += L0.v[c * 3 + k]; } }
      for (let c = 0; c < w2 * h2; c++) if (n2[c]) for (let k = 0; k < 3; k++) s2[c * 3 + k] /= n2[c];
      levels.push({ gw: w2, gh: h2, open: o2, fixed: f2, v: s2 }); }
    let a = null;
    for (let li = levels.length - 1; li >= 0; li--) { const Lv = levels[li]; let init = null;
      if (a) { const P = levels[li + 1]; init = new Float32Array(Lv.gw * Lv.gh * 3); for (let y = 0; y < Lv.gh; y++) for (let x = 0; x < Lv.gw; x++) for (let k = 0; k < 3; k++) init[(y * Lv.gw + x) * 3 + k] = a[((y >> 1) * P.gw + (x >> 1)) * 3 + k]; }
      a = solve(Lv.gw, Lv.gh, Lv.open, Lv.fixed, Lv.v, init, li === levels.length - 1 ? 400 : 120); }
    // added to the new edge's pixels, read between grid cells
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (!hole[i]) continue;
      const gx = Math.min(gw - 1, Math.max(0, x / f - .5)), gy = Math.min(gh - 1, Math.max(0, y / f - .5)), x0 = gx | 0, y0 = gy | 0, x1 = Math.min(gw - 1, x0 + 1), y1 = Math.min(gh - 1, y0 + 1), fx = gx - x0, fy = gy - y0;
      for (let k = 0; k < 3; k++) { const q = (c => a[c * 3 + k]), v = (q(y0 * gw + x0) * (1 - fx) + q(y0 * gw + x1) * fx) * (1 - fy) + (q(y1 * gw + x0) * (1 - fx) + q(y1 * gw + x1) * fx) * fy; d[i * 4 + k] = d[i * 4 + k] + v; } }
    g.putImageData(im, 0, 0);
  }
  async function extend(L, add, fill = true, say = status) {
    if (!canDo(L)) throw new Error('Pick a picture layer');
    const im = imageFor(L.p.asset); for (let i = 0; i < 100 && !sizeOf(im)[0]; i++) await new Promise(r => setTimeout(r, 50));
    const [w, h] = sizeOf(im); if (!w) throw new Error(`${L.name}'s picture is still loading`);
    const t = Math.max(0, Math.round(+add.top || 0)), r = Math.max(0, Math.round(+add.right || 0)), b = Math.max(0, Math.round(+add.bottom || 0)), l = Math.max(0, Math.round(+add.left || 0));
    if (!(t + r + b + l)) throw new Error('Give it some room on at least one side');
    const W = w + l + r, H = h + t + b; if (W * H > MOST || W > 16384 || H > 16384) throw new Error(`${W} × ${H} px is more than this can fill (${MOST / 1e6} million pixels)`);
    if (W * H > w * h * 3) throw new Error('That is more than twice the picture again: grow it less at a time');
    const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, l, t, w, h);
    if (fill) {
      say(`Extending ${L.name}…`); await new Promise(res => setTimeout(res, 20));
      const img = g.getImageData(0, 0, W, H), hole = new Uint8Array(W * H);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (x < l || x >= l + w || y < t || y >= t + h) hole[y * W + x] = 1;
      const got = Inpaint.fill(img, hole, { seed: 7919 * (W + H) });
      if (got) { const pc = document.createElement('canvas'); pc.width = got.img.width; pc.height = got.img.height; pc.getContext('2d').putImageData(got.img, 0, 0);
        // only the new edge takes the fill: the picture itself stays exactly as it was
        g.save(); g.beginPath(); g.rect(0, 0, W, H); g.rect(l, t, w, h); g.clip('evenodd'); g.drawImage(pc, got.x, got.y); g.restore();
        seam(g, W, H, hole); }
    }
    const blob = await new Promise(res => c.toBlob(res, 'image/png')), base = String(S.assets[L.p.asset]?.name || L.name).replace(/\.[a-z0-9]+$/i, '');
    const [id] = await addAssets([new File([blob], `${base} extended.png`, { type: 'image/png' })]);
    // the layer grows round where it was: the picture's own part stays where it is on the canvas
    const kx = L.p.w / w, ky = L.p.h / h, dx = (r - l) / 2 * kx, dy = (b - t) / 2 * ky, a = (+L.p.rotation || 0) * Math.PI / 180, s = (L.p.scale ?? 1);
    L.p.x += (dx * Math.cos(a) - dy * Math.sin(a)) * s * (L.p.sx ?? 1); L.p.y += (dx * Math.sin(a) + dy * Math.cos(a)) * s * (L.p.sy ?? 1);
    L.p.w = W * kx; L.p.h = H * ky; L.p.asset = id; refresh();
    const msg = `${L.name} is ${W} × ${H} px now (was ${w} × ${h})${fill ? ', its new edge filled from the picture' : ''}`; say(msg);
    return { ok: true, message: msg, layer: L.id, asset: id, width: W, height: H, added: { top: t, right: r, bottom: b, left: l } };
  }

  // ----- the window -----
  function open(L) {
    const im = imageFor(L.p.asset), [w, h] = sizeOf(im); let mode = 'shape', shape = w >= h ? '9:16' : '16:9', sit = 'middle', pct = 25, fill = true;
    const box = document.createElement('div'); box.className = 'modal-wrap'; document.body.appendChild(box);
    const plan = () => mode === 'shape' ? forShape(w, h, SHAPES.find(s => s[0] === shape)[1], sit) : { top: Math.round(h * pct / 100), bottom: Math.round(h * pct / 100), left: Math.round(w * pct / 100), right: Math.round(w * pct / 100) };
    const seg = (list, on, key) => `<div class="seg">${list.map(([v, lab]) => `<button class="tb small${String(v) === String(on) ? ' on' : ''}" data-${key}="${v}">${lab}</button>`).join('')}</div>`;
    const draw = () => { const p = plan(), W = w + p.left + p.right, H = h + p.top + p.bottom;
      box.innerHTML = `<div class="modal ext"><h3>Extend the picture</h3><p>${String(L.name).replace(/</g, '&lt;')} is ${w} × ${h} px. The new edge is built from the picture itself; it carries on what is there and adds nothing new.</p>
        <div class="ff"><label>Grow</label>${seg([['shape', 'To a shape'], ['all', 'All round']], mode, 'm')}</div>
        ${mode === 'shape' ? `<div class="ff"><label>Shape</label>${seg(SHAPES.map(([k]) => [k, k]), shape, 'shape')}</div>
          <div class="ff"><label>Picture at</label>${seg(w / h < SHAPES.find(s => s[0] === shape)[1] ? [['left', 'Left'], ['middle', 'Middle'], ['right', 'Right']] : [['top', 'Top'], ['middle', 'Middle'], ['bottom', 'Bottom']], sit, 'sit')}</div>`
        : `<div class="ff"><label>Each side</label>${seg([[10, '10%'], [25, '25%'], [50, '50%']], pct, 'pct')}</div>`}
        <div class="ff"><label>New edge</label>${seg([[1, 'Filled from the picture'], [0, 'Left clear']], fill ? 1 : 0, 'fill')}</div>
        <p class="ext-size">It will be ${W} × ${H} px.</p>
        <div class="mbtns"><button class="btn" data-a="cancel">Cancel</button><button class="btn primary" data-a="go">Extend</button></div></div>`; };
    draw();
    box.addEventListener('click', async e => {
      const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
      if (d.m) { mode = d.m; return draw(); } if (d.shape) { shape = d.shape; sit = 'middle'; return draw(); } if (d.sit) { sit = d.sit; return draw(); }
      if (d.pct) { pct = +d.pct; return draw(); } if (d.fill) { fill = d.fill === '1'; return draw(); }
      if (d.a === 'cancel') return box.remove();
      if (d.a === 'go') { const p = plan(); box.remove(); try { await extend(L, p, fill); } catch (err) { status(err.message); } }
    });
    box.addEventListener('keydown', e => { if (e.key === 'Escape') box.remove(); e.stopPropagation(); }, true);
  }
  (window.LAYER_MENU ||= []).push(L => canDo(L) ? [{ label: 'Extend the picture…', act: () => open(L) }] : []);
  COMMANDS.push({ group: 'Image', label: 'Extend the picture (more room round it)…', keys: [], run: () => { const L = cur(); if (!canDo(L)) return status('Pick a picture layer to extend'); open(L); } });
  LIVE.ops.extend_picture = async a => {
    const L = S.layers.find(l => l.id === +a.layer) || S.layers.find(l => l.name === String(a.layer)); if (!L) throw new Error(`No layer ${JSON.stringify(a.layer)}`);
    let add = { top: a.top, right: a.right, bottom: a.bottom, left: a.left };
    if (a.shape) { const s = SHAPES.find(x => x[0] === String(a.shape)); if (!s) throw new Error(`shape is ${SHAPES.map(x => x[0]).join(', ')}`); const im = imageFor(L.p.asset), [w, h] = sizeOf(im); add = forShape(w, h, s[1], a.at || 'middle'); }
    return extend(L, add, a.fill !== false, () => {});
  };
  return { extend, forShape, open, seam };
})();
