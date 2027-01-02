// ---------- actors: cars and people ----------
// Things that move like they are alive, in a 3D world. A car drives along its path (key its place, and it faces the
// way it goes), its wheels turning with the distance and steering into the bends, its head and tail lights lit. A
// person walks, runs, waves, dances or stands, the walk in step with how far they go. A crowd is many people
// coming and going across an area. Imported rigged models play their own animation clips (see library.js).
// Everything is in metres, worked out from the world's time alone, so a frame is the same however it is reached.
const Actors = (() => {
  const T = window.RiptideThree, M = World.M, deg = v => v * Math.PI / 180, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const geo = new Map(), once = (k, make) => geo.get(k) || (geo.set(k, make()), geo.get(k));
  const mat = (finish, color, glow) => World.finish(finish, color, glow);
  const glowMat = new Map(), light = (c, power) => { const k = c + power; if (!glowMat.has(k)) glowMat.set(k, new T.MeshStandardMaterial({ color: 0x111111, emissive: new T.Color(c), emissiveIntensity: power }));
    return glowMat.get(k); };

  // how far a prop has gone along its keyed path by world time T (metres), for wheels and footsteps
  function travelled(P, t) {
    // on a road: how far along it, from where its drive starts
    if (P.road != null) { const rk = P.keys?.road; return rk?.length ? Math.abs((+World.keyed(P, 'road', t, 0) || 0) - (+rk[0].v || 0)) : 0; }
    const ks = P.keys?.at; if (!ks?.length) return 0;
    const t0 = ks[0].t; let d = 0, last = World.keyed(P, 'at', t0, P.at);
    for (let x = t0 + .05; x <= t; x += .05) { const p = World.keyed(P, 'at', x, P.at); d += Math.hypot(p[0] - last[0], p[1] - last[1], p[2] - last[2]); last = p; }
    const p = World.keyed(P, 'at', t, P.at); return d + Math.hypot(p[0] - last[0], p[1] - last[1], p[2] - last[2]);
  }

  // ----- a car -----
  function profile(pts) { const s = new T.Shape(); s.moveTo(pts[0][0], pts[0][1]); for (const p of pts.slice(1)) s.lineTo(p[0], p[1]); s.closePath(); return s; }
  function extrude(pts, width, bevel) {
    const g = new T.ExtrudeGeometry(profile(pts), { depth: width - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 4, curveSegments: 4 });
    g.translate(0, 0, -(width - bevel * 2) / 2); g.rotateY(-Math.PI / 2); g.computeVertexNormals(); return g;
  }
  const BODY = [[-2.25, .3], [2.15, .3], [2.3, .44], [2.27, .62], [1.65, .78], [.6, .9], [-1.3, .93], [-2.12, .9], [-2.3, .64]];
  const CABIN = [[.6, .88], [.02, 1.33], [-.86, 1.34], [-1.38, .91]];
  // ----- a real-looking car: built by tools/make_cars.py (a sedan, a hatchback, an SUV, a taxi) -----
  const CAR_KINDS = [['sedan', 'Saloon'], ['hatch', 'Hatchback'], ['suv', 'SUV'], ['taxi', 'Taxi'], ['classic', 'Simple (the old block car)']];
  const carCache = new Map(), carLooks = new Map();
  function carModel(kind) {
    let c = carCache.get(kind);
    if (!c) {
      c = {}; carCache.set(kind, c); World.pending++;
      new T.GLTFLoader().load(`cars/${kind}.glb`, gl => {
        c.scene = gl.scene; c.info = gl.parser.json.extras || {};
        c.wheel = gl.scene.getObjectByName('wheel'); c.wheel.removeFromParent();
        gl.scene.traverse(n => { if (n.isMesh) { n.castShadow = n.receiveShadow = true; n.material = carMaterial(n.material); } });
        World.pending--; World.version++; SceneEd.redraw?.(); if (typeof render === 'function') render();
      }, undefined, () => { c.failed = true; World.pending--; });
    }
    return c.scene ? c : null;
  }
  // what each part is made of, made to look real: clear-coated paint, deep glass, lenses that light up
  function carMaterial(m) {
    // every shiny part mirrors the world round the car (see the stage hook below), the way paint and glass do
    const name = m.name, P = (o) => { const x = new T.MeshPhysicalMaterial({ name, ...o }); if (['paint', 'glass', 'trim_gloss', 'headlight', 'taillight', 'chrome', 'mirror', 'alloy'].includes(name)) x.userData.carEnv = true; return x; };
    if (name === 'paint') return P({ map: m.map, color: m.color, roughness: .38, metalness: .55, clearcoat: 1, clearcoatRoughness: .04 });
    if (name === 'glass') return P({ color: new T.Color('#06080a'), roughness: .02, metalness: .1, clearcoat: 1, clearcoatRoughness: 0, envMapIntensity: 1.6 });
    if (name === 'trim_gloss') return P({ color: new T.Color('#050506'), roughness: .1, clearcoat: 1, clearcoatRoughness: .05 });
    if (name === 'headlight') return P({ color: new T.Color('#5a6068'), roughness: .12, metalness: .3, clearcoat: 1, clearcoatRoughness: .05, envMapIntensity: .5, emissive: new T.Color('#fff2dc'), emissiveIntensity: 0 });
    if (name === 'drl') return P({ color: new T.Color('#ffffff'), roughness: .2, emissive: new T.Color('#eef4ff'), emissiveIntensity: 0 });
    if (name === 'taillight') return P({ color: new T.Color('#5a0306'), roughness: .05, clearcoat: 1, emissive: new T.Color('#ff1208'), emissiveIntensity: 0 });
    if (name === 'chrome' || name === 'mirror') return P({ color: m.color, roughness: .06, metalness: 1 });
    if (name === 'alloy') return P({ color: m.color, roughness: .25, metalness: 1, clearcoat: .6 });
    if (name === 'sign') return P({ color: m.color, emissive: new T.Color('#ffd27a'), emissiveIntensity: 0 });
    return m;
  }
  // its paint in the colour given, and its lights on or off: each combination its own set of materials
  function carLook(c, P) {
    const key = [P.model, P.color, P.finish, P.lights !== false].join('|');
    let set = carLooks.get(key);
    if (!set) {
      set = new Map(); carLooks.set(key, set);
      const on = P.lights !== false;
      c.scene.traverse(n => { if (!n.isMesh || set.has(n.material)) return;
        const m = n.material, name = m.name; let x = m;
        if (name === 'paint') { x = m.clone(); x.color = new T.Color(P.color || '#c0392b');
          if (P.finish && P.finish !== 'paint') { const f = mat(P.finish, P.color || '#c0392b'); x = f.clone(); } }
        else if (name === 'headlight') { x = m.clone(); x.emissiveIntensity = on ? 6 : 0; if (on) x.color = new T.Color('#cfd6dd'); }
        else if (name === 'drl') { x = m.clone(); x.emissiveIntensity = on ? 9 : .2; }
        else if (name === 'taillight') { x = m.clone(); x.emissiveIntensity = on ? 3.2 : 0; }
        else if (name === 'sign') { x = m.clone(); x.emissiveIntensity = on ? 3 : 0; }
        set.set(m, x); });
    }
    return set;
  }
  function realCar(P, t) {
    const c = carModel(P.model || 'sedan'); if (!c) return null;
    const g = new T.Group(), body = c.scene.clone(), look = carLook(c, P);
    body.traverse(n => { if (n.isMesh) n.material = look.get(n.material) || n.material; });
    g.add(body);
    const dist = travelled(P, t), R = c.info.wheel_r || .33, spin = dist / R;
    const h0 = World.heading(P, t - .15), h1 = World.heading(P, t + .15);
    let steer = 0; if (h0 != null && h1 != null) { let d = h1 - h0; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; steer = clamp(d * 2.2, -.55, .55); }
    for (const [x, y, z] of c.info.wheels || []) {
      const holder = new T.Group(), spinner = new T.Group(), w = c.wheel.clone();
      w.traverse(n => { if (n.isMesh) n.material = look.get(n.material) || n.material; });
      if (x < 0) w.rotation.y = Math.PI;
      holder.position.set(x, y, z); if (z > 0) holder.rotation.y = steer;
      spinner.rotation.x = spin; spinner.add(w); holder.add(spinner); g.add(holder); holder.userData.wheel = z > 0 ? 'front' : 'back'; spinner.userData.spin = true;
    }
    if (P.beams) for (const x of [-.6, .6]) { const s = new T.SpotLight(0xfff1d8, 1.1, 40 * M, deg(24), .6, 0); s.position.set(x, .7, 2.3); s.target.position.set(x * 1.4, -.2, 16); s.castShadow = false; g.add(s, s.target); }
    if (P.lights !== false) for (const x of [-.6, .6]) { const r = new T.PointLight(0xff1a0a, .5, 3 * M, 2); r.position.set(x, .8, -2.5); g.add(r); }
    g.scale.setScalar(M); return g;
  }
  // what the cars mirror: the world round them, caught each frame from a little above the road where the camera is,
  // so their paint and glass carry the neon, the shop windows and the lamps around them
  World.stageHooks.push(({ B, cam, ground, Rr }) => {
    if (!Rr || !B.props) return;
    const mats = new Set(); B.props.traverse(n => { if (n.isMesh && n.material?.userData?.carEnv) mats.add(n.material); });
    if (!mats.size) return;
    if (!B.carCube) { // eight bits a channel: a pixel some part of the world draws as not-a-number is written as nothing here, where in
      // half floats it was carried into the paint and the glass, and spread by bloom over the whole picture
      B.carCube = new T.WebGLCubeRenderTarget(128, { type: T.UnsignedByteType, colorSpace: T.SRGBColorSpace, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter });
      B.carCam = new T.CubeCamera(.1 * M, 3000 * M, B.carCube); }
    B.carCam.position.set(cam.position.x, ground + 1.1 * M, cam.position.z - 3 * M);
    const hide = [B.wetFx, B.rainFx].filter(Boolean), was = hide.map(h => h.visible); hide.forEach(h => { h.visible = false; });
    for (const m of mats) m.envMap = null;
    B.carCam.update(Rr, B.scene);
    hide.forEach((h, i) => { h.visible = was[i]; });
    for (const m of mats) { m.envMap = B.carCube.texture; m.envMapIntensity = m.name === 'glass' ? 1.4 : 1; }
  });
  World.custom.car = (P, t = 0) => {
    if (P.model !== 'classic') { const real = realCar(P, t); if (real) return real; }
    const g = new T.Group(), paint = mat(P.finish || 'paint', P.color || '#c0392b');
    g.add(new T.Mesh(once('carBody', () => extrude(BODY, 1.84, .06)), paint));
    const glass = new T.Mesh(once('carCabin', () => extrude(CABIN, 1.5, .05)), mat('glass', '#20262c'));
    const roof = new T.Mesh(once('carRoof', () => { const b = new T.BoxGeometry(1.38, .05, .82); b.translate(0, 1.355, -.42); return b; }), paint);
    g.add(glass, roof);
    // lights: white at the front, red at the back
    const head = once('carHead', () => new T.BoxGeometry(.34, .09, .05)), tail = once('carTail', () => new T.BoxGeometry(.4, .08, .04));
    for (const x of [-.62, .62]) {
      const h = new T.Mesh(head, light('#fff4dc', P.lights === false ? 0 : 3)); h.position.set(x, .62, 2.27); g.add(h);
      const r = new T.Mesh(tail, light('#ff1a0c', P.lights === false ? .3 : 3.5)); r.position.set(x, .74, -2.28); g.add(r);
    }
    if (P.beams) for (const x of [-.62, .62]) { const s = new T.SpotLight(0xfff1d8, 1.6, 30 * M, deg(26), .6, 0); s.position.set(x, .62, 2.3); s.target.position.set(x * 1.6, 0, 14); s.castShadow = false; g.add(s, s.target); }
    // wheels: turned by how far it has gone, the front ones steered into the bend
    const dist = travelled(P, t), spin = dist / .34;
    const h0 = World.heading(P, t - .15), h1 = World.heading(P, t + .15);
    let steer = 0; if (h0 != null && h1 != null) { let d = h1 - h0; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; steer = clamp(d * 2.2, -.55, .55); }
    const tyre = once('tyre', () => { const c = new T.CylinderGeometry(.34, .34, .25, 32); c.rotateZ(Math.PI / 2); return c; });
    const rim = once('rim', () => { const c = new T.CylinderGeometry(.22, .22, .26, 24); c.rotateZ(Math.PI / 2); return c; });
    const spoke = once('spoke', () => new T.BoxGeometry(.27, .4, .05));
    for (const [x, z] of [[-.82, 1.36], [.82, 1.36], [-.82, -1.34], [.82, -1.34]]) {
      const w = new T.Group(), wheel = new T.Group(); w.position.set(x, .34, z); if (z > 0) w.rotation.y = steer;
      wheel.add(new T.Mesh(tyre, mat('rubber', '#141414')), new T.Mesh(rim, mat('aluminium')));
      const sp = new T.Mesh(spoke, mat('aluminium')); sp.position.x = Math.sign(x) * .03; wheel.add(sp);
      wheel.rotation.x = spin; w.add(wheel); g.add(w); w.userData.wheel = z > 0 ? 'front' : 'back'; wheel.userData.spin = true;   // for driving it (drive.js)
    }
    g.scale.setScalar(M); return g;
  };

  // ----- a person -----
  const MOVES = [['walk', 'Walk'], ['run', 'Run'], ['idle', 'Stand'], ['wave', 'Wave'], ['dance', 'Dance'], ['sit', 'Sit'],
    ['skate', 'Skate'], ['ollie', 'Ollie'], ['kickflip', 'Kickflip']];
  const SKATE = ['skate', 'ollie', 'kickflip'];
  // a trick's moment, U from 0 to 1 over TRICK seconds: crouch, pop, up in the air, come down, land and roll on.
  // How high the rider is (m), how much the knees bend, and the board's nose up and its flip, at that moment.
  const TRICK = 1.6;
  function trick(u, flip) {
    const air = u > .3 && u < .78 ? Math.sin((u - .3) / .48 * Math.PI) : 0;
    const crouch = u < .3 ? Math.sin(u / .3 * Math.PI / 2) : u > .78 ? Math.sin((1 - u) / .22 * Math.PI / 2) * .8 : .25 + air * .6;
    const nose = u > .26 && u < .45 ? Math.sin((u - .26) / .19 * Math.PI) * 28 : 0;
    const spin = flip && u > .32 && u < .7 ? (u - .32) / .38 * 360 : 0;
    return { air: air * .62, crouch, nose, spin };
  }
  // joint angles (degrees) for a move at phase PH (a step's turn, 0 to 1)
  function pose(move, ph, t) {
    const s = Math.sin(ph * Math.PI * 2), c = Math.cos(ph * Math.PI * 2), q = {};
    if (move === 'walk') Object.assign(q, { thighL: 26 * s, thighR: -26 * s, kneeL: Math.max(0, -s) * 45 + 5, kneeR: Math.max(0, s) * 45 + 5,
      armL: -16 * s, armR: 16 * s, elbowL: 8 + 14 * Math.max(0, -s), elbowR: 8 + 14 * Math.max(0, s), bob: Math.abs(c) * .025, lean: 2, twist: 4 * s, sway: 1.5 * c });
    else if (move === 'run') Object.assign(q, { thighL: 50 * s, thighR: -50 * s, kneeL: Math.max(0, -s) * 95 + 15, kneeR: Math.max(0, s) * 95 + 15,
      armL: -45 * s, armR: 45 * s, elbowL: 85, elbowR: 85, bob: Math.abs(c) * .07, lean: 12 });
    else if (move === 'wave') Object.assign(q, { armR: 0, armRside: 150, elbowR: 25 + 25 * Math.sin(t * 7), armL: 4, elbowL: 8, bob: 0, lean: 0, breathe: t });
    else if (move === 'dance') Object.assign(q, { thighL: 14 * s, thighR: -14 * c, kneeL: 20 + 15 * s, kneeR: 20 - 15 * c, armLside: 70 + 50 * s, armRside: 70 + 50 * c,
      elbowL: 50, elbowR: 50, bob: Math.abs(s) * .06, lean: 0, sway: 10 * Math.sin(ph * Math.PI * 4), twist: 15 * s });
    else if (SKATE.includes(move)) {
      // side-on over the board, knees bent, arms out for balance; a trick crouches, pops and tucks
      const k = move === 'skate' ? .35 + .05 * Math.sin(t * 2.2) : trick(((t / TRICK) % 1 + 1) % 1, move === 'kickflip').crouch;
      Object.assign(q, { thighL: 18 + 50 * k, thighR: 10 + 50 * k, kneeL: 20 + 95 * k, kneeR: 20 + 95 * k, spread: 16,
        armLside: 55 + 15 * Math.sin(t * 1.7), armRside: 45 + 15 * Math.cos(t * 1.3), armL: -10, armR: 20, elbowL: 25, elbowR: 30,
        bob: -.3 * k, lean: 10 + 18 * k, twist: 4 * Math.sin(t * 1.1), sway: 3 * Math.sin(t * 1.9) });
    }
    else if (move === 'sit') Object.assign(q, { thighL: 90, thighR: 90, kneeL: 90, kneeR: 90, armL: 20, armR: 20, elbowL: 40, elbowR: 40, bob: -.45, lean: 0 });
    else Object.assign(q, { armL: 3, armR: -3, elbowL: 6, elbowR: 6, bob: Math.sin(t * 1.6) * .004, lean: 0, sway: Math.sin(t * .7) * 1.5 });
    return q;
  }
  const cap = (r, len) => once(`cap${r}|${len}`, () => { const g = new T.CapsuleGeometry(r, Math.max(.001, len - 2 * r), 6, 12); g.translate(0, -len / 2, 0); return g; });
  // a skateboard, its nose lifted and turned over as the trick TR says
  function makeBoard(o, tr) {
    const board = new T.Group(); board.position.y = .075;
    const deck = once('deck', () => new T.BoxGeometry(.21, .018, .8)), wheelG = once('swheel', () => { const g = new T.CylinderGeometry(.027, .027, .03, 16); g.rotateZ(Math.PI / 2); return g; });
    const flip = new T.Group(); flip.rotation.z = deg(tr.spin); flip.rotation.x = deg(-tr.nose); board.add(flip);
    flip.add(new T.Mesh(deck, mat(o.boardFinish || 'paint', o.board || '#1d2b7a')));
    for (const [x, z] of [[-.08, .27], [.08, .27], [-.08, -.27], [.08, -.27]]) { const w = new T.Mesh(wheelG, mat('plastic', '#f2efe6')); w.position.set(x, -.04, z); flip.add(w); }
    return board;
  }
  // the board under a real-looking person, who stands side-on to it, rising with them in a trick
  function boardFor(P, t) {
    const tr = P.move === 'skate' ? { air: 0, nose: 0, spin: 0 } : trick(((t / TRICK) % 1 + 1) % 1, P.move === 'kickflip');
    const holder = new T.Group(); holder.add(makeBoard(P, tr)); holder.position.y = tr.air;
    holder.rotation.y = deg(90); return holder;
  }
  function person(o, t) {
    const h = clamp(+o.height || 1.75, .5, 3), k = h / 1.75, move = o.move || 'idle';
    // an outfit finish (holo, chrome, glow...) covers them head to toe, bar the shoes
    const suit = o.outfit ? mat(o.outfit, o.outfitColor || undefined) : null;
    const skin = suit || mat('plastic', o.skin || '#c68e6a'), shirt = suit || mat('rubber', o.shirt || '#2f5d8a'), pants = suit || mat('rubber', o.pants || '#2b2b33'), shoes = mat('leatherette', o.shoes || '#1a1a1a');
    const cadence = move === 'run' ? 2.9 : 1.85, ph = o.dist != null ? o.dist / (move === 'run' ? 2.6 : 1.45) : t * cadence / 2 + (o.phase || 0);
    const q = pose(move, ph, t + (o.phase || 0)), root = new T.Group(), hips = new T.Group();
    hips.position.y = .95 + (q.bob || 0); hips.rotation.z = deg(q.sway || 0); hips.rotation.y = deg(q.twist || 0); root.add(hips);
    const torso = new T.Group(); torso.rotation.x = deg(q.lean || 0); hips.add(torso);
    const body = new T.Mesh(once('torso', () => { const g = new T.CapsuleGeometry(.15, .32, 6, 14); g.scale(1.15, 1, .75); g.translate(0, .27, 0); return g; }), shirt); torso.add(body);
    const pelvis = new T.Mesh(once('pelvis', () => { const g = new T.SphereGeometry(.15, 14, 10); g.scale(1.1, .7, .8); return g; }), pants); hips.add(pelvis);
    const head = new T.Mesh(once('head', () => { const g = new T.SphereGeometry(.105, 18, 14); g.scale(.9, 1.1, 1); return g; }), skin); head.position.y = .67; torso.add(head);
    const neck = new T.Mesh(cap(.045, .12), skin); neck.position.y = .58; torso.add(neck);
    if (o.hair !== 'none') { const hair = new T.Mesh(once('hair', () => { const g = new T.SphereGeometry(.11, 16, 10, 0, Math.PI * 2, 0, Math.PI * .55); g.scale(.93, 1.1, 1.04); return g; }), mat('rubber', o.hairColor || '#1c140e')); hair.position.y = .685; torso.add(hair); }
    for (const side of [-1, 1]) {
      const n = side < 0 ? 'L' : 'R';
      const sh = new T.Group(); sh.position.set(side * .2, .5, 0); sh.rotation.x = deg(-(q['arm' + n] || 0)); sh.rotation.z = deg(side * (6 + (q['arm' + n + 'side'] || 0))); torso.add(sh);
      sh.add(new T.Mesh(cap(.048, .3), shirt));
      const el = new T.Group(); el.position.y = -.3; el.rotation.x = deg(-(q['elbow' + n] || 0)); sh.add(el);
      el.add(new T.Mesh(cap(.04, .26), skin));
      const hand = new T.Mesh(once('hand', () => new T.SphereGeometry(.045, 10, 8)), skin); hand.position.y = -.28; el.add(hand);
      const hip = new T.Group(); hip.position.set(side * .095, -.02, 0); hip.rotation.x = deg(-(q['thigh' + n] || 0)); hip.rotation.z = deg(side * (q.spread || 0)); hips.add(hip);
      hip.add(new T.Mesh(cap(.068, .45), pants));
      const kn = new T.Group(); kn.position.y = -.44; kn.rotation.x = deg(q['knee' + n] || 0); hip.add(kn);
      kn.add(new T.Mesh(cap(.055, .44), pants));
      const foot = new T.Mesh(once('foot', () => { const g = new T.BoxGeometry(.1, .07, .25); g.translate(0, 0, .06); return g; }), shoes); foot.position.y = -.45; kn.add(foot);
    }
    if (SKATE.includes(move)) {
      // on a board, the rider side-on to it: in a trick both go up, the board's nose lifting and, in a kickflip,
      // the board turning over under them
      const tr = move === 'skate' ? { air: 0, nose: 0, spin: 0 } : trick(((t / TRICK) % 1 + 1) % 1, move === 'kickflip');
      root.position.y = tr.air;
      root.rotation.y = deg(-80);
      const board = makeBoard(o, tr); board.rotation.y = deg(80); root.add(board);
    }
    root.scale.setScalar(k);
    return root;
  }
  // ----- a real-looking person: a Microsoft Rocketbox avatar (MIT), photographed skin, clothes and hair, rebuilt by tools/make_people_rocketbox.js -----
  // The same moves as the mannequin drive its skeleton: each joint turned about the model's own axes (it faces +Z and
  // its bones stand unturned at rest), then any pose given by hand is laid over that (static/pose.js), so a person can
  // walk on its own and be posed joint by joint, or keyed pose to pose.
  // the photographed people, and the classic ones (MakeHuman's CC0 body, built by tools/make_people.py), whose
  // clothes, skin and hair take any colours
  const BODIES = { man: 'people/man.glb', woman: 'people/woman.glb', classicMan: 'people/classic-man.glb', classicWoman: 'people/classic-woman.glb' };
  // twelve more photographed people, Rocketbox avatars too (MIT), built by tools/make_people_more.py: Man 2 to Man 8
  // and Woman 2 to Woman 6 in the Body menu, and all of them in a crowd set to People (everyone)
  const MORE_MEN = ['01', '03', '05', '06', '08', '10', '12'], MORE_WOMEN = ['01', '04', '05', '08', '10'];
  for (const n of MORE_MEN) BODIES['rb-male-' + n] = `people/rocketbox/male-adult-${n}.glb`;
  for (const n of MORE_WOMEN) BODIES['rb-female-' + n] = `people/rocketbox/female-adult-${n}.glb`;
  const PEOPLE = { m: ['man', ...MORE_MEN.map(n => 'rb-male-' + n)], f: ['woman', ...MORE_WOMEN.map(n => 'rb-female-' + n)] };
  const BODY_CHOICES = [['human', 'Made person (any face)'], ['man', 'Man'], ...MORE_MEN.map((n, i) => ['rb-male-' + n, `Man ${i + 2}`]), ['woman', 'Woman'], ...MORE_WOMEN.map((n, i) => ['rb-female-' + n, `Woman ${i + 2}`]),
    ['classicMan', 'Man (classic)'], ['classicWoman', 'Woman (classic)'], ['mannequin', 'Mannequin']];
  const isPhoto = b => /^(man|woman|rb-|human)/.test(b || 'man');
  const bodyCache = new Map();
  function body(kind) {
    let c = bodyCache.get(kind);
    if (!c) {
      c = {}; bodyCache.set(kind, c); World.pending++;
      new T.GLTFLoader().load(BODIES[kind], gl => {
        liven(gl.scene, !kind.startsWith('classic'));
        c.group = gl.scene; c.tall = new T.Box3().setFromObject(gl.scene).getSize(new T.Vector3()).y || 1.75;
        // how far down and out each arm hangs at rest, to turn the moves' arm angles into turns from it
        const at = n => { const b = gl.scene.getObjectByName(n); return b ? b.getWorldPosition(new T.Vector3()) : null; };
        const sh = at('mixamorigLeftArm'), el = at('mixamorigLeftForeArm');
        c.armRest = sh && el ? Math.atan2(el.x - sh.x, sh.y - el.y) * 180 / Math.PI : 45;
        // the classic bodies stand with their elbows already bent: straighten them by that much
        const fa = at('mixamorigLeftForeArm'), hd = at('mixamorigLeftHand');
        c.elbowRest = kind.startsWith('classic') ? 24 : fa && hd ? Math.atan2(hd.z - fa.z, fa.y - hd.y) * 180 / Math.PI : 0;
        // the photographed people walk on legs reached to their feet; the classic ones keep the simple swing
        c.legs = kind.startsWith('classic') ? null : legsOf(gl.scene);
        World.pending--; World.version++; SceneEd.redraw?.(); if (typeof render === 'function') render();
      }, undefined, () => { c.failed = true; World.pending--; });
    }
    return c.group ? c : null;
  }
  const looks = new Map();
  // a skin colour as a tint over the painted skin (whose own tone is about #c8906e): the same tone leaves it as painted
  const skinTint = hex => { const c = new T.Color(hex), b = new T.Color('#c8906e'); return new T.Color(Math.min(1.6, c.r / b.r), Math.min(1.6, c.g / b.g), Math.min(1.6, c.b / b.b)); };
  // ----- skin, eyes, hair and cloth that read as real -----
  // One photographed map holds skin, clothes, hair and eyes together, so a mask is made from it first: skin by its
  // colour (warm, saturated enough, not too dark), the eyeballs by where they sit on the map, hair by its dark brown.
  // Then light bleeds a little red past the shadow's edge on skin, as it does through flesh; skin gets a faint oily
  // second sheen and fine pores catching the light; the eyes a wet, sharp highlight; hair a soft sheen; cloth the
  // fuzz of fabric at grazing angles.
  const masks = new Map();
  function skinMask(map, head) {
    const key = map.uuid + head; if (masks.has(key)) return masks.get(key);
    const img = map.image, n = 512, cv = document.createElement('canvas'); cv.width = cv.height = n;
    const x = cv.getContext('2d', { willReadFrequently: true });
    let tex = null;
    try {
      x.drawImage(img, 0, 0, n, n);
      const d = x.getImageData(0, 0, n, n), p = d.data;
      const ss = (a, b, v) => { const u = clamp((v - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };
      for (let i = 0; i < p.length; i += 4) {
        const r = p[i] / 255, g = p[i + 1] / 255, b = p[i + 2] / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), sat = mx ? (mx - mn) / mx : 0;
        let hue = 0; if (mx > mn) hue = mx === r ? ((g - b) / (mx - mn)) * 60 : mx === g ? (2 + (b - r) / (mx - mn)) * 60 : (4 + (r - g) / (mx - mn)) * 60; if (hue < 0) hue += 360;
        const warm = hue < 48 || hue > 340 ? 1 : 0;
        const skin = warm * ss(.17, .27, sat) * (1 - ss(.72, .9, sat)) * ss(.42, .58, mx);
        const hair = head ? (1 - ss(.22, .38, mx)) * (hue < 60 || hue > 300 ? 1 : 0) * (p[i + 3] > 0 ? 1 : 0) : 0;
        p[i] = skin * 255; p[i + 1] = 0; p[i + 2] = hair * 255; p[i + 3] = 255;
      }
      x.putImageData(d, 0, 0);
      // soften the edges, so no outline shows where skin meets cloth
      x.filter = 'blur(2px)'; x.drawImage(cv, 0, 0); x.filter = 'none';
      if (head) {
        // the eyeballs: wet, with nothing else of skin about them
        x.globalCompositeOperation = 'source-over';
        const gr = x.createRadialGradient(.28 * n, .05 * n, 0, .28 * n, .05 * n, .075 * n);
        gr.addColorStop(0, 'rgb(0,255,0)'); gr.addColorStop(.8, 'rgb(0,255,0)'); gr.addColorStop(1, 'rgba(0,255,0,0)');
        x.fillStyle = gr; x.beginPath(); x.arc(.28 * n, .05 * n, .075 * n, 0, Math.PI * 2); x.fill();
      }
      tex = new T.CanvasTexture(cv); tex.flipY = map.flipY; tex.channel = map.channel;
    } catch { tex = null; }
    masks.set(key, tex); return tex;
  }
  // fine pores and creases: a tiled normal map of small bumps, for skin seen close
  let poreTex = null;
  function pores() {
    if (poreTex) return poreTex;
    const n = 256, cv = document.createElement('canvas'); cv.width = cv.height = n;
    const x = cv.getContext('2d'), h = new Float32Array(n * n), r = rng(91);
    for (let k = 0; k < 2600; k++) { const cx = r() * n, cy = r() * n, rad = .6 + r() * 1.6, dep = .4 + r() * .6;
      for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) { const d2 = (dx * dx + dy * dy) / (rad * rad); if (d2 > 1) continue;
        const ix = ((Math.round(cx) + dx) % n + n) % n, iy = ((Math.round(cy) + dy) % n + n) % n; h[iy * n + ix] -= dep * (1 - d2); } }
    for (let i = 0; i < h.length; i++) h[i] += (r() - .5) * .25;
    const img = x.createImageData(n, n), at = (i, j) => h[((j + n) % n) * n + ((i + n) % n)];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const dx = at(i + 1, j) - at(i - 1, j), dy = at(i, j + 1) - at(i, j - 1), k = (j * n + i) * 4, s = 1.6;
      const v = new T.Vector3(-dx * s, -dy * s, 1).normalize();
      img.data[k] = (v.x * .5 + .5) * 255; img.data[k + 1] = (v.y * .5 + .5) * 255; img.data[k + 2] = (v.z * .5 + .5) * 255; img.data[k + 3] = 255;
    }
    x.putImageData(img, 0, 0);
    poreTex = new T.CanvasTexture(cv); poreTex.wrapS = poreTex.wrapT = T.RepeatWrapping; poreTex.colorSpace = T.NoColorSpace;
    return poreTex;
  }
  function realSkin(mat, mask) {
    mat.sheen = 1; mat.sheenRoughness = .8; mat.clearcoat = 1;   // turned on here, set per pixel below
    mat.userData.mask = mask;
    mat.onBeforeCompile = sh => {
      sh.uniforms.skinMask = { value: mask }; sh.uniforms.poreMap = { value: pores() };
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
uniform sampler2D skinMask; uniform sampler2D poreMap;
float skinAmt = 0.0, wetAmt = 0.0, hairAmt = 0.0;
// light that has travelled a little way through flesh: red goes furthest, blue least
vec3 skinWrap( float nl ) { vec3 w = vec3( .5, .24, .14 ); vec3 r = clamp( ( vec3( nl ) + w ) / ( 1.0 + w ), 0.0, 1.0 ); return r * r * ( 3.0 - 2.0 * r ) * .55 + r * .45; }`)
        .replace('#include <map_fragment>', `#include <map_fragment>
vec3 smk = texture2D( skinMask, vMapUv ).rgb; skinAmt = smk.r * ( 1.0 - smk.g ); wetAmt = smk.g; hairAmt = smk.b * ( 1.0 - smk.g );`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
roughnessFactor = mix( roughnessFactor, clamp( roughnessFactor, .38, .58 ), skinAmt );
roughnessFactor = mix( roughnessFactor, max( roughnessFactor, .55 ), hairAmt );
roughnessFactor = mix( roughnessFactor, .04, wetAmt );`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{ vec3 pn = texture2D( poreMap, vMapUv * 38.0 ).xyz * 2.0 - 1.0; vec3 t = normalize( cross( normal, vec3( 0.0, 1.0, .001 ) ) ), b = cross( normal, t );
  normal = normalize( mix( normal, normalize( t * pn.x * .35 + b * pn.y * .35 + normal * pn.z ), skinAmt * .6 ) ); }`)
        .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
material.clearcoat = max( skinAmt * .14, wetAmt );
material.clearcoatRoughness = mix( .32, .0, wetAmt );
material.sheenColor = mix( diffuseColor.rgb * .45, diffuseColor.rgb * .9, hairAmt ) * ( 1.0 - skinAmt ) * ( 1.0 - wetAmt );
material.sheenRoughness = mix( .75, .35, hairAmt );`)
        .replace('#include <lights_physical_pars_fragment>', T.ShaderChunk.lights_physical_pars_fragment.replace(
          'reflectedLight.directDiffuse += irradiance *',
          'reflectedLight.directDiffuse += mix( irradiance, skinWrap( dot( geometryNormal, directLight.direction ) ) * directLight.color, skinAmt ) *'));
    };
    mat.customProgramCacheKey = () => 'riptide-skin';
    return mat;
  }
  // ----- rounder bodies -----
  // Each triangle split in four, the new points pushed out onto the curve the normals describe (Phong
  // tessellation), so a shoulder, a jaw or the back of a head is round in profile rather than a few flat facets.
  // The new points take the bones of both ends of their edge, the strongest four of them, so they bend with the body.
  function smoothSkin(geo) {
    if (!geo.index || geo.userData.smoothed) return geo;
    const pos = geo.attributes.position, nor = geo.attributes.normal, idx = geo.index.array;
    if (!nor) return geo;
    const names = Object.keys(geo.attributes), src = {}, out = {};
    for (const k of names) src[k] = geo.attributes[k];
    const n0 = pos.count, mids = new Map(), extra = [];
    const key = (a, b) => a < b ? a * n0 + b : b * n0 + a;
    const tri = [];
    const mid = (a, b) => { const k = key(a, b); let m = mids.get(k); if (m == null) { m = n0 + extra.length; mids.set(k, m); extra.push([a, b]); } return m; };
    for (let i = 0; i < idx.length; i += 3) {
      const a = idx[i], b = idx[i + 1], c = idx[i + 2], ab = mid(a, b), bc = mid(b, c), ca = mid(c, a);
      tri.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
    }
    const total = n0 + extra.length, P = new T.Vector3(), A = new T.Vector3(), B = new T.Vector3(), NA = new T.Vector3(), NB = new T.Vector3(), Q = new T.Vector3();
    for (const k of names) {
      const at = src[k], size = at.itemSize, arr = new at.array.constructor(total * size);
      arr.set(at.array.subarray(0, n0 * size));
      extra.forEach(([a, b], j) => {
        const o = (n0 + j) * size;
        if (k === 'position') {
          A.fromBufferAttribute(pos, a); B.fromBufferAttribute(pos, b); NA.fromBufferAttribute(nor, a); NB.fromBufferAttribute(nor, b);
          P.addVectors(A, B).multiplyScalar(.5);
          // the midpoint pulled onto each end's tangent plane, the two averaged, three quarters of the way
          Q.copy(P).addScaledVector(NA, -P.clone().sub(A).dot(NA)).add(P.clone().addScaledVector(NB, -P.clone().sub(B).dot(NB))).multiplyScalar(.5);
          P.lerp(Q, .75); arr[o] = P.x; arr[o + 1] = P.y; arr[o + 2] = P.z;
        } else if (k === 'normal') {
          NA.fromBufferAttribute(nor, a); NB.fromBufferAttribute(nor, b); NA.add(NB).normalize(); arr[o] = NA.x; arr[o + 1] = NA.y; arr[o + 2] = NA.z;
        } else if (k === 'skinIndex' || k === 'skinWeight') {
          if (k === 'skinWeight') return;   // done with the indices
          const w = new Map(), I = src.skinIndex, W = src.skinWeight;
          for (const v of [a, b]) for (let q = 0; q < 4; q++) { const bi = I.getComponent(v, q), wv = W.getComponent(v, q) * .5; if (wv > 0) w.set(bi, (w.get(bi) || 0) + wv); }
          const top = [...w.entries()].sort((x, y) => y[1] - x[1]).slice(0, 4), sum = top.reduce((s, x) => s + x[1], 0) || 1;
          out.weights = out.weights || new Float32Array(total * 4);
          for (let q = 0; q < 4; q++) { arr[o + q] = top[q] ? top[q][0] : 0; out.weights[(n0 + j) * 4 + q] = top[q] ? top[q][1] / sum : 0; }
        } else for (let q = 0; q < size; q++) arr[o + q] = (at.array[a * size + q] + at.array[b * size + q]) / 2;
      });
      out[k] = new T.BufferAttribute(arr, size, at.normalized);
    }
    if (out.weights) { const W = out.skinWeight; const wa = W.array; for (let i = n0 * 4; i < total * 4; i++) wa[i] = out.weights[i]; }
    const g = new T.BufferGeometry();
    for (const k of names) g.setAttribute(k, out[k]);
    g.setIndex(new T.BufferAttribute(total > 65535 ? new Uint32Array(tri) : new Uint16Array(tri), 1));
    for (const gr of geo.groups) g.addGroup(gr.start * 4, gr.count * 4, gr.materialIndex);
    g.userData.smoothed = true; g.boundingBox = geo.boundingBox; g.boundingSphere = geo.boundingSphere;
    return g;
  }
  // skin that reads as alive: a soft sheen at grazing angles, light that seems to glow through it, wet eyes
  function liven(scene, smooth = false) {
    scene.traverse(n => {
      if (!n.isMesh) return;
      if (smooth && n.isSkinnedMesh) n.geometry = smoothSkin(n.geometry);
      const m = n.material, name = m.name;
      if (name === 'skin') {
        const s = new T.MeshPhysicalMaterial({ name, map: m.map, color: m.color, roughness: .52, metalness: 0, sheen: .6, sheenRoughness: .55,
          sheenColor: new T.Color('#ff9a80'), emissive: new T.Color('#5a1a10'), emissiveIntensity: .12, clearcoat: .08, clearcoatRoughness: .5 });
        n.material = s;
      } else if (['sclera', 'iris', 'limbus', 'pupil'].includes(name)) {
        n.material = new T.MeshPhysicalMaterial({ name, color: m.color, roughness: .2, clearcoat: 1, clearcoatRoughness: .03 });
      } else if (name === 'head' || name === 'body') {
        // a photographed skin and clothes: a little sheen at grazing angles, and light that seems to glow through the face
        // (the head's map carries the scalp's hair too, so nothing here may tint it)
        n.material = new T.MeshPhysicalMaterial({ name, map: m.map, normalMap: m.normalMap, normalScale: new T.Vector2(.8, .8), roughnessMap: m.roughnessMap,
          metalnessMap: m.metalnessMap, roughness: m.roughnessMap ? 1 : .7, metalness: m.metalnessMap ? 1 : 0, specularIntensity: .6 });
        const mask = m.map && skinMask(m.map, name === 'head'); if (mask) realSkin(n.material, mask);
      } else if (name === 'hair' && m.map) {
        // hair cards: cut out by their own alpha, a soft sheen along them
        n.material = new T.MeshPhysicalMaterial({ name, map: m.map, alphaTest: .5, side: T.DoubleSide, roughness: .85, sheen: .2, sheenRoughness: .6, sheenColor: new T.Color('#5a4434') });
      } else if (name === 'hair') {
        n.material = new T.MeshPhysicalMaterial({ name, color: m.color, roughness: .62, sheen: 1, sheenRoughness: .35, sheenColor: new T.Color('#7a6050') });
      }
    });
  }
  // its clothes, skin and hair in the colours given (each set of colours its own materials), or an outfit over it all
  function dress(g, o) {
    const key = o.outfit ? 'outfit:' + o.outfit + (o.outfitColor || '') : [o.skin, o.shirt, o.pants, o.hairColor, o.shoes].join('|');
    let set = looks.get(key);
    if (!set) {
      set = {};
      if (o.outfit) set.all = mat(o.outfit, o.outfitColor || undefined);
      looks.set(key, set);
    }
    const tint = { top: o.shirt, pants: o.pants, hair: o.hairColor, shoes: o.shoes, skin: o.skin };
    g.traverse(n => {
      if (!n.isMesh) return;
      if (set.all && !['sclera', 'iris', 'pupil'].includes(n.material.name)) { n.material = set.all; return; }
      const want = tint[n.material.name];
      // a person photographed in their own clothes and hair keeps them
      if (!want || n.material.map && n.material.name !== 'skin') return;
      const k = n.material.name + want;
      if (!set[k]) { set[k] = n.material.clone(); set[k].color = n.material.name === 'skin' ? skinTint(want) : new T.Color(want); }
      n.material = set[k];
    });
  }
  // ----- how the photographed people walk, run and stand -----
  // Worked out from the ground up: where each foot is (planted while it bears weight, so it never slides, then
  // lifted, swung forward and set down heel first), the hips over them (rising and falling, swaying over the leg that
  // bears weight, the pelvis turning with the stride and dropping on the side that swings), and each leg reached to
  // its foot (two bones, the knee bending forward). Above: the shoulders turn against the hips, the arms swing a beat
  // behind the opposite leg, the head stays level and looks ahead, the fingers rest half curled. Standing, the weight
  // shifts from one leg to the other now and then, the chest rises with each breath, the eyes and head wander a little.
  const FINGERS = ['Index', 'Middle', 'Ring', 'Pinky'];
  const fract = x => x - Math.floor(x), smooth = x => x * x * (3 - 2 * x), TAU = Math.PI * 2;
  // a smooth wander for idle movement: a few slow sines, the same for the same seed
  const wander = (t, s) => Math.sin(t * .31 + s) * .5 + Math.sin(t * .17 + s * 2.3) * .35 + Math.sin(t * .53 + s * 4.1) * .15;
  // what someone standing does now and then: held at one value, then moved to another within EASE seconds, each spell
  // about EVERY seconds long but never the same (the same for the same seed at the same time)
  const spell = (t, s, every, ease) => { const h = i => { const e = Math.sin((i + s * 17.3) * 91.7 + s) * 43758.5453; return e - Math.floor(e); }, at = i => (i + .7 * h(i + .5)) * every; let i = Math.floor(t / every); if (t < at(i)) i--; const v = k => h(k) * 2 - 1, u = clamp((t - at(i)) / ease, 0, 1); return mix(v(i - 1), v(i), u * u * u * (u * (6 * u - 15) + 10)); };
  // the legs' measurements, taken from the body at rest
  function legsOf(scene) {
    const at = n => { const b = scene.getObjectByName('mixamorig' + n); return b ? b.getWorldPosition(new T.Vector3()) : null; };
    const hips = at('Hips'), up = at('LeftUpLeg'), knee = at('LeftLeg'), foot = at('LeftFoot'), toe = at('LeftToeBase');
    if (!hips || !up || !knee || !foot || !toe) return null;
    return { hipsY: hips.y, hipX: Math.abs(up.x - hips.x), hipDY: up.y - hips.y, hipDZ: up.z - hips.z, thigh: up.distanceTo(knee), shin: knee.distanceTo(foot),
      ankleY: foot.y, toeZ: toe.z - foot.z, toeY: toe.y - foot.y, footZ: foot.z - up.z };
  }
  // how far one cycle (two steps) carries a body with these legs: at a normal walk or run, or, given its speed in
  // metres a second, as far as people's strides really reach at that speed (longer as they go faster, a walk's less
  // than a run's: about 1.1 m a cycle at a stroll, 1.5 m at a walk, 2.2 m at a jog, 3.7 m at a sprint, for 1.75 m)
  const strideOf = (L, run, v) => {
    if (v == null) return (run ? 2.8 : 1.5) * L.hipsY;
    const k = L.hipsY / .896, w = 1.43 * Math.pow(Math.max(.15, v) / 1.35, .55), r = 2.5 * Math.pow(Math.max(.5, v) / 3.5, .65);
    return Math.max(.3, (w + ((+run || 0)) * (r - w))) * k;
  };
  const mix = (a, b, f) => a + (b - a) * f;
  // How the gait changes with speed: GP is {r: 0 walking to 1 running (a blend between), v: metres a second, S: the
  // cycle's length, still: 0 going to 1 standing (the feet easing in under the body), accel: m/s² (leaning into
  // it), bank: degrees (leaning into a bend)}. A plain true or false is a normal run or walk.
  function gaitNums(L, gp) {
    if (typeof gp !== 'object' || !gp) { const run = !!gp; gp = { r: run ? 1 : 0, v: run ? 3.5 : 1.35 }; }
    const r = clamp(+gp.r || 0, 0, 1), v = Math.max(0, +gp.v || 0), S = +gp.S || strideOf(L, r, v || (r ? 3.5 : 1.35));
    const wv = clamp(v, .3, 2.6), rv = clamp(v, 1.5, 10);
    return { r, v, S, still: clamp(+gp.still || 0, 0, 1), accel: +gp.accel || 0, bank: +gp.bank || 0,
      duty: mix(clamp(.6 - .045 * (wv - 1.35), .56, .66), clamp(.34 - .022 * (rv - 3.5), .22, .42), r),
      land: mix(.375, .38, r),
      bob: mix(.0170 * clamp(S / 1.43, .4, 1.4), .03 * clamp(Math.sqrt(rv / 3.5), .8, 1.3), r),
      shift: mix(.028 * clamp(Math.sqrt(1.35 / Math.max(.4, wv)), .8, 1.5), .012, r),
      turn: mix(6 * clamp(S / 1.43, .6, 1.4), 9 * clamp(Math.sqrt(rv / 3.5), .8, 1.3), r), drop: mix(4.5, 3, r),
      lean: mix(clamp(2.5 + (wv - 1.35) * 3, 0, 6), clamp(9 * Math.sqrt(rv / 3.5), 6, 14), r),
      arms: mix(clamp(14 * Math.pow(wv / 1.35, .8), 5, 28), clamp(34 * Math.pow(rv / 3.5, .4), 26, 48), r),
      elbow: mix(9 + Math.max(0, wv - 1.5) * 35, clamp(82 + (rv - 3.5) * 2, 75, 96), r),
      narrow: mix(0, .035, r), armLag: mix(.06, .03, r) };
  }
  // One leg through one cycle, as people's joints are measured on a treadmill: how far the thigh is ahead of straight
  // down, how far the knee is bent and how far the toes point up, in degrees, at parts of the cycle from one landing to
  // the next (the foot leaves the ground at OFF).
  const LEG = {
    walk: { off: .615, thigh: [[0, 23], [.08, 21], [.2, 9], [.3, 0], [.4, -10], [.5, -18], [.55, -17], [.62, -8], [.7, 9], [.78, 21], [.86, 26.5], [.94, 25]], knee: [[0, 5], [.06, 12], [.14, 18], [.22, 15], [.32, 8], [.4, 5], [.48, 9], [.55, 23], [.62, 41], [.68, 55], [.73, 61], [.79, 54], [.86, 33], [.93, 10], [.97, 3]],
      foot: [[0, 20], [.04, 9], [.08, 1], [.11, 0], [.3, 0], [.38, -2.5], [.45, -10], [.52, -25], [.58, -47], [.63, -66], [.67, -70], [.73, -55], [.8, -24], [.87, -1], [.94, 15]] },
    run: { off: .35, thigh: [[0, 33], [.06, 33], [.15, 22], [.25, 3], [.33, -15], [.38, -21], [.45, -18], [.55, 5], [.65, 30], [.75, 45], [.82, 47], [.92, 38]], knee: [[0, 14], [.07, 30], [.14, 41], [.2, 40], [.3, 24], [.36, 17], [.42, 30], [.52, 73], [.62, 101], [.68, 103], [.78, 80], [.88, 38], [.95, 15]],
      foot: [[0, 8], [.04, 0], [.17, 0], [.24, -14], [.31, -42], [.36, -64], [.44, -86], [.55, -103], [.64, -97], [.74, -62], [.84, -24], [.93, 3]] } };
  // a smooth line round the cycle through those points, never past them
  const round = (l, x) => { const n = l.length; x = fract(x); let i = n - 1; for (let k = 0; k < n; k++) if (l[k][0] <= x) i = k; const at = k => [l[(k + n) % n][0] + Math.floor(k / n), l[(k + n) % n][1]], [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)], h = c[0] - b[0], t = (x < b[0] ? x + 1 - b[0] : x - b[0]) / h;
    const s0 = (b[1] - a[1]) / (b[0] - a[0]), s1 = (c[1] - b[1]) / h, s2 = (d[1] - c[1]) / (d[0] - c[0]), m = (p, q) => p * q <= 0 ? 0 : 2 * p * q / (p + q), m0 = m(s0, s1) * h, m1 = m(s1, s2) * h, t2 = t * t, t3 = t2 * t; return (2 * t3 - 3 * t2 + 1) * b[1] + (t3 - 2 * t2 + t) * m0 + (3 * t2 - 2 * t3) * c[1] + (t3 - t2) * m1; };
  // where an ankle is at part U of the cycle, for one of the two gaits: over a planted foot that rolls from heel to
  // toe, then swung through as the thigh and knee carry it
  function step(L, G, gait, u, H) {
    const C = LEG[gait], duty = G.duty, S = G.S, big = clamp(S / L.hipsY / (gait === 'run' ? 2.8 : 1.6), .25, 1.35), z0 = S * duty * G.land, part = q => q < duty ? q / duty * C.off : C.off + (q - duty) / (1 - duty) * (1 - C.off);
    const pitchAt = q => { const a = round(C.foot, part(q)); return a * mix(.35, 1, Math.min(1, big)); };
    const down = q => { const a = pitchAt(q), r = a * Math.PI / 180, z = z0 - S * q, heel = .05 * L.hipsY / .896; if (a >= 0) return [z - heel + heel * Math.cos(r) - L.ankleY * Math.sin(r), heel * Math.sin(r) + L.ankleY * Math.cos(r)];
      const h = L.ankleY - Math.max(0, L.ankleY + L.toeY), tz = L.toeZ; return [z + tz - tz * Math.cos(r) - h * Math.sin(r), L.ankleY - h + h * Math.cos(r) - tz * Math.sin(r)]; };
    if (u < duty) { const [z, y] = down(u), a = pitchAt(u); return { z, y, pitch: a, toe: a < 0 ? Math.min(58, -a) : 0 }; }
    const swing = q => { const x = part(q), th = round(C.thigh, x) * big * Math.PI / 180, kn = round(C.knee, x) * mix(.45, 1, Math.min(1, big)) * Math.PI / 180; return [L.thigh * Math.sin(th) + L.shin * Math.sin(th - kn), H - L.thigh * Math.cos(th) - L.shin * Math.cos(th - kn)]; };
    const q = (u - duty) / (1 - duty), k = q * q * (3 - 2 * q), [z, y] = swing(u), a0 = swing(duty), b0 = down(duty - 1e-6), a1 = swing(1 - 1e-6), b1 = down(0), a = pitchAt(u), clear = L.ankleY + Math.max(0, -Math.sin(a * Math.PI / 180) * L.toeZ) + .012 * Math.sin(Math.PI * q);
    return { z: z + mix(b0[0] - a0[0], b1[0] - a1[0], k), y: Math.max(clear, y + mix(b0[1] - a0[1], b1[1] - a1[1], k)), pitch: a, toe: q < .3 ? 58 * Math.min(1, big) * (1 - q / .3) ** 2 : 14 * smooth(clamp((q - .6) / .4, 0, 1)) };
  }
  // the hips and both feet at phase PH (cycles of two steps) for a walk or run, in the body's own space (metres, +Z ahead)
  // WAY is how this one walks: no two people's steps, arms and bounce are alike, nor any two steps of one person's
  function stride(L, gp, ph, way) {
    const G = gaitNums(L, gp), S = G.S, duty = G.duty, feet = {}; way ||= { bounce: 1, arms: 1, sway: 1, turn: 1, wide: 0, one: 0, step: () => 0 };
    // the hips: highest over a planted foot when walking, lowest when running (the knee taking the landing)
    const mid = duty / 2, w = TAU * 2 * (ph - mid + .012 * (1 - G.r));
    // (a walk's hips stay nearly as high as standing over the planted foot, lower as the steps get longer)
    const q = clamp(S / L.hipsY / 1.6, .3, 1.6), bob = mix(G.bob * way.bounce * Math.cos(w) - (.0095 + .010 * q ** 1.5) * L.hipsY / .896, -G.bob * way.bounce * Math.cos(w) - .045, G.r);
    const H = L.hipsY + L.hipDY + bob;
    for (const [s, off] of [['L', 0], ['R', .5]]) {
      const u = fract(ph + off), n = Math.floor(ph + off), a = G.r < 1 ? step(L, G, 'walk', u, H) : null, b = G.r > 0 ? step(L, G, 'run', u, H) : null, f = {}; for (const k of ['z', 'y', 'pitch', 'toe']) f[k] = a && b ? mix(a[k], b[k], G.r) : (a || b)[k];
      // (where this step lands across, eased to from the last one in the air)
      const k = smooth(clamp((u - duty) / (1 - duty), 0, 1)), lands = i => .012 * way.step(i * 2 + (off ? 1 : 0)), across = mix(lands(n), lands(n + 1), k) + (s === 'L' ? 1 : -1) * way.wide;
      feet[s] = { ...f, x: (s === 'L' ? -G.narrow : G.narrow) + across, down: u < duty, near: true, slack: u < duty ? 0 : .16 * (1 - smooth(clamp(((u - duty) / (1 - duty) - .55) / .45, 0, 1))) + (u - duty < .25 * (1 - duty) ? .1 : 0) };
    }
    const side = Math.cos(TAU * (ph - mid)), dropped = Math.cos(TAU * (ph - mix(.19, mid, G.r)));        // + over the left foot, - over the right
    // leaning into a speed-up (forward) or a slow-down (back), a little
    const lean = G.lean + clamp(Math.atan(G.accel / 9.81) * 180 / Math.PI * .7, -6, 10), vary = 1 + .07 * mix(way.step(Math.floor(ph) + 40), way.step(Math.floor(ph) + 41), smooth(fract(ph)));
    return { feet, bob, shift: side * G.shift * way.sway, turn: -Math.cos(TAU * ph) * G.turn * way.turn, drop: dropped * G.drop * way.sway, lean, bank: clamp(G.bank, -18, 18),
      arms: G.arms * way.arms * vary, elbow: G.elbow, swing: Math.cos(TAU * (ph - G.armLag)), swing2: Math.cos(TAU * (ph - G.armLag - .07)), run: G.r, still: G.still, one: way.one };
  }
  // a leg reached from its hip joint to its ankle: [thigh forward, thigh out, knee bend] in degrees
  function reach(L, d) {
    const len = Math.min(d.length(), (L.thigh + L.shin) * .9995), a = L.thigh, b = L.shin;
    const out = Math.asin(clamp(d.x / Math.max(1e-6, d.length()), -1, 1));
    const fwd = Math.atan2(d.z, -d.y);
    const alpha = Math.acos(clamp((a * a + len * len - b * b) / (2 * a * len), -1, 1));
    const knee = Math.PI - Math.acos(clamp((a * a + b * b - len * len) / (2 * a * b), -1, 1));
    return [(fwd + alpha) * 180 / Math.PI, out * 180 / Math.PI, knee * 180 / Math.PI];
  }
  const q4 = (x, y, z, order = 'XYZ') => new T.Quaternion().setFromEuler(new T.Euler(deg(x), deg(y), deg(z), order));
  // how this one walks, from who they are
  const ways = new Map();
  function wayOf(g, o) { const W = g.userData.human?.W; if (!W) return null; const id = (+W.seed || 0) + '|' + (+W.fem || 0), have = ways.get(id); if (have) return have;
    const d = Human.dice((+W.seed || 0) * 113 + 29), n = () => clamp(d.g(), -1.7, 1.7), f = clamp(+W.fem || 0, -1, 1), salt = Math.floor(d.u() * 1e6), way = { bounce: 1 + .16 * n(), arms: 1 + .24 * n(), sway: 1 + .16 * n() + .16 * f, turn: 1 + .16 * n() + .10 * f, wide: .010 * n() - .008 * f, one: .16 * n(), out: 6 + 2.6 * n() - 1.5 * f, elbow: 5 * n(), step: i => { const e = Math.sin((i + salt) * 127.1) * 43758.5453; return (e - Math.floor(e)) * 2 - 1; } }; ways.set(id, way); return way; }
  // drive the skeleton of G for MOVE at phase PH (walk and run) or time T (standing); false for any other move.
  // From a person's directions, O.gp sets how fast they go, how far from a walk to a run and how still they are
  // (see gaitNums); O.look turns the head [left, up] in degrees; a crouch (O.act) bends the knees.
  function gait(g, c, o, move, ph, t) {
    const L = c.legs; if (!L || !['walk', 'run', 'idle'].includes(move)) return false;
    const bone = n => g.getObjectByName('mixamorig' + n), seed = (+o.phase || 0) * 7.3;
    const set = (n, q) => { const b = bone(n); if (b) b.quaternion.copy(q); };
    // standing: the weight on one leg, then after a while the other: the hips over it, the other knee eased
    // (a made person stands as people do: further over the one leg, the other foot out and ahead, shoulders tipped back
    // against the hips, no two arms the same)
    const made = g.userData.human ? 1 : 0, own = made ? Math.sin(((+g.userData.human.W?.seed || 0) + 1) * 12.9898) : 0, own2 = made ? Math.sin(((+g.userData.human.W?.seed || 0) + 1) * 4.1414 + 1) : 0, w = made ? clamp(spell(t, seed + own * 5 + 1, 7.5, 1.3) * 2.6, -1, 1) * (.86 + .14 * Math.sin(t * .7 + seed)) + .05 * wander(t * 3, seed + 5) : clamp(Math.sin(t * .23 + seed + own * 2.4) * 1.6, -1, 1), free = s => made * clamp(-w * s, 0, 1), breathe = Math.sin(t * 1.55 + seed);
    const idle = { feet: { L: { z: .03 + free(1) * .085, y: L.ankleY, pitch: 0, toe: 0, x: .02 + free(1) * .045 }, R: { z: -.02 + free(-1) * .11, y: L.ankleY, pitch: 0, toe: 0, x: -.02 - free(-1) * .045 } },
      bob: -.012 - Math.abs(w) * .008 + breathe * .002, shift: w * (.03 + made * .022), turn: w * (2.5 + made * 4.5) + wander(t, seed) * 1.5, drop: -w * (3.5 + made * 2.8), lean: .5 + 1.2 * own2,
      arms: 0, elbow: 10, swing: 0, swing2: 0, run: 0, bank: 0, breathe, idle: w, still: 1 };
    let st;
    if (move === 'idle' && !o.gp) st = idle;
    else {
      st = stride(L, o.gp || move === 'run', ph, wayOf(g, o));
      // slowing to a stop: the feet ease in under the body, the arms settle, the weight starts to shift
      const k = st.still;
      if (k > 0) {
        const m = (a, b) => a + (b - a) * k;
        for (const s of ['L', 'R']) { const f = st.feet[s], i = idle.feet[s]; st.feet[s] = { z: m(f.z, i.z), y: m(f.y, i.y), pitch: m(f.pitch, i.pitch), toe: m(f.toe, i.toe), x: m(f.x, i.x) }; }
        for (const key of ['bob', 'shift', 'turn', 'drop', 'lean', 'arms', 'elbow', 'swing', 'swing2', 'bank', 'run']) st[key] = m(st[key], idle[key]);
        st.breathe = breathe * k; st.idle = w * k;
      }
    }
    // crouching (or flinching): the hips down, the knees bent, the feet a little wider, leaning over them
    const cr = clamp(o.act ? (GESTURES[o.act.name]?.crouch || 0) * (+o.act.w || 0) : 0, 0, 1);
    if (cr) { st.bob -= .36 * cr * L.hipsY / .896; st.lean += 26 * cr; st.feet.L.x += .05 * cr; st.feet.R.x -= .05 * cr; st.feet.L.z += .05 * cr; st.feet.R.z -= .02 * cr; }
    // never so high that a foot on the ground can't reach it: the hips settle as the steps open out (a soft limit, so
    // they ease down rather than stop dead)
    {
      const hq0 = q4(0, st.turn, st.drop - (st.bank || 0), 'YXZ'), R = (L.thigh + L.shin) * .996;
      let top = Infinity;
      for (const [s, side] of [['L', 1], ['R', -1]]) {
        const f = st.feet[s]; if (f.near === false) continue;
        const off = new T.Vector3(side * L.hipX, L.hipDY, L.hipDZ).applyQuaternion(hq0);
        const dx = side * L.hipX + (f.x || 0) - (st.shift + off.x), dz = f.z + L.footZ - off.z, h2 = R * R - dx * dx - dz * dz;
        if (h2 > 0) top = Math.min(top, f.y + Math.sqrt(h2) - L.hipsY - off.y + Math.max(0, -(f.pitch || 0)) * .003 * (1 - (st.still || 0)) + (f.slack || 0) * (1 - (st.still || 0)));
      }
      if (isFinite(top)) { const k = .006; st.bob = -k * Math.log(Math.exp(-st.bob / k) + Math.exp(-top / k)); }
    }
    // the hips (leaning into a bend rolls the whole body over the feet)
    const hips = bone('Hips');
    if (hips) {
      hips.position.y += st.bob; hips.position.x += st.shift;
      hips.quaternion.copy(q4(0, st.turn, st.drop - (st.bank || 0), 'YXZ'));
    }
    const hq = hips ? hips.quaternion.clone() : new T.Quaternion(), inv = hq.clone().invert();
    const hipsAt = new T.Vector3(st.shift, L.hipsY + st.bob, 0);
    for (const [s, n, side] of [['L', 'Left', 1], ['R', 'Right', -1]]) {
      const f = st.feet[s];
      const joint = hipsAt.clone().add(new T.Vector3(side * L.hipX, L.hipDY, L.hipDZ).applyQuaternion(hq));
      const target = new T.Vector3(side * L.hipX + (f.x || 0) + side * .01 * (1 - (st.still || 0)), f.y, f.z + L.footZ);
      // a foot rolling up onto its toes behind: if the leg can't reach the ankle, the heel rises further, the toes
      // staying on the ground
      let pitch = f.pitch, toes = f.toe;
      if (f.down && pitch < -1 && target.distanceTo(joint) > (L.thigh + L.shin) * .999) {
        const R = (L.thigh + L.shin) * .999, p0 = deg(pitch), tz = target.z + L.toeZ * Math.cos(p0), ty = target.y - L.toeZ * Math.sin(-p0);
        const at = p => new T.Vector3(target.x, ty + L.toeZ * Math.sin(-p), tz - L.toeZ * Math.cos(p));
        let lo = p0, hi = deg(-75);
        if (at(hi).distanceTo(joint) <= R) {
          for (let i = 0; i < 14; i++) { const m = (lo + hi) / 2; if (at(m).distanceTo(joint) > R) lo = m; else hi = m; }
          target.copy(at(hi)); pitch = hi * 180 / Math.PI; toes = Math.max(toes, -pitch * .85);
        }
      }
      const d = target.sub(joint).applyQuaternion(inv);
      const [fwd, out, knee] = reach(L, d);
      set(n + 'UpLeg', q4(-fwd, 0, out * 1));
      set(n + 'Leg', q4(knee, 0, 0));
      // the foot: level with the ground (or as pitched), whatever the leg above it did
      const above = -fwd + knee;
      set(n + 'Foot', q4(-pitch - above, side * made * mix(made ? wayOf(g, o).out : 0, 7 + 11 * free(side), st.still || 0), -out * .6));
      set(n + 'ToeBase', q4(-toes, 0, 0));
    }
    // the spine turns back against the hips, so the shoulders swing the other way; the chest breathes
    const twist = -st.turn * 1.9, br = st.breathe || 0, still = st.still || 0, rn = st.run || 0, tip = made * still * .45;
    set('Spine', q4(st.lean * .5, twist * .3, -st.drop * (.5 + tip * .3)));
    set('Spine1', q4(st.lean * .3 - br * .6, twist * .35, -st.drop * (.3 + tip * .4)));
    set('Spine2', q4(st.lean * .2 - br * .8, twist * .35, -st.drop * (.2 + tip * .3)));
    // the head level and looking ahead, whatever the body under it does; a little wander when still; turned to
    // look where the directions say
    const lk = o.look || [0, 0], idly = made ? (o.eyes && o.eyes !== 'ahead' || o.look ? .3 : 1) : 0, look = (made ? spell(t, seed + 3, 3.4, .5) ** 3 * 34 * idly + wander(t * 1.9, seed + 3) * 2.2 : wander(t * 1.4, seed + 3) * 9) * still + clamp(+lk[0] || 0, -75, 75), nod = (made ? spell(t, seed + 9, 4.3, .6) * 5 * idly + wander(t * 2.3, seed + 9) * 1.1 : wander(t * 1.1, seed + 9) * 3) * still;
    const up = clamp(+lk[1] || 0, -35, 35), under = st.turn + twist;
    set('Neck', q4(-st.lean * .6 + br * .4 - up * .4, (-under + look) * .45 + own2 * 3.5 * still, st.drop * (.25 * (1 - made) + tip * .5) + own * 1.8 * still * made));
    set('Head', q4(-st.lean * .4 + nod + br * .5 - up * .6, (-under + look) * .55 + own2 * 4.5 * still, st.drop * (.25 * (1 - made) + tip * .4) + own * 3.2 * still * made));
    // the eyes lead a turn of the head
    const eye = clamp((+lk[0] || 0) * .25, -14, 14), eyeUp = clamp(up * .2, -8, 8);
    if (eye || eyeUp) for (const n of ['LeftEye', 'RightEye']) { const b = bone(n); if (b) b.quaternion.copy(q4(-eyeUp, eye, 0, 'YXZ')); }
    // the arms: hanging a little forward and out, swinging against the legs, the elbows easing as they come forward
    for (const [s, n, side] of [['L', 'Left', 1], ['R', 'Right', -1]]) {
      const sw = st.swing * side * -1;                    // the left arm comes forward as the right leg does
      const own1 = 1 + side * (st.one || 0) * (1 - still), fwd = st.arms * own1 * sw + mix(mix(-st.arms * .38, -4, rn), 2, still) + (made ? spell(t, seed + side * 2.7 + 6, 6.1, 1.2) * 5 + wander(t * 1.6, seed + side) * 1.2 : wander(t * .8, seed + side) * 1.5) * still + made * still * (side * own * 5 - free(side) * 2);
      const outA = 7 + made * still * 3 + 6 * rn + (st.idle ? Math.max(0, st.idle * side) * 1.5 + Math.max(0, -st.idle * side) * 7 * made : 0) + Math.abs(sw) * mix(1, 3, rn);
      set(n + 'Shoulder', q4(-sw * mix(2.5, 4, rn), 0, side * (br * .8 - made * still * (2.2 + 1.4 * own2 * side))));
      set(n + 'Arm', q4(-fwd, side * -6, side * (outA - c.armRest)));
      const elbow = st.elbow + (made ? (1 + spell(t, seed + side * 3.9 + 8, 6.9, 1.1)) * 5 * still : 0) + (1 - still) * (1 - rn) * (7 + (made ? wayOf(g, o).elbow : 0) + st.arms * .42 * (1 + st.swing2 * -side)) + Math.max(0, fwd) * mix(.4, .35, rn) + (4 + br) * still + made * still * (5 + 8 * side * own + 9 * free(side));
      set(n + 'ForeArm', q4(0, side * -elbow * .1, 0).multiply(q4(-(elbow - c.elbowRest), 0, 0)));
      // the hand turned in a little, the wrist easing with the swing
      set(n + 'Hand', q4(-4 - sw * mix(6, 4, rn) + made * still * own * side * 5, side * (-10 - made * still * (6 + 5 * own * side)), side * 4));
      // fingers half curled and spread a touch, the little finger most; the thumb across a little
      FINGERS.forEach((f, i) => {
        // (a made hand at rest: the forefinger nearly straight, each finger after it further in, bent most at the middle joint)
        const at = made * (1 - rn), curl = mix(mix(16, 38, rn) + i * 5, 13 + i * 7 + 5 * own * side + 3 * Math.sin(i * 2.1 + own * 9 + side), at), k1 = mix(.7, .62, at), k3 = mix(.7, .55, at);
        set(`${n}Hand${f}1`, q4(0, 0, -side * curl * k1).multiply(q4((i - 1.5) * mix(3, 1.6, at), 0, 0)));
        set(`${n}Hand${f}2`, q4(0, 0, -side * curl * mix(1, 1.25, at)));
        set(`${n}Hand${f}3`, q4(0, 0, -side * curl * k3));
      });
      set(`${n}HandThumb1`, q4(10 * made, side * (10 - 8 * made), -side * (6 + 16 * made))); set(`${n}HandThumb2`, q4(0, 0, -side * (10 + 6 * made))); set(`${n}HandThumb3`, q4(0, 0, -side * (12 + 10 * made)));
    }
    return true;
  }

  // ----- gestures: where the hands go, and the arms reaching there -----
  // A gesture says, U seconds into it (of DUR), where each hand goes: metres from the middle of the chest, as if
  // standing square, x out to that hand's own side, y up, z ahead (so one list serves both hands, mirrored); which
  // way its elbow points (pole); how the wrist turns (degrees), the forearm twists (+ palm up) and the fingers curl
  // (0 relaxed to 1 a fist, below 0 straighter, about flat at -0.25; the index and thumb on their own if given, or each
  // finger from index to little as "fingers": [4 curls], and
  // thumbBase turning the thumb's root itself). Or aim = {fingers, palm} says which way the fingers point and the palm
  // faces, mirrored as "at" is, and the forearm rolls and the wrist bends to suit. It can also turn the head and
  // spine, lift the shoulders, crouch and hold a phone. The arms reach there with two bones, the elbow bending in the plane the pole
  // gives, laid over whatever the body is doing (walking, standing) by its weight.
  const sn = (u, hz, p = 0) => Math.sin(u * TAU * hz + p);
  const env = (u, dur, a = .35, b = .35) => clamp(Math.min(u / a, (dur - u) / b), 0, 1);
  const lead = (u, s) => { const x = clamp(.5 + .8 * Math.sin(u * 1.25 + s), 0, 1); return x * x * (3 - 2 * x); };     // which hand is doing the talking: first one, then the other
  const beat = (u, s) => wander(u * 2.2, s) * 1.4;     // a smooth wander, about -1 to 1
  const GESTURES = {
    wave: { label: 'Wave', len: 2.4, R: u => ({ at: [.27 + .06 * sn(u, 2.1), .42, .1], pole: [1, -1.3, -.3], wrist: [0, 0, 18 * sn(u, 2.1, .6)], twist: 70, curl: .08, thumb: .15 }),
      head: u => [-3, 0, 4] },
    point: { label: 'Point', len: 2, R: () => ({ at: [.19, .13, .56], pole: [.6, -1, -.2], curl: .95, index: 0, thumb: .8, twist: -10 }), head: () => [0, -4, 0] },
    // palms flat together in front of the chest, fingers forward and up, thumbs up beside them; between claps the
    // hands open a little like a book, a touch higher
    clap: { label: 'Clap', len: 2.5, both: u => {
      const c = ((1 + Math.cos(u * TAU * 2.6)) / 2) ** .7, a = deg(12 * c), r = deg(-10);
      return { at: [.021 + .045 * c, -.15 + .015 * c, .27], pole: [1, -1, -.3], curl: -.25, thumb: 0, thumbBase: [0, 35, 35],
        aim: { fingers: [.87 * Math.sin(a), .5, .87 * Math.cos(a)], palm: [-Math.cos(a) * Math.cos(r), Math.sin(r), Math.sin(a) * Math.cos(r)] } };
    }, head: u => [-4, 0, 0] },
    talk: { label: 'Talk with the hands', len: 3, L: (u, s) => { const k = lead(u, s + 2.2); return { at: [.21 - .02 * k + .05 * beat(u, s), -.31 + .13 * k + .04 * beat(u, s + 2), .25 + .02 * k + .04 * beat(u, s + 4)], pole: [1, -1, -.6], curl: .36 - .14 * k + .12 * beat(u, s + 6), twist: 15 + 45 * k + 22 * beat(u, s + 8), wrist: [-4 - 10 * k, 0, 6 * beat(u, s + 3)] }; },
      R: (u, s) => { const k = 1 - lead(u, s + 2.2); return { at: [.20 - .02 * k + .06 * beat(u, s + 1), -.31 + .16 * k + .05 * beat(u, s + 3), .25 + .03 * k + .04 * beat(u, s + 5)], pole: [1, -1, -.6], curl: .36 - .14 * k + .12 * beat(u, s + 7), twist: 15 + 45 * k + 22 * beat(u, s + 9), wrist: [-4 - 10 * k, 0, 6 * beat(u, s + 4)] }; },
      head: (u, s) => [3 * beat(u * 1.6, s + 11), 6 * beat(u * .7, s + 12), 3 * beat(u * .9, s + 13)] },
    shrug: { label: 'Shrug', len: 1.5, both: (u, s, dur) => { const e = Math.sin(Math.PI * clamp(u / dur, 0, 1)) ** .6; return { at: [.28, -.29 + .05 * e, .2], pole: [.5, -1, -.6], curl: .05, thumb: .05, twist: 95, wrist: [-15, 0, 0] }; },
      shrug: (u, s, dur) => 16 * Math.sin(Math.PI * clamp(u / dur, 0, 1)) ** .6, head: (u, s, dur) => [0, 0, 9 * Math.sin(Math.PI * clamp(u / dur, 0, 1))], spine: (u, s, dur) => [-3 * Math.sin(Math.PI * clamp(u / dur, 0, 1)), 0, 0] },
    nod: { label: 'Nod', len: 1.4, head: u => [9 * (1 - Math.cos(u * TAU * 1.7)) / 2, 0, 0], arms: false },
    shake: { label: 'Shake the head', len: 1.6, head: (u, s, dur) => [2, 16 * sn(u, 2) * env(u, dur, .15, .3), 0], arms: false },
    lookaround: { label: 'Look around', len: 4, head: (u, s, dur) => { const k = clamp(u / dur, 0, 1); return [-3, 55 * Math.sin(k * TAU) * env(u, dur, .5, .5), 0]; }, look: true, arms: false },
    think: { label: 'Think (hand to chin)', len: 3, R: () => ({ at: [.01, .17, .15], pole: [.2, -1, .2], curl: .6, index: .2, thumb: .4, twist: 20, wrist: [10, 0, 0] }),
      L: () => ({ at: [-.1, -.17, .17], pole: [1, -1, -.2], curl: .5, twist: 0 }), head: u => [5, -5, -6] },
    // the phone in the palm, tipped up toward the eyes
    phone: { label: 'Look at a phone', len: 4, prop: 'phone', R: () => ({ at: [.05, -.1, .3], pole: [.7, -1, -.4], curl: .55, thumb: .35, aim: { fingers: [-.75, .3, .55], palm: [.1, .8, -.6] } }), head: () => [24, 0, 0], neck: () => [8, 0, 0] },
    // the phone along the cheek, its top at the ear, the fingers round its back
    call: { label: 'On a phone call', len: 4, prop: 'phone', R: () => ({ at: [.075, .24, .11], pole: [.8, -1, .3], curl: .55, thumb: .35, aim: { fingers: [.1, .45, -1], palm: [-1, .05, .1] } }), head: () => [3, 0, -7] },
    // the phone held up in front of the face, its screen to the eyes (one hand: two on the same spot went through each other)
    photo: { label: 'Take a photo', len: 3, prop: 'phone', R: () => ({ at: [.12, .12, .38], pole: [.8, -1, -.3], curl: .3, thumb: .2, aim: { fingers: [-.95, .25, .1], palm: [.05, .08, -1] } }),
      head: () => [5, 0, 0] },
    hips: { label: 'Hands on hips', len: 3, both: () => ({ at: [.2, -.35, -.02], pole: [1, .1, -.5], curl: .65, thumb: .1, twist: -40, wrist: [0, 0, -35] }) },
    crossarms: { label: 'Cross the arms', len: 3, L: () => ({ at: [-.12, -.15, .15], pole: [1, -1, .05], curl: .7, twist: 0 }), R: () => ({ at: [-.11, -.11, .19], pole: [1, -1, .05], curl: .7, twist: 0 }) },
    cheer: { label: 'Cheer', len: 2.2, both: u => ({ at: [.22, .6 + .05 * Math.max(0, sn(u, 2.2)), .05], pole: [1, -.2, -.6], curl: 1, thumb: .9, twist: 0 }), head: () => [-12, 0, 0] },
    beckon: { label: 'Beckon (come here)', len: 2.4, R: u => ({ at: [.2, -.07, .36], pole: [.6, -1, -.3], curl: .2 + .55 * Math.max(0, sn(u, 1.6)), thumb: .2, twist: 95, wrist: [-10, 0, 0] }) },
    salute: { label: 'Salute', len: 2, R: () => ({ at: [.07, .28, .12], pole: [1, -.2, .5], curl: 0, thumb: 0, twist: -70, wrist: [0, 0, 0] }) },
    facepalm: { label: 'Face palm', len: 2, R: () => ({ at: [.01, .24, .14], pole: [.4, -1, .2], curl: .15, thumb: .2, twist: -70, wrist: [-10, 0, 0] }), head: () => [16, 0, 0] },
    scared: { label: 'Flinch (scared)', len: 2, crouch: .3, both: (u, s) => ({ at: [.13 + .01 * sn(u, 9, s), .19, .23], pole: [1, -1, -.2], curl: .35, thumb: .3, twist: 40, wrist: [-25, 0, 0] }),
      shrug: () => 12, head: () => [6, 0, 0], spine: () => [-10, 0, 0] },
    crouch: { label: 'Crouch', len: 2.5, crouch: 1, both: () => ({ at: [.14, -.58, .3], pole: [1, -1, -.2], curl: .4, twist: 0 }) },
    bow: { label: 'Bow', len: 2, spine: (u, s, dur) => [34 * env(u, dur, .6, .6), 0, 0], head: (u, s, dur) => [8 * env(u, dur, .6, .6), 0, 0], arms: false },
  };
  const deg3 = (v, k = 1) => (v || [0, 0, 0]).map(x => (+x || 0) * k);
  // the gesture A ({name, u: seconds into it, dur, w: 0 to 1}) laid over the skeleton of G
  function gesture(g, c, A, t, seed = 0) {
    const G = GESTURES[A?.name], w = clamp(+A?.w || 0, 0, 1); if (!G || w <= 0) return;
    const bone = n => g.getObjectByName('mixamorig' + n), u = +A.u || 0, dur = +A.dur || G.len;
    const turnBy = (n, e) => { const b = bone(n); if (b && e) b.quaternion.multiply(new T.Quaternion().slerp(q4(...e), w)); };
    if (G.spine) { const e = G.spine(u, seed, dur); turnBy('Spine1', deg3(e, .5)); turnBy('Spine2', deg3(e, .5)); }
    if (G.neck) turnBy('Neck', G.neck(u, seed, dur));
    if (G.head) turnBy('Head', G.head(u, seed, dur));
    if (G.shrug) { const v = G.shrug(u, seed, dur); turnBy('LeftShoulder', [0, 0, v]); turnBy('RightShoulder', [0, 0, -v]); }
    if (G.arms === false) return;
    g.updateMatrixWorld(true);
    for (const [n, side] of [['Left', 1], ['Right', -1]]) {
      const spec = (side < 0 ? G.R : G.L)?.(u, seed, dur) || G.both?.(u, seed, dur); if (!spec) continue;
      reachHand(g, c, n, side, spec, w);
    }
  }
  const X1 = new T.Vector3(1, 0, 0);
  // a hand to SPEC.at (from the chest), the elbow toward SPEC.pole, the forearm, wrist and fingers as it says, by W
  function reachHand(g, c, n, side, spec, w) {
    const bone = x => g.getObjectByName('mixamorig' + x), arm = bone(n + 'Arm'), fore = bone(n + 'ForeArm'), hand = bone(n + 'Hand'), chest = bone('Spine2');
    if (!arm || !fore || !hand || !chest) return;
    const a = fore.position.length(), b = hand.position.length();
    const cq = chest.getWorldQuaternion(new T.Quaternion());
    const H = chest.localToWorld(new T.Vector3(side * spec.at[0], spec.at[1], spec.at[2]));
    const S = arm.getWorldPosition(new T.Vector3());
    const pole = new T.Vector3(side * (spec.pole?.[0] ?? 1), spec.pole?.[1] ?? -1, spec.pole?.[2] ?? -.3).normalize().applyQuaternion(cq);
    const toH = H.clone().sub(S), d = clamp(toH.length(), Math.abs(a - b) + .01, (a + b) * .999), nn = toH.normalize();
    let perp = pole.clone().addScaledVector(nn, -pole.dot(nn)); if (perp.lengthSq() < 1e-8) perp = new T.Vector3(0, 0, -1).applyQuaternion(cq); perp.normalize();
    const along = (a * a - b * b + d * d) / (2 * d), h = Math.sqrt(Math.max(0, a * a - along * along));
    const E = S.clone().addScaledVector(nn, along).addScaledVector(perp, h), Hd = S.clone().addScaledVector(nn, d);
    // the upper arm: along shoulder to elbow, twisted so its hinge (its own x) lies across the arm's plane
    const uDir = E.clone().sub(S).normalize(), hinge = uDir.clone().cross(perp).normalize();
    const basis = (p, q) => { const e1 = p.clone().normalize(), e2 = q.clone().addScaledVector(e1, -q.dot(e1)).normalize(); return new T.Matrix4().makeBasis(e1, e2, e1.clone().cross(e2)); };
    const restDir = fore.position.clone().normalize();
    const Rw = basis(uDir, hinge).multiply(basis(restDir, X1).transpose());
    const pq = arm.parent.getWorldQuaternion(new T.Quaternion());
    const armQ = pq.clone().invert().multiply(new T.Quaternion().setFromRotationMatrix(Rw));
    // the forearm: bent at the elbow (about its own x) to point at the hand, and twisted along itself
    const aw = pq.clone().multiply(armQ), fL = Hd.clone().sub(E).normalize().applyQuaternion(aw.clone().invert());
    const rb = hand.position.clone().normalize();
    const ang = Math.atan2(rb.y * fL.z - rb.z * fL.y, rb.y * fL.y + rb.z * fL.z);
    // (a body whose elbow doesn't hinge about its own x, like the classic ones, gets the last of the way straight)
    const bend = new T.Quaternion().setFromAxisAngle(X1, ang), fix = new T.Quaternion().setFromUnitVectors(rb.clone().applyQuaternion(bend), fL);
    let foreQ = fix.multiply(bend).multiply(new T.Quaternion().setFromAxisAngle(rb, deg(side * -(+spec.twist || 0))));
    const wr = spec.wrist || [0, 0, 0];
    let handQ = q4(+wr[0] || 0, side * (+wr[1] || 0), side * (+wr[2] || 0));
    if (spec.aim) [foreQ, handQ] = aimHand(c, n, side, spec.aim, cq, pq.clone().multiply(armQ), foreQ, rb, hand);
    arm.quaternion.slerp(armQ, w); fore.quaternion.slerp(foreQ, w);
    hand.quaternion.slerp(handQ, w);
    // the fingers: curled as it says, the index and thumb on their own if given
    // (a loose hand's fingers never bend alike: the forefinger least, the little one most)
    const loose = g.userData.human && !spec.fingers ? clamp(1 - Math.abs((spec.curl ?? .3) - .3) / .45, 0, 1) : 0, curlOf = i => spec.fingers?.[i] ?? (i === 0 && spec.index != null ? spec.index : (spec.curl ?? .3) + loose * [-.17, -.03, .07, .13][i]);
    FINGERS.forEach((f, i) => {
      const k = 8 + 78 * clamp(curlOf(i), -.5, 1) + i * 3 * clamp(1 + 10 * curlOf(i), 0, 1), spread = (i - 1.5) * (4 - 3 * clamp(curlOf(i), 0, 1));
      const qs = [q4(0, 0, -side * k * (.75 - .2 * loose)).multiply(q4(spread * (1 - .4 * loose), 0, 0)), q4(0, 0, -side * k * (1 + .15 * loose)), q4(0, 0, -side * k * (.8 - .3 * loose))];
      qs.forEach((q, j) => { const x = bone(`${n}Hand${f}${j + 1}`); if (x) x.quaternion.slerp(q, w); });
    });
    const th = clamp((spec.thumb ?? .2) + .25 * loose, -2, 1), tb = spec.thumbBase || (loose > .3 ? [0, -28 * loose, -8] : null), tq = [tb ? q4(+tb[0] || 0, side * (+tb[1] || 0), side * (+tb[2] || 0)) : q4(0, side * (10 + 20 * th), -side * (6 + 22 * th)), q4(0, 0, -side * (10 + 35 * th)), q4(0, 0, -side * (12 + 40 * th))];
    tq.forEach((q, j) => { const x = bone(`${n}HandThumb${j + 1}`); if (x) x.quaternion.slerp(q, w); });
  }
  // AIM = {fingers, palm}: which way the fingers point and the palm faces, in the chest's frame mirrored as AT is
  // (x out to the hand's own side). The forearm rolls to carry the turn along its length, as a real one does, and
  // the wrist only bends; given the arm's world turn AW and the forearm's FORE, the forearm's and hand's new turns.
  const handFrames = new WeakMap();
  function handFrame(c, n, side) {
    let m = handFrames.get(c); if (!m) handFrames.set(c, m = {});
    if (m[n]) return m[n];
    const at = x => c.group.getObjectByName('mixamorig' + n + 'Hand' + x)?.position;
    const i1 = at('Index1'), p1 = at('Pinky1'), m1 = at('Middle1'), h = c.group.getObjectByName('mixamorig' + n + 'Hand');
    if (!i1 || !p1 || !m1 || !h) return m[n] = null;
    const f = m1.clone().normalize(), across = i1.clone().sub(p1), palm = f.clone().cross(across).multiplyScalar(side).normalize();
    return m[n] = { F: frameOf(f, palm), rest: h.quaternion.clone() };
  }
  const frameOf = (f, p) => { const e1 = f.clone().normalize(), e2 = p.clone().addScaledVector(e1, -p.dot(e1)).normalize(); return new T.Matrix4().makeBasis(e1, e2, e1.clone().cross(e2)); };
  function aimHand(c, n, side, aim, cq, aw, fore, rb, hand) {
    const hf = handFrame(c, n, side); if (!hf) return [fore, hand.quaternion.clone()];
    const v = a => new T.Vector3(side * (+a?.[0] || 0), +a?.[1] || 0, +a?.[2] || 0).applyQuaternion(cq);
    const fw = v(aim.fingers || [0, 0, 1]), pw = v(aim.palm || [-1, 0, 0]);
    // the hand's turn in the world, then under the forearm as it stands, then measured from the hand's rest
    const Qh = new T.Quaternion().setFromRotationMatrix(frameOf(fw, pw).multiply(hf.F.clone().transpose()));
    const local = aw.clone().multiply(fore).invert().multiply(Qh), rel = local.clone().multiply(hf.rest.clone().invert());
    // the part of that turn about the forearm's own length goes to the forearm, the rest bends the wrist
    const p = new T.Vector3(rel.x, rel.y, rel.z).projectOnVector(rb);
    const roll = new T.Quaternion(p.x, p.y, p.z, rel.w); if (roll.lengthSq() < 1e-12) roll.identity(); else roll.normalize();
    return [fore.clone().multiply(roll), roll.clone().invert().multiply(rel).multiply(hf.rest)];
  }
  // ----- holding things for real -----
  // What a hand holds lies on its palm, and the fingers and thumb close round it as a real hand closes: all of a
  // finger's joints bend together, and when a part of it meets the thing, the joints behind that part stop while the
  // ones past it go on, until every part rests on the surface or the finger is curled right in. Meeting is measured
  // on the hand's own skin, its points where the body bends them, against the thing's shape, so nothing passes through.
  const GAP = .0008;   // how far skin stays off a surface it rests on, in metres
  // the hand's skin: for each part of it (the palm, each bone of each finger and the thumb) a point every 3.5 mm,
  // each as the bones that bend it, by weight, and where it sits in each of their frames
  const skins = new WeakMap();
  function handSkin(c, n) {
    let m = skins.get(c); if (!m) skins.set(c, m = {});
    if (m[n]) return m[n];
    const pre = 'mixamorig' + n + 'Hand', parts = {}, seen = new Set(), v = new T.Vector3(), rest = new T.Vector3();
    c.group.updateMatrixWorld(true);
    c.group.traverse(mesh => {
      if (!mesh.isSkinnedMesh) return;
      const sk = mesh.skeleton, g = mesh.geometry.attributes, pos = g.position, si = g.skinIndex, sw = g.skinWeight;
      if (!si || !sw) return;
      const own = sk.bones.map(b => b.name.startsWith(pre));
      for (let i = 0; i < pos.count; i++) {
        let wh = 0, best = -1, bw = 0;
        for (let k = 0; k < 4; k++) { const b = si.getComponent(i, k), w = sw.getComponent(i, k); if (own[b]) { wh += w; if (w > bw) { bw = w; best = b; } } }
        if (wh < .5) continue;
        v.fromBufferAttribute(pos, i).applyMatrix4(mesh.bindMatrix); rest.set(0, 0, 0);
        const by = [];
        for (let k = 0; k < 4; k++) {
          const b = si.getComponent(i, k), w = sw.getComponent(i, k); if (w < 1e-3 || !sk.bones[b]) continue;
          const L = v.clone().applyMatrix4(sk.boneInverses[b]); by.push([sk.bones[b].name, w, L]); rest.addScaledVector(L.clone().applyMatrix4(sk.bones[b].matrixWorld), w);
        }
        const part = sk.bones[best].name.slice(pre.length) || 'Palm', key = part + [rest.x, rest.y, rest.z].map(x => Math.floor(x / .0035)).join();
        if (seen.has(key)) continue;
        seen.add(key); (parts[part] ||= []).push(by);
      }
    });
    return m[n] = parts;
  }
  // a thing's shape in its own frame, as a signed distance (inside below 0): a rounded box {at, half, r}, a round
  // body about its height {at, round: true, r0 at the bottom, r1 at the top, h half its height}, or several {parts}
  function shapeGap(s, p) {
    if (s.parts) { let d = Infinity; for (const q of s.parts) d = Math.min(d, shapeGap(q, p)); return d; }
    const x = p.x - s.at[0], y = p.y - s.at[1], z = p.z - s.at[2];
    if (s.round) {
      const k = clamp((y + s.h) / (2 * s.h), 0, 1), dr = Math.hypot(x, z) - (s.r0 + (s.r1 - s.r0) * k), dy = Math.abs(y) - s.h;
      return Math.hypot(Math.max(dr, 0), Math.max(dy, 0)) + Math.min(Math.max(dr, dy), 0);
    }
    const r = s.r || 0, qx = Math.abs(x) - s.half[0] + r, qy = Math.abs(y) - s.half[1] + r, qz = Math.abs(z) - s.half[2] + r;
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - r;
  }
  // where a hand grips, in the hand's own frame: across the knuckles from the little finger to the index (A), along
  // the fingers (F), out of the palm (N), and the middle of the four knuckles
  const gripFrames = new WeakMap();
  function gripFrame(c, n, side) {
    let m = gripFrames.get(c); if (!m) gripFrames.set(c, m = {});
    if (n in m) return m[n];
    const at = x => c.group.getObjectByName('mixamorig' + n + 'Hand' + x)?.position;
    const i1 = at('Index1'), p1 = at('Pinky1'), m1 = at('Middle1'), r1 = at('Ring1') || m1;
    if (!i1 || !p1 || !m1) return m[n] = null;
    const F = m1.clone().normalize(), A = i1.clone().sub(p1); A.addScaledVector(F, -A.dot(F)).normalize();
    return m[n] = { A, F, N: F.clone().cross(A).multiplyScalar(side).normalize(), mid: i1.clone().add(p1).add(m1).add(r1).multiplyScalar(.25) };
  }
  // a finger's joint J (0 to 2) at a curl S (0 straight, 1 a fist), as the gestures bend it; the thumb's likewise
  const fingerQ = (i, j, s, side) => {
    const k = (8 + 78 * s + i * 3 * clamp(1 + 10 * s, 0, 1)) * [.75, 1, .8][j], q = q4(0, 0, -side * k);
    return j ? q : q.multiply(q4((i - 1.5) * (4 - 3 * clamp(s, 0, 1)), 0, 0));
  };
  const thumbQ = (j, s, side) => j === 0 ? q4(0, side * (10 + 20 * s), -side * (6 + 22 * s)) : q4(0, 0, -side * (j === 1 ? 10 + 35 * s : 12 + 40 * s));
  const CHAINS = [['Index', 0], ['Middle', 1], ['Ring', 2], ['Pinky', 3]];
  // Lay THING (a group whose frame is its grip: Y up its length, Z out of its face, its shape in userData.shape) in
  // hand N of G: its length across the knuckles, tilted TILT degrees, the point GRIP of the way up it level with the
  // knuckles' middle, reaching OVER metres past them toward the finger tips, and down until it rests on the palm. Then
  // close the fingers and thumb on it. Worked out once for a body, a hand and a way of holding, then kept.
  const gripped = new WeakMap();
  function grip(g, c, n, side, thing, how = {}) {
    const fr = gripFrame(c, n, side), hand = g.getObjectByName('mixamorig' + n + 'Hand'), shape = thing.userData.shape;
    if (!fr || !hand || !shape) return;
    hand.add(thing);
    let memo = gripped.get(c); if (!memo) gripped.set(c, memo = new Map());
    // (the skin of the palm's heel goes with the wrist, so a wrist bent another way is worked out again)
    const wq = hand.quaternion, key = n + JSON.stringify(shape) + JSON.stringify(how) + [wq.x, wq.y, wq.z, wq.w].map(v => Math.round(v * 20)).join();
    const bone = x => g.getObjectByName('mixamorig' + n + 'Hand' + x);
    const kept = memo.get(key);
    if (kept) {
      thing.position.copy(kept.at); thing.quaternion.copy(kept.turn);
      for (const [x, q] of kept.joints) bone(x)?.quaternion.copy(q);
      return;
    }
    // its frame in the hand: Y across the knuckles turned by the tilt about N, Z out of the palm
    const Y = fr.A.clone().applyAxisAngle(fr.N, deg(+how.tilt || 0)), Z = fr.N, X = Y.clone().cross(Z);
    thing.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(X, Y, Z));
    const len = +how.len || .1, base = fr.mid.clone().addScaledVector(Y, len * (.5 - (how.grip ?? .4))).addScaledVector(fr.F, +how.over || 0);
    g.updateMatrixWorld(true);
    const P = new T.Vector3(), q = new T.Vector3(), inv = new T.Matrix4(), cache = {};
    const pts = part => cache[part] ||= (handSkin(c, n)[part] || []).map(by => by.map(([nm, w, L]) => [g.getObjectByName(nm), w, L]).filter(x => x[0]));
    let scale = 1;
    const place = d => { thing.position.copy(base).addScaledVector(Z, d); thing.updateMatrixWorld(true); inv.copy(thing.matrixWorld).invert(); scale = thing.matrixWorld.getMaxScaleOnAxis(); };
    // how far the skin of a part is from the thing at its nearest (below 0 inside it)
    const gapOf = part => {
      let d = Infinity;
      for (const by of pts(part)) {
        P.set(0, 0, 0); for (const [b, w, L] of by) P.addScaledVector(q.copy(L).applyMatrix4(b.matrixWorld), w);
        d = Math.min(d, shapeGap(shape, q.copy(P).applyMatrix4(inv)) * scale);
      }
      return d;
    };
    // down onto the palm from above it, until the palm's skin would go in (a thing that never meets the palm, held
    // off to the side of it, stays a little above it)
    // The palm here takes in the ball of the thumb, the thumb opened out of the way first.
    const thumb0 = bone('Thumb1');
    if (thumb0) { [1, 2, 3].forEach(j => bone('Thumb' + j)?.quaternion.copy(thumbQ(j - 1, -.3, side))); thumb0.updateMatrixWorld(true); }
    const palm = () => Math.min(gapOf('Palm'), thumb0 ? gapOf('Thumb1') : Infinity);
    let hi = .08, lo = null;
    for (let d = hi - .005; d >= -.025; d -= .005) { place(d); if (palm() < GAP) { lo = d; break; } hi = d; }
    if (lo == null) place(.015);
    else { for (let k = 0; k < 10; k++) { const m = (lo + hi) / 2; place(m); if (palm() < GAP) lo = m; else hi = m; } place(hi); }
    const joints = [];
    // the thumb first: of the ways it can lie (lifted out of the palm's plane, swung across it, bent at its root, its
    // tip curled), the most natural one whose pad rests on the thing, with no part of it, or of the palm it pulls
    // along, inside
    const tj = [1, 2, 3].map(j => bone('Thumb' + j));
    if (tj.every(Boolean)) {
      const before = tj.map(b => b.quaternion.clone());
      const tip = tj[2].getWorldPosition(new T.Vector3()), root = tj[0].getWorldPosition(new T.Vector3()), hq = hand.getWorldQuaternion(new T.Quaternion()).invert();
      const lift = tip.sub(root).applyQuaternion(hq).cross(fr.N).normalize(), qa = new T.Quaternion();
      const pose = ([a, b, s1, s2]) => {
        tj[0].quaternion.setFromAxisAngle(fr.N, deg(b)).multiply(qa.setFromAxisAngle(lift, deg(a))).multiply(thumbQ(0, s1, side));
        tj[1].quaternion.copy(thumbQ(1, s2, side)); tj[2].quaternion.copy(thumbQ(2, s2, side)); tj[0].updateMatrixWorld(true);
      };
      const cost = x => {
        pose(x);
        if (gapOf('Thumb2') < GAP || gapOf('Thumb1') < GAP || gapOf('Palm') < 0) return Infinity;
        const pad = gapOf('Thumb3'); if (pad < GAP) return Infinity;
        return 1000 * (pad - GAP) + .02 * Math.abs(x[0]) + .02 * Math.abs(x[1]) + .6 * Math.abs(x[2] - .1) + .4 * Math.abs(x[3] - .3);
      };
      let best = null, bc = Infinity;
      for (const s1 of [-.3, 0, .3, .6]) for (let a = 0; a <= 84; a += 12) for (const b of [-24, -12, 0, 12, 24]) for (const s2 of [-.2, .15, .5, .85]) {
        const c = cost([a, b, s1, s2]); if (c < bc) { bc = c; best = [a, b, s1, s2]; }
      }
      if (best) {
        let step = [6, 6, .15, .17];
        for (let it = 0; it < 4; it++, step = step.map(v => v / 2)) for (let k = 0; k < 4; k++) for (const sg of [-1, 1]) {
          const x = best.slice(); x[k] += sg * step[k]; const c = cost(x); if (c < bc) { bc = c; best = x; }
        }
        pose(best);
      } else { tj.forEach((b, j) => b.quaternion.copy(before[j])); tj[0].updateMatrixWorld(true); }
      tj.forEach((b, j) => joints.push(['Thumb' + (j + 1), b.quaternion.clone()]));
    }
    // then each finger closes on it
    for (const [f, i] of CHAINS) {
      const js = [1, 2, 3].map(j => bone(f + j)); if (js.some(b => !b)) continue;
      const Q = (j, s) => fingerQ(i, j, s, side), MIN = -.45, MAX = 1.05;
      const set = (from, s) => { for (let j = from; j < 3; j++) js[j].quaternion.copy(Q(j, s)); js[from].updateMatrixWorld(true); };
      // the nearest part from FROM on that is in the thing, or -1
      const meets = from => { for (let j = from; j < 3; j++) if (gapOf(f + (j + 1)) < GAP) return j; return -1; };
      const before = js.map(b => b.quaternion.clone());
      let s = -.05, from = 0;
      set(0, s);
      // open, it is already in the thing (lying along its back, say): straightened until it is clear, and closed on
      // from the next joint on (or, if it can't be, left as it was)
      if (meets(0) >= 0) {
        let a = MIN, b = s; set(0, a);
        if (meets(0) >= 0) { js.forEach((x, j) => x.quaternion.copy(before[j])); js[0].updateMatrixWorld(true); continue; }
        for (let k = 0; k < 8; k++) { const m = (a + b) / 2; set(0, m); if (meets(0) >= 0) b = m; else a = m; }
        s = a; set(0, s); from = 1;
      }
      while (from < 3) {
        let ok = s, x = s, hit = -1;
        while (x < MAX) { x = Math.min(MAX, x + .07); set(from, x); hit = meets(from); if (hit >= 0) break; ok = x; }
        if (hit < 0) break;
        let a = ok, b = x;
        for (let k = 0; k < 7; k++) { const m = (a + b) / 2; set(from, m); if (meets(from) >= 0) b = m; else a = m; }
        set(from, b); hit = Math.max(from, meets(from));
        s = a; set(from, s); from = hit + 1;
      }
      js.forEach((x, j) => joints.push([f + (j + 1), x.quaternion.clone()]));
    }
    memo.set(key, { at: thing.position.clone(), turn: thing.quaternion.clone(), joints });
  }
  // a phone: a rounded slab, its glass lit faintly from within, the camera's bump at the top of its back
  const phoneGeo = once('phone2', () => new T.RoundedBoxGeometry(.072, .148, .009, 4, .004)), phoneMat = new T.MeshPhysicalMaterial({ color: 0x0c0d10, roughness: .25, metalness: .3, clearcoat: 1 });
  const glassGeo = once('phoneGlass', () => new T.PlaneGeometry(.066, .141)), lensGeo = once('phoneLens', () => new T.RoundedBoxGeometry(.026, .026, .0024, 3, .0011));
  const glassMat = new T.MeshPhysicalMaterial({ color: 0x05070b, roughness: .04, clearcoat: 1, emissive: new T.Color(0x0e1b30), emissiveIntensity: .45 });
  // a cup of coffee: a paper cup with a lid, held round its middle
  const cupGeo = once('cup', () => new T.CylinderGeometry(.04, .031, .11, 24)), lidGeo = once('cupLid', () => new T.CylinderGeometry(.042, .042, .012, 24));
  const cupMat = new T.MeshPhysicalMaterial({ color: 0xf1ece2, roughness: .55, sheen: .2 }), lidMat = new T.MeshPhysicalMaterial({ color: 0x1b1b1d, roughness: .35, clearcoat: .6 });
  // what the right hand of G holds: a phone, a cup, or in place of the phone a part of the scene's own ("holds": a
  // handheld device, a can, a bottle) at its real size, its front out of the palm; then the hand closes on it
  function holdProp(g, c, kind, o = {}, t = 0) {
    const thing = new T.Group(), H = o.holds;
    let how;
    if (kind === 'phone' && H && typeof H === 'object' && World.custom[H.type]) {
      const built = World.custom[H.type](H, t); if (!built?.isObject3D) return;
      built.scale.multiplyScalar(1 / World.M); built.updateMatrixWorld(true);
      // its size from what was built, centred in its grip frame; a turned product held round, the rest as a box
      const box = new T.Box3().setFromObject(built, true), size = box.getSize(new T.Vector3()), mid = box.getCenter(new T.Vector3());
      built.position.sub(mid); thing.add(built);
      const round = H.type === 'product' && typeof Product !== 'undefined' && Product?.KINDS[H.kind]?.size.length === 2;
      const half = size.toArray().map(v => v / 2);
      thing.userData.shape = round ? { at: [0, 0, 0], round: true, r0: Math.max(half[0], half[2]), r1: Math.max(half[0], half[2]), h: half[1] }
        : { at: [0, 0, 0], half, r: Math.min(.004, Math.min(...half) * .5) };
      how = round ? { len: size.y, grip: .45, over: .005 - half[0], tilt: 10 } : { len: size.y, grip: .38, over: .014 + Math.max(0, half[0] - .036), tilt: 16 };
    } else if (kind === 'cup') {
      const body = new T.Mesh(cupGeo, cupMat), lid = new T.Mesh(lidGeo, lidMat);
      lid.position.y = .06; thing.add(body, lid);
      thing.userData.shape = { parts: [{ at: [0, 0, 0], round: true, r0: .031, r1: .04, h: .055 }, { at: [0, .06, 0], round: true, r0: .042, r1: .042, h: .006 }] };
      how = { len: .11, grip: .5, over: -.02, tilt: 8 };
    } else if (kind === 'phone') {
      const glass = new T.Mesh(glassGeo, glassMat), lens = new T.Mesh(lensGeo, phoneMat);
      glass.position.z = .0046; lens.position.set(.017, .052, -.0057); thing.add(new T.Mesh(phoneGeo, phoneMat), glass, lens);
      thing.userData.shape = { parts: [{ at: [0, 0, 0], half: [.036, .074, .0045], r: .004 }, { at: [.017, .052, -.0057], half: [.013, .013, .0012], r: .003 }] };
      how = { len: .148, grip: .38, over: .014, tilt: 16 };
    } else return;
    thing.traverse(x => { if (x.isMesh) x.castShadow = true; });
    grip(g, c, 'Right', -1, thing, how);
  }
  // Set the skeleton of G for O at T: walking, running or standing on legs reached to the feet, or another move
  // from its joint angles; then any gesture over the arms.
  function drive(g, c, o, t) {
    const move = o.move || 'idle', cadence = move === 'run' ? 2.9 : 1.85;
    const ph = o.ph != null ? o.ph : o.dist != null ? o.dist / (c.legs ? strideOf(c.legs, move === 'run') : move === 'run' ? 2.6 : 1.45) : t * cadence / 2 + (o.phase || 0);
    const bone = n => g.getObjectByName('mixamorig' + n), r = d => d * Math.PI / 180;
    const turn = (n, x = 0, y = 0, z = 0) => { const b = bone(n); if (b) b.quaternion.multiply(new T.Quaternion().setFromEuler(new T.Euler(r(x), r(y), r(z), 'XYZ'))); };
    if (!gait(g, c, o, move, ph, t + (o.phase || 0))) {
      const q = pose(move, ph, t + (o.phase || 0));
      // legs: forward from the hip, the knee bending back, a little apart on a board
      for (const [s, n, side] of [['L', 'Left', 1], ['R', 'Right', -1]]) {
        turn(n + 'UpLeg', -(q['thigh' + s] || 0), 0, side * (q.spread || 0));
        turn(n + 'Leg', q['knee' + s] || 0);
        // arms: from hanging at rest, forward and out, the elbow bending forward
        turn(n + 'Arm', -(q['arm' + s] || 0), 0, side * (6 + (q['arm' + s + 'side'] || 0) - c.armRest));
        turn(n + 'ForeArm', -((q['elbow' + s] || 0) - c.elbowRest) * .8, 0, 0);
      }
      turn('Spine', q.lean || 0, (q.twist || 0) / 2, 0); turn('Spine1', 0, (q.twist || 0) / 2, 0);
      turn('Hips', 0, 0, q.sway || 0);
      const hips = bone('Hips'); if (hips) hips.position.y += (q.bob || 0) * c.tall / 1.75;
    }
    if (o.act) gesture(g, c, o.act, t, (+o.phase || 0) * 7.3);
  }
  // A person built at T. Directions give the gait's speed in the world's metres (O.gp.Sw, a cycle's length), turned
  // here into the body's own; O.fade = {from, w} eases from another state (standing to sitting, say) by W.
  function realPerson(o, t) {
    const own_ = o.body === 'human' && typeof Human !== 'undefined' && Human;
    const c = own_ ? own_.body(o.who) : body(BODIES[o.body] ? o.body : 'man'); if (!c) return null;
    const scale = clamp(+o.height || c.tall, .5, 3) / c.tall, own = s => s?.gp?.Sw ? { ...s, gp: { ...s.gp, S: s.gp.Sw / scale } } : s;
    const g = T.SkeletonUtils.clone(c.group), bones = [];
    if (own_) own_.wake(g, c);
    g.traverse(n => { if (n.isBone) bones.push(n); });
    const fw = o.fade ? clamp(+o.fade.w, 0, 1) : 1;
    if (fw < 1) {
      const rest = bones.map(b => [b.quaternion.clone(), b.position.clone()]);
      drive(g, c, own({ ...o, ...o.fade.from, fade: null }), t);
      const was = bones.map(b => [b.quaternion.clone(), b.position.clone()]);
      bones.forEach((b, i) => { b.quaternion.copy(rest[i][0]); b.position.copy(rest[i][1]); });
      drive(g, c, own(o), t);
      bones.forEach((b, i) => { b.quaternion.slerpQuaternions(was[i][0], b.quaternion.clone(), fw); b.position.lerpVectors(was[i][1], b.position.clone(), fw); });
    } else drive(g, c, own(o), t);
    // what the hands hold
    const held = [o.act, fw < 1 ? o.fade.from?.act : null].find(a => a && (+a.w || 0) > .25 && GESTURES[a.name]?.prop);
    dress(g, o);
    if (held) holdProp(g, c, GESTURES[held.name].prop, o, t);
    const root = new T.Group(); root.add(g);
    root.scale.setScalar(scale);
    return root;
  }
  // ----- blinking -----
  // How shut the eyes are at T, 0 to 1: a natural blink every 2 to 6 seconds (unless "blink" is false; the same times
  // for the same person every time, now and then two together), and the pose's "@blink" (0 to 100, keyed like any
  // pose) on top, to shut them on purpose. A blink shuts in 0.07 s, stays shut for 0.03 s and opens in 0.12 s.
  const blinkShape = u => u < 0 ? 0 : u < .07 ? u / .07 : u < .1 ? 1 : u < .22 ? 1 - (u - .1) / .12 : 0;
  function blinkAt(P, t) {
    let a = 0;
    if (P.blink !== false && P.blink !== 'off') {
      let h = 2166136261; for (const ch of String(P.id || P.name || 'person')) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
      const rand = k => { let x = (h ^ Math.imul(k + 1, 2654435761)) >>> 0; x ^= x >>> 15; x = Math.imul(x, 2246822519) >>> 0; x ^= x >>> 13; return (x >>> 0) / 4294967296; };
      for (let k = 0, at = .4 + rand(999) * 2; at <= t + .01 && k < 2000; k++) {
        a = Math.max(a, blinkShape(t - at));
        at += rand(k) < .12 ? .32 : 2 + rand(k + 500) * 4;
      }
    }
    const held = typeof Pose !== 'undefined' ? Pose.poseAt(P, t)?.['@blink'] : null;
    if (held) a = Math.max(a, clamp((+held[0] || 0) / 100, 0, 1));
    return a;
  }
  // the lids drawn together: the upper one most of the way down, the lower a little up (the photographed people
  // have bones for each lid; the classic ones have none, and keep their eyes open)
  function blinkLids(g, a) {
    if (a <= 0) return;
    for (const side of ['L', 'R']) {
      let top = null, bottom = null;
      g.traverse(n => { if (n.isBone && n.name === `face_${side}EyeBlinkTop`) top = n; if (n.isBone && n.name === `face_${side}EyeBlinkBottom`) bottom = n; });
      if (!top || !bottom || top.parent !== bottom.parent) continue;
      const gap = bottom.position.clone().sub(top.position);
      top.position.addScaledVector(gap, .8 * a); bottom.position.addScaledVector(gap, -.2 * a);
    }
  }
  // ----- talking -----
  // A person talks from "say": what they say, as text ({"t": when it starts, "text", "rate": letters a second, 14 by
  // default}, or a list of them, or a plain string from "sayAt" seconds). The words are read as sounds (the usual
  // letter pairs as one sound, silent letters left out, numbers said as words), each with its mouth shape: the jaw
  // drops for open vowels, the corners spread for "ee" and draw in for "oo", the lips press for m, b and p, and the
  // lower lip tucks under the top teeth for f and v. One shape runs into the next as a real mouth's does, the lips a
  // little ahead of the sound, and the mouth rests, slightly parted, between phrases.
  // A line said in one of the voices (voices.js) carries "vox" ("sayVox" for a plain string): when each of its words
  // starts and ends, and how loud the voice is every 20 ms, both worked out from the sound itself. The mouth keeps to
  // those, word by word, and opens as the voice gets loud. A line without it is paced at its rate. With "voice" (the
  // soundtrack, "mix", or one of the project's tracks) and no said line, the mouth opens as that voice is loud.
  // [open, wide, round, tuck, press]
  const SHAPE = {
    rest: [.03, .15, 0, 0, 0], a: [.62, .45, 0, 0, 0], ah: [.7, .25, .12, 0, 0], e: [.45, .62, 0, 0, 0], ee: [.26, .92, 0, 0, 0],
    i: [.34, .66, 0, 0, 0], o: [.52, .05, .78, 0, 0], oo: [.22, 0, 1, 0, 0], uh: [.42, .3, .12, 0, 0], er: [.3, .12, .5, 0, 0],
    m: [0, .25, 0, 0, 1], f: [.1, .38, 0, 1, 0], th: [.22, .42, 0, 0, 0], s: [.08, .65, 0, 0, 0], sh: [.18, .1, .75, 0, 0],
    t: [.18, .45, 0, 0, 0], k: [.3, .35, 0, 0, 0], l: [.32, .42, 0, 0, 0], r: [.22, .08, .55, 0, 0], w: [.12, 0, 1, 0, 0],
    y: [.22, .78, 0, 0, 0], h: [.38, .35, 0, 0, 0],
  };
  // how long each sound lasts, against the others
  const LONG = { a: 1, ah: 1.05, e: .9, ee: 1, i: .8, o: 1, oo: 1, uh: .8, er: 1, m: .75, f: .8, th: .7, s: .85, sh: .85, t: .5, k: .55, l: .55, r: .55, w: .5, y: .45, h: .45 };
  // words English does not spell as it says them
  const WORDS = { the: 'th uh', a: 'uh', i: 'a ee', you: 'y oo', your: 'y o r', to: 't oo', too: 't oo', two: 't oo', do: 't oo', of: 'uh f',
    is: 'i s', was: 'w uh s', are: 'ah r', one: 'w uh t', once: 'w uh t s', what: 'w uh t', who: 'h oo', said: 's e t', says: 's e s',
    have: 'h a f', give: 'k i f', live: 'l i f', there: 'th e r', their: 'th e r', they: 'th e ee', here: 'h ee r', where: 'w e r',
    were: 'w er', my: 'm a ee', by: 'm a ee', hi: 'h a ee', oh: 'o oo', ok: 'o oo k e ee', okay: 'o oo k e ee', yes: 'y e s',
    no: 't o oo', go: 'k o oo', so: 's o oo', how: 'h ah oo', now: 't ah oo', know: 't o oo', come: 'k uh m', some: 's uh m',
    love: 'l uh f', done: 't uh t', does: 't uh s', could: 'k oo t', would: 'w oo t', should: 'sh oo t', our: 'ah oo r',
    people: 'm ee m l', because: 'm ee k uh s', been: 'm i t', any: 'e t ee', many: 'm e t ee', eye: 'a ee', eyes: 'a ee s',
    friend: 'f r e t t', great: 'k r e ee t', busy: 'm i s ee', woman: 'w oo m uh t', women: 'w i m i t', hello: 'h e l o oo',
    water: 'w ah t er', very: 'f e r ee', only: 'o oo t l ee', also: 'ah l s o oo', put: 'm oo t', full: 'f oo l', pull: 'm oo l',
    push: 'm oo sh', "i'm": 'a ee m', "i'll": 'a ee l', "i've": 'a ee f', "i'd": 'a ee t', "you're": 'y o r', "we're": 'w ee r',
    "they're": 'th e r', "it's": 'i t s', "that's": 'th a t s', "let's": 'l e t s', "can't": 'k a t t', "won't": 'w o oo t t',
    "don't": 't o oo t t', "isn't": 'i s uh t t', "didn't": 't i t uh t t', "what's": 'w uh t s', "there's": 'th e r s' };
  const PAIRS = [['tch', 'sh'], ['igh', 'a ee'], ['ough', 'o'], ['augh', 'ah'], ['eigh', 'e ee'], ['th', 'th'], ['sh', 'sh'], ['ch', 'sh'],
    ['ph', 'f'], ['wh', 'w'], ['ck', 'k'], ['ng', 'k'], ['qu', 'k w'], ['gh', ''], ['ee', 'ee'], ['ea', 'ee'], ['ie', 'ee'], ['ei', 'ee'],
    ['oo', 'oo'], ['ou', 'ah oo'], ['ow', 'o oo'], ['oi', 'o ee'], ['oy', 'o ee'], ['ai', 'e ee'], ['ay', 'e ee'], ['au', 'ah'], ['aw', 'ah'],
    ['oa', 'o oo'], ['ew', 'oo'], ['ue', 'oo'], ['ui', 'oo'], ['er', 'er'], ['ir', 'er'], ['ur', 'er'], ['ar', 'ah r'], ['or', 'o r']];
  const ONE = { a: 'a', b: 'm', c: 'k', d: 't', e: 'e', f: 'f', g: 'k', h: 'h', i: 'i', j: 'sh', k: 'k', l: 'l', m: 'm', n: 't', o: 'o', p: 'm',
    q: 'k', r: 'r', s: 's', t: 't', u: 'uh', v: 'f', w: 'w', x: 'k s', y: 'ee', z: 's' };
  const LONGV = { a: 'e ee', e: 'ee', i: 'a ee', o: 'o oo', u: 'oo' };
  const UNITS = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
  const TENS = ',,twenty,thirty,forty,fifty,sixty,seventy,eighty,ninety'.split(',');
  function numWords(n) {
    if (n < 20) return UNITS[n];
    if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? ' ' + UNITS[n % 10] : '');
    if (n < 1000) return UNITS[Math.floor(n / 100)] + ' hundred' + (n % 100 ? ' ' + numWords(n % 100) : '');
    if (n < 1e6) return numWords(Math.floor(n / 1000)) + ' thousand' + (n % 1000 ? ' ' + numWords(n % 1000) : '');
    if (n < 1e9) return numWords(Math.floor(n / 1e6)) + ' million' + (n % 1e6 ? ' ' + numWords(n % 1e6) : '');
    return String(n).split('').map(d => UNITS[+d]).join(' ');
  }
  // one word's sounds
  function soundsOf(word) {
    const lw = word.toLowerCase().replace(/[’‘]/g, "'").replace(/^[^a-z0-9']+|[^a-z0-9']+$/g, '');
    if (WORDS[lw]) return WORDS[lw].split(' ');
    const out = [];
    for (const part of lw.match(/[0-9]+|[a-z]+/g) || []) {
      if (/^[0-9]/.test(part)) { for (const w of numWords(Math.min(+part, 1e12)).split(' ')) out.push(...soundsOf(w)); continue; }
      if (WORDS[part]) { out.push(...WORDS[part].split(' ')); continue; }
      let w = part.replace(/^kn/, 'n').replace(/^wr/, 'r').replace(/^ps/, 's').replace(/dge$/, 'j').replace(/([bcdfgklmnprstvz])\1/g, '$1');
      // a silent e at the end, which makes a lone vowel before it long: make, time, home, cute
      let long = -1;
      if (w.length > 2 && /[^aeiou]e$/.test(w)) { w = w.slice(0, -1); if (/[aeiou][^aeiouwy]$/.test(w) && !/[aeiou]{2}[^aeiou]$/.test(w)) long = w.length - 2; }
      for (let i = 0; i < w.length;) {
        const ch = w[i];
        if (i === long) { out.push(...LONGV[ch].split(' ')); i++; continue; }
        const pair = PAIRS.find(([p]) => w.startsWith(p, i));
        if (pair) { if (pair[1]) out.push(...pair[1].split(' ')); i += pair[0].length; continue; }
        const next = w[i + 1] || '';
        if (ch === 'y') { const short = i === w.length - 1 && (w.length <= 3 || /^[^aeiou]+y$/.test(w)); out.push(...(i === 0 && w.length > 1 ? ['y'] : short ? ['a', 'ee'] : ['ee'])); }
        else if (ch === 'c') out.push(/[eiy]/.test(next) ? 's' : 'k');
        else if (ch === 'g') out.push(i > 0 && /[eiy]/.test(next) ? 'sh' : 'k');
        else out.push(...ONE[ch].split(' '));
        i++;
      }
    }
    return out.filter(Boolean);
  }
  // a line's words: as written (with their marks), their sounds, and how strongly a mark after them stops the voice
  const stopOf = w => /[.!?…]["'’”)\]]*$/.test(w) ? 3 : /[;:]["'’”)\]]*$/.test(w) ? 2 : /[,\u2013\u2014-]["'’”)\]]*$/.test(w) ? 1 : 0;
  function wordsIn(text) { return [...String(text).matchAll(/\S+/g)].map(m => ({ w: m[0], at: m.index, sounds: soundsOf(m[0]), stop: stopOf(m[0]) })); }
  const weightOf = W => W.sounds.reduce((a, k) => a + (LONG[k] || .6), 0);
  const tidy = text => String(text).replace(/\s+/g, ' ').trim();
  // A said line's timing, from the sound the voice made: the words laid along the speech in proportion to their
  // sounds, each pause the voice makes (90 ms or more of quiet) put at the word gap that fits it best (a full stop
  // before a comma before any other), and the voice's loudness every 20 ms. RMS is the sound's loudness every 10 ms;
  // FROM and TO, in seconds, where the speech starts and ends in it. Times are from where the speech starts.
  function align(text, rms, from, to) {
    text = tidy(text); const W = wordsIn(text); if (!W.length || !rms?.length) return null;
    const hz = 100, a = Math.max(0, Math.floor(from * hz)), b = Math.min(rms.length, Math.max(a + 1, Math.ceil(to * hz))), seg = rms.slice(a, b);
    const sorted = [...seg].sort((x, y) => x - y), peak = sorted[Math.floor(sorted.length * .95)] || sorted.at(-1) || 1e-6, gate = Math.max(.006, peak * .12);
    const span = seg.length / hz;
    const gaps = []; let run = -1;
    for (let i = 0; i <= seg.length; i++) { const quiet = i < seg.length && seg[i] < gate; if (quiet && run < 0) run = i; else if (!quiet && run >= 0) { if (i - run >= 9 && run > 0 && i < seg.length) gaps.push([run / hz, i / hz]); run = -1; } }
    const w = W.map(x => x.sounds.length ? Math.max(.3, weightOf(x)) : 0), total = w.reduce((x, y) => x + y, 0) || 1;
    const frac = []; let c = 0; for (let k = 0; k < W.length - 1; k++) { c += w[k]; frac.push(c / total); }
    // each pause, longest first, to the word gap nearest where it falls, keeping their order
    const taken = new Map();   // word gap -> [quiet starts, quiet ends]
    for (const g of [...gaps].sort((x, y) => (y[1] - y[0]) - (x[1] - x[0]))) {
      const at = (g[0] + g[1]) / 2 / span; let best = -1, score = Infinity;
      frac.forEach((f, k) => {
        if (taken.has(k)) return;
        const bonus = [0, .05, .08, .12][W[k].stop], d = Math.abs(at - f);
        if (d > .25 + bonus || d - bonus >= score) return;
        for (const [k2, g2] of taken) if ((k2 < k) !== (g2[0] < g[0])) return;
        best = k; score = d - bonus;
      });
      if (best >= 0) taken.set(best, g);
    }
    const marks = [[-1, 0, 0], ...[...taken].sort((x, y) => x[0] - y[0]).map(([k, g]) => [k, g[0], g[1]]), [W.length - 1, span, span]];
    const words = [];
    for (let m = 0; m + 1 < marks.length; m++) {
      const [k0, , start] = marks[m], [k1, end] = marks[m + 1];
      let sum = 0; for (let k = k0 + 1; k <= k1; k++) sum += w[k];
      let at = start;
      for (let k = k0 + 1; k <= k1; k++) { const d = sum ? (end - start) * w[k] / sum : 0; words.push([Math.round(at * 1000) / 1000, Math.round((at + d) * 1000) / 1000]); at += d; }
    }
    const env = []; for (let i = 0; i < seg.length; i += 2) env.push(Math.round(clamp(((seg[i] + (seg[i + 1] ?? seg[i])) / 2) / peak, 0, 1) * 99));
    return { text, hz: 50, env, words };
  }
  function linesOf(P) {
    if (typeof P.say === 'string') return P.say.trim() ? [{ t: +P.sayAt || 0, text: P.say, rate: P.sayRate, vox: P.sayVox }] : [];
    return Array.isArray(P.say) ? P.say.filter(l => l && l.text) : [];
  }
  // a line laid out in time: its words (when each is said, and when it and its marks are over), the mouth shapes and
  // when each is made, and the voice's loudness if it was said
  const timedCache = new Map(), takeTimingCache = new WeakMap();
  // Two recorded takes may have the same text, duration, sample count and
  // number of words but different pauses, timings and loudness. Their
  // aligned data must never alias in the text-paced timing cache. Voices
  // replace the actual take object when recording/re-aligning; weak keys
  // also release old takes when their project is closed.
  function timingCacheFor(said){
    if(!said)return timedCache;
    let entry=takeTimingCache.get(said);
    if(!entry||entry.words!==said.words||entry.env!==said.env||entry.hz!==said.hz){
      entry={words:said.words,env:said.env,hz:said.hz,cache:new Map()};takeTimingCache.set(said,entry);
    }
    return entry.cache;
  }
  function timed(line) {
    const text = String(line.text), t = +line.t || 0, rate = clamp(+line.rate || 14, 4, 30), vox = line.vox;
    const said = vox && Array.isArray(vox.words) && vox.text === tidy(text) ? vox : null;
    const key = `${t}|${rate}|${text}`,cache=timingCacheFor(said);
    let L = cache.get(key); if (L) return L;
    const W = wordsIn(text);
    if (said && said.words.length === W.length) {
      W.forEach((x, k) => { x.s0 = t + said.words[k][0]; x.s1 = t + said.words[k][1]; x.t = x.s0; x.end = x.s1; });
      L = { t0: t, t1: t + Math.max(said.words.at(-1)?.[1] || 0, (said.env?.length || 0) / (said.hz || 50)), words: W, env: said.env, hz: said.hz || 50 };
    } else {
      // paced: a letter, digit or space takes 1/rate, any other mark a quarter of a second
      const at = [t]; for (const ch of text) at.push(at.at(-1) + (/[a-z0-9 ]/.test(ch.toLowerCase()) ? 1 / rate : .25));
      const ci = []; { let j = 0; for (const ch of text) { ci.push(j); j += ch.length; } }   // characters by code unit
      const atUnit = u => { const k = ci.findIndex(x => x >= u); return at[k < 0 ? at.length - 1 : k]; };
      for (const x of W) {
        const i0 = x.at, i1 = x.at + x.w.length, lead = x.w.search(/[a-z0-9]/i), tail = x.w.length - [...x.w].reverse().join('').search(/[a-z0-9]/i);
        x.t = atUnit(i0); x.end = atUnit(i1);
        x.s0 = lead < 0 ? x.t : atUnit(i0 + lead); x.s1 = lead < 0 ? x.t : atUnit(i0 + tail);
      }
      L = { t0: t, t1: at.at(-1), words: W, env: null, hz: 50 };
    }
    // the mouth shapes: each sound at its time within its word; between phrases, the mouth rests
    const marks = [], spoken = W.filter(x => x.sounds.length && x.s1 > x.s0);
    spoken.forEach((x, k) => {
      const total = weightOf(x) || 1; let at = x.s0;
      if (!k) marks.push([x.s0 - .12, SHAPE.rest]);
      for (const s of x.sounds) { marks.push([at, SHAPE[s] || SHAPE.t]); at += (x.s1 - x.s0) * (LONG[s] || .6) / total; }
      const next = spoken[k + 1];
      if (!next || next.s0 - x.s1 > .16) { marks.push([x.s1 + .08, SHAPE.rest]); if (next) marks.push([Math.max(x.s1 + .09, next.s0 - .1), SHAPE.rest]); }
    });
    L.marks = marks;
    if (cache.size >= (said?12:300)) cache.delete(cache.keys().next().value);
    cache.set(key, L); return L;
  }
  // the shape the mouth is in at T in a line, or null when the line is not being said
  const ease = f => f * f * (3 - 2 * f);
  function alignedLevel(L,t){
    if(!L.env?.length)return 0;
    const x=(t-L.t0)*L.hz,j=Math.floor(x),f=x-j,at=k=>(L.env[clamp(k,0,L.env.length-1)]||0)/99;
    return x<0||j>=L.env.length?0:at(j)*(1-f)+at(j+1)*f;
  }
  function lineShape(L, t) {
    const m = L.marks; if (!m.length || t < m[0][0] || t > m.at(-1)[0] + .05) return null;
    let i = 0; while (i + 1 < m.length && m[i + 1][0] <= t) i++;
    const [a0, va] = m[i], [a1, vb] = m[Math.min(i + 1, m.length - 1)];
    // each shape held a moment, then eased into the next
    const f = a1 > a0 ? clamp((t - a0) / (a1 - a0), 0, 1) : 1, e = ease(clamp((f - .3) / .7, 0, 1));
    const out = va.map((v, k) => v + (vb[k] - v) * e);
    if (L.env) {
      // the voice's loudness opens the jaw on the loud sounds and lets it ease on the soft ones; lips that meet still meet
      const lvl=alignedLevel(L,t);
      out[0] = clamp(out[0] * (.5 + .65 * lvl), 0, 1);
    }
    return out;
  }
  function voiceLevel(P, t) {
    if (!P.voice || typeof Reactive === 'undefined') return null;
    const tracks = S.audioTracks || [], source = P.voice !== 'mix' && tracks.some(T => T.id === P.voice) ? P.voice : 'mix';
    const bands = Reactive.bandsOf(source); if (!bands) return null;
    const series = bands[source === 'mix' ? 'vocals' : 'level'] || bands.level; if (!series) return null;
    const x = Math.max(0, t * 60), i = Math.floor(x), f = x - i, at = k => series[Math.min(series.length - 1, k)] || 0;
    return clamp((at(i) * (1 - f) + at(i + 1) * f) * 1.5, 0, 1);
  }
  function mouthAt(P, t) {
    // the lips a little ahead of the sound; smoothed a touch either side, as a real mouth cannot jump
    const lines = linesOf(P).map(timed), lead = t + .04;
    let acc = null, wsum = 0, said = false;
    for (const [d, wt] of [[-.03, .25], [0, .5], [.03, .25]]) {
      let sh = null;
      for (const L of lines) { sh = lineShape(L, lead + d); if (sh) { if (L.env) said = true; break; } }
      sh ||= SHAPE.rest.map((v, k) => k ? v : 0);
      acc = acc ? acc.map((v, k) => v + sh[k] * wt) : sh.map(v => v * wt); wsum += wt;
    }
    const [open, wide, round, tuck, press] = acc.map(v => v / wsum);
    const on = lines.some(L => t >= L.t0 - .05 && t <= L.t1 + .1);
    // Continuous ownership of the mouth around phrase boundaries, plus
    // the actual aligned sound envelope when available. Other characters
    // keep their established talking/open behavior; cel actors can blend
    // speech articulation into emotional rest without an abrupt switch.
    let articulation=0,energy=0,hasEnvelope=false;
    for(const L of lines){
      const weight=ease(clamp((t-L.t0+.10)/.10,0,1))*ease(clamp((L.t1+.12-t)/.12,0,1));
      articulation=Math.max(articulation,weight);
      if(weight>0&&L.env?.length){hasEnvelope=true;energy=Math.max(energy,alignedLevel(L,t)*weight);}
    }
    if(!hasEnvelope)energy=clamp(open*1.3+.06*wide,0,1)*articulation;
    const m = { open, wide, round, tuck, press, talking: on, articulation, energy };
    // a voice on a track and no said line: the mouth opens as it is loud, the text, if there is any, still shaping it
    const v = said ? null : voiceLevel(P, t);
    if (v != null) { m.open = on ? Math.min(1, m.open * .5 + v * .8) : v; if (!on) { m.wide = .3; m.round = 0; m.tuck = m.press = 0; m.articulation=Math.max(m.articulation,ease(clamp(v*5,0,1))); } m.talking = on || v > .05; m.energy=Math.max(m.energy,v*m.articulation); }
    return m;
  }
  // what a line's words are and when each is said, for the brows and hands (people.js) and captions
  const wordsOf = line => timed(line).words.map(x => ({ w: x.w, t: x.t, end: x.end, s0: x.s0, s1: x.s1, stop: x.stop }));
  const lineEnd = line => timed(line).t1;
  // the photographed people's jaw, lips and mouth corners moved to the shape; a small nod as they talk
  function shapeMouth(g, m, t) {
    if (!m.talking && m.open < .01) return;
    const bone = {}; g.traverse(n => { if (n.isBone && /^face_|^mixamorigHead$/.test(n.name)) bone[n.name] = n; });
    if (!bone.face_MJaw) return;
    const tuck = m.tuck || 0, press = m.press || 0;
    bone.face_MJaw.quaternion.multiply(new T.Quaternion().setFromEuler(new T.Euler(deg(15 * m.open), 0, 0)));
    for (const [side, s] of [['L', 1], ['R', -1]]) {
      const c = bone[`face_${side}MouthCorner`]; if (c) { c.position.x += s * (.006 * m.wide - .009 * m.round); c.position.z += .004 * m.round - .001 * press; c.position.y -= .002 * m.open; }
      const u = bone[`face_${side}Upperlip`]; if (u) { u.position.z += .004 * m.round; u.position.y += .0015 * m.open - .0008 * press + .0008 * tuck; u.position.x -= s * .002 * m.round; }
      const lo = bone[`face_${side}MouthBottom`]; if (lo) { lo.position.z += .004 * m.round - .0025 * tuck; lo.position.x -= s * .002 * m.round; lo.position.y += .0025 * tuck + .0008 * press; }
    }
    if (bone.face_MUpperLip) { bone.face_MUpperLip.position.z += .005 * m.round; bone.face_MUpperLip.position.y += .002 * m.open - .001 * press + .001 * tuck; }
    if (bone.face_MBottomLip) { bone.face_MBottomLip.position.z += .005 * m.round - .0035 * tuck; bone.face_MBottomLip.position.y += .004 * tuck + .001 * press; }
    if (m.talking && bone.mixamorigHead) bone.mixamorigHead.quaternion.multiply(new T.Quaternion().setFromEuler(new T.Euler(deg(1.6 * Math.sin(t * 5.3) * (.4 + m.open)), deg(1.2 * Math.sin(t * 2.1)), 0)));
  }
  // someone as they stand at T, posed and no more
  function bare(P, t) {
    const g = realPerson({ ...P, dist: P.keys?.at?.length >= 2 && (P.move === 'walk' || P.move === 'run') ? travelled(P, t) : null }, t); World.poseHook?.(g, P, t);
    if (SKATE.includes(P.move)) g.position.y = boardFor(P, t).position.y; return g;
  }
  World.custom.person = (P, t = 0) => {
    const moving = P.keys?.at?.length >= 2, g = new T.Group(), o = { ...P, dist: moving && (P.move === 'walk' || P.move === 'run') ? travelled(P, t) : null };
    // a real-looking person unless asked for the old mannequin; the mannequin while the body is still loading
    const real = P.body !== 'mannequin' ? realPerson(o, t) : null;
    if (real) {
      World.poseHook?.(real, P, t);
      blinkLids(real, blinkAt(P, t));
      const mouth = mouthAt(P, t);
      shapeMouth(real, mouth, t);
      World.faceHook?.(real, P, t, mouth);
      // clothes let go to move of themselves: they need how the body stood a moment ago too
      if (typeof Human !== 'undefined' && Human?.cloth && +P.who?.wear?.live) Human.cloth.live(real, P, t, k => bare(P, k), k => World.standing(P, k));
      if (typeof Human !== 'undefined' && Human?.hairMoves && P.body === 'human') Human.hairMoves.live(real, P, t, k => bare(P, k), k => World.standing(P, k));
      g.add(real);
      // on a board: side-on to it, both going up together in a trick
      if (SKATE.includes(P.move)) { const b = boardFor(P, t); real.position.y = b.position.y; g.add(b); }
    } else g.add(person(o, t));
    g.scale.setScalar(M); return g;
  };

  // ----- a crowd -----
  const SHIRTS = ['#2f5d8a', '#b23a3a', '#e6e2d6', '#1f1f24', '#4f7a3a', '#c98a2b', '#6b4a8a', '#2a8a8a', '#d8d0c0', '#8a2b4f'];
  const PANTS = ['#2b2b33', '#3b4a63', '#5a4a3a', '#1a1a1a', '#7a7a80', '#2c3a2c'], SKINS = ['#8d5524', '#c68642', '#e0ac69', '#f1c27d', '#ffdbac', '#5c3a21'];
  function rng(seed) { let s = seed >>> 0 || 1; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; }
  World.custom.crowd = (P, t = 0) => {
    if (P.asset === 'mannequin') P = { ...P, asset: '', body: 'mannequin' };
    // everyone: each person one of all fourteen photographed people, picked with a dice of their own, so the rest of
    // the crowd (where they walk, how fast, how tall) is the same as with two faces
    const everyone = P.asset === 'everyone'; if (everyone) P = { ...P, asset: '' };
    const g = new T.Group(), n = clamp(Math.round(+P.count || 20), 1, 200), [w, , d] = (P.size || [12, 1, 8]).map(Number), r = rng(+P.seed || 7), move = P.move || 'walk';
    for (let i = 0; i < n; i++) {
      const x0 = (r() - .5) * w, z0 = (r() - .5) * d, speed = move === 'run' ? 3 + r() * 1.5 : move === 'walk' ? 1.1 + r() * .5 : 0;
      // which way they go: along a long, narrow area (a pavement), its length, either way, a little off straight; in a
      // squarer one, any way
      const long = Math.max(w, d) > Math.min(w, d) * 2.5, along0 = d >= w ? 0 : Math.PI / 2;
      const a = long ? along0 + (r() < .5 ? 0 : Math.PI) + (r() - .5) * .12 : r() * Math.PI * 2;
      const h = 1.58 + r() * .35, ph = r();
      const look = { shirt: SHIRTS[Math.floor(r() * SHIRTS.length)], pants: PANTS[Math.floor(r() * PANTS.length)], skin: SKINS[Math.floor(r() * SKINS.length)], hairColor: r() > .7 ? '#7a5a3a' : '#16100c' };
      // each goes back and forth along the part of their line that lies inside the area, turning at its ends: never
      // stopped at an edge with their legs still walking
      const dx = Math.sin(a), dz = Math.cos(a), lim = (p0, dd, half) => Math.abs(dd) < 1e-6 ? [-1e9, 1e9] : [(-half - p0) / dd, (half - p0) / dd].sort((p, q) => p - q);
      const [ax0, ax1] = lim(x0, dx, w / 2), [az0, az1] = lim(z0, dz, d / 2), lo = Math.max(ax0, az0), hi = Math.min(ax1, az1), span = Math.max(.01, hi - lo);
      const s = speed * t + ph * span * 2, leg = ((s % (span * 2)) + span * 2) % (span * 2), back = leg > span, along = lo + (back ? span * 2 - leg : leg);
      // real-looking men and women, mixed (the mannequin only while their bodies load, or if asked for)
      const who = { ...look, body: r() < .5 ? 'woman' : 'man', move, phase: ph * 4, dist: speed ? s : null };
      who.height = who.body === 'woman' ? 1.55 + (h - 1.58) * .6 : 1.66 + (h - 1.58) * .6;
      if (everyone) { const set = PEOPLE[who.body === 'woman' ? 'f' : 'm']; who.body = set[Math.floor(rng((+P.seed || 7) * 7919 + i * 104729)() * set.length)]; }
      const node = P.asset ? World.custom.model({ asset: P.asset, clip: P.clip, clipOffset: ph * 3, clipSpeed: P.clipSpeed }, t)
        : (P.body !== 'mannequin' && realPerson(who, t)) || person({ ...look, height: h, move, phase: ph * 4, dist: speed ? s : null }, t);
      if (!node) continue;
      const holder = new T.Group(); holder.add(node);
      const x = x0 + dx * along, z = z0 + dz * along;
      holder.position.set(x * M, 0, z * M); holder.rotation.y = a + (back ? Math.PI : 0); if (!P.asset) holder.scale.setScalar(M);
      g.add(holder);
    }
    return g;
  };
  World.PARTS.push('car', 'person', 'crowd');
  SceneEd.add('car', { type: 'car', finish: 'paint', color: '#c0392b', face: 'travel' }, 'Car');
  SceneEd.add('person', { type: 'person', move: 'walk', face: 'travel', height: 1.75 }, 'Person');
  SceneEd.add('crowd', { type: 'crowd', count: 24, move: 'walk', size: [14, 1, 10] }, 'Crowd');

  // ----- the inspector -----
  const opt = (k, v, list) => `<select data-k="${k}">${list.map(([a, b]) => `<option value="${a}"${String(v ?? '') === a ? ' selected' : ''}>${b}</option>`).join('')}</select>`;
  const color = (k, v, label) => `<label class="f"><span>${label}</span><input type="color" data-k="${k}" value="${v}"></label>`;
  // Source clips are cued in the same model Animation inspector. Before
  // the first cue (or after removing all cues), the original single-clip
  // fields keep their exact behavior. An edit on a cued model writes the
  // clip at the current world playhead, just like ordinary Pose keys.
  const clipEsc=v=>String(v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  const clipAtKey=(keys,t)=>keys.find(k=>Math.abs(k.t-t)<.005),
    plainCue=({base,...cue})=>cue;
  function writeClipCue(P,patch={}){
    const keys=World.modelClipKeys(P),t=Math.round(SceneEd.time*1000)/1000,old=clipAtKey(keys,t);
    if(!old&&keys.length>=512){status('At most 512 clip keys');return false;}
    const cue={...plainCue(old||World.modelClipCue(P,t)),...patch,t};
    P.clipKeys=[...keys.filter(k=>Math.abs(k.t-t)>=.005).map(plainCue),cue].sort((a,b)=>a.t-b.t);
    return true;
  }
  function clipControls(P,clips){
    const keys=World.modelClipKeys(P),keyed=keys.length>0,t=SceneEd.time,current=clipAtKey(keys,t)||World.modelClipCue(P,t),
      attr=keyed?'data-clip-cue':'data-k',
      select=(k,v,items)=>`<select ${attr}="${k}">${items.map(([a,b])=>`<option value="${clipEsc(a)}"${String(v??'')===String(a)?' selected':''}>${clipEsc(b)}</option>`).join('')}</select>`;
    return `<div class="hd">Animation</div><label class="f"><span>Clip</span>${select('clip',current.clip,[['','None'],...clips.map(c=>[c,c])])}</label>
      <label class="f"><span>Speed</span><input type="number" step=".05" ${attr}="clipSpeed" value="${current.clipSpeed}"></label>
      <label class="f"><span>Start at s</span><input type="number" step=".05" ${attr}="clipOffset" value="${current.clipOffset}"></label>
      <label class="f"><span>Plays</span>${select('clipOnce',current.clipOnce?'1':'',[['','Round and round'],['1','Once']])}</label>
      ${keyed?`<label class="f"><span>Blend in s</span><input type="number" min="0" max="10" step=".05" data-clip-cue="blend" value="${current.blend}" title="Crossfade from the clips that were playing"></label>`:''}
      <div class="acts"><button class="tb small" data-clip-act="key" title="Start this source clip at the playhead">Key clip here</button>
      ${clipAtKey(keys,t)?'<button class="tb small" data-clip-act="remove">Remove clip key</button>':''}</div>
      ${keyed?`<p class="note">${keys.length} clip key${keys.length===1?'':'s'}: ${keys.map(k=>k.t.toFixed(2)+'s').join(', ')}. Each clip starts at its key.</p>`:''}`;
  }
  SceneEd.extras.push({
    inspector(P) {
      if (P.type === 'car') return `<div class="hd">Car</div><label class="f"><span>Kind</span>${opt('model', P.model || 'sedan', CAR_KINDS)}</label><label class="f"><span>Lights</span>${opt('lights', P.lights === false ? 'off' : '', [['', 'On'], ['off', 'Off']])}</label>
        <label class="f"><span>Beams</span>${opt('beams', P.beams ? '1' : '', [['', 'None'], ['1', 'Light the road (night)']])}</label>
        <p class="note">Key its place two or more times and it drives: its wheels turn and steer, and it faces the way it goes.</p>`;
      if (P.type === 'person') return `<div class="hd">Person</div><label class="f"><span>Body</span>${opt('body', P.body || 'man', BODY_CHOICES)}</label>
        <label class="f"><span>Does</span>${opt('move', P.move || 'idle', MOVES)}</label>
        <label class="f"><span>Height m</span><input type="number" step=".01" data-k="height" value="${+P.height || 1.75}"></label>
        ${isPhoto(P.body) ? `<label class="f"><span>Says</span><textarea data-k="say" rows="2" placeholder="Words they say">${Array.isArray(P.say) ? '' : (P.say || '').replace(/</g, '&lt;')}</textarea></label>
        ${Array.isArray(P.say) ? `<p class="note">${P.say.length} line${P.say.length > 1 ? 's' : ''} to say, set by an agent.</p>` : ''}
        <label class="f"><span>From s</span><input type="number" step=".1" data-k="sayAt" value="${+P.sayAt || 0}"></label>
        ${typeof Voices !== 'undefined' ? Voices.box(P) : ''}
        ${P.speaker ? '' : `<label class="f"><span>Mouth follows</span>${opt('voice', P.voice || '', [['', 'The words alone'], ['mix', 'The soundtrack'], ...(S.audioTracks || []).map(T => [T.id, T.name || 'A track'])])}</label>`}` : ''}
        ${isPhoto(P.body) ? `<label class="f"><span>Blinks</span>${opt('blink', P.blink === false || P.blink === 'off' ? 'off' : '', [['', 'Now and then'], ['off', 'Never']])}</label>` : ''}
        <label class="f"><span>Outfit</span>${opt('outfit', P.outfit || '', [['', 'Clothes'], ['holo', 'Holographic shards'], ['chrome', 'Chrome'], ['glow', 'Glowing'], ['gold', 'Gold']])}</label>
        ${/^(classic|mannequin)/.test(P.body || '') ? color('skin', P.skin || '#c8906e', 'Skin') + color('shirt', P.shirt || '#2f5d8a', 'Top') + color('pants', P.pants || '#2b2b33', 'Trousers') + color('hairColor', P.hairColor || '#1c140e', 'Hair') + color('shoes', P.shoes || '#1a1a1a', 'Shoes')
          : '<p class="note">They wear their own clothes and hair. The classic man and woman take any colours.</p>'}
        <p class="note">Key their place to send them somewhere: walking or running, their steps keep pace with how far they go. Pose turns any joint by hand, over what they are doing.</p>`;
      if (P.type === 'crowd') { const models = Object.entries(S.assets || {}).filter(([, a]) => a.kind === 'model').map(([id, a]) => [id, a.name]);
        return `<div class="hd">Crowd</div><label class="f"><span>People</span><input type="number" step="1" min="1" max="200" data-k="count" value="${+P.count || 20}"></label>
        <label class="f"><span>Do</span>${opt('move', P.move || 'walk', MOVES.filter(m => m[0] !== 'sit'))}</label>
        <label class="f"><span>Mix</span><input type="number" step="1" data-k="seed" value="${+P.seed || 7}" title="Another number, another crowd"></label>
        <label class="f"><span>As</span>${opt('asset', P.asset || '', [['', 'People'], ['everyone', 'People (everyone)'], ['mannequin', 'Mannequins'], ...models])}</label>
        ${P.asset ? `<label class="f"><span>Clip</span>${opt('clip', P.clip || '', [['', 'None'], ...World.clipsOf(P.asset).map(c => [c, c])])}</label>` : ''}
        <p class="note">They come and go across its size (width and depth, in metres).</p>`; }
      if (P.type === 'model') { const clips = World.clipsOf(P.asset),face=World.modelInfo(P.asset)?.face;
        return (clips.length?clipControls(P,clips):'')+
        (face?.speech?`<div class="hd">Dialogue</div><label class="f"><span>Says</span><textarea data-k="say" rows="2" placeholder="Words they say">${typeof P.say==='string'?P.say.replace(/&/g,'&amp;').replace(/</g,'&lt;'):''}</textarea></label>
        ${Array.isArray(P.say)?`<p class="note">${P.say.length} timed lines</p>`:''}
        <label class="f"><span>From s</span><input type="number" step=".1" data-k="sayAt" value="${+P.sayAt||0}"></label>
        ${P.speaker?'':`<label class="f"><span>Mouth follows</span>${opt('voice',P.voice||'',[['','The words alone'],['mix','The soundtrack'],...(S.audioTracks||[]).map(T=>[T.id,T.name||'A track'])])}</label>`}`:'')+
        (face?.blink?`<label class="f"><span>Blinks</span>${opt('blink',P.blink===true||P.blink==='on'?'on':'',[['','Use clip'],['on','Add natural blinks']])}</label>`:''); }
      return '';
    },
    input(i,P){
      const k=i.dataset.clipCue;if(!k||P.type!=='model')return false;
      const clips=World.clipsOf(P.asset);let v;
      if(k==='clip'){v=i.value;if(v&&!clips.includes(v))return true;}
      else if(k==='clipOnce')v=i.value==='1';
      else if(k==='clipSpeed'||k==='clipOffset'||k==='blend'){
        if(!Number.isFinite(+i.value))return true;
        v=k==='blend'?Math.max(0,Math.min(10,+i.value)):k==='clipSpeed'?Math.max(-100,Math.min(100,+i.value)):Math.max(-86400,Math.min(86400,+i.value));
      }else return false;
      writeClipCue(P,{[k]:v});return true;
    },
    click(b){
      const a=b.dataset.clipAct,P=SceneEd.selected;if(!a||P?.type!=='model')return false;
      if(a==='key'){if(writeClipCue(P))SceneEd.record();return true;}
      if(a==='remove'){
        const t=SceneEd.time,keys=World.modelClipKeys(P).filter(k=>Math.abs(k.t-t)>=.005).map(plainCue);
        if(keys.length)P.clipKeys=keys;else delete P.clipKeys;SceneEd.record();return true;
      }
      return false;
    },
  });
  // the inspector's values come back as text: what they mean
  const was = World.custom.car;
  World.custom.car = (P, t) => was({ ...P, lights: P.lights === 'off' || P.lights === false ? false : true, beams: P.beams === '1' || P.beams === true }, t);
  return { pose, person, realPerson, travelled, MOVES, mouthAt, wordsOf, lineEnd, soundsOf, align, blinkAt, GESTURES, strideOf: (h, r, v) => strideOf({ hipsY: .896 * h / 1.75 }, r, v), isPhoto, BODY_CHOICES, legsOf };
})();
