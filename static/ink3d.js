// ---------- Drawing in 3D: pen lines that hang in a world, seen from any side ----------
// In the scene editor, with no prop picked, Draw in 3D draws with the mouse or a pen right in the view. Each line
// lies on a sheet facing the view where it starts (in front of whatever is under the pointer), or on whatever is
// under each point of it (the land, a prop, the ground), and stays where it was drawn when the camera moves. Lines
// have a colour and a width, thinner where a pen presses lightly, and a closed line can be filled. Frame by frame,
// each drawing holds until the next one, like drawn frames, with the one before shown faintly while drawing. Erase
// takes lines away. The lines are flat ink, unlit, so they read like a drawing in the scene. Kept in the project
// as L.p.ink, in metres above the ground. Agents use draw_in_3d.
const Ink3D = (() => {
  const T = window.RiptideThree; if (!T || typeof World === 'undefined' || typeof SceneEd === 'undefined') return null;
  const M = World.M, SIDES = 8, MOST = 4000;
  const strokesOf = L => L?.p?.ink?.strokes || [];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const r3 = v => Math.round(v * 1000) / 1000;
  // the drawing frames: strokes drawn at a moment hold until the next moment that has some; the rest always show
  const frameTimes = ss => [...new Set(ss.filter(s => s.at != null).map(s => +s.at))].sort((a, b) => a - b);
  function frameAt(ss, t) { let f = null; for (const a of frameTimes(ss)) if (a <= t + 1e-6) f = a; return f; }
  function shown(ss, t) { const f = frameAt(ss, t); return ss.filter(s => s.at == null || (f != null && Math.abs(+s.at - f) < 1e-6)); }
  function before(ss, t) { const fs = frameTimes(ss), f = frameAt(ss, t), i = fs.indexOf(f); return i > 0 ? ss.filter(s => s.at != null && Math.abs(+s.at - fs[i - 1]) < 1e-6) : []; }

  // ----- the lines as shapes: a round tube with round ends, thinner where the pen pressed less -----
  function tube(pts, radius) {
    const n = pts.length, P = pts.map(p => new T.Vector3(p[0] * M, p[1] * M, p[2] * M)), R = pts.map(p => radius * clamp(p[3] ?? 1, .15, 1));
    const pos = [], idx = [];
    if (n >= 2) {
      // tangents, then frames carried along so the tube does not twist
      const tan = P.map((p, i) => new T.Vector3().subVectors(P[Math.min(n - 1, i + 1)], P[Math.max(0, i - 1)]).normalize());
      let nor = new T.Vector3(0, 1, 0); if (Math.abs(nor.dot(tan[0])) > .9) nor.set(1, 0, 0);
      nor.sub(tan[0].clone().multiplyScalar(nor.dot(tan[0]))).normalize();
      for (let i = 0; i < n; i++) {
        if (i) { const ax = new T.Vector3().crossVectors(tan[i - 1], tan[i]), s = ax.length(); if (s > 1e-6) nor.applyAxisAngle(ax.normalize(), Math.atan2(s, tan[i - 1].dot(tan[i]))); nor.sub(tan[i].clone().multiplyScalar(nor.dot(tan[i]))).normalize(); }
        const bin = new T.Vector3().crossVectors(tan[i], nor).normalize();
        for (let k = 0; k < SIDES; k++) { const a = k / SIDES * Math.PI * 2, c = Math.cos(a) * R[i], s = Math.sin(a) * R[i];
          pos.push(P[i].x + nor.x * c + bin.x * s, P[i].y + nor.y * c + bin.y * s, P[i].z + nor.z * c + bin.z * s); }
      }
      for (let i = 0; i + 1 < n; i++) for (let k = 0; k < SIDES; k++) { const a = i * SIDES + k, b = i * SIDES + (k + 1) % SIDES, c = a + SIDES, d = b + SIDES; idx.push(a, c, b, b, c, d); }
    }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
    return { g, ends: n >= 1 ? [[P[0], R[0]], [P[n - 1], R[n - 1]]] : [] };
  }
  // a closed line's inside, flat on the plane that fits it best
  function fillGeo(pts) {
    const P = pts.map(p => new T.Vector3(p[0] * M, p[1] * M, p[2] * M)), c = new T.Vector3(), nrm = new T.Vector3();
    for (const p of P) c.add(p); c.multiplyScalar(1 / P.length);
    for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; nrm.x += (a.y - b.y) * (a.z + b.z); nrm.y += (a.z - b.z) * (a.x + b.x); nrm.z += (a.x - b.x) * (a.y + b.y); }
    if (nrm.lengthSq() < 1e-12) return null; nrm.normalize();
    const u = new T.Vector3(1, 0, 0); if (Math.abs(u.dot(nrm)) > .9) u.set(0, 0, 1); u.sub(nrm.clone().multiplyScalar(u.dot(nrm))).normalize(); const v = new T.Vector3().crossVectors(nrm, u);
    const flat = P.map(p => { const d = p.clone().sub(c); return new T.Vector2(d.dot(u), d.dot(v)); });
    const tri = T.ShapeUtils.triangulateShape(flat, []); if (!tri.length) return null;
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P.flatMap(p => [p.x, p.y, p.z]), 3)); g.setIndex(tri.flat()); return g;
  }
  const BALL = new T.SphereGeometry(1, 10, 8);
  function lineObject(s, faint) {
    const grp = new T.Group(), radius = Math.max(.0005, (+s.width || 2) / 200) * M, op = faint ? .22 : 1;
    const mat = new T.MeshBasicMaterial({ color: s.color || '#1d1d1f', toneMapped: false, transparent: faint, opacity: op, depthWrite: !faint });
    if (s.fill && s.pts.length >= 3) { const fg = fillGeo(s.pts); if (fg) { const fm = new T.Mesh(fg, new T.MeshBasicMaterial({ color: s.fill, toneMapped: false, side: T.DoubleSide, transparent: faint, opacity: op, depthWrite: !faint, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 })); fm.userData.inkFill = true; grp.add(fm); } }
    const { g, ends } = tube(s.pts, radius); if (g.index.count) grp.add(new T.Mesh(g, mat));
    for (const [p, r] of ends) { const b = new T.Mesh(BALL, mat); b.userData.keep = true; b.position.copy(p); b.scale.setScalar(r); grp.add(b); }
    grp.userData.ink = true; return grp;
  }
  function build(ss, faint) { const g = new T.Group(); for (const s of ss) if (s.pts?.length) g.add(lineObject(s, faint)); g.userData.ink = true; return g; }
  // a short fingerprint of what is drawn, so the shapes are made again only when it changes
  const SIGS = new WeakMap();
  function sigOf(ss) { let h = SIGS.get(ss); if (h) return h; const s = JSON.stringify(ss); let x = 2166136261; for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619); } h = s.length + ':' + (x >>> 0); SIGS.set(ss, h); return h; }

  // ----- the pen -----
  const pen = { tool: null, color: '#1d1d1f', width: 2, place: 'view', fill: '', fillColor: '#f2c14e', frames: false, live: null, down: false, L: null, erased: null, rev: 0 };
  World.stageHooks.push(({ L, B, t, ground }) => {
    const all = strokesOf(L), gone = pen.erased && pen.L === L ? pen.erased : null, ss = shown(all, t).filter(s => !gone?.has(s));
    const m = World.rebuild(B, 'ink3d', L && ss.length ? L.id + '|' + sigOf(ss) + '|' + (gone ? gone.size : 0) : null, () => build(ss, false));
    if (m) m.position.set(0, ground, 0);
    // while drawing frame by frame, the drawing before shows faintly (in the editor only)
    const ghost = L && pen.tool && pen.frames && World.showGuides && SceneEd.open_ ? before(all, t) : [];
    const o = World.rebuild(B, 'ink3dOnion', ghost.length ? sigOf(ghost) + '|onion' : null, () => build(ghost, true)); if (o) o.position.set(0, ground, 0);
    const live = pen.down && pen.L === L && pen.live?.pts.length ? pen.live : null;
    const lv = World.rebuild(B, 'ink3dLive', live ? 'live' + pen.rev : null, () => build([live], false)); if (lv) lv.position.set(0, ground, 0);
  });

  const ed = () => SceneEd.api, L0 = () => SceneEd.layer, rec = () => { if (SceneEd.open_) SceneEd.record(); };
  const usable = () => !!L0() && !!ed().cam;
  function rayAt(e) {
    const { cam, canvas } = ed(), r = canvas.getBoundingClientRect(), ray = new T.Raycaster();
    ray.setFromCamera(new T.Vector2((e.clientX - r.left) / r.width * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), cam); return ray;
  }
  // the nearest thing under the pointer: a prop, the land, or the ground
  function hitAt(ray) {
    const { B } = ed(), targets = [B?.props, ...(B?.solid || [])].filter(Boolean);
    const h = ray.intersectObjects(targets, true).find(x => x.object.visible && !x.object.userData.guide && !x.object.userData.ink && x.object.isMesh);
    if (h) return h.point;
    const p = new T.Vector3(); return ray.ray.intersectPlane(new T.Plane(new T.Vector3(0, 1, 0), -SceneEd.ground), p) ? p : null;
  }
  function pointAt(e) {
    const ray = rayAt(e), { cam } = ed(), rad = pen.width / 200 * M;
    if (pen.place === 'surface') { const p = hitAt(ray); return p ? p.addScaledVector(ray.ray.direction, -rad) : null; }
    const p = new T.Vector3(); return ray.ray.intersectPlane(pen.sheet, p) ? p : null;
  }
  const toMetres = (p, w) => [r3(p.x / M), r3((p.y - SceneEd.ground) / M), r3(p.z / M), Math.round(w * 100) / 100];
  // a little smoothing of a hand-drawn line, its two ends kept
  function smooth(pts) {
    let a = pts; for (let k = 0; k < 2; k++) a = a.map((p, i) => i === 0 || i === a.length - 1 ? p : p.map((v, j) => j === 3 ? v : r3((a[i - 1][j] + 2 * v + a[i + 1][j]) / 4)));
    return a;
  }
  const screenOf = (v, cam, r) => { const q = v.clone().project(cam); return [(q.x + 1) / 2 * r.width, (1 - q.y) / 2 * r.height, q.z]; };
  function eraseAt(e) {
    const { cam, canvas } = ed(), r = canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, L = L0();
    let any = false;
    for (const s of shown(strokesOf(L), SceneEd.time ?? time)) {
      if (pen.erased.has(s)) continue;
      if (s.pts.some(p => { const [sx, sy, sz] = screenOf(new T.Vector3(p[0] * M, p[1] * M + SceneEd.ground, p[2] * M), cam, r); return sz < 1 && Math.hypot(sx - x, sy - y) < 12; })) { pen.erased.add(s); any = true; }
    }
    if (any) SceneEd.redraw();
  }
  function setStrokes(L, ss) { L.p.ink = ss.length ? { ...(L.p.ink || {}), strokes: ss } : undefined; if (!L.p.ink) delete L.p.ink; }

  SceneEd.extras.push({
    ownsGizmo: () => !!pen.tool && usable(),
    pointer(type, e) {
      if (!pen.tool || !usable() || e.button > 0 || e.altKey) return false;
      const L = L0();
      if (type === 'down') {
        ed().gizmo.detach(); try { ed().canvas.setPointerCapture(e.pointerId); } catch (err) { /* a pointer the page made itself */ }
        pen.down = true; pen.L = L;
        if (pen.tool === 'erase') { pen.erased = new Set(); eraseAt(e); return true; }
        // the sheet a line lies on: facing the view, through what is under the pointer where it starts
        const { cam } = ed(), ray = rayAt(e), at = hitAt(ray) || ray.ray.at(30 * M, new T.Vector3()), dir = cam.getWorldDirection(new T.Vector3());
        pen.sheet = new T.Plane().setFromNormalAndCoplanarPoint(dir, at.clone().addScaledVector(dir, -pen.width / 100 * M));
        pen.live = { pts: [], color: pen.color, width: pen.width, ...(pen.fill ? { fill: pen.fill === 'same' ? pen.color : pen.fillColor } : {}) }; pen.last = null;
      }
      if ((type === 'down' || type === 'move') && pen.down) {
        if (pen.tool === 'erase') { eraseAt(e); return true; }
        const sx = e.clientX, sy = e.clientY; if (pen.last && Math.hypot(sx - pen.last[0], sy - pen.last[1]) < 3) return true;
        const p = pointAt(e); if (!p || pen.live.pts.length >= MOST) return true; pen.last = [sx, sy];
        pen.live.pts.push(toMetres(p, e.pointerType === 'pen' && e.pressure > 0 ? e.pressure : 1)); pen.rev++; SceneEd.redraw(); return true;
      }
      if (type === 'up' && pen.down) {
        pen.down = false;
        if (pen.tool === 'erase') { const gone = pen.erased; pen.erased = null; if (gone.size) { setStrokes(L, strokesOf(L).filter(s => !gone.has(s))); commit(); rec(); status(`Erased ${gone.size} line${gone.size > 1 ? 's' : ''}`); } else SceneEd.redraw(); return true; }
        const s = pen.live; pen.live = null; if (!s?.pts.length) { SceneEd.redraw(); return true; }
        s.pts = smooth(s.pts); if (pen.frames) s.at = Math.round((SceneEd.time ?? time) * 1000) / 1000;
        setStrokes(L, [...strokesOf(L), s]); commit(); rec(); return true;
      }
      return false;
    },
    key(e) {
      if (!pen.tool || e.metaKey || e.ctrlKey) return false; const k = e.key.toLowerCase();
      if (k === 'escape') { pen.tool = null; SceneEd.refreshUI(); return true; }
      if (k === '[' || k === ']') { pen.width = clamp(pen.width * (k === ']' ? 1.25 : .8), .1, 500); SceneEd.refreshUI(); return true; }
      return false;
    },
    worldInspector(L) {
      const n = strokesOf(L).length, b = (v, t) => `<button class="tb small${pen.tool === v ? ' on' : ''}" data-ink="${v}">${t}</button>`;
      let h = `<div class="hd">Draw in 3D</div><div class="acts">${b('draw', 'Draw')}${b('erase', 'Erase')}${n ? '<button class="tb small" data-ink="clear">Clear the drawing</button>' : ''}</div>`;
      if (pen.tool === 'draw') h += `<label class="f"><span>Colour</span><input type="color" data-inkk="color" value="${pen.color}"></label>
        <label class="f"><span>Width cm</span><input type="number" min=".1" max="500" step=".5" data-inkk="width" value="${+pen.width.toFixed(2)}"></label>
        <label class="f"><span>Lies on</span><select data-inkk="place"><option value="view"${pen.place === 'view' ? ' selected' : ''}>Facing the view</option><option value="surface"${pen.place === 'surface' ? ' selected' : ''}>What's under it</option></select></label>
        <label class="f"><span>Fill</span><select data-inkk="fill"><option value=""${!pen.fill ? ' selected' : ''}>None</option><option value="same"${pen.fill === 'same' ? ' selected' : ''}>Its own colour</option><option value="other"${pen.fill === 'other' ? ' selected' : ''}>Another colour</option></select></label>
        ${pen.fill === 'other' ? `<label class="f"><span>Fill colour</span><input type="color" data-inkk="fillColor" value="${pen.fillColor}"></label>` : ''}`;
      if (pen.tool) h += `<label class="f" title="Each drawing holds until the next one, and the one before shows faintly"><span>Frames</span><input type="checkbox" data-inkk="frames"${pen.frames ? ' checked' : ''}></label>
        <p class="note">${pen.tool === 'draw' ? 'Drag in the view to draw' : 'Drag over lines to take them away'}; Alt-drag to look round; ${pen.tool === 'draw' ? '[ and ] width; ' : ''}Esc to stop.${n ? ` ${n} line${n > 1 ? 's' : ''} so far${frameTimes(strokesOf(L)).length ? `, ${frameTimes(strokesOf(L)).length} drawn frame${frameTimes(strokesOf(L)).length > 1 ? 's' : ''}` : ''}.` : ''}</p>`;
      return h;
    },
    click(btn) {
      const a = btn.dataset.ink, L = L0(); if (!a || !L) return false;
      if (a === 'draw' || a === 'erase') { pen.tool = pen.tool === a ? null : a; if (pen.tool) ed().gizmo.detach(); }
      else if (a === 'clear') { setStrokes(L, []); commit(); rec(); status('Cleared the drawing'); }
      SceneEd.refreshUI(); return true;
    },
    worldInput(i) {
      const k = i.dataset.inkk; if (!k) return false;
      if (k === 'width') pen.width = clamp(+i.value || pen.width, .1, 500);
      else if (k === 'frames') pen.frames = !!i.checked;
      else pen[k] = i.value;
      return true;
    },
  });

  // ----- for agents -----
  const hex = v => /^#[0-9a-f]{6}$/i.test(String(v || '')) ? String(v) : null;
  LIVE.ops.draw_in_3d = a => {
    a ||= {};
    const s0 = String(a.layer ?? ''), L = S.layers.find(x => x.type === 'world' && (x.id === s0 || x.name === s0)) || (!s0 ? S.layers.find(x => x.type === 'world') : null);
    if (!L) throw new Error(`no world layer ${JSON.stringify(a.layer ?? '')}`);
    const act = a.action || (a.strokes ? 'add' : 'list'), ss = strokesOf(L);
    const out = list => list.map((s, i) => ({ index: i, points: s.pts.length, color: s.color, width_cm: s.width, ...(s.fill ? { fill: s.fill } : {}), ...(s.at != null ? { at: s.at } : {}),
      from: s.pts[0]?.slice(0, 3), to: s.pts[s.pts.length - 1]?.slice(0, 3) }));
    if (act === 'list') return { ok: true, layer: L.name, lines: out(ss), drawn_frames: frameTimes(ss) };
    if (act === 'add') {
      const add = [].concat(a.strokes || []).map((s, j) => {
        const pts = (s.points || []).map(p => { if (!Array.isArray(p) || p.length < 3 || p.slice(0, 3).some(v => !isFinite(+v))) throw new Error(`strokes[${j}].points: [x, y, z] in metres, y above the ground`); return [r3(+p[0]), r3(+p[1]), r3(+p[2]), clamp(p[3] ?? 1, .15, 1)]; });
        if (!pts.length) throw new Error(`strokes[${j}] has no points`); if (pts.length > MOST) throw new Error(`strokes[${j}]: at most ${MOST} points`);
        const fill = s.fill === true ? hex(s.color) || '#1d1d1f' : hex(s.fill);
        return { pts, color: hex(s.color) || '#1d1d1f', width: clamp(+s.width || 2, .1, 500), ...(fill ? { fill } : {}), ...(s.at != null && isFinite(+s.at) ? { at: Math.round(+s.at * 1000) / 1000 } : {}) };
      });
      if (!add.length) throw new Error('strokes: the lines to draw');
      commit(); setStrokes(L, [...ss, ...add]); refresh(); rec(); status(`Agent: drew ${add.length} line${add.length > 1 ? 's' : ''} in ${L.name}`);
      return { ok: true, layer: L.name, added: add.length, lines: out(strokesOf(L)) };
    }
    if (act === 'delete') { const ix = new Set([].concat(a.index ?? []).map(Number)); if (!ix.size) throw new Error('index: which lines to take away'); commit(); setStrokes(L, ss.filter((_, i) => !ix.has(i))); refresh(); rec(); return { ok: true, layer: L.name, lines: out(strokesOf(L)) }; }
    if (act === 'clear') { commit(); setStrokes(L, []); refresh(); rec(); return { ok: true, layer: L.name, lines: [] }; }
    throw new Error('action is add, list, delete or clear');
  };
  return { shown, frameTimes, build, strokesOf, pen };
})();
