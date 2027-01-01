// Text wrap: a picture, shape or group with Text wraps around on pushes the lines of any text with a width (Wrap at)
// that it covers on the same page aside, Wrap gap away from its edge, as a magazine sets words round a photo. Each line
// takes the widest stretch left free beside it (round an oval, the oval's own curve); where too little is left, the
// line goes on below. A thing that moves or turns makes the words flow round it as it goes, and one that is not
// showing at that moment pushes nothing. Styled words, lists, tab stops, alignment and justified lines work in it, and
// the edit box, SVG and slide decks (each line with its own margins) keep it. Agents set runaround and runGap with
// update_layer.
const Runaround = (() => {
  Object.assign(DEFAULTS, { runaround: false, runGap: 12 });
  Object.assign(LABEL, { runaround: 'Text wraps around', runGap: 'Wrap gap' });
  const TYPES = ['rect', 'ellipse', 'star', 'polygon', 'path', 'image', 'video', 'group', 'page', 'live', 'chart'];
  for (const ty of TYPES) if (PROPS[ty] && !PROPS[ty].includes('runaround')) PROPS[ty].push('runaround', 'runGap');
  if (!GROUPS.some(g => g[0] === 'Text wrap')) GROUPS.push(['Text wrap', ['runaround', 'runGap']]);
  if (!ANIM.includes('runGap')) ANIM.push('runGap');
  window.PROP_SHOW = window.PROP_SHOW || {};
  PROP_SHOW.runGap = (L, o) => !!o.runaround;

  // ----- where things sit -----
  function chain(L, t) {
    const o = state(L, t); let m = new DOMMatrix().translate(o.x, o.y).rotate(o.rotation || 0).scale((o.scale ?? 1) * (o.sx ?? 1) || 1e-6, (o.scale ?? 1) * (o.sy ?? 1) || 1e-6);
    for (let G = groupOf(L); G; G = groupOf(G)) { const g = groupScale(G, t); m = new DOMMatrix().translate(g.o.x, g.o.y).rotate(g.a * 180 / Math.PI).scale(g.kx, g.ky).translate(-G.p.ax || 0, -G.p.ay || 0).multiply(m); }
    return m;
  }
  const pageOf = L => { let g = L, n = 0; while (g && n++ < 64) { if (g.type === 'group' && g.p.frame && g.parent == null) return g; g = groupOf(g); } return null; };
  const holdsIt = (G, L) => { for (let g = groupOf(L), n = 0; g && n < 64; g = groupOf(g), n++) if (g === G) return true; return false; };
  let busy = false;
  // each thing the text wraps round, as an outline in the text's own space
  function outlines(L, t) {
    const P = pageOf(L), out = [];
    const obs = S.layers.filter(Ob => Ob.p.runaround && Ob !== L && Ob.type !== 'text' && pageOf(Ob) === P && !holdsIt(Ob, L) && visibleAt(Ob, t));
    if (!obs.length) return out;
    const inv = chain(L, t).inverse();
    for (const Ob of obs) {
      const b = bounds(Ob, t), M = chain(Ob, t), k = Math.sqrt(Math.abs(M.a * M.d - M.b * M.c)) || 1, o = state(Ob, t), g = Math.max(0, +o.runGap || 0) / k;
      const w = Math.abs(b.w) / 2 + g, h = Math.abs(b.h) / 2 + g;
      const pts = Ob.type === 'ellipse' ? Array.from({ length: 48 }, (_, i) => { const a = i / 48 * Math.PI * 2; return [Math.cos(a) * w, Math.sin(a) * h]; }) : [[-w, -h], [w, -h], [w, h], [-w, h]];
      out.push(pts.map(([x, y]) => { const q = inv.transformPoint(M.transformPoint(new DOMPoint(x, y))); return [q.x, q.y]; }));
    }
    return out;
  }
  // how far across a band of the page an outline reaches, or null where it does not reach into it
  function across(P, y0, y1) {
    const xs = []; const n = P.length;
    for (let i = 0; i < n; i++) { const [x, y] = P[i], [x2, y2] = P[(i + 1) % n]; if (y >= y0 && y <= y1) xs.push(x);
      for (const yy of [y0, y1]) if ((y - yy) * (y2 - yy) < 0) xs.push(x + (yy - y) * (x2 - x) / (y2 - y)); }
    return xs.length ? [Math.min(...xs), Math.max(...xs)] : null;
  }
  // the stretches of a..b that none of them covers in the band, left to right
  function free(polys, y0, y1, a, b) {
    const cut = polys.map(P => across(P, y0, y1)).filter(Boolean).sort((p, q) => p[0] - q[0]), out = []; let x = a;
    for (const [u, v] of cut) { if (u > x) out.push({ a: x, b: Math.min(u, b) }); x = Math.max(x, v); if (x >= b) break; }
    if (x < b) out.push({ a: x, b });
    return out;
  }

  // ----- the lines, set down one by one, each as wide as the room beside it: where a thing sits in the middle, the
  // words go on past it on the same line, the left stretch first, then the right -----
  let C = null;
  function flow(o, src, polys, W, top) {
    C ||= document.createElement('canvas').getContext('2d'); setFont(C, o);
    const ind = typeof Lists !== 'undefined' ? Lists.indent(o) : 0, lh = lineH(o), pg = +o.paraGap || 0, minW = Math.max(+o.size * 3, W * .2);
    const styled = typeof Marks !== 'undefined' && Marks.on(o) && src.length === String(o.text).length, tabbed = typeof Tabs !== 'undefined' && Tabs.on(o, src);
    const meas = (s, at) => tabbed ? Tabs.width(C, o, s, at) : styled ? Marks.width(C, o, s, at) : C.measureText(s).width;
    let y = top, band = null, bi = 0, multi = false; const lines = [], info = [];
    // the stretches free beside the next band down; where none is wide enough, a little further down
    const stretches = () => { for (let k = 0; k < 600; k++) { const F = free(polys, y, y + lh, -W / 2, W / 2).filter(s => s.b - s.a >= minW); if (F.length) return F; y += lh / 4; } return [{ a: -W / 2, b: W / 2 }]; };
    const room = () => { if (!band || bi >= band.length) { band = stretches(); bi = 0; if (band.length > 1) multi = true; } return band[bi++]; };
    let at = 0; const pars = src.split('\n');
    pars.forEach((par, pi) => {
      const ws = par.split(' '); let iv = room(), cur = ws[0], curAt = at, pos = at + ws[0].length + 1;
      // a line done: the next goes on this band's next stretch, or down a line (and a paragraph's gap)
      const push = end => { info.push({ y: y + lh / 2, a: iv.a, b: iv.b }); lines.push(cur); if (bi >= band.length) { y += lh + (end ? pg : 0); band = null; } };
      // with breaks in long words (hyph.js): the room of each line as it comes
      if (typeof Hyph !== 'undefined' && Hyph.has(par)) {
        const ls = Hyph.lines(ws, at, () => iv.b - iv.a - ind, meas, l => { cur = l; push(false); iv = room(); });
        cur = ls.at(-1); push(pi < pars.length - 1); at += par.length + 1; return;
      }
      for (let i = 1; i < ws.length; i++) { const t2 = cur + ' ' + ws[i];
        if (cur && meas(t2, curAt) > iv.b - iv.a - ind) { push(false); iv = room(); cur = ws[i]; curAt = pos; } else cur = t2;
        pos += ws[i].length + 1; }
      push(pi < pars.length - 1); at += par.length + 1;
    });
    if (band) y += lh;
    return { lines, info, h: y - top, multi };
  }
  const MEMO = new Map();
  // the layer laid out round what it wraps round: its lines, where each sits and how much room it has (o._run)
  function inner(L, o, t) {
    if (busy || L.type !== 'text' || o._run || o._cols || !(+o.wrapW > 0) || o.words || o.along || +o.wordGap > 0) return o;
    busy = true; let polys; try { polys = outlines(L, t); } finally { busy = false; }
    // a drop cap (dropcap.js): its room at the block's top-left, wherever the top comes to be
    const cap = o._drop && typeof DropCap !== 'undefined' ? DropCap.poly(o) : null;
    if (!polys.length && !cap) return o;
    const W = +o.wrapW, src = caseOnly(o), lh = lineH(o), n0 = caseText(o).split('\n').length;
    // nothing reaches the text's width at all: as it was
    const reach = !!cap || polys.some(P => P.some(([x]) => x > -W / 2) && P.some(([x]) => x < W / 2)); if (!reach) return o;
    const all = top => cap ? [...polys, cap(top)] : polys;
    const key = JSON.stringify([src, Fonts.css(o), o.spacing, W, o.align, o.lineh, o.size, o.paraGap, o.marks, o.tabs, o.tabW, o.list, o.listIndent, polys.map(P => P.map(([x, y]) => [Math.round(x * 4) / 4, Math.round(y * 4) / 4])), cap && cap(0)]);
    let R = MEMO.get(key);
    if (!R) {
      // the block is centred on the layer, so its top waits on its height: worked out again until it settles
      let h = Math.max(lh, n0 * lh); R = flow(o, src, all(-h / 2), W, -h / 2);
      for (let k = 0; k < 6 && Math.abs(R.h - h) > .5; k++) { h = R.h; R = flow(o, src, all(-h / 2), W, -h / 2); }
      const al = o.align;
      const cx = R.info.map(q => al === 'right' ? q.b - W / 2 : al === 'center' ? (q.a + q.b) / 2 : q.a + W / 2), lw = R.info.map(q => q.b - q.a);
      const ys = R.info.map(q => q.y); ys.cx = cx; ys.lw = lw;
      R = { text: R.lines.join('\n'), src, Y: { ys, h: R.h, cx, lw, w: W }, room: R.info.map(q => ({ a: q.a, b: q.b, y: q.y })), lh, multi: R.multi };
      MEMO.set(key, R); if (MEMO.size > 300) MEMO.delete(MEMO.keys().next().value);
    }
    return { ...o, _run: R };
  }
  const on = o => !!o?._run;

  // ----- the menu: right-click a picture or shape -----
  (window.LAYER_MENU ||= []).push(L => L.type === 'text' || !PROPS[L.type]?.includes('runaround') ? [] : [{ label: L.p.runaround ? 'Stop text wrapping around it' : 'Text wraps around it', act: () => { setProp(L, 'runaround', !L.p.runaround); commit(); refresh(); } }]);
  return { inner, on, outlines, free, flow };
})();
