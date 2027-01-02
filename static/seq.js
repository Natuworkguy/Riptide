// ---------- Image sequences: numbered frames from a render, brought in as one clip ----------
// 3D programs and compositors render a film as numbered pictures (shot_0001.png, shot_0002.png, ...), in PNG,
// JPEG, WebP, TIFF or OpenEXR. Three or more numbered pictures dropped or picked together are offered as one clip:
// at the frame rate asked for, a missing number holding the frame before it, OpenEXR frames shown as their HDR
// picture section's Standard view, transparency kept when the frames have it. The frames are packed into one file
// and turned into footage the editor plays on this computer, the way footage it can't play is, so the clip trims,
// grades and exports like any other. Agents use add_image_sequence.
const Seq = (() => {
  const PAT = /^(.*?)(\d+)\.(png|jpe?g|webp|tiff?|exr|bmp|gif)$/i;
  // the numbered runs among FILES: same name before the number, same number of digits, same kind of file
  function groups(files) {
    const by = new Map();
    for (const f of files) { const m = PAT.exec(f.name || ''); if (!m) continue; const k = `${m[1]}|${m[2].length}|${m[3].toLowerCase()}`; if (!by.has(k)) by.set(k, []); by.get(k).push({ f, n: +m[2] }); }
    return [...by.values()].filter(g => g.length >= 3).map(g => g.sort((a, b) => a.n - b.n));
  }
  // one frame as a canvas, whatever kind of picture it is
  async function frameOf(f) {
    if (/\.exr$/i.test(f.name) && typeof Exr !== 'undefined') { const D = await Exr.decode(await f.arrayBuffer()); return Exr.picture(D, { ev: 0, view: 'standard' }); }
    if (/\.tiff?$/i.test(f.name) && typeof Tiff !== 'undefined') { try { const b = await createImageBitmap(f); return toCanvas(b); } catch { return (await Tiff.decode(await f.arrayBuffer())).canvas; } }
    return toCanvas(await createImageBitmap(f));
  }
  const toCanvas = b => { const c = document.createElement('canvas'); c.width = b.width; c.height = b.height; c.getContext('2d').drawImage(b, 0, 0); b.close?.(); return c; };
  const seeThrough = c => { const d = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height).data; for (let i = 3; i < d.length; i += 4 * 7) if (d[i] < 250) return true; return false; };
  // an AVI file of the frames (PNG frames when they are see-through, JPEG otherwise), for ffmpeg to read
  function avi(chunks, w, h, fps, png) {
    const enc = s => [...s].map(ch => ch.charCodeAt(0)), cc = png ? 'MPNG' : 'MJPG', n = chunks.length, big = Math.max(...chunks.map(c => c.length));
    const parts = [], u32 = v => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, v, true); return b; }, u16 = v => { const b = new Uint8Array(2); new DataView(b.buffer).setUint16(0, v, true); return b; };
    const cat = list => { const len = list.reduce((s, b) => s + b.length, 0), r = new Uint8Array(len); let o = 0; for (const b of list) { r.set(b, o); o += b.length; } return r; };
    const chunk = (id, data) => cat([new Uint8Array(enc(id)), u32(data.length), data, data.length & 1 ? new Uint8Array(1) : new Uint8Array(0)]);
    const list = (type, data) => chunk('LIST', cat([new Uint8Array(enc(type)), data]));
    const scale = 1000, rate = Math.round(fps * 1000);
    const avih = cat([u32(Math.round(1e6 / fps)), u32(big * Math.ceil(fps)), u32(0), u32(0x10), u32(n), u32(0), u32(1), u32(big), u32(w), u32(h), u32(0), u32(0), u32(0), u32(0)]);
    const strh = cat([new Uint8Array(enc('vids')), new Uint8Array(enc(cc)), u32(0), u16(0), u16(0), u32(0), u32(scale), u32(rate), u32(0), u32(n), u32(big), u32(0xffffffff), u32(0), u16(0), u16(0), u16(w), u16(h)]);
    const strf = cat([u32(40), u32(w), u32(h), u16(1), u16(png ? 32 : 24), new Uint8Array(enc(cc)), u32(w * h * (png ? 4 : 3)), u32(0), u32(0), u32(0), u32(0)]);
    const hdrl = list('hdrl', cat([chunk('avih', avih), list('strl', cat([chunk('strh', strh), chunk('strf', strf)]))]));
    let off = 4; const idx = [];
    for (const c of chunks) { parts.push(chunk('00dc', c)); idx.push(cat([new Uint8Array(enc('00dc')), u32(0x10), u32(off), u32(c.length)])); off += 8 + c.length + (c.length & 1); }
    const movi = list('movi', cat(parts)), idx1 = chunk('idx1', cat(idx));
    const body = cat([new Uint8Array(enc('AVI ')), hdrl, movi, idx1]);
    return new Blob([cat([new Uint8Array(enc('RIFF')), u32(body.length), body])], { type: 'video/x-msvideo' });
  }
  // the frames of one run, made into one video asset; SAY gets the stage
  async function make(run, fps, say = status) {
    const project = S;
    const check = () => { if (S !== project) throw new DOMException('The project changed before the image sequence finished importing.', 'AbortError'); };
    const first = run[0].n, last = run[run.length - 1].n, have = new Map(run.map(r => [r.n, r.f])), chunks = [];
    let W = 0, H = 0, png = null, prev = null, held = 0;
    for (let n = first; n <= last; n++) {
      check();
      const f = have.get(n);
      if (!f) { if (prev) { chunks.push(prev); held++; } continue; }
      say(`Reading frame ${n - first + 1} of ${last - first + 1}…`);
      let c = await frameOf(f); check();
      if (!W) { W = c.width + (c.width & 1); H = c.height + (c.height & 1); png = seeThrough(c); }
      if (c.width !== W || c.height !== H) { const k = document.createElement('canvas'); k.width = W; k.height = H; k.getContext('2d').drawImage(c, 0, 0, W, H); c = k; }
      const b = await new Promise(r => c.toBlob(r, png ? 'image/png' : 'image/jpeg', .95)); check();
      prev = new Uint8Array(await b.arrayBuffer()); check(); chunks.push(prev);
    }
    const m = PAT.exec(run[0].f.name), digits = m[2].length, name = `${m[1]}[${String(first).padStart(digits, '0')}-${String(last).padStart(digits, '0')}].${m[3]}`;
    const file = new File([avi(chunks, W, H, fps, png)], name.replace(/\.[^.]+$/, '') + '.avi', { type: 'video/x-msvideo' });
    if (typeof Proxies === 'undefined') throw new Error('this Riptide has no way to make footage from the frames');
    say(`Making ${chunks.length} frames into footage…`);
    const c = await Proxies.playable(file); check(); c._copy = true;
    const id = await addVideoAsset(c); check(); if (!id) throw new Error('the footage made from the frames would not play');
    Object.assign(S.assets[id], { name, converted: true, sequence: { first, last, fps, frames: chunks.length, held, see_through: png } });
    return id;
  }
  // in addAssets: numbered runs offered as clips, the rest left to come in as they are
  (window.ASSET_GROUPERS ||= []).push(async files => {
    const runs = groups(files); if (!runs.length) return { ids: [], rest: files };
    const ids = [], used = new Set(), project = S;
    for (const run of runs) {
      if (S !== project) return { ids: [], rest: [] };
      const a = run[0].f.name, b = run[run.length - 1].f.name;
      const v = await UI.dialog({ title: `Bring in ${run.length} pictures as one clip?`, body: `${a} to ${b} look like the frames of a film. They come in as one clip at the frame rate below; As pictures brings each in on its own.`, input: String(FPS), ok: 'As one clip', cancel: 'As pictures' });
      if (S !== project) return { ids: [], rest: [] };
      if (v == null) continue; const fps = Math.max(1, Math.min(240, parseFloat(v) || FPS));
      try { const id = await make(run, fps); ids.push(id); run.forEach(r => used.add(r.f)); }
      catch (e) { if (S !== project || e.name === 'AbortError') return { ids: [], rest: [] }; UI.alert(`Could not make a clip of ${a} and the rest`, e.message || String(e)); }
    }
    return { ids, rest: files.filter(f => !used.has(f)) };
  });
  return { groups, make, avi };
})();
