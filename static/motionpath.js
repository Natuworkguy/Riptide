// Motion paths: a selected layer whose position is keyframed shows the way it travels on the canvas, a dot for every
// frame (close together where it is slow, far apart where it is quick), a square at each keyframe and a diamond in the
// middle of each stretch between two of them. Drag a square to move that keyframe's position. Drag a diamond to bend
// that stretch into a curve; double-click it to straighten it again. A bend is kept on the layer (L.mbend: [{t, dx,
// dy}], t the time of the keyframe the stretch starts at) and pushes the layer off the straight way most at the
// middle of the stretch, by (dx, dy) there, and not at all at its two keyframes. Layers inside a group show no path.
const MotionPath = (() => {
  const nodes = L => [...new Set([...(L.keys.x || []), ...(L.keys.y || [])].map(k => Math.round(k.t * 1000) / 1000))].sort((a, b) => a - b);
  const shows = L => !!L && L.parent == null && L.type !== 'camera' && nodes(L).length >= 2 && visibleAt(L, time);
  const bendAt = (L, t0) => (L.mbend || []).find(b => Math.abs(b.t - t0) < .005);
  // its handles move keyframes straight, so not where something else also moves it (following, physics, a formula)
  const editable = L => !L.locked && !L.p.link && !(L.p.phys && L.p.phys !== 'none') && !/^\s*(x|y)\s*=/m.test(String(L.ex || ''));

  // the push a bend gives at time T, added to the position the keyframes give
  function apply(L, t, o) {
    if (!L.mbend?.length) return o; const N = nodes(L); if (N.length < 2 || t <= N[0] || t >= N.at(-1)) return o;
    let i = 0; while (i < N.length - 2 && t >= N[i + 1]) i++;
    const b = bendAt(L, N[i]); if (!b) return o;
    const u = (t - N[i]) / (N[i + 1] - N[i]), f = 4 * u * (1 - u);
    return { ...o, x: o.x + b.dx * f, y: o.y + b.dy * f };
  }
  const posAt = (L, t) => { const o = state(L, t); return [o.x, o.y]; };
  // the handles on the canvas: squares at the keyframes, diamonds at the middle of each stretch
  function handles(L) {
    const N = nodes(L), out = N.map((t, i) => ({ kind: 'key', i, t, at: posAt(L, t) }));
    for (let i = 0; i < N.length - 1; i++) out.push({ kind: 'bend', i, t: N[i], tm: (N[i] + N[i + 1]) / 2, at: posAt(L, (N[i] + N[i + 1]) / 2) });
    return out;
  }

  // eslint-disable-next-line no-global-assign
  const render0 = render; render = function (showUI = true, ...a) {
    const r = render0.call(this, showUI, ...a);
    const L = cur(); if (!showUI || selLayers().length !== 1 || !shows(L)) return r;
    const k = S.w / (cv.getBoundingClientRect().width || 1), c = ctx, N = nodes(L), t0 = N[0], t1 = N.at(-1);
    const n = Math.min(2000, Math.max(2, Math.round((t1 - t0) * FPS) + 1)), pts = [];
    for (let i = 0; i < n; i++) pts.push(posAt(L, t0 + (t1 - t0) * i / (n - 1)));
    c.save(); c.setTransform(1, 0, 0, 1, 0, 0);
    c.beginPath(); pts.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y));
    c.strokeStyle = 'rgba(0,0,0,.45)'; c.lineWidth = 3 * k; c.stroke(); c.strokeStyle = '#4c8dff'; c.lineWidth = 1.2 * k; c.stroke();
    c.fillStyle = '#4c8dff'; for (const [x, y] of pts) { c.beginPath(); c.arc(x, y, 1.6 * k, 0, Math.PI * 2); c.fill(); }
    for (const h of handles(L)) {
      const [x, y] = h.at, s = (h.kind === 'key' ? 4.5 : 4) * k, on = drag?.h.kind === h.kind && drag?.h.i === h.i;
      c.beginPath(); if (h.kind === 'key') c.rect(x - s, y - s, s * 2, s * 2); else { c.moveTo(x, y - s * 1.3); c.lineTo(x + s * 1.3, y); c.lineTo(x, y + s * 1.3); c.lineTo(x - s * 1.3, y); c.closePath(); }
      c.fillStyle = on ? '#4c8dff' : h.kind === 'bend' && bendAt(L, h.t) ? '#cfe0ff' : '#ffffff'; c.fill(); c.lineWidth = 1.2 * k; c.strokeStyle = '#4c8dff'; c.stroke();
    }
    c.restore(); return r;
  };

  let drag = null, lastTap = null;
  const hit = (L, px, py) => { const k = S.w / (cv.getBoundingClientRect().width || 1); let best = null, bd = 9 * k;
    for (const h of handles(L)) { const d = Math.hypot(px - h.at[0], py - h.at[1]); if (d < bd) { bd = d; best = h; } } return best; };
  // a keyframe's position set to (x, y): an axis that is not keyed gets keys at every keyframe time first, so only
  // this one moves
  function moveKey(L, t, x, y) {
    const N = nodes(L);
    for (const [p, v] of [['x', x], ['y', y]]) {
      if (L.locked || fixed(L, p)) continue;
      if (!L.keys[p]?.length) { const was = L.p[p]; for (const tn of N) setKey(L, p, tn, was, 'linear'); }
      setKey(L, p, t, Math.round(v * 10) / 10);
    }
  }
  function setBend(L, t, dx, dy) {
    L.mbend = (L.mbend || []).filter(b => Math.abs(b.t - t) >= .005 && nodes(L).some(n => Math.abs(n - b.t) < .005));
    if (Math.hypot(dx, dy) > .5) L.mbend.push({ t, dx: Math.round(dx * 10) / 10, dy: Math.round(dy * 10) / 10 });
    if (!L.mbend.length) delete L.mbend;
  }
  cv.addEventListener('pointerdown', e => {
    if (e.button !== 0 || e.altKey) return;
    const L = cur(); if (selLayers().length !== 1 || !shows(L) || !editable(L)) return;
    const [px, py] = toCanvas(e), h = hit(L, px, py); if (!h) return;
    e.stopImmediatePropagation(); e.preventDefault();
    if (h.kind === 'bend' && lastTap && lastTap.i === h.i && performance.now() - lastTap.at < 400) { lastTap = null; setBend(L, h.t, 0, 0); refresh(); return status('Straightened that stretch of the path'); }
    lastTap = { i: h.i, at: performance.now() };
    const b = bendAt(L, h.t);
    drag = { h, L, x0: px, y0: py, base: h.kind === 'bend' ? [h.at[0] - (b?.dx || 0), h.at[1] - (b?.dy || 0)] : h.at, moved: false };
    cv.setPointerCapture(e.pointerId);
  }, true);
  cv.addEventListener('pointermove', e => {
    if (!drag) { const L = cur(); if (selLayers().length === 1 && shows(L) && editable(L)) { const [px, py] = toCanvas(e); cv.classList.toggle('overpath', !!hit(L, px, py)); } return; }
    e.stopImmediatePropagation();
    const [px, py] = toCanvas(e), { h, L } = drag; drag.moved = true;
    if (h.kind === 'key') moveKey(L, h.t, h.at[0] + px - drag.x0, h.at[1] + py - drag.y0);
    else setBend(L, h.t, px - drag.base[0], py - drag.base[1]);
    render();
  }, true);
  const end = e => { if (!drag) return; e.stopImmediatePropagation(); const { h, moved } = drag; drag = null; if (moved) { refresh(); status(h.kind === 'key' ? `Moved the keyframe at ${fmtTime(h.t)}` : 'Bent that stretch of the path'); } else render(); };
  cv.addEventListener('pointerup', end, true); cv.addEventListener('pointercancel', end, true);

  // agents
  const find = x => S.layers.find(l => l.id === +x) || S.layers.find(l => l.name === x);
  const r1 = v => Math.round(v * 10) / 10;
  Object.assign(LIVE.ops, {
    get_motion_path: a => {
      const L = find(a?.id ?? a?.layer); if (!L) throw new Error(`No layer ${JSON.stringify(a?.id ?? a?.layer)}. Call get_project for ids.`);
      const N = nodes(L); if (N.length < 2) return { ok: true, keyframes: N.map(t => ({ t, x: r1(posAt(L, t)[0]), y: r1(posAt(L, t)[1]) })), path: [], note: 'Its position is not keyed at two times or more, so it does not travel' };
      const step = Math.max(.02, +a?.step || .1), path = []; for (let t = N[0]; t <= N.at(-1) + 1e-9; t += step) { const [x, y] = posAt(L, t); path.push([+t.toFixed(3), r1(x), r1(y)]); }
      return { ok: true, keyframes: N.map(t => { const [x, y] = posAt(L, t); return { t, x: r1(x), y: r1(y) }; }), bends: (L.mbend || []).map(b => ({ from: b.t, by: [b.dx, b.dy] })), path };
    },
    bend_motion_path: a => {
      const L = find(a?.id ?? a?.layer); if (!L) throw new Error(`No layer ${JSON.stringify(a?.id ?? a?.layer)}. Call get_project for ids.`);
      const N = nodes(L); if (N.length < 2) throw new Error(`${L.name}'s position is not keyed at two times or more, so there is no path to bend`);
      const t = N.find(n => Math.abs(n - +a.from) < .005); if (t == null || t === N.at(-1)) throw new Error(`from: the time of the keyframe a stretch starts at, one of ${N.slice(0, -1).join(', ')}`);
      const by = a.by == null ? [0, 0] : a.by; if (!Array.isArray(by) || by.length !== 2 || !by.every(Number.isFinite)) throw new Error('by: [x, y] in pixels, how far the middle of the stretch moves off the straight way ([0, 0] straightens it)');
      setBend(L, t, by[0], by[1]); refresh();
      return { ok: true, message: Math.hypot(...by) > .5 ? `bent ${L.name}'s path from ${t}s by ${by.join(', ')} px at the middle` : `straightened ${L.name}'s path from ${t}s` };
    },
  });

  return { apply, nodes, handles, shows, editable };
})();
