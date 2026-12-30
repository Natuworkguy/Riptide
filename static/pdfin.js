// PDF in: a PDF (from a word processor, a slide app, a drawing program, a print shop) placed as pages of editable
// layers. Each page is a frame its own size, side by side; on it, every line of text is a text layer in the nearest font
// (its words as the file spells them, through the font's own map to letters), lines that follow one another as a
// paragraph one layer; filled and stroked shapes are drawn lines (a plain box is a rectangle) with their colours,
// widths, line ends, corners, dashes and see-through, and gradient fills across or round; pictures are picture layers,
// with their see-through. What it cannot keep (tiled patterns, clipping, letters drawn as pictures, password-locked
// files) is named. Drop a .pdf,
// or Place a PDF as pages in the palette. Agents use place_pdf.
const PdfIn = (() => {
  const K = 96 / 72, WS = new Set([0, 9, 10, 12, 13, 32]), DL = new Set([40, 41, 60, 62, 91, 93, 123, 125, 47, 37]);
  const r2 = v => Math.round(v * 100) / 100;
  class Name { constructor(n) { this.n = n; } }
  class Ref { constructor(n, g) { this.n = n; this.g = g; } }
  const isName = (v, n) => v instanceof Name && (n == null || v.n === n);
  const nm = v => v instanceof Name ? v.n : typeof v === 'string' ? v : null;
  const latin = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return s; };

  // ----- reading values -----
  function lexer(b, i = 0) {
    const L = { b, i };
    L.ws = () => { for (;;) { while (L.i < b.length && WS.has(b[L.i])) L.i++; if (b[L.i] === 37) { while (L.i < b.length && b[L.i] !== 10 && b[L.i] !== 13) L.i++; } else return; } };
    L.word = () => { const s = L.i; while (L.i < b.length && !WS.has(b[L.i]) && !DL.has(b[L.i])) L.i++; return latin(b.subarray(s, L.i)); };
    L.lit = () => { L.i++; let depth = 1; const out = [];
      while (L.i < b.length) { let c = b[L.i++];
        if (c === 92) { c = b[L.i++]; const m = { 110: 10, 114: 13, 116: 9, 98: 8, 102: 12 }[c];
          if (m != null) out.push(m); else if (c >= 48 && c <= 55) { let v = c - 48; for (let k = 0; k < 2 && b[L.i] >= 48 && b[L.i] <= 55; k++) v = v * 8 + b[L.i++] - 48; out.push(v & 255); }
          else if (c === 13) { if (b[L.i] === 10) L.i++; } else if (c !== 10) out.push(c); continue; }
        if (c === 40) depth++; else if (c === 41 && --depth === 0) break; out.push(c); }
      return Uint8Array.from(out); };
    L.hex = () => { L.i++; let h = ''; while (L.i < b.length && b[L.i] !== 62) { const c = b[L.i++]; if (!WS.has(c)) h += String.fromCharCode(c); } L.i++; if (h.length % 2) h += '0';
      const out = new Uint8Array(h.length / 2); for (let k = 0; k < out.length; k++) out[k] = parseInt(h.substr(k * 2, 2), 16) || 0; return out; };
    L.name = () => { L.i++; return new Name(L.word().replace(/#([0-9a-f]{2})/gi, (m, h) => String.fromCharCode(parseInt(h, 16)))); };
    // one value, or an operator as {op}
    L.value = () => {
      L.ws(); if (L.i >= b.length) return undefined; const c = b[L.i];
      if (c === 47) return L.name();
      if (c === 40) return L.lit();
      if (c === 60) { if (b[L.i + 1] === 60) { L.i += 2; const d = {}; for (;;) { L.ws(); if (b[L.i] === 62 && b[L.i + 1] === 62) { L.i += 2; return d; } if (L.i >= b.length) return d; const k = L.value(); if (!(k instanceof Name)) { if (k === undefined) return d; continue; } d[k.n] = L.value(); } } return L.hex(); }
      if (c === 91) { L.i++; const a = []; for (;;) { L.ws(); if (b[L.i] === 93) { L.i++; return a; } if (L.i >= b.length) return a; const v = L.value(); if (v === undefined) return a; if (v?.op === 'R' && a.length >= 2) { const g = a.pop(), n = a.pop(); a.push(new Ref(n, g)); } else a.push(v); } }
      if (c === 93 || c === 62 || c === 41 || c === 123 || c === 125) { L.i++; return { op: String.fromCharCode(c) }; }
      const w = L.word(); if (w === '') { L.i++; return { op: '' }; }
      if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(w)) {
        // n g R: a reference
        const save = L.i; L.ws(); const w2 = L.word(); if (/^\d+$/.test(w2)) { L.ws(); const w3 = L.word(); if (w3 === 'R') return new Ref(+w, +w2); } L.i = save; return +w; }
      if (w === 'true') return true; if (w === 'false') return false; if (w === 'null') return null;
      return { op: w };
    };
    return L;
  }

  // ----- streams -----
  async function inflate(u8) {
    const rd = new Blob([u8]).stream().pipeThrough(new DecompressionStream('deflate')).getReader(), parts = []; let n = 0;
    try { for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; } } catch (_) { /* a stream cut short: what came out */ }
    const out = new Uint8Array(n); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out;
  }
  function unpredict(d, p) {
    const pr = +p?.Predictor || 1; if (pr < 10) return d;
    const cols = +p.Columns || 1, colors = +p.Colors || 1, bpc = +p.BitsPerComponent || 8, bpp = Math.max(1, Math.ceil(colors * bpc / 8)), row = Math.ceil(cols * colors * bpc / 8);
    const rows = Math.floor(d.length / (row + 1)), out = new Uint8Array(rows * row);
    for (let y = 0; y < rows; y++) { const f = d[y * (row + 1)], src = y * (row + 1) + 1, o = y * row;
      for (let x = 0; x < row; x++) { const a = x >= bpp ? out[o + x - bpp] : 0, up = y ? out[o - row + x] : 0, ul = y && x >= bpp ? out[o - row + x - bpp] : 0, v = d[src + x];
        out[o + x] = f === 1 ? v + a : f === 2 ? v + up : f === 3 ? v + ((a + up) >> 1) : f === 4 ? v + (() => { const q = a + up - ul, pa = Math.abs(q - a), pb = Math.abs(q - up), pc = Math.abs(q - ul); return pa <= pb && pa <= pc ? a : pb <= pc ? up : ul; })() : v; } }
    return out;
  }
  function lzw(d) {
    const out = []; let dict = [], bits = 9, buf = 0, nb = 0, prev = null, i = 0; const reset = () => { dict = []; for (let k = 0; k < 256; k++) dict.push([k]); dict.push(null, null); bits = 9; prev = null; }; reset();
    while (i < d.length || nb >= bits) { while (nb < bits && i < d.length) { buf = (buf << 8) | d[i++]; nb += 8; } if (nb < bits) break; const code = (buf >> (nb - bits)) & ((1 << bits) - 1); nb -= bits;
      if (code === 256) { reset(); continue; } if (code === 257) break;
      const e = dict[code] ? dict[code] : prev ? [...prev, prev[0]] : null; if (!e) break; out.push(...e);
      if (prev) dict.push([...prev, e[0]]); prev = e; if (dict.length + 1 >= (1 << bits) && bits < 12) bits++; }
    return Uint8Array.from(out);
  }
  const a85 = d => { const s = latin(d).replace(/\s/g, '').replace(/^<~/, '').replace(/~>.*$/, ''), out = []; let g = [];
    for (const ch of s) { if (ch === 'z' && !g.length) { out.push(0, 0, 0, 0); continue; } g.push(ch.charCodeAt(0) - 33); if (g.length === 5) { let v = 0; for (const x of g) v = v * 85 + x; out.push(v >>> 24 & 255, v >>> 16 & 255, v >>> 8 & 255, v & 255); g = []; } }
    if (g.length) { const n = g.length; while (g.length < 5) g.push(84); let v = 0; for (const x of g) v = v * 85 + x; out.push(...[v >>> 24 & 255, v >>> 16 & 255, v >>> 8 & 255, v & 255].slice(0, n - 1)); }
    return Uint8Array.from(out); };
  const ahx = d => { const h = latin(d).replace(/[^0-9a-f]/gi, ''), out = new Uint8Array(Math.ceil(h.length / 2)); for (let k = 0; k < out.length; k++) out[k] = parseInt((h.substr(k * 2, 2) + '0').slice(0, 2), 16); return out; };
  const rle = d => { const out = []; for (let i = 0; i < d.length;) { const n = d[i++]; if (n === 128) break; if (n < 128) { for (let k = 0; k <= n; k++) out.push(d[i++]); } else { const v = d[i++]; for (let k = 0; k < 257 - n; k++) out.push(v); } } return Uint8Array.from(out); };

  // ----- the file -----
  async function open(bytes) {
    const b = bytes, text = latin(b), X = new Map(), cache = new Map(), stms = new Map();
    if (!/^%PDF-/.test(text.slice(0, 1024).trimStart()) && !text.slice(0, 1024).includes('%PDF-')) throw new Error('it is not a PDF file');
    const objAt = off => { const L = lexer(b, off); const n = L.value(), g = L.value(), o = L.value(); if (typeof n !== 'number' || o?.op !== 'obj') return undefined;
      const v = L.value(); L.ws(); if (v && typeof v === 'object' && !(v instanceof Name) && !(v instanceof Ref) && !Array.isArray(v) && !(v instanceof Uint8Array)) { const save = L.i, w = L.word();
        if (w === 'stream') { if (b[L.i] === 13) L.i++; if (b[L.i] === 10) L.i++; return { dict: v, start: L.i }; } L.i = save; }
      return { v }; };
    async function readXref(off, seen = new Set()) {
      if (seen.has(off) || !(off >= 0)) return null; seen.add(off); let trailer = null;
      const L = lexer(b, off); L.ws();
      if (latin(b.subarray(L.i, L.i + 4)) === 'xref') { L.i += 4;
        for (;;) { L.ws(); const s = L.i, w = L.word(); if (w === 'trailer') { trailer = L.value(); break; } if (!/^\d+$/.test(w)) { L.i = s; break; }
          L.ws(); const cnt = +L.word(); for (let k = 0; k < cnt; k++) { L.ws(); const o2 = +L.word(); L.ws(); L.word(); L.ws(); const t = L.word(); const num = +w + k; if (!X.has(num) && t === 'n') X.set(num, { off: o2 }); } }
        if (trailer?.XRefStm != null) await readXref(+trailer.XRefStm, seen);
      } else { const o = objAt(off); if (!o?.dict || !isName(o.dict.Type, 'XRef')) return null; trailer = o.dict;
        const data = await streamData(o.dict, o.start), W = (o.dict.W || [1, 2, 1]).map(Number), idx = o.dict.Index || [0, +o.dict.Size], step = W[0] + W[1] + W[2]; let p = 0;
        const fld = (n) => { let v = 0; for (let k = 0; k < n; k++) v = v * 256 + data[p++]; return v; };
        for (let s = 0; s < idx.length; s += 2) for (let k = 0; k < idx[s + 1]; k++) { if (p + step > data.length) break; const t = W[0] ? fld(W[0]) : 1, f2 = fld(W[1]), f3 = fld(W[2]), num = idx[s] + k;
          if (!X.has(num)) { if (t === 1) X.set(num, { off: f2 }); else if (t === 2) X.set(num, { stm: f2, idx: f3 }); } } }
      if (trailer?.Prev != null) { const older = await readXref(+trailer.Prev, seen); if (older && !trailer.Root) trailer.Root = older.Root; }
      return trailer;
    }
    async function streamData(dict, start, raw = false) {
      let len = dict.Length instanceof Ref ? await get(dict.Length) : +dict.Length; let data;
      if (!(len >= 0) || start + len > b.length || latin(b.subarray(start + len, start + len + 12)).indexOf('endstream') < 0) { const e = text.indexOf('endstream', start); len = (e < 0 ? b.length : e) - start; while (len > 0 && (b[start + len - 1] === 10 || b[start + len - 1] === 13)) len--; }
      data = b.subarray(start, start + len); if (raw) return data;
      return decode(dict, data);
    }
    async function decode(dict, data, upto = null) {
      const fs = [].concat(dict.Filter ?? dict.F ?? []).map(f => nm(f)), ps = [].concat(dict.DecodeParms ?? dict.DP ?? []);
      for (let k = 0; k < fs.length; k++) { const f = fs[k], p = ps[k] instanceof Ref ? await get(ps[k]) : ps[k];
        if (upto && upto.includes(f)) { data.kind = f; return data; }
        if (f === 'FlateDecode' || f === 'Fl') data = unpredict(await inflate(data), p);
        else if (f === 'LZWDecode' || f === 'LZW') data = unpredict(lzw(data), p);
        else if (f === 'ASCII85Decode' || f === 'A85') data = a85(data);
        else if (f === 'ASCIIHexDecode' || f === 'AHx') data = ahx(data);
        else if (f === 'RunLengthDecode' || f === 'RL') data = rle(data);
        else { const out = new Uint8Array(data); out.kind = f; return out; } }
      return data;
    }
    async function get(r) {
      if (!(r instanceof Ref)) return r; if (cache.has(r.n)) return cache.get(r.n); cache.set(r.n, null);
      let v = null; const e = X.get(r.n);
      try {
        if (e?.off != null) { const o = objAt(e.off); v = o ? (o.dict ? { ...o.dict, __stream: o.start } : o.v) : null; }
        else if (e?.stm != null) { let S2 = stms.get(e.stm); if (!S2) { const st = await get(new Ref(e.stm, 0)); const d = await streamData(st, st.__stream), L = lexer(d), n = +st.N, first = +st.First, offs = [];
            for (let k = 0; k < n; k++) { const on = L.value(), oo = L.value(); offs.push([on, oo]); } S2 = { d, offs, first }; stms.set(e.stm, S2); }
          const it = S2.offs[e.idx]; if (it) { const L = lexer(S2.d, S2.first + it[1]); v = L.value(); } }
      } catch (_) { v = null; }
      cache.set(r.n, v); return v;
    }
    // the cross-reference, or every object found by its header when that is broken
    const sx = text.lastIndexOf('startxref'); let trailer = null;
    if (sx >= 0) { const L = lexer(b, sx + 9); try { trailer = await readXref(+L.value()); } catch (_) { trailer = null; } }
    if (!trailer || !trailer.Root || !X.size) { const re = /(\d+)\s+(\d+)\s+obj\b/g; let m; while ((m = re.exec(text))) X.set(+m[1], { off: m.index });
      if (!trailer?.Root) { for (const [n] of X) { const o = await get(new Ref(n, 0)); if (o && isName(o.Type, 'Catalog')) { trailer = { ...(trailer || {}), Root: new Ref(n, 0) }; break; } } } }
    if (trailer?.Encrypt) throw new Error('it is locked or encrypted, so its contents cannot be read');
    const root = await get(trailer?.Root); if (!root) throw new Error('its page list could not be found');
    return { get, streamData, decode, root };
  }

  // ----- pages -----
  async function pagesOf(F) {
    const out = [], seen = new Set();
    const walk = async (node, inh) => { node = await F.get(node); if (!node || seen.has(node)) return; seen.add(node);
      const here = { res: node.Resources ?? inh.res, box: node.CropBox ?? node.MediaBox ?? inh.box, rot: node.Rotate ?? inh.rot };
      if (isName(node.Type, 'Pages') || Array.isArray(await F.get(node.Kids))) { for (const k of (await F.get(node.Kids)) || []) await walk(k, here); }
      else out.push({ node, res: await F.get(here.res), box: (await F.get(here.box)) || [0, 0, 612, 792], rot: ((+(await F.get(here.rot)) || 0) % 360 + 360) % 360 }); };
    await walk(F.root.Pages, { res: null, box: null, rot: 0 });
    return out;
  }

  // ----- fonts -----
  const STD = { space: ' ', exclam: '!', quotedbl: '"', numbersign: '#', dollar: '$', percent: '%', ampersand: '&', quotesingle: "'", quoteright: '’', quoteleft: '‘', parenleft: '(', parenright: ')', asterisk: '*', plus: '+', comma: ',', hyphen: '-', period: '.', slash: '/',
    zero: '0', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', colon: ':', semicolon: ';', less: '<', equal: '=', greater: '>', question: '?', at: '@', bracketleft: '[', backslash: '\\', bracketright: ']', asciicircum: '^', underscore: '_', grave: '`', braceleft: '{', bar: '|', braceright: '}', asciitilde: '~',
    bullet: '•', endash: '–', emdash: '\u2014', ellipsis: '…', quotedblleft: '“', quotedblright: '”', quotedblbase: '„', quotesinglbase: '‚', dagger: '†', daggerdbl: '‡', trademark: '™', copyright: '©', registered: '®', degree: '°', fi: 'fi', fl: 'fl', ff: 'ff', ffi: 'ffi', ffl: 'ffl', Euro: '€', sterling: '£', yen: '¥', cent: '¢', section: '§', paragraph: '¶', minus: '−', multiply: '×', divide: '÷', nbspace: ' ', periodcentered: '·', guillemotleft: '«', guillemotright: '»', exclamdown: '¡', questiondown: '¿', germandbls: 'ß', dotlessi: 'ı', OE: 'Œ', oe: 'œ', AE: 'Æ', ae: 'æ', Oslash: 'Ø', oslash: 'ø', Lslash: 'Ł', lslash: 'ł', onehalf: '½', onequarter: '¼', threequarters: '¾', mu: 'µ', plusminus: '±' };
  const ACC = { acute: '\u0301', grave: '\u0300', circumflex: '\u0302', dieresis: '\u0308', tilde: '\u0303', ring: '\u030a', cedilla: '\u0327', caron: '\u030c' };
  const glyph = n => { if (!n) return ''; if (STD[n]) return STD[n]; if (n.length === 1) return n; let m;
    if ((m = /^uni([0-9A-F]{4,})$/i.exec(n))) return m[1].match(/.{4}/g).map(h => String.fromCharCode(parseInt(h, 16))).join('');
    if ((m = /^u([0-9A-F]{4,6})$/i.exec(n))) return String.fromCodePoint(parseInt(m[1], 16));
    if ((m = /^([A-Za-z])(acute|grave|circumflex|dieresis|tilde|ring|cedilla|caron)$/.exec(n))) return (m[1] + ACC[m[2]]).normalize('NFC');
    if ((m = /^(.+)\.(sc|alt|smcp|ss\d+|lf|osf|tf|swash)$/.exec(n))) return glyph(m[1]); return ''; };
  // the single-byte encodings, as glyph names from 32 on (Windows, Mac and the standard one differ above 127 and a few below)
  const WIN = (() => { const a = []; for (let c = 32; c < 127; c++) a[c] = String.fromCharCode(c); const hi = '€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–\u2014˜™š›œ\u009džŸ'; for (let c = 128; c < 160; c++) a[c] = hi[c - 128]; for (let c = 160; c < 256; c++) a[c] = String.fromCharCode(c); a[39] = "'"; return a; })();
  const MAC = (() => { const a = WIN.slice(0, 128); const hi = 'ÄÅÇÉÑÖÜáàâäãåçéèêëíìîïñóòôöõúùûü†°¢£§•¶ß®©™´¨≠ÆØ∞±≤≥¥µ∂∑∏π∫ªºΩæø¿¡¬√ƒ≈∆«»… ÀÃÕŒœ–\u2014“”‘’÷◊ÿŸ⁄€‹›ﬁﬂ‡·‚„‰ÂÊÁËÈÍÎÏÌÓÔ\uf8ffÒÚÛÙıˆ˜¯˘˙˚¸˝˛ˇ'; for (let c = 128; c < 256; c++) a[c] = hi[c - 128]; return a; })();
  const STDENC = (() => { const a = WIN.slice(0, 128); a[39] = '’'; a[96] = '‘'; return a; })();
  function cmapOf(u8) {
    const s = latin(u8), map = new Map(), lens = new Set(); let m;
    const hexs = str => (str.match(/<([0-9a-f\s]*)>/gi) || []).map(h => h.slice(1, -1).replace(/\s/g, ''));
    const utf = h => { let out = ''; for (let k = 0; k + 3 < h.length; k += 4) out += String.fromCharCode(parseInt(h.substr(k, 4), 16)); if (h.length === 2) out = String.fromCharCode(parseInt(h, 16)); return out; };
    for (m of s.matchAll(/begincodespacerange([\s\S]*?)endcodespacerange/g)) for (const h of hexs(m[1])) lens.add(h.length / 2);
    for (m of s.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) { const h = hexs(m[1]); for (let k = 0; k + 1 < h.length; k += 2) { map.set(parseInt(h[k], 16), utf(h[k + 1])); lens.add(h[k].length / 2); } }
    for (m of s.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) { const body = m[1], re = /<([0-9a-f]+)>\s*<([0-9a-f]+)>\s*(<[0-9a-f]+>|\[[^\]]*\])/gi; let q;
      while ((q = re.exec(body))) { const lo = parseInt(q[1], 16), hi = parseInt(q[2], 16); lens.add(q[1].length / 2); if (hi - lo > 65535) continue;
        if (q[3][0] === '[') { const list = hexs(q[3]); for (let c = lo; c <= hi; c++) map.set(c, utf(list[c - lo] || '')); }
        else { const base = q[3].slice(1, -1); for (let c = lo; c <= hi; c++) { const last = parseInt(base.slice(-4), 16) + (c - lo); map.set(c, utf(base.slice(0, -4) + last.toString(16).padStart(4, '0'))); } } } }
    return { map, lens };
  }
  async function fontOf(F, ref, cache) {
    if (cache.has(ref)) return cache.get(ref);
    const d = (await F.get(ref)) || {}, sub = nm(d.Subtype), type0 = sub === 'Type0', desc = type0 ? await F.get(((await F.get(d.DescendantFonts)) || [])[0]) || {} : d;
    const fd = (await F.get(desc.FontDescriptor ?? d.FontDescriptor)) || {}, base = (nm(d.BaseFont) || nm(fd.FontName) || 'Helvetica').replace(/^[A-Z]{6}\+/, '');
    const f = { type0, base, widths: new Map(), dw: type0 ? +(desc.DW ?? 1000) : +(fd.MissingWidth ?? 0), scale: .001, uni: null, enc: null, two: type0, vertical: false };
    if (sub === 'Type3') { const fm = (await F.get(d.FontMatrix)) || [.001]; f.scale = +fm[0] || .001; f.type3 = true; }
    if (type0) { const W = (await F.get(desc.W)) || []; for (let k = 0; k < W.length;) { const c = +W[k]; const nx = await F.get(W[k + 1]);
        if (Array.isArray(nx)) { nx.forEach((w, j) => f.widths.set(c + j, +w)); k += 2; } else { const c2 = +nx, w = +(await F.get(W[k + 2])); for (let q = c; q <= c2 && q - c < 65536; q++) f.widths.set(q, w); k += 3; } }
      f.vertical = /-V$/.test(nm(d.Encoding) || ''); }
    else { const fc = +(d.FirstChar ?? 0), ws = (await F.get(d.Widths)) || []; for (let k = 0; k < ws.length; k++) f.widths.set(fc + k, +(await F.get(ws[k]))); }
    const tu = await F.get(d.ToUnicode); if (tu?.__stream != null) { try { const cm = cmapOf(await F.streamData(tu, tu.__stream)); if (cm.map.size) f.uni = cm; } catch (_) { /* none */ } }
    if (!type0) { const e = await F.get(d.Encoding); const bn = nm(e) || nm(e?.BaseEncoding); f.enc = (bn === 'MacRomanEncoding' ? MAC : bn === 'StandardEncoding' ? STDENC : WIN).slice();
      if (/Symbol|Dingbat/i.test(base) && !e) f.enc = null;
      const diff = e?.Differences ? await F.get(e.Differences) : null; if (diff) { let c = 0; for (const v of diff) { if (typeof v === 'number') c = v; else if (v instanceof Name) { const g = glyph(v.n); if (f.enc) f.enc[c] = g || f.enc[c]; c++; } } } }
    // the family, weight and slant its name and description give
    const flags = +fd.Flags || 0, lw = base.toLowerCase();
    f.italic = /italic|oblique/i.test(base) || !!(flags & 64) || Math.abs(+fd.ItalicAngle || 0) > 1;
    f.weight = +fd.FontWeight || (/black|heavy/.test(lw) ? 900 : /extrabold|ultrabold/.test(lw) ? 800 : /semibold|demibold|demi\b/.test(lw) ? 600 : /bold/.test(lw) ? 700 : /medium/.test(lw) ? 500 : /extralight|ultralight/.test(lw) ? 200 : /light/.test(lw) ? 300 : /thin|hairline/.test(lw) ? 100 : 400);
    f.family = familyOf(base, flags);
    cache.set(ref, f); return f;
  }
  const ALIAS = { helvetica: 'Arial', arialmt: 'Arial', arial: 'Arial', times: 'Times New Roman', timesnewroman: 'Times New Roman', timesnewromanpsmt: 'Times New Roman', courier: 'Courier New', couriernew: 'Courier New', couriernewpsmt: 'Courier New', symbol: 'Arial', zapfdingbats: 'Arial', liberationsans: 'Arial', liberationserif: 'Times New Roman', liberationmono: 'Courier New', dejavusans: 'Verdana' };
  function familyOf(base, flags) {
    const fam = base.split(/[-,]/)[0].replace(/(PS)?MT$/, '').replace(/(Regular|Bold|Italic|Oblique|Light|Medium|Semibold|SemiBold|Black|Heavy|Thin)+$/, '');
    const key = fam.toLowerCase().replace(/[^a-z]/g, ''); if (ALIAS[key]) return ALIAS[key];
    const spaced = fam.replace(/([a-z])([A-Z])/g, '$1 $2').trim(), all = [...(Fonts.SYSTEM || []).map(x => x[0]), ...(Fonts.WEB || []).map(x => x[0])];
    const hit = all.find(n => n.toLowerCase().replace(/[^a-z]/g, '') === key); if (hit) return hit;
    return spaced || ((flags & 2) ? 'Times New Roman' : (flags & 1) ? 'Courier New' : 'Arial');
  }
  // a string's codes, each with its letters and width (in text space, before the size)
  const MEAS = document.createElement('canvas').getContext('2d');
  function codes(f, s) {
    const out = [], lens = f.uni?.lens?.size ? [...f.uni.lens].sort((a, b) => a - b) : [f.two ? 2 : 1];
    for (let i = 0; i < s.length;) { let n = f.two ? 2 : lens[0], code = 0;
      if (!f.two && lens.length > 1) for (const l of lens) { let c = 0; for (let k = 0; k < l && i + k < s.length; k++) c = c * 256 + s[i + k]; if (f.uni.map.has(c)) { n = l; break; } }
      for (let k = 0; k < n && i + k < s.length; k++) code = code * 256 + s[i + k]; i += n;
      let ch = f.uni?.map.get(code); if (ch == null) ch = !f.two && f.enc ? (f.enc[code] ?? '') : f.two ? '' : String.fromCharCode(code);
      let w = f.widths.get(code); if (w == null) w = f.two ? f.dw : f.dw || 0;
      if (!w && ch) { MEAS.font = `${f.italic ? 'italic ' : ''}${f.weight} 1000px ${Fonts.stack ? Fonts.stack(f.family) : f.family}`; w = MEAS.measureText(ch).width; }
      out.push({ ch: ch.replace(/\u0000/g, ''), w: w * (f.type3 ? f.scale * 1000 : 1), space: !f.two && n === 1 && code === 32 });
    }
    return out;
  }

  // ----- a page's drawing, read -----
  const mul = (m, n) => [m[0] * n[0] + m[1] * n[2], m[0] * n[1] + m[1] * n[3], m[2] * n[0] + m[3] * n[2], m[2] * n[1] + m[3] * n[3], m[4] * n[0] + m[5] * n[2] + n[4], m[4] * n[1] + m[5] * n[3] + n[5]];
  const ap = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  const hex = c => '#' + c.map(v => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0')).join('');
  async function colourIn(F, res, cs, vals, sp) {
    const n = vals.filter(v => typeof v === 'number');
    if (sp === 'Pattern' || n.length === 0) return null;
    if (sp?.idx) { const i = Math.max(0, Math.min(sp.hi, Math.round(n[0]))), b = sp.lut, k = sp.base; return k === 4 ? cmyk(b.slice(i * 4, i * 4 + 4)) : k === 1 ? [b[i] / 255, b[i] / 255, b[i] / 255] : [b[i * 3] / 255, b[i * 3 + 1] / 255, b[i * 3 + 2] / 255].map(v => v * 255).map(v => v / 255); }
    if (sp?.tint) { const t = n[0]; return [1 - t, 1 - t, 1 - t].map(v => Math.max(0, v)); }
    if (n.length >= 4) return cmyk(n); if (n.length === 3) return n; return [n[0], n[0], n[0]];
  }
  const cmyk = q => { const [c, m, y, k] = q.map(v => v > 1 ? v / 255 : v); return [(1 - c) * (1 - k), (1 - m) * (1 - k), (1 - y) * (1 - k)]; };
  async function spaceOf(F, res, name) {
    if (['DeviceRGB', 'RGB', 'DeviceGray', 'G', 'DeviceCMYK', 'CMYK', 'Pattern'].includes(name)) return name;
    const cs = await F.get((await F.get(res?.ColorSpace))?.[name]); if (!cs) return name;
    const arr = Array.isArray(cs) ? cs : [cs], kind = nm(arr[0]);
    if (kind === 'Indexed') { const baseCs = await F.get(arr[1]), bn = nm(Array.isArray(baseCs) ? baseCs[0] : baseCs), bk = bn === 'DeviceCMYK' ? 4 : bn === 'DeviceGray' ? 1 : bn === 'ICCBased' ? (+(await F.get(baseCs[1]))?.N || 3) : 3;
      let lut = await F.get(arr[3]); if (lut?.__stream != null) lut = await F.streamData(lut, lut.__stream); return { idx: true, base: bk, hi: +arr[2], lut: lut instanceof Uint8Array ? lut : new Uint8Array(0) }; }
    if (kind === 'Separation' || kind === 'DeviceN') return { tint: true };
    if (kind === 'Pattern') return 'Pattern';
    return name;
  }
  // A shading pattern's colours along it and its direction on the page: a gradient fill (two to five colours, across or
  // round), as Riptide lays one across the shape it fills
  async function fnAt(F, fn, t) {
    fn = await F.get(fn); if (Array.isArray(fn)) { const out = []; for (const f of fn) out.push(...await fnAt(F, f, t)); return out; }
    const ty = +fn?.FunctionType, dom = (await F.get(fn?.Domain)) || [0, 1]; t = Math.max(+dom[0], Math.min(+dom[1], t));
    if (ty === 2) { const c0 = (await F.get(fn.C0)) || [0], c1 = (await F.get(fn.C1)) || [1], n = +fn.N || 1, k = Math.pow((t - dom[0]) / ((dom[1] - dom[0]) || 1), n); return c0.map((v, i) => +v + (+c1[i] - +v) * k); }
    if (ty === 3) { const fs = (await F.get(fn.Functions)) || [], bs = ((await F.get(fn.Bounds)) || []).map(Number), en = ((await F.get(fn.Encode)) || []).map(Number), edges = [+dom[0], ...bs, +dom[1]];
      let i = 0; while (i < bs.length && t >= bs[i]) i++; const a = edges[i], b = edges[i + 1], e0 = en[i * 2] ?? 0, e1 = en[i * 2 + 1] ?? 1; return fnAt(F, fs[i], e0 + (t - a) / ((b - a) || 1) * (e1 - e0)); }
    if (ty === 0 && fn.__stream != null) { const d = await F.streamData(fn, fn.__stream), size = +((await F.get(fn.Size)) || [2])[0], nOut = (((await F.get(fn.Range)) || [0, 1]).length / 2) | 0, bps = +fn.BitsPerSample || 8;
      const i = Math.round((t - dom[0]) / ((dom[1] - dom[0]) || 1) * (size - 1)); const out = []; for (let c = 0; c < nOut; c++) out.push(bps === 8 ? (d[i * nOut + c] ?? 0) / 255 : bps === 16 ? (((d[(i * nOut + c) * 2] << 8) | d[(i * nOut + c) * 2 + 1]) / 65535) : 0); return out; }
    return [0, 0, 0];
  }
  async function gradOf(F, res, name, base) {
    const pat = await F.get((await F.get(res?.Pattern))?.[name]); if (!pat || +pat.PatternType !== 2) return null;
    const sh = await F.get(pat.Shading), ty = +sh?.ShadingType; if (ty !== 2 && ty !== 3) return null;
    const csv = await F.get(sh.ColorSpace), csn = nm(Array.isArray(csv) ? csv[0] : csv), n = csn === 'DeviceCMYK' ? 4 : csn === 'DeviceGray' ? 1 : csn === 'ICCBased' ? +(await F.get(csv[1]))?.N || 3 : 3;
    const col = v => n === 4 ? cmyk(v) : n === 1 ? [v[0], v[0], v[0]] : v.slice(0, 3);
    const dom = (await F.get(sh.Domain)) || [0, 1], at = async u => col(await fnAt(F, sh.Function, +dom[0] + (+dom[1] - +dom[0]) * u));
    const stops = []; for (const u of [0, .25, .5, .75, 1]) stops.push(await at(u));
    // the middle colours that a straight blend from the first to the last would not give
    const mids = [1, 2, 3].map(i => stops[i]).filter((c, j) => { const u = (j + 1) / 4, lin = stops[0].map((v, k) => v + (stops[4][k] - v) * u); return c.some((v, k) => Math.abs(v - lin[k]) > .03); });
    const m = mul(((await F.get(pat.Matrix)) || [1, 0, 0, 1, 0, 0]).map(Number), base), c = ((await F.get(sh.Coords)) || [0, 0, 1, 0]).map(Number);
    const p0 = ap(m, c[0], c[1]), p1 = ty === 2 ? ap(m, c[2], c[3]) : ap(m, c[3], c[4]);
    return { kind: ty === 2 ? 'linear' : 'radial', c0: stops[0], c1: stops[4], mids: mids.length === 3 ? [stops[1], stops[2], stops[3]] : mids.length ? [stops[2]] : [], angle: ty === 2 ? Math.atan2(p1[1] - p0[1], p1[0] - p0[0]) * 180 / Math.PI : 0 };
  }
  async function read(F, page, notes) {
    const items = [], fonts = new Map(), [x0, y0, x1, y1] = page.box.map(Number), W = Math.abs(x1 - x0), H = Math.abs(y1 - y0), rot = page.rot;
    // user space to the page's pixels, with the page's own turn
    let base = [K, 0, 0, -K, -Math.min(x0, x1) * K, Math.max(y0, y1) * K], PW = W * K, PH = H * K;
    if (rot === 90) { base = mul(base, [0, 1, -1, 0, PH, 0]); [PW, PH] = [PH, PW]; } else if (rot === 180) base = mul(base, [-1, 0, 0, -1, PW, PH]); else if (rot === 270) { base = mul(base, [0, -1, 1, 0, 0, PW]); [PW, PH] = [PH, PW]; }
    const st0 = { m: base, fill: [0, 0, 0], stroke: [0, 0, 0], fsp: 'DeviceGray', ssp: 'DeviceGray', lw: 1, cap: 0, join: 0, dash: [[], 0], ca: 1, CA: 1, font: null, fs: 12, tc: 0, tw: 0, th: 1, tl: 0, tr: 0, rise: 0 };
    let depth = 0;
    async function run(content, res, gs0) {
      if (++depth > 12) { depth--; return; }
      const L = lexer(content); let st = { ...gs0 }; const stack = [], ops = []; let path = [], cur = null, start = null, tm = [1, 0, 0, 1, 0, 0], tlm = tm, clipNote = false;
      const P = (x, y) => ap(st.m, x, y);
      const paint = (fill, stroke, eo) => {
        if (!path.length) return; const lw = st.lw * Math.sqrt(Math.abs(st.m[0] * st.m[3] - st.m[1] * st.m[2]));
        items.push({ kind: 'path', path, fill: fill ? st.fill : null, stroke: stroke ? st.stroke : null, eo, lw: Math.max(.1, lw), cap: st.cap, join: st.join,
          dash: st.dash[0].length ? st.dash[0].map(v => v * Math.sqrt(Math.abs(st.m[0] * st.m[3] - st.m[1] * st.m[2]))) : null, ca: st.ca, CA: st.CA, grad: fill ? st.fgrad || null : null });
        path = []; };
      const show = (s) => {
        const f = st.font; if (!f) return; const cs = codes(f, s);
        for (const q of cs) { const M = mul(tm, st.m), trm = mul([st.fs * st.th, 0, 0, st.fs, 0, st.rise], M), [gx, gy] = [trm[4], trm[5]];
          const adv = (q.w * f.scale * st.fs + st.tc + (q.space ? st.tw : 0)) * st.th;
          // where the next letter starts, on the page: the advance through the text's own matrix
          if (st.tr !== 3 && st.tr !== 7) items.push({ kind: 'glyph', ch: q.ch, x: gx, y: gy, ax: trm[0], ay: trm[1], bx: trm[2], by: trm[3], dx: adv * M[0], dy: adv * M[1], font: f, fill: st.tr === 1 ? st.stroke : st.fill, ca: st.ca });
          else if (q.ch.trim()) notes.add('hidden text (as in scanned pages)');
          tm = mul([1, 0, 0, 1, adv, 0], tm); }
      };
      for (;;) {
        const v = L.value(); if (v === undefined) break;
        if (!(v && typeof v === 'object' && 'op' in v && !(v instanceof Name))) { stack.push(v); continue; }
        const op = v.op, a = stack.splice(0), n = i => +a[i];
        try { switch (op) {
          case 'q': ops.push(st); st = { ...st, dash: [st.dash[0].slice(), st.dash[1]] }; break;
          case 'Q': if (ops.length) st = ops.pop(); break;
          case 'cm': st.m = mul([n(0), n(1), n(2), n(3), n(4), n(5)], st.m); break;
          case 'w': st.lw = n(0); break; case 'J': st.cap = n(0); break; case 'j': st.join = n(0); break; case 'd': st.dash = [(a[0] || []).map(Number), n(1) || 0]; break;
          case 'gs': { const g = await F.get((await F.get(res?.ExtGState))?.[nm(a[0])]); if (g) { if (g.ca != null) st.ca = +g.ca; if (g.CA != null) st.CA = +g.CA; if (g.LW != null) st.lw = +g.LW; if (g.SMask && !isName(g.SMask, 'None')) notes.add('soft masks (drawn without them)'); } break; }
          case 'g': st.fill = [n(0), n(0), n(0)]; st.fsp = 'DeviceGray'; st.fgrad = null; break; case 'G': st.stroke = [n(0), n(0), n(0)]; st.ssp = 'DeviceGray'; break;
          case 'rg': st.fill = [n(0), n(1), n(2)]; st.fsp = 'DeviceRGB'; st.fgrad = null; break; case 'RG': st.stroke = [n(0), n(1), n(2)]; st.ssp = 'DeviceRGB'; break;
          case 'k': st.fill = cmyk([n(0), n(1), n(2), n(3)]); st.fsp = 'DeviceCMYK'; st.fgrad = null; break; case 'K': st.stroke = cmyk([n(0), n(1), n(2), n(3)]); st.ssp = 'DeviceCMYK'; break;
          case 'cs': st.fsp = await spaceOf(F, res, nm(a[0])); st.fill = st.fsp === 'Pattern' ? null : [0, 0, 0]; break; case 'CS': st.ssp = await spaceOf(F, res, nm(a[0])); st.stroke = st.ssp === 'Pattern' ? null : [0, 0, 0]; break;
          case 'sc': case 'scn': { st.fgrad = null; const pn = a.find(x => x instanceof Name);
            if (pn && st.fsp === 'Pattern') { const g = await gradOf(F, res, pn.n, base); if (g) { st.fgrad = g; st.fill = g.c0; break; } notes.add('pattern fills (drawn grey)'); st.fill = [.6, .6, .6]; break; }
            const c = await colourIn(F, res, null, a, st.fsp); if (!c) notes.add('pattern fills (drawn grey)'); st.fill = c || [.6, .6, .6]; break; }
          case 'SC': case 'SCN': { const c = await colourIn(F, res, null, a, st.ssp); st.stroke = c || [.6, .6, .6]; break; }
          case 'm': cur = start = P(n(0), n(1)); path.push(['M', ...cur]); break;
          case 'l': cur = P(n(0), n(1)); path.push(['L', ...cur]); break;
          case 'c': { const p1 = P(n(0), n(1)), p2 = P(n(2), n(3)); cur = P(n(4), n(5)); path.push(['C', ...p1, ...p2, ...cur]); break; }
          case 'v': { const p2 = P(n(0), n(1)), c0 = cur || p2; cur = P(n(2), n(3)); path.push(['C', ...c0, ...p2, ...cur]); break; }
          case 'y': { const p1 = P(n(0), n(1)); cur = P(n(2), n(3)); path.push(['C', ...p1, ...cur, ...cur]); break; }
          case 'h': if (start) { path.push(['Z']); cur = start; } break;
          case 're': { const x = n(0), y = n(1), w = n(2), h = n(3); const q = [P(x, y), P(x + w, y), P(x + w, y + h), P(x, y + h)]; path.push(['M', ...q[0]], ['L', ...q[1]], ['L', ...q[2]], ['L', ...q[3]], ['Z']); cur = start = q[0]; items.rects = (items.rects || 0) + 1; break; }
          case 'S': paint(false, true, false); break; case 's': path.push(['Z']); paint(false, true, false); break;
          case 'f': case 'F': paint(true, false, false); break; case 'f*': paint(true, false, true); break;
          case 'B': paint(true, true, false); break; case 'B*': paint(true, true, true); break;
          case 'b': path.push(['Z']); paint(true, true, false); break; case 'b*': path.push(['Z']); paint(true, true, true); break;
          case 'n': path = []; break;
          case 'W': case 'W*': { if (!clipNote) { const r = boxOfPath(path); if (r && (r.w < PW * .97 || r.h < PH * .97)) { notes.add('clipping (shapes drawn whole)'); clipNote = true; } } break; }
          case 'sh': notes.add('gradient shadings'); break;
          case 'BT': tm = tlm = [1, 0, 0, 1, 0, 0]; break;
          case 'Tf': { const fr = (await F.get(res?.Font))?.[nm(a[0])]; st.font = fr ? await fontOf(F, fr, fonts) : null; st.fs = n(1); if (st.font?.type3) notes.add('letters drawn as pictures (Type 3 fonts, kept as text)'); break; }
          case 'Tc': st.tc = n(0); break; case 'Tw': st.tw = n(0); break; case 'Tz': st.th = n(0) / 100; break; case 'TL': st.tl = n(0); break; case 'Tr': st.tr = n(0); break; case 'Ts': st.rise = n(0); break;
          case 'Td': tm = tlm = mul([1, 0, 0, 1, n(0), n(1)], tlm); break;
          case 'TD': st.tl = -n(1); tm = tlm = mul([1, 0, 0, 1, n(0), n(1)], tlm); break;
          case 'Tm': tm = tlm = [n(0), n(1), n(2), n(3), n(4), n(5)]; break;
          case 'T*': tm = tlm = mul([1, 0, 0, 1, 0, -st.tl], tlm); break;
          case 'Tj': if (a[0] instanceof Uint8Array) show(a[0]); break;
          case "'": tm = tlm = mul([1, 0, 0, 1, 0, -st.tl], tlm); if (a[0] instanceof Uint8Array) show(a[0]); break;
          case '"': st.tw = n(0); st.tc = n(1); tm = tlm = mul([1, 0, 0, 1, 0, -st.tl], tlm); if (a[2] instanceof Uint8Array) show(a[2]); break;
          case 'TJ': for (const e of a[0] || []) { if (e instanceof Uint8Array) show(e); else if (typeof e === 'number') tm = mul([1, 0, 0, 1, -e / 1000 * st.fs * st.th, 0], tm); } break;
          case 'Do': { const xr = (await F.get(res?.XObject))?.[nm(a[0])], xo = await F.get(xr); if (!xo) break;
            if (isName(xo.Subtype, 'Image')) items.push({ kind: 'image', obj: xo, ref: xr, m: st.m.slice(), ca: st.ca, fill: st.fill });
            else if (isName(xo.Subtype, 'Form')) { const body = await F.streamData(xo, xo.__stream), fm = (await F.get(xo.Matrix)) || [1, 0, 0, 1, 0, 0];
              const saved = st; st = { ...st, m: mul(fm.map(Number), st.m) }; await run(body, (await F.get(xo.Resources)) || res, st); st = saved; }
            break; }
          case 'BI': { // an inline picture: skipped to its end
            notes.add('pictures written into the page itself (left out)'); let k = L.i; while (k < content.length - 2 && !(WS.has(content[k]) && content[k + 1] === 69 && content[k + 2] === 73 && (k + 3 >= content.length || WS.has(content[k + 3])))) k++; L.i = k + 3; break; }
          default: break;
        } } catch (e) { notes.add('parts the reader could not follow'); }
      }
      depth--;
    }
    const contents = await F.get(page.node.Contents), list = Array.isArray(contents) ? contents : [page.node.Contents]; const parts = [];
    for (const r of list) { const s = await F.get(r); if (s?.__stream != null) parts.push(await F.streamData(s, s.__stream)); }
    const all = new Uint8Array(parts.reduce((t, p) => t + p.length + 1, 0)); let at = 0; for (const p of parts) { all.set(p, at); at += p.length; all[at++] = 10; }
    await run(all, page.res, st0);
    return { items, PW, PH };
  }
  function boxOfPath(path) { let a = Infinity, b2 = Infinity, c = -Infinity, d = -Infinity; for (const s of path) for (let k = 1; k + 1 < s.length; k += 2) { a = Math.min(a, s[k]); b2 = Math.min(b2, s[k + 1]); c = Math.max(c, s[k]); d = Math.max(d, s[k + 1]); } return a <= c ? { x: a, y: b2, w: c - a, h: d - b2 } : null; }

  // ----- pictures -----
  async function pictureOf(F, it, cache) {
    const key = it.ref instanceof Ref ? it.ref.n : null; if (key != null && cache.has(key)) return cache.get(key);
    const o = it.obj, w = +o.Width, h = +o.Height, raw = await F.streamData(o, o.__stream, true), data = await F.decode(o, raw, ['DCTDecode', 'DCT', 'JPXDecode', 'CCITTFaxDecode', 'JBIG2Decode']);
    let url = null;
    if (data.kind === 'DCTDecode' || data.kind === 'DCT') url = await blobUrl(new Blob([data], { type: 'image/jpeg' }));
    else if (data.kind) { url = null; }
    else { const bpc = +o.BitsPerComponent || 8, mask = o.ImageMask === true, cs = mask ? null : await F.get(o.ColorSpace), csn = nm(Array.isArray(cs) ? cs[0] : cs) || 'DeviceGray';
      const ix = csn === 'Indexed' ? await (async () => { const bcs = await F.get(cs[1]), bn = nm(Array.isArray(bcs) ? bcs[0] : bcs); let lut = await F.get(cs[3]); if (lut?.__stream != null) lut = await F.streamData(lut, lut.__stream); return { k: bn === 'DeviceCMYK' ? 4 : bn === 'DeviceGray' ? 1 : bn === 'ICCBased' ? +(await F.get(bcs[1]))?.N || 3 : 3, lut }; })() : null;
      const nc = mask ? 1 : ix ? 1 : csn === 'DeviceRGB' || csn === 'CalRGB' ? 3 : csn === 'DeviceCMYK' ? 4 : csn === 'ICCBased' ? +(await F.get(cs[1]))?.N || 3 : 1;
      const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d'), im = g.createImageData(w, h), px = im.data, row = Math.ceil(w * nc * bpc / 8);
      const sample = (y, x, c) => { if (bpc === 8) return data[y * row + x * nc + c] ?? 0; const bit = (x * nc + c) * bpc, byte = data[y * row + (bit >> 3)] ?? 0; return ((byte >> (8 - bpc - (bit & 7))) & ((1 << bpc) - 1)) * 255 / ((1 << bpc) - 1); };
      const dec = (await F.get(o.Decode)) || null, inv = mask ? !(dec && +dec[0] === 1) : false, fc = it.fill || [0, 0, 0];
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const p = (y * w + x) * 4;
        if (mask) { const on = (sample(y, x, 0) < 128) !== !inv; px[p] = fc[0] * 255; px[p + 1] = fc[1] * 255; px[p + 2] = fc[2] * 255; px[p + 3] = on ? 255 : 0; continue; }
        if (ix) { const i = Math.round(bpc === 8 ? sample(y, x, 0) : sample(y, x, 0) * ((1 << bpc) - 1) / 255), L2 = ix.lut, k = ix.k; const c = k === 4 ? cmyk([...L2.slice(i * 4, i * 4 + 4)].map(v => v / 255)).map(v => v * 255) : k === 1 ? [L2[i], L2[i], L2[i]] : [L2[i * 3], L2[i * 3 + 1], L2[i * 3 + 2]];
          px[p] = c[0]; px[p + 1] = c[1]; px[p + 2] = c[2]; px[p + 3] = 255; continue; }
        if (nc === 4) { const c = cmyk([0, 1, 2, 3].map(k => sample(y, x, k) / 255)); px[p] = c[0] * 255; px[p + 1] = c[1] * 255; px[p + 2] = c[2] * 255; }
        else if (nc === 3) { px[p] = sample(y, x, 0); px[p + 1] = sample(y, x, 1); px[p + 2] = sample(y, x, 2); }
        else { const v = sample(y, x, 0); px[p] = px[p + 1] = px[p + 2] = v; }
        px[p + 3] = 255; }
      g.putImageData(im, 0, 0); url = cv.toDataURL('image/png'); }
    // its see-through, from its own soft mask
    const sm = await F.get(o.SMask); if (url && sm?.__stream != null) { try {
      const md = await F.streamData(sm, sm.__stream), mw = +sm.Width, mh = +sm.Height, img = await loadImg(url), cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d'); g.drawImage(img, 0, 0, w, h);
      const id = g.getImageData(0, 0, w, h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) id.data[(y * w + x) * 4 + 3] = md[Math.min(mh - 1, Math.floor(y * mh / h)) * mw + Math.min(mw - 1, Math.floor(x * mw / w))] ?? 255;
      g.putImageData(id, 0, 0); url = cv.toDataURL('image/png'); } catch (_) { /* opaque */ } }
    const out = url ? { url, w, h, jpx: false } : { url: null, w, h, jpx: true }; if (key != null) cache.set(key, out); return out;
  }
  const blobUrl = b => new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(b); });
  const loadImg = u => new Promise((r, j) => { const i = new Image(); i.onload = () => r(i); i.onerror = j; i.src = u; });

  // ----- lines of text from the letters -----
  // Letters one after another on one baseline are one line, whatever their look: the look most of them have is the
  // line's, and the rest are styled words (marks.js) in their own font, weight, slant, colour or size
  const lookKey = g => g.font.family + '|' + g.font.weight + '|' + g.font.italic + '|' + hex(g.fill || [0, 0, 0]) + '|' + r2(Math.hypot(g.bx, g.by));
  function lines(glyphs) {
    const out = []; let cur = null;
    for (const g of glyphs) {
      const size = Math.hypot(g.bx, g.by), ang = Math.atan2(g.ay, g.ax), ux = Math.cos(ang), uy = Math.sin(ang), key = lookKey(g), blank = !g.ch.trim();
      if (cur && Math.abs(cur.ang - ang) < .01) {
        const dx = g.x - cur.ex, dy = g.y - cur.ey, along = dx * ux + dy * uy, ox = g.x - cur.x, oy = g.y - cur.y, across = -ox * uy + oy * ux, big = Math.max(cur.big, size);
        if (Math.abs(across) < big * .3 && along > -big * .35 && along < big * 1.2) {
          if (!cur.chars.some(c => c.ch.trim())) { if (!blank) { cur.chars = []; cur.x = g.x; cur.y = g.y; } }
          else if (along > size * .18 && !blank && !/\s$/.test(cur.chars[cur.chars.length - 1].ch)) cur.chars.push({ ch: ' ', g: cur.chars[cur.chars.length - 1].g });
          cur.chars.push({ ch: g.ch, g }); cur.ex = g.x + g.dx; cur.ey = g.y + g.dy; cur.big = big; if (!blank) { cur.ix = cur.ex; cur.iy = cur.ey; } continue; }
      }
      cur = { ang, x: g.x, y: g.y, ex: g.x + g.dx, ey: g.y + g.dy, ix: blank ? g.x : g.x + g.dx, iy: blank ? g.y : g.y + g.dy, big: size, chars: [{ ch: g.ch, g }] };
      out.push(cur);
    }
    return out.map(l => {
      while (l.chars.length && !l.chars[l.chars.length - 1].ch.trim()) l.chars.pop();
      const tally = new Map(); for (const c of l.chars) if (c.ch.trim()) { const k = lookKey(c.g); tally.set(k, (tally.get(k) || 0) + c.ch.length); }
      const mainKey = [...tally.entries()].sort((x, y) => y[1] - x[1])[0]?.[0], main = l.chars.find(c => lookKey(c.g) === mainKey)?.g || l.chars[0]?.g;
      let text = '', marks = [];
      for (const c of l.chars) { const a0 = text.length; text += c.ch; const k = lookKey(c.g); if (k === mainKey) continue; const m = {}, f = c.g.font, sz = Math.hypot(c.g.bx, c.g.by), msz = Math.hypot(main.bx, main.by);
        if (f.weight !== main.font.weight) m.weight = f.weight; if (f.italic !== main.font.italic) m.italic = f.italic; if (f.family !== main.font.family) m.font = f.family;
        if (hex(c.g.fill || [0, 0, 0]) !== hex(main.fill || [0, 0, 0])) m.fill = hex(c.g.fill || [0, 0, 0]); if (Math.abs(sz - msz) > .5) m.size = r2(sz);
        const last = marks[marks.length - 1]; if (last && last.b === a0 && JSON.stringify({ ...last, a: 0, b: 0 }) === JSON.stringify({ ...m, a: 0, b: 0 })) last.b = text.length; else if (Object.keys(m).length) marks.push({ a: a0, b: text.length, ...m }); }
      const size = main ? Math.hypot(main.bx, main.by) : 12;
      return { key: mainKey, font: main.font, fill: main.fill || [0, 0, 0], ca: main.ca, size, ang: l.ang, x: l.x, y: l.y, text, marks, w: Math.hypot(l.ix - l.x, l.iy - l.y), sx: Math.hypot(main.ax, main.ay) / (size || 1) };
    }).filter(l => l.text.trim());
  }
  // lines one under another, alike and at an even step, as one paragraph
  function paragraphs(ls) {
    const out = [];
    for (const l of ls) { const p = out[out.length - 1];
      if (p && !p.ang && !l.ang && p.key === l.key && p.lines.length < 60 && !l.marks.some(m => m.size) && !p.lines.some(q => q.marks.some(m => m.size))) { const last = p.lines[p.lines.length - 1], step = l.y - last.y;
        const leftOk = Math.abs(l.x - p.lines[0].x) < Math.max(3, l.size * .3), stepOk = step > l.size * .9 && step < l.size * 1.9 && (p.step == null || Math.abs(step - p.step) < l.size * .08);
        if (leftOk && stepOk) { p.step = step; p.lines.push(l); continue; } }
      out.push({ key: l.key, size: l.size, ang: l.ang, lines: [l], step: null, font: l.font, fill: l.fill, ca: l.ca, sx: l.sx });
    }
    return out;
  }

  // ----- placing -----
  async function place(bytes, name = 'document.pdf') {
    const F = await open(bytes), pages = await pagesOf(F); if (!pages.length) throw new Error('it has no pages');
    commit(); const h0 = hi, empty = !S.layers.length, gap = 80, top0 = empty ? gap : S.h + gap, notes = new Set(), made = [], frames = [], pics = new Map();
    let ox = gap, maxH = 0, texts = 0, shapes = 0, pictures = 0, fields = 0;
    const ctx = document.createElement('canvas').getContext('2d');
    for (let pi = 0; pi < pages.length && pi < 200; pi++) {
      let R; try { R = await read(F, pages[pi], notes); } catch (e) { notes.add(`page ${pi + 1} (could not be read)`); continue; }
      const { items, PW, PH } = R, fx = ox, fy = top0;
      const page = makeLayer('group', { x: fx + PW / 2, y: fy + PH / 2, w: PW, h: PH, ax: fx + PW / 2, ay: fy + PH / 2, w0: PW, h0: PH, frame: true, clip: true, ffill: '#ffffff' }, `Page ${pi + 1}`);
      frames.push(page); ox += PW + gap; maxH = Math.max(maxH, PH);
      const put = (type, p, nmm) => { const L = makeLayer(type, p, nmm); L.parent = page.id; made.push(L); return L; };
      // in the page's own drawing order: shapes, pictures, and the text gathered into lines where it comes
      let glyphs = [];
      const flushText = async () => { if (!glyphs.length) return; const ps = paragraphs(lines(glyphs)); glyphs = [];
        const want = new Map(); for (const q of ps) for (const l of q.lines) for (const f of [l.font, ...l.marks.filter(m => m.font || m.weight || m.italic != null).map(m => ({ family: m.font || l.font.family, weight: m.weight || l.font.weight, italic: m.italic ?? l.font.italic }))])
          want.set(f.family + f.weight + f.italic, { type: 'text', p: { font: f.family, weight: f.weight, italic: f.italic }, keys: {} });
        try { await Fonts.ready([...want.values()]); } catch (_) { /* the nearest */ }
        for (const q of ps) { const first = q.lines[0], text = q.lines.map(l => l.text).join('\n'), lineh = q.step ? Math.round(q.step / q.size * 1000) / 10 : 110;
          const marks = []; let at = 0; for (const l of q.lines) { for (const m of l.marks) marks.push({ ...m, a: m.a + at, b: m.b + at }); at += l.text.length + 1; }
          const p = { text, size: r2(q.size), font: q.font.family, weight: q.font.weight, italic: q.font.italic, fill: hex(q.fill), align: 'left', lineh: Math.max(60, lineh), opacity: q.ca ?? 1, strokeWidth: 0, x: 0, y: 0, ...(marks.length ? { marks } : {}), ...(Math.abs(q.sx - 1) > .03 ? { sx: r2(q.sx) } : {}) };
          setFont(ctx, p); const ls = text.split('\n'); let w = Math.max(1, ...lineWidths(ctx, p, ls));
          // letters a little wider or narrower than the file's: spaced to the file's line, so columns keep their place
          if (q.lines.length === 1 && !marks.length && text.length > 1 && first.w > 0 && Math.abs(first.w - w) / w < .15 && Math.abs(first.w - w) > 1) { p.spacing = r2((first.w - w) / (text.length - 1)); setFont(ctx, p); w = Math.max(1, ...lineWidths(ctx, p, ls)); }
          // the first line's baseline where the file has it: the layer's middle above it by the line's own place and descent, turned with the text
          const Y = lineYs(p, ls), b0 = Marks.baseOf(ctx, ctx.font), down = -(Y.ys[0] + (Y.sc ? Y.sc[0] : 1) * b0), ux = Math.cos(q.ang), uy = Math.sin(q.ang), dxn = -uy, dyn = ux, along = w / 2;
          const cx = first.x + ux * along + dxn * down, cy = first.y + uy * along + dyn * down;
          put('text', { ...p, x: r2(page._ox + cx), y: r2(page._oy + cy), rotation: r2(q.ang * 180 / Math.PI) }, ls[0].slice(0, 40) || 'Text'); texts++; }
      };
      page._ox = fx; page._oy = fy;
      // shapes one after another in the same look are one layer
      let run = null;
      const flushShapes = () => { if (!run) return; const R2 = run; run = null; const b2 = R2.box; if (!b2) return;
        const isRect = R2.paths.length === 1 && rectOf(R2.paths[0]) && !R2.stroke, bw = Math.max(1, b2.w), bh = Math.max(1, b2.h), G = R2.grad;
        const gradLook = G ? { grad: G.kind, fill2: hex(G.c1), gradAngle: r2(G.angle), ...Object.fromEntries(G.mids.map((c, i) => ['mid' + (i + 1), hex(c)])) } : {};
        if (isRect && R2.fill && b2.w >= PW * .98 && b2.h >= PH * .98 && hex(R2.fill) === '#ffffff') return;   // the page's own white
        // see-through: the layer's when fill and line share it, each colour's own when they differ
        const aa = (c, al) => hex(c) + (al < .999 ? Math.round(Math.max(0, al) * 255).toString(16).padStart(2, '0') : ''), same = !R2.fill || !R2.stroke || Math.abs(R2.ca - R2.CA) < .01;
        const look = { fill: R2.fill ? (same ? hex(R2.fill) : aa(R2.fill, R2.ca)) : '#000000', stroke: R2.stroke ? (same ? hex(R2.stroke) : aa(R2.stroke, R2.CA)) : '#000000', strokeWidth: R2.stroke ? r2(R2.lw) : 0, opacity: same ? (R2.fill ? R2.ca : R2.CA) : 1 };
        Object.assign(look, gradLook);
        if (isRect) { put('rect', { ...look, x: r2(page._ox + b2.x + b2.w / 2), y: r2(page._oy + b2.y + b2.h / 2), w: r2(b2.w), h: r2(b2.h), radius: 0 }, 'Box'); shapes++; return; }
        const d = R2.paths.map(p => p.map(s => s[0] + s.slice(1).map(v => r2(v)).join(' ')).join(' ')).join(' ');
        const extra = {}; if (R2.stroke) { extra.cap = ['butt', 'round', 'square'][R2.cap] || 'butt'; extra.join = ['miter', 'round', 'bevel'][R2.join] || 'miter';
          if (R2.dash?.length) { const w = R2.lw, dv = R2.dash, c = extra.cap !== 'butt' ? w : 0;
            if (dv[0] < .01 && dv.length >= 2) Object.assign(extra, { dashKind: 'dot', dashGap: r2(Math.max(0, dv[1] - w)) }); else Object.assign(extra, { dashKind: 'dash', dash: r2(dv[0] + c), dashGap: r2(Math.max(0, (dv[1] ?? dv[0]) - c)) }); } }
        put('path', { ...look, ...extra, x: r2(page._ox + b2.x + bw / 2), y: r2(page._oy + b2.y + bh / 2), w: r2(bw), h: r2(bh), vb: `${r2(b2.x)} ${r2(b2.y)} ${r2(bw)} ${r2(bh)}`, pathd: d, pfill: !!R2.fill, prule: R2.eo ? 'evenodd' : 'nonzero' }, R2.fill ? 'Shape' : 'Line'); shapes++; };
      for (const it of items) {
        if (it.kind === 'glyph') { glyphs.push(it); continue; }
        await flushText();
        if (it.kind === 'path') { const look = JSON.stringify([it.fill, it.stroke, it.lw, it.cap, it.join, it.dash, it.ca, it.CA, it.eo, it.grad]), bx = boxOfPath(it.path);
          if (run && run.look === look && run.paths.length < 400) { run.paths.push(it.path); const a = run.box; run.box = { x: Math.min(a.x, bx.x), y: Math.min(a.y, bx.y), w: Math.max(a.x + a.w, bx.x + bx.w) - Math.min(a.x, bx.x), h: Math.max(a.y + a.h, bx.y + bx.h) - Math.min(a.y, bx.y) }; continue; }
          flushShapes(); if (!bx) continue; run = { look, paths: [it.path], box: bx, ...it }; continue; }
        flushShapes();
        if (it.kind === 'image') { let q; try { q = await pictureOf(F, it, pics); } catch (_) { q = null; }
          const m = it.m, [ax, ay] = ap(m, 0, 1), [bx2, by2] = ap(m, 1, 1), [cx2, cy2] = ap(m, 0, 0), w = Math.hypot(bx2 - ax, by2 - ay), h = Math.hypot(cx2 - ax, cy2 - ay), mx = (bx2 + cx2) / 2, my = (by2 + cy2) / 2, rot = Math.atan2(by2 - ay, bx2 - ax) * 180 / Math.PI;
          if (!q?.url) { notes.add('pictures in a kind the browser cannot show (grey boxes)'); put('rect', { x: r2(page._ox + mx), y: r2(page._oy + my), w: r2(w), h: r2(h), rotation: r2(rot), fill: '#d9d9d9', strokeWidth: 0, radius: 0 }, 'Picture this browser cannot show'); continue; }
          const blob = await (await fetch(q.url)).blob(), ids = await addAssets([new File([blob], `${name.replace(/\.pdf$/i, '')} picture.${blob.type === 'image/jpeg' ? 'jpg' : 'png'}`, { type: blob.type })]);
          if (ids[0] == null) continue; const det = (bx2 - ax) * (cy2 - ay) - (by2 - ay) * (cx2 - ax);
          put('image', { asset: ids[0], x: r2(page._ox + mx), y: r2(page._oy + my), w: r2(w), h: r2(h), rotation: r2(rot), opacity: it.ca ?? 1, radius: 0, ...(det < 0 ? { sy: -1 } : {}) }, 'Picture'); pictures++; }
      }
      flushShapes(); await flushText();
      try { fields += await fieldsOf(F, pages[pi], put, page._ox, page._oy); } catch (e) { notes.add('some form fields'); }
    }
    if (pages.length > 200) notes.add(`pages after 200 (${pages.length - 200} left out)`);
    if (!frames.length) throw new Error('none of its pages could be read');
    // the canvas grows to hold the pages where they were laid (never moving what was there)
    const Wd = ox; if (empty) { S.w = Math.min(8192, Math.round(Wd)); S.h = Math.min(8192, Math.round(maxH + 2 * gap)); } else { S.w = Math.min(8192, Math.max(S.w, Math.round(Wd))); S.h = Math.min(8192, Math.round(top0 + maxH + gap)); }
    tidyGroups(); setSelection(frames.map(F2 => F2.id)); refresh(true); commit();
    if (hi > h0 + 1) { hist.splice(h0 + 1, hi - h0 - 1); hi = h0 + 1; updateHistoryButtons(); }
    const left = [...notes];
    status(`Placed ${name}: ${frames.length} page${frames.length === 1 ? '' : 's'} as frames, ${texts} text layers, ${shapes} shapes, ${pictures} pictures${fields ? `, ${fields} form field${fields === 1 ? '' : 's'}` : ''}` + (left.length ? `; not kept: ${left.slice(0, 3).join(', ')}${left.length > 3 ? '…' : ''}` : ''));
    return { pages: frames.length, frames: frames.map(F2 => F2.name), text_layers: texts, shapes, pictures, form_fields: fields, not_kept: left };
  }
  // ----- form fields: each widget on the page as a layer that is a form field again (pdfform.js) -----
  const txt = v => v instanceof Uint8Array ? (v[0] === 254 && v[1] === 255 ? (() => { let o = ''; for (let i = 2; i + 1 < v.length; i += 2) o += String.fromCharCode(v[i] << 8 | v[i + 1]); return o; })()
    : v[0] === 239 && v[1] === 187 && v[2] === 191 ? new TextDecoder().decode(v.subarray(3)) : latin(v)) : typeof v === 'string' ? v : v instanceof Name ? v.n : '';
  const mkColour = a => !Array.isArray(a) || !a.length ? null : a.length === 1 ? hex([+a[0], +a[0], +a[0]]) : a.length === 3 ? hex(a.map(Number)) : a.length === 4 ? hex([0, 1, 2].map(i => (1 - +a[i]) * (1 - +a[3]))) : null;
  async function fieldsOf(F, pg, put, ox, oy) {
    const annots = await F.get(pg.node.Annots); if (!Array.isArray(annots) || typeof PdfForm === 'undefined') return 0;
    const [x0, y0, x1, y1] = pg.box.map(Number), W = Math.abs(x1 - x0), H = Math.abs(y1 - y0), rot = pg.rot;
    let base = [K, 0, 0, -K, -Math.min(x0, x1) * K, Math.max(y0, y1) * K], PW = W * K, PH = H * K;
    if (rot === 90) { base = mul(base, [0, 1, -1, 0, PH, 0]); [PW, PH] = [PH, PW]; } else if (rot === 180) base = mul(base, [-1, 0, 0, -1, PW, PH]); else if (rot === 270) { base = mul(base, [0, -1, 1, 0, 0, PW]); [PW, PH] = [PH, PW]; }
    let n = 0; const sets = new Map();
    for (const ref of annots) {
      const a = await F.get(ref); if (!a || !isName(a.Subtype, 'Widget')) continue;
      // the field is the widget or the parents above it: kind, flags and value come down from them, names join with dots
      const chain = []; for (let d = a, k = 0; d && k < 8; k++) { chain.push(d); d = d.Parent ? await F.get(d.Parent) : null; }
      const inh = async key => { for (const x of chain) if (x[key] != null) return F.get(x[key]); return null; };
      const FT = nm(await inh('FT')); if (!['Tx', 'Btn', 'Ch'].includes(FT)) continue;
      const ff = +(await inh('Ff')) || 0, parts = []; for (const x of chain) if (x.T != null) parts.unshift(txt(await F.get(x.T)));
      const R = (await F.get(a.Rect)) || []; if (R.length < 4) continue;
      const pts = [[+R[0], +R[1]], [+R[2], +R[3]], [+R[0], +R[3]], [+R[2], +R[1]]].map(([x, y]) => [base[0] * x + base[2] * y + base[4], base[1] * x + base[3] * y + base[5]]);
      const l = Math.min(...pts.map(q => q[0])), t = Math.min(...pts.map(q => q[1])), w = Math.max(...pts.map(q => q[0])) - l, h = Math.max(...pts.map(q => q[1])) - t; if (w < 1 || h < 1) continue;
      const p = { ffName: parts.join('.') || `Field ${n + 1}`, ffNeeded: !!(ff & 2) };
      if (FT === 'Tx') Object.assign(p, { ffKind: ff & 4096 ? 'lines' : 'text', ffValue: txt(await inh('V')) });
      else if (FT === 'Ch') { const opt = (await inh('Opt')) || [], list = [];
        for (let o of opt) { o = await F.get(o); list.push(Array.isArray(o) ? txt(await F.get(o[1] ?? o[0])) : txt(o)); }
        const V = await inh('V'); Object.assign(p, { ffKind: 'choice', ffOptions: list.join(', '), ffValue: Array.isArray(V) ? txt(await F.get(V[0])) : txt(V) }); }
      else { if (ff & 65536) continue;   // a push button does nothing a form keeps
        const radio = !!(ff & 32768), N = await F.get((await F.get(a.AP))?.N), on = N && typeof N === 'object' && !(N instanceof Uint8Array) ? Object.keys(N).find(k => k !== 'Off' && !/^(Length|Type|Subtype|BBox|Resources|Filter|Matrix)$/.test(k)) : null;
        const AS = nm(await F.get(a.AS)), V = nm(await inh('V'));
        Object.assign(p, { ffKind: radio ? 'radio' : 'check', ffOn: AS ? AS !== 'Off' : V != null && V !== 'Off', ...(radio ? { ffValue: on || `Choice ${(sets.get(p.ffName) || 0) + 1}` } : {}) });
        if (radio) sets.set(p.ffName, (sets.get(p.ffName) || 0) + 1); }
      const da = txt(await inh('DA')), sz = /([\d.]+)\s+Tf/.exec(da); if (['text', 'lines', 'choice'].includes(p.ffKind) && sz && +sz[1] > 0) p.ffSize = r2(+sz[1] * K);
      // its look from the reader's own colours for it: background and border, or nothing over the page's drawing
      const MK = (await F.get(a.MK)) || {}, bg = mkColour(await F.get(MK.BG)), bc = mkColour(await F.get(MK.BC)), bw = +((await F.get(a.BS))?.W ?? 1) * K;
      const round = p.ffKind === 'radio';
      put(round ? 'ellipse' : 'rect', { x: r2(ox + l + w / 2), y: r2(oy + t + h / 2), w: r2(w), h: r2(h), fill: bg || '#ffffff00', stroke: bc || '#00000000', strokeWidth: bc ? r2(Math.max(.5, bw)) : 0, ...(round ? {} : { radius: 0 }), ...p }, p.ffName.slice(0, 40));
      n++;
    }
    return n;
  }
  // a path that is one box along the page's edges
  function rectOf(p) { if (p.length !== 5 || p[0][0] !== 'M' || p[4][0] !== 'Z' || p.slice(1, 4).some(s => s[0] !== 'L')) return false; const q = p.slice(0, 4).map(s => [s[1], s[2]]);
    for (let k = 0; k < 4; k++) { const a = q[k], b2 = q[(k + 1) % 4]; if (Math.abs(a[0] - b2[0]) > .01 && Math.abs(a[1] - b2[1]) > .01) return false; } return true; }

  // ----- in -----
  const takes = f => /\.pdf$/i.test(f.name) || f.type === 'application/pdf';
  async function openFiles(files) {
    for (const f of files.filter(takes)) { try { await place(new Uint8Array(await f.arrayBuffer()), f.name); } catch (e) { UI.alert('Could not place ' + f.name, e.message); } }
    const rest = files.filter(f => !takes(f)); if (rest.length) await importAt(rest);
  }
  (window.FILE_OPENERS ||= []).push({ takes, open: openFiles, accept: '.pdf' });
  COMMANDS.push({ group: 'File', label: 'Place a PDF as pages (text, shapes and pictures to edit)…', keys: [], run: () => { const inp = Object.assign(document.createElement('input'), { type: 'file', accept: '.pdf,application/pdf' }); inp.onchange = () => inp.files.length && openFiles([...inp.files]); inp.click(); } });
  if (typeof LIVE !== 'undefined') Object.assign(LIVE.ops, {
    place_pdf: async a => { const bytes = a?.url ? new Uint8Array(await (await fetch(a.url)).arrayBuffer()) : Uint8Array.from(atob(a?.pdf || ''), c => c.charCodeAt(0)); if (!bytes.length) throw new Error('give the PDF as pdf (base64) or url'); return { ok: true, ...(await place(bytes, a?.name || 'document.pdf')) }; },
  });
  return { place, open, pagesOf, read };
})();
