// ---------- made people: any face and body, from real scans ----------
// A person whose face and body are worked out from numbers rather than picked from a list. The head's shape comes from
// scans of real heads and the body's from scans of real bodies (static/human/LICENSE.txt says whose), each kept as an
// average and the ways people differ from it, so any mix of those ways is a believable person. "who" on a person says
// which: a seed, how old, how feminine or masculine, the face's and body's own sliders, skin, eyes, hair and clothes.
// The skin, eyes, hair and clothes are made in humanskin.js, humanhair.js and humanwear.js; this file has the shape,
// the bones that move it and the face's expressions.
const Human = (() => {
  const T = window.RiptideThree; if (!T || typeof World === 'undefined') return null;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mix = (a, b, f) => a + (b - a) * f;
  const V3 = (x, y, z) => new T.Vector3(x, y, z);
  const num = (v, d) => v == null || v === '' || !isFinite(+v) ? d : +v;

  // ----- the file: one packed list of arrays, read once -----
  let D = null, loading = null;
  const HALF = { '<i2': [Int16Array, 32767], '|i1': [Int8Array, 127] };
  // (a server may have unpacked it on the way)
  const unpack = async buf => buf[0] === 0x1f && buf[1] === 0x8b ? new Uint8Array(await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()) : buf;
  const ALSO = []; // what else to fetch before anyone is built (clothes)
  async function load() {
    if (D) return D;
    return loading ||= (async () => {
      const res = await fetch('human/person.bin.gz'); if (!res.ok) throw Error('The people file is missing');
      const buf = await unpack(new Uint8Array(await res.arrayBuffer()));
      const hl = new DataView(buf.buffer).getUint32(4, true), H = JSON.parse(new TextDecoder().decode(buf.subarray(8, 8 + hl)));
      let at = 8 + hl; const A = {};
      const C = { float32: Float32Array, uint16: Uint16Array, uint8: Uint8Array, int16: Int16Array, int8: Int8Array, uint32: Uint32Array };
      for (const [name, type, shape] of H.chunks) { const n = shape.reduce((a, b) => a * b, 1), K = C[type]; A[name] = new K(buf.buffer, at, n); at += Math.ceil(n * K.BYTES_PER_ELEMENT / 4) * 4; }
      H.boneAt = Object.fromEntries(H.bones.map((b, i) => [b, i]));
      // each expression's own stretch of the lists
      let o = 0; H.exAt = {}; for (const [n, k, mx] of H.ex) { H.exAt[n] = { from: o, n: k, max: mx }; o += k; }
      await Promise.all(ALSO.map(f => f().catch(e => console.error(e))));
      return D = { H, A };
    })();
  }

  // ----- who they are, as numbers -----
  // a dice that always falls the same way for the same seed
  function dice(seed) { let s = (Math.imul((+seed || 0) + 1, 2654435761) ^ 0x5bd1e995) >>> 0; const u = () => { s = (s + 0x6D2B79F5) >>> 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    return { u, g: () => Math.sqrt(-2 * Math.log(1 - u() * .999999)) * Math.cos(6.283185307 * u()) }; }
  // the head's coordinates: a dice's own face, moved toward feminine or masculine, then each slider's own way
  // What is measured on a face, in centimetres, as sizes of real adults' faces are published: for women, for men, and how
  // much people differ. A dice throws each face its own set, from all over the range people have (narrow noses and
  // broad ones, high bridges and low, long faces and short), and the scans' ways of differing are then solved to meet it.
  // Left to themselves the scans' own first ways of differing give everyone much the same middling face.
  const NORM = {
    face: [13.1, 13.9, .50], jaw: [9.9, 11.0, .55], chin: [5.1, 5.9, .42], long: [6.15, 7.0, .42], lip: [1.92, 2.18, .22], nose: [4.85, 5.35, .32], wings: [3.28, 3.72, .34], tip: [1.76, 2.02, .22], root: [1.64, 1.95, .24], hump: [.02, .10, .10], point: [.10, -.03, .14],
    corners: [3.20, 3.32, .25], outer: [8.85, 9.15, .36], lidUp: [.43, .385, .04], lidLow: [.43, .42, .04], tilt: [.19, .13, .12], ball: [-1.38, -1.52, .16], mouth: [5.0, 5.4, .36], upper: [.84, .74, .18], lower: [1.02, .96, .18], pout: [.05, 0, .14], chinOut: [-.48, -.36, .22], brow: [.76, 1.20, .17], browUp: [2.46, 2.14, .20], hollow: [.22, -.14, .27], front: [.16, -.14, .22], curl: [-.04, -.08, .08], part: [.055, .055, .012] };
  const LM68 = [1225,1888,1052,367,1719,1722,2199,1447,966,3661,4390,3927,3924,2608,3272,4088,3443,268,493,1914,2044,1401,3615,4240,4114,2734,2509,978,4527,4942,4857,1140,2075,1147,4269,3360,1507,1542,1537,1528,1518,1511,3742,3751,3756,3721,3725,3732,5708,5695,2081,0,4275,6200,6213,6346,6461,5518,5957,5841,5702,5711,5533,6216,6207,6470,5517,5966];
  let marks = null;
  function markers() {
    if (marks) return marks; const { H, A } = D, R = A.pos, F = new Set(); for (let i = 0; i < H.groups[0][1]; i++) F.add(A.of[A.idx[i]]);
    const near = (x, y, z) => { let q = 0, d = 1e9; for (const v of F) { const e = (R[v * 3] - x) ** 2 + (R[v * 3 + 1] - y) ** 2 + (R[v * 3 + 2] - z) ** 2; if (e < d) { d = e; q = v; } } return q; }, two = (x, y, z) => [near(x, y, z), near(-x, y, z)];
    let zy = 0, go = 0, wing = 0; for (const v of F) { const x = R[v * 3], y = R[v * 3 + 1], z = R[v * 3 + 2]; if (y > 158.5 && y < 161.5 && z > 4.8 && z < 7.5 && x > R[zy * 3]) zy = v; if (y > 153.6 && y < 154.8 && z > 2.6 && z < 5 && (!go || x > R[go * 3])) go = v; if (y > 158.4 && y < 159.4 && z > 13.1 && z < 13.7 && x < 2 && (!wing || x > R[wing * 3])) wing = v; }
    const both = v => two(R[v * 3], R[v * 3 + 1], R[v * 3 + 2]), o = { zy: both(zy), go: both(go), wing: both(wing), sell: near(0, 163.05, 13.16), glab: near(0, 164.7, 13.25), sub: near(0, 157.55, 14.13), gn: near(0, 151.1, 12.4), pog: near(0, 152.8, 13.75), rhin: near(0, 160.9, 14.55), front: near(0, 167.9, 12.25), cheek: two(4.6, 155, 10), bone: two(4.4, 159.6, 11) };
    o.l = LM68; const all = [...new Set([...LM68, ...Object.values(o).flat()])]; o.all = all; o.at = new Map(all.map((v, i) => [v, i])); const n = H.idMax.length, fine = H.chunks.find(c => c[0] === 'idF')[2][0];
    o.J = new Float32Array(all.length * 3 * n); all.forEach((v, i) => { for (let k = 0; k < n; k++) { const src = k < fine ? A.idF : A.idC, off = ((k < fine ? k : k - fine) * H.n + v) * 3, s = H.idMax[k] / (k < fine ? 32767 : 127); for (let a = 0; a < 3; a++) o.J[(i * 3 + a) * n + k] = src[off + a] * s; } });
    return marks = o;
  }
  function measures(c, fit) {
    const o = markers(), { H, A } = D, n = H.idMax.length, R = A.pos, Q = new Float64Array(o.all.length * 3);
    o.all.forEach((v, i) => { const p = [0, 0, 0]; for (let a = 0; a < 3; a++) { let s = R[v * 3 + a]; const r = (i * 3 + a) * n; for (let k = 0; k < n; k++) s += o.J[r + k] * c[k]; p[a] = s; } const q = fit ? fit(p[0], p[1], p[2], R[v * 3], R[v * 3 + 1], R[v * 3 + 2]) : p; Q.set(q, i * 3); });
    const g = (v, a) => Q[o.at.get(v) * 3 + a], L = (k, a) => g(o.l[k], a), wide = p => g(p[0], 0) - g(p[1], 0), mid = (p, a) => (g(p[0], a) + g(p[1], a)) / 2, eyeZ = (L(42, 2) + L(39, 2)) / 2, eyeY = (L(42, 1) + L(45, 1) + L(39, 1) + L(36, 1)) / 4;
    let ball = (H.eyes[0][1] + H.eyes[1][1]) / 2; for (let k = 0; k < n; k++) ball += c[k] * (A.idEye[k * 8 + 1] + A.idEye[k * 8 + 5]) / 2; if (fit) ball = fit(3, ball, 8, 3, H.eyes[0][1], 8)[1];
    return { face: wide(o.zy), jaw: wide(o.go), chin: L(10, 0) - L(6, 0), long: g(o.sub, 1) - g(o.gn, 1), lip: g(o.sub, 1) - L(62, 1), nose: g(o.sell, 1) - g(o.sub, 1), wings: wide(o.wing), tip: L(30, 2) - g(o.sub, 2), root: g(o.sell, 2) - eyeZ, hump: g(o.rhin, 2) - (g(o.sell, 2) + (L(30, 2) - g(o.sell, 2)) * (g(o.sell, 1) - g(o.rhin, 1)) / Math.max(1, g(o.sell, 1) - L(30, 1))), point: L(30, 1) - g(o.sub, 1) - 1.75,
      corners: L(42, 0) - L(39, 0), outer: L(45, 0) - L(36, 0), lidUp: (L(43, 1) + L(44, 1) + L(37, 1) + L(38, 1)) / 4 - ball, lidLow: ball - (L(46, 1) + L(47, 1) + L(40, 1) + L(41, 1)) / 4, tilt: (L(45, 1) - L(42, 1) + L(36, 1) - L(39, 1)) / 2, ball: eyeZ - g(o.glab, 2), mouth: L(54, 0) - L(48, 0), upper: L(51, 1) - L(62, 1), lower: L(66, 1) - L(57, 1), pout: (L(51, 2) + L(57, 2)) / 2 - g(o.sub, 2) - .15, chinOut: g(o.pog, 2) - L(57, 2), brow: (L(23, 2) + L(24, 2) + L(19, 2) + L(20, 2)) / 4 - eyeZ, browUp: (L(23, 1) + L(24, 1) + L(19, 1) + L(20, 1)) / 4 - eyeY, hollow: mid(o.cheek, 2) - mid(o.bone, 2) + 1.0, front: g(o.front, 2) - g(o.glab, 2) + .95, curl: (L(48, 1) + L(54, 1)) / 2 - (L(62, 1) + L(66, 1)) / 2, part: L(62, 1) - L(66, 1) };
  }
  function faceCoords(W, fit) {
    const n = D.H.idMax.length, c = new Float64Array(n), d = dice(W.seed), f = clamp(num(W.fem, 0), -1, 1), vary = num(W.variety, 1);
    for (let i = 0; i < n; i++) c[i] = clamp(d.g() * vary * (i ? .72 : .3), -1.9, 1.9);
    c[0] += f * .5; // the scans' first way of differing runs from big, heavy-browed faces to small, soft ones
    // this one's own measures: a few ways faces vary as a whole, and each part's own
    const own = dice((+W.seed || 0) * 97 + 41), u = () => clamp(own.g(), -2, 2), broad = u(), lean = u(), size = u(), WAY = { wings: [.60, 0, .1], tip: [-.45, 0, .2], root: [-.55, 0, .1], upper: [.55, 0, 0], lower: [.50, 0, 0], pout: [.55, 0, 0], corners: [.35, 0, .15], face: [.15, -.35, .45], jaw: [0, -.45, .35], hollow: [.1, -.75, 0], long: [0, .25, .45], nose: [-.25, .25, .40], chin: [0, -.3, .2], hump: [-.35, .2, 0], mouth: [.3, 0, .3], outer: [0, 0, .5] };
    const keys = Object.keys(NORM), want = keys.map(k => { const [a, b, s] = NORM[k], w = WAY[k] || [0, 0, 0], left = Math.sqrt(Math.max(.1, 1 - w[0] ** 2 - w[1] ** 2 - w[2] ** 2)); return mix(b, a, (f + 1) / 2) + s * vary * (w[0] * broad + w[1] * lean + w[2] * size + left * u()); });
    for (let pass = 0; pass < 2; pass++) { // (the least change to the thrown face that brings every measure near what was asked)
      const m0 = measures(c, fit), m = keys.length, G = keys.map(() => new Float64Array(n)), e = .5; for (let k = 0; k < n; k++) { const was = c[k]; c[k] = was + e; const q = measures(c, fit); c[k] = was; keys.forEach((K, i) => G[i][k] = (q[K] - m0[K]) / e); }
      const M_ = keys.map((K, i) => { const r = new Float64Array(m + 1); for (let j = 0; j < m; j++) { let s = 0; for (let k = 0; k < n; k++) s += G[i][k] * G[j][k]; r[j] = s; } r[i] += (.35 * NORM[K][2]) ** 2; r[m] = want[i] - m0[K]; return r; });
      for (let i = 0; i < m; i++) { let p = i; for (let j = i + 1; j < m; j++) if (Math.abs(M_[j][i]) > Math.abs(M_[p][i])) p = j; [M_[i], M_[p]] = [M_[p], M_[i]]; for (let j = 0; j < m; j++) if (j !== i) { const q = M_[j][i] / M_[i][i]; for (let k = i; k <= m; k++) M_[j][k] -= q * M_[i][k]; } }
      M_.forEach((r, i) => { const y = r[m] / r[i]; for (let k = 0; k < n; k++) c[k] += G[i][k] * y; }); for (let k = 0; k < n; k++) c[k] = clamp(c[k], -3.2, 3.2);
    }
    // lips thin and noses and ears go on growing with the years
    const yrs = clamp((num(W.age, 28) - 35) / 40, 0, 1.2); if (yrs) for (const [k, v] of Object.entries({ upperLip: -1.5, lowerLip: -1.2, noseLength: .5, noseSize: .35, earSize: .8 })) { const w = D.H.controls.face[k]; if (w) for (let i = 0; i < n; i++) c[i] += w[i] * v * yrs; }
    for (const [k, v] of Object.entries(W.face || {})) { const w = D.H.controls.face[k]; if (w && +v) for (let i = 0; i < n; i++) c[i] += w[i] * +v; }
    if (Array.isArray(W.raw)) W.raw.forEach((v, i) => { if (i < n) c[i] += +v || 0; });
    return c;
  }
  function bodyCoords(W) {
    const n = D.H.bsMax.length, c = new Float64Array(n), d = dice((+W.seed || 0) * 7 + 3), f = clamp(num(W.fem, 0), -1, 1), vary = num(W.variety, 1), b = W.body || {};
    for (let i = 2; i < 20; i++) c[i] = d.g() * .45 * vary;
    c[0] = -1.3 + d.g() * .28 * vary + num(b.weight, 0) * 1.5; c[1] = f * 1.05 + num(b.curves, 0) * .8;
    // (what sets most women's and men's builds apart, beyond the scans' own first direction)
    const lean = { waist: -.55 * Math.max(0, f) + .1 * Math.min(0, f), shoulders: (f > 0 ? -.75 : -.8) * f, hips: .1 * f, arms: (f > 0 ? -1.6 : -.35) * f, back: -.4 * f, belly: -.5 }, yrs = clamp((num(W.age, 28) - 40) / 32, 0, 1.2); lean.belly += .9 * yrs; lean.arms -= .8 * yrs; lean.shoulders -= .5 * yrs; lean.waist += .5 * yrs;
    for (const [k, v] of Object.entries(lean)) { const w = D.H.controls.body[k]; if (w && v) for (let i = 0; i < 20; i++) c[i] += w[i] * v; }
    for (const [k, v] of Object.entries(b)) { const w = D.H.controls.body[k]; if (w && +v) for (let i = 0; i < 20; i++) c[i] += w[i] * +v; }
    return c;
  }

  // ----- what the years do: fat pads slide down, hollows open at the temples and cheeks, skin gathers at the jaw -----
  function aged(P, W) {
    const { H, A } = D, a = clamp((num(W.age, 28) - 32) / 42, 0, 1.25) ** 1.15; if (a <= 0) return; const R = A.pos, g = (v, c, w) => Math.exp(-(((v - c) / w) ** 2));
    // [across, up, how wide, how tall, out, down, back to]: a pad or a hollow on both sides, in centimetres
    const SPOTS = [[3.2, 160.75, 1.3, .42, .13, .06, 8], [3.1, 159.75, 1.5, .40, -.10, 0, 8], [4.6, 158.6, 1.9, 1.3, .02, .34, 6], [5.9, 156.2, 1.5, 1.7, -.36, .08, 3], [7.0, 165.2, 1.5, 1.9, -.30, 0, -2], [3.75, 157.3, .75, 1.3, .20, .14, 8], [2.85, 156.7, .42, 1.3, -.10, 0, 8],
      [4.9, 152.9, 1.5, 1.2, .34, .42, 3], [3.1, 153.2, .7, 1.0, -.16, 0, 8], [2.7, 155.6, .8, .6, 0, .17, 8], [0, 155.8, 2.2, .75, -.13, 0, 9], [4.6, 165.3, 1.9, .9, .02, .30, 6], [4.3, 163.75, 1.1, .5, .10, .16, 8], [0, 159.3, 1.0, .8, .12, .22, 12], [0, 150.4, 2.6, 1.5, .08, .45, 3], [1.5, 146.5, .5, 3.5, .20, 0, 2], [0, 146.5, .7, 3.5, -.14, 0, 2]];
    for (let v = 0; v < H.n; v++) { const x = R[v * 3], y = R[v * 3 + 1], z = R[v * 3 + 2]; if (y < 140 || y > 171 || z < -3) continue; const ax = Math.abs(x); let out = 0, dn = 0;
      for (const [cx, cy, wx, wy, o, d, bz] of SPOTS) { const k = g(ax, cx, wx) * g(y, cy, wy) * clamp((z - bz) / 2 + .5, 0, 1); out += k * o; dn += k * d; }
      if (ax > 7.4 && z < 4.5) dn += .30 * clamp((163 - y) / 5, 0, 1) * clamp((ax - 7.4) / .8, 0, 1);
      const open = 1 - .92 * g(ax, 3.25, 1.55) * g(y, 162.35, .72); if (!out && !dn) continue; const l = Math.hypot(x, z - 2) || 1; P[v * 3] += x / l * out * a * open; P[v * 3 + 2] += (z - 2) / l * out * a * open; P[v * 3 + 1] -= dn * a * open; }
  }

  // ----- no face is the same on both sides: a nose that leans, one eye and one brow lower, a jaw a little to one side -----
  function uneven(P, J, eyes, W) {
    const { H, A } = D, k = num(W.uneven, 100) / 100 * num(W.variety, 1); if (!k) return; const d = dice((+W.seed || 0) * 83 + 19), R = A.pos, g = () => clamp(d.g(), -1.8, 1.8) * k;
    // centimetres: [across, up, out] for places on the face, each with how far it reaches; an eye moves whole
    const eye = [g() * .035, g() * .055, 0], S = [[0, 159.2, 14.5, 1.5, 2.4, 3.5, g() * .11, 0, 0], [0, 162.5, 13, 1.1, 1.8, 3, g() * .05, 0, 0], [0, 153.2, 12.5, 5, 3, 7, g() * .13, 0, 0], [2.4, 155.8, 13, 1.7, 1.5, 4, 0, g() * .07, 0], [-2.4, 155.8, 13, 1.7, 1.5, 4, 0, g() * .07, 0],
      [3.4, 165.1, 12, 2.6, 1.0, 4, 0, g() * .09, 0], [-3.4, 165.1, 12, 2.6, 1.0, 4, 0, g() * .09, 0], [5.2, 158.6, 9.5, 2.2, 2.4, 4, g() * .09, 0, g() * .10], [-5.2, 158.6, 9.5, 2.2, 2.4, 4, g() * .09, 0, g() * .10], [6.6, 154.6, 5, 2.6, 2.6, 5, g() * .14, 0, 0], [-6.6, 154.6, 5, 2.6, 2.6, 5, g() * .14, 0, 0], [8.2, 161, 0, 1.6, 4, 3, g() * .10, g() * .12, 0]];
    const at = (x, y, z, o) => { o[0] = o[1] = o[2] = 0; for (const q of S) { const a = (x - q[0]) / q[3], b = (y - q[1]) / q[4], c = (z - q[2]) / q[5], e = a * a + b * b + c * c; if (e > 8) continue; const w = Math.exp(-e); o[0] += w * q[6]; o[1] += w * q[7]; o[2] += w * q[8]; } const e = Math.hypot(x - H.eyes[0][0], (y - H.eyes[0][1]) * 1.25), w = z > 6 ? 1 - clamp((e - 1.7) / 1.3, 0, 1) : 0, f = w * w * (3 - 2 * w); for (let a = 0; a < 3; a++) o[a] = o[a] * (1 - f) + eye[a] * f; const e2 = Math.hypot(x - H.eyes[1][0], (y - H.eyes[1][1]) * 1.25), v = z > 6 ? 1 - clamp((e2 - 1.7) / 1.3, 0, 1) : 0; for (let a = 0; a < 3; a++) o[a] *= 1 - v * v * (3 - 2 * v); return o; };
    const o = [0, 0, 0]; for (let v = 0; v < H.n; v++) { const y = R[v * 3 + 1]; if (y < 146) continue; at(R[v * 3], y, R[v * 3 + 2], o); const w = clamp((y - 146) / 4, 0, 1); for (let a = 0; a < 3; a++) P[v * 3 + a] += o[a] * w; }
    for (let a = 0; a < 3; a++) eyes[0][a] += eye[a]; J[H.boneAt.LeftEye].add(V3(...eye));
  }

  // ----- the head's measure -----
  // The scans' heads came out broader across the cheeks and jaw than heads are, men's faces longer too, and women's
  // crowns lower (set against tables of measured adults): brought back to those, as much for one person as another, so
  // who is broad stays broad. Eyes, nose and mouth keep nearly their own size, and so fill the face as they should.
  function measuring(W) {
    const m = (1 - clamp(num(W.fem, 0), -1, 1)) / 2, sm = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
    const jaw = mix(.915, .855, m), cheek = mix(.950, .905, m), crown = mix(1.015, .975, m), mid = mix(1.02, .975, m), low = mix(1, .945, m), up = mix(.85, 0, m), back = mix(1.035, 1, m), reach = mix(.20, .23, m);
    const across = y => y < 153 ? mix(1, jaw, sm(145, 151.5, y)) : y < 160 ? mix(jaw, cheek, sm(153, 160, y)) : mix(cheek, crown, sm(161.5, 169.5, y));
    return (x, y, z, X, Y, Z) => { const on = sm(145, 151, Y), k = across(Y), a = Math.abs(X), i = mix(1, mid, on), w = sm(2.4, 7.0, a), f = i + (k - i) * w;
      // (the ears move in with the side of the head and keep their own size)
      const e = Math.min(1, 7.6 / Math.max(a, 7.6)), o = [x * (1 - e) + x * e * f, y + (Y < 162.4 ? (162.4 - Y) * (1 - low) * sm(141, 151.5, Y) : 0) + up * sm(167.5, 173.5, Y), Z < 0 && Y > 150 ? z * mix(1, back, sm(150, 158, Y) * sm(0, -5, Z)) : z];
      // The scans' eyes open too short: their inner corners stop some two millimetres short of where a corner sits, so
      // eyes read small and far apart. The corners reach in, lids and flesh with them.
      if (Y > 160.8 && Y < 163.6 && Z > 9 && a < 3.2) { const k = (1 - sm(.25, 1.35, Math.abs(Y - 162.15))) * (a < 1.78 ? sm(.7, 1.78, a) : 1 - sm(1.78, 3.1, a)) * sm(9.4, 10.8, Z); o[0] -= Math.sign(X) * reach * k; o[1] -= .035 * k; }
      return o; };
  }
  // the skin beyond an eye's outer corner lies over the ball, never inside it
  let round_ = null;
  function covered(P, eyes) {
    const { H, A } = D, R = A.pos; round_ ||= [1, -1].map(s => { const l = new Set(); for (let i = 0; i < H.groups[0][1]; i++) { const v = A.of[A.idx[i]], x = R[v * 3] * s; if (x > 1.2 && x < 6.4 && Math.abs(R[v * 3 + 1] - 162.4) < 2.4 && R[v * 3 + 2] > 7.5) l.add(v); } return [...l]; });
    eyes.forEach(([ex, ey, ez, r], j) => { const cz = ez - .12; for (const v of round_[j]) { const q = v * 3, x = P[q] - ex, y = P[q + 1] - ey, z = P[q + 2] - cz, d = Math.hypot(x, y, z), t = clamp((Math.abs(R[q]) - 4.35) / .7, 0, 1), e = clamp((Math.acos(clamp(z / d, -1, 1)) - 1.02) / .55, 0, 1), want = r * 1.012 * (1 - .17 * e * e * (3 - 2 * e)) + .035 + .10 * t * t * (3 - 2 * t); if (d < want) { const k = want / d; P[q] = ex + x * k; P[q + 1] = ey + y * k; P[q + 2] = cz + z * k; } } });
  }
  function measured(P, J, eyes, W) {
    const { H, A } = D, R = A.pos, at = measuring(W);
    for (let v = 0; v < H.n; v++) { const q = v * 3; if (R[q + 1] < 141 || Math.abs(R[q]) > 12) continue; const o = at(P[q], P[q + 1], P[q + 2], R[q], R[q + 1], R[q + 2]); P[q] = o[0]; P[q + 1] = o[1]; P[q + 2] = o[2]; }
    eyes.forEach((e, j) => { const E = H.eyes[j], o = at(e[0], e[1], e[2], E[0], E[1], 8); J[H.boneAt[j ? 'RightEye' : 'LeftEye']].add(V3(o[0] - e[0], o[1] - e[1], 0)); e[0] = o[0]; e[1] = o[1]; });
  }

  // ----- teeth: each a little its own way round, its own length and place -----
  let toothOf = null;
  // which tooth each point belongs to: [its points, its middle, whether it is an upper one, its number out from the middle]
  function teeth() {
    if (toothOf) return toothOf; const { H, A } = D, [from, count] = H.groups[3], up = new Map(), find = x => { while (up.get(x) !== x) { up.set(x, up.get(up.get(x))); x = up.get(x); } return x; };
    for (let i = from; i < from + count; i++) { const v = A.of[A.idx[i]]; if (!up.has(v)) up.set(v, v); } for (let i = from; i < from + count; i += 3) { const a = find(A.of[A.idx[i]]); up.set(find(A.of[A.idx[i + 1]]), a); up.set(find(A.of[A.idx[i + 2]]), a); }
    const by = new Map(); for (const v of up.keys()) { const k = find(v); (by.get(k) || by.set(k, []).get(k)).push(v); }
    toothOf = [...by.values()].map(pts => { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const v of pts) for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], A.pos[v * 3 + a]); hi[a] = Math.max(hi[a], A.pos[v * 3 + a]); } return { pts, lo, hi, mid: lo.map((l, a) => (l + hi[a]) / 2) }; });
    // (told apart by where their middles stand: the upper row's are over the lower's)
    for (const t of toothOf) t.upper = t.mid[1] > 155.85; for (const u of [true, false]) for (const s of [1, -1]) toothOf.filter(t => t.upper === u && Math.sign(t.mid[0]) === s).sort((a, b) => b.mid[2] - a.mid[2]).forEach((t, i) => t.n = i); return toothOf;
  }
  function bite(P, W) {
    const d = dice((+W.seed || 0) * 101 + 23), k = num(W.crooked, 40) / 40 * num(W.variety, 1), worn = clamp((num(W.age, 28) - 30) / 45, 0, 1), g = () => clamp(d.g(), -2, 2); const gap = d.u() < .14 ? .035 + .03 * d.u() : 0;
    // (a wide jaw spreads the scans' teeth apart in the middle: each half row comes in until its front teeth touch)
    const shut = [true, false].map(u => { let l = 1e9, r = -1e9; for (const t of teeth()) if (t.upper === u && t.n === 0) for (const v of t.pts) if (t.mid[0] > 0) l = Math.min(l, P[v * 3]); else r = Math.max(r, P[v * 3]); return Math.max(0, l - r - .012) / 2; });
    for (const t of teeth()) { const inward = shut[t.upper ? 0 : 1] * (Math.sign(t.mid[0]) || 1); if (inward) for (const v of t.pts) P[v * 3] -= inward; }
    for (const t of teeth()) { const r = [g(), g(), g(), g(), g(), g()], crowd = t.upper ? 1 : 1.5, yaw = r[0] * .055 * k * crowd * (t.n < 5 ? 1 : .4), roll = r[1] * .028 * k * crowd, tip = r[2] * .03 * k, dy = r[3] * .016 * k + (t.upper && t.n === 1 ? .055 : 0) + (t.upper && t.n === 2 ? -.015 : 0), dz = r[4] * .022 * k * crowd, wide = 1 + r[5] * .02 * k + (t.upper && t.n === 1 ? -.05 : 0), s = Math.sign(t.mid[0]) || 1;
      let cx = 0, cy = 0, cz = 0; for (const v of t.pts) { cx += P[v * 3]; cy += P[v * 3 + 1]; cz += P[v * 3 + 2]; } cx /= t.pts.length; cy /= t.pts.length; cz /= t.pts.length;
      for (const v of t.pts) { const q = v * 3; let x = (P[q] - cx) * wide, y = P[q + 1] - cy, z = P[q + 2] - cz; const a = x + yaw * z - roll * y, b = y + roll * x - tip * z, c = z - yaw * x + tip * y; P[q] = cx + a + (t.upper && t.n < 2 ? s * gap * (t.n ? .5 : 1) : 0); P[q + 1] = cy + b * (1 - .07 * worn) + dy + (t.upper ? .02 : -.02) * worn; P[q + 2] = cz + c + dz; } }
  }

  // ----- the shape: every point's place, arms held out as the scans stood, in centimetres -----
  function shape(W) {
    const { H, A } = D, n = H.n, P = new Float32Array(A.pos), fc = faceCoords(W, measuring(W)), bc = bodyCoords(W);
    for (let k = 0; k < fc.length; k++) {
      const w = fc[k]; if (Math.abs(w) < 1e-4) continue;
      const fine = H.chunks.find(c => c[0] === 'idF')[2][0], src = k < fine ? A.idF : A.idC, off = (k < fine ? k : k - fine) * n * 3, s = w * H.idMax[k] / (k < fine ? 32767 : 127);
      for (let i = 0; i < n * 3; i++) P[i] += src[off + i] * s;
    }
    const on = A.bsOn, m = on.length;
    for (let k = 0; k < bc.length; k++) {
      const w = bc[k]; if (Math.abs(w) < 1e-4) continue;
      const src = k < 6 ? A.bsF : A.bsC, off = (k < 6 ? k : k - 6) * m * 3, s = w * H.bsMax[k] / (k < 6 ? 32767 : 127);
      for (let i = 0; i < m; i++) { const q = on[i] * 3, r = off + i * 3; P[q] += src[r] * s; P[q + 1] += src[r + 1] * s; P[q + 2] += src[r + 2] * s; }
    }
    const eyes = H.eyes.map((e, j) => { const q = e.slice(); for (let k = 0; k < fc.length; k++) for (let a = 0; a < 4; a++) q[a] += fc[k] * A.idEye[(k * 2 + j) * 4 + a]; return q; });
    const J = H.joints.map(j => V3(...j)); J[H.boneAt.LeftEye].set(...eyes[0].slice(0, 3)); J[H.boneAt.RightEye].set(...eyes[1].slice(0, 3));
    aged(P, W); uneven(P, J, eyes, W); measured(P, J, eyes, W); covered(P, eyes); bite(P, W); stretch(P, J, eyes, W);
    return { P, J, eyes, fc, bc };
  }
  // longer or shorter legs, arms, body and neck, wider or narrower shoulders: each bone's length scaled, what it
  // carries moved along with it, and the skin along it drawn out evenly
  function stretch(P, J, eyes, W) {
    const { H, A } = D, b = W.body || {}, f = clamp(num(W.fem, 0), -1, 1), k = { legs: num(b.legs, 0) + .7, arms: num(b.arms2 ?? b.reach, 0), torso: num(b.torso, 0), neck: num(b.neck, 0) + f * .5, shoulders: num(b.shoulderWidth, 0) - Math.max(0, f) * .7, hands: num(b.hands, 0) - f * .4 };
    const S = {}, side = ['Left', 'Right'];
    for (const s of side) { S[s + 'UpLeg'] = S[s + 'Leg'] = 1 + k.legs * .05; S[s + 'Arm'] = S[s + 'ForeArm'] = 1 + k.arms * .05; S[s + 'Shoulder'] = 1 + k.shoulders * .07; }
    S.Spine = S.Spine1 = 1 + k.torso * .06; S.Neck = 1 + k.neck * .09;
    const kidOf = { Spine: 'Spine1', Spine1: 'Spine2', Neck: 'Head' }; for (const s of side) Object.assign(kidOf, { [s + 'UpLeg']: s + 'Leg', [s + 'Leg']: s + 'Foot', [s + 'Arm']: s + 'ForeArm', [s + 'ForeArm']: s + 'Hand', [s + 'Shoulder']: s + 'Arm' });
    if (Object.values(S).every(v => Math.abs(v - 1) < 1e-4)) return;
    const nb = H.bones.length, move = Array.from({ length: nb }, () => V3(0, 0, 0)), seg = Array(nb).fill(null);
    for (let i = 0; i < nb; i++) {
      const name = H.bones[i], pr = H.parent[i], base = name.replace(/Twist\d$/, '');
      if (pr >= 0) { move[i].copy(move[pr]); const pn = H.bones[pr]; if (kidOf[pn] === name && S[pn]) move[i].addScaledVector(J[i].clone().sub(J[pr]), S[pn] - 1);
        else if (/Twist/.test(name)) move[i].copy(move[pr]); }
      const kid = kidOf[base]; if (kid && S[base] && S[base] !== 1) { const a = J[H.boneAt[base]], ax = J[H.boneAt[kid]].clone().sub(a), l2 = ax.lengthSq(); seg[i] = { a: a.clone(), ax, l2, k: S[base] - 1 }; }
    }
    const si = A.si, sw = A.sw;
    for (let v = 0; v < H.n; v++) {
      let x = 0, y = 0, z = 0;
      for (let q = 0; q < 4; q++) { const w = sw[v * 4 + q]; if (!w) continue; const j = si[v * 4 + q], m = move[j], s = seg[j]; let mx = m.x, my = m.y, mz = m.z;
        if (s) { const t = clamp(((P[v * 3] - s.a.x) * s.ax.x + (P[v * 3 + 1] - s.a.y) * s.ax.y + (P[v * 3 + 2] - s.a.z) * s.ax.z) / s.l2, 0, 1) * s.k; mx += s.ax.x * t; my += s.ax.y * t; mz += s.ax.z * t; }
        x += mx * w; y += my * w; z += mz * w; }
      const sum = sw[v * 4] + sw[v * 4 + 1] + sw[v * 4 + 2] + sw[v * 4 + 3]; P[v * 3] += x / sum; P[v * 3 + 1] += y / sum; P[v * 3 + 2] += z / sum;
    }
    const h = move[H.boneAt.Head]; for (const e of eyes) { e[0] += h.x; e[1] += h.y; e[2] += h.z; }
    J.forEach((j, i) => j.add(move[i]));
  }

  // ----- the bones -----
  // The moves and gestures expect a body standing with its arms down and every bone unturned, so that is the
  // skeleton's own rest; what each bone carries was scanned with the arms held out, and is turned to that rest by the
  // bone's bind. TURN holds each bone's turn from the scan's stance to the rest.
  const frame = (dir, up) => { const a = dir.clone().normalize(), b = up.clone().addScaledVector(a, -up.dot(a)).normalize(); return new T.Matrix4().makeBasis(a, b, a.clone().cross(b)); };
  const between = (d0, u0, d1, u1) => new T.Quaternion().setFromRotationMatrix(frame(d1, u1).multiply(frame(d0, u0).transpose()));
  // a wide skirt holds the arms out a little
  const fullOf = W => { const o = W && Human.wear?.outfit(W), k = { pleats: .12, longskirt: .15, skirt: .02, dress: .03, sweater: .045, hoodie: .045, chunky: .04, shirt: .02, cardigan: .05, blazer: .035, jacket: .04, denimjacket: .045, vest: .04, coat: .05, puffer: .07, tee: .02, longsleeve: .02, polo: .02 }; return o ? Math.max(...[o.top.kind, o.bottom.kind, o.over.kind].map(n => k[n] || 0)) : 0; };
  function rest(J, W) {
    const { H } = D, full = fullOf(W), at = n => J[H.boneAt[n]], I = () => new T.Quaternion(), R = H.bones.map(I);
    for (const [s, g] of [['Left', 1], ['Right', -1]]) {
      const u = at(s + 'ForeArm').clone().sub(at(s + 'Arm')), f = at(s + 'Hand').clone().sub(at(s + 'ForeArm')), hinge = u.clone().cross(f).normalize(), X = V3(-1, 0, 0);
      const set = (re, q) => H.bones.forEach((b, i) => { if (re.test(b)) R[i].copy(q); });
      // an arm held out lifts its shoulder; let down, the shoulder settles
      set(RegExp(`^${s}Shoulder`), I().setFromAxisAngle(V3(0, 0, 1), -g * .21));
      set(RegExp(`^${s}Arm`), between(u, hinge, V3(g * (.115 + full * .8), -1, 0), X));
      set(RegExp(`^${s}ForeArm`), between(f, hinge, V3(g * (-.035 + full * .9), -1, .3), X));
      const across = at(s + 'HandIndex1').clone().sub(at(s + 'HandPinky1')), hd = at(s + 'HandMiddle1').clone().sub(at(s + 'Hand'));
      set(RegExp(`^${s}Hand`), between(hd, across, V3(g * .02, -1, .2), V3(0, 0, 1)));
      // a thumb at rest lies along the hand, just ahead of the first finger
      const tb = at(s + 'HandThumb2').clone().sub(at(s + 'HandThumb1')).applyQuaternion(R[H.boneAt[s + 'Hand']]).normalize(), way = V3(-g * .22, -1, .62).normalize(), fold = I().slerp(I().setFromUnitVectors(tb, way), .8);
      set(RegExp(`^${s}HandThumb`), fold.multiply(R[H.boneAt[s + 'Hand']]));
      const th = at(s + 'Leg').clone().sub(at(s + 'UpLeg')), sh = at(s + 'Foot').clone().sub(at(s + 'Leg'));
      set(RegExp(`^${s}UpLeg`), I().setFromUnitVectors(th.normalize(), V3(g * .045, -1, .02).normalize()));
      set(RegExp(`^${s}Leg`), I().setFromUnitVectors(sh.normalize(), V3(g * .02, -1, -.045).normalize()));
    }
    // where each bone sits at that rest: its place under its parent, turned with the parent
    const at0 = J.map(j => j.clone());
    for (let i = 1; i < J.length; i++) { const p = H.parent[i]; at0[i].copy(J[i]).sub(J[p]).applyQuaternion(R[p]).add(at0[p]); }
    // the feet back on the ground
    const drop = J[H.boneAt.LeftFoot].y - at0[H.boneAt.LeftFoot].y; for (const p of at0) p.y += drop;
    return { R, at: at0 };
  }
  const CM = .01;
  function bones(J, W) {
    const { H } = D, { R, at } = rest(J, W), list = [], inverse = [];
    for (let i = 0; i < H.bones.length; i++) {
      const b = new T.Bone(); b.name = 'mixamorig' + H.bones[i]; const p = H.parent[i];
      b.position.copy(at[i]).multiplyScalar(CM); if (p >= 0) { b.position.sub(at[p].clone().multiplyScalar(CM)); list[p].add(b); }
      list.push(b);
      // the bind: a scan point about its joint, turned to the rest (points are kept in metres)
      inverse.push(new T.Matrix4().makeRotationFromQuaternion(R[i]).multiply(new T.Matrix4().makeTranslation(-J[i].x * CM, -J[i].y * CM, -J[i].z * CM)));
    }
    return { list, inverse, R, at };
  }
  // A turn along the length of an arm or thigh is shared out along it, as skin does: the helper bones between the two
  // ends take part of their bone's twist. Worked out whenever the skeleton is about to draw, so hand posing, gestures
  // and walks all get it.
  function twisting(sk, axes) {
    const list = sk.bones.map(b => b.name.replace('mixamorig', '')), idx = n => list.indexOf(n), jobs = [];
    for (const [k, own, f] of D.H.twist) { const a = idx(D.H.bones[k]), b = idx(D.H.bones[own]); jobs.push({ bone: sk.bones[a], own: sk.bones[b], f, R: axes.R[own], Rp: axes.R[D.H.parent[own]], u: axes.u[own] }); }
    const q = new T.Quaternion(), p = new T.Quaternion(), d = new T.Quaternion(), base = T.Skeleton.prototype.update;
    const settle = () => { for (const j of jobs) {
      // the bone's turn against its parent, seen from the scan's stance: parent's skin turn undone, then this one's
      p.copy(j.Rp); d.copy(p).invert().multiply(j.own.quaternion).multiply(j.R);
      // the part of it about the bone's own length
      const s = d.x * j.u.x + d.y * j.u.y + d.z * j.u.z; let ang = 2 * Math.atan2(s, d.w); if (ang > Math.PI) ang -= 2 * Math.PI; if (ang < -Math.PI) ang += 2 * Math.PI;
      q.setFromAxisAngle(j.ru ||= j.u.clone().applyQuaternion(j.R), -ang * (1 - j.f)); j.bone.quaternion.copy(q); j.bone.updateMatrix(); j.bone.matrixWorld.multiplyMatrices(j.own.matrixWorld, j.bone.matrix);
    } };
    sk.settle = settle; sk.update = function () { settle(); base.call(this); };
    return settle;
  }

  // Cloth that goes round both legs in one piece (a skirt, the skirts of a coat) is pushed out by a leg as it swings,
  // but still hangs straight down: it moves across with the leg, and only a little of the leg's rise, until the leg is
  // so high that the cloth lies along it, as when sitting. (KIND level: a short skirt, and cloth that swings and is kept off the legs anyway, can hang level for longer; coat: open at the front, so over a lap it lies well clear)
  function hanging(sk, kind) {
    const k_ = Math.max(0, ['hangs', 'level', 'coat'].indexOf(kind)), level = k_ === 1, over = k_ === 2 ? [.058, .105] : [.026, .026], all = sk.hangs ||= []; if (all[k_]) return all[k_]; const at = n => sk.bones.findIndex(b => b.name === 'mixamorig' + n), hip = at('Hips'), legs = ['LeftUpLeg', 'RightUpLeg', 'LeftLeg', 'RightLeg'].map(at).filter(i => i >= 0), s = new T.Skeleton(sk.bones.slice(), sk.boneInverses), A = new T.Matrix4(), H = new T.Matrix4(), u = V3(0, 1, 0), base = T.Skeleton.prototype.update;
    const laps = [0, 0], back = legs.map(i => sk.boneInverses[i].clone().invert()), sm = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }; legs.forEach(i => { const b = new T.Bone(); b.matrixAutoUpdate = b.matrixWorldAutoUpdate = false; b.name = sk.bones[i].name; s.bones[i] = b; });
    s.pose = () => { sk.settle?.(); H.multiplyMatrices(sk.bones[hip].matrixWorld, sk.boneInverses[hip]); const h = H.elements, p = sk.bones[hip].parent; if (p) u.setFromMatrixColumn(p.matrixWorld, 1).normalize();
      legs.forEach((i, k) => { A.multiplyMatrices(sk.bones[i].matrixWorld, sk.boneInverses[i]); const a = A.elements, turn = Math.acos(clamp((a[4] * h[4] + a[5] * h[5] + a[6] * h[6]) / (Math.hypot(a[4], a[5], a[6]) * Math.hypot(h[4], h[5], h[6]) || 1), -1, 1)), keep = 1 - mix(.16, 1, level ? sm(.75, 1.3, turn) : sm(.38, .62, turn));
        for (let c = 0; c < 16; c += 4) { const x = a[c] - h[c], y = a[c + 1] - h[c + 1], z = a[c + 2] - h[c + 2], d = (x * u.x + y * u.y + z * u.z) * keep; a[c] -= d * u.x; a[c + 1] -= d * u.y; a[c + 2] -= d * u.z; }
        // (as far out as the leg is at that height, not as far as the part of the leg that was there when it hung)
        const out = (1 / Math.max(.6, Math.cos(turn)) - 1) * keep * (level ? 1.5 : 1), y0 = back[k].elements[13]; for (let r = 0; r < 3; r++) { const v = (a[4 + r] - h[4 + r]) * out; a[4 + r] += v; a[12 + r] -= v * y0; } 
        // (cloth over a lap lies on top of the thighs, and hangs down in front of the knees)
        if (k < 2) laps[k] = sm(.95, 1.4, turn); const lap = k < 2 ? over[0] * laps[k] : over[1] * laps[k - 2]; if (lap) for (let r = 0; r < 3; r++) a[12 + r] += a[8 + r] * lap;
        s.bones[i].matrixWorld.multiplyMatrices(A, back[k]); }); };
    s.update = function () { s.pose(); base.call(this); };
    s.body = sk; s.nth = 1 + k_; return all[k_] = s;
  }
  // a file is given one skeleton only: the cloth back on the body's own while it is written, then as it was
  function plain(root) { const l = []; root.traverse(n => { const s = n.isSkinnedMesh && n.skeleton?.body; if (s) { l.push([n, n.skeleton]); n.skeleton = s; } }); return () => { for (const [n, s] of l) n.skeleton = s; }; }

  // ----- drawn points and normals -----
  function normalsOf(P, only) {
    const { H, A } = D, N = new Float32Array(H.n * 3), idx = A.idx, of = A.of, end = only || idx.length;
    for (let i = 0; i < end; i += 3) {
      const a = of[idx[i]] * 3, b = of[idx[i + 1]] * 3, c = of[idx[i + 2]] * 3;
      const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
      N[a] += x; N[a + 1] += y; N[a + 2] += z; N[b] += x; N[b + 1] += y; N[b + 2] += z; N[c] += x; N[c + 1] += y; N[c + 2] += z;
    }
    for (let i = 0; i < N.length; i += 3) { const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1; N[i] /= l; N[i + 1] /= l; N[i + 2] /= l; }
    return N;
  }
  const spread = (src, k, scale = 1) => { const of = D.A.of, out = new Float32Array(of.length * k); for (let i = 0; i < of.length; i++) for (let a = 0; a < k; a++) out[i * k + a] = src[of[i] * k + a] * scale; return out; };
  function geometry(S) {
    const { H, A } = D, g = new T.BufferGeometry(), n = H.drawn;
    g.setAttribute('position', new T.BufferAttribute(spread(S.P, 3, CM), 3)); g.setAttribute('normal', new T.BufferAttribute(spread(S.N ||= normalsOf(S.P), 3), 3));
    const uv = new Float32Array(n * 2); for (let i = 0; i < n * 2; i++) uv[i] = A.uv[i] / 65535;
    g.setAttribute('uv', new T.BufferAttribute(uv, 2));
    const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4); for (let i = 0; i < n; i++) { const o = A.of[i] * 4, sum = A.sw[o] + A.sw[o + 1] + A.sw[o + 2] + A.sw[o + 3]; for (let a = 0; a < 4; a++) { si[i * 4 + a] = A.si[o + a]; sw[i * 4 + a] = A.sw[o + a] / sum; } }
    g.setAttribute('skinIndex', new T.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new T.BufferAttribute(sw, 4));
    return g;
  }
  const PARTS = ['face', 'body', 'mouth', 'teeth', 'tear', 'lidshade'];

  // ----- a person, built and kept by what they are -----
  const made = new Map();
  const axesOf = (J, B) => { const { H } = D; return { R: B.R, u: H.bones.map((b, i) => { const kid = H.parent.findIndex((p, k) => p === i && !/Twist/.test(H.bones[k])); return kid < 0 ? V3(0, 1, 0) : J[kid].clone().sub(J[i]).normalize(); }) }; };
  // how each bone carries what is on it from the scans' stance to standing with the arms down (hips where they were)
  function stance(J, W) { const B = bones(J, W), sk = new T.Skeleton(B.list, B.inverse), g = new T.Group(); g.add(B.list[0]); g.updateMatrixWorld(true); twisting(sk, axesOf(J, B))(); const up = new T.Matrix4().makeTranslation(0, (J[0].y - B.at[0].y) * CM, 0); return B.list.map((b, i) => up.clone().multiply(b.matrixWorld).multiply(B.inverse[i])); }
  const keyOf = W => JSON.stringify(W || {});
  function build(W) {
    const { H, A } = D, S = shape(W), B = bones(S.J, W), g = new T.Group(), all = geometry(S), kit = { S, B, W, mats: {} };
    g.name = 'Person'; g.add(B.list[0]);
    const sk = new T.Skeleton(B.list, B.inverse); kit.axes = axesOf(S.J, B);
    g.updateMatrixWorld(true);
    H.groups.forEach(([from, count], k) => {
      const geo = new T.BufferGeometry(); for (const [n, a] of Object.entries(all.attributes)) geo.setAttribute(n, a);
      geo.setIndex(new T.BufferAttribute(A.idx.subarray(from, from + count), 1));
      const m = new T.SkinnedMesh(geo, new T.MeshStandardMaterial({ color: 0xc8a898, roughness: .5 })); m.name = PARTS[k]; m.frustumCulled = false; m.bind(sk, new T.Matrix4()); m.castShadow = k < 2; m.receiveShadow = true; g.add(m);
      geo.boundingSphere = new T.Sphere(V3(0, .9, 0), 1.6); m.boundingSphere = geo.boundingSphere;
    });
    for (const f of PARTS_OF) f(g, kit);
    if (kit.lift) B.list[0].position.y += kit.lift * CM;
    twisting(sk, kit.axes)();
    Object.defineProperty(g.userData, 'human', { enumerable: false, configurable: true, value: kit });
    g.traverse(n => { if (n.isMesh) n.userData.keep = true; });
    const at = n => B.at[H.boneAt[n]].clone().multiplyScalar(CM), sh = at('LeftArm'), el = at('LeftForeArm'), hd = at('LeftHand');
    let top = 0; for (let i = 1; i < S.P.length; i += 3) top = Math.max(top, S.P[i]);
    return { group: g, tall: (top + B.at[0].y - S.J[0].y) * CM, armRest: Math.atan2(el.x - sh.x, sh.y - el.y) * 180 / Math.PI - fullOf(W) * 57, elbowRest: Math.atan2(hd.z - el.z, el.y - hd.y) * 180 / Math.PI, legs: null, human: kit };
  }
  // what else goes on them (skin, eyes, hair, clothes): each a function given the group and its kit
  const PARTS_OF = [];
  // as actors.js asks for a body: ready, or nothing yet while the file loads
  function body(W) {
    if (!D) { if (!loading) { World.pending++; load().then(() => { World.pending--; World.version++; SceneEd?.redraw?.(); if (typeof render === 'function') render(); }, e => { World.pending--; console.error(e); }); } return null; }
    const key = keyOf(W); let c = made.get(key);
    if (!c) { c = build(W || {}); c.legs = Actors.legsOf(c.group); made.set(key, c); if (made.size > 40) { const k = made.keys().next().value; made.delete(k); } }
    return c;
  }
  // after a clone: its own skeleton shares out its twists too
  function wake(g, c) { let sk = null; g.traverse(n => { if (n.isSkinnedMesh) { if (!sk) { sk = n.skeleton; twisting(sk, c.human.axes); } else n.skeleton = sk; } }); g.traverse(n => { if (n.isSkinnedMesh && n.userData.round) n.skeleton = hanging(sk, n.userData.round); }); Object.defineProperty(g.userData, 'human', { enumerable: false, configurable: true, value: c.human }); return g; }

  // ----- the face's expressions -----
  // Each is a movement of the scanned face (the usual 52 names), and any mix of them is their sum. A person keeps a
  // face of their own for as long as they are in the scene, moved each frame.
  const faces = new Map();
  // (one skin serves everyone who looks alike, so how far this one's face has moved goes in just before it is drawn)
  const creased = (n, g) => { n.onBeforeRender = (a, b, c, d, m) => { const u = m.userData.skin?.skinMoved, v = g.userData.moved; if (u && v) { u.value = Math.max(v[0], v[2] * .8); m.uniformsNeedUpdate = true; } }; };
  function own(g, id) {
    const kit = g.userData.human, key = id + '|' + (kit.key ||= keyOf(kit.W)); let f = faces.get(key);
    if (f && f.kit !== kit) { drop(f); f = null; }
    if (!f) {
      const { H, A } = D, at = {}; f = { kit, geos: {}, P: new Float32Array(kit.S.P), pos: new T.BufferAttribute(new Float32Array(H.drawn * 3), 3), nor: new T.BufferAttribute(new Float32Array(H.drawn * 3), 3), mats: {}, was: '' };
      f.pos.setUsage(T.DynamicDrawUsage); f.nor.setUsage(T.DynamicDrawUsage); faces.set(key, f); if (faces.size > 24) { const k = faces.keys().next().value; drop(faces.get(k)); faces.delete(k); }
    } else { faces.delete(key); faces.set(key, f); }
    g.traverse(n => { if (!n.isMesh) return;
      if (['face', 'body', 'mouth', 'teeth', 'lidshade'].includes(n.name)) { let q = f.geos[n.name]; if (!q) { q = f.geos[n.name] = new T.BufferGeometry(); for (const [k, a] of Object.entries(n.geometry.attributes)) q.setAttribute(k, k === 'position' ? f.pos : k === 'normal' ? f.nor : a); q.setIndex(n.geometry.index); q.boundingSphere = n.geometry.boundingSphere; } n.geometry = q; if (n.name === 'face') creased(n, g); }
      const roots = n.userData.shorts && kit[n.userData.shorts]?.userData; if (roots?.roots) { let m = f.mats[n.name]; if (!m) { m = f.mats[n.name] = Human.hair.ownMoves(kit[n.userData.shorts].material); } n.material = m; } });
    return f;
  }
  function drop(f) { for (const q of Object.values(f.geos)) q.dispose(); for (const m of Object.values(f.mats)) { m.userData.hair.hairMove.value.dispose(); m.dispose(); } }
  const q0 = new T.Quaternion(), va = new T.Vector3(), vb = new T.Vector3(), vc = new T.Vector3();
  function express(g, id, w) {
    const kit = g.userData.human; if (!kit) return; Human.wear?.sleeves?.(g); const f = own(g, id), two = n => ((w[n + '_L'] || 0) + (w[n + '_R'] || 0)) / 2, moved = g.userData.moved = [clamp((two('mouthSmile') - .12) / .7, 0, 1.2), clamp((two('browInnerUp') + two('browOuterUp')) / 1.5, 0, 1.2), clamp((two('eyeSquint') + .6 * two('cheekRaiser') - .1) / .7, 0, 1)], { H, A } = D, S = kit.S, key = JSON.stringify(Object.entries(w).filter(([, v]) => Math.abs(v) > .002).map(([k, v]) => [k, Math.round(v * 500)])); if (f.was === key) return; f.was = key;
    const P = f.P; P.set(S.P); let any = false;
    for (const [n, v] of Object.entries(w)) { const e = H.exAt[n]; if (!e || Math.abs(v) < .002) continue; any = true; const s = v * e.max / 32767; for (let i = e.from, end = e.from + e.n; i < end; i++) { const q = A.exI[i] * 3; P[q] += A.exD[i * 3] * s; P[q + 1] += A.exD[i * 3 + 1] * s; P[q + 2] += A.exD[i * 3 + 2] * s; } }
    // lids slide over the ball rather than through it
    for (let j = 0; j < 2; j++) { const [ex, ey, ez, r0] = S.eyes[j], r = r0 * 1.012 + .035, cz = ez - .12, lid = kit.lids?.[j] || ((kit.lids ||= [])[j] = (() => { const l = []; for (let i = 0; i < H.groups[0][1]; i++) { const q = A.of[A.idx[i]]; l.push(q); } const near = [...new Set(l)].filter(q => Math.hypot(S.P[q * 3] - ex, S.P[q * 3 + 1] - ey, S.P[q * 3 + 2] - cz) < r + .55 && S.P[q * 3 + 2] > cz - .6); return near; })()); if (any) for (const q of lid) { const x = P[q * 3] - ex, y = P[q * 3 + 1] - ey, z = P[q * 3 + 2] - cz, d = Math.hypot(x, y, z), bulge = .2 * Math.exp(-((Math.hypot(x, y) / .78) ** 4)), e = clamp((Math.acos(clamp(z / d, -1, 1)) - 1.02) / .55, 0, 1), want = r * (1 - .17 * e * e * (3 - 2 * e)) + bulge * .8; if (d < want && z > 0) { const k = want / d; P[q * 3] = ex + x * k; P[q * 3 + 1] = ey + y * k; P[q * 3 + 2] = cz + z * k; } } }
    const N = any ? normalsOf(P) : S.N, of = A.of, p = f.pos.array, m = f.nor.array; for (let i = 0; i < of.length; i++) { const q = of[i] * 3, o = i * 3; p[o] = P[q] * CM; p[o + 1] = P[q + 1] * CM; p[o + 2] = P[q + 2] * CM; m[o] = N[q]; m[o + 1] = N[q + 1]; m[o + 2] = N[q + 2]; } f.pos.needsUpdate = f.nor.needsUpdate = true;
    // brows, lashes and beard go with the skin they grow from
    for (const [name, mat] of Object.entries(f.mats)) { const mesh = kit[name.toLowerCase()], roots = mesh.userData.roots, tex = mat.userData.hair.hairMove.value, d = tex.image.data, tip = mesh.userData.tips;
      roots.forEach((r, i) => { const o = i * 8; va.set(0, 0, 0); for (let a = 0; a < 3; a++) d[o + a] = (P[r.a * 3 + a] - S.P[r.a * 3 + a]) * r.w + (P[r.b * 3 + a] - S.P[r.b * 3 + a]) * r.u + (P[r.c * 3 + a] - S.P[r.c * 3 + a]) * r.v;
        vb.set(S.N[r.a * 3], S.N[r.a * 3 + 1], S.N[r.a * 3 + 2]).normalize(); vc.set(N[r.a * 3], N[r.a * 3 + 1], N[r.a * 3 + 2]).normalize(); q0.setFromUnitVectors(vb, vc); va.fromArray(tip, i * 3); vb.copy(va).applyQuaternion(q0).sub(va); d[o + 4] = d[o] + vb.x; d[o + 5] = d[o + 1] + vb.y; d[o + 6] = d[o + 2] + vb.z; }); tex.needsUpdate = true; }
  }

  return { load, measures, measuring, NORM, teeth, body, wake, plain, build, shape, stance, get data() { return D; }, PARTS_OF, ALSO, unpack, express, CM, dice, normalsOf, spread, clamp, mix, num, V3, keyOf, made };
})();
