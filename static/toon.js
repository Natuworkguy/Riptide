// ---------- characters: stylized people that act, for animated films ----------
// A "Character" prop is a cartoon person built to act on camera: a big round head with large eyes that blink, dart
// and follow what they look at, lids and brows that make the expressions, and a mouth that smiles, frowns and talks
// in step with what they say. The body stands on a skeleton with the usual bone names, so the scene editor's pose
// presets, hand posing and pose keys all work on it. It acts from a list of actions in time ("acts": walk, run,
// jump, wave, talk, cheer, think, shrug, point, take, dance, sneak, proud, look, idle), each easing into the next,
// with anticipation, squash and stretch on the big moves. Its mood (the face) comes with each act, or from its own
// list ("moods"). Everything is worked out from the world's time alone, in metres, so a frame is the same however
// it is reached. It faces +Z; its left is +X.
const Toon = (() => {
  const T = window.RiptideThree, M = World.M, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const deg = d => d * Math.PI / 180, mix = (a, b, f) => a + (b - a) * f, smooth = f => { f = clamp(f, 0, 1); return f * f * (3 - 2 * f); };
  const TAU = Math.PI * 2;

  // ----- body shapes: lengths in metres at the build's own height; the whole figure is scaled to "height" -----
  const BUILDS = {
    kid: { h: 1.2, head: .2, skull: [1, .98, .97], eye: .27, leg: .44, legR: [.058, .046], foot: [.2, .075, .09], hips: [.26, .19], waist: [.25, .18], chest: [.28, .19], torso: .3, neck: .04, arm: [.17, .16], armR: [.042, .035], hand: .058, sleeves: 'short', legs: 'shorts', hairStyle: 'spiky' },
    tiny: { h: .85, head: .2, skull: [1.02, .97, .98], eye: .3, leg: .24, legR: [.056, .046], foot: [.14, .06, .075], hips: [.25, .21], waist: [.26, .22], chest: [.24, .19], torso: .22, neck: .02, arm: [.11, .1], armR: [.04, .034], hand: .048, sleeves: 'short', legs: 'shorts', hairStyle: 'curly' },
    adult: { h: 1.75, head: .16, skull: [.94, 1.04, .98], eye: .22, leg: .78, legR: [.07, .05], foot: [.27, .09, .105], hips: [.34, .22], waist: [.31, .2], chest: [.39, .23], torso: .5, neck: .07, arm: [.28, .26], armR: [.05, .039], hand: .078, sleeves: 'long', legs: 'trousers', hairStyle: 'swoop' },
    strong: { h: 1.95, head: .15, skull: [.92, 1.06, 1], eye: .2, leg: .74, legR: [.09, .062], foot: [.31, .1, .125], hips: [.42, .28], waist: [.44, .3], chest: [.8, .44], torso: .66, neck: .1, arm: [.34, .32], armR: [.09, .068], hand: .11, sleeves: 'long', legs: 'trousers', hairStyle: 'short' },
    round: { h: 1.65, head: .16, skull: [1, .98, 1], eye: .23, leg: .58, legR: [.078, .056], foot: [.26, .09, .115], hips: [.5, .4], waist: [.62, .52], chest: [.5, .38], torso: .58, neck: .03, arm: [.26, .25], armR: [.058, .046], hand: .082, sleeves: 'long', legs: 'trousers', hairStyle: 'bald' },
    tall: { h: 1.9, head: .15, skull: [.9, 1.08, .96], eye: .22, leg: .9, legR: [.056, .041], foot: [.27, .08, .095], hips: [.28, .18], waist: [.26, .17], chest: [.34, .2], torso: .58, neck: .06, arm: [.33, .31], armR: [.039, .032], hand: .072, sleeves: 'long', legs: 'trousers', hairStyle: 'bun' },
  };
  // More human, 6–7-head proportions for the authored Anime adults.
  // Rest dimensions are passed through the same bone layout and acting clock.
  // Other styles keep exactly their previous skeleton and geometry caches.
  function characterBuild(P){
    const B=BUILDS[P.build]||BUILDS.kid;if(P.style!=='anime')return B;
    const child=['kid','tiny'].includes(P.build)||!BUILDS[P.build], f=child?.91:.755;
    return {...B,head:B.head*f,skull:[B.skull[0]*.955,B.skull[1]*1.025,B.skull[2]*.98],
      chest:[B.chest[0]*(child?1.02:1.045),B.chest[1]*.98],waist:[B.waist[0]*.97,B.waist[1]*.98]};
  }
  const BUILD_LIST = [['kid', 'Kid'], ['tiny', 'Toddler'], ['adult', 'Grown-up'], ['strong', 'Strong'], ['round', 'Round'], ['tall', 'Tall and thin']];
  const HAIR_LIST = [['short', 'Short'], ['spiky', 'Spiky'], ['swoop', 'Swept fringe'], ['bob', 'Bob'], ['bun', 'Bun'], ['ponytail', 'Ponytail'], ['curly', 'Curly'], ['bald', 'None']];
  // where the joints are, worked out from a build; a mannequin's head is a tall pill, so it sits higher and reaches
  // further up
  function layoutOf(B, man) {
    const ankle = B.foot[1] * .6, hip = ankle + B.leg, shoulder = hip + B.torso, neckTop = shoulder + B.neck, headC = neckTop + B.head * (man ? PILL.at : .8);
    return { ankle, hip, shoulder, neckTop, headC, top: headC + B.head * (man ? PILL.h + PILL.r : B.skull[1] * 1.04) };
  }
  // the mannequin's head, in head units: a pill of radius r, h from its middle to where each round end starts, with
  // sides of flat facets, its middle `at` above the top of the neck
  const PILL = { r: .85, h: .6, at: 1.25, seg: 10 };
  const STYLE_LIST = [['round', 'Round, big eyes'], ['anime', 'Anime, sculpted face'], ['mannequin', 'Low-poly mannequin, drawn eyes']];
  const OUTFIT_LIST = [['casual', 'Everyday clothes'], ['tee', 'T-shirt and trousers'], ['office', 'Suit, shirt and tie'], ['suit', 'Hero suit']];
  const MOUTH_LIST = [['', 'As the style has it'], ['full', 'Full mouth'], ['line', 'Drawn line'], ['none', 'None']];

  // ----- shapes, kept once made: a figure is built again every frame it moves -----
  // While a low-poly figure is built (LOW), every shape is made with a few flat facets instead of smooth curves, and
  // kept apart from the smooth ones.
  let LOW = false;
  const geos = new Map(), once = (k, make) => { if (LOW) k += '|lo'; let g = geos.get(k); if (!g) { g = make(); geos.set(k, g); } return g; };
  const segOf = s => LOW ? Math.max(8, Math.round(s / 3)) : s;
  const q3 = v => Math.round(v * 1000) / 1000;
  // a smooth closed shape through rings from the bottom up: [y, half width, half depth, x offset, z offset]; a ring of
  // no size is a pole
  function loft(rings, seg = 28) {
    const pos = [], idx = [], start = [], pole = r => r[1] < 1e-5 && r[2] < 1e-5;
    for (const r of rings) {
      start.push(pos.length / 3); const [y, rx, rz, ox = 0, oz = 0] = r;
      if (pole(r)) { pos.push(ox, y, oz); continue; }
      for (let s = 0; s < seg; s++) { const a = s / seg * TAU; pos.push(ox + Math.sin(a) * rx, y, oz + Math.cos(a) * rz); }
    }
    for (let i = 0; i + 1 < rings.length; i++) {
      const a = start[i], b = start[i + 1], pa = pole(rings[i]), pb = pole(rings[i + 1]);
      for (let s = 0; s < seg; s++) {
        const s1 = (s + 1) % seg;
        if (pa && pb) continue;
        if (pa) idx.push(a, b + s1, b + s);
        else if (pb) idx.push(a + s, a + s1, b);
        else idx.push(a + s, a + s1, b + s1, a + s, b + s1, b + s);
      }
    }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
  }
  // a limb: round at both ends, hanging down from 0 to -len, r1 at the top and r2 at the bottom, a little fuller in
  // the middle; flat makes it thinner front to back
  function limb(len, r1, r2, bulge = .06, flat = 1) {
    return once(`limb|${q3(len)}|${q3(r1)}|${q3(r2)}|${bulge}|${flat}`, () => {
      const ends = LOW ? 2 : 6, mids = LOW ? 3 : 8, rings = [[-len - r2, 0, 0]];
      for (let k = 1; k <= ends; k++) { const a = -Math.PI / 2 + k / ends * Math.PI / 2; rings.push([-len + Math.sin(a) * r2, Math.cos(a) * r2, Math.cos(a) * r2 * flat]); }
      for (let j = 1; j < mids; j++) { const s = j / mids, r = mix(r2, r1, s) * (1 + bulge * Math.sin(Math.PI * s)); rings.push([-len + len * s, r, r * flat]); }
      for (let k = 0; k <= ends; k++) { const a = k / ends * Math.PI / 2; rings.push([Math.sin(a) * r1, Math.cos(a) * r1, Math.cos(a) * r1 * flat]); }
      rings[rings.length - 1] = [r1, 0, 0];
      return loft(rings, LOW ? 7 : 24);
    });
  }
  // a blob through rings given as [y, width, depth, z offset], rounded off at both ends
  function blob(key, rings, seg = 32) {
    return once(key, () => {
      const out = [], first = rings[0], last = rings[rings.length - 1];
      out.push([first[0] - first[2] * .25, 0, 0, 0, first[3] || 0]);
      out.push([first[0] - first[2] * .2, first[1] / 2 * .55, first[2] / 2 * .55, 0, first[3] || 0]);
      out.push([first[0] - first[2] * .1, first[1] / 2 * .88, first[2] / 2 * .88, 0, first[3] || 0]);
      // between the given rings, on a smooth curve through all of them, so the outline has no steps or bumps
      const cr = (p0, p1, p2, p3, f) => .5 * (2 * p1 + (p2 - p0) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f + (3 * p1 - p0 - 3 * p2 + p3) * f * f * f);
      const steps = LOW ? 1 : 5;
      for (let i = 0; i + 1 < rings.length; i++) {
        const a = rings[Math.max(0, i - 1)], b = rings[i], c = rings[i + 1], d = rings[Math.min(rings.length - 1, i + 2)];
        for (let k = 0; k < steps; k++) { const f = k / steps, v = j => cr(a[j] || 0, b[j] || 0, c[j] || 0, d[j] || 0, f);
          out.push([mix(b[0], c[0], f), Math.max(1e-3, v(1)) / 2, Math.max(1e-3, v(2)) / 2, 0, v(3)]); }
      }
      out.push([last[0], last[1] / 2, last[2] / 2, 0, last[3] || 0]);
      out.push([last[0] + last[2] * .1, last[1] / 2 * .85, last[2] / 2 * .85, 0, last[3] || 0]);
      out.push([last[0] + last[2] * .18, last[1] / 2 * .5, last[2] / 2 * .5, 0, last[3] || 0]);
      out.push([last[0] + last[2] * .22, 0, 0, 0, last[3] || 0]);
      return loft(out, segOf(seg));
    });
  }
  // a blob in the spine's space, each point tied to the spine (below the waist) and the chest bone (from the ribs
  // up), with a soft blend between them where the body bends
  const trunkGeo = (key, rings, Lt) => once(key + '|skin', () => {
    const g = blob(key, rings).clone(), y = g.attributes.position, n = y.count, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
    if(key.startsWith('anime|')){
      const colors=new Float32Array(n*3),G=x=>Math.exp(-x*x);
      for(let i=0;i<n;i++){
        const x=y.getX(i),v=y.getY(i),z=y.getZ(i),u=v/Lt+.3,a=Math.atan2(x,z),r=Math.hypot(x,z),side=Math.abs(Math.sin(a)),front=Math.max(0,Math.cos(a)),back=Math.max(0,-Math.cos(a));
        // Garment drape is made of broad directional folds from the
        // shoulder/armhole to the compressed waist, with separate raised
        // ridge and recessed valley. Not uniform noise across the chest.
        const hem=G((u-.24)/.105)*(.0045*Math.sin(a*6+.65)+.0017*Math.cos(a*9-.4));
        const arm=G((u-.70)/.17)*side**5*(.004*Math.sin(u*32+Math.cos(a)*2));
        const lane=.72-.22*(1-side)+.023*Math.sin(a),reach=front*G((Math.abs(a)-.78)/.48);
        const diagonal=.009*reach*(G((u-lane)/.038)-.78*G((u-lane+.052)/.043));
        const waistLane=.38+.065*Math.sin(a*1.7-.35),waist=.0065*front*G((a-.25)/.92)*(G((u-waistLane)/.038)-.70*G((u-waistLane+.05)/.05));
        const rear=.0038*back*(G((u-.57-.03*Math.cos(a*2))/.05)-.62*G((u-.51-.03*Math.cos(a*2))/.05));
        const drape=hem+arm+diagonal+waist+rear;if(r>1e-5)y.setXYZ(i,x+(x/r)*drape,v,z+(z/r)*drape);
        // Restrained art-directed textile colour on actual vertices: the
        // crease stays legible over varied lights without a repeated noise
        // pattern or painted-on shadow that contradicts the geometry.
        const tone=clamp(.955+.025*front+5.5*(diagonal+waist+rear)+2*hem,.78,1);
        colors.set([tone,tone,tone],i*3);
      }
      g.setAttribute('color',new T.BufferAttribute(colors,3));g.computeVertexNormals();
    }
    for (let i = 0; i < n; i++) { const u = y.getY(i) / Lt + .3, w = smooth((u - .45) / .3); si[i * 4 + 1] = 1; sw[i * 4] = 1 - w; sw[i * 4 + 1] = w; }
    g.setAttribute('skinIndex', new T.Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', new T.Float32BufferAttribute(sw, 4)); return g;
  });
  const sphere = (seg = 32) => once('sphere' + seg, () => LOW ? new T.IcosahedronGeometry(1, 1) : new T.SphereGeometry(1, seg, Math.round(seg * .7)));
  // a shell over half a ball, for the eyelids: the top half (up) or the bottom half
  const shell = up => once('shell' + up, () => new T.SphereGeometry(1, 28, 10, 0, TAU, up ? 0 : Math.PI / 2, Math.PI / 2));
  // the front half of a thin ring along a lid's edge: its lashes
  const lashes = () => once('lashes', () => { const g = new T.TorusGeometry(1, .07, 6, 24, Math.PI); g.rotateX(Math.PI / 2); return g; });
  // a cap on a ball's front, for the iris and the pupil
  const cap = a => once('cap' + a, () => { const g = new T.SphereGeometry(1, 28, 6, 0, TAU, 0, a); g.rotateX(Math.PI / 2); return g; });
  // a shoe: rounded, flat underneath, the toe a little fuller than the heel
  const shoe = (len, h, w) => once(`shoe|${q3(len)}|${q3(h)}|${q3(w)}`, () => {
    const g = LOW ? new T.SphereGeometry(1, 8, 6) : new T.SphereGeometry(1, 28, 18), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), toe = clamp((z + 1) / 2, 0, 1);
      p.setXYZ(i, x * w / 2 * (.85 + .3 * toe), Math.max(y, -.2) * h * .6 + h * .12, z * len / 2);
    }
    g.computeVertexNormals(); return g;
  });

  // ----- what they are made of -----
  // A rim of light round the edges, from behind (the animated-feature look turns it on: filmlook.js): it lifts a
  // character off whatever is behind it, the way a back light does on a film set, without lighting the floor.
  const rim = { uRim: { value: 0 }, uRimCol: { value: new T.Color(1, .95, .88) }, uRimDir: { value: new T.Vector3(0, .6, -.8) } };
  World.toonRim = rim;
  const withRim = m => {
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, rim);
      sh.fragmentShader = 'uniform float uRim; uniform vec3 uRimCol; uniform vec3 uRimDir;\n' + sh.fragmentShader.replace('#include <dithering_fragment>',
        `#include <dithering_fragment>
        if (uRim > 0.) { vec3 vd = normalize(vViewPosition); float f = pow(1. - abs(dot(normal, vd)), 3.);
          gl_FragColor.rgb += uRimCol * uRim * f * clamp(.35 + .65 * dot(normal, normalize(uRimDir)), 0., 1.); }`);
    };
    m.customProgramCacheKey = () => 'toonRim'; return m;
  };
  const mats = new Map();
  function mat(kind, color) {
    const key = (LOW ? 'lo|' : '') + kind + '|' + color; let m = mats.get(key); if (m) return m;
    const c = World.lin ? World.lin(color) : new T.Color(color);
    const light = c.clone().lerp(new T.Color(1, 1, 1), .35);
    // low poly: each facet lit flat, a little sheen on what is glossy, no soft cloth or skin
    if (LOW && kind !== 'glow') m = new T.MeshStandardMaterial({ color: c, roughness: kind === 'gloss' ? .32 : kind === 'shoe' ? .45 : .8, metalness: 0, flatShading: true });
    else if (kind === 'skin') m = new T.MeshPhysicalMaterial({ color: c, roughness: .52, sheen: .35, sheenColor: light, sheenRoughness: .45, clearcoat: .08, clearcoatRoughness: .5 });
    else if (kind === 'cloth') m = new T.MeshPhysicalMaterial({ color: c, roughness: .82, sheen: .7, sheenColor: light, sheenRoughness: .6 });
    else if (kind === 'hair') m = new T.MeshPhysicalMaterial({ color: c, roughness: .42, sheen: .5, sheenColor: light, sheenRoughness: .3, clearcoat: .2, clearcoatRoughness: .35 });
    else if (kind === 'gloss') m = new T.MeshPhysicalMaterial({ color: c, roughness: .12, clearcoat: 1, clearcoatRoughness: .05 });
    else if (kind === 'shoe') m = new T.MeshPhysicalMaterial({ color: c, roughness: .4, clearcoat: .4, clearcoatRoughness: .3 });
    else if (kind === 'glow') m = new T.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 1.2, roughness: 1 });
    else m = new T.MeshPhysicalMaterial({ color: c, roughness: .6 });
    m.userData.toon = kind; if (kind !== 'glow') withRim(m); mats.set(key, m); return m;
  }
  const shade = (hex, f) => { const c = new T.Color(hex); c.multiplyScalar(f); return '#' + c.getHexString(); };
  function animeClothMat(col){
    const key='anime-draped-cloth|'+col;if(mats.has(key))return mats.get(key);
    const source=mat('cloth',col),m=source.clone();m.vertexColors=true;m.userData={...source.userData};withRim(m);mats.set(key,m);return m;
  }
  const mesh = (g, m, at, scale) => { const x = new T.Mesh(g, m); if (at) x.position.set(...at); if (scale) x.scale.set(...(Array.isArray(scale) ? scale : [scale, scale, scale])); return x; };

  // ----- hair: a ball just bigger than the head, pulled inside it where there is no hair -----
  function hairGeo(style) {
    return once('hair|' + style, () => {
      const g = LOW ? new T.SphereGeometry(1, 12, 8) : new T.SphereGeometry(1, 56, 40), p = g.attributes.position;
      // where the hair starts, front, side and back (heights on the head, -1 to 1)
      const line = { short: [.52, .12, -.42], spiky: [.5, .15, -.4], swoop: [.46, .1, -.45], bob: [.36, -.62, -.66], bun: [.55, .2, -.35], ponytail: [.56, .18, -.4], curly: [.45, .05, -.5] }[style] || [.5, .1, -.4];
      for (let i = 0; i < p.count; i++) {
        let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        const az = Math.atan2(x, z), cf = Math.cos(az), at = line[1] + (line[0] - line[1]) * Math.pow(Math.max(0, cf), 1.5) + (line[2] - line[1]) * Math.pow(Math.max(0, -cf), 1.5);
        let r = 1.07;
        if (style === 'spiky') r += .3 * Math.pow(Math.max(0, Math.sin(az * 5 + 1) * Math.sin(Math.acos(clamp(y, -1, 1)) * 6)), 3) * clamp((y + .2) / .8, 0, 1);
        if (style === 'curly') r += .07 * (Math.sin(az * 9) * Math.sin(y * 13) + 1);
        if (style === 'swoop') r += .16 * smooth((x + .1) / .9) * smooth((y - .35) / .4) * Math.max(0, cf);
        if (style === 'bob') r += .07 * smooth((-y + .1) / .7);
        if (style === 'short' || style === 'bun' || style === 'ponytail') r += .02 * Math.sin(az * 3) * Math.sin(y * 4);
        const w = smooth((y - at + .05) / .1);
        r = mix(.93, r, w);
        p.setXYZ(i, x * r, y * r, z * r);
      }
      g.computeVertexNormals(); return g;
    });
  }

  // ----- the mouth: drawn on the head's surface from its shape -----
  // open (0 shut to 1 wide open), smile (-1 frown to 1 grin), wide (how far the corners reach), round ("oo"), skew
  // (one corner up: a smirk). Angles on the head in radians, the mouth's middle a little under the equator.
  const mouthCache = new Map();
  function mouthGeos(m) {
    const k = [m.open, m.smile, m.wide, m.round, m.skew].map(v => Math.round(v * 40) / 40), key = k.join('|');
    let hit = mouthCache.get(key); if (hit) return hit;
    const [open, smile, wide, round, skew] = k, N = 24, e0 = -.46;
    const halfW = .2 + .2 * wide - .12 * round;
    const c = x => smile * .11 * (x * x) - Math.abs(smile) * .015 + skew * .06 * x;
    const up = x => c(x) * (1 - .55 * open) + open * (.07 + .07 * round) * Math.pow(Math.max(0, 1 - x * x), .5) + .006 * Math.pow(Math.max(0, 1 - x * x), .3);
    const lo = x => c(x) * (1 - .2 * open) - open * (.17 + .05 * round) * Math.pow(Math.max(0, 1 - x * x), round > .3 ? .5 : .75) - .012 * Math.pow(Math.max(0, 1 - x * x), .3);
    const at = (x, y, r) => { const az = x * halfW, el = e0 + y; return [Math.sin(az) * Math.cos(el) * r, Math.sin(el) * r, Math.cos(az) * Math.cos(el) * r]; };
    // a strip between two curves, over part of the mouth's width
    const strip = (top, bottom, r, from = -1, to = 1) => {
      const pos = [], nor = [], idx = [];
      for (let i = 0; i <= N; i++) {
        const x = mix(from, to, i / N);
        for (const y of [bottom(x), top(x)]) { const p = at(x, y, r), l = Math.hypot(...p); pos.push(...p); nor.push(p[0] / l, p[1] / l, p[2] / l); }
      }
      for (let i = 0; i < N; i++) { const a = i * 2; idx.push(a, a + 2, a + 3, a, a + 3, a + 1); }
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3)); g.setIndex(idx); return g;
    };
    hit = { inside: strip(up, lo, 1.004) };
    if (open > .12) {
      const tw = .72 - .25 * round;
      hit.teeth = strip(up, x => Math.max(lo(x) + .01, up(x) - .045 - .02 * open), 1.008, -tw, tw);
      hit.tongue = strip(x => Math.min(up(x) - .01, lo(x) + .05 + .06 * open), lo, 1.007, -.6 + .2 * round, .6 - .2 * round);
    }
    if (mouthCache.size > 600) { const [first, v] = mouthCache.entries().next().value; mouthCache.delete(first); Object.values(v).forEach(g => g.dispose()); }
    mouthCache.set(key, hit); return hit;
  }

  // ----- faces: brows, lids and mouth for each mood -----
  // brow: up/down; tilt: degrees, inner ends down (cross) or up (worried); arch: the left brow up and the right down;
  // lidU, lidL: where the upper and lower lid edges are, degrees on the eye (up is +); lidTilt: lids slanted in;
  // smile, open, wide, round, skew: the mouth; pupil: how big the pupils are; squint: cheeks pushing the lower lid up
  const MOODS = {
    neutral: { brow: 0, tilt: 0, arch: 0, lidU: 38, lidL: -50, lidTilt: 0, smile: .12, open: 0, wide: .4, round: 0, skew: 0, pupil: 1 },
    happy: { brow: .04, tilt: -6, lidU: 30, lidL: -26, smile: .75, open: .12, wide: .62 },
    joy: { brow: .09, tilt: -10, lidU: 30, lidL: -20, smile: .95, open: .62, wide: .78, pupil: 1.08 },
    laugh: { brow: .08, tilt: -12, lidU: -2, lidL: -8, smile: 1, open: .72, wide: .82 },
    sad: { brow: .03, tilt: -20, lidU: 20, lidL: -40, lidTilt: -10, smile: -.65, open: 0, wide: .32 },
    angry: { brow: -.07, tilt: 22, lidU: 16, lidL: -30, lidTilt: 16, smile: -.5, open: .16, wide: .55 },
    surprised: { brow: .16, tilt: -4, lidU: 58, lidL: -58, smile: 0, open: .72, wide: .26, round: .7, pupil: .78 },
    scared: { brow: .12, tilt: -18, lidU: 52, lidL: -52, smile: -.45, open: .42, wide: .7, pupil: .7 },
    smug: { brow: .01, tilt: 5, arch: .06, lidU: 12, lidL: -30, smile: .5, open: 0, wide: .48, skew: .7 },
    determined: { brow: -.04, tilt: 13, lidU: 22, lidL: -32, lidTilt: 8, smile: -.08, open: 0, wide: .44 },
    worried: { brow: .06, tilt: -15, lidU: 34, lidL: -42, smile: -.28, open: .04, wide: .36, skew: -.25 },
    think: { brow: .02, tilt: -3, arch: .08, lidU: 28, lidL: -40, smile: -.1, open: 0, wide: .3, skew: .55 },
    unsure: { brow: .1, tilt: -8, arch: .03, lidU: 36, lidL: -42, smile: -.3, open: 0, wide: .5, skew: .2 },
    sleepy: { brow: -.02, tilt: -4, lidU: 2, lidL: -30, smile: 0, open: 0, wide: .35 },
    shout: { brow: -.05, tilt: 18, lidU: 30, lidL: -36, lidTilt: 10, smile: -.2, open: .9, wide: .7, round: .2 },
  };
  const MOOD_LIST = [['neutral', 'Calm'], ['happy', 'Happy'], ['joy', 'Overjoyed'], ['laugh', 'Laughing'], ['sad', 'Sad'], ['angry', 'Cross'], ['surprised', 'Surprised'],
    ['scared', 'Scared'], ['smug', 'Smug'], ['determined', 'Determined'], ['worried', 'Worried'], ['think', 'Thinking'], ['unsure', 'Unsure'], ['sleepy', 'Sleepy'], ['shout', 'Shouting']];
  const moodOf = name => ({ ...MOODS.neutral, ...(MOODS[name] || {}) });
  const mixMood = (a, b, f) => Object.fromEntries(Object.keys(MOODS.neutral).map(k => [k, mix(a[k], b[k], f)]));

  // ----- acting: each action is a pose at U seconds into it -----
  // A pose: bone turns in degrees ({Hips: [x, y, z]...}, over the rest pose: arms hanging, facing +Z), y (the body
  // raised, metres at the build's own size), s (squash and stretch: 1 none, under 1 squashed, over 1 stretched) and
  // eyes ([up, across] degrees). Names on the left side mirror to the right with sym().
  const sym = (out, part, [x, y, z]) => { out['Left' + part] = [x, y, z]; out['Right' + part] = [x, -y, -z]; return out; };
  const relaxed = () => sym(sym({}, 'Arm', [-2, 0, 9]), 'ForeArm', [-14, 0, 0]);
  // bending the knees with the feet kept flat on the ground: thighs forward, shins back; how far the hips drop
  function crouch(b, th, legLen) { sym(b, 'UpLeg', [-th, 0, 0]); sym(b, 'Leg', [th * 2, 0, 0]); sym(b, 'Foot', [-th, 0, 0]); return -legLen * (1 - Math.cos(deg(th))); }
  // a steady pseudo-random number for a slot of time
  const hash = (n, seed) => { let x = (Math.imul((n | 0) + 1, 2654435761) ^ seed) >>> 0; x ^= x >>> 15; x = Math.imul(x, 2246822519) >>> 0; x ^= x >>> 13; return (x >>> 0) / 4294967296; };
  // where the eyes wander when nothing holds them: a new spot every second or two
  function darts(u, seed) {
    const slot = Math.floor(u / 1.6), f = smooth((u - slot * 1.6) / .08);
    const at = n => [(hash(n, seed) - .5) * 8, (hash(n + 7919, seed) - .5) * 16];
    const a = at(slot - 1), b = at(slot); return [mix(a[0], b[0], f), mix(a[1], b[1], f)];
  }
  const ACTIONS = {
    idle: { label: 'Stand', pose(u, c) {
      const br = Math.sin(TAU * u / 3.4), sw = Math.sin(TAU * u / 5.3 + c.seed % 7);
      const b = sym(sym({}, 'Arm', [-2 + br, 0, 9 + 1.5 * br]), 'ForeArm', [-12, 0, 0]);
      Object.assign(b, { Hips: [0, 2 * sw, 1.5 * sw], Spine: [1.5 + 1.2 * br, -1.5 * sw, -sw], Spine1: [1 + br, 0, 0], Neck: [-1.5 * br, 0, 0],
        Head: [Math.sin(u * .7), 5 * Math.sin(u * .31 + c.seed), 2 * Math.sin(u * .43)], LeftUpLeg: [0, 0, -1.5 * sw], RightUpLeg: [0, 0, -1.5 * sw], LeftLeg: [2, 0, 0], RightLeg: [2, 0, 0], LeftFoot: [-2, 0, 1.5 * sw], RightFoot: [-2, 0, 1.5 * sw] });
      return { b, y: 0, s: 1 + .006 * br, eyes: darts(u, c.seed) };
    } },
    walk: { label: 'Walk', pose(u, c) { return stride(u, c, { cycle: 1.9, A: 28, knee: 52, bob: .045, lean: 5, arms: 22, fore: 18, rate: .95 }); } },
    run: { label: 'Run', pose(u, c) { return stride(u, c, { cycle: 3.3, A: 46, knee: 95, bob: .07, lean: 14, arms: 42, fore: 80, rate: 1.6, run: true }); } },
    sneak: { label: 'Sneak', mood: 'smug', pose(u, c) {
      const ph = TAU * (c.moving ? c.dist / (c.legLen * 1.2) : u * .55), s = Math.sin(ph), cc = Math.cos(ph), b = {};
      const y = crouch(b, 22, c.legLen);
      b.LeftUpLeg = [-22 - 30 * s, 0, 0]; b.RightUpLeg = [-22 + 30 * s, 0, 0];
      b.LeftLeg = [44 + 45 * Math.max(0, cc), 0, 0]; b.RightLeg = [44 + 45 * Math.max(0, -cc), 0, 0];
      b.LeftFoot = [-(b.LeftUpLeg[0] + b.LeftLeg[0]) * .8 + 12, 0, 0]; b.RightFoot = [-(b.RightUpLeg[0] + b.RightLeg[0]) * .8 + 12, 0, 0];
      sym(b, 'Arm', [-38, 0, 14]); sym(b, 'ForeArm', [-105, 0, 0]); sym(b, 'Hand', [35, 0, 0]);
      Object.assign(b, { Hips: [0, -6 * s, 0], Spine: [16, 6 * s, 0], Spine1: [6, 3 * s, 0], Neck: [-10, 0, 0], Head: [-6, -3 * s, 0] });
      return { b, y: y + .03 * cc * cc, s: 1, eyes: [0, 18 * Math.sin(u * .9)] };
    } },
    jump: { label: 'Jump', mood: 'determined', len: a => jumpTimes(a).len, pose(u, c, a) {
      const J = jumpTimes(a), b = relaxed(); let y = 0, s = 1, mood = null;
      if (u < J.ant) { const f = smooth(u / J.ant); y = crouch(b, 48 * f, c.legLen); sym(b, 'Arm', [38 * f, 0, 12]); b.Spine = [20 * f, 0, 0]; b.Head = [-14 * f, 0, 0]; s = 1 - .1 * f; }
      else if (u < J.ant + J.push) { const f = (u - J.ant) / J.push; y = crouch(b, 48 * (1 - f), c.legLen); sym(b, 'Arm', [38 - 190 * f, 0, 12 + 10 * f]); b.Spine = [20 - 26 * f, 0, 0]; s = .9 + .32 * f; }
      else if (u < J.ant + J.push + J.air) {
        const f = (u - J.ant - J.push) / J.air, k = Math.sin(Math.PI * f);
        y = 4 * J.h * f * (1 - f); sym(b, 'UpLeg', [-50 * k, 0, 4]); sym(b, 'Leg', [85 * k, 0, 0]); sym(b, 'Foot', [-20 * k, 0, 0]);
        sym(b, 'Arm', [-152 + 90 * f, 0, 22 + 25 * f]); sym(b, 'ForeArm', [-10 - 20 * k, 0, 0]); b.Spine = [-6 + 12 * f, 0, 0]; b.Head = [-8 + 14 * f, 0, 0];
        s = f < .5 ? 1.22 - .44 * f : 1 + .2 * (f - .5); mood = f > .3 ? 'joy' : null;
      } else if (u < J.ant + J.push + J.air + J.land) { const f = (u - J.ant - J.push - J.air) / J.land; y = crouch(b, 52 * smooth(f), c.legLen); sym(b, 'Arm', [-62 + 40 * f, 0, 45]); b.Spine = [6 + 16 * f, 0, 0]; s = 1.1 - .28 * Math.sin(f * Math.PI / 2); mood = 'joy'; }
      else { const f = smooth((u - J.ant - J.push - J.air - J.land) / J.rec); y = crouch(b, 52 * (1 - f), c.legLen); sym(b, 'Arm', [-22 * (1 - f), 0, 45 - 36 * f]); b.Spine = [22 * (1 - f), 0, 0]; s = .82 + .18 * f + .05 * Math.sin(Math.PI * f); mood = 'happy'; }
      return { b, y, s, mood };
    } },
    wave: { label: 'Wave', mood: 'happy', pose(u, c) {
      const w = Math.sin(TAU * 2.2 * u), b = relaxed();
      b.RightArm = [-8, 0, -95]; b.RightForeArm = [0, 0, -62 + 20 * w]; b.RightHand = [0, 0, -14 * Math.sin(TAU * 2.2 * u + .7)];
      Object.assign(b, { Spine: [0, -4, -3], Head: [0, -3, 7 + 2 * w], LeftArm: [-2, 0, 10] });
      return { b, y: 0, s: 1, eyes: [0, 0] };
    } },
    talk: { label: 'Talk', pose(u, c) {
      const g1 = Math.sin(u * 2.3 + c.seed), g2 = Math.sin(u * 1.7 + 1 + c.seed), g3 = Math.sin(u * 3.1);
      const b = { LeftArm: [-16 - 10 * g1, 0, 14], LeftForeArm: [-58 - 16 * g2, 22 * g1, 0], LeftHand: [0, 0, -12], RightArm: [-12 - 10 * g2, 0, -14], RightForeArm: [-52 - 16 * g1, -22 * g2, 0], RightHand: [0, 0, 12],
        Spine: [2, 4 * Math.sin(u * .9), 0], Spine1: [1, 2 * g3, 0], Head: [2 * Math.sin(u * 4.7), 6 * Math.sin(u * .8), 3 * Math.sin(u * 1.3)] };
      return { b, y: 0, s: 1, eyes: darts(u, c.seed).map(v => v * .5) };
    } },
    cheer: { label: 'Cheer', mood: 'joy', pose(u, c) {
      const f = TAU * 2 * u, p = Math.sin(f), b = {};
      const y = crouch(b, 16 * Math.max(0, -p), c.legLen);
      sym(b, 'Arm', [-12, 0, 150 + 12 * p]); sym(b, 'ForeArm', [-10, 0, 12 + 14 * p]); sym(b, 'Hand', [0, 0, 10]);
      Object.assign(b, { Spine: [-6, 0, 0], Head: [-12, 0, 4 * Math.sin(f / 2)] });
      return { b, y: y + .07 * Math.max(0, p), s: 1 + .08 * p, eyes: [10, 0] };
    } },
    think: { label: 'Think', mood: 'think', pose(u, c) {
      const sw = Math.sin(u * .8), b = { RightArm: [-42, 6, -14], RightForeArm: [-138, -18, 0], RightHand: [24, 0, 0], LeftArm: [-30, 32, 14], LeftForeArm: [-92, 0, -30],
        Spine: [-1, -4, 0], Neck: [-3, 0, 0], Head: [-9, 10 + 3 * sw, 10] };
      return { b, y: 0, s: 1, eyes: [14, -18 + 3 * sw] };
    } },
    shrug: { label: 'Shrug', mood: 'unsure', len: () => 1.6, pose(u) {
      const f = u < .35 ? smooth(u / .35) : u < 1.05 ? 1 : 1 - smooth((u - 1.05) / .55), b = relaxed();
      sym(b, 'Arm', [-16 * f - 2 * (1 - f), 0, 9 + 22 * f]); sym(b, 'ForeArm', [-14 - 64 * f, 55 * f, 0]); sym(b, 'Hand', [0, 0, -22 * f]);
      Object.assign(b, { Spine: [-3 * f, 0, 0], Head: [-6 * f, 0, 13 * f] });
      return { b, y: 0, s: 1 + .045 * f, eyes: [6 * f, 0] };
    } },
    point: { label: 'Point', mood: 'determined', pose(u) {
      const b = relaxed(); b.RightArm = [-82, -8, -6]; b.RightForeArm = [-6, 0, 0]; b.RightHand = [0, 0, 0];
      Object.assign(b, { Spine: [0, -12, 0], Head: [0, -14, 0], LeftArm: [-4, 0, 12] });
      return { b, y: 0, s: 1, eyes: [0, -6] };
    } },
    take: { label: 'Surprised take', mood: 'surprised', hold: true, len: () => .75, pose(u, c) {
      const b = relaxed(); let y = 0, s = 1;
      if (u < .1) { const f = u / .1; y = crouch(b, 16 * f, c.legLen); s = 1 - .1 * f; b.Head = [10 * f, 0, 0]; b.Spine = [8 * f, 0, 0]; }
      else { const f = smooth((u - .1) / .18), g = smooth((u - .3) / .45);
        y = crouch(b, 16 * (1 - f), c.legLen) + .03 * f * (1 - g); s = .9 + .32 * f - .16 * g;
        sym(b, 'Arm', [-32 * f, 0, 10 + 62 * f - 8 * g]); sym(b, 'ForeArm', [-30 * f, 0, 0]); sym(b, 'Hand', [0, 0, -20 * f]);
        b.Spine = [-15 * f + 5 * g, 0, 0]; b.Head = [-12 * f + 4 * g, 0, 0]; }
      return { b, y, s, eyes: [0, 0] };
    } },
    dance: { label: 'Dance', mood: 'joy', pose(u, c) {
      const ph = TAU * u * 112 / 60, h = Math.sin(ph / 2), b = {};
      const y = crouch(b, 14 * Math.abs(Math.sin(ph)), c.legLen);
      b.LeftArm = [-22, 0, 40 + 70 * Math.max(0, h)]; b.RightArm = [-22, 0, -(40 + 70 * Math.max(0, -h))]; sym(b, 'ForeArm', [-62, 0, 0]);
      Object.assign(b, { Hips: [0, 14 * h, 7 * h], Spine: [2, -10 * h, -4 * h], Head: [0, 6 * h, 9 * h] });
      return { b, y, s: 1 + .03 * Math.cos(ph), eyes: [4, 0] };
    } },
    proud: { label: 'Hands on hips', mood: 'smug', pose(u) {
      const br = Math.sin(TAU * u / 3.6), b = {};
      sym(b, 'Arm', [6, 0, 44]); sym(b, 'ForeArm', [12, 0, -100]); sym(b, 'Hand', [0, 0, -20]); sym(b, 'UpLeg', [0, 0, 6]); sym(b, 'Foot', [0, 0, -6]);
      Object.assign(b, { Spine: [-7 + br, 0, 0], Spine1: [-3, 0, 0], Neck: [-4, 0, 0], Head: [-8, 4 * Math.sin(u * .4), 0] });
      return { b, y: -.005, s: 1 + .006 * br, eyes: [0, 0] };
    } },
    look: { label: 'Look around', mood: 'worried', pose(u) {
      const sw = Math.sin(TAU * u / 4), b = relaxed();
      Object.assign(b, { Spine: [0, 10 * sw, 0], Neck: [0, 12 * sw, 0], Head: [-3, 26 * sw, 2 * sw] });
      return { b, y: 0, s: 1, eyes: [2, 18 * Math.sin(TAU * (u + .25) / 4)] };
    } },
  };
  // walking and running: in step with how far the figure has gone on its path, or on the spot
  function stride(u, c, o) {
    const ph = TAU * (c.moving ? c.dist / (c.legLen * o.cycle) : u * o.rate), s = Math.sin(ph), cc = Math.cos(ph), b = {};
    b.LeftUpLeg = [-o.A * s - (o.run ? 12 : 3), 0, 0]; b.RightUpLeg = [o.A * s - (o.run ? 12 : 3), 0, 0];
    b.LeftLeg = [6 + o.knee * Math.pow(Math.max(0, cc), 1.3), 0, 0]; b.RightLeg = [6 + o.knee * Math.pow(Math.max(0, -cc), 1.3), 0, 0];
    b.LeftFoot = [-(b.LeftUpLeg[0] + b.LeftLeg[0]) * .75 - 8 * Math.max(0, s), 0, 0]; b.RightFoot = [-(b.RightUpLeg[0] + b.RightLeg[0]) * .75 - 8 * Math.max(0, -s), 0, 0];
    b.Hips = [0, -7 * s, -3 * cc]; b.Spine = [o.lean, 9 * s, 0]; b.Spine1 = [2, 4 * s, 0]; b.Neck = [-o.lean * .4, 0, 0]; b.Head = [-o.lean * .4, -2 * s, 0];
    b.LeftArm = [o.arms * s - (o.run ? 15 : 0), 0, 8]; b.RightArm = [-o.arms * s - (o.run ? 15 : 0), 0, -8];
    b.LeftForeArm = [-o.fore - 14 * Math.max(0, -s), 0, 0]; b.RightForeArm = [-o.fore - 14 * Math.max(0, s), 0, 0];
    return { b, y: o.bob * (cc * cc - .6), s: 1 + (o.run ? .06 : .025) * (cc * cc - .5), eyes: [0, 0] };
  }
  // a jump's timing: crouch, push off, the air, the landing and getting up; HEIGHT metres at the build's own size
  function jumpTimes(a) {
    const h = clamp(+(a?.height ?? .6) || .6, .05, 6), air = Math.max(.35, 2 * Math.sqrt(2 * h / 9.8) * 1.2);
    const J = { h, ant: .38, push: .12, air, land: .12, rec: .45 }; J.len = J.ant + J.push + J.air + J.land + J.rec; return J;
  }
  const ACT_LIST = Object.entries(ACTIONS).map(([k, v]) => [k, v.label]);
  const mixPose = (a, b, f) => {
    const out = { b: {}, y: mix(a.y || 0, b.y || 0, f), s: mix(a.s ?? 1, b.s ?? 1, f), eyes: [mix(a.eyes?.[0] || 0, b.eyes?.[0] || 0, f), mix(a.eyes?.[1] || 0, b.eyes?.[1] || 0, f)] };
    for (const k of new Set([...Object.keys(a.b), ...Object.keys(b.b)])) { const x = a.b[k] || [0, 0, 0], z = b.b[k] || [0, 0, 0]; out.b[k] = [mix(x[0], z[0], f), mix(x[1], z[1], f), mix(x[2], z[2], f)]; }
    out.mood = f < .5 ? a.mood : b.mood; return out;
  };
  // one act's pose at T: a one-off action (a jump, a shrug) settles back to standing when it is done
  function actPose(act, u, c) {
    const A = ACTIONS[act?.do] || ACTIONS.idle, len = A.len?.(act);
    if (len != null && u > len) {
      const end = A.pose(len, c, act); if (A.hold) return end;
      const idle = ACTIONS.idle.pose(u - len, c); return mixPose(end, idle, smooth((u - len) / .4));
    }
    return A.pose(Math.max(0, u), c, act);
  }
  // the list of acts, sorted, each lasting until the next
  const actsOf = P => (Array.isArray(P.acts) ? P.acts : []).filter(a => a && ACTIONS[a.do]).map(a => ({ ...a, t: +a.t || 0 })).sort((a, b) => a.t - b.t);
  function actingAt(P, t, c) {
    const acts = actsOf(P);
    if (!acts.length) acts.push({ t: 0, do: c.moving ? (P.move === 'run' ? 'run' : 'walk') : 'idle' });
    let i = -1; for (let k = 0; k < acts.length; k++) if (acts[k].t <= t + 1e-6) i = k;
    if (i < 0) i = 0;
    const cur = acts[i], prev = acts[i - 1], blend = clamp(+(cur.blend ?? .3) || .3, .02, 3);
    let pose = actPose(cur, t - cur.t, c);
    const moodName = a => a.mood || ACTIONS[a.do]?.mood || P.mood || 'neutral';
    let mood = moodOf(pose.mood || moodName(cur));
    if (prev && t - cur.t < blend) {
      const f = smooth((t - cur.t) / blend), before = actPose(prev, t - prev.t, c);
      pose = mixPose(before, pose, f); mood = mixMood(moodOf(before.mood || moodName(prev)), mood, f);
    }
    // a list of moods of its own wins over the acts' ones
    const moods = (Array.isArray(P.moods) ? P.moods : []).filter(m => m && MOODS[m.mood]).map(m => ({ ...m, t: +m.t || 0 })).sort((a, b) => a.t - b.t);
    let j = -1; for (let k = 0; k < moods.length; k++) if (moods[k].t <= t + 1e-6) j = k;
    if (j >= 0) { const m = moods[j], p = moods[j - 1], f = smooth((t - m.t) / .25); mood = p && f < 1 ? mixMood(moodOf(p.mood), moodOf(m.mood), f) : moodOf(m.mood); }
    return { pose, mood };
  }

  // A sewn ribbon in the same skinned coordinate system as the shirt.
  // It follows both spine and chest; the original pose/rig is unchanged.
  const seamRayMaterial=new T.MeshBasicMaterial({side:T.DoubleSide});
  function animeSeamGeo(key,garment,Lt,points,width,raise=.0022){
    return once('anime-seam|'+key,()=>{
      const count=28,pos=[],idx=[],si=[],sw=[],valid=[],surface=new T.Mesh(garment,seamRayMaterial),ray=new T.Raycaster();
      surface.updateMatrixWorld(true);
      const curve=new T.CatmullRomCurve3(points.map(([x,u])=>new T.Vector3(x,(u-.3)*Lt,0)));
      for(let i=0;i<=count;i++){
        const f=i/count,p=curve.getPoint(f),tan=curve.getTangent(f),n=new T.Vector2(-tan.y,tan.x).normalize();
        for(const side of [-1,1]){
          const x=p.x+n.x*width*side/2,y=p.y+n.y*width*side/2,u=y/Lt+.3;
          // Project on the already sculpted rest cloth itself, not a nominal
          // ellipse. This keeps stitches above gathered cloth and prevents
          // intersecting/flickering seam triangles when the sleeve turns.
          ray.set(new T.Vector3(x,y,2),new T.Vector3(0,0,-1));const hit=ray.intersectObject(surface,false)[0];
          valid.push(!!hit);pos.push(x,y,hit?hit.point.z+raise:0);si.push(0,1,0,0);const wt=smooth((u-.45)/.3);sw.push(1-wt,wt,0,0);
        }
      }
      for(let i=0;i<count;i++){const a=i*2;if(valid[a]&&valid[a+1]&&valid[a+2]&&valid[a+3])idx.push(a,a+2,a+3,a,a+3,a+1);}
      const g=animeGeometry(pos,idx);g.setAttribute('skinIndex',new T.Uint16BufferAttribute(si,4));g.setAttribute('skinWeight',new T.Float32BufferAttribute(sw,4));return g;
    });
  }
  function animeGarmentPatch(key,garment,Lt,cx,width,low,high){
    return once('anime-pocket|'+key,()=>{
      const N=12,R=12,pos=[],idx=[],si=[],sw=[],valid=[],surface=new T.Mesh(garment,seamRayMaterial),ray=new T.Raycaster();surface.updateMatrixWorld(true);
      for(let j=0;j<=R;j++){const f=j/R,u=mix(low,high,f),y=(u-.3)*Lt,w=width*mix(.84,1,smooth(f));
        for(let i=0;i<=N;i++){
          const x=cx+w*(i/N-.5),wt=smooth((u-.45)/.3);ray.set(new T.Vector3(x,y,2),new T.Vector3(0,0,-1));const hit=ray.intersectObject(surface,false)[0];
          valid.push(!!hit);pos.push(x,y,hit?hit.point.z+.0040+.002*Math.sin(Math.PI*i/N)*Math.sin(Math.PI*f):0);si.push(0,1,0,0);sw.push(1-wt,wt,0,0);
        }
      }
      for(let j=0;j<R;j++)for(let i=0;i<N;i++){const a=j*(N+1)+i,b=a+1,c=a+N+2,d=a+N+1;if(valid[a]&&valid[b]&&valid[c]&&valid[d])idx.push(a,b,c,a,c,d);}
      const g=animeGeometry(pos,idx);g.setAttribute('skinIndex',new T.Uint16BufferAttribute(si,4));g.setAttribute('skinWeight',new T.Float32BufferAttribute(sw,4));return g;
    });
  }
  function animeCollar(r){
    return once('anime-collar|'+q3(r),()=>{const g=new T.TorusGeometry(r,r*.15,10,40);g.rotateX(Math.PI/2);return g;});
  }
  // ----- original anime anatomy: a sculpted head rather than a face on
  // two oversized globes. The eyes, lashes and mouth are real curved surfaces,
  // built in head-local coordinates and clipped to the eyelid opening. There
  // are no textures, photos, camera-facing sprites or painted eye backgrounds.
  const animeRings = [
    [-1,0,0,.14],[-.91,.32,.35,.13],[-.76,.46,.52,.075],[-.58,.625,.665,.025],
    [-.35,.773,.80,0],[-.10,.865,.88,-.015],[.15,.905,.9,-.035],[.39,.88,.87,-.05],
    [.63,.75,.73,-.055],[.83,.55,.55,-.065],[.96,.25,.27,-.08],[1,0,0,-.08],
  ];
  function animeProfile(y) {
    const i=Math.max(0,Math.min(animeRings.length-2,animeRings.findIndex(r=>r[0]>=y)-1));
    if(y<=-1)return animeRings[0].slice(1); if(y>=1)return animeRings.at(-1).slice(1);
    const a=animeRings[Math.max(0,i-1)],b=animeRings[i],c=animeRings[i+1],d=animeRings[Math.min(animeRings.length-1,i+2)], f=(y-b[0])/(c[0]-b[0]);
    const val=j=>{const p=b[j],q=c[j],m=(c[j]-a[j])/(c[0]-a[0])*(c[0]-b[0]),n=(d[j]-b[j])/(d[0]-b[0])*(c[0]-b[0]);return (2*f*f*f-3*f*f+1)*p+(f*f*f-2*f*f+f)*m+(-2*f*f*f+3*f*f)*q+(f*f*f-f*f)*n;};
    return [Math.max(0,val(1)),Math.max(0,val(2)),val(3)];
  }
  const noseBulge=(x,y)=>.126*Math.exp(-((x/.101)**2+((y+.225)/.115)**2))+.058*Math.exp(-((x/.090)**2+((y-.005)/.25)**2));
  // Authored cheek and orbital planes are actual shallow surface relief,
  // not a face image pasted onto an ellipse. Every eyelid/iris/mouth patch
  // projects onto the very same shaped skin so three-quarter silhouettes
  // and lighting remain coherent.
  function animeRelief(x,y){
    const ax=Math.abs(x),G=v=>Math.exp(-v*v),orbit=-.030*G((ax-.36)/.23)*G((y+.005)/.16),
      brow=.018*G((ax-.35)/.26)*G((y-.23)/.13),cheek=.022*G((ax-.46)/.24)*G((y+.31)/.22);
    return noseBulge(x,y)+orbit+brow+cheek;
  }
  function animeFaceZ(x,y) {
    const [w,d,z]=animeProfile(clamp(y,-1,1));return z+d*Math.sqrt(Math.max(0,1-(x/Math.max(w,.001))**2))+animeRelief(x,y);
  }
  function animeHeadGeo(){
    return once('anime-head-v3',()=>{
      const rows=Array.from({length:81},(_,i)=>{const y=-1+i/40,[rx,rz,z]=animeProfile(y);return [y,rx,rz,0,z];});
      const g=loft(rows,80), p=g.attributes.position;
      for(let i=0;i<p.count;i++) {const x=p.getX(i),y=p.getY(i),z=p.getZ(i),[w,d,center]=animeProfile(y);if(z>center+d*.45)p.setZ(i,z+animeRelief(x,y));}
      g.computeVertexNormals();
      // Anime faces use authored shading normals: keep the real nose/jaw
      // silhouette and skin topology, but soften the front-facing cheek and
      // nose normals toward an unobtrusive ellipsoid guide. This avoids tiny
      // sharply rotating cel bands around the nose without flattening the
      // actual geometry or affecting imported vertex normals.
      const normals=g.attributes.normal, n=new T.Vector3(),guide=new T.Vector3();
      for(let i=0;i<p.count;i++){
        const x=p.getX(i),y=p.getY(i),z=p.getZ(i),[w,d,center]=animeProfile(y),front=(z-center)/Math.max(.001,d);
        const region=smooth((front-.24)/.66)*smooth((y+.90)/.34)*smooth((.82-y)/.39);
        if(region<=0)continue;
        const nose=smooth((1-Math.abs(x)/.23))*Math.exp(-(((y+.10)/.43)**2)),amount=region*(.35+.40*nose);
        guide.set(x*1.12,(y+.065)*.89,(z-center-animeRelief(x,y))*.97).normalize();
        n.fromBufferAttribute(normals,i).lerp(guide,amount).normalize();normals.setXYZ(i,n.x,n.y,n.z);
      }
      normals.needsUpdate=true;
      // Soft, deliberately placed anime skin colour on the actual sculpted
      // vertices: warmth on cheek planes/nose, very subtle cooler orbital
      // shading and chin. No random skin speckles or generated face image.
      const rgb=new Float32Array(p.count*3),G=v=>Math.exp(-v*v);
      for(let i=0;i<p.count;i++){
        const x=p.getX(i),y=p.getY(i),z=p.getZ(i),[w,d,c]=animeProfile(y),f=smooth(((z-c)/Math.max(.001,d)-.38)/.48),ax=Math.abs(x);
        const warmth=f*(.62*G((ax-.43)/.28)*G((y+.22)/.24)+.36*G(x/.18)*G((y+.23)/.23)),
          shade=f*(.40*G((ax-.35)/.24)*G((y-.055)/.18)+.35*G(x/.27)*G((y+.72)/.19));
        rgb.set([clamp(1-.045*shade,.9,1),clamp(1-.095*warmth-.055*shade,.8,1),clamp(1-.065*warmth-.025*shade,.83,1)],i*3);
      }
      g.setAttribute('color',new T.BufferAttribute(rgb,3));return g;
    });
  }
  function animeSkinMat(col){
    const key='anime-authored-face|'+col;if(mats.has(key))return mats.get(key);
    const source=mat('skin',col),m=source.clone();m.vertexColors=true;m.userData={...source.userData};withRim(m);mats.set(key,m);return m;
  }
  // The patch follows the skin and can wrap around the eye from three-quarter
  // view. A small physical offset prevents coincident triangles in both GL and
  // exported GLB. Only the intentional lash paths are dark geometry.
  function animeGeometry(pos,indices){
    const idx=[];
    for(let i=0;i<indices.length;i+=3){
      const a=indices[i],b=indices[i+1],c=indices[i+2],
        x=pos[b*3]-pos[a*3],y=pos[b*3+1]-pos[a*3+1],z=pos[b*3+2]-pos[a*3+2],
        u=pos[c*3]-pos[a*3],v=pos[c*3+1]-pos[a*3+1],w=pos[c*3+2]-pos[a*3+2];
      if((y*w-z*v)**2+(z*u-x*w)**2+(x*v-y*u)**2>1e-15)idx.push(a,b,c);
    }
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setIndex(idx);g.computeVertexNormals();return g;
  }
  const animePatches=new Map(), animeEmpty=new T.BufferGeometry(),animePatchCost=new WeakMap(),ANIME_PATCH_BUDGET=12*1024*1024;let animePatchBytes=0;
  function animePatch(key,x0,x1,low,high,offset=.008,detail=false){
    let hit=animePatches.get(key);if(hit){animePatches.delete(key);animePatches.set(key,hit);return hit;}
    const N=detail?48:28,R=detail?14:6,pos=[],idx=[];
    for(let i=0;i<=N;i++){const x=mix(x0,x1,i/N),l=low(x),h=Math.max(l,high(x));
      for(let j=0;j<=R;j++){const y=mix(l,h,j/R);pos.push(x,y,animeFaceZ(x,y)+offset);}}
    for(let i=0;i<N;i++)for(let j=0;j<R;j++){const a=i*(R+1)+j,b=a+R+1;idx.push(a,b,b+1,a,b+1,a+1);}
    const g=animeGeometry(pos,idx);
    const bytes=Object.values(g.attributes).reduce((n,a)=>n+a.array.byteLength,0)+g.index.array.byteLength+
      (detail?g.attributes.position.array.byteLength:0); // detailed iris receives a colour attribute after lookup
    while(animePatches.size&&(animePatches.size>=1152||animePatchBytes+bytes>ANIME_PATCH_BUDGET)){
      const old=animePatches.entries().next().value;animePatches.delete(old[0]);animePatchBytes-=animePatchCost.get(old[1])||0;old[1].dispose();
    }
    animePatchCost.set(g,bytes);animePatchBytes+=bytes;animePatches.set(key,g);return g;
  }
  function animeFaceMat(color) {
    const key='anime-face|'+color; if(mats.has(key))return mats.get(key);
    const m=new T.MeshStandardMaterial({color:World.lin(color),roughness:.58,side:T.DoubleSide});
    m.userData.toon='face';m.userData.noInk=true;mats.set(key,m);return m;
  }
  // Coloured iris fibrous arc on the actual curved eye mesh. A broad
  // lower highlight and fine radial tonal variation replace a flat solid disk.
  function animeIrisColour(g,cx,cy,rx,ry){
    if(g.attributes.color)return;
    const p=g.attributes.position,rows=new Float32Array(p.count*3);
    for(let i=0;i<p.count;i++){
      const x=(p.getX(i)-cx)/rx,y=(p.getY(i)-cy)/ry,r=Math.min(1,Math.hypot(x,y)),a=Math.atan2(y,x);
      const fibers=.055*Math.cos(a*32+2.1*Math.sin(a*5)+r*5)+.024*Math.cos(a*59-r*11);
      const lower=.30*smooth((-y+.22)/.96),rim=.30*smooth((r-.72)/.28),inner=.11*smooth((.50-r)/.36);
      const v=clamp(.55+lower+fibers-rim-inner,.18,.96);
      rows.set([v,clamp(v*.96,0,1),clamp(v*1.045,0,1)],i*3);
    }
    g.setAttribute('color',new T.Float32BufferAttribute(rows,3));
  }
  function animeIrisMat(color){
    const k='anime-iris-material|'+color;if(mats.has(k))return mats.get(k);
    const m=new T.MeshStandardMaterial({color:World.lin(shade(color,1.75)),vertexColors:true,roughness:.44,side:T.DoubleSide});
    m.userData.toon='face';m.userData.noInk=true;mats.set(k,m);return m;
  }
  const aq=v=>Math.round(v*500)/500;
  function animeSpeech(lip){
    const weight=clamp(lip.articulation??(lip.talking?1:0),0,1),press=clamp(lip.press||0,0,1),tuck=clamp(lip.tuck||0,0,1),round=clamp(lip.round||0,0,1);
    // Real lip closures own the aperture while talking, even when the
    // actor's emotion is joy/surprise or an audio track is loud. Smooth
    // coarticulation still leaves partial closure at a sound boundary.
    const seal=smooth(clamp((press-.20)/.53,0,1)),op=clamp((lip.open||0)*(1-.99*seal)*(1-.50*tuck),0,1);
    return {weight,press,tuck,round,op,wide:clamp(lip.wide||0,0,1),seal,energy:clamp(lip.energy??lip.open??0,0,1)};
  }
  function animeSpeechMotion(b,lip,hidden=false){
    const s=animeSpeech(lip),n=s.weight*((hidden?2.8:1.55)*s.energy+.62*s.op-.40*s.seal);
    // Add a very small sound-coupled pitch/chest cue to the existing authored
    // action, rather than an unrelated sine-wave head nod during silence.
    for(const [joint,scale] of [['Head',1],['Neck',.30],['Spine1',.32]]){
      if(Math.abs(n)<1e-6)continue;const base=b[joint]||[0,0,0];b[joint]=[base[0]+n*scale,base[1],base[2]];
    }
  }
  function animeFace(skull,P,pose,m,blink,lip,talk,mouthKind,manualLook) {
    const iris=P.eyes||'#5b3a22', dark=P.lashes||shade(P.hair||'#25202c',.17), eyes=[], mature=!!BUILDS[P.build]&&!['kid','tiny'].includes(P.build);
    const add=(k,x0,x1,lo,hi,off,material)=>{const n=mesh(animePatch(k,x0,x1,lo,hi,off),material);n.userData.animePigment=true;skull.add(n);return n;};
    for(const sx of [1,-1]){
      const cx=sx*(mature?.358:.372),cy=-.023,w=mature?.248:.283,h=aq((mature?.90:1)*clamp((m.lidU-m.lidL)/84,.10,1.35)*(1-.985*blink)*(1+sx*clamp(m.arch,-.14,.14)*.9)),tilt=aq(.041+m.lidTilt*.002),shift=aq((m.lidU+m.lidL)*.0008),happyCurve=aq(Math.max(0,m.smile)*.038*(1-Math.min(h,1))+.012*blink);
      const u=x=>clamp((x-cx)/w,-1,1),arc=x=>Math.pow(Math.max(0,1-u(x)**2),.72);
      const mid=x=>cy+shift+sx*u(x)*tilt+happyCurve*arc(x);
      const lo=x=>mid(x)-(mature?.060:.086)*h*arc(x)*(1-.16*sx*u(x)),hi=x=>mid(x)+(mature?.139:.185)*h*arc(x)*(1+.18*sx*u(x));
      const key=['anime-eye',mature?'adult':'child',sx,h,tilt,shift,happyCurve].join('|');
      const white=animeFaceMat(P.eyeWhite||'#f5eee6');
      if(h>.035)add(key+'white',cx-w,cx+w,lo,hi,.010,white);
      // The upper lid casts a graphic cool-beige band into the sclera; its
      // width follows the opening and tapered corners, not a camera-facing
      // eye image. Irises remain clipped to the same actual curved aperture.
      if(mature&&h>.25){
        const soft=x=>Math.max(lo(x),hi(x)-.028*arc(x)*Math.min(1,h));
        add(key+'sclera-shade',cx-w,cx+w,soft,hi,.012,animeFaceMat(shade(P.eyeWhite||'#f5eee6',.80)));
        const x0=sx>0?cx-w*.65:cx-w*.87,x1=sx>0?cx+w*.87:cx+w*.65;
        add(key+'waterline',x0,x1,x=>lo(x)-.012*arc(x),x=>lo(x),.012,animeFaceMat(shade(P.skin||'#e0a98a',1.06)));
      }
      const lashW=x=>.004+.018*Math.pow(Math.max(0,1-u(x)**2),.45)+.020*Math.max(0,u(x)*sx)**1.5;
      add(key+'lash',cx-w,cx+w,x=>hi(x)-lashW(x)*.25,x=>hi(x)+lashW(x),.017,inkMat(dark,1));
      if(h>.22){
        // The outer tip of the drawn upper lid intentionally carries more
        // weight, then tapers to a fine lifted end. No separate eyelash
        // texture or black line across the whole white.
        const rootX=cx+sx*w*.90,tipX=cx+sx*(w+.031),x0=Math.min(rootX,tipX),x1=Math.max(rootX,tipX),
          f=x=>clamp((x-rootX)/(tipX-rootX),0,1),curve=x=>hi(rootX)+.022*f(x)+.010*Math.sin(Math.PI*f(x));
        add(key+'outer-tip',x0,x1,x=>curve(x)-.006*(1-f(x)),x=>curve(x)+.015*(1-f(x)),.018,inkMat(dark,1));
      }
      if(h>.09){
        const x0=sx>0?cx-w*.32:cx-w*.9,x1=sx>0?cx+w*.9:cx+w*.32;
        add(key+'lower',x0,x1,x=>lo(x)-.003,x=>lo(x)+.003+.004*Math.max(0,u(x)*sx),.015,inkMat(shade(dark,1.7),1));
        // The subtle upper-lid crease is skin-coloured, not a second black
        // outline. It follows expression and disappears in a tight blink.
        if(h>.32)add(key+'crease',cx-w*.74,cx+w*.82,x=>hi(x)+.037+.017*arc(x),x=>hi(x)+.045+.020*arc(x),.013,animeFaceMat(shade(P.skin||'#e0a98a',.65)));
      }
      const browY=aq(cy+.285+.065*h+m.brow*.53+sx*m.arch*.45),bt=aq(sx*m.tilt*.0025),bw=.236;
      const browFn=x=>browY+bt*((x-cx)/bw)+.041*(1-((x-cx)/bw)**2),browThickness=x=>.022*Math.pow(Math.max(0,1-((x-cx)/bw)**2),.6)+.006;
      add(['anime-brow',sx,browY,bt].join('|'),cx-bw,cx+bw,x=>browFn(x)-browThickness(x),x=>browFn(x)+browThickness(x),.009,inkMat(P.brows||shade(P.hair||'#25202c',.4),1));
      const pieces=[
        {id:'rim',r:mature?.090:.124,z:.020,material:inkMat(shade(iris,.17),1)},
        {id:'iris',r:mature?.078:.108,z:.024,material:animeIrisMat(iris),fibers:true},
        {id:'pupil',r:(mature?.034:.051)*clamp(m.pupil,.7,1.35),z:.030,material:inkMat('#17101a',1)},
        {id:'catch',r:mature?.018:.032,z:.033,dx:mature?-.035:-.047,dy:mature?.048:.071,material:inkMat('#fff9ec',1)},
        {id:'catch2',r:mature?.008:.014,z:.035,dx:mature?.036:.048,dy:mature?-.046:-.065,material:inkMat('#fff9ec',1)},
      ];
      for(const piece of pieces){piece.node=new T.Mesh(animeEmpty,piece.material);piece.node.userData.animePigment=true;skull.add(piece.node);}
      const place=(nx,ny)=>{
        const px=aq(cx+clamp(nx,-1,1)*(mature?.093:.104)),py=aq(cy+shift+.028+clamp(ny,-1,1)*.064);
        for(const q of pieces){
          const xx=px+(q.dx||0), yy=py+(q.dy||0), rx=q.r,ry=q.r*(mature?1.14:1.23), x0=Math.max(cx-w,xx-rx),x1=Math.min(cx+w,xx+rx);
          q.node.visible=h>.105 && x1>x0;if(!q.node.visible)continue;
          const e=x=>ry*Math.sqrt(Math.max(0,1-((x-xx)/rx)**2));
          q.node.geometry=animePatch([key,q.id,px,py,aq(rx)].join('|'),x0,x1,x=>Math.max(lo(x),Math.min(hi(x),yy-e(x))),x=>Math.max(lo(x),Math.min(hi(x),yy+e(x))),q.z,!!q.fibers);if(q.fibers)animeIrisColour(q.node.geometry,xx,yy,rx,ry);q.node.visible=q.node.geometry.index.count>0;
        }
      };
      // Existing pose-editor @look keys drive rendered anime irises as well
      // as round-model eye bones. They are the actor's base gaze; explicit
      // Look-at target keys can still lead the eyes to a real scene prop.
      const n0=[clamp(((pose.eyes?.[1]||0)+(+manualLook?.[1]||0))/40,-1,1),clamp(((pose.eyes?.[0]||0)+(+manualLook?.[0]||0))/35,-1,1)];
      const eye={side:sx,at:[cx,cy,animeFaceZ(cx,cy)+.02],n0,gaze:n0.slice(),place:(x,y)=>{eye.gaze=[clamp(x,-1,1),clamp(y,-1,1)];place(...eye.gaze);}};
      eye.place(...n0);eyes.push(eye);
    }
    skull.userData.drawnEyes=eyes;
    if(mouthKind!=='none'){
      const s=animeSpeech(lip),weight=s.weight,op=aq(clamp(mix(m.open,s.op,weight),0,1)),wide=aq(clamp(mix(m.wide,s.wide,weight),0,1)),
        round=aq(clamp(mix(m.round||0,s.round,weight),0,1)),tuck=aq(s.tuck*weight),press=aq(s.press*weight),seal=aq(s.seal*weight),
        sm=aq((m.smile||0)*(1-.68*round)*(1-.28*seal)),sk=aq((m.skew||0)*(1-.65*round)),line=mouthKind==='line',
        // Spread vowels and narrowed, softly protruding O/U lips are
        // genuinely different curved meshes. At a closed consonant the
        // dark oral cavity is replaced by only a thin lip-contact seam.
        w=aq(clamp(.124+.15*wide-.067*round-.015*tuck,.075,.255)),cy=-.57+.012*round;
      const u=x=>clamp(x/w,-1,1),shape=x=>Math.pow(Math.max(0,1-u(x)**2),mix(.75,.52,round)),
        mid=x=>cy+.057*sm*u(x)**2+.024*sk*u(x),closed=line||op<.028||seal>.90,
        lowGap=closed?.0043:(.006+.117*op)*(1-.60*tuck)+.018*round*op,
        highGap=closed?.0037:.003+.046*op+.024*round*op,
        lo=x=>mid(x)-lowGap*shape(x),hi=x=>mid(x)+highGap*shape(x),offset=.015+.014*round,
        k=['anime-mouth-v2',op,wide,round,tuck,press,seal,sm,sk,w,line?1:0].join('|');
      const inner=add(k,-w,w,lo,hi,offset,inkMat(P.mouthColor||'#562b35',1));inner.userData.animeArticulation='aperture';
      let teeth=false,tongue=false;
      if(!closed&&(op>.27||tuck>.24)){
        const tw=w*(.63-.24*round),th=.026+.018*tuck;
        add(k+'teeth',-tw,tw,x=>Math.max(lo(x),hi(x)-th*Math.pow(Math.max(0,1-(x/tw)**2),.45)),hi,offset+.005,animeFaceMat('#f5eae1'));teeth=true;
      }
      if(!closed&&op>.43&&tuck<.35){
        const tw=w*(.46-.13*round);
        add(k+'tongue',-tw,tw,lo,x=>Math.min(hi(x),lo(x)+.026*Math.pow(Math.max(0,1-(x/tw)**2),.6)),offset+.003,animeFaceMat('#b56d77'));tongue=true;
      }
      // A subtle real lower-lip ribbon closes against the teeth on F/V,
      // and the round upper lip rim turns forward instead of floating ink.
      if(!line){
        const lw=w*(.72+.10*round);add(k+'lower-lip',-lw,lw,x=>lo(x)-(.017+.013*round)*shape(x),x=>lo(x)-.004*shape(x),offset-.005,animeFaceMat(shade(P.skin||'#e0a98a',.83)));
        if(round>.28&&!closed)add(k+'upper-rim',-lw,lw,x=>hi(x)+.002*shape(x),x=>hi(x)+.013*round*shape(x),offset-.003,animeFaceMat(shade(P.skin||'#e0a98a',.80)));
      }
      Object.defineProperty(skull.userData,'animeMouth',{value:{open:op,width:w,round,tuck,press,seal,weight,closed,teeth,tongue,aperture:highGap+lowGap},enumerable:false,writable:true,configurable:true});
    }
    // The nose itself is sculpted; a restrained short under-plane makes the
    // profile readable under a flat cel key instead of adding a round button.
    const nn=x=>-.296+.014*(x/.07)**2;
    add('anime-nose-shadow',-.07,.055,x=>nn(x)-.006,x=>nn(x)+.006,.009,animeFaceMat(shade(P.skin||'#e0a98a',.65)));
  }
  function animeHairCap(style){
    return once('anime-cap|'+style,()=>{
      const pos=[],idx=[],N=72,R=32;
      for(let j=0;j<=R;j++)for(let i=0;i<N;i++){
        const a=i/N*TAU,front=Math.cos(a),side=Math.sin(a), fringe=style==='bob'?.53:.55;
        const sideY=style==='bob'?(side>0?-.72:-.47):-.20;
        const bottom=front>=0?mix(sideY,fringe+.055*side,Math.pow(front,1.5)):mix(sideY,style==='bob'?-.77:-.61,Math.pow(-front,.8));
        const v=j/R,y=mix(bottom,1,v),[rx,rz,cz]=animeProfile(y),bulk=1.07+.085*Math.sin(Math.PI*v)+.025*Math.cos(a*3+.8)*Math.sin(Math.PI*v);
        const part=-.065*smooth(v),crown=.11*smooth(v)+.035*Math.sin(a*2+.3)*Math.sin(Math.PI*v);
        pos.push(side*rx*bulk+part,y+crown,front*rz*bulk+cz-.035*smooth(v));
      }
      for(let j=0;j<R;j++)for(let i=0;i<N;i++){const a=j*N+i,b=j*N+(i+1)%N;idx.push(a,b,b+N,a,b+N,a+N);}
      return animeGeometry(pos,idx);
    });
  }
  // A solid tapered lock with a central ridge, not a drawn triangle. It can
  // cast a shadow across a forehead and remain legible in profile.
  // Relative hair-tip morph targets: a rooted lock bends rather than
  // rotating rigidly or sliding off the scalp. Cache the original geometry
  // and four small displacement/normal fields once per haircut. No per-frame
  // geometry copies or mutable simulation state; the same shape exports GLB.
  function hairMorphs(g,R,N,amplitude){
    const base=g.attributes.position,normal=g.attributes.normal,targets=[],normals=[];
    for(const [name,ax,az] of [['left',-1,0],['right',1,0],['back',0,-1],['forward',0,1]]){
      const d=new Float32Array(base.array.length),p=new Float32Array(base.array);
      for(let i=0;i<base.count;i++){
        const f=Math.floor(i/N)/R,w=f*f*(3-2*f),a=amplitude*w;
        d[i*3]=ax*a;d[i*3+1]=-.012*w*w*(Math.abs(ax)+Math.abs(az));d[i*3+2]=az*a*.72;
        for(let k=0;k<3;k++)p[i*3+k]+=d[i*3+k];
      }
      const bent=new T.BufferGeometry();bent.setAttribute('position',new T.BufferAttribute(p,3));bent.setIndex(g.index);bent.computeVertexNormals();
      const nd=new Float32Array(normal.array.length),bn=bent.attributes.normal;
      for(let i=0;i<nd.length;i++)nd[i]=bn.array[i]-normal.array[i];
      const pos=new T.BufferAttribute(d,3),norm=new T.BufferAttribute(nd,3);pos.name=norm.name=name;
      targets.push(pos);normals.push(norm);bent.dispose();
    }
    g.morphAttributes.position=targets;g.morphAttributes.normal=normals;g.morphTargetsRelative=true;return g;
  }
  function animeLock(key,A,B,C,width,lift){
    return once('anime-lock|'+key,()=>{
      const pos=[],idx=[],cols=[],R=32,N=18;
      for(let j=0;j<=R;j++){
        const f=j/R,q=1-f,x=q*q*A[0]+2*q*f*B[0]+f*f*C[0],y=q*q*A[1]+2*q*f*B[1]+f*f*C[1];
        const dx=2*q*(B[0]-A[0])+2*f*(C[0]-B[0]),dy=2*q*(B[1]-A[1])+2*f*(C[1]-B[1]),len=Math.max(.001,Math.hypot(dx,dy)),nx=-dy/len,ny=dx/len;
        const w=Math.max(.002,width*Math.pow(Math.sin(Math.PI*(.12+.88*f)),.76)),z=animeFaceZ(x,clamp(y,-.97,.99))+.023+lift*Math.sin(Math.PI*(.14+.86*f));
        for(let i=0;i<N;i++){const a=i/N*TAU;pos.push(x+nx*w*Math.cos(a),y+ny*w*Math.cos(a),z+Math.sin(a)*w*.39);
          const ridge=Math.pow(Math.max(0,Math.sin(a)),4),shine=.18*ridge*Math.exp(-(((f-.46)/.31)**2)),k=clamp(.66+.17*Math.max(0,Math.sin(a))+shine,.54,1);
          cols.push(k,k*.99,k);}

      }
      for(let j=0;j<R;j++)for(let i=0;i<N;i++){const a=j*N+i,b=j*N+(i+1)%N;idx.push(a,b,b+N,a,b+N,a+N);}
      const g=animeGeometry(pos,idx);g.setAttribute('color',new T.Float32BufferAttribute(cols,3));
      return hairMorphs(g,R,N,clamp(.028+Math.hypot(C[0]-A[0],C[1]-A[1])*.055,.04,.12));
    });
  }
  // Three-dimensional temple and nape hair, following the actual side and
  // rear head profile. Front-only fringe patches left a broad bare cheek/
  // temple wedge in close-ups. These independently swept, tapered locks
  // frame the face and remain solid when filmed from profile or behind.
  function animeWrapLock(key,A,B,C,width,lift){
    return once('anime-wrap|'+key,()=>{
      const R=22,N=12,pos=[],idx=[],cols=[];
      const sample=f=>{
        const q=1-f,az=q*q*A[0]+2*q*f*B[0]+f*f*C[0],y=clamp(q*q*A[1]+2*q*f*B[1]+f*f*C[1],-.93,.98),[rx,rz,z]=animeProfile(y);
        const radial=new T.Vector3(Math.sin(az),0,Math.cos(az)),stand=.020+lift*Math.sin(Math.PI*(.10+.90*f));
        return {p:new T.Vector3(radial.x*rx*1.065,y+.045*Math.max(y,0),radial.z*rz*1.065+z).addScaledVector(radial,stand),radial};
      };
      for(let j=0;j<=R;j++){
        const f=j/R,q=sample(f),a=sample(Math.max(0,f-.005)).p,b=sample(Math.min(1,f+.005)).p,
          tangent=b.sub(a).normalize(),side=new T.Vector3().crossVectors(tangent,q.radial).normalize(),normal=new T.Vector3().crossVectors(side,tangent).normalize();
        const w=Math.max(.002,width*Math.pow(Math.sin(Math.PI*(.11+.89*f)),.69));
        for(let i=0;i<N;i++){
          const t=i/N*TAU,p=q.p.clone().addScaledVector(side,w*Math.cos(t)).addScaledVector(normal,w*.34*Math.sin(t));
          pos.push(p.x,p.y,p.z);
          const ridge=Math.pow(Math.max(0,Math.sin(t)),4),shine=.18*ridge*Math.exp(-(((f-.43)/.29)**2)),v=clamp(.67+.16*Math.max(0,Math.sin(t))+shine,.55,.99);
          cols.push(v,v*.995,v);
        }
      }
      for(let j=0;j<R;j++)for(let i=0;i<N;i++){const a=j*N+i,b=j*N+(i+1)%N;idx.push(a,b,b+N,a,b+N,a+N);}
      const g=animeGeometry(pos,idx);g.setAttribute('color',new T.Float32BufferAttribute(cols,3));
      return hairMorphs(g,R,N,clamp(.038+Math.abs(C[1]-A[1])*.054,.04,.115));
    });
  }
  function animeLockMat(col){const key='anime-lock-mat|'+col;if(mats.has(key))return mats.get(key);
    const m=new T.MeshPhysicalMaterial({color:World.lin(shade(col,1.28)),vertexColors:true,roughness:.44,sheen:.35,sheenColor:World.lin(shade(col,1.25)),sheenRoughness:.4});m.userData.toon='hair';withRim(m);mats.set(key,m);return m;}
  function hairFollow(skull,x,z){
    for(const n of skull.children){
      if(n.userData.hairFollow==null||!n.morphTargetInfluences)continue;
      const w=n.userData.hairFollow??1,side=clamp(x*w,-1,1),front=clamp(z*w,-1,1),a=n.morphTargetInfluences;
      a[0]=Math.max(0,-side);a[1]=Math.max(0,side);a[2]=Math.max(0,-front);a[3]=Math.max(0,front);
    }
  }
  function animeHair(skull,style,col,t) {
    if(style==='bald')return;
    const base=mat('hair',col);
    skull.add(mesh(animeHairCap(style),base));
    // Individual sweeping locks with a visible side part, unequal lengths,
    // a tucked temple and a longer opposite cheek-framing ribbon. The broad
    // cap is only the underlying scalp volume, not the visible haircut.
    const bangs=style==='bob'?
      [[[-.36,1.03],[-.70,.73],[-.72,.30],.146,.11],[[-.30,1.02],[-.47,.76],[-.46,.40],.145,.125],
       [[-.24,1.01],[-.06,.76],[.05,.42],.132,.13],[[-.21,1.02],[.19,.76],[.44,.33],.164,.16],
       [[-.06,1.00],[.37,.83],[.64,.45],.157,.14],[[.22,.96],[.71,.62],[.77,.11],.14,.12],
       [[.45,.82],[.87,.38],[.76,-.25],.105,.10]]:
      [[[-.38,1.02],[-.63,.78],[-.65,.33],.13,.11],[[-.33,1.04],[.00,.82],[.38,.35],.18,.17],
       [[-.20,1.06],[.21,.87],[.61,.43],.16,.17],[[.02,1.02],[.57,.78],[.72,.32],.155,.13],
       [[.34,.91],[.76,.65],[.78,.18],.13,.10]];
    const lock=(geometry,material,weight)=>{const n=mesh(geometry,material);n.userData.hairFollow=weight;skull.add(n);};
    bangs.forEach(([a,b,c,w,l],i)=>lock(animeLock(style+i,a,b,c,w,l),animeLockMat(shade(col,i%2?1.15:1.02)),.56+(i%3)*.11));
    if(style==='bob'){
      lock(animeLock('bob-side-tucked',[-.65,.76],[-.89,.13],[-.69,-.38],.125,.08),animeLockMat(col),.78);
      lock(animeLock('bob-side-long',[.66,.74],[.98,.02],[.55,-.76],.188,.105),animeLockMat(col),1);
      lock(animeLock('bob-side-tip',[.76,.40],[.92,-.20],[.64,-.69],.085,.09),animeLockMat(shade(col,1.12)),.92);
      const wraps=[
        [[-.76,.91],[-.96,.25],[-1.04,-.43],.132,.055,.89],
        [[-1.10,.88],[-1.37,.13],[-1.16,-.62],.176,.074,.96],
        [[-1.60,.78],[-1.92,.05],[-1.70,-.72],.164,.068,1],
        [[.82,.91],[1.12,.17],[.94,-.66],.145,.062,.96],
        [[1.36,.87],[1.59,.13],[1.36,-.72],.174,.080,1],
        [[1.94,.79],[2.19,.05],[1.91,-.79],.152,.069,1],
      ];
      wraps.forEach(([a,b,c,w,l,follow],i)=>lock(animeWrapLock('bob-temple-'+i,a,b,c,w,l),animeLockMat(shade(col,i%2?1.08:.96)),follow));
    }else{
      const tail=style==='ponytail'||style==='bun'?-.27:-.08;
      for(const sx of [-1,1])lock(animeWrapLock(style+'-temple'+sx,[sx*.85,.91],[sx*1.18,.38],[sx*1.04,tail],.12,.065),animeLockMat(col),.58);
    }
    if(style==='bun')skull.add(mesh(sphere(32),base,[0,1,-.40],[.36,.34,.38]));
    if(style==='ponytail'){const tail=mesh(limb(.77,.19,.06,.3),base,[0,.57,-.89]);tail.rotation.x=deg(-28-8*Math.sin(t*2.6));skull.add(tail);}
  }

  // ----- the figure -----
  // A "mannequin" (style) is built low poly: every part a few flat facets, the head a tall pill with its eyes and brows
  // drawn on it and, unless asked for, no mouth (it talks with its head and brows).
  function figure(P, t) {
    LOW = P.style === 'mannequin';
    try { return build(P, t); } finally { LOW = false; }
  }
  function build(P, t) {
    const man = LOW, B = characterBuild(P), anime=P.style==='anime', buildKey=anime?'anime|'+P.build:P.build,L = layoutOf(B, man), height = clamp(+P.height || B.h, .3, 6), k = height / L.top;
    const seed = [...String(P.id || P.name || 'toon')].reduce((h, ch) => Math.imul(h ^ ch.charCodeAt(0), 16777619), 2166136261) >>> 0;
    const moving = P._plan ? !!P._plan.moving : P.keys?.at?.length >= 2, dist = P._plan ? P._plan.dist / k : moving && typeof Actors !== 'undefined' ? Actors.travelled(P, t) / k : 0;
    const c = { P, t, legLen: B.leg, moving, dist, seed: seed % 1000 };
    const { pose, mood } = actingAt(P, t, c);
    const suit = P.outfit === 'suit', office = P.outfit === 'office', tee = P.outfit === 'tee', accent = P.accent || '#f2b134';
    const skin = P.skin || '#e0a98a', top = P.top || (office ? '#3a3e47' : tee ? '#d6c3a1' : '#3f8fc9'), bottom = P.bottom || (office ? top : tee ? '#4b505b' : '#33415c');
    const shoes = P.shoes || (office || tee ? '#1d1d20' : '#f3efe6'), hair = P.hair || '#3b2417', shirtCol = P.shirt || '#f1efe9';
    const sleeves = P.sleeves || (suit || office ? 'long' : tee ? 'short' : B.sleeves), legs = P.legs || (suit || office || tee ? 'trousers' : B.legs);
    const hairStyle = P.hairStyle || (man ? 'bald' : B.hairStyle);
    const mSkin = mat('skin', skin), mTop = mat('cloth', top), mBottom = mat('cloth', suit ? top : bottom), mShoe = suit ? mat('gloss', accent) : mat('shoe', shoes);
    const mHand = suit ? mat('cloth', accent) : mSkin, mShirt = mat('cloth', shirtCol);

    // squash and stretch, keeping the volume: from the feet, so they stay on the ground
    const ex = clamp((P.squash ?? 100) / 100, 0, 3), st = (+World.keyed(P, 'stretch', t, P.stretch ?? 1) || 1) * (1 + ((pose.s ?? 1) - 1) * ex);
    const root = new T.Group(), body = new T.Group(); root.add(body);
    body.scale.set(k / Math.sqrt(st), k * st, k / Math.sqrt(st)); body.position.y = (pose.y || 0) * k;
    const bone = (name, at, parent) => { const b = new T.Bone(); b.name = name; b.position.set(...at); (parent || body).add(b); return b; };
    const hips = bone('Hips', [0, L.hip, 0]);
    const spine = bone('Spine', [0, B.torso * .3, 0], hips), chest = bone('Spine1', [0, B.torso * .35, 0], spine);
    const neck = bone('Neck', [0, B.torso * .35, 0], chest), head = bone('Head', [0, B.neck, 0], neck);
    // the trunk: hips and seat in the trousers' colour, then the top over it
    const [hw, hd] = B.hips, [ww, wd] = B.waist, [cw, cd] = B.chest, Lt = B.torso, belly = P.build === 'round' ? wd * .18 : 0;
    hips.add(mesh(blob(`pelvis|${buildKey}`, [[-B.legR[0] * 1.2, hw * .9, hd * .9, 0], [0, hw, hd, 0], [Lt * .2, mix(hw, ww, .6) * .96, mix(hd, wd, .6) * .92, belly * .5], [Lt * .3, ww * .88, wd * .85, belly]]), mBottom));
    // the top's outline from the waist (u .3 of the way from the hips to the shoulders) up
    const trunk = u => { const f = smooth((u - .3) / .5), g = smooth((u - .88) / .14);
      return [mix(ww, cw, f) * (1 - .15 * g), mix(wd, cd, f) * (1 - .1 * g), belly * (1 - smooth((u - .3) / .45))]; };
    const RING_US = [.32, .45, .58, .72, .86, .95, 1];
    const ringsAt = (us, from, grow = 1) => us.map(u => { const [w, d, z] = trunk(u); return [(u - from) * Lt, w * grow, d * grow, z]; });
    const hem = ringsAt([.17], .3, 1.08); hem[0][2] = Math.max(hem[0][2], hd * 1.04);
    // one piece from the hem to the shoulders, skinned to both bones: it bends smoothly where the spine bends, with
    // no seam between belly and chest
    const shirt = new T.SkinnedMesh(trunkGeo(anime?`anime|trunk|${P.build}`:`trunk|${P.build}`, [...hem, ...ringsAt(RING_US, .3)], Lt), anime?animeClothMat(top):mTop);
    shirt.frustumCulled = false; spine.add(shirt);
    const skinned = [shirt];
    if(anime&&!suit&&!office){
      const details=[
        ['neckline',[[-cw*.137,.998],[-cw*.09,.978],[0,.963],[cw*.09,.978],[cw*.137,.998]],.009,shade(top,.63)],
        ['collar-stitch',[[-cw*.155,.985],[-cw*.09,.965],[0,.947],[cw*.09,.965],[cw*.155,.985]],.0035,shade(top,1.07)],
        ['hem',[[-ww*.42,.225],[-ww*.23,.197],[0,.192],[ww*.23,.197],[ww*.42,.225]],.008,shade(top,.76)],
        ...[1,-1].map(sx=>['shoulder'+sx,[[sx*cw*.39,.965],[sx*cw*.39,.893],[sx*cw*.32,.82]],.0045,shade(top,.75)])
      ];
      for(const [name,curve,width,color] of details){
        const geo=animeSeamGeo(buildKey+'|'+name,shirt.geometry,Lt,curve,width);if(!geo.index.count)continue;
        const piece=new T.SkinnedMesh(geo,mat('cloth',color));piece.frustumCulled=false;spine.add(piece);skinned.push(piece);
      }
      // A casual top has one real cloth pocket sewn into the upper chest.
      // Its raised panel and narrow seams follow the same two-bone skin;
      // the tee retains the unadorned silhouette.
      if((P.outfit||'casual')==='casual'){
        const cx=-cw*.25,w=cw*.19,low=.64,high=.785;
        const pocket=animeGarmentPatch(buildKey,shirt.geometry,Lt,cx,w,low,high);
        if(pocket.index.count){const piece=new T.SkinnedMesh(pocket,mat('cloth',shade(top,1.025)));piece.frustumCulled=false;piece.userData.animeGarment='pocket';spine.add(piece);skinned.push(piece);}
        const left=cx-w*.5,right=cx+w*.5,edge=[[left,high],[left+.008,low+.018],[cx,low],[right-.008,low+.018],[right,high]],upper=[[left,high],[cx,high],[right,high]];
        for(const [name,curve] of [['pocket-edge',edge],['pocket-opening',upper]]){
          const geo=animeSeamGeo(buildKey+'|'+name,shirt.geometry,Lt,curve,.0038,.006);if(!geo.index.count)continue;
          const piece=new T.SkinnedMesh(geo,mat('cloth',shade(top,.75)));piece.frustumCulled=false;spine.add(piece);skinned.push(piece);
        }
      }
    }
    // a suit's shirt and tie: laid down the front of the top, just clear of it, and bent with it
    if (office) {
      const front = frontPieces(buildKey, trunk, Lt, RING_US);
      for (const [geo, m] of [[front.vee(cw), mShirt], [front.tie(cw), tieMat(P.tie || '#b3261e', P.tie2 || '#5c0f0b')]]) {
        const piece = new T.SkinnedMesh(geo, m); piece.frustumCulled = false; spine.add(piece); skinned.push(piece);
      }
    }
    if (suit) spine.add(mesh(blob(`belt|${buildKey}`, [[-Lt * .02, ww * 1.06, wd * 1.06, belly], [Lt * .06, ww * 1.06, wd * 1.06, belly]], 32), mat('gloss', P.belt || shade(accent, .5))));
    else if (legs === 'skirt') hips.add(mesh(blob(`skirt|${buildKey}`, [[-B.leg * .42, hw * 1.7, hd * 1.6, 0], [-B.leg * .1, hw * 1.25, hd * 1.2, 0], [Lt * .3, ww * 1.02, wd * 1.02, belly]], 36), mBottom));
    neck.add(mesh(limb(B.neck + B.head * .25, B.head * .36, B.head * .4), mSkin, [0, B.neck + B.head * .25, 0]));
    // a shirt collar round the bottom of the neck
    if (office) neck.add(mesh(limb(B.neck * .75, B.head * .45, B.head * .47, 0), mShirt, [0, B.neck * .55, 0]));
    if(anime&&!suit&&!office)neck.add(mesh(animeCollar(B.head*.49),mat('cloth',shade(top,.68)),[0,B.neck*.13,0],[1,1,1.05]));

    // arms: from the shoulders, sleeves as asked; mitten hands with a thumb
    for (const [side, sx] of [['Left', 1], ['Right', -1]]) {
      const [a1, a2] = B.arm, [r1, r2] = B.armR, sh = bone(side + 'Arm', [sx * (cw / 2 - r1 * .75), B.torso * .35 - r1 * 1.15, 0], chest);
      const fore = bone(side + 'ForeArm', [0, -a1, 0], sh), hand = bone(side + 'Hand', [0, -a2, 0], fore);
      sh.add(mesh(limb(a1, r1, r1 * .86, .1), sleeves === 'long' ? mTop : mSkin));
      if (sleeves === 'short') sh.add(mesh(limb(a1 * .45, r1 * 1.28, r1 * 1.22, 0), mTop));
      fore.add(mesh(limb(a2, r1 * .86, r2, .12), sleeves === 'long' && !suit ? mTop : suit ? mTop : mSkin));
      if (suit) fore.add(mesh(limb(a2 * .35, r2 * 1.25, r2 * 1.15, 0), mHand, [0, -a2 * .65, 0]));
      // the shirt's cuffs just showing past the jacket's sleeves
      if (office) fore.add(mesh(limb(a2 * .09, r2 * 1.1, r2 * 1.08, 0), mShirt, [0, -a2 * .9, 0]));
      else if(anime&&!suit&&sleeves==='long')fore.add(mesh(limb(a2*.12,r2*1.12,r2*1.09,0),mat('cloth',shade(top,.72)),[0,-a2*.87,0]));
      const hs = B.hand;
      hand.add(mesh(sphere(24), mHand, [0, -hs * .5, hs * .05], [hs * .3, hs * .6, hs * .5]));
      const thumb = mesh(limb(hs * .32, hs * .14, hs * .11, 0), mHand, [-sx * hs * .14, -hs * .25, hs * .34]); thumb.rotation.set(deg(-50), 0, deg(-sx * 25)); hand.add(thumb);
    }
    // legs: trousers, shorts or bare under a skirt; shoes
    for (const [side, sx] of [['Left', 1], ['Right', -1]]) {
      const [r1, r2] = B.legR, half = B.leg / 2, up = bone(side + 'UpLeg', [sx * (hw / 2 - r1 * 1.05), -.01, 0], hips);
      const shin = bone(side + 'Leg', [0, -half, 0], up), foot = bone(side + 'Foot', [0, -half, 0], shin);
      const bare = legs === 'shorts' || legs === 'skirt';
      up.add(mesh(limb(half, r1, r1 * .82, .12), bare ? mSkin : mBottom));
      if (legs === 'shorts') up.add(mesh(limb(half * .55, r1 * 1.25, r1 * 1.2, 0), mBottom));
      shin.add(mesh(limb(half, r1 * .82, r2, .14), bare ? mSkin : mBottom));
      if (bare) shin.add(mesh(limb(half * .25, r2 * 1.12, r2 * 1.1, 0), mat('cloth', P.socks || '#f4f1ea'), [0, -half * .72, 0]));
      if (suit) shin.add(mesh(limb(half * .5, r2 * 1.3, r2 * 1.2, 0), mShoe, [0, -half * .5, 0]));
      const [fl, fh, fw] = B.foot;
      foot.add(mesh(shoe(fl, fh, fw), mShoe, [0, -L.ankle, fl * .22]));
    }

    // mood, with a blink now and then and the lip sync from what they say
    const blink = typeof Actors !== 'undefined' && Actors.blinkAt ? Actors.blinkAt(P, t) : 0;
    const lip = typeof Actors !== 'undefined' && Actors.mouthAt ? Actors.mouthAt(P, t) : { open: 0, wide: 0, round: 0, talking: false };
    const m = mood, talk = lip.talking ? 1 : 0, mouthKind = P.mouth || (man ? 'none' : 'full');
    if(anime)animeSpeechMotion(pose.b,lip,mouthKind==='none');
    const skull = new T.Group(); head.add(skull);
    if (man) {
      // the head: a tall pill in head units, the face drawn on its flat sides; hair, if any, over its round top
      skull.position.set(0, B.head * PILL.at, B.head * .02); skull.scale.setScalar(B.head);
      skull.add(mesh(pillGeo(), mSkin));
      if (hairStyle !== 'bald') {
        const mh = mat('hair', hair), cap = new T.Group(); cap.position.y = PILL.h; cap.scale.setScalar(PILL.r); skull.add(cap);
        cap.add(mesh(hairGeo(hairStyle), mh));
        if (hairStyle === 'bun') cap.add(mesh(sphere(24), mh, [0, .98, -.38], .36));
        if (hairStyle === 'ponytail') { const tail = mesh(limb(.75, .2, .1, .3), mh, [0, .55, -.95]); tail.rotation.x = deg(-28 - 8 * Math.sin(t * 2.6)); cap.add(tail); }
      }
      drawnFace(skull, P, pose, m, blink, lip, talk, mouthKind);
    } else if(P.style==='anime') {
      skull.position.set(0,B.head*.80,B.head*.03);
      skull.scale.set(B.head*B.skull[0],B.head*B.skull[1],B.head*B.skull[2]);
      // The underlying head has real tapered jaw/nose topology. Mark the
      // character for the renderer's already-existing fine-edge multisampling.
      skull.userData.fine=true;
      skull.add(mesh(animeHeadGeo(),animeSkinMat(skin)));
      for(const sx of [1,-1]){const ear=mesh(sphere(24),mSkin,[sx*.86,-.125,-.07],[.13,.21,.16]);ear.rotation.z=deg(-sx*12);skull.add(ear);}
      animeHair(skull,hairStyle,hair,t);
      const beforeT=Math.max(0,t-.075),before=actingAt(P,beforeT,{...c,t:beforeT}).pose;
      if(typeof Actors!=='undefined'&&Actors.mouthAt)animeSpeechMotion(before.b,Actors.mouthAt(P,beforeT),mouthKind==='none');
      const manual=typeof Pose!=='undefined'?Pose.poseAt(P,t):{},previous=typeof Pose!=='undefined'?Pose.poseAt(P,beforeT):{};
      const delta=(axis)=>['Head','Neck'].reduce((sum,b)=>sum+(pose.b[b]?.[axis]||0)-(before.b[b]?.[axis]||0)+(+manual[b]?.[axis]||0)-(+previous[b]?.[axis]||0),0);
      skull.userData.hairRest=[clamp(-delta(1)/20,-1,1),clamp(-delta(0)/20,-1,1)];
      hairFollow(skull,...skull.userData.hairRest);
      animeFace(skull,P,pose,m,blink,lip,talk,mouthKind,manual['@look']);
    } else {
      // the head: a ball, scaled to the build's skull; everything on the face in its units (radius 1, facing +Z)
      skull.position.set(0, B.head * .8, B.head * .03); skull.scale.set(B.head * B.skull[0], B.head * B.skull[1], B.head * B.skull[2]);
      skull.add(mesh(sphere(40), mSkin));
      // nose and ears
      skull.add(mesh(sphere(20), mat('skin', shade(skin, .97)), [0, -.14, .96], P.build === 'tall' ? [.15, .17, .2] : [.15, .12, .12]));
      for (const sx of [1, -1]) skull.add(mesh(sphere(20), mSkin, [sx * .97, -.04, -.05], [.12, .26, .17]));
      if (hairStyle !== 'bald') {
        const mh = mat('hair', hair);
        skull.add(mesh(hairGeo(hairStyle), mh));
        if (hairStyle === 'bun') skull.add(mesh(sphere(24), mh, [0, .98, -.38], .36));
        if (hairStyle === 'ponytail') { const tail = mesh(limb(.75, .2, .1, .3), mh, [0, .55, -.95]); tail.rotation.x = deg(-28 - 8 * Math.sin(t * 2.6)); skull.add(tail); }
      }
      // eyes, on bones so a pose's "@look" and the look-at turn them; an iris with a dark rim, a pupil and a glint
      const er = B.eye, ey = .06, ex2 = .3 + er * .35, ez = Math.sqrt(Math.max(0, 1 - ex2 * ex2 - ey * ey)) - er * .45;
      const iris = P.eyes || '#5b3a22', mWhite = mat('gloss', '#f6f3ec'), mIris = mat('gloss', iris), mRim = mat('gloss', shade(iris, .35)), mPupil = mat('gloss', '#0b0807');
      for (const [side, sx] of [['Left', 1], ['Right', -1]]) {
        const eye = new T.Bone(); eye.name = side + 'Eye'; eye.position.set(sx * ex2, ey, ez); skull.add(eye);
        eye.rotation.set(deg(-clamp(pose.eyes?.[0] || 0, -35, 35)), deg(clamp(pose.eyes?.[1] || 0, -40, 40)), 0, 'YXZ');
        eye.add(mesh(sphere(32), mWhite, null, er));
        eye.add(mesh(cap(.62), mRim, null, er * 1.003));
        eye.add(mesh(cap(.56), mIris, null, er * 1.006));
        eye.add(mesh(cap(.27 * clamp(m.pupil, .5, 1.6)), mPupil, null, er * 1.009));
        eye.add(mesh(sphere(12), mat('glow', '#ffffff'), [-.33 * er, .36 * er, .88 * er], er * .085));
        // lids: shells just bigger than the eye, turned down over it; slanted for cross or sad
        const lid = new T.Group(); lid.position.copy(eye.position); lid.rotation.z = deg(sx * m.lidTilt); skull.add(lid);
        const upAt = mix(m.lidU, -6, blink), loAt = mix(m.lidL, -12, blink * .7);
        const upper = mesh(shell(true), mSkin, null, er * 1.1); upper.rotation.x = deg(-upAt); lid.add(upper);
        const lash = mesh(lashes(), mat('gloss', P.lashes || '#2a1a14'), null, er * 1.1); lash.rotation.x = deg(-upAt); lid.add(lash);
        const lower = mesh(shell(false), mSkin, null, er * 1.04); lower.rotation.x = deg(-loAt); lid.add(lower);
        // brows: a short tapered bar on the forehead
        const bx = sx * (ex2 + .02), by = ey + er + .13 + m.brow + sx * m.arch, bz = Math.sqrt(Math.max(0, 1 - bx * bx - by * by)) + .02;
        const brow = new T.Group(); brow.position.set(bx, by, bz); brow.rotation.set(-Math.asin(clamp(by, -1, 1)) * .8, Math.atan2(bx, bz) * .9, deg(sx * m.tilt), 'YXZ'); skull.add(brow);
        const bar = mesh(limb(er * 1.25, er * .17, er * .11, 0, .7), mat('hair', P.brows || shade(hair === '#f3efe6' ? '#8a7b6a' : hair, .8)), [-sx * er * .62, 0, 0]);
        bar.rotation.z = deg(sx * 90); brow.add(bar);
      }
      // the mouth: the mood's shape, opened and shaped further by what they say
      if (mouthKind !== 'none') {
        const mouth = { open: clamp(Math.max(m.open, lip.open * .9 + m.open * .3 * talk), 0, 1), smile: m.smile * (1 - .35 * talk * lip.open), wide: clamp(mix(m.wide, lip.wide, talk * .6), 0, 1), round: clamp(Math.max(m.round, lip.round), 0, 1), skew: m.skew };
        const mg = mouthGeos(mouth);
        skull.add(mesh(mg.inside, mat('skin', P.mouthColor || '#4a1820')));
        if (mg.teeth) skull.add(mesh(mg.teeth, mat('gloss', '#f8f6f0')));
        if (mg.tongue) skull.add(mesh(mg.tongue, mat('skin', '#d4646e')));
      }
    }
    // a little nod while talking; more of one with no mouth to show it
    const nod = man && mouthKind === 'none' ? 3.8 : 2.2;
    if (talk && !anime) pose.b.Head = (pose.b.Head || [0, 0, 0]).map((v, i) => v + [nod * Math.sin(t * 5.3) * (.4 + lip.open), 1.2 * Math.sin(t * 2.1), 0][i]);

    // the trunk's skin takes the bones as they stand now, at rest, before the pose turns them
    root.updateMatrixWorld(true); const skel = new T.Skeleton([spine, chest]); for (const s of skinned) s.bind(skel);
    // the acting pose on the bones (the rest is arms hanging, feet together, facing +Z)
    body.traverse(n => { if (n.isBone && pose.b[n.name]) { const [x, y, z] = pose.b[n.name]; n.rotation.set(deg(x), deg(y), deg(z), 'XYZ'); } });
    root.userData.toonOf = P.id;
    // Runtime rig references are not glTF extras. The exporter already
    // writes these actual nodes, skin, meshes and morph weights. Serializing
    // this reference bundle was also writing nested Object3D JSON for the
    // entire head/skeleton, adding tens of MB to each animation frame.
    // Non-enumerable keeps direct editor/staging access but not JSON copies.
    Object.defineProperty(root.userData,'toon',{value:{k,B,L,st,head,neck,skull},enumerable:false,writable:true,configurable:true});
    return root;
  }

  // ----- a suit's shirt and tie, down the front of the top -----
  // Each is a strip of rows [u, half width] from the bottom up (u of the way from the hips to the shoulders), every
  // point just in front of the top's surface there: on its flat facets when it is low poly, as its smooth shape
  // otherwise. Skinned like the top, it bends with it.
  function frontPieces(build, trunk, Lt, RING_US) {
    const N = segOf(32);
    // the top's ring at u, as its shape has it between the rings it is made through: straight when low poly
    const ringAt = u => {
      if (!LOW) return trunk(u);
      const i = RING_US.findIndex(x => x >= u); if (i <= 0) return trunk(Math.max(u, RING_US[0]));
      const a = RING_US[i - 1], b = RING_US[i], A = trunk(a), Bv = trunk(b); return A.map((v, j) => mix(v, Bv[j], (u - a) / (b - a)));
    };
    // how far forward the surface is x across a ring of half sizes rx, rz, its first corner straight ahead
    const frontZ = (x, rx, rz) => {
      const ax = Math.min(Math.abs(x), rx * .999);
      for (let s = 0; s < N; s++) {
        const a0 = s / N * TAU, a1 = Math.min(Math.PI / 2, (s + 1) / N * TAU), x0 = Math.sin(a0) * rx, x1 = Math.sin(a1) * rx;
        if (ax <= x1 || a1 >= Math.PI / 2) return mix(Math.cos(a0) * rz, Math.cos(a1) * rz, clamp((ax - x0) / Math.max(1e-9, x1 - x0), 0, 1));
      }
      return 0;
    };
    const strip = (name, rows, off) => once(`front|${name}|${build}`, () => {
      const us = [...new Set([...rows.map(r => r[0]), ...RING_US.filter(u => u > rows[0][0] && u < rows[rows.length - 1][0])])].sort((a, b) => a - b);
      const hwAt = u => { const i = rows.findIndex(r => r[0] >= u); if (i <= 0) return rows[Math.max(0, i)][1]; const a = rows[i - 1], b = rows[i]; return mix(a[1], b[1], (u - a[0]) / (b[0] - a[0])); };
      const xs = [-1, -.5, 0, .5, 1], pos = [], uv = [], idx = [], si = [], sw = [];
      for (const u of us) {
        const [w, d, z] = ringAt(u), hw = hwAt(u), y = (u - .3) * Lt, wt = smooth((u - .45) / .3);
        for (const x of xs) { const px = x * hw; pos.push(px, y, frontZ(px, w / 2, d / 2) + z + off); uv.push(px * 14, y * 14); si.push(0, 1, 0, 0); sw.push(1 - wt, wt, 0, 0); }
      }
      for (let r = 0; r + 1 < us.length; r++) for (let c = 0; c + 1 < xs.length; c++) {
        const a = r * xs.length + c, b = a + 1, a2 = a + xs.length, b2 = b + xs.length; idx.push(a, b, b2, a, b2, a2);
      }
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
      g.setAttribute('skinIndex', new T.Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', new T.Float32BufferAttribute(sw, 4)); g.setIndex(idx); g.computeVertexNormals(); return g;
    });
    return {
      // the shirt: a V from the collar down to the middle of the chest
      vee: cw => strip('vee', [[.6, 0], [.8, cw * .1], [1, cw * .19]], .004),
      // the tie: a point at the bottom, the blade narrowing as it rises, then the knot at the collar
      tie: cw => strip('tie', [[.33, 0], [.37, cw * .11], [.86, cw * .088], [.905, cw * .072], [.915, cw * .052], [.93, cw * .085], [.975, cw * .075]], .01),
    };
  }
  // a tie's cloth: diagonal stripes, repeating every few centimetres
  function tieMat(a, b) {
    const key = (LOW ? 'lo|' : '') + 'tie|' + a + '|' + b; let m = mats.get(key); if (m) return m;
    const cv = document.createElement('canvas'); cv.width = cv.height = 64; const g = cv.getContext('2d');
    g.fillStyle = a; g.fillRect(0, 0, 64, 64); g.strokeStyle = b; g.lineWidth = 9;
    for (let i = -64; i <= 128; i += 32) { g.beginPath(); g.moveTo(i, 64); g.lineTo(i + 64, 0); g.stroke(); }
    const tx = new T.CanvasTexture(cv); tx.wrapS = tx.wrapT = T.RepeatWrapping; tx.colorSpace = T.SRGBColorSpace;
    m = new T.MeshStandardMaterial({ map: tx, roughness: .55, flatShading: LOW }); m.userData.toon = 'cloth'; withRim(m); mats.set(key, m); return m;
  }

  // ----- the mannequin's head: a tall pill of flat facets, its face drawn on it -----
  const pillGeo = () => once('pill', () => {
    const { r, h } = PILL, rings = [[-h - r, 0, 0]];
    for (const a of [-60, -30, 0]) rings.push([-h + Math.sin(deg(a)) * r, Math.cos(deg(a)) * r, Math.cos(deg(a)) * r]);
    for (const a of [0, 30, 60]) rings.push([h + Math.sin(deg(a)) * r, Math.cos(deg(a)) * r, Math.cos(deg(a)) * r]);
    rings.push([h + r, 0, 0]);
    return loft(rings, PILL.seg);
  });
  // how far out the pill's flat sides are at an angle round it (0 straight ahead, where a corner is)
  const pillR = th => { const n = PILL.seg, s = TAU / n, a = ((th % s) + s) % s; return PILL.r * Math.cos(Math.PI / n) / Math.cos(a - s / 2); };
  // a point on the face, x across it (as a distance round the pill) and y up, `off` out from the facets
  const facePt = (x, y, off) => { const th = x / PILL.r, r = pillR(th) + off; return [Math.sin(th) * r, y, Math.cos(th) * r]; };
  // what is drawn on the face: flat colour, a little in front of the skin so it never flickers into it, no ink round it
  function inkMat(color, layer) {
    const key = 'drawn|' + color + '|' + layer; let m = mats.get(key); if (m) return m;
    m = new T.MeshBasicMaterial({ color: World.lin ? World.lin(color) : new T.Color(color), side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1 - layer, polygonOffsetUnits: -2 - 2 * layer });
    m.userData.noInk = true; m.userData.noToon = true; mats.set(key, m); return m;
  }
  // an oval drawn on the face round (cx, 0), half sizes ax and ay, turned rot degrees: laid point by point on the
  // facets, in rings, so where it crosses a corner of the pill it bends with it
  function decal(cx, ax, ay, rot, off) {
    return once(`decal|${q3(cx)}|${q3(ax)}|${q3(ay)}|${Math.round(rot)}|${off}`, () => {
      const R = 6, A = 28, co = Math.cos(deg(rot)), si = Math.sin(deg(rot)), pos = [...facePt(cx, 0, off)], idx = [];
      for (let i = 1; i <= R; i++) for (let j = 0; j < A; j++) {
        const a = j / A * TAU, ex = Math.cos(a) * ax * i / R, ey = Math.sin(a) * ay * i / R;
        pos.push(...facePt(cx + ex * co - ey * si, ex * si + ey * co, off));
      }
      for (let j = 0; j < A; j++) idx.push(0, 1 + j, 1 + (j + 1) % A);
      for (let i = 1; i < R; i++) for (let j = 0; j < A; j++) {
        const a = 1 + (i - 1) * A + j, b = 1 + (i - 1) * A + (j + 1) % A; idx.push(a, a + A, b + A, a, b + A, b);
      }
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
    });
  }
  const disc = () => once('disc', () => new T.CircleGeometry(1, 20));
  // The face: two big white ovals with black pupils, brows as thin strokes above them, and a mouth only if asked
  // for. The ovals open and close with the mood's lids and blink; the pupils wander as eyes do, or turn to what the
  // character looks at; the brows carry the mood (and bob as it talks).
  function drawnFace(skull, P, pose, m, blink, lip, talk, mouthKind) {
    const open = clamp((m.lidU - m.lidL) / 88, .15, 1.3), shift = ((m.lidU + m.lidL) / 2 + 6) / 90;
    const ax = .19, ay = .24, cy0 = .15, pr = .085 * clamp(m.pupil, .5, 1.6), eyes = [];
    const white = P.eyeWhite || '#f7f5ef', pupilCol = P.eyes && P.eyes !== '#5b3a22' ? P.eyes : '#121212', browCol = P.brows || '#1b1b1b';
    for (const sx of [1, -1]) {
      const cx = sx * .33, h = open * (1 - .94 * blink), cy = cy0 + shift * ay;
      const w = mesh(decal(cx, ax, ay, 0, .012), inkMat(white, 0)); w.position.y = cy; w.scale.y = Math.max(.02, h); skull.add(w);
      // the pupil: a flat disc on the facet it is over, kept inside the white
      const pupil = mesh(disc(), inkMat(pupilCol, 1)); skull.add(pupil);
      const place = (nx, ny) => {
        const px = cx + clamp(nx, -1, 1) * (ax - pr * .9), py = cy + clamp(ny, -1, 1) * Math.max(0, ay * h - pr * .9), [x, y, z] = facePt(px, py, .022);
        const s = TAU / PILL.seg, th = px / PILL.r;
        pupil.position.set(x, y, z); pupil.rotation.set(0, Math.floor(th / s) * s + s / 2, 0);
        pupil.scale.set(pr, pr * Math.min(1, ay * h / pr * .95), 1);
      };
      const n0 = [clamp((pose.eyes?.[1] || 0) / 40, -1, 1), clamp((pose.eyes?.[0] || 0) / 35, -1, 1)];
      place(...n0); eyes.push({ side: sx, at: [cx, cy], n0, place });
      if (h < .2) pupil.visible = false;
      // the brow: a thin stroke, its inner end down for cross and up for worried
      const by = Math.min(PILL.h - .03, cy + ay * Math.min(1.15, open) + .1 + m.brow * 1.3 + sx * m.arch + (talk ? .045 * lip.open : 0));
      const brow = mesh(decal(cx, .17, .028, sx * m.tilt, .015), inkMat(browCol, 1)); brow.position.y = by; skull.add(brow);
    }
    skull.userData.drawnEyes = eyes;
    // the mouth: a dark line that opens as they talk
    if (mouthKind !== 'none') {
      const o = clamp(Math.max(m.open, lip.open * .9), 0, 1), wide = clamp(mix(m.wide, lip.wide, talk * .6), 0, 1);
      const mo = mesh(decal(0, Math.round((.09 + .08 * wide) * 100) / 100, Math.round((.014 + .15 * o) * 100) / 100, 0, .012), inkMat(P.mouthColor || '#3a1b1b', 0));
      mo.position.y = -.34; skull.add(mo);
    }
  }

  World.custom.toon = (P, t = 0) => {
    const g = new T.Group(), f = figure(P, t);
    // a pose from the scene editor (presets, joints by hand, pose keys) over the acting
    World.poseHook?.(f, P, t);
    g.add(f); g.scale.setScalar(M); return g;
  };
  World.PARTS.push('toon');
  // where a camera aims on a character: its face, unless told the body or the feet
  const aimWas = World.aimHeight;
  World.aimHeight = (Q, a) => {
    if (Q?.type !== 'toon') return aimWas ? aimWas(Q, a) : null;
    const B = characterBuild(Q), L = layoutOf(B, Q.style === 'mannequin'), k = clamp(+Q.height || B.h, .3, 6) / L.top;
    return (a === 'feet' ? .1 : a === 'body' ? L.hip * 1.15 : L.headC) * k;
  };

  // ----- looking at something: the head and then the eyes turn to another prop, or to the camera -----
  // "look": a prop's id or name, or "camera"; "looks": [{t, at}] to change what they look at over time ("at": null
  // to look ahead again). The head turns at most 60° across and 35° up or down, the eyes the rest.
  const lookAtTime = (P, t) => {
    const list = (Array.isArray(P.looks) ? P.looks : []).filter(l => l && 'at' in l).map(l => ({ ...l, t: +l.t || 0 })).sort((a, b) => a.t - b.t);
    if (!list.length) return P.look ? { at: P.look, w: 1 } : null;
    let i = -1; for (let k = 0; k < list.length; k++) if (list[k].t <= t + 1e-6) i = k;
    if (i < 0) return P.look ? { at: P.look, w: 1 } : null;
    const cur = list[i], prev = list[i - 1], f = smooth((t - cur.t) / .35);
    if (f >= 1 || !prev) return cur.at ? { at: cur.at, w: prev ? 1 : f } : null;
    return { at: cur.at, from: prev.at, w: f };
  };
  // Anime eyes acquire a new fixation before the head follows it. The
  // existing look keys are the only direction input: every value is a pure
  // function of the shot's time, so scrubbing/export cannot accumulate lag.
  function animeLookAtTime(P,t){
    const k=(Array.isArray(P.looks)?P.looks:[]).filter(x=>x&&'at'in x).map(x=>({...x,t:+x.t||0})).sort((a,b)=>a.t-b.t);
    let i=-1;for(let n=0;n<k.length;n++)if(k[n].t<=t+1e-6)i=n;
    if(i<0)return P.look?{from:null,at:P.look,eye:1,head:1,neck:1,elapsed:Infinity}:null;
    const q=k[i],from=i>0?k[i-1].at:P.look||null,elapsed=Math.max(0,t-q.t),
      // Fixation within roughly two frames at 24 fps; head and neck have
      // different delayed, eased reaches, rather than mirroring eye motion.
      eye=smooth(elapsed/.09),head=smooth((elapsed-.045)/.29),neck=smooth((elapsed-.085)/.35);
    return {from,at:q.at,eye,head,neck,elapsed};
  }
  // Interpolate directions on a sphere around the actual actor instead of
  // crossing the actor's head when two opposite world positions are lerped.
  function lookGoal(from,to,origin,f){
    if(!from&&!to)return {goal:null,w:0};
    if(!from)return {goal:to,w:f};if(!to)return {goal:from,w:1-f};
    const a=from.clone().sub(origin),b=to.clone().sub(origin),al=a.length(),bl=b.length();
    if(al<1e-6||bl<1e-6)return {goal:from.clone().lerp(to,f),w:1};
    a.multiplyScalar(1/al);b.multiplyScalar(1/bl);
    const q=new T.Quaternion().setFromUnitVectors(a,b),d=a.applyQuaternion(new T.Quaternion().slerp(q,f));
    return {goal:origin.clone().addScaledVector(d,mix(al,bl,f)),w:1};
  }
  function targetOf(at, ctx) {
    if (!at) return null;
    if (at === 'camera') return ctx.cam?.position?.clone() || null;
    if (Array.isArray(at)) return new T.Vector3((+at[0] || 0) * M, (+at[1] || 0) * M + ctx.ground, (+at[2] || 0) * M);
    if(ctx.animeTargets?.has(at))return ctx.animeTargets.get(at).clone();
    let node = null, Q = null;
    ctx.B.props?.traverse(n => { if (!node && n.userData.toonOf != null && (n.userData.toonOf === at)) node = n; });
    if (node) { const h = node.userData.toon; const p = new T.Vector3(); h.skull.getWorldPosition(p); return p; }
    const f = World.findPart?.(ctx.o.objects, at); Q = f?.P || f;
    const pm = World.partMatrix(ctx.o, Q?.id || at, ctx.t); if (!pm) return null;
    const p = new T.Vector3(); pm.m.decompose(p, new T.Quaternion(), new T.Vector3()); p.y += (+(pm.P.size?.[1]) || 0) * M / 2; return p;
  }
  const turnTo = (bone, target, amount, maxYaw, maxPitch) => {
    // the target in the bone's parent's space, from the bone: how far across and up it is from straight ahead
    const par = bone.parent; par.updateMatrixWorld(true);
    const local = par.worldToLocal(target.clone()).sub(bone.position);
    const yaw = clamp(Math.atan2(local.x, local.z), -maxYaw, maxYaw) * amount, pitch = clamp(Math.atan2(local.y, Math.hypot(local.x, local.z)), -maxPitch, maxPitch) * amount;
    bone.quaternion.premultiply(new T.Quaternion().setFromEuler(new T.Euler(-pitch, yaw, 0, 'YXZ')));
    bone.updateMatrixWorld(true);
  };
  function animeTurnTo(bone,target,amount,maxYaw,maxPitch){
    if(!target||amount<=0)return;
    const parent=bone.parent;parent.updateMatrixWorld(true);
    const local=parent.worldToLocal(target.clone()).sub(bone.position);if(local.lengthSq()<1e-12)return;
    const yaw=clamp(Math.atan2(local.x,local.z),-maxYaw,maxYaw),pitch=clamp(Math.atan2(local.y,Math.hypot(local.x,local.z)),-maxPitch,maxPitch);
    const desired=new T.Vector3(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch));
    // Preserve the acting pose's existing roll and measure correction from
    // its actual forward orientation, not from straight-ahead zero Euler.
    const current=new T.Vector3(0,0,1).applyQuaternion(bone.quaternion),delta=new T.Quaternion().setFromUnitVectors(current,desired);
    bone.quaternion.premultiply(new T.Quaternion().slerp(delta,amount));bone.updateMatrixWorld(true);
  }
  function animeAim(r,Q,ctx){
    const h=r.userData.toon,L=animeLookAtTime(Q,ctx.t);
    const base=h.lookBase||(h.lookBase={neck:h.neck.quaternion.clone(),head:h.head.quaternion.clone()});
    h.neck.quaternion.copy(base.neck);h.head.quaternion.copy(base.head);r.updateMatrixWorld(true);
    const eyes=h.skull.userData.drawnEyes||[],rest=h.skull.userData.hairRest||[0,0];
    if(!L){for(const e of eyes)e.place(...e.n0);hairFollow(h.skull,...rest);return;}
    // Resolve both actual targets from the same rest pose before applying
    // a head turn. This avoids dependence on which frame was viewed before.
    const from=targetOf(L.from,ctx),to=targetOf(L.at,ctx),origin=h.skull.getWorldPosition(new T.Vector3());
    const targetAngles=goal=>{if(!goal)return [0,0];const p=h.skull.worldToLocal(goal.clone());return [Math.atan2(p.x,p.z),Math.atan2(p.y,Math.hypot(p.x,p.z))];};
    const A=targetAngles(from),Z=targetAngles(to),wrap=a=>Math.atan2(Math.sin(a),Math.cos(a)),u=Math.max(0,L.elapsed-.065),
      // Opposite to the turn at first, then a small damped overshoot. No
      // accumulated simulation and no displacement of the pinned hair roots.
      follow=Number.isFinite(L.elapsed)?Math.exp(-u*7)*Math.sin(u*17):0;
    const x=clamp(rest[0]-wrap(Z[0]-A[0])*1.30*follow,-1,1),z=clamp(rest[1]-(Z[1]-A[1])*1.20*follow,-1,1);
    hairFollow(h.skull,x,z);
    const neckGoal=lookGoal(from,to,origin,L.neck),headGoal=lookGoal(from,to,origin,L.head),eyeGoal=lookGoal(from,to,origin,L.eye);
    animeTurnTo(h.neck,neckGoal.goal,neckGoal.w*.36,deg(60),deg(35));
    animeTurnTo(h.head,headGoal.goal,headGoal.w*.86,deg(60),deg(35));
    h.skull.updateMatrixWorld(true);
    if(!eyeGoal.goal||eyeGoal.w<=0){for(const e of eyes)e.place(...e.n0);return;}
    const local=h.skull.worldToLocal(eyeGoal.goal.clone());
    for(const e of eyes){
      const dx=local.x-e.at[0],dy=local.y-e.at[1],dz=local.z-e.at[2];
      const nx=Math.atan2(dx,dz)/deg(35),ny=Math.atan2(dy,Math.hypot(dx,dz))/deg(28);
      e.place(mix(e.n0[0],nx,eyeGoal.w),mix(e.n0[1],ny,eyeGoal.w));
    }
  }
  World.stageHooks.push(ctx => {
    const { B, o, t } = ctx; if (!B.props) return;
    const cast=[];B.props.traverse(r=>{if(r.userData.toonOf==null||!r.userData.toon)return;
      const P=o.objects&&World.findPart?.(o.objects,r.userData.toonOf),Q=P?.P||P;if(Q)cast.push({r,Q});});
    // Snapshot actual cast positions from their base poses before any anime
    // actor turns. Two people looking at each other must not depend on the
    // scene traversal order or on an earlier call to stage the same frame.
    // Scenes without directed anime gaze retain the original traversal cost.
    const directs=({r,Q})=>Q.style==='anime'&&(Q.look||Q.looks?.length||r.userData.toon.lookBase),animeCast=cast.filter(directs);
    const animeTargets=new Map();
    if(animeCast.length){
      for(const {r} of animeCast){const h=r.userData.toon;
        const base=h.lookBase||(h.lookBase={neck:h.neck.quaternion.clone(),head:h.head.quaternion.clone()});
        h.neck.quaternion.copy(base.neck);h.head.quaternion.copy(base.head);r.updateMatrixWorld(true);
      }
      for(const {r} of cast)animeTargets.set(r.userData.toonOf,r.userData.toon.skull.getWorldPosition(new T.Vector3()));
    }
    for (const {r,Q} of cast) {
      if(Q.style==='anime'){if(directs({r,Q}))animeAim(r,Q,{...ctx,animeTargets});continue;}
      const L = lookAtTime(Q, t); if (!L) continue;
      const tgt = targetOf(L.at, { ...ctx }), from = L.from ? targetOf(L.from, { ...ctx }) : null;
      const h = r.userData.toon;
      // the world may be staged more than once for a frame: start each time from the pose, not from the last turn
      const base = h.lookBase || (h.lookBase = { neck: h.neck.quaternion.clone(), head: h.head.quaternion.clone() });
      h.neck.quaternion.copy(base.neck); h.head.quaternion.copy(base.head); r.updateMatrixWorld(true);
      // with no earlier target, it turns from looking ahead; told to look ahead again, it turns back from the last one
      let goal = tgt, w = L.w;
      if (from && tgt) { goal = from.clone().lerp(tgt, L.w); w = 1; } else if (from) { goal = from; w = 1 - L.w; }
      if (!goal || w <= 0) continue;
      turnTo(h.neck, goal, .35 * w, deg(60), deg(35)); turnTo(h.head, goal, .65 * w, deg(60), deg(35));
      // the eyes take what the head could not; drawn eyes move their pupils across the white
      h.skull.updateMatrixWorld(true);
      if (h.skull.userData.drawnEyes) {
        const local = h.skull.worldToLocal(goal.clone());
        for (const e of h.skull.userData.drawnEyes) {
          const dx = local.x - e.at[0], dy = local.y - e.at[1], dz = local.z - PILL.r;
          const nx = Math.atan2(dx, dz) / deg(35), ny = Math.atan2(dy, Math.hypot(dx, dz)) / deg(28);
          e.place(mix(e.n0[0], nx, w), mix(e.n0[1], ny, w));
        }
        continue;
      }
      for (const name of ['LeftEye', 'RightEye']) { const e = h.skull.getObjectByName(name); if (!e) continue; e.quaternion.identity(); turnTo(e, goal, w, deg(35), deg(28)); }
    }
  });

  // ----- scenery to go with the characters: round, soft, simple shapes in the same materials -----
  // kind: tree, bush, rock, bench, fence (size[0] long), lamp, flowers. color is the main colour (leaves, stone, wood,
  // petals), color2 the second (trunk, iron, stalks). seed changes the shape.
  const rngOf = seed => { let v = (Math.abs(seed | 0) || 1) * 9301 % 233280; return () => (v = (v * 9301 + 49297) % 233280) / 233280; };
  const rbox = (w, h, d, r) => once(`rbox|${q3(w)}|${q3(h)}|${q3(d)}|${q3(r)}`, () => new T.RoundedBoxGeometry(w, h, d, 4, Math.min(r, w / 2, h / 2, d / 2)));
  const rockGeo = seed => once('rock|' + seed, () => {
    let g = new T.IcosahedronGeometry(1, 3); g.deleteAttribute('normal'); g.deleteAttribute('uv');
    // one point where faces meet, so the rock shades smooth, not cut into facets
    g = T.BufferGeometryUtils?.mergeVertices ? T.BufferGeometryUtils.mergeVertices(g) : g;
    const p = g.attributes.position, r = rngOf(seed), w = [r(), r(), r()].map(v => v * 6);
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const f = 1 + .12 * Math.sin(x * 2.1 + w[0]) * Math.cos(y * 1.7 + w[1]) + .08 * Math.sin(z * 2.6 + w[2]); p.setXYZ(i, x * f, Math.max(y * f, -.35), z * f); }
    g.computeVertexNormals(); return g;
  });
  const SCENERY = {
    tree(P, g, r) {
      const h = 1.7, leaf = P.color || '#5fa843', wood = P.color2 || '#7a5236';
      g.add(mesh(limb(h, .09, .15, .05), mat('plain', wood), [0, h, 0]));
      // a crown of round clumps, the biggest on top
      const clumps = [[0, h + .75, 0, 1]];
      for (let i = 0; i < 5; i++) { const a = i / 5 * TAU + r() * .8, d = .55 + r() * .25; clumps.push([Math.cos(a) * d, h + .35 + r() * .55, Math.sin(a) * d, .55 + r() * .25]); }
      clumps.forEach(([x, y, z, s], i) => g.add(mesh(sphere(28), mat('plain', shade(leaf, .88 + .2 * ((i * .37 + r()) % 1))), [x, y, z], [s, s * .88, s])));
    },
    bush(P, g, r) {
      const leaf = P.color || '#4f9a3c';
      for (let i = 0; i < 4; i++) { const a = i / 4 * TAU + r(), d = i ? .3 + r() * .1 : 0, s = i ? .3 + r() * .1 : .42;
        g.add(mesh(sphere(24), mat('plain', shade(leaf, .9 + .15 * r())), [Math.cos(a) * d, s * .8, Math.sin(a) * d], [s, s * .85, s])); }
    },
    rock(P, g) { g.add(mesh(rockGeo(P.seed || 1), mat('plain', P.color || '#7b7f88'), [0, .25, 0], [.6, .4, .5])); },
    bench(P, g) {
      const wood = mat('plain', P.color || '#b5743c'), iron = mat('gloss', P.color2 || '#33363d'), L = 1.6;
      for (let i = 0; i < 3; i++) g.add(mesh(rbox(L, .04, .12, .02), wood, [0, .45, -.14 + i * .14]));
      for (let i = 0; i < 2; i++) { const b = mesh(rbox(L, .11, .035, .015), wood, [0, .62 + i * .15, -.26]); b.rotation.x = deg(-12); g.add(b); }
      for (const x of [-.65, .65]) { g.add(mesh(rbox(.06, .45, .06, .02), iron, [x, .225, .1])); g.add(mesh(rbox(.06, .85, .06, .02), iron, [x, .43, -.25]));
        g.add(mesh(rbox(.06, .05, .42, .02), iron, [x, .43, -.06])); }
    },
    fence(P, g) {
      const len = Math.max(.5, +P.size?.[0] || 4), paint = mat('plain', P.color || '#f2ece0'), n = Math.max(2, Math.round(len / .22));
      for (let i = 0; i < n; i++) { const x = -len / 2 + (i + .5) * len / n; g.add(mesh(rbox(.1, .8, .04, .02), paint, [x, .4, 0]));
        const tip = mesh(new T.ConeGeometry(.071, .08, 4), paint, [x, .84, 0]); tip.rotation.y = Math.PI / 4; tip.scale.z = .4; g.add(tip); }
      for (const y of [.25, .6]) g.add(mesh(rbox(len, .07, .03, .012), paint, [0, y, -.035]));
    },
    lamp(P, g) {
      const iron = mat('gloss', P.color2 || '#2b2f36');
      g.add(mesh(rbox(.24, .1, .24, .03), iron, [0, .05, 0])); g.add(mesh(new T.CylinderGeometry(.04, .055, 2.6, 16), iron, [0, 1.35, 0]));
      g.add(mesh(sphere(28), mat('glow', P.color || '#ffe3a6'), [0, 2.85, 0], .2)); g.add(mesh(new T.ConeGeometry(.16, .12, 16), iron, [0, 3.08, 0]));
    },
    // a lawn: size[0] across, flat in the middle and rising into soft hills at its edge, in two greens
    lawn(P, g) {
      const R = Math.max(8, +P.size?.[0] || 80) / 2, n = 120, sd = (+P.seed || 1) * 1.7, geo = new T.PlaneGeometry(R * 2, R * 2, n, n); geo.rotateX(-Math.PI / 2);
      const p = geo.attributes.position, col = new Float32Array(p.count * 3), a = World.lin(P.color || '#4f9440'), b = World.lin(P.color2 || '#7fbf56'), c = new T.Color();
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), z = p.getZ(i), d = Math.hypot(x, z) / R;
        const hill = smooth((d - .4) / .6) * R * .16 * (.55 + .45 * Math.sin(x * .11 + sd) * Math.cos(z * .09 - sd));
        p.setY(i, hill + .04 * Math.sin(x * .7 + sd) * Math.sin(z * .6));
        const f = clamp(.5 + .3 * Math.sin(x * .23 + Math.sin(z * .17 + sd) * 2) * Math.cos(z * .19 - x * .05) + .2 * smooth((d - .5) / .5), 0, 1);
        c.copy(a).lerp(b, f); col.set([c.r, c.g, c.b], i * 3);
      }
      geo.setAttribute('color', new T.BufferAttribute(col, 3)); geo.computeVertexNormals();
      const m = once('lawnMat', () => { const x = new T.MeshPhysicalMaterial({ vertexColors: true, roughness: .95 }); x.userData.toon = 'plain'; return x; });
      const lawn = mesh(geo, m); lawn.userData.noInk = false; g.add(lawn);
    },
    flowers(P, g, r) {
      const stalk = mat('plain', P.color2 || '#4c8a34'), cols = P.color ? [P.color] : ['#f2c94c', '#ef6f6c', '#f7f3ea', '#b07cd8'];
      for (let i = 0; i < 14; i++) { const a = r() * TAU, d = Math.sqrt(r()) * .45, h = .18 + r() * .14, x = Math.cos(a) * d, z = Math.sin(a) * d;
        g.add(mesh(new T.CylinderGeometry(.008, .01, h, 5), stalk, [x, h / 2, z])); g.add(mesh(sphere(12), mat('plain', cols[i % cols.length]), [x, h + .02, z], [.045, .03, .045])); }
    },
  };
  // ----- a bare set for a sketch: cast concrete, pipes, a fan in the wall, a bulb on a cord -----
  Object.assign(SCENERY, {
    // a concrete room open to the camera: a floor size[0] wide and size[2] deep, a back wall and a left wall size[1]
    // high, cast in panels, the seams and the tie holes showing; size[1] of 0 leaves the walls out
    concrete(P, g) {
      const w = Math.max(2, +P.size?.[0] || 8), h = Math.max(0, P.size?.[1] ?? 3.2), d = Math.max(2, +P.size?.[2] || 6);
      const c = P.color || '#8f8e8a', wall = mat('plain', c), floor = mat('plain', shade(c, .8)), seam = mat('plain', shade(c, .66)), hole = mat('plain', shade(c, .38));
      g.add(mesh(rbox(w, .1, d, .01), floor, [0, -.05, 0]));
      for (let x = -w / 2 + 2; x < w / 2 - .1; x += 2) g.add(mesh(rbox(.02, .012, d, .004), seam, [x, .001, 0]));
      if (!h) return;
      const tie = once('tiehole', () => new T.CylinderGeometry(.022, .022, .02, 10).rotateX(Math.PI / 2));
      // the back wall, and the left one turned to face into the room
      for (const side of ['back', 'left']) {
        const len = side === 'back' ? w : d, part = new T.Group();
        part.add(mesh(rbox(len, h, .2, .01), wall, [0, h / 2, -.1]));
        for (let x = -len / 2 + 1.2; x < len / 2 - .1; x += 1.2) part.add(mesh(rbox(.016, h, .012, .003), seam, [x, h / 2, .004]));
        for (let y = .9; y < h - .1; y += .9) part.add(mesh(rbox(len, .016, .012, .003), seam, [0, y, .004]));
        for (let x = -len / 2 + .3; x < len / 2; x += .6) for (let y = .45; y < h; y += .9) part.add(mesh(tie, hole, [x, y, .004]));
        if (side === 'back') part.position.set(0, 0, -d / 2); else { part.position.set(-w / 2, 0, 0); part.rotation.y = Math.PI / 2; }
        g.add(part);
      }
    },
    // pipes along a wall, size[0] long: three runs at different heights on brackets, flanged every so often, the
    // lowest one turning down to the floor at the right end; color2 is the odd one out
    pipes(P, g) {
      const len = Math.max(1, +P.size?.[0] || 6), metal = mat('gloss', P.color || '#5f646b'), odd = mat('gloss', P.color2 || '#7a3b2a'), dark = mat('plain', '#2c2f34');
      const runs = [[2.55, .1, metal], [2.3, .065, odd], [2.1, .05, metal]];
      const tube = (r, l) => once(`pipe|${q3(r)}|${q3(l)}`, () => new T.CylinderGeometry(r, r, l, 14).rotateZ(Math.PI / 2));
      runs.forEach(([y, r, m], i) => {
        const l = i === 2 ? len - .18 : len; g.add(mesh(tube(r, l), m, [(l - len) / 2, y, r + .06]));
        for (let x = -len / 2 + .5; x < len / 2; x += 1.4) { g.add(mesh(tube(r * 1.45, .05), m, [x, y, r + .06])); g.add(mesh(rbox(.05, .05, r + .06, .01), dark, [x + .2, y, (r + .06) / 2])); }
      });
      const [y, r, m] = runs[2], bend = once(`bend|${q3(r)}`, () => new T.TorusGeometry(.18, r, 10, 12, Math.PI / 2));
      g.add(mesh(bend, m, [len / 2 - .18, y - .18, r + .06]));
      g.add(mesh(once(`drop|${q3(r)}|${q3(y)}`, () => new T.CylinderGeometry(r, r, y - .18, 14)), m, [len / 2, (y - .18) / 2, r + .06]));
    },
    // a big fan set in the wall: a square frame, a round shroud, a guard and five blades turning (speed: turns a
    // minute, 0 to stop it)
    fan(P, g, r, t = 0) {
      const steel = mat('gloss', P.color || '#4a4e55'), blade = mat('plain', P.color2 || '#a8abb0'), dark = mat('plain', '#1b1d21'), R = .5;
      for (const [x, y, w, h] of [[0, R + .08, 1.16, .16], [0, -R - .08, 1.16, .16], [R + .08, 0, .16, 1.16], [-R - .08, 0, .16, 1.16]]) g.add(mesh(rbox(w, h, .3, .02), steel, [x, y, 0]));
      g.add(mesh(once('fanback', () => new T.CircleGeometry(R + .02, 32)), dark, [0, 0, -.12]));
      g.add(mesh(once('shroud', () => new T.TorusGeometry(R, .045, 10, 40)), steel, [0, 0, .1]));
      for (const k of [.18, .32]) g.add(mesh(once('guard' + k, () => new T.TorusGeometry(k, .008, 6, 32)), steel, [0, 0, .14]));
      const rot = new T.Group(); rot.position.z = .02; rot.rotation.z = -t * (+(P.speed ?? 90) || 0) / 60 * TAU;
      rot.add(mesh(once('hub', () => new T.CylinderGeometry(.08, .1, .12, 16).rotateX(Math.PI / 2)), steel));
      for (let i = 0; i < 5; i++) { const b = mesh(rbox(.17, .4, .015, .007), blade); const arm = new T.Group(); arm.rotation.z = i / 5 * TAU;
        b.position.set(0, .26, 0); b.rotation.y = deg(28); arm.add(b); rot.add(arm); }
      g.add(rot);
    },
    // a bare bulb on a cord, size[1] long, hanging from the ceiling at the height it is placed (light it with a light)
    bulb(P, g) {
      const len = Math.max(.1, +P.size?.[1] || 1), cord = mat('plain', '#1b1b1d');
      g.add(mesh(once(`cord|${q3(len)}`, () => new T.CylinderGeometry(.006, .006, len, 6)), cord, [0, -len / 2, 0]));
      g.add(mesh(once('socket', () => new T.CylinderGeometry(.025, .03, .07, 12)), cord, [0, -len - .03, 0]));
      g.add(mesh(sphere(20), mat('glow', P.color || '#ffd9a0'), [0, -len - .11, 0], [.055, .07, .055]));
    },
  });
  const SCENERY_LIST = Object.keys(SCENERY);
  World.custom.scenery = (P, t = 0) => {
    const g = new T.Group(), make = SCENERY[P.kind] || SCENERY.tree; make(P, g, rngOf(P.seed || 1), t);
    g.traverse(n => { if (n.isMesh) { n.castShadow = P.kind !== 'lawn' && P.kind !== 'concrete'; n.receiveShadow = true; } });
    const out = new T.Group(); out.add(g); out.scale.setScalar(M); return out;
  };

  // ----- a short to start from: a family in a park, a big jump, six shots in ten seconds -----
  // A boy runs in and waves; his dad says "Watch this!" and leaps out of the frame; the boy's jaw drops; the dad lands
  // hard and strikes a pose; the mom calls him a show-off while the boy cheers. Every time in it is in seconds, so
  // set the project to 10 s.
  World.PRESETS.cartoon = { label: 'Cartoon short', hint: 'A ten second cartoon in a park: a family, a big jump, six shots, in the animated feature look',
    p: { sky: 'day', sunEl: 36, sunAz: 145, sunPower: 105, clouds: 25, wind: 1, ground: 'none', fog: 3, dust: 0, eye: 1.6, heading: 0, pitch: 0, travel: 0,
      lens: 35, focus: 0, dof: 18, exposure: .3, bloom: 16, grain: 4, fringe: 3, ao: 45, streaks: 0, flare: 0, godrays: 0, letterbox: 'none', render: 'preview',
      style: 'feature', ink: 100, rim: 70 },
    objects: () => [
      { type: 'scenery', kind: 'lawn', name: 'Lawn', at: [0, 0, 0], size: [90, 1, 90] },
      { type: 'scenery', kind: 'tree', name: 'Tree', at: [-4.2, 0, -4.5], seed: 2 }, { type: 'scenery', kind: 'tree', name: 'Big tree', at: [4.6, 0, -6.5], seed: 5, scale: 1.3 },
      { type: 'scenery', kind: 'tree', name: 'Far tree', at: [-9, 0, -12], seed: 8, scale: 1.5 }, { type: 'scenery', kind: 'tree', name: 'Far tree', at: [10, 0, -14], seed: 3, scale: 1.6 },
      { type: 'scenery', kind: 'bush', name: 'Bush', at: [-2.6, 0, -2.4], seed: 3 }, { type: 'scenery', kind: 'bush', name: 'Bush', at: [3.4, 0, -2.2], seed: 6 },
      { type: 'scenery', kind: 'rock', name: 'Rock', at: [3.3, 0, .6], seed: 4 },
      { type: 'scenery', kind: 'bench', name: 'Bench', at: [.6, 0, -3.1] }, { type: 'scenery', kind: 'fence', name: 'Fence', at: [0, 0, -8], size: [16, 1, 1] },
      { type: 'scenery', kind: 'lamp', name: 'Lamp', at: [-1.9, 0, -3.4] }, { type: 'scenery', kind: 'flowers', name: 'Flowers', at: [2.2, 0, -2.6], seed: 7 },
      { type: 'scenery', kind: 'flowers', name: 'Flowers', at: [-3.4, 0, -.8], seed: 9 },
      // the boy runs in from the left and stops by his dad. They are placed so that the camera sees their faces when
      // they look at each other: the boy further back, his dad nearer the camera
      { id: 'boy', type: 'toon', name: 'Boy', build: 'kid', hairStyle: 'spiky', top: '#e8553f', bottom: '#2f4a6d', at: [-1.3, 0, -.9],
        keys: { at: [{ t: 0, v: [-7, 0, -.9], ease: 'linear' }, { t: 1.4, v: [-2.7, 0, -.9], ease: 'sineOut' }, { t: 1.95, v: [-1.3, 0, -.9] }], turn: [{ t: 0, v: [0, 90, 0] }, { t: 2, v: [0, 90, 0] }, { t: 2.4, v: [0, 45, 0] }] },
        acts: [{ t: 0, do: 'run' }, { t: 1.95, do: 'wave', mood: 'joy' }, { t: 3.4, do: 'idle', mood: 'happy' }, { t: 4.4, do: 'take' }, { t: 5.6, do: 'cheer', mood: 'joy' }, { t: 7.7, do: 'dance', mood: 'laugh' }],
        looks: [{ t: 1.7, at: 'dad' }] },
      // the dad: a boast to the camera, a jump twice his height, a landing that squashes him, a pose
      { id: 'dad', type: 'toon', name: 'Dad', build: 'strong', hairStyle: 'swoop', hair: '#3b2417', top: '#e8b84a', bottom: '#3d4450', at: [1, 0, .6], turn: [0, -30, 0],
        acts: [{ t: 0, do: 'proud' }, { t: 2.75, do: 'talk', mood: 'determined' }, { t: 3.6, do: 'jump', height: 1.6 }, { t: 6.1, do: 'proud', mood: 'smug' }, { t: 8.3, do: 'cheer', mood: 'laugh' }],
        say: [{ t: 2.8, text: 'Watch this!' }], looks: [{ t: 0, at: 'boy' }, { t: 2.7, at: 'camera' }, { t: 3.5, at: null }, { t: 6.2, at: 'camera' }] },
      // the mom, by the bench: she watches, then says what she thinks of it
      { id: 'mom', type: 'toon', name: 'Mom', build: 'tall', hair: '#6b2e1a', hairStyle: 'bun', top: '#3a8f9a', bottom: '#4a3b6b', at: [-.2, 0, -2.6], turn: [0, 15, 0],
        acts: [{ t: 0, do: 'idle', mood: 'happy' }, { t: 3.5, do: 'idle', mood: 'worried' }, { t: 6.7, do: 'shrug', mood: 'smug' }, { t: 8.4, do: 'idle', mood: 'happy' }],
        say: [{ t: 6.8, text: 'Show-off.' }], looks: [{ t: 0, at: 'boy' }, { t: 3.4, at: 'dad' }, { t: 6.6, at: 'camera' }, { t: 8.2, at: 'boy' }] },
      // the cameras, in the order they are cut to
      { id: 'track', type: 'camera', name: 'Tracking', at: [-4, 1.1, 2.6], follow: 'boy', offset: [.8, .9, 3.4], lag: .25, lens: 32 },
      { id: 'wide', type: 'camera', name: 'Wide', at: [-.4, 1.4, 4.8], lookAt: 'mom', aim: 'body', lens: 30 },
      { id: 'dadmid', type: 'camera', name: 'Dad medium', at: [1.6, 1.35, 3.9], lookAt: 'dad', aim: 'body', lens: 36 },
      { id: 'boycu', type: 'camera', name: 'Boy close', at: [-.25, .7, .55], lookAt: 'boy', lens: 42 },
      { id: 'landing', type: 'camera', name: 'Landing', at: [2, .45, 2.9], lookAt: 'dad', aim: 'body', lens: 26 },
      { id: 'family', type: 'camera', name: 'Family', at: [.1, 1.4, 5], lookAt: 'mom', aim: 'body', lens: 30,
        keys: { at: [{ t: 6.6, v: [.1, 1.4, 5], ease: 'sineInOut' }, { t: 10, v: [.1, 1.3, 4.2] }] } },
    ],
    shots: [{ t: 0, cam: 'track' }, { t: 1.6, cam: 'wide' }, { t: 2.7, cam: 'dadmid' }, { t: 4.35, cam: 'boycu' }, { t: 5.2, cam: 'landing' }, { t: 6.6, cam: 'family' }] };

  // ----- a deadpan sketch: two low-poly characters in a concrete room, eleven seconds -----
  // The boss in a suit and red tie asks about the fan; the worker in a tee says he fixed it; the boss asks why it is
  // so hot; the fan, it turns out, now blows the cold air outside; the boss stares at the camera. Lit by a bulb on a
  // cord, outlined, grainy, everything grey but the tie. Made for a tall 9:16 frame; set the project to 11 s.
  World.PRESETS.sketch = { label: 'Comedy sketch', hint: 'An eleven second deadpan sketch: two low-poly characters in a concrete room, a fan in the wall, cut between a two shot and close-ups, everything grey but the red tie',
    p: { sky: 'overcast', sunEl: 50, sunAz: 160, sunPower: 55, clouds: 80, wind: 0, ground: 'none', fog: 0, dust: 0, eye: 1.6, heading: 0, pitch: 0, travel: 0,
      lens: 35, focus: 0, dof: 26, exposure: .2, bloom: 8, grain: 30, fringe: 2, ao: 60, streaks: 0, flare: 0, godrays: 0, letterbox: 'none', render: 'preview',
      style: 'outline', ink: 90, rim: 0, keep: 85, keepHue: 356, keepRange: 22, keepSoft: 14, contrast: 108 },
    objects: () => [
      { type: 'scenery', kind: 'concrete', name: 'Concrete room', at: [0, 0, -1], size: [8, 4, 6] },
      { type: 'scenery', kind: 'pipes', name: 'Pipes', at: [0, 0, -4], size: [7.6, 1, 1], color2: '#5d6a62' },
      { type: 'scenery', kind: 'fan', name: 'Wall fan', at: [1.55, 1.75, -3.85], speed: 110 },
      { type: 'scenery', kind: 'bulb', name: 'Bulb', at: [-.2, 4, -1.3], size: [1, 1.7, 1] },
      { type: 'light', name: 'Bulb light', light: 'point', at: [-.2, 2.15, -1.3], color: '#ffe2bd', power: 70 },
      { id: 'boss', type: 'toon', name: 'Boss', style: 'mannequin', build: 'adult', outfit: 'office', top: '#2f333b', shirt: '#efede6', tie: '#b3202a', tie2: '#6e0f16',
        skin: '#cdb6a2', at: [-.55, 0, -1.4], turn: [0, 28, 0],
        acts: [{ t: 0, do: 'idle' }, { t: .4, do: 'talk', mood: 'determined' }, { t: 2.2, do: 'idle', mood: 'unsure' }, { t: 4.1, do: 'point', mood: 'angry' },
          { t: 6.6, do: 'idle', mood: 'unsure' }, { t: 9.4, do: 'idle', mood: 'neutral' }],
        say: [{ t: .5, text: 'Did you fix the fan?' }, { t: 4.2, text: 'Then why is it so hot in here?' }], looks: [{ t: 0, at: 'worker' }, { t: 9.5, at: 'camera' }] },
      { id: 'worker', type: 'toon', name: 'Worker', style: 'mannequin', build: 'tall', outfit: 'tee', skin: '#cdb6a2', at: [.65, 0, -1.6], turn: [0, -28, 0],
        acts: [{ t: 0, do: 'idle' }, { t: 2.3, do: 'proud', mood: 'smug' }, { t: 4.1, do: 'idle', mood: 'worried' }, { t: 6.8, do: 'shrug', mood: 'happy' }, { t: 9.2, do: 'idle', mood: 'happy' }],
        say: [{ t: 2.4, text: 'Fixed it, boss.' }, { t: 6.9, text: 'It blows the cold air outside now.' }], looks: [{ t: 0, at: 'boss' }] },
      // the cameras, in the order they are cut to: a two shot, the worker close, the boss close
      { id: 'two', type: 'camera', name: 'Two shot', at: [.05, 1.4, 3.1], turn: [-4, 0, 0], lens: 32, focusOn: 'boss', dof: 18 },
      { id: 'workercu', type: 'camera', name: 'Worker close', at: [.15, 1.55, .5], lookAt: 'worker', aim: 'face', lens: 50, dof: 45 },
      { id: 'bosscu', type: 'camera', name: 'Boss close', at: [.05, 1.5, .55], lookAt: 'boss', aim: 'face', lens: 50, dof: 45 },
    ],
    shots: [{ t: 0, cam: 'two' }, { t: 2.3, cam: 'workercu' }, { t: 4, cam: 'bosscu' }, { t: 6.7, cam: 'two' }, { t: 9.6, cam: 'bosscu' }] };

  // ----- in the scene editor -----
  SceneEd.add('toon', { type: 'toon', build: 'kid', face: 'travel', acts: [{ t: 0, do: 'idle' }] }, 'Character');
  for (const k of SCENERY_LIST) SceneEd.add('scenery', { type: 'scenery', kind: k, seed: 1, ...(k === 'fence' ? { size: [4, 1, 1] } : {}) }, `Scenery: ${k}`);
  const opt = (k, v, list) => `<select data-k="${k}">${list.map(([a, b]) => `<option value="${a}"${String(v ?? '') === a ? ' selected' : ''}>${b}</option>`).join('')}</select>`;
  const col = (k, v, label) => `<label class="f"><span>${label}</span><input type="color" data-k="${k}" value="${v}"></label>`;
  // scenery: which piece, its shape and its second colour (its main colour is the usual Colour)
  SceneEd.extras.push({
    inspector(P) {
      if (P.type !== 'scenery') return '';
      const names = { tree: 'Tree', bush: 'Bush', rock: 'Rock', bench: 'Bench', fence: 'Fence (Size: its length)', lamp: 'Park lamp', flowers: 'Flowers', lawn: 'Lawn (Size: across)',
        concrete: 'Concrete room (Size: width, wall height, depth)', pipes: 'Pipes on a wall (Size: length)', fan: 'Wall fan (Speed: turns a minute)', bulb: 'Bulb on a cord (Size: cord length as height)' };
      return `<div class="hd">Scenery</div>
        <label class="f wide"><span>Kind</span><select data-k="kind">${SCENERY_LIST.map(k => `<option value="${k}"${(P.kind || 'tree') === k ? ' selected' : ''}>${names[k] || k}</option>`).join('')}</select></label>
        <label class="f"><span>Shape</span><input type="number" step="1" data-k="seed" value="${+P.seed || 1}"></label>
        <label class="f"><span>Colour 2</span><input type="color" data-k="color2" value="${P.color2 || '#7a5236'}"></label>`;
    },
  });
  SceneEd.extras.push({
    inspector(P) {
      if (P.type !== 'toon') return '';
      const B = BUILDS[P.build] || BUILDS.kid, acts = actsOf(P);
      return `<div class="hd">Character</div>
        <label class="f wide"><span>Style</span>${opt('style', P.style || 'round', STYLE_LIST)}</label>
        <label class="f"><span>Build</span>${opt('build', P.build || 'kid', BUILD_LIST)}</label>
        <label class="f"><span>Height m</span><input type="number" step=".05" data-k="height" value="${+P.height || B.h}"></label>
        <label class="f"><span>Hair</span>${opt('hairStyle', P.hairStyle || (P.style === 'mannequin' ? 'bald' : B.hairStyle), HAIR_LIST)}</label>
        <label class="f"><span>Mouth</span>${opt('mouth', P.mouth || '', MOUTH_LIST)}</label>
        <label class="f"><span>Outfit</span>${opt('outfit', P.outfit || 'casual', OUTFIT_LIST)}</label>
        <label class="f"><span>Sleeves</span>${opt('sleeves', P.sleeves || B.sleeves, [['long', 'Long'], ['short', 'Short'], ['none', 'None']])}</label>
        <label class="f"><span>Legs</span>${opt('legs', P.legs || B.legs, [['trousers', 'Trousers'], ['shorts', 'Shorts'], ['skirt', 'Skirt']])}</label>
        <label class="f"><span>Mood</span>${opt('mood', P.mood || 'neutral', MOOD_LIST)}</label>
        <label class="f"><span>Squash %</span><input type="number" step="10" data-k="squash" value="${P.squash ?? 100}"></label>
        ${col('skin', P.skin || '#e0a98a', 'Skin')}${col('hair', P.hair || '#3b2417', 'Hair colour')}${col('eyes', P.eyes || '#5b3a22', 'Eyes')}
        ${col('top', P.top || (P.outfit === 'office' ? '#3a3e47' : P.outfit === 'tee' ? '#d6c3a1' : '#3f8fc9'), P.outfit === 'office' ? 'Suit' : 'Top')}${col('bottom', P.bottom || (P.outfit === 'office' ? P.top || '#3a3e47' : P.outfit === 'tee' ? '#4b505b' : '#33415c'), 'Bottom')}${col('shoes', P.shoes || (P.outfit === 'office' || P.outfit === 'tee' ? '#1d1d20' : '#f3efe6'), 'Shoes')}
        ${P.outfit === 'suit' ? col('accent', P.accent || '#f2b134', 'Gloves and boots') : ''}
        ${P.outfit === 'office' ? col('shirt', P.shirt || '#f1efe9', 'Shirt') + col('tie', P.tie || '#b3261e', 'Tie') + col('tie2', P.tie2 || '#5c0f0b', 'Tie stripes') : ''}
        <label class="f wide"><span>Says</span><input type="text" data-k="say" value="${typeof P.say === 'string' ? P.say.replace(/"/g, '&quot;') : ''}"></label>
        <label class="f"><span>From s</span><input type="number" step=".1" data-k="sayAt" value="${+P.sayAt || 0}"></label>
        <label class="f wide"><span>Looks at</span><input type="text" data-k="look" placeholder="a prop's id, or camera" value="${P.look || ''}"></label>
        <div class="hd">Acts</div>
        ${acts.map((a, i) => `<label class="f"><span>${a.t.toFixed(1)} s</span><select data-toon-act="${i}">${ACT_LIST.map(([v, l]) => `<option value="${v}"${a.do === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label>`).join('')}
        <label class="f wide"><span>At the playhead</span><select data-toon-add><option value="">Add an act…</option>${ACT_LIST.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select></label>
        ${P.style === 'mannequin' ? '<p class="note">A mannequin is all flat facets with its eyes and brows drawn on. With no mouth it talks with its head and brows; set Mouth to a drawn line to show one.</p>' : ''}
        <p class="note">Acts ease into each other. A jump, a shrug or a take is done in a second or so and goes back to standing. Pose any joint below on top of the acting.</p>`;
    },
    input(el, P) {
      if (P?.type !== 'toon') return false;
      if (el.dataset.toonAct != null) { const acts = actsOf(P), i = +el.dataset.toonAct; if (acts[i]) { acts[i].do = el.value; P.acts = acts; } return true; }
      if (el.dataset.toonAdd != null && el.value) {
        const t = typeof S !== 'undefined' ? +(S.t || 0) : 0, acts = actsOf(P).filter(a => Math.abs(a.t - t) > .01); acts.push({ t: Math.round(t * 10) / 10, do: el.value });
        P.acts = acts.sort((a, b) => a.t - b.t); return true;
      }
      return false;
    },
  });

  return { BUILDS, MOODS, ACTIONS, figure, animeCacheUsage:()=>({bytes:animePatchBytes,limit:ANIME_PATCH_BUDGET,entries:animePatches.size}), moods: MOOD_LIST, acts: ACT_LIST, builds: BUILD_LIST, hairStyles: HAIR_LIST, scenery: SCENERY_LIST, styles: STYLE_LIST, outfits: OUTFIT_LIST, mouths: MOUTH_LIST };
})();
