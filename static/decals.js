// Decals for a world: a picture, words or a mark laid onto whatever the decal's box takes in, the way a poster is
// pasted on a wall, a logo sprayed on a crate, paint on a road or a stain on a floor. The decal is a box (Size m)
// that throws its picture along its own depth onto every surface inside it that faces it, following their shape
// (round a corner, over steps, down a car's side), with nothing showing on surfaces turned away. Pick a picture from
// the project (a PNG keeps its see-through parts), or words in a colour, or a ready mark: a stain, cracks, a road
// arrow or a zebra crossing. Opacity fades it. In the scene editor its box shows as an outline with an arrow for the
// way it throws, hidden in the film. Agents use add_decal.
(() => {
  const T = window.RiptideThree, M = World.M, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const MARKS = [['picture', 'A picture'], ['words', 'Words'], ['stain', 'A stain'], ['cracks', 'Cracks'], ['arrow', 'A road arrow'], ['stripes', 'A zebra crossing']];
  const sizeOf = P => (Array.isArray(P.size) ? P.size : [1, 1, .5]).map(v => Math.max(.01, +v || 1));
  const rnd = seed => { let s = (seed >>> 0) || 1; return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296; };

  // ----- its picture -----
  const texCache = new Map();
  function canvasMark(P) {
    const kind = P.mark || 'stain', c = document.createElement('canvas'), W = 512, H = Math.round(512 * clamp(sizeOf(P)[1] / sizeOf(P)[0], .25, 4)); c.width = W; c.height = H;
    const g = c.getContext('2d'), r = rnd(+P.seed || 7);
    if (kind === 'words') { const lines = String(P.text || 'Words').split('\n'), fs = Math.min(H / lines.length * .8, W / Math.max(...lines.map(l => l.length || 1)) * 1.6);
      g.fillStyle = P.color || '#ffffff'; g.font = `800 ${fs}px Inter, system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      lines.forEach((l, i) => g.fillText(l, W / 2, H / 2 + (i - (lines.length - 1) / 2) * fs * 1.1)); }
    else if (kind === 'stain') { for (let i = 0; i < 60; i++) { const x = W / 2 + (r() - .5) * W * .5, y = H / 2 + (r() - .5) * H * .5, rr = (.05 + r() * .22) * Math.min(W, H), gr = g.createRadialGradient(x, y, 0, x, y, rr);
        gr.addColorStop(0, `rgba(30,24,18,${.08 + r() * .1})`); gr.addColorStop(1, 'rgba(30,24,18,0)'); g.fillStyle = gr; g.fillRect(0, 0, W, H); } }
    else if (kind === 'cracks') { g.strokeStyle = 'rgba(20,18,16,.85)'; g.lineCap = 'round';
      const crack = (x, y, a, len, w, d) => { if (d > 5 || len < 6) return; const n = 6; let px = x, py = y; g.lineWidth = w; g.beginPath(); g.moveTo(px, py);
        for (let i = 0; i < n; i++) { a += (r() - .5) * .9; px += Math.cos(a) * len / n; py += Math.sin(a) * len / n; g.lineTo(px, py); if (r() < .35) crack(px, py, a + (r() - .5) * 2, len * .55, w * .6, d + 1); }
        g.stroke(); };
      for (let i = 0; i < 4; i++) crack(W / 2, H / 2, r() * Math.PI * 2, Math.min(W, H) * .45, 4, 0); }
    else if (kind === 'arrow') { g.fillStyle = P.color || '#f4f4f0'; g.beginPath(); g.moveTo(W * .5, H * .04); g.lineTo(W * .86, H * .4); g.lineTo(W * .62, H * .4); g.lineTo(W * .62, H * .96); g.lineTo(W * .38, H * .96); g.lineTo(W * .38, H * .4); g.lineTo(W * .14, H * .4); g.closePath(); g.fill(); }
    else if (kind === 'stripes') { g.fillStyle = P.color || '#f4f4f0'; const n = 6; for (let i = 0; i < n; i++) g.fillRect(i * W / n + W / n * .2, 0, W / n * .6, H); }
    // worn: paint and marks are a little patchy
    if (kind !== 'stain' && kind !== 'cracks' && +P.wear > 0) { g.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 900 * +P.wear / 100; i++) { g.fillStyle = `rgba(0,0,0,${r() * .6})`; g.fillRect(r() * W, r() * H, 1 + r() * 6, 1 + r() * 6); } g.globalCompositeOperation = 'source-over'; }
    return c;
  }
  function textureOf(P) {
    const pic = (P.mark || 'picture') === 'picture' ? P.picture : null, key = pic ? 'pic|' + pic : JSON.stringify([P.mark, P.text, P.color, P.seed, P.wear, sizeOf(P)[0], sizeOf(P)[1]]);
    if (texCache.has(key)) return texCache.get(key);
    let tex = null;
    if (pic) { const im = typeof imageFor === 'function' ? imageFor(pic) : null; if (!im) return null; tex = new T.Texture(im); const ready = () => { tex.needsUpdate = true; World.version++; if (typeof render === 'function') render(); if (typeof SceneEd !== 'undefined') SceneEd.redraw?.(); };
      if (im.complete !== false && (im.naturalWidth || im.width)) tex.needsUpdate = true; else im.addEventListener?.('load', ready, { once: true }); }
    else { tex = new T.CanvasTexture(canvasMark(P)); }
    tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 8; texCache.set(key, tex); if (texCache.size > 40) texCache.delete(texCache.keys().next().value);
    return tex;
  }

  // ----- the box, for the editor -----
  World.custom.decal = P => {
    const g = new T.Group(), [w, h, d] = sizeOf(P).map(v => v * M), box = new T.LineSegments(new T.EdgesGeometry(new T.BoxGeometry(w, h, d)), new T.LineBasicMaterial({ color: 0x4c8dff }));
    const arrow = new T.ArrowHelper(new T.Vector3(0, 0, -1), new T.Vector3(0, 0, d / 2), Math.max(d, .2 * M), 0x4c8dff);
    g.add(box, arrow); g.traverse(n => { n.userData.guide = true; n.userData.decalGuide = true; }); return g;
  };
  World.partDefaults ||= {};
  World.partDefaults.decal = () => ({ size: [1, 1, .5] });

  // ----- laying it on: every triangle in the box that faces it, cut to the box -----
  const PLANES = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  function clip(poly, n, h) {
    const out = []; for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length], da = h - (a.p.x * n[0] + a.p.y * n[1] + a.p.z * n[2]), db = h - (b.p.x * n[0] + b.p.y * n[1] + b.p.z * n[2]);
      if (da >= 0) out.push(a); if ((da >= 0) !== (db >= 0)) { const u = da / (da - db); out.push({ p: a.p.clone().lerp(b.p, u), n: a.n.clone().lerp(b.n, u).normalize() }); } }
    return out;
  }
  function lay(P, node, B, extra) {
    B.props.updateMatrixWorld(true);
    const toProps = B.props.matrixWorld.clone().invert(), D = toProps.clone().multiply(node.matrixWorld), inv = D.clone().invert(), [w, h, d] = sizeOf(P).map(v => v * M / 2);
    const dbox = new T.Box3(new T.Vector3(-w, -h, -d), new T.Vector3(w, h, d)).applyMatrix4(D), pos = [], nor = [], uv = [], lift = .003 * M;
    const take = (mesh, rel) => {
      const geo = mesh.geometry, P0 = geo?.attributes?.position; if (!P0 || P0.count > 300000) return;
      if (!geo.boundingBox) geo.computeBoundingBox(); if (!geo.boundingBox.clone().applyMatrix4(rel).intersectsBox(dbox)) return;
      const m = inv.clone().multiply(rel), nm = new T.Matrix3().getNormalMatrix(m), N0 = geo.attributes.normal, idx = geo.index, n = idx ? idx.count : P0.count;
      const v = i => { const k = idx ? idx.getX(i) : i; const p = new T.Vector3().fromBufferAttribute(P0, k).applyMatrix4(m); const q = N0 ? new T.Vector3().fromBufferAttribute(N0, k).applyMatrix3(nm).normalize() : null; return { p, n: q }; };
      for (let i = 0; i + 2 < n; i += 3) {
        let tri = [v(i), v(i + 1), v(i + 2)];
        const fn = new T.Vector3().subVectors(tri[1].p, tri[0].p).cross(new T.Vector3().subVectors(tri[2].p, tri[0].p)); if (fn.lengthSq() < 1e-12) continue; fn.normalize();
        // only what faces the way it throws from (its front, +z)
        if (fn.z < .15) continue;
        for (const t of tri) if (!t.n) t.n = fn.clone();
        const lo = tri.reduce((a, t) => a.min(t.p), new T.Vector3(Infinity, Infinity, Infinity)), hi = tri.reduce((a, t) => a.max(t.p), new T.Vector3(-Infinity, -Infinity, -Infinity));
        if (lo.x > w || hi.x < -w || lo.y > h || hi.y < -h || lo.z > d || hi.z < -d) continue;
        for (let k = 0; k < 6 && tri.length; k++) tri = clip(tri, PLANES[k], [w, w, h, h, d, d][k]);
        for (let k = 1; k + 1 < tri.length; k++) for (const t of [tri[0], tri[k], tri[k + 1]]) {
          const q = t.p.clone().addScaledVector(fn, lift).applyMatrix4(D), nn = t.n.clone().transformDirection(D);
          pos.push(q.x, q.y, q.z); nor.push(nn.x, nn.y, nn.z); uv.push(t.p.x / (2 * w) + .5, t.p.y / (2 * h) + .5); }
      }
    };
    B.props.traverse(mesh => { if (!mesh.isMesh || mesh.userData.decal || mesh.userData.guide || !mesh.visible) return; let hidden = false; for (let q = mesh; q && q !== B.props; q = q.parent) if (!q.visible || q.userData.guide) hidden = true; if (hidden) return;
      const ms = Array.isArray(mesh.material) ? mesh.material : [mesh.material]; if (ms.some(x => x?.transparent && !x.depthWrite)) return; take(mesh, toProps.clone().multiply(mesh.matrixWorld)); });
    for (const x of extra) take(x, x.matrix);
    if (!pos.length) return null;
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    return g;
  }
  // the ground, as a flat sheet to lay onto where there is one
  const groundSheet = (() => { let m = null; return () => { if (!m) { const g = new T.PlaneGeometry(4000 * M, 4000 * M); g.rotateX(-Math.PI / 2); m = new T.Mesh(g); m.matrix.identity(); } return m; }; })();
  const decalsIn = (list, out = []) => { for (const P of Array.isArray(list) ? list : []) { if (P?.type === 'decal' && !P.hidden) out.push(P); if (P?.children?.length) decalsIn(P.children, out); } return out; };
  const made = new WeakMap();
  World.stageHooks.push(({ B, o }) => {
    if (!B?.props) return; const ds = decalsIn(o?.objects); const old = made.get(B); if (old) { old.parent?.remove(old); made.delete(B); }
    if (!ds.length) return;
    const group = new T.Group(); group.name = 'Decals';
    for (const P of ds) {
      let node = null; B.props.traverse(n => { if (!node && n.userData.partId === P.id && !n.isMesh && !n.userData.guide) node = n; }); if (!node) continue;
      const tex = textureOf(P); if (!tex) continue;
      const extra = o.ground && o.ground !== 'none' && o.ground !== 'ocean' ? [groundSheet()] : [];
      const g = lay(P, node, B, extra); if (!g) continue;
      const mat = new T.MeshStandardMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, roughness: clamp(+P.rough || 70, 0, 100) / 100, opacity: clamp(P.opacity ?? 100, 0, 100) / 100 });
      const mesh = new T.Mesh(g, mat); mesh.userData.decal = true; mesh.userData.partId = P.id; mesh.receiveShadow = true; mesh.renderOrder = 2; group.add(mesh);
    }
    if (group.children.length) { B.props.add(group); made.set(B, group); }
  });

  // ----- adding one, and its settings -----
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const pictures = () => Object.entries(S.assets || {}).filter(([, a]) => !a.kind && a.src || a.kind === 'painted').map(([id, a]) => [id, a.name || 'Picture']);
  if (typeof SceneEd !== 'undefined') {
    SceneEd.add('decal', { type: 'decal', mark: 'stain', at: [0, .25, -3], turn: [-90, 0, 0], size: [1.2, 1.2, .5] }, 'Decal');
    SceneEd.extras.push({
      rerender: (P, k) => P?.type === 'decal' && k === 'mark',
      inspector(P) {
        if (P?.type !== 'decal') return ''; const k = P.mark || 'picture', pics = pictures();
        return `<div class="hd">Decal</div>
          <label class="f wide"><span>Lays on</span><select data-k="mark">${MARKS.map(([v, l]) => `<option value="${v}"${k === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
          ${k === 'picture' ? `<label class="f wide"><span>Picture</span><select data-k="picture"><option value="">Pick one</option>${pics.map(([id, n]) => `<option value="${esc(id)}"${P.picture === id ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></label>` : ''}
          ${k === 'words' ? `<label class="f wide"><span>Words</span><textarea data-k="text" rows="2">${esc(P.text || '')}</textarea></label>` : ''}
          ${['words', 'arrow', 'stripes'].includes(k) ? `<label class="f"><span>Colour</span><input type="color" data-k="color" value="${esc(P.color || '#f4f4f0')}"></label><label class="f"><span>Worn %</span><input type="number" step="5" data-k="wear" value="${+P.wear || 0}"></label>` : ''}
          <label class="f"><span>Opacity %</span><input type="number" step="5" data-k="opacity" value="${P.opacity ?? 100}"></label>
          <p class="note">It throws along its arrow onto everything inside its box that faces it, following its shape. Turn the box to aim it at a wall, a floor or a prop.</p>`;
      },
    });
  }
  // ----- agents -----
  LIVE.ops.add_decal = a => {
    const L = S.layers.find(l => l.type === 'world' && (a?.layer == null || String(l.id) === String(a.layer) || l.name === a.layer)); if (!L) throw new Error('There is no 3D world');
    const mark = a?.mark ?? (a?.picture ? 'picture' : a?.text ? 'words' : 'stain'); if (!MARKS.some(m => m[0] === mark)) throw new Error(`mark is ${MARKS.map(m => m[0]).join(', ')}`);
    let pic = null;
    if (mark === 'picture') { const want = String(a.picture ?? ''), bare = n => String(n || '').replace(/\.[a-z0-9]+$/i, '').toLowerCase();
      pic = Object.keys(S.assets || {}).find(id => id === want || S.assets[id].name === want || bare(S.assets[id].name) === bare(want))
        || S.layers.find(l => l.type === 'image' && (l.name === want || String(l.id) === want))?.p.asset || null;
      if (!pic || !S.assets?.[pic]) throw new Error(`No picture ${JSON.stringify(a.picture)} in the project`); }
    const faces = { down: [-90, 0, 0], floor: [-90, 0, 0], forward: [0, 0, 0], wall: [0, 0, 0], back: [0, 180, 0], left: [0, 90, 0], right: [0, -90, 0] };
    if (a.facing != null && !faces[a.facing]) throw new Error(`facing is ${Object.keys(faces).join(', ')}`);
    const P = { type: 'decal', mark, name: a.name || (mark === 'picture' ? String(S.assets[pic].name || 'Picture').replace(/\.[a-z0-9]+$/i, '') : mark === 'words' && a.text ? String(a.text).split('\n')[0].slice(0, 30) : MARKS.find(m => m[0] === mark)[1].replace(/^An? /, '').replace(/^./, c => c.toUpperCase())), at: Array.isArray(a.at) ? a.at.map(Number) : [0, .25, -3],
      turn: Array.isArray(a.turn) ? a.turn.map(Number) : faces[a.facing || 'down'], size: Array.isArray(a.size) ? a.size.map(Number) : [1.2, 1.2, .5] };
    if (pic) P.picture = pic; if (a.text != null) P.text = String(a.text); if (a.color != null) P.color = String(a.color); if (a.opacity != null) P.opacity = clamp(+a.opacity, 0, 100); if (a.wear != null) P.wear = clamp(+a.wear, 0, 100);
    (L.p.objects ||= []).push(P); World.ensureIds([P]); commit(); refresh(true); if (typeof SceneEd !== 'undefined' && SceneEd.open_) SceneEd.refreshUI();
    return { ok: true, prop: P.id, name: P.name, mark, at: P.at, turn: P.turn, size: P.size };
  };
  window.Decals = { lay, textureOf };
})();
