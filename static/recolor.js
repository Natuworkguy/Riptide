// Recolour artwork, as an illustration program does: Recolour… (a selection's right-click menu, or the palette, for
// the whole page when nothing is picked) lists every colour the picked layers use, in fills, strokes, gradients,
// text, shadows and keyframes, most used first, each beside what it becomes. Change one by clicking it, or the lot
// at once: turn every hue, saturate, lighten or darken, bring them down to a few colours (each group of near ones
// takes the one used most), shuffle them among themselves, make them grey, flip light and dark (a dark version of a
// light design, hues kept), or snap each to the nearest of the project's colour constants, linked so the artwork
// follows them from then on. The canvas shows it as you go; Apply makes it one step to undo, Cancel puts it back.
// A colour's see-through is kept. Pictures and clips keep their colours (a look changes those), and colours that
// already follow a constant stay linked. Agents use recolour.
const Recolor = (() => {
  const HEX = /^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
  // words that only look like colours ("#bad" in a sentence, a table's cells) are never touched
  const SKIP = new Set(['text', 'name', 'label', 'title', 'caption', 'alt', 'note', 'notes', 'tags', 'content', 'html', 'md', 'rows', 'cells', 'data', 'words', 'script', 'formula', 'src', 'url', 'font', 'family']);
  const full = h => { h = h.slice(1).toLowerCase(); if (h.length <= 4) h = [...h].map(c => c + c).join(''); return { hex: '#' + h.slice(0, 6), a: h.length === 8 ? h.slice(6) : '' }; };
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const hexOf = c => '#' + c.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
  function hsl([r, g, b]) { r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn; let h = 0, s = 0;
    if (d) { s = d / (1 - Math.abs(2 * l - 1)); h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60; if (h < 0) h += 360; } return [h, s, l]; }
  function fromHsl([h, s, l]) { const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = l - c / 2;
    const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x]; return [(r + m) * 255, (g + m) * 255, (b + m) * 255]; }
  const lin = v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4, gam = v => 255 * (v <= .0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - .055);
  function lab(c) { const [r, g, b] = c.map(lin), f = t => t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116;
    const x = f((.4124 * r + .3576 * g + .1805 * b) / .95047), y = f(.2126 * r + .7152 * g + .0722 * b), z = f((.0193 * r + .1192 * g + .9505 * b) / 1.08883);
    return [116 * y - 16, 500 * (x - y), 200 * (y - z)]; }
  function fromLab([L, A, B]) { const y = (L + 16) / 116, x = y + A / 500, z = y - B / 200, fi = t => t ** 3 > 216 / 24389 ? t ** 3 : (116 * t - 16) / (24389 / 27);
    const X = fi(x) * .95047, Y = fi(y), Z = fi(z) * 1.08883; return [3.2406 * X - 1.5372 * Y - .4986 * Z, -.9689 * X + 1.8758 * Y + .0415 * Z, .0557 * X - .204 * Y + 1.057 * Z].map(gam); }
  const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);

  // ----- what the colours are, and where -----
  function layersIn(ids) {
    const pick = new Set(ids), all = S.layers;
    const under = L => { for (let g = L, n = 0; g && n < 64; g = all.find(x => x.id === g.parent), n++) if (pick.has(g.id)) return true; return false; };
    return all.filter(under);
  }
  function walk(o, fn, depth = 0) {
    if (!o || typeof o !== 'object' || depth > 6) return;
    for (const k of Object.keys(o)) { if (SKIP.has(k)) continue; const v = o[k];
      if (typeof v === 'string' && HEX.test(v)) fn(o, k, v); else if (v && typeof v === 'object') walk(v, fn, depth + 1); }
  }
  // a layer carries a colour for every effect it could have (a drop shadow, a glow, a halftone's ink): only the ones
  // that show count. A layer's own colours (its fill, a table's head, a frame's fill) show; an effect's colour that
  // every layer kind has counts once it was changed from where it starts; a fill only with a fill, a stroke only
  // with a width, a gradient's stops only with a gradient
  let COMMON = null;
  function shows(L, k, v) {
    const own = PROPS[L.type] || []; if (!own.includes(k)) return false;
    if (L.keys?.[k]?.length) return true;
    if (k === 'fill') return L.type !== 'path' || !!L.p.pfill;
    if (k === 'stroke') return (+L.p.strokeWidth || 0) > 0 || L.type === 'arc';
    if (k === 'fill2' || MIDS.includes(k)) return (L.p.grad || 'none') !== 'none';
    COMMON ||= new Set(['rect', 'ellipse', 'text', 'star'].map(t => PROPS[t] || []).reduce((a, b) => a.filter(x => b.includes(x))));
    return COMMON.has(k) ? v !== DEFAULTS[k] : true;
  }
  function gather(layers, bg) {
    const by = new Map(), refs = []; let linked = 0;
    const take = (o, k, v) => { const { hex, a } = full(v); refs.push({ o, k, was: v, hex, a }); by.set(hex, (by.get(hex) || 0) + 1); };
    for (const L of layers) {
      for (const [k, v] of Object.entries(L.p)) { if (SKIP.has(k) || !shows(L, k, v)) continue;
        if (typeof v === 'string' && HEX.test(v)) take(L.p, k, v); else if (isVar(v)) linked++; else if (v && typeof v === 'object') walk(v, take);
        for (const kf of L.keys?.[k] || []) if (typeof kf?.v === 'string' && HEX.test(kf.v)) take(kf, 'v', kf.v); } }
    if (bg && typeof S.bg === 'string' && HEX.test(S.bg)) take(S, 'bg', S.bg);
    const rows = [...by].map(([hex, n]) => ({ hex, n })).sort((a, b) => b.n - a.n || lab(rgb(b.hex))[0] - lab(rgb(a.hex))[0]);
    return { rows, refs, linked };
  }

  // ----- what each colour becomes -----
  function reduce(rows, k) {
    const pts = rows.map(r => ({ ...r, l: lab(rgb(r.hex)) })); if (k >= pts.length) return new Map(rows.map(r => [r.hex, r.hex]));
    const cs = [pts[0].l.slice()];                        // the most used first, then whichever is farthest (weighted by use)
    while (cs.length < k) { let best = null, bd = -1; for (const p of pts) { const d = Math.min(...cs.map(c => dist(c, p.l))) * Math.sqrt(p.n); if (d > bd) { bd = d; best = p; } } cs.push(best.l.slice()); }
    let lab0 = null;
    for (let it = 0; it < 12; it++) { lab0 = pts.map(p => { let b = 0, bd = Infinity; cs.forEach((c, i) => { const d = dist(c, p.l); if (d < bd) { bd = d; b = i; } }); return b; });
      cs.forEach((c, i) => { let w = 0; const s = [0, 0, 0]; pts.forEach((p, j) => { if (lab0[j] === i) { w += p.n; for (let q = 0; q < 3; q++) s[q] += p.l[q] * p.n; } }); if (w) for (let q = 0; q < 3; q++) c[q] = s[q] / w; }); }
    // each group takes its most used colour, so the result is made of colours the artwork already had
    const rep = cs.map((c, i) => pts.filter((p, j) => lab0[j] === i).sort((a, b) => b.n - a.n)[0]?.hex);
    return new Map(pts.map((p, j) => [p.hex, rep[lab0[j]] || p.hex]));
  }
  const greys = h => { const L = lab(rgb(h))[0]; return hexOf(fromLab([L, 0, 0])); };
  const flip = h => { const [L, A, B] = lab(rgb(h)); return hexOf(fromLab([Math.max(4, Math.min(98, 102 - L)), A, B])); };
  function snapper() { const cs = Object.entries(S.vars || {}).filter(([, v]) => typeof v === 'string' && HEX.test(v)).map(([n, v]) => [n, lab(rgb(full(v).hex))]);
    if (!cs.length) throw new Error('This project has no colour constants yet: add some under Colours first');
    return h => { const l = lab(rgb(h)); let b = cs[0]; for (const c of cs) if (dist(c[1], l) < dist(b[1], l)) b = c; return `var(--${b[0]})`; }; }
  function adjust(h, t) { if (!t.hue && !t.sat && !t.light) return h; const [H, Sx, L] = hsl(rgb(h));
    const s = t.sat > 0 ? Sx + (1 - Sx) * t.sat / 100 : Sx * (1 + (t.sat || 0) / 100), l = t.light > 0 ? L + (1 - L) * t.light / 100 : L * (1 + (t.light || 0) / 100);
    return hexOf(fromHsl([((H + (t.hue || 0)) % 360 + 360) % 360, Math.max(0, Math.min(1, s)), Math.max(0, Math.min(1, l))])); }
  function shuffle(rows, seed) { const hs = rows.map(r => r.hex), out = hs.slice(); let x = seed * 9301 + 49297;
    for (let i = out.length - 1; i > 0; i--) { x = (x * 9301 + 49297) % 233280; const j = Math.floor(x / 233280 * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
    if (out.length > 1 && out.every((h, i) => h === hs[i])) out.push(out.shift()); return new Map(hs.map((h, i) => [h, out[i]])); }

  // a plan: {base (a Map from the actions), hue, sat, light, over (per colour)} → what each colour becomes
  const result = (hex, P) => P.over?.get(hex) ?? (() => { const b = P.base?.get(hex) ?? hex; return isVar(b) ? b : adjust(b, P); })();
  function apply(G, P) { for (const r of G.refs) { const to = result(r.hex, P); r.o[r.k] = isVar(to) ? (r.a && r.a !== 'ff' ? full(resolveColor(to)).hex + r.a : to) : to + r.a; } }
  function restore(G) { for (const r of G.refs) r.o[r.k] = r.was; }
  function scopeNow(ids) { const sel = ids?.length ? ids : selLayers().map(L => L.id); return sel.length ? { layers: layersIn(sel), bg: false, what: `${sel.length} picked layer${sel.length === 1 ? '' : 's'}` } : { layers: S.layers.slice(), bg: true, what: 'the page' }; }

  // ----- the window -----
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function open(ids) {
    const sc = scopeNow(ids), G = gather(sc.layers, sc.bg);
    if (!G.rows.length) return status(G.linked ? 'Every colour here follows a colour constant: change it under Colours' : 'Nothing picked has a colour to change');
    const P = { base: new Map(), over: new Map(), hue: 0, sat: 0, light: 0 }; let seed = 1;
    const w = document.createElement('div'); w.className = 'modal-wrap';
    w.innerHTML = `<div class="modal recolor"><h3>Recolour ${G.rows.length} colour${G.rows.length === 1 ? '' : 's'} in ${esc(sc.what)}</h3>
      <div class="rc-sliders">
        <label>Hue</label><input type="range" min="-180" max="180" step="1" value="0" data-t="hue"><span data-v="hue">0°</span>
        <label>Saturation</label><input type="range" min="-100" max="100" step="1" value="0" data-t="sat"><span data-v="sat">0</span>
        <label>Lightness</label><input type="range" min="-100" max="100" step="1" value="0" data-t="light"><span data-v="light">0</span>
      </div>
      <div class="rc-acts"><button class="btn" data-a="reduce">Bring down to</button><input class="mfield" type="number" min="1" max="${G.rows.length}" value="${Math.min(3, G.rows.length)}" data-k="n"><span class="rc-dim">colours</span>
        <button class="btn" data-a="shuffle">Shuffle</button><button class="btn" data-a="greys">Greys</button><button class="btn" data-a="flip">Flip light and dark</button>
        ${Object.keys(S.vars || {}).length ? '<button class="btn" data-a="snap">Use the project\'s colours</button>' : ''}<button class="btn" data-a="reset">Start again</button></div>
      <div class="rc-rows"></div>
      <p class="rc-note">${[G.linked ? `${G.linked} colour${G.linked === 1 ? '' : 's'} already follow a colour constant and stay linked.` : '', 'Pictures and clips keep their colours.'].filter(Boolean).join(' ')}</p>
      <div class="mbtns"><button class="btn primary" data-a="ok">Apply</button><button class="btn" data-a="x">Cancel</button></div></div>`;
    document.body.appendChild(w);
    const rowsBox = w.querySelector('.rc-rows');
    const draw = () => { rowsBox.innerHTML = G.rows.map(r => { const to = result(r.hex, P), shown = isVar(to) ? resolveColor(to) : to;
      return `<div class="rc-row"><span class="rc-sw" style="background:${r.hex}"></span><span class="rc-arrow">→</span>
        <label class="rc-sw rc-new" style="background:${shown}"><input type="color" value="${isVar(to) ? full(resolveColor(to)).hex : to}" data-hex="${r.hex}"></label>
        <span class="rc-hex">${isVar(to) ? esc(to.slice(4, -1)) : to}</span><span class="rc-dim">${r.n === 1 ? 'used once' : `used ${r.n} times`}</span></div>`; }).join('');
      apply(G, P); render(); };
    let done = false; const close = keep => { if (done) return; done = true; if (keep) { apply(G, P); commit(); refresh(true); status(`Recoloured ${G.rows.length} colour${G.rows.length === 1 ? '' : 's'} in ${sc.what}`); } else { restore(G); render(); } w.remove(); };
    w.addEventListener('input', e => { const t = e.target.dataset.t; if (t) { P[t] = +e.target.value; w.querySelector(`[data-v=${t}]`).textContent = t === 'hue' ? `${P.hue}°` : P[t]; draw(); }
      else if (e.target.dataset.hex) { P.over.set(e.target.dataset.hex, e.target.value); apply(G, P); render(); const row = e.target.closest('.rc-row'); row.querySelector('.rc-new').style.background = e.target.value; row.querySelector('.rc-hex').textContent = e.target.value; } });
    w.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') close(false); });
    w.addEventListener('click', e => { const a = e.target.closest('button')?.dataset.a; if (!a && e.target === w) return close(false); if (!a) return;
      try {
        if (a === 'x') return close(false); if (a === 'ok') return close(true);
        P.over.clear();
        if (a === 'reduce') P.base = reduce(G.rows, Math.max(1, Math.round(+w.querySelector('[data-k=n]').value || 1)));
        else if (a === 'shuffle') P.base = shuffle(G.rows, seed++);
        else if (a === 'greys') P.base = new Map(G.rows.map(r => [r.hex, greys(r.hex)]));
        else if (a === 'flip') P.base = new Map(G.rows.map(r => [r.hex, flip(r.hex)]));
        else if (a === 'snap') { const s = snapper(); P.base = new Map(G.rows.map(r => [r.hex, s(r.hex)])); }
        else if (a === 'reset') { P.base = new Map(); P.hue = P.sat = P.light = 0; w.querySelectorAll('[data-t]').forEach(i => { i.value = 0; w.querySelector(`[data-v=${i.dataset.t}]`).textContent = i.dataset.t === 'hue' ? '0°' : '0'; }); }
        draw();
      } catch (err) { w.querySelector('.rc-note').textContent = err.message; } });
    draw();
  }
  document.head.append(Object.assign(document.createElement('style'), { textContent:
    `.recolor{width:min(560px,calc(100vw - 40px))}.rc-sliders{display:grid;grid-template-columns:auto 1fr 44px;gap:8px 12px;align-items:center;margin:14px 0}
     .rc-sliders label,.rc-dim{color:var(--dim);font-size:12px}.rc-sliders input{width:100%;accent-color:var(--accent)}.rc-sliders span{font-size:12px;text-align:right}
     .rc-acts{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-bottom:14px}.rc-acts .mfield{width:56px;margin:0;height:28px}
     .rc-rows{display:flex;flex-direction:column;gap:6px;max-height:300px;overflow:auto;padding:2px 2px 2px 0}
     .rc-row{display:flex;align-items:center;gap:10px}.rc-sw{width:28px;height:28px;border-radius:6px;border:1px solid var(--line-2);flex:none}
     .rc-new{position:relative;cursor:pointer}.rc-new input{position:absolute;inset:0;opacity:0;width:100%;height:100%;cursor:pointer}
     .rc-arrow{color:var(--dim)}.rc-hex{font:12px ui-monospace,monospace;min-width:74px}.rc-note{margin:12px 0 14px;color:var(--dim);font-size:12px}
     .recolor .mbtns{justify-content:flex-start;gap:8px}` }));
  (window.LAYER_MENU ||= []).push(L => L ? [{ label: 'Recolour…', act: () => open() }] : []);
  COMMANDS.push({ group: 'Edit', label: 'Recolour artwork…', keys: [], run: () => open() });

  // ----- for agents: list the colours, or change them in one step -----
  LIVE.ops.recolour = async a => {
    a ||= {}; const ids = (a.layers || []).map(x => { const L = S.layers.find(l => String(l.id) === String(x) || l.name === x); if (!L) throw new Error(`No layer ${JSON.stringify(x)}`); return L.id; });
    const sc = scopeNow(ids.length ? ids : null), G = gather(sc.layers, sc.bg);
    const P = { base: new Map(), over: new Map(), hue: +a.hue || 0, sat: +a.saturation || 0, light: +a.lightness || 0 };
    const acts = ['reduce_to', 'shuffle', 'greys', 'flip', 'use_project_colours'].filter(k => a[k]); if (acts.length > 1) throw new Error(`Use one of ${acts.join(', ')} at a time`);
    if (a.reduce_to) P.base = reduce(G.rows, Math.max(1, Math.round(+a.reduce_to)));
    else if (a.shuffle) P.base = shuffle(G.rows, +a.shuffle || 1);
    else if (a.greys) P.base = new Map(G.rows.map(r => [r.hex, greys(r.hex)]));
    else if (a.flip) P.base = new Map(G.rows.map(r => [r.hex, flip(r.hex)]));
    else if (a.use_project_colours) { const s = snapper(); P.base = new Map(G.rows.map(r => [r.hex, s(r.hex)])); }
    for (const [from, to] of Object.entries(a.map || {})) { if (!HEX.test(from) || !(HEX.test(to) || isVar(to))) throw new Error(`map takes colours like "#ff0000": "${from}" to "${to}"`); const f = full(from).hex; if (!G.rows.some(r => r.hex === f)) throw new Error(`${from} is not used in ${sc.what}`); P.over.set(f, isVar(to) ? to : full(to).hex); }
    const changes = !!(acts.length || P.hue || P.sat || P.light || P.over.size);
    if (changes) { apply(G, P); commit(); refresh(true); }
    return { ok: true, in: sc.what, changed: changes, colours: G.rows.map(r => ({ was: r.hex, now: result(r.hex, P), used: r.n })), linked_left_alone: G.linked };
  };
  return { open, gather, reduce };
})();
