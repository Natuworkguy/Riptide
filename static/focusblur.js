// Focus blur: a picture sharp in one place and blurred away from it, as a lens with little depth of field (or a
// tilted lens) leaves it. Tilt-shift keeps a band across the picture sharp and blurs more and more above and below
// it, so a city from above looks like a model; Round (iris) keeps an oval sharp and blurs round it, for a portrait
// look. Under Focus blur: Blur px at its most, Centre X and Y (% across and down the layer), Sharp % (the band's half
// height, or the oval's size), Fade % (how far the blur takes to build) and Angle (the band's tilt). All key, so the
// focus can move through a shot. Pictures, clips, any layer, and adjustment layers for everything under them.
// Agents use focus_blur.
const FocusBlur = (() => {
  const KEYS = ['fbKind', 'fbBlur', 'fbX', 'fbY', 'fbSize', 'fbFall', 'fbAngle'];
  Object.assign(DEFAULTS, { fbKind: '', fbBlur: 12, fbX: 50, fbY: 50, fbSize: 15, fbFall: 35, fbAngle: 0 });
  Object.assign(LABEL, { fbKind: 'Focus blur', fbBlur: 'Blur px', fbX: 'Centre X %', fbY: 'Centre Y %', fbSize: 'Sharp %', fbFall: 'Fade %', fbAngle: 'Angle°' });
  FRAME_CHOICES.fbKind = [['', 'Off'], ['tilt', 'Tilt-shift (a band)'], ['iris', 'Round (an oval)']];
  ANIM.push('fbBlur', 'fbX', 'fbY', 'fbSize', 'fbFall', 'fbAngle');
  for (const [t, ks] of Object.entries(PROPS)) if (ks.includes('blur') && t !== 'group' && t !== 'camera') ks.push(...KEYS);
  GROUPS.push(['Focus blur', KEYS]);

  const on = o => (o.fbKind === 'tilt' || o.fbKind === 'iris') && +o.fbBlur > .2;
  const wants = L => (L.p.fbKind === 'tilt' || L.p.fbKind === 'iris') && (+L.p.fbBlur > .2 || !!L.keys.fbBlur?.length);
  // the region blurred by R pixels, as its own canvas (the edges kept by drawing the region into a padded sheet)
  function blurred(src, rg, r) {
    const pad = Math.ceil(r * 2.5), c = document.createElement('canvas'); c.width = rg.w; c.height = rg.h;
    const g = c.getContext('2d', { willReadFrequently: true }); g.filter = `blur(${r}px)`; g.drawImage(src, rg.x - pad, rg.y - pad, rg.w + 2 * pad, rg.h + 2 * pad, -pad, -pad, rg.w + 2 * pad, rg.h + 2 * pad);
    return g.getImageData(0, 0, rg.w, rg.h).data;
  }
  // A: the sheet; RG: the part of it to change; BOX: the layer's box on the sheet; K: sheet pixels to the layer's own
  function apply(A, rg, o, box, k) {
    if (!on(o) || rg.w < 2 || rg.h < 2) return;
    const R = Math.max(.3, +o.fbBlur) * k, cx = box.x + box.w * (+o.fbX || 0) / 100, cy = box.y + box.h * (+o.fbY || 0) / 100;
    const LV = 4, levels = [A.c.getImageData(rg.x, rg.y, rg.w, rg.h)];
    for (let i = 1; i <= LV; i++) levels.push({ data: blurred(A.cv, rg, R * i / LV) });
    const out = levels[0], D = out.data, a = (+o.fbAngle || 0) * Math.PI / 180, nx = -Math.sin(a), ny = Math.cos(a);
    const iris = o.fbKind === 'iris', sharp = Math.max(0, +o.fbSize) / 100, fall = Math.max(.01, +o.fbFall / 100);
    const hw = box.w / 2 || 1, hh = box.h / 2 || 1;
    for (let y = 0; y < rg.h; y++) for (let x = 0; x < rg.w; x++) {
      const px = rg.x + x + .5 - cx, py = rg.y + y + .5 - cy;
      // how far from sharp: across the band (as a share of the box's height), or out of the oval (its own shape)
      let d = iris ? Math.hypot(px / hw, py / hh) : Math.abs(px * nx + py * ny) / hh;
      const m = Math.max(0, Math.min(1, (d - sharp) / fall)), f = m * m * (3 - 2 * m) * LV;
      if (f <= 1e-3) continue;
      const i0 = Math.floor(f), i1 = Math.min(LV, i0 + 1), t = f - i0, j = (y * rg.w + x) * 4, A0 = levels[i0].data, A1 = levels[i1].data;
      for (let q = 0; q < 4; q++) D[j + q] = A0[j + q] + (A1[j + q] - A0[j + q]) * t;
    }
    A.c.putImageData(out, rg.x, rg.y);
  }

  Object.assign(LIVE.ops, {
    focus_blur: a => {
      const L = S.layers.find(l => l.id === +a.layer) || S.layers.find(l => l.name === a.layer); if (!L) throw new Error(`No layer ${JSON.stringify(a.layer)}`);
      if (!PROPS[L.type]?.includes('fbKind')) throw new Error(`${L.name} cannot take a focus blur`);
      const kind = a.kind === 'off' ? '' : a.kind; if (kind != null && !FRAME_CHOICES.fbKind.some(c => c[0] === kind)) throw new Error('kind is tilt, iris or off');
      const set = { fbKind: kind, fbBlur: a.blur, fbX: a.x, fbY: a.y, fbSize: a.sharp, fbFall: a.fade, fbAngle: a.angle };
      const lim = { fbBlur: [0, 200], fbX: [-100, 200], fbY: [-100, 200], fbSize: [0, 200], fbFall: [1, 200], fbAngle: [-360, 360] };
      for (const [k, v] of Object.entries(set)) if (v != null) { if (k !== 'fbKind' && !(+v >= lim[k][0] && +v <= lim[k][1])) throw new Error(`${LABEL[k]} is ${lim[k][0]} to ${lim[k][1]}`); setProp(L, k, k === 'fbKind' ? v : +v); }
      refresh(); return { ok: true, message: L.p.fbKind ? `${L.name}: ${FRAME_CHOICES.fbKind.find(c => c[0] === L.p.fbKind)[1].toLowerCase()} focus blur, ${L.p.fbBlur} px` : `${L.name}: no focus blur` };
    },
  });
  return { apply, on, wants };
})();
