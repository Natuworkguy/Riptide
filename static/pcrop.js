// Perspective crop: a picture or clip cut down to a slanted rectangle in it and squared up, as a sign, a painting, a
// screen or a page shot from one side comes out flat and straight on. Run Crop by four corners (perspective) on a
// picture or clip: the whole picture shows with four corners on it; drag them onto the thing's corners (Find the
// corners puts them there for you when its edges stand out), then Crop. The layer becomes that thing, as wide and
// tall as its sides on average, at the same scale; run it again to move the corners, or Remove the four-corner crop.
// Crop, straighten and healing work on the result. Kept in pictures, video, SVG and decks as drawn. Agents use
// perspective_crop.
const PCrop = (() => {
  Object.assign(DEFAULTS, { pq: null });
  const can = L => L && (L.type === 'image' || L.type === 'video');
  const valid = q => Array.isArray(q) && q.length === 8 && q.every(v => Number.isFinite(+v));
  const pts = q => [[q[0], q[1]], [q[2], q[3]], [q[4], q[5]], [q[6], q[7]]];
  const sizeOf = img => [img.videoWidth || img.naturalWidth || img.width, img.videoHeight || img.naturalHeight || img.height];
  const srcOf = (L, t = time) => L.type === 'image' ? imageFor(L.p.asset) : L.type === 'video' ? videoFrame(L, t) : null;
  // the thing's own width over height: a rectangle seen in perspective, the camera's middle at the picture's middle,
  // worked back from where its corners land (the camera's focal length comes out with it); null when the corners
  // show too little perspective to tell, or a shape no camera gives
  function ratio(q, sw, sh) {
    const P = pts(q).map(([u, v]) => [u * sw, v * sh, 1]), [m1, m2, m4, m3] = P, u0 = sw / 2, v0 = sh / 2;
    const X = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const k2 = dot(X(m1, m4), m3) / dot(X(m2, m4), m3), k3 = dot(X(m1, m4), m2) / dot(X(m3, m4), m2);
    const n2 = m2.map((v, i) => k2 * v - m1[i]), n3 = m3.map((v, i) => k3 * v - m1[i]);
    if (!isFinite(k2) || !isFinite(k3)) return null;
    // hardly any perspective: the sides themselves
    if (Math.abs(n2[2]) < 1e-6 || Math.abs(n3[2]) < 1e-6) return Math.sqrt((n2[0] ** 2 + n2[1] ** 2) / (n3[0] ** 2 + n3[1] ** 2));
    const f2 = -((n2[0] * n3[0] - (n2[0] * n3[2] + n2[2] * n3[0]) * u0 + n2[2] * n3[2] * u0 * u0) + (n2[1] * n3[1] - (n2[1] * n3[2] + n2[2] * n3[1]) * v0 + n2[2] * n3[2] * v0 * v0)) / (n2[2] * n3[2]);
    if (!(f2 > 0)) return null; const f = Math.sqrt(f2);
    // each side through the inverse of the camera: its length on the thing itself
    const len = n => { const x = (n[0] - u0 * n[2]) / f, y = (n[1] - v0 * n[2]) / f; return x * x + y * y + n[2] * n[2]; };
    const r = Math.sqrt(len(n2) / len(n3)); return isFinite(r) && r > 0 ? r : null;
  }
  // how wide and tall the squared-up thing is, in the picture's pixels: as wide as its sides on average and as tall as
  // its own shape makes that (the sides alone when its shape cannot be told)
  function outSize(q, sw, sh, fixed) {
    const P = pts(q).map(([u, v]) => [u * sw, v * sh]), d = (a, b) => Math.hypot(P[a][0] - P[b][0], P[a][1] - P[b][1]);
    const w = (d(0, 1) + d(3, 2)) / 2, h = (d(0, 3) + d(1, 2)) / 2, side = w / h;
    let r = +fixed > 0 ? +fixed : ratio(q, sw, sh); if (!(r > side / 2.5 && r < side * 2.5)) r = side;
    // the same area the sides give, in the thing's own shape
    const A = w * h; return [Math.sqrt(A * r), Math.sqrt(A / r)];
  }
  // a four-sided shape that does not cross itself and turns one way all round
  function convex(q) {
    const P = pts(q); let sg = 0;
    for (let i = 0; i < 4; i++) { const a = P[i], b = P[(i + 1) % 4], c = P[(i + 2) % 4], z = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]); if (Math.abs(z) < 1e-9) return false; const s = Math.sign(z); if (sg && s !== sg) return false; sg = s; }
    return true;
  }

  // ----- drawing: the thing squared up, in place of the whole picture -----
  const KEEP = new Map(); let tool = null;
  function frame(L, o, img) {
    const q = o.pq?.q; if (!valid(q) || !img || !can(L) || tool?.id === L.id) return null;
    const [sw, sh] = sizeOf(img); if (!sw || !sh) return null;
    const [w0, h0] = outSize(q, sw, sh, o.pq.r), k = Math.min(1, 4096 / Math.max(w0, h0, 1)), W = Math.max(2, Math.round(w0 * k)), Hh = Math.max(2, Math.round(h0 * k));
    const still = L.type === 'image', key = still ? JSON.stringify([L.p.asset, q, W, Hh, img.src?.length]) : null;
    const was = KEEP.get(L.id); if (still && was?.key === key) return was.cv;
    const out = (!still && was?.cv) || document.createElement('canvas'); if (out.width !== W || out.height !== Hh) { out.width = W; out.height = Hh; }
    const r = Upright.warp(img, Upright.homography(pts(q)), W, Hh, out); KEEP.set(L.id, { key, cv: out }); return r;
  }
  // first in line, so the other repairs work on what is kept
  (window.FRAME_FIXES ||= []).unshift(frame);

  // ----- Find the corners: the strongest four straight edges that close round a large part of the picture -----
  function find(img) {
    const [sw, sh] = sizeOf(img), k = Math.min(1, 420 / Math.max(sw, sh)), w = Math.max(24, Math.round(sw * k)), h = Math.max(24, Math.round(sh * k));
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h).data, Y = new Float32Array(w * h);
    for (let i = 0; i < Y.length; i++) Y[i] = d[i * 4] * .299 + d[i * 4 + 1] * .587 + d[i * 4 + 2] * .114;
    const M = new Float32Array(w * h), A = new Float32Array(w * h); let sum = 0, n = 0;
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x;
      const gx = (Y[i - w + 1] + 2 * Y[i + 1] + Y[i + w + 1]) - (Y[i - w - 1] + 2 * Y[i - 1] + Y[i + w - 1]), gy = (Y[i + w - 1] + 2 * Y[i + w] + Y[i + w + 1]) - (Y[i - w - 1] + 2 * Y[i - w] + Y[i - w + 1]);
      M[i] = Math.hypot(gx, gy); A[i] = Math.atan2(gy, gx); sum += M[i]; n++; }
    const mean = sum / n; let sd = 0; for (let i = 0; i < M.length; i++) sd += (M[i] - mean) ** 2; sd = Math.sqrt(sd / n); const thr = Math.max(40, mean + sd);
    // straight lines by vote: each strong edge votes for the lines through it that run across its gradient
    const NT = 180, diag = Math.ceil(Math.hypot(w, h)), NR = diag * 2 + 1, V = new Float32Array(NT * NR), cs = [], sn = [];
    for (let t = 0; t < NT; t++) { cs.push(Math.cos(t * Math.PI / NT)); sn.push(Math.sin(t * Math.PI / NT)); }
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; if (M[i] < thr) continue;
      let a = A[i]; if (a < 0) a += Math.PI; const t0 = Math.round(a / Math.PI * NT);
      for (let dt = -6; dt <= 6; dt++) { const t = ((t0 + dt) % NT + NT) % NT, r = Math.round(x * cs[t] + y * sn[t]) + diag; V[t * NR + r] += M[i]; } }
    // the strongest lines, each a little apart from the others
    const lines = [], used = new Uint8Array(NT * NR);
    const order = [...V.keys()].filter(i => V[i] > 0).sort((a, b) => V[b] - V[a]).slice(0, 4000);
    for (const i of order) { if (lines.length >= 24) break; if (used[i]) continue; const t = Math.floor(i / NR), r = i % NR - diag;
      lines.push({ t: t * Math.PI / NT, r, v: V[i] });
      for (let dt = -5; dt <= 5; dt++) for (let dr = -10; dr <= 10; dr++) { const tt = t + dt, rr = i % NR + dr; let T = tt, R = rr; if (T < 0) { T += NT; R = NR - 1 - R; } if (T >= NT) { T -= NT; R = NR - 1 - R; } if (R >= 0 && R < NR) used[T * NR + R] = 1; } }
    const cross = (p, q2) => { const D = Math.cos(p.t) * Math.sin(q2.t) - Math.sin(p.t) * Math.cos(q2.t); if (Math.abs(D) < 1e-6) return null; return [(p.r * Math.sin(q2.t) - q2.r * Math.sin(p.t)) / D, (q2.r * Math.cos(p.t) - p.r * Math.cos(q2.t)) / D]; };
    // how much of a side runs along a strong edge
    const along = (a, b) => { const L2 = Math.hypot(b[0] - a[0], b[1] - a[1]), N = Math.max(8, Math.round(L2 / 2)); let on = 0;
      for (let s = 0; s < N; s++) { const f = (s + .5) / N, x = a[0] + (b[0] - a[0]) * f, y = a[1] + (b[1] - a[1]) * f; let best = 0;
        for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) { const X = Math.round(x) + ox, Yy = Math.round(y) + oy; if (X > 0 && Yy > 0 && X < w - 1 && Yy < h - 1) best = Math.max(best, M[Yy * w + X]); }
        if (best >= thr * .8) on++; } return on / N; };
    // two lines each way: the sides near level (left to right) and the sides near upright
    const lev = lines.filter(l => Math.abs(l.t - Math.PI / 2) < Math.PI / 4), upr = lines.filter(l => Math.abs(l.t - Math.PI / 2) >= Math.PI / 4);
    let best = null;
    for (let i = 0; i < lev.length; i++) for (let j = i + 1; j < lev.length; j++) for (let a = 0; a < upr.length; a++) for (let b = a + 1; b < upr.length; b++) {
      const P = [cross(lev[i], upr[a]), cross(lev[i], upr[b]), cross(lev[j], upr[b]), cross(lev[j], upr[a])]; if (P.some(p => !p)) continue;
      if (P.some(([x, y]) => x < -w * .03 || y < -h * .03 || x > w * 1.03 || y > h * 1.03)) continue;
      // in order round: top left first, then clockwise
      const cx = P.reduce((s, p) => s + p[0], 0) / 4, cy = P.reduce((s, p) => s + p[1], 0) / 4;
      P.sort((p, q2) => Math.atan2(p[1] - cy, p[0] - cx) - Math.atan2(q2[1] - cy, q2[0] - cx));
      let s0 = 0; for (let m = 1; m < 4; m++) if (P[m][0] + P[m][1] < P[s0][0] + P[s0][1]) s0 = m; const Q = [0, 1, 2, 3].map(m => P[(s0 + m) % 4]);
      const q = Q.flatMap(([x, y]) => [x / w, y / h]); if (!convex(q)) continue;
      let area = 0; for (let m = 0; m < 4; m++) area += Q[m][0] * Q[(m + 1) % 4][1] - Q[(m + 1) % 4][0] * Q[m][1]; area = Math.abs(area) / 2 / (w * h);
      if (area < .05 || area > .97) continue;
      const sides = [0, 1, 2, 3].map(m => along(Q[m], Q[(m + 1) % 4])), mn = Math.min(...sides), av = sides.reduce((s, v) => s + v, 0) / 4;
      const score = av * Math.sqrt(mn) * Math.pow(area, .35); if (!best || score > best.score) best = { q, score, sides };
    }
    if (!best || Math.min(...best.sides) < .35) throw new Error('No clear four-sided shape stands out in this picture: drag the corners onto it');
    // a border or frame round the thing gives two edges close together: each side goes out to the outer one
    const Q = pts(best.q).map(([u, v]) => [u * w, v * h]), cx = Q.reduce((s, p) => s + p[0], 0) / 4, cy = Q.reduce((s, p) => s + p[1], 0) / 4, ls = [];
    for (let m = 0; m < 4; m++) {
      const a = Q[m], b = Q[(m + 1) % 4], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; let nx = dy / l, ny = -dx / l;
      if (nx * ((a[0] + b[0]) / 2 - cx) + ny * ((a[1] + b[1]) / 2 - cy) < 0) { nx = -nx; ny = -ny; }
      // the side's middle stretch, so a corner's other edge does not count
      const s0 = along(a, b), lim = Math.max(3, Math.round(Math.min(w, h) * .035)); let out = 0;
      const mid = (p, f) => [a[0] + dx * f + nx * p, a[1] + dy * f + ny * p];
      for (let s = 2; s <= lim; s++) { const v = along(mid(s, .1), mid(s, .9)); if (v >= Math.max(.5, s0 * .7)) out = s; }
      ls.push({ p: [a[0] + nx * out, a[1] + ny * out], d: [dx, dy] });
    }
    const meet = (A1, B1) => { const det = A1.d[0] * B1.d[1] - A1.d[1] * B1.d[0]; if (Math.abs(det) < 1e-9) return null; const t2 = ((B1.p[0] - A1.p[0]) * B1.d[1] - (B1.p[1] - A1.p[1]) * B1.d[0]) / det; return [A1.p[0] + A1.d[0] * t2, A1.p[1] + A1.d[1] * t2]; };
    const R = [0, 1, 2, 3].map(m => meet(ls[(m + 3) % 4], ls[m])), q2 = R.every(Boolean) ? R.flatMap(([x, y]) => [x / w, y / h]) : null;
    if (q2 && convex(q2)) best.q = q2;
    // the lines found are a degree apart at best: each side is set exactly on its edge in the full picture
    try { const q3 = refine(img, best.q); if (q3 && convex(q3)) best.q = q3; } catch { /* as found */ }
    return best.q.map(v => Math.round(Math.min(1, Math.max(0, v)) * 10000) / 10000);
  }

  // each side moved, end by end, to where the edge under it is strongest, keeping the change of brightness it crosses
  // (so a border's inner edge, which changes the other way, does not take its place)
  function refine(img, q) {
    const [sw, sh] = sizeOf(img), k = Math.min(1, 1600 / Math.max(sw, sh)), w = Math.max(24, Math.round(sw * k)), h = Math.max(24, Math.round(sh * k));
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h).data, Y = new Float32Array(w * h); for (let i = 0; i < Y.length; i++) Y[i] = d[i * 4] * .299 + d[i * 4 + 1] * .587 + d[i * 4 + 2] * .114;
    const GX = new Float32Array(w * h), GY = new Float32Array(w * h);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x;
      GX[i] = (Y[i - w + 1] + 2 * Y[i + 1] + Y[i + w + 1]) - (Y[i - w - 1] + 2 * Y[i - 1] + Y[i + w - 1]); GY[i] = (Y[i + w - 1] + 2 * Y[i + w] + Y[i + w + 1]) - (Y[i - w - 1] + 2 * Y[i - w] + Y[i - w + 1]); }
    const at = (A, x, y) => { if (x < 1 || y < 1 || x > w - 2 || y > h - 2) return 0; const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0, i = y0 * w + x0; return (A[i] * (1 - fx) + A[i + 1] * fx) * (1 - fy) + (A[i + w] * (1 - fx) + A[i + w + 1] * fx) * fy; };
    const Q = pts(q).map(([u, v]) => [u * w, v * h]), cx = Q.reduce((s, p) => s + p[0], 0) / 4, cy = Q.reduce((s, p) => s + p[1], 0) / 4, R = Math.max(4, Math.round(Math.min(w, h) * .012)), ls = [];
    for (let m = 0; m < 4; m++) {
      const a = Q[m], b = Q[(m + 1) % 4], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; let nx = dy / l, ny = -dx / l;
      if (nx * ((a[0] + b[0]) / 2 - cx) + ny * ((a[1] + b[1]) / 2 - cy) < 0) { nx = -nx; ny = -ny; }
      const N = Math.max(12, Math.round(l / 3));
      const sum = (da, db) => { let s = 0; for (let j = 0; j < N; j++) { const f = .08 + .84 * j / (N - 1), o = da + (db - da) * f, x = a[0] + dx * f + nx * o, y = a[1] + dy * f + ny * o; s += at(GX, x, y) * nx + at(GY, x, y) * ny; } return s; };
      const sg = Math.sign(sum(0, 0)) || 1; let bA = 0, bB = 0, bS = -Infinity;
      for (let da = -R; da <= R; da++) for (let db = -R; db <= R; db++) { const s = sg * sum(da, db); if (s > bS) { bS = s; bA = da; bB = db; } }
      for (const st of [.5, .25, .125]) { const A0 = bA, B0 = bB; for (let ia = -2; ia <= 2; ia++) for (let ib = -2; ib <= 2; ib++) { const s = sg * sum(A0 + ia * st, B0 + ib * st); if (s > bS) { bS = s; bA = A0 + ia * st; bB = B0 + ib * st; } } }
      const p0 = [a[0] + nx * bA, a[1] + ny * bA], p1 = [b[0] + nx * bB, b[1] + ny * bB]; ls.push({ p: p0, d: [p1[0] - p0[0], p1[1] - p0[1]] });
    }
    const meet = (A1, B1) => { const det = A1.d[0] * B1.d[1] - A1.d[1] * B1.d[0]; if (Math.abs(det) < 1e-9) return null; const t2 = ((B1.p[0] - A1.p[0]) * B1.d[1] - (B1.p[1] - A1.p[1]) * B1.d[0]) / det; return [A1.p[0] + A1.d[0] * t2, A1.p[1] + A1.d[1] * t2]; };
    const P = [0, 1, 2, 3].map(m => meet(ls[(m + 3) % 4], ls[m])); if (!P.every(Boolean)) return null;
    return P.flatMap(([x, y]) => [x / w, y / h]);
  }

  // ----- setting it: the layer as wide and tall as the thing, at the scale it had -----
  function set(L, q, fixed) {
    if (!can(L)) throw new Error(`${L.name} is not a picture or a clip`);
    if (L.keys.w?.length || L.keys.h?.length) throw new Error(`${L.name}'s size is keyed; take the keys off its width and height first`);
    q = q.map(Number); if (!valid(q)) throw new Error('corners: four [x, y] pairs, each 0 to 1 across and down the picture, top left first and then clockwise');
    if (!convex(q)) throw new Error('the four corners cross over: put them top left, top right, bottom right, bottom left');
    const img = srcOf(L); if (!img) throw new Error(`${L.name} has not loaded yet`); const [sw, sh] = sizeOf(img); if (!sw || !sh) throw new Error(`${L.name} has not loaded yet`);
    const box = L.p.pq ? { w: L.p.pq.w, h: L.p.pq.h } : { w: L.p.w, h: L.p.h }, [w0, h0] = outSize(q, sw, sh, fixed), s = Math.sqrt(box.w / sw * box.h / sh);
    L.p.pq = { q: q.map(v => Math.round(v * 10000) / 10000), w: box.w, h: box.h, ...(+fixed > 0 ? { r: +fixed } : {}) }; L.p.w = Math.max(1, Math.round(w0 * s)); L.p.h = Math.max(1, Math.round(h0 * s));
    KEEP.delete(L.id); return { w: L.p.w, h: L.p.h };
  }
  function remove(L) { if (!L.p.pq) return false; L.p.w = L.p.pq.w; L.p.h = L.p.pq.h; L.p.pq = null; KEEP.delete(L.id); return true; }

  // ----- the four corners on the canvas -----
  const stage = document.getElementById('stage');
  const over = Object.assign(document.createElement('canvas'), { id: 'pqover', hidden: true }); stage.append(over);
  const bar = Object.assign(document.createElement('div'), { id: 'pqbar', hidden: true });
  bar.innerHTML = `<span class="pqt">Four corners</span><button class="tb small" data-pq="find">Find the corners</button><button class="tb small" data-pq="cancel">Cancel</button><button class="tb small primary" data-pq="crop">Crop</button>`;
  stage.append(bar);
  document.head.append(Object.assign(document.createElement('style'), { textContent: `#pqover{position:absolute;pointer-events:none;z-index:5}#pqover[hidden],#pqbar[hidden]{display:none}
    #pqbar{position:absolute;left:12px;top:12px;z-index:6;display:flex;align-items:center;gap:8px;padding:8px 10px;border-radius:10px;background:var(--panel,#1d1d1f);border:1px solid var(--line,#333);box-shadow:0 4px 16px rgba(0,0,0,.35)}
    #pqbar .pqt{font-size:12px;opacity:.75;margin-right:4px}` }));
  const layerOf = () => tool && S.layers.find(l => l.id === tool.id) || null;
  const mat = L => Puppet.mat(L, time);
  // a corner (a fraction of the picture) in the layer's own space and on the canvas, and back
  const local = (L, u, v) => [(u - .5) * L.p.w, (v - .5) * L.p.h];
  const toScreen = (L, u, v) => { const [x, y] = local(L, u, v), q = mat(L).transformPoint({ x, y }); return [q.x, q.y]; };
  const fromScreen = (L, sx, sy) => { const q = mat(L).inverse().transformPoint({ x: sx, y: sy }); return [q.x / L.p.w + .5, q.y / L.p.h + .5]; };
  function placeOver() {
    const r = cv.getBoundingClientRect(), sr = stage.getBoundingClientRect(), dpr = devicePixelRatio || 1;
    Object.assign(over.style, { left: r.left - sr.left + 'px', top: r.top - sr.top + 'px', width: r.width + 'px', height: r.height + 'px' });
    const w = Math.round(r.width * dpr), h = Math.round(r.height * dpr); if (over.width !== w || over.height !== h) { over.width = w; over.height = h; }
    Object.assign(bar.style, { left: r.left - sr.left + 12 + 'px', top: r.top - sr.top + 12 + 'px' });
  }
  function paintOver() {
    const g = over.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, over.width, over.height);
    const L = layerOf(); if (!L) return; const k = over.width / S.w, d = devicePixelRatio || 1, q = tool.q;
    const P = pts(q).map(([u, v]) => toScreen(L, u, v)).map(([x, y]) => [x * k, y * k]);
    const box = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([u, v]) => toScreen(L, u, v)).map(([x, y]) => [x * k, y * k]);
    // what is cut away, dimmed
    g.beginPath(); box.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); P.slice().reverse().forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath();
    g.fillStyle = 'rgba(0,0,0,.5)'; g.fill('evenodd');
    // the kept part's outline, and a grid through it in perspective to line up with the thing's own lines
    const H = Upright.homography(pts(q)), at = (a, b) => { const [u, v] = Upright.apply(H, a, b), [x, y] = toScreen(L, u, v); return [x * k, y * k]; };
    g.lineWidth = 1 * d; g.strokeStyle = 'rgba(255,255,255,.35)';
    for (const f of [1 / 3, 2 / 3]) { g.beginPath(); g.moveTo(...at(f, 0)); for (let s = 1; s <= 12; s++) g.lineTo(...at(f, s / 12)); g.stroke(); g.beginPath(); g.moveTo(...at(0, f)); for (let s = 1; s <= 12; s++) g.lineTo(...at(s / 12, f)); g.stroke(); }
    g.strokeStyle = 'rgba(255,255,255,.95)'; g.beginPath(); P.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); g.stroke();
    P.forEach(([x, y], i) => { const hot = tool.drag?.i === i; g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(x - (hot ? 7 : 6) * d, y - (hot ? 7 : 6) * d, (hot ? 14 : 12) * d, (hot ? 14 : 12) * d); g.fillStyle = '#ffffff'; g.fillRect(x - 4 * d, y - 4 * d, 8 * d, 8 * d); });
  }
  const rendered = render;
  // eslint-disable-next-line no-global-assign
  render = function (...a) { if (tool && (!layerOf() || sel !== tool.id)) end(false); const r = rendered.apply(this, a); if (tool) { placeOver(); paintOver(); } return r; };
  function enter(L) {
    if (!can(L)) return status('Crop by four corners works on a picture or a clip');
    if (L.locked) return status(`${L.name} is locked`);
    if (L.keys.w?.length || L.keys.h?.length) return status(`${L.name}'s size is keyed; take the keys off its width and height first`);
    if (Puppet.tool) Puppet.end(true);
    if (typeof Pixels !== 'undefined') Pixels.end(true);
    // the whole picture shows while the corners are set, in its own shape
    const was = { w: L.p.w, h: L.p.h }; if (L.p.pq) { L.p.w = L.p.pq.w; L.p.h = L.p.pq.h; }
    tool = { id: L.id, q: L.p.pq?.q ? [...L.p.pq.q] : [.1, .1, .9, .1, .9, .9, .1, .9], was, drag: null };
    over.hidden = false; bar.hidden = false; refresh(true, false); placeOver(); paintOver();
    status('Four corners: drag each onto a corner of the thing to keep (Find the corners does it for you), then Crop or Enter. Esc to cancel');
  }
  // done: Crop keeps the corners, anything else puts the layer back as it was
  function end(keep) {
    if (!tool) return; const L = layerOf(), T = tool; tool = null; over.hidden = true; bar.hidden = true;
    if (!L) return;
    if (keep) { try { if (L.p.pq) { L.p.w = T.was.w; L.p.h = T.was.h; } const r = set(L, T.q, L.p.pq?.r); refresh(true); status(`${L.name} cut to its four corners and squared up: ${r.w} by ${r.h}`); } catch (e) { L.p.w = T.was.w; L.p.h = T.was.h; refresh(true, false); status(e.message); } }
    else { L.p.w = T.was.w; L.p.h = T.was.h; refresh(true, false); }
  }
  const near = (L, sx, sy) => { const k = cv.getBoundingClientRect().width / S.w; let best = -1, bd = 14 / k; pts(tool.q).forEach(([u, v], i) => { const [px, py] = toScreen(L, u, v), dd = Math.hypot(px - sx, py - sy); if (dd < bd) { bd = dd; best = i; } }); return best; };
  cv.addEventListener('pointerdown', e => {
    if (e.button !== 0 || !tool) return; const L = layerOf(); if (!L) return end(false);
    const [sx, sy] = toCanvas(e), i = near(L, sx, sy); e.stopImmediatePropagation(); e.preventDefault(); if (i < 0) return;
    const [u, v] = fromScreen(L, sx, sy); tool.drag = { i, du: tool.q[i * 2] - u, dv: tool.q[i * 2 + 1] - v }; try { cv.setPointerCapture(e.pointerId); } catch {} paintOver();
  }, true);
  cv.addEventListener('pointermove', e => {
    if (!tool?.drag) return; const L = layerOf(); if (!L) return; e.stopImmediatePropagation();
    const [sx, sy] = toCanvas(e), [u, v] = fromScreen(L, sx, sy), d = tool.drag, q = [...tool.q];
    q[d.i * 2] = Math.min(1, Math.max(0, u + d.du)); q[d.i * 2 + 1] = Math.min(1, Math.max(0, v + d.dv)); if (convex(q)) tool.q = q; paintOver();
  }, true);
  cv.addEventListener('pointerup', e => { if (!tool?.drag) return; e.stopImmediatePropagation(); tool.drag = null; paintOver(); }, true);
  addEventListener('keydown', e => {
    if (!tool || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); end(false); status('Four-corner crop cancelled'); }
    else if (e.key === 'Enter') { e.preventDefault(); e.stopImmediatePropagation(); end(true); }
  }, true);
  function findNow() { const L = layerOf(); if (!L) return; try { tool.q = find(srcOf(L)); paintOver(); status('Corners found: check them, then Crop'); } catch (e) { status(e.message); } }
  bar.addEventListener('click', e => { const b = e.target.closest('[data-pq]'); if (!b) return; e.stopPropagation(); const w = b.dataset.pq; if (w === 'find') findNow(); else if (w === 'crop') end(true); else { end(false); status('Four-corner crop cancelled'); } });

  // ----- the menu, the palette and agents -----
  (window.LAYER_MENU ||= []).push(L => !can(L) ? [] : [{ label: 'Crop by four corners (perspective)', act: () => { setSelection([L.id]); enter(L); } },
    ...(L.p.pq ? [{ label: 'Remove the four-corner crop', act: () => { remove(L); refresh(true); status(`${L.name} shows the whole picture again`); } }] : [])]);
  COMMANDS.push({ group: 'Layer', label: 'Crop by four corners (perspective)', keys: [], run: () => tool ? end(true) : enter(cur()) });
  LIVE.ops.perspective_crop = a => {
    const L = find2(a); if (!can(L)) throw new Error(`${L.name} is not a picture or a clip`);
    if (a.reset) { const had = remove(L); refresh(true); return { ok: true, message: had ? `${L.name} shows the whole picture again` : `${L.name} had no four-corner crop`, w: L.p.w, h: L.p.h }; }
    let q;
    if (a.corners != null) { const c = a.corners; q = (Array.isArray(c[0]) ? c.flat() : c).map(Number);
      // corners in the picture's pixels are taken as such
      const img = srcOf(L), [sw, sh] = img ? sizeOf(img) : [0, 0]; if (q.some(v => v > 1.0001) && sw) q = q.map((v, i) => v / (i % 2 ? sh : sw)); }
    else { const img = srcOf(L); if (!img) throw new Error(`${L.name} has not loaded yet`); if (L.p.pq) { /* found on the whole picture */ } q = find(img); }
    if (a.ratio != null && !(+a.ratio > 0)) throw new Error('ratio is the thing\'s width over its height, above 0 (1.5 for 3 by 2)');
    const r = set(L, q, a.ratio); refresh(true);
    return { ok: true, layer: L.id, corners: pts(L.p.pq.q), w: r.w, h: r.h, ratio: Math.round(r.w / r.h * 1000) / 1000, message: `${L.name} cut to its four corners and squared up: ${r.w} by ${r.h}` };
  };
  const find2 = a => { const v = a.layer ?? a.id ?? sel; const L = S.layers.find(l => l.id === +v) || S.layers.find(l => l.name === String(v)); if (!L) throw new Error(`No layer ${v}`); return L; };
  return { frame, find, set, remove, enter, end, outSize, get tool() { return tool ? { id: tool.id, q: [...tool.q] } : null; }, set q(v) { if (tool) { tool.q = v; paintOver(); } } };
})();
