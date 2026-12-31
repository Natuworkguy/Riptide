// Booklets: the frames printed as a folded booklet, as a layout app's print booklet does. Export as a booklet (File)
// lays the pages two to a side of a sheet in the order a printer needs, so the sheets printed on both sides, stacked,
// folded down the middle and stapled read 1, 2, 3 in order: eight pages go out as 8 and 1, 2 and 7, 6 and 3, 4 and 5.
// Pages are added blank at the end to make a multiple of four. Each side has crop marks round it and a fold mark at
// the top and bottom of its middle, at 300 dots an inch, in the printer's inks when print colours are set up; the
// words stay searchable. Creep (pulling the inner sheets' pages in towards the fold, since they stick out furthest
// once folded and lose the most when it is trimmed) is set in millimetres for the innermost sheet and less for each
// sheet further out. Two up (side by side, in reading order, for a screen)
// lays them as spreads instead. Agents use export_booklet.
const Booklet = (() => {
  // the order the pages go on the sides of the sheets: [left, right] page numbers from 1, 0 for a blank
  function order(n, kind = 'saddle') {
    const m = Math.max(4, Math.ceil(n / 4) * 4), out = [], pg = i => (i <= n ? i : 0);
    if (kind === 'spreads') { out.push([0, pg(1)]); for (let i = 2; i <= n; i += 2) out.push([pg(i), pg(i + 1)]); return out; }
    for (let i = 0; i < m / 2; i++) out.push(i % 2 === 0 ? [pg(m - i), pg(i + 1)] : [pg(i + 1), pg(m - i)]);
    return out;
  }
  async function inflate(bytes) { const s = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate')); return new Uint8Array(await new Response(s).arrayBuffer()); }
  async function deflate(bytes) { const s = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate')); return new Uint8Array(await new Response(s).arrayBuffer()); }

  async function make(o = {}) {
    const kind = o.kind === 'spreads' ? 'spreads' : 'saddle', dpi = Math.max(72, Math.min(600, +o.dpi || 300)), k = dpi / 72;
    const pages = await Pdf.build(k, null); if (!pages.length) throw new Error('No frames to make a booklet of');
    // every page the size of the largest, smaller ones in its middle
    const W = Math.max(...pages.map(p => p.w)), H = Math.max(...pages.map(p => p.h)), PW = Math.max(...pages.map(p => p.pw)), PH = Math.max(...pages.map(p => p.ph));
    const raw = await Promise.all(pages.map(p => inflate(p.data)));
    const sides = order(pages.length, kind), sheets = Math.ceil(sides.length / 2), creep = kind === 'saddle' ? Math.max(0, Math.min(5, +o.creep_mm || 0)) * 72 / 25.4 : 0;
    const out = [];
    for (let s = 0; s < sides.length; s++) {
      const [a, b] = sides[s], rgb = new Uint8Array(PW * 2 * PH * 3).fill(255);
      // creep: the innermost sheet's pages pulled in towards the fold the most, none on the outermost
      const sheet = Math.floor(s / 2), push = sheets > 1 ? creep * sheet / (sheets - 1) : 0, pushPx = Math.round(push * k);
      const words = [], links = [];
      [a, b].forEach((num, side) => {
        if (!num) return; const p = pages[num - 1], src = raw[num - 1];
        const ox = side * PW + Math.round((PW - p.pw) / 2) + (side ? -pushPx : pushPx), oy = Math.round((PH - p.ph) / 2);
        // row by row, kept to its own half of the side
        const x0 = Math.max(ox, side * PW), x1 = Math.min(ox + p.pw, (side + 1) * PW);
        if (x1 > x0) for (let y = 0; y < p.ph; y++) { const ty = oy + y; if (ty < 0 || ty >= PH) continue;
          rgb.set(src.subarray((y * p.pw + x0 - ox) * 3, (y * p.pw + x1 - ox) * 3), (ty * PW * 2 + x0) * 3); }
        raw[num - 1] = null;
        const dx = side * W + (W - p.w) / 2 + (side ? -push : push), dy = (H - p.h) / 2;
        for (const q of p.words || []) words.push({ ...q, r: [q.r[0] + dx, q.r[1] + dy, q.r[2] + dx, q.r[3] + dy] });
        for (const q of p.links || []) if (q.url) links.push({ ...q, r: [q.r[0] + dx, q.r[1] + dy, q.r[2] + dx, q.r[3] + dy] });
      });
      const name = kind === 'spreads' ? ([a, b].filter(Boolean).length > 1 ? `Pages ${a} and ${b}` : `Page ${a || b}`) : `Sheet ${sheet + 1} ${s % 2 ? 'back' : 'front'}: ${a || 'blank'} and ${b || 'blank'}`;
      out.push({ name, w: W * 2, h: H, bleed: 0, pw: PW * 2, ph: PH, data: await deflate(rgb), fid: null, words, links, fields: [], marks: kind === 'saddle' && o.marks !== false, fold: kind === 'saddle' && o.marks !== false });
    }
    if (o.cmyk !== false && kind === 'saddle' && typeof PrintColour !== 'undefined' && PrintColour.intentFor()) await PrintColour.pagesToInks(out);
    return { bytes: Pdf.write(out, `${projectName || 'Riptide'} booklet`), sides: out.map(p => p.name), pages: pages.length, blanks: sides.flat().filter(x => !x).length, size: [Math.round(W * 2), Math.round(H)] };
  }
  async function exportNow(o) {
    status('Making the booklet…');
    try {
      const r = await make(o), a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([r.bytes], { type: 'application/pdf' })), download: `${(projectName || 'Riptide').replace(/[\\/:*?"<>|]+/g, '')} booklet.pdf` });
      a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      status(`Saved ${a.download}: ${r.pages} pages on ${r.sides.length} sides${r.blanks ? `, ${r.blanks} left blank to make a multiple of four` : ''}`); return r;
    } catch (e) { status(e.message || String(e)); }
  }
  COMMANDS.push({ group: 'File', label: 'Export as a booklet (pages in printing order, two to a side)…', keys: [], run: async () => {
    const v = await UI.prompt('Creep for the innermost sheet, in millimetres (0 for a thin booklet; about 0.1 for each sheet of thick paper)', '0', 'Export'); if (v == null) return;
    const mm = parseFloat(v); if (!(mm >= 0 && mm <= 5)) return status('Give a creep from 0 to 5 mm');
    return exportNow({ creep_mm: mm });
  } });
  COMMANDS.push({ group: 'File', label: 'Export as two-page spreads (PDF)', keys: [], run: () => exportNow({ kind: 'spreads', dpi: 150 }) });
  LIVE.ops.export_booklet = async a => {
    if (a?.kind != null && !['saddle', 'spreads'].includes(a.kind)) throw new Error('kind is saddle (a folded booklet) or spreads');
    if (a?.creep_mm != null && !(+a.creep_mm >= 0 && +a.creep_mm <= 5)) throw new Error('creep_mm is 0 to 5');
    const r = await make({ kind: a?.kind, dpi: a?.dpi, creep_mm: a?.creep_mm, marks: a?.crop_marks, cmyk: a?.cmyk });
    return { ok: true, pdf: Pdf.b64(r.bytes), bytes: r.bytes.length, pages: r.pages, blanks: r.blanks, sides: r.sides, size_points: r.size };
  };
  return { order, make, exportNow };
})();
