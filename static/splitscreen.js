// Split screen: two to nine pictures or clips arranged on the canvas in one go, as an editor's split-screen and
// picture-in-picture layouts do. Pick them, right-click, Split screen, and pick a layout: side by side, one over the
// other, three across, one big and two small, a grid of four, six or nine, or picture in picture (the second in a
// corner of the first, keeping its own shape). Each goes into a frame of its own that crops it (filled, never
// stretched), with a gap between them, rounded corners and a border if wanted, and they can come in one after
// another. Every part stays an ordinary frame and layer to move, resize, swap or key afterwards; the frames crop what
// is in them, so a clip can be slid inside its frame to frame it better. Agents use split_screen.
const SplitScreen = (() => {
  const can = L => L && ['image', 'video', 'rect', 'ellipse', 'text', 'svg', 'path', 'gif', 'chart', 'table'].includes(L.type);
  // cells as [x, y, w, h] in parts of the canvas
  const grid = (cols, rows) => { const out = []; for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) out.push([c / cols, r / rows, 1 / cols, 1 / rows]); return out; };
  const LAYOUTS = {
    side: { name: 'Side by side', n: 2, cells: () => grid(2, 1) },
    stack: { name: 'One over the other', n: 2, cells: () => grid(1, 2) },
    three: { name: 'Three across', n: 3, cells: () => grid(3, 1) },
    threeDown: { name: 'Three down', n: 3, cells: () => grid(1, 3) },
    bigTwo: { name: 'One big and two small', n: 3, cells: () => [[0, 0, 2 / 3, 1], [2 / 3, 0, 1 / 3, .5], [2 / 3, .5, 1 / 3, .5]] },
    grid4: { name: 'Grid of four', n: 4, cells: () => grid(2, 2) },
    grid6: { name: 'Grid of six', n: 6, cells: () => S.w >= S.h ? grid(3, 2) : grid(2, 3) },
    grid9: { name: 'Grid of nine', n: 9, cells: () => grid(3, 3) },
    pip: { name: 'Picture in picture', n: 2, cells: null },
  };
  const CORNERS = ['bottom right', 'bottom left', 'top right', 'top left'];
  // the layout that suits this many on this canvas
  const auto = n => n <= 2 ? (S.w >= S.h ? 'side' : 'stack') : n === 3 ? (S.w >= S.h ? 'three' : 'threeDown') : n === 4 ? 'grid4' : n <= 6 ? 'grid6' : 'grid9';

  function arrange(ls, o = {}) {
    ls = ls.filter(can); if (ls.length < 2) throw new Error('Pick two or more pictures or clips');
    const kind = o.layout && o.layout !== 'auto' ? o.layout : auto(ls.length), Lt = LAYOUTS[kind];
    if (!Lt) throw new Error(`layout is ${['auto', ...Object.keys(LAYOUTS)].join(', ')}`);
    const all = ls.length, max = Lt.n; if (ls.length > max) ls = ls.slice(0, max);
    const gap = Math.max(0, Math.min(200, +(o.gap ?? 16))), radius = Math.max(0, Math.min(400, +(o.corners ?? 0))), border = o.border || '';
    const t = time, made = [];
    let rects;
    if (kind === 'pip') {
      const b = bounds(ls[1], t), ar = Math.abs(b.h) / Math.max(1, Math.abs(b.w)) || 9 / 16, m = Math.min(S.w, S.h) * .04;
      // as wide as SIZE % of the canvas, in its own shape, but never taller than half of it
      let w = S.w * Math.max(.15, Math.min(.6, +(o.size ?? 30) / 100)), h = w * ar; if (h > S.h * .5) { h = S.h * .5; w = h / ar; }
      const corner = CORNERS.includes(o.corner) ? o.corner : 'bottom right', x = corner.includes('left') ? m : S.w - m - w, y = corner.includes('top') ? m : S.h - m - h;
      rects = [[0, 0, S.w, S.h], [x, y, w, h]];
    } else {
      const cells = Lt.cells();
      // equal gaps all round: the outer edge as wide as the gaps between
      rects = cells.slice(0, ls.length).map(([x, y, w, h]) => { const x0 = x * S.w, y0 = y * S.h, x1 = (x + w) * S.w, y1 = (y + h) * S.h;
        const l = x0 + (x < .001 ? gap : gap / 2), tp = y0 + (y < .001 ? gap : gap / 2), r = x1 - (x + w > .999 ? gap : gap / 2), bt = y1 - (y + h > .999 ? gap : gap / 2);
        return [l, tp, Math.max(4, r - l), Math.max(4, bt - tp)]; });
    }
    ls.forEach((L, i) => {
      const [x, y, w, h] = rects[i], cx = x + w / 2, cy = y + h / 2;
      // the layer filled into its cell: big enough to cover it, its middle on the cell's middle, its moves taken off
      for (const k of ['x', 'y', 'scale', 'sx', 'sy', 'rotation']) delete L.keys[k];
      const b = bounds(L, t), bw = Math.max(1, Math.abs(b.w)), bh = Math.max(1, Math.abs(b.h));
      L.p.x = cx; L.p.y = cy; L.p.rotation = 0; L.p.sx = Math.sign(L.p.sx || 1); L.p.sy = Math.sign(L.p.sy || 1); L.p.scale = Math.max(w / bw, h / bh);
      if (L.parent != null) delete L.parent;
      const F = makeLayer('group', { x: cx, y: cy, w, h, ax: cx, ay: cy, w0: w, h0: h, frame: true, clip: true, ffill: '', fopacity: 100, fradius: kind === 'pip' && i === 0 ? 0 : radius,
        fstroke: kind === 'pip' && i === 0 ? '' : border, ...(kind === 'pip' && i === 1 ? { shadow: 30 } : {}) }, `${L.name} frame`);
      F.in = L.in; F.out = L.out;
      // the frame takes the layer's place in the stack, the layer inside it
      S.layers.splice(S.layers.indexOf(F), 1); S.layers.splice(S.layers.indexOf(L), 0, F); L.parent = F.id;
      if (o.animate) { const at = (L.in ?? 0) + i * .12; setKey(F, 'opacity', at, 0); setKey(F, 'opacity', at + .35, 1); setKey(F, 'scale', at, .9); setKey(F, 'scale', at + .35, 1);
        for (const k of ['opacity', 'scale']) F.keys[k].forEach(q => { q.ease = 'easeOut'; }); }
      made.push(F);
    });
    // drawn once before it is kept, so what the frames note about their layers on the way is in the same step of undo
    tidyGroups(); setSelection(made.map(F => F.id)); refresh(true); commit();
    return { layout: kind, name: Lt.name, frames: made.map(F => F.id), cells: rects.map(r => r.map(v => Math.round(v))), left_out: all - made.length };
  }

  (window.LAYER_MENU ||= []).push(L => {
    const ls = selLayers().filter(can); if (ls.length < 2 || !ls.some(x => x.id === L?.id)) return [];
    const fits = Object.entries(LAYOUTS).filter(([k, v]) => k === 'pip' ? ls.length === 2 : k.startsWith('grid') ? ls.length <= v.n && ls.length > (k === 'grid4' ? 2 : k === 'grid6' ? 4 : 6) : ls.length === v.n);
    return [{ label: 'Split screen', sub: fits.map(([k, v]) => ({ label: v.name, act: () => { try { const r = arrange(ls, { layout: k, gap: k === 'pip' ? 0 : 16, corners: k === 'pip' ? 24 : 0 }); status(`${r.name}: ${r.frames.length} frames, each cropping its picture`); } catch (e) { status(e.message); } } })) }];
  });
  LIVE.ops.split_screen = async a => {
    const ls = (a?.layers?.length ? a.layers.map(q => { const L = S.layers.find(l => String(l.id) === String(q) || l.name === q); if (!L) throw new Error(`No layer ${JSON.stringify(q)}`); return L; }) : selLayers());
    if (a?.corner != null && !CORNERS.includes(a.corner)) throw new Error(`corner is ${CORNERS.join(', ')}`);
    const r = arrange(ls, { layout: a?.layout, gap: a?.gap, corners: a?.corners, border: a?.border, size: a?.size, corner: a?.corner, animate: !!a?.animate });
    return { ok: true, message: `${r.name}: ${r.frames.length} frames${r.left_out ? `, ${r.left_out} left out (the layout holds ${r.frames.length})` : ''}`, ...r };
  };
  return { LAYOUTS, arrange, auto };
})();
