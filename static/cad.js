// ---------- precise parts: exact solids in millimetres, a drop test with real physics, and files to 3D print ----------
// A part is a list of steps, each adding or cutting a block ({add: [x0, y0, z0, x1, y1, z1]} or {cut: …}, in
// millimetres, Z up as on a printer's bed). Every corner of every block is kept exactly: the solid is worked out on
// the grid of all the numbers the steps use, so a 0.3 mm gap is 0.3 mm in the file, and its surface is closed with
// every edge shared by two faces, which is what a slicer needs.
//
// The sliding box is made this way from a few sizes (outside, walls, lid, the gap round the lid) and comes out as two
// parts: the box, with a groove along both sides and the back for the lid to run in, and the lid, with a finger pull
// and, if wanted, a lock: a short step on the front wall that the lid's notch sits behind, square, so a knock cannot
// push the lid over it; you lift the lid's front with the finger pull, which bows it up over the step, and slide it.
//
// The drop test drops the parts, put together, onto a hard floor with Riptide's rigid-body solver (dynamics.js):
// flat, on its end, on an edge and on a corner, from the height asked. It reports how fast it lands, whether the lid
// slides or comes out, and an estimate of the load on the lips that hold the lid against what the material can take.
// The motion is simulated; the strength is an estimate from the impact, not a finite-element analysis.
//
// The print check reads the triangles that would go in the file: closed or not, which way the faces point, the
// volume and weight, whether it fits the bed and how far anything hangs over air.
const Cad = (() => {
  const r6 = v => Math.round(v * 1e6) / 1e6;
  // materials to print in: density g/cm³, strengths in MPa (along the layers, and across them, which is weaker), stiffness MPa
  const MATERIALS = {
    pla: { name: 'PLA', density: 1.24, strength: 50, across: 20, modulus: 3500 },
    petg: { name: 'PETG', density: 1.27, strength: 45, across: 25, modulus: 2100 },
    abs: { name: 'ABS', density: 1.04, strength: 35, across: 18, modulus: 2200 },
    tpu: { name: 'TPU', density: 1.21, strength: 25, across: 15, modulus: 30 },
  };
  const NOZZLE = .4;

  // ----- a solid from blocks: the cells of the grid of every number used, each in or out -----
  function grid(ops) {
    const xs = new Set(), ys = new Set(), zs = new Set();
    for (const o of ops) { const b = o.add || o.cut; xs.add(r6(b[0])).add(r6(b[3])); ys.add(r6(b[1])).add(r6(b[4])); zs.add(r6(b[2])).add(r6(b[5])); }
    const sort = s => [...s].sort((a, b) => a - b), X = sort(xs), Y = sort(ys), Z = sort(zs);
    const nx = X.length - 1, ny = Y.length - 1, nz = Z.length - 1, fill = new Uint8Array(Math.max(0, nx * ny * nz));
    const span = (A, a, b) => { let i = 0; while (i < A.length && A[i] < a - 1e-9) i++; let j = i; while (j < A.length && A[j] < b - 1e-9) j++; return [i, j]; };
    for (const o of ops) {
      const b = o.add || o.cut, v = o.add ? 1 : 0;
      const [i0, i1] = span(X, Math.min(b[0], b[3]), Math.max(b[0], b[3])), [j0, j1] = span(Y, Math.min(b[1], b[4]), Math.max(b[1], b[4])), [k0, k1] = span(Z, Math.min(b[2], b[5]), Math.max(b[2], b[5]));
      for (let k = k0; k < k1 && k < nz; k++) for (let j = j0; j < j1 && j < ny; j++) for (let i = i0; i < i1 && i < nx; i++) fill[(k * ny + j) * nx + i] = v;
    }
    const at = (i, j, k) => i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz ? 0 : fill[(k * ny + j) * nx + i];
    return { X, Y, Z, nx, ny, nz, fill, at };
  }
  // its surface: a quad wherever a cell that is in meets one that is out, facing out; the corners are shared, so it is closed
  function surface(G) {
    const { X, Y, Z, nx, ny, nz, at } = G, v = [], f = [], ids = new Map();
    const P = (i, j, k) => { const key = (k * (ny + 1) + j) * (nx + 1) + i; let n = ids.get(key); if (n == null) { n = v.length / 3; v.push(X[i], Y[j], Z[k]); ids.set(key, n); } return n; };
    for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i <= nx; i++) {
      const a = at(i - 1, j, k), b = at(i, j, k); if (a === b) continue;
      const q = [P(i, j, k), P(i, j + 1, k), P(i, j + 1, k + 1), P(i, j, k + 1)]; f.push(a ? q : q.reverse());
    }
    for (let k = 0; k < nz; k++) for (let j = 0; j <= ny; j++) for (let i = 0; i < nx; i++) {
      const a = at(i, j - 1, k), b = at(i, j, k); if (a === b) continue;
      const q = [P(i, j, k), P(i, j, k + 1), P(i + 1, j, k + 1), P(i + 1, j, k)]; f.push(a ? q : q.reverse());
    }
    for (let k = 0; k <= nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const a = at(i, j, k - 1), b = at(i, j, k); if (a === b) continue;
      const q = [P(i, j, k), P(i + 1, j, k), P(i + 1, j + 1, k), P(i, j + 1, k)]; f.push(a ? q : q.reverse());
    }
    return { v, f };
  }
  // the cells that are in, as few blocks as a greedy merge finds (for the physics, and for measuring gaps)
  function blocks(G) {
    const { X, Y, Z, nx, ny, nz, fill } = G, used = new Uint8Array(fill.length), out = [];
    const id = (i, j, k) => (k * ny + j) * nx + i, free = (i, j, k) => fill[id(i, j, k)] && !used[id(i, j, k)];
    for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      if (!free(i, j, k)) continue;
      let i1 = i + 1; while (i1 < nx && free(i1, j, k)) i1++;
      let j1 = j + 1; grow: while (j1 < ny) { for (let a = i; a < i1; a++) if (!free(a, j1, k)) break grow; j1++; }
      let k1 = k + 1; growZ: while (k1 < nz) { for (let b = j; b < j1; b++) for (let a = i; a < i1; a++) if (!free(a, b, k1)) break growZ; k1++; }
      for (let c = k; c < k1; c++) for (let b = j; b < j1; b++) for (let a = i; a < i1; a++) used[id(a, b, c)] = 1;
      out.push([X[i], Y[j], Z[k], X[i1], Y[j1], Z[k1]]);
    }
    return out;
  }
  function solid(ops) { const G = grid(ops), s = surface(G); return { ...s, blocks: blocks(G) }; }
  // quads to triangles, [[x, y, z] × 3]; moved by OFF
  function triangles(m, off = [0, 0, 0]) {
    const p = i => [m.v[i * 3] + off[0], m.v[i * 3 + 1] + off[1], m.v[i * 3 + 2] + off[2]], out = [];
    for (const q of m.f) for (let i = 1; i + 1 < q.length; i++) out.push([p(q[0]), p(q[i]), p(q[i + 1])]);
    return out;
  }

  // ----- the sliding box -----
  const BOX = {
    width: [60, 'Width', 10, 400], length: [80, 'Length', 10, 400], height: [40, 'Height', 8, 400],
    wall: [2.4, 'Wall', .8, 10], floor: [2, 'Floor', .6, 10], lid: [2, 'Lid', 1.2, 8],
    groove: [1.2, 'Groove depth', .4, 5], lip: [1.2, 'Lip over the lid', .6, 5], gap: [.3, 'Gap round the lid', 0, 1.5],
    catch: [1, 'Lock shut', 0, 1], lift: [.6, 'Lift to open', .2, 1.5], pull: [1, 'Finger pull', 0, 1],
  };
  const boxDefaults = () => Object.fromEntries(Object.entries(BOX).map(([k, [v]]) => [k, v]));
  // the sizes as given, held to what can be made (a groove no deeper than the wall leaves room for, and so on)
  function fixBox(p0 = {}) {
    const p = { ...boxDefaults(), ...p0 }, notes = [];
    for (const [k, [, label, lo, hi]] of Object.entries(BOX)) { let v = +p[k]; if (!isFinite(v)) v = BOX[k][0]; const c = Math.min(hi, Math.max(lo, v)); if (c !== v) notes.push(`${label} held to ${c} mm`); p[k] = c; }
    p.catch = p.catch ? 1 : 0; p.pull = p.pull ? 1 : 0;
    const keep = 2 * NOZZLE;   // what must be left of the wall behind the groove: two lines of a 0.4 mm nozzle
    if (p.wall - p.groove < keep) { p.groove = r6(Math.max(.4, p.wall - keep)); notes.push(`Groove held to ${p.groove} mm, so ${keep} mm of wall is left behind it`); }
    // the lock's step stands up past the lid's play in its groove (twice the gap) by LIFT: how far the lid is bowed up to open
    p.ridge = r6(2 * p.gap + p.lift);
    if (p.catch && p.ridge > p.lid - .8) { p.lift = r6(Math.max(.2, p.lid - .8 - 2 * p.gap)); p.ridge = r6(2 * p.gap + p.lift); notes.push(`Lift to open held to ${p.lift} mm, so the lid stays at least 0.8 mm thick over the lock`); }
    const above = p.lip + p.lid + 2 * p.gap;
    if (p.height - p.floor < above + 2) { p.height = r6(p.floor + above + 2); notes.push(`Height raised to ${p.height} mm to fit the lid and its groove`); }
    p.notes = notes;
    return p;
  }
  // its parts: where each block goes, the box with its open end at the front (y = 0), the lid slid home
  function slidingBox(p0) {
    const p = fixBox(p0), { width: W, length: L, height: H, wall: t, floor: fl, lid: lt, groove: gd, lip, gap: c } = p;
    const z0 = H - lip - lt - 2 * c, z1 = H - lip;                         // the groove, bottom and top
    const lw = W - 2 * t + 2 * gd - 2 * c, ll = L - t + gd - c;            // the lid: as wide as both grooves, as long as to the back one, less the gap
    const lx = t - gd + c, lz = z0 + c;                                    // where it sits, slid home
    const rw = Math.min(1.6, t * .6), ry = t / 2 - rw / 2;                 // the lock: a short step on top of the front wall, in the middle
    const rl = Math.max(6, (W - 2 * t) * LOCK), rx = W / 2 - rl / 2;
    const body = [
      { add: [0, 0, 0, W, L, H] },
      { cut: [t, t, fl, W - t, L - t, H + 1] },                            // the inside, open at the top
      { cut: [t - gd, -1, z0, W - t + gd, L - t + gd, z1] },               // the groove, both sides and the back, through the front
      { cut: [t - gd, -1, z0, W - t + gd, t + .001, H + 1] },              // the front wall, down to the groove, so the lid slides in over it
    ];
    if (p.catch) body.push({ add: [rx, ry, z0, rx + rl, ry + rw, z0 + p.ridge] });
    const lid = [{ add: [0, 0, 0, lw, ll, lt] }];
    if (p.catch) lid.push({ cut: [rx - lx - c, ry - c, -1, rx - lx + rl + c, ry + rw + c, p.ridge] });   // its notch, round the step with the gap all round
    if (p.pull && ll > 16 && lw > 26 && lt >= 1.6) { const d = Math.min(.8, lt - .8); lid.push({ cut: [lw / 2 - 10, t + 1, lt - d, lw / 2 + 10, t + 7, lt + 1] }); }
    return {
      params: p,
      parts: [
        { key: 'body', name: 'Sliding box', ops: body, fit: [0, 0, 0] },
        { key: 'lid', name: 'Sliding lid', ops: lid, fit: [lx, 0, lz] },
      ],
      groove: { z0, z1, depth: gd, lid: [lw, ll, lt] },
    };
  }

  // ----- the fit: the gap between parts where they are put together -----
  // the shortest way between two blocks: 0 when they touch, minus how far they overlap when they are inside each other
  function gapOf(a, b) {
    const d = [0, 1, 2].map(i => Math.max(a[i] - b[i + 3], b[i] - a[i + 3]));
    if (d.every(x => x < 0)) return Math.max(...d);
    return Math.hypot(...d.map(x => Math.max(0, x)));
  }
  const moved = (b, o) => [b[0] + o[0], b[1] + o[1], b[2] + o[2], b[3] + o[0], b[4] + o[1], b[5] + o[2]];
  function fit(made) {
    const [A, B] = made.parts.map(P => ({ ...P, blocks: solid(P.ops).blocks.map(b => moved(b, P.fit)) })), c = made.params.gap;
    const least = (o = [0, 0, 0]) => { let g = Infinity; for (const a of A.blocks) for (const b of B.blocks) g = Math.min(g, gapOf(a, moved(b, o))); return g; };
    const gap = least();
    // slid out along the groove, lifted as far as its play lets it: anything still in the way (the lock's step) is what it is bowed over
    let worst = 0;
    const ll = made.groove.lid[1];
    for (let s = .25; s <= ll + .25; s += .25) { const g = Math.max(least([0, -s, c]), least([0, -s, 0])); if (g < -1e-6) worst = Math.min(worst, g); }
    return { gap: r6(gap), play: r6(2 * c), slides: worst > -1e-6, lift: r6(-worst) };
  }
  // how hard the lid is to lift over the lock: held down at both sides by the lips, pushed up in the middle at the finger
  // pull, it bows like a beam across its width (48EI/L³ for a load in the middle); the step's ends are off the middle,
  // where it bows less, so the middle is lifted that much further. Newtons, and how hard a knock the step takes
  const LOCK = .5;
  function lockOf(made, mat) {
    const p = made.params; if (!p.catch) return null;
    const span = made.groove.lid[0], t = Math.max(.4, p.lid - p.ridge), b = 20, I = b * t ** 3 / 12;   // a finger's width of lid
    const x = (1 - LOCK) / 2, shape = 3 * x - 4 * x ** 3, centre = p.lift / shape;
    const rl = Math.max(6, (p.width - 2 * p.wall) * LOCK), rw = Math.min(1.6, p.wall * .6);
    return { force: 48 * mat.modulus * I * centre / span ** 3, area: rl * rw, length: rl };
  }

  // ----- the print check -----
  function check(tris, opt = {}) {
    const bed = opt.bed || [256, 256, 256], mat = MATERIALS[opt.material] || MATERIALS.pla;
    const key = p => p.map(v => Math.round(v * 1e3)).join(','), ids = new Map(), P = [];
    const id = p => { const k = key(p); let n = ids.get(k); if (n == null) { n = P.length; P.push(p); ids.set(k, n); } return n; };
    // slivers finer than a micron count for nothing; what is left keeps its place in both lists
    const T = []; tris = tris.filter(t => { const [a, b, c] = t.map(id); return a !== b && b !== c && a !== c && T.push([a, b, c]); });
    const E = new Map();
    for (const [a, b, c] of T) for (const [u, w] of [[a, b], [b, c], [c, a]]) { const k = u < w ? u + ' ' + w : w + ' ' + u, e = E.get(k) || { n: 0, d: 0 }; e.n++; e.d += u < w ? 1 : -1; E.set(k, e); }
    let open = 0, many = 0, flipped = 0;
    for (const e of E.values()) { if (e.n === 1) open++; else if (e.n > 2) many++; else if (e.d !== 0) flipped++; }
    let vol = 0; const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const t of tris) { const [a, b, c] = t; vol += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
      for (const p of t) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], p[i]); hi[i] = Math.max(hi[i], p[i]); } }
    const size = hi.map((h, i) => r6(h - lo[i]));
    // faces that point down with air under them: grouped where they touch, each group's narrow side is how far it hangs
    const down = [];
    tris.forEach((t, i) => { const [a, b, c] = t, u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n) || 1;
      if (n[2] / l < -.7 && Math.min(a[2], b[2], c[2]) > lo[2] + .05) down.push(i); });
    const parent = new Map(down.map(i => [i, i])), root = i => { while (parent.get(i) !== i) { parent.set(i, parent.get(parent.get(i))); i = parent.get(i); } return i; };
    const byPoint = new Map(); for (const i of down) for (const v of T[i] || []) { const o = byPoint.get(v); if (o != null) parent.set(root(i), root(o)); else byPoint.set(v, i); }
    // each group hangs as far from its edges as twice its area over its edge's length (a strip's width, half a square's side)
    const area = new Map(), edge = new Map();
    for (const i of down) { const r = root(i), [a, b, c] = tris[i], u = [b[0] - a[0], b[1] - a[1]], w = [c[0] - a[0], c[1] - a[1]];
      area.set(r, (area.get(r) || 0) + Math.abs(u[0] * w[1] - u[1] * w[0]) / 2);
      const t = T[i]; for (const [x, y] of [[t[0], t[1]], [t[1], t[2]], [t[2], t[0]]]) { const k = x < y ? x + ' ' + y : y + ' ' + x, m = edge.get(r) || new Map(); m.set(k, (m.get(k) || 0) + 1); edge.set(r, m); } }
    let overhang = 0;
    for (const [r, m] of edge) { let per = 0; for (const [k, n] of m) if (n === 1) { const [x, y] = k.split(' ').map(Number); per += Math.hypot(P[x][0] - P[y][0], P[x][1] - P[y][1]); }
      if (per > 0) overhang = Math.max(overhang, 2 * area.get(r) / per); }
    const closed = !open && !many && !flipped && tris.length > 0, fits = size.every((s, i) => s <= bed[i]), outward = vol > 0;
    const problems = [];
    if (!tris.length) problems.push('There is nothing to print');
    if (open) problems.push(`${open} edges are open: the surface has holes`);
    if (many) problems.push(`${many} edges are shared by more than two faces`);
    if (flipped) problems.push(`${flipped} edges sit between faces turned opposite ways`);
    if (tris.length && !outward) problems.push('The faces point inwards');
    if (!fits) problems.push(`It is ${size.join(' × ')} mm, bigger than the ${bed.join(' × ')} mm bed`);
    if (lo[2] < -.01) problems.push('Part of it is below the bed');
    if (overhang > 10) problems.push(`Something hangs ${overhang.toFixed(1)} mm over air: it needs supports`);
    const grams = Math.abs(vol) / 1000 * mat.density;
    return { ok: !problems.length, problems, closed, triangles: tris.length, volume: r6(Math.abs(vol)), grams: Math.round(grams * 10) / 10,
      size, min: lo.map(r6), overhang: Math.round(overhang * 100) / 100, material: mat.name, bed };
  }

  // ----- files -----
  // STL: binary, millimetres, Z up
  function stl(tris) {
    const buf = new ArrayBuffer(84 + tris.length * 50), d = new DataView(buf);
    const head = 'Riptide part, millimetres'; for (let i = 0; i < head.length; i++) d.setUint8(i, head.charCodeAt(i));
    d.setUint32(80, tris.length, true);
    let o = 84;
    for (const p of tris) {
      const u = [p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]], w = [p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2]];
      const nx = u[1] * w[2] - u[2] * w[1], ny = u[2] * w[0] - u[0] * w[2], nz = u[0] * w[1] - u[1] * w[0], l = Math.hypot(nx, ny, nz) || 1;
      for (const x of [nx / l, ny / l, nz / l, ...p.flat()]) { d.setFloat32(o, x, true); o += 4; }
      d.setUint16(o, 0, true); o += 2;
    }
    return new Uint8Array(buf);
  }
  // 3MF: the format slicers keep projects in, its unit written in it (millimetres), each part an object of its own
  function threeMF(parts) {
    const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const num = v => String(r6(v));
    let objects = '', items = '';
    parts.forEach((P, n) => {
      const ids = new Map(), V = [], tri = [];
      const id = p => { const k = p.map(v => Math.round(v * 1e6)).join(','); let i = ids.get(k); if (i == null) { i = V.length; V.push(p); ids.set(k, i); } return i; };
      for (const t of P.tris) { const [a, b, c] = t.map(id); if (a !== b && b !== c && a !== c) tri.push([a, b, c]); }
      objects += `<object id="${n + 1}" name="${esc(P.name)}" type="model"><mesh><vertices>${V.map(p => `<vertex x="${num(p[0])}" y="${num(p[1])}" z="${num(p[2])}"/>`).join('')}</vertices>` +
        `<triangles>${tri.map(([a, b, c]) => `<triangle v1="${a}" v2="${b}" v3="${c}"/>`).join('')}</triangles></mesh></object>`;
      items += `<item objectid="${n + 1}"/>`;
    });
    const model = `<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">` +
      `<metadata name="Application">Riptide</metadata><resources>${objects}</resources><build>${items}</build></model>`;
    const types = `<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>`;
    const rels = `<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>`;
    return zip([['[Content_Types].xml', types], ['_rels/.rels', rels], ['3D/3dmodel.model', model]]);
  }
  // a zip of FILES ([name, text]), stored as they are
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = b => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  function zip(files) {
    const enc = new TextEncoder(), chunks = [], dir = []; let off = 0;
    for (const [name, text] of files) {
      const n = enc.encode(name), data = typeof text === 'string' ? enc.encode(text) : text, crc = crc32(data), h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint32(14, crc, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, n.length, true);
      chunks.push(new Uint8Array(h.buffer), n, data);
      const c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, n.length, true); c.setUint32(42, off, true);
      dir.push(new Uint8Array(c.buffer), n);
      off += 30 + n.length + data.length;
    }
    const size = dir.reduce((s, x) => s + x.length, 0), e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, size, true); e.setUint32(16, off, true);
    const all = [...chunks, ...dir, new Uint8Array(e.buffer)], out = new Uint8Array(all.reduce((s, x) => s + x.length, 0));
    let o = 0; for (const x of all) { out.set(x, o); o += x.length; }
    return out;
  }

  // ----- the drop test -----
  // printer space (mm, Z up) to the solver's (metres, Y up): x stays, z goes up, y comes forward
  const toSim = p => [p[0] / 1000, p[2] / 1000, -p[1] / 1000];
  const DROPS = [
    ['flat', 'Flat, on its bottom', [0, 0, 0]],
    ['upside', 'Upside down, on the lid', [180, 0, 0]],
    ['front', 'On the open end', [90, 0, 0]],
    ['side', 'On its side', [0, 0, 90]],
    ['edge', 'On the front edge', [45, 0, 0]],
    ['corner', 'On a corner', [-35.26, 45, 0]],
  ];
  function dropTest(made, opt = {}) {
    const D = opt.Dynamics || (typeof Dynamics !== 'undefined' ? Dynamics : null);
    if (!D) throw new Error('The drop test needs the physics');
    const h = Math.max(.05, +opt.height || 1), mat = MATERIALS[opt.material] || MATERIALS.pla, stop = (+opt.stop || 1) / 1000;
    const which = opt.drops ? DROPS.filter(d => opt.drops.includes(d[0])) : DROPS;
    const parts = made.parts.map(P => ({ ...P, blocks: solid(P.ops).blocks.map(b => moved(b, P.fit)) }));
    const p = made.params, c = p.gap / 1000, ll = made.groove.lid[1] / 1000, lock = lockOf(made, mat);
    // the middle of it all, in printer space: the drop turns it round there
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const P of parts) for (const b of P.blocks) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], b[i]); hi[i] = Math.max(hi[i], b[i + 3]); }
    const mid = lo.map((v, i) => (v + hi[i]) / 2);
    const results = [];
    for (const [key, label, turn] of which) {
      const W = D.world({ dt: 1 / 240, substeps: 16, ground: 0 }), q = D.qeuler(...turn);
      const bodies = parts.map(P => {
        const shapes = P.blocks.map(b => { const ce = toSim(sub3(cen(b), mid)), s = [(b[3] - b[0]) / 2000, (b[5] - b[2]) / 2000, (b[4] - b[1]) / 2000];
          return { kind: 'poly', poly: D.boxPoly(s[0], s[1], s[2]), p: D.qrot(q, ce), q }; });
        return W.addBody({ shapes, x: [0, 0, 0], q: [0, 0, 0, 1], density: mat.density * 1000, friction: .4, bounce: .15, id: P.key });
      });
      // lift it so its lowest point is H above the floor
      let low = Infinity; for (const b of bodies) for (const s of b.shapes) for (const v of s.poly.verts) low = Math.min(low, D.add(b.x, D.qrot(b.q, D.add(s.p, D.qrot(s.q, v))))[1]);
      for (const b of bodies) { b.x[1] += h - low; b.px = b.x.slice(); }
      const body = bodies[0], lid = bodies[1];
      // the lid in its groove: it slides along it and nothing else, back as far as the gap, out over the catch (if any)
      // and then off the end; the groove's walls are the joint, so the two do not bump. The catch is worked out below
      const axisW = D.qrot(q, [0, 0, 1]), joint = lid ? W.addJoint({ kind: 'slider', a: lid, b: body, anchor: lid.x.slice(), axis: axisW, min: -c, max: ll }) : null;
      // the way out along the groove, in the box's own frame (the solver turns a body's frame to how its mass lies)
      const axisB = D.qrot(D.qconj(body.q), axisW), along = () => D.qrot(D.qconj(body.q), D.sub(lid.x, body.x)), start = lid ? along() : null;
      const slid = () => D.dot(D.sub(along(), start), axisB), outW = () => D.qrot(body.q, axisB);
      const relV = () => { const vb = D.add(body.v, D.cross(body.w, D.sub(lid.x, body.x))); return D.dot(D.sub(lid.v, vb), outW()); };
      let hit = 0, landed = -1, frames = [], out = false, held = !!lock, knock = { e: 0, F: 0, tau: 0 }, free = false; const mu = .3;
      const steps = Math.round((Math.sqrt(2 * h / 9.81) + 1.6) * 240);
      for (let s = 0; s < steps; s++) {
        const before = body.v.slice(), lv0 = lid ? lid.v.slice() : null;
        W.step();
        // it has landed when the floor first pushes it back up: falling, nothing else slows it
        if (landed < 0 && body.v[1] - before[1] > .5) { landed = s; hit = Math.hypot(...before); }
        if (lid && !free) {
          // friction in the groove: it slows the lid, or holds it, by as much as the groove pushes on it across
          // (the push the groove gave it this step, across the groove, is the normal force)
          const a = outW(), d = D.sub(D.sub(lid.v, lv0), [0, -9.81 * W.dt, 0]), across = D.sub(d, D.mul(a, D.dot(d, a))), v = relV(), dv = mu * D.len(across);
          lid.v = D.add(lid.v, D.mul(a, Math.abs(v) <= dv ? -v : -Math.sign(v) * dv));
        }
        if (lid && held && slid() > c) {
          // the lid has run into the lock's step: square, so it stops there, unless the knock shears the step off.
          // It stops over a fifth of a millimetre (the two giving where they meet): the force is its energy over that
          const v = relV(), e = .5 * lid.mass * Math.max(0, v) ** 2, a = outW(), F = e / .0002, tau = F / lock.area;
          if (e > knock.e) knock = { e, F, tau };
          if (tau > mat.across) held = false;
          else { const back = slid() - c; lid.x = D.sub(lid.x, D.mul(a, back)); lid.px = lid.x.slice(); lid.v = D.sub(lid.v, D.mul(a, v)); }
        }
        if (lid && !free && slid() >= ll - 1e-4) {
          // off the end of the groove: loose, and the two can knock into each other now
          free = true; out = true; joint.off = true; lid.apart?.delete(body); body.apart?.delete(lid);
        }
        if (s % 4 === 0) frames.push(bodies.map(b => { const ps = W.pose(b); return [ps.x.map(v => round(v, 5)), ps.q.map(v => round(v, 5))]; }));
      }
      if (!hit) hit = Math.sqrt(2 * 9.81 * h);
      // the load on the lips that hold the lid: it stops over STOP (the floor and the part giving a little), slowing at v²/2d
      const decel = hit * hit / (2 * stop), g = decel / 9.81;
      let stress = 0, safety = Infinity;
      if (lid) {
        const w = lid.mass * decel / (2 * p.length);                                               // N per mm along each lip
        stress = 3 * w * p.groove / (p.lip * p.lip);                                                // a lip bent like a short shelf, MPa
        safety = mat.across / Math.max(stress, 1e-9);
      }
      results.push({ key, label, hit: round(hit, 2), g: Math.round(g), lidMoved: lid ? round(out ? made.groove.lid[1] : Math.max(0, slid()) * 1000, 2) : 0, lidOut: out,
        lockKnock: { mJ: round(knock.e * 1000, 2), N: Math.round(knock.F), MPa: round(knock.tau, 1), safety: knock.tau ? round(mat.across / knock.tau, 1) : null }, stress: round(stress, 2), safety: round(safety, 1), frames, fps: 60 });
    }
    const mass = parts.map(P => solid(P.ops)).reduce((s, m) => s + Math.abs(check(triangles(m)).volume), 0) / 1000 * mat.density;
    const least = r => Math.min(r.safety, r.lockKnock.safety ?? Infinity), worst = results.reduce((a, b) => (b.lidOut && !a.lidOut) || (b.lidOut === a.lidOut && least(b) < least(a)) ? b : a, results[0]);
    return { height: h, material: mat.name, grams: round(mass, 1), stopMm: stop * 1000, lock: lock ? { liftN: round(lock.force, 1), stepMm: round(lock.length, 1) } : null,
      results, worst, pass: results.every(r => !r.lidOut && r.safety >= 2 && (r.lockKnock.safety == null || r.lockKnock.safety >= 1.5)) };
  }
  const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cen = b => [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2];
  const round = (v, n) => { const k = 10 ** n; return Math.round(v * k) / k; };
  const local = (D, b, p) => D.qrot(D.qconj(b.q), D.sub(p, b.x));

  // ----- into Riptide's own mesh: metres, Y up, the part's bottom middle at its origin -----
  function toMesh(m) {
    let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < m.v.length; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], m.v[i + k]); hi[k] = Math.max(hi[k], m.v[i + k]); }
    const cx = (lo[0] + hi[0]) / 2, cy = (lo[1] + hi[1]) / 2, v = [];
    for (let i = 0; i < m.v.length; i += 3) v.push((m.v[i] - cx) / 1000, (m.v[i + 2] - lo[2]) / 1000, -(m.v[i + 1] - cy) / 1000);
    return { v, f: m.f.map(q => [...q]), origin: [cx, cy, lo[2]] };
  }

  const api = { lockOf, MATERIALS, BOX, DROPS, boxDefaults, fixBox, slidingBox, solid, triangles, fit, check, stl, threeMF, zip, crc32, dropTest, toMesh, toSim };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  return api;
})();
