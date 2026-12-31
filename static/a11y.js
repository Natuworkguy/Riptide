// Checking that words can be read, as an accessibility checker does: Check contrast (the palette, or a text layer's
// right-click menu) looks at every text layer on the page, or the picked ones, against what is really behind it,
// a photo, a gradient or a frame's fill, and gives each its contrast as the web's accessibility rules count it
// (4.5 to 1 for body text, 3 to 1 for large text; 7 and 4.5 for the stricter level). Where it falls short, Fix finds
// the nearest colour of the same hue, lighter or darker, that passes, so the design changes as little as it can.
// The words' own pixels are measured, so see-through text and text over a busy picture are judged as they look, by
// the hardest part of what is behind them. See it as also shows the canvas as people with colour blindness see it
// (red-blind, green-blind, blue-blind, or no colour at all), on the screen only, never in an export. Agents use
// check_contrast and colour_blind_view.
const A11y = (() => {
  // ----- relative luminance and contrast, as the web's rules have them -----
  const lin = v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
  const lum = (r, g, b) => .2126 * lin(r) + .7152 * lin(g) + .0722 * lin(b);
  const ratio = (a, b) => (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
  const hexRgb = h => { h = String(h).replace('#', ''); if (h.length <= 4) h = [...h].map(c => c + c).join(''); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)); };
  const hexOf = c => '#' + c.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
  const gam = v => 255 * (v <= .0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - .055);
  function lab(c) { const [r, g, b] = c.map(lin), f = t => t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116;
    const x = f((.4124 * r + .3576 * g + .1805 * b) / .95047), y = f(.2126 * r + .7152 * g + .0722 * b), z = f((.0193 * r + .1192 * g + .9505 * b) / 1.08883); return [116 * y - 16, 500 * (x - y), 200 * (y - z)]; }
  function fromLab([L, A, B]) { const y = (L + 16) / 116, x = y + A / 500, z = y - B / 200, fi = t => t ** 3 > 216 / 24389 ? t ** 3 : (116 * t - 16) / (24389 / 27);
    const X = fi(x) * .95047, Y = fi(y), Z = fi(z) * 1.08883; return [3.2406 * X - 1.5372 * Y - .4986 * Z, -.9689 * X + 1.8758 * Y + .0415 * Z, .0557 * X - .204 * Y + 1.057 * Z].map(gam); }
  const NEED = { AA: [4.5, 3], AAA: [7, 4.5] };
  // large text, as the rules count it: 24 pixels, or 18.66 and bold
  function sizeOf(L) { const o = state(L, time), G = groupOf(L), gk = G ? Math.abs(groupScale(G, time).ky || 1) : 1; return (+L.p.size || 0) * Math.abs((o.scale || 1) * (o.sy || 1)) * gk; }
  const large = L => { const px = sizeOf(L); return px >= 24 || (px >= 18.66 && (+L.p.weight || 400) >= 700); };

  // ----- what is behind a text layer: the page drawn without it (and what is above it), and the page with it -----
  function ancestors(L) { const out = new Set(); for (let g = groupOf(L), n = 0; g && n < 64; g = groupOf(g), n++) out.add(g.id); return out; }
  function measure(L) {
    const i = S.layers.indexOf(L), keep = ancestors(L), hid = [];
    const sc = Math.min(1, 1600 / Math.max(S.w, S.h)), W = Math.max(1, Math.round(S.w * sc)), H = Math.max(1, Math.round(S.h * sc));
    const draw = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d', { willReadFrequently: true }); renderScene(x, time, sc); return x.getImageData(0, 0, W, H).data; };
    try {
      for (let j = i + 1; j < S.layers.length; j++) { const K = S.layers[j]; if (!keep.has(K.id) && !K.hidden) { K.hidden = true; hid.push(K); } }
      const withIt = draw(); L.hidden = true; const without = draw(); L.hidden = false;
      // the words' own pixels: where drawing them changed the picture most
      const b = canvasBox(L, time), x0 = Math.max(0, Math.floor((b.x - b.ex) * sc) - 2), x1 = Math.min(W, Math.ceil((b.x + b.ex) * sc) + 2), y0 = Math.max(0, Math.floor((b.y - b.ey) * sc) - 2), y1 = Math.min(H, Math.ceil((b.y + b.ey) * sc) + 2);
      const px = [];
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const k = (y * W + x) * 4, d = Math.abs(withIt[k] - without[k]) + Math.abs(withIt[k + 1] - without[k + 1]) + Math.abs(withIt[k + 2] - without[k + 2]); if (d > 24) px.push([d, k]); }
      if (px.length < 4) return null;
      px.sort((p, q) => q[0] - p[0]); const core = px.slice(0, Math.max(4, Math.ceil(px.length * .15)));   // fully inside the strokes, not their soft edges
      // the words' colour as drawn (see-through and effects included): the middle of their strongest pixels
      const med = ch => { const v = core.map(([, k]) => withIt[k + ch]).sort((p, q) => p - q); return v[v.length >> 1]; };
      const fg = [med(0), med(1), med(2)], Lf = lum(...fg);
      // behind them: every pixel they cover, judged by the hardest tenth
      const bl = px.map(([, k]) => lum(without[k], without[k + 1], without[k + 2])), rs = bl.map(v => ratio(Lf, v)).sort((p, q) => p - q);
      const order = px.map(([, k], j) => [bl[j], k]).sort((p, q) => p[0] - q[0]), at = q => { const k = order[Math.min(order.length - 1, Math.floor(q * order.length))][1]; return [without[k], without[k + 1], without[k + 2]]; };
      const bgMed = (() => { const v = px.map(([, k]) => [without[k], without[k + 1], without[k + 2]]); return [0, 1, 2].map(ch => v.map(c => c[ch]).sort((p, q) => p - q)[v.length >> 1]); })();
      // how much of the words' own colour shows (their see-through, and their group's), read from the pixels
      const fill = hexRgb(isVar(L.p.fill) ? resolveColor(L.p.fill) : L.p.fill), dv = fill.map((v, j) => v - bgMed[j]), nn = dv.reduce((s2, v) => s2 + v * v, 0);
      const alpha = nn < 900 ? 1 : Math.max(0.02, Math.min(1, dv.reduce((s2, v, j) => s2 + v * (fg[j] - bgMed[j]), 0) / nn));
      return { fg, bg: bgMed, worst: rs[Math.floor(rs.length * .1)], typical: rs[rs.length >> 1], darkPx: at(.1), lightPx: at(.9), alpha };
    } finally { for (const K of hid) K.hidden = false; L.hidden = false; }
  }
  // the nearest colour of the same hue that passes: lighter or darker, whichever moves less
  function fixFor(L, m, need) {
    const cur = L.p.fill, base = hexRgb(isVar(cur) ? resolveColor(cur) : cur), [l0, a0, b0] = lab(base), out = [], al = m.alpha ?? 1;
    // a colour passes when, laid over the darkest and the lightest of what is behind (as see-through as the words are), both read
    const reads = (c, bgp) => { const e = c.map((v, j) => al * Math.max(0, Math.min(255, v)) + (1 - al) * bgp[j]); return ratio(lum(...e), lum(...bgp)) >= need * 1.04; };   // a little over, so the soft edges of small text still pass
    for (const dir of [-1, 1]) { let lo = dir < 0 ? 0 : l0, hi = dir < 0 ? l0 : 100, ok = null;
      const pass = Lx => { const c = fromLab([Lx, a0, b0]); return reads(c, m.darkPx) && reads(c, m.lightPx); };
      if (!pass(dir < 0 ? 0 : 100)) continue;
      for (let it = 0; it < 30; it++) { const mid = (lo + hi) / 2; if (pass(mid)) { ok = mid; if (dir < 0) lo = mid; else hi = mid; } else if (dir < 0) hi = mid; else lo = mid; }
      if (ok == null) ok = dir < 0 ? 0 : 100; out.push({ L: ok, hex: hexOf(fromLab([ok, a0, b0])), move: Math.abs(ok - l0) }); }
    return out.sort((p, q) => p.move - q.move)[0] || null;
  }
  function check(ids, level = 'AA') {
    if (!NEED[level]) throw new Error('level is AA or AAA');
    const pick = ids?.length ? S.layers.filter(L => ids.includes(L.id)) : S.layers;
    const texts = pick.filter(L => L.type === 'text' && visibleAt(L, time) && String(L.p.text || '').trim());
    return texts.map(L => { const m = measure(L); if (!m) return { L, none: true };
      const need = NEED[level][large(L) ? 1 : 0], pass = m.worst >= need - 1e-9; return { L, m, need, pass, large: large(L), size: sizeOf(L), fix: pass ? null : fixFor(L, m, need) }; });
  }
  function applyFix(r) { if (!r.fix) return false; if (r.L.keys?.fill?.length) throw new Error(`${r.L.name}'s colour is animated: change its keyframes`); r.L.p.fill = r.fix.hex; return true; }

  // ----- the window -----
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const words = L => { const s = String(L.p.text || '').replace(/\s+/g, ' ').trim(); return s.length > 34 ? s.slice(0, 33) + '…' : s; };
  const r1 = v => (Math.floor(v * 10) / 10).toFixed(1);
  function open(ids = null, level = 'AA') {
    let rows = check(ids, level);
    if (!rows.length) return status('There is no text here to check');
    const w = document.createElement('div'); w.className = 'modal-wrap';
    const draw = () => {
      const bad = rows.filter(r => !r.none && !r.pass);
      w.innerHTML = `<div class="modal a11y"><h3>Contrast: ${bad.length ? `${bad.length} of ${rows.length} hard to read` : `all ${rows.length} pass`}</h3>
        <div class="ay-top"><label class="ay-dim">Level</label><select class="mfield" data-k="level"><option value="AA"${level === 'AA' ? ' selected' : ''}>AA (most sites and apps)</option><option value="AAA"${level === 'AAA' ? ' selected' : ''}>AAA (strictest)</option></select>
          <label class="ay-dim">See it as</label><select class="mfield" data-k="sim">${SIMS.map(([k, v]) => `<option value="${k}"${k === sim ? ' selected' : ''}>${v}</option>`).join('')}</select></div>
        <div class="ay-rows">${rows.map((r, i) => r.none ? `<div class="ay-row"><span class="ay-w">${esc(words(r.L))}</span><span class="ay-dim">not on show here</span></div>` :
          `<div class="ay-row"><span class="ay-sw" style="background:${hexOf(r.m.bg)};color:${hexOf(r.m.fg)}">Aa</span><span class="ay-w">${esc(words(r.L))}<small>${Math.round(r.size)} px${r.large ? ', large' : ''}</small>${!r.pass && !r.fix ? `<small class="ay-why">${r.m.alpha < .95 ? 'Too see-through for any colour to pass: make it less see-through.' : 'No colour passes on this: give it a backing or move it.'}</small>` : ''}</span>
            <span class="ay-r">${r1(r.m.worst)}:1</span><span class="ay-b ${r.pass ? 'ok' : 'no'}">${r.pass ? 'Pass' : `Needs ${r.need}`}</span>
            <button class="btn" data-a="pick" data-i="${i}">Pick</button>${r.fix ? `<button class="btn" data-a="fix" data-i="${i}" title="Make it ${r.fix.hex}">Fix</button>` : '<span class="ay-gap"></span>'}</div>`).join('')}</div>
        <p class="ay-note">Measured against what is behind each line where it is now, by its hardest tenth.</p>
        <div class="mbtns">${bad.some(r => r.fix) ? '<button class="btn primary" data-a="all">Fix all</button>' : ''}<button class="btn" data-a="x">Close</button></div></div>`;
    };
    document.body.appendChild(w); draw();
    const redo = () => { rows = check(ids, level); draw(); };
    w.addEventListener('change', e => { const k = e.target.dataset.k; if (k === 'level') { level = e.target.value; redo(); } else if (k === 'sim') view(e.target.value); });
    w.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') w.remove(); });
    w.addEventListener('click', e => { const b = e.target.closest('button'), a = b?.dataset.a; if (!a && e.target === w) return w.remove(); if (!a) return;
      try {
        if (a === 'x') return w.remove();
        if (a === 'pick') { setSelection([rows[+b.dataset.i].L.id]); refresh(); return; }
        if (a === 'fix') { applyFix(rows[+b.dataset.i]); commit(); refresh(true); status(`${rows[+b.dataset.i].L.name} is now ${rows[+b.dataset.i].fix.hex}`); return redo(); }
        if (a === 'all') { let n = 0; for (const r of rows) if (!r.pass && r.fix && !r.L.keys?.fill?.length) { applyFix(r); n++; } commit(); refresh(true); status(`Fixed ${n} line${n === 1 ? '' : 's'} of text`); return redo(); }
      } catch (err) { status(err.message); } });
  }
  document.head.append(Object.assign(document.createElement('style'), { textContent:
    `.a11y{width:min(620px,calc(100vw - 40px))}.ay-top{display:flex;flex-wrap:wrap;align-items:center;gap:8px 10px;margin:14px 0}.ay-top .mfield{width:auto;margin:0;height:28px}
     .ay-dim{color:var(--dim);font-size:12px}.ay-rows{display:flex;flex-direction:column;gap:8px;max-height:340px;overflow:auto;padding-right:2px}
     .ay-row{display:flex;align-items:center;gap:10px}.ay-sw{width:40px;height:30px;border-radius:6px;border:1px solid var(--line-2);display:grid;place-items:center;font-weight:700;flex:none}
     .ay-w{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.ay-w small{color:var(--dim);margin-left:8px}.ay-w .ay-why{display:block;margin:2px 0 0;white-space:normal;font-size:11px}.ay-gap{width:46px;flex:none}
     .ay-r{font:12px ui-monospace,monospace;min-width:52px;text-align:right}.ay-b{font-size:11px;padding:2px 6px;border-radius:4px;flex:none}
     .ay-b.ok{background:rgba(32,201,151,.18);color:#20c997}.ay-b.no{background:rgba(242,72,34,.18);color:#ff7a5c}
     .ay-note{margin:12px 0 14px;color:var(--dim);font-size:12px}.a11y .mbtns{justify-content:flex-start;gap:8px}
     .cvd-bar span{color:var(--dim)}` }));

  // ----- seeing it as people with colour blindness do (the screen only) -----
  const SIMS = [['none', 'Normal colour'], ['protan', 'Red-blind'], ['deutan', 'Green-blind'], ['tritan', 'Blue-blind'], ['achroma', 'No colour']];
  const MAT = { protan: [.152286, 1.052583, -.204868, .114503, .786281, .099216, -.003882, -.048116, 1.051998],
    deutan: [.367322, .860646, -.227968, .280085, .672501, .047413, -.01182, .04294, .968881],
    tritan: [1.255528, -.076749, -.178779, -.078411, .930809, .147602, .004733, .691367, .3039],
    achroma: [.2126, .7152, .0722, .2126, .7152, .0722, .2126, .7152, .0722] };
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('width', '0'); svg.setAttribute('height', '0'); svg.style.position = 'absolute';
  svg.innerHTML = Object.entries(MAT).map(([k, m]) => `<filter id="rt-cvd-${k}" color-interpolation-filters="linearRGB"><feColorMatrix type="matrix" values="${[0, 1, 2].map(r => `${m[r * 3]} ${m[r * 3 + 1]} ${m[r * 3 + 2]} 0 0`).join(' ')} 0 0 0 1 0"/></filter>`).join('');
  document.body.appendChild(svg);
  let sim = 'none', bar = null;
  function view(k) {
    if (!MAT[k] && k !== 'none') throw new Error('See it as: none, protan, deutan, tritan or achroma');
    sim = k; cv.style.filter = k === 'none' ? '' : `url(#rt-cvd-${k})`;
    if (k === 'none') { bar?.remove(); bar = null; return; }
    if (!bar) { bar = document.createElement('div'); bar.className = 'weave-bar cvd-bar'; document.body.appendChild(bar); bar.addEventListener('click', e => { if (e.target.closest('button')) view('none'); }); }
    bar.innerHTML = `<span>Seeing it ${k === 'achroma' ? 'with no colour' : `as ${SIMS.find(s => s[0] === k)[1].toLowerCase()} people do`}</span><button class="btn">Back to normal</button>`;
    const r = cv.getBoundingClientRect(); bar.style.left = Math.max(8, r.left + 8) + 'px'; bar.style.top = Math.max(8, r.top + 8) + 'px';
  }

  COMMANDS.push({ group: 'View', label: 'Check contrast…', keys: [], run: () => open(selLayers().filter(L => L.type === 'text').map(L => L.id)) },
    ...SIMS.map(([k, v]) => ({ group: 'View', label: k === 'none' ? 'See it in normal colour' : `See it as: ${v.toLowerCase()}`, keys: [], run: () => view(k) })));
  (window.LAYER_MENU ||= []).push(L => L?.type === 'text' ? [{ label: 'Check contrast…', act: () => open(selLayers().filter(x => x.type === 'text').map(x => x.id)) }] : []);
  const find = x => { const L = S.layers.find(l => String(l.id) === String(x) || l.name === x); if (!L) throw new Error(`No layer ${JSON.stringify(x)}`); return L.id; };
  LIVE.ops.check_contrast = async a => {
    a ||= {}; const level = a.level || 'AA', ids = (a.layers || []).map(find), rows = check(ids.length ? ids : null, level); let fixed = 0;
    if (a.fix) { for (const r of rows) if (!r.none && !r.pass && r.fix && !r.L.keys?.fill?.length) { applyFix(r); fixed++; } if (fixed) { commit(); refresh(true); } }
    const after = a.fix && fixed ? check(ids.length ? ids : null, level) : rows;
    return { ok: true, level, fixed, layers: after.map(r => r.none ? { layer: r.L.id, name: r.L.name, measured: false } : { layer: r.L.id, name: r.L.name, words: words(r.L), size: Math.round(r.size), large: r.large,
      colour: hexOf(r.m.fg), behind: hexOf(r.m.bg), contrast: +r1(r.m.worst), typical: +r1(r.m.typical), needs: r.need, passes: r.pass, fix: r.fix?.hex || null }) };
  };
  LIVE.ops.colour_blind_view = async a => { view(a?.as || 'none'); return { ok: true, as: sim }; };
  return { check, open, view, ratio, lum, get sim() { return sim; } };
})();
