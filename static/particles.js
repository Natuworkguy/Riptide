// ---------- Particles: confetti, sparks, snow, rain, bubbles, dust, stars and fireworks from an emitter ----------
// A particles layer sends out bits from its box (the emitter: a point, a line or an area), Rate a second and Burst all
// at once at its start, each flying at Speed px a second towards Direction°, spread over Spread°, pulled by Gravity,
// slowed by Drag, pushed by Wind, turning at Spin° a second, for Life seconds, fading out at the end. Each bit's path
// is worked out from the time alone (from its number and the seed), so scrubbing, looping and exports show exactly
// the same thing, and nothing has to be simulated first. Kind sets how a bit looks and moves: confetti flutters,
// sparks streak along their way, snow and bubbles drift from side to side, dust hangs, stars twinkle, rain falls in
// streaks slanted by the wind, nearer drops longer, quicker and fainter, already falling when the layer starts;
// fireworks are shells that rise and burst into trailing sparks; warp speed rushes stars out of the middle at you. Stop after
// ends the stream after that many seconds while what is out flies on. Its three
// colours are Fill, Fill 2 and Mid 1; each bit takes one of them. Loaded before app.js, which keeps the props.
const Particles = (() => {
  const KINDS = [['confetti', 'Confetti'], ['sparks', 'Sparks'], ['snow', 'Snow'], ['rain', 'Rain'], ['bubbles', 'Bubbles'], ['dust', 'Dust'], ['stars', 'Stars'], ['fireworks', 'Fireworks'], ['warp', 'Warp speed'], ['smoke', 'Smoke'], ['mist', 'Mist'], ['embers', 'Embers']];
  const KEYS = ['ptKind', 'ptRate', 'ptBurst', 'ptStop', 'ptLife', 'ptSpeed', 'ptDir', 'ptSpread', 'ptGravity', 'ptDrag', 'ptWind', 'ptSize', 'ptSizeVar', 'ptSpin', 'ptSeed', 'ptEmitter', 'ptEndSize', 'ptFadeIn', 'ptFadeOut', 'ptColorMode', 'ptLimit'];
  const LABEL = { ptKind: 'Kind', ptRate: 'Rate /s', ptBurst: 'Burst', ptStop: 'Stop after s', ptLife: 'Life s', ptSpeed: 'Speed', ptDir: 'Direction°', ptSpread: 'Spread°', ptGravity: 'Gravity',
    ptDrag: 'Drag %', ptWind: 'Wind', ptSize: 'Size', ptSizeVar: 'Size vary %', ptSpin: 'Spin°/s', ptSeed: 'Seed', ptEmitter:'Emitter', ptEndSize:'End size %', ptFadeIn:'Fade in %', ptFadeOut:'Fade out %', ptColorMode:'Colour over life', ptLimit:'Particle limit' };
  const DEFAULTS = { ptKind: 'confetti', ptRate: 40, ptBurst: 80, ptStop: 0, ptLife: 3, ptSpeed: 700, ptDir: -90, ptSpread: 50, ptGravity: 900, ptDrag: 35, ptWind: 0,
    ptSize: 14, ptSizeVar: 50, ptSpin: 540, ptSeed: 1, ptEmitter:'box', ptEndSize:100, ptFadeIn:-1, ptFadeOut:-1, ptColorMode:'random', ptLimit:4000 };
  // what each kind starts as, when it is added or picked
  const PRESETS = {
    smoke: { ptRate: 65, ptBurst: 0, ptLife: 6, ptSpeed: 38, ptDir: -90, ptSpread: 55, ptGravity: -12, ptDrag: 20, ptWind: 18, ptSize: 42, ptSizeVar: 35, ptSpin: 8, ptEndSize: 340, ptFadeIn: 20, ptFadeOut: 75, ptColorMode:'life', fill:'#bdb9b6', fill2:'#797877', mid1:'#383a40' },
    mist: { ptRate: 45, ptBurst: 0, ptLife: 8, ptSpeed: 20, ptDir: 0, ptSpread: 45, ptGravity: -2, ptDrag: 75, ptWind: 30, ptSize: 80, ptSizeVar: 60, ptSpin: 0, ptEndSize: 220, ptFadeIn: 25, ptFadeOut: 80, ptColorMode:'life', fill:'#cad8e4', fill2:'#a1b5c3', mid1:'#8193a8' },
    embers: { ptRate: 90, ptBurst: 12, ptLife: 2.8, ptSpeed: 88, ptDir: -90, ptSpread: 65, ptGravity: -18, ptDrag: 25, ptWind: 18, ptSize: 5, ptSizeVar: 55, ptSpin: 0, ptEndSize: 25, ptFadeIn: 0, ptFadeOut: 75, ptColorMode:'life', fill:'#fff1ad', fill2:'#ff7c27', mid1:'#5b1c0c' },
    confetti: { ptRate: 40, ptBurst: 80, ptLife: 3, ptSpeed: 700, ptDir: -90, ptSpread: 50, ptGravity: 900, ptDrag: 35, ptWind: 0, ptSize: 14, ptSizeVar: 50, ptSpin: 540, fill: '#ff5a5f', fill2: '#ffd84c', mid1: '#3ec7ff' },
    sparks: { ptRate: 120, ptBurst: 0, ptLife: .9, ptSpeed: 650, ptDir: -90, ptSpread: 70, ptGravity: 1200, ptDrag: 10, ptWind: 0, ptSize: 4, ptSizeVar: 40, ptSpin: 0, fill: '#ffd27a', fill2: '#ff8a3d', mid1: '#fff4cc' },
    snow: { ptRate: 30, ptBurst: 0, ptLife: 8, ptSpeed: 40, ptDir: 90, ptSpread: 30, ptGravity: 0, ptDrag: 0, ptWind: 20, ptSize: 7, ptSizeVar: 60, ptSpin: 0, fill: '#ffffff', fill2: '#eaf3ff', mid1: '#ffffff' },
    rain: { ptRate: 700, ptBurst: 0, ptSpeed: 1500, ptDir: 90, ptSpread: 4, ptGravity: 0, ptDrag: 0, ptWind: 160, ptSize: 2, ptSizeVar: 50, ptSpin: 0, fill: '#d6e6ff', fill2: '#ffffff', mid1: '#a9c4e6' },
    bubbles: { ptRate: 8, ptBurst: 0, ptLife: 5, ptSpeed: 90, ptDir: -90, ptSpread: 20, ptGravity: -20, ptDrag: 0, ptWind: 0, ptSize: 26, ptSizeVar: 60, ptSpin: 0, fill: '#bfe9ff', fill2: '#ffffff', mid1: '#9fd8ff' },
    dust: { ptRate: 25, ptBurst: 0, ptLife: 6, ptSpeed: 15, ptDir: -90, ptSpread: 180, ptGravity: 0, ptDrag: 0, ptWind: 6, ptSize: 3, ptSizeVar: 70, ptSpin: 0, fill: '#ffffff', fill2: '#ffe9c7', mid1: '#ffffff' },
    fireworks: { ptRate: 1.2, ptBurst: 2, ptLife: 1.8, ptSpeed: 680, ptDir: -90, ptSpread: 18, ptGravity: 420, ptDrag: 55, ptWind: 0, ptSize: 3.5, ptSizeVar: 30, ptSpin: 0, fill: '#ff4f6d', fill2: '#4fc3ff', mid1: '#ffd36b' },
    warp: { ptRate: 260, ptBurst: 0, ptLife: 3, ptSpeed: 600, ptDir: 0, ptSpread: 0, ptGravity: 0, ptDrag: 0, ptWind: 0, ptSize: 2.2, ptSizeVar: 60, ptSpin: 0, fill: '#ffffff', fill2: '#bcd7ff', mid1: '#ffe2bd' },
    stars: { ptRate: 18, ptBurst: 0, ptLife: 2.2, ptSpeed: 60, ptDir: -90, ptSpread: 180, ptGravity: 0, ptDrag: 20, ptWind: 0, ptSize: 16, ptSizeVar: 60, ptSpin: 90, fill: '#fff3a3', fill2: '#ffffff', mid1: '#ffd84c' },
  };
  // fireworks go up from a line along the bottom of the frame, across the middle two thirds of it
  for (const [k, f] of [['x', () => Math.round(S.w / 2)], ['y', () => S.h + 10], ['w', () => Math.round(S.w * .66)], ['h', () => 10]])
    Object.defineProperty(PRESETS.fireworks, k, { get: () => typeof S !== 'undefined' ? f() : undefined, enumerable: true });
  // warp speed rushes out of the middle of the frame
  for (const [k, f] of [['x', () => Math.round(S.w / 2)], ['y', () => Math.round(S.h / 2)], ['w', () => 2], ['h', () => 2]])
    Object.defineProperty(PRESETS.warp, k, { get: () => typeof S !== 'undefined' ? f() : undefined, enumerable: true });
  // rain comes from a line just above the frame, as wide as the frame and a bit more for the wind's slant, and lives
  // long enough for its slowest drops to reach the bottom (the frame's size known only when it is picked)
  for (const [k, f] of [['x', () => Math.round(S.w / 2 - S.w * .1)], ['y', () => -40], ['w', () => Math.round(S.w * 1.4)], ['h', () => 10], ['ptLife', () => +((S.h + 100) / 620).toFixed(2)]])
    Object.defineProperty(PRESETS.rain, k, { get: () => typeof S !== 'undefined' ? f() : undefined, enumerable: true });
  // a number from 0 to 1 for particle I's K-th trait, the same every time
  const safeRate = v => Number.isFinite(+v) ? Math.max(0,Math.min(100000,+v)) : 0;
  const rnd = (seed, i, k) => { let h = Math.imul((i + 1013) ^ Math.imul(seed + 7, 0x9e3779b1), 0x85ebca6b) ^ Math.imul(k + 31, 0xc2b2ae35);
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39); h ^= h >>> 15; return (h >>> 0) / 4294967296; };

  // where particle I is, AGE seconds after it was born: [x, y, angle, size, alpha, colour index, vx, vy], or null
  function at(o, i, age) {
    const s = Math.round(Number.isFinite(+o.ptSeed) ? +o.ptSeed : 1), r = k => rnd(s, i, k), kind = o.ptKind || 'confetti';
    const life = Math.max(.05, +o.ptLife || 1) * (.75 + r(1) * .5); if (age < 0 || age >= life) return null;
    const w = Math.abs(o.w || 0), h = Math.abs(o.h || 0);
    const ellipse = o.ptEmitter === 'ellipse', point = o.ptEmitter === 'point', radius = Math.sqrt(r(2)), theta = r(3)*Math.PI*2;
    const x0 = point ? 0 : ellipse ? Math.cos(theta)*radius*w/2 : (r(2)-.5)*w, y0 = point ? 0 : ellipse ? Math.sin(theta)*radius*h/2 : (r(3)-.5)*h;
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
    let size = Math.max(.5, (+o.ptSize || 1) * (1 + ((r(11) - .5) * 2) * Math.max(0, Math.min(100, +o.ptSizeVar || 0)) / 100));
    // rain: near drops (a quarter of them) longer, faster and fainter, far ones fine and slow
    if (kind === 'rain') { const near = r(15) > .75 ? 1.6 : .7 + r(15) * .5; x = x0 + (x - x0) * near; y = y0 + (y - y0) * near; ux *= near; uy *= near; }
    const u = age / life, fadeIn = kind === 'sparks' || kind === 'confetti' || kind === 'rain' ? 1 : Math.min(1, u / .12), fadeOut = kind === 'confetti' ? Math.min(1, (1 - u) / .15) : Math.min(1, (1 - u) / .35);
    const fi = Number(o.ptFadeIn), fo = Number(o.ptFadeOut);
    let a = Math.max(0, Math.min(1, (fi >= 0 ? (fi === 0 ? 1 : Math.min(1, u / (fi/100))) : fadeIn) * (fo >= 0 ? (fo === 0 ? 1 : Math.min(1, (1-u) / (fo/100))) : fadeOut)));
    size *= 1 + (Math.max(0,Math.min(1000, +(o.ptEndSize ?? 100)))/100-1)*u;
    if (kind === 'stars') a *= .55 + .45 * Math.sin(age * (6 + r(12) * 6) + r(13) * 6.3);
    return [x, y, ang, size, a, Math.floor(r(14) * 3), ux, uy, r(15), u];
  }
  // every particle alive at T: the burst at the start, then RATE a second
  function alive(o, age0) {
    if (!Number.isFinite(age0) || Math.abs(age0)>1e8) return [];
    const limit = Math.max(1, Math.min(4000, Math.round(+o.ptLimit || 4000)));
    const out = [], rate = safeRate(o.ptRate), life = Math.max(.05, +o.ptLife || 1) * 1.25, burst = Math.max(0, Math.min(2000, Math.round(+o.ptBurst || 0)));
    for (let i = 0; i < burst && out.length < limit; i++) { const p = at(o, -1 - i, age0); if (p) out.push(p); }
    // Stop after: no new bits once that long has gone by, the ones out already flying on
    const stop = +o.ptStop > 0 ? +o.ptStop : Infinity;
    if (rate > 0) { const first = Math.max(0, Math.ceil((age0 - life) * rate)), last = Math.floor(Math.min(age0, stop - 1e-9) * rate);
      // rain is already falling when the layer starts: drops born before it, still in the air
      const from = (o.ptKind === 'rain') ? Math.ceil((age0 - life) * rate) : first;
      for (let i = Math.max(from, last - limit + 1); i <= last && out.length < limit; i++) { if (i < 0 && o.ptKind !== 'rain') continue; const p = at(o, i < 0 ? 1e7 - i : i, age0 - i / rate); if (p) out.push(p); } }
    return out;
  }
  const CHOICES = {ptEmitter:[['box','Box / line'],['point','Point'],['ellipse','Ellipse']], ptColorMode:[['random','Random palette'],['life','Over life']]};
  function lifeColor(colors,u) {
    const a=colors[u<.5?0:1], b=colors[u<.5?1:2], f=(u*2)%1 || (u===1?1:0);
    if(!/^#[0-9a-f]{6}$/i.test(a)||!/^#[0-9a-f]{6}$/i.test(b))return a||colors[0];
    return '#'+[1,3,5].map(i=>Math.round(parseInt(a.slice(i,i+2),16)*(1-f)+parseInt(b.slice(i,i+2),16)*f).toString(16).padStart(2,'0')).join('');
  }
  // the layer, round its middle: each bit as its kind looks
  function draw(c, o, age, colors) {
    if (!Number.isFinite(age) || Math.abs(age)>1e8) return 0;
    if (o.ptKind === 'fireworks') return fireworks(c, o, age, colors);
    if (o.ptKind === 'warp') return warp(c, o, age, colors);
    const kind = o.ptKind || 'confetti', ps = alive(o, age), a0 = c.globalAlpha;
    for (const [x, y, ang, s, a, ci, ux, uy, rr, u] of ps) {
      if (a <= .003) continue;
      c.globalAlpha = a0 * a; const col = o.ptColorMode === 'life' ? lifeColor(colors,u) : colors[ci] || colors[0];
      if (kind === 'confetti') {
        // a paper square seen turning over: its height goes with how it faces
        const flip = Math.cos(ang * 1.7 + rr * 6.3);
        c.save(); c.translate(x, y); c.rotate(ang); c.scale(1, Math.max(.08, Math.abs(flip)));
        c.fillStyle = flip < 0 ? shade(col) : col; c.fillRect(-s / 2, -s * .3, s, s * .6); c.restore();
      } else if (kind === 'smoke' || kind === 'mist' || kind === 'embers') {
        const r=Math.max(.5,s/2), gr=c.createRadialGradient(x,y,0,x,y,r);
        gr.addColorStop(0,col); gr.addColorStop(.24,/^#[0-9a-f]{6}$/i.test(col)?col+'a0':col); gr.addColorStop(1,/^#[0-9a-f]{6}$/i.test(col)?col+'00':'transparent');
        c.globalAlpha=a0*a*(kind==='mist'?.09:kind==='smoke'?.19:1);
        c.fillStyle=gr;c.fillRect(x-r,y-r,2*r,2*r);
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
  // ----- fireworks: shells rise from the emitter Rate a second (Burst of them at the start), slowing as they climb, and
  // burst a little before the top of their climb into sparks that spread round, slow in the air, droop and fade, each
  // trailing a streak. Shells are of four kinds, picked by the seed: a peony (a full ball), a ring, a willow (gold,
  // long and drooping) and a two-colour one. Speed is how fast they go up, Size how wide they burst, Life how long the
  // sparks last, Drag how soon they slow. As the rest, worked out from the time alone, so it plays back the same.
  function fireworks(c, o, age, colors) {
    const s = Math.round(Number.isFinite(+o.ptSeed) ? +o.ptSeed : 1), w = Math.abs(o.w || 0), h = Math.abs(o.h || 0), rate = safeRate(o.ptRate), burst = Math.max(0, Math.min(40, Math.round(+o.ptBurst || 0)));
    const g = +o.ptGravity || 0, wind = +o.ptWind || 0, k0 = Math.max(.05, Math.max(0, +o.ptDrag || 0) / 100 * 4), lifeS = Math.max(.2, +o.ptLife || 1.8), R = Math.max(.5, +o.ptSize || 3.5) * 70;
    const stop = +o.ptStop > 0 ? +o.ptStop : Infinity, a0 = c.globalAlpha, op = c.globalCompositeOperation; let n = 0;
    const shells = []; for (let i = 0; i < burst; i++) shells.push([-1 - i, rnd(s, -1 - i, 40) * .35]);
    if (rate > 0) { const span = 6 + lifeS * 2, last = Math.floor(Math.min(age, stop - 1e-9) * rate), first = Math.max(0, Math.floor((age - span) * rate)); for (let i = Math.max(first,last-40); i <= last; i++) shells.push([i, i / rate + (rnd(s, i, 40) - .5) * .6 / rate]); }
    c.globalCompositeOperation = 'lighter'; c.lineCap = 'round';
    const spark = (E, vx, vy, k, gg, t) => { const e = Math.exp(-k * t), f = (1 - e) / k; return [E[0] + vx * f + wind * (t - f), E[1] + vy * f + gg / k * (t - f)]; };
    for (const [i, born] of shells) {
      const tau = age - born; if (tau < 0) continue; const r = q => rnd(s, i, q);
      const dir = ((+o.ptDir || -90) + (r(1) - .5) * (+o.ptSpread || 0)) * Math.PI / 180, sp = Math.max(0, +o.ptSpeed || 0) * (.82 + r(2) * .36), vx = Math.cos(dir) * sp, vy = Math.sin(dir) * sp;
      const x0 = (r(3) - .5) * w, y0 = (r(4) - .5) * h, top = g > 0 && vy < 0 ? -vy / g : 1.4, te = top * (.7 + r(5) * .22);
      const kind = r(6) < .5 ? 'peony' : r(6) < .65 ? 'ring' : r(6) < .85 ? 'willow' : 'two', life = lifeS * (kind === 'willow' ? 1.9 : 1) * (.85 + r(7) * .3);
      if (tau > te + life) continue;
      const up = t => [x0 + vx * t + wind * t * .3, y0 + vy * t + .5 * g * t * t];
      if (tau < te) {
        // the shell going up: a bright point with a short fading tail
        const p = up(tau), q = up(Math.max(0, tau - .14)); c.globalAlpha = a0 * .45; c.strokeStyle = '#ffd9a0'; c.lineWidth = 2.2; c.beginPath(); c.moveTo(q[0], q[1]); c.lineTo(p[0], p[1]); c.stroke();
        c.globalAlpha = a0; c.fillStyle = '#fff3d6'; c.beginPath(); c.arc(p[0], p[1], 2.4, 0, 6.283); c.fill(); n++; continue;
      }
      const E = up(te), sig = tau - te, ci = Math.floor(r(8) * 3), col = kind === 'willow' ? (colors[2] || '#ffd36b') : colors[ci] || colors[0], col2 = colors[(ci + 1) % 3] || col;
      // the flash of the burst
      if (sig < .2) { const q = sig / .2, gr = c.createRadialGradient(E[0], E[1], 0, E[0], E[1], R * .55 * (.4 + q)); gr.addColorStop(0, `rgba(255,245,225,${.55 * (1 - q)})`); gr.addColorStop(1, 'rgba(255,245,225,0)');
        c.globalAlpha = a0; c.fillStyle = gr; c.beginPath(); c.arc(E[0], E[1], R * .55 * (.4 + q), 0, 6.283); c.fill(); }
      const m = kind === 'ring' ? 54 : Math.round(80 + r(9) * 50), k = kind === 'willow' ? k0 * 1.7 : k0, gg = kind === 'willow' ? g * .55 : g * .4, fade = Math.max(0, 1 - sig / life);
      const sz = Math.max(.5, (+o.ptSize || 3.5) * .7);
      for (let j = 0; j < m; j++) {
        const rj = q => rnd(s * 31 + 7, i * 977 + j, q), ang = kind === 'ring' ? j / m * 6.283 + r(10) * 6.283 : rj(1) * 6.283;
        // a ball seen from the side: most sparks nearer its middle, a few at its edge
        const v = R * k * (kind === 'ring' ? .96 + rj(2) * .08 : .3 + .7 * Math.sqrt(rj(2))) * (.9 + r(11) * .2), svx = Math.cos(ang) * v, svy = Math.sin(ang) * v;
        const own = life * (.75 + rj(3) * .25); if (sig > own) continue; const a = Math.pow(Math.max(0, 1 - sig / own), 1.4) * (sig > own * .7 && rj(4) < .4 ? .4 + .6 * (Math.sin(sig * 70 + j) > 0) : 1);
        const tail = kind === 'willow' ? .34 : .16, P = spark(E, svx, svy, k, gg, sig), Q = spark(E, svx, svy, k, gg, Math.max(0, sig - tail)), M = spark(E, svx, svy, k, gg, Math.max(0, sig - tail / 2));
        const cc = kind === 'two' && j % 2 ? col2 : col;
        c.globalAlpha = a0 * a * .35 * fade + a0 * a * .15; c.strokeStyle = cc; c.lineWidth = sz * .7; c.beginPath(); c.moveTo(Q[0], Q[1]); c.lineTo(M[0], M[1]); c.lineTo(P[0], P[1]); c.stroke();
        c.globalAlpha = a0 * a; c.lineWidth = sz; c.beginPath(); c.moveTo(M[0] * .4 + P[0] * .6, M[1] * .4 + P[1] * .6); c.lineTo(P[0], P[1]); c.stroke();
        // white hot for its first moment
        if (sig < .12) { c.fillStyle = '#ffffff'; c.globalAlpha = a0 * (1 - sig / .12); c.beginPath(); c.arc(P[0], P[1], sz * .8, 0, 6.283); c.fill(); }
        n++;
      }
    }
    c.globalAlpha = a0; c.globalCompositeOperation = op; return n;
  }
  // ----- warp speed: stars rushing out of the layer's middle towards you, as a ship going to light speed sees them:
  // each starts far off, near the middle and faint, and comes on faster and brighter, drawn as a streak as long as
  // its last moment's travel, until it passes the frame's edge. Rate is how many a second, Speed how fast, Size how
  // thick the nearest are, Spin turns the whole field round as it rushes (a tunnel). Already rushing at the start.
  function warp(c, o, age, colors) {
    const s = Math.round(Number.isFinite(+o.ptSeed) ? +o.ptSeed : 1), rate = safeRate(o.ptRate), sp = Math.max(1, +o.ptSpeed || 600) / 1000, a0 = c.globalAlpha, op = c.globalCompositeOperation;
    const far = typeof S !== 'undefined' ? Math.hypot(S.w, S.h) * .62 : 1200, travel = .98 / sp, spin = (+o.ptSpin || 0) * Math.PI / 180, size = Math.max(.3, +o.ptSize || 2.2), vary = Math.max(0, Math.min(100, +o.ptSizeVar || 0)) / 100;
    const stop = +o.ptStop > 0 ? +o.ptStop : Infinity; let n = 0;
    if (!rate) return 0; c.globalCompositeOperation = 'lighter'; c.lineCap = 'round';
    const first = Math.ceil((age - travel) * rate), last = Math.floor(Math.min(age, stop - 1e-9) * rate);
    for (let i = Math.max(first, last - 6000); i <= last; i++) {
      const r = q => rnd(s, i < 0 ? 1e7 - i : i, q), tau = age - i / rate; if (tau < 0) continue;
      const z = 1 - tau * sp, z1 = 1 - Math.max(0, tau - .05) * sp; if (z <= .012) continue;
      // where across: a little way out from the middle, at its own angle, so the middle stays clear
      const d0 = far * .045 * (.4 + .6 * Math.sqrt(r(1))), ang = r(2) * 6.283 + spin * tau, d = d0 / z, d1 = d0 / z1; if (d1 > far * 1.15) continue;
      const ux = Math.cos(ang), uy = Math.sin(ang), near = 1 - z, w = size * (1 + (r(3) - .5) * 2 * vary * .5) * (.25 + 1.6 * near * near);
      c.globalAlpha = a0 * Math.min(1, 2.2 * near ** 1.5) * (.55 + .45 * r(4)); c.strokeStyle = colors[Math.floor(r(5) * 3)] || colors[0]; c.lineWidth = Math.max(.4, w);
      c.beginPath(); c.moveTo(ux * d1, uy * d1); c.lineTo(ux * d, uy * d); c.stroke(); n++;
    }
    c.globalAlpha = a0; c.globalCompositeOperation = op; return n;
  }
  const shade = h => { const v = /^#[0-9a-f]{6}$/i.test(h) ? [1, 3, 5].map(i => Math.round(parseInt(h.slice(i, i + 2), 16) * .72)) : [80, 80, 80];
    return '#' + v.map(x => x.toString(16).padStart(2, '0')).join(''); };
  return { KINDS, KEYS, LABEL, DEFAULTS, PRESETS, CHOICES, at, alive, draw };
})();
