// Font features: the extra letter and number forms an OpenType font carries, turned on per text layer, as a layout
// app's OpenType menu does: stylistic sets (a font's other a, g or y, under the names the font gives them), character
// variants, numbers that are all one width for tables or old-style for running text, a slashed zero, the font's own
// small capitals, forms for all capitals, superscript and subscript, swashes and titling forms. Right-click a text
// layer, Font features, and tick what to use; the menu lists only what its font has. Font features in its Text
// section holds them as the font's own tags (ss01 tnum), for typing or keying by hand.
//
// How: a canvas draws text with a font's default forms only, so for each set of features a copy of the font is made
// whose character map points each letter at its other form (the font's own single and alternate substitutions for
// those features, as a shaper would make), and that copy draws the layer. It works with fonts you add (TrueType,
// OpenType or WOFF files, kept in the project), since their files are at hand; the library's web fonts come already
// packed for the screen and the computer's own fonts can't be read, so their features can't be turned on. Forms
// that depend on the letters round them (fractions, contextual alternates) need a full shaper and aren't offered.
const OTFeatures = (() => {
  const NAMES = { tnum: 'Numbers all one width (for tables)', pnum: 'Numbers in their own widths', onum: 'Old-style numbers', lnum: 'Lining numbers',
    zero: 'Slashed zero', smcp: 'Small capitals (the font\'s own)', c2sc: 'Capitals as small capitals', case: 'Forms for all capitals',
    sups: 'Superscript', subs: 'Subscript', sinf: 'Scientific inferiors', salt: 'Alternates', swsh: 'Swashes', titl: 'Titling forms',
    hist: 'Historical forms', ornm: 'Ornaments', pcap: 'Petite capitals', unic: 'Unicase', ital: 'Italic forms', dnom: 'Denominators', numr: 'Numerators' };
  // features a shaper uses by itself, or that need the letters round them, are never offered
  const HIDDEN = new Set(['aalt', 'locl', 'frac', 'ccmp', 'rlig', 'liga', 'clig', 'calt', 'rvrn', 'kern', 'mark', 'mkmk', 'init', 'medi', 'fina', 'isol', 'rclt', 'ordn', 'dlig', 'curs', 'abvs', 'blws', 'pres', 'psts', 'akhn', 'rphf', 'half', 'pref', 'nukt', 'cjct', 'vert', 'vrt2']);
  const label = (tag, given) => given || NAMES[tag] || (/^ss\d\d$/.test(tag) ? `Stylistic set ${+tag.slice(2)}` : /^cv\d\d$/.test(tag) ? `Character variant ${+tag.slice(2)}` : tag);

  // ---------- reading a font ----------
  async function inflate(u8) { const s = new Blob([u8]).stream().pipeThrough(new DecompressionStream('deflate')); return new Uint8Array(await new Response(s).arrayBuffer()); }
  const tagAt = (u8, o) => String.fromCharCode(u8[o], u8[o + 1], u8[o + 2], u8[o + 3]);
  // the tables of a TrueType or OpenType file, or of a WOFF one unpacked: { flavor, tables: { tag: Uint8Array } }
  async function tablesOf(u8) {
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), sig = tagAt(u8, 0), tables = {};
    if (sig === 'wOFF') {
      const n = dv.getUint16(12);
      for (let i = 0; i < n; i++) { const e = 44 + i * 20, tag = tagAt(u8, e), off = dv.getUint32(e + 4), comp = dv.getUint32(e + 8), orig = dv.getUint32(e + 12);
        const raw = u8.subarray(off, off + comp); tables[tag] = comp < orig ? await inflate(raw) : raw.slice(); }
      return { flavor: dv.getUint32(4), tables };
    }
    if (sig === 'wOF2') throw new Error('This font is a WOFF2 file, which is packed too tightly to change here: add its TTF or OTF file instead');
    const flavor = dv.getUint32(0); if (flavor !== 0x00010000 && sig !== 'OTTO' && sig !== 'true') throw new Error('Not a font file Riptide can read');
    const n = dv.getUint16(4);
    for (let i = 0; i < n; i++) { const e = 12 + i * 16; tables[tagAt(u8, e)] = u8.slice(dv.getUint32(e + 8), dv.getUint32(e + 8) + dv.getUint32(e + 12)); }
    return { flavor, tables };
  }
  const view = t => new DataView(t.buffer, t.byteOffset, t.byteLength);

  // the character map: code point -> glyph, from the fullest table it has
  function readCmap(t) {
    const dv = view(t), n = dv.getUint16(2), subs = [];
    for (let i = 0; i < n; i++) subs.push({ pid: dv.getUint16(4 + i * 8), eid: dv.getUint16(6 + i * 8), off: dv.getUint32(8 + i * 8) });
    const rank = s => { const f = dv.getUint16(s.off); return (f === 12 ? 10 : f === 4 ? 5 : 0) + (s.pid === 3 || s.pid === 0 ? 1 : 0) - (s.pid === 3 && s.eid === 0 ? 20 : 0); };
    const best = subs.sort((a, b) => rank(b) - rank(a))[0], map = new Map(); if (!best) return map;
    const o = best.off, f = dv.getUint16(o);
    if (f === 12) { const groups = dv.getUint32(o + 12); for (let i = 0; i < groups; i++) { const e = o + 16 + i * 12, a = dv.getUint32(e), b = dv.getUint32(e + 4), g = dv.getUint32(e + 8); for (let c = a; c <= b && c - a < 0x20000; c++) map.set(c, g + c - a); } }
    else if (f === 4) {
      const segX2 = dv.getUint16(o + 6), ends = o + 14, starts = ends + segX2 + 2, deltas = starts + segX2, ranges = deltas + segX2;
      for (let i = 0; i < segX2 / 2; i++) { const end = dv.getUint16(ends + i * 2), start = dv.getUint16(starts + i * 2), delta = dv.getInt16(deltas + i * 2), ro = dv.getUint16(ranges + i * 2);
        for (let c = start; c <= end && c !== 0xffff; c++) { let g;
          if (!ro) g = (c + delta) & 0xffff; else { const at = ranges + i * 2 + ro + (c - start) * 2; g = at + 1 < t.length ? dv.getUint16(at) : 0; if (g) g = (g + delta) & 0xffff; }
          if (g) map.set(c, g); } }
    }
    return map;
  }
  function coverage(dv, o) {
    const f = dv.getUint16(o), out = [];
    if (f === 1) { const n = dv.getUint16(o + 2); for (let i = 0; i < n; i++) out.push(dv.getUint16(o + 4 + i * 2)); }
    else if (f === 2) { const n = dv.getUint16(o + 2); for (let i = 0; i < n; i++) { const e = o + 4 + i * 6, a = dv.getUint16(e), b = dv.getUint16(e + 2); for (let g = a; g <= b; g++) out.push(g); } }
    return out;
  }
  // a name from the font's name table (Windows English first)
  function nameOf(t, id) {
    if (!t || !id) return null; const dv = view(t), n = dv.getUint16(2), strOff = dv.getUint16(4); let best = null, score = -1;
    for (let i = 0; i < n; i++) { const e = 6 + i * 12, pid = dv.getUint16(e), eid = dv.getUint16(e + 2), lang = dv.getUint16(e + 4), nid = dv.getUint16(e + 6), len = dv.getUint16(e + 8), off = dv.getUint16(e + 10);
      if (nid !== id) continue; const sc = (pid === 3 ? 2 : pid === 1 ? 1 : 0) + (lang === 0x409 || (pid === 1 && lang === 0) ? 2 : 0);
      if (sc > score) { score = sc; best = { pid, s: t.subarray(strOff + off, strOff + off + len) }; } }
    if (!best) return null;
    if (best.pid === 1) return String.fromCharCode(...best.s);
    let s = ''; for (let i = 0; i + 1 < best.s.length; i += 2) s += String.fromCharCode((best.s[i] << 8) | best.s[i + 1]); return s;
  }
  // the substitution features: tag -> { lookups: [index], name }, and the lookups' single and alternate swaps
  function readGsub(T) {
    const t = T.GSUB; if (!t) return { feats: {}, swap: () => new Map() };
    const dv = view(t), fl = dv.getUint16(6), ll = dv.getUint16(8), feats = {};
    const nf = dv.getUint16(fl);
    for (let i = 0; i < nf; i++) { const e = fl + 2 + i * 6, tag = tagAt(t, e), fo = fl + dv.getUint16(e + 4), params = dv.getUint16(fo), n = dv.getUint16(fo + 2);
      const f = feats[tag] ||= { lookups: new Set(), name: null };
      for (let k = 0; k < n; k++) f.lookups.add(dv.getUint16(fo + 4 + k * 2));
      // a stylistic set or character variant may carry the name the designer gave it
      if (params && /^(ss|cv)\d\d$/.test(tag) && !f.name) f.name = nameOf(T.name, dv.getUint16(fo + params + 2)); }
    const nl = dv.getUint16(ll), memo = new Map();
    // one lookup's swaps (glyph -> glyph), or null when it is a kind that needs the letters round it
    function lookup(li) {
      if (memo.has(li)) return memo.get(li); let out = null;
      if (li < nl) { const lo = ll + dv.getUint16(ll + 2 + li * 2), type0 = dv.getUint16(lo), ns = dv.getUint16(lo + 4); out = new Map();
        for (let s = 0; s < ns; s++) { let so = lo + dv.getUint16(lo + 6 + s * 2), type = type0;
          if (type === 7) { type = dv.getUint16(so + 2); so += dv.getUint32(so + 4); }
          if (type === 1) { const f = dv.getUint16(so), cov = coverage(dv, so + dv.getUint16(so + 2));
            if (f === 1) { const d = dv.getInt16(so + 4); cov.forEach(g => out.has(g) || out.set(g, (g + d) & 0xffff)); }
            else cov.forEach((g, i) => out.has(g) || out.set(g, dv.getUint16(so + 6 + i * 2))); }
          else if (type === 3) { const cov = coverage(dv, so + dv.getUint16(so + 2));
            cov.forEach((g, i) => { const ao = so + dv.getUint16(so + 6 + i * 2); if (dv.getUint16(ao) && !out.has(g)) out.set(g, dv.getUint16(ao + 2)); }); }
          else { out = out.size ? out : null; if (!out) break; } } }
      memo.set(li, out); return out;
    }
    // the swaps for a set of features, their lookups in the font's own order
    function swap(tags) {
      const ls = [...new Set(tags.flatMap(tg => [...(feats[tg]?.lookups || [])]))].sort((a, b) => a - b), g2 = new Map();
      for (const li of ls) { const m = lookup(li); if (!m) continue;
        for (const [a, b] of m) { if (!g2.has(a)) g2.set(a, b); }
        for (const [a, b] of g2) if (m.has(b) && b !== a) g2.set(a, m.get(b)); }
      return g2;
    }
    // a feature is offered if one of its lookups swaps something on its own
    const usable = tag => [...(feats[tag]?.lookups || [])].some(li => lookup(li)?.size);
    return { feats, swap, usable };
  }

  // ---------- writing a font ----------
  function cmapTable(map) {
    const cps = [...map.keys()].filter(c => map.get(c) > 0).sort((a, b) => a - b);
    // format 12: every code point, in runs that go up together
    const groups = []; for (const c of cps) { const g = map.get(c), last = groups.at(-1); if (last && c === last[1] + 1 && g === last[2] + c - last[0]) last[1] = c; else groups.push([c, c, g]); }
    // format 4: the basic plane, one segment per code point run with its glyphs in an array
    const bmp = cps.filter(c => c < 0xffff), segs = []; for (const c of bmp) { const last = segs.at(-1); if (last && c === last[1] + 1) last[1] = c; else segs.push([c, c]); }
    segs.push([0xffff, 0xffff]);
    const segN = segs.length, glyphCount = bmp.length, f4len = 16 + segN * 8 + glyphCount * 2;
    const f12len = 16 + groups.length * 12, total = 4 + 8 * 2 + f4len + f12len;
    const out = new Uint8Array(total), dv = new DataView(out.buffer); let o = 0;
    dv.setUint16(0, 0); dv.setUint16(2, 2);
    dv.setUint16(4, 3); dv.setUint16(6, 1); dv.setUint32(8, 20);
    dv.setUint16(12, 3); dv.setUint16(14, 10); dv.setUint32(16, 20 + f4len);
    o = 20; dv.setUint16(o, 4); dv.setUint16(o + 2, Math.min(0xffff, f4len)); dv.setUint16(o + 4, 0);
    const sr = 2 * 2 ** Math.floor(Math.log2(segN));
    dv.setUint16(o + 6, segN * 2); dv.setUint16(o + 8, sr); dv.setUint16(o + 10, Math.log2(sr / 2)); dv.setUint16(o + 12, segN * 2 - sr);
    const ends = o + 14, starts = ends + segN * 2 + 2, deltas = starts + segN * 2, ranges = deltas + segN * 2, arr = ranges + segN * 2; let gi = 0;
    segs.forEach(([a, b], i) => { dv.setUint16(ends + i * 2, b); dv.setUint16(starts + i * 2, a);
      if (a === 0xffff) { dv.setInt16(deltas + i * 2, 1); dv.setUint16(ranges + i * 2, 0); return; }
      dv.setInt16(deltas + i * 2, 0); dv.setUint16(ranges + i * 2, arr + gi * 2 - (ranges + i * 2));
      for (let c = a; c <= b; c++) dv.setUint16(arr + (gi++) * 2, map.get(c) & 0xffff); });
    o = 20 + f4len; dv.setUint16(o, 12); dv.setUint16(o + 2, 0); dv.setUint32(o + 4, f12len); dv.setUint32(o + 8, 0); dv.setUint32(o + 12, groups.length);
    groups.forEach(([a, b, g], i) => { dv.setUint32(o + 16 + i * 12, a); dv.setUint32(o + 20 + i * 12, b); dv.setUint32(o + 24 + i * 12, g); });
    return out;
  }
  const sum32 = u8 => { let s = 0; const n = Math.ceil(u8.length / 4) * 4; for (let i = 0; i < n; i += 4) s = (s + (((u8[i] || 0) << 24) | ((u8[i + 1] || 0) << 16) | ((u8[i + 2] || 0) << 8) | (u8[i + 3] || 0))) >>> 0; return s; };
  function sfnt(flavor, tables) {
    const tags = Object.keys(tables).sort(), n = tags.length, hdr = 12 + n * 16; let size = hdr; for (const t of tags) size += Math.ceil(tables[t].length / 4) * 4;
    const out = new Uint8Array(size), dv = new DataView(out.buffer), es = Math.floor(Math.log2(n)), sr = 2 ** es * 16;
    dv.setUint32(0, flavor); dv.setUint16(4, n); dv.setUint16(6, sr); dv.setUint16(8, es); dv.setUint16(10, n * 16 - sr);
    if (tables.head) { tables.head = tables.head.slice(); new DataView(tables.head.buffer).setUint32(8, 0); }
    let o = hdr, headAt = -1;
    tags.forEach((t, i) => { const b = tables[t], e = 12 + i * 16; for (let k = 0; k < 4; k++) out[e + k] = t.charCodeAt(k);
      dv.setUint32(e + 4, sum32(b)); dv.setUint32(e + 8, o); dv.setUint32(e + 12, b.length); out.set(b, o); if (t === 'head') headAt = o; o += Math.ceil(b.length / 4) * 4; });
    if (headAt >= 0) dv.setUint32(headAt + 8, (0xB1B0AFBA - sum32(out)) >>> 0);
    return out;
  }

  // ---------- fonts in the project ----------
  const parsed = new Map();   // font name -> Promise<{ T, flavor, cmap, gsub }>
  const made = new Map();     // "name|tags" -> { family, ready: Promise, ok }
  const bytesOf = data => { const b = atob(String(data).split(',')[1] || ''); const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };
  const own = name => (S.fonts || []).find(f => f.name === name);
  function info(name) {
    const f = own(name); if (!f) return null;
    if (!parsed.has(name)) parsed.set(name, (async () => { const { flavor, tables } = await tablesOf(bytesOf(f.data)); return { T: tables, flavor, cmap: readCmap(tables.cmap), gsub: readGsub(tables) }; })());
    return parsed.get(name);
  }
  // what a font offers: [{ tag, label }], or a reason it offers none
  async function offered(name) {
    if (!own(name)) return { list: [], why: `${name || 'Inter'} isn't a font you added, so its file can't be read: add the font's file to use its features` };
    try { const F = await info(name); const list = Object.keys(F.gsub.feats).filter(t => !HIDDEN.has(t) && F.gsub.usable(t)).sort().map(tag => ({ tag, label: label(tag, F.gsub.feats[tag].name) }));
      return { list, why: list.length ? '' : `${name} has no extra forms that can be turned on` }; }
    catch (e) { return { list: [], why: e.message }; }
  }
  const tagsOf = v => [...new Set(String(v || '').toLowerCase().split(/[\s,]+/).filter(t => /^[a-z0-9]{4}$/.test(t)))].sort();
  // the copy of NAME with TAGS on, made once and kept; its family name, or null while it is being made
  function face(name, tags, weightRange) {
    const key = `${name}|${tags.join(' ')}`; let m = made.get(key);
    if (!m) {
      m = { family: `${name} ~${tags.join(' ')}`, ok: false };
      m.ready = (async () => {
        const F = await info(name), g2 = F.gsub.swap(tags), map = new Map(F.cmap);
        for (const [c, g] of map) if (g2.has(g)) map.set(c, g2.get(g));
        const bytes = sfnt(F.flavor, { ...F.T, cmap: cmapTable(map) });
        const ax = Fonts.VARIABLE?.[name], d = {}; if (ax?.wght) d.weight = `${Math.round(ax.wght[0])} ${Math.round(ax.wght[1])}`; if (ax?.wdth) d.stretch = `${ax.wdth[0]}% ${ax.wdth[1]}%`;
        const ff = new FontFace(m.family, bytes.buffer, d); await ff.load(); document.fonts.add(ff); m.ok = true; m.swapped = g2.size;
        if (typeof render === 'function') render();
      })().catch(e => { m.error = e.message; console.warn('font features', e); });
      made.set(key, m);
    }
    return m.ok ? m.family : null;
  }
  // the font as canvas wants it: the copy with the layer's features, once it is ready
  const css0 = Fonts.css;
  Fonts.css = function (o, size) {
    const s = css0.call(this, o, size), tags = o && o.otf ? tagsOf(o.otf) : null;
    if (!tags?.length || !own(o.font)) return s;
    const fam = face(o.font, tags); if (!fam) return s;
    return s.replace(Fonts.stack(o.font), `"${fam.replace(/["\\]/g, '')}", ${Fonts.stack(o.font)}`);
  };
  // exports wait for the copies too
  const ready0 = Fonts.ready;
  Fonts.ready = async function (layers) {
    await ready0.call(this, layers);
    const want = (layers || []).filter(L => L.type === 'text' && L.p.otf && own(L.p.font)).map(L => { face(L.p.font, tagsOf(L.p.otf)); return made.get(`${L.p.font}|${tagsOf(L.p.otf).join(' ')}`)?.ready; });
    await Promise.all(want.filter(Boolean));
  };

  Object.assign(DEFAULTS, { otf: '' }); Object.assign(LABEL, { otf: 'Font features' });
  if (PROPS.text && !PROPS.text.includes('otf')) PROPS.text.push('otf');
  const sec = GROUPS.find(g => g[0] === 'Text'); if (sec && !sec[1].includes('otf')) sec[1].splice(Math.max(0, sec[1].indexOf('font') + 1), 0, 'otf');
  TEXT_P.push('otf');
  // shown for fonts you added, which are the ones it can work on
  (window.PROP_SHOW ||= {}).otf = (L, o) => !!own(o.font) || !!o.otf;

  (window.LAYER_MENU ||= []).push(L => {
    if (L?.type !== 'text') return [];
    // the font is read as the menu opens (a moment), and its items filled in before the submenu shows
    const sub = [{ label: 'Reading the font…', disabled: true }];
    offered(L.p.font).then(r => { const on = tagsOf(L.p.otf);
      const items = !r.list.length ? [{ label: r.why, disabled: true }] : [...r.list.map(f => ({ label: f.label, check: on.includes(f.tag), act: () => { const now = tagsOf(L.p.otf);
        L.p.otf = (now.includes(f.tag) ? now.filter(t => t !== f.tag) : [...now, f.tag]).sort().join(' '); commit(); refresh(); status(`${L.name}: ${f.label} ${now.includes(f.tag) ? 'off' : 'on'}`); } })),
        ...(on.length ? ['-', { label: 'All off', act: () => { L.p.otf = ''; commit(); refresh(); status(`${L.name}: the font's usual forms`); } }] : [])];
      sub.splice(0, sub.length, ...items); });
    return [{ label: 'Font features', sub }];
  });
  LIVE.ops.font_features = async a => {
    const L = a?.layer != null ? S.layers.find(l => String(l.id) === String(a.layer) || l.name === a.layer) : cur();
    if (!L || L.type !== 'text') throw new Error(a?.layer != null ? `No text layer ${JSON.stringify(a.layer)}` : 'Pick a text layer, or give layer');
    const r = await offered(L.p.font);
    if (a.features == null) return { ok: true, layer: L.id, font: L.p.font || 'Inter', on: tagsOf(L.p.otf), offered: r.list, note: r.why || undefined };
    const want = tagsOf(Array.isArray(a.features) ? a.features.join(' ') : a.features), bad = want.filter(t => !r.list.some(f => f.tag === t));
    if (bad.length) throw new Error(r.list.length ? `${L.p.font} doesn't offer ${bad.join(', ')}; it offers ${r.list.map(f => f.tag).join(', ')}` : r.why);
    L.p.otf = want.join(' '); commit(); refresh();
    if (want.length) { face(L.p.font, want); await made.get(`${L.p.font}|${want.join(' ')}`)?.ready; render(); }
    const m = made.get(`${L.p.font}|${want.join(' ')}`);
    return { ok: true, layer: L.id, on: want, message: want.length ? `${L.name} uses ${want.map(t => r.list.find(f => f.tag === t).label.toLowerCase()).join(', ')}${m?.swapped != null ? ` (${m.swapped} letters change)` : ''}` : `${L.name} uses the font's usual forms` };
  };
  return { tablesOf, readCmap, readGsub, cmapTable, sfnt, offered, face, tagsOf, made };
})();
