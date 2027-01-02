// Noise over time: a grainy clip (low light, a small camera, high ISO) cleaned by its own neighbouring frames, as a
// colourist's temporal noise reduction does. For each frame, the frames either side (Frames each side, 1 to 3) are
// lined up with it by following where every part of the picture moves, then averaged in where they agree with it, so
// the noise, which changes from frame to frame, falls away while edges and detail stay sharp. Where something moved
// in a way that could not be followed, the frame is left as it was there (Moving parts care says how readily), so
// nothing smears or ghosts. Amount mixes the cleaned frame with the original. Exports and the paused preview show the
// cleaned frames; while playing, the clip's own (making them takes a moment each). Agents use clean_video_noise.
const TimeNR = (() => {
  Object.assign(DEFAULTS, { tnr: 0, tnrSpan: 2, tnrMotion: 50 });
  Object.assign(LABEL, { tnr: 'Noise over time %', tnrSpan: 'Frames each side', tnrMotion: 'Moving parts care %' });
  PROPS.video.push('tnr', 'tnrSpan', 'tnrMotion');
  GROUPS.push(['Noise over time', ['tnr', 'tnrSpan', 'tnrMotion']]);
  window.PROP_SHOW = window.PROP_SHOW || {};
  PROP_SHOW.tnrSpan = PROP_SHOW.tnrMotion = (L, o) => +o.tnr > 0;
  const on = L => L.type === 'video' && +L.p.tnr > 0 && !(L.p.tween && L.p.tween !== 'none');

  // ----- the footage's own frames, read without moving the clip -----
  const readers=derivedFootageReaders(),cache=new Map(),busy=new Set(),FRAMES=new Map(),jobs=new Map();
  const urlOf = id => (!exporting && !fullFrames && typeof Proxies !== 'undefined' && Proxies.url(id)) || VURL[id];
  const sourceKey=id=>{const url=urlOf(id);return url?readers.key(id,url):null;};
  const ready = v => v.readyState >= 2 ? Promise.resolve() : new Promise(r => { const go=()=>{v.removeEventListener('loadeddata',go);clearTimeout(to);r();},to=setTimeout(go,6000);v.addEventListener('loadeddata',go); });
  async function seek(v, t) {
    await ready(v); t = Math.max(0, Math.min(t, (v.duration || t) - .001));
    if (Math.abs(v.currentTime - t) < 1e-4 && v.readyState >= 2) return;
    await new Promise(r => { const done = () => { v.removeEventListener('seeked', done); clearTimeout(to); r(); }, to = setTimeout(done, 3000); v.addEventListener('seeked',done);try{v.currentTime=t;}catch{done();} });
  }
  const span = o => Math.max(1, Math.min(3, Math.round(+o.tnrSpan || 2)));
  const keyOf=(L,i)=>{const key=sourceKey(L.p.asset);return key?`${key}|${i}|${span(L.p)}|${Math.round(+L.p.tnr)}|${Math.round(+(L.p.tnrMotion??50))}`:null;};
  function put(k,v){const old=cache.get(k);if(old!==v)readers.canvasFree(old);cache.set(k,v);while(cache.size>30){const id=cache.keys().next().value;readers.canvasFree(cache.get(id));cache.delete(id);}}
  // which of the footage's frames shows at t, and the grid its frames sit on
  async function at(L,t) { const ct=clipT(L,t),g=await Tween.grid(L.p.asset); return { g, i: Math.floor((ct - g.b) / g.dur + 1e-6) }; }
  const quickAt = (L, t) => { const g = S.assets[L.p.asset]?.tgrid; if (!g) return null; return Math.floor((clipT(L, t) - g.b) / g.dur + 1e-6); };

  // the cleaned frame showing at t, if it is ready (and, while paused, it is set going)
  function frame(L, t) {
    if(!on(L))return null;const i=quickAt(L,t),doc=S,source=sourceKey(L.p.asset);if(!source)return null;if(i==null){if(!playing&&!exporting)Tween.grid(L.p.asset).then(()=>{if(S===doc&&sourceKey(L.p.asset)===source)render();}).catch(()=>{});return null;}
    const k=keyOf(L,i),hit=cache.get(k);if(hit!==undefined)return hit||null;
    if(!playing&&!exporting&&!busy.has(k)){busy.add(k);make(L,t).catch(()=>{}).finally(()=>{busy.delete(k);if(S===doc&&sourceKey(L.p.asset)===source)render();});}
    return null;
  }
  async function prepare(t){const doc=S;for(const L of S.layers){if(S!==doc)return;if(on(L)&&visibleAt(L,t)){const {i}=await at(L,t);if(S!==doc)return;if(!cache.has(keyOf(L,i)))await make(L,t).catch(()=>{});}}}

  // ----- where each part of A has gone to in B: a grid of moves, followed both ways to be sure -----
  function field(A, B) {
    const sw = Math.min(320, A.width), sh = Math.round(sw * A.height / A.width);
    const small = c => { const k = document.createElement('canvas'); k.width = sw; k.height = sh; const g = k.getContext('2d', { willReadFrequently: true }); g.drawImage(c, 0, 0, sw, sh); return Track.grey(g.getImageData(0, 0, sw, sh).data, sw, sh); };
    const PA = Track.pyramid(small(A), 4), PB = Track.pyramid(small(B), 4), S4 = 8, gw = Math.ceil(sw / S4) + 1, gh = Math.ceil(sh / S4) + 1;
    const fx = new Float32Array(gw * gh), fy = new Float32Array(gw * gh), ok = new Uint8Array(gw * gh);
    // how unlike two patches are, on the full-size grey pictures: a move is only taken where it matches better than
    // standing still does (on plain or grainy parts, a follow finds moves that are not there)
    const A0 = PA[0], B0 = PB[0], R = 3, sad = (x, y, dx, dy) => { let s = 0; for (let v = -R; v <= R; v++) for (let u = -R; u <= R; u++) {
      const ax = Math.min(sw - 1, Math.max(0, x + u)), ay = Math.min(sh - 1, Math.max(0, y + v)), bx = Math.min(sw - 1, Math.max(0, Math.round(x + u + dx))), by = Math.min(sh - 1, Math.max(0, Math.round(y + v + dy)));
      s += Math.abs(A0.g[ay * sw + ax] - B0.g[by * sw + bx]); } return s; };
    for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
      const x = Math.min(sw - 1, i * S4), y = Math.min(sh - 1, j * S4), n = j * gw + i, s0 = sad(x, y, 0, 0);
      const q = Track.lk(PA, PB, x, y, 4); if (!q) { if (s0 < 7 * 7 * 6) ok[n] = 1; continue; }
      const b = Track.lk(PB, PA, q[0], q[1], 4); if (!b || Math.hypot(b[0] - x, b[1] - y) > 1) { if (s0 < 7 * 7 * 6) ok[n] = 1; continue; }
      if (sad(x, y, q[0] - x, q[1] - y) < s0 * .85) { fx[n] = q[0] - x; fy[n] = q[1] - y; } ok[n] = 1; }
    // plain patches, where nothing can be followed, take the moves round them
    for (let pass = 0; pass < 80; pass++) { let left = 0;
      for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) { const n = j * gw + i; if (ok[n]) continue; let sx = 0, sy = 0, c = 0;
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= gw || b >= gh) continue; const m = b * gw + a; if (ok[m] === 1) { sx += fx[m]; sy += fy[m]; c++; } }
        if (c) { fx[n] = sx / c; fy[n] = sy / c; ok[n] = 2; } else left++; }
      for (let n = 0; n < ok.length; n++) if (ok[n] === 2) ok[n] = 1; if (!left) break; }
    const med = f => { const o = new Float32Array(f.length), v = new Float32Array(9); for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) { let c = 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const a = Math.min(gw - 1, Math.max(0, i + di)), b = Math.min(gh - 1, Math.max(0, j + dj)); v[c++] = f[b * gw + a]; }
      v.sort(); o[j * gw + i] = v[4]; } return o; };
    return { fx: med(fx), fy: med(fy), gw, gh, k: A.width / sw, S4 };
  }
  // B moved onto A along the moves
  function warp(B, F, W, H) {
    const b = B, out = new Float32Array(W * H * 3), step = F.S4 * F.k, gw = F.gw, X = F.fx, Y = F.fy, K = F.k, W4 = W * 4;
    for (let y = 0; y < H; y++) { const gy = Math.min(F.gh - 1.001, y / step), j = gy | 0, ty = gy - j;
      for (let x = 0; x < W; x++) { const gx = Math.min(gw - 1.001, x / step), i = gx | 0, tx = gx - i, n = j * gw + i;
        const dx = ((X[n] * (1 - tx) + X[n + 1] * tx) * (1 - ty) + (X[n + gw] * (1 - tx) + X[n + gw + 1] * tx) * ty) * K;
        const dy = ((Y[n] * (1 - tx) + Y[n + 1] * tx) * (1 - ty) + (Y[n + gw] * (1 - tx) + Y[n + gw + 1] * tx) * ty) * K;
        let bx = x + dx, by = y + dy; bx = bx < 0 ? 0 : bx > W - 1.001 ? W - 1.001 : bx; by = by < 0 ? 0 : by > H - 1.001 ? H - 1.001 : by;
        const x0 = bx | 0, y0 = by | 0, u = bx - x0, v = by - y0, ib = (y0 * W + x0) * 4, io = (y * W + x) * 3;
        for (let ch = 0; ch < 3; ch++) out[io + ch] = (b[ib + ch] * (1 - u) + b[ib + 4 + ch] * u) * (1 - v) + (b[ib + W4 + ch] * (1 - u) + b[ib + W4 + 4 + ch] * u) * v; } }
    return out;
  }
  // how strong the grain is: the middle of how far each pixel sits from the ones round it, in plain parts
  function noiseOf(c, W, H) {
    const s = []; for (let y = 2; y < H - 2; y += 3) for (let x = 2; x < W - 2; x += 3) { const i = (y * W + x) * 4, L0 = c[i] * .299 + c[i + 1] * .587 + c[i + 2] * .114;
      let m = 0; for (const d of [-4, 4, -W * 4, W * 4]) m += c[i + d] * .299 + c[i + d + 1] * .587 + c[i + d + 2] * .114; s.push(Math.abs(L0 - m / 4)); }
    s.sort((a, b) => a - b); return Math.max(1, (s[s.length >> 1] || 1) * 1.25);
  }
  // a box average, 3 wide, both ways (for how far apart two frames are round each pixel)
  function box3(a, W, H) { const t = new Float32Array(a.length), o = new Float32Array(a.length);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const n = y * W + x; t[n] = (a[n] + a[y * W + Math.max(0, x - 1)] + a[y * W + Math.min(W - 1, x + 1)]) / 3; }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const n = y * W + x; o[n] = (t[n] + t[Math.max(0, y - 1) * W + x] + t[Math.min(H - 1, y + 1) * W + x]) / 3; }
    return o; }

  // ----- one frame cleaned -----
  function make(L,t){const source=sourceKey(L.p.asset);if(!source)return Promise.resolve(null);const i=quickAt(L,t),cached=i==null?null:keyOf(L,i);
    if(cached&&cache.has(cached))return Promise.resolve(cache.get(cached)||null);
    const k=cached||`${source}|t${clipT(L,t).toFixed(4)}|${span(L.p)}|${Math.round(+L.p.tnr)}|${Math.round(+(L.p.tnrMotion??50))}`;
    let job=jobs.get(k);if(!job){job=makeFrame(L,t).finally(()=>{if(jobs.get(k)===job)jobs.delete(k);});jobs.set(k,job);}return job;}
  function prepareLayer(L,t){return on(L)&&visibleAt(L,t)?make(L,t):Promise.resolve();}
  async function makeFrame(L, t) {
    const id=L.p.asset,o=readers.capture(id,urlOf(id));if(!o)return null;const a=o.a,v=o.v,n=span(L.p),amt=Math.max(0,Math.min(1,+L.p.tnr/100)),care=Math.max(0,Math.min(1,(+(L.p.tnrMotion??50))/100));
    const settings=`${n}|${Math.round(+L.p.tnr)}|${Math.round(+(L.p.tnrMotion??50))}`;
    const {g,i}=await at(L,t),k=`${o.key}|${i}|${settings}`;if(!readers.current(o))return null;
    const dur = v.duration || a.dur || 0, W = Math.min(a.w || v.videoWidth, 1920), H = Math.round(W * (a.h || v.videoHeight) / (a.w || v.videoWidth));
    const tOf = j => g.b + (j + .5) * g.dur, okAt = j => tOf(j) >= 0 && tOf(j) < dur - g.dur * .25;
    const grab=async at2=>{const fk=`${o.key}|${W}|${at2.toFixed(4)}`,hit=FRAMES.get(fk);if(hit)return hit;if(!readers.current(o))return null;
      const c=await readers.read(o,async v=>{await seek(v,at2);if(!readers.current(o)||v.readyState<2)return null;const x=document.createElement('canvas');x.width=W;x.height=H;x.getContext('2d',{willReadFrequently:true}).drawImage(v,0,0,W,H);return x;});
      if(!c||!readers.current(o)){readers.canvasFree(c);return null;}FRAMES.set(fk,c);while(FRAMES.size>9)FRAMES.delete(FRAMES.keys().next().value);return c;};
    const Cc=await grab(tOf(i));if(!Cc||!readers.current(o))return null;const C=Cc.getContext('2d').getImageData(0,0,W,H),cd=C.data;
    const sum = new Float32Array(W * H * 3), ws = new Float32Array(W * H).fill(1);
    for (let p = 0, q = 0; p < cd.length; p += 4, q += 3) { sum[q] = cd[p]; sum[q + 1] = cd[p + 1]; sum[q + 2] = cd[p + 2]; }
    for (let d = -n; d <= n; d++) { if (!d || !okAt(i + d)) continue;
      const Nc=await grab(tOf(i+d));if(!Nc||!readers.current(o))return null;const F=field(Cc,Nc),Wp=warp(Nc.getContext('2d').getImageData(0,0,W,H).data,F,W,H);
      // where the lined-up frame agrees with this one (by more than the grain alone would part them), it counts
      // in colour, not brightness alone: a purple thing over red is as bright as the red
      const D = new Float32Array(W * H); for (let p = 0, q = 0, m = 0; m < D.length; p += 4, q += 3, m++) D[m] = (Math.abs(Wp[q] - cd[p]) + Math.abs(Wp[q + 1] - cd[p + 1]) + Math.abs(Wp[q + 2] - cd[p + 2])) / 3;
      const Db = box3(D, W, H);
      // how far apart the two are where only the grain parts them: the middle of it, as most of a picture lines up
      const smp = []; for (let m = 0; m < Db.length; m += 7) smp.push(Db[m]); smp.sort((x, y) => x - y);
      const base = Math.max(.5, smp[smp.length >> 1] || .5), lo = base * (2 - .8 * care), hi = base * (3.5 - 1.5 * care);
      for (let m = 0, q = 0; m < Db.length; m++, q += 3) { const w = Db[m] <= lo ? 1 : Db[m] >= hi ? 0 : 1 - (Db[m] - lo) / (hi - lo); if (w <= 0) continue;
        sum[q] += Wp[q] * w; sum[q + 1] += Wp[q + 1] * w; sum[q + 2] += Wp[q + 2] * w; ws[m] += w; }
    }
    const out = document.createElement('canvas'); out.width = W; out.height = H; const og = out.getContext('2d'), im = og.createImageData(W, H), pixels = im.data;
    for (let m = 0, p = 0, q = 0; m < ws.length; m++, p += 4, q += 3) { for (let ch = 0; ch < 3; ch++) { const avg = sum[q + ch] / ws[m]; pixels[p + ch] = cd[p + ch] + (avg - cd[p + ch]) * amt; } pixels[p + 3] = cd[p + 3]; }
    og.putImageData(im, 0, 0); put(k, out); return out;
  }

  // ----- for an agent -----
  if (typeof LIVE !== 'undefined') Object.assign(LIVE.ops, {
    clean_video_noise: async a => {
      const L = a?.layer != null ? S.layers.find(l => l.id === +a.layer) || S.layers.find(l => l.name === a.layer) : selLayers().find(l => l.type === 'video');
      if (!L) throw new Error(a?.layer != null ? `No layer ${JSON.stringify(a.layer)}` : 'Pick a video clip, or name one');
      if (L.type !== 'video') throw new Error(`"${L.name}" is not a video clip`);
      const amt = a.amount == null ? 70 : +a.amount; if (!(amt >= 0 && amt <= 100)) throw new Error('amount is 0 to 100');
      const f = a.frames == null ? null : Math.round(+a.frames); if (f != null && !(f >= 1 && f <= 3)) throw new Error('frames is 1 to 3');
      const c = a.care == null ? null : +a.care; if (c != null && !(c >= 0 && c <= 100)) throw new Error('care is 0 to 100');
      setProp(L, 'tnr', amt); if (f != null) setProp(L, 'tnrSpan', f); if (c != null) setProp(L, 'tnrMotion', c);
      commit(); refresh();
      return { ok: true, layer: L.id, amount: L.p.tnr, frames_each_side: span(L.p), care: +L.p.tnrMotion, message: amt > 0 ? `${L.name}: noise over time ${amt}%, ${span(L.p)} frames each side` : `${L.name}: noise over time off` };
    },
  });
  function releaseAsset(id){readers.release(id);const pre=JSON.stringify(id)+'|';for(const map of [cache,FRAMES])for(const [k,c] of map)if(k.startsWith(pre)){readers.canvasFree(c);map.delete(k);}for(const k of jobs.keys())if(k.startsWith(pre))jobs.delete(k);}
  function clear(){readers.clear();for(const map of [cache,FRAMES]){for(const c of map.values())readers.canvasFree(c);map.clear();}busy.clear();jobs.clear();}
  return {frame,prepare,prepareLayer,make,field,warp,noiseOf,on,releaseAsset,clear};
})();
