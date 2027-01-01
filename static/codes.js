// ---------- QR codes and barcodes ----------
// Add > QR code or barcode makes a layer that draws a code from what it holds: a QR code (any words or a web address,
// at the error correction picked: Low, Medium, Quartile or High, the higher the more of it can be covered or torn and
// still read), a Code 128 barcode (letters and numbers, as on parcels and labels) or an EAN-13 barcode (the 12 digits
// of a product number; the 13th, its check digit, is worked out, or checked if given). Colour is its dark part, Paper
// its light part (or none, to sit on what is under), Margin the clear border readers need, and QR codes can be drawn
// in dots or with rounded modules. Barcodes print their digits under the bars. It is a layer like any other: move,
// size, turn, fade, and it exports sharp in PDFs, pictures and video. Agents use code_layer.
const Codes = (() => {
  // ===== QR codes =====
  const ECC = { L: 0, M: 1, Q: 2, H: 3 }, FORMAT_BITS = [1, 0, 3, 2];
  const PER_BLOCK = [
    [-1, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
    [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28],
    [-1, 13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30, 28, 30, 30, 30, 30, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
    [-1, 17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30]];
  const BLOCKS = [
    [-1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25],
    [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49],
    [-1, 1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20, 23, 23, 25, 27, 29, 34, 34, 35, 38, 40, 43, 45, 48, 51, 53, 56, 59, 62, 65, 68],
    [-1, 1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35, 37, 40, 42, 45, 48, 51, 54, 57, 60, 63, 66, 70, 74, 77, 81]];
  const rawModules = v => { let r = (16 * v + 128) * v + 64; if (v >= 2) { const n = Math.floor(v / 7) + 2; r -= (25 * n - 10) * n - 55; if (v >= 7) r -= 36; } return r; };
  const dataCodewords = (v, e) => Math.floor(rawModules(v) / 8) - PER_BLOCK[e][v] * BLOCKS[e][v];
  // Reed-Solomon over GF(256), with the field's own polynomial
  const gmul = (x, y) => { let z = 0; for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11d); z ^= ((y >>> i) & 1) * x; } return z & 255; };
  function divisor(deg) { const r = new Array(deg).fill(0); r[deg - 1] = 1; let root = 1;
    for (let i = 0; i < deg; i++) { for (let j = 0; j < r.length; j++) { r[j] = gmul(r[j], root); if (j + 1 < r.length) r[j] ^= r[j + 1]; } root = gmul(root, 2); } return r; }
  function remainder(data, div) { const r = div.map(() => 0); for (const b of data) { const f = b ^ r.shift(); r.push(0); div.forEach((d, i) => { r[i] ^= gmul(d, f); }); } return r; }
  // the words as bits: numbers, capitals and a few signs, or any text as UTF-8 bytes, whichever packs smallest
  const ALNUM = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';
  function segment(text) {
    if (/^\d*$/.test(text)) { const bits = []; for (let i = 0; i < text.length; i += 3) { const s = text.slice(i, i + 3); push(bits, +s, s.length * 3 + 1); } return { mode: 1, count: text.length, bits, cc: [10, 12, 14] }; }
    if ([...text].every(ch => ALNUM.includes(ch))) { const bits = []; for (let i = 0; i < text.length; i += 2) { if (i + 1 < text.length) push(bits, ALNUM.indexOf(text[i]) * 45 + ALNUM.indexOf(text[i + 1]), 11); else push(bits, ALNUM.indexOf(text[i]), 6); } return { mode: 2, count: text.length, bits, cc: [9, 11, 13] }; }
    const bytes = new TextEncoder().encode(text), bits = []; for (const b of bytes) push(bits, b, 8); return { mode: 4, count: bytes.length, bits, cc: [8, 16, 16] };
  }
  function push(bits, v, n) { for (let i = n - 1; i >= 0; i--) bits.push((v >>> i) & 1); }
  function qr(text, level = 'M', mask = -1) {
    const e = ECC[level] ?? 1, seg = segment(String(text ?? ''));
    let ver = 1, bits;
    for (; ver <= 40; ver++) { const cc = seg.cc[ver < 10 ? 0 : ver < 27 ? 1 : 2]; if (seg.count >= 1 << cc) continue; const need = 4 + cc + seg.bits.length; if (need <= dataCodewords(ver, e) * 8) { bits = []; push(bits, seg.mode, 4); push(bits, seg.count, cc); bits.push(...seg.bits); break; } }
    if (!bits) throw new Error('too much to fit in a QR code at this error correction');
    const cap = dataCodewords(ver, e) * 8; push(bits, 0, Math.min(4, cap - bits.length)); push(bits, 0, (8 - bits.length % 8) % 8);
    for (let p = 0xec; bits.length < cap; p ^= 0xec ^ 0x11) push(bits, p, 8);
    const data = []; for (let i = 0; i < bits.length; i += 8) { let b = 0; for (let k = 0; k < 8; k++) b = b << 1 | bits[i + k]; data.push(b); }
    // the blocks and their check words, woven together
    const nb = BLOCKS[e][ver], ecl = PER_BLOCK[e][ver], raw = Math.floor(rawModules(ver) / 8), nShort = nb - raw % nb, shortLen = Math.floor(raw / nb), div = divisor(ecl), blocks = [];
    for (let i = 0, k = 0; i < nb; i++) { const dat = data.slice(k, k + shortLen - ecl + (i < nShort ? 0 : 1)); k += dat.length; const ec = remainder(dat, div); if (i < nShort) dat.push(0); blocks.push(dat.concat(ec)); }
    const words = []; for (let i = 0; i < blocks[0].length; i++) blocks.forEach((b, j) => { if (i !== shortLen - ecl || j >= nShort) words.push(b[i]); });
    // the grid: finders, timing, alignment, format and version, then the words snaking up and down from the right
    const size = ver * 4 + 17, M = Array.from({ length: size }, () => new Array(size).fill(false)), F = Array.from({ length: size }, () => new Array(size).fill(false));
    const set = (x, y, v) => { M[y][x] = v; F[y][x] = true; };
    for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
    for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const x = cx + dx, y = cy + dy, d = Math.max(Math.abs(dx), Math.abs(dy)); if (x >= 0 && x < size && y >= 0 && y < size) set(x, y, d !== 2 && d !== 4); }
    const al = (() => { if (ver === 1) return []; const n = Math.floor(ver / 7) + 2, step = ver === 32 ? 26 : Math.ceil((ver * 4 + 4) / (n * 2 - 2)) * 2, r = [6]; for (let p = size - 7; r.length < n; p -= step) r.splice(1, 0, p); return r; })();
    al.forEach((ax, i) => al.forEach((ay, j) => { if ((i === 0 && j === 0) || (i === 0 && j === al.length - 1) || (i === al.length - 1 && j === 0)) return; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(ax + dx, ay + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1); }));
    const format = m => { const d = FORMAT_BITS[e] << 3 | m; let r = d; for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537); const b = (d << 10 | r) ^ 0x5412, bit = i => ((b >>> i) & 1) === 1;
      for (let i = 0; i <= 5; i++) set(8, i, bit(i)); set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8)); for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
      for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i)); for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i)); set(8, size - 8, true); };
    format(0);
    if (ver >= 7) { let r = ver; for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25); const b = ver << 12 | r; for (let i = 0; i < 18; i++) { const v = ((b >>> i) & 1) === 1, a = size - 11 + i % 3, c = Math.floor(i / 3); set(a, c, v); set(c, a, v); } }
    let i = 0; for (let right = size - 1; right >= 1; right -= 2) { if (right === 6) right = 5;
      for (let vert = 0; vert < size; vert++) for (let j = 0; j < 2; j++) { const x = right - j, up = ((right + 1) & 2) === 0, y = up ? size - 1 - vert : vert;
        if (!F[y][x] && i < words.length * 8) { M[y][x] = ((words[i >>> 3] >>> (7 - (i & 7))) & 1) === 1; i++; } } }
    const MASKS = [(x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, x => x % 3 === 0, (x, y) => (x + y) % 3 === 0, (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
      (x, y) => x * y % 2 + x * y % 3 === 0, (x, y) => (x * y % 2 + x * y % 3) % 2 === 0, (x, y) => ((x + y) % 2 + x * y % 3) % 2 === 0];
    const flip = m => { for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!F[y][x] && MASKS[m](x, y)) M[y][x] = !M[y][x]; };
    // the mask that leaves the fewest look-alike finders, long runs and solid blocks, and keeps dark and light even
    const penalty = () => { let s = 0;
      const hist = (h, n) => { if (h[0] === 0) n += size; h.pop(); h.unshift(n); }, count = h => { const n = h[1], core = n > 0 && h[2] === n && h[3] === n * 3 && h[4] === n && h[5] === n; return (core && h[0] >= n * 4 && h[6] >= n ? 1 : 0) + (core && h[6] >= n * 4 && h[0] >= n ? 1 : 0); };
      for (const across of [true, false]) for (let a = 0; a < size; a++) { let col = false, run = 0; const h = [0, 0, 0, 0, 0, 0, 0];
        for (let b = 0; b < size; b++) { const v = across ? M[a][b] : M[b][a]; if (v === col) { run++; if (run === 5) s += 3; else if (run > 5) s++; } else { hist(h, run); if (!col) s += count(h) * 40; col = v; run = 1; } }
        if (col) { hist(h, run); run = 0; } run += size; hist(h, run); s += count(h) * 40; }
      let dark = 0; for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { if (M[y][x]) dark++; if (x < size - 1 && y < size - 1) { const c = M[y][x]; if (c === M[y][x + 1] && c === M[y + 1][x] && c === M[y + 1][x + 1]) s += 3; } }
      return s + (Math.ceil(Math.abs(dark * 20 - size * size * 10) / (size * size)) - 1) * 10; };
    let best = mask;
    if (best < 0) { let low = Infinity; for (let m = 0; m < 8; m++) { flip(m); format(m); const p = penalty(); if (p < low) { low = p; best = m; } flip(m); } }
    flip(best); format(best);
    return { size, modules: M, version: ver, mask: best, level: 'LMQH'[e] };
  }

  // ===== barcodes: as runs of bar and space widths, in modules =====
  const C128 = ['212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213', '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
    '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211', '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
    '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331', '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
    '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214', '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
    '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141', '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
    '114131', '311141', '411131', '211412', '211214', '211232', '2331112'];
  // Code 128: letters and signs in set B, runs of digits packed two to a symbol in set C
  function code128(text) {
    const s = String(text ?? ''); if (!s.length) throw new Error('give the letters or numbers to put in the barcode');
    if ([...s].some(ch => ch.charCodeAt(0) < 32 || ch.charCodeAt(0) > 126)) throw new Error('a Code 128 barcode takes plain letters, numbers and signs (no accents)');
    const vals = [], digitsAt = i => { let n = 0; while (i + n < s.length && /\d/.test(s[i + n])) n++; return n; };
    let set = null, i = 0;
    while (i < s.length) {
      const run = digitsAt(i), wantC = run >= 4 && (run % 2 === 0 || set === 'C' || i + run === s.length) || (set === 'C' && run >= 2);
      if (wantC) { if (set !== 'C') { vals.push(set ? 99 : 105); set = 'C'; } const take = run - run % 2; for (let k = 0; k < take; k += 2) vals.push(+s.slice(i + k, i + k + 2)); i += take; continue; }
      if (set !== 'B') { vals.push(set ? 100 : 104); set = 'B'; }
      vals.push(s.charCodeAt(i) - 32); i++;
    }
    vals.push(vals.reduce((a, v, k) => a + v * (k || 1), 0) % 103, 106);
    return { runs: vals.map(v => C128[v]).join('').split('').map(Number), label: s };
  }
  const EAN_L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
  const EAN_G = ['0100111', '0110011', '0011011', '0100001', '0011101', '0111001', '0000101', '0010001', '0001001', '0010111'];
  const EAN_R = EAN_L.map(c => [...c].map(b => b === '1' ? '0' : '1').join('')), PARITY = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
  const eanCheck = d12 => (10 - [...d12].reduce((a, ch, i) => a + +ch * (i % 2 ? 3 : 1), 0) % 10) % 10;
  function ean13(text) {
    const d = String(text ?? '').replace(/[\s-]/g, ''); if (!/^\d{12,13}$/.test(d)) throw new Error('an EAN-13 barcode takes 12 digits (or 13 with its check digit)');
    const c = eanCheck(d.slice(0, 12)); if (d.length === 13 && +d[12] !== c) throw new Error(`the last digit should be ${c}: the first 12 give that check digit`);
    const all = d.slice(0, 12) + c, par = PARITY[+all[0]];
    let bits = '101'; for (let k = 1; k <= 6; k++) bits += (par[k - 1] === 'L' ? EAN_L : EAN_G)[+all[k]]; bits += '01010'; for (let k = 7; k <= 12; k++) bits += EAN_R[+all[k]]; bits += '101';
    const runs = []; for (let k = 0; k < bits.length;) { let n = 1; while (bits[k + n] === bits[k]) n++; runs.push(n); k += n; }
    return { runs, label: all, ean: true };
  }

  // ===== the layer =====
  const KIND = [['qr', 'QR code'], ['code128', 'Barcode (Code 128)'], ['ean13', 'Product barcode (EAN-13)']];
  const KEYS = ['codeKind', 'codeData', 'codeEcc', 'fill', 'codePaper', 'codeMargin', 'codeLook', 'codeText'];
  Object.assign(DEFAULTS, { codeKind: 'qr', codeData: 'https://example.com', codeEcc: 'M', codePaper: '#ffffff', codeMargin: 4, codeLook: 'square', codeText: true });
  Object.assign(LABEL, { codeKind: 'Code', codeData: 'Holds', codeEcc: 'Error correction', codePaper: 'Paper', codeMargin: 'Margin', codeLook: 'Modules', codeText: 'Digits under' });
  FRAME_CHOICES.codeKind = KIND;
  FRAME_CHOICES.codeEcc = [['L', 'Low (7%)'], ['M', 'Medium (15%)'], ['Q', 'Quartile (25%)'], ['H', 'High (30%)']];
  FRAME_CHOICES.codeLook = [['square', 'Squares'], ['dots', 'Dots'], ['rounded', 'Rounded']];
  PROPS.code = [...FLAT, 'w', 'h', ...KEYS];
  GROUPS.splice(1, 0, ['Code', KEYS]);
  (window.GROUP_SHOW ||= {}).Code = L => L.type === 'code';
  COLORS.push('codePaper'); (window.FLAGS ||= new Set()).add('codeText');
  (window.TEXT_AREAS ||= new Map()).set('codeData', 2);
  const SHOW = (window.PROP_SHOW ||= {}); SHOW.codeEcc = SHOW.codeLook = L => L.p.codeKind === 'qr'; SHOW.codeText = L => L.p.codeKind !== 'qr';
  NEW_LAYER.code = { w: 240, h: 240, fill: '#000000', name: 'QR code' };
  if (typeof FRAMED_TYPES !== 'undefined') FRAMED_TYPES.add('code');
  if (typeof TEXT_P !== 'undefined') TEXT_P.push('codeData');
  if (typeof ICON !== 'undefined' && typeof ic === 'function') ICON.code = ic('<path d="M2.5 2.5h4v4h-4zM9.5 2.5h4v4h-4zM2.5 9.5h4v4h-4zM9.5 9.5h1.5v1.5h-1.5zM12 12h1.5v1.5H12z"/>');
  const cache = new Map();
  function build(o) {
    const key = [o.codeKind, o.codeData, o.codeEcc].join('|'); if (cache.has(key)) return cache.get(key);
    let r; try { r = o.codeKind === 'code128' ? code128(o.codeData) : o.codeKind === 'ean13' ? ean13(o.codeData) : qr(o.codeData, o.codeEcc || 'M'); } catch (e) { r = { error: e.message }; }
    if (cache.size > 200) cache.clear(); cache.set(key, r); return r;
  }
  function draw(c, L, o) {
    const r = build(o), w = Math.abs(o.w), h = Math.abs(o.h), x0 = -w / 2, y0 = -h / 2;
    const paper = o.codePaper && o.codePaper !== 'none' ? resolveColor(o.codePaper) : null, ink = resolveColor(o.fill) || '#000000';
    c.save();
    if (paper) { c.fillStyle = paper; c.fillRect(x0, y0, w, h); }
    if (r.error) { c.fillStyle = '#d33'; c.font = `${Math.max(10, Math.min(16, w / 14))}px sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(r.error, 0, 0, w * .95); c.restore(); return; }
    c.fillStyle = ink;
    if (r.modules) {
      // square modules, the margin round them, the whole code as big as the box's shorter side
      const q = Math.max(0, Math.round(+o.codeMargin || 0)), n = r.size + 2 * q, side = Math.min(w, h), m = side / n, ox = -side / 2 + q * m, oy = -side / 2 + q * m, look = o.codeLook || 'square';
      const finder = (x, y) => (x < 7 && y < 7) || (x >= r.size - 7 && y < 7) || (x < 7 && y >= r.size - 7);
      c.beginPath();
      for (let y = 0; y < r.size; y++) for (let x = 0; x < r.size; x++) { if (!r.modules[y][x]) continue;
        if (look === 'square' || finder(x, y)) { let run = 1; if (look === 'square') { while (x + run < r.size && r.modules[y][x + run]) run++; } c.rect(ox + x * m, oy + y * m, m * run + .02, m + .02); x += run - 1; }
        else if (look === 'dots') { c.moveTo(ox + (x + .5) * m + m * .45, oy + (y + .5) * m); c.arc(ox + (x + .5) * m, oy + (y + .5) * m, m * .45, 0, Math.PI * 2); }
        else c.roundRect(ox + x * m + m * .04, oy + y * m + m * .04, m * .92, m * .92, m * .3); }
      c.fill('nonzero');
    } else {
      // bars across the box, the margin each side (ten modules, as barcode readers want), the digits beneath
      const total = r.runs.reduce((a, b) => a + b, 0), q = Math.max(0, Math.round(+o.codeMargin || 0)) * (r.ean ? 2.75 : 2.5), m = w / (total + 2 * q);
      const text = o.codeText !== false, fs = text ? Math.max(6, Math.min(h * .2, m * (r.ean ? 9 : 10))) : 0, barH = h - (text ? fs * 1.35 : 0) - h * .06;
      let x = x0 + q * m; c.beginPath(); r.runs.forEach((n, k) => { if (k % 2 === 0) c.rect(x, y0 + h * .03, n * m + .02, barH); x += n * m; }); c.fill();
      if (text) { c.font = `${fs}px ui-monospace, Menlo, monospace`; c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.fillText(r.label, 0, y0 + h * .03 + barH + fs * 1.05, w * .98); }
    }
    c.restore();
  }
  (window.DRAW_TYPES ||= {}).code = (c, L, o) => draw(c, L, o);
  const addCmd = (group, label, run) => COMMANDS.push({ group, label, keys: [], run });
  addCmd('Add', 'QR code or barcode', () => newLayer('code'));

  // ----- for agents -----
  Object.assign(LIVE.ops, {
    code_layer: a => {
      const kinds = KIND.map(k => k[0]); if (a?.kind != null && !kinds.includes(a.kind)) throw new Error(`kind is ${kinds.join(', ')}`);
      if (a?.error_correction != null && !'LMQH'.includes(String(a.error_correction).toUpperCase()[0])) throw new Error('error_correction is L, M, Q or H');
      let L = a?.layer != null ? S.layers.find(l => String(l.id) === String(a.layer) || l.name === a.layer) : null;
      if (a?.layer != null && !L) throw new Error(`No layer ${JSON.stringify(a.layer)}`); if (L && L.type !== 'code') throw new Error(`${L.name} is not a code layer`);
      const kind = a?.kind || L?.p.codeKind || 'qr', data = a?.data != null ? String(a.data) : L?.p.codeData;
      if (data != null) { const r = kind === 'code128' ? (() => code128(data))() : kind === 'ean13' ? ean13(data) : qr(data, String(a?.error_correction || L?.p.codeEcc || 'M').toUpperCase()[0]); if (r.error) throw new Error(r.error); }
      if (!L) { const bar = kind !== 'qr'; L = makeLayer('code', { ...NEW_LAYER.code, w: bar ? 380 : 240, h: bar ? 160 : 240, x: a?.x ?? S.w / 2, y: a?.y ?? S.h / 2 }, a?.name || (bar ? 'Barcode' : 'QR code')); }
      const set = { codeKind: kind, codeData: data, codeEcc: a?.error_correction != null ? String(a.error_correction).toUpperCase()[0] : undefined, fill: a?.colour, codePaper: a?.paper, codeMargin: a?.margin, codeLook: a?.modules, codeText: a?.digits, w: a?.width, h: a?.height };
      for (const [k, v] of Object.entries(set)) if (v != null) L.p[k] = v;
      commit(); refresh(true); const r = build(L.p);
      return { ok: true, layer: L.name, id: L.id, kind, ...(r.modules ? { version: r.version, modules: r.size, mask: r.mask, error_correction: r.level } : { digits: r.label, modules: r.runs.reduce((x, y) => x + y, 0) }) };
    },
  });
  return { qr, code128, ean13, eanCheck };
})();
