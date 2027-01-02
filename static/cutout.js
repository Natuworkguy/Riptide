// ---------- cut out ----------
// A person cut out of a picture or a video frame, with no green screen. The server (cutout.py) works out, for each
// frame, how sure it is that each pixel is part of a person; Edge soft and Grow then shape that into the cut. Every
// frame's answer is kept, so scrubbing back is instant, and an export waits for each frame's before it films it.
const Cutout = (() => {
  const KEEP = 240, MASK_BYTES = 32 * 1024 * 1024, CUT_BYTES = 64 * 1024 * 1024;
  const masks = new Map(), cuts = new Map(), asked = new Map(), maskPins = new Set();
  const revisions = new Map(), identities = new WeakMap(), sourceIdentities = new WeakMap(); let nextId = 0, epoch = 0, last = new WeakMap();
  let onReady = () => {}, onStatus = () => {}, failed = '', waitingSaid = '';
  const sizeOf = img => [img.videoWidth || img.naturalWidth || img.width, img.videoHeight || img.naturalHeight || img.height];
  const bytesOf = img => img.width * img.height * 4;
  function dispose(img) { if (img instanceof HTMLCanvasElement) { img.width = 0; img.height = 0; } else img.close?.(); }
  function keep(m, k, v, budget) {
    const old = m.get(k); if (old && old !== v) dispose(old); m.delete(k); m.set(k, v);
    trim(m, budget);
  }
  function trim(m, budget) {
    let bytes = [...m.values()].reduce((n, img) => n + bytesOf(img), 0);
    // Keep one oversize frame at full quality, and masks required by the
    // current export frame. Old bitmaps/canvases are released immediately.
    while (m.size > KEEP || (m.size > 1 && bytes > budget)) {
      const id = [...m.keys()].find(k => m !== masks || !maskPins.has(k));
      if (id === undefined) break;
      const img = m.get(id); bytes -= bytesOf(img); dispose(img); m.delete(id);
    }
  }
  function identity(obj) { if (!identities.has(obj)) identities.set(obj, ++nextId); return identities.get(obj); }
  const sourceOf = img => img._url || img._src || img.currentSrc || img.src || '';
  const assetSource = (id, a) => a.kind === 'video' ? VURL[id] : a.src;
  function sourceIdentity(img, url) { let record = sourceIdentities.get(img); if (!record || record.url !== url) { record = {url, id:++nextId}; sourceIdentities.set(img, record); } return record.id; }
  function owner(L, img) {
    const id = L.p.asset, a = S.assets[id], source = sourceOf(img), base = JSON.stringify(id) + '|' + epoch + '|' + (revisions.get(id) || 0);
    if (!a) return null;
    const assetURL = assetSource(id, a), scope = base + '|' + identity(a) + '|' + sourceIdentity(img, source);
    const key = scope + '|' + (img.currentTime ?? 0).toFixed(6);
    return {id, a, doc:S, img, source, assetURL, scope, key, epoch, revision:revisions.get(id) || 0};
  }
  const current = o => o && S === o.doc && S.assets[o.id] === o.a && epoch === o.epoch &&
    (revisions.get(o.id) || 0) === o.revision && assetSource(o.id, o.a) === o.assetURL && sourceOf(o.img) === o.source;
  const canSnapshot = img => !(img instanceof HTMLVideoElement) || (!img.seeking && img.readyState >= 2);
  const pause = ms => new Promise(r => setTimeout(r, ms));

  // Snapshot the actual source pixels before an asynchronous request. A late
  // mask from a removed asset or replaced document must never be adopted.
  function ask(o) {
    if (!current(o) || !canSnapshot(o.img)) return Promise.resolve(null);
    const key = o.key, hit = asked.get(key); if (hit) return hit.promise;
    const img = o.img, [w, h] = sizeOf(img); if (!w || !h) return Promise.resolve(null);
    const k = Math.min(1, 1280 / Math.max(w, h)), cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(w * k)); cv.height = Math.max(1, Math.round(h * k));
    cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
    const controller = new AbortController(), entry = {controller, promise:null};
    const p = (async () => {
      let body; try { body = await new Promise(r => cv.toBlob(r, 'image/jpeg', .92)); } finally { dispose(cv); }
      if (!body || !current(o)) return null;
      while (current(o) && !controller.signal.aborted) {
        const res = await fetch('/api/cutout/mask', { method: 'POST', body, signal:controller.signal });
        if (!current(o)) return null;
        if (res.status === 202) {
          const s = await res.json().catch(() => ({}));
          if (!current(o)) return null;
          if (s.error) throw new Error(s.error);
          if (s.step && s.step !== waitingSaid) { waitingSaid = s.step; onStatus(`${s.step}…`); }
          await pause(1500); continue;
        }
        if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `the server said ${res.status}`);
        const bmp = await createImageBitmap(await res.blob());
        if (!current(o) || controller.signal.aborted) { dispose(bmp); return null; }
        if (waitingSaid) { waitingSaid = ''; onStatus('Cut out: ready'); }
        failed = ''; keep(masks, key, bmp, MASK_BYTES); return bmp;
      }
      return null;
    })().catch(e => { if (current(o) && !controller.signal.aborted) { failed = String(e?.message || e); onStatus(`Could not cut out: ${failed}`); } return null; })
      .finally(() => { if (asked.get(key) === entry) asked.delete(key); if (current(o) && !controller.signal.aborted) onReady(); });
    entry.promise = p; asked.set(key, entry); return p;
  }
  // the cut-out at the source's size: the mask, made firmer or softer (Edge soft) and pushed out or in (Grow)
  function cut(img, mask, o) {
    const [w, h] = sizeOf(img), m = document.createElement('canvas');
    m.width = mask.width; m.height = mask.height;
    const mc = m.getContext('2d'); mc.drawImage(mask, 0, 0);
    const d = mc.getImageData(0, 0, m.width, m.height), px = d.data;
    const mid = .5 - (+o.cutGrow || 0) / 25, steep = 8 / Math.max(.5, +o.cutEdge || 0);
    for (let i = 0; i < px.length; i += 4) {
      const a = Math.max(0, Math.min(1, (px[i] / 255 - mid) * steep + .5));
      px[i] = px[i + 1] = px[i + 2] = 255; px[i + 3] = a * 255;
    }
    mc.putImageData(d, 0, 0);
    const out = document.createElement('canvas'); out.width = w; out.height = h;
    const c = out.getContext('2d');
    c.drawImage(img, 0, 0, w, h);
    c.globalCompositeOperation = 'destination-in'; c.imageSmoothingQuality = 'high';
    c.drawImage(m, 0, 0, w, h); dispose(m);
    return out;
  }
  // The latest canvas may be used while its next video frame is arriving,
  // but never after a source change. Store its key, not another canvas
  // reference, so eviction also releases the previous-frame fallback.
  function frame(L, img, o) {
    const src = owner(L, img); if (!src) return null;
    const key = src.key, full = `${key}:${o.cutEdge}:${o.cutGrow}`;
    let got = canSnapshot(img) ? cuts.get(full) : null;
    if (!got && canSnapshot(img)) {
      const mask = masks.get(key);
      if (mask) { got = cut(img, mask, o); keep(cuts, full, got, CUT_BYTES); }
      else ask(src);
    }
    if (got) last.set(L, {key:full, scope:src.scope});
    const prev = last.get(L);
    return got || (prev?.scope === src.scope ? cuts.get(prev.key) : null) || null;
  }
  function releaseAsset(id) {
    revisions.set(id, (revisions.get(id) || 0) + 1);
    const prefix = JSON.stringify(id) + '|';
    for (const k of maskPins) if (k.startsWith(prefix)) maskPins.delete(k);
    for (const [k, job] of asked) if (k.startsWith(prefix)) { job.controller.abort(); asked.delete(k); }
    for (const m of [masks, cuts]) for (const [k, img] of m) if (k.startsWith(prefix)) { dispose(img); m.delete(k); }
  }
  function clear() {
    epoch++; revisions.clear(); last = new WeakMap(); maskPins.clear();
    for (const job of asked.values()) job.controller.abort(); asked.clear();
    for (const m of [masks, cuts]) { for (const img of m.values()) dispose(img); m.clear(); }
    failed = waitingSaid = '';
  }
  return {
    frame, releaseAsset, clear,
    // before a frame is filmed: the masks of the layers cut out in it, each [layer, its picture or video]
    ready: async list => { const srcs = list.filter(([, img]) => img && sizeOf(img)[0]).map(([L, img]) => owner(L, img)).filter(Boolean);
      maskPins.clear(); for (const o of srcs) maskPins.add(o.key); trim(masks, MASK_BYTES);
      await Promise.all(srcs.map(o => masks.get(o.key) || ask(o))); },
    get failed() { return failed; },
    set onReady(f) { onReady = f; },
    set onStatus(f) { onStatus = f; },
  };
})();
