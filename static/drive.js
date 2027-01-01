// Cars you drive, in the Walk view and in a world exported as a game: set a car (or any prop) to You can drive it,
// under In Walk, then walk up to it and press E (X on a controller) to get in. W and S (or the triggers) speed up,
// brake and reverse, A and D (or the left stick) steer, Space is the handbrake, and the camera follows behind; E gets
// you out beside it. It steers like a car (it turns about its back wheels, less the faster it goes), keeps to the
// ground, stops against walls and props, and turns its wheels as it rolls. The car itself is never changed: every
// walk starts with it where it was built.
const Drive = (() => {
  // ----- the car: it uses nothing of the editor's, so an exported game page carries the same one -----
  function engine(T, M) {
    let C = null; const up = new T.Vector3(0, 1, 0), tmpQ = new T.Quaternion(), wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
    const parentQ = n => n.parent ? (n.parent.updateMatrixWorld(true), n.parent.getWorldQuaternion(new T.Quaternion())) : new T.Quaternion();
    function enter(it, hooks = {}) {
      const n = it.node; placeLeft(it); n.updateMatrixWorld(true);
      const q0 = parentQ(n).multiply(it.base.q), f = new T.Vector3(0, 0, 1).applyQuaternion(q0), at = n.getWorldPosition(new T.Vector3());
      // its size in its own frame: how long, wide and tall
      const inv = n.matrixWorld.clone().invert(), b = new T.Box3(), s = n.getWorldScale(new T.Vector3());
      n.traverse(m => { if (m.isMesh && m.geometry) { if (!m.geometry.boundingBox) m.geometry.computeBoundingBox(); b.union(m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld).applyMatrix4(inv)); } });
      const len = b.isEmpty() ? 4.5 * M : (b.max.z - b.min.z) * s.z, wid = b.isEmpty() ? 1.8 * M : (b.max.x - b.min.x) * s.x, hgt = b.isEmpty() ? 1.4 * M : (b.max.y - b.min.y) * s.y;
      const bottom = b.isEmpty() ? 0 : -b.min.y * s.y;
      const wheels = []; n.traverse(m => { if (m.userData?.wheel) wheels.push(m); });
      const floor0 = hooks.floor?.(at.x, at.y - bottom + .5 * M, at.z, n);
      const was = left.get(it.id), yaw0 = Math.atan2(f.x, f.z);
      C = { it, x: at.x, y: at.y, z: at.z, yaw: was ? was.yaw : yaw0, yaw0, q0, v: 0, steer: 0, len, wid, hgt, bottom, wheels, spun: 0, cam: null, lift: floor0 != null ? at.y - bottom - floor0 : 0, hit: 0 };
      return C;
    }
    // out on its left side, clear of it
    function exit() { if (!C) return null; const l = new T.Vector3(Math.cos(C.yaw), 0, -Math.sin(C.yaw)), out = new T.Vector3(C.x, C.y - C.bottom, C.z).addScaledVector(l, C.wid / 2 + .9 * M); const was = C; keep(was); C = null; return { at: out, yaw: was.yaw, car: was }; }
    // one step: inp { go: -1..1 (forward, back), steer: -1..1 (left, right), brake: bool }
    function step(dt, inp, hooks = {}) {
      if (!C) return null; const top = 30 * M, back = 7 * M, acc = 7.5 * M, brk = 16 * M, wb = C.len * .62;
      const go = Math.max(-1, Math.min(1, +inp.go || 0)), want = Math.max(-1, Math.min(1, +inp.steer || 0)) * .6 / (1 + Math.abs(C.v) / (14 * M));
      C.steer += Math.max(-3 * dt, Math.min(3 * dt, want - C.steer));
      if (go > 0) C.v = C.v < 0 ? Math.min(0, C.v + brk * dt) : Math.min(top, C.v + acc * go * dt * (1 - C.v / top * .6));
      else if (go < 0) C.v = C.v > .3 * M ? Math.max(0, C.v - brk * -go * dt) : Math.max(-back, C.v + acc * .6 * go * dt);
      else C.v -= Math.sign(C.v) * Math.min(Math.abs(C.v), (1.2 * M + .012 * C.v * C.v / M) * dt);
      if (inp.brake) C.v -= Math.sign(C.v) * Math.min(Math.abs(C.v), 22 * M * dt);
      // a car turns about its back wheels: the faster it goes, the wider the same steering turns
      C.yaw = wrap(C.yaw + C.v / wb * Math.tan(C.steer) * dt);
      const mv = new T.Vector3(Math.sin(C.yaw), 0, Math.cos(C.yaw)).multiplyScalar(C.v * dt), foot = new T.Vector3(C.x, C.y - C.bottom, C.z);
      if (hooks.ahead && mv.lengthSq() > 1e-12) for (let k = 0; k < 2; k++) {
        const n = hooks.ahead(foot, mv, C.it.node, C.len / 2, C.hgt); if (!n) break;
        const into = mv.x * n.x + mv.z * n.z; if (into >= 0) break;
        // a knock: it loses most of its speed, and slides along what it hit
        if (Math.abs(C.v) > 2 * M) C.hit = Math.abs(C.v); C.v *= .35; mv.x -= n.x * into; mv.z -= n.z * into;
      }
      C.x += mv.x; C.z += mv.z;
      if (hooks.floor) { const fy = hooks.floor(C.x, C.y - C.bottom + .6 * M, C.z, C.it.node); if (fy != null && Number.isFinite(fy)) C.y = fy + C.lift + C.bottom; }
      C.spun += C.v * dt / (.34 * M);
      // the camera behind and above, catching up smoothly
      const back3 = new T.Vector3(-Math.sin(C.yaw), 0, -Math.cos(C.yaw)), want3 = new T.Vector3(C.x, C.y - C.bottom + C.hgt + 1.9 * M, C.z).addScaledVector(back3, C.len / 2 + 6 * M);
      if (!C.cam) C.cam = want3.clone(); else C.cam.lerp(want3, 1 - Math.exp(-dt * 4));
      const look = new T.Vector3(C.x, C.y - C.bottom + C.hgt * .6, C.z).addScaledVector(back3, -6 * M);
      return { cam: C.cam.clone(), look, speed: C.v, kmh: Math.round(Math.abs(C.v) / M * 3.6), feet: new T.Vector3(C.x, C.y - C.bottom, C.z) };
    }
    function place() {
      if (!C) return; const n = C.it.node, P = new T.Vector3(C.x, C.y, C.z);
      if (n.parent) { n.parent.updateMatrixWorld(true); n.parent.worldToLocal(P); }
      n.position.copy(P);
      const wq = tmpQ.setFromAxisAngle(up, C.yaw - C.yaw0).multiply(C.q0.clone());
      n.quaternion.copy(parentQ(n).invert().multiply(wq));
      for (const w of C.wheels) { if (w.userData.wheel === 'front') w.rotation.y = C.steer; const s = w.children.find(c => c.userData?.spin); if (s) s.rotation.x = C.spun; }
    }
    // a car got out of stays where it was left until the walk ends
    const left = new Map();
    function keep(was) { left.set(was.it.id, { x: was.x, y: was.y, z: was.z, yaw: was.yaw, yaw0: was.yaw0, q0: was.q0 }); }
    function placeLeft(it) {
      const L = left.get(it.id); if (!L || (C && C.it.id === it.id)) return false; const n = it.node, P = new T.Vector3(L.x, L.y, L.z);
      if (n.parent) { n.parent.updateMatrixWorld(true); n.parent.worldToLocal(P); } n.position.copy(P);
      n.quaternion.copy(parentQ(n).invert().multiply(tmpQ.setFromAxisAngle(up, L.yaw - L.yaw0).multiply(L.q0.clone()))); return true;
    }
    // a car parked: back where it was built
    function park(it) { const n = it.node; n.position.copy(it.base.p); n.quaternion.copy(it.base.q); }
    return { enter, exit, step, place, park, placeLeft, reset: () => { left.clear(); C = null; }, get driving() { return !!C; }, get car() { return C; } };
  }

  // ----- in the editor's Walk view -----
  const T = window.RiptideThree, M = World.M, E = engine(T, M), keys = new Set();
  let lastB = null, el = null, last = null;
  const objs = () => SceneEd.layer?.p?.objects || [];
  const flat = (list = objs(), out = []) => { for (const P of list || []) { if (P && !P.hidden) out.push(P); if (P?.children?.length) flat(P.children, out); } return out; };
  const nodeOf = (B, P) => { let hit = null; B?.props?.traverse(n => { if (!hit && n.userData.partId === P.id && !n.isMesh) hit = n; }); return hit; };
  const baseOf = n => (n.userData.base ||= { p: n.position.clone(), q: n.quaternion.clone(), v: n.visible });
  const cars = () => flat().filter(P => P.act?.kind === 'drive');
  const ray = new T.Raycaster(), DOWN = new T.Vector3(0, -1, 0);
  const solids = () => [lastB?.props, ...(lastB?.members || []), ...(lastB?.solid || [])].filter(Boolean);
  const showing = o => { for (let q = o; q; q = q.parent) if (!q.visible || q.userData?.guide) return false; return true; };
  const within = (o, n) => { for (let q = o; q; q = q.parent) if (q === n) return true; return false; };
  function hitFrom(o, d, far, self) { ray.set(o, d); ray.far = far; return ray.intersectObjects(solids(), true).find(h => h.object.isMesh && showing(h.object) && !within(h.object, self)) || null; }
  const looks = {
    ahead: (foot, mv, self, half, hgt) => { const L = mv.length(), dir = mv.clone().multiplyScalar(1 / L); let best = null;
      for (const h of [Math.min(.45 * M, hgt * .35), Math.min(1 * M, hgt * .7)]) for (const side of [-.4, 0, .4]) {
        const o = foot.clone().setY(foot.y + h).add(new T.Vector3(dir.z, 0, -dir.x).multiplyScalar(side * 2 * M)), x = hitFrom(o, dir, L + half + .1 * M, self);
        if (x && x.face && (!best || x.distance < best.distance)) best = x; }
      if (!best) return null; const n = best.face.normal.clone().transformDirection(best.object.matrixWorld); n.y = 0; return n.lengthSq() ? n.normalize() : null; },
    floor: (x, y, z, self) => { const h = hitFrom(new T.Vector3(x, y, z), DOWN, 60 * M, self); return h ? h.point.y : null; },
  };
  // the car to get into: the nearest one you stand within its Near of (3.5 m from its middle unless set)
  const nearCar = feet => { if (!lastB) return null; let best = null; for (const P of cars()) { const n = nodeOf(lastB, P); if (!n) continue; const w = n.getWorldPosition(new T.Vector3()), d = Math.hypot(w.x - feet.x, w.z - feet.z); if (d <= (+P.act.near || 3.5) * M && (!best || d < best.d)) best = { P, n, d }; } return best; };
  let wantE = false;
  addEventListener('keydown', e => { if (!SceneEd.open_ || SceneEd.api?.view !== 'walk') return; keys.add(e.code); if (e.code === 'KeyE') wantE = true; }, true);
  addEventListener('keyup', e => keys.delete(e.code), true);
  addEventListener('blur', () => keys.clear());
  function staged(B, view) {
    lastB = B; if (view !== 'walk') { E.reset(); return; }
    if (E.driving) { const it = E.car.it, n = nodeOf(B, { id: it.id }); if (n && n !== it.node) { it.node = n; it.base = baseOf(n); } E.place(); }
    for (const P of cars()) { const n = nodeOf(B, P); if (n) E.placeLeft({ id: P.id, node: n }); }
  }
  // the walk, taken over while you drive: the camera behind the car (scene.js asks before it walks)
  function drives(dt, cam, pad) {
    const feet = cam.position.clone(); feet.y -= 1.7 * M;
    const padX = !!pad?.buttons[2]?.pressed; if (padX && !drives.x) wantE = true; drives.x = padX;
    if (wantE) { wantE = false;
      if (E.driving) { const r = E.exit(); cam.position.copy(r.at).add(new T.Vector3(0, 1.7 * M, 0)); const eu = new T.Euler(0, r.yaw + Math.PI, 0, 'YXZ'); cam.quaternion.setFromEuler(eu); hud(null); return true; }
      const c = nearCar(feet); if (c) { E.enter({ id: c.P.id, node: c.n, base: baseOf(c.n) }, looks); } }
    if (!E.driving) { hud(feet); return false; }
    const g = pad ? (pad.buttons[7]?.value || 0) - (pad.buttons[6]?.value || 0) : 0, sx = pad ? Math.abs(pad.axes[0]) < .15 ? 0 : pad.axes[0] : 0;
    const inp = { go: (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0) || g, steer: (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0) - (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) || -sx, brake: keys.has('Space') || !!pad?.buttons[0]?.pressed };
    const r = E.step(dt, inp, looks); E.place(); last = r;
    cam.position.copy(r.cam); cam.lookAt(r.look); hud(null, r);
    for (const x of SceneEd.extras) if (x !== me) x.walked?.(r.feet, { vy: 0, onGround: true, driving: true }, dt);
    return true;
  }
  function hud(feet, r) {
    const vp = SceneEd.wrap?.querySelector('.vp'); if (!vp) return;
    if (!el || !vp.contains(el)) { el = document.createElement('div'); el.className = 'drivehud'; vp.appendChild(el); }
    if (r) { el.innerHTML = `<div class="dv-speed"><b>${r.kmh}</b><span>km/h</span></div><div class="dv-keys"><b>E</b> Get out</div>`; el.hidden = false; return; }
    const c = feet && nearCar(feet); el.innerHTML = c ? `<div class="dv-keys"><b>E</b> Drive ${String(c.P.name || 'the car').replace(/[<&]/g, '')}</div>` : ''; el.hidden = !c;
  }
  function view(v) { E.reset(); keys.clear(); last = null; if (el) el.hidden = true; }
  const me = { staged, view, drives };
  SceneEd.extras.push(me);
  document.head.appendChild(Object.assign(document.createElement('style'), { textContent: `
.drivehud{position:absolute;inset:0;pointer-events:none;z-index:4;font-family:Inter,sans-serif}
.drivehud .dv-keys{position:absolute;bottom:110px;left:50%;transform:translateX(-50%);display:flex;gap:8px;align-items:center;padding:8px 12px;border-radius:8px;background:rgba(0,0,0,.6);color:#fff;font-size:14px}
.drivehud .dv-keys b{display:inline-grid;place-items:center;width:22px;height:22px;border-radius:5px;background:#fff;color:#111;font-size:13px}
.drivehud .dv-speed{position:absolute;bottom:24px;right:24px;display:flex;align-items:baseline;gap:6px;padding:8px 14px;border-radius:8px;background:rgba(0,0,0,.55);color:#fff}
.drivehud .dv-speed b{font-size:28px;font-variant-numeric:tabular-nums}.drivehud .dv-speed span{font-size:12px;color:#ccc}` }));
  return { engine, E, get last() { return last; } };
})();
