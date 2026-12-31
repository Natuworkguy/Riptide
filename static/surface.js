// On a surface: a logo, a print or words laid on a photo of cloth, paper, a wall or a can take that surface's folds
// and light, as a mockup does. Follow the folds bends the layer by the surface's own shading (where the cloth turns
// toward the light the print moves one way, into a fold's shadow the other), and Take its light darkens the layer in
// the shadows of the folds and lifts it in their highlights, with the weave's fine texture coming through. The
// surface is whatever is under the layer, so it works on a photo, a clip or a 3D render. Right-click a layer over a
// picture, Put it on the surface, for a ready start. Agents use on_surface.
const Surface = (() => {
  const KEYS = ['srfBend', 'srfShade', 'srfSize'];
  Object.assign(DEFAULTS, { srfBend: 0, srfShade: 0, srfSize: 120 });
  Object.assign(LABEL, { srfBend: 'Follow folds px', srfShade: 'Take its light %', srfSize: 'Fold size px' });
  ANIM.push(...KEYS);
  for (const [t, ks] of Object.entries(PROPS)) if (ks.includes('blur') && t !== 'adjust' && t !== 'camera' && !ks.includes('srfBend')) ks.push(...KEYS);
  GROUPS.push(['On a surface', KEYS]);
  const on = o => Math.abs(+o.srfBend || 0) > .01 || +o.srfShade > 0;
  (window.FINISH_WANTS ||= []).push(L => on(L.p) || !!L.keys.srfBend?.length || !!L.keys.srfShade?.length);
  const blur = (A, W, H, R) => { R = Math.max(1, Math.round(R)); let B = A; for (let i = 0; i < 3; i++) B = Subject.boxMean(B, W, H, Math.max(1, Math.round(R / 1.7))); return B; };
  function apply(a, under, rg, o, L, k = 1) {
    if (!on(o) || !under || rg.w < 3 || rg.h < 3) return;
    const W = rg.w, H = rg.h, N = W * H, img = a.getImageData(rg.x, rg.y, W, H), D = img.data, U = under.getImageData(rg.x, rg.y, W, H).data;
    // the surface's brightness: lightly smoothed (its folds and weave), and very smoothed (its overall light)
    const Y = new Float32Array(N); for (let i = 0; i < N; i++) Y[i] = (.299 * U[i * 4] + .587 * U[i * 4 + 1] + .114 * U[i * 4 + 2]) / 255 + .02;
    const size = Math.max(4, (+o.srfSize || 120) * k), Ys = blur(Y, W, H, Math.max(1, k)), Yf = blur(Y, W, H, size / 8), Yb = blur(Y, W, H, size);
    const bend = (+o.srfBend || 0) * k, shade = Math.max(0, Math.min(150, +o.srfShade || 0)) / 100;
    let src = D;
    if (Math.abs(bend) > .01) {
      // pushed by the folds' shading: lighter than its surroundings one way, darker the other, along the fall of the light
      src = new Uint8ClampedArray(D.length);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const i = y * W + x, d = Math.max(-1, Math.min(1, (Yf[i] - Yb[i]) / Math.max(.05, Yb[i]) * 2)), sx = x - d * bend, sy = y - d * bend;
        const x0 = Math.floor(sx), y0 = Math.floor(sy), fx = sx - x0, fy = sy - y0;
        for (let c = 0; c < 4; c++) { let v = 0;
          for (const [xx, yy, w] of [[x0, y0, (1 - fx) * (1 - fy)], [x0 + 1, y0, fx * (1 - fy)], [x0, y0 + 1, (1 - fx) * fy], [x0 + 1, y0 + 1, fx * fy]]) if (w > 0 && xx >= 0 && yy >= 0 && xx < W && yy < H) v += D[(yy * W + xx) * 4 + c] * w;
          src[i * 4 + c] = v; } }
    }
    if (shade > 0) {
      // the layer takes the surface's light as it changes from place to place: its shadows, highlights and weave
      for (let i = 0; i < N; i++) { if (!src[i * 4 + 3]) continue; const f = Math.max(0, 1 + (Ys[i] / Yb[i] - 1) * shade);
        src[i * 4] = src[i * 4] * f; src[i * 4 + 1] = src[i * 4 + 1] * f; src[i * 4 + 2] = src[i * 4 + 2] * f; }
    }
    if (src !== D) D.set(src);
    a.putImageData(img, rg.x, rg.y);
  }
  (window.SHEET_FIXES ||= []).push(apply);
  // a ready start: the folds followed by a little, all of the light taken
  const overPicture = L => { const i = S.layers.indexOf(L), b = canvasBox(L, time); return S.layers.slice(0, i).some(P => ['image', 'video'].includes(P.type) && visibleAt(P, time) && (() => { const q = canvasBox(P, time); return Math.abs(q.x - b.x) < q.ex + b.ex && Math.abs(q.y - b.y) < q.ey + b.ey; })()); };
  function put(L, o = {}) { L.p.srfBend = o.bend ?? 10; L.p.srfShade = o.shade ?? 90; L.p.srfSize = o.size ?? 120; commit(); refresh(true); return L; }
  (window.LAYER_MENU ||= []).push(L => L && PROPS[L.type]?.includes('srfBend') && !['image', 'video'].includes(L.type) && overPicture(L) ? [{ label: 'Put it on the surface', act: () => { put(L); status(`${L.name} now follows the folds and light of what is under it: change it under On a surface`); } }] : []);
  LIVE.ops.on_surface = a => {
    const L = S.layers.find(l => String(l.id) === String(a?.layer) || l.name === a?.layer) || (a?.layer == null ? cur() : null); if (!L) throw new Error(`No layer ${JSON.stringify(a?.layer)}`);
    if (!PROPS[L.type]?.includes('srfBend')) throw new Error(`${L.name} cannot lie on a surface`);
    const num = (v, lo, hi) => Math.max(lo, Math.min(hi, +v || 0));
    put(L, { bend: a?.bend != null ? num(a.bend, -60, 60) : undefined, shade: a?.light != null ? num(a.light, 0, 150) : undefined, size: a?.fold_size != null ? num(a.fold_size, 4, 400) : undefined });
    return { ok: true, layer: L.id, bend: L.p.srfBend, light: L.p.srfShade, fold_size: L.p.srfSize };
  };
  return { apply, on, put };
})();
