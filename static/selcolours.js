// ---------- Selection colours: every colour the picked layers use, changed everywhere at once ----------
// With several layers picked, or one group or frame, the panel lists each colour they draw with (fills, gradient
// stops, lines, frame fills and borders, styled words and highlights, layer styles, and any other colour that was set
// and shows), what is inside picked groups and frames too, with how many times each is used. Change a swatch and that
// colour changes everywhere it is used in the pick, keyframes included, as one undo step; see-through colours keep
// how see-through they are. Colours that come from a colour mode's constants are left to the colour modes. Agents use
// selection_colours and replace_colour.
const SelColours = (() => {
  const VECTOR = new Set(['rect', 'ellipse', 'polygon', 'star', 'blob', 'path', 'arc', 'wave', 'text', 'speedlines', 'particles', 'chart', 'soundviz']);
  // a colour as #rrggbb, or #rrggbbaa when it is see-through; null for none, a constant or anything else
  function norm(v) {
    if (typeof v !== 'string' || isVar(v)) return null; let s = v.trim().toLowerCase(); if (!/^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.test(s)) return null;
    if (s.length <= 5) s = '#' + [...s.slice(1)].map(ch => ch + ch).join('');
    if (s.length === 9 && s.endsWith('ff')) s = s.slice(0, 7);
    if (s.length === 9 && s.endsWith('00')) return null;
    return s;
  }
  // the picked layers and everything inside picked groups and frames
  function targets(list) {
    const out = new Set(list), kids = id => S.layers.filter(L => L.parent === id);
    const walk = L => { for (const k of kids(L.id)) if (!out.has(k)) { out.add(k); walk(k); } };
    for (const L of list) if (L.type === 'group') walk(L);
    return [...out];
  }
  // which of a layer's colour settings draw
  function shows(L, k, o) {
    const has = PROPS[L.type]?.includes(k); if (!has) return false;
    if (k === 'fill') return VECTOR.has(L.type) && (L.type !== 'path' || !!o.pfill);
    if (k === 'fill2' || MIDS.includes(k)) return VECTOR.has(L.type) && (o.grad || 'none') !== 'none' && o.grad !== 'mesh';
    if (k === 'stroke') return +o.strokeWidth > 0;
    if (k === 'stroke2') return +o.strokeWidth > 0 && !!o.sgrad && o.sgrad !== 'none';
    if (k === 'ffill') return !!o.frame && (o.fopacity ?? 100) > 0;
    if (k === 'fstroke') return !!o.frame;
    if (k === 'wordFill') return !!o.words;
    if (Styles.SUB[k]) return +o[Styles.SUB[k]] > 0 || !!L.keys[Styles.SUB[k]]?.length;
    if (window.PROP_SHOW?.[k] && !window.PROP_SHOW[k](L, o)) return false;
    return JSON.stringify(L.p[k]) !== JSON.stringify(DEFAULTS[k]) || !!L.keys[k]?.length;
  }
  // every use of every colour: [{ c, uses: [{ L, k, i?, m? }] }], the most used first
  function collect(list) {
    const by = new Map(), add = (c, u) => { if (!c) return; if (!by.has(c)) by.set(c, { c, uses: [] }); by.get(c).uses.push(u); };
    for (const L of targets(list)) { const o = L.p;
      for (const k of COLORS) { if (!shows(L, k, o)) continue;
        if (L.keys[k]?.length) L.keys[k].forEach((kf, i) => add(norm(kf.v), { L, k, i })); else add(norm(o[k]), { L, k }); }
      if (L.type === 'text' && Array.isArray(o.marks)) o.marks.forEach((m, i) => { add(norm(m.fill), { L, m: i, f: 'fill' }); add(norm(m.highlight), { L, m: i, f: 'highlight' }); });
    }
    return [...by.values()].sort((a, b) => b.uses.length - a.uses.length || a.c.localeCompare(b.c));
  }
  // a new colour for one use, keeping how see-through the old one was
  const withAlpha = (to, from) => { const t = norm(to) || to; return from && from.length === 9 && t.length === 7 ? t + from.slice(7) : t; };
  function set(entry, to) {
    for (const u of entry.uses) {
      if (u.m != null) { const m = u.L.p.marks?.[u.m]; if (m) m[u.f] = withAlpha(to, norm(m[u.f])); }
      else if (u.i != null) { const kf = u.L.keys[u.k]?.[u.i]; if (kf) kf.v = withAlpha(to, norm(kf.v)); }
      else u.L.p[u.k] = withAlpha(to, norm(u.L.p[u.k]));
    }
    entry.c = withAlpha(to, entry.c);
  }

  // ----- the panel section -----
  let shown = [];
  const pct = c => c.length === 9 ? `${Math.round(parseInt(c.slice(7), 16) / 2.55)}%` : '';
  function html(list) {
    shown = collect(list); if (!shown.length) return '';
    const rows = shown.slice(0, 24).map((e, i) => `<div class="row scrow"><input type="color" value="${e.c.slice(0, 7)}" data-sc="${i}" title="Change this colour everywhere it is used in the pick"><span class="schex">${e.c.slice(0, 7).toUpperCase()}${pct(e.c) ? ` <span class="scdim">${pct(e.c)}</span>` : ''}</span><span class="scn" title="Times it is used">${e.uses.length}</span></div>`).join('');
    return `<div class="sec"><div class="sech">Selection colours</div><div class="sclist wide">${rows}</div>${shown.length > 24 ? `<p class="note">And ${shown.length - 24} more</p>` : ''}</div>`;
  }
  (window.MULTI_PANEL ||= []).push(SL => html(SL));
  GROUPS.push(['Selection colours', ['selColours']]); PROPS.group.push('selColours'); LABEL.selColours = 'Selection colours';
  (window.GROUP_SHOW ||= {})['Selection colours'] = L => L.type === 'group' && collect([L]).length > 0;
  (window.PANEL_HTML ||= {}).selColours = L => html([L]).replace(/^<div class="sec"><div class="sech">Selection colours<\/div>/, '').replace(/<\/div>$/, '');
  document.head.append(Object.assign(document.createElement('style'), { textContent: `.sclist{display:flex;flex-direction:column;gap:6px;padding:2px 0 4px}.scrow{display:flex;align-items:center;gap:10px;padding:0 8px}
    .scrow input[type=color]{width:28px;height:22px;padding:0;border:1px solid var(--line);border-radius:5px;background:var(--panel-2);cursor:pointer}.schex{font:12px/1 var(--mono);color:var(--text)}
    .scdim{color:var(--dim)}.scn{margin-left:auto;font-size:11px;color:var(--dim);min-width:18px;text-align:right}` }));
  const props = document.getElementById('props');
  props?.addEventListener('input', e => { const t = e.target.closest?.('[data-sc]'); if (!t) return; const en = shown[+t.dataset.sc]; if (!en) return; set(en, t.value); const hx = t.parentElement.querySelector('.schex'); if (hx) hx.firstChild.textContent = t.value.toUpperCase() + (pct(en.c) ? ' ' : ''); render(); });
  props?.addEventListener('change', e => { if (!e.target.closest?.('[data-sc]')) return; commit(); refresh(); });

  // ----- for agents -----
  document.addEventListener('DOMContentLoaded', () => {
    const pick = a => { const find = v => S.layers.find(l => l.id === +v) || S.layers.find(l => l.name === v);
      const ls = (a.layers || []).map(v => { const L = find(v); if (!L) throw new Error(`No layer ${JSON.stringify(v)}`); return L; });
      const out = ls.length ? ls : selLayers(); if (!out.length) throw new Error('Pick layers, or name them in layers'); return out; };
    Object.assign(LIVE.ops, {
      selection_colours: a => ({ ok: true, colours: collect(pick(a || {})).map(e => ({ colour: e.c, uses: e.uses.length, layers: [...new Set(e.uses.map(u => u.L.name))] })) }),
      replace_colour: a => { const from = norm(a.from), to = norm(a.to); if (!from) throw new Error('from must be a colour such as #e0301e'); if (!to) throw new Error('to must be a colour such as #1e6fe0');
        const all = collect(pick(a)), hits = all.filter(e => e.c === from || (a.any_alpha !== false && e.c.slice(0, 7) === from.slice(0, 7)));
        if (!hits.length) throw new Error(`${from} is not used in ${a.layers?.length ? 'those layers' : 'the picked layers'}; they use ${all.slice(0, 8).map(e => e.c).join(', ') || 'no colours'}`);
        let n = 0; for (const e of hits) { n += e.uses.length; set(e, to); } commit(); refresh(); return { ok: true, replaced: n, colour: to }; },
    });
  });
  return { norm, collect, set, html };
})();
