// ---------- night, weather and effects ----------
// What makes a 3D world a night out or a storm: rain falling round the camera, wet ground that mirrors every light
// in its puddles, neon signs, lit buildings, and effects you place: smoke, fire, an explosion at a moment you choose,
// sparks, and dust thrown up from the ground. Every particle's place is worked out from the world's time alone, so
// scrubbing and exports show the same thing.
const FX = (() => {
  const T = window.RiptideThree, M = World.M, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), deg = v => v * Math.PI / 180;
  const NOISE = `float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    float vn(vec2 p) { vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3. - 2. * f); return mix(mix(h21(i), h21(i + vec2(1, 0)), u.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), u.x), u.y); }`;

  // ----- rain: streaks falling in a box that goes where the camera goes -----
  function rainLines(n = 8000) {
    const seed = new Float32Array(n * 2 * 3), end = new Float32Array(n * 2);
    let s = 9; const r = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
    for (let i = 0; i < n; i++) { const a = r(), b = r(), c = r(); for (let k = 0; k < 2; k++) { seed.set([a, b, c], (i * 2 + k) * 3); end[i * 2 + k] = k; } }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(seed, 3)); g.setAttribute('aEnd', new T.BufferAttribute(end, 1));
    const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, fog: false,
      uniforms: { uTime: { value: 0 }, uCam: { value: new T.Vector3() }, uGround: { value: 0 }, uWind: { value: 0 }, uCol: { value: new T.Color(.7, .75, .8) } },
      vertexShader: `uniform float uTime, uGround, uWind; uniform vec3 uCam; attribute float aEnd; varying float vA;
        void main() { vec3 box = vec3(30., 16., 30.) * 100.; float fall = 900. + position.z * 300.;
          vec3 p = vec3(position.x * box.x + uWind * 60. * uTime, mod(position.y * box.y - uTime * fall, box.y), position.z * box.z);
          p.x = mod(p.x - uCam.x + box.x / 2., box.x) + uCam.x - box.x / 2.; p.z = mod(p.z - uCam.z + box.z / 2., box.z) + uCam.z - box.z / 2.; p.y += uGround;
          p += aEnd * vec3(-uWind * 2., fall * .045, 0.);
          vec4 mv = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv; vA = smoothstep(6000., 200., -mv.z) * (.35 + .65 * position.z); }`,
      fragmentShader: 'uniform vec3 uCol; varying float vA; void main() { gl_FragColor = vec4(uCol, vA * .55); }' });
    const l = new T.LineSegments(g, m); l.frustumCulled = false; return l;
  }

  // ----- wet ground: a mirror over it, showing through in puddles and as a sheen -----
  function wetMirror() {
    const r = new T.Reflector(new T.PlaneGeometry(1, 1), { textureWidth: 1024, textureHeight: 1024, clipBias: .003, color: 0xffffff });
    r.rotation.x = -Math.PI / 2;
    const m = r.material; m.polygonOffset = true; m.polygonOffsetFactor = -6; m.polygonOffsetUnits = -12; m.transparent = true; m.uniforms.uWet = { value: .5 };
    m.vertexShader = m.vertexShader.replace('void main() {', 'varying vec3 vW;\nvoid main() { vW = (modelMatrix * vec4(position, 1.)).xyz;');
    m.fragmentShader = m.fragmentShader.replace('varying vec4 vUv;', `varying vec4 vUv; varying vec3 vW; uniform float uWet; ${NOISE}`)
      .replace('gl_FragColor = vec4( blendOverlay( base.rgb, color ), 1.0 );', `vec2 q = vW.xz / 100.; float pud = smoothstep(.45, .62, vn(q * .35) * .65 + vn(q * 1.3) * .35);
        float ripple = vn(q * 9.) * .15; float a = uWet * mix(.18, .85, pud) * (1. - ripple);
        gl_FragColor = vec4(base.rgb * .9, a);`);
    m.needsUpdate = true; r.frustumCulled = false; return r;
  }

  World.stageHooks.push(({ B, o, t, ground, cam, k }) => {
    // rain
    const rain = clamp(+o.rain || 0, 0, 100);
    if (rain > 0 && !B.rainFx) { B.rainFx = rainLines(); B.scene.add(B.rainFx); }
    if (B.rainFx) { B.rainFx.visible = rain > 0; const u = B.rainFx.material.uniforms; u.uTime.value = t; u.uCam.value.copy(cam.position); u.uGround.value = ground; u.uWind.value = +o.wind || 0;
      B.rainFx.geometry.setDrawRange(0, Math.round(rain * 80) * 2); }
    // wet ground
    const wet = o.ground !== 'ocean' && o.ground !== 'none' ? clamp(+o.wet || 0, 0, 100) / 100 : 0;
    if (wet > 0 && !B.wetFx) { B.wetFx = wetMirror(); B.scene.add(B.wetFx); }
    if (B.wetFx) { B.wetFx.visible = wet > 0; B.wetFx.position.set(cam.position.x, ground + 2.4, cam.position.z); B.wetFx.scale.setScalar(40000); B.wetFx.material.uniforms.uWet.value = wet; }
    if (B.land?.material) { const m = B.land.material; m.userData.dry ??= m.roughness; m.roughness = m.userData.dry * (1 - wet * .8); m.envMapIntensity = 1 + wet * 1.5; }
    // the size of a point on the screen, for effects' particles
    const px = (S.h * (k || 1)) / (2 * Math.tan(deg(cam.fov) / 2));
    B.props?.traverse(n => { if (n.userData.fxMat) n.userData.fxMat.uniforms.uPx.value = px; });
  });

  // ----- effects: particles from a place, each from its own birth time -----
  const KINDS = [['smoke', 'Smoke'], ['fire', 'Fire'], ['explosion', 'Explosion'], ['sparks', 'Sparks'], ['dust', 'Dust from the ground'], ['steam', 'Steam'], ['tendril', 'Tendril (a twisting column of sparkles)'],
    ['lightning', 'Lightning (a strike from the sky)'], ['blast', 'Blast (blocks thrown out, a scorched crater)'], ['splash', 'Splash (water thrown up, once, then hanging spray)'], ['emitter','Editable particle emitter']];
  const KIND = { smoke: 0, fire: 1, sparks: 2, dust: 3, explosion: 4, steam: 5, tendril: 6, splash: 7 };
  const LIFE = { smoke: 5, fire: 1.1, sparks: 1.4, dust: 2.6, explosion: 6, steam: 3, tendril: 6, splash: 7 };
  const fxCache = new Map();
  function fxPoints(n) {
    const seed = new Float32Array(n * 4); let s = 3; const r = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
    for (let i = 0; i < n * 4; i++) seed[i] = r();
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('aSeed', new T.BufferAttribute(seed, 4));
    const idx = new Float32Array(n); for (let i = 0; i < n; i++) idx[i] = i / n; g.setAttribute('aIdx', new T.BufferAttribute(idx, 1));
    return g;
  }
  const FX_VERT = `uniform float uTime, uLife, uSize, uStart, uWind, uPx, uTintOn, uRate; uniform vec3 uTint; uniform int uKind; attribute vec4 aSeed; attribute float aIdx;
    varying vec3 vCol; varying float vA, vSoft;
    vec3 fireCol0(float a) { return mix(mix(vec3(1., .92, .7) * 9., vec3(1., .42, .08) * 5., smoothstep(0., .35, a)), vec3(.25, .08, .02), smoothstep(.35, .9, a)); }
    // a colour of its own (a purple blast): the same light and dark, in that colour, white at the hottest
    vec3 fireCol(float a) { vec3 f = fireCol0(a); float l = dot(f, vec3(.3, .6, .1));
      return mix(f, mix(uTint * l * 1.4, vec3(l), smoothstep(5., 9., l) * .5), uTintOn); }
    void main() {
      vec4 s = aSeed; float age, a; vec3 p = vec3(0.); float size = .3; vCol = vec3(.5); vA = 1.; vSoft = 1.;
      if (uKind == 7) {
        // a splash, once from uStart (uRate under 1 is slow motion): a sheet of water thrown up and out in drops
        // that fall back, and the spray it leaves hanging in the air, drifting with the wind and thinning out
        age = (uTime - uStart) * uRate - s.w * .06; a = age / uLife;
        if (age < 0. || a > 1.) { gl_PointSize = 0.; gl_Position = vec4(2., 2., 2., 1.); return; }
        float ang = s.x * 6.2832;
        if (aIdx < .62) { float up = (6. + s.y * 9.) * uSize, reach = (1.2 + s.z * 3.4) * uSize;
          float fall = 2. * up / 9.8, tt = min(age, fall);
          p = vec3(cos(ang) * reach * tt, max(0., up * tt - 4.9 * tt * tt), sin(ang) * reach * tt);
          size = (.03 + .06 * s.z) * uSize; vCol = vec3(.92, .95, .97) * 1.15; vA = (1. - smoothstep(.75, 1., age / fall)) * .85; vSoft = .6; }
        else { float r = (.6 + s.z * 4.) * uSize * (.45 + age * .3), rise = (1.5 + s.y * 7.5) * (1.1 - s.z * .8) * uSize * (1. - exp(-age * 1.2));
          p = vec3(cos(ang) * r + uWind * age * .5, rise, sin(ang) * r);
          size = uSize * (.35 + age * .45) * (.5 + .6 * s.x); vCol = vec3(.9, .92, .94); vA = smoothstep(0., .3, age) * (1. - smoothstep(.3, 1., a)) * .085; vSoft = 2.; }
      } else if (uKind == 4) { age = uTime - uStart - s.w * .08; a = age / uLife;
        if (age < 0. || a > 1.) { gl_PointSize = 0.; gl_Position = vec4(2., 2., 2., 1.); return; }
        vec3 dir = normalize(s.xyz - .5 + vec3(0., .25, 0.));
        if (aIdx < .55) { float r = uSize * 2.6 * (1. - exp(-age * 5.)) * (.4 + .6 * s.w); p = dir * r + vec3(uWind * age * .3, age * .9 * uSize, 0.);
          size = uSize * (.7 + age * 1.6) * (.6 + .4 * s.x); float b = smoothstep(.0, 1.6, age);
          vCol = mix(fireCol(age / 1.4), vec3(.09, .085, .08), b); vA = (1. - smoothstep(.55, 1., a)) * mix(.95, .6, b); vSoft = 1. + b; }
        else if (aIdx < .8) { vec3 v = (s.xyz - .5) * vec3(26., 14., 26.) * uSize / 3. + vec3(0., 6., 0.); p = v * age + vec3(0., -4.9 * age * age, 0.);
          size = .07; vCol = mix(vec3(1., .65, .25), uTint, uTintOn) * 6.; vA = 1. - smoothstep(.0, .35, a); vSoft = .5; }
        else { float d = max(0., age - .5); p = (s.xyz - .5) * uSize * 3. + vec3(uWind * d * .6, d * 1.3 * uSize, 0.); size = uSize * (1.2 + d * .9);
          vCol = vec3(.1); vA = smoothstep(.0, .6, d) * (1. - smoothstep(.4, 1., a)) * .7; vSoft = 2.; }
      } else {
        age = mod(uTime + aIdx * uLife + s.w * .3, uLife); a = age / uLife;
        if (uKind == 0 || uKind == 5) { p = vec3((s.x - .5) * .3, 0., (s.z - .5) * .3) * uSize + vec3(uWind * age * .5, age * (uKind == 5 ? 1.6 : 1.1) * uSize, 0.) + vec3(s.x - .5, 0., s.y - .5) * age * .35 * uSize;
          size = uSize * mix(.3, uKind == 5 ? 1.6 : 2.6, a); vCol = uKind == 5 ? vec3(.85) : vec3(.16); vA = smoothstep(0., .12, a) * pow(1. - a, 1.4) * (uKind == 5 ? .35 : .55); vSoft = 2.; }
        else if (uKind == 1) { p = vec3((s.x - .5) * .5, 0., (s.z - .5) * .5) * uSize * (1. - a) + vec3(uWind * age * .2 + sin(age * 9. + s.y * 6.) * .05, age * 2.1 * uSize, 0.);
          size = uSize * mix(.75, .15, a) * (.6 + .4 * s.y); vCol = fireCol(a * .7); vA = (1. - a) * smoothstep(0., .1, a); vSoft = 1.; }
        else if (uKind == 2) { vec3 v = vec3((s.x - .5) * 3., 2.5 + s.y * 3.5, (s.z - .5) * 3.) * uSize; p = v * age + vec3(0., -4.9 * age * age, 0.);
          size = .05 * uSize; vCol = mix(vec3(1., .7, .3), uTint, uTintOn) * 7.; vA = 1. - a; vSoft = .5; }
        else if (uKind == 6) {
          // a tendril: sparkles climbing a column that twists and sways, thick ribbons of them, as if smoke were made of stars
          float h = a * 14. * uSize, tw = h * .55 + uTime * .8, rib = floor(s.z * 3.) * 2.094, sway = sin(h * .35 + uTime * .6) * .9 * uSize;
          float r = (.35 + .25 * sin(h * .8 + s.y * 6.)) * uSize * (.6 + .8 * s.x);
          p = vec3(cos(tw + rib) * r + sway + uWind * a * 2., h, sin(tw + rib) * r);
          size = .07 * uSize * (.5 + s.y); vCol = mix(vec3(.75, .62, 1.), vec3(1.), s.w) * (2.5 + 3. * step(.93, s.x));
          vA = smoothstep(0., .08, a) * (1. - smoothstep(.85, 1., a)) * (.5 + .5 * sin(uTime * 9. + s.y * 40.)); vSoft = .5; }
        else { float ang = s.x * 6.2832, r = (.4 + age * 2.6) * uSize * (.6 + .4 * s.y); p = vec3(cos(ang) * r, s.z * .5 * age * uSize, sin(ang) * r);
          size = uSize * mix(.4, 2.2, a); vCol = vec3(.42, .36, .28); vA = sin(a * 3.1416) * .45; vSoft = 2.; }
      }
      vec4 mv = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv;
      gl_PointSize = clamp(size * 100. * uPx / max(1., -mv.z), 0., 512.); }`;
  const FX_FRAG = `${NOISE} varying vec3 vCol; varying float vA, vSoft;
    void main() { vec2 c = gl_PointCoord - .5; float d = length(c); if (d > .5) discard;
      float puff = vSoft > 1.5 ? (.7 + .3 * vn(gl_PointCoord * 4. + vA * 3.)) : 1.;
      float a = vA * smoothstep(.5, .5 - .35 * min(vSoft, 1.), d) * puff; gl_FragColor = vec4(vCol, a); }`;
  // ----- lightning: a jagged bolt from the sky to this spot, with forks, flickering for as long as it lasts -----
  const boltCache = new Map();
  function bolt(P, seed) {
    const reach = clamp(+P.reach || 60, 5, 400), key = `${P.id}|${seed}|${reach}|${+P.scale || 1}`;
    if (boltCache.has(key)) return boltCache.get(key);
    let s = (seed * 9301 + 49297) >>> 0; const r = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
    const w = clamp(+P.scale || 1, .2, 10), parts = [];
    // a path down from the sky, kinked at every step; forks leave it and fade out
    const path = (from, to, steps, jag) => { const pts = [from.clone()];
      for (let i = 1; i < steps; i++) { const k = i / steps, p = from.clone().lerp(to, k); p.x += (r() - .5) * jag; p.z += (r() - .5) * jag; pts.push(p); }
      pts.push(to.clone()); return pts; };
    const main = path(new T.Vector3((r() - .5) * reach * .25, reach, (r() - .5) * reach * .25), new T.Vector3(0, 0, 0), 26, reach * .07);
    const tube = (pts, rad) => { const curve = new T.CatmullRomCurve3(pts, false, 'catmullrom', 0); return new T.TubeGeometry(curve, pts.length * 3, rad, 5, false); };
    parts.push([tube(main, .06 * w), 1]); parts.push([tube(main, .32 * w), .18]);
    for (let f = 0; f < 4; f++) { const at = main[4 + Math.floor(r() * 16)], dir = new T.Vector3((r() - .5), -.6 - r(), (r() - .5)).normalize();
      const end = at.clone().addScaledVector(dir, reach * (.12 + r() * .18)); parts.push([tube(path(at, end, 9, reach * .04), .035 * w), .8]); }
    boltCache.set(key, parts); if (boltCache.size > 60) boltCache.delete(boltCache.keys().next().value);
    return parts;
  }
  function lightning(P, t) {
    const g = new T.Group(), start = +P.start || 0, dur = clamp(+P.length || .6, .05, 60), age = t - start, col = new T.Color(P.color || '#c9a2ff');
    if (age < 0 || age > dur) return g;
    // a new bolt every few frames, and dark gaps between flashes
    const flick = Math.floor(age * 14), on = (Math.sin(flick * 12.9898) * 43758.5453 % 1 + 1) % 1 > .22 || age < .08;
    if (!on) return g;
    for (const [geo, a] of bolt(P, flick % 5)) {
      const m = new T.Mesh(geo, new T.MeshBasicMaterial({ color: col.clone().multiplyScalar(a > .5 ? 6 : 2.5), transparent: true, opacity: a, blending: T.AdditiveBlending, depthWrite: false, fog: false }));
      m.scale.setScalar(M); g.add(m); }
    const l = new T.PointLight(col, 40 * Math.exp(-((age % .25) * 8)), 14 * M, 0); l.position.y = 2 * M; g.add(l);
    return g;
  }

  // ----- a blast: blocks thrown up and out, tumbling and coming to rest, a scorched crater where it went off -----
  const debrisCache = new Map(), scorchMats = new Map();
  function blast(P, t) {
    const g = new T.Group(), start = +P.start || 0, age = t - start, size = clamp(+P.scale || 1, .2, 20), n = Math.round(clamp(+P.amount || 60, 1, 100) * 1.2);
    // the crater: a dark, uneven bowl of scorch on the ground, there from the moment it goes off
    if (age >= 0) {
      const key = String(P.color || '#2a1f26'); let sm = scorchMats.get(key);
      if (!sm) { sm = new T.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, uniforms: { uCol: { value: new T.Color(key) }, uGlow: { value: new T.Color('#ff6a2a') }, uAge: { value: 0 } },
          vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
          fragmentShader: `${NOISE} uniform vec3 uCol, uGlow; uniform float uAge; varying vec2 vUv;
            void main(){ vec2 q = vUv * 2. - 1.; float r = length(q) + (vn(q * 4.) - .5) * .35; if (r > 1.) discard;
              float a = smoothstep(1., .55, r); vec3 c = mix(uCol * .25, uCol, smoothstep(.2, .9, r)); c += uGlow * 3. * exp(-uAge * 1.5) * smoothstep(.6, .1, r) * vn(q * 9. + uAge);
              gl_FragColor = vec4(c, a * .92); }` }); scorchMats.set(key, sm); }
      sm = sm.clone(); sm.uniforms.uAge.value = age;
      const disc = new T.Mesh(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), sm); disc.scale.setScalar(size * 6 * M); disc.position.y = .02 * M; g.add(disc);
    }
    // the debris: cubes of the ground's colour, each its own throw, tumbling until they land
    const key = `${P.id}|${n}`; let inst = debrisCache.get(key);
    if (!inst) { inst = new T.InstancedMesh(new T.BoxGeometry(1, 1, 1), new T.MeshStandardMaterial({ color: new T.Color(P.debris || '#8a6a45'), roughness: .9 }), n); inst.castShadow = true; inst.frustumCulled = false; debrisCache.set(key, inst); }
    inst.material.color.set(P.debris || '#8a6a45');
    let s = 77; const r = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296, m = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), v = new T.Vector3(), sc = new T.Vector3();
    for (let i = 0; i < n; i++) {
      const a = r() * Math.PI * 2, out = (2 + r() * 6) * size, up = (5 + r() * 9) * Math.sqrt(size), cube = (.25 + r() * .35) * size, spin = (r() - .5) * 14;
      if (age < 0) { m.makeScale(0, 0, 0); inst.setMatrixAt(i, m); continue; }
      const land = 2 * up / 9.8, tt = Math.min(age, land), x = Math.cos(a) * out * tt, z = Math.sin(a) * out * tt, y = Math.max(cube / 2, up * tt - 4.9 * tt * tt + cube / 2);
      e.set(spin * tt, spin * .7 * tt, spin * .4 * tt); q.setFromEuler(e); v.set(x, y, z).multiplyScalar(M); sc.setScalar(cube * M);
      m.compose(v, q, sc); inst.setMatrixAt(i, m);
    }
    inst.instanceMatrix.needsUpdate = true; g.add(inst);
    return g;
  }

  World.custom.fx = (P, t = 0) => {
    if (P.kind === 'emitter') return Particle3D.build(P,t);
    if (P.kind === 'lightning') return lightning(P, t);
    if (P.kind === 'blast') return blast(P, t);
    const kind = KIND[P.kind] != null ? P.kind : 'smoke', n = kind === 'explosion' ? 900 : kind === 'splash' ? Math.round(clamp(+P.amount || 70, 1, 100) * 30) : Math.round(clamp(+P.amount || 60, 1, 100) * (kind === 'sparks' ? 6 : kind === 'tendril' ? 40 : 4));
    const key = `${P.id}|${kind}|${n}`; let c = fxCache.get(key);
    if (!c) { const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, blending: kind === 'fire' || kind === 'sparks' || kind === 'tendril' ? T.AdditiveBlending : T.NormalBlending,
        uniforms: { uTime: { value: 0 }, uLife: { value: LIFE[kind] }, uSize: { value: 1 }, uStart: { value: 0 }, uWind: { value: 0 }, uPx: { value: 800 }, uKind: { value: KIND[kind] }, uTint: { value: new T.Color() }, uTintOn: { value: 0 }, uRate: { value: 1 } },
        vertexShader: FX_VERT, fragmentShader: FX_FRAG });
      const pts = new T.Points(fxPoints(n), m); pts.frustumCulled = false; pts.userData.fxMat = m;
      const g = new T.Group(); g.add(pts);
      if (kind === 'explosion' || kind === 'fire') { const l = new T.PointLight(0xff8a3a, 0, 0, 0); l.position.y = .8 * M; g.add(l); c = { g, m, l }; } else c = { g, m };
      fxCache.set(key, c); }
    const u = c.m.uniforms; u.uTime.value = t; u.uSize.value = clamp(+P.scale || 1, .05, 50) * (+P.size?.[0] || 1); u.uStart.value = +P.start || 0; u.uWind.value = (+P.wind || 0);
    u.uTintOn.value = P.color ? 1 : 0; if (P.color) u.uTint.value.set(P.color);
    u.uRate.value = clamp(+P.rate || 1, .05, 4);
    c.g.children[0].scale.setScalar(M);
    if (c.l) { c.l.color.set(P.color || '#ff8a3a'); const age = t - (+P.start || 0); c.l.intensity = kind === 'explosion' ? (age > 0 && age < 2 ? 40 * Math.exp(-age * 2.5) : 0) : 6 + 2 * Math.sin(t * 17) * Math.sin(t * 7.3); c.l.distance = 0; }
    return c.g;
  };

  // ----- a neon sign: glowing tubes of words -----
  const neonTex = new Map(), neonParts = new Map(), buildings = new Map();
  function neonCanvas(text, color, font) {
    const key = `${text}|${color}|${font}`; if (neonTex.has(key)) return neonTex.get(key);
    const lines = String(text || 'OPEN').split('\n'), cv = document.createElement('canvas'), g = cv.getContext('2d'), px = 120;
    g.font = `700 ${px}px ${font || 'Pacifico, "Brush Script MT", cursive'}`;
    const w = Math.ceil(Math.max(...lines.map(l => g.measureText(l).width)) + px), h = Math.ceil(lines.length * px * 1.15 + px * .8);
    cv.width = w; cv.height = h; g.font = `700 ${px}px ${font || 'Pacifico, "Brush Script MT", cursive'}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    lines.forEach((l, i) => { const y = px * .4 + (i + .5) * px * 1.15;
      g.lineJoin = 'round'; g.shadowColor = color; g.shadowBlur = 40; g.strokeStyle = color; g.lineWidth = 9; g.strokeText(l, w / 2, y);
      g.shadowBlur = 12; g.lineWidth = 4; g.strokeStyle = '#ffffff'; g.strokeText(l, w / 2, y); });
    const t = new T.CanvasTexture(cv); t.colorSpace = T.SRGBColorSpace; const out = { t, aspect: w / h }; neonTex.set(key, out); return out;
  }
  World.custom.neon = (P, t = 0) => {
    const { t: tex, aspect } = neonCanvas(P.text, P.color || '#ff2fb0', P.font), hgt = +P.size?.[1] || .8, wid = hgt * aspect;
    const on = P.flicker ? (Math.sin(t * 31.7) * Math.sin(t * 11.3 + 1) > -.35 ? 1 : .15) : 1;
    const key = `${P.id}|${P.text}|${P.color}|${hgt}`; let c = neonParts.get(key);
    if (!c) { c = { m: new T.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, side: T.DoubleSide }), g: new T.PlaneGeometry(wid, hgt) }; neonParts.set(key, c); }
    c.m.color.setScalar(clamp(+P.glow || 3, .2, 20) * on);
    const mesh = new T.Mesh(c.g, c.m); mesh.scale.setScalar(M); mesh.castShadow = false;
    const g = new T.Group(); g.add(mesh);
    if (P.lightUp !== false) { const l = new T.PointLight(new T.Color(P.color || '#ff2fb0'), 12 * on * (+P.glow || 3) / 3, 0, 0); l.position.set(0, 0, .4 * M); l.distance = 6 * M; g.add(l); }
    return g;
  };

  // ----- a building: storeys of windows, some lit -----
  const facades = new Map();
  function facade(cols, rows, lit, seed, warm) {
    const key = [cols, rows, lit, seed, warm].join('|'); if (facades.has(key)) return facades.get(key);
    const cv = document.createElement('canvas'), w = 32, h = 48; cv.width = cols * w; cv.height = rows * h; const g = cv.getContext('2d');
    const em = document.createElement('canvas'); em.width = cv.width; em.height = cv.height; const e = em.getContext('2d');
    let s = seed; const r = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
    g.fillStyle = '#8a8580'; g.fillRect(0, 0, cv.width, cv.height); e.fillStyle = '#000'; e.fillRect(0, 0, em.width, em.height);
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const on = r() < lit, tint = warm ? ['#ffd9a0', '#ffe6bf', '#fff1d6', '#b8d4ff'][Math.floor(r() * 4)] : ['#cfe3ff', '#e8f0ff', '#ffe6bf'][Math.floor(r() * 3)];
      g.fillStyle = on ? '#3a3226' : '#1c2128'; g.fillRect(x * w + 5, y * h + 8, w - 10, h - 16);
      if (on) { e.fillStyle = tint; e.globalAlpha = .55 + r() * .45; e.fillRect(x * w + 5, y * h + 8, w - 10, h - 16); e.globalAlpha = 1; }
    }
    const a = new T.CanvasTexture(cv), b = new T.CanvasTexture(em); a.colorSpace = b.colorSpace = T.SRGBColorSpace; a.anisotropy = b.anisotropy = 8;
    const out = { a, b }; facades.set(key, out); return out;
  }
  World.custom.building = P => {
    const [w, h, d] = (P.size || [12, 30, 12]).map(Number), cols = Math.max(1, Math.round(w / 2)), rows = Math.max(1, Math.round(h / 3.2));
    const key = [w, h, d, cols, rows, P.lit, P.seed, P.warm, P.glow, P.color].join('|'); let c = buildings.get(key);
    if (!c) { const f = facade(cols, rows, clamp((P.lit ?? 45) / 100, 0, 1), +P.seed || 1, P.warm !== false);
      const m = new T.MeshStandardMaterial({ map: f.a, emissive: 0xffffff, emissiveMap: f.b, emissiveIntensity: clamp(+P.glow || 1.1, 0, 20), roughness: .55, metalness: .1, color: new T.Color(P.color || '#ffffff') });
      const geo = new T.BoxGeometry(w, h, d); geo.translate(0, h / 2, 0); c = { geo, mats: [m, m, World.finish('concrete', '#3a3a3c'), World.finish('concrete', '#3a3a3c'), m, m] }; buildings.set(key, c); }
    const mesh = new T.Mesh(c.geo, c.mats); mesh.scale.setScalar(M); mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  };
  World.PARTS.push('fx', 'neon', 'building');
  SceneEd.add('fx', { type: 'fx', kind: 'smoke', amount: 60, scale: 1 }, 'Effect');
  SceneEd.add('particleEmitter',{type:'fx',kind:'emitter',name:'Particle emitter',...Particle3D.DEFAULTS},'Particle emitter');
  SceneEd.add('neon', { type: 'neon', text: 'OPEN', color: '#ff2fb0', glow: 3, size: [1, .8, 1] }, 'Neon sign');
  SceneEd.add('building', { type: 'building', size: [12, 30, 12], lit: 45, seed: 1 }, 'Building');

  const opt = (k, v, list) => `<select data-k="${k}">${list.map(([a, b]) => `<option value="${a}"${String(v ?? '') === a ? ' selected' : ''}>${b}</option>`).join('')}</select>`;
  SceneEd.extras.push({
    inspector(P) {
      if(P.type==='fx' && P.kind==='emitter')return `<div class="hd">Effect</div><label class="f"><span>Kind</span>${opt('kind',P.kind,KINDS)}</label>`+Particle3D.inspector(P);
      if (P.type === 'fx') return `<div class="hd">Effect</div><label class="f"><span>Kind</span>${opt('kind', P.kind || 'smoke', KINDS)}</label>
        <label class="f"><span>Size</span><input type="number" step=".1" data-k="scale" value="${+P.scale || 1}"></label>
        ${['explosion', 'lightning', 'blast'].includes(P.kind) ? `<label class="f"><span>Goes off at s</span><input type="number" step=".05" data-k="start" value="${+P.start || 0}"></label><div class="acts"><button class="tb small" data-fx="now">Go off at the playhead</button></div>` : ''}
        ${P.kind !== 'explosion' && P.kind !== 'lightning' ? `<label class="f"><span>Amount</span><input type="number" step="5" min="1" max="100" data-k="amount" value="${+P.amount || 60}"></label>` : ''}
        ${P.kind === 'lightning' ? `<label class="f"><span>Lasts s</span><input type="number" step=".1" data-k="length" value="${+P.length || .6}"></label><label class="f"><span>From m up</span><input type="number" step="5" data-k="reach" value="${+P.reach || 60}"></label>` : ''}
        ${['explosion', 'fire', 'sparks', 'lightning'].includes(P.kind) ? `<label class="f"><span>Colour</span>${opt('color', P.color || '', [['', P.kind === 'lightning' ? 'Violet white' : 'Fire'], ['#b45cff', 'Purple'], ['#4aa8ff', 'Blue'], ['#4dff7a', 'Green'], ['#ff3b5c', 'Red'], ...(P.color && !['#b45cff', '#4aa8ff', '#4dff7a', '#ff3b5c'].includes(P.color) ? [[P.color, P.color]] : [])])}</label>` : ''}
        ${P.kind === 'blast' ? `<label class="f"><span>Debris</span><input type="color" data-k="debris" value="${P.debris || '#8a6a45'}"></label><label class="f"><span>Scorch</span><input type="color" data-k="color" value="${P.color || '#2a1f26'}"></label>` : ''}
        <label class="f"><span>Wind m/s</span><input type="number" step=".5" data-k="wind" value="${+P.wind || 0}"></label>`;
      if (P.type === 'neon') return `<div class="hd">Neon sign</div><label class="f wide"><span>Words</span><textarea data-k="text" rows="2">${esc(P.text || '')}</textarea></label>
        <label class="f"><span>Colour</span><input type="color" data-k="color" value="${P.color || '#ff2fb0'}"></label>
        <label class="f"><span>Glow</span><input type="number" step=".5" data-k="glow" value="${+P.glow || 3}"></label>
        <label class="f"><span>Flicker</span>${opt('flicker', P.flicker ? '1' : '', [['', 'Steady'], ['1', 'Flickers']])}</label>`;
      if (P.type === 'building') return `<div class="hd">Building</div><label class="f"><span>Lit %</span><input type="number" step="5" data-k="lit" value="${P.lit ?? 45}"></label>
        <label class="f"><span>Glow</span><input type="number" step=".1" data-k="glow" value="${+P.glow || 1.1}"></label>
        <label class="f"><span>Windows</span>${opt('warm', P.warm === false || P.warm === 'cool' ? 'cool' : '', [['', 'Warm'], ['cool', 'Cool']])}</label>
        <label class="f"><span>Mix</span><input type="number" step="1" data-k="seed" value="${+P.seed || 1}"></label>`;
      return '';
    },
    input(i,P){return Particle3D.input(i,P);},
    rerender(P,k){return P.type==='fx'&&['kind','emitter'].includes(k);},
    click(b) { if(Particle3D.click(b))return true; if (b.dataset.fx !== 'now') return false; const P = SceneEd.selected; if (!P) return false; P.start = Math.round(SceneEd.api ? World.worldTime(SceneEd.layer, time) * 100 : 0) / 100; SceneEd.record(); return true; },
  });
  // the inspector gives text: what it means
  const wasB = World.custom.building; World.custom.building = (P, t) => wasB({ ...P, warm: !(P.warm === 'cool' || P.warm === false) }, t);
  const wasN = World.custom.neon; World.custom.neon = (P, t) => wasN({ ...P, flicker: P.flicker === '1' || P.flicker === true }, t);

  // ----- a scene to start from: a wet neon street at night -----
  World.PRESETS.neon = { label: 'Neon night', hint: 'A wet city street at night: rain, neon, traffic, people',
    p: { sky: 'city', sunEl: 18, sunAz: 160, sunPower: 60, clouds: 60, wind: 2, ground: 'floor', groundColor: '#1a1b1e', floorFinish: '', fog: 18, dust: 0, rain: 25, wet: 85,
      eye: 1.1, heading: 4, pitch: 1, travel: 0, lens: 32, focus: 9, dof: 8, exposure: .15, bloom: 35, grain: 20, fringe: 12, ao: 30, streaks: 25, flare: 0, godrays: 0,
      letterbox: '2.39', shutter: 180, render: 'preview' },
    objects: d => {
      // a real street: tarmac between kerbs and paving, shopfronts under storeys of rooms, signs hanging out over the
      // pavement, lamp posts, cars parked along both kerbs, traffic, people walking
      const out = [{ type: 'street', name: 'Street', roadWidth: 12, pavement: 4, size: [1, 1, 240], at: [0, 0, -60] }];
      const colors = ['#ff3b6b', '#2fe0ff', '#ffb02e', '#9b6bff', '#3dff8a'], words = ['BAR', 'HOTEL', 'RAMEN', 'KARAOKE', 'OPEN', 'CLUB', 'SUSHI', 'LIVE'];
      const paint = ['#1b1d22', '#8c9096', '#e8e6e0', '#5a0f12', '#22334a', '#3a3d40'], kinds = ['sedan', 'hatch', 'suv', 'sedan'];
      for (let i = 0; i < 8; i++) for (const side of [-1, 1]) {
        const z = -4 - i * 13, w = 10 + (i * 7 + (side > 0 ? 3 : 0)) % 6, k = side > 0 ? 1 : 0;
        out.push({ type: 'building', name: `Building ${out.length}`, at: [side * (10 + w / 2), 0, z], size: [w, 16 + ((i * 13 + side * 5 + 20) % 30), 12], seed: i * 2 + k, lit: 50 });
        out.push({ type: 'sign', name: 'Sign', text: words[(i + k * 3) % 8], color: colors[(i + side + 5) % 5], at: [side * 9.3, 4.2, z + 2.5], size: [.7, 2.8, .22], wallSide: side, wallGap: .35, glow: 5, flicker: i === 3 && side > 0 ? '1' : '' });
        if (i < 6) out.push({ type: 'lamppost', name: 'Lamp post', at: [side * 6.6, .14, z - 5], turn: [0, 90 + side * 90, 0], reach: 1.6, power: 260 });
        // against the walls: bins, bags, newspaper boxes; at the kerb: hydrants, bollards, meters
        out.push({ type: 'clutter', name: 'By the wall', kinds: 'bin,bags,bags,paperbox', every: 4, seed: i * 2 + k + 1, side: side > 0 ? 'right' : 'left', at: [side * 9.45, .14, z], size: [1, 1, 12] });
        if (i % 2) out.push({ type: 'clutter', name: 'At the kerb', kinds: 'hydrant,bollard,meter,bollard', every: 5, seed: i * 7 + k + 3, at: [side * 6.55, .14, z + 1], size: [1, 1, 10] });
        if (i % 2 === 0) out.push({ type: 'car', name: 'Parked car', model: kinds[(i + k) % 4], color: paint[(i * 2 + k) % 6], lights: false, at: [side * 4.9, 0, z - 2], turn: [0, side > 0 ? 0 : 180, 0] });
      }
      out.push({ type: 'car', name: 'Car', model: 'sedan', color: '#101114', beams: '1', face: 'travel', keys: { at: [{ t: 0, v: [1.9, 0, -40] }, { t: d, v: [1.9, 0, -2] }] } });
      out.push({ type: 'car', name: 'Taxi', model: 'taxi', color: '#e8b51a', face: 'travel', keys: { at: [{ t: 0, v: [-1.9, 0, 2] }, { t: d, v: [-1.9, 0, -45] }] } });
      out.push({ type: 'crowd', name: 'People on the left', count: 12, move: 'walk', at: [-8, .14, -30], size: [2.4, 1, 50], seed: 3 });
      out.push({ type: 'crowd', name: 'People on the right', count: 12, move: 'walk', at: [8, .14, -30], size: [2.4, 1, 50], seed: 11 });
      out.push({ type: 'fx', name: 'Steam', kind: 'steam', amount: 50, scale: 1.2, at: [-3.5, 0, -18] });
      return out;
    } };
  return { KINDS };
})();
