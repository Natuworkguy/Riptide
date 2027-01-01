// A synth of your own: Make a synth sound… (the palette, or the instrument menu of Write notes) builds a sound the
// way a synthesizer does, and the piano roll plays it like its own instruments. Two oscillators (sine, triangle, saw,
// square or noise, each an octave, semitones and cents off, and up to seven voices spread in pitch and across the
// stereo for unison), a sub oscillator an octave down, a filter (low, high or band pass) with its resonance, how far
// it follows the keys and its own envelope, the loudness envelope, an LFO that wobbles the pitch, the filter or the
// loudness, drive and room. Start from one of the sounds it comes with (a supersaw, a wobble bass, an acid line, a
// pluck, brass, strings, a pad, a chiptune square and more), play it on the keys shown or the computer's keys, and
// keep it: it is saved with the project, listed under Your synths when writing notes, and every clip that uses it
// is made again when it changes. Agents use make_synth, then write_notes with the synth's name.
const Synth = (() => {
  const WAVES = [['sine', 'Sine'], ['triangle', 'Triangle'], ['sawtooth', 'Saw'], ['square', 'Square'], ['noise', 'Noise']];
  const FILTERS = [['lowpass', 'Low pass'], ['highpass', 'High pass'], ['bandpass', 'Band pass']];
  const LFO_TO = [['none', 'Nothing'], ['pitch', 'Pitch'], ['filter', 'Filter'], ['volume', 'Loudness']];
  const osc = (o = {}) => ({ wave: 'sawtooth', oct: 0, semi: 0, fine: 0, uni: 1, spread: 20, level: .8, ...o });
  const BASE = { o1: osc(), o2: osc({ wave: 'square', oct: -1, level: 0 }), sub: 0, noise: 0, filter: { type: 'lowpass', cut: 2400, res: 1, env: 1.5, track: .5 },
    fenv: { a: .005, d: .35, s: .3, r: .3 }, amp: { a: .005, d: .3, s: .8, r: .25 }, lfo: { rate: 5, to: 'none', depth: .3, wave: 'sine' }, drive: 0, wet: .15, vol: .8 };
  const merge = (a, b) => { const o = JSON.parse(JSON.stringify(a)); for (const [k, v] of Object.entries(b || {})) o[k] = v && typeof v === 'object' && !Array.isArray(v) && o[k] && typeof o[k] === 'object' ? { ...o[k], ...v } : v; return o; };
  const PRESETS = {
    'Supersaw lead': { o1: { uni: 7, spread: 35 }, o2: { wave: 'sawtooth', oct: 1, level: .3, uni: 3, spread: 20 }, filter: { cut: 3500, res: 1.5, env: 1 }, amp: { a: .01, d: .3, s: .85, r: .3 }, wet: .2 },
    'Wobble bass': { o1: { oct: -1, uni: 2, spread: 12 }, o2: { wave: 'square', oct: -2, level: .5 }, sub: .5, filter: { cut: 300, res: 8, env: 0, track: .3 }, lfo: { rate: 3, to: 'filter', depth: .8, wave: 'sine' }, drive: .4, amp: { a: .005, d: .1, s: 1, r: .1 }, wet: 0 },
    'Acid bass': { o1: { oct: -1 }, filter: { cut: 380, res: 14, env: 3.2, track: .2 }, fenv: { a: .002, d: .22, s: .05, r: .1 }, amp: { a: .002, d: .2, s: .7, r: .08 }, drive: .35, wet: 0 },
    'Sub bass': { o1: { wave: 'sine', oct: -1, level: 1 }, o2: { wave: 'triangle', oct: -1, level: .2 }, filter: { cut: 900, res: .7, env: 0 }, amp: { a: .005, d: .2, s: 1, r: .12 }, drive: .15, wet: 0 },
    'Pluck': { o1: { uni: 3, spread: 12 }, o2: { wave: 'square', oct: 1, level: .25 }, filter: { cut: 600, res: 3, env: 3.5 }, fenv: { a: .001, d: .18, s: 0, r: .2 }, amp: { a: .001, d: .45, s: 0, r: .3 }, wet: .25 },
    'Brass': { o1: { uni: 2, spread: 8 }, o2: { wave: 'sawtooth', fine: 7, level: .6 }, filter: { cut: 700, res: 1.2, env: 2.2 }, fenv: { a: .08, d: .4, s: .55, r: .2 }, amp: { a: .04, d: .3, s: .85, r: .18 }, lfo: { rate: 5.5, to: 'pitch', depth: .08 }, wet: .2 },
    'Strings': { o1: { uni: 5, spread: 25 }, o2: { wave: 'sawtooth', oct: 1, level: .2, uni: 3, spread: 20 }, filter: { cut: 2600, res: .8, env: .4 }, fenv: { a: .5, d: 1, s: .8, r: .8 }, amp: { a: .45, d: .5, s: .9, r: .9 }, lfo: { rate: 5, to: 'pitch', depth: .05 }, wet: .35 },
    'Warm pad': { o1: { uni: 5, spread: 30, level: .7 }, o2: { wave: 'triangle', oct: 1, level: .4, uni: 3, spread: 15 }, filter: { cut: 1100, res: 1, env: .8 }, fenv: { a: 1.2, d: 2, s: .6, r: 1.5 }, amp: { a: .9, d: 1, s: .9, r: 1.8 }, wet: .45 },
    'Sweep pad': { o1: { uni: 4, spread: 25 }, o2: { wave: 'square', level: .3, uni: 2, spread: 10 }, filter: { cut: 500, res: 5, env: 1 }, lfo: { rate: .25, to: 'filter', depth: .7 }, amp: { a: .8, d: 1, s: .9, r: 2 }, wet: .5 },
    'Chiptune': { o1: { wave: 'square', level: .7 }, o2: { wave: 'square', oct: 1, level: 0 }, filter: { cut: 12000, res: .5, env: 0 }, amp: { a: .001, d: .1, s: .7, r: .05 }, lfo: { rate: 7, to: 'pitch', depth: .1, wave: 'square' }, wet: 0 },
    'Organ': { o1: { wave: 'sine', level: .7 }, o2: { wave: 'sine', oct: 1, level: .5 }, sub: .5, filter: { cut: 6000, res: .5, env: 0 }, amp: { a: .01, d: .1, s: 1, r: .08 }, lfo: { rate: 6.5, to: 'volume', depth: .15 }, wet: .25 },
    'Soft keys': { o1: { wave: 'triangle', level: .8 }, o2: { wave: 'sine', oct: 1, level: .3 }, filter: { cut: 1800, res: .8, env: 1.2 }, fenv: { a: .002, d: .6, s: .2, r: .4 }, amp: { a: .003, d: 1.2, s: .3, r: .5 }, wet: .3 },
    'Wind': { o1: { level: 0 }, noise: .8, filter: { type: 'bandpass', cut: 900, res: 6, env: 0, track: 1 }, lfo: { rate: .3, to: 'filter', depth: .6 }, amp: { a: .6, d: .5, s: .9, r: 1.2 }, wet: .4 },
  };
  const patchOf = (name, over) => merge(merge(BASE, PRESETS[name] || {}), over || {});
  const clamp = (v, a, b, d) => { const n = +v; return Number.isFinite(n) ? Math.max(a, Math.min(b, n)) : d; };
  // a patch kept to what it can be
  function tidy(P) {
    const p = merge(BASE, P), O = o => ({ wave: WAVES.some(w => w[0] === o.wave) ? o.wave : 'sawtooth', oct: Math.round(clamp(o.oct, -3, 3, 0)), semi: Math.round(clamp(o.semi, -12, 12, 0)), fine: clamp(o.fine, -100, 100, 0),
      uni: Math.round(clamp(o.uni, 1, 7, 1)), spread: clamp(o.spread, 0, 100, 0), level: clamp(o.level, 0, 1, 0) });
    const E = (e, d) => ({ a: clamp(e.a, 0, 10, d.a), d: clamp(e.d, 0, 10, d.d), s: clamp(e.s, 0, 1, d.s), r: clamp(e.r, 0, 10, d.r) });
    return { name: String(P?.name || 'My synth').slice(0, 40), o1: O(p.o1), o2: O(p.o2), sub: clamp(p.sub, 0, 1, 0), noise: clamp(p.noise, 0, 1, 0),
      filter: { type: FILTERS.some(f => f[0] === p.filter.type) ? p.filter.type : 'lowpass', cut: clamp(p.filter.cut, 20, 20000, 2400), res: clamp(p.filter.res, .1, 20, 1), env: clamp(p.filter.env, -4, 6, 0), track: clamp(p.filter.track, 0, 1, .5) },
      fenv: E(p.fenv, BASE.fenv), amp: E(p.amp, BASE.amp), lfo: { rate: clamp(p.lfo.rate, .05, 30, 5), to: LFO_TO.some(l => l[0] === p.lfo.to) ? p.lfo.to : 'none', depth: clamp(p.lfo.depth, 0, 1, .3), wave: ['sine', 'triangle', 'square', 'sawtooth'].includes(p.lfo.wave) ? p.lfo.wave : 'sine' },
      drive: clamp(p.drive, 0, 1, 0), wet: clamp(p.wet, 0, 1, .15), vol: clamp(p.vol, 0, 1, .8) };
  }

  // ----- the sound: one note -----
  const hz = m => 440 * 2 ** ((m - 69) / 12), noises = new WeakMap(), curves = new Map();
  function noiseBuf(c) { let b = noises.get(c); if (b) return b; const n = c.sampleRate * 2; b = new AudioBuffer({ length: n, numberOfChannels: 1, sampleRate: c.sampleRate }); const d = b.getChannelData(0);
    let x = 12345; for (let i = 0; i < n; i++) { x = (Math.imul(x, 1103515245) + 12345) & 0x7fffffff; d[i] = x / 0x3fffffff - 1; } noises.set(c, b); return b; }
  function curve(k) { const key = Math.round(k * 100); if (curves.has(key)) return curves.get(key); const n = 2048, a = new Float32Array(n), g = 1 + k * 12; for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1; a[i] = Math.tanh(g * x) / Math.tanh(g); } curves.set(key, a); return a; }
  function env(param, t, E, base, peak, len) {
    param.setValueAtTime(base, t); param.linearRampToValueAtTime(peak, t + Math.max(.001, E.a)); param.setTargetAtTime(base + (peak - base) * E.s, t + Math.max(.001, E.a), Math.max(.001, E.d) / 3);
    const off = t + Math.max(len, E.a); param.cancelScheduledValues(off); param.setTargetAtTime(base, off, Math.max(.001, E.r) / 4);
  }
  function voice(P) {
    P = tidy(P);
    return (c, o, t, m, len, v) => {
      const f0 = hz(m), srcs = [], filt = c.createBiquadFilter(), amp = c.createGain(), mix = c.createGain();
      filt.type = P.filter.type; filt.Q.value = P.filter.res; filt.frequency.value = Math.max(20, Math.min(20000, P.filter.cut * (f0 / 261.63) ** P.filter.track));
      const total = (P.o1.level + P.o2.level + P.sub + P.noise) || 1; mix.gain.value = 1 / Math.max(1, total);
      const lfo = P.lfo.to !== 'none' && P.lfo.depth > 0 ? c.createOscillator() : null, lg = lfo ? c.createGain() : null;
      if (lfo) { lfo.type = P.lfo.wave; lfo.frequency.value = P.lfo.rate; lfo.connect(lg); srcs.push(lfo); }
      for (const O of [P.o1, P.o2]) {
        if (O.level <= 0) continue;
        if (O.wave === 'noise') { const s = c.createBufferSource(), g = c.createGain(); s.buffer = noiseBuf(c); s.loop = true; g.gain.value = O.level; s.connect(g).connect(mix); srcs.push(s); continue; }
        for (let u = 0; u < O.uni; u++) {
          const x = c.createOscillator(), g = c.createGain(), spread = O.uni > 1 ? (u / (O.uni - 1) - .5) * 2 : 0;
          x.type = O.wave; x.frequency.value = f0 * 2 ** (O.oct + O.semi / 12); x.detune.value = O.fine + spread * O.spread;
          g.gain.value = O.level / Math.sqrt(O.uni);
          if (lfo && P.lfo.to === 'pitch') { const d = c.createGain(); d.gain.value = P.lfo.depth * 100; lg.connect(d).connect(x.detune); }
          if (O.uni > 1 && c.createStereoPanner) { const pn = c.createStereoPanner(); pn.pan.value = spread * .8; x.connect(g).connect(pn).connect(mix); } else x.connect(g).connect(mix);
          srcs.push(x);
        }
      }
      if (P.sub > 0) { const x = c.createOscillator(), g = c.createGain(); x.type = 'sine'; x.frequency.value = f0 / 2 * 2 ** P.o1.oct; g.gain.value = P.sub; x.connect(g).connect(mix); srcs.push(x); }
      if (P.noise > 0) { const s = c.createBufferSource(), g = c.createGain(); s.buffer = noiseBuf(c); s.loop = true; g.gain.value = P.noise; s.connect(g).connect(mix); srcs.push(s); }
      // the filter's own envelope, in cents over its cutoff, and the LFO on it
      if (P.filter.env) env(filt.detune, t, P.fenv, 0, P.filter.env * 1200, len);
      if (lfo && P.lfo.to === 'filter') { const d = c.createGain(); d.gain.value = P.lfo.depth * 2400; lg.connect(d).connect(filt.detune); }
      let chain = filt;
      if (P.drive > 0) { const ws = c.createWaveShaper(); ws.curve = curve(P.drive); ws.oversample = '2x'; filt.connect(ws); chain = ws; }
      if (lfo && P.lfo.to === 'volume') { const tg = c.createGain(), d = c.createGain(); tg.gain.value = 1 - P.lfo.depth / 2; d.gain.value = P.lfo.depth / 2; lg.connect(d).connect(tg.gain); chain.connect(tg); chain = tg; }
      mix.connect(filt); chain.connect(amp).connect(o);
      env(amp.gain, t, P.amp, 0.0001, .45 * P.vol * v, len);
      const end = t + Math.max(len, P.amp.a) + P.amp.r * 1.6 + .25;
      for (const s of srcs) { s.start(t); s.stop(end); }
      return { g: amp, s: srcs };
    };
  }

  // ----- the project's synths, as instruments of the piano roll -----
  const all = () => Object.entries(S.synths || {});
  const idOf = inst => /^synth:/.test(String(inst || '')) ? String(inst).slice(6) : null;
  const find = x => { if (x == null) return null; const s = String(x), id = idOf(s) || s; if (S.synths?.[id]) return id; const e = all().find(([, p]) => p.name.toLowerCase() === s.toLowerCase()); return e ? e[0] : null; };
  const esc = x => String(x ?? '').replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
  (window.INSTRUMENTS ||= []).push({
    has: inst => !!(idOf(inst) && S.synths?.[idOf(inst)]),
    voice: inst => voice(S.synths[idOf(inst)]),
    name: inst => S.synths?.[idOf(inst)]?.name || 'Synth',
    wet: inst => S.synths?.[idOf(inst)]?.wet,
    options: cur => `<optgroup label="Your synths">${all().map(([id, p]) => `<option value="synth:${id}"${cur === 'synth:' + id ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}<option value="@synth">Make a synth sound…</option>${idOf(cur) ? '<option value="@synth-edit">Change this synth…</option>' : ''}</optgroup>`,
    command: v => v === '@synth' || v === '@synth-edit',
    run: (v, M, done) => edit(v === '@synth-edit' ? idOf(M.inst) : null, id => done('synth:' + id)),
    resolve: x => { const id = find(x); return id ? 'synth:' + id : null; },
  });
  // clips made from a synth are made again when it changes
  async function remake(id) {
    if (typeof Melody === 'undefined') return 0; let n = 0;
    for (const T of tracks()) for (const c of T.clips) if (c.melody?.inst === 'synth:' + id) { await Melody.put(c.melody, c.id, c.start); n++; }
    return n;
  }

  // ----- the editor -----
  const LABELS = { wave: 'Wave', oct: 'Octave', semi: 'Semitones', fine: 'Cents', uni: 'Voices', spread: 'Spread', level: 'Level', type: 'Kind', cut: 'Cutoff Hz', res: 'Resonance', env: 'Envelope', track: 'Follows keys',
    a: 'Attack s', d: 'Decay s', s: 'Sustain', r: 'Release s', rate: 'Rate Hz', to: 'Moves', depth: 'Depth', sub: 'Sub', noise: 'Noise', drive: 'Drive', wet: 'Room', vol: 'Volume' };
  const RANGES = { oct: [-3, 3, 1], semi: [-12, 12, 1], fine: [-100, 100, 1], uni: [1, 7, 1], spread: [0, 100, 1], level: [0, 1, .01], cut: [20, 20000, 1], res: [.1, 20, .1], env: [-4, 6, .1], track: [0, 1, .01],
    a: [0, 4, .001], d: [0, 4, .01], s: [0, 1, .01], r: [0, 6, .01], rate: [.05, 20, .01], depth: [0, 1, .01], sub: [0, 1, .01], noise: [0, 1, .01], drive: [0, 1, .01], wet: [0, 1, .01], vol: [0, 1, .01] };
  let ac = null; const ctx = () => { ac ||= new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume(); return ac; };
  function edit(id = null, done = null) {
    let P = tidy(id && S.synths?.[id] ? S.synths[id] : { ...patchOf('Supersaw lead'), name: 'My synth' }); const held = new Map();
    const w = document.createElement('div'); w.className = 'modal-wrap';
    const ctl = (sec, k, v) => {
      if (k === 'wave') return `<label class="sy-f"><span>${LABELS[k]}</span><select class="mfield" data-s="${sec}" data-k="${k}">${WAVES.map(([a, b]) => `<option value="${a}"${a === v ? ' selected' : ''}>${b}</option>`).join('')}</select></label>`;
      if (k === 'type') return `<label class="sy-f"><span>${LABELS[k]}</span><select class="mfield" data-s="${sec}" data-k="${k}">${FILTERS.map(([a, b]) => `<option value="${a}"${a === v ? ' selected' : ''}>${b}</option>`).join('')}</select></label>`;
      if (k === 'to') return `<label class="sy-f"><span>${LABELS[k]}</span><select class="mfield" data-s="${sec}" data-k="${k}">${LFO_TO.map(([a, b]) => `<option value="${a}"${a === v ? ' selected' : ''}>${b}</option>`).join('')}</select></label>`;
      if (k === 'wave2') return '';
      // the cutoff slides by octaves, as a synth's knob turns
      if (k === 'cut') return `<label class="sy-f"><span>${LABELS[k]}</span><input type="range" min="0" max="1000" step="1" value="${Math.round(Math.log(v / 20) / Math.log(1000) * 1000)}" data-s="${sec}" data-k="${k}" data-log="1"><output>${fmt(k, v)}</output></label>`;
      const [lo, hi, st] = RANGES[k]; return `<label class="sy-f"><span>${LABELS[k]}</span><input type="range" min="${lo}" max="${hi}" step="${st}" value="${v}" data-s="${sec}" data-k="${k}"><output>${fmt(k, v)}</output></label>`;
    };
    const fmt = (k, v) => k === 'cut' ? (v >= 1000 ? (v / 1000).toFixed(1) + 'k' : Math.round(v)) : ['oct', 'semi', 'uni'].includes(k) ? String(Math.round(v)) : k === 'fine' || k === 'spread' ? Math.round(v) : (+v).toFixed(2);
    const box = (title, sec, keys, obj) => `<div class="sy-box"><div class="sy-h">${title}</div>${keys.map(k => ctl(sec, k, obj[k])).join('')}</div>`;
    function html() {
      return `<div class="modal synthed"><h3>${id ? 'Change the synth' : 'Make a synth sound'}</h3>
        <div class="sy-top"><label class="sy-f wide"><span>Name</span><input class="mfield" data-k="name" value="${esc(P.name)}"></label>
          <label class="sy-f wide"><span>Start from</span><select class="mfield" data-k="preset"><option value="">Pick a sound…</option>${Object.keys(PRESETS).map(n => `<option>${esc(n)}</option>`).join('')}</select></label></div>
        <div class="sy-grid">${box('Oscillator 1', 'o1', ['wave', 'oct', 'semi', 'fine', 'uni', 'spread', 'level'], P.o1)}${box('Oscillator 2', 'o2', ['wave', 'oct', 'semi', 'fine', 'uni', 'spread', 'level'], P.o2)}
          ${box('Filter', 'filter', ['type', 'cut', 'res', 'env', 'track'], P.filter)}${box('Filter envelope', 'fenv', ['a', 'd', 's', 'r'], P.fenv)}
          ${box('Loudness', 'amp', ['a', 'd', 's', 'r'], P.amp)}${box('LFO', 'lfo', ['to', 'rate', 'depth'], P.lfo)}${box('More', '', ['sub', 'noise', 'drive', 'wet', 'vol'], P)}</div>
        <canvas class="sy-keys"></canvas>
        <p class="sy-tip">Click the keys, or play A W S E D F T G Y H U J K on your computer's keys (Z and X for an octave down or up).</p>
        <div class="mbtns"><button class="btn primary" data-a="ok">${id ? 'Keep the changes' : 'Keep this synth'}</button><button class="btn" data-a="x">Cancel</button></div></div>`;
    }
    w.innerHTML = html(); document.body.appendChild(w);
    const kb = () => w.querySelector('.sy-keys'); let oct = 0;
    const LO = 48, N = 25, WHITE = [0, 2, 4, 5, 7, 9, 11];
    function drawKeys() {
      const cv = kb(), dpr = devicePixelRatio || 1, W = cv.clientWidth || 600, H = 70; cv.width = W * dpr; cv.height = H * dpr; const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const whites = []; for (let m = LO; m < LO + N; m++) if (WHITE.includes(m % 12)) whites.push(m); const kw = W / whites.length;
      whites.forEach((m, i) => { g.fillStyle = held.has(m + 12 * oct) ? '#b9a6ff' : '#ececf0'; g.fillRect(i * kw + 1, 0, kw - 2, H); if (m % 12 === 0) { g.fillStyle = '#555'; g.font = '10px Inter, sans-serif'; g.fillText('C' + (Math.floor(m / 12) - 1 + oct), i * kw + 5, H - 8); } });
      whites.forEach((m, i) => { if ([0, 2, 5, 7, 9].includes(m % 12) && m + 1 < LO + N) { g.fillStyle = held.has(m + 1 + 12 * oct) ? '#7c4dff' : '#1b1b1e'; g.beginPath(); g.roundRect((i + 1) * kw - kw * .3, 0, kw * .6, H * .6, [0, 0, 3, 3]); g.fill(); } });
      return { kw, whites, H };
    }
    const keyAt = (x, y) => { const { kw, whites, H } = drawKeys(), i = Math.floor(x / kw), m = whites[i]; if (m == null) return null;
      if (y < H * .6) { const fx = x / kw - i; if (fx > .7 && [0, 2, 5, 7, 9].includes(m % 12)) return m + 1; if (fx < .3 && i > 0 && [0, 2, 5, 7, 9].includes(whites[i - 1] % 12)) return whites[i - 1] + 1; } return m; };
    function down(m) { if (held.has(m)) return; const c = ctx(); held.set(m, voice(P)(c, c.destination, c.currentTime + .01, m, 30, .8)); drawKeys(); }
    function up(m) { const h = held.get(m); if (!h) return; held.delete(m); const c = ctx(), t = c.currentTime; h.g.gain.cancelScheduledValues(t); h.g.gain.setTargetAtTime(0.0001, t, Math.max(.01, P.amp.r) / 4); for (const s of h.s) try { s.stop(t + P.amp.r * 1.6 + .2); } catch { /* already stopped */ } drawKeys(); }
    let mouse = null;
    w.addEventListener('pointerdown', e => { if (!e.target.classList.contains('sy-keys')) return; const r = e.target.getBoundingClientRect(), m = keyAt(e.clientX - r.left, e.clientY - r.top); if (m == null) return; mouse = m + 12 * oct; down(mouse); });
    addEventListener('pointerup', function pu() { if (mouse != null) { up(mouse); mouse = null; } if (!w.isConnected) removeEventListener('pointerup', pu); });
    const KEYS = 'awsedftgyhujk';
    w.addEventListener('keydown', e => { if (e.target.matches('input[type=text], input:not([type]), select') || e.repeat) return; const i = KEYS.indexOf(e.key.toLowerCase()); if (i >= 0) { e.preventDefault(); down(60 + 12 * oct + i); return; }
      if (e.key === 'z' || e.key === 'x') { oct = Math.max(-2, Math.min(2, oct + (e.key === 'x' ? 1 : -1))); drawKeys(); } });
    w.addEventListener('keyup', e => { const i = KEYS.indexOf(e.key.toLowerCase()); if (i >= 0) for (const o2 of [-2, -1, 0, 1, 2]) up(60 + 12 * o2 + i); });
    w.tabIndex = -1; w.focus(); requestAnimationFrame(drawKeys);
    w.addEventListener('input', e => { const k = e.target.dataset.k, s = e.target.dataset.s; if (!k || k === 'preset') return;
      if (k === 'name') { P.name = e.target.value; return; }
      const v = e.target.dataset.log ? Math.round(20 * 1000 ** (+e.target.value / 1000)) : e.target.type === 'range' ? +e.target.value : e.target.value; if (s) P[s][k] = v; else P[k] = v; P = tidy(P);
      const out = e.target.parentElement.querySelector('output'); if (out) out.textContent = fmt(k, v); });
    w.addEventListener('change', e => { if (e.target.dataset.k !== 'preset' || !e.target.value) return; const name = P.name; P = tidy({ ...patchOf(e.target.value), name: name === 'My synth' || Object.keys(PRESETS).includes(name) ? e.target.value : name });
      w.innerHTML = html(); requestAnimationFrame(drawKeys); const c = ctx(); voice(P)(c, c.destination, c.currentTime + .02, 60, .6, .8); });
    w.addEventListener('click', async e => { const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return;
      for (const m of [...held.keys()]) up(m);
      if (a === 'x') { w.remove(); return; }
      const nid = id || 'y' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5); (S.synths ||= {})[nid] = tidy(P);
      w.remove(); const n = id ? await remake(nid) : 0; commit(); refresh(); status(id ? `${P.name} changed${n ? `; ${n} clip${n === 1 ? '' : 's'} made again` : ''}` : `${P.name} kept: pick it under Your synths when writing notes`); done?.(nid); });
  }
  document.head.appendChild(Object.assign(document.createElement('style'), { textContent: `
    .synthed{width:min(980px,calc(100vw - 40px))}.synthed .sy-top{display:flex;flex-wrap:wrap;gap:12px;margin:14px 0}
    .synthed .sy-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:12px;margin-bottom:14px}
    .synthed .sy-box{border:1px solid var(--line-2);border-radius:8px;padding:10px 12px;display:flex;flex-direction:column;gap:8px}
    .synthed .sy-h{font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--dim);margin-bottom:2px}
    .synthed .sy-f{display:grid;grid-template-columns:76px 1fr 38px;align-items:center;gap:8px;font-size:12px;color:var(--dim)}
    .synthed .sy-f select{grid-column:2 / 4;margin:0;height:26px}.synthed .sy-f input[type=range]{width:100%;margin:0;accent-color:var(--accent)}
    .synthed .sy-f output{font-variant-numeric:tabular-nums;text-align:right;color:var(--fg, #ddd)}
    .synthed .sy-f.wide{grid-template-columns:76px 220px}.synthed .sy-f.wide input,.synthed .sy-f.wide select{grid-column:2;margin:0;height:28px}
    .synthed .sy-keys{display:block;width:100%;height:70px;border-radius:6px;cursor:pointer;touch-action:none}
    .synthed .sy-tip{margin:10px 0 14px;color:var(--dim);font-size:12px}.synthed .mbtns{justify-content:flex-start;gap:8px}` }));
  COMMANDS.push({ group: 'Sound', label: 'Make a synth sound…', keys: [], run: () => edit() });
  LIVE.ops.make_synth = async a => {
    a ||= {}; if (a.preset != null && !PRESETS[a.preset]) throw new Error(`preset is one of ${Object.keys(PRESETS).join(', ')}`);
    const id0 = a.synth != null ? find(a.synth) : null; if (a.synth != null && !id0) throw new Error(`No synth ${JSON.stringify(a.synth)}`);
    const base = id0 ? S.synths[id0] : patchOf(a.preset || 'Supersaw lead');
    const over = {}; for (const k of ['o1', 'o2', 'filter', 'fenv', 'amp', 'lfo']) if (a[k] && typeof a[k] === 'object') over[k] = a[k];
    for (const k of ['sub', 'noise', 'drive', 'wet', 'vol']) if (a[k] != null) over[k] = +a[k];
    const name = a.name || (id0 ? base.name : a.preset || 'My synth'), P = tidy({ ...merge(base, over), name });
    const id = id0 || 'y' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5); (S.synths ||= {})[id] = P;
    const n = id0 ? await remake(id) : 0; commit(); refresh();
    return { ok: true, synth: id, name: P.name, instrument: 'synth:' + id, remade_clips: n, patch: P };
  };
  return { PRESETS, voice, tidy, patchOf, edit, find };
})();
