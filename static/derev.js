// Room echo: a voice recorded in a bare room, where each word rings on after it is said, made drier. Right-click a
// sound clip, Take out room echo, and pick how much. First the room is measured from the clip itself: how fast its
// sound dies away once a word ends, as the time a sound takes to fall 60 dB (RT60). Then, frequency by frequency,
// what is still ringing from a moment ago is worked out and taken away, so the words stay and the tail between them
// goes. The amount is a clip edit (c.derev, 0 to 100, and the room's time in c.rt60), heard while playing once it
// is worked out, kept in exports and undone like any edit. A video's own sound can be split off first. Agents use
// room_echo.
const Derev = (() => {
  const N = 1024, HOP = 256;
  const win = new Float64Array(N); for (let i = 0; i < N; i++) win[i] = .5 - .5 * Math.cos(2 * Math.PI * i / N);
  const BITS = Math.log2(N), rev = new Uint16Array(N); for (let i = 0; i < N; i++) { let r = 0; for (let b = 0; b < BITS; b++) r |= ((i >> b) & 1) << (BITS - 1 - b); rev[i] = r; }
  const cs = new Float64Array(N / 2), sn = new Float64Array(N / 2); for (let i = 0; i < N / 2; i++) { cs[i] = Math.cos(2 * Math.PI * i / N); sn[i] = Math.sin(2 * Math.PI * i / N); }
  function fft(re, im, inv) {
    for (let i = 0; i < N; i++) { const j = rev[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (let size = 2; size <= N; size <<= 1) {
      const h = size >> 1, step = N / size;
      for (let i = 0; i < N; i += size) for (let j = 0, k = 0; j < h; j++, k += step) {
        const c = cs[k], s = inv ? sn[k] : -sn[k], a = i + j, b = a + h, tr = re[b] * c - im[b] * s, ti = re[b] * s + im[b] * c;
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
      }
    }
  }

  // the room: the sound's loudness every 10 ms (smoothed over 30 ms), the fall after each peak fitted as a straight
  // line in dB from 5 dB down (past the moment the word itself stops) to where it stops falling, and the middle of
  // those falls: in a room every word's end dies away at the room's own pace
  function measure(buf) {
    const sr = buf.sampleRate, x = buf.getChannelData(0), step = Math.round(sr * .01), n = Math.floor(x.length / step), raw = new Float64Array(n);
    for (let i = 0; i < n; i++) { let e = 0; for (let j = i * step; j < (i + 1) * step; j++) e += x[j] * x[j]; raw[i] = 10 * Math.log10(e / step + 1e-12); }
    const db = raw.map((v, i) => (raw[Math.max(0, i - 1)] + v + raw[Math.min(n - 1, i + 1)]) / 3);
    let top = -Infinity; for (const v of db) top = Math.max(top, v);
    const rates = [];
    for (let i = 1; i < n - 12; i++) {
      if (!(db[i] >= db[i - 1] && db[i] > db[i + 1]) || db[i] < top - 40) continue;
      let j = i + 1; while (j < n - 1 && db[j + 1] < db[j] + 1.5 && db[i] - db[j] < 45) j++;
      let a = i; while (a < j && db[i] - db[a] < 5) a++;
      if (j - a >= 10 && db[a] - db[j] >= 10) {
        let sx = 0, sy = 0, sxx = 0, sxy = 0, m = 0; for (let k = a; k <= j; k++) { const t = (k - a) * .01; sx += t; sy += db[k]; sxx += t * t; sxy += t * db[k]; m++; }
        const slope = (m * sxy - sx * sy) / (m * sxx - sx * sx); if (slope < -10) rates.push(-slope);
      }
      i = Math.max(i, j - 1);
    }
    if (rates.length < 2) return null;
    rates.sort((p, q) => p - q);
    return Math.max(.15, Math.min(3, 60 / rates[Math.floor(rates.length / 2)]));
  }

  // the late ringing taken away: for each slice, what the room carries over from 50 ms before (that slice's
  // power, smoothed, let down by the room's fall over 50 ms), subtracted with a floor so nothing is cut to silence
  async function render(buf, rt60, amount) {
    const sr = buf.sampleRate, out = new AudioBuffer({ length: buf.length, numberOfChannels: buf.numberOfChannels, sampleRate: sr });
    const k = Math.max(0, Math.min(1, amount / 100)), delay = Math.max(1, Math.round(.05 * sr / HOP)), fall = Math.exp(-2 * (3 * Math.log(10) / rt60) * delay * HOP / sr);
    const over = .6 + 1.4 * k, floor = Math.pow(10, -(6 + 18 * k) / 20), M = N / 2 + 1;
    const re = new Float64Array(N), im = new Float64Array(N); let work = 0;
    for (let ch = 0; ch < buf.numberOfChannels; ch++) {
      const x = buf.getChannelData(ch), acc = new Float64Array(x.length + N), frames = Math.ceil(x.length / HOP) + 1;
      const hist = Array.from({ length: delay + 1 }, () => new Float64Array(M)), smooth = new Float64Array(M), gPrev = new Float64Array(M).fill(1);
      for (let f = 0; f < frames; f++) {
        const f0 = f * HOP - N / 2;
        for (let j = 0; j < N; j++) { const i = f0 + j; re[j] = (i >= 0 && i < x.length ? x[i] : 0) * win[j]; im[j] = 0; }
        fft(re, im, false);
        const past = hist[(f + 1) % (delay + 1)], now = hist[f % (delay + 1)];
        for (let b = 0; b < M; b++) {
          const p = re[b] * re[b] + im[b] * im[b];
          smooth[b] = .75 * smooth[b] + .25 * p; now[b] = smooth[b];
          const late = fall * past[b];
          let g = Math.sqrt(Math.max(floor * floor, 1 - over * late / (p + 1e-20)));
          g = Math.max(g, .5 * gPrev[b]); gPrev[b] = g;       // a gain that falls at most 6 dB a slice, so it does not chatter
          re[b] *= g; im[b] *= g; if (b > 0 && b < N / 2) { re[N - b] *= g; im[N - b] *= g; }
        }
        fft(re, im, true);
        for (let j = 0; j < N; j++) { const i = f0 + j; if (i >= 0 && i < x.length) acc[i] += re[j] * win[j] / (N * 1.5); }
        if (++work % 600 === 0) await new Promise(r => setTimeout(r));
      }
      out.copyToChannel(Float32Array.from(acc.subarray(0, x.length)), ch);
    }
    return out;
  }

  const sigOf = (c, raw = null) => audioSourceStamp(c.sound) + '|' + (raw ? audioBufferStamp(raw) : 'preview') + '|' + c.sound + '|' + JSON.stringify(c.fix || null) + '|' + JSON.stringify(c.spec || []) + '|' + (+c.derev || 0) + '|' + (+c.rt60 || 0);
  const DONE = new Map(), URLS = new Map();
  // the clip's sound with its quieted frequencies first (spectral.js), then the echo taken out
  function bufferFor(c, raw) {
    const k = sigOf(c, raw);
    if (!DONE.has(k)) { DONE.set(k, (async () => render(c.spec?.length && typeof Spectral !== 'undefined' ? await Spectral.bufferFor(c, raw) : raw, +c.rt60 || .6, +c.derev))());
      if (DONE.size > 12) DONE.delete(DONE.keys().next().value); }
    return DONE.get(k);
  }
  function urlFor(c) {
    const k = sigOf(c);
    return cachedAudioPreview(URLS, k, c.sound, async current => {
      const raw = await soundOfClip(c); if (!current()) return null;
      return bufferFor(c, raw);
    });
  }
  function clearCache() { DONE.clear(); clearAudioPreviewURLs(URLS); ROOMS.clear(); }

  // the room measured once per sound; the amount set on the clip (0 takes it off)
  const ROOMS = new Map();
  async function set(c, amount) {
    amount = Math.round(+amount); if (!(amount >= 0 && amount <= 100)) throw new Error('amount is 0 (off) to 100');
    if (!amount) { delete c.derev; delete c.rt60; syncAudio(true); refresh(); status('Room echo left as it is'); return { rt60: null, amount: 0 }; }
    const key = audioSourceStamp(c.sound);
    if (!ROOMS.has(key)) ROOMS.set(key, measure(await soundOfClip(c)));
    const rt = ROOMS.get(key);
    if (!rt) throw new Error('This clip has no clear ends of sounds to measure the room from: it may have no echo to take out');
    c.derev = amount; c.rt60 = +rt.toFixed(2); syncAudio(true); refresh();
    status(`The room rings on for about ${rt.toFixed(2)} s; taking out ${amount}% of its echo (heard once it is worked out)`);
    return { rt60: c.rt60, amount };
  }
  const clipItems = (T, c) => [{ label: c.derev ? `Room echo (${c.derev}% out)` : 'Take out room echo', sub: [[40, 'A little'], [70, 'Some'], [100, 'A lot'], [0, 'None']].map(([v, l]) => ({ label: l, check: (+c.derev || 0) === v, act: () => set(c, v).catch(e => status(e.message)) })) }];

  Object.assign(LIVE.ops, {
    room_echo: async a => {
      let c = null;
      if (a.clip) c = findClip(a.clip)[1];
      else if (a.track != null) { const T = tracks().find(x => x.id === a.track || x.name === a.track); c = T?.clips[0] || null; }
      if (!c) throw new Error(`No sound clip ${JSON.stringify(a.clip ?? a.track)}`);
      const r = await set(c, a.amount ?? 70);
      return { ok: true, message: r.amount ? `Taking out ${r.amount}% of a room that rings for ${r.rt60} s` : 'Room echo left as it is', ...r };
    },
  });
  return { clearCache, measure, render, bufferFor, urlFor, set, clipItems };
})();
