// ---------- Smooth slow motion: frames made between a clip's own frames ----------
// A clip slowed down shows each of its frames for longer, so it steps. Slow motion (under Clip in its panel) makes the
// frames in between instead: Blend frames fades from one frame to the next; Optical flow works out where every part
// of the picture moves between the two frames and puts it part of the way there, so a ball that jumps 30 px from one
// frame to the next passes through the 15 px between. Exports and the paused preview show the made frames; while
// playing, the editor shows the clip's own (making them takes a moment each). The clip's frame rate is read from the
// footage itself, the first time.
const Tween = (() => {
  const cache = new Map(), busy = new Set(), jobs=new Map(), RATES = [12, 15, 23.976, 24, 25, 29.97, 30, 48, 50, 59.94, 60, 100, 120];
  const readers=derivedFootageReaders(), grids=new Map();
  const urlOf = id => (!exporting && !fullFrames && typeof Proxies !== 'undefined' && Proxies.url(id)) || VURL[id];
  const sourceKey=id=>{const url=urlOf(id);return url?readers.key(id,url):null;};
  const ready = v => v.readyState >= 1 ? Promise.resolve() : new Promise(r => { const go=()=>{v.removeEventListener('loadeddata',go);clearTimeout(to);r();},to=setTimeout(go,6000);v.addEventListener('loadeddata',go); });
  async function seek(v, t) {
    await ready(v);
    t = Math.max(0, Math.min(t, (v.duration || t) - .001));
    if (Math.abs(v.currentTime - t) < 1e-4 && v.readyState >= 2) return;
    await new Promise(r => { const done = () => { v.removeEventListener('seeked', done); clearTimeout(to); r(); }, to = setTimeout(done, 3000); v.addEventListener('seeked',done);try{v.currentTime=t;}catch{done();} });
  }
  // a small grey thumbnail, to tell one frame from the next
  const thumb = document.createElement('canvas'); thumb.width = 48; thumb.height = 27; const tg = thumb.getContext('2d', { willReadFrequently: true });
  async function look(o, t) { return readers.read(o,async v=>{await seek(v,t);if(!readers.current(o)||v.readyState<2)return null;tg.drawImage(v,0,0,48,27);return tg.getImageData(0,0,48,27).data;}); }
  const differ = (a, b) => { let d = 0; for (let i = 0; i < a.length; i += 4) d += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]); return d / (a.length / 4) > .6; };
  // the first moment after T where the picture changes (to about a quarter of a millisecond), or null
  async function boundary(o, t, step, limit) {
    const v=o.v,a=await look(o,t);if(!a)return null;let lo=t,hi=null;
    for (let s = t + step; s < Math.min(limit, v.duration - .001); s += step) { const next=await look(o,s);if(!next)return null;if(differ(a,next)){hi=s;break;}lo=s; }
    if (hi == null) return null;
    for (let i = 0; i < 7; i++) { const m = (lo + hi) / 2; const next=await look(o,m);if(!next)return null;if(differ(a,next))hi=m;else lo=m; }
    return hi;
  }
  // the footage's frame rate and where its frames start: { dur, b } (frames start at b + k dur)
  async function grid(id) {
    const a=S.assets[id];if(!a)return {dur:1/30,b:0};if(a.tgrid)return a.tgrid;
    const o=readers.capture(id,urlOf(id));let guess={dur:1/(a.fps||30),b:0};if(!o)return guess;
    if(grids.has(o.key))return grids.get(o.key);
    const task=(async()=>{let g=guess;const v=o.v;
      try{const t0=Math.min(Math.max(0,(v.duration||a.dur)/3),2),b1=await boundary(o,t0,1/60,t0+.6),b2=b1!=null?await boundary(o,b1+1e-3,1/60,b1+.6):null;
        if(b1!=null&&b2!=null&&b2>b1){let d=b2-b1;const near=RATES.find(r=>Math.abs(1/r-d)/d<.01);if(near)d=1/near;g={dur:d,b:b1-Math.floor(b1/d)*d};}
      }catch{}
      if(readers.current(o)){a.tgrid=g;a.fps=Math.round(1000/g.dur)/1000;}return g;})();
    grids.set(o.key,task);try{return await task;}finally{if(grids.get(o.key)===task)grids.delete(o.key);}
  }
  const keyOf = (L, t) => {const key=sourceKey(L.p.asset);return key?`${key}|${L.p.tween}|${clipT(L,t).toFixed(4)}`:null;};
  // the made frame for the clip at T, if it is ready (and, while paused, it is set going)
  function frame(L, t) {
    const mode = L.p.tween; if (!mode || mode === 'none' || L.type !== 'video') return null;
    const k=keyOf(L,t);if(!k)return null;const hit=cache.get(k);if(hit!==undefined) return hit || null;
    if(!playing&&!exporting&&!busy.has(k)){const doc=S;busy.add(k);make(L,t).catch(()=>{}).finally(()=>{busy.delete(k);if(S===doc&&keyOf(L,t)===k)render();});}
    return null;
  }
  // make the frames for every slowed clip on screen at T (before an exported frame is drawn)
  async function prepare(t) {
    const doc=S;for(const L of S.layers){if(S!==doc)return;if(L.type==='video'&&L.p.tween&&L.p.tween!=='none'&&visibleAt(L,t)&&!cache.has(keyOf(L,t)))await make(L,t).catch(()=>{});}
  }
  function make(L,t) {
    const k=keyOf(L,t);if(!k)return Promise.resolve(null);if(cache.has(k))return Promise.resolve(cache.get(k)||null);
    let job=jobs.get(k);if(!job){job=makeFrame(L,t).finally(()=>{if(jobs.get(k)===job)jobs.delete(k);});jobs.set(k,job);}return job;
  }
  async function makeFrame(L, t) {
    const id=L.p.asset,o=readers.capture(id,urlOf(id));if(!o)return null;const a=o.a,v=o.v,k=keyOf(L,t),ct=clipT(L,t),mode=L.p.tween,g=await grid(id);
    if(!readers.current(o)||!k)return null;
    const fa=g.b+Math.floor((ct-g.b)/g.dur+1e-6)*g.dur,u=(ct-fa)/g.dur;
    if(u<.02||u>.98||fa+g.dur>(v.duration||a.dur)-g.dur/2){put(cache,k,false,24);return null;}
    const W=Math.min(a.w||v.videoWidth,1920),H=Math.round(W*(a.h||v.videoHeight)/(a.w||v.videoWidth));
    const grab=at=>readers.read(o,async v=>{await seek(v,at);if(!readers.current(o)||v.readyState<2)return null;const c=document.createElement('canvas');c.width=W;c.height=H;c.getContext('2d').drawImage(v,0,0,W,H);return c;});
    const A=await grab(fa+g.dur*.25),B=await grab(fa+g.dur*1.25);
    if(!A||!B||!readers.current(o)){readers.canvasFree(A);readers.canvasFree(B);return null;}
    const out=mode==='flow'?flow(A,B,u):blend(A,B,u);readers.canvasFree(A);readers.canvasFree(B);put(cache,k,out,24);return out;
  }
  function put(map,k,v,max){const old=map.get(k);if(old!==v)readers.canvasFree(old);map.set(k,v);while(map.size>max){const id=map.keys().next().value;readers.canvasFree(map.get(id));map.delete(id);}}
  function blend(A, B, u) {
    const c = document.createElement('canvas'); c.width = A.width; c.height = A.height; const g = c.getContext('2d');
    g.drawImage(A, 0, 0); g.globalAlpha = u; g.drawImage(B, 0, 0); return c;
  }
  // ----- optical flow: where each part of the picture is at the moment between A and B, and where it is going -----
  // points are followed on a grid over smaller copies of the frames, A to B and B to A (a point that does not come
  // back is dropped); each is put where it is at the in-between moment, the moving thing over what it passes
  // (the bigger move wins), the gaps are filled from their neighbours and odd vectors are smoothed away
  // deep (for a smooth cut, where the jump is bigger than one frame's move): one more level and a wider window
  function field(A, B, u, deep = false) {
    const sw = Math.min(480, A.width), sh = Math.round(sw * A.height / A.width), small = c => { const k = document.createElement('canvas'); k.width = sw; k.height = sh; const g = k.getContext('2d', { willReadFrequently: true }); g.drawImage(c, 0, 0, sw, sh); return Track.grey(g.getImageData(0, 0, sw, sh).data, sw, sh); };
    const lv = deep ? 5 : 4, R = deep ? 6 : 4, PA = Track.pyramid(small(A), lv), PB = Track.pyramid(small(B), lv), S4 = 6, gw = Math.ceil(sw / S4) + 1, gh = Math.ceil(sh / S4) + 1;
    const fx = new Float32Array(gw * gh), fy = new Float32Array(gw * gh), mag = new Float32Array(gw * gh).fill(-1), ok = new Uint8Array(gw * gh);
    const drop = (x, y, vx, vy) => { const i = Math.round(x / S4), j = Math.round(y / S4); if (i < 0 || j < 0 || i >= gw || j >= gh) return; const n = j * gw + i, m = vx * vx + vy * vy;
      if (m > mag[n]) { mag[n] = m; fx[n] = vx; fy[n] = vy; ok[n] = 1; } };
    for (const [P, Q, k, sign] of [[PA, PB, u, 1], [PB, PA, 1 - u, -1]])
      for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
        const x = Math.min(sw - 1, i * S4), y = Math.min(sh - 1, j * S4), q = Track.lk(P, Q, x, y, R); if (!q) continue;
        const b = Track.lk(Q, P, q[0], q[1], R); if (!b || Math.hypot(b[0] - x, b[1] - y) > 1) continue;
        const vx = q[0] - x, vy = q[1] - y; drop(x + k * vx, y + k * vy, sign * vx, sign * vy);
      }
    // fill the gaps (plain patches, where nothing can be followed) from what is around them
    for (let pass = 0; pass < 80; pass++) {
      let left = 0;
      for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) { const n = j * gw + i; if (ok[n]) continue;
        let sx = 0, sy = 0, c = 0; for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= gw || b >= gh) continue; const m = b * gw + a; if (ok[m] === 1) { sx += fx[m]; sy += fy[m]; c++; } }
        if (c) { fx[n] = sx / c; fy[n] = sy / c; ok[n] = 2; } else left++; }
      for (let n = 0; n < ok.length; n++) if (ok[n] === 2) ok[n] = 1;
      if (!left) break;
    }
    // a 3 x 3 median keeps edges and drops odd vectors
    const med = f => { const o = new Float32Array(f.length), v = new Float32Array(9); for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) { let c = 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const a = Math.min(gw - 1, Math.max(0, i + di)), b = Math.min(gh - 1, Math.max(0, j + dj)); v[c++] = f[b * gw + a]; }
      v.sort(); o[j * gw + i] = v[4]; } return o; };
    return { fx: med(fx), fy: med(fy), gw, gh, k: A.width / sw, S4 };
  }
  // each pixel of the in-between frame: from A, back along its move, and from B, ahead along it, mixed by how far between
  function flow(A, B, u, deep = false) {
    const F = field(A, B, u, deep), W = A.width, H = A.height, a = A.getContext('2d').getImageData(0, 0, W, H).data, b = B.getContext('2d').getImageData(0, 0, W, H).data;
    const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'), im = g.createImageData(W, H), o = im.data;
    const step = F.S4 * F.k, gw = F.gw, X = F.fx, Y = F.fy, K = F.k, W4 = W * 4;
    for (let y = 0; y < H; y++) {
      const gy = Math.min(F.gh - 1.001, y / step), j = gy | 0, ty = gy - j;
      for (let x = 0; x < W; x++) {
        const gx = Math.min(gw - 1.001, x / step), i = gx | 0, tx = gx - i, n = j * gw + i;
        const dx = ((X[n] * (1 - tx) + X[n + 1] * tx) * (1 - ty) + (X[n + gw] * (1 - tx) + X[n + gw + 1] * tx) * ty) * K;
        const dy = ((Y[n] * (1 - tx) + Y[n + 1] * tx) * (1 - ty) + (Y[n + gw] * (1 - tx) + Y[n + gw + 1] * tx) * ty) * K;
        let ax = x - u * dx, ay = y - u * dy, bx = x + (1 - u) * dx, by = y + (1 - u) * dy;
        ax = ax < 0 ? 0 : ax > W - 1.001 ? W - 1.001 : ax; ay = ay < 0 ? 0 : ay > H - 1.001 ? H - 1.001 : ay;
        bx = bx < 0 ? 0 : bx > W - 1.001 ? W - 1.001 : bx; by = by < 0 ? 0 : by > H - 1.001 ? H - 1.001 : by;
        const ax0 = ax | 0, ay0 = ay | 0, atx = ax - ax0, aty = ay - ay0, ia = (ay0 * W + ax0) * 4;
        const bx0 = bx | 0, by0 = by | 0, btx = bx - bx0, bty = by - by0, ib = (by0 * W + bx0) * 4, io = (y * W + x) * 4;
        for (let ch = 0; ch < 4; ch++) {
          const va = (a[ia + ch] * (1 - atx) + a[ia + 4 + ch] * atx) * (1 - aty) + (a[ia + W4 + ch] * (1 - atx) + a[ia + W4 + 4 + ch] * atx) * aty;
          const vb = (b[ib + ch] * (1 - btx) + b[ib + 4 + ch] * btx) * (1 - bty) + (b[ib + W4 + ch] * (1 - btx) + b[ib + W4 + 4 + ch] * btx) * bty;
          o[io + ch] = va * (1 - u) + vb * u;
        }
      }
    }
    g.putImageData(im, 0, 0); return c;
  }
  // ----- Smooth cut: a jump inside one shot (Remove pauses leaves them) hidden by flowing from one side's frame -----
  // to the other's. On a clip's start (its transition in) the picture flows from the last frame of the clip that ends
  // there to this clip's own frame where the transition ends; on its end (out), from its own frame where the transition
  // starts to the first frame of the clip that starts there. The two ends match the frames either side exactly, so
  // nothing jumps; the picture moves from one to the other while the sound plays on. Made for cuts in one shot: the
  // other clip's frame is taken in this clip's own framing.
  const cuts = new Map(), cutBusy = new Set(), cutJobs=new Map();
  const half = () => .5 / (typeof FPS !== 'undefined' ? FPS : 30);
  function partner(L, out) {
    const at = out ? lout(L) : lin(L);
    return S.layers.filter(o => o !== L && o.type === 'video' && !o.hidden && o.p.asset && S.assets[o.p.asset] && Math.abs((out ? lin(o) : lout(o)) - at) < 3 * half())
      .sort((a, b) => (b.p.asset === L.p.asset) - (a.p.asset === L.p.asset) || Math.abs((out ? lin(a) : lout(a)) - at) - Math.abs((out ? lin(b) : lout(b)) - at))[0] || null;
  }
  // what the smooth cut needs at T: the two clips and source times, and how far between (0 to 1), or null
  function cutAt(L, t) {
    if (L.type !== 'video') return null;
    const tr = typeof transitionAt === 'function' ? transitionAt(L, t) : null; if (!tr || tr.kind !== 'smooth') return null;
    const P = partner(L, tr.out); if (!P) return null;
    const lead = 2 * half(), raw = tr.out ? 1 - tr.p : tr.p, u = raw * raw * (3 - 2 * raw);
    const A = tr.out ? [L, clipT(L, lout(L) - (L.tout.dur || 0))] : [P, clipT(P, Math.max(lin(P), lout(P) - lead))];
    const B = tr.out ? [P, clipT(P, lin(P))] : [L, clipT(L, lin(L) + (L.tin.dur || 0))];
    const ak=sourceKey(A[0].p.asset),bk=sourceKey(B[0].p.asset);if(!ak||!bk)return null;return {A,B,u,ak,bk,key:`${ak}@${A[1].toFixed(4)}>${bk}@${B[1].toFixed(4)}|${u.toFixed(3)}`};
  }
  function makeCut(L,c){if(cuts.has(c.key))return Promise.resolve(cuts.get(c.key));let job=cutJobs.get(c.key);if(!job){job=makeCutFrame(L,c).finally(()=>{if(cutJobs.get(c.key)===job)cutJobs.delete(c.key);});cutJobs.set(c.key,job);}return job;}
  async function makeCutFrame(L,c){
    const a=S.assets[L.p.asset];if(!a)return null;const W=Math.min(a.w||1280,1920),H=Math.round(W*(a.h||720)/(a.w||1280));
    const owner=([X],key)=>{const o=readers.capture(X.p.asset,urlOf(X.p.asset));return o?.key===key?o:null;},oa=owner(c.A,c.ak),ob=owner(c.B,c.bk);if(!oa||!ob)return null;
    const grab=(o,at)=>readers.read(o,async v=>{await seek(v,at);if(!readers.current(o)||v.readyState<2)return null;const k=document.createElement('canvas');k.width=W;k.height=H;k.getContext('2d').drawImage(v,0,0,W,H);return k;});
    const A=await grab(oa,c.A[1]),B=await grab(ob,c.B[1]);if(!A||!B||!readers.current(oa)||!readers.current(ob)){readers.canvasFree(A);readers.canvasFree(B);return null;}
    const out=c.u<.001?A:c.u>.999?B:flow(A,B,c.u,true);if(out!==A)readers.canvasFree(A);if(out!==B)readers.canvasFree(B);put(cuts,c.key,out,64);return out;
  }
  // the smooth cut's frame for L at T, if it is ready (while paused or exporting it is set going)
  function cut(L, t) {
    const c = cutAt(L, t); if (!c) return null;
    const hit = cuts.get(c.key); if (hit) return hit;
    if(!playing&&!exporting&&!cutBusy.has(c.key)){const doc=S;cutBusy.add(c.key);makeCut(L,c).catch(()=>{}).finally(()=>{cutBusy.delete(c.key);if(S===doc&&cutAt(L,t)?.key===c.key)render();});}
    return null;
  }
  async function prepareCuts(t) {
    const doc=S;for(const L of S.layers){if(S!==doc)return;if(L.type!=='video'||!visibleAt(L,t))continue;const c=cutAt(L,t); if (c && !cuts.has(c.key)) await makeCut(L, c).catch(() => {}); }
  }
  async function prepareAll(t) { const doc=S;await prepare(t);if(S===doc)await prepareCuts(t); }
  // Called synchronously while the source sequence is in context, so clip
  // mapping and smooth-cut partners are captured before any decoder awaits.
  function prepareLayer(L,t){const work=[];if(L.type!=='video'||!visibleAt(L,t))return Promise.resolve();
    if(L.p.tween&&L.p.tween!=='none')work.push(make(L,t));const c=cutAt(L,t);if(c)work.push(makeCut(L,c));return Promise.all(work);}
  function releaseAsset(id){readers.release(id);const pre=JSON.stringify(id)+'|';for(const map of [cache,cuts])for(const [k,c] of map)if(k.startsWith(pre)||k.includes('>'+pre)){readers.canvasFree(c);map.delete(k);}for(const map of [grids,jobs,cutJobs])for(const k of map.keys())if(k.startsWith(pre)||k.includes('>'+pre))map.delete(k);}
  function clear(){readers.clear();for(const map of [cache,cuts]){for(const c of map.values())readers.canvasFree(c);map.clear();}grids.clear();jobs.clear();cutJobs.clear();busy.clear();cutBusy.clear();}
  return { frame, prepare: prepareAll, prepareLayer, grid, make, cut, cutAt, partner, releaseAsset, clear };
})();
