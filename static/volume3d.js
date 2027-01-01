// Shadowed single scattering, in scene space. Unlike the older screen-space
// radial rays, every sample looks toward the actual light's depth map. Walls,
// mullions and moving props therefore cast shadows into the mist even if they
// and the lamp aren't visible to the camera. Composited in linear HDR before
// bloom, lens effects and tone mapping. The same pass is used by still export.
(() => {
  const T = window.RiptideThree;
  const U = (value) => ({ value });
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  // A compare-enabled fallback for disabled lights. On Three r186 PCF uses
  // depthTexture (not the shadow target's RGBA color texture).
  const fallback = new T.DepthTexture(1, 1, T.UnsignedIntType);
  fallback.compareFunction = T.LessEqualCompare;
  const fragment = `
    uniform sampler2D tDiffuse, tDepth;
    uniform highp sampler2DShadow uSunMap, uSpotMap;
    uniform mat4 uProjInv, uCamWorld, uSunMatrix, uSpotMatrix;
    uniform vec3 uEye, uSunDir, uSunColor, uSpotPos, uSpotDir, uSpotColor;
    uniform vec2 uSunTexel, uSpotTexel;
    uniform float uDensity, uReach, uAnisotropy, uSunOn, uSpotOn, uCone, uPenumbra;
    varying vec2 vUv;
    // HG phase density (isotropic normalized to 1, with energy normalization).
    float phase(float c) {
      float g = uAnisotropy;
      return (1. - g*g) / pow(max(.025, 1. + g*g - 2.*g*c), 1.5);
    }
    // Hardware comparison performs bilinear PCF; three taps smooth thin shadows.
    float visibleTo(sampler2DShadow shadowTex, mat4 shadowMatrix, vec3 p, vec2 texel) {
      vec4 q = shadowMatrix * vec4(p, 1.);
      if (q.w <= 0.) return 0.;
      vec3 uv = q.xyz / q.w;
      // Outside the valid light frustum there is no reliable sampled light.
      if (any(lessThan(uv, vec3(0.))) || any(greaterThan(uv, vec3(1.)))) return 0.;
      uv.z -= .000025;
      return (texture(shadowTex, uv) * 2.
            + texture(shadowTex, uv + vec3(texel * vec2(.85, .45), 0.))
            + texture(shadowTex, uv - vec3(texel * vec2(.85, .45), 0.))) * .25;
    }
    void main() {
      vec4 base = texture2D(tDiffuse, vUv);
      float depth = texture2D(tDepth, vUv).x;
      vec4 v = uProjInv * vec4(vUv * 2. - 1., (depth >= 1. ? .5 : depth) * 2. - 1., 1.);
      v /= v.w;
      vec3 delta = (uCamWorld * vec4(v.xyz, 1.)).xyz - uEye;
      vec3 ray = normalize(delta);
      // Metres, integrated only to the first opaque surface or to the mist horizon.
      float dist = depth >= 1. ? uReach : min(length(delta) * .01, uReach);
      const int N = 64;
      float ds = dist / float(N);
      float a = 1. - exp(-uDensity * ds);
      // Stable ordered stratification, not random over time: no flickering frames.
      // Low amplitude dither breaks up screen-wide marching bands.
      float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
      vec3 inscatter = vec3(0.);
      float tr = 1.;
      float solarPhase = phase(dot(ray, uSunDir));
      for (int i = 0; i < N; i++) {
        vec3 p = uEye + ray * (100. * ds * (float(i) + .25 + .5*jitter));
        vec3 lit = vec3(0.);
        if (uSunOn > 0.) {
          float vis = visibleTo(uSunMap, uSunMatrix, p, uSunTexel);
          lit += uSunColor * vis * solarPhase;
        }
        if (uSpotOn > 0.) {
          vec3 toLight = uSpotPos - p;
          float d = max(length(toLight), 1.);
          vec3 L = toLight / d;
          float cone = dot(-L, uSpotDir);
          float falloff = smoothstep(uCone, max(uCone + .0001, uPenumbra), cone);
          if (falloff > 0.) {
            float vis = visibleTo(uSpotMap, uSpotMatrix, p, uSpotTexel);
            // Three's punctual light power follows inverse square in canvas units.
            lit += uSpotColor * falloff * vis * phase(dot(ray,L)) / max(100., d*d);
          }
        }
        // First-order scattering + Beer-Lambert extinction. No screen-brightness
        // heuristic or added glow on the wrong side of a physical obstruction.
        inscatter += tr * a * lit * .09;
        tr *= 1. - a;
      }
      gl_FragColor = vec4(base.rgb * tr + inscatter, base.a);
    }`;
  function volumePass() {
    const uniforms = {
      tDiffuse: U(null), tDepth: U(null), uSunMap: U(fallback), uSpotMap: U(fallback),
      uProjInv: U(new T.Matrix4()), uCamWorld: U(new T.Matrix4()), uSunMatrix: U(new T.Matrix4()), uSpotMatrix: U(new T.Matrix4()),
      uEye: U(new T.Vector3()), uSunDir: U(new T.Vector3()), uSunColor: U(new T.Color()),
      uSpotPos: U(new T.Vector3()), uSpotDir: U(new T.Vector3()), uSpotColor: U(new T.Color()),
      uSunTexel: U(new T.Vector2()), uSpotTexel: U(new T.Vector2()),
      uDensity: U(0), uReach: U(20), uAnisotropy: U(.4), uSunOn: U(0), uSpotOn: U(0), uCone: U(0), uPenumbra: U(1),
    };
    const pass = new T.ShaderPass(new T.ShaderMaterial({ uniforms, depthTest: false, depthWrite: false,
      vertexShader: 'varying vec2 vUv; void main() { vUv=uv; gl_Position=projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: fragment }));
    pass.enabled = false;
    const render = pass.render.bind(pass);
    // Bind the maps after the primary RenderPass populates them, including on
    // the very first frame and when a shadow atlas changes size.
    pass.render = (renderer, write, read, dt, mask) => {
      const u = pass.uniforms;
      u.tDepth.value = read.depthTexture;
      function bind(light, name) {
        const tex = light?.shadow?.map?.depthTexture;
        const ready = !!(light?.castShadow && light.intensity > 0 && tex && tex.compareFunction != null);
        u['u'+name+'On'].value = ready ? 1 : 0;
        u['u'+name+'Map'].value = ready ? tex : fallback;
        if (!ready) return;
        u['u'+name+'Matrix'].value.copy(light.shadow.matrix);
        u['u'+name+'Texel'].value.set(1/tex.image.width, 1/tex.image.height);
        u['u'+name+'Color'].value.copy(light.color).multiplyScalar(light.intensity);
      }
      bind(pass.sun, 'Sun'); bind(pass.spot, 'Spot');
      // A shadow sampler must be bound to a texture whose GL compare mode
      // actually exists. Reuse a live compare texture for the inactive uniform.
      // If there is no valid light map, skip the pass (no traced source).
      const haveSun = !!u.uSunOn.value, haveSpot = !!u.uSpotOn.value;
      pass.needsSwap = haveSun || haveSpot;
      if (!pass.needsSwap) return;
      if (!haveSun) u.uSunMap.value = u.uSpotMap.value;
      if (!haveSpot) u.uSpotMap.value = u.uSunMap.value;

      if (pass.sun) u.uSunDir.value.setFromMatrixPosition(pass.sun.matrixWorld).sub(pass.sun.target.getWorldPosition(new T.Vector3())).normalize();
      if (pass.spot) {
        pass.spot.getWorldPosition(u.uSpotPos.value);
        pass.spot.target.getWorldPosition(u.uSpotDir.value).sub(u.uSpotPos.value).normalize();
        u.uCone.value = Math.cos(pass.spot.angle); u.uPenumbra.value = Math.cos(pass.spot.angle * (1-pass.spot.penumbra));
      }
      render(renderer, write, read, dt, mask);
    };
    return pass;
  }
  function configureVolume(pass, B, cam, o) {
    pass.enabled = Number(o.volume) > 0;
    if (!pass.enabled) { pass.sun = pass.spot = null; return; }
    const u = pass.uniforms;
    cam.updateMatrixWorld();
    u.uProjInv.value.copy(cam.projectionMatrixInverse); u.uCamWorld.value.copy(cam.matrixWorld);
    u.uEye.value.setFromMatrixPosition(cam.matrixWorld);
    u.uDensity.value = .16 * clamp(+o.volume || 0, 0, 100) / 100;
    u.uReach.value = clamp(+o.volumeReach || 20, 2, 60);
    u.uAnisotropy.value = clamp(+(o.volumeAnisotropy ?? 40) || 0, 0, 80) / 100;
    pass.sun = B.sun;
    pass.spot = null;
    // Bound shader cost: use the highest-power shadow-casting practical spot.
    // No unoccluded fallback contribution from lights of other types in preview.
    B.scene.traverseVisible(n => {
      if (n.isSpotLight && n.castShadow && n.intensity > (pass.spot?.intensity || 0)) pass.spot = n;
    });
  }
  // An editable, self-contained lighting study: the window is an actual
  // opening with opaque wooden mullions, never a painted background.
  const box = (id, at, size, color, finish = 'plaster') => ({ id, name: id, type: 'box', at, size, color, finish });
  World.PRESETS.cinema = {
    label: 'Cinematic window study',
    hint: 'An atmospheric writing room, real window shadows and a slow camera move',
    p: { sky: 'space', sunPower: 0, ground: 'none', fog: 0, haze: 0, dust: 0, eye: 1.7,
      volume: 56, volumeReach: 15, volumeAnisotropy: 48, exposure: .25, filmResponse: 'agx', bloom: 8, grain: 5, fringe: 0,
      ao: 22, dof: 0, lens: 30, render: 'preview', letterbox: 'none' },
    objects: dur => [
      box('floor',[0,-.12,0],[8,.24,10],'#4e4941','wood'),
      box('ceiling',[0,4.15,0],[8,.3,10],'#716d61'),
      box('left wall',[-4,2,0],[.25,4,10],'#635f56'),
      box('right wall',[4,2,0],[.25,4,10],'#635f56'),
      box('upper wall',[0,3.65,-3.55],[8,1.1,.25],'#93897a'),
      box('lower wall',[0,.36,-3.55],[8,.72,.25],'#93897a'),
      box('left panel',[-3.3,2,-3.55],[1.4,2.6,.25],'#93897a'),
      box('right panel',[1.95,2,-3.55],[4.1,2.6,.25],'#93897a'),
      ...[-2.62,-1.35,-.08].map((x,i)=>box('mullion'+i,[x,2,-3.56],[.1,2.6,.2],'#37302b','wood')),
      ...[.75,1.5,2.25,3.28].map((y,i)=>box('transom'+i,[-1.35,y,-3.56],[2.6,.12,.22],'#37302b','wood')),
      box('window sill',[-1.35,.72,-3.45],[2.75,.13,.5],'#554332','wood'),
      box('writing table',[.4,.85,-.1],[1.65,.1,.82],'#6f4428','wood'),
      ...[-.35,1.15].flatMap((x,i)=>[-.46,.26].map((z,j)=>box('leg'+i+j,[x,.4,z],[.095,.8,.095],'#6f4428','wood'))),
      {id:'book',name:'Open book',type:'book',at:[.2,.91,-.18],turn:[0,25,0]},
      {id:'pot',name:'Ceramic cup',type:'cylinder',at:[.83,1.04,-.15],size:[.14,.27,1],finish:'ceramic',color:'#b16b47'},
      {id:'desk-lamp',name:'Desk lamp',type:'lamp',kind:'table',at:[-.2,.9,-.44],color:'#526847'},
      {id:'sun',name:'Window light',type:'light',light:'spot',at:[-2.5,4.9,-7],turn:[25,15,0],angle:36,soft:30,
        color:'#fff3d9',power:12000},
      {id:'cam',name:'Dolly camera',type:'camera',at:[1.1,1.65,4.6],turn:[0,8,0],lens:30,
        keys:{at:[{t:0,v:[1.1,1.65,4.6]},{t:dur,v:[.65,1.65,4.15]}]}},
    ],
    shots:[{t:0,cam:'cam'}],
  };
  World.volumePass = volumePass;
  World.configureVolume = configureVolume;
})();
