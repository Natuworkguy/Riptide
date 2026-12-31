// ---------- Export as a game: a 3D world as one web page anyone can walk through and play ----------
// File > Export the world as a game… writes the picked 3D world (or the first one) as a single web page: open it in
// any browser, on any computer, and you walk through the world in the first person, as in the walk view: the mouse
// or a finger looks round, the keys W A S D (or the arrows) walk, Shift runs, Space jumps, and on a phone the left
// half of the screen walks. The ground, the props, the people and the land come as they are built here, lit by the
// world's own sun and sky; what props do in the walk view comes too (doors that swing open, pickups, messages, a
// goal that ends the run with its time, jump pads). The page carries everything it needs and asks no server for
// anything, so it can be put on any web host or sent as a file. Agents use export_game.
const Game = (() => {
  const T = window.RiptideThree;
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const worldLayer = a => S.layers.find(l => l.type === 'world' && (a != null ? String(l.id) === String(a) || l.name === a : l.id === sel)) || S.layers.find(l => l.type === 'world');
  let threeText = null, licence = null;
  async function three() { return (threeText ??= await (await fetch('vendor/three/three.min.js')).text()); }
  // the 3D library's own licence goes along with it, as its licence asks
  async function notice() { return (licence ??= (await (await fetch('vendor/three/LICENSE.txt')).text()).replace(/--/g, '- -')); }
  const b64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 4096) s += String.fromCharCode.apply(null, u8.subarray(i, i + 4096)); return btoa(s); };

  // the world's light as the page needs it: the sun's way and colour, the sky above and at the horizon, the fog
  function lightOf(L, t) {
    const { B } = World.stage(L, state(L, t), t), hex = c => '#' + c.getHexString(T.SRGBColorSpace);
    const sun = B.sun.position.clone().sub(B.sun.target.position).normalize();
    const fog = B.scene.fog, M = World.M;
    return { sun: sun.toArray().map(v => +v.toFixed(4)), sunColour: hex(B.sun.color), sunPower: +B.sun.intensity.toFixed(3),
      sky: hex(B.hemi.color), ground: hex(B.hemi.groundColor), hemi: +B.hemi.intensity.toFixed(3), horizon: fog ? hex(fog.color) : hex(B.hemi.color.clone().lerp(new T.Color(1, 1, 1), .35)),
      fog: fog ? +(fog.density * M).toFixed(6) : 0, exposure: +(World.renderer?.toneMappingExposure ?? 1).toFixed(3) };
  }

  async function write(opt = {}) {
    const L = worldLayer(opt.layer); if (!L) throw new Error('there is no 3D world to make a game of: add a world first');
    const t = opt.time ?? time, out = await exportWorld(L, t, 'glb'), light = lightOf(L, t), title = String(opt.title || L.name || projectName || 'A world').trim();
    const acts = []; let rules = 0; (function walk(xs) { for (const P of Array.isArray(xs) ? xs : []) { if (P?.act?.kind) acts.push(P.act.kind); rules += (P?.rules?.length || 0) + (P?.mind?.kind ? 1 : 0) + (['hazard', 'checkpoint', 'heal'].includes(P?.act?.kind) ? 1 : 0); walk(P?.children); } })(L.p.objects);
    const data = { title, camera: out.scene.camera, ground: out.scene.world.ground, light, gravity: +out.scene.world.gravity || 9.81 };
    const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<style>
html,body{margin:0;height:100%;background:#000;overflow:hidden;font:15px/1.4 system-ui,-apple-system,Segoe UI,sans-serif;color:#fff;touch-action:none}
canvas{display:block}
#start{position:fixed;inset:0;display:grid;place-items:center;background:rgba(0,0,0,.55);z-index:5}
#start .card{max-width:420px;padding:28px 30px;background:rgba(20,22,26,.92);border-radius:14px;box-shadow:0 10px 40px rgba(0,0,0,.4)}
#start h1{margin:0 0 10px;font-size:22px}#start p{margin:0 0 14px;color:#c9ccd2}#start button{margin-top:6px;padding:10px 18px;border:0;border-radius:8px;background:#4c8dff;color:#fff;font-size:15px;cursor:pointer}
#hud{position:fixed;left:16px;top:16px;display:flex;flex-direction:column;gap:8px;z-index:3;pointer-events:none}
#hud div{background:rgba(0,0,0,.5);padding:6px 12px;border-radius:8px}
#hud div.alert.seen{background:rgba(190,30,40,.85);font-weight:700}
#hud div.hearts{color:#ff4d5e;font-size:17px;letter-spacing:2px}#hud div.hearts i{font-style:normal;color:rgba(255,255,255,.25)}#hud div.hearts.hit{background:rgba(190,30,40,.8)}
#say{position:fixed;left:50%;bottom:48px;transform:translateX(-50%);max-width:70vw;background:rgba(0,0,0,.6);padding:10px 16px;border-radius:10px;z-index:3;display:none;text-align:center}
#done{position:fixed;inset:0;display:none;place-items:center;background:rgba(0,0,0,.5);z-index:4}
#done .card{padding:24px 28px;background:rgba(20,22,26,.92);border-radius:14px;text-align:center}#done b{display:block;font-size:22px;margin-bottom:8px}
#dot{position:fixed;left:50%;top:50%;width:4px;height:4px;margin:-2px 0 0 -2px;border-radius:50%;background:rgba(255,255,255,.8);z-index:2}
#loading{position:fixed;inset:0;display:grid;place-items:center;color:#aaa;z-index:6;background:#000}
#hint{position:fixed;left:50%;bottom:110px;transform:translateX(-50%);display:none;gap:8px;align-items:center;padding:8px 12px;border-radius:8px;background:rgba(0,0,0,.6);z-index:3;cursor:pointer}#hint b{display:inline-grid;place-items:center;width:22px;height:22px;border-radius:5px;background:#fff;color:#111;font-size:13px}
</style></head><body>
<div id="loading">Loading…</div>
<div id="start"><div class="card"><h1>${esc(title)}</h1><p>Look round with the mouse, walk with W A S D or the arrows, run with Shift, jump with Space. On a phone, drag on the left to walk and on the right to look. With a game controller, the sticks walk and look, A jumps and starts, X does what E does.</p><button id="go">Play</button></div></div>
<div id="hud"></div><div id="say"></div><div id="hint"><b>E</b><span></span></div><div id="done"><div class="card"><b></b><span></span></div></div><div id="dot"></div>
<!-- ${await notice()} -->
<script>${(await three()).replace(/<\/script/gi, '<\\/script')}</script>
<script>
(() => {
  const T = window.RiptideThree, D = ${JSON.stringify(data).replace(/</g, '\\u003c')}, GLB = '${b64(out.glb)}';
  // the props' rules, as in the Walk view
  const RE = ${rules ? `(${Rules.engine.toString()})(T, 1)` : 'null'}, ruleItems = []; let pressE = false, ruleSay = null;
  // cars you drive, as in the Walk view
  const DR = ${acts.includes('drive') && typeof Drive !== 'undefined' ? `(${Drive.engine.toString()})(T, 1)` : 'null'}, cars = []; let drCam = null, drKmh = 0;
  const renderer = new T.WebGLRenderer({ antialias: true }); renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1)); renderer.setSize(innerWidth, innerHeight);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFSoftShadowMap; renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = D.light.exposure; renderer.outputColorSpace = T.SRGBColorSpace;
  document.body.appendChild(renderer.domElement);
  const scene = new T.Scene(), cam = new T.PerspectiveCamera(D.camera.fov || 60, innerWidth / innerHeight, .05, 20000);
  // the sky: the world's own colours, from overhead down to the horizon and the ground
  const sky = document.createElement('canvas'); sky.width = 16; sky.height = 256; const g = sky.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, D.light.sky); gr.addColorStop(.47, D.light.horizon); gr.addColorStop(.53, D.light.horizon); gr.addColorStop(1, D.light.ground); g.fillStyle = gr; g.fillRect(0, 0, 16, 256);
  const skyTex = new T.CanvasTexture(sky); skyTex.mapping = T.EquirectangularReflectionMapping; skyTex.colorSpace = T.SRGBColorSpace; scene.background = skyTex;
  const pm = new T.PMREMGenerator(renderer); scene.environment = pm.fromEquirectangular(skyTex).texture; scene.environmentIntensity = .9;
  if (D.light.fog > 0) scene.fog = new T.FogExp2(D.light.horizon, D.light.fog);
  const hemi = new T.HemisphereLight(D.light.sky, D.light.ground, D.light.hemi); scene.add(hemi);
  const sun = new T.DirectionalLight(D.light.sunColour, D.light.sunPower); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -60, right: 60, top: 60, bottom: -60, near: 1, far: 600 }); sun.shadow.bias = -.0004; scene.add(sun, sun.target);
  const sunDir = new T.Vector3(...D.light.sun);
  // the world
  const bin = atob(GLB), buf = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
  const solid = [], acts = [], through = new Set();
  new T.GLTFLoader().parse(buf.buffer, '', gl => {
    scene.add(gl.scene);
    gl.scene.traverse(n => {
      if (n.isMesh) { n.castShadow = n.receiveShadow = true; if (!/^Water/.test(n.name)) solid.push(n); }
      const a = n.userData?.prop?.act; if (a && a.kind) { n.updateMatrixWorld(true); acts.push({ n, a, name: n.userData.prop.name || 'Pickup', p0: n.position.clone(), q0: n.quaternion.clone(), open: 0, swing: 1 });
        if (a.kind !== 'door' && a.kind !== 'jump' && a.kind !== 'drive') n.traverse(m => { if (m.isMesh) through.add(m); });
        if (a.kind === 'drive') cars.push({ id: n.userData.prop.id, node: n, name: n.userData.prop.name || 'the car', near: +a.near || 3.5, base: { p: n.position.clone(), q: n.quaternion.clone(), v: n.visible } }); }
    });
    if (RE) { const props = [], named = new Set(); gl.scene.traverse(n => { const pr = n.userData?.prop; if (pr && pr.id != null) props.push({ n, pr }); });
      for (const { pr } of props) for (const r of pr.rules || []) for (const x of r.do || []) if (x.target != null && x.target !== '') named.add(String(x.target).toLowerCase());
      for (const { n, pr } of props) if (pr.rules?.length || pr.mind?.kind || ['hazard', 'checkpoint', 'heal'].includes(pr.act?.kind) || named.has(String(pr.id).toLowerCase()) || named.has(String(pr.name || '').toLowerCase()))
        ruleItems.push({ id: pr.id, name: pr.name, node: n, base: { p: n.position.clone(), q: n.quaternion.clone(), v: n.visible }, rules: pr.rules || [], act: !!pr.act?.kind && !['hazard', 'checkpoint', 'heal'].includes(pr.act.kind), hp: ['hazard', 'checkpoint', 'heal'].includes(pr.act?.kind) ? pr.act : null, mind: pr.mind?.kind ? pr.mind : null }); }
    document.getElementById('loading').remove(); start();
  }, e => { document.getElementById('loading').textContent = 'This world could not be opened: ' + (e?.message || e); });
  // the walker: eyes 1.7 m up, steps up onto anything knee high, stopped by walls, falling, jumping
  const eye = 1.7, step = .45, me = { p: new T.Vector3(...D.camera.pos), vy: 0, ground: false, yaw: 0, pitch: 0 };
  { const d = D.camera.dir; me.yaw = Math.atan2(-d[0], -d[2]); me.pitch = Math.asin(Math.max(-1, Math.min(1, d[1]))); }
  const start0 = me.p.clone(), keys = new Set(), ray = new T.Raycaster(), down = new T.Vector3(0, -1, 0);
  const shown = o => { for (let q = o; q; q = q.parent) if (!q.visible) return false; return true; };
  const hits = (o, d, far) => { ray.set(o, d); ray.far = far; return ray.intersectObjects(solid, false).find(h => !through.has(h.object) && shown(h.object)); };
  // what a prop that moves by itself sees and bumps into: everything solid but itself
  const own = (o, n) => { for (let q = o; q; q = q.parent) if (q === n) return true; return false; };
  const hitsBut = (o, d, far, self) => { ray.set(o, d); ray.far = far; return ray.intersectObjects(solid, false).find(h => !through.has(h.object) && shown(h.object) && !own(h.object, self)); };
  const looks = {
    clear: (a, b, self) => { const d = b.clone().sub(a), L = d.length(); return L < 1e-6 || !hitsBut(a, d.multiplyScalar(1 / L), L, self); },
    ahead: (foot, mv, self, rad, hgt) => { const L = mv.length(); if (L < 1e-9) return null; const dir = mv.clone().multiplyScalar(1 / L); let best = null;
      for (const h of [Math.min(.4, hgt * .4), Math.min(1.1, hgt * .85)]) { const x = hitsBut(foot.clone().setY(foot.y + h), dir, L + rad + .05, self); if (x && x.face && (!best || x.distance < best.distance)) best = x; }
      if (!best) return null; const n = best.face.normal.clone().transformDirection(best.object.matrixWorld); n.y = 0; return n.lengthSq() ? n.normalize() : null; },
    floor: (x, y, z, self) => { const h = hitsBut(new T.Vector3(x, y, z), down, 60, self); return h ? h.point.y : (D.ground === 'none' || D.ground === 'ocean' || D.ground === 'land' ? null : 0); },
  };
  function floorAt(p) { const h = hits(new T.Vector3(p.x, p.y - eye + step, p.z), down, step + 60); const flat = D.ground === 'none' || D.ground === 'ocean' || D.ground === 'land' ? -Infinity : 0; return Math.max(flat, h ? h.point.y : -Infinity); }
  function blocked(p, d, len) { for (const hgt of [.55, 1.2]) { const h = hits(new T.Vector3(p.x, p.y - eye + hgt, p.z), d.clone().normalize(), len + .3); if (h) return true; } return false; }
  addEventListener('keydown', e => { keys.add(e.code); if (e.code === 'Space') e.preventDefault(); if (e.code === 'KeyE') pressE = true; });
  document.getElementById('hint').addEventListener('pointerdown', e => { pressE = true; e.stopPropagation(); }); addEventListener('keyup', e => keys.delete(e.code));
  const cv = renderer.domElement;
  document.addEventListener('mousemove', e => { if (document.pointerLockElement !== cv) return; me.yaw -= e.movementX * .0022; me.pitch = Math.max(-1.45, Math.min(1.45, me.pitch - e.movementY * .0022)); });
  cv.addEventListener('click', () => { if (playing && document.pointerLockElement !== cv) cv.requestPointerLock?.(); });
  // on a touch screen: the left half walks, the right half looks
  const touch = { walk: null, look: null };
  cv.addEventListener('touchstart', e => { for (const t of e.changedTouches) { const side = t.clientX < innerWidth / 2 ? 'walk' : 'look'; if (!touch[side]) touch[side] = { id: t.identifier, x: t.clientX, y: t.clientY, dx: 0, dy: 0 }; } e.preventDefault(); }, { passive: false });
  cv.addEventListener('touchmove', e => { for (const t of e.changedTouches) for (const k of ['walk', 'look']) { const q = touch[k]; if (!q || q.id !== t.identifier) continue;
    if (k === 'look') { me.yaw -= (t.clientX - q.x) * .005; me.pitch = Math.max(-1.45, Math.min(1.45, me.pitch - (t.clientY - q.y) * .005)); q.x = t.clientX; q.y = t.clientY; } else { q.dx = t.clientX - q.x; q.dy = t.clientY - q.y; } } e.preventDefault(); }, { passive: false });
  cv.addEventListener('touchend', e => { for (const t of e.changedTouches) for (const k of ['walk', 'look']) if (touch[k]?.id === t.identifier) touch[k] = null; });
  // the run: pickups got, the clock, what is said
  const hud = document.getElementById('hud'), say = document.getElementById('say'), done = document.getElementById('done');
  let playing = false, t0 = 0, got = new Set(), finished = false, flash = null;
  const total = () => acts.filter(x => x.a.kind === 'pickup').length, clock = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
  function ending(win, text) { finished = true; const s = (performance.now() - t0) / 1000; done.querySelector('b').textContent = text; done.querySelector('span').textContent = clock(s); done.style.display = 'grid'; document.exitPointerLock?.(); }
  function start() { document.getElementById('go').onclick = () => { document.getElementById('start').remove(); playing = true; t0 = performance.now(); cv.requestPointerLock?.();
    RE?.start(ruleItems, { ...looks, say: (text, secs) => { ruleSay = { text, until: performance.now() + secs * 1000 }; }, end: ending, teleport: at => { me.p.set(at.x, at.y + eye, at.z); me.vy = 0; } }); }; requestAnimationFrame(frame); }
  function behave(dt) {
    let said = null; const feet = new T.Vector3(me.p.x, me.p.y - eye, me.p.z), w = new T.Vector3();
    for (const x of acts) {
      const { n, a } = x; (n.parent ? w.copy(x.p0).applyMatrix4(n.parent.matrixWorld) : w.copy(x.p0));
      const d = Math.hypot(feet.x - w.x, feet.z - w.z), close = d <= (+a.near || { door: 2.5, pickup: 1, message: 3, goal: 1.5, jump: .8 }[a.kind] || 1.5) && Math.abs(feet.y - w.y) <= 2.5;
      if (a.kind === 'door') {
        if (close && x.open === 0) { const z = new T.Vector3(0, 0, 1).applyQuaternion(x.q0); x.swing = (a.hinge === 'right' ? -1 : 1) * (Math.sign(feet.clone().sub(w).dot(z)) || 1); }
        x.open = Math.max(0, Math.min(1, x.open + (close ? 1 : -1) * dt / .6));
        if (!x.box) { const b = new T.Box3(), inv = n.matrixWorld.clone().invert(); n.traverse(m => { if (m.isMesh && m.geometry) { m.geometry.computeBoundingBox(); b.union(m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld).applyMatrix4(inv)); } }); x.box = b; }
        const hx = a.hinge === 'right' ? x.box.max.x : x.box.min.x, hz = (x.box.min.z + x.box.max.z) / 2, sc = n.scale;
        const hinge = new T.Vector3(hx * sc.x, 0, hz * sc.z).applyQuaternion(x.q0).add(x.p0), rot = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), (+a.angle || 90) * Math.PI / 180 * x.open * x.swing);
        n.quaternion.copy(rot).multiply(x.q0); n.position.copy(x.p0).sub(hinge).applyQuaternion(rot).add(hinge);
      } else if (a.kind === 'pickup' && close && !got.has(x)) { got.add(x); n.visible = false; flash = { text: x.name + ': ' + got.size + ' of ' + total(), until: performance.now() + 1800 }; }
      else if (a.kind === 'message' && close) said = a.text || x.name;
      else if (a.kind === 'goal' && close && !finished) { finished = true; const s = (performance.now() - t0) / 1000; done.querySelector('b').textContent = a.text || 'You made it'; done.querySelector('span').textContent = clock(s) + (total() ? ', ' + got.size + ' of ' + total() + ' collected' : ''); done.style.display = 'grid'; document.exitPointerLock?.(); }
      else if (a.kind === 'jump' && d <= (+a.near || .8) && me.ground) { me.vy = Math.sqrt(2 * D.gravity * Math.max(.2, +a.height || 3)); me.ground = false; }
    }
    let near = null;
    if (DR && pressE) { if (DR.driving) { const o = DR.exit(); me.p.set(o.at.x, o.at.y + eye, o.at.z); me.yaw = o.yaw + Math.PI; drCam = null; pressE = false; } else { const c = nearCar(feet); if (c) { DR.enter(c, looks); pressE = false; } } }
    if (RE && !finished) { RE.step(dt, feet, pressE); RE.place(); near = RE.hint(feet); if (!said && ruleSay && ruleSay.until > performance.now()) said = ruleSay.text; }
    if (DR && !near) { if (DR.driving) near = 'Get out'; else { const c = nearCar(feet); if (c) near = 'Drive ' + c.name; } }
    pressE = false;
    const parts = []; if (total()) parts.push('<div>' + got.size + ' of ' + total() + '</div>'); if (flash && flash.until > performance.now()) parts.push('<div>' + flash.text.replace(/</g, '&lt;') + '</div>');
    if (DR?.driving) parts.push('<div>' + drKmh + ' km/h</div>');
    const al = RE && !finished ? RE.alert() : null; if (al) parts.push('<div class="alert ' + al + '">' + (al === 'seen' ? 'Spotted' : 'Searching') + '</div>');
    if (RE) for (const [k, v] of RE.counts) parts.push(k === 'Health' && RE.maxHealth ? '<div class="hearts' + (RE.hurtAt < .4 ? ' hit' : '') + '">' + '♥'.repeat(Math.max(0, Math.min(RE.maxHealth, v))) + '<i>' + '♥'.repeat(Math.max(0, RE.maxHealth - v)) + '</i></div>' : '<div>' + String(k).replace(/</g, '&lt;') + ': ' + String(v).replace(/</g, '&lt;') + '</div>');
    hud.innerHTML = parts.join(''); say.style.display = said && !finished ? 'block' : 'none'; if (said) say.textContent = said;
    const hn = document.getElementById('hint'); hn.style.display = near && !finished ? 'flex' : 'none'; if (near) hn.querySelector('span').textContent = near;
  }
  // a game controller: the left stick walks, the right one looks, a trigger or the left stick pushed in runs, A jumps,
  // X is the E key, and A or Start begins and plays again
  const padNow = () => { for (const g of navigator.getGamepads?.() || []) if (g && g.connected && g.axes.length >= 4) return g; return null; };
  const dz = v => Math.abs(v) < .15 ? 0 : (v - Math.sign(v) * .15) / .85, padWas = { a: false, x: false, start: false };
  function padButtons() { const G = padNow(); if (!G) return null; const a = !!G.buttons[0]?.pressed, x = !!G.buttons[2]?.pressed, st = !!G.buttons[9]?.pressed;
    if ((a && !padWas.a) || (st && !padWas.start)) { if (!playing && document.getElementById('go')) document.getElementById('go').click(); else if (finished) location.reload(); }
    if (x && !padWas.x) pressE = true; padWas.a = a; padWas.x = x; padWas.start = st; return G; }
  function nearCar(feet) { let best = null; for (const c of cars) { const w = c.node.getWorldPosition(new T.Vector3()), d = Math.hypot(w.x - feet.x, w.z - feet.z); if (d <= c.near && (!best || d < best.d)) best = { c, d }; } return best?.c || null; }
  function drive(dt) {
    const G = padNow(), sx = G && Math.abs(G.axes[0]) >= .15 ? G.axes[0] : 0, g = G ? (G.buttons[7]?.value || 0) - (G.buttons[6]?.value || 0) : 0;
    const inp = { go: (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0) || g, steer: (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0) - (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) || -sx, brake: keys.has('Space') || !!G?.buttons[0]?.pressed };
    if (touch.walk) { inp.go = Math.max(-1, Math.min(1, -touch.walk.dy / 60)); inp.steer = Math.max(-1, Math.min(1, -touch.walk.dx / 60)); }
    const r = DR.step(dt, inp, looks); DR.place(); drCam = r; drKmh = r.kmh; me.p.set(r.feet.x, r.feet.y + eye, r.feet.z); me.vy = 0; me.ground = true;
  }
  function walk(dt) {
    if (DR?.driving) return drive(dt);
    const G = padNow(), run = keys.has('ShiftLeft') || keys.has('ShiftRight') || (!!G && ((G.buttons[6]?.value || 0) > .4 || (G.buttons[7]?.value || 0) > .4 || !!G.buttons[10]?.pressed)), sp = (run ? 6 : 3) * dt;
    let f = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0), s = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
    if (touch.walk) { f = Math.max(-1, Math.min(1, -touch.walk.dy / 60)); s = Math.max(-1, Math.min(1, touch.walk.dx / 60)); }
    if (G && !f && !s) { f = -dz(G.axes[1]); s = dz(G.axes[0]); }
    if (G) { me.yaw -= dz(G.axes[2] || 0) * 2.6 * dt; me.pitch = Math.max(-1.45, Math.min(1.45, me.pitch - dz(G.axes[3] || 0) * 1.8 * dt)); }
    const fw = new T.Vector3(-Math.sin(me.yaw), 0, -Math.cos(me.yaw)), rt = new T.Vector3(-fw.z, 0, fw.x), mv = fw.multiplyScalar(f).add(rt.multiplyScalar(s));
    if (mv.lengthSq() > 1) mv.normalize(); mv.multiplyScalar(sp);
    for (const ax of ['x', 'z']) { const d = new T.Vector3(ax === 'x' ? mv.x : 0, 0, ax === 'z' ? mv.z : 0); if (d.lengthSq() < 1e-10) continue; if (!blocked(me.p, d, d.length())) me.p.add(d); }
    if ((keys.has('Space') || G?.buttons[0]?.pressed) && me.ground) { me.vy = 4.2; me.ground = false; }
    const fl = floorAt(me.p); me.vy -= D.gravity * dt; me.p.y += me.vy * dt;
    if (me.p.y - eye <= fl) { me.p.y = fl + eye; me.vy = 0; me.ground = true; } else me.ground = me.p.y - eye - fl < .02;
    if (me.p.y < -80) { me.p.copy(start0); me.vy = 0; }
  }
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(.05, (now - last) / 1000); last = now; padButtons();
    if (playing && !finished) { walk(dt); behave(dt); }
    if (DR?.driving && drCam) { cam.position.copy(drCam.cam); cam.lookAt(drCam.look); } else { cam.position.copy(me.p); cam.rotation.set(me.pitch, me.yaw, 0, 'YXZ'); }
    sun.position.copy(me.p).addScaledVector(sunDir, 200); sun.target.position.copy(me.p); sun.target.updateMatrixWorld();
    renderer.render(scene, cam); requestAnimationFrame(frame);
  }
  addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); });
  // where the walker is, for a page that wraps this one
  window.riptideGame = { me, keys, get playing() { return playing; }, get finished() { return finished; }, floorAt, blocked, solid, rules: RE, drive: DR, looks: typeof looks !== 'undefined' ? looks : null, press() { pressE = true; } };
})();
</script>
</body></html>`;
    return { html, bytes: html.length, title, acts, rules };
  }

  async function save() {
    try { status('Making the game…'); const r = await write(); const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([r.html], { type: 'text/html' })), download: `${r.title}.html` }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
      status(`Wrote ${r.title}.html: open it in any browser to walk through it${r.acts.length ? ` (${r.acts.length} thing${r.acts.length === 1 ? '' : 's'} to do in it)` : ''}`); }
    catch (e) { status('No game made: ' + e.message); }
  }
  COMMANDS.push({ group: 'File', label: 'Export the world as a game (a web page)…', keys: [], run: save });
  Object.assign(LIVE.ops, {
    export_game: async a => { const r = await write({ layer: a?.layer, title: a?.title, time: a?.time != null ? Math.max(0, Math.min(S.dur, beatTime(a.time))) : time });
      const u8 = new TextEncoder().encode(r.html); return { ok: true, html: b64(u8), title: r.title, bytes: u8.length, things_to_do: r.acts, rules: r.rules }; },
  });
  return { write, save };
})();
