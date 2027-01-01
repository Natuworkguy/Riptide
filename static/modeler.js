// ---------- Model mode: a workshop for making 3D things ----------
// Mode, Model turns the editor into a modelling app: a grid to build on, a shape in one click, sizes typed exactly in
// the units you work in, snapping, front, side and top views, mirroring, joining and cutting shapes, editing points
// and faces, sculpting, and sketching and pulling. It is the scene editor (scene.js, mesh.js, sketch.js), pinned
// under the main bar with a bar of its own, and a line at the bottom that always says what to do next.
// What you make is kept with the project, in S.model: a 3D world of its own outside the layer stack, never drawn in
// the video. It leaves as a file to 3D print (STL, in millimetres), for other 3D apps (OBJ, GLB, in metres), or goes
// into the video as a group in its 3D world.
const Modeler = (() => {
  const T = window.RiptideThree;
  if (!T || typeof SceneEd === 'undefined' || typeof World === 'undefined' || !World.available) {
    return { enter() { UI.alert('Model mode needs 3D', 'This copy of Riptide has no 3D, so there is nothing to model in.'); setMode('video'); },
      leave() {}, relink() {}, exportMenu() {}, parts: () => [], get on() { return false; } };
  }
  const M = World.M, DEG = Math.PI / 180, r4 = v => Math.round(v * 1e4) / 1e4;
  const html = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  // [metres in one, its name, decimals shown]
  const UNITS = { mm: [.001, 'mm', 1], cm: [.01, 'cm', 2], m: [1, 'm', 3], in: [.0254, 'in', 3] };
  const SNAPS = [[0, 'Off'], [.001, '1 mm'], [.005, '5 mm'], [.01, '1 cm'], [.05, '5 cm'], [.1, '10 cm']];
  const pref = (k, d) => { try { return localStorage.getItem('riptide.model.' + k) ?? d; } catch { return d; } };
  const keep = (k, v) => { try { localStorage.setItem('riptide.model.' + k, String(v)); } catch { /* this visit only */ } };
  let unit = UNITS[pref('unit', 'cm')] ? pref('unit', 'cm') : 'cm', step = +pref('snap', .01), lock = pref('lock', '1') === '1';
  if (!SNAPS.some(([v]) => v === step)) step = .01;

  let on = false, bar = null, strip = null, tag = null, welcome = null, fine = null, axes = null, timer = 0, view = 'persp', dropWas = true, said = '', saidAt = 0;
  let typing = null, last = null, chip = null, sheet = null, gtag = null, ghostList = [], ghostKey = '[]', ghostGrp = null;
  const MAC = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent), ALT = MAC ? '⌥' : 'Alt ';
  const ed = () => SceneEd.api;
  const parts = () => SceneEd.layer?.p.objects || S.model?.p.objects || [];
  const sel = () => on ? SceneEd.selected : null;
  const ground = () => -(+S.model?.p.eye || 1.7) * M;
  const inU = m => m / UNITS[unit][0];
  const fmt = m => String(+inU(m).toFixed(UNITS[unit][2]));
  // what just happened, on the line at the bottom for a few seconds (the status line is under the workshop)
  const say = t => { said = t; saidAt = Date.now(); status(t); paint(); };
  const solid = P => P && !['group', 'light', 'model', 'label', 'camera'].includes(P.type);
  const named = P => P?.name || SHAPES.find(s => s[0] === P?.type)?.[1] || (P?.type === 'mesh' ? 'Shape' : P?.type) || 'Shape';

  // ----- the workshop: a studio world kept with the project, outside the layers -----
  function workshop() {
    if (!S.model || S.model.type !== 'world' || !S.model.p) {
      S.model = { id: 'model', type: 'world', name: 'Model', keys: {},
        p: { ...World.DEFAULTS, ...structuredClone(World.PRESETS.studio.p), grain: 0, fringe: 0, dof: 0, bloom: 6, groundColor: '#33363d', objects: [], w: S.w, h: S.h, workshop: true } };
    }
    S.model.keys ||= {}; S.model.p.objects ||= [];
    return S.model;
  }
  // the props built now from what they say (a size typed, a boolean about to be done), not at the next frame
  function stage() { const L = SceneEd.layer || S.model; if (L) World.stage(L, state(L, time), time); }
  // where a part stands, in metres: its size, its middle, its bottom off the floor (as it stands, turned or not)
  function box(P) {
    const n = P && ed()?.findNode(P.id); if (!n) return null;
    n.updateWorldMatrix(true, true); const b = new T.Box3().setFromObject(n, true); if (b.isEmpty()) return null;   // its parents too: they may not have been drawn yet
    const s = b.getSize(new T.Vector3()), c = b.getCenter(new T.Vector3());
    return { size: [s.x / M, s.y / M, s.z / M], mid: [c.x / M, (c.y - ground()) / M, c.z / M], lift: (b.min.y - ground()) / M, b };
  }
  const scale3 = P => { const s = [].concat(P.scale ?? 1).map(Number); return s.length === 1 ? [s[0], s[0], s[0]] : s; };
  const setScale = (P, s) => { P.scale = s.every(x => Math.abs(x - s[0]) < 1e-9) ? r4(s[0]) : s.map(r4); };

  // ----- shapes -----
  const SHAPES = [['box', 'Cube'], ['sphere', 'Sphere'], ['cylinder', 'Cylinder'], ['cone', 'Cone'], ['torus', 'Ring'], ['capsule', 'Capsule'], ['rbox', 'Rounded cube']];
  const ICON = {
    box: '<path d="M8 1.8l5.4 3v6.4L8 14.2l-5.4-3V4.8z"/><path d="M2.6 4.8L8 7.8l5.4-3M8 7.8v6.4"/>',
    sphere: '<circle cx="8" cy="8" r="6"/><ellipse cx="8" cy="8" rx="6" ry="2.2"/>',
    cylinder: '<ellipse cx="8" cy="3.6" rx="5" ry="1.8"/><path d="M3 3.6v8.8c0 1 2.2 1.8 5 1.8s5-.8 5-1.8V3.6"/>',
    cone: '<path d="M8 1.8l5 10.6c0 1-2.2 1.8-5 1.8s-5-.8-5-1.8z"/>',
    torus: '<ellipse cx="8" cy="8" rx="6.2" ry="4"/><ellipse cx="8" cy="7.6" rx="2.6" ry="1.3"/>',
    capsule: '<rect x="4.2" y="1.8" width="7.6" height="12.4" rx="3.8"/>',
    rbox: '<rect x="2.4" y="2.4" width="11.2" height="11.2" rx="3"/>',
  };
  const svg = p => `<svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;

  // a shape, its bottom on the floor, beside what is already there (in the middle of the grid when it is the first)
  function add(kind, o = {}) {
    if (!on) setMode('model');
    if (sel()?.type === 'group') SceneEd.select(null);   // a new shape stands on its own, not inside what is picked
    const before = new Set(parts().map(P => P.id));
    SceneEd.addKind(kind);
    const P = parts().find(x => !before.has(x.id)); if (!P) return null;
    const others = parts().filter(x => x !== P && !x.hidden && solid(x));
    let x = 0;
    if (others.length) { stage(); let right = -Infinity; for (const Q of others) { const b = box(Q); if (b) right = Math.max(right, b.mid[0] + b.size[0] / 2); }
      if (isFinite(right)) x = right + .1; }
    P.at = [r4(x), P.at?.[1] ?? .25, 0];
    if (o.size) { stage(); dims(P, o.size); }
    stage(); const b = box(P); if (b) P.at[1] = r4(P.at[1] - b.lift);
    if (o.at) { stage(); place(P, o.at); }
    P.name = o.name || P.name || SHAPES.find(s => s[0] === kind)?.[1] || P.name;
    SceneEd.select(P.id); SceneEd.record(); hideWelcome();
    if (!inView(P)) look(view);
    say(`${named(P)} added. Drag its arrows to move it, or type its size on the right`);
    return P;
  }
  // its size (metres; null keeps that one), by scaling it, its bottom and middle staying where they were
  function dims(P, want) {
    stage(); const b = box(P); if (!b) return;
    const s = scale3(P);
    for (let i = 0; i < 3; i++) if (want[i] != null && b.size[i] > 1e-6) s[i] *= Math.max(1e-4, want[i]) / b.size[i];
    setScale(P, s); stage();
    const b2 = box(P); if (!b2) return;
    const at = (P.at || [0, 0, 0]).map(Number);
    P.at = [r4(at[0] + b.mid[0] - b2.mid[0]), r4(at[1] + b.lift - b2.lift), r4(at[2] + b.mid[2] - b2.mid[2])];
  }
  // where it stands (metres): [its middle across, its bottom off the floor, its middle front to back]; null keeps that one
  function place(P, want) {
    stage(); const b = box(P); if (!b) return;
    const at = (P.at || [0, 0, 0]).map(Number), d = [want[0] == null ? 0 : want[0] - b.mid[0], want[1] == null ? 0 : want[1] - b.lift, want[2] == null ? 0 : want[2] - b.mid[2]];
    P.at = at.map((v, i) => r4(v + d[i]));
  }

  // ----- mirroring: a copy on the other side of the grid's middle line (X), or of the line front to back (Z) -----
  function flip(P, ax) {
    const at = (P.at || [0, 0, 0]).map(Number); at[ax] = -at[ax]; P.at = at;
    const t = (P.turn || [0, 0, 0]).map(Number); P.turn = ax === 0 ? [t[0], -t[1], -t[2]] : [-t[0], -t[1], t[2]];
    if (P.mesh?.v) { for (let i = ax; i < P.mesh.v.length; i += 3) P.mesh.v[i] = -P.mesh.v[i]; if (Mesh.uvOk(P.mesh)) P.mesh.uv = P.mesh.uv.map(a => { const pairs = []; for (let j = 0; j < a.length; j += 2) pairs.push(a.slice(j,j+2)); return pairs.reverse().flat(); }); P.mesh.f = P.mesh.f.map(f => [...f].reverse()); P.meshRev = (P.meshRev || 0) + 1; }
    if (Array.isArray(P.loop)) P.loop = P.loop.map(([x, z]) => ax === 0 ? [-x, z] : [x, -z]).reverse();
    for (const c of P.children || []) flip(c, ax);
  }
  const clone = P => { const c = structuredClone(P); const re = n => { n.id = null; (n.children || []).forEach(re); }; re(c); return c; };
  function mirror(ax = 0) {
    const P = sel(); if (!P) return say('Pick a shape to mirror first');
    const containsRig=x=>!!x.armature||(x.children||[]).some(containsRig);if(containsRig(P))return say('Duplicate a custom rig instead; mirroring its rest skeleton is not supported yet.');
    const f = World.findPart(parts(), P.id); if (!f) return;
    const c = clone(P); flip(c, ax); if (c.name) c.name = c.name.replace(/( \(mirrored\))?$/, ' (mirrored)');
    f.list.splice(f.list.indexOf(P) + 1, 0, c); World.ensureIds(parts()); SceneEd.select(c.id); SceneEd.record();
    say(`Mirrored ${ax === 0 ? 'left to right, across the red line' : 'front to back, across the blue line'}`);
  }

  // ----- joining, cutting and keeping the overlap -----
  const OPS = { join: ['ADDITION', 'Join', 'join it to'], cut: ['SUBTRACTION', 'Cut', 'cut out of it'], overlap: ['INTERSECTION', 'Overlap', 'keep where it overlaps'] };
  function combine(op, A, B2) {
    const [csg, , how] = OPS[op];
    if (A && B2) { stage(); Mesh.booleanWith(A, B2, csg); SceneEd.select(A.id); SceneEd.record(); return; }
    const P = sel(); if (!solid(P)) return say(`Pick a shape first, then ${OPS[op][1]}, then click the shape to ${how}`);
    if (Mesh.state.editing) Mesh.stopEdit();
    Mesh.state.pending = { a: P.id, op: csg }; SceneEd.refreshUI();
    say(op === 'cut' ? `Now click the shape to cut out of ${named(P)}` : op === 'join' ? `Now click the shape to join to ${named(P)}` : `Now click the shape it overlaps`);
  }
  function edit() {
    if (Mesh.state.editing) { Mesh.state.sculpt = null; Mesh.stopEdit(); return; }
    const P = sel(); if (!solid(P)) return say('Pick a shape to edit its points and faces');
    Mesh.startEdit(P); say('Click a face to pick it, then drag its arrow. E pulls it out, I insets it, Tab is done');
  }
  function sculpt() {
    if (Mesh.state.sculpt) { Mesh.state.sculpt = null; Mesh.stopEdit(); return; }
    const P = sel(); if (!solid(P)) return say('Pick a shape to sculpt');
    Mesh.startEdit(P); Mesh.state.sculpt = true; ed().gizmo.detach(); SceneEd.refreshUI();
    say('Drag on the shape to push it out. Hold ⌘ or Ctrl to press in. [ and ] size the brush');
  }

  // ----- the view: all round, or straight on from the front, the side or the top -----
  function inView(P) {
    const a = ed(), b = box(P); if (!a?.cam || !b) return true;
    a.cam.updateMatrixWorld(); const v = new T.Vector3();
    for (const x of [b.b.min.x, b.b.max.x]) for (const y of [b.b.min.y, b.b.max.y]) for (const z of [b.b.min.z, b.b.max.z]) {
      v.set(x, y, z).project(a.cam); if (v.z > 1 || Math.abs(v.x) > .92 || Math.abs(v.y) > .92) return false; }
    return true;
  }
  // goals ({ size, at } in metres, at = [middle across, bottom, middle front to back]) are framed with the parts
  function look(v = view, goals = null) {
    const a = ed(); if (!a?.cam || !a.orbit) return;
    view = v; stage();
    a.B?.props?.updateWorldMatrix(true, true);
    const b = new T.Box3(); for (const P of parts()) { if (P.hidden) continue; const n = a.findNode(P.id); if (n) b.expandByObject(n, true); }
    for (const g of goals || []) { const [w, h, d] = g.size, [x, y, z] = g.at, gy = ground();
      b.expandByPoint(new T.Vector3((x - w / 2) * M, gy + y * M, (z - d / 2) * M)); b.expandByPoint(new T.Vector3((x + w / 2) * M, gy + (y + h) * M, (z + d / 2) * M)); }
    const c = b.isEmpty() ? new T.Vector3(0, ground() + 25, 0) : b.getCenter(new T.Vector3());
    const r = b.isEmpty() ? 120 : Math.max(40, b.getSize(new T.Vector3()).length());
    const dir = new T.Vector3(...({ persp: [1, .72, 1.5], front: [0, 0, 1], side: [1, 0, 0], top: [0, 1, .0001] }[v])).normalize();
    const fov = v === 'persp' ? 40 : 14;
    a.cam.fov = fov; a.cam.updateProjectionMatrix();
    a.cam.position.copy(c).addScaledVector(dir, (r * .62) / Math.sin(fov * DEG / 2));
    a.orbit.target.copy(c); a.orbit.update(); SceneEd.redraw(); paint();
  }
  function snapTo(v) {
    step = +v || 0; keep('snap', step);
    const g = ed()?.gizmo; if (!g) return;
    g.setTranslationSnap(step ? step * M : null); g.setRotationSnap(step ? 15 * DEG : null);
  }

  // ----- moves typed on the keyboard: G, R or S, then X, Y or Z for the line, then a number, then Return -----
  const OPN = { move: 'Move', turn: 'Turn', size: 'Stretch' }, AX = ['X', 'Y', 'Z'], GIZ = { move: 'translate', turn: 'rotate', size: 'scale' };
  const AXN = ['across', 'up', 'front to back'];
  function setTool(op) { const g = ed()?.gizmo; if (!g) return; g.setMode(GIZ[op]); for (const b of SceneEd.wrap.querySelectorAll('[data-tool]')) b.classList.toggle('on', b.dataset.tool === g.mode); }
  function startType(op, dup = false) {
    const P = sel(); if (!P) return say('Pick a shape first');
    if (typing) endType(true);
    setTool(op); typing = { op, axis: null, num: '', P, orig: structuredClone(P), dup }; chipPaint();
  }
  function restore(t) { const P = t.P; for (const k of Object.keys(P)) if (!(k in t.orig)) delete P[k]; Object.assign(P, structuredClone(t.orig)); }
  // the change, from where it was: a move in the units shown, a turn in degrees, a stretch in times bigger
  function applyTo(P, t) {
    const n = parseFloat(t.num); if (!isFinite(n)) return false;
    if (t.op === 'move') { const ax = t.axis ?? 0, at = (P.at || [0, 0, 0]).map(Number); at[ax] = r4(at[ax] + n * UNITS[unit][0]); P.at = at; }
    else if (t.op === 'turn') { const ax = t.axis ?? 1, tr = (P.turn || [0, 0, 0]).map(Number); tr[ax] = +((tr[ax] + n) % 360).toFixed(3); P.turn = tr; }
    else { if (n <= 0) return false; stage(); const b = box(P); if (!b) return false; dims(P, b.size.map((v, i) => t.axis == null || t.axis === i ? v * n : null)); }
    return true;
  }
  const describe = t => t.op === 'move' ? `${t.num} ${UNITS[unit][1]} along ${AX[t.axis ?? 0]}` : t.op === 'turn' ? `${t.num}° round ${AX[t.axis ?? 1]}`
    : `${t.num} times${t.axis == null ? '' : ' along ' + AX[t.axis]}`;
  function preview() { const t = typing; if (!t) return; restore(t); applyTo(t.P, t); stage(); SceneEd.redraw(); chipPaint(); paint(); }
  function endType(ok) {
    const t = typing; if (!t) return; typing = null; chipPaint();
    if (!ok || !isFinite(parseFloat(t.num))) { restore(t); stage(); SceneEd.redraw(); SceneEd.refreshUI(); return; }
    SceneEd.record(); last = { op: t.op, axis: t.axis, num: t.num, dup: t.dup };
    say(`${t.dup ? 'Copied and moved' : t.op === 'move' ? 'Moved' : t.op === 'turn' ? 'Turned' : 'Stretched'} ${describe(t)}. ⇧R does it again`);
  }
  function typeKey(e) {
    const t = typing, k = e.key, lk = k.toLowerCase();
    if (e.metaKey || e.ctrlKey) { endType(true); return false; }
    if (/^(Shift|Alt|Meta|Control|CapsLock)$/.test(k)) return true;
    if (k === 'Escape') { endType(false); e.stopImmediatePropagation(); return true; }
    if (k === 'Enter') { endType(true); return true; }
    if (/^[xyz]$/.test(lk) && !e.altKey) { const a = 'xyz'.indexOf(lk); t.axis = t.axis === a ? null : a; preview(); return true; }
    if (/^[0-9.]$/.test(k)) { t.num += k; preview(); return true; }
    if (k === '-') { t.num = t.num.startsWith('-') ? t.num.slice(1) : '-' + t.num; preview(); return true; }
    if (k === 'Backspace') { t.num = t.num.slice(0, -1); preview(); return true; }
    if (/^[grs]$/.test(lk) && !e.shiftKey) { restore(t); t.op = { g: 'move', r: 'turn', s: 'size' }[lk]; setTool(t.op); preview(); return true; }
    endType(true); return false;   // anything else: keep what is typed, and the key does what it does
  }
  function chipPaint() {
    if (!chip) return; const t = typing; chip.hidden = !t; if (!t) return;
    const ax = t.axis ?? (t.op === 'move' ? 0 : t.op === 'turn' ? 1 : null), u = t.op === 'move' ? ' ' + UNITS[unit][1] : t.op === 'turn' ? '°' : '';
    const ask = t.op === 'move' ? 'Type how far' : t.op === 'turn' ? 'Type the degrees' : 'Type how many times bigger, like 2 or 0.5';
    chip.innerHTML = `<b>${t.dup ? 'Copy, then move' : OPN[t.op]}</b><span class="mtax">${[0, 1, 2].map(i => `<kbd class="a${i}${i === ax ? ' on' : ''}">${AX[i]}</kbd>`).join('')}</span>
      <span class="mtnum">${t.op === 'size' ? '×' : ''}${html(t.num || '…')}${t.num ? u : ''}</span>
      <em>${t.num ? 'Return to apply, Esc to cancel' : `${ask}. X, Y or Z picks the line. Esc cancels`}</em>`;
  }
  // the same again on what is picked: a copy and a move, made into a row
  function repeat() {
    if (!last) return say('Nothing to repeat yet. Type a move first: G, then X, then how far, then Return');
    let P = sel(); if (!P) return say('Pick a shape first');
    if (last.dup) P = dupe(P); if (!P) return;
    applyTo(P, last); stage(); SceneEd.record(); say(`Again: ${describe(last)}`);
  }
  function dupe(P) {
    const f = P && World.findPart(parts(), P.id); if (!f) return null;
    const c = clone(P); f.list.splice(f.list.indexOf(P) + 1, 0, c); World.ensureIds(parts()); SceneEd.select(c.id); SceneEd.record(); return c;
  }
  function dupMove() { if (!sel()) return say('Pick a shape to copy first'); if (dupe(sel())) { startType('move', true); say('A copy, right on top: press X, Y or Z, type how far, then Return'); } }
  // one snap step at a time with the arrows (ten with Shift); up and down with Option or Alt
  function nudge(ax, dir, big) {
    const P = sel(); if (!P) return;
    const d = (step || UNITS[unit][0]) * (big ? 10 : 1), at = (P.at || [0, 0, 0]).map(Number); at[ax] = r4(at[ax] + dir * d); P.at = at;
    stage(); SceneEd.record(); say(`Moved ${fmt(d)} ${UNITS[unit][1]} ${ax === 1 ? (dir > 0 ? 'up' : 'down') : AXN[ax]}`);
  }
  // the view turned round what it looks at, like the number pad in other modellers
  function orbit(dh, dv) {
    const a = ed(); if (!a?.cam || !a.orbit) return;
    const off = a.cam.position.clone().sub(a.orbit.target);
    if (view !== 'persp' || a.cam.fov < 30) { off.multiplyScalar(Math.sin(7 * DEG) / Math.sin(20 * DEG)); a.cam.fov = 40; a.cam.updateProjectionMatrix(); }
    const sp = new T.Spherical().setFromVector3(off); sp.theta += dh * DEG; sp.phi = Math.min(Math.PI / 2 - .02, Math.max(.05, sp.phi - dv * DEG));
    a.cam.position.copy(a.orbit.target).add(new T.Vector3().setFromSpherical(sp)); a.orbit.update(); view = 'persp'; SceneEd.redraw(); paint();
  }
  function cycle(d) {
    const L = parts().filter(P => !P.hidden && P.type !== 'light'); if (!L.length) return;
    const i = L.indexOf(sel()), P = L[((i < 0 ? (d > 0 ? -1 : 0) : i) + d + L.length) % L.length]; SceneEd.select(P.id); say(`${named(P)} picked`);
  }
  function showAll() { let n = 0; const walk = L => L.forEach(P => { if (P.hidden) { delete P.hidden; n++; } walk(P.children || []); }); walk(parts());
    SceneEd.record(); say(n ? `${n} hidden shape${n > 1 ? 's' : ''} shown again` : 'Nothing is hidden'); }
  function panel(which) { const c = 'm-no-' + which, now = document.body.classList.toggle(c);
    say(now ? `${which === 'insp' ? 'The right panel is hidden. N' : 'The parts list is hidden. T'} brings it back` : `${which === 'insp' ? 'The right panel' : 'The parts list'} is back`); }
  function nextSnap() { const i = SNAPS.findIndex(x => x[0] === step), v = SNAPS[(i + 1) % SNAPS.length]; snapTo(v[0]);
    const el = strip?.querySelector('[data-mo="snap"]'); if (el) el.value = String(v[0]); say(v[0] ? `Moves snap to ${v[1]}` : 'Snapping is off'); }
  function nextUnit() { const ks = Object.keys(UNITS), u = ks[(ks.indexOf(unit) + 1) % ks.length]; api.setUnit(u); say(`Sizes in ${UNITS[u][1]}`); }
  function toggleLock() { lock = !lock; keep('lock', lock ? '1' : '0'); SceneEd.refreshUI(); say(lock ? 'Keep proportions is on: one size changes all three' : 'Keep proportions is off: each size on its own'); }
  function onFloor(where) { const P = sel(); if (!P) return say('Pick a shape first'); stage(); place(P, where === 'floor' ? [null, 0, null] : [0, null, 0]); SceneEd.record();
    say(where === 'floor' ? `${named(P)} is on the floor` : `${named(P)} is in the middle`); }

  // ----- every key, on a card (? opens it) -----
  const KEYS = [
    ['Make', [['⇧ A', 'Add any shape'], ['⇧ D', 'Copy it, then move the copy'], ['M', 'Mirror left to right'], ['⇧ M', 'Mirror front to back'], ['X', 'Delete']]],
    ['Move exactly', [['G', 'Move'], ['R', 'Turn'], ['S', 'Stretch'], ['X  Y  Z', 'Then the line to move along'], ['30  ↵', 'Then how far, and Return'], ['⇧ R', 'The last one again']]],
    ['Nudge', [['←  →  ↑  ↓', 'One snap step'], ['⇧ arrows', 'Ten steps'], [`${ALT}↑  ${ALT}↓`, 'Up and down'], ['D', 'Down to the floor'], ['C', 'To the middle']]],
    ['Combine and shape', [['J', 'Join it to the next shape you click'], ['K', 'Cut the next shape you click out of it'], ['O', 'Keep only the overlap'], ['Tab', 'Edit mesh'], ['1 / 2 / 3', 'Points / edges / faces while editing']]],
    ['Sketch and pull', [['⇧ B', 'Draw a rectangle'], ['⇧ C', 'Draw a circle'], ['⇧ P', 'Draw a polygon'], ['⇧ U', 'Push or pull a face']]],
    ['Look', [['1  3  7', 'Front, side, top'], ['0', 'All round'], ['4  6  8  2', 'Turn the view'], ['9', 'From the other side'], ['F', 'Frame what is picked'], ['Home', 'Frame everything']]],
    ['Pick and tidy', [['[  ]', 'Pick the one before or after'], ['H', 'Hide it'], [`${ALT}H`, 'Show everything again'], ['L', 'Keep proportions on or off'], ['⇧ S', 'Next snap step'], ['U', 'Next unit'], ['N', 'Hide the right panel'], ['T', 'Hide the parts list']]],
  ];
  function keySheet(show = !sheet) {
    if (!show) { sheet?.remove(); sheet = null; return; }
    if (sheet || !SceneEd.wrap) return;
    sheet = document.createElement('div'); sheet.className = 'mkeysheet';
    sheet.innerHTML = `<div class="mkshead"><b>Keys in Model mode</b><span class="msp"></span><button class="tb small" data-ks="learn">Practise them</button><button class="ib" data-ks="x" title="Close (Esc)" aria-label="Close">✕</button></div>
      <div class="mksgrid">${KEYS.map(([h, ks]) => `<section><h4>${h}</h4>${ks.map(([k, t]) => `<div class="mksrow"><span class="mkcaps">${k.split(/\s{2,}/).map(x => `<kbd>${html(x)}</kbd>`).join('')}</span><span>${t}</span></div>`).join('')}</section>`).join('')}</div>
      <p class="mksfoot">Try it: pick a shape, press <kbd>G</kbd> <kbd>X</kbd> <kbd>3</kbd> <kbd>0</kbd> <kbd>↵</kbd> and it moves exactly 30 ${UNITS[unit][1]} along the red line.</p>`;
    sheet.addEventListener('click', e => { const k = e.target.closest('[data-ks]')?.dataset.ks; if (k === 'x') keySheet(false); if (k === 'learn') { keySheet(false); Guides.coach.start('model-keys', 'model'); } });
    SceneEd.wrap.querySelector('.vp').appendChild(sheet);
  }

  // ----- goals drawn in the view, for the guides: see-through shapes to build to -----
  const GEO = {};
  const geoOf = kind => GEO[kind] ||= ({ sphere: () => new T.SphereGeometry(.5, 28, 18), cylinder: () => new T.CylinderGeometry(.5, .5, 1, 36), cone: () => new T.ConeGeometry(.5, 1, 36),
    torus: () => new T.TorusGeometry(.4, .1, 14, 40), capsule: () => new T.CapsuleGeometry(.25, .5, 6, 20) }[kind] || (() => new T.BoxGeometry(1, 1, 1)))();
  function ghosts(list = []) { const k = JSON.stringify(list); if (k === ghostKey) return; ghostKey = k; ghostList = list; ghostGrp = null; SceneEd.redraw(); }
  function ghostGroup() {
    if (ghostGrp || !ghostList.length) return ghostGrp;
    const grp = new T.Group();
    for (const gh of ghostList) {
      const g = geoOf(gh.kind).clone(), tr = gh.turn || [0, 0, 0];
      g.rotateX(tr[0] * DEG); g.rotateY(tr[1] * DEG); g.rotateZ(tr[2] * DEG); g.computeBoundingBox();
      const bb = g.boundingBox, sz = bb.getSize(new T.Vector3()), c = bb.getCenter(new T.Vector3()); g.translate(-c.x, -c.y, -c.z);
      const st = gh.state || 'now', col = st === 'done' ? 0x4ade80 : st === 'later' ? 0xa7adbb : 0x7fd1a8;
      const fill = new T.Mesh(g, new T.MeshBasicMaterial({ color: col, transparent: true, opacity: st === 'now' ? .22 : st === 'done' ? .1 : .05, depthWrite: false }));
      const edge = new T.LineSegments(new T.EdgesGeometry(g, 25), new T.LineBasicMaterial({ color: col, transparent: true, opacity: st === 'later' ? .3 : .95, depthWrite: false }));
      fill.renderOrder = edge.renderOrder = 3;
      const one = new T.Group(); one.add(fill, edge); one.userData.gh = gh;
      one.scale.set(...gh.size.map((v, i) => Math.max(1e-4, v) * M / Math.max(1e-6, [sz.x, sz.y, sz.z][i])));
      grp.add(one);
    }
    return ghostGrp = grp;
  }
  // the label over the goal being built now
  function placeGhostTag() {
    if (!gtag) return; const a = ed(), gh = ghostList.find(x => (x.state || 'now') === 'now' && x.label);
    if (!gh || !a?.cam) { gtag.hidden = true; return; }
    const top = new T.Vector3(gh.at[0] * M, ground() + (gh.at[1] + gh.size[1]) * M, gh.at[2] * M).project(a.cam), vp = gtag.parentElement;
    if (top.z > 1) { gtag.hidden = true; return; }
    gtag.hidden = false; if (gtag.textContent !== gh.label) gtag.textContent = gh.label;
    gtag.style.left = Math.round((top.x + 1) / 2 * vp.clientWidth) + 'px'; gtag.style.top = Math.round((1 - top.y) / 2 * vp.clientHeight) + 'px';
  }

  // ----- the bar, the line at the bottom, the size over what is picked -----
  function build() {
    const W = SceneEd.wrap; if (bar && W.contains(bar)) return;
    bar = document.createElement('div'); bar.className = 'mbar';
    const b = (m, label, title, icon = '') => `<button class="tb small" data-m="${m}" title="${html(title)}">${icon ? svg(icon) : ''}<span>${label}</span></button>`;
    bar.innerHTML = `
      <div class="mgrp"><em>Add a shape</em><div class="mrow">${SHAPES.slice(0, 6).map(([k, l]) => b('add:' + k, l, `Add a ${l.toLowerCase()} beside the others`, ICON[k])).join('')}
        ${b('more', 'More', 'More shapes, lights and groups  ⇧A')}</div></div>
      <div class="mgrp"><em>Change it</em><div class="seg mtools"><button data-tool="translate" title="Move  G">Move</button><button data-tool="rotate" title="Turn  R">Turn</button><button data-tool="scale" title="Stretch  S">Stretch</button></div></div>
      <div class="mgrp"><em>Shape it</em><div class="mrow">${b('edit', 'Edit mesh', 'Pick points, edges or faces and pull them  Tab')}${b('sculpt', 'Sculpt', 'Push and pull it like clay with a brush')}</div></div>
      <div class="mgrp"><em>Combine</em><div class="mrow">${b('join', 'Join', 'Make two shapes one: pick one, Join, click the other  J')}${b('cut', 'Cut', 'Cut one shape out of another: pick the one to keep, Cut, click the one to cut away  K')}${b('overlap', 'Overlap', 'Keep only where two shapes overlap  O')}</div></div>
      <div class="mgrp"><em>Copy</em><div class="mrow">${b('mirror', 'Mirror', 'A mirrored copy on the other side of the middle line  M')}${b('dup', 'Duplicate', 'A copy beside it  ⌘D, or ⇧D for a copy you move by typing')}${b('del', 'Delete', 'Delete  X')}</div></div>
      <div class="mgrp"><em>Make a part</em><div class="mrow">${b('part', 'Precise parts', 'Parts made to the millimetre, ready to drop test and print: a sliding box, a watch band made to a wrist')}</div></div>
      <div class="mgrp mex"><em>Sketch and pull</em><div class="mrow msketch"></div></div>
      <div class="mgrp mex"><em>Import and look</em><div class="mrow mextras"></div></div>
      <span class="msp"></span>
      <div class="mgrp"><em>View</em><div class="seg mviews"><button data-mv="persp" title="All round  0">3D</button><button data-mv="front" title="From the front  1">Front</button><button data-mv="side" title="From the side  3">Side</button><button data-mv="top" title="From the top  7">Top</button></div></div>`;
    strip = document.createElement('div'); strip.className = 'mstrip';
    strip.innerHTML = `<div class="mnext"><b>Next</b><span></span></div><span class="msp"></span>
      <label class="mopt"><span>Units</span><select data-mo="unit">${Object.entries(UNITS).map(([k, [, l]]) => `<option value="${k}"${k === unit ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
      <label class="mopt"><span>Snap</span><select data-mo="snap">${SNAPS.map(([v, l]) => `<option value="${v}"${v === step ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
      <button class="tb small" data-m="keys" title="Every key in Model mode  ?">Keys</button>
      <button class="tb small" data-m="learn" title="Step-by-step modeling guides">Learn modeling</button>
      <button class="tb small" data-m="image" title="Put a picture of what you made, cut out with no background, into your image">Put in my image</button>
      <button class="tb small primary" data-m="video" title="Put what you made into your video's 3D world">Put in my video</button>`;
    tag = document.createElement('div'); tag.className = 'msize-tag'; tag.hidden = true;
    chip = document.createElement('div'); chip.className = 'mtype'; chip.hidden = true;
    gtag = document.createElement('div'); gtag.className = 'mghost-tag'; gtag.hidden = true;
    W.append(bar, strip); W.querySelector('.vp').append(tag, chip, gtag);
    // a click in the view keeps what was typed, then does what it does
    W.addEventListener('pointerdown', e => { if (typing && !e.target.closest('.mtype')) endType(true); if (sheet && !e.target.closest('.mkeysheet, [data-m="keys"]')) keySheet(false); }, true);
    bar.addEventListener('click', onBar); strip.addEventListener('click', onBar);
    strip.addEventListener('change', e => { const s = e.target.dataset.mo; if (s === 'unit') { unit = e.target.value; keep('unit', unit); SceneEd.refreshUI(); paint(); }
      if (s === 'snap') { snapTo(e.target.value); say(step ? `Moves snap to ${SNAPS.find(x => x[0] === step)[1]}, turns to 15°` : 'Snapping is off: moves and turns are free'); } });
  }
  function onBar(e) {
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.mv) { e.stopPropagation(); return look(t.dataset.mv); }
    const m = t.dataset.m; if (!m) return;   // Move, Turn and Stretch, and the sketch tools, are the scene editor's own
    e.stopPropagation();
    if (m.startsWith('add:')) add(m.slice(4));
    else if (m === 'more') addMenu(t);
    else if (m === 'part') { if (typeof Parts !== 'undefined') Parts.menu(t); }
    else if (m === 'edit') edit();
    else if (m === 'sculpt') sculpt();
    else if (OPS[m]) combine(m);
    else if (m === 'mirror') { if (!sel()) return say('Pick a shape to mirror first');
      UI.menu(t, [{ value: 0, label: 'Left to right', hint: 'across the red line' }, { value: 2, label: 'Front to back', hint: 'across the blue line' }], null, v => mirror(v)); }
    else if (m === 'dup' || m === 'del') { if (!sel()) return say('Pick a shape first'); SceneEd.wrap.querySelector(`.insp [data-act="${m}"]`)?.click(); }
    else if (m === 'learn') Guides.open('path:model');
    else if (m === 'keys') keySheet();
    else if (m === 'video') toVideo();
    else if (m === 'image') toImage();
    paint();
  }
  // every kind there is: the shapes first, then lights and groups, then the rest (furniture, nature, products…)
  function addMenu(anchor) {
    const basic = new Map(SHAPES), lit = ['point', 'spot', 'group', 'camera'];
    const items = SceneEd.kinds.map(([value, label]) => ({ value, label: basic.get(value) || label, group: basic.has(value) ? 'Shapes' : lit.includes(value) ? 'Lights and groups' : 'More' }));
    const rank = g => ['Shapes', 'Lights and groups', 'More'].indexOf(g);
    items.sort((a, b) => rank(a.group) - rank(b.group));
    UI.menu(anchor || bar.querySelector('[data-m="more"]'), items, null, k => add(k));
  }
  // the buttons that are on, and the line that says what to do next
  function paint() {
    if (!on || !bar) return;
    const P = sel(), ms = Mesh.state;
    bar.querySelector('[data-m="edit"]')?.classList.toggle('on', !!ms.editing && !ms.sculpt);
    bar.querySelector('[data-m="sculpt"]')?.classList.toggle('on', !!ms.sculpt);
    for (const k of Object.keys(OPS)) bar.querySelector(`[data-m="${k}"]`)?.classList.toggle('on', ms.pending?.op === OPS[k][0]);
    for (const x of bar.querySelectorAll('[data-mv]')) x.classList.toggle('on', x.dataset.mv === view);
    for (const x of bar.querySelectorAll('[data-m="edit"], [data-m="sculpt"], [data-m="mirror"], [data-m="dup"], [data-m="del"], [data-m="join"], [data-m="cut"], [data-m="overlap"]'))
      x.disabled = !P && !(x.dataset.m === 'edit' && ms.editing) && !(x.dataset.m === 'sculpt' && ms.sculpt);
    const n = parts().filter(x => !x.hidden).length, sk = Sketch?.state?.tool;
    const next = ms.pending ? `Click the other shape. ${ms.pending.op === 'SUBTRACTION' ? 'It is cut away and hidden, so you can bring it back from the list on the left.' : ''}`
      : ms.sculpt ? 'Drag on the shape to push it out. Hold ⌘ or Ctrl to press in. [ and ] size the brush. Sculpt again when you are done.'
      : ms.editing ? 'Press 1 for points, 2 for edges, 3 for faces. Drag the gizmo to shape the pick. Edge mode has Ring, Boundary and Split; Tab when done.'
      : sk === 'push' ? 'Drag any face in or out. Pull a face into its shape to cut a hole.'
      : sk ? 'Drag on the floor or on a face to sketch, then pull the orange arrow up to make it solid.'
      : !n ? 'Start with a shape: click Cube, Sphere or Cylinder up top. Each square of the grid is 10 cm.'
      : !P ? 'Click a shape to pick it. Drag empty space to look around, scroll to zoom.'
      : n < 2 ? 'Drag the arrows to move it, or type its exact size on the right. Then add another shape to build with.'
      : 'Overlap two shapes, then Join them into one, or Cut one out of the other. Export saves it to 3D print.';
    const fresh = said && Date.now() - saidAt < 4500, line = fresh ? said : next, el = strip.querySelector('.mnext span');
    const lab = !fresh || /^(Now|Drag|Click)/.test(said) ? 'Next' : /^(Pick|Nothing|There is|Could not)/.test(said) ? 'Tip' : /…$/.test(said) ? 'Wait' : 'Done';
    const lb = strip.querySelector('.mnext b'); if (lb.textContent !== lab) lb.textContent = lab;
    if (el.textContent !== line) el.textContent = line;
    // the size boxes, as it is now, unless one is being typed in
    const box1 = P && box(P);
    for (const i of SceneEd.wrap.querySelectorAll('.insp input[data-md]')) {
      if (document.activeElement === i || !box1) continue;
      const k = i.dataset.md, j = +i.dataset.i, v = k === 'size' ? fmt(box1.size[j]) : k === 'at' ? fmt(j === 1 ? box1.lift : box1.mid[j]) : String(+((P.turn || [0, 0, 0])[j] || 0).toFixed(1));
      if (i.value !== v) i.value = v;
    }
  }
  function placeTag() {
    const P = sel(), a = ed(); if (!tag) return;
    const b = P && a?.cam && box(P);
    if (!b || Mesh.state.sculpt) { tag.hidden = true; return; }
    const top = new T.Vector3((b.b.min.x + b.b.max.x) / 2, b.b.max.y, (b.b.min.z + b.b.max.z) / 2).project(a.cam), vp = tag.parentElement;
    if (top.z > 1) { tag.hidden = true; return; }
    tag.hidden = false; tag.textContent = `${fmt(b.size[0])} × ${fmt(b.size[1])} × ${fmt(b.size[2])} ${UNITS[unit][1]}`;
    tag.style.left = Math.round((top.x + 1) / 2 * vp.clientWidth) + 'px'; tag.style.top = Math.round((1 - top.y) / 2 * vp.clientHeight) + 'px';
  }
  // the first time: what this is, and three ways in
  function showWelcome() {
    if (welcome || parts().length || pref('welcomed', '') === '1') return;
    welcome = document.createElement('div'); welcome.className = 'mwelcome';
    welcome.innerHTML = `<h3>Make something in 3D</h3><p>Build with shapes on the grid: type exact sizes, join and cut them, shape and sculpt them. Then 3D print it or put it in a video.</p>
      <div class="mwbtns"><button class="tb primary" data-w="learn">Show me how</button><button class="tb" data-w="cube">Start with a cube</button><button class="tb" data-w="x">Just look around</button></div>`;
    welcome.addEventListener('click', e => { const w = e.target.closest('[data-w]')?.dataset.w; if (!w) return; hideWelcome();
      if (w === 'learn') Guides.coach.start('model-first', 'model'); else if (w === 'cube') add('box'); });
    SceneEd.wrap.querySelector('.vp').appendChild(welcome);
  }
  function hideWelcome() { if (welcome) { welcome.remove(); welcome = null; keep('welcomed', '1'); } }

  // ----- the inspector: size, place and turn, in the units shown -----
  const trio = (k, label, names, vals, st) => `<div class="vec"><div class="vh"><span>${label}</span>${k === 'size' ? `<button class="check ${lock ? 'on' : ''}" data-m="lock" title="Change all three together, keeping its proportions"><i></i>Keep proportions</button>` : ''}</div>
    <div class="v3 mv3">${names.map((n, i) => `<label title="${n[1]}"><span>${n[0]}</span><input data-md="${k}" data-i="${i}" type="number" step="${st}" value="${vals[i]}"></label>`).join('')}</div></div>`;
  function inspectorTop(P) {
    if (!on) return '';
    const b = box(P), U = UNITS[unit], st = unit === 'mm' ? 1 : unit === 'cm' ? .1 : unit === 'in' ? .125 : .01, t = (P.turn || [0, 0, 0]).map(v => +(+v || 0).toFixed(1));
    const sz = b ? b.size.map(fmt) : ['', '', ''], at = b ? [fmt(b.mid[0]), fmt(b.lift), fmt(b.mid[2])] : ['', '', ''];
    return `<div class="msize">${trio('size', `Size ${U[1]}`, [['W', 'Width, left to right'], ['H', 'Height'], ['D', 'Depth, front to back']], sz, st)}
      ${trio('at', `Place ${U[1]}`, [['X', 'Across: its middle, from the red line'], ['Lift', 'Its bottom, off the floor'], ['Z', 'Front to back: its middle, from the blue line']], at, st)}
      ${trio('turn', 'Turn °', [['X', 'Tip forward'], ['Y', 'Spin round'], ['Z', 'Tip sideways']], t, step ? 15 : 1)}
      <div class="acts"><button class="tb small" data-m="floor" title="Its bottom on the floor">Drop to floor</button><button class="tb small" data-m="centre" title="Its middle on the middle of the grid">To the middle</button></div></div>`;
  }
  function onInspector(e) {
    const i = e.target; if (!on || !i.dataset?.md) return;
    const P = sel(); if (!P) return;
    const v = +i.value; if (!isFinite(v)) return;
    const k = i.dataset.md, j = +i.dataset.i, m = v * UNITS[unit][0];
    stage();
    if (k === 'size') { const b = box(P); if (!b) return; const want = [null, null, null];
      if (lock) { const r = m / Math.max(1e-6, b.size[j]); for (let n = 0; n < 3; n++) want[n] = b.size[n] * r; } else want[j] = m;
      dims(P, want); }
    else if (k === 'at') { const want = [null, null, null]; want[j] = m; place(P, want); }
    else if (k === 'turn') { const t = (P.turn || [0, 0, 0]).map(Number); t[j] = v; P.turn = t; }
    SceneEd.record(); paint();
  }
  document.addEventListener('change', e => { if (e.target.closest?.('.sced .insp')) onInspector(e); });
  document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.dataset?.md && e.target.closest('.sced .insp')) { e.target.blur(); } }, true);
  // the inspector's own buttons: proportions, to the floor, to the middle
  function inspectorClick(btn) {
    const m = btn.dataset.m; if (!on || !m) return false;
    const P = sel();
    if (m === 'lock') { lock = !lock; keep('lock', lock ? '1' : '0'); btn.classList.toggle('on', lock); return true; }
    if (!P) return false;
    stage();
    if (m === 'floor') place(P, [null, 0, null]); else if (m === 'centre') place(P, [0, null, 0]); else return false;
    SceneEd.record(); return true;
  }
  function emptyInspector() {
    if (!on) return '';
    const n = parts().filter(x => !x.hidden).length, k = (...ks) => ks.map(x => `<kbd>${x}</kbd>`).join('');
    return `<div class="hd">Model</div><p class="note">${n ? `${n} shape${n > 1 ? 's' : ''}. Click one to pick it, then type its size here.` : 'Nothing here yet. Add a shape from the bar up top.'}</p>
      <div class="mkeys"><div>${k('⇧', 'A')}<span>Add a shape</span></div><div>${k('G')} ${k('X')} ${k('3')}${k('0')} ${k('↵')}<span>Move 30 along X</span></div>
      <div>${k('R')} ${k('S')}<span>Turn, stretch, the same way</span></div><div>${k('⇧', 'D')}<span>Copy, then move it</span></div><div>${k('⇧', 'R')}<span>Do it again</span></div>
      <div>${k('J')} ${k('K')} ${k('O')}<span>Join, cut, overlap</span></div><div>${k('1')} ${k('3')} ${k('7')} ${k('0')}<span>Front, side, top, all round</span></div>
      <div>${k('?')}<span>Every key</span></div></div>
      <p class="note">Each small square of the grid is 10 cm and each big one a metre. The red line runs left to right, the blue one front to back.</p>`;
  }

  // ----- out: files, and the video -----
  const fileName = ext => `${String(typeof projectName !== 'undefined' && projectName !== 'Untitled' ? projectName : 'Model').replace(/\.rip$/i, '').replace(/[\\/:*?"<>|]+/g, '-')}.${ext}`;
  const download = (blob, name) => { const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); };
  // every visible surface, in metres, the floor at 0: [[x, y, z] × 3] per triangle
  async function triangles() {
    const L = S.model; if (!L) return [];
    stage(); for (let i = 0; i < 100 && World.pending > 0; i++) await new Promise(r => setTimeout(r, 100));
    const { B, ground: g } = World.stage(L, state(L, time), time), out = [], v = new T.Vector3();
    B.props.updateWorldMatrix(true, true);
    const guide = n => { for (let x = n; x && x !== B.props; x = x.parent) if (x.userData?.guide || x.userData?.bulb) return true; return false; };
    B.props.traverseVisible(n => {
      if (!n.isMesh || n.isInstancedMesh || n.material?.isShaderMaterial || guide(n)) return;
      const pos = n.geometry?.attributes?.position; if (!pos) return;
      const idx = n.geometry.index, cnt = idx ? idx.count : pos.count, flipW = n.matrixWorld.determinant() < 0;
      const at = i => { v.fromBufferAttribute(pos, idx ? idx.getX(i) : i).applyMatrix4(n.matrixWorld); return [v.x / M, (v.y - g) / M, v.z / M]; };
      for (let i = 0; i + 2 < cnt; i += 3) { const a = at(i), b = at(i + 1), c = at(i + 2); out.push(flipW ? [a, c, b] : [a, b, c]); }
    });
    return out;
  }
  // STL for slicers: millimetres, Z up
  function stl(tris) {
    const buf = new ArrayBuffer(84 + tris.length * 50), d = new DataView(buf);
    d.setUint32(80, tris.length, true);
    let o = 84;
    for (const t of tris) {
      const p = t.map(([x, y, z]) => [x * 1000, -z * 1000, y * 1000]);
      const u = [p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]], w = [p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2]];
      const nx = u[1] * w[2] - u[2] * w[1], ny = u[2] * w[0] - u[0] * w[2], nz = u[0] * w[1] - u[1] * w[0], l = Math.hypot(nx, ny, nz) || 1;
      for (const x of [nx / l, ny / l, nz / l, ...p.flat()]) { d.setFloat32(o, x, true); o += 4; }
      d.setUint16(o, 0, true); o += 2;
    }
    return new Blob([buf], { type: 'model/stl' });
  }
  // OBJ for other 3D apps: metres, Y up
  function obj(tris) {
    const lines = ['# Riptide model, metres, Y up', 'o Model'];
    for (const t of tris) for (const [x, y, z] of t) lines.push(`v ${r4(x)} ${r4(y)} ${r4(z)}`);
    for (let i = 0; i < tris.length; i++) lines.push(`f ${i * 3 + 1} ${i * 3 + 2} ${i * 3 + 3}`);
    return new Blob([lines.join('\n') + '\n'], { type: 'text/plain' });
  }
  async function glb(kind) {
    const L = S.model;
    const validateRig=P=>{if(P.armature?.weights){Armature.validateRig(P.armature,P.mesh);if(Mesh.state.editing===P.id)throw Error('Finish rest point editing before exporting the skin');}for(const c of P.children||[])validateRig(c);};for(const P of L.p.objects||[])validateRig(P);stage();
    const { B, ground: g } = World.stage(L, state(L, time), time);
    const hidden = []; B.props.traverse(n => { if (n.visible && (n.userData.guide || n.userData.bulb || n.isPoints || n.material?.isShaderMaterial)) { n.visible = false; hidden.push(n); } });
    const wrap = new T.Group(); wrap.name = 'Model'; wrap.scale.setScalar(1 / M); wrap.position.y = -g / M;
    const parent = B.props.parent; wrap.add(B.props);
    const back = kind !== 'usdz' && typeof Human !== 'undefined' && Human.plain ? Human.plain(wrap) : null;
    try { if (kind === 'usdz') return new Blob([(await Usd.usdz(wrap)).bytes], { type: 'model/vnd.usdz+zip' });
      const animations=[];const collect=P=>{if(P.hidden)return;if(P.armature?.weights){let node;wrap.traverse(n=>{if(n.userData.partId===P.id&&n.children?.some(x=>x.userData.customArmatureMesh))node=n;});if(!node)throw Error('Custom rig could not be drawn for GLB export');const c=Armature.clip(P,node);if(c)animations.push(c);}for(const c of P.children||[])collect(c);};for(const P of L.p.objects||[])collect(P);
      return new Blob([await new T.GLTFExporter().parseAsync(wrap, { binary: true, onlyVisible: true, animations })], { type: 'model/gltf-binary' }); }
    finally { back?.(); parent?.add(B.props); for (const n of hidden) n.visible = true; }
  }
  async function save(kind) {
    if (!parts().some(P => !P.hidden)) return say('Nothing to export yet: add a shape first');
    say('Exporting…');
    try {
      if (kind === 'glb') { const b = await glb(); download(b, fileName('glb')); return say(`Saved ${fileName('glb')}: for other 3D apps and game engines`); }
      if (kind === 'usdz') { const b = await glb('usdz'); download(b, fileName('usdz')); return say(`Saved ${fileName('usdz')}: phones open it in their augmented reality view, and 3D apps read it`); }
      const tris = await triangles(); if (!tris.length) return say('There is nothing solid to export');
      if (kind === 'stl') { download(stl(tris), fileName('stl')); return say(`Saved ${fileName('stl')} in millimetres: open it in your 3D printer's slicer`); }
      download(obj(tris), fileName('obj')); say(`Saved ${fileName('obj')} in metres`);
    } catch (e) { say(`Could not export: ${e.message || e}`); }
  }
  function exportMenu(anchor) {
    const P = typeof Parts !== 'undefined' && Parts.on;
    UI.menu(anchor, [{ value: 'stl', label: 'STL, to 3D print', hint: 'mm' }, ...(P ? [{ value: '3mf', label: '3MF, to 3D print, each part apart', hint: 'mm' }, { value: 'check', label: 'Check it prints', hint: '' }] : []),
      { value: 'obj', label: 'OBJ, for other 3D apps', hint: 'm' },
      { value: 'glb', label: 'GLB, with colours and finishes', hint: 'm' }, { value: 'usdz', label: 'USDZ, for augmented reality on phones', hint: 'm' }, { value: 'image', label: 'Put it in my image', hint: '' }, { value: 'video', label: 'Put it in my video', hint: '' }], null,
      v => v === 'video' ? toVideo() : v === 'image' ? toImage() : P && (v === 'stl' || v === '3mf') ? Parts.save(v) : P && v === 'check' ? Parts.check() : save(v));
  }
  // into the video: a copy of what is made, as one group in the 3D world (a studio when there is none)
  function toVideo() {
    const keepers = parts().filter(P => !P.hidden && P.type !== 'light');
    if (!keepers.length) return say('Nothing to put in yet: add a shape first');
    const g = { type: 'group', name: 'Model', at: [0, 0, 0], children: keepers.map(clone) };
    setMode('video');
    let W = S.layers.find(x => x.type === 'world');
    if (!W) W = addWorld('studio');
    (W.p.objects ||= []).push(g); World.ensureIds(W.p.objects);
    setSelection([W.id]); refresh();
    status(`Your model is in ${W.name}, as one group. Edit scene there to place it, light it and film it`);
  }

  // into the image: a picture of what is made, seen as it is on screen, with no floor or background behind it (cut
  // out), as an image layer you can move, size and finish like any photo
  let alphaR = null;
  async function toImage() {
    const a = ed(), L = workshop(), keepers = parts().filter(P => !P.hidden && P.type !== 'light');
    if (!keepers.length) return say('Nothing to put in yet: add a shape first');
    if (!a?.cam) return say('The 3D view is not ready yet');
    say('Making a picture of it…');
    let url;
    try {
      if (!alphaR) { alphaR = new T.WebGLRenderer({ alpha: true, antialias: true, premultipliedAlpha: false, preserveDrawingBuffer: true });
        alphaR.setClearColor(0, 0); alphaR.outputColorSpace = World.renderer?.outputColorSpace || alphaR.outputColorSpace;
        alphaR.toneMapping = World.renderer?.toneMapping ?? alphaR.toneMapping; alphaR.toneMappingExposure = World.renderer?.toneMappingExposure ?? 1; }
      const { B } = World.stage(L, state(L, time), time);
      // only the parts and the lights: the floor, sky and guides are set aside for the moment
      const off = [], keepBg = B.scene.background, keepFog = B.scene.fog;
      for (const c of B.scene.children) if (c !== B.props) c.traverse(n => { if (n.visible && (n.isMesh || n.isLine || n.isPoints || n.isSprite)) { n.visible = false; off.push(n); } });
      B.props.traverse(n => { if (n.visible && (n.userData.guide || n.userData.bulb || n.isPoints)) { n.visible = false; off.push(n); } });
      B.scene.background = null; B.scene.fog = null;
      try {
        // the same view as on screen, drawn large, then trimmed to what is drawn
        B.scene.updateMatrixWorld(true);
        const box = new T.Box3(); for (const P of keepers) { const n = a.findNode(P.id); if (n) box.expandByObject(n, true); }
        const c = box.getCenter(new T.Vector3()), r = Math.max(1, box.getBoundingSphere(new T.Sphere()).radius);
        const cam = a.cam.clone(); cam.aspect = 1; cam.near = Math.max(.1, r / 100); cam.far = r * 400;
        const dir = new T.Vector3().subVectors(a.cam.position, a.orbit.target).normalize();
        cam.position.copy(c).addScaledVector(dir, r * 1.08 / Math.sin(cam.fov * DEG / 2)); cam.lookAt(c); cam.updateProjectionMatrix();
        const N = 1600; alphaR.setSize(N, N, false); alphaR.render(B.scene, cam);
        const cv = document.createElement('canvas'); cv.width = cv.height = N; const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(alphaR.domElement, 0, 0);
        const d = g.getImageData(0, 0, N, N).data; let x0 = N, y0 = N, x1 = -1, y1 = -1;
        for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (d[(y * N + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
        if (x1 < 0) throw new Error('nothing was drawn');
        const pad = 6, w = x1 - x0 + 1 + pad * 2, h = y1 - y0 + 1 + pad * 2, out = document.createElement('canvas'); out.width = w; out.height = h;
        out.getContext('2d').drawImage(cv, x0 - pad, y0 - pad, w, h, 0, 0, w, h);
        url = out.toDataURL('image/png');
      } finally {
        for (const n of off) n.visible = true; B.scene.background = keepBg; B.scene.fog = keepFog; SceneEd.redraw();
      }
    } catch (e) { return say(`Could not make the picture: ${e.message || e}`); }
    const im = new Image(); im.src = url; try { await im.decode(); } catch { return say('Could not make the picture'); }
    const id = 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name = (S.model?.name || 'Model').replace(/[^\w .-]/g, '') || 'Model';
    S.assets[id] = { name: name + '.png', src: url, w: im.naturalWidth, h: im.naturalHeight }; im._src = url; IMG[id] = im;
    setMode('image');
    // put in at a size that fits, keeping the canvas as it is (an empty image is not resized to the picture)
    (typeof _addImageLayer === 'function' ? _addImageLayer : addImageLayer)(id);
    status(`Your model is in your image as ${name}, cut out with no background. Move it, size it and finish it like any picture`);
  }

  // ----- in and out of the mode -----
  function enter() {
    if (on) return relink();
    if (!World.gl()) { UI.alert('Model mode needs 3D', 'This window cannot draw 3D: WebGL is turned off. Turn on hardware acceleration in the browser\'s settings, then reload.'); setMode('video'); return; }
    on = true;
    const L = workshop();
    SceneEd.pin(true); SceneEd.open(L);
    if (!SceneEd.open_) { on = false; SceneEd.pin(false); setMode('video'); return; }
    build();
    const ex = SceneEd.wrap.querySelector('header .extras'), sk = ex?.querySelector('.seg.sketch');
    if (sk) bar.querySelector('.msketch').appendChild(sk); if (ex) bar.querySelector('.mextras').appendChild(ex);
    dropWas = SceneEd.drop; SceneEd.drop = false; snapTo(step); Sketch?.retip?.();
    look('persp'); showWelcome();
    // a project opened or an undo while here swaps S.model for another: follow it
    clearInterval(timer); timer = setInterval(() => { if (!on) return; if (SceneEd.layer !== workshop()) relink(); if (typing && sel() !== typing.P) endType(true); paint(); }, 350); paint();
  }
  function leave() {
    if (!on) return;
    endType(true); keySheet(false); document.body.classList.remove('m-no-insp', 'm-no-outl');
    on = false; clearInterval(timer); hideWelcome(); if (gtag) gtag.hidden = true;
    if (Mesh.state.editing) { Mesh.state.sculpt = null; Mesh.stopEdit(); }
    Mesh.state.pending = null; if (Sketch?.state?.tool) Sketch.setTool(Sketch.state.tool);
    const g = ed()?.gizmo; g?.setTranslationSnap(null); g?.setRotationSnap(null);
    SceneEd.drop = dropWas;
    const ex = bar?.querySelector('.extras'), sk = bar?.querySelector('.msketch .seg.sketch'), at = SceneEd.wrap?.querySelector('header [data-act="add"]');
    if (ex && sk) ex.appendChild(sk); if (ex && at) at.after(ex);
    if (tag) tag.hidden = true;
    SceneEd.pin(false); SceneEd.close(true); Sketch?.retip?.();
  }
  function relink() { if (!on) return; SceneEd.relink(workshop()); paint(); }

  // the grid and its two lines, and the size over what is picked: drawn with the scene editor's own handles
  SceneEd.extras.push({
    overlay(hs) {
      if (!on) return;
      // this grid takes the place of the scene's plain one
      const old = hs.findIndex(h => h.type === 'GridHelper'); if (old >= 0) hs.splice(old, 1);
      if (!fine) {
        // each line in short pieces, so a line that runs behind the eye is still drawn in front of it; the middle lines are the two axes
        const grid = (n, every, color, opacity) => {
          const h = 5 * M, st = 10 * M / n, k = 40, pts = [];
          for (let i = 0; i <= n; i++) { if ((every && i % every === 0) || i * 2 === n) continue; const u = -h + i * st;
            for (let j = 0; j < k; j++) { const a = -h + j * 10 * M / k, b = a + 10 * M / k; pts.push(u, 0, a, u, 0, b, a, 0, u, b, 0, u); } }
          const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pts, 3));
          const l = new T.LineSegments(g, new T.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false })); l.frustumCulled = false; return l; };
        fine = new T.Group(); fine.add(grid(100, 10, 0xaab0bd, .3), grid(10, 0, 0xe4e7ee, .62));
        const line = (x, z, color) => { const pts = []; for (let j = -60; j <= 60; j++) pts.push(new T.Vector3(x * j * M / 2, 0, z * j * M / 2));
          const l = new T.Line(new T.BufferGeometry().setFromPoints(pts), new T.LineBasicMaterial({ color, transparent: true, opacity: .95, depthWrite: false })); l.frustumCulled = false; l.renderOrder = 2; return l; };
        axes = new T.Group(); axes.add(line(1, 0, 0xe5484d), line(0, 1, 0x3e8bff));
      }
      // the grid follows the zoom: close up its lines are a centimetre apart, far off a metre, always ten to a bold line
      const c = ed()?.cam, o = ed()?.orbit, far = c && o ? c.position.distanceTo(o.target) / M : 5;
      const s = 10 ** Math.round(Math.log10(Math.max(.05, far) / 4));
      // just over the floor: a hair close up, more from far off, where depth is coarser
      const lift = Math.max(.15, far * M * .002);
      fine.scale.setScalar(s); fine.position.set(0, ground() + lift, 0); axes.position.set(0, ground() + lift * 1.6, 0); hs.push(fine, axes);
      const gg = ghostGroup();
      if (gg) { for (const one of gg.children) { const gh = one.userData.gh; one.position.set(gh.at[0] * M, ground() + (gh.at[1] + gh.size[1] / 2) * M, gh.at[2] * M); } hs.push(gg); }
      placeTag(); placeGhostTag();
    },
    inspectorTop, emptyInspector,
    click: btn => inspectorClick(btn),
    key(e) {
      if (!on || ed()?.view === 'ghost') return false;
      if (typing) return typeKey(e);
      const k = e.key, lk = k.toLowerCase(), P = sel(), code = e.code;
      if (sheet && (k === 'Escape' || k === '?')) { keySheet(false); e.stopImmediatePropagation(); return true; }
      if (e.metaKey || e.ctrlKey || Mesh.state.editing) return false;
      if (e.altKey) {
        if (code === 'KeyH') { showAll(); return true; }
        if (P && (k === 'ArrowUp' || k === 'ArrowDown')) { nudge(1, k === 'ArrowUp' ? 1 : -1, e.shiftKey); return true; }
        return false;
      }
      if (k === '?') { keySheet(); return true; }
      const arrows = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [2, -1], ArrowDown: [2, 1] };
      if (P && arrows[k]) { nudge(arrows[k][0], arrows[k][1], e.shiftKey); return true; }
      if (e.shiftKey) {
        if (code === 'KeyA') { addMenu(); return true; }
        if (code === 'KeyD') { dupMove(); return true; }
        if (code === 'KeyR') { repeat(); return true; }
        if (code === 'KeyM') { if (P) mirror(2); else say('Pick a shape to mirror first'); return true; }
        if (code === 'KeyS') { nextSnap(); return true; }
        return false;
      }
      const v = { 1: 'front', 3: 'side', 7: 'top', 0: 'persp', 5: 'persp' }[k]; if (v) { look(v); return true; }
      const o = { 4: [-15, 0], 6: [15, 0], 8: [0, 15], 2: [0, -15], 9: [180, 0] }[k]; if (o) { orbit(...o); return true; }
      if ((lk === 'f' && !P) || k === 'Home') { look(view); return true; }
      if (k === '.' && P) { SceneEd.frame(P.id); return true; }
      if (/^[grs]$/.test(lk)) { if (!P) { say('Pick a shape first, then G moves it, R turns it and S stretches it'); return false; } startType({ g: 'move', r: 'turn', s: 'size' }[lk]); return true; }
      if (k === '[' || k === ']') { cycle(k === ']' ? 1 : -1); return true; }
      if (lk === 'n') { panel('insp'); return true; }
      if (lk === 't') { panel('outl'); return true; }
      if (lk === 'l') { toggleLock(); return true; }
      if (lk === 'u') { nextUnit(); return true; }
      if (!P) return false;
      if (lk === 'm') { mirror(0); return true; }
      if (lk === 'j') { combine('join'); return true; }
      if (lk === 'k') { combine('cut'); return true; }
      if (lk === 'o') { combine('overlap'); return true; }
      if (lk === 'd') { onFloor('floor'); return true; }
      if (lk === 'c') { onFloor('centre'); return true; }
      return false;
    },
  });
  // the guides' own words for what they watch
  const api = { enter, leave, relink, hideWelcome, exportMenu, add, dims, place, mirror, combine, look, save, toVideo, toImage, snapTo, edit, sculpt, box, stage,
    ghosts, keySheet, repeat, orbit, show: m => `${fmt(m)} ${UNITS[unit][1]}`, get typing() { return typing ? { op: typing.op, axis: typing.axis, num: typing.num } : null; }, get sheet() { return !!sheet; }, get last() { return last; },
    parts, get on() { return on; }, get unit() { return unit; }, setUnit(u) { if (UNITS[u]) { unit = u; keep('unit', u); const s = strip?.querySelector('[data-mo="unit"]'); if (s) s.value = u; SceneEd.refreshUI(); } },
    get snap() { return step; }, get view() { return view; }, get selected() { return sel(); }, get unitM() { return UNITS[unit][0]; }, get unitName() { return UNITS[unit][1]; },
    // a reload puts the view back as it was: its name (for the next Frame), the camera and the panels
    aim(w) { if (!on || !w) return; const a = ed(); if (w.view && ['persp', 'front', 'side', 'top'].includes(w.view)) view = w.view;
      if (a?.cam && w.cam?.length === 3 && w.at?.length === 3) { if (+w.fov) { a.cam.fov = +w.fov; a.cam.updateProjectionMatrix(); }
        a.cam.position.set(...w.cam); a.orbit.target.set(...w.at); a.orbit.update(); }
      document.body.classList.toggle('m-no-insp', !!w.noInsp); document.body.classList.toggle('m-no-outl', !!w.noOutl); SceneEd.redraw(); paint(); } };
  return api;
})();
