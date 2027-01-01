// Real physics in 3D: rigid bodies that fall, tumble, stack, roll, slide and bounce; joints and motors that make
// machines and robots; cloth that hangs, drapes, flaps in the wind and lies on what it touches.
//
// It is one solver for all of it. Each frame is cut into many small steps, and in each one every body moves on by
// its speed, then whatever is wrong (two things inside each other, a joint pulled apart, cloth stretched) is put
// right by moving the bodies themselves, each as much as its mass and its turning inertia allow; the speeds are
// then read back from how far they moved. Small steps put right this way stack, rest and roll without jitter,
// keep joints tight however heavy what hangs on them, and never blow up.
//
// Shapes: balls, capsules and any convex solid (boxes, cylinders, cones, and the hull of any mesh), each with an
// optional rounding, and bodies made of several of them. Contacts are found once a frame with room to spare for
// where things are heading, so fast things meet thin ones instead of passing through, and are then kept apart in
// every small step, with static and sliding friction and a bounce. Joints: hinge, ball, slider, fixed, spring and
// rope, with limits and motors that drive to an angle or a place. Cloth is a grid of points held by springs in
// every direction, that bends, is blown by the wind and pushes and is pushed by the bodies it touches.
//
// Everything follows the steps alone, so the same scene always comes out the same; save() and load() keep and put
// back the whole state, so a film can be scrubbed to any frame without working the physics out from the start.
const Dynamics = (() => {
  // ---------- small vector and turn helpers: [x, y, z], and turns as [x, y, z, w] ----------
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
  const addS = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const len = a => Math.hypot(a[0], a[1], a[2]);
  const norm = a => { const l = len(a); return l > 1e-12 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 0, 0]; };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const qmul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
  const qconj = q => [-q[0], -q[1], -q[2], q[3]];
  const qnorm = q => { const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1; return [q[0] / l, q[1] / l, q[2] / l, q[3] / l]; };
  function qrot(q, v) {
    const [x, y, z, w] = q, tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
    return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx];
  }
  const qaxis = (axis, a) => { const s = Math.sin(a / 2), n = norm(axis); return [n[0] * s, n[1] * s, n[2] * s, Math.cos(a / 2)]; };
  // a turn of x, y, z degrees in the order a world's props are turned (Y, then X, then Z)
  const qeuler = (x, y, z) => { const r = Math.PI / 180; return qmul(qmul(qaxis([0, 1, 0], y * r), qaxis([1, 0, 0], x * r)), qaxis([0, 0, 1], z * r)); };
  // turn Q on by the turn PHI (an axis scaled by its angle), exactly: a first-order step loses a little of every turn,
  // and over thousands of small steps a spinning thing would slow down by itself
  const qexp = (phi, s = 1) => { const a = Math.hypot(phi[0], phi[1], phi[2]) * Math.abs(s); if (a < 1e-12) return [0, 0, 0, 1];
    const k = Math.sin(a / 2) / a * s; return [phi[0] * k, phi[1] * k, phi[2] * k, Math.cos(a / 2)]; };
  const qspin = (q, phi, s = 1) => qnorm(qmul(qexp(phi, s), q));
  // the turning speed that took PQ to Q in time H, exactly (the inverse of qspin)
  const qrate = (q, pq, h) => { let d = qmul(q, qconj(pq)); if (d[3] < 0) d = d.map(v => -v); const sn = Math.hypot(d[0], d[1], d[2]); if (sn < 1e-15) return [0, 0, 0];
    const a = 2 * Math.atan2(sn, d[3]); return [d[0] / sn * a / h, d[1] / sn * a / h, d[2] / sn * a / h]; };
  // the turn from a frame's three axes (the columns of a rotation)
  function qfromAxes(ax, ay, az) {
    const m00 = ax[0], m11 = ay[1], m22 = az[2], tr = m00 + m11 + m22;
    let q;
    if (tr > 0) { const s = Math.sqrt(tr + 1) * 2; q = [(ay[2] - az[1]) / s, (az[0] - ax[2]) / s, (ax[1] - ay[0]) / s, .25 * s]; }
    else if (m00 > m11 && m00 > m22) { const s = Math.sqrt(1 + m00 - m11 - m22) * 2; q = [.25 * s, (ay[0] + ax[1]) / s, (az[0] + ax[2]) / s, (ay[2] - az[1]) / s]; }
    else if (m11 > m22) { const s = Math.sqrt(1 + m11 - m00 - m22) * 2; q = [(ay[0] + ax[1]) / s, .25 * s, (az[1] + ay[2]) / s, (az[0] - ax[2]) / s]; }
    else { const s = Math.sqrt(1 + m22 - m00 - m11) * 2; q = [(az[0] + ax[2]) / s, (az[1] + ay[2]) / s, .25 * s, (ax[1] - ay[0]) / s]; }
    return qnorm(q);
  }

  // ---------- convex solids ----------
  // A solid is its corners, its faces (each an outward normal, its distance from the middle and its corners in
  // order round it) and its edges (each with the two faces it joins). poly() makes one from a cloud of points: the
  // hull round them, its flat faces merged whole, so a box has six faces, not twelve triangles.
  function poly(points) {
    let pts = [];
    const seen = new Set();
    for (const p of points) { const k = p.map(v => Math.round(v * 1e5)).join(); if (!seen.has(k)) { seen.add(k); pts.push([+p[0], +p[1], +p[2]]); } }
    // a cloud of many points is cut down to the ones furthest out along many directions round it
    if (pts.length > 96) {
      const keep = new Set(), n = 160;
      for (let i = 0; i < n; i++) {
        const y = 1 - 2 * (i + .5) / n, r = Math.sqrt(1 - y * y), a = i * 2.399963, d = [Math.cos(a) * r, y, Math.sin(a) * r];
        let best = 0, bd = -Infinity; for (let j = 0; j < pts.length; j++) { const v = dot(pts[j], d); if (v > bd) { bd = v; best = j; } }
        keep.add(best);
      }
      pts = [...keep].sort((a, b) => a - b).map(i => pts[i]);
    }
    // something flat (a sheet, a label) is given a millimetre of thickness, so it has a hull
    let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const p of pts) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], p[i]); hi[i] = Math.max(hi[i], p[i]); }
    const span = Math.max(1e-6, ...hi.map((h, i) => h - lo[i]));
    if (pts.length < 4 || flatness(pts) < span * 1e-4) {
      const n = flatNormal(pts), t = .0005;
      pts = pts.flatMap(p => [addS(p, n, t), addS(p, n, -t)]);
      if (pts.length < 4) pts.push(addS(pts[0], [1, 0, 0], .001), addS(pts[0], [0, 0, 1], .001));
    }
    return fromHull(pts, hull(pts, span * 1e-6));
  }
  function flatNormal(pts) {
    const c = pts.reduce((s, p) => add(s, p), [0, 0, 0]).map(v => v / pts.length);
    let best = [0, 1, 0], bl = 0;
    for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) { const n = cross(sub(pts[i], c), sub(pts[j], c)), l = len(n); if (l > bl) { bl = l; best = n; } }
    return bl > 1e-12 ? norm(best) : Math.abs(pts.length > 1 ? norm(sub(pts[1], pts[0]))[1] : 0) < .9 ? [0, 1, 0] : [1, 0, 0];
  }
  function flatness(pts) {
    const n = flatNormal(pts), d = pts.map(p => dot(p, n));
    return Math.max(...d) - Math.min(...d);
  }
  // the hull of PTS, as triangles facing out: start from the four points spread widest, then take in each point
  // outside it, replacing the faces it can see by a fan from it to the edge round them
  function hull(pts, eps) {
    const n = pts.length;
    let i0 = 0, i1 = 0;
    for (let i = 1; i < n; i++) { if (pts[i][0] < pts[i0][0]) i0 = i; if (pts[i][0] > pts[i1][0]) i1 = i; }
    if (i0 === i1) i1 = (i0 + 1) % n;
    let i2 = -1, best = -1;
    const ab = sub(pts[i1], pts[i0]);
    for (let i = 0; i < n; i++) { const d = len(cross(ab, sub(pts[i], pts[i0]))); if (d > best) { best = d; i2 = i; } }
    const pn = norm(cross(ab, sub(pts[i2], pts[i0])));
    let i3 = -1; best = -1;
    for (let i = 0; i < n; i++) { const d = Math.abs(dot(pn, sub(pts[i], pts[i0]))); if (d > best) { best = d; i3 = i; } }
    const faces = [];
    const centre = mul(add(add(pts[i0], pts[i1]), add(pts[i2], pts[i3])), .25);
    const make = (a, b, c) => {
      let nn = cross(sub(pts[b], pts[a]), sub(pts[c], pts[a]));
      if (dot(nn, sub(pts[a], centre)) < 0) { [b, c] = [c, b]; nn = mul(nn, -1); }
      const f = { v: [a, b, c], n: norm(nn), live: true }; f.d = dot(f.n, pts[a]); faces.push(f); return f;
    };
    for (const [a, b, c] of [[i0, i1, i2], [i0, i1, i3], [i0, i2, i3], [i1, i2, i3]]) make(a, b, c);
    const used = new Set([i0, i1, i2, i3]);
    for (let p = 0; p < n; p++) {
      if (used.has(p)) continue;
      const vis = faces.filter(f => f.live && dot(f.n, pts[p]) - f.d > eps);
      if (!vis.length) continue;
      const edges = new Map();
      for (const f of vis) for (let k = 0; k < 3; k++) { const a = f.v[k], b = f.v[(k + 1) % 3]; edges.set(a + ',' + b, [a, b]); }
      for (const f of vis) f.live = false;
      for (const [key, [a, b]] of edges) if (!edges.has(b + ',' + a)) {
        void key;
        const nn = cross(sub(pts[b], pts[a]), sub(pts[p], pts[a]));
        const f = { v: [a, b, p], n: norm(nn), live: true }; f.d = dot(f.n, pts[a]); faces.push(f);
      }
      used.add(p);
    }
    return faces.filter(f => f.live && len(cross(sub(pts[f.v[1]], pts[f.v[0]]), sub(pts[f.v[2]], pts[f.v[0]]))) > 1e-14);
  }
  // the hull's triangles merged into its flat faces, with the corners each uses and every edge between two faces
  function fromHull(pts, tris) {
    const parent = tris.map((_, i) => i), find = i => parent[i] === i ? i : (parent[i] = find(parent[i]));
    const byEdge = new Map();
    tris.forEach((f, i) => { for (let k = 0; k < 3; k++) byEdge.set(f.v[k] + ',' + f.v[(k + 1) % 3], i); });
    tris.forEach((f, i) => { for (let k = 0; k < 3; k++) { const j = byEdge.get(f.v[(k + 1) % 3] + ',' + f.v[k]);
      if (j != null && dot(f.n, tris[j].n) > 1 - 1e-6 && Math.abs(f.d - tris[j].d) < 1e-6) parent[find(i)] = find(j); } });
    const groups = new Map();
    tris.forEach((f, i) => { const r = find(i); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(f); });
    const usedPts = new Map(), verts = [];
    const idx = i => { if (!usedPts.has(i)) { usedPts.set(i, verts.length); verts.push(pts[i]); } return usedPts.get(i); };
    const faces = [];
    for (const g of groups.values()) {
      let nn = [0, 0, 0]; const ids = new Set();
      for (const f of g) { nn = add(nn, mul(f.n, len(cross(sub(pts[f.v[1]], pts[f.v[0]]), sub(pts[f.v[2]], pts[f.v[0]]))))); f.v.forEach(v => ids.add(v)); }
      nn = norm(nn);
      // the face's corners in order round it, anticlockwise seen from outside
      const list = [...ids], c = list.reduce((s, i) => add(s, pts[i]), [0, 0, 0]).map(v => v / list.length);
      const u = norm(sub(pts[list[0]], c)), w = cross(nn, u);
      list.sort((a, b) => { const pa = sub(pts[a], c), pb = sub(pts[b], c); return Math.atan2(dot(pa, w), dot(pa, u)) - Math.atan2(dot(pb, w), dot(pb, u)); });
      const loop = list.map(idx);
      faces.push({ n: nn, d: dot(nn, verts[loop[0]]), loop });
    }
    for (const f of faces) f.d = Math.max(...f.loop.map(i => dot(f.n, verts[i])));
    const edges = [], at = new Map();
    faces.forEach((f, fi) => f.loop.forEach((a, k) => { const b = f.loop[(k + 1) % f.loop.length], key = Math.min(a, b) + ',' + Math.max(a, b);
      if (at.has(key)) edges[at.get(key)].f2 = fi; else { at.set(key, edges.length); edges.push({ a, b, f1: fi, f2: -1 }); } }));
    const c = verts.reduce((s, v) => add(s, v), [0, 0, 0]).map(v => v / verts.length);
    return { verts, faces, edges: edges.filter(e => e.f2 >= 0), centre: c };
  }
  // ready-made solids, centred on their middles
  function boxPoly(hx, hy, hz) {
    const p = []; for (const x of [-hx, hx]) for (const y of [-hy, hy]) for (const z of [-hz, hz]) p.push([x, y, z]);
    return poly(p);
  }
  // a cylinder along Y, as a prism of SIDES sides (R0 its radius at the bottom, R1 at the top: 0 for a cone)
  function cylPoly(r0, r1, h, sides = 24) {
    const p = [];
    for (let i = 0; i < sides; i++) { const a = (i + .5) / sides * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      p.push([c * r0, -h / 2, s * r0]); if (r1 > 1e-5) p.push([c * r1, h / 2, s * r1]); }
    if (r1 <= 1e-5) p.push([0, h / 2, 0]);
    return poly(p);
  }

  // ---------- mass: how heavy a body is, where its middle is and how hard it is to turn ----------
  // each shape's mass, middle and spread of mass (its covariance about the body's own origin, for density 1)
  function shapeMass(s) {
    let vol, cov, mid;
    if (s.kind === 'sphere') {
      vol = 4 / 3 * Math.PI * s.r ** 3; const k = vol * s.r * s.r / 5; cov = [[k, 0, 0], [0, k, 0], [0, 0, k]]; mid = [0, 0, 0];
    } else if (s.kind === 'capsule') {
      const mc = Math.PI * s.r * s.r * 2 * s.h, ms = 4 / 3 * Math.PI * s.r ** 3;
      vol = mc + ms; const xx = mc * s.r * s.r / 4 + ms * s.r * s.r / 5, yy = mc * s.h * s.h / 3 + ms * (s.h * s.h + .75 * s.h * s.r + s.r * s.r / 5);
      cov = [[xx, 0, 0], [0, yy, 0], [0, 0, xx]]; mid = [0, 0, 0];
    } else {
      const P = s.poly, o = P.centre; vol = 0; cov = [[0, 0, 0], [0, 0, 0], [0, 0, 0]]; let m1 = [0, 0, 0];
      for (const f of P.faces) for (let k = 1; k + 1 < f.loop.length; k++) {
        const a = sub(P.verts[f.loop[0]], o), b = sub(P.verts[f.loop[k]], o), c = sub(P.verts[f.loop[k + 1]], o), det = dot(a, cross(b, c));
        const v = det / 6; vol += v; m1 = add(m1, mul(add(add(a, b), c), v / 4));
        const sum = add(add(a, b), c);
        for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) cov[i][j] += det / 120 * (sum[i] * sum[j] + a[i] * a[j] + b[i] * b[j] + c[i] * c[j]);
      }
      // the covariance about the solid's own middle
      const c0 = mul(m1, 1 / Math.max(vol, 1e-12));
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) cov[i][j] -= vol * c0[i] * c0[j];
      mid = add(o, c0);
      // a rounded solid is a little bigger
      if (s.r > 0) { const area = P.faces.reduce((t, f) => { let a = 0; for (let k = 1; k + 1 < f.loop.length; k++) a += len(cross(sub(P.verts[f.loop[k]], P.verts[f.loop[0]]), sub(P.verts[f.loop[k + 1]], P.verts[f.loop[0]]))) / 2; return t + a; }, 0);
        const g = 1 + area * s.r / Math.max(vol, 1e-12); vol *= g; for (const row of cov) for (let j = 0; j < 3; j++) row[j] *= g; }
    }
    // turned and moved to where the shape sits in the body
    const R = [qrot(s.q, [1, 0, 0]), qrot(s.q, [0, 1, 0]), qrot(s.q, [0, 0, 1])];
    const rc = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { let v = 0; for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) v += R[a][i] * cov[a][b] * R[b][j]; rc[i][j] = v; }
    const m = add(s.p, qrot(s.q, mid));
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) rc[i][j] += vol * m[i] * m[j];
    return { vol, mid: m, cov: rc };
  }
  // the axes a symmetric 3 x 3 matrix stretches along, and by how much (Jacobi's way)
  function eigen(A) {
    const a = A.map(r => r.slice()), v = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    for (let sweep = 0; sweep < 32; sweep++) {
      const off = Math.abs(a[0][1]) + Math.abs(a[0][2]) + Math.abs(a[1][2]);
      if (off < 1e-14 * (Math.abs(a[0][0]) + Math.abs(a[1][1]) + Math.abs(a[2][2]) + 1e-30)) break;
      for (const [p, q] of [[0, 1], [0, 2], [1, 2]]) {
        if (Math.abs(a[p][q]) < 1e-30) continue;
        const th = (a[q][q] - a[p][p]) / (2 * a[p][q]), t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c;
        for (let k = 0; k < 3; k++) { const akp = a[k][p], akq = a[k][q]; a[k][p] = c * akp - s * akq; a[k][q] = s * akp + c * akq; }
        for (let k = 0; k < 3; k++) { const apk = a[p][k], aqk = a[q][k]; a[p][k] = c * apk - s * aqk; a[q][k] = s * apk + c * aqk; }
        for (let k = 0; k < 3; k++) { const vkp = v[k][p], vkq = v[k][q]; v[k][p] = c * vkp - s * vkq; v[k][q] = s * vkp + c * vkq; }
      }
    }
    return { values: [a[0][0], a[1][1], a[2][2]], axes: [0, 1, 2].map(j => [v[0][j], v[1][j], v[2][j]]) };
  }

  // ---------- shapes where they are now ----------
  // a shape placed in the world: a ball's middle, a capsule's two ends, a solid's corners and faces
  function placed(b, s) {
    const q = qmul(b.q, s.q), c = add(b.x, qrot(b.q, s.p));
    const w = { kind: s.kind, r: s.r, body: b, shape: s };
    if (s.kind === 'sphere') { w.c = c; w.lo = c.map(v => v - s.r); w.hi = c.map(v => v + s.r); }
    else if (s.kind === 'capsule') { const ax = qrot(q, [0, s.h, 0]); w.a = sub(c, ax); w.b = add(c, ax); w.lo = [0, 1, 2].map(i => Math.min(w.a[i], w.b[i]) - s.r); w.hi = [0, 1, 2].map(i => Math.max(w.a[i], w.b[i]) + s.r); }
    else {
      const P = s.poly; w.V = P.verts.map(v => add(c, qrot(q, v)));
      w.F = P.faces.map(f => { const n = qrot(q, f.n); return { n, d: dot(n, w.V[f.loop[0]]), loop: f.loop }; });
      for (const f of w.F) f.d = Math.max(...f.loop.map(i => dot(f.n, w.V[i])));
      w.E = P.edges; w.centre = add(c, qrot(q, P.centre));
      w.lo = [0, 1, 2].map(i => Math.min(...w.V.map(v => v[i])) - s.r); w.hi = [0, 1, 2].map(i => Math.max(...w.V.map(v => v[i])) + s.r);
    }
    return w;
  }

  // ---------- where two shapes touch ----------
  // Each contact: N, the way A is pushed off B; PA and PB, the touching points on A's and B's surfaces; SEP, how far
  // apart they are along N (below 0: inside each other).
  const contact = (n, pa, pb) => ({ n, pa, pb, sep: dot(sub(pa, pb), n) });
  function closestOnSeg(p, a, b) { const ab = sub(b, a), t = clamp(dot(sub(p, a), ab) / Math.max(dot(ab, ab), 1e-20), 0, 1); return addS(a, ab, t); }
  // the closest points of two segments
  function segSeg(p1, q1, p2, q2) {
    const d1 = sub(q1, p1), d2 = sub(q2, p2), r = sub(p1, p2), a = dot(d1, d1), e = dot(d2, d2), f = dot(d2, r);
    let s, t;
    if (a < 1e-20 && e < 1e-20) return [p1, p2];
    if (a < 1e-20) { s = 0; t = clamp(f / e, 0, 1); }
    else { const c = dot(d1, r);
      if (e < 1e-20) { t = 0; s = clamp(-c / a, 0, 1); }
      else { const b = dot(d1, d2), den = a * e - b * b;
        s = den > 1e-20 ? clamp((b * f - c * e) / den, 0, 1) : 0; t = (b * s + f) / e;
        if (t < 0) { t = 0; s = clamp(-c / a, 0, 1); } else if (t > 1) { t = 1; s = clamp((b - c) / a, 0, 1); } } }
    return [addS(p1, d1, s), addS(p2, d2, t)];
  }
  // a point against a solid: [the closest point on its surface, the way out, the distance] (negative inside)
  function pointPoly(p, w) {
    let best = -Infinity, bf = null;
    for (const f of w.F) { const s = dot(f.n, p) - f.d; if (s > best) { best = s; bf = f; } }
    if (best <= 0) return [addS(p, bf.n, -best), bf.n, best];
    // outside: the nearest point of the faces it is in front of
    let bd = Infinity, bq = null;
    for (const f of w.F) {
      const s = dot(f.n, p) - f.d; if (s <= 0) continue;
      const q = addS(p, f.n, -s); let inside = true;
      for (let k = 0; k < f.loop.length; k++) { const a = w.V[f.loop[k]], b = w.V[f.loop[(k + 1) % f.loop.length]];
        if (dot(cross(sub(b, a), f.n), sub(q, a)) > 1e-12) { inside = false; break; } }
      if (inside) { if (s < bd) { bd = s; bq = q; } continue; }
      for (let k = 0; k < f.loop.length; k++) { const c = closestOnSeg(p, w.V[f.loop[k]], w.V[f.loop[(k + 1) % f.loop.length]]), d = len(sub(p, c)); if (d < bd) { bd = d; bq = c; } }
    }
    return [bq, norm(sub(p, bq)), bd];
  }
  function collide(A, B, margin) {
    const R = A.r + B.r, out = [];
    const ka = A.kind === 'poly' ? 2 : A.kind === 'capsule' ? 1 : 0, kb = B.kind === 'poly' ? 2 : B.kind === 'capsule' ? 1 : 0;
    if (ka > kb) { return collide(B, A, margin).map(c => ({ n: mul(c.n, -1), pa: c.pb, pb: c.pa, sep: c.sep })); }
    // round against round: the nearest points of their middles
    const round = (pa, pb) => { const d = sub(pa, pb), l = len(d); if (l - R > margin) return;
      const n = l > 1e-9 ? mul(d, 1 / l) : [0, 1, 0]; out.push(contact(n, addS(pa, n, -A.r), addS(pb, n, B.r))); };
    if (ka === 0 && kb === 0) round(A.c, B.c);
    else if (ka === 0 && kb === 1) round(A.c, closestOnSeg(A.c, B.a, B.b));
    else if (ka === 1 && kb === 1) {
      const [pa, pb] = segSeg(A.a, A.b, B.a, B.b); round(pa, pb);
      // two capsules lying along each other touch along their length: both ends of the overlap
      const da = norm(sub(A.b, A.a)), db = norm(sub(B.b, B.a));
      if (Math.abs(dot(da, db)) > .98) for (const p of [A.a, A.b]) { const q = closestOnSeg(p, B.a, B.b); if (len(sub(closestOnSeg(q, A.a, A.b), p)) < 1e-6 && len(sub(p, pa)) > 1e-4) round(p, q); }
    } else if (kb === 2 && ka === 0) {
      const [q, n, d] = pointPoly(A.c, B); if (d - R <= margin) out.push(contact(n, addS(A.c, n, -A.r), addS(q, n, B.r)));
    } else if (kb === 2 && ka === 1) {
      // a capsule against a solid: each end, and the segment against the solid's edges where it crosses one
      const cand = [];
      for (const p of [A.a, A.b]) { const [q, n, d] = pointPoly(p, B); cand.push({ p, q, n, d }); }
      let inside = false;
      for (const c of cand) if (c.d <= 0) inside = true;
      if (!inside) for (const e of B.E) { const [p, q] = segSeg(A.a, A.b, B.V[e.a], B.V[e.b]), d = len(sub(p, q));
        if (d < Math.min(cand[0].d, cand[1].d) - 1e-6) { const [, n, dd] = pointPoly(p, B); cand.push({ p, q, n: dd > 1e-9 ? n : norm(sub(p, q)), d }); } }
      cand.sort((a, b) => a.d - b.d);
      const keep = [cand[0]]; for (const c of cand.slice(1)) if (c.d - R <= margin && keep.length < 2 && len(sub(c.p, keep[0].p)) > 1e-4) keep.push(c);
      for (const c of keep) if (c.d - R <= margin) out.push(contact(c.n, addS(c.p, c.n, -A.r), addS(c.q, c.n, B.r)));
    } else polyPoly(A, B, R, margin, out);
    return out;
  }
  // Two solids: the axis they are furthest apart along (a face of either, or two edges across each other), then
  // the touching patch, clipped from the face that meets it.
  function polyPoly(A, B, R, margin, out) {
    const faceQuery = (P, Q) => { let best = -Infinity, fi = -1;
      for (let i = 0; i < P.F.length; i++) { const f = P.F[i]; let m = Infinity; for (const v of Q.V) m = Math.min(m, dot(f.n, v)); const s = m - f.d;
        if (s > best) { best = s; fi = i; } if (s > R + margin) return { s, fi: i }; }
      return { s: best, fi }; };
    const fa = faceQuery(A, B); if (fa.s > R + margin) return;
    const fb = faceQuery(B, A); if (fb.s > R + margin) return;
    // edges across each other, where they make a face of the two solids' difference
    let es = -Infinity, ea = null, eb = null, eaxis = null;
    for (const e1 of A.E) {
      const a1 = A.F[e1.f1].n, b1 = A.F[e1.f2].n, pa = A.V[e1.a], da = sub(A.V[e1.b], pa);
      for (const e2 of B.E) {
        const c = mul(B.F[e2.f1].n, -1), d = mul(B.F[e2.f2].n, -1);
        const bxa = cross(b1, a1), dxc = cross(d, c), cba = dot(c, bxa), dba = dot(d, bxa), adc = dot(a1, dxc), bdc = dot(b1, dxc);
        if (!(cba * dba < 0 && adc * bdc < 0 && cba * bdc > 0)) continue;
        const pb = B.V[e2.a], db = sub(B.V[e2.b], pb);
        let L = cross(da, db); const ll = len(L); if (ll < 1e-6 * len(da) * len(db)) continue;
        L = mul(L, 1 / ll); if (dot(L, sub(pa, A.centre)) < 0) L = mul(L, -1);
        const s = dot(L, sub(pb, pa));
        if (s > es) { es = s; ea = e1; eb = e2; eaxis = L; }
        if (s > R + margin) return;
      }
    }
    const fs = Math.max(fa.s, fb.s);
    // faces are kept unless the edges are clearly closer: an edge pair picked by a hair tips what rests flat
    if (ea && es > fs + .002 + .05 * Math.abs(fs)) {
      // edge against edge: one contact, at their nearest points
      const [p, q] = segSeg(A.V[ea.a], A.V[ea.b], B.V[eb.a], B.V[eb.b]), n = mul(eaxis, -1);
      if (dot(sub(q, p), eaxis) - R <= margin) out.push(contact(n, addS(p, n, -A.r), addS(q, n, B.r)));
      return;
    }
    // a face against what meets it: the face of A unless B's is clearly better
    const refA = fa.s >= fb.s - .001;
    const Rf = refA ? A : B, Inc = refA ? B : A, rf = Rf.F[refA ? fa.fi : fb.fi];
    let inc = null, md = Infinity; for (const f of Inc.F) { const d = dot(f.n, rf.n); if (d < md) { md = d; inc = f; } }
    let poly2 = inc.loop.map(i => Inc.V[i]);
    for (let k = 0; k < rf.loop.length && poly2.length; k++) {
      const a = Rf.V[rf.loop[k]], b = Rf.V[rf.loop[(k + 1) % rf.loop.length]], sn = norm(cross(sub(b, a), rf.n)), sd = dot(sn, a);
      const next = [];
      for (let i = 0; i < poly2.length; i++) { const p = poly2[i], q = poly2[(i + 1) % poly2.length], dp = dot(sn, p) - sd, dq = dot(sn, q) - sd;
        if (dp <= 0) next.push(p);
        if ((dp < 0 && dq > 0) || (dp > 0 && dq < 0)) next.push(addS(p, sub(q, p), dp / (dp - dq))); }
      poly2 = next;
    }
    let pts = [];
    for (const p of poly2) { const s = dot(rf.n, p) - rf.d; if (s - R <= margin) pts.push({ p, s }); }
    if (pts.length > 4) pts = reduce(pts, rf.n);
    // the reference face pushes the other solid out along its normal
    const nOut = refA ? mul(rf.n, -1) : rf.n;
    for (const { p, s } of pts) {
      const onRef = addS(p, rf.n, -s);
      const pRef = addS(onRef, rf.n, Rf.r), pInc = addS(p, rf.n, -Inc.r);
      out.push(refA ? contact(nOut, pRef, pInc) : contact(nOut, pInc, pRef));
    }
  }
  // the four contacts of many that hold best: the deepest, the furthest from it, then the two that span most
  function reduce(pts, n) {
    const keep = [pts.reduce((a, b) => (b.s < a.s ? b : a))];
    const far = (f) => pts.reduce((best, p) => (f(p) > f(best) ? p : best), pts[0]);
    keep.push(far(p => len(sub(p.p, keep[0].p))));
    const area = (a, b, c) => dot(cross(sub(b.p, a.p), sub(c.p, a.p)), n);
    const c = far(p => Math.abs(area(keep[0], keep[1], p))); keep.push(c);
    // the fourth: the one furthest outside the triangle of the three (inside it, the three parts add up to the whole)
    keep.push(far(p => Math.abs(area(keep[0], keep[1], p)) + Math.abs(area(keep[1], c, p)) + Math.abs(area(c, keep[0], p))));
    return [...new Set(keep)];
  }
  // a shape on the ground (the flat plane at height H)
  function ground(A, h, margin) {
    const out = [], n = [0, 1, 0], at = p => { const s = p[1] - A.r - h; if (s <= margin) out.push(contact(n, addS(p, n, -A.r), [p[0], h, p[2]])); };
    if (A.kind === 'sphere') at(A.c);
    else if (A.kind === 'capsule') { at(A.a); at(A.b); }
    else {
      let pts = A.V.map(p => ({ p, s: p[1] - A.r - h })).filter(x => x.s <= margin);
      if (pts.length > 4) pts = reduce(pts, n);
      for (const x of pts) at(x.p);
    }
    return out;
  }

  // ---------- the world ----------
  // kg a cubic metre, by what a thing looks made of
  const DENSITY = { 'worn-metal': 7800, steel: 7800, chrome: 7800, aluminium: 2700, satin: 2700, copper: 8900, gold: 19300, 'rose-gold': 15000,
    rust: 7500, glass: 2500, lens: 2500, frosted: 2500, wood: 650, paper: 700, plaster: 1200, concrete: 2400, marble: 2700, ceramic: 2300,
    rubber: 1100, plastic: 950, paint: 1000, leatherette: 900, 'soft-touch': 950, carbon: 1600, velvet: 300, pearl: 2700, holo: 950, glow: 950, liquid: 1000 };

  function world(opt = {}) {
    const W = {
      dt: opt.dt || 1 / 60, substeps: opt.substeps || 16, jointPasses: opt.jointPasses || 3, gravity: opt.gravity || [0, -9.81, 0], ground: opt.ground === undefined ? 0 : opt.ground,
      water: opt.water ?? null, wind: opt.wind || [0, 0, 0], gust: opt.gust ?? .35, unstick: opt.unstick ?? 1, contactPasses: opt.contactPasses || 2, soften: opt.soften ?? 1e-4,
      bodies: [], joints: [], cloths: [], keep: [], time: 0, frame: 0, contacts: [], forces: [], want: [],
    };
    // A body: SHAPES in its own frame ({kind: 'sphere', r} | {kind: 'capsule', r, h} | {kind: 'poly', poly, r}, each
    // with p and q, where it sits), placed at X turned by Q. Fixed bodies never move; a keyed one moves where its
    // KEYED(t) says ({x, q}) and pushes whatever is in the way, until FREE (seconds), when it falls with the speed
    // it had.
    W.addBody = (o) => {
      const shapes = (o.shapes || []).map(s => ({ kind: s.kind, r: +s.r || 0, h: +s.h || 0, poly: s.poly, p: s.p || [0, 0, 0], q: s.q || [0, 0, 0, 1] }));
      const b = { id: o.id ?? W.bodies.length, n: W.bodies.length, shapes, x: o.x || [0, 0, 0], q: qnorm(o.q || [0, 0, 0, 1]), v: o.v || [0, 0, 0], w: o.w || [0, 0, 0],
        friction: o.friction ?? .5, bounce: o.bounce ?? .2, fixed: !!o.fixed, keyed: o.keyed || null, free: o.free ?? Infinity, invM: 0, invI: [0, 0, 0],
        toLocal: { p: [0, 0, 0], q: [0, 0, 0, 1] }, still: 0, asleep: false, group: o.group ?? null, user: o.user, linDamp: o.linDamp ?? .02, angDamp: o.angDamp ?? .05 };
      if (!b.fixed) {
        // where its mass is: its body frame is its middle, turned to its axes of turning, so its turning is three numbers
        let vol = 0, cov = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], m1 = [0, 0, 0];
        for (const s of shapes) { const m = shapeMass(s); vol += m.vol; m1 = add(m1, mul(m.mid, m.vol)); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) cov[i][j] += m.cov[i][j]; }
        vol = Math.max(vol, 1e-9);
        const mass = o.mass > 0 ? +o.mass : vol * (o.density || 1000), k = mass / vol, com = mul(m1, 1 / vol);
        for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) cov[i][j] = (cov[i][j] - vol * com[i] * com[j]) * k;
        const tr = cov[0][0] + cov[1][1] + cov[2][2], I = cov.map((r, i) => r.map((v, j) => (i === j ? tr : 0) - v));
        const { values, axes } = eigen(I);
        if (dot(cross(axes[0], axes[1]), axes[2]) < 0) axes[2] = mul(axes[2], -1);
        const big = Math.max(...values), rq = qfromAxes(...axes);
        b.mass = mass; b.vol = vol; b.invM = 1 / mass; b.invI = values.map(v => 1 / Math.max(v, big * .02, 1e-9));
        // the shapes again, now in the body frame
        const inv = qconj(rq);
        for (const s of shapes) { s.p = qrot(inv, sub(s.p, com)); s.q = qnorm(qmul(inv, s.q)); }
        b.toLocal = { p: qrot(inv, mul(com, -1)), q: inv };
        // the body frame where the thing's own frame is
        b.x = add(b.x, qrot(b.q, com)); b.q = qnorm(qmul(b.q, rq));
      }
      b.size = Math.max(...shapes.map(s => len(s.p) + s.r + (s.kind === 'capsule' ? s.h : s.kind === 'poly' ? Math.max(...s.poly.verts.map(len)) : 0)), .01);
      b.px = b.x.slice(); b.pq = b.q.slice();
      W.bodies.push(b);
      return b;
    };
    // where a thing's own frame is, from its body's, and the other way round
    W.pose = b => ({ x: add(b.x, qrot(b.q, b.toLocal.p)), q: qnorm(qmul(b.q, b.toLocal.q)) });
    const fromProp = (b, P) => { const q = qnorm(qmul(P.q, qconj(b.toLocal.q))); return { x: sub(P.x, qrot(q, b.toLocal.p)), q }; };
    W.fromProp = fromProp;
    // push body B for time H by force F (newtons, through its middle) and turning T (newton metres)
    W.push = (b, F, T, h) => { if (!live(b) && !(b && b.invM > 0 && !b.fixed && !(b.keyed && !b.letGo))) return; b.asleep = false;
      b.v = addS(b.v, F, h * b.invM); b.kickDv = (b.kickDv || 0) + len(F) * h * b.invM; if (T) b.w = add(b.w, iI(b, mul(T, h))); };
    // a joint: between bodies A and B (B null: the world), at ANCHOR in the world as they are now, along AXIS (a
    // hinge's turning axis, a slider's way), with limits (MIN, MAX: radians for a hinge, metres for a slider) and a
    // motor: TARGET (an angle or a place to hold, or a function of time) with STIFFNESS (0 to 1), or SPEED.
    W.addJoint = (o) => {
      const A = o.a, B = o.b || null, anchor = o.anchor || (A ? A.x : [0, 0, 0]), axis = norm(o.axis || [1, 0, 0]);
      const ref = norm(cross(axis, Math.abs(axis[1]) < .9 ? [0, 1, 0] : [1, 0, 0])), frame = qfromAxes(axis, cross(ref, axis), ref);
      const loc = (b, p) => b ? qrot(qconj(b.q), sub(p, b.x)) : p, locq = b => b ? qnorm(qmul(qconj(b.q), frame)) : frame;
      const j = { kind: o.kind || 'ball', a: A, b: B, ra: loc(A, anchor), rb: loc(B, o.anchorB || anchor), fa: locq(A), fb: locq(B),
        min: o.min ?? null, max: o.max ?? null, target: o.target ?? null, stiffness: o.stiffness ?? 1, speed: o.speed ?? null, damping: o.damping ?? 0,
        length: o.length ?? null, k: o.k ?? 1000, user: o.user, angle: 0 };
      if (j.kind === 'spring' || j.kind === 'rope') j.length ??= len(sub(o.anchorB || anchor, anchor)), j.ra = loc(A, anchor), j.rb = loc(B, o.anchorB || anchor);
      // a body a motor drives never sleeps
      if (j.target != null || j.speed != null) for (const b of [A, B]) if (b) b.noSleep = true;
      // two things joined do not bump into each other where they meet, unless asked to
      if (A && B && !o.collide) { (A.apart ??= new Set()).add(B); (B.apart ??= new Set()).add(A); }
      W.joints.push(j); return j;
    };
    // a cloth: COLS x ROWS points, POINTS(i, j) where each starts, MASS in all, PINNED(i, j) true where it is held
    // (and PIN(i, j, t) where a held point is at T, if it moves), STRETCH, BEND (0 floppy to 1 stiff), THICK (m)
    W.addCloth = (o) => {
      const nx = o.cols, ny = o.rows, n = nx * ny, x = new Float64Array(n * 3), v = new Float64Array(n * 3), w = new Float64Array(n);
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const k = j * nx + i, p = o.points(i, j); x[k * 3] = p[0]; x[k * 3 + 1] = p[1]; x[k * 3 + 2] = p[2];
        w[k] = o.pinned?.(i, j) ? 0 : n / Math.max(o.mass || 1, 1e-4); }
      // the links go in by kind, the edges first, then the diagonals, then the bends: mixed in point by point, a fine cloth
      // swept in one pass gains energy each step and shakes itself apart
      const kinds = [[], [], []];
      const link = (a, b, comp, kind = 0) => { const d = Math.hypot(x[a * 3] - x[b * 3], x[a * 3 + 1] - x[b * 3 + 1], x[a * 3 + 2] - x[b * 3 + 2]); kinds[kind].push(a, b, d, comp); };
      const st = Math.max(0, 1 - clamp(o.stretch ?? .95, 0, 1)) * 1e-6, bend = (1 - clamp(o.bend ?? .3, 0, 1)) ** 3 * .05 + 1e-6, shear = st * 4 + 1e-7;
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const k = j * nx + i;
        if (i + 1 < nx) link(k, k + 1, st); if (j + 1 < ny) link(k, k + nx, st);
        if (i + 1 < nx && j + 1 < ny) { link(k, k + nx + 1, shear, 1); link(k + 1, k + nx, shear, 1); }
        if (i + 2 < nx) link(k, k + 2, bend, 2); if (j + 2 < ny) link(k, k + 2 * nx, bend, 2); }
      const links = kinds.flat();
      const c = { nx, ny, n, x, v, w, p: new Float64Array(n * 3), links: Float64Array.from(links), thick: o.thick ?? .008, friction: o.friction ?? .5,
        drag: clamp(o.drag ?? 1, 0, 4), turbulence: clamp(o.turbulence ?? 0, 0, 1), damping: clamp(o.damping ?? .48012, 0, 8),
        passes: clamp(Math.round(o.passes ?? 1), 1, 4), selfCollision: o.selfCollision === true,
        pin: o.pin || null, pinned: [], user: o.user, lift: o.lift ?? 1 };
      for (let k = 0; k < n; k++) if (!w[k]) c.pinned.push(k, k % nx, Math.floor(k / nx));
      W.cloths.push(c); return c;
    };

    // ----- one frame: found contacts, then the small steps -----
    W.step = () => {
      // more steps when something asks for them this frame (magnets closing fast: their pull changes quickly with the gap)
      const ns = Math.min(W.maxSubsteps || 1024, Math.max(W.substeps, ...W.want.map(f => f() || 0))); W.substepsNow = ns;
      const T0 = W.time, dt = W.dt, h = dt / ns;
      // keyed bodies: where they are at the start of the frame and where they will be at its end
      for (const b of W.bodies) if (b.keyed && T0 < b.free) { b.k0 = fromProp(b, b.keyed(T0)); b.k1 = fromProp(b, b.keyed(T0 + dt)); }
      // a keyed body let go: off with the speed it had
      for (const b of W.bodies) if (b.keyed && !b.letGo && T0 >= b.free) { b.letGo = true; const a = fromProp(b, b.keyed(T0 - dt)), c = fromProp(b, b.keyed(T0));
        b.v = add(mul(sub(c.x, a.x), 1 / dt), b.kick || [0, 0, 0]); const dq = qmul(c.q, qconj(a.q)), s = dq[3] < 0 ? -2 : 2; b.w = add(mul([dq[0], dq[1], dq[2]], s / dt), b.spinKick || [0, 0, 0]); b.asleep = false; }
      const moving = b => !b.fixed && !(b.keyed && T0 < b.free);
      const placedAll = W.bodies.map(b => b.shapes.map(s => placed(b, s)));
      W.placed = placedAll;
      // what might touch: boxes round each body, grown by how far it can go this frame
      const boxes = W.bodies.map((b, i) => { const ps = placedAll[i]; if (!ps.length) return null;
        const g = (len(b.v) + len(b.w) * b.size) * dt + .01, lo = [0, 1, 2].map(k => Math.min(...ps.map(p => p.lo[k])) - g), hi = [0, 1, 2].map(k => Math.max(...ps.map(p => p.hi[k])) + g);
        return { b, i, lo, hi, g }; }).filter(Boolean);
      const order = boxes.slice().sort((a, b) => a.lo[0] - b.lo[0] || a.i - b.i);
      const contacts = [];
      const add2 = (A, B, ca, cb, list, margin, sa, sb) => {
        for (const c of list) {
          const ra = qrot(qconj(A.q), sub(c.pa, A.x)), rb = B ? qrot(qconj(B.q), sub(c.pb, B.x)) : c.pb;
          contacts.push({ a: A, b: B, n: c.n, ra, rb, mu: B ? Math.sqrt(ca.friction * (cb?.friction ?? .5)) : ca.friction * .5 + .5 * (W.groundFriction ?? .6),
            e: Math.max(ca.bounce, cb ? cb.bounce : W.groundBounce ?? .3), lambda: 0, sep0: c.sep, margin,
            // a ball touches where its surface faces the other thing, wherever it has rolled to since the frame began
            roundA: sa?.kind === 'sphere' ? { p: sa.shape.p, r: sa.r } : null, roundB: sb?.kind === 'sphere' ? { p: sb.shape.p, r: sb.r } : null });
        }
      };
      for (let i = 0; i < order.length; i++) {
        const P = order[i]; const A = P.b, ma = moving(A);
        for (let j = i + 1; j < order.length; j++) {
          const Q = order[j]; if (Q.lo[0] > P.hi[0]) break;
          const B = Q.b, mb = moving(B);
          if (!ma && !mb) continue;
          if (A.group != null && A.group === B.group) continue;
          if (A.apart?.has(B)) continue;
          if (A.asleep && B.asleep) continue;
          if ((!ma || A.asleep) && (!mb || B.asleep)) continue;
          if (P.lo[1] > Q.hi[1] || Q.lo[1] > P.hi[1] || P.lo[2] > Q.hi[2] || Q.lo[2] > P.hi[2]) continue;
          const margin = P.g + Q.g;
          // the moving one first
          const [X, Y, xi, yi] = ma ? [A, B, P.i, Q.i] : [B, A, Q.i, P.i];
          for (const sa of placedAll[xi]) for (const sb of placedAll[yi]) {
            if (sa.lo[0] > sb.hi[0] + margin || sb.lo[0] > sa.hi[0] + margin || sa.lo[1] > sb.hi[1] + margin || sb.lo[1] > sa.hi[1] + margin || sa.lo[2] > sb.hi[2] + margin || sb.lo[2] > sa.hi[2] + margin) continue;
            add2(X, Y, X, Y, collide(sa, sb, margin), margin, sa, sb);
          }
        }
        if (W.ground != null && ma && P.lo[1] < W.ground + P.g) for (const s of placedAll[P.i]) add2(A, null, A, null, ground(s, W.ground, P.g), P.g, s, null);
      }
      // a sleeping body woken by an awake one touching it, or by a joint
      for (const c of contacts) if (c.b && (c.a.asleep !== c.b.asleep)) { const awake = c.a.asleep ? c.b : c.a;
        if (!awake.fixed && len(awake.v) + len(awake.w) * awake.size > .05) for (const b of [c.a, c.b]) { b.asleep = false; b.still = 0; } }
      // and a joint to something awake, or a keyed body that moves, wakes it too
      for (const j of W.joints) if (!j.off && j.a && j.b && j.a.asleep !== j.b.asleep) for (const b of [j.a, j.b]) { b.asleep = false; b.still = 0; }
      W.contacts = contacts;
      // the contacts between the same two things are put right together
      const gm = new Map(); for (const c of contacts) { const k = c.a.n + ':' + (c.b ? c.b.n : '-'); let gr = gm.get(k); if (!gr) gm.set(k, gr = []); gr.push(c); }
      W.groups = [...gm.values()];
      for (let s = 0; s < ns; s++) { W.since = (s + 1) * h; sub1(h, T0 + (s + 1) * h, (s + 1) / ns, moving); }
      W.time = T0 + dt; W.frame++;
      for (const j of W.joints) { const n = Math.max(1, j.sub || 0); j.force = mul(j.accF || [0, 0, 0], 1 / n); j.torque = (j.accT || 0) / n; j.accF = [0, 0, 0]; j.accT = 0; j.sub = 0; }
      sleep(moving);
      for (const k of W.keep) k.after?.();
    };
    // one small step: move everything on, put right what is wrong, then read the speeds back
    function sub1(h, t, f, moving) {
      const g = W.gravity;
      // springs soft enough for the step pull as forces, on the speeds (symplectic Euler): a spring put right as a soft
      // joint loses a little of its swing every step, a quarter of it in ten swings; as a force it keeps it. A stiff
      // spring (one that would swing more than a twentieth of a turn in a step) stays a soft joint, which never blows up.
      for (const j of W.joints) { j.asForce = false;
        if (j.off || j.kind !== 'spring') continue;
        const A = j.a, B = j.b, pa = worldPt(A, j.ra), pb = worldPt(B, j.rb), d = sub(pb, pa), l = len(d); if (l < 1e-9) continue;
        const n = mul(d, 1 / l), ra = A ? sub(pa, A.x) : [0, 0, 0], rb = B ? sub(pb, B.x) : [0, 0, 0], w = give(A, ra, n) + give(B, rb, n), k = Math.max(+j.k || 1, 1e-6);
        if (Math.sqrt(k * w) * h > .3) continue;
        j.asForce = true;
        let F = k * (l - j.length);
        if (j.damping) { const va = A ? add(A.v, cross(A.w, ra)) : [0, 0, 0], vb = B ? add(B.v, cross(B.w, rb)) : [0, 0, 0]; F += j.damping * dot(sub(vb, va), n) / Math.max(w, 1e-9) * .1; }
        const J = mul(n, F * h);
        if (live(A)) { A.v = addS(A.v, J, A.invM); A.w = add(A.w, iI(A, cross(ra, J))); }
        if (live(B)) { B.v = addS(B.v, J, -B.invM); B.w = sub(B.w, iI(B, cross(rb, J))); }
        j.accF = add(j.accF || [0, 0, 0], mul(n, F)); if (!j.sub) j.sub = 0; j.sub++;
      }
      // other forces (magnets): each a function of the step that pushes on the speeds with W.push
      if (W.forces.length) { for (const b of W.bodies) b.kickDv = 0; for (const fn of W.forces) fn(h, t); }
      for (const b of W.bodies) {
        b.px = b.x; b.pq = b.q;
        if (b.keyed && b.k0 && !b.letGo) { b.x = add(b.k0.x, mul(sub(b.k1.x, b.k0.x), f)); b.q = slerp(b.k0.q, b.k1.q, f); continue; }
        if (!moving(b) || b.asleep) continue;
        b.v = addS(b.v, g, h);
        if (W.water != null) float(b, h);
        b.x = addS(b.x, b.v, h);
        // turning: with the torque from turning about an axis it does not like (gyroscopic), kept as it was
        const wl = qrot(qconj(b.q), b.w), I = b.invI.map(v => 1 / v), Iw = [I[0] * wl[0], I[1] * wl[1], I[2] * wl[2]], gy = cross(wl, Iw);
        const wl2 = [wl[0] - h * b.invI[0] * gy[0], wl[1] - h * b.invI[1] * gy[1], wl[2] - h * b.invI[2] * gy[2]];
        b.w = qrot(b.q, wl2);
        b.q = qspin(b.q, b.w, h);
      }
      for (const c of W.cloths) clothMove(c, h, t);
      // joints twice: a light body held far from its middle turns on the first pass and is pulled home on the second
      for (let it = 0; it < W.jointPasses; it++) for (const j of W.joints) joint(j, h, t, it);
      // contacts, a pair of things at a time, the pairs the other way round every other step, so the order they are put
      // right in leaves no lean
      W.flip = !W.flip; const gs = W.flip ? W.groups : W.groups.slice().reverse();
      for (let pass = 0; pass < W.contactPasses; pass++) for (const G of gs) touchGroup(G, h, pass);
      for (const c of W.cloths) {
        for (let pass = 0; pass < c.passes; pass++) clothLinks(c, h);
        if (c.selfCollision) clothSelfTouch(c);
        clothTouch(c, h);
      }
      for (const b of W.bodies) {
        if (b.keyed && b.k0 && !b.letGo) { b.v = mul(sub(b.x, b.px), 1 / h); b.w = qrate(b.q, b.pq, h); continue; }
        if (!moving(b) || b.asleep) continue;
        b.pv = b.v; b.pw = b.w;
        b.v = mul(sub(b.x, b.px), 1 / h);
        b.w = qrate(b.q, b.pq, h);
        // air: a little drag
        b.v = mul(b.v, Math.max(0, 1 - b.linDamp * h)); b.w = mul(b.w, Math.max(0, 1 - b.angDamp * h));
      }
      for (const G of gs) touchSpeedGroup(G, h);
      for (const j of W.joints) jointSpeed(j, h);
      for (const c of W.cloths) clothSpeed(c, h);
    }
    function slerp(a, b, f) {
      let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]; const bb = d < 0 ? (d = -d, b.map(v => -v)) : b;
      if (d > .9995) return qnorm(a.map((v, i) => v + (bb[i] - v) * f));
      const th = Math.acos(d), s = Math.sin(th), wa = Math.sin((1 - f) * th) / s, wb = Math.sin(f * th) / s;
      return a.map((v, i) => v * wa + bb[i] * wb);
    }
    // ----- how much a body gives at a point, pushed along N -----
    const iI = (b, v) => { if (!b || !b.invM) return [0, 0, 0]; const l = qrot(qconj(b.q), v); return qrot(b.q, [l[0] * b.invI[0], l[1] * b.invI[1], l[2] * b.invI[2]]); };
    const live = b => b && b.invM > 0 && !b.asleep && !(b.keyed && !b.letGo);
    const give = (b, r, n) => { if (!live(b)) return 0; const rn = cross(r, n); return b.invM + dot(rn, iI(b, rn)); };
    // push the point R of A by P, and the point R of B by -P
    function shove(A, B, ra, rb, p) {
      if (live(A)) { A.x = addS(A.x, p, A.invM); A.q = qspin(A.q, iI(A, cross(ra, p))); }
      if (live(B)) { B.x = addS(B.x, p, -B.invM); B.q = qspin(B.q, iI(B, cross(rb, p)), -1); }
    }
    // move A's point by D relative to B's, as far as their masses share it; COMP is how soft it is (0 rigid)
    function pull(A, B, ra, rb, d, h, comp = 0) {
      const c = len(d); if (c < 1e-12) return 0;
      const n = mul(d, 1 / c), w = give(A, ra, n) + give(B, rb, n), a = comp / (h * h); if (w + a < 1e-12) return 0;
      const dl = c / (w + a); shove(A, B, ra, rb, mul(n, dl)); return dl;
    }
    // turn A by PHI relative to B
    function twist(A, B, phi, h, comp = 0) {
      const th = len(phi); if (th < 1e-12) return;
      const n = mul(phi, 1 / th), wa = live(A) ? dot(n, iI(A, n)) : 0, wb = live(B) ? dot(n, iI(B, n)) : 0, a = comp / (h * h); if (wa + wb + a < 1e-12) return;
      const p = mul(n, th / (wa + wb + a));
      if (live(A)) A.q = qspin(A.q, iI(A, p)); if (live(B)) B.q = qspin(B.q, iI(B, p), -1);
    }
    // the same along one way, with the push kept over a step's passes, so a soft joint (a spring, a motor) is as soft as
    // it says however many passes it gets (XPBD): without it, three passes make a spring three times as stiff
    const lam = (j, key, it) => { j.lam ||= {}; if (!it || j.lam[key] == null) j.lam[key] = 0; return j.lam[key]; };
    function twistAxis(A, B, n, err, h, comp, j, key, it) {
      const wa = live(A) ? dot(n, iI(A, n)) : 0, wb = live(B) ? dot(n, iI(B, n)) : 0, a = comp / (h * h); if (wa + wb + a < 1e-12) return 0;
      const l0 = lam(j, key, it), dl = (err - a * l0) / (wa + wb + a); j.lam[key] = l0 + dl;
      const p = mul(n, dl); if (live(A)) A.q = qspin(A.q, iI(A, p)); if (live(B)) B.q = qspin(B.q, iI(B, p), -1); return dl;
    }
    function pullAxis(A, B, ra, rb, n, err, h, comp, j, key, it) {
      const w = give(A, ra, n) + give(B, rb, n), a = comp / (h * h); if (w + a < 1e-12) return 0;
      const l0 = lam(j, key, it), dl = (err - a * l0) / (w + a); j.lam[key] = l0 + dl; shove(A, B, ra, rb, mul(n, dl)); return dl;
    }
    // a point of A held to a point of B in all three ways at once: the push is found from how the two give in every
    // direction together (a 3 x 3 solve), not one direction after another. One direction at a time, a light body held
    // far from its middle turns about itself instead of swinging, and a pendulum on a small weight runs slow.
    // RA and RB are the arms as they were at the start of the step: putting the point back along the directions it was
    // held in then (as SHAKE does), not the ones it has drifted to, keeps a swing's energy; the other way a pendulum
    // loses a tenth of its swing in a few seconds, a little more every step gravity pulls it off its circle.
    function pull3(A, B, ra, rb, d, h, comp = 0) {
      if (len(d) < 1e-14) return [0, 0, 0];
      const K = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], a = comp / (h * h);
      for (let k = 0; k < 3; k++) { const e = [0, 0, 0]; e[k] = 1; let col = mul(e, a);
        if (live(A)) col = add(add(col, mul(e, A.invM)), mul(cross(ra, iI(A, cross(ra, e))), -1));
        if (live(B)) col = add(add(col, mul(e, B.invM)), mul(cross(rb, iI(B, cross(rb, e))), -1));
        for (let i = 0; i < 3; i++) K[i][k] = col[i]; }
      const [[a0, a1, a2], [b0, b1, b2], [c0, c1, c2]] = K, det = a0 * (b1 * c2 - b2 * c1) - a1 * (b0 * c2 - b2 * c0) + a2 * (b0 * c1 - b1 * c0);
      if (Math.abs(det) < 1e-24) return [0, 0, 0];
      const inv = [[b1 * c2 - b2 * c1, a2 * c1 - a1 * c2, a1 * b2 - a2 * b1], [b2 * c0 - b0 * c2, a0 * c2 - a2 * c0, a2 * b0 - a0 * b2], [b0 * c1 - b1 * c0, a1 * c0 - a0 * c1, a0 * b1 - a1 * b0]];
      const p = [0, 1, 2].map(i => (inv[i][0] * d[0] + inv[i][1] * d[1] + inv[i][2] * d[2]) / det);
      shove(A, B, ra, rb, p); return p;
    }
    const worldPt = (b, r) => b ? add(b.x, qrot(b.q, r)) : r;
    const worldPtPrev = (b, r) => b ? add(b.px, qrot(b.pq, r)) : r;
    // ----- a contact, kept apart, with friction that holds until it slips -----
    function touch(c, h, pass = 0) {
      // things that started the frame well inside each other (placed so) come apart gently, UNSTICK m/s, not thrown apart in one step
      if (!pass) { c.on = false; c.lambda = 0; }
      const A = c.a, B = c.b, pa = worldPt(A, c.ra), pb = worldPt(B, c.rb), d = dot(sub(pb, pa), c.n) - (-(c.sep0 || 0) > .02 ? Math.max(0, -c.sep0 - W.unstick * (W.since || 0)) : 0);
      if (d <= 0) return;
      const ra = sub(pa, A.x), rb = B ? sub(pb, B.x) : [0, 0, 0];
      const w = give(A, ra, c.n) + give(B, rb, c.n); if (w < 1e-12) return;
      const dl = d / w; shove(A, B, ra, rb, mul(c.n, dl)); c.lambda += dl; c.on = true;
      // static friction: the touching points do not slide past each other while it holds
      const pa2 = worldPt(A, c.ra), pb2 = worldPt(B, c.rb);
      const dp = sub(sub(pa2, worldPtPrev(A, c.ra)), sub(pb2, worldPtPrev(B, c.rb))), dt = addS(dp, c.n, -dot(dp, c.n)), l = len(dt);
      if (l < 1e-12) return;
      const tn = mul(dt, -1 / l), wt = give(A, ra, tn) + give(B, rb, tn); if (wt < 1e-12) return;
      const lt = l / wt;
      if (lt < c.mu * 1.15 * c.lambda) shove(A, B, ra, rb, mul(tn, lt));
    }
    // the round ones' touching point, moved to where the ball's surface faces the other thing now
    function replace(c) {
      if (c.roundA) { const pa = sub(worldPt(c.a, c.roundA.p), mul(c.n, c.roundA.r)); c.ra = qrot(qconj(c.a.q), sub(pa, c.a.x)); }
      if (c.roundB && c.b) { const pb = add(worldPt(c.b, c.roundB.p), mul(c.n, c.roundB.r)); c.rb = qrot(qconj(c.b.q), sub(pb, c.b.x)); }
    }
    const unstickOf = c => -(c.sep0 || 0) > .02 ? Math.max(0, -c.sep0 - W.unstick * (W.since || 0)) : 0;
    // how far each of a pair's touching points moves along its normal for a push at each of them: K[i][j]
    function kmat(A, B, L) {
      const ua = L.map(e => live(A) ? cross(e.ra, e.n) : null), ub = L.map(e => live(B) ? cross(e.rb, e.n) : null);
      const ia = ua.map(u => u && iI(A, u)), ib = ub.map(u => u && iI(B, u)), im = (live(A) ? A.invM : 0) + (live(B) ? B.invM : 0);
      return L.map((e, i) => L.map((f, j) => im * dot(e.n, f.n) + (ua[i] ? dot(ua[i], ia[j]) : 0) + (ub[i] ? dot(ub[i], ib[j]) : 0)));
    }
    // K x = r by elimination; a little added down the middle, so four corners of a face (one more than a flat face
    // needs) share the push evenly instead of failing
    function solveK(K, r) {
      const m = r.length, M2 = K.map((row, i) => row.slice()), x = r.slice(), big = Math.max(...K.map((row, i) => Math.abs(row[i])), 1e-30);
      for (let i = 0; i < m; i++) M2[i][i] += big * W.soften;
      for (let c = 0; c < m; c++) {
        let p = c; for (let i = c + 1; i < m; i++) if (Math.abs(M2[i][c]) > Math.abs(M2[p][c])) p = i;
        if (p !== c) { [M2[p], M2[c]] = [M2[c], M2[p]]; [x[p], x[c]] = [x[c], x[p]]; }
        const d = M2[c][c]; if (Math.abs(d) < 1e-30) return null;
        for (let i = c + 1; i < m; i++) { const f = M2[i][c] / d; if (!f) continue; for (let k = c; k < m; k++) M2[i][k] -= f * M2[c][k]; x[i] -= f * x[c]; }
      }
      for (let i = m - 1; i >= 0; i--) { let s2 = x[i]; for (let k = i + 1; k < m; k++) s2 -= M2[i][k] * x[k]; x[i] = s2 / M2[i][i]; }
      return x;
    }
    // a pair's touching points kept apart all at once: the pushes that leave every one of them just touching, found
    // together, so a box on a floor is lifted straight and none of its corners is put right at the others' expense
    // (one corner at a time tips it a little every step, and a tall stack walks and falls)
    function touchGroup(G, h, pass) {
      if (G.length === 1 || G.length > 8) { for (const c of G) { replace(c); touch(c, h, pass); } return; }
      const A = G[0].a, B = G[0].b;
      if (!pass) for (const c of G) { c.on = false; c.lambda = 0; }
      let act = [];
      for (const c of G) { replace(c); const pa = worldPt(A, c.ra), pb = worldPt(B, c.rb), d = dot(sub(pb, pa), c.n) - unstickOf(c);
        if (d > 0) act.push({ c, n: c.n, d, ra: sub(pa, A.x), rb: B ? sub(pb, B.x) : [0, 0, 0] }); }
      let lam = null;
      for (let round = 0; round < 4 && act.length; round++) {
        lam = solveK(kmat(A, B, act), act.map(e => e.d)); if (!lam) { act = []; break; }
        // a push can only push: a point it would have to pull is let go, and the rest found again
        if (lam.every(l => l >= 0)) break;
        act = act.filter((e, i) => lam[i] > 0); lam = null;
      }
      if (!lam || !act.length) return;
      act.forEach((e, i) => { shove(A, B, e.ra, e.rb, mul(e.n, lam[i])); e.c.lambda += lam[i]; e.c.on = true; });
      // static friction, a point at a time, the other way round every other step, out of what the whole pair can hold:
      // the first point to hold stops the slide for all of them, so it may use the others' share of the grip
      // static friction for the pair as a whole: the sideways pushes that stop every touching point sliding, found
      // together; if what they add up to is within the grip (static friction times the pair's push), they hold, and
      // otherwise the pair slides and sliding friction takes over. Point by point, a box held at one corner tips
      // instead, and a box on a slope steeper than its friction allows would stay put.
      if (!pass) G.held = 0;
      const L = [];
      for (const e of act) { const c = e.c, pa2 = worldPt(A, c.ra), pb2 = worldPt(B, c.rb), ra = sub(pa2, A.x), rb = B ? sub(pb2, B.x) : [0, 0, 0];
        const dp = sub(sub(pa2, worldPtPrev(A, c.ra)), sub(pb2, worldPtPrev(B, c.rb)));
        const t1 = norm(cross(c.n, Math.abs(c.n[0]) < .9 ? [1, 0, 0] : [0, 1, 0])), t2 = cross(c.n, t1);
        L.push({ n: t1, ra, rb, r: -dot(dp, t1) }, { n: t2, ra, rb, r: -dot(dp, t2) }); }
      if (!L.some(e => Math.abs(e.r) > 1e-14)) return;
      const x = solveK(kmat(A, B, L), L.map(e => e.r)); if (!x) return;
      let need = 0; for (let i = 0; i < x.length; i += 2) need += Math.hypot(x[i], x[i + 1]);
      const grip = G[0].mu * 1.15 * G.reduce((t, c) => t + (c.on ? c.lambda : 0), 0) - G.held;
      if (need <= grip) { L.forEach((e, i) => shove(A, B, e.ra, e.rb, mul(e.n, x[i]))); G.held += need; }
    }
    // static friction: the touching points do not slide past each other while it holds
    function stick(c, budget) {
      const A = c.a, B = c.b, pa2 = worldPt(A, c.ra), pb2 = worldPt(B, c.rb), ra = sub(pa2, A.x), rb = B ? sub(pb2, B.x) : [0, 0, 0];
      const dp = sub(sub(pa2, worldPtPrev(A, c.ra)), sub(pb2, worldPtPrev(B, c.rb))), dt = addS(dp, c.n, -dot(dp, c.n)), l = len(dt);
      if (l < 1e-12) return;
      const tn = mul(dt, -1 / l), wt = give(A, ra, tn) + give(B, rb, tn); if (wt < 1e-12) return;
      const lt = l / wt;
      if (lt < budget.left) { shove(A, B, ra, rb, mul(tn, lt)); budget.left -= lt; }
    }
    function touchSpeedGroup(G, h) {
      if (G.length === 1 || G.length > 8) { for (const c of G) touchSpeed(c, h); return; }
      const on = G.filter(c => c.on); if (!on.length) return;
      for (const c of on) touchSpeed(c, h, true);
      // the bounce, for the pair's points together
      const A = G[0].a, B = G[0].b, vel = (b, r, v, w) => b ? add(v || b.v, cross(w || b.w, r)) : [0, 0, 0];
      const L = on.map(c => { const ra = qrot(A.q, c.ra), rb = B ? qrot(B.q, c.rb) : [0, 0, 0], vn = dot(sub(vel(A, ra), vel(B, rb)), c.n);
        const v0 = sub(live(A) ? vel(A, ra, A.pv, A.pw) : vel(A, ra), live(B) ? vel(B, rb, B.pv, B.pw) : vel(B, rb)), vn0 = dot(v0, c.n);
        const e = Math.abs(vn0) < Math.max(2 * Math.sqrt(2 * len(W.gravity) * h), 3 * ((A.kickDv || 0) + (B?.kickDv || 0))) ? 0 : c.e; return { c, n: c.n, ra, rb, want: Math.max(-e * vn0, 0) - vn }; });
      const x = solveK(kmat(A, B, L), L.map(e => e.want)); if (!x) return;
      L.forEach((e, i) => { const P = x[i]; if (live(A)) { A.v = addS(A.v, e.n, P * A.invM); A.w = add(A.w, iI(A, cross(e.ra, mul(e.n, P)))); }
        if (live(B)) { B.v = addS(B.v, e.n, -P * B.invM); B.w = sub(B.w, iI(B, cross(e.rb, mul(e.n, P)))); } });
    }
    // sliding friction and bounce, on the speeds (ONLYSLIDE: the bounce is done for the whole pair)
    function touchSpeed(c, h, onlySlide = false) {
      if (!c.on) return;
      const A = c.a, B = c.b, ra = qrot(A.q, c.ra), rb = B ? qrot(B.q, c.rb) : [0, 0, 0];
      const vel = (b, r, v, w) => b ? add(v || b.v, cross(w || b.w, r)) : [0, 0, 0];
      const kick = (n, P) => {
        if (live(A)) { A.v = addS(A.v, n, P * A.invM); A.w = add(A.w, iI(A, cross(ra, mul(n, P)))); }
        if (live(B)) { B.v = addS(B.v, n, -P * B.invM); B.w = sub(B.w, iI(B, cross(rb, mul(n, P)))); }
      };
      // sliding: friction can take away no more push than the contact's own push times its friction
      let v = sub(vel(A, ra, A.v, A.w), vel(B, rb, B && B.v, B && B.w)), vn = dot(v, c.n);
      const vt = addS(v, c.n, -vn), lt = len(vt);
      if (lt > 1e-9) { const tn = mul(vt, -1 / lt), wt = give(A, ra, tn) + give(B, rb, tn); if (wt > 1e-12) kick(tn, Math.min(c.mu * c.lambda / h, lt / wt)); }
      if (onlySlide) return;
      // bounce: back off at the speed it came in, times its bounce (none for a slow touch, so things come to rest)
      v = sub(vel(A, ra, A.v, A.w), vel(B, rb, B && B.v, B && B.w)); vn = dot(v, c.n);
      const v0 = sub(live(A) ? vel(A, ra, A.pv, A.pw) : vel(A, ra), live(B) ? vel(B, rb, B.pv, B.pw) : vel(B, rb)), vn0 = dot(v0, c.n);
      const e = Math.abs(vn0) < Math.max(2 * Math.sqrt(2 * len(W.gravity) * h), 3 * ((A.kickDv || 0) + (B?.kickDv || 0))) ? 0 : c.e, want = Math.max(-e * vn0, 0);
      // and no faster: pushing a thing out of what it sank into must not throw it off (it would pop and hop)
      if (Math.abs(vn - want) > 1e-9) { const wn = give(A, ra, c.n) + give(B, rb, c.n); if (wn > 1e-12) kick(c.n, (want - vn) / wn); }
    }
    // ----- joints -----
    const tgt = (v, t) => typeof v === 'function' ? v(t) : v;
    function joint(j, h, t, it = 0) {
      if (j.off || j.asForce) return;
      if (!it) { j.sub ??= 0; j.sub++; }
      const A = j.a, B = j.b, qa = A ? qmul(A.q, j.fa) : j.fa, qb = B ? qmul(B.q, j.fb) : j.fb;
      const ax = qrot(qa, [1, 0, 0]), bx = qrot(qb, [1, 0, 0]);
      let turnPush = 0;
      if (j.kind === 'hinge') {
        twist(A, B, cross(ax, bx), h);
        // the angle round the axis, from B's reference to A's
        const qa2 = A ? qmul(A.q, j.fa) : j.fa, qb2 = B ? qmul(B.q, j.fb) : j.fb, axis = qrot(qa2, [1, 0, 0]), ya = qrot(qa2, [0, 1, 0]), yb = qrot(qb2, [0, 1, 0]);
        // the angle counted on past a whole turn, so a wheel can go round and round
        const raw = Math.atan2(dot(cross(yb, ya), axis), dot(yb, ya));
        if (j.raw == null) j.turn = raw; else j.turn += angDiff(raw, j.raw);
        j.raw = raw; const ang = j.turn; j.angle = ang;
        const T = tgt(j.target, t);
        if (j.speed != null && T == null) { if (!it) { j.goal = (j.goal ?? ang) + j.speed * h; j.goal = clampAng(j.goal, j.min, j.max); } turnPush += twistAxis(A, B, axis, j.goal - ang, h, (1 - j.stiffness) * 1e-3 + 1e-7, j, 'm', it); }
        else if (T != null) turnPush += twistAxis(A, B, axis, clampAng(T, j.min, j.max) - ang, h, (1 - clamp(j.stiffness, 0, 1)) ** 2 * .05 + 1e-8, j, 'm', it);
        if (j.min != null && ang < j.min) turnPush += twistAxis(A, B, axis, j.min - ang, h, 0, j, 'lo', it);
        if (j.max != null && ang > j.max) turnPush += twistAxis(A, B, axis, j.max - ang, h, 0, j, 'hi', it);
      } else if (j.kind === 'fixed' || j.kind === 'slider') {
        const dq = qmul(qb, qconj(qa)), s = dq[3] < 0 ? -2 : 2; twist(A, B, mul([dq[0], dq[1], dq[2]], s), h);
      }
      const pa = worldPt(A, j.ra), pb = worldPt(B, j.rb), ra = A ? sub(pa, A.x) : [0, 0, 0], rb = B ? sub(pb, B.x) : [0, 0, 0];
      const d = sub(pb, pa), raP = A ? qrot(A.pq || A.q, j.ra) : [0, 0, 0], rbP = B ? qrot(B.pq || B.q, j.rb) : [0, 0, 0];
      let push = [0, 0, 0];
      if (j.kind === 'slider') {
        const a2 = qrot(A ? qmul(A.q, j.fa) : j.fa, [1, 0, 0]), s = dot(d, a2); j.angle = -s;
        const corr = addS(d, a2, -s);
        const T = tgt(j.target, t);
        push = pull3(A, B, ra, rb, corr, h);
        const pa3 = worldPt(A, j.ra), pb3 = worldPt(B, j.rb), s3 = -dot(sub(pb3, pa3), a2), r3a = sub(pa3, A ? A.x : [0, 0, 0]), r3b = B ? sub(pb3, B.x) : [0, 0, 0];
        if (T != null) turnPush += pullAxis(A, B, r3a, r3b, a2, clamp(T, j.min ?? -Infinity, j.max ?? Infinity) - s3, h, (1 - clamp(j.stiffness, 0, 1)) ** 2 * .05 + 1e-8, j, 'm', it);
        else if (j.speed != null) { if (!it) j.goal = clamp((j.goal ?? s3) + j.speed * h, j.min ?? -Infinity, j.max ?? Infinity); turnPush += pullAxis(A, B, r3a, r3b, a2, j.goal - s3, h, 1e-6, j, 'm', it); }
        const pa4 = worldPt(A, j.ra), pb4 = worldPt(B, j.rb), s4 = -dot(sub(pb4, pa4), a2), r4a = sub(pa4, A ? A.x : [0, 0, 0]), r4b = B ? sub(pb4, B.x) : [0, 0, 0];
        if (j.min != null && s4 < j.min) turnPush += pullAxis(A, B, r4a, r4b, a2, j.min - s4, h, 0, j, 'lo', it);
        if (j.max != null && s4 > j.max) turnPush += pullAxis(A, B, r4a, r4b, a2, j.max - s4, h, 0, j, 'hi', it);
      } else if (j.kind === 'spring' || j.kind === 'rope') {
        const l = len(d), dP = sub(B ? add(B.px, rbP) : j.rb, A ? add(A.px, raP) : j.ra), lP = len(dP), n = lP > 1e-9 ? mul(dP, 1 / lP) : l > 1e-9 ? mul(d, 1 / l) : null;
        // the push goes along the line as it was; how far it must go is measured along the line as it is
        const c = n && l > 1e-9 ? Math.max(.2, dot(n, mul(d, 1 / l))) : 1;
        if (n && (j.kind === 'spring' || l > j.length)) turnPush += pullAxis(A, B, raP, rbP, n, (l - j.length) / c, h, j.kind === 'spring' ? 1 / Math.max(+j.k || 1, 1e-6) : 0, j, j.kind === 'spring' ? 's' : 'r', it);
      } else push = pull3(A, B, raP, rbP, d, h);
      // what the joint does, in newtons and newton metres: what it pushed this step over the step's time squared
      const ih2 = 1 / (h * h);
      j.accF = add(j.accF || [0, 0, 0], mul(push, ih2)); j.accT = (j.accT || 0) + turnPush * ih2;
    }
    function jointSpeed(j, h) {
      if (!j.damping || j.off || j.asForce) return;
      const A = j.a, B = j.b, k = Math.min(1, j.damping * h);
      if (j.kind === 'spring' || j.kind === 'rope') {
        // a spring's damping slows the two ends coming together or apart
        const pa = worldPt(A, j.ra), pb = worldPt(B, j.rb), n = norm(sub(pb, pa)), ra = A ? sub(pa, A.x) : [0, 0, 0], rb = B ? sub(pb, B.x) : [0, 0, 0];
        const va = A ? add(A.v, cross(A.w, ra)) : [0, 0, 0], vb = B ? add(B.v, cross(B.w, rb)) : [0, 0, 0], vn = dot(sub(va, vb), n), w = give(A, ra, n) + give(B, rb, n);
        if (w < 1e-12) return; const p = mul(n, -vn * k / w);
        if (live(A)) { A.v = addS(A.v, p, A.invM); A.w = add(A.w, iI(A, cross(ra, p))); }
        if (live(B)) { B.v = addS(B.v, p, -B.invM); B.w = sub(B.w, iI(B, cross(rb, p))); }
        return;
      }
      const rel = sub(A ? A.w : [0, 0, 0], B ? B.w : [0, 0, 0]);
      twistSpeed(A, B, mul(rel, -k));
    }
    function twistSpeed(A, B, dw) {
      const l = len(dw); if (l < 1e-12) return; const n = mul(dw, 1 / l), wa = live(A) ? dot(n, iI(A, n)) : 0, wb = live(B) ? dot(n, iI(B, n)) : 0; if (wa + wb < 1e-12) return;
      const p = mul(dw, 1 / (wa + wb)); if (live(A)) A.w = add(A.w, iI(A, p)); if (live(B)) B.w = sub(B.w, iI(B, p));
    }
    const angDiff = (a, b) => { let d = a - b; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
    const clampAng = (a, lo, hi) => clamp(a, lo ?? -Infinity, hi ?? Infinity);
    // ----- floating: a body in water is held up by the water it pushes aside, and slowed by it -----
    function float(b, h) {
      const s = W.placed?.[b.n]; if (!s?.length) return;
      const lo = Math.min(...s.map(p => p.lo[1])), hi = Math.max(...s.map(p => p.hi[1])), top = W.water;
      if (lo >= top) return;
      const sunk = clamp((top - lo) / Math.max(hi - lo, 1e-6), 0, 1), vol = b.vol || b.mass / 600;
      const up = 1000 * 9.81 * vol * sunk * b.invM;
      b.v = addS(b.v, [0, 1, 0], up * h);
      b.v = mul(b.v, Math.max(0, 1 - 1.5 * sunk * h)); b.w = mul(b.w, Math.max(0, 1 - 2 * sunk * h));
    }
    // ----- cloth -----
    function clothMove(c, h, t) {
      const { x, v, w, p, n } = c, g = W.gravity;
      p.set(x);
      // the wind: blowing on each point by how square to it the cloth faces, in gusts
      const gust = 1 + W.gust * (Math.sin(t * 1.3) * .6 + Math.sin(t * 3.7 + 1) * .3 + Math.sin(t * 7.1 + 2) * .1), wd = mul(W.wind, gust);
      const nx = c.nx, ny = c.ny, area = c.area ??= clothArea(c) / n;
      for (let k = 0; k < n; k++) {
        if (!w[k]) continue;
        const i = k % nx, j = (k / nx) | 0, a = j * nx + Math.max(0, i - 1), b2 = j * nx + Math.min(nx - 1, i + 1), cc = Math.max(0, j - 1) * nx + i, d2 = Math.min(ny - 1, j + 1) * nx + i;
        const tu = [x[b2 * 3] - x[a * 3], x[b2 * 3 + 1] - x[a * 3 + 1], x[b2 * 3 + 2] - x[a * 3 + 2]], tv = [x[d2 * 3] - x[cc * 3], x[d2 * 3 + 1] - x[cc * 3 + 1], x[d2 * 3 + 2] - x[cc * 3 + 2]];
        const nn = norm(cross(tu, tv)), rel = [wd[0] - v[k * 3], wd[1] - v[k * 3 + 1], wd[2] - v[k * 3 + 2]];
        // A coherent turbulent airflow field perturbs the pressure on different folds, rather than directly
        // modifying any vertex position. No wind means no gusts. Deterministic in position and world time.
        const gustStrength = c.turbulence * len(wd);
        if (gustStrength) {
          const xx = x[k * 3], yy = x[k * 3 + 1], zz = x[k * 3 + 2];
          rel[0] += gustStrength * .25 * Math.sin(3.1 * yy + 1.4 * zz + 5.2 * t);
          rel[1] += gustStrength * .32 * Math.sin(4.6 * xx + 2.1 * zz - 6.2 * t);
          rel[2] += gustStrength * (.60 * Math.sin(5.5 * xx - 3 * yy - 7.1 * t) + .23 * Math.sin(11.8 * yy + 1.9 * xx + 12.4 * t));
        }
        const vn = dot(rel, nn);
        // pushed along its normal by the wind it meets, and dragged a little along it
        // a flat sheet square to the wind: half the air's density (1.2 kg/m³) times a drag coefficient of 1.2
        const f = .72 * area * c.drag * w[k] * c.lift;
        // Integrate quadratic air drag analytically under a locally constant wind.
        // Even light silk in a strong gust cannot gain more relative air speed in a step.
        const normalDrag = f * h * Math.abs(vn), alongDrag = .08 * f * h * len(rel);
        const nGain = normalDrag / (1 + normalDrag), aGain = alongDrag / (1 + alongDrag);
        for (let d = 0; d < 3; d++) v[k * 3 + d] += h * g[d] + nn[d] * vn * nGain
          + (rel[d] - nn[d] * vn * nGain) * aGain;
        x[k * 3] += v[k * 3] * h; x[k * 3 + 1] += v[k * 3 + 1] * h; x[k * 3 + 2] += v[k * 3 + 2] * h;
      }
      if (c.pin) for (let m = 0; m < c.pinned.length; m += 3) { const k = c.pinned[m], q = c.pin(c.pinned[m + 1], c.pinned[m + 2], t); x[k * 3] = q[0]; x[k * 3 + 1] = q[1]; x[k * 3 + 2] = q[2]; }
    }
    function clothArea(c) { let a = 0; const { x, nx, ny } = c, P = k => [x[k * 3], x[k * 3 + 1], x[k * 3 + 2]];
      for (let j = 0; j + 1 < ny; j++) for (let i = 0; i + 1 < nx; i++) { const k = j * nx + i; a += len(cross(sub(P(k + 1), P(k)), sub(P(k + nx), P(k)))); } return a; }
    function clothLinks(c, h) {
      const { x, w, links } = c, ih = 1 / (h * h);
      for (let m = 0; m < links.length; m += 4) {
        const a = links[m], b = links[m + 1], rest = links[m + 2], wa = w[a], wb = w[b], ws = wa + wb; if (!ws) continue;
        const dx = x[b * 3] - x[a * 3], dy = x[b * 3 + 1] - x[a * 3 + 1], dz = x[b * 3 + 2] - x[a * 3 + 2], l = Math.sqrt(dx * dx + dy * dy + dz * dz); if (l < 1e-12) continue;
        const s = (l - rest) / (l * (ws + links[m + 3] * ih));
        x[a * 3] += wa * s * dx; x[a * 3 + 1] += wa * s * dy; x[a * 3 + 2] += wa * s * dz;
        x[b * 3] -= wb * s * dx; x[b * 3 + 1] -= wb * s * dy; x[b * 3 + 2] -= wb * s * dz;
      }
    }
    // A broad-phase spatial grid keeps distant folds apart without a quadratic all-pairs search.
    // Adjacent vertices in the woven mesh must not repel each other; only nonlocal folds collide.
    // Contact uses particle radii (not a full swept triangle solver). Very coarse fabric can still clip.
    function clothSelfTouch(c) {
      const { x, w, n, nx } = c, diam = Math.max(1e-4, c.thick * 2), d2 = diam * diam;
      const cells = new Map(), hash = (a, b, z) => (Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ Math.imul(z, 83492791)) >>> 0;
      // Insertion in vertex order makes this deterministic, even when two folds exactly overlap.
      for (let k = 0; k < n; k++) {
        const k3 = k * 3, i = k % nx, j = Math.floor(k / nx);
        const a = Math.floor(x[k3] / diam), b = Math.floor(x[k3 + 1] / diam), z = Math.floor(x[k3 + 2] / diam);
        for (let dz = -1; dz <= 1; dz++) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const bucket = cells.get(hash(a + dx, b + dy, z + dz)); if (!bucket) continue;
          for (const m of bucket) {
            const m3 = m * 3, ws = w[k] + w[m]; if (!ws) continue;
            if (Math.abs(i - m % nx) <= 2 && Math.abs(j - Math.floor(m / nx)) <= 2) continue;
            let ux = x[k3] - x[m3], uy = x[k3 + 1] - x[m3 + 1], uz = x[k3 + 2] - x[m3 + 2];
            const dd = ux * ux + uy * uy + uz * uz; if (dd >= d2) continue;
            const d = Math.sqrt(dd);
            if (d > 1e-10) { ux /= d; uy /= d; uz /= d; }
            else { ux = 0; uy = 0; uz = (k + m) % 2 ? 1 : -1; }
            const sep = (diam - d) / ws;
            x[k3] += ux * sep * w[k]; x[k3 + 1] += uy * sep * w[k]; x[k3 + 2] += uz * sep * w[k];
            x[m3] -= ux * sep * w[m]; x[m3 + 1] -= uy * sep * w[m]; x[m3 + 2] -= uz * sep * w[m];
          }
        }
        const key = hash(Math.floor(x[k3] / diam), Math.floor(x[k3 + 1] / diam), Math.floor(x[k3 + 2] / diam));
        let bucket = cells.get(key); if (!bucket) cells.set(key, bucket = []); bucket.push(k);
      }
    }
    // each point of the cloth against the ground and the bodies near it: it pushes them and they push it
    function clothTouch(c, h) {
      const { x, w, p, n, thick } = c, mu = c.friction;
      let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
      for (let k = 0; k < n; k++) for (let i = 0; i < 3; i++) { const v = x[k * 3 + i]; if (v < lo[i]) lo[i] = v; if (v > hi[i]) hi[i] = v; }
      const near = [];
      (W.placed || []).forEach((ps, bi) => { const b = W.bodies[bi], m = thick + .05 + len(b.v) * W.dt;
        for (const s0 of ps) if (s0.lo[0] - m < hi[0] && s0.hi[0] + m > lo[0] && s0.lo[1] - m < hi[1] && s0.hi[1] + m > lo[1] && s0.lo[2] - m < hi[2] && s0.hi[2] + m > lo[2])
          near.push(b.fixed || b.asleep ? s0 : placed(b, s0.shape)); });
      for (let k = 0; k < n; k++) {
        const wk = w[k]; if (!wk) continue;
        if (W.ground != null && x[k * 3 + 1] < W.ground + thick) {
          const pen = W.ground + thick - x[k * 3 + 1];
          x[k * 3 + 1] = W.ground + thick;
          // friction on the ground: sliding along it held back by as much as it was pushed up
          const dx = x[k * 3] - p[k * 3], dz = x[k * 3 + 2] - p[k * 3 + 2], dl = Math.hypot(dx, dz);
          if (dl > 1e-12) { const k2 = Math.min(1, mu * pen * 1.5 / dl); x[k * 3] -= dx * k2; x[k * 3 + 2] -= dz * k2; }
        }
        for (const s of near) {
          const P = [x[k * 3], x[k * 3 + 1], x[k * 3 + 2]], R = s.r + thick;
          if (P[0] < s.lo[0] - thick || P[0] > s.hi[0] + thick || P[1] < s.lo[1] - thick || P[1] > s.hi[1] + thick || P[2] < s.lo[2] - thick || P[2] > s.hi[2] + thick) continue;
          let q, nn, d;
          if (s.kind === 'sphere') { const dd = sub(P, s.c); d = len(dd); nn = d > 1e-9 ? mul(dd, 1 / d) : [0, 1, 0]; q = s.c; }
          else if (s.kind === 'capsule') { q = closestOnSeg(P, s.a, s.b); const dd = sub(P, q); d = len(dd); nn = d > 1e-9 ? mul(dd, 1 / d) : [0, 1, 0]; }
          else { const r = pointPoly(P, s); q = r[0]; nn = r[1]; d = r[2]; }
          const pen = R - d; if (pen <= 0) continue;
          // the point on the body's surface, moved with it this step
          const b = s.body, surf = addS(q, nn, s.r), rb = sub(surf, b.x), wb = give(b, rb, nn), sh = pen / (wk + wb);
          x[k * 3] += nn[0] * sh * wk; x[k * 3 + 1] += nn[1] * sh * wk; x[k * 3 + 2] += nn[2] * sh * wk;
          if (wb > 0) shove(b, null, rb, null, mul(nn, -sh));
          // friction: the cloth goes with the surface it lies on
          const prevSurf = add(b.px, qrot(b.pq, qrot(qconj(b.q), rb))), mv = sub(sub([x[k * 3], x[k * 3 + 1], x[k * 3 + 2]], [p[k * 3], p[k * 3 + 1], p[k * 3 + 2]]), sub(surf, prevSurf));
          const tv = addS(mv, nn, -dot(mv, nn)), tl = len(tv);
          if (tl > 1e-12) { const k2 = Math.min(1, mu * pen * 2 / tl); x[k * 3] -= tv[0] * k2; x[k * 3 + 1] -= tv[1] * k2; x[k * 3 + 2] -= tv[2] * k2; }
        }
      }
    }
    function clothSpeed(c, h) {
      const { x, v, p, n, w } = c, damp = Math.exp(-c.damping * h);
      for (let k = 0; k < n * 3; k++) v[k] = w[(k / 3) | 0] ? (x[k] - p[k]) / h * damp : (x[k] - p[k]) / h;
    }
    // ----- resting: a group of bodies touching each other that has hardly moved for half a second sleeps until
    // something touches it -----
    function sleep(moving) {
      const parent = new Map(), find = b => { let r = b; while (parent.get(r) !== r) r = parent.get(r); return r; };
      const live2 = W.bodies.filter(b => moving(b));
      for (const b of live2) parent.set(b, b);
      const join = (a, b) => { if (parent.has(a) && parent.has(b)) parent.set(find(a), find(b)); };
      for (const c of W.contacts) if (c.b) join(c.a, c.b);
      for (const j of W.joints) if (!j.off && j.a && j.b) join(j.a, j.b);
      const groups = new Map();
      for (const b of live2) { const r = find(b); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(b); }
      for (const g of groups.values()) {
        // a group held by a joint to something that moves, or driven by a motor, does not sleep
        const calm = g.every(b => len(b.v) < .03 && len(b.w) * Math.max(b.size, .1) < .03 && !b.noSleep);
        for (const b of g) b.still = calm ? b.still + W.dt : 0;
        if (g.every(b => b.still > .5)) for (const b of g) { b.asleep = true; b.v = [0, 0, 0]; b.w = [0, 0, 0]; }
      }
    }

    // ----- keeping and putting back the whole state -----
    W.save = () => ({ time: W.time, frame: W.frame,
      bodies: W.bodies.map(b => [b.x.slice(), b.q.slice(), b.v.slice(), b.w.slice(), b.still, b.asleep, !!b.letGo]),
      joints: W.joints.map(j => [j.goal ?? null, j.raw ?? null, j.turn ?? null]),
      cloths: W.cloths.map(c => [c.x.slice(), c.v.slice()]), extra: W.keep.map(k => k.save?.() ?? null) });
    W.load = s => {
      W.time = s.time; W.frame = s.frame;
      s.bodies.forEach((v, i) => { const b = W.bodies[i]; [b.x, b.q, b.v, b.w, b.still, b.asleep, b.letGo] = [v[0].slice(), v[1].slice(), v[2].slice(), v[3].slice(), v[4], v[5], v[6]]; b.px = b.x; b.pq = b.q; });
      s.joints.forEach(([g, r, n], i) => { const j = W.joints[i]; if (g == null) delete j.goal; else j.goal = g; if (r == null) { delete j.raw; delete j.turn; } else { j.raw = r; j.turn = n; } });
      s.cloths.forEach((v, i) => { W.cloths[i].x.set(v[0]); W.cloths[i].v.set(v[1]); });
      W.keep.forEach((k, i) => k.load?.(s.extra?.[i] ?? null));
    };
    return W;
  }

  // ----- a robot arm: a base, a turret that turns, an upper arm, a forearm, a wrist and two fingers -----
  // Its joints are servos: each step they are driven to the angles that put the point between the fingertips at
  // REACH(t) (a place in the world, the hand pointing straight down), and the fingers close by GRIP(t) (0 open, 1
  // shut). The fingers are a little soft, so they squeeze what they close on and hold it by friction, not by magic.
  // X, Q: where its base stands; SIZE: 1 for an arm whose upper arm and forearm are 0.42 and 0.38 m.
  function arm(W, o) {
    const k = +o.size || 1, X = o.x || [0, 0, 0], Q = o.q || [0, 0, 0, 1], group = o.group ?? ('arm' + W.bodies.length);
    const L1 = .42 * k, L2 = .38 * k, SH = .26 * k, LH = .125 * k, OPEN = .05 * k, SHUT = .046 * k;
    const at = p => add(X, qrot(Q, p)), ax = v => qrot(Q, v), user = o.user;
    const B = (shapes, p, mass, part) => W.addBody({ shapes, x: at(p), q: Q, mass, friction: part === 'finger' ? 1.2 : .6, bounce: .05, group, user: { arm: user, part } });
    const box = (x, y, z, p = [0, 0, 0], r = 0) => ({ kind: 'poly', poly: boxPoly(x, y, z), r, p });
    const base = W.addBody({ shapes: [{ kind: 'poly', poly: cylPoly(.15 * k, .13 * k, .12 * k, 24) }], x: at([0, .06 * k, 0]), q: Q, fixed: true, friction: .6, group, user: { arm: user, part: 'base' } });
    const turret = B([{ kind: 'poly', poly: cylPoly(.11 * k, .1 * k, .14 * k, 24), p: [0, 0, 0] }], [0, .19 * k, 0], 6, 'turret');
    const upper = B([box(.045 * k, L1 / 2, .045 * k, [0, 0, 0], .01 * k)], [0, SH + L1 / 2, 0], 3, 'upper');
    const fore = B([box(.036 * k, L2 / 2, .036 * k, [0, 0, 0], .008 * k)], [0, SH + L1 + L2 / 2, 0], 2, 'fore');
    const wy = SH + L1 + L2;
    const hand = B([box(.025 * k, .02 * k, .025 * k, [0, 0, 0]), box(.07 * k, .014 * k, .028 * k, [0, .036 * k, 0])], [0, wy + .02 * k, 0], .8, 'hand');
    const fy = wy + .05 * k + .045 * k;
    const fl = B([box(.007 * k, .045 * k, .02 * k)], [-OPEN, fy, 0], .3, 'finger'), fr = B([box(.007 * k, .045 * k, .02 * k)], [OPEN, fy, 0], .3, 'finger');
    // the aim: where the wrist must be for the fingertips' middle to be at REACH, and the angles that put it there
    let last = { t: null }, yaw0 = 0;
    const inv = qconj(Q);
    function aim(t) {
      if (last.t === t) return last;
      const goal = o.reach ? o.reach(t) : at([0, SH + L1 * .6, L2 * .9]);
      const g = qrot(inv, sub(goal, X)), wx = g[0], wz = g[2], wy2 = g[1] + LH;
      const f = Math.hypot(wx, wz), yaw = f > .02 * k ? Math.atan2(wx, wz) : yaw0; yaw0 = yaw;
      const u = wy2 - SH, d = Math.max(Math.abs(L1 - L2) + 1e-3, Math.min(L1 + L2 - 1e-3, Math.hypot(f, u)));
      const c2 = (d * d - L1 * L1 - L2 * L2) / (2 * L1 * L2), t2 = Math.acos(Math.max(-1, Math.min(1, c2)));
      const phi = Math.atan2(f, u), t1 = phi - Math.atan2(L2 * Math.sin(t2), L1 + L2 * Math.cos(t2)), t3 = Math.PI - t1 - t2;
      const grip = Math.max(0, Math.min(1, o.grip ? +o.grip(t) || 0 : 0));
      return last = { t, yaw, t1, t2, t3, grip };
    }
    const servo = (kind, a, b, p, axis, fn, extra = {}) => W.addJoint({ kind, a, b, anchor: at(p), axis: ax(axis), target: fn, stiffness: 1, ...extra });
    const joints = {
      yaw: servo('hinge', turret, null, [0, .12 * k, 0], [0, 1, 0], t => aim(t).yaw),
      shoulder: servo('hinge', upper, turret, [0, SH, 0], [1, 0, 0], t => aim(t).t1),
      elbow: servo('hinge', fore, upper, [0, SH + L1, 0], [1, 0, 0], t => aim(t).t2),
      wrist: servo('hinge', hand, fore, [0, wy, 0], [1, 0, 0], t => aim(t).t3),
      left: servo('slider', fl, hand, [-OPEN, fy, 0], [1, 0, 0], t => held ? held.l : aim(t).grip * SHUT, { stiffness: .92, min: -.002 * k, max: SHUT }),
      right: servo('slider', fr, hand, [OPEN, fy, 0], [1, 0, 0], t => held ? held.r : -aim(t).grip * SHUT, { stiffness: .92, min: -SHUT, max: .002 * k }),
    };
    // holding: once both fingers press on the same thing it goes with the hand, as it does in a real grip held
    // firmly, until the grip opens; the fingers stay where they closed on it
    const weld = W.addJoint({ kind: 'fixed', a: hand, b: null, anchor: hand.x, collide: true }); weld.off = true;
    let held = null;
    const pressing = f => { const s = new Set(); for (const c of W.contacts) if (c.on) { if (c.a === f && c.b) s.add(c.b); else if (c.b === f) s.add(c.a); } return s; };
    function take(b) {
      Object.assign(weld, { off: false, a: b, b: hand, ra: qrot(qconj(b.q), [0, 0, 0]), rb: qrot(qconj(hand.q), sub(b.x, hand.x)), fa: qnorm(qmul(qconj(b.q), [0, 0, 0, 1])), fb: qnorm(qmul(qconj(hand.q), [0, 0, 0, 1])) });
      for (const f of [fl, fr, hand]) { (b.apart ??= new Set()).add(f); (f.apart ??= new Set()).add(b); }
      held = { b, l: joints.left.angle, r: joints.right.angle };
    }
    function drop() { if (!held) return; const b = held.b; weld.off = true; for (const f of [fl, fr, hand]) { b.apart?.delete(f); f.apart?.delete(b); } held = null; }
    W.keep.push({
      after() {
        const g = aim(W.time).grip;
        if (held && g < .45) drop();
        else if (!held && g > .5) { const L = pressing(fl), R = pressing(fr); for (const b of L) if (R.has(b) && b.invM > 0 && b.group !== group) { take(b); break; } }
      },
      save: () => held ? { n: W.bodies.indexOf(held.b), l: held.l, r: held.r, ra: weld.ra, rb: weld.rb, fa: weld.fa, fb: weld.fb } : null,
      load(v) { drop(); if (!v) return; const b = W.bodies[v.n]; take(b); Object.assign(weld, { ra: v.ra, rb: v.rb, fa: v.fa, fb: v.fb }); held.l = v.l; held.r = v.r; },
    });
    for (const b of [turret, upper, fore, hand, fl, fr]) { b.noSleep = true; b.linDamp = 2; b.angDamp = 2; }
    // it starts already in the pose its first aim asks for, not straight up and thrown there in the first frame
    {
      const a0 = aim(0), turn = (list, p, axis, ang) => { const r = qaxis(axis, ang);
        for (const b of list) { b.x = add(p, qrot(r, sub(b.x, p))); b.q = qnorm(qmul(r, b.q)); b.px = b.x.slice(); b.pq = b.q.slice(); }
        return v => add(p, qrot(r, sub(v, p))); };
      let ps = at([0, SH, 0]), pe = at([0, SH + L1, 0]), pw = at([0, wy, 0]);
      const yq = qaxis(ax([0, 1, 0]), a0.yaw), pitch = qrot(yq, ax([1, 0, 0]));
      let f = turn([turret, upper, fore, hand, fl, fr], at([0, .12 * k, 0]), ax([0, 1, 0]), a0.yaw); ps = f(ps); pe = f(pe); pw = f(pw);
      f = turn([upper, fore, hand, fl, fr], ps, pitch, a0.t1); pe = f(pe); pw = f(pw);
      f = turn([fore, hand, fl, fr], pe, pitch, a0.t2); pw = f(pw);
      turn([hand, fl, fr], pw, pitch, a0.t3);
    }
    return { bodies: { base, turret, upper, fore, hand, left: fl, right: fr }, joints, aim, dims: { L1, L2, SH, LH, k } };
  }

  const api = { world, arm, poly, boxPoly, cylPoly, DENSITY, qeuler, qmul, qrot, qconj, qnorm, qaxis, qfromAxes, add, sub, mul, dot, cross, len, norm, collide, placed };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  return api;
})();
