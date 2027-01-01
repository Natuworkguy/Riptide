// ---------- cloth that moves ----------
// A made person's clothes are fitted to them as they stand (humanwear.js). Here the loose ones are let go: each piece
// is a net of points held together along its threads, carried by the body, swinging behind it, falling the way down
// is and lying on the skin, the arms and the legs. Steps are a sixtieth of a second on the scene's own clock, and a
// jump to another moment runs up to it first, so playing it and exporting it step the same way.
if (typeof Human !== 'undefined' && Human) (() => {
  const T = window.RiptideThree, { clamp, num } = Human, CM = Human.CM, DT = 1 / 60, RUN_UP = 48;
  // how firmly each piece is drawn back to where it was fitted (a second's pull), how soon the air stops it, how far it may go in cm, how well it keeps its folds
  const LOOSE = {
    tee: [70, 2.2, 7], longsleeve: [80, 2.2, 7], shirt: [80, 2, 7], polo: [90, 2.2, 6], sweater: [90, 3, 7], chunky: [110, 3.2, 6], offshoulder: [100, 3.2, 7], hoodie: [110, 3, 6], tank: [130, 2.4, 5],
    jacket: [60, 2.4, 9], blazer: [70, 2.2, 8], cardigan: [36, 2.6, 12], denimjacket: [130, 2.4, 6], vest: [120, 3, 6], coat: [130, 2.4, 9, .4], puffer: [150, 3, 5],
    trousers: [130, 2.4, 6], joggers: [120, 2.4, 5], shorts: [90, 2, 6], skirt: [110, 2, 9, .4], longskirt: [60, 2, 13, .5], pleats: [120, 2.2, 10, .75], dress: [60, 2, 13],
  };
  const states = new Map(), m4 = new T.Matrix4(), v3 = new T.Vector3(), v4 = new T.Vector3(), q4 = new T.Quaternion();
  const add = (o, M, si, sw, i) => { i *= 4; let q = sw[i], b = si[i] * 12, o0 = M[b] * q, o1 = M[b + 1] * q, o2 = M[b + 2] * q, o3 = M[b + 3] * q, o4 = M[b + 4] * q, o5 = M[b + 5] * q, o6 = M[b + 6] * q, o7 = M[b + 7] * q, o8 = M[b + 8] * q, o9 = M[b + 9] * q, o10 = M[b + 10] * q, o11 = M[b + 11] * q;
    for (let k = 1; k < 4; k++) { q = sw[i + k]; if (q === 0) continue; b = si[i + k] * 12; o0 += M[b] * q; o1 += M[b + 1] * q; o2 += M[b + 2] * q; o3 += M[b + 3] * q; o4 += M[b + 4] * q; o5 += M[b + 5] * q; o6 += M[b + 6] * q; o7 += M[b + 7] * q; o8 += M[b + 8] * q; o9 += M[b + 9] * q; o10 += M[b + 10] * q; o11 += M[b + 11] * q; }
    o[0] = o0; o[1] = o1; o[2] = o2; o[3] = o3; o[4] = o4; o[5] = o5; o[6] = o6; o[7] = o7; o[8] = o8; o[9] = o9; o[10] = o10; o[11] = o11; return o; };
  const B12 = new Float64Array(12);
  // the bones as they stand now, in the world: twelve numbers each, a point at a time in metres
  function bonesOf(g, at) {
    let sk = null; g.traverse(n => { if (!sk && n.isSkinnedMesh) sk = n.skeleton; }); let top = g; while (top.parent) top = top.parent; top.updateMatrixWorld(true);
    const all = [...sk.bones]; for (const s of [sk.hangs?.[0], sk.hangs?.[1], sk.hangs?.[2]]) { s?.pose(); all.push(...(s || sk).bones); } const many = sk.bones.length, M = new Float64Array(all.length * 12); // (after them the same bones as cloth round both legs has them)
    all.forEach((b, i) => { m4.multiplyMatrices(b.matrixWorld, sk.boneInverses[i % many]); if (at) m4.premultiply(at); const e = m4.elements, o = i * 12; for (let c = 0; c < 4; c++) for (let r = 0; r < 3; r++) M[o + c * 3 + r] = e[c * 4 + r]; }); return M;
  }
  const armsOf = g => { Human.wear.sleeves(g); const l = []; g.traverse(n => { if (n.userData.sleeves) l.push(n); }); return l[0] ? [l[0].morphTargetInfluences[0], l[0].morphTargetInfluences[1]] : [0, 0]; };

  // the net of one piece: what never changes while the person is the same
  function net(mesh, kit, still) {
    const f = mesh.geometry.userData.fit, w = f.w, L = LOOSE[f.name] || [200, 3, 0]; if (w.lift) return null;
    const n = w.n, near = Human.wear.joined(w), { sheet, onto } = Human.wear.sewn(w);
    const at = new Int32Array(n).fill(-1), id = []; for (let i = 0; i < n; i++) if (sheet[i]) { at[i] = id.length; id.push(i); } const m = id.length;
    const more = mesh.userData.round && mesh.skeleton?.nth ? mesh.skeleton.bones.length * mesh.skeleton.nth : 0, [SI, SW] = f.over ? w.overs : [w.si, w.sw], own_ = more ? SI.map(v => v + more) : SI;
    const X = new Float32Array(m * 3), out = f.out ? [new Float32Array(m * 3), new Float32Array(m * 3)] : null, si = new Uint16Array(m * 4), sw = new Float32Array(m * 4), geo = mesh.geometry;
    id.forEach((i, j) => { for (let a = 0; a < 3; a++) { X[j * 3 + a] = f.X[i * 3 + a] * CM; if (out) for (let s = 0; s < 2; s++) out[s][j * 3 + a] = f.sides[s][0][i * 3 + a]; } for (let a = 0; a < 4; a++) { si[j * 4 + a] = own_[i * 4 + a]; sw[j * 4 + a] = SW[i * 4 + a]; } });
    const Y = new Float32Array(m * 3), bump = new Int32Array(m).fill(-1), seen = new Set(); let bumps = 0; id.forEach((i, j) => { for (let a = 0; a < 3; a++) Y[j * 3 + a] = f.N[i * 3 + a]; const k = [0, 1, 2].map(a => Math.round(f.X[i * 3 + a] / 1.5)).join(); if (!f.skip?.[i] && !seen.has(k)) { seen.add(k); bump[j] = bumps++; } });
    // as it hangs when they stand: its lengths, and how it holds itself up
    const S0 = new Float64Array((still.length + more) * 12); still.forEach((b, i) => { for (let c = 0; c < 4; c++) for (let r = 0; r < 3; r++) S0[i * 12 + c * 3 + r] = S0[(i + more) * 12 + c * 3 + r] = b.elements[c * 4 + r]; });
    const R = new Float32Array(m * 3); for (let j = 0; j < m; j++) { const o = add(B12, S0, si, sw, j), x = X[j * 3], y = X[j * 3 + 1], z = X[j * 3 + 2]; for (let r = 0; r < 3; r++) R[j * 3 + r] = o[r] * x + o[3 + r] * y + o[6 + r] * z + o[9 + r]; }
    const down = new Float32Array(m * 3); for (let j = 0; j < m; j++) { const o = add(B12, S0, si, sw, j), l = Math.hypot(o[1], o[4], o[7]) || 1; down[j * 3] = o[1] / l; down[j * 3 + 1] = o[4] / l; down[j * 3 + 2] = o[7] / l; }
    const len = (a, b) => Math.hypot(R[a * 3] - R[b * 3], R[a * 3 + 1] - R[b * 3 + 1], R[a * 3 + 2] - R[b * 3 + 2]);
    const E = []; for (const e of near) { const a = at[Math.floor(e / 65536)], b = at[e % 65536]; if (a >= 0 && b >= 0) E.push(a, b); }
    const opp = new Map(), bend = []; for (let i = 0; i < w.idx.length; i += 3) { const t = [0, 1, 2].map(e => at[w.own[w.idx[i + e]]]); if (t.some(q => q < 0) || t[0] === t[1] || t[1] === t[2] || t[0] === t[2]) continue; for (let e = 0; e < 3; e++) { const a = t[e], b = t[(e + 1) % 3], c = t[(e + 2) % 3], k = Math.min(a, b) * 65536 + Math.max(a, b), q = opp.get(k); if (q == null) opp.set(k, c); else if (q !== c) bend.push(c, q); } }
    let edge = Uint16Array.from(E), fold = Uint16Array.from(bend), eL = new Float32Array(E.length / 2), fL = new Float32Array(bend.length / 2), eK, fK; for (let i = 0; i < eL.length; i++) eL[i] = len(E[i * 2], E[i * 2 + 1]); for (let i = 0; i < fL.length; i++) fL[i] = len(bend[i * 2], bend[i * 2 + 1]);
    // a sleeve is cut for an arm held out, so there its threads have the lengths they have then
    const wide = (l, L) => { if (!out) return null; const W = L.slice(), at = (j, s, a) => X[j * 3 + a] + out[s][j * 3 + a]; for (let i = 0; i < L.length; i++) { const p = l[i * 2], q = l[i * 2 + 1], s = X[p * 3] > 0 ? 0 : 1; W[i] = Math.hypot(...[0, 1, 2].map(a => at(p, s, a) - at(q, s, a))) || L[i]; } return W; };
    // held at the neck and shoulders, at a waistband and at ribbed cuffs, and wherever something lies over it
    const pull = new Float32Array(m), reach = new Float32Array(m), held = new Float32Array(m), along = new Float32Array(m), C0 = f.cut, ends = Human.wear.ends(f.name), low = !!Human.wear.WEARS.bottom[f.name]; let high = -1e9; for (const i of id) high = Math.max(high, C0[i * 3 + 1]);
    const ribs = /sweater|chunky|offshoulder|hoodie|jacket|turtleneck|shirt|coat|puffer/.test(f.name), on = Human.wear.onArm;
    id.forEach((i, j) => { const x = Math.abs(C0[i * 3]), y = C0[i * 3 + 1], arm = on(C0[i * 3], y) && y > 84, s = arm ? Human.wear.along(C0[i * 3], y, C0[i * 3 + 2]) : 0; let h = 0;
      if (low) h = clamp((y - (high - 6)) / 3.5, 0, 1); else { h = clamp((y - 131) / 7, 0, 1); if (arm) h = Math.max(clamp((9 - s) / 7, 0, 1) * clamp((y - 126) / 8, 0, 1), ribs ? .8 * clamp((s - (ends.sleeve - 5)) / 3, 0, 1) : 0); }
      if (f.hide?.[i]) h = 1; held[j] = h; pull[j] = L[0]; reach[j] = L[2] * CM;
      // a tailored piece keeps its shape over the chest and back, its lapels and its closed front; the skirt of it and the sleeves are free
      if (!arm && /^(coat|blazer|jacket|denimjacket|puffer)$/.test(f.name)) { const k = clamp((y - 88) / 14, 0, 1); pull[j] += (900 - L[0]) * k * k; reach[j] += (1.2 * CM - reach[j]) * k; }
      // and its sleeves keep their own shape round a bent elbow
      if (arm && /^(coat|blazer|jacket|denimjacket|puffer)$/.test(f.name)) { pull[j] = Math.max(pull[j], 420); reach[j] = Math.min(reach[j], 2 * CM); }
      if (arm && /^(sweater|chunky|offshoulder|hoodie|cardigan)$/.test(f.name)) { pull[j] = Math.max(pull[j], 300); reach[j] = Math.min(reach[j], 2.5 * CM); }
      // cloth that hangs about the legs is taken along by them, more so the nearer it is to the hips
      along[j] = !arm && DOES.test(f.name) ? 4 + 8 * clamp((y - 55) / 35, 0, 1) : 1.2; });
    // the rest goes with it: the turned-in rims, and collars, buttons and pockets, each with the cloth it lies on
    // a thread between two held points needs no work; of one between a held point and a free one only the free end moves
    const sort = (l, L) => { const keep = []; for (let i = 0; i < L.length; i++) if (held[l[i * 2]] <= .98 || held[l[i * 2 + 1]] <= .98) keep.push(i); const o = new Uint16Array(keep.length * 2), n = new Float32Array(keep.length), K = new Float32Array(keep.length * 2); keep.forEach((k, i) => { o[i * 2] = l[k * 2]; o[i * 2 + 1] = l[k * 2 + 1]; n[i] = L[k]; const a = held[l[k * 2]] > .98 ? 0 : 1, b = held[l[k * 2 + 1]] > .98 ? 0 : 1; K[i * 2] = a / (a + b); K[i * 2 + 1] = b / (a + b); }); return [o, n, K]; };
    [edge, eL, eK] = sort(edge, eL); [fold, fL, fK] = sort(fold, fL); const eW = wide(edge, eL), fW = wide(fold, fL);
    const rest = onto.map(([i, l, W]) => [i, l.map(q => at[q]), W]), by = new Map(rest.map(r => [r[0], r])); for (let i = 0; i < n; i++) if (w.own[i] !== i) { const o = w.own[i]; if (at[o] >= 0) rest.push([i, [at[o]], [1]]); else if (by.has(o)) rest.push([i, by.get(o)[1], by.get(o)[2]]); }
    return { mesh: mesh.name, f, w, wsi: own_, wsw: SW, id: Int32Array.from(id), m, X, Y, bump, bumps, out, si, sw, R, S0, down, edge, eL, eK, fold, fL, fK, eW, fW, pull, held, along, rest, air: L[1], reach, keep: L[3] || .22, geo, even: /coat|jacket|blazer|puffer|cardigan|sweater|chunky|offshoulder|hoodie/.test(f.name) ? 6 : f.name === 'pleats' ? 1 : 3, low, fixed: !LOOSE[f.name], loose: DOES.test(f.name) ? id.map((i, j) => j).filter(j => { const i = id[j]; return held[j] < .98 && C0[i * 3 + 1] < 96 && !(on(C0[i * 3], C0[i * 3 + 1]) && C0[i * 3 + 1] > 84); }) : [] };
  }
  // what lies under another piece has no room to billow
  function under(u, c) { const size = 3 * CM, cell = new Set(), key = (x, y, z) => (Math.floor(x / size) + 512) * 1048576 + (Math.floor(y / size) + 512) * 1024 + Math.floor(z / size) + 512; for (let j = 0; j < c.m; j++) cell.add(key(c.R[j * 3], c.R[j * 3 + 1], c.R[j * 3 + 2]));
    for (let j = 0; j < u.m; j++) { let n = 0; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let d = -1; d <= 1; d++) if (cell.has(key(u.R[j * 3] + a * size, u.R[j * 3 + 1] + b * size, u.R[j * 3 + 2] + d * size))) n++; if (n > 5) { u.pull[j] = Math.max(u.pull[j], 420); u.reach[j] = Math.min(u.reach[j], 1.2 * CM); } } }
  // the body it lies on: points a couple of centimetres apart, each with the way the skin faces
  function skin(kit) {
    const { A } = Human.data, P = kit.S.P, N = kit.S.N, seen = new Set(), id = []; for (let i = 0; i < P.length / 3; i++) { const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2]; if (y > 147 || y < 4) continue; const k = `${Math.round(x / 2.1)},${Math.round(y / 2.4)},${Math.round(z / 2.1)}`; if (seen.has(k)) continue; seen.add(k); id.push(i); }
    const n = id.length, X = new Float32Array(n * 3), Y = new Float32Array(n * 3), si = new Uint16Array(n * 4), sw = new Float32Array(n * 4); id.forEach((i, j) => { const l = Math.hypot(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]) || 1; let s = 0; for (let a = 0; a < 4; a++) s += A.sw[i * 4 + a]; for (let a = 0; a < 3; a++) { X[j * 3 + a] = P[i * 3 + a] * CM; Y[j * 3 + a] = N[i * 3 + a] / l; } for (let a = 0; a < 4; a++) { si[j * 4 + a] = A.si[i * 4 + a]; sw[j * 4 + a] = A.sw[i * 4 + a] / s; } });
    const arm = new Uint8Array(n); id.forEach((i, j) => { const x = P[i * 3], y = P[i * 3 + 1]; if (Human.wear.onArm(x, y) && y > 60 && Human.wear.along(x, y, P[i * 3 + 2]) > 16) arm[j] = 1; });
    return { n, X, Y, si, sw, arm };
  }
  function skinAt(K, M, P, N) { for (let j = 0; j < K.n; j++) { const o = add(B12, M, K.si, K.sw, j), q = j * 3, x = K.X[q], y = K.X[q + 1], z = K.X[q + 2], a = K.Y[q], b = K.Y[q + 1], c = K.Y[q + 2]; let l = 0; for (let r = 0; r < 3; r++) { P[q + r] = o[r] * x + o[3 + r] * y + o[6 + r] * z + o[9 + r]; N[q + r] = o[r] * a + o[3 + r] * b + o[6 + r] * c; l += N[q + r] ** 2; } l = Math.sqrt(l) || 1; for (let r = 0; r < 3; r++) N[q + r] /= l; } }
  // what a piece can lie on: the skin, and the cloth worn under it, all in one list looked up by place
  const CELL = 5.5 * CM, H = 8192, hashAt = (x, y, z) => ((Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) >>> 0) % H;
  const first = new Int32Array(H); let next = new Int32Array(16384);
  function table(P, n, skip) { if (next.length < n) next = new Int32Array(n); first.fill(-1); for (let j = 0; j < n; j++) { if (skip?.[j]) continue; const h = hashAt(Math.floor(P[j * 3] / CELL), Math.floor(P[j * 3 + 1] / CELL), Math.floor(P[j * 3 + 2] / CELL)); next[j] = first[h]; first[h] = j; } }
  function nearestSkin(P, x, y, z) { const X = Math.floor(x / CELL), Y = Math.floor(y / CELL), Z = Math.floor(z / CELL); let b = -1, d = CELL * CELL; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) for (let q = first[hashAt(X + i, Y + j, Z + k)]; q >= 0; q = next[q]) { const o = q * 3, e = (P[o] - x) ** 2 + (P[o + 1] - y) ** 2 + (P[o + 2] - z) ** 2; if (e < d) { d = e; b = q; } } return b; }

  // each place's eight nearest, so a point can go on from what it lay on a moment ago rather than look everywhere
  const NEAR = 8;
  function web(P, n) { const W = new Int32Array(n * NEAR).fill(-1), best = [], d = []; table(P, n); for (let j = 0; j < n; j++) { best.length = d.length = 0; const x = P[j * 3], y = P[j * 3 + 1], z = P[j * 3 + 2], X = Math.floor(x / CELL), Y = Math.floor(y / CELL), Z = Math.floor(z / CELL); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) for (let q = first[hashAt(X + a, Y + b, Z + c)]; q >= 0; q = next[q]) { if (q === j) continue; const e = (P[q * 3] - x) ** 2 + (P[q * 3 + 1] - y) ** 2 + (P[q * 3 + 2] - z) ** 2; let k = d.length; if (k === NEAR && e >= d[k - 1]) continue; while (k > 0 && d[k - 1] > e) k--; if (best[k] === q) continue; d.splice(k, 0, e); best.splice(k, 0, q); if (d.length > NEAR) { d.pop(); best.pop(); } } for (let k = 0; k < best.length; k++) W[j * NEAR + k] = best[k]; } return W; }
  function walk(P, W, b, x, y, z, most, skip) { let o = b * 3, d = (P[o] - x) ** 2 + (P[o + 1] - y) ** 2 + (P[o + 2] - z) ** 2; for (let go = 0; go < 6; go++) { let to = -1; for (let k = b * NEAR, end = k + NEAR; k < end; k++) { const q = W[k]; if (q < 0) break; if (q >= most || skip?.[q]) continue; o = q * 3; const e = (P[o] - x) ** 2 + (P[o + 1] - y) ** 2 + (P[o + 2] - z) ** 2; if (e < d) { d = e; to = q; } } if (to < 0) break; b = to; } return d > CELL * CELL ? -1 : b; }

  // where the body would carry each point, and which way down is for cloth that already holds itself up standing
  function carry(c, M, arms, A, G) { const { m, X, Y, bump, from, out, si, sw, down } = c, N = c.S.N, o = B12, a0 = arms[0], a1 = arms[1], bent = out && (a0 || a1); for (let j = 0; j < m; j++) { add(o, M, si, sw, j); const q = j * 3; let x = X[q], y = X[q + 1], z = X[q + 2]; if (bent) { x += out[0][q] * a0 + out[1][q] * a1; y += out[0][q + 1] * a0 + out[1][q + 1] * a1; z += out[0][q + 2] * a0 + out[1][q + 2] * a1; }
      A[q] = o[0] * x + o[3] * y + o[6] * z + o[9]; A[q + 1] = o[1] * x + o[4] * y + o[7] * z + o[10]; A[q + 2] = o[2] * x + o[5] * y + o[8] * z + o[11];
      // down as the standing person has it, turned with the body
      x = down[q]; y = down[q + 1]; z = down[q + 2]; G[q] = -(o[0] * x + o[3] * y + o[6] * z); G[q + 1] = -(o[1] * x + o[4] * y + o[7] * z); G[q + 2] = -(o[2] * x + o[5] * y + o[8] * z);
      if (bump[j] >= 0) { const t = (from + bump[j]) * 3; x = Y[q]; y = Y[q + 1]; z = Y[q + 2]; const u = o[0] * x + o[3] * y + o[6] * z, v = o[1] * x + o[4] * y + o[7] * z, w = o[2] * x + o[5] * y + o[8] * z, l = 1 / (Math.sqrt(u * u + v * v + w * w) || 1); N[t] = u * l; N[t + 1] = v * l; N[t + 2] = w * l; } } }

  // the list as it stands: S has the skin first, then each piece's own points after it, in the order they are worn
  function faces(c) { const { m, bump, from, S, Q } = c, P = S.P; for (let j = 0; j < m; j++) if (bump[j] >= 0) { const q = j * 3, t = (from + bump[j]) * 3; P[t] = Q[q]; P[t + 1] = Q[q + 1]; P[t + 2] = Q[q + 2]; } }
  // what C can't touch, as something worn lies over it already (and a skirt lets the hands by)
  function beneath(s, c) { const { P } = s.on, off = new Uint8Array(c.from), size = 1.8 * CM, key = (x, y, z) => (Math.floor(x / size) + 1024) * 4194304 + (Math.floor(y / size) + 1024) * 2048 + Math.floor(z / size) + 1024; if (c.low) off.set(s.skin.arm);
    for (const u of s.nets) { if (u === c) break; const cell = new Set(); for (let j = u.from; j < u.from + u.bumps; j++) cell.add(key(P[j * 3], P[j * 3 + 1], P[j * 3 + 2])); for (let j = 0; j < u.from; j++) { if (off[j]) continue; let n = 0; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let d = -1; d <= 1; d++) if (cell.has(key(P[j * 3] + a * size, P[j * 3 + 1] + b * size, P[j * 3 + 2] + d * size))) n++; if (n > 1) off[j] = 1; } } return off; }
  function start(s, M, arms) {
    const S = s.on; if (!S.ready) { // how close each lies to what is under it when they stand
      skinAt(s.skin, s.nets[0].S0, S.P, S.N); for (const c of s.nets) { c.S = S; for (const k of ['A', 'G', 'B', 'V']) c[k] = new Float32Array(c.m * 3); carry(c, c.S0, [0, 0], c.A, c.G); c.Q = c.R.slice(); c.skip = beneath(s, c); table(S.P, c.from, c.skip); c.gap = new Float32Array(c.m); for (let j = 0; j < c.m; j++) { const q = j * 3, b = nearestSkin(S.P, c.R[q], c.R[q + 1], c.R[q + 2]) * 3; let h = .5 * CM; if (b >= 0) h = (c.R[q] - S.P[b]) * S.N[b] + (c.R[q + 1] - S.P[b + 1]) * S.N[b + 1] + (c.R[q + 2] - S.P[b + 2]) * S.N[b + 2]; c.gap[j] = b >= s.skin.n * 3 ? clamp(h, .5 * CM, .8 * CM) : clamp(h, -.3 * CM, .6 * CM); } faces(c);
        // a skirt keeps close where the hands hang beside it, so it never swings out over them
        if (c.low) { const { arm, n } = s.skin; for (let j = 0; j < c.m; j++) { const q = j * 3; let d = 1; for (let k = 0; k < n; k++) if (arm[k]) d = Math.min(d, (c.R[q] - S.P[k * 3]) ** 2 + (c.R[q + 1] - S.P[k * 3 + 1]) ** 2 + (c.R[q + 2] - S.P[k * 3 + 2]) ** 2); const f = clamp((14 * CM - Math.sqrt(d)) / (8 * CM), 0, 1); if (f > 0) { c.reach[j] += (Math.min(c.reach[j], 1.5 * CM) - c.reach[j]) * f; c.pull[j] += (Math.max(c.pull[j], 400) - c.pull[j]) * f; } } } } S.web = web(S.P, S.P.length / 3); S.ready = true; }
    skinAt(s.skin, M, S.P, S.N); for (const c of s.nets) { c.V.fill(0); c.hit = new Int32Array(c.m).fill(-1); c.turn = -2; carry(c, M, arms, c.A, c.G); c.Q = c.A.slice(); if (c.loose.length) clear(c, M); faces(c); }
  }
  // Each leg as a solid thing, for what hangs about it: how far out it reaches, all round and all the way down, with what it wears.
  // A point can be found in the middle of a thigh, too deep for the skin nearby to tell, and is brought out the way it came in
  const ALONG = 14, ROUND = 24, LEGS = [['LeftUpLeg', 'LeftLeg'], ['LeftLeg', 'LeftFoot'], ['RightUpLeg', 'RightLeg'], ['RightLeg', 'RightFoot']];
  function legs(kit, sk, nets) {
    const at = Human.data.H.boneAt, J = kit.S.J; return LEGS.map(([a, b]) => { if (at[a] == null || at[b] == null) return null; const A = J[at[a]].clone().multiplyScalar(CM), L = J[at[b]].clone().multiplyScalar(CM).sub(A), l = L.length(); L.divideScalar(l);
      const U = new T.Vector3(0, 0, 1).addScaledVector(L, -L.z).normalize(), V = new T.Vector3().crossVectors(L, U), far = new Float32Array(ALONG * ROUND), side = Math.sign(A.x) || 1, o = { bone: at[a], A, L, U, V, l, far, thigh: /Up/.test(a) };
      const put = X => { for (let q = 0; q < X.length; q += 3) { if (X[q] * side < 0) continue; const x = X[q] - A.x, y = X[q + 1] - A.y, z = X[q + 2] - A.z, t = (x * L.x + y * L.y + z * L.z) / l; if (t < 0 || t > 1) continue; const u = x * U.x + y * U.y + z * U.z, v = x * V.x + y * V.y + z * V.z, r = Math.hypot(u, v); if (r > .24) continue; const k = Math.min(ALONG - 1, Math.floor(t * ALONG)) * ROUND + Math.floor((Math.atan2(v, u) / Math.PI / 2 + 1) * ROUND) % ROUND; far[k] = Math.max(far[k], r); } };
      const skin = sk.X.filter((v, i) => !sk.arm[Math.floor(i / 3)]); put(skin); for (const c of nets) if (/^(trousers|joggers|shorts)$/.test(c.f.name)) put(c.X);
      for (let pass = 0; pass < 6; pass++) { const f = far.slice(); for (let i = 0; i < ALONG; i++) for (let j = 0; j < ROUND; j++) { const k = i * ROUND + j; if (f[k]) continue; let s = 0, n = 0; for (const [a, b] of [[0, 1], [0, ROUND - 1], [1, 0], [-1, 0]]) { const q = i + a; if (q < 0 || q >= ALONG) continue; const v = f[q * ROUND + (j + b) % ROUND]; if (v) { s += v; n++; } } if (n) far[k] = s / n; } }
      for (let pass = 0; pass < 3; pass++) { const f = far.slice(); for (let i = 0; i < ALONG; i++) for (let j = 0; j < ROUND; j++) { const k = i * ROUND + j, q = f[i * ROUND + (j + 1) % ROUND] + f[i * ROUND + (j + ROUND - 1) % ROUND] + f[Math.max(0, i - 1) * ROUND + j] + f[Math.min(ALONG - 1, i + 1) * ROUND + j]; far[k] = f[k] * .4 + q * .15; } }
      return o; }).filter(Boolean);
  }
  const DOES = /^(coat|skirt|longskirt|pleats|dress)$/;
  function clear(c, M, was) { const { Q, X, loose } = c; for (const g of c.S.legs) { const e = g.bone * 12, a = M[e], b = M[e + 1], d = M[e + 2], f = M[e + 3], h = M[e + 4], k = M[e + 5], p = M[e + 6], w = M[e + 7], r = M[e + 8], { A, L, U, V, l, far } = g;
      for (let i = 0; i < loose.length; i++) { const q = loose[i] * 3, x = Q[q] - M[e + 9], y = Q[q + 1] - M[e + 10], z = Q[q + 2] - M[e + 11], X_ = a * x + b * y + d * z - A.x, Y_ = f * x + h * y + k * z - A.y, Z_ = p * x + w * y + r * z - A.z, t = (X_ * L.x + Y_ * L.y + Z_ * L.z) / l; if (t < (g.thigh ? .1 : 0) || t >= 1) continue;
        let u = X_ * U.x + Y_ * U.y + Z_ * U.z, v = X_ * V.x + Y_ * V.y + Z_ * V.z; const o = Math.hypot(u, v); if (o > .2) continue; if (o < .03) { const x0 = X[q] - A.x, z0 = X[q + 2] - A.z, y0 = X[q + 1] - A.y; u = x0 * U.x + y0 * U.y + z0 * U.z; v = x0 * V.x + y0 * V.y + z0 * V.z; }
        const m = Math.hypot(u, v) || 1, s = (Math.atan2(v, u) / Math.PI / 2 + 1) * ROUND - .5, j = Math.floor(s), fs = s - j, T_ = clamp(t * ALONG - .5, 0, ALONG - 1.001), i0 = Math.floor(T_), ft = T_ - i0, R = (i, j) => far[i * ROUND + (j + ROUND) % ROUND], out = (R(i0, j) * (1 - fs) + R(i0, j + 1) * fs) * (1 - ft) + (R(i0 + 1, j) * (1 - fs) + R(i0 + 1, j + 1) * fs) * ft + (was ? .5 : 1.0) * CM, go = (out - o) * (g.thigh ? clamp((t - .1) / .15, 0, 1) : 1); if (go <= 0 || !(go < .25)) continue;
        u *= go / m; v *= go / m; const gx = U.x * u + V.x * v, gy = U.y * u + V.y * v, gz = U.z * u + V.z * v, wx = a * gx + f * gy + p * gz, wy = b * gx + h * gy + w * gz, wz = d * gx + k * gy + r * gz; Q[q] += wx; Q[q + 1] += wy; Q[q + 2] += wz; if (was) { was[q] += wx * .8; was[q + 1] += wy * .8; was[q + 2] += wz * .8; } } } }
  function lengths(c, arms) { if (!c.eW || !arms[0] && !arms[1]) return [c.eL, c.fL]; const key = arms.map(a => Math.round(a * 50)).join(); if (c.bent !== key) { c.bent = key; c.now = [[c.eL, c.eW, c.edge], [c.fL, c.fW, c.fold]].map(([L, W, l]) => L.map((v, i) => v + (W[i] - v) * arms[c.X[l[i * 2] * 3] > 0 ? 0 : 1])); } return c.now; }
  // every thread brought back to its length: LONG of the way when it is stretched, SHORT when it is pressed together
  function pullIn(Q, ends, L, K, long, short) { for (let i = 0, n = L.length; i < n; i++) { const a = ends[i * 2] * 3, b = ends[i * 2 + 1] * 3, x = Q[a] - Q[b], y = Q[a + 1] - Q[b + 1], z = Q[a + 2] - Q[b + 2], l = Math.sqrt(x * x + y * y + z * z) + 1e-9; let d = (l - L[i]) / l; d *= d < 0 ? short : long; const p = d * K[i * 2], q = d * K[i * 2 + 1]; Q[a] -= x * p; Q[a + 1] -= y * p; Q[a + 2] -= z * p; Q[b] += x * q; Q[b + 1] += y * q; Q[b + 2] += z * q; } }
  // TIME of a second, the body going from where it was to M
  function step(c, M, arms, P, N, PB, time, SUB) {
    let ax_ = 0, ay_ = 0, az_ = 0; const { m, Q, V, A, B, G, edge, eL, eK, fold, fL, fK, held, pull, along, gap, hit, reach, keep } = c, h = time / SUB, g = 9.81; B.set(A); carry(c, M, arms, A, G); if (c.fixed) { Q.set(A); return; }
    c.turn = (c.turn + 1) % 12; const { skip } = c; table(P, c.from, skip);
    for (let j = 0; j < m; j++) hit[j] = held[j] > .98 ? -1 : c.turn < 0 || j % 12 === c.turn || hit[j] < 0 && j % 3 === c.turn % 3 ? nearestSkin(P, Q[j * 3], Q[j * 3 + 1], Q[j * 3 + 2]) : hit[j] < 0 ? -1 : walk(P, c.S.web, hit[j], Q[j * 3], Q[j * 3 + 1], Q[j * 3 + 2], c.from, skip);
    // the air goes along with someone a good part of the way, so cloth trails behind them but isn't blown off them
    for (let q = 0; q < m * 3; q += 3) { ax_ += A[q] - B[q]; ay_ += A[q + 1] - B[q + 1]; az_ += A[q + 2] - B[q + 2]; } const wind = [ax_, ay_, az_].map(v => v / m / time * .75);
    const [e_, f_] = lengths(c, arms), stay = Math.exp(-c.air * h);
    for (let s = 1; s <= SUB; s++) { const f = s / SUB;
      const was = c.was ||= new Float32Array(m * 3); was.set(Q);
      for (let j = 0; j < m; j++) { const q = j * 3, k = held[j]; if (k > .98) { for (let r = 0; r < 3; r++) Q[q + r] = B[q + r] + (A[q + r] - B[q + r]) * f; continue; }
        const p = pull[j]; for (let r = 0; r < 3; r++) { const want = B[q + r] + (A[q + r] - B[q + r]) * f, go = (A[q + r] - B[q + r]) / time; let a = (want - Q[q + r]) * p - g * G[q + r]; if (r === 1) a -= g; V[q + r] = wind[r] + (V[q + r] - wind[r] + a * h) * stay; V[q + r] += (go - V[q + r]) * Math.min(1, (along[j] + 60 * k * k) * h); Q[q + r] += V[q + r] * h; if (k > 0) Q[q + r] += (want - Q[q + r]) * k * .35; } }
      // the threads hardly stretch, and give a little when pressed together
      pullIn(Q, edge, e_, eK, .95, .45); pullIn(Q, fold, f_, fK, keep, keep);
      // no further from where the body has it than it can go
      for (let j = 0; j < m; j++) { if (held[j] > .98) continue; const q = j * 3, x = Q[q] - (B[q] + (A[q] - B[q]) * f), y = Q[q + 1] - (B[q + 1] + (A[q + 1] - B[q + 1]) * f), z = Q[q + 2] - (B[q + 2] + (A[q + 2] - B[q + 2]) * f), l = Math.sqrt(x * x + y * y + z * z), far = reach[j]; if (!(l < 5)) { for (let r = 0; r < 3; r++) Q[q + r] = was[q + r] = A[q + r]; continue; } if (l > far) { const k = (far + (l - far) * .3) / l - 1; Q[q] += x * k; Q[q + 1] += y * k; Q[q + 2] += z * k; } }
      if (c.loose.length) clear(c, M, was);
      // on the skin: never into it, and dragged along where it touches
      for (let j = 0; j < m; j++) { const b = hit[j] * 3, q = j * 3; if (b < 0) continue; const bx = PB[b] + (P[b] - PB[b]) * f, by = PB[b + 1] + (P[b + 1] - PB[b + 1]) * f, bz = PB[b + 2] + (P[b + 2] - PB[b + 2]) * f, d = (Q[q] - bx) * N[b] + (Q[q + 1] - by) * N[b + 1] + (Q[q + 2] - bz) * N[b + 2], w = gap[j] - d; if (w <= 0 || w > .08) continue; Q[q] += N[b] * w; Q[q + 1] += N[b + 1] * w; Q[q + 2] += N[b + 2] * w;
        const tx = Q[q] - was[q] - (P[b] - PB[b]) / SUB, ty = Q[q + 1] - was[q + 1] - (P[b + 1] - PB[b + 1]) / SUB, tz = Q[q + 2] - was[q + 2] - (P[b + 2] - PB[b + 2]) / SUB, t = tx * N[b] + ty * N[b + 1] + tz * N[b + 2]; Q[q] -= (tx - t * N[b]) * .3; Q[q + 1] -= (ty - t * N[b + 1]) * .3; Q[q + 2] -= (tz - t * N[b + 2]) * .3; }
      for (let q = 0; q < m * 3; q++) V[q] = (Q[q] - was[q]) / h;
    }
  }
  // a net this coarse frays at its edges and corners, so how far each point has gone from where the body has it is evened out with its neighbours
  function evened(c, M) { const { m, Q, A, held, edge: l } = c, S = c.SM ||= new Float32Array(m * 3), n = c.SN ||= new Float32Array(m), O = c.SO ||= new Float32Array(m * 3); for (let q = 0; q < m * 3; q++) O[q] = Q[q] - A[q];
    const ease = passes => { for (let pass = 0; pass < passes; pass++) { S.fill(0); n.fill(0); for (let i = 0; i < l.length; i += 2) { const a = l[i], b = l[i + 1]; n[a]++; n[b]++; for (let r = 0; r < 3; r++) { S[a * 3 + r] += O[b * 3 + r]; S[b * 3 + r] += O[a * 3 + r]; } } for (let j = 0; j < m; j++) if (n[j] && held[j] <= .98) for (let r = 0; r < 3; r++) O[j * 3 + r] += (S[j * 3 + r] / n[j] - O[j * 3 + r]) * .5; } }, put = k => { for (let q = 0; q < m * 3; q++) O[q] += A[q] * k; };
    ease(c.even); put(1); if (c.loose.length) { clear({ ...c, Q: O }, M); put(-1); ease(3); put(1); } return O; }
  // put back on the piece, as places its bones carry to where the cloth is
  function show(c, M) {
    const { w, m, si, sw, id } = c, n = w.n, Q = evened(c, M), U = c.U ||= new Float32Array(n * 3), D = c.D ||= new Float32Array(m * 3); const g = c.live ||= own(c), P0 = c.geo.attributes.position.array, P = g.attributes.position.array, N = g.attributes.normal.array;
    const I = c.I ||= new Float32Array(n * 9);
    const inv = (j, si, sw) => { const o = add(B12, M, si, sw, j), [a, b, d, e, f, k, p, q, r] = o, A = f * r - k * q, B = k * p - e * r, C = e * q - f * p, det = 1 / (a * A + b * B + d * C); return [A * det, (d * q - b * r) * det, (b * k - d * f) * det, B * det, (a * r - d * p) * det, (d * e - a * k) * det, C * det, (b * p - a * q) * det, (a * f - b * e) * det]; };
    for (let j = 0; j < m; j++) { const v = inv(j, si, sw), x = Q[j * 3] - B12[9], y = Q[j * 3 + 1] - B12[10], z = Q[j * 3 + 2] - B12[11], i = id[j] * 3; for (let r = 0; r < 3; r++) { const s = v[r] * x + v[3 + r] * y + v[6 + r] * z; D[j * 3 + r] = s - c.X[j * 3 + r]; P[i + r] = P0[i + r] + D[j * 3 + r]; } }
    for (const [i, l, W] of c.rest) for (let r = 0; r < 3; r++) { let s = 0; for (let k = 0; k < l.length; k++) s += D[l[k] * 3 + r] * W[k]; P[i * 3 + r] = P0[i * 3 + r] + s; }
    // how it faces, from where it is in the world; the turned-in edges turn with the cloth they belong to
    for (let i = 0; i < n; i++) { const o = add(B12, M, c.wsi, c.wsw, i), q = i * 3, x = P[q], y = P[q + 1], z = P[q + 2]; U[q] = o[0] * x + o[3] * y + o[6] * z + o[9]; U[q + 1] = o[1] * x + o[4] * y + o[7] * z + o[10]; U[q + 2] = o[2] * x + o[5] * y + o[8] * z + o[11]; for (let k = 0; k < 9; k++) I[i * 9 + k] = o[k]; }
    const F = Human.wear.normals(U, w.idx); for (let i = 0; i < n; i++) { const q = i * 3, t = i * 9, a = I[t], b = I[t + 1], d = I[t + 2], e = I[t + 3], f = I[t + 4], k = I[t + 5], g_ = I[t + 6], h = I[t + 7], r = I[t + 8], X = F[q], Y = F[q + 1], Z = F[q + 2], u = (f * r - k * h) * X + (k * g_ - e * r) * Y + (e * h - f * g_) * Z, v = (d * h - b * r) * X + (a * r - d * g_) * Y + (b * g_ - a * h) * Z, y = (b * k - d * f) * X + (d * e - a * k) * Y + (a * f - b * e) * Z, l = 1 / (Math.sqrt(u * u + v * v + y * y) || 1); N[q] = u * l; N[q + 1] = v * l; N[q + 2] = y * l; }
    const Z = c.geo.attributes.normal.array; for (let i = 0; i < n; i++) { const o = w.own[i]; if (o === i) continue; v3.set(Z[o * 3], Z[o * 3 + 1], Z[o * 3 + 2]).normalize(); q4.setFromUnitVectors(v3, v4.set(N[o * 3], N[o * 3 + 1], N[o * 3 + 2])); v3.set(P0[i * 3] - P0[o * 3], P0[i * 3 + 1] - P0[o * 3 + 1], P0[i * 3 + 2] - P0[o * 3 + 2]).applyQuaternion(q4); P[i * 3] = P[o * 3] + v3.x; P[i * 3 + 1] = P[o * 3 + 1] + v3.y; P[i * 3 + 2] = P[o * 3 + 2] + v3.z; }
    // a thick knit's stitches go with the cloth they stand on
    const pairs = c.geo.userData.pairs; if (pairs) { const O = c.O ||= new Float32Array(P.length); for (let i = 0; i < n * 3; i++) O[i] = P[i] - P0[i]; for (let k = 0, i = n; k < pairs.length; k += 2, i++) for (let r = 0; r < 3; r++) { const a = pairs[k] * 3 + r, b = pairs[k + 1] * 3 + r; O[i * 3 + r] = (O[a] + O[b]) / 2; P[i * 3 + r] = P0[i * 3 + r] + O[i * 3 + r]; N[i * 3 + r] = (N[a] + N[b]) / 2; } }
    g.attributes.position.needsUpdate = g.attributes.normal.needsUpdate = true;
  }
  function own(c) { const g = new T.BufferGeometry(); for (const [k, a] of Object.entries(c.geo.attributes)) g.setAttribute(k, k === 'position' || k === 'normal' ? new T.BufferAttribute(Float32Array.from(a.array), 3).setUsage(T.DynamicDrawUsage) : a); g.setIndex(c.geo.index);
    // under a piece that swings about, only what can come into sight is drawn
    const { hush, hide } = c.f, I = c.w.idx; if (hush && !c.geo.userData.pairs) { const o = [], off = i => hush[i] || hide?.[i]; for (let i = 0; i < I.length; i += 3) if (!(off(I[i]) && off(I[i + 1]) && off(I[i + 2]))) o.push(I[i], I[i + 1], I[i + 2]); g.setIndex(new T.BufferAttribute(Uint16Array.from(o), 1)); }
    g.boundingSphere = c.geo.boundingSphere; return g; }
  const drop = s => { for (const c of s.nets) c.live?.dispose(); };

  // G is the person as they stand at T; POSE(t) is them, bare of cloth's own movement, at any other time, and AT(t) where they are
  function live(g, P, t, pose, at) {
    const kit = g.userData.human || (() => { let k = null; g.traverse(n => { k ||= n.userData.human; }); return k; })(); if (!kit || !+kit.W.wear?.live) return;
    const id = `${P.id || 'person'}|${kit.key ||= Human.keyOf(kit.W)}`, K = Math.round(t / DT); let s = states.get(id); if (s && s.kit !== kit) { drop(s); s = null; }
    if (!s) { const still = Human.stance(kit.S.J, kit.W), list = [], rank = n => Human.wear.WEARS.over[n] ? 3 : Human.wear.WEARS.top[n] ? 2 : Human.wear.WEARS.bottom[n] ? 1 : 0; g.traverse(n => { if (n.geometry?.userData.fit) list.push(n); }); s = { kit, skin: skin(kit), k: null };
      s.nets = list.map(m => net(m, kit, still)).filter(Boolean).sort((a, b) => rank(a.f.name) - rank(b.f.name)); let n = s.skin.n; for (const c of s.nets) { c.from = n; n += c.bumps; } s.on = { P: new Float32Array(n * 3), N: new Float32Array(n * 3) }; s.B = new Float32Array(n * 3); s.on.legs = legs(kit, s.skin, s.nets); if (s.nets.every(c => c.fixed)) s.nets = []; s.nets.forEach((c, i) => { for (const u of s.nets.slice(0, i)) under(u, c); }); }
    states.delete(id); states.set(id, s); if (states.size > 8) { const k = states.keys().next().value; drop(states.get(k)); states.delete(k); }
    if (!s.nets.length) return;
    const look = k => { const h = pose(k * DT); return [bonesOf(h, at(k * DT)), armsOf(h)]; }, go = (k, [M, arms]) => { // up to K with the body going evenly from where it was
      const from = s.k, was = s.M, wasArms = s.arms, n = k - from, { P, N } = s.on;
      // a body going fast is followed in smaller steps, so nothing passes through the cloth in one
      let most = 0; skinAt(s.skin, M, s.B, N); for (let j = 0; j < s.skin.n * 3; j += 21) most = Math.max(most, Math.abs(s.B[j] - P[j]), Math.abs(s.B[j + 1] - P[j + 1]), Math.abs(s.B[j + 2] - P[j + 2])); const parts = clamp(Math.ceil(most / n / .018), 1, 4), all = n * parts;
      for (let i = 1; i <= all; i++) { const f = i / all, D = i === all ? M : was.map((v, j) => v + (M[j] - v) * f), a = arms.map((v, j) => wasArms[j] + (v - wasArms[j]) * f); s.B.set(P); skinAt(s.skin, D, P, N); for (const c of s.nets) { step(c, D, a, P, N, s.B, DT / parts, parts > 1 ? 1 : 2); faces(c); } } s.k = k; s.M = M; s.arms = arms; };
    if (s.k == null || K < s.k || K > s.k + 15) { const k0 = Math.max(0, K - RUN_UP), [M, a] = look(k0); start(s, M, a); s.k = k0; s.M = M; s.arms = a; for (let k = k0 + 4; k < K; k += 4) go(k, look(k)); s.shown = null; }
    if (K > s.k) { go(K, look(K)); }
    if (s.shown !== K) { for (const c of s.nets) if (!c.fixed) show(c, s.M); s.shown = K; }
    const by = new Map(s.nets.filter(c => !c.fixed).map(c => [c.mesh, c])); g.traverse(n => { const c = n.geometry?.userData.fit && by.get(n.name); if (!c) return; n.geometry = c.live; n.morphTargetInfluences = undefined; n.morphTargetDictionary = undefined; n.userData = { ...n.userData, sleeves: false }; });
  }
  // for a test: of each piece, how many of its free points are in what they should lie on, in a hundred, and how deep on average in cm
  function check(id) { const o = {}; for (const [k, s] of states) if (k.startsWith(id + '|')) { const { P, N } = s.on; for (const c of s.nets) { if (c.fixed) continue; table(P, c.from, c.skip); let n = 0, k = 0, d = 0; for (let j = 0; j < c.m; j++) { if (c.held[j] > .98) continue; n++; const q = j * 3, b = nearestSkin(P, c.Q[q], c.Q[q + 1], c.Q[q + 2]) * 3; if (b < 0) continue; const h = (c.Q[q] - P[b]) * N[b] + (c.Q[q + 1] - P[b + 1]) * N[b + 1] + (c.Q[q + 2] - P[b + 2]) * N[b + 2]; if (h < 0) { k++; d -= h; } } o[c.f.name] = [+(100 * k / n).toFixed(1), +(k ? d / k / CM : 0).toFixed(2)]; } } return o; }
  Human.cloth = { live, check, LOOSE, forget: () => { for (const s of states.values()) drop(s); states.clear(); } };
})();
