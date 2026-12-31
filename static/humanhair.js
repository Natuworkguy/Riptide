// ---------- a made person's hair ----------
// Hair is grown, strand by strand. A few hundred guide hairs start on the scalp and are combed: they leave the skin,
// follow the style's flow over the head, fall, and rest on the ears, neck and shoulders. Tens of thousands of strands
// then follow the three guides nearest them, gathered into locks, waved or coiled, each a little its own way, bent on
// the graphics card. Light goes through them as it does through real hair: a white glint off the outside, a coloured
// one from inside, light passing through from behind, and shade that deepens the further into the hair it is.
// Brows, lashes and beards are the same hairs, each its own guide, rooted in the face so they move with it.
if (typeof Human !== 'undefined' && Human) (() => {
  const T = window.RiptideThree, { clamp, mix, num } = Human;
  const sm = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

  // ----- the shapes hair is cut and combed in -----
  // len: how long (cm) at a place on the scalp; flow: which way it is combed there; lift: how far it leaves the skin
  // at the root (0 flat, 1 straight up); fall: how soon its own weight takes it; body: how thick the hair lies (cm);
  // hold: how far along it keeps to the comb (cm). wave: [size cm, turns a cm, from how far along]. lock: how much
  // the strands gather to their guide at the ends, fuzz: how untidy each is. cut: the height its ends reach.
  const CROWN = [0, 172.5, -3], away = (p, c, dz = 0) => [p[0] - c[0], (p[1] - c[1]) * .4 - 1.5, p[2] - c[2] + dz];
  const front = p => sm(1, 7, p[2]) * sm(166, 171, p[1]), side = p => sm(4.5, 7, Math.abs(p[0])), low = p => sm(167, 160, p[1]), nape = p => sm(-2, -6, p[2]) * sm(166, 156, p[1]);
  // combed off a parting: away from the line x = at on either side, and back or forward a little
  const parted = (at, back = -.25) => p => { const s = p[0] >= at ? 1 : -1, f = sm(-5, 0, p[2]); const by = Math.exp(-(((p[0] - at) / 2.1) ** 2)) * sm(4, 7.5, p[2]); return [mix(p[0] * .8, s * 6 * (1 - .45 * by), f), -3.2 - 3 * low(p), mix(-4, back * 6 + 1.5 * side(p) * back + .9 * front(p) * sm(170.8, 168.6, p[1]) * sm(1.2, 3.4, Math.abs(p[0] - at)) - 4.2 * by, f)]; };
  const swept = (x = 0, up = 1.5) => p => [p[0] * .25 + x, up * front(p) - 1.6 * low(p) - 2 * nape(p), -6];
  const fringe = p => p[2] > 4.4 && p[1] > 167.2 && Math.abs(p[0]) < 5.4 + .25 * (p[2] - 4.4);
  const zoneOf = (st, c) => st.zone && st.zone(c) || (st.part != null ? (c[0] >= st.part ? 1 : -1) : 0);
  const STYLES = {
    buzz: { name: 'Buzz cut', len: () => .75, flow: p => away(p, CROWN), lift: .75, fall: .02, body: .1, hold: 9, wave: [0, 0, 0], lock: 0, fuzz: .05, strands: 1.5, seg: 4 },
    crop: { name: 'Short crop', len: p => 1.6 + 2.0 * sm(165.5, 170.5, p[1]) - .9 * low(p), flow: p => { const a = away(p, CROWN), f = front(p); return [a[0] * (.8 - .5 * f) + 2.6 * f, a[1] + 5.5 * f, a[2] * (1 - .85 * f)]; }, lift: .5, fall: .05, body: .5, hold: 6, wave: [.08, .16, .2], lock: .4, fuzz: .2, strands: 1.5, seg: 9 },
    sidepart: { name: 'Side part', part: 3.2, len: p => 1.7 + 7.0 * sm(167.3, 171, p[1]) * (.5 + .5 * front(p)) - .5 * low(p), flow: p => { const s = p[0] >= 3.2 ? 1 : -1, top = sm(166, 170.5, p[1]); return [mix(s * .8, s * 5, top), mix(-3.6, 1.2 * front(p), top), mix(-3.2, -2.8, top)]; }, lift: .26, fall: .09, body: .75, hold: 10, wave: [.12, .09, .25], lock: .5, fuzz: .16, strands: 1.05, seg: 12 },
    quiff: { name: 'Swept back', len: p => 1.4 + 9 * sm(166, 171, p[1]) * (.5 + .5 * front(p)), flow: swept(.4, 3.2), lift: .5, fall: .02, body: 1.7, hold: 11, wave: [.15, .08, .2], lock: .55, fuzz: .16, strands: 1.05, seg: 12 },
    pixie: { name: 'Pixie', part: -2.5, len: p => 3 + 6 * sm(164, 171, p[1]) + 2.5 * front(p) - .5 * nape(p), flow: p => { const s = p[0] >= -2.5 ? 1 : -1, top = sm(165, 170.5, p[1]), f = front(p); return [mix(p[0] * .3, s * 4.5, top), mix(-4.5, -1, top), mix(-1.5, 2.6 * f - 1.5, top)]; }, lift: .3, fall: .1, body: .9, hold: 9, wave: [.14, .10, .2], lock: .6, fuzz: .2, strands: 1.1, seg: 12 },
    bob: { name: 'Bob', part: 1.2, layers: .16, len: () => 30, cut: p => 153.2 + 1.4 * sm(4, -6, p[2]), flow: parted(1.2, -.05), lift: .22, fall: .3, body: 1.5, hold: 9, wave: [.12, .05, .4], tuck: .5, lock: .42, fuzz: .24, strands: 1.1, guides: 1300, seg: 18 },
    bangs: { name: 'Long with a fringe', part: 0, zone: p => fringe(p) ? 2 : 0, len: p => 46, cut: p => fringe(p) ? 164.9 - .05 * p[0] * p[0] : 139, flow: (p, c) => fringe(c) ? [p[0] * .22, -4, 7] : parted(0, -.1)(p), lift: .2, fall: .32, body: 1.4, hold: 7, wave: [.12, .035, .4], lock: .42, fuzz: .24, strands: 1.1, guides: 1300, seg: 24 },
    long: { name: 'Long and straight', part: .4, len: () => 46, cut: p => 136 + 2 * sm(4, -6, p[2]), flow: parted(.4, -.2), lift: .2, fall: .3, body: 1.4, hold: 8, wave: [.42, .042, .22], layers: 1, lock: .46, fuzz: .30, strands: 1.15, guides: 1300, seg: 24 },
    wavy: { name: 'Long waves', part: 2, layers: .9, len: () => 46, cut: p => 135 + 3 * sm(4, -6, p[2]), flow: parted(2, -.2), lift: .2, fall: .28, body: 1.7, hold: 8, wave: [.85, .085, .22], lock: .56, fuzz: .28, strands: 1.15, guides: 1300, seg: 32 },
    curly: { name: 'Curls', part: -1.5, layers: .35, len: () => 25, cut: p => 148, flow: parted(-1.5, -.1), lift: .42, fall: .2, body: 2.1, hold: 5, wave: [.62, .30, .04], lock: .86, fuzz: .3, strands: .95, seg: 48 },
    coils: { name: 'Coils', len: p => 7.5 + 1.5 * sm(164, 171, p[1]) - 2 * nape(p), flow: p => { const f = front(p); return [p[0] * (1 - .3 * f), p[1] - 164 + 8 * f, p[2] * (1 - 1.1 * f)]; }, edge: .45, lift: .96, fall: .015, body: 1, hold: 30, wave: [.36, .55, 0], lock: .8, fuzz: .45, strands: 1.25, seg: 34 },
    ponytail: { name: 'Ponytail', len: () => 34, flow: null, tie: [0, 167.2, -6.4], tail: 27, lift: .12, fall: .3, body: .35, hold: 40, wave: [.35, .06, .55], lock: .5, fuzz: .13, strands: 1, seg: 30 },
    bun: { name: 'Bun', len: () => 34, flow: null, tie: [0, 171.2, -4.6], bun: 2.7, tail: 30, lift: .12, fall: .3, body: .35, hold: 40, wave: [.08, .1, .6], lock: .35, fuzz: .16, strands: 1, seg: 36 },
    none: { name: 'None' },
  };
  const COLORS = { black: '#120d0b', 'dark brown': '#2a190f', brown: '#462a18', chestnut: '#5a2f1a', auburn: '#6b2a14', red: '#96401a', 'dark blonde': '#80603a', blonde: '#b08c58', platinum: '#d8c8a8', grey: '#8d8984', white: '#dedad2' };

  // ----- where hair grows -----
  // the hairline, read off the average head: how high it runs at each distance forward (cm)
  const LINE = [[-20, 150.5], [-7.5, 151], [-5, 153.5], [-3.2, 158.5], [-1.6, 163.4], [.2, 166.2], [1.8, 166.0], [2.5, 161.2], [3.6, 160.4], [4.5, 162.8], [6.2, 165.6], [8, 167.7], [9.6, 169.2], [20, 169.7]];
  // and no two people's alike: how far it comes down in the middle, if at all, which way it leans, how high it sits
  const ownLine = W => { const d = Human.dice((+W.seed || 0) * 109 + 7), u = d.u(); return { peak: u < .6 ? .08 * d.u() : .15 + .35 * d.u(), lean: clamp(d.g(), -1.6, 1.6), up: clamp(d.g(), -1.5, 1.5) * .28 }; };
  const lineOf = (x, z, peak, lean) => -peak * Math.exp(-(((x - lean * .9) / 1.7) ** 2)) - lean * .16 * Math.sin(x * .8 + 1);
  function grows(x, y, z, W) {
    let l = LINE[0][1]; for (let i = 1; i < LINE.length; i++) if (z <= LINE[i][0]) { const a = LINE[i - 1], b = LINE[i]; l = mix(a[1], b[1], sm(0, 1, (z - a[0]) / (b[0] - a[0]))); break; } else l = LINE[i][1];
    const f = clamp(num(W.fem, 0), -1, 1), hl = num(W.hair?.line, 0) * .012; if (z > 4) l += hl * 3 - .75 + (f < 0 ? -f * .55 * Human.clamp(1 - Math.abs(Math.abs(x) - 4.8) / 2.6, 0, 1) : 0);
    // (it comes down a little in the middle, where a parting starts)
    if (z > 4) { const o = ownLine(W); l += lineOf(x, z, o.peak, o.lean) + o.up; }
    l += .28 * Math.sin(x * 2.7 + z * 1.9) + .16 * Math.sin(x * 6.1 - z * 4.3);
    return sm(-.3, 1.05, y - l);
  }
  // how far a point is from the head, neck and shoulders, and which way is out: kept in a coarse box round them
  function bodyField(P, N) {
    const { A } = Human.data, c = 1, lo = [-26, 118, -20], n = [52, 64, 42], D = new Float32Array(n[0] * n[1] * n[2]).fill(9), S = new Float32Array(D.length).fill(4), pt = A.pos;
    for (let v = 0; v < P.length / 3; v++) {
      const x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2]; if (y < 116 || Math.abs(x) > 27) continue; const nx = N[v * 3], ny = N[v * 3 + 1], nz = N[v * 3 + 2];
      const i0 = Math.round((x - lo[0]) / c), j0 = Math.round((y - lo[1]) / c), k0 = Math.round((z - lo[2]) / c);
      for (let k = Math.max(0, k0 - 3); k <= Math.min(n[2] - 1, k0 + 3); k++) for (let j = Math.max(0, j0 - 3); j <= Math.min(n[1] - 1, j0 + 3); j++) for (let i = Math.max(0, i0 - 3); i <= Math.min(n[0] - 1, i0 + 3); i++) {
        const dx = lo[0] + i * c - x, dy = lo[1] + j * c - y, dz = lo[2] + k * c - z, d = Math.sqrt(dx * dx + dy * dy + dz * dz), o = (k * n[1] + j) * n[0] + i;
        if (d < D[o]) { D[o] = d; const s = dx * nx + dy * ny + dz * nz; S[o] = d < 1.6 ? s : Math.sign(s) * d; }
      }
    }
    // places too deep to have a point near: inside if a neighbour is
    for (let pass = 0; pass < 9; pass++) { let any = 0; for (let k = 1; k < n[2] - 1; k++) for (let j = 1; j < n[1] - 1; j++) for (let i = 1; i < n[0] - 1; i++) { const o = (k * n[1] + j) * n[0] + i; if (D[o] < 9) continue; for (const q of [1, -1, n[0], -n[0], n[0] * n[1], -n[0] * n[1]]) if (S[o + q] < -.5) { S[o] = S[o + q] - 1; D[o] = 8.9; any = 1; break; } } if (!any) break; }
    const at = (i, j, k) => S[(clamp(k, 0, n[2] - 1) * n[1] + clamp(j, 0, n[1] - 1)) * n[0] + clamp(i, 0, n[0] - 1)];
    const g = [0, 0, 0];
    return (p, grad) => { const x = (p[0] - lo[0]) / c, y = (p[1] - lo[1]) / c, z = (p[2] - lo[2]) / c, i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), u = x - i, v = y - j, w = z - k;
      const a = at(i, j, k), b = at(i + 1, j, k), d = at(i, j + 1, k), e = at(i + 1, j + 1, k), a2 = at(i, j, k + 1), b2 = at(i + 1, j, k + 1), d2 = at(i, j + 1, k + 1), e2 = at(i + 1, j + 1, k + 1);
      if (grad) { grad[0] = mix(mix(b - a, e - d, v), mix(b2 - a2, e2 - d2, v), w); grad[1] = mix(mix(d - a, e - b, u), mix(d2 - a2, e2 - b2, u), w); grad[2] = mix(mix(a2 - a, b2 - b, u), mix(d2 - d, e2 - e, u), v); const l = Math.hypot(...grad) || 1; grad[0] /= l; grad[1] /= l; grad[2] /= l; }
      return mix(mix(mix(a, b, u), mix(d, e, u), v), mix(mix(a2, b2, u), mix(d2, e2, u), v), w); };
  }
  // random places on the scalp, evenly over its skin, thinning at the hairline
  function scalp() {
    const { A, H } = Human.data, idx = A.idx, of = A.of, p = A.pos, tri = [], cum = []; let sum = 0;
    for (let i = 0; i < H.groups[1][0] + H.groups[1][1]; i += 3) { const a = of[idx[i]], b = of[idx[i + 1]], c = of[idx[i + 2]]; if (p[a * 3 + 1] < 148 || p[b * 3 + 1] < 148 || Math.abs(p[a * 3]) > 9.4) continue;
      const ux = p[b * 3] - p[a * 3], uy = p[b * 3 + 1] - p[a * 3 + 1], uz = p[b * 3 + 2] - p[a * 3 + 2], vx = p[c * 3] - p[a * 3], vy = p[c * 3 + 1] - p[a * 3 + 1], vz = p[c * 3 + 2] - p[a * 3 + 2]; const s = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
      const mx = (p[a * 3] + p[b * 3] + p[c * 3]) / 3, my = (p[a * 3 + 1] + p[b * 3 + 1] + p[c * 3 + 1]) / 3, mz = (p[a * 3 + 2] + p[b * 3 + 2] + p[c * 3 + 2]) / 3;
      // (not the ears, which stand out from the side of the head)
      if (my < 167 && my > 154 && Math.abs(mx) > 6.2 && mz > -4 && mz < 4 && Math.min(A.thick[a], A.thick[b], A.thick[c]) < 150) continue;
      if (grows(mx, my, mz, {}) <= 0 && my < 168) continue; sum += s; tri.push(a, b, c); cum.push(sum); }
    return { tri, cum, sum };
  }
  let scalpT = null;
  function root(d, W, out) {
    const { A } = Human.data, S = scalpT ||= scalp();
    for (let tries = 0; tries < 60; tries++) { const r = d.u() * S.sum; let lo = 0, hi = S.cum.length - 1; while (lo < hi) { const m = lo + hi >> 1; if (S.cum[m] < r) lo = m + 1; else hi = m; }
      let u = d.u(), v = d.u(); if (u + v > 1) { u = 1 - u; v = 1 - v; } const w = 1 - u - v, a = S.tri[lo * 3], b = S.tri[lo * 3 + 1], c = S.tri[lo * 3 + 2], p = A.pos, q = k => p[a * 3 + k] * w + p[b * 3 + k] * u + p[c * 3 + k] * v;
      const x = q(0), y = q(1), z = q(2), g = grows(x, y, z, W); if (d.u() < g) { out.a = a; out.b = b; out.c = c; out.u = u; out.v = v; out.w = w; out.c0 = [x, y, z]; out.g = g; return out; } }
    return null;
  }
  const on = (r, P, k) => P[r.a * 3 + k] * r.w + P[r.b * 3 + k] * r.u + P[r.c * 3 + k] * r.v;

  // ----- combing the guides -----
  const unit = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; v[0] /= l; v[1] /= l; v[2] /= l; return v; };
  function comb(W, S, st, n) {
    const { H } = Human.data, P = S.P, N = S.N, field = bodyField(P, N), hr = W.hair || {}, d = Human.dice((+W.seed || 0) * 31 + 7), many = st.guides || 900, G = [], grad = [0, 0, 0];
    const k = 1 + num(hr.length, 0) / 100, vol = 1 + num(hr.volume, 0) / 100, wide = S.J[H.boneAt.Head], mv = [wide.x - H.joints[H.boneAt.Head][0], wide.y - H.joints[H.boneAt.Head][1], wide.z - H.joints[H.boneAt.Head][2]];
    const flip = hr.flip ? -1 : 1, tie = st.tie && [st.tie[0] + mv[0], st.tie[1] + mv[1] + 0, st.tie[2] + mv[2]];
    if (tie) { for (let i = 0; i < 40; i++) { const s = field(tie, grad); if (Math.abs(s - .55) < .05) break; tie[0] += grad[0] * (.55 - s) * .6; tie[1] += grad[1] * (.55 - s) * .6; tie[2] += grad[2] * (.55 - s) * .6; } }
    // most people push their hair behind one ear, or neither
    const tuck = st.layers && W.hair?.tuck !== 0 ? (u => u < .34 ? 1 : u < .68 ? -1 : 0)(Human.dice((+W.seed || 0) * 113 + 5).u()) : 0;
    const tieN = [0, 0, 0]; if (tie) field(tie, tieN);
    for (let q = 0; q < many; q++) {
      const r = root(d, W, {}); if (!r) continue; const c0 = [r.c0[0] * flip, r.c0[1], r.c0[2]], p = [on(r, P, 0), on(r, P, 1), on(r, P, 2)], nn = unit([on(r, N, 0), on(r, N, 1), on(r, N, 2)]);
      const layer = d.u(), jit = d.g(), part = zoneOf(st, c0), L0 = Math.max(.25, st.len(c0) * k * (1 + .07 * jit)) * mix(.45, 1, sm(.1, .8, r.g)), layers = st.layers && st.part != null ? st.layers * (d.u() < .5 ? d.u() ** 1.6 * 9 : 0) + st.layers * clamp((c0[2] - 3) / 5, 0, 1) * clamp((c0[1] - 163) / 4, 0, 1) * (2 + 13 * d.u() ** 1.3) : 0, cutY = st.cut ? (part === 2 ? st.cut(c0) : Math.min(st.cut(c0) + layers, 158)) + mv[1] - (k - 1) * 22 + .8 * jit : -1e9, tucked = tuck && Math.sign(c0[0] - st.part) === tuck && c0[2] > -1;
      const pts = [p.slice()], stepN = st.cut || tie ? 80 : (n - 1) * 2, ds = L0 / stepN, dir = [0, 0, 0]; let len = 0;
      const own = [d.g() * .9, d.g() * .4, d.g() * 1.1 + (st.part != null ? .8 : 0)], loose = st.cut ? 1 : 0;
      const flowAt = x => { if (tie) return [tie[0] - x[0], tie[1] - x[1], tie[2] - x[2]]; const f = st.flow([(x[0] - mv[0]) * flip, x[1] - mv[1], x[2] - mv[2]], c0); f[0] *= flip; if (tucked) { const y = x[1] - mv[1], q = sm(170, 165, y) * sm(152, 158, y); f[0] = mix(f[0], Math.sign(c0[0]) * flip * 1.2, q); f[1] = mix(f[1], -3.4, q); f[2] = mix(f[2], -7.5, q); } if (loose) { f[0] += own[0]; f[1] += own[1]; f[2] += own[2]; } return f; };
      const tang = (f, g) => { const t = f[0] * g[0] + f[1] * g[1] + f[2] * g[2]; f[0] -= t * g[0]; f[1] -= t * g[1]; f[2] -= t * g[2]; return unit(f); };
      const rise = st.part != null && !tie && c0[2] > 3 && zoneOf(st, c0) !== 2 ? sm(1.5, 5, c0[2]) * sm(166.4, 168.6, c0[1]) * sm(6.2, 2.5, Math.abs(c0[0])) * (st.layers ? .10 + .42 * d.u() : .35 + .5 * d.u()) : 0, lifted = f => { const e = rise * Math.exp(-((len / 2.6) ** 2)); if (e > .01) { f[0] *= 1 - .75 * e; f[1] = mix(f[1], 3.4, e); f[2] = mix(f[2], -6.5, e); } return f; };
      let f = tang(lifted(flowAt(p)), nn); const li = clamp(st.lift * (tie ? 1 : vol), 0, 1) * (st.edge ? mix(st.edge, 1, sm(.15, 1, r.g)) : 1); for (let a = 0; a < 3; a++) dir[a] = nn[a] * li + f[a] * (1 - li) + .06 * d.g(); unit(dir);
      if (tie) {
        // drawn along the head to the tie, then on as a tail, or wound into a bun
        const x = p.slice(), lay = .3 + st.body * layer; let guard = 0; const dd = () => Math.hypot(tie[0] - x[0], tie[1] - x[1], tie[2] - x[2]);
        while (dd() > .9 && guard++ < 90) { const sd = field(x, grad); const t = tang(flowAt(x), grad), s = Math.min(.45, dd() * .5); for (let a = 0; a < 3; a++) x[a] += t[a] * s; const s2 = field(x, grad), want = lay * sm(0, 6, guard); for (let a = 0; a < 3; a++) x[a] += grad[a] * (want - s2) * .8; pts.push(x.slice()); }
        const a0 = d.u() * 6.2832, rad = .75 * Math.sqrt(d.u()), U = unit([tieN[1], -tieN[0], .001]), V = [tieN[1] * U[2] - tieN[2] * U[1], tieN[2] * U[0] - tieN[0] * U[2], tieN[0] * U[1] - tieN[1] * U[0]];
        const base = tie.map((v, a) => v + tieN[a] * .3 + (U[a] * Math.cos(a0) + V[a] * Math.sin(a0)) * rad * .8); pts.push(base);
        if (st.bun) { const R = st.bun * (1 + (vol - 1) * .4), turns = 1.6 + .8 * d.u(), rr = R * (.28 + .30 * d.u()), ph = d.u() * 6.2832; const cen = tie.map((v, a) => v + tieN[a] * R * .62);
          for (let i = 1; i <= 60; i++) { const u = i / 60, a = a0 + turns * 6.2832 * u, b = ph + u * 5, big = mix(rad, R - rr * .55, sm(0, .16, u)), h = mix(-.62 * R + .3, Math.sin(b) * rr * .95, sm(0, .16, u)), o = big + Math.cos(b) * rr * .75 * sm(0, .16, u); pts.push(cen.map((v, q) => v + (U[q] * Math.cos(a) + V[q] * Math.sin(a)) * o + tieN[q] * h)); } }
        else { const v = tieN.slice(), y = base.slice(), Lt = st.tail * k * (1 + .12 * jit), m = 60; v[1] += .55; unit(v); const spread = [(U[0] * Math.cos(a0) + V[0] * Math.sin(a0)) * rad, (U[1] * Math.cos(a0) + V[1] * Math.sin(a0)) * rad, (U[2] * Math.cos(a0) + V[2] * Math.sin(a0)) * rad];
          for (let i = 1; i <= m; i++) { v[1] -= .155 * (1 + i / m); unit(v); const fan = .055 * Math.sin(Math.min(1, i / m * 1.6) * 3.1416) * (vol); for (let a = 0; a < 3; a++) y[a] += v[a] * Lt / m + spread[a] * fan; const s = field(y, grad); if (s < .5 + rad * .8) for (let a = 0; a < 3; a++) y[a] += grad[a] * (.5 + rad * .8 - s) * .7; pts.push(y.slice()); } }
      } else for (let i = 1; i <= stepN; i++) {
        const near = field(p, grad), s = len / L0; f = tang(lifted(flowAt(p)), grad);
        const ho = Math.exp(-((len / ((tucked ? 17 : st.hold) * mix(1, k, .5))) ** 2)), pull = st.lift > .9 ? .02 : .55 * ho * (near < 4 ? 1 : .3), g = st.fall * ds * (.25 + sm(0, st.hold, len) * 1.4);
        for (let a = 0; a < 3; a++) dir[a] += f[a] * pull * Math.min(1, ds * .8); dir[1] -= g; if (st.tuck && len > 12) { dir[0] -= Math.sign(p[0] - mv[0]) * st.tuck * .03 * ds * sm(158, 153, p[1]); } unit(dir);
        const was = p.slice(); for (let a = 0; a < 3; a++) p[a] += dir[a] * ds; len += ds;
        const s2 = field(p, grad), lay = (.22 + st.body * vol * (.12 + .88 * layer)) * sm(0, 6, len) * (.35 + .65 * sm(150, 163, p[1])); if (s2 < lay) { for (let a = 0; a < 3; a++) p[a] += grad[a] * (lay - s2); for (let a = 0; a < 3; a++) dir[a] = mix(dir[a], (p[a] - was[a]) / ds, .6); unit(dir); }
        // long hair rests on the rest of it: nothing arches clear of the crown
        if (st.cut && p[1] - mv[1] > 160) { const over = s2 - (.55 + st.body * vol * (.25 + .85 * layer)); if (over > 0) { for (let a = 0; a < 3; a++) p[a] -= grad[a] * over * .7; const o = dir[0] * grad[0] + dir[1] * grad[1] + dir[2] * grad[2]; if (o > 0) { for (let a = 0; a < 3; a++) dir[a] -= grad[a] * o * .8; unit(dir); } } }
        pts.push(p.slice()); if (p[1] < cutY || Math.abs(p[0] - mv[0]) > 14.5 && p[1] < 150) break;
      }
      // laid out again at even steps
      const arc = [0]; for (let i = 1; i < pts.length; i++) arc.push(arc[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2])); const total = arc[arc.length - 1]; if (!(total > .05)) continue;
      const out = new Float32Array(n * 4); for (let i = 0, j = 0; i < n; i++) { const a = total * i / (n - 1); while (j < arc.length - 2 && arc[j + 1] < a) j++; const u = clamp((a - arc[j]) / Math.max(1e-6, arc[j + 1] - arc[j]), 0, 1); for (let c = 0; c < 3; c++) out[i * 4 + c] = mix(pts[j][c], pts[j + 1][c], u); out[i * 4 + 3] = a; }
      // corners from landing on things rounded off
      for (let pass = 0; pass < 2; pass++) for (let i = 1; i < n - 1; i++) for (let c = 0; c < 3; c++) out[i * 4 + c] = .5 * out[i * 4 + c] + .25 * (out[i * 4 - 4 + c] + out[i * 4 + 4 + c]);
      // no lock hangs quite like its neighbour: each sways its own way, so they cross and part here and there
      const sway = (st.sway ?? (st.cut ? .34 : st.len(c0) > 4 && !tie ? .16 : 0)) * (1 + num(hr.frizz, 0) / 120); if (sway) { const f1 = d.u() * 6.28, f2 = d.u() * 6.28, s1 = .24 + .14 * d.u(), s2 = .17 + .12 * d.u(), am = sway * (.5 + .9 * d.u()), base = out.slice(), q3 = [0, 0, 0]; for (let i = 1; i < n; i++) { const a = i * 4, e = Math.min(n - 1, i + 1) * 4, z = (i - 1) * 4, w = am * sm(1.5, 11, base[a + 3]); if (w < .004) continue; const t = unit([base[e] - base[z], base[e + 1] - base[z + 1], base[e + 2] - base[z + 2]]); for (let c = 0; c < 3; c++) q3[c] = base[a + c]; field(q3, grad); const b = [t[1] * grad[2] - t[2] * grad[1], t[2] * grad[0] - t[0] * grad[2], t[0] * grad[1] - t[1] * grad[0]], u1 = w * Math.sin(base[a + 3] * s1 + f1), u2 = w * .45 * (1 + Math.sin(base[a + 3] * s2 + f2)); for (let c = 0; c < 3; c++) out[a + c] += b[c] * u1 + grad[c] * u2; } }
      G.push({ pts: out, c0, part, len: total });
    }
    return { G, field, mv };
  }
  // what was done by hand with the brushes, stroke by stroke. Each: [kind, place, size, strength, and for a comb the way it went]
  function brushed(G, n, strokes, field, o) {
    const grad = [0, 0, 0], q = [0, 0, 0], dead = new Set();
    for (const [kind, x, y, z, r, w, dx = 0, dy = 0, dz = 0] of strokes) { const cx = x + o.x, cy = y + o.y, cz = z + o.z, R = r * 1.6;
      for (const g of G) { const p = g.pts; let nearest = 1e9, at = -1; for (let i = 0; i < n; i++) { const d = Math.hypot(p[i * 4] - cx, p[i * 4 + 1] - cy, p[i * 4 + 2] - cz); if (d < nearest) { nearest = d; at = i; } } if (nearest > R) continue; const k = w * (1 - sm(r * .45, R, nearest));
        if (kind === 'tint') { g.tint = Math.min(1, (g.tint || 0) + k * 1.4); continue; } if (kind === 'plain') { g.tint = Math.max(0, (g.tint || 0) - k * 1.6); continue; }
        if (kind === 'cut') { if (nearest > r) continue; let i = 0; while (i < n - 1 && Math.hypot(p[i * 4] - cx, p[i * 4 + 1] - cy, p[i * 4 + 2] - cz) > r) i++; const f = Math.max(.6 / n, i / (n - 1)); if (f >= 1) continue; const was = p.slice(); for (let j = 1; j < n; j++) { const u = j * f, a = Math.floor(u), b = Math.min(n - 1, a + 1), t = u - a; for (let c = 0; c < 4; c++) p[j * 4 + c] = mix(was[a * 4 + c], was[b * 4 + c], t); } continue; }
        const seg = new Float32Array(n); for (let i = 1; i < n; i++) seg[i] = Math.hypot(p[i * 4] - p[i * 4 - 4], p[i * 4 + 1] - p[i * 4 - 3], p[i * 4 + 2] - p[i * 4 - 2]);
        if (kind === 'grow') { const f = 1 + k * .22; for (let i = 1; i < n; i++) seg[i] *= f; }
        // moved where the brush was, everything after it carried along, then drawn back to its own length from the root
        const was = p.slice(); let mx = 0, my = 0, mz = 0; for (let i = 1; i < n; i++) { const a = i * 4, d = Math.hypot(was[a] - cx, was[a + 1] - cy, was[a + 2] - cz), h = w * (1 - sm(r * .35, R, d)) * sm(0, 2.5, was[a + 3]); if (kind === 'comb') { mx = Math.abs(h * dx) > Math.abs(mx) ? h * dx : mx * .985; my = Math.abs(h * dy) > Math.abs(my) ? h * dy : my * .985; mz = Math.abs(h * dz) > Math.abs(mz) ? h * dz : mz * .985; p[a] += mx; p[a + 1] += my; p[a + 2] += mz; } else if (h > 0 && kind !== 'grow') { q[0] = was[a]; q[1] = was[a + 1]; q[2] = was[a + 2]; const s = field(q, grad), v = kind === 'puff' ? h * .8 : -Math.min(Math.max(0, s - .35), h * .8); p[a] += grad[0] * v; p[a + 1] += grad[1] * v; p[a + 2] += grad[2] * v; } }
        for (let i = 1; i < n; i++) { const a = i * 4, b = a - 4, l = Math.hypot(p[a] - p[b], p[a + 1] - p[b + 1], p[a + 2] - p[b + 2]) || 1e-6, f = seg[i] / l; for (let c = 0; c < 3; c++) p[a + c] = p[b + c] + (p[a + c] - p[b + c]) * f; q[0] = p[a]; q[1] = p[a + 1]; q[2] = p[a + 2]; const s = field(q, grad); if (s < .25) for (let c = 0; c < 3; c++) p[a + c] += grad[c] * (.25 - s); p[a + 3] = p[b + 3] + seg[i]; }
        g.len = p[(n - 1) * 4 + 3]; } }
  }
  // how much light gets in at each place in the hair, from every side: kept as its average and the side it is brightest
  function depthBox(G, n, field, o, weight) {
    const c = 1, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const g of G) for (let i = 0; i < n; i++) for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], g.pts[i * 4 + a]); hi[a] = Math.max(hi[a], g.pts[i * 4 + a]); }
    for (let a = 0; a < 3; a++) { lo[a] -= 2.5; hi[a] += 2.5; } const N = lo.map((l, a) => Math.min(72, Math.ceil((hi[a] - l) / c) + 1)), D = new Float32Array(N[0] * N[1] * N[2]), id = (i, j, k) => (k * N[1] + j) * N[0] + i;
    for (const g of G) { const w = weight * g.len / n / G.length; for (let i = 0; i < n; i++) { const x = (g.pts[i * 4] - lo[0]) / c, y = (g.pts[i * 4 + 1] - lo[1]) / c, z = (g.pts[i * 4 + 2] - lo[2]) / c, a = Math.floor(x), b = Math.floor(y), e = Math.floor(z), u = x - a, v = y - b, t = z - e; for (let q = 0; q < 8; q++) { const I = a + (q & 1), J = b + (q >> 1 & 1), K = e + (q >> 2); if (I < N[0] && J < N[1] && K < N[2]) D[id(I, J, K)] += w * (q & 1 ? u : 1 - u) * (q & 2 ? v : 1 - v) * (q & 4 ? t : 1 - t); } } }
    // spread a little, as the strands between the guides fill it; the head itself lets nothing through
    let E = D; for (let pass = 0; pass < 2; pass++) { const F = new Float32Array(E.length); for (let k = 1; k < N[2] - 1; k++) for (let j = 1; j < N[1] - 1; j++) for (let i = 1; i < N[0] - 1; i++) { const q = id(i, j, k); F[q] = .4 * E[q] + .1 * (E[q - 1] + E[q + 1] + E[q - N[0]] + E[q + N[0]] + E[q - N[0] * N[1]] + E[q + N[0] * N[1]]); } E = F; }
    const solid = new Uint8Array(E.length); for (let k = 0; k < N[2]; k++) for (let j = 0; j < N[1]; j++) for (let i = 0; i < N[0]; i++) if (field([lo[0] + i * c, lo[1] + j * c, lo[2] + k * c]) < -.7) solid[id(i, j, k)] = 1;
    const dirs = []; for (let i = 0; i < 26; i++) { const y = 1 - 2 * (i + .5) / 26, r = Math.sqrt(1 - y * y), a = i * 2.399963; dirs.push([r * Math.cos(a), y, r * Math.sin(a)]); }
    const out = new Uint8Array(E.length * 4), steps = [.6, 1.3, 2.2, 3.4, 5, 7.2, 10], w = [.75, .8, 1.05, 1.4, 1.9, 2.5, 3];
    for (let k = 0; k < N[2]; k++) for (let j = 0; j < N[1]; j++) for (let i = 0; i < N[0]; i++) { const q = id(i, j, k); let s = 0, x = 0, y = 0, z = 0;
      for (const [a, b, e] of dirs) { let t = 0; for (let m = 0; m < 7; m++) { const I = Math.round(i + a * steps[m]), J = Math.round(j + b * steps[m]), K = Math.round(k + e * steps[m]); if (I < 0 || J < 0 || K < 0 || I >= N[0] || J >= N[1] || K >= N[2]) break; const o = id(I, J, K); t += solid[o] ? 4 : E[o] * w[m]; if (t > 6) break; } const v = Math.exp(-t); s += v; x += v * a; y += v * b; z += v * e; }
      s /= 26; const m = 3 / 26; out[q * 4] = 255 * clamp(s, 0, 1); out[q * 4 + 1] = 127.5 + 127.5 * clamp(x * m, -1, 1); out[q * 4 + 2] = 127.5 + 127.5 * clamp(y * m, -1, 1); out[q * 4 + 3] = 127.5 + 127.5 * clamp(z * m, -1, 1); }
    const t = new T.Data3DTexture(out, ...N); t.format = T.RGBAFormat; t.magFilter = t.minFilter = T.LinearFilter; t.needsUpdate = true;
    return { map: t, lo: new T.Vector3(lo[0] - o.x, lo[1] - o.y, lo[2] - o.z), size: new T.Vector3(...N.map(v => v * c)) };
  }

  // ----- drawing strands -----
  // strands are drawn in blocks of 128, their numbers read from a texture: far quicker than one draw each
  const BLOCK = 128;
  const strip = seg => { const g = new T.InstancedBufferGeometry(), p = new Float32Array((seg + 1) * 6 * BLOCK), idx = []; for (let s = 0, o = 0; s < BLOCK; s++) for (let i = 0; i <= seg; i++) { const a = s * (seg + 1) * 2 + i * 2; for (const x of [-1, 1]) { p[o++] = x; p[o++] = i / seg; p[o++] = s; } if (i < seg) idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } g.setAttribute('position', new T.BufferAttribute(p, 3)); g.setIndex(idx); g.boundingSphere = new T.Sphere(new T.Vector3(), 80); g.userData.seg = seg; return g; };
  const table = (parts, m) => { const k = parts.length, w = 256 * k, h = Math.max(1, Math.ceil(m / 256)), d = new Float32Array(w * h * 4); parts.forEach((a, j) => { const n = a.length / m | 0; for (let i = 0; i < m; i++) for (let c = 0; c < n; c++) d[(i * k + j) * 4 + c] = a[i * n + c]; }); const t = new T.DataTexture(d, w, h, T.RGBAFormat, T.FloatType); t.needsUpdate = true; return t; };
  const STRAND = `
uniform highp sampler2D hairList;uniform int hairMany,hairN;vec4 hairG,hairW;vec3 hairO;float hairT;varying float vHairA;
#ifdef HAIR_MOVES
uniform highp sampler2D hairMove;vec3 hairS0,hairS1;
#endif
void whichStrand(){int s=gl_InstanceID*128+int(position.z+.5);if(s>=hairMany)s=0;ivec2 q=ivec2((s%256)*3,s/256);hairG=texelFetch(hairList,q,0);hairW=texelFetch(hairList,q+ivec2(1,0),0);vec4 o4=texelFetch(hairList,q+ivec2(2,0),0);hairO=o4.xyz;hairT=o4.w;
#ifdef HAIR_MOVES
 q=ivec2((s%256)*2,s/256);hairS0=texelFetch(hairMove,q,0).xyz;hairS1=texelFetch(hairMove,q+ivec2(1,0),0).xyz;
#endif
}
uniform highp sampler2D guides;uniform vec4 hairWave,hairSet;uniform float hairLoose;uniform mat4 hairChest;uniform float hairWide,hairMs;uniform vec2 hairPx;varying vec4 vHair;varying vec3 vHairT;varying vec3 vHairP;varying vec2 vHairC;varying vec3 vHairN;varying float vHairL;
vec4 guideAt(float g,float u){int n=hairN;float x=u*float(n-1);int i=min(int(x),n-2);float f=x-float(i);int j=int(g+.5),o=(j/4096)*n;j=j%4096;
 vec4 a=texelFetch(guides,ivec2(o+max(i-1,0),j),0),b=texelFetch(guides,ivec2(o+i,j),0),c=texelFetch(guides,ivec2(o+i+1,j),0),d=texelFetch(guides,ivec2(o+min(i+2,n-1),j),0);
 vec4 m=(c-a)*.5,q=(d-b)*.5;float f2=f*f,f3=f2*f;return (2.*f3-3.*f2+1.)*b+(f3-2.*f2+f)*m+(3.*f2-2.*f3)*c+(f3-f2)*q;}
float hh(float n){return fract(sin(n*12.9898)*43758.5453);}
vec3 strandAt(float u,out float arc){
#ifdef HAIR_OWN
 vec4 a=guideAt(hairG.x,u);arc=a.w;vec3 p=a.xyz;
#else
 float cut=hairG.w,U=u*cut,lk=hairSet.x*smoothstep(0.,.5,U);vec3 w=vec3(1.-hairW.x-hairW.y,hairW.x,hairW.y);w=mix(w,vec3(1.,0.,0.),lk*.85);
 vec4 a=guideAt(hairG.x,U)*w.x+guideAt(hairG.y,U)*w.y+guideAt(hairG.z,U)*w.z;arc=a.w;
 vec4 e=guideAt(hairG.x,min(1.,U+.03)),e0=guideAt(hairG.x,max(0.,U-.03));vec3 t=normalize(e.xyz-e0.xyz+1e-6),b=normalize(cross(t,normalize(a.xyz+vec3(0.,1e-3,0.)))),n=cross(b,t);
 vec3 p=a.xyz+hairO*mix(1.,.34,lk);
 float r=hairW.z,r2=hairW.w,seed=hh(hairG.x+.5),ph=seed*6.283+(r-.5)*mix(2.6,.55,hairSet.x);
 float on=smoothstep(hairWave.z*a.w*0.+hairWave.z,hairWave.z+.28,U)*min(1.,arc/1.2),am=hairWave.x*on*(.75+.5*hh(hairG.x+7.3)),tu=hairWave.y*6.2832*(.85+.3*hh(hairG.x+3.1));
 float s=arc*tu+ph;p+=am*(n*cos(s)+b*sin(s)*hairWave.w);
 // each strand's own wandering, more toward its end; a few stray well away
 float stray=step(.965,r2)*1.7+1.,wob=stray>1.?.22:1.;float k=hairSet.y*stray*smoothstep(0.,1.,U)*min(1.,arc*.5);
 p+=k*(b*(sin(arc*.55*mix(.6,1.,wob)+r*40.)+.5*wob*sin(arc*1.7+r2*70.))+n*(cos(arc*.47*mix(.6,1.,wob)+r2*55.)+.4*wob*sin(arc*2.1+r*90.)+.35));
 // and one here and there lifts clear of the rest, bowing out and back
 float fly=step(.990,r2)*hairLoose*(1.-exp(-arc*.22));p+=fly*(n*(.55+.5*sin(arc*.21+r*30.))+b*.7*sin(arc*.26+r*61.));
#endif
#ifdef HAIR_MOVES
 p+=mix(hairS0,hairS1,u);
#else
 // what lies on the shoulders stays there as the head turns
 p=mix(p,(hairChest*vec4(p,1.)).xyz,smoothstep(-4.,-20.,p.y)*smoothstep(4.,16.,arc));
#endif
 return p;}
`;
  const SHADE = `
uniform vec3 hairColor,hairTip,hairRoot,hairAccent;varying float vHairA,vHairL;uniform vec4 hairLook;uniform highp sampler3D hairBox;uniform vec3 hairLo,hairSize;uniform mat3 hairIn;varying vec4 vHair;varying vec3 vHairT;varying vec3 vHairP;varying vec2 vHairC;varying vec3 vHairN;
vec4 hairOpen;vec3 hairBase,hairFar;float hairH;
float gs(float b,float x){return exp(-.5*x*x/(b*b))/(2.50663*b);}
void RE_Direct_Hair(const in IncidentLight light,const in vec3 pos,const in vec3 N,const in vec3 V,const in vec3 cc,const in PhysicalMaterial mat,inout ReflectedLight sum){
 vec3 L=light.direction,Tt=normalize(vHairT);float sl=dot(Tt,L),sv=dot(Tt,V),cl=sqrt(max(0.,1.-sl*sl)),cv=sqrt(max(0.,1.-sv*sv));
 float cd=cos(.5*abs(asin(clamp(sv,-1.,1.))-asin(clamp(sl,-1.,1.)))),cp=clamp(dot(L-sl*Tt,V-sv*Tt)/max(1e-3,cl*cv),-1.,1.),ch=sqrt(clamp(.5+.5*cp,0.,1.));
 vec3 lo=hairIn*L;float open=clamp(hairOpen.x+dot(hairOpen.yzw,lo),0.,1.);open=mix(open,1.,hairLook.w);open*=open*(3.-2.*open)*.35+.65;
 float B=hairLook.x*1.3,sh=vHair.z*.10;
 
 #ifdef HAIR_OWN
 const float own_=.4;
 #else
 const float own_=1.;
 #endif
 float R=own_*gs(B,sl+sv+.07+sh)*.25*ch*(.046+.954*pow(1.-clamp(cd*sqrt(.5+.5*dot(L,V)),0.,1.),5.));
 float a=1./(1.19/cd+.36*cd),h=ch*(1.+a*(.6-.8*cp));vec3 abT=pow(hairBase,vec3(.5*sqrt(max(0.,1.-h*h*a*a))/cd));float fT=pow(1.-.046,2.);
 vec3 TT=gs(B*.55,sl+sv-.035+sh)*exp(-3.65*cp-3.98)*fT*abT;
 vec3 TRT=gs(B*1.9,sl+sv-.14+sh)*exp(17.*cp-16.78)*.75*pow(hairBase,vec3(.8/cd));
 float tone=dot(hairBase,vec3(.3,.6,.1));
 // light that has been from strand to strand: softer, and more strongly the hair's own colour the deeper it goes
 vec3 fn=normalize(hairFar+1e-4);float wrap=clamp((dot(fn,L)+.65)/1.65,0.,1.);vec3 ms=sqrt(max(hairBase,vec3(0.)))*wrap*.3183*pow(max(hairBase/max(tone,.004),vec3(.02)),vec3((1.-open)*.32))*1.05*(1.+1.5*(1.-smoothstep(.01,.14,tone)))*(.45+.55*cl);
 vec3 E=light.color*3.14159;
 sum.directSpecular+=E*open*(R*hairLook.y*vec3(min(.8,.30+.95*sqrt(tone)))+TT*open*hairLook.z*.55+TRT*hairLook.y*.72);
 sum.directDiffuse+=E*ms*mix(open,sqrt(open),.35)*hairBase/max(sqrt(hairBase),vec3(.03));
}
#undef RE_Direct
#define RE_Direct RE_Direct_Hair
`;
  const one = {};
  const emptyBox = () => one.box ||= (() => { const t = new T.Data3DTexture(new Uint8Array([255, 128, 128, 128]), 1, 1, 1); t.format = T.RGBAFormat; t.needsUpdate = true; return t; })();
  const colour = (v, d) => { const c = new T.Color(); try { c.set(COLORS[v] || v || d); } catch { c.set(d); } return c; };
  // light goes from strand to strand and comes out brighter and stronger in colour than any one of them, brown and red
  // hair most of all: each strand is that much darker and duller, so the head of hair is the colour that was picked
  const truer = c => { const t = Math.max(.002, .3 * c.r + .6 * c.g + .1 * c.b), w = Math.exp(-((Math.log(t / .065) / 1.25) ** 2)), k = 1 - .48 * w; for (const a of ['r', 'g', 'b']) c[a] = mix(c[a], t, .20 * w) * k; return c; };
  function hairMaterial(o) {
    const m = new T.MeshPhysicalMaterial({ color: 0xffffff, roughness: .5, side: T.DoubleSide }); m.name = o.name || 'Hair'; 
    const c = truer(colour(o.color, '#2a190f')), U = { guides: { value: o.guides }, hairWave: { value: new T.Vector4(...(o.wave || [0, 0, 0]), o.wave?.[3] ?? 1) }, hairSet: { value: new T.Vector4(o.lock || 0, o.fuzz || 0, o.taper ?? .35, 0) }, hairLoose: { value: o.loose || 0 }, hairWide: { value: o.wide }, hairColor: { value: c }, hairAccent: { value: colour(o.accent, '#b04a8a') }, hairTip: { value: o.tip ? colour(o.tip) : c.clone().multiplyScalar(1.22) }, hairRoot: { value: o.root ? colour(o.root) : c.clone().multiplyScalar(.72) },
      hairLook: { value: new T.Vector4(o.rough ?? .2, o.gloss ?? 1, 1, o.box ? 0 : .85) }, hairBox: { value: o.box?.map || emptyBox() }, hairLo: { value: o.box?.lo || new T.Vector3(-1e4, -1e4, -1e4) }, hairSize: { value: o.box?.size || new T.Vector3(2e4, 2e4, 2e4) }, hairIn: { value: new T.Matrix3() }, hairPx: { value: new T.Vector2(1, 1) }, hairList: { value: o.list }, hairMany: { value: o.many }, hairMs: { value: 0 }, hairChest: { value: new T.Matrix4() }, hairN: { value: o.guides.userData.n }, hairMove: { value: o.move || null } };
    Object.defineProperty(m.userData, 'hair', { enumerable: false, value: U }); m.defines = { ...m.defines, ...(o.own ? { HAIR_OWN: 1 } : {}), ...(o.moves ? { HAIR_MOVES: 1 } : {}) };
    const vert = (sh, plain) => { Object.assign(sh.uniforms, U); sh.vertexShader = sh.vertexShader.replace('#include <common>', () => '#include <common>\n' + STRAND)
      .replace(plain ? '#include <begin_vertex>' : '#include <beginnormal_vertex>', (plain ? '#include <begin_vertex>\n' : '') + 'whichStrand();float hU=position.y,hA,hA2;vec3 hP=strandAt(hU,hA),hQ=strandAt(min(1.,hU+.02),hA2),hR=strandAt(max(0.,hU-.02),hA2);vec3 hT=normalize(hQ-hR+1e-7);vec3 objectNormal=normalize(vec3(hP.x,hP.y>0.?hP.y*.55:hP.y*.55*exp(hP.y*.16),hP.z)+vec3(0.,1e-3,0.));' + (plain ? 'transformed=hP;' : ''))
      .replace(plain ? '' : '#include <begin_vertex>', plain ? '' : 'vec3 transformed=hP;')
      .replace('#include <project_vertex>', `vec4 mvPosition=modelViewMatrix*vec4(transformed,1.);vHairT=normalize((modelViewMatrix*vec4(hT,0.)).xyz);
 { vec3 eye=isOrthographic?vec3(0.,0.,1.):normalize(-mvPosition.xyz);vec3 ac=normalize(cross(vHairT,eye)+1e-6);float sc=length(modelViewMatrix[0].xyz);
 float w=hairWide*sc*mix(1.,mix(1.,.12,smoothstep(1.-hairSet.z,1.,hU)),step(.001,hairSet.z))*(.75+.5*hairW.z);
 #ifndef HAIR_OWN
 // each hair comes out of the skin fine and gathers its width, so a hairline fades in rather than starting with blunt ends
 w*=mix(.22,1.,smoothstep(0.,min(1.2,.45*hA/max(hU,.02)),hA));
 #endif
 float px=isOrthographic?1./(projectionMatrix[1][1]*hairPx.y):-mvPosition.z/(projectionMatrix[1][1]*hairPx.y);float mn=px*mix(.5,.38,hairMs);vHairC=vec2(1.,position.x);
 // too fine for the picture: fewer strands, each as fine as can be drawn, so hair stays lines and never turns to grain
 if(w<mn)w=fract(hairW.z*7.31+hairW.w*3.17)<w/mn?mn:0.;
 mvPosition.xyz+=ac*position.x*w; }
 gl_Position=projectionMatrix*mvPosition;vHair=vec4(hU,hairW.z,hairW.w-.5,hA);vHairA=hairT;vHairP=hP;
 #ifdef HAIR_OWN
 vHairL=1.;
 #else
 // no two strands are the same shade, nor two locks
 vHairL=(.62+.80*pow(hh(hairW.z*91.7+1.3),1.5))*(.80+.42*hh(hairG.x+11.7));
 #endif
vHairN=normalize((modelViewMatrix*vec4(objectNormal,0.)).xyz);`); };
    m.onBeforeCompile = sh => { vert(sh);
      sh.fragmentShader = sh.fragmentShader.replace('#include <lights_physical_pars_fragment>', () => '#include <lights_physical_pars_fragment>\n' + SHADE)
        .replace('#include <map_fragment>', `
 hairOpen=texture(hairBox,(vHairP-hairLo+.5)/hairSize);hairOpen.yzw=(hairOpen.yzw-.50196)*2.;hairFar=normalize(vHairN);
 float v_=(.74+.52*vHair.y)*(.9+.35*vHair.z)*vHairL;hairBase=mix(mix(hairRoot,hairColor,smoothstep(0.,2.2,vHair.w)),hairTip,smoothstep(.45,1.,vHair.x)*.8)*v_;hairBase=mix(hairBase,hairAccent*(.55+.45*smoothstep(0.,3.,vHair.w))*v_,step(.5,vHairA));hairBase=clamp(hairBase,vec3(.0035),vec3(.92));diffuseColor.rgb=hairBase;`)
        .replace('#include <normal_fragment_begin>', 'float faceDirection=1.;vec3 normal=normalize(vHairN);vec3 nonPerturbedNormal=normal;')
        .replace('#include <lights_fragment_end>', `{ float sky=mix(hairOpen.x,1.,hairLook.w);sky*=sky*.5+.5;vec3 Tt=normalize(vHairT),V=geometryViewDir;vec3 fk=normalize(hairFar-Tt*dot(hairFar,Tt)+1e-4);
 vec3 amb=ambientLightColor*0.;
 #if defined(USE_ENVMAP)
 vec3 back=getIBLIrradiance(normalize(hairFar+.3*fk));vec3 up=getIBLRadiance(V,normalize(mix(fk,V,.25)),.42);
 reflectedLight.indirectDiffuse+=back*hairBase*sky*(.30+.45*sqrt(hairBase));reflectedLight.indirectSpecular+=up*sky*(.010+.35*hairBase)*hairLook.y*.55;
 #endif
 reflectedLight.indirectDiffuse+=irradiance*hairBase*sky*.32; }`)
        .replace('#include <opaque_fragment>', 'if(!(outgoingLight.r>=0.&&outgoingLight.g>=0.&&outgoingLight.b>=0.&&outgoingLight.r+outgoingLight.g+outgoingLight.b<1e4))outgoingLight=diffuseColor.rgb*.3;outgoingLight=min(outgoingLight,vec3(2.6));\n#include <opaque_fragment>')
        .replace('#include <aomap_fragment>', '');
    };
    m.customProgramCacheKey = () => 'riptide-hair' + (o.own ? 'o' : '') + (o.moves ? 'm' : '');
    // its shadow: every strand, a little fatter, as a lamp sees it
    const dm = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, side: T.DoubleSide }); dm.defines = { ...dm.defines, ...m.defines }; dm.onBeforeCompile = sh => vert(sh, true); dm.customProgramCacheKey = () => m.customProgramCacheKey() + 'd';
    Object.defineProperty(m.userData, 'hairMake', { enumerable: false, value: o }); m.userData.fine = true; Object.defineProperty(m.userData, 'depth', { enumerable: false, value: dm });
    return m;
  }
  // the same hairs for someone whose own face moves them: only where they have moved to is theirs
  function ownMoves(m) { const o = m.userData.hairMake, t = m.userData.hair.hairMove.value, d = new T.DataTexture(new Float32Array(t.image.data.length), t.image.width, t.image.height, T.RGBAFormat, T.FloatType); d.needsUpdate = true; return hairMaterial({ ...o, move: d }); }
  // and for hair that swings: its guides its own
  function ownGuides(m) { const o = m.userData.hairMake, t = o.guides, map = new T.DataTexture(new Float32Array(t.image.data), t.image.width, t.image.height, T.RGBAFormat, T.FloatType); map.needsUpdate = true; map.userData = { ...t.userData }; const mat = hairMaterial({ ...o, guides: map }); return { mat, map }; }
  const inv = new T.Matrix3(), m4 = new T.Matrix4(), v2 = new T.Vector2();
  function strandMesh(geo, mat) { const m = new Strands(geo, mat); m.frustumCulled = false; m.userData.fine = true; m.castShadow = true; m.receiveShadow = false; return m; }
  // (a class of its own, so a copy of the person draws its hair the same way)
  function chestOf(m, U) { if (m.name !== 'HairStrands') return; let c = m.parent; while (c && c.name !== 'mixamorigSpine2') c = c.parent; if (!c) return; const g = m.userData.chest; if (!g) return; m5.fromArray(g); m6.copy(m.matrixWorld).invert().multiply(c.matrixWorld).multiply(m5); U.hairChest.value.copy(m6); }
  const m5 = new T.Matrix4(), m6 = new T.Matrix4();
  function strandReady(r, s, cam) { const U = this.material?.userData?.hair; if (!U) return; chestOf(this, U); m4.multiplyMatrices(cam.matrixWorldInverse, this.matrixWorld).invert(); inv.setFromMatrix4(m4); const e = inv.elements, k = Math.hypot(e[0], e[1], e[2]) || 1; for (let i = 0; i < 9; i++) e[i] /= k; U.hairIn.value.copy(inv); const t = r.getRenderTarget(); U.hairMs.value = t?.samples ? 1 : 0; if (t) U.hairPx.value.set(t.width / 2, t.height / 2); else { r.getDrawingBufferSize(v2); U.hairPx.value.set(v2.x / 2, v2.y / 2); } this.material.uniformsNeedUpdate = true; }
  function strandShadow(r, o, cam, sc) { const U = this.material?.userData?.hair; if (U) { chestOf(this, U); U.hairPx.value.set(512, 512); U.hairMs.value = 0; } }
  class Strands extends T.Mesh {
    get customDepthMaterial() { return this.material?.userData?.depth; } set customDepthMaterial(v) { }
    onBeforeRender(...a) { strandReady.apply(this, a); } onBeforeShadow(...a) { strandShadow.apply(this, a); }
  }
  // (a card's textures stop at some height, so many short hairs stand in several columns)
  const TALL = 4096;
  const guideMap = (rows, n) => { const cols = Math.ceil(rows.length / TALL), h = Math.min(TALL, rows.length), w = n * cols, d = new Float32Array(w * h * 4); rows.forEach((r, i) => d.set(r, ((i % TALL) * w + Math.floor(i / TALL) * n) * 4)); const t = new T.DataTexture(d, w, h, T.RGBAFormat, T.FloatType); t.needsUpdate = true; t.userData = { n }; return t; };

  // ----- a head of hair -----
  const styleOf = W => { const k = W.hair?.style; if (STYLES[k]) return k; const d = Human.dice((+W.seed || 0) * 19 + 2), f = num(W.fem, 0); const L = f > .2 ? ['long', 'wavy', 'bob', 'ponytail', 'bangs', 'curly', 'pixie', 'bun', 'wavy'] : f < -.2 ? ['crop', 'sidepart', 'quiff', 'buzz', 'crop', 'sidepart', 'coils'] : ['pixie', 'crop', 'curly', 'bob', 'sidepart']; return L[Math.floor(d.u() * L.length)]; };
  const colorOf = W => { const h = W.hair || {}; if (h.color) return h.color; const d = Human.dice((+W.seed || 0) * 23 + 4), t = Human.skin.lookOf(W), a = num(W.age, 28); if (a > 58 && d.u() < .8) return a > 70 ? 'white' : 'grey'; const L = t.tone > 52 ? ['black'] : t.tone > 34 ? ['black', 'dark brown', 'dark brown'] : ['dark brown', 'brown', 'chestnut', 'dark blonde', 'blonde', 'auburn', 'brown']; return L[Math.floor(d.u() * L.length)]; };
  function head(kit) {
    const { H } = Human.data, W = kit.W, key = styleOf(W), st = { ...STYLES[key] }; if (key === 'none') return null; const S = kit.S, hr = W.hair || {}, n = st.seg > 20 ? 32 : st.seg > 8 ? 20 : 8;
    if (hr.wave != null) st.wave = [st.wave[0] + num(hr.wave, 0) / 100 * .7, Math.max(st.wave[1], .08), Math.min(st.wave[2], .2)];
    if (hr.part != null && st.part != null && +hr.part) { const at = clamp(num(hr.part, 0) / 100, -1, 1) * 4.5; st.part = at; if (['bob', 'long', 'wavy', 'curly'].includes(key)) st.flow = parted(at, -.15); }
    else if (st.part != null && ['bob', 'long', 'wavy', 'curly'].includes(key)) { const d = Human.dice((+W.seed || 0) * 127 + 9), at = clamp(st.part + d.g() * 1.3, -3.2, 3.2); st.part = at; st.flow = parted(at, -.17); }
    const C = comb(W, S, st, n), o = S.J[H.boneAt.Head], G = C.G, d = Human.dice((+W.seed || 0) * 41 + 13), many = Math.round(38000 * st.strands * clamp(num(hr.density, 100) / 100, .1, 2) * (Human.hair.quality || 1));
    if (Array.isArray(hr.strokes) && hr.strokes.length) brushed(G, n, hr.strokes, C.field, o);
    const box = depthBox(G, n, C.field, o, 175);
    for (const g of G) for (let i = 0; i < n; i++) { g.pts[i * 4] -= o.x; g.pts[i * 4 + 1] -= o.y; g.pts[i * 4 + 2] -= o.z; }
    const hg = new Float32Array(many * 4), hw = new Float32Array(many * 4), ho = new Float32Array(many * 4), flip = hr.flip ? -1 : 1, R = G.map(g => g.c0); let m = 0;
    // guides by place, so each strand finds its nearest quickly
    const cell = new Map(), ck = (x, y, z) => (Math.floor(x / 1.6) + 50) * 10000 + (Math.floor(y / 1.6)) * 100 + Math.floor(z / 1.6) + 50; R.forEach((c, i) => { const k = ck(...c); (cell.get(k) || cell.set(k, []).get(k)).push(i); });
    for (let i = 0; i < many; i++) {
      let r = root(d, W, {}); // (sown thicker along the front of a parting, where the hair turns away to both sides and would leave the skin bare)
      if (st.layers && st.part != null && i < many * .17) for (let k = 0; r && k < 40 && !(r.c0[2] > 5 && r.c0[1] > 166 && Math.abs(r.c0[0] * flip - st.part) < 5.2); k++) r = root(d, W, {});
      if (!r) continue; const c = [r.c0[0] * flip, r.c0[1], r.c0[2]], pt = zoneOf(st, st.part != null && c[2] > -4 ? [c[0] + .22 * Math.sin(c[2] * 1.25 + (+W.seed || 0)) + .46 * d.g(), c[1], c[2]] : c);   // (a parting wanders, and hairs cross it)
      let a = -1, b = -1, e = -1, da = 1e9, db = 1e9, de = 1e9;
      for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) for (const q of cell.get(ck(c[0] + x * 1.6, c[1] + y * 1.6, c[2] + z * 1.6)) || []) { const g = G[q]; if (g.part !== pt && (c[2] > -4 || pt === 2 || g.part === 2)) continue; const l = (g.c0[0] - c[0]) ** 2 + (g.c0[1] - c[1]) ** 2 + (g.c0[2] - c[2]) ** 2; if (l < da) { e = b; de = db; b = a; db = da; a = q; da = l; } else if (l < db) { e = b; de = db; b = q; db = l; } else if (l < de) { e = q; de = l; } }
      if (a < 0) continue; if (b < 0) { b = a; db = 1e9; } if (e < 0) { e = a; de = 1e9; }
      // guides that end up far from the first are left alone, so a strand never hangs between two parts of the style
      const far = q => { const p = G[a].pts, t = G[q].pts, k = (n - 1) * 4; return Math.hypot(p[k] - t[k], p[k + 1] - t[k + 1], p[k + 2] - t[k + 2]) > 6; }; if (b !== a && far(b)) { b = a; db = 1e9; } if (e !== a && far(e)) { e = a; de = 1e9; }
      const wa = 1 / (Math.sqrt(da) + .08), wb = 1 / (Math.sqrt(db) + .08), we = 1 / (Math.sqrt(de) + .08), s = wa + wb + we, p0 = G[a].pts, p1 = G[b].pts, p2 = G[e].pts;
      hg[m * 4] = a; hg[m * 4 + 1] = b; hg[m * 4 + 2] = e; hg[m * 4 + 3] = (1 - (st.cut ? .27 : .34) * d.u() ** 2.2) * mix(.3, 1, sm(0, .75, r.g + .25 * (d.u() - .5))); hw[m * 4] = wb / s; hw[m * 4 + 1] = we / s; hw[m * 4 + 2] = d.u(); hw[m * 4 + 3] = d.u();
      ho[m * 4 + 3] = d.u() < ((G[a].tint || 0) * wa + (G[b].tint || 0) * wb + (G[e].tint || 0) * we) / s * 1.15 ? 1 : 0;
      for (let k = 0; k < 3; k++) ho[m * 4 + k] = on(r, S.P, k) - (k ? k === 1 ? o.y : o.z : o.x) - (p0[k] * wa + p1[k] * wb + p2[k] * we) / s; m++;
    }
    const g = strip(st.seg); g.instanceCount = Math.ceil(m / BLOCK);
    const mat = hairMaterial({ name: 'Hair', list: table([hg.subarray(0, m * 4), hw.subarray(0, m * 4), ho.subarray(0, m * 4)], m), accent: hr.accent, many: m, guides: guideMap(G.map(q => q.pts), n), wave: [st.wave[0], st.wave[1], st.wave[2], key === 'wavy' ? .55 : 1], lock: clamp(st.lock + num(hr.locks, 0) / 100, 0, 1), fuzz: st.fuzz * (1 + num(hr.frizz, 0) / 50), loose: (st.tie ? .5 : st.cut ? 1 : st.len([0, 171, 3]) > 3 ? .45 : 0) * clamp(1 + num(hr.frizz, 0) / 60, 0, 3), wide: .0062 * Math.pow(st.strands * clamp(num(hr.density, 100) / 100, .1, 2) * (Human.hair.quality || 1), -.5), color: colorOf(W), tip: hr.tips, root: hr.roots, box, taper: st.seg < 6 ? .5 : .3, rough: key === 'coils' ? .32 : key === 'curly' ? .25 : .19, gloss: .6 + num(hr.shine, 45) / 100 });
    // (how far a place is from the skin, from the head's own joint, for hair that moves)
    const near = (x, y, z, grad) => C.field([x + o.x, y + o.y, z + o.z], grad);
    return { mesh: strandMesh(g, mat), box, key, G, n, near };
  }

  // ----- brows, lashes and beards: short hairs, each its own guide, rooted in the face -----
  let faceT = null;
  const faceTris = () => faceT ||= (() => { const { A, H } = Human.data, t = []; for (let i = 0; i < H.groups[0][1]; i += 3) t.push(i); return t; })();
  const maskAt = (u, v, c) => { const M = Human.data.A.mask, x = clamp(Math.round(u * 1024 - .5), 0, 1023), y = clamp(Math.round(v * 1024 - .5), 0, 1023); return M[(y * 1024 + x) * 4 + c]; };
  // places on the face by a weight, evenly spread
  function sow(want, d, weight) {
    const { A } = Human.data, idx = A.idx, p = A.pos, out = [], list = [], cum = []; let sum = 0;
    for (const i of faceTris()) { const a = A.of[idx[i]], b = A.of[idx[i + 1]], c = A.of[idx[i + 2]], ux = p[b * 3] - p[a * 3], uy = p[b * 3 + 1] - p[a * 3 + 1], uz = p[b * 3 + 2] - p[a * 3 + 2], vx = p[c * 3] - p[a * 3], vy = p[c * 3 + 1] - p[a * 3 + 1], vz = p[c * 3 + 2] - p[a * 3 + 2]; const s = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2; const x = (p[a * 3] + p[b * 3] + p[c * 3]) / 3, y = (p[a * 3 + 1] + p[b * 3 + 1] + p[c * 3 + 1]) / 3, z = (p[a * 3 + 2] + p[b * 3 + 2] + p[c * 3 + 2]) / 3; if (z < -1 || y > 170) continue; const near = weight.near ? weight.near(x, y, z) : 1; if (near <= 0) continue; sum += s; list.push([i, a, b, c]); cum.push(sum); }
    if (!list.length) return out; const uv = A.uv;
    for (let k = 0, guard = 0; k < want && guard < want * 40; guard++) { const r = d.u() * sum; let lo = 0, hi = cum.length - 1; while (lo < hi) { const m = lo + hi >> 1; if (cum[m] < r) lo = m + 1; else hi = m; } const [i, a, b, c] = list[lo]; let u = d.u(), v = d.u(); if (u + v > 1) { u = 1 - u; v = 1 - v; } const w = 1 - u - v, q = j => p[a * 3 + j] * w + p[b * 3 + j] * u + p[c * 3 + j] * v, U = j => (uv[idx[i] * 2 + j] * w + uv[idx[i + 1] * 2 + j] * u + uv[idx[i + 2] * 2 + j] * v) / 65535; const g = weight.at(q(0), q(1), q(2), U(0), U(1)); if (d.u() < g) { out.push({ a, b, c, u, v, w, c0: [q(0), q(1), q(2)], g }); k++; } }
    return out;
  }
  function shorts(kit, roots, make, o) {
    const { H } = Human.data, S = kit.S, head = S.J[H.boneAt.Head], n = o.n || 6, rows = [], m = roots.length, hw = new Float32Array(m * 4), hg = new Float32Array(m * 4), z3 = new Float32Array(m * 3); if (!m) return null; const d = Human.dice((+kit.W.seed || 0) * 53 + (o.salt || 1));
    roots.forEach((r, i) => { const p = [on(r, S.P, 0), on(r, S.P, 1), on(r, S.P, 2)], nn = unit([on(r, S.N, 0), on(r, S.N, 1), on(r, S.N, 2)]), pts = make(r, p, nn, d, n), row = new Float32Array(n * 4); let l = 0; for (let j = 0; j < n; j++) { const q = pts[j]; if (j) l += Math.hypot(q[0] - pts[j - 1][0], q[1] - pts[j - 1][1], q[2] - pts[j - 1][2]); row[j * 4] = q[0] - head.x; row[j * 4 + 1] = q[1] - head.y; row[j * 4 + 2] = q[2] - head.z; row[j * 4 + 3] = l; } rows.push(row); hg[i * 4] = i; hw[i * 4 + 2] = d.u(); hw[i * 4 + 3] = d.u(); });
    const g = strip(o.seg || 5); g.instanceCount = Math.ceil(m / BLOCK);
    const mesh = strandMesh(g, hairMaterial({ ...o, list: table([hg, hw, z3], m), many: m, move: table([z3, z3], m), guides: guideMap(rows, n), own: true, moves: true })); mesh.name = o.name; mesh.castShadow = !!o.shadow; mesh.userData.shorts = o.name.toLowerCase(); const tips = new Float32Array(m * 3); rows.forEach((r, i) => { for (let a = 0; a < 3; a++) tips[i * 3 + a] = r[(n - 1) * 4 + a] - r[a]; }); for (const [k, v] of [['roots', roots], ['tips', tips]]) Object.defineProperty(mesh.userData, k, { enumerable: false, value: v }); return mesh;
  }
  // no two people's brows are alike: how high they sit, how they arch and thin out, how thick and unruly they are
  function browOf(W) { const d = Human.dice((+W.seed || 0) * 71 + 13), g = () => clamp(d.g(), -1.8, 1.8); return { y: g() * .11, arch: g() * .18, thick: Math.exp(g() * .24 - .10), tail: .5 + .26 * g(), wild: Math.exp(g() * .4), gap: g() * .16, slant: g() * .10 }; }
  function brows(kit) {
    const W = kit.W, b = W.brows || {}, own = browOf(W), thick = (1 + num(b.thickness, 0) / 100) * own.thick, f = clamp(num(W.fem, 0), -1, 1), d = Human.dice((+W.seed || 0) * 59 + 3), base = colour(W.brows?.color || colorOf(W)); const lum = base.r * .3 + base.g * .6 + base.b * .1; if (!W.brows?.color && lum > .05) base.multiplyScalar(.68); if (b.style === 'none') return null;
    // the brow's line: low at the nose, rising to its arch two thirds of the way out, and down a little to a fine tail
    const fem = .5 + .5 * f, up = num(b.arch, 0) / 100 * .5, X0 = .98 + own.gap, X1 = 5.45 + .1 * fem + .5 * own.gap, line = x => { const t = clamp((x - X0) / (X1 - X0), 0, 1), arch = mix(.40, .56, fem) + up + own.arch; return mix(163.95, 164.02, fem) + own.y + own.slant * (t - .4) + arch * Math.sin(Math.min(1, t / .68) * 1.5708) ** 1.25 - (t > .68 ? (mix(.42, .50, fem) + up * .5 + own.arch * .5) * ((t - .68) / .32) ** 1.6 : 0); };
    const half = t => mix(.47, .37, fem) * thick ** .8 * mix(.80, 1, sm(0, .22, t)) * mix(1, clamp(own.tail, .34, .7), sm(.45, 1, t));
    const roots = sow(Math.round(mix(1500, 1250, fem) * clamp(thick, .1, 2)), d, { near: (x, y, z) => y > 162.7 && y < 167 && Math.abs(x) < 6.6 && z > 7 ? 1 : 0, at: (x, y) => { const ax = Math.abs(x), t = (ax - X0) / (X1 - X0); if (t < -.03 || t > 1.02) return 0; const o = Math.abs(y - line(ax)) / half(clamp(t, 0, 1)); return sm(1.45, .2, o) * mix(.16, 1, sm(-.03, .30, t)) * mix(1, .22, sm(.66, 1.02, t)); } });
    return shorts(kit, roots, (r, p, n, d, m) => { const s = Math.sign(r.c0[0]) || 1, ax = Math.abs(r.c0[0]), t = clamp((ax - X0) / (X1 - X0), 0, 1), off = (r.c0[1] - line(ax)) / half(t), slope = Math.atan2(line(ax + .15) - line(ax - .15), .3);
      // up and out at the inner end, then along the brow, the upper hairs lying down to meet the lower ones coming up
      let ang = slope + .78 * sm(.34, 0, t) + .16 - off * mix(.18, .42, sm(.1, .5, t)) + .24 * own.wild * d.g(); const L = mix(.58, .82, sm(0, .4, t)) * mix(1, .62, sm(.6, 1, t)) * (.55 + .75 * d.u()) * (1 + num(b.length, 0) / 100), x = p.slice(), out = []; for (let a = 0; a < 3; a++) x[a] -= n[a] * .015;
      for (let j = 0; j < m; j++) { const u = j / (m - 1), f = [s * Math.cos(ang), Math.sin(ang), 0], k = f[0] * n[0] + f[1] * n[1] + f[2] * n[2]; out.push(x.map((v, a) => v + n[a] * .075 * Math.sin(u * 2.4))); for (let a = 0; a < 3; a++) x[a] += (f[a] - n[a] * k) * L / (m - 1); ang -= (.55 * sm(.4, 0, t) + .12) / (m - 1); } return out; }, { name: 'Brows', color: '#' + base.getHexString(), wide: .0040, taper: .8, seg: 6, rough: .34, gloss: .35, salt: 2, shadow: false });
  }
  // lashes: sown along the lids' edges, curving out and up from the top, down from the bottom
  function lashes(kit) {
    const { A, H } = Human.data, W = kit.W, l = W.lashes || {}, f = clamp(num(W.fem, 0), -1, 1), len = (1 + num(l.length, 0) / 100) * (f > 0 ? 1.08 : .88), d = Human.dice((+W.seed || 0) * 61 + 5), roots = []; if (l.style === 'none') return null;
    // the lid's edge: where the eye opening's distance is just past nothing
    const all = sow(2600, d, { near: (x, y, z) => Math.abs(y - 162.4) < 1.6 && Math.abs(x) > 1.2 && Math.abs(x) < 5.3 && z > 9 ? 1 : 0, at: (x, y, z, u, v) => { const g = maskAt(u, v, 1) / 128; return g > .012 && g < .085 ? 1 : 0; } });
    // the eye's corners, to tell the top lid from the bottom
    for (const s of [1, -1]) { const L = all.filter(r => r.c0[0] * s > 0); let a = L[0], b = L[0]; for (const r of L) { if (r.c0[0] * s < a.c0[0] * s) a = r; if (r.c0[0] * s > b.c0[0] * s) b = r; } if (!a) continue; const x0 = a.c0[0] * s, x1 = b.c0[0] * s; for (const r of L) { const t = (r.c0[0] * s - x0) / (x1 - x0), y = mix(a.c0[1], b.c0[1], t), top = r.c0[1] > y; r.t = t; r.top = top; r.s = s; r.k = t; } const pick = (top, n, t0, t1) => { const M = L.filter(r => r.top === top).sort((a, b) => a.t - b.t); let j = 0; for (let q = 0; q < n; q++) { const at = mix(t0, t1, (q + .5 * d.u()) / n); while (j < M.length - 1 && M[j].t < at) j++; let best = null; for (let e = Math.max(0, j - 5); e < Math.min(M.length, j + 5); e++) if (!M[e].used && (!best || Math.abs(M[e].t - at) < Math.abs(best.t - at))) best = M[e]; if (best && Math.abs(best.t - at) < .06) { best.used = 1; roots.push(best); } } }; pick(true, 150, .10, 1); pick(false, 66, .25, .99); }
    return shorts(kit, roots, (r, p, n, d, m) => { const t = r.t, top = r.top, L = (top ? mix(.42, .92, sm(.05, .8, t)) * (1 - .2 * sm(.9, 1, t)) : .38) * len * (.7 + .42 * d.u()), fan = (t - .46) * 1.15, c = Math.round(t * 34) / 34 - t, out = []; const a = top ? -.25 : -.28; let x = p.slice(), ang = a + .08 * d.g(); const o = unit([r.s * fan + r.s * c * 5, 0, 1]); for (let j = 0; j < m; j++) { out.push(x.slice()); const q = L / (m - 1); x[0] += o[0] * Math.cos(ang) * q; x[2] += o[2] * Math.cos(ang) * q; x[1] += Math.sin(ang) * q; ang += (top ? 1.12 : -.5) / (m - 1); } return out; }, { name: 'Lashes', color: l.color || '#0d0807', wide: .0074 * (1 + num(l.thickness, 0) / 100), taper: .85, seg: 7, n: 7, rough: .3, gloss: .5, salt: 3 });
  }
  const BEARDS = { stubble: { name: 'Stubble', len: () => .22, many: 13000 }, short: { name: 'Short beard', len: p => .95, many: 29000 }, full: { name: 'Full beard', len: p => 1.5 + 1.5 * sm(156, 151.5, p[1]) * sm(4, 11, p[2]), many: 22000 }, long: { name: 'Long beard', len: p => 1.8 + 6 * sm(156, 151, p[1]) * sm(4, 11, p[2]), many: 22000 }, moustache: { name: 'Moustache', len: () => 1.1, many: 4500, only: 'tash' }, goatee: { name: 'Goatee', len: p => 1.2 + .8 * sm(154, 151, p[1]), many: 8000, only: 'chin' }, none: { name: 'None' } };
  const blob = (x, y, z, c, r) => Math.exp(-(((x - c[0]) / r[0]) ** 2 + ((y - c[1]) / r[1]) ** 2 + ((z - c[2]) / r[2]) ** 2));
  function beardAt(x, y, z, u, v, only) {
    const ax = Math.abs(x), M = maskAt(u, v, 0), out = (M / 255 - .502) * 2, off = sm(.05, .22, out);
    const tash = 1.35 * blob(ax, y, z, [1.15, 157.35, 14.4], [2.0, .62, 2.6]) * sm(158.75, 158.2, y), line = sm(158.1, 155.9, y - 3.3 * clamp((ax - 2.4) / 4.4, 0, 1.4) ** 1.75 + .30 * Math.sin(x * 3.1 + z * 2.3)) * sm(3.9, 5.4, z), under = 1 - .8 * blob(ax, y, z, [1.7, 154.15, 13.4], [.7, .45, 1.6]);
    const sideb = sm(5.6, 6.8, ax) * sm(163.5, 161, y) * sm(3.7, 4.7, z) * sm(8.2, 6.4, z), low = sm(150.1, 151.7, y + .9 * sm(9, 12, z) - .12 * Math.max(0, 6 - z)); let w = Math.max(line * under, tash, sideb);
    if (only === 'tash') w = tash; if (only === 'chin') w = Math.max(tash, sm(3.3, 2.5, ax) * sm(157, 156, y) * under * sm(8, 10, z));
    return clamp(w * off * low, 0, 1);
  }
  function beard(kit) {
    const W = kit.W, k = W.hair?.beard, st = BEARDS[k]; if (!st || k === 'none') return null; const d = Human.dice((+W.seed || 0) * 67 + 9), q = Human.hair.quality || 1, lk = 1 + num(W.hair?.beardLength, 0) / 100;
    const roots = sow(Math.round(st.many * (q < .2 ? .4 : 1)), d, { near: (x, y, z) => y < 164.5 && y > 146.5 && z > 1 ? 1 : 0, at: (x, y, z, u, v) => beardAt(x, y, z, u, v, st.only) }), c = colour(W.hair?.beardColor || colorOf(W)).multiplyScalar(.85);
    return shorts(kit, roots, (r, p, n, d, m) => { const c = r.c0, s = Math.sign(c[0]) || 1, chin = sm(156.5, 152, c[1]) * sm(4, 10, c[2]), tash = c[1] > 156.3 && Math.abs(c[0]) < 3.2 && c[2] > 11, L = st.len(c) * lk * (.7 + .55 * d.u()) * mix(.22, 1, r.g ** .8); const f = tash ? [s * .9, -.75, .1] : [c[0] * .03, -1, .12 + .3 * chin], t = f[0] * n[0] + f[1] * n[1] + f[2] * n[2]; for (let a = 0; a < 3; a++) f[a] -= n[a] * t; unit(f); const li = L < .4 ? .55 : .42, w = [d.g(), d.g(), d.g()], cu = .05 + .09 * Math.min(1, L / 2), ph = d.u() * 6.28; const out = [], x = p.slice(), v = unit([0, 1, 2].map(a => n[a] * li + f[a] * (1 - li) + .13 * w[a])); for (let a = 0; a < 3; a++) x[a] -= n[a] * .02; for (let j = 0; j < m; j++) { const u = j / (m - 1); out.push(x.map((q, a) => q + (L > .5 ? cu * Math.sin(ph + u * L * 3.4 + a * 1.9) * u : 0))); v[1] -= .12 * L / (m - 1); v[0] -= x[0] * .012 * chin * L / (m - 1); unit(v); for (let a = 0; a < 3; a++) x[a] += v[a] * L / (m - 1); } return out; },
      { name: 'Beard', color: '#' + c.getHexString(), wide: .0062, taper: .4, seg: st.len([0, 155, 12]) > .5 ? 7 : 2, n: 8, rough: .34, gloss: .22, salt: 5, shadow: true });
  }
  Human.PARTS_OF.push((g, kit) => {
    const { H, A } = Human.data, bone = kit.B.list[H.boneAt.Head], put = m => { if (!m) return; m.scale.setScalar(Human.CM); bone.add(m); };
    const h = head(kit); if (h) { put(h.mesh); h.mesh.name = 'HairStrands'; const ch = kit.B.list[H.boneAt.Spine2]; g.updateMatrixWorld(true); h.mesh.userData.chest = ch.matrixWorld.clone().invert().multiply(h.mesh.matrixWorld).toArray(); kit.hair = h; }
    // the scalp shows the hair's colour between the strands
for (const m of g.children) if (m.name === 'face' || m.name === 'body') { const U = m.material.userData.skin; if (U) { U.scalpColor.value.copy(h ? h.mesh.material.userData.hair.hairRoot.value : new T.Color(0, 0, 0)).multiplyScalar(1.1); U.scalpAmt.value = h ? h.key === 'buzz' ? .55 : .85 : 0; U.hairLine.value = LINE.map(l => new T.Vector2(...l)); U.hairWho.value.set(clamp(num(kit.W.fem, 0), -1, 1), num(kit.W.hair?.line, 0) * .036 + ownLine(kit.W).up, ownLine(kit.W).peak, ownLine(kit.W).lean); if (h) { U.hairBox.value = h.box.map; U.hairLo.value.copy(h.box.lo).add(kit.S.J[H.boneAt.Head]); U.hairSize.value.copy(h.box.size); U.hairOn.value = 1; } } }
    put(kit.brows = brows(kit)); put(kit.lashes = lashes(kit)); put(kit.beard = beard(kit));
  });
  Human.hair = { lineOf, ownMoves, ownGuides, browOf, STYLES, COLORS, BEARDS, styleOf, colorOf, beardAt, grows, quality: 1, samples: 4 };
})();
