// Words behind the subject, as the magazine-cover look: right-click a text (or any layer) lying over a photo or a clip
// (over a clip the subject is followed through every frame, so a title can sit behind someone walking), Put
// behind the subject, and the photo's subject, a person, a building, a mountain, is cut out by itself and laid over
// the text, so the words run behind it while the background stays behind the words. The cut-out is its own picture
// layer that follows the photo (it takes the photo's place and size and moves with it), to fix with a mask like any other layer;
// a selection made in Paint and select on the photo is used in place of the automatic cut. One step to undo. Agents
// use behind_subject.
const Behind = (() => {
  const overlaps = (a, b) => Math.abs(a.x - b.x) < a.ex + b.ex && Math.abs(a.y - b.y) < a.ey + b.ey;
  // the picture the layer lies over: the top one under it in the stack whose box it crosses
  function photoUnder(T) {
    const i = S.layers.indexOf(T), b = canvasBox(T, time);
    for (let j = i - 1; j >= 0; j--) { const P = S.layers[j]; if ((P.type === 'image' || P.type === 'video') && P.parent === T.parent && visibleAt(P, time) && !P.p.behindOf && overlaps(canvasBox(P, time), b)) return P; }
    return null;
  }
  async function keep(canvas, name) {
    const blob = await new Promise(r => canvas.toBlob(r, 'image/png')), src = await readURL(blob), im = new Image(); im.src = src; await im.decode();
    const id = 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); S.assets[id] = { name, src, w: im.naturalWidth, h: im.naturalHeight }; im._src = src; IMG[id] = im; return id;
  }
  async function put(T, o = {}) {
    if (!T) throw new Error('Pick the words to put behind the subject'); if ((T.type === 'image' || T.type === 'video') && !o.photo) throw new Error('Pick the words (or the layer) that should go behind the subject, not the photo');
    const P = o.photo || photoUnder(T); if (!P) throw new Error(`${T.name} is not over a photo`);
    if (P.type === 'video') return putClip(T, P, o);
    const img = imageFor(P.p.asset), iw = img?.naturalWidth || img?.width, ih = img?.naturalHeight || img?.height; if (!iw) throw new Error(`${P.name} has not loaded yet`);
    const c = document.createElement('canvas'); c.width = iw; c.height = ih; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
    let mask = null;
    // a selection already made on the photo is the subject; otherwise it is found inside a box a little in from the edges
    const sel = typeof Pixels !== 'undefined' && Pixels.selectionOf ? Pixels.selectionOf(P) : null;
    if (sel) { mask = sel; }
    else {
      const box = o.box || [iw * .03, ih * .03, iw * .97, ih * .97], r = Subject.cut(g.getImageData(0, 0, iw, ih), box);
      const m = document.createElement('canvas'); m.width = iw; m.height = ih; const mg = m.getContext('2d'), md = mg.createImageData(iw, ih);
      let n = 0; for (let k = 0; k < iw * ih; k++) { const a = r.alpha[k]; md.data[k * 4 + 3] = a; if (a > 127) n++; }
      if (n < iw * ih * .01) throw new Error(`No clear subject was found in ${P.name}: select it first in Paint and select`);
      mg.putImageData(md, 0, 0); mask = m;
    }
    g.globalCompositeOperation = 'destination-in'; g.drawImage(mask, 0, 0);
    const asset = await keep(c, `${P.name} subject.png`);
    // the cut-out in the photo's place, with its size and moves, just above the words
    const X = JSON.parse(JSON.stringify(P)); X.id = uid++; X.name = `${P.name} subject`; X.p.asset = asset; X.p.behindOf = T.id; delete X.mask;
    // it follows the photo, so moving, turning or growing the photo later takes the cut-out with it
    if (linkable(P)) { for (const k of ['x', 'y', 'rotation', 'scale', 'sx', 'sy']) delete X.keys[k]; Object.assign(X.p, { x: 0, y: 0, rotation: 0, scale: 1, sx: 1, sy: 1, link: String(P.id) }); }
    S.layers.splice(S.layers.indexOf(T) + 1, 0, X); setSelection([X.id]); commit(); refresh(true);
    return X;
  }
  // over a clip: a copy of the clip above the words, following it, silent, showing only its subject as it is
  // followed frame by frame (rotoclip.js), found in a box a little in from the clip's edges on the frame at the playhead
  async function putClip(T, V, o = {}) {
    if (typeof RotoClip === 'undefined') throw new Error('Cutting out a subject through a clip is not here');
    const vw = V.p.vw || S.assets[V.p.asset]?.w || V.p.w, vh = V.p.vh || S.assets[V.p.asset]?.h || V.p.h;
    commit(); const h0 = hi;
    const X = JSON.parse(JSON.stringify(V)); X.id = uid++; X.name = `${V.name} subject`; X.p.behindOf = T.id; X.p.mute = true; X.p.vol = 0; delete X.mask; delete X.p.roto;
    if (linkable(V)) { for (const k of ['x', 'y', 'rotation', 'scale', 'sx', 'sy']) delete X.keys[k]; Object.assign(X.p, { x: 0, y: 0, rotation: 0, scale: 1, sx: 1, sy: 1, link: String(V.id) }); }
    S.layers.splice(S.layers.indexOf(T) + 1, 0, X); refresh(true);
    try { await RotoClip.cutThrough(X, o.box || [vw * .03, vh * .03, vw * .97, vh * .97], o.at ?? time, o.fps || 12, f => status(`Finding the subject through ${V.name}… ${Math.round(f * 100)}%`)); }
    catch (e) { S.layers.splice(S.layers.indexOf(X), 1); refresh(true); throw e; }
    setSelection([X.id]); refresh(true);
    if (hi > h0 + 1) { hist.splice(h0 + 1, hi - h0 - 1); hi = h0 + 1; updateHistoryButtons(); }
    return X;
  }
  const can = L => L && L.type !== 'image' && L.type !== 'video' && L.type !== 'camera' && L.type !== 'group' && !!photoUnder(L);
  // over a clip the subject is boxed by hand on the frame at the playhead, as for a cut-out through a clip
  async function byHand(L) {
    const P = photoUnder(L); let o = {};
    if (P?.type === 'video') { const b = await RotoClip.pickBox(P); if (!b) return; o = { box: RotoClip.toClip(P, b) }; }
    status('Finding the subject…');
    try { const X = await put(L, o); status(`${L.name} is now behind ${X.name}` + (X.type === 'video' ? '' : ': paint its mask to fix the edge')); } catch (e) { status(e.message); }
  }
  (window.LAYER_MENU ||= []).push(L => can(L) ? [{ label: 'Put behind the subject', act: () => byHand(L) }] : []);
  COMMANDS.push({ group: 'Image', label: 'Put the words behind the subject', keys: [], run: () => { const L = cur(); if (!can(L)) return status('Select words lying over a photo or a clip'); byHand(L); } });
  LIVE.ops.behind_subject = async a => {
    const find = x => { const L = S.layers.find(l => String(l.id) === String(x) || l.name === x); if (!L) throw new Error(`No layer ${JSON.stringify(x)}`); return L; };
    const T = find(a?.layer), P = a?.photo != null ? find(a.photo) : null;
    if (a?.box && (!Array.isArray(a.box) || a.box.length !== 4)) throw new Error('box is [left, top, right, bottom] in the photo\'s or clip\'s own pixels');
    const X = await put(T, { photo: P, box: a?.box, at: a?.at }); return { ok: true, layer: X.id, name: X.name, words: T.name };
  };
  return { put, photoUnder };
})();
