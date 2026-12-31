// Distort: a picture, clip or any layer bent as a whole. Under Distort: Kind (Off, Twirl, Bulge or pinch, Polar,
// Polar to flat, Wave, Ripple), Amount (-100 to 100: a turn of up to a whole circle for twirl, a bulge out or a pinch
// in, how far into the polar wrap, how high the waves or ripples), Radius % (how far from the middle a twirl, bulge or
// ripple reaches), Middle X % and Middle Y % (where its middle is, in the layer's box), Waves (how many across the box),
// Angle° (which way waves run) and Speed (waves or ripples that keep moving, cycles a second). Polar wraps the picture
// round its middle, its bottom edge in to a point and its top edge round the outside, as a flat panorama becomes a
// little planet (below 0 it goes the other way); Polar to flat opens a round picture out flat. Amount and the middle, radius and angle key, so a twirl can wind up or a picture can wrap into a
// circle over time. Pictures, clips, any layer, and adjustment layers for everything under them. Agents use distort.
const Distort = (() => {
  const KEYS = ['dKind', 'dAmt', 'dRadius', 'dX', 'dY', 'dWaves', 'dAngle', 'dSpeed'];
  Object.assign(DEFAULTS, { dKind: '', dAmt: 50, dRadius: 80, dX: 50, dY: 50, dWaves: 6, dAngle: 0, dSpeed: 0 });
  Object.assign(LABEL, { dKind: 'Kind', dAmt: 'Amount', dRadius: 'Radius %', dX: 'Middle X %', dY: 'Middle Y %', dWaves: 'Waves', dAngle: 'Angle°', dSpeed: 'Speed' });
  FRAME_CHOICES.dKind = [['', 'Off'], ['twirl', 'Twirl'], ['bulge', 'Bulge or pinch'], ['polar', 'Polar'], ['flat', 'Polar to flat'], ['wave', 'Wave'], ['ripple', 'Ripple']];
  ANIM.push('dAmt', 'dRadius', 'dX', 'dY', 'dWaves', 'dAngle');
  for (const [t, ks] of Object.entries(PROPS)) if (ks.includes('blur') && t !== 'group' && t !== 'camera') ks.push(...KEYS);
  GROUPS.push(['Distort', KEYS]);
  const KINDS = new Set(['twirl', 'bulge', 'polar', 'flat', 'wave', 'ripple']);
  const on = o => KINDS.has(o.dKind) && (+o.dAmt || 0) !== 0;
  (window.FINISH_WANTS ||= []).push(L => KINDS.has(L.p.dKind));
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

  // where each pixel of the result comes from: (x, y) in the box's own pixels, about its top left
  function mapper(o, box, t) {
    const W = Math.max(1, box.w), H = Math.max(1, box.h), cx = W * clamp(+o.dX, -100, 200) / 100, cy = H * clamp(+o.dY, -100, 200) / 100;
    const A = clamp(+o.dAmt || 0, -100, 100) / 100, R = Math.max(1, Math.min(W, H) / 2 * Math.max(1, +o.dRadius || 80) / 100), ph = 2 * Math.PI * (+o.dSpeed || 0) * (t || 0);
    switch (o.dKind) {
      case 'twirl': { const th = A * 2 * Math.PI; return (x, y) => { const dx = x - cx, dy = y - cy, r = Math.hypot(dx, dy); if (r >= R) return [x, y]; const f = 1 - r / R, a = -th * f * f, c = Math.cos(a), s = Math.sin(a); return [cx + dx * c - dy * s, cy + dx * s + dy * c]; }; }
      case 'bulge': { const e = A >= 0 ? 1 + A * 1.5 : 1 / (1 - A * 1.5); return (x, y) => { const dx = x - cx, dy = y - cy, r = Math.hypot(dx, dy); if (r >= R || r < 1e-6) return [x, y]; const k = Math.pow(r / R, e) * R / r; return [cx + dx * k, cy + dy * k]; }; }
      case 'polar': case 'flat': {
        const Rm = Math.hypot(Math.max(cx, W - cx), Math.max(cy, H - cy)) || 1, m = Math.abs(A);
        const polar = (x, y) => { const dx = x - cx, dy = y - cy, a = Math.atan2(dx, -dy); return [((a / (2 * Math.PI)) + .5 + 1) % 1 * W, H - Math.hypot(dx, dy) / Rm * H]; };
        const flat = (x, y) => { const a = (x / W - .5) * 2 * Math.PI, r = (1 - y / H) * Rm; return [cx + Math.sin(a) * r, cy - Math.cos(a) * r]; };
        const f = (o.dKind === 'polar') === (A > 0) ? polar : flat;
        return (x, y) => { const [u, v] = f(x, y); return [x + (u - x) * m, y + (v - y) * m]; }; }
      case 'wave': { const amp = A * .1 * Math.min(W, H), ang = (+o.dAngle || 0) * Math.PI / 180, dx = Math.cos(ang), dy = Math.sin(ang), lam = Math.max(2, (Math.abs(W * dx) + Math.abs(H * dy)) / Math.max(.1, +o.dWaves || 6));
        return (x, y) => { const s = Math.sin(2 * Math.PI * ((x - cx) * dx + (y - cy) * dy) / lam - ph) * amp; return [x - dy * s, y + dx * s]; }; }
      case 'ripple': { const amp = A * .05 * Math.min(W, H), lam = Math.max(2, R / Math.max(.1, +o.dWaves || 6));
        return (x, y) => { const dx = x - cx, dy = y - cy, r = Math.hypot(dx, dy); if (r >= R || r < 1e-6) return [x, y]; const s = Math.sin(2 * Math.PI * r / lam - ph) * amp * (1 - r / R) ** 2; return [x + dx / r * s, y + dy / r * s]; }; }
    }
    return null;
  }
  // A: the sheet; RG: the part of it to change; BOX: the layer's box on the sheet; K: sheet pixels to the layer's own
  function apply(A, rg, o, box, k, L, t) {
    if (!on(o) || rg.w < 2 || rg.h < 2) return;
    const f = mapper(o, box, t); if (!f) return;
    const W = rg.w, H = rg.h, img = A.c.getImageData(rg.x, rg.y, W, H), D = img.data, src = new Float32Array(W * H * 4);
    // read from the picture with its colours weighted by how solid they are, so edges do not darken
    for (let i = 0; i < W * H; i++) { const a = D[i * 4 + 3] / 255; src[i * 4] = D[i * 4] * a; src[i * 4 + 1] = D[i * 4 + 1] * a; src[i * 4 + 2] = D[i * 4 + 2] * a; src[i * 4 + 3] = a; }
    const ox = rg.x - box.x, oy = rg.y - box.y;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const [u, v] = f(x + ox + .5, y + oy + .5), sx = u - ox - .5, sy = v - oy - .5, i = (y * W + x) * 4;
      const x0 = Math.floor(sx), y0 = Math.floor(sy), fx = sx - x0, fy = sy - y0; let r = 0, g = 0, b = 0, a = 0;
      for (const [xx, yy, w] of [[x0, y0, (1 - fx) * (1 - fy)], [x0 + 1, y0, fx * (1 - fy)], [x0, y0 + 1, (1 - fx) * fy], [x0 + 1, y0 + 1, fx * fy]]) {
        if (w <= 0 || xx < 0 || yy < 0 || xx >= W || yy >= H) continue; const j = (yy * W + xx) * 4; r += src[j] * w; g += src[j + 1] * w; b += src[j + 2] * w; a += src[j + 3] * w; }
      if (a > 1e-4) { D[i] = r / a; D[i + 1] = g / a; D[i + 2] = b / a; D[i + 3] = Math.round(a * 255); } else { D[i] = D[i + 1] = D[i + 2] = 0; D[i + 3] = 0; }
    }
    A.c.putImageData(img, rg.x, rg.y);
  }
  (window.BOX_FIXES ||= []).push({ on, apply });

  LIVE.ops.distort = a => {
    const L = S.layers.find(l => String(l.id) === String(a?.layer) || l.name === a?.layer); if (!L) throw new Error(`No layer ${JSON.stringify(a?.layer)}`);
    if (!PROPS[L.type]?.includes('dKind')) throw new Error(`${L.name} cannot be distorted`);
    const kind = a.kind == null ? null : a.kind === 'off' ? '' : { twirl: 'twirl', bulge: 'bulge', pinch: 'bulge', polar: 'polar', polar_to_flat: 'flat', flat: 'flat', wave: 'wave', ripple: 'ripple' }[a.kind];
    if (kind === undefined) throw new Error('kind is twirl, bulge, polar, polar_to_flat, wave, ripple or off');
    const num = (v, lo, hi) => Math.max(lo, Math.min(hi, +v || 0));
    if (kind != null) L.p.dKind = kind; if (a.kind === 'pinch' && a.amount == null) L.p.dAmt = -Math.abs(+L.p.dAmt || 50);
    if (a.amount != null) L.p.dAmt = num(a.amount, -100, 100); if (a.radius != null) L.p.dRadius = num(a.radius, 1, 400);
    if (a.middle_x != null) L.p.dX = num(a.middle_x, -100, 200); if (a.middle_y != null) L.p.dY = num(a.middle_y, -100, 200);
    if (a.waves != null) L.p.dWaves = num(a.waves, .1, 200); if (a.angle != null) L.p.dAngle = num(a.angle, -360, 360); if (a.speed != null) L.p.dSpeed = num(a.speed, -20, 20);
    commit(); refresh();
    return { ok: true, message: `${L.name}: ${L.p.dKind ? FRAME_CHOICES.dKind.find(c => c[0] === L.p.dKind)[1] : 'not distorted'}`, kind: L.p.dKind || 'off', amount: L.p.dAmt, radius: L.p.dRadius };
  };
  return { KEYS, on, apply, mapper };
})();
