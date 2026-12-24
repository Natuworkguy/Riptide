// Halftone: a picture or clip printed as a newspaper or a comic prints it, in dots on a screen: Dots (ink dots, big
// where it is dark), Lines (a line screen, thick where it is dark) or Colour dots (four screens, cyan, magenta,
// yellow and black, each turned its own way as a press turns them, so the colours mix in the eye). Under Halftone:
// Screen (Off, Dots, Lines, Colour dots), Cell px (how far apart the dots are), Angle, Ink and Paper (the colours
// for Dots and Lines) and Softness (a hard printed edge, or a soft one). The screen sits on the layer, so it moves
// and scales with it; Cell px and Angle key. Pictures, clips, any layer, and adjustment layers for everything under
// them. Agents use halftone.
const Halftone = (() => {
  const KEYS = ['htKind', 'htCell', 'htAngle', 'htInk', 'htPaper', 'htSoft'];
  Object.assign(DEFAULTS, { htKind: '', htCell: 8, htAngle: 45, htInk: '#111111', htPaper: '#f4efe4', htSoft: 30 });
  Object.assign(LABEL, { htKind: 'Screen', htCell: 'Cell px', htAngle: 'Angle°', htInk: 'Ink', htPaper: 'Paper', htSoft: 'Softness %' });
  FRAME_CHOICES.htKind = [['', 'Off'], ['dots', 'Dots'], ['lines', 'Lines'], ['cmyk', 'Colour dots']];
  ANIM.push('htCell', 'htAngle', 'htSoft'); COLORS.push('htInk', 'htPaper');
  for (const [t, ks] of Object.entries(PROPS)) if (ks.includes('blur') && t !== 'group' && t !== 'camera') ks.push(...KEYS);
  GROUPS.push(['Halftone', KEYS]);

  const KINDS = new Set(['dots', 'lines', 'cmyk']);
  const on = o => KINDS.has(o.htKind) && +o.htCell >= 1;
  const wants = L => KINDS.has(L.p.htKind);
  const rgbOf = h => { const m = /^#?([0-9a-f]{6})$/i.exec(String(h || '').trim()); const n = m ? parseInt(m[1], 16) : 0; return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
  // A: the sheet; RG: the part of it to change; BOX: the layer's box on the sheet (the screen's origin); K: sheet
  // pixels to the layer's own
  function apply(A, rg, o, box, k) {
    if (!on(o) || rg.w < 2 || rg.h < 2) return;
    const img = A.c.getImageData(rg.x, rg.y, rg.w, rg.h), D = img.data, W = rg.w, H = rg.h, src = new Uint8ClampedArray(D);
    const cell = Math.max(1.5, +o.htCell * k), soft = Math.max(.6, cell * Math.max(0, Math.min(100, +o.htSoft || 0)) / 100 * .5);
    const ox = box.x, oy = box.y, ink = rgbOf(o.htInk), paper = rgbOf(o.htPaper);
    // the picture at a point of the sheet (the cell's middle), from the untouched copy, held at the region's edge
    const at = (x, y, q) => { const ix = Math.max(0, Math.min(W - 1, Math.round(x - rg.x))), iy = Math.max(0, Math.min(H - 1, Math.round(y - rg.y))); return src[(iy * W + ix) * 4 + q]; };
    // how much ink at sheet point (X, Y) on a screen turned by ANG, for a cell whose darkness comes from DARK(cx, cy)
    const screen = (x, y, ang, dark, lines) => {
      const c = Math.cos(ang), s = Math.sin(ang), dx = x - ox, dy = y - oy, u = (dx * c + dy * s) / cell, v = (-dx * s + dy * c) / cell;
      const cu = Math.floor(u) + .5, cv = Math.floor(v) + .5;
      if (lines) { const d = dark(ox + (u * c - cv * s) * cell, oy + (u * s + cv * c) * cell), half = d * cell / 2, dist = Math.abs(v - cv) * cell; return Math.max(0, Math.min(1, (half - dist) / soft + .5)); }
      // a dot covers as much of its cell as the picture there is dark (till the dots touch, then they fill the corners
      // too); the ink at a point is the most any of the four cell middles round it gives, so dots that grow past their
      // cell merge into the next as printed dots do
      let best = 0;
      for (const [eu, ev] of [[0, 0], [u - cu > 0 ? 1 : -1, 0], [0, v - cv > 0 ? 1 : -1], [u - cu > 0 ? 1 : -1, v - cv > 0 ? 1 : -1]]) {
        const mu = cu + eu, mv = cv + ev, mx = ox + (mu * c - mv * s) * cell, my = oy + (mu * s + mv * c) * cell;
        const dk = Math.max(0, Math.min(1, dark(mx, my))), r = cell * (dk <= .785 ? Math.sqrt(dk / Math.PI) : .5 + (dk - .785) / .215 * .21), dist = Math.hypot(u - mu, v - mv) * cell;
        best = Math.max(best, Math.max(0, Math.min(1, (r - dist) / soft + .5)));
      }
      return best;
    };
    const ang = (+o.htAngle || 0) * Math.PI / 180;
    if (o.htKind === 'cmyk') {
      // each of the four inks on its own screen: cyan 15°, magenta 75°, yellow 0°, black 45° (turned by Angle - 45)
      const turn = ang - Math.PI / 4, A4 = [15, 75, 0, 45].map(d => d * Math.PI / 180 + turn);
      const cmyk = (x, y) => { const r = at(x, y, 0) / 255, g = at(x, y, 1) / 255, b = at(x, y, 2) / 255, K = 1 - Math.max(r, g, b); if (K >= .999) return [0, 0, 0, 1];
        return [(1 - r - K) / (1 - K), (1 - g - K) / (1 - K), (1 - b - K) / (1 - K), K]; };
      const INK = [[0, 174, 239], [236, 0, 140], [255, 242, 0], [20, 20, 20]];
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const j = (y * W + x) * 4; if (!D[j + 3]) continue; const sx = rg.x + x + .5, sy = rg.y + y + .5;
        let R = 255, G = 255, B = 255;
        for (let q = 0; q < 4; q++) { const cov = screen(sx, sy, A4[q], (cx, cy) => cmyk(cx, cy)[q], false); if (!cov) continue;
          R *= 1 - cov * (1 - INK[q][0] / 255); G *= 1 - cov * (1 - INK[q][1] / 255); B *= 1 - cov * (1 - INK[q][2] / 255); }
        D[j] = R; D[j + 1] = G; D[j + 2] = B;
      }
    } else {
      const lines = o.htKind === 'lines', dark = (x, y) => 1 - (.299 * at(x, y, 0) + .587 * at(x, y, 1) + .114 * at(x, y, 2)) / 255;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const j = (y * W + x) * 4; if (!D[j + 3]) continue;
        const cov = screen(rg.x + x + .5, rg.y + y + .5, ang, dark, lines);
        D[j] = paper[0] + (ink[0] - paper[0]) * cov; D[j + 1] = paper[1] + (ink[1] - paper[1]) * cov; D[j + 2] = paper[2] + (ink[2] - paper[2]) * cov;
      }
    }
    A.c.putImageData(img, rg.x, rg.y);
  }

  Object.assign(LIVE.ops, {
    halftone: a => {
      const L = S.layers.find(l => l.id === +a.layer) || S.layers.find(l => l.name === a.layer); if (!L) throw new Error(`No layer ${JSON.stringify(a.layer)}`);
      if (!PROPS[L.type]?.includes('htKind')) throw new Error(`${L.name} cannot take a halftone`);
      const kind = a.screen === 'off' ? '' : a.screen; if (kind != null && !FRAME_CHOICES.htKind.some(c => c[0] === kind)) throw new Error('screen is dots, lines, cmyk or off');
      for (const c of ['ink', 'paper']) if (a[c] != null && !/^#[0-9a-f]{6}$/i.test(a[c])) throw new Error(`${c} is a hex colour like #111111`);
      const set = { htKind: kind, htCell: a.cell, htAngle: a.angle, htInk: a.ink, htPaper: a.paper, htSoft: a.softness };
      const lim = { htCell: [1, 200], htAngle: [-360, 360], htSoft: [0, 100] };
      for (const [k, v] of Object.entries(set)) if (v != null && lim[k] && !(+v >= lim[k][0] && +v <= lim[k][1])) throw new Error(`${LABEL[k]} is ${lim[k][0]} to ${lim[k][1]}`);
      for (const [k, v] of Object.entries(set)) if (v != null) setProp(L, k, lim[k] ? +v : v);
      refresh(); return { ok: true, message: L.p.htKind ? `${L.name}: ${FRAME_CHOICES.htKind.find(c => c[0] === L.p.htKind)[1].toLowerCase()} halftone, ${L.p.htCell} px cells` : `${L.name}: no halftone` };
    },
  });
  return { apply, on, wants };
})();
