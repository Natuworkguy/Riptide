// ---------- launch films ----------
// A product launch film, the kind that opens a launch page or a crowdfunding campaign, made from a script of beats:
// the product floating in a studio under rim light, a title typed in over a scrolling log, spec callouts boxed in
// corner brackets with a line to the part they name, an x-ray of its insides, its screen up close, someone using it
// in a room, a park or a street, a floating panel, a big number, typed credits and an end card; glitch cuts, a synth
// bed and the sounds of type. 16:9, 1920 x 1080.
// Everything it makes is ordinary layers, 3D worlds, cameras, keys, captions and audio clips, to change afterwards.
const Launch = (() => {
  const T = window.RiptideThree;
  if (!T || typeof World === 'undefined' || typeof Product === 'undefined' || !Product || typeof Shorts === 'undefined' || !Shorts) return null;
  const M = World.M, A = Shorts.audio;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), r2 = v => Math.round(v * 100) / 100, r3 = v => Math.round(v * 1000) / 1000, r4 = v => Math.round(v * 10000) / 10000;
  const D2R = Math.PI / 180, MONO = 'JetBrains Mono';
  const html = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const num = (v, d) => (v === undefined || v === null || v === '' || !isFinite(+v)) ? d : +v;

  // ----- the looks -----
  const LOOKS = {
    // VIDEO STYLE: Launch film, Terminal
    terminal: {
      label: 'Terminal: black and one bright colour',
      about: 'The product floating on black under hard rim light, titles typed in monospace over a scrolling log, spec callouts in corner brackets with a line to the part, an x-ray of its insides, glitch cuts, a driving synth bed and credits typed like a script.',
      bg: '#000000', ink: '#f2f2f2', dim: '#8e8e8e', panel: '#0c0c0d', line: '#2c2c2e', accent: '#ff7a1a', font: MONO, display: MONO,
      studio: { backdrop: '#020202', floor: 'satin', sky: 'space', sunPower: 6, exposure: 0, bloom: 24, grain: 10, fringe: 3, rig: 'rim' },
      layer: { contrast: 108, sat: 104, vig: 22 },
      glitch: true, music: 'drive', cut: 'glitch', caption: '#f2f2f2',
    },
    // VIDEO STYLE: Launch film, Clean
    clean: {
      label: 'Clean: a bright white studio',
      about: 'The product on a white sweep under soft light, quiet titles that fade up, spec callouts with a thin line to the part, an x-ray in the accent colour, soft cuts, a light plucked bed and an end card.',
      bg: '#f3f2ef', ink: '#141414', dim: '#6d6d6d', panel: '#ffffff', line: '#d8d5cf', accent: '#2f6bff', font: MONO, display: 'Inter',
      studio: { backdrop: '#efede9', floor: 'paper', sky: 'studio', sunPower: 12, exposure: -.1, bloom: 8, grain: 3, fringe: 0, rig: 'soft' },
      layer: { contrast: 103, sat: 100, vig: 6 },
      glitch: false, music: 'bright', cut: 'whoosh', caption: '#141414',
    },
  };
  // VIDEO STYLE: Reveal (a premium product reveal on black; beats fold, detail, sweep and title below)
  LOOKS.reveal = {
    label: 'Reveal: a premium product on black',
    about: 'A slow, quiet reveal: the product in near darkness, lines of light sliding over its metal and glass, macro shots along its edges with the background melting away, a phone opening on its hinge as its screen comes on, big soft titles that settle into place, dips to black between shots and a swelling score with a low hit.',
    bg: '#000000', ink: '#f5f5f7', dim: '#8a8a90', panel: '#0d0d0f', line: '#2a2a2e', accent: '#d9dde4', font: 'Inter', display: 'Inter',
    studio: { backdrop: '#000000', floor: 'paint', sky: 'space', sunPower: 4, exposure: -.05, bloom: 18, grain: 5, fringe: 1, rig: 'rim' },
    layer: { contrast: 106, sat: 100, vig: 26 },
    glitch: false, music: 'swell', cut: 'air', caption: '#f5f5f7', captions: false, dip: true, soft: true,
  };
  const LOOK_LIST = Object.entries(LOOKS).map(([k, l]) => [k, l.label]);

  // ----- the beats -----
  const TYPES = {
    open: { label: 'Opening: a glitch in, the title typed over a scrolling log, the product booting', min: 4.2 },
    hero: { label: 'Hero: the product floating, the camera moving round it', min: 2.6 },
    spec: { label: 'Spec: a close-up of a part, a callout with a line to it', min: 3.2 },
    inside: { label: 'Inside: an x-ray of it, one part lit, a callout on it', min: 3.6 },
    screen: { label: 'Screen: its screen up close, changing', min: 2.6 },
    use: { label: 'In use: someone using it in a room, a park, a street, a lab or a warehouse', min: 2.8 },
    panel: { label: 'Panel: a floating card of lines, over the product', min: 3 },
    stat: { label: 'Stat: one big number counting up', min: 2.2 },
    credits: { label: 'Credits: who made it, typed like a script', min: 3 },
    end: { label: 'End card: the name, a line, a call to act and a date', min: 4 },
    fold: { label: 'Fold: a folding phone opening (or shutting) on its hinge, its screen coming on', min: 3.4 },
    detail: { label: 'Detail: a macro shot gliding along one part, the rest out of focus, a line of light passing', min: 2.6 },
    sweep: { label: 'Sweep: the product in near darkness, a line of light sliding across it', min: 3 },
    title: { label: 'Title: words alone, a small line over a big one, settling into place', min: 2.6 },
  };
  const MOVES = [['orbit', 'Orbit: round it'], ['push', 'Push: in towards it'], ['rise', 'Rise: from low to high'], ['slide', 'Slide: across it']];
  // where on a product a callout points, as parts of its width, height and depth from the middle of its base; and
  // where the camera stands to see it: degrees round (0 in front, + to its right) and up
  const SPOTS = {
    screen: { at: [0, .69, .5], az: 12, el: 8, label: 'The screen' },
    dial: { at: [0, .29, .5], az: -14, el: 12, label: 'The dial' },
    buttons: { at: [.27, .1, .5], az: 20, el: 16, label: 'The buttons' },
    light: { at: [.36, .93, .5], az: 18, el: 22, label: 'The status light' },
    ports: { at: [-.04, 1, 0], az: 22, el: 52, label: 'The ports on top' },
    aerial: { at: [.3, 1.22, -.1], az: 26, el: 14, label: 'The aerial' },
    side: { at: [.5, .5, 0], az: 68, el: 8, label: 'The side' },
    top: { at: [0, 1, 0], az: 15, el: 58, label: 'The top' },
    front: { at: [0, .5, .5], az: 10, el: 6, label: 'The front' },
    base: { at: [0, .06, .5], az: 10, el: -4, label: 'The base' },
    back: { at: [0, .5, -.5], az: 165, el: 10, label: 'The back' },
  };
  // the insides, for the x-ray (a handheld device's)
  const INSIDE = { chip: [-.12, .52, .1], radio: [.05, .79, .15], battery: [0, .2, -.2], ports: [-.04, .955, .05] };

  // ----- reading a script -----
  const plain = A.plain;
  function check(src) {
    const sc = typeof src === 'string' ? JSON.parse(src) : structuredClone(src || {});
    if (!LOOKS[sc.look]) sc.look = 'terminal';
    sc.name = String(sc.name || 'Pocket Lab').slice(0, 40);
    const pr = sc.product && typeof sc.product === 'object' ? sc.product : {};
    if (pr.kind && !Product.KINDS[pr.kind]) throw new Error(`product.kind must be one of ${Object.keys(Product.KINDS).join(', ')}`);
    sc.product = { kind: 'device', ...pr };
    sc.beats = (Array.isArray(sc.beats) ? sc.beats : []).filter(b => b && typeof b === 'object');
    if (!sc.beats.length) throw new Error('A launch film needs beats: each with a "type" (open, hero, spec, inside, screen, use, panel, stat, credits, end)');
    if (sc.beats.length > 40) throw new Error('A launch film can have up to 40 beats');
    for (const b of sc.beats) {
      if (!TYPES[b.type]) throw new Error(`"${b.type}" is not a kind of beat: use ${Object.keys(TYPES).join(', ')}`);
      if (b.type === 'spec' && !b.title) throw new Error('A spec beat needs a "title"');
      const spots = { ...SPOTS, ...(Product.KIND_SPOTS[sc.product.kind] || {}) };
      if ((b.type === 'spec' || b.type === 'detail') && b.at != null && !spots[b.at] && !Array.isArray(b.at)) throw new Error(`"at" is one of ${Object.keys(spots).join(', ')}, or [x, y, z] in metres on the product`);
      if (b.type === 'fold' && sc.product.kind !== 'phone') throw new Error('A fold beat needs a folding phone ("product": {"kind": "phone"}): it is the one with a hinge');
      if (b.type === 'title' && !(b.big || b.title || sc.name)) throw new Error('A title beat needs "big": the words to show big');
      if (b.type === 'inside' && b.part && !INSIDE[b.part]) throw new Error(`"part" is one of ${Object.keys(INSIDE).join(', ')}`);
      if (b.type === 'inside' && sc.product.kind !== 'device') throw new Error('An inside beat needs a handheld device ("product": {"kind": "device"}): it is the one with insides to show');
      if (b.type === 'use' && b.set && !Shorts.SETS[b.set]) throw new Error(`"set" is one of ${Object.keys(Shorts.SETS).join(', ')}`);
      if (b.type === 'stat' && !b.big) throw new Error('A stat beat needs "big": the number, like "12 h"');
      if (b.type === 'credits' && !(Array.isArray(b.roles) && b.roles.length)) throw new Error('A credits beat needs "roles": [["Hardware", "A. Rivera"], ...]');
      b.rows = (Array.isArray(b.rows) ? b.rows : []).filter(r => Array.isArray(r) && r.length >= 2).slice(0, 4).map(r => [String(r[0]).slice(0, 14), String(r[1]).slice(0, 26)]);
    }
    return sc;
  }

  // ----- the sounds -----
  const { noise, play, env, chain, filt, tone, gainOf, NOTE } = A;
  const SFX = {
    ...A.SFX,
    // a low boom with a click on top: under a title landing
    sub: [1.4, ac => { const o = tone(ac, 'sine', 70, 0, 1.4); o.frequency.exponentialRampToValueAtTime(31, 1.1);
      chain(ac, o, env(gainOf(ac), [[0, 1], [1.35, .001, 1]]), ac.destination);
      chain(ac, play(ac, noise(ac, .05, 31)), filt(ac, 'highpass', 1800), env(gainOf(ac), [[0, .5], [.05, 0]]), ac.destination); }],
    // a soft rush of air: a slow cut, or something turning past the lens
    air: [.9, ac => { const bp = filt(ac, 'bandpass', 400, .8); bp.frequency.setValueAtTime(300, 0); bp.frequency.exponentialRampToValueAtTime(1500, .45); bp.frequency.exponentialRampToValueAtTime(380, .9);
      chain(ac, play(ac, noise(ac, .9, 53)), bp, env(gainOf(ac), [[0, 0], [.42, .42], [.9, 0]]), ac.destination); }],
    // a hinge closing home: a damped click with a little body under it
    hinge: [.5, ac => { chain(ac, play(ac, noise(ac, .02, 59)), filt(ac, 'bandpass', 3200, 2), env(gainOf(ac), [[0, .8], [.02, 0]]), ac.destination);
      const o = tone(ac, 'sine', 180, 0, .3); o.frequency.exponentialRampToValueAtTime(90, .2); chain(ac, o, env(gainOf(ac), [[0, .5], [.28, .001, 1]]), ac.destination);
      chain(ac, play(ac, noise(ac, .3, 61)), filt(ac, 'lowpass', 900), env(gainOf(ac), [[.01, .18], [.3, 0]]), ac.destination); }],
    // a deep, wide hit with a tail: a title landing in a reveal
    boom: [2.6, ac => { const o = tone(ac, 'sine', 62, 0, 2.6); o.frequency.exponentialRampToValueAtTime(30, 2.2);
      chain(ac, o, env(gainOf(ac), [[0, 0], [.012, 1], [2.5, .001, 1]]), ac.destination);
      const n = noise(ac, 2.6, 67); chain(ac, play(ac, n), filt(ac, 'lowpass', 600, .7), env(gainOf(ac), [[0, .55], [.2, .2], [2.6, 0]]), ac.destination);
      chain(ac, play(ac, noise(ac, .06, 71)), filt(ac, 'highpass', 2500), env(gainOf(ac), [[0, .35], [.06, 0]]), ac.destination); }],
    // a short bright blip: a callout coming on
    blip: [.18, ac => { for (const [t, f] of [[0, 1320], [.07, 1980]]) chain(ac, tone(ac, 'sine', f, t, .1), env(gainOf(ac), [[t, 0], [t + .005, .3], [t + .09, 0]]), ac.destination); }],
  };
  const MUSIC = {
    // 112 beats a minute in A minor: a kick, off-beat hats, a sub bass on the chord, a sixteenth-note arpeggio, a pad;
    // all of it behind a filter that opens over the first bars
    drive: (ac, len, open = 4) => {
      const beat = 60 / 112, bus = filt(ac, 'lowpass', 300, .7); chain(ac, bus, gainOf(ac, .9), ac.destination);
      bus.frequency.setValueAtTime(320, 0); bus.frequency.exponentialRampToValueAtTime(9000, Math.max(.5, open));
      const chords = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]], hat = noise(ac, .04, 41);
      for (let i = 0, t = 0; t < len; i++, t = i * beat) {
        const ch = chords[Math.floor(i / 8) % 4];
        if (t >= open * .8) { const k = tone(ac, 'sine', 150, t, .3); k.frequency.exponentialRampToValueAtTime(42, t + .22); chain(ac, k, env(gainOf(ac), [[t, .95], [t + .28, .001, 1]]), ac.destination); }
        chain(ac, play(ac, hat, t + beat / 2), filt(ac, 'highpass', 7000), gainOf(ac, .16), bus);
        const b = tone(ac, 'sawtooth', NOTE(ch[0] - 24), t, beat); chain(ac, b, filt(ac, 'lowpass', 260, 4), env(gainOf(ac), [[t, 0], [t + .02, .34], [t + beat - .03, .24], [t + beat, 0]]), bus);
        for (let s = 0; s < 4; s++) { const ts = t + s * beat / 4, n = ch[s % 3] + (s === 3 ? 12 : 0);
          chain(ac, tone(ac, 'square', NOTE(n + 12), ts, beat / 4), filt(ac, 'lowpass', 2400), env(gainOf(ac), [[ts, 0], [ts + .005, .05], [ts + beat / 4 - .01, 0]]), bus); }
      }
      for (let t = 0, i = 0; t < len; t += beat * 8, i++) for (const n of chords[i % 4]) {
        const o = tone(ac, 'sawtooth', NOTE(n), t, beat * 8.3); chain(ac, o, filt(ac, 'lowpass', 900, .5), env(gainOf(ac), [[t, 0], [t + 1, .045], [t + beat * 8, .04], [t + beat * 8.3, 0]]), bus);
      }
    },
    // slow and wide: string-like pads in D minor that swell bar by bar behind a filter opening over the film, a low pulse
    // under each bar, a few high bell notes, and the last bars rising
    swell: (ac, len) => {
      const bar = 60 / 66 * 4, bus = filt(ac, 'lowpass', 500, .6); chain(ac, bus, gainOf(ac, .85), ac.destination);
      bus.frequency.setValueAtTime(500, 0); bus.frequency.exponentialRampToValueAtTime(4800, Math.max(1, len * .85));
      const chords = [[50, 57, 62, 65], [46, 53, 58, 62], [41, 53, 57, 60], [48, 55, 60, 64]];
      for (let t = 0, i = 0; t < len; t += bar, i++) {
        const ch = chords[i % 4], lift = Math.min(1, .45 + t / Math.max(1, len) * .7);
        for (const n of ch) for (const det of [-7, 0, 7]) {
          const o = tone(ac, 'sawtooth', NOTE(n) * Math.pow(2, det / 1200), t, bar + .6);
          chain(ac, o, env(gainOf(ac), [[t, 0], [t + bar * .55, .032 * lift], [t + bar, .026 * lift], [t + bar + .6, 0]]), bus);
        }
        const sub = tone(ac, 'sine', NOTE(ch[0] - 12), t, bar); chain(ac, sub, env(gainOf(ac), [[t, 0], [t + .05, .32 * lift], [t + bar * .9, .12], [t + bar, 0]]), ac.destination);
        if (i % 2 === 1) for (const [k, n] of [[0, ch[2] + 24], [.75, ch[3] + 12], [1.5, ch[1] + 24]]) { const ts = t + k * bar / 2;
          chain(ac, tone(ac, 'sine', NOTE(n), ts, 1.6), env(gainOf(ac), [[ts, 0], [ts + .01, .05], [ts + 1.6, .001, 1]]), ac.destination); }
      }
    },
    // 100 beats a minute in C: plucked notes on a major progression, a soft kick and a shaker
    bright: (ac, len) => {
      const beat = 60 / 100, chords = [[60, 64, 67, 72], [57, 60, 64, 69], [53, 57, 60, 65], [55, 59, 62, 67]], sh = noise(ac, .06, 43);
      for (let i = 0, t = 0; t < len; i++, t = i * beat / 2) {
        const ch = chords[Math.floor(i / 8) % 4], n = ch[(i * 3) % 4];
        chain(ac, tone(ac, 'triangle', NOTE(n), t, .5), filt(ac, 'lowpass', 3000), env(gainOf(ac), [[t, 0], [t + .004, .2], [t + .45, .001, 1]]), ac.destination);
        chain(ac, play(ac, sh, t), filt(ac, 'bandpass', 6000, 1.2), gainOf(ac, i % 2 ? .1 : .05), ac.destination);
        if (i % 2 === 0) { const k = tone(ac, 'sine', 110, t, .25); k.frequency.exponentialRampToValueAtTime(48, t + .2); chain(ac, k, env(gainOf(ac), [[t, .5], [t + .24, .001, 1]]), ac.destination); }
      }
    },
  };

  // ----- placing words -----
  // how wide a line is in a font, measured once the font is in
  const cv = document.createElement('canvas').getContext('2d');
  const widthOf = (text, font, weight, size, spacing = 0) => { cv.font = Fonts.css({ font, weight, italic: false, size }, size); if ('letterSpacing' in cv) cv.letterSpacing = spacing + 'px'; return cv.measureText(text).width; };
  const at = (L, tin, tout) => { L.in = r3(Math.max(0, tin)); L.out = r3(tout); return L; };
  // a line of text with its left edge at X
  function words(list, text, x, y, o = {}, name = 'Words') {
    const font = o.font || MONO, weight = o.weight || 700, size = o.size || 28, w = Math.max(...String(text).split('\n').map(l => widthOf(l, font, weight, size, o.spacing || 0)));
    const L = makeLayer('text', { text, font, weight, size, fill: '#ffffff', align: 'left', tcase: 'none', lineh: 100, x: r2(x + w / 2), y: r2(y), spacing: 0, ...o, font, weight, size }, name);
    L._w = w; list.push(L); return L;
  }
  // typed in: from T over DUR, with a key sound for every few letters
  const typed = [];
  function type(L, t, dur) { L.p.reveal = 0; setKey(L, 'reveal', t, 0, 'linear'); setKey(L, 'reveal', t + dur, 1, 'linear'); typed.push([t, dur, String(L.p.text).length]); return L; }
  const typeTime = text => clamp(String(text).length * .035, .25, 1.3);
  // the corner marks of a frame round x0, y0 to x1, y1
  function brackets(list, x0, y0, x1, y1, color, c = 26, width = 3, name = 'Corner marks') {
    const w = x1 - x0, h = y1 - y0;
    const d = `M0 ${c} L0 0 L${c} 0 M${w - c} 0 L${w} 0 L${w} ${c} M${w} ${h - c} L${w} ${h} L${w - c} ${h} M${c} ${h} L0 ${h} L0 ${h - c}`;
    const L = makeLayer('path', { x: r2(x0 + w / 2), y: r2(y0 + h / 2), w: r2(w), h: r2(h), vb: `0 0 ${r2(w)} ${r2(h)}`, pathd: d, stroke: color, strokeWidth: width, reveal: 1, fill: color }, name);
    list.push(L); return L;
  }
  function group(list, name) {
    if (!list.length) return null;
    const G = makeLayer('group', { x: S.w / 2, y: S.h / 2, w: S.w, h: S.h, ax: S.w / 2, ay: S.h / 2, w0: S.w, h0: S.h, fill: '#8b8b98' }, name);
    for (const L of list) L.parent = G.id; tidyGroups(); return G;
  }

  // ----- the 3D worlds -----
  // a camera standing D metres from a point, AZ degrees round and EL up
  const from = (p, d, az, el) => [r4(p[0] + d * Math.sin(az * D2R) * Math.cos(el * D2R)), r4(p[1] + d * Math.sin(el * D2R)), r4(p[2] + d * Math.cos(az * D2R) * Math.cos(el * D2R))];
  // how far off a lens of LENS mm stands for H metres to fill the picture's height
  const distFor = (h, lens) => h * lens / 24;
  // the point the camera aims at, moved to its left by K of the picture's width (so what it looks at sits right of
  // the middle) or right (K below 0)
  const aimOff = (p, d, az, lens, k) => { const fw = 24 / lens * d * S.w / S.h, rx = Math.cos(az * D2R), rz = -Math.sin(az * D2R); return [r4(p[0] - rx * fw * k), r4(p[1]), r4(p[2] - rz * fw * k)]; };
  const camera = (id, keysAt, look, lens, dof, extra = {}) => ({ id, type: 'camera', name: 'Camera', at: keysAt[0].v, lookAt: look, aim: 0, lens, dof, keys: { at: keysAt }, ...extra });
  function studio(sc, look, b, name) {
    const L = addWorld(''); L.name = name;
    Object.assign(L.p, structuredClone(Product.STUDIO), { sky: look.studio.sky, sunPower: look.studio.sunPower, exposure: look.studio.exposure, bloom: look.studio.bloom, grain: look.studio.grain, fringe: look.studio.fringe, dof: 30 }, look.layer, sc.world || {});
    return L;
  }
  // the product, floating a little off the floor, with a group at a spot on it for the camera and callouts to find
  const Y0 = .05;
  function heroOf(sc, look, extra = {}, spot = null) {
    const P = { id: 'hero', type: 'product', name: sc.name, ...structuredClone(sc.product), at: [0, Y0, 0], ...extra };
    if (P.kind === 'device' && sc.product.cap == null) P.cap = sc.accent || look.accent;
    if (spot) P.children = [{ id: 'spot', type: 'group', name: 'Callout point', at: spot }];
    return P;
  }
  const sizeOf = sc => Product.prodSize(sc.product);
  // how tall it stands to frame it whole: a device's aerial adds a third
  const tallOf = sc => sizeOf(sc)[1] * (sc.product.kind === 'device' && sc.product.antenna ? 1.3 : 1);
  // a spot given as parts of the product's width, height and depth, in metres on it
  const spotAt = (sc, s) => { const [w, h, d] = sizeOf(sc); return [r4(s[0] * w), r4(s[1] * h), r4(s[2] * d)]; };
  // a spot by name (a folding phone's own, or any product's), or [x, y, z] in metres: where it is, and where to look from
  function spotOf(sc, at, dflt = 'front') {
    if (Array.isArray(at)) return { name: null, S0: { az: 12, el: 10 }, sp: at.slice(0, 3).map(v => +v || 0) };
    const PS = Product.KIND_SPOTS[sc.product.kind] || {};
    const name = PS[at] || SPOTS[at] ? at : PS[dflt] ? dflt : SPOTS[dflt] ? dflt : 'front';
    if (PS[name]) return { name, S0: PS[name], sp: Product.spotFor(sc.product, name) };
    return { name, S0: SPOTS[name], sp: spotAt(sc, SPOTS[name].at) };
  }
  // how much of the picture's height the product needs: its height, or its width for something wide (an open phone)
  const frameOf = sc => { const [fw, fh] = Product.faceSize(sc.product); return Math.max(tallOf(sc), fw * 9 / 16 * 1.1, fh); };
  function finishStudio(L, sc, look, objs, dim = 1) {
    const list = [{ type: 'cyc', name: 'Backdrop', at: [0, 0, -1.6], size: [9, 4.5, 7], color: look.studio.backdrop, finish: look.studio.floor }, ...objs];
    const rig = Product.lightsFor(list, look.studio.rig, sc.tint);
    if (dim !== 1) for (const l of rig.children) l.power = Math.round(l.power * dim);
    list.push(rig);
    L.p.objects = World.ensureIds(list); L.p.shots = [{ t: 0, cam: 'cam' }];
    return L;
  }
  // where a prop is on the picture at T, filmed by the world's camera: [x, y] in the project's pixels
  function project(L, id, t) {
    const tw = World.worldTime(L, t), cam = World.camera(t, L.p, L), f = World.partMatrix(L.p, id, tw);
    if (!cam || !f) return null;
    const v = new T.Vector3().setFromMatrixPosition(f.m).project(cam);
    return [r2((v.x + 1) / 2 * S.w), r2((1 - v.y) / 2 * S.h)];
  }

  // ----- each kind of beat -----
  // Each makes its world (if it has one) and what is on top of it, from b.t to b.t + b.len, and says what sounds go where.
  const BEAT = {
    open(sc, look, b, ctx) {
      const h = tallOf(sc), c = [0, Y0 + h / 2, 0], lens = 60, d = distFor(h / .62, lens), t0 = b.t, t1 = b.t + b.len;
      const L = studio(sc, look, b, 'Opening (3D)');
      const screens = sc.product.kind === 'device' ? [{ t: t0, text: '#BOOT\n\n[8%]' }, { t: t0 + b.len * .3, text: '#BOOT\nloading\n[56%]' }, { t: t0 + b.len * .6, text: sc.product.text || Product.KINDS.device.text }] : undefined;
      const P = heroOf(sc, look, { turn: [0, -32, 0], keys: { turn: [{ t: t0, v: [0, -38, 0], ease: 'sineInOut' }, { t: t1, v: [0, -18, 0] }] }, ...(screens ? { screens } : {}) });
      const aim = { id: 'aim', type: 'group', name: 'Camera aim', at: aimOff(c, d, 0, lens, .2) };
      finishStudio(L, sc, look, [P, aim, camera('cam', [{ t: t0, v: from(c, d * 1.22, 4, 6), ease: 'sineOut' }, { t: t1, v: from(c, d, -4, 4) }], 'aim', lens, 30)]);
      at(L, t0, t1);
      // the log scrolling up behind, a huge faint name, and the name typed in a frame
      const out = [], slug = sc.name.toLowerCase().replace(/[^a-z0-9]+/g, '-'), lines = [];
      const log = [`boot: ${slug} rev c`, 'mem: 512 MB ... ok', 'clock: 48 MHz -> 240 MHz', 'radio: 2.4 / 5 GHz up', 'usb: host + device', 'display: 256x128 mono', 'input: dial, 2 keys', 'fs: mounted /data', 'power: 2100 mAh 97%', `${slug}: ready`];
      for (let i = 0; i < 26; i++) lines.push(`[${(i * .0371).toFixed(4).padStart(8, ' ')}] ${log[i % log.length]}`);
      const ls = 21, Lg = words(out, lines.join('\n'), 90, 0, { size: ls, weight: 500, fill: look.dim, lineh: 150, opacity: look.glitch ? .42 : .3 }, 'Scrolling log');
      const lh = ls * 1.5 * lines.length; Lg.p.y = S.h * .5 + lh / 2;
      setKey(Lg, 'y', t0, r2(S.h + lh / 2 - 60), 'linear'); setKey(Lg, 'y', t1, r2(S.h * .5 - lh / 2 + 200), 'linear');
      at(Lg, t0, t1);
      const gsize = Math.round(Math.min(S.h * .4, S.w * 1.15 / Math.max(3, sc.name.length * .6))), G = makeLayer('text', { text: sc.name.toUpperCase(), font: look.display, weight: 800, size: gsize, fill: look.ink, opacity: .06, align: 'center', tcase: 'none', lineh: 100, x: S.w / 2, y: S.h * .52 }, 'Faint name');
      setKey(G, 'x', t0, S.w * .55, 'linear'); setKey(G, 'x', t1, S.w * .45, 'linear'); at(G, t0, t1); out.push(G);
      const x0 = 150, size = 92, ty = S.h * .44, tw = widthOf(sc.name + '_', look.display, 800, size);
      const name = words(out, sc.name, x0, ty, { font: look.display, weight: 800, size, fill: look.ink }, 'Title');
      const tIn = t0 + Math.min(1.1, b.len * .25), dur = typeTime(sc.name) + .2;
      type(at(name, tIn, t1), tIn, dur);
      const cur = makeLayer('rect', { x: x0 + 20, y: ty, w: size * .5, h: size * .95, radius: 0, fill: look.accent }, 'Cursor'); out.push(at(cur, tIn - .3, t1));
      const cw = widthOf(sc.name, look.display, 800, size) / Math.max(1, sc.name.length);
      setKey(cur, 'x', tIn, r2(x0 + size * .25), 'linear'); setKey(cur, 'x', tIn + dur, r2(x0 + cw * sc.name.length + size * .3), 'linear');
      for (let t = tIn + dur + .1; t < t1; t += .55) { setKey(cur, 'opacity', t, 1, 'step'); setKey(cur, 'opacity', t + .3, 0, 'step'); }
      const sub = String(b.sub || sc.tagline || '').slice(0, 60);
      if (sub) { const S2 = words(out, sub, x0 + 4, ty + size * .95, { size: 30, weight: 500, fill: look.dim }, 'Under the title'); type(at(S2, tIn + dur, t1), tIn + dur + .1, typeTime(sub)); }
      const bw = Math.max(tw, sub ? widthOf(sub, MONO, 500, 30) : 0);
      at(brackets(out, x0 - 44, ty - size * .85, x0 + bw + 56, ty + size * (sub ? 1.55 : .85), look.accent, 30, 4, 'Title frame'), tIn - .15, t1).tin = { kind: 'fade', dur: .2, dir: 'left' };
      ctx.sfx.push(['sub', tIn + dur * .5]);
      if (look.glitch) ctx.glitches.push([t0, .5]);
      return out;
    },
    hero(sc, look, b, ctx) {
      const h = tallOf(sc), c = [0, Y0 + h / 2, 0], lens = num(b.lens, 70), d = distFor(h / .6, lens), t0 = b.t, t1 = b.t + b.len, move = b.move || 'orbit';
      const L = studio(sc, look, b, 'Hero (3D)');
      const P = heroOf(sc, look, { turn: [-6, -20, 0], keys: { turn: [{ t: t0, v: [-6, -26, 0], ease: 'sineInOut' }, { t: t1, v: [-4, 14, 0] }] } });
      const ks = move === 'push' ? [{ t: t0, v: from(c, d * 1.3, 14, 8), ease: 'sineInOut' }, { t: t1, v: from(c, d * .92, 8, 4) }]
        : move === 'rise' ? [{ t: t0, v: from(c, d, -10, -12), ease: 'sineInOut' }, { t: t1, v: from(c, d, 6, 24) }]
        : move === 'slide' ? [{ t: t0, v: from(c, d, -24, 6), ease: 'sineInOut' }, { t: t1, v: from(c, d, 24, 6) }]
        : [{ t: t0, v: from(c, d, -34, 10), ease: 'sineInOut' }, { t: (t0 + t1) / 2, v: from(c, d * .96, 0, 6), ease: 'sineInOut' }, { t: t1, v: from(c, d, 34, 10) }];
      finishStudio(L, sc, look, [P, { id: 'aim', type: 'group', name: 'Camera aim', at: c }, camera('cam', ks, 'aim', lens, 26)]);
      at(L, t0, t1);
      return b.title ? lowerThird(sc, look, b, ctx) : [];
    },
    spec(sc, look, b, ctx) {
      const [w, h] = sizeOf(sc), { name, S0, sp } = spotOf(sc, b.at, 'front'), wp = [sp[0], Y0 + sp[1], sp[2]], lens = 85, t0 = b.t, t1 = b.t + b.len;
      const d = distFor(h * num(b.zoom, .55), lens), az = num(b.az, S0.az), el = num(b.el, S0.el), left = b.side !== 'right';
      const L = studio(sc, look, b, `Spec: ${b.title} (3D)`);
      const P = heroOf(sc, look, {}, sp);
      const aim = { id: 'aim', type: 'group', name: 'Camera aim', at: aimOff(wp, d, az, lens, left ? .2 : -.2) };
      finishStudio(L, sc, look, [P, aim, camera('cam', [{ t: t0, v: from(aim.at, d * 1.12, az - 3, el), ease: 'sineOut' }, { t: t1, v: from(aim.at, d * .96, az + 3, el) }], 'aim', lens, 42)]);
      at(L, t0, t1);
      return callout(sc, look, b, ctx, L, left);
    },
    inside(sc, look, b, ctx) {
      const [w, h] = sizeOf(sc), part = b.part || 'chip', sp = spotAt(sc, INSIDE[part]), c = [0, Y0 + h / 2, 0], lens = 70, t0 = b.t, t1 = b.t + b.len;
      const d = distFor(h / .78, lens), left = b.side !== 'right', xin = t0 + Math.min(.9, b.len * .25);
      const L = studio(sc, look, b, `Inside: ${b.title || part} (3D)`);
      const P = heroOf(sc, look, { highlight: part, xray: 0, turn: [0, 24, 0], keys: { xray: [{ t: t0, v: 0, ease: 'step' }, { t: t0 + .12, v: .35, ease: 'sineInOut' }, { t: xin, v: 1 }],
        turn: [{ t: t0, v: [0, 30, 0], ease: 'sineInOut' }, { t: t1, v: [0, 18, 0] }] } }, sp);
      const aim = { id: 'aim', type: 'group', name: 'Camera aim', at: aimOff(c, d, 6, lens, left ? .18 : -.18) };
      finishStudio(L, sc, look, [P, aim, camera('cam', [{ t: t0, v: from(aim.at, d * 1.08, 0, 12), ease: 'sineInOut' }, { t: t1, v: from(aim.at, d * .97, 10, 8) }], 'aim', lens, 24)]);
      at(L, t0, t1);
      if (look.glitch) ctx.glitches.push([t0 + .1, .35]);
      ctx.sfx.push(['riser', Math.max(0, xin - 1.2)]);
      return callout(sc, look, { ...b, title: b.title || ({ chip: 'The processor', radio: 'The radio', battery: 'The battery', ports: 'The ports' })[part] }, ctx, L, left, xin);
    },
    screen(sc, look, b, ctx) {
      const [w, h] = sizeOf(sc), sp = spotOf(sc, 'screen').sp, wp = [sp[0], Y0 + sp[1], sp[2]], lens = 85, t0 = b.t, t1 = b.t + b.len;
      const list = (Array.isArray(b.screens) ? b.screens : [b.screens || sc.product.text || Product.KINDS.device.text]).map(String).filter(Boolean).slice(0, 8);
      const d = distFor(h * num(b.zoom, .62), lens);
      const L = studio(sc, look, b, 'Screen (3D)');
      const P = heroOf(sc, look, { screens: list.map((text, i) => ({ t: r3(t0 + b.len * i / list.length), text })) }, sp);
      finishStudio(L, sc, look, [P, { id: 'aim', type: 'group', name: 'Camera aim', at: wp }, camera('cam', [{ t: t0, v: from(wp, d * 1.1, 14, 10), ease: 'sineInOut' }, { t: t1, v: from(wp, d * .94, 6, 6) }], 'aim', lens, 36)]);
      at(L, t0, t1);
      for (let i = 1; i < list.length; i++) ctx.sfx.push(['tick', t0 + b.len * i / list.length]);
      return b.title ? lowerThird(sc, look, b, ctx) : [];
    },
    use(sc, look, b, ctx) {
      const set = Shorts.SETS[b.set] || Shorts.SETS.room, t0 = b.t, t1 = b.t + b.len, kind = Shorts.KINDS[b.who] ? b.who : 'woman';
      const L = addWorld(''); L.name = `In use: ${set.label} (3D)`;
      Object.assign(L.p, set.p, { eye: 1.6, heading: 0, pitch: 0, travel: 0, lens: 35, focus: 0, render: 'preview', letterbox: 'none', streaks: 0, flare: 0, godrays: 0, pace: 100,
        style: 'natural', exposure: .05, bloom: 18, grain: look.studio.grain, fringe: look.studio.fringe, dof: 30, ao: 50 }, look.layer, b.world || {});
      // where they stand: in the living room in front of the far wall, facing back into the room; elsewhere in the middle
      const room = set.room, home = set === Shorts.SETS.room, spot = home ? [.95, -1.3] : [r2((room[0] + room[2]) / 2), r2((room[1] + room[3]) / 2)];
      const face = num(b.face, home ? 172 : 20), yaw = face * D2R;
      const act = ['phone', 'call', 'photo'].includes(b.do) ? b.do : 'phone';
      const held = heroOf(sc, look, {}); delete held.id; delete held.at; delete held.children;
      if (Array.isArray(b.screens) && ['device', 'phone', 'handset', 'console'].includes(held.kind)) held.screens = b.screens.map((text, i, a) => ({ t: r3(t0 + b.len * i / a.length), text: String(text) }));
      const who = { id: 'user', name: 'Using it', ...Shorts.KINDS[kind].make({}, num(b.cast, 0)), at: [spot[0], 0, spot[1]], turn: [0, face, 0], mood: 'smile', holds: held,
        plan: { start: 0, beats: [{ do: 'stand', for: r2(Math.max(.05, t0)) }, { do: act, for: r2(b.len + 2) }, { do: 'stand', for: 600 }] } };
      // in front of them, at the height of the hands: what the second shot looks at
      const hands = { id: 'hands', type: 'group', name: 'Their hands', at: [r2(spot[0] + Math.sin(yaw) * .32), 1.22, r2(spot[1] + Math.cos(yaw) * .32)] };
      const off = ([x, y, z], k = 1) => [r2(spot[0] + (x * Math.cos(yaw) + z * Math.sin(yaw)) * k), y, r2(spot[1] + (-x * Math.sin(yaw) + z * Math.cos(yaw)) * k)];
      const tm = t0 + b.len * .55;
      const c1 = camera('cam', [{ t: t0, v: off([.62, 1.42, 1.95]), ease: 'sineInOut' }, { t: tm, v: off([.5, 1.4, 1.6]) }], 'user', 45, 40, { aim: 1.25 });
      const c2 = camera('cam2', [{ t: tm, v: off([.26, 1.66, -.34]), ease: 'sineInOut' }, { t: t1, v: off([.22, 1.62, -.24]) }], 'hands', 35, 50);
      L.p.objects = World.ensureIds([...set.objects(), who, hands, c1, c2]); L.p.shots = [{ t: 0, cam: 'cam' }, { t: r3(tm), cam: 'cam2' }];
      at(L, t0, t1);
      ctx.cuts.push(tm);
      return b.title ? lowerThird(sc, look, b, ctx) : [];
    },
    panel(sc, look, b, ctx) {
      const h = tallOf(sc), c = [0, Y0 + h / 2, 0], lens = 70, d = distFor(h / .7, lens), t0 = b.t, t1 = b.t + b.len;
      const L = studio(sc, look, b, 'Panel (3D)'); L.p.dof = 70; L.p.exposure = (L.p.exposure || 0) - .25;
      const P = heroOf(sc, look, { turn: [-4, -30, 0], keys: { turn: [{ t: t0, v: [-4, -34, 0], ease: 'sineInOut' }, { t: t1, v: [-4, -22, 0] }] } });
      const aim = { id: 'aim', type: 'group', name: 'Camera aim', at: aimOff(c, d, 0, lens, .24) };
      finishStudio(L, sc, look, [P, aim, camera('cam', [{ t: t0, v: from(aim.at, d * 1.05, -6, 8), ease: 'sineInOut' }, { t: t1, v: from(aim.at, d * .98, 4, 6) }], 'aim', lens, 60)]);
      at(L, t0, t1);
      // the card: a header with a dot and the title, lines typed in one after another, a bar filling at the foot
      const out = [], lines = (Array.isArray(b.lines) ? b.lines : [b.lines || '']).map(String).filter(Boolean).slice(0, 6);
      const pw = 760, ph = 150 + lines.length * 56 + (b.bar != null ? 70 : 0), px = S.w * .5 + 80, py = S.h / 2 - ph / 2, tin = t0 + .25;
      const box = makeLayer('rect', { x: px + pw / 2, y: py + ph / 2, w: pw, h: ph, radius: 16, fill: look.panel, stroke: look.line, strokeWidth: 2, opacity: .94, shadow: 40 }, 'Panel');
      out.push(at(box, tin, t1));
      const head = makeLayer('rect', { x: px + pw / 2, y: py + 44, w: pw - 4, h: 2, radius: 0, fill: look.line }, 'Panel rule'); out.push(at(head, tin, t1));
      words(out, '●', px + 30, py + 24, { size: 20, fill: look.accent }, 'Panel dot');
      words(out, String(b.title || sc.name).slice(0, 34), px + 64, py + 24, { size: 22, weight: 600, fill: look.dim }, 'Panel title');
      lines.forEach((l, i) => {
        const y = py + 96 + i * 56, k = tin + .3 + i * .35;
        words(out, '>', px + 30, y, { size: 28, fill: look.accent }, 'Panel mark');
        type(words(out, l.slice(0, 40), px + 66, y, { size: 28, weight: 500, fill: look.ink }, 'Panel line'), k, typeTime(l));
      });
      if (b.bar != null) {
        const by = py + ph - 52, bw = pw - 60, k = clamp(+b.bar || 0, 0, 100) / 100;
        out.push(makeLayer('rect', { x: px + 30 + bw / 2, y: by, w: bw, h: 10, radius: 5, fill: look.line }, 'Panel bar'));
        const F = makeLayer('rect', { x: px + 30, y: by, w: 0, h: 10, radius: 5, fill: look.accent }, 'Panel bar fill'); out.push(F);
        const s = tin + .4 + lines.length * .35;
        setKey(F, 'w', s, 0, 'sineInOut'); setKey(F, 'x', s, px + 30, 'sineInOut'); setKey(F, 'w', s + .9, r2(bw * k)); setKey(F, 'x', s + .9, r2(px + 30 + bw * k / 2));
      }
      for (const X of out) { if (X.in == null || X.in === 0) at(X, tin, t1); X.in = Math.max(X.in, tin); X.out = t1; }
      box.tin = { kind: 'zoom', dur: .3, dir: 'left' };
      at(brackets(out, px - 18, py - 18, px + pw + 18, py + ph + 18, look.accent, 24, 3, 'Panel frame'), tin + .15, t1);
      ctx.sfx.push(['blip', tin]);
      return out;
    },
    stat(sc, look, b, ctx) {
      const t0 = b.t, t1 = b.t + b.len, out = [], big = String(b.big).slice(0, 12), m = big.match(/^(\D*)(\d+(?:\.\d+)?)(.*)$/), size = Math.round(S.h * .26);
      const T1 = makeLayer('text', { text: big, font: look.display, weight: 800, size, fill: look.accent, align: 'center', tcase: 'none', lineh: 100, x: S.w / 2, y: S.h * .44 }, 'Big number');
      if (m && +m[2] > 1 && !m[2].includes('.')) {
        // counting up to it: the numbers in turn, quickly
        const n = +m[2], steps = Math.min(18, n), list = Array.from({ length: steps + 1 }, (_, i) => `${m[1]}${Math.round(n * i / steps)}${m[3]}`);
        Object.assign(T1.p, { text: '', words: list.join('|'), wordStart: r3(t0 + .2), wordEvery: r3(.9 / steps), wordMove: .04 });
      }
      out.push(at(T1, t0, t1));
      if (b.small) { const sm = String(b.small).slice(0, 50); out.push(at(makeLayer('text', { text: sm, font: MONO, weight: 500, size: 40, fill: look.ink, align: 'center', tcase: 'none', lineh: 100, x: S.w / 2, y: S.h * .66 }, 'Under the number'), t0 + .5, t1));
        out[out.length - 1].tin = { kind: 'fade', dur: .3, dir: 'left' }; }
      const R = makeLayer('rect', { x: S.w / 2, y: S.h * .58, w: 0, h: 4, radius: 0, fill: look.accent }, 'Rule'); out.push(at(R, t0, t1));
      setKey(R, 'w', t0 + .2, 0, 'expoOut'); setKey(R, 'w', t0 + 1.1, 360);
      ctx.sfx.push(['sub', t0 + 1.05]);
      return out;
    },
    credits(sc, look, b, ctx) {
      const t0 = b.t, t1 = b.t + b.len, out = [], roles = b.roles.filter(r => Array.isArray(r) && r.length >= 2).slice(0, 10), size = 34;
      const prompt = String(b.prompt || `${sc.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}:~$ ./credits.sh`).slice(0, 60);
      const n = Math.max(...roles.map(r => String(r[0]).length)) + 6, ch = widthOf('M', MONO, 600, size), x0 = 200, top = S.h / 2 - (roles.length + 2) * size * 1.7 / 2;
      type(at(words(out, prompt, x0, top, { size, weight: 600, fill: look.accent }, 'Prompt'), t0, t1), t0 + .2, typeTime(prompt));
      roles.forEach(([role, who], i) => {
        const y = top + (i + 2) * size * 1.7, k = t0 + .4 + typeTime(prompt) + i * .42, lead = (String(role).slice(0, 24) + ' ').padEnd(n, '.') + ' ';
        type(at(words(out, lead, x0, y, { size, weight: 500, fill: look.dim }, 'Role'), k, t1), k, .3);
        type(at(words(out, String(who).slice(0, 30), x0 + ch * lead.length, y, { size, weight: 700, fill: look.ink }, 'Name'), k + .25, t1), k + .25, .25);
      });
      return out;
    },
    end(sc, look, b, ctx) {
      const h = tallOf(sc), c = [0, Y0 + h / 2, 0], lens = 60, d = distFor(h / .62, lens), t0 = b.t, t1 = b.t + b.len;
      const L = studio(sc, look, b, 'End card (3D)');
      const P = heroOf(sc, look, { turn: [-6, -24, 0], keys: { turn: [{ t: t0, v: [-6, -34, 0], ease: 'sineOut' }, { t: t1, v: [-4, -16, 0] }] } });
      const aim = { id: 'aim', type: 'group', name: 'Camera aim', at: aimOff(c, d, 0, lens, .24) };
      finishStudio(L, sc, look, [P, aim, camera('cam', [{ t: t0, v: from(aim.at, d * 1.06, 0, 8), ease: 'sineOut' }, { t: t1, v: from(aim.at, d * .98, 0, 6) }], 'aim', lens, 30)]);
      at(L, t0, t1);
      const out = [], x0 = 150, size = 118, ty = S.h * .4, tin = t0 + .35;
      const T1 = words(out, String(b.title || sc.name).slice(0, 24), x0, ty, { font: look.display, weight: 800, size, fill: look.ink }, 'Name');
      at(T1, tin, t1).tin = { kind: look.glitch ? 'glitch' : 'fade', dur: .35, dir: 'left' };
      const sub = String(b.sub || sc.tagline || '').slice(0, 60);
      if (sub) type(at(words(out, sub, x0 + 6, ty + size * .85, { size: 34, weight: 500, fill: look.dim }, 'Line'), tin + .4, t1), tin + .45, typeTime(sub));
      if (b.cta) {
        const cta = String(b.cta).toUpperCase().slice(0, 28) + '  ->', cy = ty + size * 1.9, cw = widthOf(cta, MONO, 700, 34);
        const C = words(out, cta, x0 + 34, cy, { size: 34, weight: 700, fill: look.accent }, 'Call to act'); at(C, tin + 1, t1).tin = { kind: 'fade', dur: .25, dir: 'left' };
        at(brackets(out, x0, cy - 42, x0 + cw + 68, cy + 42, look.accent, 18, 3, 'Call frame'), tin + 1, t1);
      }
      if (b.date) { const D = words(out, String(b.date).toUpperCase().slice(0, 30), x0 + 6, S.h - 120, { size: 26, weight: 600, fill: look.dim, spacing: 4 }, 'Date'); at(D, tin + 1.3, t1).tin = { kind: 'fade', dur: .3, dir: 'left' }; }
      ctx.sfx.push(['sub', tin]);
      if (look.glitch) ctx.glitches.push([tin - .05, .3]);
      return out;
    },
    // a folding phone opening on its hinge (or shutting: "from" 0, "to" 1), its screen coming on as it opens
    fold(sc, look, b, ctx) {
      const h = tallOf(sc), c = [0, Y0 + h / 2, 0], lens = num(b.lens, 50), t0 = b.t, t1 = b.t + b.len, f0 = clamp(num(b.from, 1), 0, 1), f1 = clamp(num(b.to, 0), 0, 1);
      const wide = Product.prodSize(sc.product)[0] * 2, d = distFor(Math.max(h, wide * 9 / 16 * 1.1) / .6, lens), tm = t0 + b.len * .82, opening = f1 < f0;
      const L = studio(sc, look, b, opening ? 'Opening it (3D)' : 'Shutting it (3D)'); L.p.dof = num(b.dof, 24);
      const keys = { fold: [{ t: t0 + .15, v: f0, ease: 'sineInOut' }, { t: tm, v: f1 }], turn: [{ t: t0, v: [-6, -26, 0], ease: 'sineInOut' }, { t: t1, v: [-3, -8, 0] }] };
      if (b.light !== false) keys.lit = opening ? [{ t: t0 + b.len * .35, v: 0, ease: 'sineInOut' }, { t: tm, v: 1 }] : [{ t: t0, v: 1, ease: 'sineInOut' }, { t: t0 + b.len * .4, v: 0 }];
      const P = heroOf(sc, look, { fold: f0, lit: opening ? 0 : 1, turn: [-6, -26, 0], keys });
      const aim = { id: 'aim', type: 'group', name: 'Camera aim', at: c };
      finishStudio(L, sc, look, [P, aim, sweepLight(c, t0 + .2, tm, -100, 70, num(b.sweep, 1)), camera('cam', [{ t: t0, v: from(c, d * 1.16, -22, 14), ease: 'sineInOut' }, { t: t1, v: from(c, d, 2, 5) }], 'aim', lens, 24)]);
      at(L, t0, t1);
      ctx.sfx.push(['hinge', tm - .05]);
      return b.title ? lowerThird(sc, look, b, ctx) : [];
    },
    // a macro shot: the lens close along one part, the rest melting out of focus, a line of light passing over it
    detail(sc, look, b, ctx) {
      const [w, h] = sizeOf(sc), { S0, sp } = spotOf(sc, b.at, { phone: 'hinge', handset: 'cameras', console: 'pad' }[sc.product.kind] || 'front'), wp = [sp[0], Y0 + sp[1], sp[2]], lens = num(b.lens, 100), t0 = b.t, t1 = b.t + b.len;
      const d = distFor(h * num(b.zoom, .26), lens), az = num(b.az, S0.az), el = num(b.el, S0.el), glide = num(b.glide, 14);
      const L = studio(sc, look, b, `Detail: ${b.title || b.at || 'close up'} (3D)`); L.p.dof = num(b.dof, 85); L.p.exposure = (L.p.exposure || 0) - .1;
      const P = heroOf(sc, look, {}, sp);
      finishStudio(L, sc, look, [P, { id: 'aim', type: 'group', name: 'Camera aim', at: wp }, sweepLight(wp, t0, t1, az - 120, az + 80, 1),
        camera('cam', [{ t: t0, v: from(wp, d * 1.05, az - glide, el + 3), ease: 'sineInOut' }, { t: t1, v: from(wp, d * .94, az + glide, el) }], 'aim', lens, 80)], .6);
      at(L, t0, t1);
      return b.title ? lowerThird(sc, look, b, ctx) : [];
    },
    // near darkness, and a line of light sliding across it, catching its edges and glass
    sweep(sc, look, b, ctx) {
      const h = tallOf(sc), c = [0, Y0 + h / 2, 0], lens = num(b.lens, 70), d = distFor(frameOf(sc) / .62, lens), t0 = b.t, t1 = b.t + b.len;
      const L = studio(sc, look, b, 'Light sweep (3D)'); L.p.exposure = (L.p.exposure || 0) - .3; L.p.dof = num(b.dof, 30);
      const tn = num(b.turn, -30), P = heroOf(sc, look, { turn: [-4, tn, 0], keys: { turn: [{ t: t0, v: [-4, tn - 6, 0], ease: 'sineInOut' }, { t: t1, v: [-4, tn + 6, 0] }] } });
      finishStudio(L, sc, look, [P, { id: 'aim', type: 'group', name: 'Camera aim', at: c }, sweepLight(c, t0 + .1, t1 - .1, -115, 115, 1.25),
        camera('cam', [{ t: t0, v: from(c, d * 1.04, -4, 6), ease: 'sineInOut' }, { t: t1, v: from(c, d * .97, 4, 4) }], 'aim', lens, 30)], .22);
      at(L, t0, t1);
      return b.title ? lowerThird(sc, look, b, ctx) : [];
    },
    // words alone: a small line, then the big words drifting together, out of a blur, into place; over black, or over
    // the product dimmed behind them ("over": "product")
    title(sc, look, b, ctx) {
      const t0 = b.t, t1 = b.t + b.len, out = [], big = String(b.big || b.title || sc.name).slice(0, 40), small = String(b.small ?? '').slice(0, 60), sub = String(b.sub ?? '').slice(0, 80);
      if (b.over === 'product') {
        const h = tallOf(sc), c = [0, Y0 + h / 2, 0], lens = 60, d = distFor(frameOf(sc) / .5, lens);
        const L = studio(sc, look, b, 'Behind the title (3D)'); L.p.exposure = (L.p.exposure || 0) - .55; L.p.dof = 55;
        finishStudio(L, sc, look, [heroOf(sc, look, { turn: [-4, -20, 0], keys: { turn: [{ t: t0, v: [-4, -26, 0], ease: 'sineInOut' }, { t: t1, v: [-4, -14, 0] }] } }), { id: 'aim', type: 'group', name: 'Camera aim', at: c },
          camera('cam', [{ t: t0, v: from(c, d * 1.05, 0, 3), ease: 'sineOut' }, { t: t1, v: from(c, d, 0, 2) }], 'aim', lens, 55)], .5);
        at(L, t0, t1);
      }
      const size = Math.round(num(b.size, Math.min(S.h * .17, S.w * 1.5 / Math.max(4, big.length * .62)))), y = S.h * (small ? .53 : .5), tin = t0 + (small ? .55 : .2);
      const metal = look.soft ? { grad: 'linear', fill: look.ink, fill2: look.dim, gradAngle: 90 } : { fill: look.ink };
      const B = makeLayer('text', { text: big, font: look.display, weight: 600, size, ...metal, align: 'center', tcase: 'none', lineh: 100, x: S.w / 2, y, spacing: 0 }, 'Big words');
      const spread = Math.round(size * .14);
      setKey(B, 'spacing', tin, spread, 'expoOut'); setKey(B, 'spacing', tin + 1.8, 0);
      setKey(B, 'opacity', tin, 0, 'sineOut'); setKey(B, 'opacity', tin + .9, 1);
      setKey(B, 'blur', tin, 22, 'expoOut'); setKey(B, 'blur', tin + 1.2, 0);
      setKey(B, 'scale', tin, 1.05, 'expoOut'); setKey(B, 'scale', t1, 1);
      setKey(B, 'opacity', t1 - .45, 1, 'sineIn'); setKey(B, 'opacity', t1, 0);
      out.push(at(B, tin, t1));
      if (small) { const Sm = makeLayer('text', { text: small, font: look.display, weight: 500, size: Math.round(size * .26), fill: look.dim, align: 'center', tcase: 'none', lineh: 100, x: S.w / 2, y: r2(y - size * .78) }, 'Small line');
        setKey(Sm, 'opacity', t0 + .15, 0, 'sineOut'); setKey(Sm, 'opacity', t0 + .9, 1); setKey(Sm, 'y', t0 + .15, r2(y - size * .78 + 14), 'expoOut'); setKey(Sm, 'y', t0 + 1.2, r2(y - size * .78));
        setKey(Sm, 'opacity', t1 - .45, 1, 'sineIn'); setKey(Sm, 'opacity', t1, 0); out.push(at(Sm, t0, t1)); }
      if (sub) { const Su = makeLayer('text', { text: sub, font: look.display, weight: 500, size: Math.round(size * .2), fill: look.dim, align: 'center', tcase: 'none', lineh: 120, x: S.w / 2, y: r2(y + size * .72) }, 'Line under');
        const k = tin + 1.1; setKey(Su, 'opacity', k, 0, 'sineOut'); setKey(Su, 'opacity', k + .7, 1); setKey(Su, 'opacity', t1 - .45, 1, 'sineIn'); setKey(Su, 'opacity', t1, 0); out.push(at(Su, k, t1)); }
      ctx.sfx.push([b.hit === false ? 'air' : 'boom', tin + .05]);
      ctx.sfx.push(['riser', Math.max(0, tin - 1.2)]);
      return out;
    },
  };
  // a long strip of light sliding round what it aims at, from AZ0 to AZ1 degrees, so its line runs across metal and
  // glass: the move a reveal is made of. POWER as a part of full.
  function sweepLight(c, t0, t1, az0, az1, power = 1) {
    const d = .9, el = 18, P = (az) => from(c, d, az, el);
    return { id: 'sweep', type: 'softbox', name: 'Sweeping light', shape: 'strip', at: P(az0), aim: c.map(r4), size: [.16, 1.5], power: Math.round(150 * power), body: false,
      keys: { at: [{ t: r3(t0), v: P(az0), ease: 'sineInOut' }, { t: r3((t0 + t1) / 2), v: P((az0 + az1) / 2), ease: 'sineInOut' }, { t: r3(t1), v: P(az1) }] } };
  }
  // a small label low on the left: an accent mark and the beat's title typed in
  function lowerThird(sc, look, b, ctx) {
    const out = [], t = b.t + .3, x0 = 120, y = S.h - 150, text = String(b.title).slice(0, 44);
    out.push(at(makeLayer('rect', { x: x0 + 4, y, w: 8, h: 40, radius: 0, fill: look.accent }, 'Mark'), t, b.t + b.len));
    type(at(words(out, text, x0 + 30, y, { size: 32, weight: 600, fill: look.ink }, 'Label'), t, b.t + b.len), t + .05, typeTime(text));
    return out;
  }
  // a callout card on one side, in corner marks: the title (its first word in the accent colour), a rule, rows of
  // name and value, and a line from the card to the part, ending in a dot that pulses
  function callout(sc, look, b, ctx, L, left, tin = b.t + .3) {
    const out = [], t1 = b.t + b.len, size = 62, title = String(b.title).slice(0, 26), sp = title.indexOf(' ');
    const first = sp > 0 ? title.slice(0, sp) : title, rest = sp > 0 ? title.slice(sp) : '';
    const fw = widthOf(first, look.display, 800, size), tw = fw + (rest ? widthOf(rest, look.display, 800, size) : 0);
    const rowsW = b.rows.length ? Math.max(...b.rows.map(([k, v]) => 150 + widthOf(v, MONO, 500, 28))) : 0, cw = Math.max(tw, rowsW, 320);
    const x0 = left ? 150 : S.w - 150 - cw, y0 = S.h * .36 - b.rows.length * 22;
    const A1 = words(out, first, x0, y0, { font: look.display, weight: 800, size, fill: look.accent }, 'Callout: first word');
    const A2 = rest ? words(out, rest, x0 + fw, y0, { font: look.display, weight: 800, size, fill: look.ink }, 'Callout: title') : null;
    for (const X of [A1, A2]) if (X) at(X, tin, t1).tin = { kind: look.glitch ? 'glitch' : 'fade', dur: .25, dir: 'left' };
    const ry = y0 + size * .75, rule = makeLayer('rect', { x: x0, y: ry, w: 0, h: 2, radius: 0, fill: look.dim }, 'Callout rule'); out.push(at(rule, tin, t1));
    setKey(rule, 'w', tin + .1, 0, 'expoOut'); setKey(rule, 'x', tin + .1, x0, 'expoOut'); setKey(rule, 'w', tin + .5, r2(cw)); setKey(rule, 'x', tin + .5, r2(x0 + cw / 2));
    b.rows.forEach(([k, v], i) => {
      const y = ry + 52 + i * 50, at0 = tin + .35 + i * .14;
      at(words(out, k.toUpperCase(), x0, y, { size: 22, weight: 700, fill: look.accent, spacing: 2 }, 'Callout: name'), at0, t1).tin = { kind: 'fade', dur: .15, dir: 'left' };
      type(at(words(out, v, x0 + 150, y, { size: 28, weight: 500, fill: look.dim }, 'Callout: value'), at0, t1), at0 + .05, typeTime(v));
    });
    const y1 = ry + 24 + b.rows.length * 50;
    at(brackets(out, x0 - 36, y0 - size * .75, x0 + cw + 36, y1 + 18, look.accent, 22, 3, 'Callout frame'), tin, t1).tin = { kind: 'fade', dur: .2, dir: 'left' };
    // the line: from the frame's side, level with the title, to the part, where the camera sees it as it moves
    const fx = left ? x0 + cw + 36 : x0 - 36, fy = y0, lt = tin + .25;
    const pts = []; for (let t = lt; t <= t1 + 1e-6; t += .2) { const p = project(L, 'spot', Math.min(t, t1 - .001)); if (p) pts.push([r3(t), p]); }
    if (pts.length) {
      const mid = pts[Math.floor(pts.length / 2)][1], down = mid[1] >= fy, right = mid[0] >= fx;
      const Ln = makeLayer('path', { x: 0, y: 0, w: 1, h: 1, vb: '0 0 100 100', pathd: (right === down) ? 'M0 0 L100 100' : 'M0 100 L100 0', stroke: look.accent, strokeWidth: 3, reveal: 0, fill: look.accent }, 'Callout line');
      // the line's box spans the frame's side to the part, drawn from the frame's end
      if (!right) Ln.p.pathd = down ? 'M100 0 L0 100' : 'M100 100 L0 0';
      for (const [t, [x, y]] of pts) { setKey(Ln, 'x', t, r2((fx + x) / 2), 'linear'); setKey(Ln, 'y', t, r2((fy + y) / 2), 'linear');
        setKey(Ln, 'w', t, r2(Math.max(2, Math.abs(x - fx))), 'linear'); setKey(Ln, 'h', t, r2(Math.max(2, Math.abs(y - fy))), 'linear'); }
      setKey(Ln, 'reveal', lt, 0, 'expoOut'); setKey(Ln, 'reveal', lt + .4, 1, 'linear');
      out.push(at(Ln, lt, t1));
      const dot = makeLayer('ellipse', { x: pts[0][1][0], y: pts[0][1][1], w: 18, h: 18, fill: look.accent }, 'Callout dot'), ring = makeLayer('ellipse', { x: pts[0][1][0], y: pts[0][1][1], w: 18, h: 18, fill: look.accent, opacity: 0 }, 'Callout pulse');
      for (const [t, [x, y]] of pts) for (const D of [dot, ring]) { setKey(D, 'x', t, x, 'linear'); setKey(D, 'y', t, y, 'linear'); }
      setKey(dot, 'scale', lt + .35, 0, 'backOut'); setKey(dot, 'scale', lt + .6, 1, 'linear');
      for (let t = lt + .6; t < t1 - .3; t += 1.1) { setKey(ring, 'scale', t, 1, 'expoOut'); setKey(ring, 'opacity', t, .55, 'linear'); setKey(ring, 'scale', t + .8, 3.2, 'linear'); setKey(ring, 'opacity', t + .8, 0, 'linear'); }
      out.push(at(dot, lt + .3, t1), at(ring, lt + .5, t1));
    }
    ctx.sfx.push(['blip', tin]);
    return out;
  }
  // a cut through static: the colours split and smeared, and a few bars across for a frame or two
  function glitchAt(t, len, look, seed) {
    const out = [], Ad = makeLayer('adjust', { x: S.w / 2, y: S.h / 2, w: S.w, h: S.h, rgb: 0, smear: 0, smearDir: 0, smearAt: 35 }, 'Glitch');
    at(Ad, t - .02, t + len);
    setKey(Ad, 'rgb', t - .02, 0, 'linear'); setKey(Ad, 'rgb', t + .03, 34, 'linear'); setKey(Ad, 'rgb', t + len * .5, 12, 'linear'); setKey(Ad, 'rgb', t + len, 0, 'linear');
    setKey(Ad, 'smear', t - .02, 0, 'linear'); setKey(Ad, 'smear', t + .04, 90, 'linear'); setKey(Ad, 'smear', t + len * .6, 0, 'linear');
    out.push(Ad);
    let s = seed * 7919 + 13; const rnd = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    for (let i = 0; i < 5; i++) {
      const h = S.h * (.012 + rnd() * .06), w = S.w * (.25 + rnd() * .75), x = rnd() * S.w, y = rnd() * S.h, a = t + rnd() * len * .7;
      const B = makeLayer('rect', { x: r2(x), y: r2(y), w: r2(w), h: r2(h), radius: 0, fill: [look.accent, look.ink, '#000000', look.dim][i % 4], opacity: .85 }, 'Glitch bar');
      out.push(at(B, a, a + 1 / 24 * (1 + Math.floor(rnd() * 3))));
    }
    return out;
  }

  // ----- building it -----
  async function build(src) {
    const sc = check(src), look = { ...LOOKS[sc.look] }, notes = [];
    if (sc.accent && /^#[0-9a-f]{6}$/i.test(sc.accent)) look.accent = sc.accent;
    // 1. how long each beat is: its line said in a voice or at a speaking rate, and at least as long as its kind needs
    await Voices.look?.();
    const names = Voices.ready ? Voices.voices : [];
    const voice = sc.voice === false || sc.voice === 'none' ? null : sc.voice && names.includes(sc.voice) ? sc.voice : names.length ? names[0] : null;
    if (sc.voice && sc.voice !== 'none' && voice !== sc.voice) notes.push(names.length ? `There is no voice called ${sc.voice}, so it is said in ${voice}` : 'The voices are not downloaded, so the lines are captions only: Sound, Voices gets them');
    const rate = clamp(+sc.rate || 2.7, 1.5, 6);
    let t = 0;
    for (const b of sc.beats) {
      b.text = plain(b.say);
      if (voice && b.text) {
        try { b.clip = await Voices.said(b.text, voice); b.speak = Math.max(.3, b.clip.to - b.clip.from); }
        catch (e) { notes.push(`"${b.text.slice(0, 30)}" could not be said: ${e.message}`); }
      }
      if (!b.speak) b.speak = b.text ? A.speakTime(b.say, rate) : 0;
      const need = b.type === 'credits' ? 1.6 + (b.roles?.length || 0) * .45 + 1.2 : TYPES[b.type].min;
      b.len = r3(Math.max(+b.for || 0, b.speak + (b.text ? .5 : 0), need));
      b.t = r3(t); t += b.len;
    }
    const dur = r3(t);
    if (dur > 300) throw new Error(`That makes a ${Math.round(dur)} second film: a launch film is up to five minutes`);

    // 2. a new wide project, then each beat in turn
    LIVE.ops.new_project({ width: 1920, height: 1080, duration: dur, background: look.bg, name: sc.name });
    await Fonts.ready?.([MONO, look.display].map(font => ({ type: 'text', p: { font, weight: 800 } })).concat([{ type: 'text', p: { font: MONO, weight: 500 } }]));
    typed.length = 0;
    const ctx = { sfx: [], glitches: [], cuts: [] }, made = [];
    for (const b of sc.beats) {
      const out = BEAT[b.type](sc, look, b, ctx) || [];
      if (out.length) group(out, `${TYPES[b.type].label.split(':')[0]}${b.title ? ': ' + String(b.title).slice(0, 20) : ''}`);
      made.push({ t: r2(b.t), type: b.type, len: r2(b.len) });
    }
    // the cuts: through static in the terminal look, soft fades in the clean one
    const worlds = S.layers.filter(L => L.type === 'world');
    for (const b of sc.beats.slice(1)) {
      const W = worlds.find(L => Math.abs(L.in - b.t) < .002);
      if (look.glitch) ctx.glitches.push([b.t, .24]);
      if (W) W.tin = look.glitch ? { kind: 'glitch', dur: .2, dir: 'left' } : { kind: 'fade', dur: look.dip ? .45 : .3, dir: 'left' };
    }
    // a reveal dips to black between shots: each shot fades out as the next fades in from black
    if (look.dip) for (const W of worlds) W.tout = { kind: 'fade', dur: .4, dir: 'left' };
    else if (!look.glitch) for (const W of worlds) { const next = worlds.find(X => Math.abs(X.in - W.out) < .002); if (next) W.out = r3(Math.min(dur, W.out + .3)); }
    if (ctx.glitches.length) { const all = []; ctx.glitches.forEach(([t, len], i) => all.push(...glitchAt(t, len, look, i + 1))); group(all, 'Glitches'); }

    // 3. the lines, as captions low on the screen
    const lines = sc.beats.filter(b => b.text).map(b => ({ t: r3(b.t + .15), text: b.say.replace(/\s+/g, ' ').trim(), end: r3(b.t + .15 + b.speak) }));
    const showCaps = sc.captions ?? (look.captions === false ? false : !voice);
    const cap = lines.length && showCaps ? Captions.make({ lines, style: 'clean', words: 7, place: Math.round(S.h * .9), accent: look.accent, font: MONO, color: look.caption, size: 36 }) : { n: 0 };

    // 4. the sound: the lines, the effects, the bed
    if (voice) {
      const T1 = A.track('Narration', 1); T1.narration = true;
      for (const b of sc.beats) { if (!b.clip) continue;
        const a = b.clip, start = b.t + .15 - a.from, sid = newId('s'); (S.sounds ||= {})[sid] = { name: `Narration: ${b.text.slice(0, 32)}`, dur: a.dur }; SND[sid] = a.src;
        A.clipOn(T1, sid, Math.max(0, start), a.dur - Math.max(0, -start), [0, .04], Math.max(0, -start)); }
    }
    const fx = {}, sfx = async n => fx[n] ||= await A.soundOf(n[0].toUpperCase() + n.slice(1), SFX[n][0], SFX[n][1]);
    const Tf = A.track('Sound effects', .55);
    for (const b of sc.beats.slice(1)) A.clipOn(Tf, await sfx(look.cut), b.t - ({ whoosh: .22, air: .45 }[look.cut] || 0), SFX[look.cut][0]);
    for (const tc of ctx.cuts) A.clipOn(Tf, await sfx('tick'), tc, SFX.tick[0]);
    for (const [n, t] of ctx.sfx) if (SFX[n]) A.clipOn(Tf, await sfx(n), t, SFX[n][0]);
    for (const [t, len, chars] of typed) for (let k = 0, n = Math.min(14, Math.ceil(chars / 2)); k < n; k++) A.clipOn(Tf, await sfx('type'), t + len * k / n, SFX.type[0]);
    if (sc.music !== false && sc.music !== 'none') {
      const name = MUSIC[sc.music] ? sc.music : look.music, open = sc.beats[0].type === 'open' ? sc.beats[0].len : 0, Mt = A.track('Music', voice ? .3 : .5);
      A.clipOn(Mt, await A.soundOf({ drive: 'Drive bed', bright: 'Bright bed', swell: 'Swelling score' }[name] || 'Music bed', dur, (ac, len) => MUSIC[name](ac, len, open)), 0, dur, [.2, 1.5]);
    }
    syncAudio(true);
    S.launch = { look: sc.look, script: src };
    projectName = sc.name;
    refresh();
    return { look: sc.look, duration: dur, beats: made, worlds: worlds.length, captions: cap.n || 0, voice, notes };
  }

  // ----- the example -----
  const EXAMPLES = {
    terminal: {
      name: 'Pocket Lab', look: 'terminal', tagline: 'Radio, ports and code in your pocket.',
      product: { kind: 'device', color: '#1e1f22', antenna: true },
      beats: [
        { type: 'open', say: 'Every tool you carry, in one pocket.', sub: 'A pocket tool for radio, ports and code.' },
        { type: 'hero', say: 'This is Pocket Lab.', move: 'orbit' },
        { type: 'spec', at: 'ports', title: '2x USB-C', rows: [['Ports', '2'], ['Speed', '10 Gb/s'], ['Modes', 'host, device']], say: 'Two fast ports: plug it into anything, or plug anything into it.' },
        { type: 'inside', part: 'radio', title: 'Dual-band radio', rows: [['Bands', '2.4 / 5 GHz'], ['Range', '120 m']], say: 'Inside, a radio that listens on both bands.' },
        { type: 'screen', screens: ['#SCAN\n> 2.4 GHz\n5 GHz\n~', '#SCAN 5 GHz\n> ch 36  -48\nch 40  -61\nch 44  -70', '#SAVED\n3 networks\n[100%]'], title: 'Scan, save, replay', say: 'See what is around you, then save it.' },
        { type: 'use', set: 'room', who: 'woman', title: 'At your desk', say: 'At your desk,' },
        { type: 'use', set: 'park', who: 'man', title: 'Or anywhere', say: 'or anywhere you take it.' },
        { type: 'stat', big: '14 h', small: 'on one charge', say: 'Fourteen hours on one charge.' },
        { type: 'credits', roles: [['Hardware', 'A. Rivera'], ['Firmware', 'J. Okafor'], ['Radio', 'M. Lindqvist'], ['Design', 'S. Tanaka']] },
        { type: 'end', sub: 'Radio, ports and code in your pocket.', cta: 'Back it now', date: 'Shipping March 2027' },
      ],
    },
  };
  EXAMPLES.clean = { ...structuredClone(EXAMPLES.terminal), look: 'clean', product: { kind: 'device', color: '#f1f0ec', antenna: true, ink: '#1d3a8a', paper: '#e9eef8' } };
  // a folding phone revealed on black, made up for the example
  EXAMPLES.reveal = {
    name: 'Fold One', look: 'reveal',
    product: { kind: 'phone', fold: 1, color: '#d9d4cc', cap: '#c9cbd0', capFinish: 'chrome', paper: '#3a2a6e', text: '10:09\nWednesday 9 September' },
    beats: [
      { type: 'title', small: 'Introducing', big: 'Fold One' },
      { type: 'sweep', turn: -150, for: 3.2 },
      { type: 'detail', at: 'cameras', for: 3 },
      { type: 'fold', from: 1, to: 0, for: 4.2 },
      { type: 'detail', at: 'hinge', for: 3, glide: 18 },
      { type: 'title', over: 'product', big: 'One screen. No crease.', size: 110 },
      { type: 'detail', at: 'frame', for: 2.8 },
      { type: 'sweep', turn: -20, for: 3.2 },
      { type: 'fold', from: 0, to: 1, for: 3.4 },
      { type: 'title', small: 'Fold One', big: 'Opens up.', sub: 'Coming soon', for: 4 },
    ],
  };

  // a plain phone, and a handheld games console, revealed the same way
  EXAMPLES.handset = {
    name: 'Halo', look: 'reveal',
    product: { kind: 'handset', color: '#e4e2dd', cap: '#b9bcc2', capFinish: 'satin', paper: '#1f4e6e', text: '8:24\nTuesday 8 September' },
    beats: [
      { type: 'sweep', turn: -160, for: 3.4 },
      { type: 'title', small: 'Introducing', big: 'Halo' },
      { type: 'detail', at: 'cameras', for: 3 },
      { type: 'detail', at: 'frame', for: 2.6 },
      { type: 'screen', screens: ['8:24\nTuesday 8 September', 'Good morning\n3 new messages'], for: 3 },
      { type: 'sweep', turn: -20, for: 3 },
      { type: 'title', over: 'product', small: 'Halo', big: 'Light, in your hand.', sub: 'Coming soon', for: 4 },
    ],
  };
  EXAMPLES.console = {
    name: 'Pocket Arcade', look: 'reveal', accent: '#ff5a36',
    product: { kind: 'console', color: '#18191c', cap: '#2e3036', paper: '#c2410c', text: 'PRESS START\nlevel 1' },
    beats: [
      { type: 'title', small: 'Introducing', big: 'Pocket Arcade' },
      { type: 'sweep', turn: -24, for: 3.2 },
      { type: 'detail', at: 'pad', for: 2.6 },
      { type: 'detail', at: 'buttons', for: 2.6 },
      { type: 'screen', screens: ['PRESS START\nlevel 1', 'LEVEL 1\nready', 'HIGH SCORE\n128 400'], for: 3.4 },
      { type: 'detail', at: 'shoulder', for: 2.4 },
      { type: 'title', over: 'product', small: 'Pocket Arcade', big: 'Play anywhere.', sub: 'Coming soon', for: 4 },
    ],
  };
  // a little desk robot that wakes up: its lights come on, its face lights up, it turns to look at you
  EXAMPLES.robot = {
    name: 'Pip', look: 'reveal', accent: '#f06a32',
    product: { kind: 'robot', color: '#e6e6e3', cap: '#f06a32', ink: '#f5f4ef', text: 'calm' },
    beats: [
      { type: 'sweep', turn: -20, for: 3.2 },
      { type: 'detail', at: 'lights', for: 2.6 },
      { type: 'screen', screens: ['asleep', 'calm', 'happy'], for: 3.4 },
      { type: 'title', small: 'Introducing', big: 'Pip' },
      { type: 'detail', at: 'camera', for: 2.6 },
      { type: 'detail', at: 'turret', for: 2.6 },
      { type: 'screen', screens: ['listening', 'talking'], for: 3.2 },
      { type: 'title', over: 'product', small: 'Pip', big: 'Wakes to your word.', sub: 'Coming soon', for: 4 },
    ],
  };
  const MORE = { handset: 'a phone', console: 'a games console', robot: 'a desk robot' };

  // ----- the window -----
  const flat = v => JSON.stringify(v, null, 1).replace(/\n\s*/g, ' ');
  const pretty = o => '{\n' + Object.entries(o).map(([k, v]) => `  ${JSON.stringify(k)}: ` + (Array.isArray(v) && v.some(x => x && typeof x === 'object')
    ? '[\n' + v.map(x => '    ' + flat(x)).join(',\n') + '\n  ]' : flat(v))).join(',\n') + '\n}';
  function open(lookName = 'terminal', example = null) {
    const wrap = document.createElement('div'); wrap.className = 'modal-wrap';
    let lookSel = LOOKS[lookName] ? lookName : 'terminal';
    const first = example && EXAMPLES[example] ? EXAMPLES[example] : null;
    const voiceOpts = () => { const v = Voices.ready ? Voices.voices : [];
      return v.length ? v.map(n => `<option value="${html(n)}">${html(n === 'default' ? 'The model\'s own' : n)}</option>`).join('') + '<option value="none">No voice, captions only</option>'
        : '<option value="none">Captions only (no voices downloaded)</option>'; };
    const draw = () => {
      wrap.innerHTML = `<div class="modal shorts launch"><h3>Make a launch film</h3>
        <p class="formnote">A wide 16:9 film that launches a product, from a script of beats: the product in a studio, callouts on its parts, its insides, its screen, people using it, credits and an end card, with the cuts, sound and music made for you as ordinary layers to change. It starts a new project; Undo brings back what was here.</p>
        <div class="shlooks">${Object.entries(LOOKS).map(([k, l]) => `<button class="shlook${k === lookSel ? ' on' : ''}" data-look="${k}"><b>${html(l.label)}</b><em>${html(l.about)}</em></button>`).join('')}</div>
        <label class="shlab" for="lascript">Script</label>
        <textarea id="lascript" class="shscript" spellcheck="false" wrap="off">${html(pretty(EXAMPLES[lookSel]))}</textarea>
        <p class="formnote">Each beat has a <b>type</b> (${Object.keys(TYPES).join(', ')}) and a line to <b>say</b>. A spec beat takes <b>at</b> (${Object.keys(SPOTS).join(', ')}), <b>title</b> and <b>rows</b>; inside takes <b>part</b> (${Object.keys(INSIDE).join(', ')}); screen takes <b>screens</b>; use takes <b>set</b> and <b>who</b>; stat takes <b>big</b>; credits takes <b>roles</b>; end takes <b>cta</b> and <b>date</b>. With a folding phone (<b>"kind": "phone"</b>), fold opens it (<b>from</b> 1 shut, <b>to</b> 0 open), detail and spec take its own <b>at</b> (${Object.keys(Product.PHONE_SPOTS).join(', ')}; a phone or a games console have theirs), and title takes <b>small</b>, <b>big</b>, <b>sub</b> and <b>over</b>.</p>
        <div class="shvoice"><label for="lavoice">Voice</label><select id="lavoice" class="mfield">${voiceOpts()}</select></div>
        <p class="shmsg formnote" hidden></p>
        <div class="mbtns"><button class="btn" data-example>Start from the example</button><button class="btn" data-c>Cancel</button><button class="btn primary" data-make>Make the film</button></div></div>`;
    };
    draw(); document.body.appendChild(wrap);
    if (first) wrap.querySelector('#lascript').value = pretty(first);
    const close = () => wrap.remove();
    wrap.addEventListener('click', async e => {
      const b = e.target.closest('button'); if (e.target === wrap) return close(); if (!b) return;
      if (b.dataset.look) {
        const text = wrap.querySelector('#lascript').value, mine = text !== pretty(EXAMPLES[lookSel]), v = wrap.querySelector('#lavoice').value;
        lookSel = b.dataset.look; draw(); if (mine) wrap.querySelector('#lascript').value = text; wrap.querySelector('#lavoice').value = v; return;
      }
      if (b.dataset.c != null) return close();
      if (b.dataset.example != null) { wrap.querySelector('#lascript').value = pretty(EXAMPLES[lookSel]); return; }
      if (b.dataset.make != null) {
        const msg = wrap.querySelector('.shmsg'), say = t => { msg.hidden = false; msg.textContent = t; };
        let sc; try { sc = JSON.parse(wrap.querySelector('#lascript').value); } catch (err) { return say(`The script is not valid JSON: ${err.message}`); }
        sc.look = lookSel; const v = wrap.querySelector('#lavoice').value; sc.voice = v === 'none' ? 'none' : v;
        b.disabled = true; say('Making it: the studio, the callouts, the cuts and the sound…');
        try { const r = await build(sc); close(); status(`A ${Math.round(r.duration)} second launch film: ${r.beats.length} beats${r.voice ? `, said in ${r.voice}` : ''}${r.notes.length ? `. ${r.notes[0]}` : ''}`); }
        catch (err) { b.disabled = false; say(err.message); }
      }
    });
    document.addEventListener('keydown', function esc(e) { if (e.key === 'Escape' && wrap.isConnected) { close(); document.removeEventListener('keydown', esc); } });
  }

  const addCmd = (label, run) => COMMANDS.push({ group: 'File', label, keys: [], run });
  addCmd('Make a launch film…', () => open());
  for (const [k, l] of Object.entries(LOOKS)) addCmd(`Make a launch film: ${l.label.split(':')[0]}`, () => open(k));
  for (const [k, what] of Object.entries(MORE)) addCmd(`Make a launch film: Reveal of ${what}`, () => open(EXAMPLES[k].look, k));

  Object.assign(LIVE.ops, {
    make_launch: async a => {
      const sc = a?.script ? (typeof a.script === 'string' ? JSON.parse(a.script) : a.script) : a?.example ? structuredClone(EXAMPLES[a.example] || EXAMPLES.terminal) : a;
      if (a?.voice !== undefined && sc) sc.voice = a.voice;
      const r = await build(sc);
      return { ok: true, message: `made a ${r.duration.toFixed(1)} s launch film in the ${r.look} look: ${r.beats.length} beats${r.voice ? `, said in ${r.voice}` : ', no voice'}`, ...r };
    },
    launch_options: () => ({ looks: Object.fromEntries(Object.entries(LOOKS).map(([k, l]) => [k, l.about])), beats: Object.fromEntries(Object.entries(TYPES).map(([k, x]) => [k, x.label])),
      spots: Object.fromEntries(Object.entries(SPOTS).map(([k, s]) => [k, s.label])), product_spots: Object.fromEntries(Object.entries(Product.KIND_SPOTS).map(([kind, t]) => [kind, Object.fromEntries(Object.entries(t).map(([k, s]) => [k, s.label]))])), insides: Object.keys(INSIDE), moves: Object.fromEntries(MOVES),
      sets: Object.fromEntries(Shorts.SET_LIST), products: Object.fromEntries(Object.entries(Product.KINDS).map(([k, x]) => [k, x.label])), examples: EXAMPLES }),
  });

  return { LOOKS, LOOK_LIST, TYPES, SPOTS, INSIDE, EXAMPLES, build, open, check };
})();
