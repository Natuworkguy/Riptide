// Sound tricks, from a sound clip's right-click menu (Tricks): Reverse plays it backwards; Reverse reverb swell puts a
// ghostly swell before it, the clip's start echoing backwards into it, on a track of its own; Tape stop slows its end
// down to a halt as a tape machine switched off does, and Tape start runs its start up from a standstill; Stutter
// repeats the slice at the playhead (a beat's sixteenth if the song's tempo is known, else an eighth of a second) to
// fill the next beat, as a beat-repeat does. Each makes the clip a new sound, the old one kept for undo, in one step.
// Agents use sound_trick.
const SoundTricks = (() => {
  const r3 = v => Math.round(v * 1000) / 1000;
  // the clip's sound as it plays now (repairs, tuning, room taken out and quieted frequencies included), its part only
  async function partOf(c) {
    const raw0 = await soundOfClip(c), raw = c.tune && typeof Tune !== 'undefined' ? await Tune.bufferFor(c, raw0) : +c.derev > 0 && typeof Derev !== 'undefined' ? await Derev.bufferFor(c, raw0) : c.spec?.length && typeof Spectral !== 'undefined' ? await Spectral.bufferFor(c, raw0) : raw0;
    const sr = raw.sampleRate, a = Math.max(0, Math.floor((c.in || 0) * sr)), n = Math.max(1, Math.min(raw.length - a, Math.round(c.len * sr)));
    return { sr, n, chs: [...Array(raw.numberOfChannels)].map((_, k) => raw.getChannelData(k).slice(a, a + n)) };
  }
  async function toSound(chs, sr, name) {
    const out = new AudioBuffer({ length: chs[0].length, numberOfChannels: chs.length, sampleRate: sr }); chs.forEach((d, k) => out.copyToChannel(d, k));
    const url = await new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(wavBlob(out)); });
    const sid = newId('s'); (S.sounds ||= {})[sid] = { name, dur: chs[0].length / sr }; SND[sid] = url; return sid;
  }
  // the clip given its new sound, the edits baked into it taken off, as one step
  function swap(c, sid) { Object.assign(c, { sound: sid, in: 0 }); for (const k of ['fix', 'tune', 'derev', 'spec', 'beat', 'melody']) delete c[k]; }
  const once = fn => { commit(); const h0 = hi; fn(); syncAudio(true); refresh(); if (hi > h0 + 1) { hist.splice(h0 + 1, hi - h0 - 1); hi = h0 + 1; updateHistoryButtons(); } };
  const baseName = c => (S.sounds?.[c.sound]?.name || 'Sound').replace(/\.[^.]+$/, '');
  // a sound read at a speed that changes, through linear steps between samples
  const readAt = (d, p) => { const i = Math.floor(p), f = p - i; return i < 0 || i >= d.length - 1 ? 0 : d[i] * (1 - f) + d[i + 1] * f; };
  const fadeEdges = (d, a, b, n) => { for (let i = 0; i < n; i++) { const k = i / n; if (a + i < d.length) d[a + i] *= k; if (b - 1 - i >= 0) d[b - 1 - i] *= k; } };
  async function reverse(c) {
    const { sr, chs } = await partOf(c), sid = await toSound(chs.map(d => d.slice().reverse()), sr, `${baseName(c)} (reversed)`);
    once(() => swap(c, sid)); return { trick: 'reverse', sound: sid };
  }
  async function tape(c, kind, secs = 1) {
    const { sr, n, chs } = await partOf(c), m = Math.max(1, Math.min(n, Math.round(Math.max(.05, +secs || 1) * sr)));
    const out = chs.map(d => {
      const y = new Float32Array(n);
      if (kind === 'stop') { y.set(d.subarray(0, n - m)); let p = n - m;
        // the speed falls from full to nothing, faster at the end, as the motor winds down
        for (let i = 0; i < m; i++) { const u = i / m, sp = Math.pow(1 - u, 1.4); y[n - m + i] = readAt(d, p); p += sp; }
        fadeEdges(y, n - 64, n, 64); }
      else { let p = 0; for (let i = 0; i < m; i++) { const u = i / m, sp = 1 - Math.pow(1 - u, 1.4); y[i] = readAt(d, p); p += sp; }
        // then on from where the slow start left off, the end cut to the clip's length
        for (let i = m; i < n; i++) { y[i] = readAt(d, p); p += 1; } }
      return y; });
    const sid = await toSound(out, sr, `${baseName(c)} (tape ${kind})`); once(() => swap(c, sid)); return { trick: `tape_${kind}`, sound: sid, seconds: r3(m / sr) };
  }
  async function stutter(c, at = time, step = null, repeats = 4) {
    const { sr, n, chs } = await partOf(c), bpm = +S.bpm || 0, len = step ? +step : bpm ? 60 / bpm / 4 : .125, k = Math.max(2, Math.min(32, Math.round(+repeats || 4)));
    const a = Math.round((at - c.start) * sr), w = Math.max(32, Math.round(len * sr)); if (a < 0 || a + w > n) throw new Error('Put the playhead over the clip, a slice before its end');
    const out = chs.map(d => { const y = d.slice(), sl = d.slice(a, a + w); fadeEdges(sl, 0, w, Math.min(64, w >> 3)); for (let r = 0; r < k; r++) { const o = a + r * w; if (o >= n) break; y.set(sl.subarray(0, Math.min(w, n - o)), o); } return y; });
    const sid = await toSound(out, sr, `${baseName(c)} (stutter)`); once(() => swap(c, sid)); return { trick: 'stutter', sound: sid, slice: r3(w / sr), repeats: k, at: r3(at) };
  }
  // the swell: the clip's first stretch reversed, put through a long room, the room alone reversed again, so the
  // echo grows towards the clip's first sound and ends as it starts
  async function swell(T, c, secs = 2) {
    const room = Math.max(.3, Math.min(c.start, +secs || 2)); if (c.start < .3) throw new Error('The clip starts too near the beginning: move it later to make room for the swell before it');
    const { sr, n, chs } = await partOf(c), take = Math.min(n, Math.round(1.5 * sr)), L = Math.round(room * sr), N = take + L;
    const ac = new OfflineAudioContext(2, N, sr), src = ac.createBufferSource(), buf = ac.createBuffer(chs.length, N, sr);
    chs.forEach((d, k) => { const r = new Float32Array(N); for (let i = 0; i < take; i++) r[i] = d[take - 1 - i]; buf.copyToChannel(r, k); }); src.buffer = buf;
    // a room as long as the swell: noise dying away, the same each time
    const ir = ac.createBuffer(2, L, sr); let s = 99991; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647 * 2 - 1; for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < L; i++) d[i] = rnd() * Math.exp(-5.5 * i / L); }
    const cv = ac.createConvolver(); cv.buffer = ir; src.connect(cv); cv.connect(ac.destination); src.start();
    const wet = await ac.startRendering(), out = [0, 1].map(k => { const d = wet.getChannelData(k), y = new Float32Array(L); for (let i = 0; i < L; i++) y[i] = d[N - 1 - i] || 0; return y; });
    // as loud as the clip's own start at its peak, rising from nothing
    let pk = 0, cp = 0; for (const y of out) for (const v of y) pk = Math.max(pk, Math.abs(v)); for (const d of chs) for (let i = 0; i < take; i++) cp = Math.max(cp, Math.abs(d[i]));
    const g = pk > 0 ? .7 * Math.max(.05, cp) / pk : 1; for (const y of out) { for (let i = 0; i < L; i++) y[i] *= g; fadeEdges(y, 0, 0, Math.min(L, 256)); }
    const sid = await toSound(out, sr, `${baseName(c)} (swell)`); let made = null;
    once(() => { const before = new Set((S.audioTracks || []).map(x => x.id)); addClip(sid, c.start - L / sr, null); const NT = (S.audioTracks || []).find(x => !before.has(x.id)); if (NT) NT.name = `${T.name} swell`; made = NT; });
    return { trick: 'swell', sound: sid, seconds: r3(L / sr), track: made?.id || null };
  }
  const say = p => p.then(r => status({ reverse: 'Reversed', tape_stop: 'Its end now winds down to a stop', tape_start: 'Its start now runs up from a standstill', stutter: `Stuttered: ${r.repeats} slices of ${r.slice} s`, swell: `A ${r.seconds} s swell now leads into it` }[r.trick])).catch(e => status(e.message));
  (window.CLIP_MENU ||= []).push((T, c) => c.melody ? [] : [{ label: 'Tricks', sub: [
    { label: 'Reverse', act: () => say(reverse(c)) },
    { label: 'Reverse reverb swell before it', act: () => say(swell(T, c)) },
    { label: 'Tape stop at its end', act: () => say(tape(c, 'stop', 1)) },
    { label: 'Tape start at its beginning', act: () => say(tape(c, 'start', .6)) },
    { label: 'Stutter at the playhead', disabled: time <= c.start || time >= c.start + c.len, act: () => say(stutter(c, time)) }] }]);
  Object.assign(LIVE.ops, {
    sound_trick: async a => {
      const [T, c] = findClip(a?.clip) || []; if (!c) throw new Error(`No sound clip ${JSON.stringify(a?.clip)} (get_project lists them)`);
      const kind = a.trick; let r;
      if (kind === 'reverse') r = await reverse(c);
      else if (kind === 'tape_stop' || kind === 'tape_start') r = await tape(c, kind.slice(5), a.seconds ?? (kind === 'tape_stop' ? 1 : .6));
      else if (kind === 'stutter') r = await stutter(c, a.at ?? time, a.slice, a.repeats);
      else if (kind === 'swell') r = await swell(T, c, a.seconds ?? 2);
      else throw new Error('trick is reverse, swell, tape_stop, tape_start or stutter');
      return { ok: true, clip: c.id, ...r };
    },
  });
  return { reverse, tape, stutter, swell };
})();
