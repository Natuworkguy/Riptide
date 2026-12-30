// Sound in a world: a sound clip placed at a prop in a 3D world (a waterfall, a radio, a car going by, a person
// talking) is heard from where the camera is: louder near it and quieter far off, from the left or the right as the
// camera turns and passes it, a little duller behind, and silent beyond its reach. It follows the prop as the prop
// moves. Right-click a sound clip, Place in the world, and pick the prop; Near sets how close it is as loud as
// recorded (half as loud at twice that, and so on) and Reach how far off it can be heard, both in metres. The preview and every export hear it the same way. Agents use place_sound.
const Spatial = (() => {
  const NEAR = 5;   // metres: as recorded this close, half as loud at twice as far (unless a clip says)
  const worlds = () => S.layers.filter(L => L.type === 'world');
  const propsOf = W => { const o = W.p.objects || []; if (World.ensureIds) World.ensureIds(o); return o.filter(P => P && typeof P === 'object'); };
  const nameOf = P => P.name || P.label || P.kind || P.type || 'Prop';
  // where the camera is and which way it looks, at a moment (kept for the moments asked for, as exports ask often)
  const memo = new Map();
  function ear(W, t) {
    const k = `${W.id}|${Math.round(t * 200)}|${hi}`; const hit = memo.get(k); if (hit) return hit;
    if (memo.size > 4000) memo.clear();
    const cam = World.camera(t, state(W, t), W); cam.updateMatrixWorld(); const inv = cam.matrixWorldInverse.clone();
    const out = { pos: cam.position.clone(), inv }; memo.set(k, out); return out;
  }
  function sourceAt(W, place, t) {
    const T3 = window.RiptideThree; if (!T3) return null;
    if (place.prop) { const P = propsOf(W).find(q => q.id === place.prop); if (!P) return null; const at = World.placeOf(P, World.worldTime ? World.worldTime(W, t) : t); return new T3.Vector3((+at[0] || 0) * World.M, (+at[1] || 0) * World.M, (+at[2] || 0) * World.M); }
    const a = place.at || [0, 0, 0]; return new T3.Vector3(a[0] * World.M, a[1] * World.M, a[2] * World.M);
  }
  // how loud (0..1) and from which side (-1 left .. 1 right) a placed clip is at timeline time t
  function hear(c, t) {
    const pl = c.place; if (!pl || typeof World === 'undefined') return null;
    const W = S.layers.find(l => l.id === pl.world && l.type === 'world'); if (!W) return null;
    const src = sourceAt(W, pl, t); if (!src) return null; const e = ear(W, t);
    const v = src.clone().applyMatrix4(e.inv), d = Math.max(1e-3, v.length() / World.M), near = Math.max(0.2, +pl.near || NEAR), reach = Math.max(near + 1, +pl.reach || 60);
    // as recorded near it, falling away with distance, and fading out over the last fifth of its reach
    let g = Math.min(1, near / d); const fade = (reach - d) / (reach * 0.2); g *= Math.max(0, Math.min(1, fade));
    // from the side it is on (the camera looks down its own -z), a little quieter behind
    const side = Math.max(-1, Math.min(1, v.x / Math.max(1e-6, Math.hypot(v.x, v.z)))), behind = v.z > 0 ? 1 - 0.3 * Math.min(1, v.z / Math.max(1e-6, Math.hypot(v.x, v.z))) : 1;
    return { gain: g * behind, pan: side * Math.min(1, d / near) };
  }
  // the clip's level and balance take it in, in the preview and in exports
  const gain0 = clipGain;
  clipGain = function (c, at) { const g = gain0(c, at); if (!c.place) return g; const h = hear(c, c.start + at); return h ? g * h.gain : g; };
  const pan0 = clipPanAt;
  clipPanAt = function (c, s) { const p = pan0(c, s); if (!c.place) return p; const h = hear(c, c.start + (s - c.in)); return h ? Math.max(-1, Math.min(1, p + h.pan)) : p; };

  // ----- the sound clip's menu -----
  const say = c => { if (!c.place) return 'As recorded'; const W = S.layers.find(l => l.id === c.place.world); const P = W && c.place.prop ? propsOf(W).find(q => q.id === c.place.prop) : null; return P ? `At ${nameOf(P)}` : W ? `In ${W.name}` : 'As recorded'; };
  function place(c, W, P, reach, near) { if (!W) delete c.place; else c.place = { world: W.id, ...(P ? { prop: P.id } : { at: [0, 0, 0] }), reach: Math.max(3, +reach || c.place?.reach || 60), near: Math.max(0.2, +near || c.place?.near || NEAR) }; memo.clear(); syncAudio(true); refresh(); }
  function clipItems(T, c) {
    const ws = worlds(); if (!ws.length) return [];
    const sub = [{ label: 'As recorded (nowhere)', check: !c.place, act: () => place(c, null) }, '-'];
    for (const W of ws) { const ps = propsOf(W); if (!ps.length) continue; if (ws.length > 1) sub.push({ head: W.name });
      for (const P of ps.slice(0, 40)) sub.push({ label: nameOf(P), check: c.place?.prop === P.id, act: () => place(c, W, P) }); }
    const num = (k, ask, def) => ({ label: `${k === 'near' ? 'Near' : 'Reach'}… (${c.place[k] || def} m)`, act: async () => { const v = await UI.prompt(ask, String(c.place[k] || def), 'Set'); if (v != null && +v > 0) { c.place[k] = Math.max(k === 'near' ? 0.2 : 3, +v); memo.clear(); syncAudio(true); refresh(); } } });
    if (c.place) sub.push('-', num('near', 'How close it is as loud as recorded, in metres', NEAR), num('reach', 'How far off it can be heard, in metres', 60));
    return [{ label: `Place in the world (${say(c)})`, sub }];
  }

  // ----- for agents -----
  Object.assign(LIVE.ops, {
    place_sound: a => {
      const all = allClips(), hit = all.find(([, c]) => String(c.id) === String(a?.clip)) || all.find(([, c]) => (S.sounds?.[c.sound]?.name || '') === a?.clip);
      if (!hit) throw new Error(`No sound clip ${JSON.stringify(a?.clip)}`); const [, c] = hit;
      if (a.off) { place(c, null); return { ok: true, message: 'the sound plays as recorded again' }; }
      const W = S.layers.find(l => l.type === 'world' && (String(l.id) === String(a.world) || l.name === a.world)) || (a.world == null ? worlds()[0] : null); if (!W) throw new Error('No world to place it in');
      let P = null; if (a.prop != null) { P = propsOf(W).find(q => q.id === a.prop || nameOf(q) === a.prop); if (!P) throw new Error(`No prop ${JSON.stringify(a.prop)} in ${W.name}`); }
      place(c, W, P, a.reach, a.near); if (!P && Array.isArray(a.at)) { c.place.at = a.at.map(Number); delete c.place.prop; }
      const h = hear(c, time); return { ok: true, message: `${S.sounds?.[c.sound]?.name || 'the sound'}: ${say(c)}, as recorded within ${c.place.near} m, heard up to ${c.place.reach} m off`, now: h ? { level: +h.gain.toFixed(3), side: +h.pan.toFixed(2) } : null };
    },
  });
  return { hear, clipItems, place };
})();
