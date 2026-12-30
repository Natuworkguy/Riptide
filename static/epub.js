// ---------- E-books: the pages' words and pictures as a reflowable EPUB ----------
// File > Export as an e-book (EPUB)… writes the text of the pages as a book that any e-book reader flows to its own
// screen and type size: one chapter per page (a frame is a page) in reading order, headings as headings (texts in a
// style named Heading, Title, Chapter or Section, or with In contents on), so the reader's contents lists them,
// paragraphs with their styled words (bold, italic, underline, struck, raised and lowered, highlighted, coloured),
// lists as lists, tables as tables, footnotes as the reader's own pop-up notes, pictures and charts in place, and the
// first page as its cover. Tracked changes go in as they stand now (taken out words left out). Built to the EPUB 3
// standard and checked with its own checker. Agents use export_epub.
const Epub = (() => {
  const X = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const HEAD = /^(h(\d)|heading\s*(\d)?|title|chapter|section)\b/i;
  const levelOf = L => { const m = HEAD.exec(String(L.p.tstyle || '')); return m ? Math.max(1, Math.min(4, +(m[2] || m[3] || 1))) : 1; };
  const isHeading = L => L.type === 'text' && (L.p.toc === true || HEAD.test(String(L.p.tstyle || '')));
  const clean = s => String(s).replace(/\u00AD/g, '');
  const SKIP = /^\s*\{(contents|index|notes)\}\s*$/i;     // page-numbered lists: the reader's own contents takes their place

  // ----- the words of one stretch of a line, with their looks as the book's own marks -----
  function runs(text, a, b, item, ctx) {
    const segs = item.segments || [], fields = (item.fields || []).filter(f => f.b > a && f.a < b), del = (item.changes || []).filter(c => c.k === 'del');
    const cuts = new Set([a, b]); for (const g of [...segs, ...fields, ...del]) for (const v of [g.a, g.b]) if (v > a && v < b) cuts.add(v);
    const xs = [...cuts].sort((p, q) => p - q); let out = '';
    const base = item.o;
    for (let i = 0; i + 1 < xs.length; i++) {
      const p = xs[i], q = xs[i + 1], piece = text.slice(p, q); if (!piece) continue;
      if (del.some(c => c.a <= p && c.b >= q)) continue;          // a tracked deletion: not in the book
      const fq = fields.find(f => f.a <= p && f.b >= q);
      if (fq?.kind === 'note' && fq.id) { const id = 'fn-' + fq.id.replace(/[^a-z0-9]/gi, '');
        if (!ctx.notes.some(n => n.id === id)) ctx.notes.push({ id, label: clean(piece).trim(), words: noteWords(fq.id) });
        out += `<a epub:type="noteref" role="doc-noteref" id="ref-${id}" href="#${id}"><sup>${X(clean(piece).trim())}</sup></a>`; continue; }
      const st = segs.find(g => g.a <= p && g.b >= q)?.st;
      let h = X(clean(piece)).replace(/\t/g, '\u2003');
      if (st) {
        const css = [];
        if (st.fill && st.fill !== base.fill) { const c = typeof resolveColor === 'function' ? resolveColor(st.fill) : st.fill; if (/^#[0-9a-f]{3,8}$/i.test(c || '')) css.push(`color:${c.slice(0, 7)}`); }
        if (+st.size > 0 && +base.size > 0 && Math.abs(st.size / base.size - 1) > .02) css.push(`font-size:${(st.size / base.size).toFixed(2)}em`);
        if (st.font && st.font !== base.font) css.push(`font-family:${fam(st.font)}`);
        if (css.length) h = `<span style="${X(css.join(';'))}">${h}</span>`;
        if (st.highlight) h = `<mark>${h}</mark>`;
        if (st.pos === 'sup') h = `<sup>${h}</sup>`; else if (st.pos === 'sub') h = `<sub>${h}</sub>`;
        if (st.strike) h = `<s>${h}</s>`;
        if (st.underline) h = `<u>${h}</u>`;
        if (st.italic && !base.italic) h = `<i>${h}</i>`;
        if ((+st.weight || 400) >= 600 && (+base.weight || 400) < 600) h = `<b>${h}</b>`;
      }
      out += h;
    }
    return out;
  }
  const noteWords = id => { const n = S.fnotes?.[id]; return typeof n === 'string' ? n : String(n?.text ?? n ?? ''); };
  const fam = f => `"${String(f).replace(/["\\]/g, '')}", ${/serif|garamond|times|georgia|baskerville|caslon|merriweather|playfair|lora/i.test(f) && !/sans/i.test(f) ? 'serif' : 'sans-serif'}`;
  // a paragraph's own look: its alignment, and the layer's bold or italic all through
  function pStyle(o) {
    const css = [], al = { center: 'center', right: 'right', justify: 'justify' }[o.align]; if (al) css.push(`text-align:${al}`);
    if ((+o.weight || 400) >= 600) css.push('font-weight:bold'); if (o.italic) css.push('font-style:italic');
    if (o.tcase === 'small') css.push('font-variant:small-caps');
    return css.length ? ` style="${css.join(';')}"` : '';
  }

  // ----- one page's items as a chapter -----
  function textHTML(item, ctx) {
    const { L, o } = item, text = item.text ?? '', lines = text.split('\n');
    if (SKIP.test(String(L.p.text ?? ''))) return '';
    let at = 0; const spans = lines.map(l => { const s = [at, at + l.length]; at += l.length + 1; return s; });
    if (isHeading(L)) {
      const n = levelOf(L), id = 'h' + (++ctx.h), body = spans.map(([a, b]) => runs(text, a, b, item, ctx)).filter(s => s.trim()).join('<br/>');
      if (!body) return '';
      ctx.heads.push({ id, level: n, words: clean(text).replace(/\s+/g, ' ').trim() });
      return `<h${n} id="${id}"${pStyle({ ...o, weight: 400, italic: false })}>${body}</h${n}>`;
    }
    // a list (lists.js): its marks are the reader's own, so the words come in without them
    if (typeof Lists !== 'undefined' && Lists.on(o)) {
      const ordered = /number|letter/.test(o.list), tag = ordered ? 'ol' : 'ul', type = o.list === 'letter' ? ' type="a"' : '';
      const li = spans.filter(([a, b]) => text.slice(a, b).trim()).map(([a, b]) => { const tab = text.indexOf('\t', a), from = tab >= 0 && tab < b ? tab + 1 : a; return `<li>${runs(text, from, b, item, ctx)}</li>`; });
      const start = ordered && +o.listStart > 1 ? ` start="${Math.round(+o.listStart)}"` : '';
      return li.length ? `<${tag}${type}${start}${pStyle(o)}>${li.join('')}</${tag}>` : '';
    }
    // a paragraph for each line, an empty line making room
    return spans.map(([a, b]) => { const h = runs(text, a, b, item, ctx); return h.trim() ? `<p${pStyle(o)}>${h}</p>` : ''; }).join('');
  }
  function tableHTML(L) {
    const o = state(L, time), R = Table.rows(o); if (!R.length) return '';
    const sp = Table.spans(R), head = Math.max(0, Math.min(R.length - 1, Math.round(+o.thead || 0))), byRow = R.map(() => []);
    for (const c of sp) byRow[c.r].push(c);
    const cell = (c, tag) => `<${tag}${c.cs > 1 ? ` colspan="${c.cs}"` : ''}${c.rs > 1 ? ` rowspan="${c.rs}"` : ''}>${String(c.text).split('\n').map(s => X(clean(s))).join('<br/>')}</${tag}>`;
    const rowsH = byRow.map((cs, r) => `<tr>${cs.map(c => cell(c, r < head ? 'th' : 'td')).join('')}</tr>`);
    return `<table>${head ? `<thead>${rowsH.slice(0, head).join('')}</thead>` : ''}<tbody>${rowsH.slice(head).join('')}</tbody></table>`;
  }
  // a layer drawn alone as a picture (charts, and pictures the book cannot carry as they are)
  async function drawn(L, k = 2, type = 'image/png') {
    const keep = new Set([L.id]); for (let G = groupOf(L); G; G = groupOf(G)) keep.add(G.id);
    if (L.type === 'group') { const take = G => { for (const K of S.layers) if (K.parent === G.id) { keep.add(K.id); if (K.type === 'group') take(K); } }; take(L); }
    const was = S.layers.map(X0 => X0.hidden), b = canvasBox(L);
    const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(b.ex * 2 * k)); c.height = Math.max(1, Math.round(b.ey * 2 * k));
    try { S.layers.forEach(X0 => { if (!keep.has(X0.id)) X0.hidden = true; });
      await Fonts.ready?.(S.layers);
      if (type === 'image/jpeg') { const g = c.getContext('2d'); g.fillStyle = '#ffffff'; g.fillRect(0, 0, c.width, c.height); const o = document.createElement('canvas'); o.width = c.width; o.height = c.height; renderScene(o.getContext('2d'), time, k, { dx: -(b.x - b.ex) * k, dy: -(b.y - b.ey) * k, transparent: true }); g.drawImage(o, 0, 0); }
      else renderScene(c.getContext('2d'), time, k, { dx: -(b.x - b.ex) * k, dy: -(b.y - b.ey) * k, transparent: true });
    } finally { S.layers.forEach((X0, i) => { X0.hidden = was[i]; }); render(); }
    const blob = await new Promise(r => c.toBlob(r, type, .9)); return { bytes: new Uint8Array(await blob.arrayBuffer()), type, w: c.width, h: c.height };
  }
  const MEDIA = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/svg+xml': 'svg' };
  async function pictureOf(L) {
    const A = S.assets?.[L.p.asset], src = A?.src, m = typeof src === 'string' && plainPicture(L) ? /^data:(image\/(?:png|jpeg|gif|webp|svg\+xml))[;,]/i.exec(src) : null;
    if (m) { const type = m[1].toLowerCase(); try { const bytes = new Uint8Array(await (await fetch(src)).arrayBuffer()); return { bytes, type }; } catch (e) { /* drawn instead */ } }
    return drawn(L);   // its own picture is in a kind books do not take, or has its look changed: as it is drawn
  }
  // only a picture with no look of its own goes in as its file (every look setting as it starts, its whole picture
  // showing); with a grade, a mask, rounded corners or a crop it goes in as drawn
  const GEOM = new Set(['x', 'y', 'w', 'h', 'rotation', 'scale', 'sx', 'sy', 'ax', 'ay', 'asset', 'fit', 'pinX', 'pinY', 'link']);
  const same = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);
  function plainPicture(L) {
    const o = state(L, time), A = S.assets?.[L.p.asset]; if (L.mask || o.cpin || L.p.pg) return false;
    if (A?.w > 0 && A?.h > 0 && Math.abs(Math.abs(o.w / o.h) / (A.w / A.h) - 1) > .01) return false;
    return (PROPS[L.type] || []).every(k => GEOM.has(k) || o[k] === undefined || DEFAULTS[k] === undefined || same(o[k], DEFAULTS[k]));
  }

  async function chapters(t = time) {
    const groups = Docx.reading(t), frames = S.layers.filter(L => L.type === 'group' && L.p.frame);
    const pageOfL = L => { let G = groupOf(L); while (G && !G.p.frame) G = groupOf(G); return G; };
    const top = L => { const o = state(L, t); return o.y - bounds(L, t).h / 2; };
    const pics = S.layers.filter(L => !L.hidden && (L.type === 'image' || L.type === 'chart') && visibleAt(L, t));
    const out = [];
    for (const g of groups) {
      const F = g.page != null ? frames.find(f => f.name === g.page && g.items.every(it => pageOfL(it.L) === f)) || frames.find(f => f.name === g.page) : null;
      const items = g.items.map(it => ({ ...it, top: top(it.L), left: state(it.L, t).x }));
      for (const P of pics.filter(P => (F ? pageOfL(P) === F : !pageOfL(P)))) items.push({ L: P, pic: true, top: top(P), left: state(P, t).x });
      items.sort((a, b) => Math.abs(a.top - b.top) > 4 ? a.top - b.top : a.left - b.left);
      out.push({ name: g.page, F, items });
    }
    // pages with pictures and no words
    for (const F of frames) if (!out.some(c => c.F === F)) { const ps = pics.filter(P => pageOfL(P) === F); if (ps.length) out.push({ name: F.name, F, items: ps.map(P => ({ L: P, pic: true, top: top(P), left: 0 })).sort((a, b) => a.top - b.top) }); }
    const fo = F => F ? frames.indexOf(F) : 1e9; out.sort((a, b) => fo(a.F) - fo(b.F));
    return out;
  }

  // ----- the book -----
  const uuid = () => ([1e7] + -1e3 + -4e3 + -8e3 + -1e11).replace(/[018]/g, c => (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16));
  const XHTML = (title, body, lang) => `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="${X(lang)}" lang="${X(lang)}"><head><meta charset="UTF-8"/><title>${X(title)}</title><link rel="stylesheet" type="text/css" href="../style.css"/></head><body>${body}</body></html>`;
  const CSS = hy => `body{margin:0 5%;line-height:1.45;font-family:serif${hy ? ';hyphens:auto;-webkit-hyphens:auto' : ''}}
h1,h2,h3,h4{line-height:1.2;margin:1.4em 0 .6em;font-weight:bold}h1{font-size:1.6em}h2{font-size:1.3em}h3{font-size:1.12em}h4{font-size:1em}
p{margin:0 0 .7em}ul,ol{margin:0 0 .8em 1.4em;padding:0}li{margin:0 0 .3em}
figure{margin:1em 0;text-align:center}figure img{max-width:100%;height:auto}figcaption{font-size:.85em;margin-top:.4em}
table{border-collapse:collapse;margin:1em 0;width:100%}th,td{border:1px solid #999;padding:.3em .5em;text-align:left;vertical-align:top}th{font-weight:bold}
mark{background:#fff2a8;color:inherit}aside.note{font-size:.88em;margin:.5em 0;border-top:1px solid #bbb;padding-top:.4em}
.cover{margin:0;padding:0;text-align:center}.cover img{max-width:100%;max-height:100%}nav ol{list-style:none;padding-left:1em}`;

  async function write(opt = {}) {
    const t = opt.time ?? time, lang = String(opt.language || navigator.language || 'en').slice(0, 35), title = String(opt.title || projectName || 'Untitled').trim() || 'Untitled', author = String(opt.author || '').trim();
    const chs = await chapters(t); if (!chs.length || !chs.some(c => c.items.length)) throw new Error('there are no words or pictures to put in a book');
    const id = S.epubId ||= 'urn:uuid:' + uuid(), files = [], manifest = [], spine = [], heads = []; let nPic = 0, nWords = 0;
    const add = (path, data, type, props) => { files.push(['EPUB/' + path, data]); manifest.push(`<item id="i${manifest.length}" href="${X(path)}" media-type="${type}"${props ? ` properties="${props}"` : ''}/>`); return 'i' + (manifest.length - 1); };
    // the cover: the first page, drawn
    if (opt.cover !== false) { const F = chs[0].F || frames0()[0];
      if (F) { const p = await drawn(F, Math.min(2, 1600 / Math.max(1, canvasBox(F).ey * 2)), 'image/jpeg'); add('images/cover.jpg', p.bytes, 'image/jpeg', 'cover-image');
        spine.push(add('text/cover.xhtml', XHTML(title, `<section epub:type="cover" class="cover"><img src="../images/cover.jpg" alt="${X(title)}"/></section>`, lang), 'application/xhtml+xml')); } }
    let n = 0;
    for (const ch of chs) {
      const ctx = { notes: [], heads: [], h: 0 }, parts = [];
      for (const it of ch.items) {
        if (it.pic) { const p = await pictureOf(it.L); const name = `images/p${++nPic}.${MEDIA[p.type] || 'png'}`; add(name, p.bytes, p.type);
          parts.push(`<figure><img src="../${name}" alt="${X(String(it.L.p.alt ?? it.L.name ?? '').trim())}"/></figure>`); continue; }
        if (it.table) { parts.push(tableHTML(it.L)); continue; }
        const h = textHTML(it, ctx); if (h) { parts.push(h); nWords += clean(it.text || '').split(/\s+/).filter(Boolean).length; }
      }
      if (!parts.some(Boolean)) continue;
      n++; const file = `text/ch${String(n).padStart(3, '0')}.xhtml`;
      const notes = ctx.notes.map(q => `<aside epub:type="footnote" role="doc-footnote" class="note" id="${q.id}"><p><a href="#ref-${q.id}">${X(q.label)}</a> ${X(clean(q.words))}</p></aside>`).join('');
      const chTitle = ctx.heads[0]?.words || ch.name || `Page ${n}`;
      ctx.heads.forEach(h => heads.push({ ...h, file }));
      if (!ctx.heads.length) heads.push({ level: 1, words: chTitle, file, id: null });
      spine.push(add(file, XHTML(chTitle, `<section epub:type="chapter" role="doc-chapter">${parts.join('')}${notes}</section>`, lang), 'application/xhtml+xml'));
    }
    if (!n) throw new Error('there are no words or pictures to put in a book');
    // the reader's contents, nested by level
    let nav = '<ol>', depth = 1, open = false;
    for (const h of heads) {
      const lv = Math.max(1, Math.min(h.level, depth + 1));
      while (depth < lv) { nav += '<ol>'; depth++; open = false; }
      while (depth > lv) { nav += '</li></ol>'; depth--; open = true; }
      if (open) nav += '</li>';
      nav += `<li><a href="${X(h.file)}${h.id ? '#' + h.id : ''}">${X(h.words || 'Untitled')}</a>`; open = true;
    }
    while (depth > 1) { nav += '</li></ol>'; depth--; } nav += (open ? '</li>' : '') + '</ol>';
    const first = files.find(f => /text\/ch001/.test(f[0])) ? 'text/ch001.xhtml' : '';
    const navDoc = `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="${X(lang)}" lang="${X(lang)}"><head><meta charset="UTF-8"/><title>${X(title)}</title><link rel="stylesheet" type="text/css" href="style.css"/></head><body><nav epub:type="toc" id="toc" role="doc-toc"><h1>Contents</h1>${nav.replace(/href="text\//g, 'href="text/')}</nav><nav epub:type="landmarks" hidden="hidden"><ol>${spine.length && files.some(f => f[0] === 'EPUB/text/cover.xhtml') ? '<li><a epub:type="cover" href="text/cover.xhtml">Cover</a></li>' : ''}<li><a epub:type="bodymatter" href="${first}">Start</a></li></ol></nav></body></html>`;
    add('nav.xhtml', navDoc, 'application/xhtml+xml', 'nav');
    add('style.css', CSS(S.layers.some(L => L.p.hyph)), 'text/css');
    const now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
    const opf = `<?xml version="1.0" encoding="UTF-8"?>\n<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid" xml:lang="${X(lang)}"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="bookid">${X(id)}</dc:identifier><dc:title>${X(title)}</dc:title><dc:language>${X(lang)}</dc:language>${author ? `<dc:creator>${X(author)}</dc:creator>` : ''}<meta property="dcterms:modified">${now}</meta></metadata><manifest>${manifest.join('')}</manifest><spine>${spine.map(s => `<itemref idref="${s}"/>`).join('')}</spine></package>`;
    const all = [['mimetype', 'application/epub+zip'], ['META-INF/container.xml', '<?xml version="1.0" encoding="UTF-8"?>\n<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="EPUB/package.opf" media-type="application/oebps-package+xml"/></rootfiles></container>'], ['EPUB/package.opf', opf], ...files];
    return { bytes: Cad.zip(all), chapters: n, pictures: nPic, words: nWords, headings: heads.filter(h => h.id).length, title };
  }
  const frames0 = () => S.layers.filter(L => L.type === 'group' && L.p.frame && !L.hidden && L.parent == null);

  // ----- the window -----
  function open() {
    const w = document.createElement('div'); w.className = 'modal-wrap';
    const st = S.epub || {};
    w.innerHTML = `<div class="modal epubw"><h3>Export as an e-book</h3>
      <p class="eb-note">The pages' words and pictures as a book any e-book reader flows to its own screen: a chapter for each page, headings in the reader's contents, footnotes as its own notes, and the first page as the cover.</p>
      <div class="eb-row"><span>Title</span><input class="mfield" data-e="title" value="${X(st.title ?? projectName ?? '')}"></div>
      <div class="eb-row"><span>Author</span><input class="mfield" data-e="author" value="${X(st.author ?? '')}" placeholder="Who wrote it"></div>
      <div class="eb-row"><span>Language</span><input class="mfield" data-e="language" value="${X(st.language ?? (navigator.language || 'en'))}"></div>
      <div class="eb-flags"><label><input type="checkbox" data-e="cover" ${st.cover !== false ? 'checked' : ''}> The first page as its cover</label></div>
      <div class="mbtns"><button class="btn" data-a="close">Cancel</button><button class="btn primary" data-a="go">Export</button></div></div>`;
    document.body.appendChild(w);
    w.addEventListener('pointerdown', e => { if (e.target === w) w.remove(); });
    w.addEventListener('click', async e => { const b = e.target.closest('[data-a]'); if (!b) return; if (b.dataset.a === 'close') return w.remove();
      const v = k => w.querySelector(`[data-e="${k}"]`), opt = { title: v('title').value, author: v('author').value, language: v('language').value, cover: v('cover').checked };
      S.epub = opt; b.disabled = true; status('Writing the book…');
      try { const r = await write(opt); const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([r.bytes], { type: 'application/epub+zip' })), download: `${r.title}.epub` }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
        status(`Wrote ${r.title}.epub: ${r.chapters} chapter${r.chapters === 1 ? '' : 's'}, ${r.pictures} picture${r.pictures === 1 ? '' : 's'}`); w.remove(); }
      catch (err) { status('No book written: ' + err.message); b.disabled = false; } });
  }
  COMMANDS.push({ group: 'File', label: 'Export as an e-book (EPUB)…', keys: [], run: open });

  // ----- for agents -----
  Object.assign(LIVE.ops, {
    export_epub: async a => { const opt = { ...(S.epub || {}), ...(a || {}) }; delete opt.time; const r = await write({ ...opt, time: a?.time != null ? Math.max(0, Math.min(S.dur, beatTime(a.time))) : time });
      S.epub = { title: r.title, author: opt.author || '', language: opt.language || S.epub?.language, cover: opt.cover !== false }; let bin = ''; for (let i = 0; i < r.bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, r.bytes.subarray(i, i + 0x8000));
      return { ok: true, epub: btoa(bin), title: r.title, chapters: r.chapters, pictures: r.pictures, headings: r.headings, words: r.words, bytes: r.bytes.length }; },
  });
  return { write, open, chapters };
})();
