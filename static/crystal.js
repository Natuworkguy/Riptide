// Crystallize, stained glass and pointillize: a picture, clip or what is under an adjustment layer remade from cells.
// Under Cells: Crystallize fills each cell of an uneven honeycomb with the colour it covers; Stained glass does the
// same with dark lead between the cells and each pane a little lighter in its middle, as light comes through; Dots
// paints a dot of each cell's colour on a ground (Ground colour), as the pointillists did. Size is how big the cells
// are (on a 1080 tall frame), Lead how thick the lines, Variation another layout. The cells stay fixed to the layer
// as it plays. Agents use cells.
const Crystal = (() => {
  const KIND = [['none', 'None'], ['crystal', 'Crystallize'], ['glass', 'Stained glass'], ['dots', 'Dots']];
  const KEYS = ['cellKind', 'cellSize', 'cellLead', 'cellBg', 'cellSeed'];
  Object.assign(DEFAULTS, { cellKind: 'none', cellSize: 24, cellLead: 3, cellBg: '#f4f0e6', cellSeed: 1 });
  Object.assign(LABEL, { cellKind: 'Cells', cellSize: 'Size px', cellLead: 'Lead px', cellBg: 'Ground colour', cellSeed: 'Variation' });
  FRAME_CHOICES.cellKind = KIND;
  for (const [t, ks] of Object.entries(PROPS)) if ((ks.includes('blur') && t !== 'group' && t !== 'camera' || t === 'adjust') && !ks.includes('cellKind')) ks.push(...KEYS);
  if (typeof COLORS !== 'undefined' && Array.isArray(COLORS) && !COLORS.includes('cellBg')) COLORS.push('cellBg');
  GROUPS.push(['Cells', KEYS]); ANIM.push('cellSize', 'cellLead');
  const SHOW = (window.PROP_SHOW ||= {}); for (const k of KEYS.slice(1)) SHOW[k] = L => (L.p.cellKind || 'none') !== 'none' && (k !== 'cellLead' || L.p.cellKind === 'glass') && (k !== 'cellBg' || L.p.cellKind === 'dots');
  const on = o => o.cellKind && o.cellKind !== 'none';
  (window.FINISH_WANTS ||= []).push(L => (L.p.cellKind || 'none') !== 'none');
  const num = (v, d) => v === '' || v == null || !Number.isFinite(+v) ? d : +v;
  const hash = (i, j, s, k) => { let h = Math.imul(i | 0, 374761393) ^ Math.imul(j | 0, 668265263) ^ Math.imul(s * 31 + k, 2246822519); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const hex = c => { const m = /^#?([0-9a-f]{6})$/i.exec(String(c || '')); const v = m ? parseInt(m[1], 16) : 0xf4f0e6; return [(v >> 16) & 255, (v >> 8) & 255, v & 255]; };
  function apply(A, rg, o, box, k) {
    const kind = o.cellKind, W = A.cv.width, H = A.cv.height, s = Math.max(3, num(o.cellSize, 24) * (typeof S !== 'undefined' ? S.h / 1080 : 1) * k), seed = Math.round(num(o.cellSeed, 1));
    const x0 = rg.x, y0 = rg.y, w = rg.w, h = rg.h; if (w < 2 || h < 2) return;
    const img = A.c.getImageData(x0, y0, w, h), d = img.data;
    // a seed in each square of a grid fixed to the layer's box, moved about inside it, so the cells stay with the layer
    const gx0 = Math.floor((x0 - box.x) / s) - 1, gy0 = Math.floor((y0 - box.y) / s) - 1, gw = Math.ceil(w / s) + 3, gh = Math.ceil(h / s) + 3, n = gw * gh;
    const sx = new Float32Array(n), sy = new Float32Array(n);
    for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) { const q = j * gw + i, I = gx0 + i, J = gy0 + j; sx[q] = box.x + (I + .1 + .8 * hash(I, J, seed, 1)) * s - x0; sy[q] = box.y + (J + .1 + .8 * hash(I, J, seed, 2)) * s - y0; }
    const own = new Int32Array(w * h), edge = kind === 'glass' ? new Float32Array(w * h) : null, sr = new Float64Array(n), sg = new Float64Array(n), sb = new Float64Array(n), sa = new Float64Array(n), cnt = new Float64Array(n);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      // the grid square under the pixel, then its neighbours, for the nearest seed and the one after it
      const gi = Math.floor((x + x0 - box.x) / s) - gx0, gj = Math.floor((y + y0 - box.y) / s) - gy0; let b1 = Infinity, b2 = Infinity, best = 0;
      for (let dj = -1; dj <= 1; dj++) { const jj = gj + dj; if (jj < 0 || jj >= gh) continue; for (let di = -1; di <= 1; di++) { const ii = gi + di; if (ii < 0 || ii >= gw) continue; const q = jj * gw + ii, e = (sx[q] - x) ** 2 + (sy[q] - y) ** 2;
        if (e < b1) { b2 = b1; b1 = e; best = q; } else if (e < b2) b2 = e; } }
      const p = y * w + x, i4 = p * 4; own[p] = best; if (edge) edge[p] = (Math.sqrt(b2) - Math.sqrt(b1)) / 2;
      const a = d[i4 + 3] / 255; sr[best] += d[i4] * a; sg[best] += d[i4 + 1] * a; sb[best] += d[i4 + 2] * a; sa[best] += a; cnt[best]++;
    }
    if (kind === 'dots') {
      // a ground, then a dot of each cell's colour at its seed, a little bigger or smaller by chance
      const [br, bg, bb] = hex(o.cellBg), c = A.c; for (let i = 0; i < w * h * 4; i += 4) { const a = d[i + 3]; d[i] = br; d[i + 1] = bg; d[i + 2] = bb; d[i + 3] = a; }
      c.putImageData(img, x0, y0); c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'source-atop';
      for (let q = 0; q < n; q++) { if (!cnt[q] || sa[q] < cnt[q] * .05) continue; const r = Math.round(sr[q] / sa[q]), g = Math.round(sg[q] / sa[q]), b = Math.round(sb[q] / sa[q]), I = gx0 + q % gw, J = gy0 + Math.floor(q / gw);
        c.fillStyle = `rgb(${r},${g},${b})`; c.beginPath(); c.arc(x0 + sx[q], y0 + sy[q], s * (.42 + .22 * hash(I, J, seed, 3)), 0, 6.283); c.fill(); }
      c.restore(); return;
    }
    const lead = Math.max(.5, num(o.cellLead, 3) * (typeof S !== 'undefined' ? S.h / 1080 : 1) * k);
    for (let p = 0, i4 = 0; p < w * h; p++, i4 += 4) {
      const q = own[p]; if (!sa[q]) continue; let r = sr[q] / sa[q], g = sg[q] / sa[q], b = sb[q] / sa[q];
      if (edge) { const e = edge[p];
        // the lead: dark where two panes meet, with a soft edge; the pane lighter towards its middle
        const t = Math.min(1, Math.max(0, (e - lead / 2) / 1.2)), lift = 1 + .18 * Math.min(1, e / (s * .45));
        r = (r * lift) * t + 22 * (1 - t); g = (g * lift) * t + 20 * (1 - t); b = (b * lift) * t + 18 * (1 - t); }
      d[i4] = r; d[i4 + 1] = g; d[i4 + 2] = b;
    }
    A.c.putImageData(img, x0, y0);
  }
  (window.BOX_FIXES ||= []).push({ on, apply });
  Object.assign(LIVE.ops, {
    cells: a => {
      const L = S.layers.find(l => String(l.id) === String(a?.layer) || l.name === a?.layer); if (!L) throw new Error(`No layer ${JSON.stringify(a?.layer)}`);
      if (!PROPS[L.type]?.includes('cellKind')) throw new Error(`${L.name} cannot be made of cells`);
      const kinds = KIND.map(q => q[0]); if (a.kind != null && !kinds.includes(a.kind)) throw new Error(`kind is ${kinds.join(', ')}`);
      if (a.size != null && !(+a.size >= 3 && +a.size <= 400)) throw new Error('size is 3 to 400 px'); if (a.ground != null && !/^#[0-9a-f]{6}$/i.test(a.ground)) throw new Error('ground is a colour such as #f4f0e6');
      commit(); const set = { cellKind: a.kind ?? (L.p.cellKind && L.p.cellKind !== 'none' ? undefined : 'crystal'), cellSize: a.size, cellLead: a.lead, cellBg: a.ground, cellSeed: a.variation };
      for (const [k2, v] of Object.entries(set)) if (v != null) L.p[k2] = v; refresh(true);
      return { ok: true, layer: L.name, kind: L.p.cellKind, size: L.p.cellSize };
    },
  });
  return { apply, on, KIND };
})();
