// Shaping a blob by hand: drag its outline and the points round where you hold it go with it, softly, so it can be
// pushed and pulled like clay. The shape is a property (form) like any other: key it at two times and the blob
// morphs from one shape to the next, which makes for transitions (a splat, a wipe, a blob that turns into another).
// Enter, a double-click on the blob, right-click Edit shape or Edit shape in the inspector starts; Esc or a click
// away ends. Shift drags a wider part of the outline, Alt a tighter one.
const BlobEdit = (() => {
  const N = BLOB_N, HANDLES = 12, STEP = N / HANDLES;
  let ed = null;
  const layer = () => ed && S.layers.find(L => L.id === ed.id);
  const tol = px => px * S.w / (cv.getBoundingClientRect().width || S.w);
  const tp = (M, x, y) => { const q = M.transformPoint({ x, y }); return [q.x, q.y]; };
  // the matrix from the blob's own centre to the canvas, through its group if it is in one
  function matOf(L, t = time) {
    const o = state(L, t); let m = new DOMMatrix(); const G = groupOf(L);
    if (G) { const g = groupScale(G, t); m = m.translate(g.o.x, g.o.y).rotate(g.a * 180 / Math.PI).scale(g.kx, g.ky).translate(-G.p.ax, -G.p.ay); }
    return m.translate(o.x, o.y).rotate(o.rotation).scale(o.scale * o.sx, o.scale * o.sy);
  }
  const formOf = (L, t = time) => { const v = val(L, 'form', t); return Array.isArray(v) && v.length >= N * 2 ? v.slice(0, N * 2).map(n => +n || 0) : blobForm(); };
  const tidy = f => f.map(n => Math.round(n * 1e4) / 1e4);
  const shaped = f => f.some(n => Math.abs(n) > 1e-4);
  // the outline's 72 points on the canvas
  function outline(L) { const M = matOf(L); return blobPoints(state(L, time)).map(([x, y]) => tp(M, x, y)); }
  // set the shape here: a new keyframe once it has any (so moving the playhead and dragging again makes the next
  // shape of a morph), otherwise the blob's own shape, or a pair of keys while recording
  function write(L, f, t = time) {
    const v = tidy(f);
    if (L.keys.form?.length) setKey(L, 'form', t, v);
    else { if (!Array.isArray(L.p.form)) L.p.form = blobForm(); if (t === time) setProp(L, 'form', v); else L.p.form = v; }
    if (ed) ed.changed = true;
  }
  const keyed = L => (L.keys.form || []).map(k => fmtTime(k.t));

  function edit(L) {
    if (!L || L.type !== 'blob') return status('Select a blob to shape it by hand');
    if (L.locked) return status(`${L.name} is locked`);
    if (typeof Design !== 'undefined') { if (Design.pen) Design.togglePen(false); if (Design.editing != null) Design.leaveEdit(); }
    ed = { id: L.id, hover: null, drag: null, changed: false };
    setSelection([L.id]); refresh(true, false);
    const k = keyed(L);
    status(k.length ? `Shaping ${L.name}: drag its outline. Its shape is keyed at ${k.join(', ')}, so a drag here keys it here. Shift pulls a wider part, Alt a tighter one, Esc when done`
      : `Shaping ${L.name}: drag its outline. Shift pulls a wider part, Alt a tighter one. To morph, key Shape in the inspector, move the playhead and drag again. Esc when done`);
  }
  function leave() {
    const L = layer(); ed = null; cv.style.cursor = '';
    if (L) status(`Done shaping ${L.name}`);
    refresh(true, false);
  }
  function reset(L) {
    if (!L || L.type !== 'blob') return;
    write(L, blobForm()); refresh(); status(L.keys.form?.length ? `${L.name} is round again at ${fmtTime(time)}` : `${L.name} is round again`);
  }

  // the place on the outline nearest a point: a handle first, then anywhere along it
  function nearest(L, x, y) {
    const pts = outline(L);
    for (let h = 0; h < HANDLES; h++) { const [hx, hy] = pts[h * STEP]; if (Math.hypot(hx - x, hy - y) < tol(9)) return { d: 0, at: h * STEP }; }
    let best = null;
    for (let i = 0; i < N; i++) {
      const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % N], vx = bx - ax, vy = by - ay, l2 = vx * vx + vy * vy || 1;
      const u = Math.max(0, Math.min(1, ((x - ax) * vx + (y - ay) * vy) / l2)), d = Math.hypot(ax + vx * u - x, ay + vy * u - y);
      if (!best || d < best.d) best = { d, at: i + u };
    }
    return best;
  }
  // how much of a pull a point gets, by how far round the outline it is from where it is held
  const weight = (i, at, R) => { let d = Math.abs(i - at) % N; d = Math.min(d, N - d); return d >= R ? 0 : (Math.cos(Math.PI * d / R) + 1) / 2; };
  const reach = e => STEP * (e.shiftKey ? 3 : e.altKey ? .6 : 1.5);

  function down(e) {
    const L = layer(); if (!L || !visibleAt(L, time)) return false;
    const [x, y] = toCanvas(e), hit = nearest(L, x, y);
    if (!hit || hit.d > tol(10)) return false;
    const o = state(L, time), [lx, ly] = tp(matOf(L).inverse(), x, y);
    ed.drag = { at: hit.at, from: [lx, ly], start: formOf(L), w: o.w || 1, h: o.h || 1, moved: false };
    cv.style.cursor = 'grabbing'; return true;
  }
  function move(e) {
    const g = ed.drag, L = layer(); if (!g || !L) return;
    const [lx, ly] = tp(matOf(L).inverse(), ...toCanvas(e)), dx = (lx - g.from[0]) / g.w, dy = (ly - g.from[1]) / g.h, R = reach(e), f = g.start.slice();
    for (let i = 0; i < N; i++) { const w = weight(i, g.at, R); if (w) { f[i * 2] += dx * w; f[i * 2 + 1] += dy * w; } }
    write(L, f); g.moved = true; ed.hover = g.at; render();
  }
  function up() { const g = ed.drag; ed.drag = null; cv.style.cursor = 'grab'; if (g?.moved) refresh(); else render(); }
  function hover(e) {
    const L = layer(); if (!L) return;
    const [x, y] = toCanvas(e), hit = nearest(L, x, y), on = hit && hit.d <= tol(10), was = ed.hover;
    ed.hover = on ? hit.at : null; cv.style.cursor = on ? 'grab' : '';
    if (was !== ed.hover) render();
  }

  // ---------- on the canvas: the outline, its handles and the part a drag would move ----------
  const drawn = render;
  // eslint-disable-next-line no-global-assign
  render = function (showUI = true, ...a) { const r = drawn.call(this, showUI, ...a); if (showUI !== false && ed) overlay(); return r; };
  function overlay() {
    const L = layer(); if (!L) { ed = null; return; } if (!visibleAt(L, time)) return;
    const pts = outline(L), k = tol(1);
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.strokeStyle = 'rgba(76,141,255,.9)'; ctx.lineWidth = 1.5 * k; ctx.beginPath();
    pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.closePath(); ctx.stroke();
    if (ed.hover != null) {
      // the stretch of outline a drag from here pulls, thicker where it pulls more
      const R = STEP * 1.5; ctx.strokeStyle = 'rgba(76,141,255,.55)';
      for (let i = 0; i < N; i++) { const w = Math.min(weight(i, ed.hover, R), weight((i + 1) % N, ed.hover, R)); if (w <= 0) continue;
        ctx.lineWidth = (1.5 + 5 * w) * k; ctx.beginPath(); ctx.moveTo(...pts[i]); ctx.lineTo(...pts[(i + 1) % N]); ctx.stroke(); }
    }
    for (let h = 0; h < HANDLES; h++) {
      const [x, y] = pts[h * STEP]; ctx.beginPath(); ctx.arc(x, y, 4.5 * k, 0, Math.PI * 2);
      ctx.fillStyle = '#fff'; ctx.fill(); ctx.lineWidth = 1.5 * k; ctx.strokeStyle = '#4c8dff'; ctx.stroke();
    }
    if (ed.hover != null) {
      const i = Math.floor(ed.hover) % N, j = (i + 1) % N, u = ed.hover - Math.floor(ed.hover), x = pts[i][0] + (pts[j][0] - pts[i][0]) * u, y = pts[i][1] + (pts[j][1] - pts[i][1]) * u;
      ctx.beginPath(); ctx.arc(x, y, 6 * k, 0, Math.PI * 2); ctx.fillStyle = '#4c8dff'; ctx.fill(); ctx.lineWidth = 2 * k; ctx.strokeStyle = '#fff'; ctx.stroke();
    }
    ctx.restore();
  }

  // ---------- pointer and keys, before the canvas's own handling (which would select and move layers) ----------
  cv.addEventListener('pointerdown', e => {
    if (e.button !== 0 || !ed) return;
    if (down(e)) { e.stopImmediatePropagation(); e.preventDefault(); try { cv.setPointerCapture(e.pointerId); } catch {} }
    else leave();
  }, true);
  cv.addEventListener('pointermove', e => { if (!ed) return; if (ed.drag) { e.stopImmediatePropagation(); move(e); } else hover(e); }, true);
  cv.addEventListener('pointerup', e => { if (ed?.drag) { e.stopImmediatePropagation(); up(); } }, true);
  cv.addEventListener('pointerleave', () => { if (ed && !ed.drag && ed.hover != null) { ed.hover = null; render(); } });
  // a double-click on a blob shapes it
  function blobAt(x, y) {
    for (let i = S.layers.length - 1; i >= 0; i--) { const L = S.layers[i]; if (L.type !== 'blob' || L.locked || L.hidden || !visibleAt(L, time)) continue;
      const b = bounds(L, time), [lx, ly] = local(L, x, y); if (Math.abs(lx) <= b.w / 2 && Math.abs(ly) <= b.h / 2) return L; }
    return null;
  }
  cv.addEventListener('dblclick', e => {
    if (ed || (typeof Design !== 'undefined' && (Design.pen || Design.editing != null))) return;
    const L = blobAt(...toCanvas(e)); if (L) { e.stopImmediatePropagation(); edit(L); }
  }, true);
  addEventListener('keydown', e => {
    if (!ed || document.querySelector('.modal-wrap, .palette') || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable) return;
    const k = e.key, stop = () => { e.preventDefault(); e.stopImmediatePropagation(); };
    if (k === 'Escape' || k === 'Enter') { stop(); return leave(); }
    // while shaping, Delete would take the whole blob away
    if (k === 'Backspace' || k === 'Delete') { stop(); return status('Esc first to delete the blob; Reset in the inspector makes it round again'); }
  }, true);
  // the blob went (deleted, undone): stop shaping it
  const shown = renderProps;
  // eslint-disable-next-line no-global-assign
  renderProps = function (...a) { if (ed && !layer()) ed = null; return shown.apply(this, a); };

  const addCmd = (group, label, keys, run) => { const c = { group, label, keys: keys ? keys.split('|') : [], run }; COMMANDS.push(c); for (const k of c.keys) BINDINGS.set(k, c); };
  addCmd('Edit', 'Shape a blob by hand', '', () => { const L = cur(); if (L?.type === 'blob') edit(L); else status('Select a blob first'); });
  addCmd('Edit', 'Make the blob round again (here)', '', () => { const L = cur(); if (L?.type === 'blob') reset(L); else status('Select a blob first'); });

  // ---------- for agents ----------
  const find = ref => { const L = S.layers.find(l => l.id === +ref) || S.layers.find(l => l.name === ref); if (!L) throw new Error(`No layer ${JSON.stringify(ref)}. Call get_project for ids.`); return L; };
  Object.assign(LIVE.ops, {
    shape_blob: a => {
      const L = find(a.layer ?? a.id); if (L.type !== 'blob') throw new Error(`${L.name} is a ${L.type}, not a blob`);
      const t = a.at_time != null ? Math.max(0, Math.min(S.dur, +a.at_time)) : time, o = state(L, t);
      let f = a.reset ? blobForm() : formOf(L, t);
      if (a.form != null) { if (!Array.isArray(a.form) || a.form.length !== N * 2 || !a.form.every(n => isFinite(+n))) throw new Error(`form is ${N * 2} numbers: an x and a y for each of the ${N} outline points, as parts of the blob's width and height`); f = a.form.map(Number); }
      for (const p of a.pushes || []) {
        // an angle in the blob's own frame, 0 to the right and 90 down; the outline starts at the top and runs clockwise
        const ang = (+p.angle || 0) * Math.PI / 180, out = +p.out || 0, R = Math.max(1, Math.min(N / 2, (+p.spread || 45) / 360 * N));
        const at = ((((ang + Math.PI / 2) / (2 * Math.PI)) * N) % N + N) % N;
        for (let i = 0; i < N; i++) { const w = weight(i, at, R); if (!w) continue; const ai = i / N * 2 * Math.PI - Math.PI / 2;
          f[i * 2] += Math.cos(ai) * out * w / (o.w || 1); f[i * 2 + 1] += Math.sin(ai) * out * w / (o.h || 1); }
      }
      if (a.keyframe) setKey(L, 'form', t, tidy(f)); else write(L, f, t);
      refresh();
      status(`Agent: shaped ${L.name}${L.keys.form?.length ? ` at ${fmtTime(t)}` : ''}`);
      return { ok: true, layer: L.id, shaped: shaped(f), keyed_at: (L.keys.form || []).map(k => k.t),
        note: 'Key the shape at two or more times (keyframe: true, at_time) and the blob morphs between them; set_keyframes eases them like any property.' };
    },
  });

  return { edit, leave, reset, get editing() { return ed?.id ?? null; } };
})();
