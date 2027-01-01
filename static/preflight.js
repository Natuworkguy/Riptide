// Preflight: the design looked over before it goes to print or to a PDF, page by page (each frame, or the whole
// canvas when there are none), for what a printer would send back:
// - a font this computer does not have (the words print in another font);
// - a picture too small for its size on the page (under 150 pixels an inch looks soft, under 250 may), or missing;
// - text that does not fit its boxes, text cut by the page's edge or so near it that the cut may take it, and text
//   too small to read in print (under 6 points);
// - lines too thin to print (under a quarter of a point);
// - something that reaches past the edge but not far enough into the bleed, so a sliver of paper shows when cut;
// - empty text, and what sits outside every page (it is not printed).
// A page is in points (a pixel of a frame is a point, as Export as PDF makes it). Each finding can be shown on the
// canvas. Agents use preflight.
const Preflight = (() => {
  const MM = 72 / 25.4;
  // whether the browser draws a font by NAME, or falls back to another: a sample measured with two different
  // fallbacks comes out as either fallback alone when the font is not there
  const canvas = document.createElement('canvas').getContext('2d'), SAMPLE = 'mmmmmmmmmmlli WW@#0123', MISS = new Map();
  function missing(name) {
    const k = String(name); if (MISS.has(k)) return MISS.get(k);
    const st = '400 72px', w = f => { canvas.font = f; return canvas.measureText(SAMPLE).width; };
    const q = /^[\w-]+$/.test(name) && /^(serif|sans-serif|monospace|cursive|fantasy|system-ui)$/.test(name) ? name : `"${String(name).replace(/"/g, '')}"`;
    const r = Math.abs(w(`${st} ${q}, monospace`) - w(`${st} monospace`)) < .01 && Math.abs(w(`${st} ${q}, serif`) - w(`${st} serif`)) < .01;
    MISS.set(k, r); return r;
  }
  // the pages: frames in reading order, or the canvas
  function pages() {
    const fs = S.layers.filter(L => L.type === 'group' && L.p.frame && !L.hidden && L.parent == null);
    if (!fs.length) return [{ F: null, name: 'The canvas', r: [0, 0, S.w, S.h] }];
    return fs.map(F => { const o = state(F, time), w = Math.abs(o.w), h = Math.abs(o.h); return { F, name: F.name, r: [o.x - w / 2, o.y - h / 2, o.x + w / 2, o.y + h / 2] }; })
      .sort((a, b) => Math.abs(a.r[1] - b.r[1]) > 40 ? a.r[1] - b.r[1] : a.r[0] - b.r[0]);
  }
  // a layer's box on the canvas, through its group's move
  function rect(L, t) {
    const b = box(L, t), G = groupOf(L);
    const pts = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => [b.x + u * b.ex, b.y + v * b.ey]).map(([x, y]) => G && typeof toGroup === 'function' ? toGroup(G, t, x, y) : [x, y]);
    return [Math.min(...pts.map(p => p[0])), Math.min(...pts.map(p => p[1])), Math.max(...pts.map(p => p[0])), Math.max(...pts.map(p => p[1]))];
  }
  const scaleOf = (L, o) => { const G = groupOf(L), g = G ? state(G, time) : null; return Math.abs((o.scale ?? 1) * (o.sx ?? 1)) * (g ? Math.abs((g.scale ?? 1) * (g.sx ?? 1)) : 1); };
  const r1 = v => Math.round(v * 10) / 10;
  // everything found: [{ level: 'error' | 'warning' | 'note', kind, page, layer (id), name, message }]
  function check({ bleed = 3, soft = 250, blurry = 150, margin = 3 } = {}) {
    const t = time, P = pages(), out = [], bl = bleed * MM, mg = margin * MM, framed = !!P[0].F;
    const say = (level, kind, pg, L, message) => out.push({ level, kind, page: pg?.name ?? null, layer: L?.id ?? null, name: L?.name ?? null, message });
    const seen = new Set();
    for (const pg of P) {
      const kids = pg.F ? groupKids(pg.F) : S.layers.filter(L => !(L.type === 'group' && L.p.frame));
      for (const L of kids) {
        if (seen.has(L.id) || L.type === 'group' || L.type === 'camera' || L.type === 'audio' || L.hidden || !visibleAt(L, t)) continue; seen.add(L.id);
        const o = state(L, t), k = scaleOf(L, o);
        if ((o.opacity ?? 100) <= 0) continue;
        // pictures
        if (L.p.asset != null && (L.type === 'image' || L.type === 'video')) {
          const A = S.assets?.[L.p.asset];
          if (!A) { say('error', 'missing', pg, L, 'its picture is missing from the project'); continue; }
          const dw = Math.abs(o.w) * k, dh = Math.abs(o.h) * k, ppi = Math.min((A.w || 1) / Math.max(1e-6, dw), (A.h || 1) / Math.max(1e-6, dh)) * 72;
          if (ppi < blurry) say('error', 'resolution', pg, L, `${Math.round(ppi)} pixels an inch at its size on the page: it will look soft (${soft} or more is sharp)`);
          else if (ppi < soft) say('warning', 'resolution', pg, L, `${Math.round(ppi)} pixels an inch at its size on the page: it may look soft (${soft} or more is sharp)`);
        }
        // text
        if (L.type === 'text') {
          const txt = String(o.text ?? '');
          if (!txt.trim()) { say('note', 'empty', pg, L, 'has no words'); continue; }
          const fonts = new Set([o.font || 'Inter', ...(L.p.marks || []).map(m => m.font).filter(Boolean)]);
          for (const n of fonts) if (missing(n)) say('error', 'font', pg, L, `${n} is not on this computer: the words print in another font`);
          const pt = (+o.size || 0) * k; if (pt > 0 && pt < 6) say('warning', 'small', pg, L, `${r1(pt)} point text is too small to read in print (6 or more)`);
          if (typeof Flow !== 'undefined' && (L.p.flowTo || +L.p.flowH > 0) && !L.p.flowFrom) { const left = Flow.overflow(L, t); if (left > 0) say('error', 'overset', pg, L, `${left} letters do not fit its box${L.p.flowTo ? 'es' : ''}`); }
        }
        // lines
        const sw = (+o.strokeWidth || 0) * k, stroked = sw > 0 && o.stroke && o.stroke !== 'none' && o.stroke !== 'transparent' && L.type !== 'text';
        if (stroked && sw < .25) say('warning', 'hairline', pg, L, `its ${r1(sw * 100) / 100} point line is too thin to print (a quarter point or more)`);
        // the page's edges
        const [l, tp, r, b] = rect(L, t), [pl, pt0, pr, pb] = pg.r;
        const over = [['left', pl - l], ['top', pt0 - tp], ['right', r - pr], ['bottom', b - pb]].filter(([, d]) => d > .5);
        const inside = l < pr && r > pl && tp < pb && b > pt0;
        if (!inside) { if (framed) say('note', 'outside', pg, L, `is outside ${pg.name}, so it is not printed with it`); continue; }
        if (L.type === 'text') {
          if (over.length) say('error', 'cut', pg, L, `the ${over.map(q => q[0]).join(' and ')} edge of the page cuts its words`);
          else { const near = [['left', l - pl], ['top', tp - pt0], ['right', pr - r], ['bottom', pb - b]].filter(([, d]) => d < mg); if (near.length) say('warning', 'margin', pg, L, `its words are under ${margin} mm from the ${near.map(q => q[0]).join(' and ')} edge, where the cut may take them`); }
        } else if (bleed > 0) { const short = over.filter(([, d]) => d < bl - .5); if (short.length) say('warning', 'bleed', pg, L, `reaches past the ${short.map(q => q[0]).join(' and ')} edge but not ${bleed} mm into the bleed: a sliver of paper may show when it is cut`); }
      }
    }
    // what sits on no page at all
    if (framed) for (const L of S.layers) if (L.parent == null && !(L.type === 'group' && L.p.frame) && !L.hidden && L.type !== 'camera' && !seen.has(L.id) && visibleAt(L, t)) {
      const [l, tp, r, b] = rect(L, t); if (!P.some(pg => l < pg.r[2] && r > pg.r[0] && tp < pg.r[3] && b > pg.r[1])) say('note', 'outside', null, L, 'is on no page, so it is not printed');
    }
    const rank = { error: 0, warning: 1, note: 2 }; out.sort((a, b) => rank[a.level] - rank[b.level]);
    return { problems: out, pages: P.map(p => p.name), counts: { error: out.filter(p => p.level === 'error').length, warning: out.filter(p => p.level === 'warning').length, note: out.filter(p => p.level === 'note').length } };
  }
  const summary = c => [c.error && `${c.error} to fix`, c.warning && `${c.warning} to check`, c.note && `${c.note} note${c.note > 1 ? 's' : ''}`].filter(Boolean).join(', ') || 'nothing to fix';

  // ----- the window -----
  const esc = s => String(s ?? '').replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
  async function open() {
    if (typeof Fonts !== 'undefined') await Fonts.ready(S.layers);
    const w = document.createElement('div'); w.className = 'modal-wrap'; let bleed = 3;
    const draw = () => {
      const R = check({ bleed }), word = { error: 'Fix', warning: 'Check', note: 'Note' };
      w.innerHTML = `<div class="modal preflight"><h3>Preflight</h3><p>${esc(R.pages.length === 1 ? R.pages[0] : `${R.pages.length} pages`)}: ${summary(R.counts)}.</p>
        <div class="pf-line"><span>Bleed</span><select class="mfield" data-k="bleed">${[0, 3, 5].map(v => `<option value="${v}"${v === bleed ? ' selected' : ''}>${v ? `${v} mm` : 'None'}</option>`).join('')}</select></div>
        <div class="pf-list">${R.problems.length ? R.problems.map((q, i) => `<div class="pf-row"><span class="pf-tag ${q.level}">${word[q.level]}</span><div class="pf-what"><b></b><em>${esc(q.message)}</em></div>${q.layer != null ? `<button class="btn" data-show="${q.layer}">Show</button>` : ''}</div>`).join('') : '<div class="pf-ok">Ready for print: nothing found.</div>'}</div>
        <div class="mbtns"><button class="btn" data-a="again">Check again</button><button class="btn primary" data-a="close">Done</button></div></div>`;
      w.querySelectorAll('.pf-row').forEach((row, i) => { const q = R.problems[i]; row.querySelector('b').textContent = [q.page, q.name].filter(Boolean).join(' · '); });
    };
    draw(); document.body.appendChild(w);
    w.addEventListener('pointerdown', e => { if (e.target === w) w.remove(); });
    w.addEventListener('change', e => { if (e.target.dataset.k === 'bleed') { bleed = +e.target.value; draw(); } });
    w.addEventListener('click', e => {
      const s = e.target.closest('[data-show]'); if (s) { setSelection([+s.dataset.show]); refresh(false); render(); status(`Picked ${S.layers.find(L => L.id === +s.dataset.show)?.name || 'it'}`); return; }
      const b = e.target.closest('[data-a]'); if (!b) return; if (b.dataset.a === 'close') return w.remove(); if (b.dataset.a === 'again') draw();
    });
  }
  COMMANDS.push({ group: 'File', label: 'Preflight: check the design before print or PDF…', keys: [], run: open });
  // print and PDF exports say what preflight would find, and go on
  for (const C of COMMANDS.filter(c => /^Export for print|^Export frames as PDF/.test(c.label))) {
    const run0 = C.run; C.run = async (...a) => { const R = check(); if (R.counts.error || R.counts.warning) status(`Preflight: ${summary(R.counts)} (Preflight in the palette shows them)`); return run0(...a); };
  }
  LIVE.ops.preflight = async a => {
    if (typeof Fonts !== 'undefined') await Fonts.ready(S.layers);
    const R = check({ bleed: a?.bleed_mm ?? 3, soft: a?.sharp_ppi ?? 250, blurry: a?.soft_ppi ?? 150, margin: a?.margin_mm ?? 3 });
    return { ok: true, message: `${R.pages.length} page${R.pages.length > 1 ? 's' : ''}: ${summary(R.counts)}`, ...R };
  };
  return { check, missing, pages, summary, open };
})();
