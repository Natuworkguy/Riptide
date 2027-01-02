// Stepped motion: a layer that moves at a frame rate of its own, as hand-drawn animation on twos, stop motion or a
// choppy, low-frame-rate look, while the rest of the project stays smooth. Under Stepped motion: Moves at (Smooth, or
// 24 down to 4 times a second) holds each pose for its share of a second; a clip holds each picture the same way.
// Wobble moves the layer a little at random on each new pose (and Wobble turn turns it), the boil of things drawn
// again by hand each frame; the same each time it plays. A group steps everything in it. Agents use stepped_motion.
const StepTime = (() => {
  const KEYS = ['stepFps', 'stepJit', 'stepTurn'];
  Object.assign(DEFAULTS, { stepFps: '', stepJit: 0, stepTurn: 0 });
  Object.assign(LABEL, { stepFps: 'Moves at', stepJit: 'Wobble', stepTurn: 'Wobble turn' });
  FRAME_CHOICES.stepFps = [['', 'Smooth'], ['24', '24 a second'], ['15', '15 a second'], ['12', '12 a second (on twos)'], ['8', '8 a second (on threes)'], ['6', '6 a second'], ['4', '4 a second']];
  for (const [t, ks] of Object.entries(PROPS)) if (ks.includes('x') && t !== 'camera') ks.push(...KEYS);
  GROUPS.push(['Stepped motion', KEYS]);
  const rate = L => { const f = +L.p.stepFps; return f > 0 && f < 240 ? f : 0; };
  // the pose a time falls on: counted from the layer's own start, so its first frame is a pose
  function step(L, t) { const f = rate(L); if (!f) return null; const s = lin(L), k = Math.floor((t - s) * f + 1e-6); return { k, t: s + k / f }; }
  const hash = (a, b) => { let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  // the layer drawn at its pose's time, moved and turned a little for its wobble
  const draw0 = drawLayer;
  drawLayer = function (c, L, t) {
    const s = step(L, t); if (!s) return draw0(c, L, t);
    const jit = Math.max(0, +L.p.stepJit || 0), turn = Math.max(0, +L.p.stepTurn || 0);
    if (!jit && !turn) return draw0(c, L, s.t);
    const o = state(L, s.t), dx = (hash(s.k, L.id * 3 + 1) - .5) * 2 * jit, dy = (hash(s.k, L.id * 3 + 2) - .5) * 2 * jit, a = (hash(s.k, L.id * 3 + 3) - .5) * 2 * turn * Math.PI / 180;
    c.save(); c.translate(o.x + dx, o.y + dy); c.rotate(a); c.translate(-o.x, -o.y); const r = draw0(c, L, s.t); c.restore(); return r;
  };
  // when frames are made one by one (export), a stepped clip is put on its pose's picture
  const seek0 = seekVideos;
  seekVideos = async function (t, ...args) {
    const r = await seek0(t, ...args);
    if (args[0]) checkMovieExport(args[0]);
    await Promise.all(S.layers.filter(L => L.type === 'video' && rate(L) && visibleAt(L, t)).map(L => new Promise(res => {
      const v = videoEl(L), s = step(L, t); if (!v || !s) return res(); const ct = clipT(L, s.t); if (Math.abs(v.currentTime - ct) < .001 && v.readyState >= 2) return res();
      const done = () => { v.removeEventListener('seeked', done); clearTimeout(to); res(); }, to = setTimeout(done, 5000); v.addEventListener('seeked', done); v.currentTime = ct; })));
    return r;
  };
  // a clip holds the picture of each pose's first moment (kept, so it holds while the clip plays on)
  const held = new Map();
  (window.FRAME_FIXES ||= []).unshift((L, o, img, t) => {
    if (L.type !== 'video') return null; const s = step(L, t); if (!s) return null;
    const W = img.videoWidth || img.naturalWidth || img.width, H = img.videoHeight || img.naturalHeight || img.height; if (!W || !H) return null;
    let h = held.get(L.id); if (!h) { h = { c: document.createElement('canvas'), k: null, asset: null }; held.set(L.id, h); }
    if (h.k !== s.k || h.asset !== L.p.asset || h.c.width !== W || h.c.height !== H) { if (h.c.width !== W || h.c.height !== H) { h.c.width = W; h.c.height = H; }
      const g = h.c.getContext('2d'); g.clearRect(0, 0, W, H); g.drawImage(img, 0, 0, W, H); h.k = s.k; h.asset = L.p.asset; }
    return h.c;
  });
  LIVE.ops.stepped_motion = a => {
    const L = S.layers.find(l => l.id === +a.layer) || S.layers.find(l => l.name === String(a.layer)); if (!L) throw new Error(`No layer ${JSON.stringify(a.layer)}`);
    if (!PROPS[L.type]?.includes('stepFps')) throw new Error(`${L.name} cannot step`);
    if (a.fps != null) { const f = a.fps === 'smooth' || +a.fps === 0 ? '' : String(Math.round(+a.fps)); if (f && !FRAME_CHOICES.stepFps.some(([v]) => v === f)) throw new Error('fps is smooth, 24, 15, 12, 8, 6 or 4'); L.p.stepFps = f; }
    if (a.wobble != null) L.p.stepJit = Math.max(0, Math.min(50, +a.wobble || 0));
    if (a.wobble_turn != null) L.p.stepTurn = Math.max(0, Math.min(20, +a.wobble_turn || 0));
    refresh();
    return { ok: true, message: rate(L) ? `${L.name} moves at ${rate(L)} a second${+L.p.stepJit ? `, wobbling ${L.p.stepJit} px` : ''}${+L.p.stepTurn ? ` and ${L.p.stepTurn}°` : ''}` : `${L.name} moves smoothly`, layer: L.id };
  };
  return { step, rate };
})();
