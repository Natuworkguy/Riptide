// Package for someone else: the project and everything in it as one zip, ready to hand to another person or open in
// other programs. It holds the project file, a Media folder with every picture, clip, sound and model as a file of
// its own, under its own name, a Fonts folder with the font files you added, the words of the pages as a Word
// document (when there are any), and Contents.txt: what each file is, its size, which layers use it, which fonts
// the words are set in and where each one comes from, and anything missing. File > Package for someone else.
// Agents use package_project.
const Package = (() => {
  const safe = s => String(s || 'file').replace(/[\\/:*?"<>|\x00-\x1f]+/g, '-').replace(/\s+/g, ' ').trim().slice(0, 120) || 'file';
  const secs = t => { t = +t || 0; return t < 60 ? `${+t.toFixed(t < 10 ? 2 : 1)} second${Math.abs(t - 1) < 1e-6 ? '' : 's'}` : `${Math.floor(t / 60)} min ${Math.round(t % 60)} s`; };
  // names in a list, each once, with how many times it comes up
  const names = list => { const m = new Map(); for (const n of list) m.set(n, (m.get(n) || 0) + 1); return [...m].map(([n, k]) => k > 1 ? `${n} (${k} times)` : n); };
  const kb = n => n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
  const EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'image/svg+xml': 'svg', 'image/tiff': 'tif', 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov',
    'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/mpeg': 'mp3', 'audio/mp4': 'm4a', 'audio/aac': 'aac', 'audio/ogg': 'ogg', 'audio/webm': 'webm', 'audio/flac': 'flac', 'model/gltf-binary': 'glb' };
  async function bytesOf(src) { const r = await fetch(src); return { bytes: new Uint8Array(await r.arrayBuffer()), type: (r.headers.get('content-type') || '').split(';')[0] }; }
  // a file name of its own: the name it came with, its kind's ending, never twice the same in a folder
  function namer() { const seen = new Set(); return (name, ext) => {
    let base = safe(name).replace(/\.[a-z0-9]{2,5}$/i, ''), e = (String(name).match(/\.([a-z0-9]{2,5})$/i)?.[1] || ext || 'bin').toLowerCase(), n = `${base}.${e}`, i = 2;
    while (seen.has(n.toLowerCase())) n = `${base} ${i++}.${e}`; seen.add(n.toLowerCase()); return n; }; }
  const fontExt = b => { const s = String.fromCharCode(...b.slice(0, 4)); return s === 'OTTO' ? 'otf' : s === 'wOF2' ? 'woff2' : s === 'wOFF' ? 'woff' : s === 'ttcf' ? 'ttc' : 'ttf'; };

  // which layers (on every page) use a thing: those whose settings name its id
  function users(id) {
    const out = [], look = (ls, page) => { for (const L of ls || []) if (JSON.stringify([L.p, L.keys, L.cels || null, L.afx || null]).includes(`"${id}"`)) out.push(page ? `${L.name} (${page})` : L.name); };
    look(S.layers); for (const pg of S.pages || []) if (pg.data?.layers) look(pg.data.layers, pg.name);
    for (const T of tracks()) if (T.clips.some(c => c.sound === id)) out.push(`the ${T.name} track`);
    for (const pg of S.pages || []) for (const T of pg.data?.audioTracks || []) if (T.clips.some(c => c.sound === id)) out.push(`the ${T.name} track (${pg.name})`);
    return out;
  }
  // the fonts the words are set in, on every page
  function fontsUsed() {
    const all = [...S.layers, ...(S.pages || []).flatMap(pg => pg.data?.layers || [])], set = new Map();
    for (const L of all) { if (!['text', 'table', 'chart', 'code'].includes(L.type)) continue;
      for (const n of [L.p.font || 'Inter', ...(L.p.marks || []).map(m => m.font).filter(Boolean)]) { if (!set.has(n)) set.set(n, []); set.get(n).push(L.name); } }
    return set;
  }

  async function gather(o = {}) {
    const want = { media: true, fonts: true, words: true, ...o }, files = [], lines = [], missing = [], name = safe(projectName || 'Untitled');
    const proj = await serialize(); files.push([`${name}.rip`, proj]);
    lines.push(`${name}: packaged ${new Date().toLocaleString()}`, '', `The project file: ${name}.rip (${kb(new TextEncoder().encode(proj).length)}). Open it in Riptide.`,
      `The frame: ${S.w} by ${S.h}, ${secs(S.dur)} long${S.pages?.length ? `, ${S.pages.length + 1} pages` : ''}.`, '');
    if (want.media) {
      const nm = namer(), media = [];
      for (const [id, a] of Object.entries(S.assets || {})) {
        if (/^__blank/.test(id)) continue;
        try {
          let b, type = '';
          if (a.kind === 'video') { const blob = VBLOB[id]; if (!blob) { missing.push(`${a.name || id}: the clip's file is not here`); continue; } b = new Uint8Array(await blob.arrayBuffer()); type = blob.type; }
          else if (a.kind === 'painted' || !a.src) {
            // a picture painted on in Riptide: as it looks now
            const im = imageFor(id); if (!im || !(im.naturalWidth || im.width)) { missing.push(`${a.name || id}: could not be drawn`); continue; }
            const c = document.createElement('canvas'); c.width = im.naturalWidth || im.width; c.height = im.naturalHeight || im.height; c.getContext('2d').drawImage(im, 0, 0);
            b = new Uint8Array(await (await new Promise(r => c.toBlob(r, 'image/png'))).arrayBuffer()); type = 'image/png';
          } else ({ bytes: b, type } = await bytesOf(a.src));
          const file = nm(a.name || id, EXT[type] || (a.kind === 'model' ? a.format : '')), u = names(users(id));
          files.push([`Media/${file}`, b]);
          media.push(`- ${file}: ${a.kind === 'video' ? `a clip, ${a.w} by ${a.h}${a.dur ? `, ${secs(a.dur)}` : ''}` : a.kind === 'model' ? 'a 3D model' : `a picture, ${a.w} by ${a.h}`}, ${kb(b.length)}. ${u.length ? `Used by ${u.slice(0, 6).join(', ')}${u.length > 6 ? ` and ${u.length - 6} more` : ''}.` : 'Not used on any page.'}`);
        } catch (e) { missing.push(`${a.name || id}: ${e.message}`); }
      }
      for (const [sid, s] of Object.entries(S.sounds || {})) {
        const u = names(users(sid)); if (!SND[sid] || !u.length) continue;
        try { const { bytes: b, type } = await bytesOf(SND[sid]), file = nm(s.name || sid, EXT[type] || 'wav'); files.push([`Media/${file}`, b]);
          media.push(`- ${file}: a sound, ${secs(s.dur)}, ${kb(b.length)}. Used by ${u.slice(0, 6).join(', ')}.`); } catch (e) { missing.push(`${s.name || sid}: ${e.message}`); }
      }
      lines.push(`Media (${media.length} file${media.length === 1 ? '' : 's'}, in the Media folder):`, ...(media.length ? media : ['- none']), '');
    }
    if (want.fonts) {
      const used = fontsUsed(), own = new Map((S.fonts || []).map(f => [f.name, f])), nm = namer(), fl = [];
      for (let [n, ls] of used) {
        ls = names(ls); const where = `in ${ls.slice(0, 4).join(', ')}${ls.length > 4 ? ` and ${ls.length - 4} more` : ''}`;
        if (own.has(n)) { const { bytes: b } = await bytesOf(own.get(n).data), file = nm(n, fontExt(b)); files.push([`Fonts/${file}`, b]); fl.push(`- ${n}: your own font file, in the Fonts folder as ${file}. Used ${where}.`); }
        else if (Fonts.isWeb(n)) fl.push(`- ${n}: a free web font from Riptide's library, not included; it can be downloaded by name. Used ${where}.`);
        else fl.push(`- ${n}: a font on the computer it was made on, not included; the other computer needs it too. Used ${where}.`);
      }
      for (const [n, f] of own) if (!used.has(n)) { const { bytes: b } = await bytesOf(f.data), file = nm(n, fontExt(b)); files.push([`Fonts/${file}`, b]); fl.push(`- ${n}: your own font file, in the Fonts folder as ${file}. Not used yet.`); }
      lines.push(`Fonts (${used.size} in use):`, ...(fl.length ? fl : ['- none']), '');
    }
    if (want.words && typeof Docx !== 'undefined') {
      try { const r = Docx.write(time); files.push([`${name} words.docx`, r.bytes]); lines.push(`The words: ${name} words.docx, ${r.pages} page${r.pages === 1 ? '' : 's'} and ${r.paragraphs} paragraph${r.paragraphs === 1 ? '' : 's'} of the text, to open in a word processor.`, ''); }
      catch (e) { if (!/no text/i.test(e.message)) missing.push(`The words could not be written: ${e.message}`); }
    }
    if (missing.length) lines.push('Missing:', ...missing.map(m => `- ${m}`), '');
    files.push(['Contents.txt', lines.join('\n')]);
    return { name, files, missing, text: lines.join('\n') };
  }
  async function make(o) { const g = await gather(o); return { ...g, zip: Cad.zip(g.files) }; }

  function open() {
    const w = document.createElement('div'); w.className = 'modal-wrap';
    w.innerHTML = `<div class="modal pkg"><h3>Package for someone else</h3><p>The project and everything in it as one zip, to hand to another person or open in other programs.</p>
      <label class="pkg-row"><input type="checkbox" data-k="media" checked> Media: every picture, clip, sound and model as a file of its own</label>
      <label class="pkg-row"><input type="checkbox" data-k="fonts" checked> Fonts: the font files you added, and where the rest come from</label>
      <label class="pkg-row"><input type="checkbox" data-k="words" checked> The words as a Word document</label>
      <p class="pkg-note">The project file and a list of what is inside always come with it.</p>
      <div class="mbtns"><button class="btn" data-a="cancel">Cancel</button><button class="btn primary" data-a="go">Package</button></div></div>`;
    document.body.appendChild(w);
    w.addEventListener('pointerdown', e => { if (e.target === w) w.remove(); });
    w.addEventListener('click', async e => {
      const b = e.target.closest('[data-a]'); if (!b) return; if (b.dataset.a === 'cancel') return w.remove();
      const o = {}; w.querySelectorAll('[data-k]').forEach(i => { o[i.dataset.k] = i.checked; }); b.disabled = true; b.textContent = 'Packaging…';
      try { const r = await make(o); save1(new Blob([r.zip], { type: 'application/zip' }), `${r.name} package.zip`); w.remove();
        status(`Packaged ${r.files.length} files${r.missing.length ? `; ${r.missing.length} missing, listed in Contents.txt` : ''}`); }
      catch (er) { b.disabled = false; b.textContent = 'Package'; UI.alert('Package', er.message); }
    });
  }
  COMMANDS.push({ group: 'File', label: 'Package for someone else: the project, its media and fonts in one zip…', keys: [], run: open });

  LIVE.ops.package_project = async a => {
    const r = await make({ media: a?.media !== false, fonts: a?.fonts !== false, words: a?.words !== false });
    let bin = ''; for (let i = 0; i < r.zip.length; i += 32768) bin += String.fromCharCode(...r.zip.subarray(i, i + 32768));
    return { ok: true, name: `${r.name} package.zip`, files: r.files.map(([n, d]) => ({ name: n, bytes: typeof d === 'string' ? new TextEncoder().encode(d).length : d.length })), missing: r.missing, contents: r.text, zip: btoa(bin) };
  };
  return { gather, make, open, fontsUsed, users };
})();
