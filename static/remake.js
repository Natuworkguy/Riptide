// Remake an edit: read a finished edit (a video) for where it cuts, how long each shot holds, which cuts land on the
// beat of its music, how the camera moves in each shot and what colours each shot has, then build it again with your
// own pictures and clips: the same cuts on the same beats, the same moves and the same look, to the edit's own music
// or to another piece, whose beats the cuts move to. The new edit is a page of its own, at the edit's size or any
// other. Afterwards one shot can be changed on its own (another picture, another move, its own colours), in the
// window, in plain words or by an agent, and the rest stay as they are. A read edit is kept as a preset, to use
// again with other pictures or to share as a file.
// Riptide makes no video from a picture or a prompt. A shot maker can be plugged in for that (window.SHOT_MAKERS:
// { name, make({ frame, photos, prompt, seconds, width, height, fps, move }) gives a video Blob }); without one,
// each shot is one of your pictures or clips moving as the edit's camera did. Words on screen and transitions in
// the edit are not copied: only hard cuts are found.
const Remake = (() => {
  const QS = [0, .01, .04, .1, .2, .35, .5, .65, .8, .9, .96, .99, 1];
  const SIZES = { same: null, '9:16': [1080, 1920], '4:5': [1080, 1350], '1:1': [1080, 1080], '16:9': [1920, 1080] };
  const FRAMES = [['same', 'Same as the edit'], ['9:16', 'Tall 9:16'], ['4:5', 'Portrait 4:5'], ['1:1', 'Square 1:1'], ['16:9', 'Wide 16:9']];
  const MOVES = ['reference', 'still', 'push in', 'pull out', 'pan left', 'pan right', 'tilt up', 'tilt down'];
  const MOVE_LABEL = m => m === 'reference' ? 'As in the edit' : m[0].toUpperCase() + m.slice(1);
  // moves by name, for presets and changes: [share of the shot, scale, turn in degrees, shift across and down as
  // shares of the frame], the picture's own move (a camera panning left moves the picture right)
  const MADE = {
    still: [[0, 1, 0, 0, 0], [1, 1, 0, 0, 0]],
    'push in': [[0, 1, 0, 0, 0], [1, 1.12, 0, 0, 0]],
    'pull out': [[0, 1, 0, 0, 0], [1, .893, 0, 0, 0]],
    'pan left': [[0, 1, 0, 0, 0], [1, 1, 0, .07, 0]],
    'pan right': [[0, 1, 0, 0, 0], [1, 1, 0, -.07, 0]],
    'tilt up': [[0, 1, 0, 0, 0], [1, 1, 0, 0, .07]],
    'tilt down': [[0, 1, 0, 0, 0], [1, 1, 0, 0, -.07]] };
  // presets that need no edit to read: shots so many beats long (of the music chosen, or 120 a minute), moving so
  const BUILT = [
    { name: 'Every beat, held still', beats: [1], moves: ['still'] },
    { name: 'Every 2 beats, pushing in', beats: [2], moves: ['push in'] },
    { name: 'Every 4 beats, drifting pans', beats: [4], moves: ['pan left', 'pan right'] },
    { name: 'Faster and faster', beats: [4, 4, 2, 2, 1, 1, 1, 1, .5, .5, .5, .5, .5, .5, .5, .5], moves: ['push in', 'pull out'] }];
  const r3 = v => Math.round(v * 1000) / 1000, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), PI = Math.PI;
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  Pages.SHARED.add('recipes');
  let last = null; // the edit read most recently: { recipe, thumbs }

  // ----- the beat -----
  // the steady beat under found kicks B (which also catch snares, double hits and the like): the period, 60 to 180
  // beats a minute, and phase most of them keep to (less the beats it would miss and the kicks it leaves out, and
  // weighed toward the tempos most music has, near 115 a minute), then one beat a period from the first to the last,
  // each on the kick found within 60 ms of it (so a song that drifts is followed), or where the beat would be
  function steady(B) {
    B = B.filter(isFinite).sort((a, b) => a - b); if (B.length < 4) return B.map(r3);
    const span = B[B.length - 1] - B[0], tol = .04, bw = .01, r = Math.round(tol / bw); let best = null;
    for (let P = 1 / 3; P <= 1 && P < span / 2; P += .001) {
      const n = Math.ceil(P / bw), bins = new Float64Array(n);
      for (const t of B) bins[Math.floor((t % P) / bw) % n]++;
      let bi = 0, bv = -1; for (let i = 0; i < n; i++) { let v = 0; for (let k = -r; k <= r; k++) v += bins[(i + k + n) % n]; if (v > bv) { bv = v; bi = i; } }
      const ph = (bi + .5) * bw; let hit = 0; for (const t of B) { const d = (((t - ph) % P) + P) % P; if (Math.min(d, P - d) < tol) hit++; }
      const score = (hit - .5 * Math.max(0, Math.floor(span / P) + 1 - hit) - .25 * (B.length - hit)) / B.length + .5 * Math.exp(-.5 * (Math.log2(P / .52) / .7) ** 2);
      if (!best || score > best.score + 1e-9) best = { score, P, ph };
    }
    if (!best) return B.map(r3);
    // the period and phase fitted to the kicks on it, by least squares
    let { P, ph } = best; const on = B.map(t => [Math.round((t - ph) / P), t]).filter(([k, t]) => Math.abs(t - (ph + k * P)) < tol);
    if (on.length >= 3) { let sk = 0, st = 0, skk = 0, skt = 0; for (const [k, t] of on) { sk += k; st += t; skk += k * k; skt += k * t; } const d = on.length * skk - sk * sk; if (d) { P = (on.length * skt - sk * st) / d; ph = (st - P * sk) / on.length; } }
    const out = []; for (let k = Math.ceil((B[0] - tol - ph) / P); ph + k * P <= B[B.length - 1] + tol; k++) { const g = ph + k * P; let n = null, nd = .06; for (const t of B) { const d = Math.abs(t - g); if (d < nd) { nd = d; n = t; } } if (g >= -1e-6) out.push(r3(n ?? g)); }
    return out;
  }

  // ----- reading a video -----
  const SOUNDS = new Map();
  // the sound of video asset ID, decoded (null when it has none)
  function soundOf(id) {
    if (!SOUNDS.has(id)) SOUNDS.set(id, (async () => {
      const buf = await (await fetch(VURL[id])).arrayBuffer();
      try { return await new OfflineAudioContext(1, 1, 48000).decodeAudioData(buf); } catch { return null; }
    })());
    return SOUNDS.get(id);
  }
  // whether there is anything to hear in BUF from FROM for LEN seconds (a silent track is no music)
  const heard = (buf, from, len) => { const SR = buf.sampleRate, a = Math.floor(from * SR), b = Math.min(buf.length, a + Math.ceil(len * SR));
    for (let c = 0; c < buf.numberOfChannels; c++) { const d = buf.getChannelData(c); for (let i = a; i < b; i += 7) if (Math.abs(d[i]) > .003) return true; } return false; };
  const seek = (v, t) => new Promise(res => { if (Math.abs(v.currentTime - t) < .001 && v.readyState >= 2) return res(); const to = setTimeout(res, 3000); v.addEventListener('seeked', () => { clearTimeout(to); res(); }, { once: true }); v.currentTime = t; });
  // colour frames of video asset ID, at most MAXW wide
  async function grabber(id, maxW = 160) {
    const v = document.createElement('video'); v.muted = true; v.preload = 'auto'; v.src = VURL[id];
    await new Promise((ok, no) => { v.addEventListener('loadeddata', ok, { once: true }); v.addEventListener('error', () => no(new Error('could not read the video')), { once: true }); setTimeout(() => no(new Error('the video took too long to load')), 20000); });
    const k = Math.min(1, maxW / v.videoWidth), c = document.createElement('canvas'); c.width = Math.max(8, Math.round(v.videoWidth * k)); c.height = Math.max(8, Math.round(v.videoHeight * k));
    const g = c.getContext('2d', { willReadFrequently: true });
    return { c, at: async t => { await seek(v, Math.max(0, t)); g.drawImage(v, 0, 0, c.width, c.height); return g.getImageData(0, 0, c.width, c.height); },
      blob: async (t, type = 'image/png') => { await seek(v, Math.max(0, t)); g.drawImage(v, 0, 0, c.width, c.height); return new Promise(r => c.toBlob(r, type, .92)); },
      done: () => { v.removeAttribute('src'); v.load(); } };
  }
  // how many frames a second the file has, from the frames the browser shows while it plays (30 if it can't tell)
  async function fpsOf(id) {
    const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.src = VURL[id];
    if (!v.requestVideoFrameCallback) return 30;
    try {
      return await new Promise(res => {
        let over = false; const ts = [], done = () => { if (over) return; over = true; v.pause(); v.removeAttribute('src'); v.load();
          const g = ts.slice(1).map((t, i) => t - ts[i]).filter(x => x > .004).sort((a, b) => a - b), m = g[g.length >> 1];
          if (!m) return res(30); const f = 1 / m; res([23.976, 24, 25, 29.97, 30, 50, 59.94, 60].reduce((a, b) => Math.abs(b - f) < Math.abs(a - f) ? b : a)); };
        const step = (now, md) => { if (over) return; ts.push(md.mediaTime); if (ts.length < 16) v.requestVideoFrameCallback(step); else done(); };
        v.requestVideoFrameCallback(step); setTimeout(done, 2500); v.play().catch(() => done());
      });
    } catch { return 30; }
  }
  function histOf(d) {
    const h = [new Float64Array(256), new Float64Array(256), new Float64Array(256)]; let n = 0;
    for (let i = 0; i < d.length; i += 4) { if (d[i + 3] < 200) continue; h[0][d[i]]++; h[1][d[i + 1]]++; h[2][d[i + 2]]++; n++; }
    return { h, n };
  }
  const quants = H => H.h.map(c => QS.map(q => r3(ColourMatch.quantile(c, H.n, q))));
  // a straight line through V (each [x, y]) by least squares: its value at X
  const fit = (V, x) => { const n = V.length; if (n < 2) return V[0]?.[1] ?? 0; let sx = 0, sy = 0, sxx = 0, sxy = 0; for (const [a, b] of V) { sx += a; sy += b; sxx += a * a; sxy += a * b; }
    const d = n * sxx - sx * sx, k = d ? (n * sxy - sx * sy) / d : 0; return (sy - k * sx) / n + k * x; };
  // the camera's move through the part of clip L from A to B (a shot), from many points followed frame to frame, as
  // keys [share of the shot, scale, turn, shift across, shift down] of the picture, the first key the picture at rest
  async function moveOf(L, a, b) {
    const pad = 1.5 / FPS, s0 = a + pad, s1 = b - pad;
    if (s1 - s0 < .1) return { keys: MADE.still.map(k => k.slice()), kind: 'still', shake: false };
    const fps = clamp(Math.ceil(6 / (s1 - s0)), 10, 30), F = await Track.frames(L, s0, s1, fps, 320), n = F.list.length;
    const acc = [{ a: 1, b: 0, tx: 0, ty: 0 }], steps = []; let pts = Track.corners(F.list[0].im, 80), prev = Track.pyramid(F.list[0].im);
    const change = (A, B) => { let d = 0; for (let i = 0; i < A.g.length; i += 3) d += Math.abs(A.g[i] - B.g[i]); return d / Math.ceil(A.g.length / 3) / 255; };
    for (let f = 1; f < n; f++) {
      const next = Track.pyramid(F.list[f].im), A = [], B = [];
      for (const p of pts) { const q = Track.lk(prev, next, p[0], p[1], 7); if (q) { const back = Track.lk(next, prev, q[0], q[1], 7); if (back && Math.hypot(back[0] - p[0], back[1] - p[1]) < 1) { A.push(p); B.push(q); } } }
      let m = A.length >= 3 ? Track.similarity(A, B) : { a: 1, b: 0, tx: 0, ty: 0 };
      // lost: too few points followed, or a jump no camera makes in a tenth of a second; the picture is held there
      const lost = A.length < Math.max(8, pts.length * .25) || Math.abs(Math.log(Math.hypot(m.a, m.b) || 1)) > .2 || Math.hypot(m.tx, m.ty) > .25 * F.W;
      if (lost) m = { a: 1, b: 0, tx: 0, ty: 0 };
      steps.push({ t: F.list[f].t, lost, d: change(F.list[f - 1].im, F.list[f].im) });
      const c = acc[f - 1]; acc.push({ a: c.a * m.a - c.b * m.b, b: c.a * m.b + c.b * m.a, tx: m.a * c.tx - m.b * c.ty + m.tx, ty: m.b * c.tx + m.a * c.ty + m.ty });
      pts = !lost && B.length >= 25 ? B : Track.corners(F.list[f].im, 80); prev = next;
    }
    // a cut the cut finder missed (two shots alike in colour): the points all lost where the picture changed far
    // more than it does anywhere else in the shot
    const ds = steps.map(x => x.d).sort((x, y) => x - y), med = ds[ds.length >> 1] || 0;
    const hid = steps.filter(x => x.lost && x.d > Math.max(.06, 3 * med) && x.t > a + .2 && x.t < b - .2).sort((x, y) => y.d - x.d)[0];
    if (hid) return { cut: hid.t - 1 / fps, cutTo: hid.t };
    const cx = F.W / 2, cy = F.H / 2, raw = acc.map((m, f) => [(F.list[f].t - a) / (b - a), Math.log(Math.hypot(m.a, m.b) || 1), Math.atan2(m.b, m.a),
      (m.a * cx - m.b * cy + m.tx - cx) / F.W, (m.b * cx + m.a * cy + m.ty - cy) / F.H]);
    // the frames by the cuts are left out (they can show the next shot), so the ends are carried on along the move
    const ends = [0, 1].map(x => [x, ...[1, 2, 3, 4].map(j => fit(raw.map(r => [r[0], r[j]]), x))]), all = [ends[0], ...raw, ends[1]];
    const z = all[0], rel = all.map(r => [r[0], r[1] - z[1], r[2] - z[2], r[3] - z[3], r[4] - z[4]]);
    // kept within what a picture can do on screen without most of it lost: at most 1.5 times bigger or smaller, a
    // third of the frame across or down, 10 degrees round (a whip pan or a crash zoom comes out as the same move, smaller)
    const lim = [0, Math.log(1.5), 10 * PI / 180, .3, .3]; let tamed = false;
    for (let j = 1; j <= 4; j++) { const top = Math.max(...rel.map(r => Math.abs(r[j]))); if (top > lim[j]) { tamed = true; for (const r of rel) r[j] *= lim[j] / top; } }
    // shake: how far the picture strays from a smooth line
    const dev = Math.sqrt(raw.reduce((s, r) => s + (r[3] - fit(raw.map(q => [q[0], q[3]]), r[0])) ** 2 + (r[4] - fit(raw.map(q => [q[0], q[4]]), r[0])) ** 2, 0) / Math.max(1, raw.length));
    // a few keys, evenly through the shot (more for a long one or a shaky one)
    const K = clamp(Math.round((b - a) * (dev > .004 ? 8 : 3)) + 2, 2, 16), keys = [];
    for (let k = 0; k < K; k++) {
      const x = k / (K - 1); let i = rel.findIndex(r => r[0] >= x); if (i < 0) i = rel.length - 1; if (i === 0) i = 1;
      const p = rel[i - 1], q = rel[i], w = q[0] - p[0] > 1e-6 ? clamp((x - p[0]) / (q[0] - p[0]), 0, 1) : 0, v = j => p[j] + (q[j] - p[j]) * w;
      keys.push([r3(x), r3(Math.exp(v(1))), r3(v(2) * 180 / PI), r3(v(3)), r3(v(4))]);
    }
    return { keys, kind: kindOf(keys), shake: dev > .004, ...(tamed ? { tamed: true } : {}) };
  }
  // the frame a cut falls on, between T0 (still the old shot) and T1 (the new one): the biggest change frame to frame
  async function exactCut(L, t0, t1) {
    const F = await Track.frames(L, t0, t1, FPS, 160); let best = 1, bd = -1;
    for (let i = 1; i < F.list.length; i++) { const A = F.list[i - 1].im.g, B = F.list[i].im.g; let d = 0; for (let k = 0; k < A.length; k += 2) d += Math.abs(A[k] - B[k]); if (d > bd) { bd = d; best = i; } }
    return r3(frame(F.list[best].t));
  }
  function kindOf(keys) {
    const e = keys[keys.length - 1], lo = Math.min(...keys.map(k => k[1])), hi = Math.max(...keys.map(k => k[1]));
    if (e[1] > 1.035 || (hi > 1.05 && e[1] >= 1)) return 'push in';
    if (e[1] < .965 || (lo < .95 && e[1] <= 1)) return 'pull out';
    if (Math.abs(e[3]) >= Math.abs(e[4]) && Math.abs(e[3]) > .02) return e[3] < 0 ? 'pan right' : 'pan left';
    if (Math.abs(e[4]) > .02) return e[4] < 0 ? 'tilt down' : 'tilt up';
    return 'still';
  }
  // the edit in video layer L, read: its size and length, the beats of its music, and each shot's times (from the
  // edit's start), whether it starts on a beat, its move and its colours
  async function read(L, { sensitivity = 50, progress } = {}) {
    if (L?.type !== 'video' || !S.assets[L.p.asset]) throw new Error('Pick the edit to remake: a video clip');
    const id = L.p.asset, A = S.assets[id], t0 = lin(L), t1 = lout(L), dur = r3(t1 - t0);
    if (dur < .5) throw new Error(`${L.name} is too short to remake`);
    const say = (f, what) => progress?.(f, what);
    say(0, 'Finding the cuts');
    const cuts = await SceneCut.find(L, { sensitivity, progress: f => say(f * .35, 'Finding the cuts') });
    const bounds = [t0, ...cuts.filter(c => c > t0 + .15 && c < t1 - .15), t1];
    say(.35, 'Listening for the beat');
    let buf = await soundOf(id); if (buf && !heard(buf, srcTime(L, t0), dur)) buf = null;
    const beats = buf ? steady(await beatsIn(buf, srcTime(L, t0), dur)) : [];
    const gaps = beats.slice(1).map((t, i) => t - beats[i]).sort((x, y) => x - y), beat = gaps[gaps.length >> 1] || 0;
    const fps = await fpsOf(id), G = await grabber(id, 160), thumbs = [], shots = [];
    try {
      for (let i = 0; i < bounds.length - 1; i++) {
        const a = bounds[i], b = bounds[i + 1];
        say(.4 + .6 * i / (bounds.length - 1), `Reading shot ${i + 1} of ${bounds.length - 1}`);
        let move = await moveOf(L, a, b);
        if (move.cut) { const c = await exactCut(L, move.cut, move.cutTo); if (c > a + .15 && c < b - .15 && bounds.length < 2000) { bounds.splice(i + 1, 0, c); i--; continue; } move = { keys: MADE.still.map(k => k.slice()), kind: 'still', shake: false }; }
        const d = await G.at(clipT(L, (a + b) / 2));
        const th = document.createElement('canvas'); th.width = G.c.width; th.height = G.c.height; th.getContext('2d').putImageData(d, 0, 0); thumbs.push(th);
        const at = a - t0, onBeat = i === 0 || beats.some(x => Math.abs(x - at) < .07);
        shots.push({ t0: r3(at), t1: r3(b - t0), beat: onBeat, move, look: { q: quants(histOf(d.data)) } });
      }
    } finally { G.done(); }
    say(1, 'Read');
    const recipe = { v: 1, name: L.name.replace(/\.[^.]+$/, ''), w: A.w, h: A.h, dur, fps, music: !!buf, beats, bpm: beat ? Math.round(60 / beat) : 0, shots, from: { layer: L.id, asset: id, vin: srcTime(L, t0) } };
    last = { recipe, thumbs, layer: L.id };
    return recipe;
  }
  // a preset that needs no edit: shots so many beats long on BEATS (times of the music's beats) through DUR seconds
  function gridRecipe(P, beats, dur, w, h) {
    let B = beats.slice(); const gap = (() => { const g = B.slice(1).map((t, i) => t - B[i]).sort((a, b) => a - b); return g[g.length >> 1] || .5; })();
    if (!B.length) B = [0];
    while (B[B.length - 1] < dur + gap) B.push(r3(B[B.length - 1] + gap));
    const at = x => { const i = Math.floor(x), f = x - i; return i + 1 < B.length ? B[i] + (B[i + 1] - B[i]) * f : B[B.length - 1]; };
    const shots = []; let x = 0, k = 0, t = 0;
    while (t < dur - .05 && shots.length < 400) {
      const len = P.beats[k % P.beats.length], nx = x + len, e = Math.min(dur, x === 0 && B[0] > .05 ? at(nx) : at(nx)), m = P.moves[shots.length % P.moves.length];
      const t1 = e > dur - gap * .5 ? dur : e;
      shots.push({ t0: r3(t), t1: r3(t1), beat: true, move: { keys: MADE[m].map(q => q.slice()), kind: m, shake: false }, look: null });
      t = t1; x = nx; k++;
    }
    return { v: 1, name: P.name, w, h, dur: r3(dur), fps: 30, music: false, beats: B.filter(b => b <= dur), bpm: Math.round(60 / gap), shots, preset: true };
  }

  // ----- building it again -----
  // NAME, or NAME 2, 3... where a page has it (at most 40 characters, as a page name is)
  const freshPage = name => { name = String(name).replace(/[<>]/g, '').slice(0, 40).trim() || 'Remake'; let n = name; for (let k = 2; Pages.list().some(p => p.name === n); k++) n = `${name.slice(0, 36)} ${k}`; return n; };
  // a map from the edit's times to the new music's: its beats onto the new beats, in order, straight between them
  // (each list first carried back to the start a beat at a time, so the first beats found are matched in step)
  function fill(B) {
    B = B.slice(); const g = B.slice(1).map((t, i) => t - B[i]).sort((a, b) => a - b)[(B.length - 1) >> 1];
    if (g > .1) while (B[0] - g > -g * .3 && B.length < 100000) B.unshift(r3(Math.max(0, B[0] - g)));
    return B;
  }
  function timeMap(from, to) {
    from = fill(from); to = fill(to); const P = [[0, 0]];
    for (let i = 0; i < Math.min(from.length, to.length); i++) { const l = P[P.length - 1]; if (from[i] > l[0] + .05 && to[i] > l[1] + .05) P.push([from[i], to[i]]); }
    return P;
  }
  // cuts CUTS each onto the nearest of BEATS (the music's hits), in order, each after the last
  function snapMap(cuts, beats) {
    const P = [[0, 0]]; let j = 0;
    for (const c of cuts) { while (j < beats.length - 1 && Math.abs(beats[j + 1] - c) <= Math.abs(beats[j] - c)) j++;
      const l = P[P.length - 1]; let k = j; while (k < beats.length && beats[k] <= l[1] + .05) k++; if (k >= beats.length) break; if (c > l[0] + .05) P.push([c, beats[k]]); j = k; }
    return P;
  }
  function mapT(P, t) {
    if (!P || P.length < 2) return t;
    for (let i = 1; i < P.length; i++) if (t <= P[i][0]) { const [a, b] = P[i - 1], [c, d] = P[i]; return b + (d - b) * (t - a) / (c - a); }
    const [a, b] = P[P.length - 2], [c, d] = P[P.length - 1]; return d + (t - c) * (d - b) / (c - a);
  }
  // where the busy part of a picture is (edges), 0 to 1 across and down, drawn half way to the middle
  async function focusOf(id) {
    const A = S.assets[id]; if (!A || A.kind === 'video') return [.5, .5];
    const im = imageFor(id); try { if (!im.complete || !im.naturalWidth) await im.decode(); } catch { return [.5, .5]; }
    const W = 96, H = Math.max(8, Math.round(96 * (im.naturalHeight || 1) / (im.naturalWidth || 1))), c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0, W, H); const d = g.getImageData(0, 0, W, H).data, y = i => d[i * 4] * .3 + d[i * 4 + 1] * .59 + d[i * 4 + 2] * .11;
    let sx = 0, sy = 0, sw = 0;
    for (let j = 1; j < H - 1; j++) for (let i = 1; i < W - 1; i++) { const k = j * W + i, e = Math.abs(y(k + 1) - y(k - 1)) + Math.abs(y(k + W) - y(k - W)); sx += e * i; sy += e * j; sw += e; }
    return sw ? [.5 + ((sx / sw) / W - .5) * .5, .5 + ((sy / sw) / H - .5) * .5] : [.5, .5];
  }
  // the colours of asset ID (a picture, or a clip at T), for matching to a shot's
  async function histOfAsset(id, t = 0) {
    const A = S.assets[id];
    if (A.kind === 'video') { const G = await grabber(id, 160); try { return histOf((await G.at(t)).data); } finally { G.done(); } }
    const im = imageFor(id); try { if (!im.complete || !im.naturalWidth) await im.decode(); } catch {}
    const W = 160, H = Math.max(8, Math.round(160 * (im.naturalHeight || 1) / (im.naturalWidth || 1))), c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0, W, H); return histOf(g.getImageData(0, 0, W, H).data);
  }
  // one channel's curve: the picture's quantiles onto the shot's (TQ), STRENGTH of the way, rising, ends tied
  function curveTo(h, n, tq, strength) {
    let pts = QS.map((q, i) => [clamp(ColourMatch.quantile(h, n, q) / 255, 0, 1), clamp(tq[i] / 255, 0, 1)]).map(([x, y]) => [x, x + (y - x) * strength]);
    const out = [];
    for (const [x, y] of pts) { const l = out[out.length - 1]; if (l && x - l[0] < 1.5 / 255) { l[1] = Math.max(l[1], y); continue; } out.push([x, Math.max(y, l ? l[1] : 0)]); }
    if (out[0][0] > .01) out.unshift([0, Math.max(0, Math.min(out[0][1], out[0][1] - out[0][0]))]);
    const e = out[out.length - 1]; if (e[0] < .99) out.push([1, Math.min(1, Math.max(e[1], e[1] + (1 - e[0])))]);
    return out.map(([x, y]) => [+x.toFixed(4), +y.toFixed(4)]);
  }
  const keysFor = (R, i, sh) => {
    const src = sh.move === 'reference' ? R.recipe.shots[i].move.keys : MADE[sh.move] || MADE.still, k = sh.amount ?? 1;
    return src.map(([f, s, r, x, y]) => [f, Math.exp(Math.log(s) * k), r * k, x * k, y * k]);
  };
  // shot I of remake R as a layer: its picture or clip SH.media, from its start to its end on the new timeline,
  // grown just enough that its move never shows an edge, its busy part as near the middle as the move allows
  async function placeShot(R, i) {
    const sh = R.shots[i], rs = R.recipe.shots[i], id = sh.media, A = S.assets[id]; if (!A) throw new Error(`Shot ${i + 1}'s picture is no longer in the project`);
    const a = frame(mapT(R.tm, rs.t0)), b = Math.min(S.dur, frame(mapT(R.tm, rs.t1))), W = S.w, H = S.h, cx = W / 2, cy = H / 2, video = A.kind === 'video';
    const keys = keysFor(R, i, sh), cover = Math.max(W / A.w, H / A.h);
    let need = 1;
    for (const [, s, r, x, y] of keys) { const th = Math.abs(r) * PI / 180, grow = Math.cos(th) + Math.sin(th) * Math.max(W / H, H / W);
      need = Math.max(need, (W / 2 * grow + Math.abs(x * W)) / (s * A.w * cover / 2), (H / 2 * grow + Math.abs(y * H)) / (s * A.h * cover / 2)); }
    need *= 1.01;
    const w = Math.round(A.w * cover * need), h = Math.round(A.h * cover * need), fo = sh.focus || await focusOf(id);
    // how far off the middle the picture may sit, every key still covering the frame
    let lx = -Infinity, hx = Infinity, ly = -Infinity, hy = Infinity;
    for (const [, s, , x, y] of keys) { const mx = (s * w / 2 - W / 2) / s, my = (s * h / 2 - H / 2) / s; lx = Math.max(lx, -mx - x * W / s); hx = Math.min(hx, mx - x * W / s); ly = Math.max(ly, -my - y * H / s); hy = Math.min(hy, my - y * H / s); }
    // the busy part's path through the shot centred (not only its start), as far as the frame stays covered
    const ms = keys.reduce((t, k) => t + k[1], 0) / keys.length, mx = keys.reduce((t, k) => t + k[3], 0) / keys.length * W, my = keys.reduce((t, k) => t + k[4], 0) / keys.length * H;
    const dx = lx <= hx ? clamp(-(mx + ms * (fo[0] - .5) * w) / ms, lx, hx) : 0, dy = ly <= hy ? clamp(-(my + ms * (fo[1] - .5) * h) / ms, ly, hy) : 0;
    const L = makeLayer(video ? 'video' : 'image', { asset: id, x: cx + dx, y: cy + dy, w, h, radius: 0, strokeWidth: 0 }, `Shot ${i + 1}`);
    L.in = a; L.out = b; L.rm = { shot: i };
    if (video) { const len = b - a, from = sh.vin ?? 0; L.p.vin = clamp(from, 0, Math.max(0, (A.dur || len) - len - .04)); L.p.mute = !R.opts.clipSound; }
    const still = keys.every(k => Math.abs(k[1] - 1) < 1e-3 && Math.abs(k[2]) < 1e-3 && Math.abs(k[3]) < 1e-4 && Math.abs(k[4]) < 1e-4);
    if (!still) for (const [f, s, r, x, y] of keys) {
      const t = a + f * (b - a), th = r * PI / 180;
      setKey(L, 'scale', t, r3(s), 'linear'); setKey(L, 'rotation', t, r3(r), 'linear');
      setKey(L, 'x', t, r3(cx + s * (Math.cos(th) * dx - Math.sin(th) * dy) + x * W), 'linear'); setKey(L, 'y', t, r3(cy + s * (Math.sin(th) * dx + Math.cos(th) * dy) + y * H), 'linear');
    }
    if (sh.look && rs.look) { const Hs = await histOfAsset(id, video ? L.p.vin + (b - a) / 2 : 0), st = clamp(R.opts.strength ?? .8, 0, 1);
      if (Hs.n > 50) { const [cr, cg, cb] = [0, 1, 2].map(c => curveTo(Hs.h[c], Hs.n, rs.look.q[c], st)); L.p.curves = { rgb: Grade.IDENTITY.map(p => p.slice()), r: cr, g: cg, b: cb }; } }
    return L;
  }
  // the music of the edit in video asset ID from FROM for LEN seconds, as a sound of its own (a data address)
  async function musicOf(id, from, len) {
    const buf = await soundOf(id); if (!buf) return null;
    const SR = buf.sampleRate, s0 = Math.floor(from * SR), n = Math.max(1, Math.min(buf.length - s0, Math.round(len * SR)));
    const out = new AudioBuffer({ length: n, numberOfChannels: buf.numberOfChannels, sampleRate: SR });
    for (let c = 0; c < buf.numberOfChannels; c++) out.copyToChannel(buf.getChannelData(c).subarray(s0, s0 + n), c);
    return readURL(wavBlob(out));
  }
  const soundBeats = async sid => { const buf = await decodeSound(sid), kicks = (await beatsIn(buf, 0, buf.duration)).map(r3); return { beats: steady(kicks), kicks, dur: buf.duration }; };
  // a whole remake: RECIPE (a read edit or a preset) with the pictures and clips MEDIA (asset ids, in turn), on a new
  // page. O: music ('reference', 'none' or a sound's id), frame (a key of SIZES), moves (true, false or an amount),
  // look (true or false), strength (0 to 1 of the way to the shot's colours), maker (a SHOT_MAKERS entry's name),
  // prompt, name, clipSound
  async function build(recipe, media, o = {}, progress) {
    media = media.filter(id => S.assets[id] && S.assets[id].kind !== 'hdri'); if (!media.length) throw new Error('Pick at least one picture or clip of your own');
    const ref = recipe.from ? S.layers.find(L => L.id === recipe.from.layer) : null, say = (f, w) => progress?.(f, w);
    let music = o.music ?? (recipe.music ? 'reference' : 'none'), tm = null, dur = recipe.dur;
    if (music === 'reference' && !(recipe.music && recipe.from && VURL[recipe.from.asset])) music = 'none';
    if (music !== 'reference' && music !== 'none') {
      if (!S.sounds?.[music]) throw new Error('That music is not in the project');
      const m = await soundBeats(music);
      if (recipe.preset) { recipe = gridRecipe(BUILT.find(P => P.name === recipe.name) || { name: recipe.name, beats: [2], moves: ['still'] }, m.beats, Math.min(m.dur, o.seconds || m.dur, 120), recipe.w, recipe.h); dur = recipe.dur; }
      else if (recipe.beats.length > 1 && m.beats.length > 1) { tm = timeMap(recipe.beats, m.beats); dur = r3(mapT(tm, recipe.dur)); }
      // an edit with no beat of its own (silent, or speech): each cut moved onto the music's nearest hit
      else if (m.kicks.length > 1 && o.snap !== false) { tm = snapMap(recipe.shots.slice(1).map(x => x.t0), m.kicks); dur = r3(mapT(tm, recipe.dur)); }
    }
    const size = SIZES[o.frame] || [recipe.w, recipe.h], pname = freshPage(o.name || `Remake of ${recipe.name}`);
    const amount = o.moves === false ? 0 : typeof o.moves === 'number' ? o.moves : 1;
    const R = { recipe: JSON.parse(JSON.stringify(recipe)), media: media.slice(), tm, opts: { music, frame: o.frame || 'same', strength: o.strength ?? .8, clipSound: !!o.clipSound, maker: o.maker || null }, made: [],
      shots: recipe.shots.map((s, i) => ({ media: media[i % media.length], move: amount ? 'reference' : 'still', amount: amount || 1, look: o.look !== false && !!s.look })) };
    // a clip used again starts where it was left off, so a shot never repeats another's moment
    const used = {};
    for (let i = 0; i < R.shots.length; i++) { const sh = R.shots[i], A = S.assets[sh.media]; if (A.kind !== 'video') continue;
      const len = mapT(tm, recipe.shots[i].t1) - mapT(tm, recipe.shots[i].t0), at = used[sh.media] || 0; sh.vin = at + len <= (A.dur || 0) - .04 ? at : 0; used[sh.media] = sh.vin + len; }
    // shots from a shot maker: each made from the shot's own frame of the edit and its picture
    const maker = o.maker ? (window.SHOT_MAKERS || []).find(M => M.name === o.maker) : null;
    if (o.maker && !maker) throw new Error(`No shot maker called ${o.maker}${(window.SHOT_MAKERS || []).length ? `; there are ${window.SHOT_MAKERS.map(M => M.name).join(', ')}` : ': none is plugged in'}`);
    if (maker) {
      const G = ref ? await grabber(ref.p.asset, 960) : null;
      try {
        for (let i = 0; i < R.shots.length; i++) {
          const sh = R.shots[i], rs = recipe.shots[i]; say(i / R.shots.length * .8, `Making shot ${i + 1} with ${maker.name}`);
          const photo = S.assets[sh.media].src ? await (await fetch(S.assets[sh.media].src)).blob() : null;
          try {
            const blob = await maker.make({ frame: G ? await G.blob(clipT(ref, lin(ref) + (rs.t0 + rs.t1) / 2)) : null, photos: photo ? [photo] : [], prompt: o.prompt || '', seconds: r3(mapT(tm, rs.t1) - mapT(tm, rs.t0)), width: size[0], height: size[1], fps: recipe.fps, move: rs.move.kind });
            if (!(blob instanceof Blob)) throw new Error('it gave no video');
            const [vid] = await addAssets([new File([blob], `Shot ${i + 1}.${(blob.type.split('/')[1] || 'mp4').split(';')[0]}`, { type: blob.type || 'video/mp4' })]);
            if (vid) { sh.media = vid; sh.vin = 0; sh.move = 'still'; R.made.push(i); }
          } catch (e) { status(`${maker.name} could not make shot ${i + 1} (${e.message}); it uses your picture`); }
        }
      } finally { G?.done(); }
    }
    // one step of undo: the new page, its music and its shots together
    const back = S.page, real = commit; commit = () => {};
    try { Pages.add({ name: pname, width: size[0], height: size[1], duration: dur, background: '#000000' }); } catch (e) { commit = real; throw e; }
    try {
      say(.85, 'Adding the music');
      // the edit's music: one sound in the project however often the same edit is remade
      if (music === 'reference') { const key = `${recipe.from.asset}@${r3(recipe.from.vin || 0)}+${recipe.dur}`, have = Object.keys(S.sounds || {}).find(k => S.sounds[k].fromEdit === key && SND[k]);
        if (have) addClip(have, 0); else { const src = await musicOf(recipe.from.asset, recipe.from.vin || 0, recipe.dur), c = src && await addSound(`${recipe.name} music`, src, 0); if (c) S.sounds[c.sound].fromEdit = key; } }
      else if (music !== 'none') addClip(music, 0);
      for (let i = 0; i < R.shots.length; i++) { say(.85 + .15 * i / R.shots.length, `Building shot ${i + 1}`); R.shots[i].focus = await focusOf(R.shots[i].media); await placeShot(R, i); }
      S.remake = R; exportOpts.fps = [24, 25, 30, 60].reduce((x, y) => Math.abs(y - recipe.fps) < Math.abs(x - recipe.fps) ? y : x);
      time = 0; sel = null; commit = real; commit(); refresh();
    } catch (e) { try { Pages.remove(pname); Pages.open(back); } catch {} throw e; } finally { commit = real; }
    return R;
  }
  // a change to one shot of the remake on this page: CH has media (an asset id), move (a name in MOVES), amount,
  // look, vin; that shot alone is built again, in the same place among the layers
  async function change(i, ch) {
    const R = S.remake; if (!R) throw new Error('This page is not a remake: open one, or remake an edit first');
    const sh = R.shots[i]; if (!sh) throw new Error(`There is no shot ${i + 1}: the remake has ${R.shots.length}`);
    if (ch.media != null) { if (!S.assets[ch.media]) throw new Error('That picture is not in the project'); if (ch.media !== sh.media) { sh.media = ch.media; sh.vin = 0; delete sh.focus; } }
    if (ch.move != null) { if (!MOVES.includes(ch.move)) throw new Error(`move is one of ${MOVES.join(', ')}`); sh.move = ch.move; }
    if (ch.amount != null) sh.amount = clamp(+ch.amount || 1, .1, 3);
    if (ch.look != null) sh.look = !!ch.look && !!R.recipe.shots[i].look;
    if (ch.vin != null) sh.vin = Math.max(0, +ch.vin || 0);
    sh.focus ||= await focusOf(sh.media);
    const old = S.layers.find(L => L.rm?.shot === i), at = old ? S.layers.indexOf(old) : S.layers.length;
    const N = await placeShot(R, i); S.layers.splice(S.layers.indexOf(N), 1);
    if (old) { N.name = old.name; S.layers.splice(at, 1, N); } else S.layers.splice(at, 0, N);
    if (sel === old?.id) sel = N.id;
    return N;
  }
  const describe = R => R.shots.map((sh, i) => { const rs = R.recipe.shots[i], L = S.layers.find(x => x.rm?.shot === i);
    return { shot: i + 1, start: L ? r3(lin(L)) : null, end: L ? r3(lout(L)) : null, on_beat: rs.beat, media: S.assets[sh.media]?.name || sh.media, move: sh.move === 'reference' ? rs.move.kind : sh.move, look: !!sh.look, layer: L?.id ?? null }; });

  // ----- changes in plain words -----
  const ORD = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10, eleventh: 11, twelfth: 12 };
  // what a sentence like "shot 3 uses picture 2 and pushes in" or "swap shots 2 and 5" asks, done; what was done
  async function inWords(text) {
    const R = S.remake; if (!R) throw new Error('This page is not a remake');
    const n = R.shots.length, did = [], missed = [];
    const assetBy = w => { w = w.trim().toLowerCase().replace(/^["']|["']$/g, ''); if (!w) return null;
      const all = Object.entries(S.assets || {}).filter(([, A]) => A.kind !== 'hdri' && A.name);
      const hit = all.find(([, A]) => A.name.toLowerCase() === w) || all.find(([, A]) => A.name.toLowerCase().replace(/\.[^.]+$/, '') === w) || all.find(([, A]) => A.name.toLowerCase().includes(w));
      return hit ? hit[0] : null; };
    for (const part of String(text || '').split(/[.;\n]+|\s+then\s+/i).map(s => s.trim()).filter(Boolean)) {
      const s = part.toLowerCase();
      const sw = s.match(/swap\s+(?:shots?\s*)?(\d+)\s*(?:and|with|&)\s*(?:shot\s*)?(\d+)/);
      if (sw) { const a = +sw[1] - 1, b = +sw[2] - 1; if (!R.shots[a] || !R.shots[b]) { missed.push(`${part} (the remake has ${n} shots)`); continue; }
        const ma = R.shots[a].media, mb = R.shots[b].media; await change(a, { media: mb }); await change(b, { media: ma }); did.push(`swapped the pictures of shots ${a + 1} and ${b + 1}`); continue; }
      // which shots
      let which = [];
      if (/\b(every|all)\b(\s+(the\s+)?shots?|\s+of them)?/.test(s)) which = R.shots.map((_, i) => i);
      for (const m of s.matchAll(/shots?\s+((?:\d+\s*(?:,|and|&|to|-|or)?\s*)+)/g)) { const nums = m[1].match(/\d+/g).map(Number);
        if (/\d+\s*(?:to|-)\s*\d+/.test(m[1]) && nums.length === 2) for (let k = nums[0]; k <= nums[1]; k++) which.push(k - 1); else which.push(...nums.map(x => x - 1)); }
      for (const [w, k] of Object.entries(ORD)) if (new RegExp(`\\b${w}\\s+shot`).test(s)) which.push(k - 1);
      if (/\blast\s+shot/.test(s)) which.push(n - 1);
      which = [...new Set(which)].filter(i => i >= 0);
      const bad = which.filter(i => i >= n); if (bad.length) { missed.push(`${part} (the remake has ${n} shots)`); continue; }
      // what to change
      const ch = {}, said = [];
      const pm = s.match(/(?:picture|photo|image|clip)\s+(\d+)/);
      if (pm && /\b(use|uses|using|with|show|shows|put|swap in|make it|to)\b/.test(s)) { const id = R.media[+pm[1] - 1]; if (!id) { missed.push(`${part} (there are ${R.media.length} pictures and clips, numbered in the order picked)`); continue; } ch.media = id; said.push(`uses ${S.assets[id].name}`); }
      else { const um = part.match(/\b(?:use|uses|using|show|shows|with)\s+(?:the\s+)?(?:picture\s+|photo\s+|clip\s+)?["']?([\w][\w .()-]*?)["']?(?=$|\s+(?:and|instead|for|in|on)\b)/i);
        if (um && !/^(the\s+)?(own|its|their|natural)\b/i.test(um[1]) && !/colou?r|look|move/i.test(um[1])) { const id = assetBy(um[1]); if (id) { ch.media = id; said.push(`uses ${S.assets[id].name}`); } else { missed.push(`${part} (no picture or clip called "${um[1]}")`); continue; } } }
      const mv = [['push in', /push(?:es|ing)?\s+in|zoom(?:s|ing)?\s+in/], ['pull out', /pull(?:s|ing)?\s+out|zoom(?:s|ing)?\s+out|pull(?:s|ing)?\s+back/], ['pan left', /pan(?:s|ning)?\s+(?:to\s+the\s+)?left/],
        ['pan right', /pan(?:s|ning)?\s+(?:to\s+the\s+)?right/], ['tilt up', /tilt(?:s|ing)?\s+up/], ['tilt down', /tilt(?:s|ing)?\s+down/], ['still', /\b(still|no move|not move|doesn'?t move|don'?t move|hold(?:s)? still|static)\b/],
        ['reference', /(like|as in|as)\s+(the\s+)?(edit|reference|original|before|it was)|original move/]].find(([, re]) => re.test(s));
      if (mv) { ch.move = mv[0]; said.push(mv[0] === 'reference' ? 'moves as in the edit' : `moves: ${mv[0]}`); }
      if (/\b(slower|gentler|less|smaller|softer|subtler)\b/.test(s)) { ch.amountBy = .6; said.push('a gentler move'); }
      else if (/\b(faster|more|bigger|stronger|harder)\b/.test(s) && !/more\s+colou?r/.test(s)) { ch.amountBy = 1.5; said.push('a bigger move'); }
      if (/\bno\s+(colou?r|look|grade)|(own|natural|original)\s+colou?rs?|keep\s+(its|their|the)\s+colou?rs?|don'?t\s+match/.test(s)) { ch.look = false; said.push('keeps its own colours'); }
      else if (/match(es|ing)?\s+(the\s+)?(look|colou?rs?|grade)|colou?r\s+match/.test(s)) { ch.look = true; said.push("takes the edit's colours"); }
      if (!said.length) { missed.push(part); continue; }
      if (!which.length) { missed.push(`${part} (say which shot: shot 3, the first shot, the last shot or every shot)`); continue; }
      for (const i of which) { const c = { ...ch }; if (c.amountBy) { c.amount = (R.shots[i].amount ?? 1) * c.amountBy; delete c.amountBy; } await change(i, c); }
      did.push(`${which.length === n && n > 1 ? 'every shot' : which.length > 1 ? `shots ${which.map(i => i + 1).join(', ')}` : `shot ${which[0] + 1}`} ${said.join(', ')}`);
    }
    return { did, missed };
  }

  // ----- presets -----
  const saved = () => (S.recipes ||= []);
  const presets = () => [...BUILT.map(P => ({ name: P.name, builtIn: true })), ...saved().map(P => ({ name: P.name, shots: P.recipe.shots.length, seconds: P.recipe.dur }))];
  function presetRecipe(name, beats = null, dur = null, w = 1080, h = 1920) {
    const mine = saved().find(P => P.name === name); if (mine) return JSON.parse(JSON.stringify(mine.recipe));
    const B = BUILT.find(P => P.name === name); if (!B) throw new Error(`No preset called ${name}; there are ${presets().map(p => p.name).join(', ')}`);
    const d = dur || 15, bt = beats?.length ? beats : Array.from({ length: Math.ceil(d / .5) + 2 }, (_, i) => r3(i * .5));
    return gridRecipe(B, bt, d, w, h);
  }
  function savePreset(name, recipe) {
    name = String(name || '').trim(); if (!/^.{1,60}$/.test(name)) throw new Error('A preset name is 1 to 60 characters');
    if (BUILT.some(P => P.name === name)) throw new Error(`${name} is a built-in preset: pick another name`);
    const r = JSON.parse(JSON.stringify(recipe)); delete r.from; r.music = false;
    const i = saved().findIndex(P => P.name === name), P = { name, recipe: r }; if (i >= 0) saved()[i] = P; else saved().push(P); return P;
  }
  const fileOf = P => JSON.stringify({ kind: 'riptide-edit-preset', v: 1, name: P.name, recipe: P.recipe }, null, 1);
  function readPreset(text) {
    let d; try { d = JSON.parse(text); } catch { throw new Error('That file is not a preset (it is not JSON)'); }
    if (d?.kind !== 'riptide-edit-preset' || !Array.isArray(d.recipe?.shots) || !d.recipe.shots.length) throw new Error('That file is not an edit preset');
    const R = d.recipe, ok = v => typeof v === 'number' && isFinite(v);
    if (!ok(R.w) || !ok(R.h) || !ok(R.dur) || R.dur <= 0 || R.dur > 3600) throw new Error('That preset has no size or length');
    R.shots = R.shots.slice(0, 2000).filter(s => ok(s.t0) && ok(s.t1) && s.t1 > s.t0).map(s => ({ t0: s.t0, t1: s.t1, beat: !!s.beat,
      move: { keys: (Array.isArray(s.move?.keys) ? s.move.keys : MADE.still).slice(0, 40).filter(k => Array.isArray(k) && k.length === 5 && k.every(ok)), kind: MOVES.includes(s.move?.kind) ? s.move.kind : 'still', shake: !!s.move?.shake },
      look: Array.isArray(s.look?.q) && s.look.q.length === 3 && s.look.q.every(c => Array.isArray(c) && c.length === QS.length && c.every(ok)) ? { q: s.look.q } : null }));
    R.shots.forEach(s => { if (s.move.keys.length < 2) s.move.keys = MADE.still.map(k => k.slice()); });
    if (!R.shots.length) throw new Error('That preset has no shots');
    R.beats = Array.isArray(R.beats) ? R.beats.filter(ok).slice(0, 20000) : []; R.name = String(d.name || R.name || 'Preset').slice(0, 60); R.fps = ok(R.fps) ? R.fps : 30; R.music = false; delete R.from;
    return savePreset(String(d.name || R.name).slice(0, 60), R);
  }
  const download = (text, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };

  // ----- the window -----
  const media = () => Object.entries(S.assets || {}).filter(([, A]) => A.kind === 'video' || (!A.kind && A.src)).map(([id, A]) => ({ id, A }));
  function open(focusShot = null) {
    const w = document.createElement('div'); w.className = 'modal-wrap';
    const st = { src: '', recipe: null, thumbs: [], picked: [], music: 'reference', frame: 'same', moves: 1, look: .8, maker: '', prompt: '', busy: false, words: '' };
    const vids = () => S.layers.filter(L => L.type === 'video' && S.assets[L.p.asset]);
    const close = () => w.remove();
    const progress = (f, what) => { const p = w.querySelector('.rm-prog'); if (p) p.textContent = `${what}… ${Math.round(f * 100)}%`; status(`${what}… ${Math.round(f * 100)}%`); };
    // the set-up: the edit, your pictures, the music, the frame, the moves and colours
    const setup = () => {
      const V = vids(), P = presets(), ref = st.recipe, M = media().filter(m => !(st.recipe?.from && m.id === st.recipe.from.asset));
      if (!st.picked.length) st.picked = M.filter(m => !V.some(L => L.p.asset === m.id)).map(m => m.id);
      const order = [...st.picked.filter(id => M.some(m => m.id === id)), ...M.map(m => m.id).filter(id => !st.picked.includes(id))];
      const makers = window.SHOT_MAKERS || [], sounds = Object.entries(S.sounds || {});
      if (st.music === 'reference' && !ref?.music) st.music = 'none';
      if (st.music !== 'reference' && st.music !== 'none' && !S.sounds?.[st.music]) st.music = 'none';
      w.innerHTML = `<div class="modal remake"><h3>Remake an edit</h3><p>Rebuilds a finished edit with your own pictures and clips: its cuts on the same beats, its camera moves and its colours. Words on screen and transitions are not copied.</p>
        <div class="rm-sec"><div class="rm-label">The edit to remake</div><div class="rm-line"><select class="mfield rm-src"><option value="">Pick a clip or a preset</option>
          ${V.length ? `<optgroup label="Clips on this page">${V.map(L => `<option value="L${L.id}"${st.src === 'L' + L.id ? ' selected' : ''}>${esc(L.name)} (${fmtTime(lout(L) - lin(L))})</option>`).join('')}</optgroup>` : ''}
          <optgroup label="Presets">${P.map(p => `<option value="P${esc(p.name)}"${st.src === 'P' + p.name ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}</optgroup></select>
          <button class="btn" data-a="read"${st.src.startsWith('L') ? '' : ' disabled'}>Read it</button><button class="btn" data-a="import" title="Use a preset saved as a file">Open a preset…</button></div>
          ${ref ? `<div class="rm-sum">${ref.shots.length} shots · ${fmtTime(ref.dur)} · ${ref.w}×${ref.h}${ref.bpm ? ` · about ${ref.bpm} beats a minute, ${ref.shots.filter(s => s.beat).length} cuts on the beat` : ref.preset ? '' : ' · no beat found'}</div>
            ${st.thumbs.length ? `<div class="rm-shots">${ref.shots.map((s, i) => `<div class="rm-shot" data-i="${i}"><span class="rm-n">${i + 1}</span><em>${(s.t1 - s.t0).toFixed(2)} s · ${s.move.kind}${s.beat ? ' · beat' : ''}</em></div>`).join('')}</div>` : ''}` : ''}</div>
        <div class="rm-sec"><div class="rm-label">Your pictures and clips, in the order they are used</div><div class="rm-media">${order.length ? order.map((id, k) => { const A = S.assets[id]; return `<div class="rm-row" data-id="${esc(id)}"><label><input type="checkbox"${st.picked.includes(id) ? ' checked' : ''}> <span class="rm-name"></span></label><em>${A.kind === 'video' ? `clip, ${fmtTime(A.dur || 0)}` : 'picture'}</em><button class="btn" data-a="up"${k ? '' : ' disabled'} title="Use it sooner">↑</button><button class="btn" data-a="down"${k < order.length - 1 ? '' : ' disabled'} title="Use it later">↓</button></div>`; }).join('') : '<div class="rm-empty">None yet: add some</div>'}</div>
          <div class="rm-line"><button class="btn" data-a="add">Add pictures or clips…</button></div></div>
        <div class="rm-sec rm-grid"><span>Music</span><select class="mfield" data-k="music">${ref?.music ? `<option value="reference"${st.music === 'reference' ? ' selected' : ''}>The edit's own music</option>` : ''}${sounds.map(([sid, s]) => `<option value="${esc(sid)}"${st.music === sid ? ' selected' : ''}>${esc(s.name)} (its beats)</option>`).join('')}<option value="none"${st.music === 'none' ? ' selected' : ''}>None</option></select>
          <span>Frame</span><select class="mfield" data-k="frame">${FRAMES.map(([v, l]) => `<option value="${v}"${st.frame === v ? ' selected' : ''}>${l}</option>`).join('')}</select>
          <span>Camera moves</span><select class="mfield" data-k="moves">${[[1, 'As in the edit'], [.6, 'Gentler'], [1.5, 'Bigger'], [0, 'None: held still']].map(([v, l]) => `<option value="${v}"${+st.moves === v ? ' selected' : ''}>${l}</option>`).join('')}</select>
          <span>Colours</span><select class="mfield" data-k="look">${[[.8, "The edit's"], [.45, 'Half way'], [0, 'Your own']].map(([v, l]) => `<option value="${v}"${+st.look === v ? ' selected' : ''}>${l}</option>`).join('')}</select>
          ${makers.length ? `<span>Make the shots with</span><select class="mfield" data-k="maker"><option value="">Your pictures and clips</option>${makers.map(M => `<option value="${esc(M.name)}"${st.maker === M.name ? ' selected' : ''}>${esc(M.name)}</option>`).join('')}</select>
            <span>Words for it</span><input class="mfield" data-k="prompt" placeholder="What the shots should show" spellcheck="false">` : ''}</div>
        <p class="rm-prog"></p>
        <div class="mbtns"><button class="btn" data-a="save"${ref && !ref.preset ? '' : ' disabled'}>Save as a preset</button><button class="btn" data-a="export"${st.src.startsWith('P') && saved().some(p => 'P' + p.name === st.src) ? '' : ' disabled'}>Save the preset as a file</button><button class="btn" data-a="close">Cancel</button><button class="btn primary" data-a="go"${ref ? '' : ' disabled'}>Remake</button></div></div>`;
      w.querySelectorAll('.rm-row').forEach(r => { r.querySelector('.rm-name').textContent = S.assets[r.dataset.id]?.name || ''; });
      w.querySelectorAll('.rm-shot').forEach(d => { const c = st.thumbs[+d.dataset.i]; if (c) { const k = c.cloneNode(); k.getContext('2d').drawImage(c, 0, 0); d.prepend(k); } });
      const pr = w.querySelector('[data-k="prompt"]'); if (pr) pr.value = st.prompt;
      st.order = order;
    };
    // the remake on this page: each shot's picture, move and colours, and changes in plain words
    const shotsView = () => {
      const R = S.remake, M = media(), D = describe(R);
      w.innerHTML = `<div class="modal remake"><h3>Change a shot</h3><p>Each shot of ${esc(R.recipe.name)} can change on its own; the others stay as they are.</p>
        <div class="rm-table">${D.map((d, i) => `<div class="rm-srow${focusShot === i ? ' on' : ''}" data-i="${i}"><span class="rm-n">${i + 1}</span><em>${d.start != null ? `${fmtTime(d.start)} to ${fmtTime(d.end)}` : ''}${d.on_beat ? ' · beat' : ''}</em>
          <select class="mfield" data-c="media">${M.map(m => `<option value="${esc(m.id)}"${m.id === R.shots[i].media ? ' selected' : ''}>${esc(m.A.name)}</option>`).join('')}</select>
          <select class="mfield" data-c="move">${MOVES.map(m => `<option value="${m}"${m === R.shots[i].move ? ' selected' : ''}>${m === 'reference' ? `${MOVE_LABEL(m)} (${R.recipe.shots[i].move.kind})` : MOVE_LABEL(m)}</option>`).join('')}</select>
          <label title="Take the edit's colours for this shot"><input type="checkbox" data-c="look"${R.shots[i].look ? ' checked' : ''}${R.recipe.shots[i].look ? '' : ' disabled'}> Edit's colours</label></div>`).join('')}</div>
        <div class="rm-sec"><div class="rm-label">Or say what to change</div><div class="rm-line"><input class="mfield rm-words" placeholder="Shot 3 uses picture 2 and pushes in. Swap shots 1 and 4" spellcheck="false"><button class="btn" data-a="words">Change</button></div></div>
        <p class="rm-prog"></p>
        <div class="mbtns"><button class="btn" data-a="new">Remake another edit</button><button class="btn primary" data-a="close">Done</button></div></div>`;
      w.querySelector('.rm-words').value = st.words;
      w.querySelector('.rm-srow.on')?.scrollIntoView({ block: 'nearest' });
    };
    const draw = () => (S.remake && !st.fresh ? shotsView : setup)();
    draw(); document.body.appendChild(w);
    w.addEventListener('pointerdown', e => { if (e.target === w && !st.busy) close(); });
    // while it works, the buttons there were wait (a new view brings its own)
    const busy = async fn => { if (st.busy) return; st.busy = true; const bs = [...w.querySelectorAll('button')]; bs.forEach(b => { b._was = b.disabled; b.disabled = true; });
      try { await fn(); } catch (er) { UI.alert('Remake', er.message); } finally { st.busy = false; bs.forEach(b => { if (b.isConnected) b.disabled = b._was; }); } };
    w.addEventListener('change', e => busy(async () => {
      const t = e.target;
      if (t.classList.contains('rm-src')) { st.src = t.value; st.recipe = null; st.thumbs = [];
        if (st.src.startsWith('P')) { st.recipe = presetRecipe(st.src.slice(1), null, 15, S.w, S.h); if (st.music === 'reference') st.music = 'none'; }
        else if (st.src.startsWith('L')) { const L = S.layers.find(x => 'L' + x.id === st.src); if (last?.layer === L?.id) { st.recipe = last.recipe; st.thumbs = last.thumbs; st.music = last.recipe.music ? 'reference' : 'none'; } }
        return draw(); }
      if (t.dataset.k) { st[t.dataset.k] = t.dataset.k === 'moves' || t.dataset.k === 'look' ? +t.value : t.value; return; }
      const row = t.closest('.rm-row'); if (row && t.type === 'checkbox') { const id = row.dataset.id; st.picked = t.checked ? [...st.picked, id] : st.picked.filter(x => x !== id); return; }
      const sr = t.closest('.rm-srow'); if (sr && t.dataset.c) { const i = +sr.dataset.i;
        await change(i, t.dataset.c === 'look' ? { look: t.checked } : { [t.dataset.c]: t.value }); commit(); refresh(); status(`Shot ${i + 1} changed`); focusShot = i; shotsView(); }
    }));
    w.addEventListener('input', e => { if (e.target.dataset.k === 'prompt') st.prompt = e.target.value; if (e.target.classList.contains('rm-words')) st.words = e.target.value; });
    w.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.classList.contains('rm-words')) w.querySelector('[data-a="words"]')?.click(); });
    w.addEventListener('click', e => {
      const b = e.target.closest('[data-a]'); if (!b || b.disabled) return; const a = b.dataset.a;
      if (a === 'close') return close();
      if (a === 'new') { st.fresh = true; return draw(); }
      if (a === 'up' || a === 'down') { const id = b.closest('.rm-row').dataset.id, o = st.order, i = o.indexOf(id), j = i + (a === 'up' ? -1 : 1); if (j < 0 || j >= o.length) return;
        [o[i], o[j]] = [o[j], o[i]]; st.picked = o.filter(x => st.picked.includes(x)); return draw(); }
      busy(async () => {
        if (a === 'read') { const L = S.layers.find(x => 'L' + x.id === st.src); const r = await read(L, { progress });
          st.recipe = r; st.thumbs = last.thumbs; st.music = r.music ? 'reference' : 'none'; status(`Read ${r.shots.length} shots of ${L.name}`); return draw(); }
        if (a === 'add') { const f = document.createElement('input'); f.type = 'file'; f.multiple = true; f.accept = 'image/*,video/*';
          const files = await new Promise(r => { f.onchange = () => r([...f.files]); f.click(); }); const ids = await addAssets(files); st.picked.push(...ids.filter(id => !st.picked.includes(id))); return draw(); }
        if (a === 'import') { const f = document.createElement('input'); f.type = 'file'; f.accept = '.json,application/json';
          const file = await new Promise(r => { f.onchange = () => r(f.files[0]); f.click(); }); if (!file) return; const P = readPreset(await file.text()); commit(); st.src = 'P' + P.name; st.recipe = JSON.parse(JSON.stringify(P.recipe)); st.thumbs = []; status(`Opened the preset ${P.name}`); return draw(); }
        if (a === 'save') { const n = await UI.prompt('Save the edit as a preset', st.recipe.name, 'Save'); if (!n?.trim()) return; const P = savePreset(n, st.recipe); commit(); status(`Saved the preset ${P.name}: it is in the list of presets`); return draw(); }
        if (a === 'export') { const P = saved().find(p => 'P' + p.name === st.src); if (P) download(fileOf(P), `${P.name.replace(/[^\w .-]+/g, '')}.riptide-preset.json`); return; }
        if (a === 'words') { const r = await inWords(st.words); if (r.did.length) { commit(); refresh(); }
          w.querySelector('.rm-prog').textContent = [r.did.length ? `Done: ${r.did.join('; ')}.` : '', r.missed.length ? `Not understood: ${r.missed.join('; ')}.` : ''].filter(Boolean).join(' ');
          if (r.did.length) { st.words = ''; const msg = w.querySelector('.rm-prog').textContent; shotsView(); w.querySelector('.rm-prog').textContent = msg; } return; }
        if (a === 'go') {
          const R = await build(st.recipe, st.picked.length ? st.order.filter(id => st.picked.includes(id)) : [], { music: st.music, frame: st.frame, moves: st.moves ? st.moves : false, look: st.look > 0, strength: st.look || .8, maker: st.maker || null, prompt: st.prompt }, progress);
          status(`Remade ${R.recipe.name}: ${R.shots.length} shots on the page ${Pages.current().name}${R.made.length ? `, ${R.made.length} made by ${R.opts.maker}` : ''}`); st.fresh = false; focusShot = null; return shotsView(); }
      });
    });
  }

  // ----- in the editor -----
  COMMANDS.push({ group: 'Edit', label: 'Remake an edit with your own pictures and clips…', keys: [], run: () => open() });
  COMMANDS.push({ group: 'Edit', label: 'Change a shot of the remake…', keys: [], run: () => { if (!S.remake) return status('This page is not a remake: use Remake an edit first'); open(); } });
  (window.LAYER_MENU ||= []).push(L => {
    if (L.rm && S.remake) return [{ label: `Change shot ${L.rm.shot + 1} of the remake…`, act: () => open(L.rm.shot) }];
    if (L.type === 'video' && S.assets[L.p.asset]) return [{ label: 'Remake this edit with your own pictures…', act: () => { open(); const s = document.querySelector('.remake .rm-src'); if (s) { s.value = 'L' + L.id; s.dispatchEvent(new Event('change', { bubbles: true })); } } }];
    return [];
  });

  // ----- for agents -----
  const hit = (Ls, s) => Ls.find(L => String(L.id) === s) || Ls.find(L => L.name === s) || Ls.find(L => L.name.toLowerCase() === s.toLowerCase()) || null;
  const layerBy = q => { if (q == null) return S.layers.find(L => L.id === sel) || null; const s = String(q).trim(), here = hit(S.layers, s); if (here) return here;
    const pg = Pages.list().find(p => p.data && hit(p.data.layers || [], s)); if (!pg) return null; Pages.open(pg.id); return hit(S.layers, s); };
  const assetBy = q => { if (q == null) return null; if (S.assets?.[q]) return q; const s = String(q).trim().toLowerCase(), E = Object.entries(S.assets || {});
    const L = hit(S.layers, String(q).trim()); if (L?.p.asset && S.assets[L.p.asset]) return L.p.asset;
    return (E.find(([, A]) => A.name?.toLowerCase() === s) || E.find(([, A]) => A.name?.toLowerCase().replace(/\.[^.]+$/, '') === s) || [])[0] || null; };
  const fetched = async F => { const r = await fetch(F.url); if (!r.ok) throw new Error(`couldn't get ${F.file || 'a file'} from the server (${r.status})`); const b = await r.blob();
    const [id] = await addAssets([new File([b], F.file || 'media', { type: b.type && b.type !== 'application/octet-stream' ? b.type : F.type || '' })]); if (!id) throw new Error(`could not open ${F.file || 'a file'} as a picture or a clip`); return id; };
  // an edit from a file: on a page of its own, to watch beside the remake
  async function refPage(F) {
    const id = await fetched(F), A = S.assets[id]; if (A.kind !== 'video') throw new Error(`${A.name} is not a video`);
    Pages.add({ name: freshPage(`Edit: ${A.name.replace(/\.[^.]+$/, '')}`), width: A.w, height: A.h, duration: A.dur || 10, background: '#000000' });
    const L = makeLayer('video', { asset: id, x: A.w / 2, y: A.h / 2, w: A.w, h: A.h, radius: 0, strokeWidth: 0 }, A.name.replace(/\.[^.]+$/, '')); L.in = 0; L.out = S.dur; commit(); refresh(); return L;
  }
  const info = r => ({ name: r.name, width: r.w, height: r.h, seconds: r.dur, fps: r.fps, beats_a_minute: r.bpm || null, has_music: !!r.music,
    shots: r.shots.map((s, i) => ({ shot: i + 1, start: s.t0, end: s.t1, length: r3(s.t1 - s.t0), on_beat: s.beat, move: s.move.kind, shake: !!s.move.shake,
      ...(s.move.tamed ? { tamed: true } : {}), zoom: r3(s.move.keys[s.move.keys.length - 1][1]), across: r3(s.move.keys[s.move.keys.length - 1][3]), down: r3(s.move.keys[s.move.keys.length - 1][4]) })) });
  const NOT = 'Words on screen and transitions in the edit are not copied (only hard cuts are found); Riptide makes no new video from a picture, so each shot is your picture or clip moving as the edit\'s camera did, unless a shot maker is plugged in (window.SHOT_MAKERS) or you give clips you made elsewhere.';
  Object.assign(LIVE.ops, {
    read_edit: async a => { a ||= {}; const L = a.reference ? await refPage(a.reference) : layerBy(a.layer); if (L?.type !== 'video') throw new Error('Give the edit to read: a video clip (its id or name), or a video file');
      const r = await read(L, { sensitivity: a.sensitivity ?? 50 });
      return { ok: true, message: `read ${r.shots.length} shots of ${L.name}`, ...info(r) }; },
    remake_edit: async a => {
      a ||= {}; let recipe;
      if (a.maker && !(window.SHOT_MAKERS || []).some(M => M.name === a.maker)) throw new Error(`No shot maker called ${a.maker}${(window.SHOT_MAKERS || []).length ? `; there are ${window.SHOT_MAKERS.map(M => M.name).join(', ')}` : ': none is plugged in'}`);
      if (a.frame && !(a.frame in SIZES)) throw new Error(`frame is one of ${Object.keys(SIZES).join(', ')}`);
      if (a.preset) recipe = presetRecipe(a.preset, null, +a.seconds || 15, ...(SIZES[a.frame] || [S.w, S.h]));
      else { const L = a.reference ? await refPage(a.reference) : layerBy(a.layer);
        if (L?.type !== 'video') throw new Error('Give the edit to remake: layer (a video clip on this page), reference (a video file) or preset');
        recipe = last?.layer === L.id && last.recipe?.from?.asset === L.p.asset ? last.recipe : await read(L, { sensitivity: a.sensitivity ?? 50 }); }
      const ids = [];
      for (const m of [].concat(a.media || [])) { const id = typeof m === 'object' && m?.url ? await fetched(m) : assetBy(m); if (!id) throw new Error(`No picture or clip ${JSON.stringify(m)} in the project`); ids.push(id); }
      let music = a.music ?? null;
      if (music && typeof music === 'object' && music.src) { const c = await addSound(music.name || 'Music', music.src, 0); if (!c) throw new Error('could not read that music'); music = c.sound; const [T] = findClip(c.id); T.clips = T.clips.filter(x => x !== c); if (!T.clips.length) S.audioTracks = S.audioTracks.filter(x => x !== T); syncAudio(true); }
      else if (music && !['reference', 'none'].includes(music)) { const sid = S.sounds?.[music] ? music : Object.entries(S.sounds || {}).find(([, s]) => s.name.toLowerCase() === String(music).toLowerCase() || s.name.toLowerCase().replace(/\.[^.]+$/, '') === String(music).toLowerCase())?.[0]; if (!sid) throw new Error(`No music called ${music} in the project`); music = sid; }
      const moves = a.moves === false || a.moves === 'none' ? false : a.moves === 'gentler' ? .6 : a.moves === 'bigger' ? 1.5 : typeof a.moves === 'number' ? a.moves : 1;
      const R = await build(recipe, ids, { music: music ?? undefined, frame: a.frame || 'same', moves, look: a.look !== false, strength: a.look_strength ?? .8, maker: a.maker || null, prompt: a.prompt || '', name: a.name, clipSound: !!a.clip_sound });
      let words = null; if (a.changes) { words = await inWords(a.changes); commit(); refresh(); }
      return { ok: true, message: `remade ${R.recipe.name} as the page ${Pages.current().name}: ${R.shots.length} shots, ${fmtTime(S.dur)}, ${S.w}×${S.h}`, page: Pages.current().name, width: S.w, height: S.h, seconds: r3(S.dur),
        music: R.opts.music === 'reference' ? "the edit's own" : R.opts.music === 'none' ? 'none' : S.sounds[R.opts.music]?.name, shots: describe(R), made_by_maker: R.made.map(i => i + 1), ...(words ? { changes: words } : {}), not_copied: NOT };
    },
    remake_shot: async a => {
      a ||= {}; const R = S.remake; if (!R) throw new Error('The open page is not a remake: open it (open_page) or call remake_edit first');
      let out = null;
      if (a.words) { out = await inWords(a.words); }
      if (a.shot != null) { const i = (+a.shot) - 1; if (!R.shots[i]) throw new Error(`shot is 1 to ${R.shots.length}`); const ch = {};
        if (a.clip) { ch.media = await fetched(a.clip); ch.move = a.move || 'still'; ch.vin = 0; } else if (a.media != null) { const id = assetBy(a.media); if (!id) throw new Error(`No picture or clip ${JSON.stringify(a.media)} in the project`); ch.media = id; }
        if (a.move != null && !ch.move) ch.move = a.move === 'as in the edit' ? 'reference' : a.move; if (a.amount != null) ch.amount = a.amount; if (a.look != null) ch.look = a.look; if (a.from != null) ch.vin = a.from;
        if (Object.keys(ch).length) await change(i, ch); }
      else if (!a.words) throw new Error('Give shot (1 and up) with what to change, or words');
      commit(); refresh();
      return { ok: true, message: out ? [out.did.length ? `done: ${out.did.join('; ')}` : 'nothing changed', out.missed.length ? `not understood: ${out.missed.join('; ')}` : ''].filter(Boolean).join('; ') : `changed shot ${a.shot}`, shots: describe(R), ...(out ? out : {}) };
    },
    remake_presets: async a => {
      const act = a?.action || 'list';
      if (act === 'list') return { ok: true, presets: presets() };
      if (act === 'save') { const r = last?.recipe; if (!r) throw new Error('Read an edit first (read_edit), then save it'); const P = savePreset(a.name || r.name, r); commit(); return { ok: true, message: `saved the preset ${P.name}`, preset: { name: P.name, shots: P.recipe.shots.length, seconds: P.recipe.dur } }; }
      if (act === 'delete') { const i = saved().findIndex(P => P.name === a.name); if (i < 0) throw new Error(`No saved preset called ${a.name}`); saved().splice(i, 1); commit(); return { ok: true, message: `deleted the preset ${a.name}` }; }
      if (act === 'export') { const P = saved().find(p => p.name === a.name); if (!P) throw new Error(`No saved preset called ${a.name}`); return { ok: true, json: fileOf(P) }; }
      if (act === 'import') { const P = readPreset(a.json); commit(); return { ok: true, message: `added the preset ${P.name}`, preset: { name: P.name, shots: P.recipe.shots.length, seconds: P.recipe.dur } }; }
      throw new Error('action is list, save, delete, export or import');
    } });

  return { read, build, change, inWords, presets, presetRecipe, savePreset, readPreset, open, MOVES, MADE, mapT, timeMap, snapMap, steady, gridRecipe, describe, last: () => last };
})();
