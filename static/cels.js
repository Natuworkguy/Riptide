// Frame by frame: a picture layer that holds a drawing for each frame, as in hand-drawn animation. L.cels is a list of
// [{t, asset}] sorted by time: each drawing shows from its time until the next one starts (held, the way animators
// draw on twos or threes), the first one from the layer's start. The layer's own picture (L.p.asset) is kept as the
// drawing that shows now, so painting on it with the picture tools (brush, eraser, fill, the rest) paints that one
// drawing, and every export, preview and render shows the right drawing at each moment. Onion skins show the drawing
// before (red) and the one after (green) faintly while drawing. New frame starts a clear drawing at the playhead;
// Copy frame starts one from the drawing showing, to change a little.
const Cels = (() => {
  const LAST = new WeakMap();                      // the drawing each layer was last set to, and at what time
  let onion = true;
  const has = L => Array.isArray(L?.cels) && L.cels.length > 0;
  const fr = t => Math.round(t * FPS) / FPS;
  const at = (L, t) => { let lo=0,hi=L.cels.length; while(lo<hi){const mid=(lo+hi)>>>1;if(L.cels[mid].t<=t+1e-6)lo=mid+1;else hi=mid;}return Math.max(0,lo-1); };

  // L.p.asset brought in line with time T, after keeping a change painting made to the drawing that was showing
  function sync(t) {
    for (const L of S.layers) {
      if (!has(L)) continue;
      const was = LAST.get(L);
      if (was && L.p.asset !== was.asset) { const c = L.cels[at(L, was.t)]; if (c) c.asset = L.p.asset; }
      const c = L.cels[at(L, kidT(L, t))]; if (S.assets[c.asset]) L.p.asset = c.asset;
      LAST.set(L, { asset: L.p.asset, t: kidT(L, t) });
    }
  }
  // An export must not capture a blank first frame while a newly exposed picture is
  // still decoding. Wait only for the drawings actually visible at this frame.
  function assetAt(L, t) { return has(L) ? L.cels[at(L, kidT(L, t))]?.asset || L.p.asset : L.p.asset; }
  async function ready(t, preserveDrawing = false) {
    // A guarded movie decodes the exposure without switching the user's
    // active drawing during an await. Existing still/tool callers retain
    // their seek behaviour; the movie exposes a cel only for its draw.
    sync(preserveDrawing ? time : t);
    async function picture(id, seen = new Set()) {
      if (seen.has(id)) throw new Error('Circular painted drawing reference');
      seen.add(id);
      const A = S.assets?.[id];
      if (!A) throw new Error('A frame-by-frame drawing is missing from Media');
      if (A.kind === 'painted' && A.base) await picture(A.base, seen);
      const im = imageFor(id);
      if (im?.decode && !(im.complete && im.naturalWidth)) await im.decode();
      if (!im || !(im.naturalWidth || im.width)) throw new Error('Could not load drawing ' + (A.name || id));
    }
    await Promise.all(S.layers.filter(L => has(L) && visibleAt(L, t)).map(L => picture(preserveDrawing ? assetAt(L, t) : L.p.asset)));
  }
  // The same frame preparation path is used by stills, movies and frame sequences.
  const seek0 = seekVideos;
  seekVideos = async function(t, ...args) {
    if (activeMovieExport && activeMovieExport !== args[0]) throw new Error('A movie export is using this renderer. Wait for it to finish.');
    if (args[0]) checkMovieExport(args[0]);
    await ready(t, !!args[0]); if (args[0]) checkMovieExport(args[0]);
    return seek0.call(this, t, ...args);
  };
  const blank = () => {
    const key = `__blank${S.w}x${S.h}`; if (S.assets[key]) return key;
    const c = document.createElement('canvas'); c.width = S.w; c.height = S.h;
    S.assets[key] = { name: 'Blank drawing', src: c.toDataURL('image/png'), w: S.w, h: S.h }; return key;
  };
  // a drawing of its own, the same as asset ID, so painting one never paints the other
  function copyOf(id) {
    const A = S.assets[id]; if (!A || A.kind !== 'painted') return id;
    const n = 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    S.assets[n] = { ...JSON.parse(JSON.stringify(A)) }; return n;
  }

  function start(L) {
    if (!L || L.type !== 'image') return status('Select a picture layer to draw frame by frame on');
    if (!has(L)) L.cels = [{ t: fr(lin(L)), asset: L.p.asset }];
    LAST.delete(L); refresh(); status(`${L.name} now draws frame by frame: New frame (${keyName('new')}) starts the next drawing`);
  }
  function add(L, copy, t = time) {
    if (!has(L)) start(L);
    t = fr(Math.max(lin(L), Math.min(lout(L) - 1 / FPS, t)));
    sync(time); const shown = L.cels[at(L, t)];
    const ex = L.cels.find(c => Math.abs(c.t - t) < 1e-6);
    const asset = copy ? copyOf(shown.asset) : blank();
    if (ex) ex.asset = asset; else L.cels.push({ t, asset }); L.cels.sort((a, b) => a.t - b.t);
    time = t; LAST.delete(L); sync(t); refresh();
    status(`${copy ? 'Copied the drawing to' : 'A clear drawing at'} ${fmtTime(t)}: frame ${at(L, t) + 1} of ${L.cels.length}`);
    return L.cels[at(L, t)];
  }
  function remove(L, t = time) {
    if (!has(L)) return; if (L.cels.length === 1) return status('That is its only drawing');
    sync(time); const i = at(L, t); L.cels.splice(i, 1); if (i === 0) L.cels[0].t = fr(lin(L));
    LAST.delete(L); sync(time); refresh(); status(`Took out that drawing: ${L.cels.length} left`);
  }
  function step(L, d) {
    if (!has(L)) return; const i = at(L, kidT(L, time)), j = Math.max(0, Math.min(L.cels.length - 1, i + d));
    seek(L.cels[j].t); status(`Frame ${j + 1} of ${L.cels.length}`);
  }
  const keyName = act => ({ new: 'Shift+N', copy: 'Shift+C' }[act] || '');

  // the inspector's Frames section
  function html(L) {
    if (!has(L)) return `<div class="btnrow wide"><button class="tb small" data-cel="start" title="Give this layer a drawing for each frame, as in hand-drawn animation">Draw frame by frame</button></div>`;
    const i = at(L, kidT(L, time)), c = L.cels[i], next = L.cels[i + 1], held = Math.round(((next ? next.t : lout(L)) - c.t) * FPS);
    return `<p class="note wide">Drawing ${i + 1} of ${L.cels.length}, held for ${held} frame${held === 1 ? '' : 's'}${Math.abs(c.t - fr(kidT(L, time))) > 1e-6 ? `, from ${fmtTime(c.t)}` : ''}.</p>
      <div class="btnrow wide"><button class="tb small" data-cel="new" title="A clear drawing from the playhead (Shift+N)">New frame</button><button class="tb small" data-cel="copy" title="This drawing copied to the playhead, to change a little (Shift+C)">Copy frame</button><button class="tb small" data-cel="del" ${L.cels.length < 2 ? 'disabled' : ''}>Delete</button></div>
      <div class="btnrow wide"><button class="tb small" data-cel="prev" ${i === 0 ? 'disabled' : ''} title="The drawing before">Previous</button><button class="tb small" data-cel="next" ${i === L.cels.length - 1 ? 'disabled' : ''} title="The drawing after">Next</button><button class="tb small${onion ? ' on' : ''}" data-cel="onion" title="The drawings before and after, faintly, while you draw">Onion skin</button></div>`;
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-cel]'); if (!b) return; const L = cur(); if (!L) return;
    const a = b.dataset.cel;
    if (a === 'start') start(L); else if (a === 'new') add(L, false); else if (a === 'copy') add(L, true); else if (a === 'del') remove(L);
    else if (a === 'prev') step(L, -1); else if (a === 'next') step(L, 1); else if (a === 'onion') { onion = !onion; render(); renderProps(); }
  });

  // onion skins: the drawings before and after, tinted, at a third
  const tinted = new Map();
  function ghost(L, id, colour) {
    const im = imageFor(id); if (!im || !(im.naturalWidth || im.width)) return null;
    const key = id + colour + (im._sig || ''); if (tinted.has(key)) return tinted.get(key);
    const w = im.naturalWidth || im.width, h = im.naturalHeight || im.height, c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'); g.drawImage(im, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = colour; g.fillRect(0, 0, w, h);
    if (tinted.size > 40) tinted.clear(); tinted.set(key, c); return c;
  }
  // eslint-disable-next-line no-global-assign
  const render0 = render; render = function (showUI = true, ...a) {
    const L = cur(), want = showUI && onion && has(L) && selLayers().length === 1 && visibleAt(L, time) && !playing;
    const r = render0.call(this, showUI, ...a); if (!want) return r;
    const i = at(L, kidT(L, time)), o = state(L, time), b = bounds(L, time);
    ctx.save(); if (groupOf(L)) groupTransform(ctx, groupOf(L), time); ctx.translate(o.x, o.y); ctx.rotate((o.rotation || 0) * Math.PI / 180); ctx.scale(o.scale * o.sx, o.scale * o.sy);
    for (const [j, colour] of [[i - 1, '#ff4d4d'], [i + 1, '#3ddc84']]) {
      const c = L.cels[j]; if (!c || c.asset === L.p.asset) continue; const gh = ghost(L, c.asset, colour); if (!gh) continue;
      ctx.globalAlpha = .3; ctx.drawImage(gh, -b.w / 2, -b.h / 2, b.w, b.h);
    }
    ctx.restore(); return r;
  };
  // ticks on the layer's timeline row where each drawing starts
  // eslint-disable-next-line no-global-assign
  const tracks0 = renderTracks; renderTracks = function (...a) {
    const r = tracks0.apply(this, a);
    for (const L of S.layers) { if (!has(L)) continue; const row = document.querySelector(`#tlc .trow.layer-row[data-id="${L.id}"] .tln`); if (!row) continue;
      for (const c of L.cels) { const k = document.createElement('i'); k.className = 'celk'; k.style.left = t2x(c.t) + 'px'; k.title = `Drawing from ${fmtTime(c.t)}`; row.append(k); } }
    return r;
  };

  const addCmd = (group, label, keys, run) => { const c = { group, label, keys: keys ? keys.split('|') : [], run }; COMMANDS.push(c); for (const k of c.keys) BINDINGS.set(k, c); };
  const onCel = f => () => { const L = cur(); if (!has(L)) return status('Select a layer that draws frame by frame'); f(L); };
  addCmd('Animate', 'Draw frame by frame', '', () => start(cur()));
  addCmd('Animate', 'New frame (a clear drawing at the playhead)', 'shift+n', onCel(L => add(L, false)));
  addCmd('Animate', 'Copy frame (this drawing to the playhead)', 'shift+c', onCel(L => add(L, true)));
  addCmd('Animate', 'Previous drawing', '', onCel(L => step(L, -1)));
  addCmd('Animate', 'Next drawing', '', onCel(L => step(L, 1)));
  addCmd('Animate', 'Onion skin on or off', '', () => { onion = !onion; render(); status(onion ? 'Onion skin on' : 'Onion skin off'); });
  addCmd('Animate', 'New frame-by-frame drawing', '', () => {
    const L = makeLayer('image', { asset: blank(), x: S.w / 2, y: S.h / 2, w: S.w, h: S.h, radius: 0, strokeWidth: 0 }, 'Drawing'); L.cels = [{ t: 0, asset: L.p.asset }];
    setSelection([L.id]); refresh(); if (typeof Pixels !== 'undefined') Pixels.enter?.(L); status('Draw the first frame, then New frame (Shift+N) for the next');
  });

  // agents: drawings added, copied, taken out and listed; paint_pixels then paints the one showing
  const find = x => S.layers.find(l => l.id === +x) || S.layers.find(l => l.name === x);
  const need = a => { const L = find(a?.id ?? a?.layer); if (!L) throw new Error(`No layer ${JSON.stringify(a?.id ?? a?.layer)}. Call get_project for ids.`); if (L.type !== 'image') throw new Error(`${L.name} is not a picture layer`); return L; };
  Object.assign(LIVE.ops, {
    add_drawing_frame: a => {
      let L; if (a?.id == null && a?.layer == null) { COMMANDS.find(c => c.label === 'New frame-by-frame drawing').run(); L = cur(); if (typeof Pixels !== 'undefined') Pixels.end?.(); }
      else L = need(a);
      const c = add(L, !!a?.copy, a?.time != null ? +a.time : time);
      return { ok: true, layer: L.id, message: `${L.name}: ${a?.copy ? 'a copy of the drawing' : 'a clear drawing'} from ${c.t}s; the playhead is there, so paint_pixels paints it`, frames: L.cels.map(q => q.t) };
    },
    delete_drawing_frame: a => { const L = need(a); if (!has(L)) throw new Error(`${L.name} does not draw frame by frame`); if (L.cels.length < 2) throw new Error('That is its only drawing'); remove(L, a?.time != null ? +a.time : time); return { ok: true, frames: L.cels.map(q => q.t) }; },
    list_drawing_frames: a => { const L = need(a); return { ok: true, frames: has(L) ? L.cels.map((q, i) => ({ from: q.t, until: L.cels[i + 1]?.t ?? Math.round(lout(L) * 1000) / 1000 })) : [] }; },
  });

  return { sync, ready, assetAt, reset: L => LAST.delete(L), start, add, remove, step, html, has, at, get onion() { return onion; }, set onion(v) { onion = !!v; } };
})();
