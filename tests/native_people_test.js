// What a made person sends the native renderer: garments laid flat with nothing over anything else, and strands packed
// small that come back where they were. Run: node tests/native_people_test.js
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert');
const read = f => fs.readFileSync(path.join(__dirname, '..', 'static', f), 'utf8');

// the pattern sheet, taken out of the page's own file
const src = read('humansolid.js'), from = src.indexOf('  const SLV = '), to = src.indexOf('  const sheets = new Map();');
assert(from > 0 && to > from, 'the layout is where the test expects it');
const layout = new Function(src.slice(from, to) + ';return layout;')();

// a tube round the body and one down an arm, as a jumper is
const rest = [], idx = [], ring = (n, at) => { const b = rest.length / 3; for (let i = 0; i < n; i++) rest.push(...at(i / n * Math.PI * 2)); return b; };
const tube = (rows, n, at) => { const b = Array.from({ length: rows }, (_, r) => ring(n, a => at(r / (rows - 1), a))); for (let r = 0; r + 1 < rows; r++) for (let i = 0; i < n; i++) { const a = b[r] + i, c = b[r] + (i + 1) % n, d = b[r + 1] + i, e = b[r + 1] + (i + 1) % n; idx.push(a, c, d, c, e, d); } };
tube(30, 48, (v, a) => [18 * Math.sin(a), 90 + 45 * v, 12 * Math.cos(a)]);
tube(24, 24, (v, a) => { const l = 12 + 40 * v; return [17.6 + .7643 * l + 6 * .6428 * Math.sin(a), 141.9 - .6428 * l + 6 * .7643 * Math.sin(a), 6 * Math.cos(a)]; });
const geo = { userData: {}, attributes: { rest: { array: Float32Array.from(rest) } }, index: { array: Uint32Array.from(idx) } };
const A = layout(geo), m = idx.length / 3;
assert(A.uv.every(v => v >= 0 && v <= 1), 'every piece is on the sheet');
const N = 1024, grid = new Int32Array(N * N).fill(-1); let over = 0, filled = 0;
for (let t = 0; t < m; t++) {
  const p = [0, 1, 2].map(e => [A.uv[t * 6 + e * 2] * N, A.uv[t * 6 + e * 2 + 1] * N]), area = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]), S = area(...p); if (Math.abs(S) < 1e-6) continue;
  for (let y = Math.floor(Math.min(...p.map(q => q[1]))); y <= Math.max(...p.map(q => q[1])); y++) for (let x = Math.floor(Math.min(...p.map(q => q[0]))); x <= Math.max(...p.map(q => q[0])); x++) {
    const c = [x + .5, y + .5], w = [area(p[1], p[2], c) / S, area(p[2], p[0], c) / S, area(p[0], p[1], c) / S]; if (w.some(v => v <= .02)) continue;
    const k = y * N + x; if (grid[k] >= 0 && A.chart[grid[k]] !== A.chart[t]) over++; grid[k] = t; filled++; } }
assert.strictEqual(over, 0, `${over} points of the sheet are shared by two pieces`);
assert(filled / N / N > .25, `the sheet is used well (${(filled / N / N * 100).toFixed(0)}%)`);

// strands: packed and unpacked
const nat = read('native.js'), a = nat.indexOf('  function packed(h) {'), b = nat.indexOf('  function b64(bytes)'), end = nat.indexOf('\n', b);
const packed = new Function('btoa', nat.slice(a, end) + ';return packed;')(s => Buffer.from(s, 'binary').toString('base64'));
const P = Float32Array.from({ length: 300 * 3 }, (_, i) => Math.sin(i * 12.9) * 15), h = packed({ name: 'x', n: 20, seg: 15, wide: .01, matrix: [], points: P, colours: new Float32Array(120) });
const raw = Buffer.from(h.points, 'base64'), Q = new Uint16Array(raw.buffer, raw.byteOffset, raw.length / 2); let worst = 0; for (let i = 0; i < P.length; i++) worst = Math.max(worst, Math.abs(h.lo[i % 3] + Q[i] / 65535 * (h.hi[i % 3] - h.lo[i % 3]) - P[i]));
assert(worst < .001, `a strand comes back within a hundredth of a millimetre (${worst})`);
console.log('native people: ok');
