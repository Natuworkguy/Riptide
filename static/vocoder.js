// A vocoder: a voice made to sing through an instrument, the robot voice of electronic music. Right-click a sound clip
// of speech or singing, Vocoder…, and pick what it sings with: one note (a robot), a chord in the song's key, the
// notes of a piano roll clip in the project, or a whisper (noise). The voice's spectrum shape, band by band and moment
// by moment, is laid over that sound, so its words come out on the instrument's pitch; the voice's own hiss above
// 4 kHz is mixed back in so the consonants stay clear. The result is a new sound in Media in the clip's place, one
// step to undo. Agents use vocoder.
const Vocoder = (() => {
  const N = 1024, HOP = 256, NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const FLAT = { Db: 'C#', Eb: 'D#', Gb: 'F#', Ab: 'G#', Bb: 'A#' };
  const hz = m => 440 * 2 ** ((m - 69) / 12);
  // a note name like A2 or Eb3 as a MIDI number
  function midiOf(s) { const m = /^([A-Ga-g])([#b]?)(-?\d)$/.exec(String(s || '').trim()); if (!m) return null; let n = m[1].toUpperCase() + m[2]; n = FLAT[n] || n; const i = NAMES.indexOf(n); return i < 0 ? null : 12 * (+m[3] + 1) + i; }
  // a chord name like Am, C, F#m7 as MIDI notes round the third octave
  function chordOf(s) {
    const m = /^([A-Ga-g])([#b]?)(m(?!aj)|min)?(7|maj7)?$/.exec(String(s || '').trim()); if (!m) return null; let n = m[1].toUpperCase() + m[2]; n = FLAT[n] || n;
    const r = 48 + NAMES.indexOf(n), minor = !!m[3], out = [r, r + (minor ? 3 : 4), r + 7, r + 12]; if (m[4] === '7') out.push(r + 10); if (m[4] === 'maj7') out.push(r + 11); return out;
  }
  function fft(re, im) {
    const n = re.length; for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
    for (let len = 2; len <= n; len <<= 1) { const a = -2 * Math.PI / len, wr = Math.cos(a), wi = Math.sin(a);
      for (let i = 0; i < n; i += len) { let cr = 1, ci = 0; for (let j = 0; j < len / 2; j++) { const k = i + j, l = k + len / 2, tr = re[l] * cr - im[l] * ci, ti = re[l] * ci + im[l] * cr;
        re[l] = re[k] - tr; im[l] = im[k] - ti; re[k] += tr; im[k] += ti; const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t; } } }
  }
  // a sawtooth without the harsh aliasing of a plain one (each jump smoothed), with its pitch able to change
  function saws(len, sr, notesAt, detune = [0]) {
    const out = new Float32Array(len), ph = new Map();
    for (let i = 0; i < len; i++) { const ns = notesAt(i / sr); let s = 0;
      for (const m of ns) for (const d of detune) { const key = m * 100 + d, f = hz(m + d / 100), dt = f / sr; let p = ph.get(key) ?? Math.random(); p += dt; if (p >= 1) p -= 1; ph.set(key, p);
        let v = 2 * p - 1; if (p < dt) { const t = p / dt; v -= t + t - t * t - 1; } else if (p > 1 - dt) { const t = (p - 1) / dt; v -= t * t + t + t + 1; } s += v; }
      out[i] = ns.length ? s / Math.sqrt(ns.length * detune.length) * .5 : 0; }
    return out;
  }
  // the bands the voice's shape is measured in: 36 from 80 Hz to 12 kHz, evenly spaced on a log scale
  function bandsFor(sr, nb = 36) { const lo = Math.log(80), hi = Math.log(Math.min(12000, sr * .45)), c = Array.from({ length: nb }, (_, i) => Math.exp(lo + (hi - lo) * i / (nb - 1)) / sr * N); return c; }
  // a spectrum's shape: the average level in each band, laid back over every bin by straight lines between bands
  function shapeOf(mag, cen) {
    const nb = cen.length, lev = new Float32Array(nb), half = N / 2;
    for (let b = 0; b < nb; b++) { const a = Math.max(1, Math.floor(b ? (cen[b - 1] + cen[b]) / 2 : cen[0] * .7)), z = Math.min(half, Math.ceil(b < nb - 1 ? (cen[b] + cen[b + 1]) / 2 : cen[b] * 1.3)); let s = 0, n = 0; for (let k = a; k <= z; k++) { s += mag[k] * mag[k]; n++; } lev[b] = Math.sqrt(s / Math.max(1, n)); }
    const out = new Float32Array(half + 1);
    for (let k = 0; k <= half; k++) { if (k <= cen[0]) { out[k] = lev[0]; continue; } if (k >= cen[nb - 1]) { out[k] = lev[nb - 1]; continue; }
      let b = 0; while (cen[b + 1] < k) b++; const f = (k - cen[b]) / (cen[b + 1] - cen[b]); out[k] = lev[b] * (1 - f) + lev[b + 1] * f; }
    return out;
  }
  // the voice M's shape laid on the carrier C (both mono, the same length); the result as loud as the voice
  function vocode(M, C, sr, o = {}) {
    const len = M.length, out = new Float32Array(len + N), win = Float32Array.from({ length: N }, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / N)), cen = bandsFor(sr, o.bands || 36);
    const half = N / 2, sib = Math.round(4000 / sr * N), keep = Math.max(0, Math.min(1, o.consonants ?? .6)), prev = new Float32Array(half + 1), norm = new Float32Array(len + N);
    const rm = new Float32Array(N), im = new Float32Array(N), rc = new Float32Array(N), ic = new Float32Array(N), mm = new Float32Array(half + 1), mc = new Float32Array(half + 1);
    for (let s = -N + HOP; s < len; s += HOP) {
      for (let i = 0; i < N; i++) { const j = s + i, w = win[i]; rm[i] = j >= 0 && j < len ? M[j] * w : 0; im[i] = 0; rc[i] = j >= 0 && j < len ? C[j] * w : 0; ic[i] = 0; }
      fft(rm, im); fft(rc, ic);
      for (let k = 0; k <= half; k++) { mm[k] = Math.hypot(rm[k], im[k]); mc[k] = Math.hypot(rc[k], ic[k]); }
      const em = shapeOf(mm, cen), ec = shapeOf(mc, cen);
      for (let k = 0; k <= half; k++) {
        // the voice's shape eased over a few hops, so the bands don't flutter
        const e = Math.max(em[k], prev[k] * .6); prev[k] = e; const g = e / (ec[k] + 1e-6);
        let ar = rc[k] * g, ai = ic[k] * g;
        if (k >= sib) { ar += rm[k] * keep; ai += im[k] * keep; }
        rc[k] = ar; ic[k] = ai; if (k > 0 && k < half) { rc[N - k] = ar; ic[N - k] = -ai; }
      }
      // back to sound: the inverse transform by the forward one on the conjugate
      for (let i = 0; i < N; i++) ic[i] = -ic[i]; fft(rc, ic);
      for (let i = 0; i < N; i++) { const j = s + i; if (j < 0) continue; out[j] += rc[i] / N * win[i]; norm[j] += win[i] * win[i]; }
    }
    const y = new Float32Array(len); for (let i = 0; i < len; i++) y[i] = norm[i] > 1e-3 ? out[i] / norm[i] : 0;
    // as loud as the voice was, and never clipping
    let a = 0, b = 0, pk = 0; for (let i = 0; i < len; i++) { a += M[i] * M[i]; b += y[i] * y[i]; } const k = b > 0 ? Math.sqrt(a / b) : 1; for (let i = 0; i < len; i++) { y[i] *= k; pk = Math.max(pk, Math.abs(y[i])); }
    if (pk > .98) for (let i = 0; i < len; i++) y[i] *= .98 / pk;
    const mix = Math.max(0, Math.min(1, o.mix ?? 1)); if (mix < 1) for (let i = 0; i < len; i++) y[i] = y[i] * mix + M[i] * (1 - mix);
    return y;
  }
  // the notes of a piano roll clip sounding at each moment of the project
  function notesOfClips(skip) {
    const out = []; for (const T of tracks()) for (const c of T.clips) { if (c === skip || !c.melody || T.muted) continue;
      const sc = Melody.score(Melody.norm(c.melody)), spb = 60 / sc.bpm;
      for (const n of sc.notes) { const a = c.start + n.t * spb - (c.in || 0), b = a + n.d * spb; if (b > c.start && a < c.start + c.len) out.push([a, b, n.n]); } }
    return out;
  }
  const KINDS = [['robot', 'One note (a robot)'], ['chord', 'A chord'], ['notes', 'The notes of a piano roll clip'], ['whisper', 'A whisper']];
  async function apply(c, o = {}) {
    const [T] = findClip(c.id); if (!T) throw new Error('No such sound clip');
    const kind = o.kind || 'robot'; if (!KINDS.some(([k]) => k === kind)) throw new Error(`kind is ${KINDS.map(k => k[0]).join(', ')}`);
    const buf = await soundOfClip(c), sr = buf.sampleRate, a = Math.floor(c.in * sr), len = Math.min(buf.length - a, Math.ceil(c.len * sr)); if (len < N) throw new Error('That clip is too short');
    const M = new Float32Array(len); for (let ch = 0; ch < buf.numberOfChannels; ch++) { const d = buf.getChannelData(ch); for (let i = 0; i < len; i++) M[i] += d[a + i] / buf.numberOfChannels; }
    let C;
    if (kind === 'whisper') { C = new Float32Array(len); let s = 12345; for (let i = 0; i < len; i++) { s = (s * 16807) % 2147483647; C[i] = s / 2147483647 * 2 - 1; } }
    else if (kind === 'robot') { const m = o.note != null ? (typeof o.note === 'number' ? o.note : midiOf(o.note)) : 48; if (m == null) throw new Error('note is a name like A2 or C3'); C = saws(len, sr, () => [m], [0, 7]); }
    else if (kind === 'chord') {
      let ch = o.chord ? chordOf(o.chord) : null; if (o.chord && !ch) throw new Error('chord is a name like Am, C, F#m or G7');
      if (!ch) { const k = S.songKey; ch = chordOf(k ? `${k.tonic || 'C'}${k.mode === 'minor' ? 'm' : ''}` : 'Cm') || chordOf('Cm'); }
      C = saws(len, sr, () => ch, [-8, 0, 8]);
    } else {
      const ns = notesOfClips(c); if (!ns.length) throw new Error('There is no piano roll clip in the project to sing with');
      const t0 = c.start; C = saws(len, sr, t => { const at = t0 + t; return ns.filter(([x, y]) => at >= x && at < y).map(n => n[2]); }, [0, 6]);
    }
    const y = vocode(M, C, sr, { mix: o.mix, consonants: o.consonants });
    const out = new AudioBuffer({ length: len, numberOfChannels: 1, sampleRate: sr }); out.copyToChannel(y, 0);
    const url = await new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(wavBlob(out)); });
    const sid = newId('s'), base = (S.sounds?.[c.sound]?.name || 'Voice').replace(/\.[^.]+$/, ''), label = { robot: 'robot', chord: 'chord', notes: 'notes', whisper: 'whisper' }[kind];
    commit(); const h0 = hi;
    (S.sounds ||= {})[sid] = { name: `${base} (vocoder, ${label})`, dur: len / sr }; SND[sid] = url;
    Object.assign(c, { sound: sid, in: 0, len: Math.round(len / sr * 1000) / 1000 }); delete c.fix; delete c.tune; delete c.derev; delete c.spec; delete c.vk; delete c.beat; delete c.melody;
    syncAudio(true); refresh();
    if (hi > h0 + 1) { hist.splice(h0 + 1, hi - h0 - 1); hi = h0 + 1; updateHistoryButtons(); }
    return { kind, sound: sid, seconds: Math.round(len / sr * 1000) / 1000 };
  }
  // one question: a note (C3) for a robot, a chord (Am), notes (the piano roll), or whisper
  async function open(c) {
    const k = S.songKey, guess = k ? `${k.tonic}${k.mode === 'minor' ? 'm' : ''}` : 'C3';
    const v = await UI.prompt('Sing it with: a note like C3 (a robot), a chord like Am, "notes" for the piano roll clip in the project, or "whisper"', guess, 'Make it'); if (v == null) return;
    const w = String(v).trim(), o = /^whisper$/i.test(w) ? { kind: 'whisper' } : /^notes?$/i.test(w) ? { kind: 'notes' } : midiOf(w) != null ? { kind: 'robot', note: w } : chordOf(w) ? { kind: 'chord', chord: w } : null;
    if (!o) return status('Give a note like C3, a chord like Am, notes or whisper');
    status('Making the vocoder…'); try { const r = await apply(c, o); status(`The voice now sings through ${KINDS.find(q => q[0] === r.kind)[1].toLowerCase()}`); } catch (e) { status(e.message); }
  }
  (window.CLIP_MENU ||= []).push((T, c) => c.melody ? [] : [{ label: 'Vocoder…', act: () => open(c) }]);
  LIVE.ops.vocoder = async a => {
    const [, c] = findClip(a?.clip); if (!c) throw new Error(`No sound clip ${JSON.stringify(a?.clip)}`);
    const r = await apply(c, { kind: a.kind, note: a.note, chord: a.chord, mix: a.mix, consonants: a.consonants }); return { ok: true, clip: c.id, ...r };
  };
  return { vocode, saws, midiOf, chordOf, apply };
})();
