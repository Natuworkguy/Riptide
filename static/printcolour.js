// Print colours: see colours as they will print, and make PDFs in the printer's inks (CMYK). View > Proof print
// colours shows the canvas as it would come off the press (bright screen colours that inks cannot reach go duller,
// as they will on paper), and Mark colours that cannot print paints those places grey, so they can be changed
// before printing. Edit > Print colours… loads the printer's or print shop's colour profile (.icc or .icm, as they
// give them) and picks how colours out of reach are brought in: Perceptual (everything moves a little, so shades
// keep their steps) or Relative (colours that print stay exactly as they are, the rest go to the nearest that
// prints). With no profile loaded it uses a plain standard press, as a guide only. The profile is saved with the
// project. File > Export for print in CMYK makes the PDF with every colour in the printer's inks, the profile inside
// it so the print shop knows what it was made for, with bleed and crop marks. Agents use print_colours.
const PrintColour = (() => {
  Pages.SHARED.add('print');
  const cfg = () => (S.print ||= { intent: 0, warn: false });
  let proof = false, P = null, Pkey = null, LUT = null, LKEY = null;

  // ----- the profile, or a plain standard press as a guide -----
  const fromB64 = s => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };
  const toB64 = u => { let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
  function profile() {
    const c = cfg(); if (!c.data) return null; if (Pkey === c.data) return P;
    try { P = Icc.parse(fromB64(c.data)); } catch (e) { console.warn('print profile', e); P = null; } Pkey = c.data; return P;
  }
  // the standard press: inks laid by a simple model with some dot gain and a paper that is not quite white
  const PLAIN = {
    // black from how dark the colour is, then cyan, magenta and yellow found so the inks print it (or as near as they can)
    toInks(rgb) { const c = rgb.map(v => 1 - v / 255), k0 = Math.min(...c), k = Math.max(0, k0 - 0.2) / 0.8 * 0.92, d = 1 - k;
      let x = c.map(v => d > 0 ? Math.max(0, Math.min(1, (v - k) / d)) : 0); const want = rgb.map(v => v / 255), err = q => PLAIN.raw([...q, k]).map((v, i) => v - want[i]);
      for (let it = 0; it < 12; it++) { const e = err(x), J = [0, 1, 2].map(j => { const y = x.slice(); y[j] += 1e-3; const f = err(y); return f.map((v, i) => (v - e[i]) / 1e-3); });
        // three by three, solved directly; a little damping keeps it steady where an ink runs out
        const A = [0, 1, 2].map(i => [0, 1, 2].map(j => J[j][i] + (i === j ? 1e-3 : 0))), det = M => M[0][0] * (M[1][1] * M[2][2] - M[1][2] * M[2][1]) - M[0][1] * (M[1][0] * M[2][2] - M[1][2] * M[2][0]) + M[0][2] * (M[1][0] * M[2][1] - M[1][1] * M[2][0]);
        const D = det(A); if (!D) break; const step = [0, 1, 2].map(j => det(A.map((row, i) => row.map((v, q) => (q === j ? e[i] : v)))) / D);
        x = x.map((v, j) => Math.max(0, Math.min(1, v - Math.max(-0.25, Math.min(0.25, step[j]))))); }
      return [...x, k]; },
    raw([c, m, y, k]) { const g = v => v + 0.3 * v * (1 - v);
      [c, m, y, k] = [c, m, y, k].map(g);
      return [(1 - .95 * c) * (1 - .12 * m) * (1 - .04 * y) * (1 - .92 * k), (1 - .30 * c) * (1 - .92 * m) * (1 - .06 * y) * (1 - .92 * k), (1 - .06 * c) * (1 - .28 * m) * (1 - .90 * y) * (1 - .92 * k)].map(v => Math.pow(Math.max(0, Math.min(1, v * 0.96 + 0.015)), 1 / 1.15)); },
    fromInks(ink) { return PLAIN.raw(ink).map(v => Math.round(v * 255)); },
  };
  const toInks = (rgb, intent = cfg().intent ? 1 : 0) => { const p = profile(); return p && p.channels === 4 ? Icc.toInks(p, rgb, intent) : PLAIN.toInks(rgb); };
  const fromInks = ink => { const p = profile(); return p && p.channels === 4 ? Icc.fromInks(p, ink, 1) : PLAIN.fromInks(ink); };
  const name = () => profile()?.name || 'Standard press (a guide only)';

  // ----- every screen colour worked out once, on a grid, then looked up -----
  const N = 33;
  function tables() {
    const key = `${cfg().data ? cfg().data.length + ':' + cfg().data.slice(-64) : 'plain'}|${cfg().intent}`; if (LUT && LKEY === key) return LUT;
    const proofT = new Uint8ClampedArray(N * N * N * 3), inkT = new Uint8ClampedArray(N * N * N * 4), warnT = new Uint8Array(N * N * N);
    // the darkest the inks print: shown as the screen's black (as paper is shown as its white), and every colour set on
    // that scale before asking whether it prints, so black and dark colours are not marked for being a little lighter
    const W = [0.9642, 1, 0.8249], K = Icc.rgbToXYZ(fromInks(toInks([0, 0, 0], 1))), X = Icc.rgbToXYZ, R = Icc.xyzToRGB;
    const show = rgb => R(X(rgb).map((v, i) => (v - K[i]) / (1 - K[i] / W[i]))), onScale = rgb => R(X(rgb).map((v, i) => K[i] + v * (1 - K[i] / W[i])));
    for (let r = 0; r < N; r++) for (let g = 0; g < N; g++) for (let b = 0; b < N; b++) {
      const rgb = [r, g, b].map(v => Math.round(v * 255 / (N - 1))), ink = toInks(rgb), back = show(fromInks(ink)), i = (r * N + g) * N + b;
      proofT.set(back, i * 3); inkT.set(ink.map(v => Math.round(v * 255)), i * 4);
      // whether it can print: there and back the exact way (relative), as near as the inks get
      const want = onScale(rgb); warnT[i] = Icc.dE(want, fromInks(toInks(want, 1))) > 8 ? 1 : 0; }
    LUT = { proofT, inkT, warnT }; LKEY = key; return LUT;
  }
  // a picture's pixels (RGBA) through a table, between its grid points
  function lookup(T, ch, r, g, b, out, o) {
    const s = (N - 1) / 255, x = r * s, y = g * s, z = b * s, i = Math.min(N - 2, x | 0), j = Math.min(N - 2, y | 0), k = Math.min(N - 2, z | 0), fx = x - i, fy = y - j, fz = z - k;
    for (let c = 0; c < ch; c++) { const at = (a, bb, cc) => T[((a * N + bb) * N + cc) * ch + c];
      const c00 = at(i, j, k) * (1 - fx) + at(i + 1, j, k) * fx, c01 = at(i, j, k + 1) * (1 - fx) + at(i + 1, j, k + 1) * fx, c10 = at(i, j + 1, k) * (1 - fx) + at(i + 1, j + 1, k) * fx, c11 = at(i, j + 1, k + 1) * (1 - fx) + at(i + 1, j + 1, k + 1) * fx;
      out[o + c] = (c00 * (1 - fy) + c10 * fy) * (1 - fz) + (c01 * (1 - fy) + c11 * fy) * fz; }
  }
  function proofPixels(d) {
    const { proofT, warnT } = tables(), warn = cfg().warn, s = (N - 1) / 255;
    for (let i = 0; i < d.length; i += 4) { if (warn && warnT[((Math.round(d[i] * s) * N + Math.round(d[i + 1] * s)) * N) + Math.round(d[i + 2] * s)]) { d[i] = d[i + 1] = d[i + 2] = 128; continue; } lookup(proofT, 3, d[i], d[i + 1], d[i + 2], d, i); }
  }
  // RGB bytes (3 a pixel) as CMYK bytes (4 a pixel)
  function cmykOf(rgb) { const { inkT } = tables(), out = new Uint8Array(rgb.length / 3 * 4), tmp = new Float64Array(4);
    for (let i = 0, j = 0; i < rgb.length; i += 3, j += 4) { lookup(inkT, 4, rgb[i], rgb[i + 1], rgb[i + 2], tmp, 0); out[j] = tmp[0] + .5; out[j + 1] = tmp[1] + .5; out[j + 2] = tmp[2] + .5; out[j + 3] = tmp[3] + .5; } return out; }

  // ----- the canvas shown as it prints -----
  const drawn = renderScene;
  renderScene = function (c, ...rest) {
    const r = drawn.call(this, c, ...rest);
    if (proof && c === ctx && !(typeof exporting !== 'undefined' && exporting)) { try { const im = c.getImageData(0, 0, c.canvas.width, c.canvas.height); proofPixels(im.data); c.putImageData(im, 0, 0); } catch (e) { console.warn('proof', e); } }
    return r;
  };
  function setProof(v) { proof = v == null ? !proof : !!v; render(); status(proof ? `Proofing as ${name()}${cfg().warn ? ', colours that cannot print marked grey' : ''}` : 'Proofing off'); return proof; }
  function setWarn(v) { cfg().warn = v == null ? !cfg().warn : !!v; if (cfg().warn && !proof) proof = true; render(); return cfg().warn; }

  // ----- the PDF in inks -----
  async function inflate(bytes) { const s = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate')); return new Uint8Array(await new Response(s).arrayBuffer()); }
  async function deflate(bytes) { const s = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate')); return new Uint8Array(await new Response(s).arrayBuffer()); }
  async function pagesToInks(pages) { for (const p of pages) { if (p.cmyk) continue; p.data = await deflate(cmykOf(await inflate(p.data))); p.cmyk = true; } }
  const intentFor = () => { const p = profile(); return p && p.channels === 4 ? { name: p.name, bytes: p.bytes } : null; };

  // ----- the window -----
  const esc = s => String(s ?? '').replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
  function open() {
    const w = document.createElement('div'); w.className = 'modal-wrap';
    const draw = () => { const p = profile(), c = cfg();
      w.innerHTML = `<div class="modal printcol"><h3>Print colours</h3>
        <div class="pc-row"><span>Profile</span><b>${esc(name())}</b></div>
        ${p ? `<div class="pc-row"><span>Inks</span><span>${esc(p.space)}${p.channels !== 4 ? ' (only CMYK profiles are used)' : ''}</span></div>` : '<p class="pc-note">Load the profile your printer or print shop gives you for the real thing.</p>'}
        <div class="pc-row"><span>Out of reach</span><select class="mfield" data-k="intent"><option value="0" ${c.intent ? '' : 'selected'}>Perceptual: everything moves a little</option><option value="1" ${c.intent ? 'selected' : ''}>Relative: printable colours stay exact</option></select></div>
        <div class="pc-flags"><label><input type="checkbox" data-k="proof" ${proof ? 'checked' : ''}> Proof on the canvas</label><label><input type="checkbox" data-k="warn" ${c.warn ? 'checked' : ''}> Mark colours that cannot print</label></div>
        <div class="mbtns">${c.data ? '<button class="btn" data-a="plain">Use the standard press</button>' : ''}<button class="btn" data-a="load">Load a profile…</button><button class="btn primary" data-a="close">Done</button></div></div>`; };
    draw(); document.body.appendChild(w);
    w.addEventListener('pointerdown', e => { if (e.target === w) w.remove(); });
    w.addEventListener('change', e => { const k = e.target.dataset.k; if (!k) return;
      if (k === 'intent') { cfg().intent = +e.target.value; commit(); render(); }
      if (k === 'proof') setProof(e.target.checked); if (k === 'warn') { setWarn(e.target.checked); commit(); } draw(); });
    w.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (!b) return;
      if (b.dataset.a === 'close') return w.remove();
      if (b.dataset.a === 'plain') { delete cfg().data; delete cfg().name; commit(); render(); draw(); return; }
      if (b.dataset.a === 'load') { const f = Object.assign(document.createElement('input'), { type: 'file', accept: '.icc,.icm' });
        f.onchange = async () => { const file = f.files[0]; if (!file) return; try { load(new Uint8Array(await file.arrayBuffer())); commit(); render(); status(`Print colours: ${name()}`); } catch (err) { UI.alert('Print colours', `${file.name} could not be used: ${err.message}`); } draw(); }; f.click(); } });
  }
  function load(bytes) { const p = Icc.parse(bytes); if (p.channels !== 4) throw new Error(`it is a ${p.space} profile; a CMYK one is needed`); cfg().data = toB64(bytes); cfg().name = p.name; return p; }
  COMMANDS.push({ group: 'View', label: 'Proof print colours', keys: [], run: () => setProof() });
  COMMANDS.push({ group: 'View', label: 'Mark colours that cannot print', keys: [], run: () => { setWarn(); commit(); } });
  COMMANDS.push({ group: 'Edit', label: 'Print colours…', keys: [], run: open });
  COMMANDS.push({ group: 'File', label: 'Export for print in CMYK (PDF with bleed and crop marks, 300 dpi)…', keys: [], run: async () => {
    const v = await UI.prompt(`Bleed round each page, in millimetres (3 is usual; 0 for none). Inks: ${name()}`, '3', 'Export'); if (v == null) return;
    const mm = parseFloat(v); if (!(mm >= 0 && mm <= 20)) return status('Give a bleed from 0 to 20 mm');
    return Pdf.exportNow(1, { bleed: mm, marks: true, dpi: 300, cmyk: true });
  } });

  // ----- for agents -----
  Object.assign(LIVE.ops, {
    print_colours: a => {
      a ||= {};
      if (a.profile_base64) { load(fromB64(a.profile_base64)); }
      if (a.standard) { delete cfg().data; delete cfg().name; }
      if (a.intent != null) cfg().intent = /^rel/i.test(String(a.intent)) || a.intent === 1 ? 1 : 0;
      if (a.mark != null) cfg().warn = !!a.mark;
      if (a.proof != null) proof = !!a.proof;
      if (a.profile_base64 || a.standard || a.intent != null || a.mark != null) commit(); render();
      const out = { ok: true, profile: name(), intent: cfg().intent ? 'relative' : 'perceptual', proofing: proof, marking: !!cfg().warn };
      if (Array.isArray(a.colours || a.colors)) { const T = tables(), s = (N - 1) / 255;
        out.colours = (a.colours || a.colors).map(h => { const rgb = [1, 3, 5].map(i => parseInt(String(resolveColor(h) || h).replace('#', '').padEnd(6, '0').slice(i - 1, i + 1), 16) || 0), ink = toInks(rgb), back = new Float64Array(3);
          lookup(T.proofT, 3, rgb[0], rgb[1], rgb[2], back, 0);
          return { colour: h, cmyk: ink.map(v => Math.round(v * 100)), shows_as: '#' + Array.from(back, v => Math.round(v).toString(16).padStart(2, '0')).join(''), can_print: !T.warnT[((Math.round(rgb[0] * s) * N + Math.round(rgb[1] * s)) * N) + Math.round(rgb[2] * s)] }; }); }
      return out;
    },
  });
  return { setProof, setWarn, open, load, toInks, fromInks, cmykOf, pagesToInks, intentFor, name, get proofing() { return proof; } };
})();
