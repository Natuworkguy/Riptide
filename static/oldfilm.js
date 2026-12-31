// Old film: a picture, clip, text or shape as an old print shows it, under Old film in its panel. Dust % scatters
// specks over each frame, dark dirt on the print and pale dust on the negative, new ones every frame; Scratches %
// runs thin lines down the picture that stay a while and wander; Hairs % now and then catches a hair in the gate;
// Flicker % makes the light pump from frame to frame; Burnt edges % darkens the frame unevenly towards its edges, as
// an old projector's light falls off; Tone turns it black and white or sepia. The damage changes at the film's own
// 24 frames a second, whatever the project's rate, and the whole look can be added over everything with an
// adjustment layer. Agents use old_film.
const OldFilm = (() => {
  const TONES = [['none', 'Its own colours'], ['bw', 'Black and white'], ['sepia', 'Sepia']];
  const KEYS = ['ofDust', 'ofScratch', 'ofHair', 'ofFlicker', 'ofBurn', 'ofTone', 'ofSeed'];
  Object.assign(DEFAULTS, { ofDust: 0, ofScratch: 0, ofHair: 0, ofFlicker: 0, ofBurn: 0, ofTone: 'none', ofSeed: 1 });
  Object.assign(LABEL, { ofDust: 'Dust %', ofScratch: 'Scratches %', ofHair: 'Hairs %', ofFlicker: 'Flicker %', ofBurn: 'Burnt edges %', ofTone: 'Tone', ofSeed: 'Variation' });
  FRAME_CHOICES.ofTone = TONES;
  for (const [t, ks] of Object.entries(PROPS)) if ((ks.includes('blur') && t !== 'group' && t !== 'camera' || t === 'adjust') && !ks.includes('ofDust')) ks.push(...KEYS);
  GROUPS.push(['Old film', KEYS]); ANIM.push('ofDust', 'ofScratch', 'ofHair', 'ofFlicker', 'ofBurn');
  const NUM = ['ofDust', 'ofScratch', 'ofHair', 'ofFlicker', 'ofBurn'];
  const on = o => NUM.some(k => +o[k] > 0) || (o.ofTone && o.ofTone !== 'none');
  (window.FINISH_WANTS ||= []).push(L => on(L.p) || NUM.some(k => L.keys?.[k]?.length));
  const num = (v, d) => v === '' || v == null || !Number.isFinite(+v) ? d : +v;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const hash = (i, j, s) => { let h = Math.imul(i | 0, 374761393) ^ Math.imul(j | 0, 668265263) ^ Math.imul(s | 0, 2246822519); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  function apply(A, rg, o, box, k, L, t) {
    const x0 = Math.max(0, Math.floor(rg.x)), y0 = Math.max(0, Math.floor(rg.y)), w = Math.min(A.cv.width - x0, Math.ceil(rg.w)), h = Math.min(A.cv.height - y0, Math.ceil(rg.h)); if (w < 2 || h < 2) return;
    const seed = Math.round(num(o.ofSeed, 1)) * 101, fi = Math.floor((t || 0) * 24 + 1e-6), sc = Math.max(.3, k * (typeof S !== 'undefined' && S.h ? S.h / 1080 : 1));
    const dust = clamp(num(o.ofDust, 0), 0, 100) / 100, scr = clamp(num(o.ofScratch, 0), 0, 100) / 100, hair = clamp(num(o.ofHair, 0), 0, 100) / 100;
    const flick = clamp(num(o.ofFlicker, 0), 0, 100) / 100, burn = clamp(num(o.ofBurn, 0), 0, 100) / 100, tone = o.ofTone || 'none';
    // the light this frame, and the burnt edge's shape (a lumpy oval that shifts a little each frame)
    const gain = 1 + (hash(fi, 1, seed) - .5) * .32 * flick + (hash(fi >> 2, 2, seed) - .5) * .12 * flick;
    const bx = box.x + box.w / 2, by = box.y + box.h / 2, rx = Math.max(1, box.w / 2), ry = Math.max(1, box.h / 2);
    const lump = [0, 1, 2, 3, 4, 5].map(i => (hash(fi >> 1, 10 + i, seed) - .5) * .18);
    if (gain !== 1 || burn > 0 || tone !== 'none') {
      const img = A.c.getImageData(x0, y0, w, h), d = img.data;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i4 = (y * w + x) * 4; if (!d[i4 + 3]) continue;
        let r = d[i4], g = d[i4 + 1], b = d[i4 + 2];
        if (tone !== 'none') { const l = .2126 * r + .7152 * g + .0722 * b; if (tone === 'bw') { r = g = b = l; } else { r = l * 1.07 + 18; g = l * .94 + 8; b = l * .74; } }
        let f = gain;
        if (burn > 0) { const nx = (x + x0 - bx) / rx, ny = (y + y0 - by) / ry, a = Math.atan2(ny, nx), wob = 1 + lump[0] * Math.cos(a) + lump[1] * Math.sin(a) + lump[2] * Math.cos(2 * a) + lump[3] * Math.sin(3 * a);
          const rr = Math.hypot(nx * .92, ny) / wob, e = clamp((rr - .62) / .55, 0, 1); f *= 1 - burn * e * e * (3 - 2 * e) * .92; }
        d[i4] = clamp(r * f, 0, 255); d[i4 + 1] = clamp(g * f, 0, 255); d[i4 + 2] = clamp(b * f, 0, 255);
      }
      A.c.putImageData(img, x0, y0);
    }
    if (!(dust > 0 || scr > 0 || hair > 0)) return;
    // the marks: drawn only where the layer is
    const c = A.c; c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.beginPath(); c.rect(x0, y0, w, h); c.clip(); c.globalCompositeOperation = 'source-atop';
    const R = (j, s2) => hash(fi, j, seed + s2);
    // dust: dark dirt and pale specks, each a few blobs
    const nd = Math.round(dust * 60 * (.6 + .8 * R(3, 0)));
    for (let j = 0; j < nd; j++) {
      const x = box.x + R(j, 11) * box.w, y = box.y + R(j, 12) * box.h, size = (.6 + Math.pow(R(j, 13), 3) * 3.5) * sc * 1.6, pale = R(j, 14) < .3;
      c.fillStyle = pale ? 'rgba(235,232,220,.85)' : `rgba(18,14,10,${(.55 + .4 * R(j, 15)).toFixed(2)})`; c.beginPath();
      for (let b = 0; b < 3; b++) { const ox = (R(j * 3 + b, 16) - .5) * size * 1.4, oy = (R(j * 3 + b, 17) - .5) * size * 1.4; c.moveTo(x + ox + size * (.5 + .5 * R(j + b, 18)), y + oy); c.ellipse(x + ox, y + oy, size * (.5 + .5 * R(j + b, 18)), size * (.4 + .5 * R(j + b, 19)), R(j + b, 20) * 3, 0, 6.283); }
      c.fill();
    }
    // scratches: up to four lines that live for a few frames each, wandering a little across the picture
    const ns = Math.round(scr * 4 + .3);
    for (let j = 0; j < ns; j++) {
      const life = 6 + Math.floor(hash(j, 30, seed) * 18), gen = Math.floor((fi + j * 7) / life); if (hash(gen, 31 + j, seed) > .35 + .65 * scr) continue;
      const xs = box.x + hash(gen, 32 + j, seed) * box.w + Math.sin(fi * .7 + j) * 2 * sc, top = box.y + hash(gen, 33 + j, seed) * box.h * .4, bot = top + box.h * (.4 + .6 * hash(gen, 34 + j, seed));
      const pale = hash(gen, 35 + j, seed) < .6; c.strokeStyle = pale ? 'rgba(240,238,228,.7)' : 'rgba(15,12,8,.6)'; c.lineWidth = (.8 + hash(gen, 36 + j, seed)) * sc;
      c.beginPath(); c.moveTo(xs, top); for (let s2 = 1; s2 <= 8; s2++) c.lineTo(xs + (hash(gen * 9 + s2, 37 + j, seed) - .5) * 3 * sc, top + (bot - top) * s2 / 8); c.stroke();
    }
    // a hair caught in the gate now and then, held for a few frames
    const hg = Math.floor(fi / 5);
    if (hair > 0 && hash(hg, 40, seed) < hair * .6) {
      const x = box.x + hash(hg, 41, seed) * box.w, y = box.y + hash(hg, 42, seed) * box.h, L2 = box.h * (.06 + .14 * hash(hg, 43, seed)), a = hash(hg, 44, seed) * 6.283;
      c.strokeStyle = 'rgba(10,8,6,.75)'; c.lineWidth = Math.max(.7, .9 * sc); c.beginPath(); c.moveTo(x, y);
      c.bezierCurveTo(x + Math.cos(a) * L2 * .5 + L2 * .3, y + Math.sin(a) * L2 * .5, x + Math.cos(a + 1.3) * L2 * .8, y + Math.sin(a + 1.3) * L2 * .8, x + Math.cos(a + .4) * L2, y + Math.sin(a + .4) * L2); c.stroke();
    }
    c.restore();
  }
  (window.BOX_FIXES ||= []).push({ on, apply });
  const PRESET = { silent: { ofDust: 60, ofScratch: 60, ofHair: 40, ofFlicker: 55, ofBurn: 60, ofTone: 'bw' }, home: { ofDust: 40, ofScratch: 25, ofHair: 20, ofFlicker: 35, ofBurn: 45, ofTone: 'none' }, sepia: { ofDust: 35, ofScratch: 30, ofHair: 15, ofFlicker: 25, ofBurn: 50, ofTone: 'sepia' } };
  // the whole film old at once: an adjustment layer over everything
  if (typeof COMMANDS !== 'undefined') COMMANDS.push({ group: 'Colour', label: 'Old film over the whole frame', keys: [], run: () => { commit(); const L = makeLayer('adjust', { ...(typeof NEW_LAYER !== 'undefined' ? NEW_LAYER.adjust || {} : {}), x: S.w / 2, y: S.h / 2, w: S.w, h: S.h }, 'Old film'); Object.assign(L.p, PRESET.silent); sel = L.id; refresh(true); } });
  Object.assign(LIVE.ops, {
    old_film: a => {
      const L = S.layers.find(l => String(l.id) === String(a?.layer) || l.name === a?.layer); if (!L) throw new Error(`No layer ${JSON.stringify(a?.layer)}`);
      if (!PROPS[L.type]?.includes('ofDust')) throw new Error(`${L.name} cannot look like old film`);
      if (a.look != null && !PRESET[a.look] && a.look !== 'none') throw new Error(`look is ${Object.keys(PRESET).join(', ')} or none`);
      const tones = TONES.map(q => q[0]); if (a.tone != null && !tones.includes(a.tone)) throw new Error(`tone is ${tones.join(', ')}`);
      for (const k2 of ['dust', 'scratches', 'hairs', 'flicker', 'burnt_edges']) if (a[k2] != null && !(+a[k2] >= 0 && +a[k2] <= 100)) throw new Error(`${k2} is 0 to 100`);
      commit();
      if (a.look === 'none') Object.assign(L.p, { ofDust: 0, ofScratch: 0, ofHair: 0, ofFlicker: 0, ofBurn: 0, ofTone: 'none' });
      else if (a.look) Object.assign(L.p, PRESET[a.look]);
      else if (!on(L.p) && [a.dust, a.scratches, a.hairs, a.flicker, a.burnt_edges, a.tone].every(v => v == null)) Object.assign(L.p, PRESET.silent);
      const set = { ofDust: a.dust, ofScratch: a.scratches, ofHair: a.hairs, ofFlicker: a.flicker, ofBurn: a.burnt_edges, ofTone: a.tone, ofSeed: a.variation };
      for (const [k2, v] of Object.entries(set)) if (v != null) { delete L.keys[k2]; L.p[k2] = typeof v === 'string' ? v : +v; } refresh(true);
      return { ok: true, layer: L.name, dust: L.p.ofDust, scratches: L.p.ofScratch, hairs: L.p.ofHair, flicker: L.p.ofFlicker, burnt_edges: L.p.ofBurn, tone: L.p.ofTone };
    },
  });
  return { apply, on, PRESET };
})();
