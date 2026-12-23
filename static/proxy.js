// ---------- Light copies of footage (proxies), and playable copies of footage the browser can't play ----------
// Heavy footage (4K, high bit rates, long takes) plays and scrubs slowly. Make light copies makes a small copy of
// each clip on this computer (540 lines, a keyframe every half second, so scrubbing lands at once) and edits with it,
// while every export still reads the footage itself, at full quality. Edit with light copies turns them on and off.
// Footage the browser can't play at all (ProRes, DNxHD, AVI and the like) gets a full-size copy it can when it comes
// in, H.264, or VP9 when the footage has transparency, so it is kept. Both are made by ffmpeg, on this computer.
const Proxies = (() => {
  const PURL = {}, BUSY = new Map();
  let on = localStorage.getItem('riptide.proxies') !== 'off';
  // a clip's light copy, once it is here; fetched the first time it is asked for (a project opened again)
  function url(a) {
    const A = S.assets?.[a]; if (!on || !A?.proxy) return null;
    if (PURL[a]?.src === A.proxy) return PURL[a].url;
    if (!BUSY.has(a)) BUSY.set(a, fetchCopy(a).finally(() => BUSY.delete(a)));
    return null;
  }
  async function fetchCopy(a) {
    const A = S.assets[a], src = A?.proxy; if (!src) return;
    const r = await fetch(src).catch(() => null);
    if (!r?.ok) { if (S.assets[a]?.proxy === src) delete S.assets[a].proxy; return; }   // made on another computer, or cleared
    PURL[a] = { src, url: URL.createObjectURL(await r.blob()) }; render();
  }
  async function copy(blob, kind, name) {
    const r = await fetch(`/api/transcode?kind=${kind}&name=${encodeURIComponent(name || 'clip.mov')}`, { method: 'POST', body: blob }).catch(() => null);
    if (!r) throw new Error('Riptide on this computer could not be reached');
    if (r.status === 413) throw new Error('that file is too big to copy here (400 MB at most)');
    const j = await r.json().catch(() => ({})); if (!r.ok || !j.ok) throw new Error(j.error || `the copy could not be made (${r.status})`);
    return j;
  }
  // a full-size copy the browser can play, as a file to import
  async function playable(f) {
    const j = await copy(f, 'playable', f.name), r = await fetch(j.url); if (!r.ok) throw new Error('the copy could not be read back');
    const ext = j.url.endsWith('.webm') ? 'webm' : 'mp4';
    return new File([await r.blob()], f.name.replace(/\.[^.]+$/, '') + '.' + ext, { type: `video/${ext}` });
  }
  // a light copy of the clip's footage, to edit with
  async function make(a) {
    const A = S.assets[a], blob = VBLOB[a]; if (!A || A.kind !== 'video') throw new Error('That is not footage');
    if (!blob) throw new Error(`${A.name}'s footage isn't loaded`);
    const j = await copy(blob, 'proxy', A.name); A.proxy = j.url; await fetchCopy(a); return A;
  }
  // the footage worth a light copy: the selected clips', or all that is bigger than 1080 lines or 100 MB
  const heavy = a => { const A = S.assets[a]; return A?.kind === 'video' && (Math.min(A.w, A.h) > 1080 || (VBLOB[a]?.size || 0) > 100e6); };
  function chosen(all) {
    const sel = selLayers().filter(L => L.type === 'video').map(L => L.p.asset);
    const ids = sel.length && !all ? sel : Object.keys(S.assets).filter(a => S.assets[a].kind === 'video' && (all || heavy(a)));
    return [...new Set(ids)];
  }
  async function makeAll(ids, say = status) {
    let n = 0; const fails = [];
    for (const a of ids) { say(`Making a light copy of ${S.assets[a].name} (${n + 1} of ${ids.length})…`);
      try { await make(a); n++; } catch (e) { fails.push(`${S.assets[a].name}: ${e.message}`); } }
    refresh(); say(fails.length ? `Made ${n} light cop${n === 1 ? 'y' : 'ies'}; ${fails.join('; ')}` : `Editing with light copies of ${n} clip${n === 1 ? '' : 's'}; exports use the footage itself`);
    return { made: n, fails };
  }
  function setOn(v) { on = !!v; localStorage.setItem('riptide.proxies', on ? 'on' : 'off'); refresh(); status(on ? 'Editing with light copies where clips have them' : 'Editing with the footage itself'); }
  const using = a => !!url(a);

  COMMANDS.push({ group: 'Edit', label: 'Make light copies of the footage (proxies)', keys: [], run: () => {
    const ids = chosen(false); if (!ids.length) return status('Select video clips, or bring in footage bigger than 1080p or 100 MB');
    makeAll(ids); } });
  COMMANDS.push({ group: 'Edit', label: 'Edit with light copies (on or off)', keys: [], run: () => setOn(!on) });
  COMMANDS.push({ group: 'Edit', label: 'Take the light copies away', keys: [], run: () => {
    let n = 0; for (const a of chosen(true)) if (S.assets[a].proxy) { delete S.assets[a].proxy; n++; } refresh(); status(`Took away ${n} light cop${n === 1 ? 'y' : 'ies'}`); } });

  Object.assign(LIVE.ops, {
    make_proxies: async a => {
      const ids = a.all ? chosen(true) : a.clips?.length ? [...new Set(a.clips.map(c => { const L = S.layers.find(l => l.name === c || String(l.id) === String(c)); if (!L) throw new Error(`No layer ${JSON.stringify(c)}`); if (L.type !== 'video') throw new Error(`${L.name} is not a clip`); return L.p.asset; }))] : chosen(false);
      if (!ids.length) throw new Error('No footage to copy: name clips, or use all');
      const r = await makeAll(ids, () => {});
      return { ok: !r.fails.length, message: `${r.made} light cop${r.made === 1 ? 'y' : 'ies'} made`, failed: r.fails, editing_with_them: on };
    },
    use_proxies: a => { setOn(a.on !== false); return { ok: true, message: on ? 'editing with light copies' : 'editing with the footage itself', on }; },
  });
  return { url, using, make, playable, setOn, get on() { return on; } };
})();
