// Colour profiles (static/icc.js) against a standard colour engine's answers (the answers it gave are kept in tests/icc/engine.json), for two
// made-up press profiles: one version 2 with 16-bit tables, one version 4 with curve and table chains. The profiles
// and the answers are in tests/icc; tests/icc/make_profiles.py made the profiles.
const fs = require('fs'), path = require('path'), Icc = require('../static/icc.js');
const dir = path.join(__dirname, 'icc'), ref = JSON.parse(fs.readFileSync(path.join(dir, 'engine.json')));
let failed = 0;
for (const f of ['press2', 'press4']) {
  const P = Icc.parse(fs.readFileSync(path.join(dir, f + '.icc'))); let inks = 0, back = 0;
  for (const intent of [0, 1]) ref.cols.forEach((rgb, i) => {
    const got = Icc.toInks(P, rgb, intent).map(v => Math.round(v * 255)), want = ref[f]['to' + intent][i];
    inks = Math.max(inks, ...got.map((v, j) => Math.abs(v - want[j])));
    const b = Icc.fromInks(P, want.map(v => v / 255), 1), wb = ref[f]['back' + intent][i];
    back = Math.max(back, ...b.map((v, j) => Math.abs(v - wb[j]))); });
  const ok = inks <= 3 && back <= 2; if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${P.name}: inks within ${inks}/255, back to the screen within ${back}/255`);
}
try { Icc.parse(new Uint8Array(200)); console.log('FAIL a file that is not a profile was taken'); failed++; } catch (_) { console.log('ok   a file that is not a profile is refused'); }
if (failed) { console.log(`${failed} failed`); process.exit(1); } else console.log('all passed');
