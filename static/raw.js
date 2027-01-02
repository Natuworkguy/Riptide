// ---------- Raw camera photos ----------
// A raw file is what a camera's sensor recorded before the camera made a picture of it: more light and colour than
// any JPEG keeps. Riptide develops DNG files itself (the open raw format phones and many cameras write, and the one
// any raw file can be converted to): it reads the sensor data (uncompressed or losslessly packed, in strips or tiles),
// takes away the lens's dark corners with the file's own gain maps and straightens its distortion, fills in each
// pixel's missing colours, sets the white balance the camera measured and maps the colours with the camera's own
// matrices. A raw picture's Raw photo section (Exposure, Temperature, Tint, Highlights, Shadows, Whites, Blacks)
// then works on all of that data, so a sky one stop too bright comes back instead of staying white. Every layer that
// shows the picture follows. Other raw files (most camera makers' own formats) open as the full-size picture the
// camera stored inside them, and say so.
const Raw = (() => {
  const EXT = /\.(dng|cr2|cr3|crw|nef|nrw|arw|srf|sr2|raf|orf|rw2|rwl|pef|ptx|srw|x3f|3fr|fff|iiq|erf|kdc|dcr|mos|mef|mrw|raw)$/i;
  const is = f => EXT.test(f?.name || '');
  const DEV = { ev: 0, temp: null, tint: null, hi: 0, sh: 0, wh: 0, bl: 0, lens: true, look: 'natural' };
  const LIMIT = 60e6;              // raw files up to this size are kept in the project, so they can be developed again later
  const CACHE = new Map();         // asset id: the decoded sensor data, while the project is open
  const NOTE = new Map();          // asset id: what importing it did, for the importer to say

  // ----- TIFF: the container DNG and most raw formats use -----
  const SZ = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8, 13: 4, 16: 8, 17: 8, 18: 8 };
  function tiff(buf) {
    if (buf.byteLength < 16) return null;
    const dv = new DataView(buf), b0 = dv.getUint16(0);
    const le = b0 === 0x4949 ? true : b0 === 0x4d4d ? false : null; if (le === null) return null;
    const u16 = o => dv.getUint16(o, le), u32 = o => dv.getUint32(o, le), n = buf.byteLength;
    function val(t, i = 0) {
      const a = t.at;
      switch (t.type) {
        case 1: case 7: case 2: return dv.getUint8(a + i);
        case 3: return u16(a + 2 * i);
        case 4: case 13: return u32(a + 4 * i);
        case 5: return u32(a + 8 * i) / (u32(a + 8 * i + 4) || 1);
        case 6: return dv.getInt8(a + i);
        case 8: return dv.getInt16(a + 2 * i, le);
        case 9: return dv.getInt32(a + 4 * i, le);
        case 10: return dv.getInt32(a + 8 * i, le) / (dv.getInt32(a + 8 * i + 4, le) || 1);
        case 11: return dv.getFloat32(a + 4 * i, le);
        case 12: return dv.getFloat64(a + 8 * i, le);
        case 16: case 17: case 18: return Number(dv.getBigUint64(a + 8 * i, le));
        default: return 0;
      }
    }
    const all = t => t ? Array.from({ length: Math.min(t.count, 1 << 20) }, (_, i) => val(t, i)) : [];
    const str = t => t ? new TextDecoder().decode(new Uint8Array(buf, t.at, t.count)).replace(/\0.*$/s, '').trim() : '';
    const bytes = t => t ? new Uint8Array(buf, t.at, t.count * (SZ[t.type] || 1)) : null;
    function ifd(off) {
      if (!(off > 7) || off + 2 > n) return null;
      const c = u16(off); if (c > 4000 || off + 2 + c * 12 + 4 > n) return null;
      const tags = new Map();
      for (let i = 0; i < c; i++) {
        const e = off + 2 + i * 12, tag = u16(e), type = u16(e + 2), count = u32(e + 4), size = (SZ[type] || 1) * count;
        const at = size <= 4 ? e + 8 : u32(e + 8); if (at + size > n) continue;
        tags.set(tag, { type, count, at });
      }
      return { tags, next: u32(off + 2 + c * 12) };
    }
    // every directory: the chain from the first, the ones under each (SubIFDs) and the EXIF one
    const list = [], seen = new Set();
    const walk = (off, depth) => { while (off && !seen.has(off) && depth < 6 && list.length < 64) { seen.add(off); const d = ifd(off); if (!d) break; list.push(d);
      for (const o of all(d.tags.get(330))) walk(o, depth + 1);
      if (d.tags.get(34665)) walk(val(d.tags.get(34665)), depth + 1);
      off = d.next; } };
    walk(u32(4), 0);
    return list.length ? { dv, le, list, val, all, str, bytes, num: (d, tag, i = 0, dflt = undefined) => d.tags.get(tag) ? val(d.tags.get(tag), i) : dflt, has: (d, tag) => d.tags.has(tag), tag: (d, tag) => d.tags.get(tag) } : null;
  }

  // ----- the pictures a raw file carries: every whole JPEG inside it, largest first -----
  function jpegEnd(u8, s) {
    let i = s + 2;
    while (i + 4 <= u8.length) {
      if (u8[i] !== 0xff) return -1;
      let m = u8[i + 1]; while (m === 0xff && i + 2 < u8.length) { i++; m = u8[i + 1]; }
      if (m === 0xd9) return i + 2;
      if (m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue; }
      const len = (u8[i + 2] << 8) | u8[i + 3]; if (len < 2) return -1;
      i += 2 + len;
      if (m === 0xda) while (i + 1 < u8.length) { if (u8[i] === 0xff) { const q = u8[i + 1]; if (q === 0 || (q >= 0xd0 && q <= 0xd7)) { i += 2; continue; } if (q === 0xff) { i++; continue; } break; } i++; }
    }
    return -1;
  }
  function jpegs(u8, hints = []) {
    const found = new Map();
    for (const [s, len] of hints) if (s >= 0 && s + 4 < u8.length && u8[s] === 0xff && u8[s + 1] === 0xd8) found.set(s, len && s + len <= u8.length ? s + len : jpegEnd(u8, s));
    // anywhere else (formats that are not TIFF, or keep pictures the directories do not name)
    for (let i = 0, k = 0; i + 3 < u8.length && k < 4000; i++) {
      if (u8[i] !== 0xff || u8[i + 1] !== 0xd8 || u8[i + 2] !== 0xff) continue; k++;
      if (found.has(i)) continue;
      // markers that start a real file: an APPn, a quantization or Huffman table, or a frame
      const m = u8[i + 3]; if (!(m >= 0xe0 || m === 0xdb || m === 0xc4 || m === 0xc0 || m === 0xc2 || m === 0xdd)) continue;
      const e = jpegEnd(u8, i); if (e > i + 2000) { found.set(i, e); i = e - 1; }
    }
    return [...found].filter(([s, e]) => e > s).map(([s, e]) => [s, e]).sort((a, b) => (b[1] - b[0]) - (a[1] - a[0]));
  }
  // the biggest picture that decodes; the camera's turn (from the raw file) applied when the file is a TIFF
  async function preview(buf, T) {
    const u8 = new Uint8Array(buf), hints = [];
    if (T) for (const d of T.list) {
      if (T.has(d, 513)) hints.push([T.num(d, 513), T.num(d, 514)]);
      const comp = T.num(d, 259), ph = T.num(d, 262);
      if ((comp === 6 || comp === 7) && ph !== 32803 && ph !== 34892 && T.has(d, 273)) hints.push([T.num(d, 273), T.num(d, 279)]);
    }
    let best = null;
    for (const [s, e] of jpegs(u8, hints).slice(0, 12)) {
      try { const bmp = await createImageBitmap(new Blob([u8.subarray(s, e)], { type: 'image/jpeg' }), { imageOrientation: T ? 'none' : 'from-image' });
        if (!best || bmp.width * bmp.height > best.width * best.height) { best?.close?.(); best = bmp; } else bmp.close?.();
        if (best.width >= 1600) break; } catch { /* not a picture the browser reads */ }
    }
    if (!best) return null;
    const o = T ? T.num(T.list[0], 274, 0, 1) : 1;
    const c = orient(best, o); best.close?.(); return c;
  }

  // ----- lossless JPEG (the packing DNG files use) -----
  function huffTable(counts, vals) {
    // a lookup on the next 16 bits: the code's length and its value
    const look = new Uint32Array(65536); let code = 0, k = 0;
    for (let len = 1; len <= 16; len++) {
      for (let j = 0; j < counts[len - 1]; j++) {
        const v = vals[k++], first = code << (16 - len), span = 1 << (16 - len);
        for (let q = 0; q < span; q++) look[first + q] = (len << 8) | v;
        code++;
      }
      code <<= 1;
    }
    return look;
  }
  function lj92(u8, s, e) {
    let i = s + 2, P = 16, H = 0, W = 0, C = 0, pred = 1, pt = 0, restart = 0;
    const ids = [], tables = {}, use = [];
    for (;;) {
      if (i + 4 > e) throw new Error('the packed sensor data ends early');
      if (u8[i] !== 0xff) { i++; continue; }
      const m = u8[i + 1];
      if (m === 0xd8 || m === 0xff || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += m === 0xff ? 1 : 2; continue; }
      const len = (u8[i + 2] << 8) | u8[i + 3], g = i + 4;
      if (m === 0xc3) { P = u8[g]; H = (u8[g + 1] << 8) | u8[g + 2]; W = (u8[g + 3] << 8) | u8[g + 4]; C = u8[g + 5]; for (let k = 0; k < C; k++) ids.push(u8[g + 6 + 3 * k]); }
      else if (m === 0xc4) { let p = g; while (p < i + 2 + len) { const id = u8[p] & 15, counts = u8.subarray(p + 1, p + 17); let tot = 0; for (const x of counts) tot += x; tables[id] = huffTable(counts, u8.subarray(p + 17, p + 17 + tot)); p += 17 + tot; } }
      else if (m === 0xdd) restart = (u8[g] << 8) | u8[g + 1];
      else if (m === 0xda) { const ns = u8[g]; for (let k = 0; k < ns; k++) { const cid = u8[g + 1 + 2 * k], td = u8[g + 2 + 2 * k] >> 4; use[ids.indexOf(cid)] = tables[td]; }
        pred = u8[g + 1 + 2 * ns]; pt = u8[g + 3 + 2 * ns] & 15; i += 2 + len; break; }
      else if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) throw new Error('this DNG packs its data in a way Riptide does not read yet');
      i += 2 + len;
    }
    if (!W || !H || !C || use.some(t => !t) || use.length < C) throw new Error('the packed sensor data is incomplete');
    const out = new Uint16Array(W * H * C), row = W * C;
    let pos = i, acc = 0, nb = 0;
    const fill = () => { while (nb <= 24) { let b = 0; if (pos < e) { b = u8[pos]; if (b === 0xff) { const q = u8[pos + 1]; if (q === 0) pos += 2; else b = 0; } else pos++; } acc = ((acc << 8) | b) >>> 0; nb += 8; } };
    const bits = n => { if (!n) return 0; if (nb < n) fill(); const v = (acc >>> (nb - n)) & ((1 << n) - 1); nb -= n; acc = nb ? acc & (nb >= 32 ? 0xffffffff : (1 << nb) - 1) : 0; return v; };
    const dec = T => { if (nb < 16) fill(); const x = T[(acc >>> (nb - 16)) & 0xffff], l = x >> 8; nb -= l; acc = nb ? acc & ((1 << nb) - 1) : 0; return x & 255; };
    const init = 1 << (P - pt - 1);
    let left = restart || Infinity, fresh = true;
    for (let y = 0; y < H; y++) {
      const r0 = y * row, up = r0 - row;
      for (let x = 0; x < W; x++) {
        if (left-- <= 0) { // a restart: the bits start again on a byte, after its marker
          nb = 0; acc = 0; while (pos + 1 < e && !(u8[pos] === 0xff && u8[pos + 1] >= 0xd0 && u8[pos + 1] <= 0xd7)) pos++; pos += 2; left = restart - 1; fresh = true; }
        for (let c = 0; c < C; c++) {
          const s2 = dec(use[c]); let d = s2 === 16 ? 32768 : bits(s2);
          if (s2 && s2 < 16 && d < (1 << (s2 - 1))) d -= (1 << s2) - 1;
          const k = r0 + x * C + c; let p;
          if (fresh && x === 0 && (y === 0 || restart)) p = init;
          else if (y === 0 || (fresh && restart)) p = out[k - C];
          else if (x === 0) p = out[up + c];
          else { const a = out[k - C], b = out[up + x * C + c], cc = out[up + (x - 1) * C + c];
            p = pred === 1 ? a : pred === 2 ? b : pred === 3 ? cc : pred === 4 ? a + b - cc : pred === 5 ? a + ((b - cc) >> 1) : pred === 6 ? b + ((a - cc) >> 1) : (a + b) >> 1; }
          out[k] = (p + d) & 0xffff;
        }
        if (x === W - 1) fresh = false;
      }
    }
    if (pt) for (let k = 0; k < out.length; k++) out[k] <<= pt;
    return { W: W * C, H, data: out };
  }

  // ----- reading a DNG's sensor data -----
  async function inflate(u8) { const s = new Blob([u8]).stream().pipeThrough(new DecompressionStream('deflate')); return new Uint8Array(await new Response(s).arrayBuffer()); }
  function unpack(T, src, bps, count, out, at, stride, le) {
    // samples of any width: 8 and 16 bit as bytes and words, others as a big-endian bit stream
    if (bps === 8) { for (let k = 0; k < count; k++) out[at + k * stride] = src[k]; return; }
    if (bps === 16 && le && stride === 1) { const u = src.byteOffset % 2 ? new Uint16Array(src.slice(0, count * 2).buffer) : new Uint16Array(src.buffer, src.byteOffset, Math.min(count, src.byteLength >> 1)); out.set(u, at); return; }
    if (bps === 16) { const dv = new DataView(src.buffer, src.byteOffset, src.byteLength); for (let k = 0; k < count; k++) out[at + k * stride] = dv.getUint16(2 * k, le); return; }
    if (bps === 32) { const dv = new DataView(src.buffer, src.byteOffset, src.byteLength); for (let k = 0; k < count; k++) out[at + k * stride] = dv.getUint32(4 * k, le); return; }
    let acc = 0, nb = 0, p = 0;
    for (let k = 0; k < count; k++) { while (nb < bps) { acc = acc * 256 + (src[p++] || 0); nb += 8; } nb -= bps; const v = Math.floor(acc / 2 ** nb); acc -= v * 2 ** nb; out[at + k * stride] = v; }
  }
  async function sensor(T, buf, d) {
    const W = T.num(d, 256), H = T.num(d, 257), spp = T.num(d, 277, 0, 1), bps = T.num(d, 258, 0, 16), comp = T.num(d, 259, 0, 1);
    if (!(W > 0 && H > 0)) throw new Error('the sensor data has no size');
    if (comp === 52546) throw new Error('this DNG packs its data as JPEG XL, which this browser cannot read');
    if (comp === 8 && T.num(d, 339, 0, 1) === 3) throw new Error('this DNG keeps floating-point data, which Riptide does not read yet');
    const data = new Float32Array(W * H * spp), u8 = new Uint8Array(buf);
    const tiled = T.has(d, 322);
    const tw = tiled ? T.num(d, 322) : W, th = tiled ? T.num(d, 323) : T.num(d, 278, 0, H) || H;
    const offs = T.all(T.tag(d, tiled ? 324 : 273)), cnts = T.all(T.tag(d, tiled ? 325 : 279));
    const across = tiled ? Math.ceil(W / tw) : 1;
    const put = (vals, vw, vh, x0, y0) => {   // vals: vw by vh by spp samples, into the picture at x0, y0
      if (x0 === 0 && vw === W) { data.set(vals.subarray(0, Math.min(vh, H - y0) * W * spp), y0 * W * spp); return; }
      for (let y = 0; y < vh && y0 + y < H; y++) for (let x = 0; x < vw && x0 + x < W; x++) for (let c = 0; c < spp; c++) data[((y0 + y) * W + x0 + x) * spp + c] = vals[(y * vw + x) * spp + c];
    };
    for (let k = 0; k < offs.length; k++) {
      const x0 = tiled ? (k % across) * tw : 0, y0 = tiled ? Math.floor(k / across) * th : k * th, w = tiled ? tw : W, h = tiled ? th : Math.min(th, H - y0);
      const src = u8.subarray(offs[k], offs[k] + cnts[k]);
      if (comp === 7) {
        const J = lj92(u8, offs[k], offs[k] + cnts[k]), vals = new Float32Array(w * h * spp);
        // the packed picture can be shaped otherwise than the tile (rows side by side): its samples are read in order
        const n = Math.min(J.data.length, vals.length); for (let q = 0; q < n; q++) vals[q] = J.data[q];
        put(vals, w, h, x0, y0);
      } else if (comp === 1 || comp === 8) {
        const raw = comp === 8 ? await inflate(src) : src, vals = new Float32Array(w * h * spp);
        if (bps % 8 || bps > 16) { const rowBytes = Math.ceil(w * spp * bps / 8); for (let y = 0; y < h; y++) unpack(T, raw.subarray(y * rowBytes, (y + 1) * rowBytes), bps, w * spp, vals, y * w * spp, 1, T.le); }
        else unpack(T, raw, bps, w * h * spp, vals, 0, 1, T.le);
        // a horizontal difference predictor (deflate files)
        if (comp === 8 && T.num(d, 317, 0, 1) === 2) for (let y = 0; y < h; y++) for (let x = 1; x < w; x++) for (let c = 0; c < spp; c++) { const q = (y * w + x) * spp + c; vals[q] = (vals[q] + vals[q - spp]) % (2 ** bps); }
        put(vals, w, h, x0, y0);
      } else if (comp === 34892 || comp === 7 || comp === 6) {
        // lossy DNG: each tile is an ordinary JPEG of the already-developed linear picture
        const bmp = await createImageBitmap(new Blob([src], { type: 'image/jpeg' }), { imageOrientation: 'none', colorSpaceConversion: 'none' });
        const c = new OffscreenCanvas(bmp.width, bmp.height).getContext('2d'); c.drawImage(bmp, 0, 0); const px = c.getImageData(0, 0, bmp.width, bmp.height).data;
        const vals = new Float32Array(bmp.width * bmp.height * spp); for (let q = 0; q < bmp.width * bmp.height; q++) for (let cc = 0; cc < spp; cc++) vals[q * spp + cc] = px[q * 4 + Math.min(cc, 2)];
        put(vals, bmp.width, bmp.height, x0, y0);
      } else throw new Error(`this DNG packs its data in a way Riptide does not read yet (${comp})`);
    }
    return { W, H, spp, data };
  }
  // ----- opcode lists (DNG's corrections: lens shading, vignetting, distortion) -----
  function opcodes(bytes) {
    if (!bytes || bytes.length < 4) return [];
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), n = dv.getUint32(0), out = []; let p = 4;
    for (let k = 0; k < n && p + 16 <= bytes.length; k++) { const id = dv.getUint32(p), size = dv.getUint32(p + 12); out.push({ id, dv: new DataView(bytes.buffer, bytes.byteOffset + p + 16, Math.min(size, bytes.length - p - 16)) }); p += 16 + size; }
    return out;
  }
  // a gain map: a grid of gains over the picture, smoothly between its points, for the samples it names
  function gainMap(op, data, W, H, spp) {
    const v = op.dv, t = v.getUint32(0), l = v.getUint32(4), b = v.getUint32(8), r = v.getUint32(12), plane = v.getUint32(16), planes = v.getUint32(20), rp = v.getUint32(24) || 1, cp = v.getUint32(28) || 1;
    const nV = v.getUint32(32), nH = v.getUint32(36), sV = v.getFloat64(40), sH = v.getFloat64(48), oV = v.getFloat64(56), oH = v.getFloat64(64), mp = v.getUint32(72);
    if (!nV || !nH) return;
    const g = (iv, ih, m) => v.getFloat32(76 + ((iv * nH + ih) * mp + m) * 4);
    for (let y = t; y < Math.min(b, H); y += rp) {
      const fv = Math.max(0, Math.min(nV - 1, ((y / H) - oV) / (sV || 1))), iv = Math.min(nV - 2, Math.floor(fv)), av = nV > 1 ? fv - Math.max(0, iv) : 0, iv0 = Math.max(0, iv);
      for (let x = l; x < Math.min(r, W); x += cp) {
        const fh = Math.max(0, Math.min(nH - 1, ((x / W) - oH) / (sH || 1))), ih = Math.min(nH - 2, Math.floor(fh)), ah = nH > 1 ? fh - Math.max(0, ih) : 0, ih0 = Math.max(0, ih);
        for (let c = plane; c < Math.min(plane + planes, spp); c++) {
          const m = Math.min(c - plane, mp - 1), iv1 = Math.min(nV - 1, iv0 + 1), ih1 = Math.min(nH - 1, ih0 + 1);
          const gg = (g(iv0, ih0, m) * (1 - ah) + g(iv0, ih1, m) * ah) * (1 - av) + (g(iv1, ih0, m) * (1 - ah) + g(iv1, ih1, m) * ah) * av;
          data[(y * W + x) * spp + c] *= gg;
        }
      }
    }
  }

  // ----- colour science -----
  const mul3 = (A, B) => A.map((r, i) => [0, 1, 2].map(j => r[0] * B[0][j] + r[1] * B[1][j] + r[2] * B[2][j]));
  const mulv = (A, v) => A.map(r => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]);
  function inv3(m) {
    const [a, b, c] = m[0], [d, e, f] = m[1], [g, h, i] = m[2], A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g, det = a * A + b * B + c * C;
    if (Math.abs(det) < 1e-12) return [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    return [[A / det, -(b * i - c * h) / det, (b * f - c * e) / det], [B / det, (a * i - c * g) / det, -(a * f - c * d) / det], [C / det, -(a * h - b * g) / det, (a * e - b * d) / det]];
  }
  const diag = v => [[v[0], 0, 0], [0, v[1], 0], [0, 0, v[2]]];
  const SRGB_XYZ = [[0.4124564, 0.3575761, 0.1804375], [0.2126729, 0.7151522, 0.0721750], [0.0193339, 0.1191920, 0.9503041]];
  const XYZD50_SRGB = [[3.1338561, -1.6168667, -0.4906146], [-0.9787684, 1.9161415, 0.0334540], [0.0719453, -0.2289914, 1.4052427]];
  // the light a DNG's matrices were made under, as a colour temperature
  const ILLUM = { 1: 5500, 2: 4200, 3: 2856, 4: 5500, 9: 5500, 10: 6500, 11: 7500, 12: 6430, 13: 5000, 14: 4230, 15: 3450, 16: 2940, 17: 2856, 18: 4874, 19: 6774, 20: 5503, 21: 6504, 22: 7504, 23: 5003, 24: 3200 };
  // Planck's line of white lights, in xy, by temperature
  function planck(T) {
    T = Math.max(1667, Math.min(25000, T)); const t = 1e3 / T, t2 = t * t, t3 = t2 * t;
    const x = T <= 4000 ? -0.2661239 * t3 - 0.2343589 * t2 + 0.8776956 * t + 0.179910 : -3.0258469 * t3 + 2.1070379 * t2 + 0.2226347 * t + 0.240390;
    const x2 = x * x, x3 = x2 * x;
    const y = T <= 2222 ? -1.1063814 * x3 - 1.34811020 * x2 + 2.18555832 * x - 0.20219683 : T <= 4000 ? -0.9549476 * x3 - 1.37418593 * x2 + 2.09137015 * x - 0.16748867 : 3.0817580 * x3 - 5.87338670 * x2 + 3.75112997 * x - 0.37001483;
    return [x, y];
  }
  const uv = ([x, y]) => { const d = -2 * x + 12 * y + 3; return [4 * x / d, 6 * y / d]; };
  const xyOfUv = ([u, v]) => { const d = 2 * u - 8 * v + 4; return [3 * u / d, 2 * v / d]; };
  // a temperature and tint as a colour of light (tint: + toward magenta, - toward green, as in photo apps)
  function xyOf(T, tint) {
    const p = uv(planck(T)), a = uv(planck(T * 0.99)), b = uv(planck(T * 1.01)), du = b[0] - a[0], dv = b[1] - a[1], L = Math.hypot(du, dv) || 1;
    const duv = -tint / 3000;  // above the line is greener
    return xyOfUv([p[0] - dv / L * duv, p[1] + du / L * duv]);
  }
  function tempOf(xy) {
    const q = uv(xy); let lo = Math.log(1700), hi = Math.log(24000);
    const dist = lt => { const p = uv(planck(Math.exp(lt))); return Math.hypot(q[0] - p[0], q[1] - p[1]); };
    for (let k = 0; k < 60; k++) { const a = lo + (hi - lo) / 3, b = hi - (hi - lo) / 3; if (dist(a) < dist(b)) hi = b; else lo = a; }
    const T = Math.exp((lo + hi) / 2), p = uv(planck(T)), A = uv(planck(T * 0.99)), B = uv(planck(T * 1.01)), du = B[0] - A[0], dv = B[1] - A[1], L = Math.hypot(du, dv) || 1;
    const duv = (-(q[0] - p[0]) * dv + (q[1] - p[1]) * du) / L;
    return { temp: Math.round(T / 10) * 10, tint: Math.round(-duv * 3000) };
  }
  const xyz = ([x, y]) => [x / y, 1, (1 - x - y) / y];
  const xyOfXYZ = X => { const s = X[0] + X[1] + X[2] || 1; return [X[0] / s, X[1] / s]; };

  // ----- reading a DNG -----
  async function decodeDng(buf, T) {
    const d0 = T.list[0];
    // the sensor data: the full-size directory that holds a mosaic or a linear picture
    const cands = T.list.filter(d => (T.num(d, 254, 0, 0) & 1) === 0 && [32803, 34892].includes(T.num(d, 262)));
    const d = cands.sort((a, b) => T.num(b, 256) * T.num(b, 257) - T.num(a, 256) * T.num(a, 257))[0];
    if (!d) throw new Error('this DNG has no sensor data in it');
    const S = await sensor(T, buf, d), cfa = T.num(d, 262) === 32803;
    // what counts and where: the active area, linearization, black and white levels
    const aa = T.has(d, 50829) ? T.all(T.tag(d, 50829)) : [0, 0, S.H, S.W];
    const [at, al, ab, ar] = aa, W = ar - al, H = ab - at, spp = S.spp;
    const lin = T.has(d, 50712) ? T.all(T.tag(d, 50712)) : null;
    const bd = T.has(d, 50713) ? T.all(T.tag(d, 50713)) : [1, 1], br = bd[0] || 1, bc = bd[1] || 1;
    const bls = T.has(d, 50714) ? T.all(T.tag(d, 50714)) : [0], dH = T.has(d, 50715) ? T.all(T.tag(d, 50715)) : null, dV = T.has(d, 50716) ? T.all(T.tag(d, 50716)) : null;
    const wls = T.has(d, 50717) ? T.all(T.tag(d, 50717)) : [(2 ** T.num(d, 258, 0, 16)) - 1];
    const data = new Float32Array(W * H * spp);
    // the usual case quickly: one black level, one white level, no table
    if (!lin && !dH && !dV && bls.every(v => v === bls[0]) && wls.every(v => v === wls[0])) {
      const bl = bls[0] || 0, k = 1 / ((wls[0] - bl) || 1), row = W * spp;
      for (let y = 0; y < H; y++) { const o = ((y + at) * S.W + al) * spp, q = y * row; for (let x = 0; x < row; x++) data[q + x] = (S.data[o + x] - bl) * k; }
    } else
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let c = 0; c < spp; c++) {
      let v = S.data[((y + at) * S.W + x + al) * spp + c];
      if (lin) v = lin[Math.min(lin.length - 1, Math.max(0, Math.round(v)))];
      const bl = (bls[((y % br) * bc + (x % bc)) * spp + c] ?? bls[0] ?? 0) + (dH ? dH[x] || 0 : 0) + (dV ? dV[y] || 0 : 0), wl = wls[c] ?? wls[0];
      data[(y * W + x) * spp + c] = (v - bl) / ((wl - bl) || 1);
    }
    // the colour each sensor site sees
    let pat = null, pw = 1, ph = 1;
    if (cfa) { const dim = T.has(d, 33421) ? T.all(T.tag(d, 33421)) : [2, 2]; ph = dim[0]; pw = dim[1]; const raw = T.all(T.tag(d, 33422));
      const planeCol = T.has(d0, 50710) ? T.all(T.tag(d0, 50710)) : T.has(d, 50710) ? T.all(T.tag(d, 50710)) : [0, 1, 2];
      pat = raw.map(v => Math.max(0, planeCol.indexOf(v))); if (pat.length !== pw * ph || planeCol.length > 3) throw new Error('this DNG comes from a sensor with four colours, which Riptide does not read yet'); }
    const ops2 = opcodes(T.bytes(T.tag(d, 51009))), ops3 = opcodes(T.bytes(T.tag(d, 51022)));
    // the crop the camera meant
    const co = T.has(d, 50719) ? T.all(T.tag(d, 50719)) : [0, 0], cs = T.has(d, 50720) ? T.all(T.tag(d, 50720)) : [W, H];
    const crop = { x: Math.round(co[0]), y: Math.round(co[1]), w: Math.min(W - Math.round(co[0]), Math.round(cs[0])), h: Math.min(H - Math.round(co[1]), Math.round(cs[1])) };
    // colour: the matrices for the light the camera measured
    const tag = (k, n) => { const t = T.tag(d0, k) || T.tag(d, k); return t && t.count >= n ? T.all(t) : null; };
    const m3 = a => a && a.length >= 9 ? [a.slice(0, 3), a.slice(3, 6), a.slice(6, 9)] : null;
    const CM1 = m3(tag(50721, 9)), CM2 = m3(tag(50722, 9)), CC1 = m3(tag(50723, 9)), CC2 = m3(tag(50724, 9)), FM1 = m3(tag(50964, 9)), FM2 = m3(tag(50965, 9));
    const I1 = ILLUM[T.num(d0, 50778, 0, 21)] || 6504, I2 = ILLUM[T.num(d0, 50779, 0, 21)] || 6504;
    const AB = tag(50727, 3) ? diag(tag(50727, 3)) : diag([1, 1, 1]);
    if (!CM1) throw new Error('this DNG has no colour matrix');
    const pick = (A, B, w) => !B ? A : !A ? B : A.map((r, i) => r.map((v, j) => v * w + B[i][j] * (1 - w)));
    // weight between the two matrices by inverse temperature, as the DNG book has it
    const weight = Tk => { if (!CM2 || I1 === I2) return 1; const a = 1 / I1, b = 1 / I2, x = 1 / Tk; return Math.max(0, Math.min(1, (x - b) / (a - b))); };
    const XYZtoCam = Tk => { const w = weight(Tk); return mul3(mul3(AB, pick(CC1, CC2, w) || diag([1, 1, 1])), pick(CM1, CM2, w)); };
    let neutral = tag(50728, 3);
    if (!neutral && tag(50729, 2)) { const xy = tag(50729, 2); neutral = mulv(XYZtoCam(tempOf(xy).temp), xyz(xy)); }
    neutral ||= [1, 1, 1];
    // the light as shot, as a temperature and tint (found by going round twice, since the matrix depends on it)
    let shot = { temp: 5500, tint: 0 }; for (let k = 0; k < 3; k++) shot = tempOf(xyOfXYZ(mulv(inv3(XYZtoCam(shot.temp)), neutral)));
    const info = { make: T.str(T.tag(d0, 271)), model: T.str(T.tag(d0, 50708)) || T.str(T.tag(d0, 272)) };
    return { kind: 'dng', W, H, spp, data, pat, pw, ph, ops2, ops3, crop, orient: T.num(d0, 274, 0, 1), baseline: T.num(d0, 50730, 0, 0) || 0,
      neutral, shot, XYZtoCam, FM: (Tk => FM1 || FM2 ? pick(FM1, FM2, weight(Tk)) : null), AB, info, gained: false };
  }

  // ----- developing -----
  // the camera's colours to linear sRGB, for white balance multipliers mul (applied to the data first)
  function matrixFor(D, dev) {
    const Tk = dev.temp ?? D.shot.temp;
    const n = dev.temp == null && dev.tint == null ? D.neutral : (() => { const c = mulv(D.XYZtoCam(Tk), xyz(xyOf(Tk, dev.tint ?? D.shot.tint))); const m = c[1] || 1; return c.map(v => v / m); })();
    const mul0 = n.map(v => 1 / Math.max(1e-6, v)), lo = Math.min(...mul0), mul = mul0.map(v => v / lo);
    const FM = D.FM(Tk);
    let M;
    if (FM) { const ref = mulv(inv3(D.AB), n), Dg = diag(ref.map(v => 1 / Math.max(1e-6, v)));
      // the data arrives multiplied by mul: divided back, then through the forward matrix to XYZ (D50) and on to sRGB
      M = mul3(XYZD50_SRGB, mul3(mul3(mul3(FM, Dg), inv3(D.AB)), diag(mul.map(v => 1 / v)))); }
    else { const camRgb = mul3(D.XYZtoCam(Tk), SRGB_XYZ).map(r => { const s = r[0] + r[1] + r[2] || 1; return r.map(v => v / s); }); M = inv3(camRgb); }
    return { mul, M };
  }
  // tone: what the sliders do to brightness (Y, linear), colours kept
  function toner(dev) {
    const hi = Math.max(-1, Math.min(1, (+dev.hi || 0) / 100)), sh = Math.max(-1, Math.min(1, (+dev.sh || 0) / 100)), wh = Math.max(-1, Math.min(1, (+dev.wh || 0) / 100)), bl = Math.max(-1, Math.min(1, (+dev.bl || 0) / 100));
    const k = 0.8 + 0.15 * hi, flat = dev.look === 'flat', bk = -bl * 0.03;
    const ss = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    return Y => {
      Y = (Y - bk) / (1 - bk);
      if (wh) Y *= 2 ** (0.6 * wh * ss(0.25, 1, Y));
      if (Y <= 0) return 0;
      if (sh) Y *= 1 + sh * 1.2 * Math.exp(-Y * 12);
      if (hi < 0) Y *= 1 + hi * 0.5 * ss(0.3, 2, Y);
      if (flat || Y <= k) return Y;
      return k + (1 - k) * (1 - Math.exp(-(Y - k) / (1 - k)));
    };
  }
  const ENC = new Uint8ClampedArray(4097); for (let i = 0; i <= 4096; i++) { const v = i / 4096; ENC[i] = Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055)); }
  // the developed picture: full size (scale 1), or half size from each 2 by 2 block for a fast look while sliding
  function develop(D, dev0 = {}, half = false) {
    const dev = { ...DEV, ...dev0 };
    if (!D.gained && D.ops2.length) { for (const op of D.ops2) if (op.id === 9) gainMap(op, D.data, D.W, D.H, D.spp); D.gained = true; }
    const { mul, M } = matrixFor(D, dev), tone0 = toner(dev), gain = 2 ** ((+dev.ev || 0) + D.baseline);
    const TN = 16384, TOP = 8, TL = new Float32Array(TN + 1); for (let i = 0; i <= TN; i++) TL[i] = tone0(i / TN * TOP);
    const tone = Y => { if (Y >= TOP) return tone0(Y); const f = Y / TOP * TN, i = f | 0; return TL[i] + (TL[i + 1] - TL[i]) * (f - i); };
    const { W, H, spp, data, pat, pw, ph, crop } = D;
    const s = half && D.pat ? 2 : 1, ow = Math.floor(crop.w / s), oh = Math.floor(crop.h / s);
    const out = new ImageData(Math.max(1, ow), Math.max(1, oh)), px = out.data;
    // the mosaic with white balance applied and clipped where the sensor was full (so blown highlights stay white)
    const at = (x, y) => { x = x < 0 ? -x : x >= W ? 2 * W - x - 2 : x; y = y < 0 ? -y : y >= H ? 2 * H - y - 2 : y; return y * W + x; };
    const colour = (x, y) => pat[((((y % ph) + ph) % ph) * pw) + (((x % pw) + pw) % pw)];
    const vv = (x, y) => { const i = at(x, y), c = colour(x, y); return Math.min(1, data[i] * mul[c]); };
    const bayer = pat && pw === 2 && ph === 2 && [...pat].sort().join() === '0,1,1,2';
    const rgb = [0, 0, 0];
    let mm = null;
    if (bayer && !half) { mm = D._m && D._m.length === W * H ? D._m : (D._m = new Float32Array(W * H));
      for (let y = 0; y < H; y++) { const c0 = mul[pat[(y & 1) * 2]], c1 = mul[pat[(y & 1) * 2 + 1]], r = y * W;
        for (let x = 0; x < W; x += 2) { const a = data[r + x] * c0; mm[r + x] = a < 1 ? a : 1; if (x + 1 < W) { const b = data[r + x + 1] * c1; mm[r + x + 1] = b < 1 ? b : 1; } } } }
    // the same demosaic inside the picture, two pixels from every edge, reading the multiplied mosaic directly
    function mhcFast(x, y) {
      const i = y * W + x, m = mm, C = m[i], c = pat[(y & 1) * 2 + (x & 1)];
      const ax = m[i - 2] + m[i + 2], ay = m[i - 2 * W] + m[i + 2 * W], hh = m[i - 1] + m[i + 1], vt = m[i - W] + m[i + W], d1 = m[i - W - 1] + m[i - W + 1] + m[i + W - 1] + m[i + W + 1];
      if (c === 1) { const rowIsR = pat[(y & 1) * 2 + ((x + 1) & 1)] === 0, a = (5 * C + 4 * hh - d1 - ax + 0.5 * ay) / 8, b = (5 * C + 4 * vt - d1 - ay + 0.5 * ax) / 8;
        rgb[1] = C; rgb[0] = rowIsR ? a : b; rgb[2] = rowIsR ? b : a; }
      else { rgb[1] = (4 * C + 2 * (hh + vt) - ax - ay) / 8; rgb[c] = C; rgb[2 - c] = (6 * C + 2 * d1 - 1.5 * (ax + ay)) / 8; }
    }
    // Malvar, He and Cutler's demosaic: each missing colour from its neighbours, with the known one's detail added
    function mhc(x, y) {
      const c = colour(x, y), C = vv(x, y);
      const n1 = vv(x, y - 1) + vv(x, y + 1) + vv(x - 1, y) + vv(x + 1, y), d1 = vv(x - 1, y - 1) + vv(x + 1, y - 1) + vv(x - 1, y + 1) + vv(x + 1, y + 1);
      const ax = vv(x - 2, y) + vv(x + 2, y), ay = vv(x, y - 2) + vv(x, y + 2), hh = vv(x - 1, y) + vv(x + 1, y), vt = vv(x, y - 1) + vv(x, y + 1);
      if (c === 1) {
        // green site: red and blue from the row or the column
        const rowIsR = colour(x - 1, y) === 0 || colour(x + 1, y) === 0;
        const alongRow = (5 * C + 4 * hh - (d1) - ax + 0.5 * ay) / 8, alongCol = (5 * C + 4 * vt - (d1) - ay + 0.5 * ax) / 8;
        rgb[1] = C; rgb[0] = rowIsR ? alongRow : alongCol; rgb[2] = rowIsR ? alongCol : alongRow;
      } else {
        const g = (4 * C + 2 * n1 - ax - ay) / 8, o = (6 * C + 2 * d1 - 1.5 * (ax + ay)) / 8;
        rgb[1] = g; rgb[c] = C; rgb[2 - c] = o;
      }
    }
    function generic(x, y) {
      // other mosaics: each colour from the nearest sites that saw it
      const sum = [0, 0, 0], cnt = [0, 0, 0];
      for (let r = 1; r <= 2; r++) { for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { const c = colour(x + dx, y + dy), w = (dx || dy) ? 1 / (dx * dx + dy * dy) : 4; sum[c] += vv(x + dx, y + dy) * w; cnt[c] += w; }
        if (cnt[0] && cnt[1] && cnt[2]) break; }
      for (let c = 0; c < 3; c++) rgb[c] = cnt[c] ? sum[c] / cnt[c] : 0;
    }
    for (let oy = 0; oy < oh; oy++) for (let ox = 0; ox < ow; ox++) {
      const x = crop.x + ox * s, y = crop.y + oy * s;
      if (!pat) { const i = (y * W + x) * spp; for (let c = 0; c < 3; c++) rgb[c] = Math.min(1, data[i + Math.min(c, spp - 1)] * mul[c]); }
      else if (s === 2) { rgb[0] = rgb[1] = rgb[2] = 0; const n = [0, 0, 0]; for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) { const c = colour(x + dx, y + dy); rgb[c] += vv(x + dx, y + dy); n[c]++; } for (let c = 0; c < 3; c++) rgb[c] = n[c] ? rgb[c] / n[c] : 0; }
      else if (bayer) { if (mm && x > 1 && y > 1 && x < W - 2 && y < H - 2) mhcFast(x, y); else mhc(x, y); } else generic(x, y);
      let r = (M[0][0] * rgb[0] + M[0][1] * rgb[1] + M[0][2] * rgb[2]) * gain, g = (M[1][0] * rgb[0] + M[1][1] * rgb[1] + M[1][2] * rgb[2]) * gain, b = (M[2][0] * rgb[0] + M[2][1] * rgb[1] + M[2][2] * rgb[2]) * gain;
      r = r > 0 ? r : 0; g = g > 0 ? g : 0; b = b > 0 ? b : 0;
      const Y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      if (Y > 0) { const Y2 = tone(Y), q = Y2 / Y; r *= q; g *= q; b *= q;
        const mx = Math.max(r, g, b); if (mx > 1) { const t = Y2 >= 1 ? 1 : (mx - 1) / (mx - Y2); r += (Y2 - r) * t; g += (Y2 - g) * t; b += (Y2 - b) * t; } }
      const o = (oy * ow + ox) * 4;
      px[o] = ENC[Math.min(4096, (r * 4096) | 0)]; px[o + 1] = ENC[Math.min(4096, (g * 4096) | 0)]; px[o + 2] = ENC[Math.min(4096, (b * 4096) | 0)]; px[o + 3] = 255;
    }
    let c = document.createElement('canvas'); c.width = out.width; c.height = out.height; c.getContext('2d').putImageData(out, 0, 0);
    // after the colours: vignetting and distortion the lens left, from the file's own corrections
    if (dev.lens !== false) for (const op of D.ops3) { if (op.id === 1) c = warp(c, op); else if (op.id === 3) c = vignette(c, op); else if (op.id === 9) c = gainCanvas(c, op); }
    return orient(c, D.orient);
  }
  function warp(c, op) {
    const v = op.dv, planes = v.getUint32(0); if (!planes) return c;
    const k = [0, 1, 2, 3, 4, 5].map(i => v.getFloat64(4 + i * 8)), cx = v.getFloat64(4 + planes * 48), cy = v.getFloat64(12 + planes * 48);
    const W = c.width, H = c.height, src = c.getContext('2d').getImageData(0, 0, W, H).data, out = new ImageData(W, H), d = out.data;
    const X0 = cx * (W - 1), Y0 = cy * (H - 1), m = Math.max(Math.hypot(X0, Y0), Math.hypot(W - 1 - X0, Y0), Math.hypot(X0, H - 1 - Y0), Math.hypot(W - 1 - X0, H - 1 - Y0)) || 1;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const dx = (x - X0) / m, dy = (y - Y0) / m, r2 = dx * dx + dy * dy, f = k[0] + r2 * (k[1] + r2 * (k[2] + r2 * k[3]));
      const sx = X0 + m * (dx * f + 2 * k[4] * dx * dy + k[5] * (r2 + 2 * dx * dx)), sy = Y0 + m * (dy * f + k[4] * (r2 + 2 * dy * dy) + 2 * k[5] * dx * dy);
      const x0 = Math.floor(sx), y0 = Math.floor(sy), ax = sx - x0, ay = sy - y0, o = (y * W + x) * 4;
      if (x0 < 0 || y0 < 0 || x0 >= W - 1 || y0 >= H - 1) { const q = (Math.max(0, Math.min(H - 1, Math.round(sy))) * W + Math.max(0, Math.min(W - 1, Math.round(sx)))) * 4; for (let ch = 0; ch < 4; ch++) d[o + ch] = src[q + ch]; continue; }
      const p = (y0 * W + x0) * 4;
      for (let ch = 0; ch < 4; ch++) d[o + ch] = (src[p + ch] * (1 - ax) + src[p + 4 + ch] * ax) * (1 - ay) + (src[p + W * 4 + ch] * (1 - ax) + src[p + W * 4 + 4 + ch] * ax) * ay;
    }
    c.getContext('2d').putImageData(out, 0, 0); return c;
  }
  function vignette(c, op) {
    const v = op.dv, k = [0, 1, 2, 3, 4].map(i => v.getFloat64(i * 8)), cx = v.getFloat64(40), cy = v.getFloat64(48);
    const W = c.width, H = c.height, x2 = c.getContext('2d'), im = x2.getImageData(0, 0, W, H), d = im.data;
    const X0 = cx * (W - 1), Y0 = cy * (H - 1), m = Math.max(Math.hypot(X0, Y0), Math.hypot(W - X0, H - Y0), Math.hypot(W - X0, Y0), Math.hypot(X0, H - Y0)) || 1;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const r2 = ((x - X0) ** 2 + (y - Y0) ** 2) / (m * m); const g = 1 + r2 * (k[0] + r2 * (k[1] + r2 * (k[2] + r2 * (k[3] + r2 * k[4]))));
      const o = (y * W + x) * 4; for (let ch = 0; ch < 3; ch++) { const lin = d[o + ch] / 255; d[o + ch] = 255 * Math.min(1, (lin ** 2.2 * g) ** (1 / 2.2)); } }
    x2.putImageData(im, 0, 0); return c;
  }
  function gainCanvas(c, op) {
    const W = c.width, H = c.height, x2 = c.getContext('2d'), im = x2.getImageData(0, 0, W, H), f = new Float32Array(W * H * 3);
    for (let i = 0, j = 0; i < f.length; i += 3, j += 4) for (let ch = 0; ch < 3; ch++) f[i + ch] = (im.data[j + ch] / 255) ** 2.2;
    gainMap(op, f, W, H, 3);
    for (let i = 0, j = 0; i < f.length; i += 3, j += 4) for (let ch = 0; ch < 3; ch++) im.data[j + ch] = 255 * Math.min(1, f[i + ch] ** (1 / 2.2));
    x2.putImageData(im, 0, 0); return c;
  }
  // the eight ways a camera can say the picture is turned or flipped (TIFF orientation)
  function orient(img, o) {
    const w = img.width, h = img.height, swap = o >= 5 && o <= 8;
    const c = document.createElement('canvas'); c.width = swap ? h : w; c.height = swap ? w : h; const x = c.getContext('2d');
    const M = { 1: [1, 0, 0, 1, 0, 0], 2: [-1, 0, 0, 1, w, 0], 3: [-1, 0, 0, -1, w, h], 4: [1, 0, 0, -1, 0, h], 5: [0, 1, 1, 0, 0, 0], 6: [0, 1, -1, 0, h, 0], 7: [0, -1, -1, 0, h, w], 8: [0, -1, 1, 0, 0, w] }[o] || [1, 0, 0, 1, 0, 0];
    x.setTransform(...M); x.drawImage(img, 0, 0); return c;
  }

  // ----- in the project -----
  const toURL = c => c.toDataURL('image/jpeg', 0.95);
  const readURL = f => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(f); });
  // a raw file as a picture: { src, w, h, raw } for a DNG (with what it needs to be developed again), or the camera's
  // own picture from inside other raw files ({ src, w, h, preview: true })
  async function load(f, current = () => true) {
    const buf = await f.arrayBuffer(); if (!current()) return null;
    const T = tiff(buf), dng = T && T.list.some(d => T.has(d, 50706));
    let why = '';
    if (dng) {
      try { const D = await decodeDng(buf, T); if (!current()) return null;
        const c = develop(D, DEV);
        return { D, src: toURL(c), w: c.width, h: c.height, raw: { file: f.name, dev: { ...DEV }, shot: D.shot, camera: D.info.model && D.info.make && D.info.model.toLowerCase().startsWith(D.info.make.toLowerCase()) ? D.info.model : [D.info.make, D.info.model].filter(Boolean).join(' ').trim() } }; }
      catch (e) { why = e.message || String(e); }
    }
    if (!current()) return null;
    const c = await preview(buf, T); if (!current()) return null;
    if (!c) throw new Error(why || `${f.name} has no picture in it that Riptide can read`);
    return { src: toURL(c), w: c.width, h: c.height, preview: true, why };
  }
  async function decoded(id) {
    const project = S, A = S.assets?.[id]; if (!A?.raw) return null;
    if (CACHE.has(id)) return CACHE.get(id);
    if (!A.rawSrc) return null;
    const current = () => S === project && S.assets?.[id] === A;
    const buf = await (await fetch(A.rawSrc)).arrayBuffer(); if (!current()) return null;
    const T = tiff(buf); if (!T) return null;
    const D = await decodeDng(buf, T); if (!current()) return null;
    CACHE.set(id, D); return D;
  }
  // a dropped file: into the project as a picture, the raw kept with it (up to LIMIT) to develop again
  async function add(f) {
    const project = S; status(`Developing ${f.name}…`);
    let r, asset;
    try {
      r = await load(f, () => S === project); if (S !== project || !r) return null;
      asset = { name: f.name.replace(/\.[^.]+$/, '') + '.jpg', src: r.src, w: r.w, h: r.h };
      if (r.raw) {
        asset.raw = r.raw;
        if (f.size <= LIMIT) asset.rawSrc = await readURL(new File([f], f.name, { type: 'image/x-adobe-dng' }));
      }
    } catch (e) { if (S === project) status(`Could not read ${f.name}: ${e.message || e}`); return null; }
    if (S !== project) return null;
    const id = 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    // Publish the developed picture, original sensor bytes and decoder
    // together, only to the document that requested this import.
    S.assets[id] = asset; if (r.raw) CACHE.set(id, r.D);
    NOTE.set(id, r.raw ? `Developed ${f.name}${r.raw.camera ? ` from ${r.raw.camera}` : ''}: its Raw photo section develops it again${f.size > LIMIT ? ' until you close the project (the file is too big to keep in it)' : ''}`
      : `${f.name} opened as the full-size picture its camera stored in it${r.why ? ` (${r.why})` : ''}. Riptide develops DNG raw files from the sensor data itself`);
    return id;
  }
  // develop a raw picture again with new settings: every layer showing it follows (half size first while sliding)
  let pending = null, busy = false;
  async function redevelop(id, dev, final = true) {
    const project = S, A = S.assets?.[id]; if (!A?.raw) throw new Error('that picture is not a raw photo');
    const D = await decoded(id);
    if (S !== project || S.assets?.[id] !== A) throw new Error('The project changed before the raw photo finished developing.');
    if (!D) throw new Error('the raw file is no longer in the project: drop it in again to develop it');
    const next = { ...DEV, ...A.raw.dev, ...dev }; A.raw.dev = next;
    const c = develop(D, next, !final); A.src = toURL(c);
    if (final) { A.w = c.width; A.h = c.height; }
    return next;
  }
  // from the panel: a slide redevelops at half size, then at full size once it settles
  function change(id, dev) {
    pending = { id, dev }; if (busy) return;
    busy = true;
    (async () => {
      try { while (pending) { const p = pending; pending = null; await redevelop(p.id, p.dev, false); render(); await new Promise(r => setTimeout(r, 30)); }
        clearTimeout(change.t); change.t = setTimeout(async () => { const A = S.assets[id]; await redevelop(id, {}, true); render(); commit(); refresh(true, false); status('Developed again'); }, 350); }
      catch (e) { status(`Could not develop it: ${e.message || e}`); }
      finally { busy = false; }
    })();
  }
  const assetOf = L => L && (L.type === 'image') && S.assets?.[L.p.asset]?.raw ? L.p.asset : null;
  // the panel: a section of its own on any picture layer that shows a raw photo
  DEFAULTS.rawDev = null; LABEL.rawDev = 'Raw photo';
  PROPS.image.push('rawDev');
  const gi = GROUPS.findIndex(g => g[0] === 'Develop'); GROUPS.splice(gi < 0 ? GROUPS.length : gi, 0, ['Raw photo', ['rawDev']]);
  (window.GROUP_SHOW ||= {})['Raw photo'] = L => !!assetOf(L);
  const SLIDERS = [['ev', 'Exposure', -5, 5, 0.05], ['temp', 'Temp K', 2000, 12000, 50], ['tint', 'Tint', -150, 150, 1], ['hi', 'Highlights', -100, 100, 1], ['sh', 'Shadows', -100, 100, 1], ['wh', 'Whites', -100, 100, 1], ['bl', 'Blacks', -100, 100, 1]];
  const PANEL = window.PANEL_HTML || (window.PANEL_HTML = {});
  PANEL.rawDev = L => {
    const id = assetOf(L); if (!id) return '';
    const A = S.assets[id], d = { ...DEV, ...A.raw.dev }, shot = A.raw.shot || { temp: 5500, tint: 0 };
    const v = k => k === 'temp' ? d.temp ?? shot.temp : k === 'tint' ? d.tint ?? shot.tint : d[k];
    return `<p class="note wide">${esc(A.raw.camera || 'Raw photo')}, developed from the sensor data${A.rawSrc || CACHE.has(id) ? '' : ': drop the file in again to develop it'}</p>` +
      SLIDERS.map(([k, label, lo, hi, st]) => `<div class="row wide rawrow"><label>${label}</label><input type="range" min="${lo}" max="${hi}" step="${st}" value="${v(k)}" data-raw="${k}"><span class="rawval">${k === 'ev' ? (+v(k)).toFixed(2) : Math.round(v(k))}</span></div>`).join('') +
      `<div class="row wide"><label>Look</label><button class="selectbtn" data-rawlook="1"><span>${d.look === 'flat' ? 'Flat (no roll-off)' : 'Natural'}</span></button></div>` +
      `<div class="row wide"><label>Lens fixes</label><button class="tb small${d.lens !== false ? ' on' : ''}" data-rawlens="1">${d.lens !== false ? 'On' : 'Off'}</button></div>` +
      `<div class="btnrow wide rawbtns"><button class="tb small" data-rawshot="1" title="White balance back to what the camera measured">As shot</button><button class="tb small" data-rawreset="1" title="Every setting back to how it opened">Reset</button></div>`;
  };
  const css = document.createElement('style');
  css.textContent = '.rawrow input[type=range]{flex:1;min-width:0;margin:0 10px}.rawrow .rawval{min-width:44px;text-align:right;font-variant-numeric:tabular-nums;color:var(--muted,#999)}.rawbtns{justify-content:flex-start;gap:8px;margin-top:6px}.rawbtns .tb{flex:0 0 auto;padding:0 12px}';
  document.head.append(css);
  const props = document.getElementById('props');
  props?.addEventListener('input', e => { const t = e.target.closest?.('[data-raw]'); if (!t) return; const L = cur(), id = assetOf(L); if (!id) return;
    const k = t.dataset.raw, val = +t.value; t.parentElement.querySelector('.rawval').textContent = k === 'ev' ? val.toFixed(2) : Math.round(val); change(id, { [k]: val }); });
  props?.addEventListener('click', e => {
    const L = cur(), id = assetOf(L); if (!id) return;
    if (e.target.closest('[data-rawlook]')) { UI.menu(e.target.closest('[data-rawlook]'), [{ value: 'natural', label: 'Natural: bright parts roll off softly' }, { value: 'flat', label: 'Flat: clipped at white, nothing rolled off' }], S.assets[id].raw.dev.look || 'natural', v => change(id, { look: v })); }
    else if (e.target.closest('[data-rawlens]')) change(id, { lens: S.assets[id].raw.dev.lens === false });
    else if (e.target.closest('[data-rawshot]')) change(id, { temp: null, tint: null });
    else if (e.target.closest('[data-rawreset]')) change(id, { ...DEV });
  });
  // agents: develop_raw on a layer (or picture) that shows a raw photo
  LIVE.ops.develop_raw = async a => {
    const L = a.id != null ? S.layers.find(l => String(l.id) === String(a.id) || l.name === a.id) : cur();
    const id = a.asset || assetOf(L); if (!id) throw new Error('that layer does not show a raw photo: add a .dng first (add_image)');
    // reset and as shot first, then whatever is given on top
    const dev = a.reset ? { ...DEV } : {}; if (a.as_shot) { dev.temp = null; dev.tint = null; }
    for (const k of ['ev', 'temp', 'tint', 'hi', 'sh', 'wh', 'bl']) if (a[k] !== undefined) dev[k] = a[k] === null ? null : +a[k];
    if (a.lens !== undefined) dev.lens = !!a.lens; if (a.look) dev.look = a.look === 'flat' ? 'flat' : 'natural';
    const next = await redevelop(id, dev, true); commit(); refresh(true, false); render();
    const A = S.assets[id]; return { ok: true, asset: id, settings: next, as_shot: A.raw.shot, camera: A.raw.camera, w: A.w, h: A.h };
  };
  // let go of a picture's decoded sensor data (it is read again from the project when it is next developed)
  const forget = id => CACHE.delete(id);
  function clearDecoded() { CACHE.clear(); NOTE.clear(); }
  function retainDecoded(keep) {
    for (const id of CACHE.keys()) if (!keep(id)) CACHE.delete(id);
    for (const id of NOTE.keys()) if (!keep(id)) NOTE.delete(id);
  }
  const note = id => { const n = NOTE.get(id); NOTE.delete(id); return n; };
  return { is, note, load, add, develop, decodeDng, tiff, preview, lj92, redevelop, change, assetOf, forget, clearDecoded, retainDecoded, DEV, planck, tempOf, xyOf };
})();
