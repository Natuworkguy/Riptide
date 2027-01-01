// A layer on a 3D prop: any prop in a world can wear another layer's picture, live, frame for frame, the way a
// screen in a scene plays: a clip on a television, a phone showing a design's frame, a billboard of a patch layer's
// visuals, a shader on a wall. Its picture follows the layer as it plays and moves; hide the layer itself so it shows
// only on the prop. On a box it can go on the front face only, and it can glow as a lit screen does. In the scene
// editor, a prop's Shows a layer picks it. A world cannot show itself or another world this way. Agents use
// prop_screen.
const LivePic = (() => {
  const T = window.RiptideThree; if (!T || typeof World === 'undefined') return {};
  const live = new Map();   // prop id -> its canvas, texture and materials
  let pass = 0; const drawn = renderScene; renderScene = function (...a) { pass++; return drawn.apply(this, a); };
  const source = P => S.layers.find(l => String(l.id) === String(P.texLayer)) || null;
  const usable = L => L && L.type !== 'world' && L.type !== 'camera';
  function entry(P) {
    let e = live.get(P.id);
    if (!e) { const c = document.createElement('canvas'); c.width = 1024; c.height = 576; const tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 8;
      e = { c, tex, mats: new Map(), at: null }; live.set(P.id, e); if (live.size > 64) { const k = live.keys().next().value; const x = live.get(k); x.tex.dispose(); for (const m of x.mats.values()) m.dispose(); live.delete(k); } }
    e.P = P; return e;
  }
  // the layer drawn into the prop's picture at time t, its box filling it
  function paint(e, t) {
    const L = source(e.P); if (!usable(L)) return false;
    // once a drawing of the whole picture (a prop can be built and staged in the same one)
    if (e.pass === pass && e.at === t && e.id === L.id) return true; e.pass = pass; e.at = t; e.id = L.id;
    let b; try { b = bounds(L, t); } catch (err) { return false; }
    const o = b.o, sw = Math.max(1, Math.abs(b.w * (+o.scale || 1) * (+o.sx || 1))), sh = Math.max(1, Math.abs(b.h * (+o.scale || 1) * (+o.sy || 1)));
    const cw = 1024, ch = Math.max(16, Math.min(2048, Math.round(cw * sh / sw)));
    if (e.c.width !== cw || e.c.height !== ch) { e.c.width = cw; e.c.height = ch; e.tex.dispose(); }
    const g = e.c.getContext('2d'), k = cw / sw;
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#000'; g.fillRect(0, 0, cw, ch);
    g.setTransform(k, 0, 0, k, cw / 2 - (+o.x || 0) * k, ch / 2 - (+o.y || 0) * k);
    try { drawLayer(g, L, t); } catch (err) { }
    g.setTransform(1, 0, 0, 1, 0, 0); e.tex.needsUpdate = true; return true;
  }
  World.livePicture = (P, base, t) => {
    if (!usable(source(P))) return base;
    const e = entry(P); paint(e, t);
    const glow = P.texGlow !== false, key = base.uuid + (glow ? ':g' : '');
    let m = e.mats.get(key);
    // a lit screen gives its own light and only a little of the room's; otherwise the picture is lit like paint
    if (!m) { m = base.clone(); m.map = e.tex; m.color = new T.Color(glow ? 0x1a1a1a : 0xffffff);
      if (glow && 'emissive' in m) { m.emissive = new T.Color(0xffffff); m.emissiveMap = e.tex; m.emissiveIntensity = 0.9; }
      m.needsUpdate = true; e.mats.set(key, m); }
    // on a box, the front face only (its other faces keep the prop's own look)
    return P.texFace === 'front' && P.type === 'box' ? [base, base, base, base, m, base] : m;
  };
  // every frame: the pictures of the props a world shows, at the world's moment (a prop kept from the frame before
  // keeps its material, so its picture is drawn again here)
  World.stageHooks.push(({ B, t }) => {
    if (!live.size) return;
    B.props?.traverse(n => { const id = n.userData?.partId; if (id == null) return; const e = live.get(id); if (e && e.P?.texLayer != null) paint(e, t); });
  });

  // ----- the scene editor's inspector -----
  if (typeof SceneEd !== 'undefined' && Array.isArray(SceneEd.extras)) SceneEd.extras.push({
    inspector(P) {
      if (!P || P.type === 'light' || P.type === 'camera' || P.type === 'group') return '';
      const ls = S.layers.filter(usable), h = s => String(s ?? '').replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
      let out = `<div class="hd">Shows a layer</div><label class="f"><span>Layer</span><select data-livesel><option value="">None</option>${ls.map(L => `<option value="${L.id}"${String(P.texLayer) === String(L.id) ? ' selected' : ''}>${h(L.name)}</option>`).join('')}</select></label>`;
      if (P.texLayer != null) out += `${P.type === 'box' ? `<label class="f"><span>On</span><select data-livek="texFace"><option value="all"${P.texFace !== 'front' ? ' selected' : ''}>Every face</option><option value="front"${P.texFace === 'front' ? ' selected' : ''}>The front</option></select></label>` : ''}
        <label class="f"><span>Glows</span><select data-livek="texGlow"><option value="on"${P.texGlow !== false ? ' selected' : ''}>As a lit screen</option><option value="off"${P.texGlow === false ? ' selected' : ''}>No, lit by the scene</option></select></label>`;
      return out;
    },
    input(i, P) {
      if (i.dataset.livesel != null) { if (i.value) P.texLayer = +i.value || i.value; else { delete P.texLayer; delete P.texFace; delete P.texGlow; live.delete(P.id); } SceneEd.record?.(); SceneEd.redraw?.(); SceneEd.refreshUI?.(); return true; }
      const k = i.dataset.livek; if (!k) return false;
      if (k === 'texFace') { if (i.value === 'front') P.texFace = 'front'; else delete P.texFace; }
      if (k === 'texGlow') { if (i.value === 'off') P.texGlow = false; else delete P.texGlow; }
      SceneEd.record?.(); SceneEd.redraw?.(); return true;
    },
  });

  // ----- for agents -----
  Object.assign(LIVE.ops, {
    prop_screen: a => {
      const W = S.layers.find(l => l.type === 'world' && (String(l.id) === String(a?.world) || l.name === a?.world)) || (a?.world == null ? S.layers.find(l => l.type === 'world') : null);
      if (!W) throw new Error(`No world ${JSON.stringify(a?.world)}`);
      const walk = (arr, f) => { for (const P of Array.isArray(arr) ? arr : []) { if (!P || typeof P !== 'object') continue; const r = f(P); if (r) return r; const c = walk(P.children, f); if (c) return c; } return null; };
      if (World.ensureIds) World.ensureIds(W.p.objects || []);
      const P = walk(W.p.objects, q => (q.id === a.prop || q.name === a.prop) ? q : null); if (!P) throw new Error(`No prop ${JSON.stringify(a.prop)} in ${W.name}`);
      if (a.layer === null || a.off) { delete P.texLayer; delete P.texFace; delete P.texGlow; live.delete(P.id); }
      else { const L = S.layers.find(l => String(l.id) === String(a.layer) || l.name === a.layer); if (!usable(L)) throw new Error(`No layer ${JSON.stringify(a.layer)} that a prop can show (a world cannot)`);
        P.texLayer = L.id; if (a.front != null) { if (a.front) P.texFace = 'front'; else delete P.texFace; } if (a.glow != null) { if (a.glow) delete P.texGlow; else P.texGlow = false; }
        if (a.hide_layer) L.hidden = true; }
      World.version = (World.version || 0) + 1; commit(); refresh();
      return { ok: true, prop: P.name || P.type, shows: P.texLayer != null ? S.layers.find(l => l.id === P.texLayer)?.name : null, front_only: P.texFace === 'front', glows: P.texGlow !== false };
    },
  });
  return { paint, live };
})();
