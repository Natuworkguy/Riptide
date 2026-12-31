// ---------- Model mode: precise parts, a drop test, and files to 3D print ----------
// Make a part, Sliding box puts two parts on the grid, made to the millimetre by cad.js: a box with a groove for its
// lid, and the lid, laid flat beside it the way they print. Pick either and its sizes are on the right, in mm, with
// the gap round the lid and the lock; change one and both are made again. Drop test drops them, put together, with
// real physics, plays the worst drop, and says what happened in each. Check it prints reads what would go in the file.
// STL and 3MF (each part its own object, in millimetres) come from the export menu.
const Parts = (() => {
  if (typeof Cad === 'undefined' || typeof Modeler === 'undefined' || typeof SceneEd === 'undefined' || typeof World === 'undefined' || !World.available)
    return { menu() {}, save() {}, check() {}, get on() { return false; } };
  const T = window.RiptideThree, M = World.M, r4 = v => Math.round(v * 1e4) / 1e4;
  const html = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const ed = () => SceneEd.api, list = () => Modeler.parts(), say = t => status(t);
  let last = null, playing = 0, printed = null;   // the last drop test and print check, shown in the inspector

  // ----- making the parts -----
  const groupOf = P => P?.cad?.group ? list().filter(x => x.cad?.group === P.cad.group) : [];
  function partsFor(group) { const all = list().filter(x => x.cad?.group === group); return { body: all.find(x => x.cad.part === 'body'), lid: all.find(x => x.cad.part === 'lid') }; }
  function shape(P, made) {
    const part = made.parts.find(x => x.key === P.cad.part); if (!part) return;
    const m = Cad.toMesh(Cad.solid(part.ops));
    P.mesh = { v: m.v, f: m.f }; P.meshRev = (P.meshRev || 0) + 1; P.cad.params = { ...made.params }; delete P.cad.params.notes;
  }
  function slidingBox(params = {}) {
    if (!Modeler.on) setMode('model');
    const made = Cad.slidingBox(params), group = 'box' + Date.now().toString(36), objs = list();
    // to the right of what is there already, the lid beside the box, a centimetre apart, both on the floor
    let x0 = 0; const others = objs.filter(P => !P.hidden && P.type !== 'light');
    if (others.length) { Modeler.stage(); let right = -Infinity; for (const Q of others) { const b = Modeler.box(Q); if (b) right = Math.max(right, b.mid[0] + b.size[0] / 2); } if (isFinite(right)) x0 = right + .02; }
    const W = made.params.width / 1000, lw = made.groove.lid[0] / 1000, ids = [];
    for (const [key, name, x, color] of [['body', 'Sliding box', x0 + W / 2, '#e9ecf2'], ['lid', 'Sliding lid', x0 + W + .01 + lw / 2, '#8fb8ff']]) {
      const P = { type: 'mesh', name, at: [r4(x), 0, 0], finish: 'plastic', color, cad: { kind: 'sliding-box', part: key, group, material: 'pla', height: 1 } };
      shape(P, made); objs.push(P); ids.push(P);
    }
    World.ensureIds(objs); Modeler.stage();
    for (const P of ids) { const b = Modeler.box(P); if (b) P.at[1] = r4(P.at[1] - b.lift); }
    SceneEd.select(ids[0].id); SceneEd.record(); Modeler.look?.('persp');
    say(`Sliding box made to the millimetre: ${made.params.width} × ${made.params.length} × ${made.params.height} mm, lid beside it. Its sizes are on the right`);
    if (made.params.notes.length) UI.toast(made.params.notes.join('. '));
    return ids;
  }
  function remake(P, change) {
    const { body, lid } = partsFor(P.cad.group), params = { ...(P.cad.params || {}), ...change }, made = Cad.slidingBox(params);
    Modeler.stage();
    for (const Q of [body, lid]) if (Q) {
      const b0 = Modeler.box(Q); shape(Q, made); Modeler.stage(); const b1 = Modeler.box(Q);
      if (b0 && b1) Q.at = [r4(Q.at[0] + b0.mid[0] - b1.mid[0]), r4(Q.at[1] + b0.lift - b1.lift), r4(Q.at[2] + b0.mid[2] - b1.mid[2])];
    }
    // the lid keeps a centimetre clear of the box as the box grows
    if (body && lid) { Modeler.stage(); const bb = Modeler.box(body), lb = Modeler.box(lid);
      if (bb && lb && lb.mid[0] > bb.mid[0]) lid.at[0] = r4(lid.at[0] + (bb.mid[0] + bb.size[0] / 2 + .01 + lb.size[0] / 2) - lb.mid[0]); }
    last = null; printed = null;
    SceneEd.record();
    if (made.params.notes.length) say(made.params.notes.join('. '));
  }

  // ----- what goes in the file: each part's surface, millimetres, Z up, the floor at 0 -----
  async function triangles(only) {
    const L = S.model; if (!L) return [];
    Modeler.stage(); for (let i = 0; i < 100 && World.pending > 0; i++) await new Promise(r => setTimeout(r, 100));
    const { B, ground: g } = World.stage(L, state(L, time), time), v = new T.Vector3(), out = [];
    B.props.updateWorldMatrix(true, true);
    const guide = n => { for (let x = n; x && x !== B.props; x = x.parent) if (x.userData?.guide || x.userData?.bulb || x.userData?.notPart) return true; return false; };
    for (const P of list()) {
      if (P.hidden || P.type === 'light' || P.type === 'camera' || (only && !only.includes(P)) || (P.type === 'model' && World.modelInfo?.(P.asset)?.scan)) continue;   // a scan is what a part is made to fit, not a part
      const node = ed()?.findNode(P.id); if (!node) continue;
      const tris = [];
      node.traverseVisible(n => {
        if (!n.isMesh || n.isInstancedMesh || n.material?.isShaderMaterial || guide(n)) return;
        const pos = n.geometry?.attributes?.position; if (!pos) return;
        const idx = n.geometry.index, cnt = idx ? idx.count : pos.count, flipW = n.matrixWorld.determinant() < 0;
        const at = i => { v.fromBufferAttribute(pos, idx ? idx.getX(i) : i).applyMatrix4(n.matrixWorld); return [v.x / M * 1000, -v.z / M * 1000, (v.y - g) / M * 1000]; };
        for (let i = 0; i + 2 < cnt; i += 3) { const a = at(i), b = at(i + 1), c = at(i + 2); tris.push(flipW ? [a, c, b] : [a, b, c]); }
      });
      if (tris.length) out.push({ P, name: P.name || 'Part', tris });
    }
    return out;
  }
  const fileName = ext => `${String(typeof projectName !== 'undefined' && projectName !== 'Untitled' ? projectName : 'Model').replace(/\.rip$/i, '').replace(/[\\/:*?"<>|]+/g, '-')}.${ext}`;
  const download = (bytes, type, name) => { const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([bytes], { type })), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); };
  async function check(quiet) {
    const groups = await triangles(); if (!groups.length) { say('Nothing to check yet: add a shape first'); return null; }
    printed = groups.map(G => ({ name: G.name, ...Cad.check(G.tris, { material: groups[0].P.cad?.material }) }));
    const bad = printed.filter(x => !x.ok);
    if (!quiet) say(bad.length ? `${bad[0].name}: ${bad[0].problems[0]}` : `Ready to print: ${printed.length} part${printed.length > 1 ? 's' : ''}, closed, ${Math.round(printed.reduce((s, x) => s + x.grams, 0))} g in all`);
    SceneEd.refreshUI();
    return { groups, printed };
  }
  async function save(kind) {
    say('Checking it prints…');
    const r = await check(true); if (!r) return;
    const name = fileName(kind), bad = r.printed.filter(x => !x.ok);
    if (kind === '3mf') download(Cad.threeMF(r.groups.map(G => ({ name: G.name, tris: G.tris }))), 'model/3mf', name);
    else download(Cad.stl(r.groups.flatMap(G => G.tris)), 'model/stl', name);
    say(bad.length ? `Saved ${name}, but ${bad[0].name} may not print: ${bad[0].problems[0]}` : `Saved ${name} in millimetres, checked: every part is closed. Open it in your slicer`);
  }

  // ----- the drop test -----
  function dropTest(P) {
    const { body, lid } = partsFor(P.cad.group); if (!body) return say('The box is gone: make a sliding box first');
    const made = Cad.slidingBox(body.cad.params || {}), h = +body.cad.height || 1, mat = body.cad.material || 'pla';
    say(`Dropping it from ${h} m, six ways…`);
    setTimeout(() => {
      try { last = { group: P.cad.group, ...Cad.dropTest(made, { height: h, material: mat }), fit: Cad.fit(made) }; }
      catch (e) { say(`The drop test could not run: ${e.message || e}`); return; }
      SceneEd.refreshUI();
      const w = last.worst;
      say(last.pass ? `It survives all six drops from ${h} m. Showing the hardest: ${w.label.toLowerCase()}` : `${w.label}: ${w.lidOut ? 'the lid comes out' : 'it may break'}. Showing that drop`);
      play(w);
    }, 30);
  }
  // the drop as it went, on the grid: both parts put together, falling from the height and landing, then back as they were
  function play(r) {
    if (!r || !last) return;
    const { body, lid } = partsFor(last.group); if (!body) return;
    const made = Cad.slidingBox(body.cad.params || {}), mine = [body, lid].filter(Boolean), keepAt = mine.map(Q => [Q.at, Q.turn]);
    // where each part's origin sits in the drop's frame: its own bottom middle, from the middle of it all
    const solids = made.parts.map(p => Cad.solid(p.ops)), lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    made.parts.forEach((p, i) => { for (const b of solids[i].blocks) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], b[k] + p.fit[k]); hi[k] = Math.max(hi[k], b[k + 3] + p.fit[k]); } });
    const mid = lo.map((v, i) => (v + hi[i]) / 2), turn = Cad.DROPS.find(d => d[0] === r.key)[2];
    const q0 = new T.Quaternion().setFromEuler(new T.Euler(...turn.map(d => d * Math.PI / 180), 'YXZ'));
    const offs = made.parts.map((p, i) => { const o = Cad.toMesh(solids[i]).origin, w = [o[0] + p.fit[0], o[1] + p.fit[1], o[2] + p.fit[2]];
      return new T.Vector3(...Cad.toSim([w[0] - mid[0], w[1] - mid[1], w[2] - mid[2]])).applyQuaternion(q0); });
    Modeler.stage(); const b0 = Modeler.box(body), floor = b0 ? body.at[1] - b0.lift : 0, x0 = body.at[0], z0 = body.at[2];
    const id = ++playing, t0 = performance.now(), n = r.frames.length, Q = new T.Quaternion(), e = new T.Euler(), p = new T.Vector3();
    const pose = f => mine.forEach((P, i) => { const [x, q] = r.frames[f][i] || r.frames[f][0];
      Q.set(...q).multiply(q0); p.copy(offs[i]).applyQuaternion(new T.Quaternion(...q)).add(new T.Vector3(...x));
      e.setFromQuaternion(Q, 'YXZ'); P.at = [r4(x0 + p.x), r4(floor + p.y), r4(z0 + p.z)]; P.turn = [e.x, e.y, e.z].map(a => Math.round(a * 1800 / Math.PI) / 10); });
    pose(n - 1); Modeler.stage(); SceneEd.frame(body.id);
    const step = now => {
      if (id !== playing) return;
      const f = Math.min(n - 1, Math.floor((now - t0) / 1000 * r.fps));
      pose(f); Modeler.stage(); SceneEd.redraw();
      if (f < n - 1) requestAnimationFrame(step);
      else setTimeout(() => { if (id !== playing) return; mine.forEach((P, i) => { P.at = keepAt[i][0]; if (keepAt[i][1]) P.turn = keepAt[i][1]; else delete P.turn; }); Modeler.stage(); SceneEd.redraw(); playing = 0; }, 900);
    };
    requestAnimationFrame(step);
  }

  // ----- the inspector: its sizes, the drop test and the print check -----
  const MATS = Object.entries(Cad.MATERIALS);
  function inspectorTop(P) {
    if (!Modeler.on || P?.cad?.kind !== 'sliding-box') return '';
    const p = { ...Cad.boxDefaults(), ...(P.cad.params || {}) }, made = Cad.slidingBox(p), fit = Cad.fit(made);
    const n = (k, st = .1) => { const [, label] = Cad.BOX[k]; return `<label class="f"><span>${label} mm</span><input type="number" step="${st}" data-cad="${k}" value="${+(+p[k]).toFixed(2)}"></label>`; };
    const tick = (k, label) => `<label class="f"><span>${label}</span><input type="checkbox" data-cad="${k}"${p[k] ? ' checked' : ''}></label>`;
    let h = `<div class="hd">Sliding box</div>
      <p class="note">Made to the millimetre. Change a size and both parts are made again.</p>
      ${n('width', 1)}${n('length', 1)}${n('height', 1)}${n('wall')}${n('floor')}${n('lid')}${n('groove')}${n('lip')}${n('gap', .05)}
      ${tick('catch', 'Lock shut')}${p.catch ? n('lift', .05) : ''}${tick('pull', 'Finger pull')}
      <p class="note cadfit">Gap round the lid: <b>${fit.gap} mm</b> each side, ${fit.play} mm of play.${p.catch ? ` To open, lift its front ${fit.lift} mm at the finger pull and slide it.` : ' It slides straight out.'}</p>
      <div class="hd">Drop test</div>
      <label class="f"><span>From m</span><input type="number" step=".1" min=".05" data-cad="height" value="${+P.cad.height || 1}"></label>
      <label class="f"><span>Printed in</span><select data-cad="material">${MATS.map(([k, m]) => `<option value="${k}"${(P.cad.material || 'pla') === k ? ' selected' : ''}>${m.name}</option>`).join('')}</select></label>
      <div class="acts"><button class="tb small primary" data-cadact="drop" title="Drop it six ways with real physics">Drop test</button><button class="tb small" data-cadact="check" title="Read what would go in the file to print">Check it prints</button></div>`;
    if (last?.group === P.cad.group) {
      h += `<div class="caddrop"><p class="note">${last.pass ? 'It survives every drop' : 'It does not survive every drop'} from ${last.height} m, in ${html(last.material)}, ${last.grams} g in all.</p>`;
      for (const r of last.results) {
        const weak = Math.min(r.safety, r.lockKnock.safety ?? Infinity), ok = !r.lidOut && weak >= 2;
        const what = r.lidOut ? 'Lid comes out' : weak < 2 ? `May crack (${weak}×)` : r.lidMoved > .5 ? `Lid slides ${r.lidMoved} mm` : 'Holds';
        h += `<div class="cadrow${ok ? '' : ' bad'}"><span>${html(r.label)}</span><b title="It lands at ${r.hit} m/s">${what}</b><button class="tb small" data-cadact="play" data-k="${r.key}" title="Watch this drop">▶</button></div>`;
      }
      h += `<p class="note">The fall is simulated. Strength is an estimate: it lands at ${last.results[0].hit} m/s and is taken to stop over ${last.stopMm} mm.</p></div>`;
    }
    if (printed) {
      h += `<div class="caddrop">${printed.map(x => `<div class="cadrow${x.ok ? '' : ' bad'}"><span>${html(x.name)}</span><b>${x.ok ? `${x.size.map(v => +v.toFixed(1)).join(' × ')} mm` : html(x.problems[0])}</b></div>`).join('')}
        <p class="note">${printed.every(x => x.ok) ? `Closed, faces out, fits a ${printed[0].bed[0]} mm bed, nothing hangs more than ${Math.max(...printed.map(x => x.overhang)).toFixed(1)} mm over air.` : 'Fix what is listed before printing.'}</p></div>`;
    }
    return h;
  }
  function onChange(e) {
    const i = e.target, k = i.dataset?.cad; if (!k || !Modeler.on) return;
    const P = Modeler.selected; if (!P?.cad) return;
    if (k === 'height' || k === 'material') { for (const Q of groupOf(P)) Q.cad[k] = k === 'height' ? Math.max(.05, +i.value || 1) : i.value; last = null; SceneEd.record(); SceneEd.refreshUI(); return; }
    const v = i.type === 'checkbox' ? (i.checked ? 1 : 0) : +i.value; if (!isFinite(v)) return;
    remake(P, { [k]: v }); SceneEd.refreshUI();
  }
  document.addEventListener('change', e => { if (e.target.closest?.('.sced .insp')) onChange(e); });
  SceneEd.extras.push({
    inspectorTop,
    click(btn) {
      const a = btn.dataset.cadact; if (!a || !Modeler.on) return false;
      const P = Modeler.selected;
      if (a === 'check') { check(); return true; }
      if (!P?.cad) return false;
      if (a === 'drop') dropTest(P);
      if (a === 'play') play(last?.results.find(r => r.key === btn.dataset.k));
      return true;
    },
  });
  // the bar's Make a part button
  function menu(anchor) {
    const more = (window.PART_KINDS || []);   // other files' parts: { value, label, hint, make() }
    UI.menu(anchor, [{ value: 'box', label: 'Sliding box', hint: 'box and lid, to print' }, ...more.map(({ value, label, hint }) => ({ value, label, hint }))], null, v => { if (v === 'box') slidingBox(); else more.find(x => x.value === v)?.make(); });
  }
  return { menu, slidingBox, check, save, triangles, get last() { return last; }, get on() { return true; } };
})();
