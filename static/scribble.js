// Scribble, hatching and engraving: a shape, text, picture or clip drawn in lines, as a marker or a pen would.
// Under Lines in its panel: Scribble fills it with a marker going back and forth from edge to edge, the turns a little
// past or short of the edge as a hand leaves them; Hatching fills it with even parallel lines, Cross hatching with two
// sets crossing; Engraving makes the lines thicker where the picture is darker and crosses them in the shadows, as an
// old banknote or a book's plate is cut. Ink is the lines' colour (empty keeps the layer's own colours), Paper what
// shows between them (empty leaves it clear), Fill under % lets the layer show faintly under the lines. Wobble is how
// much the hand shakes, Redraw how many times a second the lines are drawn again (the boiling look, 0 holds them
// still), and Drawn % how much of it is drawn so far, to key a write-on. Agents use scribble.
const Scribble = (() => {
  const KIND = [['none', 'None'], ['scribble', 'Scribble'], ['hatch', 'Hatching'], ['cross', 'Cross hatching'], ['engrave', 'Engraving']];
  const KEYS = ['scrKind', 'scrColor', 'scrBg', 'scrWidth', 'scrGap', 'scrAngle', 'scrWobble', 'scrBoil', 'scrDraw', 'scrUnder', 'scrSeed'];
  Object.assign(DEFAULTS, { scrKind: 'none', scrColor: '', scrBg: '', scrWidth: 5, scrGap: 12, scrAngle: 45, scrWobble: 40, scrBoil: 6, scrDraw: 100, scrUnder: 0, scrSeed: 1 });
  Object.assign(LABEL, { scrKind: 'Lines', scrColor: 'Ink', scrBg: 'Paper', scrWidth: 'Line px', scrGap: 'Spacing px', scrAngle: 'Angle °', scrWobble: 'Wobble %',
    scrBoil: 'Redraw a second', scrDraw: 'Drawn %', scrUnder: 'Fill under %', scrSeed: 'Variation' });
  FRAME_CHOICES.scrKind = KIND;
  for (const [t, ks] of Object.entries(PROPS)) if ((ks.includes('blur') && t !== 'group' && t !== 'camera' || t === 'adjust') && !ks.includes('scrKind')) ks.push(...KEYS);
  if (typeof COLORS !== 'undefined' && Array.isArray(COLORS)) for (const k of ['scrColor', 'scrBg']) if (!COLORS.includes(k)) COLORS.push(k);
  GROUPS.push(['Lines', KEYS]); ANIM.push('scrWidth', 'scrGap', 'scrAngle', 'scrWobble', 'scrDraw', 'scrUnder');
  const SHOW = (window.PROP_SHOW ||= {}); for (const k of KEYS.slice(1)) SHOW[k] = L => (L.p.scrKind || 'none') !== 'none' && (k !== 'scrWidth' || L.p.scrKind !== 'engrave');
  const on = o => o.scrKind && o.scrKind !== 'none';
  (window.FINISH_WANTS ||= []).push(L => (L.p.scrKind || 'none') !== 'none');
  const num = (v, d) => v === '' || v == null || !Number.isFinite(+v) ? d : +v;
  const hash = (i, j, s) => { let h = Math.imul(i | 0, 374761393) ^ Math.imul(j | 0, 668265263) ^ Math.imul(s | 0, 2246822519); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const hex = c => { const m = /^#?([0-9a-f]{6})$/i.exec(String(c || '')); if (!m) return null; const v = parseInt(m[1], 16); return [(v >> 16) & 255, (v >> 8) & 255, v & 255]; };
  // a smooth wander from -1 to 1 along a line, its own for each line and each redraw
  const wander = (row, a, lam, s) => { const f = a / lam, i = Math.floor(f), u = f - i, w = u * u * (3 - 2 * u); return (hash(row, i, s) * (1 - w) + hash(row, i + 1, s) * w) * 2 - 1; };

  function apply(A, rg, o, box, k, L, t) {
    const kind = o.scrKind, x0 = Math.max(0, Math.floor(rg.x)), y0 = Math.max(0, Math.floor(rg.y)), w = Math.min(A.cv.width - x0, Math.ceil(rg.w)), h = Math.min(A.cv.height - y0, Math.ceil(rg.h)); if (w < 2 || h < 2) return;
    const sc = (typeof S !== 'undefined' && S.h ? S.h / 1080 : 1) * k, gap = Math.max(2, num(o.scrGap, 12) * sc), lw = Math.max(.5, num(o.scrWidth, 5) * sc);
    const wob = Math.max(0, Math.min(100, num(o.scrWobble, 40))) / 100, boil = Math.max(0, num(o.scrBoil, 6)), draw = Math.max(0, Math.min(100, num(o.scrDraw, 100))) / 100, under = Math.max(0, Math.min(100, num(o.scrUnder, 0))) / 100;
    const seed = Math.round(num(o.scrSeed, 1)) * 7919 + (boil > 0 ? Math.floor((t || 0) * boil + 1e-6) : 0);
    // the lines' own frame: along them (e), across them (n), turned with the layer, from the middle of its box
    const th = (num(o.scrAngle, 45) - num(o.rotation, 0)) * Math.PI / 180, ex = Math.cos(th), ey = -Math.sin(th), nx = -ey, ny = ex, cx = box.x + box.w / 2 - x0, cy = box.y + box.h / 2 - y0;
    const img = A.c.getImageData(x0, y0, w, h), d = img.data, N = w * h, inkA = new Float32Array(N), ink = hex(o.scrColor), paper = hex(o.scrBg);
    let inkRGB = null;
    if (kind === 'scribble') {
      // each separate part (each letter of a word) gets its own marker: parts found on a grid of two by two pixels
      const f = 2, gw = Math.ceil(w / f), gh = Math.ceil(h / f), lab = new Int32Array(gw * gh).fill(-1), filled = new Uint8Array(gw * gh);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] >= 24) filled[Math.floor(y / f) * gw + Math.floor(x / f)] = 1;
      const parts = [], stack = [];
      for (let q0 = 0; q0 < gw * gh; q0++) { if (!filled[q0] || lab[q0] >= 0) continue; const id = parts.length; let minx = Infinity, miny = Infinity; lab[q0] = id; stack.push(q0);
        while (stack.length) { const q = stack.pop(), qx = q % gw, qy = (q - qx) / gw; if (qx < minx) minx = qx; if (qy < miny) miny = qy;
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = qx + dx, Y = qy + dy; if (X < 0 || Y < 0 || X >= gw || Y >= gh) continue; const q2 = Y * gw + X; if (filled[q2] && lab[q2] < 0) { lab[q2] = id; stack.push(q2); } } }
        parts.push({ minx, miny }); if (parts.length > 600) break; }
      // for each part and each half step across, how far it reaches along that row; the pen turns at alternate ends
      const half = gap / 2, R = Math.hypot(w, h) + 4, nb = Math.ceil(2 * R / half) + 2, np = parts.length, lo = new Float32Array(nb * np).fill(Infinity), hi = new Float32Array(nb * np).fill(-Infinity);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { if (d[(y * w + x) * 4 + 3] < 24) continue; const id = lab[Math.floor(y / f) * gw + Math.floor(x / f)]; if (id < 0) continue;
        const px = x - cx, py = y - cy, a = px * ex + py * ey, v = px * nx + py * ny, j = Math.floor((v + R) / half); if (j < 0 || j >= nb) continue; const q = id * nb + j; if (a < lo[q]) lo[q] = a; if (a > hi[q]) hi[q] = a; }
      // drawn part by part from the left, as a hand fills a word letter by letter
      const order = parts.map((pt, id) => id).sort((u, v) => parts[u].minx - parts[v].minx || parts[u].miny - parts[v].miny);
      const strokes = [];
      for (const id of order) { let cur = null;
        for (let j = 0; j < nb; j++) { const q = id * nb + j;
          if (lo[q] > hi[q]) { if (cur && cur.length > 1) strokes.push(cur); cur = null; continue; }
          const r1 = hash(j, id * 3 + 1, seed), r2 = hash(j, id * 3 + 2, seed), side = j % 2;
          // mostly a little short of the edge, so the round turn shows, now and then past it, and not quite on the row
          const reach = (r1 * 1.15 - .85) * (.35 + wob) * gap, a = side ? hi[q] + reach : lo[q] - reach, v = -R + (j + .5) * half + (r2 - .5) * wob * half * .5;
          (cur ||= []).push([cx + a * ex + v * nx, cy + a * ey + v * ny]); }
        if (cur && cur.length > 1) strokes.push(cur); else if (cur) strokes.push([cur[0], [cur[0][0] + .1, cur[0][1]]]); }
      // each pass bows a little, as a quick hand does; the curve is made of short straight pieces so it can be drawn on part way
      const lines = strokes.map((s, si) => { const out = [s[0]]; for (let i = 1; i < s.length; i++) { const [ax, ay] = s[i - 1], [bx, by] = s[i], mx = (ax + bx) / 2, my = (ay + by) / 2, l = Math.hypot(bx - ax, by - ay) || 1;
        const bow = (hash(si * 977 + i, 3, seed) - .5) * wob * Math.min(l * .12, gap * 1.2), qx = mx - (by - ay) / l * bow, qy = my + (bx - ax) / l * bow;
        for (let q = 1; q <= 6; q++) { const u = q / 6, v1 = 1 - u; out.push([v1 * v1 * ax + 2 * v1 * u * qx + u * u * bx, v1 * v1 * ay + 2 * v1 * u * qy + u * u * by]); } } return out; });
      let total = 0; for (const s of lines) for (let i = 1; i < s.length; i++) total += Math.hypot(s[i][0] - s[i - 1][0], s[i][1] - s[i - 1][1]);
      const T = document.createElement('canvas'); T.width = w; T.height = h; const g = T.getContext('2d', { willReadFrequently: true });
      g.lineWidth = lw; g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = '#fff';
      let left = total * draw;
      for (const s of lines) { if (left <= 0) break; g.beginPath(); g.moveTo(s[0][0], s[0][1]);
        for (let i = 1; i < s.length; i++) { const l = Math.hypot(s[i][0] - s[i - 1][0], s[i][1] - s[i - 1][1]); if (l >= left) { const u = left / (l || 1); g.lineTo(s[i - 1][0] + (s[i][0] - s[i - 1][0]) * u, s[i - 1][1] + (s[i][1] - s[i - 1][1]) * u); left = 0; break; }
          g.lineTo(s[i][0], s[i][1]); left -= l; }
        g.stroke(); }
      const m = g.getImageData(0, 0, w, h).data; for (let p = 0; p < N; p++) inkA[p] = m[p * 4 + 3] / 255 * d[p * 4 + 3] / 255;
    } else {
      // lines worked out pixel by pixel: the nearest line's middle, wandering as the hand shakes; ink within half its weight
      const R = Math.hypot(w, h) / 2 + Math.hypot(cx - w / 2, cy - h / 2) + gap, rows = 2 * R / gap, lam = gap * 5;
      const sets = kind === 'hatch' ? [0] : [0, kind === 'engrave' ? 1.1 : Math.PI / 2];
      for (let si = 0; si < sets.length; si++) {
        const ph = th + sets[si], fx = Math.cos(ph), fy = -Math.sin(ph), gx = -fy, gy = fx, s2 = seed + si * 101;
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const p = y * w + x, al = d[p * 4 + 3]; if (!al) continue;
          const px = x - cx, py = y - cy, a = px * fx + py * fy, v = px * gx + py * gy, row = Math.round(v / gap), off = wob * gap * .3 * wander(row, a + 1e4, lam, s2), dist = Math.abs(v - row * gap - off);
          // drawn on line by line, each from its start, as Drawn % grows
          if (draw < 1 && ((row * gap + R) / gap + Math.min(.999, Math.max(0, (a + R) / (2 * R)))) / rows > draw) continue;
          let hw = lw / 2;
          if (kind === 'engrave') { const i4 = p * 4, dk = 1 - (.2126 * d[i4] + .7152 * d[i4 + 1] + .0722 * d[i4 + 2]) / 255;
            hw = si ? gap * .42 * Math.max(0, Math.min(1, (dk - .45) * 2.2)) : gap * .5 * Math.min(1, dk * 1.25); }
          const c = Math.max(0, Math.min(1, hw - dist + .5)) * al / 255; if (c > inkA[p]) inkA[p] = c; }
      }
    }
    // paper, then the layer faintly, then the ink, each kept inside the layer's own outline
    const ir = ink?.[0], ig = ink?.[1], ib = ink?.[2];
    for (let p = 0, i4 = 0; p < N; p++, i4 += 4) {
      const aO = d[i4 + 3] / 255; if (!aO) continue; const oR = d[i4], oG = d[i4 + 1], oB = d[i4 + 2];
      let r = 0, g = 0, b = 0, a = 0;
      if (paper) { r = paper[0]; g = paper[1]; b = paper[2]; a = aO; }
      if (under > 0) { const a1 = aO * under, na = a1 + a * (1 - a1); if (na > 0) { r = (oR * a1 + r * a * (1 - a1)) / na; g = (oG * a1 + g * a * (1 - a1)) / na; b = (oB * a1 + b * a * (1 - a1)) / na; } a = na; }
      const a1 = inkA[p]; if (a1 > 0) { const cr = ink ? ir : oR, cg = ink ? ig : oG, cb = ink ? ib : oB, na = a1 + a * (1 - a1); r = (cr * a1 + r * a * (1 - a1)) / na; g = (cg * a1 + g * a * (1 - a1)) / na; b = (cb * a1 + b * a * (1 - a1)) / na; a = na; }
      d[i4] = r; d[i4 + 1] = g; d[i4 + 2] = b; d[i4 + 3] = Math.round(a * 255);
    }
    A.c.putImageData(img, x0, y0);
  }
  (window.BOX_FIXES ||= []).push({ on, apply });
  Object.assign(LIVE.ops, {
    scribble: a => {
      const L = S.layers.find(l => String(l.id) === String(a?.layer) || l.name === a?.layer); if (!L) throw new Error(`No layer ${JSON.stringify(a?.layer)}`);
      if (!PROPS[L.type]?.includes('scrKind')) throw new Error(`${L.name} cannot be drawn in lines`);
      const kinds = KIND.map(q => q[0]); if (a.kind != null && !kinds.includes(a.kind)) throw new Error(`kind is ${kinds.join(', ')}`);
      for (const c of ['ink', 'paper']) if (a[c] != null && a[c] !== '' && !hex(a[c])) throw new Error(`${c} is a colour such as #1e1b17, or empty`);
      const R = { width: [.5, 100, 'px'], gap: [2, 200, 'px'], wobble: [0, 100, ''], redraw: [0, 30, ' a second'], drawn: [0, 100, ''], under: [0, 100, ''], angle: [-360, 360, '°'] };
      for (const [k2, [lo, hi, u]] of Object.entries(R)) if (a[k2] != null && !(+a[k2] >= lo && +a[k2] <= hi)) throw new Error(`${k2} is ${lo} to ${hi}${u}`);
      commit(); const kind = a.kind ?? (L.p.scrKind && L.p.scrKind !== 'none' ? L.p.scrKind : 'scribble');
      const set = { scrKind: kind, scrColor: a.ink, scrBg: a.paper, scrWidth: a.width, scrGap: a.gap, scrAngle: a.angle, scrWobble: a.wobble, scrBoil: a.redraw, scrDraw: a.drawn, scrUnder: a.under, scrSeed: a.variation };
      // an engraving is cut in dark ink on paper unless told otherwise
      if (kind === 'engrave' && a.ink == null && !L.p.scrColor) set.scrColor = '#1e1b17';
      if (kind === 'engrave' && a.paper == null && !L.p.scrBg) set.scrBg = '#f4eee2';
      for (const [k2, v] of Object.entries(set)) if (v != null) L.p[k2] = v; refresh(true);
      return { ok: true, layer: L.name, kind: L.p.scrKind, ink: L.p.scrColor || 'its own colours', paper: L.p.scrBg || 'clear' };
    },
  });
  return { apply, on, KIND };
})();
