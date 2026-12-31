// Writing notes, as a music program's piano roll: Write notes… (the palette) opens a grid with the keyboard down the
// side and time across. Click to put a note in, drag along to make it longer, drag a note to move it, drag its right
// end to change its length, Alt-click (or right-click) to take it out; click a key on the left to hear it. Pick a
// key and scale and the notes outside it are shaded, and Keep to the key puts every new note on the nearest one in
// it; Chords puts in the chord of the scale on the note you click. Play loops it at the project's tempo. Notes can
// be played in too, on a MIDI keyboard or the computer's keys: Record counts in a bar, then keeps what is played as
// it goes round, on the nearest sixteenth, over what is there. Fill with chords writes a progression in the key
// (pop, sad, fifties, jazz, twelve-bar blues, epic and more), held, on the beat, pushed or broken, each chord moving
// as little as it can from the last; Break up the chords plays every chord's notes one after another. It plays on
// Riptide's own instruments, made as it plays (electric piano, bass, lead, pad, plucked string, bell), or on the
// real recorded instruments of the Riptide server (piano, strings, cellos, harp, horn, trumpet, glockenspiel), which
// are heard once the notes are on the timeline, or on a sound of your own, played up and down from its note. Put
// it on the timeline makes it a sound clip; right-click the clip, Edit the notes…, to change it again. Agents use
// write_notes.
const Melody = (() => {
  const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'], BLACK = new Set([1, 3, 6, 8, 10]);
  const SCALES = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10], pentatonic: [0, 2, 4, 7, 9], 'minor pentatonic': [0, 3, 5, 7, 10], blues: [0, 3, 5, 6, 7, 10], dorian: [0, 2, 3, 5, 7, 9, 10], chromatic: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] };
  const OWN = [['keys', 'Electric piano'], ['bass', 'Bass'], ['lead', 'Lead'], ['pad', 'Pad'], ['pluck', 'Plucked string'], ['bell', 'Bell']];
  const REAL = [['piano', 'Piano'], ['violins', 'Strings'], ['cellos', 'Cellos'], ['harp', 'Harp'], ['horn', 'Horn'], ['trumpet', 'Trumpet'], ['glockenspiel', 'Glockenspiel']];
  const STANDIN = { piano: 'keys', violins: 'pad', cellos: 'pad', harp: 'pluck', horn: 'lead', trumpet: 'lead', glockenspiel: 'bell' };
  const LO = 36, HI = 96;          // C2 to C7
  // instruments a module adds (window.INSTRUMENTS: has, voice, name, wet, options, command, run, resolve), such as synth.js
  const EXTRA = (window.INSTRUMENTS ||= []), extraOf = inst => EXTRA.find(x => x.has?.(inst));
  const nameOf = m => NAMES[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1);
  function midiOf(x) {
    if (typeof x === 'number') return Math.round(x);
    const m = String(x).trim().match(/^([A-Ga-g])([#b]?)(-?\d)$/); if (!m) throw new Error(`"${x}" is not a note: write it as C4, F#3 or Bb2, or a number (60 is middle C)`);
    const pc = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 }[m[1].toLowerCase()] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
    return (+m[3] + 1) * 12 + pc;
  }
  const hz = m => 440 * 2 ** ((m - 69) / 12), spb = () => 60 / (S.bpm > 0 ? S.bpm : 120), step = () => spb() / 4;
  const inKey = (m, M) => SCALES[M.scale].includes(((m - NAMES.indexOf(M.key)) % 12 + 12) % 12);
  function snap(m, M) { if (inKey(m, M)) return m; for (let d = 1; d < 7; d++) { if (inKey(m - d, M)) return m - d; if (inKey(m + d, M)) return m + d; } return m; }
  function chordOn(m, M) { const sc = SCALES[M.scale]; if (sc.length < 5) return [m, m + 7]; const out = [m]; let x = m;
    for (let k = 0; k < 2; k++) { let n = 0; do { x++; } while (!inKey(x, M) || ++n < 2); out.push(x); } return out; }   // every other note of the scale: a triad
  function norm(M) {
    const own = M?.inst === 'sample' && M.sample?.sid && S.sounds?.[M.sample.sid];
    const bars = [1, 2, 4, 8, 16].includes(+M?.bars) ? +M.bars : 2, inst = own ? 'sample' : [...OWN, ...REAL].some(([k]) => k === M?.inst) || extraOf(M?.inst) ? M.inst : 'keys';
    const key = NAMES.includes(M?.key) ? M.key : 'C', scale = SCALES[M?.scale] ? M.scale : 'major';
    const notes = (M?.notes || []).map(n => ({ n: Math.max(LO, Math.min(HI, midiOf(n.n))), t: Math.max(0, Math.round(+n.t || 0)), d: Math.max(1, Math.round(+n.d || 1)), v: Math.max(.05, Math.min(1, +n.v || .8)) }))
      .filter(n => n.t < bars * 16).map(n => ({ ...n, d: Math.min(n.d, bars * 16 - n.t) }));
    return { bars, inst, key, scale, notes, repeat: Math.max(bars, Math.min(256, Math.round(+M?.repeat || bars * 2))), vol: Math.max(0, Math.min(1, M?.vol ?? .8)),
      ...(own ? { sample: { sid: M.sample.sid, root: Math.round(+M.sample.root || 60) } } : {}) };
  }
  const real = M => REAL.some(([k]) => k === M.inst);

  // ----- Riptide's own instruments -----
  function adsr(g, t, a, d, s, r, peak, len) { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.setTargetAtTime(peak * s, t + a, d / 3);
    const off = t + Math.max(len, a); g.gain.cancelScheduledValues(off); g.gain.setTargetAtTime(0.0001, off, r / 4); }
  const plucks = new Map();
  function pluckBuf(c, f, dur) { const key = `${c.sampleRate}:${Math.round(f * 10)}:${Math.round(dur * 10)}`; if (plucks.has(key)) return plucks.get(key);
    const n = Math.ceil(c.sampleRate * (dur + .8)), b = new AudioBuffer({ length: n, numberOfChannels: 1, sampleRate: c.sampleRate }), d = b.getChannelData(0), P = Math.max(2, Math.round(c.sampleRate / f)), ring = new Float32Array(P);
    let x = 99991; for (let i = 0; i < P; i++) { x = (Math.imul(x, 1103515245) + 12345) & 0x7fffffff; ring[i] = x / 0x3fffffff - 1; }
    const damp = .996; for (let i = 0, j = 0; i < n; i++, j = (j + 1) % P) { const nx = (j + 1) % P; const v = ring[j]; d[i] = v * .5; ring[j] = damp * .5 * (v + ring[nx]); }
    if (plucks.size > 300) plucks.clear(); plucks.set(key, b); return b; }
  const SYN = {
    keys: (c, o, t, m, len, v) => { const f = hz(m), car = c.createOscillator(), mod = c.createOscillator(), mg = c.createGain(), g = c.createGain();
      car.frequency.value = f; mod.frequency.value = f; mg.gain.setValueAtTime(f * 2.2, t); mg.gain.setTargetAtTime(f * .25, t, .25);
      mod.connect(mg).connect(car.frequency); adsr(g, t, .005, 1.6, .25, .35, .42 * v, len); car.connect(g).connect(o);
      for (const x of [car, mod]) { x.start(t); x.stop(t + len + 1.2); } return { g, s: [car, mod] }; },
    bass: (c, o, t, m, len, v) => { const f = hz(m), a = c.createOscillator(), b = c.createOscillator(), lp = c.createBiquadFilter(), g = c.createGain();
      a.type = 'sawtooth'; a.frequency.value = f; b.type = 'square'; b.frequency.value = f / 2; lp.type = 'lowpass'; lp.Q.value = 4;
      lp.frequency.setValueAtTime(2200, t); lp.frequency.setTargetAtTime(320, t, .09); adsr(g, t, .004, .25, .7, .08, .5 * v, len);
      a.connect(lp); b.connect(lp); lp.connect(g).connect(o); for (const x of [a, b]) { x.start(t); x.stop(t + len + .5); } return { g, s: [a, b] }; },
    lead: (c, o, t, m, len, v) => { const f = hz(m), lp = c.createBiquadFilter(), g = c.createGain(), vib = c.createOscillator(), vg = c.createGain(); lp.type = 'lowpass'; lp.frequency.value = 3200;
      vib.frequency.value = 5.2; vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(f * .006, t + .35); vib.connect(vg);
      const os = [-7, 7].map(ct => { const x = c.createOscillator(); x.type = 'sawtooth'; x.frequency.value = f; x.detune.value = ct; vg.connect(x.frequency); x.connect(lp); return x; });
      adsr(g, t, .01, .3, .8, .12, .22 * v, len); lp.connect(g).connect(o); for (const x of [...os, vib]) { x.start(t); x.stop(t + len + .6); } return { g, s: [...os, vib] }; },
    pad: (c, o, t, m, len, v) => { const f = hz(m), lp = c.createBiquadFilter(), g = c.createGain(); lp.type = 'lowpass'; lp.frequency.value = 1300;
      const os = [-11, 0, 11].map(ct => { const x = c.createOscillator(); x.type = 'sawtooth'; x.frequency.value = f; x.detune.value = ct; x.connect(lp); return x; });
      adsr(g, t, .35, 1, .85, 1.1, .14 * v, len); lp.connect(g).connect(o); for (const x of os) { x.start(t); x.stop(t + len + 2); } return { g, s: os }; },
    pluck: (c, o, t, m, len, v) => { const s = c.createBufferSource(), g = c.createGain(), lp = c.createBiquadFilter(); s.buffer = pluckBuf(c, hz(m), Math.min(4, len + .6)); lp.type = 'lowpass'; lp.frequency.value = 5000;
      g.gain.setValueAtTime(.9 * v, t); g.gain.setTargetAtTime(0.0001, t + len, .08); s.connect(lp).connect(g).connect(o); s.start(t); s.stop(t + len + .5); return { g, s: [s] }; },
    bell: (c, o, t, m, len, v) => { const f = hz(m), car = c.createOscillator(), mod = c.createOscillator(), mg = c.createGain(), g = c.createGain();
      car.frequency.value = f; mod.frequency.value = f * 3.5; mg.gain.setValueAtTime(f * 3, t); mg.gain.setTargetAtTime(f * .2, t, .6);
      mod.connect(mg).connect(car.frequency); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(.3 * v, t + .003); g.gain.setTargetAtTime(.0001, t + .003, .7);
      car.connect(g).connect(o); for (const x of [car, mod]) { x.start(t); x.stop(t + Math.max(len, 2.5) + .3); } return { g, s: [car, mod] }; },
  };
  // a held note let go now: its level falls away and its sources stop soon after
  function letGo(h, c) { if (!h) return; const t = c.currentTime, gg = h.g.gain; if (gg.cancelAndHoldAtTime) gg.cancelAndHoldAtTime(t); else gg.cancelScheduledValues(t); gg.setTargetAtTime(0.0001, t, .06); for (const x of h.s) try { x.stop(t + .6); } catch {} }
  // a sound of your own played as an instrument: pitched from the note it was recorded at
  const synthOf = M => M.inst === 'sample' ? (c, o, t, m, len, v) => SoundBank.play(c, o, M.sample.sid, t, v * 1.1, m, M.sample.root, len) : extraOf(M.inst) ? extraOf(M.inst).voice(M.inst) : SYN[real(M) ? STANDIN[M.inst] : M.inst];
  const instName = M => M.inst === 'sample' ? (S.sounds?.[M.sample?.sid]?.name || 'Sound').replace(/\.[^.]+$/, '') : extraOf(M.inst) ? extraOf(M.inst).name(M.inst) : [...OWN, ...REAL].find(([k]) => k === M.inst)[1];
  function room(c, out, mix) { const n = Math.round(c.sampleRate * 1.4), b = new AudioBuffer({ length: n, numberOfChannels: 2, sampleRate: c.sampleRate });
    for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); let x = 7 + ch; for (let i = 0; i < n; i++) { x = (Math.imul(x, 1103515245) + 12345) & 0x7fffffff; d[i] = (x / 0x3fffffff - 1) * Math.exp(-i / n * 6) * .5; } }
    const dry = c.createGain(), wet = c.createGain(), cv = c.createConvolver(); cv.buffer = b; dry.gain.value = 1; wet.gain.value = mix; dry.connect(out); dry.connect(cv).connect(wet).connect(out); return dry; }
  const WET = { keys: .16, pad: .25, pluck: .18, bell: .22, lead: .12, bass: 0, sample: .1 };
  function playNotes(c, out, M, t0, bars) { const syn = synthOf(M), n = M.bars * 16;
    for (let r = 0; r * n < bars * 16; r++) for (const x of M.notes) { const at = r * n + x.t; if (at >= bars * 16) continue; syn(c, out, t0 + at * step(), x.n, Math.min(x.d, bars * 16 - at) * step(), x.v * M.vol); } }
  async function renderOwn(M) {
    if (M.inst === 'sample') await SoundBank.load([M.sample.sid]);
    const SR = 44100, len = M.repeat * 4 * spb(), off = new OfflineAudioContext(2, Math.ceil((len + 2.5) * SR), SR), bus = off.createGain(); bus.gain.value = .9; bus.connect(off.destination);
    playNotes(off, room(off, bus, extraOf(M.inst)?.wet?.(M.inst) ?? WET[M.inst] ?? .15), M, 0, M.repeat);
    const buf = await off.startRendering(); let pk = 0; for (let ch = 0; ch < 2; ch++) for (const v of buf.getChannelData(ch)) pk = Math.max(pk, Math.abs(v));
    if (pk > .95) for (let ch = 0; ch < 2; ch++) { const d = buf.getChannelData(ch); for (let i = 0; i < d.length; i++) d[i] *= .95 / pk; }
    // the last notes ring on past the bar line, as an instrument's would, until they die away
    let last = 0; for (let ch = 0; ch < 2; ch++) { const d = buf.getChannelData(ch); for (let i = d.length - 1; i > last; i--) if (Math.abs(d[i]) > .001) { last = i; break; } }
    const n = Math.min(buf.length, Math.max(Math.ceil(len * SR), last + Math.round(.05 * SR))), out = new AudioBuffer({ length: n, numberOfChannels: 2, sampleRate: SR });
    for (let ch = 0; ch < 2; ch++) { const d = buf.getChannelData(ch).slice(0, n), f = Math.min(n, Math.round(.01 * SR)); for (let i = 0; i < f; i++) d[n - 1 - i] *= i / f; out.copyToChannel(d, ch); }
    return { url: await readURL(wavBlob(out)), dur: n / SR };
  }
  // the notes as a score for the server's real instruments: beats, note numbers, how hard
  function score(M) { const n = M.bars * 16, notes = [];
    for (let r = 0; r * n < M.repeat * 16; r++) for (const x of M.notes) { const at = r * n + x.t; if (at < M.repeat * 16) notes.push({ i: M.inst, t: at / 4, n: x.n, d: Math.min(x.d, M.repeat * 16 - at) / 4, v: x.v * M.vol }); }
    return { bpm: S.bpm > 0 ? S.bpm : 120, room: .45, notes }; }

  // opts.track: put it on that track; opts.quiet: leave the undo step to the caller (several clips made as one)
  async function put(M, clipId = null, at = time, opts = {}) {
    M = norm(M); if (!M.notes.length) throw new Error('There are no notes yet');
    const label = instName(M), name = `${label} notes.wav`;
    let sid, dur;
    if (real(M)) { if (typeof Scores === 'undefined') throw new Error('Real instruments need the Riptide server');
      const st = await Scores.ready(true); if (!st?.ready) throw new Error(`Real instruments need the Riptide server's sampler${st?.error ? `: ${st.error}` : ''}`);
      ({ sid, dur } = await Scores.play(score(M), name)); }
    else { const r = await renderOwn(M); sid = newId('s'); dur = r.dur; (S.sounds ||= {})[sid] = { name, dur }; SND[sid] = r.url; }
    if (clipId) { const [, c] = findClip(clipId); if (!c) throw new Error('That clip is gone');
      c.sound = sid; c.in = 0; c.len = Math.max(1 / FPS, Math.min(dur, S.dur - c.start)); c.melody = M; commit(); syncAudio(true); refresh(true); return c; }
    let T = opts.track ? tracks().find(x => x.id === opts.track) : tracks().find(x => x.name === label && !x.clips.some(k => k.start < at + dur && k.start + k.len > at));
    if (!T) { const names = new Set(tracks().map(x => x.name)); let nm = label; for (let k = 2; names.has(nm); k++) nm = `${label} ${k}`; T = { id: newId('t'), name: nm, muted: false, volume: 1, clips: [] }; (S.audioTracks ||= []).push(T); }
    const start = frame(at < S.dur - .25 ? Math.max(0, at) : 0), c = { id: newId('c'), sound: sid, start, in: 0, len: Math.max(1 / FPS, Math.min(dur, S.dur - start)), fadeIn: 0, fadeOut: 0, melody: M };
    T.clips.push(c); selClip = c.id; if (!opts.quiet) { commit(); syncAudio(true); refresh(true); } return c;
  }

  // ----- chords for the key, and broken chords -----
  // progressions by scale step (1 is the key's home chord); a lower-case step is a minor chord, as written in music
  const PROGS = { 'Pop': 'I V vi IV', 'Sad': 'vi IV I V', 'Fifties': 'I vi IV V', 'Jazz': 'ii V I I', 'Twelve-bar blues': 'I I I I IV IV I I V IV I V',
    'Epic (minor)': 'i VI III VII', 'Dark (minor)': 'i iv v i', 'Lift': 'IV V iii vi', 'Canon': 'I V vi iii IV I IV V' };
  const STEP = { i: 0, ii: 2, iii: 4, iv: 5, v: 7, vi: 9, vii: 11 }, STEP_MIN = { i: 0, ii: 2, iii: 3, iv: 5, v: 7, vi: 8, vii: 10 };
  const STYLES = [['held', 'Held'], ['beats', 'On each beat'], ['pushes', 'Off-beat pushes'], ['broken', 'Broken, going up'], ['updown', 'Broken, up and down']];
  function chordsFor(M, prog, style = 'held') {
    const steps = (PROGS[prog] || prog).trim().split(/\s+/), home = NAMES.indexOf(M.key), minorKey = /min|dorian/.test(M.scale) || /^(i|iv|v)$/.test(steps[0]);
    let prev = null; const out = [];
    for (let bar = 0; bar < M.bars; bar++) {
      const sym = steps[bar % steps.length], low = sym === sym.toLowerCase(), deg = (minorKey ? STEP_MIN : STEP)[sym.toLowerCase()]; if (deg == null) throw new Error(`"${sym}" is not a chord step: use I to VII, lower case for minor`);
      const root = home + deg, tri = [0, low ? 3 : 4, 7].map(x => (root + x) % 12);
      // each chord as near as it can sit to the one before, so the hand hardly moves; the first round middle C
      let best = null, bd = Infinity;
      for (let base = 52; base <= 64; base++) { const v = tri.map(pc => base + ((pc - base) % 12 + 12) % 12).sort((x, y) => x - y); if (new Set(v).size < 3) continue;
        const d = prev ? v.reduce((sm, n, i) => sm + Math.abs(n - prev[i]), 0) : Math.abs(v[0] - 60); if (d < bd) { bd = d; best = v; } }
      prev = best; const t0 = bar * 16, bass = root % 12 + 36 + (root % 12 < 4 ? 12 : 0);
      if (style === 'held') for (const n of best) out.push({ n, t: t0, d: 16, v: .7 });
      else if (style === 'beats') for (let b2 = 0; b2 < 4; b2++) for (const n of best) out.push({ n, t: t0 + b2 * 4, d: 3, v: b2 ? .62 : .75 });
      else if (style === 'pushes') { for (const n of best) out.push({ n, t: t0, d: 3, v: .75 }); for (const at of [6, 10, 14]) for (const n of best) out.push({ n, t: t0 + at, d: 2, v: .6 }); }
      else { const seq = style === 'updown' ? [0, 1, 2, 1] : [0, 1, 2]; out.push({ n: bass, t: t0, d: 16, v: .65 });
        for (let k = 0; k < 8; k++) out.push({ n: best[seq[k % seq.length]] + (style === 'broken' && k % 6 >= 3 ? 12 : 0), t: t0 + k * 2, d: 2, v: k % 4 ? .55 : .68 }); }
    }
    return out.filter(n => n.n >= LO && n.n <= HI);
  }
  // notes that start together (a chord) played one after another over its length, at RATE steps each
  function arpeggiate(notes, rate = 2, dir = 'up') {
    const by = new Map(); for (const n of notes) (by.get(n.t) || by.set(n.t, []).get(n.t)).push(n); const out = [];
    for (const [t, g] of by) { if (g.length < 2) { out.push(...g); continue; }
      const up = g.slice().sort((a2, b2) => a2.n - b2.n), seq = dir === 'down' ? up.slice().reverse() : dir === 'updown' ? up.concat(up.slice(1, -1).reverse()) : up, len = Math.max(...g.map(n => n.d));
      for (let k = 0; k * rate < len; k++) { const n = seq[k % seq.length]; out.push({ n: n.n, t: t + k * rate, d: Math.min(rate, len - k * rate), v: n.v }); } }
    return out.sort((a2, b2) => a2.t - b2.t || a2.n - b2.n);
  }

  // ----- the piano roll -----
  let live = null;
  function stopLive() { if (!live) return; clearInterval(live.timer); live.ac.close(); live = null; }
  // one sound card context for hearing single notes, kept, as a browser allows only a few at once
  let pac = null; const preview = () => { pac ||= new (window.AudioContext || window.webkitAudioContext)(); if (pac.state === 'suspended') pac.resume(); return pac; };
  function hear(M, m, len = .5) { const ac = preview(); synthOf(M)(ac, ac.destination, ac.currentTime + .02, m, len, .8); }
  const esc = x => String(x ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const CW = 18, RH = 13, KW = 46;
  function open(clipId = null) {
    const [, c0] = clipId ? findClip(clipId) : [null, null];
    const sk = S.songKey, skName = sk ? ({ Eb: 'D#', Ab: 'G#', Bb: 'A#' }[sk.tonic] || sk.tonic) : 'C';
    let M = norm(c0?.melody || { bars: 2, inst: 'keys', key: skName, scale: sk?.mode === 'minor' ? 'minor' : 'major', repeat: 4 }), dlen = 2, keep = true, chords = false, playAt = -1;
    const w = document.createElement('div'); w.className = 'modal-wrap';
    const opt = (list, cur) => list.map(([k, v]) => `<option value="${k}"${k === cur ? ' selected' : ''}>${v}</option>`).join('');
    w.innerHTML = `<div class="modal melody"><h3>${c0 ? 'Edit the notes' : 'Write notes'}</h3>
      <div class="mm-top"><button class="btn" data-a="play">Play</button><button class="btn" data-a="rec">Record</button>
        <select class="mfield" data-k="inst"><optgroup label="Riptide's own">${opt(OWN, M.inst)}</optgroup><optgroup label="Real instruments (the server)">${opt(REAL, M.inst)}</optgroup><optgroup label="Yours">${M.inst === 'sample' ? `<option value="sample" selected>${esc(instName(M))}</option>` : ''}<option value="@own">A sound of your own…</option></optgroup>${EXTRA.map(x => x.options?.(M.inst) || '').join('')}</select>
        <label class="mm-f"><input class="mfield" type="number" min="40" max="300" value="${Math.round(S.bpm > 0 ? S.bpm : 120)}" data-k="bpm"> a minute</label>
        <select class="mfield" data-k="key">${NAMES.map(k => `<option${k === M.key ? ' selected' : ''}>${k}</option>`).join('')}</select>
        <select class="mfield" data-k="scale">${Object.keys(SCALES).map(k => `<option${k === M.scale ? ' selected' : ''}>${k}</option>`).join('')}</select>
        <i class="findbreak"></i>
        <label class="mm-f">New notes <select class="mfield" data-k="len">${[[1, 'a sixteenth'], [2, 'an eighth'], [4, 'a beat'], [8, 'two beats'], [16, 'a bar']].map(([k, v]) => `<option value="${k}"${k === dlen ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
        <label class="mm-f"><input type="checkbox" data-k="keep" checked> Keep to the key</label><label class="mm-f"><input type="checkbox" data-k="chords"> Chords</label>
        <select class="mfield" data-k="bars">${[1, 2, 4, 8, 16].map(n => `<option value="${n}"${n === M.bars ? ' selected' : ''}>${n} bar${n > 1 ? 's' : ''}</option>`).join('')}</select>
        <label class="mm-f">For <input class="mfield" type="number" min="1" max="256" value="${M.repeat}" data-k="repeat"> bars</label><button class="btn" data-a="clear">Clear</button>
        <i class="findbreak"></i>
        <select class="mfield" data-k="prog">${Object.entries(PROGS).map(([k, v]) => `<option value="${k}">${k}: ${v}</option>`).join('')}</select>
        <select class="mfield" data-k="style">${opt(STYLES, 'held')}</select><button class="btn" data-a="fill">Fill with chords</button>
        <button class="btn" data-a="arp">Break up the chords</button></div>
      <p class="mm-tip">Play notes on a MIDI keyboard, or on your computer's keys: A W S E D F T G Y H U J K for an octave from C, Z and X to go down or up.</p>
      <div class="mm-wrap"><canvas class="mm-keys"></canvas><div class="mm-h"><canvas class="mm-roll"></canvas></div></div>
      <p class="mm-note"></p>
      <div class="mbtns"><button class="btn primary" data-a="ok">${c0 ? 'Update the clip' : 'Put it on the timeline'}</button><button class="btn" data-a="x">Cancel</button></div></div>`;
    document.body.appendChild(w);
    const keys = w.querySelector('.mm-keys'), roll = w.querySelector('.mm-roll'), wrap = w.querySelector('.mm-wrap'), note = w.querySelector('.mm-note'), dpr = devicePixelRatio || 1, rows = HI - LO + 1, bpm0 = S.bpm;
    const rowY = m => (HI - m) * RH, mAt = y => HI - Math.floor(y / RH);
    function size() { const W = M.bars * 16 * CW, H = rows * RH; for (const [cv2, w2] of [[keys, KW], [roll, W]]) { cv2.width = w2 * dpr; cv2.height = H * dpr; cv2.style.width = w2 + 'px'; cv2.style.height = H + 'px'; } }
    function draw() {
      const W = M.bars * 16 * CW, k = keys.getContext('2d'), r = roll.getContext('2d'); k.setTransform(dpr, 0, 0, dpr, 0, 0); r.setTransform(dpr, 0, 0, dpr, 0, 0);
      for (let m = LO; m <= HI; m++) { const y = rowY(m), blk = BLACK.has(m % 12), ok = inKey(m, M);
        // white keys all the way across, black ones shorter over them, as on a keyboard
        k.fillStyle = '#e9e9ec'; k.fillRect(0, y, KW, RH); if (!BLACK.has((m + 1) % 12) || m % 12 === 4 || m % 12 === 11) { k.fillStyle = '#0004'; k.fillRect(0, y, KW, 1); }
        if (blk) { k.fillStyle = '#1b1b1e'; k.beginPath(); k.roundRect(0, y + 1, KW * .62, RH - 2, [0, 3, 3, 0]); k.fill(); }
        if (m % 12 === 0) { k.fillStyle = '#333'; k.font = '9px Inter, sans-serif'; k.textBaseline = 'middle'; k.fillText(nameOf(m), 4, y + RH / 2 + .5); }
        if (ok && M.scale !== 'chromatic') { k.fillStyle = 'rgba(124,77,255,.55)'; k.fillRect(KW - 4, y + 2, 3, RH - 4); }
        r.fillStyle = !ok ? 'rgba(0,0,0,.28)' : blk ? 'rgba(255,255,255,.035)' : 'rgba(255,255,255,.07)'; r.clearRect(0, y, W, RH); r.fillRect(0, y, W, RH);
        if (m % 12 === 0) { r.fillStyle = 'rgba(255,255,255,.12)'; r.fillRect(0, y + RH - 1, W, 1); } }
      for (let s = 0; s <= M.bars * 16; s++) { r.fillStyle = s % 16 === 0 ? 'rgba(255,255,255,.35)' : s % 4 === 0 ? 'rgba(255,255,255,.16)' : 'rgba(255,255,255,.06)'; r.fillRect(s * CW, 0, 1, rows * RH); }
      for (const x of M.notes) { const y = rowY(x.n); r.globalAlpha = .55 + .45 * x.v; r.fillStyle = '#7c4dff'; r.beginPath(); r.roundRect(x.t * CW + 1, y + 1, x.d * CW - 2, RH - 2, 3); r.fill();
        r.globalAlpha = 1; r.fillStyle = 'rgba(255,255,255,.55)'; r.fillRect((x.t + x.d) * CW - 4, y + 3, 2, RH - 6); }
      if (playAt >= 0) { r.fillStyle = '#fff'; r.fillRect(playAt * CW, 0, 2, rows * RH); }
      note.textContent = `${M.notes.length} note${M.notes.length === 1 ? '' : 's'}, ${(M.repeat * 4 * spb()).toFixed(1)} seconds in all.${real(M) ? ' Play uses a stand-in sound; the real instrument is heard once the notes are on the timeline.' : ''} Alt-click a note to take it out.`;
    }
    size(); draw(); wrap.scrollTop = rowY(76);
    // ----- putting notes in, moving them, lengthening them -----
    let drag = null;
    const at = e => { const b = roll.getBoundingClientRect(); return [(e.clientX - b.left), (e.clientY - b.top)]; };
    const hit = (x, y) => { const m = mAt(y), s = x / CW; return M.notes.find(n => n.n === m && s >= n.t && s < n.t + n.d); };
    roll.addEventListener('contextmenu', e => e.preventDefault());
    roll.addEventListener('pointerdown', e => {
      const [x, y] = at(e), n = hit(x, y); roll.setPointerCapture(e.pointerId);
      if (n && (e.altKey || e.button === 2)) { M.notes = M.notes.filter(q => q !== n); draw(); return; }
      if (e.button !== 0) return;
      if (n) { const edge = x > (n.t + n.d) * CW - 6; drag = { kind: edge ? 'len' : 'move', ns: [n], dx: Math.floor(x / CW) - n.t, n0: n.n }; return; }
      let m = mAt(y), t = Math.floor(x / CW); if (keep) m = snap(m, M); const pitches = chords ? chordOn(m, M) : [m];
      const made = pitches.filter(p => p >= LO && p <= HI).map(p => ({ n: p, t, d: Math.min(dlen, M.bars * 16 - t), v: .8 }));
      M.notes = M.notes.filter(q => !made.some(p => p.n === q.n && q.t < p.t + p.d && p.t < q.t + q.d)).concat(made);
      drag = { kind: 'len', ns: made, start: t, fresh: true }; for (const p of made) hear(M, p.n, .4); draw();
    });
    roll.addEventListener('pointermove', e => { if (!drag) return; const [x, y] = at(e), s = Math.floor(x / CW);
      if (drag.kind === 'len') { for (const n of drag.ns) n.d = Math.max(1, Math.min(M.bars * 16 - n.t, s - n.t + 1)); }
      else { const n = drag.ns[0], t = Math.max(0, Math.min(M.bars * 16 - n.d, s - drag.dx)); let m = Math.max(LO, Math.min(HI, mAt(y))); if (keep) m = snap(m, M);
        if (m !== n.n) hear(M, m, .25); n.t = t; n.n = m; }
      draw(); });
    roll.addEventListener('pointerup', () => { drag = null; });
    keys.addEventListener('pointerdown', e => { const b = keys.getBoundingClientRect(); hear(M, mAt(e.clientY - b.top), .6); });
    // ----- playing it round, and recording what is played over it -----
    const blip = (c, t, hi) => { const o = c.createOscillator(), g = c.createGain(); o.frequency.value = hi ? 1760 : 1320; g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(hi ? .3 : .18, t + .002); g.gain.exponentialRampToValueAtTime(.0001, t + .05); o.connect(g).connect(c.destination); o.start(t); o.stop(t + .06); };
    function loop(rec) {
      const ac = new AudioContext(), out = room(ac, ac.destination, WET[real(M) ? STANDIN[M.inst] : M.inst] ?? .15), count = rec ? 4 : 0, t0 = ac.currentTime + .1 + count * spb();
      for (let i = 0; i < count; i++) blip(ac, ac.currentTime + .1 + i * spb(), i === 0);          // a bar to count in
      live = { ac, out, t0, next: 0, rec, held: new Map() };
      if (rec) { w.querySelector('[data-a=play]').disabled = true; note.textContent = 'Count-in… then play: it goes round until you press Stop.'; midiIn(); }
      else w.querySelector('[data-a=rec]').disabled = true;
      live.timer = setInterval(() => { const L = live; if (!L) return; const n = M.bars * 16, horizon = L.ac.currentTime + .15, syn = synthOf(M);
        for (; ; L.next++) { const s = L.next % n, t = L.t0 + L.next * step(); if (t > horizon) break;
          for (const x of M.notes) if (x.t === s && !x.fresh) syn(L.ac, out, t, x.n, x.d * step(), x.v * M.vol);
          if (L.rec && s % 4 === 0) blip(L.ac, t, s % 16 === 0);
          setTimeout(() => { if (live === L) { playAt = s; draw(); } }, Math.max(0, (t - L.ac.currentTime) * 1000)); } }, 25);
    }
    function stopAll() { if (live?.rec) for (const m of [...live.held.keys()]) up(m); for (const x of M.notes) delete x.fresh; stopLive(); playAt = -1;
      w.querySelector('[data-a=play]').textContent = 'Play'; w.querySelector('[data-a=rec]').textContent = 'Record'; w.querySelectorAll('[data-a=play],[data-a=rec]').forEach(b => b.disabled = false); draw(); }
    // a key pressed: heard at once, and while recording kept from where the loop is, to the nearest sixteenth
    const sounding = new Map();
    function down(m, v = .8) {
      if (m < LO || m > HI || sounding.has(m)) return; const c = live?.ac || preview(), h = synthOf(M)(c, live?.out || c.destination, c.currentTime, m, 30, v * M.vol); sounding.set(m, { h, c });
      if (live?.rec) { const pos = (c.currentTime - live.t0) / step(); if (pos > -.5) live.held.set(m, { pos: Math.max(0, pos), v }); }
    }
    function up(m) {
      const s0 = sounding.get(m); if (s0) { letGo(s0.h, s0.c); sounding.delete(m); }
      const hd = live?.held.get(m); if (!hd) return; live.held.delete(m); const n = M.bars * 16, end = (live.ac.currentTime - live.t0) / step();
      const t = Math.round(hd.pos) % n, d = Math.max(1, Math.min(n - t, Math.round(end - hd.pos)));
      M.notes = M.notes.filter(q => !(q.n === m && q.t < t + d && t < q.t + q.d)).concat({ n: m, t, d, v: Math.round(hd.v * 100) / 100, fresh: true }); draw();
    }
    const KEYS = 'awsedftgyhujkolp;'; let oct = 0;
    async function midiIn() {
      if (!navigator.requestMIDIAccess || w._midi) return; w._midi = true;
      try { const acc = await navigator.requestMIDIAccess({ sysex: false }), on = e => { if (!document.body.contains(w)) return; const [st, a2, b2] = e.data, k = st & 0xf0;
          if (k === 0x90 && b2 > 0) down(a2, b2 / 127); else if (k === 0x80 || k === 0x90) up(a2); };
        for (const i of acc.inputs.values()) i.addEventListener('midimessage', on); w._acc = { acc, on }; } catch {}
    }
    const close = keepTempo => { stopAll(); if (w._acc) for (const i of w._acc.acc.inputs.values()) i.removeEventListener('midimessage', w._acc.on); if (!keepTempo && S.bpm !== bpm0) { if (bpm0 > 0) S.bpm = bpm0; else delete S.bpm; } w.remove(); };
    w.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') return close(false);
      if (e.target.closest('input,select') || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      const i = KEYS.indexOf(e.key.toLowerCase()); if (i >= 0) { e.preventDefault(); down(60 + 12 * oct + i); return; }
      if (e.key === 'z' || e.key === 'x') { oct = Math.max(-2, Math.min(2, oct + (e.key === 'x' ? 1 : -1))); status(`Keys from C${4 + oct}`); } });
    w.addEventListener('keyup', e => { const i = KEYS.indexOf(e.key.toLowerCase()); if (i >= 0) for (const o2 of [-2, -1, 0, 1, 2]) up(60 + 12 * o2 + i); });
    w.tabIndex = -1; w.focus();
    w.addEventListener('change', e => { const k = e.target.dataset.k; if (!k) return; const v = e.target.value;
      const ex = k === 'inst' && EXTRA.find(x => x.command?.(v));
      if (ex) { const sel = e.target; sel.value = M.inst;
        ex.run(v, M, inst => { M.inst = inst; const og = [...sel.querySelectorAll('optgroup')]; for (const g of og.slice(3)) g.remove(); sel.insertAdjacentHTML('beforeend', EXTRA.map(x => x.options?.(M.inst) || '').join('')); sel.value = inst; draw(); hear(M, 60, .6); }); return; }
      if (k === 'inst' && v === '@own') { const sel = e.target; sel.value = M.inst === 'sample' ? 'sample' : M.inst;
        SoundBank.choose(sel, M.sample?.sid, async sid => { try { note.textContent = 'Listening for the note it was recorded at…'; const root = await SoundBank.rootOf(sid); await SoundBank.load([sid]);
          M.inst = 'sample'; M.sample = { sid, root }; let o2 = sel.querySelector('option[value=sample]'); if (!o2) { o2 = document.createElement('option'); o2.value = 'sample'; sel.querySelector('option[value="@own"]').before(o2); }
          o2.textContent = instName(M); sel.value = 'sample'; draw(); hear(M, root, .6); } catch (err) { note.textContent = err.message; } }); return; }
      if (k === 'inst') M.inst = v; else if (k === 'key') M.key = v; else if (k === 'scale') M.scale = v; else if (k === 'len') dlen = +v;
      else if (k === 'keep') keep = e.target.checked; else if (k === 'chords') chords = e.target.checked;
      else if (k === 'bpm') { if (+v >= 40 && +v <= 300) S.bpm = +v; }
      else if (k === 'repeat') M.repeat = Math.max(M.bars, Math.min(256, Math.round(+v || M.bars)));
      else if (k === 'bars') { const b = +v; if (b > M.bars) { const add = []; for (let r = 1; r < b / M.bars; r++) for (const n of M.notes) add.push({ ...n, t: n.t + r * M.bars * 16 }); M.notes.push(...add); }
        M = norm({ ...M, bars: b, repeat: Math.max(M.repeat, b) }); w.querySelector('[data-k=repeat]').value = M.repeat; size(); }
      draw(); });
    w.addEventListener('click', e => { const a = e.target.closest('button')?.dataset.a; if (!a && e.target === w) return close(false); if (!a) return;
      if (a === 'x') return close(false);
      if (a === 'clear') { M.notes = []; draw(); return; }
      if (a === 'fill') { try { M.notes = chordsFor(M, w.querySelector('[data-k=prog]').value, w.querySelector('[data-k=style]').value); } catch (err) { note.textContent = err.message; return; } draw(); return; }
      if (a === 'arp') { M.notes = arpeggiate(M.notes, Math.max(1, dlen), 'up'); draw(); return; }
      if (a === 'play' || a === 'rec') { if (live) { stopAll(); return; }
        const go = () => { loop(a === 'rec'); e.target.textContent = 'Stop'; };
        if (M.inst === 'sample') SoundBank.load([M.sample.sid]).then(go).catch(err => { note.textContent = err.message; }); else go(); return; }
      if (a === 'ok') { stopAll(); e.target.disabled = true; note.textContent = real(M) ? 'Playing the notes on real instruments (the first time fetches the recordings)…' : 'Making the sound…';
        put(M, clipId).then(c => { close(true); status(`${S.sounds[c.sound].name}: ${c.melody.notes.length} notes, ${c.melody.repeat} bars at ${Math.round(S.bpm || 120)} a minute`); })
          .catch(err => { e.target.disabled = false; note.textContent = err.message; }); }
    });
  }
  document.head.append(Object.assign(document.createElement('style'), { textContent:
    `.melody{width:min(1040px,calc(100vw - 40px))}.mm-top{display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin:14px 0}.mm-top .mfield{margin:0;height:28px;width:auto}.mm-top input.mfield{width:64px}
     .mm-f{display:flex;align-items:center;gap:6px;color:var(--dim);font-size:12px}.mm-f input[type=checkbox]{accent-color:var(--accent)}
     .mm-wrap{display:flex;align-items:flex-start;height:min(380px,48vh);overflow-y:auto;overflow-x:hidden;border:1px solid var(--line-2);border-radius:8px;background:#16161a}
     .mm-keys{flex:none;cursor:pointer}.mm-h{flex:1;min-width:0;overflow-x:auto;overflow-y:hidden}.mm-roll{display:block;cursor:crosshair;touch-action:none}
     .mm-note{margin:12px 0 14px;color:var(--dim);font-size:12px}.mm-tip{margin:0 0 12px;color:var(--dim);font-size:12px}.melody .mbtns{justify-content:flex-start;gap:8px}` }));
  COMMANDS.push({ group: 'Sound', label: 'Write notes…', keys: [], run: () => open() });
  (window.CLIP_MENU ||= []).push((T, c) => c.melody ? [{ label: 'Edit the notes…', act: () => open(c.id) }] : []);
  LIVE.ops.write_notes = async a => {
    a ||= {}; if (a.bpm != null) { const v = +a.bpm; if (!(v >= 40 && v <= 300)) throw new Error('bpm is 40 to 300'); S.bpm = v; }
    if (a.instrument && a.instrument !== 'sample' && ![...OWN, ...REAL].some(([k]) => k === a.instrument)) { const r = EXTRA.map(x => x.resolve?.(a.instrument)).find(Boolean);
      if (!r) throw new Error(`instrument is one of ${[...OWN, ...REAL].map(([k]) => k).join(', ')}, the name of one of the project's synths (make_synth), or sample with a sound`); a = { ...a, instrument: r }; }
    let sample = null; if (a.instrument === 'sample' || a.sound) { const sid = SoundBank.find(a.sound); if (!sid) throw new Error('sample needs sound: a sound of the project, by name or id');
      sample = { sid, root: a.root != null ? midiOf(a.root) : await SoundBank.rootOf(sid) }; }
    if (a.key && !NAMES.includes(a.key)) throw new Error(`key is one of ${NAMES.join(' ')}`); if (a.scale && !SCALES[a.scale]) throw new Error(`scale is one of ${Object.keys(SCALES).join(', ')}`);
    let notes = (a.notes || []).flatMap(n => (Array.isArray(n.note) ? n.note : [n.note]).map(p => ({ n: midiOf(p), t: Math.round((+n.at || 0) * 4), d: Math.max(1, Math.round((+n.length || 1) * 4)), v: n.velocity ?? .8 })));
    if (a.chords) { const ch = typeof a.chords === 'string' ? { progression: a.chords } : a.chords, prog = Object.keys(PROGS).find(k => k.toLowerCase() === String(ch.progression || '').toLowerCase()) || ch.progression;
      if (ch.style && !STYLES.some(([k]) => k === ch.style)) throw new Error(`chord style is one of ${STYLES.map(([k]) => k).join(', ')}`);
      const steps = (PROGS[prog] || String(prog || '')).trim().split(/\s+/).length; notes = notes.concat(chordsFor(norm({ key: a.key || 'C', scale: a.scale || 'major', bars: a.bars || [1, 2, 4, 8, 16].find(b2 => b2 >= steps) || 16 }), prog, ch.style || 'held')); }
    if (a.arpeggiate) { const ar = typeof a.arpeggiate === 'object' ? a.arpeggiate : {}; notes = arpeggiate(notes, Math.max(1, Math.round((+ar.every || .5) * 4)), ar.direction || 'up'); }
    if (!notes.length) throw new Error('notes is a list of {note: "C4" (or a list for a chord), at: beat, length: beats, velocity: 0 to 1}, or give chords');
    const last = Math.max(...notes.map(n => n.t + n.d)), bars = a.bars || [1, 2, 4, 8, 16].find(b => b * 16 >= last) || 16;
    const M = { bars, inst: sample ? 'sample' : a.instrument || 'keys', sample, key: a.key || 'C', scale: a.scale || 'major', notes, repeat: a.repeat_bars || bars, vol: a.volume };
    const c = await put(M, a.clip || null, a.at ?? time);
    return { ok: true, clip: c.id, track: tracks().find(T => T.clips.includes(c))?.name, start: c.start, seconds: +c.len.toFixed(3), notes: c.melody.notes.length, bars: c.melody.repeat, bpm: S.bpm || 120, ...(c.melody.sample ? { sound_root: nameOf(c.melody.sample.root) } : {}) };
  };
  return { open, put, norm, score, midiOf, nameOf, snap, chordOn, chordsFor, arpeggiate, PROGS };
})();
