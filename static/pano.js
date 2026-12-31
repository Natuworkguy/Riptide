// A 3D world filmed all round: its Projection (in the Lens section) can be 360 all round, the picture that 360 video
// players, VR headsets and video sites turn into a view you look about in (an equirectangular frame, twice as wide as
// it is tall); Dome, 180° up, the round picture a planetarium projects over its dome, the front at the bottom; or
// Little planet, the whole world seen as a small globe with the sky round it; or VR180, the half of the world in front
// in 3D, an eye each side, as two lenses side by side film it for headsets. The world is filmed in six directions
// from the camera, kept level (only its heading turns the view), and laid out on the frame. Lens effects that belong
// to a lens (depth of field, fringe, flares, light shafts, bloom) are left out, since an all round picture has no lens
// and they would show seams. A 360 or VR180 export to MP4 is marked as such, so players and video sites know it.
// Agents use world_projection.
const Pano = (() => {
  const on = o => !!o && (o.proj === 'sphere' || o.proj === 'dome' || o.proj === 'planet' || o.proj === 'vr180');
  // the six directions, each with the way up its picture: in front (-z), right, behind, left, up, down
  const FACES = [[0, 0, -1, 0, 1, 0], [1, 0, 0, 0, 1, 0], [0, 0, 1, 0, 1, 0], [-1, 0, 0, 0, 1, 0], [0, 1, 0, 0, 0, 1], [0, -1, 0, 0, 0, -1]]
    .map(([fx, fy, fz, ux, uy, uz]) => ({ f: [fx, fy, fz], u: [ux, uy, uz], r: [fy * uz - fz * uy, fz * ux - fx * uz, fx * uy - fy * ux] }));
  const cvs = FACES.map(() => document.createElement('canvas')), cvs2 = FACES.map(() => document.createElement('canvas')), OUT = document.createElement('canvas');
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  // what the frame needs from each direction (a dome never looks down), a little sharper than the frame, so laying it
  // out smooths its edges
  function faceSize(o, W, H) { return clamp(Math.ceil((o.proj === 'sphere' || o.proj === 'vr180' ? W / 4 : Math.min(W, H) / 2 * (o.proj === 'planet' ? 1.2 : 1)) * 1.25), 32, 2048); }
  function shoot(cam, o, W, H, one) {
    const T = window.RiptideThree, F = faceSize(o, W, H), vr = o.proj === 'vr180';
    // the faces each picture needs: a dome never looks down, VR180 never looks behind
    const need = FACES.map((_, i) => !(o.proj === 'dome' && i === 5) && !(vr && i === 2));
    // level: the camera's heading turns the view, its tilt and roll do not
    const dir = new T.Vector3(); cam.getWorldDirection(dir); const len = Math.hypot(dir.x, dir.z) || 1, sy = -dir.x / len, cy = -dir.z / len;
    const rot = v => [v[0] * cy + v[2] * sy, v[1], -v[0] * sy + v[2] * cy];
    const o2 = { ...o, dof: 0, fringe: 0, flare: 0, star: 0, streaks: 0, godrays: 0, bloom: 0, pov: false };
    // VR180 has two eyes, side by side, apart by Eyes cm (the world's units are centimetres)
    const right = rot([1, 0, 0]), half = vr ? clamp(+o.eyes || 6.4, 0, 200) / 2 : 0;
    const film = (dx, set) => { const px = [];
      for (let i = 0; i < 6; i++) {
        if (!need[i]) { px.push(null); continue; }
        const fc = FACES[i], f = rot(fc.f), u = rot(fc.u), c2 = new T.PerspectiveCamera(90, 1, cam.near, cam.far);
        c2.position.copy(cam.position); c2.position.x += right[0] * dx; c2.position.z += right[2] * dx;
        c2.up.set(u[0], u[1], u[2]); c2.lookAt(c2.position.x + f[0], c2.position.y + f[1], c2.position.z + f[2]);
        c2.userData = { ...cam.userData, dof: 0 }; c2.updateMatrixWorld(); c2.updateProjectionMatrix();
        const src = one(c2, o2, F), cv = set[i]; if (cv.width !== F || cv.height !== F) { cv.width = F; cv.height = F; }
        const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(src, 0, 0, F, F); px.push(g.getImageData(0, 0, F, F).data);
      }
      return px; };
    const eyes = vr ? [film(-half, cvs), film(half, cvs2)] : [film(0, cvs)];
    let px = eyes[0];
    if (OUT.width !== W || OUT.height !== H) { OUT.width = W; OUT.height = H; }
    const oc = OUT.getContext('2d'), img = oc.createImageData(W, H), d = img.data;
    // each pixel of the frame: the direction it looks in, the face that sees it, and its colour there
    const look = (dx, dy, dz, i4) => {
      const ax = Math.abs(dx), ay = Math.abs(dy), az = Math.abs(dz);
      const k = az >= ax && az >= ay ? (dz < 0 ? 0 : 2) : ax >= ay ? (dx > 0 ? 1 : 3) : (dy > 0 ? 4 : 5), P = px[k];
      if (!P) { d[i4 + 3] = 255; return; }
      const fc = FACES[k], fd = dx * fc.f[0] + dy * fc.f[1] + dz * fc.f[2], sx = (dx * fc.r[0] + dy * fc.r[1] + dz * fc.r[2]) / fd, sv = (dx * fc.u[0] + dy * fc.u[1] + dz * fc.u[2]) / fd;
      const x = clamp((sx + 1) / 2 * F - .5, 0, F - 1.001), y = clamp((1 - sv) / 2 * F - .5, 0, F - 1.001), x0 = x | 0, y0 = y | 0, u = x - x0, v = y - y0;
      const a = (y0 * F + x0) * 4, b = a + 4, c = a + F * 4, e = c + 4;
      for (let ch = 0; ch < 3; ch++) d[i4 + ch] = (P[a + ch] * (1 - u) + P[b + ch] * u) * (1 - v) + (P[c + ch] * (1 - u) + P[e + ch] * u) * v;
      d[i4 + 3] = 255;
    };
    if (vr) {
      // each eye half the frame across, from straight left of ahead to straight right of it, and from straight up to
      // straight down: the left eye on the left
      const E = W >> 1, sl = new Float32Array(E), cl = new Float32Array(E); for (let x = 0; x < E; x++) { const lon = ((x + .5) / E - .5) * Math.PI; sl[x] = Math.sin(lon); cl[x] = Math.cos(lon); }
      for (let k = 0; k < 2; k++) { px = eyes[k];
        for (let y = 0; y < H; y++) { const lat = Math.PI / 2 - (y + .5) / H * Math.PI, sp = Math.sin(lat), cp = Math.cos(lat);
          for (let x = 0; x < E; x++) look(sl[x] * cp, sp, -cl[x] * cp, (y * W + x + k * E) * 4); }
        if (W & 1) for (let y = 0; y < H; y++) d[(y * W + W - 1) * 4 + 3] = 255; }
    } else if (o.proj === 'sphere') {
      // across is all the way round (the middle in front), down from straight up to straight down
      const sl = new Float32Array(W), cl = new Float32Array(W); for (let x = 0; x < W; x++) { const lon = ((x + .5) / W - .5) * 2 * Math.PI; sl[x] = Math.sin(lon); cl[x] = Math.cos(lon); }
      for (let y = 0; y < H; y++) { const lat = Math.PI / 2 - (y + .5) / H * Math.PI, sp = Math.sin(lat), cp = Math.cos(lat);
        for (let x = 0; x < W; x++) look(sl[x] * cp, sp, -cl[x] * cp, (y * W + x) * 4); }
    } else {
      // round: a dome's middle is straight up and its edge the horizon all round, the front at the bottom (an even
      // fisheye, as dome masters are); a little planet's middle is straight down, the horizon a ring round it, the
      // sky out to the corners, in front at the top. The lens's length makes the planet bigger or smaller
      const R = Math.min(W, H) / 2, kz = 2 * 35 / clamp(+o.lens || 35, 6, 400);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const i4 = (y * W + x) * 4, nx = (x + .5 - W / 2) / R, ny = (y + .5 - H / 2) / R, r = Math.hypot(nx, ny) || 1e-9;
        if (o.proj === 'dome') { if (r > 1) { d[i4 + 3] = 255; continue; } const th = r * Math.PI / 2, s = Math.sin(th); look(nx / r * s, Math.cos(th), -ny / r * s, i4); }
        else { const th = 2 * Math.atan(kz * r), s = Math.sin(th); look(nx / r * s, -Math.cos(th), ny / r * s, i4); }
      }
    }
    oc.putImageData(img, 0, 0); return OUT;
  }
  // an export is marked as 360 video when a world drawn all round fills a frame twice as wide as it is tall
  function exportMeta() {
    if (typeof S === 'undefined' || Math.abs(S.w - 2 * S.h) > 2) return {};
    const W = S.layers.find(L => L.type === 'world' && !L.hidden && (L.p.proj === 'sphere' || L.p.proj === 'vr180') && !(L.p.boxed === true || L.p.boxed === 'true'));
    return W ? { spherical: W.p.proj === 'vr180' ? 'vr180' : 'equirect' } : {};
  }
  if (typeof LIVE !== 'undefined') Object.assign(LIVE.ops, {
    world_projection: a => {
      const L = S.layers.find(l => l.type === 'world' && (a?.world == null || String(l.id) === String(a.world) || l.name === a.world));
      if (!L) throw new Error(a?.world == null ? 'There is no 3D world' : `No world ${JSON.stringify(a.world)}`);
      const P = ['flat', 'sphere', 'vr180', 'dome', 'planet'], proj = a.projection ?? 'sphere'; if (!P.includes(proj)) throw new Error(`projection is ${P.join(', ')}`);
      if (a.size != null && !(+a.size >= 256 && +a.size <= 8192)) throw new Error('size is 256 to 8192 px across');
      commit(); delete L.keys.proj; L.p.proj = proj;
      // the frame's own shape for it: twice as wide as tall all round, square for a dome or a planet; the world fills it
      if (a.size != null && proj !== 'flat') { const w = Math.round(+a.size), h = proj === 'sphere' || proj === 'vr180' ? Math.round(w / 2) : w; resizeComp(w, h, 'keep'); }
      if (proj !== 'flat') { for (const k of ['x', 'y', 'w', 'h', 'scale', 'rotation']) delete L.keys[k]; Object.assign(L.p, { x: S.w / 2, y: S.h / 2, w: S.w, h: S.h, scale: 1, rotation: 0 }); }
      refresh(true);
      const two = Math.abs(S.w - 2 * S.h) <= 2, shape = proj === 'sphere' ? (two ? 'the frame is 2:1, so an MP4 export is marked as 360 video' : 'make the frame twice as wide as it is tall (size) for 360 players')
        : proj === 'vr180' ? (two ? 'the frame is 2:1, an eye each side, so an MP4 export is marked as VR180' : 'make the frame twice as wide as it is tall (size), an eye each side')
        : proj === 'flat' ? 'through the lens' : (S.w === S.h ? 'the frame is square' : 'a square frame suits it (size)');
      return { ok: true, world: L.name, projection: proj, frame: [S.w, S.h], note: shape };
    },
  });
  return { on, shoot, exportMeta, faceSize };
})();
