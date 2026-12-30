// Take out blur (shake reduction): a photo blurred by the camera moving in a straight line while the shutter was
// open, or by a lens out of focus, made sharp again by undoing that blur, not only by sharpening its edges. Right-click
// a picture, Take out blur…: pick Shake (Find reads which way it moved and how far from the picture itself, or set
// them) or Out of focus (how big the blur is), and how strong; Try it shows a part of the picture before and after.
// The result is a new picture in place of the old one, in one step of undo. Agents use deblur_picture.
//
// How: the blur is a known shape (a short line, or a disk); the sharp picture is the one that, blurred by it, gives
// the picture we have, while its edges stay clean. That is solved in tiles, each by fast Fourier transforms: the
// brightness by half-quadratic splitting with a total variation prior (edges kept, ringing and noise held down), the
// colour by a one-step regularised inverse. Which way and how far a shake went is read as in Yitzhaky and Kopeika:
// the picture changes least along the move, and its change along the move echoes back, with the opposite sign, one
// move-length later.
const Deblur = (() => {
  // ----- fast Fourier transform, radix 2, in place on (re, im) at off with stride -----
  const PLANS = new Map();
  function plan(n) {
    let p = PLANS.get(n); if (p) return p;
    const rev = new Uint32Array(n), bits = Math.log2(n); for (let i = 0; i < n; i++) { let r = 0; for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b); rev[i] = r; }
    const cs = new Float64Array(n / 2), sn = new Float64Array(n / 2); for (let i = 0; i < n / 2; i++) { cs[i] = Math.cos(2 * Math.PI * i / n); sn[i] = Math.sin(2 * Math.PI * i / n); }
    p = { rev, cs, sn }; PLANS.set(n, p); return p;
  }
  function fft1(re, im, off, stride, n, inv) {
    const { rev, cs, sn } = plan(n), sg = inv ? 1 : -1;
    for (let i = 0; i < n; i++) { const j = rev[i]; if (j > i) { const a = off + i * stride, b = off + j * stride; let t = re[a]; re[a] = re[b]; re[b] = t; t = im[a]; im[a] = im[b]; im[b] = t; } }
    for (let size = 2; size <= n; size <<= 1) { const half = size >> 1, step = n / size;
      for (let i = 0; i < n; i += size) for (let j = 0; j < half; j++) {
        const wr = cs[j * step], wi = sg * sn[j * step], a = off + (i + j) * stride, b = a + half * stride;
        const xr = re[b] * wr - im[b] * wi, xi = re[b] * wi + im[b] * wr; re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi; } }
    if (inv) for (let i = 0; i < n; i++) { const a = off + i * stride; re[a] /= n; im[a] /= n; }
  }
  // a T x T picture, rows then columns
  function fft2(re, im, T, inv) { for (let y = 0; y < T; y++) fft1(re, im, y * T, 1, T, inv); for (let x = 0; x < T; x++) fft1(re, im, x, T, T, inv); }

  // ----- the blur's shape, a sum of 1, centred on (0, 0) of a T x T grid (wrapped round) -----
  // shake: a line LENGTH px long at DEG degrees (0 side to side, 90 up and down, as you see it); focus: a disk
  function kernel(o) {
    const pts = [];
    if (o.kind === 'focus') { const r = Math.max(.5, +o.radius), n = Math.ceil(r) + 1, s = 8;
      for (let y = -n; y <= n; y++) for (let x = -n; x <= n; x++) { let c = 0; for (let j = 0; j < s; j++) for (let i = 0; i < s; i++) { const px = x + (i + .5) / s - .5, py = y + (j + .5) / s - .5; if (px * px + py * py <= r * r) c++; } if (c) pts.push([x, y, c]); } }
    else { const L = Math.max(1, +o.length), th = (+o.direction || 0) * Math.PI / 180, ux = Math.cos(th), uy = -Math.sin(th), steps = Math.max(8, Math.round(L * 8)), acc = new Map();
      for (let i = 0; i <= steps; i++) { const t = (i / steps - .5) * L, x = ux * t, y = uy * t, x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
        for (const [xi, yi, w] of [[x0, y0, (1 - fx) * (1 - fy)], [x0 + 1, y0, fx * (1 - fy)], [x0, y0 + 1, (1 - fx) * fy], [x0 + 1, y0 + 1, fx * fy]]) { if (!w) continue; const k = xi + ',' + yi; acc.set(k, (acc.get(k) || 0) + w); } }
      for (const [k, w] of acc) { const [x, y] = k.split(',').map(Number); pts.push([x, y, w]); } }
    const sum = pts.reduce((t, p) => t + p[2], 0); return pts.map(([x, y, w]) => [x, y, w / sum]);
  }
  const reach = o => o.kind === 'focus' ? Math.ceil(+o.radius) + 1 : Math.ceil(+o.length / 2) + 1;

  // the spectra a T x T tile needs: the blur, and the two one-pixel differences
  function spectra(T, pts) {
    const N = T * T, kr = new Float64Array(N), ki = new Float64Array(N), xr = new Float64Array(N), xi = new Float64Array(N), yr = new Float64Array(N), yi = new Float64Array(N);
    for (const [x, y, w] of pts) kr[((y % T + T) % T) * T + ((x % T + T) % T)] += w;
    xr[0] = -1; xr[T - 1] = 1; yr[0] = -1; yr[(T - 1) * T] = 1;
    fft2(kr, ki, T, false); fft2(xr, xi, T, false); fft2(yr, yi, T, false);
    const D = new Float64Array(N), K2 = new Float64Array(N); for (let i = 0; i < N; i++) { D[i] = xr[i] * xr[i] + xi[i] * xi[i] + yr[i] * yr[i] + yi[i] * yi[i]; K2[i] = kr[i] * kr[i] + ki[i] * ki[i]; }
    return { kr, ki, xr, xi, yr, yi, D, K2 };
  }

  // one tile of a channel: Y (T x T, values 0..1) made sharp. TV: half-quadratic splitting; else one regularised step
  function solve(Y, T, P, lam, tv, iters = 8) {
    const N = T * T, Yr = Float64Array.from(Y), Yi = new Float64Array(N); fft2(Yr, Yi, T, false);
    // conj(K) Y, the data part of every step
    const Ar = new Float64Array(N), Ai = new Float64Array(N);
    for (let i = 0; i < N; i++) { Ar[i] = P.kr[i] * Yr[i] + P.ki[i] * Yi[i]; Ai[i] = P.kr[i] * Yi[i] - P.ki[i] * Yr[i]; }
    const xr = new Float64Array(N), xi = new Float64Array(N);
    if (!tv) { const e = 1 / lam; for (let i = 0; i < N; i++) { const d = P.K2[i] + e * P.D[i] + 1e-9; xr[i] = Ar[i] / d; xi[i] = Ai[i] / d; } fft2(xr, xi, T, true); return xr; }
    const x = Float64Array.from(Y), wr = new Float64Array(N), wi = new Float64Array(N), vr = new Float64Array(N), vi = new Float64Array(N);
    let beta = 1;
    for (let it = 0; it < iters; it++, beta *= 2) {
      // the edges of x, shrunk toward 0 by 1/beta (small changes are noise, big ones are edges)
      const s = 1 / beta;
      // (both edge pictures in one transform: across as the real part, down as the imaginary)
      for (let y = 0; y < T; y++) for (let k = 0; k < T; k++) { const i = y * T + k, gx = x[y * T + (k + 1) % T] - x[i], gy = x[((y + 1) % T) * T + k] - x[i];
        wr[i] = gx > s ? gx - s : gx < -s ? gx + s : 0; wi[i] = gy > s ? gy - s : gy < -s ? gy + s : 0; }
      fft2(wr, wi, T, false);
      for (let ky = 0; ky < T; ky++) for (let kx = 0; kx < T; kx++) { const i = ky * T + kx, j = ((T - ky) % T) * T + ((T - kx) % T);
        // the two apart again: X = (Z(k) + conj Z(-k)) / 2, Y = (Z(k) - conj Z(-k)) / 2i
        const ar = (wr[i] + wr[j]) / 2, ai = (wi[i] - wi[j]) / 2, br = (wi[i] + wi[j]) / 2, bi = -(wr[i] - wr[j]) / 2;
        // conj(Dx) Wx + conj(Dy) Wy
        const gr = P.xr[i] * ar + P.xi[i] * ai + P.yr[i] * br + P.yi[i] * bi, gi = P.xr[i] * ai - P.xi[i] * ar + P.yr[i] * bi - P.yi[i] * br;
        const d = lam * P.K2[i] + beta * P.D[i] + 1e-9; vr[i] = (lam * Ar[i] + beta * gr) / d; vi[i] = (lam * Ai[i] + beta * gi) / d; }
      xr.set(vr); xi.set(vi);
      fft2(xr, xi, T, true); x.set(xr);
    }
    return x;
  }

  // a whole channel (w x h, 0..1), tile by tile. Each tile is the part it makes (its core) with a margin of real
  // picture round it, its edge pixels repeated past the picture's own edges; the window's rim is eased into its own
  // blur (wrapped round), so the window wraps round as a blurred picture would and nothing rings in from its edges
  const layout = o => { const R = reach(o), m = Math.max(48, 3 * R + 12); let T = 512; while (T - 2 * m < 192) T *= 2; return { m, T, core: T - 2 * m, E: 2 * R + 4 }; };
  async function channel(C, w, h, o, lam, tv, onTile) {
    const { m, T, core, E } = layout(o), P = spectra(T, kernel(o)), N = T * T;
    const out = new Float64Array(w * h), wt = new Float64Array(w * h), F = 16;
    const cl = (v, n) => v < 0 ? 0 : v >= n ? n - 1 : v;
    const al = new Float64Array(T); for (let i = 0; i < T; i++) { const d = Math.min(i, T - 1 - i); al[i] = d >= E ? 1 : .5 - .5 * Math.cos(Math.PI * d / E); }
    for (let ty = 0; ty < h; ty += core) for (let tx = 0; tx < w; tx += core) {
      const X0 = tx - m, Y0 = ty - m, Y = new Float64Array(N);
      for (let y = 0; y < T; y++) { const sy = cl(Y0 + y, h) * w; for (let x = 0; x < T; x++) Y[y * T + x] = C[sy + cl(X0 + x, w)]; }
      const br = Float64Array.from(Y), bi = new Float64Array(N); fft2(br, bi, T, false);
      for (let i = 0; i < N; i++) { const r = br[i] * P.kr[i] - bi[i] * P.ki[i]; bi[i] = br[i] * P.ki[i] + bi[i] * P.kr[i]; br[i] = r; } fft2(br, bi, T, true);
      for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const a = al[x] * al[y], i = y * T + x; Y[i] = a * Y[i] + (1 - a) * br[i]; }
      const X = solve(Y, T, P, lam, tv);
      // the core, with a short feathered overlap into the next tiles so no seam shows
      for (let y = Math.max(0, ty - F); y < Math.min(h, ty + core + F); y++) { const ay = y < ty ? (y - (ty - F)) / F : y >= ty + core ? (ty + core + F - y) / F : 1;
        for (let x = Math.max(0, tx - F); x < Math.min(w, tx + core + F); x++) { const ax = x < tx ? (x - (tx - F)) / F : x >= tx + core ? (tx + core + F - x) / F : 1, a = Math.max(1e-3, Math.min(ay, ax)), i = y * w + x;
          out[i] += a * X[(y - Y0) * T + (x - X0)]; wt[i] += a; } }
      await onTile?.();
    }
    for (let i = 0; i < out.length; i++) out[i] /= wt[i] || 1;
    return out;
  }
  const tilesOf = (w, h, o) => { const { core } = layout(o); return Math.ceil(w / core) * Math.ceil(h / core); };

  // ----- the picture: brightness solved with clean edges, colour by one step -----
  // how hard the blur is undone: against the picture's own noise (read from the finest diagonal detail, which a blurred
  // picture has almost only from noise), more for a clean picture, less for a grainy one
  const STRENGTH = { gentle: .4, normal: 1, strong: 2 };
  function noiseOf(Y, w, h) { const v = []; for (let y = 0; y + 1 < h; y += 2) for (let x = 0; x + 1 < w; x += 2) { const i = y * w + x; v.push(Math.abs(Y[i] - Y[i + 1] - Y[i + w] + Y[i + w + 1]) / 2); }
    v.sort((a, b) => a - b); return Math.max(.3 / 255, (v[v.length >> 1] || 0) / .6745); }
  async function sharpen(data, w, h, o, progress) {
    const n = w * h, Yc = new Float64Array(n), Cb = new Float64Array(n), Cr = new Float64Array(n);
    for (let i = 0; i < n; i++) { const r = data[i * 4] / 255, g = data[i * 4 + 1] / 255, b = data[i * 4 + 2] / 255; Yc[i] = .299 * r + .587 * g + .114 * b; Cb[i] = b - Yc[i]; Cr[i] = r - Yc[i]; }
    const sig = noiseOf(Yc, w, h), lam = Math.max(100, Math.min(20000, .05 / (sig * sig) * (STRENGTH[o.strength] ?? (+o.strength || 1)))), tiles = tilesOf(w, h, o) * 3; let done = 0;
    const tick = async () => { progress?.(++done / tiles); await new Promise(r => setTimeout(r, 0)); };
    const Y = await channel(Yc, w, h, o, lam, true, tick), B = await channel(Cb, w, h, o, lam * .04, false, tick), R = await channel(Cr, w, h, o, lam * .04, false, tick);
    const out = new Uint8ClampedArray(data.length);
    for (let i = 0; i < n; i++) { const r = R[i] + Y[i], b = B[i] + Y[i], g = (Y[i] - .299 * r - .114 * b) / .587; out[i * 4] = r * 255 + .5; out[i * 4 + 1] = g * 255 + .5; out[i * 4 + 2] = b * 255 + .5; out[i * 4 + 3] = data[i * 4 + 3]; }
    return out;
  }

  // ----- which way a shake went and how far, from the picture -----
  // Along the move, the picture's change from one pixel to the next is the sharp picture's, twice: once where the
  // blur starts and once, the other way round, where it ends, one move-length (plus the pixel) further on. So along
  // the right direction that change echoes back negative, and deeper than along any other: the direction is the one
  // with the deepest echo, the length where it is. Found coarse on a small copy, then finer on a bigger one.
  function brightness(data, w, h, most) {
    const k = Math.min(1, most / Math.max(w, h)), W = Math.max(16, Math.round(w * k)), H = Math.max(16, Math.round(h * k)), c = document.createElement('canvas'); c.width = W; c.height = H;
    const s2 = document.createElement('canvas'); s2.width = w; s2.height = h; s2.getContext('2d').putImageData(new ImageData(data, w, h), 0, 0);
    const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(s2, 0, 0, W, H); const d = g.getImageData(0, 0, W, H).data, I = new Float32Array(W * H);
    for (let i = 0; i < W * H; i++) I[i] = .299 * d[i * 4] + .587 * d[i * 4 + 1] + .114 * d[i * 4 + 2];
    return { I, W, H, k };
  }
  // the echo along direction DEG for shifts S0..S1: each shift's correlation against no shift
  function echo(B, deg, s0, s1, samples = 50000) {
    const { I, W, H } = B, th = deg * Math.PI / 180, ux = Math.cos(th), uy = -Math.sin(th);
    const bil = (A, x, y) => { x = Math.max(0, Math.min(W - 1.001, x)); y = Math.max(0, Math.min(H - 1.001, y)); const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0, i = y0 * W + x0; return A[i] * (1 - fx) * (1 - fy) + A[i + 1] * fx * (1 - fy) + A[i + W] * (1 - fx) * fy + A[i + W + 1] * fx * fy; };
    const Dg = new Float32Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) Dg[y * W + x] = bil(I, x + ux, y + uy) - I[y * W + x];
    const P = s1 + 2, step = Math.max(1, Math.round(Math.sqrt((W - 2 * P) * (H - 2 * P) / samples))), xs = [], ys = [];
    for (let y = P; y < H - P; y += step) for (let x = P; x < W - P; x += step) { xs.push(x); ys.push(y); }
    let r0 = 0; for (let j = 0; j < xs.length; j++) { const v = Dg[ys[j] * W + xs[j]]; r0 += v * v; }
    const R = []; for (let s3 = s0; s3 <= s1; s3++) { let t = 0; for (let j = 0; j < xs.length; j++) t += Dg[ys[j] * W + xs[j]] * bil(Dg, xs[j] + ux * s3, ys[j] + uy * s3); R.push(r0 ? t / r0 : 0); }
    return R;
  }
  function find(data, w, h) {
    // coarse: every 3 degrees on a copy at no more than 500 px a side; each direction's deepest echo
    const A = brightness(data, w, h, 500), mostA = Math.max(6, Math.min(48, Math.floor(Math.min(A.W, A.H) / 8))), per = [];
    for (let a = 0; a < 180; a += 3) { const R = echo(A, a, 2, mostA, 25000); let v = 0, s3 = 2; R.forEach((r, i) => { if (r < v) { v = r; s3 = i + 2; } }); per.push({ deg: a, v, s: s3 }); }
    // the few deepest directions (each deeper than its neighbours), each checked closer on a copy at no more than 1200
    // px: a pattern in the picture itself can echo nearly as deep on the small copy, never as sharply on the big one
    const n = per.length, cands = per.filter((q, i) => q.v <= per[(i + 1) % n].v && q.v <= per[(i + n - 1) % n].v).sort((a, b) => a.v - b.v).slice(0, 4);
    const B = brightness(data, w, h, 1200), f = B.k / A.k, top = Math.floor(Math.min(B.W, B.H) / 6);
    const look = (deg, sc) => { const lo = Math.max(2, Math.round(sc - 2 * f - 3)), hi = Math.min(top, Math.round(sc + 2 * f + 3)), R = echo(B, deg, lo - 1, hi + 1, 60000); let best = null;
      for (let i = 1; i < R.length - 1; i++) if (!best || R[i] < best.v) best = { v: R[i], deg, s: lo - 1 + i, R, i }; return best; };
    let fine = null;
    for (const c of cands) for (let a = c.deg - 3; a <= c.deg + 3; a += 1) { const r = look(a, (c.s - 1) * f + 1); if (r && (!fine || r.v < fine.v)) fine = r; }
    for (let a = fine.deg - .75; a <= fine.deg + .75; a += .25) { if (a === fine.deg) continue; const r = look(a, fine.s); if (r && r.v < fine.v) fine = r; }
    let s4 = fine.s; { const a0 = fine.R[fine.i - 1], a1 = fine.R[fine.i], a2 = fine.R[fine.i + 1], den = a0 - 2 * a1 + a2; if (den > 0) s4 += Math.max(-.5, Math.min(.5, .5 * (a0 - a2) / den)); }
    const dir = ((fine.deg % 180) + 180) % 180, len = Math.max(1, (s4 - 1) / B.k);
    // how sure: a straight shake echoes back about a third as deep as the change itself; an unshaken picture hardly
    return { direction: Math.round(dir * 10) / 10, length: Math.round(len * 10) / 10, sure: Math.round(Math.max(0, Math.min(1, (-fine.v - .08) / .2)) * 100) / 100 };
  }

  // ----- on a layer -----
  const canDo = L => L?.type === 'image' && !!L.p.asset && !S.assets[L.p.asset]?.kind;
  const sizeOf = im => [im.naturalWidth || im.width, im.naturalHeight || im.height];
  async function pixels(L) {
    const im = imageFor(L.p.asset); for (let i = 0; i < 100 && !(im.complete && im.naturalWidth); i++) await new Promise(r => setTimeout(r, 50));
    const [w, h] = sizeOf(im); if (!w) throw new Error(`${L.name}'s picture is still loading`);
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.drawImage(im, 0, 0); return { data: g.getImageData(0, 0, w, h).data, w, h };
  }
  const check = o => { o.kind = o.kind === 'focus' ? 'focus' : 'shake';
    if (o.kind === 'focus') { o.radius = +o.radius; if (!(o.radius >= .5 && o.radius <= 60)) throw new Error('radius: how big the blur is, 0.5 to 60 px'); }
    else { o.length = +o.length; o.direction = +o.direction || 0; if (!(o.length >= 1 && o.length <= 160)) throw new Error('length: how far the camera moved, 1 to 160 px'); }
    return o; };
  async function deblurLayer(L, o, say = status) {
    if (!canDo(L)) throw new Error('Pick a picture layer');
    const { data, w, h } = await pixels(L); if (w * h > 40e6) throw new Error(`${w} × ${h} px is more than this can do here (40 million pixels)`);
    if (o.kind !== 'focus' && (o.length == null || o.direction == null)) { const f = find(data, w, h); o = { ...f, ...Object.fromEntries(Object.entries(o).filter(([, v]) => v != null)) }; }
    check(o); const t0 = performance.now();
    const out = await sharpen(data, w, h, o, f => say(`Taking out the blur on ${L.name}… ${Math.round(f * 100)}%`));
    const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').putImageData(new ImageData(out, w, h), 0, 0);
    const blob = await new Promise(r => c.toBlob(r, 'image/png')), base = String(S.assets[L.p.asset]?.name || L.name).replace(/\.[a-z0-9]+$/i, '');
    const [id] = await addAssets([new File([blob], `${base} (sharpened).png`, { type: 'image/png' })]);
    L.p.asset = id; commit(); refresh();
    const what = o.kind === 'focus' ? `out of focus, ${o.radius} px` : `a shake ${o.length} px at ${o.direction}°`, msg = `Took out the blur on ${L.name} (${what})`; say(msg);
    return { ok: true, message: msg, layer: L.id, asset: id, kind: o.kind, ...(o.kind === 'focus' ? { radius: o.radius } : { length: o.length, direction: o.direction }), seconds: +((performance.now() - t0) / 1000).toFixed(1) };
  }

  // ----- the window -----
  const esc = s => String(s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
  async function open(L) {
    let P; try { P = await pixels(L); } catch (e) { return status(e.message); }
    const o = { kind: 'shake', direction: 0, length: 10, radius: 4, strength: 'normal' }; let tried = null, busy = false;
    const w = document.createElement('div'); w.className = 'modal-wrap'; document.body.appendChild(w);
    const draw = () => {
      w.innerHTML = `<div class="modal deblur"><h3>Take out blur</h3><p>${esc(L.name)} is made sharp again by undoing the blur, as a new picture in its place.</p>
        <div class="ff"><label>Blur from</label><div class="seg"><button class="tb small${o.kind === 'shake' ? ' on' : ''}" data-k="shake">Shake</button><button class="tb small${o.kind === 'focus' ? ' on' : ''}" data-k="focus">Out of focus</button></div></div>
        ${o.kind === 'shake' ? `<div class="ff"><label>Direction</label><input type="number" data-f="direction" min="0" max="180" step="1" value="${o.direction}"><span class="db-u">degrees</span></div>
        <div class="ff"><label>Length</label><input type="number" data-f="length" min="1" max="160" step="0.5" value="${o.length}"><span class="db-u">px</span><button class="tb small" data-a="find">Find</button></div>`
        : `<div class="ff"><label>Size</label><input type="number" data-f="radius" min="0.5" max="60" step="0.5" value="${o.radius}"><span class="db-u">px</span></div>`}
        <div class="ff"><label>Strength</label><div class="seg">${['gentle', 'normal', 'strong'].map(s => `<button class="tb small${o.strength === s ? ' on' : ''}" data-s="${s}">${s[0].toUpperCase() + s.slice(1)}</button>`).join('')}</div></div>
        ${tried ? `<div class="db-try"><figure><img src="${tried[0]}" alt=""><figcaption>Before</figcaption></figure><figure><img src="${tried[1]}" alt=""><figcaption>After</figcaption></figure></div>` : ''}
        <div class="mbtns"><button class="btn" data-a="try"${busy ? ' disabled' : ''}>Try it</button><span class="db-gap"></span><button class="btn" data-a="cancel">Cancel</button><button class="btn primary" data-a="go"${busy ? ' disabled' : ''}>Take out blur</button></div></div>`;
    };
    draw();
    w.addEventListener('change', e => { const f = e.target.dataset.f; if (f) { o[f] = +e.target.value; tried = null; draw(); } });
    w.addEventListener('click', async e => {
      const b = e.target.closest('button'); if (!b || busy) return; const d = b.dataset;
      if (d.k) { o.kind = d.k; tried = null; return draw(); } if (d.s) { o.strength = d.s; tried = null; return draw(); }
      if (d.a === 'cancel') return w.remove();
      if (d.a === 'find') { busy = true; status('Reading the shake…'); await new Promise(r => setTimeout(r, 20)); const f = find(P.data, P.w, P.h); busy = false; o.direction = f.direction; o.length = f.length; tried = null; draw();
        return status(`The camera moved about ${f.length} px at ${f.direction}°${f.sure < .3 ? ' (not sure: the picture may not be shaken in a straight line)' : ''}`); }
      if (d.a === 'try') { try { check(o); } catch (err) { return status(err.message); } busy = true; draw();
        // a part from the middle, before and after
        const S2 = Math.min(360, P.w, P.h), x0 = (P.w - S2) >> 1, y0 = (P.h - S2) >> 1, part = new Uint8ClampedArray(S2 * S2 * 4);
        for (let y = 0; y < S2; y++) part.set(P.data.subarray(((y0 + y) * P.w + x0) * 4, ((y0 + y) * P.w + x0 + S2) * 4), y * S2 * 4);
        const out = await sharpen(part, S2, S2, { ...o }, f => status(`Trying… ${Math.round(f * 100)}%`)), url = px => { const c = document.createElement('canvas'); c.width = S2; c.height = S2; c.getContext('2d').putImageData(new ImageData(px, S2, S2), 0, 0); return c.toDataURL(); };
        tried = [url(part), url(out)]; busy = false; draw(); return status('Before and after, a part from the middle'); }
      if (d.a === 'go') { try { check(o); } catch (err) { return status(err.message); } w.remove(); try { await deblurLayer(L, { ...o }); } catch (err) { status(err.message); } }
    });
    w.addEventListener('keydown', e => { if (e.key === 'Escape') w.remove(); e.stopPropagation(); }, true);
  }
  (window.LAYER_MENU ||= []).push(L => canDo(L) ? [{ label: 'Take out blur…', act: () => open(L) }] : []);
  COMMANDS.push({ group: 'Image', label: 'Take out blur (shake or out of focus)…', keys: [], run: () => { const L = cur(); if (!canDo(L)) return status('Pick a picture layer'); open(L); } });
  LIVE.ops.deblur_picture = async a => {
    const L = S.layers.find(l => l.id === +a.layer) || S.layers.find(l => l.name === String(a.layer)); if (!L) throw new Error(`No layer ${JSON.stringify(a.layer)}`);
    if (!canDo(L)) throw new Error(`"${L.name}" is not a picture layer`);
    if (a.find_only) { const P = await pixels(L); return { ok: true, layer: L.id, ...find(P.data, P.w, P.h) }; }
    return deblurLayer(L, { kind: a.kind, direction: a.direction, length: a.length, radius: a.radius, strength: a.strength || 'normal' }, () => {});
  };
  return { find, sharpen, kernel, deblurLayer, open, fft2 };
})();
