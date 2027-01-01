// ---------- linked models: a file another app writes, kept in step ----------
// A scanner or a modeller opens its file here (Riptide's address with ?file=, links.py), or Import, Linked model names
// one. It lands at its true size, and stays linked: when the file is saved again it is read again in place, so whatever
// was built on it stays where it is, and anything made to fit it (a band, band.js) is made again. A scan that says how
// it was sized (glTF's asset.extras.scan) shows that beside it, with how far off it may be.
const Links = (() => {
  if (typeof SceneEd === 'undefined' || typeof World === 'undefined' || !World.available) return { open() {}, scanOf: () => null, on() {} };
  const T = window.RiptideThree, html = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const hears = [], gone = new Set();
  const ask = async path => { const r = await fetch('/api/link?path=' + encodeURIComponent(path)), j = await r.json().catch(() => ({})); if (!r.ok || !j.ok) throw new Error(j.error || 'Riptide\'s server could not read that file'); return j; };
  const dataURL = blob => new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(f.result); f.onerror = no; f.readAsDataURL(blob); });
  // what a .glb says of itself: the first chunk is its description, as JSON
  function scanIn(buf) {
    try { const d = new DataView(buf); if (d.getUint32(0, true) !== 0x46546C67) return null; return JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, d.getUint32(12, true)))).asset?.extras?.scan || null; } catch { return null; }
  }
  const scanOf = id => S.assets?.[id]?.scan || World.modelInfo(id)?.scan || null;
  async function fetchFile(link) { const r = await fetch('/api/link/file?path=' + encodeURIComponent(link.path)); if (!r.ok) throw new Error('The file could not be read'); return r.blob(); }

  // ----- bringing one in -----
  async function bring(path) {
    const was = Object.entries(S.assets || {}).find(([, a]) => a?.link?.path === path); if (was) { await check(was[0], true); return was[0]; }
    const link = await ask(path), blob = await fetchFile(link), file = new File([blob], link.name, { type: R3D.MODEL_TYPES[R3D.modelFormat(link.name)] });
    const [id] = await addAssets([file]); if (!id) throw new Error(`Could not read ${link.name}`);
    const a = S.assets[id]; a.link = { path: link.path, stamp: link.stamp }; const scan = scanIn(await blob.arrayBuffer()); if (scan) { a.scan = scan; a.name = (scan.name || link.name.replace(/\.[^.]+$/, '')) + '.' + a.format; }
    return id;
  }
  const label = id => String(S.assets[id]?.name || 'Model').replace(/\.[^.]+$/, '');
  async function wait(id) { World.custom.model({ asset: id }, 0); for (let i = 0; i < 300; i++) { const m = World.modelInfo(id); if (m?.loaded) return true; if (m?.failed) throw new Error(`Could not read ${label(id)}`); await new Promise(r => setTimeout(r, 100)); } return false; }
  // AS: 'model' (on Model mode's grid), 'world' (into the 3D scene, a new one if there is none) or 'layer'
  async function put(id, as = 'model') {
    if (as === 'layer') { addModelLayer(id); return null; }
    if (as === 'model') setMode('model'); else if (S.mode === 'model') setMode('video');
    await wait(id);
    let L = as === 'model' ? S.model : S.layers.find(x => x.type === 'world' && x.id === sel) || S.layers.find(x => x.type === 'world'); if (!L) L = addWorld('');
    const list = (L.p.objects ||= []); let x = 0;
    if (as === 'model' && list.some(P => !P.hidden && P.type !== 'light')) { Modeler.stage(); let right = -Infinity; for (const Q of list) { const b = Modeler.box(Q); if (b) right = Math.max(right, b.mid[0] + b.size[0] / 2); } const own = new T.Box3().setFromObject(World.modelGroup(id)); if (isFinite(right)) x = Math.round((right + .05 - own.min.x) * 1e4) / 1e4; }
    const P = { type: 'model', asset: id, name: label(id), at: as === 'model' ? [x, 0, 0] : SceneEd.layer === L ? SceneEd.spot() : [0, 0, 0] };
    list.push(P); World.ensureIds(list); World.version++;
    if (as === 'model') { Modeler.hideWelcome?.(); Modeler.stage(); SceneEd.select(P.id); SceneEd.record(); Modeler.look?.('persp'); SceneEd.frame?.(P.id); }
    else { setDirty?.(true); refresh(); }
    return P;
  }
  const WAYS = () => [['model', 'On the Model grid', 'Build something that fits it, to print or show'], ['world', 'Into a 3D scene', 'Light it, pose it, film it'], ['layer', 'As a layer', 'One 3D picture in the edit']];
  // OPEN PATH, asking where it goes unless AS says
  async function open(path, as) {
    try {
      const id = await bring(path), scan = scanOf(id); if (!as) as = await choose(id, scan); if (!as) return null;
      const P = await put(id, as); status(`${label(id)} is in, ${scan ? sizeSays(scan) : 'at its own size'}. It follows its file`); return { id, P };
    } catch (e) { status(e.message || String(e)); throw e; }
  }
  function choose(id, scan) {
    return new Promise(done => {
      const w = document.createElement('div'); w.className = 'modal-wrap'; const end = v => { w.remove(); done(v); };
      w.innerHTML = `<div class="modal linkask"><h3>${html(label(id))}</h3><p>${html(scan ? `A scan, ${sizeSays(scan)}.` : 'A 3D model.')} Where should it go?</p>
        <div class="linkways">${WAYS().map(([k, t, d]) => `<button class="btn" data-w="${k}"><b>${t}</b><small>${d}</small></button>`).join('')}</div></div>`;
      w.addEventListener('click', e => { const b = e.target.closest('[data-w]'); if (b) end(b.dataset.w); else if (e.target === w) end(null); });
      document.body.appendChild(w); w.querySelector('button').focus(); w.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); end(null); } });
    });
  }
  const HOW = { strip: 'the printed strip', mat: 'the printed mat', marks: 'printed marks', measured: 'a length measured on it', girth: 'a tape round it', height: 'its height', typed: 'a typed size' };
  function sizeSays(scan) { const s = scan.size || {}; if (!s.known) return 'its real size not set'; return `true size from ${HOW[s.source] || s.source || 'its app'}${s.error ? `, within about ${+(s.error * 100).toFixed(1)}%` : ''}`; }

  // ----- keeping it in step -----
  async function check(id, loud) {
    const a = S.assets?.[id]; if (!a?.link) return false;
    let now; try { now = await ask(a.link.path); gone.delete(id); } catch (e) { if (loud) throw e; if (!gone.has(id)) { gone.add(id); SceneEd.refreshUI?.(); } return false; }
    if (now.stamp === a.link.stamp) return false;
    const blob = await fetchFile(a.link), buf = await blob.arrayBuffer(); a.link.stamp = now.stamp;
    a.src = await dataURL(new File([blob], now.name, { type: R3D.MODEL_TYPES[a.format] })); const scan = scanIn(buf); if (scan) a.scan = scan; else delete a.scan;
    World.forgetModel(id); R3D.forget(id); await wait(id); R3D.model(id);
    for (const f of hears) { try { await f(id); } catch (e) { console.warn(e); } }
    setDirty?.(true); World.version++; refresh(); SceneEd.refreshUI?.(); SceneEd.redraw?.();
    UI.toast(`${label(id)} was ${scan ? 'scanned again' : 'saved again'}: read again here`); return true;
  }
  let busy = false;
  async function look() { if (busy || document.hidden) return; const ids = Object.keys(S.assets || {}).filter(id => S.assets[id]?.link); if (!ids.length) return; busy = true; try { for (const id of ids) await check(id).catch(e => console.warn(e)); } finally { busy = false; } }
  const quiet = new URLSearchParams(location.search).get('renderhost') === '1';
  if (!quiet) { setInterval(look, 2500); addEventListener('focus', look); }

  SceneEd.extras.push({
    inspectorTop(P) {
      const a = P?.type === 'model' && S.assets?.[P.asset], scan = a && scanOf(P.asset); if (!a || (!a.link && !scan)) return '';
      const m = scan?.measures || {}, mm = v => scan.subject === 'arm' ? `${Math.round(v * 1000)} mm` : v >= 1 ? `${v.toFixed(2)} m` : `${(v * 100).toFixed(1)} cm`;
      const stretched = P.scale && [].concat(P.scale).some(v => Math.abs(v - 1) > 1e-3);
      return `<div class="hd">${scan ? 'Scan' : 'Linked model'}</div>${scan ? `<p class="note">${html(sizeSays(scan)[0].toUpperCase() + sizeSays(scan).slice(1))}${stretched ? ', but it is stretched here' : ''}.</p>${Object.entries(m).map(([k, v]) => `<div class="cadrow"><span>${html(k)}</span><b>${typeof v === 'number' ? mm(v) : html(v)}</b></div>`).join('')}` : ''}
        ${a.link ? `<p class="note">${gone.has(P.asset) ? 'Its file has moved or gone. It stays as it was.' : 'Follows its file: save or scan it again and it changes here.'}</p><div class="acts"><button class="tb small" data-link="drop" title="Keep this copy as it is, whatever happens to the file">Stop following</button></div>` : ''}`;
    },
    click(b) { const P = SceneEd.selected; if (b.dataset.link !== 'drop' || !S.assets?.[P?.asset]) return false; delete S.assets[P.asset].link; setDirty?.(true); SceneEd.refreshUI(); return true; },
  });
  if (typeof LIVE !== 'undefined' && LIVE.ops) LIVE.ops.open_model = async a => {
    if (!a?.path) throw new Error('Name the file: path');
    const as = { model: 'model', world: 'world', scene: 'world', layer: 'layer' }[a.as || 'model'] || 'model', r = await open(String(a.path), as);
    return { ok: true, asset: r.id, id: r.P?.id, name: label(r.id), scan: scanOf(r.id) ? { ...scanOf(r.id), arm: undefined } : null };
  };
  // opened with a file named in the address, by the app that made it
  const from = performance.getEntriesByType?.('navigation')[0]?.name || location.href, given = !quiet && new URL(from).searchParams.get('file');   // (the editor tidies its own address first)
  if (given) { const u = new URL(location.href); u.searchParams.delete('file'); history.replaceState(null, '', u); const go = () => setTimeout(() => open(given).catch(() => {}), 700); if (document.readyState === 'complete') go(); else addEventListener('load', go); }
  return { open, put, bring, check, scanOf, scanIn, sizeSays, on: f => hears.push(f) };
})();
