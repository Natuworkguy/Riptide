// Shot changes: a clip that holds a whole edit (a finished film, a reel, a screen recording of one) cut back into its
// shots, as scene edit detection does. Split at shot changes (right-click a clip, or the palette) reads the clip,
// finds every hard cut and splits the clip there, each shot its own piece in one step of undo; Mark shot changes
// puts a marker at each cut and leaves the clip whole. A cut is a big jump in colour and picture from one frame to
// the next that stays: fast motion moves the picture a little each frame, and a flash (a camera flash, a lightning
// strike) jumps and comes back, so neither counts. Dissolves and fades are not cuts and are left alone.
// Sensitivity (0 to 100) sets how big a jump counts. Agents use find_shot_changes.
const SceneCut = (() => {
  const TW = 64, HB = 4;
  // a small colour copy of each frame read, and its colour histogram (4 levels a channel, 64 bins)
  async function reader(L) {
    const url = VURL[L.p.asset]; if (!url) throw new Error(`${L.name}'s footage has not loaded yet`);
    const v = document.createElement('video'); v.muted = true; v.preload = 'auto'; v.src = url;
    await new Promise((ok, no) => { v.addEventListener('loadeddata', ok, { once: true }); v.addEventListener('error', () => no(new Error('could not read the video')), { once: true }); });
    const W = TW, H = Math.max(8, Math.round(TW * (v.videoHeight || 9) / (v.videoWidth || 16)));
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d', { willReadFrequently: true });
    const cache = new Map();
    const grab = async t => {
      const key = Math.round(t * 1e4); if (cache.has(key)) return cache.get(key);
      const ct = clipT(L, t);
      await new Promise(res => { if (Math.abs(v.currentTime - ct) < .0005 && v.readyState >= 2) return res(); const to = setTimeout(res, 3000); v.addEventListener('seeked', () => { clearTimeout(to); res(); }, { once: true }); v.currentTime = ct; });
      g.drawImage(v, 0, 0, W, H); const d = g.getImageData(0, 0, W, H).data, hist = new Float32Array(HB ** 3), px = new Uint8Array(W * H * 3);
      for (let i = 0, j = 0; i < d.length; i += 4, j += 3) { px[j] = d[i]; px[j + 1] = d[i + 1]; px[j + 2] = d[i + 2]; hist[(d[i] >> 6) * 16 + (d[i + 1] >> 6) * 4 + (d[i + 2] >> 6)]++; }
      for (let b = 0; b < hist.length; b++) hist[b] /= W * H;
      const f = { hist, px }; cache.set(key, f); if (cache.size > 64) cache.delete(cache.keys().next().value); return f;
    };
    return { grab, done: () => { v.removeAttribute('src'); v.load(); } };
  }
  // how different two frames are, 0 to 1: half how far their colours moved (histogram), half how much the picture
  // itself changed (each pixel's mean change, where a third of the full range or more counts as all of it)
  // (W: how much the histogram counts; the rest is the picture)
  function diff(a, b, w = .5) {
    let h = 0; for (let i = 0; i < a.hist.length; i++) h += Math.abs(a.hist[i] - b.hist[i]); h /= 2;
    let p = 0; for (let i = 0; i < a.px.length; i++) p += Math.abs(a.px[i] - b.px[i]); p /= a.px.length * 255;
    return w * h + (1 - w) * Math.min(1, p * 3);
  }
  // every hard cut in the clip, as timeline times (the first frame of each new shot)
  async function find(L, { sensitivity = 50, progress } = {}) {
    if (L?.type !== 'video') throw new Error('Select a video clip first');
    const t0 = lin(L), t1 = lout(L), fr = 1 / FPS, n = Math.floor((t1 - t0) / fr + 1e-6);
    if (n < 4) throw new Error(`${L.name} is too short to look for shot changes`);
    const T = .45 - .3 * Math.max(0, Math.min(100, +sensitivity)) / 100, rd = await reader(L), at = i => t0 + (i + .5) * fr;
    const STEP = 4, cuts = [];
    try {
      let prev = await rd.grab(at(0));
      for (let i = STEP; i < n + STEP; i += STEP) {
        const k = Math.min(n - 1, i); if (k <= i - STEP) break;
        const next = await rd.grab(at(k)); progress?.(k / n);
        if (diff(prev, next) > T * .5) {
          // somewhere between: every frame, and the biggest single jump
          const fs = []; for (let j = i - STEP; j <= k; j++) fs.push(await rd.grab(at(j)));
          const ds = fs.slice(1).map((f, q) => diff(fs[q], f)); let m = 0; ds.forEach((d, q) => { if (d > ds[m]) m = q; });
          const others = ds.filter((_, q) => q !== m), calm = others.length ? Math.max(...others) : 0, j = i - STEP + m + 1;
          if (ds[m] > T && ds[m] > 2.5 * Math.max(calm, .02) && j > 1 && j < n - 1) {
            // it stays changed: a few frames on is still unlike the frame before the jump, and unlike a few frames
            // before it too (a flash jumps and comes back, so neither its start nor its end counts). Weighted to
            // colour, which motion hardly moves
            const after = await rd.grab(at(Math.min(n - 1, j + 4))), P = Math.max(T, .25) * .6;
            const ok = diff(await rd.grab(at(j - 1)), after, .8) > P && diff(await rd.grab(at(Math.max(0, j - 5))), after, .8) > P;
            if (ok && !cuts.some(c => Math.abs(c - (t0 + j * fr)) < 3 * fr)) cuts.push(+(t0 + j * fr).toFixed(4));
          }
        }
        prev = next;
      }
    } finally { rd.done(); }
    return cuts;
  }
  // the clip split at times TS (one step of undo: nothing is refreshed till the end), each piece named in order
  function splitAt(L, ts) {
    const base = L.name, pieces = [L]; let c0 = L, n = 1;
    for (const t of ts) {
      if (t <= lin(c0) + 1e-3 || t >= lout(c0) - 1e-3) continue;
      const c = JSON.parse(JSON.stringify(c0)); c.id = uid++; c.name = `${base} (${++n})`; c.in = t;
      const e = played(c0, t), all = played(c0, lout(c0)), v = c0.p.vin || 0;
      if (c0.p.reverse) c0.p.vin = v + all - e; else c.p.vin = v + e;
      c0.out = t; S.layers.splice(S.layers.indexOf(c0) + 1, 0, c); pieces.push(c); c0 = c;
    }
    return pieces;
  }
  async function run(L, mode = 'split', sensitivity = 50) {
    if (L?.type !== 'video') { status('Select a video clip first'); throw new Error('Select a video clip first'); }
    status(`Looking for shot changes in ${L.name}…`);
    try {
      const cuts = await find(L, { sensitivity, progress: f => status(`Looking for shot changes in ${L.name}… ${Math.round(f * 100)}%`) });
      if (!cuts.length) { status(`No shot changes found in ${L.name}`); return { cuts, pieces: 1 }; }
      if (mode === 'markers') {
        S.markers ||= []; for (const t of cuts) if (!S.markers.some(m => Math.abs(m.t - t) < 1e-3)) S.markers.push({ t: frame(t), label: 'Cut' });
        S.markers.sort((a, b) => a.t - b.t); refresh(); status(`${cuts.length} shot change${cuts.length === 1 ? '' : 's'} marked in ${L.name}`);
        return { cuts, pieces: 1 };
      }
      const P = splitAt(L, cuts); sel = L.id; refresh();
      status(`${L.name} split into ${P.length} shots at ${cuts.map(fmtTime).join(', ')}`);
      return { cuts, pieces: P.length, layers: P.map(l => l.id) };
    } catch (e) { status(e.message); throw e; }
  }

  const items = L => L?.type === 'video' ? [{ label: 'Split at shot changes', act: () => run(L).catch(() => {}) }, { label: 'Mark shot changes', act: () => run(L, 'markers').catch(() => {}) }] : [];
  const addCmd = (group, label, keys, run_) => { const c = { group, label, keys: keys ? keys.split('|') : [], run: run_ }; COMMANDS.push(c); for (const k of c.keys) BINDINGS.set(k, c); };
  addCmd('Timeline', 'Split the selected clip at its shot changes', '', () => run(cur()).catch(() => {}));
  addCmd('Timeline', "Mark the selected clip's shot changes", '', () => run(cur(), 'markers').catch(() => {}));

  Object.assign(LIVE.ops, {
    find_shot_changes: async a => {
      const L = S.layers.find(l => l.id === +a.layer) || S.layers.find(l => l.name === a.layer); if (!L) throw new Error(`No layer ${JSON.stringify(a.layer)}`);
      if (L.type !== 'video') throw new Error(`${L.name} is not a video clip`);
      const mode = a.then ?? 'none'; if (!['split', 'markers', 'none'].includes(mode)) throw new Error('then is split, markers or none');
      const s = a.sensitivity ?? 50; if (!(+s >= 0 && +s <= 100)) throw new Error('sensitivity is 0 to 100');
      if (mode === 'none') { const cuts = await find(L, { sensitivity: +s }); return { ok: true, message: `${cuts.length} shot change${cuts.length === 1 ? '' : 's'} in ${L.name}`, cuts }; }
      const r = await run(L, mode, +s);
      return { ok: true, message: mode === 'split' ? `${L.name} in ${r.pieces} shots` : `${r.cuts.length} shot changes marked`, ...r };
    },
  });
  return { find, splitAt, run, items, diff };
})();
