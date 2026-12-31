// A 3D world filmed in 3D, for 3D glasses, 3D TVs and headsets playing flat 3D video: its Stereo (in the Lens section)
// films it twice, from two eyes Eyes cm apart (6.4, as people's are), each looking through the lens. What stands at
// Screen at m (0 is where the camera looks, its subject) sits on the screen; nearer comes out of it, farther goes
// back into it. Red and cyan lays the two in one picture for paper glasses (red on the left eye); Side by side squeezes
// the left eye into the frame's left half and the right eye into its right half; Top and bottom puts the left eye over
// the right. The whole world in front in 3D for a headset is the VR180 projection (pano.js). Agents use world_stereo.
const Stereo = (() => {
  const MODES = [['none', 'Off'], ['anaglyph', 'Red and cyan glasses'], ['sbs', 'Side by side'], ['tb', 'Top and bottom']];
  const on = o => !!o && (o.stereo === 'anaglyph' || o.stereo === 'sbs' || o.stereo === 'tb');
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const EYE = [document.createElement('canvas'), document.createElement('canvas')], OUT = document.createElement('canvas');
  // each eye moved half the gap to its side and its picture slid so the two meet at the screen's distance (an off axis
  // lens, as a 3D rig does it, not two cameras turned in, which bends the edges apart)
  function eyeCam(cam, side, half, conv) {
    const c = cam.clone(); c.userData = { ...cam.userData }; c.translateX(side * half);
    c.filmOffset = (cam.filmOffset || 0) - side * half * c.getFilmWidth() / conv; c.updateProjectionMatrix(); c.updateMatrixWorld(); return c;
  }
  function shoot(cam, o, W, H, one) {
    const M = 100, half = clamp(+o.eyes || 6.4, 0, 200) / 2, conv = Math.max(10, +o.conv > 0 ? +o.conv * M : (cam.userData.focus || cam.userData.d || 500));
    const w = o.stereo === 'sbs' ? Math.max(1, W >> 1) : W, h = o.stereo === 'tb' ? Math.max(1, H >> 1) : H;
    for (let k = 0; k < 2; k++) {
      const src = one(eyeCam(cam, k ? 1 : -1, half, conv), w, h), cv = EYE[k]; if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
      cv.getContext('2d', { willReadFrequently: true }).drawImage(src, 0, 0, w, h);
    }
    if (OUT.width !== W || OUT.height !== H) { OUT.width = W; OUT.height = H; }
    const g = OUT.getContext('2d');
    if (o.stereo === 'sbs') { g.drawImage(EYE[0], 0, 0, w, H); g.drawImage(EYE[1], w, 0, W - w, H); return OUT; }
    if (o.stereo === 'tb') { g.drawImage(EYE[0], 0, 0, W, h); g.drawImage(EYE[1], 0, h, W, H - h); return OUT; }
    // red from the left eye, green and blue from the right
    const L = EYE[0].getContext('2d').getImageData(0, 0, W, H), R = EYE[1].getContext('2d').getImageData(0, 0, W, H), a = L.data, b = R.data;
    for (let i = 0; i < a.length; i += 4) { a[i + 1] = b[i + 1]; a[i + 2] = b[i + 2]; a[i + 3] = 255; }
    g.putImageData(L, 0, 0); return OUT;
  }
  if (typeof LIVE !== 'undefined') Object.assign(LIVE.ops, {
    world_stereo: a => {
      const L = S.layers.find(l => l.type === 'world' && (a?.world == null || String(l.id) === String(a.world) || l.name === a.world));
      if (!L) throw new Error(a?.world == null ? 'There is no 3D world' : `No world ${JSON.stringify(a.world)}`);
      const modes = MODES.map(m => m[0]), mode = a.mode ?? 'anaglyph'; if (!modes.includes(mode)) throw new Error(`mode is ${modes.join(', ')}`);
      if (a.eyes != null && !(+a.eyes >= 0 && +a.eyes <= 200)) throw new Error('eyes is 0 to 200 cm apart');
      if (a.screen != null && !(+a.screen >= 0 && +a.screen <= 100000)) throw new Error('screen is 0 (where the camera looks) to 100000 m');
      commit(); for (const k of ['stereo', 'eyes', 'conv']) delete L.keys[k];
      L.p.stereo = mode; if (a.eyes != null) L.p.eyes = +a.eyes; if (a.screen != null) L.p.conv = +a.screen; refresh(true);
      const pano = typeof Pano !== 'undefined' && Pano.on(L.p) && L.p.proj !== 'vr180';
      return { ok: true, world: L.name, mode, eyes: L.p.eyes ?? 6.4, screen: L.p.conv || 'where the camera looks', note: pano ? 'stereo is through the lens; this world is filmed all round, so use the vr180 projection for 3D' : undefined };
    },
  });
  return { on, shoot, MODES };
})();
