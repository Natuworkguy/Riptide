// ---------- Export as PDF ----------
// Every frame in the project (or the frames picked) as a page of one PDF, in the order they are on the canvas (left
// to right, then top to bottom), each page the frame's size (a pixel to a point) with a picture of it at 1, 2 or 3
// times its size inside, kept losslessly. With no frames, one page of the whole composition at the playhead. Each
// page is named after its frame in the file's bookmarks, so a deck of screens opens with its pages listed. The pages
// are pictures, with their words laid over them unseen, where they are drawn, so a reader finds, picks and copies
// them. Links work: a layer that opens a link or goes to another screen when tapped (as in a prototype), every web
// and mail address in the text, and each line of a table of contents, which goes to its heading's page. Agents use
// export_pdf.
// For print, Export for print adds a bleed round each page (what reaches past a frame's edge prints there, and the
// frame's fill carries on into it), crop marks outside it in registration colour, and the trim and bleed boxes a
// print shop's software reads, at 300 dots an inch.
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
  // ----- links and words over a page, in points from its top left -----
  const URLS = /(?:https?:\/\/|www\.)[^\s<>"'()]+[^\s<>"'().,;:!?]|[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
  const linkOf = u => /^www\./i.test(u) ? 'https://' + u : /@/.test(u) && !/^\w+:/.test(u) ? 'mailto:' + u : u;
  const okLink = u => /^(https?:\/\/|mailto:)[^\s]+$/i.test(String(u || '').trim());
  function extras(src, ox, oy, w, h) {
    const t = time, links = [], words = [], inPage = new Set();
    if (src) { const take = G => { for (const K of S.layers) if (K.parent === G.id) { inPage.add(K.id); if (K.type === 'group') take(K); } }; take(src); }
    const on = L => (src ? inPage.has(L.id) : true) && !L.hidden && visibleAt(L, t);
    const clip = ([l, tp, r, b]) => { const R = [Math.max(0, l - ox), Math.max(0, tp - oy), Math.min(w, r - ox), Math.min(h, b - oy)]; return R[2] > R[0] + .5 && R[3] > R[1] + .5 ? R : null; };
    const toCanvas = (L, o, u, v) => { const a = (o.rotation || 0) * Math.PI / 180, sx = o.scale * o.sx, sy = o.scale * o.sy, G = groupOf(L), x = o.x + u * sx * Math.cos(a) - v * sy * Math.sin(a), y = o.y + u * sx * Math.sin(a) + v * sy * Math.cos(a); return G ? toGroup(G, t, x, y) : [x, y]; };
    const area = pts => [Math.min(...pts.map(q => q[0])), Math.min(...pts.map(q => q[1])), Math.max(...pts.map(q => q[0])), Math.max(...pts.map(q => q[1]))];
    const tocPages = typeof Fields !== 'undefined' ? Fields.frames() : [];
    // form fields a reader can fill in (window.PDF_FORM, pdfform.js), each where its layer is
    const fields = window.PDF_FORM ? window.PDF_FORM.gather({ on, clip, area, t }) : [];
    for (const L of S.layers) {
      if (!on(L) || L.type === 'camera' || (L.type === 'group' && L.p.frame)) continue;
      // tapped, as in a prototype: a link, or another screen
      for (const it of L.proto || []) if (it.on === 'tap' && (it.act === 'link' && okLink(it.url) || it.act === 'go' && it.to != null)) {
        const b = box(L, t), G = groupOf(L), R = clip(area([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => { const x = b.x + u * b.ex, y = b.y + v * b.ey; return G ? toGroup(G, t, x, y) : [x, y]; })));
        if (R) links.push(it.act === 'link' ? { r: R, url: it.url.trim() } : { r: R, frame: it.to }); break;
      }
      if (L.type !== 'text' || typeof TextCaret === 'undefined' || window.PDF_FORM?.hides(L)) continue;
      const lay = TextCaret.layout(L, t); if (!lay) continue;
      const o = lay.o, typed = String(o.text), rot = Math.abs(o.rotation || 0) < .5 && !(groupOf(L) && Math.abs(state(groupOf(L), t).rotation || 0) >= .5), toc = /\{contents\}/i.test(String(L.p.text || ''));
      for (const ln of lay.lines) {
        const str = typed.slice(ln.a, ln.b); if (!str.trim()) continue;
        const span = (i, j) => clip(area([toCanvas(L, o, ln.xs[i], ln.y - ln.h / 2), toCanvas(L, o, ln.xs[j], ln.y - ln.h / 2), toCanvas(L, o, ln.xs[j], ln.y + ln.h / 2), toCanvas(L, o, ln.xs[i], ln.y + ln.h / 2)]));
        // the words, unseen, each where it is drawn: on lines that sit level (turned text keeps only its links)
        const lead = str.length - str.trimStart().length, tail = str.trimEnd().length, R = span(lead, tail), sz = Math.abs(+o.size * o.scale * o.sy) || 12;
        if (R && rot) for (const m of str.matchAll(/\S+/g)) { const r = span(m.index, m.index + m[0].length); if (r) words.push({ r, text: m[0], size: sz }); }
        for (const m of str.matchAll(URLS)) { const r = span(m.index, m.index + m[0].length), u = linkOf(m[0]); if (r && okLink(u)) links.push({ r, url: u }); }
        if (toc) { const m = /\t\s*(\d+)\s*$/.exec(str), F = m && tocPages[+m[1] - 1]; if (F && R) links.push({ r: R, frame: F.id }); }
      }
    }
    return { links, words, fields };
  }
  async function pageOf(src, k, bleed = 0) {
    let c, w, h, name, B = null;
    if (src) {
      // the frame alone, wherever it is on the canvas: everything else hidden while it is drawn
      const keep = new Set([src.id]), take = G => { for (const K of S.layers) if (K.parent === G.id) { keep.add(K.id); if (K.type === 'group') take(K); } };
      take(src); for (let G = groupOf(src); G; G = groupOf(G)) keep.add(G.id);
      const was = S.layers.map(X => X.hidden), b = canvasBox(src);
      w = b.ex * 2; h = b.ey * 2; name = src.name;
      c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
      const g = c.getContext('2d'); g.fillStyle = '#ffffff'; g.fillRect(0, 0, c.width, c.height);
      try {
        S.layers.forEach(X => { if (!keep.has(X.id) || window.PDF_FORM?.hides(X)) X.hidden = true; });
        await Fonts.ready?.(S.layers); if (typeof seekVideos === 'function') await seekVideos(time);
        const o = document.createElement('canvas'); o.width = c.width; o.height = c.height;
        renderScene(o.getContext('2d'), time, k, { dx: -(b.x - b.ex) * k, dy: -(b.y - b.ey) * k, transparent: true });
        g.drawImage(o, 0, 0);
        // the bleed: the frame's fill carried on past its edge, what reaches past the edge drawn unclipped, and the
        // page itself, exactly as above, over the middle
        if (bleed > 0) {
          const e = Math.round(bleed * k); B = document.createElement('canvas'); B.width = c.width + 2 * e; B.height = c.height + 2 * e;
          const bg = B.getContext('2d'); bg.fillStyle = '#ffffff'; bg.fillRect(0, 0, B.width, B.height);
          const fo = state(src, time); if (src.p.frame && isColor(fo.ffill)) { bg.save(); bg.globalAlpha = fillAlpha(fo) * Math.max(0, Math.min(1, fo.opacity ?? 1)); bg.fillStyle = resolveColor(fo.ffill); bg.fillRect(0, 0, B.width, B.height); bg.restore(); }
          const clipWas = src.p.clip; src.p.clip = false;
          try { const u = document.createElement('canvas'); u.width = B.width; u.height = B.height;
            renderScene(u.getContext('2d'), time, k, { dx: -(b.x - b.ex) * k + e, dy: -(b.y - b.ey) * k + e, transparent: true }); bg.drawImage(u, 0, 0); }
          finally { if (clipWas === undefined) delete src.p.clip; else src.p.clip = clipWas; }
          bg.drawImage(c, e, e);
        }
      } finally { S.layers.forEach((X, i) => { if (was[i] === undefined) delete X.hidden; else X.hidden = was[i]; }); refresh(true, false); }
    } else {
      const was = S.layers.map(X => X.hidden); S.layers.forEach(X => { if (window.PDF_FORM?.hides(X)) X.hidden = true; });
      try {
      await Fonts.ready?.(S.layers); if (typeof seekVideos === 'function') await seekVideos(time);
      c = document.createElement('canvas'); c.width = Math.round(S.w * k); c.height = Math.round(S.h * k);
      const g = c.getContext('2d'); g.fillStyle = '#ffffff'; g.fillRect(0, 0, c.width, c.height);
      renderScene(g, time, k, { frame: true }); if (typeof exporting !== 'undefined') exporting = false;
      w = S.w; h = S.h; name = projectName || 'Riptide';
      // the bleed of the whole composition: the background, and whatever reaches past its edge
      if (bleed > 0) {
        const e = Math.round(bleed * k); B = document.createElement('canvas'); B.width = c.width + 2 * e; B.height = c.height + 2 * e;
        const bg = B.getContext('2d'); bg.fillStyle = resolveColor(S.bg) || '#ffffff'; bg.fillRect(0, 0, B.width, B.height);
        const u = document.createElement('canvas'); u.width = B.width; u.height = B.height;
        renderScene(u.getContext('2d'), time, k, { dx: e, dy: e, transparent: true }); if (typeof exporting !== 'undefined') exporting = false;
        bg.drawImage(u, 0, 0); bg.drawImage(c, e, e);
      }
      } finally { S.layers.forEach((X, i) => { if (was[i] === undefined) delete X.hidden; else X.hidden = was[i]; }); }
    }
    if (B) c = B;
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, rgb = new Uint8Array(c.width * c.height * 3);
    for (let i = 0, j = 0; i < d.length; i += 4, j += 3) { rgb[j] = d[i]; rgb[j + 1] = d[i + 1]; rgb[j + 2] = d[i + 2]; }
    let X = { links: [], words: [], fields: [] }; try { const b = src ? canvasBox(src) : null; X = extras(src, b ? b.x - b.ex : 0, b ? b.y - b.ey : 0, w, h); } catch (e) { console.warn('PDF links and words', e); }
    return { name, w, h, bleed: B ? bleed : 0, pw: c.width, ph: c.height, data: await deflate(rgb), fid: src?.id ?? null, ...X };
  }
  // the file: catalog, pages, a picture and a drawing per page, bookmarks with each page's name, and the cross-reference
  // crop marks: a quarter point thick, 18 points long, starting 3 points past the bleed, in every plate (registration)
  const MARK = { len: 18, gap: 3, w: .25 };
  const slugOf = p => p.marks ? p.bleed + MARK.gap + MARK.len + 3 : p.bleed;
  function marksOf(p, m) {
    const x0 = m, y0 = m, x1 = m + p.w, y1 = m + p.h, a = p.bleed + MARK.gap, b = a + MARK.len, f = v => +v.toFixed(3), L = [];
    for (const [x, y, sx, sy] of [[x0, y0, -1, -1], [x1, y0, 1, -1], [x0, y1, -1, 1], [x1, y1, 1, 1]]) {
      L.push(`${f(x + sx * a)} ${f(y)} m ${f(x + sx * b)} ${f(y)} l S`);      // across, on the trim line
      L.push(`${f(x)} ${f(y + sy * a)} m ${f(x)} ${f(y + sy * b)} l S`);      // up or down, on the trim line
    }
    // a booklet's spread: a short dashed line at the top and bottom where it folds
    if (p.fold) { const fx = f(x0 + p.w / 2); L.push(`[2 2] 0 d ${fx} ${f(y0 - a)} m ${fx} ${f(y0 - b)} l S ${fx} ${f(y1 + a)} m ${fx} ${f(y1 + b)} l S [] 0 d`); }
    return `q /CS0 CS 1 SCN ${MARK.w} w 0 J ${L.join(' ')} Q`;
  }
  function write(pages, title) {
    const parts = [], offs = []; let len = 0;
    const put = x => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); len += b.length; };
    const obj = (n, body, stream) => { offs[n] = len; put(`${n} 0 obj\n`); put(body); if (stream) { put('\nstream\n'); put(stream); put('\nendstream'); } put('\nendobj\n'); };
    const n = pages.length, pageObj = i => 5 + i * 3, total = 4 + n * 3, outl = total + 1, firstMark = total + 2, lastObj = firstMark + n - 1;
    // after the bookmarks: one font for the unseen words (its letters are their Unicode numbers, each half a size
    // wide and stretched to the line), then each page's links
    const anyWords = pages.some(p => p.words?.length), F0 = lastObj + 1, F1 = F0 + 1, F2 = F0 + 2, firstAnnot = anyWords ? F0 + 3 : F0;
    const annots = []; let an = firstAnnot; pages.forEach(p => { annots.push((p.links || []).map(() => an++)); });
    const endObj = an - 1, pageOfFrame = id => pages.findIndex(p => p.fid != null && p.fid === id);
    // pages in inks made for a printer's profile carry it, so the print shop knows what they were made for
    const rectOf = (p, r) => { const f = v => +v.toFixed(3), m = slugOf(p); return [f(m + r[0]), f(m + p.h - r[3]), f(m + r[2]), f(m + p.h - r[1])]; };
    const FORM = window.PDF_FORM && pages.some(p => p.fields?.length) ? window.PDF_FORM.plan(pages, endObj + 1, pageObj, rectOf) : null, formEnd = FORM ? FORM.next - 1 : endObj;
    const OI = pages.some(p => p.cmyk) && typeof PrintColour !== 'undefined' ? PrintColour.intentFor() : null, oiObj = OI ? formEnd + 1 : 0;
    put('%PDF-1.7\n'); put(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));
    obj(1, `<< /Type /Catalog /Pages 2 0 R /Outlines ${outl} 0 R /PageMode ${n > 1 ? '/UseOutlines' : '/UseNone'}${FORM ? ' ' + FORM.acroForm : ''}${OI ? ` /OutputIntents [<< /Type /OutputIntent /S /GTS_PDFX /OutputConditionIdentifier (Custom) /Info ${hexText(OI.name)} /DestOutputProfile ${oiObj} 0 R >>]` : ''} >>`);
    obj(2, `<< /Type /Pages /Kids [${pages.map((_, i) => `${pageObj(i)} 0 R`).join(' ')}] /Count ${n} >>`);
    const now = new Date(), pad = v => String(v).padStart(2, '0');
    obj(3, `<< /Title ${hexText(title)} /Producer ${hexText('Riptide')} /CreationDate (D:${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}Z) >>`);
    obj(4, '<< >>');
    pages.forEach((p, i) => {
      const P = pageObj(i), f = v => +v.toFixed(3), m = slugOf(p), W = f(p.w + 2 * m), H = f(p.h + 2 * m), bl = p.bleed || 0;
      // for print: the trim box is the page as cut, the bleed box what is printed past it, the media box the sheet with its marks
      const boxes = bl > 0 || p.marks ? ` /TrimBox [${f(m)} ${f(m)} ${f(m + p.w)} ${f(m + p.h)}] /BleedBox [${f(m - bl)} ${f(m - bl)} ${f(m + p.w + bl)} ${f(m + p.h + bl)}]` : '';
      const cs = p.marks ? ' /ColorSpace << /CS0 [/Separation /All /DeviceCMYK << /FunctionType 2 /Domain [0 1] /C0 [0 0 0 0] /C1 [1 1 1 1] /N 1 >>] >>' : '';
      const fonts = p.words?.length ? ` /Font << /F0 ${F0} 0 R >>` : '', links = [...annots[i], ...(FORM?.widgets[i] || [])], ann = links.length ? ` /Annots [${links.map(a => `${a} 0 R`).join(' ')}]` : '';
      obj(P, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}]${boxes} /Resources << /XObject << /Im0 ${P + 2} 0 R >>${cs}${fonts} >> /Contents ${P + 1} 0 R${ann} >>`);
      // the words: invisible (3 Tr), each line stretched (Tz) to the width it is drawn at, its baseline a fifth up its box
      const said = (p.words || []).map(q => { const cps = Array.from(q.text).map(ch => ch.codePointAt(0)).filter(c => c > 0 && c < 0xffff); if (!cps.length) return '';
        const sz = Math.max(1, Math.min(q.r[3] - q.r[1], q.size)), wd = q.r[2] - q.r[0], tz = wd / (cps.length * .5 * sz) * 100;
        return `/F0 ${f(sz)} Tf ${f(Math.max(1, Math.min(10000, tz)))} Tz 1 0 0 1 ${f(m + q.r[0])} ${f(m + p.h - q.r[3] + (q.r[3] - q.r[1]) * .2)} Tm <${cps.map(c => c.toString(16).padStart(4, '0')).join('')}> Tj`; }).filter(Boolean);
      const draw = enc.encode(`q ${f(p.w + 2 * bl)} 0 0 ${f(p.h + 2 * bl)} ${f(m - bl)} ${f(m - bl)} cm /Im0 Do Q` + (p.marks ? ' ' + marksOf(p, m) : '') + (said.length ? ` BT 3 Tr ${said.join(' ')} ET` : ''));
      obj(P + 1, `<< /Length ${draw.length} >>`, draw);
      obj(P + 2, `<< /Type /XObject /Subtype /Image /Width ${p.pw} /Height ${p.ph} /ColorSpace ${p.cmyk ? '/DeviceCMYK' : '/DeviceRGB'} /BitsPerComponent 8 /Filter /FlateDecode /Length ${p.data.length} >>`, p.data);
    });
    obj(outl, `<< /Type /Outlines /First ${firstMark} 0 R /Last ${lastObj} 0 R /Count ${n} >>`);
    pages.forEach((p, i) => obj(firstMark + i, `<< /Title ${hexText(p.name)} /Parent ${outl} 0 R /Dest [${pageObj(i)} 0 R /Fit]${i ? ` /Prev ${firstMark + i - 1} 0 R` : ''}${i < n - 1 ? ` /Next ${firstMark + i + 1} 0 R` : ''} >>`));
    if (anyWords) {
      obj(F0, `<< /Type /Font /Subtype /Type0 /BaseFont /RiptideWords /Encoding /Identity-H /DescendantFonts [${F1} 0 R] /ToUnicode ${F2} 0 R >>`);
      obj(F1, `<< /Type /Font /Subtype /CIDFontType2 /BaseFont /RiptideWords /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor << /Type /FontDescriptor /FontName /RiptideWords /Flags 4 /FontBBox [0 -200 500 800] /ItalicAngle 0 /Ascent 800 /Descent -200 /CapHeight 700 /StemV 80 >> /DW 500 /CIDToGIDMap /Identity >>`);
      const cmap = enc.encode('/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def /CMapName /Adobe-Identity-UCS def /CMapType 2 def 1 begincodespacerange <0000> <FFFF> endcodespacerange 1 beginbfrange <0000> <FFFF> <0000> endbfrange endcmap CMapName currentdict /CMap defineresource pop end end');
      obj(F2, `<< /Length ${cmap.length} >>`, cmap);
    }
    // the links: a web or mail address, or another page of this file (a frame left out of the file links nowhere)
    pages.forEach((p, i) => (p.links || []).forEach((q, j) => { const f = v => +v.toFixed(3), m = slugOf(p), r = `[${f(m + q.r[0])} ${f(m + p.h - q.r[3])} ${f(m + q.r[2])} ${f(m + p.h - q.r[1])}]`;
      const to = q.url ? `/A << /S /URI /URI ${'(' + q.url.replace(/[\\()]/g, ch => '\\' + ch) + ')'} >>` : pageOfFrame(q.frame) >= 0 ? `/Dest [${pageObj(pageOfFrame(q.frame))} 0 R /Fit]` : '';
      obj(annots[i][j], `<< /Type /Annot /Subtype /Link /Rect ${r} /Border [0 0 0] /F 4 ${to} >>`); }));
    if (FORM) for (const q of FORM.objs) obj(q.n, q.body, q.stream);
    if (OI) obj(oiObj, `<< /N 4 /Length ${OI.bytes.length} >>`, OI.bytes);
    const xref = len, count = (oiObj || formEnd) + 1;
    put(`xref\n0 ${count}\n0000000000 65535 f \n`);
    for (let i = 1; i < count; i++) put(`${String(offs[i]).padStart(10, '0')} 00000 n \n`);
    put(`trailer\n<< /Size ${count} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
    const out = new Uint8Array(len); let o = 0; for (const b of parts) { out.set(b, o); o += b.length; }
    return out;
  }
  // print: bleed in millimetres (a point is 1/72 inch), crop marks, and the scale that gives the dots per inch asked for
  // the pages, each a picture with its words, links and fields, before they are written into a file
  async function build(k = 2, print = null) {
    const fs = frames(), pages = [], bleed = print ? Math.max(0, Math.min(20, +print.bleed || 0)) * 72 / 25.4 : 0;
    if (print?.dpi) k = Math.max(.5, Math.min(8, +print.dpi / 72));
    if (fs.length) { for (const F of fs) { const p = await pageOf(F, k, bleed); if (p) pages.push(p); } }
    else pages.push(await pageOf(null, k, bleed));
    if (print) pages.forEach(p => { p.marks = print.marks !== false; });
    // in the printer's inks (printcolour.js): each page's picture as CMYK
    if (print?.cmyk && typeof PrintColour !== 'undefined') await PrintColour.pagesToInks(pages);
    if (!pages.length) throw new Error('Nothing to print: the frames draw nothing at this moment');
    return pages;
  }
  async function make(k = 2, print = null) {
    const pages = await build(k, print);
    return { bytes: write(pages, projectName || 'Riptide'), pages: pages.map(p => ({ name: p.name, width: Math.round(p.w), height: Math.round(p.h), pixels: [p.pw, p.ph], links: (p.links || []).length, words: (p.words || []).length, fields: (p.fields || []).length, ...(print ? { bleed_pt: +p.bleed.toFixed(2), marks: !!p.marks } : {}) })) };
  }
  async function exportNow(k, print = null) {
    status(print ? 'Making the PDF for print…' : 'Making the PDF…');
    try {
      const r = await make(k, print), blob = new Blob([r.bytes], { type: 'application/pdf' });
      const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: clean(projectName) + '.pdf' });
      a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      status(`Saved ${a.download}: ${r.pages.length} page${r.pages.length > 1 ? 's' : ''}${r.pages.length > 1 ? '' : `, ${r.pages[0].width}×${r.pages[0].height}`}`);
      return r;
    } catch (e) { status(e.message || String(e)); }
  }
  for (const k of [1, 2, 3]) COMMANDS.push({ group: 'File', label: `Export frames as PDF at ${k}×${k === 2 ? ' (sharp on screens and in print)' : ''}`, keys: [], run: () => exportNow(k) });
  COMMANDS.push({ group: 'File', label: 'Export for print (PDF with bleed and crop marks, 300 dpi)…', keys: [], run: async () => {
    const v = await UI.prompt('Bleed round each page, in millimetres (3 is usual; 0 for none)', '3', 'Export'); if (v == null) return;
    const mm = parseFloat(v); if (!(mm >= 0 && mm <= 20)) return status('Give a bleed from 0 to 20 mm');
    return exportNow(1, { bleed: mm, marks: true, dpi: 300 });
  } });
  const b64 = bytes => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s); };
  LIVE.ops.export_pdf = async a => {
    const k = Math.max(.5, Math.min(4, +a?.scale || 2));
    if (a?.frames?.length) setSelection(a.frames.map(x => { const L = S.layers.find(l => l.id === +x) || S.layers.find(l => l.name === String(x)); if (!L) throw new Error(`No frame ${JSON.stringify(x)}`); return L.id; }));
    const print = a?.bleed_mm != null || a?.crop_marks || a?.dpi || a?.cmyk ? { bleed: +a.bleed_mm || 0, marks: !!a.crop_marks, dpi: +a.dpi || 0, cmyk: !!a.cmyk } : null;
    if (print && !(print.bleed >= 0 && print.bleed <= 20)) throw new Error('bleed_mm is 0 to 20');
    if (print?.dpi && !(print.dpi >= 36 && print.dpi <= 600)) throw new Error('dpi is 36 to 600');
    const was = time; if (a?.time != null) time = beatTime(a.time);
    try { const r = await make(k, print); return { ok: true, pdf: b64(r.bytes), bytes: r.bytes.length, pages: r.pages, note: 'Each page is a picture of its frame, with its words laid over it unseen (so they can be searched and copied) and its links live' }; }
    finally { time = was; }
  };
  return { make, build, exportNow, write, frames, b64 };
})();
