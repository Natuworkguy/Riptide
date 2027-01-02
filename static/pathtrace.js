// ---------- path tracing ----------
// A world's Render setting: Preview draws it fast, lit as a game would be; Path traced follows light as it really
// goes, bounce by bounce (light from the sky and from everything lit, soft shadows, glass bending what is behind it,
// real reflections and depth of field), refined over many samples. In the scene editor's Path traced view it clears
// up while you watch; in an export, each frame is given every sample before it is kept. What a path tracer cannot
// draw is left out of its frames: volumetric clouds and dust; wheat, the ocean and authored breaker have real geometry.
const PathTrace = (() => {
  const T = window.RiptideThree, M = World.M;
  let pt = null, sceneKey = '', camKey = '', skyKey = '', sky = null;

  function tracer() {
    if (pt) return pt;
    pt = new T.WebGLPathTracer(World.renderer);
    Object.assign(pt, { renderDelay: 0, fadeDuration: 0, minSamples: 1, dynamicLowRes: false, renderToCanvas: true, rasterizeScene: false, filterGlossyFactor: .5 });
    pt.bounces = 6; pt.transmissiveBounces = 8; pt.tiles.set(2, 2);
    // The bundled GPU tracer samples a spherical focus surface from its
    // near plane. Explicit photographic optics instead intersect a plane
    // at the requested axial distance and sample the physical lens plane.
    // Keep the bundled legacy ray path byte-for-byte in the other branch.
    for (const tracer of [pt._pathTracer,pt._lowResPathTracer]) {
      const mat=tracer.material;
      const shader=mat.fragmentShader;
      const anchor='vec3 focalPoint = ray.origin + normalize( ray.direction ) * physicalCamera.focusDistance;';
      if (!shader.includes(anchor)) throw new Error('Path tracer lens shader changed');
      mat.uniforms.riptidePlanarFocus={value:0};
      mat.fragmentShader=shader.replace('Ray getCameraRay() {','uniform float riptidePlanarFocus;\nRay getCameraRay() {')
        .replace(anchor,anchor+`
          vec3 lensOrigin = cameraWorldMatrix[3].xyz;
          vec3 lensForward = normalize( (cameraWorldMatrix * vec4(0.,0.,-1.,0.)).xyz );
          float nearDepth = dot(ray.origin-lensOrigin,lensForward);
          #if CAMERA_TYPE == 0
          if (riptidePlanarFocus > .5) {
            vec3 pinhole = normalize(ray.direction);
            focalPoint = lensOrigin + pinhole * physicalCamera.focusDistance / max(.00001,dot(pinhole,lensForward));
            ray.origin = lensOrigin;
          }
          #endif
        `)
        .replace('ray.direction = focalPoint - ray.origin;',`ray.direction = focalPoint - ray.origin;
          #if CAMERA_TYPE == 0
          if (riptidePlanarFocus > .5) {
            vec3 lensRay = normalize(ray.direction);
            ray.origin += lensRay * max(0.,nearDepth) / max(.00001,dot(lensRay,lensForward));
          }
          #endif
        `);
      mat.needsUpdate=true;
    }
    return pt;
  }

  // The tracer joins every mesh into one. One without colours at its points is given some with four parts, so those with
  // three get a fourth while it does, or whichever comes second turns black.
  function fourColours(scene) {
    const was = []; scene.traverse(q => { const c = q.isMesh && q.geometry?.attributes.color; if (!c || c.itemSize !== 3 || was.some(w => w[0] === q.geometry)) return;
      const n = c.count, a = new Float32Array(n * 4); for (let i = 0; i < n; i++) { a[i * 4] = c.getX(i); a[i * 4 + 1] = c.getY(i); a[i * 4 + 2] = c.getZ(i); a[i * 4 + 3] = 1; } was.push([q.geometry, c]); q.geometry.setAttribute('color', new T.BufferAttribute(a, 4)); });
    return () => { for (const [g, c] of was) g.setAttribute('color', c); };
  }

  // The procedural sky as a picture all round (equirectangular, in floats), for the tracer to light the world with.
  const SKY_W = 1024, SKY_H = 512;
  function skyPicture(B, o) {
    const drift=o.clouds>0?Math.round(B.uniforms.uTime.value*(+o.wind||0)/10):0;
    const key = [o.sky, o.sunEl, o.sunAz, o.sunPower, o.clouds, Math.round((o.wind || 0) * 10),drift].join('|');
    if (sky && skyKey === key) return sky;
    const R = World.renderer, target = new T.WebGLRenderTarget(SKY_W, SKY_H, { type: T.FloatType });
    const mat = B.sky.material.clone(); mat.uniforms = B.sky.material.uniforms; mat.side = T.DoubleSide;
    // each pixel of the picture looks out in its own direction
    mat.vertexShader = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
    mat.fragmentShader = mat.fragmentShader.replace('varying vec3 vP; void main() { vec3 d = normalize(vP - cameraPosition);',
      'varying vec2 vUv; void main() { float th = (vUv.x - .5) * 6.2831853, ph = (vUv.y - .5) * 3.1415927; vec3 d = vec3(sin(th) * cos(ph), sin(ph), -cos(th) * cos(ph));');
    const quad = new T.Mesh(new T.PlaneGeometry(2, 2), mat), s = new T.Scene(); s.add(quad);
    const was = R.getRenderTarget(), tm = R.toneMapping; R.toneMapping = T.NoToneMapping;
    R.setRenderTarget(target); R.render(s, new T.Camera()); R.setRenderTarget(was); R.toneMapping = tm;
    const px = new Float32Array(SKY_W * SKY_H * 4); R.readRenderTargetPixels(target, 0, 0, SKY_W, SKY_H, px);
    target.dispose(); quad.geometry.dispose(); mat.dispose();
    sky?.dispose(); sky = new T.DataTexture(px, SKY_W, SKY_H, T.RGBAFormat, T.FloatType);
    sky.mapping = T.EquirectangularReflectionMapping; sky.flipY = false; sky.needsUpdate = true; skyKey = key;
    return sky;
  }

  // what it draws: the world less what it cannot, with real ocean geometry; put back by the function it returns
  function prepare(B, o, ground, cam, t, L) {
    const hidden = [], was = { env: B.scene.environment, bg: B.scene.background, fog: B.scene.fog, envI: B.scene.environmentIntensity, bgI: B.scene.backgroundIntensity };
    B.scene.traverse(n => { if (!n.visible) return;
      if (n === B.sky || n.isPoints || n.isLine || n.isSprite || n.isInstancedMesh || (n.isMesh && n.material?.isShaderMaterial)) { n.visible = false; hidden.push(n); } });
    const ocean = o.ground === 'ocean' ? OceanPath.snapshot(B,o,cam,ground) : {items:[],key:''};
    const crops=o.ground==='field'?FieldPath.snapshot(B,o,cam,ground,t,L):{items:[],key:''};
    for(const m of [...ocean.items,...crops.items]) B.scene.add(m);
    const photo = B.scene.background?.isTexture && o.hdri;
    if (!photo) { const pic = skyPicture(B, o); B.scene.environment = pic; B.scene.background = pic; B.scene.environmentIntensity = 1; B.scene.backgroundIntensity = 1;
      B.scene.environmentRotation.set(0, 0, 0); B.scene.backgroundRotation.set(0, 0, 0); }
    B.scene.fog = null;
    const restore=()=>{ for (const n of hidden) n.visible = true; for(const m of [...ocean.items,...crops.items]) if(m.parent)m.parent.remove(m);
      B.scene.environment = was.env; B.scene.background = was.bg; B.scene.fog = was.fog; B.scene.environmentIntensity = was.envI; B.scene.backgroundIntensity = was.bgI; };
    return {restore,key:ocean.key+'|'+crops.key};
  }

  // the film camera as a real one: its lens's f-stop and where it is focused, for depth of field
  function lensOf(cam, o) {
    const c = new T.PhysicalCamera(cam.fov, cam.aspect, cam.near, cam.far);
    c.position.copy(cam.position); c.quaternion.copy(cam.quaternion); c.updateMatrixWorld(); c.updateProjectionMatrix();
    const dof = cam.userData.dof ?? o.dof;
    c.focusDistance = cam.userData.focus ?? (o.focus > 0 ? o.focus * M : (cam.userData.d || 1000));
    c.fStop = dof > 0 ? Math.max(1, 22 / (1 + (dof / 100) * 14)) : 64; c.apertureBlades = 7;
    const optical = World.optics(cam,o);
    c.userData.planarFocus=!!optical;
    if (optical) {
      c.filmGauge=optical.filmGauge; c.fStop=optical.fStop;
      c.focusDistance=optical.focus*M; c.apertureBlades=0;
    }
    return c;
  }

  World.pathLens = lensOf;

  // Up to SAMPLES samples of the world at T into the renderer's canvas; true once they are all in.
  function trace(L, o, t, B, cam, W, H, samples, budgetMs) {
    const R = World.renderer, p = tracer();
    World.applyFilmResponse(R, o);
    if (R.domElement.width !== W || R.domElement.height !== H) R.setSize(W, H, false);
    const ground = -(+o.eye || 1.7) * M, prepared = prepare(B, o, ground, cam, t, L), c = lensOf(cam, o);
    try {
      for (const tracer of [p._pathTracer,p._lowResPathTracer]) tracer.material.uniforms.riptidePlanarFocus.value=c.userData.planarFocus?1:0;
      const sk = JSON.stringify(o) + '|' + World.version + '|' + B.propsKey + '|' + prepared.key + '|' + B.keys.land + '|' + (B.members || []).map(m => m.matrixWorld.elements.join()).join() + '|' + t;
      const ck = [c.position.toArray(), c.quaternion.toArray(), c.fov, c.focusDistance, c.bokehSize, c.apertureBlades, c.userData.planarFocus, W, H].join();
      // (made people are drawn by shaders of their own: plain meshes stand in for them here)
      if (sk !== sceneKey) { const back = typeof Human !== 'undefined' && Human?.solid ? Human.solid(B.scene, B.scene, 14000) : null; const plain = fourColours(B.scene); try { p.setScene(B.scene, c); } finally { plain(); back?.(); } sceneKey = sk; camKey = ck; }
      else if (ck !== camKey) { p.setCamera(c); camKey = ck; }
      const until = performance.now() + budgetMs;
      do { p.renderSample(); } while (p.samples < samples && performance.now() < until);
      return p.samples >= samples;
    } finally { prepared.restore(); }
  }
  const on = o => o.render === 'path' && !!World.renderer;

  // a whole frame, every sample, for an export (World.prepareFrame calls this)
  World.traceFrame = async (L, o, t, B, cam, W, H, samples) => {
    sceneKey = '';     // a frame of its own, from its first sample
    while (!trace(L, o, t, B, cam, W, H, samples, 40)) await new Promise(r => setTimeout(r, 0));
  };

  // the scene editor: a Path traced view that clears up while you watch
  let viewing = false, lastDone = false;
  SceneEd.extras.push({
    mount(where) {
      if (where.querySelector('[data-pt]')) return;
      const seg = document.createElement('div'); seg.className = 'seg'; seg.dataset.pt = '1';
      seg.innerHTML = '<button data-ptv="0" class="on" title="Draw it fast">Preview</button><button data-ptv="1" title="Follow the light bounce by bounce: real shadows, reflections, glass and focus, clearing up over its samples">Path traced</button>';
      seg.onclick = e => { const b = e.target.closest('[data-ptv]'); if (!b) return; viewing = b.dataset.ptv === '1'; lastDone = false; sceneKey = '';
        for (const x of seg.children) x.classList.toggle('on', x === b); SceneEd.redraw(); };
      where.appendChild(seg);
    },
    busy: () => viewing && !lastDone,
    tracing: () => viewing,
    render(L, o, t, B, cam, W, H) {
      if (!viewing || !World.renderer) return false;
      lastDone = trace(L, o, t, B, cam, W, H, Math.max(1, Math.round(+o.samples || 128)), 30);
      return true;
    },
    helpers: () => !viewing,
  });
  return { trace, get samples() { return pt?.samples || 0; } };
})();
