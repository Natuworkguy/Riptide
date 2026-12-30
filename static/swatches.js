// Swatches: the project's named colours (its colour constants) to and from the swatch files designers pass round:
// swatch exchange files (.ase), colour swatch files (.aco), palette lists (lines of red, green, blue and a name, as
// .gpl files hold) and CSS (--name: #hex). Load swatches… in the Colours panel adds each colour of a file under its own
// name (CMYK colours come through the print colours' profile, so they look as they print; Lab colours as measured),
// and Save swatches writes the project's colours as a swatch exchange file. Colours from a picture picks the few colours a photo or picture is made of,
// most used first, as new named colours. Agents use swatches.
const Swatches = (() => {
  const enc = new TextEncoder();
  const hex = rgb => '#' + rgb.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
  const rgbOf = h => { const s = String(resolveColor(h) || h).replace('#', ''), f = s.length === 3 ? s.split('').map(c => c + c).join('') : s.padEnd(6, '0').slice(0, 6); return [0, 2, 4].map(i => parseInt(f.slice(i, i + 2), 16) || 0); };
  const cmyk = (c, m, y, k) => hex(typeof PrintColour !== 'undefined' ? PrintColour.fromInks([c, m, y, k]) : [255 * (1 - c) * (1 - k), 255 * (1 - m) * (1 - k), 255 * (1 - y) * (1 - k)]);
  const lab = (L, a, b) => hex(typeof Icc !== 'undefined' ? Icc.xyzToRGB(Icc.labToXYZ([L, a, b])) : [L * 2.55, L * 2.55, L * 2.55]);
  const hsb = (h, s, v) => { const f = n => { const k = (n + h / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); }; return hex([f(5), f(3), f(1)].map(x => x * 255)); };

  // ----- reading -----
  function readAse(u) {
    const dv = new DataView(u.buffer, u.byteOffset, u.byteLength); if (String.fromCharCode(...u.subarray(0, 4)) !== 'ASEF') throw new Error('it is not a swatch exchange file');
    const n = dv.getUint32(8), out = []; let p = 12, group = '';
    for (let i = 0; i < n && p + 6 <= u.length; i++) { const ty = dv.getUint16(p), len = dv.getUint32(p + 2), q = p + 6; p = q + len;
      if (ty === 0xC002) { group = ''; continue; }
      const nl = dv.getUint16(q); let name = ''; for (let j = 0; j < nl - 1; j++) name += String.fromCharCode(dv.getUint16(q + 2 + 2 * j));
      if (ty === 0xC001) { group = name; continue; } if (ty !== 0x0001) continue;
      const r = q + 2 + 2 * nl, model = String.fromCharCode(...u.subarray(r, r + 4)), f = k => dv.getFloat32(r + 4 + 4 * k);
      const col = model === 'RGB ' ? hex([f(0), f(1), f(2)].map(v => v * 255)) : model === 'CMYK' ? cmyk(f(0), f(1), f(2), f(3)) : model === 'LAB ' ? lab(f(0) * 100, f(1), f(2)) : model === 'Gray' ? hex([f(0), f(0), f(0)].map(v => v * 255)) : null;
      if (col) out.push({ name: name || `${group || 'swatch'} ${out.length + 1}`, colour: col }); }
    return out;
  }
  function readAco(u) {
    // each colour is a kind and four numbers: RGB, HSB, CMYK (0 for full ink), Lab, or grey (10000 for black)
    const dv = new DataView(u.buffer, u.byteOffset, u.byteLength), one = (sp, w, x, y, z) => sp === 0 ? hex([w, x, y].map(v => v / 257)) : sp === 1 ? hsb(w / 65536 * 360, x / 65535, y / 65535)
      : sp === 2 ? cmyk(...[w, x, y, z].map(v => 1 - v / 65535)) : sp === 7 ? lab(w / 100, (x << 16 >> 16) / 100, (y << 16 >> 16) / 100) : sp === 8 ? hex([1, 1, 1].map(() => 255 * (1 - w / 10000))) : null;
    let p = 0, out = [];
    while (p + 4 <= u.length) { const ver = dv.getUint16(p), n = dv.getUint16(p + 2); p += 4; if (ver !== 1 && ver !== 2) break; const list = [];
      for (let i = 0; i < n && p + 10 <= u.length; i++) { const sp = dv.getUint16(p), w = dv.getUint16(p + 2), x = dv.getUint16(p + 4), y = dv.getUint16(p + 6), z = dv.getUint16(p + 8); p += 10;
        let name = ''; if (ver === 2) { const len = dv.getUint32(p); p += 4; for (let j = 0; j < len; j++) { const c = dv.getUint16(p + 2 * j); if (c) name += String.fromCharCode(c); } p += 2 * len; }
        const col = one(sp, w, x, y, z); if (col) list.push({ name, colour: col }); }
      out = ver === 2 || !out.length ? list.map((q, i) => ({ name: q.name || out[i]?.name || `swatch ${i + 1}`, colour: q.colour })) : out; if (ver === 2) break; }
    return out;
  }
  function readText(s) {
    const out = [];
    // a palette list: a line for each colour, its red, green and blue (0 to 255) and a name
    for (const l of s.split(/\r?\n/)) { const m = /^\s*(\d{1,3})\s+(\d{1,3})\s+(\d{1,3})(?:\s+(.*))?$/.exec(l); if (m && [m[1], m[2], m[3]].every(v => +v <= 255)) out.push({ name: (m[4] || '').trim() || `swatch ${out.length + 1}`, colour: hex([+m[1], +m[2], +m[3]]) }); }
    if (out.length) return out;
    for (const m of s.matchAll(/--([\w-]+)\s*:\s*(#[0-9a-f]{3,8}\b|rgba?\([^)]*\))/gi)) { let c = m[2]; if (/^rgb/i.test(c)) { const v = c.match(/[\d.]+/g).map(Number); c = hex(v.slice(0, 3)); } out.push({ name: m[1], colour: c.length > 7 ? c.slice(0, 7) : c }); }
    if (!out.length) for (const m of s.matchAll(/#[0-9a-f]{6}\b/gi)) out.push({ name: `swatch ${out.length + 1}`, colour: m[0] });
    return out;
  }
  function read(bytes, name = '') {
    const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes), ext = (/\.(\w+)$/.exec(name)?.[1] || '').toLowerCase();
    if (ext === 'ase' || String.fromCharCode(...u.subarray(0, 4)) === 'ASEF') return readAse(u);
    if (ext === 'aco') return readAco(u);
    return readText(new TextDecoder().decode(u));
  }
  // ----- into the project's colours, each under a name of its own -----
  const slug = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').replace(/^(\d)/, 'c-$1') || 'swatch';
  function add(list) {
    const vars = (S.vars ||= {}), made = [];
    for (const q of list) { let n = slug(q.name), k = 2; const base = n; while (vars[n] && vars[n].toLowerCase() !== q.colour.toLowerCase()) n = `${base}-${k++}`; if (vars[n]) continue; vars[n] = q.colour.toLowerCase(); made.push(n); }
    return made;
  }
  // ----- writing -----
  function writeAse(name) {
    const parts = [], vars = Object.entries(S.vars || {}), str = s => { const t = String(s); const b = new Uint8Array(2 + 2 * (t.length + 1)), dv = new DataView(b.buffer); dv.setUint16(0, t.length + 1); for (let i = 0; i < t.length; i++) dv.setUint16(2 + 2 * i, t.charCodeAt(i)); return b; };
    const block = (ty, body) => { const h = new Uint8Array(6), dv = new DataView(h.buffer); dv.setUint16(0, ty); dv.setUint32(2, body.length); parts.push(h, body); };
    const cat = (...a) => { const n = a.reduce((s, x) => s + x.length, 0), o = new Uint8Array(n); let p = 0; for (const x of a) { o.set(x, p); p += x.length; } return o; };
    block(0xC001, str(name)); for (const [n, c] of vars) { const v = new Uint8Array(4 + 12 + 2), dv = new DataView(v.buffer); v.set(enc.encode('RGB '), 0); rgbOf(c).forEach((x, i) => dv.setFloat32(4 + 4 * i, x / 255)); dv.setUint16(16, 2); block(0x0001, cat(str(n), v)); }
    block(0xC002, new Uint8Array(0));
    const head = new Uint8Array(12), dv = new DataView(head.buffer); head.set(enc.encode('ASEF'), 0); dv.setUint16(4, 1); dv.setUint16(6, 0); dv.setUint32(8, vars.length + 2);
    return cat(head, ...parts);
  }

  // ----- the few colours a picture is made of: k-means in Lab, from a small copy -----
  function fromPicture(img, k = 6) {
    const W = 96, H = Math.max(1, Math.round(W * (img.naturalHeight || img.height || 1) / (img.naturalWidth || img.width || 1))), c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, W, H); const d = g.getImageData(0, 0, W, H).data, px = [];
    for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200) px.push(Icc.lab([d[i], d[i + 1], d[i + 2]]));
    if (px.length < k) throw new Error('the picture has too few pixels to pick colours from');
    // spread-out starting colours (each the farthest from those picked), then settle
    const C = [px[Math.floor(px.length / 2)]]; while (C.length < k) { let best = null, bd = -1; for (let i = 0; i < px.length; i += 3) { const p = px[i], dd = Math.min(...C.map(q => (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2)); if (dd > bd) { bd = dd; best = p; } } C.push(best.slice()); }
    let lab0 = new Int32Array(px.length);
    for (let it = 0; it < 12; it++) { const s = C.map(() => [0, 0, 0, 0]);
      px.forEach((p, i) => { let bi = 0, bd = Infinity; C.forEach((q, j) => { const dd = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2; if (dd < bd) { bd = dd; bi = j; } }); lab0[i] = bi; const S2 = s[bi]; S2[0] += p[0]; S2[1] += p[1]; S2[2] += p[2]; S2[3]++; });
      s.forEach((S2, j) => { if (S2[3]) C[j] = [S2[0] / S2[3], S2[1] / S2[3], S2[2] / S2[3]]; }); }
    const counts = C.map((_, j) => lab0.reduce((n, v) => n + (v === j ? 1 : 0), 0));
    return C.map((q, j) => ({ colour: hex(Icc.xyzToRGB(Icc.labToXYZ(q))), share: counts[j] / px.length })).filter(q => q.share > 0.005).sort((a, b) => b.share - a.share);
  }

  // ----- in the Colours panel -----
  const save1 = (bytes, file, type) => { const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([bytes], { type })), download: file }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); };
  const pname = () => (typeof projectName !== 'undefined' && projectName) || 'Riptide colours';
  const rv = renderVars;
  renderVars = function (...a) { const r = rv.apply(this, a); const box = document.getElementById('avars'); if (box && !box.querySelector('.swbar')) box.insertAdjacentHTML('beforeend', `<div class="btnrow swbar"><button class="tb small" data-sw="load" title="Swatch exchange (.ase), colour swatch (.aco), palette list (.gpl, .txt) or CSS files">Load swatches…</button>${Object.keys(S.vars || {}).length ? '<button class="tb small" data-sw="save">Save swatches</button>' : ''}${pictureNow() ? '<button class="tb small" data-sw="pic" title="The colours the picked picture is made of">Colours from the picture</button>' : ''}</div>`); return r; };
  const pictureNow = () => { const L = typeof cur === 'function' ? cur() : null; return L && L.type === 'image' && S.assets?.[L.p.asset] ? L : null; };
  document.getElementById('avars')?.addEventListener('click', async e => { const b = e.target.closest('[data-sw]'); if (!b) return; e.stopPropagation();
    try {
      if (b.dataset.sw === 'load') { const f = Object.assign(document.createElement('input'), { type: 'file', accept: '.ase,.aco,.gpl,.css,.txt' });
        f.onchange = async () => { const file = f.files[0]; if (!file) return; try { const made = add(read(new Uint8Array(await file.arrayBuffer()), file.name)); commit(); refresh(); status(made.length ? `Added ${made.length} colour${made.length > 1 ? 's' : ''} from ${file.name}` : `${file.name} had no colours that are not here already`); } catch (err) { UI.alert('Load swatches', `${file.name} could not be read: ${err.message}`); } }; f.click(); }
      if (b.dataset.sw === 'save') { const nm = pname(); save1(writeAse(nm), `${nm}.ase`, 'application/octet-stream'); status(`Saved ${nm}.ase`); }
      if (b.dataset.sw === 'pic') { const L = pictureNow(); const list = fromPicture(imageFor(L.p.asset)); const made = add(list.map((q, i) => ({ name: `${L.name} ${i + 1}`, colour: q.colour }))); commit(); refresh(); status(`Added ${made.length} colours from ${L.name}, most used first`); }
    } catch (err) { status(err.message || String(err)); } });

  // ----- for agents -----
  Object.assign(LIVE.ops, {
    swatches: async a => {
      a ||= {};
      if (a.file_base64) { const b = atob(a.file_base64), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); const list = read(u, a.name || ''); const made = add(list); commit(); refresh(); return { ok: true, read: list.length, added: made, colours: S.vars }; }
      if (a.text) { const made = add(readText(String(a.text))); commit(); refresh(); return { ok: true, added: made, colours: S.vars }; }
      if (a.from_picture) { const L = S.layers.find(l => String(l.id) === String(a.from_picture) || l.name === a.from_picture); if (!L || L.type !== 'image') throw new Error(`No picture layer ${a.from_picture}`);
        const im = imageFor(L.p.asset); if (!im.complete) await new Promise(r => im.addEventListener('load', r, { once: true }));
        const list = fromPicture(im, Math.max(2, Math.min(12, +a.count || 6))); const made = a.add === false ? [] : add(list.map((q, i) => ({ name: `${a.prefix || L.name} ${i + 1}`, colour: q.colour }))); if (made.length) { commit(); refresh(); }
        return { ok: true, colours: list.map(q => ({ colour: q.colour, share: Math.round(q.share * 100) })), added: made }; }
      if (a.save) { const nm = a.title || pname(), bytes = writeAse(nm); let s = ''; for (const x of bytes) s += String.fromCharCode(x); return { ok: true, format: 'ase', file_base64: btoa(s), colours: Object.keys(S.vars || {}).length }; }
      return { ok: true, colours: S.vars || {} };
    },
  });
  return { read, add, writeAse, fromPicture };
})();
