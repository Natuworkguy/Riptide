// ---------- Particles: confetti, sparks, snow, rain, bubbles, dust and stars from an emitter ----------
// A particles layer sends out bits from its box (the emitter: a point, a line or an area), Rate a second and Burst all
// at once at its start, each flying at Speed px a second towards Direction°, spread over Spread°, pulled by Gravity,
// slowed by Drag, pushed by Wind, turning at Spin° a second, for Life seconds, fading out at the end. Each bit's path
// is worked out from the time alone (from its number and the seed), so scrubbing, looping and exports show exactly
// the same thing, and nothing has to be simulated first. Kind sets how a bit looks and moves: confetti flutters,
// sparks streak along their way, snow and bubbles drift from side to side, dust hangs, stars twinkle, rain falls in
// streaks slanted by the wind, nearer drops longer, quicker and fainter, already falling when the layer starts. Stop after
// ends the stream after that many seconds while what is out flies on. Its three
// colours are Fill, Fill 2 and Mid 1; each bit takes one of them. Loaded before app.js, which keeps the props.
const Particles = (() => {
  const KINDS = [['confetti', 'Confetti'], ['sparks', 'Sparks'], ['snow', 'Snow'], ['rain', 'Rain'], ['bubbles', 'Bubbles'], ['dust', 'Dust'], ['stars', 'Stars']];
  const KEYS = ['ptKind', 'ptRate', 'ptBurst', 'ptStop', 'ptLife', 'ptSpeed', 'ptDir', 'ptSpread', 'ptGravity', 'ptDrag', 'ptWind', 'ptSize', 'ptSizeVar', 'ptSpin', 'ptSeed'];
  const LABEL = { ptKind: 'Kind', ptRate: 'Rate /s', ptBurst: 'Burst', ptStop: 'Stop after s', ptLife: 'Life s', ptSpeed: 'Speed', ptDir: 'Direction°', ptSpread: 'Spread°', ptGravity: 'Gravity',
    ptDrag: 'Drag %', ptWind: 'Wind', ptSize: 'Size', ptSizeVar: 'Size vary %', ptSpin: 'Spin°/s', ptSeed: 'Seed' };
  const DEFAULTS = { ptKind: 'confetti', ptRate: 40, ptBurst: 80, ptStop: 0, ptLife: 3, ptSpeed: 700, ptDir: -90, ptSpread: 50, ptGravity: 900, ptDrag: 35, ptWind: 0,
    ptSize: 14, ptSizeVar: 50, ptSpin: 540, ptSeed: 1 };
  // what each kind starts as, when it is added or picked
  const PRESETS = {
    confetti: { ptRate: 40, ptBurst: 80, ptLife: 3, ptSpeed: 700, ptDir: -90, ptSpread: 50, ptGravity: 900, ptDrag: 35, ptWind: 0, ptSize: 14, ptSizeVar: 50, ptSpin: 540, fill: '#ff5a5f', fill2: '#ffd84c', mid1: '#3ec7ff' },
    sparks: { ptRate: 120, ptBurst: 0, ptLife: .9, ptSpeed: 650, ptDir: -90, ptSpread: 70, ptGravity: 1200, ptDrag: 10, ptWind: 0, ptSize: 4, ptSizeVar: 40, ptSpin: 0, fill: '#ffd27a', fill2: '#ff8a3d', mid1: '#fff4cc' },
    snow: { ptRate: 30, ptBurst: 0, ptLife: 8, ptSpeed: 40, ptDir: 90, ptSpread: 30, ptGravity: 0, ptDrag: 0, ptWind: 20, ptSize: 7, ptSizeVar: 60, ptSpin: 0, fill: '#ffffff', fill2: '#eaf3ff', mid1: '#ffffff' },
    rain: { ptRate: 700, ptBurst: 0, ptSpeed: 1500, ptDir: 90, ptSpread: 4, ptGravity: 0, ptDrag: 0, ptWind: 160, ptSize: 2, ptSizeVar: 50, ptSpin: 0, fill: '#d6e6ff', fill2: '#ffffff', mid1: '#a9c4e6' },
    bubbles: { ptRate: 8, ptBurst: 0, ptLife: 5, ptSpeed: 90, ptDir: -90, ptSpread: 20, ptGravity: -20, ptDrag: 0, ptWind: 0, ptSize: 26, ptSizeVar: 60, ptSpin: 0, fill: '#bfe9ff', fill2: '#ffffff', mid1: '#9fd8ff' },
    dust: { ptRate: 25, ptBurst: 0, ptLife: 6, ptSpeed: 15, ptDir: -90, ptSpread: 180, ptGravity: 0, ptDrag: 0, ptWind: 6, ptSize: 3, ptSizeVar: 70, ptSpin: 0, fill: '#ffffff', fill2: '#ffe9c7', mid1: '#ffffff' },
    stars: { ptRate: 18, ptBurst: 0, ptLife: 2.2, ptSpeed: 60, ptDir: -90, ptSpread: 180, ptGravity: 0, ptDrag: 20, ptWind: 0, ptSize: 16, ptSizeVar: 60, ptSpin: 90, fill: '#fff3a3', fill2: '#ffffff', mid1: '#ffd84c' },
  };
  // rain comes from a line just above the frame, as wide as the frame and a bit more for the wind's slant, and lives
  // long enough for its slowest drops to reach the bottom (the frame's size known only when it is picked)
  for (const [k, f] of [['x', () => Math.round(S.w / 2 - S.w * .1)], ['y', () => -40], ['w', () => Math.round(S.w * 1.4)], ['h', () => 10], ['ptLife', () => +((S.h + 100) / 620).toFixed(2)]])
    Object.defineProperty(PRESETS.rain, k, { get: () => typeof S !== 'undefined' ? f() : undefined, enumerable: true });
  // a number from 0 to 1 for particle I's K-th trait, the same every time
  const rnd = (seed, i, k) => { let h = Math.imul((i + 1013) ^ Math.imul(seed + 7, 0x9e3779b1), 0x85ebca6b) ^ Math.imul(k + 31, 0xc2b2ae35);
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39); h ^= h >>> 15; return (h >>> 0) / 4294967296; };

  // where particle I is, AGE seconds after it was born: [x, y, angle, size, alpha, colour index, vx, vy], or null
  function at(o, i, age) {
    const s = Math.round(+o.ptSeed || 1), r = k => rnd(s, i, k), kind = o.ptKind || 'confetti';
    const life = Math.max(.05, +o.ptLife || 1) * (.75 + r(1) * .5); if (age < 0 || age >= life) return null;
    const w = Math.abs(o.w || 0), h = Math.abs(o.h || 0), x0 = (r(2) - .5) * w, y0 = (r(3) - .5) * h;
    const dir = ((+o.ptDir || 0) + (r(4) - .5) * (+o.ptSpread || 0)) * Math.PI / 180, sp = Math.max(0, +o.ptSpeed || 0) * (.6 + r(5) * .8);
    const vx = Math.cos(dir) * sp, vy = Math.sin(dir) * sp, g = +o.ptGravity || 0, wind = +o.ptWind || 0, k = Math.max(0, +o.ptDrag || 0) / 100 * 4;
    // drag slows the throw towards the wind's speed and a falling bit towards its own falling speed
    let x, y, ux, uy;
    if (k < 1e-4) { x = x0 + vx * age + wind * age; y = y0 + vy * age + .5 * g * age * age; ux = vx + wind; uy = vy + g * age; }
    else { const e = Math.exp(-k * age), f = (1 - e) / k;
      x = x0 + vx * f + wind * (age - f); y = y0 + vy * f + g / k * (age - f); ux = vx * e + wind * (1 - e); uy = vy * e + g / k * (1 - e); }
    let ang = (r(6) * 360 + (+o.ptSpin || 0) * (r(7) < .5 ? -1 : 1) * (.5 + r(8)) * age) * Math.PI / 180;
    // snow, bubbles and dust sway from side to side as they go
    if (kind === 'snow' || kind === 'bubbles' || kind === 'dust') x += Math.sin(age * (1.2 + r(9) * 1.5) + r(10) * 6.3) * (kind === 'dust' ? 6 : 18) * (o.ptSize / 8 || 1);
    const size = Math.max(.5, (+o.ptSize || 1) * (1 + ((r(11) - .5) * 2) * Math.max(0, Math.min(100, +o.ptSizeVar || 0)) / 100));
    // rain: near drops (a quarter of them) longer, faster and fainter, far ones fine and slow
    if (kind === 'rain') { const near = r(15) > .75 ? 1.6 : .7 + r(15) * .5; x = x0 + (x - x0) * near; y = y0 + (y - y0) * near; ux *= near; uy *= near; }
    const u = age / life, fadeIn = kind === 'sparks' || kind === 'confetti' || kind === 'rain' ? 1 : Math.min(1, u / .12), fadeOut = kind === 'confetti' ? Math.min(1, (1 - u) / .15) : Math.min(1, (1 - u) / .35);
    let a = Math.max(0, Math.min(1, fadeIn * fadeOut));
    if (kind === 'stars') a *= .55 + .45 * Math.sin(age * (6 + r(12) * 6) + r(13) * 6.3);
    return [x, y, ang, size, a, Math.floor(r(14) * 3), ux, uy, r(15)];
  }
  // every particle alive at T: the burst at the start, then RATE a second
  function alive(o, age0) {
    const out = [], rate = Math.max(0, +o.ptRate || 0), life = Math.max(.05, +o.ptLife || 1) * 1.25, burst = Math.max(0, Math.min(2000, Math.round(+o.ptBurst || 0)));
    for (let i = 0; i < burst; i++) { const p = at(o, -1 - i, age0); if (p) out.push(p); }
    // Stop after: no new bits once that long has gone by, the ones out already flying on
    const stop = +o.ptStop > 0 ? +o.ptStop : Infinity;
    if (rate > 0) { const first = Math.max(0, Math.ceil((age0 - life) * rate)), last = Math.floor(Math.min(age0, stop - 1e-9) * rate);
      // rain is already falling when the layer starts: drops born before it, still in the air
      const from = (o.ptKind === 'rain') ? Math.ceil((age0 - life) * rate) : first;
      for (let i = Math.max(from, last - 4000); i <= last; i++) { if (i < 0 && o.ptKind !== 'rain') continue; const p = at(o, i < 0 ? 1e7 - i : i, age0 - i / rate); if (p) out.push(p); } }
    return out;
  }
  // the layer, round its middle: each bit as its kind looks
  function draw(c, o, age, colors) {
    const kind = o.ptKind || 'confetti', ps = alive(o, age), a0 = c.globalAlpha;
    for (const [x, y, ang, s, a, ci, ux, uy, rr] of ps) {
      if (a <= .003) continue;
      c.globalAlpha = a0 * a; const col = colors[ci] || colors[0];
      if (kind === 'confetti') {
        // a paper square seen turning over: its height goes with how it faces
        const flip = Math.cos(ang * 1.7 + rr * 6.3);
        c.save(); c.translate(x, y); c.rotate(ang); c.scale(1, Math.max(.08, Math.abs(flip)));
        c.fillStyle = flip < 0 ? shade(col) : col; c.fillRect(-s / 2, -s * .3, s, s * .6); c.restore();
      } else if (kind === 'sparks') {
        const v = Math.hypot(ux, uy) || 1, L = Math.min(s * 10, v * .045 + s);
        c.strokeStyle = col; c.lineWidth = s * .55; c.lineCap = 'round';
        c.beginPath(); c.moveTo(x, y); c.lineTo(x - ux / v * L, y - uy / v * L); c.stroke();
      } else if (kind === 'rain') {
        // a streak as long as it falls in a thirtieth of a second, nearer drops wider and fainter
        const v = Math.hypot(ux, uy) || 1, L = v * .034, near = rr > .75; c.globalAlpha = a0 * a * (near ? .32 : .55);
        c.strokeStyle = col; c.lineWidth = s * (near ? 1.4 : .6); c.lineCap = 'round';
        c.beginPath(); c.moveTo(x, y); c.lineTo(x - ux / v * L, y - uy / v * L); c.stroke();
      } else if (kind === 'bubbles') {
        c.strokeStyle = col; c.lineWidth = Math.max(1, s * .07); c.beginPath(); c.arc(x, y, s / 2, 0, Math.PI * 2); c.stroke();
        c.fillStyle = col; c.globalAlpha = a0 * a * .5; c.beginPath(); c.arc(x - s * .16, y - s * .16, s * .09, 0, Math.PI * 2); c.fill();
      } else if (kind === 'stars') {
        c.save(); c.translate(x, y); c.rotate(ang); c.fillStyle = col; c.beginPath();
        for (let k = 0; k < 8; k++) { const rr2 = k % 2 ? s * .14 : s / 2, q = k * Math.PI / 4; c.lineTo(Math.cos(q) * rr2, Math.sin(q) * rr2); }
        c.closePath(); c.fill(); c.restore();
      } else {
        // snow and dust: soft round flakes
        c.fillStyle = col; c.beginPath(); c.arc(x, y, s / 2, 0, Math.PI * 2); c.fill();
        if (kind === 'snow' && s > 4) { c.globalAlpha = a0 * a * .35; c.beginPath(); c.arc(x, y, s * .8, 0, Math.PI * 2); c.fill(); }
      }
    }
    c.globalAlpha = a0;
    return ps.length;
  }
  const shade = h => { const v = /^#[0-9a-f]{6}$/i.test(h) ? [1, 3, 5].map(i => Math.round(parseInt(h.slice(i, i + 2), 16) * .72)) : [80, 80, 80];
    return '#' + v.map(x => x.toString(16).padStart(2, '0')).join(''); };
  return { KINDS, KEYS, LABEL, DEFAULTS, PRESETS, at, alive, draw };
})();
