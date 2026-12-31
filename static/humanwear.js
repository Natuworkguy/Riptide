// ---------- a made person's clothes ----------
// Each garment was cut from the body's own surface a little bigger than it, sewn up, and let fall on the body as cloth
// (tools/people/), so its folds are folds. Here it is fitted to the person: every point goes where the bit of body
// under it went, clear of the skin and of what is worn beneath, and moves with the same bones. Its cloth (jersey,
// twill, knitted wool, leather...) is drawn close to from a small woven tile, with stitched hems and ribbed cuffs.
if (typeof Human !== 'undefined' && Human) (() => {
  const T = window.RiptideThree, { clamp, mix, num } = Human, CM = Human.CM;
  let C = null;
  Human.ALSO.push(async () => {
    const res = await fetch('human/wear.bin.gz'); if (!res.ok) return; const buf = await Human.unpack(new Uint8Array(await res.arrayBuffer()));
    const hl = new DataView(buf.buffer).getUint32(4, true), H = JSON.parse(new TextDecoder().decode(buf.subarray(8, 8 + hl))), K = { uint16: Uint16Array, uint8: Uint8Array }; let at = 8 + hl;
    for (const w of Object.values(H.wears)) for (const [name, type, shape] of w.a) { const n = shape.reduce((a, b) => a * b, 1); w[name] = new K[type](buf.buffer, at, n); at += Math.ceil(n * K[type].BYTES_PER_ELEMENT / 4) * 4; }
    for (const k of ['skirt', 'longskirt', 'pleats', 'dress', 'coat']) if (H.wears[k]) H.wears[k].round = true;
    C = H.wears;
  });
  const WEARS = {
    top: { none: 'None', tee: 'T-shirt', fitted: 'Fitted T-shirt', tank: 'Tank top', longsleeve: 'Long sleeves', turtleneck: 'Roll neck', polo: 'Polo shirt', shirt: 'Shirt', sweater: 'Sweater', chunky: 'Chunky knit', offshoulder: 'Wide neck knit', hoodie: 'Hoodie', dress: 'Dress' },
    over: { none: 'None', jacket: 'Open jacket', blazer: 'Blazer', cardigan: 'Cardigan', denimjacket: 'Denim jacket', vest: 'Knitted vest', coat: 'Long coat', puffer: 'Puffer jacket' },
    bottom: { none: 'None', jeans: 'Jeans', slim: 'Slim jeans', trousers: 'Wide trousers', joggers: 'Joggers', shorts: 'Shorts', leggings: 'Leggings', skirt: 'Skirt', longskirt: 'Long skirt', pleats: 'Pleated skirt' },
    shoes: { none: 'None', sneakers: 'Sneakers', boots: 'Boots', loafers: 'Loafers' },
  };
  const PATTERNS = { plain: 'Plain', stripes: 'Stripes', check: 'Check', dots: 'Dots', block: 'Two colours' };
  // what someone wears when nobody has said: picked by their seed
  function outfit(W) {
    const w = W.wear || {}, d = Human.dice((+W.seed || 0) * 71 + 11), f = num(W.fem, 0), any = l => l[Math.floor(d.u() * l.length)];
    const tops = f > .2 ? ['tee', 'fitted', 'sweater', 'chunky', 'shirt', 'tank', 'longsleeve', 'hoodie', 'turtleneck', 'offshoulder', 'dress'] : ['tee', 'shirt', 'sweater', 'hoodie', 'longsleeve', 'polo', 'turtleneck', 'tee'], bottoms = f > .2 ? ['jeans', 'slim', 'trousers', 'skirt', 'pleats', 'leggings'] : ['jeans', 'slim', 'trousers', 'joggers'];
    const shades = ['#e9e6df', '#22252b', '#5b6f86', '#8a3b34', '#48614a', '#c9a77c', '#6d6078', '#2f4a68', '#b9bfc4', '#a65c3a'], jean = ['#33475f', '#1f2937', '#5f7691', '#22252b'], cloth = ['#2b2d33', '#8b7d68', '#4a4f45', '#b5a58c'];
    const D = { top: any(tops), topC: any(shades), bot: any(bottoms), jean: any(jean), cloth: any(cloth), shoe: any(f > .2 ? ['sneakers', 'boots', 'loafers', 'sneakers'] : ['sneakers', 'boots', 'sneakers']), shoeC: any(['#e8e6e1', '#1e1c1b', '#5a3a26', '#e8e6e1']) };
    const piece = (slot, kind, color) => { const p = typeof w[slot] === 'string' ? { kind: w[slot] } : w[slot] || {}; const k = p.kind || kind; return { kind: C?.[k] ? k : 'none', color: p.color || color, color2: p.color2, pattern: p.pattern || 'plain', scale: p.scale, tuck: p.tuck == null || p.tuck === '' ? undefined : !!+p.tuck, hem: num(p.hem, 0), sleeve: num(p.sleeve, 0), close: num(p.close, 0) }; };
    const top = piece('top', D.top, D.topC), bottom = piece('bottom', D.bot, ['jeans', 'slim'].includes(w.bottom?.kind || D.bot) ? D.jean : D.cloth); if (top.kind === 'dress') bottom.kind = 'none';
    return { top, bottom, over: piece('over', 'none', '#2a2420'), shoes: piece('shoes', D.shoe, w.shoes?.kind === 'boots' || D.shoe !== 'sneakers' ? (D.shoeC === '#e8e6e1' ? '#3a2a20' : D.shoeC) : D.shoeC), under: w.under?.color || '#d9d4cc' };
  }

  // where a piece ends as it was cut: how low, and how far down the arm; and whether a place on it has been taken up
  const ARM = [17.6, 141.9, -3.2, .7643, -.6428, .0523], along = (x, y, z) => (Math.abs(x) - ARM[0]) * ARM[3] + (y - ARM[1]) * ARM[4] + (z - ARM[2]) * ARM[5], onArm = (x, y) => Math.abs(x) > 27 || Math.abs(x) > 20 && y > 119;
  const ends = k => { const w = C?.[k]; if (!w) return { hem: 0, sleeve: 0 }; if (w.ends) return w.ends; const X = cutOf(w); let hem = 1e9, sleeve = 0; for (let i = 0; i < w.n; i++) { const x = X[i * 3], y = X[i * 3 + 1], z = X[i * 3 + 2]; if (onArm(x, y) && y > 84) sleeve = Math.max(sleeve, along(x, y, z)); else hem = Math.min(hem, y); } return w.ends = { hem, sleeve }; };
  // how far each end can be taken up: a top stays below the chest, and a skirt, a dress or trousers stay on the thigh
  const room = k => { const e = ends(k), low = WEARS.bottom[k] || k === 'dress'; return { hem: Math.max(0, (low ? 76 : 113) - e.hem), sleeve: Math.max(0, e.sleeve - 5) }; };
  const left = (x, y, z, cut) => onArm(x, y) && y > 84 ? cut.y - along(x, y, z) : y - cut.x;
  const trimOf = (k, p) => { const e = ends(k), m = room(k); return [p.hem > 0 ? e.hem + Math.min(p.hem, m.hem) : -99, p.sleeve > 0 ? e.sleeve - Math.min(p.sleeve, m.sleeve) : 999]; };
  // ----- cloth, close to: small tiles of height, drawn once a kind -----
  const tiles = {}, heights = {}, sat = v => clamp(v, 0, 1);
  // [size of the tile in cm, how deep its relief is, roughness, soft fuzz at the edges, how much light and dark the weave adds]
  const KIND = { knit: [1.6, .55, .86, .35, .22], woven: [1.0, .5, .78, .18, .18], denim: [1.3, .8, .82, .15, .55], wool: [5.2, 1.5, .95, .8, .45], chunky: [6.6, 4.4, .96, .8, .46], fleece: [2.2, .5, .97, .75, .15], suiting: [.9, .42, .82, .3, .10], leather: [1.9, .75, .60, 0, .2], silk: [.7, .22, .56, .35, .05], stretch: [1.0, .3, .62, .15, .1], canvas: [1.0, .8, .85, .1, .3], nylon: [.6, .16, .56, .12, .03] };
  function tile(kind) {
    if (tiles[kind]) return tiles[kind];
    const n = kind === 'chunky' || kind === 'wool' ? 512 : 256, h = heights[kind] = new Float32Array(n * n), TAU = Math.PI * 2, W = v => v - Math.floor(v), bump = (x, w) => { const t = Math.abs(W(x) - .5) * 2; return Math.sqrt(Math.max(0, 1 - (t / w) ** 2)); };
    const noise = (() => { const g = Float32Array.from({ length: 4096 }, (_, i) => (Math.sin(i * 127.1) * 43758.5453 % 1 + 1) % 1), s = t => t * t * (3 - 2 * t); return (x, y, p) => { const i = Math.floor(x), j = Math.floor(y), u = s(x - i), v = s(y - j), q = (a, b) => g[(((a % p + p) % p) * 57 + ((b % p + p) % p) * 131) & 4095]; return mix(mix(q(i, j), q(i + 1, j), u), mix(q(i, j + 1), q(i + 1, j + 1), u), v); }; })();
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const u = x / n, v = y / n; let q = 0;
      if (kind === 'knit' || kind === 'stretch' || kind === 'fleece') { const c = 14, r = 12, a = W(u * c), s = a < .5 ? 1 : -1, t = v * r + s * (a - (a < .5 ? .25 : .75)) * 1.4; q = bump(a * 2, .95) * (.55 + .45 * Math.sin(t * TAU)); if (kind === 'fleece') q = .35 * q + .65 * noise(u * 40, v * 40, 40); }
      else if (kind === 'woven' || kind === 'canvas' || kind === 'silk' || kind === 'nylon') { const c = kind === 'canvas' ? 12 : 22, a = u * c, b = v * c, o = (Math.floor(a) + Math.floor(b)) & 1; q = o ? bump(a, .95) * (.6 + .4 * bump(b, 1.3)) : bump(b, .95) * (.6 + .4 * bump(a, 1.3)) * .92; q *= .85 + .3 * noise(a, b * .2, c); }
      else if (kind === 'denim') { const c = 20, a = u * c, b = v * c, k = ((Math.floor(a) - Math.floor(b)) % 4 + 4) % 4; q = k === 0 ? bump(b, 1) * .45 : bump(a, .95) * (.75 + .25 * Math.sin((b - a) * TAU / 4)); q *= .8 + .4 * noise(a, b * .15, c); }
      // thick yarn: each stitch two plump legs leaning together into a V, laid over the row below; every fourth column turned
      else if (kind === 'chunky' || kind === 'wool') {
        const c = kind === 'wool' ? 8 : 6, r = kind === 'wool' ? 10 : 7, col = Math.floor(u * c), a = W(u * c), purl = kind === 'chunky' && col % 3 === 2, b = v * r;
        if (purl) { for (let k = -1; k <= 1; k++) { const y0 = Math.floor(b) + k + .5, x_ = (a - .5) / .56, y_ = (b - y0 + .22 * Math.cos((a - .5) * Math.PI)) / .36, d = x_ * x_ + y_ * y_; if (d < 1) q = Math.max(q, .46 + .36 * Math.sqrt(1 - d)); } }
        else for (const s of [-1, 1]) for (let k = -1; k <= 2; k++) { const cx = .5 + s * .235, y0 = Math.floor(b) + k, dx = a - cx, dy = (b - y0) * .8, ca = .90, sa = -s * .436, l = dx * sa + dy * ca, t = dx * ca - dy * sa, e = 1 - (l / .74) ** 2; if (e <= 0) continue; const w = .25 * Math.sqrt(Math.min(1, e * 1.7)), z = 1 - (t / w) ** 2; if (z <= 0) continue;
          const twist = .5 + .5 * Math.sin((l * 2.1 + t * 1.5 * s) * TAU), top = Math.sqrt(z) * (.80 + .20 * Math.sqrt(e)) - .16 * (l / .74) - (kind === 'wool' ? .06 : .085) * twist * Math.sqrt(z); q = Math.max(q, top); }
        q = q * .92 + .05 * noise(u * 110, v * 110, 110); }
      else if (kind === 'leather') { let f1 = 9, f2 = 9; const c = 22, a = u * c, b = v * c; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const ci = Math.floor(a) + i, cj = Math.floor(b) + j, m = (z, w) => ((z % w) + w) % w, px = noise(m(ci, c) * 7 + .5, m(cj, c) * 3 + .5, 4096), py = noise(m(ci, c) * 5 + .5, m(cj, c) * 11 + .5, 4096), d = Math.hypot(ci + px - a, cj + py - b); if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d; } q = sat((f2 - f1) * 2.4) * .8 + .2 * noise(u * 8, v * 8, 8); }
      h[y * n + x] = q; }
    const out = new Uint8Array(n * n * 4), gain = n > 256 ? 260 : 150, at = (x, y) => h[((y + n) % n) * n + (x + n) % n]; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const k = (y * n + x) * 4; out[k] = clamp(128 + (at(x + 1, y) - at(x - 1, y)) * gain, 0, 255); out[k + 1] = clamp(128 + (at(x, y + 1) - at(x, y - 1)) * gain, 0, 255); out[k + 2] = sat(at(x, y)) * 255; out[k + 3] = 255; }
    const t = new T.DataTexture(out, n, n); t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return tiles[kind] = t;
  }
  const colour = (v, d) => { const c = new T.Color(); try { c.set(v || d); } catch { c.set(d); } return c; };
  // how a knit lies: its columns run up the body and along the arms, and go round them, so a sleeve is knitted down its length
  const TURNS = { chunky: [15, 8], wool: [18, 9] }, SLEEVE_R = 8.4;
  const isSleeve = (x, y) => { const a = Math.abs(x); return y > 84 && (a > 25.5 || y > 113 && a > 18.3 + .0042 * (y - 128) ** 2 - .11 * (y - 128)); };
  function knitAt(kind, p, i, o) {
    const x = p[i], y = p[i + 1], z = p[i + 2], [N, M] = TURNS[kind], size = KIND[kind][0];
    if (isSleeve(x, y)) { const s = x < 0 ? -1 : 1, dx = Math.abs(x) - ARM[0], dy = y - ARM[1], dz = z - ARM[2], l = dx * ARM[3] + dy * ARM[4] + dz * ARM[5], b = dx * .6436 + dy * .7653; o[0] = s * Math.atan2(b, dz - l * ARM[5]) / 6.2831853 * M; o[1] = -l / size; }
    else { const t = Math.atan2(x / 18, (z + .5) / 12); o[0] = (t + .1 * Math.sin(2 * t)) / 6.2831853 * N; o[1] = y / size; }
    return o;
  }
  // thick knits stand off the body for real: the cloth is cut finer and every stitch raised
  function raised(geo, kind, lift) {
    tile(kind); const at = { ...geo.attributes }, moves = geo.morphAttributes.position ? 2 : 0; for (let k = 0; k < moves; k++) { at['mp' + k] = geo.morphAttributes.position[k]; at['mn' + k] = geo.morphAttributes.normal[k]; } const pairs = [], N0 = at.position.count, L = {}, size = { position: 3, normal: 3, rest: 3, restN: 3, clothInfo: 4 }, bones = []; for (let k = 0; k < moves; k++) size['mp' + k] = size['mn' + k] = 3; for (const k in size) { const A = at[k], n = size[k], v = L[k] = new Array(N0 * n); for (let i = 0; i < N0; i++) for (let c = 0; c < n; c++) v[i * n + c] = A.getComponent(i, c); }
    for (let i = 0; i < N0; i++) bones.push([0, 1, 2, 3].map(a => [at.skinIndex.getComponent(i, a), at.skinWeight.getComponent(i, a)])); let idx = Array.from(geo.index.array);
    // where the cloth is gathered up its stitches have no room to stand, so there they lie flat
    const now = new Float32Array(N0), flat = new Float32Array(N0); for (let i = 0; i < idx.length; i += 3) { const [a, b, c] = [idx[i] * 3, idx[i + 1] * 3, idx[i + 2] * 3], area = (P, k) => { const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2]; return Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) * k; }, A = area(L.position, 1 / CM / CM), B = area(L.rest, 1); for (let e = 0; e < 3; e++) { now[idx[i + e]] += A; flat[idx[i + e]] += B; } }
    L.room = Array.from(now, (v, i) => clamp((v / (flat[i] || 1) - .45) / .45, .12, 1)); size.room = 1; for (let pass = 0; pass < 3; pass++) { const s = Float32Array.from(L.room), k = new Float32Array(N0).fill(1); for (let i = 0; i < idx.length; i += 3) for (let e = 0; e < 3; e++) { s[idx[i + e]] += L.room[idx[i + (e + 1) % 3]]; k[idx[i + e]]++; } L.room = Array.from(s, (v, i) => v / k[i]); }
    for (let level = 0; level < 2; level++) { const mid = new Map(), out = [], half = (a, b) => { const key = a < b ? a * 1048576 + b : b * 1048576 + a; let k = mid.get(key); if (k != null) return k; k = bones.length; mid.set(key, k); pairs.push(a, b); for (const q in size) { const n = size[q], v = L[q]; for (let c = 0; c < n; c++) v.push((v[a * n + c] + v[b * n + c]) / 2); }
        // (rounded, so a silhouette is a curve rather than a row of corners)
        const P = L.position, N = L.normal; let ca = 0, cb = 0; for (let c = 0; c < 3; c++) { const d = P[b * 3 + c] - P[a * 3 + c]; ca += d * N[a * 3 + c]; cb += d * N[b * 3 + c]; } if (Math.abs(ca) < .006 && Math.abs(cb) < .006) for (let c = 0; c < 3; c++) P[k * 3 + c] += (cb * N[b * 3 + c] - ca * N[a * 3 + c]) * .125;
        let l = 0; for (let c = 0; c < 3; c++) l += N[k * 3 + c] ** 2; l = Math.sqrt(l) || 1; for (let c = 0; c < 3; c++) N[k * 3 + c] /= l;
        const m = new Map(); for (const v of [a, b]) for (const [i, w] of bones[v]) if (w) m.set(i, (m.get(i) || 0) + w / 2); const best = [...m].sort((x, y) => y[1] - x[1]).slice(0, 4), sum = best.reduce((s, x) => s + x[1], 0) || 1; while (best.length < 4) best.push([0, 0]); bones.push(best.map(([i, w]) => [i, w / sum])); return k; };
      for (let i = 0; i < idx.length; i += 3) { const [a, b, c] = [idx[i], idx[i + 1], idx[i + 2]], ab = half(a, b), bc = half(b, c), ca = half(c, a); out.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca); } idx = out; }
    const n = bones.length, h = heights[kind], S = Math.sqrt(h.length), uv = [0, 0], P = L.position, N = L.normal, R = L.rest;
    for (let i = 0; i < n; i++) { const tag = L.clothInfo[i * 4 + 2] * 6.375 + .5, d = L.clothInfo[i * 4] * 20.4; if (tag >= 1 || !(d > 0)) continue; knitAt(kind, R, i * 3, uv); const x = (uv[0] - Math.floor(uv[0])) * S | 0, y = (uv[1] - Math.floor(uv[1])) * S | 0, q = (h[(y % S) * S + x % S] - .35) * lift * CM * clamp(d / .8, 0, 1) * L.room[i] * (isSleeve(R[i * 3], R[i * 3 + 1]) ? clamp((along(R[i * 3], R[i * 3 + 1], R[i * 3 + 2]) - 2) / 7, .2, 1) : 1); for (let c = 0; c < 3; c++) P[i * 3 + c] += N[i * 3 + c] * q; }
    const g = new T.BufferGeometry(); for (const k in size) if (k !== 'room' && !/^m[pn]\d$/.test(k)) g.setAttribute(k, new T.Float32BufferAttribute(L[k], size[k])); if (moves) { g.morphTargetsRelative = true; g.morphAttributes.position = [0, 1].map(k => new T.Float32BufferAttribute(L['mp' + k], 3)); g.morphAttributes.normal = [0, 1].map(k => new T.Float32BufferAttribute(L['mn' + k], 3)); } const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4); bones.forEach((b, i) => b.forEach(([j, w], a) => { si[i * 4 + a] = j; sw[i * 4 + a] = w; })); g.setAttribute('skinIndex', new T.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new T.BufferAttribute(sw, 4)); g.setIndex(new T.BufferAttribute(Uint32Array.from(idx), 1)); g.userData.pairs = Uint32Array.from(pairs); return g;
  }
  // how much each cloth creases of itself, beyond the folds it was draped in: how deep, and how closely
  const CREASE = { suiting: [.32, .8], knit: [.20, .8], woven: [.34, 1], denim: [.26, 1.1], wool: [.10, .6], chunky: [.05, .5], fleece: [.24, .65], leather: [.34, 1.15], silk: [.26, .8], stretch: [.05, 1], canvas: [.0, 1], nylon: [.12, .55] };
  // how uneven its yarn is dyed and spun: woollen cloth is never one flat colour
  const YARN = { suiting: .13, woven: .11, knit: .10, wool: .20, chunky: .22, fleece: .14, canvas: .12, stretch: .05 };
  const RIB = { sweater: 4.6, chunky: 5.2, offshoulder: 5.2, cardigan: 4.6, vest: 2.8, turtleneck: 2.6, hoodie: 4.6, jacket: 4.2, joggers: 4.2, tee: 0, longsleeve: 0 };
  function clothMaterial(name, p, w) {
    const K = KIND[w.kind] || KIND.knit, base = colour(p.color, '#888888'), m = new T.MeshPhysicalMaterial({ color: base, roughness: K[2], side: T.DoubleSide, sheen: K[3], sheenRoughness: .8, sheenColor: base.clone().lerp(new T.Color(1, 1, 1), .14), specularIntensity: { leather: 1, silk: .9, stretch: .7, nylon: .55, denim: .22, suiting: .14, woven: .20, wool: .06, chunky: .06, fleece: .08 }[w.kind] || .24 }); m.name = 'Cloth ' + name;
    if (w.kind === 'leather') { m.clearcoat = .08; m.clearcoatRoughness = .5; } if (w.kind === 'silk') { m.sheen = .5; m.sheenRoughness = .3; }
    const second = colour(p.color2, '#f2efe8'), pat = ['plain', 'stripes', 'check', 'dots', 'block'].indexOf(p.pattern), shoe = w.lift > 0;
    const U = { weave: { value: tile(w.kind) }, yarn: { value: shoe ? 0 : YARN[w.kind] || 0 }, quilt: { value: name === 'puffer' ? 1 : 0 }, cloth: { value: new T.Vector4(K[0], K[1], K[4], RIB[name] || 0) }, second: { value: second }, pat: { value: new T.Vector4(Math.max(0, pat), num(p.scale, 1), w.kind === 'denim' ? 1 : name === 'hoodie' || name === 'chunky' || name === 'offshoulder' ? -1 : name === 'pleats' ? -2 : 0, shoe ? 1 : 0) }, front: { value: name === 'shirt' ? 1 : name === 'blazer' || name === 'coat' ? 2 : name === 'polo' ? 3 : name === 'trousers' ? 4 : name === 'denimjacket' ? 5 : 0 }, crease: { value: new T.Vector2(...(w.lift || name === 'pleats' ? [0, 1] : (([a, b]) => [a * (w.posed ? .34 : /trousers|skirt/.test(name) ? .1 : WEARS.bottom[name] ? .5 : 1), b])(CREASE[w.kind] || CREASE.knit))) }, trim: { value: new T.Vector2(...trimOf(name, p)) }, knit: { value: new T.Vector4(...(TURNS[w.kind] || [0, 0]), 0, 0) }, soleC: { value: colour(p.color2, base.getHSL({}).l > .35 ? '#ece9e2' : '#1a1817') } };
    Object.defineProperty(m.userData, 'cloth', { enumerable: false, value: U });
    Object.defineProperty(m.userData, 'weave', { enumerable: false, value: { kind: w.kind, size: K[0], depth: K[1], tint: K[4], shoe, around: TURNS[w.kind]?.[0] || 0 } });
    m.onBeforeCompile = sh => { Object.assign(sh.uniforms, U);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 rest;attribute vec4 clothInfo;attribute vec3 restN;varying vec3 vRest,vRestN;varying vec4 vInfo;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest=rest;vRestN=restN;vInfo=clothInfo;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
uniform sampler2D weave;uniform float yarn,quilt;uniform vec4 cloth,pat;uniform vec2 trim;uniform float front;uniform vec2 crease;uniform vec4 knit;uniform vec3 second,soleC;varying vec3 vRest,vRestN;varying vec4 vInfo;float clothO,clothRough,calm;vec3 clothG;
float ch(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
float cn(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);float n=i.x+i.y*57.+i.z*113.;vec4 a=fract(sin(vec4(n,n+1.,n+57.,n+58.))*43758.5453),b=fract(sin(vec4(n+113.,n+114.,n+170.,n+171.))*43758.5453);vec4 c=mix(a,b,f.z);vec2 d=mix(c.xz,c.yw,f.x);return mix(d.x,d.y,f.y);}
// creases: ridges that run round a sleeve or a leg and slant over the chest
float crs(vec3 p){float arm=smoothstep(19.,27.,abs(p.x))*step(84.,p.y),leg=smoothstep(86.,74.,p.y);float sx=clamp(p.x*.12,-1.,1.);vec3 a=normalize(mix(vec3(0.,1.,0.),vec3(sx*.77,-.64,0.),arm));a=normalize(mix(a,vec3(0.,1.,.2),leg));
 vec3 o=p-mix(vec3(sx*24.*arm,124.,0.),vec3(sx*9.,82.,0.),leg);vec3 q=(o*.075+a*dot(o,a)*mix(.07,mix(.15,.085,leg),max(arm,leg))+vec3(o.y*.028*sin(o.x*.09),leg*5.,arm*sx*3.))*crease.y;q+=.55*vec3(cn(q*1.3+3.),cn(q*1.3+17.),cn(q*1.3+31.));float n=2.*cn(q*1.35)-1.,m=2.*cn(q*2.9+9.)-1.;float k=2.*cn(q*6.1+21.)-1.;return -sqrt(n*n+.012)-.42*sqrt(m*m+.02)-.17*sqrt(k*k+.03);}
float seamAt(vec3 p,out vec3 g){ // where the pieces of a garment are sewn: round the armhole, down the sides
 float ax=abs(p.x),sx=p.x<0.?-1.:1.;g=vec3(0.);if(p.y<101.)return 9.;if(p.y<114.)return 9.;vec3 n=vec3(.994*sx,-.11,0.);float a=dot(p-vec3((18.3+.012*(p.y-128.)*(p.y-128.)*.35)*sx,128.,0.),n);float s=step(12.,ax)*step(ax,25.)>.5?abs(a):9.;s+=.5*smoothstep(118.,114.,p.y);g=n*sign(a);return s;}`)
        .replace('#include <map_fragment>', `#include <map_fragment>
{ vec3 W=pow(abs(normalize(vRestN)),vec3(5.));W/=W.x+W.y+W.z;float d=vInfo.x*20.4;{ float ax=abs(vRest.x);bool arm=vRest.y>84.&&(ax>27.||ax>20.&&vRest.y>119.);float left=arm?trim.y-dot(vec3(ax-17.6,vRest.y-141.9,vRest.z+3.2),vec3(.7643,-.6428,.0523)):vRest.y-trim.x;if(left<0.)discard;d=min(d,left); }
 float tag=floor(vInfo.z*6.375+.5);clothO=vInfo.y;
 // the arms have their own up and down, so a weave or a stripe goes round a sleeve
 float ax_=abs(vRest.x),sg_=vRest.x<0.?-1.:1.;bool slv=vRest.y>84.&&(ax_>25.5||vRest.y>113.&&ax_>18.3+.0042*(vRest.y-128.)*(vRest.y-128.)-.11*(vRest.y-128.));if(cloth.w==3.3||pat.w>.5||pat.z<-1.5)slv=false;
 vec3 wA=vec3(-.7643*sg_,.6428,-.0523),wB=vec3(.6436*sg_,.7653,0.),wC=normalize(cross(wB,wA)*sg_);vec3 wp=vRest,wn=vRestN;
 if(slv){vec3 o_=vRest-vec3(17.6*sg_,141.9,-3.2);wp=vec3(dot(o_,wB),dot(o_,wA),dot(o_,wC));wn=vec3(dot(wn,wB),dot(wn,wA),dot(wn,wC));W=pow(abs(normalize(wn)),vec3(5.));W/=W.x+W.y+W.z;}
 vec3 q=wp/cloth.x;
 vec4 a=texture2D(weave,q.zy),b=texture2D(weave,q.xz),c=texture2D(weave,q.xy);float hgt=a.b*W.x+b.b*W.y+c.b*W.z;
 clothG=vec3(0.,a.y-.502,a.x-.502)*W.x+vec3(b.x-.502,0.,b.y-.502)*W.y+vec3(c.x-.502,c.y-.502,0.)*W.z;float relief=cloth.y;
 if(knit.x>.5&&tag<.5){vec2 k_;vec3 tT;if(slv){float an=atan(wp.x,wp.z);k_=vec2(sg_*an/6.2831853*knit.y,wp.y/cloth.x);tT=vec3(wp.z,0.,-wp.x)*sg_;}else{float an=atan(vRest.x/18.,(vRest.z+.5)/12.);k_=vec2((an+.1*sin(2.*an))/6.2831853*knit.x,vRest.y/cloth.x);tT=vec3(vRestN.z,0.,-vRestN.x);}
  vec2 k2=vec2(fract(k_.x+.5),k_.y),gx=dFdx(k_),gy=dFdy(k_),hx=dFdx(k2),hy=dFdy(k2);if(abs(hx.x)+abs(hy.x)<abs(gx.x)+abs(gy.x)){gx=hx;gy=hy;}vec4 e_=textureGrad(weave,k_,gx,gy);hgt=e_.b;clothG=normalize(tT+vec3(1e-5))*(e_.x-.502)+vec3(0.,e_.y-.502,0.);}
 if(slv)clothG=wB*clothG.x+wA*clothG.y+wC*clothG.z;
 vec3 col=diffuseColor.rgb;float across=abs(wn.z)>abs(wn.x)?wp.x:wp.z,up=vRest.y,upP=wp.y;
 // a pattern, along and across the cloth
 if(pat.x>.5&&tag<.5){float s=pat.y;if(pat.x<1.5)col=mix(col,second,smoothstep(.46,.54,abs(fract(upP/(3.2*s))-.5)*2.));
  else if(pat.x<2.5){float h1=smoothstep(.45,.55,abs(fract(upP/(4.4*s))-.5)*2.),v1=smoothstep(.45,.55,abs(fract(across/(4.4*s))-.5)*2.);col=mix(col,second,(h1+v1)*.5);col=mix(col,second*.5,.35*smoothstep(.93,.97,max(abs(fract(upP/(4.4*s))-.5),abs(fract(across/(4.4*s))-.5))*2.));}
  else if(pat.x<3.5){vec2 g=vec2(across,upP)/(2.2*s);float o=mod(floor(g.y),2.)*.5;vec2 f=fract(g+vec2(o,0.))-.5;col=mix(col,second,1.-smoothstep(.20,.24,length(f)));}
  else col=mix(col,second,step(up,122.));}
 { vec3 rx=dFdx(vRest),ry=dFdy(vRest);float sq=sqrt((dot(rx,rx)+dot(ry,ry))/max(1e-9,dot(dFdx(vViewPosition),dFdx(vViewPosition))+dot(dFdy(vViewPosition),dFdy(vViewPosition))))*.01;calm=smoothstep(2.6,1.35,sq); }
 // (where the cloth is bunched up tight, its weave closes)
 relief*=calm;col*=1.+cloth.z*calm*(hgt-.6);
 if(yarn>0.&&tag<.5){float fl_=cn(vec3(wp.x*2.6,wp.y*.9,wp.z*2.6)),th_=cn(vec3(wp.x*13.,wp.y*3.5,wp.z*13.)),slub=cn(vec3(wp.x*3.,wp.y*15.,wp.z*3.)+7.);col*=1.+yarn*(.9*(fl_-.5)+calm*(1.1*(th_-.5)+.7*(slub-.5)));}
 // a shoe's own pieces: toe cap, the sides laid over the front, a counter round the heel, and creases where it bends
 if(pat.w>.5&&tag<.5){float ax=abs(vRest.x)-20.2,zz=vRest.z,yy=vRest.y;float t1=zz-(8.7-.13*ax*ax),t2=(zz-3.4)+(yy-3.)*.75-.05*ax*ax,t3=zz+7.2+.12*(yy-3.);float g_=min(abs(t1),min(yy<8.?abs(t2):9.,abs(t3)));col*=1.-.55*(1.-smoothstep(.02,.10,g_));float dd=smoothstep(.2,.34,abs(fract((vRest.x+vRest.y*.8+zz*.4)*4.)-.5));float st=min(abs(t1+.24),min(yy<8.?abs(t2+.24):9.,abs(t3-.24)));col=mix(col,mix(col*1.6,vec3(.5,.42,.3),.35),(1.-smoothstep(.015,.045,st))*dd*.8);
  clothG+=vec3(0.,0.,1.)*sin(zz*4.2+1.7*cn(vRest*.9)+.2*ax)*.16*exp(-pow((zz-5.6)/1.7,2.))*smoothstep(2.6,4.,yy)/max(cloth.y,.2);col*=.90+.16*cn(vRest*1.7);}
 // knife pleats: an edge down each, in the shade of the one laid over it
 if(pat.z<-1.5){float pf=fract(atan(vRest.x,vRest.z+.5)/6.2831853*22.),dp=smoothstep(98.5,90.,vRest.y);col*=1.-.42*dp*exp(-pf*9.);if(vRest.y>98.5)col*=1.-.35*(1.-smoothstep(.02,.14,vRest.y-98.5));}
 // sewn seams: a groove, with the cloth gathered a little beside it
 if(tag<.5&&crease.x>0.&&cloth.w!=3.3){vec3 sg;float sd=seamAt(vRest,sg);if(sd<1.2){float gr=1.-smoothstep(.0,.10,sd);col*=1.-.26*gr;clothG+=sg*(exp(-pow((sd-.16)/.12,2.))*.5)/max(cloth.y,.2);clothG+=vec3(0.,1.,.6)*sin(dot(vRest,vec3(0.,7.,9.))+3.*cn(vRest))*.10*exp(-sd*2.2)/max(cloth.y,.2);}}
 // a denim jacket: the yoke across the chest, two seams running down from it, and a flap pocket on each side
 if(front>4.5&&tag<.5&&!slv){float ax=abs(vRest.x),y=vRest.y,g_=9.,t_=9.;if(vRestN.z>-.2){float yk=y-(127.5-.10*ax);g_=min(g_,abs(yk));t_=min(t_,abs(yk+.35));if(yk<0.&&y>97.){float a1=abs(ax-(12.6-.05*(127.-y))),a2=abs(ax-(6.4-.07*(127.-y)));g_=min(g_,min(a1,a2));t_=min(t_,min(abs(a1-.32),abs(a2-.32)));}
   vec2 b=vec2(ax-9.6,y-121.5);float fl=max(abs(b.x)-3.4,max(b.y-4.6,-b.y-.1+.55*abs(b.x)-1.9));g_=min(g_,abs(fl));t_=min(t_,abs(fl+.32));}else{float yk=y-131.;g_=min(g_,abs(yk));t_=min(t_,abs(yk+.35));}
  float bd=y-99.;g_=min(g_,abs(bd));t_=min(t_,abs(bd+.35));col*=1.-.48*(1.-smoothstep(.03,.17,g_));col*=1.+.30*exp(-pow((g_-.45)/.22,2.))*cn(vRest*4.);float da=smoothstep(.2,.34,abs(fract((vRest.x*.8+vRest.y)*2.9)-.5));col=mix(col,vec3(.46,.27,.10),(1.-smoothstep(.02,.055,t_))*da*.8);col*=.86+.28*cn(vRest*vec3(2.,.7,2.));col=mix(col,col*1.35+vec3(.02),.5*smoothstep(.55,.85,cn(vRest*.45)));}
 if(front>4.5&&tag<.5&&slv){float ln=dot(vRest,vec3(.7643*sign(vRest.x),-.6428,.0523)),an=atan(wp.x,wp.z),r_=length(wp.xz);col*=.84+.32*cn(vec3(wp.x,wp.y*.35,wp.z)*2.2);col=mix(col,col*1.35+vec3(.02),.4*smoothstep(.45,.9,cn(vec3(wp.x*.6,wp.y*.22,wp.z*.6))));float el=exp(-pow((abs(vRest.x)-36.)/5.,2.));col=mix(col,col*1.4+vec3(.03),.45*el*smoothstep(.3,.8,cn(vRest*.8)));float sm_=abs(sin((an-2.2)*.5))*2.*max(r_,4.);float g_=min(sm_,abs(d-4.6));col*=1.-.42*(1.-smoothstep(.03,.17,g_));col*=1.+.28*exp(-pow((g_-.45)/.22,2.))*cn(vRest*4.);float da=smoothstep(.2,.34,abs(fract((d+an*3.)*2.9)-.5));col=mix(col,vec3(.46,.27,.10),(1.-smoothstep(.02,.055,min(abs(sm_-.35),abs(d-4.25))))*da*.8);}
 // worn denim: paler where it is rubbed, dark at the seams
 if(pat.z>.5&&front<4.5&&tag<.5){float wear=smoothstep(.35,.9,vRestN.z)*(exp(-pow((up-68.)/17.,2.))+.8*exp(-pow((up-46.)/9.,2.)))*(.55+.45*cn(vRest*.35));float w2=smoothstep(.55,.85,cn(vRest*vec3(.9,2.4,.9)))*exp(-pow((up-84.)/6.,2.))*smoothstep(.4,.9,vRestN.z);col=mix(col,col*1.5+vec3(.05,.055,.06),clamp(wear*.5+w2*.35,0.,.75));col*=.88+.24*cn(vRest*vec3(3.,.4,3.));
  
  // how jeans are made: the fly, curved front pockets, patch pockets behind, side seams, all in thread
  float ax=abs(vRest.x),side_=abs(vRest.z+.8),sew=9.,groove=9.;vec3 thr=vec3(.46,.27,.10);
  if(up>76.&&vRestN.z>.15){float fl=vRest.x<3.6&&vRest.x>-.2?1.:0.;float fy=up-84.;float J=fy>4.?abs(vRest.x-3.1):abs(length(vec2(vRest.x,fy-4.)*vec2(1.,.85))-3.1);if(fl>.5&&fy>.6)sew=min(sew,J);groove=min(groove,abs(vRest.x)+(up<86.?9.:0.));
   float pk=length(vec2(ax-14.8,(up-97.5)*.95))-7.6;if(ax>6.&&up<97.)groove=min(groove,abs(pk)),sew=min(sew,abs(abs(pk+.38)-.0));}
  if(vRestN.z<-.15&&up<92.&&up>72.){vec2 b=vec2(ax-8.6,up-83.5);float px_=abs(b.x)-5.4,py_=max(b.y-6.,-b.y-6.5+.32*(5.4-abs(b.x)));float pp=max(px_,py_);groove=min(groove,abs(pp));sew=min(sew,min(abs(pp+.3),abs(pp+.75)));col*=pp<0.?.97:1.;}
  if(up<96.){float ss=abs(vRestN.z)<.5?side_:9.;groove=min(groove,ss);}
  col*=1.-.42*(1.-smoothstep(.03,.16,groove));col*=1.+.22*exp(-pow((groove-.42)/.2,2.))*cn(vRest*vec3(4.));
  float da=smoothstep(.2,.34,abs(fract((vRest.x*.7+vRest.y+vRest.z*.5)*3.1)-.5));col=mix(col,thr,(1.-smoothstep(.02,.055,sew))*da*.8);}
 clothRough=1.;
 if(cloth.x>1.85&&cloth.x<1.95&&tag<.5&&vRestN.z>.1&&abs(vRest.x)<13.&&vRest.y>94.&&vRest.y<136.&&abs(vRest.x)<4.4+.02*(vRest.y-92.)&&d<1.5){float tape=1.-smoothstep(.95,1.05,d);col=mix(col,vec3(.018),tape);float tee=(1.-smoothstep(.30,.36,d))*smoothstep(.28,.36,abs(fract(vRest.y*2.6)-.5));col=mix(col,vec3(.62,.60,.56),tee);clothRough=mix(1.,.45,tee);col*=1.-.5*exp(-pow((d-1.15)/.07,2.));}
 // trousers are pressed: one sharp line down the front of each leg, and one behind
 if(front>3.5&&front<4.5&&tag<.5&&vRest.y<92.){float cx=abs(vRest.x)-(9.4+.128*(84.-vRest.y)),k=exp(-cx*cx*3.2)*smoothstep(92.,80.,vRest.y);clothG.x+=sign(vRest.x)*sign(cx)*(1.-exp(-cx*cx*60.))*k*.42/max(cloth.y,.2)*sign(vRestN.z);col*=1.+.10*exp(-cx*cx*40.)*smoothstep(92.,80.,vRest.y);}
 if(front>1.5&&front<2.5){if(tag<.5&&vRestN.z>.2&&vRest.y<112.5&&vRest.y>99.5&&vRest.x>0.&&vRest.x<3.)col*=1.-.5*(1.-smoothstep(.04,.16,abs(vRest.x-1.5)));}
 else if(front>.5&&front<1.5&&tag<.5&&vRestN.z>.2&&vRest.y<139.&&abs(vRest.x)<4.){float e=abs(vRest.x-1.7),f=abs(vRest.x+1.7);col*=1.-.38*(1.-smoothstep(.03,.12,e));float dh=smoothstep(.2,.3,abs(fract(vRest.y*2.4)-.5));col*=1.-.16*dh*(1.-smoothstep(.02,.05,min(abs(vRest.x-1.4),abs(vRest.x+1.4))));}
 if(tag<.5){
  float line=0.;
  if(cloth.w>.5&&d>.05&&d<cloth.w&&!(cloth.x>1.85&&cloth.x<1.95&&vRest.y>102.&&abs(vRest.x)<30.)&&!(pat.z<-.5&&cloth.w<5.&&vRest.y>118.&&abs(vRest.x)<30.)){ // ribs, running away from the edge
   float ang=slv?atan(wp.x,wp.z)*4.:vRest.y>120.&&abs(vRest.x)<17.?atan(vRest.x,vRest.z-1.)*8.:vRest.y<118.&&abs(vRest.x)<26.&&vRest.y>60.?atan(vRest.x,vRest.z+.5)*15.:abs(vRest.x)>30.?atan(vRest.y-111.,vRest.z-12.)*4.2:atan(abs(vRest.x)-15.,vRest.z+3.)*5.;
   float r=cos(ang*7.5);col*=.72+.28*smoothstep(-.8,.4,r);{vec3 rd=slv?normalize(wB*wp.z-wC*wp.x):vRest.y>120.&&abs(vRest.x)<17.?normalize(vec3(vRest.z-1.,0.,-vRest.x)):vec3(cos(ang),0.,-sin(ang));clothG+=rd*sin(ang*7.5)*.10;}line=1.-smoothstep(.0,.12,abs(d-cloth.w+.1));}
  else if(front>.5&&front<3.5&&vRest.y>131.&&abs(vRest.x)<15.){} // (a collar covers this seam)
  else if(pat.w<.5){float h1=pat.z>.5?1.35:2.05,s1=abs(d-h1),s2=abs(d-h1-.32);float dash=smoothstep(.18,.32,abs(fract((vRest.x+vRest.y+vRest.z)*2.6)-.5));vec3 th=pat.z>.5?vec3(.42,.24,.09):col*1.25;col=mix(col,th,(1.-smoothstep(.025,.055,min(s1,s2)))*dash*.7);col*=1.-.22*(1.-smoothstep(.0,.22,s1));line=0.;}
  else {float s1=abs(d-.7);col*=1.-.35*(1.-smoothstep(.02,.07,s1));}
  col*=1.-.35*line;
 } else if(tag<2.5){col=mix(second,vec3(.85,.83,.78),.5);relief=0.;clothRough=.35;if(pat.x<.5)col=mix(col,diffuseColor.rgb,.35);}
 else if(tag<3.5){col=soleC*(.92+.08*cn(vRest*3.));relief=0.;clothRough=.7;float gr=smoothstep(.75,.95,abs(sin(vRest.y*9.)))*step(vRest.y,.6);col*=1.-.18*gr;if(vRest.y<-1.)col*=.8;}
 else if(tag<4.5){col=mix(soleC,vec3(1.),.1)*.95;relief*=.5;}
 else { // a rolled collar, knitted in thick ribs
  vec3 rd=normalize(vec3(vRest.z+.5,0.,-vRest.x));float an=atan(vRest.x,vRest.z+.5)*34.,r=cos(an);col*=.66+.36*smoothstep(-.75,.5,r);clothG+=rd*sin(an)*.17;col*=.93+.10*smoothstep(-.6,.6,sin(vRest.y*7.+an*.5));}
 clothG*=relief*(tag<.5?smoothstep(.02,.12,vInfo.x*20.4):1.);
 // quilted: filled tubes, sewn flat between, the thin cloth gathered into small puckers either side of the stitches
 if(quilt>.5&&tag<.5){float P_=slv?6.2:6.8,u_=slv?-wp.y/6.2:(vRest.y-94.)/6.8,o_=u_-floor(u_+.5),ds=abs(o_)*P_;vec3 ax=slv?-wA:vec3(0.,1.,0.),ta=slv?normalize(wB*wp.z-wC*wp.x+1e-5):normalize(vec3(vRestN.z,0.,-vRestN.x)+1e-5);
  float al2=slv?atan(wp.x,wp.z)*7.5:atan(vRest.x/18.,(vRest.z+.5)/12.)*17.,row=floor(u_+.5),n1=cn(vec3(al2*.55,row*7.,u_*.6)),n2=cn(vec3(al2*1.9,row*3.+5.,u_*1.7)),fade=smoothstep(.0,2.2,d);
  float ph=al2*4.3+n1*9.,pk=exp(-ds/.85)*(.35+.9*n2);clothG+=fade*(ax*sign(o_)*1.25*exp(-ds/.42)+ta*cos(ph)*.62*pk-ax*sign(o_)*sin(ph)*.10*pk);
  clothG+=fade*(ta*(cn(vec3(al2*.8,vRest.y*.5,3.))-.5)*.34+ax*(cn(vec3(al2*.5,vRest.y*.9,9.))-.5)*.22);
  float st_=exp(-pow(ds/.055,2.))*smoothstep(.18,.34,abs(fract(al2*2.6)-.5));col*=1.-fade*(.40*exp(-ds/.34)+.12*pk*(.5+.5*sin(ph)));col=mix(col,col*.55,st_*fade*.8);clothO*=1.-.25*fade*exp(-ds/.6);}
 if(crease.x>0.&&tag<.5){float bend=mix(.6,.32,step(vRest.y,84.))+.75*exp(-pow((vRest.y-48.)/9.,2.))*step(vRest.y,84.)+.7*exp(-pow((vRest.y-22.)/12.,2.))*step(vRest.y,60.)+.8*exp(-pow((abs(vRest.x)-36.)/9.,2.))*step(84.,vRest.y);bend*=smoothstep(0.,3.,d);const float e=.35;float c0=crs(vRest);vec3 g=vec3(crs(vRest+vec3(e,0.,0.))-c0,crs(vRest+vec3(0.,e,0.))-c0,crs(vRest+vec3(0.,0.,e))-c0)/e;clothG+=g*crease.x*bend*2.2*calm;clothO*=mix(1.,clamp(1.+.95*(c0+.70),.55,1.12),min(1.,crease.x*2.5));}
 diffuseColor.rgb=clamp(col,0.,1.); }`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=clamp(roughness*clothRough,.2,1.);')
        .replace('#include <normal_fragment_maps>', `{ vec3 px=dFdx(-vViewPosition),py=dFdy(-vViewPosition),rx=dFdx(vRest),ry=dFdy(vRest);float hx=dot(clothG,rx),hy=dot(clothG,ry);vec3 r1=cross(py,normal),r2=cross(normal,px);float dt=dot(px,r1),s=length(px)/max(1e-6,length(rx));normal=normalize(abs(dt)*normal-sign(dt)*(hx*r1+hy*r2)*s*faceDirection); }`)
        .replace('#include <aomap_fragment>', '{ float o_=mix(clothO,1.,.12);reflectedLight.indirectDiffuse*=o_;reflectedLight.indirectSpecular*=o_*o_;reflectedLight.directDiffuse*=mix(.55,1.,smoothstep(0.,.75,clothO)); }')
        .replace('#include <opaque_fragment>', 'if(!(outgoingLight.r>=0.&&outgoingLight.g>=0.&&outgoingLight.b>=0.&&outgoingLight.r+outgoingLight.g+outgoingLight.b<1e4))outgoingLight=diffuseColor.rgb*.3;outgoingLight=min(outgoingLight,vec3(3.5));\n#include <opaque_fragment>');
    };
    m.customProgramCacheKey = () => 'riptide-cloth';
    return m;
  }

  // ----- fitting it to the person -----
  const slim = (() => { let P = null; return () => { if (P) return P; const { H, A } = Human.data; P = new Float32Array(A.pos); const on = A.bsOn, s = -1.05 * H.bsMax[0] / 32767; for (let i = 0; i < on.length; i++) for (let a = 0; a < 3; a++) P[on[i] * 3 + a] += A.bsF[i * 3 + a] * s; return P; }; })();
  const normals = (P, idx) => { const N = new Float32Array(P.length); for (let i = 0; i < idx.length; i += 3) { const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; for (const q of [a, b, c]) { N[q] += x; N[q + 1] += y; N[q + 2] += z; } } for (let i = 0; i < N.length; i += 3) { const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1; N[i] /= l; N[i + 1] /= l; N[i + 2] /= l; } return N; };
  const hash = (P, size, skip) => { const m = new Map(); for (let i = 0; i < P.length / 3; i++) { if (skip?.[i]) continue; const k = (Math.floor(P[i * 3] / size) + 128) * 65536 + (Math.floor(P[i * 3 + 1] / size) + 64) * 256 + Math.floor(P[i * 3 + 2] / size) + 128; const l = m.get(k); l ? l.push(i) : m.set(k, [i]); } return m; };
  const nearest = (m, P, x, y, z, size, r) => { let b = -1, d = r * r; const X = Math.floor(x / size) + 128, Y = Math.floor(y / size) + 64, Z = Math.floor(z / size) + 128; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) { const l = m.get((X + i) * 65536 + (Y + j) * 256 + Z + k); if (l) for (const q of l) { const e = (P[q * 3] - x) ** 2 + (P[q * 3 + 1] - y) ** 2 + (P[q * 3 + 2] - z) ** 2; if (e < d) { d = e; b = q; } } } return b; };
  // Tops were left to settle on the average body with its arms down; that is taken back to the scans' stance, where
  // it is fitted, by undoing how each point is carried. (cutOf: where each was cut from, which the weave goes by)
  const cutOf = w => w.posed ? w.cut0 ||= (() => { const X = new Float32Array(w.n * 3); for (let i = 0; i < w.n; i++) for (let a = 0; a < 3; a++) X[i * 3 + a] = w.clo[a] + w.cut[i * 3 + a] / 65535 * (w.chi[a] - w.clo[a]); return X; })() : restOf(w);
  const usual = () => usual.M ||= Human.stance(Human.data.H.joints.map(j => Human.V3(...j)));
  function carried(w, M, i, m) { const e = m.elements; e.fill(0); for (let k = 0; k < 4; k++) { const q = w.sw[i * 4 + k]; if (q) { const b = M[w.si[i * 4 + k]].elements; for (let j = 0; j < 16; j++) e[j] += b[j] * q; } } return m; }
  const asWorn = (w, X, M) => { const Q = new Float32Array(w.n * 3), m = new T.Matrix4(), v = new T.Vector3(); for (let i = 0; i < w.n; i++) { v.fromArray(X, i * 3).multiplyScalar(CM).applyMatrix4(carried(w, M, i, m)); Q[i * 3] = v.x / CM; Q[i * 3 + 1] = v.y / CM; Q[i * 3 + 2] = v.z / CM; } return Q; };
  const unposed = w => { if (!w.si) weigh(w); const X = new Float32Array(w.n * 3), M = usual(), m = new T.Matrix4(), v = new T.Vector3(); for (let i = 0; i < w.n; i++) { v.set(...[0, 1, 2].map(a => (w.lo[a] + w.pos[i * 3 + a] / 65535 * (w.hi[a] - w.lo[a])) * CM)).applyMatrix4(carried(w, M, i, m).invert()); X[i * 3] = v.x / CM; X[i * 3 + 1] = v.y / CM; X[i * 3 + 2] = v.z / CM; } return X; };
  const restOf = w => w.rest0 ||= w.posed ? unposed(w) : (() => { const X = new Float32Array(w.n * 3); for (let i = 0; i < w.n; i++) for (let a = 0; a < 3; a++) X[i * 3 + a] = w.lo[a] + w.pos[i * 3 + a] / 65535 * (w.hi[a] - w.lo[a]);
    // a fold in a sleeve or a leg that has closed over itself is eased open
    if (!w.lift) { const SP = slim(), SN = Human.slimN ||= Human.normalsOf(SP), BN = Human.bodyN ||= Human.normalsOf(Human.data.A.pos), I = w.idx, limb = i => Math.abs(X[i * 3]) > 27 || (w !== C.skirt && w !== C.longskirt && w !== C.pleats && w !== C.dress && X[i * 3 + 1] < 78), at = new Float32Array(w.n), E = joined(w);
      for (let i = 0; i < I.length; i += 3) { const p = I[i], q = I[i + 1], r = I[i + 2]; if (!limb(p) || w.own[p] !== p || w.own[q] !== q || w.own[r] !== r) continue; const u = [0, 1, 2].map(a => X[q * 3 + a] - X[p * 3 + a]), v = [0, 1, 2].map(a => X[r * 3 + a] - X[p * 3 + a]), m = [0, 0, 0]; for (let k = 0; k < 5; k++) for (let a = 0; a < 3; a++) m[a] += BN[w.by[p * 5 + k] * 3 + a] * w.bw[p * 5 + k];
        const nx = u[1] * v[2] - u[2] * v[1], ny = u[2] * v[0] - u[0] * v[2], nz = u[0] * v[1] - u[1] * v[0]; if (nx * m[0] + ny * m[1] + nz * m[2] < .12 * Math.hypot(nx, ny, nz) * Math.hypot(...m)) at[p] = at[q] = at[r] = 1; }
      // under the arm, where cloth bunches once the arm comes down, it is laid smooth
      const pit = new Float32Array(w.n); if (X.length && w !== C.skirt && w !== C.longskirt && w !== C.pleats) for (let i = 0; i < w.n; i++) { const ax = Math.abs(X[i * 3]) - 19.5, y = X[i * 3 + 1] - 117.5; pit[i] = clamp((9.5 - Math.hypot(ax, y * .9, 0)) / 4, 0, 1); if (X[i * 3 + 1] < 104) pit[i] = 0; }
      for (let k = 1; k < 5; k++) { const b = at.slice(); for (const e of E) { const p = Math.floor(e / 65536), q = e % 65536, f = 1 - k * .2; if (at[p] > b[q] && b[q] === 0) b[q] = f; if (at[q] > b[p] && b[p] === 0) b[p] = f; } at.set(b); }
      for (let i = 0; i < w.n; i++) at[i] = Math.max(at[i], pit[i]);
      const S = new Float32Array(w.n * 3), c = new Uint16Array(w.n), was = X.slice(); for (let pass = 0; pass < 24; pass++) { S.fill(0); c.fill(0); for (const e of E) { const p = Math.floor(e / 65536), q = e % 65536; if (!at[p] && !at[q]) continue; for (let a = 0; a < 3; a++) { S[p * 3 + a] += X[q * 3 + a]; S[q * 3 + a] += X[p * 3 + a]; } c[p]++; c[q]++; } for (let i = 0; i < w.n; i++) if (at[i] && c[i]) for (let a = 0; a < 3; a++) X[i * 3 + a] += .6 * at[i] * (S[i * 3 + a] / c[i] - X[i * 3 + a]);
        // (never into the body it was cut on)
        if (pass % 4 === 3) for (let i = 0; i < w.n; i++) if (at[i]) { let h = 0, s = 0, nx = 0, ny = 0, nz = 0; for (let k = 0; k < 5; k++) { const b = w.by[i * 5 + k] * 3, q = w.bw[i * 5 + k]; if (!q) continue; s += q; nx += SN[b] * q; ny += SN[b + 1] * q; nz += SN[b + 2] * q; h += q * ((X[i * 3] - SP[b]) * SN[b] + (X[i * 3 + 1] - SP[b + 1]) * SN[b + 1] + (X[i * 3 + 2] - SP[b + 2]) * SN[b + 2]); } h /= s; const l = Math.hypot(nx, ny, nz) || 1; if (h < .45) { X[i * 3] += nx / l * (.45 - h); X[i * 3 + 1] += ny / l * (.45 - h); X[i * 3 + 2] += nz / l * (.45 - h); } } }
      for (let i = 0; i < w.n; i++) if (w.own[i] !== i) for (let a = 0; a < 3; a++) X[i * 3 + a] += X[w.own[i] * 3 + a] - was[w.own[i] * 3 + a]; }
    return X; })();
  function fit(name, S, under, beneath, still, piece) {
    const close = clamp(num(piece?.close, 0) / 100, -.6, .95);
    const trousers = !!WEARS.bottom[name] && !/skirt|pleats/.test(name), w = C[name], XR = restOf(w), X0 = w.posed ? cutOf(w) : XR, X = new Float32Array(XR), R = slim(), n = w.n, gap = w.layer > 1 ? .45 : .16, move = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { let s = 0; for (let k = 0; k < 5; k++) { const b = w.by[i * 5 + k] * 3, q = w.bw[i * 5 + k]; s += q; for (let a = 0; a < 3; a++) move[i * 3 + a] += (S.P[b + a] - R[b + a]) * q; } for (let a = 0; a < 3; a++) move[i * 3 + a] /= s; }
    if (!w.lift) { even(w, move, 3, /skirt|pleats|dress|coat/.test(name) ? 40 : w.layer > 1 || w.kind === 'woven' && !trousers ? 26 : w.posed ? 16 : 6, .5); follow(w, move, 3); }
    for (let i = 0; i < n; i++) { let nx = 0, ny = 0, nz = 0, px = 0, py = 0, pz = 0, s = 0; for (let k = 0; k < 5; k++) { const b = w.by[i * 5 + k] * 3, q = w.bw[i * 5 + k]; if (!q) continue; s += q; nx += S.N[b] * q; ny += S.N[b + 1] * q; nz += S.N[b + 2] * q; px += S.P[b] * q; py += S.P[b + 1] * q; pz += S.P[b + 2] * q; }
      const o = i * 3; X[o] += move[o]; X[o + 1] += move[o + 1]; X[o + 2] += move[o + 2]; if (w.lift) continue; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l; const h = (X[o] - px / s) * nx + (X[o + 1] - py / s) * ny + (X[o + 2] - pz / s) * nz; if (!w.lift && !w.posed && w.kind !== 'silk' && h > gap) { const ax = Math.abs(X0[o]), k = clamp((ax - (name === 'chunky' ? 13 : 9.5)) / 6, 0, 1) * clamp((44 - ax) / 14, 0, 1) * (X0[o + 1] > 100 ? 1 : 0) * .62; if (k) { const p = (h - gap) * k; X[o] -= nx * p; X[o + 1] -= ny * p; X[o + 2] -= nz * p; } }
      // tucked in, it draws in at the waistband
      if (beneath?.tuck && h > gap) { const k = clamp((beneath.tuck + 6 - X[o + 1]) / 5, 0, 1) * (Math.abs(X0[o]) < 24 ? .98 : 0); if (k) { const p = (h - gap + .25) * k; X[o] -= nx * p; X[o + 1] -= ny * p; X[o + 2] -= nz * p; } }
      // under a jacket a top lies close, but for what shows down the front
      if (beneath?.over && h > gap) { const k = .88 * clamp((Math.abs(X0[o]) - 6.5) / 5, 0, 1) + (X0[o + 2] < 0 ? .88 * clamp((6.5 - Math.abs(X0[o])) / 3, 0, 1) * clamp((138 - X0[o + 1]) / 4, 0, 1) : 0), p = (h - gap) * Math.min(.88, k); X[o] -= nx * p; X[o + 1] -= ny * p; X[o + 2] -= nz * p; }
      // cut closer than it was, or looser; trousers sit close at the waistband
      const snug = trousers ? Math.max(close, .92 * clamp((X0[o + 1] - 93) / 7, 0, 1)) : close; if (snug && h > gap && !w.lift) { const p = Math.max(0, trousers && beneath?.holds && snug > close ? h - gap - .5 : h - gap) * snug; X[o] -= nx * p; X[o + 1] -= ny * p; X[o + 2] -= nz * p; }
      if (h < gap && h > -3) { const p = Math.min(gap - h, .8); X[o] += nx * p; X[o + 1] += ny * p; X[o + 2] += nz * p; } }
    // a loose top hangs from the chest rather than following the body in under it
    const HANG = { sweater: .15, chunky: .08, hoodie: .13, jacket: .12, shirt: .20, longsleeve: .28, tee: .24 }[name]; if (HANG && !w.posed) {
      const NS = 40, NB = 20, top = 124, rows = Array.from({ length: NB }, () => new Float32Array(NS)), on = i => { const ax = Math.abs(X0[i * 3]), y = X0[i * 3 + 1]; return y < top && y > 84 && ax < (y > 108 ? 17.5 : 23); }, at = i => { const x = X[i * 3], z = X[i * 3 + 2] + 1.5; return [Math.hypot(x, z), (Math.atan2(x, z) / 6.28319 + 1) % 1 * NS, (top - X0[i * 3 + 1]) / 2]; };
      for (let i = 0; i < n; i++) if (w.own[i] === i && on(i)) { const [r, a, b] = at(i), q = rows[Math.min(NB - 1, Math.floor(b))], k = Math.floor(a) % NS; q[k] = Math.max(q[k], r); }
      for (const q of rows) for (let k = 0; k < NS; k++) if (!q[k]) q[k] = Math.max(q[(k + 1) % NS], q[(k + NS - 1) % NS]);
      for (let b = 1; b < NB; b++) for (let k = 0; k < NS; k++) rows[b][k] = Math.max(rows[b][k], rows[b - 1][k] - HANG * 2);
      for (let pass = 0; pass < 3; pass++) for (let b = 0; b < NB; b++) { const q = rows[b].slice(); for (let k = 0; k < NS; k++) rows[b][k] = .5 * q[k] + .25 * (q[(k + 1) % NS] + q[(k + NS - 1) % NS]); }
      const lift = new Float32Array(n); for (let i = 0; i < n; i++) if (on(i)) { const [r, a, b] = at(i), b0 = clamp(b - .5, 0, NB - 1), j = Math.min(NB - 2, Math.floor(b0)), v = b0 - j, a0 = (a - .5 + NS) % NS, k = Math.floor(a0) % NS, k1 = (k + 1) % NS, u = a0 - Math.floor(a0), want = mix(mix(rows[j][k], rows[j][k1], u), mix(rows[j + 1][k], rows[j + 1][k1], u), v); lift[i] = Math.max(0, want - r) * .86 * clamp((top - X0[i * 3 + 1]) / 5, 0, 1); }
      even(w, lift, 1, 5, .5); for (let i = 0; i < n; i++) if (lift[i] > 0 && on(i)) { const x = X[i * 3], z = X[i * 3 + 2] + 1.5, r = Math.hypot(x, z) || 1; X[i * 3] += x / r * lift[i]; X[i * 3 + 2] += z / r * lift[i]; }
    }
    // a roll neck lies close round this person's own neck, all the way up (the jaw and the chin above it left out)
    if (name === 'turtleneck') { const NS = 32, NB = 8, LOW = 141, STEP = 1.5, P = S.P, mid = v => { const u = clamp((v - LOW) / 11, 0, 1); return mix(.7, -.9, u); }, bin = (x, y, z) => [(Math.atan2(x, z - mid(y)) / 6.28319 + 1) % 1 * NS, (y - LOW) / STEP, Math.hypot(x, z - mid(y))], grid = v => Array.from({ length: NB }, () => new Float32Array(NS).fill(v)), neck = grid(0), cloth = grid(99);
      // (its top edge runs level: up under the chin, and no higher than the jaw at the sides)
      for (let i = 0; i < n; i++) { const x0 = X0[i * 3], z0 = X0[i * 3 + 2]; if (X0[i * 3 + 1] < LOW || Math.hypot(x0, z0) > 12.5 || Math.abs(x0) > 11.5) continue; const y = X[i * 3 + 1], up = 1.7 * clamp((y - 143) / 5, 0, 1) * clamp((X[i * 3 + 2] - 1) / 6, 0, 1); X[i * 3 + 1] = (y > 150 ? 150 + (y - 150) * .45 : y) + up; }
      for (let i = 0; i < Human.data.H.n; i++) { const y = P[i * 3 + 1]; if (y < LOW - 1 || y > LOW + NB * STEP) continue; const [a, b, r] = bin(P[i * 3], y, P[i * 3 + 2]); if (r > 9.4) continue; const q = neck[clamp(Math.floor(b), 0, NB - 1)], k = Math.floor(a) % NS; q[k] = Math.max(q[k], r); }
      // (where the chin or the jaw comes out over it the neck is as wide as just below)
      for (let b = 1; b < NB; b++) for (let k = 0; k < NS; k++) { const l = neck[b - 1][k]; if (l && (!neck[b][k] || neck[b][k] > l + .15)) neck[b][k] = l; } for (const q of neck) for (let k = 0; k < NS; k++) if (!q[k]) q[k] = 99;
      for (let i = 0; i < n; i++) { const y = X[i * 3 + 1]; if (y < LOW - 2 || Math.hypot(X0[i * 3], X0[i * 3 + 2]) > 12.5 || Math.abs(X0[i * 3]) > 11.5) continue; const [a, b, r] = bin(X[i * 3], y, X[i * 3 + 2]); const q = cloth[clamp(Math.floor(b), 0, NB - 1)], k = Math.floor(a) % NS; q[k] = Math.min(q[k], r); }
      const far = cloth.map((q, b) => q.map((r, k) => { let l = r; for (let d = 1; l > 50 && d < 4; d++) l = Math.min(q[(k + d) % NS], q[(k + NS - d) % NS]); return l > 50 ? 0 : Math.max(0, l - neck[b][k] - .16); }));
      for (let pass = 0; pass < 3; pass++) for (const q of far) { const o = q.slice(); for (let k = 0; k < NS; k++) q[k] = .5 * o[k] + .25 * (o[(k + 1) % NS] + o[(k + NS - 1) % NS]); }
      const pull = new Float32Array(n); for (let i = 0; i < n; i++) { const x = X[i * 3], y = X[i * 3 + 1], z = X[i * 3 + 2]; if (y < LOW || Math.hypot(X0[i * 3], X0[i * 3 + 2]) > 12.5 || Math.abs(X0[i * 3]) > 11.5) continue; const [a, b, r] = bin(x, y, z), u = (a - .5 + NS) % NS, k = Math.floor(u), v = clamp(b - .5, 0, NB - 1.001), c = Math.floor(v), at = q => mix(q[k % NS], q[(k + 1) % NS], u - k); pull[i] = mix(at(far[c]), at(far[Math.min(NB - 1, c + 1)]), v - c) * clamp((y - LOW) / 4, 0, 1) * clamp((8.7 - r) / 1.1, 0, 1); }
      even(w, pull, 1, 5, .5); for (let i = 0; i < n; i++) if (pull[i] > 0) { const x = X[i * 3], z = X[i * 3 + 2] - mid(X[i * 3 + 1]), l = Math.hypot(x, z) || 1; X[i * 3] -= x / l * pull[i]; X[i * 3 + 2] -= z / l * pull[i]; } }
    // how far a place is from the nearest edge, a hem that was taken up included
    const C0 = cutOf(w), [upTo, outTo] = piece ? trimOf(name, piece) : [-99, 999], inside = q => { const x = C0[q * 3], y = C0[q * 3 + 1], z = C0[q * 3 + 2]; return Math.min(w.info[q * 4] / 12.5, onArm(x, y) && y > 84 ? outTo - along(x, y, z) : y - upTo); };
    // clear of what is worn beneath it, pushed out smoothly rather than point by point, and that hidden where this lies over it
    const push = new Float32Array(n * 3); let pushed = false;
    // (tops are kept clear of each other as they hang)
    if (w.posed) for (const u of under) if (!u.w.lift) { if (!w.si) weigh(w); if (!u.w.si) weigh(u.w); const m = new T.Matrix4(), v = new T.Vector3(), Q = asWorn(w, X, still), U = asWorn(u.w, u.X, still), UN = normals(U, u.w.idx), waist = !!WEARS.bottom[u.name] && (WEARS.top[name] || name === 'vest') && u.name !== 'pleats', clear = u.name === 'pleats' ? 1.5 : /skirt/.test(u.name) ? 1.1 : .42, H = hash(U, 2.4, u.skip), was = Q.slice(), low = !!WEARS.bottom[u.name];
      // (a pleat faces every way, so what lies on pleats goes straight out from the hips)
      if (u.name === 'pleats') for (let i = 0; i < UN.length; i += 3) { const l = Math.hypot(U[i] / 1.3, U[i + 2] + 1) || 1; UN[i] = U[i] / 1.3 / l; UN[i + 1] = 0; UN[i + 2] = (U[i + 2] + 1) / l; }
      for (let pass = 0; pass < 6; pass++) { const p = new Float32Array(n * 3); let any = false; for (let i = 0; i < n; i++) { if (w.own[i] !== i || waist && inside(i) > 7 || low && pass === 5 && onArm(C0[i * 3], C0[i * 3 + 1])) continue; const o = i * 3, q = nearest(H, U, Q[o], Q[o + 1], Q[o + 2], 2.4, 2.4) * 3; if (q < 0) continue; const h = (Q[o] - U[q]) * UN[q] + (Q[o + 1] - U[q + 1]) * UN[q + 1] + (Q[o + 2] - U[q + 2]) * UN[q + 2]; if (h < clear) { const k = Math.min(clear - h, 2.4); for (let a = 0; a < 3; a++) p[o + a] = UN[q + a] * k; any = true; } } if (!any) break; if (pass === 5 && w.layer > 2) for (let i = 0; i < n; i++) if (inside(i) > 11) p[i * 3] = p[i * 3 + 1] = p[i * 3 + 2] = 0; if (pass < 5) even(w, p, 3, (pass < 3 ? 10 : 3) * (w.layer > 2 ? 3 : 1), .5); follow(w, p, 3); for (let i = 0; i < n * 3; i++) Q[i] += p[i] * (pass < 5 ? 1.25 : 1); }
      for (let i = 0; i < n; i++) if (w.own[i] === i) { const o = i * 3; if (Q[o] !== was[o] || Q[o + 1] !== was[o + 1] || Q[o + 2] !== was[o + 2]) { v.fromArray(Q, o).multiplyScalar(CM).applyMatrix4(carried(w, still, i, m).invert()); X[o] = v.x / CM; X[o + 1] = v.y / CM; X[o + 2] = v.z / CM; } } }
    if (w.posed && ends(name).sleeve > 40) cuffsOn(w, X, C0, S, still);
    for (const u of under) { if (w.posed) continue; const near = 2.2, m = hash(u.X, near); for (let i = 0; i < n; i++) { const o = i * 3, q = nearest(m, u.X, X[o], X[o + 1], X[o + 2], near, near); if (q < 0) continue; const nx = u.N[q * 3], ny = u.N[q * 3 + 1], nz = u.N[q * 3 + 2], h = (X[o] - u.X[q * 3]) * nx + (X[o + 1] - u.X[q * 3 + 1]) * ny + (X[o + 2] - u.X[q * 3 + 2]) * nz, g = w.lift ? -9 : .3; if (h < g) { const p = Math.min(g - h, 2); if (p * p > push[o] ** 2 + push[o + 1] ** 2 + push[o + 2] ** 2) { push[o] = nx * p; push[o + 1] = ny * p; push[o + 2] = nz * p; pushed = true; } } } }
    if (pushed) { const E = w.idx; for (let pass = 0; pass < 6; pass++) { const s = new Float32Array(n * 3), c = new Uint16Array(n); for (let i = 0; i < E.length; i += 3) for (let e = 0; e < 3; e++) { const a = E[i + e], b = E[i + (e + 1) % 3]; for (let q = 0; q < 3; q++) { s[a * 3 + q] += push[b * 3 + q]; s[b * 3 + q] += push[a * 3 + q]; } c[a]++; c[b]++; } for (let i = 0; i < n; i++) if (c[i]) { const o = i * 3, l0 = Math.hypot(push[o], push[o + 1], push[o + 2]), l1 = Math.hypot(s[o], s[o + 1], s[o + 2]) / c[i]; if (l1 > l0 * .98) for (let q = 0; q < 3; q++) push[o + q] = s[o + q] / c[i]; } } for (let i = 0; i < n * 3; i++) X[i] += push[i]; }
    // a rim's inner side stays the same way behind its outer one, however the cloth has turned
    if (w.posed || name === 'pleats') { for (let i = 0; i < n; i++) { const q = w.own[i]; if (q !== i) for (let a = 0; a < 3; a++) X[i * 3 + a] = X[q * 3 + a] + XR[i * 3 + a] - XR[q * 3 + a]; } }
    else { const n0 = w.n0 ||= normals(X0, w.idx), n1 = normals(X, w.idx); for (let i = 0; i < n; i++) { const q = w.own[i] * 3, o = i * 3; if (q === o) continue; const l = (X0[o] - X0[q]) * n0[q] + (X0[o + 1] - X0[q + 1]) * n0[q + 1] + (X0[o + 2] - X0[q + 2]) * n0[q + 2]; for (let a = 0; a < 3; a++) X[o + a] = X[q + a] + X0[o + a] - X0[q + a] - l * n0[q + a] + Math.min(l, -.05) * n1[q + a]; }
      // and never comes out through the front of the cloth beside it
      const back = w.back ||= (() => { const b = new Int32Array(n).fill(-1), P = [], id = []; for (let i = 0; i < n; i++) if (w.own[i] === i) { P.push(X0[i * 3], X0[i * 3 + 1], X0[i * 3 + 2]); id.push(i); } const m = hash(P, 1.6); for (let i = 0; i < n; i++) if (w.own[i] !== i) { const q = nearest(m, P, X0[i * 3], X0[i * 3 + 1], X0[i * 3 + 2], 1.6, 1.6); if (q >= 0) b[i] = id[q]; } return b; })();
      for (let i = 0; i < n; i++) { const q = back[i] * 3, o = i * 3; if (q < 0) continue; const deep = q === w.own[i] * 3 ? .04 : .11, h = (X[o] - X[q]) * n1[q] + (X[o + 1] - X[q + 1]) * n1[q + 1] + (X[o + 2] - X[q + 2]) * n1[q + 2] + deep; if (h > 0) for (let a = 0; a < 3; a++) X[o + a] -= h * n1[q + a]; } }
    const N = normals(X, w.idx); for (const u of under) { if (w.posed && u.w.posed) { const m = hash(X0, 3); u.hide ||= new Uint8Array(u.X.length / 3); for (let i = 0; i < u.X0.length / 3; i++) { const q = nearest(m, X0, u.X0[i * 3], u.X0[i * 3 + 1], u.X0[i * 3 + 2], 3, 3); if (q >= 0 && inside(q) > (Math.abs(X0[q * 3]) < 20 && X0[q * 3 + 2] > -7 && name !== 'vest' ? (w.layer > 2 && sewn(w).sheet[w.own[q]] ? 10 : 17) : Math.abs(X0[q * 3]) > 34 ? 1.6 : 5)) u.hide[i] = 1; if (q >= 0 && inside(q) > 7 && sewn(w).sheet[w.own[q]]) (u.hush ||= new Uint8Array(u.X.length / 3))[i] = 1; } continue; } const m = hash(X, 2.6), waist = w.posed && WEARS.bottom[u.name] && (WEARS.top[name] || name === 'vest'), m5 = waist && hash(X, 5); u.hide ||= new Uint8Array(u.X.length / 3); if (waist) for (let i = 0; i < u.X.length / 3; i++) { const q = nearest(m5, X, u.X[i * 3], u.X[i * 3 + 1], u.X[i * 3 + 2], 5, 5); if (q >= 0 && inside(q) > (/skirt|pleats/.test(u.name) ? 1.3 : 6) && !onArm(C0[q * 3], C0[q * 3 + 1])) u.hide[i] = 1; } for (let i = 0; i < u.X.length / 3; i++) { const q = nearest(m, X, u.X[i * 3], u.X[i * 3 + 1], u.X[i * 3 + 2], 2.6, 2.6); if (q >= 0 && inside(q) > 2.2 && (X[q * 3] - u.X[i * 3]) * N[q * 3] + (X[q * 3 + 1] - u.X[i * 3 + 1]) * N[q * 3 + 1] + (X[q * 3 + 2] - u.X[i * 3 + 2]) * N[q * 3 + 2] > -.9) u.hide[i] = 1; } }
    let hide; if (beneath?.tuck) { hide = new Uint8Array(n); for (let i = 0; i < n; i++) if (X[i * 3 + 1] < beneath.tuck - .7 && !onArm(X0[i * 3], X0[i * 3 + 1])) hide[i] = 1; }
    // the same cloth as it lies with the arms out, for when an arm comes up
    let out = null; if (w.posed && ends(name).sleeve > 4) { out = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const q = w.own[i] * 3; for (let a = 0; a < 3; a++) out[i * 3 + a] = X0[q + a] - XR[q + a]; } }
    return { name, w, X, N, X0, hide, out, cut: C0 };
  }
  // the end of a long sleeve goes round this person's own wrist, with a little room all the way round
  function cuffsOn(w, X, C0, S, still) {
    if (!w.si) weigh(w); const { A, H } = Human.data, Q = asWorn(w, X, still), m = new T.Matrix4(), v = new T.Vector3(), W = new T.Vector3(), E = new T.Vector3(), AROUND = 20;
    for (const [side, arm] of [[1, 'Left'], [-1, 'Right']]) { const at = [], far = []; for (let i = 0; i < w.n; i++) { const x = C0[i * 3], y = C0[i * 3 + 1], l = w.info[i * 4] / 12.5; if (w.own[i] !== i || x * side < 38 || y < 84 || l > 7) continue; at.push(i); far.push(l); } if (at.length < 20) continue;
      // down the forearm as it stands, from the elbow to the hand
      const fore = H.boneAt[arm + 'ForeArm'], hand = H.boneAt[arm + 'Hand']; E.copy(S.J[fore]).multiplyScalar(CM).applyMatrix4(still[fore]).divideScalar(CM); W.copy(S.J[hand]).multiplyScalar(CM).applyMatrix4(still[hand]).divideScalar(CM); const U = W.clone().sub(E).normalize(), D1 = new T.Vector3(0, 0, 1).addScaledVector(U, -U.z).normalize(), D2 = new T.Vector3().crossVectors(U, D1), flat = p => { p.sub(W); return [p.dot(D1), p.dot(D2), p.dot(U)]; };
      const cloth = at.map(i => flat(v.fromArray(Q, i * 3))), skin = new Set(); for (const i of at) for (let j = 0; j < 5; j++) skin.add(w.by[i * 5 + j]);
      const on = []; for (const i of skin) { const t = m.elements; t.fill(0); let sum = 0; for (let k = 0; k < 4; k++) { const q = A.sw[i * 4 + k]; if (!q) continue; sum += q; const f = still[A.si[i * 4 + k]].elements; for (let j = 0; j < 16; j++) t[j] += f[j] * q; } for (let j = 0; j < 16; j++) t[j] /= sum; on.push(flat(v.fromArray(S.P, i * 3).multiplyScalar(CM).applyMatrix4(m).divideScalar(CM))); }
      const edge = cloth.filter((p, k) => far[k] < .3), low = edge.reduce((a, p) => a + p[2], 0) / (edge.length || 1), near = on.filter(p => p[2] > low - 5 && p[2] < low + 1.2); if (near.length < 8) continue;
      const mid = [0, 1].map(a => (Math.min(...near.map(p => p[a])) + Math.max(...near.map(p => p[a]))) / 2), out = new Float32Array(AROUND), turn = p => (Math.atan2(p[1] - mid[1], p[0] - mid[0]) / 6.283185 + 1) % 1 * AROUND; for (const p of near) { const k = Math.floor(turn(p)); for (let d = -1; d <= 1; d++) { const q = (k + d + AROUND) % AROUND; out[q] = Math.max(out[q], Math.hypot(p[0] - mid[0], p[1] - mid[1])); } }
      at.forEach((i, k) => { let f = clamp((6.5 - far[k]) / 4, 0, 1); f *= f * (3 - 2 * f); const p = cloth[k], x = p[0] - mid[0], y = p[1] - mid[1], r = Math.hypot(x, y), t = turn(p) - .5, a = Math.floor(t), g = t - a, need = mix(out[(a + AROUND) % AROUND], out[(a + 1) % AROUND], g) + .45, go = f * Math.max(0, need - r) / (r || 1); if (!go || r < .4) return; v.fromArray(Q, i * 3).addScaledVector(D1, x * go).addScaledVector(D2, y * go).multiplyScalar(CM).applyMatrix4(carried(w, still, i, m).invert()); X[i * 3] = v.x / CM; X[i * 3 + 1] = v.y / CM; X[i * 3 + 2] = v.z / CM; }); }
  }
  // each point's neighbours along the cloth, and a value evened out over them
  const joined = w => w.near ||= (() => { const s = new Set(); for (let i = 0; i < w.idx.length; i += 3) for (let e = 0; e < 3; e++) { const a = w.own[w.idx[i + e]], b = w.own[w.idx[i + (e + 1) % 3]]; if (a !== b) s.add(Math.min(a, b) * 65536 + Math.max(a, b)); } return Uint32Array.from(s); })();
  function even(w, V, k, passes, f) { const E = joined(w), n = w.n, S = new Float32Array(V.length), c = new Uint16Array(n); for (const e of E) { c[Math.floor(e / 65536)]++; c[e % 65536]++; } for (let p = 0; p < passes; p++) { S.fill(0); for (const e of E) { const a = Math.floor(e / 65536) * k, b = e % 65536 * k; for (let i = 0; i < k; i++) { S[a + i] += V[b + i]; S[b + i] += V[a + i]; } } for (let i = 0; i < n; i++) if (c[i]) for (let j = 0; j < k; j++) V[i * k + j] += f * (S[i * k + j] / c[i] - V[i * k + j]); } return V; }
  // the largest sheet of a garment, and what is sewn on to it (a collar, a lapel, a pocket, a button): each of those
  // points with the bit of cloth it lies on, so it goes where that goes
  function sewn(w) { if (w.sewn) return w.sewn; const n = w.n, group = new Int32Array(n).map((_, i) => i), root = i => { while (group[i] !== i) i = group[i] = group[group[i]]; return i; }; for (const e of joined(w)) group[root(Math.floor(e / 65536))] = root(e % 65536);
    const count = new Map(); for (let i = 0; i < n; i++) if (w.own[i] === i) { const r = root(i); count.set(r, (count.get(r) || 0) + 1); } const main = [...count].sort((a, b) => b[1] - a[1])[0][0], X = restOf(w), size = 4, cell = new Map(), key = (x, y, z) => (Math.floor(x / size) + 512) * 1048576 + (Math.floor(y / size) + 512) * 1024 + Math.floor(z / size) + 512, onto = [], sheet = new Uint8Array(n);
    for (let i = 0; i < n; i++) if (w.own[i] === i && root(i) === main) { sheet[i] = 1; const k = key(X[i * 3], X[i * 3 + 1], X[i * 3 + 2]), l = cell.get(k); l ? l.push(i) : cell.set(k, [i]); }
    for (let i = 0; i < n; i++) if (w.own[i] === i && !sheet[i]) { const x = X[i * 3], y = X[i * 3 + 1], z = X[i * 3 + 2], c = []; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let d = -1; d <= 1; d++) for (const j of cell.get(key(x + a * size, y + b * size, z + d * size)) || []) c.push([Math.hypot(X[j * 3] - x, X[j * 3 + 1] - y, X[j * 3 + 2] - z), j]); if (!c.length) continue;
      c.sort((p, q) => p[0] - q[0]); const l = c.slice(0, 6), W = l.map(q => 1 / (q[0] + .4)), s = W.reduce((p, q) => p + q, 0); onto.push([i, l.map(q => q[1]), W.map(q => q / s)]); }
    return w.sewn = { sheet, onto }; }
  function follow(w, V, k) { for (const [i, l, W] of sewn(w).onto) for (let c = 0; c < k; c++) { let s = 0; for (let j = 0; j < l.length; j++) s += V[l[j] * k + c] * W[j]; V[i * k + c] = s; } }
  // which bones carry each point: those of the body under it, evened out so a sleeve never tears from the chest
  // (over: a top that hangs over a skirt goes as the skirt goes)
  const SHORT = /^(skirt|pleats)$/;
  function weigh(w, over) {
    const { A, H } = Human.data, B = H.bones.length, n = w.n, V = new Float32Array(n * B); for (let i = 0; i < n; i++) for (let k = 0; k < 5; k++) { const b = w.by[i * 5 + k], q = w.bw[i * 5 + k]; if (q) for (let a = 0; a < 4; a++) V[i * B + A.si[b * 4 + a]] += A.sw[b * 4 + a] * q / 65025; }
    if (!w.lift) even(w, V, B, ['fleece', 'leather', 'wool', 'chunky', 'woven', 'suiting'].includes(w.kind) ? 24 : 13, .55); 
    // one round of cloth hangs from both legs: in the middle it goes with the two alike, and only out at a side with that one
    if (C && (w.round || over)) { const nm = H.bones.map(b => String(b.name || b).replace(/^mixamorig:?/, '')), X = w.posed ? cutOf(w) : restOf(w), two = nm.map((k, i) => [i, nm.indexOf(k.replace(/^Left/, 'Right'))]).filter(([i, j]) => /^Left.*Leg/.test(nm[i]) && j >= 0);
      // a point goes with four bones at most, so the thigh's helpers count as the thigh, and the shin too for what ends above it: nothing is left out, so nothing jumps
      let low = 999; for (let i = 0; i < n; i++) low = Math.min(low, X[i * 3 + 1]); nm.forEach((k, b) => { const m = /^(Left|Right)(UpLegTwist\d|Leg)$/.exec(k); if (!m || m[2] === 'Leg' && low < 48) return; const to = nm.indexOf(m[1] + 'UpLeg'); for (let i = 0; i < n; i++) { V[i * B + to] += V[i * B + b]; V[i * B + b] = 0; } });
      for (let i = 0; i < n; i++) { const x = X[i * 3], u = clamp((x + 15) / 30, 0, 1), f = u * u * (3 - 2 * u); for (const [l, r] of two) { const a = V[i * B + l] + V[i * B + r]; if (a) { V[i * B + l] = a * f; V[i * B + r] = a * (1 - f); } } } }
    const SI = new Uint16Array(n * 4), SW = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { const o = w.own[i] * B, top = [0, 0, 0, 0, 0], at = [0, 0, 0, 0, 0]; for (let b = 0; b < B; b++) { const v = V[o + b]; if (v > top[4]) { let j = 4; while (j > 0 && v > top[j - 1]) { top[j] = top[j - 1]; at[j] = at[j - 1]; j--; } top[j] = v; at[j] = b; } }
      // the four that carry it most, each less what the fifth would have had: so the cloth never jumps where one bone takes over from another
      const s4 = top[0] + top[1] + top[2] + top[3], cut = Math.min(top[4], s4 * .24); for (let a = 0; a < 4; a++) top[a] = Math.max(0, top[a] - cut); const s = top[0] + top[1] + top[2] + top[3] || 1; for (let a = 0; a < 4; a++) { SI[i * 4 + a] = at[a]; SW[i * 4 + a] = top[a] / s; } }
    if (over) w.overs = [SI, SW]; else { w.si = SI; w.sw = SW; }
  }
  // A garment is cut with the arms held out, so its cloth bunches under them once they come down. That part is smoothed
  // as it hangs with the arms down, then put back to how it was cut.
  function hang(f, B) {
    const w = f.w, n = w.n, X = f.X, pit = new Float32Array(n), M = B.at.map((a, i) => new T.Matrix4().makeTranslation(a.x * CM, a.y * CM, a.z * CM).multiply(B.inverse[i])); let any = false;
    for (let i = 0; i < n; i++) { const y = f.X0[i * 3 + 1], v = clamp((12.5 - Math.hypot(Math.abs(f.X0[i * 3]) - 20, y - 117)) / 5, 0, 1) * clamp((y - 102) / 4, 0, 1); if (v > 0) { pit[i] = v; any = true; } } if (!any) return;
    const Q = new Float32Array(n * 3), m = new T.Matrix4(), v = new T.Vector3(), blend = i => { const e = m.elements; e.fill(0); for (let k = 0; k < 4; k++) { const q = w.sw[i * 4 + k]; if (q) { const b = M[w.si[i * 4 + k]].elements; for (let j = 0; j < 16; j++) e[j] += b[j] * q; } } return m; };
    for (let i = 0; i < n; i++) if (w.own[i] === i) { v.fromArray(X, i * 3).multiplyScalar(CM).applyMatrix4(blend(i)); Q[i * 3] = v.x; Q[i * 3 + 1] = v.y; Q[i * 3 + 2] = v.z; }
    const E = joined(w), S = new Float32Array(n * 3), c = new Uint16Array(n); for (const e of E) { c[Math.floor(e / 65536)]++; c[e % 65536]++; }
    for (let pass = 0; pass < 36; pass++) { S.fill(0); for (const e of E) { const a = Math.floor(e / 65536), b = e % 65536; if (!pit[a] && !pit[b]) continue; for (let k = 0; k < 3; k++) { S[a * 3 + k] += Q[b * 3 + k]; S[b * 3 + k] += Q[a * 3 + k]; } } for (let i = 0; i < n; i++) if (pit[i] && c[i]) for (let k = 0; k < 3; k++) Q[i * 3 + k] += .6 * pit[i] * (S[i * 3 + k] / c[i] - Q[i * 3 + k]); }
    const was = X.slice(); for (let i = 0; i < n; i++) if (pit[i] && w.own[i] === i) { v.fromArray(Q, i * 3).applyMatrix4(blend(i).invert()).multiplyScalar(1 / CM); if (Number.isFinite(v.x + v.y + v.z)) v.toArray(X, i * 3); }
    for (let i = 0; i < n; i++) { const o = w.own[i]; if (o !== i) for (let k = 0; k < 3; k++) X[i * 3 + k] += X[o * 3 + k] - was[o * 3 + k]; }
    f.N = normals(X, w.idx);
  }
  // how the cloth faces as it hangs, put back so that carrying it gives just that
  function lit(f, M) { const w = f.w, n = w.n, Q = new Float32Array(n * 3), m = new T.Matrix4(), v = new T.Vector3(), I = new Float32Array(n * 9), m3 = new T.Matrix3(); for (let i = 0; i < n; i++) { carried(w, M, i, m); v.fromArray(f.X, i * 3).multiplyScalar(CM).applyMatrix4(m).toArray(Q, i * 3); m3.setFromMatrix4(m).invert(); for (let k = 0; k < 9; k++) I[i * 9 + k] = m3.elements[k]; }
    const N = normals(Q, w.idx); for (let i = 0; i < n; i++) { v.fromArray(N, i * 3).applyMatrix3(m3.fromArray(I, i * 9)).normalize(); if (Number.isFinite(v.x)) v.toArray(N, i * 3); } return N; }
  function meshOf(f, p, sk, g, B, M) {
    if (!f.w.si) weigh(f.w); if (!f.w.lift && !f.w.posed && !/skirt|pleats|jeans|slim|trousers|joggers|shorts|leggings/.test(f.name)) hang(f, B); if (f.w.posed) f.N = lit(f, M);
    const { A } = Human.data, w = f.w, geo = new T.BufferGeometry(), n = w.n, P = new Float32Array(n * 3); for (let i = 0; i < n * 3; i++) P[i] = f.X[i] * CM; if (f.over) for (let i = 0; i < n; i++) { const y = f.X0[i * 3 + 1]; if (onArm(f.X0[i * 3], y)) continue; const k = .6 * clamp((101 - y) / 9, 0, 1) * CM; if (k) { P[i * 3] += f.N[i * 3] * k; P[i * 3 + 2] += f.N[i * 3 + 2] * k; } } // (a little room over the skirt)
    geo.setAttribute('position', new T.BufferAttribute(P, 3)); geo.setAttribute('normal', new T.BufferAttribute(f.N, 3)); geo.setAttribute('rest', new T.BufferAttribute(f.X0, 3)); geo.setAttribute('restN', new T.BufferAttribute(w.restN ||= normals(f.X0, w.idx), 3)); geo.setAttribute('clothInfo', new T.BufferAttribute(w.info, 4, true));
    if (!w.si) weigh(w); if (f.over && !w.overs) weigh(w, true);
    if (f.out) { const Y = f.X.map((v, i) => v + f.out[i]), NY = normals(Y, w.idx), side = [1, -1].map(s => { const D = new Float32Array(n * 3), E = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const y = f.X0[i * 3 + 1], k = clamp((s * f.X0[i * 3] + 5) / 10, 0, 1) * (onArm(f.X0[i * 3], y) ? 1 : clamp((y - 98) / 14, 0, 1)); for (let a = 0; a < 3; a++) { D[i * 3 + a] = f.out[i * 3 + a] * k * CM; E[i * 3 + a] = (NY[i * 3 + a] - f.N[i * 3 + a]) * k; } } return [D, E]; });
      f.sides = side; geo.morphTargetsRelative = true; geo.morphAttributes.position = side.map(q => new T.BufferAttribute(q[0], 3)); geo.morphAttributes.normal = side.map(q => new T.BufferAttribute(q[1], 3)); }
    geo.setAttribute('skinIndex', new T.BufferAttribute(f.over ? w.overs[0] : w.si, 4)); geo.setAttribute('skinWeight', new T.BufferAttribute(f.over ? w.overs[1] : w.sw, 4));
    let idx = w.idx; if (f.hide) { const o = []; for (let i = 0; i < idx.length; i += 3) if (!(f.hide[idx[i]] && f.hide[idx[i + 1]] && f.hide[idx[i + 2]])) o.push(idx[i], idx[i + 1], idx[i + 2]); idx = new Uint16Array(o); } geo.setIndex(new T.BufferAttribute(idx, 1));
    const thick = w.kind === 'chunky' ? raised(geo, 'chunky', .62) : geo, m = new T.SkinnedMesh(thick, clothMaterial(f.name, p, w)); m.name = 'Wear ' + f.name; if (w.round || f.over) m.userData.round = f.level ? 'level' : f.name === 'coat' ? 'coat' : 'hangs'; if (f.out) { m.updateMorphTargets(); m.userData.sleeves = true; } thick.userData.fit = f; m.frustumCulled = false; m.bind(sk, new T.Matrix4()); m.castShadow = m.receiveShadow = true; m.boundingSphere = thick.boundingSphere = new T.Sphere(new T.Vector3(0, .9, 0), 1.6); g.add(m); return m;
  }
  // how high a waistband comes
  const top = f => { let y = -1e9; for (let i = 0; i < f.w.n; i++) y = Math.max(y, f.X[i * 3 + 1]); let s = 0, m = 0; for (let i = 0; i < f.w.n; i++) if (f.X[i * 3 + 1] > y - 2.2) { s += f.X[i * 3 + 1]; m++; } return s / m; };
  Human.PARTS_OF.push((g, kit) => {
    if (!C) return; const { A } = Human.data, W = kit.W, O = outfit(W), S = kit.S, sk = g.children.find(m => m.isSkinnedMesh).skeleton, worn = [], still = Human.stance(S.J, W), put = (name, p, under, beneath) => { const f = fit(name, S, under, beneath, still, p); f.p = p; worn.push(f); return f; };
    const base = { color: O.under, pattern: 'plain' }; const has = k => O[k].kind !== 'none';
    if (!has('top') || O.top.kind === 'offshoulder') put('undertop', { ...base, color: O.top.kind === 'offshoulder' ? O.top.color : base.color }, []); if (!has('bottom') || ['skirt', 'longskirt', 'pleats'].includes(O.bottom.kind)) put('undershorts', has('bottom') ? { ...base, color: O.bottom.color || base.color } : base, []);
    if (has('shoes')) put(O.shoes.kind, O.shoes, []); 
    const tuck = has('bottom') && !['dress', 'offshoulder'].includes(O.top.kind) && (O.top.tuck ?? (O.over.kind === 'blazer' && O.top.kind !== 'none')), b = has('bottom') ? put(O.bottom.kind, O.bottom, [...worn], { holds: tuck }) : null; let t = null; if (has('top')) t = put(O.top.kind, O.top, tuck ? [] : worn.filter(f => !f.w.lift), { over: has('over'), tuck: tuck && top(b) });
    // of a sleeve under a sleeve only the cuff shows, and only that holds the upper one off
    if (t && has('over') && t.w.posed && C[O.over.kind].posed && ends(O.over.kind).sleeve > 30) {
      const e = ends(O.top.kind).sleeve, X = cutOf(t.w), long = e > ends(O.over.kind).sleeve - 6, to = long && O.top.kind !== 'shirt' ? 999 : long ? e - 6 - num(O.over.sleeve, 0) : ends(O.over.kind).sleeve - num(O.over.sleeve, 0) - 4; t.hide ||= new Uint8Array(t.w.n); t.skip = new Uint8Array(t.w.n);
      for (let i = 0; i < t.w.n; i++) { const x = X[i * 3], y = X[i * 3 + 1], a = along(x, y, X[i * 3 + 2]); if (onArm(x, y) ? a > (long ? 8 : 1) && a < to : Math.abs(x) > 15.5 && y > 104 && y < 134) t.hide[i] = 1; if (onArm(x, y) && a < to) t.skip[i] = 1; } }
    if (has('over')) put(O.over.kind, O.over, worn.filter(f => !f.w.lift && !(t && !tuck && f === b && O.over.kind !== 'coat')));
    const cov = new Uint8Array(Human.data.H.n); for (const f of worn) { if (/^(jeans|slim|trousers|joggers|leggings)$/.test(f.name)) { const Q = Human.data.A.pos, lo = Math.max(ends(f.name).hem, f.p?.hem > 0 ? trimOf(f.name, f.p)[0] : 0) + 9; for (let i = 0; i < cov.length; i++) if (Math.abs(Q[i * 3]) < 25 && Q[i * 3 + 1] > lo && Q[i * 3 + 1] < 93) cov[i] = 1; } const [hem, arm] = f.p && (f.p.hem > 0 || f.p.sleeve > 0) ? trimOf(f.name, f.p) : [-99, 999], Q = Human.data.A.pos; let fell = 0; if (hem > 0) { const X = cutOf(f.w), R = restOf(f.w); let m = 0; for (let i = 0; i < f.w.n; i++) if (Math.abs(X[i * 3 + 1] - hem) < 1.5 && !onArm(X[i * 3], X[i * 3 + 1])) { fell += X[i * 3 + 1] - R[i * 3 + 1]; m++; } fell = m ? Math.max(0, fell / m) : 0; } if (+W.wear?.live && !f.w.lift) { // cloth that swings lets more of what is under it be seen: only what lies deep is left out
        if (/skirt|pleats|dress/.test(f.name)) continue; const e = ends(f.name), a = Math.min(arm, e.sleeve > 4 ? e.sleeve : 999) - 6, h = Math.max(hem, e.hem) - fell + 7; for (const i of f.w.cov) { const x = Q[i * 3], y = Q[i * 3 + 1], z = Q[i * 3 + 2]; if (onArm(x, y) && y > 84 ? along(x, y, z) < a : y > h) cov[i] = 1; } continue; }
      for (const i of f.w.cov) { const x = Q[i * 3], y = Q[i * 3 + 1], z = Q[i * 3 + 2]; if (onArm(x, y) && y > 84 ? along(x, y, z) < arm - 1.6 : y > hem - fell + .2) cov[i] = 1; } if (hem > 0 && WEARS.top[f.name]) for (let i = 0; i < cov.length; i++) { const x = Q[i * 3], y = Q[i * 3 + 1]; if (y > hem - fell + .2 && y < 118 && !onArm(x, y)) cov[i] = 1; } }
    // (legs well up inside a long skirt are never seen, so they are left out and can't come through it when someone sits)
    if (!+W.wear?.live) for (const f of worn) if (/^(longskirt|dress)$/.test(f.name)) { const Q = kit.S.P, lo = Math.max(f.p?.hem > 0 ? trimOf(f.name, f.p)[0] : 0, ends(f.name).hem) + 14; for (let i = 0; i < cov.length; i++) if (Math.abs(Q[i * 3]) < 24 && Q[i * 3 + 1] > lo && Q[i * 3 + 1] < 92) cov[i] = 1; }
    if (b?.w.round && !tuck) for (const f of worn) if (!f.w.round && !f.w.lift && (f === t || f.name === O.over.kind)) f.over = true; for (const f of worn) f.level = !!+W.wear?.live || (f.over ? SHORT.test(b.name) : SHORT.test(f.name));
    for (const f of worn) if (!f.hide || f.hide.some(v => !v)) meshOf(f, f.p, sk, g, kit.B, still);
    // (a roll neck hides the neck to just under its edge, and the top of the shoulders beside it)
    if (t?.name === 'turtleneck') { const Q = kit.S.P; for (let i = 0; i < cov.length; i++) { const x = Math.abs(Q[i * 3]), y = Q[i * 3 + 1]; if (y > 118 && x < 16 && (y < 147.2 || y < 152.5 && x > 5.9 || y < 151 && Q[i * 3 + 2] < 2)) cov[i] = 1; } }
    // the skin under the clothes is left out, so it can never show through them
    for (const m of g.children) if (m.name === 'face' || m.name === 'body') { const idx = m.geometry.index.array, o = []; for (let i = 0; i < idx.length; i += 3) if (!(cov[A.of[idx[i]]] && cov[A.of[idx[i + 1]]] && cov[A.of[idx[i + 2]]])) o.push(idx[i], idx[i + 1], idx[i + 2]); m.geometry.setIndex(new T.BufferAttribute(new Uint16Array(o), 1)); }
    kit.lift = has('shoes') ? C[O.shoes.kind].lift : 0; kit.outfit = O;
  });
  // how far each arm is out from the side, and the sleeves and sides of what is worn with it
  const up_ = new T.Vector3(), arm_ = new T.Vector3(), q_ = new T.Quaternion();
  const found = new WeakMap();
  function sleeves(g) {
    let f = found.get(g); if (!f) { f = { list: [], at: {} }; g.traverse(n => { if (n.userData.sleeves) f.list.push(n); if (n.isBone) f.at[n.name.replace('mixamorig', '')] = n; }); found.set(g, f); } const { list, at } = f; if (!list.length) return;
    if (!at.LeftArm || !at.Spine2) return; at.Spine2.updateWorldMatrix(true, false); at.Spine2.getWorldQuaternion(q_); up_.set(0, -1, 0).applyQuaternion(q_);
    const k = ['Left', 'Right'].map(s => { at[s + 'ForeArm'].updateWorldMatrix(true, false); arm_.setFromMatrixPosition(at[s + 'ForeArm'].matrixWorld).sub(up2_.setFromMatrixPosition(at[s + 'Arm'].matrixWorld)).normalize(); const a = Math.acos(clamp(arm_.dot(up_), -1, 1)) * 57.3, t = clamp((a - 20) / 32, 0, 1); return t * t * (3 - 2 * t); });
    for (const m of list) { m.morphTargetInfluences[0] = k[0]; m.morphTargetInfluences[1] = k[1]; }
  }
  const up2_ = new T.Vector3();
  Human.wear = { tile, sleeves, joined, sewn, along, onArm, normals, WEARS, PATTERNS, outfit, ends, room, left, get pieces() { return C; } };
})();
