// Pages inside pages: one page placed in another as a layer, the way an editor nests one sequence in another and a
// motion app puts one composition inside the next. The page layer shows the other page as it plays, its pictures,
// clips, words and effects, from a start point inside it, once, held on its last frame or looping, and its sound
// (its sound tracks and its clips' own sound) plays with it, at the layer's volume. Edit the placed page and every
// place it is used shows the change. A page can't show itself, or a page that shows it.
const Nest = (() => {
  const SHARED = Pages.SHARED, MAX_DEPTH = 4, seen = new WeakSet();
  let depth = 0; const visiting = [], videoPath = [], pictureRates = [];
  Object.assign(DEFAULTS, { pageId: '', pageIn: 0, pageLoop: 'once', pageBg: 'clear' });
  Object.assign(LABEL, { pageId: 'Page', pageIn: 'Start at s', pageLoop: 'Plays', pageBg: 'Background' });
  FRAME_CHOICES.pageLoop = [['once', 'Once'], ['hold', 'Once, then holds'], ['loop', 'Looping']];
  FRAME_CHOICES.pageBg = [['clear', 'See through'], ['show', 'Its own']];
  // the pages there are to show here (never the open one), worked out when the menu opens
  Object.defineProperty(FRAME_CHOICES, 'pageId', { enumerable: false, configurable: true, get: () => Pages.list().filter(p => canPlace(p.id)).map(p => [p.id, p.name]) });
  PROPS.page = [...FLAT, 'w', 'h', 'radius', 'stroke', 'strokeWidth', 'pageId', 'pageIn', 'pageLoop', 'pageBg', 'vol', 'mute'];
  GROUPS.splice(1, 0, ['Page', ['pageId', 'pageIn', 'pageLoop', 'pageBg']]);
  ICON.page = ic('<rect x="2" y="3" width="12" height="10" rx="1.5"/><rect x="5" y="6" width="6" height="4" rx=".8"/>');

  const pageOf = L => { const pg = Pages.list().find(p => p.id === L.p.pageId); return pg && pg.data && pg.id !== S.page ? pg : null; };
  // the open page's own part of S set aside and the other page's put in, for as long as fn runs (fn never waits, so
  // nothing else in the editor ever sees the swap)
  function within(pg, fn) {
    const keep = {}; for (const k of Object.keys(S)) if (!SHARED.has(k)) { keep[k] = S[k]; delete S[k]; }
    const d = pg.data; Object.assign(S, d);
    S.layers ||= (d.layers = []); S.audioTracks ||= []; S.markers ||= []; S.w ||= 1080; S.h ||= 1080; S.dur ||= 5; S.bg ||= '#ffffff';
    for (const L of S.layers) if (!seen.has(L)) { L.p = { ...DEFAULTS, ...L.p }; L.keys ||= {}; seen.add(L); }
    const rf = RFPS, outer = [INNER, OUTER]; INNER = OUTER = null;
    try { return fn(); } finally { for (const k of Object.keys(S)) if (!SHARED.has(k)) delete S[k]; Object.assign(S, keep); RFPS = rf; [INNER, OUTER] = outer; }
  }
  // where in the placed page the layer is at time t (null: past its end, playing once)
  const sourceTime = (L, t) => kidT(L, t) - lin(L) + (+L.p.pageIn || 0);
  const placedRate = (L, t) => { const G = groupOf(L); return groupRate(G, G && INNER === G.id && OUTER != null ? OUTER : t); };
  function localTime(L, t, pg) {
    const dur = pg.data.dur || 5, u = sourceTime(L, t);
    if (L.p.pageLoop === 'loop') return ((u % dur) + dur) % dur;
    if (L.p.pageLoop === 'hold') return Math.max(0, Math.min(dur - 1e-4, u));
    return u < 0 || u >= dur ? null : u;
  }
  // Placement validation is a graph check, not the renderer's small
  // recursion budget. An indirect cycle must be refused even through many
  // pages, and all entry points use the same test (copy, inspector, commands).
  function shows(pg, target) {
    const seen=new Set(), todo=pg?[pg]:[];
    while(todo.length){const p=todo.pop();if(p.id===target)return true;if(seen.has(p.id))continue;seen.add(p.id);
      const d=p.data||S;for(const L of d.layers||[])if(L.type==='page'&&L.p?.pageId){const child=Pages.list().find(x=>x.id===L.p.pageId);if(child&&!seen.has(child.id))todo.push(child);}}
    return false;
  }
  function validatePlacement(source, destination = Pages.current().id) {
    const pg=Pages.list().find(p=>p.id===String(source)), to=Pages.list().find(p=>p.id===String(destination));
    if(!pg||!to)throw new Error('Choose an existing source sequence.');
    if(pg.id===to.id)throw new Error('A sequence cannot be placed inside itself.');
    if(shows(pg,to.id))throw new Error(`${pg.name} already shows ${to.name}; placing it here would make a cycle.`);
    return pg;
  }
  function canPlace(source,destination=Pages.current().id){try{validatePlacement(source,destination);return true;}catch{return false;}}

  // ----- the picture -----
  const CAN = new Map(), NV = new Map();     // placed layer path -> its canvas; a placed page's video -> when it was last shown
  // A canvas is a disposable render surface, not project media. Scope its
  // owner by page path so copied layer IDs on different sequences cannot
  // alias a surface, and keep only placements reachable from the open page.
  const canvasKey = (L, trail = visiting) => JSON.stringify([Pages.current().id, trail, L.id]);
  // Two placements of the same page can show entirely different moments of
  // the same underlying footage. Each placement path has its own decoder,
  // while the original Blob/object URL remains shared by the project.
  const videoKey = (L, path = videoPath) => path.length ? 'nest:' + JSON.stringify([Pages.current().id, path, L.id]) : null;
  function releaseCanvas(key, cv) { cv.width = 0; cv.height = 0; CAN.delete(key); }
  function clearPictures() { for (const [key, cv] of CAN) releaseCanvas(key, cv); }
  function prunePictures() {
    if (depth || (!CAN.size && !Object.keys(VEL).some(k => k.startsWith('nest:')))) return;
    const keep = new Set(), keepVideo = new Set(), active = Pages.current().id;
    const walk = (layers, trail, path) => { if (trail.length > MAX_DEPTH) return;
      for (const L of layers || []) {
        if (L.type === 'video' && path.length) { const key = videoKey(L, path); keepVideo.add(key); keepVideo.add(key + ':p'); continue; }
        if (L.type !== 'page' || L.hidden || trail.length >= MAX_DEPTH) continue;
        const pg = Pages.list().find(p => p.id === L.p?.pageId);
        if (!pg?.data || pg.id === active || trail.includes(pg.id)) continue;
        keep.add(canvasKey(L, trail)); walk(pg.data.layers, [...trail, pg.id], [...path, [L.id, pg.id]]);
      }
    };
    walk(S.layers, [], []);
    for (const [key, cv] of CAN) if (!keep.has(key)) releaseCanvas(key, cv);
    for (const [key, v] of Object.entries(VEL)) if (key.startsWith('nest:') && !keepVideo.has(key)) { NV.delete(v); disposeVideoElement(v); }
  }
  function frame(L, t) {
    const pg = pageOf(L); if (!pg || depth >= MAX_DEPTH || visiting.includes(pg.id)) return null;
    const u = localTime(L, t, pg); if (u == null) return null;
    const W = pg.data.w || 1080, H = pg.data.h || 1080, o = state(L, t);
    // full size for exports; in the editor about as big as it is shown, so playing stays light
    const k = exporting || fullFrames ? 1 : Math.min(1, Math.max(.2, 1.25 * Math.abs(o.w || W) / W));
    const key = canvasKey(L); let cv = CAN.get(key); if (!cv) { cv = document.createElement('canvas'); CAN.set(key, cv); }
    const cw = Math.max(1, Math.round(W * k)), ch = Math.max(1, Math.round(H * k)); if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; }
    const g = cv.getContext('2d');
    const raw = sourceTime(L, t), held = L.p.pageLoop === 'hold' && (raw < 0 || raw >= (pg.data.dur || 5));
    const rate = held ? 0 : (pictureRates.at(-1) ?? 1) * placedRate(L, t);
    depth++; visiting.push(pg.id); videoPath.push([L.id, pg.id]); pictureRates.push(rate);
    try {
      within(pg, () => {
        // its clips keep up while playing (silent: the page's sound is mixed and played as one, below)
        if (playing && !exporting) for (const V of S.layers) {
          if (V.type !== 'video' || V.hidden || !visibleAt(V, u)) continue; const v = videoEl(V); if (!v) continue;
          NV.set(v, performance.now()); syncVideoPlayback(V, v, u, true, rate);
        }
        renderScene(g, u, k, { frame: true, nested: true, transparent: L.p.pageBg !== 'show' });
      });
    } catch (e) { console.warn('page layer', e); return null; }
    finally { depth--; visiting.pop(); videoPath.pop(); pictureRates.pop(); }
    return cv;
  }
  // a placed page's clips stop when the playing does or when they are no longer shown
  setInterval(() => { const now = performance.now(); for (const [v, at] of NV) if (!playing || now - at > 400) {
    // The source sequence can now be the open one. Its direct playback owner
    // supersedes this former nested placement, so don't pause it here.
    if ((!playing || !directVideoOwners.has(v)) && !v.paused) v.pause();
    NV.delete(v);
  } }, 250);
  // for exports: every placed page's clips on the frame for time t, then waited for
  async function seek(t) {
    const jobs = [], effects = [];
    const walk = (Ls, t, d) => { if (d >= MAX_DEPTH) return; for (const L of Ls) {
      if (L.type !== 'page' || L.hidden || !visibleAt(L, t)) continue; const pg = pageOf(L); if (!pg || visiting.includes(pg.id)) continue; const u = localTime(L, t, pg); if (u == null) continue;
      visiting.push(pg.id); videoPath.push([L.id, pg.id]);
      try { within(pg, () => { for (const V of S.layers) if (V.type === 'video' && visibleAt(V, u)) { const v = videoEl(V); if (v) jobs.push([v, clipT(V, u)]);
        // Effects use this sequence's local clip time and edit context, not
        // the outer timeline. Capture plans now, then await outside within().
        if(typeof Tween!=='undefined')effects.push(Tween.prepareLayer(V,u).catch(()=>{}));
        if(typeof TimeNR!=='undefined')effects.push(TimeNR.prepareLayer(V,u).catch(()=>{})); }
        walk(S.layers.filter(X => X.type === 'page'), u, d + 1); }); }
      finally { videoPath.pop(); visiting.pop(); } } };
    walk(S.layers, t, 0);
    await Promise.all(jobs.map(([v, ct]) => new Promise(res => {
      v.pause(); v.muted = true;
      if (Math.abs(v.currentTime - ct) < .001 && v.readyState >= 2 && !v.seeking) return res();
      const done = () => { v.removeEventListener('loadedmetadata', go); v.removeEventListener('seeked', done); clearTimeout(to); res(); }, to = setTimeout(done, 8000);
      const go = () => { v.removeEventListener('loadedmetadata', go); v.addEventListener('seeked', done); try { v.currentTime = ct; } catch { done(); } };
      if (v.readyState < 1) v.addEventListener('loadedmetadata', go); else go();
    })));
    await Promise.all(effects);
  }

  // ----- the sound: the placed page's whole mix, made once and kept until its sound changes -----
  // A parent mix depends on the sound of every placed descendant, not just
  // its own timeline. Match the actual recursion depth/cycle guard, and keep
  // picture-only edits out of the audio fingerprint.
  function soundDependency(pg, d = depth, ancestors = visiting) {
    if (!pg?.data || d >= MAX_DEPTH || ancestors.includes(pg.id)) return null;
    const data = pg.data, trail = [...ancestors, pg.id];
    return [pg.id, data.dur, data.audioTracks || [], data.buses || [], (data.layers || []).filter(L => L.type === 'video' || L.type === 'page').map(L => [L.id, L.type, L.in, L.out, L.hidden, L.p.asset, L.p.vin, L.p.speed, L.p.reverse, L.p.keepPitch, L.p.vol, L.p.mute, L.p.afadeIn, L.p.afadeOut, L.p.apan, L.p.pageId, L.p.pageIn, L.p.pageLoop, L.p.bus, L.keys.speed, L.keys.vol, L.keys.apan, L.afx, (() => { const G = (data.layers || []).find(g => g.id === L.parent && g.type === 'group'); return G ? [G.id, G.in, G.out, G.hidden, G.p.gstart, G.p.gspeed, G.p.gloop, G.keys.gtime] : null; })(), L.type === 'page' && !L.hidden && !L.p.mute ? soundDependency(Pages.list().find(p => p.id === L.p.pageId), d + 1, trail) : null])];
  }
  const soundKey = pg => JSON.stringify([audioCacheEpoch, depth, soundDependency(pg)]);
  const MIX = new Map();
  function soundOf(pg) {
    if (depth >= MAX_DEPTH || visiting.includes(pg.id)) return Promise.resolve(null);
    const key = soundKey(pg); if (MIX.has(key)) return MIX.get(key);
    // what plays when, worked out with the page swapped in (at once); then decoded and mixed with the editor as it was
    let plan; depth++; visiting.push(pg.id);
    try { plan = within(pg, planNow); } finally { depth--; visiting.pop(); }
    const epoch = audioCacheEpoch;
    const p = mixPlan(plan, pg, epoch).then(buf => audioCacheEpoch === epoch ? buf : null).catch(e => { if (audioCacheEpoch === epoch) console.warn('page sound', e); return null; }); MIX.set(key, p);
    if (MIX.size > 24) MIX.delete(MIX.keys().next().value);
    return p;
  }
  function planNow() {
    const dur = S.dur, P = { dur, clips: [], vids: [], timedVids: [], pages: [] }, steps = (a, b) => Math.max(2, Math.ceil((b - a) * 200) + 1);
    // Buses belong to the source timeline. Capture their editable settings
    // once before returning to the outer page, even for an explicit no-route.
    const snapshots = new Map(), busOf = owner => {
      const B = typeof AudioFX !== 'undefined' ? AudioFX.busFor(owner) : null; if(!B)return null;
      if(!snapshots.has(B.id))snapshots.set(B.id,JSON.parse(JSON.stringify(B)));return snapshots.get(B.id);
    };
    for (const [T, c] of allClips()) {
      if (T.muted || !SND[c.sound]) continue;
      const a = Math.max(c.start, 0), b = Math.min(c.start + c.len, dur); if (b - a < 1e-3) continue;
      const vol = Math.max(0, Math.min(1, T.volume ?? 1)), n = steps(a, b), curve = new Float32Array(n);
      for (let k = 0; k < n; k++) { const at = a + (b - a) * k / (n - 1); curve[k] = vol * clipGain(c, at - c.start) * duckGain(T, at); }
      let pan = null; if (T.pan || c.pan || c.pk?.length) { const m = Math.max(2, Math.ceil((b - a) * 100) + 1); pan = []; for (let k = 0; k < m; k++) { const at = a + (b - a) * k / (m - 1); pan.push(panOf(T, c, c.in + (at - c.start))); } }
      P.clips.push({ T, c, a, b, curve, pan, bus:busOf(T), off: c.in + (a - c.start) });
    }
    for (const L of S.layers) {
      if (L.type !== 'video' || L.hidden || L.p.mute) continue;
      const G=groupOf(L); if(timedGroup(G)){P.timedVids.push({...planTimedClip(L,G,0,dur),bus:busOf(L)});continue;}
      const a = lin(L), b = Math.min(lout(L), dur); if (b - a < 1e-3) continue;
      const n = steps(a, b), gain = new Float32Array(n), rate = new Float32Array(n);
      for (let k = 0; k < n; k++) { const at = a + (b - a) * k / (n - 1), sp = Math.max(0, state(L, at).speed ?? 100) / 100; rate[k] = Math.max(.0001, sp); gain[k] = sp < .01 ? 0 : clipVolume(L, at); }
      const pv = t => Math.max(-1, Math.min(1, (+state(L, t).apan || 0) / 100)); let pan = null;
      if (L.keys.apan?.length) { const m = Math.max(2, Math.ceil((b - a) * 100) + 1); pan = []; for (let k = 0; k < m; k++) pan.push(pv(a + (b - a) * k / (m - 1))); } else if (pv(a)) pan = [pv(a)];
      let kp = null;
      if (L.p.keepPitch && (L.keys.speed?.length || Math.abs((L.p.speed ?? 100) - 100) > .1)) { const m = Math.max(2, Math.ceil((b - a) * 100) + 1), S0 = [], V = [];
        for (let k = 0; k < m; k++) { const t = a + (b - a) * k / (m - 1); S0.push(srcTime(L, t)); V.push(Math.max(0, state(L, t).speed ?? 100) / 100); } kp = { S0, V, key: JSON.stringify([L.p.speed, L.keys.speed || null, L.p.reverse, L.in, L.out, L.p.vin]) }; }
      P.vids.push({ L, a, b, gain, rate, bus:busOf(L), keyed: !!L.keys.speed?.length, from: srcTime(L, a), reverse: !!L.p.reverse, pan, kp });
    }
    // pages placed in this one: their own mixes, worked out now with this one swapped in
    for (const L of S.layers) if (L.type === 'page' && !L.hidden && !L.p.mute) { const pg = pageOf(L); if (pg) P.pages.push(placement(L, pg, 0, dur)); }
    return P;
  }
  // a page layer's part of the time from t0 to t1: where it starts and stops, from where in its page, and how loud
  function placement(L, pg, t0, t1) {
    const G = groupOf(L);
    if (timedGroup(G)) {
      if (G.hidden) return { a:0, b:0, segments:[], buf:Promise.resolve(null) };
      const a = Math.max(t0, lin(G)), b = Math.min(t1, lout(G)), segments = [], U = t => innerTime(G, t), loop = L.p.pageLoop === 'loop';
      const offset = +L.p.pageIn || 0, dur = pg.data.dur || 5;
      // Every monotonic stretch has its own source offset, direction and
      // sampled rate/gain; hold/freeze contributes no audio, just like footage.
      const when = (q, u) => { let lo=q.pa, hi=q.pb; const up=q.ub>q.ua;
        for (let i=0;i<40;i++) { const m=(lo+hi)/2; if ((U(m)<u)===up) lo=m; else hi=m; } return (lo+hi)/2; };
      if (b-a > 1e-3) for (const q of groupPieces(G,a,b)) {
        const up=q.ub>q.ua, mn=Math.min(q.ua,q.ub), mx=Math.max(q.ua,q.ub);
        const low=Math.max(mn,lin(L),loop?-Infinity:lin(L)-offset), high=Math.min(mx,lout(L),loop?Infinity:lin(L)-offset+dur);
        if (high-low<1e-3) continue;
        const pa=up?(low<=mn+1e-9?q.pa:when(q,low)):(high>=mx-1e-9?q.pa:when(q,high));
        const pb=up?(high>=mx-1e-9?q.pb:when(q,high)):(low<=mn+1e-9?q.pb:when(q,low));
        if (pb-pa<1e-3) continue;
        const n=Math.max(2,Math.ceil((pb-pa)*200)+1), gain=new Float32Array(n), rate=new Float32Array(n), h=Math.min(.004,(pb-pa)/4);
        for (let k=0;k<n;k++) { const at=pa+(pb-pa)*k/(n-1), tc=Math.max(pa+h,Math.min(pb-h,at));
          rate[k]=Math.max(.0001,Math.abs(U(tc+h)-U(tc-h))/(2*h)); gain[k]=Math.max(0,(state(L,at).vol??100)/100); }
        segments.push({a:pa,b:pb,gain,rate,reverse:!up,u0:(up?low:high)-lin(L)+offset,loop});
      }
      return {a,b,segments,buf:segments.length?soundOf(pg):Promise.resolve(null)};
    }
    const a = Math.max(lin(L), t0), b = Math.min(lout(L), t1), n = Math.max(2, Math.ceil(Math.max(0, b - a) * 200) + 1), gain = new Float32Array(n);
    for (let k = 0; k < n; k++) { const at = a + (b - a) * k / (n - 1); gain[k] = Math.max(0, (state(L, at).vol ?? 100) / 100); }
    return { L, a, b, gain, u0: a - lin(L) + (+L.p.pageIn || 0), loop: L.p.pageLoop === 'loop', buf: b - a > 1e-3 ? soundOf(pg) : Promise.resolve(null) };
  }
  async function mixPlan(P, pg, epoch = audioCacheEpoch) {
    const current = () => audioCacheEpoch === epoch;
    const SR = 44100, ctx = new OfflineAudioContext(2, Math.max(1, Math.ceil(P.dur * SR)), SR), FX = typeof AudioFX !== 'undefined' ? AudioFX : null; let any = false;
    for (const q of P.clips) {
      if (!current()) return null;
      const raw = await processedSoundOfClip(q.c, current); if (!current()) return null; if (!raw) continue;
      const src = ctx.createBufferSource(), g = ctx.createGain(); src.buffer = FX ? await FX.sourceBuffer(q.T, raw) : raw;
      const dest = FX ? await FX.input(ctx, q.T, false, q.bus) : ctx.destination;
      if (FX && q.pan) { const pn = FX.balance(ctx); if (q.pan.length > 1) pn.curve(q.pan, q.a, q.b - q.a); else pn.set(q.pan[0]); src.connect(g).connect(pn.in); pn.out.connect(dest); } else src.connect(g).connect(dest);
      g.gain.setValueCurveAtTime(q.curve, q.a, q.b - q.a); src.start(q.a, q.off, q.b - q.a); any = true;
    }
    for (const q of P.vids) {
      if (!current()) return null;
      const raw = await clipSound(q.L.p.asset, q.reverse); if (!current()) return null; if (!raw) continue;
      let buf = FX ? await FX.sourceBuffer(q.L, raw) : raw;
      if (q.kp && FX?.keepPitch) { const S0 = q.kp.S0.map(s => q.reverse ? buf.duration - s : s), V = q.kp.V, n = S0.length, up = S0[n - 1] >= S0[0];
        const speed = s => { let lo = 0, hi = n - 1; if (up ? s <= S0[0] : s >= S0[0]) return V[0]; if (up ? s >= S0[hi] : s <= S0[hi]) return V[hi];
          while (hi - lo > 1) { const m = (lo + hi) >> 1; if ((S0[m] <= s) === up) lo = m; else hi = m; } const f = (s - S0[lo]) / ((S0[hi] - S0[lo]) || 1); return V[lo] + (V[hi] - V[lo]) * f; };
        buf = FX.keepPitch(buf, speed, q.kp.key); }
      const src = ctx.createBufferSource(), g = ctx.createGain(); src.buffer = buf; src.connect(g);
      const dest = FX ? await FX.input(ctx, q.L, false, q.bus) : ctx.destination;
      if (FX && q.pan) { const pn = FX.balance(ctx); g.connect(pn.in); pn.out.connect(dest); if (q.pan.length > 1) pn.curve(q.pan, q.a, q.b - q.a); else pn.set(q.pan[0]); } else g.connect(dest);
      const from = q.reverse ? buf.duration - q.from : q.from;
      if(startMappedAudio(src,g,from,q.a,q.b-q.a,q.gain,q.rate,q.keyed))any=true;
    }
    for (const q of P.timedVids) { if (!current()) return null; if(await renderTimedClip(ctx,q,0,FX,false,current)) any=true; }
    for (const q of P.pages) { if (!current()) return null; if (await place(ctx, q, 0)) any = true; }
    return current() && any ? ctx.startRendering() : null;
  }
  // a page layer's mix into ctx (whose time 0 is t0), looping or once
  const mirroredMix = new WeakMap();
  function reversedMix(buf) {
    let out=mirroredMix.get(buf); if (out) return out;
    out=new AudioBuffer({length:buf.length,numberOfChannels:buf.numberOfChannels,sampleRate:buf.sampleRate});
    for(let c=0;c<buf.numberOfChannels;c++) { const src=buf.getChannelData(c), dst=out.getChannelData(c); for(let i=0;i<src.length;i++) dst[i]=src[src.length-1-i]; }
    mirroredMix.set(buf,out); return out;
  }
  async function place(ctx, q, t0) {
    if (q.b - q.a < 1e-3) return false; const buf = await q.buf; if (!buf) return false;
    if (q.segments) {
      let any=false;
      for (const part of q.segments) {
        const audio=part.reverse?reversedMix(buf):buf, src=ctx.createBufferSource(), g=ctx.createGain();
        let off=part.reverse?buf.duration-part.u0:part.u0;
        if (part.loop) off=((off%buf.duration)+buf.duration)%buf.duration;
        else off=Math.min(buf.duration-1/buf.sampleRate,Math.max(0,off));
        src.buffer=audio; src.loop=part.loop; src.connect(g).connect(ctx.destination);
        src.playbackRate.setValueCurveAtTime(part.rate,part.a-t0,part.b-part.a);
        g.gain.setValueCurveAtTime(part.gain,part.a-t0,part.b-part.a);
        src.start(part.a-t0,off);src.stop(part.b-t0);any=true;
      }
      return any;
    }
    let b = q.b, off = q.u0;
    if (q.loop) off = ((off % buf.duration) + buf.duration) % buf.duration;
    else { if (off >= buf.duration) return false; b = Math.min(b, q.a + buf.duration - Math.max(0, off)); }
    const src = ctx.createBufferSource(), g = ctx.createGain(); src.buffer = buf; src.loop = q.loop; src.connect(g).connect(ctx.destination);
    g.gain.setValueCurveAtTime(q.gain, q.a - t0, Math.max(1e-3, q.b - q.a));
    // starting before the page does (a negative start point) waits for it
    const start = q.a - t0 + Math.max(0, -off); src.start(start, Math.max(0, off)); src.stop(b - t0); return true;
  }
  // the export's mix: every page layer on the open page from t0 to t1
  async function mixInto(ctx, t0, t1) {
    let any = false;
    for (const L of S.layers) { if (L.type !== 'page' || L.hidden || L.p.mute) continue; const pg = pageOf(L); if (!pg) continue;
      if (await place(ctx, placement(L, pg, t0, t1), t0)) any = true; }
    return any;
  }
  // the editor's preview: each page layer's mix as a sound file, played in step with the playhead
  const EL = new Map(), URLS = new Map(), PENDING = new Map();
  function syncSound(on, force) {
    const live = new Set(), keys = new Set();
    for (const L of S.layers) {
      if (L.type !== 'page') continue; const pg = pageOf(L); if (!pg) continue; live.add(L.id);
      const key = soundKey(pg); keys.add(key); let url = URLS.get(key), el = EL.get(L.id);
      if (!url && el) { el.pause(); el.muted = true; if (el._src) { el.removeAttribute('src'); el.load(); el._src = ''; } }
      if (url === undefined) {
        const epoch = audioCacheEpoch, token = {}; URLS.set(key, null); PENDING.set(key, token);
        soundOf(pg).then(buf => {
          if (audioCacheEpoch !== epoch || PENDING.get(key) !== token) return;
          PENDING.delete(key); URLS.set(key, buf ? URL.createObjectURL(wavBlob(buf)) : ''); if (playing) syncAudio(true);
        }); continue;
      }
      if (!url) continue;
      if (!el) { el = new Audio(); el.preload = 'auto'; EL.set(L.id, el); }
      if (el._src !== url) { el.src = url; el._src = url; }
      el.muted = !!L.p.mute || L.hidden || hushAll || (soundSolo() && !L.solo); el.volume = Math.max(0, Math.min(1, (state(L, time).vol ?? 100) / 100));
      const u = localTime(L, time, pg), raw=sourceTime(L,time), rate=placedRate(L,time), G=groupOf(L);
      const inside = visibleAt(L,time) && (!G || visibleAt(G,time)) && u != null && (L.p.pageLoop !== 'hold' || raw >= 0 && raw < (pg.data.dur || 5));
      if (!on || !inside || rate < .0625 || rate > 16) { if (!el.paused) el.pause(); continue; }
      el.preservesPitch=false; el.playbackRate=rate;
      if (force || Math.abs(el.currentTime - u) > .08) { try { el.currentTime = u; } catch {} }
      if (el.paused) el.play().catch(() => {});
    }
    for (const [id, el] of EL) if (!live.has(id)) { el.pause(); el.removeAttribute('src'); el.load(); el._src = ''; EL.delete(id); }
    // WAVs are only a playback transport for currently placed mixes. Retain
    // reusable PCM in the bounded MIX cache, not obsolete browser object URLs.
    for (const [key, url] of URLS) if (!keys.has(key)) { if (url) URL.revokeObjectURL(url); URLS.delete(key); PENDING.delete(key); }
  }

  function clearAudio() {
    for (const el of EL.values()) { el.pause(); el.muted = true; el.removeAttribute('src'); el.load(); }
    EL.clear(); MIX.clear(); PENDING.clear(); clearAudioPreviewURLs(URLS);
  }

  // ----- placing a page -----
  function place_(q, at = time) {
    const s = String(q ?? '').trim(), pg = Pages.list().find(p => p.id === s) || Pages.list().find(p => p.name === s) || Pages.list().find(p => p.name.toLowerCase() === s.toLowerCase());
    if (!pg) throw new Error(`No page ${JSON.stringify(q)}. Pages: ${Pages.list().map(p => p.name).join(', ')}`);
    validatePlacement(pg.id);
    if (!pg.data) throw new Error('A page cannot be placed inside itself.');
    const W = pg.data.w || 1080, H = pg.data.h || 1080, k = Math.min(S.w / W, S.h / H);
    const L = makeLayer('page', { pageId: pg.id, x: S.w / 2, y: S.h / 2, w: Math.round(W * k), h: Math.round(H * k), radius: 0, strokeWidth: 0, fill: '#6a7bd8' }, pg.name);
    const start = Math.max(0, Math.min(S.dur - 1 / FPS, at)); L.in = start; L.out = Math.min(S.dur, start + (pg.data.dur || 5));
    setSelection([L.id]); refresh(true); return L;
  }
  const addCmd = (group, label, keys, run_) => { const c = { group, label, keys: keys ? keys.split('|') : [], run: run_ }; COMMANDS.push(c); for (const k of c.keys) BINDINGS.set(k, c); };
  addCmd('File', 'Place another page in this one', '', () => {
    const others = Pages.list().filter(p => canPlace(p.id));
    if (!others.length) return status('No other sequence can be placed here without a cycle.');
    UI.menu(document.getElementById('pagebtn') || document.body, others.map(p => ({ value: p.id, label: `Place ${p.name} here` })), null, v => { try { const L = place_(v); status(`${L.name} is placed at the playhead`); } catch (e) { status(e.message); } });
  });
  Object.assign(LIVE.ops, {
    place_page: async a => {
      const L = place_(a.page, a.at ?? time);
      for (const [k, list] of [['loop', FRAME_CHOICES.pageLoop], ['background', FRAME_CHOICES.pageBg]]) if (a[k] != null && !list.some(c => c[0] === a[k])) throw new Error(`${k} must be one of ${list.map(c => c[0]).join(', ')}`);
      if (a.loop) L.p.pageLoop = a.loop; if (a.background) L.p.pageBg = a.background; if (a.start_at != null) L.p.pageIn = +a.start_at || 0;
      refresh(true); return { ok: true, message: `placed ${L.name} as layer ${L.id}`, id: L.id, in: L.in, out: L.out };
    },
  });
  return { frame, seek, mixInto, syncSound, soundOf, clearAudio, clearPictures, prunePictures, videoKey, validatePlacement, canPlace, place: place_, localTime, shows, playingNow: () => [...EL].map(([id, el]) => ({ id, paused: el.paused, at: +el.currentTime.toFixed(2), volume: el.volume })) };
})();
