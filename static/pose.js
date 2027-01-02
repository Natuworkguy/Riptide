// ---------- posing a figure ----------
// A rigged model (a .glb or .gltf with a skeleton, from Mixamo, a VRM, Blender, Unreal...) can be posed in the scene
// editor: a preset for the whole body (sitting, on a throne, arms down, waving, pointing), then any joint turned by
// hand. The pose is kept on the prop as each bone's turn from its rest pose, in degrees (P.pose), laid over its
// animation clip if it plays one; and keyed at the playhead it becomes poseKeys, eased from key to key.
// Presets aim each limb in a direction in the model's own space (it faces +Z, as glTF models do), so they work on
// any skeleton whose bones are named the usual ways, whatever way its bones' own axes point.
const Pose = (() => {
  const T = window.RiptideThree, deg = d => d * Math.PI / 180, rad = r => r * 180 / Math.PI, r1 = v => Math.round(v * 10) / 10;

  // ----- which bone is which, by the names rigs give them -----
  const clean = n => String(n || '').toLowerCase().replace(/^.*[:|]/, '').replace(/^mixamorig/, '').replace(/[\s_.-]/g, '');
  const SIDES = { l: ['left', 'l'], r: ['right', 'r'] };
  const sided = (side, names) => names.flatMap(n => SIDES[side].flatMap(s => [s + n, n + s]));
  const ROLES = {
    hips: ['hips', 'pelvis', 'hip'], spine: ['spine', 'spine1', 'spine01', 'chest'], neck: ['neck', 'neck01'], head: ['head'],
    ...Object.fromEntries(['l', 'r'].flatMap(s => [
      [`upLeg${s}`, sided(s, ['upleg', 'upperleg', 'thigh'])], [`leg${s}`, sided(s, ['leg', 'lowerleg', 'calf', 'shin', 'knee'])],
      [`arm${s}`, sided(s, ['arm', 'upperarm', 'uparm'])], [`fore${s}`, sided(s, ['forearm', 'lowerarm', 'elbow'])],
      [`hand${s}`, sided(s, ['hand', 'wrist'])], [`foot${s}`, sided(s, ['foot', 'ankle'])],
    ])),
  };
  function rolesOf(root) {
    const bones = []; root.traverse(n => { if (n.isBone) bones.push(n); });
    const found = {};
    for (const [role, names] of Object.entries(ROLES)) {
      const b = bones.find(x => names.includes(clean(x.name)));
      if (b) found[role] = b;
    }
    return { bones, found };
  }

  // ----- applying a pose -----
  const qOf = a => new T.Quaternion().setFromEuler(new T.Euler(deg(a[0] || 0), deg(a[1] || 0), deg(a[2] || 0), 'XYZ'));
  const SHAPE='@shape:',shapeKey=name=>SHAPE+name,
    clampShape=v=>Math.max(-1,Math.min(2,Number.isFinite(+v)?+v:0)),
    shapeAmount=v=>Math.max(0,Math.min(1,Number.isFinite(+v)?+v:0));
  // The influence is not an Euler angle. Interpolate premultiplied
  // value/ownership, so a released endpoint eases toward the evaluated
  // source clip at this frame, not toward a guessed zero weight.
  function shapeBetween(a,b,e){
    const av=clampShape(a?.[0]),bv=clampShape(b?.[0]),aa=shapeAmount(a?.[1]),ba=shapeAmount(b?.[1]),
      ownership=aa*(1-e)+ba*e;
    return ownership>1e-9?[(av*aa*(1-e)+bv*ba*e)/ownership,ownership,0]:[0,0,0];
  }
  // Pose keys use the same outgoing Hold/Linear terminology as the
  // editor timeline. Legacy keys retain their exact smoothstep response.
  // Custom mesh armatures keep their existing independent clip exporter.
  const timedPose=P=>['model','person','toon','blocky'].includes(P?.type);
  const timingAt=k=>k?.ease==='step'||k?.ease==='linear'?k.ease:'smooth';
  // the pose at T: P.pose, or eased between the keys either side of T
  function poseAt(P, t) {
    const keys = (P.poseKeys || []).filter(k => k && k.pose).sort((a, b) => a.t - b.t);
    if (!keys.length) return P.pose || {};
    if (t <= keys[0].t) return keys[0].pose;
    if (t >= keys.at(-1).t) return keys.at(-1).pose;
    const i = keys.findIndex(k => k.t > t), a = keys[i - 1], b = keys[i], f = (t - a.t) / (b.t - a.t),
      timing=timedPose(P)?timingAt(a):'smooth';
    // The next key takes effect right at its authored frame. A held pose
    // is returned exactly, including release/ownership of scalar shapes.
    if(timing==='step')return a.pose;
    const e=timing==='linear'?f:f*f*(3-2*f),out={};
    for (const name of new Set([...Object.keys(a.pose), ...Object.keys(b.pose)])) {
      if(name.startsWith(SHAPE)){out[name]=shapeBetween(a.pose[name],b.pose[name],e);continue;}
      const q = qOf(a.pose[name] || [0, 0, 0]).slerp(qOf(b.pose[name] || [0, 0, 0]), e), r = new T.Euler().setFromQuaternion(q, 'XYZ');
      out[name] = [rad(r.x), rad(r.y), rad(r.z)];
    }
    return out;
  }
  // over the rest pose (or the clip's frame): each bone's own turn, kept on it for the gizmo to read back
  World.poseHook = (g, P, t) => {
    const pose = poseAt(P, World.worldTime ? t : t), bones = [];
    g.traverse(n => { if (n.isBone) bones.push(n); });
    for (const b of bones) { b.userData.rest = b.quaternion.clone(); const a = pose[b.name]; if (a) b.quaternion.multiply(qOf(a)); }
    // where the eyes look (the pose's "@look": degrees up, degrees across to the viewer's right), over the eye bones'
    // own turns, so it eases from key to key with the rest of the pose
    const look = pose[LOOK];
    if (look) for (const b of bones) if (isEye(b.name)) b.quaternion.multiply(new T.Quaternion().setFromEuler(new T.Euler(deg(-clampLook(look[0], 30)), deg(clampLook(look[1], 40)), 0, 'YXZ')));
    if (bones.length) g.userData.posable = true;
  };
  const LOOK = '@look', isEye = n => /^(left|right)eye$|^eye(left|right|l|r)$|^(l|r)eye$/.test(clean(n));
  const clampLook = (v, m) => Math.max(-m, Math.min(m, +v || 0));
  // a bone's turn from its rest, in degrees: what the gizmo wrote, back into the pose
  function turnOf(b) {
    const q = (b.userData.rest || new T.Quaternion()).clone().invert().multiply(b.quaternion), e = new T.Euler().setFromQuaternion(q, 'XYZ');
    return [r1(rad(e.x)), r1(rad(e.y)), r1(rad(e.z))];
  }

  // ----- presets: each limb aimed in a direction, in the model's own space (+Z ahead, +Y up, +X its left) -----
  const PRESETS = {
    sit: { label: 'Sit', hint: 'On a chair: thighs forward, shins down, hands on the knees',
      aim: { upLegl: [.08, -.05, 1], upLegr: [-.08, -.05, 1], legl: [0, -1, .05], legr: [0, -1, .05],
        arml: [.15, -.85, .5], armr: [-.15, -.85, .5], forel: [.05, -.45, 1], forer: [-.05, -.45, 1] } },
    throne: { label: 'Throne', hint: 'Sat back, knees apart, forearms along the armrests',
      aim: { spine: [0, 1, -.12], upLegl: [.35, -.08, 1], upLegr: [-.35, -.08, 1], legl: [.08, -1, .1], legr: [-.08, -1, .1],
        arml: [.35, -.9, .15], armr: [-.35, -.9, .15], forel: [.1, -.08, 1], forer: [-.1, -.08, 1] } },
    down: { label: 'Arms down', hint: 'Standing, arms at its sides',
      aim: { arml: [.12, -1, 0], armr: [-.12, -1, 0], forel: [.08, -1, .05], forer: [-.08, -1, .05], upLegl: [.03, -1, 0], upLegr: [-.03, -1, 0], legl: [0, -1, 0], legr: [0, -1, 0] } },
    wave: { label: 'Wave', hint: 'Right hand up',
      aim: { arml: [.12, -1, 0], forel: [.08, -1, .05], armr: [-1, .25, 0], forer: [-.2, 1, .1] } },
    point: { label: 'Point', hint: 'Right arm out ahead',
      aim: { arml: [.12, -1, 0], forel: [.08, -1, .05], armr: [-.1, .05, 1], forer: [-.05, .05, 1] } },
  };
  // the child that shows where a bone points: the named next bone, else its first bone child
  const NEXT = { upLegl: 'legl', upLegr: 'legr', legl: 'footl', legr: 'footr', arml: 'forel', armr: 'forer', forel: 'handl', forer: 'handr', spine: 'neck' };
  const tip = (b, role, found) => (NEXT[role] && found[NEXT[role]]) || b.children.find(c => c.isBone);
  // P.pose for PRESET on the model built in NODE: each listed bone turned so it points where the preset says
  function presetPose(node, P, preset) {
    const { found } = rolesOf(node), aim = PRESETS[preset]?.aim || {};
    // start from rest: no pose, built fresh
    node.traverse(n => { if (n.isBone && n.userData.rest) n.quaternion.copy(n.userData.rest); });
    node.updateMatrixWorld(true);
    const space = new T.Quaternion(); node.getWorldQuaternion(space);   // the model's own turn in the world
    const order = ['hips', 'spine', 'neck', 'head', 'upLegl', 'upLegr', 'legl', 'legr', 'arml', 'armr', 'forel', 'forer'];
    for (const role of order) {
      const b = found[role], want = aim[role]; if (!b || !want) continue;
      const c = tip(b, role, found); if (!c) continue;
      const a = new T.Vector3(), z = new T.Vector3(); b.getWorldPosition(a); c.getWorldPosition(z);
      const now = z.sub(a).normalize(), goal = new T.Vector3(...want).normalize().applyQuaternion(space);
      if (now.lengthSq() < 1e-9) continue;
      const turn = new T.Quaternion().setFromUnitVectors(now, goal);
      // a turn in the world, as a turn of the bone in its parent's space
      const pw = new T.Quaternion(); b.parent.getWorldQuaternion(pw);
      const bw = new T.Quaternion(); b.getWorldQuaternion(bw);
      b.quaternion.copy(pw.clone().invert().multiply(turn).multiply(bw));
      b.updateMatrixWorld(true);
    }
    const pose = {};
    node.traverse(n => { if (n.isBone && n.userData.rest) { const t3 = turnOf(n); if (t3.some(v => Math.abs(v) > .05)) pose[n.name] = t3; } });
    return pose;
  }

  // ----- reaching: a hand or foot put somewhere, its arm or leg following (two-bone IK) -----
  // The upper bone and the lower bone are turned so the hand (or foot) lands on TARGET, a point in the world: the
  // elbow (or knee) stays in the plane it bends in now, the lengths stay as they are, and a point out of reach is
  // reached for as far as the limb goes. Each bone takes the least turn that gets it there, so the limb's twist is kept.
  const END = { handl: ['arml', 'forel'], handr: ['armr', 'forer'], footl: ['upLegl', 'legl'], footr: ['upLegr', 'legr'] };
  const roleOf = (node, name) => { const { found } = rolesOf(node); return Object.keys(END).find(r => found[r]?.name === name) || null; };
  const wpos = b => b.getWorldPosition(new T.Vector3());
  function aimBone(b, from, to) {
    const turn = new T.Quaternion().setFromUnitVectors(from.clone().normalize(), to.clone().normalize());
    const pw = new T.Quaternion(); b.parent.getWorldQuaternion(pw); const bw = new T.Quaternion(); b.getWorldQuaternion(bw);
    b.quaternion.copy(pw.clone().invert().multiply(turn).multiply(bw)); b.updateMatrixWorld(true);
  }
  function reach(node, role, target) {
    const { found } = rolesOf(node), [ur, lr] = END[role] || [], up = found[ur], lo = found[lr], end = found[role];
    if (!up || !lo || !end) return null;
    node.updateMatrixWorld(true);
    const A = wpos(up), B = wpos(lo), C = wpos(end), l1 = A.distanceTo(B), l2 = B.distanceTo(C);
    const toT = target.clone().sub(A), d = Math.max(Math.abs(l1 - l2) + 1e-4, Math.min(l1 + l2 - 1e-4, toT.length()));
    const u = toT.lengthSq() > 1e-12 ? toT.normalize() : C.clone().sub(A).normalize();
    // the way the joint bends: where it is now off the line from the root to the end, else elbows back and knees ahead
    let pole = B.clone().sub(A); pole.sub(u.clone().multiplyScalar(pole.dot(u)));
    if (pole.lengthSq() < 1e-8) { const q = new T.Quaternion(); node.getWorldQuaternion(q); pole = new T.Vector3(0, 0, role.startsWith('hand') ? -1 : 1).applyQuaternion(q); pole.sub(u.clone().multiplyScalar(pole.dot(u))); }
    const v = pole.normalize(), cosA = Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d))), sinA = Math.sqrt(1 - cosA * cosA);
    const B2 = A.clone().add(u.clone().multiplyScalar(l1 * cosA)).add(v.clone().multiplyScalar(l1 * sinA)), C2 = A.clone().add(u.clone().multiplyScalar(d));
    aimBone(up, B.clone().sub(A), B2.clone().sub(A));
    const B3 = wpos(lo), C3 = wpos(end); aimBone(lo, C3.clone().sub(B3), C2.clone().sub(B3));
    return { [up.name]: turnOf(up), [lo.name]: turnOf(lo), reached: wpos(end).distanceTo(target) };
  }

  // ----- in the scene editor -----
  const st = { on: false, bone: '', start: null, turnEnd: false, shape:'' };
  // the handle a hand or foot is moved by: a point of its own in the scene, the move gizmo on it
  const target = new T.Object3D(); target.name = 'reach target';
  const ed = () => SceneEd.api, P_ = () => SceneEd.layer ? SceneEd.selected : null;
  const nodeOf = P => P ? ed().findNode(P.id) : null;
  const customRig = P => P?.type === 'mesh' && !!P.armature?.weights;
  const posable = P => (customRig(P) && Mesh.state.editing !== P.id || P?.type === 'model' || P?.type === 'blocky' || P?.type === 'toon' || (P?.type === 'person' && P.body !== 'mannequin')) && (() => { let y = false; nodeOf(P)?.traverse(n => { if (n.isBone) y = true; }); return y||(P.type==='model'&&!!nodeOf(P)&&!!(World.modelInfo(P.asset)?.face?.blink||World.modelInfo(P.asset)?.face?.gaze||World.modelInfo(P.asset)?.shapes?.length)); })();
  const boneIn = (node, name) => { let b = null; node?.traverse(n => { if (!b && n.isBone && n.name === name) b = n; }); return b; };
  const keyed = P => (P.poseKeys || []).length > 0;
  function write(P, pose, record = true) {
    if (keyed(P)) {
      const t = Math.round(SceneEd.time * 1000) / 1000, k = P.poseKeys.find(k => Math.abs(k.t - t) < .005);
      if (k) k.pose = pose; else { if(customRig(P)&&P.poseKeys.length>=512){status('At most 512 custom rig pose keys');return;} P.poseKeys.push({ t, pose }); P.poseKeys.sort((a, b) => a.t - b.t); }
    } else P.pose = pose;
    if (record) SceneEd.record(); else SceneEd.redraw();
  }
  const current = P => JSON.parse(JSON.stringify(keyed(P) ? poseAt(P, SceneEd.time) : P.pose || {}));
  let hooked = false;
  function hook() {
    if (hooked) return; hooked = true;
    const gz = ed().gizmo;
    gz.addEventListener('dragging-changed', e => { const P = P_(), b = gz.object;
      if (b === target && P && !e.value) { write(P, current(P)); return; }
      if (!b?.isBone || !P) return;
      if (!e.value) { const pose = current(P); pose[b.name] = turnOf(b); write(P, pose); } });
    gz.addEventListener('objectChange', () => {
      if (gz.object === target) { const P = P_(), node = nodeOf(P), role = node && roleOf(node, st.bone); if (!role) return;
        const r = reach(node, role, target.getWorldPosition(new T.Vector3())); if (!r) return;
        const pose = current(P); for (const [k, v] of Object.entries(r)) if (k !== 'reached') pose[k] = v; write(P, pose, false); return; }
      if (gz.object?.isBone) SceneEd.redraw(); });
  }
  // the joints, as dots to click; the picked one brighter
  let temp = [];
  function overlay(helpers) {
    for (const x of temp) { x.geometry.dispose(); x.material.dispose(); } temp = [];
    const P = P_(); if (!st.on || !posable(P)) return;
    const node = nodeOf(P), pts = [], on = [];
    node.updateMatrixWorld(true);
    node.traverse(n => { if (n.isBone) { const v = new T.Vector3(); n.getWorldPosition(v); (n.name === st.bone ? on : pts).push(v.x, v.y, v.z); } });
    const dots = new T.Points(new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(pts, 3)),
      new T.PointsMaterial({ color: 0x9fd0ff, size: 7, sizeAttenuation: false, depthTest: false, transparent: true, opacity: .85 }));
    const hot = new T.Points(new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(on, 3)),
      new T.PointsMaterial({ color: 0xff9a2e, size: 11, sizeAttenuation: false, depthTest: false }));
    helpers.push(dots, hot); temp = [dots, hot];
    if(customRig(P)){const seg=[];node.traverse(b=>{if(b.isBone&&b.parent?.isBone)seg.push(...wpos(b.parent).toArray(),...wpos(b).toArray());});const line=new T.LineSegments(new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(seg,3)),new T.LineBasicMaterial({color:0x82d0df,depthTest:false}));helpers.push(line);temp.push(line);}
    // the gizmo on the picked joint: it is built again with the pose, so found again each frame
    const b = st.bone && boneIn(node, st.bone), gz = ed().gizmo, role = b && !st.turnEnd && !customRig(P) ? roleOf(node, st.bone) : null;
    if (role) {
      // a hand or foot: moved, the limb reaching after it
      let root = node; while (root.parent) root = root.parent; if (target.parent !== root) root.add(target);
      if (!gz.dragging) { target.position.copy(root.worldToLocal(wpos(b))); target.updateMatrixWorld(true); }
      if (gz.object !== target && !gz.dragging) { gz.attach(target); gz.setMode('translate'); gz.setSpace('world'); }
    } else {
      if (b && gz.object !== b && !gz.dragging) { gz.attach(b); gz.setMode('rotate'); gz.setSpace('local'); }
      if (!b && gz.object) gz.detach();
    }
  }
  function pickJoint(e) {
    const P = P_(), node = nodeOf(P), { cam, canvas } = ed(); if (!node || !cam) return false;
    const r = canvas.getBoundingClientRect(); let best = null, bd = 16;
    node.traverse(n => { if (!n.isBone) return; const v = new T.Vector3(); n.getWorldPosition(v); v.project(cam);
      if (v.z > 1) return; const x = (v.x + 1) / 2 * r.width, y = (1 - v.y) / 2 * r.height, d = Math.hypot(x - (e.clientX - r.left), y - (e.clientY - r.top));
      if (d < bd) { bd = d; best = n.name; } });
    if (!best) return false;
    st.bone = best; SceneEd.refreshUI(); return true;
  }
  let downAt = null;
  SceneEd.extras.push({
    ownsGizmo: () => st.on && posable(P_()),
    overlay(helpers) { hook(); overlay(helpers); },
    pointer(type, e) {
      if (!st.on || !posable(P_())) return false;
      const gz = ed().gizmo; if (gz.axis != null || gz.dragging) return false;
      if (type === 'down' && e.button === 0) { downAt = [e.clientX, e.clientY];
        // A custom rig can rebuild its skinned node as the editor finishes a
        // rest-cage change. Pick the visible joint on press, before OrbitControls
        // or a subsequent frame can move it; do not let the generic body picker
        // clear this joint's selection on release.
        if(customRig(P_()) && pickJoint(e)) { downAt.picked=true; return true; }
        return false;
      }
      if (type === 'up' && downAt) { const d=downAt;downAt=null;if(d.picked) return true;if(Math.hypot(e.clientX-d[0], e.clientY-d[1])<4){const picked=pickJoint(e);return picked||customRig(P_());} }
      return false;
    },
    key(e) {
      if (!st.on) return false;
      if (e.key === 'Escape') { if (st.bone) st.bone = ''; else st.on = false; ed().gizmo.detach(); SceneEd.refreshUI(); return true; }
      return false;
    },
    inspector(P) {
      if (!posable(P)) return '';
      const b = (act, label, title = '', on = false) => `<button class="tb small${on ? ' on' : ''}" data-pose="${act}" title="${title}">${label}</button>`;
      const pose = current(P), node = nodeOf(P), bones = []; node?.traverse(n => { if (n.isBone) bones.push(n.name); });
      let h = `<div class="hd">Pose</div><div class="acts">${customRig(P)||!bones.length?'':Object.entries(PRESETS).map(([k,p])=>b('preset:'+k,p.label,p.hint)).join('')}${b('reset', 'Rest', 'Back to the pose it came in')}</div>`;
      h += `<div class="acts">${bones.length?b('bones', st.on ? 'Done posing' : 'Pose joints', 'Show the joints: click one and turn it', st.on):''}${b('key', keyed(P) ? 'Key pose here' : 'Key this pose', 'Keep this pose at the playhead; choose how it moves to the next key')}${keyed(P) ? b('unkey', 'Remove key', 'The key at the playhead') : ''}</div>`;
      const here=timedPose(P)&&P.poseKeys?.find(k=>Math.abs(k.t-SceneEd.time)<.005);
      if(here){
        const how=timingAt(here);
        h+=`<label class="f"><span>To next pose</span><select data-poseease title="How this pose moves to the next key. The model’s own clip still plays.">${[['smooth','Smooth'],['linear','Linear'],['step','Hold']].map(([v,label])=>`<option value="${v}"${v===how?' selected':''}>${label}</option>`).join('')}</select></label>`;
      }
      if (st.on && bones.length) {
        h += `<label class="f"><span>Joint</span><select data-posebone><option value="">Pick one</option>${bones.map(n => `<option${n === st.bone ? ' selected' : ''}>${n.replace(/[&<>"]/g, '')}</option>`).join('')}</select></label>`;
        if (st.bone && node && !customRig(P) && roleOf(node, st.bone)) h += `<div class="acts">${b('reach', 'Move it', 'Move the hand or foot; the arm or leg follows', !st.turnEnd)}${b('turnend', 'Turn it', 'Turn the joint itself', st.turnEnd)}</div>`;
        if (st.bone) { const a = pose[st.bone] || [0, 0, 0];
          h += ['X', 'Y', 'Z'].map((ax, i) => `<label class="f"><span>Turn ${ax}°</span><input type="number" step="1" data-poseaxis="${i}" value="${r1(a[i])}"></label>`).join('') + `<div class="acts">${b('clearbone', 'Reset joint')}</div>`; }
        h += `<p class="note">Click a joint in the view, then turn it with the rings; ${customRig(P)?'its children follow the parent.':'a hand or foot moves with the arrows and its arm or leg follows.'} Esc lets go.</p>`;
      }
      const face=P.type==='model'?World.modelInfo(P.asset)?.face:P.type==='toon'&&P.style==='anime'?{blink:true,gaze:true}:null,
        gaze=bones.some(isEye)||face?.gaze,blink=(P.type==='person'&&bones.some(isEye))||face?.blink;
      if (!customRig(P) && (gaze||blink)) {
        const lk = pose[LOOK] || [0, 0, 0];
        h += `<div class="hd">Eyes</div>
          ${gaze?`<label class="f"><span>Look up°</span><input type="number" step="1" min="-30" max="30" data-look="0" value="${r1(lk[0])}" title="Up is positive, down negative"></label>
          <label class="f"><span>Look across°</span><input type="number" step="1" min="-40" max="40" data-look="1" value="${r1(lk[1])}" title="Positive is to your right as you face them"></label>
          <div class="acts">${b('look:0,-28', '← Left')}${b('look:18,0', '↑ Up')}${b('look:-15,0', '↓ Down')}${b('look:0,28', 'Right →')}${b('lookcentre', 'Ahead')}</div>`:''}
          ${blink ? `<div class="acts">${b('blink:100', 'Shut the eyes')}${b('blink:0', 'Open them')}</div>` : ''}
          <p class="note">Where the eyes look, over the rest of the pose. Key the pose to move them over time; ${bones.some(isEye)?'Each eye can also be turned as a joint.':''}</p>`;
      }
      const shapes=P.type==='model'?World.modelInfo(P.asset)?.shapes||[]:[];
      if(shapes.length){
        const esc=v=>String(v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
        if(!shapes.includes(st.shape))st.shape='';
        h+=`<div class="hd">Shape keys</div><label class="f"><span>Shape</span><select data-poseshape><option value="">Choose a shape</option>${shapes.map(n=>`<option value="${esc(n)}"${n===st.shape?' selected':''}>${esc(n)}</option>`).join('')}</select></label>`;
        if(st.shape){
          const manual=pose[shapeKey(st.shape)],ownership=shapeAmount(manual?.[1]),owned=ownership>0;let value=null;
          node?.traverse(n=>{const i=n.morphTargetDictionary?.[st.shape];if(value===null&&Number.isInteger(i)&&Number.isFinite(n.morphTargetInfluences?.[i]))value=n.morphTargetInfluences[i];});
          h+=`<label class="f"><span>Weight %</span><input type="number" step="1" min="-100" max="200" data-shapeweight value="${r1((ownership>=1?clampShape(manual[0]):value??(owned?clampShape(manual[0]):0))*100)}"></label>
          <div class="acts">${b('shape-release','Use source','Release the manual shape to its original animation or dialogue',!owned)}</div>
          <p class="note">${ownership>=1?'Manual shape.':owned?`Blending with source (${Math.round(100*ownership)}% manual).`:'Using the model’s own animation.'} Key the pose to animate this weight.</p>`;
        }
      }
      if (keyed(P)) h += `<p class="note">${P.poseKeys.length} pose key${P.poseKeys.length > 1 ? 's' : ''}: ${P.poseKeys.map(k => k.t.toFixed(2) + 's' + (timedPose(P)&&timingAt(k)!=='smooth'?' ('+(timingAt(k)==='step'?'Hold':'Linear')+')':'')).join(', ')}</p>`;
      return h;
    },
    click(btn) {
      const a = btn.dataset.pose, P = P_(); if (!a || !P) return false;
      if (a.startsWith('preset:') && customRig(P)) return true;
      if (a.startsWith('preset:')) { const keep=current(P),pose=presetPose(nodeOf(P),P,a.slice(7));for(const [k,v] of Object.entries(keep))if(k===LOOK||k==='@blink'||k.startsWith(SHAPE))pose[k]=v; write(P, pose); status(`Posed: ${PRESETS[a.slice(7)].label}`); }
      else if(a==='shape-release'&&P.type==='model'&&World.modelInfo(P.asset)?.shapes?.includes(st.shape)){
        const pose=current(P);delete pose[shapeKey(st.shape)];write(P,pose);
      }
      else if (a === 'lookcentre') { const pose = current(P); delete pose[LOOK]; write(P, pose); }
      else if (a.startsWith('blink:')) { const pose = current(P), v = +a.slice(6); if (v) pose['@blink'] = [v, 0, 0]; else if (keyed(P)) pose['@blink'] = [0, 0, 0]; else delete pose['@blink']; write(P, pose); }
      else if (a.startsWith('look:')) { const [up, across] = a.slice(5).split(',').map(Number), pose = current(P); pose[LOOK] = [up, across, 0]; write(P, pose); }
      else if (a === 'reset') write(P, {});
      else if (a === 'bones') { st.on = !st.on; st.bone = ''; ed().gizmo.detach(); }
      else if (a === 'key') { const pose = current(P), t = Math.round(SceneEd.time * 1000) / 1000;
        if(customRig(P)&&(P.poseKeys||[]).length>=512&&!P.poseKeys.some(k=>Math.abs(k.t-t)<.005)){status('At most 512 custom rig pose keys');return true;}
        const old=P.poseKeys?.find(k=>Math.abs(k.t-t)<.005);
        P.poseKeys = (P.poseKeys || []).filter(k => Math.abs(k.t - t) >= .005); P.poseKeys.push({...old,t,pose}); P.poseKeys.sort((x, y) => x.t - y.t);
        delete P.pose; SceneEd.record(); }
      else if (a === 'unkey') { const t = SceneEd.time; P.poseKeys = P.poseKeys.filter(k => Math.abs(k.t - t) >= .005); if (!P.poseKeys.length) { P.pose = current(P); delete P.poseKeys; } SceneEd.record(); }
      else if (a === 'reach' || a === 'turnend') { st.turnEnd = a === 'turnend'; ed().gizmo.detach(); }
      else if (a === 'clearbone' && st.bone) { const pose = current(P); delete pose[st.bone]; write(P, pose); }
      SceneEd.refreshUI(); return true;
    },
  });
  // the joint picker and the angle fields
  document.addEventListener('change', e => {
    if (!e.target.closest?.('.sced')) return;
    const P = P_(); if (!P) return;
    if (e.target.matches('[data-posebone]')) { st.bone = e.target.value; SceneEd.refreshUI(); }
    else if(e.target.matches('[data-poseease]')&&timedPose(P)){
      const k=P.poseKeys?.find(k=>Math.abs(k.t-SceneEd.time)<.005);
      if(k){const v=e.target.value;if(v==='step'||v==='linear')k.ease=v;else if(v==='smooth')delete k.ease;else return;SceneEd.record();}
    }
    else if(e.target.matches('[data-poseshape]')&&P.type==='model'){
      st.shape=World.modelInfo(P.asset)?.shapes?.includes(e.target.value)?e.target.value:'';SceneEd.refreshUI();
    }
    else if(e.target.matches('[data-shapeweight]')&&P.type==='model'&&World.modelInfo(P.asset)?.shapes?.includes(st.shape)){
      const pose=current(P);pose[shapeKey(st.shape)]=[clampShape(+e.target.value/100),1,0];write(P,pose);
    }
    else if (e.target.matches('[data-look]')) { const pose = current(P), a = pose[LOOK] || [0, 0, 0]; a[+e.target.dataset.look] = clampLook(e.target.value, +e.target.dataset.look ? 40 : 30); pose[LOOK] = a; write(P, pose); }
    else if (e.target.matches('[data-poseaxis]') && st.bone) { const pose = current(P), a = pose[st.bone] || [0, 0, 0]; a[+e.target.dataset.poseaxis]=customRig(P)?Math.max(-3600,Math.min(3600,Number.isFinite(+e.target.value)?+e.target.value:0)):(+e.target.value||0); pose[st.bone] = a; write(P, pose); }
  }, true);
  return { PRESETS, presetPose, poseAt, rolesOf, reach, END, get state() { return st; }, target };
})();
