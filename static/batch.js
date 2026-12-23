// Process pictures like this one: a picture layer's look (its grade, colour wheels, curves, developing, colour work,
// effects, layer styles, LUT and the rest of its own settings) put on other photos, each kept at its own size and
// shape and saved as JPEG, PNG or WebP, one by one or in one zip. What belongs to the layer's own picture, rather
// than to its look, is left behind: where it sits and how big, its crop and straightening, and its healing spots.
// Nothing in the project changes, and nothing is added to it.
const Batch = (() => {
  const PLACE = ['x', 'y', 'w', 'h', 'rotation', 'scale', 'sx', 'sy'];
  const FORMATS = { jpeg: ['JPEG', 'image/jpeg', 'jpg'], png: ['PNG', 'image/png', 'png'], webp: ['WebP', 'image/webp', 'webp'] };
  let opts = { format: 'jpeg', q: .92, long: 0, zip: true };
  const base = n => String(n || 'picture').replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|]+/g, '-').trim() || 'picture';

  // one picture (an Image already decoded) with L's look, as a file's bytes
  async function renderOne(L, im, name, o = opts) {
    const iw = im.naturalWidth, ih = im.naturalHeight; if (!iw || !ih) throw new Error(`${name} has no pixels`);
    const k = o.long > 0 && Math.max(iw, ih) > o.long ? o.long / Math.max(iw, ih) : 1;
    const W = Math.max(1, Math.round(iw * k)), H = Math.max(1, Math.round(ih * k)), id = '__batch';
    const keep = JSON.stringify({ p: L.p, keys: L.keys }), keepParent = L.parent, keepHidden = L.hidden, keepW = S.w, keepH = S.h, was = S.layers.map(X => X.hidden), sel0 = sel;
    const t = Math.max(lin(L), Math.min(lout(L) - 1e-3, time));
    try {
      S.assets[id] = { name, src: im.src, w: iw, h: ih }; im._src = im.src; IMG[id] = im;
      S.layers.forEach(X => { if (X !== L) X.hidden = true; }); delete L.hidden; delete L.parent; sel = null;
      S.w = W; S.h = H;
      Object.assign(L.p, { asset: id, x: W / 2, y: H / 2, w: W, h: H, rotation: 0, scale: 1, sx: 1, sy: 1, straighten: 0 });
      delete L.p.crop; delete L.p.heal; for (const q of [...PLACE, 'straighten']) delete L.keys[q];
      const c = document.createElement('canvas'); c.width = W; c.height = H;
      renderScene(c.getContext('2d'), t, 1, { frame: true, transparent: o.format === 'png' });
      const [, mime, ext] = FORMATS[o.format] || FORMATS.jpeg;
      const blob = await new Promise(r => c.toBlob(r, mime, o.q));
      if (!blob) throw new Error(`This browser cannot write ${FORMATS[o.format]?.[0] || o.format}`);
      return { file: `${base(name)}.${ext}`, blob, w: W, h: H };
    } finally {
      const back = JSON.parse(keep); L.p = back.p; L.keys = back.keys;
      if (keepParent !== undefined) L.parent = keepParent; if (keepHidden === undefined) delete L.hidden; else L.hidden = keepHidden;
      S.layers.forEach((X, i) => { if (X === L) return; if (was[i] === undefined) delete X.hidden; else X.hidden = was[i]; });
      S.w = keepW; S.h = keepH; delete S.assets[id]; delete IMG[id]; sel = sel0;
    }
  }
  const decode = async (src, name) => { const im = new Image(); im.src = src; try { await im.decode(); } catch (_) { throw new Error(`Could not read ${name} as a picture`); } return im; };

  async function run(L, files, o = opts) {
    const done = [], failed = [], used = new Map(), btn = $('#export'), lab = btn?.querySelector('span');
    btn?.classList.add('busy');
    try {
      for (let i = 0; i < files.length; i++) {
        const f = files[i]; if (lab) lab.textContent = `Picture ${i + 1} of ${files.length}`; btn?.style.setProperty('--p', (i / files.length) * 100 + '%');
        const url = URL.createObjectURL(f);
        try {
          const r = await renderOne(L, await decode(url, f.name), f.name, o);
          let n = r.file; const c = used.get(n) || 0; used.set(n, c + 1); if (c) n = n.replace(/(\.[^.]+)$/, ` ${c + 1}$1`);
          done.push({ ...r, file: n });
        } catch (e) { failed.push(`${f.name}: ${e.message}`); }
        finally { URL.revokeObjectURL(url); }
      }
    } finally { btn?.classList.remove('busy'); btn?.style.removeProperty('--p'); if (lab) lab.textContent = 'Export…'; refresh(true, false); }
    if (done.length) {
      if (o.zip && done.length > 1) {
        const parts = await Promise.all(done.map(async d => [d.file, new Uint8Array(await d.blob.arrayBuffer())]));
        save1(new Blob([Cad.zip(parts)], { type: 'application/zip' }), `${base(L.name)} look.zip`);
      } else for (const d of done) save1(d.blob, d.file);
    }
    const msg = `Gave ${done.length} picture${done.length === 1 ? '' : 's'} the look of ${L.name}`;
    if (failed.length) UI.alert(`${failed.length} of ${files.length} could not be done`, failed.join('\n') + (done.length ? `\n\n${msg}.` : ''));
    else status(`${msg}${o.zip && done.length > 1 ? ` in ${base(L.name)} look.zip` : ''}`);
    return { done, failed };
  }

  const picker = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*', multiple: true });
  let pending = null;
  picker.onchange = () => { const files = [...picker.files]; picker.value = ''; const L = pending; pending = null; if (L && files.length) run(L, files); };

  function start(L = cur()) {
    if (!L || L.type !== 'image') return status('Select a picture layer whose look to give other photos');
    const wrap = document.createElement('div'); wrap.className = 'modal-wrap';
    const seg = (k, list) => `<div class="seg">${list.map(([v, t]) => `<button data-k="${k}" data-v="${v}" class="${String(opts[k]) === String(v) ? 'on' : ''}">${t}</button>`).join('')}</div>`;
    const draw = () => {
      wrap.innerHTML = `<div class="modal"><h3>Process pictures like this one</h3>
        <p class="formnote">Pick photos, and each gets the look of ${esc(L.name)}: its grade, colour work, developing, effects and styles. They keep their own size and shape, and the project does not change.</p>
        <div class="form">
          <div class="ff"><label>Save as</label>${seg('format', Object.entries(FORMATS).map(([v, [t]]) => [v, t]))}</div>
          ${opts.format === 'png' ? '' : `<div class="ff"><label>Quality</label>${seg('q', [[.8, 'Medium'], [.92, 'High'], [1, 'Maximum']])}</div>`}
          <div class="ff"><label>Long edge</label>${seg('long', [[0, 'As it is'], [3840, '3840'], [2048, '2048'], [1080, '1080']])}</div>
          <div class="ff"><label>Files</label>${seg('zip', [[true, 'One zip'], [false, 'One by one']])}</div>
        </div>
        <div class="mbtns"><button class="btn" data-c>Cancel</button><button class="btn primary" data-ok>Pick photos…</button></div></div>`;
    };
    draw(); document.body.appendChild(wrap);
    const close = () => { wrap.remove(); removeEventListener('keydown', key, true); };
    wrap.addEventListener('click', e => {
      if (e.target === wrap) return close();
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.k) { const v = b.dataset.v; opts = { ...opts, [b.dataset.k]: v === 'true' ? true : v === 'false' ? false : isNaN(+v) ? v : +v }; draw(); }
      else if (b.dataset.c !== undefined) close();
      else if (b.dataset.ok !== undefined) { close(); pending = L; picker.click(); }
    });
    const key = e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    addEventListener('keydown', key, true);
  }

  const addCmd = (group, label, keys, run_) => { const c = { group, label, keys: keys ? keys.split('|') : [], run: run_ }; COMMANDS.push(c); for (const k of c.keys) BINDINGS.set(k, c); };
  addCmd('File', 'Process pictures like this one…', '', () => start());

  // agents: one photo at a time, handed over by the Riptide server, back as the file's bytes
  Object.assign(LIVE.ops, {
    process_picture: async a => {
      const L = a?.layer != null ? (S.layers.find(l => l.id === +a.layer) || S.layers.find(l => l.name === a.layer)) : cur();
      if (!L) throw new Error(`No layer ${JSON.stringify(a?.layer)}. Call get_project for ids.`);
      if (L.type !== 'image') throw new Error(`${L.name} is not a picture layer: its look is put on photos from a picture layer`);
      const fmt = String(a.format || 'jpeg').toLowerCase().replace('jpg', 'jpeg'); if (!FORMATS[fmt]) throw new Error('format is jpeg, png or webp');
      const r0 = await fetch(a.url); if (!r0.ok) throw new Error(`couldn't get that file from the server (${r0.status})`);
      const url = URL.createObjectURL(await r0.blob());
      try {
        const r = await renderOne(L, await decode(url, a.file || 'picture'), a.file || 'picture', { format: fmt, q: a.quality != null ? Math.max(.1, Math.min(1, +a.quality)) : .92, long: Math.max(0, +a.long_edge || 0) });
        const b = new Uint8Array(await r.blob.arrayBuffer()); let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768));
        return { ok: true, file: r.file, width: r.w, height: r.h, data: btoa(s) };
      } finally { URL.revokeObjectURL(url); refresh(true, false); }
    },
  });

  return { start, run, renderOne, FORMATS, get opts() { return opts; } };
})();
