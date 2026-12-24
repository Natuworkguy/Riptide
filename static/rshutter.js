// Rolling shutter repair: a phone or action camera reads its picture row by row, top to bottom, so in a quick pan
// upright things lean and in a quick tilt they stretch or squash. Repair rolling shutter (a video clip's right-click
// menu, or the Rolling shutter group) measures how fast the picture moves at each frame, by following points from
// frame to frame, then puts each row back where it was at the middle of the frame. Read time is how long the camera
// takes to read a frame, as a share of the time between frames (most phones are 50 to 90). The measuring is kept with
// the clip by the footage's own time, so trims and moves keep it right; Read time 0 turns it off. Agents use
// rolling_shutter.
const RShutter = (() => {
  Object.assign(DEFAULTS, { rsRead: 0 });
  Object.assign(LABEL, { rsRead: 'Read time %' });
  if (!PROPS.video.includes('rsRead')) PROPS.video.push('rsRead');
  if (!GROUPS.some(g => g[0] === 'Rolling shutter')) GROUPS.push(['Rolling shutter', ['rsRead']]);
  const on = L => L.type === 'video' && +L.p.rsRead > 0 && !!L.p.rsTab?.t?.length;

  // the picture's speed at a footage time: a share of its width and height a frame
  function speed(tab, ts) {
    const T = tab.t; let lo = 0, hi = T.length - 1; if (!(hi >= 0)) return [0, 0];
    if (ts <= T[0]) return [tab.vx[0], tab.vy[0]]; if (ts >= T[hi]) return [tab.vx[hi], tab.vy[hi]];
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (T[m] <= ts) lo = m; else hi = m; }
    const f = (ts - T[lo]) / ((T[hi] - T[lo]) || 1); return [tab.vx[lo] + (tab.vx[hi] - tab.vx[lo]) * f, tab.vy[lo] + (tab.vy[hi] - tab.vy[lo]) * f];
  }
  // the frame showing at t with each row put back: drawn as thin strips, each moved by how far the picture had gone
  // when its row was read; the frame as it was goes underneath, so nothing shows through at the sides
  const OUT = new Map();
  function frame(L, o, img, t) {
    if (!on(L) || !img) return null;
    const r = Math.max(0, Math.min(100, +L.p.rsRead)) / 100, [vx, vy] = speed(L.p.rsTab, srcTime(L, kidT(L, t)));
    if (Math.abs(vx) + Math.abs(vy) < 1e-5) return null;
    const W = img.videoWidth || img.width, H = img.videoHeight || img.height; if (!W || !H) return null;
    const cv = OUT.get(L.id) || document.createElement('canvas'); OUT.set(L.id, cv); if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    const g = cv.getContext('2d'); g.clearRect(0, 0, W, H); g.drawImage(img, 0, 0, W, H);
    const N = Math.max(24, Math.min(270, Math.round(H / 4))), sh = H / N;
    for (let k = 0; k < N; k++) {
      const y0 = k * sh, yn = (y0 + sh / 2) / H - .5, dx = vx * W * yn * r, dy = vy * H * yn * r;
      g.drawImage(img, dx, y0 + dy, W, sh + .5, 0, y0, W, sh + .5);
    }
    return cv;
  }
  (window.FRAME_FIXES ||= []).push(frame);

  // measuring: points followed from each frame to the next; the picture's move each frame the middle of theirs,
  // averaged with the frame before so the speed is the frame's own
  async function measure(L, progress) {
    if (L?.type !== 'video') throw new Error('Select a video clip first');
    if (!VURL[L.p.asset]) throw new Error(`${L.name}'s footage has not loaded yet`);
    const t0 = lin(L), t1 = lout(L); if (t1 - t0 < 3 / FPS) throw new Error(`${L.name} is too short to measure`);
    const F = await Track.frames(L, t0, t1, FPS, 480, progress), n = F.list.length;
    const med = a => { if (!a.length) return 0; const s = a.slice().sort((p, q) => p - q), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
    const moves = []; let prev = Track.pyramid(F.list[0].im), followed = 0;
    for (let i = 1; i < n; i++) {
      const next = Track.pyramid(F.list[i].im), pts = Track.corners(F.list[i - 1].im, 120, 14, 12), dx = [], dy = [];
      for (const [x, y] of pts) { const q = Track.lk(prev, next, x, y, 7); if (!q) continue; const b = Track.lk(next, prev, q[0], q[1], 7); if (!b || Math.hypot(b[0] - x, b[1] - y) > 1) continue; dx.push(q[0] - x); dy.push(q[1] - y); }
      followed += dx.length; moves.push(dx.length >= 6 ? [med(dx) / F.W, med(dy) / F.H] : null); prev = next;
      progress?.(.5 + .5 * i / n);
    }
    // the speed at a frame: the moves either side of it, averaged (a gap takes its neighbours')
    const fill = moves.map((m, i) => m || moves.slice(i).find(Boolean) || moves.slice(0, i).reverse().find(Boolean) || [0, 0]);
    const vx = [], vy = [];
    for (let i = 0; i < n; i++) { const a = fill[Math.max(0, i - 1)], b = fill[Math.min(fill.length - 1, i)]; vx.push(+((a[0] + b[0]) / 2).toFixed(6)); vy.push(+((a[1] + b[1]) / 2).toFixed(6)); }
    const tab = { t: F.list.map(f => +srcTime(L, kidT(L, f.t)).toFixed(4)), vx, vy };
    const most = Math.max(...vx.map((v, i) => Math.hypot(v * F.srcW, vy[i] * F.srcH)));
    return { tab, frames: n, points: Math.round(followed / Math.max(1, n - 1)), fastest_px_a_frame: Math.round(most * 10) / 10 };
  }
  async function run(L, read) {
    status(`Measuring ${L?.name || 'the clip'}'s movement…`);
    try {
      const r = await measure(L, f => status(`Measuring ${L.name}'s movement… ${Math.round(f * 100)}%`));
      L.p.rsTab = r.tab; L.p.rsRead = Math.max(1, Math.min(100, Math.round(+read || +L.p.rsRead || 80))); commit(); refresh();
      status(`${L.name}: ${r.frames} frames measured, fastest move ${r.fastest_px_a_frame} px a frame; rows put back for a ${L.p.rsRead}% read time`);
      return { frames: r.frames, points: r.points, fastest_px_a_frame: r.fastest_px_a_frame, read: L.p.rsRead };
    } catch (e) { status(e.message); throw e; }
  }
  (window.LAYER_MENU ||= []).push(L => L.type === 'video' ? [{ label: L.p.rsTab ? 'Repair rolling shutter again' : 'Repair rolling shutter', act: () => run(L).catch(() => {}) }] : []);
  COMMANDS.push({ group: 'Colour', label: 'Repair rolling shutter in the selected clip', keys: [], run: () => { const L = cur(); if (L?.type !== 'video') return status('Select a video clip first'); run(L).catch(() => {}); } });

  LIVE.ops.rolling_shutter = async a => {
    const L = S.layers.find(l => l.id === +a.layer) || S.layers.find(l => l.name === a.layer); if (!L) throw new Error(`No layer ${JSON.stringify(a.layer)}`);
    if (L.type !== 'video') throw new Error(`${L.name} is not a video clip`);
    if (a.read != null && !(+a.read >= 0 && +a.read <= 100)) throw new Error('read is 0 (off) to 100, the share of a frame\'s time the camera takes to read it');
    if (a.read != null && +a.read === 0) { L.p.rsRead = 0; commit(); refresh(); return { ok: true, message: `${L.name}: rolling shutter repair off` }; }
    if (L.p.rsTab && a.measure === false) { L.p.rsRead = +a.read; commit(); refresh(); return { ok: true, message: `${L.name}: read time ${L.p.rsRead}%` }; }
    const r = await run(L, a.read); return { ok: true, message: `${L.name}: rows put back for a ${r.read}% read time`, ...r };
  };
  return { frame, measure, run, on, speed };
})();
