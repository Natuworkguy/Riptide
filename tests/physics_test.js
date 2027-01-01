// Riptide's physics against answers known in advance (static/physcheck.js): motion, joints, contacts and magnets
const path = require('path'), PC = require(path.join(__dirname, '../static/physcheck.js'));
const rows = PC.runAll(), bad = rows.filter(r => !r.ok);
for (const r of rows) console.log(`${r.ok ? 'ok  ' : 'OFF '} ${r.what}: ${r.got} ${r.unit} (known ${r.known}${r.off != null ? `, off by ${r.off}%` : ''})`);
if (bad.length) { console.error(`${bad.length} of ${rows.length} checks are off`); process.exit(1); }
console.log(`physics: all ${rows.length} checks within tolerance`);
