// ---------- OpenEXR: the high dynamic range pictures 3D renderers and compositors trade ----------
// An .exr file keeps light as numbers that go past white (a lamp at 40, the sky at 3), often with passes beside the
// picture itself (depth, normals, mattes), and it is how renders and plates move between 3D, compositing and grading
// programs. Riptide reads scanline and tiled files, in half float, float or whole numbers, stored plain or with RLE,
// ZIP, PIZ, PXR24, B44, B44A, DWAA or DWAB compression (every kind the format has), with a layer's channels picked by
// name (R, G, B and A, or a pass such as ViewLayer.Combined). A picture's HDR picture section sets its exposure in
// stops and how its light is shown: Standard (as a screen shows it, clipped at white), Soft highlights (a filmic
// curve that rolls bright light off instead of clipping it) or Data (the numbers as they are, for depth and mattes).
// The file stays in the project (up to LIMIT), so it can be shown again another way. Riptide also writes EXR: a
// still or every frame of the film as linear half float with alpha, ZIP compressed, for the next program to grade.
const Exr = (() => {
  const LIMIT = 80e6, CACHE = new Map(), NOTE = new Map();
  const is = f => /\.exr$/i.test(f?.name || '');
  const VIEWS = [['standard', 'Standard'], ['soft', 'Soft highlights'], ['data', 'Data (as stored)']];
  const COMP = ['none', 'RLE', 'ZIPS', 'ZIP', 'PIZ', 'PXR24', 'B44', 'B44A', 'DWAA', 'DWAB'];
  const LINES = [1, 1, 1, 16, 32, 16, 32, 32, 32, 256];
  // half float to float, all 65536 of them
  const HALF = new Float32Array(65536);
  for (let h = 0; h < 65536; h++) { const s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 31, m = h & 1023;
    HALF[h] = e === 0 ? s * m * 2 ** -24 : e === 31 ? (m ? NaN : s * Infinity) : s * (1 + m / 1024) * 2 ** (e - 15); }
  const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer);
  function toHalf(v) {
    f32[0] = v; const x = u32[0], s = (x >>> 16) & 0x8000; let e = ((x >>> 23) & 255) - 127 + 15, m = x & 0x7fffff;
    if (e >= 31) return s | 0x7c00 | ((x & 0x7fffffff) > 0x7f800000 ? 0x200 : 0);
    if (e <= 0) { if (e < -10) return s; m |= 0x800000; const sh = 14 - e, r = (m >> sh) + ((m >> (sh - 1)) & 1); return s | r; }
    const r = (e << 10) | (m >> 13); return s | (r + ((m >> 12) & 1));
  }
  const inflate = async u8 => new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
  const deflate = async u8 => new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
  // ZIP and RLE store the bytes split in two halves and as differences: put them back
  function unpredict(t) { for (let i = 1; i < t.length; i++) t[i] = (t[i - 1] + t[i] - 128) & 255;
    const o = new Uint8Array(t.length), h = (t.length + 1) >> 1; for (let i = 0, j = 0; j < t.length; i++) { o[j++] = t[i]; if (j < t.length) o[j++] = t[h + i]; } return o; }
  function predict(raw) { const n = raw.length, t = new Uint8Array(n); let a = 0, b = (n + 1) >> 1; for (let i = 0; i < n; i += 2) { t[a++] = raw[i]; if (i + 1 < n) t[b++] = raw[i + 1]; }
    let p = t[0]; for (let i = 1; i < n; i++) { const d = (t[i] - p + 384) & 255; p = t[i]; t[i] = d; } return t; }
  function unrle(u8, size) { const o = new Uint8Array(size); let i = 0, j = 0;
    while (i < u8.length && j < size) { const c = (u8[i++] << 24) >> 24; if (c < 0) { for (let k = 0; k < -c && j < size; k++) o[j++] = u8[i++]; } else { const v = u8[i++]; for (let k = 0; k <= c && j < size; k++) o[j++] = v; } }
    return o; }

  // ----- PIZ: a Huffman code over a wavelet of the 16-bit values, after a table of the values used -----
  const ENC = 65537, DECBITS = 14, DECSIZE = 1 << DECBITS, DECMASK = DECSIZE - 1, SHORT_RUN = 59, LONG_RUN = 63, SHORTEST_LONG = 2 + LONG_RUN - SHORT_RUN;
  function canonical(hcode) { const n = new Array(59).fill(0); for (let i = 0; i < ENC; i++) n[hcode[i]]++; let c = 0;
    for (let i = 58; i > 0; i--) { const nc = (c + n[i]) >> 1; n[i] = c; c = nc; }
    for (let i = 0; i < ENC; i++) { const l = hcode[i]; if (l > 0) hcode[i] = l | (n[l]++ << 6); } }
  function hufUncompress(u8, at, nCompressed, out) {
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), start = at;
    const im = dv.getUint32(at, true), iM = dv.getUint32(at + 4, true), nBits = dv.getUint32(at + 12, true); at += 20;
    if (im >= ENC || iM >= ENC) throw new Error('a PIZ block has a bad code table');
    const hcode = new Array(ENC).fill(0); let c = 0, lc = 0;
    const bits = n => { while (lc < n) { c = (c << 8) | u8[at++]; lc += 8; } lc -= n; return (c >> lc) & ((1 << n) - 1); };
    for (let i = im; i <= iM; i++) {
      const l = bits(6); hcode[i] = l;
      if (l === LONG_RUN) { let z = bits(8) + SHORTEST_LONG; if (i + z > iM + 1) throw new Error('a PIZ code table runs over'); while (z--) hcode[i++] = 0; i--; }
      else if (l >= SHORT_RUN) { let z = l - SHORT_RUN + 2; if (i + z > iM + 1) throw new Error('a PIZ code table runs over'); while (z--) hcode[i++] = 0; i--; }
    }
    canonical(hcode);
    const dlen = new Uint8Array(DECSIZE), dlit = new Int32Array(DECSIZE), dlong = new Array(DECSIZE);
    for (let i = im; i <= iM; i++) { const code = hcode[i] >>> 6, l = hcode[i] & 63; if (code >> l) throw new Error('a PIZ code is too long');
      if (l > DECBITS) { const k = code >>> (l - DECBITS); if (dlen[k]) throw new Error('a PIZ code table clashes'); (dlong[k] ||= []).push(i); }
      else if (l) { const base = code << (DECBITS - l); for (let k = 0; k < 1 << (DECBITS - l); k++) { if (dlen[base + k] || dlong[base + k]) throw new Error('a PIZ code table clashes'); dlen[base + k] = l; dlit[base + k] = i; } } }
    let o = 0; const no = out.length;
    const put = po => { if (po === iM) { if (lc < 8) { c = (c << 8) | u8[at++]; lc += 8; } lc -= 8; let cs = (c >> lc) & 255; const s = out[o - 1]; while (cs-- > 0 && o < no) out[o++] = s; } else if (o < no) out[o++] = po; };
    const end = at + ((nBits + 7) >> 3);
    if (end > start + nCompressed + 1) throw new Error('a PIZ block is cut short');
    c = 0; lc = 0;
    while (at < end) {
      c = (c << 8) | u8[at++]; lc += 8;
      while (lc >= DECBITS) {
        const k = (c >> (lc - DECBITS)) & DECMASK;
        if (dlen[k]) { lc -= dlen[k]; put(dlit[k]); }
        else { const L = dlong[k]; if (!L) throw new Error('a PIZ block has a code it does not list'); let hit = false;
          for (const s of L) { const l = hcode[s] & 63; while (lc < l && at < end) { c = (c << 8) | u8[at++]; lc += 8; }
            if (lc >= l && (hcode[s] >>> 6) === ((c >> (lc - l)) & ((1 << l) - 1))) { lc -= l; put(s); hit = true; break; } }
          if (!hit) throw new Error('a PIZ block has a code it does not list'); }
      }
    }
    const i = (8 - nBits) & 7; c >>= i; lc -= i;
    while (lc > 0) { const k = (c << (DECBITS - lc)) & DECMASK; if (!dlen[k]) throw new Error('a PIZ block ends inside a code'); lc -= dlen[k]; put(dlit[k]); }
  }
  function wav2Decode(b, j, nx, ox, ny, oy, mx) {
    const w14 = mx < (1 << 14), n = nx > ny ? ny : nx; let p = 1, p2;
    while (p <= n) p <<= 1; p >>= 1; p2 = p; p >>= 1;
    const d14 = (l, h) => { const ls = (l << 16) >> 16, hs = (h << 16) >> 16, ai = ls + (hs & 1) + (hs >> 1); return [ai & 65535, (ai - hs) & 65535]; };
    const d16 = (l, h) => { const bb = (l - (h >> 1)) & 65535, aa = (h + bb - 32768) & 65535; return [aa, bb]; };
    const dec = w14 ? d14 : d16;
    while (p >= 1) {
      let py = 0; const ey = py + oy * (ny - p2), oy1 = oy * p, oy2 = oy * p2, ox1 = ox * p, ox2 = ox * p2;
      for (; py <= ey; py += oy2) {
        let px = py; const ex = py + ox * (nx - p2);
        for (; px <= ex; px += ox2) { const p01 = px + ox1, p10 = px + oy1, p11 = p10 + ox1;
          const [i00, i10] = dec(b[px + j], b[p10 + j]), [i01, i11] = dec(b[p01 + j], b[p11 + j]);
          const [a0, b0] = dec(i00, i01), [a1, b1] = dec(i10, i11); b[px + j] = a0; b[p01 + j] = b0; b[p10 + j] = a1; b[p11 + j] = b1; }
        if (nx & p) { const p10 = px + oy1, [a, bb] = dec(b[px + j], b[p10 + j]); b[p10 + j] = bb; b[px + j] = a; }
      }
      if (ny & p) { let px = py; const ex = py + ox * (nx - p2); for (; px <= ex; px += ox2) { const p01 = px + ox1, [a, bb] = dec(b[px + j], b[p01 + j]); b[p01 + j] = bb; b[px + j] = a; } }
      p2 = p; p >>= 1;
    }
  }
  function unpiz(u8, chans, nx, ny) {
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength); let at = 0;
    const cd = []; let tot = 0; for (const ch of chans) { const size = ch.type === 1 ? 1 : 2, w = Math.ceil(nx / ch.xs), h = Math.ceil(ny / ch.ys); cd.push({ start: tot, nx: w, ny: h, size }); tot += w * h * size; }
    const minNZ = dv.getUint16(at, true), maxNZ = dv.getUint16(at + 2, true); at += 4; if (maxNZ >= 8192) throw new Error('a PIZ block has a bad value table');
    const bitmap = new Uint8Array(8192); if (minNZ <= maxNZ) { for (let i = 0; i <= maxNZ - minNZ; i++) bitmap[minNZ + i] = u8[at++]; }
    const lut = new Uint16Array(65536); let k = 0; for (let i = 0; i < 65536; i++) if (i === 0 || (bitmap[i >> 3] & (1 << (i & 7)))) lut[k++] = i; const maxValue = k - 1;
    const len = dv.getUint32(at, true); at += 4; const out = new Uint16Array(tot);
    hufUncompress(u8, at, len, out);
    for (const c of cd) for (let j = 0; j < c.size; j++) wav2Decode(out, c.start + j, c.nx, c.size, c.ny, c.nx * c.size, maxValue);
    for (let i = 0; i < tot; i++) out[i] = lut[out[i]];
    // back to the order of plain blocks: line by line, each channel's run of that line
    const res = new Uint8Array(tot * 2), o16 = new Uint8Array(out.buffer); let w = 0; const ends = cd.map(c => c.start);
    for (let y = 0; y < ny; y++) chans.forEach((ch, ci) => { if (y % ch.ys) return; const c = cd[ci], n = c.nx * c.size; res.set(o16.subarray(ends[ci] * 2, (ends[ci] + n) * 2), w); w += n * 2; ends[ci] += n; });
    return res;
  }
  // PXR24: float and half kept as their top bytes, each run of differences, then ZIP's deflate
  function unpxr(t, chans, nx, ny) {
    const out = []; let at = 0;
    for (let y = 0; y < ny; y++) for (const ch of chans) { if (y % ch.ys) continue; const w = Math.ceil(nx / ch.xs);
      if (ch.type === 1) { const b = new Uint8Array(w * 2); let px = 0; for (let x = 0; x < w; x++) { px = (px + ((t[at + x] << 8) | t[at + w + x])) & 65535; b[x * 2] = px & 255; b[x * 2 + 1] = px >> 8; } at += w * 2; out.push(b); }
      else { const four = ch.type === 0, b = new Uint8Array(w * 4); let px = 0;
        for (let x = 0; x < w; x++) { const d = four ? ((t[at + x] << 24) | (t[at + w + x] << 16) | (t[at + 2 * w + x] << 8) | t[at + 3 * w + x]) : ((t[at + x] << 24) | (t[at + w + x] << 16) | (t[at + 2 * w + x] << 8));
          px = (px + d) >>> 0; b[x * 4] = px & 255; b[x * 4 + 1] = (px >>> 8) & 255; b[x * 4 + 2] = (px >>> 16) & 255; b[x * 4 + 3] = px >>> 24; }
        at += w * (four ? 4 : 3); out.push(b); } }
    const n = out.reduce((s, b) => s + b.length, 0), r = new Uint8Array(n); let w = 0; for (const b of out) { r.set(b, w); w += b.length; } return r;
  }

  // B44 and B44A: each 4 by 4 block of a half channel kept in 14 bytes (steps from one value to the next, at a shared
  // scale), or 3 when the block is all one value; other channels stored as they are
  function unb44(u8, chans, nx, ny) {
    let at = 0; const planes = [];
    for (const ch of chans) {
      const w = Math.ceil(nx / ch.xs), h = Math.ceil(ny / ch.ys);
      if (ch.type !== 1) { const n = w * h * 4; planes.push(u8.slice(at, at + n)); at += n; continue; }
      const P = new Uint16Array(w * h), s = new Uint16Array(16);
      for (let y = 0; y < h; y += 4) for (let x = 0; x < w; x += 4) {
        const b = u8.subarray(at);
        if (b[2] >= 13 << 2) { let v = (b[0] << 8) | b[1]; v = v & 0x8000 ? v & 0x7fff : ~v & 0xffff; s.fill(v); at += 3; }
        else {
          s[0] = (b[0] << 8) | b[1]; const sh = b[2] >> 2, bias = 0x20 << sh, d = v => ((v & 0x3f) << sh) - bias;
          s[4] = s[0] + d((b[2] << 4) | (b[3] >> 4)); s[8] = s[4] + d((b[3] << 2) | (b[4] >> 6)); s[12] = s[8] + d(b[4]);
          s[1] = s[0] + d(b[5] >> 2); s[5] = s[4] + d((b[5] << 4) | (b[6] >> 4)); s[9] = s[8] + d((b[6] << 2) | (b[7] >> 6)); s[13] = s[12] + d(b[7]);
          s[2] = s[1] + d(b[8] >> 2); s[6] = s[5] + d((b[8] << 4) | (b[9] >> 4)); s[10] = s[9] + d((b[9] << 2) | (b[10] >> 6)); s[14] = s[13] + d(b[10]);
          s[3] = s[2] + d(b[11] >> 2); s[7] = s[6] + d((b[11] << 4) | (b[12] >> 4)); s[11] = s[10] + d((b[12] << 2) | (b[13] >> 6)); s[15] = s[14] + d(b[13]);
          for (let i = 0; i < 16; i++) s[i] = s[i] & 0x8000 ? s[i] & 0x7fff : ~s[i] & 0xffff;
          at += 14;
        }
        for (let r = 0; r < 4 && y + r < h; r++) for (let c = 0; c < 4 && x + c < w; c++) P[(y + r) * w + x + c] = s[r * 4 + c];
      }
      planes.push(new Uint8Array(P.buffer));
    }
    // back to the order of plain blocks: line by line, each channel's run of that line
    const total = planes.reduce((n, p) => n + p.length, 0), out = new Uint8Array(total); let w = 0;
    for (let y = 0; y < ny; y++) chans.forEach((ch, ci) => { if (y % ch.ys) return; const cw = Math.ceil(nx / ch.xs) * (ch.type === 1 ? 2 : 4), row = (y / ch.ys) | 0;
      out.set(planes[ci].subarray(row * cw, row * cw + cw), w); w += cw; });
    return out;
  }
  // DWAA and DWAB: the colour channels as 8 by 8 blocks of a cosine transform in a perceptual curve (lossy, like a
  // JPEG of light), with each block's first term and the rest kept apart; alpha run-length coded; anything else zipped
  const ZZ = (() => { const z = []; for (let s = 0; s < 15; s++) { const r = []; for (let y = 0; y < 8; y++) { const x = s - y; if (x >= 0 && x < 8) r.push(y * 8 + x); } z.push(...(s % 2 ? r : r.reverse())); } return z; })();
  const IDCT = (() => { const pi = 3.14159, m = new Float64Array(64); for (let n = 0; n < 8; n++) for (let k = 0; k < 8; k++) m[n * 8 + k] = (k ? .5 : .5 * Math.cos(pi / 4)) * Math.cos((2 * n + 1) * k * pi / 16); return m; })();
  function idct(d) { const t = new Float64Array(64);
    for (let r = 0; r < 8; r++) for (let n = 0; n < 8; n++) { let v = 0; for (let k = 0; k < 8; k++) v += IDCT[n * 8 + k] * d[r * 8 + k]; t[r * 8 + n] = v; }
    for (let c = 0; c < 8; c++) for (let n = 0; n < 8; n++) { let v = 0; for (let k = 0; k < 8; k++) v += IDCT[n * 8 + k] * t[k * 8 + c]; d[n * 8 + c] = v; } }
  const LIN_LUT = (() => { const L = new Uint16Array(65536); for (let h = 0; h < 65536; h++) { if ((h & 0x7c00) === 0x7c00) { L[h] = 0; continue; } const f = HALF[h], a = Math.abs(f), sg = f < 0 ? -1 : 1;
    L[h] = toHalf(sg * (a <= 1 ? Math.pow(a, 2.2) : Math.exp(2.2 * (a - 1)))); } return L; })();
  async function undwa(u8, chans, nx, ny) {
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength); let at = 0; const q = () => { const v = Number(dv.getBigUint64(at, true)); at += 8; return v; };
    const H = { version: q(), unkRaw: q(), unkSize: q(), acSize: q(), dcSize: q(), rleSize: q(), rleCoded: q(), rleRaw: q(), acCount: q(), dcCount: q(), acComp: q() };
    if (H.version < 2) throw new Error('it uses an old kind of DWA compression');
    const rules = []; let left = dv.getUint16(at, true) - 2; at += 2;
    while (left > 0) { let nm = ''; while (u8[at]) nm += String.fromCharCode(u8[at++]); at++; const v = u8[at++], type = u8[at++];
      rules.push({ suffix: nm, csc: ((v >> 4) & 15) - 1, scheme: (v >> 2) & 3, nocase: !!(v & 1), type }); left -= nm.length + 3; }
    const cd = chans.map((c, i) => { const k = c.name.lastIndexOf('.'), pre = k < 0 ? '' : c.name.slice(0, k), suf = k < 0 ? c.name : c.name.slice(k + 1);
      const r = rules.find(r => r.type === c.type && (r.nocase ? r.suffix.toLowerCase() === suf.toLowerCase() : r.suffix === suf)); return { i, pre, scheme: r ? r.scheme : 0, csc: r ? r.csc : -1, type: c.type, plin: c.plin }; });
    const take = n => { const b = u8.subarray(at, at + n); at += n; return b; };
    const unk = H.unkSize ? await inflate(take(H.unkSize)) : null;
    let ac = null;
    if (H.acSize) { if (H.acComp === 0) { ac = new Uint16Array(H.acCount); hufUncompress(u8, at, H.acSize, ac); at += H.acSize; } else { const b = await inflate(take(H.acSize)); ac = new Uint16Array(b.buffer, b.byteOffset, b.byteLength >> 1); } }
    let dc = null; if (H.dcSize) { const b = unpredict(await inflate(take(H.dcSize))); dc = new Uint16Array(b.buffer, b.byteOffset, b.byteLength >> 1); }
    const rle = H.rleRaw ? unrle(await inflate(take(H.rleSize)), H.rleRaw) : null;
    // each channel's values, as half bits (or float for FLOAT channels written plainly)
    const vals = cd.map(() => null), bpp = c => c.type === 1 ? 2 : 4;
    const BX = Math.ceil(nx / 8), BY = Math.ceil(ny / 8), nb = BX * BY; let acAt = 0, dcAt = 0;
    const decodeSet = idx => {
      const n = idx.length, out = idx.map(() => new Uint16Array(nx * ny)), D = idx.map(() => new Float64Array(64));
      for (let by = 0; by < BY; by++) for (let bx = 0; bx < BX; bx++) {
        for (let c = 0; c < n; c++) { const z = new Uint16Array(64); z[0] = dc[dcAt + c * nb + by * BX + bx];
          for (let k = 1; k < 64;) { const v = ac[acAt++]; if (v === 0xff00) break; if (v >> 8 === 0xff) k += v & 0xff; else z[k++] = v; }
          const d = D[c]; for (let k = 0; k < 64; k++) d[ZZ[k]] = HALF[z[k]]; idct(d); }
        if (n === 3) for (let i = 0; i < 64; i++) { const y = D[0][i], cb = D[1][i], cr = D[2][i]; D[0][i] = y + 1.5747 * cr; D[1][i] = y - .1873 * cb - .4682 * cr; D[2][i] = y + 1.8556 * cb; }
        for (let c = 0; c < n; c++) { const lin = !cd[idx[c]].plin;
          for (let r = 0; r < 8; r++) { const y = by * 8 + r; if (y >= ny) break; for (let x = 0; x < 8; x++) { const X = bx * 8 + x; if (X >= nx) break; const h = toHalf(D[c][r * 8 + x]); out[c][y * nx + X] = lin ? LIN_LUT[h] : h; } } }
      }
      dcAt += n * nb; idx.forEach((ci, c) => { vals[ci] = out[c]; cd[ci].done = true; });
    };
    // the colour sets first, in order of their layer names, then each lossy channel alone
    const sets = new Map(); for (const c of cd) if (c.scheme === 1 && c.csc >= 0) { if (!sets.has(c.pre)) sets.set(c.pre, []); sets.get(c.pre)[c.csc] = c.i; }
    for (const k of [...sets.keys()].sort()) { const S3 = sets.get(k); if (S3[0] != null && S3[1] != null && S3[2] != null) decodeSet(S3); }
    for (const c of cd) if (c.scheme === 1 && !c.done) decodeSet([c.i]);
    // back to plain block order
    const out = new Uint8Array(chans.reduce((s, c) => s + nx * ny * bpp(c), 0)), ov = new DataView(out.buffer); let w = 0, rAt = 0, uAt = 0;
    const rleStart = [], unkStart = []; for (const c of cd) { if (c.scheme === 2) { rleStart[c.i] = rAt; rAt += nx * ny * bpp(c); } else if (c.scheme !== 1) { unkStart[c.i] = uAt; uAt += nx * ny * bpp(c); } }
    for (let y = 0; y < ny; y++) for (const c of cd) { const b = bpp(c);
      for (let x = 0; x < nx; x++) { const i = y * nx + x;
        if (c.scheme === 1) { const h = vals[c.i][i]; if (c.type === 1) ov.setUint16(w, h, true); else ov.setFloat32(w, HALF[h], true); }
        else if (c.scheme === 2) for (let k = 0; k < b; k++) out[w + k] = rle[rleStart[c.i] + k * nx * ny + i];
        else for (let k = 0; k < b; k++) out[w + k] = unk[unkStart[c.i] + i * b + k];
        w += b; } }
    return out;
  }
  // ----- reading a file -----
  function header(buf) {
    const dv = new DataView(buf), u8 = new Uint8Array(buf);
    if (dv.getUint32(0, true) !== 20000630) throw new Error('it is not an OpenEXR file');
    const ver = dv.getUint32(4, true), flags = ver & ~255;
    if (flags & 0x800) throw new Error('it holds deep data (many samples a pixel), which Riptide does not read');
    if (flags & 0x1000) throw new Error('it has several parts; save it as one part (one layer per file) to open it here');
    let at = 8; const str = () => { let s = ''; while (u8[at]) s += String.fromCharCode(u8[at++]); at++; return s; };
    const H = { tiled: !!(flags & 0x200) };
    for (;;) { const name = str(); if (!name) break; const type = str(), size = dv.getInt32(at, true); at += 4; const v = at; at += size;
      if (type === 'chlist') { const ch = []; let p = v; while (u8[p]) { let s = ''; while (u8[p]) s += String.fromCharCode(u8[p++]); p++; ch.push({ name: s, type: dv.getInt32(p, true), plin: u8[p + 4], xs: dv.getInt32(p + 8, true), ys: dv.getInt32(p + 12, true) }); p += 16; } H.channels = ch; }
      else if (type === 'compression') H.compression = u8[v];
      else if (type === 'box2i') H[name] = [dv.getInt32(v, true), dv.getInt32(v + 4, true), dv.getInt32(v + 8, true), dv.getInt32(v + 12, true)];
      else if (type === 'lineOrder') H.lineOrder = u8[v];
      else if (type === 'tiledesc') H.tiles = { w: dv.getUint32(v, true), h: dv.getUint32(v + 4, true), mode: u8[v + 8] & 15, round: u8[v + 8] >> 4 };
      else if (type === 'float' && name === 'pixelAspectRatio') H.aspect = dv.getFloat32(v, true); }
    H.start = at; return H;
  }
  async function decode(buf) {
    const H = header(buf), dv = new DataView(buf), u8 = new Uint8Array(buf);
    const [x0, y0, x1, y1] = H.dataWindow, W = x1 - x0 + 1, Ht = y1 - y0 + 1, comp = H.compression ?? 0;
    if (!(W > 0 && Ht > 0) || W * Ht > 120e6) throw new Error('its picture is empty or too big to open');
    if (comp > 9) throw new Error('it uses a kind of compression Riptide does not know; save it with ZIP or PIZ');
    const chans = H.channels || []; if (!chans.length) throw new Error('it has no channels');
    const data = chans.map(c => new Float32Array(W * Ht)), bpp = c => c.type === 1 ? 2 : 4;
    // one block (or tile) of COLS x ROWS pixels at (bx, by) in the data window, as stored
    const block = async (bx, by, cols, rows, src) => {
      const expect = chans.reduce((s, c) => s + Math.ceil(cols / c.xs) * Math.ceil(rows / c.ys) * bpp(c), 0); let raw;
      if (src.length === expect) raw = src;
      else if (comp === 1) raw = unpredict(unrle(src, expect));
      else if (comp === 2 || comp === 3) raw = unpredict(await inflate(src));
      else if (comp === 4) raw = unpiz(src, chans, cols, rows);
      else if (comp === 5) raw = unpxr(await inflate(src), chans, cols, rows);
      else if (comp === 6 || comp === 7) raw = unb44(src, chans, cols, rows);
      else if (comp === 8 || comp === 9) raw = await undwa(src, chans, cols, rows);
      else raw = src;
      const rv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength); let at = 0;
      for (let r = 0; r < rows; r++) { const y = by + r; chans.forEach((c, ci) => { if (y % c.ys) return; const w = Math.ceil(cols / c.xs), D = data[ci];
        for (let x = 0; x < w; x++) { const v = c.type === 1 ? HALF[rv.getUint16(at, true)] : c.type === 2 ? rv.getFloat32(at, true) : rv.getUint32(at, true); at += bpp(c);
          const px = bx + x * c.xs; if (y < Ht && px < W) for (let sy = 0; sy < c.ys && y + sy < Ht; sy++) for (let sx = 0; sx < c.xs && px + sx < W; sx++) D[(y + sy) * W + px + sx] = v; } }); }
    };
    if (!H.tiled) {
      const L = LINES[comp], n = Math.ceil(Ht / L); let at = H.start;
      for (let i = 0; i < n; i++) { const off = Number(dv.getBigUint64(at + i * 8, true)); if (off + 8 > buf.byteLength) throw new Error('it is cut short');
        const y = dv.getInt32(off, true) - y0, size = dv.getInt32(off + 4, true); await block(0, y, W, Math.min(L, Ht - y), u8.subarray(off + 8, off + 8 + size)); }
    } else {
      const T = H.tiles, nx = Math.ceil(W / T.w), ny = Math.ceil(Ht / T.h); let at = H.start;
      for (let i = 0; i < nx * ny; i++) { const off = Number(dv.getBigUint64(at + i * 8, true)); if (off + 20 > buf.byteLength) throw new Error('it is cut short');
        const tx = dv.getInt32(off, true), ty = dv.getInt32(off + 4, true), lx = dv.getInt32(off + 8, true), ly = dv.getInt32(off + 12, true), size = dv.getInt32(off + 16, true);
        if (lx || ly) continue; const bx = tx * T.w, by = ty * T.h; await block(bx, by, Math.min(T.w, W - bx), Math.min(T.h, Ht - by), u8.subarray(off + 20, off + 20 + size)); }
    }
    // the channels as layers: "R", or "ViewLayer.Combined.R", grouped by what comes before the last dot
    const layers = new Map(); chans.forEach((c, i) => { const k = c.name.lastIndexOf('.'), pre = k < 0 ? '' : c.name.slice(0, k), suf = k < 0 ? c.name : c.name.slice(k + 1); if (!layers.has(pre)) layers.set(pre, {}); layers.get(pre)[suf] = i; });
    return { w: W, h: Ht, data, chans, layers, comp: COMP[comp], half: chans.every(c => c.type === 1), tiled: H.tiled, aspect: H.aspect || 1 };
  }
  // the layer to show first: the plain colours, the render's own picture, or the first with colour in it
  function firstLayer(D) {
    const ks = [...D.layers.keys()], rgb = k => { const L = D.layers.get(k); return L.R != null || L.r != null || L.Y != null; };
    return ks.find(k => k === '' && rgb(k)) ?? ks.find(k => /combined|beauty|rgba/i.test(k) && rgb(k)) ?? ks.find(rgb) ?? ks[0];
  }
  // shown as a picture: exposure in stops, then the view (filmic curve after Narkowicz's fit of the ACES one)
  const enc = v => v <= .0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - .055;
  const soft = v => { const x = v * .6; return Math.max(0, (x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14)); };
  function picture(D, view) {
    const lay = D.layers.get(view.layer ?? firstLayer(D)) || D.layers.get(firstLayer(D)), at = k => lay[k] ?? lay[k.toLowerCase()];
    const R = at('R'), G = at('G'), B = at('B'), A = at('A'), Y = at('Y'), one = [R, G, B, Y].find(v => v != null) ?? Object.values(lay)[0];
    const n = D.w * D.h, c = document.createElement('canvas'); c.width = D.w; c.height = D.h; const g = c.getContext('2d'), img = g.createImageData(D.w, D.h), o = img.data;
    const k = 2 ** (+view.ev || 0), mode = view.view || 'standard';
    const ch = i => i == null ? null : D.data[i], r = ch(R ?? one), gg = ch(G ?? R ?? one), b = ch(B ?? R ?? one), a = ch(A);
    // data: the numbers from their least to their most, or as they are when they sit between 0 and 1
    let lo = 0, hi = 1; if (mode === 'data') { lo = Infinity; hi = -Infinity; for (const C of [r, gg, b]) for (let i = 0; i < n; i += 7) { const v = C[i]; if (Number.isFinite(v)) { if (v < lo) lo = v; if (v > hi) hi = v; } }
      if (lo >= 0 && hi <= 1) { lo = 0; hi = 1; } if (!(hi > lo)) { hi = lo + 1; } }
    const LUT = new Uint8ClampedArray(4096), map = mode === 'soft' ? x => enc(Math.min(1, soft(x))) : x => enc(Math.min(1, Math.max(0, x)));
    for (let i = 0; i < 4096; i++) LUT[i] = Math.round(map(i / 4095 * 16) * 255);    // up to 16 times white, finely
    const out = v => { if (!(v > 0)) return 0; if (v >= 16) return mode === 'soft' ? Math.round(map(v) * 255) : 255; return LUT[Math.min(4095, Math.round(v / 16 * 4095))]; };
    for (let i = 0; i < n; i++) { const j = i * 4, al = a ? Math.max(0, Math.min(1, a[i])) : 1;
      if (mode === 'data') { for (const [q, C] of [[0, r], [1, gg], [2, b]]) o[j + q] = Math.round((C[i] - lo) / (hi - lo) * 255); o[j + 3] = 255; continue; }
      // stored with the colour times its coverage: divided back out so the edge keeps its colour
      const un = a && al > 0 ? 1 / al : 1;
      o[j] = out(r[i] * k * un); o[j + 1] = out(gg[i] * k * un); o[j + 2] = out(b[i] * k * un); o[j + 3] = Math.round(al * 255); }
    g.putImageData(img, 0, 0); return c;
  }
  const toURL = c => c.toDataURL('image/png');
  const readURL = f => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(f); });
  async function decoded(id) {
    const project = S, A = S.assets?.[id]; if (!A?.exr) return null;
    if (CACHE.has(id)) return CACHE.get(id);
    if (!A.exrSrc) return null;
    const current = () => S === project && S.assets?.[id] === A;
    const bytes = await (await fetch(A.exrSrc)).arrayBuffer(); if (!current()) return null;
    const D = await decode(bytes); if (!current()) return null;
    CACHE.set(id, D); return D;
  }
  const describe = D => `${D.half ? 'half float' : 'float'}, ${D.comp === 'none' ? 'uncompressed' : D.comp}${D.tiled ? ', tiled' : ''}, ${D.layers.size} layer${D.layers.size === 1 ? '' : 's'}`;
  async function add(f) {
    const project = S; status(`Reading ${f.name}…`);
    let D, view, asset;
    try {
      const bytes = await f.arrayBuffer(); if (S !== project) return null;
      D = await decode(bytes); if (S !== project) return null;
      view = { ev: 0, view: 'standard', layer: firstLayer(D) };
      const c = picture(D, view);
      asset = { name: f.name.replace(/\.[^.]+$/, '') + '.png', src: toURL(c), w: c.width, h: c.height, exr: { view, info: describe(D), layers: [...D.layers.keys()] } };
      // Stage the original HDR file as well as its display picture. A Save
      // during import must not see a half-finished asset or a stale decoder.
      if (f.size <= LIMIT) asset.exrSrc = await readURL(new File([f], f.name, { type: 'image/x-exr' }));
    } catch (e) { if (S === project) status(`Could not read ${f.name}: ${e.message || e}`); return null; }
    if (S !== project) return null;
    const id = 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    S.assets[id] = asset; CACHE.set(id, D);
    NOTE.set(id, `Opened ${f.name} (${describe(D)}): its HDR picture section sets the exposure and how its light is shown${f.size > LIMIT ? ' until you close the project (the file is too big to keep in it)' : ''}`);
    return id;
  }
  async function reshow(id, change = {}) {
    const project = S, A = S.assets?.[id]; if (!A?.exr) throw new Error('that picture is not an EXR file');
    const D = await decoded(id);
    if (S !== project || S.assets?.[id] !== A) throw new Error('The project changed before the HDR picture finished decoding.');
    if (!D) throw new Error('the EXR file is no longer in the project: drop it in again to show it another way');
    if (change.layer != null && !D.layers.has(change.layer)) throw new Error(`it has no layer "${change.layer}"; it has ${[...D.layers.keys()].map(k => k || '(the main one)').join(', ')}`);
    if (change.view != null && !VIEWS.some(v => v[0] === change.view)) throw new Error(`view is ${VIEWS.map(v => v[0]).join(', ')}`);
    A.exr.view = { ...A.exr.view, ...change }; const c = picture(D, A.exr.view); A.src = toURL(c); A.w = c.width; A.h = c.height;
    delete IMG[id]; return A.exr.view;
  }

  // ----- writing: linear half float, colour times coverage, ZIP compressed, 16 lines a block -----
  const LINEAR = new Float32Array(256); for (let i = 0; i < 256; i++) { const v = i / 255; LINEAR[i] = v <= .04045 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }
  async function encode(canvas, { alpha = true } = {}) {
    const W = canvas.width, H = canvas.height, px = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H).data;
    const names = alpha ? ['A', 'B', 'G', 'R'] : ['B', 'G', 'R'], te = new TextEncoder(), parts = [];
    const attr = (name, type, bytes) => { parts.push(te.encode(name), new Uint8Array([0]), te.encode(type), new Uint8Array([0])); const s = new DataView(new ArrayBuffer(4)); s.setInt32(0, bytes.length, true); parts.push(new Uint8Array(s.buffer), bytes); };
    const bytesOf = (n, fill) => { const b = new ArrayBuffer(n), v = new DataView(b); fill(v); return new Uint8Array(b); };
    const chl = []; for (const n of names) { chl.push(te.encode(n), new Uint8Array([0])); chl.push(bytesOf(16, v => { v.setInt32(0, 1, true); v.setInt32(8, 1, true); v.setInt32(12, 1, true); })); } chl.push(new Uint8Array([0]));
    const cat = list => { const n = list.reduce((s, b) => s + b.length, 0), r = new Uint8Array(n); let w = 0; for (const b of list) { r.set(b, w); w += b.length; } return r; };
    attr('channels', 'chlist', cat(chl)); attr('compression', 'compression', new Uint8Array([3]));
    const box = bytesOf(16, v => { v.setInt32(8, W - 1, true); v.setInt32(12, H - 1, true); });
    attr('dataWindow', 'box2i', box); attr('displayWindow', 'box2i', box); attr('lineOrder', 'lineOrder', new Uint8Array([0]));
    attr('pixelAspectRatio', 'float', bytesOf(4, v => v.setFloat32(0, 1, true))); attr('screenWindowCenter', 'v2f', new Uint8Array(8)); attr('screenWindowWidth', 'float', bytesOf(4, v => v.setFloat32(0, 1, true)));
    parts.push(new Uint8Array([0]));
    const head = cat([bytesOf(8, v => { v.setUint32(0, 20000630, true); v.setUint32(4, 2, true); }), ...parts]);
    const n = Math.ceil(H / 16), chunks = [];
    for (let i = 0; i < n; i++) {
      const y0 = i * 16, rows = Math.min(16, H - y0), raw = new Uint8Array(rows * W * names.length * 2), rv = new DataView(raw.buffer); let at = 0;
      for (let r = 0; r < rows; r++) for (const nm of names) { const q = { R: 0, G: 1, B: 2, A: 3 }[nm];
        for (let x = 0; x < W; x++) { const j = ((y0 + r) * W + x) * 4, a = px[j + 3] / 255; rv.setUint16(at, toHalf(q === 3 ? a : LINEAR[px[j + q]] * (alpha ? a : 1)), true); at += 2; } }
      const z = await deflate(predict(raw)), use = z.length < raw.length ? z : raw;
      chunks.push(cat([bytesOf(8, v => { v.setInt32(0, y0, true); v.setInt32(4, use.length, true); }), use]));
    }
    const table = new Uint8Array(n * 8), tv = new DataView(table.buffer); let off = head.length + table.length;
    chunks.forEach((c, i) => { tv.setBigUint64(i * 8, BigInt(off), true); off += c.length; });
    return new Blob([head, table, ...chunks], { type: 'image/x-exr' });
  }

  // ----- the panel: a section of its own on any picture layer that shows an EXR file -----
  const assetOf = L => L && L.type === 'image' && S.assets?.[L.p.asset]?.exr ? L.p.asset : null;
  DEFAULTS.hdrView = null; LABEL.hdrView = 'HDR picture'; PROPS.image.push('hdrView');
  const gi = GROUPS.findIndex(g => g[0] === 'Develop'); GROUPS.splice(gi < 0 ? GROUPS.length : gi, 0, ['HDR picture', ['hdrView']]);
  (window.GROUP_SHOW ||= {})['HDR picture'] = L => !!assetOf(L);
  const PANEL = window.PANEL_HTML || (window.PANEL_HTML = {});
  const layerName = k => k === '' ? 'Main' : k;
  PANEL.hdrView = L => {
    const id = assetOf(L); if (!id) return ''; const A = S.assets[id], v = A.exr.view;
    return `<p class="note wide">OpenEXR, ${esc(A.exr.info || '')}${A.exrSrc || CACHE.has(id) ? '' : ': drop the file in again to show it another way'}</p>` +
      `<div class="row wide exrrow"><label>Exposure</label><input type="range" min="-10" max="10" step="0.1" value="${+v.ev || 0}" data-exrev="1"><span class="exrval">${(+v.ev || 0).toFixed(1)}</span></div>` +
      `<div class="row wide"><label>View</label><button class="selectbtn" data-exrview="1"><span>${(VIEWS.find(x => x[0] === v.view) || VIEWS[0])[1]}</span>${ICON.chev}</button></div>` +
      ((A.exr.layers || []).length > 1 ? `<div class="row wide"><label>Layer</label><button class="selectbtn" data-exrlayer="1"><span>${esc(layerName(v.layer ?? ''))}</span>${ICON.chev}</button></div>` : '');
  };
  const css = document.createElement('style');
  css.textContent = '.exrrow input[type=range]{flex:1;min-width:0;margin:0 10px}.exrrow .exrval{min-width:36px;text-align:right;font-variant-numeric:tabular-nums;color:var(--muted,#999)}';
  document.head.append(css);
  let busy = null;
  const change = async (id, ch, done = true) => { try { await reshow(id, ch); render(); if (done) { commit(); refresh(true, false); } } catch (e) { status(e.message); } };
  const props = document.getElementById('props');
  props?.addEventListener('input', e => { const t = e.target; if (!t.dataset?.exrev) return; const id = assetOf(cur()); if (!id) return;
    const v = t.parentElement.querySelector('.exrval'); if (v) v.textContent = (+t.value).toFixed(1);
    clearTimeout(busy); busy = setTimeout(() => change(id, { ev: +t.value }, false), 40); });
  props?.addEventListener('change', e => { const t = e.target; if (!t.dataset?.exrev) return; const id = assetOf(cur()); if (id) { clearTimeout(busy); change(id, { ev: +t.value }); } });
  props?.addEventListener('click', e => { const b = e.target.closest('[data-exrview],[data-exrlayer]'); if (!b) return; const id = assetOf(cur()); if (!id) return; const A = S.assets[id];
    if (b.dataset.exrview) UI.menu(b, VIEWS.map(([value, label]) => ({ value, label })), A.exr.view.view, v => change(id, { view: v }));
    else UI.menu(b, A.exr.layers.map(k => ({ value: k, label: layerName(k) })), A.exr.view.layer ?? '', v => change(id, { layer: v })); });

  // ----- in and out -----
  (window.ASSET_READERS ||= []).push({ is, add, note: id => NOTE.get(id), accept: '.exr' });
  (window.STILL_WRITERS ||= {}).exr = { label: 'OpenEXR (linear, half float)', ext: 'exr', write: (c, o) => encode(c, { alpha: !!o?.alpha }) };
  (window.SEQ_WRITERS ||= {}).exr = { label: 'EXR seq.', name: 'EXR frames', write: (c, o) => encode(c, { alpha: !!o?.alpha }) };
  if (typeof LIVE !== 'undefined') Object.assign(LIVE.ops, {
    exr_view: async a => { const L = a.layer != null ? S.layers.find(l => l.id === +a.layer) || S.layers.find(l => l.name === a.layer) : cur(); const id = assetOf(L);
      if (!id) throw new Error('pick a picture layer that shows an EXR file');
      const ch = {}; if (a.exposure != null) ch.ev = Math.max(-20, Math.min(20, +a.exposure)); if (a.view != null) ch.view = a.view; if (a.exr_layer != null) ch.layer = a.exr_layer === 'Main' ? '' : a.exr_layer;
      const v = await reshow(id, ch); render(); commit(); refresh(true, false); return { ok: true, layer: L.id, exposure: v.ev, view: v.view, exr_layer: layerName(v.layer ?? ''), layers: S.assets[id].exr.layers.map(layerName), info: S.assets[id].exr.info }; },
    export_exr: async a => { const t = a.time != null ? Math.max(0, Math.min(S.dur, beatTime(a.time))) : time; await Fonts.ready(S.layers);
      const c = document.createElement('canvas'), k = Math.max(.05, Math.min(4, +a.scale || 1)); c.width = Math.round(S.w * k); c.height = Math.round(S.h * k);
      await seekVideos(t); renderScene(c.getContext('2d'), t, k, { frame: true, transparent: a.alpha !== false });
      const b = await encode(c, { alpha: a.alpha !== false }), u8 = new Uint8Array(await b.arrayBuffer()); let bin = ''; for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
      return { ok: true, width: c.width, height: c.height, bytes: u8.length, exr: btoa(bin) }; },
  });
  function clearDecoded() { CACHE.clear(); NOTE.clear(); }
  function retainDecoded(keep) {
    for (const id of CACHE.keys()) if (!keep(id)) CACHE.delete(id);
    for (const id of NOTE.keys()) if (!keep(id)) NOTE.delete(id);
  }
  return { is, add, decode, encode, picture, reshow, clearDecoded, retainDecoded, VIEWS };
})();
