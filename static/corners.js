// Each corner: a rectangle, picture or video whose corners are rounded one by one, as a card with only its top corners
// round, a tab, a speech bubble or a leaf. Turn on Each corner under Corners, then set Top left, Top right, Bottom
// right and Bottom left (each keyable; they start from Corners). Drawn the same in the editor, SVG, Copy as CSS, Lottie
// files, slide decks and in outlines (shapes into one, outline stroke, outline effects). Agents set rEach and rTL, rTR,
// rBR, rBL with update_layer.
const Corners = (() => {
  const K4 = ['rTL', 'rTR', 'rBR', 'rBL'];
  Object.assign(DEFAULTS, { rEach: false, rTL: 0, rTR: 0, rBR: 0, rBL: 0 });
  Object.assign(LABEL, { rEach: 'Each corner', rTL: 'Top left', rTR: 'Top right', rBR: 'Bottom right', rBL: 'Bottom left' });
  for (const ty of ['rect', 'image', 'video']) if (PROPS[ty] && !PROPS[ty].includes('rEach')) PROPS[ty].splice(PROPS[ty].indexOf('radius') + 1, 0, 'rEach', ...K4);
  for (const g of GROUPS) if (g[1].includes('radius') && !g[1].includes('rEach')) g[1].splice(g[1].indexOf('radius') + 1, 0, 'rEach', ...K4);
  for (const k of K4) if (!ANIM.includes(k)) ANIM.push(k);
  (window.FLAGS || (window.FLAGS = new Set())).add('rEach');
  window.PROP_SHOW = window.PROP_SHOW || {};
  for (const k of K4) PROP_SHOW[k] = (L, o) => !!o.rEach;
  PROP_SHOW.radius = (L, o) => !o.rEach;
  // turned on, the four start from the one Corners
  (window.ON_SET ||= []).push((L, prop, v) => { if (prop === 'rEach' && v && !L.p.rEach && K4.every(k => !(+L.p[k] > 0))) for (const k of K4) L.p[k] = +L.p.radius || 0; });
  // the four, each no more than half the shorter side, or one number when they are all the same
  function of(o, w, h) {
    const m = Math.min(Math.abs(w), Math.abs(h)) / 2, c = v => Math.max(0, Math.min(+v || 0, m));
    if (!o.rEach) return c(o.radius);
    const r = K4.map(k => c(o[k])); return r.every(v => v === r[0]) ? r[0] : r;
  }
  const each = r => Array.isArray(r) ? r : [r, r, r, r];
  // a rounded box as moves, lines and curves, corner by corner, for anything that draws like a canvas
  const KAPPA = .5522847498;
  function path(P, x, y, w, h, r) {
    if (w < 0) { x += w; w = -w; } if (h < 0) { y += h; h = -h; }
    const m = Math.min(w, h) / 2, [a, b, c, d] = each(r).map(v => Math.max(0, Math.min(+v || 0, m)));
    P.moveTo(x + a, y); P.lineTo(x + w - b, y);
    if (b) P.bezierCurveTo(x + w - b + b * KAPPA, y, x + w, y + b - b * KAPPA, x + w, y + b);
    P.lineTo(x + w, y + h - c);
    if (c) P.bezierCurveTo(x + w, y + h - c + c * KAPPA, x + w - c + c * KAPPA, y + h, x + w - c, y + h);
    P.lineTo(x + d, y + h);
    if (d) P.bezierCurveTo(x + d - d * KAPPA, y + h, x, y + h - d + d * KAPPA, x, y + h - d);
    P.lineTo(x, y + a);
    if (a) P.bezierCurveTo(x, y + a - a * KAPPA, x + a - a * KAPPA, y, x + a, y);
    P.closePath();
  }
  const on = o => !!o?.rEach;
  return { of, each, path, on, KEYS: K4 };
})();
