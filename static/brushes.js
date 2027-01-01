// Brushes of your own for the paint tools: a picture as a brush (its dark parts paint), or the sampled brushes of a
// brush file (.abr) another painting program saved. Each is stamped along the stroke in the paint colour, as far
// apart as its Spacing, turned to its Angle or with the stroke, scattered round the line and varied in size if
// asked, so a leaf, a star, a splatter or a texture paints like the built-in tips. They are kept in the project
// (as their own small pictures), so strokes made with them replay the same anywhere. The paint bar's Tip menu lists
// them under Your brushes, with Brush from a picture…, Load brush files… and Brush settings…. Agents use brushes and
// paint with tip "b:<id>".
const Brushes = (() => {
  const MAX = 384;                                   // the longest side a brush is kept at
  const list = () => S.brushes || [];
  const byTip = v => typeof v === 'string' && v.startsWith('b:') ? list().find(b => b.id === v.slice(2)) : null;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  // a brush's shape as a mask: alpha from its own bytes, kept so it never waits for a picture to load
  const MASK = new Map();
  function mask(B) {
    let m = MASK.get(B.id); if (m && m.sig === B.a.length) return m.c;
    const a = Uint8Array.from(atob(B.a), c => c.charCodeAt(0)), c = document.createElement('canvas'); c.width = B.w; c.height = B.h;
    const g = c.getContext('2d'), img = g.createImageData(B.w, B.h); for (let i = 0; i < a.length; i++) { img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = 255; img.data[i * 4 + 3] = a[i]; }
    g.putImageData(img, 0, 0); MASK.set(B.id, { c, sig: B.a.length }); return c;
  }
  // the stamp at a size (its longest side) in a colour
  function tip(B, size, color) {
    const m = mask(B), k = size / Math.max(B.w, B.h), w = Math.max(1, Math.round(B.w * k)), h = Math.max(1, Math.round(B.h * k)), c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(m, 0, 0, w, h); g.globalCompositeOperation = 'source-in'; g.fillStyle = color; g.fillRect(0, 0, w, h); return c;
  }
  window.BRUSH_TIPS = {
    list: () => list().map(B => ['b:' + B.id, B.name]),
    // the brush's settings as a stroke keeps them
    settings: v => { const B = byTip(v); return B ? { spacing: B.spacing, angle: B.angle, follow: B.follow, scatter: B.scatter, jitter: B.jitter, spin: B.spin } : null; },
    get: (v, kept) => { const B = byTip(v); if (!B) return null; const o = { ...B, ...(kept || {}) };
      return { tip: (size, color) => tip(B, size, color), spacing: clamp(+o.spacing || .25, .02, 3), angle: +o.angle || 0, follow: !!o.follow, scatter: clamp(+o.scatter || 0, 0, 3), jitter: clamp(+o.jitter || 0, 0, 1), spin: clamp(+o.spin || 0, 0, 180) }; },
    menu: cur => [{ value: '__pic', label: 'Brush from a picture…', group: 'More', run: () => fromPictureMenu() }, { value: '__abr', label: 'Load brush files…', group: 'More', run: () => loadFiles() },
      ...(byTip(cur) ? [{ value: '__set', label: `Brush settings: ${byTip(cur).name}…`, group: 'More', run: () => settings(byTip(cur)) }] : [])],
  };

  // ----- making one: from alpha bytes, cropped to what paints and kept small -----
  const id = () => 'br' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  function fromAlpha(a, w, h, name, extra = {}) {
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (a[y * w + x] > 3) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 < 0) throw new Error(`${name} has nothing in it to paint with`);
    const cw = x1 - x0 + 1, ch = y1 - y0 + 1, k = Math.min(1, MAX / Math.max(cw, ch)), W = Math.max(1, Math.round(cw * k)), H = Math.max(1, Math.round(ch * k));
    const src = document.createElement('canvas'); src.width = cw; src.height = ch; const sg = src.getContext('2d'), si = sg.createImageData(cw, ch);
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) { const v = a[(y + y0) * w + x + x0], o = (y * cw + x) * 4; si.data[o + 3] = v; }
    sg.putImageData(si, 0, 0); const dst = document.createElement('canvas'); dst.width = W; dst.height = H; const dg = dst.getContext('2d'); dg.imageSmoothingQuality = 'high'; dg.drawImage(src, 0, 0, W, H);
    const d = dg.getImageData(0, 0, W, H).data, out = new Uint8Array(W * H); for (let i = 0; i < out.length; i++) out[i] = d[i * 4 + 3];
    let bin = ''; for (let i = 0; i < out.length; i += 32768) bin += String.fromCharCode(...out.subarray(i, i + 32768));
    return { id: id(), name: String(name || 'Brush').slice(0, 60), w: W, h: H, a: btoa(bin), spacing: .25, angle: 0, follow: false, scatter: 0, jitter: 0, spin: 0, ...extra };
  }
  // a picture as a brush: its dark parts paint (or its light ones), as solid as its own see-through-ness allows
  function fromPicture(img, name, light = false) {
    const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height, k = Math.min(1, 1024 / Math.max(w, h)), W = Math.round(w * k), H = Math.round(h * k);
    const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'); g.drawImage(img, 0, 0, W, H);
    const d = g.getImageData(0, 0, W, H).data, a = new Uint8Array(W * H);
    for (let i = 0; i < a.length; i++) { const l = (d[i * 4] * .299 + d[i * 4 + 1] * .587 + d[i * 4 + 2] * .114) / 255; a[i] = Math.round((light ? l : 1 - l) * d[i * 4 + 3]); }
    return fromAlpha(a, W, H, name);
  }
  function add(bs) { commit(); S.brushes = [...list(), ...bs]; refresh(); return bs; }

  // ----- brush files (.abr): the sampled brushes in them, in the old layout (versions 1 and 2) and the newer (6 and on) -----
  function readAbr(bytes, base = 'Brush') {
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength); let p = 0;
    const u8 = () => dv.getUint8(p++), i16 = () => { const v = dv.getInt16(p); p += 2; return v; }, i32 = () => { const v = dv.getInt32(p); p += 4; return v; }, tag = () => { const s = String.fromCharCode(...bytes.subarray(p, p + 4)); p += 4; return s; };
    const ver = i16(), sub = i16(), out = [];
    // a sample's picture: raw rows, or rows packed as runs (each row's packed length first)
    const pixels = (w, h, depth, packed) => {
      const bpp = depth >> 3, n = w * h * bpp, raw = new Uint8Array(n);
      if (!packed) { raw.set(bytes.subarray(p, p + n)); p += n; }
      else { const lens = []; for (let y = 0; y < h; y++) lens.push(dv.getUint16(p + y * 2)); p += h * 2; let o = 0;
        for (let y = 0; y < h; y++) { const end = p + lens[y]; while (p < end) { let c = dv.getInt8(p++); if (c === -128) continue; if (c < 0) { const v = bytes[p++]; for (let k = 0; k < 1 - c; k++) raw[o++] = v; } else { raw.set(bytes.subarray(p, p + c + 1), o); o += c + 1; p += c + 1; } } } }
      if (bpp === 1) return raw; const a = new Uint8Array(w * h); for (let i = 0; i < a.length; i++) a[i] = raw[i * 2]; return a;
    };
    if (ver === 1 || ver === 2) {
      for (let k = 0; k < sub; k++) {
        const type = i16(), size = i32(), next = p + size;
        if (type === 2) {
          i32(); const spacing = i16(); let name = '';
          if (ver === 2) { const n = i32(); for (let j = 0; j < n; j++) { const c = dv.getUint16(p); p += 2; if (c) name += String.fromCharCode(c); } }
          u8(); for (let j = 0; j < 4; j++) i16(); const top = i32(), left = i32(), bottom = i32(), right = i32(), depth = i16(), packed = u8();
          const w = right - left, h = bottom - top; if (w > 0 && h > 0 && w * h < 6e7) out.push({ a: pixels(w, h, depth, packed), w, h, name: name || `${base} ${out.length + 1}`, spacing: spacing ? spacing / 100 : .25 });
        }
        p = next;
      }
      return out;
    }
    if (ver < 6) throw new Error(`This brush file is version ${ver}, which is not read here`);
    // the newer layout: tagged sections, the brushes' pictures in the samp one
    while (p + 12 <= bytes.length) {
      const sig = tag(); if (sig !== '8BIM') throw new Error('This brush file is damaged');
      const t = tag(), len = i32(), end = p + len;
      if (t === 'samp') {
        while (p + 4 < end) {
          const size = i32(), next = p + Math.ceil(size / 4) * 4; p += sub === 1 ? 47 : 301;
          const top = i32(), left = i32(), bottom = i32(), right = i32(), depth = i16(), packed = u8(), w = right - left, h = bottom - top;
          if (w > 0 && h > 0 && w * h < 6e7) out.push({ a: pixels(w, h, depth, packed), w, h, name: `${base} ${out.length + 1}`, spacing: .25 });
          p = next;
        }
      }
      p = end;
      if (t === 'samp') break;
    }
    return out;
  }
  function loadBytes(bytes, name) { const got = readAbr(bytes, name.replace(/\.abr$/i, '')); if (!got.length) throw new Error(`${name} has no picture brushes in it`); return add(got.map(b => fromAlpha(b.a, b.w, b.h, b.name, { spacing: b.spacing }))); }
  function loadFiles() {
    return new Promise(res => {
      const inp = Object.assign(document.createElement('input'), { type: 'file', accept: '.abr', multiple: true });
      inp.onchange = async () => { let first = null, n = 0;
        for (const f of inp.files) { try { const bs = loadBytes(new Uint8Array(await f.arrayBuffer()), f.name); n += bs.length; first ||= 'b:' + bs[0].id; } catch (e) { UI.alert('Brush files', e.message); } }
        if (n) status(`Loaded ${n} brush${n > 1 ? 'es' : ''}: they are in the Tip menu under Your brushes`); res(first); };
      inp.click();
    });
  }
  // a picture as a brush, from the picked picture layer or a file
  async function fromPictureMenu() {
    const L = selLayers().find(x => x.type === 'image' && x.p.asset), im = L ? imageFor(L.p.asset) : null;
    if (im && (im.naturalWidth || im.width)) { const B = add([fromPicture(im, L.name)])[0]; status(`${B.name} is a brush now: its dark parts paint`); return 'b:' + B.id; }
    return new Promise(res => {
      const inp = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*' });
      inp.onchange = async () => { const f = inp.files?.[0]; if (!f) return res(null); const im2 = new Image(); im2.src = URL.createObjectURL(f);
        try { await im2.decode(); const B = add([fromPicture(im2, f.name.replace(/\.[^.]+$/, ''))])[0]; status(`${B.name} is a brush now: its dark parts paint`); res('b:' + B.id); } catch (e) { UI.alert('Brush from a picture', e.message); res(null); } finally { URL.revokeObjectURL(im2.src); } };
      inp.click();
    });
  }
  // ----- its settings -----
  function settings(B) {
    const w = document.createElement('div'); w.className = 'modal-wrap';
    const row = (k, label, v, unit, max) => `<label class="brs-row"><span>${label}</span><input type="number" min="0" max="${max}" step="1" data-k="${k}" value="${v}"><em>${unit}</em></label>`;
    w.innerHTML = `<div class="modal brs"><h3>Brush settings</h3><p class="brs-name"></p>
      ${row('spacing', 'Spacing', Math.round((B.spacing ?? .25) * 100), '% of its size', 300)}${row('angle', 'Angle', Math.round(B.angle || 0), '°', 360)}
      <label class="brs-row brs-check"><input type="checkbox" data-k="follow"${B.follow ? ' checked' : ''}> Turn with the stroke</label>
      ${row('spin', 'Turn at random', Math.round(B.spin || 0), '°', 180)}${row('scatter', 'Scatter', Math.round((B.scatter || 0) * 100), '% of its size', 300)}${row('jitter', 'Size varies', Math.round((B.jitter || 0) * 100), '%', 100)}
      <div class="mbtns"><button class="btn" data-a="delete">Delete brush</button><span class="brs-gap"></span><button class="btn primary" data-a="done">Done</button></div></div>`;
    w.querySelector('.brs-name').textContent = B.name; document.body.appendChild(w);
    return new Promise(res => {
      const close = v => { w.remove(); res(v); };
      w.addEventListener('change', e => { const i = e.target, k = i.dataset.k; if (!k) return; commit();
        if (k === 'follow') B.follow = i.checked; else { const v = Math.max(0, +i.value || 0); B[k] = ['spacing', 'scatter', 'jitter'].includes(k) ? v / 100 : v; if (k === 'spacing') B.spacing = Math.max(.02, B.spacing); }
        refresh(); });
      w.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (!b) return; if (b.dataset.a === 'delete') { commit(); S.brushes = list().filter(x => x !== B); if (!S.brushes.length) delete S.brushes; MASK.delete(B.id); refresh(); close('round'); } else close('b:' + B.id); });
      w.addEventListener('pointerdown', e => { if (e.target === w) close('b:' + B.id); });
    });
  }

  // ----- for agents -----
  const info = B => ({ tip: 'b:' + B.id, name: B.name, width: B.w, height: B.h, spacing: B.spacing, angle: B.angle, turn_with_stroke: B.follow, turn_at_random: B.spin, scatter: B.scatter, size_varies: B.jitter });
  LIVE.ops.brushes = async a => {
    a ||= {}; const act = a.action || 'list';
    if (act === 'list') return { ok: true, brushes: list().map(info) };
    if (act === 'from_picture') {
      let im = null, name = a.name || 'Picture brush';
      if (a.layer != null) { const L = S.layers.find(x => (String(x.id) === String(a.layer) || x.name === a.layer) && x.type === 'image'); if (!L) throw new Error(`no picture layer ${JSON.stringify(a.layer)}`); im = imageFor(L.p.asset); name = a.name || L.name; await im?.decode?.().catch(() => {}); }
      else if (a.picture) { im = new Image(); im.src = String(a.picture).startsWith('data:') ? a.picture : `data:image/png;base64,${a.picture}`; await im.decode(); }
      else throw new Error('layer or picture: what to make the brush from');
      const B = add([fromPicture(im, name, !!a.light_paints)])[0]; return { ok: true, ...info(B) };
    }
    if (act === 'load') { const bytes = Uint8Array.from(atob(String(a.file || '')), c => c.charCodeAt(0)); const bs = loadBytes(bytes, a.name || 'Brushes.abr'); return { ok: true, loaded: bs.map(info) }; }
    const B = byTip(String(a.tip || '').startsWith('b:') ? a.tip : 'b:' + a.tip) || list().find(x => x.name === a.tip); if (!B) throw new Error(`no brush ${JSON.stringify(a.tip)}`);
    if (act === 'set') { commit(); for (const [k, v] of [['spacing', 'spacing'], ['angle', 'angle'], ['turn_with_stroke', 'follow'], ['turn_at_random', 'spin'], ['scatter', 'scatter'], ['size_varies', 'jitter']]) if (a[k] != null) B[v] = typeof a[k] === 'boolean' ? a[k] : +a[k];
      B.spacing = Math.max(.02, +B.spacing || .25); refresh(); return { ok: true, ...info(B) }; }
    if (act === 'delete') { commit(); S.brushes = list().filter(x => x !== B); if (!S.brushes.length) delete S.brushes; refresh(); return { ok: true, brushes: list().map(info) }; }
    throw new Error('action is list, from_picture, load, set or delete');
  };
  return { readAbr, fromPicture, fromAlpha, list, settings, loadBytes };
})();
