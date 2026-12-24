// Other sizes: one design made again at other sizes, as a post goes out square, tall, as a story, a banner and an ad.
// Pick a frame, Make other sizes (the palette, or right-click the frame), tick the sizes or type your own, and each
// comes in as a new frame beside the others, its own copy to change. What fills the frame (a photo, a colour block)
// fills the new one, a photo still covering it without being squashed; everything else keeps its place by the edge or
// the middle it sat by, grows or shrinks with the frame's area but never past its edges, and keeps clear of what was
// above it; if it all no longer fits it is brought in together. Moves keep their keys. A frame with auto layout lays
// its copy out by its own rules. Agents use make_other_sizes.
const Sizes = (() => {
  const PRESETS = [['square', 'Square post', 1080, 1080], ['portrait', 'Portrait post', 1080, 1350], ['story', 'Story', 1080, 1920],
    ['landscape', 'Landscape', 1920, 1080], ['link', 'Link preview', 1200, 630], ['header', 'Header banner', 1500, 500], ['pin', 'Tall pin', 1000, 1500],
    ['leaderboard', 'Leaderboard ad', 728, 90], ['box', 'Box ad', 300, 250], ['skyscraper', 'Skyscraper ad', 160, 600], ['a4', 'A4 page', 794, 1123], ['letter', 'Letter page', 816, 1056]];
  const r2 = v => Math.round(v * 100) / 100;
  // the frame and everything in it, deep, as new layers with new ids
  function copyTree(F) {
    const all = [], walk = G => { for (const K of S.layers.filter(l => l.parent === G.id)) { all.push(K); if (K.type === 'group') walk(K); } }; walk(F);
    const ids = new Map(), cp = L => { const c = JSON.parse(JSON.stringify(L)); c.id = uid++; ids.set(L.id, c.id); return c; };
    const top = cp(F), kids = all.map(cp); for (const k of kids) k.parent = ids.get(k.parent) ?? top.id;
    const made = new Map([[F.id, top], ...all.map((L, i) => [L.id, kids[i]])]); for (const f of window.ON_COPIES || []) f(made);
    return { top, kids, ids };
  }
  const shift = (L, P, base, to, k) => { L.p[P] = r2(to); for (const q of L.keys[P] || []) q.v = r2(to + (q.v - base) * k); };
  const scaleBy = (L, k) => { L.p.scale = r2((L.p.scale ?? 1) * k * 1e4) / 1e4; for (const q of L.keys.scale || []) q.v = Math.round(q.v * k * 1e4) / 1e4; };

  // ----- one copy at W2 x H2 -----
  function makeOne(F, W2, H2, name, at) {
    const t = 0, o = state(F, t), W1 = Math.abs(o.w), H1 = Math.abs(o.h), ax = F.p.ax ?? o.x, ay = F.p.ay ?? o.y;
    const { top, kids, ids } = copyTree(F), srcOf = new Map([...ids].map(([a, b]) => [b, S.layers.find(l => l.id === a)])); top.name = name; top.p.w = W2; top.p.h = H2; top.p.w0 = W2; top.p.h0 = H2; delete top.keys.w; delete top.keys.h; delete top.keys.x; delete top.keys.y;
    top.p.x = r2(at.x + W2 / 2); top.p.y = r2(at.y + H2 / 2);
    const sA = Math.sqrt((W2 * H2) / (W1 * H1)), L1 = ax - W1 / 2, T1 = ay - H1 / 2, L2 = ax - W2 / 2, T2 = ay - H2 / 2;
    S.layers.push(top, ...kids);
    const direct = kids.filter(k => k.parent === top.id);
    // auto layout: its own rules place them; only the sizes and spacing change
    if ((F.p.layout || 'none') !== 'none') { top.p.gap = r2((+F.p.gap || 0) * sA); top.p.pad = r2((+F.p.pad || 0) * sA); top.p.hug = false; for (const K of direct) scaleBy(K, sA); top.edges = [L2, L2 + W2, T2, T2 + H2]; return top; }
    // where each one is in the original (by its own box, in the frame's own space)
    const items = [];
    for (const K of direct) {
      const src = srcOf.get(K.id); if (!src) continue; const b = box(src, t), l = b.x - b.ex, r = b.x + b.ex, tp = b.y - b.ey, bt = b.y + b.ey;
      const cover = Math.max(0, Math.min(r, L1 + W1) - Math.max(l, L1)) * Math.max(0, Math.min(bt, T1 + H1) - Math.max(tp, T1)) / (W1 * H1);
      items.push({ K, b, l, r, tp, bt, bg: cover >= .85 });
    }
    // what fills the frame fills the new one: a picture covers it, keeping its shape; a shape stretches to it
    for (const it of items.filter(q => q.bg)) { const K = it.K;
      if (K.type === 'image' || K.type === 'video' || !PROPS[K.type]?.includes('w')) { const k = Math.max(W2 / (it.b.ex * 2), H2 / (it.b.ey * 2)); scaleBy(K, k);
        shift(K, 'x', K.p.x, ax + (it.b.x - ax) * k, k); shift(K, 'y', K.p.y, ay + (it.b.y - ay) * k, k); }
      else { const fx = W2 / W1, fy = H2 / H1; K.p.w = r2(K.p.w * fx); K.p.h = r2(K.p.h * fy); for (const q of K.keys.w || []) q.v = r2(q.v * fx); for (const q of K.keys.h || []) q.v = r2(q.v * fy);
        shift(K, 'x', K.p.x, ax + (it.b.x - ax) * fx, fx); shift(K, 'y', K.p.y, ay + (it.b.y - ay) * fy, fy); } }
    // the rest, in clusters of what sits close together (a headline, its line and its button stay one block): each
    // cluster by the edge or the middle it sat by, sized with the area but never past the edges, the same inside it
    const rest = items.filter(q => !q.bg), pad = Math.min(W1, H1) * .1, up = rest.map((_, i) => i), root = i => up[i] === i ? i : (up[i] = root(up[i]));
    for (let i = 0; i < rest.length; i++) for (let j = i + 1; j < rest.length; j++) { const A = rest[i], B = rest[j];
      if (A.l - pad < B.r && B.l - pad < A.r && A.tp - pad < B.bt && B.tp - pad < A.bt) up[root(i)] = root(j); }
    const clusters = new Map(); rest.forEach((q, i) => { const k = root(i); if (!clusters.has(k)) clusters.set(k, []); clusters.get(k).push(q); });
    for (const C of clusters.values()) {
      const l = Math.min(...C.map(q => q.l)), r = Math.max(...C.map(q => q.r)), tp = Math.min(...C.map(q => q.tp)), bt = Math.max(...C.map(q => q.bt)), cx = (l + r) / 2, cy = (tp + bt) / 2, cw = r - l, ch = bt - tp;
      const s = Math.min(sA, .94 * W2 / Math.max(1, cw), .94 * H2 / Math.max(1, ch)), hw = cw * s / 2, hh = ch * s / 2;
      const gl = l - L1, gr = L1 + W1 - r, gt = tp - T1, gb = T1 + H1 - bt;
      let nx = Math.abs(cx - ax) < W1 * .06 ? ax + (cx - ax) * sA : gl <= gr ? L2 + gl * sA + hw : L2 + W2 - gr * sA - hw;
      let ny = Math.abs(cy - ay) < H1 * .1 ? ay + (cy - ay) * sA : gt <= gb ? T2 + gt * sA + hh : T2 + H2 - gb * sA - hh;
      nx = Math.min(L2 + W2 - hw, Math.max(L2 + hw, nx)); ny = Math.min(T2 + H2 - hh, Math.max(T2 + hh, ny));
      for (const q of C) { q.s = s; q.nx = nx + (q.b.x - cx) * s; q.ny = ny + (q.b.y - cy) * s; q.ex = q.b.ex * s; q.ey = q.b.ey * s; }
    }
    // keeping clear of what was above it: pushed down below anything it now runs into that it did not before
    const byTop = [...rest].sort((p, q) => p.tp - q.tp);
    for (let j = 0; j < byTop.length; j++) { const B = byTop[j];
      for (let i = 0; i < j; i++) { const A = byTop[i]; if (A.bt > B.tp + 1) continue; const gap = (B.tp - A.bt) * Math.min(1, sA);
        const across = Math.min(A.nx + A.ex, B.nx + B.ex) - Math.max(A.nx - A.ex, B.nx - B.ex) > 0;
        if (across && B.ny - B.ey < A.ny + A.ey + gap) B.ny = A.ny + A.ey + gap + B.ey; } }
    // all of it brought in together when it no longer fits
    if (rest.length) { const m = Math.min(W2, H2) * .03, lo = Math.min(...rest.map(q => q.ny - q.ey)), hi = Math.max(...rest.map(q => q.ny + q.ey)), le = Math.min(...rest.map(q => q.nx - q.ex)), ri = Math.max(...rest.map(q => q.nx + q.ex));
      const k = Math.min(1, (H2 - 2 * m) / Math.max(1, hi - lo), (W2 - 2 * m) / Math.max(1, ri - le));
      const cy = (lo + hi) / 2, cx = (le + ri) / 2, ty = Math.min(T2 + H2 - m - (hi - cy) * k, Math.max(T2 + m + (cy - lo) * k, cy)), tx = Math.min(L2 + W2 - m - (ri - cx) * k, Math.max(L2 + m + (cx - le) * k, cx));
      for (const q of rest) { q.nx = tx + (q.nx - cx) * k; q.ny = ty + (q.ny - cy) * k; q.s *= k; } }
    for (const it of rest) { const K = it.K, dx = K.p.x - it.b.x, dy = K.p.y - it.b.y; scaleBy(K, it.s); shift(K, 'x', K.p.x, it.nx + dx * it.s, it.s); shift(K, 'y', K.p.y, it.ny + dy * it.s, it.s); }
    // the frame's edges as they now are, so its pins do not move what was just placed
    top.edges = [L2, L2 + W2, T2, T2 + H2].map(v => Math.round(v * 1000) / 1000);
    return top;
  }
  // the sizes asked for, each beside the frames already there, in one step of undo
  function make(F, sizes) {
    if (!F || F.type !== 'group' || !F.p.frame) throw new Error('Pick a frame first: the design to make in other sizes');
    if (!sizes.length) throw new Error('Pick at least one size');
    const frames = S.layers.filter(L => L.type === 'group' && L.p.frame && L.parent == null), right = Math.max(...frames.map(G => { const o = state(G, 0); return o.x + Math.abs(o.w) / 2; }));
    const o = state(F, 0), top0 = o.y - Math.abs(o.h) / 2, gap = 80; let x = right + gap, maxB = 0; const made = [];
    commit(); const h0 = hi;
    for (const { w, h, name } of sizes) { const G = makeOne(F, w, h, `${F.name} ${name ? name + ' ' : ''}${w}×${h}`, { x, y: top0 }); made.push(G); x += w + gap; maxB = Math.max(maxB, top0 + h); }
    S.w = Math.min(16384, Math.max(S.w, Math.round(x))); S.h = Math.min(16384, Math.max(S.h, Math.round(maxB + gap)));
    tidyGroups(); setSelection(made.map(G => G.id)); refresh(true); commit();
    if (hi > h0 + 1) { hist.splice(h0 + 1, hi - h0 - 1); hi = h0 + 1; updateHistoryButtons(); }
    status(`Made ${made.length} other size${made.length === 1 ? '' : 's'} of ${F.name}`);
    return made;
  }
  const parse = list => list.map(s => { if (typeof s === 'object' && s) return { w: Math.round(+s.w || +s.width), h: Math.round(+s.h || +s.height), name: s.name || '' };
    const P = PRESETS.find(p => p[0] === String(s).toLowerCase() || p[1].toLowerCase() === String(s).toLowerCase()); if (P) return { w: P[2], h: P[3], name: P[1] };
    const m = /^(\d+)\s*[x×]\s*(\d+)$/i.exec(String(s).trim()); if (m) return { w: +m[1], h: +m[2], name: '' }; throw new Error(`no size called ${s}: use ${PRESETS.map(p => p[0]).join(', ')} or WIDTHxHEIGHT`); })
    .map(q => { if (!(q.w >= 16 && q.h >= 16 && q.w <= 8192 && q.h <= 8192)) throw new Error('sizes are 16 to 8192 px each way'); return q; });

  // ----- the dialog: the sizes as boxes to tick, and your own -----
  function open(F) {
    F ||= selLayers().find(L => L.type === 'group' && L.p.frame) || frameOfLayer(cur());
    if (!F) { UI.alert('Make other sizes', 'Pick a frame first: the design to make in other sizes.'); return; }
    const o = state(F, 0), W = Math.round(Math.abs(o.w)), H = Math.round(Math.abs(o.h));
    const w = document.createElement('div'); w.className = 'modal-wrap';
    w.innerHTML = `<div class="modal sizes"><h3></h3><p>Each comes in as a new frame beside the others, laid out for its shape.</p><div class="sizes-grid">${PRESETS.filter(p => p[2] !== W || p[3] !== H).map(p => `<label class="sizes-row"><input type="checkbox" value="${p[0]}"><span>${p[1]}</span><span class="sizes-px">${p[2]} × ${p[3]}</span></label>`).join('')}</div>
      <label class="sizes-own"><span>Your own sizes</span><input class="mfield" placeholder="1600x900, 640x640" spellcheck="false"></label><div class="mbtns"><button class="btn" data-c>Cancel</button><button class="btn primary" data-ok>Make them</button></div></div>`;
    w.querySelector('h3').textContent = `Other sizes of ${F.name} (${W} × ${H})`;
    document.body.appendChild(w); const close = () => w.remove();
    w.querySelector('[data-c]').onclick = close; w.addEventListener('pointerdown', e => { if (e.target === w) close(); });
    w.querySelector('[data-ok]').onclick = () => { try { const own = w.querySelector('.mfield').value.split(',').map(s => s.trim()).filter(Boolean);
      const list = parse([...[...w.querySelectorAll('.sizes-grid input:checked')].map(i => i.value), ...own]); make(F, list); close(); } catch (e) { UI.alert('Make other sizes', e.message); } };
  }
  COMMANDS.push({ group: 'Design', label: 'Make other sizes of this design (square, story, banner, ads)…', keys: [], run: () => open() });
  (window.LAYER_MENU ||= []).push(L => L.type === 'group' && L.p.frame ? [{ label: 'Make other sizes…', act: () => open(L) }] : []);
  if (typeof LIVE !== 'undefined') Object.assign(LIVE.ops, {
    make_other_sizes: a => {
      const F = a?.frame != null ? S.layers.find(l => l.id === +a.frame) || S.layers.find(l => l.name === a.frame) : selLayers().find(L => L.type === 'group' && L.p.frame);
      if (!F) throw new Error(a?.frame != null ? `No frame ${JSON.stringify(a.frame)}` : 'Pick a frame, or name one');
      const made = make(F, parse(Array.isArray(a.sizes) ? a.sizes : [a.sizes].filter(Boolean)));
      return { ok: true, made: made.map(G => ({ id: G.id, name: G.name, w: G.p.w, h: G.p.h })), presets: PRESETS.map(p => ({ name: p[0], label: p[1], w: p[2], h: p[3] })) };
    },
  });
  return { PRESETS, make, makeOne, parse, open };
})();
