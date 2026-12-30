// Colour decisions (ASC CDL): the standard few numbers a colourist's grade travels in between programs and from set
// to post: Slope, Offset and Power for red, green and blue, and Saturation, applied the standard way (each colour
// times its slope, plus its offset, kept at 0 and over, raised to its power; then saturation round the colour's
// light by the TV weights). It runs first in a layer's grade, before the white balance, wheels and curves, as the
// primary grade does. A layer's CDL section takes the numbers, and .cc, .ccc and .cdl files in and out (the first
// correction of a collection, or the one named). Keyable, and saved into a look's .cube. Agents use colour_decision.
const CDL = (() => {
  const CH = ['R', 'G', 'B'];
  const KEYS = ['cdl', ...CH.map(c => 'cdlS' + c), ...CH.map(c => 'cdlO' + c), ...CH.map(c => 'cdlP' + c), 'cdlSat'];
  const NUM = KEYS.slice(1);
  Object.assign(DEFAULTS, { cdl: false, cdlSR: 1, cdlSG: 1, cdlSB: 1, cdlOR: 0, cdlOG: 0, cdlOB: 0, cdlPR: 1, cdlPG: 1, cdlPB: 1, cdlSat: 1 });
  Object.assign(LABEL, { cdl: 'Colour decision', cdlSR: 'Slope red', cdlSG: 'Slope green', cdlSB: 'Slope blue', cdlOR: 'Offset red', cdlOG: 'Offset green', cdlOB: 'Offset blue',
    cdlPR: 'Power red', cdlPG: 'Power green', cdlPB: 'Power blue', cdlSat: 'Saturation' });
  if (typeof STEP !== 'undefined') for (const k of NUM) STEP[k] = .005;
  (window.FLAGS ||= new Set()).add('cdl');
  ANIM.push(...NUM);
  // on every layer that can be graded, in its own section after the grade
  for (const list of Object.values(PROPS)) if (list.includes('expo') && !list.includes('cdl')) list.push(...KEYS, 'cdlFile');
  const gi = GROUPS.findIndex(g => g[0] === 'Grade'); GROUPS.splice(gi >= 0 ? gi + 1 : GROUPS.length, 0, ['Colour decision', [...KEYS, 'cdlFile']]);
  const SHOW = (window.PROP_SHOW ||= {}); for (const k of [...NUM, 'cdlFile']) SHOW[k] = (L, o) => !!o.cdl || k === 'cdlFile';

  const num = (v, d) => Number.isFinite(+v) ? +v : d;
  const on = o => !!o?.cdl;
  // the three tables (slope, offset, power) and the saturation
  const cache = new Map();
  function tables(o) {
    const key = NUM.map(k => num(o[k], DEFAULTS[k]).toFixed(5)).join(',');
    if (cache.has(key)) return cache.get(key);
    const T = CH.map(c => { const s = num(o['cdlS' + c], 1), off = num(o['cdlO' + c], 0), p = Math.max(1e-4, num(o['cdlP' + c], 1)), t = new Float32Array(256);
      for (let v = 0; v < 256; v++) { const x = Math.max(0, v / 255 * s + off); t[v] = Math.pow(x, p); } return t; });
    const out = { T, sat: num(o.cdlSat, 1) }; if (cache.size > 64) cache.clear(); cache.set(key, out); return out;
  }
  function apply(d, o) {
    const { T: [R, G, B], sat } = tables(o), plain = Math.abs(sat - 1) < 1e-6;
    for (let i = 0; i < d.length; i += 4) {
      if (!d[i + 3]) continue;
      let r = R[d[i]], g = G[d[i + 1]], b = B[d[i + 2]];
      if (!plain) { const l = 0.2126 * r + 0.7152 * g + 0.0722 * b; r = l + sat * (r - l); g = l + sat * (g - l); b = l + sat * (b - l); }
      d[i] = Math.round(Math.min(1, Math.max(0, r)) * 255); d[i + 1] = Math.round(Math.min(1, Math.max(0, g)) * 255); d[i + 2] = Math.round(Math.min(1, Math.max(0, b)) * 255);
    }
  }
  // first in the grade, wherever a grade runs (pictures, exports, a look saved as a .cube)
  const apply0 = Grade.apply, graded0 = Grade.graded;
  Grade.apply = function (d, o, curves, lut) { if (on(o)) apply(d, o); return apply0.call(this, d, o, curves, lut); };
  Grade.graded = function (o, curves) { return on(o) || graded0.call(this, o, curves); };

  // ----- files: .cc (one correction), .ccc (a collection), .cdl (a decision list) -----
  const nums = (el, tag) => { const x = el.getElementsByTagName(tag)[0] || [...el.getElementsByTagName('*')].find(n => n.localName === tag); return x ? String(x.textContent).trim().split(/[\s,]+/).map(Number) : null; };
  function read(text, want = null) {
    const doc = new DOMParser().parseFromString(String(text), 'application/xml'); if (doc.getElementsByTagName('parsererror').length) throw new Error('That file is not a colour decision file');
    const all = [...doc.getElementsByTagName('*')].filter(n => n.localName === 'ColorCorrection');
    if (!all.length) throw new Error('That file holds no colour correction');
    const cc = (want != null && all.find(n => n.getAttribute('id') === String(want))) || all[0];
    const s = nums(cc, 'Slope') || [1, 1, 1], f = nums(cc, 'Offset') || [0, 0, 0], p = nums(cc, 'Power') || [1, 1, 1], sat = nums(cc, 'Saturation') || [1];
    if (![s, f, p].every(a => a.length >= 3 && a.slice(0, 3).every(Number.isFinite)) || !Number.isFinite(sat[0])) throw new Error('Its numbers do not read as slope, offset and power for three colours');
    return { id: cc.getAttribute('id') || '', slope: s.slice(0, 3), offset: f.slice(0, 3), power: p.slice(0, 3), sat: sat[0], ids: all.map(n => n.getAttribute('id') || '') };
  }
  function set(L, c) {
    setProp(L, 'cdl', true);
    CH.forEach((ch, i) => { setProp(L, 'cdlS' + ch, c.slope[i]); setProp(L, 'cdlO' + ch, c.offset[i]); setProp(L, 'cdlP' + ch, c.power[i]); });
    setProp(L, 'cdlSat', c.sat);
  }
  const f6 = v => (Math.round(v * 1e6) / 1e6).toFixed(6);
  function write(L, kind = 'cc', id = '') {
    const o = state(L, time), x = s => String(s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
    const trip = p => CH.map(c => f6(num(o[p + c], DEFAULTS[p + c]))).join(' ');
    const cc = `<ColorCorrection id="${x(id || L.name)}"><SOPNode><Slope>${trip('cdlS')}</Slope><Offset>${trip('cdlO')}</Offset><Power>${trip('cdlP')}</Power></SOPNode><SatNode><Saturation>${f6(num(o.cdlSat, 1))}</Saturation></SatNode></ColorCorrection>`;
    const head = '<?xml version="1.0" encoding="UTF-8"?>\n', ns = 'xmlns="urn:ASC:CDL:v1.01"';
    if (kind === 'ccc') return `${head}<ColorCorrectionCollection ${ns}>${cc}</ColorCorrectionCollection>\n`;
    if (kind === 'cdl') return `${head}<ColorDecisionList ${ns}><ColorDecision>${cc}</ColorDecision></ColorDecisionList>\n`;
    return head + cc.replace('<ColorCorrection ', `<ColorCorrection ${ns} `) + '\n';
  }

  // ----- the section's buttons -----
  const PANEL = window.PANEL_HTML || (window.PANEL_HTML = {});
  PANEL.cdlFile = L => `<div class="cdl-row"><button class="tb small" data-cdl="load">Open a .cc, .ccc or .cdl…</button>${L.p.cdl ? '<button class="tb small" data-cdl="save">Save as .cc</button><button class="tb small" data-cdl="reset">Back to none</button>' : ''}</div>`;
  document.head.append(Object.assign(document.createElement('style'), { textContent: '.cdl-row{grid-column:1/-1;display:flex;flex-wrap:wrap;gap:8px;margin:4px 0}' }));
  const props = document.getElementById('props');
  props.addEventListener('click', e => { const b = e.target.closest('[data-cdl]'); const L = cur(); if (!b || !L) return;
    if (b.dataset.cdl === 'load') { const inp = Object.assign(document.createElement('input'), { type: 'file', accept: '.cc,.ccc,.cdl,.xml' });
      inp.onchange = async () => { const f = inp.files?.[0]; if (!f) return; try { const c = read(await f.text()); set(L, c); commit(); refresh(); status(`${L.name}: colour decision ${c.id || f.name} (slope ${c.slope.join(' ')}, offset ${c.offset.join(' ')}, power ${c.power.join(' ')}, saturation ${c.sat})${c.ids.length > 1 ? `; the first of ${c.ids.length}` : ''}`); } catch (err) { status(err.message); } };
      inp.click(); }
    if (b.dataset.cdl === 'save') { const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([write(L)], { type: 'application/xml' })), download: `${L.name}.cc` }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }
    if (b.dataset.cdl === 'reset') { for (const k of NUM) setProp(L, k, DEFAULTS[k]); setProp(L, 'cdl', false); commit(); refresh(); } });

  // ----- for agents -----
  Object.assign(LIVE.ops, {
    colour_decision: a => {
      const L = S.layers.find(l => String(l.id) === String(a?.layer) || l.name === a?.layer); if (!L) throw new Error(`No layer ${JSON.stringify(a?.layer)}`);
      if (!PROPS[L.type]?.includes('cdl')) throw new Error(`${L.name} cannot be graded`);
      if (a.file_text) set(L, read(a.file_text, a.id));
      if (a.slope || a.offset || a.power || a.saturation != null) { const o = state(L, time); const c = {
          slope: a.slope || CH.map(ch => num(o['cdlS' + ch], 1)), offset: a.offset || CH.map(ch => num(o['cdlO' + ch], 0)), power: a.power || CH.map(ch => num(o['cdlP' + ch], 1)), sat: a.saturation ?? num(o.cdlSat, 1) };
        if (![c.slope, c.offset, c.power].every(v => Array.isArray(v) && v.length === 3 && v.every(q => Number.isFinite(+q)))) throw new Error('slope, offset and power are three numbers each, for red, green and blue');
        set(L, { ...c, slope: c.slope.map(Number), offset: c.offset.map(Number), power: c.power.map(Number), sat: +c.sat }); }
      if (a.off) setProp(L, 'cdl', false);
      commit(); refresh(); const o = state(L, time);
      return { ok: true, layer: L.name, on: !!o.cdl, slope: CH.map(c => num(o['cdlS' + c], 1)), offset: CH.map(c => num(o['cdlO' + c], 0)), power: CH.map(c => num(o['cdlP' + c], 1)), saturation: num(o.cdlSat, 1),
        ...(a.write ? { file_text: write(L, ['cc', 'ccc', 'cdl'].includes(a.write) ? a.write : 'cc', a.id || '') } : {}) };
    },
  });
  return { read, write, apply, tables, KEYS };
})();
