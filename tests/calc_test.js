// Tables that calculate (static/calc.js). The formulas in tests/calc/engine.json are checked against the answers a
// standard spreadsheet engine gave for the same cells (tests/calc/make_sheet.py wrote them as a spreadsheet for it),
// then how results show, and formulas moved, copied and written for other programs.
const fs = require('fs'), path = require('path'), Calc = require('../static/calc.js');
const d = JSON.parse(fs.readFileSync(path.join(__dirname, 'calc', 'engine.json'))), G = d.grid, F = d.formulas;
const R = Array.from({ length: Math.max(G.length, F.length) }, (_, r) => [...(G[r] || ['', '', '', '']), '', F[r] || '']);
const S = Calc.sheet(R); let failed = 0, agree = 0;
F.forEach((f, r) => {
  const v = S.cell(r, 5), want = d.engine[r];
  const got = v && typeof v === 'object' && 'e' in v ? v.e : typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE') : v == null ? '' : v;
  const ok = typeof got === 'number' && want !== '' && !isNaN(+want) ? Math.abs(got - +want) <= 1e-9 * Math.max(1, Math.abs(+want)) : String(got) === want;
  if (ok) agree++; else { failed++; console.log(`FAIL ${f}: ${JSON.stringify(got)}, the engine gave ${JSON.stringify(want)}`); } });
console.log(`${agree === F.length ? 'ok  ' : 'FAIL'} ${agree} of ${F.length} formulas give the engine's answers`);

// what cells show
const T = [['Plan', 'Price', 'Seats', 'Total'], ['Starter', '$9.50', '1', '=B2*C2'], ['Team', '$29', '10', '=B3*C3'], ['Studio', '$79', '50', '=B4*C4'],
  ['All', '=SUM(B2:B4)', '=SUM(ABOVE)', '=SUM(D2:D4)'], ['Growth', '12%', '8%', '=B6+C6'], ['Big', '1,200', '800', '=B7+C7'], ['Units', '1.2M', '800k', '=B8+C8'],
  ['Owed', '(500)', '200', '=B9+C9'], ['Loop', '=C10', '=B10', '=1/0'], ['Words', "'=5", '=A1&" plans"', '=TEXT(D5,"$#,##0.00")'], ['Euro', '5 €', '2,5', '=B12+C12']];
const want = { D2: '$9.50', D3: '$290', D4: '$3,950', B5: '$117.50', C5: '61', D5: '$4,249.50', D6: '20%', D7: '2,000', D8: '2M', D9: '(300)', B10: '#LOOP!', C10: '#LOOP!', D10: '#DIV/0!',
  B11: '=5', C11: 'Plan plans', D11: '$4,249.50', D12: '7.50 €' };
const S2 = Calc.sheet(T);
for (const [ref, w] of Object.entries(want)) { const c = Calc.colNum(ref[0]), r = +ref.slice(1) - 1, got = S2.shown(r, c); if (got !== w) { failed++; console.log(`FAIL ${ref} shows ${got}, not ${w}`); } }
console.log(`${Object.entries(want).every(([ref, w]) => S2.shown(+ref.slice(1) - 1, Calc.colNum(ref[0])) === w) ? 'ok  ' : 'FAIL'} results show in the look of the numbers they use`);

// formulas for other programs
const checks = [
  [Calc.copied('=A2*$B$2+C3', 2, 1), '=B4*$B$2+D5', 'copied down two and along one, $ parts kept'],
  [Calc.moved('=SUM(A3:A5)', -2, 0), '=SUM(A1:A3)', 'moved up with its table'],
  [Calc.moved('=A1+B2', -1, 0), '=#REF!+B1', 'a cell moved off the top is #REF!'],
  [Calc.forSheet('=SUM(ABOVE)', T, 4, 2), 'SUM(C2:C4)', 'Word\'s ABOVE as the cells it covers'],
  [Calc.forSheet('=LEFT(A1; 2)', T, 0, 0), 'LEFT(A1, 2)', 'the LEFT function is not a direction'],
  [Calc.forWord('=SUM(B2:B4)', S2.lookFor(4, 1)), ' =SUM(B2:B4) \\# "$#,##0.00" ', 'a Word formula field with its look'],
  [Calc.forWord('=A1&"x"'), null, 'no Word field where Word can\'t work it out'],
  [Calc.fromWord(' =SUM(ABOVE) \\# "$#,##0.00" \\* MERGEFORMAT '), '=SUM(ABOVE)', 'Word\'s switches taken off'],
  [Calc.sheetPicture(Calc.literal('$1,234.50').look), '$#,##0.00', 'money as a spreadsheet picture'],
  [Calc.sheetPicture(Calc.literal('12.5%').look), '0.0%', 'a percent as a spreadsheet picture'],
  [String(Calc.known('=VLOOKUP(1,A1:B2,2)')) + String(Calc.known('=Sheet2!A1')) + String(Calc.known('=SUM(A1:A3)')), 'falsefalsetrue', 'formulas Riptide can and can\'t work out'],
  [Calc.picture(1234.5, '$#,##0.00') + ' ' + Calc.picture(.256, '0.0%') + ' ' + Calc.picture(.5, '#.00'), '$1,234.50 25.6% .50', 'TEXT pictures'],
];
for (const [got, w, what] of checks) { const ok = got === w; if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${ok ? '' : `: ${JSON.stringify(got)}, not ${JSON.stringify(w)}`}`); }
if (failed) { console.log(`${failed} failed`); process.exit(1); } else console.log('all passed');
