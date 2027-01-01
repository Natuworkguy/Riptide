// Laying out photos, as a photo book or a collage maker does: pick some pictures or clips, right-click, Lay out
// photos… (or the palette, for every picture on the page), and pick how. Rows fills the page with rows of equal
// height, each photo in its own shape, the number of rows chosen so the block fills the page best. Collage fits them
// together like a puzzle, side by side and one over another, so the whole comes out the page's shape with almost
// nothing cut off. Grid gives every photo the same cell, filled and cropped. Columns stacks them down columns, each
// photo the column's width. Each photo goes into a frame of its own with the gap round it and rounded corners if
// wanted, an ordinary frame to move, swap or key afterwards; the frame crops, so a photo can be slid inside it.
// One step to undo. Agents use layout_photos.
const PhotoLayout = (() => {
  const can = L => L && ['image', 'video', 'gif'].includes(L.type);
  const KINDS = [['rows', 'Rows'], ['collage', 'Collage'], ['grid', 'Grid'], ['columns', 'Columns']];
  const aspectOf = L => { const b = bounds(L, time); return Math.max(.05, Math.abs(b.w) / Math.max(1, Math.abs(b.h))); };

  // ----- rows: split the run into rows so each row, made as wide as the page, comes out about the same height -----
  function partition(as, k) {          // the run of aspects split into k rows with their sums as even as can be (dynamic programming)
    const n = as.length, pre = [0]; for (const a of as) pre.push(pre.at(-1) + a); const ideal = pre[n] / k, cost = (i, j) => (pre[j] - pre[i] - ideal) ** 2;
    const D = Array.from({ length: k + 1 }, () => new Float64Array(n + 1).fill(Infinity)), B = Array.from({ length: k + 1 }, () => new Int32Array(n + 1));
    D[0][0] = 0; for (let r = 1; r <= k; r++) for (let j = r; j <= n; j++) for (let i = r - 1; i < j; i++) { const v = D[r - 1][i] + cost(i, j); if (v < D[r][j]) { D[r][j] = v; B[r][j] = i; } }
    const cuts = []; for (let r = k, j = n; r > 0; r--) { const i = B[r][j]; cuts.unshift([i, j]); j = i; } return cuts;
  }
  function rows(as, W, H, gap) {
    let best = null;
    for (let k = 1; k <= Math.min(as.length, 40); k++) {
      const rs = partition(as, k), hs = rs.map(([i, j]) => (W - gap * (j - i - 1)) / as.slice(i, j).reduce((s, a) => s + a, 0)), total = hs.reduce((s, h) => s + h, 0) + gap * (k - 1);
      const score = Math.abs(Math.log(total / H)); if (!best || score < best.score) best = { score, rs, hs, total };
    }
    // the block scaled to fit the page both ways, in the middle
    const s = Math.min(1, H / best.total), out = []; let y = (H - best.total * s) / 2;
    best.rs.forEach(([i, j], r) => { const h = best.hs[r] * s, rowW = as.slice(i, j).reduce((sm, a) => sm + a * h, 0) + gap * s * (j - i - 1); let x = (W - rowW) / 2;
      for (let q = i; q < j; q++) { out[q] = [x, y, as[q] * h, h]; x += as[q] * h + gap * s; } y += h + gap * s; });
    return out;
  }
  // ----- collage: a tree of side-by-side and one-over-another joins whose whole has the page's shape -----
  function collage(as, W, H, gap) {
    const want = W / H; let best = null, seed = 7;
    const rnd = () => (seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff;
    const build = idx => { if (idx.length === 1) return { leaf: idx[0], a: as[idx[0]] };
      const cut = 1 + Math.floor(rnd() * (idx.length - 1)), L = build(idx.slice(0, cut)), R = build(idx.slice(cut)), side = rnd() < .5;
      return { L, R, side, a: side ? L.a + R.a : 1 / (1 / L.a + 1 / R.a) }; };
    // many tries, each regrown at random; the one whose shape is nearest the page's wins
    for (let t = 0; t < 600; t++) { const idx = as.map((_, i) => i); const tr = build(idx), sc = Math.abs(Math.log(tr.a / want)); if (!best || sc < best.sc) best = { tr, sc }; if (sc < .002) break; }
    const out = [];
    const place = (nd, x, y, w, h) => { if (nd.leaf != null) { out[nd.leaf] = [x, y, w, h]; return; }
      if (nd.side) { const w1 = (w - gap) * nd.L.a / (nd.L.a + nd.R.a); place(nd.L, x, y, w1, h); place(nd.R, x + w1 + gap, y, w - w1 - gap, h); }
      else { const h1 = (h - gap) * (1 / nd.L.a) / (1 / nd.L.a + 1 / nd.R.a); place(nd.L, x, y, w, h1); place(nd.R, x, y + h1 + gap, w, h - h1 - gap); } };
    place(best.tr, 0, 0, W, H); return out;
  }
  function grid(as, W, H, gap) {
    const n = as.length, avg = as.reduce((s, a) => s + a, 0) / n; let bestC = 1, bs = Infinity;
    for (let c = 1; c <= n; c++) { const r = Math.ceil(n / c), cw = (W - gap * (c - 1)) / c, ch = (H - gap * (r - 1)) / r, sc = Math.abs(Math.log((cw / ch) / avg)) + (r * c - n) * .08; if (sc < bs) { bs = sc; bestC = c; } }
    const c = bestC, r = Math.ceil(n / c), cw = (W - gap * (c - 1)) / c, ch = (H - gap * (r - 1)) / r;
    return as.map((_, i) => { const row = Math.floor(i / c), inRow = Math.min(c, n - row * c), x0 = (W - (inRow * cw + gap * (inRow - 1))) / 2;
      return [x0 + (i % c) * (cw + gap), row * (ch + gap), cw, ch]; });
  }
  function columns(as, W, H, gap) {
    const n = as.length; let best = null;
    for (let k = 1; k <= Math.min(n, 8); k++) { const cw = (W - gap * (k - 1)) / k, hs = new Array(k).fill(0), at = [];
      as.forEach((a, i) => { const c = hs.indexOf(Math.min(...hs)); at[i] = [c, hs[c]]; hs[c] += cw / a + gap; });
      const tall = Math.max(...hs) - gap, sc = Math.abs(Math.log(tall / H)) + (Math.max(...hs) - Math.min(...hs)) / H * .3; if (!best || sc < best.sc) best = { sc, k, cw, at, tall }; }
    const s = Math.min(1, H / best.tall), x0 = (W - (best.cw * best.k + gap * (best.k - 1)) * s) / 2, y0 = (H - best.tall * s) / 2;
    return as.map((a, i) => { const [c, y] = best.at[i]; return [x0 + c * (best.cw + gap) * s, y0 + y * s, best.cw * s, best.cw / a * s]; });
  }

  function lay(ls, o = {}) {
    ls = ls.filter(can); if (ls.length < 2) throw new Error('Pick two or more pictures or clips');
    const kind = o.layout || 'collage'; if (!KINDS.some(([k]) => k === kind)) throw new Error(`layout is ${KINDS.map(([k]) => k).join(', ')}`);
    const gap = Math.max(0, Math.min(200, +(o.gap ?? 12))), radius = Math.max(0, Math.min(400, +(o.corners ?? 0))), M = Math.max(0, +(o.margin ?? gap)), W = S.w - 2 * M, H = S.h - 2 * M;
    const as = ls.map(aspectOf), cells = ({ rows, collage, grid, columns })[kind](as, W, H, gap).map(([x, y, w, h]) => [x + M, y + M, Math.max(4, w), Math.max(4, h)]), t = time, made = [];
    ls.forEach((L, i) => {
      const [x, y, w, h] = cells[i], cx = x + w / 2, cy = y + h / 2;
      for (const k of ['x', 'y', 'scale', 'sx', 'sy', 'rotation']) delete L.keys[k];
      // a photo already in a frame of ours is moved with it; otherwise it gets one
      const old = L.parent != null ? S.layers.find(F => F.id === L.parent && F.p?.frame && F.p.photoCell) : null;
      const b = bounds(L, t), bw = Math.max(1, Math.abs(b.w)), bh = Math.max(1, Math.abs(b.h));
      L.p.x = cx; L.p.y = cy; L.p.rotation = 0; L.p.sx = Math.sign(L.p.sx || 1); L.p.sy = Math.sign(L.p.sy || 1); L.p.scale = Math.max(w / bw, h / bh);
      let F = old;
      if (F) Object.assign(F.p, { x: cx, y: cy, w, h, ax: cx, ay: cy, w0: w, h0: h, fradius: radius });
      else { if (L.parent != null) delete L.parent;
        F = makeLayer('group', { x: cx, y: cy, w, h, ax: cx, ay: cy, w0: w, h0: h, frame: true, clip: true, ffill: '', fopacity: 100, fradius: radius, fstroke: '', photoCell: true }, `${L.name} frame`);
        F.in = L.in; F.out = L.out; S.layers.splice(S.layers.indexOf(F), 1); S.layers.splice(S.layers.indexOf(L), 0, F); L.parent = F.id; }
      for (const k of ['x', 'y', 'w', 'h']) delete F.keys?.[k];
      made.push(F);
    });
    tidyGroups(); setSelection(made.map(F => F.id)); refresh(true); commit();
    // how much of each photo the cells cut off, so a layout can be judged
    const cut = ls.map((L, i) => { const [, , w, h] = cells[i], a = as[i]; return 1 - Math.min(w / h, a) / Math.max(w / h, a); });
    return { layout: kind, frames: made.map(F => F.id), cells: cells.map(c => c.map(v => Math.round(v))), cropped: +(cut.reduce((s, v) => s + v, 0) / cut.length).toFixed(3) };
  }

  // ----- the window -----
  function open(ids) {
    const ls = (ids?.length ? ids.map(id => S.layers.find(L => L.id === id)) : S.layers).filter(can);
    if (ls.length < 2) return status('Pick two or more pictures or clips, or put them on the page');
    let kind = 'collage';
    const w = document.createElement('div'); w.className = 'modal-wrap';
    w.innerHTML = `<div class="modal photolay"><h3>Lay out ${ls.length} photos</h3>
      <div class="pl-kinds">${KINDS.map(([k, v]) => `<button class="pl-k${k === kind ? ' on' : ''}" data-k="${k}">${ICONS[k]}<span>${v}</span></button>`).join('')}</div>
      <div class="pl-f"><label>Gap</label><input class="mfield" type="number" min="0" max="200" value="12" data-f="gap"><label>Corners</label><input class="mfield" type="number" min="0" max="400" value="0" data-f="corners"></div>
      <div class="mbtns"><button class="btn primary" data-a="ok">Lay them out</button><button class="btn" data-a="x">Cancel</button></div></div>`;
    document.body.appendChild(w);
    w.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') w.remove(); });
    w.addEventListener('click', e => { const k = e.target.closest('[data-k]')?.dataset.k; if (k) { kind = k; w.querySelectorAll('.pl-k').forEach(b => b.classList.toggle('on', b.dataset.k === k)); return; }
      const a = e.target.closest('button')?.dataset.a; if (a === 'x' || (!a && e.target === w)) return w.remove();
      if (a === 'ok') { try { const r = lay(ls, { layout: kind, gap: +w.querySelector('[data-f=gap]').value, corners: +w.querySelector('[data-f=corners]').value }); w.remove();
        status(`${ls.length} photos laid out in ${KINDS.find(x => x[0] === kind)[1].toLowerCase()}${r.cropped > .01 ? `, ${Math.round(r.cropped * 100)}% cut off on average` : ''}`); } catch (err) { status(err.message); } } });
  }
  const box = (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1.5"/>`;
  const ICONS = { rows: `<svg viewBox="0 0 48 32">${box(2, 2, 14, 13) + box(18, 2, 10, 13) + box(30, 2, 16, 13) + box(2, 17, 20, 13) + box(24, 17, 22, 13)}</svg>`,
    collage: `<svg viewBox="0 0 48 32">${box(2, 2, 22, 28) + box(26, 2, 20, 12) + box(26, 16, 9, 14) + box(37, 16, 9, 14)}</svg>`,
    grid: `<svg viewBox="0 0 48 32">${box(2, 2, 13, 13) + box(17, 2, 14, 13) + box(33, 2, 13, 13) + box(2, 17, 13, 13) + box(17, 17, 14, 13) + box(33, 17, 13, 13)}</svg>`,
    columns: `<svg viewBox="0 0 48 32">${box(2, 2, 13, 16) + box(2, 20, 13, 10) + box(17, 2, 14, 10) + box(17, 14, 14, 16) + box(33, 2, 13, 20) + box(33, 24, 13, 6)}</svg>`, };
  document.head.append(Object.assign(document.createElement('style'), { textContent:
    `.photolay{width:min(460px,calc(100vw - 40px))}.pl-kinds{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin:14px 0}
     .pl-k{display:flex;flex-direction:column;align-items:center;gap:6px;padding:10px 6px;border:1px solid var(--line-2);border-radius:8px;color:var(--dim);font-size:12px}
     .pl-k svg{width:48px;height:32px;fill:currentColor;opacity:.75}.pl-k.on{border-color:var(--accent);color:var(--accent)}
     .pl-f{display:flex;align-items:center;gap:10px;margin:0 0 16px}.pl-f label{color:var(--dim);font-size:12px}.pl-f label+.mfield{margin:0 10px 0 0;height:28px;width:80px}
     .photolay .mbtns{justify-content:flex-start;gap:8px}` }));
  (window.LAYER_MENU ||= []).push(L => can(L) && selLayers().filter(can).length >= 2 ? [{ label: 'Lay out photos…', act: () => open(selLayers().filter(can).map(x => x.id)) }] : []);
  COMMANDS.push({ group: 'Arrange', label: 'Lay out photos…', keys: [], run: () => open(selLayers().filter(can).map(x => x.id)) });
  LIVE.ops.layout_photos = async a => {
    a ||= {}; const ls = a.layers?.length ? a.layers.map(x => { const L = S.layers.find(l => String(l.id) === String(x) || l.name === x); if (!L) throw new Error(`No layer ${JSON.stringify(x)}`); return L; }) : S.layers.filter(can);
    const r = lay(ls, { layout: a.layout, gap: a.gap, corners: a.corners, margin: a.margin }); return { ok: true, ...r };
  };
  return { lay, open, rows, collage, grid, columns };
})();
