// Split a song into parts: right-click a sound clip, Split into parts…, and it becomes up to four tracks that play
// together as the song did: Drums (what hits: kicks, snares, hats, claps), Bass (the low notes), Centre (what is
// panned to the middle, mostly the lead voice) and The rest (chords, pads and what is spread to the sides). Mute,
// turn down or take out any of them (a song without drums under a voice-over, the voice alone for a remix). The
// parts add up to the song exactly, so with all four up nothing is lost; the original track is muted. Agents use
// split_song.
//
// How (no learned model, so it is not as clean as one): the song's spectrum frame by frame; a hit is short and
// spread over many frequencies, a held note is long and narrow, so a median along time and one along frequency say
// how much of each piece of sound is which; the low notes are what is held below about 180 Hz; the middle is where
// the left and right agree in level and phase. Each part keeps its share of every piece, so they add up to the song.
// A song in mono has everything in the middle, so its Centre holds all the held notes.
const Stems = (() => {
  const N = 4096, HOP = 1024, BINS = N / 2 + 1;
  // ----- fast Fourier transform of one frame -----
  const rev = new Uint32Array(N), cs = new Float64Array(N / 2), sn = new Float64Array(N / 2);
  { const bits = Math.log2(N); for (let i = 0; i < N; i++) { let r = 0; for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b); rev[i] = r; } for (let i = 0; i < N / 2; i++) { cs[i] = Math.cos(2 * Math.PI * i / N); sn[i] = Math.sin(2 * Math.PI * i / N); } }
  function fft(re, im, inv) {
    const sg = inv ? 1 : -1;
    for (let i = 0; i < N; i++) { const j = rev[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (let size = 2; size <= N; size <<= 1) { const half = size >> 1, step = N / size;
      for (let i = 0; i < N; i += size) for (let j = 0; j < half; j++) { const wr = cs[j * step], wi = sg * sn[j * step], a = i + j, b = a + half;
        const xr = re[b] * wr - im[b] * wi, xi = re[b] * wi + im[b] * wr; re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi; } }
    if (inv) for (let i = 0; i < N; i++) { re[i] /= N; im[i] /= N; }
  }
  const WIN = new Float64Array(N); for (let i = 0; i < N; i++) WIN[i] = .5 - .5 * Math.cos(2 * Math.PI * i / N);

  // a running median of K over a strided row (in place into out)
  function median(src, off, stride, n, K, out, ooff) {
    const h = K >> 1, win = new Float64Array(K); let m = 0;
    const ins = v => { let i = m++; while (i > 0 && win[i - 1] > v) { win[i] = win[i - 1]; i--; } win[i] = v; };
    const del = v => { let i = 0; while (i < m && win[i] !== v) i++; for (; i < m - 1; i++) win[i] = win[i + 1]; m--; };
    for (let i = 0; i < Math.min(n, h); i++) ins(src[off + i * stride]);
    for (let i = 0; i < n; i++) {
      if (i - h - 1 >= 0) del(src[off + (i - h - 1) * stride]);
      if (i + h < n) ins(src[off + (i + h) * stride]);
      out[ooff + i * stride] = m & 1 ? win[m >> 1] : (win[(m >> 1) - 1] + win[m >> 1]) / 2;
    }
  }

  // ----- the split -----
  // CH: the song's channels (Float32Array each, one or two), SR its rate. PARTS: which to make. Returns each part's
  // channels, the same length as the song
  async function split(CH, sr, parts = ['drums', 'bass', 'centre', 'rest'], progress) {
    const L = CH[0], R = CH[1] || CH[0], n = L.length, frames = Math.ceil((n + N) / HOP) + 1, pad = N - HOP;
    const want = new Set(parts), out = Object.fromEntries([...want].map(k => [k, [new Float32Array(n), new Float32Array(n)]]));
    // where the low notes stop (Hz): full below 150, none above 220
    const low = new Float64Array(BINS); for (let k = 0; k < BINS; k++) { const f = k * sr / N; low[k] = f <= 150 ? 1 : f >= 220 ? 0 : .5 + .5 * Math.cos(Math.PI * (f - 150) / 70); }
    // blocks of frames with enough around them for the medians along time
    const B = 384, CTX = 12, KT = 17, KF = 17, wsum = 1.5;
    const sample = (X, i) => i >= 0 && i < n ? X[i] : 0;
    for (let f0 = 0; f0 < frames; f0 += B) {
      const a = Math.max(0, f0 - CTX), b = Math.min(frames, f0 + B + CTX), F = b - a;
      const Lr = new Float32Array(F * BINS), Li = new Float32Array(F * BINS), Rr = new Float32Array(F * BINS), Ri = new Float32Array(F * BINS), M = new Float32Array(F * BINS);
      const re = new Float64Array(N), im = new Float64Array(N);
      for (let f = 0; f < F; f++) { const s0 = (a + f) * HOP - pad;
        for (const [X, Or, Oi] of [[L, Lr, Li], [R, Rr, Ri]]) { for (let i = 0; i < N; i++) { re[i] = sample(X, s0 + i) * WIN[i]; im[i] = 0; } fft(re, im, false);
          for (let k = 0; k < BINS; k++) { Or[f * BINS + k] = re[k]; Oi[f * BINS + k] = im[k]; } }
        for (let k = 0; k < BINS; k++) { const i = f * BINS + k; M[i] = (Math.hypot(Lr[i], Li[i]) + Math.hypot(Rr[i], Ri[i])) / 2; } }
      // held (median along time) and struck (median along frequency)
      const Hm = new Float32Array(F * BINS), Pm = new Float32Array(F * BINS);
      for (let k = 0; k < BINS; k++) median(M, k, BINS, F, KT, Hm, k);
      for (let f = 0; f < F; f++) median(M, f * BINS, 1, BINS, KF, Pm, f * BINS);
      // each frame of this block (not its context) shared out and put back together
      for (let f = f0 - a; f < Math.min(F, f0 - a + B); f++) {
        const s0 = (a + f) * HOP - pad, masks = {};
        for (const p of want) masks[p] = new Float64Array(BINS);
        for (let k = 0; k < BINS; k++) { const i = f * BINS + k, h2 = Hm[i] * Hm[i], p2 = Pm[i] * Pm[i], mp = h2 + p2 > 1e-20 ? p2 / (h2 + p2) : 0, mh = 1 - mp;
          // how much the two sides agree: level and phase
          const la = Math.hypot(Lr[i], Li[i]), ra = Math.hypot(Rr[i], Ri[i]), dot = Lr[i] * Rr[i] + Li[i] * Ri[i], e = la * la + ra * ra;
          const mc = e > 1e-20 ? Math.max(0, 2 * dot / e) ** 2 : 0;
          const d = mp, bs = mh * low[k], ce = mh * (1 - low[k]) * mc, rs = mh * (1 - low[k]) * (1 - mc);
          if (masks.drums) masks.drums[k] = d; if (masks.bass) masks.bass[k] = bs; if (masks.centre) masks.centre[k] = ce; if (masks.rest) masks.rest[k] = rs; }
        for (const p of want) for (const [Xr, Xi, O] of [[Lr, Li, out[p][0]], [Rr, Ri, out[p][1]]]) {
          for (let k = 0; k < BINS; k++) { const m = masks[p][k], i = f * BINS + k; re[k] = Xr[i] * m; im[k] = Xi[i] * m; }
          for (let k = 1; k < N / 2; k++) { re[N - k] = re[k]; im[N - k] = -im[k]; }
          fft(re, im, true);
          for (let j = 0; j < N; j++) { const s = s0 + j; if (s >= 0 && s < n) O[s] += re[j] * WIN[j] / wsum; } }
      }
      progress?.(Math.min(1, (f0 + B) / frames)); await new Promise(r => setTimeout(r, 0));
    }
    if (CH.length === 1) for (const p of want) out[p] = [out[p][0]];
    return out;
  }

  // ----- on a clip -----
  const NAMES = { drums: 'Drums', bass: 'Bass', centre: 'Centre', rest: 'The rest' };
  async function splitClip(T, c, parts = ['drums', 'bass', 'centre', 'rest'], say = status) {
    const buf = await decodeSound(c.sound); if (!buf) throw new Error('That sound could not be read');
    if (buf.duration > 20 * 60) throw new Error('Songs up to 20 minutes can be split here');
    const CH = []; for (let k = 0; k < Math.min(2, buf.numberOfChannels); k++) CH.push(buf.getChannelData(k));
    const t0 = performance.now(), out = await split(CH, buf.sampleRate, parts, f => say(`Splitting ${S.sounds[c.sound]?.name || 'the song'}… ${Math.round(f * 100)}%`));
    commit();
    const base = String(S.sounds[c.sound]?.name || 'Song').replace(/\.[^.]+$/, ''), made = [];
    let at = S.audioTracks.indexOf(T) + 1;
    for (const p of parts) {
      const ch = out[p], ab = new AudioBuffer({ length: ch[0].length, numberOfChannels: ch.length, sampleRate: buf.sampleRate }); ch.forEach((x, k) => ab.copyToChannel(x, k));
      const url = await readURL(wavBlob(ab)), sid = newId('s'); (S.sounds ||= {})[sid] = { name: `${base} (${NAMES[p]}).wav`, dur: ab.duration }; SND[sid] = url;
      const NT = { id: newId('t'), name: `${base}: ${NAMES[p]}`, muted: false, volume: T.volume ?? 1, clips: [{ ...JSON.parse(JSON.stringify(c)), id: newId('c'), sound: sid }] };
      delete NT.clips[0].fix; delete NT.clips[0].spec; delete NT.clips[0].derev; delete NT.clips[0].tune;
      if (T.bus) NT.bus = T.bus; S.audioTracks.splice(at++, 0, NT); made.push({ part: p, track: NT.id, name: NT.name });
    }
    T.muted = true; syncAudio(true); refresh();
    const msg = `Split ${base} into ${parts.map(p => NAMES[p]).join(', ')}; the original track is muted`; say(msg);
    return { ok: true, message: msg, tracks: made, original: T.id, seconds: +((performance.now() - t0) / 1000).toFixed(1) };
  }

  // ----- the window -----
  function open(T, c) {
    const on = { drums: true, bass: true, centre: true, rest: true }; const w = document.createElement('div'); w.className = 'modal-wrap'; document.body.appendChild(w);
    const draw = () => { w.innerHTML = `<div class="modal stems"><h3>Split into parts</h3><p>Each part goes on a track of its own under this one, and this one is muted. The parts add up to the song, so with all of them up it sounds as it did.</p>
      ${Object.entries(NAMES).map(([k, n]) => `<label class="st-row"><input type="checkbox" data-p="${k}"${on[k] ? ' checked' : ''}><span>${n}</span><em>${{ drums: 'kicks, snares, hats, claps', bass: 'the low notes', centre: 'what is in the middle, mostly the lead voice', rest: 'chords, pads and what is spread to the sides' }[k]}</em></label>`).join('')}
      <div class="mbtns"><button class="btn" data-a="cancel">Cancel</button><button class="btn primary" data-a="go">Split</button></div></div>`; };
    draw();
    w.addEventListener('change', e => { const p = e.target.dataset.p; if (p) on[p] = e.target.checked; });
    w.addEventListener('click', async e => { const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.a === 'cancel') return w.remove();
      if (b.dataset.a === 'go') { const ps = Object.keys(on).filter(k => on[k]); if (!ps.length) return status('Pick at least one part'); w.remove(); try { await splitClip(T, c, ps); } catch (err) { status(err.message); } } });
    w.addEventListener('keydown', e => { if (e.key === 'Escape') w.remove(); e.stopPropagation(); }, true);
  }
  const items0 = soundClipItems;
  soundClipItems = function (T, c) { return [...items0(T, c), { label: 'Split into parts (drums, bass, voice, the rest)…', act: () => open(T, c) }]; };
  LIVE.ops.split_song = async a => {
    const T = (S.audioTracks || []).find(x => x.id === a.track || x.name === a.track) || (a.clip ? (S.audioTracks || []).find(x => x.clips.some(c => c.id === a.clip)) : null);
    if (!T) throw new Error("track: the sound track with the song (its name or id), or clip: the song's clip");
    const c = a.clip ? T.clips.find(x => x.id === a.clip) : T.clips[0]; if (!c) throw new Error(`${T.name} has no clip`);
    const parts = (a.parts?.length ? a.parts : ['drums', 'bass', 'centre', 'rest']).map(p => ({ voice: 'centre', center: 'centre', vocals: 'centre', other: 'rest' })[p] || p);
    for (const p of parts) if (!NAMES[p]) throw new Error(`parts: drums, bass, centre (the voice) and rest; not ${p}`);
    return splitClip(T, c, parts, () => {});
  };
  return { split, splitClip, open };
})();
