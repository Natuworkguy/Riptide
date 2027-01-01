// Colour profiles (ICC): reads a printer's or press's profile (version 2 or 4, as print shops give them: CMYK, grey or
// RGB output with Lab or XYZ in between) and turns screen colours into its inks and back, through the profile's own
// tables (8 and 16-bit tables, and the newer curve, matrix and table chains). Used by printcolour.js to show colours as
// they would print and to make CMYK PDFs. Pure arithmetic, so it runs anywhere.
const Icc = (() => {
  const str = (dv, o, n) => { let s = ''; for (let i = 0; i < n; i++) s += String.fromCharCode(dv.getUint8(o + i)); return s; };
  const s15 = (dv, o) => dv.getInt32(o) / 65536;
  // a table of n values from 0..1, looked up with straight lines between
  const lerpTable = (T, x) => { const n = T.length - 1; if (n < 1) return T[0] ?? x; const p = Math.max(0, Math.min(1, x)) * n, i = Math.min(n - 1, Math.floor(p)), f = p - i; return T[i] + (T[i + 1] - T[i]) * f; };

  // ----- curves: curv (a table or a gamma) and para (the five kinds of formula) -----
  function curveAt(dv, o) {
    const ty = str(dv, o, 4);
    if (ty === 'curv') { const n = dv.getUint32(o + 8);
      if (n === 0) return { fn: x => x, len: 12 };
      if (n === 1) { const g = dv.getUint16(o + 12) / 256; return { fn: x => Math.pow(Math.max(0, x), g), len: 14 }; }
      const T = new Float64Array(n); for (let i = 0; i < n; i++) T[i] = dv.getUint16(o + 12 + 2 * i) / 65535; return { fn: x => lerpTable(T, x), len: 12 + 2 * n }; }
    if (ty === 'para') { const k = dv.getUint16(o + 8), N = [1, 3, 4, 5, 7][k] ?? 1, P = []; for (let i = 0; i < N; i++) P.push(s15(dv, o + 12 + 4 * i));
      const [g, a = 1, b = 0, c = 0, d = 0, e = 0, f = 0] = P, pw = v => (v > 0 ? Math.pow(v, g) : 0);
      const fn = [x => pw(x), x => (x >= -b / a ? pw(a * x + b) : 0), x => (x >= -b / a ? pw(a * x + b) + c : c),
        x => (x >= d ? pw(a * x + b) : c * x), x => (x >= d ? pw(a * x + b) + e : c * x + f)][k] || (x => x);
      return { fn: x => Math.max(0, Math.min(1, fn(x))), len: 12 + 4 * N }; }
    throw new Error(`a curve of a kind this does not read (${ty})`);
  }
  const curves = (dv, o, n) => { const out = []; for (let i = 0; i < n; i++) { const c = curveAt(dv, o); out.push(c.fn); o += (c.len + 3) & ~3; } return out; };

  // ----- a table of points in n dimensions, looked up between its corners -----
  function clut(read, grid, inCh, outCh) {
    const strides = new Array(inCh); let s = outCh; for (let i = inCh - 1; i >= 0; i--) { strides[i] = s; s *= grid[i]; }
    const total = s, T = new Float64Array(total); for (let i = 0; i < total; i++) T[i] = read(i);
    const corners = 1 << inCh;
    return x => { const base = new Array(inCh), fr = new Array(inCh); let off0 = 0;
      for (let i = 0; i < inCh; i++) { const n = grid[i] - 1, p = Math.max(0, Math.min(1, x[i])) * n, k = Math.min(n - 1, Math.floor(p)); base[i] = Math.max(0, k); fr[i] = n > 0 ? p - base[i] : 0; off0 += base[i] * strides[i]; }
      const out = new Float64Array(outCh);
      for (let c = 0; c < corners; c++) { let w = 1, off = off0;
        for (let i = 0; i < inCh; i++) { const hi = (c >> i) & 1; w *= hi ? fr[i] : 1 - fr[i]; if (hi && grid[i] > 1) off += strides[i]; if (w === 0) break; }
        if (w === 0) continue; for (let j = 0; j < outCh; j++) out[j] += w * T[off + j]; }
      return out; };
  }

  // ----- the four kinds of tables a profile turns colours with -----
  function lutAt(dv, o, pcsIn, pcsXYZ) {
    const ty = str(dv, o, 4);
    if (ty === 'mft2' || ty === 'mft1') {
      const wide = ty === 'mft2', inCh = dv.getUint8(o + 8), outCh = dv.getUint8(o + 9), g = dv.getUint8(o + 10), M = []; for (let i = 0; i < 9; i++) M.push(s15(dv, o + 12 + 4 * i));
      let p = o + 48; const inN = wide ? dv.getUint16(p) : 256, outN = wide ? dv.getUint16(p + 2) : 256; if (wide) p += 4;
      const rd = wide ? (q => dv.getUint16(q) / 65535) : (q => dv.getUint8(q) / 255), sz = wide ? 2 : 1;
      const inT = []; for (let c = 0; c < inCh; c++) { const T = new Float64Array(inN); for (let i = 0; i < inN; i++) T[i] = rd(p + (c * inN + i) * sz); inT.push(T); } p += inCh * inN * sz;
      const nPts = Math.pow(g, inCh) * outCh, start = p, C = clut(i => rd(start + i * sz), new Array(inCh).fill(g), inCh, outCh); p += nPts * sz;
      const outT = []; for (let c = 0; c < outCh; c++) { const T = new Float64Array(outN); for (let i = 0; i < outN; i++) T[i] = rd(p + (c * outN + i) * sz); outT.push(T); }
      const useM = pcsIn && pcsXYZ && !(M[0] === 1 && M[4] === 1 && M[8] === 1 && !M[1] && !M[2] && !M[3] && !M[5] && !M[6] && !M[7]);
      return { kind: ty, inCh, outCh, legacyLab: wide, f: x => { let v = x;
        if (useM) { const X = v.map(q => q * 65535 / 32768), Y = [0, 1, 2].map(r => M[3 * r] * X[0] + M[3 * r + 1] * X[1] + M[3 * r + 2] * X[2]); v = Y.map(q => q * 32768 / 65535); }
        const a = v.map((q, i) => lerpTable(inT[i], q)), b = C(a); return Array.from(b, (q, i) => lerpTable(outT[i], q)); } };
    }
    if (ty === 'mAB ' || ty === 'mBA ') {
      const inCh = dv.getUint8(o + 8), outCh = dv.getUint8(o + 9), oB = dv.getUint32(o + 12), oM = dv.getUint32(o + 16), oMc = dv.getUint32(o + 20), oC = dv.getUint32(o + 24), oA = dv.getUint32(o + 28), ab = ty === 'mAB ';
      // A curves sit on the device side, B on the PCS side; M curves and the matrix between the table and the B curves
      const B = oB ? curves(dv, o + oB, ab ? outCh : inCh) : null, Mc = oMc ? curves(dv, o + oMc, ab ? outCh : inCh) : null, A = oA ? curves(dv, o + oA, ab ? inCh : outCh) : null;
      const MX = oM ? Array.from({ length: 12 }, (_, i) => s15(dv, o + oM + 4 * i)) : null;
      let C = null; if (oC) { const q = o + oC, grid = []; for (let i = 0; i < inCh; i++) grid.push(dv.getUint8(q + i)); const prec = dv.getUint8(q + 16), d0 = q + 20;
        C = clut(prec === 1 ? (i => dv.getUint8(d0 + i) / 255) : (i => dv.getUint16(d0 + 2 * i) / 65535), grid, inCh, outCh); }
      const mat = v => MX ? [0, 1, 2].map(r => Math.max(0, Math.min(1, MX[3 * r] * v[0] + MX[3 * r + 1] * v[1] + MX[3 * r + 2] * v[2] + MX[9 + r]))) : v;
      const cur = (cs, v) => cs ? v.map((q, i) => cs[i](q)) : v;
      return { kind: ty, inCh, outCh, legacyLab: false, f: ab ? (x => cur(B, mat(cur(Mc, C ? Array.from(C(cur(A, x))) : cur(A, x)))))
        : (x => { const v = cur(Mc, mat(cur(B, x))); return cur(A, C ? Array.from(C(v)) : v); }) };
    }
    throw new Error(`a colour table of a kind this does not read (${ty})`);
  }

  // ----- the profile -----
  function parse(bytes) {
    const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes), dv = new DataView(u.buffer, u.byteOffset, u.byteLength);
    if (u.length < 132 || str(dv, 36, 4) !== 'acsp') throw new Error('it is not a colour profile');
    const space = str(dv, 16, 4).trim(), pcs = str(dv, 20, 4).trim(), cls = str(dv, 12, 4), version = dv.getUint8(8), n = dv.getUint32(128), tags = {};
    for (let i = 0; i < n; i++) { const e = 132 + 12 * i; tags[str(dv, e, 4)] = { o: dv.getUint32(e + 4), n: dv.getUint32(e + 8) }; }
    const xyz = pcs === 'XYZ', lut = (sig, pcsIn) => tags[sig] ? lutAt(dv, tags[sig].o, pcsIn, xyz) : null;
    let name = '';
    const d = tags.desc; if (d) { const ty = str(dv, d.o, 4);
      if (ty === 'desc') { const len = dv.getUint32(d.o + 8); name = str(dv, d.o + 12, Math.max(0, len - 1)); }
      else if (ty === 'mluc') { const len = dv.getUint32(d.o + 20), off = dv.getUint32(d.o + 24); for (let i = 0; i < len; i += 2) name += String.fromCharCode(dv.getUint16(d.o + off + i)); } }
    const toPCS = [lut('A2B0', false), lut('A2B1', false), lut('A2B2', false)], fromPCS = [lut('B2A0', true), lut('B2A1', true), lut('B2A2', true)];
    if (!toPCS.some(Boolean) || !fromPCS.some(Boolean)) throw new Error('the profile has no tables to and from its colours (a display or matrix profile cannot be printed to)');
    const ch = { CMYK: 4, GRAY: 1, RGB: 3, CMY: 3 }[space] ?? toPCS.find(Boolean).inCh;
    return { name: name.replace(/\0+$/, '').trim() || 'Colour profile', space, pcs, cls, version, channels: ch, toPCS, fromPCS, bytes: u };
  }

  // ----- screen colours and the space between (Lab, as seen under D50 light) -----
  const lin = v => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)), gam = v => (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);
  // sRGB to XYZ under D50 (the sRGB primaries, adapted from D65 the Bradford way, as colour engines do) and back
  const RX = [0.4360747, 0.3850649, 0.1430804, 0.2225045, 0.7168786, 0.0606169, 0.0139322, 0.0971045, 0.7141733];
  const XR = [3.1338561, -1.6168667, -0.4906146, -0.9787684, 1.9161415, 0.0334540, 0.0719453, -0.2289914, 1.4052427];
  const W = [0.9642, 1, 0.8249], fl = t => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116), fi = t => (t > 6 / 29 ? t * t * t : 3 * (6 / 29) * (6 / 29) * (t - 4 / 29));
  const m3 = (M, v) => [M[0] * v[0] + M[1] * v[1] + M[2] * v[2], M[3] * v[0] + M[4] * v[1] + M[5] * v[2], M[6] * v[0] + M[7] * v[1] + M[8] * v[2]];
  const rgbToXYZ = rgb => m3(RX, rgb.map(v => lin(v / 255)));
  const xyzToRGB = xyz => m3(XR, xyz).map(v => Math.round(Math.max(0, Math.min(1, gam(v))) * 255));
  const xyzToLab = ([x, y, z]) => { const fx = fl(x / W[0]), fy = fl(y / W[1]), fz = fl(z / W[2]); return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)]; };
  const labToXYZ = ([L, a, b]) => { const fy = (L + 16) / 116; return [W[0] * fi(fy + a / 500), W[1] * fi(fy), W[2] * fi(fy - b / 200)]; };
  // the PCS as a table reads and writes it
  const enc = (P, legacy, v) => P.pcs === 'XYZ' ? v.map(q => Math.max(0, Math.min(1, q * 32768 / 65535)))
    : legacy ? [v[0] * 65280 / 100 / 65535, (v[1] + 128) * 256 / 65535, (v[2] + 128) * 256 / 65535].map(q => Math.max(0, Math.min(1, q)))
      : [v[0] / 100, (v[1] + 128) / 255, (v[2] + 128) / 255].map(q => Math.max(0, Math.min(1, q)));
  const dec = (P, legacy, x) => P.pcs === 'XYZ' ? x.map(q => q * 65535 / 32768)
    : legacy ? [x[0] * 65535 / 65280 * 100, x[1] * 65535 / 256 - 128, x[2] * 65535 / 256 - 128] : [x[0] * 100, x[1] * 255 - 128, x[2] * 255 - 128];
  const pcsOf = (P, xyz) => (P.pcs === 'XYZ' ? xyz : xyzToLab(xyz)), xyzOf = (P, v) => (P.pcs === 'XYZ' ? v : labToXYZ(v));
  const pick = (list, intent) => list[intent] || list[0] || list[1] || list[2];

  // a screen colour (0..255 each) as inks (0..1 each), and inks as the screen colour they print as
  // version 4 perceptual tables start from a printed black, not a perfect one: a screen colour is set on that scale first
  const KB = [0.00336, 0.0034731, 0.00287];
  const perceptual = (P, intent, xyz) => (P.version >= 4 && intent === 0 ? xyz.map((v, i) => KB[i] + v * (1 - KB[i] / W[i])) : xyz);
  function toInks(P, rgb, intent = 0) { const T = pick(P.fromPCS, intent); return T.f(enc(P, T.legacyLab, pcsOf(P, perceptual(P, intent, rgbToXYZ(rgb))))); }
  function fromInks(P, inks, intent = 1) { const T = pick(P.toPCS, intent); return xyzToRGB(xyzOf(P, dec(P, T.legacyLab, T.f(inks)))); }
  // how far apart two screen colours look (CIE76), for marking colours that cannot print
  const lab = rgb => xyzToLab(rgbToXYZ(rgb));
  const dE = (p, q) => { const a = lab(p), b = lab(q); return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); };
  return { parse, toInks, fromInks, lab, dE, rgbToXYZ, xyzToRGB, xyzToLab, labToXYZ };
})();
if (typeof module !== 'undefined') module.exports = Icc;
