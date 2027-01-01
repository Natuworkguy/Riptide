// Weave (intertwine): shapes in a group that cross go over and under each other where you say, as links of a chain,
// rings, ribbons or letters through a loop. Right-click a group, Weave where they cross…, then click on a place where
// two of its shapes cross: the one underneath there comes up over the other, in that crossing only; click it again
// to put it back. Esc or Done ends. Each crossing keeps its own over and under as the group moves, turns and scales,
// in pictures, video, PDFs and SVG. Agents use weave.
//
// A crossing is kept as the shape of the overlap round the place clicked (a mask in the group's own space), with the
// layer that comes up there; drawing it is drawing that layer once more over the group, inside that mask.
const Weave = (() => {
  const zonesOf = G => G?.p?.weave || [];
  const IMGS = new Map();
  const maskImg = z => { let im = IMGS.get(z.mask); if (!im) { im = new Image(); im.onload = () => render(); im.src = z.mask; IMGS.set(z.mask, im); if (IMGS.size > 200) IMGS.delete(IMGS.keys().next().value); } return im; };
  // the group's move as a matrix (its own space to the canvas)
  const gm = (G, t) => { const g = SHEET().c; g.setTransform(1, 0, 0, 1, 0, 0); groupTransform(g, G, t); return g.getTransform(); };
  let sheet = null; const SHEET = () => sheet ||= (() => { const cv2 = document.createElement('canvas'); return { cv: cv2, c: cv2.getContext('2d', { willReadFrequently: true }) }; })();

  // ----- drawn after the group's own layers (renderScene's GROUP_DRAWN hook): each crossing's layer once more on top -----
  function drawn(c, G, t, base) {
    const Z = zonesOf(G); if (!Z.length) return;
    const W = c.canvas.width, H = c.canvas.height, sh = SHEET(); if (sh.cv.width !== W || sh.cv.height !== H) { sh.cv.width = W; sh.cv.height = H; }
    for (const z of Z) {
      const i = S.layers.findIndex(l => l.id === z.kid), K = S.layers[i]; if (!K || K.parent !== G.id || !visibleAt(K, t)) continue;
      const im = maskImg(z); if (!(im.complete && im.naturalWidth)) continue;
      // where the crossing is on the sheet, so only that much is cleared and drawn
      const M = base.multiply(gm(G, t)), pts = [[z.x, z.y], [z.x + z.w, z.y], [z.x, z.y + z.h], [z.x + z.w, z.y + z.h]].map(([x, y]) => [M.a * x + M.c * y + M.e, M.b * x + M.d * y + M.f]);
      const x0 = Math.max(0, Math.floor(Math.min(...pts.map(p => p[0]))) - 2), y0 = Math.max(0, Math.floor(Math.min(...pts.map(p => p[1]))) - 2), x1 = Math.min(W, Math.ceil(Math.max(...pts.map(p => p[0]))) + 2), y1 = Math.min(H, Math.ceil(Math.max(...pts.map(p => p[1]))) + 2);
      if (x1 <= x0 || y1 <= y0) continue;
      const g = sh.c; g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; g.filter = 'none'; g.clearRect(x0, y0, x1 - x0, y1 - y0);
      g.save(); g.beginPath(); g.rect(x0, y0, x1 - x0, y1 - y0); g.clip(); g.setTransform(base); paintLayer(g, K, t, i, G); g.restore();
      g.save(); g.globalCompositeOperation = 'destination-in'; g.setTransform(M); g.imageSmoothingEnabled = true; g.drawImage(im, z.x, z.y, z.w, z.h); g.restore();
      c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'source-over'; c.drawImage(sh.cv, x0, y0, x1 - x0, y1 - y0, x0, y0, x1 - x0, y1 - y0); c.restore();
    }
  }
  (window.GROUP_DRAWN ||= []).push(drawn);

  // ----- a crossing from a place on the canvas -----
  // each layer of the group drawn alone in the group's own space, at K pixels a unit, as how much it covers
  function coverage(G, t) {
    const kids = groupKids(G).filter(K => visibleAt(K, t) && K.type !== 'group'); if (kids.length < 2) throw new Error(`"${G.name}" needs two or more shapes that cross`);
    const Gm = gm(G, t), inv = Gm.inverse(); let bx = Infinity, by = Infinity, ex = -Infinity, ey = -Infinity;
    for (const K of kids) { const B = canvasBox(K, t); for (const [x, y] of [[B.x - B.ex, B.y - B.ey], [B.x + B.ex, B.y - B.ey], [B.x - B.ex, B.y + B.ey], [B.x + B.ex, B.y + B.ey]]) { const ix = inv.a * x + inv.c * y + inv.e, iy = inv.b * x + inv.d * y + inv.f; bx = Math.min(bx, ix); by = Math.min(by, iy); ex = Math.max(ex, ix); ey = Math.max(ey, iy); } }
    bx -= 4; by -= 4; ex += 4; ey += 4; const k = Math.min(4, 1400 / Math.max(1, ex - bx, ey - by)), W = Math.max(1, Math.ceil((ex - bx) * k)), H = Math.max(1, Math.ceil((ey - by) * k));
    const cvs = document.createElement('canvas'); cvs.width = W; cvs.height = H; const g = cvs.getContext('2d', { willReadFrequently: true });
    const out = kids.map(K => { g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H);
      g.setTransform(new DOMMatrix([k, 0, 0, k, -bx * k, -by * k]).multiply(inv)); const i = S.layers.indexOf(K); paintLayer(g, K, t, i, G);
      const d = g.getImageData(0, 0, W, H).data, a = new Uint8Array(W * H); for (let j = 0; j < a.length; j++) a[j] = d[j * 4 + 3]; return { K, i, a }; });
    return { kids: out.sort((p, q) => p.i - q.i), bx, by, k, W, H, Gm, inv };
  }
  // what the crossing at canvas point (px, py) does: adds one, or takes away the one already there
  function at(G, px, py, t = time) {
    const C = coverage(G, t), ix = C.inv.a * px + C.inv.c * py + C.inv.e, iy = C.inv.b * px + C.inv.d * py + C.inv.f;
    const mx = Math.round((ix - C.bx) * C.k), my = Math.round((iy - C.by) * C.k);
    if (mx < 0 || my < 0 || mx >= C.W || my >= C.H) throw new Error('Click on the group, where two of its shapes cross');
    // a crossing already here: put it back
    const Z = zonesOf(G);
    for (let j = Z.length - 1; j >= 0; j--) { const z = Z[j]; if (ix < z.x || iy < z.y || ix > z.x + z.w || iy > z.y + z.h) continue;
      const im = maskImg(z); if (!(im.complete && im.naturalWidth)) continue; const s = document.createElement('canvas'); s.width = im.naturalWidth; s.height = im.naturalHeight; const sg = s.getContext('2d'); sg.drawImage(im, 0, 0);
      const ux = Math.floor((ix - z.x) / z.w * s.width), uy = Math.floor((iy - z.y) / z.h * s.height); if (sg.getImageData(Math.min(s.width - 1, ux), Math.min(s.height - 1, uy), 1, 1).data[3] > 100) {
        Z.splice(j, 1); if (!Z.length) delete G.p.weave; const K = S.layers.find(l => l.id === z.kid); return { removed: true, under: K?.name }; } }
    const here = C.kids.filter(q => q.a[my * C.W + mx] > 128);
    if (here.length < 2) throw new Error('Click where two of the group\'s shapes cross');
    const top = here[here.length - 1], under = here[here.length - 2], A = top.a, B = under.a, W = C.W, H = C.H;
    // the overlap of the two round the place clicked
    const seen = new Uint8Array(W * H), st = [my * W + mx]; seen[st[0]] = 1; let x0 = mx, y0 = my, x1 = mx, y1 = my, n = 0;
    while (st.length) { const j = st.pop(), x = j % W, y = (j / W) | 0; n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      for (const q of [j - 1, j + 1, j - W, j + W]) { if (q < 0 || q >= W * H || seen[q] || (q % W === 0 && j % W === W - 1) || (j % W === 0 && q % W === W - 1)) continue; if (A[q] > 96 && B[q] > 96) { seen[q] = 1; st.push(q); } } }
    // a pixel round it, so the edge of the one on top there is covered too
    const m = 3; x0 = Math.max(0, x0 - m); y0 = Math.max(0, y0 - m); x1 = Math.min(W - 1, x1 + m); y1 = Math.min(H - 1, y1 + m);
    const w = x1 - x0 + 1, h = y1 - y0 + 1, mk = document.createElement('canvas'); mk.width = w; mk.height = h; const mg = mk.getContext('2d'), img = mg.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let on = 0; const sx = x + x0, sy = y + y0;
      for (let dy = -1; dy <= 1 && !on; dy++) for (let dx = -1; dx <= 1 && !on; dx++) { const qx = sx + dx, qy = sy + dy; if (qx >= 0 && qy >= 0 && qx < W && qy < H && seen[qy * W + qx]) on = 1; }
      // inside the shape that comes up only: never more of it than is there
      const v = on ? B[sy * W + sx] : 0, o = (y * w + x) * 4; img.data[o] = img.data[o + 1] = img.data[o + 2] = 255; img.data[o + 3] = v; }
    mg.putImageData(img, 0, 0);
    const z = { kid: under.K.id, over: top.K.id, x: C.bx + x0 / C.k, y: C.by + y0 / C.k, w: w / C.k, h: h / C.k, mask: mk.toDataURL('image/png') };
    (G.p.weave ||= []).push(z);
    return { added: true, over: under.K.name, under: top.K.name, size: n };
  }

  // ----- clicking on the canvas -----
  let mode = null;
  function start(G) {
    stop(); const bar = document.createElement('div'); bar.className = 'weave-bar';
    bar.innerHTML = `<span>Weave ${String(G.name).replace(/</g, '&lt;')}: click where two shapes cross to swap which is on top there</span><button class="btn" data-a="clear">Undo all</button><button class="btn primary" data-a="done">Done</button>`;
    document.body.appendChild(bar);
    // at the canvas's top left, as the find bar is
    { const r = cv.getBoundingClientRect(); bar.style.left = Math.max(8, r.left + 8) + 'px'; bar.style.top = Math.max(8, r.top + 8) + 'px'; }
    const down = e => { if (e.button !== 0 || !mode) return; e.preventDefault(); e.stopImmediatePropagation();
      const [px, py] = toCanvas(e); try { const r = at(G, px, py); commit(); refresh(); status(r.removed ? `${r.under} goes back under there` : `${r.over} goes over ${r.under} there`); } catch (err) { status(err.message); } };
    const key = e => { if (e.key === 'Escape' || e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); stop(); } };
    bar.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.a === 'done') stop(); if (b.dataset.a === 'clear') { if (G.p.weave) { delete G.p.weave; commit(); refresh(); status(`${G.name} back to its plain order`); } } });
    cv.addEventListener('pointerdown', down, true); addEventListener('keydown', key, true); cv.style.cursor = 'crosshair';
    mode = { G, bar, down, key }; status(`Click where two shapes of ${G.name} cross`);
  }
  function stop() { if (!mode) return; cv.removeEventListener('pointerdown', mode.down, true); removeEventListener('keydown', mode.key, true); mode.bar.remove(); cv.style.cursor = ''; mode = null; }

  const isGroup = L => L?.type === 'group' && groupKids(L).filter(K => K.type !== 'group').length >= 2;
  (window.LAYER_MENU ||= []).push(L => { const G = isGroup(L) ? L : isGroup(groupOf(L)) ? groupOf(L) : null; return G ? [{ label: 'Weave where they cross…', act: () => start(G) }] : []; });
  COMMANDS.push({ group: 'Layer', label: 'Weave: shapes over and under where they cross…', keys: [], run: () => { const L = cur(), G = isGroup(L) ? L : isGroup(groupOf(L)) ? groupOf(L) : null; if (!G) return status('Pick a group of two or more shapes that cross'); start(G); } });
  LIVE.ops.weave = async a => {
    const G = S.layers.find(l => l.id === +a.group) || S.layers.find(l => l.name === String(a.group)); if (!G || G.type !== 'group') throw new Error(`No group ${JSON.stringify(a.group)}`);
    const list = () => zonesOf(G).map((z, j) => ({ n: j + 1, over: S.layers.find(l => l.id === z.kid)?.name, under: S.layers.find(l => l.id === z.over)?.name }));
    if (a.clear) { delete G.p.weave; commit(); refresh(); return { ok: true, crossings: [] }; }
    const pts = a.at ? (Array.isArray(a.at[0]) ? a.at : [a.at]) : []; const done = [];
    for (const [x, y] of pts) done.push(at(G, +x, +y));
    if (pts.length) { commit(); refresh(); }
    return { ok: true, done, crossings: list() };
  };
  return { at, drawn, start, stop, zonesOf, gm };
})();
