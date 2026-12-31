// The band maker's numbers (static/bandcore.js): every band is one closed surface, clears the wrist, and has no crease.
const B = require('../static/bandcore.js'), Cad = require('../static/cad.js'), assert = require('assert');
const tri = m => m.f.map(t => t.map(i => [m.v[i * 3], m.v[i * 3 + 1], m.v[i * 3 + 2]]));
let n = 0; const ok = (name, f) => { f(); n++; console.log('ok', name); };
const whole = m => { for (const P of m.parts) for (const k of ['worn', 'flat']) { assert(P[k].v.every(isFinite)); const c = Cad.check(tri(P[k]), { material: 'tpu' }); assert(c.closed, `${P.key} ${k}: ${c.problems.join('; ')}`); } };
const wrist = B.plain(165);
ok('a wrist made from its girth has that girth', () => assert(Math.abs(B.round(B.outline(wrist.mesh, 0)) - 165) < .1));
for (const kind of Object.keys(B.KINDS)) for (const watch of ['s46', 's40', 'r22']) ok(`${kind} for ${watch}: closed, clear of the wrist, smooth`, () => {
  const m = B.make(wrist, { kind, watch, gap: .6 }); whole(m);
  assert(m.fit.least >= .55 && m.fit.most < 1.6, JSON.stringify(m.fit)); assert(!m.smooth.creases && !m.smooth.bendJumps, JSON.stringify(m.smooth));
});
ok('the printed end is as wide as the slot, less the clearance', () => { const m = B.testPiece({ watch: 's46', slide: .1 }); let w = 0; for (let i = 1; i < m.v.length; i += 3) w = Math.max(w, Math.abs(m.v[i]) * 2); assert(Math.abs(w - 34.9) < .06, w); });
ok('bars, pegs and holes keep to what fits', () => { const p = B.fix({ watch: 'r20', width: 40, pin: 9, tail: 12, ends: 'lug' }); assert(p.width <= 19.6 && p.ends === 'bar' && p.pin < 6 && p.notes.length >= 2); whole(B.make(wrist, p)); });
ok('a bigger wrist gets a longer band, by about as much', () => { const a = B.make(B.plain(150), {}).fit, b = B.make(B.plain(180), {}).fit; assert(b.length - a.length > 22 && b.length - a.length < 38, `${a.length} ${b.length}`); });
console.log(n, 'passed');
