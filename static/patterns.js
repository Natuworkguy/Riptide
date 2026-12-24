// ---------- Pattern fills ----------
// Next to the gradients, any fill (shapes, text, blobs, drawn shapes) can be a Pattern: dots (in rows or staggered),
// stripes, checks, a grid, crosses, zigzags, waves, triangles, a honeycomb, or a picture from Media, repeated across the
// shape. Fill is the marks' colour and Fill 2 the ground under them (left empty, the ground is clear). Tile is the
// size of one repeat, Mark % how big each mark is, Pattern angle turns the whole pattern, Pattern X and Y slide it,
// and Scroll X and Y move it on its own, so many pixels a second, for a pattern that drifts. All of them key. It stays
// sharp at any export size. SVG, web and slide exports carry it as a picture of the fill. Agents use pattern_fill.
const Patterns = (() => {
  GRADS.push(['pattern', 'Pattern']);
  const KINDS = [['dots', 'Dots'], ['dots2', 'Dots, staggered'], ['stripes', 'Stripes'], ['checks', 'Checks'], ['grid', 'Grid'], ['plus', 'Crosses'],
    ['zigzag', 'Zigzag'], ['waves', 'Waves'], ['triangles', 'Triangles'], ['hex', 'Honeycomb'], ['picture', 'Picture']];
  const KEYS = ['patKind', 'patAsset', 'patSize', 'patMark', 'patAngle', 'patX', 'patY', 'patScrollX', 'patScrollY'];
  Object.assign(DEFAULTS, { patKind: 'dots', patAsset: '', patSize: 40, patMark: 50, patAngle: 0, patX: 0, patY: 0, patScrollX: 0, patScrollY: 0 });
  Object.assign(LABEL, { patKind: 'Pattern', patAsset: 'Picture', patSize: 'Tile', patMark: 'Mark %', patAngle: 'Pattern angle', patX: 'Pattern X', patY: 'Pattern Y', patScrollX: 'Scroll X', patScrollY: 'Scroll Y' });
  FRAME_CHOICES.patKind = KINDS;
  for (const ks of Object.values(PROPS)) { const i = ks.indexOf('gradMorph'); if (i >= 0 && !ks.includes('patKind')) ks.splice(i + 1, 0, ...KEYS); }
  for (const g of GROUPS) { const i = g[1].indexOf('gradMorph'); if (i >= 0 && !g[1].includes('patKind')) g[1].splice(i + 1, 0, ...KEYS); }
  ANIM.push('patSize', 'patMark', 'patAngle', 'patX', 'patY', 'patScrollX', 'patScrollY');
  const SHOW = window.PROP_SHOW || (window.PROP_SHOW = {});
  for (const k of KEYS) SHOW[k] = (L, o) => o.grad === 'pattern' && (k !== 'patAsset' || o.patKind === 'picture') && (k !== 'patMark' || !['checks', 'picture'].includes(o.patKind));

  // ----- one repeat of the pattern, drawn K times its size so it stays sharp -----
  const TILES = new Map();
  function tile(o, k) {
    const S = Math.max(2, Math.min(2000, +o.patSize || 40)), m = Math.max(1, Math.min(100, +o.patMark || 50)) / 100, kind = o.patKind || 'dots';
    const ink = resolveColor(o.fill), ground = resolveColor(o.fill2), img = kind === 'picture' && o.patAsset ? imageFor(o.patAsset) : null;
    if (kind === 'picture' && !(img?.complete && img.naturalWidth)) return null;
    const key = [kind, S, m, ink, ground, o.patAsset, k].join('|'); if (TILES.has(key)) return TILES.get(key);
    const r = S / 2, hexW = Math.sqrt(3) * r;
    const [tw, th] = kind === 'dots2' ? [S, S * 2] : kind === 'hex' ? [hexW, 3 * r] : kind === 'picture' ? [S, S * img.naturalHeight / img.naturalWidth] : [S, S];
    const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(tw * k)); c.height = Math.max(1, Math.round(th * k));
    const g = c.getContext('2d'); g.scale(c.width / tw, c.height / th);
    if (isColor(ground)) { g.fillStyle = ground; g.fillRect(0, 0, tw, th); }
    g.fillStyle = ink; g.strokeStyle = ink; g.lineCap = 'round'; g.lineJoin = 'round';
    const dot = (x, y, rr) => { g.beginPath(); g.arc(x, y, rr, 0, Math.PI * 2); g.fill(); };
    if (kind === 'dots') dot(S / 2, S / 2, m * S / 2);
    else if (kind === 'dots2') { dot(S / 2, S / 2, m * S / 2); for (const x of [0, S]) dot(x, S * 1.5, m * S / 2); }
    else if (kind === 'stripes') g.fillRect(-1, (S - m * S) / 2, S + 2, m * S);
    else if (kind === 'checks') { g.fillRect(0, 0, S / 2, S / 2); g.fillRect(S / 2, S / 2, S / 2, S / 2); }
    else if (kind === 'grid') { const lw = Math.max(.5, m * S / 5); g.fillRect(0, 0, S, lw / 2); g.fillRect(0, S - lw / 2, S, lw / 2); g.fillRect(0, 0, lw / 2, S); g.fillRect(S - lw / 2, 0, lw / 2, S); }
    else if (kind === 'plus') { const a = m * S / 2, t = Math.max(.5, m * S / 4); g.fillRect(S / 2 - a, S / 2 - t / 2, a * 2, t); g.fillRect(S / 2 - t / 2, S / 2 - a, t, a * 2); }
    else if (kind === 'zigzag') { g.lineWidth = Math.max(.5, m * S / 4); g.lineCap = 'butt'; g.beginPath(); g.moveTo(-S / 2, S * .25); g.lineTo(0, S * .75); g.lineTo(S / 2, S * .25); g.lineTo(S, S * .75); g.lineTo(S * 1.5, S * .25); g.stroke(); }
    else if (kind === 'waves') { g.lineWidth = Math.max(.5, m * S / 5); g.lineCap = 'butt'; g.beginPath(); for (let i = -2; i <= 42; i++) { const x = i / 40 * S, y = S / 2 + Math.sin(i / 40 * Math.PI * 2) * S * .2; i === -2 ? g.moveTo(x, y) : g.lineTo(x, y); } g.stroke(); }
    else if (kind === 'triangles') { const h = m * S * .9, b = m * S; g.beginPath(); g.moveTo(S / 2, S / 2 - h / 2); g.lineTo(S / 2 + b / 2, S / 2 + h / 2); g.lineTo(S / 2 - b / 2, S / 2 + h / 2); g.closePath(); g.fill(); }
    else if (kind === 'hex') { g.lineWidth = Math.max(.5, r * m / 4);
      const hx = (cx, cy) => { g.beginPath(); for (let i = 0; i < 6; i++) { const a = Math.PI / 3 * i - Math.PI / 2; g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); } g.closePath(); g.stroke(); };
      for (const [x, y] of [[hexW / 2, r], [0, 2.5 * r], [hexW, 2.5 * r], [0, -.5 * r], [hexW, -.5 * r], [hexW / 2, 4 * r]]) hx(x, y); }
    else if (kind === 'picture') g.drawImage(img, 0, 0, tw, th);
    if (TILES.size > 64) TILES.delete(TILES.keys().next().value); TILES.set(key, c); return c;
  }
  // the pattern for a context drawing a shape round its own middle: turned, slid and scrolled
  function paint(c, o) {
    const T = c.getTransform(), k = Math.max(1, Math.min(4, Math.round(Math.hypot(T.a, T.b) * Math.max(1, devicePixelRatio || 1) * 2) / 2)), pic = tile(o, k);
    if (!pic) return isColor(resolveColor(o.fill2)) ? o.fill2 : 'rgba(0,0,0,0)';
    const p = c.createPattern(pic, 'repeat'), t = o._t ?? time, sx = (+o.patX || 0) + (+o.patScrollX || 0) * t, sy = (+o.patY || 0) + (+o.patScrollY || 0) * t;
    const tw = pic.width / k, th = pic.height / k;
    // slid and scrolled across the shape as it stands (X is always across), then turned about that point
    p.setTransform(new DOMMatrix().translate(sx, sy).rotate(+o.patAngle || 0).translate(-tw / 2, -th / 2).scale(1 / k)); return p;
  }
  const base = fillOf;
  // eslint-disable-next-line no-global-assign
  fillOf = function (c, o, w, h) { return o.grad === 'pattern' ? paint(c, o) : base(c, o, w, h); };
  // the fill as a picture, for SVG, web pages and slides, which have no such patterns
  function url(o, w, h, t = time) {
    w = Math.max(1, Math.abs(w)); h = Math.max(1, Math.abs(h)); const k = Math.min(2, 2048 / Math.max(w, h)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k)); const g = c.getContext('2d');
    g.setTransform(k, 0, 0, k, c.width / 2, c.height / 2); g.fillStyle = paint(g, { ...o, _t: t }); g.fillRect(-w / 2, -h / 2, w, h); return c.toDataURL('image/png');
  }
  (window.FILL_PICTURE ||= {}).pattern = url;
  (window.GRAD_NO_STOPS ||= new Set()).add('pattern');

  // ----- the picture to repeat: one of the project's pictures -----
  const PANEL = window.PANEL_HTML || (window.PANEL_HTML = {});
  PANEL.patAsset = L => {
    const pics = Object.entries(S.assets || {}).filter(([, A]) => A && !A.kind && A.src), on = L.p.patAsset;
    return `<div class="row wide"><label>Picture</label><select data-patasset="1">${pics.length ? '' : '<option value="">No pictures in Media yet</option>'}<option value=""${on ? '' : ' selected'}>None</option>${pics.map(([id, A]) => `<option value="${esc(id)}"${id === on ? ' selected' : ''}>${esc(A.name || id)}</option>`).join('')}</select></div>`;
  };
  document.getElementById('props')?.addEventListener('change', e => { const t = e.target.closest?.('[data-patasset]'), L = cur(); if (!t || !L) return; L.p.patAsset = t.value; commit(); refresh(true); });

  // ----- agents -----
  Object.assign(LIVE.ops, {
    pattern_fill: a => {
      const L = a.layer != null ? S.layers.find(l => l.id === +a.layer) || S.layers.find(l => l.name === a.layer) : cur(); if (!L) throw new Error(a.layer != null ? `No layer ${JSON.stringify(a.layer)}` : 'No layer picked');
      if (!PROPS[L.type]?.includes('patKind')) throw new Error(`${L.name} has no fill that takes a pattern`);
      if (a.off) { L.p.grad = 'none'; refresh(true); commit(); return { ok: true, message: `${L.name}: pattern off` }; }
      if (a.kind != null && !KINDS.some(k => k[0] === a.kind)) throw new Error(`kind is ${KINDS.map(k => k[0]).join(', ')}`);
      let asset = null;
      if (a.picture != null) { const want = String(a.picture).toLowerCase(), hit = Object.entries(S.assets || {}).find(([id, A]) => id === a.picture || (A?.name || '').toLowerCase() === want || (A?.name || '').toLowerCase().replace(/\.\w+$/, '') === want);
        if (!hit) throw new Error(`No picture named ${a.picture} in Media`); asset = hit[0]; }
      const set = { grad: 'pattern', patKind: asset ? 'picture' : a.kind, patAsset: asset, patSize: a.size, patMark: a.mark, patAngle: a.angle, patX: a.x, patY: a.y, patScrollX: a.scroll_x, patScrollY: a.scroll_y, fill: a.colour, fill2: a.ground };
      for (const [k, v] of Object.entries(set)) if (v != null) L.p[k] = v;
      refresh(true); commit();
      return { ok: true, message: `${L.name}: ${KINDS.find(k => k[0] === L.p.patKind)[1].toLowerCase()} pattern, tile ${L.p.patSize}`, layer: L.id };
    },
  });
  return { url, tile, KINDS };
})();
