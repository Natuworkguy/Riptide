// Live camera: a layer that shows the computer's camera as it is now, for live visuals and performances, VJ sets,
// streams and installations. Add Live camera (the palette) and it is a layer like any other: move, size, mask, grade,
// blur, kaleidoscope, halftone, dither or key it, and every effect runs on the live picture. In its panel: Camera
// (front or back), Mirror (on by default, as a mirror shows you) and Fit (fill the box, or fit inside it). The browser
// asks once for the camera. Take a still (the palette, or the layer's right-click menu) keeps the frame of the moment
// as a picture layer over it. The canvas keeps drawing while a live camera shows, and the camera is let go when none
// does. It shows the camera as it is when it is drawn, exports included: to keep a take, record it. Agents use
// live_camera.
const LiveCam = (() => {
  const KEYS = ['camFacing', 'camMirror', 'camFit'];
  Object.assign(DEFAULTS, { camFacing: 'user', camMirror: true, camFit: 'cover' });
  Object.assign(LABEL, { camFacing: 'Camera', camMirror: 'Mirror', camFit: 'Fit' });
  FRAME_CHOICES.camFacing = [['user', 'Front (facing you)'], ['environment', 'Back']];
  FRAME_CHOICES.camFit = [['cover', 'Fill the box'], ['contain', 'Fit inside']];
  PROPS.live = [...FLAT, 'w', 'h', ...KEYS, ...PHYS];
  GROUPS.splice(1, 0, ['Live camera', KEYS]);
  (window.FLAGS || (window.FLAGS = new Set())).add('camMirror');
  NEW_LAYER.live = { w: 1280, h: 720, name: 'Live camera' };
  FRAMED_TYPES.add('live');
  ICON.live = ic('<rect x="2" y="4.5" width="8.5" height="7" rx="1.5"/><path d="M10.5 7l3.5-2v6l-3.5-2"/>');
  // ----- the camera itself, one stream for each way it faces -----
  const cams = new Map();                 // facing -> { video, stream, state: 'starting' | 'on' | 'none', why }
  function cam(facing) {
    let C = cams.get(facing); if (C) return C;
    C = { video: Object.assign(document.createElement('video'), { muted: true, playsInline: true, autoplay: true }), stream: null, state: 'starting', why: '' };
    cams.set(facing, C);
    if (!navigator.mediaDevices?.getUserMedia) { C.state = 'none'; C.why = 'This browser gives no camera here'; return C; }
    navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false })
      .then(async s => { C.stream = s; C.video.srcObject = s; try { await C.video.play(); } catch {} C.state = 'on'; wake(); })
      .catch(e => { C.state = 'none'; C.why = /denied|NotAllowed/i.test(e.name + e.message) ? 'The camera was not allowed: allow it for this page in the browser' : 'No camera was found'; status(C.why); render(); });
    return C;
  }
  function letGo(facing) { const C = cams.get(facing); if (!C) return; C.stream?.getTracks().forEach(t => t.stop()); cams.delete(facing); }
  const ready = C => C?.state === 'on' && C.video.readyState >= 2 && C.video.videoWidth > 0;
  // ----- drawing, centred on 0,0 at the layer's own size -----
  function draw(c, L, o) {
    const w = Math.max(1, +o.w || 1), h = Math.max(1, +o.h || 1), C = cam(o.camFacing === 'environment' ? 'environment' : 'user');
    if (!ready(C)) {
      c.save(); c.fillStyle = '#16181c'; c.fillRect(-w / 2, -h / 2, w, h); c.fillStyle = '#8b93a1'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.font = `${Math.max(12, Math.min(w, h) * .06)}px system-ui, sans-serif`; c.fillText(C.state === 'none' ? C.why : 'Starting the camera…', 0, 0, w * .9); c.restore(); return;
    }
    const vw = C.video.videoWidth, vh = C.video.videoHeight, k = o.camFit === 'contain' ? Math.min(w / vw, h / vh) : Math.max(w / vw, h / vh), dw = vw * k, dh = vh * k;
    c.save(); c.beginPath(); c.rect(-w / 2, -h / 2, w, h); c.clip(); if (o.camMirror) c.scale(-1, 1);
    c.drawImage(C.video, -dw / 2, -dh / 2, dw, dh); c.restore();
  }
  (window.DRAW_TYPES || (window.DRAW_TYPES = {})).live = (c, L, o) => draw(c, L, o);
  // ----- drawing on while a live camera shows; the camera let go a little after none does -----
  let looping = false, idle = 0;
  const showing = () => S.layers.filter(L => L.type === 'live' && !L.hidden);
  function wake() { if (!looping) { looping = true; requestAnimationFrame(tick); } }
  function tick() {
    const live = showing();
    if (!live.length) { if (++idle > 120) { for (const f of [...cams.keys()]) letGo(f); looping = false; idle = 0; return; } }
    else { idle = 0; const used = new Set(live.map(L => L.p.camFacing === 'environment' ? 'environment' : 'user')); for (const f of [...cams.keys()]) if (!used.has(f)) letGo(f);
      if (!playing && !exporting && document.visibilityState === 'visible' && live.some(L => ready(cams.get(L.p.camFacing === 'environment' ? 'environment' : 'user')))) render(); }
    requestAnimationFrame(tick);
  }
  const rendered = render;
  // eslint-disable-next-line no-global-assign
  render = function (...a) { const r = rendered.apply(this, a); if (!looping && S.layers.some(L => L.type === 'live' && !L.hidden)) wake(); return r; };
  // ----- a still of the moment, as a picture layer over the live one -----
  async function still(L) {
    const o = state(L, time), C = cams.get(o.camFacing === 'environment' ? 'environment' : 'user');
    if (!ready(C)) throw new Error('The camera is not showing yet');
    const vw = C.video.videoWidth, vh = C.video.videoHeight, c = document.createElement('canvas'); c.width = vw; c.height = vh; const g = c.getContext('2d');
    if (o.camMirror) { g.translate(vw, 0); g.scale(-1, 1); } g.drawImage(C.video, 0, 0);
    const blob = await new Promise(r => c.toBlob(r, 'image/png')), stamp = new Date().toTimeString().slice(0, 8).replace(/:/g, '.');
    const [id] = await addAssets([new File([blob], `Camera still ${stamp}.png`, { type: 'image/png' })]);
    // the still sits where the live picture is, filling the same box the same way
    const w = +o.w, h = +o.h, k = o.camFit === 'contain' ? Math.min(w / vw, h / vh) : Math.max(w / vw, h / vh);
    const P = makeLayer('image', { asset: id, x: L.p.x, y: L.p.y, w: o.camFit === 'contain' ? vw * k : w, h: o.camFit === 'contain' ? vh * k : h, rotation: L.p.rotation, scale: L.p.scale }, `Still ${stamp}`);
    // over the live layer
    const i = S.layers.indexOf(P), j = S.layers.indexOf(L); if (i >= 0 && j >= 0 && i !== j + 1) { S.layers.splice(i, 1); S.layers.splice(S.layers.indexOf(L) + 1, 0, P); }
    setSelection([P.id]); commit(); refresh(); return P;
  }
  const addCmd = (group, label, run_) => COMMANDS.push({ group, label, keys: [], run: run_ });
  addCmd('Add', 'Live camera (the camera as it is now, for live visuals)', () => { NEW_LAYER.live.w = S.w; NEW_LAYER.live.h = S.h; newLayer('live'); });
  addCmd('Layer', 'Take a still from the live camera', async () => { const L = cur()?.type === 'live' ? cur() : showing()[0]; if (!L) return status('Add a live camera first');
    try { const P = await still(L); status(`${P.name} is a picture over the live camera`); } catch (e) { status(e.message); } });
  const items = L => L?.type === 'live' ? [{ label: 'Take a still', act: () => still(L).then(P => status(`${P.name} is a picture over the live camera`)).catch(e => status(e.message)) }] : [];
  Object.assign(LIVE.ops, {
    // LAYER: a live camera layer (made if left out); FACING: front or back; MIRROR; FIT: fill or inside; STILL: keep the
    // frame of the moment as a picture layer
    live_camera: async a => {
      let L = a.layer != null ? (S.layers.find(l => l.id === +a.layer) || S.layers.find(l => l.name === a.layer)) : null;
      if (a.layer != null && !L) throw new Error(`No layer ${JSON.stringify(a.layer)}`);
      if (L && L.type !== 'live') throw new Error(`${L.name} is not a live camera`);
      if (a.facing != null && !['front', 'back'].includes(a.facing)) throw new Error('facing is front or back');
      if (a.fit != null && !['fill', 'inside'].includes(a.fit)) throw new Error('fit is fill or inside');
      if (!L) { L = makeLayer('live', { ...NEW_LAYER.live, w: S.w, h: S.h, x: S.w / 2, y: S.h / 2 }, a.name || 'Live camera'); }
      if (a.facing != null) L.p.camFacing = a.facing === 'back' ? 'environment' : 'user';
      if (a.mirror != null) L.p.camMirror = !!a.mirror; if (a.fit != null) L.p.camFit = a.fit === 'inside' ? 'contain' : 'cover';
      commit(); refresh();
      if (a.still) { for (let i = 0; i < 40 && !ready(cams.get(L.p.camFacing)); i++) await new Promise(r => setTimeout(r, 100)); const P = await still(L); return { ok: true, message: `${P.name} kept as a picture`, layer: P.id }; }
      const C = cams.get(L.p.camFacing);
      return { ok: true, message: `${L.name}: ${C?.state === 'none' ? C.why : ready(C) ? 'live' : 'starting'}`, layer: L.id };
    },
  });
  return { draw, still, items, get cams() { return cams; } };
})();
