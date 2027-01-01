// ---------- bands: a watch band worked out from the wrist it goes round ----------
// Everything here is numbers in and numbers out, in millimetres: the arm runs along y, the top of the wrist (where the
// watch sits) faces +z, and x is across. Riptide's band maker (band.js) puts it on the grid.
//
// The wrist is read as slices: how far out the skin is all the way round, at rows across the band's width, pulled tight
// over hollows as a band is. One smooth surface is fitted to that (waves round the wrist, a gentle curve across it), and
// moved out until it clears the skin everywhere by the gap asked for. Being one formula, it has no seams, corners or
// flat spots at all. From each side of the watch a curve leaves square to the case and joins it, matched in place,
// direction and bend, so the band runs from the watch round the wrist and back without a line you could catch a
// highlight on. The band is then drawn out along that: its width, thickness and rounded edges change along it as
// smoothly. The same band is also laid out flat, at the length of its own middle, which is how a soft one is printed.
//
// The ends: a slide-in lug, to the sizes the watch's maker publishes for bands (width, height, the curve that sits flush
// with the case), a tunnel for the pin of a bought adapter, or a tunnel for an ordinary spring bar.
const BandCore = (() => {
  const TAU = Math.PI * 2, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mix = (a, b, f) => a + (b - a) * f;
  // eased from 0 to 1 with no change of direction or bend at either end
  const ease = x => { x = clamp(x, 0, 1); return x * x * x * (x * (x * 6 - 15) + 10); };

  // ----- the watches -----
  // case: across the arm (12 to 6 o'clock), along the arm, thick. lug: how wide its slot is; edge: how far the case's side
  // falls back from the middle, at so many mm along the slot, so the end of a band sits flush with it.
  const WATCHES = {
    s49: { label: '49 mm, slide-in', case: [49, 44, 14.4], lug: 35.66, edge: [[11, .58], [12, .85], [13, 1.2], [14, 1.65], [15, 2.22], [16, 2.85], [17, 3.87]] },
    s46: { label: '46 mm, slide-in', case: [46, 39, 9.7], lug: 35.1, edge: [[11, .4], [12, .63], [13, .96], [14, 1.4], [15, 1.99], [16, 2.77], [17, 3.86], [17.4, 4.43]] },
    s45: { label: '45 mm, slide-in', case: [45, 38, 10.7], lug: 35.12, edge: [[11, .35], [12, .57], [13, .88], [14, 1.32], [15, 1.93], [16, 2.76], [17, 3.95]] },
    s44: { label: '44 mm, slide-in', case: [44, 38, 10.7], lug: 34.92, edge: [[11, .28], [12, .47], [13, .76], [14, 1.18], [15, 1.77], [16, 2.69], [17, 3.79]] },
    s42: { label: '42 mm, slide-in', case: [42, 36, 9.7], lug: 32.8, edge: [[11, .56], [12, .88], [13, 1.33], [14, 1.95], [15, 2.79], [16, 4]] },
    s41: { label: '41 mm, slide-in', case: [41, 35, 10.7], lug: 32.11, edge: [[11, .6], [12, .95], [13, 1.45], [14, 2.15], [15, 3.14]] },
    s40: { label: '40 mm, slide-in', case: [40, 34, 10.7], lug: 32.22, edge: [[11, .43], [12, .74], [13, 1.2], [14, 1.86], [15, 2.81], [16, 4.32]] },
    r20: { label: 'Round, 20 mm bar', case: [40, 40, 11], bar: 20 }, r22: { label: 'Round, 22 mm bar', case: [44, 44, 12], bar: 22 },
  };
  const LUG = { deep: 4.74, high: 3.21, back: 2.85, nose: 1.605 };

  // ----- what can be set: [value, label, least, most, step] -----
  const SIZES = {
    width: [24, 'Width', 8, 40, .5], tail: [21, 'Under wrist', 6, 40, .5], thick: [2.4, 'Thickness', 1, 6, .1], gap: [.6, 'Room', 0, 6, .1],
    edge: [2.6, 'Edge', .3, 8, .1], soft: [2.6, 'Softness', 2, 6, .1], place: [-16, 'Along arm', -60, 25, 1], drop: [18, 'Droop', 0, 60, 1],
    open: [26, 'Opening', 8, 60, 1], pitch: [6.5, 'Spacing', 4, 7, .1], holes: [8, 'Holes', 2, 15, 1], pin: [5, 'Peg', 2.5, 9, .1], slide: [.1, 'Clearance', 0, .4, .02],
    bar: [2.4, 'Pin tunnel', 1, 4, .05],
  };
  const KINDS = { pin: 'Pegs and holes', loop: 'Nothing, it stretches', cuff: 'Open cuff' };
  const ENDS = { lug: 'Printed slide-in', pin: 'Adapter pins', bar: 'Spring bars' };
  const defaults = () => ({ watch: 's46', kind: 'pin', ends: 'lug', ...Object.fromEntries(Object.entries(SIZES).map(([k, [v]]) => [k, v])) });
  function fix(p0 = {}) {
    const p = { ...defaults(), ...p0 }, notes = [];
    if (!WATCHES[p.watch]) p.watch = 's46'; if (!KINDS[p.kind]) p.kind = 'pin'; if (!ENDS[p.ends]) p.ends = 'lug';
    const w = WATCHES[p.watch];
    if (!w.lug && p.ends === 'lug') { p.ends = 'bar'; if (p0.ends === 'lug' && p0.watch) notes.push('A round watch holds its band with spring bars'); }
    for (const [k, [d, label, lo, hi]] of Object.entries(SIZES)) { const v = isFinite(+p[k]) && p[k] !== '' && p[k] != null ? +p[k] : d, c = clamp(v, lo, hi); if (c !== v) notes.push(`${label} held to ${c} mm`); p[k] = c; }
    const most = w.lug ? (p.ends === 'lug' ? w.lug - 1 : 24.8) : w.bar - .4;
    if (p.width > most) { p.width = most; notes.push(`Width held to ${most} mm, what the watch takes`); }
    p.tail = Math.min(p.tail, p.width); p.edge = Math.min(p.edge, p.tail / 2 - .5); p.holes = Math.round(p.holes);
    const room = p.tail - 2 * p.edge - .8; if (p.kind === 'pin' && p.pin > Math.min(room, p.pitch - 1.2)) { p.pin = Math.max(1.5, Math.round(Math.min(room, p.pitch - 1.2) * 10) / 10); notes.push(`Peg held to ${p.pin} mm, so the strap round it stays whole`); }
    p.notes = notes; return p;
  }

  // ----- the wrist, as slices -----
  // MESH: {v: [x, y, z, ...], f: [a, b, c, ...]} in millimetres. The pulled-tight outline at height Y, as [x, z] in order.
  const seen_ = new WeakMap();
  function outline(mesh, y, near) {
    const k = `${y.toFixed(3)}|${near ? near.map(a => a.toFixed(1)) : ''}`; let c = seen_.get(mesh); if (!c) seen_.set(mesh, c = new Map()); if (!c.has(k)) c.set(k, cut_(mesh, y, near)); return c.get(k);
  }
  function cut_(mesh, y, near) {
    const { v, f } = mesh, segs = [];
    for (let i = 0; i < f.length; i += 3) {
      const a = f[i] * 3, b = f[i + 1] * 3, c = f[i + 2] * 3, ya = v[a + 1] - y || 1e-9, yb = v[b + 1] - y || 1e-9, yc = v[c + 1] - y || 1e-9;
      if (ya > 0 === yb > 0 && yb > 0 === yc > 0) continue;
      const cut = []; for (const [p, q, yp, yq] of [[a, b, ya, yb], [b, c, yb, yc], [c, a, yc, ya]]) if (yp > 0 !== yq > 0) { const t = yp / (yp - yq); cut.push([v[p] + (v[q] - v[p]) * t, v[p + 2] + (v[q + 2] - v[p + 2]) * t]); }
      if (cut.length === 2) segs.push(cut);
    }
    if (segs.length < 8) return null;
    // the arm's own outline, where a slice also meets something else: pieces that touch, the one round NEAR (or the biggest)
    const id = new Map(), up = [], key = p => { const k = `${Math.round(p[0] * 50)},${Math.round(p[1] * 50)}`; let n = id.get(k); if (n == null) { n = up.length; up.push(n); id.set(k, n); } return n; };
    const find = x => { while (up[x] !== x) { up[x] = up[up[x]]; x = up[x]; } return x; };
    const ends = segs.map(([p, q]) => { const a = key(p), b = key(q); up[find(a)] = find(b); return a; }), by = new Map();
    segs.forEach((s, i) => { const r = find(ends[i]); (by.get(r) || by.set(r, []).get(r)).push(s[0], s[1]); });
    let best = null, score = -Infinity;
    for (const list of by.values()) { if (list.length < 16) continue; const h = hull(list), m = middle(h), s = near ? round(h) - 6 * Math.hypot(m[0] - near[0], m[1] - near[1]) : round(h); if (s > score) { score = s; best = h; } }
    return best;
  }
  function hull(list) {
    const p = [...list].sort((a, b) => a[0] - b[0] || a[1] - b[1]), half = rows => { const o = []; for (const q of rows) { while (o.length > 1 && (o.at(-1)[0] - o.at(-2)[0]) * (q[1] - o.at(-2)[1]) - (o.at(-1)[1] - o.at(-2)[1]) * (q[0] - o.at(-2)[0]) <= 0) o.pop(); o.push(q); } return o; };
    const a = half(p), b = half(p.reverse()); return [...a.slice(0, -1), ...b.slice(0, -1)];
  }
  const round = h => h.reduce((s, p, i) => { const q = h[(i + 1) % h.length]; return s + Math.hypot(q[0] - p[0], q[1] - p[1]); }, 0);
  function middle(h) { let A = 0, x = 0, z = 0; h.forEach((p, i) => { const q = h[(i + 1) % h.length], c = p[0] * q[1] - q[0] * p[1]; A += c; x += (p[0] + q[0]) * c; z += (p[1] + q[1]) * c; }); return A ? [x / (3 * A), z / (3 * A)] : h[0]; }
  // how far the outline is from O in the direction T
  function reachOf(h, o, t) {
    const dx = Math.cos(t), dz = Math.sin(t); let far = 0;
    for (let i = 0; i < h.length; i++) { const p = h[i], q = h[(i + 1) % h.length], ex = q[0] - p[0], ez = q[1] - p[1], det = ex * dz - ez * dx; if (Math.abs(det) < 1e-12) continue;
      const px = p[0] - o[0], pz = p[1] - o[1], r = (ex * pz - ez * px) / det, u = (dx * pz - dz * px) / det; if (u >= -1e-9 && u <= 1 + 1e-9 && r > far) far = r; }
    return far;
  }
  // a wrist from its girth alone, when there is no scan: a rounded oval, a third wider than it is deep, widening up the arm
  function plain(girth) {
    const k = 1.32, b = girth / (Math.PI * (3 * (1 + k) - Math.sqrt((3 + k) * (1 + 3 * k)))), v = [], f = [], n = 96, rows = 41;
    for (let j = 0; j < rows; j++) { const y = -80 + j * 4, g = 1 + Math.max(0, -y) * .0016 + Math.max(0, y) * .004; for (let i = 0; i < n; i++) { const t = i / n * TAU, c = Math.cos(t), s = Math.sin(t), e = 2 / 2.25; v.push(Math.sign(c) * Math.abs(c) ** e * b * k * g, y, Math.sign(s) * Math.abs(s) ** e * b * g); } }
    let h = []; for (let i = 0; i < n; i++) h.push([v[(20 * n + i) * 3], v[(20 * n + i) * 3 + 2]]); const s = girth / round(hull(h));
    for (let i = 0; i < v.length; i += 3) { v[i] *= s; v[i + 2] *= s; }
    for (let j = 0; j + 1 < rows; j++) for (let i = 0; i < n; i++) { const a = j * n + i, b2 = j * n + (i + 1) % n; f.push(a, a + n, b2, b2, a + n, b2 + n); }
    return { mesh: { v, f }, wrist: 0 };
  }

  // ----- the smooth surface round it -----
  const WAVES = 8, ACROSS = 3, NC = 2 * WAVES + 1;
  function basis(t, u, out, d = 0) {
    // the waves (or their first or second change with the angle), times 1, u, u^2 across
    for (let k = 0, n = 0; k < ACROSS; k++) { const a = u ** k; out[n++] = d ? 0 : a; for (let w = 1; w <= WAVES; w++) { const c = Math.cos(w * t), s = Math.sin(w * t); if (d === 0) { out[n++] = a * c; out[n++] = a * s; } else if (d === 1) { out[n++] = -a * w * s; out[n++] = a * w * c; } else { out[n++] = -a * w * w * c; out[n++] = -a * w * w * s; } } }
    return out;
  }
  function solve(A, b, n) {
    for (let i = 0; i < n; i++) { for (let j = 0; j <= i; j++) { let s = A[i * n + j]; for (let k = 0; k < j; k++) s -= A[i * n + k] * A[j * n + k]; A[i * n + j] = i === j ? Math.sqrt(Math.max(s, 1e-12)) : s / A[j * n + j]; } }
    for (let i = 0; i < n; i++) { let s = b[i]; for (let k = 0; k < i; k++) s -= A[i * n + k] * b[k]; b[i] = s / A[i * n + i]; }
    for (let i = n - 1; i >= 0; i--) { let s = b[i]; for (let k = i + 1; k < n; k++) s -= A[k * n + i] * b[k]; b[i] = s / A[i * n + i]; }
    return b;
  }
  function wrap(mesh, y0, half, gap) {
    const first = outline(mesh, y0); if (!first) throw new Error('The band sits off the end of the scan. Move it along the arm');
    const o = middle(first), n = NC * ACROSS, A = new Float64Array(n * n), b = new Float64Array(n), row = new Float64Array(n), seen = [];
    for (let j = -5; j <= 5; j++) { const u = j / 5, h = outline(mesh, y0 + u * half, o); if (!h) continue;
      for (let i = 0; i < 120; i++) { const t = i / 120 * TAU, r = reachOf(h, o, t); if (!(r > 1)) continue; seen.push([t, u, r]); basis(t, u, row); for (let p = 0; p < n; p++) { b[p] += row[p] * r; for (let q = 0; q <= p; q++) A[p * n + q] += row[p] * row[q]; } } }
    if (seen.length < 700) throw new Error('The band sits off the end of the scan. Move it along the arm');
    // a little stiffness: quick waves only where the wrist really has them
    for (let k = 0; k < ACROSS; k++) for (let w = 0; w <= WAVES; w++) for (const c of w ? [2 * w - 1, 2 * w] : [0]) { const p = k * NC + c; A[p * n + p] += seen.length * (2e-6 * w ** 4 + (k ? 1e-3 : 0) + 1e-9); }
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) A[p * n + q] = A[q * n + p];
    const c = solve(A, b, n), dot = r => { let s = 0; for (let p = 0; p < n; p++) s += r[p] * c[p]; return s; }, tmp = new Float64Array(n);
    let out = -Infinity, off = 0; for (const [t, u, r] of seen) { const d = r - dot(basis(t, u, tmp)); out = Math.max(out, d); off += d * d; }
    const add = out + gap, r = (t, u) => dot(basis(t, u, tmp)) + add;
    return { o, y0, half, seen, r, r1: (t, u) => dot(basis(t, u, tmp, 1)), r2: (t, u) => dot(basis(t, u, tmp, 2)), girth: round(first), rough: Math.sqrt(off / seen.length), outline: first };
  }

  // ----- the line the band follows, at a row across it -----
  // Starts at the watch's right side, goes down that side, under the wrist and up to the left side. Every point has its
  // place and its direction; each row is walked at an even pace from 0 to 1.
  function quintic(p0, v0, a0, p1, v1, a1, t) {
    const t2 = t * t, t3 = t2 * t, t4 = t3 * t, t5 = t4 * t, o = [[], []];
    const H = [1 - 10 * t3 + 15 * t4 - 6 * t5, t - 6 * t3 + 8 * t4 - 3 * t5, .5 * t2 - 1.5 * t3 + 1.5 * t4 - .5 * t5, .5 * t3 - t4 + .5 * t5, -4 * t3 + 7 * t4 - 3 * t5, 10 * t3 - 15 * t4 + 6 * t5];
    const D = [-30 * t2 + 60 * t3 - 30 * t4, 1 - 18 * t2 + 32 * t3 - 15 * t4, t - 4.5 * t2 + 6 * t3 - 2.5 * t4, 1.5 * t2 - 4 * t3 + 2.5 * t4, -12 * t2 + 28 * t3 - 15 * t4, 30 * t2 - 60 * t3 + 30 * t4];
    for (let k = 0; k < 2; k++) { const q = [p0[k], v0[k], a0[k], a1[k], v1[k], p1[k]]; o[0][k] = q.reduce((s, x, i) => s + x * H[i], 0); o[1][k] = q.reduce((s, x, i) => s + x * D[i], 0); }
    return o;
  }
  // on the wrist's surface at angle T, going down the right side (angles falling): place, direction, bend
  function onWrist(W, t, u) {
    const r = W.r(t, u), r1 = W.r1(t, u), r2 = W.r2(t, u), c = Math.cos(t), s = Math.sin(t), dx = -(r1 * c - r * s), dz = -(r1 * s + r * c), l = Math.hypot(dx, dz);
    const bend = (r * r + 2 * r1 * r1 - r * r2) / l ** 3;   // how sharply it turns, inwards
    return { p: [W.o[0] + r * c, W.o[1] + r * s], d: [dx / l, dz / l], bend };
  }
  function leave(W, from, dir, t1, u, side) {
    const e = onWrist(W, t1, u), d = side > 0 ? e.d : [-e.d[0], -e.d[1]], m = Math.hypot(e.p[0] - from[0], e.p[1] - from[1]) * 1.05;
    // turning the way the wrist does: clockwise seen from the hand on the right, the other way on the left
    const n = side > 0 ? [d[1], -d[0]] : [-d[1], d[0]];
    return t => quintic(from, [dir[0] * m, dir[1] * m], [0, 0], e.p, [d[0] * m, d[1] * m], [n[0] * e.bend * m * m, n[1] * e.bend * m * m], t);
  }
  function path(W, p, watch) {
    const L = watch.case[0], back = W.r(Math.PI / 2, 0) + W.o[1], high = back + watch.case[2] * .42 - LUG.nose, a = p.drop * Math.PI / 180, x0 = W.o[0];
    const from = s => [x0 + s * L / 2, high], dir = s => [s * Math.cos(a), -Math.sin(a)];
    // where to meet the wrist: the place that bends the band least on the way and never cuts into the wrist
    const meet = s => { let best = null; for (let d = 72; d >= -40; d -= 4) { const t1 = s > 0 ? d * Math.PI / 180 : Math.PI - d * Math.PI / 180, q = leave(W, from(s), dir(s), t1, 0, s); let cost = 0, last = null, in_ = 0;
        for (let i = 0; i <= 40; i++) { const [P, D] = q(i / 40), g = Math.atan2(D[1], D[0]), l = Math.hypot(...D) / 40; if (last != null) { let k = g - last; k -= TAU * Math.round(k / TAU); cost += k * k / Math.max(l, 1e-6); } last = g; const X = P[0] - W.o[0], Z = P[1] - W.o[1]; in_ = Math.max(in_, W.r(Math.atan2(Z, X), 0) - Math.hypot(X, Z)); }
        cost += Math.max(0, in_ - .02) * 40; if (!best || cost < best[0]) best = [cost, t1]; }
      return best[1]; };
    const tr = meet(1), tl = meet(-1) - TAU, rows = [], K = 8, N = 760;
    for (let k = -K; k <= K; k++) { const u = k / K, qr = leave(W, from(1), dir(1), tr, u, 1), ql = leave(W, from(-1), dir(-1), tl, u, -1), P = [], D = [];
      const put = (a_, d) => { const l = Math.hypot(d[0], d[1]); P.push(a_); D.push([d[0] / l, d[1] / l]); };
      for (let i = 0; i < 160; i++) { const [a_, d] = qr(i / 160); put(a_, d); }
      for (let i = 0; i <= N; i++) { const e = onWrist(W, tr + (tl - tr) * i / N, u); put(e.p, e.d); }
      for (let i = 159; i >= 0; i--) { const [a_, d] = ql(i / 160); put(a_, [-d[0], -d[1]]); }
      const s = [0]; for (let i = 1; i < P.length; i++) s.push(s[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
      rows.push({ P, D, s, len: s.at(-1) }); }
    // the place, direction and outward way at G (0 to 1, past the ends it runs on straight, into the watch) and U across
    const atRow = (R, g) => { const want = g * R.len; if (want <= 0 || want >= R.len) { const e = want <= 0 ? 0 : R.P.length - 1, over = want <= 0 ? want : want - R.len; return [R.P[e][0] + R.D[e][0] * over, R.P[e][1] + R.D[e][1] * over, R.D[e][0], R.D[e][1]]; }
      let lo = 0, hi = R.s.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (R.s[m] <= want) lo = m; else hi = m; }
      const h = R.s[hi] - R.s[lo] || 1e-9, f = (want - R.s[lo]) / h, f2 = f * f, f3 = f2 * f, h0 = 2 * f3 - 3 * f2 + 1, h1 = f3 - 2 * f2 + f, h2 = 3 * f2 - 2 * f3, h3 = f3 - f2, A = R.P[lo], B = R.P[hi], a_ = R.D[lo], b = R.D[hi], q = [];
      for (let k = 0; k < 2; k++) q.push(A[k] * h0 + a_[k] * h * h1 + B[k] * h2 + b[k] * h * h3); let dx = mix(a_[0], b[0], f), dz = mix(a_[1], b[1], f); const l = Math.hypot(dx, dz); return [...q, dx / l, dz / l]; };
    const at = (g, u) => { const x = clamp((clamp(u, -1, 1) + 1) / 2 * (rows.length - 1), 0, rows.length - 1), i = clamp(Math.floor(x), 0, rows.length - 2), f = x - i, pick = j => atRow(rows[clamp(j, 0, rows.length - 1)], g), q = [pick(i - 1), pick(i), pick(i + 1), pick(i + 2)];
      const o = [0, 1, 2, 3].map(k => .5 * (2 * q[1][k] + (q[2][k] - q[0][k]) * f + (2 * q[0][k] - 5 * q[1][k] + 4 * q[2][k] - q[3][k]) * f * f + (3 * q[1][k] - q[0][k] - 3 * q[2][k] + q[3][k]) * f ** 3)), l = Math.hypot(o[2], o[3]); return { x: o[0], z: o[1], dx: o[2] / l, dz: o[3] / l, nx: -o[3] / l, nz: o[2] / l }; };
    return { at, rows, len: rows[K].len, back, high, x0, meet: [tr, tl] };
  }

  // ----- one strap: its outline at each place along it -----
  // the slot's own shape: how wide the end is, D mm in from its nose
  function lugHalf(w, d) { const f = LUG.deep - d, E = w.edge; if (f <= 0) return 0; if (f <= E[0][1]) return E[0][0] * (f / E[0][1]) ** .25; for (let i = 1; i < E.length; i++) if (f <= E[i][1]) return mix(E[i - 1][0], E[i][0], (f - E[i - 1][1]) / (E[i][1] - E[i - 1][1])); const l = E.at(-1); return Math.min(w.lug / 2, mix(l[0], w.lug / 2, clamp((f - l[1]) / .25, 0, 1))); }
  const more = (a, b, k) => (a + b + Math.sqrt((a - b) ** 2 + k * k)) / 2;
  // STRAP: how long it is past the watch's side, whether it ends in a tip (or runs on to the other side)
  function outlineAt(p, watch, len, tip, X) {
    const w = watch, lug = p.ends === 'lug', T = p.thick, body = mix(p.width, p.tail, ease((X - 6) / Math.max(20, Math.min(len * .75, 80)))) / 2, c = p.slide;
    let half = body, thick = T, low = 0, ex = p.edge, pw = p.soft;
    if (lug) {
      const d = X + LUG.deep, on = 1 - ease((X + .4) / 9);
      if (d < LUG.deep) half = more(lugHalf(w, d) - (d < 4 ? c : c * (LUG.deep - d) / .74), body, .5);
      const round_ = d < LUG.nose ? 2 * Math.sqrt(Math.max(0, LUG.nose ** 2 - (LUG.nose - d) ** 2)) : mix(LUG.high, LUG.back, ease((d - 1.4) / 3.3)), t = round_ - 2 * c * clamp((4.6 - d) / .4, 0, 1);
      thick = mix(T, t, on); low = mix(0, LUG.nose - t / 2, on); ex = mix(p.edge, Math.min(1.6, thick / 2 + .3), on); pw = mix(p.soft, 2, on);
    } else {
      // a barrel round the pin, eased into the strap
      const r = p.bar / 2 + 1.25, on = 1 - ease((X - r) / 11); thick = mix(T, 2 * r, on); if (X < r) thick = 2 * Math.sqrt(Math.max(.01, r * r - (r - X) ** 2)); low = on ? mix(0, r - thick / 2, on) : 0; if (X < r) low = r - thick / 2; ex = Math.min(ex, mix(ex, 1, on));
    }
    if (tip) { const r = Math.min(half, 11), x = (X - (len - r)) / r; if (x > 0) { const q = (1 - Math.min(.9995, x) ** 2.4) ** (1 / 2.4); half = Math.max(.35, (half - r) * q + r * q); ex = Math.min(ex, half); } }
    return { half, thick: Math.max(.12, thick), low, ex: Math.min(ex, half), pw };
  }
  // where to cut it: close together at its ends, where it changes fast
  function stations(p, len, tip, twoLugs) {
    const s = [], lug = p.ends === 'lug', add = (a, b, step) => { const n = Math.max(1, Math.round((b - a) / step)); for (let i = 0; i < n; i++) s.push(a + (b - a) * i / n); };
    const start = l => { if (lug) { for (const d of [.1, .22, .4, .62, .9, 1.2, 1.6, 2, 2.4, 2.8, 3.2, 3.5, 3.8, 4.05, 4.3, 4.55]) l(d - LUG.deep); } else for (const d of [.04, .12, .25, .42, .62, .85, 1.1, 1.4, 1.75, 2.1]) l(d); };
    start(x => s.push(x)); const a = lug ? 0 : 2.4;
    if (twoLugs) { add(a, 12, .6); add(12, len - 12, 1.1); add(len - 12, len - a, .6); const e = []; start(x => e.push(len - x)); s.push(len - a, ...e.reverse()); }
    else { add(a, 12, .6); add(12, Math.max(13, len - 12), 1.1); add(Math.max(13, len - 12), len - 2.5, .5); add(len - 2.5, len - .5, .25); for (const d of [.5, .36, .24, .14, .06, .01]) s.push(len - d); }
    return s;
  }
  const Q = 9, FLAT = 8;
  // rows that end just clear of every hole and peg, so two side by side never share a patch
  function clear(s, marks) {
    for (const m of marks) if (!m.tunnel) { const r = (m.hole || m.peg) + .35; s = s.filter(X => X < m.X - r - .12 || X > m.X + r + .12); for (let i = 0; i <= 8; i++) s.push(m.X - r + 2 * r * i / 8); }
    return s.sort((a, b) => a - b);
  }
  // the points round one cut: [across, up], the under side first; UNDER: how round its lower edges are
  function ring(o, under) {
    const l = [], hw = o.half, h = o.thick / 2, corner = (sx, sz, ex, pw) => { const a = []; for (let i = 0; i <= Q; i++) { const t = i / Q * Math.PI / 2; a.push([sx * (hw - ex + ex * Math.cos(t) ** (2 / pw)), sz * Math.sin(t) ** (2 / pw)]); } return a; };
    const ue = Math.min(under ? under.ex : o.ex, hw), up = corner(1, 1, o.ex, o.pw), ul = corner(-1, 1, o.ex, o.pw).reverse(), dl = corner(-1, -1, ue, under ? under.pw : o.pw), dr = corner(1, -1, ue, under ? under.pw : o.pw).reverse();
    const span = (a, b, z) => { for (let i = 1; i < FLAT; i++) l.push([mix(a, b, i / FLAT), z]); };
    l.push(...up); span(hw - o.ex, -(hw - o.ex), 1); l.push(...ul, ...dl.slice(1)); span(-(hw - ue), hw - ue, -1); l.push(...dr.slice(0, -1));
    return l.map(([a, z]) => [a, o.low + h * (1 + z)]);
  }
  // Cuts joined into a closed skin; PLACE(X, across, up) says where a point goes. Holes, tunnels and pegs are part of the
  // skin itself: a patch of it is taken out and stitched to a circle, and the circles joined, so it stays one closed
  // surface with nothing to cut afterwards.
  //   {hole: r, X}  straight through     {tunnel: r, X, up}  from side to side     {peg: r, X, high}  standing on top
  function skin(cuts, place, marks = []) {
    const v = [], f = [], n = cuts[0].pts.length, idx = (j, i) => j * n + ((i % n) + n) % n, put = q => { v.push(...q); return v.length / 3 - 1; };
    for (const c of cuts) for (const [a, z] of c.pts) v.push(...place(c.X, a, z));
    const out = new Set(), quad = (a, b, c, d) => f.push([a, b, c], [a, c, d]), strip = (A, B) => { for (let i = 0; i < A.length; i++) { const k = (i + 1) % A.length; quad(A[i], A[k], B[k], B[i]); } };
    // the patch round column C, K columns each way, between rows J0 and J1: its edge in order, and its cells taken out
    const patch = (c, k, j0, j1, s) => { const l = [];
      for (let j = j0; j < j1; j++) l.push([j, -k]); for (let d = -k; d < k; d++) l.push([j1, d]); for (let j = j1; j > j0; j--) l.push([j, k]); for (let d = k; d > -k; d--) l.push([j0, d]);
      for (let j = j0; j < j1; j++) for (let d = -k; d < k; d++) out.add(j * n + (((s > 0 ? c + d : c - d - 1) % n) + n) % n); return l; };
    const TOP = Q + FLAT / 2, BOT = 3 * Q + FLAT + FLAT / 2, RIGHT = 0, LEFT = 2 * Q + FLAT;
    const rowsFor = (X, r) => { let j0 = 0, j1 = cuts.length - 1; while (j0 + 1 < cuts.length && cuts[j0 + 1].X <= X - r + 1e-6) j0++; while (j1 > 0 && cuts[j1 - 1].X >= X + r - 1e-6) j1--; return [j0, j1]; };
    for (const m of marks) {
      const r = m.hole || m.peg || m.tunnel, [j0, j1] = rowsFor(m.X, r + .35);
      if (m.tunnel) {
        let k = 1; for (; k < Q - 1; k++) { let far = Infinity; for (let j = j0; j <= j1; j++) if (Math.abs(cuts[j].X - m.X) < r) for (const s of [1, -1]) far = Math.min(far, Math.abs(cuts[j].pts[((s * k) % n + n) % n][1] - m.up)); if (far >= r + .25) break; }
        const l = patch(RIGHT, k, j0, j1, 1); patch(LEFT, k, j0, j1, -1);
        const ang = l.map(([j, d]) => Math.atan2(cuts[j].pts[((d % n) + n) % n][1] - m.up, cuts[j].X - m.X)), A = l.map(([j, d]) => idx(j, RIGHT + d)), B = l.map(([j, d]) => idx(j, LEFT - d));
        const half = t => m.half(m.X + r * Math.cos(t), m.up + r * Math.sin(t)), ring_ = g => ang.map(t => put(place(m.X + r * Math.cos(t), half(t) * g, m.up + r * Math.sin(t))));
        let last = ring_(1); strip(A, last); for (const g of [.6, .2, -.2, -.6, -1]) { const next = ring_(g); strip(last, next); last = next; } strip(last, B);
      } else {
        let k = 1; for (; k < FLAT / 2; k++) if (Math.abs(cuts[j0].pts[TOP - k][0]) >= r + .3 && Math.abs(cuts[j1].pts[TOP - k][0]) >= r + .3) break;
        const l = patch(TOP, k, j0, j1, 1), ang = l.map(([j, d]) => Math.atan2(cuts[j].pts[TOP + d][0], cuts[j].X - m.X)), A = l.map(([j, d]) => idx(j, TOP + d));
        const top = X => { const [a, b] = [cuts[j0], cuts[j1]]; return mix(a.pts[TOP][1], b.pts[TOP][1], clamp((X - a.X) / (b.X - a.X), 0, 1)); }, low = cuts[j0].pts[BOT][1];
        const ring_ = (R, z) => ang.map(t => put(place(m.X + R * Math.cos(t), R * Math.sin(t), z == null ? top(m.X + R * Math.cos(t)) : z)));
        let last = ring_(r); strip(A, last);
        if (m.hole) { patch(BOT, k, j0, j1, -1); const next = ring_(r, low); strip(last, next); strip(next, l.map(([j, d]) => idx(j, BOT - d))); }
        else { const z = top(m.X) + m.high; for (const [R, up] of [[r, z + .1], [r + .7, z + .35], [r + .8, z + .7], [r + .6, z + 1.1], [r * .6, z + 1.35]]) { const next = ring_(R, up); strip(last, next); last = next; } const c = put(place(m.X, 0, z + 1.4)); for (let i = 0; i < last.length; i++) f.push([last[i], last[(i + 1) % last.length], c]); }
      }
    }
    for (let j = 0; j + 1 < cuts.length; j++) for (let i = 0; i < n; i++) if (!out.has(j * n + i)) quad(idx(j, i), idx(j, i + 1), idx(j + 1, i + 1), idx(j + 1, i));
    for (const [j, dir] of [[0, 1], [cuts.length - 1, -1]]) { const c = cuts[j], m = c.pts.reduce((s, q) => [s[0] + q[0] / n, s[1] + q[1] / n], [0, 0]), k = put(place(c.X, 0, m[1])); for (let i = 0; i < n; i++) f.push(dir > 0 ? [k, idx(j, i + 1), idx(j, i)] : [k, idx(j, i), idx(j, i + 1)]); }
    // every face the same way round as its neighbours, and all of them out
    turnAll(f); let vol = 0; for (const [a, b, c] of f) { const [x1, y1, z1, x2, y2, z2, x3, y3, z3] = [a, b, c].flatMap(i => v.slice(i * 3, i * 3 + 3)); vol += x1 * (y2 * z3 - y3 * z2) - y1 * (x2 * z3 - x3 * z2) + z1 * (x2 * y3 - x3 * y2); }
    if (vol < 0) for (const t of f) t.reverse(); return { v, f, volume: Math.abs(vol) / 6 };
  }
  function turnAll(f) {
    const edges = new Map(), key = (a, b) => a < b ? a * 1e6 + b : b * 1e6 + a, done = new Uint8Array(f.length);
    f.forEach((t, i) => { for (let k = 0; k < 3; k++) { const e = key(t[k], t[(k + 1) % 3]); (edges.get(e) || edges.set(e, []).get(e)).push(i); } });
    for (let s = 0; s < f.length; s++) if (!done[s]) { done[s] = 1; const go = [s]; while (go.length) { const i = go.pop(), t = f[i]; for (let k = 0; k < 3; k++) { const a = t[k], b = t[(k + 1) % 3]; for (const o of edges.get(key(a, b))) if (!done[o]) { const u = f[o], q = u.indexOf(a); if (u[(q + 1) % 3] === b) u.reverse(); done[o] = 1; go.push(o); } } } }
  }

  // ----- the band -----
  // WRIST: {mesh, wrist: its height in the mesh}. Returns what to draw: parts, each as worn and laid flat, with the holes
  // to cut and the peg to add; and what was measured.
  function make(wrist, p0) {
    const p = fix(p0), watch = WATCHES[p.watch], y0 = wrist.wrist + p.place, half = Math.max(p.width, 8) / 2 + 1;
    const W = wrap(wrist.mesh, y0, half, p.gap), C = path(W, p, watch), T = p.thick, half0 = half;
    // along the middle of the band's own thickness, whose length bending does not change: mm from the right side to G
    const table = (lift, thick) => { const s = [0], N = 600; let last = null; for (let i = 0; i <= N; i++) { const g = i / N, a = C.at(g, 0), h = lift(g) + thick / 2, q = [a.x + a.nx * h, a.z + a.nz * h]; if (last) s.push(s.at(-1) + Math.hypot(q[0] - last[0], q[1] - last[1])); last = q; }
      const len = s.at(-1); return { len, g: mm => { if (mm <= 0) return mm / C.len; if (mm >= len) return 1 + (mm - len) / C.len; let lo = 0, hi = N; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (s[m] <= mm) lo = m; else hi = m; } return (lo + (mm - s[lo]) / (s[hi] - s[lo] || 1)) / N; }, mm: g => { const x = clamp(g, 0, 1) * N, i = Math.min(N - 1, Math.floor(x)); return mix(s[i], s[i + 1], x - i); } }; };
    const none = () => 0, base = table(none, T), parts = [], round_ = { ex: .5, pw: 2 };
    // SIDE 1 starts at the right of the watch, -1 at the left. LIFT is how far out it runs, to pass over the other strap
    const strap = (key, name, side, len, tip, lift, tab, twoLugs, marks = []) => {
      const where = X => side > 0 ? tab.g(X) : 1 - tab.g(X), cuts = clear(stations(p, len, tip, twoLugs), marks).map(X => { const near = twoLugs && X > len / 2 ? len - X : X; return { X, o: outlineAt(p, watch, len, tip, near) }; });
      const worn = (X, a, z) => { const g = where(X), c = C.at(g, clamp(a / half0, -1, 1)), h = z + lift(g); return [c.x + c.nx * h, y0 + a, c.z + c.nz * h]; };
      if (p.ends !== 'lug') { const r = p.bar / 2, up = r + 1.25, side_ = far => (X, z) => { const o = outlineAt(p, watch, len, tip, far ? len - X : X), zn = clamp((z - o.low) / (o.thick / 2) - 1, -1, 1); return o.half - o.ex + o.ex * (1 - Math.abs(zn) ** o.pw) ** (1 / o.pw); };
        marks.push({ tunnel: r, X: up, up, half: side_(false) }); if (twoLugs) marks.push({ tunnel: r, X: len - up, up, half: side_(true) }); }
      const a = skin(cuts.map(c => ({ X: c.X, pts: ring(c.o) })), worn, marks), b = skin(cuts.map(c => ({ X: c.X, pts: ring(c.o, round_) })), (X, q, z) => [X, q, z], marks.map(m => m.tunnel ? { ...m, half: (X, z) => { const o = outlineAt(p, watch, len, tip, twoLugs && X > len / 2 ? len - X : X), zn = clamp((z - o.low) / (o.thick / 2) - 1, -1, 1), ex = zn < 0 ? Math.min(round_.ex, o.half) : o.ex, pw = zn < 0 ? round_.pw : o.pw; return o.half - ex + ex * (1 - Math.abs(zn) ** pw) ** (1 / pw); } } : m));
      return { key, name, side, len, worn: a, flat: b, place: worn, marks };
    };
    const tabL = lift => { const back_ = table(lift, T); return { len: back_.len, g: mm => 1 - back_.g(back_.len - mm), mm: g => back_.len - back_.mm(1 - g) }; };
    let fit = {};
    if (p.kind === 'loop') { const S = strap('loop', 'Band', 1, base.len, false, none, base, true); parts.push(S); }
    else if (p.kind === 'cuff') { const len = base.len / 2 - p.open / 2; parts.push(strap('right', 'Band, right side', 1, len, true, none, base), strap('left', 'Band, left side', -1, len, true, none, tabL(none))); fit.opening = p.open; }
    else {
      // the peg sits a little up the right side; the holed strap comes from the left and passes over it
      const peg = base.len * .44, short = peg + 9, gs = base.g(short), gp = base.g(peg), lift = g => (T + .15) * ease((base.g(short + 16) - g) / (base.g(short + 16) - base.g(short + 1))), long = tabL(lift);
      const reach = (() => { let lo = 0, hi = long.len; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (1 - long.g(m) > gp) lo = m; else hi = m; } return (lo + hi) / 2; })(), mid = Math.floor((p.holes - 1) / 2), first = reach - mid * p.pitch, len = reach + (p.holes - 1 - mid) * p.pitch + 11;
      // two pegs, a hole apart, so the tail is held down too
      const pegs = [peg, peg - p.pitch].map(X => ({ peg: p.pin / 2, X, high: T })), holes = Array.from({ length: p.holes }, (_, i) => ({ hole: p.pin / 2 + .15, X: first + i * p.pitch }));
      parts.push(strap('peg', 'Strap with the pegs', 1, short, true, none, base, false, pegs), strap('holes', 'Strap with the holes', -1, len, true, lift, long, false, holes));
      fit.adjust = [-mid, p.holes - 2 - mid].map(k => r1(W.girth + k * p.pitch)); void gs;
    }
    // how it sits: the room left round the wrist, everywhere the band follows it
    let least = Infinity, most_ = 0, sum = 0, cnt = 0; for (const [t, u, r] of W.seen) { const a = ((t - C.meet[0]) % TAU - TAU) % TAU; if (a < C.meet[1] - C.meet[0]) continue; const g = W.r(t, u) - r; least = Math.min(least, g); most_ = Math.max(most_, g); sum += g; cnt++; }
    let hand = 0; for (let y = wrist.wrist + 20; y < wrist.wrist + 130; y += 6) { const h = outline(wrist.mesh, y, null); if (h) hand = Math.max(hand, round(h)); }
    const inside = C.len + watch.case[0], soft = smoothness(C, p, watch, base, y0);
    Object.assign(fit, { girth: r1(W.girth), least: r2(least), most: r2(most_), mean: r2(sum / Math.max(1, cnt)), length: r1(base.len), hand: hand ? r1(hand) : null,
      stretch: p.kind === 'loop' && hand ? Math.max(0, Math.round((hand / inside - 1) * 100)) : 0, volume: parts.reduce((s, x) => s + x.flat.volume, 0) });
    return { params: p, parts, fit, smooth: soft, watch, seat: { x: C.x0, y: y0, back: C.back }, path: C, wrap: W };
  }
  // only what goes into the watch: one short end, printed first to try the fit before the whole band
  function testPiece(p0) {
    const p = fix(p0), watch = WATCHES[p.watch], len = 16, round_ = { ex: .5, pw: 2 }, marks = [];
    if (p.ends !== 'lug') { const r = p.bar / 2, up = r + 1.25; marks.push({ tunnel: r, X: up, up, half: (X, z) => { const o = outlineAt(p, watch, len, true, X), zn = clamp((z - o.low) / (o.thick / 2) - 1, -1, 1), ex = zn < 0 ? Math.min(.5, o.half) : o.ex, pw = zn < 0 ? 2 : o.pw; return o.half - ex + ex * (1 - Math.abs(zn) ** pw) ** (1 / pw); } }); }
    return skin(stations(p, len, true, false).map(X => ({ X, pts: ring(outlineAt(p, watch, len, true, X), round_) })), (X, a, z) => [X, a, z], marks);
  }
  // where an arm is narrowest, for one that does not say where its wrist is
  function narrowest(mesh) {
    let lo = Infinity, hi = -Infinity; for (let i = 1; i < mesh.v.length; i += 3) { lo = Math.min(lo, mesh.v[i]); hi = Math.max(hi, mesh.v[i]); }
    let best = null; for (let y = lo + (hi - lo) * .15; y < lo + (hi - lo) * .85; y += Math.max(2, (hi - lo) / 90)) { const h = outline(mesh, y, null); if (h) { const g = round(h); if (!best || g < best[0]) best = [g, y]; } }
    return best ? best[1] : null;
  }
  const r1 = v => Math.round(v * 10) / 10, r2 = v => Math.round(v * 100) / 100;

  // ----- how smooth it is, measured on the outside of the band itself -----
  // Walk along it from inside one side of the watch to the other, in small steps: the direction must never jump, and nor
  // may how sharply it bends. The biggest jump between two steps is what is left; at half the step it halves if the
  // surface is truly smooth, and stays the same where there is a real crease.
  function smoothness(C, p, watch, base) {
    const walk = (u, step) => { const from = p.ends === 'lug' ? 0 : p.bar / 2 + 1.35 /* past the barrel round the pin, which is a tight roll on purpose */, long = base.len - 2 * from, q = [], n = Math.round(long / step); for (let i = 0; i <= n; i++) { const X = from + long * i / n, a = C.at(base.g(X), u), near = Math.min(X, base.len - X), o = outlineAt(p, watch, base.len, false, near), h = o.low + o.thick; q.push([a.x + a.nx * h, a.z + a.nz * h]); }
      let turn = 0, bend = 0, last = null, k0 = null; for (let i = 2; i < q.length; i++) { const a = Math.atan2(q[i - 1][1] - q[i - 2][1], q[i - 1][0] - q[i - 2][0]), b = Math.atan2(q[i][1] - q[i - 1][1], q[i][0] - q[i - 1][0]), l = Math.hypot(q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1]); let d = b - a; d -= TAU * Math.round(d / TAU); const k = d / l; if (last != null) { turn = Math.max(turn, Math.abs(d)); bend = Math.max(bend, Math.abs(k - k0)); } last = d; k0 = k; } return [turn, bend]; };
    let g1 = [0, 0], g2 = [0, 0]; for (const u of [-.7, 0, .7]) { const a = walk(u, .8), b = walk(u, .4); g1 = [Math.max(g1[0], a[0]), Math.max(g1[1], b[0])]; g2 = [Math.max(g2[0], a[1]), Math.max(g2[1], b[1])]; }
    return { creases: g1[1] / g1[0] > .8 ? 1 : 0, bendJumps: g2[1] / g2[0] > .85 ? 1 : 0, turn: g1[1] * 180 / Math.PI, bend: g2[1] };
  }

  const api = { WATCHES, SIZES, KINDS, ENDS, LUG, defaults, fix, outline, round, plain, wrap, path, make, testPiece, narrowest, lugHalf, outlineAt };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  return api;
})();
