// Export as a web page: the frames on the canvas as one HTML page, for a browser, a developer to build from, or a
// site as it is. Each frame is a section of its own, in reading order. Text stays real text (font, size, weight,
// styled words, alignment, colour, shadows), rectangles, ellipses and frames stay boxes in CSS (fill, gradient,
// corners, border, shadows, clipping), and a frame with auto layout lays its contents out as flexbox. Anything CSS
// can't draw (drawn shapes, pictures with their looks, effects, charts, 3D) goes in as a picture of how it looks,
// in its place, twice as sharp for fine screens. Taps that go to another frame become links to its section, and
// links to a web address stay links. Fonts of your own go with it; fonts from the library load as the editor's do.
// A zip with index.html, style.css and the pictures and fonts beside them, or one file with all of it inside.
// File > Export as a web page…; agents use export_web_page.
const WebPage = (() => {
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const slug = s => String(s).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'frame';
  const r2 = v => Math.round(v * 100) / 100, px = v => `${r2(v)}px`;
  const BOXES = new Set(['rect', 'ellipse']);
  const kids = (G, t) => S.layers.filter(l => l.parent === G.id && visibleAt(l, t));
  const tops = t => { const fs = S.layers.filter(l => holds(l) && l.parent == null && visibleAt(l, t));
    return fs.map(F => ({ F, b: canvasBox(F, t) })).sort((a, b) => (a.b.y - a.b.ey) - (b.b.y - b.b.ey) || (a.b.x - a.b.ex) - (b.b.x - b.b.ex)).map(x => x.F); };
  // CSS from Copy as CSS, less where it is (worked out here) and its notes; NOTES says if it left something out
  function looks(L, t, drop = /^(position|left|top|width|height|transform):/) {
    const all = LayerCSS.cssOf(L, t).split('\n'), notes = all.filter(l => l.startsWith('/*')).slice(1);
    let css = all.filter(l => !l.startsWith('/*') && !drop.test(l));
    // a frame's line sits on its edge and takes no room from what is inside, as an outline does
    if (holds(L)) css = css.map(l => /^border: /.test(l) ? l.replace(/^border: (.*);$/, 'outline: $1; outline-offset: -1px;') : l);
    return { css, notes };
  }
  // how far below the editor's line a browser puts the same words, for this font and size
  const SHIFT = new Map(), meas = document.createElement('canvas').getContext('2d');
  function shiftOf(o) {
    const f = Fonts.css(o), k = f; if (SHIFT.has(k)) return SHIFT.get(k);
    meas.font = f; meas.textBaseline = 'alphabetic'; const m1 = meas.measureText('Hg'); meas.textBaseline = 'middle'; const m2 = meas.measureText('Hg');
    const A = m1.fontBoundingBoxAscent, D = m1.fontBoundingBoxDescent, v = Number.isFinite(A) && Number.isFinite(D) ? (A - D) / 2 - (A - m2.fontBoundingBoxAscent) : 0;
    SHIFT.set(k, v); return v;
  }
  const plainTurn = o => !(+o.rotation) && (o.scale ?? 1) * (o.sx ?? 1) === (o.scale ?? 1) * (o.sy ?? 1);
  // the layer as it looks, cut to what it draws (or to its own box, in a row or column that lays it out)
  async function picture(L, t, k, toBox) {
    const W = Math.ceil(S.w * k), H = Math.ceil(S.h * k), c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d', { willReadFrequently: true }); g.scale(k, k); const i = S.layers.indexOf(L);
    if (finishes(L)) finishLayer(g, L, t, i); else drawLayer(g, L, t); g.setTransform(1, 0, 0, 1, 0, 0);
    let l, tp, r, b;
    if (toBox) { const B = canvasBox(L, t); l = Math.max(0, Math.floor((B.x - B.ex) * k)); tp = Math.max(0, Math.floor((B.y - B.ey) * k)); r = Math.min(W - 1, Math.ceil((B.x + B.ex) * k) - 1); b = Math.min(H - 1, Math.ceil((B.y + B.ey) * k) - 1); }
    else { const d = g.getImageData(0, 0, W, H).data; l = W; tp = H; r = -1; b = -1;
      for (let y = 0; y < H; y++) { const row = y * W; for (let x = 0; x < W; x++) if (d[(row + x) * 4 + 3]) { if (x < l) l = x; if (x > r) r = x; if (y < tp) tp = y; if (y > b) b = y; } } }
    if (r < l || b < tp) return null;
    const w = r - l + 1, h = b - tp + 1, cut = document.createElement('canvas'); cut.width = w; cut.height = h; cut.getContext('2d').drawImage(c, -l, -tp);
    const blob = await new Promise(res => cut.toBlob(res, 'image/png'));
    return { blob, x: l / k, y: tp / k, w: w / k, h: h / k };
  }
  // the words of a text layer, with its styled words in spans of their own
  // (PIC: how a picture in the words is written, from its stretch's look)
  function words(o, PIC) {
    const text = String(o.text ?? ''), marks = (o.marks || []).filter(m => m && m.b > m.a);
    if (!marks.length) return esc(text);
    const cuts = new Set([0, text.length]); for (const m of marks) { cuts.add(Math.max(0, m.a)); cuts.add(Math.min(text.length, m.b)); }
    const at = [...cuts].sort((a, b) => a - b); let out = '';
    for (let i = 0; i < at.length - 1; i++) { const a = at[i], b = at[i + 1], on = marks.filter(m => m.a <= a && m.b >= b); let piece = esc(text.slice(a, b)); if (!on.length) { out += piece; continue; }
      // a picture in the words (inlinepics.js): an image on the line, as tall as the editor draws it
      const pm = on.find(m => m.pic); if (pm && PIC) piece = [...text.slice(a, b)].map(ch => ch === Marks.PIC ? PIC(Object.assign({}, ...on)) : esc(ch)).join('');
      const st = []; for (const m of on) { if (m.weight) st.push(`font-weight:${m.weight}`); if (m.italic) st.push('font-style:italic'); if (m.fill && isColor(resolveColor(m.fill))) st.push(`color:${resolveColor(m.fill)}`);
        if (m.font) st.push(`font-family:${typeof Fonts !== 'undefined' && Fonts.stack ? Fonts.stack(m.font) : `'${m.font}'`}`); if (m.size) st.push(`font-size:${px(m.size)}`);
        const dec = [m.underline && 'underline', m.strike && 'line-through'].filter(Boolean).join(' '); if (dec) st.push(`text-decoration:${dec}`);
        if (m.pos === 'sup' || m.pos === 'sub') st.push(`vertical-align:${m.pos === 'sup' ? 'super' : 'sub'};font-size:0.6em`); if (m.highlight && isColor(resolveColor(m.highlight))) st.push(`background:${resolveColor(m.highlight)}`);
        if (+m.track) st.push(`letter-spacing:${px(+m.track)}`); }
      out += `<span style="${esc(st.join(';'))}">${piece}</span>`; }
    return out;
  }
  // where a tap on it goes: another frame's section, or a web address
  function linkOf(L, ids) {
    const it = (L.proto || []).find(p => p.on === 'tap'); if (!it) return null;
    if (it.act === 'go' && ids.has(+it.to)) return `#${ids.get(+it.to)}`;
    if (it.act === 'link' && /^https?:\/\//i.test(String(it.url || ''))) return String(it.url);
    return null;
  }

  async function build({ t = time, single = false, frames = null, scale = 2 } = {}) {
    await Fonts.ready?.(S.layers); await seekVideos?.(t);
    const list = (frames ? frames.map(v => S.layers.find(l => l.id === +v) || S.layers.find(l => l.name === String(v))).filter(Boolean) : tops(t));
    const whole = !list.length, ids = new Map(), used = new Set();
    for (const F of list) { let s = slug(F.name), n = 2; while (used.has(s)) s = `${slug(F.name)}-${n++}`; used.add(s); ids.set(F.id, s); }
    const files = [], css = [], fonts = new Set(), pics = [], stats = { text: 0, boxes: 0, pictures: 0, links: 0 };
    let nPic = 0;
    const addPic = async (P, name) => { const file = `images/${String(++nPic).padStart(3, '0')}-${slug(name).slice(0, 40)}.png`;
      if (single) { const u = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(P.blob); }); return u; }
      files.push([file, new Uint8Array(await P.blob.arrayBuffer())]); return file; };
    // a picture of the project's media as it is (a picture in the words), once
    const assetFiles = new Map();
    const assetFile = async id => { if (assetFiles.has(id)) return assetFiles.get(id); const a = S.assets[id], src = String(a.src);
      if (single || !src.startsWith('data:')) { assetFiles.set(id, src); return src; }
      const blob = await (await fetch(src)).blob(), ext = ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp', 'image/svg+xml': 'svg' })[blob.type] || 'png';
      const file = `images/${String(++nPic).padStart(3, '0')}-${slug(String(a.name || 'picture').replace(/\.[^.]+$/, '')).slice(0, 40)}.${ext}`; files.push([file, new Uint8Array(await blob.arrayBuffer())]); assetFiles.set(id, file); return file; };
    // one layer, inside a box whose top left is at (ox, oy) on the canvas; FLOW when a row or column lays it out
    async function one(L, ox, oy, flow, depth) {
      const o = state(L, t), B = canvasBox(L, t), cls = `l${L.id}`, href = linkOf(L, ids), place = [];
      if (!flow) place.push('position:absolute', `left:${px(B.x - B.ex - ox)}`, `top:${px(B.y - B.ey - oy)}`);
      const tag = href ? 'a' : 'div', at = href ? ` href="${esc(href)}"${/^https?:/i.test(href) ? ' target="_blank" rel="noopener"' : ''}` : ''; if (href) stats.links++;
      if (holds(L) && plainTurn(o)) {
        const { css: c } = looks(L, t); place.push(`width:${px(B.ex * 2)}`, `height:${px(B.ey * 2)}`); css.push(`.${cls}{${[...place, ...c.map(s => s.replace(/;$/, ''))].join(';')}}`);
        const lay = o.layout && o.layout !== 'none', inner = []; for (const K of kids(L, t)) inner.push(await one(K, B.x - B.ex, B.y - B.ey, lay, depth + 1));
        stats.boxes++; return `<${tag} class="${cls}"${at} data-name="${esc(L.name)}">${inner.join('')}</${tag}>`;
      }
      if (L.type === 'group' && !holds(L)) { const inner = []; for (const K of kids(L, t)) inner.push(await one(K, ox, oy, false, depth + 1)); return inner.join(''); }
      if (L.type === 'text' && plainTurn(o) && !(typeof R3D !== 'undefined' && R3D.is3d?.(L))) {
        const { css: c } = looks(L, t); place.push(`width:${px(B.ex * 2)}`, 'margin:0');
        // the editor sets each line on its middle; a browser sets it by the font's own height: the difference, moved back
        const sh = shiftOf(o); if (sh && !flow) place[2] = `top:${px(B.y - B.ey - oy - sh)}`; else if (sh) place.push(`margin-top:${px(-sh)}`);
        css.push(`.${cls}{${[...place, ...c.map(s => s.replace(/;$/, ''))].join(';')}}`); fonts.add(o.font); for (const m of o.marks || []) if (m.font) fonts.add(m.font);
        // pictures in the words: each picture's file once
        const picTags = new Map(); for (const m of o.marks || []) if (m.pic && !picTags.has(m.pic) && S.assets?.[m.pic]?.src) picTags.set(m.pic, await assetFile(m.pic));
        const PIC = st => { const src = picTags.get(st.pic); if (!src) return ''; const z = Marks.picSize(o, st); stats.pictures++;
          return `<img src="${esc(src)}" alt="${esc(S.assets[st.pic].name || '')}" style="width:${px(z.w)};height:${px(z.h)};vertical-align:baseline;display:inline">`; };
        stats.text++; return `<${tag} class="${cls}"${at}>${words(o, PIC)}</${tag}>`;
      }
      if (BOXES.has(L.type) && plainTurn(o)) {
        const { css: c, notes } = looks(L, t);
        // the editor draws a line on the edge, half in and half out (or all outside): the CSS box grows to match
        const sw = +o.strokeWidth > 0 && isColor(resolveColor(o.stroke)) ? +o.strokeWidth : 0, grow = !sw || o.salign === 'in' ? 0 : o.salign === 'out' ? sw : sw / 2;
        if (grow && !flow) place.splice(1, 2, `left:${px(B.x - B.ex - ox - grow)}`, `top:${px(B.y - B.ey - oy - grow)}`);
        if (grow) { c.push('box-sizing:border-box'); const i = c.findIndex(l => l.startsWith('border-radius:') && !l.includes('%')); if (i >= 0) c[i] = c[i].replace(/([\d.]+)px/g, (_, v) => px(+v + grow)); }
        if (!notes.length) { place.push(`width:${px(B.ex * 2 + grow * 2)}`, `height:${px(B.ey * 2 + grow * 2)}`); css.push(`.${cls}{${[...place, ...c.map(s => s.replace(/;$/, ''))].join(';')}}`); stats.boxes++; return `<${tag} class="${cls}"${at}></${tag}>`; }
      }
      // anything else, as it looks
      const P = await picture(L, t, scale, flow); if (!P) return '';
      const src = await addPic(P, L.name); stats.pictures++;
      const pos = flow ? [] : ['position:absolute', `left:${px(P.x - ox)}`, `top:${px(P.y - oy)}`];
      css.push(`.${cls}{${[...pos, `width:${px(P.w)}`, `height:${px(P.h)}`, 'display:block'].join(';')}}`);
      const img = `<img class="${cls}" src="${esc(src)}" alt="${esc(L.name)}" width="${Math.round(P.w)}" height="${Math.round(P.h)}">`;
      return href ? `<a href="${esc(href)}"${/^https?:/i.test(href) ? ' target="_blank" rel="noopener"' : ''}>${img}</a>` : img;
    }
    const sections = [];
    if (whole) {
      const inner = []; for (const L of S.layers.filter(l => l.parent == null && visibleAt(l, t))) inner.push(await one(L, 0, 0, false, 1));
      css.push(`.canvas{position:relative;width:${px(S.w)};height:${px(S.h)};overflow:hidden;background:${isColor(resolveColor(S.bg)) ? resolveColor(S.bg) : '#ffffff'}}`);
      sections.push(`<section class="canvas" id="canvas" aria-label="${esc(projectName)}">${inner.join('')}</section>`);
    } else for (const F of list) {
      const B = canvasBox(F, t), o = state(F, t), { css: c } = looks(F, t), lay = o.layout && o.layout !== 'none', inner = [];
      for (const K of kids(F, t)) inner.push(await one(K, B.x - B.ex, B.y - B.ey, lay, 1));
      css.push(`.f${F.id}{${['position:relative', `width:${px(B.ex * 2)}`, `height:${px(B.ey * 2)}`, ...c.map(s => s.replace(/;$/, ''))].join(';')}}`);
      sections.push(`<section class="frame f${F.id}" id="${ids.get(F.id)}" aria-label="${esc(F.name)}">${inner.join('')}</section>`);
    }
    // fonts: your own go with the page; the library's load as the editor loads them
    const faces = [];
    for (const n of fonts) { const own = (S.fonts || []).find(f => f.name === n);
      if (own) { const b = new Uint8Array(await (await fetch(own.data)).arrayBuffer()), sig = String.fromCharCode(...b.slice(0, 4)), ext = sig === 'OTTO' ? 'otf' : sig === 'wOF2' ? 'woff2' : sig === 'wOFF' ? 'woff' : 'ttf';
        const fmt = { otf: 'opentype', woff2: 'woff2', woff: 'woff', ttf: 'truetype' }[ext];
        let src; if (single) { let bin = ''; for (let i = 0; i < b.length; i += 0x8000) bin += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); src = `data:font/${ext};base64,${btoa(bin)}`; }
        else { src = `fonts/${slug(n)}.${ext}`; files.push([src, b]); }
        faces.push(`@font-face{font-family:'${n.replace(/'/g, '')}';src:url(${src}) format('${fmt}');font-display:swap}`); }
      else { const st = document.querySelector(`style[data-font="${CSS.escape(n)}"]`); if (st) faces.push(st.textContent.trim()); } }
    const base = `*{box-sizing:border-box}body{margin:0;padding:40px;background:#f4f4f5;font-family:system-ui,sans-serif}section{margin:0 0 40px;overflow:hidden}a{color:inherit;text-decoration:none}img{max-width:none}`;
    const sheet = [faces.join('\n'), base, ...css].filter(Boolean).join('\n');
    const head = `<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>${esc(projectName)}</title>\n${single ? `<style>\n${sheet}\n</style>` : '<link rel="stylesheet" href="style.css">'}\n</head>\n<body>\n`;
    const html = head + sections.join('\n') + '\n</body>\n</html>\n';
    if (!single) { files.unshift(['index.html', html], ['style.css', sheet]); }
    return { html, files, sections: sections.length, ...stats, frames: whole ? [] : list.map(F => F.name) };
  }
  const b64 = bytes => { let bin = ''; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(bin); };
  function save(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }
  async function exportNow(single) {
    try { status('Making the web page…'); const r = await build({ single });
      const name = (projectName || 'Riptide').replace(/[\\/:*?"<>|]+/g, ' ').trim();
      if (single) save(new Blob([r.html], { type: 'text/html' }), `${name}.html`); else save(new Blob([Cad.zip(r.files)], { type: 'application/zip' }), `${name} web page.zip`);
      status(`Saved the web page: ${r.sections} ${whole(r) ? 'canvas' : r.sections === 1 ? 'frame' : 'frames'}, ${r.text} text${r.pictures ? `, ${r.pictures} as pictures` : ''}${r.links ? `, ${r.links} link${r.links === 1 ? '' : 's'}` : ''}`); }
    catch (e) { status(`Could not make the web page: ${e.message || e}`); }
  }
  const whole = r => !r.frames.length;
  COMMANDS.push({ group: 'File', label: 'Export as a web page (a zip with HTML, CSS and pictures)…', keys: [], run: () => exportNow(false) });
  COMMANDS.push({ group: 'File', label: 'Export as a web page in one file…', keys: [], run: () => exportNow(true) });
  LIVE.ops.export_web_page = async a => {
    const t = a.time != null ? Math.max(0, Math.min(S.dur, +a.time)) : time, single = !!a.single_file;
    if (a.frames != null && (!Array.isArray(a.frames) || !a.frames.length)) throw new Error('frames is a list of frame names or ids, or left out for every frame');
    if (a.frames) for (const v of a.frames) { const F = S.layers.find(l => l.id === +v) || S.layers.find(l => l.name === String(v)); if (!F || !holds(F)) throw new Error(`No frame ${JSON.stringify(v)}`); }
    const r = await build({ t, single, frames: a.frames || null });
    const out = { ok: true, sections: r.sections, frames: r.frames, text: r.text, boxes: r.boxes, pictures: r.pictures, links: r.links };
    if (single) return { ...out, html: r.html };
    const z = Cad.zip(r.files); return { ...out, files: r.files.map(f => f[0]), zip: b64(z), bytes: z.length };
  };
  return { build, exportNow };
})();
