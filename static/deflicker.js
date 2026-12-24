// Deflicker: a clip whose brightness jumps from frame to frame (a timelapse shot with the camera's exposure hunting,
// lights on mains power filmed at the wrong shutter speed, an old film scan) made steady. Deflicker (a video clip's
// right-click menu, or the Deflicker group) measures each frame's brightness against the rest: block by block over
// the picture, taking the middle of the blocks' changes, so something moving through the shot does not count as
// flicker. Each frame is then brightened or darkened to the average of the frames round it, Smooth over frames each
// side, so slow changes (a sunset, a cloud) stay and the jumps go. The measuring is kept with the clip, by the
// footage's own time, so trimming or moving the clip keeps it right; Smooth over 0 turns it off. Agents use deflicker.
const Deflicker = (() => {
  Object.assign(DEFAULTS, { dflk: 0 });
  Object.assign(LABEL, { dflk: 'Smooth over' });
  PROPS.video.push('dflk');
  GROUPS.push(['Deflicker', ['dflk']]);

  // the brightness index of each measured frame, smoothed over w frames each side: what each frame is multiplied by
  const cache = new Map();
  function gains(tab, w) {
    const key = `${w}:${tab.l.length}:${tab.l[0]}:${tab.l[tab.l.length - 1]}:${tab.t[0]}`;
    let g = cache.get(key);
    if (!g) {
      const l = tab.l, n = l.length; g = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        // a plain average, its window kept whole near the ends by sliding it in
        const a = Math.max(0, Math.min(i - w, n - 1 - 2 * w)), b = Math.min(n - 1, a + 2 * w);
        let s = 0; for (let j = a; j <= b; j++) s += l[j];
        g[i] = Math.max(.5, Math.min(2, (s / (b - a + 1)) / (l[i] || 1)));
      }
      if (cache.size > 40) cache.clear(); cache.set(key, g);
    }
    return g;
  }
  // the frame showing at t, corrected: its gain goes into Exposure for the grade (a multiple of the pixels' values)
  function adjust(L, o, t) {
    const tab = L.p.dflkTab, w = Math.round(+o.dflk || 0); if (!tab?.t?.length || w < 1 || L.type !== 'video') return o;
    const ts = srcTime(L, kidT(L, t)), T = tab.t; let lo = 0, hi = T.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (T[m] <= ts) lo = m; else hi = m; }
    // the frame on screen is the last one that has started (a millisecond's grace, as the clip's frame times are rounded)
    const i = T[hi] <= ts + .002 ? hi : lo, g = gains(tab, w)[i];
    return Math.abs(g - 1) < 1e-4 ? o : { ...o, expo: (+o.expo || 0) + Math.log2(g) };
  }
  const on = L => L.type === 'video' && +L.p.dflk > 0 && !!L.p.dflkTab?.t?.length;

  // measuring: every frame of the clip where it shows, small, as 16 by 9 blocks; each block against its own middle
  // value over the clip, and the frame's index the middle of those
  async function measure(L, progress) {
    if (L?.type !== 'video') throw new Error('Select a video clip first');
    if (!VURL[L.p.asset]) throw new Error(`${L.name}'s footage has not loaded yet`);
    const t0 = lin(L), t1 = lout(L); if (t1 - t0 < 3 / FPS) throw new Error(`${L.name} is too short to measure`);
    const F = await Track.frames(L, t0, t1, FPS, 192, progress), BX = 16, BY = 9, n = F.list.length;
    const blocks = F.list.map(({ im }) => {
      const out = new Float64Array(BX * BY), cnt = new Float64Array(BX * BY), g = im.g || im;
      for (let y = 0; y < F.H; y++) for (let x = 0; x < F.W; x++) { const b = Math.min(BY - 1, Math.floor(y * BY / F.H)) * BX + Math.min(BX - 1, Math.floor(x * BX / F.W)); out[b] += g[y * F.W + x]; cnt[b]++; }
      for (let b = 0; b < out.length; b++) out[b] /= cnt[b] || 1;
      return out;
    });
    const med = a => { const s = Array.from(a).sort((p, q) => p - q), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
    const mid = new Float64Array(BX * BY); for (let b = 0; b < mid.length; b++) mid[b] = med(blocks.map(B => B[b]));
    // blocks too dark to say anything (or blown out) are left out of the vote
    const use = [...mid.keys()].filter(b => mid[b] > 6 && mid[b] < 250);
    if (use.length < 8) throw new Error(`${L.name} is almost all black or white: there is no brightness to measure`);
    const l = blocks.map(B => med(use.map(b => B[b] / mid[b])));
    const tab = { t: F.list.map(f => +srcTime(L, kidT(L, f.t)).toFixed(4)), l: l.map(v => +v.toFixed(5)) };
    const sd = Math.sqrt(l.slice(1).reduce((s, v, i) => s + (v / l[i] - 1) ** 2, 0) / Math.max(1, n - 1));
    return { tab, frames: n, jump: sd };
  }
  async function run(L, smooth) {
    status(`Measuring ${L?.name || 'the clip'}'s flicker…`);
    try {
      const r = await measure(L, f => status(`Measuring ${L.name}'s flicker… ${Math.round(f * 100)}%`));
      L.p.dflkTab = r.tab; L.p.dflk = Math.max(1, Math.min(60, Math.round(+smooth || +L.p.dflk || 6)));
      refresh(); status(`${L.name}: ${r.frames} frames measured, about ${(r.jump * 100).toFixed(1)}% from one frame to the next; each now evened out over ${L.p.dflk} frames each side`);
      return { frames: r.frames, jump: r.jump, smooth: L.p.dflk };
    } catch (e) { status(e.message); throw e; }
  }
  // the group's button
  const panel = L => L.type === 'video' ? `<div class="btnrow wide"><button class="tb small" data-dflk="measure" title="Measure each frame's brightness, then even it out">${L.p.dflkTab ? 'Measure again' : 'Measure the flicker'}</button></div>` : '';
  document.addEventListener('click', e => { const b = e.target.closest('[data-dflk]'); if (!b) return; const L = cur(); if (L?.type === 'video') run(L).catch(() => {}); });
  const items = L => L?.type === 'video' ? [{ label: L.p.dflkTab ? 'Deflicker again' : 'Deflicker', act: () => run(L).catch(() => {}) }] : [];

  const addCmd = (group, label, keys, run_) => { const c = { group, label, keys: keys ? keys.split('|') : [], run: run_ }; COMMANDS.push(c); for (const k of c.keys) BINDINGS.set(k, c); };
  addCmd('Colour', 'Deflicker the selected clip', '', () => { const L = cur(); if (L?.type !== 'video') return status('Select a video clip first'); run(L).catch(() => {}); });

  Object.assign(LIVE.ops, {
    deflicker: async a => {
      const L = S.layers.find(l => l.id === +a.layer) || S.layers.find(l => l.name === a.layer); if (!L) throw new Error(`No layer ${JSON.stringify(a.layer)}`);
      if (a.smooth != null && !(+a.smooth >= 0 && +a.smooth <= 60)) throw new Error('smooth is 0 (off) to 60 frames each side');
      if (+a.smooth === 0 && a.smooth != null) { L.p.dflk = 0; refresh(); return { ok: true, message: `${L.name}: deflicker off` }; }
      const r = await run(L, a.smooth); return { ok: true, message: `${L.name}: flicker evened out over ${r.smooth} frames each side`, ...r };
    },
  });
  return { adjust, on, measure, run, panel, items, gains };
})();
