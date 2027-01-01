// Remove the background: right-click a picture, Remove the background, and its subject (a product, a person, a pet)
// is found by itself and everything round it made see-through, as a new picture in its place (a selection made on the
// picture first in Paint and select is used instead). Bring the background back undoes it at any time. Put it on a
// backdrop adds a clean backdrop under it, white, a colour or a soft gradient, and a soft shadow where it stands, the
// product-photo look. Agents use remove_background.
const BgRemove = (() => {
  const can = L => !!L && L.type === 'image' && !!L.p.asset;
  async function pixels(id) {
    const im = imageFor(id); for (let i = 0; i < 100 && !(im?.complete && im.naturalWidth); i++) await new Promise(r => setTimeout(r, 30));
    const w = im?.naturalWidth, h = im?.naturalHeight; if (!w) throw new Error('That picture has not loaded yet');
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0); return { c, g, w, h };
  }
  async function remove(L, o = {}) {
    if (!can(L)) throw new Error('Pick a picture');
    const src = L.p.bgOrig || L.p.asset, { c, g, w, h } = await pixels(src);
    let alpha = null;
    const sel = typeof Pixels !== 'undefined' && Pixels.selectionOf ? Pixels.selectionOf(L) : null;
    if (sel) { const m = document.createElement('canvas'); m.width = w; m.height = h; const mg = m.getContext('2d'); mg.drawImage(sel, 0, 0, w, h); const d = mg.getImageData(0, 0, w, h).data; alpha = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) alpha[i] = d[i * 4 + 3]; }
    else { const box = o.box || [w * .03, h * .03, w * .97, h * .97], r = Subject.cut(g.getImageData(0, 0, w, h), box); alpha = r.alpha; }
    let n = 0; for (let i = 0; i < w * h; i++) if (alpha[i] > 127) n++;
    if (n < w * h * .01) throw new Error(`No clear subject was found in ${L.name}: select it first in Paint and select`);
    const img = g.getImageData(0, 0, w, h), D = img.data; for (let i = 0; i < w * h; i++) D[i * 4 + 3] = Math.round(D[i * 4 + 3] * alpha[i] / 255); g.putImageData(img, 0, 0);
    const blob = await new Promise(r => c.toBlob(r, 'image/png')), base = String(S.assets[src]?.name || L.name).replace(/\.[a-z0-9]+$/i, '');
    const [id] = await addAssets([new File([blob], `${base} (no background).png`, { type: 'image/png' })]);
    commit(); const h0 = hi;
    L.p.bgOrig = src; L.p.asset = id;
    // where it stands: the subject's lowest solid row and how wide it is there, for the shadow
    let bottom = 0, x0 = w, x1 = 0; for (let y = h - 1; y >= 0 && !bottom; y--) for (let x = 0; x < w; x++) if (alpha[y * w + x] > 160) { bottom = y; break; }
    for (let y = Math.max(0, bottom - Math.round(h * .08)); y <= bottom; y++) for (let x = 0; x < w; x++) if (alpha[y * w + x] > 160) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); }
    let made = [];
    if (o.backdrop && o.backdrop !== 'none') made = backdrop(L, o.backdrop, o.shadow !== false ? { bottom: bottom / h, x0: x0 / w, x1: x1 / w } : null);
    refresh(true);
    if (hi > h0 + 1) { hist.splice(h0 + 1, hi - h0 - 1); hi = h0 + 1; updateHistoryButtons(); }
    return { asset: id, kept: +(n / (w * h)).toFixed(3), backdrop: made.map(X => X.name) };
  }
  // a backdrop under the picture filling the canvas, and a soft shadow where the subject stands
  function backdrop(L, kind, foot) {
    const i = S.layers.indexOf(L), made = [];
    const fill = kind === 'gradient' ? '#ffffff' : /^#[0-9a-f]{3,8}$/i.test(kind) ? kind : '#ffffff';
    const B = makeLayer('rect', { x: S.w / 2, y: S.h / 2, w: S.w, h: S.h, fill, radius: 0, strokeWidth: 0, ...(kind === 'gradient' ? { grad: 'radial', fill: '#ffffff', fill2: '#d9dde3' } : {}) }, 'Backdrop'); made.push(B);
    if (foot) { const b = canvasBox(L, time), fx = b.x - b.ex + (foot.x0 + foot.x1) / 2 * 2 * b.ex, fy = b.y - b.ey + foot.bottom * 2 * b.ey, fw = Math.max(20, (foot.x1 - foot.x0) * 2 * b.ex * 1.05);
      const Sh = makeLayer('ellipse', { x: Math.round(fx), y: Math.round(fy), w: Math.round(fw), h: Math.round(fw * .14), fill: '#000000', opacity: .38, blur: Math.round(fw * .06), strokeWidth: 0 }, 'Shadow'); made.push(Sh); }
    S.layers = S.layers.filter(X => !made.includes(X)); S.layers.splice(i, 0, ...made);
    for (const X of made) { X.in = lin(L); X.out = lout(L); if (L.parent != null) X.parent = L.parent; }
    return made;
  }
  function restore(L) { if (!L?.p.bgOrig) throw new Error(`${L?.name || 'That'} still has its background`); L.p.asset = L.p.bgOrig; delete L.p.bgOrig; commit(); refresh(true); }
  const say = (L, r) => status(`${L.name} has no background now (${Math.round(r.kept * 100)}% of it kept)${r.backdrop.length ? ', on a backdrop' : ''}: paint its mask to tidy the edge`);
  (window.LAYER_MENU ||= []).push(L => !can(L) ? [] : L.p.bgOrig ? [{ label: 'Bring the background back', act: () => { restore(L); status(`${L.name} has its background again`); } },
    { label: 'Put it on a backdrop', act: () => { backdrop(L, 'gradient', null); commit(); refresh(true); status(`${L.name} is on a backdrop`); } }]
    : [{ label: 'Remove the background', act: () => { status('Finding the subject…'); remove(L).then(r => say(L, r)).catch(e => status(e.message)); } },
      { label: 'Remove the background, on a backdrop', act: () => { status('Finding the subject…'); remove(L, { backdrop: 'gradient' }).then(r => say(L, r)).catch(e => status(e.message)); } }]);
  COMMANDS.push({ group: 'Image', label: 'Remove the background', keys: [], run: () => { const L = cur(); if (!can(L)) return status('Pick a picture'); remove(L).then(r => say(L, r)).catch(e => status(e.message)); } });
  LIVE.ops.remove_background = async a => {
    const L = S.layers.find(l => String(l.id) === String(a?.layer) || l.name === a?.layer) || (a?.layer == null ? cur() : null); if (!L) throw new Error(`No layer ${JSON.stringify(a?.layer)}`);
    if (a?.restore) { restore(L); return { ok: true, layer: L.id, restored: true }; }
    if (a?.box && (!Array.isArray(a.box) || a.box.length !== 4)) throw new Error('box is [left, top, right, bottom] in the picture\'s own pixels');
    const r = await remove(L, { box: a?.box, backdrop: a?.backdrop || 'none', shadow: a?.shadow !== false }); return { ok: true, layer: L.id, ...r };
  };
  return { remove, restore, backdrop };
})();
