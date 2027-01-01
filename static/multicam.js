// ---------- Multicam: several cameras on one take, lined up by their sound, cut between as it plays ----------
// Sync by sound listens to each clip's own sound and slides it in time until its claps, words and hits line up with
// the first clip's, to the frame. Multicam then shows every angle in a bar with its picture; press 1 to 9 (or click
// an angle) while it plays, or with the playhead parked, to cut to that camera from there on. The cut is made of real
// clips, each carrying on from the frame its camera is at, so trims, roll edits and transitions work on it as on any
// cut; the sound comes from one camera of your choice, the whole way through. Done keeps the cut; Multicam again on
// any of its clips picks the cutting up where it was.
const Multicam = (() => {
  const RATE = 200;   // the sound is compared 200 times a second: 5 ms, well under a frame
  const plainClip = L => L?.type === 'video' && !L.p.reverse && !L.keys.speed?.length && (L.p.speed ?? 100) === 100;
  const byId = id => S.layers.find(l => l.id === id) || null;

  // ----- a clip's sound as where things start: the rise in loudness, RATE times a second -----
  const ENV = new Map();
  async function onsets(asset) {
    if (ENV.has(asset)) return ENV.get(asset);
    const p = (async () => {
      const au = await clipSound(asset); if (!au) throw new Error('no sound');
      const hop = au.sampleRate / RATE, n = Math.floor(au.length / hop), e = new Float32Array(n), out = new Float32Array(n);
      const ch = Array.from({ length: au.numberOfChannels }, (_, c) => au.getChannelData(c));
      for (let i = 0; i < n; i++) { let s = 0; const a = Math.floor(i * hop), b = Math.min(au.length, Math.floor((i + 1) * hop));
        for (let j = a; j < b; j++) { let v = 0; for (const c of ch) v += c[j]; s += v * v; } e[i] = Math.log10(s / Math.max(1, b - a) / ch.length + 1e-9); }
      for (let i = 1; i < n; i++) out[i] = Math.max(0, e[i] - e[i - 1]);
      let m = 0; for (const v of out) m += v; m /= n || 1; let sd = 0; for (const v of out) sd += (v - m) ** 2; sd = Math.sqrt(sd / (n || 1)) || 1;
      for (let i = 0; i < n; i++) out[i] = (out[i] - m) / sd;
      return out;
    })();
    ENV.set(asset, p); p.catch(() => ENV.delete(asset)); return p;
  }
  // ----- cross-correlation by FFT: the shift that lines B up with A -----
  function fft(re, im, inv) {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
    for (let len = 2; len <= n; len <<= 1) {
      const a = (inv ? 2 : -2) * Math.PI / len, wr = Math.cos(a), wi = Math.sin(a);
      for (let i = 0; i < n; i += len) { let cr = 1, ci = 0;
        for (let k = 0; k < len / 2; k++) {
          const ur = re[i + k], ui = im[i + k], xr = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci, xi = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr;
          re[i + k] = ur + xr; im[i + k] = ui + xi; re[i + k + len / 2] = ur - xr; im[i + k + len / 2] = ui - xi;
          const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
        } }
    }
    if (inv) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
  }
  // B's sample n is A's sample n + lag; with how sure it is: the best match against the next best away from it
  function lineUp(A, B) {
    let N = 1; while (N < A.length + B.length) N <<= 1;
    const ar = new Float64Array(N), ai = new Float64Array(N), br = new Float64Array(N), bi = new Float64Array(N);
    ar.set(A); br.set(B); fft(ar, ai); fft(br, bi);
    for (let i = 0; i < N; i++) { const r = ar[i] * br[i] + ai[i] * bi[i], m = ai[i] * br[i] - ar[i] * bi[i]; ar[i] = r; ai[i] = m; }
    fft(ar, ai, true);
    let best = -Infinity, at = 0;
    const lagOf = k => k < N / 2 ? k : k - N, ok = k => { const l = lagOf(k); return l > -B.length && l < A.length; };
    for (let k = 0; k < N; k++) if (ok(k) && ar[k] > best) { best = ar[k]; at = k; }
    let next = -Infinity; const away = RATE * .25;
    for (let k = 0; k < N; k++) if (ok(k) && Math.abs(lagOf(k) - lagOf(at)) > away && ar[k] > next) next = ar[k];
    return { lag: lagOf(at), sure: next > 0 ? best / next : best > 0 ? 9 : 0 };
  }
  // slide the clips in time so their sound lines up with the first one's; heads that would go before 0 are trimmed
  async function sync(Ls) {
    Ls = Ls.filter(Boolean); if (Ls.length < 2) throw new Error('Select two or more video clips of the same moment');
    const bad = Ls.find(L => !plainClip(L)); if (bad) throw new Error(`${bad.name} has a speed change or plays backwards: set it back to 100% to sync it`);
    const R = Ls[0], eR = await onsets(R.p.asset), out = [];
    for (const L of Ls.slice(1)) {
      let e; try { e = await onsets(L.p.asset); } catch { throw new Error(`${L.name} has no sound to sync by`); }
      const { lag, sure } = lineUp(eR, e), len = lout(L) - lin(L);
      let start = lin(R) - (R.p.vin || 0) + (L.p.vin || 0) + lag / RATE, vin = L.p.vin || 0;
      if (start < 0) { vin -= start; start = 0; }
      const t0 = Math.round(start * 1000) / 1000, t1 = t0 + Math.max(1 / FPS, len - (vin - (L.p.vin || 0)));
      if (t1 > S.dur) S.dur = Math.ceil(t1 * FPS) / FPS;
      L.p.vin = Math.round(vin * 1000) / 1000; L.in = t0; L.out = Math.round(t1 * 1000) / 1000;
      out.push({ layer: L.name, moved_to: L.in, offset: Math.round(lag / RATE * 1000) / 1000, sure: Math.round(sure * 100) / 100 });
    }
    return out;
  }

  // ----- the cut -----
  let mc = null;   // the session: { id, angles: [layer ids], cuts: [[t, angle index]], sound: index }
  const rec = id => (S.mcams ||= {})[id];
  const anglesOf = M => M.angles.map(byId).filter(Boolean);
  // which camera shows at T
  const angleAt = (M, t) => { let a = 0; for (const [ct, i] of M.cuts) if (ct <= t + 1e-6) a = i; return a; };
  function rebuild(M) {
    const A = anglesOf(M); if (!A.length) return;
    // a clip that is still there after the change keeps its id, so its footage carries on playing without a stutter
    const was = new Map(S.layers.filter(l => l.mcam === M.id).map(l => [`${l.mcamAngle}:${Math.round(lin(l) * 1000)}`, l.id]));
    S.layers = S.layers.filter(l => l.mcam !== M.id);
    const t0 = Math.min(...A.map(lin)), t1 = Math.max(...A.map(lout));
    const pts = [t0, ...M.cuts.map(c => c[0]).filter(t => t > t0 + 1e-6 && t < t1 - 1e-6), t1];
    const top = Math.max(...A.map(l => S.layers.indexOf(l)));
    const made = [];
    for (let k = 0; k < pts.length - 1; k++) {
      const a = pts[k], b = pts[k + 1], i = angleAt(M, a + 1e-4), L = A[i] || A[0];
      const s = Math.max(a, lin(L)), e = Math.min(b, lout(L)); if (e - s < 1 / FPS / 2) continue;
      const c = JSON.parse(JSON.stringify(L)); c.id = was.get(`${i}:${Math.round(s * 1000)}`) ?? uid++; c.mcamAngle = i; c.name = `${L.name} cut ${made.length + 1}`; c.in = s; c.out = e;
      c.p.vin = (L.p.vin || 0) + (s - lin(L)); c.p.mute = true; c.p.opacity = L.mcamWas?.opacity ?? L.p.opacity; delete c.hidden; delete c.mcamWas; c.mcam = M.id;
      made.push(c);
    }
    S.layers.splice(top + 1, 0, ...made);
    // the cameras stay, out of sight: the one the sound comes from plays it, the others are quiet
    A.forEach((L, i) => { L.mcamWas ||= { opacity: L.p.opacity, mute: !!L.p.mute }; L.p.opacity = 0; L.p.mute = i !== M.sound; delete L.hidden; });
  }
  function cut(i, t = time) {
    if (!mc) return; const M = rec(mc); const A = anglesOf(M); if (i < 0 || i >= A.length) return;
    t = Math.round(frame(t) * 1000) / 1000;
    M.cuts = M.cuts.filter(c => Math.abs(c[0] - t) > .5 / FPS); M.cuts.push([t, i]); M.cuts.sort((a, b) => a[0] - b[0]);
    // a cut to the camera already showing is no cut
    let prev = 0; M.cuts = M.cuts.filter(c => { if (c[1] === prev) return false; prev = c[1]; return true; });
    rebuild(M); playing ? render() : refresh(); paintBar(); status(`Cut to ${A[i].name} at ${fmtTime(t)}`);
  }

  // ----- the bar of angles -----
  const stage = document.getElementById('stage');
  document.head.append(Object.assign(document.createElement('style'), { textContent: `
#mcbar{position:absolute;left:16px;right:16px;bottom:16px;z-index:6;display:flex;align-items:center;flex-wrap:wrap;gap:12px;
  padding:10px 14px;background:var(--panel);border:1px solid var(--line-2);border-radius:8px;box-shadow:0 8px 30px rgba(0,0,0,.45)}
#mcbar[hidden]{display:none}
#mcbar .angles{display:flex;gap:10px;flex-wrap:wrap}
#mcbar .ang{display:flex;flex-direction:column;align-items:flex-start;gap:6px;padding:6px;border:1px solid var(--line-2);border-radius:6px;background:var(--field);color:var(--text);cursor:pointer}
#mcbar .ang.on{border-color:var(--accent);box-shadow:0 0 0 1px var(--accent)}
#mcbar .ang canvas{width:128px;height:72px;border-radius:4px;background:#000;display:block}
#mcbar .ang span{font-size:11px;color:var(--dim)}
#mcbar .ang.on span{color:var(--text)}
#mcbar .grp{display:flex;align-items:center;gap:8px}
#mcbar .lab{color:var(--dim);font-size:11px;white-space:nowrap}
#mcbar select{height:26px;border-radius:5px;border:1px solid var(--line-2);background:var(--field);color:var(--text);padding:0 6px}
#mcbar .end{margin-left:auto}
` }));
  const bar = Object.assign(document.createElement('div'), { id: 'mcbar', hidden: true }); stage.append(bar);
  function barHTML() {
    const M = rec(mc), A = anglesOf(M);
    bar.innerHTML = `<div class="angles">${A.map((L, i) => `<button class="ang" data-ang="${i}" title="Cut to ${esc(L.name)} at the playhead (${i + 1})"><canvas width="256" height="144"></canvas><span>${i + 1} · ${esc(L.name)}</span></button>`).join('')}</div>
      <div class="grp"><span class="lab">Sound from</span><select data-sound>${A.map((L, i) => `<option value="${i}"${i === M.sound ? ' selected' : ''}>${esc(L.name)}</option>`).join('')}</select></div>
      <div class="grp"><button class="tb small" data-mc="sync" title="Line the cameras up again by their sound">Sync by sound</button><button class="tb small" data-mc="clear" title="Take every cut out: the first camera the whole way">Clear cuts</button></div>
      <div class="grp end"><button class="tb small on" data-mc="done">Done</button></div>`;
    paintBar();
  }
  function paintBar() {
    if (!mc || bar.hidden) return; const M = rec(mc); if (!M) return end(true);
    const A = anglesOf(M), on = angleAt(M, time);
    bar.querySelectorAll('[data-ang]').forEach(b => {
      const i = +b.dataset.ang, L = A[i]; b.classList.toggle('on', i === on); if (!L) return;
      const g = b.querySelector('canvas').getContext('2d'), v = visibleAt(L, time) ? videoFrame(L, time) : null;
      g.fillStyle = '#000'; g.fillRect(0, 0, 256, 144);
      if (v && v.readyState >= 2) { const k = Math.min(256 / v.videoWidth, 144 / v.videoHeight), w = v.videoWidth * k, h = v.videoHeight * k; g.drawImage(v, (256 - w) / 2, (144 - h) / 2, w, h); }
    });
  }
  const rendered = render;
  // eslint-disable-next-line no-global-assign
  render = function (...a) { const r = rendered.apply(this, a); if (mc) paintBar(); return r; };
  bar.addEventListener('pointerdown', e => e.stopPropagation());
  bar.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b || !mc) return;
    if (b.dataset.ang != null) return cut(+b.dataset.ang);
    const M = rec(mc);
    if (b.dataset.mc === 'done') return end();
    if (b.dataset.mc === 'clear') { M.cuts = []; rebuild(M); refresh(); return paintBar(); }
    if (b.dataset.mc === 'sync') { try { const r = await sync(anglesOf(M)); rebuild(M); refresh(); status(syncSay(r)); } catch (err) { status(err.message); } }
  });
  bar.addEventListener('change', e => { if (e.target.dataset.sound != null && mc) { const M = rec(mc); M.sound = +e.target.value; rebuild(M); refresh(); } });
  addEventListener('keydown', e => {
    if (!mc || document.querySelector('.modal-wrap, .palette') || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (/^[1-9]$/.test(e.key)) { e.preventDefault(); e.stopImmediatePropagation(); return cut(+e.key - 1); }
    if (e.key === 'Escape' || e.key === 'Enter') { e.preventDefault(); e.stopImmediatePropagation(); return end(); }
  }, true);
  const syncSay = r => r.map(x => `${x.layer} ${x.offset >= 0 ? '+' : ''}${x.offset.toFixed(2)} s${x.sure < 1.3 ? ' (unsure: check it)' : ''}`).join(', ');

  // the cameras of a cut: the selected clips, or the cut a selected clip belongs to
  function sessionFor(Ls) {
    const one = Ls.find(L => L.mcam != null && rec(L.mcam)) || Ls.find(L => Object.values(S.mcams || {}).some(M => M.angles.includes(L.id)));
    if (one) return one.mcam != null ? rec(one.mcam) : Object.values(S.mcams).find(M => M.angles.includes(one.id));
    return null;
  }
  function enter(Ls = selLayers()) {
    let M = sessionFor(Ls);
    if (!M) {
      const vids = Ls.filter(L => L.type === 'video' && L.mcam == null);
      if (vids.length < 2) return status('Select two or more video clips of the same moment, then Multicam');
      if (vids.length > 9) return status('Multicam takes up to 9 cameras');
      const bad = vids.find(L => !plainClip(L)); if (bad) return status(`${bad.name} has a speed change or plays backwards: set it back to 100% first`);
      const id = 'mc' + Date.now().toString(36);
      M = (S.mcams ||= {})[id] = { id, angles: vids.map(L => L.id), cuts: [], sound: 0 };
    }
    if (typeof Pixels !== 'undefined') Pixels.end(true);
    mc = M.id; rebuild(M); refresh(); bar.hidden = false; barHTML();
    status('Multicam: press 1 to 9 or click a camera to cut to it at the playhead, also while it plays. Esc when done');
    return M;
  }
  function end(quiet) {
    if (!mc) return; const M = rec(mc); mc = null; bar.hidden = true;
    if (M) for (const [i, L] of anglesOf(M).entries()) if (i !== M.sound) L.hidden = true;   // out of the way, and not decoded in exports
    refresh(); if (!quiet) status('Multicam done: the cut is clips of their own now');
  }

  COMMANDS.push({ group: 'Edit', label: 'Sync clips by their sound', keys: [], run: async () => {
    try { const r = await sync(selLayers().filter(L => L.type === 'video')); refresh(); status(`Synced: ${syncSay(r)}`); } catch (e) { status(e.message); } } });
  COMMANDS.push({ group: 'Edit', label: 'Multicam: cut between cameras', keys: [], run: () => mc ? end() : enter() });

  const findL = ref => { const L = S.layers.find(l => l.id === +ref) || S.layers.find(l => l.name === String(ref)); if (!L) throw new Error(`No layer ${JSON.stringify(ref)}`); return L; };
  Object.assign(LIVE.ops, {
    sync_clips: async a => { const r = await sync((a.clips || []).map(findL)); refresh(); return { ok: true, message: `Synced: ${syncSay(r)}`, clips: r }; },
    // the cameras, then the cuts: [{ at, camera: index from 0 or a clip's name }]; the sound from one camera
    multicam_cut: async a => {
      const Ls = (a.clips || []).map(findL); if (a.sync) await sync(Ls);
      const M = enter(Ls); if (!M) throw new Error('Give two or more plain video clips (no speed change) of the same moment');
      const A = anglesOf(M), idx = c => { if (typeof c === 'number') return c; const i = A.findIndex(L => L.name === c || String(L.id) === String(c)); if (i < 0) throw new Error(`${c} is not one of the cameras`); return i; };
      if (a.sound != null) M.sound = idx(a.sound);
      if (Array.isArray(a.cuts)) { M.cuts = []; for (const c of a.cuts) { const i = idx(c.camera); if (i < 0 || i >= A.length) throw new Error(`camera ${c.camera} is not one of the ${A.length}`); M.cuts.push([Math.round(frame(beatTime(c.at)) * 1000) / 1000, i]); } M.cuts.sort((x, y) => x[0] - y[0]); }
      rebuild(M); end(true);
      const made = S.layers.filter(l => l.mcam === M.id);
      return { ok: true, message: `Cut ${made.length} clip${made.length === 1 ? '' : 's'} from ${A.length} cameras, sound from ${A[M.sound].name}`, cameras: A.map(L => L.name),
        clips: made.map(L => ({ name: L.name, in: lin(L), out: lout(L), camera_time: Math.round((L.p.vin || 0) * 1000) / 1000 })) };
    },
  });
  return { sync, enter, end, cut, lineUp, get session() { return mc ? rec(mc) : null; } };
})();
