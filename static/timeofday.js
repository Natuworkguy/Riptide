// The time of day for a 3D world (its World section, Time of day): the sun is set by the hour, the latitude and the
// month, and night falls as the sun goes down, the stars coming out and a full moon lighting the world. Key Hour to
// let a day pass; A day passing (the palette) keys it over the world's length, from dawn to night. Agents use
// set_time_of_day.
const TimeOfDay = (() => {
  const worldOf = a => S.layers.find(l => l.type === 'world' && (a?.layer == null || String(l.id) === String(a.layer) || l.name === a.layer));
  function dayPassing(L, from = 5, to = 22) {
    commit(); L.p.todOn = true; L.keys.tod = [];
    setKey(L, 'tod', lin(L), from, 'linear'); setKey(L, 'tod', lout(L), to, 'linear'); L.p.tod = from; refresh();
    return { from, to, seconds: +(lout(L) - lin(L)).toFixed(3) };
  }
  COMMANDS.push({ group: 'Animate', label: 'A day passing (a world from dawn to night)', keys: [], run: () => {
    const L = cur()?.type === 'world' ? cur() : worldOf(); if (!L) return status('Add a 3D world first');
    const r = dayPassing(L); status(`${L.name} passes from ${r.from}:00 to ${r.to}:00 over ${r.seconds.toFixed(1)} seconds`); } });
  LIVE.ops.set_time_of_day = a => {
    const L = worldOf(a); if (!L) throw new Error('There is no 3D world');
    const num = (k, lo, hi) => { if (a[k] == null) return; const v = +a[k]; if (!Number.isFinite(v) || v < lo || v > hi) throw new Error(`${k} is ${lo} to ${hi}`); return v; };
    const hour = num('hour', 0, 24), lat = num('latitude', -89, 89), month = num('month', 1, 12), north = num('north', -360, 360), to = num('to_hour', 0, 24);
    commit();
    L.p.todOn = a.on !== false;
    if (lat != null) L.p.todLat = lat; if (month != null) L.p.todMonth = Math.round(month); if (north != null) L.p.todNorth = north;
    if (to != null) { delete L.keys.tod; dayPassing(L, hour ?? (+L.p.tod || 5), to); }
    else if (hour != null) { delete L.keys.tod; L.p.tod = hour; }
    refresh(true);
    const o = state(L, Math.max(lin(L), Math.min(lout(L), time)));
    return { ok: true, layer: L.id, on: !!L.p.todOn, hour: +(+o.tod).toFixed(2), sun_height: +(+o.sunEl).toFixed(1), sun_bearing: +(((+o.sunAz % 360) + 360) % 360).toFixed(1), night: +(o._night || 0).toFixed(2) };
  };
  return { dayPassing };
})();
