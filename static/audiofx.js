// Cleaning up sound, on an audio track or on a video clip's own sound: noise reduction that learns the noise from the
// recording's quiet moments, hum removal (50 or 60 Hz and its harmonics), a low cut, a four-band EQ with presets, level
// (a compressor that evens loud and quiet words out), de-essing and gain, and colour and movement: drive, lo-fi,
// chorus, flanger, phaser and stereo width. "Clean up voice" sets all of it from the
// recording itself. Loudness is measured the broadcast way (LUFS: K-weighted and gated), a track can be matched to a
// loudness, and the export brings the whole mix to the loudness a platform plays at, with a limiter so it never clips.
// The preview plays through the same chain as the export. Settings live on the track (T.fx) or the video layer
// (L.afx); the mix's loudness on S.mix.
const AudioFX = (() => {
  document.head.append(Object.assign(document.createElement('style'), { textContent: `
#props .row.afx{min-width:0}
#props .grid .row.afx label{width:auto;max-width:none;flex:1 1 auto;min-width:0;padding-right:4px}
#props .row.afx input{flex:0 0 36px;width:36px;padding-right:3px}
#props .row.afx .unit{flex:none;width:20px;padding-right:5px}
#props .row.wide.afx label{flex:none;width:64px}
#props .row.afx .seg{flex:1;margin-right:3px}
#props .row.afx .seg button{flex:1;padding:0 6px}
#props .row.afx .selectbtn{flex:1;min-width:0}
#props .afxeqwrap{grid-column:1/-1;background:var(--field);border-radius:var(--r);padding:4px;margin:2px 0}
#props canvas.afxeq{display:block;width:100%;height:70px}
#props .afxnote{grid-column:1/-1;color:var(--dim);font-size:11px;margin:4px 0 6px;line-height:1.45}
#props .afxname{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#props .btnrow.afxbtns{flex-wrap:wrap;row-gap:4px}
#props .btnrow.afxbtns .tb{flex:1 1 auto}
` }));
  const DEF = { nr: 0, hum: 0, lowcut: 0, low: 0, mid: 0, midF: 1000, pres: 0, high: 0, level: 0, deess: 0, gain: 0, verb: 0, verbSize: 40, echo: 0, echoMs: 350, echoFb: 35, pitch: 0, gate: 0, gateRange: 30, drive: 0, crush: 0, chorus: 0, flanger: 0, phaser: 0, phaserRate: .5, width: 100 };
  const FIELDS = Object.keys(DEF);
  const LIMITS = { drive: [0, 100], crush: [0, 100], chorus: [0, 100], flanger: [0, 100], phaser: [0, 100], phaserRate: [.05, 8], width: [0, 200], gate: [-80, 0], gateRange: [6, 80], pitch: [-12, 12], verb: [0, 100], verbSize: [0, 100], echo: [0, 100], echoMs: [20, 2000], echoFb: [0, 90], nr: [0, 100], hum: [0, 60], lowcut: [0, 500], low: [-18, 18], mid: [-18, 18], midF: [150, 6000], pres: [-18, 18], high: [-18, 18], level: [0, 100], deess: [0, 100], gain: [-30, 30] };
  const LABELS = { drive: 'Drive', crush: 'Lo-fi', chorus: 'Chorus', flanger: 'Flanger', phaser: 'Phaser', phaserRate: 'Sweep', width: 'Width', gate: 'Gate below', gateRange: 'Gate depth', pitch: 'Pitch', verb: 'Reverb', verbSize: 'Room', echo: 'Echo', echoMs: 'Echo every', echoFb: 'Repeats', nr: 'Noise', hum: 'Hum', lowcut: 'Low cut', low: 'Low', mid: 'Mid', midF: 'Mid at', pres: 'Presence', high: 'High', level: 'Level', deess: 'De-ess', gain: 'Gain' };
  const TIPS = { drive: 'Overdrive: pushed into a warm, then gritty, then fuzzy distortion, as a valve amp or a pedal does', crush: 'Lo-fi: fewer bits and a lower sample rate, from an old sampler to a toy',
    chorus: 'Chorus: copies slightly late and slightly out of tune, spread left and right, so one voice or guitar sounds like several', flanger: 'Flanger: a very short sweeping echo, the jet-plane whoosh',
    phaser: 'Phaser: notches swept up and down the sound, the swirl of a phase pedal', phaserRate: 'How many times a second the phaser sweeps up and down', width: 'Stereo width: 0 is mono, 100 as it was, up to 200 wider than it was',
    gate: 'A noise gate: quieter than this (dB) and it is turned down, so the room, breaths and the other mic go quiet between words. 0 is off; −45 to −35 suits a close voice', gateRange: 'How far down it goes while the gate is shut: 20 dB keeps a little room, 60 dB is near silence', pitch: 'Higher or lower without changing the speed, in semitones: 12 is an octave. Big moves sound like a cartoon or a monster', verb: 'How much of the room it sounds in: the sound with its reflections, mixed in', verbSize: 'How big the room is: a small booth at 0, a hall at 70, a cathedral at 100',
    echo: 'How loud the echoes are, mixed in', echoMs: 'The time between echoes: 100 to 200 ms is a slap off a wall, 300 to 600 ms a canyon', echoFb: 'How much of each echo comes back again: more makes a longer trail', nr: 'Noise reduction: how much of the steady background (hiss, fans, air, room tone) to take away',
    lowcut: 'Cuts the rumble below this: handling noise, traffic, wind. 80 to 100 Hz suits most voices', low: 'Body, at 120 Hz and below',
    mid: 'Boxiness or honk, around Mid at', midF: 'Where Mid works: 250 to 500 Hz for a boxy room, 1 to 2 kHz for honk', pres: 'Clarity and closeness, at 4 kHz',
    high: 'Air and sparkle, at 9 kHz and up', level: 'Evens out loud and quiet words, like a compressor', deess: 'Softens harsh s and sh sounds', gain: 'Louder or quieter, after the rest' };
  const UNITS = { drive: '%', crush: '%', chorus: '%', flanger: '%', phaser: '%', phaserRate: 'Hz', width: '%', gate: 'dB', gateRange: 'dB', pitch: 'st', verb: '%', verbSize: '%', echo: '%', echoMs: 'ms', echoFb: '%', nr: '%', lowcut: 'Hz', low: 'dB', mid: 'dB', midF: 'Hz', pres: 'dB', high: 'dB', level: '%', deess: '%', gain: 'dB' };
  const STEPS = { drive: 1, crush: 1, chorus: 1, flanger: 1, phaser: 1, phaserRate: .05, width: 1, gate: 1, gateRange: 1, pitch: .5, verb: 1, verbSize: 1, echo: 1, echoMs: 10, echoFb: 1, nr: 1, lowcut: 5, low: .5, mid: .5, midF: 10, pres: .5, high: .5, level: 1, deess: 1, gain: .5 };
  const EQS = [
    ['flat', 'Flat', { lowcut: 0, low: 0, mid: 0, midF: 1000, pres: 0, high: 0 }],
    ['voice', 'Voice: clear and close', { lowcut: 90, low: 1, mid: -2.5, midF: 350, pres: 3, high: 2 }],
    ['warm', 'Voice: warm', { lowcut: 70, low: 3, mid: -1.5, midF: 500, pres: 1, high: -1 }],
    ['boxy', 'Voice in a small room', { lowcut: 100, low: -1, mid: -5, midF: 300, pres: 2, high: 1.5 }],
    ['bright', 'Bright', { lowcut: 60, low: 0, mid: 0, midF: 1000, pres: 2, high: 4 }],
    ['bed', 'Music under a voice', { lowcut: 40, low: 0, mid: -4, midF: 2500, pres: -3, high: 0 }],
    ['phone', 'On the phone', { lowcut: 400, low: -12, mid: 5, midF: 1600, pres: 2, high: -18 }],
    ['radio', 'Old radio', { lowcut: 500, low: -12, mid: 7, midF: 1100, pres: 0, high: -18 }],
  ];
  const TARGETS = [[-18, 'A voice', 'A voice (−18 LUFS)'], [-16, 'Music on its own', 'Music on its own (−16 LUFS)'], [-28, 'Music under a voice', 'Music under a voice (−28 LUFS)'], [-22, 'Sound effects', 'Sound effects (−22 LUFS)']];
  const MIX = [[null, 'Off: as mixed'], [-14, 'Online video (−14 LUFS)'], [-16, 'Podcast (−16 LUFS)'], [-23, 'Broadcast (−23 LUFS)'], [-18, 'Quieter (−18 LUFS)']];
  const CEIL = Math.pow(10, -1.5 / 20);                 // the limiter's ceiling: −1.5 dB, so the peaks between samples stay under −1
  const clampF = (k, v) => { const [a, b] = LIMITS[k]; v = +v; return !isFinite(v) ? DEF[k] : Math.max(a, Math.min(b, v)); };
  const norm = f => { const o = { ...DEF }; if (f) for (const k of FIELDS) if (f[k] != null) o[k] = k === 'hum' ? (+f[k] === 50 || +f[k] === 60 ? +f[k] : 0) : clampF(k, f[k]); return o; };
  const SHAPE = new Set(['midF', 'verbSize', 'echoMs', 'echoFb', 'gateRange', 'phaserRate', 'width']);           // settings that only say how, not how much
  const on = f => !!f && (FIELDS.some(k => !SHAPE.has(k) && +f[k]) || (f.width != null && Math.abs(+f.width - 100) > .5));
  const cleans = f => !!f && (+f.nr > 0 || +f.deess > 0 || +f.gate < 0);
  const db = v => v > 0 ? 20 * Math.log10(v) : -Infinity;
  const r1 = v => Math.round(v * 10) / 10;
  const sgn = v => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(r1(v));
  const lu = v => (r1(v) < 0 ? '−' : '') + Math.abs(r1(v));

  // ---------- the cleaner: noise reduction and de-essing on short overlapping slices of the sound ----------
  // Written once and used twice: in an audio worklet while the preview plays, and as plain code for the export. It
  // works on slices of 1024 samples, 256 apart, so what comes out is 1024 samples behind what went in.
  function cleanerCode() {
    const N = 1024, HOP = 256, BINS = N / 2 + 1, BITS = 10;
    const win = new Float64Array(N), rev = new Uint16Array(N), cs = new Float64Array(N / 2), sn = new Float64Array(N / 2);
    for (let i = 0; i < N; i++) { win[i] = .5 - .5 * Math.cos(2 * Math.PI * i / N); let r = 0; for (let b = 0; b < BITS; b++) r |= ((i >> b) & 1) << (BITS - 1 - b); rev[i] = r; }
    for (let i = 0; i < N / 2; i++) { cs[i] = Math.cos(2 * Math.PI * i / N); sn[i] = Math.sin(2 * Math.PI * i / N); }
    function fft(re, im, inv) {
      for (let i = 0; i < N; i++) { const j = rev[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
      for (let size = 2; size <= N; size <<= 1) {
        const half = size >> 1, step = N / size;
        for (let i = 0; i < N; i += size) for (let j = 0, k = 0; j < half; j++, k += step) {
          const c = cs[k], s = inv ? sn[k] : -sn[k], a = i + j, b = a + half, tr = re[b] * c - im[b] * s, ti = re[b] * s + im[b] * c;
          re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
        }
      }
    }
    // The noise's own spectrum: the average power of the quietest tenth of the slices (digital silence left out), and
    // how loud the quiet and the loud parts are.
    function profile(chs, sr) {
      const len = chs[0].length; if (len < N * 8) return null;
      const frames = Math.floor((len - N) / HOP) + 1, step = Math.max(1, Math.floor(frames / 6000)), E = [];
      for (let f = 0; f < frames; f += step) { const o = f * HOP; let e = 0; for (const c of chs) for (let j = 0; j < N; j += 2) e += c[o + j] * c[o + j]; e /= chs.length * N / 2; if (e > 1e-12) E.push([e, o]); }
      if (E.length < 16) return null;
      E.sort((a, b) => a[0] - b[0]);
      const take = Math.max(8, Math.floor(E.length * .1)), out = new Float64Array(BINS), re = new Float64Array(N), im = new Float64Array(N);
      for (let i = 0; i < take; i++) for (const c of chs) {
        const o = E[i][1]; for (let j = 0; j < N; j++) { re[j] = c[o + j] * win[j]; im[j] = 0; }
        fft(re, im, false); for (let k = 0; k < BINS; k++) out[k] += (re[k] * re[k] + im[k] * im[k]) / (take * chs.length);
      }
      const mean = a => a.reduce((s, x) => s + x[0], 0) / a.length;
      return { profile: out, psr: sr, quiet: 10 * Math.log10(mean(E.slice(0, take))), loud: 10 * Math.log10(mean(E.slice(Math.floor(E.length * .8)))) };
    }
    class Cleaner {
      constructor(sr, o = {}) {
        this.sr = sr; this.ib = new Float64Array(N); this.acc = new Float64Array(N); this.ob = new Float64Array(HOP); this.fill = 0;
        this.re = new Float64Array(N); this.im = new Float64Array(N); this.P = new Float64Array(BINS); this.G = new Float64Array(BINS);
        this.gp = new Float64Array(BINS).fill(1); this.gam = new Float64Array(BINS).fill(1); this.dg = 1;
        this.ps = new Float64Array(BINS); this.sub = new Float64Array(BINS).fill(Infinity); this.mins = []; this.nf = 0; this.noise = null; this.prof = null;
        this.gt = 0; this.gr = 30; this.gdb = 0; this.gopen = false; this.ghold = 0;
        this.set(o);
      }
      set(o) {
        if (o.nr != null) this.nr = Math.max(0, Math.min(1, +o.nr / 100 || 0));
        if (o.deess != null) this.de = Math.max(0, Math.min(1, +o.deess / 100 || 0));
        if (o.gate != null) this.gt = Math.max(-80, Math.min(0, +o.gate || 0));
        if (o.gateRange != null) this.gr = Math.max(6, Math.min(80, +o.gateRange || 30));
        if (o.profile) {                                   // the profile's slices, read at this sample rate
          const p = o.profile, k2 = (o.psr || this.sr) ? this.sr / (o.psr || this.sr) : 1, q = new Float64Array(BINS);
          for (let k = 0; k < BINS; k++) { const x = Math.min(BINS - 1, k * k2), i = Math.floor(x), t = x - i; q[k] = p[i] * (1 - t) + (p[Math.min(BINS - 1, i + 1)] || p[i]) * t; }
          this.prof = q;
        }
      }
      process(x, y) {
        const n = x.length; let i = 0;
        while (i < n) {
          const take = Math.min(n - i, HOP - this.fill), at = N - HOP + this.fill;
          for (let j = 0; j < take; j++) { this.ib[at + j] = x[i + j]; y[i + j] = this.ob[this.fill + j]; }
          this.fill += take; i += take;
          if (this.fill === HOP) { this.frame(); this.ib.copyWithin(0, HOP); this.fill = 0; }
        }
      }
      // with no profile: the smallest smoothed power over the last second and a half, raised by what that underestimates
      track(P) {
        if (this.prof) return this.prof;
        this.nf++;
        for (let k = 0; k < BINS; k++) { const v = this.nf === 1 ? P[k] : .85 * this.ps[k] + .15 * P[k]; this.ps[k] = v; if (v < this.sub[k]) this.sub[k] = v; }
        const V = Math.max(4, Math.round(.25 * this.sr / HOP));
        if (this.nf === 1 || this.nf % V === 0) {
          this.mins.push(this.sub.slice()); if (this.mins.length > 6) this.mins.shift(); this.sub.fill(Infinity);
          const nz = this.noise ||= new Float64Array(BINS);
          for (let k = 0; k < BINS; k++) { let m = Infinity; for (const s of this.mins) if (s[k] < m) m = s[k]; nz[k] = m * 2.2; }
        }
        return this.noise;
      }
      frame() {
        const { re, im, P, G, ib, acc, ob } = this;
        if (!(this.nr > 0 || this.de > 0 || this.gt < 0)) { for (let j = 0; j < HOP; j++) ob[j] = ib[j]; acc.fill(0); return; }
        for (let j = 0; j < N; j++) { re[j] = ib[j] * win[j]; im[j] = 0; }
        fft(re, im, false);
        for (let k = 0; k < BINS; k++) P[k] = re[k] * re[k] + im[k] * im[k];
        const noise = this.track(P);
        G.fill(1);
        if (this.nr > 0 && noise) {
          // a Wiener gain on each frequency, its signal-to-noise ratio decided from the slice before as well as this one
          // (which keeps the "musical" twittering down), never below a floor so the room stays natural
          const over = 1 + 1.2 * this.nr, floor = Math.pow(10, -(6 + 22 * this.nr) / 20);
          for (let k = 0; k < BINS; k++) {
            const gam = P[k] / (noise[k] * over + 1e-20), xi = .98 * this.gp[k] * this.gp[k] * this.gam[k] + .02 * Math.max(gam - 1, 0), g = xi / (1 + xi);
            this.gam[k] = gam; this.gp[k] = g; G[k] = Math.max(g, floor);
          }
          let prev = G[0]; for (let k = 1; k < BINS - 1; k++) { const c = G[k]; G[k] = .25 * prev + .5 * c + .25 * G[k + 1]; prev = c; }
        }
        if (this.de > 0) {
          // de-essing: when the top (4.5 kHz up) holds too much of the sound, as in an s, turn the top down for that moment
          const bw = this.sr / N, lo = Math.round(4500 / bw), hi = Math.min(BINS - 1, Math.round(11000 / bw)), a0 = Math.round(150 / bw);
          let eh = 0, ea = 0; for (let k = a0; k <= hi; k++) { const e = P[k] * G[k] * G[k]; ea += e; if (k >= lo) eh += e; }
          const r = eh / (ea + 1e-20), thr = .5 - .32 * this.de;
          const want = Math.max(r > thr ? Math.sqrt(thr / r) : 1, Math.pow(10, -14 * this.de / 20));
          this.dg = want < this.dg ? want : this.dg + (want - this.dg) * .35;
          if (this.dg < .999) { const ramp = Math.max(1, Math.round(1000 / bw)); for (let k = Math.max(0, lo - ramp); k < BINS; k++) G[k] *= 1 - Math.min(1, (k - lo + ramp) / ramp) * (1 - this.dg); }
        }
        if (this.gt < 0) {
          // the gate: this slice's level (after the rest, from its spectrum: a full-scale sine is −3 dB) against Gate below.
          // It opens at once, stays open while the sound is within 6 dB under the line or for 80 ms after, then closes
          // evenly (in dB) over 100 ms to Gate depth down. A slice is 23 ms long, so a word's start opens it in time
          let e = 0; for (let k = 1; k < BINS - 1; k++) e += P[k] * G[k] * G[k];
          const lvl = 10 * Math.log10(16 * e / (3 * N * N) + 1e-30), holdN = Math.round(.08 * this.sr / HOP);
          if (lvl > this.gt) { this.gopen = true; this.ghold = holdN; }
          else if (lvl > this.gt - 6 && this.gopen) this.ghold = holdN;
          else if (this.ghold > 0) this.ghold--;
          else this.gopen = false;
          this.gdb = this.gopen ? 0 : Math.max(-this.gr, this.gdb - this.gr * HOP / (this.sr * .1));
          if (this.gdb < -.001) { const gg = Math.pow(10, this.gdb / 20); for (let k = 0; k < BINS; k++) G[k] *= gg; }
        }
        for (let k = 0; k < BINS; k++) { const g = G[k]; re[k] *= g; im[k] *= g; if (k > 0 && k < N / 2) { re[N - k] *= g; im[N - k] *= g; } }
        fft(re, im, true);
        const sc = 1 / (N * 1.5);                            // Hann in and out, a quarter apart, add up to 1.5
        for (let j = 0; j < N; j++) acc[j] += re[j] * win[j] * sc;
        for (let j = 0; j < HOP; j++) ob[j] = acc[j];
        acc.copyWithin(0, HOP); acc.fill(0, N - HOP);
      }
    }
    return { Cleaner, profile, N, HOP };
  }
  const CL = cleanerCode();
  // Pitch without speed: the sound written into a ring and read back by two heads that move at the new pitch's pace,
  // each sliding over a 60 ms window and faded in and out so one is always full as the other jumps back, the way
  // studio pitch shifters have long worked. Latency is half a window; at no change it passes straight through.
  function shifterCode() {
    class Shifter {
      constructor(sr, o) { this.W = Math.round(.06 * sr); let n = 1; while (n < this.W * 3) n <<= 1; this.b = new Float32Array(n); this.m = n - 1; this.w = 0; this.ph = 0; this.r = 1; this.set(o || {}); }
      set(o) { if (o.pitch != null) this.r = Math.pow(2, Math.max(-24, Math.min(24, +o.pitch || 0)) / 12); if (o.ratio > 0) this.r = Math.max(1 / 16, Math.min(16, o.ratio)); }
      read(d) { const p = this.w - d, i = Math.floor(p), f = p - i, b = this.b, m = this.m; return b[i & m] + (b[(i + 1) & m] - b[i & m]) * f; }
      process(x, y) {
        const W = this.W, r = this.r;
        for (let i = 0; i < y.length; i++) {
          this.b[this.w & this.m] = x[i] || 0;
          if (Math.abs(r - 1) < 1e-6) y[i] = x[i] || 0;
          else {
            const p1 = this.ph, p2 = (this.ph + .5) % 1, g = Math.sin(Math.PI * p1);
            y[i] = this.read(p1 * W + 1) * g * g + this.read(p2 * W + 1) * (1 - g * g);
            this.ph += (1 - r) / W; this.ph -= Math.floor(this.ph);
          }
          this.w++;
        }
      }
    }
    return { Shifter, LATENCY: .03 };
  }
  const SH = shifterCode();
  const WORKLET = `const { Cleaner } = (${cleanerCode.toString()})();
class RiptideClean extends AudioWorkletProcessor {
  constructor(o) { super(); this.o = { ...(o.processorOptions || {}) }; this.c = []; this.z = new Float32Array(128);
    this.port.onmessage = e => { Object.assign(this.o, e.data); for (const c of this.c) c.set(e.data); }; }
  process(ins, outs) {
    const x = ins[0] || [], y = outs[0];
    for (let ch = 0; ch < y.length; ch++) { const c = this.c[ch] ||= new Cleaner(sampleRate, this.o); c.process(x[ch] || x[0] || this.z.subarray(0, y[ch].length), y[ch]); }
    return true;
  }
}
registerProcessor('riptide-clean', RiptideClean);
const { Shifter } = (${shifterCode.toString()})();
class RiptidePitch extends AudioWorkletProcessor {
  constructor(o) { super(); this.o = { ...(o.processorOptions || {}) }; this.s = []; this.z = new Float32Array(128);
    this.port.onmessage = e => { Object.assign(this.o, e.data); for (const s of this.s) s.set(e.data); }; }
  process(ins, outs) {
    const x = ins[0] || [], y = outs[0];
    for (let ch = 0; ch < y.length; ch++) { const s = this.s[ch] ||= new Shifter(sampleRate, this.o); s.process(x[ch] || x[0] || this.z.subarray(0, y[ch].length), y[ch]); }
    return true;
  }
}
registerProcessor('riptide-pitch', RiptidePitch);
// lo-fi: each sample held for a few (a lower sample rate, its aliasing kept) and rounded to fewer levels
class RiptideCrush extends AudioWorkletProcessor {
  constructor(o) { super(); this.c = +(o.processorOptions || {}).crush || 0; this.h = [0, 0]; this.n = [0, 0]; this.port.onmessage = e => { if (e.data.crush != null) this.c = +e.data.crush; }; }
  process(ins, outs) {
    const x = ins[0] || [], y = outs[0], d = Math.max(0, Math.min(100, this.c)) / 100, hold = Math.max(1, Math.round(1 + d * d * 23)), q = Math.pow(2, 15 - d * 13);
    for (let ch = 0; ch < y.length; ch++) { const a = x[ch] || x[0], o = y[ch]; if (!a) { o.fill(0); continue; }
      for (let i = 0; i < o.length; i++) { if (this.n[ch] <= 0) { this.h[ch] = Math.round(a[i] * q) / q; this.n[ch] = hold; } this.n[ch]--; o[i] = d > 0 ? this.h[ch] : a[i]; } }
    return true;
  }
}
registerProcessor('riptide-crush', RiptideCrush);`;
  let wkURL = null;
  const workletURL = () => wkURL ||= URL.createObjectURL(new Blob([WORKLET], { type: 'application/javascript' }));
  async function addWorklet(ctx) { if (!ctx.audioWorklet) return false; try { await ctx.audioWorklet.addModule(workletURL()); return true; } catch (e) { console.warn('noise reduction preview unavailable', e); return false; } }

  // ---------- reading a recording: its noise, its hum, how loud its quiet and loud parts are ----------
  function goertzel(x, o, n, f, sr) {
    const w = 2 * Math.PI * f / sr, c = 2 * Math.cos(w); let s1 = 0, s2 = 0;
    for (let i = 0; i < n; i++) { const h = .5 - .5 * Math.cos(2 * Math.PI * i / (n - 1)), s0 = x[o + i] * h + c * s1 - s2; s2 = s1; s1 = s0; }
    return s1 * s1 + s2 * s2 - c * s1 * s2;
  }
  // mains hum sits on 50 or 60 Hz and the harmonics above it, steady under everything: look in the quietest second
  function findHum(ch, sr) {
    const n = Math.round(sr), step = Math.round(sr / 4); if (ch.length < n) return 0;
    let best = 0, bo = 0;
    for (let o = 0; o + n <= ch.length; o += step) { let e = 0; for (let i = 0; i < n; i += 8) e += ch[o + i] * ch[o + i]; if (e > 1e-10 && (!best || e < best)) { best = e; bo = o; } }
    const score = f0 => { let on = 0, off = 0; for (let h = 1; h <= 4; h++) { const f = f0 * h; on += goertzel(ch, bo, n, f, sr); off += (goertzel(ch, bo, n, f - 6, sr) + goertzel(ch, bo, n, f + 6, sr)) / 2; } return on / (off + 1e-20); };
    const s50 = score(50), s60 = score(60);
    return Math.max(s50, s60) < 8 ? 0 : s50 > s60 ? 50 : 60;
  }
  const ANA = new Map();                                 // source key -> Promise of what the recording holds
  function analyse(skey, getBuf) {
    if (!ANA.has(skey)) ANA.set(skey, (async () => {
      const buf = await getBuf(); if (!buf) return null;
      const chs = [...Array(buf.numberOfChannels)].map((_, i) => buf.getChannelData(i)), p = CL.profile(chs, buf.sampleRate);
      return p && { ...p, hum: findHum(chs[0], buf.sampleRate), snr: p.loud - p.quiet };
    })().catch(() => null));
    return ANA.get(skey);
  }

  // ---------- owners: an audio track, a video layer's own sound, or a bus ----------
  // A bus (S.buses) is where several tracks go before the mix: they play through its own level, mute, EQ, level
  // control, reverb and echo, all together. Clean-up that works on recordings (noise reduction, de-essing, the gate,
  // pitch) stays on each track, since a bus has none of its own.
  const isBus = o => !!o && o.kind === 'bus';
  const isTrack = o => !!o && Array.isArray(o.clips);
  const keyOf = o => isBus(o) ? 'b:' + o.id : isTrack(o) ? 't:' + o.id : 'v:' + o.id;
  const ownerBy = key => !key ? null : key[0] === 'b' ? (S.buses || []).find(B => 'b:' + B.id === key) : key[0] === 't' ? tracks().find(T => 't:' + T.id === key) : S.layers.find(L => L.type === 'video' && 'v:' + L.id === key);
  const fxGet = o => isTrack(o) || isBus(o) ? o.fx : o?.afx;
  const BUS_OFF = ['nr', 'deess', 'gate', 'pitch'];
  const fxPut = (o, f) => { if (f && isBus(o)) { f = { ...f }; for (const k of BUS_OFF) f[k] = DEF[k]; } const v = f && on(f) ? norm(f) : null; if (isTrack(o) || isBus(o)) { if (v) o.fx = v; else delete o.fx; } else if (v) o.afx = v; else delete o.afx; };
  const nameOf = o => isBus(o) ? `the ${o.name} bus` : isTrack(o) ? o.name : `${o.name}'s sound`;
  const busFor = o => { if (!o || isBus(o)) return null; const id = isTrack(o) ? o.bus : o.p?.bus; return id ? (S.buses || []).find(B => B.id === id) || null : null; };
  // each recording an owner plays, as [key, how to get its decoded sound]
  function sourcesOf(o) {
    if (isBus(o)) return [];
    if (isTrack(o)) return [...new Set(o.clips.map(c => c.sound))].filter(s => SND[s]).map(s => ['s:' + s + ':' + audioSourceStamp(s), () => decodeSound(s)]);
    return o?.p?.asset ? [['v:' + o.p.asset + ':' + audioCacheEpoch + ':' + (VURL[o.p.asset] || ''), () => clipSound(o.p.asset)]] : [];
  }
  // the owner's recordings read together: the noise averaged, the hum and levels of the first that has them
  const sourceSignature = sources => sources.map(s => s[0]).join();
  const changed = () => new DOMException('The project or recording changed before audio work finished.', 'AbortError');
  function checkAudioWork(epoch, project) { if (audioCacheEpoch !== epoch || (project && S !== project)) throw changed(); }
  async function analyseOwner(o) {
    const epoch = audioCacheEpoch, sources = sourcesOf(o), sig = sourceSignature(sources);
    const all = (await Promise.all(sources.map(([k, g]) => analyse(k, g)))).filter(Boolean);
    checkAudioWork(epoch);
    if (sourceSignature(sourcesOf(o)) !== sig) throw changed();
    if (!all.length) return null;
    const sr = all[0].psr, prof = new Float64Array(all[0].profile.length);
    for (const a of all) for (let k = 0; k < prof.length; k++) prof[k] += a.profile[Math.min(prof.length - 1, Math.round(k * sr / a.psr))] / all.length;
    return { profile: prof, psr: sr, hum: all.find(a => a.hum)?.hum || 0, snr: Math.min(...all.map(a => a.snr)), quiet: Math.max(...all.map(a => a.quiet)), loud: Math.max(...all.map(a => a.loud)), sig: all.map(a => a.psr + ':' + a.profile.length).join() + '|' + sig };
  }

  // ---------- the chain: cleaner (noise and esses), low cut, hum, EQ, level, gain ----------
  function chain(ctx, fx, wk) {
    const n = { ctx }; n.in = ctx.createGain(); let x = n.in;
    if (wk) { n.wk = new AudioWorkletNode(ctx, 'riptide-clean', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2], channelCount: 2, channelCountMode: 'explicit', channelInterpretation: 'speakers', processorOptions: { nr: fx?.nr || 0, deess: fx?.deess || 0 , gate: fx?.gate || 0, gateRange: fx?.gateRange || 30 } }); x.connect(n.wk); x = n.wk;
      n.pk = new AudioWorkletNode(ctx, 'riptide-pitch', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2], channelCount: 2, channelCountMode: 'explicit', channelInterpretation: 'speakers', processorOptions: { pitch: fx?.pitch || 0 } }); x.connect(n.pk); x = n.pk; }
    const bq = (type, f, q) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; if (q) b.Q.value = q; x.connect(b); x = b; return b; };
    n.hp = bq('highpass', 10, .7071); n.hum = [1, 2, 3, 4].map(() => bq('peaking', 1000, 1));
    n.low = bq('lowshelf', 120); n.mid = bq('peaking', 1000, .9); n.pres = bq('peaking', 4200, 1.1); n.high = bq('highshelf', 9000);
    n.comp = ctx.createDynamicsCompressor(); x.connect(n.comp); n.out = ctx.createGain();
    // colour and movement after the level control: drive, lo-fi, phaser, chorus, flanger, then the stereo width
    const post = colour(ctx, n, n.comp, wk); post.connect(n.out);
    // echo: a delay that feeds back into itself; reverb: the sound in a room made of decaying noise; both mixed in
    n.dl = ctx.createDelay(2.5); n.fb = ctx.createGain(); n.echo = ctx.createGain(); post.connect(n.dl); n.dl.connect(n.fb); n.fb.connect(n.dl); n.dl.connect(n.echo); n.echo.connect(n.out);
    n.conv = ctx.createConvolver(); n.verb = ctx.createGain(); post.connect(n.conv); n.conv.connect(n.verb); n.verb.connect(n.out);
    setChain(n, fx); return n;
  }
  // ----- colour and movement: each a dry path and a wet one summed, the wet one silent while it is off -----
  function colour(ctx, n, src, wk) {
    const G = v => { const g = ctx.createGain(); g.gain.value = v; return g; }, osc = hz => { const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = hz; o.start(); return o; };
    // made two channels first (a mono recording to both sides), as the chorus and the width work on left and right
    const up = G(1); up.channelCount = 2; up.channelCountMode = 'explicit'; up.channelInterpretation = 'speakers'; src.connect(up); src = up;
    const stage = (from, build) => { const dry = G(1), wet = G(0), sum = G(1); from.connect(dry); dry.connect(sum); build(from).connect(wet); wet.connect(sum); return { dry, wet, sum }; };
    // drive: a soft clipper; lo-fi: a staircase of fewer levels and the top cut as a lower sample rate would
    n.drv = stage(src, i => { n.shaper = ctx.createWaveShaper(); n.shaper.oversample = '4x'; i.connect(n.shaper); n.drvOut = G(1); n.shaper.connect(n.drvOut); return n.drvOut; });
    // (where the sound's own small programs can run, the samples are held too, as a lower sample rate does)
    n.lofi = stage(n.drv.sum, i => { if (wk) { n.crk = new AudioWorkletNode(ctx, 'riptide-crush', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2], channelCount: 2, channelCountMode: 'explicit', channelInterpretation: 'speakers', processorOptions: { crush: 0 } }); i.connect(n.crk); return n.crk; }
      n.steps = ctx.createWaveShaper(); i.connect(n.steps); n.lofiLp = ctx.createBiquadFilter(); n.lofiLp.type = 'lowpass'; n.lofiLp.Q.value = .5; n.steps.connect(n.lofiLp); return n.lofiLp; });
    // phaser: four all-pass filters swept together by a slow wave, mixed with the dry sound to make moving notches
    n.pha = stage(n.lofi.sum, i => { let y = i; n.aps = [0, 1, 2, 3].map(() => { const b = ctx.createBiquadFilter(); b.type = 'allpass'; b.frequency.value = 900; b.Q.value = .7; y.connect(b); y = b; return b; });
      n.phLfo = osc(.5); n.phDepth = G(700); n.phLfo.connect(n.phDepth); for (const b of n.aps) n.phDepth.connect(b.frequency); return y; });
    // chorus: left and right each a copy about 18 ms late, its delay wavering the other way to the other side's
    n.cho = stage(n.pha.sum, i => { const sp = ctx.createChannelSplitter(2), mg = ctx.createChannelMerger(2); i.connect(sp); n.choLfo = osc(.8);
      for (const ch of [0, 1]) { const d = ctx.createDelay(.1); d.delayTime.value = .018 + ch * .004; const dep = G(ch ? -.0035 : .0035); n.choLfo.connect(dep); dep.connect(d.delayTime); sp.connect(d, ch); d.connect(mg, 0, ch); }
      return mg; });
    // flanger: a 1 to 5 ms delay swept slowly, fed back into itself
    n.fla = stage(n.cho.sum, i => { const d = ctx.createDelay(.05); d.delayTime.value = .003; n.flaLfo = osc(.25); const dep = G(.0022); n.flaLfo.connect(dep); dep.connect(d.delayTime); const fb = G(.55); i.connect(d); d.connect(fb); fb.connect(d); return d; });
    // width: the side (left minus right) turned up or down against the middle
    const sp = ctx.createChannelSplitter(2), mg = ctx.createChannelMerger(2); n.fla.sum.connect(sp); n.wLL = G(1); n.wRR = G(1); n.wLR = G(0); n.wRL = G(0);
    sp.connect(n.wLL, 0); sp.connect(n.wRL, 0); sp.connect(n.wRR, 1); sp.connect(n.wLR, 1); n.wLL.connect(mg, 0, 0); n.wLR.connect(mg, 0, 0); n.wRR.connect(mg, 0, 1); n.wRL.connect(mg, 0, 1);
    return mg;
  }
  const CURVES = new Map();
  function curveOf(kind, v) {
    const key = kind + ':' + Math.round(v); if (CURVES.has(key)) return CURVES.get(key); const N = 4096, c = new Float32Array(N);
    // drive: pushed K times harder into a soft clip, brought back down by the root of K, so a little drive is a little
    // louder and a lot is no louder than the sound was
    if (kind === 'drive') { const k = 1 + v / 100 * 24, b = Math.sqrt(k); for (let i = 0; i < N; i++) { const x = i / (N - 1) * 2 - 1; c[i] = Math.tanh(k * x) / b; } }
    else { const bits = 16 - v / 100 * 14, q = Math.pow(2, bits - 1); for (let i = 0; i < N; i++) { const x = i / (N - 1) * 2 - 1; c[i] = Math.round(x * q) / q; } }
    if (CURVES.size > 64) CURVES.clear(); CURVES.set(key, c); return c;
  }
  function setColour(n, f, put) {
    const mix = (st, on, w = 1, d = 1) => { put(st.wet.gain, on ? w : 0); put(st.dry.gain, on ? d : 1); };
    if (f.drive > 0) n.shaper.curve = curveOf('drive', f.drive); mix(n.drv, f.drive > 0, 1, 0);
    if (n.crk) n.crk.port.postMessage({ crush: f.crush }); else if (f.crush > 0) { n.steps.curve = curveOf('crush', f.crush); put(n.lofiLp.frequency, 18000 * Math.pow(.25, f.crush / 100)); }
    mix(n.lofi, f.crush > 0, 1, 0);
    put(n.phLfo.frequency, f.phaserRate); mix(n.pha, f.phaser > 0, f.phaser / 100, 1 - f.phaser / 200);
    mix(n.cho, f.chorus > 0, f.chorus / 100 * .8, 1 - f.chorus / 400);
    mix(n.fla, f.flanger > 0, f.flanger / 100 * .7, 1 - f.flanger / 300);
    const w = f.width / 100, a = (1 + w) / 2, b = (1 - w) / 2; put(n.wLL.gain, a); put(n.wRR.gain, a); put(n.wLR.gain, b); put(n.wRL.gain, b);
  }
  // a room: two channels of noise dying away over its reverb time (60 dB down), the same noise every time so the
  // preview and the export sound alike; the first 8 ms left out as the sound's own way to the walls
  const ROOMS = new Map();
  function room(ctx, size) {
    const key = ctx.sampleRate + ':' + Math.round(size); if (ROOMS.has(key)) return ROOMS.get(key);
    const T = .25 + 5.75 * Math.pow(Math.max(0, Math.min(100, size)) / 100, 1.6), sr = ctx.sampleRate, n = Math.max(1, Math.ceil(T * sr)), pre = Math.round(.008 * sr);
    const b = ctx.createBuffer(2, n + pre, sr); let seed = 12345;
    const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296 * 2 - 1;
    for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) d[i + pre] = rnd() * Math.exp(-6.9 * i / n); }
    if (ROOMS.size > 24) ROOMS.clear(); ROOMS.set(key, b); return b;
  }
  function setChain(n, fx0, zeroGain) {
    const f = norm(fx0), ctx = n.ctx, live = !(ctx instanceof OfflineAudioContext), t = ctx.currentTime;
    const put = (p, v) => { if (!isFinite(v)) return; if (live) p.setTargetAtTime(v, t, .02); else p.value = v; };
    put(n.hp.frequency, f.lowcut > 0 ? f.lowcut : 10);
    n.hum.forEach((b, i) => { if (f.hum) { b.type = 'notch'; put(b.frequency, f.hum * (i + 1)); put(b.Q, 22 + 4 * i); } else { b.type = 'peaking'; put(b.gain, 0); } });
    put(n.low.gain, f.low); put(n.mid.frequency, f.midF); put(n.mid.gain, f.mid); put(n.pres.gain, f.pres); put(n.high.gain, f.high);
    const L = f.level / 100;
    put(n.comp.threshold, L > 0 ? -6 - 30 * L : 0); put(n.comp.ratio, 1 + 5 * L); put(n.comp.knee, L > 0 ? 8 : 0); put(n.comp.attack, .005); put(n.comp.release, .2);
    put(n.out.gain, zeroGain ? 1 : Math.pow(10, f.gain / 20));
    put(n.dl.delayTime, f.echoMs / 1000); put(n.fb.gain, f.echoFb / 100); put(n.echo.gain, f.echo / 100 * .8);
    if (f.verb > 0 && n.room !== f.verbSize) { n.room = f.verbSize; n.conv.buffer = room(ctx, f.verbSize); }
    put(n.verb.gain, f.verb > 0 ? f.verb / 100 * 1.2 : 0);
    if (n.drv) setColour(n, f, put);
    n.wk?.port.postMessage({ nr: f.nr, deess: f.deess, gate: f.gate, gateRange: f.gateRange }); n.pk?.port.postMessage({ pitch: f.pitch });
  }

  // ---------- the preview: each playing element whose owner has clean-up on goes through its owner's chain ----------
  const LV = { ac: null, wk: null, wkOK: false, master: null, chains: new Map(), routes: new Map(), buses: new Map() };
  function liveCtx() {
    if (!LV.ac) {
      LV.ac = new (window.AudioContext || window.webkitAudioContext)();
      LV.master = LV.ac.createDynamicsCompressor();          // a safety limiter, so a boosted track cannot clip the speakers
      LV.master.threshold.value = -1; LV.master.knee.value = 0; LV.master.ratio.value = 20; LV.master.attack.value = .001; LV.master.release.value = .08;
      LV.master.connect(LV.ac.destination);
      const ac = LV.ac;
      LV.wk = addWorklet(ac).then(ok => {
        if (LV.ac !== ac) return false;
        LV.wkOK = ok; if (ok) for (const key of [...LV.chains.keys()]) rebuild(key);
        return ok;
      });
    }
    if (LV.ac.state === 'suspended') LV.ac.resume().catch(() => {});
    return LV.ac;
  }
  // a bus in the preview: its level, then its own chain when it has one, into the master
  function liveBus(B) {
    const ac = liveCtx(); let b = LV.buses.get(B.id);
    if (!b) { b = { g: ac.createGain(), ch: null }; b.g.connect(LV.master); LV.buses.set(B.id, b); }
    const want = on(B.fx);
    if (want && !b.ch) { b.ch = chain(ac, B.fx, false); try { b.g.disconnect(); } catch (_) {} b.g.connect(b.ch.in); b.ch.out.connect(LV.master); }
    else if (!want && b.ch) { try { b.g.disconnect(); b.ch.out.disconnect(); } catch (_) {} b.ch = null; b.g.connect(LV.master); }
    if (b.ch) setChain(b.ch, B.fx);
    b.g.gain.setTargetAtTime(B.muted ? 0 : Math.max(0, Math.min(1, B.volume ?? 1)), ac.currentTime, .015);
    return b.g;
  }
  const liveOut = o => { const B = busFor(o); return B ? liveBus(B) : LV.master; };
  function liveChain(key, o, fx) {
    let ch = LV.chains.get(key);
    if (!ch) { ch = chain(liveCtx(), fx, LV.wkOK); ch.dest = liveOut(o); ch.out.connect(ch.dest); LV.chains.set(key, ch); }
    else { setChain(ch, fx); const d = liveOut(o); if (ch.dest !== d) { try { ch.out.disconnect(); } catch (_) {} ch.out.connect(d); ch.dest = d; } }
    // noise reduction learns from the owner's recordings once they are read
    const sig = sourceSignature(sourcesOf(o));
    if (ch.wk && cleans(fx) && ch.sig !== sig) {
      ch.sig = sig;
      analyseOwner(o).then(a => {
        if (a && LV.chains.get(key) === ch && ch.sig === sig) ch.wk.port.postMessage({ profile: a.profile, psr: a.psr });
      }).catch(() => {});
    }
    return ch;
  }
  function rebuild(key) {
    const old = LV.chains.get(key); if (!old) return; const o = ownerBy(key); LV.chains.delete(key);
    try { old.out.disconnect(); } catch (_) {}
    if (!o) return; const ch = liveChain(key, o, fxGet(o));
    for (const r of LV.routes.values()) if (r.key === key) { try { r.g.disconnect(); } catch (_) {} r.g.connect(ch.in); }
  }
  // Left and right, as a balance: a sound panned left keeps its left side as it is and turns its right side down, so
  // the middle is as loud as no panning at all (a one-channel recording plays on both sides, as it always has) and all
  // the way left is the left side alone. PAN goes from -1 (all left) to 1 (all right). The preview and the export
  // use the same one.
  function balance(ctx) {
    const inp = ctx.createGain(); inp.channelCount = 2; inp.channelCountMode = 'explicit'; inp.channelInterpretation = 'speakers';
    const sp = ctx.createChannelSplitter(2), gl = ctx.createGain(), gr = ctx.createGain(), mg = ctx.createChannelMerger(2);
    inp.connect(sp); sp.connect(gl, 0); sp.connect(gr, 1); gl.connect(mg, 0, 0); gr.connect(mg, 0, 1);
    const cl = p => Math.max(-1, Math.min(1, +p || 0)), lr = p => [p > 0 ? 1 - p : 1, p < 0 ? 1 + p : 1];
    return { in: inp, out: mg,
      set(p, t = null) { const [l, r] = lr(cl(p)); if (t == null) { gl.gain.value = l; gr.gain.value = r; } else { gl.gain.setTargetAtTime(l, t, .015); gr.gain.setTargetAtTime(r, t, .015); } },
      // a pan that changes: P, pan values evenly over DUR seconds from START
      curve(P, start, dur) { const L = new Float32Array(P.length), R = new Float32Array(P.length); P.forEach((p, i) => { [L[i], R[i]] = lr(cl(p)); }); gl.gain.setValueCurveAtTime(L, start, dur); gr.gain.setValueCurveAtTime(R, start, dur); },
      disconnect() { try { inp.disconnect(); mg.disconnect(); } catch (_) {} } };
  }
  // returns true when the element plays through a chain (and its volume is set there, not on the element). PAN (-1
  // all left to 1 all right) puts it through the balance too
  function bind(el, key, fx, vol, pan = 0) {
    let r = LV.routes.get(el);
    const o = ownerBy(key);
    if (!r && !on(fx) && !pan && !busFor(o)) return false;
    if (!o) return false;
    const ac = liveCtx(), dest = on(fx) ? liveChain(key, o, fx).in : liveOut(o);
    if (!r) { const src = ac.createMediaElementSource(el), g = ac.createGain(), p = balance(ac); src.connect(g).connect(p.in); p.out.connect(dest); r = { src, g, p, key, dest }; LV.routes.set(el, r); }
    else if (r.key !== key || r.dest !== dest) { try { r.p.out.disconnect(); } catch (_) {} r.p.out.connect(dest); r.key = key; r.dest = dest; }
    r.g.gain.setTargetAtTime(Math.max(0, vol), ac.currentTime, .015); r.p.set(pan, ac.currentTime);
    if (el.volume !== 1) el.volume = 1;
    return true;
  }
  function unbind(el) { const r = LV.routes.get(el); if (!r) return; try { r.src.disconnect(); r.g.disconnect(); r.p?.disconnect(); } catch (_) {} LV.routes.delete(el); }
  function liveSet(o) { if (isBus(o)) { if (LV.ac) liveBus(o); return; } const key = keyOf(o), ch = LV.chains.get(key); if (ch) liveChain(key, o, fxGet(o)); }

  // ---------- the export: each owner's chain in the offline mix; noise reduction done on the recordings first ----------
  const OFF = new WeakMap();
  // where a sound leaves for the mix: its place in the surround speakers (surround.js), or straight in
  const toMix = (ctx, o) => typeof Surround !== 'undefined' ? Surround.toMix(ctx, o) : ctx.destination;
  function busIn(ctx, B) {
    let m = OFF.get(ctx); if (!m) OFF.set(ctx, m = new Map()); const key = 'b:' + B.id;
    if (!m.has(key)) { const g = ctx.createGain(); g.gain.value = B.muted ? 0 : Math.max(0, Math.min(1, B.volume ?? 1));
      if (on(B.fx)) { const ch = chain(ctx, B.fx, false); setChain(ch, B.fx, false); g.connect(ch.in); ch.out.connect(toMix(ctx, B)); } else g.connect(toMix(ctx, B));
      m.set(key, { in: g }); }
    return m.get(key).in;
  }
  // Explicit captured ownerBus (including null) is used by a nested page's
  // offline mix. Never resolve its route against the editor's active page.
  async function input(ctx, o, zeroGain, ownerBus = undefined) {
    const fx = fxGet(o), B = ownerBus === undefined ? busFor(o) : ownerBus, dest = B ? busIn(ctx, B) : toMix(ctx, o); if (!on(fx)) return dest;
    let m = OFF.get(ctx); if (!m) OFF.set(ctx, m = new Map());
    const key = keyOf(o); if (!m.has(key)) { const ch = chain(ctx, fx, false); setChain(ch, fx, zeroGain); ch.out.connect(dest); m.set(key, ch); }
    return m.get(key).in;
  }
  const CLEANED = new WeakMap();
  // a recording with the owner's noise reduction and de-essing done, lined up with the original
  async function sourceBuffer(o, buf) {
    const fx = norm(fxGet(o)); if (!buf) return buf;
    const cleaned = cleans(fx) ? await cleanBuffer(o, buf, fx) : buf;
    return fx.pitch ? shiftBuffer(cleaned, fx.pitch) : cleaned;
  }
  const SHIFTED = new WeakMap();
  // a recording at another pitch, the same length, lined up with the original
  function shiftBuffer(buf, pitch) {
    let m = SHIFTED.get(buf); if (!m) SHIFTED.set(buf, m = new Map()); if (m.has(pitch)) return m.get(pitch);
    const out = new AudioBuffer({ length: buf.length, numberOfChannels: buf.numberOfChannels, sampleRate: buf.sampleRate }), lag = Math.round(SH.LATENCY * buf.sampleRate);
    for (let ch = 0; ch < buf.numberOfChannels; ch++) {
      const s = new SH.Shifter(buf.sampleRate, { pitch }), x = new Float32Array(buf.length + lag), y = new Float32Array(buf.length + lag);
      x.set(buf.getChannelData(ch)); s.process(x, y); out.getChannelData(ch).set(y.subarray(lag, lag + buf.length));
    }
    m.set(pitch, out); return out;
  }
  // A clip sped up or slowed down plays its sound faster or slower, higher or lower. Keep pitch moves the recording the
  // other way first, by how fast it will play at each moment (SPEED(s): the speed when the clip plays S seconds into
  // this buffer), so it comes out at its own pitch at the new pace.
  const KEPT = new WeakMap();
  function keepPitch(buf, speed, sig) {
    let m = KEPT.get(buf); if (!m) KEPT.set(buf, m = new Map()); if (m.has(sig)) return m.get(sig);
    const sr = buf.sampleRate, out = new AudioBuffer({ length: buf.length, numberOfChannels: buf.numberOfChannels, sampleRate: sr }), lag = Math.round(SH.LATENCY * sr), B = 256;
    for (let ch = 0; ch < buf.numberOfChannels; ch++) {
      const sh = new SH.Shifter(sr, {}), x = new Float32Array(buf.length + lag), y = new Float32Array(buf.length + lag); x.set(buf.getChannelData(ch));
      for (let i = 0; i < x.length; i += B) { const sp = speed(Math.min(buf.length - 1, i) / sr); sh.set({ ratio: sp > .01 ? 1 / sp : 1 }); sh.process(x.subarray(i, i + B), y.subarray(i, i + B)); }
      out.getChannelData(ch).set(y.subarray(lag, lag + buf.length));
    }
    if (m.size > 6) m.clear(); m.set(sig, out); return out;
  }
  async function cleanBuffer(o, buf, fx) {
    const a = fx.nr > 0 ? await analyseOwner(o) : null, sig = `${fx.nr}|${fx.deess}|${fx.gate}|${fx.gateRange}|${a?.sig || ''}`;
    let m = CLEANED.get(buf); if (!m) CLEANED.set(buf, m = new Map());
    if (!m.has(sig)) m.set(sig, (async () => {
      const out = new AudioBuffer({ length: buf.length, numberOfChannels: buf.numberOfChannels, sampleRate: buf.sampleRate }), N = CL.N, B = 32768;
      for (let ch = 0; ch < buf.numberOfChannels; ch++) {
        const c = new CL.Cleaner(buf.sampleRate, { nr: fx.nr, deess: fx.deess, gate: fx.gate, gateRange: fx.gateRange, profile: a?.profile, psr: a?.psr }), x = buf.getChannelData(ch), y = out.getChannelData(ch);
        const tin = new Float32Array(B), tout = new Float32Array(B);
        for (let i = 0, k = 0; i < x.length + N; i += B, k++) {
          const len = Math.min(B, x.length + N - i); tin.fill(0); tin.set(x.subarray(i, Math.min(x.length, i + len)));
          c.process(tin.subarray(0, len), tout.subarray(0, len));
          for (let j = 0; j < len; j++) { const s = i + j - N; if (s >= 0 && s < y.length) y[s] = tout[j]; }
          if (k % 8 === 7) await new Promise(r => setTimeout(r));
        }
      }
      return out;
    })());
    return m.get(sig);
  }

  // ---------- loudness, the broadcast way (ITU BS.1770): K-weighted, in 400 ms blocks, gated ----------
  function kw(sr) {
    let K = Math.tan(Math.PI * 1681.974450955533 / sr), Q = .7071752369554196, Vh = Math.pow(10, 3.999843853973347 / 20), Vb = Math.pow(Vh, .4996667741545416), a0 = 1 + K / Q + K * K;
    const s1 = [(Vh + Vb * K / Q + K * K) / a0, 2 * (K * K - Vh) / a0, (Vh - Vb * K / Q + K * K) / a0, 2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0];
    K = Math.tan(Math.PI * 38.13547087602444 / sr); Q = .5003270373238773; a0 = 1 + K / Q + K * K;
    const s2 = [1, -2, 1, 2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0];
    return [s1, s2];
  }
  function loudness(buf) {
    if (!buf) return null;
    const sr = buf.sampleRate, n = buf.length, step = Math.round(sr * .1), S100 = Math.floor(n / step); let peak = 0;
    const z = new Float64Array(S100), [s1, s2] = kw(sr);
    for (let c = 0; c < buf.numberOfChannels; c++) {
      const x = buf.getChannelData(c), G = typeof Surround !== 'undefined' ? Surround.weight(buf, c) : 1; let x1 = 0, x2 = 0, y1 = 0, y2 = 0, u1 = 0, u2 = 0, w1 = 0, w2 = 0, acc = 0;
      for (let i = 0; i < S100 * step; i++) {
        const v = x[i], a = Math.abs(v); if (a > peak) peak = a;
        const y = s1[0] * v + s1[1] * x1 + s1[2] * x2 - s1[3] * y1 - s1[4] * y2; x2 = x1; x1 = v; y2 = y1; y1 = y;
        const w = y - 2 * u1 + u2 - s2[3] * w1 - s2[4] * w2; u2 = u1; u1 = y; w2 = w1; w1 = w;
        acc += w * w; if ((i + 1) % step === 0) { z[(i + 1) / step - 1] += acc / step * G; acc = 0; }
      }
      for (let i = S100 * step; i < n; i++) { const a = Math.abs(x[i]); if (a > peak) peak = a; }
    }
    const blocks = []; for (let b = 0; b + 4 <= S100; b++) { const m = (z[b] + z[b + 1] + z[b + 2] + z[b + 3]) / 4; blocks.push(m); }
    const L = m => -.691 + 10 * Math.log10(m), mean = a => a.reduce((s, v) => s + v, 0) / a.length;
    let g = blocks.filter(m => L(m) > -70); if (!g.length) return { lufs: -Infinity, peak: db(peak) };
    const rel = L(mean(g)) - 10; g = g.filter(m => L(m) > rel);
    let st = -Infinity; for (let b = 0; b + 30 <= S100; b += 5) { let s = 0; for (let j = 0; j < 30; j++) s += z[b + j]; st = Math.max(st, L(s / 30)); }
    return { lufs: L(mean(g)), peak: db(peak), short: st };
  }
  // the limiter: the gain comes down just before a peak, never lets it past the ceiling, and eases back over 60 ms
  function limit(buf, ceil = CEIL) {
    const chs = [...Array(buf.numberOfChannels)].map((_, i) => buf.getChannelData(i)), n = buf.length, La = Math.max(1, Math.round(buf.sampleRate * .002));
    const r = new Float32Array(n); let hit = 0;
    for (let i = 0; i < n; i++) { let m = 0; for (const c of chs) { const a = Math.abs(c[i]); if (a > m) m = a; } if (m > ceil) { r[i] = ceil / m; hit++; } else r[i] = 1; }
    if (!hit) return 0;
    const mn = new Float32Array(n), dq = new Int32Array(n); let h = 0, t = 0;     // the smallest gain within La either side
    for (let j = 0; j < n + La; j++) {
      if (j < n) { while (t > h && r[dq[t - 1]] >= r[j]) t--; dq[t++] = j; }
      const i = j - La; if (i < 0) continue; while (dq[h] < i - La) h++; mn[i] = r[dq[h]];
    }
    const cs = new Float64Array(n + 1); for (let i = 0; i < n; i++) cs[i + 1] = cs[i] + mn[i];
    const rel = 1 - Math.exp(-1 / (buf.sampleRate * .06)); let g = 1;
    for (let i = 0; i < n; i++) {
      const a0 = Math.max(0, i - La), a1 = Math.min(n, i + La + 1), avg = (cs[a1] - cs[a0]) / (a1 - a0);
      g = avg < g ? avg : g + (avg - g) * rel; if (g < 1) for (const c of chs) c[i] *= g;
    }
    return hit;
  }
  // the export's last step: the whole mix brought to the loudness chosen for it, then limited
  function master(buf) {
    const target = S.mix?.loud; let info = null;
    if (target != null && isFinite(target)) {
      const m = loudness(buf);
      if (m && isFinite(m.lufs)) { const gdb = Math.max(-30, Math.min(30, target - m.lufs)), g = Math.pow(10, gdb / 20);
        for (let c = 0; c < buf.numberOfChannels; c++) { const x = buf.getChannelData(c); for (let i = 0; i < x.length; i++) x[i] *= g; }
        info = { from: m.lufs, to: target, gain: gdb }; }
    }
    limit(buf); return info;
  }

  // ---------- measuring and matching ----------
  const MEAS = new Map();                                 // owner key or 'mix' -> { lufs, peak }
  function clearCache() {
    ANA.clear(); MEAS.clear();
    for (const el of LV.routes.keys()) unbind(el);
    // Closing the document's preview context also retires active effect
    // oscillators, worklets and convolution nodes, not just their gain.
    const ac = LV.ac;
    LV.chains.clear(); LV.routes.clear(); LV.buses.clear();
    LV.ac = null; LV.master = null; LV.wk = null; LV.wkOK = false;
    if (ac && ac.state !== 'closed') ac.close().catch(() => {});
  }
  function spanOf(o) {
    if (isTrack(o)) { if (!o.clips.length) return null; return [Math.min(...o.clips.map(c => c.start)), Math.max(...o.clips.map(c => c.start + c.len))]; }
    return [lin(o), lout(o)];
  }
  async function measure(o) {
    const epoch = audioCacheEpoch, project = S, key = o ? keyOf(o) : 'mix', sp = o ? spanOf(o) : [0, S.dur]; if (!sp || sp[1] - sp[0] < .45) return null;
    const buf = await mixBuffer(sp[0], sp[1], o ? key : null); checkAudioWork(epoch, project); if (!buf) return null;
    if (!o) { const m = loudness(buf); master(buf); const x = loudness(buf);             // what the export will sound like
      m.out = { lufs: x.lufs, peak: x.peak, loud: S.mix?.loud ?? null }; MEAS.set('mix', m); return m; }
    const m = loudness(buf), g = norm(fxGet(o)).gain; MEAS.set(key, { ...m, lufs: m.lufs + g, peak: m.peak + g, short: m.short + g });
    return { raw: m, ...MEAS.get(key) };
  }
  // sets the owner's gain so it measures `target` LUFS (the rest of its chain counted)
  async function match(o, target) {
    const epoch = audioCacheEpoch, project = S, m = await measure(o); checkAudioWork(epoch, project); if (!m || !isFinite(m.raw.lufs)) return null;
    const f = norm(fxGet(o)); f.gain = r1(Math.max(-30, Math.min(30, target - m.raw.lufs))); fxPut(o, f);
    MEAS.set(keyOf(o), { lufs: target, peak: m.raw.peak + f.gain });
    liveSet(o); return { from: m.raw.lufs, to: target, gain: f.gain };
  }
  // one click: everything a voice needs, chosen from the recording
  async function cleanVoice(o) {
    const epoch = audioCacheEpoch, project = S, a = await analyseOwner(o); checkAudioWork(epoch, project);
    const nr = !a ? 45 : a.quiet < -78 ? 10 : a.snr > 50 ? 20 : a.snr > 40 ? 35 : a.snr > 30 ? 50 : 70;
    fxPut(o, { ...DEF, ...EQS.find(e => e[0] === 'voice')[2], nr, hum: a?.hum || 0, level: 45, deess: 30 });
    const m = await match(o, -18);
    return { nr, hum: a?.hum || 0, loud: m };
  }
  async function musicBed(o) {
    fxPut(o, { ...DEF, ...EQS.find(e => e[0] === 'bed')[2], level: 20 });
    return { loud: await match(o, -28) };
  }

  // ---------- the inspector ----------
  const fv = (k, v) => k === 'midF' || k === 'lowcut' ? Math.round(v) : r1(v);
  const ownerAt = key => ownerBy(key);
  function sectionsHTML(o) {
    const key = keyOf(o), f = norm(fxGet(o)), eq = EQS.find(([, , v]) => Object.keys(v).every(k => Math.abs(f[k] - v[k]) < .01));
    const row = k => `<div class="row afx" title="${TIPS[k] || ''}"><label data-scrub="${STEPS[k]}">${LABELS[k]}</label><input data-afxp="${k}" data-owner="${key}" value="${fv(k, f[k])}" inputmode="decimal" spellcheck="false"><em class="unit">${UNITS[k]}</em></div>`;
    const m = MEAS.get(key);
    const sur = typeof Surround !== 'undefined' ? Surround.sectionHTML(o) : '';
    return `${sur}<div class="sec afxsec" data-owner="${key}"><div class="sech">Clean up sound</div><div class="grid">
      <div class="btnrow wide afxbtns"><button class="tb small" data-afx="voice" data-owner="${key}" title="Noise reduction, hum, a voice EQ, level and de-essing chosen from the recording, then matched to −18 LUFS">Clean up voice</button><button class="tb small" data-afx="bed" data-owner="${key}" title="Make room for a voice: the middle scooped out, evened out and set at −28 LUFS">Music under a voice</button>${on(f) ? `<button class="tb small" data-afx="reset" data-owner="${key}">Reset</button>` : ''}</div>
      ${row('nr')}${row('lowcut')}${row('gate')}${f.gate < 0 ? row('gateRange') : ''}
      <div class="row wide afx"><label>Hum</label><div class="seg afxseg">${[[0, 'Off'], [50, '50 Hz'], [60, '60 Hz']].map(([v, l]) => `<button data-afx="hum" data-v="${v}" data-owner="${key}" class="${f.hum === v ? 'on' : ''}">${l}</button>`).join('')}</div></div>
      </div></div>
      <div class="sec afxsec" data-owner="${key}"><div class="sech">EQ</div><div class="grid">
      <div class="row wide afx"><label>Preset</label><button class="selectbtn" data-afxmenu="eq" data-owner="${key}"><span>${eq ? eq[1] : 'Your own'}</span>${ICON.chev}</button></div>
      <div class="wide afxeqwrap"><canvas class="afxeq" data-owner="${key}"></canvas></div>
      ${row('low')}${row('mid')}${row('midF')}${row('pres')}${row('high')}
      </div></div>
      <div class="sec afxsec" data-owner="${key}"><div class="sech">Level and loudness</div><div class="grid">
      ${row('level')}${row('deess')}${row('gain')}
      <div class="row wide afx"><label>Match</label><button class="selectbtn" data-afxmenu="match" data-owner="${key}"><span>Make it as loud as…</span>${ICON.chev}</button></div>
      <p class="pnote afxnote" data-meas="${key}">${m && isFinite(m.lufs) ? `${lu(m.lufs)} LUFS, peaks at ${sgn(m.peak)} dB` : 'Measure it to see how loud it is, the way broadcasters do'}</p>
      <div class="btnrow wide"><button class="tb small" data-afx="measure" data-owner="${key}">Measure</button></div>
      </div></div>
      <div class="sec afxsec" data-owner="${key}"><div class="sech">Space</div><div class="grid">
      ${row('pitch')}${row('verb')}${row('verbSize')}${row('echo')}${row('echoMs')}${row('echoFb')}
      </div></div>
      <div class="sec afxsec" data-owner="${key}"><div class="sech">Colour and movement</div><div class="grid">
      ${row('drive')}${row('crush')}${row('chorus')}${row('flanger')}${row('phaser')}${row('phaserRate')}${row('width')}
      </div></div>`;
  }
  // a bus's own settings: its level and mute, then the parts of clean-up that work on a mix of tracks
  function busHTML(B) {
    const key = keyOf(B), f = norm(fxGet(B)), eq = EQS.find(([, , v]) => Object.keys(v).every(k => Math.abs(f[k] - v[k]) < .01)), n = tracks().filter(T => T.bus === B.id).length;
    const row = k => `<div class="row afx" title="${TIPS[k] || ''}"><label data-scrub="${STEPS[k]}">${LABELS[k]}</label><input data-afxp="${k}" data-owner="${key}" value="${fv(k, f[k])}" inputmode="decimal" spellcheck="false"><em class="unit">${UNITS[k]}</em></div>`;
    return `<div class="sec afxsec" data-owner="${key}"><div class="sech">Bus: ${esc(B.name)}</div><div class="grid">
      <p class="pnote">${n} track${n === 1 ? '' : 's'} play${n === 1 ? 's' : ''} through it before the mix.</p>
      <div class="row afx"><label data-scrub="1">Volume</label><input data-afxv="vol" data-owner="${key}" value="${Math.round((B.volume ?? 1) * 100)}" inputmode="decimal" spellcheck="false"><em class="unit">%</em></div>
      <div class="btnrow wide"><button class="tb small${B.muted ? ' on' : ''}" data-afx="mute" data-owner="${key}">${B.muted ? 'Muted' : 'Mute'}</button><button class="tb small" data-afx="busrename" data-owner="${key}">Rename</button><button class="tb small" data-afx="busdelete" data-owner="${key}">Delete bus</button></div>
      ${typeof Surround !== 'undefined' ? Surround.rowsHTML(B) : ''}
      <div class="row wide afx"><label>EQ</label><button class="selectbtn" data-afxmenu="eq" data-owner="${key}"><span>${eq ? eq[1] : 'Your own'}</span>${ICON.chev}</button></div>
      <div class="wide afxeqwrap"><canvas class="afxeq" data-owner="${key}"></canvas></div>
      ${row('lowcut')}${row('low')}${row('mid')}${row('midF')}${row('pres')}${row('high')}${row('level')}${row('gain')}
      ${row('verb')}${row('verbSize')}${row('echo')}${row('echoMs')}${row('echoFb')}
      ${row('drive')}${row('crush')}${row('chorus')}${row('flanger')}${row('phaser')}${row('phaserRate')}${row('width')}
      </div></div>`;
  }
  function mixNote(m) {
    const now = `The mix is ${lu(m.lufs)} LUFS, loudest moment ${lu(m.short)} LUFS, peaks at ${sgn(m.peak)} dB.`;
    const o = m.out; if (!o || o.loud !== (S.mix?.loud ?? null) || !isFinite(o.lufs)) return now;
    return `${now} Exported, it will be ${lu(o.lufs)} LUFS and peak at ${sgn(o.peak)} dB.`;
  }
  function mixHTML() {
    const cur0 = MIX.find(x => x[0] === (S.mix?.loud ?? null)) || MIX[0], m = MEAS.get('mix');
    return `<div class="sec afxsec"><div class="sech">The whole mix</div><div class="grid">
      ${typeof Surround !== 'undefined' ? Surround.mixRowHTML() : ''}
      <div class="row wide afx"><label>On export</label><button class="selectbtn" data-afxmenu="mix"><span>${cur0[1]}</span>${ICON.chev}</button></div>
      <p class="pnote afxnote" data-meas="mix">${m && isFinite(m.lufs) ? mixNote(m) : 'Every export is limited so it never clips. Pick a loudness to bring the whole mix to it.'}</p>
      <div class="btnrow wide"><button class="tb small" data-afx="measure">Measure the mix</button></div></div></div>`;
  }
  function clipHTML(T, c) {
    const nm = S.sounds?.[c.sound]?.name || 'audio';
    return `<div class="ph"><span class="lt">${ICON.audio}</span><span class="afxname">${esc(nm)}</span></div>
      <div class="sec"><div class="sech">Track</div><div class="grid">
      <p class="pnote">On ${esc(T.name)}, ${fmtTime(c.start)} to ${fmtTime(c.start + c.len)}${c.fadeIn || c.fadeOut ? ', with fades' : ''}. Clean-up works on the whole track.</p>
      <div class="row afx"><label data-scrub="1">Volume</label><input data-afxv="vol" data-owner="t:${T.id}" value="${Math.round((T.volume ?? 1) * 100)}" inputmode="decimal" spellcheck="false"><em class="unit">%</em></div>
      <div class="row afx"><label data-scrub="1" title="Left or right: -100 is all left, 100 all right, 0 the middle">Pan</label><input data-afxv="pan" data-owner="t:${T.id}" value="${Math.round(T.pan || 0)}" inputmode="decimal" spellcheck="false"><em class="unit">${(T.pan || 0) < 0 ? 'L' : (T.pan || 0) > 0 ? 'R' : ''}</em></div>
      <div class="row wide afx"><label title="Tracks on a bus play through its own level and sound together before the mix">Bus</label><button class="selectbtn" data-afxmenu="bus" data-owner="t:${T.id}"><span>${busFor(T) ? esc(busFor(T).name) : 'None: straight to the mix'}</span>${ICON.chev}</button></div>
      ${typeof Surround !== 'undefined' ? Surround.rowsHTML(T) : ''}
      <div class="btnrow wide"><button class="tb small${T.muted ? ' on' : ''}" data-afx="mute" data-owner="t:${T.id}">${T.muted ? 'Muted' : 'Mute'}</button><button class="tb small${T.duck ? ' on' : ''}" data-afx="duck" data-owner="t:${T.id}" title="Dip this track while a video clip's own sound is loud, like someone talking">${T.duck ? 'Ducks under voices' : 'Duck under voices'}</button></div>
      </div></div>${sectionsHTML(T)}${busFor(T) ? busHTML(busFor(T)) : ''}${mixHTML()}`;
  }
  // the EQ's curve, as the filters really shape it, from 20 Hz to 20 kHz
  let EQCTX = null;
  function drawEQ(cv) {
    const o = ownerAt(cv.dataset.owner); if (!o) return; const f = norm(fxGet(o));
    const W = cv.width = Math.round(cv.clientWidth * devicePixelRatio) || 240, H = cv.height = Math.round(70 * devicePixelRatio), g = cv.getContext('2d');
    EQCTX ||= new OfflineAudioContext(1, 1, 48000);
    const n = chain(EQCTX, f, false), M = 200, fr = new Float32Array(M), tot = new Float32Array(M).fill(0), mag = new Float32Array(M), ph = new Float32Array(M);
    for (let i = 0; i < M; i++) fr[i] = 20 * Math.pow(1000, i / (M - 1));
    for (const b of [n.hp, ...n.hum, n.low, n.mid, n.pres, n.high]) { b.getFrequencyResponse(fr, mag, ph); for (let i = 0; i < M; i++) tot[i] += db(Math.max(1e-6, mag[i])); }
    const css = getComputedStyle(document.body), line = css.getPropertyValue('--accent').trim() || '#7fc49c', grid = 'rgba(128,128,128,.25)';
    const y = v => H / 2 - Math.max(-18, Math.min(18, v)) / 18 * (H / 2 - 4 * devicePixelRatio);
    g.clearRect(0, 0, W, H); g.strokeStyle = grid; g.lineWidth = 1;
    for (const hz of [100, 1000, 10000]) { const x = Math.log(hz / 20) / Math.log(1000) * W; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); }
    g.beginPath(); g.moveTo(0, H / 2); g.lineTo(W, H / 2); g.stroke();
    g.fillStyle = 'rgba(128,128,128,.7)'; g.font = `${10 * devicePixelRatio}px system-ui, sans-serif`;
    [[100, '100'], [1000, '1k'], [10000, '10k']].forEach(([hz, t]) => g.fillText(t, Math.log(hz / 20) / Math.log(1000) * W + 3 * devicePixelRatio, H - 4 * devicePixelRatio));
    g.strokeStyle = line; g.lineWidth = 2 * devicePixelRatio; g.beginPath();
    for (let i = 0; i < M; i++) { const x = i / (M - 1) * W; i ? g.lineTo(x, y(tot[i])) : g.moveTo(x, y(tot[i])); } g.stroke();
  }
  // after the inspector draws: the clip panel when an audio clip is selected, the sound section on a video layer
  const rp = renderProps;
  renderProps = function () {
    rp.apply(this, arguments);
    const L = cur();
    if (!L && selClip) { const [T, c] = findClip(selClip); if (T && c) { propsFor = null; Pn.innerHTML = clipHTML(T, c); } }
    else if (L && L.type === 'video' && selLayers().length === 1 && tab === 'props') {
      const anchor = Pn.querySelector('.row[data-row="afadeOut"]')?.closest('.sec') || Pn.querySelector('.row[data-row="mute"]')?.closest('.sec');
      if (anchor) anchor.insertAdjacentHTML('afterend', sectionsHTML(L));
    }
    Pn.querySelectorAll('canvas.afxeq').forEach(drawEQ);
  };
  const setNote = (key, m, o) => { const p = Pn.querySelector(`[data-meas="${key}"]`); if (p && m) p.textContent = key === 'mix' ? mixNote(m) : `${lu(m.lufs)} LUFS, peaks at ${sgn(m.peak)} dB`; };
  const AUDIO_CANCELLED = Symbol('audio work cancelled');
  async function busy(b, label, fn) {
    const t = b?.textContent; if (b) { b.disabled = true; b.textContent = label; }
    try { return await fn(); } catch (e) { if (e.name === 'AbortError') { status(e.message); return AUDIO_CANCELLED; } throw e; }
    finally { if (b && document.body.contains(b)) { b.disabled = false; b.textContent = t; } }
  }
  async function doVoice(o, b) {
    const r = await busy(b, 'Listening…', () => cleanVoice(o)); if (r === AUDIO_CANCELLED) return; refresh();
    status(`Cleaned up ${nameOf(o)}: noise reduction ${r.nr}%${r.hum ? `, ${r.hum} Hz hum taken out` : ''}, a voice EQ, level and de-essing${r.loud ? `, at −18 LUFS (gain ${sgn(r.loud.gain)} dB)` : ''}`);
    return r;
  }
  Pn.addEventListener('click', async e => {
    const b = e.target.closest('[data-afx]'); if (!b) return;
    const act = b.dataset.afx, o = ownerAt(b.dataset.owner);
    if (act === 'measure') {
      if (!o) { const m = await busy(b, 'Measuring…', () => measure(null)); if (m === AUDIO_CANCELLED) return; if (!m) return status('Nothing to measure: add some sound first'); setNote('mix', m); return status(`The mix measures ${lu(m.lufs)} LUFS and peaks at ${sgn(m.peak)} dB`); }
      const m = await busy(b, 'Measuring…', () => measure(o)); if (m === AUDIO_CANCELLED) return; if (!m) return status(`${nameOf(o)} has nothing to measure yet`);
      setNote(keyOf(o), m); return status(`${nameOf(o)} measures ${lu(m.lufs)} LUFS and peaks at ${sgn(m.peak)} dB`);
    }
    if (!o) return;
    if (act === 'voice') return doVoice(o, b);
    if (act === 'bed') { const r = await busy(b, 'Listening…', () => musicBed(o)); if (r === AUDIO_CANCELLED) return; refresh(); return status(`${nameOf(o)} sits under a voice: the middle scooped out, evened out${r.loud ? ', at −28 LUFS' : ''}`); }
    if (act === 'reset') { fxPut(o, null); MEAS.delete(keyOf(o)); liveSet(o); refresh(); return status(`${nameOf(o)} plays as recorded`); }
    if (act === 'hum') { const f = norm(fxGet(o)); f.hum = +b.dataset.v; fxPut(o, f); liveSet(o); refresh(); return status(f.hum ? `Taking out ${f.hum} Hz hum and its harmonics` : 'Hum removal off'); }
    if (act === 'mute') { o.muted = !o.muted; if (isBus(o)) liveSet(o); syncAudio(); return refresh(); }
    if (act === 'busrename') { const to = (await UI.prompt('Rename the bus', o.name, 'Rename'))?.trim(); if (!to) return; commit(); o.name = to; refresh(); return status(`The bus is ${to} now`); }
    if (act === 'busdelete') { commit(); removeBus(o); syncAudio(); refresh(); return status(`Deleted the ${o.name} bus: its tracks go straight to the mix`); }
    if (act === 'duck') { o.duck = !o.duck; syncAudio(); return refresh(); }
  });
  Pn.addEventListener('click', e => {
    const b = e.target.closest('[data-afxmenu]'); if (!b) return; const which = b.dataset.afxmenu, o = ownerAt(b.dataset.owner);
    if (which === 'mix') return UI.menu(b, MIX.map(([v, l]) => ({ value: String(v), label: l })), String(S.mix?.loud ?? null), v => {
      if (v === 'null') delete S.mix; else S.mix = { ...(S.mix || {}), loud: +v }; refresh(); status(v === 'null' ? 'The export plays the mix as it is, limited so it never clips' : `The export brings the whole mix to ${lu(+v)} LUFS`); });
    if (!o) return;
    if (which === 'bus') return UI.menu(b, [{ value: '', label: 'None: straight to the mix' }, ...(S.buses || []).map(B => ({ value: B.id, label: B.name })), { value: '__new', label: 'New bus…', group: 'More' }], o.bus || '', async v => {
      if (v === '__new') { const name = (await UI.prompt('Name the bus', freeBus(), 'Make'))?.trim(); if (!name) return; commit(); const B = newBus(name); o.bus = B.id; }
      else { commit(); if (v) o.bus = v; else delete o.bus; }
      syncAudio(); refresh(); status(o.bus ? `${o.name} plays through the ${busFor(o).name} bus` : `${o.name} goes straight to the mix`); });
    if (which === 'eq') return UI.menu(b, EQS.map(([v, l]) => ({ value: v, label: l })), null, v => {
      const f = norm(fxGet(o)); Object.assign(f, EQS.find(x => x[0] === v)[2]); fxPut(o, f); liveSet(o); refresh(); status(`EQ: ${EQS.find(x => x[0] === v)[1]}`); });
    if (which === 'match') return UI.menu(b, TARGETS.map(([v, , l]) => ({ value: String(v), label: l })), null, async v => {
      const r = await busy(b, 'Measuring…', () => match(o, +v)); if (r === AUDIO_CANCELLED) return; if (!r) return status(`${nameOf(o)} has nothing to measure yet`);
      refresh(); status(`${nameOf(o)} now measures ${lu(+v)} LUFS (gain ${sgn(r.gain)} dB)`); });
  });
  // a typed or dragged volume or pan is a step of its own, once it is set
  Pn.addEventListener('change', e => { if (e.target.dataset?.afxv) commit(); });
  Pn.addEventListener('input', e => {
    const t = e.target, k = t.dataset?.afxp, v = parseFloat(t.value);
    if (t.dataset?.afxv === 'vol') { const T = ownerAt(t.dataset.owner); if (T && !isNaN(v)) { T.volume = Math.max(0, Math.min(1, v / 100)); if (isBus(T)) liveSet(T); syncAudio(); } return; }
    if (t.dataset?.afxv === 'pan') { const T = ownerAt(t.dataset.owner); if (T && !isNaN(v)) { T.pan = Math.max(-100, Math.min(100, Math.round(v))); if (!T.pan) delete T.pan; syncAudio(); const u = t.parentElement.querySelector('.unit'); if (u) u.textContent = v < 0 ? 'L' : v > 0 ? 'R' : ''; } return; }
    if (!k || isNaN(v)) return; const o = ownerAt(t.dataset.owner); if (!o) return;
    const f = norm(fxGet(o)); f[k] = clampF(k, v); fxPut(o, f); liveSet(o);
    Pn.querySelectorAll(`canvas.afxeq[data-owner="${t.dataset.owner}"]`).forEach(drawEQ);
  });

  // A recording to practise on, made here: someone talking in syllables, with the faults a cheap microphone in a real room
  // gives (steady hiss, 60 Hz hum, sharp esses, words louder and quieter), as a WAV data: URL
  async function sampleVoice(dur = 6) {
    const SR = 44100, ctx = new OfflineAudioContext(1, SR * dur, SR), noise = ctx.createBuffer(1, SR * dur, SR), nd = noise.getChannelData(0); let seed = 11;
    for (let i = 0; i < nd.length; i++) nd[i] = (seed = (seed * 16807) % 2147483647) / 2147483647 * 2 - 1;
    const osc = ctx.createOscillator(); osc.type = 'sawtooth'; osc.frequency.value = 125;
    const vg = ctx.createGain(); vg.gain.value = 0; vg.connect(ctx.destination);
    const F = [[730, 1090, 2440], [530, 1840, 2480], [300, 2200, 2950], [570, 840, 2410], [440, 1020, 2240]], forms = [0, 1, 2].map(i => { const b = ctx.createBiquadFilter(); b.type = 'bandpass'; b.Q.value = 9 + i * 2; const g = ctx.createGain(); g.gain.value = 2.2 / (1 + i); osc.connect(b).connect(g).connect(vg); return b; });
    const sib = ctx.createBufferSource(); sib.buffer = noise; const sb = ctx.createBiquadFilter(); sb.type = 'bandpass'; sb.frequency.value = 6800; sb.Q.value = 1.4; const sg = ctx.createGain(); sg.gain.value = 0; sib.connect(sb).connect(sg).connect(ctx.destination);
    const hiss = ctx.createBufferSource(); hiss.buffer = noise; const hg = ctx.createGain(); hg.gain.value = .005; hiss.connect(hg).connect(ctx.destination);
    for (const [f, g] of [[60, .009], [120, .005], [180, .003]]) { const o = ctx.createOscillator(); o.frequency.value = f; const g2 = ctx.createGain(); g2.gain.value = g; o.connect(g2).connect(ctx.destination); o.start(); }
    let t = .7, n = 0;
    while (t < dur - .6) {
      const word = 2 + (n % 3), loud = [.3, .16, .26, .36, .2][n % 5];
      for (let w = 0; w < word && t < dur - .5; w++, n++) {
        if (n % 4 === 1) { sg.gain.setValueAtTime(0, t); sg.gain.linearRampToValueAtTime(.55, t + .02); sg.gain.setValueAtTime(.55, t + .09); sg.gain.linearRampToValueAtTime(0, t + .11); t += .11; }
        const v = F[n % F.length], len = .16 + (n % 3) * .05;
        forms.forEach((b, i) => b.frequency.setValueAtTime(v[i], t));
        osc.frequency.setValueAtTime(110 + 30 * Math.sin(n * 1.3), t); osc.frequency.linearRampToValueAtTime(105 + 25 * Math.sin(n * 1.3 + .8), t + len);
        vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(loud, t + .025); vg.gain.setValueAtTime(loud, t + len - .03); vg.gain.linearRampToValueAtTime(0, t + len); t += len + .04;
      }
      t += .35;
    }
    osc.start(); sib.start(); hiss.start();
    const blob = wavBlob(await ctx.startRendering());
    return new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(blob); });
  }

  // ---------- commands ----------
  const addCmd = (group, label, keys, run) => { const c = { group, label, keys: keys ? keys.split('|') : [], run }; COMMANDS.push(c); for (const k of c.keys) BINDINGS.set(k, c); };
  const ownerNow = () => { const L = cur(); if (L?.type === 'video') return L; const [T] = selClip ? findClip(selClip) : [null]; return T || (tracks().length === 1 ? tracks()[0] : null); };
  addCmd('Sound', 'Clean up voice (noise, hum, EQ, level, de-ess)', '', () => { const o = ownerNow(); if (!o) return status('Select an audio clip or a video layer first'); doVoice(o); });
  addCmd('Sound', 'Measure loudness of the mix', '', async () => { status('Measuring…'); const m = await busy(null, 'Measuring…', () => measure(null)); if (m === AUDIO_CANCELLED) return; if (!m) return status('Nothing to measure: add some sound first'); MEAS.set('mix', m); renderProps(); status(`The mix measures ${lu(m.lufs)} LUFS, loudest moment ${lu(m.short)} LUFS, peaks at ${sgn(m.peak)} dB`); });

  // ---------- for agents ----------
  const AKEY = { gate: 'gate', gate_depth: 'gateRange', noise_reduction: 'nr', hum: 'hum', low_cut: 'lowcut', low: 'low', mid: 'mid', mid_hz: 'midF', presence: 'pres', high: 'high', level: 'level', de_ess: 'deess', gain: 'gain',
    reverb: 'verb', room: 'verbSize', echo: 'echo', echo_ms: 'echoMs', echo_repeats: 'echoFb', pitch: 'pitch',
    drive: 'drive', lo_fi: 'crush', chorus: 'chorus', flanger: 'flanger', phaser: 'phaser', phaser_hz: 'phaserRate', stereo_width: 'width' };
  const fxOut = f => { const o = norm(f), r = {}; for (const [a, k] of Object.entries(AKEY)) r[a] = o[k]; return r; };
  function ownerArg(a) {
    if (a.layer != null) { const L = S.layers.find(l => l.id === +a.layer) || S.layers.find(l => l.name === String(a.layer));
      if (!L) throw new Error(`No layer ${JSON.stringify(a.layer)}. Call get_project for ids.`); if (L.type !== 'video') throw new Error(`${L.name} is a ${L.type} layer; only video layers have their own sound`); return L; }
    if (a.bus != null) { const v = String(a.bus), B = (S.buses || []).find(x => x.id === v || x.name === v); if (!B) throw new Error(`no bus ${JSON.stringify(a.bus)}. Buses: ${(S.buses || []).map(x => x.name).join(', ') || 'none'}`); return B; }
    if (a.track != null) { const ts = tracks(), v = String(a.track), T = ts.find(x => x.id === v) || ts.find(x => x.name === v) || (/^\d+$/.test(v) ? ts[+v - 1] : null);
      if (!T) throw new Error(`no audio track ${JSON.stringify(a.track)}. Tracks: ${ts.map((x, i) => `${i + 1} ${x.name} (${x.id})`).join(', ') || 'none'}`); return T; }
    return null;
  }
  const said = (msg, extra) => { refresh(); status('Agent: ' + msg); return { ok: true, message: msg, ...extra }; };
  const freeBus = () => { let i = (S.buses || []).length + 1, n = `Bus ${i}`; while ((S.buses || []).some(B => B.name === n)) n = `Bus ${++i}`; return n; };
  function newBus(name) { const B = { kind: 'bus', id: 'b' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), name, volume: 1 }; (S.buses ||= []).push(B); return B; }
  function removeBus(B) { for (const T of tracks()) if (T.bus === B.id) delete T.bus; for (const L of S.layers) if (L.p?.bus === B.id) delete L.p.bus; S.buses = (S.buses || []).filter(x => x !== B); if (!S.buses.length) delete S.buses;
    const lb = LV.buses.get(B.id); if (lb) { try { lb.g.disconnect(); lb.ch?.out.disconnect(); } catch (_) {} LV.buses.delete(B.id); } }
  Object.assign(LIVE.ops, {
    clean_audio: async a => {
      if (a.mix_loudness !== undefined) { const v = a.mix_loudness; if (v == null || v === 'off' || v === false) delete S.mix; else { const n = +v; if (!isFinite(n) || n > -5 || n < -40) throw new Error('mix_loudness is a LUFS figure like -14 (online), -16 (podcast) or -23 (broadcast), or "off"'); S.mix = { ...(S.mix || {}), loud: n }; } }
      const o = ownerArg(a);
      if (!o) { if (a.mix_loudness !== undefined) return said(S.mix ? `the export brings the mix to ${S.mix.loud} LUFS` : 'the export plays the mix as it is, limited', { mix_loudness: S.mix?.loud ?? null }); throw new Error('pass track (an audio track id, name or number) or layer (a video layer), or mix_loudness'); }
      const did = [];
      if (a.reset) { fxPut(o, null); did.push('reset'); }
      if (a.preset === 'voice') { const r = await cleanVoice(o); did.push(`cleaned up as a voice: noise reduction ${r.nr}%${r.hum ? `, ${r.hum} Hz hum` : ''}`); }
      else if (a.preset === 'music_bed') { await musicBed(o); did.push('set as music under a voice'); }
      else if (a.preset != null) throw new Error('preset is "voice" or "music_bed"');
      if (a.eq != null) { const e = EQS.find(x => x[0] === String(a.eq)); if (!e) throw new Error(`eq is one of ${EQS.map(x => x[0]).join(', ')}`); const f = norm(fxGet(o)); Object.assign(f, e[2]); fxPut(o, f); did.push(`EQ ${e[1]}`); }
      const f = norm(fxGet(o)); let any = false;
      for (const [ak, k] of Object.entries(AKEY)) if (a[ak] != null) { const v = +a[ak]; if (!isFinite(v)) throw new Error(`${ak} is a number`); if (k === 'hum' && ![0, 50, 60].includes(v)) throw new Error('hum is 0 (off), 50 or 60'); f[k] = k === 'hum' ? v : clampF(k, v); any = true; }
      if (any) { fxPut(o, f); did.push('settings changed'); }
      let m = null; if (a.match_loudness != null) { m = await match(o, +a.match_loudness); if (!m) throw new Error(`${nameOf(o)} has no sound to measure`); did.push(`matched to ${a.match_loudness} LUFS (gain ${sgn(m.gain)} dB)`); }
      liveSet(o);
      return said(`${nameOf(o)}: ${did.join('; ') || 'unchanged'}`, { owner: keyOf(o), settings: fxOut(fxGet(o)), on: on(fxGet(o)), mix_loudness: S.mix?.loud ?? null });
    },
    sound_buses: a => {
      const act = a?.action || 'list', findT = v => { const ts = tracks(), s2 = String(v), T = ts.find(x => x.id === s2) || ts.find(x => x.name === s2) || (/^\d+$/.test(s2) ? ts[+s2 - 1] : null); if (!T) throw new Error(`no audio track ${JSON.stringify(v)}`); return T; };
      const findB = v => { const B = (S.buses || []).find(x => x.id === String(v) || x.name === String(v)); if (!B) throw new Error(`no bus ${JSON.stringify(v)}. Buses: ${(S.buses || []).map(x => x.name).join(', ') || 'none'}`); return B; };
      const out = B => ({ id: B.id, name: B.name, volume: B.volume ?? 1, muted: !!B.muted, tracks: tracks().filter(T => T.bus === B.id).map(T => T.name), settings: fxOut(fxGet(B)) });
      if (act === 'list') return { ok: true, buses: (S.buses || []).map(out) };
      commit();
      if (act === 'new') { const name = String(a?.name || '').trim() || freeBus(); if ((S.buses || []).some(B => B.name === name)) throw new Error(`There is already a bus called ${name}`);
        const B = newBus(name); if (a.volume != null) B.volume = Math.max(0, Math.min(1, +a.volume)); for (const t of [].concat(a?.tracks ?? [])) findT(t).bus = B.id; syncAudio(); return said(`made the ${name} bus`, out(B)); }
      if (act === 'assign') { const B = a?.name == null || a.name === '' ? null : findB(a.name), ts = [].concat(a?.tracks ?? []).map(findT); if (!ts.length) throw new Error('tracks: the tracks to send');
        for (const T of ts) { if (B) T.bus = B.id; else delete T.bus; } syncAudio(); return said(B ? `${ts.map(T => T.name).join(', ')} play through ${B.name}` : `${ts.map(T => T.name).join(', ')} go straight to the mix`, B ? out(B) : {}); }
      if (act === 'set') { const B = findB(a?.name); if (a.volume != null) B.volume = Math.max(0, Math.min(1, +a.volume)); if (a.muted != null) B.muted = !!a.muted; if (a.rename) B.name = String(a.rename); liveSet(B); syncAudio(); return said(`the ${B.name} bus set`, out(B)); }
      if (act === 'delete') { const B = findB(a?.name); removeBus(B); syncAudio(); return said(`deleted the ${B.name} bus`, {}); }
      throw new Error('action is list, new, assign, set or delete');
    },
    measure_loudness: async a => {
      const o = ownerArg(a), m = await measure(o); if (!m) throw new Error('nothing to measure: no sound there yet');
      return { ok: true, what: o ? nameOf(o) : 'the whole mix', lufs: r1(m.lufs), peak_db: r1(m.peak), loudest_moment_lufs: isFinite(m.short) ? r1(m.short) : null, mix_loudness_on_export: S.mix?.loud ?? null, ...(o ? {} : { exported_lufs: r1(m.out.lufs), exported_peak_db: r1(m.out.peak) }) };
    },
  });

  return { DEF, FIELDS, EQS, TARGETS, MIX, norm, on, cleans, fxGet, fxPut, keyOf, ownerBy, busFor, isBus, bind, unbind, balance, input, sourceBuffer, keepPitch, loudness, limit, master, kw,
    measure, match, cleanVoice, musicBed, analyseOwner, clearCache, sampleVoice, clipHTML, sectionsHTML, fxOut, CL, live: LV, get workletReady() { return LV.wk; } };
})();
