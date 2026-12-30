// Rate, label and tag your media, and see each photo's camera details. Right-click a picture, clip or sound in Media:
// Rate gives it one to five stars, Label a colour (red for rejects, green for picks, whatever you use them for),
// Tags… words to find it by, and Details… what the camera kept in a photo (camera, lens, exposure, when and where it
// was taken). Stars and the label show small on each tile. The bin button can show only three stars and up, or one
// label, and the search box finds tags as well as names. All of it is kept in the project. Agents use media_info.
const Rating = (() => {
  const LABELS = [['red', 'Red', '#e5534b'], ['yellow', 'Yellow', '#e8b84a'], ['green', 'Green', '#4caf6a'], ['blue', 'Blue', '#4c8dff'], ['purple', 'Purple', '#9b6bdf']];
  let minRate = 0, onlyLabel = '';
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const stars = n => '★'.repeat(n);

  // ----- what a photo's camera kept: the Exif block of a JPEG, or a TIFF's own tags -----
  function exifOf(bytes) {
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength); let base = -1;
    if (dv.getUint16(0) === 0xFFD8) { for (let p = 2; p + 4 < bytes.length;) { if (dv.getUint8(p) !== 0xFF) break; const m = dv.getUint8(p + 1), len = dv.getUint16(p + 2);
        if (m === 0xE1 && String.fromCharCode(...bytes.subarray(p + 4, p + 8)) === 'Exif') { base = p + 10; break; } if (m === 0xDA) break; p += 2 + len; } }
    else if ([0x4949, 0x4D4D].includes(dv.getUint16(0))) base = 0;
    if (base < 0) return null;
    const le = dv.getUint16(base) === 0x4949, u16 = o => dv.getUint16(base + o, le), u32 = o => dv.getUint32(base + o, le), i32 = o => dv.getInt32(base + o, le);
    const SIZES = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8, 11: 4, 12: 8 };
    function ifd(off) {
      const out = {}; if (!off || base + off + 2 > bytes.length) return out; const n = u16(off);
      for (let i = 0; i < n; i++) {
        const e = off + 2 + i * 12, tag = u16(e), type = u16(e + 2), cnt = u32(e + 4), size = (SIZES[type] || 1) * cnt, at = size > 4 ? u32(e + 8) : e + 8;
        if (base + at + size > bytes.length) continue;
        const one = k => type === 3 ? u16(at + k * 2) : type === 4 ? u32(at + k * 4) : type === 9 ? i32(at + k * 4) : type === 5 ? u32(at + k * 8) / (u32(at + k * 8 + 4) || 1) : type === 10 ? i32(at + k * 8) / (i32(at + k * 8 + 4) || 1)
          : type === 11 ? dv.getFloat32(base + at + k * 4, le) : type === 12 ? dv.getFloat64(base + at + k * 8, le) : dv.getUint8(base + at + k);
        out[tag] = type === 2 ? String.fromCharCode(...bytes.subarray(base + at, base + at + cnt)).replace(/\0+$/, '').trim() : cnt === 1 ? one(0) : Array.from({ length: Math.min(cnt, 16) }, (_, k) => one(k));
      }
      return out;
    }
    const top = ifd(u32(4)), ex = ifd(top[0x8769]), gps = ifd(top[0x8825]), r = {};
    const make = top[0x010F], model = top[0x0110]; if (model || make) r.camera = model && make && !String(model).startsWith(make) ? `${make} ${model}` : String(model || make);
    if (ex[0xA434]) r.lens = ex[0xA434];
    if (ex[0x829A]) r.shutter = ex[0x829A] >= 1 ? `${+ex[0x829A].toFixed(1)} s` : `1/${Math.round(1 / ex[0x829A])} s`;
    if (ex[0x829D]) r.aperture = `f/${+ex[0x829D].toFixed(1)}`;
    if (ex[0x8827]) r.iso = Array.isArray(ex[0x8827]) ? ex[0x8827][0] : ex[0x8827];
    if (ex[0x920A]) r.focal_mm = +(+ex[0x920A]).toFixed(1);
    const when = ex[0x9003] || top[0x0132]; if (when) r.taken = String(when).replace(/^(\d{4}):(\d\d):(\d\d)/, '$1-$2-$3');
    const deg = (v, ref) => Array.isArray(v) ? (v[0] + v[1] / 60 + v[2] / 3600) * (/[SW]/.test(ref || '') ? -1 : 1) : null;
    const lat = deg(gps[2], gps[1]), lon = deg(gps[4], gps[3]); if (lat != null && lon != null) r.place = { lat: +lat.toFixed(5), lon: +lon.toFixed(5) };
    if (top[0x0112] && top[0x0112] !== 1) r.turned = top[0x0112];
    return Object.keys(r).length ? r : null;
  }
  const CACHE = new Map();
  async function details(a) {
    if (!a?.src || CACHE.has(a.src)) return CACHE.get(a.src) || null;
    let r = null; try { if (/^data:image\/(jpeg|tiff)/.test(a.src) || /\.(jpe?g|tiff?)$/i.test(a.name || '')) r = exifOf(new Uint8Array(await (await fetch(a.src)).arrayBuffer())); } catch { r = null; }
    CACHE.set(a.src, r); return r;
  }
  const say = d => !d ? [] : [d.camera && `Camera: ${d.camera}`, d.lens && `Lens: ${d.lens}`, (d.shutter || d.aperture || d.iso) && `Exposure: ${[d.shutter, d.aperture && `at ${d.aperture}`, d.iso && `ISO ${d.iso}`].filter(Boolean).join(' ')}`,
    d.focal_mm && `Focal length: ${d.focal_mm} mm`, d.taken && `Taken: ${d.taken}`, d.place && `Where: ${d.place.lat}, ${d.place.lon}`].filter(Boolean);

  // ----- changes -----
  function set(keys, ch) {
    commit(); let n = 0;
    for (const k of keys) { const it = Bins.itemOf(k); if (!it) continue; n++;
      if ('rating' in ch) { if (ch.rating > 0) it.rating = Math.min(5, Math.round(ch.rating)); else delete it.rating; }
      if ('label' in ch) { if (ch.label) it.label = ch.label; else delete it.label; }
      if ('tags' in ch) { const t = [...new Set(ch.tags.map(x => String(x).trim().toLowerCase()).filter(x => x && x.length <= 40))].slice(0, 30); if (t.length) it.tags = t; else delete it.tags; } }
    refresh(); decorate(); Bins.paint(); return n;
  }
  async function showDetails(key) {
    const it = Bins.itemOf(key), d = key[0] === 'a' ? await details(it) : null;
    const lines = [key[0] === 's' ? `A sound, ${(+it.dur || 0).toFixed(1)} seconds` : it.kind === 'video' ? `A clip, ${it.w} by ${it.h}${it.dur ? `, ${it.dur.toFixed(1)} seconds` : ''}` : it.kind === 'model' ? 'A 3D model' : `A picture, ${it.w} by ${it.h}`,
      ...say(d), it.rating ? `Rated ${stars(it.rating)}` : '', it.label ? `Label: ${LABELS.find(l => l[0] === it.label)?.[1]}` : '', it.tags?.length ? `Tags: ${it.tags.join(', ')}` : '',
      key[0] === 'a' && it.kind !== 'video' && it.kind !== 'model' && !d ? 'No camera details are kept in this file.' : ''].filter(Boolean);
    UI.alert(it.name, lines.join('\n'));
  }
  // the right-click menu's part
  function items(key) {
    const it = Bins.itemOf(key); if (!it) return [];
    return [{ label: it.rating ? `Rated ${stars(it.rating)}` : 'Rate', sub: [1, 2, 3, 4, 5].map(n => ({ label: stars(n), check: it.rating === n, act: () => { set([key], { rating: n }); status(`${it.name}: ${stars(n)}`); } }))
        .concat(['-', { label: 'No stars', check: !it.rating, act: () => { set([key], { rating: 0 }); status(`${it.name}: no stars`); } }]) },
      { label: 'Label', sub: LABELS.map(([v, l]) => ({ label: l, check: it.label === v, act: () => { set([key], { label: v }); status(`${it.name}: ${l.toLowerCase()} label`); } })).concat(['-', { label: 'No label', check: !it.label, act: () => set([key], { label: '' }) }]) },
      { label: it.tags?.length ? `Tags: ${it.tags.slice(0, 3).join(', ')}${it.tags.length > 3 ? '…' : ''}` : 'Tags…', act: async () => { const v = await UI.prompt('Tags, with commas between them', (it.tags || []).join(', '), 'Keep'); if (v != null) { set([key], { tags: v.split(',') }); status(`${it.name}: ${(Bins.itemOf(key).tags || []).length} tags`); } } },
      { label: 'Details…', act: () => showDetails(key) }];
  }
  const m0 = Bins.menuFor; Bins.menuFor = key => [...m0(key), ...items(key)];

  // ----- the tiles: stars and the label, small -----
  function decorate() {
    for (const el of document.querySelectorAll('#assetGrid .asset')) {
      const key = el.dataset.sound ? 's:' + el.dataset.sound : el.dataset.asset ? 'a:' + el.dataset.asset : null; if (!key) continue; const it = Bins.itemOf(key); if (!it) continue;
      let b = el.querySelector('.rmark'); const want = !!(it.rating || it.label);
      if (!want) { b?.remove(); continue; }
      if (!b) { b = document.createElement('b'); b.className = 'rmark'; el.appendChild(b); }
      const col = LABELS.find(l => l[0] === it.label)?.[2];
      b.innerHTML = `${col ? `<i style="background:${col}"></i>` : ''}${it.rating ? `<small>${it.rating}★</small>` : ''}`;
      b.title = [it.rating && stars(it.rating), it.label && `${LABELS.find(l => l[0] === it.label)[1]} label`].filter(Boolean).join(', ');
    }
  }
  const ra0 = renderAssets; renderAssets = function (...a) { const r = ra0.apply(this, a); decorate(); return r; };
  // ----- showing only some -----
  (window.MEDIA_FILTERS ||= []).push(it => (!minRate || (it.rating || 0) >= minRate) && (!onlyLabel || it.label === onlyLabel));
  (window.BIN_MENU_ITEMS ||= []).push(() => [
    ...[0, 1, 2, 3, 4, 5].map(n => ({ value: 'rate' + n, label: n ? `${stars(n)}${n < 5 ? ' and up' : ''}` : 'Any stars', group: 'Stars', check: minRate === n, run: () => { minRate = n; Bins.paint(); status(n ? `Showing ${stars(n)}${n < 5 ? ' and up' : ''}` : 'Showing media with any stars'); } })),
    ...[['', 'Any label'], ...LABELS].map(([v, l]) => ({ value: 'label:' + v, label: l, group: 'Labels', check: onlyLabel === v, run: () => { onlyLabel = v; Bins.paint(); } })),
  ]);
  document.head.append(Object.assign(document.createElement('style'), { textContent: `.asset .rmark{position:absolute;top:3px;left:14px;display:flex;align-items:center;gap:3px;padding:1px 4px;border-radius:3px;background:rgba(0,0,0,.6);color:#f1c75a;font-size:9px;font-weight:600;line-height:12px;pointer-events:auto}.asset .rmark i{width:6px;height:6px;border-radius:50%;display:block}.asset .rmark small{font-size:9px;position:static}` }));

  // ----- for agents -----
  const keyFor = x => { const s = String(x); if (S.assets?.[s]) return 'a:' + s; if (S.sounds?.[s]) return 's:' + s; const hit = Bins.items().find(([, it]) => it.name === s) || Bins.items().find(([, it]) => String(it.name).toLowerCase() === s.toLowerCase()); if (hit) return hit[0]; throw new Error(`No media called ${JSON.stringify(x)}`); };
  LIVE.ops.media_info = async a => {
    a ||= {}; const keys = [].concat(a.items ?? (a.item != null ? [a.item] : [])).map(keyFor);
    const ch = {}; if (a.rating != null) ch.rating = +a.rating; if (a.label != null) { if (a.label && !LABELS.some(l => l[0] === a.label)) throw new Error(`label is ${LABELS.map(l => l[0]).join(', ')} or ""`); ch.label = a.label; }
    if (a.tags) ch.tags = [].concat(a.tags);
    if (keys.length && (a.add_tags || a.remove_tags)) for (const k of keys) { const it = Bins.itemOf(k); set([k], { tags: [...(it.tags || []), ...[].concat(a.add_tags || [])].filter(t => ![].concat(a.remove_tags || []).map(x => String(x).toLowerCase()).includes(String(t).toLowerCase())) }); }
    if (keys.length && Object.keys(ch).length) set(keys, ch);
    const pick = keys.length ? keys : Bins.items().map(([k]) => k);
    const out = []; for (const k of pick) { const it = Bins.itemOf(k); if (!it) continue;
      if (!keys.length && ((a.min_rating && (it.rating || 0) < a.min_rating) || (a.with_label && it.label !== a.with_label) || (a.with_tag && !(it.tags || []).includes(String(a.with_tag).toLowerCase())))) continue;
      out.push({ item: it.name, kind: k[0] === 's' ? 'sound' : it.kind === 'video' ? 'video' : it.kind === 'model' ? 'model' : 'picture', rating: it.rating || 0, label: it.label || null, tags: it.tags || [], ...(k[0] === 'a' && a.details !== false ? { details: await details(it) } : {}) }); }
    return { ok: true, media: out };
  };
  return { exifOf, details, set, items, LABELS };
})();
