// Sticky notes, as a whiteboard has them, for brainstorms, retros and plans: Y (or Sticky note in the palette) puts a
// square note in the middle of the view, or next to the one picked, in a soft colour with a little shadow, and opens
// its words to type. The words wrap inside it and get smaller as there are more of them, so a long thought still
// fits. Right-click a note for its colour (yellow, pink, green, blue, purple, orange), or Sort notes by colour to lay
// all the picked notes out in a column for each colour. A note is a frame with words in it, so it moves, groups,
// joins with a connector and grows into a mind map with Tab like anything else. Agents use sticky_note.
const Sticky = (() => {
  const COLOURS = [['yellow', 'Yellow', '#fff1a6'], ['pink', 'Pink', '#ffd0dc'], ['green', 'Green', '#c9f2cf'], ['blue', 'Blue', '#cfe3ff'], ['purple', 'Purple', '#e4d6ff'], ['orange', 'Orange', '#ffd9b3']];
  const SIZE = 240, PAD = 22, BIG = 30, SMALL = 11;
  const isNote = L => !!L?.sticky && L.type === 'group';
  const wordsOf = F => S.layers.find(l => l.parent === F.id && l.type === 'text');
  // the biggest size, from BIG down, at which the words fit the note
  function fit(F) {
    const T = wordsOf(F); if (!T) return; const w = Math.abs(F.p.w) - PAD * 2, h = Math.abs(F.p.h) - PAD * 2; T.p.wrapW = Math.max(20, w);
    let lo = SMALL, hi = BIG;
    const fits = s => { const o = { ...state(T, time), size: s, wrapW: w }; setFont(ctx, o); const ls = caseText(o).split('\n'); return lineYs(o, ls).h <= h && Math.max(0, ...lineWidths(ctx, o, ls)) <= w + 1; };
    if (fits(hi)) lo = hi; else for (let i = 0; i < 12 && hi - lo > .5; i++) { const m = (lo + hi) / 2; if (fits(m)) lo = m; else hi = m; }
    const s = Math.round(lo * 2) / 2; if (T.p.size !== s) T.p.size = s;
    // the words kept in the middle of the note
    if (!T.keys.x?.length && !T.keys.y?.length) { T.p.x = F.p.x; T.p.y = F.p.y; }
  }
  const commit0 = window.commit;
  window.commit = function (...a) { try { for (const F of S.layers) if (isNote(F)) fit(F); } catch (e) { console.warn('sticky notes', e); } return commit0.apply(this, a); };

  function make(o = {}) {
    const col = COLOURS.find(c => c[0] === (o.colour || 'yellow')) || COLOURS[0], near = o.near ? S.layers.find(l => l.id === o.near) : null;
    let x = o.x, y = o.y;
    if (x == null || y == null) { if (near) { const b = canvasBox(near, time); x = b.x + b.ex + SIZE / 2 + 24; y = b.y; } else { x = S.w / 2; y = S.h / 2; } }
    const n = S.layers.filter(isNote).length + 1;
    const F = makeLayer('group', { x, y, w: SIZE, h: SIZE, ax: x, ay: y, w0: SIZE, h0: SIZE, frame: true, clip: true, ffill: col[2], fopacity: 100, fradius: 6, shadow: 14, fstroke: '' }, `Note ${n}`);
    F.sticky = true;
    const T = makeLayer('text', { x, y, text: o.text ?? '', size: BIG, wrapW: SIZE - PAD * 2, align: 'center', fill: '#1f1f1f', weight: 500, font: 'Inter', lineh: 118 }, `Note ${n} words`);
    T.parent = F.id; tidyGroups(); fit(F); commit(); refresh(); return F;
  }
  function recolour(F, c) { const col = COLOURS.find(x => x[0] === c); if (!col) throw new Error(`colour is ${COLOURS.map(x => x[0]).join(', ')}`); F.p.ffill = col[2]; }
  // the picked notes in a column for each colour, in the order of the colours, each column in its notes' old order
  function sortByColour(notes) {
    if (notes.length < 2) throw new Error('Pick two or more notes');
    const b = notes.map(F => canvasBox(F, time)), x0 = Math.min(...b.map(q => q.x - q.ex)), y0 = Math.min(...b.map(q => q.y - q.ey)), gap = 24;
    const cols = COLOURS.map(c => notes.filter(F => String(F.p.ffill).toLowerCase() === c[2])).filter(c => c.length);
    const other = notes.filter(F => !COLOURS.some(c => String(F.p.ffill).toLowerCase() === c[2])); if (other.length) cols.push(other);
    let x = x0;
    for (const col of cols) { col.sort((a, c) => canvasBox(a, time).y - canvasBox(c, time).y || canvasBox(a, time).x - canvasBox(c, time).x); let y = y0, wmax = 0;
      for (const F of col) { const w = Math.abs(F.p.w), h = Math.abs(F.p.h), dx = x + w / 2 - F.p.x, dy = y + h / 2 - F.p.y; for (const k of ['x', 'y']) delete F.keys[k];
        F.p.x += dx; F.p.y += dy; F.p.ax = (F.p.ax ?? 0) + dx; F.p.ay = (F.p.ay ?? 0) + dy;
        for (const K of S.layers.filter(l => l.parent === F.id)) { K.p.x += dx; K.p.y += dy; } y += h + gap; wmax = Math.max(wmax, w); }
      x += wmax + gap; }
    commit(); refresh(); return cols.length;
  }

  const c = { group: 'Add', label: 'Sticky note', keys: ['y'], run: () => { const L = cur(); const F = make({ near: isNote(L) ? L.id : null }); setSelection([F.id]); refresh(); const T = wordsOf(F); if (T && typeof editText === 'function') editText(T); } };
  COMMANDS.push(c); if (typeof BINDINGS !== 'undefined' && !BINDINGS.has('y')) BINDINGS.set('y', c);
  (window.LAYER_MENU ||= []).push(L => {
    const F = isNote(L) ? L : L?.parent != null && isNote(S.layers.find(x => x.id === L.parent)) ? S.layers.find(x => x.id === L.parent) : null; if (!F) return [];
    const notes = selLayers().filter(isNote);
    return [{ label: 'Note colour', sub: COLOURS.map(([v, l, hex]) => ({ label: l, check: String(F.p.ffill).toLowerCase() === hex, act: () => { for (const N of notes.length ? notes : [F]) recolour(N, v); commit(); refresh(); } })) },
      ...(notes.length > 1 ? [{ label: 'Sort notes by colour', act: () => { try { const n = sortByColour(notes); status(`Sorted into ${n} column${n === 1 ? '' : 's'} by colour`); } catch (e) { status(e.message); } } }] : [])];
  });
  LIVE.ops.sticky_note = async a => {
    if (a?.sort) { const notes = (a.notes?.length ? a.notes.map(q => S.layers.find(l => (String(l.id) === String(q) || l.name === q) && isNote(l))) : S.layers.filter(isNote)).filter(Boolean); const n = sortByColour(notes); return { ok: true, columns: n, message: `sorted ${notes.length} notes into ${n} columns by colour` }; }
    if (a?.colour != null && !COLOURS.some(c2 => c2[0] === a.colour)) throw new Error(`colour is ${COLOURS.map(x => x[0]).join(', ')}`);
    if (a?.note != null) { const F = S.layers.find(l => (String(l.id) === String(a.note) || l.name === a.note) && isNote(l)); if (!F) throw new Error(`No note ${JSON.stringify(a.note)}`);
      if (a.colour) recolour(F, a.colour); if (a.text != null) wordsOf(F).p.text = String(a.text); commit(); refresh(); return { ok: true, note: F.id, size: wordsOf(F).p.size }; }
    const near = a?.near != null ? S.layers.find(l => String(l.id) === String(a.near) || l.name === a.near) : null;
    const F = make({ text: a?.text ?? '', colour: a?.colour, x: a?.x, y: a?.y, near: near?.id });
    return { ok: true, note: F.id, name: F.name, words_size: wordsOf(F).p.size, message: `${F.name} added` };
  };
  return { make, fit, recolour, sortByColour, COLOURS, isNote };
})();
