// ---------- Vertical text ----------
// A text layer's Direction sets it down the page instead of across: Down, letters upright stacks every letter one
// under the next (signs, shop fronts, banners), and Down, Latin turned sets Chinese, Japanese and Korean upright while
// runs of Latin letters and numbers lie on their side, as vertical type is read. Each new line starts a column to the
// left of the last. Alignment runs along the columns: top, middle or bottom. Size, font, colour, gradient fills, line
// height (the room between columns), letter spacing, case and typing on all work as for text across; SVG, decks and
// the rest take it as a picture of how it looks. Agents use vertical_text.
const VerticalText = (() => {
  const MODES = [['none', 'Across'], ['upright', 'Down, letters upright'], ['mixed', 'Down, Latin turned']];
  Object.assign(DEFAULTS, { vert: 'none' }); LABEL.vert = 'Direction'; FRAME_CHOICES.vert = MODES;
  if (!PROPS.text.includes('vert')) PROPS.text.push('vert');
  for (const g of GROUPS) if (g[0] === 'Text' && g[1].includes('align') && !g[1].includes('vert')) g[1].splice(g[1].indexOf('align'), 0, 'vert');
  const on = o => o?.vert === 'upright' || o?.vert === 'mixed';
  // letters set upright even among Latin ones: Chinese, Japanese, Korean, and the full-width forms
  const CJK = /[\u1100-\u11ff\u2e80-\u2fdf\u3000-\u9fff\ua960-\ua97f\uac00-\ud7ff\uf900-\ufaff\ufe30-\ufe4f\uff00-\uffef]|[\u{20000}-\u{3fffd}]/u;
  const SEG = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
  const letters = s => SEG ? [...SEG.segment(s)].map(x => x.segment) : Array.from(s);
  // the columns: each a run of pieces (a letter upright, or a run of Latin on its side), with how far down each goes
  function layout(c, o) {
    setFont(c, o); const size = Math.max(1, +o.size || 40), sp = +o.spacing || 0, em = size + sp, step = lineH(o), cols = [];
    for (const line of caseOnly(o).split('\n')) {
      const pieces = []; let run = '';
      const flush = () => { if (!run) return; pieces.push({ s: run, turn: true, adv: c.measureText(run).width + sp, n: letters(run).length }); run = ''; };
      for (const ch of letters(line)) {
        if (o.vert === 'mixed' && !CJK.test(ch)) { run += ch; continue; }
        flush(); pieces.push({ s: ch, turn: false, adv: ch === ' ' ? em * .5 : CJK.test(ch) ? em : size * .82 + sp, n: 1 });
      }
      flush(); cols.push({ pieces, len: pieces.reduce((a, q) => a + q.adv, 0) });
    }
    const W = Math.max(size, cols.length * step), H = Math.max(size, ...cols.map(q => q.len));
    return { cols, W, H, step, size };
  }
  function draw(c, L, o) {
    if (!on(o)) return false;
    const Y = layout(c, o), shown = letters(textOf(o)).length, total = letters(caseOnly(o)).length;
    let left = shown >= total ? Infinity : shown;
    c.fillStyle = fillOf(c, o, Y.W, Y.H); c.textAlign = 'center'; c.textBaseline = 'middle';
    const line = +o.strokeWidth > 0 && o.stroke ? () => { c.strokeStyle = resolveColor(o.stroke) || o.stroke; c.lineWidth = o.strokeWidth; c.lineJoin = 'round'; } : null;
    Y.cols.forEach((col, i) => {
      const x = Y.W / 2 - Y.step * (i + .5);
      let y = (o.align === 'center' ? -col.len / 2 : o.align === 'right' ? Y.H / 2 - col.len : -Y.H / 2);
      for (const q of col.pieces) {
        if (left <= 0) return;
        const text = q.turn && left < q.n ? letters(q.s).slice(0, left).join('') : q.s; left -= q.n;
        if (q.turn) { c.save(); c.translate(x, y); c.rotate(Math.PI / 2); c.textAlign = 'left'; if (line) { line(); c.strokeText(text, 0, 0); } c.fillText(text, 0, 0); c.restore(); }
        else { if (line) { line(); c.strokeText(text, x, y + q.adv / 2); } c.fillText(text, x, y + q.adv / 2); }
        y += q.adv;
      }
      left -= 1;   // the line's end
    });
    return true;
  }
  (window.TEXT_DRAWERS ||= []).push(draw);
  (window.TEXT_BOUNDS ||= []).push((L, o) => { if (!on(o)) return null; const Y = layout(ctx, o); return { w: Y.W, h: Y.H }; });
  (window.NOT_VECTOR ||= []).push((L, o) => L.type === 'text' && on(o));

  LIVE.ops.vertical_text = a => {
    const L = S.layers.find(l => String(l.id) === String(a?.layer) || l.name === a?.layer); if (!L) throw new Error(`No layer ${JSON.stringify(a?.layer)}`);
    if (L.type !== 'text') throw new Error(`${L.name} is not a text layer`);
    const mode = { across: 'none', none: 'none', upright: 'upright', mixed: 'mixed', turned: 'mixed' }[String(a?.direction ?? 'upright')]; if (!mode) throw new Error('direction is across, upright or mixed');
    L.p.vert = mode; if (a?.align != null) { const al = { top: 'left', middle: 'center', bottom: 'right' }[a.align]; if (!al) throw new Error('align is top, middle or bottom'); L.p.align = al; }
    if (a?.column_gap != null) L.p.lineh = Math.max(20, Math.round(+a.column_gap / (+L.p.size || 40) * 100));
    commit(); refresh(true); const b = bounds(L, time);
    return { ok: true, layer: L.name, direction: MODES.find(m => m[0] === mode)[1], width: Math.round(b.w), height: Math.round(b.h) };
  };
  return { layout, on };
})();
