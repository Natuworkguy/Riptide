// Lens flares: a layer that is the light a bright source throws into a lens. The layer's place is the source; the glow,
// rays and halo sit on it, and the lens's ghosts (rings, discs and the aperture's six-sided shapes) line up through
// the middle of the frame, so they swing round as the source moves. Five lenses: a zoom (many ghosts), a wide prime,
// a long prime (a big rainbow ring), an anamorphic one (a long blue streak and oval ghosts) and the sun (a soft glow
// and fine rays). It is drawn with Screen, so it only lightens what is under it, and fades as the source leaves the
// frame. A flare can follow a tracked point or another layer, and be put on the brightest spot of the picture under
// it. Agents use lens_flare.
const Flare = (() => {
  const KIND = [['zoom', 'Zoom lens'], ['prime', 'Wide prime'], ['long', 'Long prime'], ['streak', 'Anamorphic streak'], ['sun', 'Sun']];
  const KEYS = ['flareKind', 'fill', 'flareBright', 'flareSize', 'flareRays', 'flareGhosts', 'flareSeed'];
  Object.assign(DEFAULTS, { flareKind: 'zoom', flareBright: 100, flareSize: 100, flareRays: 100, flareGhosts: 100, flareSeed: 1 });
  Object.assign(LABEL, { flareKind: 'Lens', flareBright: 'Brightness %', flareSize: 'Size %', flareRays: 'Rays %', flareGhosts: 'Ghosts %', flareSeed: 'Variation' });
  FRAME_CHOICES.flareKind = KIND;
  PROPS.flare = [...FLAT, 'w', 'h', ...KEYS];
  GROUPS.splice(1, 0, ['Lens flare', KEYS]);
  (window.GROUP_SHOW ||= {})['Lens flare'] = L => L.type === 'flare';
  ANIM.push('flareBright', 'flareSize', 'flareRays', 'flareGhosts');
  NEW_LAYER.flare = { w: 120, h: 120, fill: '#ffd8a8', name: 'Lens flare' };
  if (typeof ICON !== 'undefined' && typeof ic === 'function') ICON.flare = ic('<circle cx="5" cy="5" r="2.2"/><path d="M5 1v8M1 5h8"/><circle cx="10.5" cy="10.5" r="1.6"/><circle cx="13.2" cy="13.2" r=".9"/>');
  // each lens's ghosts: where on the line through the middle (0 the source, 1 the middle, 2 the far side), how big
  // (a share of the frame's shorter side), the colour, the shape (disc, ring or hex) and how strong
  const GHOSTS = {
    zoom: [[.35, .02, '#ffcf6b', 'disc', .5], [.55, .05, '#6bff9a', 'hex', .22], [.8, .012, '#ffffff', 'disc', .5], [1.15, .03, '#9a7bff', 'hex', .25], [1.3, .08, '#4dd4ff', 'ring', .18],
      [1.45, .016, '#ff8a5c', 'disc', .45], [1.62, .045, '#ffd25c', 'hex', .2], [1.8, .11, '#7bffcf', 'disc', .07], [2.0, .025, '#ff6bd6', 'hex', .3], [2.25, .06, '#6b9aff', 'ring', .15]],
    prime: [[.5, .03, '#ffd9a0', 'hex', .2], [1.2, .02, '#a0ffd0', 'disc', .3], [1.5, .07, '#a0c4ff', 'hex', .14], [1.9, .015, '#ffb0a0', 'disc', .35], [2.15, .1, '#ffe6a0', 'ring', .08]],
    long: [[.7, .02, '#ffe0b0', 'disc', .35], [1.35, .05, '#b0ffcf', 'disc', .14], [1.75, .03, '#b0c8ff', 'hex', .22], [2.1, .09, '#ffd0b0', 'disc', .08]],
    streak: [[.45, .03, '#7fb4ff', 'oval', .28], [.9, .015, '#ffffff', 'oval', .4], [1.3, .05, '#5aa0ff', 'oval', .2], [1.7, .025, '#9fd0ff', 'oval', .3], [2.05, .08, '#4f7fff', 'oval', .12]],
    sun: [[.6, .015, '#fff1c0', 'disc', .3], [1.3, .035, '#c0ffe0', 'hex', .12], [1.8, .02, '#ffd0a0', 'disc', .2]],
  };
  const LOOK = {   // glow size, core, rays (count, length), halo (radius, width, rainbow), streak (length, height, colour)
    zoom: { glow: .22, core: .035, rays: 8, rayLen: .32, halo: .26, haloW: .025, rainbow: false, streak: .5, streakH: .004, streakCol: null },
    prime: { glow: .2, core: .03, rays: 6, rayLen: .28, halo: .34, haloW: .02, rainbow: false, streak: 0 },
    long: { glow: .3, core: .04, rays: 4, rayLen: .22, halo: .42, haloW: .05, rainbow: true, streak: 0 },
    streak: { glow: .16, core: .03, rays: 0, rayLen: 0, halo: 0, haloW: 0, rainbow: false, streak: 1.3, streakH: .012, streakCol: '#6aa8ff' },
    sun: { glow: .42, core: .06, rays: 14, rayLen: .5, halo: .3, haloW: .015, rainbow: false, streak: 0 },
  };
  const rgba = (hex, a) => { const c = (hex || '#fff').replace('#', ''), v = c.length === 3 ? c.split('').map(x => x + x).join('') : c.slice(0, 6), n = parseInt(v, 16) || 0xffffff;
    return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${Math.max(0, Math.min(1, a)).toFixed(4)})`; };
  const rnd = s => () => (s = (s * 16807) % 2147483647) / 2147483647;
  function draw(c, L, o) {
    const look = LOOK[o.flareKind] || LOOK.zoom, ghosts = GHOSTS[o.flareKind] || GHOSTS.zoom, tint = resolveColor(o.fill) || '#ffd8a8';
    const D = Math.min(S.w, S.h) * Math.max(0, +o.flareSize || 0) / 100, br = Math.max(0, +o.flareBright || 0) / 100; if (!(D > 0) || !(br > 0)) return;
    // the frame drawn straight: back out the layer's own turn and size, so the ghosts line up through the frame's middle
    const sc = (o.scale || 1) * (o.sx || 1), sy = (o.scale || 1) * (o.sy || 1);
    c.save(); c.scale(1 / (sc || 1), 1 / (sy || 1)); c.rotate(-(o.rotation || 0) * Math.PI / 180);
    const mx = S.w / 2 - o.x, my = S.h / 2 - o.y;
    // past the frame's edge it fades out over a fifth of the frame
    const out = Math.max(0, -o.x, o.x - S.w, -o.y, o.y - S.h), fade = br * Math.max(0, 1 - out / (Math.min(S.w, S.h) * .2)); if (fade <= 0) { c.restore(); return; }
    const R = rnd(Math.max(1, Math.round(+o.flareSeed || 1)) * 7919);
    c.globalCompositeOperation = 'lighter';
    // the glow round the source, and its white-hot core
    const gr = D * look.glow, g1 = c.createRadialGradient(0, 0, 0, 0, 0, gr);
    g1.addColorStop(0, rgba(tint, .85 * fade)); g1.addColorStop(.25, rgba(tint, .32 * fade)); g1.addColorStop(1, rgba(tint, 0)); c.fillStyle = g1; c.beginPath(); c.arc(0, 0, gr, 0, Math.PI * 2); c.fill();
    const cr = D * look.core, g2 = c.createRadialGradient(0, 0, 0, 0, 0, cr); g2.addColorStop(0, rgba('#ffffff', fade)); g2.addColorStop(.5, rgba('#ffffff', .6 * fade)); g2.addColorStop(1, rgba('#ffffff', 0));
    c.fillStyle = g2; c.beginPath(); c.arc(0, 0, cr, 0, Math.PI * 2); c.fill();
    // rays: thin spikes of light, every other one shorter
    const nr = look.rays, rk = Math.max(0, +o.flareRays || 0) / 100;
    if (nr && rk > 0) { const a0 = R() * Math.PI;
      for (let i = 0; i < nr; i++) { const a = a0 + i * Math.PI * 2 / nr, len = D * look.rayLen * rk * (i % 2 ? .6 : 1) * (.85 + .3 * R()), wid = D * .006;
        c.save(); c.rotate(a); const g = c.createLinearGradient(0, 0, len, 0); g.addColorStop(0, rgba('#ffffff', .55 * fade)); g.addColorStop(.3, rgba(tint, .25 * fade)); g.addColorStop(1, rgba(tint, 0));
        c.fillStyle = g; c.beginPath(); c.moveTo(0, -wid); c.lineTo(len, 0); c.lineTo(0, wid); c.closePath(); c.fill(); c.restore(); } }
    // a streak across the frame, as anamorphic lenses throw
    if (look.streak) { const sl = S.w * look.streak * (rk || .5), sh = D * look.streakH * 2, col = look.streakCol || tint;
      // soft both along and across: a round falloff stretched out sideways
      for (const [hh, a] of [[sh * 5, .2], [sh, .65]]) { c.save(); c.scale(sl / 2 / hh, 1); const g = c.createRadialGradient(0, 0, 0, 0, 0, hh);
        g.addColorStop(0, rgba(col, a * fade)); g.addColorStop(.35, rgba(col, a * .45 * fade)); g.addColorStop(1, rgba(col, 0)); c.fillStyle = g; c.beginPath(); c.arc(0, 0, hh, 0, Math.PI * 2); c.fill(); c.restore(); } }
    // the halo: a ring round the source, in rainbow colours for the long lens
    if (look.halo) { const hr = D * look.halo, hw = D * look.haloW;
      if (look.rainbow) { for (const [k, col] of [[-1, '#ff4040'], [-.5, '#ffb040'], [0, '#60ff60'], [.5, '#40a0ff'], [1, '#a040ff']]) ring(c, 0, 0, hr + k * hw * .5, hw * .6, col, .1 * fade); }
      else ring(c, 0, 0, hr, hw, tint, .12 * fade); }
    // the ghosts along the line through the middle
    const gk = Math.max(0, +o.flareGhosts || 0) / 100;
    if (gk > 0) for (const [u, size, col, shape, a] of ghosts) {
      const x = mx * u, y = my * u, r = D * size * (.85 + .3 * R()), al = a * gk * fade;
      if (shape === 'ring') { ring(c, x, y, r, r * .12, col, al); continue; }
      const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, rgba(col, al * .45)); g.addColorStop(.8, rgba(col, al * .6)); g.addColorStop(1, rgba(col, 0)); c.fillStyle = g; c.beginPath();
      if (shape === 'hex') { const t0 = Math.PI / 6; for (let i = 0; i < 6; i++) { const t = t0 + i * Math.PI / 3; c.lineTo(x + r * Math.cos(t), y + r * Math.sin(t)); } c.closePath(); }
      else if (shape === 'oval') c.ellipse(x, y, r * 2.2, r * .8, 0, 0, Math.PI * 2);
      else c.arc(x, y, r, 0, Math.PI * 2);
      c.fill();
    }
    c.restore();
  }
  function ring(c, x, y, r, w, col, a) {
    const g = c.createRadialGradient(x, y, Math.max(0, r - w), x, y, r + w); g.addColorStop(0, rgba(col, 0)); g.addColorStop(.5, rgba(col, a)); g.addColorStop(1, rgba(col, 0));
    c.fillStyle = g; c.beginPath(); c.arc(x, y, r + w, 0, Math.PI * 2); c.arc(x, y, Math.max(0, r - w), 0, Math.PI * 2, true); c.fill();
  }
  (window.DRAW_TYPES ||= {}).flare = (c, L, o) => draw(c, L, o);
  // the brightest spot of what is under the flare (everything shown but flares), at time T, in canvas pixels
  function brightest(t = time, skip = null) {
    const k = Math.min(1, 320 / Math.max(S.w, S.h)), W = Math.max(8, Math.round(S.w * k)), H = Math.max(8, Math.round(S.h * k)), cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const g = cv.getContext('2d', { willReadFrequently: true }), hid = S.layers.filter(L => (L.type === 'flare' || L === skip) && !L.hidden);
    hid.forEach(L => { L.hidden = true; }); try { renderScene(g, t, k, {}); } finally { hid.forEach(L => { L.hidden = false; }); }
    const d = g.getImageData(0, 0, W, H).data, Y = new Float32Array(W * H); for (let i = 0, j = 0; j < Y.length; i += 4, j++) Y[j] = .2126 * d[i] + .7152 * d[i + 1] + .0722 * d[i + 2];
    // a spot, not a single hot pixel: brightness averaged over a few pixels round each
    let best = 0, bv = -1; const r = 2;
    for (let y = r; y < H - r; y++) for (let x = r; x < W - r; x++) { let s = 0; for (let v = -r; v <= r; v++) for (let u = -r; u <= r; u++) s += Y[(y + v) * W + x + u]; if (s > bv) { bv = s; best = y * W + x; } }
    return { x: Math.round(((best % W) + .5) / k), y: Math.round((Math.floor(best / W) + .5) / k), level: Math.round(bv / ((2 * r + 1) ** 2)) };
  }
  function add(o = {}) {
    const L = makeLayer('flare', { ...NEW_LAYER.flare, x: o.x ?? S.w * .3, y: o.y ?? S.h * .3 }, o.name || 'Lens flare'); L.blend = 'screen';
    if (o.kind) L.p.flareKind = o.kind; return L;
  }
  const addCmd = (group, label, run) => COMMANDS.push({ group, label, keys: [], run });
  addCmd('Add', 'Lens flare', () => { const L = add(); sel = L.id; refresh(); });
  addCmd('Add', 'Lens flare on the brightest spot', () => { const b = brightest(); const L = add({ x: b.x, y: b.y }); sel = L.id; refresh(); status(`A lens flare on the brightest spot, at ${b.x}, ${b.y}`); });
  (window.LAYER_MENU ||= []).push(L => L?.type === 'flare' ? [{ label: 'Move to the brightest spot', act: () => { const b = brightest(time, L); commit(); L.p.x = b.x; L.p.y = b.y; refresh(true); } }] : []);
  Object.assign(LIVE.ops, {
    lens_flare: a => {
      const kinds = KIND.map(k => k[0]); if (a?.kind != null && !kinds.includes(a.kind)) throw new Error(`kind is ${kinds.join(', ')}`);
      let L = a?.layer != null ? S.layers.find(l => String(l.id) === String(a.layer) || l.name === a.layer) : null;
      if (a?.layer != null && !L) throw new Error(`No layer ${JSON.stringify(a.layer)}`); if (L && L.type !== 'flare') throw new Error(`${L.name} is not a lens flare`);
      let at = a?.at; if (at === 'brightest') { const b = brightest(a?.time ?? time, L); at = [b.x, b.y]; }
      if (at != null && !(Array.isArray(at) && at.length === 2 && at.every(Number.isFinite))) throw new Error('at is [x, y] on the canvas, or "brightest"');
      commit(); if (!L) L = add({ x: at?.[0], y: at?.[1], kind: a?.kind, name: a?.name });
      const set = { flareKind: a?.kind, fill: a?.colour, flareBright: a?.brightness, flareSize: a?.size, flareRays: a?.rays, flareGhosts: a?.ghosts, flareSeed: a?.variation, x: at?.[0], y: at?.[1] };
      for (const [k, v] of Object.entries(set)) if (v != null) L.p[k] = v;
      refresh(true); return { ok: true, layer: L.name, id: L.id, kind: L.p.flareKind, at: [Math.round(L.p.x), Math.round(L.p.y)] };
    },
  });
  return { draw, brightest, add, KIND };
})();
