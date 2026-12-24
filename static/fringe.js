// Colour fringes: the red and blue edges a lens leaves round things near the corners of a shot (lateral chromatic
// aberration), taken out or put in. Under Lens, Remove fringes measures how far red and blue sit from green across
// the picture and sets Red fix and Blue fix to pull them back into line (pixels at the corners; both can be set by
// hand). Colour fringe adds them on purpose, red outward and blue inward, for a cheap-lens or glitch look; both key.
// Pictures and clips, and adjustment layers for everything under them. Agents use colour_fringe.
const Fringe = (() => {
  const KEYS = ['fringe', 'caR', 'caB'];
  Object.assign(DEFAULTS, { fringe: 0, caR: 0, caB: 0 });
  Object.assign(LABEL, { fringe: 'Colour fringe px', caR: 'Red fix px', caB: 'Blue fix px' });
  ANIM.push(...KEYS);
  for (const [t, ks] of Object.entries(PROPS)) if (ks.includes('lensBend') || t === 'adjust') ks.push(...KEYS);
  for (const g of GROUPS) if (g[0] === 'Lens') g[1].push(...KEYS);
  if (!GROUPS.some(g => g[0] === 'Lens')) GROUPS.push(['Lens', KEYS]);

  const wants = L => KEYS.some(k => Math.abs(+L.p[k] || 0) > .01 || L.keys[k]?.length);
  // red and blue grown (or shrunk) about the middle of the layer's box: SR and SB are the share of the half diagonal
  function apply(a, rg, o, box, k) {
    const half = Math.hypot(+o.w || box.w / k, +o.h || box.h / k) / 2 || 1;   // in the layer's own pixels, as the fixes are
    const sr = ((+o.fringe || 0) + (+o.caR || 0)) / half, sb = (-(+o.fringe || 0) + (+o.caB || 0)) / half;
    if (Math.abs(sr) < 1e-6 && Math.abs(sb) < 1e-6) return;
    const cx = box.x + box.w / 2 - rg.x, cy = box.y + box.h / 2 - rg.y, w = rg.w, h = rg.h;
    const src = a.getImageData(rg.x, rg.y, w, h), S0 = src.data, out = a.createImageData(w, h), D = out.data;
    const samp = (x, y, c) => { const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
      const g = (xx, yy) => xx < 0 || yy < 0 || xx >= w || yy >= h ? 0 : S0[(yy * w + xx) * 4 + c];
      const t = g(x0, y0) + (g(x0 + 1, y0) - g(x0, y0)) * fx, b = g(x0, y0 + 1) + (g(x0 + 1, y0 + 1) - g(x0, y0 + 1)) * fx; return t + (b - t) * fy; };
    const kr = 1 / (1 + sr), kb = 1 / (1 + sb);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const j = (y * w + x) * 4, dx = x + .5 - cx, dy = y + .5 - cy;
      D[j] = samp(cx + dx * kr - .5, cy + dy * kr - .5, 0); D[j + 1] = S0[j + 1]; D[j + 2] = samp(cx + dx * kb - .5, cy + dy * kb - .5, 2); D[j + 3] = S0[j + 3];
    }
    a.putImageData(out, rg.x, rg.y);
  }

  // measuring: the layer's own picture (a still, or the clip's frame at the playhead) at up to 1200 across; red and
  // blue each tried at sizes round green's, scored on the strongest edges, the best size refined between neighbours
  function picture(L) {
    const src = L.type === 'image' ? imageFor(L.p.asset) : L.type === 'video' ? videoFrame(L, kidT(L, time)) : null;
    const W0 = src?.naturalWidth || src?.videoWidth || src?.width, H0 = src?.naturalHeight || src?.videoHeight || src?.height; if (!W0 || !H0) return null;
    const k = Math.min(1, 1200 / W0), W = Math.max(16, Math.round(W0 * k)), H = Math.max(16, Math.round(H0 * k));
    const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(src, 0, 0, W, H);
    return { d: g.getImageData(0, 0, W, H).data, W, H };
  }
  function measure(L) {
    if (L?.type !== 'image' && L?.type !== 'video') throw new Error('Select a picture or a clip first');
    const P = picture(L); if (!P) throw new Error(`${L.name}'s picture has not loaded yet`);
    const { d, W, H } = P, cx = W / 2, cy = H / 2, ch = c => { const a = new Float32Array(W * H); for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + c]; return a; };
    const Rc = ch(0), G = ch(1), Bc = ch(2);
    // the strongest edges of green, away from the very middle (where fringes are nothing) and the borders
    const edges = [];
    for (let y = 2; y < H - 2; y++) for (let x = 2; x < W - 2; x++) {
      const i = y * W + x, gx = G[i + 1] - G[i - 1], gy = G[i + W] - G[i - W], m = gx * gx + gy * gy, r = Math.hypot(x - cx, y - cy) / Math.hypot(cx, cy);
      if (m > 400 && r > .25) edges.push([m * r, i, x, y]);
    }
    if (edges.length < 200) throw new Error(`${L.name} has too few sharp edges to measure fringes on`);
    edges.sort((a, b) => b[0] - a[0]); const use = edges.slice(0, 40000);
    const at = (A, x, y) => { const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0; if (x0 < 0 || y0 < 0 || x0 >= W - 1 || y0 >= H - 1) return NaN;
      const i = y0 * W + x0, t = A[i] + (A[i + 1] - A[i]) * fx, b = A[i + W] + (A[i + W + 1] - A[i + W]) * fx; return t + (b - t) * fy; };
    // how well channel A, grown by S about the middle, sits on green: the edges' brightness compared after taking out
    // each one's own level and contrast (the channels differ in colour, not in where their edges are)
    const score = (A, s) => { let sa = 0, sg = 0, saa = 0, sgg = 0, sag = 0, n = 0;
      for (const [, i, x, y] of use) { const v = at(A, cx + (x - cx) / (1 + s), cy + (y - cy) / (1 + s)); if (!isFinite(v)) continue; const g = G[i]; sa += v; sg += g; saa += v * v; sgg += g * g; sag += v * g; n++; }
      const va = saa / n - (sa / n) ** 2, vg = sgg / n - (sg / n) ** 2; return (sag / n - sa / n * sg / n) / Math.sqrt(Math.max(1e-9, va * vg)); };
    const best = A => { let bs = 0, bv = -Infinity; const tries = [];
      for (let s = -.008; s <= .0081; s += .0002) { const v = score(A, s); tries.push([s, v]); if (v > bv) { bv = v; bs = s; } }
      const i = tries.findIndex(q => q[0] === bs), a = tries[i - 1], c = tries[i + 1];
      if (a && c) { const den = a[1] - 2 * bv + c[1]; if (den < 0) bs += .0002 * (a[1] - c[1]) / (2 * den); }
      return bs; };
    const sr = best(Rc), sb = best(Bc), o = state(L, time), half = Math.hypot(o.w, o.h) / 2;
    // the fixes, in the layer's own pixels at its corners: the size that put each on green, as a move at the corner
    return { caR: +(sr * half).toFixed(2), caB: +(sb * half).toFixed(2), red: sr, blue: sb };
  }
  function remove(L) {
    const r = measure(L); setProp(L, 'caR', r.caR); setProp(L, 'caB', r.caB); refresh();
    status(Math.abs(r.caR) + Math.abs(r.caB) < .3 ? `${L.name} has next to no colour fringes` : `${L.name}: red moved ${r.caR.toFixed(1)} px and blue ${r.caB.toFixed(1)} px at the corners to sit on green`);
    return r;
  }
  const panel = L => L.type === 'image' || L.type === 'video' ? `<div class="btnrow wide"><button class="tb small" data-fringe="remove" title="Measure the red and blue fringes round edges and pull them back into line">Remove fringes</button></div>` : '';
  document.addEventListener('click', e => { const b = e.target.closest('[data-fringe]'); if (!b) return; const L = cur(); try { remove(L); } catch (err) { status(err.message); } });

  const addCmd = (group, label, keys, run_) => { const c = { group, label, keys: keys ? keys.split('|') : [], run: run_ }; COMMANDS.push(c); for (const k of c.keys) BINDINGS.set(k, c); };
  addCmd('Colour', 'Remove colour fringes from the selected picture or clip', '', () => { try { remove(cur()); } catch (err) { status(err.message); } });

  Object.assign(LIVE.ops, {
    colour_fringe: a => {
      const L = S.layers.find(l => l.id === +a.layer) || S.layers.find(l => l.name === a.layer); if (!L) throw new Error(`No layer ${JSON.stringify(a.layer)}`);
      if (!PROPS[L.type]?.includes('fringe')) throw new Error(`${L.name} has no lens settings: use a picture, a clip or an adjustment layer`);
      if (a.remove) { const r = remove(L); return { ok: true, message: `${L.name}: red fix ${r.caR} px, blue fix ${r.caB} px`, caR: r.caR, caB: r.caB }; }
      for (const k of ['fringe', 'caR', 'caB']) if (a[k] != null) { const v = +a[k]; if (!(v >= -100 && v <= 100)) throw new Error(`${k} is -100 to 100 px`); setProp(L, k, v); }
      refresh(); return { ok: true, message: `${L.name}: colour fringe ${L.p.fringe} px, red fix ${L.p.caR} px, blue fix ${L.p.caB} px` };
    },
  });
  return { apply, wants, measure, remove, panel };
})();
