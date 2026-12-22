// Precise parts: node tests/cad_test.js (no packages needed). Checks the sliding box is made to the millimetre, closed,
// that its lid fits with the gap asked for, that STL and 3MF files hold it exactly, and that the drop test runs the
// same every time and tells a locked lid from a loose one.
const assert = require('assert'), path = require('path');
const Cad = require(path.join(__dirname, '../static/cad.js')), Dynamics = require(path.join(__dirname, '../static/dynamics.js'));
let passed = 0; const test = (name, f) => { f(); passed++; console.log('ok', name); };
const near = (a, b, e = 1e-6, what = '') => assert(Math.abs(a - b) <= e, `${what} ${a} is not ${b}`);
const partsOf = made => made.parts.map(P => ({ P, m: Cad.solid(P.ops) }));

test('both parts are closed solids at their exact sizes', () => {
  const made = Cad.slidingBox({});
  const [body, lid] = partsOf(made).map(({ m }) => Cad.check(Cad.triangles(m)));
  for (const c of [body, lid]) { assert(c.closed, 'closed'); assert(c.ok, c.problems.join('; ')); }
  assert.deepStrictEqual(body.size, [60, 80, 40]);
  assert.deepStrictEqual(lid.size, [57, 78.5, 2]);   // 60 - 2×2.4 + 2×1.2 - 2×0.3 wide, 80 - 2.4 + 1.2 - 0.3 long
  assert(body.overhang < 2 && lid.overhang < 2, 'nothing hangs far over air');
});

test('the gap round the lid is what was asked, and the lock must be lifted over', () => {
  for (const gap of [.15, .2, .3, .45]) {
    const made = Cad.slidingBox({ gap }), f = Cad.fit(made);
    near(f.gap, gap, 1e-6, 'gap'); near(f.play, 2 * gap, 1e-6, 'play');
    assert(!f.slides, 'the lock holds it'); near(f.lift, made.params.lift, 1e-6, 'lift');
  }
  const loose = Cad.fit(Cad.slidingBox({ catch: 0 }));
  assert(loose.slides, 'with no lock it slides straight out');
});

test('sizes that cannot be made are held to what can', () => {
  const p = Cad.fixBox({ wall: 1.2, groove: 1.2, height: 3, lift: 9 });
  assert(p.wall - p.groove >= .8 - 1e-9, 'wall left behind the groove');
  assert(p.height >= p.floor + p.lip + p.lid + 2 * p.gap + 2 - 1e-9, 'room for the lid');
  assert(p.lid - p.ridge >= .8 - 1e-9, 'lid left over the lock');
  assert(p.notes.length >= 2);
  for (const [o, ok] of [[{ width: 20, length: 30, height: 15 }, true], [{ width: 200, length: 180, height: 90, wall: 3 }, true]]) {
    const made = Cad.slidingBox(o);
    for (const { m } of partsOf(made)) assert.strictEqual(Cad.check(Cad.triangles(m)).closed, ok);
  }
});

test('a surface with a hole in it is caught', () => {
  const tris = Cad.triangles(Cad.solid([{ add: [0, 0, 0, 10, 10, 10] }]));
  assert(Cad.check(tris).ok);
  const c = Cad.check(tris.slice(1));
  assert(!c.closed && !c.ok && /open/.test(c.problems[0]));
  assert(!Cad.check(tris, { bed: [5, 5, 5] }).ok, 'too big for the bed');
  assert(!Cad.check(tris.map(t => [t[0], t[2], t[1]])).ok, 'faces turned in');
});

test('STL keeps every corner to the micrometre, in millimetres', () => {
  const tris = Cad.triangles(Cad.solid(Cad.slidingBox({}).parts[0].ops)), b = Cad.stl(tris), d = new DataView(b.buffer);
  assert.strictEqual(d.getUint32(80, true), tris.length); assert.strictEqual(b.length, 84 + 50 * tris.length);
  let worst = 0; tris.forEach((t, i) => t.forEach((p, j) => p.forEach((v, k) => worst = Math.max(worst, Math.abs(d.getFloat32(84 + i * 50 + 12 + j * 12 + k * 4, true) - v)))));
  assert(worst < 1e-5, `off by ${worst} mm`);
});

test('3MF is a valid package, in millimetres, each part its own object', () => {
  const made = Cad.slidingBox({}), parts = partsOf(made).map(({ P, m }) => ({ name: P.name, tris: Cad.triangles(m) })), z = Cad.threeMF(parts);
  const d = new DataView(z.buffer), end = z.length - 22; assert.strictEqual(d.getUint32(end, true), 0x06054b50);
  const count = d.getUint16(end + 10, true), files = {}; let o = d.getUint32(end + 16, true);
  for (let i = 0; i < count; i++) {
    const n = d.getUint16(o + 28, true), name = Buffer.from(z.slice(o + 46, o + 46 + n)).toString(), at = d.getUint32(o + 42, true), size = d.getUint32(o + 24, true), crc = d.getUint32(o + 16, true);
    const ln = d.getUint16(at + 26, true), data = z.slice(at + 30 + ln, at + 30 + ln + size);
    assert.strictEqual(Cad.crc32(data), crc, name + ' crc'); files[name] = Buffer.from(data).toString(); o += 46 + n;
  }
  assert(files['[Content_Types].xml'] && files['_rels/.rels']);
  const model = files['3D/3dmodel.model']; assert(/unit="millimeter"/.test(model));
  assert.strictEqual((model.match(/<object /g) || []).length, 2);
  assert(model.includes('name="Sliding box"') && model.includes('name="Sliding lid"'));
  assert(model.includes('x="57"') || model.includes('y="78.5"'), 'exact sizes written');
});

test('the drop test: a locked lid stays shut from a metre, a loose one does not, the same every run', () => {
  const made = Cad.slidingBox({}), a = Cad.dropTest(made, { Dynamics, height: 1 }), b = Cad.dropTest(made, { Dynamics, height: 1 });
  assert.strictEqual(a.results.length, 6);
  assert.deepStrictEqual(a.results.map(r => [r.lidOut, r.lidMoved, r.hit]), b.results.map(r => [r.lidOut, r.lidMoved, r.hit]));
  for (const r of a.results) { near(r.hit, Math.sqrt(2 * 9.81 * 1), .1, 'lands at the speed of a metre\'s fall'); assert(!r.lidOut, r.key); assert(r.frames.length > 60); }
  assert(a.pass, 'passes from a metre');
  const loose = Cad.dropTest(Cad.slidingBox({ catch: 0 }), { Dynamics, height: 1 });
  assert(loose.results.some(r => r.lidOut) && !loose.pass, 'with no lock the lid comes out');
  const high = Cad.dropTest(made, { Dynamics, height: 3, drops: ['edge'] });
  assert(!high.pass, 'from 3 m the knock on its front edge is too much for the lock');
});

console.log(`${passed} passed`);
