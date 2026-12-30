// Smart spacing, as in a design app: while a layer is dragged, it snaps to an even gap, the middle between its two
// neighbours in a row or a column, or the same gap as two other layers in that row or column already have. Pink
// marks show each gap that matches, with its length. An edge or a centre that is nearer still wins. (Alt to measure
// distances is measure.js.)
const Spacing = (() => {
  let marks = [];
  const edges = b => ({ l: b.x - b.ex, r: b.x + b.ex, t: b.y - b.ey, b: b.y + b.ey, ...b });
  // the layers the moving ones line up with: their own siblings (in a group, the group's others; else the top layers)
  function others(mine) {
    const first = [...mine][0], parent = first?.parent ?? null;
    return S.layers.filter(O => !mine.has(O) && (O.parent ?? null) === parent && O.type !== 'camera' && O.type !== 'adjust' && visibleAt(O, time) && !O.hidden)
      .map(O => ({ O, ...edges(box(O, time)) })).filter(b => b.ex > 0 && b.ey > 0);
  }
  // one axis: x with rows (a, b = the along and across names)
  function axis(me, pos, cross, list, tol, X) {
    const A = X ? ['l', 'r', 'x', 'ex'] : ['t', 'b', 'y', 'ey'], C = X ? ['t', 'b', 'y', 'ey'] : ['l', 'r', 'x', 'ex'];
    const [lo, hi, , half] = A, [clo, chi] = C, h = me[half], cl = cross - me[C[3]], ch = cross + me[C[3]];
    const row = list.filter(b => b[chi] > cl && b[clo] < ch).sort((a, b) => a[lo] - b[lo]);
    const myLo = pos - h, myHi = pos + h, before = row.filter(b => b[hi] <= myLo + tol), after = row.filter(b => b[lo] >= myHi - tol);
    const L1 = before.reduce((m, b) => !m || b[hi] > m[hi] ? b : m, null), R1 = after.reduce((m, b) => !m || b[lo] < m[lo] ? b : m, null);
    // the gaps the row already has, between neighbours that do not overlap
    const gaps = []; for (let i = 0; i + 1 < row.length; i++) { const a = row[i], b = row.slice(i + 1).find(q => q[lo] >= a[hi]); if (b && b[lo] - a[hi] > .5 && !row.some(q => q !== a && q !== b && q[lo] < b[lo] && q[hi] > a[hi])) gaps.push({ a, b, g: b[lo] - a[hi] }); }
    const cand = [];
    if (L1 && R1 && R1[lo] - L1[hi] >= 2 * h) { const p = (L1[hi] + R1[lo]) / 2, g = (R1[lo] - L1[hi]) / 2 - h; cand.push({ p, g }); }
    // the same gap as two others in the row: after the one before it, or before the one after it, without overlapping
    for (const G of gaps) {
      if (G.a === L1 && G.b === R1) continue;
      if (L1) { const p = L1[hi] + G.g + h; if (!R1 || p + h <= R1[lo] + .5) cand.push({ p, g: G.g }); }
      if (R1) { const p = R1[lo] - G.g - h; if (!L1 || p - h >= L1[hi] - .5) cand.push({ p, g: G.g }); }
    }
    let best = null; for (const c of cand) { const d = c.p - pos; if (Math.abs(d) <= tol && (!best || Math.abs(d) < Math.abs(best.d))) best = { ...c, d }; }
    if (!best) return null;
    // the marks: every gap in the row that is this long, each across the middle of what it is between
    const at = (a, b) => (Math.max(a[clo], b[clo]) + Math.min(a[chi], b[chi])) / 2, meB = { [lo]: best.p - h, [hi]: best.p + h, [clo]: cl, [chi]: ch };
    const out = [];
    const all = [...row, meB].sort((a, b) => a[lo] - b[lo]);
    for (let i = 0; i + 1 < all.length; i++) { const a = all[i], b = all.slice(i + 1).find(q => q[lo] >= a[hi] - .01); if (!b) continue; const g = b[lo] - a[hi]; if (Math.abs(g - best.g) < .75 && g > .5) out.push({ X, from: a[hi], to: b[lo], at: at(a, b), g }); }
    return { d: best.d, g: best.g, marks: out };
  }
  // called by a move: the selection's box ME at NX, NY, the layers moving (MINE) and how near counts (TOL)
  function snap(me, nx, ny, mine, tol) {
    const list = others(mine); if (!list.length) return null;
    const x = axis(me, nx, ny, list, tol, true), y = axis(me, ny, nx + (x ? x.d : 0), list, tol, false);
    return x || y ? { x, y } : null;
  }
  function show(ms) { marks = ms || []; }

  // ----- drawing -----
  const r1 = v => Math.round(v * 10) / 10;
  function pill(c, k, x, y, text, col) {
    c.save(); c.font = `600 ${11 * k}px Inter, system-ui, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
    const w = c.measureText(text).width + 10 * k, h = 17 * k; c.fillStyle = col; c.beginPath(); if (c.roundRect) c.roundRect(x - w / 2, y - h / 2, w, h, 4 * k); else c.rect(x - w / 2, y - h / 2, w, h); c.fill();
    c.fillStyle = '#fff'; c.fillText(text, x, y + .5 * k); c.restore();
  }
  function line(c, k, m, col, label) {
    const e = 4 * k; c.strokeStyle = col; c.lineWidth = k; c.font = `600 ${11 * k}px Inter, system-ui, sans-serif`;
    c.beginPath();
    if (m.X) { c.moveTo(m.from, m.at); c.lineTo(m.to, m.at); c.moveTo(m.from, m.at - e); c.lineTo(m.from, m.at + e); c.moveTo(m.to, m.at - e); c.lineTo(m.to, m.at + e); }
    else { c.moveTo(m.at, m.from); c.lineTo(m.at, m.to); c.moveTo(m.at - e, m.from); c.lineTo(m.at + e, m.from); c.moveTo(m.at - e, m.to); c.lineTo(m.at + e, m.to); }
    c.stroke(); if (label) { const mid = (m.from + m.to) / 2; if (m.X) pill(c, k, mid, m.at + 13 * k, label, col); else pill(c, k, m.at + 6 * k + c.measureText(label).width / 2 + 12 * k, mid, label, col); }
  }
  (window.UI_MARKS ||= []).push((c, k) => {
    if (snapGuides && marks.length) for (const m of marks) line(c, k, m, '#e0409a', String(r1(m.to - m.from)));
    else if (!snapGuides) marks = [];
  });
  return { snap, show, others, marks: () => marks };
})();
