// ---------- the product studio ----------
// Product shots in a 3D world, made the way a studio makes them: a seamless backdrop that curves from the floor up
// into the wall (a cyc), soft lights whose panels show in a glossy or glass product (softboxes, strips and an
// octabox), plinths and a turntable to stand a product on, and the products themselves: a perfume bottle, a wine
// bottle, a dropper, a jar, a can, a tube, a pump bottle and a printed box, each with its own label, and glass ones
// with a liquid inside, filled as far as you say. A lighting setup puts the lights for a look in one go (soft, beauty,
// strips for glass, overhead, dramatic, window), aimed at the product. Four scenes start from a finished shot.
// Everything is in metres at the product's real size (a perfume bottle is 14 cm tall), so cameras stand close with
// a long lens, as in a real studio.
const Product = (() => {
  const T = window.RiptideThree;
  if (!T || typeof World === 'undefined') return null;
  const M = World.M, deg = World.deg, lin = World.lin;
  const V = (x, y, z) => new T.Vector3(x, y, z);
  const num = (v, d) => (v === undefined || v === null || v === '' || !isFinite(+v)) ? d : +v;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const cache = new Map(), once = (key, make) => { if (!cache.has(key)) cache.set(key, make()); return cache.get(key); };
  const out = g => { const o = new T.Group(); o.add(g); o.scale.setScalar(M); return o; };
  const mesh = (geo, mat, shadow = true) => { const m = new T.Mesh(geo, mat); if (!shadow) m.userData.noShadow = true; return m; };

  // ----- the backdrop: a floor that curves up into a wall, with no corner for the eye to find -----
  function cycGeometry(w, h, d, r) {
    r = clamp(r, .01, Math.min(h, d) * .9);
    // its profile, [y, z]: from the front of the floor, back, round the cove and up the wall
    const pts = [[0, d / 2], [0, -d / 2 + r]];
    for (let i = 1; i <= 20; i++) { const a = i / 20 * Math.PI / 2; pts.push([r - r * Math.cos(a), -d / 2 + r - r * Math.sin(a)]); }
    pts.push([h, -d / 2]);
    const len = [0]; for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const pos = [], uv = [], idx = [];
    pts.forEach(([y, z], i) => { pos.push(-w / 2, y, z, w / 2, y, z); uv.push(0, len[i] / w, 1, len[i] / w); });
    for (let i = 0; i < pts.length - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals(); return g;
  }
  const CYC = [6, 3, 5];
  World.PARTS.push('cyc', 'softbox', 'podium', 'product');
  World.custom.cyc = P => {
    const s = P.size || CYC, w = num(s[0], CYC[0]), h = num(s[1], CYC[1]), d = num(s[2], CYC[2]), r = num(P.curve, Math.min(1.2, h * .45));
    const g = new T.Group(), m = mesh(once(`cyc|${w}|${h}|${d}|${r}`, () => cycGeometry(w, h, d, r)), World.finish(P.finish || 'paper', P.color || '#efede8', P.glow, P));
    m.castShadow = false; g.add(m); return out(g);
  };

  // ----- soft lights -----
  // A softbox is a panel of light, aimed at a point ("aim", in metres, where the product stands). It lights as a big
  // soft source, its panel shows where a glossy product reflects it, and its body is a shallow black box behind.
  // shape "rect" (a softbox), "strip" (tall and thin: the long highlights down the sides of a bottle), "octa" (an
  // octabox) or "round" (a disc). It is metered for the point it aims at: the same power lights the product the same
  // at any distance, as a photographer sets it, and falls away past it.
  const SHAPES = [['rect', 'Softbox'], ['strip', 'Strip'], ['octa', 'Octabox'], ['round', 'Round']];
  const BOX = { rect: [1, 1.2], strip: [.35, 1.6], octa: [1.2, 1.2], round: [1, 1] };
  const sizeOf = P => { const d = BOX[P.shape] || BOX.rect, s = P.size || d; return [num(s[0], d[0]), num(s[1], d[1])]; };
  const AIM = [0, .12, 0];
  const panelGeo = shape => once('panel|' + shape, () => shape === 'octa' ? new T.CircleGeometry(.5, 8).rotateZ(Math.PI / 8) : shape === 'round' ? new T.CircleGeometry(.5, 48) : new T.PlaneGeometry(1, 1));
  const bodyGeo = shape => once('body|' + shape, () => shape === 'octa' || shape === 'round' ? new T.CylinderGeometry(.52, .3, 1, shape === 'octa' ? 8 : 48, 1).rotateX(Math.PI / 2).rotateZ(shape === 'octa' ? Math.PI / 8 : 0) : new T.BoxGeometry(1.04, 1.04, 1));
  const glowMats = new Map();
  function glowMat(color, power) {
    const key = color + '|' + Math.round(power);
    if (!glowMats.has(key)) { const c = lin(color); glowMats.set(key, new T.MeshStandardMaterial({ color: 0x000000, roughness: 1, emissive: c, emissiveIntensity: 1 + 3 * power / 100 })); }
    return glowMats.get(key);
  }
  World.custom.softbox = (P, t) => {
    const g = new T.Group(), shape = P.shape || 'rect', [w, h] = sizeOf(P), at = World.placeOf(P, t), aim = P.aim || AIM, power = Math.max(0, num(P.power, 100));
    const to = V(num(aim[0], 0) - num(at[0], 0), num(aim[1], 0) - num(at[1], 0), num(aim[2], 0) - num(at[2], 0)), dist = Math.max(.05, to.length());
    const face = new T.Group(); face.quaternion.setFromUnitVectors(V(0, 0, 1), to.normalize()); g.add(face);
    // A photographic fill can be placed behind a real window or just
    // outside the frame without a luminous card blocking the world.
    // Its area emitter and the reflection environment are still active.
    if (P.panelVisible !== false && P.panelVisible !== 'false') {
      const panel = mesh(panelGeo(shape), glowMat(P.color || '#ffffff', power), false); panel.scale.set(w, h, 1); face.add(panel);
    }
    if (P.body !== false && P.body !== 'false') { const depth = .22 * Math.max(w, h), b = mesh(bodyGeo(shape), World.finish('rubber', '#141414'), false);
      b.scale.set(w, h, depth); b.position.z = -depth / 2 - .004; face.add(b); }
    // the light itself, from just in front of the panel, metered at what it aims at (scene units are centimetres)
    const spread = clamp(num(P.spread, 50), 10, 85), c = lin(P.color || '#ffffff');
    const l = new T.SpotLight(c, power / 100 * 1.8 * (dist * M) ** 2, 0, deg(spread), 1, 2);
    l.userData.panel = { size: [w, h], shape };
    // (a spot light starts a metre up: put it at the panel)
    l.position.set(0, 0, .01); l.target.position.set(0, 0, dist); face.add(l); face.add(l.target);
    // its shadows are drawn for the area round what it aims at (about a third of its distance either way), sharp
    // enough for a small product, and blurred as wide as the panel is big
    l.castShadow = P.shadows !== false && P.shadows !== 'false'; l.shadow.mapSize.set(1024, 1024); l.shadow.bias = -.0004; l.shadow.normalBias = .4;
    l.shadow.focus = clamp(2 * Math.atan(.32) / (2 * deg(spread)), .1, 1);
    l.shadow.radius = clamp(3 + Math.round(Math.max(w, h) * 4), 3, 9); l.shadow.camera.near = 2; l.shadow.camera.far = Math.max(600, dist * 4 * M);
    return out(g);
  };

  // ----- what a glossy product reflects, in the fast preview: the backdrop all round, and every softbox's panel -----
  // (path traced, the panels and the backdrop are really there, and reflect as themselves)
  function gather(list, off = [0, 0, 0], into = { boxes: [], cycs: [] }) {
    for (const P of Array.isArray(list) ? list : []) {
      if (!P || P.hidden) continue;
      const at = World.placeOf(P, 0), here = [0, 1, 2].map(i => off[i] + num(at[i], 0));
      if (P.type === 'softbox') { const aim = (P.aim || AIM).map((v, i) => off[i] + num(v, 0)); into.boxes.push({ at: here, aim, size: sizeOf(P), shape: P.shape || 'rect', power: num(P.power, 100), color: P.color || '#ffffff' }); }
      if (P.type === 'cyc') into.cycs.push(P.color || '#efede8');
      gather(P.children, here, into);
    }
    return into;
  }
  World.envHooks.push(o => {
    const { boxes, cycs } = gather(o.objects);
    if (!boxes.length && !cycs.length) return null;
    return { key: JSON.stringify([boxes, cycs[0] || '']), add(scene, sky) {
      if (cycs.length) {
        // the backdrop's colour all round: lit low down, falling off overhead where the studio is dark
        sky.visible = false;
        const s = new T.SphereGeometry(300, 48, 24), c = lin(cycs[0]), cols = [], p = s.attributes.position;
        for (let i = 0; i < p.count; i++) { const y = p.getY(i) / 300, k = .2 + .65 * clamp((.55 - y) / .9, 0, 1); cols.push(c.r * k, c.g * k, c.b * k); }
        s.setAttribute('color', new T.Float32BufferAttribute(cols, 3));
        scene.add(new T.Mesh(s, new T.MeshBasicMaterial({ vertexColors: true, side: T.BackSide })));
      }
      for (const b of boxes) {
        const dir = V(b.at[0] - b.aim[0], b.at[1] - b.aim[1], b.at[2] - b.aim[2]), d = Math.max(.05, dir.length()); dir.normalize();
        const R = 200, geo = b.shape === 'octa' ? new T.CircleGeometry(.5, 8).rotateZ(Math.PI / 8) : b.shape === 'round' ? new T.CircleGeometry(.5, 48) : new T.PlaneGeometry(1, 1);
        const m = new T.Mesh(geo, new T.MeshBasicMaterial({ color: lin(b.color).multiplyScalar(1.5 + 4 * b.power / 100), side: T.DoubleSide }));
        m.position.copy(dir).multiplyScalar(R); m.quaternion.setFromUnitVectors(V(0, 0, 1), dir.clone().negate()); m.scale.set(b.size[0] / d * R, b.size[1] / d * R, 1);
        scene.add(m);
      }
    } };
  });

  // ----- plinths: something to stand a product on, and a turntable to turn it -----
  const PODIUMS = [['disc', 'Disc'], ['pillar', 'Pillar'], ['cube', 'Cube'], ['steps', 'Two steps'], ['arch', 'Arch (a backdrop piece)'], ['turntable', 'Turntable']];
  const PODIUM = { disc: [.34, .05, .34], pillar: [.22, .34, .22], cube: [.24, .24, .24], steps: [.42, .1, .42], arch: [.7, .9, .06], turntable: [.3, .035, .3] };
  const podSize = P => { const d = PODIUM[P.kind] || PODIUM.disc, s = P.size || d; return [0, 1, 2].map(i => num(s[i], d[i])); };
  // a round plinth with its top edge eased over, so it catches a line of light
  const roundTop = (r, h) => { const e = Math.min(.008, h / 3, r / 4), pts = [V(0, 0, 0), V(r, 0, 0), V(r, h - e, 0)];
    for (let i = 1; i <= 8; i++) { const a = i / 8 * Math.PI / 2; pts.push(V(r - e + e * Math.cos(a), h - e + e * Math.sin(a), 0)); }
    pts.push(V(0, h, 0)); return new T.LatheGeometry(pts.map(p => new T.Vector2(p.x, p.y)), 96); };
  World.custom.podium = P => {
    const kind = P.kind || 'disc', [w, h, d] = podSize(P), g = new T.Group(), mat = World.finish(P.finish || 'plaster', P.color || '#e6e1d8', P.glow, P);
    if (kind === 'disc' || kind === 'pillar') g.add(mesh(once(`pod|${w}|${h}`, () => roundTop(w / 2, h)), mat));
    else if (kind === 'steps') { g.add(mesh(once(`pod|${w}|${h / 2}`, () => roundTop(w / 2, h / 2)), mat));
      const up = mesh(once(`pod|${w * .66}|${h / 2}`, () => roundTop(w * .33, h / 2)), mat); up.position.y = h / 2; g.add(up); }
    else if (kind === 'cube') { const m = mesh(once(`cube|${w}|${h}|${d}`, () => new T.RoundedBoxGeometry(w, h, d, 4, Math.min(.006, w / 8))), mat); m.position.y = h / 2; g.add(m); }
    else if (kind === 'arch') g.add(mesh(once(`arch|${w}|${h}|${d}`, () => { const r = w / 2, s = new T.Shape();
      s.moveTo(-r, 0); s.lineTo(r, 0); s.lineTo(r, h - r); s.absarc(0, h - r, r, 0, Math.PI, false); s.lineTo(-r, 0);
      const e = new T.ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelSize: .004, bevelThickness: .004, bevelSegments: 2, curveSegments: 48 }); e.translate(0, 0, -d / 2); return e; }), mat));
    else if (kind === 'turntable') { g.add(mesh(once(`pod|${w}|${h}`, () => roundTop(w / 2, h)), mat));
      const ring = mesh(once(`ring|${w}`, () => new T.CylinderGeometry(w * .53, w * .55, .012, 96).translate(0, .006, 0)), World.finish('rubber', '#111111'));
      ring.position.y = -.011; g.add(ring); g.position.y = .011; }
    return out(g);
  };
  // where a product stands on a plinth: its top
  const topOf = P => P.kind === 'arch' ? 0 : podSize(P)[1] + (P.kind === 'turntable' ? .011 : 0);

  // ----- labels: printed on paper wrapped round a bottle, or straight on the glass -----
  const fontWait = new Set();
  function labelTexture(text, ink, paper, font, aspect, span) {
    const W = 1024, H = clamp(Math.round(W / Math.max(.05, aspect)), 96, 2048), f = font || 'Archivo Black';
    const ready = typeof Fonts === 'undefined' || Fonts.ensure(f, 800);
    if (!ready && !fontWait.has(f)) { fontWait.add(f); let n = 0; const iv = setInterval(() => { if (Fonts.ensure(f, 800) || ++n > 40) { clearInterval(iv); fontWait.delete(f); World.version++; if (typeof render === 'function') render(); } }, 250); }
    return once(`label|${text}|${ink}|${paper}|${f}|${W}|${H}|${span}|${ready}`, () => {
      const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d');
      if (paper) { g.fillStyle = paper; g.fillRect(0, 0, W, H); }
      const lines = String(text ?? '').split(/\n|\\n/).filter(Boolean), room = W * span, cx = W / 2;
      g.fillStyle = ink || '#1a1a1a'; g.textAlign = 'center'; g.textBaseline = 'middle';
      if (lines.length) {
        let big = H * (lines.length > 1 ? .34 : .46); g.font = `800 ${big}px "${f}", Inter, sans-serif`;
        const wide = g.measureText(lines[0]).width; if (wide > room) { big *= room / wide; g.font = `800 ${big}px "${f}", Inter, sans-serif`; }
        const small = Math.min(big * .34, H * .1), gap = small * 1.5, block = big + (lines.length - 1) * gap + (lines.length > 1 ? small * .8 : 0);
        let y = H / 2 - block / 2 + big / 2;
        g.fillText(lines[0], cx, y);
        if (lines.length > 1) {
          // a hairline under the name, then the rest small and spaced out
          y += big / 2 + small * .5; g.fillRect(cx - room * .18, y, room * .36, Math.max(1, small * .07)); y += small * .55;
          g.font = `500 ${small}px Inter, sans-serif`; g.letterSpacing = `${small * .18}px`;
          for (const l of lines.slice(1)) { y += gap * .75; g.fillText(l.toUpperCase(), cx, y); y += gap * .25; }
        }
      }
      const tx = new T.CanvasTexture(cv); tx.colorSpace = T.SRGBColorSpace; tx.anisotropy = 8; return tx;
    });
  }
  const labelMats = new Map();
  function labelMat(tex, base, see) {
    const key = tex.uuid + '|' + base + '|' + see;
    if (!labelMats.has(key)) { const m = new T.MeshPhysicalMaterial({ map: tex, transparent: see, roughness: base === 'metal' ? .32 : .55, metalness: base === 'metal' ? .7 : 0,
      clearcoat: base === 'gloss' ? .8 : 0, side: T.FrontSide, depthWrite: !see, polygonOffset: true, polygonOffsetFactor: -2 }); labelMats.set(key, m); }
    return labelMats.get(key);
  }
  // a band of label round a turned shape, between two heights; its middle faces the camera
  const band = (r, y0, y1) => once(`band|${r}|${y0}|${y1}`, () => new T.CylinderGeometry(r, r, y1 - y0, 96, 1, true, -Math.PI, Math.PI * 2).translate(0, (y0 + y1) / 2, 0));

  // ----- products -----
  // Each stands on its base at its place, its front (and label) facing +z. Turned shapes are drawn round their
  // profile, [radius, height] as fractions of the product's width / 2 and height.
  const KINDS = {
    perfume: { label: 'Perfume bottle', size: [.085, .14, .05], finish: 'glass', color: '#ffffff', liquid: '#e7b45a', fill: 82, cap: '#d9b26a', capFinish: 'gold', text: 'NOIR\nEau de parfum', ink: '#1b1b1b', paper: '' },
    wine: { label: 'Wine bottle', size: [.076, .3], finish: 'glass', color: '#3c5a38', liquid: '#3d0a14', fill: 84, cap: '#5a0e1b', capFinish: 'paint', text: 'Domaine\nRouge  2024', ink: '#2a1a12', paper: '#f1ebdf' },
    dropper: { label: 'Dropper bottle', size: [.036, .11], finish: 'glass', color: '#a2611f', liquid: '#e0ad4c', fill: 72, cap: '#161616', capFinish: 'rubber', text: 'SERUM\n30 ml', ink: '#232323', paper: '#f4efe6' },
    jar: { label: 'Cream jar', size: [.09, .065], finish: 'ceramic', color: '#f3efe8', liquid: '', fill: 0, cap: '#c9a26a', capFinish: 'gold', text: 'CREAM\nRich night', ink: '#5a4a3a', paper: '' },
    can: { label: 'Drinks can', size: [.066, .122], finish: 'satin', color: '#e94b3c', liquid: '', fill: 0, cap: '#c9ccd0', capFinish: 'aluminium', text: 'FIZZ\nBlood orange', ink: '#ffffff', paper: '' },
    tube: { label: 'Squeeze tube', size: [.045, .16], finish: 'soft-touch', color: '#f1ede6', liquid: '', fill: 0, cap: '#1d1d1f', capFinish: 'plastic', text: 'GENTLE\nCleanser', ink: '#333333', paper: '' },
    pump: { label: 'Pump bottle', size: [.06, .19], finish: 'frosted', color: '#ffffff', liquid: '#efe3cf', fill: 78, cap: '#e8e2d8', capFinish: 'plastic', text: 'BODY\nLotion', ink: '#3b3b3b', paper: '' },
    box: { label: 'Printed box', size: [.08, .15, .05], finish: 'paper', color: '#1d3b5c', liquid: '', fill: 0, cap: '', capFinish: 'paper', text: 'AURA\nWireless earbuds', ink: '#ffffff', paper: '' },
    // a pocket gadget: a screen, a dial and two buttons on the front, ports and a status light; its cap is the accent
    // colour, its text what the screen shows, its ink and paper the screen's colours
    device: { label: 'Handheld device', size: [.072, .15, .024], finish: 'soft-touch', color: '#1e1f22', liquid: '', fill: 0, cap: '#ff7a1a', capFinish: 'plastic', text: '#READY\n> Scan\nListen\nSend\n[64%]', ink: '#ff8a2a', paper: '#140b04' },
    // a phone that opens like a book: two halves on a hinge, a polished metal frame (its cap), a frosted glass back (its
    // body), one screen across both halves with no crease, a small screen on the outside and a raised block of three
    // cameras. Its size is one half: closed it is that wide, open twice as wide. "fold" is 0 open flat to 1 shut (key it
    // to open it), "lit" 0 a dark screen to 1 on. Its text is the lock screen: the first line big (the time), the rest
    // small; ink is the text's colour, paper the wallpaper's.
    // a phone in one piece: the same frame, back, cameras and lock screen as the folding one, with no hinge
    handset: { label: 'Phone', size: [.0716, .1476, .0083], finish: 'frosted', color: '#e4e2dd', liquid: '', fill: 0, cap: '#b9bcc2', capFinish: 'satin', text: '8:24\nTuesday 8 September', ink: '#ffffff', paper: '#1f4e6e' },
    // a handheld games console: a wide rounded body, a screen in the middle, a cross pad and two sticks on the left,
    // four buttons on the right, shoulder buttons on top; its cap colours the buttons, its text is what the screen shows
    console: { label: 'Handheld games console', size: [.17, .074, .023], finish: 'plastic', color: '#1b1c1f', liquid: '', fill: 0, cap: '#3a3c42', capFinish: 'plastic', text: 'PRESS START\nlevel 1', ink: '#ffffff', paper: '#c2410c' },
    // a little desk robot: a rounded head with a screen for a face, turning and tipping on a turret over a chamfered
    // base, frosted light pipes along the top of its head. Its colour is its shell, cap the colour of its lights, ink
    // its eyes and paper its screen's black; its text (or "screens" over time) is its mood: calm, happy, listening,
    // talking, thinking or asleep. Key pan and tilt (degrees) to turn its head, gaze [x, y] (-1 to 1) to move its eyes,
    // lit to light its screen and glow its lights. With Render set to Photoreal it is built again natively, part by part.
    robot: { label: 'Desk robot', size: [.072, .078, .056], finish: 'plastic', color: '#e6e6e3', liquid: '', fill: 0, cap: '#f06a32', capFinish: 'plastic', text: 'calm', ink: '#f5f4ef', paper: '#141413' },
    phone: { label: 'Folding phone', size: [.074, .158, .0046], finish: 'frosted', color: '#dcd8d1', liquid: '', fill: 0, cap: '#c4c6cb', capFinish: 'chrome', text: '10:09\nWednesday 9 September', ink: '#ffffff', paper: '#3a2a6e' },
  };
  const KIND_LIST = Object.entries(KINDS).map(([k, v]) => [k, v.label]);
  const val = (P, k) => P[k] === undefined || P[k] === null ? KINDS[P.kind || 'perfume'][k] ?? KINDS.perfume[k] : P[k];
  const prodSize = P => { const d = (KINDS[P.kind] || KINDS.perfume).size, s = P.size || d; return [num(s[0], d[0]), num(s[1], d[1]), num(s[2], d[2] ?? d[0])]; };
  const lathe = (key, pts, n = 96) => once('lathe|' + key, () => new T.LatheGeometry(pts.map(([r, y]) => new T.Vector2(Math.max(0, r), y)), n));
  // a profile with a rounded foot and shoulder: radius R up to y1, then in to radius r by y2, a neck up to y3
  function bottleProfile(R, H, f) {
    const p = [[0, 0], [R * .9, 0]];
    for (let i = 1; i <= 6; i++) { const a = i / 6 * Math.PI / 2; p.push([R * .9 + R * .1 * Math.sin(a), R * .1 - R * .1 * Math.cos(a)]); }
    p.push([R, H * f.body]);
    for (let i = 1; i <= 14; i++) { const u = i / 14, e = .5 - .5 * Math.cos(u * Math.PI); p.push([R + (R * f.neck - R) * e, H * (f.body + (f.shoulder - f.body) * u)]); }
    p.push([R * f.neck, H * f.top]); return p;
  }
  const inner = (p, k, upTo) => { const q = [[0, p[0][1] + .003]]; for (const [r, y] of p) { if (y > upTo) break; q.push([r * k, Math.max(.003, y)]); } const last = q[q.length - 1]; q.push([last[0], upTo], [0, upTo]); return q; };
  function liquidIn(g, P, profile, H, fillTop) {
    const liq = val(P, 'liquid'), fill = clamp(num(val(P, 'fill'), 0), 0, 100) / 100;
    if (!liq || liq === 'none' || fill <= 0) return;
    const top = fillTop * fill, m = mesh(lathe(`liq|${JSON.stringify(profile)}|${top}`, inner(profile, .9, top), 64), World.finish('liquid', liq)); g.add(m);
  }
  // glass as thin as a bottle's wall: a world prop's glass is solid, and bends what is behind it far too much
  const thin = new Map(), wall = m => { if (!(m.transmission > 0)) return m;
    if (!thin.has(m.uuid)) { const c = m.clone(); c.thickness = .006; thin.set(m.uuid, c); } return thin.get(m.uuid); };
  const body = P => wall(World.finish(val(P, 'finish'), val(P, 'color'), P.glow, P));
  const capMat = P => World.finish(val(P, 'capFinish'), val(P, 'cap'));
  function labelOn(g, P, r, y0, y1, span = .3) {
    const text = val(P, 'text'); if (!text) return;
    const paper = val(P, 'paper'), tex = labelTexture(text, val(P, 'ink'), paper, P.font, (Math.PI * 2 * r) / (y1 - y0), span);
    g.add(mesh(band(r, y0, y1), labelMat(tex, P.kind === 'can' ? 'metal' : paper ? 'paper' : 'gloss', !paper), false));
  }
  // ----- a device's screen and insides -----
  // What the screen shows at T: "screens" [{t, text}] changes it over time, else its text. Each line of the text is a
  // line on the screen: "#Title" a bar across the top, ">item" the chosen row, "[60%]" a bar filled that far, "~" a
  // wave; anything else as it is, in a pixel-sharp monospace.
  const screenAt = (P, t) => { let s = val(P, 'text'); for (const x of Array.isArray(P.screens) ? P.screens : []) if (x && num(x.t, 0) <= t + 1e-6) s = x.text ?? s; return String(s ?? ''); };
  const screenMats = new Map();
  function screenTexture(text, ink, bg, aspect) {
    const W = 512, H = clamp(Math.round(W / Math.max(.2, aspect)), 128, 1024), f = 'JetBrains Mono', ready = typeof Fonts === 'undefined' || Fonts.ensure(f, 700);
    if (!ready && !fontWait.has(f)) { fontWait.add(f); let n = 0; const iv = setInterval(() => { if (Fonts.ensure(f, 700) || ++n > 40) { clearInterval(iv); fontWait.delete(f); World.version++; if (typeof render === 'function') render(); } }, 250); }
    return once(`screen|${text}|${ink}|${bg}|${W}|${H}|${ready}`, () => {
      const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d');
      g.fillStyle = bg || '#000000'; g.fillRect(0, 0, W, H);
      const lines = String(text).split(/\n|\\n/).slice(0, 9), pad = W * .06, rows = Math.max(4, lines.length), lh = (H - pad * 2) / rows, size = Math.min(lh * .66, W * .085);
      g.font = `700 ${size}px "${f}", monospace`; g.textBaseline = 'middle';
      lines.forEach((l, i) => {
        const y = pad + lh * (i + .5);
        if (/^#/.test(l) || /^>/.test(l)) { g.fillStyle = ink; g.fillRect(pad * .5, y - lh * .44, W - pad, lh * .88); g.fillStyle = bg; g.fillText(l.slice(1).trim(), pad, y); return; }
        g.fillStyle = ink;
        const bar = l.match(/^\[(\d+)%?\]$/);
        if (bar) { const k = clamp(+bar[1], 0, 100) / 100; g.strokeStyle = ink; g.lineWidth = Math.max(2, lh * .08); g.strokeRect(pad, y - lh * .28, W - pad * 2, lh * .56);
          g.fillRect(pad + lh * .14, y - lh * .14, (W - pad * 2 - lh * .28) * k, lh * .28); return; }
        if (l.trim() === '~') { g.strokeStyle = ink; g.lineWidth = Math.max(2, lh * .07); g.beginPath();
          for (let x = 0; x <= W - pad * 2; x += 4) { const u = x / (W - pad * 2), v = Math.sin(u * 23) * .5 + Math.sin(u * 61 + 1) * .3 + Math.sin(u * 7) * .2; x ? g.lineTo(pad + x, y + v * lh * .4) : g.moveTo(pad + x, y + v * lh * .4); }
          g.stroke(); return; }
        g.fillText(l, pad, y);
      });
      // the dots of an LCD: a faint grid over it all
      g.fillStyle = 'rgba(0,0,0,.28)'; for (let y = 0; y < H; y += 4) g.fillRect(0, y, W, 1); for (let x = 0; x < W; x += 4) g.fillRect(x, 0, 1, H);
      const tx = new T.CanvasTexture(cv); tx.colorSpace = T.SRGBColorSpace; tx.anisotropy = 8; return tx;
    });
  }
  function screenMat(text, ink, bg, aspect, see) {
    const tex = screenTexture(text, ink, bg, aspect), key = tex.uuid + '|' + see;
    if (!screenMats.has(key)) screenMats.set(key, new T.MeshBasicMaterial({ map: tex, transparent: see > 0, opacity: 1 - see * .85, depthWrite: !see }));
    return screenMats.get(key);
  }
  // ----- a desk robot's face -----
  // its mood ("calm", "happy", "listening", "talking", "thinking", "asleep", or "blink") as what its eyes and mouth do at T
  function robotPose(mood, t, gaze) {
    const m = String(mood || 'calm').trim().toLowerCase(), blink = (t % 4.1) > 3.98;
    const talk = Math.max(0, (Math.sin(t * 13) * .5 + .5) * (.35 + .65 * (Math.sin(t * 2.7 + 1) * .5 + .5)) - .08);
    const g = [Math.round(gaze[0] * 20) / 20, Math.round(gaze[1] * 20) / 20];
    if (m === 'happy') return { eyes: 'happy', mouth: 'grin', gaze: g };
    if (m === 'asleep') return { eyes: 'closed', mouth: 'sleep', gaze: [0, 0] };
    if (m === 'listening') return { eyes: blink ? 'blink' : 'open', mouth: 'listen', level: Math.round(Math.max(0, Math.sin(t * 5)) * 10) / 20, gaze: g };
    if (m === 'talking') return { eyes: blink ? 'blink' : 'open', mouth: 'talk', level: Math.round(talk * 20) / 20, gaze: g };
    if (m === 'thinking') return { eyes: 'open', mouth: 'hmm', gaze: [.5, -.6] };
    if (m === 'blink') return { eyes: 'blink', mouth: 'smile', gaze: g };
    return { eyes: blink ? 'blink' : 'open', mouth: 'smile', gaze: g };
  }
  // its screen, 320 x 240 as the real one: two pills for eyes and a small mouth, drawn as its firmware draws them
  function robotScreen(P, pose, lit) {
    const ink = val(P, 'ink'), paper = val(P, 'paper');
    return once(`rface|${JSON.stringify(pose)}|${ink}|${paper}|${lit}`, () => {
      const cv = document.createElement('canvas'); cv.width = 640; cv.height = 480; const x = cv.getContext('2d');
      x.scale(2, 2); x.fillStyle = paper; x.fillRect(0, 0, 320, 240); x.fillStyle = ink; x.strokeStyle = ink; x.lineCap = 'round';
      const cy = 104, gx = pose.gaze[0] * 10, gy = pose.gaze[1] * 9;
      for (const side of [-1, 1]) {
        const ex = 160 + side * 42, ey = cy + 8;
        if (pose.eyes === 'closed') { x.lineWidth = 5; x.beginPath(); x.arc(ex, ey - 2, 11, .22 * Math.PI, .78 * Math.PI); x.stroke(); continue; }
        if (pose.eyes === 'happy') { x.lineWidth = 5; x.beginPath(); x.arc(ex, ey + 10, 12, 1.22 * Math.PI, 1.78 * Math.PI); x.stroke(); continue; }
        const sq = pose.eyes === 'blink' ? .12 : 1;
        x.save(); x.translate(ex + gx * 1.6, ey + gy * 1.3); x.scale(1, sq); x.beginPath(); x.arc(0, -16, 14, Math.PI, 0); x.lineTo(14, 16); x.arc(0, 16, 14, 0, Math.PI); x.closePath(); x.fill(); x.restore();
      }
      const mx = 160, my = cy + 50; x.lineWidth = 5; x.beginPath();
      if (pose.mouth === 'talk') { x.ellipse(mx, my, 11, 3 + (pose.level || 0) * 15, 0, 0, Math.PI * 2); x.fill(); }
      else if (pose.mouth === 'listen') { x.arc(mx, my, 6 + (pose.level || 0) * 5, 0, Math.PI * 2); x.fill(); }
      else if (pose.mouth === 'grin') { x.arc(mx, my - 9, 13, .2 * Math.PI, .8 * Math.PI); x.stroke(); }
      else if (pose.mouth === 'sleep') { x.arc(mx, my - 2, 6, .2 * Math.PI, .8 * Math.PI); x.stroke(); }
      else if (pose.mouth === 'hmm') { x.moveTo(mx - 7, my); x.lineTo(mx + 7, my); x.stroke(); }
      else { x.arc(mx, my - 7, 9, .25 * Math.PI, .75 * Math.PI); x.stroke(); }
      const tx = new T.CanvasTexture(cv); tx.colorSpace = T.SRGBColorSpace; tx.anisotropy = 8;
      return new T.MeshBasicMaterial({ map: tx, color: new T.Color(lit, lit, lit), toneMapped: false });
    });
  }
  // a material see-through by SEE (0 to 1), for the x-ray
  const faded = new Map();
  function fade(m, see) {
    if (!see) return m; const key = m.uuid + '|' + see;
    if (!faded.has(key)) { const c = m.clone(); c.transparent = true; c.opacity = Math.max(.05, 1 - see * .9); c.depthWrite = false; c.transmission = 0; faded.set(key, c); }
    return faded.get(key);
  }
  // inside: a green board with chips on it, a radio under a metal can, the battery and the port's connector; the one
  // named in "highlight" lit in the accent colour, outlined; and the shell's outline drawn over it all
  const PARTS_IN = [['chip', 'The processor'], ['radio', 'The radio module'], ['battery', 'The battery'], ['ports', 'The ports'], ['none', 'Nothing']];
  function insides(P, g, [w, h, d], see, acc) {
    const hi = P.highlight || 'chip', glow = World.finish('glow', acc, 1.6), line = once('line|' + acc, () => new T.LineBasicMaterial({ color: lin(acc), transparent: true }));
    const part = (name, size, at, fin, color) => {
      const m = mesh(once(`in|${size}`, () => new T.BoxGeometry(...size)), name === hi ? glow : World.finish(fin, color)); m.position.set(...at); g.add(m);
      if (name === hi) { const e = new T.LineSegments(once(`ine|${size}`, () => new T.EdgesGeometry(new T.BoxGeometry(size[0] * 1.25, size[1] * 1.25, size[2] * 1.25))), line); e.position.set(...at); g.add(e); }
    };
    const pcb = mesh(once(`pcb|${w}|${h}`, () => new T.BoxGeometry(w * .86, h * .9, .0016)), World.finish('plastic', '#1d5e36')); pcb.position.set(0, h * .5, .002); g.add(pcb);
    part('chip', [w * .3, w * .3, .0022], [-w * .12, h * .52, .004], 'plastic', '#16171a');
    part('radio', [w * .46, h * .13, .003], [w * .05, h * .79, .0045], 'aluminium', '#c9ccd0');
    part('battery', [w * .74, h * .3, .007], [0, h * .2, -.0055], 'satin', '#8f949b');
    part('ports', [w * .5, .006, .004], [-w * .04, h * .955, .002], 'steel', '#9aa0a6');
    // the small parts: resistors and capacitors in rows, the same every time
    const rnd = World.rng(7), small = once('insmall', () => new T.BoxGeometry(.0028, .0016, .0012)), sm = World.finish('plastic', '#2b2c30');
    for (let i = 0; i < 26; i++) { const m = mesh(small, sm, false); m.position.set((rnd() - .5) * w * .76, h * (.36 + rnd() * .5), .0035); m.rotation.z = rnd() < .5 ? 0 : Math.PI / 2; g.add(m); }
    // the shell's outline, the brighter the more it is seen through
    const o = new T.LineSegments(once(`shellline|${w}|${h}|${d}`, () => new T.EdgesGeometry(new T.BoxGeometry(w, h, d))), once(`shellmat|${acc}|${see}`, () => new T.LineBasicMaterial({ color: lin(acc), transparent: true, opacity: see * .9 })));
    o.position.y = h / 2; g.add(o);
  }
  // ----- a folding phone's parts -----
  // how far shut it is at T: 0 open flat to 1 shut
  const foldAt = (P, t) => clamp(num(World.keyed(P, 'fold', t, P.fold), 0), 0, 1);
  // the outline of one half, from x 0 (the hinge) out to -w (SIDE -1) or w (1), rounded only on its outer corners,
  // pulled in by IN all round
  function halfShape(w, h, R, side, inn = 0) {
    const s = new T.Shape(), x0 = 0, x1 = side * (w - inn), y0 = inn, y1 = h - inn, r = Math.max(.0005, R - inn), sg = side;
    s.moveTo(x0, y0); s.lineTo(x1 - sg * r, y0); s.quadraticCurveTo(x1, y0, x1, y0 + r); s.lineTo(x1, y1 - r); s.quadraticCurveTo(x1, y1, x1 - sg * r, y1); s.lineTo(x0, y1); s.lineTo(x0, y0);
    return s;
  }
  // a rounded rectangle W by H, standing on y 0, centred on x 0, pulled in by IN all round
  function roundRect(w, h, R, inn = 0) {
    const s = new T.Shape(), x = w / 2 - inn, y0 = inn, y1 = h - inn, r = Math.max(.0004, R - inn);
    s.moveTo(-x + r, y0); s.lineTo(x - r, y0); s.quadraticCurveTo(x, y0, x, y0 + r); s.lineTo(x, y1 - r); s.quadraticCurveTo(x, y1, x - r, y1);
    s.lineTo(-x + r, y1); s.quadraticCurveTo(-x, y1, -x, y1 - r); s.lineTo(-x, y0 + r); s.quadraticCurveTo(-x, y0, -x + r, y0); return s;
  }
  // a flat piece cut to a shape, facing +z (DIR 1) or -z (-1), with its picture laid on by UV(x, y) -> [u, v]
  function flatShape(shape, dir, uv) {
    const g = new T.ShapeGeometry(shape, 12), p = g.attributes.position;
    if (uv) { const a = []; for (let i = 0; i < p.count; i++) a.push(...uv(p.getX(i), p.getY(i))); g.setAttribute('uv', new T.Float32BufferAttribute(a, 2)); }
    const right = [...g.index.array]; let turn = false;
    // ShapeGeometry winds a shape by its own direction: make every piece face the way asked
    { const i0 = right[0], i1 = right[1], i2 = right[2], ax = p.getX(i1) - p.getX(i0), ay = p.getY(i1) - p.getY(i0), bx = p.getX(i2) - p.getX(i0), by = p.getY(i2) - p.getY(i0);
      turn = Math.sign(ax * by - ay * bx) !== Math.sign(dir); }
    if (turn) { for (let i = 0; i < right.length; i += 3) [right[i + 1], right[i + 2]] = [right[i + 2], right[i + 1]]; g.setIndex(right); }
    g.computeVertexNormals(); return g;
  }
  // the clear glass over a screen: black, glossy, faint, so a dark screen is a mirror and a lit one shows through
  const glassOver = () => once('phoneglass', () => new T.MeshPhysicalMaterial({ color: 0x000000, metalness: 0, roughness: .04, clearcoat: 1, clearcoatRoughness: .02, transparent: true, opacity: .32, depthWrite: false }));
  // the wallpaper: soft ribbons of colour from the paper colour, the time big and the date small in the ink colour
  function wallpaper(text, ink, paper, aspect, where) {
    const H = 1024, W = clamp(Math.round(H * aspect), 256, 2048), f = 'Inter', ready = typeof Fonts === 'undefined' || Fonts.ensure(f, 600);
    if (!ready && !fontWait.has(f)) { fontWait.add(f); let n = 0; const iv = setInterval(() => { if (Fonts.ensure(f, 600) || ++n > 40) { clearInterval(iv); fontWait.delete(f); World.version++; if (typeof render === 'function') render(); } }, 250); }
    return once(`wall|${text}|${ink}|${paper}|${W}|${where}|${ready}`, () => {
      const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d'), c = lin(paper || '#3a2a6e');
      const hsl = {}; c.getHSL(hsl);
      const tone = (dh, s, l) => `hsl(${Math.round(((hsl.h + dh) % 1 + 1) % 1 * 360)}, ${Math.round(clamp(s, 0, 1) * 100)}%, ${Math.round(clamp(l, 0, 1) * 100)}%)`;
      const bg = g.createLinearGradient(0, 0, W * .3, H); bg.addColorStop(0, tone(-.04, hsl.s, hsl.l * .55)); bg.addColorStop(1, tone(.05, hsl.s, hsl.l * .25)); g.fillStyle = bg; g.fillRect(0, 0, W, H);
      // the ribbons: wide strokes, blurred, in colours either side of the paper's
      if ('filter' in g) g.filter = `blur(${Math.round(H * .035)}px)`;
      const rnd = World.rng(11);
      for (let i = 0; i < 7; i++) {
        g.strokeStyle = tone((rnd() - .5) * .2, Math.min(1, hsl.s * 1.25 + .15), Math.min(.82, hsl.l * (1.15 + rnd() * 1.3) + .1)); g.lineWidth = H * (.06 + rnd() * .12); g.globalAlpha = .55 + rnd() * .35; g.lineCap = 'round';
        const y = H * (.15 + i * .12); g.beginPath(); g.moveTo(-W * .1, y + H * (rnd() - .5) * .3);
        g.bezierCurveTo(W * .3, y - H * .35 * rnd(), W * .7, y + H * .4 * rnd(), W * 1.1, y - H * .2 * rnd()); g.stroke();
      }
      g.filter = 'none'; g.globalAlpha = 1;
      const lines = String(text || '').split(/\n|\\n/), font = 'Inter', nominal = H * (where === 'cover' ? .2 : .15);
      const fit = (text, size, weight) => {
        g.font = `${weight} ${size}px "${font}", sans-serif`;
        // A narrow cover or a longer label should never clip at the screen's
        // rounded edges. Measure its actual font, then reserve 11% per side.
        const measured = g.measureText(text).width;
        if (measured > W * .78) size *= W * .78 / measured;
        g.font = `${weight} ${size}px "${font}", sans-serif`;
        return size;
      };
      g.fillStyle = ink || '#ffffff'; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
      const big = lines[0] ? fit(lines[0], nominal, 600) : nominal;
      if (lines[0]) g.fillText(lines[0], W / 2, H * .3);
      const sub = lines.slice(1).join('  ');
      if (sub) { fit(sub, Math.max(nominal * .18, big * .22), 500); g.globalAlpha = .85; g.fillText(sub, W / 2, H * .3 - big * 1.16); g.globalAlpha = 1; }
      const tx = new T.CanvasTexture(cv); tx.colorSpace = T.SRGBColorSpace; tx.anisotropy = 8; return tx;
    });
  }
  // its screen: the lock screen, as bright as "lit"; what it shows can change over time ("screens", as a device's)
  function phoneScreen(P, t, where, aspect, lit) {
    const tex = wallpaper(screenAt(P, t), val(P, 'ink'), val(P, 'paper'), aspect, where), key = `pscreen|${tex.uuid}|${lit}`;
    return once(key, () => new T.MeshBasicMaterial({ map: tex, color: new T.Color(lit, lit, lit), toneMapped: false }));
  }
  // Finish microstructure in real-size product UVs, rather than screen-space noise.
  // One repeat covers 2 mm. The tile is periodic and generated once, independent
  // of camera, frame, colour and product size. Standard glTF normal/roughness
  // textures preserve it in native Cycles and in exported models.
  const MICRO_TILE = .002, MICRO_SIZE = 192;
  function microMaps(kind) {
    return once('micro-textures-v1|' + kind, () => {
      const n = MICRO_SIZE, rand = World.rng(kind === 'diffuser' ? 87 : 43);
      const noise = (w, h) => {
        const cells = Array.from({length:w*h}, () => rand() * 2 - 1);
        return (x,y) => {
          const u=x*w/n, v=y*h/n, ix=Math.floor(u), iy=Math.floor(v);
          const q=(a,b)=>cells[((b%h+h)%h)*w+(a%w+w)%w];
          const smooth=t=>t*t*(3-2*t), a=smooth(u-ix), b=smooth(v-iy);
          return (q(ix,iy)*(1-a)+q(ix+1,iy)*a)*(1-b)+(q(ix,iy+1)*(1-a)+q(ix+1,iy+1)*a)*b;
        };
      };
      const broad=noise(7,7), fine=noise(41,41), tool=noise(12,49);
      const heights=new Float32Array(n*n);
      // Micrometre-scale height. The directional term represents machining,
      // not scratches painted into albedo. Diffuser has isotropic mould texture.
      const f = kind === 'diffuser' ? 1.2 : .8;
      for(let y=0;y<n;y++) for(let x=0;x<n;x++) {
        heights[y*n+x] = 1e-6*f*(.7*broad(x,y)+.9*fine(x,y)+(kind==='diffuser'?0:.55*tool(x,y)));
      }
      const make = () => { const c=document.createElement('canvas'); c.width=c.height=n;
        const ctx=c.getContext('2d'); return {c,ctx,im:ctx.createImageData(n,n)}; };
      const normal=make(), rough=make(), step=MICRO_TILE/n;
      const h=(x,y)=>heights[((y+n)%n)*n+(x+n)%n];
      for(let y=0;y<n;y++) for(let x=0;x<n;x++) {
        const dx=(h(x+1,y)-h(x-1,y))/(2*step), dy=(h(x,y+1)-h(x,y-1))/(2*step);
        const k=1/Math.hypot(dx,dy,1), i=(y*n+x)*4;
        normal.im.data.set([Math.round(127.5*(1-dx*k)),Math.round(127.5*(1+dy*k)),Math.round(127.5*(1+k)),255],i);
        const r=Math.round(255*clamp(.86+.055*broad(x,y)+.045*fine(x,y),.7,1));
        rough.im.data.set([r,r,r,255],i);
      }
      const texture=({c,ctx,im},label)=>{
        ctx.putImageData(im,0,0);
        const t=new T.CanvasTexture(c); t.name=label; t.wrapS=t.wrapT=T.RepeatWrapping;
        t.anisotropy=8; return t;
      };
      return {normal:texture(normal, kind+' micrometre normal'),rough:texture(rough,kind+' roughness')};
    });
  }
  function microFinish(base, kind) {
    return once('micro-finish-v1|'+base.uuid+'|'+kind, () => {
      const m=base.clone(), maps=microMaps(kind);
      m.name=kind==='diffuser'?'Moulded optical diffuser':'Fine machined metal';
      m.normalMap=maps.normal; m.roughnessMap=maps.rough;
      m.roughness=clamp(base.roughness/.86,0,1);
      return m;
    });
  }
  // Lathe UVs use a whole number of repeats around the circumference
  // (no discontinuity at the closing meridian), and profile arc length
  // rather than the vertex-row index for the second axis.
  function metricLathe(profile, r, segments) {
    const geo=new T.LatheGeometry(profile.map(([rad,height])=>new T.Vector2(rad*r,height)),segments);
    const uv=geo.attributes.uv, rows=profile.length, lengths=[0];
    for(let j=1;j<rows;j++) lengths.push(lengths[j-1]+Math.hypot((profile[j][0]-profile[j-1][0])*r,profile[j][1]-profile[j-1][1]));
    const wraps=Math.max(1,Math.round(2*Math.PI*r*.86/MICRO_TILE));
    for(let i=0;i<=segments;i++) for(let j=0;j<rows;j++) uv.setXY(i*rows+j, wraps*i/segments, lengths[j]/MICRO_TILE);
    return geo.rotateX(-Math.PI/2);
  }
  const acceptsGrain = m => m.metalness > .8 && m.roughness >= .18 && !m.map && !m.normalMap && !m.roughnessMap && !m.bumpMap;
  // A shallow, rounded light guide with a real rim, not a flat decal.
  function diffuserGeometry(r) {
    const geo = new T.LatheGeometry([
      [0,0],[r*.94,0],[r,.00008],[r,.00018],[r*.96,.00023],
      [r*.72,.00026],[r*.48,.00028],[r*.24,.00029],[0,.00030]
    ].map(([x,y])=>new T.Vector2(x,y)),48).rotateX(-Math.PI/2);
    const p=geo.attributes.position, uv=geo.attributes.uv;
    for(let i=0;i<p.count;i++) uv.setXY(i,p.getX(i)/MICRO_TILE,-p.getY(i)/MICRO_TILE);
    return geo;
  }
  // A miniature optical assembly, in metres. The barrel is an annulus,
  // not a solid cylinder painted with a black circle. Revolved profiles
  // retain their shape at macro distances with a low, fixed mesh budget.
  function cameraLens(parent, r, x, y, z, ring, number) {
    const optical = new T.Group(); optical.name = 'Camera ' + number;
    optical.position.set(x, y, z); parent.add(optical);
    const piece = (name, profile, mat) => {
      const textured = (name === 'Machined barrel' || name === 'Recessed inner collar') && acceptsGrain(mat);
      const geo = once(`optical|${name}|${r}|${textured}`, () => textured ? metricLathe(profile,r,72) : new T.LatheGeometry(
        profile.map(([rad, height]) => new T.Vector2(rad * r, height)), 72
      ).rotateX(-Math.PI / 2));
      const m = mesh(geo, textured ? microFinish(mat,'metal') : mat); m.name = name; optical.add(m); return m;
    };
    const dark = World.finish('soft-touch', '#090a0d');
    const inner = World.finish('satin', '#26282b');
    // Closed ring cross sections, lower flare, tiny machined bevel and lip.
    piece('Machined barrel', [[.75,0],[.97,0],[1,.00010],[1,.00118],[.96,.00146],
      [.87,.00155],[.75,.00150],[.72,.00139],[.72,.00012],[.75,0]], ring);
    piece('Recessed inner collar', [[.53,.00010],[.73,.00010],[.80,.00025],[.80,.00121],
      [.74,.00130],[.68,.00118],[.66,.00088],[.53,.00010]], inner);
    // Deep aperture, an independent sensor surface, and true convex cover
    // glass. The cover edge sits below the metal lip and its dome is not a
    // flat decal. Transparent glTF PBR material survives native export.
    piece('Aperture stop', [[.30,.00018],[.67,.00018],[.67,.00038],[.36,.00052],
      [.30,.00042],[.30,.00018]], dark);
    piece('Inner coated optic', [[0,.00008],[.34,.00008],[.36,.00022],[.32,.00033],
      [.23,.00040],[.12,.00044],[0,.00045]], World.finish('lens', '#111726'));
    const cover = once('optical-cover-material', () => new T.MeshPhysicalMaterial({
      color: 0xf4f8ff, metalness: 0, roughness: .035, transmission: 1,
      ior: 1.52, thickness: .00045, iridescence: .16, iridescenceIOR: 1.45,
      iridescenceThicknessRange: [130, 240]
    }));
    const dome = [[0,.00061],[.66,.00061],[.68,.00072],[.68,.00093]];
    // Smooth convex optical surface, sampled radially towards its apex.
    for (let i = 0; i <= 10; i++) {
      const u = 1 - i / 10;
      dome.push([u * .68, .00100 + .00030 * (1 - u * u)]);
    }
    piece('Convex cover glass', dome, cover);
  }
  // the block of cameras on the back: three lenses in steel rings, a flash and a microphone hole, near the top outer corner
  function cameras(P, g, w, h, th, edge = -w) {
    const bw = Math.min(.034, w * .46), bh = Math.min(.034, h * .22), cx = edge + .006 + bw / 2, cy = h - .006 - bh / 2, dep = .0011;
    const plate = mesh(once(`pcam|${bw}|${bh}`, () => { const s = new T.Shape(), r = Math.min(bw, bh) * .26, x = bw / 2, y = bh / 2;
      s.moveTo(-x + r, -y); s.lineTo(x - r, -y); s.quadraticCurveTo(x, -y, x, -y + r); s.lineTo(x, y - r); s.quadraticCurveTo(x, y, x - r, y); s.lineTo(-x + r, y); s.quadraticCurveTo(-x, y, -x, y - r); s.lineTo(-x, -y + r); s.quadraticCurveTo(-x, -y, -x + r, -y);
      const geo = new T.ExtrudeGeometry(s, { depth: dep * .6, bevelEnabled: true, bevelSize: dep * .4, bevelThickness: dep * .4, bevelSegments: 3, curveSegments: 12 }); geo.computeVertexNormals(); return geo; }),
      World.finish('ceramic', val(P, 'color')));
    plate.rotation.y = Math.PI; plate.position.set(cx, cy, -th - .00005); g.add(plate);
    const lr = Math.min(bw, bh) * .19, z = -th - dep * 1.05, ring = capMat(P);
    for (const [i, [dx, dy, k]] of [[-1, 1, 1], [-1, -1, 1], [1, 1, .82]].entries()) {
      cameraLens(g, lr * k, cx + dx * bw * .24, cy + dy * bh * .24, z, ring, i + 1);
    }
    const flashMat = once('camera-diffuser-base', () => new T.MeshPhysicalMaterial({
      color: lin('#e4dcca'), metalness:0, roughness:.48, clearcoat:.16,
      clearcoatRoughness:.3, transmission:.12, thickness:.0003, ior:1.46
    }));
    const fl = mesh(once(`pflash|${lr}`, () => diffuserGeometry(lr*.36)), microFinish(flashMat,'diffuser'), false);
    fl.name='Moulded flash diffuser'; fl.position.set(cx + bw*.24, cy-bh*.24,-th-dep*1.12); g.add(fl);
    const mic = mesh(once('pmic', () => new T.CircleGeometry(.0006, 16).rotateY(Math.PI)), World.finish('rubber', '#050505'), false); mic.position.set(cx + bw * .07, cy - bh * .24, -th - dep * 1.12); g.add(mic);
  }
  // where on a folding phone a point is, in metres from the middle of its base, shut by F (as its halves move): for a
  // camera to look at and a callout to point to. az and el: where a camera stands to see it (degrees round and up).
  const PHONE_SPOTS = {
    screen: { az: 6, el: 6, label: 'The big screen (open), or the outside one (shut)' },
    cover: { az: 172, el: 8, label: 'The outside screen' },
    cameras: { az: 150, el: 16, label: 'The cameras' },
    hinge: { az: 72, el: 10, label: 'The hinge' },
    frame: { az: -68, el: 12, label: 'The frame\'s edge' },
    buttons: { az: -80, el: 6, label: 'The buttons' },
    back: { az: 180, el: 10, label: 'The back' },
  };
  function phoneSpot(P, name, t = 0) {
    const [w, h, th] = prodSize({ ...P, kind: 'phone' }), f = foldAt(P, t), a = -f * Math.PI, s = (1 - Math.cos(a)) / 2, ox = w / 2 * s, oz = th / 2 * (1 - s);
    const L = (x, y, z) => [x + ox, y, z + oz], Rt = (x, y, z) => [x * Math.cos(a) + z * Math.sin(a) + ox, y, -x * Math.sin(a) + z * Math.cos(a) + oz];
    const bw = Math.min(.034, w * .46), bh = Math.min(.034, h * .22);
    const at = name === 'cover' || (name === 'screen' && f >= .5) ? Rt(w / 2, h * .55, -th - .0002)
      : name === 'screen' ? L(0, h * .55, .0002)
      : name === 'cameras' ? L(-w + .006 + bw / 2, h - .006 - bh / 2, -th - .002)
      : name === 'hinge' ? [th * Math.sin(Math.PI * f / 2) + ox, h / 2, -th * Math.cos(Math.PI * f / 2) + oz]
      : name === 'frame' ? L(-w - .0003, h * .4, -th / 2)
      : name === 'buttons' ? L(-w - .0003, h * .69, -th / 2)
      : name === 'back' ? L(-w / 2, h * .5, -th - .0002) : L(0, h / 2, 0);
    return at.map(v => Math.round(v * 10000) / 10000);
  }
  const HANDSET_SPOTS = { screen: { az: 8, el: 6, label: 'The screen' }, cameras: PHONE_SPOTS.cameras, frame: PHONE_SPOTS.frame, buttons: PHONE_SPOTS.buttons, back: PHONE_SPOTS.back };
  const CONSOLE_SPOTS = { screen: { az: 4, el: 8, label: 'The screen' }, pad: { az: -22, el: 16, label: 'The cross pad' }, buttons: { az: 22, el: 16, label: 'The buttons' },
    sticks: { az: 10, el: 30, label: 'The sticks' }, shoulder: { az: 30, el: 48, label: 'The shoulder buttons' }, back: { az: 180, el: 10, label: 'The back' } };
  const ROBOT_SPOTS = { screen: { az: 6, el: 4, label: 'Its face' }, camera: { az: -8, el: 2, label: 'Its camera' }, lights: { az: 30, el: 34, label: 'Its lights' },
    turret: { az: -30, el: 6, label: 'The turret it turns on' }, base: { az: -24, el: 12, label: 'Its base' }, side: { az: -72, el: 10, label: 'Its side: the button and the port' },
    top: { az: 15, el: 58, label: 'The top of its head' }, back: { az: 180, el: 10, label: 'The back' } };
  const KIND_SPOTS = { phone: PHONE_SPOTS, handset: HANDSET_SPOTS, console: CONSOLE_SPOTS, robot: ROBOT_SPOTS };
  // a spot on any product with spots of its own, at T
  function spotFor(P, name, t = 0) {
    if (P.kind === 'phone') return phoneSpot(P, name, t);
    const [w, h, d] = prodSize(P), r = v => Math.round(v * 10000) / 10000;
    if (P.kind === 'handset') { const bw = Math.min(.034, w * .46), bh = Math.min(.034, h * .22);
      const at = { screen: [0, h * .55, d / 2 + .0002], cameras: [-w / 2 + .006 + bw / 2, h - .006 - bh / 2, -d / 2 - .002], frame: [-w / 2 - .0003, h * .4, 0], buttons: [-w / 2 - .0003, h * .69, 0], back: [0, h * .5, -d / 2 - .0002] }[name] || [0, h / 2, 0];
      return at.map(r); }
    if (P.kind === 'robot') { const k = w / .072;
      const at = { screen: [0, .0565, .0288], camera: [-.003, .0355, .0288], lights: [.0225, .0745, 0], turret: [0, .016, .017], base: [-.029, .009, .017],
        side: [-.0275, .053, .01], top: [0, .078, 0], back: [0, .051, -.028] }[name] || [0, h / 2, 0];
      return at.map(v => r(v * k)); }
    if (P.kind === 'console') { const sw = Math.min(w * .56, h * .8 * 16 / 9), side = (w / 2 + sw / 2 + .004) / 2, z = d / 2 + .002;
      const at = { screen: [0, h / 2, z], pad: [-side, h * .64, z], buttons: [side, h * .64, z], sticks: [0, h * .3, z], shoulder: [w / 2 - h * .45, h, -d * .1], back: [0, h / 2, -d / 2] }[name] || [0, h / 2, 0];
      return at.map(r); }
    return [0, h / 2, 0];
  }
  // how wide and tall it looks from the front: a phone open is twice as wide
  const faceSize = (P, t = 0) => { const [w, h] = prodSize(P); return P.kind === 'phone' ? [w * (2 - foldAt(P, t)), h] : [w, h]; };
  const BUILD = {
    perfume(P, g, [w, h, d]) {
      const hb = h * .7, t = Math.min(.01, d / 5), m = body(P);
      g.add(mesh(once(`pbody|${w}|${hb}|${d}`, () => new T.RoundedBoxGeometry(w, hb, d, 6, Math.min(.012, d / 4)).translate(0, hb / 2, 0)), m));
      const liq = val(P, 'liquid'), fill = clamp(num(val(P, 'fill'), 0), 0, 100) / 100;
      if (liq && liq !== 'none' && fill > 0) { const lh = (hb - t * 3) * fill;
        g.add(mesh(once(`pliq|${w}|${d}|${lh}`, () => new T.RoundedBoxGeometry(w - t * 2.4, lh, d - t * 2.4, 4, Math.min(.008, d / 6)).translate(0, t * 1.8 + lh / 2, 0)), World.finish('liquid', liq))); }
      const neck = mesh(once(`pneck|${w}`, () => new T.CylinderGeometry(.011, .011, .016, 32).translate(0, .008, 0)), m); neck.position.y = hb; g.add(neck);
      const collar = mesh(once('pcollar', () => new T.CylinderGeometry(.016, .016, .01, 48).translate(0, .005, 0)), capMat(P)); collar.position.y = hb + .012; g.add(collar);
      const ch = h - hb - .022, cap = mesh(once(`pcap|${w}|${ch}|${d}`, () => new T.RoundedBoxGeometry(w * .5, ch, d * .72, 4, Math.min(.006, ch / 4)).translate(0, ch / 2, 0)), capMat(P));
      cap.position.y = hb + .022; g.add(cap);
      const text = val(P, 'text');
      if (text) { const lw = w * .74, lh = hb * .42, paper = val(P, 'paper'), tex = labelTexture(text, val(P, 'ink'), paper, P.font, lw / lh, .84);
        const l = mesh(once(`plane|${lw}|${lh}`, () => new T.PlaneGeometry(lw, lh)), labelMat(tex, paper ? 'paper' : 'gloss', !paper), false); l.position.set(0, hb * .48, d / 2 + .0008); g.add(l); }
    },
    wine(P, g, [w, h]) {
      const R = w / 2, prof = bottleProfile(R, h, { body: .58, shoulder: .74, neck: .36, top: .985 });
      prof.push([R * .4, h * .99], [R * .4, h], [0, h]);
      g.add(mesh(lathe(`wine|${R}|${h}`, prof), body(P))); liquidIn(g, P, prof, h, h * .72);
      // the foil over the cork
      g.add(mesh(lathe(`foil|${R}|${h}`, [[0, h * .86], [R * .38, h * .86], [R * .38, h * .995], [R * .41, h * 1.002], [0, h * 1.002]], 64), capMat(P)));
      labelOn(g, P, R * 1.006, h * .14, h * .44);
    },
    dropper(P, g, [w, h]) {
      const R = w / 2, prof = bottleProfile(R, h, { body: .52, shoulder: .62, neck: .5, top: .67 });
      prof.push([0, h * .67]); g.add(mesh(lathe(`drop|${R}|${h}`, prof), body(P))); liquidIn(g, P, prof, h, h * .56);
      g.add(mesh(lathe(`dcollar|${R}|${h}`, [[0, h * .64], [R * .62, h * .64], [R * .64, h * .655], [R * .64, h * .77], [R * .5, h * .78], [0, h * .78]], 64), World.finish('aluminium', '#d8d8d8')));
      const bulb = mesh(once(`bulb|${R}|${h}`, () => new T.CapsuleGeometry(R * .42, h * .14, 8, 32).translate(0, h * .78 + R * .42 + h * .07, 0)), capMat(P)); g.add(bulb);
      labelOn(g, P, R * 1.006, h * .1, h * .46);
    },
    jar(P, g, [w, h]) {
      const R = w / 2, hb = h * .66, e = Math.min(.01, R / 4), p = [[0, 0], [R - e, 0]];
      for (let i = 1; i <= 8; i++) { const a = i / 8 * Math.PI / 2; p.push([R - e + e * Math.sin(a), e - e * Math.cos(a)]); }
      p.push([R, hb], [R * .9, hb], [R * .9, hb + .006], [0, hb + .006]);
      g.add(mesh(lathe(`jar|${R}|${h}`, p), body(P)));
      const lid = [[0, hb - .002], [R * 1.01, hb - .002]], le = Math.min(.008, (h - hb) / 3);
      lid.push([R * 1.01, h - le]); for (let i = 1; i <= 8; i++) { const a = i / 8 * Math.PI / 2; lid.push([R * 1.01 - le + le * Math.cos(a), h - le + le * Math.sin(a)]); } lid.push([0, h]);
      g.add(mesh(lathe(`lid|${R}|${h}`, lid), capMat(P)));
      labelOn(g, P, R * 1.004, hb * .18, hb * .86, .26);
    },
    can(P, g, [w, h]) {
      const R = w / 2, p = [[0, h * .012], [R * .7, 0], [R * .86, .002], [R, h * .06], [R, h * .9], [R * .82, h * .975], [R * .84, h * .985], [R * .84, h], [R * .78, h], [R * .76, h * .99], [0, h * .99]];
      g.add(mesh(lathe(`can|${R}|${h}`, p), capMat(P)));
      // the print round the can is its body, in its colour, with the name on it
      const tex = labelTexture(val(P, 'text'), val(P, 'ink'), val(P, 'color'), P.font, (Math.PI * 2 * R) / (h * .84), .32);
      const m = labelMats.get('can|' + tex.uuid) || new T.MeshPhysicalMaterial({ map: tex, metalness: .65, roughness: .3, clearcoat: .6, clearcoatRoughness: .1 });
      labelMats.set('can|' + tex.uuid, m); g.add(mesh(band(R * 1.002, h * .065, h * .895), m));
      const tab = mesh(once(`tab|${R}`, () => new T.RoundedBoxGeometry(R * .55, .002, R * .32, 2, .0009)), capMat(P)); tab.position.set(0, h * .992, -R * .15); g.add(tab);
    },
    tube(P, g, [w, h]) {
      const R = w / 2, ch = h * .14, sh = h * .2;
      g.add(mesh(once(`tcap|${R}|${ch}`, () => new T.CylinderGeometry(R * .82, R * .82, ch, 48).translate(0, ch / 2, 0)), capMat(P)));
      g.add(mesh(lathe(`tsh|${R}|${h}`, [[0, ch], [R * .5, ch], [R * .55, ch + .003], [R, sh], [0, sh]], 64), body(P)));
      // the body: round at the shoulder, pressed flat and crimped at the top
      const geo = once(`tbody|${R}|${h}`, () => { const len = h - sh, c = new T.CylinderGeometry(R, R, len, 64, 24, true, -Math.PI, Math.PI * 2).translate(0, sh + len / 2, 0), p = c.attributes.position;
        for (let i = 0; i < p.count; i++) { const u = (p.getY(i) - sh) / len, f = u < .25 ? 0 : (u - .25) / .75, e = f * f * (3 - 2 * f);
          p.setZ(i, p.getZ(i) * (1 - e * .93)); p.setX(i, p.getX(i) * (1 + e * .28)); }
        c.computeVertexNormals(); return c; });
      const tex = labelTexture(val(P, 'text'), val(P, 'ink'), val(P, 'color'), P.font, (Math.PI * 2 * R) / (h - sh), .3);
      const F = World.FINISH_LOOKS[val(P, 'finish')] || {}, key = 'tube|' + tex.uuid + '|' + val(P, 'finish');
      if (!labelMats.has(key)) labelMats.set(key, new T.MeshPhysicalMaterial({ map: tex, roughness: F.roughness ?? .6, metalness: F.metalness ?? 0, clearcoat: F.clearcoat || 0, side: T.DoubleSide }));
      g.add(mesh(geo, labelMats.get(key)));
      const crimp = mesh(once(`crimp|${R}|${h}`, () => new T.BoxGeometry(R * 2.6, h * .05, R * .16).translate(0, h - h * .025, 0)), labelMats.get(key)); g.add(crimp);
    },
    pump(P, g, [w, h]) {
      const R = w / 2, prof = bottleProfile(R, h, { body: .62, shoulder: .72, neck: .5, top: .76 });
      prof.push([0, h * .76]); g.add(mesh(lathe(`pump|${R}|${h}`, prof), body(P))); liquidIn(g, P, prof, h, h * .66);
      const cm = capMat(P);
      g.add(mesh(once(`pcol|${R}|${h}`, () => new T.CylinderGeometry(R * .56, R * .58, h * .07, 48).translate(0, h * .73 + h * .035, 0)), cm));
      g.add(mesh(once(`pstem|${R}|${h}`, () => new T.CylinderGeometry(R * .14, R * .14, h * .07, 24).translate(0, h * .8 + h * .035, 0)), cm));
      g.add(mesh(once(`phead|${R}|${h}`, () => new T.RoundedBoxGeometry(R * 1.1, h * .065, R * .9, 4, Math.min(.006, R * .2)).translate(0, h * .87 + h * .0325, 0)), cm));
      g.add(mesh(once(`pspout|${R}|${h}`, () => new T.CylinderGeometry(R * .11, R * .11, R * 1.1, 16).rotateZ(Math.PI / 2).translate(R * .9, h * .905, 0)), cm));
      labelOn(g, P, R * 1.006, h * .12, h * .5);
    },
    device(P, g, [w, h, d], t = 0) {
      const x = clamp(num(World.keyed(P, 'xray', t, P.xray), 0), 0, 1), see = Math.round(x * 20) / 20, acc = val(P, 'cap'), accM = capMat(P);
      const shell = fade(body(P), see), r = Math.min(.009, d * .4);
      g.add(mesh(once(`dev|${w}|${h}|${d}|${r}`, () => new T.RoundedBoxGeometry(w, h, d, 6, r).translate(0, h / 2, 0)), shell, !see));
      // the screen: a black bezel, the picture lit from within
      const sw = w * .78, sh = Math.min(h * .4, sw * .9), sy = h * .69, front = d / 2;
      const bez = mesh(once(`devbez|${w}|${h}`, () => new T.RoundedBoxGeometry(w * .86, sh + w * .1, .002, 3, .003)), fade(World.finish('plastic', '#08080a'), see), false); bez.position.set(0, sy, front); g.add(bez);
      const scr = mesh(once(`plane|${sw}|${sh}`, () => new T.PlaneGeometry(sw, sh)), screenMat(screenAt(P, t), val(P, 'ink'), val(P, 'paper'), sw / sh, see), false);
      scr.position.set(0, sy, front + .0012); g.add(scr);
      // the dial: a ring in the accent colour round a button, and two buttons under it
      const ring = mesh(once(`devring|${w}`, () => new T.TorusGeometry(w * .2, w * .035, 16, 64)), fade(accM, see)); ring.position.set(0, h * .29, front + .0006); g.add(ring);
      const mid = mesh(once(`devmid|${w}`, () => new T.CylinderGeometry(w * .11, w * .115, .003, 48).rotateX(Math.PI / 2)), fade(World.finish('plastic', '#2a2b2f'), see)); mid.position.set(0, h * .29, front + .0012); g.add(mid);
      for (const [i, sx] of [-1, 1].entries()) { const b = mesh(once(`devbtn|${w}`, () => new T.CylinderGeometry(w * .075, w * .08, .003, 32).rotateX(Math.PI / 2)), fade(i ? accM : World.finish('plastic', '#3a3b40'), see));
        b.position.set(sx * w * .27, h * .1, front + .001); g.add(b); }
      // the status light, the ports on top, a stripe down each side, and an aerial if it has one
      const led = mesh(once('devled', () => new T.SphereGeometry(.0016, 12, 8)), World.finish('glow', acc, 2.5), false); led.position.set(w * .36, h * .93, front + .0004); g.add(led);
      for (const px of [-w * .2, w * .12]) { const p = mesh(once(`devport|${w}`, () => new T.RoundedBoxGeometry(w * .16, .003, d * .32, 2, .0012)), fade(World.finish('rubber', '#050505'), see), false); p.position.set(px, h + .0004, 0); g.add(p); }
      for (const sx of [-1, 1]) { const s = mesh(once(`devside|${h}|${d}`, () => new T.BoxGeometry(.0008, h * .56, d * .28)), fade(accM, see), false); s.position.set(sx * (w / 2 + .0002), h * .5, 0); g.add(s); }
      if (P.antenna === true || P.antenna === 'true') {
        const a = mesh(once(`devant|${w}`, () => new T.CylinderGeometry(.0034, .0042, .055, 24).translate(0, .0275, 0)), fade(World.finish('rubber', '#141416'), see)); a.position.set(w * .3, h, -d * .1); g.add(a);
        const band = mesh(once(`devantb|${w}`, () => new T.CylinderGeometry(.0044, .0044, .004, 24)), fade(accM, see)); band.position.set(w * .3, h + .006, -d * .1); g.add(band);
      }
      if (see > 0) insides(P, g, [w, h, d], see, acc);
    },
    phone(P, g, [w, h, th], t = 0) {
      const f = foldAt(P, t), lit = Math.round(clamp(num(World.keyed(P, 'lit', t, P.lit), 1), 0, 1) * 20) / 20, R = Math.min(.012, w * .2, h * .2);
      const frame = capMat(P), back = World.finish(val(P, 'finish'), val(P, 'color')), black = World.finish('paint', '#030304');
      const a = -f * Math.PI, s = (1 - Math.cos(a)) / 2, root = new T.Group();
      // the halves: the left stays, the right turns on the hinge at x 0, in front, and comes over onto the left
      root.position.set(w / 2 * s, 0, th / 2 * (1 - s)); g.add(root);
      const right = new T.Group(); right.rotation.y = a; root.add(right);
      const bev = .0007;
      for (const side of [-1, 1]) {
        const into = side < 0 ? root : right;
        into.add(mesh(once(`phalf|${w}|${h}|${th}|${R}|${side}`, () => { const sh = halfShape(w, h, R, side, bev);
          const geo = new T.ExtrudeGeometry(sh, { depth: Math.max(.0004, th - bev * 2), bevelEnabled: true, bevelSize: bev, bevelThickness: bev, bevelSegments: 3, curveSegments: 10 });
          geo.translate(0, 0, -th + bev); geo.computeVertexNormals(); return geo; }), frame));
        // the front: black glass edge to edge, and the screen in it, one picture across both halves
        const front = mesh(once(`pfront|${w}|${h}|${R}|${side}`, () => flatShape(halfShape(w, h, R, side, .0005), 1)), black, false); front.position.z = .00005; into.add(front);
        const scr = mesh(once(`pscr|${w}|${h}|${R}|${side}`, () => flatShape(halfShape(w, h, R, side, .0021), 1, (x, y) => [(x + w) / (2 * w), y / h])), phoneScreen(P, t, 'inner', 2 * w / h, lit), false);
        scr.position.z = .0001; into.add(scr);
        const gl = mesh(once(`pglass|${w}|${h}|${R}|${side}`, () => flatShape(halfShape(w, h, R, side, .0005), 1)), glassOver(), false); gl.position.z = .00016; into.add(gl);
        // the back: frosted glass on the left with the cameras, the outside screen on the right
        if (side < 0) {
          const bk = mesh(once(`pback|${w}|${h}|${R}`, () => flatShape(halfShape(w, h, R, -1, .0006), -1)), back); bk.position.z = -th - .00005; into.add(bk);
          cameras(P, into, w, h, th);
        } else {
          const bk = mesh(once(`pcov|${w}|${h}|${R}`, () => flatShape(halfShape(w, h, R, 1, .0006), -1)), black, false); bk.position.z = -th - .00005; into.add(bk);
          const cs = mesh(once(`pcovs|${w}|${h}|${R}`, () => flatShape(halfShape(w, h, R, 1, .0022), -1, (x, y) => [1 - x / w, y / h])), phoneScreen(P, t, 'cover', w / h, lit), false); cs.position.z = -th - .0001; into.add(cs);
          const cg = mesh(once(`pcovg|${w}|${h}|${R}`, () => flatShape(halfShape(w, h, R, 1, .0006), -1)), glassOver(), false); cg.position.z = -th - .00016; into.add(cg);
        }
      }
      // the hinge's spine, turning half as far as the right half, so it shows round the fold edge once it is shut
      const spine = mesh(once(`pspine|${h}|${th}`, () => new T.CylinderGeometry(th * .985, th * .985, h - R * 1.2, 40, 1, false, Math.PI / 2, Math.PI).translate(0, h / 2, 0)), frame);
      spine.rotation.y = a / 2; root.add(spine);
      // the buttons: two for the volume on the left's edge, one on the right's
      for (const [y, len] of [[h * .74, .011], [h * .64, .011]]) { const b = mesh(once(`pbtn|${len}|${th}`, () => new T.CapsuleGeometry(Math.min(.0011, th * .25), len, 4, 12)), frame);
        b.position.set(-w - .00025, y, -th / 2); root.add(b); }
      const pw = mesh(once(`pbtn|.016|${th}`, () => new T.CapsuleGeometry(Math.min(.0011, th * .25), .016, 4, 12)), frame); pw.position.set(w + .00025, h * .76, -th / 2); right.add(pw);
    },
    handset(P, g, [w, h, d], t = 0) {
      const th = d, R = Math.min(.011, w * .17), lit = Math.round(clamp(num(World.keyed(P, 'lit', t, P.lit), 1), 0, 1) * 20) / 20, bev = .0008, frame = capMat(P);
      const root = new T.Group(); root.position.z = th / 2; g.add(root);
      root.add(mesh(once(`hbody|${w}|${h}|${th}|${R}`, () => { const geo = new T.ExtrudeGeometry(roundRect(w, h, R, bev), { depth: Math.max(.0004, th - bev * 2), bevelEnabled: true, bevelSize: bev, bevelThickness: bev, bevelSegments: 4, curveSegments: 12 });
        geo.translate(0, 0, -th + bev); geo.computeVertexNormals(); return geo; }), frame));
      const front = mesh(once(`hfront|${w}|${h}|${R}`, () => flatShape(roundRect(w, h, R, .0005), 1)), World.finish('paint', '#030304'), false); front.position.z = .00005; root.add(front);
      const scr = mesh(once(`hscr|${w}|${h}|${R}`, () => flatShape(roundRect(w, h, R, .0022), 1, (x, y) => [x / w + .5, y / h])), phoneScreen(P, t, 'cover', w / h, lit), false); scr.position.z = .0001; root.add(scr);
      const gl = mesh(once(`hglass|${w}|${h}|${R}`, () => flatShape(roundRect(w, h, R, .0005), 1)), glassOver(), false); gl.position.z = .00016; root.add(gl);
      const bk = mesh(once(`hback|${w}|${h}|${R}`, () => flatShape(roundRect(w, h, R, .0006), -1)), World.finish(val(P, 'finish'), val(P, 'color'))); bk.position.z = -th - .00005; root.add(bk);
      cameras(P, root, w, h, th, -w / 2);
      for (const [x, y, len] of [[-w / 2, h * .74, .011], [-w / 2, h * .65, .011], [w / 2, h * .7, .018]]) { const b = mesh(once(`pbtn|${len}|${th}`, () => new T.CapsuleGeometry(Math.min(.0011, th * .25), len, 4, 12)), frame);
        b.position.set(x + Math.sign(x) * .0003, y, -th / 2); root.add(b); }
    },
    console(P, g, [w, h, d], t = 0) {
      const lit = Math.round(clamp(num(World.keyed(P, 'lit', t, P.lit), 1), 0, 1) * 20) / 20, shell = body(P), keys = capMat(P), dark = World.finish('plastic', '#0b0b0d');
      // the body: a stadium, rounded all over, standing on its long edge, its face to +z
      const r = h / 2, root = new T.Group(); root.position.y = h / 2; g.add(root);
      root.add(mesh(once(`cbody|${w}|${h}|${d}`, () => { const s = new T.Shape(), x = w / 2 - r;
        s.moveTo(-x, -r); s.lineTo(x, -r); s.absarc(x, 0, r, -Math.PI / 2, Math.PI / 2, false); s.lineTo(-x, r); s.absarc(-x, 0, r, Math.PI / 2, Math.PI * 1.5, false);
        const b = Math.min(.004, d * .3), geo = new T.ExtrudeGeometry(s, { depth: d - b * 2, bevelEnabled: true, bevelSize: b * .8, bevelThickness: b, bevelSegments: 5, curveSegments: 32 });
        geo.translate(0, 0, -d / 2 + b); geo.computeVertexNormals(); return geo; }), shell));
      const fz = d / 2 + .0002, sw = Math.min(w * .56, h * .8 * 16 / 9), sh = sw * 9 / 16;
      const bez = mesh(once(`cbez|${sw}|${sh}`, () => flatShape(roundRect(sw + .008, sh + .008, .004), 1)), World.finish('paint', '#050506'), false); bez.position.set(0, -sh / 2 - .004, fz); root.add(bez);
      const scr = mesh(once(`cscr|${sw}|${sh}`, () => flatShape(roundRect(sw, sh, .0015), 1, (x, y) => [x / sw + .5, y / sh])), phoneScreen(P, t, 'cover', sw / sh, lit), false); scr.position.set(0, -sh / 2, fz + .0001); root.add(scr);
      const gl = mesh(once(`cglass|${sw}|${sh}`, () => flatShape(roundRect(sw + .008, sh + .008, .004), 1)), glassOver(), false); gl.position.set(0, -sh / 2 - .004, fz + .00016); root.add(gl);
      const side = (w / 2 + sw / 2 + .004) / 2;
      // the cross pad on the left, a stick under it; four buttons on the right, a stick under them
      const arm = mesh(once('cpad', () => { const a = new T.BoxGeometry(.0072, .022, .003), b = new T.BoxGeometry(.022, .0072, .003); return T.BufferGeometryUtils.mergeGeometries([a, b]); }), keys); arm.position.set(-side, h * .14, fz + .0012); root.add(arm);
      for (const sx of [-1, 1]) {
        const base = mesh(once('cstickb', () => new T.CylinderGeometry(.0085, .0085, .002, 40).rotateX(Math.PI / 2)), dark); base.position.set(sx * side, -h * .2, fz + .0008); root.add(base);
        const top = mesh(once('cstick', () => new T.CylinderGeometry(.0068, .0062, .004, 40).rotateX(Math.PI / 2)), keys); top.position.set(sx * side, -h * .2, fz + .003); root.add(top);
      }
      for (const [dx, dy] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) { const k = mesh(once('cbtn', () => new T.CylinderGeometry(.0042, .0044, .0028, 32).rotateX(Math.PI / 2)), keys);
        k.position.set(side + dx * .0105, h * .14 + dy * .0105, fz + .0012); root.add(k); }
      // shoulder buttons, two small ones under the screen and a speaker grille either side of them
      for (const sx of [-1, 1]) { const sb = mesh(once(`cshoulder|${w}`, () => new T.CapsuleGeometry(.003, .028, 6, 16).rotateZ(Math.PI / 2)), keys); sb.position.set(sx * (w / 2 - r * .9), h / 2 - .001, -d * .1); sb.rotation.z = sx * .18; root.add(sb);
        const sm = mesh(once('csmall', () => new T.CapsuleGeometry(.0013, .005, 4, 12).rotateZ(Math.PI / 2)), dark); sm.position.set(sx * .012, -h * .44, fz + .0006); root.add(sm);
        for (let i = 0; i < 6; i++) { const hole = mesh(once('chole', () => new T.CircleGeometry(.0006, 12)), World.finish('rubber', '#020202'), false); hole.position.set(sx * (sw / 2 + .006), -h * .36 + i * .0022, fz + .0001); root.add(hole); } }
    },
    robot(P, g, [w], t = 0) {
      // drawn in millimetres at its real size (7.2 cm across its base), scaled to the width asked for
      const k = w / .072, root = new T.Group(); root.scale.setScalar(.001 * k); g.add(root);
      const lit = Math.round(clamp(num(World.keyed(P, 'lit', t, P.lit), 1), 0, 1) * 20) / 20;
      const glow = Math.round(clamp(num(World.keyed(P, 'glow', t, P.glow), .3), 0, 1) * 20) / 20;
      const pan = num(World.keyed(P, 'pan', t, P.pan), 0), tilt = num(World.keyed(P, 'tilt', t, P.tilt), 0);
      const gz = World.keyed(P, 'gaze', t, P.gaze || [0, 0]), gaze = [clamp(num(gz?.[0], 0), -1, 1), clamp(num(gz?.[1], 0), -1, 1)];
      const pose = robotPose(screenAt(P, t), t, gaze);
      const shell = body(P), turret = World.finish('plastic', '#a4a5a8'), dark = World.finish('rubber', '#3b3c40'), hole = World.finish('rubber', '#050505');
      // the base: two dark halves, chamfered, split down the middle; a screw in each outer corner
      for (const side of [-1, 1]) {
        const a = 36, b = 27, c = 9, x0 = side * .9, x1 = side * a, sh = new T.Shape();
        const pts = [[x0, -b], [x1 - side * c, -b], [x1, -b + c], [x1, b - c], [x1 - side * c, b], [x0, b]];
        sh.moveTo(...pts[0]); for (const p of pts.slice(1)) sh.lineTo(...p);
        const m = mesh(once(`rbase|${side}`, () => new T.ExtrudeGeometry(sh, { depth: 6, bevelEnabled: true, bevelSize: 1, bevelThickness: 1, bevelSegments: 3 }).rotateX(-Math.PI / 2).translate(0, 1, 0)), dark);
        root.add(m);
        for (const z of [-17, 17]) { const sc = mesh(once('rscrew', () => new T.CylinderGeometry(2.1, 2.1, 1, 24)), World.finish('steel', '#c9ccd0')); sc.position.set(side * 29, 8.4, z); root.add(sc); }
      }
      const panG = new T.Group(); panG.position.y = 9; panG.rotation.y = pan * Math.PI / 180; root.add(panG);
      const disc = mesh(once('rdisc', () => new T.CylinderGeometry(22, 23, 3, 64).translate(0, 1.5, 0)), turret); panG.add(disc);
      const tur = mesh(once('rturret', () => new T.CylinderGeometry(16.5, 17.5, 11, 64).translate(0, 8.5, 0)), turret); panG.add(tur);
      const tiltG = new T.Group(); tiltG.position.y = 20; tiltG.rotation.x = -tilt * Math.PI / 180; panG.add(tiltG);
      const head = new T.Group(); head.position.y = 22; tiltG.add(head);
      head.add(mesh(once('rhead', () => new T.RoundedBoxGeometry(54, 54, 56, 6, 7)), shell));
      const ink = mesh(once('rink', () => flatShape(roundRect(50.4, 50.4, 6.4), 1)), World.finish('paint', '#040405'), false); ink.position.set(0, -25.2, 28.15); head.add(ink);
      const scr = mesh(once('rscreen', () => new T.PlaneGeometry(40.8, 30.6)), robotScreen(P, pose, lit), false); scr.position.set(0, 5.5, 28.25); head.add(scr);
      const gl = mesh(once('rglass', () => flatShape(roundRect(50.4, 50.4, 6.4), 1)), glassOver(), false); gl.position.set(0, -25.2, 28.4); head.add(gl);
      const lens = mesh(once('rlens', () => new T.CircleGeometry(2.2, 32)), World.finish('lens', '#0d141a'), false); lens.position.set(-3, -15.5, 28.3); head.add(lens);
      // its lights: a frosted pipe along each top edge, lit in the cap colour as far as "glow"
      const lightM = once(`rlight|${val(P, 'cap')}|${glow}`, () => new T.MeshPhysicalMaterial({ color: 0xf3f2ee, roughness: .4, emissive: lin(val(P, 'cap')), emissiveIntensity: glow * 2.2 }));
      for (const side of [-1, 1]) {
        const p = mesh(once(`rpipe|${side}`, () => new T.CylinderGeometry(7.4, 7.4, 48, 16, 1, true, side > 0 ? Math.PI * .05 : Math.PI * .55, Math.PI * .4).rotateX(Math.PI / 2)), lightM, false);
        p.position.set(side * 18.9, 18.9, 0); head.add(p);
      }
      for (const x of [-9, 9]) { const mic = mesh(once('rmic', () => new T.CircleGeometry(.45, 12).rotateX(-Math.PI / 2)), hole, false); mic.position.set(x, 27.05, 21); head.add(mic); }
      // Photoreal: the native renderer builds the robot again from these, part by part, in place of this one
      g.userData.nativeBuild = 'robot';
      g.userData.nativeParams = JSON.stringify({ shell: val(P, 'color'), lights: val(P, 'cap'), eyes: val(P, 'ink'), paper: val(P, 'paper'), pan, tilt, glow, screenOn: lit, face: pose, scale: k });
    },
    box(P, g, [w, h, d]) {
      const m = body(P); g.add(mesh(once(`pack|${w}|${h}|${d}`, () => new T.RoundedBoxGeometry(w, h, d, 2, Math.min(.0015, w / 20)).translate(0, h / 2, 0)), m));
      const text = val(P, 'text'); if (!text) return;
      const tex = labelTexture(text, val(P, 'ink'), '', P.font, w / h, .8), l = mesh(once(`plane|${w}|${h}`, () => new T.PlaneGeometry(w, h)), labelMat(tex, 'gloss', true), false);
      l.position.set(0, h / 2, d / 2 + .0006); g.add(l);
    },
  };
  World.custom.product = (P, t = 0) => {
    const kind = KINDS[P.kind] ? P.kind : 'perfume', g = new T.Group();
    BUILD[kind](P, g, prodSize({ ...P, kind }), t);
    return out(g);
  };
  const heightOf = P => P.type === 'product' ? prodSize(P)[1] : P.type === 'podium' ? podSize(P)[1] : num(P.size?.[1], .2);

  // ----- lighting setups: the lights for a look, aimed at the product -----
  // az: degrees round from the camera's side of the product (0 in front, + to the right as the camera sees it),
  // el: degrees up, d: metres away, size in metres, power in %. Rims stay far enough to the side (135 or so, not
  // straight behind) that a camera in front, up to a 50 mm lens, does not see them.
  const RIGS = {
    soft: { label: 'Soft: key, fill and rim', lights: [
      { name: 'Key', az: -45, el: 30, d: 1.3, shape: 'rect', size: [1.1, 1.3], power: 100 },
      { name: 'Fill', az: 55, el: 12, d: 1.5, shape: 'rect', size: [1, 1], power: 32 },
      { name: 'Rim', az: 135, el: 32, d: 1.2, shape: 'strip', size: [.35, 1.5], power: 90 }] },
    beauty: { label: 'Beauty: big top light, low fill and two rims', lights: [
      { name: 'Top', az: 0, el: 48, d: 1.2, shape: 'octa', size: [1.2, 1.2], power: 100 },
      { name: 'Low fill', az: 0, el: 3, d: 2.4, shape: 'strip', size: [1.4, .32], power: 42 },
      { name: 'Rim left', az: -135, el: 24, d: 1.1, shape: 'strip', size: [.3, 1.4], power: 60 },
      { name: 'Rim right', az: 135, el: 24, d: 1.1, shape: 'strip', size: [.3, 1.4], power: 60 }] },
    strips: { label: 'Strips: long highlights down glass and metal', lights: [
      { name: 'Left strip', az: -105, el: 6, d: .9, shape: 'strip', size: [.28, 1.8], power: 95 },
      { name: 'Right strip', az: 105, el: 6, d: .9, shape: 'strip', size: [.28, 1.8], power: 95 },
      { name: 'Top', az: 0, el: 78, d: 1.3, shape: 'rect', size: [1, 1], power: 35 },
      { name: 'Front', az: 0, el: 8, d: 1.8, shape: 'rect', size: [1, .8], power: 12 }] },
    top: { label: 'Overhead: one big soft light from above', lights: [
      { name: 'Overhead', az: 0, el: 84, d: 1.3, shape: 'rect', size: [1.6, 1.6], power: 100 },
      { name: 'Front fill', az: 0, el: 14, d: 1.8, shape: 'rect', size: [1.2, .8], power: 22 }] },
    dramatic: { label: 'Dramatic: one hard side light and a rim', lights: [
      { name: 'Key', az: -75, el: 22, d: 1.2, shape: 'rect', size: [.45, .55], power: 125 },
      { name: 'Rim', az: 140, el: 26, d: 1.1, shape: 'strip', size: [.25, 1.4], power: 115 }] },
    rim: { label: 'Rim: two strips edging it from behind, a low key, for a dark product on black', lights: [
      { name: 'Rim left', az: -118, el: 16, d: 1, shape: 'strip', size: [.25, 1.6], power: 140 },
      { name: 'Rim right', az: 118, el: 16, d: 1, shape: 'strip', size: [.25, 1.6], power: 140 },
      { name: 'Top', az: 0, el: 74, d: 1.2, shape: 'rect', size: [.9, .9], power: 34 },
      { name: 'Key', az: -38, el: 22, d: 1.4, shape: 'rect', size: [.6, .8], power: 48 }] },
    window: { label: 'Window: big soft daylight from the side', lights: [
      { name: 'Window', az: -80, el: 18, d: 1.6, shape: 'rect', size: [1.8, 2.2], power: 115, color: '#fff1e0' },
      { name: 'Bounce', az: 75, el: 4, d: 1.4, shape: 'rect', size: [1.2, 1.4], power: 18, color: '#ffe6cc' }] },
  };
  const RIG_LIST = Object.entries(RIGS).map(([k, v]) => [k, v.label]);
  function rigLights(name, aim = AIM, scale = 1, tint = '') {
    const R = RIGS[name] || RIGS.soft;
    return R.lights.map(l => { const a = deg(l.az), e = deg(l.el), d = l.d * scale;
      const at = [aim[0] + d * Math.sin(a) * Math.cos(e), aim[1] + d * Math.sin(e), aim[2] + d * Math.cos(a) * Math.cos(e)].map(v => Math.round(v * 1000) / 1000);
      return { type: 'softbox', name: l.name + ' light', shape: l.shape, at, aim: [...aim], size: l.size.map(v => Math.round(v * scale * 100) / 100), power: l.power, color: tint || l.color || '#ffffff' }; });
  }
  // the product a world is about: the first product prop, where it stands, and how big it is
  function subject(objects) {
    let found = null;
    const walk = (list, off) => { for (const P of Array.isArray(list) ? list : []) { if (found || !P) return;
      const at = World.placeOf(P, 0), here = [0, 1, 2].map(i => off[i] + num(at[i], 0));
      if (P.type === 'product') { found = { P, at: here }; return; }
      walk(P.children, here); } };
    walk(objects, [0, 0, 0]); return found;
  }
  function lightsFor(objects, name, tint) {
    const s = subject(objects), h = s ? heightOf(s.P) : .2, aim = s ? [s.at[0], s.at[1] + h * .5, s.at[2]] : AIM;
    return { type: 'group', name: 'Studio lights', rig: name, at: [0, 0, 0], children: rigLights(name, aim.map(v => Math.round(v * 1000) / 1000), clamp(h / .15, 1, 12) ** .6, tint) };
  }
  // put a lighting setup in a world, in place of the one it had (and of any loose softboxes)
  function light(L, name, tint) {
    if (!L || L.type !== 'world') throw new Error('pick a 3D world first');
    if (!RIGS[name]) throw new Error(`lights must be one of ${Object.keys(RIGS).join(', ')}`);
    const list = (L.p.objects ||= []);
    for (let i = list.length - 1; i >= 0; i--) if (list[i]?.rig || list[i]?.type === 'softbox') list.splice(i, 1);
    const G = lightsFor(list, name, tint); list.push(G); World.ensureIds(list);
    return G;
  }

  // ----- scenes to start from -----
  const cam = (id, at, look, aimY, lens, dof, keysAt) => ({ id, type: 'camera', name: 'Product camera', at, lookAt: look, aim: aimY, lens, dof, ...(keysAt ? { keys: { at: keysAt } } : {}) });
  const P0 = { sky: 'studio', sunEl: 70, sunAz: 150, sunPower: 12, clouds: 0, wind: 0, ground: 'none', fog: 0, dust: 0, eye: 1.6, heading: 0, pitch: 0, travel: 0,
    lens: 85, focus: 0, dof: 30, exposure: 0, bloom: 14, grain: 4, fringe: 0, ao: 40, streaks: 0, flare: 0, godrays: 0, letterbox: 'none', render: 'preview', style: 'natural' };
  World.PRESETS.packshot = { label: 'Packshot: white studio', hint: 'A perfume bottle on a turntable on a white cyc, soft key, fill and rim light, the camera easing in',
    p: { ...P0, bloom: 8, exposure: -.15 },
    objects: d => {
      const list = [{ type: 'cyc', name: 'Backdrop', at: [0, 0, -1.2], size: [6, 3, 5], color: '#f2f0ec' },
        { id: 'stand', type: 'podium', name: 'Turntable', kind: 'turntable', at: [0, 0, 0], size: [.22, .035, .22], color: '#ebe7e1', spin: [0, 360 / Math.max(6, d * 1.5), 0],
          children: [{ id: 'hero', type: 'product', kind: 'perfume', name: 'Perfume', at: [0, .046, 0] }] },
        cam('cam', [0, .15, 1.25], 'hero', .07, 85, 35, [{ t: 0, v: [.05, .16, 1.34], ease: 'sineInOut' }, { t: d, v: [-.03, .14, 1.1] }])];
      list.push(lightsFor(list, 'soft')); return list; } };
  World.PRESETS.luxury = { label: 'Luxury: dark with strips', hint: 'A gold-capped bottle on black steps against a near-black backdrop, two strip lights drawing long lines down the glass, a slow orbit',
    p: { ...P0, exposure: .35, bloom: 22, grain: 8, dof: 40, contrast: 112 },
    objects: d => {
      const list = [{ type: 'cyc', name: 'Backdrop', at: [0, 0, -1.4], size: [6, 3, 5], color: '#121214' },
        { type: 'podium', name: 'Steps', kind: 'steps', at: [0, 0, 0], finish: 'paint', color: '#0c0c0e',
          children: [{ id: 'hero', type: 'product', kind: 'perfume', name: 'Perfume', at: [0, .1, 0], color: '#f6efe2', liquid: '#c98a2b', text: 'OR NOIR\nExtrait de parfum', ink: '#e8c98a' }] },
        cam('cam', [0, .24, 1], 'hero', .075, 100, 45, [{ t: 0, v: [-.36, .22, .94], ease: 'sineInOut' }, { t: d / 2, v: [0, .25, 1.01], ease: 'sineInOut' }, { t: d, v: [.36, .22, .94] }])];
      list.push(lightsFor(list, 'strips', '#fff3e2')); return list; } };
  World.PRESETS.colorpop = { label: 'Colour pop: drinks can', hint: 'A can turning on a disc in front of an arch, all in one bold colour, soft light, the camera pushing in',
    p: { ...P0, bloom: 8, dof: 25 },
    objects: d => {
      const list = [{ type: 'cyc', name: 'Backdrop', at: [0, 0, -1.2], size: [6, 3, 5], color: '#ff8a5b' },
        { type: 'podium', name: 'Arch', kind: 'arch', at: [0, 0, -.3], size: [.32, .3, .04], color: '#ffc4a8' },
        { type: 'podium', name: 'Disc', kind: 'disc', at: [0, 0, 0], size: [.26, .05, .26], color: '#fff1e9', spin: [0, 360 / Math.max(6, d * 1.5), 0],
          children: [{ id: 'hero', type: 'product', kind: 'can', name: 'Can', at: [0, .05, 0], color: '#e8432f', text: 'FIZZ\nBlood orange' }] },
        cam('cam', [0, .13, 1.2], 'hero', .062, 85, 30, [{ t: 0, v: [0, .15, 1.4], ease: 'sineInOut' }, { t: d, v: [0, .12, 1.02] }])];
      list.push(lightsFor(list, 'soft')); return list; } };
  World.PRESETS.skincare = { label: 'Skincare set', hint: 'A jar, a dropper, a tube and a pump bottle on sage plinths, soft window light, the camera sliding past',
    p: { ...P0, bloom: 8, dof: 45, grain: 6 },
    objects: d => {
      const list = [{ type: 'cyc', name: 'Backdrop', at: [0, 0, -1.2], size: [6, 3, 5], color: '#cfd8c6' },
        { type: 'podium', name: 'Steps', kind: 'steps', at: [0, 0, 0], size: [.44, .1, .44], color: '#bccab5',
          children: [{ id: 'hero', type: 'product', kind: 'pump', name: 'Pump bottle', at: [0, .1, 0], color: '#f7f4ee', text: 'CALM\nBody lotion' }] },
        { type: 'podium', name: 'Cube', kind: 'cube', at: [-.27, 0, .06], size: [.14, .14, .14], color: '#dde4d6',
          children: [{ type: 'product', kind: 'dropper', name: 'Dropper', at: [0, .14, 0], text: 'CALM\nFace oil' }] },
        { type: 'product', kind: 'jar', name: 'Jar', at: [.25, 0, .09], color: '#f4f1ea', cap: '#b9c6b1', capFinish: 'plastic', text: 'CALM\nNight cream', ink: '#6b7a63' },
        { type: 'product', kind: 'tube', name: 'Tube', at: [.12, 0, .2], turn: [0, -18, 0], color: '#e9eee4', cap: '#9fb096', text: 'CALM\nCleanser', ink: '#566451' },
        cam('cam', [0, .3, 1.4], 'hero', .02, 50, 30, [{ t: 0, v: [-.24, .29, 1.42], ease: 'sineInOut' }, { t: d, v: [.24, .31, 1.36] }])];
      list.push(lightsFor(list, 'window')); return list; } };

  // ----- floating hero shot -----
  // A real articulated shot, not a video texture: the product is parented
  // below its centre, so pitch/yaw/roll all turn about its middle. The strip
  // lights are held still while the camera and product move, making a real
  // moving specular line instead of a fake graphic painted over the frame.
  const HERO_LOOKS = {
    midnight: { label: 'Midnight', backdrop: '#11151c', rig: 'rim', tint: '#e5edff', exposure: .12 },
    daylight: { label: 'Daylight', backdrop: '#dbe0e5', rig: 'soft', tint: '#ffffff', exposure: -.18 },
    warm: { label: 'Warm metal', backdrop: '#211b18', rig: 'strips', tint: '#fff0d6', exposure: .08 },
  };
  const HERO_MOTION = {
    twist: { label: 'Float and settle', turns: [[-12, -105, -14], [-7, -48, 9], [8, 36, -8], [0, 0, 0], [0, 0, 0]] },
    turn: { label: 'Full turn and settle', turns: [[-9, -25, -8], [6, 65, 8], [10, 205, -8], [0, 360, 0], [0, 360, 0]] },
  };
  const heroNumber = (value, fallback, min, max, field) => {
    if (value == null) return fallback;
    const n = +value;
    if (!Number.isFinite(n) || n < min || n > max) throw new Error(field + ' must be between ' + min + ' and ' + max);
    return n;
  };
  const heroColor = (value, field) => {
    if (typeof value !== 'string' || !/^#[0-9a-f]{6}$/i.test(value)) throw new Error(field + ' must be a six-digit hex colour');
    return value;
  };
  function heroSpec(a = {}, aspect = S.w / S.h) {
    const kind = a.product ?? 'handset', look = HERO_LOOKS[a.look ?? 'midnight'], motion = HERO_MOTION[a.motion ?? 'twist'];
    if (!Object.hasOwn(KINDS, kind)) throw new Error('Choose a supported product: ' + Object.keys(KINDS).join(', '));
    if (!look || !Object.hasOwn(HERO_LOOKS, a.look ?? 'midnight')) throw new Error('Choose Midnight, Daylight or Warm metal');
    if (!motion || !Object.hasOwn(HERO_MOTION, a.motion ?? 'twist')) throw new Error('Choose Float and settle or Full turn and settle');
    const d = heroNumber(a.duration, 6, 2, 20, 'Duration'), g = heroNumber(a.glare, 32, 0, 100, 'Glare');
    const lens = heroNumber(a.lens, 65, 35, 110, 'Lens');
    const item = { id: 'hero', type: 'product', kind, name: KINDS[kind].label };
    for (const k of ['color', 'cap', 'ink']) if (a[k] != null) item[k] = heroColor(a[k], k);
    if (a.paper != null) item.paper = a.paper === '' ? '' : heroColor(a.paper, 'Paper');
    for (const k of ['finish', 'capFinish']) if (a[k] != null) {
      if (!World.FINISHES.includes(a[k])) throw new Error(k + ': choose a studio material'); item[k] = a[k];
    }
    if (a.text != null) {
      if (typeof a.text !== 'string' || a.text.length > 240) throw new Error('Label or screen text must be at most 240 characters');
      item.text = a.text;
    }
    if (a.size != null) {
      if (!Array.isArray(a.size) || a.size.length < 2 || a.size.length > 3 || a.size.some(v => typeof v !== 'number' || !Number.isFinite(v) || v < .004 || v > .75))
        throw new Error('Size must be two or three numbers in metres (.004–.75)');
      item.size = [...a.size];
    }
    if (kind === 'handset') Object.assign(item, { color: item.color || '#aeb6c2', cap: item.cap || '#c5d0da',
      capFinish: item.capFinish || 'chrome', text: item.text ?? '08:24\nFIELD NOTES', paper: item.paper ?? '#213d55' });
    const [w, h, dep] = prodSize(item), width = kind === 'phone' ? w * 2 : w;
    // The diagonal gives headroom during a twist. In tall frames also allow
    // width, so a wide phone or console never clips its corners.
    const ext = Math.max(Math.hypot(width, h, dep), Math.hypot(width, dep) / clamp(aspect, .3, 1));
    const back = ext / .66 * lens / 24 + .035, lift = Math.max(.27, ext * 1.45);
    const phases = [0, .25, .56, .82, 1];
    const times = phases.map(f => +(f * d).toFixed(4));
    const keyList = (values, ps = times) => values.map((v, i) => ({ t: ps[i], v, ease: 'sineInOut' }));
    const pivot = { id: 'hero-pivot', type: 'group', name: 'Motion rig • rotate here', at: [0, lift, 0],
      keys: { turn: keyList(motion.turns.map(v => [...v])),
        at: keyList([[-ext * .04, lift - ext * .05, 0], [ext * .015, lift + ext * .04, 0], [0, lift, 0]], [0, d * .56, d * .82]) },
      children: [{ ...item, at: [0, -h / 2, 0] }] };
    const pos = (angle, distance, y) => [distance * Math.sin(deg(angle)), lift + y, distance * Math.cos(deg(angle))];
    // Hold on the final readable front for the last 18% of the shot.
    const travel = cam('hero-camera', pos(-9, back * 1.1, ext * .05), pivot.id, 0, lens, 12);
    travel.name = 'Hero camera • soft orbit'; travel.focusOn = pivot.id;
    travel.keys = { at: keyList([travel.at, pos(-14, back * 1.04, ext * .15), pos(8, back, ext * .065), pos(0, back * .96, 0), pos(0, back * .96, 0)]) };
    const list = [
      { id: 'hero-backdrop', type: 'cyc', name: 'Seamless studio', at: [0, 0, -ext * 3], size: [6, 3, 5], color: look.backdrop },
      pivot, travel,
    ];
    const rig = lightsFor(list, look.rig, look.tint);
    rig.id = 'hero-lights'; rig.name = 'Studio lights • reflected highlights';
    list.push(rig);
    const p = { ...P0, exposure: look.exposure, bloom: 4 + g * .38, streaks: g * .15, flare: 0, grain: 0, fringe: 0, ao: 12, dof: 12 };
    // Only a restrained bloom pulse around the wide turn, then a clean hold.
    // Streaks come from bright rendered pixels, not a simulated sun indoors.
    const keys = { bloom: [[0, p.bloom], [d * .56, p.bloom + g * .12], [d * .82, p.bloom], [d, p.bloom]] };
    return { p, objects: list, keys, duration: d, kind, motion: a.motion ?? 'twist', look: a.look ?? 'midnight' };
  }
  World.PRESETS.hero_float = { label: 'Hero reveal: floating product', hint: 'An editable product twists about its centre, glints in strip lights and settles into a clean hero frame',
    p: { ...P0, ...heroSpec({}, 16 / 9).p }, objects: d => heroSpec({ duration: clamp(d, 2, 20) }).objects,
    keys: d => heroSpec({ duration: clamp(d, 2, 20) }).keys };
  function heroShot(a = {}) {
    const spec = heroSpec(a), start = a.at == null ? 0 : heroNumber(a.at, 0, 0, S.dur, 'Start time');
    if (a.name != null && (typeof a.name !== 'string' || !a.name.trim() || a.name.length > 100)) throw new Error('Give the shot a name (1–100 characters)');
    // Validate everything before touching the composition. Add only a new
    // editable world and extend the end if necessary; never replace a project.
    const L = makeLayer('world', { ...NEW_LAYER.world(), ...spec.p, clock: 0, objects: World.ensureIds(spec.objects),
      shots: [{ t: 0, cam: 'hero-camera' }] }, a.name || KINDS[spec.kind].label + ' • Hero reveal');
    L.in = start; L.out = start + spec.duration; S.dur = Math.max(S.dur, L.out);
    for (const [prop, keys] of Object.entries(spec.keys)) for (const [t, v] of keys) setKey(L, prop, start + t, v, 'sineInOut');
    sel = L.id; time = start; refresh();
    status('Hero reveal added: open Edit scene to change the motion rig, camera, product or lighting');
    return { ok: true, id: L.id, product: 'hero', rig: 'hero-pivot', camera: 'hero-camera', lights: 'hero-lights',
      start, end: L.out, duration: spec.duration, look: spec.look, motion: spec.motion, message: 'Added an editable product hero shot' };
  }
  function heroDialog() {
    const wrap = document.createElement('div'); wrap.className = 'modal-wrap';
    wrap.innerHTML = `<div class="modal shorts hero-shot" role="dialog" aria-modal="true" aria-labelledby="hero-title">
      <h3 id="hero-title">Create a product hero shot</h3>
      <p class="formnote">A floating product, studio reflections and an eased camera. Each part stays editable in the 3D scene. The shot is added at the playhead; existing layers stay in your project.</p>
      <label class="shlab" for="hero-kind">Product</label><select class="mfield" id="hero-kind">${KIND_LIST.map(([k,l]) => `<option value="${k}"${k === 'handset' ? ' selected' : ''}>${l}</option>`).join('')}</select>
      <label class="shlab" for="hero-look">Studio look</label><select class="mfield" id="hero-look">${Object.entries(HERO_LOOKS).map(([k,l]) => `<option value="${k}">${l.label}</option>`).join('')}</select>
      <label class="shlab" for="hero-motion">Movement</label><select class="mfield" id="hero-motion">${Object.entries(HERO_MOTION).map(([k,l]) => `<option value="${k}">${l.label}</option>`).join('')}</select>
      <label class="shlab" for="hero-label">Label or screen (optional)</label><textarea class="mfield" id="hero-label" rows="2" maxlength="240" placeholder="Leave empty for the product’s original label"></textarea>
      <label class="shlab" for="hero-duration">Duration (seconds)</label><input class="mfield" id="hero-duration" type="number" min="2" max="20" step=".5" value="6">
      <label class="shlab" for="hero-glare">Highlight glow <output id="hero-glare-value">32%</output></label><input id="hero-glare" type="range" min="0" max="100" value="32">
      <p class="formnote" id="hero-note" role="status"></p>
      <div class="mbtns"><button class="btn" data-c>Cancel</button><button class="btn primary" data-make>Create shot</button></div></div>`;
    const $ = id => wrap.querySelector('#hero-' + id);
    $('glare').oninput = () => { $('glare-value').textContent = $('glare').value + '%'; };
    const close = () => { wrap.remove(); document.removeEventListener('keydown', cancel, true); };
    const cancel = e => { if (e.key === 'Escape' && wrap.isConnected) { e.stopImmediatePropagation(); close(); } };
    document.addEventListener('keydown', cancel, true); document.body.appendChild(wrap); $('kind').focus();
    wrap.addEventListener('click', e => {
      if (e.target === wrap || e.target.closest('[data-c]')) return close();
      if (!e.target.closest('[data-make]')) return;
      const label = $('label').value;
      try { heroShot({ product: $('kind').value, look: $('look').value, motion: $('motion').value, duration: +$('duration').value,
        glare: +$('glare').value, ...(label.trim() ? { text: label } : {}), at: Math.max(0, Math.min(S.dur, time)) }); close(); }
      catch (error) { $('note').textContent = error.message; }
    });
  }

  // ----- in the scene editor -----
  SceneEd.add('cyc', { type: 'cyc', size: [...CYC], color: '#efede8' }, 'Studio backdrop (cyc)');
  for (const [k, l] of SHAPES) SceneEd.add('softbox-' + k, { type: 'softbox', shape: k, power: 100, aim: [...AIM] }, `Soft light: ${l}`);
  for (const [k, l] of PODIUMS) SceneEd.add('podium-' + k, { type: 'podium', kind: k }, `Plinth: ${l}`);
  for (const [k, l] of KIND_LIST) SceneEd.add('product-' + k, { type: 'product', kind: k }, `Product: ${l}`);
  const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  const opt = (k, v, list) => `<select data-k="${k}">${list.map(([a, b]) => `<option value="${a}"${String(v ?? '') === a ? ' selected' : ''}>${b}</option>`).join('')}</select>`;
  const col = (k, v, label) => `<label class="f"><span>${label}</span><input type="color" data-k="${k}" value="${v}"></label>`;
  const nm = (k, v, step, label) => `<label class="f"><span>${label}</span><input type="number" step="${step}" data-k="${k}" value="${v}"></label>`;
  const finOpt = (k, v) => `<select data-k="${k}">${World.FINISHES.map(f => `<option value="${f}"${v === f ? ' selected' : ''}>${f}</option>`).join('')}</select>`;
  // what the scene editor's own Size, Finish and Colour show for a part that has not set them
  World.partDefaults ||= {};
  Object.assign(World.partDefaults, {
    product: P => ({ size: prodSize(P), finish: val(P, 'finish'), color: val(P, 'color') }),
    podium: P => ({ size: podSize(P), finish: 'plaster', color: '#e6e1d8' }),
    cyc: () => ({ size: [...CYC], finish: 'paper', color: '#efede8' }) });
  SceneEd.extras.push({
    inspector(P) {
      if (P.type === 'cyc') return `<div class="hd">Backdrop</div>${nm('curve', num(P.curve, 1.2), .05, 'Curve m')}<p class="note">A floor that curves up into the wall, so the background has no corner. Size is its width, wall height and depth.</p>`;
      if (P.type === 'softbox') { const aim = P.aim || AIM;
        return `<div class="hd">Soft light</div><label class="f"><span>Shape</span>${opt('shape', P.shape || 'rect', SHAPES)}</label>
          ${nm('power', num(P.power, 100), 5, 'Power %')}${nm('spread', num(P.spread, 50), 5, 'Spread °')}${col('color', P.color || '#ffffff', 'Colour')}
          <div class="vec"><div class="vh"><span>Aims at m</span></div><div class="v3">${[0, 1, 2].map(i => `<input data-studio-aim="${i}" type="number" step=".01" value="${num(aim[i], 0)}">`).join('')}</div></div>
          <label class="f"><span>Body</span>${opt('body', P.body === false || P.body === 'false' ? 'false' : 'true', [['true', 'Shown'], ['false', 'Hidden']])}</label>
          <label class="f"><span>Visible panel</span>${opt('panelVisible', P.panelVisible === false || P.panelVisible === 'false' ? 'false' : 'true', [['true', 'Shown'], ['false', 'Hidden']])}</label>
          <p class="note">Metered for what it aims at. Hide the panel and body for an unobstructed camera view: the area light and its photographic reflections remain active.</p>`; }
      if (P.type === 'podium') return `<div class="hd">Plinth</div><label class="f wide"><span>Kind</span>${opt('kind', P.kind || 'disc', PODIUMS)}</label>
        <p class="note">Put a product on it as its child at a height of ${topOf(P).toFixed(3)} m, so it turns with it. Give it Spin (0, degrees a second, 0) to make a turntable.</p>`;
      if (P.type === 'product' && P.kind === 'device')
        return `<div class="hd">Product</div><label class="f wide"><span>Kind</span>${opt('kind', 'device', KIND_LIST)}</label>
          <label class="f wide"><span>Body</span>${finOpt('finish', val(P, 'finish'))}</label>${col('color', val(P, 'color') || '#1e1f22', 'Body colour')}
          ${col('cap', val(P, 'cap') || '#ff7a1a', 'Accent')}
          <label class="f wide"><span>Screen</span><textarea data-k="text" rows="4">${esc(val(P, 'text'))}</textarea></label>
          ${col('ink', val(P, 'ink') || '#ff8a2a', 'Screen ink')}${col('paper', val(P, 'paper') || '#140b04', 'Screen back')}
          <label class="f"><span>Aerial</span>${opt('antenna', P.antenna ? 'true' : '', [['', 'None'], ['true', 'Up']])}</label>
          ${nm('xray', num(P.xray, 0), .05, 'X-ray 0 to 1')}<label class="f wide"><span>Lit inside</span>${opt('highlight', P.highlight || 'chip', PARTS_IN)}</label>
          <p class="note">A handheld device, ${prodSize(P).slice(0, 2).map(v => Math.round(v * 1000) / 10).join(' by ')} cm. On its screen, a line starting # is a bar across, > a picked row, [64%] a progress bar and ~ a wave. Key X-ray to see through it to its insides.</p>`;
      if (P.type === 'product' && (P.kind === 'handset' || P.kind === 'console'))
        return `<div class="hd">Product</div><label class="f wide"><span>Kind</span>${opt('kind', P.kind, KIND_LIST)}</label>
          ${nm('lit', num(P.lit, 1), .05, 'Screen on 0 to 1')}
          <label class="f wide"><span>Body</span>${finOpt('finish', val(P, 'finish'))}</label>${col('color', val(P, 'color'), 'Body colour')}
          <label class="f wide"><span>${P.kind === 'console' ? 'Buttons' : 'Frame'}</span>${finOpt('capFinish', val(P, 'capFinish'))}</label>${col('cap', val(P, 'cap'), P.kind === 'console' ? 'Button colour' : 'Frame colour')}
          <label class="f wide"><span>Screen</span><textarea data-k="text" rows="2">${esc(val(P, 'text'))}</textarea></label>
          ${col('ink', val(P, 'ink') || '#ffffff', 'Text colour')}${col('paper', val(P, 'paper'), 'Screen colour')}
          <p class="note">${esc(KINDS[P.kind].label)}, ${prodSize(P).slice(0, 2).map(v => Math.round(v * 1000) / 10).join(' by ')} cm. The first line on the screen is big, the rest small. Key Screen on to light it up.</p>`;
      if (P.type === 'product' && P.kind === 'phone')
        return `<div class="hd">Product</div><label class="f wide"><span>Kind</span>${opt('kind', 'phone', KIND_LIST)}</label>
          ${nm('fold', num(P.fold, 0), .05, 'Shut 0 to 1')}${nm('lit', num(P.lit, 1), .05, 'Screen on 0 to 1')}
          <label class="f wide"><span>Back</span>${finOpt('finish', val(P, 'finish'))}</label>${col('color', val(P, 'color') || '#dcd8d1', 'Back colour')}
          <label class="f wide"><span>Frame</span>${finOpt('capFinish', val(P, 'capFinish'))}</label>${col('cap', val(P, 'cap') || '#c4c6cb', 'Frame colour')}
          <label class="f wide"><span>Lock screen</span><textarea data-k="text" rows="2">${esc(val(P, 'text'))}</textarea></label>
          ${col('ink', val(P, 'ink') || '#ffffff', 'Clock colour')}${col('paper', val(P, 'paper') || '#3a2a6e', 'Wallpaper')}
          <p class="note">A phone that opens like a book, ${prodSize(P).slice(0, 2).map(v => Math.round(v * 1000) / 10).join(' by ')} cm shut, twice as wide open. Key Shut to open or close it, and Screen on to light it up. The first line of the lock screen is the time.</p>`;
      if (P.type === 'product') { const K = KINDS[P.kind] || KINDS.perfume, see = ['perfume', 'wine', 'dropper', 'pump'].includes(P.kind || 'perfume');
        return `<div class="hd">Product</div><label class="f wide"><span>Kind</span>${opt('kind', P.kind || 'perfume', KIND_LIST)}</label>
          ${see ? col('liquid', val(P, 'liquid') || '#e7b45a', 'Liquid') + nm('fill', num(val(P, 'fill'), 0), 5, 'Filled %') : ''}
          ${P.kind === 'box' ? '' : `<label class="f wide"><span>${P.kind === 'can' ? 'Lid' : 'Cap'}</span>${finOpt('capFinish', val(P, 'capFinish'))}</label>${col('cap', val(P, 'cap') || '#d9b26a', P.kind === 'can' ? 'Lid colour' : 'Cap colour')}`}
          <label class="f wide"><span>Label</span><textarea data-k="text" rows="2">${esc(val(P, 'text'))}</textarea></label>
          ${col('ink', val(P, 'ink') || '#1b1b1b', 'Ink')}${['can', 'tube', 'box'].includes(P.kind) ? '' : `<label class="f"><span>Paper</span>${opt('paper', val(P, 'paper') ? 'paper' : '', [['', 'None: printed on it'], ['paper', 'A paper label']])}</label>`}
          <label class="f wide"><span>Font</span><input type="text" data-k="font" value="${esc(P.font || '')}" placeholder="Archivo Black"></label>
          <p class="note">${esc(K.label)} at its real size, ${prodSize(P).slice(0, 2).map(v => Math.round(v * 1000) / 10).join(' by ')} cm. The first line of the label is the name, big; the rest is printed small under it.</p>`; }
      return '';
    },
    input(el, P) {
      if (P?.type === 'softbox' && el.dataset.studioAim != null) { const a = [...(P.aim || AIM)]; a[+el.dataset.studioAim] = +el.value; P.aim = a; return true; }
      if (P?.type === 'product' && el.dataset.k === 'paper' && el.tagName === 'SELECT') { P.paper = el.value ? (KINDS[P.kind]?.paper || '#f4efe6') : ''; return true; }
      return false;
    },
    worldInspector(L) {
      // only in a product set: a world with a product, a backdrop or soft lights in it
      const any = list => (list || []).some(x => x && (['product', 'cyc', 'softbox'].includes(x.type) || any(x.children)));
      if (!any(L.p.objects)) return '';
      const has = (L.p.objects || []).find(x => x?.rig);
      return `<div class="hd">Studio lights</div><p class="note">${has ? `Lit with ${esc(RIGS[has.rig]?.label.split(':')[0] || 'a setup')}. ` : ''}Put the lights for a look in one go, aimed at the product: it replaces the soft lights there are.</p>
        <div class="acts studio-rigs">${RIG_LIST.map(([k, l]) => `<button class="tb small" data-studio-lights="${k}" title="${esc(l)}">${esc(l.split(':')[0])}</button>`).join('')}</div>`;
    },
    click(b) {
      if (!b.dataset.studioLights) return false;
      const L = SceneEd.layer; light(L, b.dataset.studioLights); SceneEd.record(); status(`Lit: ${RIGS[b.dataset.studioLights].label}`); return true;
    },
  });
  // ----- commands and agents -----
  const worldLayer = () => { const L = S.layers.find(x => x.id === sel); return L?.type === 'world' ? L : (SceneEd.open_ && SceneEd.layer) || S.layers.find(x => x.type === 'world'); };
  const addCmd = (group, label, run) => { COMMANDS.push({ group, label, keys: [], run }); };
  for (const [k, l] of RIG_LIST) addCmd('3D', `Studio lights: ${l.split(':')[0]}`, () => {
    const L = worldLayer(); if (!L) return status('Add a 3D world first (a product scene, or Studio)');
    light(L, k); refresh(); SceneEd.refreshUI?.(); status(`Lit ${L.name}: ${l}`); });

  // a product to film: a world with a backdrop, a plinth, the product on it, lights for it and a camera on it
  function studio(a = {}) {
    const kind = a.product && KINDS[a.product] ? a.product : a.product ? null : 'perfume';
    if (!kind) throw new Error(`product must be one of ${Object.keys(KINDS).join(', ')}`);
    const podium = a.podium === 'none' ? null : (a.podium || (a.turn === false ? 'disc' : 'turntable'));
    if (podium && !PODIUM[podium]) throw new Error(`podium must be one of ${Object.keys(PODIUM).join(', ')} or none`);
    if (a.lights && !RIGS[a.lights]) throw new Error(`lights must be one of ${Object.keys(RIGS).join(', ')}`);
    const L = addWorld(''); L.name = a.name || 'Product studio';
    const dark = a.backdrop && lin(a.backdrop).getHSL({}).l < .12;
    Object.assign(L.p, structuredClone(P0), { exposure: dark ? .35 : -.2, bloom: dark ? 22 : 8 });
    const d = Math.max(1, S.dur || 6), item = { id: 'hero', type: 'product', kind, name: KINDS[kind].label };
    for (const k of ['finish', 'color', 'liquid', 'fill', 'cap', 'capFinish', 'text', 'ink', 'paper', 'font', 'size']) if (a[k] !== undefined && a[k] !== null) item[k] = a[k];
    const stand = podium && podium !== 'arch' ? { id: 'stand', type: 'podium', kind: podium, name: 'Plinth', at: [0, 0, 0], color: a.plinth || (dark ? '#0d0d0f' : '#ebe7e1'),
      ...(dark ? { finish: 'paint' } : {}), children: [{ ...item, at: [0, topOf({ kind: podium }), 0] }] } : { ...item, at: [0, 0, 0] };
    if (a.turn !== false && stand.type === 'podium') stand.spin = [0, 360 / Math.max(4, num(a.turnSeconds, d * 1.5)), 0];
    // frame the product to about 60% of the picture height (or width, in a tall picture), whatever the lens
    const [pw, ph] = prodSize(item), base = stand.type === 'podium' ? topOf(stand) : 0, lens = num(a.lens, 85);
    const ext = Math.max(ph, pw * .9 / Math.min(1, (S.w || 16) / (S.h || 9))), back = ext / .58 * lens / 24 + .05;
    const list = [{ type: 'cyc', name: 'Backdrop', at: [0, 0, -1.2], size: [6, 3, 5], color: a.backdrop || '#f2f0ec' }];
    if (podium === 'arch') list.push({ type: 'podium', name: 'Arch', kind: 'arch', at: [0, 0, -Math.max(.18, pw * 2.5)], size: [Math.max(.2, pw * 3.2), ph * 2, .04], color: a.plinth || '#ff9b72' });
    list.push(stand);
    const aimY = ph * .5, y = base + ph * .5 + back * .08, dy = ext * .12;
    const move = a.move || 'push';
    const ks = move === 'orbit' ? [{ t: 0, v: [-back * .35, y, back * .94], ease: 'sineInOut' }, { t: d / 2, v: [0, y + dy * .5, back], ease: 'sineInOut' }, { t: d, v: [back * .35, y, back * .94] }]
      : move === 'slide' ? [{ t: 0, v: [-back * .2, y, back], ease: 'sineInOut' }, { t: d, v: [back * .2, y, back] }]
      : move === 'still' ? null : [{ t: 0, v: [0, y + dy, back * 1.12], ease: 'sineInOut' }, { t: d, v: [0, y - dy * .5, back * .9] }];
    list.push(cam('cam', [0, y, back], 'hero', aimY, lens, num(a.dof, 35), ks));
    list.push(lightsFor(list, a.lights || (dark ? 'strips' : 'soft'), a.tint));
    L.p.objects = World.ensureIds(list); L.p.shots = [{ t: 0, cam: 'cam' }];
    return L;
  }
  addCmd('3D', 'Create a product hero shot…', heroDialog);
  Object.assign(LIVE.ops, {
    product_hero_shot: a => heroShot(a || {}),
    product_studio: a => { const L = studio(a || {}); sel = L.id; refresh(); status(`Agent: added ${L.name}`); return { ok: true, message: `added "${L.name}": a ${KINDS[(a || {}).product || 'perfume'].label.toLowerCase()} in a lit studio, filmed by its own camera`, id: L.id }; },
    studio_lights: a => {
      const L = a?.layer ? S.layers.find(x => x.id === a.layer || x.name === a.layer) : worldLayer();
      const G = light(L, a?.lights || 'soft', a?.tint); refresh(); SceneEd.refreshUI?.();
      return { ok: true, message: `lit "${L.name}": ${RIGS[G.rig].label}`, lights: G.children.map(x => ({ name: x.name, at: x.at, power: x.power })) };
    },
  });

  return { KINDS, RIGS, PODIUM, PARTS_IN, heroShot, heroSpec, HERO_LOOKS, HERO_MOTION, rigLights, lightsFor, light, studio, labelTexture, cycGeometry, topOf, prodSize, faceSize, foldAt, PHONE_SPOTS, KIND_SPOTS, phoneSpot, spotFor, STUDIO: P0 };
})();
