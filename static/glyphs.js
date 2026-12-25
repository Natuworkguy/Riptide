// Glyphs: special characters put in from a grid, as a type app's glyphs panel. The \u03a9 button over the edit box
// opens sets of them (punctuation and quotes, money, symbols, arrows, maths, fractions and numbers, letters with
// accents, Greek, shapes, box lines) drawn in the text's own font, any the font does not have shown faint (they come
// from another font), and the ones used last at the top; a click puts one in at the caret and the grid stays open for the next. Glyphs, in the
// palette, opens the picked text with the grid open.
const Glyphs = (() => {
  const SETS = [
    ['Punctuation', '‘’“”‚„‹›«»…–\u2014‐·•′″§¶†‡¡¿⁂'],
    ['Money', '¢£¤¥€₹₽₩₪₫₱₺₿'],
    ['Symbols', '©®™℠°℃℉№℗℮♀♂✓✗★☆♥♦♣♠♪♫☀☁☂☎✉✂✈⌘⌥⇧⌫⏎'],
    ['Arrows', '←↑→↓↔↕↖↗↘↙⇐⇑⇒⇓⇔➔➜➝➞➤↩↪↺↻'],
    ['Maths', '±×÷≈≠≤≥∞√∑∏∫∂∆∇∈∉∩∪⊂⊃∧∨¬∀∃∅‰‱µπ'],
    ['Numbers', '½⅓⅔¼¾⅛⅜⅝⅞⁰¹²³⁴⁵⁶⁷⁸⁹₀₁₂₃₄₅₆₇₈₉ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩ①②③④⑤⑥⑦⑧⑨⑩'],
    ['Accents', 'ÀÁÂÃÄÅÆÇÈÉÊËÌÍÎÏÐÑÒÓÔÕÖØÙÚÛÜÝÞßàáâãäåæçèéêëìíîïðñòóôõöøùúûüýþÿŁłŒœŠšŽžŸ'],
    ['Greek', 'ΑΒΓΔΕΖΗΘΙΚΛΜΝΞΟΠΡΣΤΥΦΧΨΩαβγδεζηθικλμνξοπρςστυφχψω'],
    ['Shapes', '■□▪▫▲△▶▷▼▽◀◁◆◇○●◎◐◑◯▬▮'],
    ['Lines', '─│┌┐└┘├┤┬┴┼═║╔╗╚╝╠╣╦╩╬'],
  ];
  const KEY = 'riptide.glyphs.recent';
  const recent = () => { try { return JSON.parse(localStorage.getItem(KEY) || '[]').filter(c => typeof c === 'string' && c.length <= 2).slice(0, 18); } catch { return []; } };
  const remember = ch => { try { localStorage.setItem(KEY, JSON.stringify([ch, ...recent().filter(c => c !== ch)].slice(0, 18))); } catch { /* private window */ } };
  // a font has a character when it draws it at the same width whatever falls back behind it
  const MZ = document.createElement('canvas').getContext('2d'), HAS = new Map();
  function has(o, ch) {
    const fam = String(o.font || 'Inter'), key = fam + '|' + (o.weight || 400) + '|' + ch; let v = HAS.get(key); if (v != null) return v;
    const w = f => { MZ.font = `${o.weight || 400} 40px "${fam}", ${f}`; return MZ.measureText(ch).width; };
    v = Math.abs(w('monospace') - w('serif')) < .01 && Math.abs(w('monospace') - w('cursive')) < .01; HAS.set(key, v); return v;
  }
  let openNext = false;
  // ----- the \u03a9 button over the edit box, and its grid -----
  function barItem(L, ta) {
    const o = state(L, time), wrap = document.createElement('span'); wrap.className = 'textbar-fields textbar-glyphs';
    wrap.innerHTML = `<button type="button" data-g="open" title="Glyphs: special characters">\u03a9</button><div class="glyph-pop" hidden><div class="glyph-tabs"></div><div class="glyph-grid"></div></div>`;
    const pop = wrap.querySelector('.glyph-pop'), tabs = wrap.querySelector('.glyph-tabs'), grid = wrap.querySelector('.glyph-grid'); let at = recent().length ? 'Recent' : SETS[0][0];
    const font = `${o.italic ? 'italic ' : ''}${o.weight || 400} 18px "${esc(o.font || 'Inter')}", sans-serif`;
    function paint() {
      const names = [...(recent().length ? ['Recent'] : []), ...SETS.map(s => s[0])];
      tabs.innerHTML = names.map(n => `<button type="button" data-tab="${n}" class="${n === at ? 'on' : ''}">${n}</button>`).join('');
      const chars = at === 'Recent' ? recent() : [...(SETS.find(s => s[0] === at)?.[1] || '')];
      const fam = esc(o.font || 'Inter'), code = ch => 'U+' + ch.codePointAt(0).toString(16).toUpperCase().padStart(4, '0');
      grid.innerHTML = chars.map(ch => { const in_ = has(o, ch); return `<button type="button" data-ch="${esc(ch)}" class="${in_ ? '' : 'miss'}" style="font:${font}" title="${code(ch)}${in_ ? '' : `: not in ${fam}, drawn in another font`}">${esc(ch)}</button>`; }).join('');
    }
    wrap.addEventListener('mousedown', e => { if (e.target.closest('button')) e.preventDefault(); });
    wrap.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; e.stopPropagation();
      if (b.dataset.g === 'open') { pop.hidden = !pop.hidden; if (!pop.hidden) paint(); return; }
      if (b.dataset.tab) { at = b.dataset.tab; paint(); return; }
      if (b.dataset.ch != null) { const ch = b.dataset.ch, a = Math.min(ta.selectionStart, ta.selectionEnd), z = Math.max(ta.selectionStart, ta.selectionEnd);
        ta.setRangeText(ch, a, z, 'end'); ta.dispatchEvent(new Event('input')); ta.focus(); remember(ch); if (at === 'Recent') paint(); } });
    if (openNext) { openNext = false; pop.hidden = false; paint(); }
    return wrap;
  }
  (window.TEXT_BAR_ITEMS ||= []).push(barItem);
  if (typeof COMMANDS !== 'undefined') COMMANDS.push({ group: 'Layer', label: 'Glyphs (special characters in the picked text)', keys: [], run: () => { const L = cur(); if (L?.type !== 'text') return status('Pick a text layer'); openNext = true; editText(L); } });
  document.head.append(Object.assign(document.createElement('style'), { textContent: `.glyph-pop{position:absolute;top:calc(100% + 8px);right:0;z-index:42;display:grid;gap:10px;width:356px;padding:10px;background:var(--panel);border:1px solid var(--line);border-radius:var(--r);box-shadow:0 6px 18px rgba(0,0,0,.35)}
    .glyph-pop[hidden]{display:none}.glyph-tabs{display:flex;flex-wrap:wrap;gap:6px}.glyph-tabs button.on{border-color:var(--accent)}
    .glyph-grid{display:grid;grid-template-columns:repeat(8,36px);gap:6px;max-height:240px;overflow:auto}.glyph-grid button{width:36px;height:36px;padding:0}.glyph-grid button.miss{opacity:.4}` }));
  return { SETS, has, recent };
})();
