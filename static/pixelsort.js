// Pixel sort: the glitch look where streaks of a picture are sorted by brightness, so bright parts smear into
// gradients along rows or columns while the darkest and lightest stay put. Under Pixel sort in a layer's panel:
// Direction (Off, Across, Down, Across backwards, Up), Sort by (Brightness, Hue or Saturation), From % and To % (only
// runs of pixels whose brightness lies between them are sorted, so edges hold the picture together) and Longest px
// (runs are cut at this length; 0 for no limit). From, To and Longest key, so the sort can sweep through a shot.
// Pictures, clips, any layer, and adjustment layers for everything under them. Agents use pixel_sort.
const PixelSort = (() => {
  const KEYS = ['psDir', 'psBy', 'psLo', 'psHi', 'psMax'];
  Object.assign(DEFAULTS, { psDir: '', psBy: 'bright', psLo: 25, psHi: 85, psMax: 0 });
  Object.assign(LABEL, { psDir: 'Direction', psBy: 'Sort by', psLo: 'From %', psHi: 'To %', psMax: 'Longest px' });
  FRAME_CHOICES.psDir = [['', 'Off'], ['right', 'Across'], ['down', 'Down'], ['left', 'Across backwards'], ['up', 'Up']];
  FRAME_CHOICES.psBy = [['bright', 'Brightness'], ['hue', 'Hue'], ['sat', 'Saturation']];
  ANIM.push('psLo', 'psHi', 'psMax');
  for (const [t, ks] of Object.entries(PROPS)) if (ks.includes('blur') && t !== 'group' && t !== 'camera') ks.push(...KEYS);
  GROUPS.push(['Pixel sort', KEYS]);
  const DIRS = new Set(['right', 'down', 'left', 'up']);
  const on = o => DIRS.has(o.psDir);
  const wants = L => DIRS.has(L.p.psDir);
  function apply(a, rg, o, k = 1) {
    if (!on(o) || rg.w < 2 || rg.h < 2) return;
    const W = rg.w, H = rg.h, img = a.getImageData(rg.x, rg.y, W, H), D = img.data, D32 = new Uint32Array(D.buffer);
    const lo = Math.max(0, Math.min(100, +o.psLo || 0)) / 100 * 255, hi = Math.max(0, Math.min(100, Number.isFinite(+o.psHi) ? +o.psHi : 100)) / 100 * 255, max = +o.psMax > 0 ? Math.max(2, Math.round(+o.psMax * k)) : Infinity;
    const by = o.psBy, rev = o.psDir === 'left' || o.psDir === 'up', vert = o.psDir === 'down' || o.psDir === 'up';
    // the key each pixel is sorted by
    const lum = new Float32Array(W * H), key = new Float32Array(W * H);
    for (let i = 0; i < W * H; i++) { const r = D[i * 4], g = D[i * 4 + 1], b = D[i * 4 + 2]; lum[i] = .299 * r + .587 * g + .114 * b;
      if (by === 'hue' || by === 'sat') { const mx = Math.max(r, g, b), mn = Math.min(r, g, b), c = mx - mn;
        if (by === 'sat') key[i] = mx ? c / mx : 0; else { let h = 0; if (c) h = mx === r ? ((g - b) / c + 6) % 6 : mx === g ? (b - r) / c + 2 : (r - g) / c + 4; key[i] = h; } }
      else key[i] = lum[i]; }
    const lines = vert ? W : H, len = vert ? H : W, idx = new Int32Array(len), tmp = new Uint32Array(len), order = new Int32Array(len);
    for (let l = 0; l < lines; l++) {
      for (let j = 0; j < len; j++) idx[j] = vert ? j * W + l : l * W + j;
      let j = 0;
      while (j < len) {
        // a run: pixels in the band, not see-through, at most MAX long
        if (!(lum[idx[j]] >= lo && lum[idx[j]] <= hi && D[idx[j] * 4 + 3] > 0)) { j++; continue; }
        let e = j; while (e < len && e - j < max && lum[idx[e]] >= lo && lum[idx[e]] <= hi && D[idx[e] * 4 + 3] > 0) e++;
        const n = e - j;
        if (n > 1) { for (let q = 0; q < n; q++) order[q] = idx[j + q];
          const part = Array.prototype.slice.call(order, 0, n).sort((p, q) => rev ? key[q] - key[p] : key[p] - key[q]);
          for (let q = 0; q < n; q++) tmp[q] = D32[part[q]]; for (let q = 0; q < n; q++) D32[idx[j + q]] = tmp[q]; }
        j = e;
      }
    }
    a.putImageData(img, rg.x, rg.y);
  }
  Object.assign(LIVE.ops, {
    pixel_sort: a => {
      const L = S.layers.find(l => l.id === +a.layer) || S.layers.find(l => l.name === a.layer); if (!L) throw new Error(`No layer ${JSON.stringify(a.layer)}`);
      if (!PROPS[L.type]?.includes('psDir')) throw new Error(`${L.name} cannot be pixel sorted`);
      const dirs = { off: '', across: 'right', right: 'right', down: 'down', backwards: 'left', left: 'left', up: 'up' }, bys = { brightness: 'bright', hue: 'hue', saturation: 'sat' };
      if (a.direction != null && !(a.direction in dirs)) throw new Error('direction is off, across, down, backwards or up');
      if (a.by != null && !(a.by in bys)) throw new Error('by is brightness, hue or saturation');
      for (const [k, lim] of [['from', 100], ['to', 100], ['longest', 4000]]) if (a[k] != null && !(+a[k] >= 0 && +a[k] <= lim)) throw new Error(`${k} is 0 to ${lim}`);
      if (a.direction != null) setProp(L, 'psDir', dirs[a.direction]); if (a.by != null) setProp(L, 'psBy', bys[a.by]);
      if (a.from != null) setProp(L, 'psLo', +a.from); if (a.to != null) setProp(L, 'psHi', +a.to); if (a.longest != null) setProp(L, 'psMax', +a.longest);
      refresh(); const p = L.p;
      return { ok: true, message: on(p) ? `${L.name}: sorted ${FRAME_CHOICES.psDir.find(([v]) => v === p.psDir)[1].toLowerCase()} by ${FRAME_CHOICES.psBy.find(([v]) => v === p.psBy)[1].toLowerCase()}, ${p.psLo}% to ${p.psHi}%` : `${L.name}: no pixel sort` };
    },
  });
  return { apply, on, wants };
})();
