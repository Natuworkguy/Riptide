// Replace with: a picture layer or a clip shows another picture or clip in its place, with everything done to it
// kept: where it is, its turn and size (its height follows the new one's shape, unless Keep the box is picked), its
// keys, crop, grade, masks, effects, transitions and, for a clip, where it sits on the timeline and its trims, as
// far as the new footage reaches. Right-click the layer, Replace with, and pick from Media or a file. Right-click a
// picture or clip in Media, Replace everywhere with, and every layer that shows it changes at once, as a template's
// placeholder footage is swapped for the real thing. Painting on a picture goes over to the new one when both are
// the same size. One step to undo. Agents use replace_media.
const Replace = (() => {
  const kindOf = id => { const a = S.assets?.[id]; if (!a) return null; if (a.kind === 'painted') return kindOf(a.base); return a.kind === 'video' ? 'video' : a.kind ? a.kind : 'image'; };
  const baseOf = id => S.assets?.[id]?.kind === 'painted' ? S.assets[id].base : id;
  const bare = n => String(n || '').replace(/\.[^.]+$/, '');
  const media = kind => Object.keys(S.assets || {}).filter(id => kindOf(id) === kind && S.assets[id].kind !== 'painted');
  const users = id => S.layers.filter(L => (L.type === 'image' || L.type === 'video') && baseOf(L.p.asset) === id);

  // one layer onto another picture or clip, with no undo step of its own
  function onto(L, nid, keep = 'width') {
    const want = L.type === 'video' ? 'video' : 'image';
    if (kindOf(nid) !== want) throw new Error(`${L.name} is ${want === 'video' ? 'a clip' : 'a picture'}: pick ${want === 'video' ? 'a clip' : 'a picture'} to put in its place`);
    const was = S.assets[L.p.asset], wasBase = S.assets[baseOf(L.p.asset)], na = S.assets[nid];
    let id = nid, paint = false;
    // painting goes over when the pictures are the same size; otherwise it stays with the old one
    if (was?.kind === 'painted' && was.paint?.length && wasBase && wasBase.w === na.w && wasBase.h === na.h) {
      id = 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      S.assets[id] = { kind: 'painted', name: na.name, base: nid, w: na.w, h: na.h, paint: JSON.parse(JSON.stringify(was.paint)) }; paint = true; }
    // its box: the height follows the new shape (or the width, or neither), keys included
    const oa = (wasBase?.w || 1) / (wasBase?.h || 1), nw = na.w || 1, nh = na.h || 1, ratio = (nw / nh) / oa;
    if (Math.abs(ratio - 1) > 1e-3) {
      if (keep === 'width') { L.p.h = Math.max(1, Math.round(L.p.h / ratio)); for (const k of L.keys.h || []) k.v = Math.max(1, Math.round(k.v / ratio)); }
      else if (keep === 'height') { L.p.w = Math.max(1, Math.round(L.p.w * ratio)); for (const k of L.keys.w || []) k.v = Math.max(1, Math.round(k.v * ratio)); }
    }
    if (L.name.toLowerCase() === bare(wasBase?.name).toLowerCase()) L.name = bare(na.name);
    L.p.asset = id;
    // a clip keeps its place and trims, as far as the new footage reaches
    let shortened = false;
    if (L.type === 'video') {
      const dur = +na.dur || 0, sp = Math.max(.01, (+L.p.speed || 100) / 100);
      if (dur) { L.p.vin = Math.max(0, Math.min(+L.p.vin || 0, dur - .05)); const reach = L.in + (dur - L.p.vin) / sp; if (L.out > reach + 1e-6) { L.out = Math.max(L.in + 1 / FPS, frame(reach)); shortened = true; } }
    }
    return { layer: L.id, name: L.name, asset: id, painting_kept: paint, shortened };
  }
  function one(L, nid, keep) { const r = onto(L, nid, keep); commit(); refresh(); status(`${L.name} now shows ${S.assets[nid].name}${r.shortened ? ', cut to the new clip\'s length' : ''}`); return r; }
  function everywhere(oldId, nid, keep) {
    const ls = users(oldId); if (!ls.length) throw new Error('Nothing shows that');
    const out = ls.map(L => onto(L, nid, keep)); commit(); refresh(); status(`${ls.length} layer${ls.length === 1 ? '' : 's'} now show${ls.length === 1 ? 's' : ''} ${S.assets[nid].name}`); return out;
  }
  // a new file, brought in and put in place
  function fromFile(kind, then) {
    const inp = Object.assign(document.createElement('input'), { type: 'file', accept: kind === 'video' ? 'video/*,.mov,.mkv,.mxf,.avi,.mts' : 'image/*,.psd,.tif,.tiff,.exr,.dng,.cr2,.cr3,.nef,.arw' });
    inp.onchange = async () => { const f = inp.files?.[0]; if (!f) return; const ids = await addAssets([f]); const id = (ids || []).find(x => kindOf(x) === kind); if (!id) return status(`${f.name} is not ${kind === 'video' ? 'a clip' : 'a picture'}`); try { then(id); } catch (e) { status(e.message); } };
    inp.click();
  }
  const pickList = (kind, skip, act) => [...media(kind).filter(id => id !== skip).map(id => ({ label: S.assets[id].name, act: () => { try { act(id); } catch (e) { status(e.message); } } })), { label: 'A file…', act: () => fromFile(kind, act) }];
  (window.LAYER_MENU ||= []).push(L => {
    if (L?.type !== 'image' && L?.type !== 'video') return [];
    const kind = L.type === 'video' ? 'video' : 'image', cur = baseOf(L.p.asset);
    return [{ label: 'Replace with', sub: [...pickList(kind, cur, id => one(L, id)), { label: 'Keep the box, from Media', sub: media(kind).filter(id => id !== cur).map(id => ({ label: S.assets[id].name, act: () => { try { one(L, id, 'box'); } catch (e) { status(e.message); } } })) }] }];
  });
  // in Media: every layer that shows it
  (window.CONTEXT_MENUS ||= []).push(e => {
    const el = e.target.closest?.('.asset[data-asset]'); if (!el) return null; const id = el.dataset.asset, kind = kindOf(id);
    if (kind !== 'image' && kind !== 'video') return null; const n = users(id).length; if (!n) return null;
    return [{ head: S.assets[id].name, note: `${n} layer${n === 1 ? '' : 's'} show${n === 1 ? 's' : ''} it` },
      { label: 'Add to canvas', icon: ICON.plus, act: () => addImageLayer(id) },
      { label: 'Replace everywhere with', sub: pickList(kind, id, nid => everywhere(id, nid)) },
      ...(typeof Bins !== 'undefined' ? Bins.menuFor('a:' + id) : []),
      { label: 'Remove from project', icon: ICON.trash, danger: true, act: () => el.querySelector('[data-rm]')?.click() }];
  });
  const findMedia = v => { const want = String(v ?? ''), low = bare(want).toLowerCase(); return Object.keys(S.assets || {}).find(id => id === want) || Object.keys(S.assets || {}).find(id => S.assets[id].kind !== 'painted' && (S.assets[id].name === want || bare(S.assets[id].name).toLowerCase() === low)) || null; };
  LIVE.ops.replace_media = a => {
    const nid = findMedia(a?.with); if (!nid) throw new Error(`No picture or clip ${JSON.stringify(a?.with)} in Media`);
    const keep = a.keep ?? 'width'; if (!['width', 'height', 'box'].includes(keep)) throw new Error('keep is width, height or box');
    if (a.everywhere) { const old = findMedia(a.media); if (!old) throw new Error(`No picture or clip ${JSON.stringify(a.media)} in Media`); return { ok: true, layers: everywhere(old, nid, keep) }; }
    const L = S.layers.find(l => String(l.id) === String(a.layer) || l.name === a.layer); if (!L) throw new Error(`No layer ${JSON.stringify(a.layer)}`);
    if (L.type !== 'image' && L.type !== 'video') throw new Error(`${L.name} is not a picture or a clip`);
    return { ok: true, ...one(L, nid, keep) };
  };
  return { onto, one, everywhere, users };
})();
