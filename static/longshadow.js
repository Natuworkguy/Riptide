// Long shadows: a layer casts a shadow far past itself, under Long shadow in its panel. Long is the flat design look,
// a shadow running off at Angle° (where the light comes from, as for the other shadows: 135 is from the upper left,
// so it falls to the lower right) for Length px, as if the layer were deep; From a light casts it away from a light
// at Light X % and Light Y % of the frame, each part of the layer throwing its shadow outwards, as a spotlight behind
// words does. Fade % lets it die away along its length (0 keeps it solid to the end), Softness blurs it, and it never
// covers the layer itself. Agents use long_shadow.
const LongShadow = (() => {
  const KIND = [['none', 'None'], ['long', 'Long'], ['radial', 'From a light']];
  const KEYS = ['lsKind', 'lsLen', 'lsAngle', 'lsColor', 'lsOpacity', 'lsFade', 'lsSoft', 'lsX', 'lsY'];
  Object.assign(DEFAULTS, { lsKind: 'none', lsLen: 300, lsAngle: 135, lsColor: '#000000', lsOpacity: 45, lsFade: 100, lsSoft: 0, lsX: 30, lsY: 20 });
  Object.assign(LABEL, { lsKind: 'Long shadow', lsLen: 'Length px', lsAngle: 'Light from °', lsColor: 'Colour', lsOpacity: 'Opacity %', lsFade: 'Fade %', lsSoft: 'Softness px', lsX: 'Light X %', lsY: 'Light Y %' });
  FRAME_CHOICES.lsKind = KIND;
  for (const [t, ks] of Object.entries(PROPS)) if (ks.includes('blur') && t !== 'group' && t !== 'camera' && t !== 'adjust' && !ks.includes('lsKind')) ks.push(...KEYS);
  if (typeof COLORS !== 'undefined' && Array.isArray(COLORS) && !COLORS.includes('lsColor')) COLORS.push('lsColor');
  GROUPS.push(['Long shadow', KEYS]); ANIM.push('lsLen', 'lsAngle', 'lsOpacity', 'lsFade', 'lsSoft', 'lsX', 'lsY');
  const SHOW = (window.PROP_SHOW ||= {}); for (const k of KEYS.slice(1)) SHOW[k] = L => (L.p.lsKind || 'none') !== 'none' && (k !== 'lsAngle' || L.p.lsKind === 'long') && (!['lsX', 'lsY'].includes(k) || L.p.lsKind === 'radial');
  const on = o => o.lsKind === 'long' || o.lsKind === 'radial';
  (window.FINISH_WANTS ||= []).push(L => L.p.lsKind === 'long' || L.p.lsKind === 'radial');
  const num = (v, d) => v === '' || v == null || !Number.isFinite(+v) ? d : +v;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const hex = c => { const m = /^#?([0-9a-f]{6})$/i.exec(String(c || '')); const v = m ? parseInt(m[1], 16) : 0; return [(v >> 16) & 255, (v >> 8) & 255, v & 255]; };
  const SIL = document.createElement('canvas'), MK = document.createElement('canvas'), SH = document.createElement('canvas');
  function apply(A, rg, o, box, k, L, t) {
    const W = A.cv.width, H = A.cv.height, x0 = Math.max(0, Math.floor(rg.x)), y0 = Math.max(0, Math.floor(rg.y)), w = Math.min(W - x0, Math.ceil(rg.w)), h = Math.min(H - y0, Math.ceil(rg.h)); if (w < 1 || h < 1) return;
    const len = Math.max(0, num(o.lsLen, 300)) * k, op = clamp(num(o.lsOpacity, 45), 0, 100) / 100, fade = clamp(num(o.lsFade, 100), 0, 100) / 100;
    if (len < .5 || op <= 0) return;
    const radial = o.lsKind === 'radial';
    // the light's place (radial) or the way the shadow runs (long), and the steps along it
    const th = num(o.lsAngle, 135) * Math.PI / 180, ux = -Math.cos(th), uy = Math.sin(th);
    const lx = clamp(num(o.lsX, 30), -200, 300) / 100 * W, ly = clamp(num(o.lsY, 20), -200, 300) / 100 * H;
    const cx = x0 + w / 2, cy = y0 + h / 2, dc = Math.max(1, Math.hypot(cx - lx, cy - ly)), smax = 1 + len / dc;
    // what the shadow can reach: the layer's part of the sheet and where its far end lands
    let X0 = x0, Y0 = y0, X1 = x0 + w, Y1 = y0 + h;
    const far = radial ? [[x0, y0], [x0 + w, y0], [x0, y0 + h], [x0 + w, y0 + h]].map(([x, y]) => [lx + (x - lx) * smax, ly + (y - ly) * smax]) : [[x0 + ux * len, y0 + uy * len], [x0 + w + ux * len, y0 + h + uy * len]];
    for (const [x, y] of far) { X0 = Math.min(X0, x); Y0 = Math.min(Y0, y); X1 = Math.max(X1, x); Y1 = Math.max(Y1, y); }
    const pad = Math.ceil(num(o.lsSoft, 0) * k * 2) + 2;
    X0 = Math.max(0, Math.floor(X0) - pad); Y0 = Math.max(0, Math.floor(Y0) - pad); X1 = Math.min(W, Math.ceil(X1) + pad); Y1 = Math.min(H, Math.ceil(Y1) + pad);
    const RW = X1 - X0, RH = Y1 - Y0; if (RW < 1 || RH < 1) return;
    // copies of the layer's outline laid along the shadow, each as light as its distance: the nearest wins
    if (SIL.width !== w || SIL.height !== h) { SIL.width = w; SIL.height = h; }
    if (MK.width !== RW || MK.height !== RH) { MK.width = RW; MK.height = RH; }
    const sg = SIL.getContext('2d'), mg = MK.getContext('2d');
    mg.setTransform(1, 0, 0, 1, 0, 0); mg.globalCompositeOperation = 'source-over'; mg.fillStyle = '#000'; mg.fillRect(0, 0, RW, RH); mg.globalCompositeOperation = 'lighten';
    const N = Math.max(1, Math.min(radial ? 256 : 512, Math.ceil(len))), LEVELS = fade > 0 ? 32 : 1;
    let level = -1;
    for (let i = N; i >= 1; i--) {
      const f = i / N, lv = LEVELS > 1 ? Math.min(LEVELS - 1, Math.floor((1 - f) * LEVELS)) : 0;
      if (lv !== level) { level = lv; const g = Math.round(255 * (LEVELS > 1 ? 1 - fade * (1 - (lv + .5) / LEVELS) : 1));
        sg.globalCompositeOperation = 'copy'; sg.drawImage(A.cv, x0, y0, w, h, 0, 0, w, h); sg.globalCompositeOperation = 'source-in'; sg.fillStyle = `rgb(${g},${g},${g})`; sg.fillRect(0, 0, w, h); sg.globalCompositeOperation = 'source-over'; }
      if (radial) { const s = 1 + (smax - 1) * f; mg.setTransform(s, 0, 0, s, lx - X0 - (lx - x0) * s, ly - Y0 - (ly - y0) * s); mg.drawImage(SIL, 0, 0); }
      else { mg.setTransform(1, 0, 0, 1, 0, 0); mg.drawImage(SIL, x0 - X0 + ux * len * f, y0 - Y0 + uy * len * f); }
    }
    mg.setTransform(1, 0, 0, 1, 0, 0); mg.globalCompositeOperation = 'source-over';
    // the shadow's colour, as strong as the copy that reached it, put under the layer
    const m = mg.getImageData(0, 0, RW, RH), d = m.data, [cr, cg, cb] = hex(o.lsColor);
    for (let i = 0; i < d.length; i += 4) { const v = d[i] / 255; d[i] = cr; d[i + 1] = cg; d[i + 2] = cb; d[i + 3] = Math.round(255 * op * v); }
    if (SH.width !== RW || SH.height !== RH) { SH.width = RW; SH.height = RH; }
    SH.getContext('2d').putImageData(m, 0, 0);
    const a = A.c; a.save(); a.setTransform(1, 0, 0, 1, 0, 0); a.globalCompositeOperation = 'destination-over';
    const soft = num(o.lsSoft, 0) * k; if (soft > 0) a.filter = `blur(${soft.toFixed(2)}px)`;
    a.drawImage(SH, X0, Y0); a.restore();
    // what is graded after this covers the shadow too
    const nx = Math.min(rg.x, X0), ny = Math.min(rg.y, Y0); rg.w = Math.max(rg.x + rg.w, X1) - nx; rg.h = Math.max(rg.y + rg.h, Y1) - ny; rg.x = nx; rg.y = ny;
  }
  (window.BOX_FIXES ||= []).push({ on, apply });
  Object.assign(LIVE.ops, {
    long_shadow: a => {
      const L = S.layers.find(l => String(l.id) === String(a?.layer) || l.name === a?.layer); if (!L) throw new Error(`No layer ${JSON.stringify(a?.layer)}`);
      if (!PROPS[L.type]?.includes('lsKind')) throw new Error(`${L.name} cannot cast a long shadow`);
      const kinds = KIND.map(q => q[0]); if (a.kind != null && !kinds.includes(a.kind)) throw new Error(`kind is ${kinds.join(', ')}`);
      if (a.color != null && !/^#[0-9a-f]{6}$/i.test(a.color)) throw new Error('color is a colour such as #000000');
      const R = { length: [0, 5000], opacity: [0, 100], fade: [0, 100], softness: [0, 200], light_x: [-200, 300], light_y: [-200, 300], angle: [-360, 360] };
      for (const [k2, [lo, hi]] of Object.entries(R)) if (a[k2] != null && !(+a[k2] >= lo && +a[k2] <= hi)) throw new Error(`${k2} is ${lo} to ${hi}`);
      commit(); const set = { lsKind: a.kind ?? (on(L.p) ? undefined : 'long'), lsLen: a.length, lsAngle: a.angle, lsColor: a.color, lsOpacity: a.opacity, lsFade: a.fade, lsSoft: a.softness, lsX: a.light_x, lsY: a.light_y };
      for (const [k2, v] of Object.entries(set)) if (v != null) { delete L.keys[k2]; L.p[k2] = typeof v === 'string' ? v : +v; } refresh(true);
      return { ok: true, layer: L.name, kind: L.p.lsKind, length: L.p.lsLen ?? 300 };
    },
  });
  return { apply, on, KIND };
})();
