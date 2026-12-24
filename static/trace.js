// Trace a picture into shapes: a picture (or the frame of a clip at the playhead) turned into flat, filled shapes you
// can edit and scale without blur, as logos, illustrations and posters are vectorized. Trace into shapes… (the palette,
// or a picture's right-click menu) asks for how many colours (2 to 16), how much detail (0 to 100: more keeps small
// bits and tighter outlines) and smooth or sharp corners. The colours are picked from the picture; each comes out as
// one shape (holes and all), stacked largest first so neighbours meet with no gaps, in a group named after the
// layer, placed over it; the picture itself is hidden, not deleted. Agents use trace_picture.
const Trace = (() => {
  // ----- the colours: k-means from a sample of the picture's solid pixels -----
  function palette(D, n, k) {
    const idx = []; for (let i = 0; i < n; i++) if (D[i * 4 + 3] >= 128) idx.push(i);
    if (!idx.length) return [];
    const step = Math.max(1, Math.floor(idx.length / 20000)), sm = []; for (let i = 0; i < idx.length; i += step) sm.push(idx[i]);
    const px = sm.map(i => [D[i * 4], D[i * 4 + 1], D[i * 4 + 2]]), W = [2, 4, 3], dist = (a, b) => W[0] * (a[0] - b[0]) ** 2 + W[1] * (a[1] - b[1]) ** 2 + W[2] * (a[2] - b[2]) ** 2;
    // the first centre the middle of the sample, each next the pixel farthest from those so far (steady, no dice)
    const C = [px[Math.floor(px.length / 2)].slice()], dmin = px.map(p => dist(p, C[0]));
    while (C.length < k) { let bi = 0; for (let i = 1; i < px.length; i++) if (dmin[i] > dmin[bi]) bi = i; if (dmin[bi] < 1) break; C.push(px[bi].slice()); for (let i = 0; i < px.length; i++) dmin[i] = Math.min(dmin[i], dist(px[i], C[C.length - 1])); }
    for (let it = 0; it < 10; it++) {
      const sum = C.map(() => [0, 0, 0, 0]);
      for (const p of px) { let b = 0, bd = Infinity; for (let c = 0; c < C.length; c++) { const d = dist(p, C[c]); if (d < bd) { bd = d; b = c; } } const s = sum[b]; s[0] += p[0]; s[1] += p[1]; s[2] += p[2]; s[3]++; }
      for (let c = 0; c < C.length; c++) if (sum[c][3]) C[c] = [sum[c][0] / sum[c][3], sum[c][1] / sum[c][3], sum[c][2] / sum[c][3]];
    }
    return C.map(c => c.map(Math.round));
  }
  // ----- each pixel's colour, then specks folded into what is round them -----
  function labels(D, w, h, C, minArea) {
    const W = [2, 4, 3], n = w * h, lab = new Int16Array(n).fill(-1);
    for (let i = 0; i < n; i++) { if (D[i * 4 + 3] < 128) continue; let b = 0, bd = Infinity;
      for (let c = 0; c < C.length; c++) { const d = W[0] * (D[i * 4] - C[c][0]) ** 2 + W[1] * (D[i * 4 + 1] - C[c][1]) ** 2 + W[2] * (D[i * 4 + 2] - C[c][2]) ** 2; if (d < bd) { bd = d; b = c; } }
      lab[i] = b; }
    // regions smaller than MINAREA take the colour they border most
    const comp = new Int32Array(n).fill(-1), Q = new Int32Array(n);
    for (let pass = 0; pass < 2; pass++) {
      comp.fill(-1); const regs = [];
      for (let s = 0; s < n; s++) { if (comp[s] >= 0 || lab[s] < 0) continue; const L = lab[s], id = regs.length; let qh = 0, qt = 0; Q[qt++] = s; comp[s] = id;
        while (qh < qt) { const p = Q[qh++], x = p % w, y = (p / w) | 0;
          for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1]) if (q >= 0 && comp[q] < 0 && lab[q] === L) { comp[q] = id; Q[qt++] = q; } }
        regs.push({ L, px: Q.slice(0, qt) }); }
      let changed = 0;
      for (const r of regs) { if (r.px.length >= minArea) continue; const votes = new Map();
        for (const p of r.px) { const x = p % w, y = (p / w) | 0; for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1]) if (q >= 0 && lab[q] !== r.L) votes.set(lab[q], (votes.get(lab[q]) || 0) + 1); }
        let best = null, bv = 0; for (const [l, v] of votes) if (v > bv) { bv = v; best = l; }
        if (best !== null) { for (const p of r.px) lab[p] = best; changed++; } }
      if (!changed) break;
    }
    return lab;
  }
  // ----- outlines: marching squares round the inside of a mask, softened a pixel so edges run smooth -----
  function contours(mask, w, h) {
    const W = w + 2, H = h + 2, F = new Float32Array(W * H);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) F[(y + 1) * W + x + 1] = mask[y * w + x];
    // a light blur, so steps on a slant become a slope
    const G = new Float32Array(W * H);
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x; G[i] = (4 * F[i] + 2 * (F[i - 1] + F[i + 1] + F[i - W] + F[i + W]) + F[i - W - 1] + F[i - W + 1] + F[i + W - 1] + F[i + W + 1]) / 16; }
    const v = (x, y) => G[y * W + x];
    // a crossing on the edge from (x0,y0) to (x1,y1), keyed by the edge
    const pt = (x0, y0, x1, y1) => { const a = v(x0, y0), b = v(x1, y1), t = Math.abs(b - a) < 1e-6 ? .5 : (.5 - a) / (b - a); return [x0 + (x1 - x0) * t - 1, y0 + (y1 - y0) * t - 1]; };
    const key = (x0, y0, x1, y1) => x0 === x1 ? `v${x0},${Math.min(y0, y1)}` : `h${Math.min(x0, x1)},${y0}`;
    const next = new Map(), at = new Map();
    for (let y = 0; y < H - 1; y++) for (let x = 0; x < W - 1; x++) {
      const tl = v(x, y) > .5, tr = v(x + 1, y) > .5, br = v(x + 1, y + 1) > .5, bl = v(x, y + 1) > .5, c = tl * 8 + tr * 4 + br * 2 + bl;
      if (!c || c === 15) continue;
      const T = [x, y, x + 1, y], R = [x + 1, y, x + 1, y + 1], B = [x, y + 1, x + 1, y + 1], L = [x, y, x, y + 1];
      // each segment runs with the inside on its right, so every loop of one shape turns the same way
      const segs = { 1: [[L, B]], 2: [[B, R]], 3: [[L, R]], 4: [[R, T]], 6: [[B, T]], 7: [[L, T]], 8: [[T, L]], 9: [[T, B]], 11: [[T, R]], 12: [[R, L]], 13: [[R, B]], 14: [[B, L]] };
      let S2 = segs[c];
      if (c === 5 || c === 10) { const mid = (v(x, y) + v(x + 1, y) + v(x + 1, y + 1) + v(x, y + 1)) / 4 > .5;
        S2 = c === 5 ? (mid ? [[L, T], [R, B]] : [[L, B], [R, T]]) : (mid ? [[T, R], [B, L]] : [[T, L], [B, R]]); }
      for (const [a, b] of S2) { const ka = key(...a), kb = key(...b); next.set(ka, kb); if (!at.has(ka)) at.set(ka, pt(...a)); if (!at.has(kb)) at.set(kb, pt(...b)); }
    }
    const loops = [], seen = new Set();
    for (const k0 of next.keys()) { if (seen.has(k0)) continue; const loop = []; let k = k0;
      while (k && !seen.has(k)) { seen.add(k); loop.push(at.get(k)); k = next.get(k); }
      if (loop.length >= 3) loops.push(loop); }
    return loops;
  }
  // fewer points on a closed loop, none moved more than TOL
  function simplify(P, tol) {
    if (P.length < 8) return P;
    // split at the point farthest from the first, so both halves are open runs
    let far = 0, fd = -1; for (let i = 1; i < P.length; i++) { const d = (P[i][0] - P[0][0]) ** 2 + (P[i][1] - P[0][1]) ** 2; if (d > fd) { fd = d; far = i; } }
    const rdp = (A) => { if (A.length < 3) return A; const [a, b] = [A[0], A[A.length - 1]], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1e-9;
      let mi = 0, md = -1; for (let i = 1; i < A.length - 1; i++) { const d = Math.abs((A[i][0] - a[0]) * dy - (A[i][1] - a[1]) * dx) / L; if (d > md) { md = d; mi = i; } }
      return md > tol ? [...rdp(A.slice(0, mi + 1)).slice(0, -1), ...rdp(A.slice(mi))] : [a, b]; };
    const one = rdp(P.slice(0, far + 1)), two = rdp([...P.slice(far), P[0]]);
    return [...one.slice(0, -1), ...two.slice(0, -1)];
  }
  const area = P => { let s = 0; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };
  const f2 = v => Math.round(v * 100) / 100;
  function pathOf(loops, smooth) {
    let d = '';
    for (const P of loops) { const n = P.length;
      if (!smooth) { d += `M${f2(P[0][0])} ${f2(P[0][1])}` + P.slice(1).map(p => `L${f2(p[0])} ${f2(p[1])}`).join('') + 'Z'; continue; }
      // through the middle of every side; round a point where the outline bends gently, keep it a corner where it
      // turns sharply (more than about 50 degrees), so boxes stay boxes and circles stay round
      const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], m0 = mid(P[n - 1], P[0]);
      d += `M${f2(m0[0])} ${f2(m0[1])}`;
      for (let i = 0; i < n; i++) { const a = P[(i + n - 1) % n], b = P[i], c = P[(i + 1) % n], m = mid(b, c);
        const ux = b[0] - a[0], uy = b[1] - a[1], vx = c[0] - b[0], vy = c[1] - b[1], cos = (ux * vx + uy * vy) / ((Math.hypot(ux, uy) * Math.hypot(vx, vy)) || 1);
        d += cos < .64 ? `L${f2(b[0])} ${f2(b[1])}L${f2(m[0])} ${f2(m[1])}` : `Q${f2(b[0])} ${f2(b[1])} ${f2(m[0])} ${f2(m[1])}`; }
      d += 'Z'; }
    return d;
  }
  const hex = c => '#' + c.map(v => v.toString(16).padStart(2, '0')).join('');
  // the picture traced: an SVG of stacked shapes, in the picture's own pixels
  function svgOf(src, sw, sh, opt) {
    const colours = Math.max(2, Math.min(16, Math.round(+opt.colours || 6))), detail = Math.max(0, Math.min(100, opt.detail == null || !Number.isFinite(+opt.detail) ? 50 : +opt.detail));
    const long = 220 + detail * 5.8, s = Math.min(1, long / Math.max(sw, sh)), w = Math.max(8, Math.round(sw * s)), h = Math.max(8, Math.round(sh * s));
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true });
    g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, w, h); const D = g.getImageData(0, 0, w, h).data;
    const C = palette(D, w * h, colours); if (!C.length) throw new Error('The picture has nothing solid to trace');
    const minArea = Math.max(3, Math.round(w * h * (100 - detail) / 100 * .0012)), lab = labels(D, w, h, C, minArea);
    // the colours by how much they cover; each shape is its colour and every colour after it, so shapes stack with no gaps
    const cover = C.map(() => 0); for (const l of lab) if (l >= 0) cover[l]++;
    const order = C.map((_, i) => i).filter(i => cover[i]).sort((a, b) => cover[b] - cover[a]), rank = new Int16Array(C.length); order.forEach((c, r) => rank[c] = r);
    const tol = .35 + (100 - detail) / 100 * 1.1, k = sw / w, ky = sh / h, mask = new Uint8Array(w * h), paths = [], used = [];
    for (let r = 0; r < order.length; r++) {
      for (let i = 0; i < w * h; i++) mask[i] = lab[i] >= 0 && rank[lab[i]] >= r ? 1 : 0;
      const loops = contours(mask, w, h).map(P => simplify(P, tol)).filter(P => P.length >= 3 && Math.abs(area(P)) >= Math.max(2, minArea * .5)).map(P => P.map(([x, y]) => [x * k, y * ky]));
      if (loops.length) { paths.push(`<path fill="${hex(C[order[r]])}" fill-rule="evenodd" d="${pathOf(loops, opt.corners !== 'sharp')}"/>`); used.push(hex(C[order[r]])); }
    }
    return { svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${sw}" height="${sh}" viewBox="0 0 ${sw} ${sh}">${paths.join('')}</svg>`, colours: used, shapes: paths.length };
  }
  // ----- a layer traced and put over itself -----
  async function trace(L, opt = {}) {
    if (!L || !(L.type === 'image' || L.type === 'video')) throw new Error('Pick a picture or a clip to trace');
    const src = L.type === 'video' ? videoFrame(L, time) : imageFor(L.p.asset);
    const sw = src?.naturalWidth || src?.videoWidth || src?.width, sh = src?.naturalHeight || src?.videoHeight || src?.height;
    if (!sw || !sh) throw new Error(`${L.name}'s picture is not ready yet`);
    const r = svgOf(src, sw, sh, opt), b = box(L, time);
    // the shapes and the picture hidden in one step, so one undo takes the trace back
    const out = SvgIn.build(SvgIn.read(r.svg), `${L.name} traced`, { x: b.x, y: b.y, width: 2 * b.ex });
    if (!opt.keep) L.hidden = true;
    setSelection([out.G.id]); refresh(); return { ...r, group: out.G };
  }
  function parseOpt(s) {
    const t = String(s || '').toLowerCase(), o = {};
    const c = /(\d+)\s*colou?rs?/.exec(t); if (c) o.colours = +c[1];
    const d = /detail\s*(\d+)/.exec(t) || /(\d+)\s*detail/.exec(t); if (d) o.detail = +d[1];
    o.corners = /sharp/.test(t) ? 'sharp' : 'smooth'; if (/keep/.test(t)) o.keep = true;
    return o;
  }
  async function ask() {
    const L = cur(); if (!L || !(L.type === 'image' || L.type === 'video')) return status('Select a picture or a clip to trace');
    const v = await UI.prompt('Trace into shapes: how many colours (2 to 16), how much detail (0 to 100), smooth or sharp corners', '6 colours, detail 50, smooth', 'Trace');
    if (v == null) return;
    status('Tracing…'); await new Promise(r => setTimeout(r, 30));
    try { const o = parseOpt(v), r = await trace(L, o); status(`${L.name} traced into ${r.shapes} shapes in ${r.colours.length} colours, in the group ${r.group.name}; the picture is hidden`); }
    catch (e) { status(e.message); }
  }
  COMMANDS.push({ group: 'Layer', label: 'Trace into shapes… (a picture as flat colour shapes)', keys: [], run: () => ask() });
  Object.assign(LIVE.ops, {
    trace_picture: async a => {
      const L = S.layers.find(l => l.id === +a.layer) || S.layers.find(l => l.name === a.layer); if (!L) throw new Error(`No layer ${JSON.stringify(a.layer)}`);
      if (a.colours != null && !(+a.colours >= 2 && +a.colours <= 16)) throw new Error('colours is 2 to 16');
      if (a.detail != null && !(+a.detail >= 0 && +a.detail <= 100)) throw new Error('detail is 0 to 100');
      if (a.corners != null && !['smooth', 'sharp'].includes(a.corners)) throw new Error('corners is smooth or sharp');
      const r = await trace(L, { colours: a.colours ?? 6, detail: a.detail ?? 50, corners: a.corners || 'smooth', keep: !!a.keep });
      return { ok: true, message: `${L.name} traced into ${r.shapes} shapes in the group "${r.group.name}"`, group: r.group.id, colours: r.colours };
    },
  });
  const items = L => L?.type === 'image' || L?.type === 'video' ? [{ label: 'Trace into shapes…', act: () => { setSelection([L.id]); ask(); } }] : [];
  return { trace, svgOf, contours, simplify, parseOpt, items };
})();
