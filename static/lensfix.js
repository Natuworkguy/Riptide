// Lens correction, as a photo editor's lens profile does, under Lens on a picture or clip: Red/cyan fringe and
// Blue/yellow fringe take out the coloured edges a lens leaves toward the sides of a picture (one colour drawn a
// little larger than the others), and Lighten corners % brings up the dark corners a lens leaves. Fix the lens by
// itself (right-click the picture or clip) finds all three Lens settings it can from the picture: the bend from its
// long straight lines (a building's sides, a horizon, a door), which are made straight again, and the fringes from
// where each colour's edges lie against the green's. A picture with no long lines keeps its bend as it was, and says so.
// Agents use fix_lens.
const LensFix = (() => {
  const KEYS = ['lensRed', 'lensBlue', 'lensVig'], CA = .006;
  Object.assign(DEFAULTS, { lensRed: 0, lensBlue: 0, lensVig: 0 });
  Object.assign(LABEL, { lensRed: 'Red/cyan fringe', lensBlue: 'Blue/yellow fringe', lensVig: 'Lighten corners %' });
  LENSP.push(...KEYS); for (const t of ['image', 'video']) if (!PROPS[t].includes('lensRed')) PROPS[t].push(...KEYS);
  ANIM.push(...KEYS);
  const on = o => !!(+o.lensRed || +o.lensBlue || +o.lensVig > 0);
  (window.FINISH_WANTS ||= []).push(L => on(L.p));
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

  // each colour drawn from a little nearer or further from the middle, and the corners lifted
  function apply(A, rg, o, box) {
    if (!on(o) || rg.w < 2 || rg.h < 2) return;
    const W = rg.w, H = rg.h, img = A.c.getImageData(rg.x, rg.y, W, H), D = img.data, S0 = new Uint8ClampedArray(D);
    const cx = box.x + box.w / 2 - rg.x, cy = box.y + box.h / 2 - rg.y, R = Math.hypot(box.w, box.h) / 2 || 1;
    const sr = 1 + clamp(+o.lensRed || 0, -100, 100) / 100 * CA, sb = 1 + clamp(+o.lensBlue || 0, -100, 100) / 100 * CA, V = clamp(+o.lensVig || 0, 0, 100) / 100;
    const at = (x, y, c) => { const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0, g = (xx, yy) => S0[(clamp(yy, 0, H - 1) * W + clamp(xx, 0, W - 1)) * 4 + c];
      const t = g(x0, y0) + (g(x0 + 1, y0) - g(x0, y0)) * fx, b = g(x0, y0 + 1) + (g(x0 + 1, y0 + 1) - g(x0, y0 + 1)) * fx; return t + (b - t) * fy; };
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4; if (!S0[i + 3]) continue;
      const dx = x + .5 - cx, dy = y + .5 - cy;
      let r = sr !== 1 ? at(cx + dx * sr - .5, cy + dy * sr - .5, 0) : S0[i], g = S0[i + 1], b = sb !== 1 ? at(cx + dx * sb - .5, cy + dy * sb - .5, 2) : S0[i + 2];
      if (V) { const q = Math.hypot(dx, dy) / R, w = q > .3 ? ((q - .3) / .7) ** 2 : 0, m = 1 + V * 1.2 * Math.min(1.2, w); r *= m; g *= m; b *= m; }
      D[i] = r; D[i + 1] = g; D[i + 2] = b;
    }
    A.c.putImageData(img, rg.x, rg.y);
  }
  (window.BOX_FIXES ||= []).push({ on, apply });

  // the layer's own picture, at most N pixels across, as RGBA
  function pixels(L, N) {
    const src = L.type === 'video' ? videoEl(L) : imageFor(L.p.asset), iw = src?.naturalWidth || src?.videoWidth || src?.width, ih = src?.naturalHeight || src?.videoHeight || src?.height;
    if (!iw || !ih) throw new Error(`${L.name} has not loaded yet`);
    const k = Math.min(1, N / Math.max(iw, ih)), W = Math.max(16, Math.round(iw * k)), H = Math.max(16, Math.round(ih * k)), cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const c = cv.getContext('2d', { willReadFrequently: true }); c.drawImage(src, 0, 0, W, H); return { W, H, d: c.getImageData(0, 0, W, H).data };
  }
  // edge points: thinned strong edges of the picture's light, with which way they face
  function edges(W, H, d, share = .07, most = 7000) {
    let g = new Float32Array(W * H); for (let i = 0; i < W * H; i++) g[i] = d[i * 4] * .3 + d[i * 4 + 1] * .59 + d[i * 4 + 2] * .11;
    // softened first (two small box blurs, each way), so an edge's facing follows its curve and not the pixel grid's steps
    for (let pass = 0; pass < 4; pass++) { const o = new Float32Array(W * H), hz = pass % 2 === 0;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; o[i] = hz ? (g[y * W + Math.max(0, x - 1)] + g[i] + g[y * W + Math.min(W - 1, x + 1)]) / 3 : (g[Math.max(0, y - 1) * W + x] + g[i] + g[Math.min(H - 1, y + 1) * W + x]) / 3; }
      g = o; }
    const gx = new Float32Array(W * H), gy = new Float32Array(W * H), m = new Float32Array(W * H);
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x;
      const a = g[i - W - 1], b = g[i - W], c = g[i - W + 1], e = g[i - 1], f = g[i + 1], p = g[i + W - 1], q = g[i + W], s = g[i + W + 1];
      gx[i] = c + 2 * f + s - a - 2 * e - p; gy[i] = p + 2 * q + s - a - 2 * b - c; m[i] = Math.hypot(gx[i], gy[i]); }
    const sorted = Float32Array.from(m).sort(), cut = Math.max(40, sorted[Math.floor(sorted.length * (1 - share))]), pts = [];
    for (let y = 2; y < H - 2; y++) for (let x = 2; x < W - 2; x++) { const i = y * W + x, v = m[i]; if (v < cut) continue;
      // only the ridge of the edge, across it
      const ux = gx[i] / v, uy = gy[i] / v, ox = Math.round(ux), oy = Math.round(uy); if (v < m[i + oy * W + ox] || v < m[i - oy * W - ox]) continue;
      pts.push([x, y, Math.atan2(gy[i], gx[i])]); }
    const step = Math.max(1, Math.ceil(pts.length / most)); return pts.filter((_, i) => i % step === 0);
  }
  // the lens bend that makes the picture's lines straightest: each candidate bend undone on the edge points, which are
  // then voted into lines (by which way they face and how far from the middle); straight lines gather their votes
  function bendOf(W, H, pts, trace) {
    const cx = W / 2, cy = H / 2, R = Math.hypot(W, H) / 2, RMAX = .7, use = [];
    for (const [x, y, a] of pts) { const dx = (x - cx) / R, dy = (y - cy) / R, r = Math.hypot(dx, dy); if (r > .08 && r <= RMAX) use.push([dx, dy, r, a]); }
    if (use.length < 250) return null;
    const WIN = 2, NT = 180, NR = Math.ceil(2 * 1.5 * R) + 2, acc = new Float32Array(NT * NR);
    const score = kk => { acc.fill(0); let n = 0;
      for (const [dx, dy, rs, a] of use) {
        // the output radius whose bend lands on this point: r (1 + kk r²) = rs
        let r = rs; for (let it = 0; it < 6; it++) { const dv = 1 + 3 * kk * r * r; if (dv < .15) { r = -1; break; } r -= (r * (1 + kk * r * r) - rs) / dv; }
        if (!(r > 0)) continue; const f = r / rs, x = dx * f, y = dy * f;
        // which way the edge faces after the bend: the radial part of its facing scaled by the stretch across
        const ur = (dx * Math.cos(a) + dy * Math.sin(a)) / rs, ut = (-dy * Math.cos(a) + dx * Math.sin(a)) / rs, jr = 1 / (1 + 3 * kk * r * r) * 1, jt = f;
        const nr = ur / jr, nt = ut / jt, ex = (dx * nr - dy * nt) / rs, ey = (dy * nr + dx * nt) / rs; let th = Math.atan2(ey, ex); if (th < 0) th += Math.PI; if (th >= Math.PI) th -= Math.PI;
        const tb = Math.round(th / Math.PI * NT);
        for (let o = -WIN; o <= WIN; o++) { const t = ((tb + o) % NT + NT) % NT, an = t / NT * Math.PI, rho = (x * Math.cos(an) + y * Math.sin(an)) * R, rb = Math.round(rho + NR / 2);
          if (rb >= 0 && rb < NR) acc[t * NR + rb] += 1; }
        n++; }
      if (n < use.length * .97) return 0;
      let s2 = 0, s1 = 0; for (const v of acc) { s1 += v; s2 += v * v; } return s2 / (s1 * s1 || 1); };
    let best = 0, bestS = score(0); const s0 = bestS;
    for (let b = -50; b <= 100; b += 5) { const s = score(b / 100 * .6); if (trace) trace.push([b, +(s / s0).toFixed(4)]); if (s > bestS) { bestS = s; best = b; } }
    for (let b = best - 4; b <= best + 4; b++) { if (b < -50 || b > 100 || b === best) continue; const s = score(b / 100 * .6); if (s > bestS) { bestS = s; best = b; } }
    return { bend: bestS > s0 * 1.04 ? best : 0, gain: bestS / (s0 || 1), points: use.length };
  }
  // how much larger or smaller a colour's picture is than the green's, from its edges against the green's edges
  function fringeOf(W, H, d) {
    const cx = W / 2, cy = H / 2, ch = c => { const a = new Float32Array(W * H); for (let i = 0; i < W * H; i++) a[i] = d[i * 4 + c]; return a; };
    const G = ch(1), Rc = ch(0), Bc = ch(2), smp = (A, x, y) => { const x0 = Math.floor(x), y0 = Math.floor(y); if (x0 < 0 || y0 < 0 || x0 >= W - 1 || y0 >= H - 1) return NaN;
      const fx = x - x0, fy = y - y0, i = y0 * W + x0, t = A[i] + (A[i + 1] - A[i]) * fx, b = A[i + W] + (A[i + W + 1] - A[i + W]) * fx; return t + (b - t) * fy; };
    // the strong green edges away from the middle, where fringes show
    const pts = []; const Rr = Math.hypot(W, H) / 2;
    for (let y = 2; y < H - 2; y += 1) for (let x = 2; x < W - 2; x += 1) { const i = y * W + x, gx = G[i + 1] - G[i - 1], gy = G[i + W] - G[i - W], m = Math.hypot(gx, gy);
      if (m > 60 && Math.hypot(x - cx, y - cy) > Rr * .35) pts.push([x, y, gx, gy]); }
    if (pts.length < 200) return null;
    const step = Math.max(1, Math.ceil(pts.length / 40000)), P = pts.filter((_, i) => i % step === 0);
    const corr = (A, s) => { let ab = 0, aa = 0, bb = 0;
      for (const [x, y, gx, gy] of P) { const X = cx + (x - cx) * s, Y = cy + (y - cy) * s, ax = smp(A, X + 1, Y) - smp(A, X - 1, Y), ay = smp(A, X, Y + 1) - smp(A, X, Y - 1); if (ax !== ax || ay !== ay) continue;
        ab += ax * gx + ay * gy; aa += ax * ax + ay * ay; bb += gx * gx + gy * gy; }
      return ab / Math.sqrt(aa * bb || 1); };
    const find = A => { let best = 0, bv = corr(A, 1); const c0 = bv;
      for (let v = -100; v <= 100; v += 5) { const c = corr(A, 1 + v / 100 * CA); if (c > bv) { bv = c; best = v; } }
      for (let v = best - 4; v <= best + 4; v++) { if (v < -100 || v > 100 || v === best) continue; const c = corr(A, 1 + v / 100 * CA); if (c > bv) { bv = c; best = v; } }
      return bv > c0 + .002 ? best : 0; };
    return { red: find(Rc), blue: find(Bc) };
  }
  function fix(L, opts = {}) {
    if (L?.type !== 'image' && L?.type !== 'video') throw new Error('Pick a picture or a clip');
    const { W, H, d } = pixels(L, 1200), out = { layer: L.id };
    const small = pixels(L, 480), bend = opts.bend === false ? null : bendOf(small.W, small.H, edges(small.W, small.H, small.d));
    const fr = opts.fringe === false ? null : fringeOf(W, H, d);
    if (bend) { if (bend.bend || !+L.p.lensBend) L.p.lensBend = bend.bend; out.bend = L.p.lensBend; out.straighter = +((bend.gain - 1) * 100).toFixed(1); }
    else if (opts.bend !== false) out.bend_note = 'No long straight lines to go by, so the bend is as it was';
    if (fr) { L.p.lensRed = fr.red; L.p.lensBlue = fr.blue; out.red = fr.red; out.blue = fr.blue; }
    if (opts.corners != null) L.p.lensVig = clamp(+opts.corners || 0, 0, 100);
    out.corners = +L.p.lensVig || 0;
    commit(); refresh(true); return out;
  }
  (window.LAYER_MENU ||= []).push(L => L && (L.type === 'image' || L.type === 'video') ? [{ label: 'Fix the lens by itself', act: () => { try { const r = fix(L);
    status([r.bend != null ? (r.bend ? `Lens bend ${r.bend}` : 'No lens bend found') : r.bend_note, r.red != null && (r.red || r.blue) ? 'colour fringes taken out' : 'no colour fringes found'].join(', ')); } catch (e) { status(e.message); } } }] : []);
  Object.assign(LIVE.ops, {
    fix_lens: a => {
      const L = S.layers.find(l => String(l.id) === String(a?.layer) || l.name === a?.layer); if (!L) throw new Error(`No layer ${JSON.stringify(a?.layer)}`);
      if (a.corners != null && !(+a.corners >= 0 && +a.corners <= 100)) throw new Error('corners is 0 to 100');
      return { ok: true, ...fix(L, { bend: a.bend !== false, fringe: a.fringe !== false, corners: a.corners }) };
    },
  });
  return { apply, edges, bendOf, fringeOf, fix };
})();
