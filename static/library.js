// ---------- the 3D library ----------
// What a project's 3D worlds are made from, beyond the finishes Riptide paints itself: sky photos (.hdr) that light
// and back a world, materials made from a scanned surface's images (its colour, bumps, shine and shading), and
// models. They are imported from files (the scene editor's Import menu, or dropped on its viewport) and kept in the
// project, so they go wherever it goes.
const Library = (() => {
  const T = window.RiptideThree, M = World.M;
  const dataURL = blob => new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(f.result); f.onerror = no; f.readAsDataURL(blob); });
  const newId = () => 'lib' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const stem = name => String(name).replace(/\.[^.]+$/, '');
  const MOST = 200e6;

  // ----- which image is which, by the names texture sets give them -----
  const ROLES = [['normal', /(^|[^a-z])(nor(mal)?(_?gl)?|nrm|norm)([^a-z]|$)/i], ['rough', /(^|[^a-z])(rough(ness)?|rgh)([^a-z]|$)/i],
    ['ao', /(^|[^a-z])(ao|ambient_?occlusion|occlusion)([^a-z]|$)/i], ['arm', /(^|[^a-z])arm([^a-z]|$)/i], ['metal', /(^|[^a-z])(metal(ness|lic)?|mtl)([^a-z]|$)/i],
    ['skip', /(^|[^a-z])(disp(lacement)?|height|bump|spec(ular)?|gloss|opacity|alpha|mask|preview|thumb)([^a-z]|$)/i],
    ['color', /(^|[^a-z])(diff(use)?|albedo|base_?colou?r|col(ou?r)?|basecolor)([^a-z]|$)/i]];
  const roleOf = name => (ROLES.find(([, re]) => re.test(stem(name))) || ['color'])[0];
  // the name the set shares: its file names less their role
  const setName = files => { const s = stem(files[0].name).replace(/[_\-. ]*(diff(use)?|albedo|base_?colou?r|col(ou?r)?|nor(mal)?(_?gl|_?dx)?|rough(ness)?|ao|arm|metal(ness|lic)?|disp(lacement)?|\d+k)\b.*$/i, '');
    return (s || stem(files[0].name)).replace(/[_\-]+/g, ' ').trim() || 'Material'; };

  // ----- importing -----
  async function importSky(file) {
    if (!/\.hdr$/i.test(file.name)) throw new Error(`${file.name} is not a .hdr sky photo`);
    if (file.size > MOST) throw new Error(`${file.name} is too big`);
    const id = newId(); S.assets[id] = { kind: 'hdri', name: stem(file.name), src: await dataURL(file) }; return id;
  }
  async function importMaterial(files) {
    const maps = {}, images = [...files].filter(f => /\.(jpe?g|png|webp|avif)$/i.test(f.name));
    if (!images.length) throw new Error('choose the material\'s images: its colour, and its normal, roughness and ambient occlusion maps if it has them');
    for (const f of images) { const r = roleOf(f.name); if (r !== 'skip' && !maps[r]) maps[r] = await dataURL(f); }
    if (!maps.color) throw new Error('none of those images is a colour map (its name would have diffuse, albedo, base colour or col in it)');
    const id = newId(); S.assets[id] = { kind: 'material', name: setName(images), maps }; return id;
  }
  async function importModel(file) {
    const format = R3D.modelFormat(file.name); if (!format) throw new Error(`${file.name} is not a .glb, .gltf, .fbx, .obj or .stl model`);
    const ids = await addAssets([file]); if (!ids.length) throw new Error(`could not read ${file.name}`);
    return ids[0];
  }
  // Place an existing model asset into the active 3D workspace, rather
  // than silently making a hidden video layer while in Model mode.
  function placeModel(id, L, record = true) {
    const a = S.assets?.[id];
    if (!a || a.kind !== 'model' || !L?.p || SceneEd.layer !== L) return null;
    const project = S, first = !(L.p.objects || []).length;
    const P = { type: 'model', asset: id, name: stem(a.name), at: SceneEd.spot() };
    (L.p.objects ||= []).push(P); World.ensureIds(L.p.objects); SceneEd.select(P.id);
    if (typeof Modeler !== 'undefined' && Modeler.on) {
      Modeler.hideWelcome();
      if (first) {
        // Fit a first imported model once its actual metre-scale geometry
        // is loaded. Do not steal focus from another selected object/page.
        let polls = 0;
        const fit = () => {
          if (S !== project || SceneEd.layer !== L || !Modeler.on || SceneEd.selected?.id !== P.id) return;
          const info = World.modelInfo(id);
          if (info?.loaded) Modeler.look();
          else if (!info?.failed && ++polls < 150) setTimeout(fit, 100);
        };
        setTimeout(fit, 100);
      }
    }
    if (record) { World.version++; SceneEd.record(); status(`Imported ${P.name} into the 3D workspace`); }
    return P;
  }
  // files of any kind, sorted into what they are; materials from images chosen together
  async function importFiles(files, L) {
    const project = S; files = await ModelImport.prepare(files);
    if (S !== project || SceneEd.layer !== L) throw new Error('The workspace changed before the import finished');
    const done = [];
    const skies = files.filter(f => /\.hdr$/i.test(f.name)), models = files.filter(f => R3D.modelFormat(f.name)), images = files.filter(f => /\.(jpe?g|png|webp|avif)$/i.test(f.name));
    for (const f of skies) { const id = await importSky(f); L.p.hdri = id; if ((L.p.sunPower ?? 100) > 60) L.p.sunPower = 45; done.push(`${S.assets[id].name} lights the world`); }
    if (images.length) { const id = await importMaterial(images), P = SceneEd.selected;
      if (P && !['group', 'light', 'model', 'label'].includes(P.type)) { P.finish = 'lib:' + id; delete P.color; done.push(`${P.name || P.type} is ${S.assets[id].name}`); }
      else done.push(`${S.assets[id].name} is a finish now: pick a prop and choose it, or use it for the ground`); }
    for (const f of files.filter(f => /\.(nbt|schem|schematic)$/i.test(f.name))) { const id = await Blocks.importFile(f), P = { type: 'structure', asset: id, name: stem(f.name), at: SceneEd.spot(), block: 1 };
      (L.p.objects ||= []).push(P); World.ensureIds(L.p.objects); SceneEd.select(P.id); const a = S.assets[id]; done.push(`${P.name} is built in the scene (${a.size.join(' × ')} blocks)`); }
    for (const f of models) {
      const id = await importModel(f);
      if (S !== project || SceneEd.layer !== L) throw new Error('The workspace changed before the import finished');
      const P = placeModel(id, L, false);
      if (P) done.push(`${P.name} is in the scene`);
    }
    if (!done.length) throw new Error('Riptide takes .hdr sky photos, a material\'s images (.jpg, .png, .webp), .glb, .gltf, .fbx, .obj or .stl models, and block builds (.nbt structure files, .schem)');
    World.version++; SceneEd.refreshUI(); refresh(); status(done.join('; '));
  }

  // ----- what the world draws them with -----
  const texCache = new Map(), matCache = new Map(), envCache = new Map(), modelCache = new Map();
  const loaded = () => { World.version++; SceneEd.redraw(); if (typeof render === 'function') render(); };
  // what is still loading, so the server's renderer can wait for it before it sends a picture
  World.pending = 0;
  const begin = () => { World.pending++; let open = true; return ok => { if (open) { open = false; World.pending--; } if (ok !== false) loaded(); }; };
  function tex(src, color) {
    let t = texCache.get(src);
    if (!t) { const end = begin(); t = new T.TextureLoader().load(src, () => end(), undefined, () => end(false)); t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 8; texCache.set(src, t); }
    if (color) t.colorSpace = T.SRGBColorSpace;
    return t;
  }
  World.finishHook = (aid, color, P = {}, glow) => {
    const a = S.assets?.[aid]; if (!a || a.kind !== 'material') return World.finish('plastic', color);
    const size = P.size || [1, 1, 1], tile = Math.max(.05, +P.tile || 1), rep = Math.max(.25, Math.max(...size.map(Number).filter(Boolean)) / tile);
    const key = `${aid}|${color || ''}|${rep.toFixed(2)}|${glow || 0}`; if (matCache.has(key)) return matCache.get(key);
    const at = (src, c) => { if (!src) return null; const t = tex(src, c).clone(); t.repeat.set(rep, rep); t.needsUpdate = true; return t; };
    const metal = a.maps.metal || (a.maps.arm && /metal|steel|iron|chrome|alum|brass|copper|gold/i.test(a.name)) ? at(a.maps.metal || a.maps.arm) : null;
    const m = new T.MeshPhysicalMaterial({ map: at(a.maps.color, true), normalMap: at(a.maps.normal), roughnessMap: at(a.maps.rough || a.maps.arm),
      aoMap: at(a.maps.ao || a.maps.arm), metalnessMap: metal, metalness: metal ? 1 : 0, roughness: 1, color: new T.Color(color || '#ffffff') });
    if (glow) { m.emissive = new T.Color(color || '#ffffff'); m.emissiveIntensity = glow; }
    matCache.set(key, m); return m;
  };
  World.extraFinishes = () => Object.entries(S.assets || {}).filter(([, a]) => a.kind === 'material').map(([id]) => 'lib:' + id);
  World.finishName = f => f.startsWith('lib:') ? (S.assets?.[f.slice(4)]?.name || 'Imported material') : f;
  // A photo can be several thousand pixels across. Keep that image for the
  // visible sky, but filter lighting from a bounded *linear HDR* copy; a 4K
  // equirectangular image otherwise builds a 1024px cube face and spends
  // far more GPU time convolving light than a scene needs. Area averaging
  // retains the energy of tiny, very bright lights (unlike nearest sampling).
  const REFLECTION_WIDTH = 1024;
  let halfFloats = null;
  function reflectionInput(texture) {
    const { data, width, height } = texture.image || {};
    if (!data || !width || !height || width <= REFLECTION_WIDTH) return texture;
    const channels = data.length / (width * height);
    if (channels !== 3 && channels !== 4) return texture;
    const stride = 2 ** Math.ceil(Math.log2(width / REFLECTION_WIDTH));
    const w = Math.ceil(width / stride), h = Math.ceil(height / stride);
    const out = new data.constructor(w * h * channels), sum = new Float64Array(channels);
    const half = texture.type === T.HalfFloatType;
    if (half && !halfFloats) {
      halfFloats = new Float32Array(65536);
      for (let i = 0; i < halfFloats.length; i++) halfFloats[i] = T.DataUtils.fromHalfFloat(i);
    }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      sum.fill(0); let n = 0;
      for (let j = y * stride; j < Math.min(height, (y + 1) * stride); j++) {
        for (let i = x * stride; i < Math.min(width, (x + 1) * stride); i++) {
          const off = (j * width + i) * channels;
          for (let c = 0; c < channels; c++) sum[c] += half ? halfFloats[data[off + c]] : data[off + c];
          n++;
        }
      }
      const dst = (y * w + x) * channels;
      for (let c = 0; c < channels; c++) out[dst + c] = half ? T.DataUtils.toHalfFloat(sum[c] / n) : sum[c] / n;
    }
    const small = new T.DataTexture(out, w, h, texture.format, texture.type);
    small.mapping = texture.mapping; small.colorSpace = texture.colorSpace;
    small.flipY = texture.flipY; small.minFilter = texture.minFilter; small.magFilter = texture.magFilter;
    small.generateMipmaps = false; small.needsUpdate = true;
    return small;
  }
  World.hdriHook = (B, o) => {
    const id = o.hdri, a = S.assets?.[id]; if (!a || a.kind !== 'hdri') return false;
    // drawn on the server: this tab never draws the sky, so it need not read the photo
    if (!World.renderer) return false;
    let c = envCache.get(id);
    if (c && c.src !== a.src) {
      c.env?.dispose(); c.tex?.dispose(); envCache.delete(id); c = null;
    }
    if (!c) { c = { src: a.src }; envCache.set(id, c); const end = begin();
      new T.HDRLoader().load(a.src, t => {
        if (envCache.get(id) !== c) { t.dispose(); end(false); return; }
        t.mapping = T.EquirectangularReflectionMapping; t.wrapS = T.RepeatWrapping;
        let small = t, pm = null;
        try {
          small = reflectionInput(t);
          pm = new T.PMREMGenerator(World.renderer);
          c.env = pm.fromEquirectangular(small).texture; c.tex = t; end();
        } catch (e) {
          c.failed = true; t.dispose(); end(false); status(`Could not filter the sky photo ${a.name}`);
          console.warn('Sky lighting', e);
        } finally { if (small !== t) small.dispose(); pm?.dispose(); }
      }, undefined, () => { c.failed = true; end(false); status(`Could not read the sky photo ${a.name}`); }); }
    if (!c.tex) return false;
    const turn = World.deg(o.hdriTurn || 0), power = Math.max(0, (o.hdriPower ?? 100) / 100);
    B.scene.background = c.tex; B.scene.environment = c.env;
    B.scene.backgroundRotation.set(0, turn, 0); B.scene.environmentRotation.set(0, turn, 0);
    B.scene.backgroundIntensity = power; B.scene.environmentIntensity = power;
    // Sample the full equirectangular panorama directly for raster preview.
    // The cube-map conversion can choose a wrong face at diagonal seams,
    // making a 90° turn appear unchanged. The path tracer still uses the
    // texture above (it skips shader-only sky meshes).
    if (!B.hdrSky) {
      const mat = new T.ShaderMaterial({
        side: T.BackSide, depthWrite: false, fog: false,
        uniforms: { photo: { value: null }, yaw: { value: 0 }, power: { value: 1 } },
        vertexShader: `varying vec3 ray; void main() {
          vec4 w = modelMatrix * vec4(position, 1.); ray = w.xyz - cameraPosition;
          gl_Position = projectionMatrix * viewMatrix * w; gl_Position.z = gl_Position.w;
        }`,
        fragmentShader: `uniform sampler2D photo; uniform float yaw, power; varying vec3 ray;
          void main() {
            vec3 d = normalize(ray); float c = cos(yaw), s = sin(yaw);
            vec3 r = vec3(c * d.x - s * d.z, d.y, s * d.x + c * d.z);
            vec2 uv = vec2(atan(r.z, r.x) / 6.28318530718 + 0.5,
              asin(clamp(r.y, -1., 1.)) / 3.14159265359 + 0.5);
            gl_FragColor = vec4(clamp(texture2D(photo, uv).rgb * power, 0., 2e4), 1.);
          }`
      });
      B.hdrSky = new T.Mesh(new T.SphereGeometry(1, 64, 32), mat);
      B.hdrSky.frustumCulled = false; B.hdrSky.renderOrder = -10;
      B.hdrSky.scale.setScalar(5e5); B.scene.add(B.hdrSky);
    }
    B.hdrSky.visible = true; B.hdrSky.position.copy(B.sky.position);
    const u = B.hdrSky.material.uniforms; u.photo.value = c.tex; u.yaw.value = turn; u.power.value = power;
    return true;
  };
  // Recognize direct artist-authored morph targets, not arbitrary shape
  // names or guessed facial topology. VRM preset names are accepted only
  // when a real vowel group is present; ARKit names are exact. Underlying
  // custom model geometry, materials, base morphs and clip are untouched.
  const faceName=n=>String(n).trim().toLowerCase().replace(/^(?:blendshape|face|bs)[._:\-\s]+/,'').replace(/[._:\-\s]+/g,'');
  const facialAliases={
    jaw:['jawopen','mouthopen'],close:['mouthclose'],funnel:['mouthfunnel'],pucker:['mouthpucker'],
    pressL:['mouthpressleft'],pressR:['mouthpressright'],stretchL:['mouthstretchleft'],stretchR:['mouthstretchright'],
    rollLower:['mouthrolllower'],lowerL:['mouthlowerdownleft'],lowerR:['mouthlowerdownright'],upperL:['mouthupperupleft'],upperR:['mouthupperupright'],
    a:['aa','a','fclmtha'],i:['ih','i','fclmthi'],u:['ou','u','fclmthu'],e:['ee','e','fclmthe'],o:['oh','o','fclmtho'],
    blink:['blink','eyeblink','fcleyclose','fcleyeclose'],blinkL:['eyeblinkleft','blinkleft','fcleyclosel','fcleyeclosel'],blinkR:['eyeblinkright','blinkright','fcleycloser','fcleyecloser'],
    gazeLeft:['lookleft'],gazeRight:['lookright'],gazeUp:['lookup'],gazeDown:['lookdown'],
    outL:['eyelookoutleft'],outR:['eyelookoutright'],inL:['eyelookinleft'],inR:['eyelookinright'],
    upL:['eyelookupleft'],upR:['eyelookupright'],downL:['eyelookdownleft'],downR:['eyelookdownright'],
  };
  const vrmKeys=['a','i','u','e','o'],arkitKeys=['jaw','close','funnel','pucker','pressL','pressR','stretchL','stretchR','rollLower','lowerL','lowerR','upperL','upperR'],
    blinkKeys=['blink','blinkL','blinkR'],gazeKeys=['gazeLeft','gazeRight','gazeUp','gazeDown','outL','outR','inL','inR','upL','upR','downL','downR'];
  function faceBindings(n){
    const weights=n.morphTargetInfluences,dict=n.morphTargetDictionary;if(!weights?.length||!dict)return null;
    const names=new Map();for(const [name,i] of Object.entries(dict)){
      if(!Number.isInteger(i)||i<0||i>=weights.length)continue;const key=faceName(name);
      if(names.has(key)&&names.get(key)!==i)names.set(key,null);else names.set(key,i);
    }
    const out={};for(const [k,aliases] of Object.entries(facialAliases)){
      const ids=[...new Set(aliases.map(a=>names.get(a)).filter(Number.isInteger))];if(ids.length)out[k]=ids;
    }
    return out;
  }
  function faceCapability(root){
    let arkit=false,vrm=false,blink=false,gaze=false;
    root.traverse(n=>{const f=faceBindings(n);if(!f)return;
      arkit ||= !!f.jaw;vrm ||= vrmKeys.filter(k=>f[k]).length>=3;
      blink ||= blinkKeys.some(k=>f[k]);gaze ||= gazeKeys.some(k=>f[k]);});
    return {speech:arkit||vrm,arkit,vrm,blink,gaze};
  }
  const facialClamp=v=>Math.max(0,Math.min(1,Number.isFinite(+v)?+v:0)),faceEase=v=>{const a=facialClamp(v);return a*a*(3-2*a);};
  function applyRigFace(root,P,t,cap){
    if(!cap?.speech&&!cap?.blink&&!cap?.gaze)return;
    // Called after the fresh clone's clip and ordinary Pose have been
    // evaluated. Inactive channels are never written. The source asset and
    // its exact morph arrays, including custom/unknown clip targets, stay
    // untouched; the next frame starts from a fresh base clip state.
    const dialogue=cap.speech&&((typeof P.say==='string'?P.say.trim():Array.isArray(P.say)&&P.say.some(l=>l?.text))||P.voice),
      lip=dialogue&&typeof Actors!=='undefined'?Actors.mouthAt(P,t):null,weight=facialClamp(lip?.articulation??(lip?.talking?1:0)),
      press=facialClamp(lip?.press),seal=faceEase((press-.20)/.53),round=facialClamp(lip?.round),wide=facialClamp(lip?.wide),tuck=facialClamp(lip?.tuck),
      open=facialClamp((lip?.open||0)*(1-.99*seal)*(1-.5*tuck));
    const pose=typeof Pose!=='undefined'?Pose.poseAt(P,t)||{}:{},autoBlink=P.blink===true||P.blink==='on',
      blink=cap.blink?(autoBlink&&typeof Actors!=='undefined'?Actors.blinkAt(P,t):facialClamp((+pose['@blink']?.[0]||0)/100)):0;
    // If actual eye bones exist the normal Pose hook already turns them.
    // Morph gaze is the alternative for a rig without conventional eyes,
    // not an extra turn on a bone-driven rig.
    let eyeBones=false;root.traverse(n=>{if(n.isBone&&/^(left|right)eye$|^eye(left|right|l|r)$|^(l|r)eye$/.test(faceName(String(n.name||'').replace(/^.*[:|]/,'').replace(/^mixamorig/i,''))))eyeBones=true;});
    const gaze=cap.gaze&&!eyeBones?pose['@look']:null,gx=gaze?Math.max(-1,Math.min(1,(+gaze[1]||0)/40)):0,gy=gaze?Math.max(-1,Math.min(1,(+gaze[0]||0)/30)):0;
    if(!weight&&!blink&&!gx&&!gy)return;
    root.traverse(n=>{
      const f=faceBindings(n),m=n.morphTargetInfluences;if(!f||!m)return;
      const speech=new Map();const own=(k,v)=>{for(const i of f[k]||[])speech.set(i,Math.max(speech.get(i)||0,facialClamp(v)));};
      if(weight){
        const localVrm=vrmKeys.filter(k=>f[k]).length,hasArkit=arkitKeys.some(k=>f[k]);
        if(cap.arkit&&hasArkit&&(f.jaw||localVrm<3)){
          own('jaw',open);own('close',seal);own('funnel',round*(.5+.5*open));own('pucker',round*(1-.48*open));
          own('pressL',press);own('pressR',press);own('stretchL',wide*(1-round)*(1-seal)*.70);own('stretchR',wide*(1-round)*(1-seal)*.70);
          own('rollLower',tuck);own('lowerL',open*.36);own('lowerR',open*.36);own('upperL',tuck*.4);own('upperR',tuck*.4);
        }else if(cap.vrm&&localVrm>=2){
          // A normalized vowel blend. A bilabial seal releases to the
          // neutral mouth, since direct VRM vowel sets have no P/B/M shape.
          // Do not drive arbitrary isolated one-letter target names.
          const a=open*(1-round)*(1-.48*wide),i=wide*(1-round)*(1-open)*.85,u=round*(1-open)*.94,e=wide*open*(1-round),o=round*open*1.25,
            values=[a,i,u,e,o],sum=values.reduce((x,y)=>x+y,0),scale=(1-seal)/Math.max(1,sum);
          vrmKeys.forEach((k,i)=>own(k,values[i]*scale));
        }
        for(const [i,v] of speech)m[i]+=(v-m[i])*weight;
      }
      // Use the existing blink key additively over the evaluated clip.
      // A zero key does not erase a clip-authored closure.
      const touched=new Set(),add=(k,a,to=1)=>{if(a<=0)return;for(const i of f[k]||[]){if(touched.has(i))continue;touched.add(i);m[i]+=(to-m[i])*a;}};
      if(blink>0){if(f.blinkL&&f.blinkR){add('blinkL',blink);add('blinkR',blink);}else if(f.blink)add('blink',blink);else{add('blinkL',blink);add('blinkR',blink);}}
      // Add manual Pose gaze only to the matching direction, easing the
      // opposite direction down as the viewer's artist-authored pose turns.
      // At zero the original clip/base gaze is exactly unchanged.
      const axis=(v,pos,neg)=>{if(v>0){add(pos,v);add(neg,v,0);}else if(v<0){add(neg,-v);add(pos,-v,0);}};
      if(gx||gy){if(f.gazeRight||f.gazeLeft)axis(gx,'gazeRight','gazeLeft');else{axis(gx,'outL','inL');axis(gx,'inR','outR');}
        if(f.gazeUp||f.gazeDown)axis(gy,'gazeUp','gazeDown');else{axis(gy,'upL','downL');axis(gy,'upR','downR');}}
    });
  }
  // Artist-authored morph targets are editable by their exact glTF/FBX
  // names. Multiple primitives carrying the same named shape are treated
  // as a group, so split face materials stay in sync. Unknown names never
  // redirect to a different or approximately matching target.
  function modelShapes(root){
    const names=new Set();root.traverse(n=>{
      if(!n.morphTargetInfluences||!n.morphTargetDictionary)return;
      for(const [name,i] of Object.entries(n.morphTargetDictionary)){
        if(name&&Number.isInteger(i)&&i>=0&&i<n.morphTargetInfluences.length)names.add(name);
      }
    });
    return [...names].sort((a,b)=>a.localeCompare(b));
  }
  function applyModelShapes(root,P,t,shapes){
    if(!shapes?.length||typeof Pose==='undefined')return;
    const pose=Pose.poseAt(P,t),active=new Map();
    for(const name of shapes){
      const k=pose?.['@shape:'+name];if(!Array.isArray(k))continue;
      const value=Number(k[0]),amount=facialClamp(k[1]);if(!Number.isFinite(value)||!amount)continue;
      active.set(name,[Math.max(-1,Math.min(2,value)),amount]);
    }
    if(!active.size)return;
    // This explicit manual expression is the final layer, over the current
    // source clip and speech. Released/untouched shapes keep their exact
    // source or automatically evaluated value, even if it is outside 0..1.
    root.traverse(n=>{
      const m=n.morphTargetInfluences,d=n.morphTargetDictionary;if(!m||!d)return;
      for(const [name,[value,amount]] of active){
        if(!Object.prototype.hasOwnProperty.call(d,name))continue;
        const i=d[name];if(!Number.isInteger(i)||i<0||i>=m.length)continue;
        m[i]+=(value-m[i])*amount;
      }
    });
  }
  // Imported source animation cues live on the existing model. They are
  // evaluated from the world time, not from playback history, so a scrub,
  // export or revisit produces the same result. A missing clip is rest.
  const clipNumber=(v,d)=>v!=null&&v!==''&&Number.isFinite(+v)?+v:d,
    clipRange=(v,d,a,b)=>Math.max(a,Math.min(b,clipNumber(v,d))),
    cueOf=(k,base=false)=>({t:base?0:Math.max(0,clipNumber(k.t,0)),clip:typeof k.clip==='string'?k.clip:'',
      clipSpeed:base?(+k.clipSpeed||1):clipRange(k.clipSpeed,1,-100,100),clipOffset:base?clipNumber(k.clipOffset,0):clipRange(k.clipOffset,0,-86400,86400),
      clipOnce:!!k.clipOnce,blend:base?0:Math.max(0,Math.min(10,clipNumber(k.blend,0))),base});
  function modelClipKeys(P){
    if(!Array.isArray(P?.clipKeys)||!P.clipKeys.length)return [];
    const keys=new Map();for(const k of Array.isArray(P?.clipKeys)?P.clipKeys:[]){
      if(!k||k.t==null||k.t===''||!Number.isFinite(+k.t)||+k.t<0)continue;const cue=cueOf(k);keys.set(cue.t,cue);
    }
    return [...keys.values()].sort((a,b)=>a.t-b.t).slice(0,512);
  }
  function modelClipCue(P,t){
    let at=null;for(const cue of modelClipKeys(P)){if(cue.t>t)break;at=cue;}
    return at||cueOf(P,true);
  }
  function modelClipMix(P,t,keys=modelClipKeys(P)){
    // A newer transition attenuates all older live contributions, not just
    // the immediately preceding clip. Interruption remains continuous;
    // fully settled transitions drop older actions completely.
    let layers=[{cue:cueOf(P,true),weight:1}];
    for(const cue of keys){
      if(cue.t>t)break;
      const f=cue.blend?facialClamp((t-cue.t)/cue.blend):1,weight=faceEase(f);
      if(weight===0)continue;
      if(weight===1)layers=[];else for(const a of layers)a.weight*=1-weight;
      layers.push({cue,weight});
    }
    return layers.filter(k=>k.weight>1e-8);
  }
  function clipTime(cue,clip,t){
    const len=clip.duration||1,at=(cue.base?t:t-cue.t)*cue.clipSpeed+cue.clipOffset;
    if(cue.clipOnce){
      if(!cue.base)return Math.max(0,Math.min(at,Math.max(0,len-1e-3)));
      const v=Math.min(at,len-1e-3);
      // The legacy mixer wraps negative global time even in its "once"
      // branch. An explicitly paused action does not, so normalize only
      // that case to reproduce the legacy source at the fade boundary.
      return v<0?((v%len)+len)%len:v;
    }
    return ((at%len)+len)%len;
  }
  function playModelClips(root,P,t,clips){
    const cues=modelClipKeys(P);
    if(!cues.length||t<cues[0].t){
      // Exact legacy single-clip behavior, including old offsets, speeds
      // and loop semantics, remains unchanged before the first cue.
      const clip=P.clip&&clips?.find(x=>x.name===P.clip);
      if(clip){const mix=new T.AnimationMixer(root);mix.clipAction(clip).play();
        const len=clip.duration||1,at=t*(+P.clipSpeed||1)+(+P.clipOffset||0);mix.setTime(P.clipOnce?Math.min(at,len-1e-3):((at%len)+len)%len);}
      return;
    }
    const layers=modelClipMix(P,t,cues),used=new Set();let mix=null;
    for(const {cue,weight} of layers){
      const source=cue.clip&&clips?.find(x=>x.name===cue.clip);if(!source)continue;
      // Repeated cues can overlap the same source clip with independent
      // sample times. A lightweight AnimationClip shares immutable tracks
      // but gives the mixer an independent action identity.
      const clip=used.has(source)?new T.AnimationClip(source.name,source.duration,source.tracks,source.blendMode):source;used.add(source);
      mix ||= new T.AnimationMixer(root);const action=mix.clipAction(clip);action.play();action.paused=true;action.time=clipTime(cue,source,t);action.setEffectiveWeight(weight);
    }
    mix?.update(0);
  }
  World.modelClipKeys=modelClipKeys;World.modelClipCue=modelClipCue;World.modelClipMix=modelClipMix;
  // Extension textures are owned by the original imported material without
  // adding Texture objects to serialized extras (or mutating shared PBR maps).
  const mtoonTextures=new WeakMap();
  World.mtoonTextures=m=>mtoonTextures.get(m)||null;
  async function loadMtoonTextures(gl){
    const materials=new Map();gl.scene.traverse(n=>{if(!n.isMesh)return;
      for(const m of Array.isArray(n.material)?n.material:[n.material]){
        const ext=m?.userData?.gltfExtensions?.VRMC_materials_mtoon;
        if(ext?.specVersion!=='1.0'||(!ext.shadeMultiplyTexture&&!ext.shadingShiftTexture&&!ext.rimMultiplyTexture)||m.vertexColors||m.transparent)continue;
        if(!materials.has(m))materials.set(m,[]);materials.get(m).push(n.geometry);
      }
    });
    await Promise.all([...materials].map(async([m,geometries])=>{
      const ext=m.userData.gltfExtensions.VRMC_materials_mtoon,result={};
      for(const [key,info,space] of [['shade',ext.shadeMultiplyTexture,T.SRGBColorSpace],['shift',ext.shadingShiftTexture,T.NoColorSpace],['rim',ext.rimMultiplyTexture,T.SRGBColorSpace]]){
        if(info==null||(key==='rim'&&!ext.parametricRimColorFactor?.some?.(v=>v>0)))continue;
        if(!Number.isInteger(info.index)||info.index<0||info.index>=gl.parser.json.textures?.length)continue;
        const scale=key==='shift'?(info.scale??1):1;
        if(!Number.isFinite(scale))continue;
        // Use the actual parser's exact KHR transform on a private copy.
        // In particular, its matrix for nonuniform scale and rotation is
        // not interchangeable with Three's generic repeat/rotation matrix.
        try{
          const original=await gl.parser.getDependency('texture',info.index);
          if(!original?.image||original.isCompressedTexture)continue;
          let tex=original.clone();tex.channel=info.texCoord??0;
          const transform=info.extensions?.KHR_texture_transform;
          if(transform){
            const plugin=gl.parser.extensions.KHR_texture_transform;
            if(!plugin)continue;
            tex=plugin.extendTexture(tex,transform);
          }
          if(!Number.isInteger(tex.channel)||tex.channel<0||tex.channel>3||
             geometries.some(g=>!g.getAttribute(tex.channel?'uv'+tex.channel:'uv')))continue;
          if(tex.matrixAutoUpdate)tex.updateMatrix();
          if(!tex.matrix.elements.every(Number.isFinite))continue;
          // Only embedded ordinary image textures, common matched wrapping
          // on both axes. Unsupported samplers fall back without altering
          // the source material or pretending the native look is equivalent.
          if(tex.wrapS!==tex.wrapT||![T.RepeatWrapping,T.ClampToEdgeWrapping,T.MirroredRepeatWrapping].includes(tex.wrapS))continue;
          if(!['image/png','image/jpeg'].includes(tex.userData.mimeType))continue;
          tex.colorSpace=space;tex.needsUpdate=true;result[key]={tex,scale};
        }catch{ continue; }
      }
      if(result.shade||result.shift||result.rim)mtoonTextures.set(m,result);
    }));
  }
  // A native descriptor must carry images that only the MToon extension
  // references. The exporter writes actual embedded GLB image/texture
  // records and a small private material extras bridge with remapped
  // indices and the exact loaded UV matrix. Original extras stay intact.
  World.mtoonExporter=()=>new T.GLTFExporter().register(writer=>({
    async writeMaterialAsync(m,definition){
      if(definition.extras)delete definition.extras.riptideMtoonTextures;
      const maps=mtoonTextures.get(m);if(!maps)return;
      const rows={};
      for(const [key,{tex,scale}] of Object.entries(maps)){
        // Encode the already decoded source as lossless PNG, including
        // JPEG-backed authored maps, without a second lossy compression.
        const packed=tex.clone();packed.userData={...tex.userData,mimeType:'image/png'};
        const index=await writer.processTextureAsync(packed);
        if(tex.matrixAutoUpdate)tex.updateMatrix();
        rows[key]={index,channel:tex.channel,matrix:tex.matrix.elements.slice(),scale};
      }
      (definition.extras||={}).riptideMtoonTextures=rows;
    }
  }));
  // a model prop: the model at its own size (glTF is in metres), standing on the ground where it is put
  World.custom.model = (P, t = 0) => {
    const a = S.assets?.[P.asset]; if (!a?.src) return null;
    let c = modelCache.get(P.asset);
    if (!c) { c = {}; modelCache.set(P.asset, c); const end = begin();
      (async () => {
        const buf = await (await fetch(a.src)).arrayBuffer();
        let g;
        if (a.format === 'obj') { g = new T.OBJLoader().parse(new TextDecoder().decode(buf));
          g.traverse(m => { if (m.isMesh) { if (!m.geometry.attributes.normal) m.geometry.computeVertexNormals(); m.material = World.finish('plastic', '#b8b8b8'); } }); }
        else if (a.format === 'stl') g = ModelImport.stl(T, buf);
        else if (a.format === 'fbx') {
          // an FBX, as Mixamo's characters and moves come: in centimetres, so a person 180 tall is made 1.8 m
          g = new T.FBXLoader().parse(buf, ''); c.clips = g.animations || [];
          const tall = new T.Box3().setFromObject(g).getSize(new T.Vector3()).y; if (tall > 20) g.scale.setScalar(.01);
        }
        else { const gl = await new T.GLTFLoader().parseAsync(buf, ''); await loadMtoonTextures(gl); g = gl.scene; c.clips = gl.animations || []; c.scan = gl.asset?.extras?.scan || null; }
        // a model with no skeleton, given one to be posed (static/autorig.js), if asked
        let bones = false; g.traverse(n => { if (n.isBone) bones = true; });
        if (!bones && a.rig === 'auto' && World.autoRig) { try { c.autoRigged = World.autoRig(g, { mirror: !!a.rigMirror }); } catch (e) { console.warn('Could not rig the model', e); } }
        g.traverse(n => { if (n.isBone) c.bones = true; });
        c.face=faceCapability(g);c.shapes=modelShapes(g);
        const b = new T.Box3().setFromObject(g), ctr = b.getCenter(new T.Vector3());
        // a scan says where its own middle and floor are, and keeps them when it is scanned again (static/links.js)
        if (!c.scan) g.position.set(-ctr.x, -b.min.y, -ctr.z);
        const holder = new T.Group(); holder.add(g); c.group = holder; end();
      })().catch(() => { c.failed = true; end(false); status(`Could not read the model ${a.name}`); });
    }
    if (!c.group) return null;
    // a rigged model is copied with its skeleton, and plays the clip picked, at the world's time
    const g = T.SkeletonUtils.clone(c.group); g.scale.setScalar(M);
    playModelClips(g.children[0],P,t,c.clips);
    // an outfit finish (holo, chrome, glow...) over every part of it, its skeleton still moving it
    if (P.outfit) { const m = World.finish(P.outfit, P.outfitColor || undefined); g.traverse(n => { if (n.isMesh) n.material = m; }); }
    // then the pose it was given, bone by bone, over its rest pose or its clip (static/pose.js)
    World.poseHook?.(g, P, t);
    applyRigFace(g,P,t,c.face);
    applyModelShapes(g,P,t,c.shapes);
    return g;
  };
  // read a model again from its asset, for one whose file changed; and what a loaded one is made of
  World.forgetModel = id => { modelCache.delete(id); World.version++; };
  World.modelGroup = id => modelCache.get(id)?.group || null;
  World.clipsOf = id => modelCache.get(id)?.clips?.map(x => x.name) || [];
  // whether a model has loaded, and has a skeleton of its own or one given it
  World.modelInfo = id => { const c = modelCache.get(id); return c ? { loaded: !!c.group, bones: !!c.bones, autoRigged: !!c.autoRigged, scan: c.scan || null, face:c.face||null, shapes:c.shapes||[], failed: !!c.failed } : null; };
  // give a model a skeleton (or take it away, or turn it round): it is loaded again with it
  function rigModel(id, how) {
    const a = S.assets?.[id]; if (!a) return;
    if (how === 'off') { delete a.rig; delete a.rigMirror; } else { a.rig = 'auto'; if (how === 'mirror') a.rigMirror = !a.rigMirror; }
    modelCache.delete(id); World.version++;
    if (typeof setDirty === 'function') setDirty(true);
    setTimeout(() => { SceneEd.refreshUI?.(); SceneEd.redraw?.(); if (typeof refresh === 'function') refresh(); }, 50);
  }
  SceneEd.extras.push({
    inspector(P) {
      if (P.type !== 'model' || !P.asset) return '';
      const info = World.modelInfo(P.asset), a = S.assets?.[P.asset]; if (!info?.loaded || !a) return '';
      if (info.bones && !info.autoRigged) return '';
      if (!info.bones) return `<div class="hd">Pose it</div><p class="note">This model has no skeleton, so it cannot be posed joint by joint. Riptide can give it one: it finds the head, the arms and the legs of a figure standing upright and binds the model to bones for them, so it can wave, point, sit or be posed joint by joint.</p>
        <div class="acts"><button class="tb small" data-rig="auto">Give it a skeleton</button></div>`;
      return `<div class="hd">Its skeleton</div><p class="note">Given by Riptide. If its left and right are the wrong way round (it was made facing away), turn it round. Pose it below.</p>
        <div class="acts"><button class="tb small" data-rig="mirror">Swap left and right</button><button class="tb small" data-rig="off">Take the skeleton away</button></div>`;
    },
    click(b) { const P = SceneEd.selected; if (!b.dataset.rig || P?.type !== 'model') return false; rigModel(P.asset, b.dataset.rig); return true; },
  });
  World.PARTS.push('model');

  // ----- in the scene editor: an Import menu, and files dropped on the viewport -----
  const picker = document.createElement('input'); picker.type = 'file'; picker.multiple = true; picker.hidden = true; document.body.appendChild(picker);
  let pickFor = null;
  picker.addEventListener('change', async () => { const files = [...picker.files]; picker.value = ''; if (!files.length || !pickFor) return;
    try { await importFiles(files, pickFor); } catch (e) { status(e.message[0].toUpperCase() + e.message.slice(1)); } });
  function choose(L, accept) { pickFor = L; picker.accept = accept; picker.click(); }
  SceneEd.extras.push({
    mount(where) {
      if (where.querySelector('[data-lib]')) return;
      const b = document.createElement('button'); b.className = 'tb small'; b.dataset.lib = '1'; b.textContent = 'Import';
      b.title = 'Sky photos, materials from images, models and block builds, from your files (or drop them on the view)';
      b.onclick = () => UI.menu(b, [{ value: 'sky', label: 'Sky photo…', hint: '.hdr' }, { value: 'mat', label: 'Material from images…', hint: 'colour, normal, roughness, AO' },
        { value: 'model', label: 'Model…', hint: '.glb .gltf .fbx .obj .stl' }, { value: 'blocks', label: 'Block build…', hint: '.nbt structure file, .schem' }], null,
        v => choose(SceneEd.layer, v === 'sky' ? '.hdr' : v === 'mat' ? 'image/*' : v === 'blocks' ? '.nbt,.schem,.schematic' : ModelImport.ACCEPT));
      where.appendChild(b);
      const vp = where.closest('.sced').querySelector('.vp');
      vp.addEventListener('dragover', e => { if (e.dataTransfer?.types?.includes('Files')) { e.preventDefault(); vp.classList.add('drop'); } });
      vp.addEventListener('dragleave', () => vp.classList.remove('drop'));
      vp.addEventListener('drop', async e => { e.preventDefault(); e.stopPropagation(); vp.classList.remove('drop');
        try { await importFiles(e.dataTransfer.files, SceneEd.layer); } catch (err) { status(err.message[0].toUpperCase() + err.message.slice(1)); } });
    },
  });

  return { importFiles, importSky, importMaterial, importModel, placeModel, choose, roleOf };
})();
