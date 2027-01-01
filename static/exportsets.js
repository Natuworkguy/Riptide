// ---------- Export frames and layers as pictures ----------
// Every frame in the project (or the frames picked) as a PNG of its own, the size of the frame at 1, 2 or 3 times,
// with only what is in it; with no frames, each picked layer as a PNG cut to what it draws, its shadow and glow
// included. Several come in one .zip, one file each, named after the frame or layer.
const ExportSets = (() => {
  const clean = s => String(s || 'picture').replace(/[\\/:*?"<>|]+/g, '-').trim() || 'picture';
  const kidsOf = G => S.layers.filter(L => L.parent === G.id);
  // what gets exported: the picked frames, or every frame, or the picked layers
  function items() {
    const picked = selLayers(), frames = S.layers.filter(L => L.type === 'group' && L.p.frame);
    const pf = picked.filter(L => L.type === 'group' && L.p.frame);
    if (pf.length) return pf; if (frames.length) return frames;
    return picked.filter(L => L.type !== 'camera' && L.type !== 'adjust');
  }
  // one layer or frame alone on a clear canvas K times the project's size, cut to its box (a frame) or its ink
  async function render(L, t, k) {
    const keep = new Set([L.id]); if (L.type === 'group') for (const C of kidsOf(L)) keep.add(C.id); if (L.parent != null) keep.add(L.parent);
    const was = S.layers.map(X => X.hidden);
    try {
      S.layers.forEach(X => { if (!keep.has(X.id)) X.hidden = true; });
      await Fonts.ready?.(S.layers); await seekVideos(t);
      const W = Math.round(S.w * k), H = Math.round(S.h * k), c = document.createElement('canvas'); c.width = W; c.height = H;
      const g = c.getContext('2d', { willReadFrequently: true }); renderScene(g, t, k, { frame: true, transparent: true });
      let x0, y0, x1, y1;
      if (L.type === 'group' && L.p.frame) {
        const o = state(L, t), a = o.rotation * Math.PI / 180, hw = Math.abs(o.w * o.scale * o.sx) / 2, hh = Math.abs(o.h * o.scale * o.sy) / 2;
        const ex = Math.abs(Math.cos(a)) * hw + Math.abs(Math.sin(a)) * hh, ey = Math.abs(Math.sin(a)) * hw + Math.abs(Math.cos(a)) * hh;
        x0 = Math.floor((o.x - ex) * k); y0 = Math.floor((o.y - ey) * k); x1 = Math.ceil((o.x + ex) * k); y1 = Math.ceil((o.y + ey) * k);
      } else {
        const d = g.getImageData(0, 0, W, H).data; x0 = W; y0 = H; x1 = -1; y1 = -1;
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (d[(y * W + x) * 4 + 3]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
        if (x1 < 0) return null; x1++; y1++;
      }
      x0 = Math.max(0, x0); y0 = Math.max(0, y0); x1 = Math.min(W, x1); y1 = Math.min(H, y1); if (x1 <= x0 || y1 <= y0) return null;
      const out = document.createElement('canvas'); out.width = x1 - x0; out.height = y1 - y0; out.getContext('2d').drawImage(c, -x0, -y0);
      const blob = await new Promise(r => out.toBlob(r, 'image/png'));
      return { name: L.name, w: out.width, h: out.height, png: new Uint8Array(await blob.arrayBuffer()) };
    } finally { S.layers.forEach((X, i) => { if (was[i] === undefined) delete X.hidden; else X.hidden = was[i]; }); refresh(); }
  }
  async function make(k = 1, t = time) {
    const list = items(); if (!list.length) throw new Error('Nothing to export: make a frame, or pick the layers to export');
    const out = [], used = new Map();
    for (const L of list) { const r = await render(L, t, k); if (!r) continue;
      let n = clean(r.name) + (k !== 1 ? `@${k}x` : ''); const c = used.get(n) || 0; used.set(n, c + 1); if (c) n += ` ${c + 1}`; out.push({ ...r, file: n + '.png' }); }
    if (!out.length) throw new Error('What there is to export draws nothing at this moment');
    return out;
  }
  async function exportNow(k) {
    status('Exporting pictures…');
    try {
      const out = await make(k), one = out.length === 1;
      const blob = one ? new Blob([out[0].png], { type: 'image/png' }) : new Blob([Cad.zip(out.map(o => [o.file, o.png]))], { type: 'application/zip' });
      const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: one ? out[0].file : clean(S.name || 'Riptide') + ' pictures.zip' });
      a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      status(one ? `Saved ${a.download} (${out[0].w}×${out[0].h})` : `Saved ${out.length} pictures in ${a.download}`);
    } catch (e) { status(e.message || String(e)); }
  }
  for (const k of [1, 2, 3]) COMMANDS.push({ group: 'File', label: `Export frames or picked layers as pictures at ${k}×`, keys: [], run: () => exportNow(k) });
  // agents: the pictures, each as base64, for the server to write
  Object.assign(LIVE.ops, {
    export_pictures: async a => {
      const k = Math.max(.25, Math.min(4, +a.scale || 1)), t = a.time == null ? time : beatTime(a.time);
      if (a.layers?.length) setSelection(a.layers.map(x => { const L = S.layers.find(l => l.id === +x) || S.layers.find(l => l.name === String(x)); if (!L) throw new Error(`No layer ${JSON.stringify(x)}`); return L.id; }));
      const out = await make(k, t);
      return { ok: true, pictures: out.map(o => ({ file: o.file, width: o.w, height: o.h, png: btoa(Array.from(o.png, b => String.fromCharCode(b)).join('')) })) };
    },
  });
  return { make, exportNow, items };
})();
