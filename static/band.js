// ---------- Model mode: a watch band made to a wrist ----------
// Make a part, Watch band wraps a band round a scanned wrist (Import, or opened here by the app that scanned it), or
// round a girth typed in when there is no scan. bandcore.js works it out; this puts it on the grid, on the wrist or laid
// flat to print, says how it fits and how smooth it is, and remakes it whenever a size changes or the scan does.
// Stripes lays a mirror of black and white lines over it: where they run on unbroken, so does the surface.
const Band = (() => {
  if (typeof BandCore === 'undefined' || typeof Parts === 'undefined' || !Parts.on || typeof Links === 'undefined') return { make() {} };
  const T = window.RiptideThree, M = World.M, C = BandCore, html = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const say = t => status(t), r4 = v => Math.round(v * 1e4) / 1e4, meshes = new WeakMap(), made = new Map(), plains = new Map();

  // ----- the wrist it goes round -----
  // the scan's skin in millimetres, in its own place
  function wristOf(asset) {
    const g = asset && World.modelGroup(asset); if (!g) { if (asset && S.assets?.[asset]) World.custom.model({ asset }, 0); return null; }
    if (meshes.has(g)) return meshes.get(g);
    g.updateMatrixWorld(true); const v = [], f = [], p = new T.Vector3();
    g.traverse(n => { const pos = n.isMesh && n.geometry?.attributes?.position; if (!pos) return; const base = v.length / 3, idx = n.geometry.index;
      for (let i = 0; i < pos.count; i++) { p.fromBufferAttribute(pos, i).applyMatrix4(n.matrixWorld); v.push(p.x * 1000, p.y * 1000, p.z * 1000); }
      const c = idx ? idx.count : pos.count; for (let i = 0; i < c; i++) f.push(base + (idx ? idx.getX(i) : i)); });
    const mesh = { v: Float64Array.from(v), f: Uint32Array.from(f) }, scan = Links.scanOf(asset), wrist = scan?.arm?.wrist ? scan.arm.wrist * 1000 : C.narrowest(mesh);
    const w = wrist == null ? null : { mesh, wrist, scan }; meshes.set(g, w); return w;
  }
  const wristFor = P => { const w = wristOf(P.on); if (w || (P.on && S.assets?.[P.on])) return w; const g = Math.max(100, Math.min(260, +P.girth || 165)); const at = -C.fix(P.band || {}).place, k = g + '|' + at; if (!plains.has(g)) plains.set(g, C.plain(g)); if (!plains.has(k)) plains.set(k, { mesh: plains.get(g).mesh, wrist: at }); return plains.get(k); };   // a girth typed in is the girth where the band sits
  // the band P asks for, worked out once for each wrist and set of sizes
  const ids = new WeakMap(); let nid = 0; const idOf = o => { if (!ids.has(o)) ids.set(o, ++nid); return ids.get(o); };
  function result(P) {
    const w = wristFor(P); if (!w) return null; const key = idOf(w) + JSON.stringify(P.band || {}); let r = made.get(key);
    if (!r) { try { r = C.make(w, P.band || {}); } catch (e) { r = { error: e.message || String(e) }; } made.set(key, r); if (made.size > 24) made.delete(made.keys().next().value); }
    return r;
  }

  // ----- drawing it -----
  let stripeTex = null, stripes = false;
  function stripeMat() {
    if (!stripeTex) { const c = document.createElement('canvas'); c.width = c.height = 1024; const g = c.getContext('2d'), n = 22; g.fillStyle = '#f4f4f4'; g.fillRect(0, 0, 1024, 1024); g.fillStyle = '#101214'; for (let i = 0; i < n; i++) g.fillRect(i * 1024 / n, 0, 512 / n, 1024); stripeTex = new T.CanvasTexture(c); stripeTex.colorSpace = T.SRGBColorSpace; stripeTex.anisotropy = 8; }
    return new T.MeshMatcapMaterial({ matcap: stripeTex });
  }
  const geos = new WeakMap();
  function geometry(m) {
    if (geos.has(m)) return geos.get(m);
    let g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(Float32Array.from(m.v), 3)); g.setIndex(m.f.flat());
    g = T.BufferGeometryUtils.toCreasedNormals ? T.BufferGeometryUtils.toCreasedNormals(g, .7) : (g.computeVertexNormals(), g); g.scale(.001, .001, .001);   // (normals first: points a hundredth apart count as one there)
    const p = g.attributes.position, uv = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) { uv[i * 2] = p.getX(i) * 20; uv[i * 2 + 1] = p.getY(i) * 20; } g.setAttribute('uv', new T.BufferAttribute(uv, 2));
    geos.set(m, g); return g;
  }
  // flat: outer side up, one strap beside the other, ready for the printer. Riptide's floor is x and z
  const flatAt = parts => { let z = 0; return parts.map(S_ => { let lo = Infinity, hi = -Infinity; for (let i = 1; i < S_.flat.v.length; i += 3) { lo = Math.min(lo, S_.flat.v[i]); hi = Math.max(hi, S_.flat.v[i]); } const at = z - lo; z += hi - lo + 6; return at; }); };
  // a plain watch, to see it with: never printed
  const cases = new Map();
  function watchNode(r) {
    const [L, W, H] = r.watch.case, round = !!r.watch.bar, key = r.watch.label; let parts = cases.get(key);
    if (!parts) {
      const shape = (k, r0) => { const s = new T.Shape(), a = L / 2 - k, b = W / 2 - k; if (round) { s.absarc(0, 0, a, 0, Math.PI * 2); return s; } const q = Math.max(1, r0 - k), e = 14, pts = []; for (const [sx, sy, from] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]]) for (let i = 0; i <= e; i++) { const t = (from + i / e) * Math.PI / 2; pts.push(new T.Vector2(sx * (a - q) + q * Math.cos(t), sy * (b - q) + q * Math.sin(t))); } s.setFromPoints(pts); return s; };
      const body = new T.ExtrudeGeometry(shape(2.6, 11), { depth: Math.max(.5, H - 5.6), bevelEnabled: true, bevelThickness: 2.6, bevelSize: 2.6, bevelSegments: 10, curveSegments: 72 }), glass = new T.ExtrudeGeometry(shape(3.4, 11), { depth: .1, bevelEnabled: true, bevelThickness: .7, bevelSize: 1.6, bevelSegments: 8, curveSegments: 72 });
      body.translate(0, 0, 2.6); glass.translate(0, 0, H - .85); parts = [T.BufferGeometryUtils.toCreasedNormals(body, .5), T.BufferGeometryUtils.toCreasedNormals(glass, .5)]; for (const g of parts) g.scale(.001, .001, .001); cases.set(key, parts);
    }
    const g = new T.Group(), a = new T.Mesh(parts[0], World.finish('metal', '#9aa0a8')), b = new T.Mesh(parts[1], World.finish('glossy', '#050608')); g.add(a, b);
    g.position.set(r.seat.x / 1000, r.seat.y / 1000, r.seat.back / 1000); g.traverse(n => { n.userData.notPart = true; n.castShadow = n.receiveShadow = true; }); return g;
  }
  const findAll = id => { for (const L of [S.model, ...S.layers]) { const f = L?.p?.objects && World.findPart(L.p.objects, id); if (f) return f.P; } return null; };
  const matrixOf = P => { const t = (P.turn || [0, 0, 0]).map(d => d * Math.PI / 180); return new T.Matrix4().compose(new T.Vector3(...(P.at || [0, 0, 0])), new T.Quaternion().setFromEuler(new T.Euler(t[0], t[1], t[2], 'YXZ')), new T.Vector3(1, 1, 1)); };
  World.custom.band = P => {
    const r = result(P), g = new T.Group(); if (!r) return null; if (r.error) return g;
    const flat = P.lay === 'flat', mat = stripes ? stripeMat() : World.finish(P.finish || 'soft-touch', P.color || '#3a4048', undefined, P), at = flat ? flatAt(r.parts) : [];
    r.parts.forEach((S_, i) => { const m = new T.Mesh(geometry(flat ? S_.flat : S_.worn), mat); m.castShadow = m.receiveShadow = true; m.name = S_.name; if (flat) { m.rotation.x = -Math.PI / 2; m.position.z = -at[i] / 1000; } g.add(m); });
    if (!flat && P.watch !== false && !stripes) g.add(watchNode(r));
    // it stays on its scan, wherever that is moved to
    const Q = !flat && P.with && findAll(P.with), holder = new T.Group(); holder.add(g);
    if (Q) { const m = matrixOf(P).invert().multiply(matrixOf(Q)); m.decompose(g.position, g.quaternion, g.scale); }
    holder.scale.setScalar(M); return holder;
  };
  World.PARTS.push('band');

  // ----- making one -----
  const list = () => Modeler.parts(), scans = () => list().filter(P => P.type === 'model' && P.asset && S.assets?.[P.asset]);
  const armish = P => Links.scanOf(P.asset)?.subject === 'arm';
  function make(o = {}) {
    if (!Modeler.on) setMode('model');
    const all = scans(), pick = o.on ? all.find(P => P.id === o.on || P.name === o.on || P.asset === o.on) : o.girth ? null : (all.includes(Modeler.selected) && Modeler.selected) || all.find(armish) || null;
    if (o.on && !pick) throw new Error(`There is no scan called ${o.on} on the grid`);
    const P = { type: 'band', name: 'Watch band', at: pick ? [...(pick.at || [0, 0, 0])] : [0, 0, 0], finish: 'soft-touch', color: '#3a4048', band: { ...(o.band || {}) } };
    if (pick) { P.on = pick.asset; P.with = pick.id; if (pick.turn) P.turn = [...pick.turn]; } else P.girth = Math.max(100, Math.min(260, +o.girth || 165));
    if (!pick) { const others = list().filter(Q => !Q.hidden && Q.type !== 'light'); Modeler.stage(); let right = -Infinity; for (const Q of others) { const b = Modeler.box(Q); if (b) right = Math.max(right, b.mid[0] + b.size[0] / 2); } if (isFinite(right)) P.at[0] = r4(right + .08); }
    const r = result(P); if (r?.error) throw new Error(r.error);
    Modeler.hideWelcome?.(); list().push(P); World.ensureIds(list()); World.version++; Modeler.stage(); if (!pick) onFloor(P);
    SceneEd.select(P.id); SceneEd.record(); Modeler.look?.('persp'); SceneEd.frame?.(P.id);
    say(r ? `Watch band made for ${pick ? pick.name : `a ${P.girth} mm wrist`}: ${r.fit.girth} mm round where it sits` : 'Reading the scan…'); return P;
  }
  function onFloor(P) { Modeler.stage(); const b = Modeler.box(P); if (b) { P.at = [...P.at]; P.at[1] = r4(P.at[1] - b.lift); } }
  // on the wrist, or laid flat beside it
  function lay(P, how) {
    if (how === 'flat') { P.lay = 'flat'; P.back = { at: P.at, turn: P.turn }; delete P.turn; const Q = P.with && findAll(P.with), b = Q && Modeler.box(Q); P.at = [r4((b ? b.mid[0] + b.size[0] / 2 : P.at[0]) + .04), 0, P.at[2]]; World.version++; onFloor(P); }
    else { delete P.lay; const Q = P.with && findAll(P.with); P.at = Q ? [...(Q.at || [0, 0, 0])] : P.back?.at || [0, 0, 0]; if (Q?.turn) P.turn = [...Q.turn]; else if (P.back?.turn) P.turn = P.back.turn; delete P.back; World.version++; if (!Q) onFloor(P); }
    SceneEd.record(); SceneEd.frame?.(P.id); SceneEd.refreshUI();
  }
  function change(P, c) { P.band = { ...(P.band || {}), ...c }; World.version++; const r = result(P); if (P.lay === 'flat' || !P.with) onFloor(P); SceneEd.record(); SceneEd.refreshUI(); if (r?.error) say(r.error); else if (r?.params.notes.length) say(r.params.notes.join('. ')); return r; }

  // ----- to print: always the flat version, millimetres, checked -----
  const tris = m => m.f.map(t => t.map(i => [m.v[i * 3], m.v[i * 3 + 1], m.v[i * 3 + 2]]));
  const shift = (T_, dy) => T_.map(t => t.map(([x, y, z]) => [x, y + dy, z]));
  function printParts(P, only) {
    const r = result(P); if (!r || r.error) throw new Error(r?.error || 'The scan is still being read');
    if (only) return [{ name: 'End, to try in the watch', tris: tris(C.testPiece(r.params)) }];
    const at = flatAt(r.parts); return r.parts.map((S_, i) => ({ name: S_.name, tris: shift(tris(S_.flat), at[i]) }));
  }
  const down = (bytes, type, name) => { const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([bytes], { type })), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); };
  function save(P, only, kind = '3mf') {
    const parts = printParts(P, only), bad = parts.map(x => ({ name: x.name, ...Cad.check(x.tris, { material: 'tpu' }) })).find(x => !x.ok), name = `${(P.name || 'Watch band').replace(/[\\/:*?"<>|]+/g, '-')}${only ? ' end' : ''}.${kind}`;
    if (kind === '3mf') down(Cad.threeMF(parts), 'model/3mf', name); else down(Cad.stl(parts.flatMap(x => x.tris)), 'model/stl', name);
    say(bad ? `Saved ${name}, but ${bad.name.toLowerCase()} may not print: ${bad.problems[0]}` : `Saved ${name} in millimetres, checked: ${parts.length > 1 ? 'every part is' : 'it is'} closed`); return { name, ok: !bad };
  }

  // ----- the inspector -----
  const TIPS = { tail: 'How wide it is under the wrist', gap: 'Air between the band and the skin', edge: 'How far in the rounding of its edges starts', soft: 'Higher is squarer, lower is rounder', drop: 'How steeply it leaves the watch', place: 'Up the arm (minus) or towards the hand, from the narrowest place', pitch: 'From one hole to the next', slide: 'How much smaller the printed end is than its slot', bar: 'The hole for the pin' };
  const LOOKS = [['soft-touch', 'Silicone'], ['rubber', 'Rubber'], ['leatherette', 'Leather'], ['satin', 'Satin metal'], ['ceramic', 'Ceramic'], ['gold', 'Gold']];
  const row = (a, b, bad) => `<div class="cadrow${bad ? ' bad' : ''}"><span>${html(a)}</span><b>${html(b)}</b></div>`;
  function inspectorTop(P) {
    if (P?.type === 'model' && Modeler.on && armish(P)) return `<div class="hd">Make for it</div><div class="acts"><button class="tb small primary" data-band="make">Watch band</button></div>`;
    if (P?.type !== 'band') return '';
    const r = result(P), p = r?.params || C.fix(P.band || {}), scan = P.on && Links.scanOf(P.on), w = C.WATCHES[p.watch], pickOf = (k, o, v) => `<select data-bandk="${k}">${o.map(([x, l]) => `<option value="${html(x)}"${x === v ? ' selected' : ''}>${html(l)}</option>`).join('')}</select>`;
    const sel = (label, k, o, v) => `<label class="f"><span>${label}</span>${pickOf(k, o, v)}</label>`, n = k => { const [, l, lo, hi, st] = C.SIZES[k]; return `<label class="f" title="${TIPS[k] || ''}"><span>${l}${k === 'holes' ? '' : k === 'drop' ? ' °' : ' mm'}</span><input type="number" step="${st}" min="${lo}" max="${hi}" data-bandk="${k}" value="${+(+p[k]).toFixed(2)}"></label>`; };
    const arms = scans(), on = [['', 'A girth I type'], ...arms.map(Q => [Q.id, Q.name || 'Scan'])];
    let h = `<div class="hd">Watch band</div>${sel('Made to', 'with', on, P.with || '')}${P.on ? '' : `<label class="f"><span>Girth mm</span><input type="number" step="1" min="100" max="260" data-bandk="girth" value="${+P.girth || 165}"></label>`}
      ${sel('Watch', 'watch', Object.entries(C.WATCHES).map(([k, x]) => [k, x.label]), p.watch)}${sel('Closes with', 'kind', Object.entries(C.KINDS), p.kind)}${sel('Ends', 'ends', Object.entries(C.ENDS).filter(([k]) => w.lug || k !== 'lug'), p.ends)}
      <div class="acts"><button class="tb small${P.lay === 'flat' ? '' : ' on'}" data-band="worn">On the wrist</button><button class="tb small${P.lay === 'flat' ? ' on' : ''}" data-band="flat">Laid flat</button><button class="tb small${stripes ? ' on' : ''}" data-band="stripes" title="A mirror of lines over it: they run unbroken where the surface is truly smooth">Stripes</button></div>`;
    if (!r) return h + '<p class="note">Reading the scan…</p>';
    if (r.error) return h + `<div class="caddrop">${row(r.error, '', true)}</div>${n('place')}`;
    const f = r.fit, s = r.smooth;
    h += `<div class="caddrop">${row('Wrist under it', `${f.girth} mm`)}${row('Room all the way round', `${f.least} to ${f.most} mm`)}${f.adjust ? row('Holes fit wrists of', `${f.adjust[0]} to ${f.adjust[1]} mm`) : ''}${f.stretch ? row('Stretches over the hand', `${f.stretch}%`, f.stretch > 25) : ''}${row('Creases', s.creases ? 'Yes' : 'None', s.creases)}${row('Sudden bends', s.bendJumps ? 'Yes' : 'None', s.bendJumps)}</div>
      <div class="bandnote">${scan?.size && !scan.size.known ? '<p class="note">This scan\'s real size is not set, so the band may not fit. Set it where it was scanned.</p>' : scan?.size?.error ? `<p class="note">The scan may be off by about ${(f.girth * scan.size.error).toFixed(1)} mm round the wrist.</p>` : ''}</div>
      <div class="hd">Shape</div>${n('width')}${n('tail')}${n('thick')}${n('gap')}${n('edge')}${n('soft')}${n('drop')}${P.on ? n('place') : ''}
      <div class="hd">Closing and ends</div>${p.kind === 'pin' ? n('holes') + n('pitch') + n('pin') : p.kind === 'cuff' ? n('open') : ''}${p.ends === 'lug' ? n('slide') : n('bar')}
      <div class="hd">Print it</div><div class="acts"><button class="tb small primary" data-band="save">Save 3MF</button><button class="tb small" data-band="stl">STL</button><button class="tb small" data-band="end" title="One end only, to try in the watch before printing the band">Try an end first</button></div>
      <p class="note">It is saved flat, for a soft filament.${p.ends === 'lug' ? ' A printed end holds by its fit alone, with no catch: try one first, and use bought adapters with a pin tunnel for sport.' : ''}</p>
      ${sel('Look', 'finish', LOOKS, P.finish || 'soft-touch')}<label class="f"><span>Colour</span><input type="color" data-bandk="color" value="${P.color || '#3a4048'}"></label><label class="f"><span>Show watch</span><input type="checkbox" data-bandk="show"${P.watch !== false ? ' checked' : ''}></label>`;
    return h;
  }
  function onChange(e) {
    const i = e.target, k = i.dataset?.bandk; if (!k) return; const P = SceneEd.selected; if (P?.type !== 'band') return;
    if (k === 'show') { if (i.checked) delete P.watch; else P.watch = false; World.version++; SceneEd.record(); SceneEd.refreshUI(); return; }
    if (k === 'finish' || k === 'color') { P[k] = i.value; World.version++; SceneEd.record(); SceneEd.redraw(); return; }
    if (k === 'girth') { P.girth = Math.max(100, Math.min(260, +i.value || 165)); return void change(P, {}); }
    if (k === 'with') { const Q = i.value && findAll(i.value); if (Q) { P.with = Q.id; P.on = Q.asset; delete P.girth; if (P.lay !== 'flat') { P.at = [...(Q.at || [0, 0, 0])]; if (Q.turn) P.turn = [...Q.turn]; else delete P.turn; } } else { const r = result(P); P.girth = Math.round(r?.fit?.girth || 165); delete P.with; delete P.on; } return void change(P, {}); }
    change(P, { [k]: i.tagName === 'SELECT' ? i.value : +i.value });
  }
  document.addEventListener('change', e => { if (e.target.closest?.('.sced .insp')) onChange(e); });
  SceneEd.extras.push({ inspectorTop, click(b) {
    const a = b.dataset.band; if (!a) return false; const P = SceneEd.selected;
    try { if (a === 'make') make(); else if (P?.type !== 'band') return false; else if (a === 'flat' || a === 'worn') { if ((P.lay === 'flat') !== (a === 'flat')) lay(P, a); } else if (a === 'stripes') { stripes = !stripes; World.version++; SceneEd.redraw(); SceneEd.refreshUI(); } else save(P, a === 'end', a === 'stl' ? 'stl' : '3mf'); }
    catch (e) { say(e.message || String(e)); } return true;
  } });
  (window.PART_KINDS ||= []).push({ value: 'band', label: 'Watch band', hint: 'made to a scanned wrist', make: () => { try { make(); } catch (e) { say(e.message); } } });
  // the wrist was scanned again: the band is worked out again round the new one
  Links.on(id => { const mine = list().filter(P => P.type === 'band' && P.on === id); if (!mine.length) return; const r = result(mine[0]); World.version++; if (r && !r.error) say(`The band was remade for the new scan: ${r.fit.girth} mm round where it sits`); });

  const report = P => { const r = result(P); if (!r) throw new Error('The scan is still being read'); if (r.error) throw new Error(r.error); const { notes, ...sizes } = r.params; return { id: P.id, name: P.name, sizes, notes, fit: { ...r.fit, volume: Math.round(r.fit.volume) }, smooth: { creases: !!r.smooth.creases, sudden_bends: !!r.smooth.bendJumps } }; };
  if (typeof LIVE !== 'undefined' && LIVE.ops) LIVE.ops.make_band = async a => {
    a ||= {}; let P = a.id && list().find(x => x.id === a.id && x.type === 'band'); const band = { ...(a.sizes || {}) }; for (const k of ['watch', 'kind', 'ends']) if (a[k]) band[k] = a[k];
    if (P) change(P, band); else P = make({ on: a.scan, girth: a.girth, band }); if (a.color) P.color = String(a.color); if (a.lay && (P.lay || 'worn') !== a.lay) lay(P, a.lay);
    World.version++; SceneEd.record(); return { ok: true, ...report(P) };
  };
  return { make, result, change, lay, printParts, save, report, get stripes() { return stripes; }, set stripes(v) { stripes = !!v; World.version++; SceneEd.redraw?.(); } };
})();
