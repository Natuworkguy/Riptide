// ---------- Letter by letter: text that moves one letter at a time ----------
// A text layer's letters can each come in from somewhere else: From X and From Y away, at From size and From turn,
// and faded to Fade from, settling into place as Sweep goes from 0 to 100 (key it to play it). Order says which
// letter goes first: first to last, last to first, from the middle out, from the edges in, or shuffled. Softness is
// how many letters are on their way at once. A Wave keeps them bobbing, one after the other, as long as it is on.
const Letters = (() => {
  const KEYS = ['ltSweep', 'ltSoft', 'ltOrder', 'ltX', 'ltY', 'ltScale', 'ltTurn', 'ltFade', 'ltWave', 'ltWaveLen', 'ltWaveSpeed'];
  const DEFAULTS = { ltSweep: 100, ltSoft: 30, ltOrder: 'first', ltX: 0, ltY: 0, ltScale: 100, ltTurn: 0, ltFade: 100, ltWave: 0, ltWaveLen: 6, ltWaveSpeed: 1 };
  const LABEL = { ltSweep: 'Sweep %', ltSoft: 'Softness %', ltOrder: 'Order', ltX: 'From X', ltY: 'From Y', ltScale: 'From size %', ltTurn: 'From turn °',
    ltFade: 'Fade from %', ltWave: 'Wave px', ltWaveLen: 'Wave letters', ltWaveSpeed: 'Waves a s' };
  const ORDERS = [['first', 'First to last'], ['last', 'Last to first'], ['middle', 'From the middle'], ['edges', 'From the edges'], ['random', 'Shuffled']];
  const moving = o => !!(+o.ltX || +o.ltY || +o.ltTurn || (+o.ltScale ?? 100) !== 100 || (+o.ltFade ?? 100) !== 100);
  // anything to do this frame: letters still on their way, or a wave
  const on = o => !!+o.ltWave || (+o.ltSweep < 100 && moving(o));
  // how far a letter can be from its place, for the part of the canvas the layer can reach
  const pad = o => on(o) ? Math.abs(+o.ltX || 0) + Math.abs(+o.ltY || 0) + Math.abs(+o.ltWave || 0) + Math.max(0, (+o.ltScale || 100) / 100 - 1) * (+o.size || 40) + (+o.ltTurn ? (+o.size || 40) : 0) : 0;
  // where each letter comes in the order, 0 to 1
  function places(n, order, seed) {
    const f = Array.from({ length: n }, (_, i) => n > 1 ? i / (n - 1) : 0);
    if (order === 'last') return f.map(v => 1 - v);
    if (order === 'middle' || order === 'edges') { const m = (n - 1) / 2 || 1; return f.map((_, i) => { const d = Math.abs(i - (n - 1) / 2) / m; return order === 'middle' ? d : 1 - d; }); }
    if (order === 'random') {
      let s = (Math.abs(seed | 0) || 1) * 9301 + 49297; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
      const idx = f.map((_, i) => i); for (let i = n - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; }
      const out = new Array(n); idx.forEach((k, rank) => { out[k] = n > 1 ? rank / (n - 1) : 0; }); return out;
    }
    return f;
  }
  // a line's pen positions, letter by letter, measured with what comes before (so pairs keep their kerning)
  const PRE = new Map();
  function prefixes(c, line) {
    const key = c.font + '|' + (c.letterSpacing || '') + '|' + line; let p = PRE.get(key); if (p) return p;
    const chars = [...line]; p = []; let s = '';
    for (const ch of chars) { const x = c.measureText(s).width; s += ch; p.push([ch, x, c.measureText(s).width - x]); }
    PRE.set(key, p); if (PRE.size > 400) PRE.delete(PRE.keys().next().value); return p;
  }
  // the lines (as shown, against the full ones for where they sit), each letter in its own place this frame
  function draw(c, o, t, shown, full, widest, y0, lh, LI = null, xs = [], ys = null) {
    const ind = LI ? LI.indent : 0;
    const all = full.map(l => [...l]), n = all.reduce((a, l) => a + l.filter(ch => ch.trim()).length, 0);
    const at = places(n, o.ltOrder, o.seed), u = Math.max(0, Math.min(100, +o.ltSweep)) / 100, w = Math.max(.01, Math.min(1, (+o.ltSoft || 0) / 100));
    const base = c.globalAlpha, strokeOn = o.strokeWidth > 0, wave = +o.ltWave || 0, wl = Math.max(.5, +o.ltWaveLen || 6), ws = +o.ltWaveSpeed || 0;
    let k = 0; const soft = o.align === 'justify' ? softEnds(o) : null;
    // styled words (marks.js): each letter in its stretch's font and colour
    const mk = typeof Marks !== 'undefined' && Marks.on(o) ? Marks.starts(full) : null, font0 = c.font, fill0 = c.fillStyle;
    shown.forEach((ln, i) => {
      // a line with tabs has its words at its tab stops (tabs.js)
      const tb = typeof Tabs !== 'undefined' && Tabs.on(o, full[i] || ''), W = s => tb ? Tabs.width(c, o, s, mk ? mk[i] : 0) : mk ? Marks.width(c, o, s, mk[i]) : c.measureText(s).width;
      const fw = W(full[i] || ''), x = (ys?.cx?.[i] || 0) + (o.align === 'left' || o.align === 'justify' ? -widest / 2 + ind : o.align === 'right' ? widest / 2 - fw : ind / 2 - W(ln) / 2), y = ys ? ys[i] : y0 + i * lh; xs[i] = x;
      const P = tb ? Tabs.prefixes(c, o, full[i] || '', mk ? mk[i] : 0) : mk ? Marks.prefixes(c, o, full[i] || '', mk[i]) : prefixes(c, full[i] || ''), m = [...ln].length, g = soft ? justGap(c, o, full[i] || '', i, (ys?.lw?.[i] ?? widest) - ind, soft, fw) : 0;
      // letters of this line that are not shown yet still count, so the order holds while a typewriter reveals them
      let gaps = 0;
      for (let j = 0; j < P.length; j++) {
        const [ch, px0, cw, font, st] = P[j], px = px0 + g * gaps; if (ch === ' ') gaps++;
        // a highlighted space between highlighted words keeps the highlight going
        if (!ch.trim()) { if (st?.highlight && j < m && P[j + 1]?.[4]?.highlight) { c.globalAlpha = base; Marks.hl(c, o, st, x + px - .5, y, cw + g + 1); } continue; }
        const idx = k++; if (j >= m) continue;
        const q = Math.max(0, Math.min(1, (u * (1 + w) - at[idx]) / w)), r = moving(o) ? Math.pow(1 - q, 3) : 0;
        const a = Math.max(0, Math.min(1, 1 + ((+o.ltFade ?? 100) / 100 - 1) * r)); if (a <= 0) continue;
        const sc = 1 + ((+o.ltScale ?? 100) / 100 - 1) * r, dy = (+o.ltY || 0) * r + (wave ? wave * Math.sin(2 * Math.PI * (t * ws - idx / wl)) : 0);
        const lm = mk ? Marks.lineScale(o, full[i] || '', mk[i]) : 1, lift = st || lm !== 1 ? (c.font = font0, st ? Marks.rise(c, o, st, lm) : (lm - 1) * Marks.baseOf(c, font0)) : 0;
        c.save(); c.translate(x + px + cw / 2 + (+o.ltX || 0) * r, y + dy + lift); if (r && +o.ltTurn) c.rotate((+o.ltTurn) * r * Math.PI / 180); if (sc !== 1) c.scale(sc, sc);
        c.globalAlpha = base * a; if (st?.highlight) Marks.hl(c, o, st, -cw / 2 - .5, -lift, cw + 1);
        if (font) { c.font = font; c.fillStyle = st?.fill ? resolveColor(st.fill) : fill0; }
        // a picture in the words (marks.js) comes in as a letter does
        if (st?.pic && ch === Marks.PIC) { Marks.picDraw(c, o, st, ch, -cw / 2, Marks.baseOf(c, c.font)); c.restore(); continue; }
        if (strokeOn) c.strokeText(ch, -cw / 2, 0); c.fillText(ch, -cw / 2, 0); if (st) Marks.deco(c, o, st, -cw / 2, 0, cw); c.restore();
      }
    });
    // a list's marks stand where they are (lists.js)
    if (LI) { c.font = font0; c.fillStyle = fill0; c.globalAlpha = base; Lists.drawMarks(c, o, LI, xs, y0, lh, shown, ys); }
  }
  return { KEYS, DEFAULTS, LABEL, ORDERS, on, pad, draw };
})();
