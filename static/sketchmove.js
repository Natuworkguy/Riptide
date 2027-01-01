// Record a move: drag a layer round the canvas while the timeline plays, and the way you moved it becomes its
// keyframes, as a motion app's motion sketch does: a bee's wandering flight, a hand-held camera's drift, a ball
// bounced in time to the music. Record a move (right-click a layer, or the palette) asks for the speed (real time,
// with the sound, or half or a quarter speed for fiddly moves), then the next drag of that layer records from the
// playhead until you let go (or the timeline ends). The keys between the start and the end are replaced; keys before
// and after stay. The recording is smoothed and thinned to the fewest keys that keep its shape (Smoothing, a little
// to a lot). Esc while recording puts everything back. Agents use record_move with a list of points and times.
const SketchMove = (() => {
  let armed = null;      // { id, speed, smooth }
  let rec = null;        // { L, t0, start, pts: [[t, x, y]], dx, dy, keys, raf }
  const r2 = v => Math.round(v * 100) / 100;

  // the fewest points that keep the path's shape: Ramer-Douglas-Peucker on (time, x, y), time weighted so a pause
  // keeps its keys
  function thin(pts, tol) {
    if (pts.length < 3) return pts;
    const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
    const st = [[0, pts.length - 1]];
    while (st.length) {
      const [a, b] = st.pop(); let best = -1, bd = tol;
      const [ta, xa, ya] = pts[a], [tb, xb, yb] = pts[b], span = tb - ta || 1e-9;
      for (let i = a + 1; i < b; i++) { const [t, x, y] = pts[i], k = (t - ta) / span, d = Math.hypot(x - (xa + (xb - xa) * k), y - (ya + (yb - ya) * k)); if (d > bd) { bd = d; best = i; } }
      if (best > 0) { keep[best] = 1; st.push([a, best], [best, b]); }
    }
    return pts.filter((_, i) => keep[i]);
  }
  // a little smoothing first: each point the average of its neighbours within W samples
  function smooth(pts, w) {
    if (w < 1) return pts;
    return pts.map((p, i) => { let sx = 0, sy = 0, n = 0; for (let j = Math.max(0, i - w); j <= Math.min(pts.length - 1, i + w); j++) { sx += pts[j][1]; sy += pts[j][2]; n++; } return i === 0 || i === pts.length - 1 ? p : [p[0], sx / n, sy / n]; });
  }
  // the recording into keys: the layer's own keys between the first and last moment replaced, the rest kept
  function write(L, pts, smoothing = 1) {
    if (pts.length < 2) throw new Error('The move was too short to record');
    const sm = smooth(pts, [0, 2, 4, 8][Math.max(0, Math.min(3, smoothing))]), tol = [.5, 1.5, 3, 6][Math.max(0, Math.min(3, smoothing))];
    const kept = thin(sm, tol), t0 = kept[0][0], t1 = kept[kept.length - 1][0];
    for (const k of ['x', 'y']) { L.keys[k] = (L.keys[k] || []).filter(q => q.t < t0 - 1e-6 || q.t > t1 + 1e-6); if (!L.keys[k].length) delete L.keys[k]; }
    for (const [t, x, y] of kept) { setKey(L, 'x', t, r2(x), 'linear'); setKey(L, 'y', t, r2(y), 'linear'); }
    return { keys: kept.length, from: t0, to: t1, samples: pts.length };
  }

  const speedOf = s => /quarter|1\/4|0?\.25/.test(s) ? .25 : /half|1\/2|0?\.5/.test(s) ? .5 : 1;
  async function arm(L) {
    if (!L) return status('Select a layer to record a move for');
    if (L.locked) return status(`${L.name} is locked`);
    const v = await UI.prompt('Speed to record at: real (with the sound), half, or quarter', 'real', 'Ready'); if (v == null) return;
    armed = { id: L.id, speed: speedOf(String(v).toLowerCase()), smooth: 1 };
    status(`Drag ${L.name} on the canvas: it records from ${fmtTime(time)}${armed.speed < 1 ? ` at ${armed.speed === .5 ? 'half' : 'a quarter'} speed` : ' as it plays'} until you let go. Esc to stop`);
  }
  function tickRec() {
    if (!rec) return;
    if (rec.speed < 1) { time = Math.min(S.dur, rec.t0 + (performance.now() - rec.start) / 1000 * rec.speed); render(); }
    if (time >= S.dur - 1e-3 && rec) { finish(); return; }
    rec.raf = requestAnimationFrame(tickRec);
  }
  function begin(L, e) {
    const [px, py] = toCanvas(e), o = state(L, time);
    rec = { L, t0: time, start: performance.now(), speed: armed.speed, smoothing: armed.smooth, pts: [[time, o.x, o.y]], dx: o.x - px, dy: o.y - py,
      keys: { x: L.keys.x ? L.keys.x.map(k => ({ ...k })) : null, y: L.keys.y ? L.keys.y.map(k => ({ ...k })) : null }, p: { x: L.p.x, y: L.p.y } };
    armed = null;
    // while recording the layer goes where the pointer is, through its own place, not its keys
    delete L.keys.x; delete L.keys.y; L.p.x = o.x; L.p.y = o.y;
    if (rec.speed === 1 && !playing) togglePlay();
    rec.raf = requestAnimationFrame(tickRec);
  }
  function finish(cancel = false) {
    if (!rec) return; const R = rec; rec = null; cancelAnimationFrame(R.raf);
    // the layer as it was before stopping (stopping saves a step of undo, which should be the state before the move)
    const L = R.L; L.p.x = R.p.x; L.p.y = R.p.y; if (R.keys.x) L.keys.x = R.keys.x; else delete L.keys.x; if (R.keys.y) L.keys.y = R.keys.y; else delete L.keys.y;
    if (playing) togglePlay();
    if (cancel) { refresh(); status('Recording stopped: nothing changed'); return null; }
    try { const r = write(L, R.pts, R.smoothing); time = r.from; refresh(); status(`${L.name}'s move recorded from ${fmtTime(r.from)} to ${fmtTime(r.to)} as ${r.keys} keys`); return r; }
    catch (e) { refresh(); status(e.message); return null; }
  }
  cv.addEventListener('pointerdown', e => {
    if (!armed || e.button) return; const L = S.layers.find(l => l.id === armed.id); if (!L) { armed = null; return; }
    e.stopImmediatePropagation(); e.preventDefault(); try { cv.setPointerCapture(e.pointerId); } catch {}
    begin(L, e);
  }, true);
  cv.addEventListener('pointermove', e => {
    if (!rec) return; e.stopImmediatePropagation();
    const [px, py] = toCanvas(e), x = px + rec.dx, y = py + rec.dy; rec.L.p.x = x; rec.L.p.y = y;
    const t = time; if (t > rec.pts[rec.pts.length - 1][0] + 1e-4) rec.pts.push([t, x, y]); else rec.pts[rec.pts.length - 1] = [rec.pts[rec.pts.length - 1][0], x, y];
    if (!playing) render();
  }, true);
  cv.addEventListener('pointerup', e => { if (!rec) return; e.stopImmediatePropagation(); finish(); }, true);
  addEventListener('keydown', e => { if ((rec || armed) && e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); if (rec) finish(true); else { armed = null; status('Recording stopped'); } } }, true);

  const items = L => L && L.type !== 'camera' ? [{ label: 'Record a move…', act: () => arm(L) }] : [];
  const addCmd = (group, label, keys, run_) => { const c = { group, label, keys: keys ? keys.split('|') : [], run: run_ }; COMMANDS.push(c); for (const k of c.keys) BINDINGS.set(k, c); };
  addCmd('Animate', 'Record a move: drag the selected layer while it plays', '', () => arm(cur()));

  Object.assign(LIVE.ops, {
    record_move: a => {
      const L = S.layers.find(l => l.id === +a.layer) || S.layers.find(l => l.name === a.layer); if (!L) throw new Error(`No layer ${JSON.stringify(a.layer)}`);
      if (!Array.isArray(a.points) || a.points.length < 2) throw new Error('points is a list of at least two [time, x, y]');
      const pts = a.points.map(p => Array.isArray(p) ? p.map(Number) : [+p.t, +p.x, +p.y]);
      if (pts.some(p => p.length < 3 || p.some(v => !isFinite(v)))) throw new Error('each point is [time, x, y], numbers');
      pts.sort((p, q) => p[0] - q[0]);
      if (pts[0][0] < 0 || pts[pts.length - 1][0] > S.dur) throw new Error(`times are within the timeline, 0 to ${S.dur} s`);
      const r = write(L, pts, a.smoothing ?? 1); refresh();
      return { ok: true, message: `${L.name}'s move from ${r.from}s to ${r.to}s as ${r.keys} keys`, ...r };
    },
  });
  return { arm, thin, smooth, write, items, get armed() { return armed; }, get recording() { return !!rec; } };
})();
