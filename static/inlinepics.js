// Pictures in the words: a picture of the project's media set right into a text layer's line, as a letter is, so it
// moves with the words round it as they wrap and as words are typed before it (an icon before a heading, a logo in a
// sentence, a flag beside a name). While editing a text layer, the picture button in the bar puts one at the cursor:
// a picture from Media or from a file. It stands on the line's baseline, a little taller than a capital; select it
// and press A+ or A− to make it bigger or smaller (a bigger one makes its line taller). Plain leaves it in; delete it
// as a letter. It shows in the editor, in pictures and video, in SVG and on web pages. Agents use
// picture_in_text.
const InlinePics = (() => {
  const isPic = a => a && a.src && (!a.kind || a.kind === 'image');
  // put picture ID into text layer L before letter AT (size: its stretch's size in px, for a bigger or smaller one)
  function insert(L, at, id, size) {
    if (L.type !== 'text') throw new Error(`"${L.name}" is not a text layer`);
    if (!isPic(S.assets?.[id])) throw new Error('That is not a picture in Media');
    const t = String(L.p.text), i = Math.max(0, Math.min(t.length, at)), now = t.slice(0, i) + Marks.PIC + t.slice(i);
    if (L.p.marks?.length) L.p.marks = Marks.shift(L.p.marks, t, now);
    L.p.text = now; Marks.apply(L, i, i + 1, 'pic', id, null);
    if (size != null) Marks.apply(L, i, i + 1, 'size', Math.max(4, Math.min(2000, +size)), +L.p.size);
    return i;
  }
  // the pictures in a text layer: where each is, which picture, how big
  const listOf = L => { const t = String(L.p.text), per = Marks.letters(L.p.marks, t.length), out = [];
    for (let i = 0; i < t.length; i++) if (t[i] === Marks.PIC && per[i]?.pic) { const st = per[i], sz = Marks.picSize(L.p, st); out.push({ at: i, picture: S.assets?.[st.pic]?.name || st.pic, asset: st.pic, width: Math.round(sz.w), height: Math.round(sz.h) }); }
    return out; };

  // ----- the bar's button -----
  const ICON = '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><rect x="2" y="3" width="12" height="10" rx="1.5"/><circle cx="6" cy="6.5" r="1.2"/><path d="M2.5 12l3.5-3.5 2.5 2.5 2-2 3 3"/></svg>';
  function barItem(L, ta, changed) {
    const b = document.createElement('button'); b.type = 'button'; b.innerHTML = ICON; b.title = 'A picture in the words, at the cursor';
    b.addEventListener('mousedown', e => e.preventDefault());
    b.addEventListener('click', e => { e.stopPropagation(); const z = Math.max(ta.selectionStart, ta.selectionEnd);
      const put = id => { ta.focus(); ta.setRangeText(Marks.PIC, z, z, 'end'); ta.dispatchEvent(new Event('input'));
        if (String(L.p.text)[z] === Marks.PIC) Marks.apply(L, z, z + 1, 'pic', id, null);
        commit(); changed?.(); refresh(); status(`Put ${S.assets[id]?.name || 'the picture'} in the words`); };
      const fromFile = () => { const f = document.createElement('input'); f.type = 'file'; f.accept = 'image/*';
        f.onchange = async () => { const file = f.files?.[0]; if (!file) return; const [id] = await addAssets([file]) || []; if (id && isPic(S.assets[id])) put(id); }; f.click(); };
      const pics = Object.entries(S.assets || {}).filter(([, a]) => isPic(a));
      if (!pics.length) return fromFile();
      const esc = s => String(s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
      UI.menu(b, [...pics.slice(-12).reverse().map(([id, a]) => ({ value: id, label: esc(a.name || 'Picture'), group: 'From Media' })), { value: '__file', label: 'From a file…', group: 'Other' }], null,
        v => v === '__file' ? fromFile() : put(v), it => it.value === '__file' ? '' : `<img class="ipic-thumb" src="${S.assets[it.value].src}" alt="">`);
    });
    return b;
  }
  (window.TEXT_BAR_ITEMS ||= []).push(barItem);

  document.addEventListener('DOMContentLoaded', () => {
    const find = a => { const L = S.layers.find(l => l.id === +a.layer) || S.layers.find(l => l.name === a.layer); if (!L) throw new Error(`No layer ${JSON.stringify(a.layer)}`); return L; };
    LIVE.ops.picture_in_text = async a => {
      const L = find(a); if (L.type !== 'text') throw new Error(`"${L.name}" is not a text layer`);
      if (L.keys?.text?.length) throw new Error(`"${L.name}" has keyed text; pictures go in text that is not keyed`);
      if (a.list) return { layer: L.id, pictures: listOf(L) };
      if (a.remove != null) { const p = listOf(L).find(q => q.at === +a.remove); if (!p) throw new Error(`No picture at letter ${a.remove}; the pictures are at ${listOf(L).map(q => q.at).join(', ') || 'none'}`);
        const t = String(L.p.text), now = t.slice(0, p.at) + t.slice(p.at + 1); L.p.marks = Marks.shift(L.p.marks, t, now); if (!L.p.marks?.length) delete L.p.marks; L.p.text = now; commit(); refresh(); return { ok: true, pictures: listOf(L) }; }
      // which picture: one in Media by name or id, or a new one from the file sent
      let id = null;
      if (a.src) { const blob = await (await fetch(a.src)).blob(); [id] = await addAssets([new File([blob], a.name || 'Picture.png', { type: blob.type || 'image/png' })]) || []; }
      else if (a.picture != null) { const hit = Object.entries(S.assets || {}).filter(([k, v]) => isPic(v) && (k === a.picture || v.name === a.picture || v.name?.replace(/\.[^.]+$/, '') === a.picture)); id = hit.at(-1)?.[0]; }
      if (!id) throw new Error('picture: a picture in Media (its name), or path: a picture file');
      // where: before letter AT, or after the words AFTER (or before BEFORE), else at the end
      const t = String(L.p.text); let at = t.length;
      if (a.at != null) at = +a.at;
      else if (a.after != null || a.before != null) { const w = String(a.after ?? a.before), k = t.indexOf(w); if (k < 0) throw new Error(`"${w}" is not in "${L.name}"`); at = a.after != null ? k + w.length : k; }
      // a space between the picture and the words it is put beside, as between two words
      const put = (k, str) => { const was = String(L.p.text), now = was.slice(0, k) + str + was.slice(k); if (L.p.marks?.length) L.p.marks = Marks.shift(L.p.marks, was, now); L.p.text = now; };
      const pre = a.space !== false && a.after != null && at > 0 && !/\s/.test(t[at - 1]) ? ' ' : '', post = a.space !== false && a.before != null && at < t.length && !/\s/.test(t[at]) ? ' ' : '';
      if (post) put(at, post); if (pre) put(at, pre);
      const i = insert(L, at + pre.length, id, a.size);
      WRAPS.clear(); commit(); refresh();
      return { ok: true, message: `Put ${S.assets[id]?.name || 'the picture'} in "${L.name}"`, at: i, pictures: listOf(L) };
    };
  });
  return { insert, listOf, isPic };
})();
