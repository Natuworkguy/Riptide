// ---------- simulation in a world: props that fall, tumble, are knocked over and pushed; cloth; joints; robot arms ----------
// A world simulates as soon as anything in it is set to: a prop whose Physics is "Falls", a cloth, a joint or a robot
// arm. Then the rest of its props take part too, as a real set would:
//   - a plain shape that stays put (a box, a cylinder, a group of them) is something to land on and bump into
//   - one that moves by its keys, a spin or a bob pushes what is in its way, as hard as it has to ("Driven")
//   - one set to "Falls" falls from where it stands (or follows its keys until "Falls at", then falls with the
//     speed it had), lands, tumbles, rolls, slides, stacks and bounces, by its mass, friction and bounce
//   - any other prop (a model, a product, a car) takes part only when its Physics says so, shaped by its own mesh
// The ground is the world's own: flat land, or on the ocean water that what is light enough floats in.
//
// It is worked out from the start of the film, 60 steps a second, and every frame of it is kept, so scrubbing and
// exports always show the same thing, in step with the film, however the frame is reached. The props themselves
// are not changed: where the simulation puts them at a time is what is drawn at that time.
const SimWorld = (() => {
  const T = window.RiptideThree, M = World.M, D = Dynamics, DT = 1 / 60;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), num = (v, d) => (v === '' || v == null || !isFinite(+v) ? d : +v);
  const rad = v => (+v || 0) * Math.PI / 180;
  const BASIC = ['box', 'cylinder', 'sphere', 'cone', 'torus', 'capsule', 'truss', 'label', 'group'];
  const OWN = ['cloth', 'joint', 'robot'];
  const NEVER = ['light', 'camera', 'liquid', 'fx', 'rain', 'blockclouds', 'crowd', 'orbit', 'sketch', 'softbox'];
  const BODIES = ['person', 'toon', 'blocky'];
  const JOINTS = [['hinge', 'Hinge: turns about its red arrow'], ['ball', 'Ball: turns any way'], ['slider', 'Slider: slides along its red arrow'],
    ['fixed', 'Fixed: holds the two as one'], ['spring', 'Spring'], ['rope', 'Rope']];
  const HANGS = [['top', 'By its top edge'], ['top-corners', 'By its top corners'], ['left', 'By its left edge (a flag)'], ['corners', 'By all four corners'], ['none', 'Not held: it falls and drapes']];
  // how a finish feels: friction and bounce (0 to 1)
  const FEEL = { rubber: [.95, .6], 'soft-touch': [.8, .3], leatherette: [.7, .2], velvet: [.8, .05], wood: [.55, .35], concrete: [.75, .15], plaster: [.6, .1],
    paper: [.5, .1], glass: [.35, .3], lens: [.35, .3], frosted: [.4, .3], chrome: [.3, .25], steel: [.4, .2], 'worn-metal': [.5, .15], aluminium: [.4, .2],
    copper: [.4, .2], gold: [.4, .15], rust: [.6, .1], marble: [.4, .25], ceramic: [.45, .3], plastic: [.4, .35], paint: [.45, .3], carbon: [.4, .3], liquid: [.1, 0] };
  const scale3 = v => Array.isArray(v) ? [0, 1, 2].map(i => +v[i] || 1) : [+v || 1, +v || 1, +v || 1];

  // ----- where a prop is at T, as the world draws it (its place, bob, turn, spin, and a plan's or a road's way) -----
  const eu = new T.Euler(), tq = new T.Quaternion();
  function propPose(P, t) {
    const at = World.placeOf(P, t), turn = World.keyed(P, 'turn', t, P.turn || [0, 0, 0]), spin = P.spin || [0, 0, 0];
    const x = [+at[0] || 0, (+at[1] || 0) + (+P.bob || 0) * Math.sin(t * 2.1 + (+at[0] || 0)), +at[2] || 0];
    eu.set(rad((+turn[0] || 0) + (+spin[0] || 0) * t), rad((+turn[1] || 0) + (+spin[1] || 0) * t), rad((+turn[2] || 0) + (+spin[2] || 0) * t), 'YXZ');
    if (P.plan && World.planAt?.(P, t)) eu.y = World.planAt(P, t).yaw;
    else if (P.face === 'travel') { const h = World.heading(P, t); if (h != null) eu.y = h + rad(+turn[1] || 0); }
    tq.setFromEuler(eu); return { x, q: [tq.x, tq.y, tq.z, tq.w] };
  }
  const moves = P => !!(['at', 'turn', 'road'].some(k => P.keys?.[k]?.length > 1) || (Array.isArray(P.spin) && P.spin.some(v => +v)) || +P.bob || P.plan);
  // what part a prop plays: falls, driven, fixed, its own kind (cloth, joint, robot), or none
  function roleOf(P) {
    if (!P || typeof P !== 'object' || P.hidden) return null;
    const t = P.type || 'group';
    if (OWN.includes(t)) return t;
    if (NEVER.includes(t) || P.phys === 'none') return null;
    if (['falls', 'fixed', 'driven', 'breaks'].includes(P.phys)) return P.phys;
    if (!BASIC.includes(t)) return null;
    return moves(P) ? 'driven' : 'fixed';
  }
  // a prop's size in metres (its size times its scale), and as a magnet: a disc for a cylinder, a block otherwise
  const sizeOf = P => { const s = (P.size || [1, 1, 1]).map(v => Math.abs(+v || 1)), k = scale3(World.keyed(P, 'scale', 0, P.scale ?? 1)); return [s[0] * k[0], s[1] * k[1], s[2] * k[2]]; };
  const magnetShape = P => { const [w, h, d] = sizeOf(P); return P.type === 'cylinder' ? { kind: 'disc', d: w, t: h } : { kind: 'block', w, d, t: h }; };
  const halfOf = P => sizeOf(P).map(v => v / 2);
  // every magnet and steel prop, those inside groups and models' parts too (a magnet in a case's lid): the top prop it
  // moves with, and where it sits in that prop's own frame (metres), with its size there
  function magneticIn(list) {
    const out = [];
    const walk = (P, m, top) => { for (const C of Array.isArray(P.children) ? P.children : []) { if (!C || C.hidden) continue; const mc = m.clone().multiply(localMatrix(C));
      if (C.magnet || C.steel) { const f = frameOf(mc), s = (C.size || [1, 1, 1]).map((v, i) => Math.abs(+v || 1) * Math.abs(f.s[i])); out.push({ P: C, top, p: f.p, q: f.q, size: s }); }
      walk(C, mc, top); } };
    for (const P of list) { if (!P || P.hidden) continue; const k = scale3(World.keyed(P, 'scale', 0, P.scale ?? 1));
      if (P.magnet || P.steel) out.push({ P, top: P, p: [0, 0, 0], q: [0, 0, 0, 1], size: sizeOf(P) });
      walk(P, new T.Matrix4().makeScale(...k), P); }
    return out;
  }
  const shapeFrom = (P, s) => P.type === 'cylinder' ? { kind: 'disc', d: s[0], t: s[1] } : { kind: 'block', w: s[0], d: s[2], t: s[1] };
  const worldOfItem = (e, t) => { const pose = propPose(e.top, t); return { x: D.add(pose.x, D.qrot(pose.q, e.p)), q: D.qmul(pose.q, e.q) }; };
  // what pulls on magnet P at time T from the world's other magnets and steel, as it stands (newtons), with the range
  // the grades' spread of strength allows
  function pullOn(P, t, list) {
    if (typeof Magnets === 'undefined' || !P?.magnet) return null;
    const items = magneticIn(list), mine = items.find(e => e.P === P); if (!mine) return null;
    const place = e => { const w = worldOfItem(e, t), shape = shapeFrom(e.P, e.size), J = Magnets.brOf(e.P.magnet); return { faces: Magnets.placeFaces(Magnets.faces(shape, 3), w.x, w.q), x: w.x, q: w.q, J, shape }; };
    const me = place(mine), r = Magnets.GRADES[P.magnet] || Magnets.GRADES.N42;
    let F = [0, 0, 0], lo = 0, hi = 0; const from = [];
    // the pull from everything but what it moves with (magnets in the same lid hold together, they do not pull it)
    for (const e of items) { if (e === mine || e.top === mine.top) continue; const Q = e.P;
      if (Q.magnet) { const o = place(e), f = Magnets.pair(o, me).F, m = D.len(f), r2 = Magnets.GRADES[Q.magnet] || Magnets.GRADES.N42; F = D.add(F, f);
        lo += m * r[0] * r2[0] / (me.J * o.J); hi += m * r[1] * r2[1] / (me.J * o.J); from.push([Q.name || Q.type, m]); }
      if (Q.steel) { const w = worldOfItem(e, t), half = e.size.map(v => v / 2), d = D.qrot(D.qconj(w.q), D.sub(me.x, w.x)); let best = null;
        for (let k = 0; k < 3; k++) { const out = Math.abs(d[k]) - half[k]; if (!best || out > best.out) best = { k, out, s: Math.sign(d[k]) || 1 }; }
        if (best.out > 10 * Math.max(me.shape.t, me.shape.w || me.shape.d) || [0, 1, 2].some(k => k !== best.k && Math.abs(d[k]) > half[k])) continue;
        const nl = [0, 0, 0]; nl[best.k] = best.s; const n = D.qrot(w.q, nl), pt = D.add(w.x, D.qrot(w.q, D.mul(nl, half[best.k])));
        const f = Magnets.steel(me, pt, n).F, m = D.len(f); F = D.add(F, f); lo += m * (r[0] / me.J) ** 2; hi += m * (r[1] / me.J) ** 2; from.push([Q.name || Q.type, m]); }
    }
    return { F, N: D.len(F), lo, hi, from };
  }
  const simulates = o => (Array.isArray(o?.objects) ? o.objects : []).some(P => { const r = roleOf(P); return r === 'falls' || r === 'breaks' || OWN.includes(r); });

  // ----- a prop's solid shape, as the solver's shapes, in its own frame (metres) -----
  const V = (m, p) => { const v = new T.Vector3(p[0], p[1], p[2]).applyMatrix4(m); return [v.x, v.y, v.z]; };
  function frameOf(m) { const p = new T.Vector3(), q = new T.Quaternion(), s = new T.Vector3(); m.decompose(p, q, s);
    return { p: [p.x, p.y, p.z], q: [q.x, q.y, q.z, q.w], s: [s.x, s.y, s.z], even: Math.abs(s.x - s.y) < 1e-4 && Math.abs(s.y - s.z) < 1e-4 }; }
  const hull = (pts, r = 0) => { if (pts.length < 4) return null; try { const poly = D.poly(pts); return poly.faces.length >= 4 ? { kind: 'poly', poly, r } : null; } catch { return null; } };
  function sphereCloud(rx, ry, rz) { const p = []; for (let i = 0; i <= 8; i++) { const v = Math.PI * i / 8; for (let j = 0; j < 16; j++) { const u = Math.PI * 2 * j / 16;
    p.push([Math.sin(v) * Math.cos(u) * rx, Math.cos(v) * ry, Math.sin(v) * Math.sin(u) * rz]); if (i === 0 || i === 8) break; } } return p; }
  function localMatrix(P) {
    const at = P.at || [0, 0, 0], tu = P.turn || [0, 0, 0];
    eu.set(rad(tu[0]), rad(tu[1]), rad(tu[2]), 'YXZ');
    return new T.Matrix4().compose(new T.Vector3(+at[0] || 0, +at[1] || 0, +at[2] || 0), new T.Quaternion().setFromEuler(eu), new T.Vector3(...scale3(P.scale ?? 1)));
  }
  // a model's own mesh: its points, in the prop's frame, one cloud for the whole or one for each of its parts
  function meshClouds(P, m, apart) {
    const make = World.custom[P.type]; if (!make) return [];
    let g; try { g = make(P, 0); } catch { return []; }
    if (!g) return [];
    const clouds = [];
    if (g.isBufferGeometry) { const a = g.attributes.position, c = []; for (let i = 0; i < a.count; i += Math.max(1, Math.floor(a.count / 4000))) c.push(V(m, [a.getX(i), a.getY(i), a.getZ(i)])); clouds.push(c); return clouds; }
    g.updateMatrixWorld(true);
    const all = [], toM = new T.Matrix4().makeScale(1 / M, 1 / M, 1 / M);
    g.traverse(x => { if (!x.isMesh || x.userData.guide || !x.geometry?.attributes?.position) return;
      const a = x.geometry.attributes.position, mm = m.clone().multiply(toM).multiply(x.matrixWorld), c = [];
      for (let i = 0; i < a.count; i += Math.max(1, Math.floor(a.count / 1500))) c.push(V(mm, [a.getX(i), a.getY(i), a.getZ(i)]));
      if (c.length >= 4) { clouds.push(c); all.push(...c); } });
    return apart && clouds.length <= 16 ? clouds : all.length ? [all] : [];
  }
  function shapesOf(P, m, out, deep) {
    if (!P || P.hidden) return out;
    const t = P.type || 'group', s = (P.size || World.partDefaults?.[t]?.(P)?.size || [1, 1, 1]).map(v => Math.max(.001, +v || 1)), [w, h, d] = s, f = frameOf(m);
    for (const C of Array.isArray(P.children) ? P.children : []) if (C && !C.hidden && (BASIC.includes(C.type || 'group') || deep)) shapesOf(C, m.clone().multiply(localMatrix(C)), out, deep);
    const push = x => { if (x) out.push(x); };
    const how = P.shape || 'auto';
    if (how === 'box' || how === 'sphere') {
      // a model said to be a box or a ball: the box round its mesh, or the ball that fits in that box
      const pts = BASIC.includes(t) ? null : meshClouds(P, new T.Matrix4(), false)[0];
      if (pts || BASIC.includes(t)) { const lo = [0, 1, 2].map(i => pts ? Math.min(...pts.map(p => p[i])) : -s[i] / 2), hi = [0, 1, 2].map(i => pts ? Math.max(...pts.map(p => p[i])) : s[i] / 2);
        const c = lo.map((v, i) => (v + hi[i]) / 2), e = hi.map((v, i) => (v - lo[i]) / 2);
        if (how === 'sphere') { const r = Math.min(...e.map((v, i) => v * f.s[i])); push({ kind: 'sphere', r, p: V(m, c), q: [0, 0, 0, 1] }); }
        else { const pts2 = []; for (const a of [-1, 1]) for (const b of [-1, 1]) for (const k of [-1, 1]) pts2.push(V(m, [c[0] + a * e[0], c[1] + b * e[1], c[2] + k * e[2]])); push(hull(pts2)); }
        return out; }
    }
    if (t === 'group') return out;
    if (t === 'box') { const r0 = Math.min(+P.round || 0, w / 2, h / 2, d / 2), r = r0 * Math.min(...f.s), pts = [];
      for (const a of [-1, 1]) for (const b of [-1, 1]) for (const k of [-1, 1]) pts.push(V(m, [a * (w / 2 - r / f.s[0]), b * (h / 2 - r / f.s[1]), k * (d / 2 - r / f.s[2])]));
      push(hull(pts, r)); }
    else if (t === 'cylinder' || t === 'cone') { const top = t === 'cone' ? 0 : w / 2, bot = t === 'cone' ? w / 2 : (P.r2 != null ? +P.r2 : w / 2), n = 32, pts = [];
      for (let i = 0; i < n; i++) { const a = (i + .5) / n * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a); pts.push(V(m, [c * bot, -h / 2, sn * bot])); if (top > 1e-4) pts.push(V(m, [c * top, h / 2, sn * top])); }
      if (top <= 1e-4) pts.push(V(m, [0, h / 2, 0])); push(hull(pts)); }
    else if (t === 'sphere') { if (f.even && Math.abs(w - h) < 1e-4 && Math.abs(h - d) < 1e-4) push({ kind: 'sphere', r: w / 2 * f.s[0], p: f.p, q: f.q });
      else push(hull(sphereCloud(w / 2, h / 2, d / 2).map(p => V(m, p)))); }
    else if (t === 'capsule') { if (f.even) push({ kind: 'capsule', r: w / 2 * f.s[0], h: Math.max(0, (h - w) / 2) * f.s[0], p: f.p, q: f.q });
      else { const pts = sphereCloud(w / 2, w / 2, w / 2).flatMap(p => [[p[0], p[1] + Math.max(0, h - w) / 2, p[2]], [p[0], p[1] - Math.max(0, h - w) / 2, p[2]]]); push(hull(pts.map(p => V(m, p)))); } }
    else if (t === 'torus') { const R = w / 2, rt = Math.max(.001, d / 2), pts = [];
      for (let i = 0; i < 32; i++) { const a = i / 32 * Math.PI * 2; for (let j = -3; j <= 3; j++) { const b = j / 3 * Math.PI / 2, rr = R + rt * Math.cos(b); pts.push(V(m, [Math.cos(a) * rr, Math.sin(a) * rr, rt * Math.sin(b)])); } }
      push(hull(pts)); }
    else if (t === 'truss') { const pts = []; for (const a of [-1, 1]) for (const b of [-1, 1]) for (const k of [-1, 1]) pts.push(V(m, [a * w / 2, b * h / 2, k * d / 2])); push(hull(pts)); }
    else if (t === 'label') { const pts = []; for (const a of [-1, 1]) for (const b of [-1, 1]) for (const k of [-1, 1]) pts.push(V(m, [a * w / 2, b * h / 2, k * .005])); push(hull(pts)); }
    else if (BODIES.includes(t)) { const k = f.s[1], r = .2 * k; push({ kind: 'capsule', r, h: Math.max(0, .88 * k - r), p: V(m, [0, .88, 0]), q: f.q }); }
    else for (const c of meshClouds(P, m, how === 'parts')) push(hull(c));
    return out;
  }
  const densityOf = P => +P.density > 0 ? +P.density : P.magnet ? ({ Ferrite: 4900, 'Samarium cobalt': 8400 }[P.magnet] || 7500) : P.steel ? 7850 : D.DENSITY[P.finish] || (BASIC.includes(P.type || 'group') ? 800 : 600);
  const feelOf = P => { const f = FEEL[P.finish] || [.5, .2]; return { friction: num(P.friction, f[0] * 100) / 100, bounce: clamp(num(P.bounce, f[1] * 100), 0, 100) / 100 }; };
  // a prop's key: its id, or where it stands in the world's list
  let listNow = null;
  const kid = P => P?.id || '#' + (listNow || []).indexOf(P);
  const byName = list => { const m = new Map(); for (const P of list) { if (P?.name) m.set(P.name, P); } for (const P of list) if (P?.id) m.set(P.id, P); return m; };

  // ----- breaking: a prop cut into pieces round seed points, each piece the part of it nearer its seed than any other -----
  const rnd = seed => { let s = (seed >>> 0) || 1; return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296; };
  const hashOf = str => { let h = 2166136261; for (const ch of String(str)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return h >>> 0; };
  function fracture(pts, n, seed) {
    const whole = D.poly(pts), inside = p => whole.faces.every(f => D.dot(f.n, p) <= f.d - 1e-6), r = rnd(seed);
    const lo = [0, 1, 2].map(i => Math.min(...whole.verts.map(v => v[i]))), hi = [0, 1, 2].map(i => Math.max(...whole.verts.map(v => v[i]))), seeds = [];
    for (let tries = 0; seeds.length < n && tries < n * 80; tries++) { const p = lo.map((v, i) => v + (hi[i] - v) * r()); if (inside(p)) seeds.push(p); }
    const cells = [];
    for (let i = 0; i < seeds.length; i++) {
      let cell = whole.verts.map(v => v.slice());
      for (let j = 0; j < seeds.length && cell; j++) { if (i === j) continue;
        const nrm = D.norm(D.sub(seeds[j], seeds[i])), off = D.dot(nrm, D.mul(D.add(seeds[i], seeds[j]), .5)), dist = cell.map(p => D.dot(nrm, p) - off);
        if (dist.every(d => d <= 1e-9)) continue; if (dist.every(d => d > -1e-9)) { cell = null; break; }
        const inn = cell.filter((_, k) => dist[k] <= 1e-9), next = inn.slice();
        cell.forEach((a, k) => { if (dist[k] > 1e-9) return; cell.forEach((b, m) => { if (dist[m] <= 1e-9) return; const u = dist[k] / (dist[k] - dist[m]); next.push(D.add(a, D.mul(D.sub(b, a), u))); }); });
        try { cell = D.poly(next).verts; } catch { cell = null; } }
      if (!cell || cell.length < 4) continue;
      // each piece a hair smaller than its share, so the pieces do not start inside each other
      const c = cell.reduce((t, p) => D.add(t, p), [0, 0, 0]).map(v => v / cell.length); cells.push({ pts: cell.map(p => D.add(c, D.mul(D.sub(p, c), .97))), c });
    }
    return { cells, centre: whole.verts.reduce((t, p) => D.add(t, p), [0, 0, 0]).map(v => v / whole.verts.length) };
  }
  const breakAtOf = P => P.breakAt === '' || P.breakAt == null || P.breakAt === 'hit' || !isFinite(+P.breakAt) ? Infinity : Math.max(0, +P.breakAt);
  function addBreaking(sim, P, shapes, feel) {
    // its pieces stand in for it when it breaks, so it needs its own id to be found by
    if (!P.id) World.ensureIds([P]);
    const pts = shapes.flatMap(s => s.kind === 'poly' ? s.poly.verts : sphereCloud(s.r, s.r + (s.h || 0), s.r).map(p => D.add(p, s.p || [0, 0, 0])));
    if (pts.length < 4) return false;
    const { cells, centre } = fracture(pts, clamp(Math.round(num(P.breakPieces, 12)), 2, 40), hashOf(kid(P))); if (cells.length < 2) return false;
    const at0 = breakAtOf(P), force = clamp(num(P.breakForce, 1.5), 0, 30), r = rnd(hashOf(kid(P)) ^ 0x9e3779b9), pieces = [];
    for (const c of cells) {
      const sh = { kind: 'poly', poly: D.poly(c.pts), r: 0 }, pose = propPose(P, 0);
      const b = sim.W.addBody({ shapes: [sh], x: pose.x, q: pose.q, ...feel, density: densityOf(P), keyed: t => propPose(P, t), free: at0, user: { id: kid(P), piece: pieces.length } });
      const rad = Math.max(...c.pts.map(p => D.len(D.sub(p, c.c))));
      pieces.push({ b, s: sh, c: c.c, rad }); sim.track.push(b);
    }
    const k = { P, id: kid(P), pieces, at: at0, hit: at0 === Infinity, force, need: clamp(num(P.breakHit, 3), .2, 50), centre, set: new Set(pieces.map(p => p.b)), brokeAt: at0 === Infinity ? null : at0 };
    // set to break at a time: each piece flies out from the middle, with a little spin
    if (!k.hit) { const q = propPose(P, at0).q; for (const pc of pieces) burst(pc, D.qrot(q, D.norm(D.sub(pc.c, centre))), force, r); }
    sim.breaks.push(k); sim.bodies.set(kid(P), { b: pieces[0].b, P, role: 'breaks' });
    return true;
  }
  function burst(pc, dir, force, r) { pc.b.kick = D.add(D.mul(dir, force * (.7 + .6 * r())), [0, force * .3 * r(), 0]); pc.b.spinKick = [0, 1, 2].map(() => (r() - .5) * 6); }
  // set to break when hit: something moving hard enough that reaches a piece breaks it, the pieces thrown on from where it hit
  function checkBreaks(sim) {
    const t = sim.W.time;
    for (const k of sim.breaks) {
      if (!k.hit || k.brokeAt != null) continue;
      const pose = propPose(k.P, t), r = rnd(hashOf(k.id) ^ 0x51ed27), wc = pc => D.add(pose.x, D.qrot(pose.q, pc.c));
      for (const b of sim.track) {
        if (k.set.has(b) || D.len(b.v) < k.need) continue;
        if (!k.pieces.some(pc => D.len(D.sub(b.x, wc(pc))) <= pc.rad + (b.size || .3) + .02)) continue;
        k.brokeAt = t;
        for (const pc of k.pieces) { pc.b.free = t + DT * .5; const away = D.norm(D.sub(wc(pc), b.x)); burst(pc, away, k.force, r); pc.b.kick = D.add(pc.b.kick, D.mul(b.v, .3)); }
        break;
      }
    }
  }

  // ----- the whole simulation of a world, made once for what is in it -----
  // (indoors, under a studio sky, no wind blows)
  function windOf(o) { const s = o.sky === 'studio' ? 0 : clamp(num(o.wind, 4), 0, 60), d = [1, 0, .4], l = Math.hypot(...d); return d.map(v => v / l * s); }
  const groundOf = o => o.ground === 'none' ? null : o.ground === 'ocean' ? -30 : 0;
  function make(o) {
    listNow = o.objects;
    const list = (Array.isArray(o.objects) ? o.objects : []).filter(P => P && typeof P === 'object' && !P.hidden), names = byName(list);
    const W = D.world({ ground: groundOf(o), water: o.ground === 'ocean' ? 0 : null, gravity: [0, -Math.max(0, num(o.gravity, 9.81)), 0], wind: windOf(o), gust: .35 });
    const sim = { W, rec: [], track: [], bodies: new Map(), cloths: new Map(), joints: new Map(), arms: new Map(), drawn: [], breaks: [] };
    // a prop a joint holds moves (unless it is set to stay put or to be driven)
    const held = new Set(); for (const J of list) if (J.type === 'joint') for (const k of ['a', 'b']) { const Q = names.get(J[k]); if (Q) held.add(Q); }
    for (const P of list) {
      let role = roleOf(P); if (!role || OWN.includes(role)) continue;
      if (held.has(P) && !P.phys && role === 'fixed') role = 'falls';
      const shapes = shapesOf(P, new T.Matrix4().makeScale(...scale3(World.keyed(P, 'scale', 0, P.scale ?? 1))), [], role !== 'fixed' || !BASIC.includes(P.type || 'group')).filter(Boolean);
      if (!shapes.length) continue;
      if (role === 'breaks') { if (addBreaking(sim, P, shapes, feelOf(P))) continue; role = 'fixed'; }
      const pose = propPose(P, 0), feel = feelOf(P), opt = { shapes, x: pose.x, q: pose.q, ...feel, user: { id: kid(P) } };
      if (role === 'fixed') opt.fixed = true;
      else {
        opt.density = densityOf(P); if (+P.mass > 0) opt.mass = +P.mass;
        const from = role === 'falls' ? num(P.physAt, 0) : Infinity;
        if (role === 'driven' || from > 0) { opt.keyed = t => propPose(P, t); opt.free = from; }
        else { opt.v = (P.vel || [0, 0, 0]).map(v => +v || 0); opt.w = (P.spinVel || [0, 0, 0]).map(rad); }
      }
      const b = W.addBody(opt);
      sim.bodies.set(kid(P), { b, P, role });
      if (role === 'falls') sim.track.push(b);
    }
    for (const C of list) if (C.type === 'cloth') addCloth(sim, C, names);
    for (const R of list) if (R.type === 'robot') {
      const pose = propPose(R, 0), k = scale3(R.scale ?? 1)[1], home = D.add(pose.x, D.qrot(pose.q, [0, .3 * k, .5 * k]));
      const arm = D.arm(W, { x: pose.x, q: pose.q, size: k, user: kid(R),
        reach: t => (R.reach || R.keys?.reach?.length ? World.keyed(R, 'reach', t, R.reach || home) : home).map(v => +v || 0),
        grip: t => clamp(num(World.keyed(R, 'grip', t, R.grip ?? 0), 0), 0, 1) });
      sim.arms.set(kid(R), arm); for (const b of Object.values(arm.bodies)) if (!b.fixed) sim.track.push(b);
    }
    for (const J of list) if (J.type === 'joint') addJoint(sim, J, names);
    // magnets and steel: a prop's Magnet (its grade) makes it a magnet magnetized along its own up; Magnetic steel makes it
    // something magnets pull on
    if (typeof Magnets !== 'undefined' && magneticIn(list).length) {
      Magnets.attach(W, D); sim.magnets = new Map();
      for (const e of magneticIn(list)) { const P = e.P;
        const b = sim.bodies.get(kid(e.top))?.b || null, w = b ? { x: e.p, q: e.q } : worldOfItem(e, 0);
        if (P.magnet) sim.magnets.set(P.id || kid(P), W.addMagnet({ body: b, shape: shapeFrom(P, e.size), grade: P.magnet, p: w.x, q: w.q, user: P.id || kid(P) }));
        if (P.steel) W.addSteel({ body: b, half: e.size.map(v => v / 2), p: w.x, q: w.q, user: P.id || kid(P) }); }
    }
    sim.track = [...new Set(sim.track)];
    sim.index = new Map(sim.track.map((b, i) => [b, i]));
    keep(sim);
    return sim;
  }
  // A cut garment panel uses the same rest points for physics and preview. It is not a
  // rectangular flag scaled after solving: link lengths include the drape and cut.
  function clothPoint(P, i, j, nx, ny, w, h) {
    const u = i / (nx - 1), v = j / (ny - 1);
    if (P.clothPattern !== 'cape') return [(u - .5) * w, (.5 - v) * h, 0];
    const spread = .57 + .43 * Math.pow(v, .65), pleat = Math.sin(u * Math.PI * 8 + v * 1.3);
    const rag = (.025 + .055 * Math.abs(Math.sin(u * 29 + .6))) * Math.pow(v, 8);
    return [(u - .5) * w * spread, (.5 - v) * h + h * rag,
      -.035 * h * (1 - v) + .055 * w * pleat * (.4 + .6 * v)];
  }
  function addCloth(sim, C, names) {
    const sz = C.size || [1.6, 1.2], sc = scale3(C.scale ?? 1), w = clamp(Math.abs((+sz[0] || 1.6) * sc[0]), .05, 100),
      h = clamp(Math.abs((+sz[1] || 1.2) * sc[1]), .05, 100), det = clamp(num(C.detail, 24), 4, 60);
    const nx = clamp(Math.round(w * det) + 1, 4, 48), ny = clamp(Math.round(h * det) + 1, 4, 48), hang = C.hang || 'top';
    const local = (i, j) => clothPoint(C, i, j, nx, ny, w, h), put = (pose, p) => D.add(pose.x, D.qrot(pose.q, p)), p0 = propPose(C, 0);
    const edge = (i, j) => hang === 'top' ? j === 0 : hang === 'top-corners' ? j === 0 && (i === 0 || i === nx - 1) : hang === 'left' ? i === 0
      : hang === 'corners' ? (i === 0 || i === nx - 1) && (j === 0 || j === ny - 1) : false;
    // An attachment preserves the cloth's starting world placement relative to another root prop.
    // A driven prop, a moving person/model's root, or a falling rigid body can carry its pinned corners.
    const A = C.pinTo ? names?.get(C.pinTo) : null, anchor = A && A !== C && !OWN.includes(A.type) ? A : null;
    let pin = moves(C) ? (i, j, t) => put(propPose(C, t), local(i, j)) : null;
    if (anchor) {
      const b = sim.bodies.get(kid(anchor))?.b, a0 = propPose(anchor, 0), inv = D.qconj(a0.q);
      // Precompute attachment offsets rather than evaluating the model's pose for every point.
      const offsets = Array.from({ length: nx * ny }, (_, k) => D.qrot(inv, D.sub(put(p0, local(k % nx, Math.floor(k / nx))), a0.x)));
      let lastT = -1, ap;
      pin = (i, j, t) => {
        if (lastT !== t) { lastT = t; ap = b ? propOf(b, { x: b.x, q: b.q }) : propPose(anchor, t); }
        return D.add(ap.x, D.qrot(ap.q, offsets[j * nx + i]));
      };
    }
    const c = sim.W.addCloth({ cols: nx, rows: ny, points: (i, j) => put(p0, local(i, j)), mass: w * h * clamp(num(C.weight, 250), 10, 5000) / 1000, pinned: edge,
      pin,
      stretch: clamp(num(C.stretch, 97), 0, 100) / 100, bend: clamp(num(C.stiff, 30), 0, 100) / 100,
      thick: clamp(num(C.thickness, 6), .5, 40) / 1000, friction: clamp(num(C.friction, feelOf(C).friction * 100), 0, 100) / 100,
      drag: clamp(num(C.airDrag, 100), 0, 400) / 100, turbulence: clamp(num(C.turbulence, 0), 0, 100) / 100, damping: clamp(num(C.damping, .48012), 0, 8),
      passes: clamp(num(C.passes, 1), 1, 4), selfCollision: C.selfCollision === true || C.selfCollision === 'on',
      user: { id: kid(C) } });
    sim.cloths.set(kid(C), { c, nx, ny, w, h });
  }
  function addJoint(sim, J, names) {
    const QA = names.get(J.a), QB = names.get(J.b), A = QA && sim.bodies.get(kid(QA))?.b, B = (QB && sim.bodies.get(kid(QB))?.b) || null;
    if (!A || A === B || (A.fixed && (!B || B.fixed))) return;
    const kind = JOINTS.some(([k]) => k === J.kind) ? J.kind : 'hinge', pose = propPose(J, 0), axis = D.qrot(pose.q, [1, 0, 0]), hinge = kind === 'hinge';
    const lim = J.limit === true || J.limit === 'on', unit = v => hinge ? rad(v) : +v;
    const o = { kind, a: A.fixed ? B : A, b: A.fixed ? A : B, anchor: pose.x, axis, collide: !!J.collide, damping: Math.max(0, num(J.damping, 0)), user: { id: kid(J) } };
    if (lim && (hinge || kind === 'slider')) { o.min = unit(num(J.min, hinge ? -45 : -.5)); o.max = unit(num(J.max, hinge ? 45 : .5)); }
    if (J.motor === 'angle' && (hinge || kind === 'slider')) { o.target = t => unit(num(World.keyed(J, 'target', t, J.target ?? 0), 0)); o.stiffness = clamp(num(J.stiffness, 100), 1, 100) / 100; }
    if (J.motor === 'speed' && (hinge || kind === 'slider')) o.speed = unit(num(J.speed, hinge ? 90 : .2));
    if (kind === 'spring' || kind === 'rope') {
      const to = Array.isArray(J.to) ? J.to.map(v => +v || 0) : B ? sim.W.pose(B).x : D.add(pose.x, [0, 1, 0]);
      o.anchorB = to; if (+J.length > 0) o.length = +J.length; o.k = Math.max(1, num(J.k, 400));
    }
    const j = sim.W.addJoint(o);
    if (J.motor === 'speed' && J.keys?.speed?.length) sim.W.keep.push({ after() { j.speed = unit(num(World.keyed(J, 'speed', sim.W.time, J.speed), 0)); } });
    sim.joints.set(kid(J), j);
    if (kind === 'spring' || kind === 'rope') sim.drawn.push(j);
  }
  // one frame kept: every moving body's place and turn, each cloth's points, each drawn joint's two ends
  function keep(sim) {
    const { W, track } = sim, a = new Float32Array(track.length * 7);
    track.forEach((b, i) => { a.set(b.x, i * 7); a.set(b.q, i * 7 + 3); });
    const ends = new Float32Array(sim.drawn.length * 6);
    sim.drawn.forEach((j, i) => { const pa = j.a ? D.add(j.a.x, D.qrot(j.a.q, j.ra)) : j.ra, pb = j.b ? D.add(j.b.x, D.qrot(j.b.q, j.rb)) : j.rb; ends.set(pa, i * 6); ends.set(pb, i * 6 + 3); });
    sim.rec.push({ a, cloth: [...sim.cloths.values()].map(c => Float32Array.from(c.c.x)), ends });
  }

  // ----- the simulation of a world at a time: found or made, and worked out as far as that time -----
  const runs = new Map();
  let full = 0, ask = false, now = null;
  // an export works every frame out in full; the editor works out a slice at a time, so it never stalls
  { const prev = World.prepareFrame; World.prepareFrame = async t => { full = Date.now() + 3000; return prev?.(t); }; }
  function at(o, t) {
    if (!o || !simulates(o)) return null;
    // (the wind only blows cloth: rounded, so a wind keyed to rise does not start it all again every frame)
    const key = JSON.stringify([o.objects, o.ground, o.gravity, o.objects.some(P => P?.type === 'cloth') ? [o.sky === 'studio', Math.round(num(o.wind, 4) * 2) / 2] : 0]);
    let sim = runs.get(key);
    if (!sim) { try { sim = make(o); } catch (e) { console.warn('simulation', e); sim = { broken: true, rec: [] }; } sim.key = key; runs.set(key, sim);
      if (runs.size > 6) runs.delete(runs.keys().next().value); }
    if (sim.broken) return null;
    const want = Math.max(0, t) / DT, f = Math.floor(want + 1e-9), end = Date.now() + (Date.now() < full ? 1e9 : 150);
    while (sim.rec.length < f + 2 && Date.now() < end) { sim.W.step(); if (sim.breaks.length) checkBreaks(sim); keep(sim); }
    const last = sim.rec.length - 1, use = Math.min(f, last), u = use < f ? 0 : want - f;
    if (use < f && !ask) { ask = true; setTimeout(() => { ask = false; SceneEd.redraw?.(); if (typeof render === 'function') render(); }, 0); }
    return { sim, f: use, u: use + 1 <= last ? u : 0, tag: `~${t}|${use}` };
  }
  function mix(a, b, i, u) {
    const x = [0, 1, 2].map(k => a[i * 7 + k] + (b[i * 7 + k] - a[i * 7 + k]) * u);
    let q = [3, 4, 5, 6].map(k => a[i * 7 + k]); const q2 = [3, 4, 5, 6].map(k => b[i * 7 + k]), s = q.reduce((t, v, k) => t + v * q2[k], 0) < 0 ? -1 : 1;
    q = D.qnorm(q.map((v, k) => v + (q2[k] * s - v) * u)); return { x, q };
  }
  // where a moving body's own frame is at the time, between the two frames kept round it
  function bodyAt(S, b) { const i = S.sim.index.get(b); if (i == null) return null; const A = S.sim.rec[S.f], B = S.sim.rec[Math.min(S.f + 1, S.sim.rec.length - 1)]; return mix(A.a, B.a, i, S.u); }
  const propOf = (b, f) => ({ x: D.add(f.x, D.qrot(f.q, b.toLocal.p)), q: D.qnorm(D.qmul(f.q, b.toLocal.q)) });
  // what a world's props are drawn with: where the simulation has a prop at T (null where it has nothing to say)
  // drawn in the world's own place (cloth, an arm, a rope): placed at the root, though where it stands is still its own place
  const IDENT = { x: [0, 0, 0], q: [0, 0, 0, 1], s: 1, own: true };
  function pose(P, t, o) {
    o = o || World.stageCtx?.o; if (!P || !o) return null;
    const S = now?.o === o && now.t === t ? now.S : at(o, t); if (!S) return null;
    listNow = o.objects; const id = kid(P);
    // Cloth is solved in world metres, but displayed in its original prop frame (see the mesh below).
    // This keeps the transform gizmo at the attachment rather than the origin of the entire set.
    if (P.type === 'cloth') return null;
    if (P.type === 'robot') return S.sim.arms.has(id) ? IDENT : null;
    if (P.type === 'joint') return S.sim.joints.has(id) ? IDENT : null;
    const e = S.sim.bodies.get(id); if (!e || e.role !== 'falls') return null;
    const f = bodyAt(S, e.b); return f && propOf(e.b, f);
  }
  World.simulates = simulates;
  World.simTag = (o, t) => { const S = at(o, t); now = S ? { o, t, S } : null; return S ? S.tag : ''; };
  World.simPose = pose;

  // ----- drawing: cloth, a rope or a spring, a joint's marker, a robot arm -----
  const clothGeo = new WeakMap(), mats = new Map(), live = t => now && now.t === t && now.o === World.stageCtx?.o ? now.S : null;
  function matOf(P, fin, color, side) { const key = [fin, color, P.glow || 0, side].join('|'); if (mats.has(key)) return mats.get(key);
    const m = World.finish(fin, color, P.glow, P).clone(); if (side) m.side = T.DoubleSide; mats.set(key, m); return m; }
  // A weave is a real repeating colour/height texture in the standard PBR material, not
  // a screen-space effect. It follows the same UVs as the simulated fabric in every shot.
  const FABRICS = {
    cotton: { label: 'Cotton', rough: .84, sheen: .45, bump: .025, yarns: 480, weight: 180, stiff: 30, stretch: 96, thickness: 2, friction: 60, airDrag: 100, damping: .6 },
    silk: { label: 'Silk', rough: .27, sheen: .9, bump: .009, yarns: 850, weight: 65, stiff: 9, stretch: 91, thickness: 1, friction: 26, airDrag: 100, damping: .35 },
    canvas: { label: 'Canvas', rough: .92, sheen: .25, bump: .065, yarns: 240, weight: 420, stiff: 69, stretch: 99, thickness: 4, friction: 72, airDrag: 80, damping: .8 },
    denim: { label: 'Denim', rough: .87, sheen: .35, bump: .045, yarns: 340, weight: 390, stiff: 52, stretch: 98, thickness: 3, friction: 66, airDrag: 90, damping: .7 },
    wool: { label: 'Wool', rough: .95, sheen: .8, bump: .05, yarns: 230, weight: 300, stiff: 38, stretch: 84, thickness: 5, friction: 75, airDrag: 100, damping: .9 }
  };
  const fabricMats = new Map(), fabricTile = new Map();
  function fabricTexture(name, colour, rx, ry) {
    const key = name + '|' + colour; let tile = fabricTile.get(key);
    if (!tile) {
      const size = 256, count = 16, cv = document.createElement('canvas'); cv.width = cv.height = size;
      const ctx = cv.getContext('2d'), image = ctx.createImageData(size, size), random = World.rng(109);
      for (let y = 0, p = 0; y < size; y++) for (let x = 0; x < size; x++, p += 4) {
        const u = x / size * count, v = y / size * count, i = Math.floor(u), j = Math.floor(v);
        const a = Math.sin(Math.PI * (u - i)), b = Math.sin(Math.PI * (v - j));
        const over = name === 'denim' ? (i - j + count) % 4 < 2 : name === 'silk' ? (i + j) % 4 !== 0 : (i + j) % 2 === 0;
        const ridge = over ? .76 * a + .24 * b : .76 * b + .24 * a;
        const shade = colour ? Math.round(224 + 25 * ridge + random() * 6) : Math.round(60 + 170 * ridge + random() * 8);
        image.data[p] = image.data[p + 1] = image.data[p + 2] = shade; image.data[p + 3] = 255;
      }
      ctx.putImageData(image, 0, 0); tile = cv; fabricTile.set(key, tile);
    }
    const tex = new T.CanvasTexture(tile); tex.wrapS = tex.wrapT = T.RepeatWrapping; tex.repeat.set(rx, ry);
    if (colour) tex.colorSpace = T.SRGBColorSpace;
    tex.anisotropy = 8; return tex;
  }
  function clothMaterial(P) {
    const spec = FABRICS[P.fabric]; if (!spec) return matOf(P, P.finish || 'velvet', P.color || '#8a1f2b', true);
    const sc = scale3(P.scale ?? 1), w = Math.abs((+P.size?.[0] || 1.6) * sc[0]), h = Math.abs((+P.size?.[1] || 1.2) * sc[1]);
    const rx = Math.max(1, Math.round(w * spec.yarns / 16)), ry = Math.max(1, Math.round(h * spec.yarns / 16)), color = P.color || '#8a1f2b';
    const key = [P.fabric, rx, ry, color].join('|'); if (fabricMats.has(key)) return fabricMats.get(key);
    const col = World.lin(color), mat = new T.MeshPhysicalMaterial({ color: col, roughness: spec.rough, metalness: 0,
      sheen: spec.sheen, sheenColor: col.clone().lerp(new T.Color(1, 1, 1), .25), sheenRoughness: spec.rough,
      side: T.DoubleSide, map: fabricTexture(P.fabric, true, rx, ry), bumpMap: fabricTexture(P.fabric, false, rx, ry), bumpScale: spec.bump });
    fabricMats.set(key, mat);
    if (fabricMats.size > 64) { const old = fabricMats.keys().next().value, m = fabricMats.get(old); m.map.dispose(); m.bumpMap.dispose(); m.dispose(); fabricMats.delete(old); }
    return mat;
  }
  World.custom.cloth = (P, t) => {
    const S = live(t); listNow = World.stageCtx?.o?.objects; const id = kid(P), e = S?.sim.cloths.get(id);
    const nx = e?.nx || 17, ny = e?.ny || 13, sz = P.size || [1.6, 1.2], key = nx + 'x' + ny;
    let entry = clothGeo.get(P);
    if (!entry || entry.key !== key) { entry?.g.dispose(); entry = { key, g: new T.PlaneGeometry(1, 1, nx - 1, ny - 1) }; clothGeo.set(P, entry); }
    const g = entry.g, pos = g.attributes.position;
    if (e) { const i = [...S.sim.cloths.keys()].indexOf(id), A = S.sim.rec[S.f].cloth[i], B = S.sim.rec[Math.min(S.f + 1, S.sim.rec.length - 1)].cloth[i];
      const pose = propPose(P, t), q = new T.Quaternion(...pose.q).invert(), v = new T.Vector3(), sc = scale3(World.keyed(P, 'scale', t, P.scale ?? 1));
      for (let k = 0; k < nx * ny; k++) {
        const p = k * 3;
        v.set(A[p] + (B[p] - A[p]) * S.u - pose.x[0], A[p + 1] + (B[p + 1] - A[p + 1]) * S.u - pose.x[1], A[p + 2] + (B[p + 2] - A[p + 2]) * S.u - pose.x[2]).applyQuaternion(q);
        pos.setXYZ(k, v.x * M / sc[0], v.y * M / sc[1], v.z * M / sc[2]);
      } }
    else for (let k = 0; k < nx * ny; k++) { const i = k % nx, j = Math.floor(k / nx); const p = clothPoint(P, i, j, nx, ny, +sz[0] || 1.6, +sz[1] || 1.2); pos.setXYZ(k, p[0] * M, p[1] * M, p[2] * M); }
    pos.needsUpdate = true; g.computeVertexNormals(); g.computeBoundingSphere(); g.computeBoundingBox();
    const mesh = new T.Mesh(g, clothMaterial(P)); mesh.frustumCulled = false;
    const grp = new T.Group(); grp.add(mesh); return grp;
  };
  // a rope sags when it is slack and runs straight when it is pulled; a spring is a coil from end to end
  const strands = new Map();
  function strand(a, b, P, kind, slack) {
    const d = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), pts = [], n = kind === 'spring' ? 240 : 24;
    const sag = kind === 'rope' && slack > d ? Math.sqrt(3 * d * (slack - d) / 8) : 0;
    const dir = new T.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(), side = new T.Vector3().crossVectors(dir, Math.abs(dir.y) < .9 ? new T.Vector3(0, 1, 0) : new T.Vector3(1, 0, 0)).normalize(), up = new T.Vector3().crossVectors(side, dir);
    const coil = kind === 'spring' ? Math.max(.02, num(P.thick, .03)) * 2 : 0, turns = Math.max(6, Math.round(num(P.turns, 14)));
    for (let i = 0; i <= n; i++) { const f = i / n, p = new T.Vector3(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f - sag * 4 * f * (1 - f), a[2] + (b[2] - a[2]) * f);
      if (coil) { const ang = f * turns * Math.PI * 2, end = Math.min(1, Math.min(f, 1 - f) * 20); p.addScaledVector(side, Math.cos(ang) * coil * end).addScaledVector(up, Math.sin(ang) * coil * end); }
      pts.push(p.multiplyScalar(M)); }
    const tube = new T.TubeGeometry(new T.CatmullRomCurve3(pts), n, (kind === 'spring' ? .005 : Math.max(.003, num(P.thick, .012))) * M, 8, false);
    const sk = kid(P); strands.get(sk)?.dispose(); strands.set(sk, tube);
    return new T.Mesh(tube, matOf(P, P.finish || (kind === 'spring' ? 'steel' : 'rubber'), P.color || (kind === 'spring' ? '#c8ccd0' : '#c9a66b'), false));
  }
  let markBits = null;
  const marks = () => markBits ||= { cube: new T.BoxGeometry(.08 * M, .08 * M, .08 * M), ball: new T.SphereGeometry(.05 * M, 16, 10), rod: new T.CylinderGeometry(.008 * M, .008 * M, .5 * M, 8),
    tip: new T.ConeGeometry(.025 * M, .07 * M, 12), base: new T.CylinderGeometry(.15 * M, .15 * M, .12 * M, 24),
    on: new T.MeshBasicMaterial({ color: '#ffb020', depthTest: false, transparent: true, opacity: .9 }), off: new T.MeshBasicMaterial({ color: '#ff5050', depthTest: false, transparent: true, opacity: .9 }) };
  World.custom.joint = (P, t) => {
    listNow = World.stageCtx?.o?.objects;
    const grp = new T.Group(), S = live(t), j = S?.sim.joints.get(kid(P)), kind = P.kind || 'hinge';
    if (j && (kind === 'rope' || kind === 'spring')) {
      const i = S.sim.drawn.indexOf(j), A = S.sim.rec[S.f].ends, B = S.sim.rec[Math.min(S.f + 1, S.sim.rec.length - 1)].ends, lerp = k => A[i * 6 + k] + (B[i * 6 + k] - A[i * 6 + k]) * S.u;
      grp.add(strand([0, 1, 2].map(lerp), [3, 4, 5].map(lerp), P, kind, j.length)); return grp;
    }
    // where it is and which way it works, seen only in the scene editor
    const pose = j ? propPose(P, t) : { x: [0, 0, 0], q: [0, 0, 0, 1] }, mk = new T.Group(), G = marks(), m = j ? G.on : G.off;
    mk.add(new T.Mesh(kind === 'fixed' ? G.cube : G.ball, m));
    if (kind === 'hinge' || kind === 'slider') { const ax = new T.Mesh(G.rod, m); ax.rotation.z = Math.PI / 2; mk.add(ax);
      const tip = new T.Mesh(G.tip, m); tip.position.x = .27 * M; tip.rotation.z = -Math.PI / 2; mk.add(tip); }
    mk.position.set(pose.x[0] * M, pose.x[1] * M, pose.x[2] * M); mk.quaternion.set(...pose.q);
    mk.traverse(x => { x.userData.guide = true; x.renderOrder = 9; x.userData.noShadow = true; }); grp.add(mk); grp.userData.guide = true;
    return grp;
  };
  // a robot arm, drawn from where the simulation has each of its links: painted links, dark joints, rubber fingertips
  const LOOK = { base: ['worn-metal', '#3a3d42'], turret: ['paint', '#e8762b'], upper: ['paint', '#e8762b'], fore: ['paint', '#e8762b'], hand: ['worn-metal', '#2b2e33'], finger: ['rubber', '#1b1c1f'] };
  const polyGeo = new WeakMap();
  function shapeMesh(s) {
    if (polyGeo.has(s)) return polyGeo.get(s);
    let g;
    if (s.kind === 'sphere') g = new T.SphereGeometry(s.r * M, 24, 16);
    else if (s.kind === 'capsule') g = new T.CapsuleGeometry(s.r * M, 2 * s.h * M, 8, 16);
    else { const pos = [], P = s.poly, c = P.centre;
      // the solid, its rounding added: each corner pushed out from the middle by the rounding
      const vert = i => { const v = P.verts[i], d = D.norm(D.sub(v, c)); return D.add(v, D.mul(d, s.r)).map(x => x * M); };
      for (const f of P.faces) for (let k = 1; k + 1 < f.loop.length; k++) pos.push(...vert(f.loop[0]), ...vert(f.loop[k]), ...vert(f.loop[k + 1]));
      g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); }
    polyGeo.set(s, g); return g;
  }
  World.custom.robot = (P, t) => {
    listNow = World.stageCtx?.o?.objects;
    const grp = new T.Group(), S = live(t), arm = S?.sim.arms.get(kid(P));
    if (!arm) { const m = new T.Mesh(marks().base, matOf(P, 'worn-metal', '#3a3d42')); m.position.y = .06 * M; grp.add(m); return grp; }
    for (const [part, b] of Object.entries(arm.bodies)) {
      const f = b.fixed ? { x: b.x, q: b.q } : bodyAt(S, b), look = LOOK[part === 'left' || part === 'right' ? 'finger' : part] || LOOK.hand;
      const link = new T.Group(); link.position.set(f.x[0] * M, f.x[1] * M, f.x[2] * M); link.quaternion.set(...f.q);
      for (const s of b.shapes) { const mesh = new T.Mesh(shapeMesh(s), matOf(P, look[0], part === 'turret' || part === 'upper' || part === 'fore' ? P.color || look[1] : look[1]));
        mesh.position.set(s.p[0] * M, s.p[1] * M, s.p[2] * M); mesh.quaternion.set(...s.q); link.add(mesh); }
      grp.add(link);
    }
    return grp;
  };
  World.PARTS.push('cloth', 'joint', 'robot');

  // ----- the scene editor: Add Cloth, Joint and Robot arm; a Physics section for each prop -----
  SceneEd.add('cloth', { type: 'cloth', size: [1.6, 1.2], hang: 'top', fabric: 'cotton', weight: 180, stiff: 30,
    stretch: 96, thickness: 2, friction: 60, airDrag: 100, turbulence: 25, damping: .6, passes: 2, detail: 14, selfCollision: 'on', finish: 'velvet', color: '#8a1f2b' }, 'Cloth');
  SceneEd.add('cloth-flag', { type: 'cloth', name: 'Flag', size: [1.5, .9], hang: 'left', fabric: 'canvas', weight: 220, stiff: 24,
    stretch: 98, thickness: 3, friction: 60, airDrag: 100, turbulence: 45, damping: .6, passes: 2, detail: 14, selfCollision: 'off', color: '#9b3226' }, 'Cloth flag');
  // a broken prop: its pieces where the simulation has them, and the prop itself gone, from the moment it breaks
  World.stageHooks.push(({ B, o, t }) => {
    if (B.breakBits) { B.breakBits.parent?.remove(B.breakBits); B.breakBits = null; }
    if (!B.props || !o || !simulates(o)) return; let S = at(o, t); if (!S?.sim.breaks?.length) return;
    // a prop that has just been given its id is worked out again under it
    if (S.sim.breaks.some(k => k.P.id && !String(S.sim.key).includes(k.P.id))) { S = at(o, t); if (!S?.sim.breaks?.length) return; }
    const g = new T.Group(); g.name = 'Pieces';
    for (const k of S.sim.breaks) {
      const broken = k.brokeAt != null && t >= k.brokeAt - 1e-6;
      if (k.P.id) B.props.traverse(n => { if (n.userData.partId === k.P.id && !n.isMesh && n.parent === B.props) n.visible = !broken; });
      if (!broken) continue;
      const mat = matOf(k.P, k.P.finish, k.P.color);
      for (const pc of k.pieces) { const f = bodyAt(S, pc.b); if (!f) continue; const p = propOf(pc.b, f), m = new T.Mesh(shapeMesh(pc.s), mat);
        m.position.set(p.x[0] * M, p.x[1] * M, p.x[2] * M); m.quaternion.set(...p.q); m.castShadow = m.receiveShadow = true; m.userData.partId = k.P.id; g.add(m); }
    }
    if (g.children.length) { B.props.add(g); B.breakBits = g; }
  });
  SceneEd.add('joint', { type: 'joint', kind: 'hinge', a: '', b: '' }, 'Joint');
  SceneEd.add('robot', { type: 'robot', grip: 0, color: '#e8762b' }, 'Robot arm');
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const opt = (k, v, list) => `<select data-k="${k}">${list.map(([a, b]) => `<option value="${a}"${String(v ?? '') === a ? ' selected' : ''}>${b}</option>`).join('')}</select>`;
  const numIn = (k, v, step, label) => `<label class="f"><span>${label}</span><input type="number" step="${step}" data-k="${k}" value="${v ?? ''}"></label>`;
  const vecIn = (k, v, step, label) => `<div class="vec"><div class="vh"><span>${label}</span><button class="key" data-key="${k}" title="Key it at the playhead">◆</button></div>
    <div class="v3">${[0, 1, 2].map(i => `<input data-k="${k}" data-i="${i}" type="number" step="${step}" value="${+(v?.[i] ?? 0)}">`).join('')}</div></div>`;
  const PHYS = [['', 'As it is'], ['falls', 'Falls and tumbles'], ['breaks', 'Breaks into pieces'], ['driven', 'Moves as keyed, and pushes'], ['fixed', 'Stays put, things land on it'], ['none', 'Takes no part']];
  const props = () => SceneEd.layer?.p?.objects;
  SceneEd.extras.push({
    rerender: (P, k) => (['phys', 'kind', 'hang', 'motor', 'limit', 'shape', 'fabric', 'clothPattern'].includes(k) && (OWN.includes(P.type) || 'phys' === k || k === 'shape')) || k === 'magnet' || k === 'steel',
    click(b) {
      if (b.dataset.clothPreset == null) return false; const P = SceneEd.selected, spec = FABRICS[P?.fabric]; if (P?.type !== 'cloth' || !spec) return false;
      for (const k of ['weight', 'stiff', 'stretch', 'thickness', 'friction', 'airDrag', 'damping']) P[k] = spec[k];
      P.passes = 2; SceneEd.record(); return true;
    },
    inspector(P) {
      const t = P.type || 'group';
      if (t === 'cloth') return `<div class="hd">Cloth</div>
        <div class="vec"><div class="vh"><span>Size m</span></div><div class="v3"><input data-k="size" data-i="0" type="number" step=".05" title="Width" value="${+(P.size?.[0] ?? 1.6)}"><input data-k="size" data-i="1" type="number" step=".05" title="Height" value="${+(P.size?.[1] ?? 1.2)}"><span></span></div></div>
        <label class="f wide"><span>Cut</span>${opt('clothPattern', P.clothPattern || 'rectangle', [['rectangle', 'Rectangle'], ['cape', 'Tapered pleated cape']])}</label>
        <label class="f wide"><span>Held</span>${opt('hang', P.hang || 'top', HANGS)}</label>
        <label class="f wide"><span>Pin to root prop</span><select data-k="pinTo"><option value="">Own transform</option>
          ${(props() || []).filter(x => x !== P && !x.hidden && !OWN.includes(x.type)).map(x =>
            `<option value="${esc(x.id || x.name || '')}"${P.pinTo === (x.id || x.name) || P.pinTo === x.name ? ' selected' : ''}>${esc(x.name || x.type)}</option>`).join('')}</select></label>
        <label class="f wide"><span>Fabric surface</span>${opt('fabric', P.fabric || '', [['', 'Use chosen Finish'], ...Object.entries(FABRICS).map(([k, f]) => [k, f.label])])}</label>
        ${FABRICS[P.fabric] ? '<button class="tb small" data-cloth-preset>Apply fabric physics preset</button>' : ''}
        ${numIn('weight', num(P.weight, 250), 10, 'Weight g/m²')}${numIn('stiff', num(P.stiff, 30), 5, 'Bend stiffness %')}${numIn('stretch', num(P.stretch, 97), 1, 'Stretch resistance %')}
        ${numIn('thickness', num(P.thickness, 6), .5, 'Collision radius mm')}${numIn('friction', num(P.friction, feelOf(P).friction * 100), 5, 'Contact friction %')}
        ${numIn('airDrag', num(P.airDrag, 100), 5, 'Air resistance %')}${numIn('turbulence', num(P.turbulence, 0), 5, 'Turbulent wind %')}${numIn('damping', num(P.damping, .48012), .1, 'Damping / s')}
        ${numIn('detail', num(P.detail, 24), 1, 'Detail per m')}${numIn('passes', num(P.passes, 1), 1, 'Constraint passes')}
        <label class="f wide"><span>Fold contacts</span>${opt('selfCollision', P.selfCollision === true ? 'on' : P.selfCollision || 'off', [['off', 'Off: faster'], ['on', 'On: vertex self-contact']])}</label>
        <p class="note">Pins move with keyed position and rotation, or follow a selected rigid prop's root (not individual bones). Gravity and wind drive the actual cloth mesh. It collides with the floor and nearby physical props. More detail and passes improve folds but cost playback time. Fold contacts are approximate; thin or coarse cloth can still clip. Place cloth at the root of the scene.</p>`;
      if (t === 'joint') { const kind = P.kind || 'hinge', hinge = kind === 'hinge', slide = kind === 'slider';
        return `<div class="hd">Joint</div>
        <label class="f wide"><span>Kind</span>${opt('kind', kind, JOINTS)}</label>
        <label class="f wide"><span>Joins</span><input data-k="a" value="${esc(P.a)}" placeholder="a prop's name"></label>
        <label class="f wide"><span>To</span><input data-k="b" value="${esc(P.b)}" placeholder="another prop's name, or blank for the world"></label>
        ${hinge || slide ? `<label class="f"><span>Limits</span>${opt('limit', P.limit ? 'on' : '', [['', 'None'], ['on', 'Limited']])}</label>
          ${P.limit ? numIn('min', num(P.min, hinge ? -45 : -.5), hinge ? 5 : .05, hinge ? 'From °' : 'From m') + numIn('max', num(P.max, hinge ? 45 : .5), hinge ? 5 : .05, hinge ? 'To °' : 'To m') : ''}
          <label class="f"><span>Motor</span>${opt('motor', P.motor || '', [['', 'None'], ['angle', hinge ? 'Holds an angle' : 'Holds a place'], ['speed', 'Turns at a speed']])}</label>
          ${P.motor === 'angle' ? numIn('target', num(P.target, 0), hinge ? 5 : .05, hinge ? 'Angle °' : 'Place m') + numIn('stiffness', num(P.stiffness, 100), 5, 'Strength %') : ''}
          ${P.motor === 'speed' ? numIn('speed', num(P.speed, hinge ? 90 : .2), hinge ? 10 : .05, hinge ? 'Speed °/s' : 'Speed m/s') : ''}` : ''}
        ${kind === 'spring' || kind === 'rope' ? vecIn('to', P.to || [0, 0, 0], .05, 'Other end m') + numIn('length', P.length ?? '', .05, 'Length m') + (kind === 'spring' ? numIn('k', num(P.k, 400), 50, 'Stiffness N/m') : '') : ''}
        ${numIn('damping', num(P.damping, 0), .5, 'Damping')}
        <label class="f wide"><span>The two</span>${opt('collide', P.collide ? 'on' : '', [['', 'Pass through each other'], ['on', 'Bump into each other (a lid on its case)']])}</label>
        <p class="note">${kind === 'spring' || kind === 'rope' ? 'One end is where the joint is, on the first prop; the other end is on the second prop, or held in the world.' : 'It works where it is placed; turn it to point its red arrow.'} Props a joint holds move, unless their Physics says they stay put. Its marker shows only here.</p>`; }
      if (t === 'robot') return `<div class="hd">Robot arm</div>
        ${vecIn('reach', P.reach || [0, .3, .5], .01, 'Reaches for m')}${numIn('grip', num(P.grip, 0), .1, 'Grip 0 to 1')}
        <p class="note">Key where it reaches (a place in the world) and its grip, and it moves there as a real arm does, and picks up what its fingers close on.</p>`;
      if (NEVER.includes(t)) return '';
      const objs = props() || [];
      if (!objs.includes(P)) return '';
      const phys = P.phys || '', role = roleOf(P), feel = feelOf(P);
      return `<div class="hd">Physics</div>
        <label class="f wide"><span>Physics</span>${opt('phys', phys, PHYS)}</label>
        ${role === 'falls' ? `${numIn('mass', +P.mass > 0 ? +P.mass : '', .1, 'Mass kg')}${numIn('bounce', Math.round(feel.bounce * 100), 5, 'Bounce %')}${numIn('friction', Math.round(feel.friction * 100), 5, 'Friction %')}
          ${numIn('physAt', num(P.physAt, 0), .1, 'Falls at s')}${vecIn('vel', P.vel || [0, 0, 0], .1, 'Starts moving m/s')}${vecIn('spinVel', P.spinVel || [0, 0, 0], 10, 'Starts spinning °/s')}` : ''}
        ${role === 'breaks' ? `<label class="f"><span>Breaks at s</span><input type="text" inputmode="decimal" data-k="breakAt" value="${esc(P.breakAt ?? '')}" placeholder="when hit"></label>${numIn('breakPieces', num(P.breakPieces, 12), 1, 'Pieces')}${numIn('breakForce', num(P.breakForce, 1.5), .5, 'Burst m/s')}${numIn('breakHit', num(P.breakHit, 3), .5, 'Hit to break m/s')}` : ''}
        ${role && role !== 'none' && !BASIC.includes(t) ? `<label class="f wide"><span>Shape</span>${opt('shape', P.shape || 'auto', [['auto', 'Its mesh'], ['parts', 'Each part of its mesh'], ['box', 'A box round it'], ['sphere', 'A ball']])}</label>` : ''}
        <label class="f wide"><span>Magnet</span>${opt('magnet', P.magnet || '', [['', 'Not a magnet'], ...Object.keys(typeof Magnets !== 'undefined' ? Magnets.GRADES : {}).map(g => [g, g])])}</label>
        <label class="f wide"><span>Magnetic steel</span>${opt('steel', P.steel ? 'on' : '', [['', 'No'], ['on', 'Yes, magnets pull on it']])}</label>
        ${P.magnet ? (() => { const r = pullOn(P, SceneEd.time ?? 0, props() || []); if (!r) return ''; const f = v => v < .1 ? v.toFixed(3) : v < 10 ? v.toFixed(2) : v.toFixed(1);
          return `<p class="note">Magnetized along its own up. ${r.from.length ? `Pull on it now: ${f(r.N)} N, ${f(r.lo)} to ${f(r.hi)} N for the grades' spread. Thin, rough or painted steel pulls less.` : 'Nothing magnetic near it yet.'}</p>`; })() : ''}
        <p class="note">${role === 'breaks' ? 'It stands as it is, then breaks into pieces that fly apart and fall: at the time given, or, with Breaks at empty, when something moving at least as fast as Hit to break reaches it.' : role === 'falls' ? 'It falls from where it is, lands, tumbles and stacks. Leave Mass empty to weigh it by its finish.' : !phys && BASIC.includes(t) ? 'Once something in the world falls, this stays put for it to land on, or pushes it if it moves.' : 'Set it to fall to drop it, or to stay put for things to land on.'}</p>`;
    },
  });
  // agents: a prop that is a magnet, or steel magnets pull on; and the pull on a magnet now
  LIVE.ops.set_magnet = a => {
    if (!SceneEd.layer) throw new Error('Open a 3D world first (its layer, then the 3D view)');
    const find = (xs, q) => { for (const P of xs || []) { if (P.id === q || P.name === q) return P; const c = find(P.children, q); if (c) return c; } return null; };
    const P = find(props(), a?.prop); if (!P) throw new Error(`No prop ${JSON.stringify(a?.prop)} in this world`);
    if (a.grade !== undefined) { if (a.grade && !Magnets.GRADES[a.grade]) throw new Error(`grade: one of ${Object.keys(Magnets.GRADES).join(', ')}, or null`); if (a.grade) P.magnet = a.grade; else delete P.magnet; }
    if (a.steel !== undefined) { if (a.steel) P.steel = 'on'; else delete P.steel; }
    SceneEd.record();
    const r = pullOn(P, SceneEd.time ?? 0, props());
    return { ok: true, prop: P.id, name: P.name || P.type, magnet: P.magnet || null, steel: !!P.steel, pull: r ? { newtons: +r.N.toFixed(4), low: +r.lo.toFixed(4), high: +r.hi.toFixed(4), from: r.from.map(([n, f]) => ({ from: n, newtons: +f.toFixed(4) })) } : null };
  };
  // agents: a prop that breaks
  LIVE.ops.break_prop = a => {
    const L = S.layers.find(l => l.type === 'world' && (a?.layer == null || String(l.id) === String(a.layer) || l.name === a.layer)); if (!L) throw new Error('There is no 3D world');
    const P = (L.p.objects || []).find(q => String(q.id) === String(a?.prop) || q.name === a?.prop); if (!P) throw new Error(`No prop ${JSON.stringify(a?.prop)} at the top of ${L.name}`);
    if (NEVER.includes(P.type) || OWN.includes(P.type)) throw new Error(`${P.name || P.type} cannot break`);
    if (a.off) { delete P.phys; for (const k of ['breakAt', 'breakPieces', 'breakForce', 'breakHit']) delete P[k]; }
    else { P.phys = 'breaks'; if (a.at === 'hit' || a.at === null) P.breakAt = ''; else if (a.at != null) { if (!(+a.at >= 0)) throw new Error('at is seconds, or "hit"'); P.breakAt = +a.at; }
      if (a.pieces != null) P.breakPieces = clamp(Math.round(+a.pieces || 12), 2, 40); if (a.force != null) P.breakForce = clamp(+a.force || 0, 0, 30); if (a.hit_speed != null) P.breakHit = clamp(+a.hit_speed || 3, .2, 50); }
    commit(); refresh(true); if (SceneEd.open_) SceneEd.refreshUI();
    return { ok: true, prop: P.id, name: P.name || P.type, breaks: P.phys === 'breaks', at: P.phys === 'breaks' ? (breakAtOf(P) === Infinity ? 'hit' : breakAtOf(P)) : null, pieces: P.phys === 'breaks' ? clamp(Math.round(num(P.breakPieces, 12)), 2, 40) : null };
  };
  return { make, at, pose, propPose, roleOf, simulates, shapesOf, runs, fracture };
})();
