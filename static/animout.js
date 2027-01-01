// ---------- Animated PNG and animated WebP, made in the browser ----------
// Two more kinds in Export (and for agents, export_animation): an animated PNG, every frame kept exactly, with
// see-through parts if asked, and an animated WebP, far smaller, at the quality picked. Both play on their own in
// browsers, chats and design programs, loop for ever (or a set number of times), and need no server: each frame after
// the first keeps only the part that changed, and a frame that changes nothing just holds the one before longer.
const AnimOut = (() => {
  // ----- bytes -----
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = (a, b) => { let c = 0xffffffff; for (const u of [a, b]) for (let i = 0; i < u.length; i++) c = CRC[(c ^ u[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const u32 = v => [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255], u16 = v => [(v >>> 8) & 255, v & 255];
  const le24 = v => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255], le32 = v => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255];
  const join = parts => { let n = 0; for (const p of parts) n += p.length; const out = new Uint8Array(n); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };
  const ascii = s => Uint8Array.from(s, ch => ch.charCodeAt(0));
  async function zlib(bytes) { return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer()); }
  // the part of a frame that differs from the one before, as [x, y, w, h], or null when nothing moved
  function changed(a, b, W, H) {
    let x0 = W, y0 = H, x1 = -1, y1 = -1;
    const A = new Uint32Array(a.buffer, a.byteOffset, W * H), B = new Uint32Array(b.buffer, b.byteOffset, W * H);
    for (let y = 0; y < H; y++) { const r = y * W; let l = -1, rr = -1;
      for (let x = 0; x < W; x++) if (A[r + x] !== B[r + x]) { l = x; break; }
      if (l < 0) continue; for (let x = W - 1; x >= l; x--) if (A[r + x] !== B[r + x]) { rr = x; break; }
      if (l < x0) x0 = l; if (rr > x1) x1 = rr; if (y < y0) y0 = y; y1 = y; }
    return x1 < 0 ? null : [x0, y0, x1 - x0 + 1, y1 - y0 + 1];
  }
  const fullOf = c => { const g = c.getContext('2d', { willReadFrequently: true }); return g.getImageData(0, 0, c.width, c.height).data; };

  // ----- animated PNG -----
  // rows filtered the way that packs smallest (none, left, up, average or Paeth, picked row by row)
  function filtered(px, w, h, bpp) {
    const stride = w * bpp, out = new Uint8Array((stride + 1) * h), cand = [0, 1, 2, 3, 4].map(() => new Uint8Array(stride));
    for (let y = 0; y < h; y++) {
      const r = y * stride, up = y ? r - stride : -1; let best = 0, bestSum = Infinity;
      for (let f = 0; f < 5; f++) { const C = cand[f]; let sum = 0;
        for (let i = 0; i < stride; i++) { const x = px[r + i], a = i >= bpp ? px[r + i - bpp] : 0, b = up >= 0 ? px[up + i] : 0, c = i >= bpp && up >= 0 ? px[up + i - bpp] : 0;
          let v;
          if (f === 0) v = x; else if (f === 1) v = x - a; else if (f === 2) v = x - b; else if (f === 3) v = x - ((a + b) >> 1);
          else { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); v = x - (pa <= pb && pa <= pc ? a : pb <= pc ? b : c); }
          v &= 255; C[i] = v; sum += v < 128 ? v : 256 - v; if (sum >= bestSum) break; }
        if (sum < bestSum) { bestSum = sum; best = f; } }
      // the winner again in full (an early stop may have left it half done)
      const C = cand[best]; for (let i = 0; i < stride; i++) { const x = px[r + i], a = i >= bpp ? px[r + i - bpp] : 0, b = up >= 0 ? px[up + i] : 0, c = i >= bpp && up >= 0 ? px[up + i - bpp] : 0;
        let v; if (best === 0) v = x; else if (best === 1) v = x - a; else if (best === 2) v = x - b; else if (best === 3) v = x - ((a + b) >> 1);
        else { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); v = x - (pa <= pb && pa <= pc ? a : pb <= pc ? b : c); } C[i] = v & 255; }
      out[y * (stride + 1)] = best; out.set(C, y * (stride + 1) + 1);
    }
    return out;
  }
  const crop = (px, W, x, y, w, h, bpp, alpha) => { const out = new Uint8Array(w * h * bpp); let o = 0;
    for (let j = 0; j < h; j++) { const r = ((y + j) * W + x) * 4; for (let i = 0; i < w; i++) { const k = r + i * 4; out[o++] = px[k]; out[o++] = px[k + 1]; out[o++] = px[k + 2]; if (alpha) out[o++] = px[k + 3]; } } return out; };
  function apng({ W, H, fps, alpha, loops = 0 }) {
    const frames = []; let prev = null; const bpp = alpha ? 4 : 3;
    return {
      async add(c) {
        const px = fullOf(c).slice(); const box = prev ? changed(prev, px, W, H) : [0, 0, W, H];
        if (!box) { frames[frames.length - 1].n++; return; }
        const [x, y, w, h] = box; frames.push({ x, y, w, h, n: 1, data: await zlib(filtered(crop(px, W, x, y, w, h, bpp, alpha), w, h, bpp)) }); prev = px;
      },
      async finish() {
        const chunk = (type, data) => { const t = ascii(type), d = data instanceof Uint8Array ? data : Uint8Array.from(data); return join([Uint8Array.from(u32(d.length)), t, d, Uint8Array.from(u32(crc32(t, d)))]); };
        const parts = [Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', [...u32(W), ...u32(H), 8, alpha ? 6 : 2, 0, 0, 0])];
        if (frames.length > 1) parts.push(chunk('acTL', [...u32(frames.length), ...u32(loops)]));
        let seq = 0;
        frames.forEach((F, i) => {
          if (frames.length > 1) parts.push(chunk('fcTL', [...u32(seq++), ...u32(F.w), ...u32(F.h), ...u32(F.x), ...u32(F.y), ...u16(F.n), ...u16(fps), 0, 0]));
          if (i === 0) parts.push(chunk('IDAT', F.data)); else parts.push(chunk('fdAT', join([Uint8Array.from(u32(seq++)), F.data])));
        });
        parts.push(chunk('IEND', []));
        return new Blob([join(parts)], { type: 'image/apng' });
      },
      get frames() { return frames.length; },
    };
  }

  // ----- animated WebP -----
  // a still WebP's own chunks (the picture and its see-through part), from the browser's encoder
  function chunksOf(u8) {
    const out = []; if (String.fromCharCode(...u8.subarray(0, 4)) !== 'RIFF' || String.fromCharCode(...u8.subarray(8, 12)) !== 'WEBP') throw new Error('this browser could not make a WebP frame');
    for (let o = 12; o + 8 <= u8.length;) { const id = String.fromCharCode(...u8.subarray(o, o + 4)), n = u8[o + 4] | u8[o + 5] << 8 | u8[o + 6] << 16 | u8[o + 7] << 24, end = o + 8 + n + (n & 1);
      if (id === 'ALPH' || id === 'VP8 ' || id === 'VP8L') out.push(u8.subarray(o, Math.min(end, u8.length))); o = end; }
    if (!out.length) throw new Error('this browser made a WebP frame with no picture in it');
    return out;
  }
  function webp({ W, H, fps, alpha, quality = .9, loops = 0 }) {
    const frames = []; let prev = null, i = 0;
    const tile = document.createElement('canvas'), tg = tile.getContext('2d');
    return {
      async add(c) {
        const px = fullOf(c).slice(); let box = prev ? changed(prev, px, W, H) : [0, 0, W, H]; const t0 = Math.round(i * 1000 / fps), t1 = Math.round((i + 1) * 1000 / fps); i++;
        if (!box) { frames[frames.length - 1].ms += t1 - t0; return; }
        // a frame's place is kept in steps of two
        let [x, y, w, h] = box; const ex = x & 1, ey = y & 1; x -= ex; y -= ey; w = Math.min(W - x, w + ex); h = Math.min(H - y, h + ey);
        tile.width = w; tile.height = h; tg.clearRect(0, 0, w, h); tg.drawImage(c, x, y, w, h, 0, 0, w, h);
        if (!alpha) { tg.globalCompositeOperation = 'destination-over'; tg.fillStyle = '#000'; tg.fillRect(0, 0, w, h); tg.globalCompositeOperation = 'source-over'; }
        const blob = await new Promise(r => tile.toBlob(r, 'image/webp', quality)); if (!blob || blob.type !== 'image/webp') throw new Error('this browser cannot make WebP pictures');
        frames.push({ x, y, w, h, ms: t1 - t0, chunks: chunksOf(new Uint8Array(await blob.arrayBuffer())) }); prev = px;
      },
      async finish() {
        const chunk = (id, data) => { const d = data instanceof Uint8Array ? data : Uint8Array.from(data); return join([ascii(id), Uint8Array.from(le32(d.length)), d, d.length & 1 ? new Uint8Array(1) : new Uint8Array(0)]); };
        const anyAlpha = alpha || frames.some(F => F.chunks.some(k => String.fromCharCode(...k.subarray(0, 4)) === 'ALPH'));
        const body = [chunk('VP8X', [0x02 | (anyAlpha ? 0x10 : 0), 0, 0, 0, ...le24(W - 1), ...le24(H - 1)]), chunk('ANIM', [0, 0, 0, 0, ...u16(loops).reverse()])];
        for (const F of frames) body.push(chunk('ANMF', join([Uint8Array.from([...le24(F.x / 2), ...le24(F.y / 2), ...le24(F.w - 1), ...le24(F.h - 1), ...le24(Math.max(1, F.ms)), 0x02]), ...F.chunks])));
        const all = join(body);
        return new Blob([join([ascii('RIFF'), Uint8Array.from(le32(all.length + 4)), ascii('WEBP'), all])], { type: 'image/webp' });
      },
      get frames() { return frames.length; },
    };
  }

  const QUALITY = { draft: .6, standard: .8, high: .9, max: 1 };
  const W8 = (window.ANIM_WRITERS ||= {});
  W8.apng = { label: 'Animated PNG', name: 'Animated PNG', ext: 'png', alpha: true, begin: o => apng(o) };
  W8.awebp = { label: 'Animated WebP', name: 'Animated WebP', ext: 'webp', alpha: true, quality: true, begin: o => webp({ ...o, quality: QUALITY[o.quality] ?? .9 }) };
  if (typeof FORMAT_NAMES !== 'undefined') Object.assign(FORMAT_NAMES, { apng: 'Animated PNG', awebp: 'Animated WebP' });

  // ----- for agents: the file in the answer -----
  const b64 = bytes => { let s = ''; for (let i = 0; i < bytes.length; i += 4096) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 4096)); return btoa(s); };
  LIVE.ops.export_animation = async a => {
    const kind = { apng: 'apng', png: 'apng', webp: 'awebp', awebp: 'awebp' }[String(a?.format || 'apng').toLowerCase()]; if (!kind) throw new Error('format is apng or webp');
    const fps = [10, 12, 15, 24, 25, 30, 60].includes(+a?.fps) ? +a.fps : 24, start = Math.max(0, +a?.start || 0), end = Math.min(S.dur, a?.end != null ? +a.end : S.dur);
    if (!(end > start)) throw new Error('The end must come after the start');
    const o = { format: kind, fps, res: a?.resolution != null ? +a.resolution : 480, aspect: a?.aspect || 'canvas', fit: a?.fit || 'fill', alpha: !!a?.transparent, quality: a?.quality || 'high',
      start, end, duration: end - start, frames: Math.max(1, Math.round((end - start) * fps)), loops: Math.max(0, Math.round(+a?.loops || 0)) };
    const r = await runExport(o), bytes = new Uint8Array(await r.blob.arrayBuffer());
    return { ok: true, file: b64(bytes), bytes: bytes.length, name: r.name, width: r.W, height: r.H, fps, frames: o.frames, kept_frames: r.kept, transparent: !!r.alpha, format: kind === 'apng' ? 'png' : 'webp' };
  };
  return { apng, webp, changed };
})();
