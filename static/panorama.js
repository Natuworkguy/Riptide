// Panorama: two or more overlapping photos (a camera turned from one side to the other, or a flat thing photographed
// in parts) stitched into one wide picture, as photo apps' panorama merge does. The photos are bent onto a cylinder
// first (turning a camera makes straight walls lean in toward each side; on a cylinder they line up), set side by
// side by where their detail matches, evened out in brightness, and blended through a pyramid of sizes so each seam
// sits in the middle of an overlap and doesn't show. The result can be cropped to the largest rectangle with no empty
// corners. Select the picture layers and run Panorama; the result comes in as a new picture layer and they are hidden.
const Panorama = (() => {
  const BASE_H = 1600, CAP_LONG = 6000, CAP_PIX = 8e6;
  const tick = () => new Promise(r => setTimeout(r));
  const ctx = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d', { willReadFrequently: true })]; };

  // ----- bending onto a cylinder: f is the focal length in pixels (from the field of view across the photo) -----
  function cylinder(img, W, H, fov) {
    if (!fov) return { d: img, w: W, h: H };
    const f = W / 2 / Math.tan(fov * Math.PI / 360), w = Math.round(2 * f * Math.atan(W / 2 / f)), o = new Uint8ClampedArray(w * H * 4);
    for (let u = 0; u < w; u++) {
      const th = (u - w / 2) / f, x = f * Math.tan(th) + W / 2, c = Math.cos(th);
      if (x < 0 || x > W - 1) continue;
      const x0 = Math.floor(x), x1 = Math.min(W - 1, x0 + 1), tx = x - x0;
      for (let v = 0; v < H; v++) {
        const y = (v - H / 2) / c + H / 2; if (y < 0 || y > H - 1) continue;
        const y0 = Math.floor(y), y1 = Math.min(H - 1, y0 + 1), ty = y - y0, j = (v * w + u) * 4;
        for (let k = 0; k < 4; k++) { const a = img[(y0 * W + x0) * 4 + k], b = img[(y0 * W + x1) * 4 + k], cc = img[(y1 * W + x0) * 4 + k], d = img[(y1 * W + x1) * 4 + k];
          o[j + k] = (a * (1 - tx) + b * tx) * (1 - ty) + (cc * (1 - tx) + d * tx) * ty; }
      }
    }
    return { d: o, w, h: H };
  }

  // ----- what overlaps are matched by: softened log brightness less its local average, and where the photo is -----
  function detail(d, w, h) {
    const g = new Float32Array(w * h), m = new Float32Array(w * h), t = new Float32Array(w * h), ok = new Uint8Array(w * h), R = 8;
    for (let i = 0; i < w * h; i++) { g[i] = Math.log(1 + .299 * d[i * 4] + .587 * d[i * 4 + 1] + .114 * d[i * 4 + 2]); ok[i] = d[i * 4 + 3] > 250; }
    for (let pass = 0; pass < 3; pass++) { const q = g.slice();
      for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; g[i] = (q[i - w - 1] + q[i - w] + q[i - w + 1] + q[i - 1] + q[i] + q[i + 1] + q[i + w - 1] + q[i + w] + q[i + w + 1]) / 9; } }
    for (let y = 0; y < h; y++) { let s = 0, n = 0; for (let x = -R; x < w; x++) { if (x + R < w) { s += g[y * w + x + R]; n++; } if (x - R - 1 >= 0) { s -= g[y * w + x - R - 1]; n--; } if (x >= 0) t[y * w + x] = s / n; } }
    for (let x = 0; x < w; x++) { let s = 0, n = 0; for (let y = -R; y < h; y++) { if (y + R < h) { s += t[(y + R) * w + x]; n++; } if (y - R - 1 >= 0) { s -= t[(y - R - 1) * w + x]; n--; } if (y >= 0) m[y * w + x] = s / n; } }
    for (let i = 0; i < w * h; i++) g[i] -= m[i];
    // the edge of the photo (and of its bent shape) is left out, where the local average is off
    const e = new Uint8Array(w * h), r = 3;
    for (let y = r; y < h - r; y++) for (let x = r; x < w - r; x++) { const i = y * w + x; e[i] = ok[i] && ok[i - r] && ok[i + r] && ok[i - r * w] && ok[i + r * w]; }
    return { g, ok: e, w, h };
  }
  // how alike A and B are with B's corner at (dx, dy) in A, over the part both cover (at least `min` of A's area).
  // With z, how sure that is: the likeness times the square root of how much was compared, since a small overlap can
  // look alike by chance far more easily than a big one
  function score(A, B, dx, dy, min, z = false, step = 1) {
    const x0 = Math.max(0, dx), x1 = Math.min(A.w, dx + B.w), y0 = Math.max(0, dy), y1 = Math.min(A.h, dy + B.h);
    if ((x1 - x0) * (y1 - y0) < min * A.w * A.h) return -Infinity;
    let s = 0, a = 0, b = 0, n = 0;
    for (let y = y0; y < y1; y += step) { const ra = y * A.w, rb = (y - dy) * B.w - dx;
      for (let x = x0; x < x1; x += step) { if (!A.ok[ra + x] || !B.ok[rb + x]) continue; const p = A.g[ra + x], q = B.g[rb + x]; s += p * q; a += p * p; b += q * q; n++; } }
    if (n * step * step < min * A.w * A.h * .6) return -Infinity;
    const v = s / Math.sqrt(a * b + 1e-12); return z ? v * Math.sqrt(n) : v;
  }
  function scaled(img, k) {
    const w = Math.max(16, Math.round(img.w / k)), h = Math.max(16, Math.round(img.h / k)), [c, g] = ctx(w, h), [s, sg] = ctx(img.w, img.h);
    sg.putImageData(new ImageData(img.d, img.w, img.h), 0, 0); g.drawImage(s, 0, 0, w, h); return g.getImageData(0, 0, w, h).data;
  }
  // where B sits on A: every place at a small size (B anywhere it overlaps A by 15% or more), keeping the eight
  // likeliest that aren't next to each other (a small size has few pixels to go by, so chance can put a wrong one
  // first), each refined at every size up to full, two pixels either way, and the one most sure at full size wins
  function place(A, B) {
    const ks = []; for (let k = 1; A.w / k >= 112; k *= 2) ks.unshift(k);
    const lv = ks.map(k => [detail(scaled(A, k), Math.max(16, Math.round(A.w / k)), Math.max(16, Math.round(A.h / k))), detail(scaled(B, k), Math.max(16, Math.round(B.w / k)), Math.max(16, Math.round(B.h / k)))]);
    const [a0, b0] = lv[0], all = [];
    for (let dy = -b0.h + 2; dy < a0.h - 1; dy++) for (let dx = -b0.w + 2; dx < a0.w - 1; dx++) { const v = score(a0, b0, dx, dy, .15, true, 2); if (v > 0) all.push([v, dx, dy]); }
    all.sort((p, q) => q[0] - p[0]);
    const picks = []; for (const c of all) { if (picks.length >= 8) break; if (picks.every(p => Math.abs(p[1] - c[1]) > 3 || Math.abs(p[2] - c[2]) > 3)) picks.push(c); }
    let win = null;
    for (const [, cx0, cy0] of picks) {
      let at = [cx0, cy0], z = 0;
      for (let n = 1; n < ks.length; n++) { const [a, b] = lv[n], cx = Math.round(at[0] * ks[n - 1] / ks[n]), cy = Math.round(at[1] * ks[n - 1] / ks[n]); let bs = -Infinity;
        for (let dy = cy - 2; dy <= cy + 2; dy++) for (let dx = cx - 2; dx <= cx + 2; dx++) { const v = score(a, b, dx, dy, .1, true); if (v > bs) { bs = v; at = [dx, dy]; } } }
      const [a, b] = lv.at(-1); z = score(a, b, at[0], at[1], .1, true);
      if (!win || z > win.z) win = { z, at, coarse: score(a0, b0, cx0, cy0, .15), fine: score(a, b, at[0], at[1], .1) };
    }
    const k = ks.at(-1) || 1; if (!win) return { dx: 0, dy: 0, score: 0, coarse: 0 };
    return { dx: win.at[0] * k, dy: win.at[1] * k, score: win.fine, coarse: win.coarse };
  }
  // how much brighter B is than A where they overlap (in light, not in pixel values)
  function gainOf(A, B, dx, dy) {
    const lin = v => (v / 255) ** 2.2; let sa = 0, sb = 0;
    const x0 = Math.max(0, dx), x1 = Math.min(A.w, dx + B.w), y0 = Math.max(0, dy), y1 = Math.min(A.h, dy + B.h);
    for (let y = y0; y < y1; y += 2) for (let x = x0; x < x1; x += 2) { const i = (y * A.w + x) * 4, j = ((y - dy) * B.w + x - dx) * 4; if (A.d[i + 3] < 250 || B.d[j + 3] < 250) continue;
      sa += lin(.299 * A.d[i] + .587 * A.d[i + 1] + .114 * A.d[i + 2]); sb += lin(.299 * B.d[j] + .587 * B.d[j + 1] + .114 * B.d[j + 2]); }
    return sb > 0 && sa > 0 ? sb / sa : 1;
  }
  // the largest rectangle with every pixel covered (on a small copy of the coverage, rows of column heights)
  function largestRect(cov, W, H) {
    const k = Math.max(1, Math.ceil(W / 800)), w = Math.ceil(W / k), h = Math.ceil(H / k), ht = new Int32Array(w); let best = { a: 0, x: 0, y: 0, w: W, h: H };
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) { let full = true; for (let j = y * k; j < Math.min(H, y * k + k) && full; j++) for (let i = x * k; i < Math.min(W, x * k + k); i++) if (!cov[j * W + i]) { full = false; break; } ht[x] = full ? ht[x] + 1 : 0; }
      const st = []; for (let x = 0; x <= w; x++) { const v = x < w ? ht[x] : 0; let s = x;
        while (st.length && st.at(-1)[1] >= v) { const [sx, sv] = st.pop(), a = sv * (x - sx); if (a > best.a) best = { a, x: sx, y: y - sv + 1, w: x - sx, h: sv }; s = sx; }
        st.push([s, v]); }
    }
    if (!best.a) return { x: 0, y: 0, w: W, h: H };
    return { x: best.x * k, y: best.y * k, w: Math.min(W - best.x * k, best.w * k), h: Math.min(H - best.y * k, best.h * k) };
  }

  async function stitch(Ls, { fov = 60, crop = true } = {}, say = status) {
    const pics = Ls.map(L => imageFor(L.p.asset));
    if (pics.length < 2 || pics.some(p => !p)) throw new Error('Select two or more picture layers that overlap');
    // every photo at one height, then bent onto the cylinder
    const ih = pics[0].naturalHeight || pics[0].height, H0 = Math.min(ih, BASE_H);
    say('Bending the photos…'); await tick();
    const imgs = pics.map(p => { const pw = p.naturalWidth || p.width, ph = p.naturalHeight || p.height, w = Math.round(pw * H0 / ph), [c, g] = ctx(w, H0); g.drawImage(p, 0, 0, w, H0);
      return cylinder(g.getImageData(0, 0, w, H0).data, w, H0, Math.max(0, Math.min(150, +fov || 0))); });
    // in order: by where they sit on the canvas from left to right (or top to bottom) when they were set out,
    // otherwise in the order given
    const pos = Ls.map(L => state(L, time)), spread = (a, b) => Math.max(...pos.map(p => p[a])) - Math.min(...pos.map(p => p[a])) > b;
    let order = Ls.map((_, i) => i);
    if (spread('x', 20)) order.sort((a, b) => pos[a].x - pos[b].x); else if (spread('y', 20)) order.sort((a, b) => pos[a].y - pos[b].y);
    const at = [[0, 0]], gains = [1], matches = [];
    for (let n = 1; n < order.length; n++) {
      say(`Finding where photo ${n + 1} of ${order.length} overlaps…`); await tick();
      const A = imgs[order[n - 1]], B = imgs[order[n]], m = place(A, B); matches.push(+m.coarse.toFixed(3));
      if (!(m.coarse > .12)) throw new Error(`Couldn't find where ${Ls[order[n]].name} overlaps ${Ls[order[n - 1]].name}; photos need to share a strip of the same view`);
      at.push([at[n - 1][0] + m.dx, at[n - 1][1] + m.dy]); gains.push(gains[n - 1] * gainOf(A, B, m.dx, m.dy));
    }
    // brightness evened out round the middle (the product of the changes is 1)
    const mid = Math.exp(gains.reduce((s, g) => s + Math.log(g), 0) / gains.length), gs = gains.map(g => mid / g);
    // the canvas, made smaller if it would be too big
    const x0 = Math.min(...at.map((p, n) => p[0])), y0 = Math.min(...at.map(p => p[1]));
    const x1 = Math.max(...at.map((p, n) => p[0] + imgs[order[n]].w)), y1 = Math.max(...at.map((p, n) => p[1] + imgs[order[n]].h));
    const s = Math.min(1, CAP_LONG / Math.max(x1 - x0, y1 - y0), Math.sqrt(CAP_PIX / ((x1 - x0) * (y1 - y0))));
    const W = Math.max(1, Math.round((x1 - x0) * s)), H = Math.max(1, Math.round((y1 - y0) * s)), N = W * H;
    say('Blending…'); await tick();
    // each photo on the canvas: its pixels (stretched out past its edges, so the blend has no dark rim) and where it is
    const parts = order.map((oi, n) => { const im = imgs[oi], w = Math.max(1, Math.round(im.w * s)), h = Math.max(1, Math.round(im.h * s)), [c, g] = ctx(w, h), [t, tg] = ctx(im.w, im.h);
      tg.putImageData(new ImageData(im.d, im.w, im.h), 0, 0); g.drawImage(t, 0, 0, w, h);
      return { d: g.getImageData(0, 0, w, h).data, w, h, x: Math.round((at[n][0] - x0) * s), y: Math.round((at[n][1] - y0) * s), gain: gs[n] }; });
    // each canvas pixel goes to the photo it sits deepest inside, so every seam runs down the middle of an overlap
    const owner = new Int8Array(N).fill(-1), depth = new Float32Array(N), cov = new Uint8Array(N);
    parts.forEach((p, n) => { for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) { if (p.d[(y * p.w + x) * 4 + 3] < 128) continue; const X = p.x + x, Y = p.y + y; if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
      const i = Y * W + X, dd = Math.min(x, p.w - 1 - x, y, p.h - 1 - y) + 1; cov[i] = 1; if (dd > depth[i]) { depth[i] = dd; owner[i] = n; } } });
    const P = HDR.pyramid, lv = P.levelsFor(W, H), plane = () => ({ w: W, h: H, d: new Float32Array(N) });
    const cv = plane(); for (let i = 0; i < N; i++) cv.d[i] = cov[i]; const den = P.gauss(cv, lv); await tick();
    const out = new Uint8ClampedArray(N * 4), lin = v => (v / 255) ** 2.2;
    for (let c = 0; c < 3; c++) {
      say(`Blending ${['red', 'green', 'blue'][c]}…`); await tick();
      let acc = null;
      for (const [n, p] of parts.entries()) {
        // its own nearest pixel wherever it has none, so its colours carry on past its edges
        const pl = plane(), colTop = new Int32Array(p.w), colBot = new Int32Array(p.w);
        for (let x = 0; x < p.w; x++) { let t = 0, b = p.h - 1; while (t < p.h && p.d[(t * p.w + x) * 4 + 3] < 128) t++; while (b > t && p.d[(b * p.w + x) * 4 + 3] < 128) b--; colTop[x] = t; colBot[x] = b; }
        let firstX = 0, lastX = p.w - 1; while (firstX < p.w - 1 && colTop[firstX] >= p.h) firstX++; while (lastX > firstX && colTop[lastX] >= p.h) lastX--;
        for (let Y = 0; Y < H; Y++) for (let X = 0; X < W; X++) {
          const x = Math.min(lastX, Math.max(firstX, X - p.x)), y = Math.min(colBot[x], Math.max(colTop[x], Y - p.y));
          pl.d[Y * W + X] = Math.min(1.5, lin(p.d[(y * p.w + x) * 4 + c]) * p.gain);
        }
        const L = P.lap(pl, lv), w = plane(); for (let i = 0; i < N; i++) w.d[i] = owner[i] === n ? 1 : 0; const G = P.gauss(w, lv);
        if (!acc) acc = L.map(x => ({ w: x.w, h: x.h, d: new Float32Array(x.d.length) }));
        for (let l = 0; l < lv; l++) { const a = acc[l].d, b = L[l].d, g = G[l].d; for (let j = 0; j < a.length; j++) a[j] += b[j] * g[j]; }
        await tick();
      }
      for (let l = 0; l < lv; l++) { const a = acc[l].d, d = den[l].d; for (let j = 0; j < a.length; j++) a[j] = d[j] > 1e-4 ? a[j] / d[j] : 0; }
      const r = P.collapse(acc).d; for (let i = 0; i < N; i++) out[i * 4 + c] = Math.round(Math.pow(Math.max(0, Math.min(1, r[i])), 1 / 2.2) * 255);
    }
    for (let i = 0; i < N; i++) out[i * 4 + 3] = cov[i] ? 255 : 0;
    const R = crop ? largestRect(cov, W, H) : { x: 0, y: 0, w: W, h: H };
    const [oc, og] = ctx(R.w, R.h); og.putImageData(new ImageData(out, W, H), -R.x, -R.y);
    const blob = await new Promise(r => oc.toBlob(r, 'image/png'));
    // where each photo's corner ended up on the result, in its own pixels (before any crop), for checks
    return { blob, w: R.w, h: R.h, order: order.map(i => Ls[i].id), offsets: at.map(p => [p[0] - x0, p[1] - y0]), gains: gs.map(g => +g.toFixed(3)), matches, scale: +s.toFixed(4), crop: R };
  }

  async function run(Ls = selLayers().filter(L => L.type === 'image'), opts = {}) {
    if (Ls.length < 2) return status('Select two or more picture layers that overlap, to stitch into a panorama');
    try {
      const r = await stitch(Ls, opts), [id] = await addAssets([new File([r.blob], 'Panorama.png', { type: 'image/png' })]);
      if (!id) throw new Error('the panorama could not be read');
      // as wide as the frame (or as tall, for a tall one), in the middle of it
      const k = Math.min(S.w / r.w, S.h / r.h), top = Ls.reduce((a, b) => S.layers.indexOf(a) > S.layers.indexOf(b) ? a : b);
      const L = makeLayer('image', { asset: id, x: S.w / 2, y: S.h / 2, w: Math.round(r.w * k), h: Math.round(r.h * k), radius: 0, strokeWidth: 0 }, 'Panorama'); L.in = lin(top); L.out = lout(top);
      for (const X of Ls) X.hidden = true;
      setSelection([L.id]); refresh(true);
      status(`Stitched ${Ls.length} photos into Panorama (${r.w}×${r.h}); the photos are hidden`);
      return { layer: L.id, ...r, blob: undefined };
    } catch (e) { status(e.message); throw e; }
  }
  const addCmd = (group, label, keys, run_) => { const c = { group, label, keys: keys ? keys.split('|') : [], run: run_ }; COMMANDS.push(c); for (const k of c.keys) BINDINGS.set(k, c); };
  addCmd('Colour', 'Panorama from the selected photos', '', () => run().catch(() => {}));
  addCmd('Colour', 'Panorama from the selected photos (flat, for scans)', '', () => run(undefined, { fov: 0 }).catch(() => {}));
  Object.assign(LIVE.ops, {
    panorama: async a => {
      const Ls = (a.layers || []).map(x => S.layers.find(l => l.id === +x) || S.layers.find(l => l.name === x) || (() => { throw new Error(`No layer ${JSON.stringify(x)}`); })());
      if (Ls.some(L => L.type !== 'image')) throw new Error('panorama takes picture layers');
      if (Ls.length < 2) throw new Error('give two or more picture layers that overlap');
      const r = await run(Ls, { fov: a.fov ?? 60, crop: a.crop ?? true });
      return { ok: true, message: `stitched ${Ls.length} photos into the layer Panorama`, ...r };
    },
  });
  return { stitch, run, place, cylinder, largestRect };
})();
