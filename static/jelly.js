// Jelly: a layer that is soft, so it squashes when it lands, stretches as it leaps, leans back when it is pushed and
// wobbles before it settles, from its own moves (keyframes, physics, a formula or music) with nothing to key. Jelly %
// in the Jelly section is how soft it is (0 is off); Settles % how quickly the wobble dies away; Held at is the side
// that moves with the layer while the rest lags behind it: the bottom for something that sits on the ground (it
// squashes onto it and leans back as it slides), the top for something that hangs, the middle for something that
// floats. Squashed one way it bulges out the other, as jelly keeps its size.
//
// How: a grid of points over the layer, each pulled towards where it would be if the layer were stiff, those near the
// held side hard and the rest softly, joined to their neighbours by springs, with a push from inside that keeps its
// size; worked out in small steps from the layer's start in the canvas's own space, so the points carry on when the
// layer stops or turns. What it draws is the layer bent from the grid's rest onto where the points got to (smoothly,
// through Catmull-Rom curves between them). Each step is remembered, so scrubbing and exporting are quick, and it is
// worked out again only when the layer's moves change. Works on anything flat that draws: pictures, footage, text and
// shapes. Agents use jelly.
const Jelly = (() => {
  const KEYS = ['jelly', 'jellySettle', 'jellyHold'];
  const HOLDS = [['bottom', 'Bottom'], ['middle', 'Middle'], ['top', 'Top'], ['left', 'Left'], ['right', 'Right']];
  Object.assign(DEFAULTS, { jelly: 0, jellySettle: 40, jellyHold: 'bottom' });
  Object.assign(LABEL, { jelly: 'Jelly %', jellySettle: 'Settles %', jellyHold: 'Held at' });
  FRAME_CHOICES.jellyHold = HOLDS;
  const w = GROUPS.findIndex(g => g[0] === 'Warp'); GROUPS.splice(w < 0 ? 1 : w + 1, 0, ['Jelly', KEYS]);
  for (const t of Object.keys(PROPS)) if (PROPS[t].includes('rotation') && !PROPS[t].includes('jelly')) PROPS[t].push(...KEYS);
  // the softness and the hold side show only once it is soft
  Object.assign(window.PROP_SHOW ||= {}, { jelly: L => can(L), jellySettle: (L, o) => can(L) && +o.jelly > 0, jellyHold: (L, o) => can(L) && +o.jelly > 0 });

  const can = L => typeof Puppet !== 'undefined' && Puppet.can(L);
  const on = (L, o) => +(o?.jelly ?? L.p.jelly) > 0 && can(L);
  const RATE = 60, SUB = 4, DT = 1 / (RATE * SUB);
  const sims = new Map();   // layer id: { sig, nx, ny, hw, hh, rest, frames: [Float32Array offsets], pos, vel, k }

  const pick = o => ({ x: +o.x || 0, y: +o.y || 0, r: (+o.rotation || 0) * Math.PI / 180, kx: (o.scale ?? 1) * (o.sx ?? 1), ky: (o.scale ?? 1) * (o.sy ?? 1) });
  const mix = (a, b, f) => ({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, r: a.r + (b.r - a.r) * f, kx: a.kx + (b.kx - a.kx) * f, ky: a.ky + (b.ky - a.ky) * f });
  const toWorld = (T, lx, ly) => { const x = lx * T.kx, y = ly * T.ky, c = Math.cos(T.r), s = Math.sin(T.r); return [T.x + x * c - y * s, T.y + x * s + y * c]; };
  const toLocal = (T, wx, wy) => { const dx = wx - T.x, dy = wy - T.y, c = Math.cos(T.r), s = Math.sin(T.r); return [(dx * c + dy * s) / (T.kx || 1e-6), (-dx * s + dy * c) / (T.ky || 1e-6)]; };

  // what the simulation depends on: the layer's own moves and settings, and the scene's physics when it falls
  function signature(L) {
    const P = L.p, own = ['x', 'y', 'rotation', 'scale', 'sx', 'sy', 'w', 'h', 'size', 'text', 'jelly', 'jellySettle', 'jellyHold', 'phys', 'ex'].map(k => P[k]);
    const keys = ['x', 'y', 'rotation', 'scale', 'sx', 'sy'].map(k => L.keys?.[k] || null);
    const phys = P.phys && P.phys !== 'none' ? S.layers.filter(l => l.p.phys && l.p.phys !== 'none').map(l => [l.id, l.p.x, l.p.y, l.p.rotation, l.keys?.x, l.keys?.y, l.p.bounce, l.p.mass]) : 0;
    return JSON.stringify([own, keys, L.ex || null, L.react || null, L.in, L.out, S.dur, phys, S.gravity, S.walls]);
  }

  function setup(L) {
    const t0 = lin(L), b = bounds(L, t0), hw = Math.max(1, Math.abs(b.w) / 2), hh = Math.max(1, Math.abs(b.h) / 2);
    const long = 7, nx = hw >= hh ? long : Math.max(3, Math.round(long * hw / hh)), ny = hh >= hw ? long : Math.max(3, Math.round(long * hh / hw));
    const n = nx * ny, rest = new Float64Array(n * 2), hold = new Float64Array(n);
    const side = L.p.jellyHold || 'bottom';
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const q = j * nx + i, u = i / (nx - 1), v = j / (ny - 1); rest[q * 2] = -hw + 2 * hw * u; rest[q * 2 + 1] = -hh + 2 * hh * v;
      // how firmly each point keeps to the layer: fully on the held side, falling away across it
      const d = side === 'bottom' ? 1 - v : side === 'top' ? v : side === 'left' ? u : side === 'right' ? 1 - u : Math.hypot(u - .5, v - .5) * 2 / Math.SQRT2;
      hold[q] = Math.exp(-3.2 * d);
    }
    // springs between neighbours: along, across and both diagonals, so it keeps its shape as well as its edges
    const springs = [];
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const q = j * nx + i;
      if (i < nx - 1) springs.push(q, q + 1); if (j < ny - 1) springs.push(q, q + nx);
      if (i < nx - 1 && j < ny - 1) springs.push(q, q + nx + 1, q + 1, q + nx);
      // and two apart, so it bends in one smooth curve rather than kinking between neighbours
      if (i < nx - 2) springs.push(q, q + 2); if (j < ny - 2) springs.push(q, q + 2 * nx); }
    const ring = []; for (let i = 0; i < nx; i++) ring.push(i); for (let j = 1; j < ny; j++) ring.push(j * nx + nx - 1);
    for (let i = nx - 2; i >= 0; i--) ring.push((ny - 1) * nx + i); for (let j = ny - 2; j > 0; j--) ring.push(j * nx);
    return { nx, ny, hw, hh, n, rest, hold, springs: Int32Array.from(springs), ring: Int32Array.from(ring), frames: [], t0, pos: null, vel: null, T: null };
  }
  const areaOf = (p, ring) => { let a = 0; for (let k = 0; k < ring.length; k++) { const i = ring[k], j = ring[(k + 1) % ring.length]; a += p[i * 2] * p[j * 2 + 1] - p[j * 2] * p[i * 2 + 1]; } return a / 2; };

  // the transform at T, from samples at twice the frame rate (the layer's state is the costly part)
  function tf(L, s, t) {
    const at = Math.max(s.t0, Math.min(lout(L), t)), k = (at - s.t0) * RATE * 2, i = Math.floor(k), f = k - i;
    s.T ||= []; const get = m => s.T[m] ||= pick(state(L, s.t0 + m / (RATE * 2)));
    return f < 1e-9 ? get(i) : mix(get(i), get(i + 1), f);
  }

  // on to frame F (from the layer's start, at the frame rate), remembering each frame's bend
  function run(L, s, F) {
    const p = +L.p.jelly / 100, settle = +(L.p.jellySettle ?? 40) / 100;
    const hz = 5.5 - 4.3 * p, om = 2 * Math.PI * hz, kg = om * om, ks = kg * 4, zeta = .06 + .7 * settle, damp = 2 * zeta * om;
    const { n, rest, hold, springs, ring } = s;
    if (!s.pos) {
      const T = tf(L, s, s.t0); s.pos = new Float64Array(n * 2); s.vel = new Float64Array(n * 2);
      for (let q = 0; q < n; q++) { const [x, y] = toWorld(T, rest[q * 2], rest[q * 2 + 1]); s.pos[q * 2] = x; s.pos[q * 2 + 1] = y; }
      s.frames.push(new Float32Array(n * 2));
    }
    const pos = s.pos, vel = s.vel, goal = new Float64Array(n * 2), goalV = new Float64Array(n * 2), F2 = new Float64Array(n * 2);
    while (s.frames.length <= F) {
      const fr = s.frames.length - 1;
      for (let sub = 0; sub < SUB; sub++) {
        const t = s.t0 + (fr + (sub + 1) / SUB) / RATE, T = tf(L, s, t), Tb = tf(L, s, t - DT);
        for (let q = 0; q < n; q++) { const [x, y] = toWorld(T, rest[q * 2], rest[q * 2 + 1]), [bx, by] = toWorld(Tb, rest[q * 2], rest[q * 2 + 1]);
          goal[q * 2] = x; goal[q * 2 + 1] = y; goalV[q * 2] = (x - bx) / DT; goalV[q * 2 + 1] = (y - by) / DT; }
        F2.fill(0);
        // each point pulled to where it would be on a stiff layer, damped against how that place moves
        for (let q = 0; q < n; q++) { const h = .06 + .94 * hold[q], kq = kg * h * 6, dq = damp * Math.sqrt(h * 6);
          for (const a of [0, 1]) F2[q * 2 + a] += kq * (goal[q * 2 + a] - pos[q * 2 + a]) - dq * (vel[q * 2 + a] - goalV[q * 2 + a]); }
        // neighbours held at the distance their places are apart now (so a layer that grows takes its springs with it)
        for (let m = 0; m < springs.length; m += 2) { const a = springs[m], b = springs[m + 1];
          const dx = pos[b * 2] - pos[a * 2], dy = pos[b * 2 + 1] - pos[a * 2 + 1], l = Math.hypot(dx, dy) || 1e-9;
          const L0 = Math.hypot(goal[b * 2] - goal[a * 2], goal[b * 2 + 1] - goal[a * 2 + 1]), ux = dx / l, uy = dy / l;
          const rv = (vel[b * 2] - vel[a * 2]) * ux + (vel[b * 2 + 1] - vel[a * 2 + 1]) * uy, f = ks * (l - L0) + damp * .5 * rv;
          F2[a * 2] += f * ux; F2[a * 2 + 1] += f * uy; F2[b * 2] -= f * ux; F2[b * 2 + 1] -= f * uy; }
        // a push out along the edge when it is squeezed smaller than it should be, and in when larger, so it bulges
        const A = areaOf(pos, ring), A0 = areaOf(goal, ring), pr = A0 ? ks * 3 * (Math.abs(A0) - Math.abs(A)) / Math.abs(A0) * Math.sign(A0) : 0;
        for (let k = 0; k < ring.length; k++) { const prev = ring[(k + ring.length - 1) % ring.length], next = ring[(k + 1) % ring.length], q = ring[k];
          const tx = pos[next * 2] - pos[prev * 2], ty = pos[next * 2 + 1] - pos[prev * 2 + 1];
          F2[q * 2] += pr * ty * .5; F2[q * 2 + 1] -= pr * tx * .5; }
        for (let q = 0; q < n * 2; q++) { vel[q] += F2[q] * DT; pos[q] += vel[q] * DT; }
      }
      // the bend this frame: each point's place in the layer's own units, less where it rests
      const T = tf(L, s, s.t0 + (fr + 1) / RATE), off = new Float32Array(n * 2); let most = 0;
      for (let q = 0; q < n; q++) { const [lx, ly] = toLocal(T, pos[q * 2], pos[q * 2 + 1]);
        off[q * 2] = Number.isFinite(lx) ? lx - rest[q * 2] : 0; off[q * 2 + 1] = Number.isFinite(ly) ? ly - rest[q * 2 + 1] : 0; most = Math.max(most, Math.hypot(off[q * 2], off[q * 2 + 1])); }
      // a hard stop from a great speed would fling it out of all shape: the whole bend is eased off past about a
      // third of its smaller side, all points alike, so it stays one smooth curve
      const R = Math.min(s.hw, s.hh) * 2 * (.18 + .3 * p);
      if (most > 1e-9) { const k = R * Math.tanh(most / R) / most; if (k < 1) for (let q = 0; q < n * 2; q++) off[q] *= k; }
      s.frames.push(off);
    }
  }
  function simOf(L) {
    const sig = signature(L); let s = sims.get(L.id);
    if (!s || s.sig !== sig) { s = setup(L); s.sig = sig; sims.set(L.id, s); }
    return s;
  }
  // the offsets at T, between the two frames round it
  function offsetsAt(L, t) {
    const s = simOf(L), k = Math.max(0, (Math.min(t, lout(L)) - s.t0) * RATE), F = Math.floor(k), f = k - F;
    run(L, s, Math.min(F + 1, Math.ceil((lout(L) - s.t0) * RATE) + 1));
    const a = s.frames[Math.min(F, s.frames.length - 1)], b = s.frames[Math.min(F + 1, s.frames.length - 1)];
    const out = new Float32Array(a.length); for (let i = 0; i < a.length; i++) out[i] = a[i] + (b[i] - a[i]) * f; return { s, off: out };
  }
  const cr = (p0, p1, p2, p3, u) => .5 * (2 * p1 + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u + (-p0 + 3 * p1 - 3 * p2 + p3) * u * u * u);
  // the bend as a map of the layer's own points, smooth between the grid's points
  function map(L, o, t) {
    if (!on(L, o)) return null;
    const { s, off } = offsetsAt(L, t), { nx, ny, hw, hh } = s;
    const at = (i, j, a) => off[((Math.max(0, Math.min(ny - 1, j))) * nx + Math.max(0, Math.min(nx - 1, i))) * 2 + a];
    return (x, y) => {
      const gu = Math.max(0, Math.min(nx - 1, (x + hw) / (2 * hw) * (nx - 1))), gv = Math.max(0, Math.min(ny - 1, (y + hh) / (2 * hh) * (ny - 1)));
      const i = Math.min(nx - 2, Math.floor(gu)), j = Math.min(ny - 2, Math.floor(gv)), u = gu - i, v = gv - j, d = [0, 0];
      for (const a of [0, 1]) { const rows = []; for (let m = -1; m <= 2; m++) rows.push(cr(at(i - 1, j + m, a), at(i, j + m, a), at(i + 1, j + m, a), at(i + 2, j + m, a), u)); d[a] = cr(rows[0], rows[1], rows[2], rows[3], v); }
      return [x + d[0], y + d[1]];
    };
  }
  // how far it is bent at T, the most any point is off its rest, as a share of the layer's size
  function amount(L, t) { const { s, off } = offsetsAt(L, t); let m = 0; for (let q = 0; q < s.n; q++) m = Math.max(m, Math.hypot(off[q * 2], off[q * 2 + 1])); return m / Math.max(s.hw, s.hh) / 2; }
  // the box it fills at T, in its own units (for tests and agents): the bent grid's extent
  function extent(L, t) { const { s, off } = offsetsAt(L, t); let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (let q = 0; q < s.n; q++) { const x = s.rest[q * 2] + off[q * 2], y = s.rest[q * 2 + 1] + off[q * 2 + 1]; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    return { w: x1 - x0, h: y1 - y0, top: y0, bottom: y1, rest: { w: s.hw * 2, h: s.hh * 2 } }; }

  // drawn through the pin mesh, after the warp grid and before the corner pin
  (window.BENDS ||= []).push({ on, map });
  LIVE.ops.jelly = async a => {
    const ls = a?.layer != null ? [S.layers.find(l => String(l.id) === String(a.layer) || l.name === a.layer)] : selLayers();
    if (!ls.length || !ls[0]) throw new Error(a?.layer != null ? `No layer ${JSON.stringify(a.layer)}` : 'Pick a layer, or give layer');
    for (const L of ls) if (!can(L)) throw new Error(`${L.name} can't be made soft (it doesn't draw flat)`);
    if (a.hold != null && !HOLDS.some(h => h[0] === a.hold)) throw new Error(`hold is ${HOLDS.map(h => h[0]).join(', ')}`);
    for (const L of ls) { if (a.amount != null) L.p.jelly = Math.max(0, Math.min(100, +a.amount)); else if (!+L.p.jelly) L.p.jelly = 50;
      if (a.settle != null) L.p.jellySettle = Math.max(0, Math.min(100, +a.settle)); if (a.hold != null) L.p.jellyHold = a.hold; }
    commit(); refresh();
    return { ok: true, message: ls.map(L => +L.p.jelly ? `${L.name} is jelly ${L.p.jelly}%, settling ${L.p.jellySettle}%, held at its ${L.p.jellyHold}` : `${L.name} is stiff again`).join('; ') };
  };
  return { KEYS, HOLDS, on, map, amount, extent, forget: id => id == null ? sims.clear() : sims.delete(id) };
})();
