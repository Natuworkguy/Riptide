// Picture wipe: a transition whose shape comes from a picture's light, as editors make custom wipes from a gradient
// or a texture. The dark parts of the picture go first and the light parts last (or the other way round), so a
// gradient wipes across, a radial one opens from the middle, clouds or ink or brush strokes wipe in their own shape.
// Any picture in the project can be the pattern; with none, the layer's own light is used, so its shadows go first.
// Softness is how soft the moving edge is. The share of the layer gone grows evenly with the transition, whatever the
// picture's tones. Right-click a layer with a picture wipe for its Pattern, Dark first or Light first, and Softness.
// Agents use set_transition with kind picwipe, then picture_wipe.
const LumaWipe = (() => {
  const K = window.TRANSITION_KINDS || (window.TRANSITION_KINDS = {});
  let LAST = null;
  // (the transition handed over is a note of its kind and progress: its pattern and softness are on the layer's own)
  K.picwipe = { label: 'Picture wipe', shape: (o, tr, p, L, t) => { LAST = { id: L.id, t, q: 1 - tr.p, tr: (tr.out ? L.tout : L.tin) || {}, side: tr.out ? 'out' : 'in' }; } };
  if (typeof TRANSITIONS !== 'undefined' && !TRANSITIONS.some(([x]) => x === 'picwipe')) TRANSITIONS.push(['picwipe', 'Picture wipe']);
  (window.FINISH_WANTS ||= []).push(L => L.tin?.kind === 'picwipe' || L.tout?.kind === 'picwipe');
  const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
  const MASK = document.createElement('canvas'), GRID = document.createElement('canvas');
  // each value turned into the share of the grid below it, so half way through takes half the layer
  const even = P => { const idx = Array.from(P.keys()).sort((a, b) => P[a] - P[b]), E = new Float32Array(P.length); idx.forEach((i, r) => { E[i] = r / Math.max(1, idx.length - 1); }); return E; };
  const CACHE = new Map();
  function fromPicture(id, gw, gh) {
    const a = S.assets?.[id], im = typeof imageFor === 'function' ? imageFor(id) : null; if (!a || !im || !im.complete || !im.naturalWidth) return null;
    const key = `${id}|${a.src?.length}|${gw}x${gh}`; if (CACHE.has(key)) return CACHE.get(key);
    // the picture stretched over the layer's box, as a pattern is
    if (GRID.width !== gw || GRID.height !== gh) { GRID.width = gw; GRID.height = gh; }
    const g = GRID.getContext('2d', { willReadFrequently: true }); g.clearRect(0, 0, gw, gh); g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, gw, gh);
    const d = g.getImageData(0, 0, gw, gh).data, P = new Float32Array(gw * gh);
    for (let i = 0; i < gw * gh; i++) P[i] = (.2126 * d[i * 4] + .7152 * d[i * 4 + 1] + .0722 * d[i * 4 + 2]) / 255 + i * 1e-9;
    const E = even(P); CACHE.set(key, E); if (CACHE.size > 6) CACHE.delete(CACHE.keys().next().value); return E;
  }
  function own(A, fx, fy, fw, fh, gw, gh) {
    if (GRID.width !== gw || GRID.height !== gh) { GRID.width = gw; GRID.height = gh; }
    const g = GRID.getContext('2d', { willReadFrequently: true }); g.clearRect(0, 0, gw, gh); g.drawImage(A.cv, fx, fy, fw, fh, 0, 0, gw, gh);
    const d = g.getImageData(0, 0, gw, gh).data, P = new Float32Array(gw * gh);
    for (let i = 0; i < gw * gh; i++) P[i] = (.2126 * d[i * 4] + .7152 * d[i * 4 + 1] + .0722 * d[i * 4 + 2]) / 255 * (d[i * 4 + 3] / 255) + i * 1e-9;
    return even(P);
  }
  function apply(A, rg, o, box, k, L, t) {
    const m = LAST; LAST = null; if (!m || m.id !== L.id || Math.abs(m.t - t) > 1e-9 || box.w < 2 || box.h < 2) return;
    const q = clamp(m.q); if (q <= 0) return;
    const W = A.cv.width, H = A.cv.height, fx = Math.max(0, Math.floor(box.x)), fy = Math.max(0, Math.floor(box.y)), fw = Math.min(W, Math.ceil(box.x + box.w)) - fx, fh = Math.min(H, Math.ceil(box.y + box.h)) - fy; if (fw < 2 || fh < 2) return;
    const gw = Math.max(8, Math.min(320, Math.round(fw / 3))), gh = Math.max(8, Math.round(gw * fh / fw));
    const E = (m.tr.pic && fromPicture(m.tr.pic, gw, gh)) || own(A, fx, fy, fw, fh, gw, gh);
    // the dark parts change first: going out they leave first, coming in they arrive first; Light first turns it round
    const flip = !!m.tr.light !== (m.side === 'in'), s = Math.max(.002, clamp(+(m.tr.soft ?? 15) / 100) * .5), lo = q * (1 + s) - s;
    if (MASK.width !== gw || MASK.height !== gh) { MASK.width = gw; MASK.height = gh; }
    const mg = MASK.getContext('2d'), im = mg.createImageData(gw, gh), d = im.data;
    for (let i = 0; i < gw * gh; i++) { const v = flip ? 1 - E[i] : E[i]; d[i * 4 + 3] = Math.round(255 * clamp((v - lo) / s)); }
    mg.putImageData(im, 0, 0);
    const a = A.c; a.save(); a.setTransform(1, 0, 0, 1, 0, 0); a.imageSmoothingEnabled = true; a.imageSmoothingQuality = 'high';
    a.globalCompositeOperation = 'destination-in'; a.drawImage(MASK, fx, fy, fw, fh);
    a.globalCompositeOperation = 'destination-out'; a.fillStyle = '#000'; a.beginPath(); a.rect(0, 0, W, H); a.rect(fx, fy, fw, fh); a.fill('evenodd');
    a.restore();
  }
  (window.BOX_FIXES ||= []).push({ on: () => !!LAST, apply });
  const pictures = () => Object.entries(S.assets || {}).filter(([, a]) => !a.kind && a.src).map(([id, a]) => [id, a.name || 'Picture']);
  const set = (L, ch) => { commit(); for (const tr of [L.tin, L.tout]) if (tr?.kind === 'picwipe') Object.assign(tr, ch); refresh(true); };
  (window.LAYER_MENU ||= []).push(L => {
    const tr = [L?.tin, L?.tout].find(x => x?.kind === 'picwipe'); if (!tr) return [];
    return [{ label: 'Picture wipe', sub: [
      { label: 'Its own light', check: !tr.pic, act: () => set(L, { pic: '' }) },
      ...pictures().map(([id, n]) => ({ label: n, check: tr.pic === id, act: () => set(L, { pic: id }) })), '-',
      { label: 'Dark first', check: !tr.light, act: () => set(L, { light: false }) }, { label: 'Light first', check: !!tr.light, act: () => set(L, { light: true }) }, '-',
      ...[[0, 'Hard edge'], [15, 'Soft edge'], [40, 'Softer'], [80, 'Very soft']].map(([v, n]) => ({ label: n, check: (tr.soft ?? 15) === v, act: () => set(L, { soft: v }) }))] }];
  });
  Object.assign(LIVE.ops, {
    picture_wipe: a => {
      const L = S.layers.find(l => String(l.id) === String(a?.layer) || l.name === a?.layer); if (!L) throw new Error(`No layer ${JSON.stringify(a?.layer)}`);
      const side = a.side === 'in' ? 'in' : a.side === 'out' ? 'out' : null, trs = (side ? [side === 'in' ? L.tin : L.tout] : [L.tin, L.tout]).filter(x => x?.kind === 'picwipe');
      if (!trs.length) throw new Error(`${L.name} has no picture wipe${side ? ` ${side}` : ''}: set_transition with kind picwipe first`);
      let pic;
      if (a.picture != null && a.picture !== '') { const hit = pictures().find(([id, n]) => id === String(a.picture) || n === a.picture) || (() => { const P = S.layers.find(l => l.type === 'image' && (String(l.id) === String(a.picture) || l.name === a.picture)); return P ? [P.p.asset] : null; })();
        if (!hit) throw new Error(`No picture ${JSON.stringify(a.picture)}: give a picture in the project by name, or a picture layer`); pic = hit[0]; }
      if (a.softness != null && !(+a.softness >= 0 && +a.softness <= 100)) throw new Error('softness is 0 to 100');
      commit(); for (const tr of trs) { if (a.picture != null) tr.pic = a.picture === '' ? '' : pic; if (a.softness != null) tr.soft = +a.softness; if (a.light_first != null) tr.light = !!a.light_first; }
      refresh(true); const tr = trs[0];
      return { ok: true, layer: L.name, pattern: tr.pic ? S.assets[tr.pic]?.name : 'its own light', first: tr.light ? 'light' : 'dark', softness: tr.soft ?? 15 };
    },
  });
  return { apply, even };
})();
