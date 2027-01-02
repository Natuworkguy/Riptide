// ---------- Shaped land: a world's ground sculpted and painted by hand ----------
// Pick Shaped land as a world's ground and it starts as rolling hills (or flat ground, mountains, dunes or an island).
// In the scene editor, with no prop picked, the Land tools raise, lower, smooth and flatten it with a soft round
// brush dragged over it, and paint it grass, rock, sand, snow or dirt. Unpainted land colours itself: rock where it
// is steep, snow above the snow line, the world's ground colour elsewhere. A grey picture (a height map) can shape
// it in one go, a water level fills the hollows with a lake or the sea (sandy shores just above it), and Plant grows
// fir trees, leafy trees, bushes or rocks over it as thickly as it is painted, the same every time and never on a
// cliff. Walking in the walk view goes up and down it. Heights are kept in the project, every 5 cm. Agents use
// shape_land.
const Land = (() => {
  const T = window.RiptideThree; if (!T || typeof World === 'undefined') return null;
  const M = World.M, N = 128, Q = .05;              // a grid of N by N squares; heights kept as whole steps of 5 cm
  const STARTS = [['hills', 'Rolling hills'], ['flat', 'Flat ground'], ['mountains', 'Mountains'], ['dunes', 'Dunes'], ['island', 'An island']];
  const MATS = [['grass', 'Grass'], ['rock', 'Rock'], ['sand', 'Sand'], ['snow', 'Snow'], ['dirt', 'Dirt']];
  const COL = { rock: '#6f6a63', sand: '#c9b98a', snow: '#eef2f6', dirt: '#6b5440' };
  const TOOLS = [['raise', 'Raise'], ['lower', 'Lower'], ['smooth', 'Smooth'], ['flatten', 'Flatten'], ['paint', 'Paint'], ['plant', 'Plant']];
  // what grows on it, painted as how thick it grows: square metres each at its thickest, and its sizes
  const PLANTS = [['firs', 'Fir trees', 30], ['leafy', 'Leafy trees', 45], ['bushes', 'Bushes', 10], ['rocks', 'Rocks', 25]];
  const MOST = { firs: 8000, leafy: 6000, bushes: 8000, rocks: 5000 };
  // the ground choice, before None
  { const G = World.CHOICES.ground, at = G.findIndex(([v]) => v === 'none'); if (!G.some(([v]) => v === 'land')) G.splice(at < 0 ? G.length : at, 0, ['land', 'Shaped land']); }

  // ----- the heights: made from a start, or read from the project -----
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), sm = (a, b, x) => { const u = clamp((x - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };
  function noise2(seed) {
    const r = World.rng(seed), P = new Uint8Array(512), p = [...Array(256).keys()];
    for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; } for (let i = 0; i < 512; i++) P[i] = p[i & 255];
    const g = (h, x, y) => { const a = (h & 7) * Math.PI / 4; return Math.cos(a) * x + Math.sin(a) * y; }, f = t => t * t * t * (t * (t * 6 - 15) + 10);
    return (x, y) => { const X = Math.floor(x), Y = Math.floor(y), xf = x - X, yf = y - Y, xi = X & 255, yi = Y & 255;
      const aa = P[P[xi] + yi], ab = P[P[xi] + yi + 1], ba = P[P[xi + 1] + yi], bb = P[P[xi + 1] + yi + 1], u = f(xf), v = f(yf);
      const l1 = g(aa, xf, yf) + u * (g(ba, xf - 1, yf) - g(aa, xf, yf)), l2 = g(ab, xf, yf - 1) + u * (g(bb, xf - 1, yf - 1) - g(ab, xf, yf - 1)); return l1 + v * (l2 - l1); };
  }
  function start(kind = 'hills', size = 400, seed = 1, N=128) {
    const H = new Float32Array((N + 1) * (N + 1)), n = noise2(seed), fbm = (x, y, o = 5) => { let s = 0, a = 1, w = 0; for (let i = 0; i < o; i++) { s += a * n(x, y); w += a; x *= 2.03; y *= 2.03; a *= .5; } return s / w; };
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
      const x = (i / N - .5) * size, z = (j / N - .5) * size, r = Math.hypot(x, z) / (size / 2); let h = 0;
      if (kind === 'hills') h = (fbm(x / 140, z / 140) * .5 + .5) * 26 - 8;
      else if (kind === 'mountains') { let s = 0, a = 1, f = 1 / 220; for (let o = 0; o < 6; o++) { s += a * (1 - Math.abs(n(x * f, z * f))); a *= .5; f *= 2.05; } h = Math.pow(s / 1.97, 2.2) * 210 * sm(.08, .5, r) - 4; }
      else if (kind === 'dunes') h = (Math.sin((x * .8 + z * .35) / 9 + n(x / 60, z / 60) * 4) * .5 + .5) * 5 + fbm(x / 90, z / 90, 3) * 3;
      else if (kind === 'island') h = ((fbm(x / 120, z / 120) * .5 + .5) * 30 + 6) * (1 - sm(.35, .85, r)) - 6 * sm(.5, 1, r);
      H[j * (N + 1) + i] = Math.round(h / Q) * Q;
    }
    return H;
  }
  const b64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 4096) s += String.fromCharCode.apply(null, u8.subarray(i, i + 4096)); return btoa(s); };
  const unb64 = s => { const bin = atob(s), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; };
  // Project IDs can repeat on Open/Undo. Own decoded fields by actual live
  // layer identity and source object, never a permanent map of layer IDs.
  const LIVE_=new WeakMap();let dataRevision=0;
  function data(L) {
    const d = L.p.land, sig = d ? d.v + '|' + d.size : 'start';
    let c=LIVE_.get(L);if(c&&c.sig===sig&&c.source===d)return c;
    const n=Number.isInteger(d?.grid)&&d.grid>=128&&d.grid<=512?d.grid:N,size=d?.size||400,K=new Uint8Array((n+1)*(n+1)),A=new Uint8Array(K.length),G={};let H;
    for (const [k] of PLANTS) { G[k] = new Uint8Array(K.length); if (d?.g?.[k]) G[k].set(unb64(d.g[k])); }
    if(d?.h){const raw=unb64(d.h),Type=d.hBits===32?Int32Array:Int16Array;if(raw.byteLength!==K.length*Type.BYTES_PER_ELEMENT)throw Error('Malformed terrain height data');const q=new Type(raw.buffer);H=Float32Array.from(q,v=>v*Q);if(d.k)K.set(unb64(d.k));if(d.a)A.set(unb64(d.a));}
    else H = start(d?.start || 'hills', size, d?.seed || 1,n);
    c={sig,source:d,revision:++dataRevision,size,n,H,K,A,G,snow:d?.snow??0,water:d?.water??null,surface:d?.surface||''};LIVE_.set(L,c);return c;
  }
  // keep the land in the project (one step of undo)
  function save(L, c) {
    // Preserve the existing 0.05 m precision above the old signed 16-bit
    // limit (about 1,638 m). Old small projects remain the compact format.
    const wide=c.H.some(h=>Math.abs(Math.round(h/Q))>32767),Type=wide?Int32Array:Int16Array,limit=wide?2147483647:32767;
    const q=Type.from(c.H,h=>clamp(Math.round(h/Q),-limit,limit));
    const v = ((L.p.land?.v || 0) + 1);
    const g = {}; for (const [k] of PLANTS) if (c.G[k].some(x => x)) g[k] = b64(c.G[k]);
    L.p.land = { ...(L.p.land || {}), size: c.size, h: b64(new Uint8Array(q.buffer)), k: b64(c.K), a: b64(c.A), g, v, snow: c.snow, water: c.water };
    if(wide)L.p.land.hBits=32;else delete L.p.land.hBits;
    if(c.n!==N)L.p.land.grid=c.n;else delete L.p.land.grid;
    if(c.surface)L.p.land.surface=c.surface;else delete L.p.land.surface;
    c.sig=v+'|'+c.size;c.source=L.p.land;
  }
  const at = (c, x, z) => { // the height at a place (metres), between the grid's points
    const N=c.n,R=N+1,u = clamp((x / c.size + .5) * N, 0, N), w = clamp((z / c.size + .5) * N, 0, N), i = Math.min(N - 1, Math.floor(u)), j = Math.min(N - 1, Math.floor(w)), fx = u - i, fz = w - j, H = c.H;
    return (H[j * R + i] * (1 - fx) + H[j * R + i + 1] * fx) * (1 - fz) + (H[(j + 1) * R + i] * (1 - fx) + H[(j + 1) * R + i + 1] * fx) * fz;
  };

  function surfaceAsset(id){
    const a=S.assets?.[id];return a&&(!a.kind||a.kind==='image'||a.kind==='raw')&&typeof a.src==='string'&&/^data:image\/(png|jpeg|webp);base64,/i.test(a.src)&&a.src.length<=20e6&&a.w>0&&a.h>0&&a.w<=4096&&a.h<=4096?a:null;
  }
  let surfaceSerial=0;const surfaceVersions=new WeakMap();
  function surfaceKey(id){const a=surfaceAsset(id);if(!a)return '';let v=surfaceVersions.get(a);if(!v||v.src!==a.src){v={src:a.src,id:++surfaceSerial};surfaceVersions.set(a,v)}return v.id;}
  // One immutable pixel source per actual asset object/version. Cloned
  // per-world samplers share Three's Source (the renderer can share their
  // texture allocation) and are individually disposed by the world cache.
  const surfaceSources=new WeakMap();
  function surfaceTexture(id){
    const a=surfaceAsset(id);if(!a)return null;let record=surfaceSources.get(a);
    if(!record||record.src!==a.src){
      const im=imageFor(id),base=new T.Texture(im);
      base.colorSpace=T.SRGBColorSpace;base.anisotropy=8;base.userData.mimeType=a.src.startsWith('data:image/jpeg')?'image/jpeg':'image/png';
      const validate=()=>{if(!im.naturalWidth||!im.naturalHeight||im.naturalWidth>4096||im.naturalHeight>4096)throw Error('Terrain surface image must be 4096 pixels or smaller');};
      record={src:a.src,base,loaded:false};surfaceSources.set(a,record);
      const done=()=>{validate();record.loaded=true;};
      if(im.complete&&im.naturalWidth){done();record.ready=Promise.resolve();}
      else{World.pending++;record.ready=im.decode().then(done).finally(()=>{World.pending--;});record.ready.catch(()=>{});}
    }
    const tex=record.base.clone();let disposed=false;tex.addEventListener('dispose',()=>{disposed=true});
    let ready=record.ready;
    if(record.loaded)tex.needsUpdate=true;
    else{ready=record.ready.then(()=>{if(!disposed){tex.needsUpdate=true;World.version++;if(typeof SceneEd!=='undefined')SceneEd.redraw();if(typeof render==='function')render();}});ready.catch(()=>{});}
    return {tex,ready};
  }
  function setSurface(L,id){
    if(id&&!surfaceAsset(id))throw Error('Choose an imported PNG, JPEG or WebP image up to 4096 pixels.');
    const c=data(L);c.surface=id||'';save(L,c);commit();refresh();rec();
  }
  function pickSurface(L){
    const project=S,page=S.page,inp=Object.assign(document.createElement('input'),{type:'file',accept:'image/png,image/jpeg,image/webp'});
    inp.onchange=async()=>{const f=inp.files?.[0];if(!f)return;
      try{if(f.size>15e6)throw Error('Surface image is over 15 MB');const src=await readURL(f),im=new Image();im.src=src;await im.decode();
        if(S!==project||S.page!==page||!S.layers.includes(L))return;
        if(im.naturalWidth>4096||im.naturalHeight>4096)throw Error('Surface image must be 4096 pixels or smaller');
        const id='a'+Date.now().toString(36)+Math.random().toString(36).slice(2,6);
        S.assets[id]={name:f.name,src,w:im.naturalWidth,h:im.naturalHeight};im._src=src;IMG[id]=im;setSurface(L,id);
      }catch(e){status(e.message);}};
    inp.click();
  }

  // ----- the mesh: the grid as a surface, coloured by its paint and its own slope and height -----
  function colours(c, geo, o) {
    const nrm=geo.attributes.normal.array,col=geo.attributes.color.array,mask=geo.attributes._land_rock.array, grass = World.lin(o.groundColor || '#4f6b2f'), mats = Object.fromEntries(Object.entries(COL).map(([k, v]) => [k, World.lin(v)]));
    const MAT = [null, grass, mats.rock, mats.sand, mats.snow, mats.dirt], tmp = new T.Color(), rock = mats.rock, snow = mats.snow, sline = +c.snow || 0;
    const photo=!!surfaceAsset(c.surface),wl=c.water,sand=mats.sand,wet=World.lin('#4a4434');
    for (let i = 0; i < c.H.length; i++) {
      const s=1-nrm[i*3+1],h=c.H[i],jit=photo?1:1+((i*2654435761>>>0)%1000/1000-.5)*.1;
      let rw=photo?0:sm(.18,.4,s);
      if(photo)tmp.setRGB(1,1,1);else{tmp.copy(grass).lerp(rock,rw);if(sline>0){const sn=sm(sline-4,sline+6,h)*(1-sm(.45,.7,s));tmp.lerp(snow,sn);rw*=1-sn;}}
      // by the water: a sandy shore a metre or so up from it, and the ground under it dark and wet
      if(wl!=null){const sh=(1-sm(wl+.3,wl+1.4,h))*(1-sm(.3,.55,s))*sm(wl-1.5,wl-.2,h),we=(1-sm(wl-2.5,wl-.1,h))*.75;tmp.lerp(sand,sh);tmp.lerp(wet,we);rw*=(1-sh)*(1-we);}
      const k=c.K[i];if(k&&c.A[i]){const a=c.A[i]/255;tmp.lerp(MAT[k]||grass,a);rw=rw*(1-a)+(k===2?a:0);}mask[i]=rw;
      col[i * 3] = tmp.r * jit; col[i * 3 + 1] = tmp.g * jit; col[i * 3 + 2] = tmp.b * jit;
    }
    geo.attributes.color.needsUpdate = true;geo.attributes._land_rock.needsUpdate=true;
  }
  function surfaceMaterial(map=null){
    const mat=new T.MeshStandardMaterial({vertexColors:true,roughness:.95,metalness:0,map});
    mat.name='Riptide sculpted land surface';mat.userData.riptideLandSurface=true;
    if(!World.rockMicroTexture)return mat;
    // The authored slope/snow/water/paint mask and vertex colours survive
    // glTF. The actual rock scan is shaded at metre scale on each axis,
    // avoiding stretched planar texture on steep slopes.
    mat.onBeforeCompile=sh=>{
      sh.uniforms.landRockTile={value:World.rockMicroTexture()};
      sh.vertexShader='attribute float _land_rock; varying float vLandRock; varying vec3 vLandP,vLandN;\n'+sh.vertexShader
        .replace('#include <beginnormal_vertex>','#include <beginnormal_vertex>\n vLandN=vec3(objectNormal.x,-objectNormal.z,objectNormal.y);')
        .replace('#include <begin_vertex>','#include <begin_vertex>\n vLandP=vec3(position.x,-position.z,position.y)/'+M+'.; vLandRock=_land_rock;');
      sh.fragmentShader='uniform sampler2D landRockTile; varying float vLandRock; varying vec3 vLandP,vLandN;\n'+sh.fragmentShader
        .replace('#include <map_fragment>',`#include <map_fragment>
          vec3 lw=pow(abs(normalize(vLandN)),vec3(4.));lw/=max(dot(lw,vec3(1.)),1e-5);
          vec4 landMicro=texture2D(landRockTile,vLandP.yz/1.5)*lw.x+texture2D(landRockTile,vLandP.xz/1.5)*lw.y+texture2D(landRockTile,vLandP.xy/1.5)*lw.z;
          diffuseColor.rgb*=mix(1.,.45+1.1*landMicro.r,vLandRock);
        `).replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\n roughnessFactor=mix(roughnessFactor,.32+.68*landMicro.g,vLandRock);')
        .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
          float landHeight=landMicro.b*${M.toFixed(1)}*.014;
          vec3 sx=dFdx(-vViewPosition),sy=dFdy(-vViewPosition),r1=cross(sy,normal),r2=cross(normal,sx);
          float det=dot(sx,r1)*faceDirection;
          vec3 grad=sign(det)*(dFdx(landHeight)*r1+dFdy(landHeight)*r2);
          if(vLandRock>1e-5&&abs(det)>1e-12)normal=normalize(abs(det)*normal-grad*vLandRock);
        `);
    };return mat;
  }
  function build(c, o) {
    const N=c.n,R=N+1;
    const geo = new T.PlaneGeometry(c.size * M, c.size * M, N, N); geo.rotateX(-Math.PI / 2);
    const p = geo.attributes.position.array; for (let i = 0; i < c.H.length; i++) p[i * 3 + 1] = c.H[i] * M;
    geo.computeVertexNormals();geo.setAttribute('color',new T.BufferAttribute(new Float32Array(c.H.length*3),3));geo.setAttribute('_land_rock',new T.BufferAttribute(new Float32Array(c.H.length),1));colours(c,geo,o);
    const surface=surfaceTexture(c.surface),mesh=new T.Mesh(geo,surfaceMaterial(surface?.tex||null));
    if(surface)mesh._worldOwnedTextures=[surface.tex];
    mesh.receiveShadow = mesh.castShadow = true; mesh.userData.land = true;
    // past its edges the ground runs on flat to the horizon, just under the lowest of the edge
    let lo = Infinity; for (let i = 0; i <= N; i++) for (const k of [i, N * R + i, i * R, i * R + N]) lo = Math.min(lo, c.H[k]);
    const far = new T.Mesh(new T.PlaneGeometry(c.size * M * 60, c.size * M * 60), new T.MeshStandardMaterial({ color: World.lin(o.groundColor || '#4f6b2f'), roughness: .95, metalness: 0 }));
    far.rotation.x = -Math.PI / 2; far.position.y = (lo - .3) * M; far.receiveShadow = true; far.userData.endless = true; far.name = 'Ground beyond';
    mesh.name = 'Land';
    const g=new T.Group();g.add(mesh,far);g.userData.land=true;if(surface){g._surfaceReady=surface.ready;g._surfaceAsset=c.surface;}
    // the land's height under a place, for dropping props onto it (in the world's own units, as the scene's)
    g.userData.heightAt = (x, z) => at(c, x / M, z / M) * M + g.position.y;
    const pl = plants(c); if (pl) g.add(pl);
    if (c.water != null) g.add(waterMesh(c, o));
    return g;
  }
  // a lake or the sea at the water level: smooth enough to mirror the sky, with small waves running over it
  let ripples = null;
  function rippleMap() {
    if (ripples) return ripples;
    const W = 256, cv = document.createElement('canvas'); cv.width = cv.height = W; const g = cv.getContext('2d'), im = g.createImageData(W, W), hgt = new Float32Array(W * W), r = World.rng(31);
    const waves = Array.from({ length: 14 }, () => ({ fx: Math.round((r() - .5) * 14), fy: Math.round((r() - .5) * 14), ph: r() * 6.28, a: .3 + r() }));
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) { let v = 0; for (const w of waves) v += w.a * Math.sin((w.fx * x + w.fy * y) / W * 6.2832 + w.ph); hgt[y * W + x] = v; }
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
      const dx = hgt[y * W + (x + 1) % W] - hgt[y * W + (x + W - 1) % W], dy = hgt[((y + 1) % W) * W + x] - hgt[((y + W - 1) % W) * W + x], n = Math.hypot(dx, dy, 2), i = (y * W + x) * 4;
      im.data[i] = (-dx / n * .5 + .5) * 255; im.data[i + 1] = (-dy / n * .5 + .5) * 255; im.data[i + 2] = (2 / n * .5 + .5) * 255; im.data[i + 3] = 255; }
    g.putImageData(im, 0, 0); ripples = new T.CanvasTexture(cv); ripples.wrapS = ripples.wrapT = T.RepeatWrapping; return ripples;
  }
  function waterMesh(c, o) {
    const tex = rippleMap().clone(); tex.needsUpdate = true; tex.repeat.set(c.size / 11, c.size / 11);
    const mat = new T.MeshStandardMaterial({ color: World.lin(o.water || '#0b4a46'), roughness: .06, metalness: .1, transparent: true, opacity: .86, normalMap: tex, normalScale: new T.Vector2(.2, .2) });
    const m = new T.Mesh(new T.PlaneGeometry(c.size * M * 6, c.size * M * 6), mat); m.rotation.x = -Math.PI / 2; m.position.y = c.water * M; m.receiveShadow = true; m.userData.water = true; m.name = 'Water';
    // The sampler is unique to this lake; its source image is still shared.
    m._worldOwnedTextures=[tex];
    return m;
  }
  // the plants: scattered over each square as thick as painted, the same every time, none on cliffs (but rocks)
  function plants(c, countOnly = false) {
    if (typeof World.trees !== 'function' || !PLANTS.some(([k]) => c.G[k].some(x => x))) return null;
    const N=c.n,R=N+1,cell = c.size / N, area = cell * cell, spots = { fir: [], broad: [] }, bush = { fir: [], broad: [] }, rocks = [], made = { firs: 0, leafy: 0, bushes: 0, rocks: 0 };
    const slopeAt = (x, z) => { const e = cell * .5, dx = (at(c, x + e, z) - at(c, x - e, z)) / (2 * e), dz = (at(c, x, z + e) - at(c, x, z - e)) / (2 * e); return Math.hypot(dx, dz); };
    PLANTS.forEach(([k, , each], ki) => {
      const G = c.G[k]; if (!G.some(x => x)) return;
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const dens = (G[j * R + i] + G[j * R + i + 1] + G[(j + 1) * R + i] + G[(j + 1) * R + i + 1]) / (4 * 255); if (dens < .01) continue;
        const r = World.rng(((i * 73856093) ^ (j * 19349663) ^ (ki * 83492791)) >>> 0), want = dens * area / each, n = Math.floor(want + r());
        for (let q = 0; q < n && made[k] < MOST[k]; q++) {
          const x = ((i + r()) / N - .5) * c.size, z = ((j + r()) / N - .5) * c.size, sl = slopeAt(x, z);
          if (k !== 'rocks' && sl > .7) continue;
          const y = at(c, x, z) - sl * .4, v = r();
          if (k === 'firs') spots.fir.push([x, y, z, .7 + r() * .7, r() * 6.28, v]);
          else if (k === 'leafy') spots.broad.push([x, y, z, .7 + r() * .6, r() * 6.28, v]);
          else if (k === 'bushes') bush.broad.push([x, y, z, .22 + r() * .18, r() * 6.28, v]);
          else rocks.push([x, y, z, .3 + Math.pow(r(), 3) * 2.2, r() * 6.28, v, (r() * 12) | 0]);
          made[k]++;
        }
      }
    });
    if (countOnly) return { userData: { plants: made } };
    const g = new T.Group(), snowy = c.snow > 0 && spots.fir.some(s => s[1] > c.snow);
    if (spots.fir.length || spots.broad.length) g.add(World.trees(spots, { snow: snowy }));
    if (bush.broad.length) g.add(World.trees(bush, {}));
    if (rocks.length) g.add(World.rocks(rocks, {}));
    g.userData.plants = made; return g;
  }
  function update(mesh, c, o) {  // the same mesh, new heights and colours (while a brush is moving)
    const geo = mesh.geometry, p = geo.attributes.position.array; for (let i = 0; i < c.H.length; i++) p[i * 3 + 1] = c.H[i] * M;
    geo.attributes.position.needsUpdate = true; geo.computeVertexNormals(); colours(c, geo, o); geo.computeBoundingSphere(); geo.computeBoundingBox();
  }
  World.stageHooks.push(({ L, B, o, ground, t }) => {
    const on = o.ground === 'land' && L; const c = on ? data(L) : null;
    const m = World.rebuild(B, 'shapedLand', on ? [L.id,c.revision,c.sig,o.groundColor,c.snow,c.water,o.water,surfaceKey(c.surface)].join('|') : null, () => build(c, o));
    if (m) { m.position.set(0, ground, 0); B.solid = [m]; } else if (B.solid) B.solid = B.solid.filter(x => !x.userData.land);
    const lake = m?.children.find(x => x.userData.water); if (lake) { const wind = Math.max(.3, +o.wind || 2); lake.material.normalMap.offset.set(t * .012 * wind, t * .007 * wind); }
    if (m && brush.live && brush.L === L) { update(m.children[0], c, o); brush.live = false; }
  });
  World.heights = World.heights || {}; World.heights.land = (x, z, o, L) => L ? at(data(L), x, z) : 0;

  // ----- the brush -----
  const brush = { tool: null, size: 24, strength: 50, paint: 'grass', plant: 'firs', L: null, live: false, flat: null, down: false };
  function stroke(c, x, z) {   // one dab of the brush at a place (metres)
    const N=c.n,R=N+1,rad = Math.max(.5, brush.size / 2), cell = c.size / N, r = Math.ceil(rad / cell) + 1, ci = Math.round((x / c.size + .5) * N), cj = Math.round((z / c.size + .5) * N), s = clamp(brush.strength, 1, 100) / 100;
    const H = c.H, old = brush.tool === 'smooth' ? H.slice() : null, rate = s * Math.max(.06, rad * .025);
    for (let j = Math.max(0, cj - r); j <= Math.min(N, cj + r); j++) for (let i = Math.max(0, ci - r); i <= Math.min(N, ci + r); i++) {
      const px = (i / N - .5) * c.size, pz = (j / N - .5) * c.size, d = Math.hypot(px - x, pz - z) / rad; if (d >= 1) continue;
      const w = (1 - d * d) * (1 - d * d), k = j * R + i;
      if (brush.tool === 'raise') H[k] += w * rate;
      else if (brush.tool === 'lower') H[k] -= w * rate;
      else if (brush.tool === 'flatten') H[k] += (brush.flat - H[k]) * w * s * .5;
      else if (brush.tool === 'smooth') { let t = 0, n = 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const ii = i + a, jj = j + b; if (ii < 0 || jj < 0 || ii > N || jj > N) continue; t += old[jj * R + ii]; n++; } H[k] += (t / n - H[k]) * w * s; }
      else if (brush.tool === 'plant') {
        const amt = Math.round(w * s * 255);
        if (brush.plant === 'none') for (const [pk] of PLANTS) c.G[pk][k] = Math.round(c.G[pk][k] * (1 - w * s));
        else if (c.G[brush.plant]) c.G[brush.plant][k] = Math.min(255, Math.max(c.G[brush.plant][k], amt));
      }
      else if (brush.tool === 'paint') {
        const kind = MATS.findIndex(([v]) => v === brush.paint) + 1, amt = Math.round(w * s * 255);
        if (brush.paint === 'auto') c.A[k] = Math.round(c.A[k] * (1 - w * s));
        else if (c.K[k] === kind) c.A[k] = Math.max(c.A[k], amt); else if (amt >= c.A[k] * .6) { c.K[k] = kind; c.A[k] = Math.max(amt, Math.round(c.A[k] * .5)); }
      }
    }
  }
  const ed = () => SceneEd.api, L0 = () => SceneEd.layer, rec = () => { if (SceneEd.open_) SceneEd.record(); };
  function landHit(e) {
    const { cam, canvas, B } = ed(); const g = B?.shapedLand, m = g?.children[0]; if (!cam || !m) return null;
    const r = canvas.getBoundingClientRect(), ray = new T.Raycaster(); ray.setFromCamera(new T.Vector2((e.clientX - r.left) / r.width * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), cam);
    const h = ray.intersectObject(m, false)[0]; return h ? { x: h.point.x / M, z: h.point.z / M, y: (h.point.y - g.position.y) / M } : null;
  }
  const usable = () => { const L = L0(); return !!L && state(L, SceneEd.time ?? time).ground === 'land'; };
  SceneEd.extras.push({
    ownsGizmo: () => !!brush.tool && usable(),
    pointer(type, e) {
      if (!brush.tool || !usable() || e.button > 0 || e.altKey) return false;
      const L = L0(), c = data(L);
      if (type === 'down') { const h = landHit(e); if (!h) return false; ed().gizmo.detach(); try { ed().canvas.setPointerCapture(e.pointerId); } catch (err) { /* a pointer the page made itself */ } brush.down = true; brush.L = L; brush.flat = h.y; stroke(c, h.x, h.z); brush.live = true; SceneEd.redraw(); return true; }
      if (type === 'move' && brush.down) { const h = landHit(e); if (h) { stroke(c, h.x, h.z); brush.live = true; SceneEd.redraw(); } return true; }
      if (type === 'up' && brush.down) { brush.down = false; save(L, c); commit(); rec(); return true; }
      return false;
    },
    key(e) {
      if (!brush.tool || e.metaKey || e.ctrlKey) return false; const k = e.key.toLowerCase();
      if (k === 'escape') { brush.tool = null; SceneEd.refreshUI(); return true; }
      if (k === '[' || k === ']') { brush.size = clamp(brush.size * (k === ']' ? 1.2 : 1 / 1.2), 1, 400); SceneEd.refreshUI(); return true; }
      return false;
    },
    worldInspector(L) {
      if (state(L, SceneEd.time ?? time).ground !== 'land') return '';
      const c = data(L), d = L.p.land || {}, b = (v, t) => `<button class="tb small${brush.tool === v ? ' on' : ''}" data-land="${v}">${t}</button>`;
      let h = `<div class="hd">Land</div><div class="acts">${TOOLS.map(([v, t]) => b(v, t)).join('')}</div>`;
      if (brush.tool) h += `<label class="f"><span>Brush m</span><input type="number" min="1" max="400" step="1" data-landk="size" value="${Math.round(brush.size)}"></label>
        <label class="f"><span>Strength %</span><input type="number" min="1" max="100" step="1" data-landk="strength" value="${brush.strength}"></label>
        ${brush.tool === 'plant' ? `<label class="f"><span>Plant</span><select data-landk="plant">${[...PLANTS.map(([v, t]) => [v, t]), ['none', 'Clear what grows']].map(([v, t]) => `<option value="${v}"${brush.plant === v ? ' selected' : ''}>${t}</option>`).join('')}</select></label><p class="note">They grow where you let go, thicker with each stroke, never on cliffs (but rocks).</p>` : ''}
        ${brush.tool === 'paint' ? `<label class="f"><span>Paint</span><select data-landk="paint">${[...MATS, ['auto', 'Back to its own colour']].map(([v, t]) => `<option value="${v}"${brush.paint === v ? ' selected' : ''}>${t}</option>`).join('')}</select></label>` : ''}
        <p class="note">Drag on the land; Alt-drag to look round; [ and ] size; Esc to stop.</p>`;
      h += `<label class="f"><span>Water m</span><input type="number" step=".5" data-landk="water" value="${c.water ?? ''}" placeholder="none" title="A lake or the sea at this height; empty for none"></label>
        <label class="f"><span>Snow line m</span><input type="number" min="0" step="5" data-landk="snow" value="${c.snow || 0}" title="0: no snow"></label>
        <label class="f"><span>Start again</span><select data-landk="start">${STARTS.map(([v, t]) => `<option value="${v}"${(d.start || 'hills') === v ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
        <label class="f"><span>Across m</span><input type="number" min="20" max="12000" step="10" data-landk="across" value="${c.size}"></label>
        <label class="f"><span>Surface image</span><select data-landk="surface" title="An imported image replaces the automatic terrain color; brush paint tints it"><option value="">Automatic color</option>${Object.entries(S.assets||{}).filter(([id])=>surfaceAsset(id)).map(([id,a])=>`<option value="${esc(id)}"${c.surface===id?' selected':''}>${esc(a.name||id)}</option>`).join('')}</select></label>
        <div class="acts"><button class="tb small" data-land="surfaceimage">Import surface image…</button></div>
        <div class="acts"><button class="tb small" data-land="restart">Start again</button><button class="tb small" data-land="heightmap">From a height map…</button><button class="tb small" data-land="saveheights">Save the heights</button></div>`;
      return h;
    },
    click(btn) {
      const a = btn.dataset.land, L = L0(); if (!a || !L) return false;
      if (TOOLS.some(([v]) => v === a)) { brush.tool = brush.tool === a ? null : a; if (brush.tool) ed().gizmo.detach(); }
      else if (a === 'restart') { const d = L.p.land || {}; remake(L, d.start || 'hills', d.size || 400); }
      else if(a==='surfaceimage'){pickSurface(L);return true;}
      else if (a === 'heightmap') { pickMap(L); return true; }
      else if (a === 'saveheights') { saveHeights(L); return true; }
      SceneEd.refreshUI(); return true;
    },
    worldInput(i) {
      const k = i.dataset.landk, L = L0(); if (!k || !L) return false;
      if (k === 'size' || k === 'strength') brush[k] = clamp(+i.value || brush[k], 1, k === 'size' ? 400 : 100);
      else if (k === 'paint') brush.paint = i.value;
      else if (k === 'plant') brush.plant = i.value;
      else if (k === 'snow') { const c = data(L); c.snow = Math.max(0, +i.value || 0); save(L, c); commit(); }
      else if (k === 'water') { const c = data(L); c.water = String(i.value).trim() === '' ? null : +i.value; save(L, c); commit(); }
      else if(k==='surface'){try{setSurface(L,i.value)}catch(e){status(e.message)};}
      else if (k === 'start') { L.p.land = { ...(L.p.land || {}), start: i.value }; }
      else if (k === 'across') { const c = data(L); c.size = clamp(+i.value || 400, 20, 12000); save(L, c); commit(); }
      return true;
    },
  });
  function resizeGrid(c,n){
    if(c.n===n)return;
    const old=c.n,r=old+1,R=n+1;
    for(const [k] of PLANTS){const a=c.G[k],b=new Uint8Array(R*R);
      if(a.some(x=>x))for(let j=0;j<R;j++)for(let i=0;i<R;i++){const u=i*old/n,v=j*old/n,x=Math.floor(u),y=Math.floor(v),x1=Math.min(old,x+1),y1=Math.min(old,y+1),fx=u-x,fy=v-y;b[j*R+i]=Math.round((a[y*r+x]*(1-fx)+a[y*r+x1]*fx)*(1-fy)+(a[y1*r+x]*(1-fx)+a[y1*r+x1]*fx)*fy);}
      c.G[k]=b;
    }
    c.n=n;c.H=new Float32Array(R*R);c.K=new Uint8Array(R*R);c.A=new Uint8Array(R*R);
  }
  function remake(L, kind, size, seed) {
    const c = data(L);resizeGrid(c,N);c.size = size; c.H = start(kind, size, seed || L.p.land?.seed || 1); c.K.fill(0); c.A.fill(0);
    save(L, c); L.p.land.start = kind; commit(); rec();
  }
  // a grey picture as the land's heights: black the lowest, white the highest
  function fromPicture(L, img, high = 60, low = 0) {
    const c=data(L),R=c.n+1,cv = document.createElement('canvas'); cv.width = cv.height = R; const g = cv.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0, R, R); const px = g.getImageData(0, 0, R, R).data;
    for (let i = 0; i < R * R; i++) c.H[i] = Math.round((low + (px[i * 4] * .299 + px[i * 4 + 1] * .587 + px[i * 4 + 2] * .114) / 255 * (high - low)) / Q) * Q;
    c.K.fill(0); c.A.fill(0); save(L, c); commit();
  }
  function fromHeightMap(L,map,high=60,low=0,across=null){
    if(!Number.isFinite(high)||!Number.isFinite(low)||high<low||Math.max(Math.abs(high),Math.abs(low))>1e6)throw Error('Invalid height map elevation range');
    const c=data(L),span=Math.max(map.width,map.height),n=Math.max(128,Math.min(512,span-1));
    // Retain up to 513² samples from genuine elevation sources, leaving
    // ordinary 129² procedural projects unchanged. No new editing mode.
    resizeGrid(c,n);const N=c.n,R=N+1;if(across!=null&&Number.isFinite(across)&&across>=20&&across<=12000)c.size=across;
    for(let j=0;j<R;j++)for(let i=0;i<R;i++)c.H[j*R+i]=Math.round((low+HeightMap16.sample(map,i/N,j/N)*(high-low))/Q)*Q;
    c.K.fill(0);c.A.fill(0);save(L,c);commit();
  }
  function pickMap(L) {
    const inp=Object.assign(document.createElement('input'),{type:'file',accept:'image/png,image/jpeg,image/webp'});
    inp.onchange=async()=>{const f=inp.files?.[0];if(!f)return;let url=null;
      try{
        const map=(f.type==='image/png'||/\.png$/i.test(f.name))?await HeightMap16.decode(await f.arrayBuffer()):null;
        if(map){const meta=map.metadata,low=meta?.low??0,v=await UI.prompt('How high is white, in metres?',String(meta?.high??60),'Shape it');if(v==null)return;
          fromHeightMap(L,map,Number(v),low,meta?.across);rec();status(`Shaped the land from ${f.name} (16-bit elevation)`);return;}
        const im=new Image();url=URL.createObjectURL(f);im.src=url;await im.decode();const v=await UI.prompt('How high is white, in metres?','60','Shape it');if(v==null)return;
        fromPicture(L,im,Math.max(1,+v||60));rec();status(`Shaped the land from ${f.name}`);
      }catch(err){status(`Could not import height map: ${err.message||err}`);}finally{if(url)URL.revokeObjectURL(url);}
    };inp.click();
  }

  // ----- the heights as a 16-bit grey picture, for other 3D programs: black the lowest, white the highest -----
  const crcT = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc = b => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  async function heightPNG(L, size = 505) {
    const c = data(L), n = Math.max(2, Math.min(4097, Math.round(size))); let lo = Infinity, hi = -Infinity; for (const v of c.H) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    const span = hi - lo || 1, raw = new Uint8Array(n * (1 + n * 2));
    for (let y = 0; y < n; y++) { raw[y * (1 + n * 2)] = 0;
      for (let x = 0; x < n; x++) { const v = Math.round((at(c, (x / (n - 1) - .5) * c.size, (y / (n - 1) - .5) * c.size) - lo) / span * 65535), i = y * (1 + n * 2) + 1 + x * 2; raw[i] = v >> 8; raw[i + 1] = v & 255; } }
    const z = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
    const chunk = (type, body) => { const tb = new TextEncoder().encode(type), out = new Uint8Array(12 + body.length), dv = new DataView(out.buffer); dv.setUint32(0, body.length); out.set(tb, 4); out.set(body, 8); dv.setUint32(8 + body.length, crc(out.subarray(4, 8 + body.length))); return out; };
    const ihdr = new Uint8Array(13), dv = new DataView(ihdr.buffer); dv.setUint32(0, n); dv.setUint32(4, n); ihdr[8] = 16; ihdr[9] = 0;
    const note = new TextEncoder().encode(`Comment\0Heights from ${lo.toFixed(2)} m (black) to ${hi.toFixed(2)} m (white), ${c.size} m across`);
    const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('tEXt', note), chunk('IDAT', z), chunk('IEND', new Uint8Array(0))];
    const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
    return { bytes: out, size: n, low: lo, high: hi, across: c.size };
  }
  async function saveHeights(L) {
    const r = await heightPNG(L), a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([r.bytes], { type: 'image/png' })), download: `${L.name || 'Land'} heights.png` }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    status(`Saved the heights: ${r.size} px square, ${r.low.toFixed(1)} m (black) to ${r.high.toFixed(1)} m (white), ${r.across} m across`);
  }

  // ----- for agents -----
  const worldOf = a => { const L = a?.layer != null ? S.layers.find(l => l.type === 'world' && (String(l.id) === String(a.layer) || l.name === a.layer)) : S.layers.find(l => l.type === 'world' && l.id === sel) || S.layers.find(l => l.type === 'world'); if (!L) throw new Error('no world layer'); return L; };
  Object.assign(LIVE.ops, {
    shape_land: async a => {
      a ||= {};const L=worldOf(a);if(a.surface_asset!=null&&a.surface_asset!==''&&!surfaceAsset(a.surface_asset))throw Error('surface_asset is an imported PNG, JPEG or WebP image ID up to 4096 pixels');L.p.ground='land';
      if (a.start || a.across) remake(L, a.start || L.p.land?.start || 'hills', clamp(+a.across || L.p.land?.size || 400, 20, 12000), a.seed);
      const c = data(L);if(a.surface_asset!=null)c.surface=a.surface_asset;
      if (a.snow_line != null) { c.snow = Math.max(0, +a.snow_line || 0); save(L, c); }
      if (a.water_level !== undefined) { c.water = a.water_level === null || a.water_level === 'none' ? null : +a.water_level; save(L, c); }
      if(a.height_map){const src=a.height_map,isPng=typeof src==='string'&&/^data:image\/png;base64,/i.test(src);
        const map=isPng?await HeightMap16.decode(unb64(src.slice(src.indexOf(',')+1))):null;
        if(map)fromHeightMap(L,map,a.high==null?(map.metadata?.high??60):+a.high,a.low==null?(map.metadata?.low??0):+a.low,a.across==null?map.metadata?.across:null);
        else{const im=new Image();im.src=src;await im.decode();fromPicture(L,im,+a.high||60,+a.low||0);}
      }
      for (const s of [].concat(a.strokes || [])) {
        brush.tool = s.tool; brush.size = clamp(+s.size || 24, 1, 400); brush.strength = clamp(+s.strength || 50, 1, 100); brush.paint = s.paint || 'grass'; brush.plant = s.plant || 'firs';
        if (!TOOLS.some(([v]) => v === brush.tool)) throw new Error('a stroke\'s tool is raise, lower, smooth, flatten, paint or plant');
        if (brush.tool === 'plant' && !PLANTS.some(([v]) => v === brush.plant) && brush.plant !== 'none') throw new Error('plant is firs, leafy, bushes, rocks or none');
        const pts = (s.points || [s.at]).filter(Boolean); brush.flat = s.level ?? (pts[0] ? at(c, +pts[0][0], +pts[0][1]) : 0);
        for (let i = 0; i < pts.length; i++) { const [x, z] = pts[i].map(Number); const next = pts[i + 1]; stroke(c, x, z); if (next) { const n = Math.ceil(Math.hypot(next[0] - x, next[1] - z) / Math.max(.5, brush.size / 6)); for (let k = 1; k < n; k++) stroke(c, x + (next[0] - x) * k / n, z + (next[1] - z) * k / n); } }
        for (let r = 1; r < Math.round(+s.repeat || 1); r++) for (const p of pts) stroke(c, +p[0], +p[1]);
      }
      // every prop stood on the land where it is
      let stood = 0;
      if (a.stand_props) { const st = World.stage(L, state(L, time), time), B = st?.B;
        // both in the stage's own frame below the ground: the props' place and the land's height, each from its group
        B?.props?.updateMatrixWorld(true); const gy = B?.props ? new T.Vector3().setFromMatrixPosition(B.props.matrixWorld).y : 0;
        for (const P of Array.isArray(L.p.objects) ? L.p.objects : []) {
          if (!P || !Array.isArray(P.at) || ['camera', 'light', 'fx', 'liquid', 'cloth'].includes(P.type)) continue;
          let node = null; B?.props?.traverse(x => { if (!node && x.userData.partId === P.id) node = x; }); if (!node) continue;
          node.updateMatrixWorld(true); const b = new T.Box3().setFromObject(node); if (b.isEmpty()) continue;
          const top = at(c, (b.min.x + b.max.x) / 2 / M, (b.min.z + b.max.z) / 2 / M) * M + gy;   // the land lies at the props' own ground
          P.at = [P.at[0], Math.round(((+P.at[1] || 0) + (top - b.min.y) / M) * 1000) / 1000, P.at[2]]; stood++; } }
      brush.tool = null; save(L, c); commit(); refresh();
      let lo = Infinity, hi = -Infinity; for (const v of c.H) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
      const probe = (a.probe || []).map(p => +at(c, +p[0], +p[1]).toFixed(2));
      const grown = plants(c, true)?.userData.plants || null;
      let png = null; if (a.save_heights) { const r = await heightPNG(L, +a.save_heights > 1 ? +a.save_heights : 505); let bin = ''; for (let i = 0; i < r.bytes.length; i += 4096) bin += String.fromCharCode.apply(null, r.bytes.subarray(i, i + 4096)); png = { heights_png: btoa(bin), heights_px: r.size, black_m: +r.low.toFixed(2), white_m: +r.high.toFixed(2) }; }
      let under = 0; if (c.water != null) for (const v of c.H) if (v < c.water) under++;
      return { ok: true, world: L.name, across_m: c.size, grid_samples:c.n+1,surface_asset:c.surface||null,lowest_m: +lo.toFixed(2), highest_m: +hi.toFixed(2), snow_line_m: c.snow || 0, water_level_m: c.water, ...(stood ? { props_stood: stood } : {}), ...(c.water != null ? { under_water: `${Math.round(under / c.H.length * 100)}%` } : {}), ...(grown ? { growing: grown } : {}), ...(png || {}), ...(probe.length ? { heights_m: probe } : {}), note: 'Places are metres from the middle: [x, z], z toward the camera at the start' };
    },
  });
  return { data, at, start, stroke, brush, save, remake, fromPicture, fromHeightMap, STARTS };
})();
