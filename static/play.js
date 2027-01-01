// ---------- Play: things in a 3D world that react as you walk through it ----------
// Any prop in the 3D view can be given something it does in the Walk view (Shift V), set under "In Walk" when it is
// picked: a Door swings open on its edge as you come near and shuts behind you; a Pickup is collected when you
// reach it (the count shows in a corner); a Message shows its words while you are near; a Goal ends the run with the
// time it took and what you collected; a Jump pad throws you up when you step on it. Nothing here changes the props
// themselves: every walk starts with doors shut and pickups back. The film and its exports show the world as built.
// Agents use set_behaviour.
const Play = (() => {
  const T = window.RiptideThree, M = World.M;
  const KINDS = [['', 'Nothing'], ['door', 'Door'], ['pickup', 'Pickup'], ['message', 'Message'], ['goal', 'Goal'], ['jump', 'Jump pad'], ['drive', 'You can drive it'], ['hazard', 'Hurts you'], ['heal', 'Gives health'], ['checkpoint', 'Checkpoint']];
  const NEAR = { door: 2.5, pickup: 1, message: 3, goal: 1.5, jump: .8, drive: 3.5, hazard: .2, heal: .5, checkpoint: .5 };
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  // the run: doors' openness, what is collected, the clock, what the screen says
  let run = null, lastB = null;
  const fresh = () => ({ t0: performance.now(), open: new Map(), swing: new Map(), got: new Set(), done: null, said: null, flash: null });
  const objs = () => SceneEd.layer?.p?.objects || [];
  const all = (list = objs(), out = []) => { for (const P of list || []) { if (P?.act?.kind && !P.hidden) out.push(P); if (P?.children?.length) all(P.children, out); } return out; };
  const near = P => Math.max(.1, +P.act.near || NEAR[P.act.kind] || 1.5) * M;
  const nodeOf = (B, P) => { let hit = null; B?.props?.traverse(n => { if (!hit && n.userData.partId === P.id && !n.isMesh) hit = n; }); return hit; };
  // where a prop stands, as built (before a door swings)
  function baseOf(n) {
    if (!n.userData.base) n.userData.base = { p: n.position.clone(), q: n.quaternion.clone(), v: n.visible };
    return n.userData.base;
  }
  // a door's own box, in its own frame: which edge it turns on, and which way is through it
  function boxOf(n) {
    if (n.userData.lbox) return n.userData.lbox;
    n.updateMatrixWorld(true); const inv = n.matrixWorld.clone().invert(), b = new T.Box3();
    n.traverse(m => { if (!m.isMesh || !m.geometry) return; if (!m.geometry.boundingBox) m.geometry.computeBoundingBox(); b.union(m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld).applyMatrix4(inv)); });
    return (n.userData.lbox = b.isEmpty() ? null : b);
  }
  const noRay = () => {};
  // ----- each frame: the doors turned, the pickups gone, what you walk through let through -----
  function staged(B, view) {
    lastB = B; if (view !== 'walk') return;
    run ||= fresh();
    for (const P of all()) {
      const n = nodeOf(B, P); if (!n) continue; const base = baseOf(n);
      n.position.copy(base.p); n.quaternion.copy(base.q); n.visible = base.v;
      // a pickup, a message, a goal: you walk through them
      if (P.act.kind !== 'door' && P.act.kind !== 'jump' && P.act.kind !== 'drive') n.traverse(m => { if (m.isMesh && m.raycast !== noRay) { m.userData.ray0 = m.raycast; m.raycast = noRay; } });
      if (P.act.kind === 'pickup' && run.got.has(P.id)) n.visible = false;
      if (P.act.kind === 'door') {
        const f = run.open.get(P.id) || 0; if (f <= 0) continue;
        const bx = boxOf(n); if (!bx) continue;
        const hx = (P.act.hinge === 'right' ? bx.max.x : bx.min.x), hz = (bx.min.z + bx.max.z) / 2, sc = n.scale;
        const ang = (+P.act.angle || 90) * Math.PI / 180 * f * (run.swing.get(P.id) || 1);
        // turn about the hinge: the hinge point stays where it is
        const hinge = new T.Vector3(hx * sc.x, 0, hz * sc.z).applyQuaternion(base.q).add(base.p);
        const rot = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), ang);
        n.quaternion.copy(rot).multiply(base.q); n.position.copy(base.p).sub(hinge).applyQuaternion(rot).add(hinge);
      }
    }
  }
  // ----- each step of the walk: who is near what -----
  function walked(feet, walker, dt) {
    if (!run || !lastB) return;
    const at = new T.Vector3(), flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
    let said = null;
    for (const P of all()) {
      const n = nodeOf(lastB, P); if (!n) continue; const base = baseOf(n);
      n.parent ? at.copy(base.p).applyMatrix4(n.parent.matrixWorld) : at.copy(base.p);
      const d = flat(feet, at), up = Math.abs(feet.y - at.y), close = d <= near(P) && up <= 2.5 * M, k = P.act.kind;
      if (k === 'door') {
        const was = run.open.get(P.id) || 0;
        // it swings away from whoever opens it
        if (close && was === 0) { const z = new T.Vector3(0, 0, 1).applyQuaternion(n.parent ? n.parent.getWorldQuaternion(new T.Quaternion()).multiply(base.q) : base.q), side = Math.sign(feet.clone().sub(at).dot(z)) || 1;
          run.swing.set(P.id, (P.act.hinge === 'right' ? -1 : 1) * side); }
        run.open.set(P.id, Math.max(0, Math.min(1, was + (close ? 1 : -1) * dt / .6)));
      } else if (k === 'pickup' && close && !run.got.has(P.id)) { run.got.add(P.id); run.flash = { text: `${nameOf(P)}: ${run.got.size} of ${count()}`, until: performance.now() + 1800 }; }
      else if (k === 'message' && close) said = P.act.text || nameOf(P);
      else if (k === 'goal' && close && !run.done) run.done = { secs: (performance.now() - run.t0) / 1000, text: P.act.text || 'You made it' };
      else if (k === 'jump' && d <= near(P) && walker.onGround && feet.y >= at.y - .2 * M) { walker.vy = Math.sqrt(2 * 9.81 * Math.max(.2, +P.act.height || 3)) * M; walker.onGround = false; }
    }
    run.said = said; hud();
  }
  const count = () => all().filter(P => P.act.kind === 'pickup').length;
  const nameOf = P => P.name || P.type || 'Pickup';
  const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  // ----- what the screen says -----
  let el = null;
  function hud(hide = false) {
    const vp = SceneEd.wrap?.querySelector('.vp'); if (!vp) return;
    if (!el || !vp.contains(el)) { el = document.createElement('div'); el.className = 'playhud'; vp.appendChild(el); }
    if (hide || !run) { el.hidden = true; return; }
    const n = count(), now = performance.now(), parts = [];
    if (n) parts.push(`<div class="ph-count">${run.got.size} of ${n}</div>`);
    if (run.flash && run.flash.until > now) parts.push(`<div class="ph-flash">${esc(run.flash.text)}</div>`);
    if (run.said && !run.done) parts.push(`<div class="ph-say">${esc(run.said)}</div>`);
    if (run.done) parts.push(`<div class="ph-done"><b>${esc(run.done.text)}</b><span>${clock(run.done.secs)}${n ? `, ${run.got.size} of ${n} collected` : ''}</span></div>`);
    el.innerHTML = parts.join(''); el.hidden = !parts.length;
  }
  function view(v) {
    if (v === 'walk') { run = fresh(); hud(); return; }
    // back to building: doors shut, pickups back, everything solid again
    run = null; hud(true);
    lastB?.props?.traverse(m => { if (m.userData.base) { m.position.copy(m.userData.base.p); m.quaternion.copy(m.userData.base.q); m.visible = m.userData.base.v; } if (m.userData.ray0) { m.raycast = m.userData.ray0; delete m.userData.ray0; } });
    SceneEd.redraw();
  }

  // ----- the inspector: what a prop does in the Walk view -----
  function inspector(P) {
    if (!P || ['camera', 'light'].includes(P.type)) return '';
    const a = P.act || {}, k = a.kind || '', num = (key, v, step, lab) => `<label class="f"><span>${lab}</span><input data-play="${key}" type="number" step="${step}" value="${v}"></label>`;
    let h = `<div class="hd">In Walk</div><label class="f wide"><span>Does</span><select data-play="kind">${KINDS.map(([v, l]) => `<option value="${v}"${v === k ? ' selected' : ''}>${l}</option>`).join('')}</select></label>`;
    if (k === 'door') h += num('angle', a.angle ?? 90, 5, 'Opens °') + `<label class="f"><span>Hinge</span><select data-play="hinge"><option value="left"${a.hinge !== 'right' ? ' selected' : ''}>Left edge</option><option value="right"${a.hinge === 'right' ? ' selected' : ''}>Right edge</option></select></label>`;
    if (k === 'message' || k === 'goal') h += `<label class="f wide"><span>${k === 'goal' ? 'Says' : 'Text'}</span><textarea data-play="text" rows="2" placeholder="${k === 'goal' ? 'You made it' : 'What it says while you are near'}">${esc(a.text || '')}</textarea></label>`;
    if (k === 'jump') h += num('height', a.height ?? 3, .5, 'Height m');
    if (k === 'hazard') h += num('damage', a.damage ?? 1, 1, 'Takes hearts') + num('health', a.health ?? 3, 1, 'Full hearts') + `<label class="f"><span>At none</span><select data-play="out"><option value="back"${a.out !== 'lose' ? ' selected' : ''}>Checkpoint</option><option value="lose"${a.out === 'lose' ? ' selected' : ''}>You lose</option></select></label>`;
    if (k === 'heal') h += num('amount', a.amount ?? 1, 1, 'Gives hearts');
    if (k === 'checkpoint') h += `<label class="f wide"><span>Says</span><input data-play="text" value="${esc(a.text || '')}" placeholder="Checkpoint"></label>`;
    if (k) h += num('near', a.near ?? NEAR[k], .5, 'Near m');
    if (k) h += `<p class="note">${{ door: 'It swings open on its edge as you come near, away from you, and shuts after you.', pickup: 'Collected when you reach it; the count shows in a corner.', message: 'Its words show while you are near.', goal: 'Reaching it ends the run, with the time and what you collected.', jump: 'Stepping on it throws you up this high.', drive: 'Press E by it to get in: W and S drive, A and D steer, Space brakes, E gets out.', hazard: 'Touching it takes hearts, once a second; at none you go back to the last checkpoint.', heal: 'Reaching it gives hearts back when you are hurt, once.', checkpoint: 'Reaching it is where you come back to, with full hearts.' }[k]} Walk (Shift V) to try it.</p>`;
    return h;
  }
  function input(i, P) {
    const k = i.dataset.play; if (!k) return false;
    if (k === 'kind') { if (!i.value) delete P.act; else P.act = { kind: i.value }; SceneEd.refreshUI(); return true; }
    P.act ||= { kind: 'message' };
    if (k === 'text' || k === 'hinge' || k === 'out') P.act[k] = i.value; else { const v = +i.value; if (Number.isFinite(v)) P.act[k] = v; }
    return true;
  }
  SceneEd.extras.push({ staged, walked, view, inspector, input });

  // agents: what a prop does in the Walk view
  LIVE.ops.set_behaviour = a => {
    if (!SceneEd.layer) throw new Error('Open a 3D world first (its layer, then the 3D view)');
    const find = (list, q) => { for (const P of list || []) { if (P.id === q || P.name === q) return P; const c = find(P.children, q); if (c) return c; } return null; };
    const P = find(objs(), a?.part); if (!P) throw new Error(`No prop ${JSON.stringify(a?.part)} in this world`);
    const kind = a?.kind ?? '';
    if (!['', 'none', ...KINDS.map(k => k[0])].includes(kind)) throw new Error(`kind: one of ${KINDS.slice(1).map(k => k[0]).join(', ')}, or none`);
    if (!kind || kind === 'none') delete P.act;
    else { P.act = { kind }; for (const k of ['angle', 'near', 'height', 'damage', 'health', 'amount']) if (a[k] != null) { const v = +a[k]; if (!Number.isFinite(v)) throw new Error(`${k}: a number`); P.act[k] = v; } if (a.text != null) P.act.text = String(a.text); if (a.hinge != null) P.act.hinge = a.hinge === 'right' ? 'right' : 'left'; if (a.out != null) P.act.out = a.out === 'lose' ? 'lose' : 'back'; }
    SceneEd.record(); return { ok: true, message: P.act ? `${P.name || P.type} is a ${KINDS.find(k => k[0] === kind)[1].toLowerCase()} in the Walk view` : `${P.name || P.type} does nothing in the Walk view`, behaviour: P.act || null };
  };
  return { get run() { return run; }, kinds: KINDS };
})();
