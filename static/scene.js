// ---------- the scene editor ----------
// A 3D world's own workspace, over the editor: its props in an outliner, a viewport to fly round them freely or to
// look through the film camera, gizmos to move, turn and scale what is picked, and its settings beside. Every
// change is the world layer's (its objects), so it is undone, saved and exported like any other, and a prop's
// place, turn and scale keyframe at the playhead once a key is set on them.
const SceneEd = (() => {
  const T = window.RiptideThree, M = World.M, deg = v => v * Math.PI / 180, rad = v => v * 180 / Math.PI;
  const r3 = v => Math.round(v * 1000) / 1000;
  let L = null, wrap = null, canvas = null, g2 = null, cam = null, orbit = null, gizmo = null, grid = null, box = null;
  let selId = null, view = 'free', dirty = true, raf = 0, playing = false, lastT = 0, holding = false, B = null;
  // Distinguish a moved viewing camera from an edited/animated scene. Camera-only
  // frames can keep the staged geometry and its shadow maps. Edits, a seek, a
  // newly loaded asset or a render by another view invalidate that reusable frame.
  let needsStage = true, stagedView = null, shadowFrame = -1, lastPr = 0, lowPreview = false;
  let orbiting = false, motionUntil = 0, inspectorPending = false, lastFooter = 0;
  const requestDraw = (restage = true) => { dirty = true; needsStage ||= restage; };
  const movingView = () => { motionUntil = performance.now() + 160; requestDraw(false); };
  const SPEED_LOCK_KEY = 'riptide.ghostSpeedLock', WHEEL_STEP_MS = 180;
  const ghost = { keys: new Set(), look: null, speed: 1, wheelAt: 0, wantLock: false,
    speedLock: (() => { try { return localStorage.getItem(SPEED_LOCK_KEY) === '1'; } catch { return false; } })() };   // the ghost view: fly the viewport camera, WASD/QE and drag to look
  const extras = [];          // what later modules add to the header (the library, the render mode)
  const ADD = [['box', 'Box', { size: [.5, .5, .5] }], ['rbox', 'Rounded box', { type: 'box', size: [.5, .5, .5], round: .05 }],
    ['cylinder', 'Cylinder', { size: [.4, .6, 1] }], ['sphere', 'Sphere', { size: [.5, .5, .5] }], ['cone', 'Cone', { size: [.4, .6, 1] }],
    ['torus', 'Torus', { size: [.5, 1, .12] }], ['capsule', 'Capsule', { size: [.25, .7, 1] }],
    ['tower', 'Lattice tower', { type: 'truss', size: [1.2, 8, 1.2], bays: 8, rod: .03, taper: .4, finish: 'steel' }],
    ['beam', 'Lattice beam', { type: 'truss', size: [.25, 3, .25], bays: 10, rod: .012, turn: [0, 0, 90], finish: 'steel' }],
    ['label', 'Screen', { size: [.4, .25, 1], text: 'TEXT', color: '#f2f2f2', background: '#050505' }],
    ['point', 'Point light', { type: 'light', light: 'point', color: '#ffe8cc', power: 120 }],
    ['spot', 'Spot light', { type: 'light', light: 'spot', color: '#ffffff', power: 200, angle: 30, soft: 40, turn: [-35, 0, 0] }],
    ['group', 'Empty group', { type: 'group', children: [] }]];
  // what later modules add to the Add menu: [kind, label, spec]
  const ADD_MORE = ADD;

  const objs = () => (L.p.objects ||= []);
  // props key on world time: the timeline's, slowed or sped by the world's speed
  const wt = () => World.worldTime(L, time);
  // the 3D shapes and models above the world, up to the next world: layers of their own, picked as 'L:' + their id
  const isLay = id => typeof id === 'string' && id.startsWith('L:');
  const layers3d = () => { const out = [], i = S.layers.indexOf(L); if (i < 0) return out; for (let j = i + 1; j < S.layers.length; j++) { const x = S.layers[j];
    if (x.type === 'world') break; if (x.type === 'shape3d' || x.type === 'model') out.push(x); } return out; };
  const selLayer = () => isLay(selId) ? S.layers.find(x => x.id === selId.slice(2)) || null : null;
  let gnd = 0, snap = true;
  // pinned: the editor is Model mode's workspace, under the main bar, and stays open until the mode changes
  let pinned = false;
  // the box round what is picked: round what you can see of it, where it is now (a part's hidden guides, a light's
  // bulb or a camera's frame, are left out, so the box is never off to one side of the thing)
  const _b = () => new T.Box3();
  function boxOf(n) {
    n.updateWorldMatrix(true, true); const b = _b(), t = _b();
    n.traverseVisible(o => {
      if (o.userData?.guide || o.userData?.bulb || o.isLine || o.isPoints || o.isSprite) return;
      let bb = null;
      if (o.isSkinnedMesh || o.isInstancedMesh) { o.computeBoundingBox(); bb = o.boundingBox; }
      else if (o.geometry) { if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); bb = o.geometry.boundingBox; }
      if (bb && !bb.isEmpty()) { t.copy(bb).applyMatrix4(o.matrixWorld); b.union(t); }
    });
    return b.isEmpty() ? null : b;
  }
  // The move handles in Riptide's colours: one arrow on each axis (none on its far side, which looked like a stray
  // arrow), and the squares for moving along two axes at once small and see-through, next to the arrows
  function tidyGizmo(gz) {
    try {
      const AX = { X: 0xe5484d, Y: 0x57d26a, Z: 0x3e8bff }, PL = { XY: 0x3e8bff, YZ: 0xe5484d, XZ: 0x57d26a }, c = new T.Vector3();
      const tr = gz._gizmo?.gizmo?.translate; if (!tr) return;
      for (const o of tr.children.slice()) {
        if (!o.isMesh || !o.material) continue;
        if (AX[o.name]) { o.geometry.computeBoundingBox(); o.geometry.boundingBox.getCenter(c);
          if (c.x + c.y + c.z < -.2) { tr.remove(o); continue; }
          o.material.color.setHex(AX[o.name]); }
        else if (PL[o.name]) { o.material.color.setHex(PL[o.name]); o.material.opacity = .38; o.geometry.scale(.8, .8, .8); }
        else if (o.name === 'XYZ') { o.material.opacity = .5; o.geometry.scale(.8, .8, .8); }
      }
    } catch (e) { console.warn('Plain move handles', e); }
  }
  const found = () => selId && !isLay(selId) ? World.findPart(objs(), selId) : null;
  const sel = () => found()?.P || null;
  const nameOf = P => P.name || (P.type === 'camera' ? 'Camera' : P.type === 'model' ? 'Model' : P.type === 'light' ? `${P.light === 'spot' ? 'Spot' : 'Point'} light` : P.type === 'truss' ? 'Lattice' : P.type === 'label' ? 'Screen'
    : (P.type || 'group')[0].toUpperCase() + (P.type || 'group').slice(1));
  const touch = (record = false) => { requestDraw(); if (record) { refresh(); } };

  // ----- building the workspace, once -----
  function build() {
    wrap = document.createElement('div'); wrap.className = 'sced'; wrap.hidden = true;
    wrap.innerHTML = `<header><b class="ttl">Scene</b><span class="nm"></span>
      <div class="seg tools"><button data-tool="translate" title="Move  G / W">Move</button><button data-tool="rotate" title="Turn  R / E">Turn</button><button data-tool="scale" title="Scale  S">Scale</button></div>
      <button class="tb small" data-act="add">+ Add</button><span class="extras"></span>
      <div class="seg"><button data-act="snap" class="on" title="Drop what you move onto the ground, or onto the top of what it is over (cameras and lights stay where you put them)">Snap</button></div>
      <div class="seg"><button data-act="speedlock"${ghost.speedLock ? ' class="on"' : ''} title="Ghost view: scrolling changes the speed in steady, fixed steps, for trackpads and Magic Mice">Speed lock</button></div>
      <div class="seg views"><button data-view="free" title="Fly round the scene">Free</button><button data-view="ghost" title="Fly through the scene  V">Ghost</button><button data-view="walk" title="Walk through the scene as a person would, with gravity, bumping into what is there  Shift V">Walk</button><button data-view="film" title="Look through the film camera">Film camera</button></div>
      <span class="end"><button class="tb small" data-act="shot" title="Save this view as a PNG, without the grid or handles">Screenshot</button><button class="tb primary" data-act="done">Done</button></span></header>
      <aside class="outl"><div class="hd">Scene</div><div class="tree"></div></aside>
      <main class="vp"><canvas></canvas><div class="hint">Drag to orbit · right-drag to pan · scroll to zoom · click a prop to pick it</div></main>
      <aside class="insp"></aside>
      <footer><button class="tb small" data-act="play">Play</button><input type="range" class="scrub" min="0" step="0.01"><span class="tm"></span></footer>`;
    document.body.appendChild(wrap);
    canvas = wrap.querySelector('canvas'); g2 = canvas.getContext('2d');
    cam = new T.PerspectiveCamera(40, 1, 5, 4e6);
    orbit = new T.OrbitControls(cam, canvas); orbit.enableDamping = false; orbit.addEventListener('change', movingView);
    orbit.addEventListener('start', () => { orbiting = true; movingView(); });
    orbit.addEventListener('end', () => { orbiting = false; movingView(); });
    gizmo = new T.TransformControls(cam, canvas); gizmo.setSize(.9); tidyGizmo(gizmo);
    gizmo.addEventListener('dragging-changed', e => { orbit.enabled = !e.value; holding = e.value; if (B) B.hold = e.value;
      if (!e.value) { inspectorPending = false; if (snap && gizmo.mode === 'translate') drop(); writeBack(); refresh(); renderInsp(); requestDraw(); } });
    gizmo.addEventListener('objectChange', () => { writeBack(); requestDraw(); inspectorPending = true; });
    gizmo.addEventListener('change', () => requestDraw(false));
    grid = new T.GridHelper(40 * M, 40, 0x6f7480, 0x3a3d45); grid.material.transparent = true; grid.material.opacity = .45;
    box = new T.Box3Helper(new T.Box3(), 0x5b98ff); box.material.depthTest = false; box.material.transparent = true; box.material.opacity = .85; box.renderOrder = 3;
    wrap.addEventListener('click', onClick);
    // Scrubbing the scene previously rendered the hidden composition synchronously
    // for every input event, then rendered the scene again in its animation frame.
    const scrub = wrap.querySelector('.scrub');
    scrub.addEventListener('input', e => { time = +e.target.value; hear(true); requestDraw(); footer(); });
    scrub.addEventListener('change', () => { render(); requestDraw(); });
    wrap.querySelector('.insp').addEventListener('change', onInsp);
    wrap.querySelector('.insp').addEventListener('input', e => { if (e.target.type === 'color' || e.target.type === 'range') onInsp(e, false); });
    let down = null;
    // a tool (editing a mesh, sculpting) takes the pointer first when it wants it
    // (a tool that answers 'pass' has used the pointer but lets the view's own controls see it too, so an orbit ends)
    const hook = (type, e) => { for (const x of extras) { const r = x.pointer?.(type, e); if (r) return r; } return false; };
    canvas.addEventListener('pointerdown', e => { const r = hook('down', e); if (r) { down = null; if (r !== 'pass') e.stopImmediatePropagation(); return; } }, true);
    canvas.addEventListener('pointermove', e => { const r = hook('move', e); if (r && r !== 'pass') e.stopImmediatePropagation(); }, true);
    canvas.addEventListener('pointerup', e => { const r = hook('up', e); if (r) { down = null; if (r !== 'pass') e.stopImmediatePropagation(); } }, true);
    canvas.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY];
      if (looking()) { if (!locked()) lockCursor(); ghost.look = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); } });
    canvas.addEventListener('pointermove', e => { if (!looking()) return;
      // locked: the cursor stays hidden in the middle and every move turns the view, round and round with no edge;
      // not locked (the browser refused): drag to look, as before
      let dx, dy;
      if (locked()) { dx = e.movementX; dy = e.movementY; }
      else { if (!ghost.look) return; dx = e.clientX - ghost.look[0]; dy = e.clientY - ghost.look[1]; ghost.look = [e.clientX, e.clientY]; }
      const eu = new T.Euler().setFromQuaternion(cam.quaternion, 'YXZ');
      eu.y -= dx * .004; eu.x = Math.max(-1.55, Math.min(1.55, eu.x - dy * .004)); eu.z = 0; cam.quaternion.setFromEuler(eu); movingView(); });
    canvas.addEventListener('wheel', e => { if (view !== 'ghost') return; e.preventDefault(); e.stopImmediatePropagation();
      // Speed lock: trackpads and Magic Mice send floods of uneven, momentum-carried deltas; with it on, the scroll
      // changes the speed by one fixed step at a steady pace (at most one step every WHEEL_STEP_MS), whatever the delta
      if (!e.deltaY) return;
      if (ghost.speedLock) { const now = performance.now(); if (now - ghost.wheelAt < WHEEL_STEP_MS) return; ghost.wheelAt = now; }
      ghost.speed = Math.max(.1, Math.min(20, ghost.speed * (e.deltaY < 0 ? 1.2 : 1 / 1.2))); hint(); }, { capture: true, passive: false });
    document.addEventListener('pointerlockchange', () => {
      // the lock went (Esc, which the browser keeps for itself while locked, or the tab losing focus): leave the ghost view
      if (!locked() && looking() && ghost.wantLock) { ghost.wantLock = false; setView('free'); }
      else if (looking()) hint();
    });
    document.addEventListener('pointerlockerror', () => {
      if (looking()) { ghost.wantLock = false; status('The browser would not lock the cursor: drag to look instead'); hint(); }
    });
    canvas.addEventListener('pointerup', e => { ghost.look = null; if (looking()) { down = null; return; } if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 4 && !gizmo.dragging && gizmo.axis == null) pick(e); down = null; });
    addEventListener('keydown', onKey, true);
    addEventListener('keyup', e => { ghost.keys.delete(e.code); }, true);
    addEventListener('blur', () => { ghost.keys.clear(); orbiting = false; });
    new ResizeObserver(() => requestDraw(false)).observe(wrap.querySelector('.vp'));
  }

  function open(layer) {
    if (!World.remote?.on && !World.gl()) return noWebGL();
    if (!wrap) build();
    L = layer; stagedView = null; needsStage = true; shadowFrame = -1; lowPreview = false; orbiting = false; motionUntil = 0; inspectorPending = false; World.ensureIds(objs()); selId = null; view = 'free'; orbit.enabled = true; ghost.keys.clear(); ghost.look = null; wrap.hidden = false; hint();
    // start where the film camera stands, looking where it looks
    const o = state(L, time), film = World.camera(time, o); cam.position.copy(film.position); cam.fov = film.fov; orbit.target.copy(film.userData.target);
    // a camera prop films here: stand in front of it with a wider view of the same framing, so its own guide is
    // behind the view, not in it
    if (World.shotAt?.(o, World.worldTime ? World.worldTime(L, time) : time)) {
      const f1 = Math.max(film.fov, 35), k = Math.min(.7, Math.tan(film.fov * Math.PI / 360) / Math.tan(f1 * Math.PI / 360));
      cam.fov = f1; cam.updateProjectionMatrix(); cam.position.sub(orbit.target).multiplyScalar(k).add(orbit.target); }
    orbit.update();
    wrap.querySelector('.nm').textContent = L.name;
    for (const x of extras) x.mount?.(wrap.querySelector('.extras'));
    renderTree(); renderInsp(); footer(); tools(); requestDraw(); cancelAnimationFrame(raf); loop();
  }
  // Neither this tab nor the server can draw: say why, and what fixes it.
  function noWebGL() {
    const why = World.remote?.why, brave = !!navigator.brave;
    UI.alert('3D needs a little setup', [
      `This browser tab has WebGL turned off${brave ? ' (Brave can switch it off for privacy)' : ''}, and Riptide's server can't draw 3D for it${why ? `: ${why}` : ''}.`,
      'Either fix works:',
      '• Let the server draw: in the terminal, run  python -m pip install playwright  in Riptide\'s environment (the installer does this), then restart Riptide.',
      brave ? '• Or turn WebGL back on in Brave: Settings > System > "Use graphics acceleration when available", and in the Shields panel for this page, set Fingerprinting to Allow, then reload.'
            : '• Or turn on hardware acceleration in this browser\'s settings, then reload.',
    ].join('\n'));
  }
  function close(force = false) { if (!wrap || wrap.hidden || (pinned && !force)) return; unlockCursor(); stopPlay(); gizmo.detach(); wrap.hidden = true; cancelAnimationFrame(raf); L = null; stagedView = null; lowPreview = false; orbiting = false; inspectorPending = false; refresh(); }

  // ----- the viewport -----
  function loop() {
    raf = requestAnimationFrame(loop);
    if (!L || wrap.hidden) return;
    if (view === 'ghost') fly(); else if (view === 'walk') walk();
    if (take) { if (!looking() || !playing) toggleTake(); else recordTick(); }
    // the sound plays along: voices said for its people, music, everything on the audio tracks
    const now = performance.now();
    if (playing) { time += (now - lastT) / 1000; lastT = now; let wrapped = false; if (time > S.dur) { if (loop_) { time = 0; wrapped = true; } else { stopPlay(); time = S.dur; } } hear(wrapped);
      if (wrapped || now - lastFooter > 80) { footer(); lastFooter = now; } requestDraw(); }
    // Draw at reduced internal resolution only while the user is moving in
    // the free preview. A final full-resolution redraw is automatic on rest.
    const moving = orbiting || holding || playing || now < motionUntil;
    if (lowPreview && !moving) requestDraw(false);
    const pr = Math.min(2, devicePixelRatio || 1);
    if (pr !== lastPr) requestDraw(false);
    if (stagedView && (stagedView.version !== World.version || stagedView.t !== time || stagedView.staged.B.stageRevision !== stagedView.revision)) requestDraw();
    // drawn on the server, a picture that is still clearing up asks for itself again
    const keep = !World.remote?.on && extras.some(x => x.busy?.());
    if (!dirty && !keep) return; // avoid recalculating pane layout on idle frames
    const vp = wrap.querySelector('.vp'), w = vp.clientWidth, h = vp.clientHeight; lastPr = pr;
    if (!w || !h) return;
    if (canvas.width !== Math.round(w * pr) || canvas.height !== Math.round(h * pr)) { canvas.width = Math.round(w * pr); canvas.height = Math.round(h * pr); }
    if (inspectorPending) { inspectorPending = false; renderInsp(true); }
    const restage = needsStage || keep;
    dirty = false; needsStage = false;
    draw(w, h, pr, restage, moving);
  }
  const loop_ = true;
  // ----- a game controller, in the ghost and walk views: the left stick moves (pushed gently, slowly), the right one
  // looks, a trigger or the left stick pushed in runs, A jumps, X is the E key (a rule's press), the shoulders go down
  // and up in the ghost view -----
  const pad = { x: false };
  const padNow = () => { for (const g of navigator.getGamepads?.() || []) if (g && g.connected && g.axes.length >= 4) return g; return null; };
  const dz = v => Math.abs(v) < .15 ? 0 : (v - Math.sign(v) * .15) / .85;
  const padRun = G => !!G && ((G.buttons[6]?.value || 0) > .4 || (G.buttons[7]?.value || 0) > .4 || !!G.buttons[10]?.pressed);
  function padLook(G, dt) {
    const rx = dz(G.axes[2] || 0), ry = dz(G.axes[3] || 0); if (!rx && !ry) return;
    const eu = new T.Euler().setFromQuaternion(cam.quaternion, 'YXZ'); eu.y -= rx * 2.6 * dt; eu.x = Math.max(-1.55, Math.min(1.55, eu.x - ry * 1.8 * dt)); eu.z = 0; cam.quaternion.setFromEuler(eu); movingView();
  }
  function padPress(G) { const x = !!G?.buttons[2]?.pressed; if (x && !pad.x) { dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE', key: 'e' })); dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyE', key: 'e' })); } pad.x = x; }
  // ----- the ghost view: a viewing aid only; it moves the viewport's own camera, never the film camera -----
  let flyT = 0;
  function fly() {
    const now = performance.now(), dt = Math.min(.1, (now - (flyT || now)) / 1000); flyT = now;
    const K = ghost.keys, G = padNow(), v = new T.Vector3((K.has('KeyD') ? 1 : 0) - (K.has('KeyA') ? 1 : 0), (K.has('KeyE') ? 1 : 0) - (K.has('KeyQ') ? 1 : 0),
      (K.has('KeyS') ? 1 : 0) - (K.has('KeyW') ? 1 : 0));
    let gentle = 1;
    if (G) { padLook(G, dt); if (!v.lengthSq()) { v.set(dz(G.axes[0]), (G.buttons[5]?.pressed ? 1 : 0) - (G.buttons[4]?.pressed ? 1 : 0), dz(G.axes[1])); gentle = Math.min(1, v.length()); } }
    if (!v.lengthSq()) return;
    const fast = K.has('ShiftLeft') || K.has('ShiftRight') || padRun(G) ? 4 : 1;
    v.normalize().multiplyScalar(4 * M * ghost.speed * fast * gentle * dt);
    const up = v.y; v.y = 0; v.applyQuaternion(cam.quaternion); v.y += up;   // forward follows the look, Q/E go straight down/up
    cam.position.add(v); movingView();
  }
  // ----- the walk view: the viewport's camera as a person's eyes, 1.7 m up, walking on the ground and on what is
  // there, stepping up onto anything up to knee high, stopped by walls and props, falling off edges, jumping -----
  const walker = { vy: 0, onGround: false, t: 0 };
  // what can be stood on: props, members, and what a module lays down to walk on (B.solid: shaped land)
  const solids = () => [B?.props, ...(B?.members || []), ...(B?.solid || [])].filter(Boolean);
  // what is hidden, itself or by what holds it (a rule that hides a prop), is walked through
  const seen = o => { for (let q = o; q; q = q.parent) if (!q.visible) return false; return true; };
  // the floor under a point: the ground, or the top of whatever is under it, looking down from STEP above it
  function floorAt(p, step) {
    const ray = new T.Raycaster(new T.Vector3(p.x, p.y + step, p.z), new T.Vector3(0, -1, 0), 0, step + 50 * M);
    const h = ray.intersectObjects(solids(), true).find(x => seen(x.object) && x.object.isMesh);
    return Math.max(gnd ?? 0, h ? h.point.y : -Infinity);
  }
  function walk() {
    const now = performance.now(); let left = Math.min(.25, (now - (walker.t || now)) / 1000); walker.t = now;
    // in steps of a 60th of a second at most, so it walks and falls the same however fast the screen draws
    while (left > 1e-4) { const dt = Math.min(1 / 60, left); left -= dt; walkStep(dt); }
    requestDraw();
  }
  function walkStep(dt) {
    const K = ghost.keys, G = padNow(), eye = 1.7 * M, feet = cam.position.clone(); feet.y -= eye;
    // a module can take the walk over (drive.js, while you drive a car)
    for (const x of extras) if (x.drives?.(dt, cam, G)) { movingView(); return; }
    if (G) { padLook(G, dt); padPress(G); }
    const fw = new T.Vector3(0, 0, -1).applyQuaternion(cam.quaternion); fw.y = 0; fw.normalize();
    const side = new T.Vector3(-fw.z, 0, fw.x), mv = new T.Vector3();
    mv.addScaledVector(fw, (K.has('KeyW') ? 1 : 0) - (K.has('KeyS') ? 1 : 0)).addScaledVector(side, (K.has('KeyD') ? 1 : 0) - (K.has('KeyA') ? 1 : 0));
    let gentle = 1; if (G && !mv.lengthSq()) { mv.addScaledVector(fw, -dz(G.axes[1])).addScaledVector(side, dz(G.axes[0])); gentle = Math.min(1, mv.length() / .8); }
    if (mv.lengthSq()) {
      mv.normalize().multiplyScalar((K.has('ShiftLeft') || K.has('ShiftRight') || padRun(G) ? 4.5 : 1.6 * gentle) * M * dt);
      // walls and props at the knees and the chest: slide along what is in the way
      for (let tries = 0; tries < 2 && mv.lengthSq(); tries++) {
        let hit = null;
        for (const hgt of [.55, 1.2]) { const dir = mv.clone().normalize(), ray = new T.Raycaster(new T.Vector3(feet.x, feet.y + hgt * M, feet.z), dir, 0, mv.length() + .3 * M);
          const h = ray.intersectObjects(solids(), true).find(x => seen(x.object) && x.object.isMesh && x.face); if (h && (!hit || h.distance < hit.distance)) hit = h; }
        if (!hit) break;
        const n = hit.face.normal.clone().transformDirection(hit.object.matrixWorld); n.y = 0; if (!n.lengthSq()) break; n.normalize();
        const into = mv.dot(n); if (into < 0) mv.addScaledVector(n, -into); else break;
      }
      feet.add(mv);
    }
    if ((K.has('Space') || G?.buttons[0]?.pressed) && walker.onGround) { walker.vy = 4.2 * M; walker.onGround = false; }
    walker.vy -= 9.81 * M * dt; feet.y += walker.vy * dt;
    const floor = floorAt(feet, walker.vy > 0 ? .1 * M : .45 * M);
    if (feet.y <= floor) { feet.y = floor; walker.vy = 0; walker.onGround = true; } else walker.onGround = feet.y - floor < .02 * M;
    cam.position.copy(feet); cam.position.y += eye;
    for (const x of extras) x.walked?.(feet, walker, dt);
  }
  function startWalk() {
    walker.vy = 0; walker.t = 0;
    const feet = cam.position.clone(); feet.y -= 1.7 * M; const f = floorAt(cam.position, 0); feet.y = Math.max(f, Math.min(feet.y, f + 3 * M));
    cam.position.copy(feet); cam.position.y += 1.7 * M;
    const eu = new T.Euler().setFromQuaternion(cam.quaternion, 'YXZ'); eu.x = Math.max(-.3, Math.min(.3, eu.x)); eu.z = 0; cam.quaternion.setFromEuler(eu);
  }
  const looking = () => view === 'ghost' || view === 'walk';
  // ----- recording a walk or a flight as a camera: R starts it (and plays the film), R or Esc stops it. The camera
  // is a camera prop with a key every twelfth of a second for where it stands and how it is turned, the way the eyes
  // went; it films from where the recording started (a cut in the shot list, or the default camera if there are none)
  let take = null;
  function poseNow() {
    const inv = new T.Matrix4().copy(B.props.matrixWorld).invert(), m = new T.Matrix4().compose(cam.position, cam.quaternion, new T.Vector3(1, 1, 1)).premultiply(inv);
    const p = new T.Vector3(), q = new T.Quaternion(); m.decompose(p, q, new T.Vector3()); const e = new T.Euler().setFromQuaternion(q, 'YXZ');
    return { at: [p.x / M, p.y / M, p.z / M].map(v => Math.round(v * 1e4) / 1e4), turn: [e.x, e.y, e.z].map(v => Math.round(v * 180 / Math.PI * 100) / 100) };
  }
  function recordTick() {
    if (!take || !B?.props) return; const tw = Math.round(wt() * 1000) / 1000;
    if (take.keys.length && tw - take.keys.at(-1).t < 1 / 12 - 1e-6) return;
    const pose = poseNow(), last = take.keys.at(-1);
    // turned all the way round: the angle carries on past 180 so the camera turns the short way, as the eyes did
    if (last) pose.turn = pose.turn.map((v, i) => { let d = v - last.turn[i]; while (d > 180) d -= 360; while (d < -180) d += 360; return Math.round((last.turn[i] + d) * 100) / 100; });
    take.keys.push({ t: tw, ...pose });
  }
  function toggleTake() {
    if (!take) { take = { from: time, keys: [] }; if (!playing) startPlay(); recordTick(); hint(); status('Recording the walk as a camera: R to stop'); return; }
    const k = take.keys, from = take.from; take = null; stopPlay(); hint();
    if (k.length < 2) return status('Too short to keep: nothing was recorded');
    const o = L.p, n = objs().filter(P => /^Walk take \d+$/.test(P.name || '')).length + 1;
    const P = { type: 'camera', name: `Walk take ${n}`, at: k[0].at, turn: k[0].turn, lens: 24,
      keys: { at: k.map(x => ({ t: x.t, v: x.at, ease: 'linear' })), turn: k.map(x => ({ t: x.t, v: x.turn, ease: 'linear' })) } };
    objs().push(P); World.ensureIds(objs());
    if (Array.isArray(o.shots) && o.shots.length) { o.shots.push({ t: Math.round(from * 1000) / 1000, cam: P.id }); o.shots.sort((a, b) => a.t - b.t); } else o.defaultCam = P.id;
    refresh(); renderTree(); renderInsp(); requestDraw();
    status(`${P.name}: ${k.length} keys over ${(k.at(-1).t - k[0].t).toFixed(1)} s, filming from ${from.toFixed(1)} s`);
  }
  function setView(v) {
    if (v === view) return;
    if (looking()) {   // hand back to the orbit, round a point just ahead of where the ghost stopped
      const d = Math.max(5 * M, cam.position.distanceTo(orbit.target));
      orbit.target.copy(cam.position).add(new T.Vector3(0, 0, -1).applyQuaternion(cam.quaternion).multiplyScalar(d)); orbit.update();
    }
    view = v; ghost.keys.clear(); ghost.look = null; flyT = 0;
    if (view === 'walk') startWalk();
    for (const x of extras) x.view?.(view);
    if (looking()) lockCursor(); else unlockCursor();
    orbiting = false; orbit.enabled = view === 'free'; if (view !== 'free') gizmo.detach();
    hint(); tools(); requestDraw();
  }
  // The ghost view hides the cursor and keeps it in the middle (the Pointer Lock API), so looking can turn past 360°.
  function locked() { return document.pointerLockElement === canvas; }
  function lockCursor() {
    if (locked() || !canvas.requestPointerLock) return;
    ghost.wantLock = true;
    try { const p = canvas.requestPointerLock(); if (p?.catch) p.catch(() => { ghost.wantLock = false; hint(); }); }
    catch { ghost.wantLock = false; }
  }
  function unlockCursor() { ghost.wantLock = false; if (locked()) document.exitPointerLock(); }
  function hint() { wrap.querySelector('.vp .hint').textContent = take ? '● Recording the camera · R to stop' : view === 'walk' ? `Walk · WASD to walk · Space to jump · Shift to run · ${locked() || ghost.wantLock ? 'move the mouse' : 'drag'} to look · R records it as a camera · Esc to leave` : pinned && view !== 'ghost' ? 'Drag to look around · right-drag to pan · scroll to zoom · F frames what is picked' : view === 'ghost'
    ? `Ghost view · WASD to fly · Q/E down/up · ${locked() || ghost.wantLock ? 'move the mouse' : 'drag'} to look · Shift for speed · scroll to change speed (${ghost.speed.toFixed(1)}×) · R records it as a camera · Esc to leave`
    : 'Drag to orbit · right-drag to pan · scroll to zoom · click a prop to pick it'; }
  function draw(w, h, pr, restage = true, moving = false) {
    World.showGuides = view !== 'film' && !extras.some(x => x.helpers && !x.helpers());
    const remote = !!World.remote?.on && S.layers.includes(L), guides = World.showGuides;
    const R = World.renderer, tracing = extras.some(x => x.tracing?.());
    // Only our own last stage can be reused: render(), exports and the
    // model tools also stage worlds, so an identity/time check alone is not safe.
    const reuse = !restage && !remote && view !== 'film' && view !== 'walk' && !tracing && !holding && !playing
      && stagedView?.layer === L && stagedView.t === time && stagedView.version === World.version
      && stagedView.staged.B.stageRevision === stagedView.revision && stagedView.guides === guides
      && R?.info.render.frame === shadowFrame;
    const o = reuse ? stagedView.o : state(L, time);
    let staged;
    try { staged = reuse ? stagedView.staged : World.stage(L, o, time); }
    finally { World.showGuides = false; }
    B = staged.B; B.hold = holding; gnd = staged.ground;
    stagedView = { layer: L, t: time, o, staged, revision: B.stageRevision, version: World.version, guides };
    // what a module changes in the built world for this frame only (things reacting to the walker, in play.js)
    for (const x of extras) x.staged?.(B, view, cam);
    if (remote) { lowPreview = false; shadowFrame = -1; B.scene.updateMatrixWorld(true); return drawRemote(o, staged, guides); }
    const film = view === 'film', W = canvas.width, H = canvas.height;
    let camera = cam;
    if (film) camera = staged.cam; else { cam.aspect = W / H; cam.updateProjectionMatrix(); }
    // what is picked: the gizmo on it and a box round it, in the free view
    const node = selId ? findNode(selId) : null;
    if (looking() || extras.some(x => x.ownsGizmo?.())) { if (looking() && gizmo.object) gizmo.detach(); }
    else if (node && gizmo.object !== node) gizmo.attach(node); else if (!node && gizmo.object) gizmo.detach();
    const helpers = [];
    // no grid or gizmo in a view drawn as filmed (path traced)
    if (!film && !shooting && !extras.some(x => x.helpers && !x.helpers())) { grid.position.set(0, staged.ground + 1, 0); helpers.push(grid); if (node) { const b = boxOf(node); if (b) { box.box.copy(b); helpers.push(box); } if (!looking()) helpers.push(gizmo.getHelper()); } }
    if (!film && !shooting) for (const x of extras) x.overlay?.(helpers, B);
    for (const x of helpers) B.scene.add(x);
    // the frame: as filmed (in the film view, or with a mode such as path tracing), else lit plainly and fast
    const fw = film ? Math.round(Math.min(W, H * S.w / S.h)) : W, fh = film ? Math.round(fw * S.h / S.w) : H;
    const ratio = !film && !tracing && !shooting && moving && W * H > 320 * 240
      ? Math.max(.5, Math.min(.78, 1 / pr)) : 1;
    const rw = Math.max(1, Math.round(fw * ratio)), rh = Math.max(1, Math.round(fh * ratio));
    lowPreview = ratio < 1;
    if (R.domElement.width !== rw || R.domElement.height !== rh) R.setSize(rw, rh, false);
    // The light and shadow casters have not changed in a camera-only frame.
    // Restore the renderer's setting even if a plug-in's draw throws.
    const auto = R.shadowMap.autoUpdate;
    try {
      if (reuse && !shooting) R.shadowMap.autoUpdate = false;
      const special = extras.find(x => x.render?.(L, o, time, B, camera, rw, rh, film));
      if (!special) { if (film) World.shoot(B, camera, o, time, rw, rh); else R.render(B.scene, camera); }
      shadowFrame = R.info.render.frame;
    } finally { R.shadowMap.autoUpdate = auto; for (const x of helpers) B.scene.remove(x); }
    g2.fillStyle = '#0d0e11'; g2.fillRect(0, 0, W, H);
    g2.drawImage(R.domElement, (W - fw) / 2, (H - fh) / 2, fw, fh);
  }
  // Drawn by Riptide's server: the scene is built here (to know what a click lands on) but drawn there; the grid and
  // the box round what is picked come back in its picture, and only the handles (the gizmo, an edit's points and
  // lines, a camera's guide) are drawn here, over it.
  let shown = null;
  function viewSpec(o, staged, guides, plain = false) {
    const film = view === 'film', W = canvas.width, H = canvas.height, tracing = extras.some(x => x.tracing?.());
    const fw = film ? Math.round(Math.min(W, H * S.w / S.h)) : W, fh = film ? Math.round(fw * S.h / S.w) : H;
    const node = selId ? findNode(selId) : null, bare = plain || film || tracing;
    if (!film) { cam.aspect = fw / fh; cam.updateProjectionMatrix(); }
    return { layer: L.id, t: time, w: fw, h: fh, mode: tracing ? 'path' : film ? 'film' : 'free', guides: !bare && guides, grid: bare ? null : 1, box: !bare && node ? selId : null,
      camera: film ? null : { position: cam.position.toArray(), quaternion: cam.quaternion.toArray(), fov: cam.fov, near: cam.near, far: cam.far } };
  }
  function drawRemote(o, staged, guides) {
    const spec = viewSpec(o, staged, guides), film = view === 'film', W = canvas.width, H = canvas.height, { w: fw, h: fh } = spec;
    const v = World.remote.sceneView(spec, () => { requestDraw(); });
    g2.fillStyle = '#0d0e11'; g2.fillRect(0, 0, W, H);
    if (v.img) g2.drawImage(v.img, (W - fw) / 2, (H - fh) / 2, fw, fh);
    else { g2.fillStyle = 'rgba(255,255,255,.5)'; g2.font = '13px system-ui, sans-serif'; g2.textAlign = 'center'; g2.fillText('Drawing on Riptide\'s server…', W / 2, H / 2); }
    shown = { fw, fh };
    // the handles, drawn here over the server's picture
    const node = selId ? findNode(selId) : null;
    if (looking() || extras.some(x => x.ownsGizmo?.())) { if (looking() && gizmo.object) gizmo.detach(); }
    else if (node && gizmo.object !== node) gizmo.attach(node); else if (!node && gizmo.object) gizmo.detach();
    if (film || spec.mode === 'path') return;
    const helpers = []; if (node && !looking()) helpers.push(gizmo.getHelper());
    for (const x of extras) x.overlay?.(helpers, B);
    if (!helpers.length) return;
    const R = World.remote.overlay(); if (!R) return;
    if (R.domElement.width !== fw || R.domElement.height !== fh) R.setSize(fw, fh, false);
    const s = new T.Scene(), was = helpers.map(x => x.parent);
    for (const x of helpers) s.add(x);
    R.clear(); R.render(s, cam);
    helpers.forEach((x, i) => { s.remove(x); if (was[i]) was[i].add(x); });
    g2.drawImage(R.domElement, (W - fw) / 2, (H - fh) / 2, fw, fh);
  }
  // a screenshot: the view drawn again without the grid, box and handles, at the viewport's full pixel size
  // (the film view keeps only its frame, without the bars round it)
  let shooting = false;
  function shoot() {
    if (!L) return;
    const vp = wrap.querySelector('.vp'), pr = Math.min(2, devicePixelRatio || 1);
    if (World.remote?.on) return shootRemote();
    shooting = true; try { draw(vp.clientWidth, vp.clientHeight, pr); } finally { shooting = false; }
    const R = World.renderer, fw = R.domElement.width, fh = R.domElement.height;
    const oc = document.createElement('canvas'); oc.width = fw; oc.height = fh;
    oc.getContext('2d').drawImage(canvas, (canvas.width - fw) / 2, (canvas.height - fh) / 2, fw, fh, 0, 0, fw, fh);
    save(oc);
  }
  async function shootRemote() {
    const o = state(L, time), spec = viewSpec(o, null, false, true);
    status('Drawing the screenshot on Riptide\'s server…');
    let out; try { out = await World.remote.sceneShot({ ...spec, final: true, budget: 1500 }); } catch (e) { return status('Could not make the screenshot: ' + e.message); }
    const oc = document.createElement('canvas'); oc.width = spec.w; oc.height = spec.h; oc.getContext('2d').drawImage(out.img, 0, 0);
    save(oc);
  }
  function save(oc) {
    const fw = oc.width, fh = oc.height;
    requestDraw();   // put the grid and handles back
    const name = `${(typeof projectName !== 'undefined' && projectName) || 'Untitled'} - ${L.name} ${time.toFixed(2)}s.png`;
    oc.toBlob(blob => { if (!blob) return status('Could not make the screenshot');
      const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name }); a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1e4);
      status(`Saved ${name} · ${fw}×${fh}`); }, 'image/png');
  }
  function findNode(id) { if (isLay(id)) return B?.members?.find(n => n.userData.layerId === id.slice(2)) || null;
    let hit = null; B?.props?.traverse(n => { if (!hit && n.userData.partId === id && !n.isMesh) hit = n; }); return hit; }
  // a camera prop (or any part of one): it floats where it is put, and nothing lands on it
  const cameraPart = n => { for (let x = n; x; x = x.parent) { if (x.userData?.guide) return true;
    if (x.userData?.partId != null) { const f = World.findPart(objs(), x.userData.partId); if (f?.P?.type === 'camera') return true; } } return false; };
  // snapping: what was moved comes down (or up) onto the highest surface under it, else the ground; lights and
  // cameras stay where they are put
  function drop() {
    const n = gizmo.object; if (!n || !B || sel()?.type === 'light' || sel()?.type === 'camera' || sel()?.type === 'cloth' || cameraPart(n)) return;
    // the gizmo on a bone (a pose) or an edit's points: nothing to drop
    if (n.isBone || (n.userData.partId == null && n.userData.layerId == null)) return;
    n.updateMatrixWorld(true);
    const b3 = new T.Box3().setFromObject(n); if (b3.isEmpty()) return;
    const mine = new Set(); n.traverse(x => mine.add(x));
    const others = [...(B.props ? [B.props] : []), ...(B.members || []), ...(B.solid || [])], ray = new T.Raycaster(), c = b3.getCenter(new T.Vector3()), sz = b3.getSize(new T.Vector3());
    let top = gnd;
    // ground a module lays down that knows its own height (shaped land): its height under the middle, even when the
    // prop is sunk into it
    for (const s of B.solid || []) { const h = s.userData.heightAt?.(c.x, c.z); if (Number.isFinite(h) && h > top) top = h; }
    // the middle and four points in from the corners, cast down from halfway up it
    for (const [fx, fz] of [[0, 0], [-.35, -.35], [.35, -.35], [-.35, .35], [.35, .35]]) {
      ray.set(new T.Vector3(c.x + fx * sz.x, b3.min.y + sz.y / 2, c.z + fz * sz.z), new T.Vector3(0, -1, 0));
      const hit = ray.intersectObjects(others, true).find(h => !mine.has(h.object) && h.object.visible && !cameraPart(h.object));
      if (hit && hit.point.y > top) top = hit.point.y;
    }
    n.position.y += top - b3.min.y; n.updateMatrixWorld(true);
  }
  // Read-only hit test, also used by contextual Help: never calls select.
  function pickId(e, forHelp = false) {
    if (!B || (view !== 'free' && !forHelp)) return null;
    const r = canvas.getBoundingClientRect(), ray = new T.Raycaster();
    let camera = cam, x=e.clientX-r.left, y=e.clientY-r.top, w=r.width, h=r.height;
    if (forHelp && view === 'film') {
      camera = stagedView?.staged?.cam; if (!camera || !S.w || !S.h) return null;
      const fw=Math.min(w,h*S.w/S.h),fh=fw*S.h/S.w;
      x-=(w-fw)/2;y-=(h-fh)/2;w=fw;h=fh;
    }
    if (!w || !h || x<0 || x>w || y<0 || y>h) return null;
    ray.setFromCamera(new T.Vector2(x/w*2-1,-y/h*2+1),camera);
    const hits = ray.intersectObjects([B.props, ...(B.members || [])], true);
    let id = null;
    for (const h of hits) { if (forHelp && !seen(h.object)) continue; let n = h.object; while (n && !n.userData.partId && !n.userData.layerId) n = n.parent;
      if (n) { id = n.userData.layerId ? 'L:' + n.userData.layerId : n.userData.partId; break; } }
    return id;
  }
  function pick(e) {
    if (!B || view !== 'free') return;
    let id = pickId(e);
    // Alt picks the group a part is in
    if (id && e.altKey) { const f = World.findPart(objs(), id); if (f?.parent) id = f.parent.id; }
    select(id);
  }
  function select(id) { selId = id; if (!id) gizmo.detach(); renderTree(); renderInsp(); requestDraw(); }

  // ----- what the gizmo moved, into the prop: its value, or its key at the playhead -----
  function setVal(P, prop, v) {
    const ks = P.keys?.[prop];
    if (Array.isArray(ks) && ks.length) { const t = Math.round(wt() * 1000) / 1000, k = ks.find(k => Math.abs(k.t - t) < .005);
      if (k) k.v = v; else { ks.push({ t, v, ease: 'easeInOut' }); ks.sort((a, b) => a.t - b.t); } }
    else P[prop] = v;
  }
  // a 3D layer's own place, turn and scale (in the editor's pixels and degrees), keyed at the playhead if it is keyed
  function layerVals(n) {
    const e = new T.Euler().setFromQuaternion(n.quaternion, 'XYZ');
    return { x: r3(n.position.x + S.w / 2), y: r3(S.h / 2 - n.position.y), z: r3(-n.position.z),
      rotX: r3(-rad(e.x)), rotY: r3(rad(e.y)), rotation: r3(-rad(e.z)), scale: r3(n.scale.z) };
  }
  function setLayer(Y, vals) {
    for (const [k, v] of Object.entries(vals)) { if (fixed(Y, k)) continue;
      if (Y.keys[k]?.length) setKey(Y, k, time, v, 'easeInOut'); else Y.p[k] = v; }
  }
  function writeBack() {
    const Y = selLayer(); if (Y) { if (gizmo.object) setLayer(Y, layerVals(gizmo.object)); return; }
    const P = sel(), n = gizmo.object; if (!P || !n) return;
    // the gizmo on something else (points of a mesh being edited) moves only that
    if (n.userData.partId !== P.id) return;
    // someone given directions: the whole route moves with them, and they keep the turns their directions give
    if (P.plan && World.planShift?.(P, [n.position.x / M, n.position.y / M, n.position.z / M])) {
      P.at[1] = r3(n.position.y / M); const s = [r3(n.scale.x), r3(n.scale.y), r3(n.scale.z)]; setVal(P, 'scale', s.every(v => v === s[0]) ? s[0] : s); return;
    }
    setVal(P, 'at', [r3(n.position.x / M), r3(n.position.y / M), r3(n.position.z / M)]);
    const e = new T.Euler().setFromQuaternion(n.quaternion, 'YXZ');
    setVal(P, 'turn', [r3(rad(e.x)), r3(rad(e.y)), r3(rad(e.z))]);
    const s = [r3(n.scale.x), r3(n.scale.y), r3(n.scale.z)];
    setVal(P, 'scale', s.every(v => v === s[0]) ? s[0] : s);
  }

  // ----- the outliner -----
  function renderTree() {
    const rows = [];
    const walk = (list, depth) => { for (const P of list || []) { rows.push(`<div class="row${P.id === selId ? ' on' : ''}${P.hidden ? ' off' : ''}" data-id="${P.id}" style="padding-left:${10 + depth * 14}px">
      <span class="ty">${P.type === 'light' ? '☀' : P.type === 'group' ? '▾' : P.type === 'camera' ? '⌖' : '◆'}</span><span class="n">${esc(nameOf(P))}</span>${P.type === 'camera' && L.p.defaultCam === P.id ? '<i class="dft" title="The default camera: it films unless a cut says otherwise">Default</i>' : ''}${P.keys && Object.values(P.keys).some(k => k?.length) ? '<i class="kd" title="Keyframed"></i>' : ''}
      <button class="eye" data-eye="${P.id}" title="${P.hidden ? 'Show' : 'Hide'}  H">${P.hidden ? '○' : '●'}</button></div>`); walk(P.children, depth + 1); } };
    walk(objs(), 0);
    const lays = layers3d();
    if (lays.length) { rows.push('<div class="hd">3D layers</div>');
      for (const Y of lays) rows.push(`<div class="row${'L:' + Y.id === selId ? ' on' : ''}${Y.hidden ? ' off' : ''}" data-id="L:${Y.id}" style="padding-left:10px" title="A layer of its own: its shape and look are in its Design panel">
        <span class="ty">${Y.type === 'model' ? '▣' : '◇'}</span><span class="n">${esc(Y.name)}</span>${Object.values(Y.keys || {}).some(k => k?.length) ? '<i class="kd" title="Keyframed"></i>' : ''}</div>`); }
    wrap.querySelector('.tree').innerHTML = rows.join('') || `<div class="empty">${pinned ? 'Nothing yet. Add a shape from the bar up top.' : 'No props yet. Add one from + Add.'}</div>`;
  }

  // ----- the inspector: the picked prop, or the world -----
  const num = (k, v, step = .01, label = k) => `<label class="f"><span>${label}</span><input data-k="${k}" type="number" step="${step}" value="${v ?? ''}"></label>`;
  const vec = (k, v, label, step) => { const has = sel()?.keys?.[k]?.length, here = sel()?.keys?.[k]?.some(x => Math.abs(x.t - wt()) < .005);
    return `<div class="vec"><div class="vh"><span>${label}</span><button class="key${has ? ' has' : ''}${here ? ' here' : ''}" data-key="${k}" title="${here ? 'Remove the key here' : 'Key it at the playhead'}">◆</button></div>
      <div class="v3">${[0, 1, 2].map(i => `<input data-k="${k}" data-i="${i}" type="number" step="${step}" value="${r3(v[i] ?? 0)}">`).join('')}</div></div>`; };
  const isMaterialField = k => Object.hasOwn(World.MATERIAL_FIELDS, k);
  function matControl(P, k, [label, max, hint]) {
    const v = World.materialValue(P, k, wt()), has = P.keys?.[k]?.length,
      here = P.keys?.[k]?.some(x => Math.abs(x.t - wt()) < .005);
    return `<div class="vec mat-tune"><div class="vh"><label for="scene-mat-${k}" title="${hint}">${label}</label>
      <output for="scene-mat-${k}">${v.toFixed(2)}</output>${pinned ? '' : `<button class="key${has ? ' has' : ''}${here ? ' here' : ''}" data-key="${k}" title="${here ? 'Remove the key here' : 'Key it at the playhead'}" aria-label="Key ${label} at the playhead">◆</button>`}</div>
      <input id="scene-mat-${k}" data-k="${k}" type="range" min="0" max="${max}" step=".01" value="${v}"></div>`;
  }
  function updateMaterialControls() {
    const P = sel(), el = wrap?.querySelector('.insp');
    if (!P || el?.dataset.for !== P.id) return;
    for (const i of el.querySelectorAll('.mat-tune input')) {
      const k = i.dataset.k, v = World.materialValue(P, k, wt());
      if (document.activeElement !== i || playing) i.value = v;
      i.closest('.mat-tune').querySelector('output').textContent = v.toFixed(2);
      const b = i.closest('.mat-tune').querySelector('.key');
      b?.classList.toggle('here', !!P.keys?.[k]?.some(x => Math.abs(x.t - wt()) < .005));
      if (b) b.title = b.classList.contains('here') ? 'Remove the key here' : 'Key it at the playhead';
    }
  }
  function cur(P, prop, base) { const ks = P.keys?.[prop]; if (!ks?.length) return base;
    const n = gizmo.object; if (n && sel() === P) { if (prop === 'at') return [n.position.x / M, n.position.y / M, n.position.z / M];
      if (prop === 'turn') { const e = new T.Euler().setFromQuaternion(n.quaternion, 'YXZ'); return [rad(e.x), rad(e.y), rad(e.z)]; }
      if (prop === 'scale') return [n.scale.x, n.scale.y, n.scale.z]; }
    return base; }
  // a 3D layer, in metres from the world's centre and its ground like the props; it is turned and scaled in the editor's own terms
  function layerInsp(el, Y, valuesOnly) {
    const n = findNode('L:' + Y.id), o = state(Y, time);
    const at = n ? [n.position.x / M, (n.position.y - gnd) / M, n.position.z / M] : [(o.x - S.w / 2) / M, (S.h / 2 - o.y - gnd) / M, -(+o.z || 0) / M];
    const turn = [+o.rotX || 0, +o.rotY || 0, +o.rotation || 0], v = n ? layerVals(n) : null;
    if (v) { turn[0] = v.rotX; turn[1] = v.rotY; turn[2] = v.rotation; }
    const sc = v ? v.scale : +o.scale || 1;
    if (valuesOnly && el.dataset.for === 'L:' + Y.id) { for (const i of el.querySelectorAll('input[data-k][data-i]')) if (document.activeElement !== i)
      i.value = r3(i.dataset.k === 'at' ? at[+i.dataset.i] : i.dataset.k === 'turn' ? turn[+i.dataset.i] : sc); return; }
    el.dataset.for = 'L:' + Y.id;
    const nokey = s => s.replace(/<button class="key[^>]*>◆<\/button>/, '');
    el.innerHTML = `<div class="hd">${esc(Y.name)}</div>` + nokey(vec('at', at, 'Position m', .01)) + nokey(vec('turn', turn, 'Turn ° (X, Y, Z)', 1))
      + num('scale', r3(sc), .01, 'Scale') + `<p class="note">A ${Y.type === 'model' ? 'model' : '3D shape'} layer in this world. Its shape, size, look and keyframes are in its Design panel.</p>`;
  }
  function onLayerInsp(Y, i) {
    const k = i.dataset.k, v = +i.value; if (!isFinite(v)) return;
    const vals = {};
    if (k === 'scale') vals.scale = v;
    else if (k === 'at') { const j = +i.dataset.i; if (j === 0) vals.x = r3(v * M + S.w / 2); else if (j === 1) vals.y = r3(S.h / 2 - (v * M + gnd)); else vals.z = r3(-v * M); }
    else if (k === 'turn') vals[['rotX', 'rotY', 'rotation'][+i.dataset.i]] = v;
    else return;
    setLayer(Y, vals); requestDraw(); refresh();
  }
  function renderInsp(valuesOnly = false) {
    const el = wrap.querySelector('.insp'), P = sel(), Y = selLayer();
    if (Y) return layerInsp(el, Y, valuesOnly);
    if (valuesOnly && P && el.dataset.for === P.id) { for (const i of el.querySelectorAll('input[data-k][data-i]')) if (document.activeElement !== i) {
      const k = i.dataset.k, v = k === 'at' ? cur(P, 'at', P.at || [0, 0, 0]) : k === 'turn' ? cur(P, 'turn', P.turn || [0, 0, 0]) : k === 'scale' ? cur(P, 'scale', [].concat(P.scale ?? 1)) : null;
      if (v) i.value = r3(k === 'scale' && v.length === 1 ? v[0] : v[+i.dataset.i]); } return; }
    el.dataset.for = P?.id || '';
    if (!P && pinned) { el.innerHTML = extras.map(x => x.emptyInspector?.(L) || '').join(''); return; }
    if (!P) { el.innerHTML = `<div class="hd">World</div><p class="note">Pick a prop in the viewport or the outliner to move, turn and change it. The world's sky, ground, air and lens are in its layer's Design panel.</p>
      <div class="acts"><button class="tb small" data-act="add">+ Add a prop</button></div>` + extras.map(x => x.worldInspector?.(L) || '').join(''); return; }
    const at = cur(P, 'at', P.at || [0, 0, 0]), turn = cur(P, 'turn', P.turn || [0, 0, 0]), sc = [].concat(cur(P, 'scale', P.scale ?? 1)), s3 = sc.length === 1 ? [sc[0], sc[0], sc[0]] : sc;
    const t = P.type || 'group', dflt = World.partDefaults?.[t]?.(P) || {}, size = P.size || dflt.size || [1, 1, 1];
    let h = `<div class="hd">${esc(nameOf(P))}</div><label class="f wide"><span>Name</span><input data-k="name" value="${esc(P.name || '')}" placeholder="${esc(nameOf(P))}"></label>`;
    for (const x of extras) h += x.inspectorTop?.(P) || '';
    if (!pinned) h += vec('at', at, 'Position m', .01) + vec('turn', turn, 'Turn °', 1) + vec('scale', s3, 'Scale', .01);
    if (!pinned && !['group', 'light', 'model', 'mesh', 'sketch', 'camera', 'car', 'person', 'fx', 'liquid', 'cloth', 'joint', 'robot'].includes(t)) {
      const lab = t === 'cylinder' || t === 'cone' ? ['Diameter', 'Height', ''] : t === 'torus' ? ['Ring', '', 'Tube'] : t === 'label' ? ['Width', 'Height', ''] : t === 'capsule' ? ['Diameter', 'Length', ''] : ['Width', 'Height', 'Depth'];
      h += `<div class="vec"><div class="vh"><span>Size m</span></div><div class="v3">${[0, 1, 2].map(i => lab[i] ? `<input data-k="size" data-i="${i}" type="number" step=".01" title="${lab[i]}" value="${r3(+size[i] || 1)}">` : '<span></span>').join('')}</div></div>`;
    }
    if (t === 'box') h += num('round', P.round || 0, .005, 'Corners m');
    if (t === 'truss') h += num('bays', P.bays || 8, 1, 'Bays') + num('rod', P.rod || .02, .002, 'Rod m') + num('taper', P.taper || 0, .05, 'Taper');
    if (t === 'label') h += `<label class="f wide"><span>Text</span><textarea data-k="text" rows="3">${esc(P.text || '')}</textarea></label>
      <label class="f"><span>Ink</span><input data-k="color" type="color" value="${P.color || '#f2f2f2'}"></label><label class="f"><span>Back</span><input data-k="background" type="color" value="${P.background || '#050505'}"></label>`;
    if (t === 'light') h += `<label class="f"><span>Kind</span><select data-k="light"><option value="point"${P.light !== 'spot' ? ' selected' : ''}>Point</option><option value="spot"${P.light === 'spot' ? ' selected' : ''}>Spot</option></select></label>
      <label class="f"><span>Colour</span><input data-k="color" type="color" value="${P.color || '#ffffff'}"></label>${num('power', P.power ?? 100, 5, 'Power')}${P.light === 'spot' ? num('angle', P.angle ?? 35, 1, 'Cone °') + num('soft', P.soft ?? 40, 5, 'Soft %') : ''}`;
    if (!['group', 'light', 'label', 'model', 'camera', 'person', 'fx', 'liquid', 'softbox', 'flock', 'decal'].includes(t)) {
      const fins = [...World.FINISHES, ...(World.extraFinishes?.() || [])];
      h += (t === 'cloth' && P.fabric ? '' : `<label class="f wide"><span>Finish</span><select data-k="finish">${fins.map(f => `<option value="${esc(f)}"${(P.finish || dflt.finish || 'plastic') === f ? ' selected' : ''}>${esc(World.finishName?.(f) || f)}</option>`).join('')}</select></label>`) + `<label class="f"><span>Colour</span><input data-k="color" type="color" value="${P.color || dflt.color || '#' + World.lin(World.FINISH_LOOKS[P.finish || 'plastic']?.color || '#cccccc').getHexString(T.SRGBColorSpace)}"></label>${World.materialProps(P) || (t === 'cloth' && P.fabric) ? '' : num('glow', P.glow || 0, .1, 'Glow')}`;
    }
    if (World.materialProps(P)) {
      h += '<div class="hd">Surface</div>' + Object.entries(World.MATERIAL_FIELDS).map(([k, spec]) => matControl(P, k, spec)).join('');
      h += '<p class="note">Drag to see the finish change on this object.' + (pinned ? '' : ' Use ◆ and the shot scrubber to animate each control.') + '</p>';
    }
    if (!pinned) h += vec('spin', P.spin || [0, 0, 0], 'Spin °/s', 1).replace(/<button class="key[^>]*>◆<\/button>/, '') + num('bob', P.bob || 0, .01, 'Bob m');
    h += `<div class="acts"><button class="tb small" data-act="dup" title="Ctrl D">Duplicate</button>${t === 'cloth' ? '' : '<button class="tb small" data-act="wrap">Group it</button>'}
      ${t === 'group' && P.children?.length ? '<button class="tb small" data-act="ungroup">Ungroup</button>' : ''}<button class="tb small" data-act="del" title="Delete">Delete</button></div>`;
    for (const x of extras) h += x.inspector?.(P) || '';
    el.innerHTML = h;
  }
  function onInsp(e, record = true) {
    const i = e.target, k = i.dataset.k, Y = selLayer(); if (Y && k) { if (record) onLayerInsp(Y, i); return; }
    const P = sel(); if (!P) { if (!k && extras.some(x => x.worldInput?.(i))) { requestDraw(); if (record) { refresh(); renderInsp(); } } return; }
    // a module's own controls (a character's list of acts): it changes the prop itself
    if (!k) { if (extras.some(x => x.input?.(i, P))) { requestDraw(); if (record) { refresh(); renderInsp(); } } return; }
    let v = i.type === 'number' ? +i.value : i.value;
    if (i.dataset.i != null) { const idx = +i.dataset.i;
      const base = k === 'at' ? cur(P, 'at', P.at || [0, 0, 0]) : k === 'turn' ? cur(P, 'turn', P.turn || [0, 0, 0]) : k === 'scale' ? [].concat(cur(P, 'scale', P.scale ?? 1)) : (P[k] || (k === 'offset' ? [0, 1.5, 4] : k === 'size' ? [...(World.partDefaults?.[P.type]?.(P)?.size || [1, 1, 1])] : [0, 0, 0]));
      const arr = (base.length === 1 ? [base[0], base[0], base[0]] : [...base]).map(Number); arr[idx] = v; v = arr; }
    if (World.materialProps(P) && isMaterialField(k) && i.type === 'range') {
      const value = Math.max(0, Math.min(World.MATERIAL_FIELDS[k][1], +v));
      if (!Number.isFinite(value)) return;
      setVal(P, k, value);
      i.closest('.mat-tune').querySelector('output').textContent = value.toFixed(2);
      requestDraw(); if (record) { refresh(); updateMaterialControls(); } return;
    }
    if (['at', 'turn', 'scale'].includes(k)) setVal(P, k, k === 'scale' && v.every(x => x === v[0]) ? v[0] : v);
    else if (k === 'name') { if (v) P.name = v; else delete P.name; renderTree(); }
    else P[k] = v;
    if (k === 'finish' || k === 'light' || (P.type === 'liquid' && (k === 'from' || k === 'kind')) || (P.type === 'structure' && k === 'build') || (P.type === 'blocky' && ['hold', 'holdLeft', 'hat', 'skin'].includes(k)) || (P.type === 'person' && (k === 'body' || k === 'gesture')) || (P.type === 'toon' && ['build', 'outfit', 'style'].includes(k)) || (P.type === 'camera' && k === 'follow') || (P.type === 'scenery' && k === 'kind') || extras.some(x => x.rerender?.(P, k))) renderInsp();
    requestDraw(); if (record) refresh();
  }

  // ----- actions -----
  const clone = P => { const c = structuredClone(P); const re = n => { n.id = null; (n.children || []).forEach(re); }; re(c); return c; };
  function add(kind) {
    const spec = ADD.find(a => a[0] === kind); if (!spec) return;
    const P = { type: spec[2].type || kind, ...structuredClone(spec[2]) };
    // in front of where the view looks, standing on the ground
    const tgt = orbit.target, up = P.type === 'light' ? 2.5 : P.turn && P.type === 'truss' ? .5 : (P.size?.[1] || .5) / 2;
    P.at = [r3(tgt.x / M), r3(up), r3(tgt.z / M)];
    const host = P.type !== 'cloth' && sel()?.type === 'group' ? (sel().children ||= []) : objs();
    // a second camera is Camera 2, so a cut list and the default camera can tell them apart
    if (P.type === 'camera') { let n = 0; const walk = list => { for (const Q of list || []) { if (Q.type === 'camera') n++; walk(Q.children); } }; walk(objs()); if (n) P.name = `Camera ${n + 1}`; }
    host.push(P); World.ensureIds(objs()); selId = P.id; renderTree(); renderInsp(); requestDraw(); refresh();
  }
  function act(a, btn) {
    const f = found();
    if (a === 'add') return UI.menu(btn, ADD.map(([value, label]) => ({ value, label })), null, add);
    if (a === 'done') return close();
    if (a === 'shot') return shoot();
    if (a === 'play') return playing ? stopPlay() : startPlay();
    if (a === 'snap') { snap = !snap; btn?.classList.toggle('on', snap); return; }
    if (a === 'speedlock') { ghost.speedLock = !ghost.speedLock; btn?.classList.toggle('on', ghost.speedLock);
      try { localStorage.setItem(SPEED_LOCK_KEY, ghost.speedLock ? '1' : '0'); } catch { /* private mode: it lasts this session */ }
      return; }
    if (!f) return;
    if (a === 'dup') { const c = clone(f.P); if (Array.isArray(c.at)) c.at = [c.at[0] + .3, c.at[1], c.at[2]]; f.list.splice(f.list.indexOf(f.P) + 1, 0, c); World.ensureIds(objs()); selId = c.id; }
    if (a === 'del') { f.list.splice(f.list.indexOf(f.P), 1); selId = null; gizmo.detach(); }
    if (a === 'wrap' && f.P.type !== 'cloth') { const g = { type: 'group', name: 'Group', at: f.P.at || [0, 0, 0], children: [f.P] }; f.P.at = [0, 0, 0]; f.list.splice(f.list.indexOf(f.P), 1, g); World.ensureIds(objs()); selId = g.id; }
    if (a === 'ungroup') { const at = f.P.at || [0, 0, 0]; const kids = f.P.children.map(c => ({ ...c, at: (c.at || [0, 0, 0]).map((v, i) => +v + (+at[i] || 0)) }));
      f.list.splice(f.list.indexOf(f.P), 1, ...kids); selId = kids[0]?.id || null; }
    renderTree(); renderInsp(); requestDraw(); refresh();
  }
  function onClick(e) {
    const b = e.target.closest('button, .row'); if (!b || !wrap.contains(b)) return;
    if (b.dataset.tool) { gizmo.setMode(b.dataset.tool); tools(); return; }
    if (b.dataset.view) { setView(b.dataset.view); return; }
    if (b.dataset.eye) { const f = World.findPart(objs(), b.dataset.eye); if (f) { f.P.hidden = !f.P.hidden; if (!f.P.hidden) delete f.P.hidden; renderTree(); requestDraw(); refresh(); } return; }
    if (b.dataset.key) { const P = sel(); if (!P) return; const k = b.dataset.key, t = Math.round(wt() * 1000) / 1000;
      P.keys ||= {}; const ks = (P.keys[k] ||= []), at = ks.findIndex(x => Math.abs(x.t - t) < .005);
      const now = isMaterialField(k) ? World.materialValue(P, k, t) : cur(P, k, k === 'scale' ? [].concat(P.scale ?? 1) : P[k] || [0, 0, 0]);
      const v = !Array.isArray(now) ? r3(+now) : k === 'scale' && (now.length === 1 || now.every(x => r3(x) === r3(now[0]))) ? r3(now[0]) : now.map(r3);
      if (at >= 0) ks.splice(at, 1); else { ks.push({ t, v, ease: 'easeInOut' }); ks.sort((a, b) => a.t - b.t); }
      if (!ks.length) delete P.keys[k];
      renderTree(); renderInsp(); requestDraw(); refresh(); return; }
    if (b.dataset.act) { act(b.dataset.act, b); return; }
    if (b.dataset.id) select(b.dataset.id);
    const x = extras.find(x => x.click?.(b)); if (x) requestDraw();
  }
  function tools() { for (const b of wrap.querySelectorAll('[data-tool]')) b.classList.toggle('on', b.dataset.tool === gizmo.mode);
    for (const b of wrap.querySelectorAll('[data-view]')) b.classList.toggle('on', b.dataset.view === view); }
  function onKey(e) {
    if (!wrap || wrap.hidden) return;
    if (pinned && (document.querySelector('.modal-wrap, .palette') || (e.altKey && /^Digit[0-9]$/.test(e.code))
      || ((e.metaKey || e.ctrlKey) && !/^[zdy]$/i.test(e.key) && !(typeof Mesh !== 'undefined' && Mesh.state?.editing && /^[br]$/i.test(e.key))))) return;
    if (e.target.closest?.('input, textarea, select')) { if (e.key === 'Escape') e.target.blur(); return; }
    if (extras.some(x => x.key?.(e))) { e.preventDefault(); e.stopPropagation(); return; }
    const k = e.key.toLowerCase(), mod = e.metaKey || e.ctrlKey; let used = true;
    if (looking() && !mod && /^(Key[WASDQE]|Shift(Left|Right)|Space)$/.test(e.code) && !(e.code === 'Space' && view === 'ghost')) { ghost.keys.add(e.code); e.preventDefault(); e.stopPropagation(); return; }
    if (k === 'r' && !mod && looking()) toggleTake();
    else if (k === 'escape' && looking()) setView('free');
    else if (k === 'v' && !mod && e.shiftKey) setView(view === 'walk' ? 'free' : 'walk');
    else if (k === 'v' && !mod) setView(view === 'ghost' ? 'free' : 'ghost');
    else if (k === 'escape') { if (selId) select(null); else if (!pinned) close(); }
    else if ((k === 'g' || k === 'w') && !mod) gizmo.setMode('translate');
    else if ((k === 'r' || k === 'e') && !mod) gizmo.setMode('rotate');
    else if (k === 's' && !mod) gizmo.setMode('scale');
    else if (mod && k === 'd') act('dup');
    else if (k === 'delete' || k === 'backspace' || k === 'x' && !mod) act('del');
    else if (k === 'h' && !mod && sel()) { const P = sel(); P.hidden = !P.hidden; if (!P.hidden) delete P.hidden; renderTree(); requestDraw(); refresh(); }
    else if (k === 'f' && selId) { const n = findNode(selId); if (n) { const b3 = new T.Box3().setFromObject(n), c = b3.getCenter(new T.Vector3()), r = Math.max(30, b3.getSize(new T.Vector3()).length());
      cam.position.sub(orbit.target).setLength(r * 1.6).add(c); orbit.target.copy(c); orbit.update(); requestDraw(); } }
    else if (k === ' ') playing ? stopPlay() : startPlay();
    else if (mod && (k === 'z' || k === 'y')) { undoRedo(k === 'y' || e.shiftKey ? 1 : -1); relink(); }
    else used = false;
    if (used) { e.preventDefault(); e.stopPropagation(); tools(); }
    else e.stopPropagation();
  }
  function footer() { const s = wrap.querySelector('.scrub'); s.max = S.dur; s.value = time; wrap.querySelector('.tm').textContent = `${time.toFixed(2)}s / ${S.dur.toFixed(2)}s`;
    wrap.querySelector('[data-act="play"]').textContent = playing ? 'Pause' : 'Play'; updateMaterialControls(); }
  function startPlay() { playing = true; lastT = performance.now(); if (time >= S.dur - 1e-3) time = 0; hear(true); footer(); }
  function stopPlay() { playing = false; hear(); if (wrap) footer(); render(); }
  // the project's sound, started, kept in step or stopped with this view's own Play
  function hear(force) { if (typeof syncAudio === 'function') syncAudio(force); }
  // after an undo the project is a new copy: the same world in it (or the one given), what was picked if it is still there
  function relink(layer) { if (!L) return; L = layer || S.layers.find(x => x.id === L.id) || (S.model?.id === L.id ? S.model : L);
    if (selId && !isLay(selId) && !World.findPart(objs(), selId)) { selId = null; gizmo.detach(); } renderTree(); renderInsp(); requestDraw(); }
  // Model mode: the editor pinned under the main bar, its own bar in place of the header
  function pin(on) { if (!wrap) build(); pinned = !!on; wrap.classList.toggle('pinned', pinned); wrap.querySelector('.outl .hd').textContent = pinned ? 'Parts' : 'Scene'; if (L) hint(); }

  return { open, close, get layer() { return L; }, get open_() { return !!L; }, get playing() { return playing && !!L; }, get holding() { return holding; }, redraw() { requestDraw(); }, extras, refreshUI() { if (L) { renderTree(); renderInsp(); requestDraw(); } },
    helpAt:(x,y)=>pickId({clientX:x,clientY:y},true), select, get selected() { return sel(); }, get selectedId() { return selId; },
    // for tools that work in the viewport
    get api() { return { cam: view === 'film' ? null : cam, canvas, gizmo, orbit, B, findNode, view }; },
    setView: v => setView(v), add: (kind, spec, label) => { if (spec) ADD.push([kind, label || kind, spec]); }, get time() { return wt(); },
    record() { refresh(); renderTree(); renderInsp(); requestDraw(); },
    pin, relink, get pinned() { return pinned; }, get wrap() { return wrap; }, get ground() { return gnd; },
    get kinds() { return ADD.map(([k, l]) => [k, l]); }, addKind: kind => add(kind),
    get drop() { return snap; }, set drop(v) { snap = !!v; wrap?.querySelector('[data-act="snap"]')?.classList.toggle('on', snap); },
    frame(id) { const n = id ? findNode(id) : B?.props; if (!n || !cam) return; const b3 = new T.Box3().setFromObject(n); if (b3.isEmpty()) return;
      const c = b3.getCenter(new T.Vector3()), r = Math.max(30, b3.getSize(new T.Vector3()).length());
      cam.position.sub(orbit.target).setLength(r * 1.6).add(c); orbit.target.copy(c); orbit.update(); requestDraw(); },
    // where a new prop goes: on the ground, where the view looks
    spot() { const t = orbit?.target; return t ? [r3(t.x / M), 0, r3(t.z / M)] : [0, 0, 0]; } };
})();
