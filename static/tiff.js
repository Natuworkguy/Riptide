// ---------- TIFF pictures ----------
// TIFF is what scanners, print work and photo programs save: often 16 bits a colour, sometimes CMYK, with LZW,
// Deflate or PackBits compression. Where the browser shows a TIFF itself (with the system's colour handling), that is
// used; where it cannot, Riptide reads it: strips or tiles, chunky or planar, 1, 2, 4, 8, 16 or 32 bits a sample
// (whole numbers or floating point), grey, RGB, palette, CMYK or YCbCr, with or without alpha, uncompressed or
// with LZW, Deflate, PackBits or JPEG compression, and the predictors, turned the way the file says to stand. The
// first full-size page is the picture; it comes in as a picture of its own like any other.
const Tiff = (() => {
  const is = f => /\.tiff?$/i.test(f?.name || '') || f?.type === 'image/tiff';
  const NOTE = new Map();
  const inflate = async u8 => new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
  // LZW as TIFF writes it: codes read high bit first, the code width growing one code early
  function unlzw(src, size) {
    const out = new Uint8Array(size), pre = new Int32Array(4096), suf = new Uint8Array(4096), len = new Int32Array(4096), first = new Uint8Array(4096);
    for (let i = 0; i < 256; i++) { pre[i] = -1; suf[i] = i; len[i] = 1; first[i] = i; }
    let o = 0, bit = 0, width = 9, next = 258, prev = -1; const nb = src.length * 8;
    const emit = c => { const n = len[c]; if (o + n > size) { let k = c, l = n; while (l > 0) { if (o + l - 1 < size) out[o + l - 1] = suf[k]; k = pre[k]; l--; } o = size; return; }
      let k = c; for (let i = o + n - 1; i >= o; i--) { out[i] = suf[k]; k = pre[k]; } o += n; };
    while (o < size && bit + width <= nb) {
      let c = 0; for (let i = 0; i < width; i++, bit++) c = (c << 1) | ((src[bit >> 3] >> (7 - (bit & 7))) & 1);
      if (c === 257) break;
      if (c === 256) { width = 9; next = 258; prev = -1; continue; }
      if (prev < 0) { if (c > 255) break; emit(c); prev = c; continue; }
      if (c < next) { emit(c); if (next < 4096) { pre[next] = prev; suf[next] = first[c]; len[next] = len[prev] + 1; first[next] = first[prev]; next++; } }
      else if (c === next && next < 4096) { pre[next] = prev; suf[next] = first[prev]; len[next] = len[prev] + 1; first[next] = first[prev]; next++; emit(c); }
      else break;
      prev = c;
      if (next + 1 >= (1 << width) && width < 12) width++;
    }
    return out;
  }
  function unpackbits(src, size) { const o = new Uint8Array(size); let i = 0, j = 0;
    while (i < src.length && j < size) { const n = (src[i++] << 24) >> 24; if (n >= 0) { for (let k = 0; k <= n && j < size; k++) o[j++] = src[i++]; } else if (n !== -128) { const v = src[i++]; for (let k = 0; k <= -n && j < size; k++) o[j++] = v; } }
    return o; }
  // the native way first; a TIFF the browser shows itself is shown as the system colour-manages it
  async function native(f) {
    try { const b = await createImageBitmap(f); const c = document.createElement('canvas'); c.width = b.width; c.height = b.height; c.getContext('2d').drawImage(b, 0, 0); b.close?.(); return c; } catch { return null; }
  }
  async function decode(buf) {
    const T = Raw.tiff(buf); if (!T) throw new Error('it is not a TIFF file');
    // the first full-size picture: a page that is not marked as a smaller copy
    const d = T.list.find(x => x.tags.has(256) && !(T.num(x, 254, 0, 0) & 1) && (T.has(x, 273) || T.has(x, 324))) || T.list.find(x => T.has(x, 273) || T.has(x, 324));
    if (!d) throw new Error('it has no picture in it');
    const W = T.num(d, 256), H = T.num(d, 257), spp = T.num(d, 277, 0, 1), bps = T.all(T.tag(d, 258)), bits = bps[0] || 1, fmt = T.num(d, 339, 0, 1);
    const comp = T.num(d, 259, 0, 1), ph = T.num(d, 262, 0, spp >= 3 ? 2 : 1), planar = T.num(d, 284, 0, 1), pred = T.num(d, 317, 0, 1), extra = T.all(T.tag(d, 338));
    if (!(W > 0 && H > 0) || W * H > 120e6) throw new Error('its picture is empty or too big to open');
    if (bps.some(b => b !== bits)) throw new Error('its colours are kept at different sizes, which Riptide does not read');
    if (![1, 5, 7, 8, 32946, 32773].includes(comp)) throw new Error(`it uses a compression Riptide does not read (${comp}); save it uncompressed or with LZW or ZIP`);
    if (ph === 6 && comp !== 7 && T.all(T.tag(d, 530)).some(v => v > 1)) throw new Error('it keeps its colour at a smaller size than its light (subsampled YCbCr), which Riptide reads only inside JPEG compression');
    const tiled = T.has(d, 324), tw = tiled ? T.num(d, 322) : W, th = tiled ? T.num(d, 323) : Math.min(H, T.num(d, 278, 0, H) || H);
    const offs = T.all(T.tag(d, tiled ? 324 : 273)), cnts = T.all(T.tag(d, tiled ? 325 : 279)), u8 = new Uint8Array(buf);
    const across = Math.ceil(W / tw), down = Math.ceil(H / th), perPlane = across * down, planes = planar === 2 ? spp : 1, sppIn = planar === 2 ? 1 : spp;
    // every sample, as a number from 0 to 1 (or as stored for floating point)
    const V = new Float32Array(W * H * spp), max = fmt === 3 ? 1 : 2 ** bits - 1;
    const jt = T.tag(d, 347), tables = jt ? T.bytes(jt) : null;
    for (let pl = 0; pl < planes; pl++) for (let k = 0; k < perPlane; k++) {
      const idx = pl * perPlane + k, off = offs[idx], cnt = cnts[idx]; if (off == null || !cnt) continue;
      const bx = (k % across) * tw, by = Math.floor(k / across) * th, rows = tiled ? th : Math.min(th, H - by), cols = tw;
      const rowBytes = Math.ceil(cols * sppIn * bits / 8), size = rowBytes * rows; let src = u8.subarray(off, off + cnt), raw;
      if (comp === 7) {
        // a JPEG piece: its tables kept apart in the file, put back in front of it, and the browser decodes it
        let j = src; if (tables && tables.length > 4) { j = new Uint8Array(tables.length - 2 + src.length - 2); j.set(tables.subarray(0, tables.length - 2), 0); j.set(src.subarray(2), tables.length - 2); }
        const bmp = await createImageBitmap(new Blob([j], { type: 'image/jpeg' }), { colorSpaceConversion: 'none' }); const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
        const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(bmp, 0, 0); const px = g.getImageData(0, 0, c.width, c.height).data;
        for (let y = 0; y < rows && by + y < H; y++) for (let x = 0; x < cols && bx + x < W; x++) { const s = (y * c.width + x) * 4, t = ((by + y) * W + bx + x) * spp;
          if (spp === 1) V[t] = px[s] / 255; else for (let q = 0; q < Math.min(3, spp); q++) V[t + q] = px[s + q] / 255; if (spp > 3) V[t + 3] = 1; }
        continue;
      }
      raw = comp === 5 ? unlzw(src, size) : comp === 8 || comp === 32946 ? await inflate(src) : comp === 32773 ? unpackbits(src, size) : src;
      // differences along each row, put back
      const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength), le = T.le;
      if (pred === 2) { for (let y = 0; y < rows; y++) { if (bits === 8) { const r0 = y * rowBytes; for (let i = sppIn; i < cols * sppIn; i++) raw[r0 + i] = (raw[r0 + i] + raw[r0 + i - sppIn]) & 255; }
        else if (bits === 16) { const r0 = y * rowBytes; for (let i = sppIn; i < cols * sppIn; i++) dv.setUint16(r0 + i * 2, (dv.getUint16(r0 + i * 2, le) + dv.getUint16(r0 + (i - sppIn) * 2, le)) & 65535, le); }
        else if (bits === 32) { const r0 = y * rowBytes; for (let i = sppIn; i < cols * sppIn; i++) dv.setUint32(r0 + i * 4, (dv.getUint32(r0 + i * 4, le) + dv.getUint32(r0 + (i - sppIn) * 4, le)) >>> 0, le); } } }
      else if (pred === 3) { const bpsB = bits / 8, n = cols * sppIn;
        for (let y = 0; y < rows; y++) { const r0 = y * rowBytes, row = raw.subarray(r0, r0 + rowBytes); for (let i = sppIn; i < row.length; i++) row[i] = (row[i] + row[i - sppIn]) & 255;
          const tmp = row.slice(); for (let i = 0; i < n; i++) for (let b = 0; b < bpsB; b++) row[i * bpsB + b] = tmp[(le ? bpsB - 1 - b : b) * n + i]; } }
      const get = (i) => { if (bits === 8) return raw[i] / max; if (bits === 16) return dv.getUint16(i * 2, le) / max;
        if (bits === 32) return fmt === 3 ? dv.getFloat32(i * 4, le) : dv.getUint32(i * 4, le) / max;
        if (bits === 64) return dv.getFloat64(i * 8, le);
        const bitAt = i * bits, by8 = bitAt >> 3, sh = 8 - bits - (bitAt & 7); return ((raw[by8] >> sh) & (2 ** bits - 1)) / max; };
      for (let y = 0; y < rows && by + y < H; y++) for (let x = 0; x < cols && bx + x < W; x++) {
        const t = ((by + y) * W + bx + x) * spp;
        if (planar === 2) V[t + pl] = bits < 8 ? get(y * rowBytes * 8 / bits + x) : get(y * cols + x);
        else for (let q = 0; q < spp; q++) V[t + q] = bits < 8 ? get((y * rowBytes * 8 + (x * spp + q) * bits) / bits) : get((y * cols + x) * spp + q);
      }
    }
    // as RGBA: grey, palette, CMYK and YCbCr turned to colour; alpha divided out where it was stored multiplied in
    const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'), img = g.createImageData(W, H), o = img.data;
    const cmap = T.all(T.tag(d, 320)), alphaAt = extra.length ? spp - extra.length : -1, assoc = extra[0] === 1;
    const lin = v => Math.round(Math.max(0, Math.min(1, v)) * 255);
    for (let i = 0; i < W * H; i++) { const t = i * spp, j = i * 4; let r, gg, b;
      if (ph === 0 || ph === 1) { let v = V[t]; if (ph === 0) v = 1 - v; r = gg = b = v; }
      else if (ph === 3) { const n = 2 ** bits, ix = Math.round(V[t] * (n - 1)); r = cmap[ix] / 65535; gg = cmap[n + ix] / 65535; b = cmap[2 * n + ix] / 65535; }
      else if (ph === 5) { const K = spp >= 4 ? V[t + 3] : 0; r = (1 - V[t]) * (1 - K); gg = (1 - V[t + 1]) * (1 - K); b = (1 - V[t + 2]) * (1 - K); }
      else if (ph === 6 && comp !== 7) { const Y = V[t] * 255, Cb = V[t + 1] * 255 - 128, Cr = V[t + 2] * 255 - 128; r = (Y + 1.402 * Cr) / 255; gg = (Y - .344136 * Cb - .714136 * Cr) / 255; b = (Y + 1.772 * Cb) / 255; }
      else { r = V[t]; gg = V[t + 1] ?? V[t]; b = V[t + 2] ?? V[t]; }
      const a = alphaAt >= 0 && !(ph === 5 && alphaAt === 3) ? Math.max(0, Math.min(1, V[t + alphaAt])) : 1, un = assoc && a > 0 ? 1 / a : 1;
      o[j] = lin(r * un); o[j + 1] = lin(gg * un); o[j + 2] = lin(b * un); o[j + 3] = Math.round(a * 255); }
    g.putImageData(img, 0, 0);
    // stood the way the file says
    const or = T.num(d, 274, 0, 1); let out = c;
    if (or > 1 && or <= 8) { const sw = or >= 5, C = document.createElement('canvas'); C.width = sw ? H : W; C.height = sw ? W : H; const G = C.getContext('2d');
      const M = { 2: [-1, 0, 0, 1, W, 0], 3: [-1, 0, 0, -1, W, H], 4: [1, 0, 0, -1, 0, H], 5: [0, 1, 1, 0, 0, 0], 6: [0, 1, -1, 0, H, 0], 7: [0, -1, -1, 0, H, W], 8: [0, -1, 1, 0, 0, W] }[or];
      G.setTransform(...M); G.drawImage(c, 0, 0); out = C; }
    return { canvas: out, info: `${bits}-bit ${({ 0: 'grey', 1: 'grey', 2: 'RGB', 3: 'palette', 5: 'CMYK', 6: 'YCbCr' })[ph] || 'colour'}${alphaAt >= 0 ? ' with alpha' : ''}, ${({ 1: 'uncompressed', 5: 'LZW', 7: 'JPEG', 8: 'ZIP', 32946: 'ZIP', 32773: 'PackBits' })[comp]}${tiled ? ', tiled' : ''}` };
  }
  async function add(f) {
    if (f.size > 300e6) { status(`${f.name} is over 300 MB`); return null; }
    const project = S; status(`Reading ${f.name}…`);
    let c = await native(f), how = 'shown as this system shows it', info = '';
    if (S !== project) return null;
    if (!c) {
      try {
        const bytes = await f.arrayBuffer(); if (S !== project) return null;
        const r = await decode(bytes); c = r.canvas; info = r.info; how = `read by Riptide (${r.info})`;
      } catch (e) { if (S === project) status(`Could not read ${f.name}: ${e.message || e}`); return null; }
    }
    if (S !== project) return null;
    const id = 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    S.assets[id] = { name: f.name.replace(/\.[^.]+$/, '') + '.png', src: c.toDataURL('image/png'), w: c.width, h: c.height, ...(info ? { tiff: info } : {}) };
    NOTE.set(id, `Opened ${f.name}, ${how}`);
    return id;
  }
  (window.ASSET_READERS ||= []).push({ is, add, note: id => NOTE.get(id), accept: '.tif,.tiff' });
  return { is, add, decode };
})();
