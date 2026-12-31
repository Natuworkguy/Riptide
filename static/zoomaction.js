// Zoom to the action: a screen recording (or any clip where one part of the picture matters at a time) zooms in by
// itself on where things are happening, typing in a box, a list filling in, a menu opening, and back out when the
// whole picture changes or nothing happens for a while. The clip is read a few times a second, small; what changed
// since the last look is gathered on a grid, and a lone changed cell (a moving pointer) counts for little. Close
// targets are joined into one hold, short ones dropped, and the moves eased, starting a moment before the action so
// the view is there when it happens. The frame always stays covered. The result is the clip's own scale and place
// keys, to change by hand. One step to undo; agents use zoom_to_action.
const ZoomAction = (() => {
  const canDo = L => !!L && L.type === 'video' && !!L.p.asset;
  // for each look after the first: the box round what changed (0..1 across and down) and how much of the frame it is
  async function activity(V, o = {}, say = () => {}) {
    const t0 = lin(V), t1 = lout(V), fps = o.fps || 6;
    const F = await Track.frames(V, t0, t1, fps, 320, p => say(`Reading ${V.name}… ${Math.round(p * 100)}%`)), { W, H } = F;
    const CX = 32, CY = Math.max(6, Math.round(CX * H / W)), cw = W / CX, ch = H / CY, out = [];
    for (let i = 1; i < F.list.length; i++) {
      const a = F.list[i - 1].im.g, b = F.list[i].im.g, cnt = new Float32Array(CX * CY);
      for (let y = 0; y < H; y++) { const cy = Math.min(CY - 1, (y / ch) | 0); for (let x = 0; x < W; x++) if (Math.abs(a[y * W + x] - b[y * W + x]) > 12) cnt[cy * CX + Math.min(CX - 1, (x / cw) | 0)]++; }
      const on = new Uint8Array(CX * CY), need = cw * ch * .015; let n = 0;
      for (let k = 0; k < CX * CY; k++) if (cnt[k] > need) { on[k] = 1; n++; }
      // the changed cells in groups; a group of one or two cells (a pointer moving) is left out when bigger ones exist
      const lab = new Int32Array(CX * CY).fill(-1), groups = [];
      for (let k = 0; k < CX * CY; k++) { if (!on[k] || lab[k] >= 0) continue; const g = { cells: [], x0: 1e9, y0: 1e9, x1: -1, y1: -1 }, st = [k]; lab[k] = groups.length;
        while (st.length) { const q = st.pop(), qx = q % CX, qy = (q / CX) | 0; g.cells.push(q); g.x0 = Math.min(g.x0, qx); g.y0 = Math.min(g.y0, qy); g.x1 = Math.max(g.x1, qx); g.y1 = Math.max(g.y1, qy);
          for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const nx = qx + dx, ny = qy + dy; if (nx < 0 || ny < 0 || nx >= CX || ny >= CY) continue; const r = ny * CX + nx; if (on[r] && lab[r] < 0) { lab[r] = groups.length; st.push(r); } } }
        groups.push(g); }
      const big = groups.filter(g => g.cells.length > 2), use = big.length ? big : [];
      if (!use.length) { out.push({ t: F.list[i].t, box: null, area: 0, spread: n / (CX * CY) }); continue; }
      const x0 = Math.min(...use.map(g => g.x0)) / CX, y0 = Math.min(...use.map(g => g.y0)) / CY, x1 = (Math.max(...use.map(g => g.x1)) + 1) / CX, y1 = (Math.max(...use.map(g => g.y1)) + 1) / CY;
      out.push({ t: F.list[i].t, box: [x0, y0, x1, y1], area: (x1 - x0) * (y1 - y0), spread: n / (CX * CY) });
    }
    return { looks: out, aspect: F.srcW / F.srcH };
  }
  // the looks turned into holds: { t0, t1, cx, cy, z }, z 1 for the whole frame
  function plan(looks, o = {}) {
    const most = Math.max(1.1, Math.min(4, +o.most || 2)), hold = o.hold ?? 1.2, minLen = .8, aim = .62;
    const want = looks.map(l => {
      if (!l.box || l.area > .45 || l.spread > .3) return l.box || l.spread > .3 ? { t: l.t, z: 1, cx: .5, cy: .5, wide: true } : { t: l.t, idle: true };
      const bw = l.box[2] - l.box[0], bh = l.box[3] - l.box[1];
      return { t: l.t, cx: (l.box[0] + l.box[2]) / 2, cy: (l.box[1] + l.box[3]) / 2, z: Math.max(1, Math.min(most, aim / Math.max(bw, bh))) };
    });
    // idle looks keep the last view for a while, then go back to the whole frame
    let last = null, lastT = -1e9; const filled = want.map(w => { if (!w.idle) { last = w; lastT = w.t; return w; } return last && !last.wide && w.t - lastT <= hold ? { ...last, t: w.t } : { t: w.t, z: 1, cx: .5, cy: .5, wide: true }; });
    // runs of looks that want about the same view
    const same = (a, b) => (a.z === 1 && b.z === 1) || (Math.abs(a.cx - b.cx) < .14 / Math.max(a.z, b.z) + .05 && Math.abs(a.cy - b.cy) < .14 / Math.max(a.z, b.z) + .05 && Math.max(a.z, b.z) / Math.min(a.z, b.z) < 1.3);
    let runs = [];
    for (const w of filled) { const r = runs.at(-1);
      if (r && same(r, w)) { r.n++; r.cx += (w.cx - r.cx) / r.n; r.cy += (w.cy - r.cy) / r.n; r.z = Math.max(r.z, w.z); r.t1 = w.t; }
      else runs.push({ t0: w.t, t1: w.t, cx: w.cx, cy: w.cy, z: w.z, n: 1 }); }
    // too short to be worth a move: joined to the one before (or after)
    for (let changed = true; changed && runs.length > 1;) { changed = false;
      for (let i = 0; i < runs.length; i++) { const r = runs[i]; if (r.t1 - r.t0 >= minLen - 1e-6) continue;
        const into = i > 0 ? runs[i - 1] : runs[i + 1]; into.t0 = Math.min(into.t0, r.t0); into.t1 = Math.max(into.t1, r.t1); runs.splice(i, 1); changed = true; break; } }
    // neighbours that ended up alike become one
    runs = runs.reduce((acc, r) => { const p = acc.at(-1); if (p && same(p, r)) { p.t1 = r.t1; return acc; } acc.push({ ...r }); return acc; }, []);
    return runs.map(r => ({ t0: +r.t0.toFixed(3), t1: +r.t1.toFixed(3), cx: +r.cx.toFixed(3), cy: +r.cy.toFixed(3), z: +r.z.toFixed(3) }));
  }
  // the holds as the clip's scale and place keys, each move eased and starting a little before its hold
  function apply(V, holds, o = {}) {
    const ease = Math.max(.15, Math.min(2, +o.ease || .5)), base = state(V, lin(V)), s0 = base.scale ?? 1, bx = base.x, by = base.y;
    const Wl = base.w * s0 * (base.sx ?? 1), Hl = base.h * s0 * (base.sy ?? 1);
    for (const k of ['scale', 'x', 'y']) delete V.keys[k];
    V.p.scale = s0; V.p.x = bx; V.p.y = by;
    // the action is brought to where the clip's middle was; a clip that covered the canvas still covers it
    const covers = bx - Wl / 2 <= 1 && bx + Wl / 2 >= S.w - 1 && by - Hl / 2 <= 1 && by + Hl / 2 >= S.h - 1;
    const view = h => { if (h.z === 1) return { s: s0, x: bx, y: by };
      const W = Wl * h.z, H = Hl * h.z; let x = bx - (h.cx - .5) * W, y = by - (h.cy - .5) * H;
      if (covers) { x = Math.max(S.w - W / 2, Math.min(W / 2, x)); y = Math.max(S.h - H / 2, Math.min(H / 2, y)); }
      return { s: +(s0 * h.z).toFixed(4), x: +x.toFixed(2), y: +y.toFixed(2) }; };
    let prev = { s: s0, x: bx, y: by }, prevT = lin(V);
    const put = (t, v) => { t = frame(t); setKey(V, 'scale', t, v.s, 'easeInOut'); setKey(V, 'x', t, v.x, 'easeInOut'); setKey(V, 'y', t, v.y, 'easeInOut'); };
    put(lin(V), prev);
    for (const h of holds) { const v = view(h); if (Math.abs(v.s - prev.s) < 1e-3 && Math.abs(v.x - prev.x) < .5 && Math.abs(v.y - prev.y) < .5) continue;
      const end = Math.max(prevT + 1 / FPS, h.t0 - .15), start = Math.max(prevT, end - ease);
      put(start, prev); put(end, v); prev = v; prevT = end; }
    put(lout(V), prev);
  }
  async function zoom(V, o = {}, say = status) {
    if (!canDo(V)) throw new Error('Pick a video clip');
    const A = await activity(V, o, say), holds = plan(A.looks, o);
    if (o.findOnly) return { ok: true, layer: V.id, holds };
    commit(); const h0 = hi; apply(V, holds, o); refresh(true);
    if (hi > h0 + 1) { hist.splice(h0 + 1, hi - h0 - 1); hi = h0 + 1; updateHistoryButtons(); }
    const ins = holds.filter(h => h.z > 1).length, msg = ins ? `${V.name} zooms in ${ins} time${ins > 1 ? 's' : ''} on the action` : `Nothing in ${V.name} happens in one place long enough to zoom in on`;
    say(msg); return { ok: true, message: msg, layer: V.id, holds };
  }
  const run = V => { status('Looking for the action…'); zoom(V).catch(e => status(e.message)); };
  (window.LAYER_MENU ||= []).push(L => canDo(L) ? [{ label: 'Zoom to the action', act: () => run(L) }] : []);
  COMMANDS.push({ group: 'Film', label: 'Zoom to the action (screen recordings)', keys: [], run: () => { const L = cur(); if (!canDo(L)) return status('Pick a video clip'); run(L); } });
  LIVE.ops.zoom_to_action = async a => {
    const V = S.layers.find(l => String(l.id) === String(a?.layer) || l.name === a?.layer) || (a?.layer == null ? cur() : null); if (!V) throw new Error(`No layer ${JSON.stringify(a?.layer)}`);
    return zoom(V, { most: a?.most, hold: a?.hold, ease: a?.ease, findOnly: !!a?.find_only }, () => {});
  };
  return { activity, plan, apply, zoom };
})();
