// ---------- the guide library: its guides ----------
// Each guide is short (one to five minutes) and does one thing, and each can be followed three ways: read it, have
// it shown step by step over the editor itself (each step lights up the control it means and moves on by itself when
// it is done), or watch its demo built in a sandbox, kept only if you want it. Paths string guides together towards
// one finished thing. Tags hold the words people bring from other tools, so a search finds a guide by those too.
// A step is [what to do, where it is (a selector or a function giving the element), when it is done, do it for me].
const GUIDEBOOK = (() => {
  const mod = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl';
  const k = (...ks) => ks.map(x => `<kbd>${x === 'mod' ? mod : x}</kbd>`).join('');
  // where a step points
  const q = s => () => document.querySelector(s);
  const tool = t => q(`.tools [data-add="${t}"]`);
  // a section of the inspector, or the inspector itself while that section is not showing (nothing of that kind selected)
  const sec = n => () => [...document.querySelectorAll('#props .sech')].find(h => h.textContent.trim().toLowerCase().startsWith(n.toLowerCase()))?.closest('.sec')
    || document.querySelector('#props');
  // a preset's chip, or the Animate tab that holds it
  const chip = n => () => [...document.querySelectorAll('#props [data-preset]')].find(b => b.dataset.preset === n)
    || document.querySelector('#props [data-tab="anim"]') || document.querySelector('#props');
  const tabBtn = n => q(`#props [data-tab="${n}"]`);
  // what a step waits for
  const has = type => () => S.layers.some(L => L.type === type);
  const picked = type => () => type ? cur()?.type === type : !!cur();
  const keyedN = (n = 1) => () => Object.values(cur()?.keys || {}).some(ks => ks.length >= n);
  const tabIs = t => () => tab === t && !!cur();
  const modal = () => !!document.querySelector('.modal-wrap');
  // doing a step for you
  const cmd = label => () => COMMANDS.find(c => c.label.startsWith(label))?.run();
  const one = (type = 'rect') => { const L = cur();
    if (!L || (type && type !== 'any' && L.type !== type && ['shape3d', 'camera', 'figure', 'text'].includes(type))) {
      if (type === 'shape3d') add3d('cube'); else if (type === 'camera') addCamera(); else newLayer(type === 'any' ? 'rect' : type); }
    return cur(); };
  // what the Do it for me buttons do when a step means a preset, two layers, or a keyframe
  const usePreset = (n, type) => () => { const L = one(type); applyPreset(L, n); tab = 'anim'; refresh(); };
  const two = () => { while (S.layers.filter(l => l.parent == null && l.type !== 'group').length < 2) newLayer(S.layers.length ? 'ellipse' : 'rect');
    setSelection(S.layers.filter(l => l.parent == null && l.type !== 'group').slice(-2).map(l => l.id)); refresh(); };
  const keyed = () => { let L = S.layers.find(l => l.id === sel && Object.keys(l.keys).length) || S.layers.find(l => Object.keys(l.keys).length);
    if (!L) { L = one('ellipse'); setKey(L, 'x', 0, L.p.x - u(200)); setKey(L, 'x', 1.5, L.p.x + u(200)); }
    const p = Object.keys(L.keys)[0]; sel = L.id; selKey = { id: L.id, t: L.keys[p][0].t, prop: p }; selKeys = []; refresh(); };
  // Model mode
  const MD = () => typeof Modeler !== 'undefined' ? Modeler : null;
  const inModel = () => document.body.classList.contains('mode-model');
  const toModel = () => { if (!inModel()) setMode('model'); };
  const mparts = (type, all = false) => (MD()?.parts() || []).filter(P => (all || !P.hidden) && (!type || P.type === type));
  const near = (a, b, tol = .004) => Math.abs(a - b) <= tol;
  const mbox = P => (P && MD()?.box(P)) || null;
  const sized = (P, w, h, d, tol) => { const b = mbox(P); return !!b && near(b.size[0], w, tol) && near(b.size[1], h, tol) && near(b.size[2], d, tol); };
  const mb = m => q(`.sced .mbar [data-m="${m}"]`);
  const make = (kind, size, at, name) => () => { toModel(); MD()?.add(kind, { size, at, name }); };
  // change a part by the numbers, as typing them would
  const doTo = (pick, fn) => () => { toModel(); const P = pick(); if (!P) return; MD().stage(); fn(P); SceneEd.select(P.id); SceneEd.record(); };
  const both = (a, b) => { const A = mbox(a), B = mbox(b); return !!A && !!B && [0, 2].every(i => Math.abs(A.mid[i] - B.mid[i]) < (A.size[i] + B.size[i]) / 2)
    && Math.abs((A.lift + A.size[1] / 2) - (B.lift + B.size[1] / 2)) < (A.size[1] + B.size[1]) / 2; };
  const sketchOne = () => { toModel(); if (mparts('sketch').length) return; const L = MD().parts(); const P = { type: 'sketch', name: 'Sketch', shape: 'rect', w: .3, d: .2, depth: 0, at: [0, 0, 0] };
    if (Sketch?.state?.tool) Sketch.setTool(Sketch.state.tool);   // drawn for you: the tool is put away
    L.push(P); World.ensureIds(L); SceneEd.select(P.id); SceneEd.record(); };
  // goals drawn in the view (see-through shapes to build to) and the live check under a step: what you made, against
  // what is wanted, in the units shown
  const um = () => MD()?.unitM || .01, un = () => MD()?.unitName || 'cm';
  const n1 = m => String(+(m / um()).toFixed(1));
  const close = (want, got) => Math.abs(want - got) <= Math.max(.012, Math.abs(want) * .08);
  const KIND = { box: 'cube', sphere: 'sphere', cylinder: 'cylinder', cone: 'cone', torus: 'ring', capsule: 'capsule' };
  // a part fills a goal when it is the same kind of shape, about as big, in about the same place
  const fills = (gh, P) => { const b = mbox(P); return !!b && gh.size.every((v, n) => close(v, b.size[n]))
    && near(b.mid[0], gh.at[0], .02) && near(b.lift, gh.at[1], .02) && near(b.mid[2], gh.at[2], .02); };
  const filled = (gh, used = new Set()) => mparts(gh.kind).find(P => !used.has(P.id) && fills(gh, P));
  // the part nearest a goal: the one to measure it against
  const nearest = (gh, skip = new Set()) => { let best = null, bd = Infinity;
    for (const P of mparts(gh.kind)) { if (skip.has(P.id)) continue; const b = mbox(P); if (!b) continue; const d = Math.hypot(b.mid[0] - gh.at[0], b.lift - gh.at[1], b.mid[2] - gh.at[2]); if (d < bd) { bd = d; best = P; } }
    return best; };
  const rowsFor = (gh, P = nearest(gh)) => { const b = mbox(P);
    if (!b) return [[`A ${KIND[gh.kind] || gh.kind}`, false, 'none yet', null]];
    const sz = gh.size.every((v, n) => close(v, b.size[n])), at = near(b.mid[0], gh.at[0], .02) && near(b.lift, gh.at[1], .02) && near(b.mid[2], gh.at[2], .02);
    return [['Size', sz, `${b.size.map(n1).join(' × ')} ${un()}`, `${gh.size.map(n1).join(' × ')}`],
      ['Place', at, `${n1(b.mid[0])}, ${n1(b.lift)}, ${n1(b.mid[2])}`, `${n1(gh.at[0])}, ${n1(gh.at[1])}, ${n1(gh.at[2])}`]]; };
  // goals in order: those built are ticked off, the first one left is the one to build now
  const goalsNow = (goals, used = new Set()) => { let now = false;
    return goals.map(gh => { const P = filled(gh, used); if (P) { used.add(P.id); return { ...gh, state: 'done', by: P.id }; }
      const st = now ? 'later' : 'now'; now = true; return { ...gh, state: st }; }); };
  // measured against the nearest part that is not already filling another goal
  const rowsAmong = (goals, n) => { const st = goalsNow(goals), mine = st[n].by;
    return rowsFor(goals[n], mine ? mparts(goals[n].kind).find(P => P.id === mine) : nearest(goals[n], new Set(st.map(x => x.by).filter(Boolean)))); };
  // Build what you see: one step for each goal, shown in place among the rest
  const challenge = goals => goals.map((gh, n) => [gh.say, q('.sced .vp'),
    () => goalsNow(goals).slice(0, n + 1).every(x => x.state === 'done'),
    () => { toModel(); MD().add(gh.kind, { size: gh.size, at: gh.at, name: gh.label }); },
    { ghost: () => goalsNow(goals).map(({ by, ...x }) => x), check: () => rowsAmong(goals, n), hint: gh.hint,
      enter: n ? null : () => { toModel(); MD().setUnit('cm'); MD().look('persp', goals); } }]);
  const TABLE = [
    { kind: 'box', size: [1.2, .04, .7], at: [0, .71, 0], label: 'Top', say: 'A table. Make the top: a <b>Cube</b> 120 × 4 × 70 cm, lifted <b>71</b> cm, in the middle.', hint: 'Turn off Keep proportions, type W 120, H 4, D 70, then Lift 71. X and Z are 0.' },
    { kind: 'cylinder', size: [.05, .71, .05], at: [.55, 0, .3], label: 'Leg', say: 'A leg under one corner: a <b>Cylinder</b> 5 × 71 × 5 cm at X <b>55</b>, Z <b>30</b>.', hint: 'Type W 5, H 71, D 5, then Place X 55 and Z 30. Lift stays 0.' },
    { kind: 'cylinder', size: [.05, .71, .05], at: [-.55, 0, .3], label: 'Leg', say: 'The next leg: pick the first one and press <kbd>M</kbd>. The mirror lands at X <b>-55</b>.', hint: 'M mirrors left to right, across the red line.' },
    { kind: 'cylinder', size: [.05, .71, .05], at: [.55, 0, -.3], label: 'Leg', say: 'Pick a leg and press <kbd>⇧</kbd><kbd>M</kbd> to mirror it front to back.', hint: '⇧M mirrors across the blue line, front to back.' },
    { kind: 'cylinder', size: [.05, .71, .05], at: [-.55, 0, -.3], label: 'Leg', say: 'The last leg: mirror one more. Then press <kbd>0</kbd> and look all round it.', hint: 'Pick the leg at the back right and press M.' }];
  const SNOWMAN = [
    { kind: 'sphere', size: [.6, .6, .6], at: [0, 0, 0], label: 'Base', say: 'A snowman. The base: a <b>Sphere</b> 60 cm across, on the floor in the middle.', hint: 'With Keep proportions on, type 60 in any size box.' },
    { kind: 'sphere', size: [.44, .44, .44], at: [0, .5, 0], label: 'Middle', say: 'The middle: a <b>Sphere</b> 44 cm across, lifted <b>50</b> cm so it sinks into the base a little.', hint: 'Size 44, then Lift 50.' },
    { kind: 'sphere', size: [.3, .3, .3], at: [0, .88, 0], label: 'Head', say: 'The head: a <b>Sphere</b> 30 cm across, lifted <b>88</b> cm.', hint: 'Size 30, then Lift 88. Or pick the middle, ⇧D, Y, 38, Return, then size it.' },
    { kind: 'cylinder', size: [.36, .02, .36], at: [0, 1.14, 0], label: 'Brim', say: 'A hat brim: a <b>Cylinder</b> 36 × 2 × 36 cm, lifted <b>114</b> cm.', hint: 'Keep proportions off, W 36, H 2, D 36, then Lift 114.' },
    { kind: 'cylinder', size: [.24, .22, .24], at: [0, 1.16, 0], label: 'Hat', say: 'The top of the hat: a <b>Cylinder</b> 24 × 22 × 24 cm, lifted <b>116</b> cm.', hint: 'W 24, H 22, D 24, then Lift 116.' }];
  const ROCKET = [
    { kind: 'cylinder', size: [.3, 1.2, .3], at: [0, .2, 0], label: 'Body', say: 'A rocket. The body: a <b>Cylinder</b> 30 × 120 × 30 cm, lifted <b>20</b> cm.', hint: 'Keep proportions off, W 30, H 120, D 30, then Lift 20.' },
    { kind: 'cone', size: [.3, .4, .3], at: [0, 1.4, 0], label: 'Nose', say: 'The nose: a <b>Cone</b> 30 × 40 × 30 cm on top, lifted <b>140</b> cm.', hint: 'W 30, H 40, D 30, then Lift 140.' },
    { kind: 'box', size: [.7, .35, .04], at: [0, 0, 0], label: 'Fins', say: 'Fins across: a <b>Cube</b> 70 × 35 × 4 cm on the floor in the middle.', hint: 'W 70, H 35, D 4. Lift 0, X 0, Z 0.' },
    { kind: 'box', size: [.04, .35, .7], at: [0, 0, 0], label: 'Fins', say: 'Fins front to back: pick the fins, press <kbd>R</kbd> <kbd>Y</kbd> <kbd>9</kbd> <kbd>0</kbd> and Return after a copy (<kbd>⇧</kbd><kbd>D</kbd>, then Return).', hint: '⇧D makes a copy right on top: press Return to leave it there, then R, Y, 90, Return turns it.' },
    { kind: 'cylinder', size: [.18, .2, .18], at: [0, 0, 0], label: 'Engine', say: 'The engine under it: a <b>Cylinder</b> 18 × 20 × 18 cm on the floor. Then join it all with <kbd>J</kbd>.', hint: 'W 18, H 20, D 18, Lift 0.' }];
  // the mug's parts, drawn where they go
  const MUG = { body: { kind: 'cylinder', size: [.08, .1, .08], at: [0, 0, 0], label: 'Body' }, handle: { kind: 'torus', size: [.05, .06, .012], at: [.04, .02, 0], label: 'Handle' },
    inside: { kind: 'cylinder', size: [.07, .1, .07], at: [0, .01, 0], label: 'Inside' } };
  const mug = (...now) => () => [MUG.body, MUG.handle, MUG.inside].map(g => ({ ...g, state: now.includes(g) ? 'now' : 'later' })).filter(g => g.state === 'now');
  const DIE = { cube: { kind: 'box', size: [.2, .2, .2], at: [0, 0, 0], label: 'Cube' }, ball: { kind: 'sphere', size: [.27, .27, .27], at: [0, -.035, 0], label: 'Ball' } };
  // the shape picked, or the last of a kind: what a step measures
  const lastOf = kind => () => (MD()?.selected?.type === kind ? MD().selected : mparts(kind).at(-1));
  const placed = (kind, size, dx = 0) => () => { const b = mbox(lastOf(kind)()); return b ? [{ kind, size: size || b.size, at: [b.mid[0] + dx, b.lift, b.mid[2]], state: 'now' }] : []; };
  // the keyboard guide: where the block started, so each step can say how far it has gone
  const kb = { n: 0, id: null, x: 0, lift: 0 };
  const kbP = () => mparts('box').find(P => P.id === kb.id) || (MD()?.selected?.type === 'box' ? MD().selected : mparts('box').at(-1));
  const kbAt = dx => { const b = mbox(kbP()); return b ? { kind: 'box', size: b.size, at: [kb.x + dx, b.lift, b.mid[2]] } : null; };
  const boxAt = x => mparts('box').some(P => { const b = mbox(P); return !!b && near(b.mid[0], x, .004); });
  const turnZ = P => { const z = ((+(P?.turn?.[2]) || 0) % 360 + 360) % 360; return z; };
  const animTab = () => { one(); tab = 'anim'; renderProps(); };
  const designTab = () => { one(); tab = 'props'; renderProps(); };

  // demos: built with the same calls an agent makes, into a sandbox the engine sets up
  const add = (type, props = {}, name) => LIVE.ops.add_layer({ type, props, name }).id;
  const write = (s, x, y, o = {}) => { const font = o.font || 'Inter', weight = o.weight || 800; Fonts.ensure(font, weight);
    const id = add('text', { text: s, x, y, size: o.size || 120, font, weight, fill: o.fill || '#141413', ...(o.p || {}) }, o.name || s.slice(0, 24));
    // left-aligned text is written from x: its box is centred on its widest line, so move it half that width right
    if (o.p?.align === 'left') { const L = lay(id), c = document.createElement('canvas').getContext('2d'); setFont(c, L.p);
      L.p.x += Math.max(...caseText(L.p).split('\n').map(t => c.measureText(t).width)) / 2; }
    return id; };
  const keys = (id, prop, ks) => LIVE.ops.set_keyframes({ id, prop, keys: ks.map(([t, v, ease]) => ({ t, v, ease })) });
  const preset = (id, p, t = 0) => LIVE.ops.apply_preset({ id, preset: p, time: t });
  const set = (id, props) => LIVE.ops.update_layer({ id, props });
  const lay = id => S.layers.find(l => l.id === id);
  const W = () => S.w, H = () => S.h, cx = () => S.w / 2, cy = () => S.h / 2, u = v => v * Math.min(S.w, S.h) / 1080;
  const shape3d = (shape, props = {}) => { add3d(shape); const L = cur(); Object.assign(L.p, props); refresh(); return L.id; };
  const world = scene => LIVE.ops.add_world({ scene }).id;
  const ink = (op, a) => LIVE.ops[op](a);
  // A photo to practise on, painted here: a hazy morning over hills with someone in it, flat the way a camera leaves
  // it. dust adds spots to heal, dark makes it a noisy night. It fills the canvas as an image layer.
  async function samplePhoto(o = {}) {
    const w = S.w, h = S.h, c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), U = Math.min(w, h) / 1080;
    const sky = g.createLinearGradient(0, 0, 0, h * .62); sky.addColorStop(0, o.dark ? '#18223a' : '#7f9fc4'); sky.addColorStop(1, o.dark ? '#3a3550' : '#e9d6bf');
    g.fillStyle = sky; g.fillRect(0, 0, w, h);
    const sun = g.createRadialGradient(w * .7, h * .42, 0, w * .7, h * .42, h * .35); sun.addColorStop(0, o.dark ? 'rgba(255,220,160,.5)' : 'rgba(255,240,210,.9)'); sun.addColorStop(1, 'rgba(255,240,210,0)');
    g.fillStyle = sun; g.fillRect(0, 0, w, h);
    const ridge = (y0, amp, f, ph, col) => { g.fillStyle = col; g.beginPath(); g.moveTo(0, h); for (let x = 0; x <= w; x += 8 * U) g.lineTo(x, y0 + amp * Math.sin(x / f + ph) + amp * .4 * Math.sin(x / (f * .37) + ph * 2)); g.lineTo(w, h); g.fill(); };
    ridge(h * .55, 40 * U, 210 * U, 1, o.dark ? '#2b2f45' : '#8b9db4');
    ridge(h * .63, 34 * U, 160 * U, 2.4, o.dark ? '#1f2b2a' : '#6f8a5a');
    ridge(h * .74, 22 * U, 260 * U, .3, o.dark ? '#18201a' : '#4f6b38');
    g.fillStyle = o.dark ? '#141410' : '#6b5a3e'; g.fillRect(0, h * .86, w, h * .14);
    // someone standing, the sun behind them
    const px = w * .38, py = h * .86;
    g.fillStyle = o.dark ? '#2a2420' : '#c79a7a'; g.beginPath(); g.ellipse(px, py - 300 * U, 34 * U, 42 * U, 0, 0, 7); g.fill();
    g.fillStyle = o.dark ? '#1c2233' : '#2f4c7a'; g.beginPath(); g.roundRect(px - 58 * U, py - 250 * U, 116 * U, 210 * U, 24 * U); g.fill();
    g.fillStyle = o.dark ? '#121212' : '#2b2b2b'; g.fillRect(px - 44 * U, py - 50 * U, 36 * U, 60 * U); g.fillRect(px + 8 * U, py - 50 * U, 36 * U, 60 * U);
    // the camera's flat haze, then grain
    g.fillStyle = o.dark ? 'rgba(40,40,60,.15)' : 'rgba(225,225,230,.28)'; g.fillRect(0, 0, w, h);
    const im0 = g.getImageData(0, 0, w, h), d = im0.data, amt = o.dark ? 34 : 7;
    for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - .5) * amt, cn = o.dark ? (Math.random() - .5) * 22 : 0; d[i] += n + cn; d[i + 1] += n; d[i + 2] += n - cn; }
    g.putImageData(im0, 0, 0);
    if (o.dust) for (const [x, y, r] of o.dust) { g.fillStyle = 'rgba(30,30,30,.75)'; g.beginPath(); g.arc(x * w, y * h, r * U, 0, 7); g.fill(); }
    const src = c.toDataURL('image/jpeg', .9), img = new Image(); img.src = src; await img.decode();
    const id = 'ph' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    (S.assets ||= {})[id] = { name: o.name || 'Morning.jpg', src, w, h }; img._src = src; IMG[id] = img;
    addImageLayer(id); const L = cur(); Object.assign(L.p, { x: w / 2, y: h / 2, w, h }); refresh(); return L.id;
  }
  const DUST = [[.16, .18, 9], [.31, .1, 6], [.55, .22, 11], [.83, .14, 7], [.9, .33, 8], [.62, .08, 5]];
  // the picture a step works on: the selected one, else the first, else a sample to practise on
  const pic = async () => { let L = cur(); if (L?.type !== 'image') L = S.layers.find(l => l.type === 'image');
    if (!L) { await samplePhoto({ dust: DUST }); L = cur(); } sel = L.id; tab = 'props'; refresh(); return L; };
  const photoOn = kind => () => PhotoTools.tool?.kind === kind;
  // a voice to clean up: the selected clip's, or a practice recording on a new track, its clip selected
  const selTrack = () => selClip ? findClip(selClip)[0] : null;
  async function voiceClip() {
    if (selTrack()) return;
    const T = tracks().find(x => x.clips.length); if (T) { selClip = T.clips[0].id; sel = null; refresh(); return; }
    if (S.dur < 6) S.dur = 6;
    await addSound('Interview, take 3.wav', await AudioFX.sampleVoice(6), 0);
  }
  // a develop value eased in over the demo, so the playback shows before turning into after
  const easeIn = (id, vals, t0 = .6, t1 = 2.8) => { for (const [prop, v] of Object.entries(vals)) keys(id, prop, [[t0, 0, 'easeInOut'], [t1, v]]); };

  // This lesson creates its own practice block rather than editing a part
  // the user already had selected. All coach actions use the real mesh tools.
  const edgeLesson = { before: new Set(), id: null, y: 0, points: 0 };
  const edgePart = () => mparts().find(P => P.id === edgeLesson.id) || null;
  const edgeButtons = action => q(`.sced .insp [data-mesh="${action}"]`);
  const edgeClick = action => () => edgeButtons(action)()?.click();
  const edgeSeed = m => [...Mesh.edges(m)].find(([, e]) => [e.a, e.b].every(i => m.v[i * 3 + 1] > 0 && m.v[i * 3 + 2] > 0))?.[0] || [...Mesh.edges(m).keys()][0];
  const pickedY = () => { const P = edgePart(), pts = P && Mesh.edgePoints(P.mesh, Mesh.state.sel); return pts?.length ? pts.reduce((sum, i) => sum + P.mesh.v[i * 3 + 1], 0) / pts.length : 0; };
  function edgeDemo() {
    S.dur = 5; const L = addWorld('studio'), base = Mesh.cube(.9, .45, .7), seed = edgeSeed(base);
    const moved = Mesh.moveEdges(base, [seed], [0, .18, 0]).mesh, result = Mesh.splitEdges(moved, Mesh.edgeRing(moved, [seed])).mesh;
    L.name = 'From block to angled housing'; Object.assign(L.p, { eye: 1.4, pitch: -7, lens: 32, dof: 0, bloom: 8, objects: [
      { type: 'mesh', name: 'Before • base cage', mesh: base, meshRev: 1, at: [-.7, .225, -2.3], color: '#a7b3c2', finish: 'plastic' },
      { type: 'mesh', name: 'After • moved and split edges', mesh: result, meshRev: 1, at: [.7, .225, -2.3], color: '#c47748', finish: 'satin' },
      { type: 'camera', name: 'Compare both meshes', at: [0, 1.45, 1.5], aim: .35, lens: 33 } ] });
    World.ensureIds(L.p.objects); L.p.shots = [{ t: 0, cam: L.p.objects.at(-1).id }];
    refresh();
  }

  // A deliberately small two-quad card makes it possible to see whether marking
  // its central edge really creates two charts, rather than only drawing a line.
  const uvCard = () => ({v:[-.18,0,0, 0,0,0, .18,0,0, -.18,.18,0, 0,.18,0, .18,.18,0],f:[[0,1,4,3],[1,2,5,4]]});
  const uvLesson = {id:null,before:new Set(),rev:null};
  const uvPart = () => mparts().find(P=>P.id===uvLesson.id) || null;
  const uvBtn = a => q(`.sced .insp [data-uv="${a}"]`);
  const uvClick = a => () => uvBtn(a)()?.click();
  function addUVPractice(){toModel();const P=MD()?.add('box',{name:'UV practice card',size:[.36,.18,.015]});if(!P)return;Mesh.makeEditable(P);P.mesh=uvCard();P.scale=1;P.at[1]=.02;P.smooth=false;uvLesson.id=P.id;Mesh.changed(P);SceneEd.select(P.id);MD().look('front');}
  async function uvDemo(){
    S.dur=5;const L=addWorld('studio'),a={type:'mesh',name:'One connected chart',mesh:UVLayout.unwrap(uvCard()),meshRev:1,at:[-.26,.5,-1.4],scale:1.4,color:'#ffffff',finish:'plastic'},
      b={type:'mesh',name:'Marked seam, two separate charts',mesh:UVLayout.unwrap(UVLayout.mark(uvCard(),['1,4'])),meshRev:1,at:[.26,.5,-1.4],scale:1.4,color:'#ffffff',finish:'plastic'};
    b.mesh=UVLayout.pack(UVLayout.transform(b.mesh,1,[0,0],1,90));
    await UVLayout.checker(a,()=>true,false);b.tex=a.tex;
    L.name='UV seam comparison';Object.assign(L.p,{eye:.63,pitch:0,lens:40,dof:0,objects:[a,b]});World.ensureIds(L.p.objects);refresh();
  }

  // Three cross-sections are enough to show a genuine two-joint bend, with a
  // new closed cage for practice rather than changing any existing character.
  function rigStrip(){const v=[],f=[];for(const y of [0,.2,.4])for(const [x,z] of [[-.065,-.035],[.065,-.035],[.065,.035],[-.065,.035]])v.push(x,y,z);f.push([0,1,2,3]);for(let k=0;k<2;k++)for(let j=0;j<4;j++){const a=k*4+j,b=k*4+(j+1)%4;f.push([a,a+4,b+4,b]);}f.push([8,11,10,9]);return {v,f};}
  const rigLesson={id:null}, rigPart=()=>mparts().find(P=>P.id===rigLesson.id)||null;
  const rigBtn=a=>q(`.sced [data-rig="${a}"]`), rigClick=a=>()=>rigBtn(a)()?.click();
  const poseBtn=a=>q(`.sced [data-pose="${a}"]`);
  function newRigStudy(){toModel();const P=MD()?.add('box',{name:'Armature practice only',size:[.13,.4,.07]});if(!P)return;Mesh.makeEditable(P);P.mesh=rigStrip();P.scale=1;P.at[1]=.02;P.smooth=true;Mesh.changed(P);rigLesson.id=P.id;SceneEd.select(P.id);MD().look('front');}
  function buildRigStudy(name,x){const mesh=rigStrip(),r=Armature.jointEdit(Armature.create(mesh),mesh,'add_joint',{parent:'j1',name:'Bend',at:[0,.2,0]});let armature=Armature.autoWeights(r,mesh);armature=Armature.setWeight(armature,mesh,'j1',[0,1,2,3],1);armature=Armature.setWeight(armature,mesh,'j2',[8,9,10,11],1);return {type:'mesh',name,mesh,meshRev:1,armature,at:[x,0,-1.7],color:'#88a9c9',finish:'satin',smooth:true};}
  function rigDemo(){S.dur=5;const L=addWorld('studio'),a=buildRigStudy('Rest cage',-.24),b=buildRigStudy('Animated custom skin',.24);b.color='#db9061';b.poseKeys=[{t:0,pose:{}},{t:1.8,pose:{Bend:[0,0,-70]}},{t:3.6,pose:{Bend:[0,0,25]}},{t:5,pose:{}}];Object.assign(L.p,{eye:.3,pitch:0,lens:45,dof:0,objects:[a,b]});L.name='Custom armature: rest and pose';World.ensureIds(L.p.objects);refresh();}

  // A safe standalone demo showing the actual solved custom rig and target.
  function reachStudy(){const P=buildRigStudy('Two-link reach',0),m=P.mesh;let r=Armature.jointEdit({...P.armature,weights:null},m,'add_joint',{parent:'j2',name:'Tip',at:[0,.2,0]});r=Armature.autoWeights(r,m);r=Armature.setWeight(r,m,'j1',[0,1,2,3],1);r=Armature.setWeight(r,m,'j2',[8,9,10,11],1);return {...P,armature:r};}
  function reachDemo(){S.dur=5;const L=addWorld('studio'),P=reachStudy(),targets=[[.25,.18,0],[-.21,.25,.07],[.12,.34,-.06],[.25,.18,0]];P.color='#c57643';P.at=[0,.03,-1.7];P.poseKeys=targets.map((target,i)=>({t:i*5/3,pose:Armature.solveReach(P.armature,P.mesh,{},'j3',target,[0,.15,.5]).pose}));Object.assign(L.p,{eye:.3,pitch:0,lens:45,dof:0,objects:[P,...studyLights()]});L.name='Inverse kinematics: two-link reach';World.ensureIds(L.p.objects);refresh();}
  // Learn 3D capstone: the lesson's identifiers always point at its fresh
  // practice world, never an existing scene or the currently picked prop.
  const learnStudy={before:new Set(),layer:null,part:null,end:0};
  const lsWorld=()=>{let L=S.layers.find(x=>x.id===learnStudy.layer&&x.type==='world');if(!L){L=S.layers.find(x=>x.type==='world'&&!learnStudy.before.has(x.id));if(L)learnStudy.layer=L.id;}return L||null;};
  const lsPart=()=>{const L=lsWorld();let P=L?.p.objects?.find(x=>x.id===learnStudy.part&&x.type==='mesh');if(!P){P=L?.p.objects?.find(x=>x.type==='mesh'&&x.mesh);if(P)learnStudy.part=P.id;}return P||null;};
  const lsCamera=()=>lsWorld()?.p.objects?.find(x=>x.type==='camera'&&lsWorld().p.shots?.some(s=>s.cam===x.id))||null;
  const lsLight=()=>lsWorld()?.p.objects?.some(x=>x.type==='softbox');
  const lsOpen=()=>{const L=lsWorld();if(!L)return null;if(S.mode)setMode('video');if(SceneEd.layer?.id!==L.id)SceneEd.open(L);return L;};
  function lsNewWorld(){if(S.mode)setMode('video');const L=addWorld('studio');L.name='Learn 3D – practice studio';Object.assign(L.p,{eye:.36,lens:42,dof:0,grain:0,fringe:0});learnStudy.layer=L.id;SceneEd.open(L);}
  function lsNewCage(){const L=lsOpen();if(!L||lsPart())return;SceneEd.select(null);SceneEd.addKind('box');const P=SceneEd.selected;if(!P||P.type!=='box'||!L.p.objects.includes(P))return;Mesh.makeEditable(P);Object.assign(P,{name:'Signal study',mesh:rigStrip(),scale:1,at:[0,.06,-1.7],smooth:true});learnStudy.part=P.id;Mesh.changed(P);SceneEd.select(P.id);}
  function lsTopology(){const P=lsPart();if(!P||!lsOpen())return;SceneEd.select(P.id);if(Mesh.state.editing!==P.id)Mesh.startEdit(P,'edge');Mesh.selectEdges(P,[Mesh.edges(P.mesh).has('4,5')?'4,5':[...Mesh.edges(P.mesh).keys()][0]]);}
  function lsUv(){const P=lsPart();if(!P||!lsOpen()||P.tex)return;if(!P.mesh.uvManual){const mark=Mesh.state.editing===P.id&&Mesh.state.mode==='edge'&&Mesh.state.sel.size?[...Mesh.state.sel]:[...Mesh.edges(P.mesh).keys()].slice(0,1);P.mesh=UVLayout.unwrap(UVLayout.mark(P.mesh,mark));Mesh.changed(P);}if(Mesh.state.editing===P.id)Mesh.stopEdit();}
  function lsSurface(){const P=lsPart();if(!P||!lsOpen())return;Object.assign(P,{finish:'satin',color:'#c57643',roughness:.3,metalness:.35,clearcoat:.25});SceneEd.select(P.id);SceneEd.record();}
  function lsRig(){const P=lsPart();if(!P||!lsOpen())return;if(Mesh.state.editing===P.id)Mesh.stopEdit();if(!P.armature)Armature.modify(P,'create');if(P.armature.joints.length===1&&!P.armature.weights)Armature.modify(P,'add_joint',{parent:P.armature.joints[0].id,name:'Bend',at:[0,.2,0]});if(!P.armature.weights)Armature.modify(P,'bind');}
  function lsKeys(){const P=lsPart();if(!P?.armature?.weights||!lsOpen()||P.poseKeys?.length>=2)return;if(Mesh.state.editing===P.id)Mesh.stopEdit();const joint=P.armature.joints[1]?.id;if(!joint)return;learnStudy.end=Math.min(2,S.dur,Math.max(.05,S.dur/2));Armature.modify(P,'pose',{joint,turn:[0,0,0],time:0});Armature.modify(P,'pose',{joint,turn:[0,0,-58],time:learnStudy.end});seek(learnStudy.end);}
  const studyLights=()=>[{type:'softbox',name:'Study key',shape:'rect',at:[-.65,.8,-.7],aim:[0,.24,-1.7],size:[.7,.8],power:110,color:'#fff0dc',body:false},{type:'softbox',name:'Study rim',shape:'strip',at:[.6,.6,-2.15],aim:[0,.24,-1.7],size:[.25,.8],power:75,color:'#bbd8ff',body:false}];
  function lsLights(){const L=lsOpen();if(!L||lsLight())return;L.p.objects.push(...studyLights());World.ensureIds(L.p.objects);SceneEd.select(L.p.objects.at(-2).id);SceneEd.record();}
  function lsCam(){const L=lsOpen(),P=lsPart();if(!L||!P||lsCamera())return;SceneEd.select(null);SceneEd.addKind('camera');const C=SceneEd.selected;if(C?.type!=='camera'||!L.p.objects.includes(C))return;Object.assign(C,{name:'Study camera',at:[.12,.36,-.75],lens:40,lookAt:P.id,aim:.2,dof:0});L.p.shots=[...(L.p.shots||[]).filter(x=>Math.abs(x.t)>.0001),{t:0,cam:C.id}].sort((a,b)=>a.t-b.t);SceneEd.record();}
  function lsReview(){const L=lsOpen(),C=lsCamera();if(!L||!C)return;SceneEd.select(C.id);seek(learnStudy.end||lsPart()?.poseKeys?.at(-1)?.t||0);SceneEd.setView('film');}
  function lsDemo(){S.dur=5;const L=addWorld('studio'),P=buildRigStudy('Signal study',0);Object.assign(P,{mesh:UVLayout.unwrap(UVLayout.mark(P.mesh,['4,5'])),at:[0,.06,-1.7],color:'#c57643',finish:'satin',roughness:.3,metalness:.35,clearcoat:.25,poseKeys:[{t:0,pose:{}},{t:1.8,pose:{Bend:[0,0,-58]}},{t:3.6,pose:{Bend:[0,0,15]}},{t:5,pose:{}}]});const base={type:'cylinder',name:'Quiet dark base',at:[0,.03,-1.7],size:[.35,.06,.35],finish:'plastic',roughness:.85,color:'#323c47'};const C={type:'camera',name:'Study camera',at:[.12,.36,-.75],lens:40,aim:.2};Object.assign(L.p,{eye:.36,lens:42,dof:0,grain:0,fringe:0,objects:[base,P,...studyLights(),C]});L.name='Learn 3D – from cage to filmed object';World.ensureIds(L.p.objects);C.lookAt=P.id;L.p.shots=[{t:0,cam:C.id}];refresh();}

  const CATS = [
    ['start', 'Getting started', '<path d="M3 8h10M9 4l4 4-4 4"/>'],
    ['animate', 'Animation', '<path d="M2.5 11.5c3-7 8-7 11 0"/><circle cx="2.5" cy="11.5" r="1.2"/><circle cx="13.5" cy="11.5" r="1.2"/>'],
    ['text', 'Text and titles', '<path d="M3 4h10M8 4v9M6 13h4"/>'],
    ['draw', 'Drawing and Inkline', '<path d="M3 13l1-3.2 7.4-7.4a1.4 1.4 0 0 1 2 2L6 11.8z"/>'],
    ['edit', 'Video editing', '<rect x="2" y="3.5" width="12" height="9" rx="1.5"/><path d="M6.5 6.2v3.6L9.6 8z"/>'],
    ['colour', 'Colour', '<circle cx="6" cy="6.5" r="3.5"/><circle cx="10" cy="6.5" r="3.5"/><circle cx="8" cy="10" r="3.5"/>'],
    ['fx', 'Effects and compositing', '<path d="M8 2l1.6 4.4L14 8l-4.4 1.6L8 14l-1.6-4.4L2 8l4.4-1.6z"/>'],
    ['audio', 'Sound and music', '<path d="M6 12.5V4l7-1.5v8.5"/><circle cx="4.5" cy="12.5" r="1.6"/><circle cx="11.5" cy="11" r="1.6"/>'],
    ['three', '3D and worlds', '<path d="M8 2l5.5 3v6L8 14l-5.5-3V5z"/><path d="M2.5 5L8 8l5.5-3M8 8v6"/>'],
    ['model', '3D modeling', '<path d="M2 12.5h12M4 12.5V7l4-3 4 3v5.5"/><path d="M6.5 12.5V9.5h3v3"/>'],
    ['people', 'Characters and people', '<circle cx="8" cy="4" r="2"/><path d="M8 6.5v4M5 8.5h6M6 14l2-3.5 2 3.5"/>'],
    ['photo', 'Photo editing', '<rect x="2" y="3" width="12" height="10" rx="1.5"/><path d="M2.5 11.5l3.5-3.5 3 3 2-2 2.5 2.5"/><circle cx="10.5" cy="6" r="1"/>'],
    ['design', 'Design and images', '<rect x="2.5" y="2.5" width="11" height="11" rx="1.5"/><path d="M2.5 6.5h11M6.5 6.5v7"/>'],
    ['export', 'Export and share', '<path d="M8 2.5v8M4.5 6L8 2.5 11.5 6M3 10.5v3h10v-3"/>'],
    ['agents', 'Agents', '<rect x="3" y="5" width="10" height="8" rx="2"/><path d="M8 5V2.5M6 9h.01M10 9h.01"/>'],
    ['speed', 'Shortcuts and speed', '<path d="M9 2L4 9h4l-1 5 5-7H8z"/>'],
  ];

  const G = (id, cat, t, d, m, lv, tags, steps, x = {}) => ({ id, cat, t, d, m, lv, tags, steps, ...x });
  const GUIDES = [
    // ----- getting started -----
    G('tour', 'start', 'The editor in one minute', 'Where everything is: layers, the viewer, the inspector and the timeline.', 1, 1, 'interface layout panels workspace overview basics beginner start',
      [['<b>Layers</b> is the stack of everything in your piece, top layer first. Click one to select it, drag to reorder.', '#layers'],
       ['The <b>viewer</b> is the canvas. Drag things on it to move them, drag a corner to resize.', '#stage'],
       ['The <b>inspector</b> holds the selected layer\'s properties (Design) and ready-made animations (Animate).', '#props'],
       ['The <b>timeline</b> is time: one row per layer, keyframes as diamonds, the red playhead is now.', '#timeline'],
       ['Press ' + k('Space') + ' to play, and ' + k('mod', 'Z') + ' undoes anything. That is all you need to begin.', '#transport']],
      { hl: true }),
    G('context-help', 'start', 'Learn about anything in the editor', 'Explain a button, setting or object without using it.', 1, 1, 'help context contextual explain button setting object shortcut learning guide documentation',
      [['Press <kbd>Shift</kbd><kbd>F1</kbd> or choose <b>Help → Explain a control</b>. A help cursor appears.'],
        ['Click the control, a layer, or an object in the scene. It opens a contextual lesson instead of performing the action.'],
        ['Read the explanation and choose a related guide for checked practice, or a demo to experiment without changing your work.'],
        ['Press <kbd>Esc</kbd> to close Help. To cancel the help cursor before clicking, press Esc again.']], { hl: true }),
    G('add-shape', 'start', 'Add a shape and style it', 'Put a rectangle on the canvas, then change its colour, corners and size.', 2, 1, 'rectangle square shape fill colour color rounded corners radius',
      [['Click the rectangle in the toolbar, or press ' + k('R') + '.', tool('rect'), has('rect'), () => newLayer('rect')],
       ['Drag it on the canvas to move it. It snaps to the middle and to edges, with red guides.', '#stage'],
       ['In <b>Style</b>, click Fill to pick a colour, and set Radius for rounded corners.', sec('Style'), null, designTab],
       ['Drag a corner handle to resize it. Hold ' + k('Shift') + ' to keep its proportions.', '#stage']],
      { demo: () => { const a = add('rect', { x: cx() - u(170), y: cy(), w: u(260), h: u(260), fill: '#d97757', radius: u(40) }, 'Clay square');
        add('rect', { x: cx() + u(170), y: cy(), w: u(260), h: u(260), fill: '#2f6bff', radius: u(130) }, 'Blue circle'); preset(a, 'Pop in', 0); } }),
    G('select-move', 'start', 'Select, move and resize', 'Pick things on the canvas, nudge them, and keep them lined up.', 2, 1, 'select move drag nudge arrow keys snap resize transform',
      [['Click a layer on the canvas or in Layers to select it. It gets a blue box with handles.', '#stage', picked(), () => one()],
       ['Drag to move. Hold ' + k('Alt') + ' to stop snapping, ' + k('Shift') + ' to keep to one direction.', '#stage'],
       ['Arrow keys nudge it 1 pixel, with ' + k('Shift') + ' 10.', '#stage'],
       ['Every number in <b>Transform</b> can be typed, or scrubbed by dragging its label left and right.', sec('Transform'), null, designTab]]),
    G('multi-select', 'start', 'Work on several layers at once', 'Select a few layers and move, align or delete them together.', 1, 1, 'multiple selection marquee box select all shift click',
      [['Shift-click or ' + mod + '-click layers to add them to the selection.', '#layers'],
       ['Or drag a box on an empty part of the canvas to catch everything inside it.', '#stage'],
       [k('mod', 'A') + ' selects every layer. Moving, nudging, duplicating and deleting then works on them all.', '#stage']]),
    G('undo', 'start', 'Undo anything', 'Every change can be taken back, and brought back again.', 1, 1, 'undo redo history mistake revert',
      [['Press ' + k('mod', 'Z') + ' to undo, ' + k('mod', 'Shift', 'Z') + ' to redo. Or use the arrows at the top.', '#undo'],
       ['Changes an agent makes go into the same history, so you can undo those too.', '#undo']]),
    G('save-open', 'start', 'Save and open projects', 'Projects are .rip files with their pictures and sound inside.', 1, 1, 'save open file project rip backup autosave',
      [['<b>Save</b> (' + k('mod', 'S') + ') writes a .rip file. Everything it uses travels inside it.', '#save'],
       ['<b>Open</b> (' + k('mod', 'O') + ') loads one, or drop a .rip file on the window.', '#open'],
       ['Each window also keeps its work by itself, so a reload brings it back as it was.', '#docname']]),
    G('import', 'start', 'Bring in pictures, video and sound', 'Drop files in, paste them, or use Import.', 1, 1, 'import media upload drop paste footage image video audio clip',
      [['Drop files anywhere on the window. Drop them on the viewer to place them where you let go.', '#stage'],
       ['Or click <b>Import</b> under Media to pick files.', '#assetUpload', null, cmd('Import media')],
       [k('mod', 'V') + ' pastes a picture you copied, and you can drag an image straight from a web page.', '#stage']]),
    G('duplicate', 'start', 'Duplicate, copy and paste', 'Make copies fast, including a copy you drag out of the original.', 1, 1, 'duplicate copy paste clone alt drag',
      [[k('mod', 'D') + ' duplicates the selected layer. ' + k('mod', 'C') + ' and ' + k('mod', 'V') + ' copy and paste.', '#stage', null, () => { one(); cmd('Duplicate layer')(); }],
       ['Drag with the <b>middle mouse button</b> to drag out a copy and leave the original where it was. It works on timeline bars and keyframes too.', '#stage']]),
    G('groups', 'start', 'Group layers', 'Move, fade or animate several layers as one.', 1, 1, 'group ungroup nest precompose container folder',
      [['Select two or more layers.', '#layers', () => selLayers().length > 1, two],
       ['Press ' + k('mod', 'G') + ' to group them. The group moves, turns, scales and fades them all.', '#layers', has('group'), () => { if (selLayers().length < 2) two(); cmd('Group selected layers')(); }],
       [k('mod', 'Shift', 'G') + ' ungroups, leaving each layer where it shows.', '#layers']]),
    G('stack', 'start', 'Stack order, hide and lock', 'Put things in front or behind, and keep things out of the way.', 1, 1, 'order arrange bring to front send to back hide lock visibility z-index',
      [['Drag a layer up or down in Layers: higher is in front.', '#layerList'],
       ['The eye hides a layer, the lock stops it being picked on the canvas.', '#layerList'],
       [k('mod', ']') + ' and ' + k('mod', '[') + ' move it forward and back; the right-click menu has Bring to front and Send to back.', '#stage']]),
    G('right-click', 'start', 'The right-click menu', 'Most things you can do to a layer are one right-click away.', 1, 1, 'context menu right click options',
      [['Right-click a layer on the canvas: arrange, align, transitions, speed, effects and more are listed for what it is.', '#stage'],
       ['Right-click empty canvas to add a layer right where you clicked.', '#stage']]),
    G('palette', 'start', 'Find any command by name', 'The command palette searches everything Riptide can do.', 1, 1, 'command palette search find quick open spotlight',
      [['Press ' + k('mod', 'P') + ' to open the command palette.', '#stage', () => !!document.querySelector('.palette'), cmd('Command palette')],
       ['Type a few letters of what you want: "fade", "export", "centre". Enter runs it.', '#stage'],
       ['Type a time like <b>2.5s</b> to jump the playhead there.', '#stage']],
      { hl: true, tip: 'You never need to remember where a command lives: ' + mod + ' P and type it.' }),
    G('sessions', 'start', 'Several projects in one window', 'Swap between everything you have been working on.', 1, 2, 'sessions projects tabs switch recent',
      [['Click the project\'s name at the top to see every session kept in this browser, newest first.', '#docname'],
       ['Pick one to swap to it. What is open now is kept first, so swapping back finds it as it was.', '#docname']]),

    // ----- animation -----
    G('keyframes', 'animate', 'Your first keyframes', 'Make something move: two keyframes, and Riptide fills in the motion between them.', 3, 1, 'keyframe keyframes animate tween motion move position basics',
      [['Add a shape to animate.', tool('ellipse'), () => S.layers.length > 0, () => newLayer('ellipse')],
       ['In <b>Transform</b>, click the diamond beside X. That is the first keyframe: where it is at the start.', sec('Transform'), keyedN(1), () => { const L = one('any'); designTab(); if (!L.keys.x) toggleKey(L, 'x'); }],
       ['Drag the playhead to 2 seconds (or click the ruler there).', '#tl', () => time >= .5, () => seek(2)],
       ['Drag the shape somewhere else. A second keyframe is added for you, because X is now animated.', '#stage', keyedN(2), () => { const L = one('any'); setProp(L, 'x', val(L, 'x', time) + u(320)); refresh(); }],
       ['Press ' + k('Space') + ' to play it.', '#play', () => playing, () => togglePlay()]],
      { hl: true, demo: () => { const b = add('ellipse', { x: u(220), y: cy(), w: u(180), h: u(180), fill: '#ff5a36' }, 'Ball');
        keys(b, 'x', [[0, u(220), 'easeInOut'], [2, W() - u(220), 'easeInOut']]); keys(b, 'rotation', [[0, 0, 'easeInOut'], [2, 360]]); },
        tip: 'Move the playhead first, then change the value. The order is the whole trick.' }),
    G('easing', 'animate', 'Easing: make motion feel natural', 'Choose how a move speeds up and slows down between keyframes.', 2, 1, 'easing ease in out curve interpolation bezier timing smooth',
      [['Click a keyframe diamond in the timeline to select it.', '#tl', () => !!selKey, keyed],
       ['The easing menu in the timeline bar sets how the move leaves this key: Cubic in-out is smooth, Back overshoots, Elastic springs.', '#ease'],
       [k('mod', 'Shift', '.') + ' and ' + k('mod', 'Shift', ',') + ' step through easings while a key is selected, so you can feel each one.', '#ease']],
      { tip: 'Things that start fast and settle (Expo out, Back out) read as confident. Linear reads as mechanical.',
        demo: () => { const names = [['linear', 'Linear'], ['easeInOut', 'Cubic in-out'], ['expoOut', 'Expo out'], ['back', 'Back out'], ['elastic', 'Elastic out']];
          names.forEach(([e, n], i) => { const y = u(200) + i * (H() - u(400)) / 4;
            write(n, u(110), y, { size: u(40), weight: 600, p: { align: 'left' } });
            const d = add('ellipse', { x: u(480), y, w: u(70), h: u(70), fill: '#2f6bff' }, n);
            keys(d, 'x', [[.3, u(480), e], [2.3, W() - u(120)]]); }); } }),
    G('presets', 'animate', 'Animation presets', 'Ready-made entrances, exits and loops, dropped on with one click.', 2, 1, 'presets animations entrance exit fade in pop bounce templates effects',
      [['Select a layer.', '#layers', picked(), () => one('text')],
       ['Open the <b>Animate</b> tab.', tabBtn('anim'), tabIs('anim'), animTab],
       ['Click <b>Pop in</b>: it is added at the playhead.', chip('Pop in'), keyedN(1), () => applyPreset(one(), 'Pop in')],
       ['Or drag a preset onto a layer on the canvas, or onto its row in the timeline to drop it at that moment.', '#props']],
      { hl: true, demo: () => { const names = ['Pop in', 'From left', 'Drop', 'Flip in', 'Spin in', 'Elastic'];
        names.forEach((n, i) => { const x = W() * (i % 3 + .5) / 3, y = H() * (Math.floor(i / 2 / 1.5) + .5) / 2;
          const r = add('rect', { x, y: i < 3 ? H() * .3 : H() * .7, w: u(200), h: u(200), radius: u(28), fill: ['#d97757', '#2f6bff', '#141413', '#c9c2f0', '#d7ff3a', '#ff5a36'][i] }, n);
          write(n, x, (i < 3 ? H() * .3 : H() * .7) + u(150), { size: u(34), weight: 600 }); preset(r, n, .2 + i * .25); }); } }),
    G('stagger', 'animate', 'Stagger: one after another', 'The same entrance on several things, a beat apart, reads as designed.', 2, 2, 'stagger offset cascade sequence delay list',
      [['Apply an entrance preset to the first layer at 0 s.', '#props'],
       ['Move the playhead on 0.1 to 0.15 s and apply it to the next layer, and so on.', '#tl'],
       ['Or select the keys of several layers and drag them in the timeline to offset them.', '#tl']],
      { tip: '80 to 150 ms between items is the range that reads as a cascade rather than a crowd.',
        demo: () => { ['Plan', 'Shoot', 'Cut', 'Grade', 'Ship'].forEach((s, i) => { const id = write(s, cx(), u(220) + i * u(160), { size: u(100), font: 'Space Grotesk', weight: 700 }); preset(id, 'Rise', .2 + i * .12); }); } }),
    G('record', 'animate', 'Record mode', 'Turn on Record and every change you make becomes a keyframe.', 1, 2, 'record auto key autokey animate',
      [['Click Record in the timeline bar (' + k('Alt', 'R') + '). It turns red.', '#rec', null, cmd('Record changes')],
       ['Move the playhead, then change anything: a keyframe is added even on properties that had none.', '#stage'],
       ['Click Record again to stop.', '#rec']]),
    G('graph', 'animate', 'The graph editor', 'Shape the motion between keys as curves, by hand.', 3, 3, 'graph editor curves value speed bezier handles f-curve',
      [['Select an animated layer and press ' + k('G') + ' (or the curve button).', '#graphBtn', null, cmd('Graph editor')],
       ['Drag a key to move it in time and value, ' + k('Shift') + ' keeps to one axis.', '#timeline'],
       ['Drag a key\'s handles to bend the curve into the next key. Double-click a curve to add a key on it.', '#timeline']]),
    G('retime', 'animate', 'Retime an animation', 'Make it faster, slower or later by moving keys.', 2, 2, 'retime timing speed up slow down move keys offset',
      [['Drag a keyframe left or right in the timeline to move it in time.', '#tl'],
       ['Twirl a layer\'s row open to see each animated property on its own row.', '#tl'],
       ['Drag a layer\'s bar to slide the whole layer, keys and all. Middle-drag a key to copy it.', '#tl']]),
    G('squash', 'animate', 'Squash and stretch', 'The oldest trick for making things feel alive.', 2, 2, 'squash stretch bounce principles cartoon elastic sx sy',
      [['Animate Stretch X and Stretch Y (in Transform) the opposite way: wide and short as it lands, tall and thin as it flies.', sec('Transform'), null, designTab],
       ['Or apply the <b>Squash</b> or <b>Jello</b> preset from Animate.', chip('Squash'), null, usePreset('Squash', 'any')]],
      { demo: () => { const b = add('ellipse', { x: cx(), y: u(250), w: u(200), h: u(200), fill: '#ff5a36' }, 'Ball');
        add('rect', { x: cx(), y: H() - u(150), w: W(), h: u(20), fill: '#141413' }, 'Floor');
        const fy = H() - u(260); keys(b, 'y', [[0, u(250), 'easeIn'], [.6, fy, 'easeOut'], [1.2, u(250), 'easeIn'], [1.8, fy, 'easeOut'], [2.4, u(250)]]);
        for (const [p, a, z] of [['sx', 1.25, .85], ['sy', .75, 1.18]]) keys(b, p, [[0, 1], [.5, z], [.6, a, 'back'], [.75, 1], [1.7, z], [1.8, a, 'back'], [1.95, 1]]); } }),
    G('loops', 'animate', 'Loops that run all clip long', 'Float, breathe, pendulum, spin: motion that never stops.', 1, 1, 'loop loops cycle repeat float breathe idle hover',
      [['Select a layer and open Animate.', tabBtn('anim'), tabIs('anim'), animTab],
       ['Pick one from <b>Loop (whole clip)</b>: it covers the whole timeline.', chip('Float'), null, usePreset('Float', 'any')]],
      { demo: () => { [['Float', '#2f6bff'], ['Breathe', '#d97757'], ['Pendulum', '#141413'], ['Spin', '#d7ff3a']].forEach(([n, c], i) => {
        const r = add('rect', { x: W() * (i + .5) / 4, y: cy(), w: u(150), h: u(150), radius: u(24), fill: c }, n); preset(r, n, 0);
        write(n, W() * (i + .5) / 4, cy() + u(160), { size: u(32), weight: 600 }); }); } }),
    G('loop-seam', 'animate', 'Check a seamless loop', 'Compare the actual exported first and last frames, at the chosen frame rate.', 2, 1, 'loop seamless repeat seam animation endpoint first last frame export',
      [['Make your own animation: set the first and final key to the same value and match their easing. Different middle keys give the loop motion.', '#tl'],
       ['Play with Loop enabled. Pause, then run <b>Check loop seam…</b> from the command palette. It compares the first frame, last exported frame and exact endpoint.', '#transport', null, cmd('Check loop seam…')],
       ['If the exact endpoint differs, inspect the keys at the start and end. Even identical endpoints can have a visible speed change: compare adjacent frame steps.', '#tl'],
       ['Export the canvas as GIF, WebM or MP4. The checker measures rendered RGB pixels for ordinary 2D graphics; it does not measure audio, video or 3D.', '#export']],
      { demo: () => {const L=add('ellipse',{x:cx()-u(100),y:cy(),w:u(100),h:u(100),fill:'#d97757'},'Loop study'); keys(L,'x',[[0,cx()-u(100)],[S.dur/2,cx()+u(100)],[S.dur,cx()-u(100)]]); } }),
    G('physics', 'animate', 'Let things fall', 'Physics: drops, bounces and tumbles worked out for you, the same every time.', 2, 2, 'physics gravity fall drop bounce collide ragdoll simulation',
      [['Select a layer and set Physics to <b>Falls</b>, or use the <b>Let it fall</b> preset.', chip('Let it fall'), null, usePreset('Let it fall', 'any')],
       ['Make another layer <b>Fixed</b> (a floor or a ramp) and the faller lands on it.', '#props'],
       ['Animate a layer, then let it fall later: it carries on at the speed it had. That is a throw.', '#tl']],
      { demo: () => { const f = add('rect', { x: cx(), y: H() - u(80), w: W() * .9, h: u(40), fill: '#141413', phys: 'fixed' }, 'Floor');
        add('rect', { x: cx() + u(120), y: H() * .62, w: u(420), h: u(30), rotation: -14, fill: '#141413', phys: 'fixed' }, 'Ramp');
        ['#ff5a36', '#2f6bff', '#d97757', '#d7ff3a'].forEach((c, i) => add('rect', { x: cx() - u(200) + i * u(150), y: u(120) + i * u(60), w: u(110), h: u(110), radius: u(18), rotation: i * 20, fill: c, phys: 'falls', bounce: 50 }, 'Box ' + (i + 1))); void f; } }),
    G('vaporize', 'animate', 'Vaporize', 'Turn anything to dust that blows away.', 1, 1, 'vaporize disintegrate dust particles exit snap',
      [['Select a layer and apply the <b>Vaporize</b> exit, or key Vaporize % under Effects.', chip('Vaporize'), null, usePreset('Vaporize', 'any')]],
      { demo: () => { const t = write('Gone in a breath', cx(), cy(), { size: u(110), font: 'Fraunces', weight: 700 }); preset(t, 'Vaporize', 1.4); } }),
    G('keyall', 'animate', 'Hold a pose', 'Key every property at once to lock a moment in place.', 1, 2, 'key all hold pose snapshot',
      [['Select a layer, move the playhead and run <b>Key every property here</b> from the palette.', '#stage', null, cmd('Key every property here')],
       ['<b>Remove keyframes here</b> clears them again at the playhead.', '#stage']]),
    G('principles', 'animate', 'Five habits of good motion', 'What makes animation look professional, in one page.', 3, 2, 'principles timing spacing anticipation overshoot follow through tips craft',
      [['<b>Ease everything.</b> Nothing real starts or stops at full speed. Cubic or Expo out on entrances.', '#ease'],
       ['<b>Overshoot a little.</b> Back out on a pop makes it land rather than stop.', '#ease'],
       ['<b>Stagger.</b> Items arriving 100 ms apart look designed.', '#tl'],
       ['<b>Hold still.</b> Give the eye a beat to read before the next move.', '#tl'],
       ['<b>One focus at a time.</b> Move one thing; let the rest wait.', '#stage']],
      { hl: true }),

    // ----- text -----
    G('title', 'text', 'A title card', 'Big, clean type that arrives well.', 2, 1, 'title text heading typography intro card',
      [['Click the text tool or press ' + k('T') + '.', tool('text'), has('text'), () => newLayer('text')],
       ['Double-click the text on the canvas to type your own words.', '#stage'],
       ['In <b>Text</b>, pick a font, a size and a weight.', sec('Text'), null, designTab],
       ['Give it an entrance from Animate: <b>Set in</b> or <b>Rise</b> suit titles.', chip('Set in'), null, usePreset('Set in', 'text')]],
      { hl: true, demo: () => { S.bg = '#121110'; const t = write('Riptide', cx(), cy() - u(30), { size: u(220), font: 'Fraunces', weight: 700, fill: '#faf9f5' });
        const s = write('a short film', cx(), cy() + u(130), { size: u(56), font: 'Inter', weight: 500, fill: '#d97757' });
        preset(t, 'Set in', .2); preset(s, 'Tracking settle', .8); } }),
    G('typography-studio', 'text', 'Typography Studio: editorial titles and kinetic films', 'Compose a typographic system, preview real motion, then edit every beat and keyframe.', 7, 2, 'typography studio font hierarchy kinetic typography motion titles advertising product poster editorial swiss timing safe area text composer',
      [['In Video or Image mode, plain <b>Text</b> adds a text layer. For title templates, choose <b>More → Title &amp; kinetic text templates…</b> (or search for Typography Studio in the command palette).', '#workspaceMore', () => !!document.querySelector('.typestudio'), () => TypeStudio.open()],
       ['Choose <b>Title card / poster</b> for a visual hierarchy: a short kicker, the main headline and a supporting detail. Use a short, confident headline rather than a paragraph. In Image mode it becomes a still.', '#workspaceMore'],
       ['Choose <b>Type and colour</b> to keep one coherent system. Product and Signal are sans-led, Editorial uses a serif headline, Poster is strong and high-contrast. Pick <b>Left aligned</b> for an editorial layout or centered for a statement. The composer fits the copy inside safe margins at your project size.', '#workspaceMore'],
       ['Switch to <b>Kinetic type sequence</b> in Video mode. Write one short phrase per line. Put a star at the start of the phrase that deserves the accent. Try three beats: <i>Look closer.</i>, <i>*Every detail matters.</i>, <i>Made to move.</i> The accent should be rare, not on every word.', '#workspaceMore'],
       ['Set <b>Seconds per beat</b>: try 1.6–2.2 seconds so it has time to land, stay legible and cut to the next phrase. Lift & settle uses a subtle vertical move with easing; Tracking settle animates letter spacing; Quick scale is punchier; Hard cut gives a clean change. The final beat holds.', '#workspaceMore'],
       ['Click <b>Play preview</b>, scrub its time slider or click a beat chip. The preview uses Riptide’s own text engine and keyframe easing, and does not change your composition. Shorten copy if it gets too small. Uncheck the background when layering over existing footage.', '#workspaceMore'],
       ['Choose <b>Start</b> in seconds (normally the playhead), and Add to project. The title roles or beats are regular text layers with ordinary keyframes. Nothing else is replaced; Undo removes the whole addition.', '#layerList'],
       ['Pick a beat, double-click its words to edit and use the Text inspector for font, size, spacing or the named text styles. In the timeline drag its ends, open the keyframes, and ease the entrance with a cubic or quartic out. Play the actual composition, checking for a readable hold before the next cut.', '#tl'],
       ['Keep the same two or three text roles throughout a film. Save reusable text styles, align repeated captions with safe guides, and check contrast against moving backgrounds. In the final shot, use less motion and a longer hold.', '#stage']],
      { hl: true, demo: () => { TypeStudio.insert({ kind: 'sequence', theme: 'product', motion: 'tracking', align: 'center', start: 0, background: true,
        beats: [{ text: 'Look closer.', duration: 1.7 }, { text: 'Every detail matters.', duration: 1.9, accent: true }, { text: 'Made to move.', duration: 2.4 }] }); } }),
    G('fonts', 'text', 'Fonts', 'The system\'s own, 55 web fonts, or your own file.', 1, 1, 'font fonts typeface google web font typography family weight',
      [['Select a text layer and open the Font menu in <b>Text</b>: each font is shown in itself.', sec('Text'), null, () => { one('text'); designTab(); }],
       ['Web fonts load only when used, and exports wait for them.', sec('Text')],
       ['Pick <b>Your own font</b> to load a .ttf, .otf or .woff file; it is saved inside the project.', sec('Text')]]),
    G('kinetic', 'text', 'Kinetic type', 'Words that type, retype and land in rhythm.', 2, 2, 'kinetic typography typewriter retype animated text words motion type',
      [['Select a text layer, open Animate.', tabBtn('anim'), tabIs('anim'), () => { one('text'); animTab(); }],
       ['<b>Typewriter</b> types it letter by letter; <b>Retype</b> changes it into new words.', chip('Typewriter'), null, usePreset('Typewriter', 'text')],
       ['Stack short lines with staggered <b>Rise</b> or <b>Drop</b> for a beat-driven feel.', chip('Rise'), null, usePreset('Rise', 'text')]],
      { demo: () => { S.bg = '#f3eee4'; const a = write('make', cx(), cy() - u(150), { size: u(150), font: 'Archivo Black', weight: 400 });
        const b = write('it', cx(), cy(), { size: u(150), font: 'Archivo Black', weight: 400, fill: '#ff5a36' });
        const c = write('move.', cx(), cy() + u(150), { size: u(150), font: 'Archivo Black', weight: 400 });
        preset(a, 'Drop', .2); preset(b, 'Pop in', .55); preset(c, 'Typewriter', .9); } }),
    G('words', 'text', 'Changing words and captions', 'One text layer that shows a word or line at a time, on cue.', 3, 2, 'captions subtitles words timing karaoke lyrics changing text',
      [['Select a text layer and open <b>Changing words</b> in Design.', sec('Changing words'), null, () => { one('text'); designTab(); }],
       ['Type the words or lines, one per line, and set when each starts and how long it stays.', sec('Changing words')],
       ['Give the changes a move and a fill colour for the word that is on.', sec('Changing words')]]),
    G('captions-pop', 'text', 'Pop captions', 'Bold words that pop up in time with what is said, a word or a few at a time.', 2, 1, 'captions subtitles auto captions word by word pop up text vertical video dialogue karaoke burned in',
      [['Run <b>Captions from text…</b> from the palette and type what is said: the words start at the playhead, about three a second.', '#stage', () => S.layers.some(L => L.captions), () => { cmd('Captions from text')(); }],
       ['With characters in a 3D world, run <b>Captions from what the characters say</b> instead: each word lands as their mouth says it.', '#stage', null, cmd('Captions from what the characters say')],
       ['Pick a look with <b>Captions style</b>: Pop (a word at a time, outlined), Punch (a few words) or Clean. Put *stars* round a word to colour it.', '#stage', null, cmd('Captions style: Punch')],
       ['Each caption is a text layer in the <b>Captions</b> group: change its words, drag its ends on the timeline, or move the group to place them all.', '#layers']],
      { hl: true, demo: () => { S.bg = '#1d1f24'; add('rect', { x: cx(), y: cy(), w: W(), h: H(), fill: '#2b2e35' }, 'Backdrop');
        LIVE.ops.make_captions({ text: 'You said you *fixed* the fan. Why is it so hot in here?', start: .3, style: 'pop', place: 'middle' }); } }),
    G('editorial', 'text', 'Editorial titles', 'Quiet, magazine-like type motion: set in, settle, a hairline.', 2, 2, 'editorial elegant minimal magazine luxury titles',
      [['Select a text layer and open Animate.', tabBtn('anim'), tabIs('anim'), () => { one('text'); animTab(); }],
       ['Use the <b>Editorial</b> group: Set in, Tracking settle, Hairline, Slow push, Quiet out.', chip('Set in'), null, usePreset('Set in', 'text')]],
      { demo: () => { S.bg = '#faf9f5'; const t = write('The quiet hour', cx(), cy() - u(20), { size: u(130), font: 'Instrument Serif', weight: 400 });
        const r = add('rect', { x: cx(), y: cy() + u(80), w: u(520), h: u(3), fill: '#141413' }, 'Rule');
        const s = write('ISSUE 04 · WINTER', cx(), cy() + u(140), { size: u(30), font: 'Inter', weight: 500, p: { spacing: 6 } });
        preset(t, 'Set in', .2); preset(r, 'Hairline', .9); preset(s, 'Tracking settle', 1.2); preset(t, 'Slow push', 0); } }),
    G('lower-third', 'text', 'A lower third', 'A name and role strap for interviews and talks.', 2, 1, 'lower third name strap caption title chyron interview',
      [['Add a rectangle for the bar and two text layers: name and role.', tool('rect')],
       ['Left-align the text, put it on the bar, and group the three with ' + k('mod', 'G') + '.', '#layers'],
       ['Give the group <b>From left</b> in and <b>Fade out</b> later.', chip('From left'), null, usePreset('From left', 'any')]],
      { demo: () => { S.bg = '#2b2b2b'; const y = H() * .78, x0 = u(120);
        const bar = add('rect', { x: x0 + u(260), y, w: u(520), h: u(130), fill: '#faf9f5', radius: u(6) }, 'Bar');
        const acc = add('rect', { x: x0 + u(6), y, w: u(12), h: u(130), fill: '#ff5a36' }, 'Accent');
        const n = write('Mara Ellis', x0 + u(40), y - u(22), { size: u(48), weight: 700, p: { align: 'left' } });
        const r = write('Director of Photography', x0 + u(40), y + u(30), { size: u(30), weight: 500, fill: '#5e5d59', p: { align: 'left' } });
        [bar, acc, n, r].forEach((id, i) => preset(id, 'From left', .3 + i * .08)); [bar, acc, n, r].forEach(id => preset(id, 'Fade out', 4)); } }),
    G('text-video', 'text', 'Video inside text', 'Show a clip or a picture only through the letters.', 2, 2, 'text mask matte knockout video inside letters clipping mask',
      [['Put the text above the picture or clip.', '#layerList'],
       ['Select the picture, open <b>Mask</b> and set Track matte to <b>Alpha</b>: it shows only through the layer above it.', sec('Mask')]]),
    G('text-style', 'text', 'Case, spacing and leading', 'Fine typography controls, all keyframeable.', 1, 2, 'letter spacing tracking leading line height uppercase case alignment',
      [['In <b>Text</b>: alignment, case (UPPERCASE, Title Case), Spacing (tracking) and Leading (line height).', sec('Text'), null, () => { one('text'); designTab(); }],
       ['Key Spacing from wide to normal for a title that settles in.', sec('Text')]]),

    // ----- drawing and Inkline -----
    G('ink-tour', 'draw', 'The ink pad', 'Turn the canvas into paper: lines, marks, blobs, networks, handwriting and doodles.', 2, 1, 'draw drawing pen pencil brush sketch hand drawn whiteboard doodle ink pad illustrate',
      [['Click the pen in the toolbar, or press ' + k('D') + '. The canvas steps aside for the pad.', '#drawTool', () => Draw.on, () => Draw.toggle(true)],
       ['The rail on the left holds the tools; ' + k('1') + ' to ' + k('8') + ' pick them.', '#padrail'],
       ['The bar under the canvas holds the style (Inkline or Free), the colours and the chosen tool\'s settings.', '#drawbar'],
       ['Drag on the canvas with the Pen. Your line is smoothed and draws itself on from the playhead.', '#stage'],
       [k('D') + ', ' + k('Esc') + ' or Done puts the pen down.', '#padrail']],
      { hl: true, demo: () => { ink('inkline_setting', { kind: 'clay' }); const b = ink('draw', { doodle: 'bulb', box: [cx(), cy() - u(40), u(380), u(380)], at_time: .3 }).layer.id;
        ink('draw_mark', { kind: 'loop', around: b, at_time: 1.8 }); ink('write_by_hand', { text: 'one good idea', x: cx(), y: cy() + u(260), at_time: 2.3 }); } }),
    G('ink-style', 'draw', 'Inkline or Free', 'Two ways to draw: the hand-drawn house style, or anything goes.', 1, 1, 'style palette colour hand drawn look brand',
      [['Open the pad (' + k('D') + ').', '#drawTool', () => Draw.on, () => Draw.toggle(true)],
       ['<b>Inkline</b>: its named palette, line widths given at 1080 and scaled, every drawing drawn on calmly, lines that stay still.', '#drawbar'],
       ['<b>Free</b>: any colour, the pen\'s own pace, and Boil for a trembling, hand-made line.', '#drawbar']]),
    G('ink-pen', 'draw', 'Draw a line that draws itself on', 'One stroke or many, played back the way you drew them.', 2, 1, 'pen line stroke draw on reveal write on handwriting animation',
      [['Open the pad and pick <b>Pen</b> (' + k('1') + ').', '#padrail', () => Draw.on && Draw.opt.tool === 'pen', () => { Draw.toggle(true); Draw.setTool('pen'); }],
       ['Drag on the canvas. <b>Smooth</b> sets how much a shaky stroke is steadied.', '#stage', () => S.layers.some(L => L.drawn),
        () => { Draw.makeDrawing([{ pts: Array.from({ length: 28 }, (_, i) => [W() * .22 + i * W() * .56 / 27, cy() + Math.sin(i / 3.2) * u(90)]) }]); refresh(); }],
       ['Turn on <b>Join</b> to add each stroke to the last drawing, so several strokes are one layer drawn stroke by stroke.', '#drawbar'],
       ['<b>Pace</b>: Calm draws it in 1.4 s; My hand plays it at the speed you drew.', '#drawbar']]),
    G('ink-setting', 'draw', 'A hand-drawn setting', 'A field and a breathing blob for everything to sit on.', 1, 1, 'background setting backdrop scene clay paper',
      [['In the pad, click <b>Setting…</b> and pick one: Clay on Oat, Clay on Paper, Chalk on Tide, Chalk on Lilac, or the lens.', '#drawbar', null, () => Draw.toggle(true)],
       ['It replaces any earlier setting and goes to the back.', '#layerList']],
      { demo: () => { ink('inkline_setting', { kind: 'lens' }); ink('write_by_hand', { text: 'look closer', x: cx(), y: cy(), at_time: 1.4, color: 'Ink' }); } }),
    G('ink-doodle', 'draw', 'Doodles', '25 ready one-line drawings, drawn on like your own.', 1, 1, 'icons illustration clipart doodle lightbulb heart star sketch',
      [['Pick <b>Doodle</b> (' + k('7') + ') and choose one from the grid.', '#drawbar', () => Draw.on && Draw.opt.tool === 'doodle', () => { Draw.toggle(true); Draw.setTool('doodle'); }],
       ['Drag a box on the canvas for its size, or just click for the usual size.', '#stage']],
      { demo: () => { S.bg = '#f3eee4'; ['heart', 'cloud', 'house', 'envelope', 'clock', 'sprout'].forEach((d, i) => {
        ink('draw', { doodle: d, box: [W() * ((i % 3) + .5) / 3, H() * (i < 3 ? .3 : .7), u(240), u(240)], at_time: .2 + i * .35 }); }); } }),
    G('ink-mark', 'draw', 'Marks: loop, underline, arrow, tick', 'Point at what matters, the way a pen would.', 1, 1, 'annotate annotation circle highlight underline arrow callout tick check',
      [['Pick <b>Mark</b> (' + k('4') + ') and the kind: Loop, Underline, Arrow, Tick or Cross.', '#drawbar', () => Draw.on && Draw.opt.tool === 'mark', () => { Draw.toggle(true); Draw.setTool('mark'); }],
       ['Click a layer to mark it, or drag round the place you mean. An arrow or underline runs from where you start to where you let go.', '#stage']],
      { demo: () => { S.bg = '#faf9f5'; const t = write('Ship on Friday', cx(), cy(), { size: u(120), font: 'Fraunces', weight: 700 });
        ink('draw_mark', { kind: 'underline', around: t, at_time: .6 }); ink('draw_mark', { kind: 'loop', around: t, at_time: 1.3, erase_at: 3.4 });
        ink('draw_mark', { kind: 'check', box: [cx() + u(420), cy() - u(160), u(140), u(140)], at_time: 2.2 }); } }),
    G('ink-network', 'draw', 'A network', 'Lines that draw on, then nodes that pop in one after another.', 2, 2, 'network nodes graph diagram connections links flow chart',
      [['Pick <b>Network</b> (' + k('5') + '). Click to place nodes; each joins the last.', '#drawbar', () => Draw.on && Draw.opt.tool === 'net', () => { Draw.toggle(true); Draw.setTool('net'); }],
       ['Click an existing node to branch from it. ' + k('Shift') + '-click joins the nearest node.', '#stage'],
       ['Press ' + k('Enter') + ' (or Finish network) to make it.', '#drawbar']],
      { demo: () => { S.bg = '#f3eee4'; const n = [[.2, .5], [.42, .28], [.42, .72], [.65, .5], [.84, .3], [.84, .7]].map(([a, b]) => [W() * a, H() * b]);
        ink('draw_network', { nodes: n, links: [[0, 1], [0, 2], [1, 3], [2, 3], [3, 4], [3, 5]], at_time: .3, node_size: 26, node_color: 'Clay' }); } }),
    G('ink-write', 'draw', 'Handwriting', 'Words written on by hand, a little off level.', 1, 1, 'handwriting script write on hand lettering signature',
      [['Pick <b>Write</b> (' + k('6') + '), click where it goes and type.', '#drawbar', () => Draw.on && Draw.opt.tool === 'write', () => { Draw.toggle(true); Draw.setTool('write'); }],
       ['<b>Size</b> sets the letters; Inkline keeps them 70 px or more at 1080.', '#drawbar']],
      { demo: () => { S.bg = '#c9c2f0'; ink('write_by_hand', { text: 'dear future me,', x: cx(), y: cy() - u(80), at_time: .2, size: 110 });
        ink('write_by_hand', { text: 'keep going', x: cx(), y: cy() + u(80), at_time: 1.4, size: 110, color: 'Tide' }); } }),
    G('ink-blob', 'draw', 'Blobs that breathe', 'Soft, hand-cut shapes whose outline slowly moves.', 1, 1, 'blob organic shape liquid amoeba morph',
      [['Pick <b>Blob</b> (' + k('3') + ') and drag a box.', '#drawbar', () => Draw.on && Draw.opt.tool === 'blob', () => { Draw.toggle(true); Draw.setTool('blob'); }],
       ['<b>Wobble</b> pushes it out of round; <b>Breathe</b> morphs its outline across the scene.', '#drawbar']]),
    G('ink-grow', 'draw', 'Grow to fill: a hand-drawn transition', 'A blob swells to fill the frame and carries you to the next scene.', 1, 2, 'transition wipe reveal blob fill scene change',
      [['Select a blob and move the playhead to where the change should be.', '#tl'],
       ['In the pad\'s Blob tool, click <b>Grow to fill</b>: it scales up over 0.8 s.', '#drawbar']],
      { demo: () => { ink('inkline_setting', { kind: 'paper' }); ink('write_by_hand', { text: 'scene one', x: cx(), y: cy(), at_time: .2 });
        ink('draw_blob', { box: [cx(), cy(), u(200), u(200)], color: 'Tide', at_time: 0, grow_at: 1.8, breathe: true, boil: 0 });
        ink('write_by_hand', { text: 'scene two', x: cx(), y: cy(), at_time: 2.8, color: 'Chalk' }); } }),
    G('ink-erase', 'draw', 'Erase along the path', 'Lines leave the way a pen would take them back, not by fading.', 1, 2, 'erase remove out exit undraw write off',
      [['Select a drawn line, move the playhead to when it should go.', '#tl'],
       ['Click <b>Erase out</b> in the pad: it is erased along its own path in 0.6 s.', '#drawbar'],
       ['The <b>Eraser</b> tool (' + k('8') + ') is different: it takes a stroke out of a drawing for good.', '#padrail']]),
    G('ink-agent', 'draw', 'Let an agent draw', 'Agents use the same pen through the live link.', 1, 3, 'agent mcp automation draw api ai',
      [['Connect an agent (see Agents). It gets draw, draw_mark, draw_blob, draw_network, write_by_hand, inkline_setting, erase_drawing and drawing_pad.', '#live'],
       ['Ask it for a scene in words; it can also open the pad and set the pen for you to carry on.', '#live']]),
    G('svg-line', 'draw', 'Draw any SVG path', 'Paste a path and it becomes a line that draws on.', 1, 3, 'svg path vector import line icon',
      [['Add a <b>Hand-drawn line</b> from the palette.', '#stage', has('path'), cmd('Hand-drawn line')],
       ['Paste an SVG path into <b>Path</b> under Drawing, and key <b>Reveal</b> from 0 to 1.', sec('Drawing')]]),
    G('boil', 'draw', 'Boil', 'Make any layer\'s edges tremble like hand-redrawn frames.', 1, 2, 'boil wiggle jitter hand drawn frames stop motion',
      [['Select a layer, open <b>Effects</b> and raise Boil.', sec('Effects'), null, designTab]]),

    // ----- video editing -----
    G('video-in', 'edit', 'Put a clip on the timeline', 'Video clips are layers: trim, move and animate them like anything else.', 1, 1, 'video clip footage import timeline mp4 mov',
      [['Drop a video file on the viewer, or Import it.', '#assetUpload', has('video'), cmd('Import media')],
       ['Its bar in the timeline is the clip: drag its ends to trim, its middle to slide it.', '#tl']]),
    G('trim', 'edit', 'Trim and split', 'The two moves every edit is made of.', 2, 1, 'trim cut split razor blade edit in out',
      [['Drag either end of a layer\'s bar to trim it.', '#tl'],
       ['Move the playhead and press ' + k('mod', 'K') + ' to split the clip there.', '#split', null, cmd('Split layer or audio')],
       ['A split clip carries on from the frame it was split at.', '#tl']],
      { hl: true }),
    G('ripple', 'edit', 'Ripple delete', 'Take a clip out and close the gap behind it.', 1, 2, 'ripple delete gap close remove',
      [['Select a clip and press ' + k('Shift', '⌫') + ': it goes and everything after slides back.', '#tl', null, cmd('Ripple delete')]]),
    G('pauses', 'edit', 'Remove the pauses', 'Take every silence out of someone talking, in one go.', 1, 1, 'remove pauses silence jump cut talking head podcast dead air auto',
      [['Right-click a talking clip and choose <b>Remove pauses</b>.', '#stage', null, cmd('Remove pauses')],
       ['It listens to the clip\'s own sound, cuts the quiet stretches and closes the gaps.', '#tl']],
      { hl: true, tip: 'Do this first on a talking-head video: it often takes a third off the length before you touch anything.' }),
    G('scene-cuts', 'edit', 'Split at scene cuts', 'Turn an already-edited video back into its shots.', 1, 2, 'scene detection cuts shots split auto',
      [['Right-click the clip and choose <b>Split at scene cuts</b>: each shot becomes its own layer.', '#stage', null, cmd('Split the clip at its scene cuts')]]),
    G('transitions', 'edit', 'Transitions', 'Crossfade, dip, wipe, slide, push, zoom, blur, glitch and spin.', 2, 1, 'transition crossfade dissolve wipe slide fade dip to black cut',
      [['Right-click a layer and pick a transition for its way in or out.', '#stage'],
       ['Drag the shaded end of its bar to change how long it takes; double-click it to remove it.', '#tl'],
       ['<b>Transition to next clip</b> overlaps a clip with the one after it and blends them.', '#tl']],
      { hl: true, demo: () => { const cols = ['#d97757', '#2f6bff', '#141413', '#c9c2f0'], kinds = [['wipe', 'left'], ['push', 'up'], ['zoom'], ['glitch']];
        cols.forEach((c, i) => { const r = add('rect', { x: cx(), y: cy(), w: W(), h: H(), fill: c }, 'Shot ' + (i + 1)); const L = lay(r); L.in = i * 1.4; L.out = Math.min(S.dur, i * 1.4 + 1.6);
          const t = write(['Wipe', 'Push', 'Zoom', 'Glitch'][i], cx(), cy(), { size: u(140), fill: i === 2 ? '#faf9f5' : '#faf9f5' }); const T = lay(t); T.in = L.in; T.out = L.out;
          if (i) setTransition(L, 'in', ...kinds[i - 1]); }); refresh(); } }),
    G('speed', 'edit', 'Speed ramps and slow motion', 'Speed up, slow down, or ramp smoothly between.', 2, 2, 'speed ramp slow motion fast forward time remap retime',
      [['Select a clip and set <b>Speed %</b> under Clip.', sec('Clip')],
       ['Key Speed for a smooth ramp, or right-click, Speed, Ramp up or Ramp down.', '#stage'],
       ['Sound follows the speed.', '#tl']]),
    G('reverse', 'edit', 'Reverse and freeze', 'Play a clip backwards, or hold a frame.', 1, 2, 'reverse backwards freeze frame hold still',
      [['Turn on <b>Reverse</b> under Clip to play it backwards.', sec('Clip')],
       ['Right-click, Speed, <b>Hold this frame</b> freezes the playhead\'s frame for two seconds and pushes the rest later.', '#stage']]),
    G('jkl', 'edit', 'J, K and L', 'Shuttle through footage the way editors do.', 1, 2, 'shuttle jkl scrub playback speed keyboard editing',
      [[k('L') + ' plays, faster each press. ' + k('J') + ' plays backwards. ' + k('K') + ' stops.', '#transport'],
       [k(',') + ' and ' + k('.') + ' step a frame.', '#transport']]),
    G('markers', 'edit', 'Markers', 'Mark moments to cut on, snap to and export between.', 1, 1, 'marker markers cue point bookmark beat',
      [['Press ' + k('M') + ' to add a marker at the playhead.', '#addMarker', () => S.markers?.length > 0, cmd('Add marker')],
       ['Things snap to markers when you drag them; Export can render between two.', '#tl']]),
    G('clip-sound', 'edit', 'A clip\'s own sound', 'Volume, mute and fades on the clip itself.', 1, 1, 'audio volume mute fade clip sound level',
      [['Select a clip: <b>Volume %</b>, Mute and fades are under Clip. Key Volume to ride the level.', sec('Clip')],
       ['Its waveform is drawn along its bar, so you can cut on the words.', '#tl']]),
    G('snapping', 'edit', 'Snapping in the timeline', 'Edits that land exactly on the playhead, markers and keys.', 1, 1, 'snap magnet align timeline',
      [['The magnet turns snapping on and off. Hold ' + k('Shift') + ' while dragging to bypass it.', '#snap']]),
    G('zoom-tl', 'edit', 'Zoom the timeline', 'See the whole piece, or one frame at a time.', 1, 1, 'zoom timeline fit scale',
      [[k('mod') + ' and the wheel zooms, or use the slider; <b>Fit</b> shows it all.', '#zoomFit', null, cmd('Zoom to fit')]]),

    // ----- colour -----
    G('scopes', 'colour', 'Scopes', 'See the picture as numbers: waveform, parade, vectorscope and histogram.', 2, 2, 'scopes waveform parade vectorscope histogram exposure grading',
      [['Press ' + k('Shift', 'S') + ' to open the scopes.', '#stage', () => !!document.querySelector('#scopes:not([hidden])'), cmd('Scopes')],
       ['<b>Waveform</b>: brightness across the picture. Nothing should pile up flat at the top (clipped) or bottom (crushed).', '#stage'],
       ['<b>Vectorscope</b>: colour. Skin should sit near the skin-tone line.', '#stage']],
      { hl: true }),
    G('exposure', 'colour', 'Exposure and levels', 'Set where black and white sit before anything else.', 2, 2, 'exposure brightness levels black point white point gamma contrast',
      [['Select the clip or picture and open <b>Grade</b>.', sec('Grade'), null, designTab],
       ['Raise <b>Exposure</b> until the brightest part nearly touches the top of the waveform.', sec('Grade')],
       ['Use Levels\' black and white to set the ends; Gamma moves the middle.', sec('Grade')]]),
    G('balance', 'colour', 'White balance', 'Take out a colour cast so whites look white.', 1, 2, 'white balance temperature tint warm cool cast correction',
      [['In <b>Grade</b>, move <b>Warmth</b> against the cast (cooler if too orange) and <b>Tint</b> against green or magenta.', sec('Grade'), null, designTab],
       ['Check the RGB parade: a neutral grey has its three channels level.', '#stage']]),
    G('curves', 'colour', 'Curves', 'The most precise colour tool there is.', 3, 3, 'curves rgb channels contrast s curve tone',
      [['Open <b>Curves</b> and drag points on the line. A gentle S adds contrast.', sec('Curves'), null, designTab],
       ['Pick a single channel to push colour into the shadows or highlights only.', sec('Curves')]]),
    G('wheels', 'colour', 'Colour wheels', 'Balance shadows, mids and highlights on their own, as colourists do.', 2, 2, 'colour wheels color wheels lift gamma gain offset balance shadows midtones highlights teal orange primaries',
      [['Open <b>Colour wheels</b>. Drag the dot in <b>Lift</b> towards blue for cool shadows; hold Shift to move it finely.', sec('Colour wheels'), null, designTab],
       ['Drag <b>Gain</b> towards orange for warm highlights. The field under each wheel is its brightness.', sec('Colour wheels')],
       ['Double-click a wheel to put it back in the middle. Each value keys, so the grade can change over a shot.', sec('Colour wheels')]]),
    G('slip-roll', 'edit', 'Slip and roll', 'Change which part of a clip plays, or move a cut, without moving anything else.', 2, 2, 'slip roll trim edit point cut rolling edit slip edit source in footage',
      [['Alt-drag a clip on the timeline to slip it: it stays put and shows another part of its footage.', '#tlc'],
       ['Select a clip next to a cut and press <b>⌘⌥[</b> or <b>⌘⌥]</b> to roll the cut a frame; both clips keep their footage in place.', '#tlc', null, cmd('Roll the cut a frame later')],
       ['Or put the playhead where the cut should be and run <b>Roll the cut to the playhead</b>.', '#tlc', null, cmd('Roll the cut to the playhead')]]),
    G('luts', 'colour', 'LUTs', 'Load a .cube look and mix it in.', 1, 2, 'lut luts cube look film emulation colour grade preset',
      [['In <b>Vignette and LUT</b>, load a .cube file; it is kept in the project.', sec('Vignette and LUT'), null, designTab],
       ['<b>LUT mix</b> blends it with the original: 60 to 80% often looks best.', sec('Vignette and LUT')]]),
    G('looks', 'colour', 'One-click looks', 'Vivid, Warm, Cool, Faded, Vintage, Noir and more.', 1, 1, 'looks filters presets instagram film vintage black and white',
      [['Select a layer (or an adjustment layer) and open <b>Adjust</b>.', sec('Adjust'), null, designTab],
       ['Pick from <b>Look</b>. It just sets the sliders, so tweak from there.', sec('Adjust')]],
      { hl: true, demo: () => { S.bg = '#87b9d8'; add('ellipse', { x: W() * .7, y: H() * .28, w: u(200), h: u(200), fill: '#ffd166' }, 'Sun');
        add('rect', { x: cx(), y: H() * .82, w: W(), h: H() * .4, fill: '#3f8f4a' }, 'Field'); add('rect', { x: W() * .3, y: H() * .55, w: u(220), h: u(260), fill: '#d97757' }, 'House');
        const a = add('adjust', { w: W(), h: H(), x: cx(), y: cy() }, 'Look'); const L = lay(a);
        const looks = ['Vivid', 'Warm', 'Noir', 'Vintage'], fields = new Set(looks.flatMap(n => Object.keys(LOOKS[n])));
        looks.forEach((n, i) => { for (const f of fields) { const v = LOOKS[n][f] ?? LOOK0[f]; if (typeof v === 'number') setKey(L, f, i * 1.3 + .4, v, 'step'); } });
        write('Vivid · Warm · Noir · Vintage', cx(), u(90), { size: u(40), weight: 600, fill: '#faf9f5' }); refresh(); } }),
    G('adjust-layer', 'colour', 'Adjustment layers', 'Grade, blur or mask everything under it at once.', 1, 2, 'adjustment layer grade everything global overlay',
      [['Click the adjustment layer button in the toolbar.', tool('adjust'), has('adjust'), () => newLayer('adjust')],
       ['Everything under it takes its grade. Move it in the stack to choose what it covers.', '#layerList']],
      { hl: true }),
    G('vignette', 'colour', 'Vignette', 'Darken the edges to hold the eye in the middle.', 1, 1, 'vignette edges darken focus',
      [['In <b>Vignette and LUT</b>, raise Vignette and set its size.', sec('Vignette and LUT'), null, designTab]]),
    G('adjust-basic', 'colour', 'Brightness, contrast, saturation', 'The everyday sliders, on any layer, all keyframeable.', 1, 1, 'brightness contrast saturation hue grayscale sepia invert adjust',
      [['Open <b>Adjust</b>: brightness, contrast, saturation, hue, grayscale, sepia and invert.', sec('Adjust'), null, designTab],
       ['Key Saturation from 0 to 100 for colour that blooms in.', sec('Adjust')]]),
    G('keep-colour', 'colour', 'Keep one colour', 'Everything grey but one colour: a red tie in a grey world.', 1, 1, 'color splash colour pop selective colour keep one colour isolate hue desaturate the rest red accent',
      [['Select the layer (or an adjustment layer, for everything under it) and open <b>Keep one colour</b> in Design.', sec('Keep one colour'), () => (cur()?.p.keep || 0) > 0,
        () => { const L = one('any'); setProp(L, 'keep', 90); designTab(); }],
       ['Press <b>Pick the colour to keep</b> and click that colour in the frame, or type its hue in <b>Keep hue</b> (0 is red, 120 green, 240 blue).', sec('Keep one colour')],
       ['<b>Hue range</b> widens what counts as that colour, <b>Edge soft</b> fades it out gently, and <b>Grey the rest</b> keys, so the colour can drain from a shot.', sec('Keep one colour')]],
      { hl: true, demo: () => { S.bg = '#e8e4dc';
        const cols = ['#d43a2f', '#e8913a', '#e8cf3a', '#4caf5a', '#3a7fd4', '#8a4ad4'];
        cols.forEach((c, i) => add('ellipse', { x: W() * (i + 1) / 7, y: cy(), w: u(130), h: u(130), fill: c }, 'Dot ' + (i + 1)));
        const a = add('adjust', { x: cx(), y: cy(), w: W(), h: H(), keepHue: 2, keepRange: 12, keepSoft: 10 }, 'Keep the red');
        keys(a, 'keep', [[.3, 0, 'easeInOut'], [1.6, 100]]); } }),
    G('skin', 'colour', 'Grade for skin', 'Keep people looking like people whatever the look.', 2, 3, 'skin tone vectorscope portrait people natural',
      [['Open the scopes and pick the Vectorscope.', '#stage', null, cmd('Scopes')],
       ['Grade until the skin\'s colours lie along the skin-tone line, then push the rest of the look.', '#stage']]),

    // ----- effects and compositing -----
    G('masks', 'fx', 'Masks', 'Cut any layer to a rectangle, an ellipse or a shape you draw.', 2, 2, 'mask clipping crop shape cut feather invert',
      [['Select a layer and open <b>Mask</b>; pick Rectangle, Ellipse or Shape.', sec('Mask'), null, designTab],
       ['For Shape, click points on the canvas to draw it. Feather softens the edge; Invert keeps the outside.', '#stage'],
       ['Mask position, size and feather can all be keyed.', sec('Mask')]]),
    G('matte', 'fx', 'Track mattes', 'Show one layer only through the one above it.', 2, 3, 'track matte alpha luma matte stencil knockout',
      [['Put the shape or text above the layer to fill it.', '#layerList'],
       ['On the lower layer, set Track matte to Alpha or Luma (or their inverse).', sec('Mask')]],
      { hl: true }),
    G('keying', 'fx', 'Green screen', 'Make a green or blue background clear.', 2, 2, 'green screen chroma key keying blue screen background removal',
      [['Select the clip and open <b>Green screen</b>; turn on Key out.', sec('Green screen'), null, designTab],
       ['Pick the key colour straight off the canvas, then tune Tolerance, Softness and Spill.', sec('Green screen')]],
      { hl: true }),
    G('cutout', 'fx', 'Cut out a person', 'No green screen needed: the person lifted off their background.', 1, 2, 'remove background cut out person rotoscope segmentation matte',
      [['Select a picture or clip with a person and open <b>Cut out</b>.', sec('Cut out'), null, designTab],
       ['Turn it on; Edge soft and Grow shape the edge. The first time downloads a small model.', sec('Cut out')]]),
    G('blend', 'fx', 'Blend modes', 'Multiply, screen, overlay and the rest.', 1, 2, 'blend modes multiply screen overlay add composite',
      [['In <b>Layer</b>, set Blend. Screen brightens (light leaks), Multiply darkens (textures, shadows).', '#props', null, designTab]]),
    G('blur-shadow', 'fx', 'Blur and shadow', 'Depth in two sliders.', 1, 1, 'blur drop shadow depth soft',
      [['Under <b>Effects</b>: Blur and Shadow, both keyframeable. A blur in, sharpening to 0, is a lovely entrance.', sec('Effects'), null, designTab]]),
    G('echo', 'fx', 'Echo trails', 'Fading copies of a moving layer from a moment before.', 1, 2, 'echo trail motion trail ghost copies rings',
      [['Animate something, then raise <b>Echo</b> in its Design panel. Echo grow makes rings that pulse off a shape.', sec('Echo'), null, designTab]],
      { demo: () => { S.bg = '#121110'; const b = add('ellipse', { x: u(200), y: cy(), w: u(140), h: u(140), fill: '#d7ff3a', echo: 8, echoGap: .04 }, 'Comet');
        keys(b, 'x', [[0, u(200), 'easeInOut'], [1.6, W() - u(200), 'easeInOut'], [3.2, u(200)]]); keys(b, 'y', [[0, cy(), 'sineInOut'], [.8, cy() - u(220), 'sineInOut'], [1.6, cy(), 'sineInOut'], [2.4, cy() + u(220), 'sineInOut'], [3.2, cy()]]); } }),
    G('zoomblur', 'fx', 'Zoom blur and pixel smear', 'A rush forward, or bright pixels dragged into streaks.', 1, 2, 'zoom blur radial datamosh smear glitch',
      [['Under Effects: <b>Zoom blur</b> keeps the middle sharp; on an adjustment layer it takes the whole frame.', sec('Effects'), null, designTab],
       ['<b>Pixel smear</b> drags bright pixels out in a direction.', sec('Pixel smear')]]),
    G('fluted', 'fx', 'Fluted glass', 'Ribbed glass in front of anything.', 1, 2, 'fluted glass ribbed reeded distortion refraction',
      [['Open <b>Fluted glass</b> and raise it: set the direction, bend, streaks and lines.', sec('Fluted glass'), null, designTab]]),
    G('speedlines', 'fx', 'Speed lines', 'Streaks rushing out from the middle.', 1, 1, 'speed lines anime manga zoom lines action',
      [['Add <b>Speed lines</b> from the palette; it is a layer of its own.', '#stage', has('speedlines'), cmd('Speed lines')]],
      { demo: () => { S.bg = '#ff5a36'; newLayer('speedlines'); const t = write('GO!', cx(), cy(), { size: u(260), font: 'Bangers', weight: 400, fill: '#faf9f5' }); preset(t, 'Pop in', .2); preset(t, 'Shake', 1); } }),
    G('particles', 'fx', 'Particles: dust, smoke and embers', 'Build a layered, deterministic particle effect with a controllable emitter.', 4, 2, 'particles emitter confetti dust smoke mist embers sparks snow birth death seed lifetimes',
      [['Add <b>Particles</b> from the command palette. Select its layer and open the Particles section under Design.', '#stage', has('particles'), cmd('Particles')],
       ['Choose <b>Kind</b>: Embers for warm flickering light, Smoke for soft puffs, Mist for a wide low haze. Use a dark background to judge the glow.', sec('Particles'), null, designTab],
       ['Choose the <b>Emitter</b>: Point launches from the centre; Box uses Width and Height; Ellipse fills a rounded area inside those bounds.', sec('Particles')],
       ['Set Rate /s, Burst, Life and Stop after. Zero rate means burst only; zero stop means continuous. Keep the particle limit reasonable.', sec('Particles')],
       ['Use Speed, Direction (−90 up), Spread, Gravity, Drag and Wind to shape trajectories; Seed changes their repeatable variation.', sec('Particles')],
       ['Set Size and End size %. In Colour over life mode the three fill colours become birth, midpoint and death colours; Fade in/out are percentages of lifetime (−1 keeps the preset fade).', sec('Particles')],
       ['Use the diamonds to animate size and fading. Scrub backwards and forwards to check the same frame twice. Export shows the same time-based particles. In a 3D world, Scene Editor → Add → Particle emitter offers point, box and ellipsoid emitters with similar controls and six presets.', '#stage']],
      { demo: () => { S.bg='#15191f'; const make=(kind,x,y,w,h)=>{const L=makeLayer('particles',{...Particles.PRESETS[kind],ptKind:kind,ptEmitter:'ellipse',x,y,w,h,ptSeed:42},kind); return L;}; make('mist',cx(),cy()+u(270),S.w*.8,u(100));make('embers',cx(),cy()+u(230),u(240),u(35));write('AFTERGLOW',cx(),cy()-u(80),{size:u(110),weight:600,fill:'#f5e9d0'}); } }),
    G('through', 'fx', 'Shoot through', 'Something out of focus right in front of the lens.', 1, 2, 'foreground bokeh light leak out of focus lens frame',
      [['Add <b>Shoot through</b> over a photo or video; set what it is, its colours and where the clear spot is.', '#stage', has('through'), cmd('Shoot through')]],
      { demo: () => { S.bg = '#2b2b2b'; write('in the middle of it', cx(), cy(), { size: u(90), font: 'Fraunces', weight: 600, fill: '#faf9f5' }); newLayer('through'); } }),
    G('film', 'fx', 'Film', 'Grain, halation, weave and fade.', 1, 2, 'film grain halation weave analog vintage 35mm texture',
      [['Under Effects, raise <b>Film</b> and set its grain, halo, weave and fade. On an adjustment layer it covers the frame.', sec('Effects'), null, designTab]]),
    G('rgb', 'fx', 'RGB split', 'The colour channels pulled apart.', 1, 2, 'rgb split chromatic aberration glitch',
      [['Under Effects, raise <b>RGB split</b>. Key it on a beat for a hit.', sec('Effects'), null, designTab]]),
    G('gradient-morph', 'fx', 'Gradients that move', 'Linear or radial, up to five colours, morphing between.', 2, 2, 'gradient morph animated background mesh colour',
      [['In <b>Style</b>, set the fill to a gradient; add Via colours; key the angle.', sec('Style'), null, designTab],
       ['Apply <b>Gradient morph</b> from Emphasis for a living background.', chip('Gradient morph'), null, usePreset('Gradient morph', 'any')]]),

    // ----- sound and music -----
    G('audio-in', 'audio', 'Add music and sound', 'Each file on its own track, mixed into every export.', 1, 1, 'audio music sound track import mp3 wav',
      [['Import an audio file or drop it in: it gets its own track under the timeline.', '#assetUpload', null, cmd('Import media')],
       ['Drag clips in time or onto another track; trim their edges; ' + k('mod', 'K') + ' splits.', '#tl']]),
    G('audio-fades', 'audio', 'Fade music in and out', 'Drag the dots at a clip\'s corners.', 1, 1, 'fade in fade out audio volume',
      [['Drag the dot at a clip\'s top corner inwards to fade it. Double-click the dot to remove the fade.', '#tl']]),
    G('duck', 'audio', 'Duck the music under voices', 'Music dips while someone talks, and comes back after.', 1, 2, 'ducking sidechain voice over music level automatic mix',
      [['Set the music track to <b>Duck</b> (in its track header).', '#tl'],
       ['It dips under the clips\' own sound while it is loud.', '#tl']],
      { hl: true }),
    G('beats', 'audio', 'Find the beats', 'Riptide listens for the kicks and marks every beat.', 1, 1, 'beat detection bpm tempo rhythm sync music',
      [['With music on the timeline, click the bars button: <b>Find the beats</b>.', '#beats'],
       ['A marker lands on each beat, and the tempo is set, so things snap to the music.', '#tl']],
      { hl: true }),
    G('beat-hits', 'audio', 'A hit on every beat', 'Zoom punch, shake, glitch, strobe and more, in one go.', 1, 2, 'beat sync cut to the beat music video punch shake strobe',
      [['After Find the beats, the same menu puts a hit on every beat: Zoom punch, Shake, Glitch, Blur hit, Strobe, Slam, Spin hit or a Flash.', '#beats']]),
    G('performance-sheet', 'animate', 'Animate a singing or speaking character', 'A reusable mouth palette, an exposure sheet and independent vocal timing for 2D animation.', 8, 2, '2d cartoon animation music video singing vocals lips lip sync viseme exposure sheet animatic anime mouth drawing performance',
      [['Start in Video mode. Import a character illustration without a mouth, or draw the head on its own layer. Keep the eyes and head separate from the mouth so a new expression never distorts the rest of the face.', '#stage'],
       ['Import an isolated vocal recording to the timeline, then click <b>Mouth</b> beside the beats button. In the Performance sheet, choose the recording and enter the words of the phrase. Set Start and End to that phrase inside the recording.', '#psOpen'],
       ['Choose On twos for a hand-animated 15-drawing-per-second cadence on the 30 fps timeline, On ones for quick lip movements, or On threes for held drawings. Generate drawing cues. Timing is an English spelling and loudness estimate, not exact phoneme recognition; singing especially needs an animator’s pass.', '#psOpen'],
       ['Draw or import seven transparent mouth pictures of equal canvas size and registration: Rest, closed M/B/P, open A, wide E, rounded O, lower lip F/V, and small consonants. Assign them in Mouth art, or practice with the original starter mouths.', '#psOpen'],
       ['In the exposure sheet, adjust each cue’s frame number, switch to a different mouth, add a cue or remove one. The first cue starts with the phrase. The drawing holds until the next cue. Leave deliberate pauses at Rest and check sustained notes by ear.', '#psOpen'],
       ['Add editable mouth layer. Move and scale it over the face with the Transform inspector. The mouth is a normal frame-by-frame picture layer; the timeline gains drawing ticks. Parent it to a moving head after finishing the phrase, so both move together.', '#tl'],
       ['Scrub the phrase and inspect the actual mouth changes. Select the ungrouped mouth layer and reopen Mouth to revise its cue sheet without replacing the rest of the character. To paint an individual drawing use Frame by frame in the inspector. Save as .rip to keep the editable artwork and sounds; export a video only at the end.', '#props']],
      { demo: () => PerformanceSheet.demo() }),
    G('beat-montage', 'audio', 'Storyboard a music video on the beat', 'Cut original illustrations into an editable animatic before finishing the animation.', 5, 2, 'montage storyboard animatic music video animation timing beat picture cuts',
      [['Import your original storyboards or animation artwork and the authorized music or vocal recording. Find the beats, or add markers yourself in the timeline.', '#beats'],
       ['Choose Beats → <b>Picture montage on the beat</b>. Tick the pictures in the order you want to present them. Use the arrows to rearrange them; the order repeats when there are more beats than pictures.', '#beats'],
       ['Enter the range in seconds and cut every four or eight beats. Choose Fill for a full-frame cropped image or Fit to show the complete illustration. Build montage.', '#beats'],
       ['The shots are separate ordinary image layers above your existing work. Drag their ends, change their order, replace their pictures, draw on them or animate them with transform keys and puppet pins. Add performance-sheet mouths and effects over the shots as needed.', '#tl'],
       ['Scrub and watch the full edit. A rough animatic gives you a timing and shot-continuity check before expensive final animation. Export when it works; the .rip remains editable.', '#tl']]),
    G('beat-cameras', 'audio', 'Edit camera angles to music', 'A real camera cut list follows your beat markers without flattening the animated scene.', 6, 2, 'music video camera cuts rhythm beat edit shot sequence film',
      [['Import your own music, then find the beats using the bars button or place markers yourself. Listen and correct markers before cutting.', '#beats'],
       ['Select a world layer. Add at least two camera props in its scene editor: start with a wide shot, a medium shot and a close-up. Return to the timeline.', '#stage'],
       ['Choose Beats → <b>Cut cameras to the beat</b>. Reorder the cameras using the arrows, and uncheck any angles you want to omit. Pick every four or eight beats for a readable performance; cut more often only for accents.', '#beats'],
       ['Apply. The result is ordinary editable camera cuts at timeline beats, independent of the world’s animation speed. Existing camera cuts inside the world range are replaced in one undo step; edits outside a specified range are preserved.', '#tl'],
       ['Scrub each transition, check continuity and give the viewer time to read an expression. Use the scene’s shot controls to adjust a cut manually, then use preview or Photoreal final rendering as appropriate.', '#stage']]),
    G('follow', 'audio', 'Follow the music', 'Any number follows the kick, snare, hats, bass or vocals.', 2, 2, 'audio reactive music visualizer sync react kick bass',
      [['Select a layer and pick a <b>Music</b> preset: Pulse to the kick, Shake on the snare, Glow with the vocals.', chip('Pulse to the kick'), null, usePreset('Pulse to the kick', 'any')],
       ['Or link any number from its Design panel, by how much and how fast it eases back.', '#props']]),
    G('stems', 'audio', 'Stems', 'Drums, bass and vocals each driving their own layers.', 2, 3, 'stems tracks drums bass vocals separate multitrack',
      [['Import each stem as its own track.', '#assetUpload'],
       ['When you link a layer to the music, pick which track it listens to.', '#props']]),

    G('clean-voice', 'audio', 'Clean up a voice in one click', 'Noise, hum, EQ, level and esses, chosen from the recording.', 1, 1, 'clean up voice enhance speech podcast dialogue noise removal denoise repair fix audio one click',
      [['Click the voice\'s clip on its track under the timeline: the inspector shows its sound.', '#tl', () => !!selClip, voiceClip],
       ['Press <b>Clean up voice</b>. Riptide listens first, then takes out the steady noise and any hum, adds a voice EQ, evens out the level, softens the esses and sets it at −18 LUFS.', sec('Clean up sound'), () => AudioFX.on(selTrack()?.fx), async () => { await voiceClip(); await AudioFX.cleanVoice(selTrack()); refresh(); }],
       ['Press play to hear it. If the voice sounds thin or watery, turn <b>Noise</b> down a little. A video clip\'s own sound has the same tools, under its Clip settings.', sec('Clean up sound')]],
      { hl: true, demo: async () => { await voiceClip(); await AudioFX.cleanVoice(selTrack()); refresh(); } }),
    G('noise-hum', 'audio', 'Take out hiss, hum and rumble', 'Noise reduction, a hum filter and a low cut.', 1, 2, 'noise reduction denoise hiss background noise fan air conditioning room tone hum buzz 50 60 hz ground loop rumble wind low cut high pass',
      [['Click the clip, then raise <b>Noise</b>: 30 to 50% for a fan or air, 60 to 80% for a loud room. It learns the noise from the quiet moments between words.', sec('Clean up sound'), () => (selTrack()?.fx?.nr || 0) > 0, async () => { await voiceClip(); LIVE.ops.clean_audio({ track: selTrack().id, noise_reduction: 50 }); }],
       ['Hear a low buzz? Pick <b>60 Hz</b> under Hum in the Americas, <b>50 Hz</b> in most other places. It takes out the hum and the three above it.', sec('Clean up sound'), () => (selTrack()?.fx?.hum || 0) > 0, async () => { await voiceClip(); const a = await AudioFX.analyseOwner(selTrack()); await LIVE.ops.clean_audio({ track: selTrack().id, hum: a?.hum || 60 }); }],
       ['Set <b>Low cut</b> to 80 to 100 Hz to drop rumble, bumps and wind under a voice.', sec('Clean up sound'), () => (selTrack()?.fx?.lowcut || 0) > 0, async () => { await voiceClip(); LIVE.ops.clean_audio({ track: selTrack().id, low_cut: 90 }); }]],
      { demo: async () => { await voiceClip(); const a = await AudioFX.analyseOwner(selTrack()); await LIVE.ops.clean_audio({ track: selTrack().id, noise_reduction: 55, hum: a?.hum || 60, low_cut: 90 }); } }),
    G('eq-voice', 'audio', 'EQ a voice', 'Less box, more presence: from a preset or by ear.', 1, 2, 'eq equalizer equalise voice boxy muddy thin presence clarity air bass treble phone radio effect',
      [['Click the clip, open the EQ <b>Preset</b> menu and pick <b>Voice: clear and close</b>, or <b>Voice in a small room</b> if it sounds boxy.', sec('EQ'), () => (selTrack()?.fx?.pres || 0) > 0, async () => { await voiceClip(); LIVE.ops.clean_audio({ track: selTrack().id, eq: 'voice' }); }],
       ['Tune it by ear: <b>Mid</b> down around 300 Hz for boxiness, <b>Presence</b> up for clarity, <b>High</b> up for air. The curve shows what the EQ does.', sec('EQ')],
       ['For an effect, try <b>On the phone</b> or <b>Old radio</b>.', sec('EQ')]],
      { demo: async () => { await voiceClip(); await LIVE.ops.clean_audio({ track: selTrack().id, eq: 'boxy' }); } }),
    G('level-deess', 'audio', 'Even out a voice', 'Level brings loud and quiet words together; De-ess softens the esses.', 1, 2, 'compressor compression level even out dynamics loud quiet words de-esser sibilance harsh s',
      [['Click the clip and raise <b>Level</b> to 30 to 50%: loud words come down, quiet ones come up, like a compressor.', sec('Level and loudness'), () => (selTrack()?.fx?.level || 0) > 0, async () => { await voiceClip(); LIVE.ops.clean_audio({ track: selTrack().id, level: 40 }); }],
       ['Harsh s and sh sounds? Raise <b>De-ess</b> to 20 to 40%.', sec('Level and loudness'), () => (selTrack()?.fx?.deess || 0) > 0, async () => { await voiceClip(); LIVE.ops.clean_audio({ track: selTrack().id, de_ess: 30 }); }]],
      { demo: async () => { await voiceClip(); await LIVE.ops.clean_audio({ track: selTrack().id, level: 45, de_ess: 35, match_loudness: -18 }); } }),
    G('music-bed', 'audio', 'Make room for a voice under music', 'The music\'s middle scooped out, sat well under the voice.', 1, 2, 'music bed background music under voice over podcast mix balance level',
      [['Click the music\'s clip and press <b>Music under a voice</b>: the middle, where a voice lives, is scooped out, and the music sits at −28 LUFS.', sec('Clean up sound')],
       ['Turn on <b>Duck under voices</b> too, so it dips further while someone talks.', sec('Track')]]),
    G('loudness', 'audio', 'As loud as the platforms want', 'Measure in LUFS, match tracks and set the export\'s loudness.', 1, 2, 'loudness lufs normalize normalise loudness standard ebu r128 podcast broadcast streaming level meter peak limiter true peak',
      [['Click a clip and press <b>Measure</b>: it reads how loud it is in LUFS, the way broadcasters do.', sec('Level and loudness'), () => !!selClip, voiceClip],
       ['Use <b>Make it as loud as…</b> to set a voice at −18 LUFS and music under it at −28.', sec('Level and loudness'), () => !!selTrack()?.fx?.gain, async () => { await voiceClip(); await LIVE.ops.clean_audio({ track: selTrack().id, match_loudness: -18 }); }],
       ['In <b>The whole mix</b> (or the Export window), pick the export\'s loudness: Online video at −14, Podcast at −16, Broadcast at −23. Every export is limited, so it never clips.', sec('The whole mix'), () => S.mix?.loud != null, () => { LIVE.ops.clean_audio({ mix_loudness: -14 }); }]],
      { hl: true, demo: async () => { await voiceClip(); await AudioFX.cleanVoice(selTrack()); await LIVE.ops.clean_audio({ mix_loudness: -14 }); await AudioFX.measure(null); refresh(); document.querySelector('#props [data-meas="mix"]')?.scrollIntoView({ block: 'center' }); } }),

    // ----- 3D and worlds -----
    G('world', 'three', 'A 3D world in one click', 'A whole place to film: sky, sun, ground, fog and a lens.', 1, 1, '3d world environment scene landscape sky render',
      [['Click the cube in the toolbar and pick a scene under <b>World</b>.', '#add3d', has('world'), () => addWorld('golden')],
       ['The world shows inside its own box: move or resize it like any layer.', '#stage'],
       ['Its Design panel holds the sky, the ground, the weather and the lens. Set <b>Clouds %</b> and <b>Wind m/s</b> to direct the moving layered sky; use lower sunlight for warm cloud edges. Set Clouds to zero for a clear sky.', '#props'],
       ['For real terrain, select <b>Shaped land</b> as Ground, open the 3D scene editor, and choose <b>From a height map…</b>. A 16-bit PNG retains its real elevation range and dimensions. Optionally choose a matching <b>Surface image</b> from the media library or import one: the image follows the actual editable terrain, and the paint brush tints it.', '#props']],
      { hl: true, demo: () => { world('golden'); } }),
    G('ocean-shot', 'three', 'Film a real moving sea', 'Create a cinematic sea with waves, reflected sunlight and an editable breaker.', 2, 2, 'ocean sea wave sunset horizon landscape water reflection breaking curl',
      [['Pick Cube → World → <b>Golden wave</b>. Scrub the timeline to see the surface move and the authored crest curl.', '#add3d', () => S.layers.some(L => L.type === 'world' && L.p.ground === 'ocean'), () => addWorld('wave')],
       ['Under Ground, adjust <b>Waves</b> in metres and <b>Chop</b>. Set Swell to zero for open water, or key Curl for a breaking crest. Keep the camera a few metres above the water for a close landscape.', '#props'],
       ['Use Preview to compose quickly, then <b>Photoreal</b> for traced sky reflections and fine wind ripples. Path traced also uses moving geometry. The breaker is a controllable shape, not a fluid simulation.', '#props']],
      { demo: () => { world('wave'); } }),
    G('desert-light', 'three', 'Film wind-shaped sand dunes', 'Make a real sand landscape and use low sunlight to reveal its shape.', 2, 2, 'desert dunes sand terrain landscape sunlight ripples wind camera',
      [['Pick Cube → World → <b>Desert at dusk</b>. The sand is actual terrain, not a background picture.', '#add3d', () => S.layers.some(L => L.type === 'world' && L.p.ground === 'desert'), () => addWorld('desert')],
       ['Use <b>Ground colour</b> for the sand tint. The dune crests and slip faces are fixed to the world; move the camera to go closer. Use low sun elevation and change sun direction to reveal folds and shadow.', '#props'],
       ['Choose <b>Photoreal</b> for traced dune shadows and fine sand ripples, or Path traced for an interactive lighting study. Render a still first: the terrain is procedural, not a survey or a real sand photograph.', '#props']],
      { demo: () => { world('desert'); } }),
    G('golden-field', 'three', 'Film a field in the wind', 'Animate standing wheat, real stalks and shadows with the existing world controls.', 2, 2, 'wheat field grass foliage wind plants crop farm landscape loop',
      [['Pick Cube → World → <b>Golden field</b>. The wheat is actual 3D geometry, with closer stalks having separate grain heads and leaves.', '#add3d', () => S.layers.some(L => L.type === 'world' && L.p.ground === 'field'), () => addWorld('goldfield')],
       ['Under <b>Ground</b>, adjust Plants %, Plant height m and Plants colour. Move the camera to travel through the field; the crop stays in world space instead of sliding along with the lens.', '#props'],
       ['Adjust Sway m/s. Turn on Loop sway for a repeated wind cycle over the sequence. Preview uses lighter plants farther away; Photoreal renders the detailed wheat with traced shadows and backlight.', '#props']],
      { demo: () => { world('goldfield'); } }),
    G('glacier-ascent', 'three', 'Film a glacial landscape', 'Build a close-to-wide cinematic camera move over fractured blue ice and distant ridges.', 2, 2, 'glacier ice snow mountain climbing cinematic handheld landscape terrain camera',
      [['Pick the cube in the toolbar, then World → <b>Glacier ascent</b>. It builds actual terrain, not a background movie.', '#add3d', () => S.layers.some(L => L.type === 'world' && L.p.ground === 'glacier'), () => addWorld('glacier')],
       ['Scrub the timeline: the camera starts looking down at the ice, then lifts to reveal the valley. Open Edit scene to select the Climb camera or its Camera aim marker and adjust their position keys.', '#stage'],
       ['In Ground, adjust <b>Peaks</b>, <b>Snow line</b> and <b>Ground colour</b>. Choose Mountain shape: Surveyed mountain relief uses actual USGS 3DEP elevations from Mount Rainier for distant mountains, while the nearby ice remains fictional and procedural. Procedural valley retains the previous layout. Change lighting in World and use Neutral film in Lens for controlled highlights.', '#props'],
       ['Preview quickly, then choose <b>Photoreal: rendered natively</b> for the final ice material and traced shadows. Render a still first and inspect the close surface before exporting the sequence.', '#props']],
      { hl: true, demo: () => { world('glacier'); } }),
    G('studio', 'three', 'A product studio', 'A seamless backdrop, soft lights, a plinth and your product, ready to film.', 2, 1, 'product render studio packshot commercial ecommerce 3d showcase cyc backdrop softbox hero shot',
      [['Cube button, World, <b>Packshot</b> (or Luxury, Colour pop or Skincare set).', '#add3d', () => S.layers.some(L => L.type === 'world' && (L.p.objects || []).some(o => o.type === 'cyc')), () => addWorld('packshot')],
       ['Open the scene editor and pick the product: change its kind, its colours and its <b>Label</b>.', '#stage'],
       ['Pick the world: <b>Studio lights</b> swaps the whole lighting for another look in one click.', '#props', null, cmd('Studio lights: Strips')],
       ['It is filmed by its own camera, easing in over the length of the piece. Press play.', '#transport']],
      { hl: true, demo: () => { world('packshot'); } }),
    G('products3d', 'three', 'Products and labels', 'Bottles, jars, cans, tubes, pumps and boxes with your label printed on.', 2, 1, 'product bottle perfume wine can jar tube pump box packaging label mockup cosmetics beverage',
      [['In a world\'s scene editor, + Add, <b>Product</b>, and pick one (or start from a product scene).', '#add3d', has('world'), () => LIVE.ops.product_studio({ product: 'can' })],
       ['<b>Label</b>: the first line prints big, the lines after it small and spaced out. Ink and Paper colour it.', '#props'],
       ['<b>Liquid</b> and <b>Fill</b> show what is inside glass; <b>Cap</b> and its finish dress the top.', '#props']],
      { hl: true, demo: () => { LIVE.ops.product_studio({ product: 'can', color: '#1f7a3a', text: 'MINT\nSparkling water', backdrop: '#0f1a12', lights: 'strips', podium: 'arch' }); } }),
    G('foldphone', 'three', 'A folding phone, a phone and a games console', 'Products with screens: open the phone on its hinge, light its screen, film its cameras.', 2, 2, 'phone folding foldable hinge smartphone handset screen lock screen wallpaper cameras frame console handheld gaming tech product render',
      [['In a world\'s scene editor, + Add, <b>Product</b>, then <b>Folding phone</b>, <b>Phone</b> or <b>Handheld games console</b>.', '#add3d', has('world'), () => LIVE.ops.product_studio({ product: 'phone', podium: 'none', lights: 'rim', backdrop: '#050505' })],
       ['<b>Shut</b> goes from 0 (open flat) to 1 (shut). Key it to open the phone; key <b>Screen on</b> to light the screen as it opens.', '#props'],
       ['<b>Lock screen</b>: the first line is the time, big. <b>Wallpaper</b> colours the soft ribbons behind it; <b>Frame</b> is the polished metal round it.', '#props']],
      { demo: () => { LIVE.ops.product_studio({ product: 'phone', podium: 'none', lights: 'rim', backdrop: '#050505' }); } }),
    G('tracking', 'edit', 'Track and stabilize', 'Pin text to something moving in a clip, or take the shake out of it.', 2, 2, 'motion tracking tracker track point pin attach follow stabilize stabilise steady shaky warp stabilizer handheld gimbal tripod',
      [['Put a layer (text, a shape, a picture) over a spot in a video, on the frame to start from: a corner or a mark, not a plain patch.', '#stage'],
       ['Run <b>Track a point</b> from the palette. The layer follows the spot to the end of the clip, keyed every frame.', '#stage', null, cmd('Track a point')],
       ['To take the shake out of a clip, select it and run <b>Stabilize clip</b> (or <b>Lock it</b> for a tripod-still shot).', '#stage', null, cmd('Stabilize clip')]]),
    G('formulas', 'text', 'Formulas and math films', 'Write a formula in TeX; it is set like a printed page and writes itself on.', 1, 2, 'math formula equation latex tex fraction integral sum proof theorem conjecture physics science maths textbook',
      [['Open the palette and run <b>Add a formula…</b>, then type it in TeX: <code>\\frac{1}{n^2}</code>, <code>x^2</code>, <code>\\sum_{n=1}^{\\infty}</code>.', '#stage', () => S.layers.some(L => L.mathTex), cmd('Add a formula')],
       ['It writes itself on from the playhead, a term at a time. Move it and size it like any picture.', '#stage'],
       ['For a whole film, run <b>Make a math film (example)</b>: a question, the conjecture, a curve and the proof\'s steps on warm paper.', '#stage', null, cmd('Make a math film')]]),
    G('reveal', 'three', 'A product reveal film', 'Light sliding over metal and glass, macro shots, titles that settle, dips to black.', 2, 2, 'reveal launch film product film trailer teaser commercial ad premium cinematic light sweep macro title introducing phone console',
      [['Open the palette and run <b>Make a launch film: Reveal</b> (or the reveal of a phone or a games console).', '#stage', () => !!document.querySelector('.modal.launch'), cmd('Make a launch film: Reveal')],
       ['The script is a list of beats: <b>title</b>, <b>sweep</b> (a line of light across it), <b>detail</b> (a macro glide along one part, by its <b>at</b>), and <b>fold</b> for a folding phone.', '#stage'],
       ['Press <b>Make the film</b>. Each shot is its own 3D world with its own camera, so change any of them after.', '#stage']]),
    G('materials3d', 'three', 'Product materials', 'Frosted glass, soft-touch plastic, brushed metal, ceramic, marble, velvet and more.', 1, 2, 'materials finish frosted glass matte soft touch brushed metal satin rose gold copper ceramic marble carbon fibre velvet pearl',
      [['Pick a product or a plinth in the scene editor and set its <b>Finish</b>.', '#props'],
       ['Glass shows the liquid through it; frosted blurs it. Soft-touch and paper stay matte; satin, copper and rose gold shine.', '#props'],
       ['Marble and plaster make good plinths; velvet takes a soft sheen at the edges.', '#props']],
      { demo: () => { world('skincare'); } }),
    G('softlights', 'three', 'Soft lights and setups', 'Six lighting looks in one click, and softboxes you can move and aim.', 2, 2, 'lighting softbox strip light key fill rim beauty dish clamshell three point product lighting reflections',
      [['Pick a world with a product and run <b>Studio lights: Soft</b>, Beauty, Strips, Overhead, Dramatic or Window.', '#props', () => S.layers.some(L => L.type === 'world' && (L.p.objects || []).some(o => o.rig)), () => { if (!S.layers.some(L => L.type === 'world')) addWorld('packshot'); cmd('Studio lights: Soft')(); }],
       ['Strips draw long highlights down glass and metal; Dramatic is one hard light and a rim; Window is soft daylight.', '#props', null, cmd('Studio lights: Dramatic')],
       ['Each light is a softbox you can pick in the scene editor: move it, aim it, size it, dim it. Glossy things reflect it.', '#stage']],
      { hl: true, demo: () => { world('packshot'); LIVE.ops.studio_lights({ lights: 'dramatic' }); } }),
    G('plinths', 'three', 'Plinths and a turntable', 'Discs, pillars, cubes, steps, an arch and a turntable that turns the product.', 1, 1, 'plinth podium pedestal display stand turntable riser product stage arch',
      [['In the scene editor, + Add, <b>Plinth</b>, and pick one.', '#stage'],
       ['Put the product inside it, so it stands on top and moves with it.', '#stage'],
       ['Give the plinth a <b>Spin</b> (0, 40, 0) and what stands on it turns.', '#props']],
      { demo: () => { world('colorpop'); } }),
    G('productcam', 'three', 'Product camera moves', 'Push in, orbit, slide: slow moves on a long lens.', 2, 2, 'product camera move push in orbit slide dolly macro long lens 85mm 100mm shallow focus commercial',
      [['A product scene comes with its own camera on the product. Pick it in the scene editor.', '#stage'],
       ['A long lens (85 to 100 mm) keeps the bottle true; a little depth of field softens the backdrop.', '#props'],
       ['Key its place for a push, an orbit or a slide; slow and steady reads as expensive.', '#props']],
      { demo: () => { LIVE.ops.product_studio({ product: 'wine', lights: 'dramatic', backdrop: '#1b1512', move: 'orbit' }); } }),
    G('heroreveal', 'three', 'A floating product hero reveal', 'Turn a real 3D product through reflected strip lights, then hold on a clean hero frame.', 4, 2, 'product hero reveal commercial premium technology product ad floating rotation glare bloom streaks specular twist motion rig studio camera',

      [['Open <b>Search commands</b> and choose <b>Create a product hero shot…</b>. Pick a phone, bottle, gadget or another product, then a studio look. Midnight gives thin reflected edges; Daylight shows its shape; Warm metal picks out a warmer finish.', '#stage', () => !!document.querySelector('.hero-shot'), cmd('Create a product hero shot')],
       ['<b>Float and settle</b> reveals the product from an angle; <b>Full turn and settle</b> makes a complete revolution. Choose 6 seconds to start. Keep <b>Highlight glow</b> near 32%: glow should pick out bright surfaces, not fog the entire image.', '.hero-shot'],
       ['Choose <b>Create shot</b>. This adds one editable world at the playhead, extending the end if needed. The old project layers are not removed. Watch it with Play. If you want to try safely first, use the demo above.', '#transport'],
       ['Select the hero world in Layers and open <b>Edit scene</b>. Expand <b>Motion rig • rotate here</b>. Pick its child product to change the label, finish or colours. The parent rig rotates around the centre; the child sits half its height below it, so the corners do not sweep around the floor.', '#stage'],
       ['Select the Motion rig. Its Turn keyframes animate pitch, yaw and roll (X, Y, Z). Its Place keys make a tiny floating drift. Read the movement in the timeline: exaggerate the first angle a little, then let the product settle straight for the last 18% of the shot.', '#props'],
       ['Select <b>Hero camera • soft orbit</b>. The camera looks at and focuses on the rig. Its Place keys travel on a shallow arc, using a real lens. Change the key at the middle of the shot, or adjust Lens and Aim; check all corners still fit at the fastest turn.', '#props'],
       ['Expand <b>Studio lights • reflected highlights</b>. Move a strip light sideways, adjust its Aim and Power and watch the highlight slide across the metal or glass as the product turns. Keep the softboxes outside the camera view. The light panels are reflected by glossy materials.', '#stage'],
       ['In the world’s <b>Lens</b> section, adjust Bloom and Light streaks. These respond to rendered bright pixels. Keep the label legible, avoid white clipping, and use fewer streaks on a white set. Compare the first frame, widest angle and final hold before exporting.', '#props'],
       ['Add type or a small logo as separate editable text layers above this world. Cut to a macro/detail shot only after the hero movement reads clearly. Use the film exporter when ready.', '#export']],
      { hl: true, demo: () => { LIVE.ops.product_hero_shot({ product: 'handset', motion: 'twist', duration: 6, glare: 32 }); } }),
    G('luxury3d', 'three', 'A dark luxury shot', 'Near-black backdrop, black steps, strip lights and a glow.', 2, 2, 'luxury dark premium perfume fragrance black gold strip lights moody commercial',
      [['Cube button, World, <b>Luxury</b>.', '#add3d', has('world'), () => addWorld('luxury')],
       ['Strips at the sides draw the bottle\'s edges; the dark backdrop keeps everything else away.', '#props'],
       ['Bloom and a little more exposure make the highlights glow. Gold ink on the label finishes it.', '#props']],
      { demo: () => { world('luxury'); } }),
    G('shapes3d', 'three', '3D shapes and 3D text', 'Cubes, spheres, cylinders, cones, tori and extruded type.', 1, 1, '3d shapes cube sphere text extrude primitives',
      [['Cube button, pick a shape (or 3D text).', '#add3d', has('shape3d'), () => add3d('cube')],
       ['Rotate X and Y turn it; Material is Matte, Glossy or Metal.', sec('3D')]],
      { demo: () => { S.bg = '#e3dacc'; const a = shape3d('text', { text: 'Riptide', fill: '#d97757', material: 'glossy' }); preset(a, 'Swing in', .2); preset(a, 'Turntable', 1.4); } }),
    G('layer3d', 'three', 'Make any layer 3D', 'Tilt flat layers in space.', 1, 2, '3d layer perspective rotate x y depth tilt',
      [['Select any layer and turn on <b>3D layer</b>: it gets Rotate X, Rotate Y and Depth.', sec('3D'), () => !!cur()?.p.three, () => { const L = one('any'); L.p.three = true; designTab(); }],
       ['The 3D presets (Flip, Swing in, Fly in…) work on it.', chip('Flip'), null, usePreset('Flip', 'any')]],
      { demo: () => { S.bg = '#121110'; [0, 1, 2].forEach(i => { const r = add('rect', { x: cx() + (i - 1) * u(260), y: cy(), w: u(220), h: u(320), radius: u(16), fill: ['#d97757', '#faf9f5', '#2f6bff'][i], three: true }, 'Card ' + (i + 1)); preset(r, 'Flip', .3 + i * .2); }); } }),
    G('model', 'three', 'Import a 3D model', 'Bring in .glb, .gltf, .fbx, .obj or .stl.', 1, 1, 'import model glb gltf fbx obj stl mesh asset',
      [['Drop the model in, or Cube button → Import a model. In Model mode, use Import on the grid or the same command.', '#add3d', has('model'), cmd('Import a 3D model')],
       ['For a split .gltf, select the .gltf, its .bin and textures together. They are embedded into the project. A GLB is the easiest way to carry materials and a skeleton together.', '#assetUpload'],
       ['STL print models are measured in millimetres, with a neutral surface. Move, scale or pose a model; a model with no skeleton can be given one.', '#props']]),
    G('camera', 'three', 'A camera', 'Orbit, tilt, dolly, zoom and roll around your 3D layers.', 2, 2, 'camera orbit dolly zoom tilt pan 3d move',
      [['Cube button, <b>Camera</b>.', '#add3d', has('camera'), cmd('Camera')],
       ['Key Orbit, Tilt and Dolly, or apply Push in, Pull back, Crane up or Orbit around.', chip('Push in'), null, usePreset('Push in', 'camera')]]),
    G('turntable', 'three', 'Turntable', 'The classic product spin.', 1, 1, 'turntable spin rotate 360 product',
      [['Select a 3D shape or model and apply <b>Turntable</b> from the 3D presets.', chip('Turntable'), null, usePreset('Turntable', 'shape3d')]]),
    G('lens', 'three', 'Lens and depth of field', 'Focal length, focus, highlight response and the soft background.', 3, 2, 'lens focal length depth of field bokeh focus aperture',
      [['Select the world and open its <b>Lens</b> section: focal length, focus, aperture, bloom and grain. Set <b>Aperture f/</b> to 2.8 for a shallow focus plane or 16 for a sharper product shot; zero retains the old depth-of-field slider. Path traced and Photoreal cast aperture rays; Preview is a fast approximation. Set <b>Film response</b> to Neutral film (AgX) for a softer highlight roll-off before grading. Original look retains your old project appearance.', '#props'],
       ['Key Focus to pull from one thing to another.', '#props'],
       ['Try a bright window or reflection. Lower Exposure to recover bright detail instead of tinting the pixels with a filter. Neutral film changes the HDR response in the renderer before the film effects; Preview and Photoreal use different light transport, so compare final stills before locking the grade.', '#props']]),
    G('pathtrace', 'three', 'Path traced renders', 'Real light: soft shadows, reflections, glass that bends.', 1, 3, 'path tracing ray tracing photoreal render quality global illumination',
      [['Set the world\'s <b>Render</b> to Path traced. Exports give each frame all its Samples.', '#props']]),
    G('scene-editor', 'three', 'The scene editor', 'Place, turn and scale props with gizmos; fly round the set.', 3, 2, 'scene editor outliner gizmo viewport props layout',
      [['Select a world and click <b>Edit scene</b>.', '#props'],
       ['The outliner lists the props; drag gizmos to move, turn or scale.', '#props'],
       ['Ghost view (' + k('V') + ') flies through: WASD to move, Q and E down and up.', '#stage']],
      { hl: true }),
    G('sketch', 'three', 'Sketch and push/pull', 'Draw a shape on a face and pull it into a solid.', 3, 3, 'sketch extrude push pull cad modelling revolve',
      [['In the scene editor, sketch a Rectangle, Circle or Polygon on the ground or on a face.', '#stage'],
       ['Pull its orange arrow to extrude it. Pull into the prop to cut a hole. Revolve turns a sketch round its edge.', '#stage']]),
    G('mesh', 'three', 'Modelling and sculpting', 'Edit points and faces, extrude, bevel, subdivide, sculpt.', 4, 3, 'modelling mesh edit extrude bevel subdivide sculpt boolean',
      [['Make a prop an editable mesh; ' + k('Tab') + ' enters Edit mesh.', '#stage'],
       [k('E') + ' extrude, ' + k('I') + ' inset, ' + k('Ctrl', 'B') + ' bevel, ' + k('Ctrl', 'R') + ' loop cut. Subdivide rounds it off.', '#stage'],
       ['Sculpt shapes it with brushes: Draw, Smooth, Grab, Inflate, Flatten.', '#stage']]),
    G('3d-rigid-bodies','three','Make 3D props fall and collide','Learn the rigid-body physics roles, collision shapes and timeline timing without changing the mesh.',5,2,'3d physics rigid body gravity mass bounce friction falls driven fixed collide stack simulation timeline',
      [['Start in a separate practice project, add a World → Studio and choose Edit scene. Add a Cube above the floor, not intersecting it; use Position Y in metres. Add a second cube on the floor as a landing platform.', '#stage'],
       ['Pick the raised cube. In its <b>Physics</b> section select <b>Falls and tumbles</b>. The object follows its original placement or keyed movement until Falls at s, then the simulation takes over. Set Falls at to 0 to start immediately.',q('.sced [data-k="phys"]')],
       ['Set Mass kg (leave blank for finish-based mass), Bounce % and Friction %. A high bounce returns more energy; a high friction slows sliding. Starts moving uses metres per second and Starts spinning uses degrees/s. Change one parameter at a time.',q('.sced [data-k="bounce"]')],
       ['Pick the landing platform. Set Physics to <b>Stays put, things land on it</b>. An ordinary basic prop can be a collider once the world simulates. <b>Moves as keyed, and pushes</b> is for scenery driven by animation. <b>Takes no part</b> excludes a prop. Imported props may offer mesh, box or sphere collision approximations.',q('.sced [data-k="phys"]')],
       ['Play, scrub to the landing time, scrub backward and revisit the same time. The simulation is worked out from the beginning of this world (60 steps/sec), so the same time repeats. The saved prop placement is not replaced by the falling result. Edit the initial spacing if props start inside each other.',q('.sced .scrub')],
       ['Physics affects rigid props; armature skinning bends a surface by joint weights, cloth flexes with pins and gravity, and a 3D particle emitter is a separate time-based effect rather than a collision solver. Avoid combining everything at once. Keep practical scales, a short test shot and a modest number of bodies.', '#stage']]),
    G('3d-emitters','three','Place a 3D particle emitter','Put dust, sparks, smoke or mist into real scene space; control repeatable birth timing and preview the result.',5,2,'3d particle emitter smoke sparks dust mist embers snow seed local space gravity rate burst fx world',
      [['In a practice World, open <b>Edit scene → + Add → Particle emitter</b>. Position the emitter where the effect should originate. It is a 3D prop, unlike a 2D Particles layer above the whole shot.',q('.sced [data-act="add"]')],
       ['Under <b>Particle emitter</b>, choose Embers, Sparks, Dust, Smoke, Mist or Snow. Shape Point emits from its centre; Box and Sphere/ellipsoid distribute births across Width, Height and Depth in metres. A moving emitter carries its local particles with it.',q('.sced [data-emit-preset="dust"]')],
       ['Rate /s is births per second; Burst births happen together. Start s is when they begin; Emit for s is their emission duration (0 means continuous). Life s controls how long particles remain, with seeded variation. Particle budget limits the active count.',q('.sced [data-k="emitRate"]')],
       ['Speed, Cone half-angle, Gravity, Drag and Wind change paths. A narrow cone sends them upward locally; a wide cone scatters. Negative gravity pulls particles down; drag slows velocity. Seed changes repeatable variation without changing the scene’s timeline.',q('.sced [data-k="emitSpeed"]')],
       ['Set birth/end size, opacity, fade percentages and birth/end colour. Additive glow looks luminous on a dark background; Soft opacity suits mist and smoke. Use ◆ on visual size and opacity to create time-varying appearance, not to key birth rate.',q('.sced [data-emit-key="emitAlpha"]')],
       ['Scrub to a moment with particles, backwards, then return. Their seeded positions and appearance at that time should repeat. Start with a small budget in Preview; make the emitter off-camera or subtle if the effect overwhelms your main subject. This is an artistic emitter, not smoke-fluid or rigid-body collision simulation.',q('.sced .scrub')]]),
    G('cloth-motion', 'three', 'Simulate real fabric', 'Cloth that hangs, billows, and collides with the set.', 4, 2, 'cloth fabric physics garment flag curtain cape drape simulation collision rigid wind silk cotton canvas',
      [['Open a World, Edit scene → + Add → <b>Cloth</b> or <b>Cloth flag</b>. Place the fabric upright or turn it flat above a prop.', '#stage', has('world'), () => addWorld('studio')],
       ['In the cloth inspector pick its <b>Fabric surface</b>, then use Apply fabric physics preset to set the weight, stretch and bend. A close-up shows the weave in the light.', '#props'],
       ['Held selects its pinned edge or corners. Pin to root prop makes those pins travel with a prop’s movement; leave it on Own transform to key the cloth itself. It is not bone skinning.', '#props'],
       ['Set a non-studio sky and wind, then play or scrub the film. Free cloth can drape on physical props and the floor. Turn on approximate fold contacts for dense draping. Increase Detail and Constraint passes cautiously.', '#stage'],
       ['Scrub backward and play again: the same scene time gives the same physical pose. The rendered frame uses the same mesh, including on export.', '#stage']],
      { demo: () => { const L = addWorld('studio'); Object.assign(L.p, {sky:'haze', wind:8, sunAz:35, eye:1.5, pitch:1, lens:42, ground:'floor', objects:[
          {id:'flagpole',name:'Pole',type:'cylinder',at:[-.8,1.3,-4],size:[.05,2.6,1],finish:'steel'},
          {id:'cloth-demo',name:'Canvas flag',type:'cloth',at:[0,2.1,-4],size:[1.6,.9],hang:'left',pinTo:'flagpole',fabric:'canvas',
           color:'#9c382a',weight:160,stiff:24,stretch:98,thickness:3,detail:12,passes:2,airDrag:100,selfCollision:'off'}]}); } }),
    G('shots', 'three', 'Cut between cameras', 'Several cameras in a world, cut like an edit.', 2, 2, 'multicam cameras shots cut angles coverage',
      [['In the scene editor, + Add, Camera, as many as you like.', '#stage'],
       ['Move the playhead and choose <b>Cut to it here</b> on a camera; the World inspector lists the cuts.', '#props']]),
    G('weather', 'three', 'Rain, fog and light', 'Weather and light that make a place feel real.', 2, 2, 'rain fog haze godrays light shafts lens flare weather atmosphere',
      [['In the world\'s Design panel: Rain, Wet ground, Fog, Haze, Light shafts and Lens flare.', '#props'],
       ['+ Add, Effect places smoke, fire, steam, sparks or an explosion.', '#stage']]),
    G('rooms', 'three', 'Interiors', 'A living room to start from and parts to build your own.', 1, 2, 'interior room architecture furniture archviz',
      [['Cube button, World, <b>Living room</b>.', '#add3d', has('world'), () => addWorld('livingroom')]],
      { demo: () => { world('livingroom'); } }),
    G('city', 'three', 'City at night', 'Neon, wet streets and lit windows.', 1, 2, 'city street neon night urban cyberpunk buildings',
      [['Cube button, World, <b>Neon night</b>.', '#add3d', has('world'), () => addWorld('neon')]],
      { demo: () => { world('neon'); } }),
    G('glb-out', 'three', 'Export a 3D model', 'Save a shape or model as .glb.', 1, 2, 'export glb 3d model download',
      [['Right-click a 3D shape or model and choose <b>Export as 3D model</b>.', '#stage']]),

    // ----- characters and people -----
    G('figure', 'people', 'A figure to pose', 'Drag hands and feet; the limbs follow.', 2, 1, 'figure character pose rig puppet stick figure person',
      [['Click the person in the toolbar.', tool('figure'), has('figure'), () => newLayer('figure')],
       ['Drag its hands, feet, elbows, knees, head and chest on the canvas. Every joint keyframes.', '#stage'],
       ['Apply Wave hello, Jump or Dance from Animate, or <b>Walk across</b>, <b>Jog across</b> or <b>Sprint across</b>: it steps at a real pace, feet planted, for the length of the film.', chip('Wave hello'), null, usePreset('Wave hello', 'figure')]],
      { hl: true, demo: () => { S.bg = '#f3eee4'; newLayer('figure'); const f = cur().id; preset(f, 'Wave hello', .2); } }),
    G('ragdoll', 'people', 'Ragdoll', 'A figure that falls like a body.', 1, 2, 'ragdoll fall physics character body',
      [['Set a figure to <b>Falls</b>: it drops with every limb jointed.', '#props']],
      { demo: () => { S.bg = '#e3dacc'; add('rect', { x: cx(), y: H() - u(60), w: W(), h: u(40), fill: '#141413', phys: 'fixed' }, 'Floor'); newLayer('figure'); const f = cur(); set(f.id, { y: H() * .3, phys: 'falls' }); } }),
    G('character', 'people', 'Cartoon characters', 'Stylized characters with big eyes, acting in a 3D world.', 2, 2, 'cartoon character animated stylized toon kid hero',
      [['Start from <b>Cartoon short</b> (cube button, World), or in a world\'s scene editor, + Add, Character.', '#add3d', has('world'), () => addWorld('cartoon')],
       ['Pick a build, hair, clothes and colours. Its <b>Acts</b> set what it does from moment to moment.', '#props']],
      { hl: true, demo: () => { world('cartoon'); } }),
    G('mannequin', 'people', 'Low-poly characters', 'Faceted mannequins with a tall pill head and big drawn eyes, in a suit and tie or a tee.', 2, 2, 'low poly lowpoly mannequin pill head drawn eyes no mouth faceted character suit tie office deadpan',
      [['In a world\'s scene editor, + Add, Character (or start from <b>Comedy sketch</b>, cube button, World).', '#add3d', has('world'), () => addWorld('sketch')],
       ['Set <b>Style</b> to Low-poly mannequin: flat facets, a pill head, eyes and brows drawn on. <b>Mouth</b> None keeps it deadpan; the head nods as it talks.', '#props'],
       ['<b>Outfit</b>: Suit, shirt and tie, or T-shirt and trousers. The tie takes two colours for its stripes.', '#props']],
      { demo: () => { world('sketch'); } }),
    G('sketch3d', 'people', 'A 3D comedy sketch', 'Low-poly characters, deadpan lines, cuts, a grey world with one red, and pop captions.', 4, 2, 'comedy sketch skit short vertical video low poly 3d animation deadpan captions red accent dialogue',
      [['Make the canvas tall: in <b>Composition</b>, Preset, Story / Reel (1080 × 1920).', '#asize', () => S.h > S.w, () => resizeComp(1080, 1920)],
       ['Start from <b>Comedy sketch</b> (cube button, World): a concrete room, a fan, two characters, three cameras, eleven seconds.', '#add3d', has('world'), () => addWorld('sketch')],
       ['In the scene editor, change what each one <b>Says</b>, their <b>Acts</b> and moods, and the shot list\'s cuts.', '#stage'],
       ['The world\'s <b>Look</b> is Outlined, with grain and shallow focus; <b>Keep one colour</b> keeps the red tie and greys the rest.', sec('Keep one colour')],
       ['Run <b>Captions from what the characters say</b>: a word pops up as each is said.', '#stage', () => S.layers.some(L => L.captions), cmd('Captions from what the characters say')],
       ['Export with the 9:16 preset.', '#export']],
      { hl: true, demo: () => { resizeComp(1080, 1920); S.dur = 11; world('sketch'); LIVE.ops.make_captions({ from: 'world' }); } }),
    G('people3d', 'people', 'People and crowds', 'Real-looking people who walk, run, dance or sit.', 2, 2, 'people crowd person human extras walk',
      [['In the scene editor, + Add, Person or Crowd.', '#stage'],
       ['Key a person\'s place and they walk it, their steps keeping pace.', '#stage']]),
    G('phone-motion', 'people', 'Animate a character from phone motion', 'Transfer a body performance onto an editable humanoid skeleton.', 5, 2, 'motion capture mocap phone camera body landmarks rig contour animation video movement retarget',
      [['Film one person head to feet, in good light, with a stationary level phone. Keep joints visible and trim to 30 seconds. No special suit is needed.', '#stage'],
       ['On a Mac with macOS 14+, run the local BodyCapture tool described in docs/BODY_CAPTURE.md. It converts a MOV or MP4 into a small landmark JSON. No video leaves the machine.', '#stage'],
       ['In the scene editor select a humanoid model with conventional named bones. Disable any existing imported animation clip. Move the playhead to the desired start and ensure the scene is long enough.', '#stage'],
       ['In the character inspector under <b>Motion capture</b>, choose the JSON file or press <b>Try sample</b>. Inspect the three skeleton snapshots and the number of matched chains and missing frames.', '.sced [data-capture="example"]'],
       ['Click <b>Apply motion</b>. Existing pose keys require confirmation before replacement; Undo restores them. Scrub or play the scene to see the captured performance.', '.sced [data-capture="apply"]'],
       ['Use <b>Pose joints</b> to refine the editable keys. One camera estimates body directions, not exact fingers, facial expressions, body twist or root travel. Correct feet and hands where necessary.', '.sced [data-pose="bones"]']],
      { hl: true, demo: () => { S.dur=3; const id=world('studio'), L=lay(id);
        const actor={type:'toon',name:'Motion study',at:[0,0,0],height:1.7};
        const camera={type:'camera',name:'Full-body study',at:[0,1.05,4.6],aim:.9,lens:44};
        L.p.objects=[actor,camera];World.ensureIds(L.p.objects);
        const node=World.custom.toon(actor,0);node.updateMatrixWorld(true);
        actor.poseKeys=MotionCapture.plan(node,MotionCapture.example(),0).keys;
        L.p.shots=[{t:0,cam:camera.id}]; L.out=S.dur;refresh(); } }),
    G('directions', 'people', 'Direct a person', 'Walk here, stop, wave, run there: no keyframes.', 3, 1, 'walk cycle run cycle animate person character walking speed pace path route blocking direct actor keyframe gait jog sprint stroll',
      [['In the scene editor, + Add, Person, and select them.', '#stage'],
       ['In <b>Directions</b>, press <b>+ Walk to</b> and click the ground where they should go. Each click adds a stop; drag a dot to move it.', '#props'],
       ['Pick each move\'s <b>Speed</b> (sneak, stroll, walk, brisk, jog, run or sprint): stride, arms and lean change with it, and the feet stay planted.', '#props'],
       ['<b>+ Stand</b> adds a pause, and its <b>Does</b> picks a gesture (wave, phone, talk, shrug and more). <b>Faces</b> turns them, or Face the camera at the end.', '#props'],
       ['Play it. Move a stop or change a speed and the timing works itself out again.', '#play']],
      { hl: true, demo: () => { S.dur = 15; const w = world('studio'), L = lay(w); L.p.objects = (L.p.objects || []).filter(o => o.type !== 'person' && o.type !== 'camera');
        // The camera must exist before a direction says “face the camera”.
        // Follow the actor at a medium-wide distance so gestures remain readable.
        const camera = { type: 'camera', name: 'Follow Ana', at: [0, 1.5, 6], aim: .9, lens: 42 };
        L.p.objects.push(camera); World.ensureIds(L.p.objects); L.p.shots = [{ t: 0, cam: camera.id }];
        const directed = LIVE.ops.direct_person({ layer: w, person: 'Ana', add: { body: 'woman', height: 1.7 }, at: [-4, 0, 1], face: 90, beats: [
          { do: 'walk', to: [-.5, 1.5] }, { do: 'wave', face: 'camera' }, { do: 'stroll', to: [1.5, -.5] }, { do: 'phone', for: 2 }, { do: 'run', to: [5, -3] }] });
        if (!directed.ok) throw new Error(directed.error);
        Object.assign(camera, { lookAt: directed.id, follow: directed.id, offset: [0, 1.45, 5.8], lag: .3 });
        // Show where the route stops, so the follow camera does not make the
        // real walking motion look like a treadmill on a featureless floor.
        for (const [x, z] of [[-4, 1], [-.5, 1.5], [1.5, -.5], [5, -3]])
          L.p.objects.push({ type: 'box', name: 'Direction mark', at: [x, .025, z], size: [.6, .05, .6], color: '#64a0b8', finish: 'paint' });
        World.ensureIds(L.p.objects); L.out = Math.max(L.out || 0, directed.end + .8); S.dur = Math.max(S.dur, L.out); refresh(); } }),
    G('faces', 'people', 'Faces, eye contact and gestures', 'Expressions, eyes that look back and hands that talk.', 2, 1, 'face facial expression emotion smile sad angry surprised laugh eyes eye contact look at camera gaze stare gesture thumbs up yawn talking hands lifelike realistic person',
      [['In the scene editor, + Add, Person, and select them. Pick a real-looking <b>Body</b> (man, woman or one of the others).', '#stage'],
       ['Under <b>Face and eyes</b>, pick an <b>Expression</b>: a smile, surprise, thinking, sad, angry and more.', '#props'],
       ['<b>Looks at</b>: The camera gives eye contact, the head turning part of the way. Pick another person and they look at them instead.', '#props'],
       ['<b>Gesture</b> does one standing (thumbs up, laugh, check the watch). In <b>Directions</b>, each beat has an <b>Expression</b> of its own.', '#props'],
       ['Type what they <b>Says</b>: their brows lift on each new phrase and their hands move with the words.', '#stage']],
      { hl: true, demo: () => { S.dur = 9; const w = world('studio'), L = lay(w); L.p.objects = (L.p.objects || []).filter(o => o.type !== 'person' && o.type !== 'camera');
        const { id } = LIVE.ops.direct_person({ layer: w, person: 'Mia', add: { body: 'woman', height: 1.7, say: 'Wait, really? That is the best news I have heard all week!', sayAt: 1.2 }, at: [0, 0, 0], face: 0,
          mood: 'interested', eyes: 'camera', beats: [{ do: 'stand', for: 1.2, mood: 'surprised' }, { do: 'stand', for: 3.4, mood: 'grin' }, { do: 'thumbsup', mood: 'grin' }, { do: 'laugh' }] });
        L.p.objects.push({ type: 'camera', name: 'Camera', at: [.3, 1.45, 2], lookAt: id, aim: 1.3, lens: 40 }); World.ensureIds(L.p.objects);
        L.p.shots = [{ t: 0, cam: L.p.objects.at(-1).id }]; refresh(); } }),
    G('make-person', 'people', 'Make a person', 'Any face, hair and clothes, from scans of real people.', 3, 1, 'character creator generator realistic human face sliders avatar hair strands clothes skin portrait actor custom person',
      [['In the scene editor, + Add, <b>Person: any face, hair and clothes</b>, and select them.', '#stage'],
       ['<b>Start from</b>: press <b>Someone new</b> until a face suits, or pick one from the list. Someone like them keeps the person and nudges the face.', '#props'],
       ['Move the sliders under <b>Face</b>, <b>Build</b>, <b>Skin</b> and <b>Eyes</b>. The rest of the face moves with each one, the way real faces do.', '#props'],
       ['Or press <b>Drag points on the face</b> and pull a dot on the nose, lips, jaw or brows. Hold Alt to move one side only.', '#stage'],
       ['<b>Hair</b> sets the cut, colour, length, volume and wave. <b>Beard</b> and <b>Make-up and nails</b> are under it.', '#props'],
       ['<b>Brush the hair</b> to comb it, cut it, lift it or paint in a second colour.', '#stage'],
       ['<b>Clothes</b> has tops, trousers, skirts, jackets, coats, knits, shoes and glasses, each in any colour or pattern. Set <b>Cloth</b> to <b>Moves live</b> and skirts swing and sleeves settle as they move. <b>Drag the hems</b> to shorten them, or use the sliders for a closer fit.', '#props'],
       ['Film them with a long lens: a camera 1.2 m away at 85 mm, and two soft lights. Expressions, lines and gestures work as on anyone else.', '#stage']],
      { hl: true, demo: () => { S.dur = 6; const w = world('studio'), L = lay(w); L.p.objects = (L.p.objects || []).filter(o => o.type !== 'person' && o.type !== 'camera');
        const { id } = LIVE.ops.make_person({ layer: w, person: 'Ana', who: Human.ui.PRESETS[0][1], at: [0, 0, 0], mood: 'smile', eyes: 'camera' });
        L.p.objects.push({ type: 'camera', name: 'Portrait', at: [.15, 1.58, 1.5], lookAt: id, aim: 1.5, lens: 75 }, { type: 'softbox', name: 'Key', at: [1.9, 2.2, 1.2], aim: [0, 1.5, 0], size: [1.1, 1.1], power: 110 }, { type: 'softbox', name: 'Fill', at: [-1.9, 1.7, 1.2], aim: [0, 1.5, 0], size: [1.2, 1.6], power: 28 }); World.ensureIds(L.p.objects);
        L.p.shots = [{ t: 0, cam: L.p.objects.find(o => o.name === 'Portrait').id }]; refresh(); } }),
    G('presenter', 'people', 'A talking-head video', 'A real-looking person telling a story to the camera.', 2, 1, 'talking head presenter vlog story to camera person speaking lip sync face cam host interview',
      [['Make the canvas tall: in <b>Composition</b>, Preset, Story / Reel (1080 × 1920).', '#asize', () => S.h > S.w, () => resizeComp(1080, 1920)],
       ['Cube button, World, <b>Presenter</b>: a woman talking to a hand-held camera in a living room, the room soft behind her.', '#add3d', has('world'), () => addWorld('presenter')],
       ['In the scene editor, select her and type what she <b>Says</b>: her mouth follows the words. Set <b>Voice</b> to a recording to match it too.', '#stage'],
       ['Her <b>Directions</b> say what her hands do: talk, shrug, nod, point. Change them or add more.', '#props']],
      { hl: true, demo: () => { resizeComp(1080, 1920); S.dur = 9; world('presenter'); } }),
    G('filmlook', 'people', 'Film looks for 3D', 'Animated feature, cel shaded or painted.', 1, 2, 'cel shading toon shader painted animated look stylized render',
      [['In the world\'s Lens section, set <b>Look</b>: Animated feature, Cel shaded, Painted, or Outlined (lit as it is, with ink lines round the shapes).', '#props']]),
    G('follow-cam', 'people', 'A camera that follows', 'Keep a character framed as they move.', 1, 2, 'follow camera track tracking shot',
      [['Select a camera in the scene editor and set it to <b>Follow</b> a prop or character.', '#props']]),
    G('first-person', 'people', 'First person', 'Film through someone\'s own eyes.', 1, 3, 'first person pov point of view hands',
      [['In the world\'s Lens section, turn on <b>First person</b>: arms, hands and the sway of a walk.', '#props']]),
    G('blockfig', 'people', 'Block figures', 'A person made of six boxes, in any skin.', 1, 2, 'block figure voxel blocky skin',
      [['+ Add, Block figure; give it a 64 × 64 skin from Media, or let it paint its own.', '#stage']]),

    // ----- photo editing -----
    G('photo-crop', 'photo', 'Crop and straighten', 'A level horizon and a tighter frame, at any shape.', 1, 1, 'crop straighten level horizon rotate tilt aspect ratio 4:5 1:1 16:9 square portrait trim frame reframe',
      [['Select a picture, then press ' + k('Shift', 'C') + ' or <b>Crop and straighten</b> in Crop.', sec('Crop'), photoOn('crop'), async () => PhotoTools.enterCrop(await pic())],
       ['Pick a shape in the bar under the canvas: 4:5 for a portrait post, 16:9 for video, Free for any.', '#photobar', null],
       ['Drag a corner to crop in, drag inside to move the crop, and drag outside it to turn the picture level. The fine grid helps you match the horizon.', '#stage'],
       ['Press ' + k('Enter') + ' or <b>Done</b>. In image mode the canvas becomes the crop; Esc or Cancel leaves it as it was.', '#photobar', () => !PhotoTools.tool && !!cur()?.p.crop]],
      { hl: true, demo: async () => { const id = await samplePhoto(); LIVE.ops.crop_image({ id, aspect: S.w / S.h, straighten: -3, zoom: 1.25, center: [.42, .62] });
        Object.assign(lay(id).p, { x: S.w / 2, y: S.h / 2, w: S.w, h: S.h }); refresh(); } }),
    G('photo-auto', 'photo', 'Fix a flat photo', 'Auto, then a touch of clarity and vibrance.', 1, 1, 'auto tone enhance fix dull flat washed out boring photo one click improve punch pop',
      [['Select the picture and open <b>Develop</b>. Press <b>Auto</b>: it reads the picture and sets exposure, highlights, shadows, whites and blacks.', sec('Develop'), () => !!cur()?.p.whites, async () => { await pic(); PhotoTools.autoTone(cur()); }],
       ['Add <b>Clarity</b> (20 to 40) for shape and <b>Vibrance</b> (20 to 30) for colour. Drag a label to scrub its number.', sec('Develop'), () => (cur()?.p.clarity || 0) > 0 && (cur()?.p.vibrance || 0) > 0, () => { const L = cur(); LIVE.ops.develop({ id: L.id, clarity: 30, vibrance: 25 }); }],
       ['If the far hills look washed out, add a little <b>Dehaze</b>. Reset puts Develop back.', sec('Develop')]],
      { hl: true, demo: async () => { const id = await samplePhoto(); const a = Photo.autoTone(lay(id)) || {}; easeIn(id, { ...a, clarity: 32, vibrance: 28, dehaze: 18 }); } }),
    G('photo-light', 'photo', 'Save a bright sky and dark shadows', 'Highlights down, shadows up: both ends back in.', 1, 1, 'highlights shadows recover blown sky backlit dark faces hdr dynamic range balance exposure',
      [['Select the picture and open <b>Develop</b>.', sec('Develop'), picked('image'), pic],
       ['Pull <b>Highlights</b> down (to about -50) to bring detail back into the sky.', sec('Develop'), () => (cur()?.p.hl || 0) < 0, () => LIVE.ops.develop({ id: cur().id, hl: -50 })],
       ['Push <b>Shadows</b> up (to about +40) to open up the dark parts without greying the rest.', sec('Develop'), () => (cur()?.p.sh || 0) > 0, () => LIVE.ops.develop({ id: cur().id, sh: 40 })],
       ['Then set <b>Whites</b> and <b>Blacks</b> so the brightest part just reaches white and the darkest just reaches black. The scopes show it: ' + k('Shift', 'S') + '.', sec('Develop')]],
      { demo: async () => { const id = await samplePhoto(); easeIn(id, { hl: -60, sh: 45, whites: 20, blacks: -25 }); } }),
    G('photo-mixer', 'photo', 'Change one colour', 'A deeper blue sky or greener grass, and nothing else.', 2, 2, 'hsl colour mixer color mixer hue saturation luminance sky blue green grass foliage one colour selective',
      [['Select the picture and open <b>Colour mixer</b>.', sec('Colour mixer'), picked('image'), pic],
       ['Pick <b>Saturation</b> or <b>Luminance</b> in the tabs, then change one colour: Blue darker and richer for a sky, Green or Yellow for leaves.', sec('Colour mixer'), () => Object.keys(cur()?.p.hsl || {}).length > 0, () => LIVE.ops.develop({ id: cur().id, mixer: { blue: [0, 30, -25] } })],
       ['<b>Hue</b> moves a colour round the wheel: Yellow towards orange warms the grass, Aqua towards blue cools the sea.', sec('Colour mixer')]],
      { demo: async () => { const id = await samplePhoto(); LIVE.ops.develop({ id, mixer: { blue: [-4, 35, -30], aqua: [6, 25, -15], green: [-8, 20, -6], yellow: [-10, 15, 0], orange: [0, 10, 6] } }); easeIn(id, { vibrance: 15 }); } }),
    G('photo-heal', 'photo', 'Remove spots and dust', 'Click a spot; it is patched from a clean place nearby.', 1, 1, 'heal healing brush spot removal remove dust blemish spot clone stamp retouch clean up sensor spots pimples',
      [['Select the picture and press ' + k('Shift', 'J') + ' or <b>Heal spots</b> in Healing.', sec('Healing'), photoOn('heal'), async () => PhotoTools.enterHeal(await pic())],
       ['Set the size a little bigger than the spot (' + k('[') + ' and ' + k(']') + '), then click each spot. Each is patched from a clean place nearby.', '#stage', () => (cur()?.p.heal || []).length > 0],
       ['Drag the dashed ring to take the patch from somewhere else. <b>Clone</b> copies it exactly, for edges and patterns. Delete takes the picked spot off.', '#photobar'],
       ['Press Esc or <b>Done</b>.', '#photobar', () => !PhotoTools.tool]],
      { demo: async () => { const id = await samplePhoto({ dust: DUST }); LIVE.ops.heal_spots({ id, spots: DUST.map(([x, y, r]) => ({ at: [x * S.w, y * S.h], radius: r * 2.4 * Math.min(S.w, S.h) / 1080 })) }); } }),
    G('photo-brush', 'photo', 'Brighten a face with a brush', 'Paint exactly where a change goes.', 2, 2, 'brush adjustment local adjustment dodge burn paint mask brighten face eyes selective lighten darken',
      [['Select the picture and press ' + k('Shift', 'B') + ' or <b>+ Brush</b> in Local adjustments.', sec('Local adjustments'), photoOn('local'), async () => { const L = await pic(); if (PhotoTools.addLocal(L, 'brush')) { refresh(); PhotoTools.enterLocal(L, L.p.local.length - 1); } }],
       ['Paint over the face. Hold Alt to erase; ' + k('O') + ' shows the mask in red so you can see where it goes.', '#stage', () => (cur()?.p.local || []).some(a => a.kind === 'brush' && (a.strokes || []).length)],
       ['Set what it does in the inspector: Exposure, Shadows, Warmth. Amount turns the whole thing up or down.', sec('Local adjustments')],
       ['Press Esc or <b>Done</b>. Click its name in the list to paint more later.', '#photobar', () => !PhotoTools.tool]],
      { demo: async () => { const id = await samplePhoto(), w = S.w, h = S.h, U = Math.min(w, h) / 1080, x = w * .38, y = h * .86 - 300 * U;
        LIVE.ops.local_adjust({ id, kind: 'brush', expo: .45, sh: 25, temp: 10, strokes: [{ points: [[x - 8 * U, y - 16 * U], [x + 8 * U, y], [x - 4 * U, y + 18 * U]], size: 46 * U, softness: 35 }] }); } }),
    G('photo-radial', 'photo', 'Spotlight the subject', 'An oval that lifts them and darkens the rest.', 2, 2, 'radial filter radial gradient spotlight vignette focus attention subject oval darken edges',
      [['Select the picture and press <b>+ Radial</b> in Local adjustments.', sec('Local adjustments'), photoOn('local'), async () => { const L = await pic(); if (PhotoTools.addLocal(L, 'radial')) { refresh(); PhotoTools.enterLocal(L, L.p.local.length - 1); } }],
       ['Drag on the canvas to draw the oval round the subject; drag its middle to move it and its dots to shape it.', '#stage'],
       ['Turn on <b>Invert</b> and lower Exposure: now everything but the subject darkens, a vignette that follows them.', sec('Local adjustments'), () => (cur()?.p.local || []).some(a => a.invert)]],
      { demo: async () => { const id = await samplePhoto(), w = S.w, h = S.h, U = Math.min(w, h) / 1080;
        LIVE.ops.local_adjust({ id, kind: 'radial', center: [w * .38, h * .7], radius_x: 240 * U, radius_y: 360 * U, expo: -.75, sat: -15, invert: true, feather: 85 }); } }),
    G('photo-sky', 'photo', 'Darken a sky', 'A gradient from the top down to the horizon.', 1, 2, 'graduated filter linear gradient grad nd filter sky darken sky drama sunset top',
      [['Select the picture and press <b>+ Linear</b> in Local adjustments.', sec('Local adjustments'), photoOn('local'), async () => { const L = await pic(); if (PhotoTools.addLocal(L, 'linear')) { refresh(); PhotoTools.enterLocal(L, L.p.local.length - 1); } }],
       ['Drag from the top of the sky down to the horizon: full at the first line, nothing past the second.', '#stage'],
       ['Lower Exposure, add a little Dehaze or Saturation for colour. Keep the horizon soft by spacing the lines apart.', sec('Local adjustments')]],
      { demo: async () => { const id = await samplePhoto(); LIVE.ops.local_adjust({ id, kind: 'linear', from: [S.w / 2, 0], to: [S.w / 2, S.h * .55], expo: -.6, dehaze: 25, sat: 15 }); } }),
    G('photo-noise', 'photo', 'Clean up a noisy night photo', 'Smooth the grain and the colour blotches.', 1, 2, 'noise reduction denoise grain night low light iso high iso clean smooth',
      [['Select the picture and open <b>Develop</b>.', sec('Develop'), picked('image'), pic],
       ['Raise <b>Denoise</b> until the blotches of colour go and the grain is calm; flat areas smooth first, edges keep theirs.', sec('Develop'), () => (cur()?.p.denoise || 0) > 0, () => LIVE.ops.develop({ id: cur().id, denoise: 55 })],
       ['A little <b>Texture</b> brings fine detail back. Lift Shadows only after denoising, or the noise comes up with them.', sec('Develop')]],
      { demo: async () => { const id = await samplePhoto({ dark: true, name: 'Night.jpg' }); easeIn(id, { denoise: 70, sh: 25, texture: 10 }); } }),

    // ----- design and images -----
    G('image-mode', 'design', 'Image mode', 'Edit a single picture: no timeline, full resolution.', 1, 1, 'photo editing image mode still picture edit',
      [['Open <b>Mode</b> at the top and pick <b>Image</b>.', '#mode', () => document.body.classList.contains('mode-image'), () => setMode('image')],
       ['Import a picture into an empty canvas and it opens at full size.', '#assetUpload'],
       ['Export saves a PNG, JPEG or WebP.', '#export']]),
    G('canvas', 'design', 'Canvas size', 'Social, video and web sizes in one menu.', 1, 1, 'canvas size resolution aspect ratio artboard frame dimensions 1080 4k vertical',
      [['In <b>Composition</b>, open Preset and pick a size.', '#asize'],
       ['<b>Scale content</b> fits what is there into the new frame; Keep size re-centres it. Rotate swaps width and height.', '#aresize']],
      { hl: true }),
    G('align', 'design', 'Align and distribute', 'Line things up perfectly.', 1, 1, 'align centre center distribute spacing layout',
      [['Select a layer: the Align bar in Design lines it up with the canvas. With several, they align to each other.', '#props', null, designTab],
       [k('Alt', 'C') + ' centres on the canvas. Distribute spaces three or more evenly.', '#props']]),
    G('gradient', 'design', 'Gradient backgrounds', 'Rich colour behind everything.', 1, 1, 'gradient background linear radial colour',
      [['Add a rectangle the size of the canvas and send it to the back.', tool('rect'), null, () => { newLayer('rect'); const L = cur();
         Object.assign(L.p, { x: cx(), y: cy(), w: W(), h: H(), radius: 0 }); S.layers.splice(S.layers.indexOf(L), 1); S.layers.unshift(L); refresh(); }],
       ['In Style, set its fill to a linear or radial gradient through up to five colours.', sec('Style'), null, () => { const L = one('rect');
         Object.assign(L.p, { grad: 'linear', fill: '#ff5a36', fill2: '#2f6bff', gradAngle: 135 }); designTab(); }]],
      { demo: () => { const g = add('rect', { x: cx(), y: cy(), w: W(), h: H(), fill: '#ff5a36', grad: 'linear', fill2: '#2f6bff', gradAngle: 135 }, 'Gradient');
        keys(g, 'gradAngle', [[0, 135, 'sineInOut'], [5, 225]]); write('Warm to cool', cx(), cy(), { size: u(130), font: 'Syne', weight: 700, fill: '#faf9f5' }); } }),
    G('colour-vars', 'design', 'Colour constants', 'Name your brand colours and change them everywhere at once.', 2, 2, 'brand colours palette variables swatches design system tokens',
      [['In <b>Composition</b>, Colours, add a named colour like accent.', '#avars'],
       ['Link any fill or stroke to it. Change the constant and every linked colour follows.', '#avars']]),
    G('safe', 'design', 'Safe areas', 'Keep titles away from the edges.', 1, 1, 'safe area title safe action safe margins guides',
      [['Click the safe-areas button over the viewer (' + k("'") + ').', '#guides', null, cmd('Safe areas')]]),
    G('thumbnail', 'design', 'A thumbnail', 'Big words, a strong colour, one picture.', 3, 1, 'thumbnail youtube cover poster bold design',
      [['Pick Image from Mode at the top, and set the canvas to 1280 × 720.', '#mode'],
       ['Big type: three words at most, a heavy font, a stroke or shadow so it reads small.', tool('text')],
       ['One bright colour against one dark. Export PNG.', '#export']],
      { demo: () => { S.bg = '#121110'; add('rect', { x: W() * .78, y: cy(), w: W() * .5, h: H(), fill: '#ff5a36' }, 'Block');
        write('I MADE', W() * .3, cy() - u(120), { size: u(150), font: 'Anton', weight: 400, fill: '#faf9f5' });
        write('THIS', W() * .3, cy() + u(60), { size: u(220), font: 'Anton', weight: 400, fill: '#d7ff3a' });
        ink('draw', { doodle: 'arrow', box: [W() * .62, cy() + u(40), u(220), u(160)], color: 'Chalk', width: 14 }); } }),
    G('social', 'design', 'A social post that moves', 'Square or portrait, one message, a loop.', 3, 1, 'instagram social post square portrait reel story ad',
      [['Pick a social size from Preset.', '#asize'],
       ['Background, one line of type, one shape that moves. Give the shape a Loop preset.', '#props'],
       ['Export with a social preset.', '#export']],
      { demo: () => { S.bg = '#c9c2f0'; const b = add('blob', { x: cx(), y: cy(), w: u(620), h: u(600), fill: '#d97757', wobble: 34, points: 9 }, 'Blob'); keys(b, 'morph', [[0, 0, 'linear'], [5, 30]]);
        const t = write('new drop', cx(), cy(), { size: u(150), font: 'Unbounded', weight: 700, fill: '#faf9f5' }); preset(t, 'Pop in', .2); preset(t, 'Float', 0); } }),
    G('shapes', 'design', 'Every shape', 'Rectangles, ellipses, polygons, stars, arcs and waves.', 1, 1, 'shapes polygon star arc wave pie donut',
      [['The toolbar adds each in the middle of the canvas; right-click the canvas to add one where you clicked.', '.tools'],
       ['Points, Sweep and Radius shape them further in Style.', sec('Style'), null, () => { one('star'); designTab(); }]]),
    G('frames', 'design', 'Frames', 'A box round layers that clips them, like a card or a screen.', 1, 1, 'frame artboard container clip mask box card board screen',
      [['Select two or more layers: Shift-click them, or drag a box round them on the canvas.', '#stage', () => selLayers().length >= 2 || !!cur()?.p.frame, two],
       ['Press ' + k('mod', 'Alt', 'G') + ' (Frame selection). They get a box of their own, and what goes past its edge is clipped.', '#stage',
        () => cur()?.type === 'group' && !!cur().p.frame, () => { if (selLayers().length < 2 && !cur()?.p.frame) two(); frameSelection(); }],
       ['In <b>Frame</b>, set its Fill, Border and Corners. Clip content turns the clipping off and on.', sec('Frame'), null, designTab]],
      { demo: () => { S.bg = '#ece7dd';
        const ids = [['#d97757', -230], ['#6a9bcc', 0], ['#788c5d', 230]].map(([fill, dx], i) => add('rect', { x: cx() + u(dx), y: cy(), w: u(190), h: u(260), radius: u(26), fill }, 'Card ' + (i + 1)));
        const f = LIVE.ops.group_layers({ layers: ids, frame: true, ffill: '#faf9f5', fradius: u(40), pad: u(44) }).id; preset(f, 'Pop in', 0); } }),
    G('auto-layout', 'design', 'Auto layout', 'Rows and columns that space themselves and grow with what is in them.', 2, 1, 'auto layout flex flexbox stack row column wrap gap padding hug spacing responsive list buttons',
      [['Select the layers to line up.', '#stage', () => selLayers().length >= 2 || !!cur()?.p.frame, two],
       ['Press ' + k('Shift', 'A') + ': they line up in a row (a column if they run down) with a gap, inside a frame that hugs them.', '#stage',
        () => !!cur()?.p.frame && (cur().p.layout || 'none') !== 'none', () => { if (selLayers().length < 2 && cur()?.type !== 'group') two(); if (!cur()?.p.frame || (cur().p.layout || 'none') === 'none') autoLayout(); }],
       ['In <b>Frame</b>, change Auto layout (Row, Column, Wrap), Gap, Padding and Align. Make a layer bigger and the frame grows with it.', sec('Frame'), null, designTab],
       ['Gap and Padding have keyframes like anything else: animate the gap and the row opens out.', sec('Frame')]],
      { hl: true, demo: () => { S.bg = '#141413';
        const ids = ['Brief', 'Draft', 'Ship'].map(w => write(w, cx(), cy(), { size: u(84), font: 'Inter', weight: 700, fill: '#faf9f5' }));
        const f = LIVE.ops.group_layers({ layers: ids, layout: 'row', gap: u(12), pad: u(44), ffill: '#d97757', fradius: u(48) }).id;
        keys(f, 'gap', [[0, u(12), 'back'], [1.2, u(90)]]); preset(f, 'Pop in', 0); } }),
    G('components', 'design', 'Components', 'Make it once, use it everywhere: change it and every copy changes.', 2, 2, 'component components instance instances symbol reusable master main override overrides detach design system library button card',
      [['Select a group or frame (or a few layers) and press ' + k('mod', 'Alt', 'K') + ' (Create component). Its row in Layers gets a diamond.', '#stage',
        () => S.layers.some(l => l.comp), () => { if (!cur()) two(); Comp.make(); }],
       ['Press ' + k('mod', 'Alt', 'I') + ' (Make an instance). The copy lands beside it.', '#stage',
        () => S.layers.some(l => l.inst != null), () => { const M = S.layers.find(l => l.comp); if (M) Comp.instance(M); }],
       ['Change the component, say a colour or a word: every instance changes with it. Change something on one instance and that instance keeps it.', '#stage'],
       ['The inspector says what an instance changed. <b>Reset changes</b> matches the component again; <b>Detach</b> (' + k('mod', 'Alt', 'B') + ') makes it a plain group.', '#props']],
      { hl: true, demo: () => { S.bg = '#ece7dd';
        const x0 = cx() - u(300), y0 = cy() - u(20);
        const bg = add('rect', { x: x0, y: y0, w: u(250), h: u(320), radius: u(30), fill: '#faf9f5' }, 'Card');
        const t = write('Basic', x0, y0 - u(70), { size: u(54), font: 'Inter', weight: 700, fill: '#141413' });
        const b = add('rect', { x: x0, y: y0 + u(80), w: u(150), h: u(52), radius: u(26), fill: '#d97757' }, 'Button');
        const m = LIVE.ops.make_component({ layers: [bg, t, b], name: 'Plan card' }).component.id;
        const i1 = LIVE.ops.add_instance({ component: m, x: cx(), y: y0, overrides: { [t]: { text: 'Plus' } } }).id;
        const i2 = LIVE.ops.add_instance({ component: m, x: cx() + u(300), y: y0, overrides: { [t]: { text: 'Pro' } } }).id;
        [m, i1, i2].forEach((id, i) => preset(id, 'Pop in', i * .25));
        const B = S.layers.find(l => l.id === b); B.keys.fill = [{ t: 1.4, v: '#d97757', ease: 'easeInOut' }, { t: 2.2, v: '#6a9bcc' }]; refresh(); } }),
    G('pen', 'design', 'The pen', 'Shapes and curves, point by point.', 2, 2, 'pen tool bezier vector path curve anchor node shape illustration logo icon',
      [['Click the <b>pen</b> in the toolbar (' + k('Shift', 'P') + ').', q('#penTool'), () => Design.pen || S.layers.some(l => l.type === 'path' && /^Pen/.test(l.name)), () => Design.togglePen(true)],
       ['Click to put down corners; press and drag to pull out a curve (Shift keeps lines at 45°). Click the first point to close a shape, or press ' + k('Enter') + ' to leave a line open.', '#stage',
        () => !Design.pen && S.layers.some(l => l.type === 'path' && /^Pen/.test(l.name)), () => { Design.togglePen(false); const P = (x, y) => [cx() + u(x), cy() + u(y)];
          LIVE.ops.pen_path({ points: [P(-300, 80), P(-120, -120), P(60, 60), P(300, -100)], smooth: true, stroke: '#141413', width: u(12) }); }],
       ['In Animate, give it <b>Draw on</b> and it draws itself.', chip('Draw on'), () => S.layers.some(l => l.type === 'path' && l.keys.reveal?.length),
        () => { const L = S.layers.filter(l => l.type === 'path').at(-1); if (!L) return; setSelection([L.id]); applyPreset(L, 'Draw on'); tab = 'anim'; refresh(); }]],
      { demo: () => { S.bg = '#faf9f5'; const P = (x, y) => [cx() + u(x), cy() + u(y)];
        const r = LIVE.ops.pen_path({ points: [P(-380, 60), P(-190, -170), P(0, 20), P(190, -190), P(380, 40)], smooth: true, stroke: '#141413', width: u(14), name: 'Line' });
        preset(r.id, 'Draw on', 0);
        const d = LIVE.ops.pen_path({ points: [P(-90, 230), P(0, 130), P(90, 230), P(0, 330)], closed: true, smooth: true, fill: '#d97757', name: 'Drop' }); preset(d.id, 'Pop in', 1); } }),
    G('edit-points', 'design', 'Edit points', 'Reshape any pen shape or drawn line.', 2, 2, 'edit points nodes anchors handles bezier direct selection reshape vector path',
      [['Double-click a pen shape or a drawn line (or select it and press ' + k('Enter') + ').', '#stage', () => Design.editing != null,
        () => { let L = S.layers.filter(l => l.type === 'path').at(-1); if (!L) { const P = (x, y) => [cx() + u(x), cy() + u(y)];
          LIVE.ops.pen_path({ points: [P(-200, 120), P(0, -160), P(200, 120)], closed: true, fill: '#6a9bcc' }); L = cur(); } Design.editPoints(L); }],
       ['Drag points and handles. Click the line to add a point, ' + k('Alt') + '-click a point to turn a corner into a curve, ' + k('⌫') + ' deletes one, arrows nudge it.', '#stage'],
       ['Press ' + k('Esc') + ' when you are done: the layer\'s box fits round the new line.', '#stage', () => Design.editing == null, () => Design.leaveEdit()]]),
    G('svg-export', 'design', 'SVG export', 'Vectors out, for the web, print or another design tool.', 1, 1, 'svg vector export copy paste web icon logo print',
      [['<b>Export as SVG</b> (' + k('mod', 'Alt', 'E') + ', or search for it with ' + k('mod', 'P') + ') saves the whole canvas.', '#export'],
       ['For a few layers, select them, right-click and choose <b>Export selection as SVG</b>. <b>Copy as SVG</b> (' + k('mod', 'Shift', 'C') + ') puts it on the clipboard to paste elsewhere.', '#stage'],
       ['Shapes, lines, pen shapes, text, gradients and frames stay vectors. Footage, 3D and effects come out as pictures of those layers.', '#stage']]),

    // ----- export -----
    G('export', 'export', 'Export a video', 'MP4, WebM, MOV, GIF or a PNG sequence.', 1, 1, 'export render output mp4 save video download',
      [['Click <b>Export…</b> (' + k('mod', 'E') + ').', '#export', modal, () => document.querySelector('#export').click()],
       ['Pick a preset (YouTube, Shorts, Reels, square…) or set format, frame rate and size yourself.', '#export'],
       ['Video export needs ffmpeg on the computer running Riptide; stills and PNG sequences do not.', '#export']],
      { hl: true }),
    G('export-youtube', 'export', 'For YouTube', '1080p or 4K, the right settings in one pick.', 1, 1, 'youtube upload 1080p 4k h264 settings',
      [['In Export, pick <b>YouTube 1080p</b> or <b>YouTube 4K</b>.', '#export', modal, () => document.querySelector('#export').click()]]),
    G('export-vertical', 'export', 'For Shorts, Reels and TikTok', '9:16, whatever shape your canvas is.', 1, 1, 'vertical 9:16 shorts reels tiktok story portrait',
      [['In Export, pick the 9:16 preset. It frames to 9:16 even from a wide canvas: filled (cropped to the middle) or fitted with bars.', '#export', modal, () => document.querySelector('#export').click()],
       ['Or make a real vertical edit: select a clip, Design, <b>Make a vertical short with this</b>.', '#props']]),
    G('export-gif', 'export', 'A GIF', 'For chats, docs and the web.', 1, 1, 'gif animated loop web small',
      [['In Export, pick GIF (or the small web version for an MP4 that plays like a GIF).', '#export', modal, () => document.querySelector('#export').click()]]),
    G('export-alpha', 'export', 'Transparent video', 'ProRes 4444 or WebM with a clear background.', 1, 2, 'transparent alpha channel prores 4444 overlay webm',
      [['In Export, pick the transparent ProRes 4444 or WebM preset.', '#export', modal, () => document.querySelector('#export').click()]]),
    G('export-image', 'export', 'Stills', 'PNG, JPEG or WebP of the frame.', 1, 1, 'png jpeg webp still image screenshot frame export',
      [['Run <b>Save current frame as PNG</b> from the palette, or Export a still.', '#export', null, cmd('Save current frame as PNG')]]),
    G('export-range', 'export', 'Export part of the timeline', 'Render between two markers.', 1, 2, 'range in out markers part section',
      [['Put markers at the start and end, then choose Between markers in Export.', '#addMarker']]),

    // ----- agents -----
    G('mcp', 'agents', 'Connect an agent', 'Let an agent build and animate with you, live.', 2, 2, 'agent mcp ai assistant automation connect',
      [['Run the server and open the editor. The <b>Live</b> badge turns green when the window is linked.', '#live'],
       ['Point your agent\'s MCP client at <code>http://127.0.0.1:5173/mcp</code>.', '#live'],
       ['Its changes show as they happen and can be undone like yours.', '#undo']],
      { hl: true }),
    G('agent-see', 'agents', 'Agents that check their work', 'Frames and contact sheets so an agent sees the motion.', 1, 3, 'agent see frame contact sheet verify',
      [['Agents call see_frame for one moment and see_frames for a contact sheet over time, so they can look before they say it is done.', '#live']]),
    G('footage', 'agents', 'Free footage', 'Real clips that are free to use, with their credits.', 1, 2, 'stock footage free clips public domain b-roll',
      [['Ask an agent to find footage: it searches clips free for any use and adds one with its credit kept.', '#live']]),

    // ----- shortcuts and speed -----
    G('keys', 'speed', 'Every shortcut on one sheet', 'Press ? to see them all.', 1, 1, 'shortcuts keyboard hotkeys cheat sheet keys',
      [['Press ' + k('?') + ' to open the shortcut sheet.', '#stage', modal, cmd('Keyboard shortcuts')]]),
    G('scrub', 'speed', 'Scrub numbers', 'Drag a label to change its number.', 1, 1, 'scrub drag number input slider',
      [['Drag any property\'s label left or right to change it. Type to set it exactly, arrow keys to step.', sec('Transform'), null, designTab]]),
    G('focus', 'speed', 'Focus mode', 'Hide the panels and just watch.', 1, 1, 'focus fullscreen preview distraction free',
      [['Run Focus mode from the palette, or ' + k('Shift', 'F') + ' for a fullscreen preview.', '#fullscreen', null, cmd('Focus mode')]]),
    G('nudge', 'speed', 'Precise positioning', 'Arrows, Shift and typed numbers.', 1, 1, 'nudge precise position pixel',
      [['Arrow keys move 1 px, with ' + k('Shift') + ' 10 px. Type X and Y in Transform for exact places.', sec('Transform'), null, designTab]]),
    G('playhead', 'speed', 'Move through time fast', 'Jumps, steps and keys.', 1, 1, 'playhead jump navigate time frames keys',
      [[k('Home') + ' and ' + k('End') + ' jump to the ends; ' + k(',') + ' and ' + k('.') + ' step a frame.', '#transport'],
       ['Jump keyframe to keyframe and marker to marker from the palette.', '#transport']]),
    // ----- 3D modeling (Model mode) -----
    G('3d-workspace-basics','model','Understand the 3D workspace','Know what you are editing, how to see it, and what the render actually records.',4,1,'learn 3d beginner workspace viewport model mode scene camera geometry axes units blender basics troubleshooting',
      [['<b>Model</b> mode is a workshop for creating editable objects. <b>Video</b> mode uses a World layer and its Scene Editor to place lights, cameras, characters and props in a shot. <b>Image</b> mode is for stills and design. Open Model to start learning its controls.', '#mode',()=>S.mode==='model',toModel],
       ['The <b>viewport</b> is your working view, not the film camera. Front, Side and Top make measurements easy; 3D lets you orbit. Drag to orbit, right-drag to pan, scroll to zoom, F frames a picked prop. If you lose it, pick its name in the outliner and press F.',q('.sced .mviews')],
       ['X goes across, Y is up, Z is depth. The model toolbar lets you choose mm, cm, m or inches, while Scene Editor positions and physics use metres. A 20 cm object is .20 m, not 20 m. Use Snap to move in exact steps; turn it off for small corrections.',q('.sced .mstrip')],
       ['A prop transform moves the whole object: G (move), R (rotate), S (scale), or the coloured gizmo. The mesh is the actual connected points, edges and faces. In Edit mesh, 1 selects points, 2 edges, 3 faces; outside Edit mesh the number keys change the Model view. Tab/Done returns to whole-object selection.',q('.sced .vp')],
       ['Primitives and sketches can become editable meshes. Imported models may retain their original materials and skeletons; Pose works on supported rigged models. A layer is a timeline item, a world contains 3D props, and a prop is not the same as a layer. Do not expect every 3D model to be automatically rigged.', '#mode'],
       ['Work in order: build silhouette and topology first; then unwrap UVs (coordinates onto a flat picture), check materials, then rig/skin if it bends. Add movement or simulation after the shape is stable. Scene Editor is where you place lights and cameras; Cut to it here selects the actual filming camera.',q('.sced .insp')],
       ['Save .rip to keep editable work. Export GLB for meshes/materials and supported rigs; STL for print geometry; MP4 for the rendered film. Preview is fast raster rendering while Path traced is an optional slower lighting mode. If 3D is blank, check WebGL/hardware acceleration or whether the local Riptide render server is ready.', '#export']]),
    G('model-first', 'model', 'Your first model: a mug', 'Shapes on a grid, typed to size, joined and cut into one solid you can 3D print.', 4, 1, 'model modelling modeling 3d print mug first beginner cad shapes grid solid',
      [['Open <b>Mode</b> at the top and pick <b>Model</b>. You get a grid to build on: each small square is 10 cm.', '#mode', inModel, toModel],
       ['Sizes are typed in the units down here. Pick <b>cm</b> for this mug.', q('.sced .mstrip [data-mo="unit"]'), () => MD()?.unit === 'cm', () => MD().setUnit('cm')],
       ['Click <b>Cylinder</b>. It lands on the grid, standing on the floor. This is the body of the mug, and the green shape shows its size.', mb('add:cylinder'), () => mparts('cylinder').length > 0 || mparts('mesh').length > 0, make('cylinder', null, null, 'Body'),
         { ghost: mug(MUG.body) }],
       ['On the right, turn off <b>Keep proportions</b>, then type its size: W <b>8</b>, H <b>10</b>, D <b>8</b>. Press Return after each.', q('.sced .msize'),
         () => mparts('cylinder').some(P => sized(P, .08, .1, .08)) || mparts('mesh').length > 0,
         doTo(() => mparts('cylinder')[0], P => { MD().dims(P, [.08, .1, .08]); MD().place(P, [0, 0, 0]); }),
         { ghost: mug(MUG.body), check: () => rowsFor(MUG.body, mparts('cylinder')[0]), hint: 'Click the tick box to turn Keep proportions off, so each size can be its own. Type a number, then Return.' }],
       ['Now the handle. Click <b>Ring</b> and type W <b>5</b>, H <b>6</b>, D <b>1.2</b>, then Place X <b>4</b> and Lift <b>2</b>. Half of it sticks out of the side.', mb('add:torus'),
         () => mparts('torus').some(P => { const b = mbox(P); return !!b && near(b.mid[0], .04, .01) && b.size[1] < .09; }) || (mparts('mesh').length > 0 && !mparts('torus', true).length),
         make('torus', [.05, .06, .012], [.04, .02, 0], 'Handle'),
         { ghost: mug(MUG.handle), check: () => rowsFor(MUG.handle, mparts('torus').at(-1)), hint: 'Ring is in the bar up top. Keep proportions off, then W 5, H 6, D 1.2, then X 4 and Lift 2.' }],
       ['Make them one: pick the body, click <b>Join</b>, then click the handle.', mb('join'), () => mparts('mesh').length > 0 && !mparts('torus', true).length,
         () => { const A = mparts('cylinder')[0], B = mparts('torus')[0]; if (A && B) MD().combine('join', A, B); }],
       ['The inside: click <b>Cylinder</b> again and make it W <b>7</b>, H <b>10</b>, D <b>7</b>, X <b>0</b>, Z <b>0</b> and Lift <b>1</b>. It pokes out of the top, so the cut goes all the way through.', mb('add:cylinder'),
         () => mparts('cylinder').some(P => sized(P, .07, .1, .07, .006)) || mparts('cylinder', true).some(P => P.hidden), make('cylinder', [.07, .1, .07], [0, .01, 0], 'Inside'),
         { ghost: mug(MUG.inside), check: () => rowsFor(MUG.inside, mparts('cylinder').at(-1)) }],
       ['Pick the mug, click <b>Cut</b>, then click the inside. It is cut away, and the mug is hollow.', mb('cut'), () => mparts('cylinder', true).some(P => P.hidden) && mparts('mesh').length > 0,
         () => { const A = mparts('mesh')[0], B = mparts('cylinder')[0]; if (A && B) MD().combine('cut', A, B); }],
       ['Look at it from every side: ' + k('1') + ' is the front, ' + k('7') + ' the top and ' + k('0') + ' all round again. Drag to turn it, scroll to zoom.', q('.sced .mviews')],
       ['That is a mug you can print. <b>Export</b>, then <b>STL</b>, saves it in millimetres for your printer.', '#export']]),
    G('model-exact', 'model', 'Exact sizes, units and snapping', 'Type sizes and places in mm, cm, m or inches, and snap moves to steps.', 2, 1, 'model exact size sizes dimensions units mm cm inches snap snapping precise cad measure',
      [['Pick the units you think in. Every size and place is typed and shown in them.', q('.sced .mstrip [data-mo="unit"]'), null, toModel],
       ['<b>Snap</b> makes moves land on steps, like 1 cm, and turns land on 15°. Pick <b>Off</b> to move freely.', q('.sced .mstrip [data-mo="snap"]')],
       ['Click <b>Cube</b>.', mb('add:box'), () => mparts('box').length > 0, make('box')],
       ['Turn off <b>Keep proportions</b> and type W <b>20</b>, H <b>5</b>, D <b>10</b> cm: a slab.', q('.sced .msize'), () => mparts('box').some(P => sized(P, .2, .05, .1)),
         doTo(() => mparts('box').at(-1), P => MD().dims(P, [.2, .05, .1])),
         { ghost: placed('box', [.2, .05, .1]), check: () => { const b = mbox(mparts('box').at(-1)); return b ? [['Size', [.2, .05, .1].every((v, n) => near(b.size[n], v)), `${b.size.map(n1).join(' × ')} ${un()}`, '20 × 5 × 10']] : []; } }],
       ['With <b>Keep proportions</b> on, typing one size changes all three together. The tag over the shape shows its size as it changes.', q('.sced .msize .check')],
       ['<b>Lift</b> is how far its bottom is off the floor. <b>Drop to floor</b> puts it back down and <b>To the middle</b> centres it on the grid.', q('.sced .msize [data-m="floor"]')],
       ['Drag the arrows on the shape. With snap on, it moves in steps and the numbers on the right follow it.', q('.sced .vp')]]),
    G('model-views', 'model', 'Front, side and top views', 'Look straight on to line things up, then all round again.', 1, 1, 'model views front side top orthographic camera orbit numpad frame look',
      [['Click <b>Front</b>. You look straight at it, so edges line up exactly.', q('.sced .mviews [data-mv="front"]'), () => MD()?.view === 'front', () => { toModel(); MD().look('front'); }, { keys: ['1'] }],
       ['<b>Top</b> looks straight down, like a plan. The keys are ' + k('1') + ' front, ' + k('3') + ' side and ' + k('7') + ' top.', q('.sced .mviews [data-mv="top"]'), () => MD()?.view === 'top', () => MD().look('top'), { keys: ['7'] }],
       ['<b>3D</b>, or ' + k('0') + ', goes back all round. Drag to turn the view, right-drag to slide it, scroll to zoom, and ' + k('F') + ' frames what is picked.', q('.sced .mviews [data-mv="persp"]'), () => MD()?.view === 'persp', () => MD().look('persp'), { keys: ['0'] }]]),
    G('model-keys', 'model', 'Model with the keyboard', 'Add, move, copy, turn and look, all from the keys, to the exact centimetre.', 3, 1, 'model keys keyboard shortcuts hotkeys grab move rotate scale typed exact g r s shift d duplicate repeat array nudge cheat sheet',
      [['Click in the view, then press ' + k('⇧', 'A') + ' and pick <b>Cube</b>. Sizes in this guide are in cm.', q('.sced .vp'), () => mparts('box').length > kb.n, make('box', [.2, .2, .2], null, 'Block'),
         { keys: ['Shift+A'], enter: () => { toModel(); MD().setUnit('cm'); kb.n = mparts('box').length; }, hint: 'The keys go to the view once you have clicked in it. ⇧A opens the list of shapes, and Cube is at the top.' }],
       ['Press ' + k('C') + '. The cube jumps to the middle of the grid, where the red and blue lines cross.', q('.sced .vp'),
         () => { const b = mbox(kbP()); return !!b && near(b.mid[0], 0, .005) && near(b.mid[2], 0, .005); }, doTo(kbP, P => MD().place(P, [0, null, 0])),
         { keys: ['C'], enter: () => { kb.id = (MD()?.selected?.type === 'box' ? MD().selected : mparts('box').at(-1))?.id ?? null; }, hint: 'C works on the picked shape. Click the cube to pick it first.',
           check: () => { const b = mbox(kbP()); return b ? [['In the middle', near(b.mid[0], 0, .005) && near(b.mid[2], 0, .005), `X ${n1(b.mid[0])}, Z ${n1(b.mid[2])}`, 'X 0, Z 0']] : []; } }],
       ['Move it exactly: press ' + k('G') + ' ' + k('X') + ' ' + k('3') + k('0') + ' and Return. It slides 30 cm along the red line, into the green shape.', q('.sced .vp'),
         () => { const b = mbox(kbP()); return !!b && near(b.mid[0], kb.x + .3, .003); }, doTo(kbP, P => MD().place(P, [kb.x + .3, null, null])),
         { keys: ['G', 'X', '3', '0', 'Enter'], enter: () => { const b = mbox(kbP()); kb.x = b ? b.mid[0] : 0; }, ghost: () => [kbAt(.3)].filter(Boolean),
           hint: 'G moves, X picks the red line, then type the distance. The tag in the corner shows what you typed. Esc cancels.',
           check: () => { const b = mbox(kbP()); return b ? [['Across', near(b.mid[0], kb.x + .3, .003), `${n1(b.mid[0] - kb.x)} cm`, '30 cm']] : []; } }],
       ['Copy it and move the copy: ' + k('⇧', 'D') + ' ' + k('X') + ' ' + k('3') + k('0') + ' and Return.', q('.sced .vp'), () => boxAt(kb.x + .6),
         () => { toModel(); const b = mbox(kbP()); MD().add('box', { size: b?.size || [.2, .2, .2], at: [kb.x + .6, b?.lift ?? 0, b?.mid[2] ?? 0], name: 'Block' }); },
         { keys: ['Shift+D', 'X', '3', '0', 'Enter'], ghost: () => [kbAt(.6)].filter(Boolean), hint: '⇧D copies the picked shape right on top of itself and starts a move, so the copy follows the keys.',
           check: () => [['A copy 30 cm on', boxAt(kb.x + .6), null, null]] }],
       ['Make a row: ' + k('⇧', 'R') + ' does the last thing again. Press it twice.', q('.sced .vp'), () => boxAt(kb.x + .9) && boxAt(kb.x + 1.2),
         () => { toModel(); const b = mbox(kbP()); for (const dx of [.9, 1.2]) if (!boxAt(kb.x + dx)) MD().add('box', { size: b?.size || [.2, .2, .2], at: [kb.x + dx, b?.lift ?? 0, b?.mid[2] ?? 0], name: 'Block' }); },
         { keys: ['Shift+R', 'Shift+R'], ghost: () => [kbAt(.9), kbAt(1.2)].filter(Boolean).map((x, n) => ({ ...x, state: boxAt(x.at[0]) ? 'done' : n && !boxAt(kb.x + .9) ? 'later' : 'now' })),
           hint: 'If nothing happens, the last copy was made for you: do one ⇧D X 30 Return yourself first.',
           check: () => [['Third block', boxAt(kb.x + .9), null, null], ['Fourth block', boxAt(kb.x + 1.2), null, null]] }],
       ['Turn the picked one: ' + k('R') + ' ' + k('Z') + ' ' + k('4') + k('5') + ' and Return. It tips 45° round the blue line.', q('.sced .vp'),
         () => mparts('box').some(P => near(turnZ(P), 45, .5)), doTo(() => MD().selected || kbP(), P => { const t = (P.turn || [0, 0, 0]).map(Number); t[2] = 45; P.turn = t; }),
         { keys: ['R', 'Z', '4', '5', 'Enter'], hint: 'R turns, Z picks the blue line, then the degrees. A minus sign turns the other way.',
           check: () => { const P = MD()?.selected; return P ? [['Turn round Z', near(turnZ(P), 45, .5), `${Math.round(turnZ(P))}°`, '45°']] : []; } }],
       ['Lift it with ' + k(mod === '⌘' ? '⌥' : 'Alt', '↑') + '. The arrows alone slide it one snap step, and with ' + k('⇧') + ' ten.', q('.sced .vp'),
         () => { const b = mbox(MD()?.selected); return !!b && b.lift > kb.lift + .002; }, doTo(() => MD().selected, P => { const b = mbox(P); MD().place(P, [null, (b?.lift || 0) + .05, null]); }),
         { keys: ['Alt+ArrowUp'], enter: () => { kb.lift = mbox(MD()?.selected)?.lift ?? 0; }, hint: 'Hold Option (Alt on Windows) and tap the up arrow. The step is the Snap size at the top.' }],
       ['Press ' + k('D') + ' to drop it back down to the floor.', q('.sced .vp'),
         () => { const b = mbox(MD()?.selected); return !!b && near(b.lift, 0, .002); }, doTo(() => MD().selected, P => MD().place(P, [null, 0, null])), { keys: ['D'] }],
       ['Look with the keys: ' + k('1') + ' from the front, ' + k('7') + ' from the top, ' + k('0') + ' all round again.', q('.sced .mviews'), null, () => MD().look('persp'), { keys: ['1', '7', '0'] }],
       ['Every key is on one sheet. Press ' + k('?') + ' to open it, and Esc to close it.', q('.sced .vp'), () => !!MD()?.sheet, () => MD().keySheet(true), { keys: ['?'] }]]),
    G('play-table', 'model', 'Build what you see: a table', 'See-through shapes show what to make. Fill each one, one at a time.', 3, 1, 'model challenge game play build table goal ghost practice exercise',
      challenge(TABLE)),
    G('play-snowman', 'model', 'Build what you see: a snowman', 'Spheres stacked and a hat on top, sized and lifted exactly.', 3, 1, 'model challenge game play build snowman spheres goal ghost practice exercise',
      challenge(SNOWMAN)),
    G('play-rocket', 'model', 'Build what you see: a rocket', 'Cylinders, a cone and fins, with a typed turn.', 4, 2, 'model challenge game play build rocket cone fins goal ghost practice exercise',
      challenge(ROCKET)),
    G('model-mirror', 'model', 'Make half, mirror the rest', 'Build one side and get the other free, matched exactly.', 2, 2, 'model mirror symmetry symmetric symmetrical copy duplicate half',
      [['Add a <b>Sphere</b> and type Place X <b>15</b> cm: it sits to the right of the red line.', mb('add:sphere'), () => mparts('sphere').some(P => near(mbox(P)?.mid[0] ?? 0, .15, .02)),
         make('sphere', null, [.15, null, 0]),
         { ghost: () => { const b = mbox(mparts('sphere').at(-1)); return b ? [{ kind: 'sphere', size: b.size, at: [.15, b.lift, 0], state: 'now' }] : []; },
           check: () => { const b = mbox(mparts('sphere').at(-1)); return b ? [['Place X', near(b.mid[0], .15, .02), `${n1(b.mid[0])} ${un()}`, n1(.15)]] : []; } }],
       ['With it picked, click <b>Mirror</b>, then <b>Left to right</b>. A copy lands the same distance on the other side.', mb('mirror'),
         () => { const s = mparts('sphere').map(P => mbox(P)?.mid[0] ?? 0); return s.some(x => x < -.1) && s.some(x => x > .1); },
         () => { const P = mparts('sphere').find(P => (mbox(P)?.mid[0] ?? 0) > .1); if (P) { SceneEd.select(P.id); MD().mirror(0); } },
         { keys: ['M'], ghost: () => { const P = mparts('sphere').find(P => (mbox(P)?.mid[0] ?? 0) > .1), b = mbox(P); return b ? [{ kind: 'sphere', size: b.size, at: [-b.mid[0], b.lift, b.mid[2]], state: 'now' }] : []; } }],
       ['<b>Duplicate</b> (' + k('mod', 'D') + ') puts a copy beside it, and <b>Front to back</b> mirrors across the blue line instead.', mb('dup')]]),
    G('model-combine', 'model', 'Join, cut and overlap', 'New shapes from simple ones: a die from a cube and a ball.', 2, 2, 'model boolean booleans union difference intersection join cut subtract overlap combine csg hole',
      [['Add a <b>Cube</b> 20 cm on each side, then a <b>Sphere</b> 27 cm across, and put the sphere on the cube: the same X and Z, and Lift <b>-3.5</b>.', mb('add:sphere'),
         () => mparts('box').some(a => mparts('sphere').some(b => both(a, b))),
         () => { make('box', [.2, .2, .2], [0, 0, 0], 'Die')(); make('sphere', [.27, .27, .27], [0, -.035, 0], 'Ball')(); },
         { ghost: () => [DIE.cube, DIE.ball].map(g => ({ ...g, state: filled(g) ? 'done' : 'now' })), check: () => [...rowsFor(DIE.cube).slice(0, 1).map(r => ['Cube ' + r[0].toLowerCase(), ...r.slice(1)]), ...rowsFor(DIE.ball).map(r => ['Ball ' + r[0].toLowerCase(), ...r.slice(1)])],
           hint: 'Turn Keep proportions on and type 20 for the cube, 27 for the ball. Then the ball\'s Lift is -3.5: its bottom sits under the floor.' }],
       ['Pick the cube, click <b>Overlap</b>, then click the sphere. Only what is inside both is kept: a die with round corners.', mb('overlap'),
         () => mparts('mesh').length > 0 && mparts('sphere', true).some(P => P.hidden),
         () => { const A = mparts('box').find(a => mparts('sphere').some(b => both(a, b))), B = A && mparts('sphere').find(b => both(A, b)); if (A && B) MD().combine('overlap', A, B); },
         { keys: ['O'], hint: 'O does Overlap too: pick the cube, press O, then click the ball.' }],
       ['<b>Join</b> makes two shapes one, and <b>Cut</b> takes one out of the other, like drilling a hole. What is cut away is hidden, not gone: click its eye in the list on the left to bring it back.', mb('cut')]]),
    G('model-shape', 'model', 'Pull faces and points', 'Pick a face and pull it out, inset it, or bevel its edges.', 3, 2, 'model edit mesh faces face points vertices extrude inset bevel loop cut polygon poly',
      [['Add a <b>Cube</b> and keep it picked.', mb('add:box'), () => !!MD()?.selected && !['group', 'light'].includes(MD().selected.type), make('box')],
       ['Click <b>Edit mesh</b>, or press ' + k('Tab') + '.', mb('edit'), () => !!Mesh.state.editing && !Mesh.state.sculpt, () => { if (!Mesh.state.editing) MD().edit(); }, { keys: ['Tab'] }],
       ['Click the top face to pick it, press ' + k('E') + ' to pull it out, then drag its arrow up.', q('.sced .vp')],
       [k('I') + ' insets a face, ' + k('mod', 'B') + ' bevels it and ' + k('mod', 'R') + ' cuts a loop round the shape. ' + k('1') + ' picks points, ' + k('2') + ' edges, and ' + k('3') + ' faces.', q('.sced .insp')],
       ['Press ' + k('Tab') + ', or click <b>Edit mesh</b> again, when you are done.', mb('edit'), () => !Mesh.state.editing, () => { if (Mesh.state.editing) MD().edit(); }]]),
    G('model-edges', 'model', 'Make an angled housing with edges', 'Choose an edge, shape a mesh, follow a ring and split it without tearing the surface.', 6, 2, 'blender edge selection vertex points faces mesh modelling modeling topology ring boundary split uv midpoint quads hard surface',
      [['Open <b>Mode → Model</b> and add a fresh <b>Cube</b>. We use a new practice shape, not a part from your existing model. A mesh is made of points (corners), edges (straight connections), and faces (surfaces).', mb('add:box'),
        () => mparts('box').some(P => !edgeLesson.before.has(P.id)), make('box', [.24, .14, .18], null, 'Edge study'),
        { enter: () => { toModel(); edgeLesson.before = new Set(mparts().map(P => P.id)); edgeLesson.id = null; }, hint: 'Cube is in Add a shape at the top. The existing parts stay where they are.' }],
       ['Pick the new cube and click <b>Edit mesh</b> or press ' + k('Tab') + '. The visible lines are the cage: the real polygon connections, not a grid drawn on top.', mb('edit'),
        () => !!edgePart() && Mesh.state.editing === edgeLesson.id, () => { const P = edgePart(); if (P && Mesh.state.editing !== P.id) { SceneEd.select(P.id); MD().edit(); } },
        { enter: () => { const candidates = mparts().filter(P => !edgeLesson.before.has(P.id)); edgeLesson.id = candidates.find(P => P.id === MD()?.selected?.id)?.id || candidates.at(-1)?.id || null; } }],
       ['Click <b>Edges 2</b> or press ' + k('2') + '. Points 1 moves individual corners; Edges 2 moves their connected pairs; Faces 3 moves a whole polygon. The inspector counts all three.', edgeButtons('edge'), () => Mesh.state.editing === edgeLesson.id && Mesh.state.mode === 'edge', edgeClick('edge')],
       ['Click just inside the top front edge. Its orange line and midpoint show the pick. Hold <b>Shift</b> to add or remove another, A selects all, and Esc clears the selection. For this study leave exactly one edge orange.', q('.sced .vp'), () => Mesh.state.mode === 'edge' && Mesh.state.sel.size === 1,
        () => { const P = edgePart(); if (P?.mesh) Mesh.selectEdges(P, [edgeSeed(P.mesh)]); }, { hint: 'Orbit to see the top and front. Click near the perimeter of the visible face, not its middle.' }],
       ['Use the <b>Move</b> gizmo (G), and pull its vertical arrow up about 5 cm. Both ends of the edge move together; the other points stay where they were. This makes a sloped top instead of scaling the whole box.', q('.sced .vp'),
        () => Math.abs(pickedY() - edgeLesson.y) >= .025, () => { const P = edgePart(); if (P?.mesh && Mesh.state.sel.size) { P.mesh = Mesh.moveEdges(P.mesh, [...Mesh.state.sel], [0, .05, 0]).mesh; Mesh.changed(P); } },
        { enter: () => { edgeLesson.y = pickedY(); }, check: () => [['Edge height changed', Math.abs(pickedY() - edgeLesson.y) >= .025, `${Math.round((pickedY() - edgeLesson.y) * 100)} cm`, 'at least 3 cm']] }],
       ['Click <b>Edge ring</b>. It follows opposite edges through four-sided faces (quads). It stops at triangles, larger polygons or tricky junctions instead of guessing. An edge ring is not the same as a chain of edges sharing endpoints.', edgeButtons('ring-edge'), () => Mesh.state.mode === 'edge' && Mesh.state.sel.size > 1, edgeClick('ring-edge')],
       ['Click <b>Split edges</b>. Each selected edge now has a real midpoint inserted into every neighbouring face, so both sides stay connected. The faces may become larger polygons; no face is deleted. The point count increases.', edgeButtons('split-edge'),
        () => !!edgePart()?.mesh && edgePart().mesh.v.length / 3 > edgeLesson.points, edgeClick('split-edge'),
        { enter: () => { edgeLesson.points = (edgePart()?.mesh?.v.length || 0) / 3; }, check: () => [['New mesh points', (edgePart()?.mesh?.v.length || 0) / 3 > edgeLesson.points, (edgePart()?.mesh?.v.length || 0) / 3, `more than ${edgeLesson.points}`]] }],
       ['<b>Boundary</b> is for a surface with an open rim, such as a sheet. Select an open edge first; it follows your connected rim until a branch. A solid cube has no open edge. Existing UV picture corners follow the split. If you have shape keys, split is locked to preserve their point indices.', edgeButtons('boundary-edge')],
       ['Press Tab or click <b>Done</b>. Save as a project to keep the editable mesh; use Put in my video to light it in a scene, or Export for your chosen model format. Try Undo and redo on the practice model to see the real change.', edgeButtons('done'), () => !Mesh.state.editing, () => { if (Mesh.state.editing) MD().edit(); }]],
      { demo: edgeDemo, hl: true }),
    G('model-uv-layout', 'model', 'Unwrap and arrange UV islands', 'Cut a two-panel practice surface, lay it flat, arrange the pieces and inspect a checker picture.', 8, 2, 'blender model uv unwrap texture mapping seam island pack rotate checker layout texcoord glb material',
      [['A UV map tells the renderer where each corner of a 3D face lands on a flat picture. Like a sewing pattern, a seam cuts the surface into flat pieces. Click <b>Do it for me</b> for a fresh two-quad practice card beside your existing shapes.', mb('add:box'),
        ()=>!!uvPart(), addUVPractice, {enter:()=>{toModel();uvLesson.before=new Set(mparts().map(P=>P.id));uvLesson.id=null;}}],
       ['Enter <b>Edit mesh → Edges 2</b>. The practice card has two adjacent faces; select its middle vertical edge. An orange edge is selected; a red edge is a marked seam.', edgeButtons('edge'),
        ()=>Mesh.state.editing===uvLesson.id&&Mesh.state.mode==='edge'&&Mesh.state.sel.has('1,4'), ()=>{const P=uvPart();if(P){SceneEd.select(P.id);if(Mesh.state.editing!==P.id)Mesh.startEdit(P,'edge');Mesh.selectEdges(P,['1,4']);}}],
       ['In the inspector, open <b>UV Layout</b>. Choose <b>Mark seam</b>. The mark is stored on the shared edge; it changes the next unwrap, not any existing texture coordinates. Unmark removes that instruction.', uvBtn('mark'),
        ()=>uvPart()?.mesh?.uvSeams?.includes('1,4'), ()=>{if(!q('.sced .uvlayout')())uvBtn('toggle')()?.click();uvBtn('mark')()?.click();}],
       ['Click <b>Unwrap</b>. The two flat faces are now two islands, since the centre seam separates them. The map is the entire 0–1 texture square. Other surfaces get extra cuts where their dominant projection changes; this is a practical planar unwrap, not a perfect conformal solver.', uvBtn('unwrap'),
        ()=>!!uvPart()?.mesh?.uvManual&&UVLayout.islands(uvPart().mesh).items.length===2, uvClick('unwrap'), {check:()=>[['Two separate islands',!!uvPart()?.mesh?.uvManual&&UVLayout.islands(uvPart().mesh).items.length===2,uvPart()?.mesh?.uvManual?UVLayout.islands(uvPart().mesh).items.length:0,'2']]}],
       ['Click the second island on the map or choose it in <b>Island</b>. Set U offset to .10, scale to .8, Turn to 90°, then <b>Apply transform</b>. The island moves right, shrinks uniformly and turns about its own centre. The real 3D points do not move.', q('.sced .uv-map'),
        ()=>!!uvPart()&&UVLayout.revision(uvPart().mesh)!==uvLesson.rev, ()=>{const sel=q('.sced [data-uv-select]')();if(sel){sel.value='1';sel.dispatchEvent(new Event('change',{bubbles:true}));}const x=k=>q(`.sced [data-uv-d="${k}"]`)();x('u').value='.10';x('scale').value='.8';x('angle').value='90';uvBtn('transform')()?.click();}, {enter:()=>{uvLesson.rev=UVLayout.revision(uvPart().mesh);}}],
       ['Click <b>Pack islands</b> to arrange their bounding boxes inside the square with padding, keeping relative sizes and rotations. Overlapping bounds are conservative warnings, and a folded mesh may still have internal projection overlaps. Inspect the stretch estimate; it is not proof of an undistorted surface.', uvBtn('pack'),
        ()=>!!uvPart()&&UVLayout.revision(uvPart().mesh)!==uvLesson.rev&&UVLayout.feedback(uvPart().mesh).outside===0&&UVLayout.feedback(uvPart().mesh).overlapping_bounds===0,uvClick('pack'),{enter:()=>{uvLesson.rev=UVLayout.revision(uvPart().mesh);}}],
       ['Click <b>Use checker picture</b> and confirm. This creates and assigns a real numbered checker texture on the practice shape. Square, similarly sized cells are a useful visual check; a rotated island turns its numbers. Undo restores the previous picture. Existing pictures are kept in Assets.',uvBtn('checker'),()=>!!uvPart()?.tex,()=>{const P=uvPart();if(P&&!P.tex)UVLayout.checker(P).catch(e=>status(e.message));}],
       ['Finish modelling before unwrapping or painting. Manual UVs and marked seams are protected against operations that destroy face topology. Shared edge splits interpolate each side independently; point moves keep the map. Clear seams & layout is an explicit destructive choice and Undo restores it.',q('.sced .uvlayout')],
       ['Click <b>Done</b> in Edit mesh or press Tab. Save the .rip for editable seam marks, layout and picture. Export <b>GLB</b> to carry the mapped surface and texture into a game engine or another 3D app. Other formats do not all carry UVs and textures.',edgeButtons('done'),()=>!Mesh.state.editing,()=>{if(Mesh.state.editing)Mesh.stopEdit();}]],
      {demo:uvDemo,hl:true}),
    G('model-armature','model','Build and pose a custom armature','Create parented joints, bind the cage, adjust weights and animate a bending practice model.',9,2,'blender custom armature skeleton bones rig skin weights vertex joints pose keyframe export glb',
      [['An armature is a set of joints, and skin weights decide how much each joint moves every mesh point. Click <b>Do it for me</b> to add a new three-section practice mesh beside your work. Existing characters stay untouched.',mb('add:box'),()=>!!rigPart(),newRigStudy,{enter:()=>{toModel();rigLesson.id=null;}}],
       ['In its inspector open <b>Armature → Create armature</b>. The Root dot is at the bottom centre. It is the parent of the remaining joints; each child inherits its parent’s movement.',rigBtn('create'),()=>!!rigPart()?.armature,()=>{if(!q('.sced .rig-layout')()&&!rigBtn('create')())rigBtn('toggle')()?.click();rigBtn('create')()?.click();}],
       ['Click <b>+ Add child</b>, call it Bend, set its rest offset to X 0, Y .20, Z 0 metres, and Apply rest joint. This offset is measured from Root, in its local axes. Rest turn sets the orientation before posing, not a pose itself. A parent must be an earlier joint; a leaf is safe to remove before binding.',rigBtn('add_joint'),()=>rigPart()?.armature?.joints.some(j=>j.name==='Bend'&&Math.abs(j.at[1]-.2)<.005),()=>{const P=rigPart();if(!P)return;if(P.armature.joints.length===1)rigBtn('add_joint')()?.click();const fld=k=>q(`.sced [data-rig-field="${k}"]`)();fld('name').value='Bend';fld('at0').value='0';fld('at1').value='.2';fld('at2').value='0';rigBtn('apply_joint')()?.click();}],
       ['Click <b>Bind skin</b>. Each cage point receives up to four proximity weights which add to 1. These are a starting point, not automatic anatomy. Topology and rest joints are protected while bound so the weights cannot become detached from their point indices.',rigBtn('bind'),()=>!!rigPart()?.armature?.weights,rigClick('bind')],
       ['Click <b>Edit point weights</b>. This shows the undeformed rest cage, not the currently posed surface. In Points mode pick the top four corners (Shift adds or removes). They will belong completely to Bend.',rigBtn('select_points'),()=>Mesh.state.editing===rigLesson.id&&Mesh.state.mode==='vertex'&&Mesh.state.sel.size===4&&[8,9,10,11].every(i=>Mesh.state.sel.has(i)),()=>{const P=rigPart();if(!P)return;rigBtn('select_points')()?.click();Mesh.selectVertices(P,[8,9,10,11]);}],
       ['Choose Bend in the armature’s Joint list, set New weight to 1, then <b>Assign to picked points</b>. The displayed average changes. Other joint weights are normalized automatically; the cage geometry and UV coordinates do not change.',rigBtn('set_weight'),()=>[8,9,10,11].every(i=>rigPart()?.armature?.weights?.[i]?.some(([id,w])=>id==='j2'&&w===1)),()=>{const f=q('.sced [data-rig-select]')();f.value='j2';f.dispatchEvent(new Event('change',{bubbles:true}));q('.sced [data-rig-field="weight"]')().value='1';rigBtn('set_weight')()?.click();}],
       ['Click Done selecting points. In <b>Pose → Pose joints</b>, pick Bend and turn its local Z ring, or enter 60° under Turn Z. The top follows the child; the lower part remains nearer Root. You are deforming the skin, not rotating the whole prop.',poseBtn('bones'),()=>!Mesh.state.editing&&Math.abs((rigPart()?.pose?.Bend||[])[2]||0)>=45,()=>{if(Mesh.state.editing===rigLesson.id)Mesh.stopEdit();SceneEd.redraw();setTimeout(()=>{if(!Pose.state.on)poseBtn('bones')()?.click();const b=q('.sced [data-posebone]')();if(b){b.value='Bend';b.dispatchEvent(new Event('change',{bubbles:true}));const z=q('.sced [data-poseaxis="2"]')();if(z){z.value='60';z.dispatchEvent(new Event('change',{bubbles:true}));}else Armature.modify(rigPart(),'pose',{joint:'j2',turn:[0,0,60]});}else Armature.modify(rigPart(),'pose',{joint:'j2',turn:[0,0,60]});},300);}],
       ['Click <b>Key this pose</b>. In Edit scene, scrub the timeline, turn a joint again and key a different pose. Between keys the rotation eases through the actual skeleton. Use Rest to reset a pose. Custom rigs have no guessed humanoid presets; named joints can be turned independently. The Reach target lesson explains two-link inverse kinematics.',poseBtn('key'),()=>!!rigPart()?.poseKeys?.length,()=>{if(poseBtn('key')())poseBtn('key')().click();else Armature.modify(rigPart(),'key_pose',{time:0});}],
       ['Save .rip for the editable skeleton, weights, UVs and keys. <b>GLB</b> exports real bones, inverse bind matrices and weights (and sampled custom pose-key animation when there are multiple keys). Other formats may export only geometry. Unbind or Remove armature deliberately discards weights/poses; Undo restores them. Shape keys and live topology modifiers should be completed separately before building a custom rig.',q('.sced .rig-layout')]],{demo:rigDemo,hl:true}),
    G('model-reach','model','Move a custom rig to a target (IK)','Reach for a point with a two-link skeleton and key the result.',6,2,'inverse kinematics ik reach target pole bend wrist hand leg foot custom rig pose animation',
      [['Start on a separate practice mesh. Build an armature with three consecutive joints, for example Shoulder → Elbow → Wrist. Each child needs a nonzero offset in its parent’s axes. Bind the skin. Assign weights before posing; the same cage and UVs remain editable.',q('.sced .rig-layout')],
       ['Open Armature and select the last joint (Wrist or Tip) in Joint. The two parents are the links being solved; a root or its direct child does not have a valid two-link chain. Finish any point-weight editing first.',q('.sced [data-rig-select]')],
       ['Reach target starts with the tip’s current mesh-local position in metres. Enter the point you want it to touch. X is across, Y up, Z depth, relative to the mesh origin, not the world camera. Click <b>Reach target</b>. The solver turns the two parent joints but does not change their rest lengths, or turn the tip independently.',rigBtn('reach')],
       ['Turn on <b>Guide bend</b> and set a point to the side where the elbow or knee should bend. For instance, positive Z bends toward the model’s front. Click Reach again. A point too far away stretches only to the maximum reach and reports the remaining distance; a tight fold is bounded by the difference in link lengths.',q('.sced [data-rig-field="usepole"]')],
       ['Scrub to another moment. Set a different target and click <b>Key reach here</b>. This bakes the solution into ordinary pose rotations at that time. Between keys the joints interpolate smoothly; they do not remain attached to a moving target. Use later keys where precise contact matters.',rigBtn('key_reach')],
       ['Watch the demo to see a real mesh bend through three distinct poses. Save the .rip to preserve the editable skin, joints, UVs and pose keys. GLB exports these as ordinary skeletal animation. This is a two-link pose solver, not persistent IK constraints, foot locks, limits, or a full-body solver.',q('.sced .rig-layout')]],{demo:reachDemo,hl:true}),
    G('learn-3d-capstone','three','Capstone: from cage to filmed object','Build a small bending signal, unwrap it, light it, key its pose, and review the actual filming camera.',12,2,'learn 3d capstone beginner workflow model mesh topology uv texture armature rig pose filming camera light render glb video shot practice',
      [['Before you begin, save your work and use a separate practice .rip if you want to export this alone. The assisted lesson adds only a fresh World layer, never removes or changes an existing project layer. In Video mode, add <b>World → Studio</b>, then open Edit scene. The optional Watch the demo is a separate sandbox.', '#add3d',()=>{const L=lsWorld();return !!L&&SceneEd.open_&&SceneEd.layer?.id===L.id;},lsNewWorld,{enter:()=>{learnStudy.before=new Set(S.layers.map(L=>L.id));learnStudy.layer=learnStudy.part=null;learnStudy.end=0;},hint:'The cube/Add 3D button opens Worlds; select Studio. Select the new World, not an existing scene.'}],
       ['In your practice world, + Add a <b>Cube</b> and Make editable. Try a slender box with loop cuts as in Pull faces and points, or use Do it for me for the provided three-section cage. Give it a descriptive name. It is a real connected mesh, not a flat picture of a model.',q('.sced [data-act="add"]'),()=>!!lsPart(),lsNewCage,{hint:'Do it for me prepares a small closed mesh with three cross-sections, ideal for testing a bend. The shape is .4 m tall.'}],
       ['Choose Edit mesh → <b>Edges 2</b>, then pick a real polygon edge. The cage lines are actual connections; render triangles are not extra cage edges. Check the point/edge/face counts. When you need more topology, do it before skin binding; no topology change is required in this practice cage.',q('.sced [data-mesh="edge"]'),()=>Mesh.state.editing===lsPart()?.id&&Mesh.state.mode==='edge'&&Mesh.state.sel.size>0,lsTopology],
       ['Open <b>UV Layout</b>, Mark seam on the chosen edge and Unwrap. The coordinates stay per face corner; the same cage point can have different picture coordinates across a seam. Inspect the map: islands should fit inside the square with padding. Optionally assign the numbered checker picture to spot stretching, then Undo the checker if you prefer a plain finish. Click Done to finish editing.',q('.sced [data-uv="unwrap"]'),()=>{const P=lsPart();if(!P?.mesh?.uvManual||!UVLayout.uvValid(P.mesh))return false;const f=UVLayout.feedback(P.mesh);return f.outside===0&&f.overlapping_bounds===0;},lsUv,{hint:'If an island spills out, Pack islands. Overlap/stretch are conservative estimates; the planar unwrap may require more seams.'}],
       ['Select the whole practice mesh. Set Finish to <b>Satin</b> and use the Surface sliders: try Roughness .30, Metallic .35, Clear coat .25. Colour is not lighting and a UV map is not a material. Roughness changes reflection spread; metallic changes how the surface reflects. A checker picture may temporarily replace the plain colour but the material remains editable.',q('.sced [data-k="roughness"]'),()=>{const P=lsPart();return P?.finish==='satin'&&Math.abs((+P.roughness||0)-.3)<.04;},lsSurface],
       ['Open <b>Armature</b>, Create armature, Add child named Bend at parent-local Y .20 m and Bind skin. The bottom joint is the root, the child rotates from its own rest offset. Weights add to 1 per cage point and stay attached to point indices. Do not apply topology-changing modifiers after binding; use Edit point weights to correct an influence.',q('.sced [data-rig="bind"]'),()=>!!lsPart()?.armature?.weights&&lsPart().armature.joints.length>=2,lsRig],
       ['In Pose joints, choose Bend and key the rest pose at the start. Move the playhead near two seconds (or the middle of a shorter shot), turn Bend around its local Z axis, then <b>Key pose here</b>. Scrub to the midpoint: it should ease between both poses, not simply jump. If a joint dot is awkward to pick, use the named Joint menu instead.',q('.sced [data-pose="key"]'),()=>{const P=lsPart();return (P?.poseKeys?.length||0)>=2&&P.poseKeys.some(k=>Object.values(k.pose).some(v=>Array.isArray(v)&&v.some(a=>Math.abs(a)>20)));},lsKeys],
       ['In Edit scene add a <b>Soft light: Softbox</b>. Aim it at your model from above and to the side. Try a fill or a strip on the other side to show the silhouette, controlling Power and size. If the material looks flat, move or aim the light instead of blindly adding more metallic or bloom.',q('.sced [data-act="add"]'),lsLight,lsLights],
       ['Add a Camera. Set its position facing the signal, choose the signal in Looks at, and start with a 40 mm lens. Move the timeline to the beginning and click <b>Cut to it here</b> so the film uses this camera. Orbiting the working view does not change the filmed shot.',q('.sced [data-shot="cut"]'),()=>!!lsCamera(),lsCam],
       ['Select the camera and choose <b>Look through it</b>. Play or scrub to the keyed bend. Confirm the surface bends, highlights follow the geometry, and the framing still includes the model. Preview is the fast working render; for an optional final path-traced pass, leave Scene Editor, choose Path traced under the World Render options and start with moderate Samples. It can take longer and requires capable WebGL or a supported rendering server.',q('.sced [data-shot="look"]'),()=>SceneEd.layer?.id===lsWorld()?.id&&SceneEd.api.view==='film'&&time>0,lsReview],
       ['Final check: editable cage, packed UVs, a bound armature, at least two distinct pose keys, at least one soft light, and a camera cut. Leave Edit scene and save the .rip to keep this project editable. In a separate practice project, Export → MP4 gives the finished video; choose a short 720p preview first. For a reusable 3D asset, build it in Model mode and use Export → GLB before Put in my video; GLB can carry UVs, supported skin weights and sampled custom pose animation. This capstone world is a filmed scene, not the Model workshop. STL is print geometry, not a texture or animation file. A video export is not a replacement for the original .rip.', '#export',null,null,{check:()=>{const P=lsPart(),L=lsWorld();return [['Practice world',!!L],['Editable mesh',!!P],['Packed UVs',!!P?.mesh?.uvManual&&UVLayout.uvValid(P.mesh)&&UVLayout.feedback(P.mesh).outside===0],['Bound custom armature',!!P?.armature?.weights],['Pose keys',(P?.poseKeys?.length||0)>=2,P?.poseKeys?.length||0,'2 or more'],['Soft light',!!lsLight()],['Camera cut',!!lsCamera()]];}}]],{demo:lsDemo,hl:true,tip:'If something goes wrong, inspect in this order: is the world or part selected, are you in rest editing or Pose, are you looking through the filming camera, is the playhead at a keyed time, and are you previewing or exporting? Undo one change rather than rebuilding the whole scene.'}),
    G('model-sculpt', 'model', 'Sculpt a rock', 'Push and pull a shape like clay.', 3, 2, 'model sculpt sculpting clay brush brushes organic rock smooth inflate grab flatten',
      [['Add a <b>Sphere</b> and keep it picked.', mb('add:sphere'), () => !!MD()?.selected && ['sphere', 'mesh'].includes(MD().selected.type), make('sphere', [.3, .22, .26], null, 'Rock')],
       ['Click <b>Sculpt</b>.', mb('sculpt'), () => !!Mesh.state.sculpt, () => { if (!Mesh.state.sculpt) MD().sculpt(); }],
       ['Click <b>Add detail</b> on the right once or twice, so the brush has more to push.', q('.sced .insp [data-mesh="subdivide"]')],
       ['Drag on it to push it out, and hold ' + k('mod') + ' to press in. ' + k('[') + ' and ' + k(']') + ' size the brush, and the brushes on the right smooth, grab, inflate and flatten.', q('.sced .vp')],
       ['Click <b>Sculpt</b> again when it looks like a rock.', mb('sculpt'), () => !Mesh.state.sculpt, () => { if (Mesh.state.sculpt) MD().sculpt(); }]]),
    G('model-sketch', 'model', 'Sketch and pull', 'Draw a shape on the floor or on a face, then pull it into a solid.', 2, 2, 'model sketch sketching extrude push pull draw profile 2d to 3d revolve hole',
      [['Click <b>Rectangle</b> under Sketch and pull.', q('.sced .mbar [data-sk="rect"]'), () => Sketch?.state?.tool === 'rect' || mparts('sketch').length > 0, () => { toModel(); if (Sketch.state.tool !== 'rect') Sketch.setTool('rect'); }],
       ['Drag on the grid to draw it. Its size shows as you draw.', q('.sced .vp'), () => mparts('sketch').length > 0, sketchOne],
       ['Pull the orange arrow up to make it solid. On the right you can type its depth exactly, or <b>Revolve</b> it into a turned shape.', q('.sced .vp'),
         () => mparts('sketch').some(P => Math.abs(+P.depth || 0) > .001), doTo(() => mparts('sketch').at(-1), P => { P.depth = .1; })],
       ['<b>Push and pull</b> drags any face in or out. Draw a circle on a face and push it in, and it cuts a hole.', q('.sced .mbar [data-sk="push"]')]]),
    G('model-print', 'model', 'Get it ready to 3D print', 'What prints well, and a file your printer\'s slicer opens.', 2, 1, 'model 3d print printing printer stl slicer export mm millimetres millimeters',
      [['Printers work in mm, so pick <b>mm</b> in Units to see its size as the slicer will.', q('.sced .mstrip [data-mo="unit"]'), () => MD()?.unit === 'mm', () => { toModel(); MD().setUnit('mm'); }],
       ['Stand it flat on the floor: pick it and click <b>Drop to floor</b>. A flat bottom prints without supports.', q('.sced .msize [data-m="floor"]')],
       ['Keep walls at least 2 mm thick, and <b>Join</b> parts that touch, so it prints as one piece.', mb('join')],
       ['Click <b>Export</b>, then <b>STL</b>. It saves in millimetres with Z up, the way slicers expect.', '#export']]),
    G('model-band', 'model', 'A watch band that fits a wrist', 'Made to a scan or a girth, then printed flat.', 3, 1, 'watch band strap wrist scan girth fit bracelet lug print soft tpu',
      [['Click <b>Precise parts</b>, then <b>Watch band</b>. With a scanned arm on the grid it goes round that; without one, round a girth you type.', mb('part'), () => (S.model?.p.objects || []).some(P => P.type === 'band'), () => { toModel(); Band.make(); }],
       ['Pick your watch, how it closes and what its ends are, on the right. Room is the air between it and the skin.', q('.sced .insp [data-bandk="watch"]')],
       ['Turn on <b>Stripes</b> and look round it: lines that run on unbroken mean a surface with no bump or crease.', q('.sced .insp [data-band="stripes"]')],
       ['<b>Try an end first</b> saves one short end, to test in the watch. Then <b>Save 3MF</b> for the whole band, laid flat.', q('.sced .insp [data-band="end"]')]]),
    G('model-video', 'model', 'Put your model in a video', 'Light it, film it and animate it in a 3D world.', 1, 1, 'model video film animate scene world use place',
      [['Click <b>Put in my video</b>. You go back to Video, with your model in a 3D world as one group.', q('.sced .mstrip [data-m="video"]'),
         () => !inModel() && S.layers.some(L => L.type === 'world' && (L.p.objects || []).some(P => P.name === 'Model')), () => { toModel(); MD().toVideo(); }],
       ['Edit the scene to place it, light it and add a camera. Your model stays in Model mode, ready to change any time.', '#stage']]),
  ];

  // a path: guides in order, towards one finished thing
  const PATHS = [
    { id: 'first', t: 'Your first animation', d: 'From a blank canvas to a finished, exported clip.', g: ['tour', 'add-shape', 'keyframes', 'easing', 'presets', 'export'] },
    { id: 'learn-3d', t: 'Learn 3D', d: 'A start-to-finish curriculum: learn the workshop, build a mesh, unwrap and rig it, direct a scene, animate and render your own shot. Each chapter uses real Riptide controls.',
      g: ['3d-workspace-basics','model-views','model-exact','play-table','model-first','model-shape','model-edges','model-sketch','model-sculpt','model-uv-layout','materials3d','model-armature','model-reach','figure','world','scene-editor','model-video','softlights','lens','shots','keyframes','easing','3d-rigid-bodies','cloth-motion','ragdoll','3d-emitters','pathtrace','glb-out','export','learn-3d-capstone'],
      chapters: [['1 · Get comfortable in 3D','Learn the working view, units and the difference between a prop and its mesh.',4],['2 · Build geometry','Practise primitives, boolean construction, real polygons, edge editing, sketches and sculpting.',5],['3 · Surfaces and rigs','Unwrap before texture/skin, then use materials and supported custom or humanoid joints.',5],['4 · Stage a world','Move from the workshop to a filmed scene with soft lights, cameras and cuts.',6],['5 · Make it move','Learn keyframes, rigid bodies, fabric, ragdoll and deterministic 3D effects.',6],['6 · Finish the shot','Choose a render mode and export format, then complete the checked capstone.',4]] },
    { id: 'intro', t: 'A YouTube intro', d: 'A title that lands on the music.', g: ['title', 'kinetic', 'presets', 'audio-in', 'beats', 'transitions', 'export-youtube'] },
    { id: 'talking', t: 'Edit a talking-head video', d: 'Cut the pauses, tidy the sound, add a name strap.', g: ['video-in', 'pauses', 'trim', 'clean-voice', 'lower-third', 'audio-in', 'duck', 'loudness', 'export-youtube'] },
    { id: 'voice', t: 'Clean up a voice recording', d: 'A podcast or voice-over that sounds finished, in the order audio editors work.', g: ['audio-in', 'clean-voice', 'noise-hum', 'eq-voice', 'level-deess', 'music-bed', 'duck', 'loudness', 'export'] },
    { id: 'grade', t: 'Grade your footage', d: 'From flat to finished, the order colourists use.', g: ['scopes', 'exposure', 'balance', 'wheels', 'curves', 'skin', 'luts', 'looks', 'adjust-layer', 'vignette'] },
    { id: 'product', t: 'A 3D product shot', d: 'Studio, product, label, light, a turn and a camera move.', g: ['studio', 'products3d', 'foldphone', 'materials3d', 'softlights', 'plinths', 'productcam', 'luxury3d', 'reveal', 'model', 'pathtrace', 'export'] },
    { id: 'inkline', t: 'An Inkline explainer', d: 'Hand-drawn ideas that draw themselves on.', g: ['ink-tour', 'ink-setting', 'ink-doodle', 'ink-mark', 'ink-network', 'ink-write', 'ink-erase', 'ink-grow'] },
    { id: 'social', t: 'A social post that moves', d: 'Square or vertical, made to stop the scroll.', g: ['canvas', 'gradient', 'title', 'presets', 'social', 'export-vertical'] },
    { id: 'comedy', t: 'A 3D comedy sketch', d: 'Low-poly characters, deadpan lines, one colour kept, pop captions.', g: ['sketch3d', 'mannequin', 'shots', 'keep-colour', 'captions-pop', 'export-vertical'] },
    { id: 'cartoon', t: 'A cartoon short', d: 'Characters acting in a world, cut between cameras.', g: ['character', 'scene-editor', 'shots', 'filmlook', 'follow-cam', 'export'] },
    { id: 'music', t: 'A music video on the beat', d: 'Everything moving with the song.', g: ['audio-in', 'beats', 'performance-sheet', 'beat-montage', 'beat-cameras', 'beat-hits', 'follow', 'stems', 'export'] },
    { id: 'photo', t: 'Edit a photo', d: 'From a flat picture to a finished one, in the order photographers use.', g: ['image-mode', 'photo-crop', 'photo-auto', 'photo-light', 'photo-heal', 'photo-mixer', 'photo-sky', 'photo-brush', 'export-image'] },
    { id: 'design', t: 'Design a thumbnail or poster', d: 'A still that reads at a glance.', g: ['image-mode', 'canvas', 'align', 'gradient', 'colour-vars', 'thumbnail', 'export-image'] },
    { id: 'ui', t: 'Design a card or a screen', d: 'Frames, auto layout, components and the pen, out as SVG.', g: ['canvas', 'frames', 'auto-layout', 'components', 'pen', 'edit-points', 'colour-vars', 'svg-export'] },
    { id: 'world', t: 'Build a 3D world', d: 'A place, props, light and weather, filmed.', g: ['world', 'scene-editor', 'sketch', 'mesh', 'weather', 'cloth-motion', 'lens', 'shots'] },
    { id: 'model', t: 'Model in 3D', d: 'From a first shape to a 3D print or a video, in plain steps.', g: ['model-first', 'model-exact', 'model-views', 'model-keys', 'model-mirror', 'model-combine', 'model-shape', 'model-edges', 'model-uv-layout', 'model-armature', 'model-reach', 'model-sculpt', 'model-sketch', 'model-print', 'model-video'] },
    { id: 'model-play', t: 'Build what you see', d: 'See-through goals to fill: a table, a snowman and a rocket. Three stars each, with no help.', g: ['play-table', 'play-snowman', 'play-rocket'] },
  ];

  // short, proven ways to work faster, shown on the library's front page
  const TIPS = [
    [mod + ' P', 'Search every command by name instead of hunting for it.'],
    ['Middle-drag', 'Drag out a copy of a layer, a bar or a key, leaving the original.'],
    ['Playhead first', 'Move the playhead, then change the value: that is a keyframe.'],
    ['Remove pauses', 'Take the silences out of talking footage before anything else.'],
    ['Ease out', 'Entrances that start fast and settle look confident.'],
    ['Scopes', 'Grade by the waveform, not by your screen\'s brightness.'],
    ['D', 'The ink pad: draw, mark, write and doodle, all drawn on for you.'],
    ['Shift S', 'Scopes. Alt C centres. G opens the graph editor.'],
  ];

  // Film desk: scene-first films, cast continuity and editorial finishing.
  GUIDES.push(
    G('film-desk', 'people', 'Direct an editable narrated film', 'A storyboard becomes real 3D shots, cameras, directions, captions and audio tracks.', 7, 1, 'narrated film storyboard director ai video generator cast scene shot timeline mcp edit narration',
      [['In Video mode, pause the timeline. Click <b>Film</b> in the top bar (or search Film desk in the command palette). The Film desk appends shots after existing work; it never replaces the original timeline.', '#filmDeskBtn', () => !!document.querySelector('.fd-modal'), () => FilmDesk.open()],
       ['Give the film a title and its lead a name. Choose the <b>Body</b> from the rigged library and set Height in metres. This is one recurring identity, not a new generated face in every shot.', q('.fd-modal [data-f="body"]')],
       ['Choose <b>Reuse a prop</b> to put the same object in each shot. Import a GLB model first to choose your own asset, or use the built-in object. The prop is a normal editable scene object.', q('.fd-modal [data-f="prop"]')],
       ['Click <b>+ Add shot</b> in Storyboard. Give each shot a name and a location. Choose Wide to establish the place, Medium for action, Close for an expression. The arrows reorder cuts before building.', q('.fd-modal [data-fd="add"]')],
       ['Set <b>Direction</b> to stand, wave, point, talk, walk or run. These use the actual rig and joint animation. The default movement stays inside the set’s marked area; refine place and destination in the Scene Editor later.', q('.fd-shot [data-s="action"]')],
       ['Write the narration for each shot. Choose an already downloaded narration voice, an existing recording for that shot, or Captions only. The shot length grows to fit speech and motion rather than chopping them off.', q('.fd-shot [data-s="say"]')],
       ['Click <b>Build editable film</b>. The timeline gains named world clips, title-safe plain text captions and a narration track when audio was supplied. Click Play to see it. In Film desk, the project shot list jumps to a shot.', q('.fd-modal [data-fd="build"]'), () => FilmDesk.list().shots.length > 0],
       ['Select a world from the layers; open its Scene Editor to change the camera or the person’s Directions. Use the ordinary timeline to trim, move, add sound effects, mix narration and export. The construction is not a flat video.', '#stage']],
      {hl:true,demo:()=>FilmDesk.build(FilmDesk.EXAMPLE)}),
    G('film-continuity','people','Keep the same cast across shots','Update a linked character or prop once, keeping the local motion in each shot.',5,2,'consistent character identity same person cast continuity reusable prop asset film shot',
      [['Build a film with Film desk, then reopen it using <b>Film</b>. Under Shots in this project, jump to a shot, select its world, and open the Scene Editor.', '#filmDeskBtn', () => !!document.querySelector('.fd-modal'), () => FilmDesk.open()],
       ['For close shots, change the camera’s target and lens, not the character’s scale or the whole body. Each shot has its own camera and direction plan. The same Body and Height settings on the cast object are the reusable appearance.','#stage'],
       ['Reopen Film desk. <b>Cast continuity</b> counts the shots linked to a cast member. If local body, height or name differs it flags that difference instead of silently covering it up.',q('.fd-modal .fd-cast')],
       ['Choose the Body and Height, then press <b>Apply appearance to every linked shot</b>. One undo reverses the change. Transforms, gestures, directions and camera keys remain local to their shots.',q('.fd-modal [data-fd="cast"]')],
       ['In Reusable props, pick an imported model or change the built-in prop’s colour. Apply it to every linked shot. All model copies reference the same imported file, so you can work with real consistent geometry.',q('.fd-modal [data-fd="prop"]')],
       ['For a different costume or a different actor, create another cast identity rather than changing one local shot accidentally. AI tools <b>film_list</b>, <b>film_update_cast</b>, <b>film_update_prop</b> link those identities to the actual scene part IDs. Direct a particular shot with direct_person.', '#stage']],
      {hl:true,demo:()=>FilmDesk.build(FilmDesk.EXAMPLE)}),
    G('film-voice-edit','audio','Narrate, edit and finish a film','Work with editable shots, real narration and sound rather than a baked clip.',5,2,'film narration voice over recording audio track captions sound edit mix export',
      [['Choose a shot from Film desk. In the timeline, put the playhead at its start marker and inspect the world and caption layers. The matching narration clip is independent of the image.', '#transport'],
       ['If a scene needs a new take, record using the microphone button in the timeline, or import an audio file through Media. Film desk can use existing project recordings when building new shots. Keep the old take muted until the new one works.', '#transport'],
       ['Trim narration with the audio clip edges. If it needs a longer shot, extend its world clip and captions together and move the following clips. Markers name the current edit; review their positions after changing the timing.', '#transport'],
       ['Add a separate sound-effects or music track from an audio file you have permission to use, and lower it below the voice. Independent tracks allow changes without re-rendering your scene.', '#transport'],
       ['Review the cut at every shot boundary, then use <b>Export</b> to render the timeline. Save the .rip as well: that is the project containing your editable worlds, actors, camera cuts and sound.', '#export']])
  );
  PATHS.push({id:'film-desk',t:'Make a narrated film',d:'Build a storyboard, direct one cast, keep visual continuity and finish the audio.',
    g:['film-desk','film-continuity','directions','shots','film-voice-edit','export']});
  GUIDES.push(G('anime-desk', 'people', 'Direct an anime sequence', 'Stage real characters, time acting exposures and cut between editable cel-shaded 3D shots.', 8, 1, 'anime cel animation film storyboard exposure ones twos threes acting pose camera dolly',
    [['In Video mode, pause playback and choose <b>Film → New anime</b>. Or choose Anime example for an original eight-second silent sequence you can edit before building.', '#filmDeskBtn', () => !!document.querySelector('.fd-modal'), () => FilmDesk.open()],
     ['Choose the character’s build, height, hair and palette. Every shot uses this linked cast identity. Adjust the look without redesigning the character between cuts.', q('.fd-modal [data-f="hairStyle"]')],
     ['Give each cut a story purpose: an establishing shot, a reaction close-up, then an answering gesture. Choose Wide, Close, Medium, or another camera angle.', q('.fd-modal [data-s="shot"]')],
     ['Choose <b>On twos</b> for 12 held poses per 24-film-frame second, on threes for a longer hold, or on ones for faster action. The camera continues smoothly on all these settings.', q('.fd-modal [data-s="exposure"]')],
     ['Add an <b>Acting cue</b> at the frame where the performance changes. Frames start at zero; frame 24 is one second. On twos use even frames, on threes multiples of three. Choose the gesture and emotion separately.', q('.fd-modal [data-fd="cueAdd"]')],
     ['Build the sequence. The ordinary world clips, cast objects, cameras and their actual keyframes appear in the timeline. Use the Scene Editor to refine staging, lighting, model and pose keys. Direction cues become normal Toon acts.', q('.fd-modal [data-fd="build"]'), () => FilmDesk.list().shots.some(x=>x.timing)],
     ['Reopen Film desk to adjust linked cast body, hair or palette together. In the Scene Editor, the character’s Pose exposure control changes independent cadence; it does not step the entire shot.', '#filmDeskBtn'],
     ['Save the .rip project and use the world preview/cel render route for the intended look. Review the actual export; other render engines need separate look-matching validation.', '#export']]));
  PATHS.push({id:'anime-desk',t:'Make a 3D anime',d:'Storyboard, link the cast, direct held poses and cut smoothly.',g:['anime-desk','film-continuity','directions','shots','export']});
  return { GUIDES, PATHS, TIPS, CATS };
})();
