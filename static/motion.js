// ---------- directions: telling a person where to go and what to do ----------
// Instead of keying a figure joint by joint and place by place, give it directions, in order: walk to here, run to
// there, stand for two seconds facing the camera, wave, sit. Everything in between is worked out: the route
// rounded through each point, the speed picking up from a standstill and easing off before a stop or a sharp bend,
// the stride lengthening as they go faster (a stroll, a brisk walk, a jog, a sprint each look their own), a walk
// easing into a run, a turn on the spot before setting off the other way, leaning into speed-ups and bends, the
// head looking into a turn before the body follows, and a gesture easing in and out over whatever the legs do.
// A person's directions are P.plan = {start: seconds, beats: [...]}, from where they stand (P.at) and the way they
// face (P.turn[1]). Each beat is one of:
//   {do: 'walk' | 'run' (or 'stroll', 'sneak', 'brisk', 'jog', 'sprint'), to: [x, z], speed: a name or m/s,
//    act: a gesture to do on the way, look: [x, y, z] to look at on the way}
//   {do: 'stand' | a gesture (see Actors.GESTURES) | 'sit' | 'dance', for: seconds, face: degrees or [x, z],
//    look: [x, y, z]}
//   {do: 'turn', face: degrees or [x, z]}
// and any beat can carry mood: the face they wear through it (see People.MOODS), eased in as it starts.
// The same directions move the toon and blocky characters (their own walk and acts), and keyed places move a
// person at the speed their keys give, with the same speed-aware stride.
const Motion = (() => {
  const T = window.RiptideThree, M = World.M, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), TAU = Math.PI * 2;
  const deg = v => v * Math.PI / 180, rad = v => v * 180 / Math.PI, smooth = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
  const wrap = a => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };
  const mix = (a, b, f) => a + (b - a) * f, r2 = v => Math.round(v * 100) / 100;
  // how fast: a gait and metres a second
  const SPEEDS = { sneak: ['walk', .7, 'Sneak'], stroll: ['walk', .95, 'Stroll'], walk: ['walk', 1.35, 'Walk'], brisk: ['walk', 1.8, 'Brisk walk'],
    jog: ['run', 2.7, 'Jog'], run: ['run', 3.8, 'Run'], sprint: ['run', 6.5, 'Sprint'] };
  const WALKS = ['sneak', 'stroll', 'walk', 'brisk'], RUNS = ['jog', 'run', 'sprint'];
  const BODY = { sit: 'Sit', dance: 'Dance' };                 // moves of the whole body, eased into from standing
  const gestures = () => (typeof Actors !== 'undefined' && Actors.GESTURES) || {};
  const isMove = b => !!b && !!SPEEDS[b.do] && Array.isArray(b.to);
  const ptOf = v => Array.isArray(v) ? (v.length >= 3 ? [+v[0] || 0, +v[2] || 0] : [+v[0] || 0, +v[1] || 0]) : null;
  // a beat's speed: m/s, and 0 walking or 1 running
  function speedOf(b) {
    const name = SPEEDS[b.speed] ? b.speed : SPEEDS[b.do] && b.do !== 'walk' && b.do !== 'run' ? b.do : null;
    const gait = name ? SPEEDS[name][0] : b.do === 'run' ? 'run' : 'walk';
    let v = isFinite(+b.speed) && +b.speed > 0 ? +b.speed : SPEEDS[name || (gait === 'run' ? 'run' : 'walk')][1];
    v = gait === 'run' ? clamp(v, 1.8, 10) : clamp(v, .3, 2.5);
    return { v, r: gait === 'run' ? 1 : 0 };
  }
  const lenOf = b => { const G = gestures()[b.do]; const v = +b.for;
    return v > 0 ? clamp(v, .1, 600) : G ? G.len : BODY[b.do] ? 4 : b.do === 'turn' ? 0 : 2; };

  // ----- the route: straight between the points, rounded through each one -----
  function route(pts, secs) {
    const X = [], Z = [], sec = [];
    const add = (x, z, k) => { const n = X.length; if (n && Math.hypot(x - X[n - 1], z - Z[n - 1]) < 1e-4) return; X.push(x); Z.push(z); sec.push(k); };
    const line = (a, b, k) => { const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / .02)); for (let i = 0; i <= n; i++) add(mix(a[0], b[0], i / n), mix(a[1], b[1], i / n), k); };
    let from = pts[0];
    for (let i = 0; i < pts.length - 1; i++) {
      const A = pts[i], B = pts[i + 1], C = pts[i + 2];
      if (!C) { line(from, B, i); break; }
      const din = [B[0] - A[0], B[1] - A[1]], dout = [C[0] - B[0], C[1] - B[1]], li = Math.hypot(...din), lo = Math.hypot(...dout);
      const th = Math.acos(clamp((din[0] * dout[0] + din[1] * dout[1]) / (li * lo || 1), -1, 1));
      // the faster they go, the wider they take the bend
      const r = clamp(.3 + .25 * Math.min(secs[i].v, secs[i + 1].v), .35, 2.4), cut = th < deg(3) ? 0 : Math.min(r * Math.tan(th / 2), li * .45, lo * .45);
      const P1 = [B[0] - din[0] / li * cut, B[1] - din[1] / li * cut], P2 = [B[0] + dout[0] / lo * cut, B[1] + dout[1] / lo * cut];
      line(from, P1, i);
      if (cut > 0) { const n = Math.max(2, Math.ceil(cut * 2 / .02));
        for (let j = 1; j <= n; j++) { const u = j / n, a = (1 - u) ** 2, b = 2 * u * (1 - u), c = u * u; add(a * P1[0] + b * B[0] + c * P2[0], a * P1[1] + b * B[1] + c * P2[1], u < .5 ? i : i + 1); } }
      from = P2;
    }
    const N = X.length, S = new Float64Array(N), H = new Float64Array(N), K = new Float64Array(N);
    for (let i = 1; i < N; i++) S[i] = S[i - 1] + Math.hypot(X[i] - X[i - 1], Z[i] - Z[i - 1]);
    for (let i = 0; i < N; i++) { const a = Math.max(0, i - 1), b = Math.min(N - 1, i + 1); H[i] = Math.atan2(X[b] - X[a], Z[b] - Z[a]); }
    // how sharply it bends (radians a metre), smoothed a little
    for (let i = 0; i < N; i++) { const a = Math.max(0, i - 4), b = Math.min(N - 1, i + 4); K[i] = S[b] > S[a] ? wrap(H[b] - H[a]) / (S[b] - S[a]) : 0; }
    return { X, Z, S, H, K, sec, len: N ? S[N - 1] : 0 };
  }
  // the index at distance S along a route (binary search)
  function at(R, s) { let lo = 0, hi = R.S.length - 1; if (s <= 0) return [0, 0]; if (s >= R.S[hi]) return [hi, 0];
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (R.S[m] <= s) lo = m; else hi = m; } return [lo, (s - R.S[lo]) / (R.S[hi] - R.S[lo] || 1)]; }

  // ----- going along it: speeding up, keeping to each beat's speed, slowing for bends and to stop -----
  const DT = 1 / 120;
  function travel(R, secs, height, ph0) {
    const N = R.S.length, cap = new Float64Array(N), back = new Float64Array(N);
    for (let i = 0; i < N; i++) { const s = secs[R.sec[i]], lat = mix(2.2, 5.5, s.r), k = Math.abs(R.K[i]); cap[i] = Math.min(s.v, k > 1e-4 ? Math.sqrt(lat / k) : 1e9); }
    back[N - 1] = 0;
    for (let i = N - 2; i >= 0; i--) { const s = secs[R.sec[i]], dec = mix(1.6, 4.2, s.r); back[i] = Math.min(cap[i], Math.sqrt(back[i + 1] ** 2 + 2 * dec * (R.S[i + 1] - R.S[i]))); }
    const capAt = s => { const [i, f] = at(R, s); return i + 1 < N ? mix(back[i], back[i + 1], f) : back[i]; };
    const secAt = s => secs[R.sec[at(R, s)[0]]];
    const out = { t: [], s: [], v: [], r: [], ph: [], a: [], bank: [] };
    let s = 0, v = 0, r = secs[0].r, ph = ph0, a = 0, bank = 0, t = 0;
    for (let n = 0; n < 120 * 3600; n++) {
      out.t.push(t); out.s.push(s); out.v.push(v); out.r.push(r); out.ph.push(ph); out.a.push(a); out.bank.push(bank);
      if (s >= R.len - .002 || (n > 24 && v < .01 && R.len - s < .03)) break;
      const sc = secAt(s), acc = mix(1.5, 3.8, sc.r) * (sc.v > 5 ? 1.3 : 1), vc = capAt(s);
      const vn = v < vc ? Math.min(vc, v + acc * DT) : vc;
      a += ((vn - v) / DT - a) * DT / .25;
      s = Math.min(R.len, s + (v + vn) / 2 * DT); v = vn;
      r += clamp(sc.r - r, -DT / .45, DT / .45);
      const k = R.K[at(R, s)[0]];
      bank += (rad(Math.atan(v * v * k / 9.81)) * .9 - bank) * DT / .2;
      ph += v / Actors.strideOf(height, r, v) * DT;
      t += DT;
    }
    const n = out.t.length - 1; out.s[n] = R.len; out.v[n] = 0;
    return { ...out, T: out.t[n], ph1: out.ph[n] };
  }

  // ----- the directions as a timeline -----
  const cache = new Map();
  function compile(P) {
    const plan = P.plan; if (!plan || !Array.isArray(plan.beats)) return null;
    const height = clamp(+P.height || 1.75, .3, 6);
    const key = JSON.stringify([plan, P.at, P.turn?.[1], height]);
    if (cache.has(key)) return cache.get(key);
    let x = +P.at?.[0] || 0, z = +P.at?.[2] || 0, yaw = deg(+P.turn?.[1] || 0), t = +plan.start || 0, ph = 0, d = 0;
    const y = +P.at?.[1] || 0, segs = [], beats = plan.beats.filter(b => b && typeof b === 'object');
    const yawTo = (f, px, pz) => { if (f == null || f === '') return null; if (Array.isArray(f)) { const p = ptOf(f); return Math.hypot(p[0] - px, p[1] - pz) < 1e-3 ? null : Math.atan2(p[0] - px, p[1] - pz); }
      return isFinite(+f) ? deg(+f) : null; };
    // turning on the spot, a step or two
    const turnFor = dy => Math.abs(dy) < deg(3) ? 0 : .3 + Math.abs(dy) / Math.PI * .8;
    for (let i = 0; i < beats.length;) {
      const b = beats[i];
      if (isMove(b)) {
        const chain = []; while (i < beats.length && isMove(beats[i])) chain.push(beats[i++]);
        const pts = [[x, z]], secs = [];
        for (const c of chain) { const p = ptOf(c.to); if (Math.hypot(p[0] - pts.at(-1)[0], p[1] - pts.at(-1)[1]) < .02) continue; pts.push(p); secs.push({ ...speedOf(c), act: gestures()[c.act] ? c.act : null, look: Array.isArray(c.look) ? c.look : null, mood: c.mood || null }); }
        if (pts.length < 2) continue;
        // facing far from the way to go: turn first
        const h0 = Math.atan2(pts[1][0] - x, pts[1][1] - z), dy = wrap(h0 - yaw);
        if (Math.abs(dy) > deg(50)) { const dur = turnFor(dy); segs.push({ k: 'still', t0: t, t1: t + dur, at: [x, y, z], yaw0: yaw, dy, turn: dur, ph0: ph, d0: d }); ph += Math.max(1, Math.round(Math.abs(dy) / deg(60))) / 2; t += dur; yaw = h0; }
        const R = route(pts, secs), G = travel(R, secs, height, ph);
        segs.push({ k: 'move', t0: t, t1: t + G.T, R, G, secs, y, yaw0: yaw, ph0: ph, d0: d });
        t += G.T; ph = G.ph1; d += R.len; x = R.X.at(-1); z = R.Z.at(-1); yaw = R.H.at(-1);
        continue;
      }
      i++;
      const act = gestures()[b.do] ? b.do : null, body = BODY[b.do] ? b.do : null;
      const f = yawTo(b.face, x, z), dy = f == null ? 0 : wrap(f - yaw), tr = turnFor(dy);
      const dur = b.do === 'turn' ? tr + .15 : Math.max(lenOf(b) + (act ? tr * .5 : 0), tr);
      segs.push({ k: 'still', t0: t, t1: t + dur, at: [x, y, z], yaw0: yaw, dy, turn: tr, ph0: ph, d0: d, act, body, len: lenOf(b), look: Array.isArray(b.look) ? b.look : null, mood: b.mood || null });
      if (tr) ph += Math.max(1, Math.round(Math.abs(dy) / deg(60))) / 2;
      yaw += dy; t += dur;
    }
    const C = { segs, start: +plan.start || 0, end: t, at0: [+P.at?.[0] || 0, y, +P.at?.[2] || 0], yaw0: deg(+P.turn?.[1] || 0), height, end_at: [x, y, z], end_yaw: yaw };
    if (cache.size > 80) cache.delete(cache.keys().next().value);
    cache.set(key, C); return C;
  }

  // where a look target is from the head, as [left, up] in degrees from the way the body faces
  function lookAt(target, pos, yaw, height) {
    if (!Array.isArray(target)) return null;
    const dx = (+target[0] || 0) - pos[0], dz = (+target[2] ?? +target[1] ?? 0) - pos[2], dy = (target.length >= 3 ? +target[1] || 0 : height * .93) - (pos[1] + height * .93);
    return [clamp(rad(wrap(Math.atan2(dx, dz) - yaw)), -75, 75), clamp(rad(Math.atan2(dy, Math.hypot(dx, dz))), -35, 35)];
  }
  // a segment's state at T
  function segAt(C, g, t) {
    if (g.k === 'move') {
      const G = g.G, x = clamp((t - g.t0) / DT, 0, G.t.length - 1), i = Math.floor(x), f = x - i, j = Math.min(G.t.length - 1, i + 1);
      const s = mix(G.s[i], G.s[j], f), v = mix(G.v[i], G.v[j], f), r = mix(G.r[i], G.r[j], f), ph = mix(G.ph[i], G.ph[j], f);
      const [k, u] = at(g.R, s), k1 = Math.min(g.R.S.length - 1, k + 1);
      const pos = [mix(g.R.X[k], g.R.X[k1], u), g.y, mix(g.R.Z[k], g.R.Z[k1], u)];
      let yaw = g.R.H[k] + wrap(g.R.H[k1] - g.R.H[k]) * u;
      const e = smooth((t - g.t0) / .4); yaw = g.yaw0 + wrap(yaw - g.yaw0) * e;
      // the head looks into a bend before the body follows
      const ahead = g.R.H[at(g.R, s + Math.max(.3, v * .6))[0]];
      const sec = g.secs[g.R.sec[k]] || g.secs[0];
      let look = [clamp(rad(wrap(ahead - yaw)) * .8, -35, 35), 0];
      const lt = sec.look && lookAt(sec.look, pos, yaw, C.height); if (lt) look = lt;
      const still = 1 - smooth((v - .04) / .46);
      const actW = sec.act ? Math.min(smooth((t - g.t0) / .4), smooth((g.t1 - t) / .4)) : 0;
      return { at: pos, yaw, moving: v > .02, move: r > .5 ? 'run' : 'walk', ph, dist: g.d0 + s,
        gp: { r, v, Sw: Actors.strideOf(C.height, r, v), still, accel: mix(G.a[i], G.a[j], f), bank: mix(G.bank[i], G.bank[j], f) },
        act: sec.act ? { name: sec.act, u: t - g.t0, dur: g.t1 - g.t0 + 10, w: actW } : null, look, kind: 'gait', mood: sec.mood };
    }
    const u = Math.max(0, t - g.t0), tu = g.turn ? clamp(u / g.turn, 0, 1) : 1, yaw = g.yaw0 + g.dy * smooth(tu);
    const turning = g.turn && tu < 1, steps = Math.max(1, Math.round(Math.abs(g.dy) / deg(60))) / 2;
    const ph = g.ph0 + (g.turn ? steps * smooth(tu) : 0);
    const gp = { r: 0, v: turning ? .35 : 0, Sw: .32 * C.height / 1.75, still: turning ? .45 + .55 * (1 - Math.sin(Math.PI * tu)) : 1, accel: 0, bank: 0 };
    let act = null;
    if (g.act) { const G = gestures()[g.act], a0 = g.turn * .5, len = Math.max(g.len, .2), uu = u - a0;
      act = { name: g.act, u: uu, dur: len, w: uu < 0 ? 0 : Math.min(smooth(uu / .35), smooth((len - uu) / .4)) }; if (!G) act = null; }
    const look = g.look ? lookAt(g.look, g.at, yaw, C.height) : null;
    return { at: [...g.at], yaw, moving: false, move: g.body || 'idle', ph, dist: g.d0, gp, act, look, kind: g.body || 'gait', body: g.body, mood: g.mood };
  }
  // ----- where a person given directions is at T, and what they are doing -----
  let memoP = null, memoT = NaN, memoC = null, memoV = null;
  function planAt(P, t) {
    const C = compile(P); if (!C) return null;
    if (memoC === C && memoT === t) return memoV;
    let v;
    const segs = C.segs;
    if (!segs.length || t < C.start) v = { at: [...C.at0], yaw: C.yaw0, moving: false, move: 'idle', ph: 0, dist: 0, gp: { r: 0, v: 0, still: 1 }, act: null, look: null, kind: 'gait' };
    else {
      let k = segs.length - 1; for (let i = 0; i < segs.length; i++) if (segs[i].t1 > t) { k = i; break; }
      v = segAt(C, segs[k], Math.min(t, segs[k].k === 'move' ? segs[k].t1 : t));
      // from standing into sitting (or back): eased over half a second
      const prev = segs[k - 1];
      if (prev && t - segs[k].t0 < .5) { const pv = segAt(C, prev, prev.t1); if (pv.kind !== v.kind) v.fade = { from: { move: pv.move, ph: pv.ph, gp: pv.gp, act: pv.act, look: pv.look }, w: smooth((t - segs[k].t0) / .5) }; }
    }
    memoP = P; memoC = C; memoT = t; memoV = v; return v;
  }
  World.planAt = (P, t) => P?.plan ? planAt(P, t) : null;
  const span = P => { const C = compile(P); return C ? { start: C.start, end: C.end, takes: C.end - C.start } : null; };

  // ----- keyed places: the same speed-aware stride, at the speed the keys give -----
  const keyedCache = new Map();
  function keyedGait(P, t) {
    const ks = P.keys?.at; if (!Array.isArray(ks) || ks.length < 2 || P.road != null) return null;
    const height = clamp(+P.height || 1.75, .3, 6), run = P.move === 'run' ? 1 : 0, key = JSON.stringify([ks, P.path, P.at, height, run]);
    let K = keyedCache.get(key);
    if (!K) {
      const t0 = ks[0].t, t1 = ks.at(-1).t, n = Math.max(1, Math.ceil((t1 - t0) / DT)), ph = new Float64Array(n + 1), v = new Float64Array(n + 1);
      let last = World.keyed(P, 'at', t0, P.at), p = 0;
      for (let i = 1; i <= n; i++) { const q = World.keyed(P, 'at', t0 + i * DT, P.at), d = Math.hypot(q[0] - last[0], q[2] - last[2]); last = q;
        v[i] = d / DT; p += d / Actors.strideOf(height, run, Math.max(.3, v[i])); ph[i] = p; }
      v[0] = v[1] || 0;
      K = { t0, n, ph, v, height, run }; if (keyedCache.size > 80) keyedCache.delete(keyedCache.keys().next().value); keyedCache.set(key, K);
    }
    const x = clamp((t - K.t0) / DT, 0, K.n), i = Math.floor(x), j = Math.min(K.n, i + 1), f = x - i;
    // a slightly smoothed speed: the keys' eases can jump
    let vs = 0, c = 0; for (let k = -6; k <= 6; k++) { const q = clamp(i + k, 0, K.n); vs += K.v[q]; c++; } vs /= c;
    const vv = t < K.t0 || t > K.t0 + K.n * DT ? 0 : vs;
    return { ph: mix(K.ph[i], K.ph[j], f), gp: { r: K.run, v: vv, Sw: Actors.strideOf(K.height, K.run, Math.max(.3, vv)), still: 1 - smooth((vv - .04) / .46) } };
  }

  // ----- the people, toons and blocky characters, moved by their directions -----
  const TOON = { wave: 'wave', talk: 'talk', cheer: 'cheer', think: 'think', shrug: 'shrug', point: 'point', hips: 'proud', lookaround: 'look', scared: 'take', dance: 'dance' };
  const BLOCKY = { wave: 'wave', talk: 'talk', salute: 'salute', call: 'talk' };
  const wasPerson = World.custom.person;
  World.custom.person = (P, t = 0) => {
    if (P.plan) { const m = planAt(P, t); if (m) return wasPerson({ ...P, move: m.move, ph: m.ph, gp: m.gp, act: m.act || P.act || null, look: P._look || m.look, fade: m.fade || null, keys: { ...P.keys, at: undefined } }, t); }
    if ((P.move === 'walk' || P.move === 'run') && P.keys?.at?.length >= 2 && !P.road) { const k = keyedGait(P, t); if (k) return wasPerson({ ...P, ph: k.ph, gp: k.gp }, t); }
    return wasPerson(P, t);
  };
  if (World.custom.toon) {
    const was = World.custom.toon;
    World.custom.toon = (P, t = 0) => {
      if (!P.plan) return was(P, t);
      const C = compile(P); if (!C) return was(P, t);
      // the toon's own acts, one for each part of the directions
      const acts = [];
      for (const g of C.segs) acts.push({ t: g.t0, do: g.k === 'move' ? (g.secs[0].r ? 'run' : 'walk') : TOON[g.act] || (g.body === 'dance' ? 'dance' : 'idle') });
      if (C.segs.length) acts.push({ t: C.end, do: 'idle' });
      const m = planAt(P, t);
      return was({ ...P, acts, _plan: { moving: m.moving, dist: m.dist } }, t);
    };
  }
  if (World.custom.blocky) {
    const was = World.custom.blocky;
    World.custom.blocky = (P, t = 0) => {
      if (!P.plan) return was(P, t);
      const m = planAt(P, t); if (!m) return was(P, t);
      return was({ ...P, move: m.moving ? m.move : BLOCKY[m.act?.name] || 'idle', _plan: { moving: m.moving, dist: m.dist, ph: m.ph } }, t);
    };
  }
  World.PLANNED = ['person', 'toon', 'blocky'];
  // where a camera aims on a person or a block figure: its face (eyes height), unless told the body or the feet
  const aimWas = World.aimHeight;
  World.aimHeight = (Q, a) => {
    if (Q?.type !== 'person' && Q?.type !== 'blocky') return aimWas ? aimWas(Q, a) : null;
    if (a !== 'face' && a !== 'body' && a !== 'feet') return null;
    const h = clamp(+Q.height || (Q.type === 'blocky' ? 1.8 : 1.75), .3, 4);
    return h * (a === 'feet' ? .06 : a === 'body' ? .56 : Q.type === 'blocky' ? .86 : .925);
  };

  // ----- the scene editor: a list of directions, points clicked on the ground, the route drawn -----
  const st = { placing: null, speed: { walk: 'walk', run: 'run' }, drag: -1, down: null };
  const ed = () => SceneEd.api, sel = () => SceneEd.selected, can = P => !!P && World.PLANNED.includes(P.type);
  const beatsOf = P => (P.plan ||= { start: 0, beats: [] }).beats;
  const fmt = v => (Math.round(v * 10) / 10).toFixed(1);
  const label = b => isMove(b) ? `${SPEEDS[b.do] && b.do !== 'walk' && b.do !== 'run' ? SPEEDS[b.do][2] : b.do === 'run' ? 'Run' : 'Walk'} to ${fmt(ptOf(b.to)[0])}, ${fmt(ptOf(b.to)[1])}`
    : b.do === 'stand' ? 'Stand' : b.do === 'turn' ? 'Turn' : BODY[b.do] || gestures()[b.do]?.label || b.do;
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  // a beat's expression (people.js), for the photographed people
  const moodSel = (P, x, i) => P.type === 'person' && typeof People !== 'undefined' && People.moodList().length && Actors.isPhoto(P.body)
    ? `<label class="f"><span>Expression</span><select data-mo-beat="${i}" data-mo-f="mood">${opts([['', 'As they are'], ...People.moodList()], x.mood || '')}</select></label>` : '';
  const opts = (list, v) => list.map(([a, b]) => `<option value="${a}"${String(v) === String(a) ? ' selected' : ''}>${b}</option>`).join('');
  const ACTS_LIST = () => [['stand', 'Stand'], ...Object.entries(gestures()).map(([k, g]) => [k, g.label]), ...Object.entries(BODY)];
  const WHILE = () => [['', 'Nothing else'], ...['talk', 'call', 'phone', 'wave', 'point', 'cheer', 'think', 'crossarms', 'scared'].filter(k => gestures()[k]).map(k => [k, gestures()[k].label])];
  // the props stand on the world's ground, below the camera's eye
  const base = B => (B || ed().B)?.props?.position.y || 0;
  // the ground under the pointer, at the person's own height
  function ground(e, P) {
    const { cam, canvas, orbit } = ed(); if (!cam) return null;
    orbit?.update?.(); cam.updateMatrixWorld();
    const r = canvas.getBoundingClientRect(), ray = new T.Raycaster();
    ray.setFromCamera(new T.Vector2((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1), cam);
    const p = ray.ray.intersectPlane(new T.Plane(new T.Vector3(0, 1, 0), -(base() + (+P.at?.[1] || 0) * M)), new T.Vector3());
    return p ? [r2(p.x / M), r2(p.z / M)] : null;
  }
  // the points of the route on screen, for dragging: each beat with a place (its "to")
  function nearPoint(e, P) {
    const { cam, canvas, orbit } = ed(); if (!cam || !P.plan) return -1;
    orbit?.update?.(); cam.updateMatrixWorld();
    const r = canvas.getBoundingClientRect(), y = base() + (+P.at?.[1] || 0) * M; let best = -1, bd = 14;
    P.plan.beats.forEach((b, i) => { if (!isMove(b)) return; const p = ptOf(b.to), v = new T.Vector3(p[0] * M, y, p[1] * M).project(cam); if (v.z > 1) return;
      const d = Math.hypot((v.x + 1) / 2 * r.width - (e.clientX - r.left), (1 - v.y) / 2 * r.height - (e.clientY - r.top)); if (d < bd) { bd = d; best = i; } });
    return best;
  }
  let temp = [];
  function overlay(helpers, B) {
    for (const x of temp) { x.geometry.dispose(); x.material.dispose(); } temp = [];
    const P = sel(); if (!can(P) || !P.plan?.beats?.length) return;
    const C = compile(P); if (!C) return;
    const y = base(B) + (+P.at?.[1] || 0) * M + .03 * M, line = [], dots = [], stops = [];
    let last = C.at0;
    for (const g of C.segs) {
      if (g.k === 'move') { for (let i = 0; i < g.R.X.length; i += 3) line.push(g.R.X[i] * M, y, g.R.Z[i] * M); line.push(g.R.X.at(-1) * M, y, g.R.Z.at(-1) * M); last = [g.R.X.at(-1), 0, g.R.Z.at(-1)]; }
      else stops.push(g.at[0] * M, y, g.at[2] * M);
    }
    for (const b of P.plan.beats) if (isMove(b)) { const p = ptOf(b.to); dots.push(p[0] * M, y, p[1] * M); }
    const mk = (pts, size, color) => new T.Points(new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(pts, 3)),
      new T.PointsMaterial({ color, size, sizeAttenuation: false, depthTest: false, transparent: true }));
    const parts = [];
    if (line.length >= 6) { const l = new T.Line(new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(line, 3)), new T.LineBasicMaterial({ color: 0xffa23a, depthTest: false, transparent: true, opacity: .9 })); parts.push(l); }
    parts.push(mk([C.at0[0] * M, y, C.at0[2] * M], 9, 0x7fd18b), mk(dots, 10, 0xffa23a));
    if (stops.length) parts.push(mk(stops, 13, 0x9fd0ff));
    for (const x of parts) { x.renderOrder = 999; helpers.push(x); } temp = parts;
  }
  function record() { SceneEd.record(); }
  function addBeat(P, b) { beatsOf(P).push(b); record(); }
  SceneEd.extras.push({
    overlay,
    pointer(type, e) {
      const P = sel(); if (!can(P) || ed().view !== 'free') return false;
      const gz = ed().gizmo; if (gz.axis != null || gz.dragging) return false;
      if (type === 'down' && e.button === 0) {
        const i = P.plan ? nearPoint(e, P) : -1;
        if (i >= 0) { st.drag = i; ed().orbit.enabled = false; return true; }
        st.down = st.placing ? [e.clientX, e.clientY] : null; return false;
      }
      if (type === 'move' && st.drag >= 0) { const p = ground(e, P), b = P.plan?.beats[st.drag]; if (p && b) { b.to = p; SceneEd.redraw(); } return true; }
      if (type === 'up' && st.drag >= 0) { st.drag = -1; ed().orbit.enabled = true; record(); return true; }
      if (type === 'up' && st.placing && st.down) {
        const was = st.down; st.down = null; if (Math.hypot(e.clientX - was[0], e.clientY - was[1]) >= 4) return false;
        const p = ground(e, P); if (!p) return false;
        addBeat(P, { do: st.placing, to: p, speed: st.speed[st.placing] }); status(`${st.placing === 'run' ? 'Run' : 'Walk'} to ${p[0]}, ${p[1]}: click again for the next point, Esc when done`); return 'pass';
      }
      return false;
    },
    key(e) { if (e.key === 'Escape' && st.placing) { st.placing = null; SceneEd.refreshUI(); return true; } return false; },
    inspector(P) {
      if (!can(P)) return '';
      const beats = P.plan?.beats || [], s = span(P), b = (act, text, title = '', on = false) => `<button class="tb small${on ? ' on' : ''}" data-mo="${act}" title="${esc(title)}">${text}</button>`;
      let h = `<div class="hd">Directions</div>`;
      if (!beats.length) h += `<p class="note">Tell them where to go and what to do, in order. Pick Walk to or Run to, then click the ground: each click is the next place. Their steps, speed-ups, turns and stops are worked out.</p>`;
      h += `<div class="mo-beats">` + beats.map((x, i) => {
        const mv = isMove(x), kind = mv ? (speedOf(x).r ? 'run' : 'walk') : '';
        const speeds = (kind === 'run' ? RUNS : WALKS).map(k => [k, SPEEDS[k][2]]);
        const sp = SPEEDS[x.speed] ? x.speed : SPEEDS[x.do] && x.do !== kind ? x.do : kind;
        return `<div class="mo-beat"><div class="mo-top"><b>${i + 1}</b><span>${esc(label(x))}</span>
          <button class="tb small" data-mo="up:${i}" title="Earlier"${i ? '' : ' disabled'}>↑</button><button class="tb small" data-mo="down:${i}" title="Later"${i < beats.length - 1 ? '' : ' disabled'}>↓</button><button class="tb small" data-mo="del:${i}" title="Remove">×</button></div>
          ${mv ? `<label class="f"><span>Speed</span><select data-mo-beat="${i}" data-mo-f="speed">${opts(speeds, sp)}</select></label>
            <label class="f"><span>While</span><select data-mo-beat="${i}" data-mo-f="act">${opts(WHILE(), x.act || '')}</select></label>${moodSel(P, x, i)}`
          : `<label class="f"><span>Does</span><select data-mo-beat="${i}" data-mo-f="do">${opts([...ACTS_LIST(), ['turn', 'Turn']], x.do)}</select></label>
            ${x.do === 'turn' ? '' : `<label class="f"><span>For s</span><input type="number" step=".1" min=".1" data-mo-beat="${i}" data-mo-f="for" value="${fmt(lenOf(x))}"></label>`}
            <label class="f"><span>Faces °</span><input type="number" step="5" data-mo-beat="${i}" data-mo-f="face" value="${Array.isArray(x.face) || x.face == null ? '' : +x.face}" placeholder="${Array.isArray(x.face) ? 'a point' : 'as they were'}"></label>${moodSel(P, x, i)}`}</div>`;
      }).join('') + `</div>`;
      h += `<div class="acts">${b('place:walk', st.placing === 'walk' ? 'Click the ground…' : '+ Walk to', 'Then click the ground where they walk to; keep clicking for more', st.placing === 'walk')}${b('place:run', st.placing === 'run' ? 'Click the ground…' : '+ Run to', 'Then click the ground where they run to', st.placing === 'run')}${b('add:stand', '+ Stand')}</div>
        <label class="f"><span>Then</span><select data-mo-add><option value="">Add a gesture…</option>${opts(ACTS_LIST().filter(x => x[0] !== 'stand'), '')}</select></label>`;
      if (st.placing) h += `<p class="note">Click the ground where they ${st.placing} to, again for each next point. Drag an orange point to move it. Esc when done.</p>`;
      if (beats.length) {
        h += `<label class="f"><span>Starts at s</span><input type="number" step=".1" min="0" data-mo-start value="${fmt(+P.plan.start || 0)}"></label>
          <p class="note">Takes ${fmt(s.takes)} s, from ${fmt(s.start)} s to ${fmt(s.end)} s. Drag an orange point in the view to move it.</p>
          <div class="acts">${b('face', 'Face the camera at the end', 'Turn to the film camera once there')}${b('look', 'Look at the camera', 'Their head turns to the film camera on the last beat')}${b('clear', 'Clear')}</div>`;
      }
      return h;
    },
    input(el, P) {
      if (!can(P)) return false;
      if (el.matches('[data-mo-add]')) { if (el.value) beatsOf(P).push({ do: el.value, for: lenOf({ do: el.value }) }); return true; }
      if (el.matches('[data-mo-start]')) { beatsOf(P); P.plan.start = Math.max(0, +el.value || 0); return true; }
      if (el.dataset.moBeat == null) return false;
      const x = beatsOf(P)[+el.dataset.moBeat], f = el.dataset.moF; if (!x) return true;
      if (f === 'speed') { x.speed = el.value; if (SPEEDS[x.do] && x.do !== 'walk' && x.do !== 'run') x.do = SPEEDS[el.value][0]; st.speed[SPEEDS[el.value][0]] = el.value; }
      else if (f === 'act') { if (el.value) x.act = el.value; else delete x.act; }
      else if (f === 'do') { x.do = el.value; if (el.value !== 'turn') x.for = lenOf({ do: el.value }); }
      else if (f === 'for') x.for = Math.max(.1, +el.value || .1);
      else if (f === 'mood') { if (el.value) x.mood = el.value; else delete x.mood; }
      else if (f === 'face') { if (el.value === '') delete x.face; else x.face = +el.value; }
      return true;
    },
    click(btn) {
      const a = btn.dataset.mo, P = sel(); if (!a || !can(P)) return false;
      const beats = beatsOf(P), [cmd, arg] = a.split(':'), i = +arg;
      if (cmd === 'place') { st.placing = st.placing === arg ? null : arg; if (st.placing) ed().gizmo.detach(); }
      else if (cmd === 'add') addBeat(P, { do: arg, for: 2 });
      else if (cmd === 'del') { beats.splice(i, 1); if (!beats.length) delete P.plan; record(); }
      else if (cmd === 'up' && i > 0) { [beats[i - 1], beats[i]] = [beats[i], beats[i - 1]]; record(); }
      else if (cmd === 'down' && i < beats.length - 1) { [beats[i + 1], beats[i]] = [beats[i], beats[i + 1]]; record(); }
      else if (cmd === 'clear') { delete P.plan; st.placing = null; record(); }
      else if (cmd === 'face' || cmd === 'look') {
        const c = filmCamera(); if (!c) { status('There is no film camera to face'); return true; }
        if (cmd === 'face') addBeat(P, { do: 'turn', face: [r2(c[0]), r2(c[2])] });
        else { const last = beats.at(-1); if (last && !isMove(last)) last.look = c.map(r2); else beats.push({ do: 'stand', for: 2, look: c.map(r2) }); record(); }
      }
      SceneEd.refreshUI(); return true;
    },
  });
  // where the film camera is now, in metres
  function filmCamera() {
    const L = SceneEd.layer; if (!L) return null;
    try { const o = state(L, typeof time !== 'undefined' ? time : 0), cam = World.camera(typeof time !== 'undefined' ? time : 0, o); return [cam.position.x / M, cam.position.y / M + (+o.eye || 1.7), cam.position.z / M]; } catch { return null; }
  }
  // the gizmo moving a person with directions moves the whole route with them
  World.planShift = (P, now) => {
    const m = planAt(P, SceneEd.time); if (!m) return false;
    const dx = now[0] - m.at[0], dz = now[2] - m.at[2]; if (Math.hypot(dx, dz) < 1e-4) return true;
    P.at = [r2((+P.at?.[0] || 0) + dx), +P.at?.[1] || 0, r2((+P.at?.[2] || 0) + dz)];
    const move = v => { if (!Array.isArray(v)) return v; return v.length >= 3 ? [r2(+v[0] + dx), v[1], r2(+v[2] + dz)] : [r2(+v[0] + dx), r2(+v[1] + dz)]; };
    for (const b of P.plan.beats) { if (b.to) b.to = move(b.to); if (Array.isArray(b.face)) b.face = move(b.face); }
    return true;
  };

  // ----- for agents -----
  // the person NAME (an id or a name) in the world L, or the selected one
  function findPerson(L, who) {
    let hit = null; const walk = list => { for (const P of Array.isArray(list) ? list : []) { if (hit) return; if (P && World.PLANNED.includes(P.type) && (!who || P.id === who || P.name === who)) hit = P; walk(P?.children); } };
    walk(L?.p?.objects); return hit;
  }
  function tidy(b, cam) {
    if (!b || typeof b !== 'object') return null;
    const out = { ...b }, fix = v => v === 'camera' ? (cam ? cam.map(r2) : null) : v;
    if (out.face != null) out.face = fix(out.face); if (out.look != null) out.look = fix(out.look);
    if (Array.isArray(out.face) && out.face.length >= 3) out.face = [out.face[0], out.face[2]];
    if (out.do === 'stand' && !out.for) out.for = 2;
    return out;
  }
  if (typeof LIVE !== 'undefined') Object.assign(LIVE.ops, {
    direct_person: a => {
      a = a || {};
      const L = a.layer ? S.layers.find(x => x.id === a.layer || x.name === a.layer) : (SceneEd.open_ && SceneEd.layer) || S.layers.find(x => x.type === 'world');
      if (!L || L.type !== 'world') return { ok: false, error: 'no 3D world: add one first (add_world)' };
      let P = findPerson(L, a.person);
      if (!P && (a.add || !a.person)) {
        P = { type: a.add?.type || 'person', move: 'idle', height: 1.75, body: 'man', ...(a.add || {}), name: a.person || a.add?.name || 'Person' };
        if (P.type !== 'person') { delete P.body; }
        (L.p.objects ||= []).push(P); World.ensureIds(L.p.objects);
      }
      if (!P) return { ok: false, error: `no person called "${a.person}" in "${L.name}"` };
      if (a.at) P.at = a.at; if (a.face != null) P.turn = [0, +a.face || 0, 0];
      // the face and eyes (people.js): their own expression, changes over time, and what they look at
      const moods = typeof People !== 'undefined' ? People.MOODS : {};
      const badMood = [a.mood, ...(Array.isArray(a.moods) ? a.moods.map(x => x?.mood) : []), ...(Array.isArray(a.beats) ? a.beats.map(x => x?.mood) : [])].find(m => m != null && m !== '' && !moods[m]);
      if (badMood) return { ok: false, error: `unknown mood "${badMood}": use ${Object.keys(moods).join(', ')}` };
      if (a.mood != null) { if (a.mood) P.mood = a.mood; else delete P.mood; }
      if (Array.isArray(a.moods)) P.moods = a.moods.filter(x => x && moods[x.mood]).map(x => ({ t: r2(+x.t || 0), mood: x.mood }));
      if (a.eyes != null) { if (a.eyes && a.eyes !== 'ahead') P.eyes = a.eyes; else delete P.eyes; }
      if (a.hands != null) { if (a.hands === 'still') P.hands = 'still'; else delete P.hands; }
      const cam = (() => { try { const o = state(L, +a.start || 0), c = World.camera(+a.start || 0, o); return [c.position.x / M, c.position.y / M + (+o.eye || 1.7), c.position.z / M]; } catch { return null; } })();
      const beats = (Array.isArray(a.beats) ? a.beats : []).map(b => tidy(b, cam)).filter(Boolean);
      const bad = beats.find(b => !(SPEEDS[b.do] || BODY[b.do] || gestures()[b.do] || b.do === 'stand' || b.do === 'turn'));
      if (bad) return { ok: false, error: `unknown beat "${bad.do}": use walk, run, stroll, sneak, brisk, jog, sprint, stand, turn, sit, dance or a gesture (${Object.keys(gestures()).join(', ')})` };
      const noTo = beats.find(b => SPEEDS[b.do] && !Array.isArray(b.to)); if (noTo) return { ok: false, error: `a ${noTo.do} needs "to": [x, z] in metres` };
      P.plan = { start: +a.start || 0, beats: a.append && P.plan ? [...P.plan.beats, ...beats] : beats };
      delete P.keys?.at;
      refresh(); SceneEd.refreshUI?.();
      const s = span(P);
      return { ok: true, id: P.id, layer: L.id, message: `directed "${P.name || P.type}": ${P.plan.beats.length} beat${P.plan.beats.length === 1 ? '' : 's'}, ${fmt(s.start)} s to ${fmt(s.end)} s`, start: r2(s.start), end: r2(s.end) };
    },
  });
  return { SPEEDS, BODY, compile, planAt, span, speedOf, route, keyedGait };
})();
