// ---------- Export as PDF ----------
// Every frame in the project (or the frames picked) as a page of one PDF, in the order they are on the canvas (left
// to right, then top to bottom), each page the frame's size (a pixel to a point) with a picture of it at 1, 2 or 3
// times its size inside, kept losslessly. With no frames, one page of the whole composition at the playhead. Each
// page is named after its frame in the file's bookmarks, so a deck of screens opens with its pages listed. The pages
// are pictures: their text is drawn, not typed, so it cannot be picked out or searched. Agents use export_pdf.
const Pdf = (() => {
  const enc = new TextEncoder();
  const clean = s => String(s || 'Riptide').replace(/[\\/:*?"<>|]+/g, '-').trim() || 'Riptide';
  // text in a PDF string that any reader shows right: UTF-16 with its byte-order mark, as hex
  const hexText = s => '<FEFF' + Array.from(String(s), ch => { const c = ch.codePointAt(0);
    if (c > 0xffff) { const v = c - 0x10000, hi = 0xd800 + (v >> 10), lo = 0xdc00 + (v & 0x3ff); return hi.toString(16).padStart(4, '0') + lo.toString(16).padStart(4, '0'); }
    return c.toString(16).padStart(4, '0'); }).join('').toUpperCase() + '>';
  async function deflate(bytes) {
    const s = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate'));
    return new Uint8Array(await new Response(s).arrayBuffer());
  }
  // the frames to print, in reading order
  function frames() {
    const picked = selLayers().filter(L => L.type === 'group' && L.p.frame);
    const all = picked.length ? picked : S.layers.filter(L => L.type === 'group' && L.p.frame && !L.hidden && L.parent == null);
    const at = L => { const o = state(L, time); return [o.x - Math.abs(o.w) / 2, o.y - Math.abs(o.h) / 2]; };
    return all.map(L => ({ L, xy: at(L) })).sort((a, b) => Math.abs(a.xy[1] - b.xy[1]) > 40 ? a.xy[1] - b.xy[1] : a.xy[0] - b.xy[0]).map(q => q.L);
  }
  // one page: its picture as RGB on the page's colour behind it, and its size in points
  async function pageOf(src, k) {
    let c, w, h, name;
    if (src) {
      // the frame alone, wherever it is on the canvas: everything else hidden while it is drawn
      const keep = new Set([src.id]), take = G => { for (const K of S.layers) if (K.parent === G.id) { keep.add(K.id); if (K.type === 'group') take(K); } };
      take(src); for (let G = groupOf(src); G; G = groupOf(G)) keep.add(G.id);
      const was = S.layers.map(X => X.hidden), b = canvasBox(src);
      w = b.ex * 2; h = b.ey * 2; name = src.name;
      c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
      const g = c.getContext('2d'); g.fillStyle = '#ffffff'; g.fillRect(0, 0, c.width, c.height);
      try {
        S.layers.forEach(X => { if (!keep.has(X.id)) X.hidden = true; });
        await Fonts.ready?.(S.layers); if (typeof seekVideos === 'function') await seekVideos(time);
        const o = document.createElement('canvas'); o.width = c.width; o.height = c.height;
        renderScene(o.getContext('2d'), time, k, { dx: -(b.x - b.ex) * k, dy: -(b.y - b.ey) * k, transparent: true });
        g.drawImage(o, 0, 0);
      } finally { S.layers.forEach((X, i) => { if (was[i] === undefined) delete X.hidden; else X.hidden = was[i]; }); refresh(true, false); }
    } else {
      await Fonts.ready?.(S.layers); if (typeof seekVideos === 'function') await seekVideos(time);
      c = document.createElement('canvas'); c.width = Math.round(S.w * k); c.height = Math.round(S.h * k);
      const g = c.getContext('2d'); g.fillStyle = '#ffffff'; g.fillRect(0, 0, c.width, c.height);
      renderScene(g, time, k, { frame: true }); if (typeof exporting !== 'undefined') exporting = false;
      w = S.w; h = S.h; name = projectName || 'Riptide';
    }
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, rgb = new Uint8Array(c.width * c.height * 3);
    for (let i = 0, j = 0; i < d.length; i += 4, j += 3) { rgb[j] = d[i]; rgb[j + 1] = d[i + 1]; rgb[j + 2] = d[i + 2]; }
    return { name, w, h, pw: c.width, ph: c.height, data: await deflate(rgb) };
  }
  // the file: catalog, pages, a picture and a drawing per page, bookmarks with each page's name, and the cross-reference
  function write(pages, title) {
    const parts = [], offs = []; let len = 0;
    const put = x => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); len += b.length; };
    const obj = (n, body, stream) => { offs[n] = len; put(`${n} 0 obj\n`); put(body); if (stream) { put('\nstream\n'); put(stream); put('\nendstream'); } put('\nendobj\n'); };
    const n = pages.length, pageObj = i => 5 + i * 3, total = 4 + n * 3, outl = total + 1, firstMark = total + 2, lastObj = firstMark + n - 1;
    put('%PDF-1.7\n'); put(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));
    obj(1, `<< /Type /Catalog /Pages 2 0 R /Outlines ${outl} 0 R /PageMode ${n > 1 ? '/UseOutlines' : '/UseNone'} >>`);
    obj(2, `<< /Type /Pages /Kids [${pages.map((_, i) => `${pageObj(i)} 0 R`).join(' ')}] /Count ${n} >>`);
    const now = new Date(), pad = v => String(v).padStart(2, '0');
    obj(3, `<< /Title ${hexText(title)} /Producer ${hexText('Riptide')} /CreationDate (D:${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}Z) >>`);
    obj(4, '<< >>');
    pages.forEach((p, i) => {
      const P = pageObj(i), W = +p.w.toFixed(3), H = +p.h.toFixed(3);
      obj(P, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /Im0 ${P + 2} 0 R >> >> /Contents ${P + 1} 0 R >>`);
      const draw = enc.encode(`q ${W} 0 0 ${H} 0 0 cm /Im0 Do Q`);
      obj(P + 1, `<< /Length ${draw.length} >>`, draw);
      obj(P + 2, `<< /Type /XObject /Subtype /Image /Width ${p.pw} /Height ${p.ph} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /Length ${p.data.length} >>`, p.data);
    });
    obj(outl, `<< /Type /Outlines /First ${firstMark} 0 R /Last ${lastObj} 0 R /Count ${n} >>`);
    pages.forEach((p, i) => obj(firstMark + i, `<< /Title ${hexText(p.name)} /Parent ${outl} 0 R /Dest [${pageObj(i)} 0 R /Fit]${i ? ` /Prev ${firstMark + i - 1} 0 R` : ''}${i < n - 1 ? ` /Next ${firstMark + i + 1} 0 R` : ''} >>`));
    const xref = len, count = lastObj + 1;
    put(`xref\n0 ${count}\n0000000000 65535 f \n`);
    for (let i = 1; i < count; i++) put(`${String(offs[i]).padStart(10, '0')} 00000 n \n`);
    put(`trailer\n<< /Size ${count} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
    const out = new Uint8Array(len); let o = 0; for (const b of parts) { out.set(b, o); o += b.length; }
    return out;
  }
  async function make(k = 2) {
    const fs = frames(), pages = [];
    if (fs.length) { for (const F of fs) { const p = await pageOf(F, k); if (p) pages.push(p); } }
    else pages.push(await pageOf(null, k));
    if (!pages.length) throw new Error('Nothing to print: the frames draw nothing at this moment');
    return { bytes: write(pages, projectName || 'Riptide'), pages: pages.map(p => ({ name: p.name, width: Math.round(p.w), height: Math.round(p.h), pixels: [p.pw, p.ph] })) };
  }
  async function exportNow(k) {
    status('Making the PDF…');
    try {
      const r = await make(k), blob = new Blob([r.bytes], { type: 'application/pdf' });
      const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: clean(projectName) + '.pdf' });
      a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      status(`Saved ${a.download}: ${r.pages.length} page${r.pages.length > 1 ? 's' : ''}${r.pages.length > 1 ? '' : `, ${r.pages[0].width}×${r.pages[0].height}`}`);
      return r;
    } catch (e) { status(e.message || String(e)); }
  }
  for (const k of [1, 2, 3]) COMMANDS.push({ group: 'File', label: `Export frames as PDF at ${k}×${k === 2 ? ' (sharp on screens and in print)' : ''}`, keys: [], run: () => exportNow(k) });
  const b64 = bytes => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s); };
  LIVE.ops.export_pdf = async a => {
    const k = Math.max(.5, Math.min(4, +a?.scale || 2));
    if (a?.frames?.length) setSelection(a.frames.map(x => { const L = S.layers.find(l => l.id === +x) || S.layers.find(l => l.name === String(x)); if (!L) throw new Error(`No frame ${JSON.stringify(x)}`); return L.id; }));
    const was = time; if (a?.time != null) time = beatTime(a.time);
    try { const r = await make(k); return { ok: true, pdf: b64(r.bytes), bytes: r.bytes.length, pages: r.pages, note: 'Each page is a picture of its frame, so its text cannot be picked out or searched' }; }
    finally { time = was; }
  };
  return { make, exportNow, write, frames };
})();
