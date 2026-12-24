// Relight: a light added to a picture or clip after it was taken, as a relight tool or a lighting effects filter
// does: a face lifted out of a flat shot, a pool of light on a table, late sun raking in from one side, the rest of
// the frame let down into shadow. Under Relight: Light (Off, Spot, an oval pool; Glow, a round light that falls off
// softly; Side, light from one direction across the frame), Centre X and Y (% across and down the layer), Size %,
// Angle (the oval's tilt, or where Side light comes from), Power %, Shadows % (how far the rest goes down), Colour,
// Softness % and Texture % (the picture's own bumps catch the light: its brightness read as a surface, so skin, bark
// or fabric is lit from the light's side and shaded on the other). Worked in linear light, so the colours stay true
// and a bright light does not bleach. All but the kind key, so a light can sweep across a shot. Pictures, clips, any
// layer, and adjustment layers for everything under them. Agents use relight.
const Relight = (() => {
  const KEYS = ['rlKind', 'rlX', 'rlY', 'rlSize', 'rlAngle', 'rlPower', 'rlDark', 'rlColor', 'rlSoft', 'rlBump'];
  Object.assign(DEFAULTS, { rlKind: '', rlX: 50, rlY: 40, rlSize: 35, rlAngle: 0, rlPower: 80, rlDark: 45, rlColor: '#fff1dc', rlSoft: 60, rlBump: 0 });
  Object.assign(LABEL, { rlKind: 'Light', rlX: 'Centre X %', rlY: 'Centre Y %', rlSize: 'Size %', rlAngle: 'Angle°', rlPower: 'Power %', rlDark: 'Shadows %', rlColor: 'Colour', rlSoft: 'Softness %', rlBump: 'Texture %' });
  FRAME_CHOICES.rlKind = [['', 'Off'], ['spot', 'Spot (an oval pool)'], ['glow', 'Glow (round, soft)'], ['side', 'Side (from one direction)']];
  ANIM.push('rlX', 'rlY', 'rlSize', 'rlAngle', 'rlPower', 'rlDark', 'rlSoft', 'rlBump'); COLORS.push('rlColor');
  for (const [t, ks] of Object.entries(PROPS)) if (ks.includes('blur') && t !== 'group' && t !== 'camera') ks.push(...KEYS);
  GROUPS.push(['Relight', KEYS]);

  const KINDS = new Set(['spot', 'glow', 'side']);
  const on = o => KINDS.has(o.rlKind);
  const wants = L => KINDS.has(L.p.rlKind);
  // sRGB to linear and back, by table
  const LIN = new Float32Array(256); for (let i = 0; i < 256; i++) { const v = i / 255; LIN[i] = v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }
  const OUT = new Uint8ClampedArray(4097); for (let i = 0; i <= 4096; i++) { const v = i / 4096; OUT[i] = Math.round(255 * (v <= .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055)); }
  const back = v => OUT[v >= 1 ? 4096 : v <= 0 ? 0 : (v * 4096 + .5) | 0];
  const rgbOf = h => { const m = /^#?([0-9a-f]{6})$/i.exec(String(h || '').trim()); const n = m ? parseInt(m[1], 16) : 0xffffff; return [LIN[n >> 16 & 255], LIN[n >> 8 & 255], LIN[n & 255]]; };

  // how much of the light reaches a point: X, Y on the sheet; the light's centre, size and shape from O and the box
  function shaper(o, box) {
    const cx = box.x + box.w * (+o.rlX || 0) / 100, cy = box.y + box.h * (+o.rlY || 0) / 100;
    const R = Math.max(1, Math.hypot(box.w, box.h) / 2 * Math.max(1, +o.rlSize || 0) / 100), soft = Math.max(.02, Math.min(1, (+o.rlSoft || 0) / 100));
    const a = (+o.rlAngle || 0) * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a), kind = o.rlKind;
    if (kind === 'glow') return { cx, cy, R, at: (x, y) => { const d = Math.hypot(x - cx, y - cy) / R; return 1 / (1 + d * d * (1.5 / soft)) * Math.max(0, 1 - d * d * .04); } };
    if (kind === 'side') {
      // light from the side the angle points away from (0: from the left), full at that edge, gone past Size% of the way
      const hw = Math.abs(box.w * ca) / 2 + Math.abs(box.h * sa) / 2 || 1, reach = Math.max(.05, (+o.rlSize || 0) / 100 * 2);
      return { cx, cy, R, dir: [ca, sa], at: (x, y) => { const u = ((x - (box.x + box.w / 2)) * ca + (y - (box.y + box.h / 2)) * sa) / hw, m = (u + 1) / reach, s = Math.max(0, Math.min(1, (1 - m) / soft + .5)); return s * s * (3 - 2 * s); } };
    }
    // spot: an oval, twice as wide as tall, tilted by the angle, with a soft edge
    return { cx, cy, R, at: (x, y) => { const dx = x - cx, dy = y - cy, u = (dx * ca + dy * sa) / R, v = (-dx * sa + dy * ca) / (R * .6), d = Math.hypot(u, v), s = Math.max(0, Math.min(1, (1 - d) / soft + .5)); return s * s * (3 - 2 * s); } };
  }
  // A: the sheet; RG: the part of it to change; BOX: the layer's box on the sheet; K: sheet pixels to the layer's own
  function apply(A, rg, o, box, k) {
    if (!on(o) || rg.w < 2 || rg.h < 2) return;
    const img = A.c.getImageData(rg.x, rg.y, rg.w, rg.h), D = img.data, W = rg.w, H = rg.h, N = W * H;
    const sh = shaper(o, box), power = Math.max(0, +o.rlPower || 0) / 100 * 2.2, amb = 1 - Math.max(0, Math.min(100, +o.rlDark || 0)) / 100 * .9, col = rgbOf(o.rlColor);
    const bump = Math.max(0, Math.min(100, +o.rlBump || 0)) / 100;
    // the surface for Texture: the picture's brightness, lightly smoothed so noise does not glitter
    let L = null;
    if (bump > 0) {
      L = new Float32Array(N); for (let i = 0, j = 0; i < N; i++, j += 4) L[i] = .2126 * LIN[D[j]] + .7152 * LIN[D[j + 1]] + .0722 * LIN[D[j + 2]];
      // two box blurs each way (close to a gaussian), by running sums, about 2 of the layer's own pixels across, so
      // steps of the picture's 8-bit levels and its noise do not read as ridges
      const T = new Float32Array(N), r = Math.max(2, Math.round(k * 2));
      const run = (src, dst, len, lines, stride, step) => { for (let ln = 0; ln < lines; ln++) { const o = ln * stride; let s = 0, n = 0;
        for (let q = 0; q < Math.min(r, len); q++) { s += src[o + q * step]; n++; }
        for (let q = 0; q < len; q++) { const add = q + r, drop = q - r - 1; if (add < len) { s += src[o + add * step]; n++; } if (drop >= 0) { s -= src[o + drop * step]; n--; } dst[o + q * step] = s / n; } } };
      for (let pass = 0; pass < 2; pass++) { run(L, T, W, H, W, 1); run(T, L, H, W, 1, W); }
    }
    // the surface's height: full brightness 50 px up (in the layer's own pixels), so a slope reads the same at any zoom
    const hgt = sh.R * .6, depth = 50 * Math.max(.05, k);
    for (let y = 0; y < H; y++) {
      const py = rg.y + y + .5;
      for (let x = 0; x < W; x++) {
        const j = (y * W + x) * 4; if (!D[j + 3]) continue;
        const px = rg.x + x + .5; let l = sh.at(px, py);
        if (bump > 0 && l > .002) {
          // the surface's slope here, and the light's direction (from its centre and a height above the picture,
          // or straight from the side): lit faces brighter, faces turned away darker
          const i = y * W + x, gx = (L[x < W - 1 ? i + 1 : i] - L[x ? i - 1 : i]) * depth, gy = (L[y < H - 1 ? i + W : i] - L[y ? i - W : i]) * depth;
          let lx, ly, lz; if (sh.dir) { lx = -sh.dir[0]; ly = -sh.dir[1]; lz = .6; } else { lx = sh.cx - px; ly = sh.cy - py; lz = hgt; }
          const ll = Math.hypot(lx, ly, lz) || 1, nl = Math.hypot(gx, gy, 1), dot = (-gx * lx - gy * ly + lz) / (ll * nl), flat = lz / ll;
          l *= Math.max(0, 1 + bump * (dot / Math.max(.15, flat) - 1));
        }
        const g = amb, p = power * l;
        D[j] = back(LIN[D[j]] * (g + p * col[0])); D[j + 1] = back(LIN[D[j + 1]] * (g + p * col[1])); D[j + 2] = back(LIN[D[j + 2]] * (g + p * col[2]));
      }
    }
    A.c.putImageData(img, rg.x, rg.y);
  }

  Object.assign(LIVE.ops, {
    relight: a => {
      const L = S.layers.find(l => l.id === +a.layer) || S.layers.find(l => l.name === a.layer); if (!L) throw new Error(`No layer ${JSON.stringify(a.layer)}`);
      if (!PROPS[L.type]?.includes('rlKind')) throw new Error(`${L.name} cannot take a light`);
      const kind = a.kind === 'off' ? '' : a.kind; if (kind != null && !FRAME_CHOICES.rlKind.some(c => c[0] === kind)) throw new Error('kind is spot, glow, side or off');
      if (a.color != null && !/^#[0-9a-f]{6}$/i.test(a.color)) throw new Error('color is a hex colour like #ffe0b0');
      const set = { rlKind: kind, rlX: a.x, rlY: a.y, rlSize: a.size, rlAngle: a.angle, rlPower: a.power, rlDark: a.shadows, rlColor: a.color, rlSoft: a.softness, rlBump: a.texture };
      const lim = { rlX: [-100, 200], rlY: [-100, 200], rlSize: [1, 300], rlAngle: [-360, 360], rlPower: [0, 300], rlDark: [0, 100], rlSoft: [0, 100], rlBump: [0, 100] };
      for (const [k, v] of Object.entries(set)) if (v != null && lim[k] && !(+v >= lim[k][0] && +v <= lim[k][1])) throw new Error(`${LABEL[k]} is ${lim[k][0]} to ${lim[k][1]}`);
      for (const [k, v] of Object.entries(set)) if (v != null) setProp(L, k, lim[k] ? +v : v);
      refresh(); return { ok: true, message: L.p.rlKind ? `${L.name}: ${FRAME_CHOICES.rlKind.find(c => c[0] === L.p.rlKind)[1].split(' (')[0].toLowerCase()} light at ${L.p.rlX}%, ${L.p.rlY}%, power ${L.p.rlPower}%` : `${L.name}: no added light` };
    },
  });
  return { apply, on, wants, shaper };
})();
