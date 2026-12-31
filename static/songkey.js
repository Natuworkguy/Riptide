// Find the key: right-click a sound clip, Find its key and tempo, and Riptide listens for which notes sound most
// through it (each moment's spectrum folded onto the twelve notes of the scale) and matches that against how often
// each note sounds in music in each major and minor key, the classic listening test for keys. Says the key, how sure
// it is, the next likeliest, and the tempo from its beat; Use it sets the project's tempo and the key the piano roll
// offers first. Agents use find_key.
const SongKey = (() => {
  const NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
  // how much each step of the scale sounds in major and minor music (from listening tests)
  const MAJ = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88], MIN = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
  function fft(re, im) { const n = re.length;
    for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
    for (let len = 2; len <= n; len <<= 1) { const a = -2 * Math.PI / len, wr = Math.cos(a), wi = Math.sin(a);
      for (let i = 0; i < n; i += len) { let cr = 1, ci = 0; for (let k = 0; k < len / 2; k++) { const p = i + k, q = p + len / 2, tr = re[q] * cr - im[q] * ci, ti = re[q] * ci + im[q] * cr;
        re[q] = re[p] - tr; im[q] = im[p] - ti; re[p] += tr; im[p] += ti; const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr; } } } }
  // the twelve notes' share of the sound, from up to a minute and a half of it, a look every quarter second
  function chroma(buf, from = 0, len = buf.duration) {
    const sr = buf.sampleRate, N = 8192, chs = Array.from({ length: buf.numberOfChannels }, (_, i) => buf.getChannelData(i));
    const a = Math.floor(from * sr), b = Math.min(buf.length, Math.floor((from + Math.min(len, 90)) * sr)), C = new Float64Array(12);
    const win = Float64Array.from({ length: N }, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / N)), re = new Float64Array(N), im = new Float64Array(N);
    const lo = Math.ceil(55 * N / sr), hi = Math.min(N / 2 - 1, Math.floor(2000 * N / sr)), pc = new Int8Array(N / 2);
    for (let k = lo; k <= hi; k++) pc[k] = ((Math.round(12 * Math.log2(k * sr / N / 440)) % 12) + 12 + 9) % 12;
    for (let s = a; s + N <= b; s += Math.round(sr / 4)) {
      for (let i = 0; i < N; i++) { let v = 0; for (const x of chs) v += x[s + i]; re[i] = v / chs.length * win[i]; im[i] = 0; }
      fft(re, im); const F = new Float64Array(12); let tot = 0;
      for (let k = lo; k <= hi; k++) { const m = Math.hypot(re[k], im[k]); // only the peaks, the notes themselves
        if (m < Math.hypot(re[k - 1], im[k - 1]) || m < Math.hypot(re[k + 1], im[k + 1])) continue; const v = Math.sqrt(m); F[pc[k]] += v; tot += v; }
      if (tot > 0) for (let c = 0; c < 12; c++) C[c] += F[c] / tot;
    }
    return C;
  }
  const corr = (x, y) => { const mx = x.reduce((s, v) => s + v, 0) / 12, my = y.reduce((s, v) => s + v, 0) / 12; let a = 0, b = 0, c = 0; for (let i = 0; i < 12; i++) { a += (x[i] - mx) * (y[i] - my); b += (x[i] - mx) ** 2; c += (y[i] - my) ** 2; } return a / Math.sqrt(b * c || 1); };
  function keyOf(C) {
    const all = [];
    for (let t = 0; t < 12; t++) for (const [mode, P] of [['major', MAJ], ['minor', MIN]]) { const R = Array.from({ length: 12 }, (_, i) => P[(i - t + 12) % 12]); all.push({ tonic: t, mode, r: corr(C, R) }); }
    all.sort((a, b) => b.r - a.r); const name = k => `${NAMES[k.tonic]} ${k.mode}`;
    return { key: name(all[0]), tonic: NAMES[all[0].tonic], mode: all[0].mode, sure: +Math.max(0, Math.min(1, (all[0].r - all[1].r) * 5 + (all[0].r - .5))).toFixed(2), next: name(all[1]), score: +all[0].r.toFixed(3) };
  }
  async function find(c) {
    const buf = await soundOfClip(c), C = chroma(buf, c.in, c.len), k = keyOf(C);
    const bpm = typeof Tempo !== 'undefined' ? await Tempo.find(c).catch(() => null) : null;
    return { ...k, bpm, notes: Object.fromEntries(NAMES.map((n, i) => [n, +(C[i] / Math.max(1e-9, Math.max(...C))).toFixed(2)])) };
  }
  async function show(c) {
    status('Listening for its key…');
    try { const r = await find(c), name = S.sounds?.[c.sound]?.name || 'The sound';
      const ans = await UI.dialog({ title: `${name} is in ${r.key}`, body: `${r.sure < .3 ? `Not sure: it could be ${r.next}. ` : ''}${r.bpm ? `About ${r.bpm} beats a minute. ` : ''}Use it sets the project's tempo and the key the piano roll starts in.`, ok: 'Use it', cancel: 'Close' });
      if (ans) { if (r.bpm) S.bpm = r.bpm; S.songKey = { tonic: r.tonic, mode: r.mode }; commit(); refresh(); status(`The project is now at ${r.bpm || S.bpm} bpm in ${r.key}`); }
      else status(`${name}: ${r.key}${r.bpm ? `, ${r.bpm} bpm` : ''}`);
    } catch (e) { status(e.message); }
  }
  (window.CLIP_MENU ||= []).push((T, c) => [{ label: 'Find its key and tempo', act: () => show(c) }]);
  LIVE.ops.find_key = async a => {
    const [, c] = findClip(a?.clip); if (!c) throw new Error(`No sound clip ${JSON.stringify(a?.clip)}`);
    const r = await find(c); if (a.use) { if (r.bpm) S.bpm = r.bpm; S.songKey = { tonic: r.tonic, mode: r.mode }; commit(); refresh(); }
    return { ok: true, clip: c.id, ...r };
  };
  return { find, chroma, keyOf };
})();
