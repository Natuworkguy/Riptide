// Tuning a voice: a sung (or played) line pulled onto the notes of a key, as a pitch-correction plug-in does. Right-
// click a sound clip, Tune to a key, and pick Naturally (each note eased onto pitch, keeping slides and vibrato) or
// Hard (snapped at once: the robot-voice effect). The clip's pitch is followed through it (where it is a note at
// all: breaths, consonants and noise are left alone), each moment's nearest note in the key is found, and the sound
// is moved there a pitch period at a time, so its length and timing stay. Key and scale (major, minor or every
// semitone) are asked for. The tuning is a clip edit (c.tune), heard while playing once it is worked out, kept in
// exports and undone like any edit; quieted frequencies and room echo are taken out first. Agents use tune_voice.
const Tune = (() => {
  const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const SCALES = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10], chromatic: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] };
  const FLAT = { Db: 'C#', Eb: 'D#', Gb: 'F#', Ab: 'G#', Bb: 'A#' };
  function parseKey(s) {
    const m = String(s || '').trim().match(/^([A-Ga-g])([#b]?)\s*(major|minor|maj|min|chromatic|m)?$/i);
    if (/^chromatic$/i.test(String(s).trim())) return { key: 'C', scale: 'chromatic' };
    if (!m) return null;
    let k = m[1].toUpperCase() + (m[2] || ''); k = FLAT[k] || k; if (!NAMES.includes(k)) return null;
    const sc = (m[3] || 'major').toLowerCase(); return { key: k, scale: sc.startsWith('min') || sc === 'm' ? 'minor' : sc.startsWith('chrom') ? 'chromatic' : 'major' };
  }
  const midiOf = f => 69 + 12 * Math.log2(f / 440);
  // the nearest note of the key to a pitch (as a MIDI number with cents)
  function nearest(m, key, scale) {
    const root = NAMES.indexOf(key), steps = SCALES[scale] || SCALES.major; let best = m, bd = Infinity;
    for (let o = Math.floor(m / 12) - 1; o <= Math.floor(m / 12) + 1; o++) for (const s of steps) { const n = o * 12 + root + s, d = Math.abs(n - m); if (d < bd) { bd = d; best = n; } }
    return best;
  }

  // following the pitch: YIN on the sound brought down to 16 kHz, every 10 ms; 0 where there is no clear note
  function track(buf) {
    const sr0 = buf.sampleRate, k = Math.max(1, Math.floor(sr0 / 16000)), sr = sr0 / k, x0 = buf.getChannelData(0);
    const x = new Float32Array(Math.floor(x0.length / k)); for (let i = 0; i < x.length; i++) { let s = 0; for (let j = 0; j < k; j++) s += x0[i * k + j]; x[i] = s / k; }
    const W = 1024, tmin = Math.floor(sr / 1000), tmax = Math.min(W - 2, Math.ceil(sr / 60)), hop = Math.round(sr * .01), n = Math.floor((x.length - W - tmax) / hop);
    const f0 = new Float32Array(Math.max(0, n)), d = new Float64Array(tmax + 2);
    let peak = 0; for (let i = 0; i < x.length; i++) peak = Math.max(peak, Math.abs(x[i]));
    for (let f = 0; f < n; f++) {
      const a = f * hop; let e = 0; for (let j = 0; j < W; j++) e += x[a + j] * x[a + j];
      if (Math.sqrt(e / W) < peak * .02) continue;              // too quiet to be a note
      for (let t = 1; t <= tmax; t++) { let s = 0; for (let j = 0; j < W; j++) { const v = x[a + j] - x[a + j + t]; s += v * v; } d[t] = s; }
      let run = 0, tau = -1;
      for (let t = 1; t <= tmax; t++) { run += d[t]; const c = d[t] * t / (run || 1); d[t] = c; }
      for (let t = tmin; t <= tmax; t++) if (d[t] < .15) { while (t + 1 <= tmax && d[t + 1] < d[t]) t++; tau = t; break; }
      if (tau < 0) continue;
      const a1 = d[tau - 1] ?? d[tau], b1 = d[tau + 1] ?? d[tau], den = a1 - 2 * d[tau] + b1, sh = den > 0 ? (a1 - b1) / (2 * den) : 0;
      f0[f] = sr / (tau + sh);
    }
    // a note's short drop-outs (up to 60 ms) filled in, and single odd readings smoothed by their neighbours
    for (let i = 1; i < n; i++) if (!f0[i] && f0[i - 1]) {
      let j = i; while (j < n && !f0[j]) j++;
      if (j < n && j - i <= 6 && Math.abs(Math.log2(f0[j] / f0[i - 1])) < .5) for (let k = i; k < j; k++) f0[k] = f0[i - 1] * Math.pow(f0[j] / f0[i - 1], (k - i + 1) / (j - i + 1));
      i = j;
    }
    const sm = Float32Array.from(f0);
    for (let i = 1; i < n - 1; i++) if (f0[i - 1] && f0[i] && f0[i + 1]) { const v = [f0[i - 1], f0[i], f0[i + 1]].sort((p, q) => p - q); sm[i] = v[1]; }
    return { f0: sm, dt: hop / sr, t0: (W / 2) / sr };
  }

  // the shift (as a ratio) wanted at each 10 ms: to the nearest note, eased in at Speed (0 natural, 100 at once)
  function ratios(T, o) {
    const n = T.f0.length, out = new Float32Array(n).fill(1), speed = Math.max(0, Math.min(100, +o.speed || 0));
    const tc = .005 + (1 - speed / 100) * .15, a = 1 - Math.exp(-T.dt / tc), amt = Math.max(0, Math.min(1, (o.amount ?? 100) / 100));
    let cents = 0, voiced = false, note = null;
    for (let i = 0; i < n; i++) {
      const f = T.f0[i]; if (!f) { voiced = false; cents = 0; note = null; continue; }
      // a note is held until the voice goes well past the half-way point to another (vibrato and scoops stay on it)
      const m = midiOf(f), near = nearest(m, o.key, o.scale);
      if (note == null || (near !== note && Math.abs(m - note) > .65)) note = near;
      const want = (note - m) * 100 * amt;
      cents = voiced ? cents + (want - cents) * a : want * (speed >= 99 ? 1 : a);   // a new note starts near its own pitch
      voiced = true; out[i] = Math.pow(2, cents / 1200);
    }
    return out;
  }

  // the move, a pitch period at a time (TD-PSOLA): two-period slices cut at the original's spacing, laid back at the
  // new spacing; where there is no note the slices are 10 ms and stay where they were, so the sound passes through
  async function render(buf, o) {
    const sr = buf.sampleRate, T = track(buf), R = ratios(T, o), out = new AudioBuffer({ length: buf.length, numberOfChannels: buf.numberOfChannels, sampleRate: sr });
    const at = t => { const i = Math.round((t - T.t0) / T.dt); return i >= 0 && i < T.f0.length ? i : -1; };
    const periodAt = t => { const i = at(t); return i >= 0 && T.f0[i] ? sr / T.f0[i] : sr * .01; };
    const ratioAt = t => { const i = at(t); return i >= 0 ? R[i] : 1; };
    // the original's marks: one a period apart
    const marks = []; for (let s = 0; s < buf.length;) { marks.push(s); s += Math.max(16, Math.round(periodAt(s / sr))); }
    let work = 0;
    for (let ch = 0; ch < buf.numberOfChannels; ch++) {
      const x = buf.getChannelData(ch), acc = new Float64Array(buf.length), wsum = new Float64Array(buf.length);
      let m = 0;
      for (let s = 0; s < buf.length;) {
        while (m + 1 < marks.length && Math.abs(marks[m + 1] - s) <= Math.abs(marks[m] - s)) m++;
        const c = marks[m], P = Math.max(16, Math.round(periodAt(c / sr)));
        for (let j = -P; j < P; j++) {
          const i = c + j, o2 = s + j; if (i < 0 || i >= x.length || o2 < 0 || o2 >= acc.length) continue;
          const w = .5 + .5 * Math.cos(Math.PI * j / P); acc[o2] += x[i] * w; wsum[o2] += w;
        }
        s += Math.max(8, Math.round(P / ratioAt(s / sr)));
        if (++work % 4000 === 0) await new Promise(r => setTimeout(r));
      }
      const y = new Float32Array(buf.length); for (let i = 0; i < y.length; i++) y[i] = wsum[i] > .05 ? acc[i] / wsum[i] : acc[i];
      out.copyToChannel(y, ch);
    }
    return out;
  }

  const sigOf = (c, raw = null) => audioSourceStamp(c.sound) + '|' + (raw ? audioBufferStamp(raw) : 'preview') + '|' + c.sound + '|' + JSON.stringify(c.fix || null) + '|' + JSON.stringify(c.spec || []) + '|' + (+c.derev || 0) + '|' + JSON.stringify(c.tune || null);
  const DONE = new Map(), URLS = new Map();
  // what the clip plays before tuning: quieted frequencies, then room echo out
  const before = async (c, raw) => +c.derev > 0 && typeof Derev !== 'undefined' ? Derev.bufferFor(c, raw) : c.spec?.length && typeof Spectral !== 'undefined' ? Spectral.bufferFor(c, raw) : raw;
  function bufferFor(c, raw) {
    const k = sigOf(c, raw);
    if (!DONE.has(k)) { DONE.set(k, (async () => render(await before(c, raw), c.tune))()); if (DONE.size > 8) DONE.delete(DONE.keys().next().value); }
    return DONE.get(k);
  }
  function urlFor(c) {
    const k = sigOf(c);
    return cachedAudioPreview(URLS, k, c.sound, async current => {
      const raw = await soundOfClip(c); if (!current()) return null;
      return bufferFor(c, raw);
    });
  }
  function clearCache() { DONE.clear(); clearAudioPreviewURLs(URLS); }

  function set(c, key, speed, amount = 100) {
    if (key == null) { delete c.tune; syncAudio(true); refresh(); status('Tuning taken off'); return null; }
    const K = parseKey(key); if (!K) throw new Error('Give a key like C major, A minor, F# major, or chromatic');
    if (!(+speed >= 0 && +speed <= 100)) throw new Error('speed is 0 (natural) to 100 (snapped at once)');
    if (!(+amount >= 0 && +amount <= 100)) throw new Error('amount is 0 to 100');
    c.tune = { ...K, speed: +speed, amount: +amount }; syncAudio(true); refresh();
    status(`Tuning to ${K.key} ${K.scale}${+speed >= 99 ? ', snapped' : ''} (heard once it is worked out)`);
    return c.tune;
  }
  async function ask(c, speed) {
    const v = await UI.prompt('The key to tune to (like C major, A minor, or chromatic for every semitone)', c.tune ? `${c.tune.key} ${c.tune.scale}` : 'C major', 'Tune'); if (v == null) return;
    try { set(c, v, speed); } catch (e) { status(e.message); }
  }
  const clipItems = (T, c) => [{ label: c.tune ? `Tuned to ${c.tune.key} ${c.tune.scale}` : 'Tune to a key', sub: [
    { label: 'Naturally…', check: !!c.tune && c.tune.speed < 99, act: () => ask(c, 40) },
    { label: 'Hard (robot voice)…', check: !!c.tune && c.tune.speed >= 99, act: () => ask(c, 100) },
    ...(c.tune ? [{ label: 'Untuned', act: () => set(c, null) }] : [])] }];

  Object.assign(LIVE.ops, {
    tune_voice: a => {
      let c = null;
      if (a.clip) c = findClip(a.clip)[1];
      else if (a.track != null) { const T = tracks().find(x => x.id === a.track || x.name === a.track); c = T?.clips[0] || null; }
      if (!c) throw new Error(`No sound clip ${JSON.stringify(a.clip ?? a.track)}`);
      if (a.key === 'off' || a.key === null) { set(c, null); return { ok: true, message: 'Tuning taken off' }; }
      const r = set(c, a.key ?? 'C major', a.speed ?? 40, a.amount ?? 100);
      return { ok: true, message: `Tuning to ${r.key} ${r.scale}`, ...r };
    },
  });
  return { clearCache, track, ratios, render, bufferFor, urlFor, set, parseKey, nearest, clipItems };
})();
