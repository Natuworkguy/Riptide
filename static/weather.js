// Snow and the northern lights in a 3D world (its World section). Snowfall fills the air round the camera with
// flakes that drift down, sway and go with the Wind, lit by the sky (Flake size % makes them bigger, as wet snow,
// or smaller, as powder). Northern lights % hangs curtains of light in the sky, rippling and folding slowly, green
// low down going to violet at their tops (Lights hue° turns them to other colours); they show only once the sun is
// down, brightest on a dark night. Both are worked out from the world's time alone, so scrubbing and exports show
// the same thing.
(() => {
  const T = window.RiptideThree; if (!T || typeof World === 'undefined') return;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const NOISE = `float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    float vn(vec2 p) { vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3. - 2. * f); return mix(mix(h21(i), h21(i + vec2(1, 0)), u.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), u.x), u.y); }`;
  // ----- snow: soft round flakes in a box that goes where the camera goes -----
  function flakes(n = 30000) {
    const pos = new Float32Array(n * 3); let s = 17; const r = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
    for (let i = 0; i < n * 3; i++) pos[i] = r();
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3));
    const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, fog: false,
      uniforms: { uTime: { value: 0 }, uCam: { value: new T.Vector3() }, uGround: { value: 0 }, uWind: { value: 0 }, uSize: { value: 1 }, uCol: { value: new T.Color(1, 1, 1) }, uPx: { value: 900 } },
      vertexShader: `uniform float uTime, uGround, uWind, uSize, uPx; uniform vec3 uCam; varying float vA;
        void main() { vec3 box = vec3(40., 20., 40.) * 100.; float fall = 70. + position.z * 90.;
          vec3 p = vec3(position.x * box.x + uWind * 70. * uTime, mod(position.y * box.y - uTime * fall, box.y), position.z * box.z);
          // each flake sways as it falls, its own way
          p.x += sin(uTime * (.6 + position.y) + position.z * 40.) * 30.; p.z += cos(uTime * (.5 + position.x) + position.y * 30.) * 30.;
          p.x = mod(p.x - uCam.x + box.x / 2., box.x) + uCam.x - box.x / 2.; p.z = mod(p.z - uCam.z + box.z / 2., box.z) + uCam.z - box.z / 2.; p.y += uGround;
          vec4 mv = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp(uSize * (1.2 + position.x * 1.6) * uPx / -mv.z, 1., 48.);
          vA = smoothstep(4000., 150., -mv.z) * smoothstep(5., 40., -mv.z) * (.55 + .45 * position.y); }`,
      fragmentShader: `uniform vec3 uCol; varying float vA; void main() { float d = length(gl_PointCoord - .5); gl_FragColor = vec4(uCol, vA * smoothstep(.5, .15, d)); }` });
    const pts = new T.Points(g, m); pts.frustumCulled = false; pts.renderOrder = 5; return pts;
  }
  // ----- the northern lights: a ring of curtains high in the sky round the camera -----
  function curtains() {
    const g = new T.CylinderGeometry(60000, 60000, 26000, 256, 1, true);
    const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, side: T.DoubleSide, blending: T.AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uOn: { value: 0 }, uLow: { value: new T.Color(.15, 1, .5) }, uHigh: { value: new T.Color(.75, .25, .85) } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `uniform float uTime, uOn; uniform vec3 uLow, uHigh; varying vec2 vUv; ${NOISE}
        void main() { float u = vUv.x, v = vUv.y, t = uTime;
          // the curtains' folds wander slowly round the sky; their lower hem ripples; fine rays run up them
          float fold = vn(vec2(u * 14., t * .05)) * .7 + vn(vec2(u * 41., t * .11 + 7.)) * .3;
          float band = smoothstep(.28, .7, fold) * (.6 + .4 * vn(vec2(u * 6. + 3., t * .03)));
          float hem = .08 + .32 * (vn(vec2(u * 22., t * .15)) * .7 + vn(vec2(u * 70., t * .3 + 5.)) * .3);
          float rise = smoothstep(hem, hem + .12, v) * pow(clamp(1. - (v - hem) / (1. - hem), 0., 1.), 1.6);
          float rays = .45 + .55 * pow(vn(vec2(u * 420., v * 3. - t * .4)), 1.5);
          vec3 col = mix(uLow, uHigh, smoothstep(.3, .95, v));
          gl_FragColor = vec4(col * band * rise * rays * uOn, 1.); }` });
    const c = new T.Mesh(g, m); c.frustumCulled = false; c.renderOrder = -1; return c;
  }
  if (typeof LIVE !== 'undefined') Object.assign(LIVE.ops, {
    world_weather: a => {
      const L = S.layers.find(l => l.type === 'world' && (a?.world == null || String(l.id) === String(a.world) || l.name === a.world));
      if (!L) throw new Error(a?.world == null ? 'There is no 3D world' : `No world ${JSON.stringify(a.world)}`);
      const R = { snowfall: [0, 100], flake_size: [10, 500], northern_lights: [0, 300], lights_hue: [-360, 360], rain: [0, 100], wet: [0, 100], wind: [-100, 100] };
      for (const [k2, [lo, hi]] of Object.entries(R)) if (a[k2] != null && !(+a[k2] >= lo && +a[k2] <= hi)) throw new Error(`${k2} is ${lo} to ${hi}`);
      commit(); const set = { snowfall: a.snowfall, flake: a.flake_size, aurora: a.northern_lights, auroraHue: a.lights_hue, rain: a.rain, wet: a.wet, wind: a.wind };
      for (const [k2, v] of Object.entries(set)) if (v != null) { delete L.keys[k2]; L.p[k2] = +v; } refresh(true);
      return { ok: true, world: L.name, snowfall: L.p.snowfall ?? 0, northern_lights: L.p.aurora ?? 0, rain: L.p.rain ?? 0, sky: L.p.sky };
    },
  });
  const hsl = (h, s, l) => new T.Color().setHSL(((h % 360) + 360) % 360 / 360, s, l);
  World.stageHooks.push(({ B, o, t, ground, cam, k }) => {
    // dark enough for the lights: a night sky (its light is the moon), or any sky once the sun is down
    const sun = World.sunDir(o), dark = ['night', 'violet', 'space'].includes(o.sky) ? 1 : clamp((.1 - sun.y) / .2, 0, 1);
    // snow
    const snow = clamp(+o.snowfall || 0, 0, 100);
    if (snow > 0 && !B.snowFx) { B.snowFx = flakes(); B.scene.add(B.snowFx); }
    if (B.snowFx) { B.snowFx.visible = snow > 0; const u = B.snowFx.material.uniforms; u.uTime.value = t; u.uCam.value.copy(cam.position); u.uGround.value = ground; u.uWind.value = +o.wind || 0;
      u.uSize.value = clamp(+o.flake || 100, 10, 500) / 100; u.uPx.value = (S.h * (k || 1)) / (2 * Math.tan((cam.fov || 40) * Math.PI / 360)) * .9;
      // flakes as bright as the light round them: white in the day, a cold grey under a night sky
      const lit = ['night', 'violet', 'city', 'space'].includes(o.sky) ? .45 : .25 + .75 * clamp(sun.y * 3 + .3, 0, 1); u.uCol.value.setRGB(lit * .97, lit * .98, lit);
      B.snowFx.geometry.setDrawRange(0, Math.round(snow * 300)); }
    // the northern lights
    const au = clamp(+o.aurora || 0, 0, 300) / 100;
    if (au > 0 && !B.auroraFx) { B.auroraFx = curtains(); B.scene.add(B.auroraFx); }
    if (B.auroraFx) { B.auroraFx.visible = au > 0 && dark > 0; B.auroraFx.position.set(cam.position.x, ground + 8000 + 13000, cam.position.z);
      const u = B.auroraFx.material.uniforms, hue = +o.auroraHue || 0; u.uTime.value = t; u.uOn.value = au * dark * .9;
      u.uLow.value.copy(hsl(140 + hue, .9, .55)); u.uHigh.value.copy(hsl(295 + hue, .7, .55)); }
  });
})();
