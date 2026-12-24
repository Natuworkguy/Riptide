// Retro screens: a picture or clip as an old video tape or an old tube television shows it. Under Retro screen:
// Look (Off; VHS tape, its colour smeared sideways and slipping off the picture, the picture wavering, a tracking
// band rolling up the frame and specks of tape noise; CRT, the picture on a curved glass tube with scan lines, its
// red, green and blue stripes and dark corners), Amount %, Noise % (VHS's tape noise and tracking band), Curve % (the
// tube's bulge) and Scan lines %. The noise is fixed to the moment, so it plays the same each time. Pictures, clips,
// any layer, and adjustment layers for everything under them. Agents use retro_screen.
const Retro = (() => {
  const KEYS = ['rtKind', 'rtAmt', 'rtNoise', 'rtCurve', 'rtLines'];
  Object.assign(DEFAULTS, { rtKind: '', rtAmt: 80, rtNoise: 40, rtCurve: 40, rtLines: 50 });
  Object.assign(LABEL, { rtKind: 'Look', rtAmt: 'Amount %', rtNoise: 'Noise %', rtCurve: 'Curve %', rtLines: 'Scan lines %' });
  FRAME_CHOICES.rtKind = [['', 'Off'], ['vhs', 'VHS tape'], ['crt', 'CRT screen']];
  ANIM.push('rtAmt', 'rtNoise', 'rtCurve', 'rtLines');
  for (const [t, ks] of Object.entries(PROPS)) if (ks.includes('blur') && t !== 'group' && t !== 'camera') ks.push(...KEYS);
  GROUPS.push(['Retro screen', KEYS]);
  const on = o => (o.rtKind === 'vhs' || o.rtKind === 'crt') && +o.rtAmt > .5;
  const wants = L => L.p.rtKind === 'vhs' || L.p.rtKind === 'crt';
  const hash = (a, b) => { let h = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const clamp = v => v < 0 ? 0 : v > 255 ? 255 : v;

  function vhs(D, S, W, H, o, k, t, box, rg) {
    const amt = Math.min(100, +o.rtAmt) / 100, noise = Math.max(0, Math.min(100, +o.rtNoise || 0)) / 100, f = Math.floor(t * 30 + 1e-6);
    const Y = new Float32Array(W * H), U = new Float32Array(W * H), V = new Float32Array(W * H);
    for (let i = 0, j = 0; i < W * H; i++, j += 4) { const r = S[j], g = S[j + 1], b = S[j + 2]; Y[i] = .299 * r + .587 * g + .114 * b; U[i] = -.147 * r - .289 * g + .436 * b; V[i] = .615 * r - .515 * g - .1 * b; }
    // colour smeared sideways and slipped right (tape keeps colour far blurrier than light)
    const R = Math.max(1, Math.round(10 * k * amt)), sh = Math.round(4 * k * amt), sm = (A) => { const out = new Float32Array(W * H); for (let y = 0; y < H; y++) { let s = 0, n = 0; const o0 = y * W;
      for (let x = 0; x < Math.min(R, W); x++) { s += A[o0 + x]; n++; } for (let x = 0; x < W; x++) { if (x + R < W) { s += A[o0 + x + R]; n++; } if (x - R - 1 >= 0) { s -= A[o0 + x - R - 1]; n--; } out[o0 + Math.min(W - 1, x + sh)] = s / n; } } return out; };
    const Us = sm(U), Vs = sm(V);
    // the tracking band: a strip a twelfth of the frame tall rolling up, where lines tear sideways and noise crowds in
    const bandH = box.h / 12, bandY = box.y + box.h - ((t * .35 * box.h) % (box.h + bandH)), lineH = Math.max(1, Math.round(k));
    for (let y = 0; y < H; y++) {
      const sy = rg.y + y, inBand = noise > 0 && sy > bandY - bandH && sy < bandY, line = Math.floor(sy / lineH);
      // every line wavers a little, more in the band
      const wob = (Math.sin(sy * .05 / Math.max(.3, k) + t * 7) * 1.2 + (hash(line, f) - .5) * 1.5) * k * amt + (inBand ? (hash(line, f + 9) - .2) * 18 * k * noise : 0);
      for (let x = 0; x < W; x++) {
        const xs = Math.max(0, Math.min(W - 1, Math.round(x - wob))), i = y * W + xs, j = (y * W + x) * 4; if (!S[j + 3]) continue;
        let yy = Y[i], uu = Us[i] * (1 - .25 * amt), vv = Vs[i] * (1 - .25 * amt);
        // tape noise: short bright streaks, thicker in the band
        if (noise > 0) { const h = hash(Math.floor(x / (6 * k)) + line * 977, f); if (h > 1 - .0025 * noise - (inBand ? .08 * noise : 0)) yy = yy * .3 + 200; else if (inBand) yy += (hash(x + line * 31, f) - .5) * 60 * noise; }
        yy = (yy - 128) * (1 - .12 * amt) + 128 + 6 * amt;
        D[j] = clamp(yy + 1.14 * vv); D[j + 1] = clamp(yy - .395 * uu - .581 * vv); D[j + 2] = clamp(yy + 2.032 * uu);
      }
    }
  }
  function crt(D, S, W, H, o, k, box, rg) {
    const amt = Math.min(100, +o.rtAmt) / 100, curve = Math.max(0, Math.min(100, +o.rtCurve || 0)) / 100 * .22 * amt, lines = Math.max(0, Math.min(100, +o.rtLines || 0)) / 100 * amt;
    const cx = box.x + box.w / 2, cy = box.y + box.h / 2, hw = box.w / 2 || 1, hh = box.h / 2 || 1, period = Math.max(2, 3 * k);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const j = (y * W + x) * 4, px = rg.x + x + .5, py = rg.y + y + .5;
      // the tube's bulge: where on the flat picture this point of the glass shows
      let u = (px - cx) / hw, v = (py - cy) / hh; const r2 = u * u + v * v; u *= 1 + curve * r2; v *= 1 + curve * r2;
      if (Math.abs(u) > 1 || Math.abs(v) > 1) { D[j] = D[j + 1] = D[j + 2] = 0; continue; }
      const sx = Math.round(cx + u * hw - .5 - rg.x), sy = Math.round(cy + v * hh - .5 - rg.y); if (sx < 0 || sy < 0 || sx >= W || sy >= H) { D[j] = D[j + 1] = D[j + 2] = 0; continue; }
      const s = (sy * W + sx) * 4; if (!S[s + 3]) { D[j + 3] = 0; continue; }
      // scan lines, the stripes of red, green and blue, and the corners darker
      const scan = 1 - lines * .45 * (.5 - .5 * Math.cos((py / period) * Math.PI * 2)), ph = Math.floor(px / Math.max(1, k)) % 3;
      const edge = Math.max(0, 1 - Math.pow(Math.max(Math.abs(u), Math.abs(v)), 8)), vig = (1 - .35 * amt * (u * u + v * v) / 2) * (.6 + .4 * edge), gain = 1.12 * scan * vig;
      for (let q = 0; q < 3; q++) D[j + q] = clamp(S[s + q] * gain * (q === ph ? 1 : 1 - .18 * amt));
      D[j + 3] = S[s + 3];
    }
  }
  // A: the sheet; RG: the part of it to change; BOX: the layer's box on the sheet; K: sheet pixels to the layer's own
  function apply(A, rg, o, box, k, t) {
    if (!on(o) || rg.w < 4 || rg.h < 4) return;
    const img = A.c.getImageData(rg.x, rg.y, rg.w, rg.h), D = img.data, S = new Uint8ClampedArray(D);
    if (o.rtKind === 'vhs') vhs(D, S, rg.w, rg.h, o, k, t, box, rg); else crt(D, S, rg.w, rg.h, o, k, box, rg);
    A.c.putImageData(img, rg.x, rg.y);
  }
  Object.assign(LIVE.ops, {
    retro_screen: a => {
      const L = S.layers.find(l => l.id === +a.layer) || S.layers.find(l => l.name === a.layer); if (!L) throw new Error(`No layer ${JSON.stringify(a.layer)}`);
      if (!PROPS[L.type]?.includes('rtKind')) throw new Error(`${L.name} cannot take a retro screen`);
      const kind = a.look === 'off' ? '' : a.look; if (kind != null && !FRAME_CHOICES.rtKind.some(c => c[0] === kind)) throw new Error('look is vhs, crt or off');
      const set = { rtKind: kind, rtAmt: a.amount, rtNoise: a.noise, rtCurve: a.curve, rtLines: a.scan_lines };
      for (const [k, v] of Object.entries(set)) if (v != null && k !== 'rtKind' && !(+v >= 0 && +v <= 100)) throw new Error(`${LABEL[k]} is 0 to 100`);
      for (const [k, v] of Object.entries(set)) if (v != null) setProp(L, k, k === 'rtKind' ? v : +v);
      refresh(); return { ok: true, message: on(L.p) ? `${L.name}: ${FRAME_CHOICES.rtKind.find(c => c[0] === L.p.rtKind)[1]}, ${L.p.rtAmt}%` : `${L.name}: no retro screen` };
    },
  });
  return { apply, on, wants };
})();
