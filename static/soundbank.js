// Sounds of your own as instruments: the piano roll and the beat maker can play any sound in the project, or one
// picked from a file, in place of Riptide's own. A note played on a sound goes up or down from the note the sound
// was recorded at (worked out from the sound itself, or middle C when it has no clear pitch); a drum row plays its
// sound as it is, louder or softer with the hit. Shared by the piano roll (melody.js) and the beat maker.
const SoundBank = (() => {
  const bufs = new Map(), roots = new Map();
  const ready = sid => {
    const p = bufs.get(sid); return p && p._stamp === audioSourceStamp(sid) && SND[sid] ? p : null;
  };
  function buffer(sid) {
    const source = SND[sid]; if (!source) return Promise.reject(new Error('That sound is not in the project any more'));
    const old = ready(sid); if (old) return old;
    const epoch = audioCacheEpoch, stamp = audioSourceStamp(sid), current = () => audioCacheEpoch === epoch && audioSourceStamp(sid) === stamp;
    const p = (async () => {
      const data = await (await fetch(source)).arrayBuffer();
      if (!current()) throw new DOMException('The sample source changed before loading finished.', 'AbortError');
      const ac = new OfflineAudioContext(1, 1, 44100), b = await ac.decodeAudioData(data);
      if (!current()) throw new DOMException('The sample source changed before loading finished.', 'AbortError');
      return b;
    })();
    p._stamp = stamp; bufs.set(sid, p); roots.delete(sid);
    p.catch(() => { if (bufs.get(sid) === p) bufs.delete(sid); });
    return p;
  }
  // the note a sound was recorded at: the middle of its pitch over its first two seconds
  async function rootOf(sid) {
    const p = buffer(sid), saved = roots.get(sid);
    if (saved?.p === p) return saved.note;
    const b = await p; let m = 60;
    if (ready(sid) !== p) throw new DOMException('The sample source changed.', 'AbortError');
    if (typeof Tune !== 'undefined' && Tune.track) { const n = Math.min(b.length, b.sampleRate * 2), cut = new AudioBuffer({ length: n, numberOfChannels: 1, sampleRate: b.sampleRate }); cut.copyToChannel(b.getChannelData(0).slice(0, n), 0);
      const f = [...(Tune.track(cut).f0 || [])].filter(v => v > 30 && v < 4000).sort((p, q) => p - q); if (f.length >= 5) m = Math.round(69 + 12 * Math.log2(f[f.length >> 1] / 440)); }
    roots.set(sid, { p, note: m }); return m;
  }
  // a sound played at time T: pitched from ROOT to note M when M is given, for LEN seconds at most, V how loud
  function play(c, out, sid, t, v = 1, m = null, root = 60, len = null) {
    const b = ready(sid)?._v; if (!b) return null;
    const s = c.createBufferSource(), g = c.createGain(); s.buffer = b; if (m != null) s.playbackRate.value = 2 ** ((m - root) / 12);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + .004);
    if (len != null) { g.gain.setValueAtTime(v, t + Math.max(.005, len)); g.gain.setTargetAtTime(0.0001, t + Math.max(.005, len), .05); }
    s.connect(g).connect(out); s.start(t); if (len != null) s.stop(t + len + .4); return { g, s: [s] };
  }
  // loaded and kept, so a scheduler can play them without waiting
  async function load(sids) {
    const epoch = audioCacheEpoch;
    for (const sid of new Set(sids.filter(Boolean))) {
      if (audioCacheEpoch !== epoch) throw new DOMException('The project changed while loading samples.', 'AbortError');
      const p = buffer(sid), b = await p;
      if (ready(sid) !== p) throw new DOMException('The sample source changed.', 'AbortError');
      p._v = b;
    }
  }
  function clearCache() { bufs.clear(); roots.clear(); }
  // the project's sounds to choose from, or one from a file (added to the project's media)
  // (opened a moment later, so a menu it is chosen from has closed first and does not take this one with it)
  function choose(anchor, current, onPick) { setTimeout(() => choose0(anchor, current, onPick), 0); }
  function choose0(anchor, current, onPick) {
    const items = Object.entries(S.sounds || {}).map(([sid, s]) => ({ value: sid, label: s.name, group: 'Sounds in this project' }));
    items.push({ value: '@file', label: 'A sound from a file…', group: 'Other' });
    UI.menu(anchor, items, current, async v => {
      if (v !== '@file') return onPick(v);
      const i = Object.assign(document.createElement('input'), { type: 'file', accept: 'audio/*,.wav,.mp3,.m4a,.aif,.aiff,.ogg,.flac' });
      i.onchange = async () => { const f = i.files[0]; if (!f) return; const url = await readURL(f), a = new Audio(); a.src = url;
        const dur = await new Promise(r => { a.onloadedmetadata = () => r(a.duration); a.onerror = () => r(0); }); if (!dur) return status(`Could not read ${f.name}`);
        const sid = newId('s'); (S.sounds ||= {})[sid] = { name: f.name, dur }; SND[sid] = url; onPick(sid); };
      i.click();
    });
  }
  const find = x => { if (x == null) return null; if (S.sounds?.[x]) return x; const e = Object.entries(S.sounds || {}).find(([, s]) => s.name === x || s.name.replace(/\.[^.]+$/, '') === x); if (!e) throw new Error(`No sound ${JSON.stringify(x)} in the project`); return e[0]; };
  return { buffer, ready, rootOf, play, load, choose, find, clearCache };
})();
