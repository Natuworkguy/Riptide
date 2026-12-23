// ---------- The source viewer: mark the part of a clip you want, then insert or overwrite it ----------
// Open a clip from Media in the viewer (its small viewer button, or Open media in the viewer in the palette) and
// it plays there on its own, away from the timeline. Mark in with I and mark out with O around the part you want,
// then put it on the timeline at the playhead:
//  - Insert (,) opens a gap the length of the marked part at the playhead: whatever plays across the playhead is
//    cut in two and everything after it, sound, keyframes and markers included, moves later to make room.
//  - Overwrite (.) lays the marked part over what is there: the clips under it lose that stretch and nothing moves.
// The new clip goes at the same depth as the clip it lands on, so titles and graphics above stay above. The marks
// stay with the clip, so it opens again where you left it. Agents do the same with insert_clip.
const Source = (() => {
  const EPS = 1e-6, r3 = v => Math.round(v * 1000) / 1000;
  const whole = L => L.in == null && L.out == null;
  const urlOf = id => (typeof Proxies !== 'undefined' && Proxies.url(id)) || VURL[id];
  let last = null;            // the clip last opened in the viewer: , and . in it place its marked part

  // the marked part of a clip, in seconds of its file
  function marks(id) {
    const A = S.assets[id], d = A?.dur || 0, m = Array.isArray(A?.mark) ? A.mark : [0, d];
    const a = Math.max(0, Math.min(d, +m[0] || 0)), b = Math.max(0, Math.min(d, m[1] == null ? d : +m[1]));
    return b - a > .5 / FPS ? [a, b] : [0, d];
  }

  // a layer's place on the timeline moved by D, with its keyframes
  function shift(L, D) {
    const len = lout(L) - lin(L); L.in = Math.max(0, lin(L) + D); L.out = L.in + len;
    for (const ks of Object.values(L.keys)) for (const k of ks) k.t = Math.max(0, k.t + D);
  }
  // a layer that plays on through an insert: it is longer by D, and what came after T in its keys comes D later
  function stretch(L, t, D) {
    if (L.out != null) L.out = lout(L) + D;
    for (const [p, ks] of Object.entries(L.keys)) {
      if (ks.some(k => k.t < t - EPS) && ks.some(k => k.t > t + EPS) && !ks.some(k => Math.abs(k.t - t) < EPS)) {
        ks.push({ t, v: val(L, p, t), ease: [...ks].reverse().find(k => k.t <= t)?.ease || 'easeInOut' }); ks.sort((x, y) => x.t - y.t);
      }
      for (const k of ks) if (k.t > t + EPS) k.t += D;
    }
  }
  // layers inside a group with a time of its own keep the group's time, so they go where their group goes
  const ownTime = L => { const G = L.parent != null && S.layers.find(g => g.id === L.parent);
    return !!G && typeof timedGroup === 'function' && timedGroup(G); };
  const remove = X => { S.layers = S.layers.filter(l => l !== X); if (sel === X.id) sel = null; };

  // ----- a gap of D seconds opened at T across the whole timeline -----
  function openGap(t, D) {
    let split = 0, moved = 0;
    for (const L of [...S.layers]) {
      if (whole(L) || ownTime(L)) continue;
      const i = lin(L), o = lout(L);
      if (o <= t + EPS) continue;
      if (i >= t - EPS) { shift(L, D); moved++; continue; }
      // across the playhead: pictures are cut in two; groups, worlds, cameras and adjustments play on through it
      if (['group', 'world', 'camera', 'adjust'].includes(L.type)) { stretch(L, t, D); continue; }
      const tail = AgentEdit.splitAt(L, t); shift(tail, D); split++;
    }
    for (const T of tracks()) {
      const keep = [];
      for (const c of T.clips) {
        const s = c.start, e = c.start + c.len;
        if (e <= t + EPS) { keep.push(c); continue; }
        if (s >= t - EPS) { c.start = r3(s + D); keep.push(c); continue; }
        const r = { ...c, id: newId('c'), start: r3(t + D), in: c.in + (t - s), len: e - t, fadeIn: .02, fadeOut: c.fadeOut };
        c.len = t - s; c.fadeOut = Math.min(.02, c.len / 2); keep.push(c, r); split++;
      }
      T.clips = keep; for (const c of keep) clampFades(c);
    }
    for (const m of S.markers || []) if (m.t > t + EPS) m.t = r3(m.t + D);
    S.dur = Math.min(3600, Math.round((S.dur + D) * FPS) / FPS);
    return { split, moved };
  }

  // ----- the stretch T to B taken out of every video clip under it, nothing moving -----
  function clear(t, b) {
    let removed = 0, trimmed = 0;
    for (const L of [...S.layers]) {
      if (L.type !== 'video' || whole(L) || ownTime(L)) continue;
      const i = lin(L), o = lout(L);
      if (o <= t + EPS || i >= b - EPS) continue;
      if (i >= t - EPS && o <= b + EPS) { remove(L); removed++; continue; }
      if (i < t - EPS && o > b + EPS) { const mid = AgentEdit.splitAt(L, t); AgentEdit.splitAt(mid, b); remove(mid); trimmed++; continue; }
      if (i < t - EPS) { L.out = t; delete L.tout; trimmed++; continue; }
      // it starts under the new clip and ends after it: its head goes, its frames staying where they were
      if (!L.p.reverse) L.p.vin = (L.p.vin || 0) + played(L, b);
      L.in = b; delete L.tin; trimmed++;
    }
    return { removed, trimmed };
  }

  // the layer a new clip at T goes just above: the top clip playing there, else the top picture anywhere
  const PICTURE = new Set(['video', 'image', 'world', 'model', 'swf']);
  function anchorAt(t) {
    const top = S.layers.filter(L => L.parent == null && L.type === 'video' && !whole(L) && lin(L) <= t + EPS && lout(L) > t + EPS).at(-1);
    return top || S.layers.filter(L => L.parent == null && PICTURE.has(L.type)).at(-1) || null;
  }

  // ----- the marked part of clip ID put on the timeline at T -----
  function place(id, { from, to, at = time, overwrite = false } = {}) {
    const A = S.assets[id];
    if (!A || A.kind !== 'video') throw new Error('Pick a video clip from Media');
    const [m0, m1] = marks(id), a = Math.max(0, Math.min(A.dur, from ?? m0)), b = Math.max(0, Math.min(A.dur, to ?? m1));
    const D = Math.max(1 / FPS, Math.round((b - a) * FPS) / FPS);
    if (!(b - a > .5 / FPS)) throw new Error('Mark an in point before the out point first');
    const t = frame(Math.max(0, at));
    if (t > S.dur + EPS) S.dur = Math.min(3600, Math.ceil(t * FPS) / FPS);
    // where it goes in the stack, found before anything moves; if that clip goes, the one under it holds the place
    const anchor = anchorAt(t), below = anchor ? S.layers[S.layers.indexOf(anchor) - 1] || null : null;
    const r = overwrite ? clear(t, t + D) : openGap(t, D);
    if (t + D > S.dur + EPS) S.dur = Math.min(3600, Math.ceil((t + D) * FPS) / FPS);
    const k = Math.min(S.w / A.w, S.h / A.h);
    const L = makeLayer('video', { asset: id, x: S.w / 2, y: S.h / 2, w: Math.round(A.w * k), h: Math.round(A.h * k), radius: 0, strokeWidth: 0, vin: r3(a) },
      A.name.replace(/\.[^.]+$/, ''));
    L.in = t; L.out = t + D;
    S.layers.splice(S.layers.indexOf(L), 1);
    const idx = anchor && S.layers.includes(anchor) ? S.layers.indexOf(anchor) + 1 : below && S.layers.includes(below) ? S.layers.indexOf(below) + 1 : anchor ? 0 : S.layers.length;
    S.layers.splice(idx, 0, L);
    sel = L.id; time = Math.min(S.dur, t + D);
    if (typeof tidyGroups === 'function') tidyGroups();
    SPEEDTAB.clear(); syncAudio(true); refresh();
    return { L, a, b, t, D, ...r };
  }

  // ----- the viewer -----
  function open(id) {
    const A = S.assets[id]; if (!A || A.kind !== 'video') return status('Pick a video clip from Media to open in the viewer');
    if (document.querySelector('.modal-wrap')) return;
    last = id;
    const wrap = document.createElement('div'); wrap.className = 'modal-wrap srcwrap';
    wrap.innerHTML = `<div class="modal srcview"><h3>${esc(A.name)}</h3>
      <video class="srcvid" playsinline preload="auto"></video>
      <div class="srcbar" title="Drag to scrub"><i class="srcmark"></i><i class="srchead"></i></div>
      <div class="srcinfo"><span class="srcnow"></span><span class="srcspan"></span></div>
      <div class="srctools"><button class="btn" data-play title="Play or pause (Space, or L and K)">${ICON.play}</button>
        <button class="btn" data-in title="Mark in at this frame (I)">Mark in</button><button class="btn" data-out title="Mark out at this frame (O)">Mark out</button>
        <button class="btn" data-clear title="Use the whole clip again (X)">Clear marks</button></div>
      <p class="formnote">At the timeline's playhead, ${fmtTime(time)}. Insert moves everything after it later; overwrite covers what is there.</p>
      <div class="mbtns"><button class="btn" data-c>Close</button><button class="btn" data-ins title="Insert at the playhead (,)">Insert</button>
        <button class="btn primary" data-ovr title="Overwrite at the playhead (.)">Overwrite</button></div></div>`;
    document.body.appendChild(wrap);
    const v = wrap.querySelector('video'), bar = wrap.querySelector('.srcbar');
    v.src = urlOf(id) || ''; v.currentTime = marks(id)[0];
    const fr = s => Math.round(s * FPS) / FPS;
    const draw = () => {
      const d = A.dur || 1, [a, b] = marks(id), now = v.currentTime || 0;
      wrap.querySelector('.srcmark').style.cssText = `left:${a / d * 100}%;width:${(b - a) / d * 100}%`;
      wrap.querySelector('.srchead').style.left = `${Math.min(1, now / d) * 100}%`;
      wrap.querySelector('.srcnow').textContent = `${fmtTime(now)} of ${fmtTime(d)}`;
      wrap.querySelector('.srcspan').textContent = Array.isArray(A.mark) ? `In ${fmtTime(a)}, out ${fmtTime(b)}, ${fmtTime(b - a)} marked` : 'Whole clip';
      wrap.querySelector('[data-play]').innerHTML = v.paused ? ICON.play : ICON.pause;
    };
    let raf = 0; const loop = () => { draw(); raf = requestAnimationFrame(loop); }; loop();
    const seek = s => { v.pause(); v.currentTime = Math.max(0, Math.min(A.dur, fr(s))); draw(); };
    const mark = (side, s = v.currentTime) => {
      s = fr(s); const had = Array.isArray(A.mark) ? A.mark : [0, A.dur];
      const m = side === 'in' ? [s, had[1] > s ? had[1] : A.dur] : [had[0] < s ? had[0] : 0, s];
      A.mark = m.map(r3); draw(); status(side === 'in' ? `In at ${fmtTime(m[0])}` : `Out at ${fmtTime(m[1])}`);
    };
    const close = () => { cancelAnimationFrame(raf); v.pause(); v.removeAttribute('src'); v.load(); wrap.remove(); removeEventListener('keydown', key, true); };
    const put = overwrite => {
      try { const r = place(id, { overwrite }); close();
        status(`${overwrite ? 'Overwrote' : 'Inserted'} ${fmtTime(r.D)} of ${r.L.name} at ${fmtTime(r.t)}${overwrite ? '' : ', everything after it moved later'}`);
      } catch (e) { status(e.message); }
    };
    bar.addEventListener('pointerdown', e => {
      const go = ev => { const R = bar.getBoundingClientRect(); seek((ev.clientX - R.left) / R.width * A.dur); };
      go(e); bar.setPointerCapture(e.pointerId);
      const up = () => { bar.removeEventListener('pointermove', go); bar.removeEventListener('pointerup', up); };
      bar.addEventListener('pointermove', go); bar.addEventListener('pointerup', up);
    });
    wrap.addEventListener('click', e => {
      const b = e.target.closest('button'); if (e.target === wrap) return close(); if (!b) return;
      if (b.dataset.play !== undefined) v.paused ? v.play() : v.pause();
      else if (b.dataset.in !== undefined) mark('in');
      else if (b.dataset.out !== undefined) mark('out');
      else if (b.dataset.clear !== undefined) { delete A.mark; draw(); status('Marks cleared: the whole clip'); }
      else if (b.dataset.ins !== undefined) put(false);
      else if (b.dataset.ovr !== undefined) put(true);
      else if (b.dataset.c !== undefined) close();
    });
    const key = e => {
      if (!document.body.contains(wrap)) return removeEventListener('keydown', key, true);
      const k = e.key.toLowerCase(), step = (e.shiftKey ? 10 : 1) / FPS;
      const map = {
        ' ': () => v.paused ? v.play() : v.pause(), l: () => v.play(), k: () => v.pause(), j: () => seek(v.currentTime - 1),
        i: () => e.shiftKey ? seek(marks(id)[0]) : mark('in'), o: () => e.shiftKey ? seek(marks(id)[1]) : mark('out'),
        x: () => { delete A.mark; draw(); }, arrowleft: () => seek(v.currentTime - step), arrowright: () => seek(v.currentTime + step),
        home: () => seek(0), end: () => seek(A.dur), ',': () => put(false), '.': () => put(true), '<': () => put(false), '>': () => put(true), escape: () => close(),
      };
      if (e.metaKey || e.ctrlKey || e.altKey || !map[k]) return;
      e.preventDefault(); e.stopPropagation(); map[k]();
    };
    addEventListener('keydown', key, true);
    return wrap;
  }

  // the clip to open from the palette: the picked clip's footage, else the last opened, else the newest in Media
  const pick = () => { const L = cur(); if (L?.type === 'video' && S.assets[L.p.asset]) return L.p.asset;
    if (last && S.assets[last]) return last; return Object.keys(S.assets).filter(k => S.assets[k].kind === 'video').at(-1); };
  const addCmd = (group, label, keys, run) => { const c = { group, label, keys: keys ? keys.split('|') : [], run }; COMMANDS.push(c); for (const k of c.keys) BINDINGS.set(k, c); };
  addCmd('Edit', 'Open media in the viewer (mark in and out, then insert or overwrite)', 'shift+o', () => { const id = pick(); id ? open(id) : status('Import a video clip first'); });
  addCmd('Edit', 'Insert the viewer clip at the playhead', '', () => { const id = last || pick(); if (!id) return status('Open a clip in the viewer first');
    try { const r = place(id); status(`Inserted ${fmtTime(r.D)} of ${r.L.name} at ${fmtTime(r.t)}`); } catch (e) { status(e.message); } });
  addCmd('Edit', 'Overwrite with the viewer clip at the playhead', '', () => { const id = last || pick(); if (!id) return status('Open a clip in the viewer first');
    try { const r = place(id, { overwrite: true }); status(`Overwrote ${fmtTime(r.D)} of ${r.L.name} at ${fmtTime(r.t)}`); } catch (e) { status(e.message); } });

  // ----- for agents -----
  const assetOf = ref => {
    if (S.assets[ref]?.kind === 'video') return String(ref);
    const byName = Object.keys(S.assets).find(k => S.assets[k].kind === 'video' && (S.assets[k].name === ref || S.assets[k].name.replace(/\.[^.]+$/, '') === ref));
    if (byName) return byName;
    const L = S.layers.find(l => l.id === +ref) || S.layers.find(l => l.name === String(ref));
    if (L?.type === 'video' && S.assets[L.p.asset]) return L.p.asset;
    throw new Error(`No video ${JSON.stringify(ref)} in Media. get_project lists the media; a video layer's id works too.`);
  };
  LIVE.ops.insert_clip = a => {
    const id = assetOf(a.media), at = a.at != null ? (typeof beatTime === 'function' ? beatTime(a.at) : +a.at) : time;
    const r = place(id, { from: a.start != null ? +a.start : null, to: a.end != null ? +a.end : null, at, overwrite: !!a.overwrite });
    const msg = `${a.overwrite ? 'overwrote' : 'inserted'} ${r3(r.D)}s of "${r.L.name}" at ${r3(r.t)}s`;
    status('Agent: ' + msg);
    return { ok: true, message: msg, id: r.L.id, start: r3(r.t), end: r3(r.t + r.D), source_in: r3(r.a), source_out: r3(r.a + r.D),
      ...(a.overwrite ? { removed: r.removed, trimmed: r.trimmed } : { split: r.split, moved: r.moved }), duration: r3(S.dur) };
  };

  return { open, place, marks, openGap, clear, get last() { return last; } };
})();
