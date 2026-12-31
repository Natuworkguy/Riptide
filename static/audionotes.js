// Notes from a melody: right-click a sound clip of a sung, hummed, whistled or played tune and pick Turn the melody
// into notes, and its pitch is followed through it, each held pitch becoming a note (a new one where the pitch moves
// or the sound starts again), as strong as it was played, placed on the song's sixteenths at its tempo. The notes go
// on a track of their own as a piano roll clip under the original, ready to play on any of Riptide's instruments, to
// change, or to save as a MIDI file for another music program. Its key is worked out from the notes. A line longer
// than sixteen bars becomes several clips in a row. Agents use notes_from_audio.
const AudioNotes = (() => {
  const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'], MAJOR = [0, 2, 4, 5, 7, 9, 11];
  const median = a => { const s = Float64Array.from(a).sort(); return s.length ? s[s.length >> 1] : 0; };
  // the clip's sound as it plays now, its part only, as one channel
  async function monoOf(c) {
    const raw0 = await soundOfClip(c), raw = c.tune && typeof Tune !== 'undefined' ? await Tune.bufferFor(c, raw0) : raw0;
    const sr = raw.sampleRate, a = Math.max(0, Math.floor((c.in || 0) * sr)), n = Math.max(1, Math.min(raw.length - a, Math.round(c.len * sr))), y = new Float32Array(n);
    for (let k = 0; k < raw.numberOfChannels; k++) { const d = raw.getChannelData(k); for (let i = 0; i < n; i++) y[i] += d[a + i] / raw.numberOfChannels; }
    return { sr, y };
  }
  // held pitches as notes: start and end in seconds from the clip's start, MIDI note, strength
  function notesOf(sr, y) {
    const T = Tune.track({ sampleRate: sr, length: y.length, numberOfChannels: 1, getChannelData: () => y });
    const n = T.f0.length, hop = Math.round(sr * T.dt), m = new Float32Array(n), rms = new Float32Array(n);
    for (let i = 0; i < n; i++) { m[i] = T.f0[i] > 0 ? 69 + 12 * Math.log2(T.f0[i] / 440) : 0; const a = Math.round((T.t0 + i * T.dt) * sr - hop / 2); let s = 0;
      for (let j = 0; j < hop; j++) { const v = y[a + j] || 0; s += v * v; } rms[i] = Math.sqrt(s / hop); }
    let top = 0; for (const v of rms) top = Math.max(top, v);
    const out = []; let cur = null;
    const end = i => { if (cur && cur.f.length >= 6) { const p = median(cur.f); out.push({ s: T.t0 + cur.a * T.dt, e: T.t0 + i * T.dt, n: Math.round(p), v: Math.max(.3, Math.min(1, .3 + .7 * cur.peak / (top || 1))) }); } cur = null; };
    for (let i = 0; i < n; i++) {
      const v = m[i]; if (!v) { end(i); continue; }
      if (cur) {
        const p = median(cur.f.slice(-8)), moved = Math.abs(v - p) > .7 && i + 2 < n && Math.abs(m[i + 1] - p) > .7 && Math.abs(m[i + 2] - p) > .7;
        // the same pitch sounded again: the level dips and comes back up sharply
        let lo = Infinity; for (let j = Math.max(cur.a, i - 6); j < i; j++) lo = Math.min(lo, rms[j]);
        const again = cur.f.length > 8 && rms[i] > lo * 1.8 && lo < cur.peak * .45;
        if (moved || again) end(i);
      }
      if (!cur) cur = { a: i, f: [], peak: 0 };
      cur.f.push(v); cur.peak = Math.max(cur.peak, rms[i]);
    }
    end(n);
    return out;
  }
  // the major or minor key whose notes hold the most of the tune's time
  function keyOf(notes) {
    const w = new Float64Array(12); for (const x of notes) w[((x.n % 12) + 12) % 12] += x.e - x.s;
    let best = { key: 'C', scale: 'major', sc: -1 };
    for (let r = 0; r < 12; r++) { const sc = MAJOR.reduce((s, st) => s + w[(r + st) % 12], 0) + w[r] * .5; if (sc > best.sc) best = { key: NAMES[r], scale: 'major', sc, r }; }
    // its relative minor when the tune leans on that instead
    const mr = (best.r + 9) % 12; if (w[mr] > w[best.r] * 1.25) return { key: NAMES[mr], scale: 'minor' };
    return { key: best.key, scale: 'major' };
  }
  async function run(c, opts = {}) {
    if (typeof Tune === 'undefined' || typeof Melody === 'undefined') throw new Error('Notes need the tuning and piano roll parts of Riptide');
    if (c.melody) throw new Error('That clip is notes already');
    const { sr, y } = await monoOf(c), found = notesOf(sr, y);
    if (!found.length) throw new Error('No clear notes were found: a single voice or instrument, not chords or a full mix, works best');
    const bpm = S.bpm || 120, s16 = 60 / bpm / 4;
    // on the sixteenths, one note at a time: a note runs on to the next at most
    let q = found.map(x => ({ n: x.n, t: Math.round(x.s / s16), d: Math.max(1, Math.round((x.e - x.s) / s16)), v: Math.round(x.v * 100) / 100 }));
    q.sort((a, b) => a.t - b.t || b.d - a.d); q = q.filter((x, i) => i === 0 || x.t !== q[i - 1].t);
    for (let i = 0; i + 1 < q.length; i++) q[i].d = Math.max(1, Math.min(q[i].d, q[i + 1].t - q[i].t));
    const { key, scale } = keyOf(found), inst = opts.instrument || 'keys', chunks = [];
    for (const x of q) { const k = Math.floor(x.t / 256); (chunks[k] ||= []).push({ ...x, t: x.t - k * 256, d: Math.min(x.d, 256 - (x.t - k * 256)) }); }
    commit(); const h0 = hi, made = []; let track = null;
    for (let k = 0; k < chunks.length; k++) { const ns = chunks[k]; if (!ns?.length) continue;
      const last = Math.max(...ns.map(x => x.t + x.d)), bars = [1, 2, 4, 8, 16].find(b => b * 16 >= last) || 16;
      const clip = await Melody.put({ bars, inst, key, scale, notes: ns, repeat: bars, vol: .8 }, null, c.start + k * 256 * s16, { quiet: true, ...(track ? { track } : {}) });
      track ||= tracks().find(T => T.clips.includes(clip))?.id; made.push(clip); }
    // one step of undo for the lot
    commit(); if (hi > h0 + 1) { hist.splice(h0 + 1, hi - h0 - 1); hi = h0 + 1; updateHistoryButtons(); }
    syncAudio(true); refresh(true);
    return { notes: q.length, key: `${key} ${scale}`, bpm, clips: made.map(x => x.id), track: tracks().find(T => T.id === track)?.name,
      first: q.slice(0, 8).map(x => `${Melody.nameOf(x.n)}@${x.t / 4}`) };
  }
  (window.CLIP_MENU ||= []).push((T, c) => c.melody ? [] : [{ label: 'Turn the melody into notes', act: () => { status('Following the melody…'); run(c).then(r => status(`${r.notes} notes in ${r.key} at ${Math.round(r.bpm)} a minute, on ${r.track}`)).catch(e => status(e.message)); } }]);
  Object.assign(LIVE.ops, {
    notes_from_audio: async a => {
      const [, c] = findClip(a?.clip); if (!c) throw new Error(`No sound clip ${JSON.stringify(a?.clip)}`);
      return { ok: true, ...(await run(c, { instrument: a.instrument })) };
    },
  });
  return { notesOf, keyOf, run };
})();
