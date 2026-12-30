// ---------- Make a pattern: picked shapes made into a seamless repeat ----------
// Pick the shapes, drawings, text or pictures to repeat and run Make a pattern (the palette, or the right-click menu):
// they become one tile of a pattern that repeats without a seam, anything crossing the tile's edge carried round to
// the far side, set out in a grid, in bricks by row or bricks by column, with room between repeats if asked. The
// tile goes into Media as a picture and fills a new rectangle over the page (or the picked frame) as a Pattern fill,
// at the shapes' own size; the shapes themselves are hidden, not lost. Change them and run Remake the pattern on the
// filled layer (its right-click menu) to bring the tile up to date. Agents use make_pattern.
const PatternMaker = (() => {
  const LAYOUTS = [['grid', 'In a grid'], ['brickrow', 'Bricks by row'], ['brickcol', 'Bricks by column']];
  const fillable = L => !!PROPS[L.type]?.includes('patKind');
  const drawable = L => L && !['camera', 'audio', 'world', 'adjust'].includes(L.type);

  // the picked layers drawn into one tile, K times its size, each copy carried round the tile's edges
  async function tileOf(ids, layout = 'grid', gap = 0, k = 2) {
    const Ls = ids.map(id => S.layers.find(l => l.id === id)).filter(drawable); if (!Ls.length) throw new Error('pick the shapes to repeat first');
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const L of Ls) { const b = canvasBox(L); x0 = Math.min(x0, b.x - b.ex); y0 = Math.min(y0, b.y - b.ey); x1 = Math.max(x1, b.x + b.ex); y1 = Math.max(y1, b.y + b.ey); }
    const w = Math.max(1, x1 - x0 + Math.max(0, +gap || 0)), h = Math.max(1, y1 - y0 + Math.max(0, +gap || 0));
    // one repeat: a plain tile in a grid; two rows (or columns) of it, the second slid half way, for bricks
    const [uw, uh] = layout === 'brickrow' ? [w, 2 * h] : layout === 'brickcol' ? [2 * w, h] : [w, h];
    const spots = layout === 'brickrow' ? [[0, 0], [w / 2, h]] : layout === 'brickcol' ? [[0, 0], [w, h / 2]] : [[0, 0]];
    const keep = new Set(); const take = L => { keep.add(L.id); if (L.type === 'group') for (const K of S.layers) if (K.parent === L.id) take(K); };
    for (const L of Ls) { take(L); for (let G = groupOf(L); G; G = groupOf(G)) keep.add(G.id); }
    const was = S.layers.map(X => X.hidden), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(uw * k)); c.height = Math.max(1, Math.round(uh * k));
    const g = c.getContext('2d'), one = document.createElement('canvas'); one.width = c.width; one.height = c.height; const og = one.getContext('2d');
    try {
      S.layers.forEach(X => { X.hidden = !keep.has(X.id) || was[S.layers.indexOf(X)]; });
      await Fonts.ready?.(S.layers);
      // the artwork at each place in the repeat, and again one repeat over each way, so what crosses an edge comes round
      for (const [sx, sy] of spots) for (const ox of [-uw, 0, uw]) for (const oy of [-uh, 0, uh]) {
        og.clearRect(0, 0, one.width, one.height);
        renderScene(og, time, k, { dx: (-x0 + sx + ox + (+gap || 0) / 2) * k, dy: (-y0 + sy + oy + (+gap || 0) / 2) * k, transparent: true });
        g.drawImage(one, 0, 0);
      }
    } finally { S.layers.forEach((X, i) => { X.hidden = was[i]; }); render(); }
    return { canvas: c, w: uw, h: uh, box: [x0, y0, x1, y1] };
  }
  async function make(ids, opt = {}) {
    const layout = LAYOUTS.some(([v]) => v === opt.layout) ? opt.layout : 'grid', gap = Math.max(0, +opt.gap || 0);
    const r = await tileOf(ids, layout, gap), src = r.canvas.toDataURL('image/png');
    const n = Object.values(S.assets || {}).filter(A => A?.pattern).length + 1, id = opt.asset || 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    S.assets[id] = { name: opt.name || `Pattern ${n}`, src, w: r.canvas.width, h: r.canvas.height, pattern: { from: ids.slice(), layout, gap } };
    const im = new Image(); im.src = src; await im.decode().catch(() => {}); im._src = src; IMG[id] = im;
    return { id, w: r.w, h: r.h };
  }
  // fill a layer with the tile, at the artwork's own size
  function wear(L, id, w, extra = {}) { Object.assign(L.p, { grad: 'pattern', patKind: 'picture', patAsset: id, patSize: Math.round(w * 100) / 100, patX: 0, patY: 0, ...extra }); }
  async function makeAndFill(ids, opt = {}) {
    const art = ids.map(id => S.layers.find(l => l.id === id)).filter(Boolean), m = await make(ids, opt);
    let target = opt.target != null ? S.layers.find(l => String(l.id) === String(opt.target) || l.name === opt.target) : null;
    if (target && !fillable(target)) throw new Error(`${target.name} has no fill that takes a pattern`);
    if (!target) {
      // a rectangle over the page the artwork is on, or over the whole canvas
      const F = art.map(L => { let G = groupOf(L); while (G && !G.p.frame) G = groupOf(G); return G; }).find(Boolean), b = F ? canvasBox(F) : { x: S.w / 2, y: S.h / 2, ex: S.w / 2, ey: S.h / 2 };
      target = makeLayer('rect', { x: b.x, y: b.y, w: b.ex * 2, h: b.ey * 2, fill: '#ffffff', radius: 0, strokeWidth: 0 }, S.assets[m.id].name);
      if (F) target.parent = F.id;
      // under the artwork in the stack
      const i = S.layers.indexOf(target), lowest = Math.min(...art.map(L => S.layers.indexOf(L))); if (i > lowest) { S.layers.splice(i, 1); S.layers.splice(lowest, 0, target); }
    }
    wear(target, m.id, m.w); if (opt.hide !== false) for (const L of art) L.hidden = true;
    if (typeof tidyGroups === 'function') tidyGroups(); commit(); refresh(true);
    return { target, asset: m.id, tile: [Math.round(m.w), Math.round(m.h)] };
  }
  async function remake(L) {
    const A = S.assets?.[L.p.patAsset], P = A?.pattern; if (!P) throw new Error(`${L.name}'s pattern was not made from shapes here`);
    const ids = P.from.filter(id => S.layers.some(l => l.id === id)); if (!ids.length) throw new Error('the shapes it was made from are gone');
    const hidden = ids.map(id => S.layers.find(l => l.id === id)).map(X => [X, X.hidden]); hidden.forEach(([X]) => { X.hidden = false; });
    try { const m = await make(ids, { layout: P.layout, gap: P.gap, asset: L.p.patAsset, name: A.name }); L.p.patSize = Math.round(m.w * 100) / 100; }
    finally { hidden.forEach(([X, h]) => { X.hidden = h; }); }
    commit(); refresh(true); return L;
  }

  // ----- the window -----
  function open() {
    const ids = selLayers().filter(drawable).map(L => L.id); if (!ids.length) return status('Pick the shapes to repeat first');
    const w = document.createElement('div'); w.className = 'modal-wrap';
    w.innerHTML = `<div class="modal patmk"><h3>Make a pattern</h3>
      <p class="pm-note">The ${ids.length} picked become one tile that repeats without a seam. A rectangle over the page wears it as a Pattern fill, and the picked are hidden.</p>
      <div class="pm-row"><span>Set out</span><select class="mfield" data-p="layout">${LAYOUTS.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select></div>
      <div class="pm-row"><span>Room between</span><input class="mfield" type="number" min="0" step="1" data-p="gap" value="0"></div>
      <div class="mbtns"><button class="btn" data-a="close">Cancel</button><button class="btn primary" data-a="go">Make it</button></div></div>`;
    document.body.appendChild(w);
    w.addEventListener('pointerdown', e => { if (e.target === w) w.remove(); });
    w.addEventListener('click', async e => { const b = e.target.closest('[data-a]'); if (!b) return; if (b.dataset.a === 'close') return w.remove();
      b.disabled = true; try { const r = await makeAndFill(ids, { layout: w.querySelector('[data-p=layout]').value, gap: +w.querySelector('[data-p=gap]').value || 0 }); setSelection([r.target.id]); status(`Made ${S.assets[r.asset].name}: a ${r.tile[0]} by ${r.tile[1]} tile`); w.remove(); }
      catch (err) { status('No pattern made: ' + err.message); b.disabled = false; } });
  }
  COMMANDS.push({ group: 'Edit', label: 'Make a pattern from the picked…', keys: [], run: open });
  (window.LAYER_MENU ||= []).push(L => {
    const out = [];
    if (L.p.grad === 'pattern' && S.assets?.[L.p.patAsset]?.pattern) out.push({ label: 'Remake the pattern from its shapes', act: () => remake(L).then(() => status(`${L.name}: pattern brought up to date`)).catch(e => status(e.message)) });
    if (drawable(L) && selLayers().includes(L)) out.push({ label: 'Make a pattern from the picked…', act: open });
    return out;
  });

  // ----- for agents -----
  const pick = v => [].concat(v).map(x => S.layers.find(l => String(l.id) === String(x) || l.name === x)).filter(Boolean);
  Object.assign(LIVE.ops, {
    make_pattern: async a => {
      if (a?.remake != null) { const L = pick(a.remake)[0]; if (!L) throw new Error(`No layer ${a.remake}`); await remake(L); return { ok: true, layer: L.name, tile_px: +L.p.patSize }; }
      const art = pick(a?.layers ?? []); if (!art.length) throw new Error('give the layers to repeat');
      const r = await makeAndFill(art.map(L => L.id), { layout: a.layout, gap: a.gap, target: a.fill, hide: a.hide_shapes !== false, name: a.name });
      return { ok: true, filled: r.target.name, picture: S.assets[r.asset].name, tile: r.tile, layout: S.assets[r.asset].pattern.layout };
    },
  });
  return { tileOf, make, makeAndFill, remake, LAYOUTS };
})();
