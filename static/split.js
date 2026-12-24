// Splitting a clip's sound off, for J and L cuts. A video layer's own sound becomes a sound clip on a track of its
// own, linked to the layer: it plays the same moments of the footage, the layer itself goes quiet, and moving the
// layer moves the sound with it (every piece, if the sound was cut in pieces). Trimming the layer's front or end moves
// the sound's matching edge by as much, so a J or L cut keeps its length. Drag the sound's left edge earlier to hear
// the next shot before it shows (a J cut), or its right edge later to let it run on over the next shot (an L cut);
// or use the clip's menu.
// "Put the sound back" undoes it; "Stop following" leaves the sound where it is, on its own.
// The sound is the footage itself (S.sounds[sid].video names the clip), so a saved project keeps one copy of it.
const Split = (() => {
  // the moment of the timeline where the footage's own second 0 sits (the clip plays at normal speed, forwards)
  const anchor = L => lin(L) - (+L.p.vin || 0);
  const layerOf = c => c.link && S.layers.find(l => l.id === c.link.layer && l.type === 'video');
  const linked = L => { const out = []; for (const T of tracks()) for (const c of T.clips) if (c.link?.layer === L.id) out.push([T, c]); return out; };
  const nameOf = L => L.name || 'Clip';

  // each sound split off a clip plays that clip's footage; a linked sound follows its layer when the layer moves
  function follow() {
    for (const [sid, s] of Object.entries(S.sounds || {}))
      if (s.video && VURL[s.video] && SND[sid] !== VURL[s.video]) { SND[sid] = VURL[s.video]; if (typeof DECODED !== 'undefined') DECODED.delete(sid); }
    const E = 1e-4, r4 = v => +v.toFixed(4);
    for (const T of tracks()) for (const c of T.clips) {
      if (!c.link) continue;
      const L = layerOf(c);
      if (!L) { delete c.link; continue; }               // its layer was deleted: the sound stays, on its own
      // sped up, slowed down or reversed since: the sound can no longer play the same moments, so it stays where it is
      if (L.keys.speed?.length || +(L.p.speed ?? 100) !== 100 || L.p.reverse) { delete c.link; status(`${nameOf(L)} no longer plays at normal speed: its split-off sound stays where it is, on its own`); continue; }
      const a = anchor(L), li = lin(L), lo = lout(L);
      // what was last seen: where the footage sat, the layer's edges and the sound's (a link from before has none)
      let k = c.link;
      if (k.lin != null) {
        // moved: the whole sound goes with it
        const d = a - k.at;
        if (Math.abs(d) > E) { c.start = r4(c.start + d); k = { ...k, lin: k.lin + d, lout: k.lout + d, s: k.s + d, e: k.e + d }; }
        // the layer's front trimmed: the piece that starts with it (or before it, a J cut) moves its start as much
        const dl = li - k.lin;
        if (Math.abs(dl) > E && Math.abs(c.start - k.s) < E && k.s <= k.lin + E) {
          const m = Math.max(-c.in, -c.start, Math.min(c.len - 1 / FPS, dl));
          c.start = r4(c.start + m); c.in = r4(c.in + m); c.len = r4(c.len - m); clampFades(c);
        }
        // the layer's end trimmed: the piece that ends with it (or after it, an L cut) moves its end as much
        const dr = lo - k.lout;
        if (Math.abs(dr) > E && Math.abs(c.start + c.len - k.e) < E && k.e >= k.lout - E) {
          c.len = r4(Math.max(1 / FPS, Math.min(soundDur(c) - c.in, c.len + dr))); clampFades(c);
        }
      }
      if (c.start < 0) { c.in = r4(c.in - c.start); c.len = r4(Math.max(1 / FPS, c.len + c.start)); c.start = 0; }
      // a new object each time: pieces cut from one sound clip start out sharing it
      const n = { layer: L.id, at: a, lin: li, lout: lo, s: c.start, e: r4(c.start + c.len) };
      if (k.at !== n.at || k.lin !== n.lin || k.lout !== n.lout || k.s !== n.s || k.e !== n.e || k !== c.link) c.link = n;
    }
  }

  const why = L => {
    if (L?.type !== 'video') return 'Select a video layer first';
    if (!VURL[L.p.asset]) return `${nameOf(L)}'s footage has not loaded yet`;
    if (L.keys.speed?.length || +(L.p.speed ?? 100) !== 100 || L.p.reverse) return `${nameOf(L)} is sped up, slowed down or reversed: set Speed to 100% and turn off Reverse to split its sound off`;
    if (L.parent != null && timedGroup(groupOf(L))) return `${nameOf(L)} is in a group with its own timing: take it out of the group to split its sound off`;
    if (linked(L).length) return `${nameOf(L)}'s sound is already split off`;
    return null;
  };

  async function split(L) {
    const no = why(L); if (no) { status(no); throw new Error(no); }
    const A = S.assets[L.p.asset];
    // the footage's sound (this also tells a clip with no sound)
    let sid = Object.keys(S.sounds || {}).find(k => S.sounds[k].video === L.p.asset);
    if (!sid) {
      sid = newId('s'); (S.sounds ||= {})[sid] = { name: (A?.name || nameOf(L)).replace(/\.[^.]+$/, '') + ' sound', dur: A?.dur || 0, video: L.p.asset }; SND[sid] = VURL[L.p.asset];
    }
    let buf = null; try { buf = await decodeSound(sid); } catch (_) {}
    if (!buf || !buf.length) { DECODED.delete(sid); if (!allClips().some(([, c]) => c.sound === sid)) delete S.sounds[sid]; const m = `${nameOf(L)} has no sound to split off`; status(m); throw new Error(m); }
    S.sounds[sid].dur = buf.duration;
    const o = state(L, lin(L)), vin = +L.p.vin || 0, t0 = lin(L), t1 = lout(L);
    const c = { id: newId('c'), sound: sid, start: t0, in: vin, len: Math.max(1 / FPS, Math.min(buf.duration - vin, t1 - t0)), fadeIn: +o.afadeIn || 0, fadeOut: +o.afadeOut || 0, link: { layer: L.id, at: anchor(L) } };   // follow() fills in the rest
    clampFades(c);
    // its loudness and pan come along: kept as level and pan points where they change over the clip
    const at = t => vin + (t - t0), steps = [];
    for (let t = t0; t <= t1 + 1e-6; t += .25) steps.push(Math.min(t, t1));
    for (const k of [...(L.keys.vol || []), ...(L.keys.apan || [])]) if (k.t > t0 && k.t < t1) steps.push(k.t);
    steps.sort((a, b) => a - b);
    if (L.keys.vol?.length) c.vk = steps.map(t => ({ s: +at(t).toFixed(3), v: +Math.max(0, Math.min(1, (state(L, t).vol ?? 100) / 100)).toFixed(3) }));
    else if ((o.vol ?? 100) !== 100) c.vk = [{ s: vin, v: +Math.max(0, Math.min(1, (o.vol ?? 100) / 100)).toFixed(3) }];
    if (L.keys.apan?.length) c.pk = steps.map(t => ({ s: +at(t).toFixed(3), v: +Math.max(-1, Math.min(1, (state(L, t).apan || 0) / 100)).toFixed(3) }));
    else if (+o.apan) c.pan = Math.max(-100, Math.min(100, +o.apan));
    const T = { id: newId('t'), name: `${nameOf(L)} sound`, muted: false, volume: 1, clips: [c] };
    if (L.afx) T.fx = JSON.parse(JSON.stringify(L.afx));
    (S.audioTracks ||= []).push(T);
    L.p.mute = true; selClip = c.id;
    DUCKENV?.clear?.(); syncAudio(true); refresh();
    status(`${nameOf(L)}'s sound is a clip of its own: drag its left edge earlier for a J cut, or its right edge later for an L cut`);
    return { track: T.id, clip: c.id, start: c.start, in: c.in, len: c.len };
  }

  // the sound back into the layer: its linked clips go (with their track if nothing else is on it)
  function rejoin(L) {
    const ls = linked(L); if (!ls.length) { const m = `${nameOf(L)}'s sound is not split off`; status(m); throw new Error(m); }
    for (const [T, c] of ls) { T.clips = T.clips.filter(x => x !== c); if (selClip === c.id) selClip = null; }
    S.audioTracks = tracks().filter(T => T.clips.length || !ls.some(([t]) => t === T));
    L.p.mute = false; DUCKENV?.clear?.(); syncAudio(true); refresh(); status(`${nameOf(L)} plays its own sound again`);
    return { removed: ls.length };
  }
  function unlink(c) { const L = layerOf(c); delete c.link; refresh(); status(`The sound stays where it is${L ? `; moving ${nameOf(L)} no longer moves it` : ''}`); }

  // a J cut: the sound starts this many seconds before it does now (as far as the footage and the timeline allow),
  // its end stays. An L cut: it runs on this many seconds past its end.
  function early(c, secs) {
    const d = Math.max(0, Math.min(+secs || 0, c.in, c.start)); if (!d) { const m = c.in <= 0 ? 'The footage has no earlier sound: its clip starts at the footage\'s first moment' : 'The sound already starts at the beginning of the timeline'; status(m); throw new Error(m); }
    c.start = +(c.start - d).toFixed(4); c.in = +(c.in - d).toFixed(4); c.len = +(c.len + d).toFixed(4);
    syncAudio(true); refresh(); status(`The sound starts ${d.toFixed(2)}s early (a J cut)`); return d;
  }
  function runOn(c, secs) {
    const most = Math.min(soundDur(c) - c.in - c.len, S.dur - c.start - c.len), d = Math.max(0, Math.min(+secs || 0, most));
    if (!d) { const m = most <= 0 ? 'The footage has no more sound after this' : 'Give a length in seconds'; status(m); throw new Error(m); }
    c.len = +(c.len + d).toFixed(4); syncAudio(true); refresh(); status(`The sound runs on ${d.toFixed(2)}s (an L cut)`); return d;
  }
  const ask = async (label, fn, c) => { const v = await UI.prompt(label, '0.5', 'Apply'); if (v == null) return; const n = parseFloat(v); if (!(n > 0)) return status('Give a length in seconds'); try { fn(c, n); } catch (_) {} };

  // right-click: a video layer, and a sound clip split off one
  const items = L => {
    if (L?.type !== 'video') return [];
    const ls = linked(L);
    return ls.length ? [{ label: 'Put its sound back', icon: ICON.unlink, act: () => { try { rejoin(L); } catch (_) {} } }]
      : [{ label: 'Split its sound off', icon: ICON.link, disabled: !!why(L), act: () => split(L).catch(() => {}) }];
  };
  const clipItems = (T, c) => {
    const L = layerOf(c); if (!L) return [];
    return [{ label: 'Start the sound early (J cut)…', act: () => ask('Start the sound this many seconds early', early, c) },
      { label: 'Let the sound run on (L cut)…', act: () => ask('Let the sound run on this many seconds', runOn, c) },
      { label: `Put back into ${nameOf(L)}`, icon: ICON.unlink, act: () => { try { rejoin(L); } catch (_) {} } },
      { label: `Stop following ${nameOf(L)}`, act: () => unlink(c) }, '-'];
  };

  const addCmd = (group, label, keys, run_) => { const c = { group, label, keys: keys ? keys.split('|') : [], run: run_ }; COMMANDS.push(c); for (const k of c.keys) BINDINGS.set(k, c); };
  addCmd('Audio', 'Split the selected clip\'s sound off (for J and L cuts)', '', () => split(cur()).catch(() => {}));
  addCmd('Audio', 'Put the selected clip\'s sound back', '', () => { const L = cur(); if (L?.type !== 'video') return status('Select a video layer first'); try { rejoin(L); } catch (_) {} });

  Object.assign(LIVE.ops, {
    split_sound: async a => {
      const L = S.layers.find(l => l.id === +a.layer) || S.layers.find(l => l.name === a.layer); if (!L) throw new Error(`No layer ${JSON.stringify(a.layer)}`);
      const act = a.action || 'split';
      if (act === 'back') return { ok: true, message: `${nameOf(L)} plays its own sound again`, ...rejoin(L) };
      if (act === 'unlink') { const ls = linked(L); if (!ls.length) throw new Error(`${nameOf(L)}'s sound is not split off`); ls.forEach(([, c]) => unlink(c)); return { ok: true, message: `The sound stays where it is` }; }
      if (act !== 'split') throw new Error(`action is split, back or unlink, not ${JSON.stringify(act)}`);
      const r = await split(L); const c = findClip(r.clip)[1];
      if (+a.early > 0) early(c, +a.early);
      if (+a.run_on > 0) runOn(c, +a.run_on);
      return { ok: true, message: `${nameOf(L)}'s sound is a clip of its own from ${fmtTime(c.start)} to ${fmtTime(c.start + c.len)}`, track: r.track, clip: c.id, start: c.start, in: c.in, len: c.len };
    },
  });
  return { follow, split, rejoin, unlink, early, runOn, items, clipItems, linked };
})();
