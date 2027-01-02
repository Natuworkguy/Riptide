// ---------- photoreal 3D, rendered natively ----------
// A world whose Render is "Photoreal" is not drawn in this tab, nor by a browser on the server: Riptide's server
// path traces it with Cycles, Blender's renderer, run as a native program (see native/ in the repository). It
// runs on the Mac's own graphics through Metal, or on a PC's card, or on the processor, and fits in a 16 GB
// laptop. This tab still works out what each frame is, without drawing anything: where the camera is and what it
// sees, the sun and sky, and the props and 3D layers (sent as a glTF). The server builds the land, forest, grass
// and sky itself, at full quality, and sends back the picture.
//
// While editing, a quick picture (fewer light samples, smaller) comes back for the frame shown, and the last one
// stays up while the next is made. An export waits for each frame at full quality.
const Native = (() => {
  const T = window.RiptideThree;
  if (!T || typeof World === 'undefined') return null;
  const prev = { draw: World.draw, prepareFrame: World.prepareFrame };
  const M = World.M;
  let server = null;                  // what /api/native/status said
  const views = new Map();            // actual layer object -> active preview (IDs can repeat across projects)
  const finals = new Map();           // actual layer object -> prepared export frame
  let owner = null, touched = null, finalRun = 0;
  let terrainBytes=null; // one immutable dry landscape GLB, only binary native frames
  let skyBytes = null;                 // only the most recently used asset; not one per frame
  const HDR_BYTES = 64 * 1024 * 1024;
  function skyPayload(o) {
    if (!o.hdri) { skyBytes = null; return null; }
    const a = S.assets?.[o.hdri], src = a?.src;
    // Only the already imported project bytes, never a URL or file path.
    if (a?.kind !== 'hdri' || typeof src !== 'string' ||
        !/^data:[^,]*;base64,/i.test(src))
      throw new Error('The selected HDR sky is missing; reimport the .hdr file');
    if (src.length > 4 * Math.ceil(HDR_BYTES / 3) + 256)
      throw new Error('Photoreal HDR sky must be at most 64 MiB');
    if (skyBytes?.src !== src) {
      const pending = fetch(src).then(r => r.arrayBuffer()).then(bytes => {
        if (!bytes.byteLength || bytes.byteLength > HDR_BYTES) throw new Error('Photoreal HDR sky must be at most 64 MiB');
        return bytes;
      });
      // Avoid an unhandled rejection while the scene's GLB is being exported.
      pending.catch(() => { if (skyBytes?.promise === pending) skyBytes = null; });
      skyBytes = { src, promise: pending };
    }
    return skyBytes.promise;
  }
  const keyOf = (L, o, t) => `${L.id}|${S.w}x${S.h}|${t}|${World.stateKey(o)}|${World.version}`;
  function discard(L, v) {
    clearTimeout(v.timer); v.controller?.abort();
    v.want = v.img = v.context = null;
    views.delete(L);
  }
  function scope() {
    if (owner === S) return;
    for (const [L, v] of views) discard(L, v);
    finals.clear();skyBytes=null;terrainBytes=null;owner=S; finalRun++;
  }
  // Called once per outer canvas pass, not for pages temporarily nested inside it.
  // Off-screen/deleted worlds cannot retain decoded frames or queued work.
  function beginScene() { scope(); touched = new Set(); }
  function endScene() {
    if (!touched) return;
    for (const [L, v] of views) if (!touched.has(L)) discard(L, v);
    // A preview can paint during export preparation; do not evict a prepared
    // frame merely because the current playhead shows a different time.
    for (const L of finals.keys()) if (!S.layers.includes(L)) finals.delete(L);
    touched = null;
  }
  const active = (L, v) => owner === S && views.get(L) === v;
  // The page layer may have temporarily substituted its timeline while drawing.
  // Stage synchronously with that page's dimensions and layers, then immediately restore
  // the editor before waiting for the GLB exporter/network.
  function describeIn(context, ...args) {
    if (context.layers === S.layers && context.w === S.w && context.h === S.h) return describe(...args);
    const previous = S; S = context;
    try { return describe(...args); } finally { S = previous; }
  }
  const redraw = () => { if (typeof render === 'function') render(); };

  function askStatus(setup = false) {
    return fetch('/api/native/status' + (setup ? '?setup=1' : '')).then(r => r.json()).catch(() => ({ available: false, why: 'Riptide\'s server is not answering' }))
      .then(s => { const was = server; server = s;
        if (s.setting_up) setTimeout(() => askStatus().then(redraw), 3000);
        else if (was?.setting_up && s.available) { status('The native renderer is ready'); for (const v of views.values()) v.key = ''; redraw(); }
        return s; });
  }

  // ----- what a frame is, for the renderer -----
  async function describe(L, o, t, W, H, quality, binary = false) {
    const hdr = skyPayload(o);  // capture the asset before describeIn restores the page
    const { B, cam } = World.stage(L, o, t);
    const eye = +o.eye || 1.7, pos = cam.position.clone().divideScalar(M); pos.y += eye;
    const dir = new T.Vector3(0, 0, -1).applyQuaternion(cam.quaternion), up = new T.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
    const world = {};
    for (const k of World.FIELDS) if (k !== 'objects' && k !== 'shots') world[k] = o[k];
    if(o.ground==='desert'&&Array.isArray(B.duneCenter))world.duneCenter=B.duneCenter.slice();
    // Editable Shaped land is already the real user-authored terrain in
    // the staged scene. Native must film those exact painted/sculpted
    // meshes, not synthesize a flat fallback floor underneath them. The
    // existing GLB transport works even with older native render workers.
    const shaped=o.ground==='land';
    const terrain=shaped?B.shapedLand:null,surfaceReady=terrain?._surfaceReady;
    if(shaped){if(!terrain)throw new Error('Shaped land is not prepared for the native frame');world.ground='none';world.shapedLand=true;}
    // (a backdrop all round gives its own colour back to what stands in it)
    const cyc = (Array.isArray(o.objects) ? o.objects : []).find(P => P?.type === 'cyc' && !P.hidden); if (cyc) world.backdrop = typeof cyc.color === 'string' ? cyc.color : '#efede8';
    const job = { world, width: W, height: H, quality, t,
      worldTime: World.worldTime ? World.worldTime(L,t) : t,
      worldDuration: World.worldTime ? World.worldTime(L,S.dur) : S.dur,
      camera: { pos: pos.toArray(), dir: dir.toArray(), up: up.toArray(), fov: cam.fov, aspect: W / H,
        focus: (cam.userData.focus || cam.userData.d || 1000) / M, dof: +(cam.userData.dof ?? o.dof) || 0 },
      props: { scale: 1 / M, lift: eye } };
    if(typeof Liquid!=='undefined'&&Liquid.nativePatch){
      const liquid=await Liquid.nativePatch(L,o,World.worldTime?World.worldTime(L,t):t);
      if(liquid)job.liquidPatch=liquid;
    }
    const optical = World.optics(cam,o);
    if (optical) Object.assign(job.camera,{fStop:optical.fStop,sensorHeight:optical.sensorHeight,focus:optical.focus});
    if (quality === 'final' && +o.samples > 0) job.samples = +o.samples;
    const cameraIds=new Set();
    (function walk(parts){for(const P of Array.isArray(parts)?parts:[]){if(P?.type==='camera'&&P.id!=null)cameraIds.add(String(P.id));if(P?.children)walk(P.children);}})(o.objects);
    // Capture page-local duration, timing and camera before awaiting the image.
    if(surfaceReady){await surfaceReady;if(B.shapedLand!==terrain)throw Error('Terrain changed while its surface image was loading');}
    Object.assign(job,await propsGlb(B,eye,binary,shaped,cameraIds));
    if (hdr) {
      const bytes = await hdr;
      job.hdriData = binary ? bytes : b64(new Uint8Array(bytes));
    }
    // a person the lens is focused on is sharp at the eyes, as a photographer would have it
    if (!optical && job.eyes?.length && job.camera.dof) { let best = .45; const f = job.camera.focus, p = new T.Vector3(); for (const e of job.eyes) { const d = p.fromArray(e).sub(pos).dot(dir) - .01; if (Math.abs(d - f) < best) { best = Math.abs(d - f); job.camera.focus = d; job.camera.near = true; } } }
    return job;
  }
  function releaseTerrainTransport(group){
    if(!group||terrainBytes?.group===group)terrainBytes=null;
  }
  function dryTerrainSignature(group){
    let ok=true;const keys=[];group.updateMatrixWorld(true);
    group.traverseVisible(n=>{
      if(n.userData.water||n.userData.nativeBuild||n.isSkinnedMesh||n.isBone||n.morphTargetInfluences?.length){ok=false;return;}
      keys.push(n.uuid,...n.matrixWorld.elements);
      if(!n.isMesh)return;
      const g=n.geometry;keys.push(g.uuid,g.index?.version??0,...Object.entries(g.attributes).map(([name,a])=>name+':'+a.version),n.instanceMatrix?.version??0,n.instanceColor?.version??0);
      for(const m of Array.isArray(n.material)?n.material:[n.material]){
        if(!m||m.isShaderMaterial){ok=false;continue;}
        keys.push(m.uuid,m.version,m.color?.getHex(),m.roughness,m.metalness,m.opacity);
        for(const v of Object.values(m))if(v?.isTexture){if(v.isVideoTexture||v.isRenderTargetTexture){ok=false;continue;}keys.push(v.uuid,v.version,v.source?.version,v.offset.x,v.offset.y,v.repeat.x,v.repeat.y,v.rotation);}
      }
    });return ok?keys.join('|'):null;
  }
  // the props and 3D layers as a glTF: what is only for the editor (camera guides, light beams drawn as cones,
  // dust drawn as points) is left out, as the renderer makes its own light and air
  async function propsGlb(B,eye,binary=false,shaped=false,cameraIds=new Set()) {
    const roots = [shaped?B.shapedLand:null,B.props,...(B.members||[])].filter(Boolean);
    if (!roots.length || !T.GLTFExporter) return {};
    const hidden = [], more = { hair: [], tiles: {}, eyes: [] };
    // made people go as plain meshes, posed as they stand (humansolid.js)
    const back = roots.map(r => typeof Human !== 'undefined' && Human?.solid ? Human.solid(r, null, 90000, more) : null);
    const lights = lightsOf(roots, eye), out = { particles: typeof Particle3D !== 'undefined' ? Particle3D.nativeRows(roots,eye) : [], lights, eyes: more.eyes.map(e => [e.x / M, e.y / M + eye, e.z / M]), tiles: more.tiles, hair: more.hair.map(h => packed(h)) };
    for (const r of roots) r.traverse(n => {
      if (n.visible && (n.userData.guide || n.userData.bulb || n.isLight || n.isPoints || n.material?.isShaderMaterial)) { n.visible = false; hidden.push(n); } });
    // Camera transforms travel in the camera descriptor, never as empty
    // rendered glTF props. Otherwise a camera-only cut reimports unchanged
    // large terrain and every material on every frame. Real geometry attached
    // to a camera, bones and native rebuild markers must remain.
    function meaningful(n){return n.visible&&(n.isMesh||n.isBone||n.userData.nativeBuild||n.children.some(meaningful));}
    B.props?.traverse(n=>{if(n.visible&&cameraIds.has(String(n.userData.partId))&&!meaningful(n)){n.visible=false;hidden.push(n);}});
    let count=0;for(const r of roots)r.traverseVisible(n=>{if(n.isMesh)count++;});
    try{
      if(!count)return out;
      const transport=roots.filter(meaningful);
      const group=binary&&shaped&&transport.length===1&&transport[0]===B.shapedLand?B.shapedLand:null;
      const sig=group?dryTerrainSignature(group):null;
      if(sig&&terrainBytes?.group===group&&terrainBytes.sig===sig)return {...out,glb:terrainBytes.bin};
      terrainBytes=null;
      const bin=await (World.mtoonExporter?.()||new T.GLTFExporter()).parseAsync(transport,{binary:true,onlyVisible:true});
      // Bounded one-buffer cache. No retained base64 copy, no water animation,
      // no moving props; live geometry edits and texture versions invalidate it.
      if(sig&&bin.byteLength<=24*1024*1024&&B.shapedLand===group&&dryTerrainSignature(group)===sig)terrainBytes={group,sig,bin};
      return { ...out,glb:binary?bin:b64(new Uint8Array(bin)) };
    } finally { for (const n of hidden) n.visible = true; for (const f of back) f?.(); }
  }
  // the lamps among them, in metres, watts for a lamp shining every way alike (4 pi times what it sends one way):
  // a softbox is as big as its panel, so its light and its highlights are soft
  function lightsOf(roots, eye) {
    const list = [], p = new T.Vector3(), q = new T.Vector3(), up = new T.Vector3();
    for (const r of roots) { r.updateMatrixWorld(true); r.traverseVisible(l => {
      if (!l.isLight || !(l.intensity > 0) || !(l.isSpotLight || l.isPointLight || l.isDirectionalLight)) return;
      l.getWorldPosition(p); const box = l.userData.panel, one = { at: [p.x / M, p.y / M + eye, p.z / M], colour: l.color.toArray(), kind: l.isSpotLight ? 'spot' : l.isPointLight ? 'point' : 'sun' };
      if (l.target) { l.target.updateWorldMatrix(true, false); l.target.getWorldPosition(q); one.dir = q.sub(p).normalize().toArray(); }
      const power = l.isDirectionalLight ? l.intensity : l.intensity * (l.decay === 0 ? 1 : 1 / M / M);
      if (box) { up.set(0, 1, 0).transformDirection(l.matrixWorld); Object.assign(one, { kind: 'panel', size: box.size, shape: box.shape, up: up.toArray() }); }
      list.push({ ...one, power, angle: l.angle, soft: l.penumbra, flat: l.decay === 0, reach: l.distance / M || 0 }); }); }
    return list;
  }
  // strands of hair, small enough to send: each place as a share of the box they are all in
  function packed(h) {
    const P = h.points, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < P.length; i++) { const a = i % 3; if (P[i] < lo[a]) lo[a] = P[i]; if (P[i] > hi[a]) hi[a] = P[i]; }
    const Q = new Uint16Array(P.length); for (let i = 0; i < P.length; i++) { const a = i % 3; Q[i] = Math.round((P[i] - lo[a]) / (hi[a] - lo[a] || 1) * 65535); }
    return { name: h.name, n: h.n, seg: h.seg, wide: h.wide, matrix: h.matrix, lo, hi, points: b64(new Uint8Array(Q.buffer)), colours: b64(new Uint8Array(h.colours.buffer)) };
  }
  function b64(bytes) { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s); }

  async function ask(job, signal) {
    let request;
    const binaryModel = job.glb instanceof ArrayBuffer;
    const binarySky = job.hdriData instanceof ArrayBuffer;
    if(job.liquidPatch&&!server?.liquid_patch)await askStatus();
    if(job.liquidPatch&&!server?.liquid_patch)throw new Error("Update the render server to render simulated liquid in Photoreal");
    if (job.hdriData && !server) await askStatus();
    if (job.hdriData && !server?.binary_hdri)
      throw new Error('Update the render server to use HDR skies in Photoreal');
    if (binaryModel || binarySky) {
      // Keep scene and sky bytes separate from JSON; no large base64 copies.
      const { glb, hdriData, ...descriptor } = job;
      if (server?.binary_glb && (!job.glb || binaryModel) && (!job.hdriData || binarySky) && (!binarySky || server.binary_hdri)) {
        const form = new FormData();
        form.append('job', new Blob([JSON.stringify(descriptor)], { type: 'application/json' }), 'job.json');
        if (binaryModel) form.append('glb', new Blob([glb], { type: 'model/gltf-binary' }), 'scene.glb');
        if (binarySky) form.append('hdri', new Blob([hdriData], { type: 'image/vnd.radiance' }), 'sky.hdr');
        request = { method: 'POST', body: form, signal };
      } else {
        request = { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...descriptor, glb: binaryModel ? b64(new Uint8Array(glb)) : glb,
            hdriData: binarySky ? b64(new Uint8Array(hdriData)) : hdriData }), signal };
      }
    } else request = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(job), signal };
    const r = await fetch('/api/native/frame', request);
    const out = await r.json().catch(() => ({ error: `the server answered ${r.status}` }));
    if (!r.ok || out.error) throw new Error(out.error || `the server answered ${r.status}`);
    const img = new Image(); img.src = out.image; await img.decode();
    return { img, ms: out.ms, device: out.device };
  }

  // ----- the canvas: the last picture up while the next is made -----
  function view(L, o, t) {
    scope(); touched?.add(L);
    let v = views.get(L); if (!v) views.set(L, v = { key: '', img: null, busy: false, want: null, error: '' });
    const key = keyOf(L, o, t);
    // A paint during an in-flight request need not queue a second copy of that frame.
    if (v.inflight === key || (!v.busy && v.key === key && !v.want?.good)) {
      if (v.want?.key !== key) { v.want = null; v.context = null; }
    }
    else if (v.want?.key !== key && (v.key !== key || v.busy)) {
      v.want = { key, L, o: JSON.parse(JSON.stringify(o)), t };
      v.context = { ...S }; clearTimeout(v.timer);
      v.timer = setTimeout(() => pump(L, v), 220);
    }
    return v;
  }
  async function pump(L, v) {
    if (!active(L, v) || v.busy || !v.want) return;
    // Reserve before the status request too: multiple timers cannot start the same job.
    const w = v.want, context = v.context; v.want = null; v.context = null;
    v.busy = true; v.inflight = w.key;
    const good = !!w.good, side = good ? 1280 : 640;
    const k = Math.min(1, side / Math.max(context.w, context.h)), W = Math.max(16, Math.round(context.w * k)), H = Math.max(16, Math.round(context.h * k));
    try {
      if (!server) await askStatus();
      if (!active(L, v)) return;
      if (!server.available) {
        if (!server.setting_up) await askStatus(true);
        // A subsequent status refresh will redraw the placeholder or start a new frame.
        if (!active(L, v)) return;
        if (!server.available) { v.key = w.key; return; }
      }
      const job = await describeIn(context, w.L, w.o, w.t, W, H, good ? 'good' : 'draft', true);
      if (!active(L, v)) return;
      const controller = new AbortController(); v.controller = controller;
      const out = await ask(job, controller.signal);
      if (!active(L, v)) return;
      v.img = out.img; v.key = w.key; v.good = good;
      v.error = ''; v.ms = out.ms;
    } catch (e) {
      if (active(L, v)) { v.error = e.message; v.key = w.key; }
    } finally {
      v.busy = false; v.inflight = null; v.controller = null;
      if (active(L, v)) {
        redraw();
        if (v.want) pump(L, v);
        else if (!good && !v.error && v.img && v.key === w.key && server?.available) {
          clearTimeout(v.timer);
          v.timer = setTimeout(() => {
            if (active(L, v) && !v.want && !v.busy && v.key === w.key) {
              v.want = { ...w, good: true }; v.context = context; pump(L, v);
            }
          }, 700);
        }
      }
    }
  }
  function placeholder(c, text) {
    c.save(); c.fillStyle = '#14161c'; c.fillRect(0, 0, S.w, S.h); c.fillStyle = 'rgba(255,255,255,.6)';
    c.font = `${Math.round(S.h / 32)}px system-ui, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
    String(text).split('\n').forEach((line, i, all) => c.fillText(line, S.w / 2, S.h / 2 + (i - (all.length - 1) / 2) * S.h / 24));
    c.restore();
  }
  World.draw = (c, L, o, t) => {
    if (o.render !== 'native') return prev.draw(c, L, o, t);
    scope(); touched?.add(L);
    const fin = finals.get(L);
    if (fin && fin.key === keyOf(L, o, t)) { c.drawImage(fin.img, 0, 0, S.w, S.h); World.bars(c, o); return true; }
    const v = view(L, o, t);
    if (v.img) c.drawImage(v.img, 0, 0, S.w, S.h);
    else if (server && !server.available) placeholder(c, server.setting_up ? `${server.step || 'Setting up the native renderer'}…` : `Photoreal cannot render here: ${server.why}`);
    else placeholder(c, v.error ? `Photoreal: ${v.error}` : 'Tracing the light…');
    World.bars(c, o);
    return true;
  };
  // an export: every native world's frame rendered in full first; the rest as before
  World.prepareFrame = async t => {
    scope(); finals.clear(); const run = ++finalRun, project = S, layers = S.layers, width = S.w, height = S.h;
    const check = L => { if (owner !== project || S !== project || S.layers !== layers || S.w !== width || S.h !== height || run !== finalRun || !layers.includes(L)) throw new Error('The page changed while rendering'); };
    const k = typeof exportFrame === 'function' && typeof exportOpts !== 'undefined' ? exportFrame(exportOpts).k || 1 : 1;
    for (const L of S.layers) {
      if (L.type !== 'world' || L.hidden || !visibleAt(L, t)) continue;
      const o = state(L, t); if (o.render !== 'native') continue;
      if (!server?.available) await askStatus(true);
      // the first time: wait while the renderer installs (it says what it is doing), then go on
      for (let i = 0; !server?.available && server?.setting_up && i < 1200; i++) {
        status(`${server.step || 'Setting up the native renderer'}…`);
        await new Promise(r => setTimeout(r, 1500)); await askStatus();
      }
      if (!server?.available) throw new Error(`Photoreal cannot render here: ${server?.why || 'the native renderer is not ready'}`);
      const W = Math.max(16, Math.min(8192, Math.round(S.w * k))), H = Math.max(16, Math.min(8192, Math.round(S.h * k)));
      // what the frame needs loaded (a person's body, a model) is asked for by building it once, and waited for
      check(L); await World.loaded?.(t); check(L);
      const key = keyOf(L, o, t);
      const job = await describe(L, o, t, W, H, 'final', true); check(L);
      const out = await ask(job); check(L);
      finals.set(L, { key, img: out.img });
    }
    return prev.prepareFrame(t);
  };

  return { describe,ask,askStatus,releaseTerrainTransport, get status() { return server; }, beginScene, endScene, views, finals };
})();
