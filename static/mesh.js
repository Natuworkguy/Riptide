// ---------- modelling ----------
// Any prop can be made an editable mesh: its points and faces, kept in the prop ({v: [x, y, z, …] in metres,
// f: [[a, b, c, d], …]}), shaped in the scene editor. Edit mesh (Tab) picks points, edges or faces and moves, turns and
// scales them with the gizmo, and extrudes, insets, bevels, loop-cuts, deletes and merges; Subdivision rounds it off
// (Catmull-Clark) and Smooth shades it so; booleans join one prop with another, cut one from another or keep their
// overlap; Sculpt pushes, pulls, smooths, grabs, inflates and flattens it with a brush.
const Mesh = (() => {
  const T = window.RiptideThree, M = World.M;
  T.BufferGeometry.prototype.computeBoundsTree = T.computeBoundsTree; T.BufferGeometry.prototype.disposeBoundsTree = T.disposeBoundsTree;
  const r4 = v => Math.round(v * 1e4) / 1e4;

  // ----- mesh data -----
  const V = (m, i) => [m.v[i * 3], m.v[i * 3 + 1], m.v[i * 3 + 2]];
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = a => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const centre = (m, f) => mul(f.reduce((s, i) => add(s, V(m, i)), [0, 0, 0]), 1 / f.length);
  const faceNormal = (m, f) => { let n = [0, 0, 0]; for (let i = 0; i < f.length; i++) { const a = V(m, f[i]), b = V(m, f[(i + 1) % f.length]);
    n = add(n, [(a[1] - b[1]) * (a[2] + b[2]), (a[2] - b[2]) * (a[0] + b[0]), (a[0] - b[0]) * (a[1] + b[1])]); } return norm(n); };
  const ek = (a, b) => a < b ? a + ',' + b : b + ',' + a;
  function edges(m) {
    const E = new Map();
    m.f.forEach((f, fi) => f.forEach((a, i) => { const b = f[(i + 1) % f.length], k = ek(a, b); let e = E.get(k); if (!e) E.set(k, e = { a, b, faces: [] }); e.faces.push(fi); }));
    return E;
  }
  // Stable IDs refer to the cage's point indices, never render triangles.
  function edgeIds(m, ids) {
    const E = edges(m);
    if (!Array.isArray(ids) || !ids.length || !ids.every(k => typeof k === 'string' && E.has(k))) throw new Error('Pick valid edges on this mesh');
    return [...new Set(ids)];
  }
  function edgePoints(m, ids) { const E = edges(m), out = new Set(); for (const k of ids) { const e = E.get(k); if (e) { out.add(e.a); out.add(e.b); } } return [...out]; }
  // A ring travels across opposite edges on quads. Stop at non-manifold
  // edges and non-quad faces rather than guessing a route.
  function edgeRing(m, seeds) {
    const E = edges(m), todo = edgeIds(m, seeds), out = new Set(todo);
    for (let i = 0; i < todo.length; i++) { const key = todo[i], e = E.get(key); if (e.faces.length > 2) continue;
      for (const fi of e.faces) { const f = m.f[fi]; if (f.length !== 4) continue;
        const j = f.findIndex((a, n) => ek(a, f[(n + 1) % 4]) === key); if (j < 0) continue;
        const op = ek(f[(j + 2) % 4], f[(j + 3) % 4]); if (!out.has(op) && E.get(op)?.faces.length <= 2) { out.add(op); todo.push(op); } } }
    return [...out];
  }
  function edgeBoundary(m, seeds) {
    const E = edges(m), todo = edgeIds(m, seeds), at = new Map(), out = new Set(todo);
    if (todo.some(k => E.get(k).faces.length !== 1)) throw new Error('Pick open boundary edges first');
    for (const [k, e] of E) if (e.faces.length === 1) for (const v of [e.a, e.b]) { const a = at.get(v) || []; a.push(k); at.set(v, a); }
    for (let i = 0; i < todo.length; i++) for (const v of [E.get(todo[i]).a, E.get(todo[i]).b]) { const next = at.get(v); if (next.length !== 2) continue;
      for (const k of next) if (!out.has(k)) { out.add(k); todo.push(k); } }
    return [...out];
  }
  // Split all adjacent polygon boundaries with one shared midpoint per
  // edge. Interpolate UVs separately per face corner to preserve seams.
  // Return a new mesh only after every requested edge validates.
  function splitEdges(m, ids) {
    const selected = edgeIds(m, ids), E = edges(m), mid = new Map(), v = m.v.slice(), f = [], uv = uvOk(m) ? [] : null;
    for (const k of selected) { const e = E.get(k), a = V(m, e.a), b = V(m, e.b);
      if (e.faces.length > 2) throw new Error('A non-manifold edge cannot be split: repair it first');
      if (!a.every(Number.isFinite) || !b.every(Number.isFinite) || Math.hypot(...sub(a, b)) < 1e-9) throw new Error('An edge has coincident or invalid points');
      mid.set(k, v.length / 3); v.push(...mul(add(a, b), .5)); }
    for (let fi = 0; fi < m.f.length; fi++) { const face = m.f[fi], out = [], coords = [];
      for (let j = 0; j < face.length; j++) { const a = face[j], n = (j + 1) % face.length, b = face[n], k = ek(a, b);
        out.push(a); if (uv) coords.push(m.uv[fi][j * 2], m.uv[fi][j * 2 + 1]);
        if (mid.has(k)) { out.push(mid.get(k)); if (uv) coords.push((m.uv[fi][j * 2] + m.uv[fi][n * 2]) / 2, (m.uv[fi][j * 2 + 1] + m.uv[fi][n * 2 + 1]) / 2); } }
      f.push(out); if (uv) uv.push(coords); }
    const out = { ...m, v, f }; if (uv) out.uv = uv; else delete out.uv;
    if (Array.isArray(m.uvSeams)) out.uvSeams = m.uvSeams.flatMap(k => { if (!mid.has(k)) return [k]; const e = E.get(k), i = mid.get(k); return [ek(e.a, i), ek(i, e.b)]; }).sort();
    return { mesh: out, edges: selected.flatMap(k => { const e = E.get(k), i = mid.get(k); return [ek(e.a, i), ek(i, e.b)]; }), added: mid.size };
  }
  function moveEdges(m, ids, by) {
    if (!Array.isArray(by) || by.length !== 3 || by.some(x => !Number.isFinite(x) || Math.abs(x) > 1000)) throw new Error('by must be three finite offsets in metres, at most 1000 each');
    const points = edgePoints(m, edgeIds(m, ids)), v = m.v.slice();
    for (const i of points) for (let k = 0; k < 3; k++) v[i * 3 + k] = r4(v[i * 3 + k] + by[k]);
    return { mesh: { ...m, v }, points: points.length };
  }
  const push = (m, p) => { m.v.push(r4(p[0]), r4(p[1]), r4(p[2])); return m.v.length / 3 - 1; };
  function compact(m) {
    const used = new Map(), v = [];
    for (const f of m.f) for (const i of f) if (!used.has(i)) { used.set(i, v.length / 3); v.push(m.v[i * 3], m.v[i * 3 + 1], m.v[i * 3 + 2]); }
    m.v = v; m.f = m.f.map(f => f.map(i => used.get(i)));
  }

  // ----- primitives as meshes of quads -----
  function grid(m, corner, du, dv, nu, nv) {
    const base = m.v.length / 3;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) push(m, add(corner, add(mul(du, i / nu), mul(dv, j / nv))));
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = base + j * (nu + 1) + i; m.f.push([a, a + 1, a + nu + 2, a + nu + 1]); }
  }
  function cube(w, h, d, n = 1) {
    const m = { v: [], f: [] }, x = w / 2, y = h / 2, z = d / 2;
    grid(m, [-x, -y, z], [w, 0, 0], [0, h, 0], n, n); grid(m, [x, -y, -z], [-w, 0, 0], [0, h, 0], n, n);
    grid(m, [x, -y, z], [0, 0, -d], [0, h, 0], n, n); grid(m, [-x, -y, -z], [0, 0, d], [0, h, 0], n, n);
    grid(m, [-x, y, z], [w, 0, 0], [0, 0, -d], n, n); grid(m, [-x, -y, -z], [w, 0, 0], [0, 0, d], n, n);
    return merge(m, 1e-5);
  }
  function cylinder(r0, r1, h, n = 24, rows = 1) {
    const m = { v: [], f: [] };
    for (let j = 0; j <= rows; j++) for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, r = r0 + (r1 - r0) * j / rows; push(m, [Math.sin(a) * r, -h / 2 + h * j / rows, Math.cos(a) * r]); }
    for (let j = 0; j < rows; j++) for (let i = 0; i < n; i++) { const a = j * n + i, b = j * n + (i + 1) % n; m.f.push([a, b, b + n, a + n]); }
    if (r0 > 1e-6) m.f.push([...Array(n).keys()].reverse());
    if (r1 > 1e-6) m.f.push([...Array(n).keys()].map(i => rows * n + i));
    return m;
  }
  function sphere(w, h, d, n = 24, rings = 12) {
    const m = { v: [], f: [] };
    for (let j = 1; j < rings; j++) for (let i = 0; i < n; i++) { const t = j / rings * Math.PI, a = i / n * Math.PI * 2;
      push(m, [Math.sin(t) * Math.sin(a) * w / 2, Math.cos(t) * h / 2, Math.sin(t) * Math.cos(a) * d / 2]); }
    const top = push(m, [0, h / 2, 0]), bot = push(m, [0, -h / 2, 0]);
    for (let j = 0; j < rings - 2; j++) for (let i = 0; i < n; i++) { const a = j * n + i, b = j * n + (i + 1) % n; m.f.push([a, a + n, b + n, b]); }
    for (let i = 0; i < n; i++) { m.f.push([top, i, (i + 1) % n]); const o = (rings - 2) * n; m.f.push([bot, o + (i + 1) % n, o + i]); }
    return m;
  }
  // any geometry: its triangles, points shared where they meet
  function fromGeometry(g) {
    const m = { v: [], f: [] }, p = g.attributes.position, idx = g.index;
    for (let i = 0; i < p.count; i++) m.v.push(r4(p.getX(i)), r4(p.getY(i)), r4(p.getZ(i)));
    const n = idx ? idx.count : p.count; for (let i = 0; i < n; i += 3) m.f.push(idx ? [idx.getX(i), idx.getX(i + 1), idx.getX(i + 2)] : [i, i + 1, i + 2]);
    return merge(m, 1e-5);
  }
  function editable(P) {
    if (P.type === 'sketch' && window.Sketch) return Sketch.toMesh(P);
    const s = (P.size || [1, 1, 1]).map(Number);
    if (P.type === 'box' && !(P.round > 0)) return cube(s[0], s[1], s[2]);
    if (P.type === 'cylinder') return cylinder(s[0] / 2, (P.r2 != null ? +P.r2 : s[0] / 2), s[1], 32);
    if (P.type === 'cone') return cylinder(s[0] / 2, 0, s[1], 32);
    if (P.type === 'sphere') return sphere(s[0], s[1], s[2]);
    const g = World.partGeometry(P); return g ? fromGeometry(g) : cube(.5, .5, .5);
  }

  // ----- what a mesh draws as: subdivided (Catmull-Clark), in triangles, each knowing its face -----
  function subdivide(m) {
    const E = edges(m), out = { v: [], f: [] }, nv = m.v.length / 3;
    const fp = m.f.map(f => centre(m, f));
    const ep = new Map(); for (const [k, e] of E) ep.set(k, e.faces.length === 2 ? mul(add(add(V(m, e.a), V(m, e.b)), add(fp[e.faces[0]], fp[e.faces[1]])), .25) : mul(add(V(m, e.a), V(m, e.b)), .5));
    const vf = Array.from({ length: nv }, () => []), ve = Array.from({ length: nv }, () => []);
    m.f.forEach((f, fi) => f.forEach(i => vf[i].push(fi))); for (const e of E.values()) { ve[e.a].push(e); ve[e.b].push(e); }
    for (let i = 0; i < nv; i++) {
      const P = V(m, i), n = vf[i].length, bound = ve[i].filter(e => e.faces.length < 2);
      if (!n) { push(out, P); continue; }
      if (bound.length) { const a = bound.map(e => V(m, e.a === i ? e.b : e.a)); push(out, mul(add(mul(P, 6), a.reduce(add, [0, 0, 0])), 1 / (6 + a.length))); continue; }
      const F = mul(vf[i].reduce((s, fi) => add(s, fp[fi]), [0, 0, 0]), 1 / n), R = mul(ve[i].reduce((s, e) => add(s, mul(add(V(m, e.a), V(m, e.b)), .5)), [0, 0, 0]), 1 / ve[i].length);
      push(out, mul(add(add(F, mul(R, 2)), mul(P, n - 3)), 1 / n));
    }
    const fi0 = fp.map(p => push(out, p)), ei = new Map(); for (const [k, p] of ep) ei.set(k, push(out, p));
    m.f.forEach((f, j) => f.forEach((a, i) => { const b = f[(i + 1) % f.length], z = f[(i + f.length - 1) % f.length]; out.f.push([a, ei.get(ek(a, b)), fi0[j], ei.get(ek(z, a))]); }));
    return out;
  }
  // a face in triangles: a fan for three or four corners; more, cut as the shape it is (an L or a star is not
  // convex, and a fan across it would fill in what is not there), each turned the way the face faces
  function triangles(m, f) {
    if (f.length <= 4) { const out = []; for (let i = 1; i < f.length - 1; i++) out.push([f[0], f[i], f[i + 1]]); return out; }
    const n = faceNormal(m, f), ax = Math.abs(n[0]) > Math.abs(n[1]) ? (Math.abs(n[0]) > Math.abs(n[2]) ? 0 : 2) : (Math.abs(n[1]) > Math.abs(n[2]) ? 1 : 2);
    const [i0, i1] = [[1, 2], [2, 0], [0, 1]][ax], pts = f.map(i => new T.Vector2(m.v[i * 3 + i0], m.v[i * 3 + i1]));
    const out = [];
    for (const [a, b, c] of T.ShapeUtils.triangulateShape(pts, [])) {
      const A = V(m, f[a]), B = V(m, f[b]), C = V(m, f[c]);
      out.push(dot(cross(sub(B, A), sub(C, A)), n) >= 0 ? [f[a], f[b], f[c]] : [f[a], f[c], f[b]]);
    }
    return out;
  }
  // ----- where each corner of each face sits on a picture (UVs) -----
  // Unwrap lays the faces out flat: faces that touch and face the same way (one of six) are one piece, seen square on
  // from that side, and the pieces are packed side by side in the square with a little room round each. They are
  // kept per face corner (m.uv) and hold while points are moved; a face added or taken away asks for Unwrap again.
  // Without them, or under subdivision or mirror and copies, every face is seen from the side it faces, a metre to a
  // repeat of the picture, which suits the finishes' own grain (wood, concrete, brushed metal) on any shape.
  const AXES = [[[0, 0, -1], [0, 1, 0]], [[0, 0, 1], [0, 1, 0]], [[1, 0, 0], [0, 0, -1]], [[1, 0, 0], [0, 0, 1]], [[1, 0, 0], [0, 1, 0]], [[-1, 0, 0], [0, 1, 0]]];
  const sideOf = n => { const a = n.map(Math.abs), ax = a[0] > a[1] ? (a[0] > a[2] ? 0 : 2) : (a[1] > a[2] ? 1 : 2); return ax * 2 + (n[ax] < 0 ? 1 : 0); };
  const uvOk = m => Array.isArray(m.uv) && m.uv.length === m.f.length && m.f.every((f, i) => m.uv[i]?.length === f.length * 2);
  function unwrap(m) {
    const F = m.f.length, side = m.f.map(f => sideOf(faceNormal(m, f))), E = edges(m), piece = new Int32Array(F).fill(-1); let np = 0;
    for (let s0 = 0; s0 < F; s0++) { if (piece[s0] >= 0) continue; const st = [s0]; piece[s0] = np;
      while (st.length) { const fi = st.pop(), f = m.f[fi];
        for (let i = 0; i < f.length; i++) for (const g of E.get(ek(f[i], f[(i + 1) % f.length])).faces) if (piece[g] < 0 && side[g] === side[fi]) { piece[g] = np; st.push(g); } }
      np++; }
    const box = Array.from({ length: np }, () => [Infinity, Infinity, -Infinity, -Infinity]), flat = m.f.map((f, fi) => { const [U, W] = AXES[side[fi]], b = box[piece[fi]];
      return f.flatMap(i => { const p = V(m, i), u = dot(p, U), v = dot(p, W); b[0] = Math.min(b[0], u); b[1] = Math.min(b[1], v); b[2] = Math.max(b[2], u); b[3] = Math.max(b[3], v); return [u, v]; }); });
    // packed in rows, tallest first, across about the square root of their whole area
    const dims = box.map(b => [Math.max(1e-6, b[2] - b[0]), Math.max(1e-6, b[3] - b[1])]), area = dims.reduce((a, [w, h]) => a + w * h, 0);
    const pad = Math.sqrt(area) * .02, lim = Math.max(Math.sqrt(area) * 1.1, ...dims.map(d => d[0])), order = dims.map((_, i) => i).sort((a, b) => dims[b][1] - dims[a][1]);
    const at = []; let x = pad, y = pad, row = 0, wide = 0;
    for (const i of order) { const [w, h] = dims[i]; if (x + w > lim + pad && x > pad) { x = pad; y += row + pad; row = 0; } at[i] = [x, y]; x += w + pad; row = Math.max(row, h); wide = Math.max(wide, x); }
    const k = 1 / Math.max(wide, y + row + pad);
    return flat.map((uv, fi) => { const p = piece[fi], b = box[p], [ox, oy] = at[p]; return uv.map((v, j) => Math.round(((j % 2 ? v - b[1] + oy : v - b[0] + ox) * k) * 1e5) / 1e5); });
  }
  function geometry(m, level = 0, smooth = false) {
    const keep = level === 0 && uvOk(m) ? m.uv : null;
    for (let i = 0; i < Math.min(4, level); i++) m = subdivide(m);
    const pos = [], tri = [], idx = [];
    for (let i = 0; i < m.v.length; i++) pos.push(m.v[i]);
    m.f.forEach((f, fi) => { for (const t of triangles(m, f)) { idx.push(...t); tri.push(fi); } });
    let g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
    // smooth: normals shared at each point first, then every corner its own, so it can sit on the picture
    if (smooth) g.computeVertexNormals();
    g = g.toNonIndexed(); if (!smooth) g.computeVertexNormals();
    const uv = new Float32Array(idx.length * 2), sides = keep ? null : m.f.map(f => AXES[sideOf(faceNormal(m, f))]);
    for (let t = 0; t < tri.length; t++) { const fi = tri[t], f = m.f[fi];
      for (let c = 0; c < 3; c++) { const vi = idx[t * 3 + c], o = (t * 3 + c) * 2;
        if (keep) { const j = f.indexOf(vi); uv[o] = keep[fi][j * 2]; uv[o + 1] = keep[fi][j * 2 + 1]; }
        else { const p = V(m, vi), [U, W] = sides[fi]; uv[o] = dot(p, U); uv[o + 1] = dot(p, W); } } }
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    if (level === 0) Object.defineProperty(g, 'cageIndices', {value:idx,enumerable:false});
    g.userData.tri = tri; g.userData.unwrapped = !!keep;
    return g;
  }
  // ----- modifiers: worked out each time it is drawn, so the mesh itself stays as it was until Apply -----
  // Mirror: the other half across the prop's own middle (X, Y or Z), the points on the middle shared, so the two
  // halves are one surface and round off as one. Copies: the mesh again and again, each moved on by Copy step (m;
  // left at 0 it steps by the mesh's own width, so the copies just touch). Mirror comes first, then copies, then
  // subdivision.
  const modsKey = P => `${P.mirror || ''}|${Math.round(+P.arrayN || 1)}|${(P.arrayStep || []).join(',')}|${+P.bevel || 0}|${+P.bevelSeg || 1}|${+P.thick || 0}|${P.deform || ''}:${+P.deformAmt || 0}:${P.deformAxis || 'y'}|${uvOk(P.mesh) ? 'uv' : ''}`;
  // Bevel: every sharp edge (where the faces meet at 30° or more) cut back W metres into both faces and rounded over
  // SEG segments (1 is a flat chamfer); where sharp edges meet at a point, a patch closes the corner. Edges flatter than
  // that, and open edges, stay as they are, so a curved surface keeps its shape and only its hard edges soften.
  function bevel(m0, W, SEG = 1, limit = 30) {
    const m = merge({ v: m0.v.slice(), f: m0.f.map(f => f.slice()) }, 1e-6), F = m.f, N = F.map(f => faceNormal(m, f)), out = { v: [], f: [] };
    SEG = Math.max(1, Math.min(8, Math.round(SEG)));
    // the edges: which two faces share each, and how sharply they meet
    const E = new Map(); F.forEach((f, fi) => f.forEach((a, k) => { const b = f[(k + 1) % f.length], key = ek(a, b); (E.get(key) || E.set(key, []).get(key)).push({ fi, a, b, k }); }));
    const cosLim = Math.cos(limit * Math.PI / 180), len = (a, b) => Math.hypot(...sub(V(m, a), V(m, b)));
    const width = new Map();
    for (const [key, uses] of E) { if (uses.length !== 2) { width.set(key, 0); continue; } const c = dot(N[uses[0].fi], N[uses[1].fi]); width.set(key, c <= cosLim + 1e-9 ? W : 0); }
    // never more than a little under half of the shortest side of the faces either side
    for (const [key, w] of E) { if (!width.get(key)) continue; let lim = Infinity; for (const u of w) { const f = F[u.fi]; for (let k = 0; k < f.length; k++) lim = Math.min(lim, len(f[k], f[(k + 1) % f.length])); } width.set(key, Math.min(width.get(key), lim * .45)); }
    const put = p => { out.v.push(p[0], p[1], p[2]); return out.v.length / 3 - 1; };
    // each face's corners, pulled in from its sharp edges (along its own plane)
    const corner = F.map(() => []);
    F.forEach((f, fi) => {
      const n = N[fi], L = f.length; let cx = [0, 0, 0]; for (const v of f) cx = add(cx, V(m, v)); cx = mul(cx, 1 / L);
      const inward = (a, b) => { let d = norm(cross(n, sub(V(m, b), V(m, a)))); const mid = mul(add(V(m, a), V(m, b)), .5); if (dot(d, sub(cx, mid)) < 0) d = mul(d, -1); return d; };
      for (let i = 0; i < L; i++) {
        const v = f[i], p = f[(i - 1 + L) % L], q = f[(i + 1) % L], wp = width.get(ek(p, v)) || 0, wn = width.get(ek(v, q)) || 0, P0 = V(m, v);
        if (!wp && !wn) { corner[fi][i] = put(P0); continue; }
        const np = inward(p, v), nn = inward(v, q);
        // x . np = wp, x . nn = wn, x . n = 0
        const det = dot(np, cross(nn, n));
        let x;
        if (Math.abs(det) < 1e-6) x = mul(np, Math.max(wp, wn));
        else x = mul(add(add(mul(cross(nn, n), wp), mul(cross(n, np), wn)), mul(cross(np, nn), 0)), 1 / det);
        corner[fi][i] = put(add(P0, x));
      }
    });
    const cornerAt = (fi, v) => corner[fi][F[fi].indexOf(v)];
    const orient = (q, want) => { const g = { v: out.v, f: [] }; const nq = faceNormal(g, q); return dot(nq, want) < 0 ? q.slice().reverse() : q; };
    // the profile: an arc tangent to both faces, round where they meet square (centre A + B - C, C the old edge)
    const arc = (A, C, B, s) => { const O = sub(add(A, B), C), u = s * Math.PI / 2; return add(add(O, mul(sub(A, O), Math.cos(u))), mul(sub(B, O), Math.sin(u))); };
    // the face itself, made smaller
    F.forEach((f, fi) => out.f.push(f.map((_, i) => corner[fi][i])));
    // a strip along each sharp edge, its profile rounded about the old edge; PROF[key at v] its points from one face to the other
    const prof = new Map();
    for (const [key, uses] of E) {
      if (!width.get(key)) continue; const [u1, u2] = uses, a = u1.a, b = u1.b, want = add(N[u1.fi], N[u2.fi]);
      const ends = [a, b].map(v => { const A = out.v.slice(cornerAt(u1.fi, v) * 3, cornerAt(u1.fi, v) * 3 + 3), B = out.v.slice(cornerAt(u2.fi, v) * 3, cornerAt(u2.fi, v) * 3 + 3);
        const ids = [cornerAt(u1.fi, v)]; for (let j = 1; j < SEG; j++) ids.push(put(arc(A, V(m, v), B, j / SEG))); ids.push(cornerAt(u2.fi, v)); prof.set(key + '@' + v, { ids, from: u1.fi }); return ids; });
      for (let j = 0; j < SEG; j++) out.f.push(orient([ends[0][j], ends[1][j], ends[1][j + 1], ends[0][j + 1]], want));
    }
    // the corners: round each point, the faces' corners and the strips' ends in order
    const nv = m.v.length / 3, faces = Array.from({ length: nv }, () => []);
    F.forEach((f, fi) => f.forEach(v => faces[v].push(fi)));
    for (let v = 0; v < nv; v++) {
      const fs = faces[v]; if (!fs.length) continue;
      // a patch only where three or more cut edges meet: where two do, as round a cylinder's rim, their strips meet end to end
      const cut = new Set(); for (const fi of fs) { const f = F[fi], i = f.indexOf(v), L = f.length; for (const q of [f[(i - 1 + L) % L], f[(i + 1) % L]]) if (width.get(ek(q, v))) cut.add(ek(q, v)); }
      if (cut.size < 3) continue;
      // walk round the point: from a face, across its edge (v, next) to the face on the other side
      const next = fi => { const f = F[fi], i = f.indexOf(v), q = f[(i + 1) % f.length], e = E.get(ek(v, q)); const o = e?.find(u => u.fi !== fi); return o ? { fi: o.fi, key: ek(v, q) } : null; };
      let start = fs[0];
      // on an open edge: start from the face whose previous side is open
      for (const fi of fs) { const f = F[fi], i = f.indexOf(v), p = f[(i - 1 + f.length) % f.length]; if ((E.get(ek(p, v)) || []).length !== 2) { start = fi; break; } }
      const ring = [], seen = new Set(); let fi = start, open = false;
      while (fi != null && !seen.has(fi)) {
        seen.add(fi); ring.push(cornerAt(fi, v)); const nx = next(fi);
        if (!nx) { open = true; break; }
        const pr = prof.get(nx.key + '@' + v); if (pr) { const ids = pr.from === fi ? pr.ids : pr.ids.slice().reverse(); ring.push(...ids.slice(1, -1)); }
        fi = nx.fi;
      }
      if (open) continue;
      const want = fs.reduce((s, x) => add(s, N[x]), [0, 0, 0]), uniq = ring.filter((x, i) => x !== ring[(i + 1) % ring.length]);
      if (uniq.length < 3) continue;
      if (SEG === 1 || uniq.length <= 3) out.f.push(orient(uniq, want));
      else {
        // a fan from a middle pushed out toward the old point, so the patch bulges as the strips do
        let c = [0, 0, 0]; for (const id of uniq) c = add(c, out.v.slice(id * 3, id * 3 + 3)); c = mul(c, 1 / uniq.length); const mid = put(add(c, mul(sub(V(m, v), c), .4)));
        for (let i = 0; i < uniq.length; i++) out.f.push(orient([uniq[i], uniq[(i + 1) % uniq.length], mid], want));
      }
    }
    // the same point twice (an edge left as it was) is one point; faces with no area go
    const g = weld(out, 1e-6 * Math.max(1e-3, W)), area = f => { const n = [0, 0, 0]; let s = n; for (let i = 1; i + 1 < f.length; i++) s = add(s, cross(sub(V(g, f[i]), V(g, f[0])), sub(V(g, f[i + 1]), V(g, f[0])))); return Math.hypot(...s); };
    g.f = g.f.filter(f => area(f) > 1e-10);
    return g;
  }
  // points closer than EPS made one (neighbouring cells are looked in too, so two points either side of a cell's edge
  // still meet), and faces that lose a side to it shortened
  function weld(m, eps) {
    const cell = new Map(), map = [], v = [], key = (x, y, z) => x + ',' + y + ',' + z;
    for (let i = 0; i < m.v.length / 3; i++) {
      const p = [m.v[i * 3], m.v[i * 3 + 1], m.v[i * 3 + 2]], c = p.map(x => Math.floor(x / eps)); let hit = -1;
      for (let dx = -1; dx <= 1 && hit < 0; dx++) for (let dy = -1; dy <= 1 && hit < 0; dy++) for (let dz = -1; dz <= 1 && hit < 0; dz++)
        for (const j of cell.get(key(c[0] + dx, c[1] + dy, c[2] + dz)) || []) if (Math.hypot(v[j * 3] - p[0], v[j * 3 + 1] - p[1], v[j * 3 + 2] - p[2]) <= eps) { hit = j; break; }
      if (hit < 0) { hit = v.length / 3; v.push(...p); const k = key(...c); (cell.get(k) || cell.set(k, []).get(k)).push(hit); }
      map[i] = hit;
    }
    return { v, f: m.f.map(f => f.map(i => map[i]).filter((x, j, a) => x !== a[(j + 1) % a.length])).filter(f => f.length >= 3) };
  }
  // Thickness: the surface given a thickness of T metres, inward (out of a closed shape, its walls: it becomes hollow,
  // as a printed shell; out of a sheet, a slab), or outward below 0. Each point moves along the way the faces round it
  // face, further where they meet at an angle so the walls stay the same thickness; open edges get a rim between the
  // two sides.
  function solidify(m0, t) {
    const m = merge({ v: m0.v.slice(), f: m0.f.map(f => f.slice()) }, 1e-6), n = m.v.length / 3;
    const vn = Array.from({ length: n }, () => [0, 0, 0]), fn = m.f.map(f => faceNormal(m, f)), around = Array.from({ length: n }, () => []);
    m.f.forEach((f, i) => { let a = [0, 0, 0]; for (let k = 0; k < f.length; k++) { const p = V(m, f[k]), q = V(m, f[(k + 1) % f.length]);
      a = add(a, [(p[1] - q[1]) * (p[2] + q[2]), (p[2] - q[2]) * (p[0] + q[0]), (p[0] - q[0]) * (p[1] + q[1])]); }
      for (const v of f) { vn[v] = add(vn[v], a); around[v].push(i); } });
    const inner = [];
    for (let i = 0; i < n; i++) {
      const u = norm(vn[i]); let c = 1; for (const fi of around[i]) c = Math.min(c, Math.max(.3, dot(u, fn[fi])));
      const p = V(m, i), k = t / c; inner.push(p[0] - u[0] * k, p[1] - u[1] * k, p[2] - u[2] * k);
    }
    const out = { v: [...m.v, ...inner], f: [...m.f.map(f => f.slice()), ...m.f.map(f => f.slice().reverse().map(i => i + n))] };
    // the rim: an edge only one face has, joined to its copy, facing away from that face
    const seen = new Map(); m.f.forEach((f, fi) => f.forEach((a, k) => { const b = f[(k + 1) % f.length], key = ek(a, b); const e = seen.get(key); if (e) e.n++; else seen.set(key, { a, b, fi, n: 1 }); }));
    for (const e of seen.values()) if (e.n === 1) {
      const { a, b, fi } = e, f = m.f[fi]; let cx = [0, 0, 0]; for (const v of f) cx = add(cx, V(m, v)); cx = mul(cx, 1 / f.length);
      let q = [a, b, b + n, a + n]; const qn = faceNormal(out, q), mid = mul(add(V(m, a), V(m, b)), .5);
      if (dot(qn, sub(mid, cx)) < 0) q = q.reverse(); out.f.push(q);
    }
    if (t < 0) out.f = out.f.map(f => f.slice().reverse());
    return out;
  }
  function mirrorMesh(m, ax, eps = 1e-4) {
    const nv = m.v.length / 3, map = new Int32Array(nv), v = m.v.slice();
    for (let i = 0; i < nv; i++) { if (Math.abs(m.v[i * 3 + ax]) < eps) { map[i] = i; continue; } const p = V(m, i); p[ax] = -p[ax]; map[i] = v.length / 3; v.push(...p); }
    return { v, f: [...m.f.map(f => f.slice()), ...m.f.map(f => f.map(i => map[i]).reverse())] };
  }
  function copiesOf(m, n, step) {
    const nv = m.v.length / 3; if (!step.some(x => Math.abs(x) > 1e-9)) {
      let lo = Infinity, hi = -Infinity; for (let i = 0; i < nv; i++) { lo = Math.min(lo, m.v[i * 3]); hi = Math.max(hi, m.v[i * 3]); } step = [hi - lo || 1, 0, 0]; }
    const v = [], f = [];
    for (let k = 0; k < n; k++) { for (let i = 0; i < nv; i++) v.push(m.v[i * 3] + step[0] * k, m.v[i * 3 + 1] + step[1] * k, m.v[i * 3 + 2] + step[2] * k); for (const face of m.f) f.push(face.map(i => i + k * nv)); }
    return { v, f };
  }
  // Deform, as a modelling program's simple deform: the whole shape bent into an arc, twisted, tapered or stretched
  // along one axis, measured from its middle. Bend: AMOUNT degrees of arc over its length along AXIS, towards the next
  // axis round (x bends up toward y, y toward x, z toward y). Twist: AMOUNT degrees from one end to the other. Taper:
  // AMOUNT % bigger at the + end and smaller at the - end. Stretch: AMOUNT % longer along AXIS, thinner across it, the
  // same volume.
  const DEFORMS = ['bend', 'twist', 'taper', 'stretch', 'coil', 'wave'];
  // each face cut into quads from its middle to its edges' middles, the points staying where they are (no rounding),
  // so a blocky shape has enough points along it to bend smoothly
  function splitFlat(m) {
    const v = m.v.slice(), f = [], mids = new Map(), at = i => [m.v[i * 3], m.v[i * 3 + 1], m.v[i * 3 + 2]];
    const add = p => { v.push(...p); return v.length / 3 - 1; };
    const mid = (a, b) => { const k = a < b ? a + ',' + b : b + ',' + a; if (!mids.has(k)) { const p = at(a), q = at(b); mids.set(k, add(p.map((x, i) => (x + q[i]) / 2))); } return mids.get(k); };
    for (const face of m.f) {
      const c = add(face.map(at).reduce((s, p) => s.map((x, i) => x + p[i] / face.length), [0, 0, 0]));
      for (let k = 0; k < face.length; k++) { const prev = face[(k + face.length - 1) % face.length], cur = face[k], next = face[(k + 1) % face.length]; f.push([cur, mid(cur, next), c, mid(prev, cur)]); }
    }
    return { v, f };
  }
  function deformMesh(m, kind, amount, axis = 'y') {
    const A = { x: 0, y: 1, z: 2 }[axis] ?? 1, B = A === 1 ? 0 : 1, C = 3 - A - B; if (!m.v.length || !amount) return m;
    // bending and twisting need points along the length: blocky faces are cut until none spans more than a twelfth of it
    if (kind === 'bend' || kind === 'twist' || kind === 'taper' || kind === 'coil' || kind === 'wave') {
      let lo = Infinity, hi = -Infinity; for (let i = A; i < m.v.length; i += 3) { lo = Math.min(lo, m.v[i]); hi = Math.max(hi, m.v[i]); }
      const span = m2 => { let worst = 0; for (const face of m2.f) { let a = Infinity, b = -Infinity; for (const i of face) { a = Math.min(a, m2.v[i * 3 + A]); b = Math.max(b, m2.v[i * 3 + A]); } worst = Math.max(worst, b - a); } return worst; };
      const parts = kind === 'coil' ? Math.max(12, Math.min(96, Math.ceil(Math.abs(amount) / 30))) : kind === 'wave' ? 24 : 12;
      for (let k = 0; k < 6 && m.f.length < 12000 && span(m) > (hi - lo) / parts; k++) m = splitFlat(m);
    }
    const v = m.v.slice(), n = v.length / 3;
    let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], v[i * 3 + c]); hi[c] = Math.max(hi[c], v[i * 3 + c]); }
    const mid = lo.map((l, c) => (l + hi[c]) / 2), half = Math.max(1e-9, (hi[A] - lo[A]) / 2), L = 2 * half;
    // a coil: its length wound round a spring's axis (the Along axis, through its middle), AMOUNT degrees in all (360 a
    // turn); the turns sit a shape's thickness and a half apart, so they never touch, and the radius uses up the rest
    let coil = null;
    if (kind === 'coil') {
      const turns = Math.max(.05, Math.abs(amount) / 360), side = Math.max(hi[B] - lo[B], hi[C] - lo[C], 1e-6), per = L / turns;
      let p = Math.max(side * 1.5, 1e-6); if (p > per * .7) p = per * .7;
      coil = { turns, p, r: Math.sqrt(Math.max(1e-12, per * per - p * p)) / (2 * Math.PI), dir: amount < 0 ? -1 : 1, H: turns * p };
    }
    // a wave: the length laid along two waves (in the next axis's direction), AMOUNT % of one wave's length from crest to
    // trough; the shape is worked out at unit size and scaled so its path keeps the shape's own length (it bends, it
    // does not stretch)
    let wave = null;
    if (kind === 'wave') {
      const cyc = 2, ar = amount / 100 / cyc / 2, yr = u => ar * Math.sin(2 * Math.PI * cyc * u), dr = u => ar * 2 * Math.PI * cyc * Math.cos(2 * Math.PI * cyc * u);
      const N = 800, s1 = new Float64Array(N + 1); for (let j = 1; j <= N; j++) s1[j] = s1[j - 1] + Math.hypot(1 / N, yr(j / N) - yr((j - 1) / N));
      const X = L / s1[N], s = s1.map(v => v * X);
      wave = { X, N, s, y: x => X * yr(x / X), slope: x => dr(x / X) };
    }
    for (let i = 0; i < n; i++) {
      const a = v[i * 3 + A] - mid[A], b = v[i * 3 + B] - mid[B], c = v[i * 3 + C] - mid[C], t = a / half;
      let na = a, nb = b, nc = c;
      if (kind === 'bend') { const th = amount * Math.PI / 180, R = (2 * half) / th, ph = a / R; na = (R - b) * Math.sin(ph); nb = R - (R - b) * Math.cos(ph); }
      else if (kind === 'twist') { const ang = amount * Math.PI / 180 * t / 2; nb = b * Math.cos(ang) - c * Math.sin(ang); nc = b * Math.sin(ang) + c * Math.cos(ang); }
      else if (kind === 'taper') { const k = Math.max(0, 1 + amount / 100 * t); nb = b * k; nc = c * k; }
      else if (kind === 'stretch') { const k = Math.max(.01, 1 + amount / 100), w = 1 / Math.sqrt(k); na = a * k; nb = b * w; nc = c * w; }
      else if (coil) {
        const { turns, p, r, dir, H } = coil, th = dir * (a + half) / L * turns * 2 * Math.PI, rise = (a + half) / L * H - H / 2;
        // the path, its way forward, outward from the axis, and the third way round
        const ct = Math.cos(th), st = Math.sin(th), tl = Math.hypot(2 * Math.PI * r, p), T = [-st * 2 * Math.PI * r * dir / tl, ct * 2 * Math.PI * r * dir / tl, p / tl], Rh = [ct, st, 0];
        const Nb = [T[1] * Rh[2] - T[2] * Rh[1], T[2] * Rh[0] - T[0] * Rh[2], T[0] * Rh[1] - T[1] * Rh[0]];
        nb = (r + b) * ct + c * Nb[0]; nc = (r + b) * st + c * Nb[1]; na = rise + c * Nb[2];
      }
      else if (wave) {
        const { X, N, s, y, slope } = wave, want = a + half; let j = 1; while (j < N && s[j] < want) j++;
        const f = (want - s[j - 1]) / Math.max(1e-12, s[j] - s[j - 1]), x = ((j - 1) + Math.max(0, Math.min(1, f))) / N * X, k = slope(x), l = Math.hypot(1, k);
        na = x - X / 2 - b * k / l; nb = y(x) + b / l;
      }
      v[i * 3 + A] = mid[A] + na; v[i * 3 + B] = mid[B] + nb; v[i * 3 + C] = mid[C] + nc;
    }
    return { ...m, v };
  }
  function modified(P, m = P.mesh) {
    const ax = { x: 0, y: 1, z: 2 }[P.mirror]; if (ax != null) m = mirrorMesh(m, ax);
    const n = Math.max(1, Math.min(64, Math.round(+P.arrayN || 1))); if (n > 1) m = copiesOf(m, n, (P.arrayStep || [0, 0, 0]).map(Number));
    if (+P.bevel > 0) m = bevel(m, +P.bevel, +P.bevelSeg || 1);
    if (+P.thick) m = solidify(m, +P.thick);
    if (DEFORMS.includes(P.deform) && +P.deformAmt) m = deformMesh(m, P.deform, +P.deformAmt, P.deformAxis || 'y');
    return m;
  }
  const uvLocked = P => !!(P?.mesh?.uvManual || P?.mesh?.uvSeams?.length);
  const UV_LOCK = 'Clear seams & layout in UV Layout before changing cage topology (Undo restores the UVs).';
  const topologyLocked = P => uvLocked(P) || !!P?.armature;
  const lockMessage = P => P?.armature?'Remove the custom armature before changing cage topology; weights depend on these indices (Undo restores the rig).':UV_LOCK;
  const hasMods = P => !!P.mirror || Math.round(+P.arrayN || 1) > 1 || !!+P.thick || +P.bevel > 0 || (DEFORMS.includes(P.deform) && !!+P.deformAmt);
  // while it is edited: the cage and what the modifiers add, the added faces not pickable (their faces read -1)
  function editGeometry(P) {
    const F = P.mesh.f.length, g = geometry(hasMods(P) && state_.mode !== 'edge' ? modified(P) : P.mesh, 0, !!P.smooth);
    if (g.userData.tri) g.userData.tri = g.userData.tri.map(fi => fi < F ? fi : -1); return g;
  }
  function applyMods(P) { if (!hasMods(P)) return; if (topologyLocked(P)) return say(lockMessage(P)); const m = modified(P); m.v = m.v.map(r4); P.mesh = m; delete P.mirror; delete P.arrayN; delete P.arrayStep; delete P.thick; delete P.bevel; delete P.bevelSeg; delete P.deform; delete P.deformAmt; delete P.deformAxis; state_.sel.clear(); changed(P); say(`Applied: ${m.f.length} faces now`); }
  // in the world: built again when the mesh changes; while it is being edited, its cage as it is
  const built = new Map();
  World.custom.mesh = P => {
    if (!P.mesh?.v?.length) return null;
    const editing = state_.editing === P.id, lvl = editing ? 0 : Math.max(0, Math.round(+P.subdiv || 0)), key = `${P.meshRev || 0}|${lvl}|${!!P.smooth}|${modsKey(P)}|${editing}|${editing && state_.mode === 'edge'}`;
    let c = built.get(P.id);
    if (!c || c.key !== key) { c?.g.dispose(); c = { key, g: editing ? editGeometry(P) : geometry(hasMods(P) ? modified(P) : P.mesh, lvl, !!P.smooth && lvl >= 0) }; built.set(P.id, c); }
    return c.g;
  };
  World.PARTS.push('mesh');

  // ----- editing -----
  const state_ = { editing: null, mode: 'face', sel: new Set(), pivot: new T.Object3D(), start: null, sculpt: null, pending: null };
  const ed = () => SceneEd.api, P_ = () => SceneEd.selected;
  const meshNode = () => { const n = ed().findNode(state_.editing); let m = null; n?.traverse(x => { if (!m && x.isMesh && x.userData.partId === state_.editing) m = x; }); return m; };
  function changed(P, record = true) { P.meshRev = (P.meshRev || 0) + 1; if (record) SceneEd.record(); else SceneEd.redraw(); World.version++; }
  function makeEditable(P) {
    if (P.type === 'mesh') return P;
    const m = editable(P), keep = ['id', 'name', 'at', 'turn', 'scale', 'keys', 'finish', 'color', ...Object.keys(World.MATERIAL_FIELDS), 'spin', 'bob', 'children', 'hidden', 'keepPct'];
    if (P.type === 'sketch' && P.name?.endsWith(' sketch')) P.name = P.name.replace(/ sketch$/, '');
    for (const k of Object.keys(P)) if (!keep.includes(k)) delete P[k];
    P.type = 'mesh'; P.mesh = m; P.meshRev = 1; if (!P.finish) P.finish = 'plastic';
    return P;
  }
  // only a shape can be edited or sculpted: a camera, a person, a light or a model from a file stays what it is
  const shaped = P => !!P && P.type !== 'label' && (P.type === 'mesh' || P.type === 'sketch' || !!World.partGeometry(P)?.attributes?.position);
  function startEdit(P, mode = 'face') { if (!shaped(P)) return; makeEditable(P); state_.editing = P.id; state_.mode = mode; state_.sel.clear(); state_.sculpt = null; changed(P, false); SceneEd.refreshUI(); }
  function stopEdit() { const P = find(); state_.editing = null; state_.sel.clear(); state_.sculpt = null; ed().gizmo.detach(); if (P) changed(P); SceneEd.refreshUI(); if(P?.armature&&typeof requestAnimationFrame==='function')requestAnimationFrame(()=>requestAnimationFrame(()=>{if(SceneEd.selected===P)SceneEd.refreshUI();})); }
  const find = () => state_.editing ? World.findPart(SceneEd.layer?.p.objects, state_.editing)?.P : null;

  // what is picked, as points (a face picks its corners)
  const selPoints = P => { if (state_.mode === 'edge') return edgePoints(P.mesh, state_.sel); const s = new Set(); if (state_.mode === 'vertex') state_.sel.forEach(i => { if (i >= 0 && i < P.mesh.v.length / 3) s.add(i); }); else state_.sel.forEach(fi => P.mesh.f[fi]?.forEach(i => s.add(i))); return [...s]; };
  function pickMode(P, mode) { state_.mode = mode; state_.sel.clear(); World.version++; placePivot(P); SceneEd.refreshUI(); }
  function selectEdges(P, ids) { if (state_.editing !== P.id || state_.sculpt) throw new Error('Enter Edit mesh first'); const selected = edgeIds(P.mesh, ids); state_.mode = 'edge'; state_.sel = new Set(selected); World.version++; placePivot(P); SceneEd.refreshUI(); return selected; }
  function selectVertices(P,ids,empty=false){if(state_.editing!==P.id||state_.sculpt)throw Error('Enter Edit mesh first');if(!Array.isArray(ids)||!empty&&!ids.length||ids.some(i=>!Number.isInteger(i)||i<0||i>=P.mesh.v.length/3))throw Error('Give valid cage point indices');state_.mode='vertex';state_.sel=new Set(ids);World.version++;placePivot(P);SceneEd.refreshUI();return [...state_.sel];}
  const canSplit = P => !(P.shapeEdit || P.shapes?.length || P.armature);
  function splitPicked(P, ids = [...state_.sel]) {
    if (!canSplit(P)) throw Error(P.armature?lockMessage(P):'Shape keys depend on these point indices; remove them before changing topology');
    const result = splitEdges(P.mesh, ids); P.mesh = result.mesh;
    if (state_.editing === P.id) { state_.mode = 'edge'; state_.sel = new Set(result.edges); }
    changed(P); say(`Split ${result.added} edge${result.added === 1 ? '' : 's'}: ${result.added} new point${result.added === 1 ? '' : 's'}`); return result;
  }
  function edgeAction(P, action) { try { if (action === 'split-edge') splitPicked(P); else selectEdges(P, (action === 'ring-edge' ? edgeRing : edgeBoundary)(P.mesh, [...state_.sel])); } catch (error) { say(error.message || String(error)); } }
  function placePivot(P) {
    const pts = selPoints(P), mesh = meshNode(), gz = ed().gizmo;
    if (!pts.length || !mesh) { if (gz.object === state_.pivot) gz.detach(); return; }
    const c = mul(pts.reduce((s, i) => add(s, V(P.mesh, i)), [0, 0, 0]), 1 / pts.length);
    if (state_.pivot.parent !== mesh) mesh.add(state_.pivot);
    if (!state_.start) { state_.pivot.position.set(...c); state_.pivot.rotation.set(0, 0, 0); state_.pivot.scale.set(1, 1, 1); state_.pivot.updateMatrix(); }
    if (gz.object !== state_.pivot) gz.attach(state_.pivot);
  }
  // the gizmo moving what is picked: every picked point by how the pivot moved since the drag began
  function hookGizmo() {
    const gz = ed().gizmo; if (gz.meshHooked) return; gz.meshHooked = true;   // the gizmo is a controller, not an Object3D: it has no userData
    gz.addEventListener('dragging-changed', e => { const P = find(); if (!P || gz.object !== state_.pivot) return;
      if (e.value) { state_.pivot.updateMatrix(); state_.start = { m: state_.pivot.matrix.clone().invert(), pts: selPoints(P).map(i => [i, V(P.mesh, i)]) }; }
      else { state_.start = null; changed(P); } });
    gz.addEventListener('objectChange', () => { const P = find(); if (!P || gz.object !== state_.pivot || !state_.start) return;
      state_.pivot.updateMatrix(); const d = state_.pivot.matrix.clone().multiply(state_.start.m), v = new T.Vector3();
      for (const [i, p] of state_.start.pts) { v.set(...p).applyMatrix4(d); P.mesh.v[i * 3] = r4(v.x); P.mesh.v[i * 3 + 1] = r4(v.y); P.mesh.v[i * 3 + 2] = r4(v.z); }
      live(P); });
  }
  // the mesh redrawn at once, without building the whole world again
  function live(P) { const mesh = meshNode(); if (!mesh) return; const g = editGeometry(P); mesh.geometry = g;
    P.meshRev = (P.meshRev || 0) + 1; built.set(P.id, { key: `${P.meshRev}|0|${!!P.smooth}|${modsKey(P)}|true|${state_.mode === 'edge'}`, g }); SceneEd.redraw(); }

  // ----- tools -----
  function extrude(P, dist = .1) {
    if (topologyLocked(P)) return say(lockMessage(P));
    const m = P.mesh, S = [...state_.sel]; if (state_.mode !== 'face' || !S.length) return say('Pick faces to extrude');
    const inSel = new Set(S), E = edges(m), nm = norm(S.reduce((s, fi) => add(s, faceNormal(m, m.f[fi])), [0, 0, 0])), map = new Map();
    for (const fi of S) for (const i of m.f[fi]) if (!map.has(i)) map.set(i, push(m, add(V(m, i), mul(nm, dist))));
    for (const fi of S) { const f = m.f[fi];
      f.forEach((a, i) => { const b = f[(i + 1) % f.length], e = E.get(ek(a, b));
        if (e.faces.filter(x => inSel.has(x)).length === 1) m.f.push([a, b, map.get(b), map.get(a)]); });
      m.f[fi] = f.map(i => map.get(i)); }
    ed().gizmo.setMode('translate'); changed(P);
  }
  function inset(P, amount = .2, lift = 0) {
    if (topologyLocked(P)) return say(lockMessage(P));
    const m = P.mesh, S = [...state_.sel]; if (state_.mode !== 'face' || !S.length) return say('Pick faces to inset');
    for (const fi of S) { const f = m.f[fi], c = centre(m, f), n = faceNormal(m, f);
      const inner = f.map(i => push(m, add(add(V(m, i), mul(sub(c, V(m, i)), amount)), mul(n, lift))));
      f.forEach((a, i) => m.f.push([a, f[(i + 1) % f.length], inner[(i + 1) % f.length], inner[i]])); m.f[fi] = inner; }
    changed(P);
  }
  function loopCut(P, turn = false) {
    if (topologyLocked(P)) return say(lockMessage(P));
    const m = P.mesh, fi0 = [...state_.sel][0]; if (state_.mode !== 'face' || fi0 == null || m.f[fi0].length !== 4) return say('Pick a four-sided face to cut a loop through');
    const E = edges(m), ring = [], seen = new Set();
    // walk from the face across its opposite edges, both ways, through four-sided faces
    const walk = (fi, enter) => { while (fi != null && !seen.has(fi) && m.f[fi].length === 4) { seen.add(fi); ring.push([fi, enter]);
      const f = m.f[fi], a = f[(enter + 2) % 4], b = f[(enter + 3) % 4], e = E.get(ek(a, b)), next = e.faces.find(x => x !== fi);
      if (next == null) break; const g = m.f[next]; enter = g.findIndex((x, i) => ek(x, g[(i + 1) % g.length]) === ek(a, b)); fi = next; } };
    const s = turn ? 1 : 0; walk(fi0, s);
    { const f = m.f[fi0], a = f[s], b = f[(s + 1) % 4], e = E.get(ek(a, b)), back = e.faces.find(x => x !== fi0);
      if (back != null && !seen.has(back)) { const g = m.f[back]; walk(back, g.findIndex((x, i) => ek(x, g[(i + 1) % g.length]) === ek(a, b))); } }
    const mid = new Map(), midOf = (a, b) => { const k = ek(a, b); if (!mid.has(k)) mid.set(k, push(m, mul(add(V(m, a), V(m, b)), .5))); return mid.get(k); };
    for (const [fi, en] of ring) { const f = m.f[fi], v0 = f[en], v1 = f[(en + 1) % 4], v2 = f[(en + 2) % 4], v3 = f[(en + 3) % 4];
      const m1 = midOf(v0, v1), m2 = midOf(v2, v3); m.f[fi] = [v0, m1, m2, v3]; m.f.push([m1, v1, v2, m2]); }
    state_.sel.clear(); changed(P); say(`Cut a loop through ${ring.length} face${ring.length > 1 ? 's' : ''}`);
  }
  function remove(P) {
    if (topologyLocked(P)) return say(lockMessage(P));
    const m = P.mesh;
    if (state_.mode === 'face') { const S = state_.sel; m.f = m.f.filter((_, i) => !S.has(i)); }
    else { const S = state_.sel; m.f = m.f.filter(f => !f.some(i => S.has(i))); }
    state_.sel.clear(); compact(m); changed(P);
  }
  function merge(m, eps = .001) {
    const key = (i) => [0, 1, 2].map(k => Math.round(m.v[i * 3 + k] / eps)).join(','), to = new Map(), map = [], v = [];
    for (let i = 0; i < m.v.length / 3; i++) { const k = key(i); if (!to.has(k)) { to.set(k, v.length / 3); v.push(m.v[i * 3], m.v[i * 3 + 1], m.v[i * 3 + 2]); } map[i] = to.get(k); }
    m.v = v; m.f = m.f.map(f => f.map(i => map[i]).filter((x, j, a) => x !== a[(j + 1) % a.length])).filter(f => f.length >= 3);
    return m;
  }
  function applySubdiv(P) { if (topologyLocked(P)) return say(lockMessage(P)); const lvl = Math.max(1, Math.round(+P.subdiv || 1)); let m = P.mesh; for (let i = 0; i < lvl; i++) m = subdivide(m);
    m.v = m.v.map(r4); P.mesh = m; P.subdiv = 0; state_.sel.clear(); changed(P); say(`Applied: ${m.f.length} faces now`); }

  // ----- simplifying: fewer triangles, the same shape -----
  // edge by edge, the pair of points whose joining changes the surface least is joined (each point keeps the planes of
  // the faces round it, and the error of a new place is its distance from all of them); an open edge keeps its line,
  // a join that would fold a face over is skipped, and it stops at KEEP of the triangles
  function decimate(m0, keep = .5) {
    const tri = m0.f.flatMap(f => triangles(m0, f)), m = merge({ v: m0.v.slice(), f: tri }, 1e-6), nv = m.v.length / 3;
    const P = []; for (let i = 0; i < nv; i++) P.push([m.v[i * 3], m.v[i * 3 + 1], m.v[i * 3 + 2]]);
    const T = m.f, alive = new Uint8Array(T.length).fill(1), vt = Array.from({ length: nv }, () => new Set());
    T.forEach((t, i) => t.forEach(v => vt[v].add(i)));
    const Q = Array.from({ length: nv }, () => new Float64Array(10));
    const addQ = (q, a, b, c, d, w) => { q[0] += w * a * a; q[1] += w * a * b; q[2] += w * a * c; q[3] += w * a * d; q[4] += w * b * b; q[5] += w * b * c; q[6] += w * b * d; q[7] += w * c * c; q[8] += w * c * d; q[9] += w * d * d; };
    const nrm = t => cross(sub(P[t[1]], P[t[0]]), sub(P[t[2]], P[t[0]]));
    T.forEach(t => { const n = nrm(t), l = Math.hypot(...n); if (l < 1e-12) return; const u = [n[0] / l, n[1] / l, n[2] / l], d = -dot(u, P[t[0]]); for (const v of t) addQ(Q[v], u[0], u[1], u[2], d, l / 2); });
    // open edges: a steep plane along each, through the face's own normal
    const count = new Map(), key = (a, b) => a < b ? a * nv + b : b * nv + a;
    T.forEach((t, i) => t.forEach((a, k) => { const b = t[(k + 1) % 3], K = key(a, b); const e = count.get(K); if (e) e.n++; else count.set(K, { a, b, t: i, n: 1 }); }));
    for (const e of count.values()) if (e.n === 1) {
      const n = norm(nrm(T[e.t])), along = sub(P[e.b], P[e.a]), len = Math.hypot(...along), u = norm(cross(along, n)), d = -dot(u, P[e.a]), w = 1e3 * len * len;
      addQ(Q[e.a], u[0], u[1], u[2], d, w); addQ(Q[e.b], u[0], u[1], u[2], d, w);
    }
    const ver = new Int32Array(nv);
    const cost = (a, b) => {
      const q = new Float64Array(10); for (let i = 0; i < 10; i++) q[i] = Q[a][i] + Q[b][i];
      const err = p => q[0] * p[0] * p[0] + 2 * q[1] * p[0] * p[1] + 2 * q[2] * p[0] * p[2] + 2 * q[3] * p[0] + q[4] * p[1] * p[1] + 2 * q[5] * p[1] * p[2] + 2 * q[6] * p[1] + q[7] * p[2] * p[2] + 2 * q[8] * p[2] + q[9];
      // the best place: where the error is least, if that can be solved; else the better of the two ends and the middle
      const A = [[q[0], q[1], q[2]], [q[1], q[4], q[5]], [q[2], q[5], q[7]]], B = [-q[3], -q[6], -q[8]];
      const det = A[0][0] * (A[1][1] * A[2][2] - A[1][2] * A[2][1]) - A[0][1] * (A[1][0] * A[2][2] - A[1][2] * A[2][0]) + A[0][2] * (A[1][0] * A[2][1] - A[1][1] * A[2][0]);
      const cands = [P[a], P[b], mul(add(P[a], P[b]), .5)];
      const scale = Math.max(1e-12, Math.abs(A[0][0]) + Math.abs(A[1][1]) + Math.abs(A[2][2])) ** 3;
      if (Math.abs(det) > 1e-9 * scale) {
        const sol = [0, 1, 2].map(c => { const M2 = A.map((r, i) => r.map((v, j) => j === c ? B[i] : v));
          return (M2[0][0] * (M2[1][1] * M2[2][2] - M2[1][2] * M2[2][1]) - M2[0][1] * (M2[1][0] * M2[2][2] - M2[1][2] * M2[2][0]) + M2[0][2] * (M2[1][0] * M2[2][1] - M2[1][1] * M2[2][0])) / det; });
        // not far off the edge: a solved place far away is a sign of a nearly flat patch
        const span = Math.hypot(...sub(P[a], P[b])); if (Math.hypot(...sub(sol, cands[2])) < span * 2) cands.unshift(sol);
      }
      let best = null, bc = Infinity; for (const p of cands) { const c = err(p); if (c < bc) { bc = c; best = p; } }
      return { c: Math.max(0, bc), p: best };
    };
    // a heap of joins, cheapest first; an entry whose points have changed since is passed over
    const H = []; const up = i => { while (i) { const j = (i - 1) >> 1; if (H[j].c <= H[i].c) break; [H[i], H[j]] = [H[j], H[i]]; i = j; } };
    const down = i => { for (;;) { let s = i; const l = 2 * i + 1, r = l + 1; if (l < H.length && H[l].c < H[s].c) s = l; if (r < H.length && H[r].c < H[s].c) s = r; if (s === i) break; [H[i], H[s]] = [H[s], H[i]]; i = s; } };
    const pushE = (a, b) => { const r = cost(a, b); H.push({ c: r.c, p: r.p, a, b, va: ver[a], vb: ver[b] }); up(H.length - 1); };
    const popE = () => { const top = H[0], last = H.pop(); if (H.length) { H[0] = last; down(0); } return top; };
    for (const e of count.values()) pushE(e.a, e.b);
    const around = v => { const out = new Set(); for (const ti of vt[v]) for (const w of T[ti]) if (w !== v) out.add(w); return out; };
    let live = T.length; const want = Math.max(4, Math.round(T.length * keep)), dead = new Uint8Array(nv);
    while (live > want && H.length) {
      const e = popE(); const { a, b } = e;
      if (dead[a] || dead[b] || e.va !== ver[a] || e.vb !== ver[b]) continue;
      // the two must share just the points of the faces on their edge, or the surface would pinch
      const na = around(a), nb = around(b); let shared = 0; for (const w of na) if (nb.has(w)) shared++;
      const onEdge = [...vt[a]].filter(ti => T[ti].includes(b)).length; if (!onEdge || shared > onEdge) continue;
      // no face may turn over
      let flips = false;
      for (const v of [a, b]) for (const ti of vt[v]) { const t = T[ti]; if (t.includes(a) && t.includes(b)) continue;
        const n0 = nrm(t), q = t.map(w => w === v ? e.p : P[w]), n1 = cross(sub(q[1], q[0]), sub(q[2], q[0]));
        if (dot(n0, n1) <= .2 * Math.hypot(...n0) * Math.hypot(...n1)) { flips = true; break; } }
      if (flips) continue;
      // join B into A, at the new place
      P[a] = e.p; for (let i = 0; i < 10; i++) Q[a][i] += Q[b][i];
      for (const ti of [...vt[b]]) { const t = T[ti];
        if (t.includes(a)) { alive[ti] = 0; live--; for (const w of t) vt[w].delete(ti); }
        else { t[t.indexOf(b)] = a; vt[a].add(ti); } }
      // only A's edges change (its place and its planes); the rest keep their costs
      vt[b].clear(); dead[b] = 1; ver[a]++;
      for (const w of around(a)) pushE(a, w);
    }
    const out = { v: [], f: [] }, map = new Map();
    T.forEach((t, i) => { if (!alive[i]) return; out.f.push(t.map(v => { if (!map.has(v)) { map.set(v, out.v.length / 3); out.v.push(r4(P[v][0]), r4(P[v][1]), r4(P[v][2])); } return map.get(v); })); });
    return { mesh: out, before: T.length, after: out.f.length };
  }
  function simplify(P, keep) {
    if (topologyLocked(P)) throw Error(lockMessage(P));
    makeEditable(P); keep = Math.max(.01, Math.min(1, keep));
    const r = decimate(P.mesh, keep); P.mesh = r.mesh; delete P.mesh.uv; P.subdiv = 0;
    if (state_.editing === P.id) state_.sel.clear(); changed(P); say(`Simplified: ${r.before} triangles to ${r.after}`); return r;
  }

  // ----- booleans: one prop with another, the result a mesh in the first's place -----
  function booleanWith(A, B2, op) {
    if (topologyLocked(A) || (op === 'ADDITION' && topologyLocked(B2))) { say(lockMessage(topologyLocked(A)?A:B2)); return false; }
    const W = ed().B, nodeA = ed().findNode(A.id), nodeB = ed().findNode(B2.id); if (!nodeA || !nodeB) return say('Both have to be in view');
    const brush = node => { const parts = []; node.updateMatrixWorld(true);
      node.traverse(x => { if (x.isMesh && x.visible) { let g = x.geometry.clone(); g.applyMatrix4(x.matrixWorld); if (g.index) g = g.toNonIndexed();
        for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
        if (!g.attributes.uv) g.setAttribute('uv', new T.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
        if (!g.attributes.normal) g.computeVertexNormals(); parts.push(g); } });
      const g = T.BufferGeometryUtils.mergeGeometries(parts); const b = new T.Brush(g); b.updateMatrixWorld(); return b; };
    const ev = new T.Evaluator(); ev.attributes = ['position', 'normal'];
    const out = ev.evaluate(brush(nodeA), brush(nodeB), T.CSG[op]);
    // back into the first prop's own space, in metres
    const inv = new T.Matrix4().copy(nodeA.matrixWorld).invert().premultiply(new T.Matrix4().makeScale(1 / M, 1 / M, 1 / M));
    const g = out.geometry.clone(); g.applyMatrix4(inv);
    const keep = { id: A.id, name: A.name, at: A.at, turn: A.turn, scale: A.scale, keys: A.keys, finish: A.finish, color: A.color };
    for (const k of Object.keys(World.MATERIAL_FIELDS)) if (A[k] != null) keep[k] = A[k];
    for (const k of Object.keys(A)) delete A[k]; Object.assign(A, Object.fromEntries(Object.entries(keep).filter(([, v]) => v !== undefined)));
    A.type = 'mesh'; A.mesh = fromGeometry(g); A.meshRev = 1; A.smooth = false;
    const f = World.findPart(SceneEd.layer.p.objects, B2.id); if (f && op !== 'ADDITION') { f.P.hidden = true; } else if (f) f.list.splice(f.list.indexOf(f.P), 1);
    void W; changed(A); say(op === 'SUBTRACTION' ? `Cut ${B2.name || B2.type} out (it is hidden, not gone)` : op === 'ADDITION' ? 'Joined' : `Kept the overlap (${B2.name || B2.type} is hidden)`);
  }

  // ----- sculpting -----
  const BRUSHES = [['draw', 'Draw'], ['smooth', 'Smooth'], ['grab', 'Grab'], ['inflate', 'Inflate'], ['flatten', 'Flatten']];
  const brush = { kind: 'draw', radius: .15, strength: .5 };
  let neighbours = null;
  function sculptAt(P, e, first) {
    const mesh = meshNode(), a = ed(); if (!mesh || !a.cam) return false;
    const r = a.canvas.getBoundingClientRect(), ray = new T.Raycaster(); ray.firstHitOnly = true;
    ray.setFromCamera(new T.Vector2((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1), a.cam);
    if (!mesh.geometry.boundsTree) mesh.geometry.computeBoundsTree();
    const hits = []; T.acceleratedRaycast.call(mesh, ray, hits);
    const h = hits.sort((x, y) => x.distance - y.distance)[0];
    if (!h && brush.kind !== 'grab') return true;
    const m = P.mesh, inv = new T.Matrix4().copy(mesh.matrixWorld).invert();
    if (first) { neighbours = Array.from({ length: m.v.length / 3 }, () => new Set()); for (const f of m.f) f.forEach((x, i) => { const y = f[(i + 1) % f.length]; neighbours[x].add(y); neighbours[y].add(x); });
      state_.grab = h ? { p: h.point.clone().applyMatrix4(inv), d: h.distance } : null; }
    const at = h ? h.point.clone().applyMatrix4(inv) : null, n = h ? h.face.normal.clone() : null, R = brush.radius, k = brush.strength * (e.ctrlKey || e.metaKey ? -1 : 1);
    if (brush.kind === 'grab') { if (!state_.grab) return true;
      const p = new T.Vector3(); ray.ray.at(state_.grab.d, p); p.applyMatrix4(inv); const d = p.clone().sub(state_.grab.p); state_.grab.p.copy(p);
      for (let i = 0; i < m.v.length / 3; i++) { const q = V(m, i), w = falloff(Math.hypot(q[0] - p.x + d.x, q[1] - p.y + d.y, q[2] - p.z + d.z), R); if (w > 0) { m.v[i * 3] += d.x * w; m.v[i * 3 + 1] += d.y * w; m.v[i * 3 + 2] += d.z * w; } } }
    else for (let i = 0; i < m.v.length / 3; i++) {
      const q = V(m, i), w = falloff(Math.hypot(q[0] - at.x, q[1] - at.y, q[2] - at.z), R); if (w <= 0) continue;
      let dlt;
      if (brush.kind === 'draw') dlt = mul([n.x, n.y, n.z], .01 * k * w);
      else if (brush.kind === 'inflate') { const vn = vertexNormal(m, i); dlt = mul(vn, .01 * k * w); }
      else if (brush.kind === 'smooth') { const ns = [...neighbours[i]]; if (!ns.length) continue; const avg = mul(ns.reduce((s, j) => add(s, V(m, j)), [0, 0, 0]), 1 / ns.length); dlt = mul(sub(avg, q), .5 * Math.abs(k) * w); }
      else { const off = dot(sub(q, [at.x, at.y, at.z]), [n.x, n.y, n.z]); dlt = mul([n.x, n.y, n.z], -off * .3 * Math.abs(k) * w); }
      m.v[i * 3] += dlt[0]; m.v[i * 3 + 1] += dlt[1]; m.v[i * 3 + 2] += dlt[2];
    }
    live(P); mesh.geometry.computeBoundsTree();
    return true;
  }
  const falloff = (d, R) => d >= R ? 0 : (1 - (d / R) ** 2) ** 2;
  function vertexNormal(m, i) { let n = [0, 0, 0]; for (const f of m.f) if (f.includes(i)) n = add(n, faceNormal(m, f)); return norm(n); }

  // ----- picking in the viewport -----
  function pickAt(P, e) {
    const mesh = meshNode(), a = ed(); if (!mesh || !a.cam) return;
    const r = a.canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    if (!e.shiftKey) state_.sel.clear();
    if (state_.mode === 'vertex') {
      let best = -1, bd = 12; const v = new T.Vector3();
      for (let i = 0; i < P.mesh.v.length / 3; i++) { v.set(...V(P.mesh, i)).applyMatrix4(mesh.matrixWorld).project(a.cam);
        const sx = (v.x + 1) / 2 * r.width, sy = (1 - v.y) / 2 * r.height, d = Math.hypot(sx - x, sy - y); if (v.z < 1 && d < bd) { bd = d; best = i; } }
      if (best >= 0) { if (state_.sel.has(best) && e.shiftKey) state_.sel.delete(best); else state_.sel.add(best); }
    } else {
      const ray = new T.Raycaster(); ray.setFromCamera(new T.Vector2(x / r.width * 2 - 1, -y / r.height * 2 + 1), a.cam);
      const h = ray.intersectObject(mesh, false)[0];
      if (h) { const fi = mesh.geometry.userData.tri?.[h.faceIndex]; if (fi != null && fi >= 0) {
        let picked = fi;
        if (state_.mode === 'edge') {
          // Only the visible polygon's perimeter: no diagonal triangle edges
          // or picking through the mesh to its back side.
          const f = P.mesh.f[fi]; let best = null, bd = 12; const v = new T.Vector3();
          const screen = i => { v.set(...V(P.mesh, i)).applyMatrix4(mesh.matrixWorld).project(a.cam); return [(v.x + 1) / 2 * r.width, (1 - v.y) / 2 * r.height]; };
          if (f) for (let j = 0; j < f.length; j++) { const u = f[j], w = f[(j + 1) % f.length], p = screen(u), q = screen(w), dx = q[0] - p[0], dy = q[1] - p[1];
            const t = Math.max(0, Math.min(1, ((x - p[0]) * dx + (y - p[1]) * dy) / (dx * dx + dy * dy || 1))), d = Math.hypot(x - p[0] - t * dx, y - p[1] - t * dy);
            if (d < bd) { bd = d; best = ek(u, w); } } picked = best;
        }
        if (picked != null) { if (state_.sel.has(picked) && e.shiftKey) state_.sel.delete(picked); else state_.sel.add(picked); }
      } }
    }
    placePivot(P); SceneEd.refreshUI();
  }
  // what editing shows: every edge, the points, what is picked
  let temp = [];
  function overlay(helpers) {
    for (const x of temp) { x.geometry.dispose(); x.material.dispose(); } temp = [];
    const P = find(), mesh = meshNode(); if (!P || !mesh) return;
    const before = helpers.length;
    hookGizmo(); placePivot(P);
    const m = P.mesh, seg = []; for (const e of edges(m).values()) seg.push(...V(m, e.a), ...V(m, e.b));
    const lines = new T.LineSegments(new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(seg, 3)), new T.LineBasicMaterial({ color: 0x9fb4d8, transparent: true, opacity: .65, depthTest: true }));
    lines.applyMatrix4(mesh.matrixWorld); helpers.push(lines);
    if (m.uvSeams?.length) { const E=edges(m), segs=[]; for (const k of m.uvSeams) {const e=E.get(k); if(e) segs.push(...V(m,e.a),...V(m,e.b));} if(segs.length){const seam=new T.LineSegments(new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(segs,3)),new T.LineBasicMaterial({color:0xf15968,depthTest:true}));seam.applyMatrix4(mesh.matrixWorld);seam.renderOrder=3;helpers.push(seam);} }
    if (state_.mode === 'vertex') { const pts = new T.Points(new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(m.v, 3)),
        new T.PointsMaterial({ color: 0x0b0d12, size: 6, sizeAttenuation: false }));
      pts.applyMatrix4(mesh.matrixWorld); helpers.push(pts);
      const on = [...state_.sel].flatMap(i => V(m, i)); if (on.length) { const sp = new T.Points(new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(on, 3)), new T.PointsMaterial({ color: 0xff9a2e, size: 9, sizeAttenuation: false, depthTest: false }));
        sp.applyMatrix4(mesh.matrixWorld); helpers.push(sp); } }
    else if (state_.mode === 'edge' && state_.sel.size) { const E = edges(m), segs = [], dots = [];
      for (const k of state_.sel) { const e = E.get(k); if (!e) continue; const a = V(m, e.a), b = V(m, e.b); segs.push(...a, ...b); dots.push(...mul(add(a, b), .5)); }
      if (segs.length) { const hl = new T.LineSegments(new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(segs, 3)), new T.LineBasicMaterial({ color: 0xff9a2e, depthTest: false, linewidth: 2 }));
        hl.applyMatrix4(mesh.matrixWorld); hl.renderOrder = 5; helpers.push(hl);
        const pts = new T.Points(new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(dots, 3)), new T.PointsMaterial({ color: 0xff9a2e, size: 7, sizeAttenuation: false, depthTest: false }));
        pts.applyMatrix4(mesh.matrixWorld); pts.renderOrder = 6; helpers.push(pts); } }
    else if (state_.sel.size) { const tri = []; for (const fi of state_.sel) { const f = m.f[fi]; if (!f) continue; for (let i = 1; i < f.length - 1; i++) tri.push(...V(m, f[0]), ...V(m, f[i]), ...V(m, f[i + 1])); }
      const hl = new T.Mesh(new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(tri, 3)), new T.MeshBasicMaterial({ color: 0xff9a2e, transparent: true, opacity: .4, side: T.DoubleSide, depthTest: false }));
      hl.applyMatrix4(mesh.matrixWorld); helpers.push(hl); }
    // made for this frame only: let go of at the next
    temp = helpers.slice(before);
  }

  let msg = '';
  const say = t => { msg = t; status(t); };
  let downAt = null, sculpting = false;
  SceneEd.extras.push({
    ownsGizmo: () => !!state_.editing && !!find(),
    overlay(helpers) { if (state_.editing && !state_.sculpt) overlay(helpers); },
    pointer(type, e) {
      const P = find(), gz = ed().gizmo;
      if (state_.pending && type === 'up') { const id = pickProp(e); const A = World.findPart(SceneEd.layer.p.objects, state_.pending.a)?.P, B2 = id && World.findPart(SceneEd.layer.p.objects, id)?.P;
        const op = state_.pending.op; state_.pending = null; if (A && B2 && A !== B2 && shaped(A) && shaped(B2)) booleanWith(A, B2, op); else say(B2 && !shaped(B2) ? 'Only shapes can be joined or cut: pick a shape' : 'Pick another prop to do it with'); return true; }
      if (state_.pending) return type === 'down';
      if (!P) return false;
      if (state_.sculpt) {
        if (e.button !== 0 || e.altKey) return false;
        if (type === 'down') { sculpting = true; ed().canvas.setPointerCapture(e.pointerId); sculptAt(P, e, true); return true; }
        if (type === 'move' && sculpting) return sculptAt(P, e, false);
        if (type === 'up' && sculpting) { sculpting = false; changed(P); return true; }
        return false;
      }
      if (gz.axis != null || gz.dragging) return false;
      if (type === 'down' && e.button === 0) { downAt = [e.clientX, e.clientY]; return false; }
      if (type === 'up' && downAt && Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) < 4) { downAt = null; pickAt(P, e); return true; }
      return false;
    },
    key(e) {
      const P = find(), k = e.key.toLowerCase(), mod = e.metaKey || e.ctrlKey;
      if (e.key === 'Tab') { if (P) stopEdit(); else { const S2 = P_(); if (S2 && !['group', 'light', 'model', 'label'].includes(S2.type)) startEdit(S2); else return false; } return true; }
      if (!P) return false;
      if (state_.sculpt) { if (k === 'escape') { state_.sculpt = null; SceneEd.refreshUI(); return true; } if (k === '[') brush.radius = Math.max(.01, brush.radius / 1.2); else if (k === ']') brush.radius *= 1.2; else return false; SceneEd.refreshUI(); return true; }
      if (k === '1' || k === '2' || k === '3') pickMode(P, {1: 'vertex', 2: 'edge', 3: 'face'}[k]);
      else if (k === 'e' && !mod) extrude(P); else if (k === 'i' && !mod) inset(P); else if (k === 'b' && mod) inset(P, .25, .03);
      else if (k === 'r' && mod) loopCut(P, e.shiftKey); else if (k === 'x' || k === 'delete') { if (state_.mode === 'edge') say('Switch to Points or Faces to delete geometry'); else remove(P); }
      else if (k === 'a' && !mod) { const ids = state_.mode === 'edge' ? [...edges(P.mesh).keys()] : [...Array(state_.mode === 'face' ? P.mesh.f.length : P.mesh.v.length / 3).keys()]; if (state_.sel.size === ids.length) state_.sel.clear(); else state_.sel = new Set(ids); }
      else if (k === 'm' && !mod) { if (state_.mode === 'edge') say('Switch to Points or Faces to merge coincident points'); else if (topologyLocked(P)) say(lockMessage(P)); else { merge(P.mesh); state_.sel.clear(); changed(P); } }
      else if (k === 'escape') { if (state_.sel.size) state_.sel.clear(); else stopEdit(); }
      else if (k === 'g') ed().gizmo.setMode('translate'); else if (k === 'r') ed().gizmo.setMode('rotate'); else if (k === 's') ed().gizmo.setMode('scale');
      else return false;
      placePivot(P); SceneEd.refreshUI(); return true;
    },
    inspector(P) {
      if (!shaped(P)) return '';
      const editing = state_.editing === P.id, b = (act, label, title = '') => `<button class="tb small" data-mesh="${act}" title="${title}">${label}</button>`;
      let h = `<div class="hd">Modelling</div>`;
      if (!editing) {
        h += `<div class="acts">${b('edit', P.type === 'mesh' ? 'Edit mesh' : 'Make editable', 'Tab')}${b('sculpt', 'Sculpt')}</div>`;
        if (topologyLocked(P)) return h + `<p class="note">${esc(lockMessage(P))} ${P.armature?'Rest point moves still work; finish editing to pose.':'Point/edge moves and shared edge splits still work.'}</p>`;
        if (P.type === 'mesh') h += `<label class="f"><span>Subdivide</span><input type="number" min="0" max="4" step="1" data-k="subdiv" value="${+P.subdiv || 0}"></label>
          <label class="f"><span>Smooth</span><select data-k="smooth"><option value="">Flat</option><option value="1"${P.smooth ? ' selected' : ''}>Smooth</option></select></label>
          <div class="acts">${+P.subdiv ? b('apply', 'Apply subdivision') : ''}</div>
          <label class="f"><span>Mirror</span><select data-k="mirror"><option value="">Off</option>${['x', 'y', 'z'].map(a => `<option value="${a}"${P.mirror === a ? ' selected' : ''}>Across ${a.toUpperCase()}</option>`).join('')}</select></label>
          <label class="f"><span>Copies</span><input type="number" min="1" max="64" step="1" data-k="arrayN" value="${Math.round(+P.arrayN || 1)}"></label>
          ${Math.round(+P.arrayN || 1) > 1 ? `<div class="vec"><div class="vh"><span>Copy step m</span></div><div class="v3">${[0, 1, 2].map(i => `<input type="number" step=".05" data-k="arrayStep" data-i="${i}" value="${+(P.arrayStep || [0, 0, 0])[i] || 0}" title="${'XYZ'[i]}; all three at 0 steps by its own width">`).join('')}</div></div>` : ''}
          <label class="f"><span>Bevel m</span><input type="number" min="0" step=".005" data-k="bevel" value="${+P.bevel || 0}" title="Rounds every sharp edge (30° or more) back this far into the faces either side"></label>
          ${+P.bevel > 0 ? `<label class="f"><span>Segments</span><input type="number" min="1" max="8" step="1" data-k="bevelSeg" value="${Math.round(+P.bevelSeg || 1)}" title="1 is a flat chamfer; more rounds it over"></label>` : ''}
          <label class="f"><span>Deform</span><select data-k="deform"><option value="">Off</option>${[['bend', 'Bend'], ['twist', 'Twist'], ['taper', 'Taper'], ['stretch', 'Stretch'], ['coil', 'Coil (a spring)'], ['wave', 'Wave']].map(([v, l]) => `<option value="${v}"${P.deform === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
          ${DEFORMS.includes(P.deform) ? `<label class="f"><span>${P.deform === 'bend' || P.deform === 'twist' || P.deform === 'coil' ? 'Degrees' : P.deform === 'wave' ? 'Height %' : 'Amount %'}</span><input type="number" step="${P.deform === 'bend' || P.deform === 'twist' ? 5 : 5}" data-k="deformAmt" value="${+P.deformAmt || 0}"></label>
          <label class="f"><span>Along</span><select data-k="deformAxis">${['x', 'y', 'z'].map(a => `<option value="${a}"${(P.deformAxis || 'y') === a ? ' selected' : ''}>${a.toUpperCase()}</option>`).join('')}</select></label>` : ''}
          <label class="f"><span>Thickness m</span><input type="number" step=".005" data-k="thick" value="${+P.thick || 0}" title="Gives the surface walls this thick: inward from a closed shape (it becomes hollow), or a slab from a sheet; below 0 outward"></label>
          <div class="acts">${hasMods(P) ? b('applymods', 'Apply the modifiers') : ''}</div>`;
        h += `<label class="f"><span>Keep %</span><input type="number" min="1" max="100" step="5" data-k="keepPct" value="${Math.round(+P.keepPct || 50)}"></label>
          <div class="acts">${b('simplify', 'Simplify', 'Fewer triangles, the same shape: keeps this share of them')}</div>`;
        h += `<div class="acts">${b('ADDITION', 'Join with…', 'Then pick the other prop')}${b('SUBTRACTION', 'Cut with…', 'Then pick the prop to cut away')}${b('INTERSECTION', 'Keep overlap with…')}</div>`;
        if (state_.pending) h += `<p class="note">Now pick the other prop in the view.</p>`;
        return h;
      }
      if (state_.sculpt) return h + `<div class="seg brush">${BRUSHES.map(([k, l]) => `<button data-brush="${k}" class="${brush.kind === k ? 'on' : ''}">${l}</button>`).join('')}</div>
        <label class="f"><span>Radius m</span><input type="number" step=".01" data-brushk="radius" value="${brush.radius.toFixed(3)}"></label>
        <label class="f"><span>Strength</span><input type="number" step=".05" data-brushk="strength" value="${brush.strength}"></label>
        <p class="note">Drag on it to sculpt; Ctrl (⌘) does the opposite; [ and ] size the brush; Alt-drag to orbit.</p><div class="acts">${b('subdivide', 'Add detail', 'Subdivide it once, for finer sculpting')}${b('done', 'Done')}</div>`;
      const n = state_.sel.size, kind = { vertex: 'point', edge: 'edge', face: 'face' }[state_.mode], isEdge = state_.mode === 'edge';
      return h + `<div class="seg pickmode">${[['vertex', 'Points 1'], ['edge', 'Edges 2'], ['face', 'Faces 3']].map(([m, l]) => `<button data-mesh="${m}" class="${state_.mode === m ? 'on' : ''}" aria-pressed="${state_.mode === m}">${l}</button>`).join('')}</div>
        <p class="note">${n ? `${n} ${kind}${n > 1 ? 's' : ''} picked` : 'Click to pick; Shift adds or removes; A picks all'} · ${P.mesh.v.length / 3} points, ${edges(P.mesh).size} edges, ${P.mesh.f.length} faces</p>
        ${isEdge ? `<p class="note">Click near a visible edge. Move, turn or scale its points with the gizmo. ${hasMods(P) ? 'Live modifiers are hidden in Edge mode to show your base mesh accurately.' : ''}</p><div class="acts">${b('ring-edge', 'Edge ring', 'Select opposite edges through connected quads')}${b('boundary-edge', 'Boundary', 'Select the connected open boundary')}${canSplit(P) ? b('split-edge', 'Split edges', 'Insert one midpoint on each picked edge') : ''}${b('done', 'Done', 'Tab')}</div>${canSplit(P) ? '' : `<p class="note">${esc(P.armature?lockMessage(P):'Shape keys lock topology; you can move edges but not split them.')}</p>`}` :
        `<div class="acts">${b('extrude', 'Extrude', 'E')}${b('inset', 'Inset', 'I')}${b('bevel', 'Bevel', 'Ctrl B')}${b('loop', 'Loop cut', 'Ctrl R; Shift the other way')}${b('del', 'Delete', 'X')}${b('merge', 'Merge', 'M: points at the same place')}${b('done', 'Done', 'Tab')}</div>`}`;
    },
    click(btn) {
      const a = btn.dataset.mesh, P = P_();
      if (btn.dataset.brush) { brush.kind = btn.dataset.brush; SceneEd.refreshUI(); return true; }
      if (!a || !P) return false;
      const E = find();
      if (a === 'edit') startEdit(P);
      else if (a === 'sculpt') { startEdit(P); state_.sculpt = true; ed().gizmo.detach(); SceneEd.refreshUI(); }
      else if (a === 'apply') applySubdiv(P);
      else if (a === 'applymods') applyMods(P);
      else if (a === 'simplify') { if (topologyLocked(P)) say(lockMessage(P)); else simplify(P, (+P.keepPct || 50) / 100); }
      else if (a === 'subdivide' && E) { if (topologyLocked(E)) say(lockMessage(E)); else { E.subdiv = 1; applySubdiv(E); } }
      else if (['ADDITION', 'SUBTRACTION', 'INTERSECTION'].includes(a)) { state_.pending = { a: P.id, op: a }; say('Now pick the other prop'); SceneEd.refreshUI(); }
      else if (!E) return false;
      else if (['vertex', 'edge', 'face'].includes(a)) pickMode(E, a);
      else if (['split-edge', 'ring-edge', 'boundary-edge'].includes(a) && state_.mode === 'edge') edgeAction(E, a);
      else if (a === 'extrude') extrude(E); else if (a === 'inset') inset(E); else if (a === 'bevel') inset(E, .25, .03);
      else if (a === 'loop') loopCut(E); else if (a === 'del') remove(E); else if (a === 'merge') { if (topologyLocked(E)) say(lockMessage(E)); else { merge(E.mesh); state_.sel.clear(); changed(E); } }
      else if (a === 'done') stopEdit();
      placePivot(E || P); SceneEd.refreshUI(); return true;
    },
  });
  // the brush's numbers, typed in the inspector
  document.addEventListener('change', e => { const k = e.target.dataset?.brushk; if (k) brush[k] = Math.max(.001, +e.target.value || brush[k]); });
  function pickProp(e) {
    const a = ed(); if (!a.cam) return null;
    const r = a.canvas.getBoundingClientRect(), ray = new T.Raycaster(); ray.setFromCamera(new T.Vector2((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1), a.cam);
    for (const h of ray.intersectObject(a.B.props, true)) { let n = h.object; while (n && !n.userData.partId) n = n.parent; if (n) return n.userData.partId; }
    return null;
  }
  // Bounded agent entry point. Read returns stable IDs and a revision token;
  // edits require a fresh token and explicit IDs, never approximate picking.
  function topologyRevision(m) { let h = 2166136261; const text = JSON.stringify([m.v, m.f]);
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619); return (h >>> 0).toString(16); }
  function topologyPart(part) {
    if (!SceneEd.layer) throw new Error('Open Model mode or Edit scene first');
    if (part == null) { const P = P_(); if (!P) throw new Error('Pick a shape first'); return P; }
    const all = []; const collect = xs => { for (const p of xs || []) { all.push(p); collect(p.children); } }; collect(SceneEd.layer.p.objects);
    const exact = all.find(p => String(p.id) === String(part)); if (exact) return exact;
    const named = all.filter(p => p.name === part); if (named.length !== 1) throw new Error('Give a unique part name or exact part ID'); return named[0];
  }
  function topology(a = {}) {
    const P = topologyPart(a.part), action = a.action || 'inspect';
    if (!shaped(P)) throw new Error('This object is not an editable modelling shape');
    if (!['inspect', 'make_editable', 'select', 'ring', 'boundary', 'split', 'move'].includes(action)) throw new Error('Unknown topology action');
    if (action !== 'inspect' && P.shapeEdit) throw new Error('Finish editing the shape key first');
    if (action !== 'inspect' && state_.editing && state_.editing !== P.id) throw new Error('Finish editing the currently active mesh first');
    if (action === 'make_editable' && P.type !== 'mesh') { makeEditable(P); changed(P); }
    if (action !== 'inspect' && action !== 'make_editable' && P.type !== 'mesh') throw new Error('Use make_editable first');
    const m = P.type === 'mesh' ? P.mesh : editable(P), revision = topologyRevision(m);
    if (action !== 'inspect' && action !== 'make_editable') {
      if (a.revision !== revision) throw new Error('Mesh changed; inspect it again and use the returned revision');
      if (!Array.isArray(a.edges) || a.edges.length > 2000) throw new Error('Give up to 2000 exact edge IDs from inspect');
      const ids = edgeIds(m, a.edges);
      if (action === 'split') splitPicked(P, ids);
      else if (action === 'move') { const result = moveEdges(m, ids, a.by); P.mesh = result.mesh; changed(P); }
      else { const selection = action === 'ring' ? edgeRing(m, ids) : action === 'boundary' ? edgeBoundary(m, ids) : ids;
        if (state_.sculpt) throw new Error('Finish sculpting before selecting edges');
        if (state_.editing !== P.id) { SceneEd.select(P.id); startEdit(P, 'edge'); }
        selectEdges(P, selection); }
    }
    const out = P.type === 'mesh' ? P.mesh : m, E = [...edges(out)], offset = Math.max(0, Math.min(E.length, Math.floor(+a.offset || 0))), limit = Math.max(1, Math.min(500, Math.floor(+a.limit || 100)));
    const selected = state_.editing === P.id && state_.mode === 'edge' ? [...state_.sel] : [];
    return { ok: true, part: P.id, name: P.name, editable: P.type === 'mesh', revision: topologyRevision(out), vertices: out.v.length / 3, faces: out.f.length, edge_count: E.length,
      boundary_edges: E.filter(([, e]) => e.faces.length === 1).length, non_manifold_edges: E.filter(([, e]) => e.faces.length > 2).length, uv: uvOk(out), split_allowed: canSplit(P),
      selected_count: selected.length, selected: selected.slice(0, 500), offset, next_offset: offset + limit < E.length ? offset + limit : null,
      edges: E.slice(offset, offset + limit).map(([id, e]) => ({ id, points: [e.a, e.b].sort((a, b) => a - b), positions: [e.a, e.b].sort((a, b) => a - b).map(i => V(out, i)), faces: e.faces.slice(0, 20) })) };
  }
  if (typeof LIVE !== 'undefined') LIVE.ops.mesh_topology = topology;
  // agents: the shape picked in the 3D view (or PART, by id or name) simplified to KEEP of its triangles
  if (typeof LIVE !== 'undefined') LIVE.ops.simplify_model = a => {
    const list = SceneEd.layer?.p.objects || [], byName = (xs, n) => { for (const x of xs || []) { if (x.name === n || String(x.id) === String(n)) return x; const c = byName(x.children, n); if (c) return c; } return null; };
    const P = a?.part != null ? byName(list, a.part) : P_();
    if (!P) throw new Error(a?.part != null ? `No shape ${JSON.stringify(a.part)} in the 3D view` : 'Pick a shape in the 3D view first (or give part)');
    if (!shaped(P)) throw new Error(`${P.name || P.type} is not a shape that can be simplified (a camera, light, person or model from a file stays what it is)`);
    let keep = +a.keep; if (!(keep > 0)) throw new Error('give keep: the share of triangles to keep, 0 to 1 (or a percent)'); if (keep > 1) keep /= 100;
    const r = simplify(P, keep); return { ok: true, message: `simplified ${P.name || P.type}: ${r.before} triangles to ${r.after}`, before: r.before, after: r.after };
  };
  // agents: a shape's live modifiers (they change what is shown, not the points, until applied)
  if (typeof LIVE !== 'undefined') LIVE.ops.mesh_modifiers = a => {
    const list = SceneEd.layer?.p.objects || [], byName = (xs, n) => { for (const x of xs || []) { if (x.name === n || String(x.id) === String(n)) return x; const c = byName(x.children, n); if (c) return c; } return null; };
    const P = a?.part != null ? byName(list, a.part) : P_();
    if (!P) throw new Error(a?.part != null ? `No shape ${JSON.stringify(a.part)} in the 3D view` : 'Pick a shape in the 3D view first (or give part)');
    if (!shaped(P)) throw new Error(`${P.name || P.type} is not a shape (a camera, light, person or model from a file stays what it is)`);
    if (topologyLocked(P) && (a.apply || Object.keys(a).some(k=>!['part','smooth','apply'].includes(k)))) throw Error(lockMessage(P));
    makeEditable(P);
    if (a.mirror !== undefined) { if (a.mirror && !['x', 'y', 'z'].includes(a.mirror)) throw new Error('mirror: "x", "y", "z" or null'); if (a.mirror) P.mirror = a.mirror; else delete P.mirror; }
    if (a.copies != null) P.arrayN = Math.max(1, Math.min(64, Math.round(+a.copies) || 1));
    if (a.copy_step != null) { if (!(Array.isArray(a.copy_step) && a.copy_step.length === 3 && a.copy_step.every(Number.isFinite))) throw new Error('copy_step: [x, y, z] in metres'); P.arrayStep = a.copy_step; }
    if (a.bevel != null) { const b = +a.bevel; if (!(b >= 0)) throw new Error('bevel: metres, 0 for none'); if (b) P.bevel = b; else delete P.bevel; }
    if (a.bevel_segments != null) P.bevelSeg = Math.max(1, Math.min(8, Math.round(+a.bevel_segments) || 1));
    if (a.thickness != null) { const t = +a.thickness; if (!Number.isFinite(t)) throw new Error('thickness: metres (below 0 grows outward)'); if (t) P.thick = t; else delete P.thick; }
    if (a.deform !== undefined) { if (a.deform && !DEFORMS.includes(a.deform)) throw new Error(`deform: ${DEFORMS.join(', ')} or null`); if (a.deform) P.deform = a.deform; else { delete P.deform; delete P.deformAmt; } }
    if (a.deform_amount != null) { const d = +a.deform_amount; if (!Number.isFinite(d)) throw new Error('deform_amount: degrees for bend, twist and coil (360 a turn), a percent for taper, stretch and wave'); P.deformAmt = d; }
    if (a.deform_axis != null) { if (!['x', 'y', 'z'].includes(a.deform_axis)) throw new Error('deform_axis: "x", "y" or "z"'); P.deformAxis = a.deform_axis; }
    if (a.subdivide != null) P.subdiv = Math.max(0, Math.min(4, Math.round(+a.subdivide) || 0));
    if (a.smooth != null) P.smooth = !!a.smooth || undefined;
    if (a.apply) { if (hasMods(P)) applyMods(P); if (+P.subdiv) applySubdiv(P); } else changed(P);
    const m = hasMods(P) ? modified(P) : P.mesh;
    return { ok: true, message: `${P.name || 'Shape'}: ${m.f.length} faces${a.apply ? ' (applied)' : ''}`, faces: m.f.length, modifiers: { mirror: P.mirror || null, copies: Math.round(+P.arrayN || 1), bevel: +P.bevel || 0, bevel_segments: Math.round(+P.bevelSeg || 1), thickness: +P.thick || 0, deform: P.deform || null, deform_amount: +P.deformAmt || 0, deform_axis: P.deformAxis || 'y', subdivide: +P.subdiv || 0, smooth: !!P.smooth } };
  };
  return { bevel, solidify, deformMesh, decimate, simplify, cube, sphere, cylinder, triangles, editable, subdivide, geometry, modified, applyMods, makeEditable, startEdit, stopEdit, booleanWith, get state() { return state_; }, brush, extrude, inset, loopCut, unwrap, uvOk, shaped, changed, edges, edgeRing, edgeBoundary, edgePoints, splitEdges, moveEdges, selectEdges, splitPicked, topologyPart, uvLocked, hasMods, selectVertices };
})();
