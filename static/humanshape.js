// ---------- shaping a made person by hand ----------
// In the 3D editor: points on the face to drag, brushes for the hair, and handles where a garment ends. Each writes to
// the person's "who", like the sliders do: the face as "raw" (how far along each way the scanned heads differ), the
// hair as "hair.strokes", a garment as "hem", "sleeve" and "close" on the piece itself.
if (typeof Human !== 'undefined' && Human && typeof SceneEd !== 'undefined') (() => {
  const T = window.RiptideThree, { clamp, num, CM } = Human, r2 = v => Math.round(v * 100) / 100, r3 = v => Math.round(v * 1000) / 1000;
  const st = { mode: '', hot: -1, drag: null, brush: 'comb', size: 2.6, strength: 60, ring: null };
  const ed = () => SceneEd.api, P_ = () => SceneEd.selected, made = P => P?.type === 'person' && P.body === 'human';
  function bodyOf(P) { let g = null; ed().findNode(P?.id)?.traverse(n => { if (!g && n.userData.human) g = n; }); return g; }
  const boneOf = (g, name) => { let b = null; g.traverse(n => { if (!b && n.isBone && n.name === 'mixamorig' + name) b = n; }); return b; };

  // ----- points on the face -----
  // [name, across, up, both sides, how far back at most]
  const POINTS = [['Forehead', 0, 167.6, 0], ['Temple', 6.4, 165.2, 1], ['Inner brow', 1.4, 164.0, 1], ['Brow arch', 3.9, 164.7, 1], ['Outer brow', 5.4, 164.1, 1], ['Upper lid', 3.05, 163.15, 1], ['Lower lid', 3.05, 161.75, 1], ['Inner eye corner', 1.65, 162.2, 1], ['Outer eye corner', 4.55, 162.5, 1],
    ['Nose bridge', 0, 162.4, 0], ['Middle of the nose', 0, 160.9, 0], ['Nose tip', 0, 159.3, 0], ['Under the nose', 0, 158.2, 0], ['Nostril', 1.65, 158.9, 1], ['Cheekbone', 5.7, 160.0, 1], ['Cheek', 4.4, 157.6, 1], ['Hollow of the cheek', 6.1, 156.6, 1],
    ['Upper lip', 0, 156.7, 0], ['Peak of the lip', .6, 156.9, 1], ['Mouth corner', 2.45, 156.0, 1], ['Lower lip', 0, 155.2, 0], ['Under the lip', 0, 154.1, 0], ['Chin', 0, 152.9, 0], ['Under the chin', 0, 151.4, 0], ['Side of the chin', 2.2, 152.6, 1], ['Jaw', 4.6, 153.2, 1], ['Corner of the jaw', 6.3, 155.2, 1], ['Ear', 8.6, 161.0, 1, -4], ['Ear lobe', 7.9, 158.0, 1, -4]];
  let marks = null;
  function points() {
    if (marks) return marks; const { A, H } = Human.data, seen = new Map(), list = []; for (let i = 0; i < H.groups[0][1]; i++) { const v = A.idx[i]; if (!seen.has(A.of[v])) seen.set(A.of[v], v); }
    const at = (x, y, back) => { let b = -1, d = 1e9; for (const v of seen.keys()) { const px = A.pos[v * 3], py = A.pos[v * 3 + 1], pz = A.pos[v * 3 + 2]; if (pz < back) continue; const e = Math.hypot(px - x, py - y) - .10 * pz; if (e < d) { d = e; b = v; } } return b; };
    for (const [name, x, y, both, back = 2] of POINTS) for (const s of both ? [1, -1] : [0]) { const v = at(x * (s || 1), y, back); list.push({ name, v, drawn: seen.get(v), s, pair: -1 }); }
    list.forEach((p, i) => { if (p.s) p.pair = list.findIndex((q, j) => j !== i && q.name === p.name); });
    // how each point moves along each of the ways heads differ
    const n = H.idMax.length, fine = H.chunks.find(c => c[0] === 'idF')[2][0], N = H.n; for (const p of list) { p.J = [0, 1, 2].map(a => { const r = new Float64Array(n); for (let k = 0; k < n; k++) { const src = k < fine ? A.idF : A.idC; r[k] = src[(k < fine ? k : k - fine) * N * 3 + p.v * 3 + a] * H.idMax[k] / (k < fine ? 32767 : 127); } return r; }); }
    return marks = list;
  }
  // the smallest change to who they are that takes a point where it was dragged and leaves the rest of the face about where it is
  function solve(i, d, mirror) {
    const L = points(), n = L[0].J[0].length, me = L[i], M = new Float64Array(n * n), b = new Float64Array(n), A = Human.data.A.pos;
    const want = L.map((p, j) => { if (j === i) return [d, 1]; if (mirror && j === me.pair) return [[-d[0], d[1], d[2]], 1]; const e = Math.min(...[i, mirror ? me.pair : -1].filter(q => q >= 0).map(q => Math.hypot(...[0, 1, 2].map(a => A[p.v * 3 + a] - A[L[q].v * 3 + a])))); return [[0, 0, 0], .34 * (1 - Math.exp(-((e / 2.6) ** 2)))]; });
    L.forEach((p, j) => { const [t, w] = want[j]; for (let a = 0; a < 3; a++) { const r = p.J[a]; for (let x = 0; x < n; x++) { const q = r[x] * w * w; if (!q) continue; b[x] += q * t[a]; for (let y = x; y < n; y++) M[x * n + y] += q * r[y]; } } });
    for (let x = 0; x < n; x++) { M[x * n + x] += .0035; for (let y = 0; y < x; y++) M[x * n + y] = M[y * n + x]; }
    // Cholesky
    for (let x = 0; x < n; x++) { for (let y = 0; y <= x; y++) { let s = M[x * n + y]; for (let k = 0; k < y; k++) s -= M[x * n + k] * M[y * n + k]; M[x * n + y] = x === y ? Math.sqrt(Math.max(s, 1e-12)) : s / M[y * n + y]; } }
    for (let x = 0; x < n; x++) { let s = b[x]; for (let k = 0; k < x; k++) s -= M[x * n + k] * b[k]; b[x] = s / M[x * n + x]; }
    for (let x = n - 1; x >= 0; x--) { let s = b[x]; for (let k = x + 1; k < n; k++) s -= M[k * n + x] * b[k]; b[x] = s / M[x * n + x]; }
    return b;
  }
  const headTo = g => { const h = boneOf(g, 'Head'), k = g.userData.human, i = Human.data.H.boneAt.Head; return h.matrixWorld.clone().multiply(k.B.inverse[i]); };
  function facePoints(g) { let face = null; g.traverse(n => { if (n.name === 'face') face = n; }); if (!face) return []; const M = headTo(g), pos = face.geometry.attributes.position; return points().map(p => new T.Vector3().fromBufferAttribute(pos, p.drawn).applyMatrix4(M)); }

  // ----- where garments end -----
  // each handle: which piece, what it sets, where it is and which way it runs
  function ends(g) {
    const k = g.userData.human, O = k.outfit, H = Human.data.H, out = []; if (!O) return out; const bw = n => boneOf(g, n).getWorldPosition(new T.Vector3()), w = k.W.wear || {}, piece = s => typeof w[s] === 'object' && w[s] || {};
    const cm = CM * g.getWorldScale(new T.Vector3()).y, room = Human.wear.room, held = (kind, s) => Math.min(num(piece(s).hem, 0), room(kind).hem);
    const hip = bw('Hips'), sp = bw('Spine1'), down = hip.clone().sub(sp).normalize(), fwd = new T.Vector3(0, 0, 1).applyQuaternion(boneOf(g, 'Hips').getWorldQuaternion(new T.Quaternion()));
    for (const s of ['top', 'over']) { const kind = O[s].kind; if (kind === 'none') continue; const c = Human.wear.pieces[kind], low = Human.wear.ends(kind), y = low.hem + held(kind, s), at = hip.clone().addScaledVector(down, (k.S.J[H.boneAt.Hips].y - y) * cm).addScaledVector(fwd, (s === 'over' ? 19 : 15) * cm); out.push({ slot: s, set: 'hem', name: s === 'over' ? 'Hem of the ' + label(s, kind) : 'Hem', at, dir: down.clone().negate(), max: room(kind).hem });
      if (low.sleeve > 8) { const a = bw('LeftArm'), e = bw('LeftForeArm'), h = bw('LeftHand'), l1 = a.distanceTo(e), l2 = e.distanceTo(h); let q = Math.max(4, low.sleeve - num(piece(s).sleeve, 0)) * cm; const p = q < l1 ? a.clone().lerp(e, q / l1) : e.clone().lerp(h, Math.min(1.05, (q - l1) / l2)), dir = (q < l1 ? a.clone().sub(e) : e.clone().sub(h)).normalize(); out.push({ slot: s, set: 'sleeve', name: 'Sleeve', at: p, dir, max: room(kind).sleeve }); } }
    if (O.bottom.kind !== 'none' && O.top.kind !== 'dress') { const low = Human.wear.ends(O.bottom.kind), y = low.hem + held(O.bottom.kind, 'bottom'), a = bw('LeftUpLeg'), e = bw('LeftLeg'), f = bw('LeftFoot'), Y = n => k.S.J[H.boneAt[n]].y, t = y > Y('LeftLeg') ? a.clone().lerp(e, clamp((Y('LeftUpLeg') - y) / (Y('LeftUpLeg') - Y('LeftLeg')), 0, 1)) : e.clone().lerp(f, clamp((Y('LeftLeg') - y) / (Y('LeftLeg') - Y('LeftFoot')), 0, 1.1)); out.push({ slot: 'bottom', set: 'hem', name: 'Hem of the ' + label('bottom', O.bottom.kind), at: t.addScaledVector(fwd, 9 * cm), dir: a.clone().sub(f).normalize(), max: room(O.bottom.kind).hem }); }
    return out;
  }
  const label = (s, k) => (Human.wear.WEARS[s][k] || k).toLowerCase();

  // ----- brushes for the hair -----
  const BRUSH = { comb: ['Comb', 'Drag to lay the hair the way you move'], cut: ['Cut', 'Paint where it should end'], grow: ['Grow', 'Paint to lengthen it'], puff: ['Lift', 'Paint to raise it off the head'], flat: ['Press', 'Paint to lay it closer'], tint: ['Tint', 'Paint a second colour into it'], plain: ['Untint', 'Take the second colour out'] };
  const hairMesh = g => { let m = null; g.traverse(n => { if (n.name === 'HairStrands') m = n; }); return m; };
  // the nearest hair under the pointer, on the side facing the view
  function hairAt(g, e) {
    const k = g.userData.human.hair, m = hairMesh(g); if (!k?.G || !m) return null; const { cam } = ed(), M = new T.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).multiply(m.matrixWorld), q = M.elements, [px, py, W, H] = where(e), x = px / W * 2 - 1, y = 1 - py / H * 2, asp = W / H; let best = null, score = 1e9; const n = k.n;
    for (const gd of k.G) for (let i = 0; i < n; i += 1) { const a = gd.pts[i * 4], b = gd.pts[i * 4 + 1], c = gd.pts[i * 4 + 2], w = q[3] * a + q[7] * b + q[11] * c + q[15]; if (w <= 0) continue; const u = (q[0] * a + q[4] * b + q[8] * c + q[12]) / w, v = (q[1] * a + q[5] * b + q[9] * c + q[13]) / w, d = Math.hypot((u - x) * asp, v - y); if (d > .05) continue; const s = w + d * 2.2; if (s < score) { score = s; best = [a, b, c]; } }
    return best && { at: best, world: new T.Vector3(...best).applyMatrix4(m.matrixWorld), M: m.matrixWorld };
  }
  const where = e => { const r = ed().canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top, r.width, r.height]; };
  const onPlane = (e, p) => { const { cam } = ed(), [x, y, W, H] = where(e), a = new T.Vector3(x / W * 2 - 1, 1 - y / H * 2, .5).unproject(cam), o = cam.isOrthographicCamera ? new T.Vector3(x / W * 2 - 1, 1 - y / H * 2, -1).unproject(cam) : cam.position.clone(), d = a.sub(o).normalize(), n = cam.getWorldDirection(new T.Vector3()), t = p.clone().sub(o).dot(n) / d.dot(n); return o.addScaledVector(d, t); };
  function near(list, e, far = 15) { const { cam } = ed(), [x, y, W, H] = where(e); let b = -1, bd = far; list.forEach((p, i) => { const v = p.clone().project(cam); if (v.z > 1) return; const d = Math.hypot((v.x + 1) / 2 * W - x, (1 - v.y) / 2 * H - y); if (d < bd) { bd = d; b = i; } }); return b; }

  // ----- drawing the handles -----
  let temp = [], last = 0, wait = 0;
  const soon = () => { const now = performance.now(); clearTimeout(wait); if (now - last > 120) { last = now; SceneEd.redraw(); } else wait = setTimeout(() => { last = performance.now(); SceneEd.redraw(); }, 120); };
  const handles = g => st.mode === 'face' ? facePoints(g) : st.mode === 'wear' ? ends(g).map(e => e.at) : [];
  function overlay(helpers) {
    for (const x of temp) { x.geometry.dispose(); x.material.dispose(); } temp = []; const P = P_(); if (!st.mode || !made(P)) return; const g = bodyOf(P); if (!g) return; g.updateMatrixWorld(true);
    const dots = (l, color, size) => { if (!l.length) return; const m = new T.Points(new T.BufferGeometry().setFromPoints(l), new T.PointsMaterial({ color, size, sizeAttenuation: false, depthTest: false, transparent: true, opacity: .92 })); m.renderOrder = 999; helpers.push(m); temp.push(m); };
    const l = handles(g); dots(l, 0x10141a, 9); dots(l.filter((p, i) => i !== st.hot), 0xf2f5f8, 6); if (l[st.hot]) dots([l[st.hot]], 0xff9a2e, 12);
    if (st.mode === 'hair' && st.ring) { const { cam } = ed(), q = [], u = new T.Vector3(1, 0, 0).applyQuaternion(cam.quaternion), v = new T.Vector3(0, 1, 0).applyQuaternion(cam.quaternion); for (let i = 0; i <= 48; i++) { const a = i / 48 * 6.28319; q.push(st.ring.clone().addScaledVector(u, Math.cos(a) * st.size * CM).addScaledVector(v, Math.sin(a) * st.size * CM)); } const m = new T.Line(new T.BufferGeometry().setFromPoints(q), new T.LineBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true, opacity: .8 })); helpers.push(m); temp.push(m); }
  }
  const say = s => { if (typeof status === 'function') status(s); };
  function paint(P, hit, move) {
    const h = P.who.hair ||= {}, l = h.strokes ||= [], w = clamp(st.strength / 100, 0, 1); let v = [0, 0, 0]; if (move) v = move.map(r2); const prev = l[l.length - 1];
    if (st.brush === 'comb') { if (Math.hypot(...v) < .15) return false; }
    else if (st.live && prev && prev[0] === st.brush && Math.hypot(prev[1] - hit.at[0], prev[2] - hit.at[1], prev[3] - hit.at[2]) < st.size * .45) return false;
    if (st.brush === 'tint') h.accent ||= '#b04a8a';
    l.push([st.brush, ...hit.at.map(r2), r2(st.size), r2(w), ...(st.brush === 'comb' ? v : [])]); if (l.length > 500) l.splice(0, l.length - 500); st.live = true; soon(); return true;
  }
  SceneEd.extras.push({
    ownsGizmo: () => !!st.mode && made(P_()),
    overlay,
    pointer(type, e) {
      const P = P_(); if (!st.mode || !made(P)) return false; const g = bodyOf(P); if (!g) return false;
      if (st.mode === 'hair') {
        if (type === 'up') { const was = st.drag; st.drag = null; st.live = false; if (was) { SceneEd.record(); return true; } return false; }
        if (type === 'down' && (e.button !== 0 || e.altKey)) return false;
        const hit = hairAt(g, e); if (type === 'move' && !st.drag) { st.ring = hit?.world || null; SceneEd.redraw(); return false; }
        if (type === 'down') { if (!hit) return false; st.drag = { p: hit.world, at: hit.at }; st.live = false; if (st.brush !== 'comb') { P.who ||= {}; paint(P, hit); } try { ed().canvas.setPointerCapture(e.pointerId); } catch { } return true; }
        if (st.brush === 'comb') { const now = onPlane(e, st.drag.p), inv = st.drag.inv ||= hairMesh(g).matrixWorld.clone().invert(), a = st.drag.p.clone().applyMatrix4(inv), b = now.clone().applyMatrix4(inv), d = b.sub(a); if (d.length() > .8) { if (paint(P, { at: st.drag.at }, d.toArray())) { st.drag.p = now; st.drag.at = now.clone().applyMatrix4(inv).toArray(); } } st.ring = now; }
        else if (hit) { paint(P, hit); st.ring = hit.world; }
        return true;
      }
      const list = handles(g);
      if (type === 'down' && e.button === 0) { const i = near(list, e); if (i < 0) return false; st.hot = i; P.who ||= {}; st.drag = st.mode === 'face' ? { i, p: list[i], M: headTo(g).invert(), raw: (P.who.raw || []).slice(), alt: e.altKey } : { i, p: list[i], end: ends(g)[i] }; if (st.drag.end) { const w = P.who.wear ||= {}, s = st.drag.end.slot; if (typeof w[s] !== 'object') w[s] = { kind: g.userData.human.outfit[s].kind, ...(w[s] ? {} : { color: g.userData.human.outfit[s].color }) }; w[s].kind ||= g.userData.human.outfit[s].kind; w[s].color ||= g.userData.human.outfit[s].color; st.drag.was = num(w[s][st.drag.end.set], 0); } try { ed().canvas.setPointerCapture(e.pointerId); } catch { } return true; }
      if (type === 'move' && st.drag) {
        const now = onPlane(e, st.drag.p), D = st.drag;
        if (st.mode === 'wear') { const by = now.sub(D.p).dot(D.end.dir) / (CM * g.getWorldScale(new T.Vector3()).y); P.who.wear[D.end.slot][D.end.set] = Math.round(clamp(D.was + by, 0, D.end.max) * 2) / 2; soon(); return true; }
        const a = D.p.clone().applyMatrix4(D.M), b = now.applyMatrix4(D.M).sub(a).divideScalar(CM), me = points()[D.i], one = D.alt || e.altKey, d = [me.s || one ? b.x : 0, b.y, b.z]; const m = Math.hypot(...d); if (m > 2.4) for (let q = 0; q < 3; q++) d[q] *= 2.4 / m;
        const c = solve(D.i, d, !one), raw = Array.from(c, (v, q) => r3(clamp((+D.raw[q] || 0) + v, -4, 4))); while (raw.length && !raw[raw.length - 1]) raw.pop(); P.who.raw = raw; soon(); return true;
      }
      if (type === 'move') { const i = near(list, e); if (i !== st.hot) { st.hot = i; if (i >= 0) say(st.mode === 'face' ? points()[i].name : ends(g)[i].name); SceneEd.redraw(); } return false; }
      if (type === 'up' && st.drag) { st.drag = null; SceneEd.record(); SceneEd.refreshUI(); return true; }
      return false;
    },
    key(e) { if (!st.mode) return false; if (e.key === 'Escape') { st.mode = ''; st.hot = -1; st.ring = null; SceneEd.refreshUI(); return true; } return false; },
    input(el, P) { const k = el.dataset.shape; if (!k || !made(P)) return false; if (k === 'accent') { ((P.who ||= {}).hair ||= {}).accent = el.value; soon(); return false; } st[k] = +el.value; const o = el.parentElement.querySelector('output'); if (o) o.textContent = el.value; return false; },
    click(b) {
      const a = b.dataset.shapeAct, P = P_(); if (!a || !made(P)) return false; const w = P.who ||= {};
      if (a.startsWith('mode:')) { const m = a.slice(5); st.mode = st.mode === m ? '' : m; st.hot = -1; st.ring = null; if (st.mode) { if (typeof Pose !== 'undefined' && Pose.state) { Pose.state.on = false; Pose.state.bone = ''; } ed().gizmo.detach(); } }
      else if (a.startsWith('brush:')) st.brush = a.slice(6);
      else if (a === 'face-reset') { delete w.raw; SceneEd.record(); }
      else if (a === 'hair-reset') { if (w.hair) { delete w.hair.strokes; } SceneEd.record(); }
      else if (a === 'hair-back') { const l = w.hair?.strokes; if (l?.length) { const k = l[l.length - 1][0]; let n = 0; while (l.length && l[l.length - 1][0] === k && n++ < 12) l.pop(); if (!l.length) delete w.hair.strokes; SceneEd.record(); } }
      else if (a === 'wear-reset') { for (const p of Object.values(w.wear || {})) if (p && typeof p === 'object') { delete p.hem; delete p.sleeve; } SceneEd.record(); }
      else return false; SceneEd.refreshUI(); soon(); return true;
    },
  });
  const btn = (act, text, on, title = '') => `<button class="tb small${on ? ' on' : ''}" data-shape-act="${act}" title="${title}">${text}</button>`;
  // what the people maker's panel shows for each
  Human.byHand = {
    face: w => `<div class="acts">${btn('mode:face', st.mode === 'face' ? 'Done' : 'Drag points on the face', st.mode === 'face')}${w.raw ? btn('face-reset', 'Undo the dragging') : ''}</div>${st.mode === 'face' ? '<p class="note">Drag a dot. Both sides move together; hold Alt to move one side only.</p>' : ''}`,
    hair: w => `<div class="acts">${btn('mode:hair', st.mode === 'hair' ? 'Done' : 'Brush the hair', st.mode === 'hair')}${w.hair?.strokes ? btn('hair-back', 'Undo a stroke') + btn('hair-reset', 'Start the hair again') : ''}</div>` + (st.mode === 'hair' ? `<div class="acts">${Object.entries(BRUSH).map(([k, [n, t]]) => btn('brush:' + k, n, st.brush === k, t)).join('')}</div>
      <label class="f hum"><span>Brush size</span><input type="range" min=".8" max="8" step=".1" value="${st.size}" data-shape="size"><output>${st.size}</output></label><label class="f hum"><span>Strength</span><input type="range" min="5" max="100" step="1" value="${st.strength}" data-shape="strength"><output>${st.strength}</output></label>
      ${st.brush === 'tint' ? `<label class="f hum"><span>Second colour</span><input type="color" value="${w.hair?.accent || '#b04a8a'}" data-shape="accent"></label>` : ''}<p class="note">${BRUSH[st.brush][1]}. Hold Alt to turn the view.</p>` : ''),
    wear: w => `<div class="acts">${btn('mode:wear', st.mode === 'wear' ? 'Done' : 'Drag the hems', st.mode === 'wear')}${Object.values(w.wear || {}).some(p => p?.hem || p?.sleeve) ? btn('wear-reset', 'Back to full length') : ''}</div>${st.mode === 'wear' ? '<p class="note">Drag the dot at a hem or a cuff to shorten it.</p>' : ''}`,
    // the handles showing now, each with its name
    at: g => st.mode === 'face' ? facePoints(g).map((p, i) => ({ name: points()[i].name, p })) : ends(g).map(e => ({ name: e.name, p: e.at })),
    solve, points, get state() { return st; },
  };
})();
