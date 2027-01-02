// ---------- 3D worlds ----------
// A world layer is a whole place to film: a sky with a sun and clouds, the ground (an ocean that can throw up a
// breaking wave, a field of wheat, desert dunes or a studio floor), the air between (fog and dust in the light), and
// props built from parts with worn, brushed, coated or glassy finishes. Its sun lights everything and casts shadows,
// and it is filmed through a lens: depth of field, bloom, film grain and colour fringing, before the layer's own
// grade. 3D shapes and models above a world layer stand inside it, lit and shadowed by it.
// Units are canvas pixels, as for every 3D layer, and a metre is 100 of them: a world's numbers are in metres.
// Everything moves with time alone, so a frame looks the same however it is reached, in the preview or an export.
const World = (() => {
  const T = window.RiptideThree, M = 100;
  // Three's derivative bump perturbation is undefined at projected
  // seams/grazing silhouettes where dFdx or dFdy has zero length, or the
  // tangent determinant vanishes. In the HDR composer those invalid
  // normals become white pinpricks that the physical lens/bloom spreads.
  // Fall back ONLY for singular samples; retain the actual authored bump
  // gradient and the original HDR lighting on every regular surface.
  if (T?.ShaderChunk?.bumpmap_pars_fragment) {
    const chunk = T.ShaderChunk.bumpmap_pars_fragment;
    const start = 'vec3 vSigmaX = normalize( dFdx( surf_pos.xyz ) );', end = 'return normalize( abs( fDet ) * surf_norm - vGrad );';
    if (chunk.includes(start) && chunk.includes(end)) {
      T.ShaderChunk.bumpmap_pars_fragment = chunk.replace(start, `vec3 dx = dFdx( surf_pos.xyz ), dy = dFdy( surf_pos.xyz );
        float dx2 = dot(dx, dx), dy2 = dot(dy, dy);
        if (!(dx2 > 1e-16 && dx2 < 1e30 && dy2 > 1e-16 && dy2 < 1e30)) return surf_norm;
        vec3 vSigmaX = dx * inversesqrt(dx2);`)
        .replace('vec3 vSigmaY = normalize( dFdy( surf_pos.xyz ) );', 'vec3 vSigmaY = dy * inversesqrt(dy2);')
        .replace('vec3 vGrad = sign( fDet ) * ( dHdxy.x * R1 + dHdxy.y * R2 );', `if (!(abs(fDet) > 1e-6 && abs(fDet) < 1.001)) return surf_norm;
        vec3 vGrad = sign( fDet ) * ( dHdxy.x * R1 + dHdxy.y * R2 );`)
        .replace(end, `vec3 perturbed = abs(fDet) * surf_norm - vGrad;
        float n2 = dot(perturbed, perturbed);
        if (!(n2 > 1e-16 && n2 < 1e30)) return surf_norm;
        return perturbed * inversesqrt(n2);`);
    }
  }
  const R = () => R3D._;
  // how a world is laid out on the frame: through a lens, or all round for 360 video and VR, on a planetarium's dome, or
  // as a little planet (pano.js)
  const PROJS = [['flat', 'Through the lens'], ['sphere', '360 all round'], ['dome', 'Dome, 180° up'], ['planet', 'Little planet'], ['vr180', 'VR180, 3D in front']];
  const LETTERBOXES = [['none', 'None'], ['2.39', '2.39 : 1 (scope)'], ['2', '2 : 1'], ['1.85', '1.85 : 1']];
  // how the world is drawn, for animated films (filmlook.js)
  const LOOKS = [['natural', 'Natural'], ['feature', 'Animated feature: soft light, rim light, rich colour'], ['toon', 'Cel shaded: flat shades, ink lines'], ['painted', 'Painted: brush strokes on paper'], ['outline', 'Outlined: lit as it is, ink lines round the shapes']];
  const RENDERS = [['preview', 'Preview: fast'], ['path', 'Path traced: real light'], ['native', 'Photoreal: rendered natively']];
  const SKIES = [['sunset', 'Golden hour'], ['day', 'Clear day'], ['dusk', 'Dusk'], ['haze', 'Hazy'], ['overcast', 'Overcast'],
    ['night', 'Night'], ['city', 'City night (no stars, cloud lit by the streets)'], ['studio', 'Studio'],
    ['violet', 'Violet night (a pink glow low down)'], ['ember', 'Ember (a red glow, as underground fire)'], ['torch', 'Torchlit dark (warm, almost black)'], ['sulfur', 'Sulfur haze (yellow-green)'], ['space', 'Space (stars all round, no horizon)']];
  // first person: what the eye's own hands are doing
  const HANDS = [['none', 'Out of sight'], ['relaxed', 'Relaxed, low'], ['reach', 'Reaching forward'], ['spread', 'Arms out (falling, flying)'], ['palms', 'Looking at the palms']];
  const GROUNDS = [['ocean', 'Ocean'], ['field', 'Wheat field'], ['desert', 'Desert'], ['mountains', 'Mountain road'], ['glacier', 'Glacier'], ['floor', 'Studio floor'], ['none', 'None']];
  // sky palettes: the zenith, the horizon, the sun, clouds where the sun reaches them and where it does not
  const PALETTE = {
    sunset: { zen: '#8c5228', hor: '#ffae55', sun: '#ffc47a', lit: '#ffd497', shade: '#5c2f18', disk: 1, power: 1.4 },
    day: { zen: '#2d6fd8', hor: '#bdd7f0', sun: '#fff4e2', lit: '#ffffff', shade: '#8f9db0', disk: 1, power: 1.6 },
    dusk: { zen: '#1a2350', hor: '#e2788a', sun: '#ff9466', lit: '#ff9f8a', shade: '#3d2f55', disk: 1, power: .9 },
    haze: { zen: '#7f9a9e', hor: '#cfd2c2', sun: '#fff0d2', lit: '#f1ece0', shade: '#8d948e', disk: .5, power: 1.1 },
    overcast: { zen: '#8a8f96', hor: '#c6c9cc', sun: '#e9e9e9', lit: '#d9dadc', shade: '#8a8d92', disk: 0, power: .55 },
    night: { zen: '#03050d', hor: '#16203d', sun: '#a9bbff', lit: '#3a4466', shade: '#0b0f1c', disk: .6, power: .35 },
    // a city's night: no stars, low cloud glowing a dull orange-brown from the street lights below it
    city: { zen: '#0a0a0d', hor: '#3a2b24', sun: '#ffcf9a', lit: '#3a3030', shade: '#0e0c0d', disk: 0, power: .3 },
    studio: { zen: '#25272d', hor: '#5b5d66', sun: '#ffffff', lit: '#000000', shade: '#000000', disk: 0, power: 1.8 },
    // moody worlds: dark overhead, a strong colour low down that the haze and fog take on
    violet: { zen: '#12061a', hor: '#b83c8a', sun: '#ff9ad5', lit: '#7a2a66', shade: '#1a0820', disk: 0, power: .45 },
    ember: { zen: '#140303', hor: '#a3170d', sun: '#ff6a3a', lit: '#5a120c', shade: '#120202', disk: 0, power: .5 },
    torch: { zen: '#050302', hor: '#3a220f', sun: '#ffb060', lit: '#2a1a0c', shade: '#060403', disk: 0, power: .3 },
    sulfur: { zen: '#121103', hor: '#8a861c', sun: '#f5e66a', lit: '#4a4510', shade: '#141203', disk: 0, power: .6 },
    // space: black all round, lit by a far sun that shows no disk
    space: { zen: '#010103', hor: '#04050b', sun: '#ffffff', lit: '#000000', shade: '#000000', disk: 0, power: 1.2 },
  };
  const FIELDS = ['todOn', 'tod', 'todLat', 'todMonth', 'todNorth', 'sky', 'hdri', 'hdriTurn', 'hdriPower', 'sunEl', 'sunAz', 'sunPower', 'clouds', 'wind', 'gravity',
    'ground', 'groundColor', 'floorFinish', 'water', 'waves', 'chop', 'swell', 'curl', 'waveDist', 'waveAngle', 'plants', 'grass', 'grassH', 'sway', 'swayLoop',
    'peaks', 'snow', 'trees', 'road', 'glacierRelief',
    'pass', 'passProp', 'passNear', 'passFar',
    'fog', 'haze', 'hazeFall', 'hazeGlow', 'volume', 'volumeReach', 'volumeAnisotropy', 'dust', 'eye', 'pov', 'hands', 'bob', 'sleeve', 'heading', 'pitch', 'travel', 'lens', 'focus', 'dof', 'aperture', 'exposure', 'filmResponse', 'bloom', 'grain', 'fringe', 'ao', 'render', 'proj', 'stereo', 'eyes', 'conv', 'style', 'ink', 'rim', 'samples', 'pace', 'clock', 'shutter', 'letterbox', 'boxed', 'godrays', 'flare', 'star', 'streaks', 'rain', 'rainPools', 'wet', 'snowfall', 'flake', 'aurora', 'auroraHue', 'objects', 'shots'];
  const DEFAULTS = { todOn: false, tod: 15, todLat: 40, todMonth: 6, todNorth: 0, pass: '', passProp: '', passNear: 0, passFar: 0, hdri: '', hdriTurn: 0, hdriPower: 100, floorFinish: '', sky: 'sunset', sunEl: 8, sunAz: 10, sunPower: 100, clouds: 45, wind: 4, gravity: 9.81, ground: 'ocean', groundColor: '#8a6a45',
    water: '#0b4a46', waves: .6, chop: 50, swell: 0, curl: .5, waveDist: 45, waveAngle: -20, plants: '#c09a48', grass: 60, grassH: .9, sway: 3, swayLoop: false,
    peaks: 900, snow: 62, trees: 70, road: 7, glacierRelief: 'procedural',
    fog: 8, haze: 0, hazeFall: 250, hazeGlow: 60, volume: 0, volumeReach: 20, volumeAnisotropy: 40, dust: 0, eye: 1.7, pov: false, hands: 'reach', bob: 0, sleeve: '#1f2833', heading: 0, pitch: 0, travel: 0, lens: 35, focus: 0, dof: 0, aperture: 0, exposure: 0, filmResponse: 'legacy', bloom: 30, grain: 15, fringe: 10, ao: 0, render: 'preview', proj: 'flat', stereo: 'none', eyes: 6.4, conv: 0, style: 'natural', ink: 100, rim: 60, samples: 128, pace: 100, clock: '', shutter: 0, letterbox: 'none', boxed: false, godrays: 0, flare: 0, star: 0, streaks: 0, rain: 0, rainPools: false, wet: 0, snowfall: 0, flake: 100, aurora: 0, auroraHue: 0 };
  const LABELS = { todOn: 'Time of day', tod: 'Hour', todLat: 'Latitude°', todMonth: 'Month', todNorth: 'North at°', pass: 'Pass', passProp: 'Matte of', passNear: 'Nearest m', passFar: 'Farthest m', hdri: 'Sky photo', hdriTurn: 'Photo turn°', hdriPower: 'Photo light %', floorFinish: 'Ground finish', sky: 'Sky', sunEl: 'Sun height°', sunAz: 'Sun around°', sunPower: 'Sun %', clouds: 'Clouds %', wind: 'Wind m/s', gravity: 'Gravity m/s²',
    ground: 'Ground', groundColor: 'Ground colour', water: 'Water', waves: 'Waves m', chop: 'Chop %', swell: 'Breaker m', curl: 'Curl',
    waveDist: 'Breaker at m', waveAngle: 'Breaker turn°', plants: 'Plants', grass: 'Plants %', grassH: 'Plant height m', sway: 'Sway m/s', swayLoop: 'Loop sway',
    peaks: 'Peaks m', snow: 'Snow line %', trees: 'Pines %', road: 'Road width m', glacierRelief: 'Mountain shape',
    pov: 'First person', hands: 'Hands', bob: 'Head bob %', sleeve: 'Sleeves',
    fog: 'Fog', haze: 'Height fog', hazeFall: 'Fog thins over m', hazeGlow: 'Sun in fog %', volume: 'Volumetric mist %', volumeReach: 'Mist reach m', volumeAnisotropy: 'Forward scatter %', dust: 'Dust', eye: 'Eye height m', heading: 'Look around°', pitch: 'Look up°', travel: 'Travel m', lens: 'Lens mm',
    focus: 'Focus m', dof: 'Depth of field (legacy)', aperture: 'Aperture f/ (0: legacy)', exposure: 'Exposure', filmResponse: 'Film response', bloom: 'Bloom', grain: 'Grain', fringe: 'Fringe', ao: 'Contact shade', render: 'Render', proj: 'Projection', stereo: 'Stereo 3D', eyes: 'Eyes cm apart', conv: 'Screen at m', style: 'Look', ink: 'Ink lines %', rim: 'Rim light %', samples: 'Samples', pace: 'World speed %', clock: 'Clock starts at s', boxed: 'In its box', shutter: 'Motion blur°', letterbox: 'Letterbox', godrays: 'Light shafts', flare: 'Lens flare', star: 'Sunstar', streaks: 'Light streaks', rain: 'Rain', rainPools: 'Rain pools', wet: 'Wet ground', snowfall: 'Snowfall', flake: 'Flake size %', aurora: 'Northern lights %', auroraHue: 'Lights hue°' };
  const COLORS = ['groundColor', 'water', 'plants', 'sleeve'];
  const NUMBERS = FIELDS.filter(k => !['todOn', 'pass', 'passProp', 'sky', 'ground', 'glacierRelief', 'objects', 'shots', 'swayLoop', 'rainPools', 'hdri', 'floorFinish', 'render', 'proj', 'stereo', 'style', 'filmResponse', 'letterbox', 'boxed', 'pov', 'hands', ...COLORS].includes(k));
  const GROUPS = [['World', ['todOn', 'tod', 'todLat', 'todMonth', 'todNorth', 'hdri', 'hdriTurn', 'hdriPower', 'sky', 'sunEl', 'sunAz', 'sunPower', 'clouds', 'wind', 'gravity', 'fog', 'haze', 'hazeFall', 'hazeGlow', 'volume', 'volumeReach', 'volumeAnisotropy', 'dust', 'rain', 'rainPools', 'wet', 'snowfall', 'flake', 'aurora', 'auroraHue']],
    ['Ground', ['ground', 'groundColor', 'floorFinish', 'water', 'waves', 'chop', 'swell', 'curl', 'waveDist', 'waveAngle', 'plants', 'grass', 'grassH', 'sway', 'swayLoop', 'peaks', 'snow', 'trees', 'road', 'glacierRelief']],
    ['Lens', ['render', 'proj', 'stereo', 'eyes', 'conv', 'pass', 'passProp', 'passNear', 'passFar', 'style', 'ink', 'rim', 'samples', 'pace', 'clock', 'shutter', 'letterbox', 'boxed', 'godrays', 'flare', 'star', 'streaks', 'eye', 'pov', 'hands', 'bob', 'sleeve', 'heading', 'pitch', 'travel', 'lens', 'focus', 'dof', 'aperture', 'exposure', 'filmResponse', 'bloom', 'grain', 'fringe', 'ao']]];
  const STEP = { tod: .25, todMonth: 1, gravity: .1, waves: .05, curl: .01, grassH: .05, eye: .05, focus: .01, aperture: .1, exposure: .05 };
  const deg = v => (+v || 0) * Math.PI / 180;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  // Apply on every staged shot: the shared renderer must not inherit the
  // previous world's tone-map choice. AgX gently compresses bright saturation
  // and highlights in scene-linear HDR, before the display-space film effects.
  function applyFilmResponse(renderer, o) {
    if (!renderer) return;
    renderer.toneMapping = o.filmResponse === 'agx' ? T.AgXToneMapping : T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = Math.pow(2, +o.exposure || 0);
  }
  const lin = hex => new T.Color(typeof hex === 'string' && hex[0] === '#' ? hex : '#808080');
  // which settings a world's ground and sky use: the rest are not shown for it
  function shows(k, o, keyed) {
    // the time of day: its settings once it is on, and then the sun and the sky are its own
    const tod = o.todOn === true || o.todOn === 'true';
    if (['tod', 'todLat', 'todMonth', 'todNorth'].includes(k)) return tod;
    if (k === 'sunEl' || k === 'sunAz') return !tod || keyed;
    if (k === 'todOn') return !o.hdri;
    if (['water', 'waves', 'chop', 'swell'].includes(k)) return o.ground === 'ocean';
    if (['curl', 'waveDist', 'waveAngle'].includes(k)) return o.ground === 'ocean' && (o.swell > 0 || keyed);
    if (['plants', 'grass', 'grassH', 'sway', 'swayLoop'].includes(k)) return o.ground === 'field';
    if (k === 'glacierRelief') return o.ground === 'glacier';
    if (['peaks', 'snow'].includes(k)) return ['mountains', 'glacier'].includes(o.ground);
    if (['trees', 'road'].includes(k)) return o.ground === 'mountains';
    // rain gathering into puddles: on land, once it rains
    if (k === 'rainPools') return (+o.rain > 0 || keyed || !!o.rainPools) && o.ground !== 'ocean' && o.ground !== 'none';
    if (k === 'groundColor') return o.ground !== 'ocean' && o.ground !== 'none';
    if (k === 'clouds') return o.sky !== 'studio' && !o.hdri;
    // gravity: once something in the world is simulated (see simworld.js)
    if (k === 'gravity') return keyed || +o.gravity !== 9.81 || !!World.simulates?.(o);
    if (k === 'hdriTurn' || k === 'hdriPower') return !!o.hdri;
    if (k === 'floorFinish') return o.ground === 'floor' || o.ground === 'desert' || o.ground === 'field';
    if (k === 'focus') return o.dof > 0 || o.aperture > 0 || keyed;
    // snow and the northern lights (weather.js): their settings once they are on
    if (k === 'flake') return +o.snowfall > 0 || keyed;
    if (k === 'auroraHue') return +o.aurora > 0 || keyed;
    // two eyes: in 3D through the lens, or VR180; the screen's distance only through the lens
    if (k === 'eyes') return (o.stereo && o.stereo !== 'none') || o.proj === 'vr180' || keyed;
    if (k === 'conv') return (o.stereo && o.stereo !== 'none' && (!o.proj || o.proj === 'flat')) || keyed;
    if (k === 'stereo') return !o.proj || o.proj === 'flat' || (o.stereo && o.stereo !== 'none');
    if (k === 'hazeFall' || k === 'hazeGlow') return o.haze > 0 || keyed;
    if (k === 'volumeReach' || k === 'volumeAnisotropy') return +o.volume > 0 || keyed;
    if (k === 'samples') return o.render === 'path' || o.render === 'native';
    // a render pass (passes.js): the matte's prop, and the depth's range
    if (k === 'passProp') return o.pass === 'matte';
    if (k === 'passNear' || k === 'passFar') return o.pass === 'depth';
    if (k === 'hands' || k === 'bob' || k === 'sleeve') return o.pov === true || o.pov === 'true';
    return true;
  }

  // ----- the time of day: where the sun is at an hour, a latitude and a month, and night falling -----
  // The sun's height and bearing from the hour (local solar time), the latitude and the month (its declination at the
  // middle of that month); north is towards the world's far side, turned by North at. Below the horizon the sky
  // keeps its twilight to 6 degrees down, then passes to night between 6 and 12 as the stars come out, lit by a full
  // moon opposite the sun.
  const smooth = (a, b, x) => { const u = clamp((x - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };
  function dayNight(o) {
    if (!o || o._tod || !(o.todOn === true || o.todOn === 'true') || o.hdri) return o;
    const h = (((+o.tod || 0) % 24) + 24) % 24, lat = deg(clamp(+o.todLat || 0, -89, 89)), day = Math.round((clamp(Math.round(+o.todMonth || 6), 1, 12) - .5) * 30.44);
    const dec = deg(23.44) * Math.sin(2 * Math.PI * (284 + day) / 365), H = deg(15 * (h - 12));
    const el = Math.asin(clamp(Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(H), -1, 1)) * 180 / Math.PI;
    const az = (Math.atan2(-Math.sin(H), Math.tan(dec) * Math.cos(lat) - Math.sin(lat) * Math.cos(H)) * 180 / Math.PI + 360) % 360 + (+o.todNorth || 0);
    return { ...o, _tod: true, sky: o.sky === 'haze' ? 'haze' : 'day', sunEl: +el.toFixed(3), sunAz: +az.toFixed(3), _night: smooth(-6, -12, el), _stars: smooth(-3, -12, el), _moon: { el: Math.max(8, -el), az: az + 180 } };
  }

  // ----- a seeded random, so a world is the same every time it is drawn -----
  function rng(seed) { let s = seed >>> 0 || 1; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; }

  // ----- GLSL shared by the sky, the water and the ground -----
  const NOISE = `
    float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3. - 2. * f);
      return mix(mix(h21(i), h21(i + vec2(1, 0)), u.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), u.x), u.y); }
    float fbm(vec2 p) { float a = .5, s = 0.; mat2 r = mat2(1.6, 1.2, -1.2, 1.6); for (int i = 0; i < 6; i++) { s += a * vnoise(p); p = r * p; a *= .5; } return s; }
    float fbm3(vec2 p) { float a = .5, s = 0.; mat2 r = mat2(1.6, 1.2, -1.2, 1.6); for (int i = 0; i < 3; i++) { s += a * vnoise(p); p = r * p; a *= .5; } return s; }
    float h31(vec3 p) { p=fract(p*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z); }
    float noise3(vec3 p) {
      vec3 i=floor(p),f=fract(p),u=f*f*(3.-2.*f);
      return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),u.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),u.x),u.y),
        mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),u.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),u.x),u.y),u.z);
    }
    float cloudNoise(vec3 p) { return (noise3(p)*.66+noise3(p*2.07+vec3(5.2,7.9,3.2))*.34); }`;
  const SKY = `
    uniform vec3 uSunDir, uZen, uHor, uSun, uLit, uShade;
    uniform float uClouds, uTime, uWind, uStars, uDisk, uFog, uPhys;
    uniform sampler2D uAir, uCloudAtlas;
    uniform float uCloudAtlasReady;
    float cloudField(vec2 p,int layer){vec4 v=texture2D(uCloudAtlas,p/64.);if(layer==0)return v.r;if(layer==1)return v.g;if(layer==2)return v.b;return v.a;}
    vec3 skyAir(vec3 d) {
      // the air worked out for where the sun is (airSky): round the sky across, from the horizon up
      vec2 uv = vec2(atan(d.x, -d.z) / 6.2831853 + .5, sqrt(asin(clamp(d.y, 0., 1.)) / 1.5707963));
      vec3 a = texture2D(uAir, uv).rgb;
      return d.y < 0. ? mix(a, a * .55, clamp(-d.y * 5., 0., 1.)) : a;
    }
    vec3 skyPal(vec3 d) {
      float y = max(d.y, 0.), mu = max(dot(d, uSunDir), 0.);
      vec3 c = mix(uHor, uZen, pow(y, .5));
      c += uSun * (pow(mu, 8.) * .22 + pow(mu, 64.) * .45) * (.35 + .65 * uDisk);
      if (d.y < 0.) c = mix(uHor, uHor * .55, clamp(-d.y * 5., 0., 1.));
      return c;
    }
    // between the two as night falls (the time of day), one or the other otherwise
    vec3 skyBase(vec3 d) { if (uPhys > .999) return skyAir(d); if (uPhys < .001) return skyPal(d); return mix(skyPal(d), skyAir(d), uPhys); }
    vec3 skyColor(vec3 d,float solarDisc) {
      vec3 c = skyBase(d);
      float mu = dot(d, uSunDir);
      c += uSun * smoothstep(.99982, .99994, mu) * uDisk * solarDisc * (uPhys > .5 ? 9. * step(0., d.y) : 40.);
      if (uClouds > .001 && d.y > .002) {
        // Approximate a finite cloud deck by integrating horizontal
        // slices back-to-front. Each altitude samples a different part of
        // the world-anchored density field; low sunlight lights the rims.
        float up=max(d.y,.012),horizon=smoothstep(.025,.18,d.y);
        vec2 wind=vec2(1.,.4)*uTime*uWind*.001;
        if(uCloudAtlasReady>.5){
          float threshold=.78-uClouds*.25;
          // Atlas Y is Blender world +Y = editor world -Z. Four altitude
          // samples are continuous in wind and identical field coordinates.
          vec2 direction=vec2(d.x,-d.z),sunPlane=vec2(uSunDir.x,-uSunDir.z);
          float solarUp=max(.16,uSunDir.y);
          for(int layer=0;layer<4;layer++){
            float h=3.15-float(layer)*.55,altitude=(h-1.5)/1.65;
            float weight=layer==0?.65:layer==1?.95:layer==2?1.:.8;
            vec2 q=direction/up*h+wind;
            float low=threshold+altitude*altitude*.035-(1.-weight)*.01;
            float density=smoothstep(low-.021,low+.031,cloudField(q,layer))*weight;
            float alpha=(1.-exp(-density*.89/max(up,.065)))*horizon;
            float distance=layer==0?.22:.55/solarUp;
            float shade=smoothstep(low-.07,low+.10,cloudField(q+sunPlane*distance,max(0,layer-1)));
            float lit=clamp(exp(-shade*(.9+.65/solarUp))*(.66+.12*altitude)+.16+pow(max(mu,0.),14.)*(1.-density)*.27,0.,1.);
            c=mix(c,mix(uShade*.63,uLit*2.4,lit),alpha);
          }
        }else{
        float threshold=.675-uClouds*.265;
        for(int layer=0;layer<3;layer++){
          float h=3.15-float(layer)*.825,altitude=(h-1.5)/1.65;
          vec2 q=d.xz/up*h+wind;
          vec3 v=vec3(q,h*1.35)+vec3(8.7,6.2,3.5);
          float broad=cloudNoise(v*.17);
          float n=cloudNoise(v*.92+vec3(7.4,2.1,5.3));
          float billow=(1.-abs(n*2.-1.))*.78;
          float weather=cloudNoise(v*.045+vec3(2.2,5.9,1.3));
          float body=broad*.66+billow*.34+(noise3(v*3.3)-.5)*.09+(weather-.5)*mix(.46,.16,smoothstep(.72,.95,uClouds));
          float low=threshold+altitude*altitude*.065;
          float density=smoothstep(low-.04,low+.045,body)*mix(.8,.68,altitude);
          float optical=density*.89/max(up,.065);
          float alpha=(1.-exp(-optical))*horizon;
          float shadow=cloudNoise((v+vec3(uSunDir.xz,max(.08,uSunDir.y))*.5)*.72);
          float light=exp(-smoothstep(low-.08,low+.14,shadow)*3.1);
          float lit=clamp(light*(.66+.2*altitude)+.095+pow(max(mu,0.),14.)*(1.-density)*.27,0.,1.);
          vec3 cc=mix(uShade*.63,uLit*2.4,lit);
          c=mix(c,cc,alpha);
          }
        }
      }
      // stars: cells on the sky's sphere itself (not a plane projected to the horizon, which stretched them into
      // dashes), each a soft round point around a jittered centre, so they stay round at any aspect and camera move
      if (uStars > 0. && (d.y > 0. || uStars > 1.5)) { vec3 q = normalize(d) * 160., g = floor(q), f = q - g;
        vec2 k = g.xy + g.z * vec2(37.1, 17.3); float on = step(.94, h21(k));
        vec3 ctr = .3 + .4 * vec3(h21(k + 3.), h21(k + 5.), h21(k + 9.));
        float r = length(f - ctr), s = on * smoothstep(.16, .02, r) * (.35 + .65 * h21(k + 7.));
        c += vec3(s) * (uStars > 1.5 ? 1. : uStars * smoothstep(0., .3, d.y)); }
      return c;
    }
    vec3 skyColor(vec3 d){return skyColor(d,1.);}
    // the colour of the air at the horizon in direction d: what fog fades to
    vec3 hazeColor(vec3 d) { return skyBase(normalize(vec3(d.x, .03, d.z))); }
    vec3 fogged(vec3 col, vec3 at) {
      vec3 v = at - cameraPosition; float dist = length(v) / 100.;
      float f = 1. - exp(-dist * uFog);
      return mix(col, hazeColor(normalize(v)), f);
    }`;

  // ----- the air: a sky worked out from where the sun is -----
  // Sunlight scattered by the air's molecules (Rayleigh: blue overhead, orange then red low down, where its path through
  // the air is long) and by haze (Mie: the bright glow round the sun), dimmed by ozone (which keeps twilight's zenith
  // blue), and cut off by the Earth's own shadow once the sun has set: so the sky is the colour of its moment, from
  // noon to the pink band over the blue shadow after sunset. Worked out once per sun position into a small picture of
  // the sky above the horizon, which the shaders read, and into the colours of the light the rest of the world takes.
  const AIR = { R0: 6371e3, R1: 6471e3, rl: [5.802e-6, 13.558e-6, 33.1e-6], oz: [.65e-6, 1.881e-6, .085e-6],
    mie: 3.996e-6, mieExt: 4.44e-6, hr: 8e3, hm: 1.2e3, g: .8, sun: 20 };
  // ozone lies in a layer about 25 km up, thickest there and gone 15 km either side
  const ozone = h => Math.max(0, 1 - Math.abs(h - 25e3) / 15e3);
  const AIR_W = 96, AIR_H = 40;
  // optical depth (air, haze, ozone) from point p along unit d out to space, or null when the Earth is in the way
  function airDepth(px, py, pz, dx, dy, dz, n = 8) {
    const pp = px * px + py * py + pz * pz, b = px * dx + py * dy + pz * dz, g = b * b - (pp - AIR.R0 * AIR.R0);
    if (g > 0 && -b - Math.sqrt(g) > 0) return null;
    const far = -b + Math.sqrt(Math.max(0, b * b - (pp - AIR.R1 * AIR.R1))), ds = far / n;
    let r = 0, m = 0, o = 0;
    for (let i = 0; i < n; i++) {
      const s = (i + .5) * ds, x = px + dx * s, y = py + dy * s, z = pz + dz * s, h = Math.sqrt(x * x + y * y + z * z) - AIR.R0;
      r += Math.exp(-h / AIR.hr) * ds; m += Math.exp(-h / AIR.hm) * ds; o += ozone(h) * ds;
    }
    return [r, m, o];
  }
  // what light gets through that much air and haze, per colour
  function airThrough(r, m, o, haze) {
    return [0, 1, 2].map(k => Math.exp(-(AIR.rl[k] * r + AIR.oz[k] * o + AIR.mieExt * haze * m)));
  }
  // the light reaching an eye H metres up, looking along unit d, with the sun along unit s
  function airLook(d, s, haze, h = 2, n = 16) {
    let [dx, dy, dz] = d; if (dy < .001) { dy = .001; const l = Math.hypot(dx, dy, dz); dx /= l; dy /= l; dz /= l; }
    const oy = AIR.R0 + h, b = oy * dy, far = -b + Math.sqrt(b * b - (oy * oy - AIR.R1 * AIR.R1));
    const mu = dx * s[0] + dy * s[1] + dz * s[2], g = AIR.g;
    const pr = 3 / (16 * Math.PI) * (1 + mu * mu);
    const pm = 3 / (8 * Math.PI) * ((1 - g * g) * (1 + mu * mu)) / ((2 + g * g) * Math.pow(1 + g * g - 2 * g * mu, 1.5));
    let vr = 0, vm = 0, vo = 0; const sr = [0, 0, 0], sm = [0, 0, 0];
    for (let i = 0; i < n; i++) {
      // steps closer together near the eye: the near air is what colours most of what is seen
      const f0 = i / n, f1 = (i + 1) / n, t = far * ((f0 + f1) / 2) ** 2, dt = far * (f1 * f1 - f0 * f0);
      const x = dx * t, y = oy + dy * t, z = dz * t, hh = Math.sqrt(x * x + y * y + z * z) - AIR.R0;
      const dr = Math.exp(-hh / AIR.hr) * dt, dm = Math.exp(-hh / AIR.hm) * dt;
      vr += dr; vm += dm; vo += ozone(hh) * dt;
      const l = airDepth(x, y, z, s[0], s[1], s[2]); if (!l) continue;
      const T = airThrough(vr + l[0], vm + l[1], vo + l[2], haze);
      for (let k = 0; k < 3; k++) { sr[k] += T[k] * dr; sm[k] += T[k] * dm; }
    }
    return [0, 1, 2].map(k => AIR.sun * (sr[k] * AIR.rl[k] * pr + sm[k] * AIR.mie * haze * pm));
  }
  // the sun's own light where it arrives, H metres up: none once the Earth is in the way
  function airSun(s, haze, h = 2) {
    const l = airDepth(0, AIR.R0 + h, 0, s[0], s[1], s[2], 24);
    return l ? airThrough(l[0], l[1], l[2], haze).map(v => v * AIR.sun) : [0, 0, 0];
  }
  const lum = c => .2126 * c[0] + .7152 * c[1] + .0722 * c[2];
  // the whole sky above the horizon, as a picture: across, all the way round; up, from the horizon (where the colour
  // changes fastest, so it gets more of the rows) to straight up. And the light the world is lit by, all scaled by one
  // exposure, as a photographer would: a dusk sky is far darker than noon, but not black.
  function airSky(el, az, haze, h = 2) {
    const e = el * Math.PI / 180, a = az * Math.PI / 180, s = [Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)];
    const px = new Float32Array(AIR_W * AIR_H * 4);
    let sum = 0, wsum = 0;
    for (let j = 0; j < AIR_H; j++) {
      const v = (j + .5) / AIR_H, up = v * v * Math.PI / 2, cu = Math.cos(up), su = Math.sin(up);
      for (let i = 0; i < AIR_W; i++) {
        const az2 = ((i + .5) / AIR_W - .5) * 2 * Math.PI, d = [Math.sin(az2) * cu, su, -Math.cos(az2) * cu];
        const c = airLook(d, s, haze, h), o = (j * AIR_W + i) * 4;
        px[o] = c[0]; px[o + 1] = c[1]; px[o + 2] = c[2]; px[o + 3] = 1;
        const w = cu * v; sum += lum(c) * w; wsum += w;
      }
    }
    // a dark sky is shown brighter, as a photographer exposes for it, but not all the way: dusk stays dusk
    const key = Math.max(1e-6, sum / wsum), expose = Math.min(h > 2e4 ? 3 : 12, Math.pow(.2 / key, .75));
    for (let i = 0; i < px.length; i += 4) { px[i] *= expose; px[i + 1] *= expose; px[i + 2] *= expose; }
    const look = (up, az2) => airLook([Math.sin(az2) * Math.cos(up), Math.sin(up), -Math.cos(az2) * Math.cos(up)], s, haze, h).map(v => v * expose);
    const sun = airSun(s, haze, h).map(v => v * expose), high = airSun(s, haze, Math.max(h, 8000)).map(v => v * expose);
    return { px, expose, key, sun, high, zen: look(Math.PI / 2, 0), hor: look(.02, a), anti: look(.02, a + Math.PI), side: look(.02, a + Math.PI / 2) };
  }
  // the skies worked out this way, and how hazy each one's air is; the others keep their painted colours
  const AIR_HAZE = { sunset: 1, day: .8, dusk: .7, haze: 3 };
  const airMade = new Map();
  function airFor(o) {
    const haze = AIR_HAZE[o.sky]; if (!haze || o.hdri) return null;
    // seen from the eye's height, in steps (a third of a doubling) from 50 m up: the sky darkens towards space
    const eye = Math.max(0, +o.eye || 0), step = eye < 50 ? 0 : Math.round(Math.log2(eye / 50) * 3) / 3, h = eye < 50 ? 2 : 50 * 2 ** step;
    const el = clamp(+o.sunEl || 0, -10, 90), az = +o.sunAz || 0, key = `${o.sky}|${el.toFixed(1)}|${az.toFixed(1)}|${step}`;
    let a = airMade.get(key); if (a) return a;
    a = airSky(el, az, haze, Math.min(h, 99e3));
    const half = new Uint16Array(a.px.length);
    for (let i = 0; i < half.length; i++) half[i] = T.DataUtils.toHalfFloat(Math.min(a.px[i], 6e4));
    a.tex = new T.DataTexture(half, AIR_W, AIR_H, T.RGBAFormat, T.HalfFloatType);
    a.tex.wrapS = T.RepeatWrapping; a.tex.wrapT = T.ClampToEdgeWrapping; a.tex.magFilter = a.tex.minFilter = T.LinearFilter; a.tex.needsUpdate = true;
    if (airMade.size >= 24) { const first = airMade.keys().next().value; airMade.get(first).tex.dispose(); airMade.delete(first); }
    airMade.set(key, a); return a;
  }
  // the colours the world is lit and hazed by: from the air worked out for the sun, or the sky's painted palette
  function look(o) {
    // night falling (the time of day): the sunlit air and the moonlit night, mixed as the sun goes down
    if (o._night > 0 && o._moon) {
      const D = look({ ...o, _night: 0 }), N = look({ ...o, sky: 'night', sunEl: o._moon.el, sunAz: o._moon.az, _night: 0 }), w = o._night, mx = (a, b) => a.clone().lerp(b, w);
      const elevM = clamp(Math.sin(deg(o._moon.el)) * 4 + .15, 0, 1), phys = D.air ? .2 + .9 * D.light : .35 + .9 * clamp(sunDir({ ...o, _night: 0 }).y * 4 + .15, 0, 1) * D.power;
      return { air: D.air, airMix: D.air ? 1 - w : 0, pal: w > .5 ? N.pal : D.pal, zen: mx(D.zen, N.zen), hor: mx(D.hor, N.hor), fog: mx(D.fog, N.fog), sunTint: N.sunTint, skySun: mx(D.skySun, N.skySun),
        lit: mx(D.lit, N.lit), shade: mx(D.shade, N.shade), light: D.light * (1 - w) + N.light * w, power: D.power * (1 - w) + N.power * w, disk: D.disk * (1 - w) + N.disk * w, uLight: phys * (1 - w) + (.35 + .9 * elevM * N.power) * w };
    }
    const pal = PALETTE[o.sky] || PALETTE.sunset, air = airFor(o), c = v => new T.Color(v[0], v[1], v[2]);
    if (!air) {
      const elev = clamp(sunDir(o).y * 4 + .15, 0, 1), sun = lin(pal.sun);
      return { air: null, pal, zen: lin(pal.zen), hor: lin(pal.hor), fog: lin(pal.hor).lerp(sun, .15), sunTint: sun, skySun: sun.clone().multiplyScalar(pal.power),
        lit: lin(pal.lit), shade: lin(pal.shade), light: pal.power * elev, power: pal.power, disk: pal.disk };
    }
    const sunL = lum(air.sun), top = Math.max(air.sun[0], air.sun[1], air.sun[2], 1e-6);
    const hor = c(air.hor).add(c(air.side).multiplyScalar(2)).add(c(air.anti)).multiplyScalar(.25);
    return { air, pal, zen: c(air.zen), hor, fog: c(air.side).lerp(c(air.hor), .3), sunTint: sunL > 1e-4 ? c(air.sun.map(v => v / top)) : c([1, .6, .4]),
      skySun: c(air.sun).multiplyScalar(.09), lit: c(air.high).multiplyScalar(.06), shade: c(air.zen).multiplyScalar(1.2).add(c(air.side).multiplyScalar(.3)),
      light: Math.min(1.6, sunL / 11), power: 1, disk: 1 };
  }

  function skyUniforms() {
    return { uSunDir: { value: new T.Vector3(0, .2, -1).normalize() }, uZen: { value: new T.Color() }, uHor: { value: new T.Color() },
      uSun: { value: new T.Color() }, uLit: { value: new T.Color() }, uShade: { value: new T.Color() }, uClouds: { value: .4 },
      uTime: { value: 0 }, uWind: { value: 4 }, uStars: { value: 0 }, uDisk: { value: 1 }, uFog: { value: 0 },
      uPhys: { value: 0 }, uAir: { value: null },uCloudAtlas:{value:null},uCloudAtlasReady:{value:0} };
  }

  // ----- the sky dome -----
  function skyMesh(uniforms) {
    const mat = new T.ShaderMaterial({ uniforms, side: T.BackSide, depthWrite: false, fog: false,
      vertexShader: `varying vec3 vP; void main() { vec4 w = modelMatrix * vec4(position, 1.); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; gl_Position.z = gl_Position.w; }`,
      fragmentShader: `${NOISE}${SKY} varying vec3 vP; void main() { vec3 d = normalize(vP - cameraPosition);
        // kept inside what a half-float target holds: the sun's disk is brighter than that, and a reflection caught
        // of it (a car's paint) would turn to infinity, then to holes that bloom spreads over the whole picture
        gl_FragColor = vec4(clamp(skyColor(d), 0., 2e4), 1.); }` });
    const m = new T.Mesh(new T.SphereGeometry(1, 64, 32), mat); m.frustumCulled = false; m.renderOrder = -10; m.scale.setScalar(5e5);
    return m;
  }

  // ----- the ocean: waves summed (Gerstner), near the camera finely, out to the horizon coarsely -----
  const WAVES = `
    uniform float uWaves,uChop,uGround,uWaveQ;
    ${OceanSpectrum.glsl()}
    // Evaluate the directionally spread spectrum at mesh vertices. Gradient
    // and crest coverage are interpolated to fragments; capillary normals
    // below handle finer detail, rather than evaluating the spectrum per pixel.
    vec3 sea(vec2 p,float t,float far,out vec2 shift,out float foam){
      float h=0.,comp=0.,oldComp=0.,oldH=0.,variance=0.;vec2 g=vec2(0.);shift=vec2(0.);
      float jxx=1.,jzz=1.,jxz=0.,fade=1.-smoothstep(100.,400.,far);
      float amplitude=clamp(uWaves,0.,6.);
      for(int i=0;i<NW;i++){
        vec4 w=wave(i);float k=6.2831853/w.z,omega=sqrt(9.8*k);
        float a=amplitude*w.w*(i>=SWELL?uChop:1.)*(1.-smoothstep(.22,.48,(.12+.065*far)/w.z));if(a<1e-9)continue;variance+=.5*a*a/max(amplitude*amplitude,1e-12);
        float ph=k*dot(w.xy,p)-omega*t+wavePhase(i),sp=sin(ph),cp=cos(ph);
        float harmonic=.45*a*min(k*a,.28);
        h+=a*sp+harmonic*(2.*sp*sp-1.);
        g+=k*w.xy*(a*cp+4.*harmonic*sp*cp);
        shift+=w.xy*a*uWaveQ*cp;comp+=uWaveQ*a*k*sp;
        float squeeze=uWaveQ*a*k*sp*fade;jxx-=squeeze*w.x*w.x;jzz-=squeeze*w.y*w.y;jxz-=squeeze*w.x*w.y;
        float last=sin(ph+omega*.6);oldComp+=uWaveQ*a*k*last;oldH+=a*last+harmonic*(2.*last*last-1.);
      }
      if(amplitude>1e-8){
        float skew=.075*min(amplitude,1.5),n=h/amplitude,oldN=oldH/amplitude;
        float raw=n*n-variance;
        if(raw>-1.&&raw<3.)g*=1.+2.*skew*n/amplitude;
        h+=skew*clamp(raw,-1.,3.);oldH+=skew*clamp(oldN*oldN-variance,-1.,3.);
      }
      float physicalComp=comp/max(uWaveQ,1e-8),oldPhysical=oldComp/max(uWaveQ,1e-8);
      foam=amplitude>1e-8&&uChop>1e-8?max(smoothstep(.32,.72,physicalComp)*smoothstep(.55,1.65,h/amplitude),
        smoothstep(.40,.80,oldPhysical)*smoothstep(.55,1.65,oldH/amplitude)*.35)*min(uChop*1.25,1.):0.;
      // Pull the derivative through the horizontal displacement Jacobian.
      g=vec2(jzz*g.x-jxz*g.y,jxx*g.y-jxz*g.x)/max(.045,jxx*jzz-jxz*jxz);
      return vec3(h,g);
    }`;
  const WATER_FRAG = `
    uniform vec3 uWater; uniform float uLight; uniform sampler2D uFoamAtlas;
    varying vec3 vW; varying float vH, vThin, vFoam, vCurl; varying vec3 vN;
    void main() {
      vec2 p = vW.xz / 100.; vec3 V = normalize(cameraPosition - vW); float dist = length(cameraPosition - vW) / 100.;
      vec3 N=normalize(vN); // actual interpolated surface gradient
      // ripples: two drifting layers of small bumps, fading out with distance
      float fd=exp(-dist/60.);
      float footprint=max(length(dFdx(p)),length(dFdy(p)));
      float coarseAA=1.-smoothstep(.075,.30,footprint),fineAA=1.-smoothstep(.025,.11,footprint);
      vec2 q = p * 3.1 + uTime * vec2(.3, .2), q2 = p * 7.3 - uTime * vec2(.2, .35);
      float e = .02;
      vec2 rg=coarseAA*vec2(fbm3(q+vec2(e,0))-fbm3(q-vec2(e,0)),fbm3(q+vec2(0,e))-fbm3(q-vec2(0,e)))/(2.*e)
              + .5*fineAA*vec2(fbm3(q2+vec2(e,0))-fbm3(q2-vec2(e,0)),fbm3(q2+vec2(0,e))-fbm3(q2-vec2(0,e)))/(2.*e);
      #ifdef BREAKER
        // on a standing face the ripples run across it
        vec3 t1 = normalize(cross(N, vec3(0., 1., 0.)) + vec3(1e-4)), t2 = normalize(cross(t1, N));
        vec2 qb = vec2(dot(vW, t1), dot(vW, t2)) / 100. * vec2(2.2, 3.4) + uTime * vec2(.1, .5);
        vec2 rb = vec2(fbm3(qb + vec2(e, 0)) - fbm3(qb - vec2(e, 0)), fbm3(qb + vec2(0, e)) - fbm3(qb - vec2(0, e))) / (2. * e);
        N = normalize(N + (t1 * rb.x + t2 * rb.y) * .22);
      #else
        N = normalize(N + vec3(-rg.x, 0., -rg.y) * .14 * (.4 + uChop) * (.25 + .75 * fd));
      #endif
      float ndv = max(dot(N, V), 0.);
      float F = .02 + .98 * pow(1. - ndv, 5.);
      vec3 Rf = reflect(-V, N); Rf.y = abs(Rf.y);
      vec3 refl=mix(skyColor(Rf,0.),skyBase(Rf),.12+.18*clamp(uChop,0.,1.))*.8;
      #ifdef BREAKER
        refl = mix(skyBase(Rf), refl, .35) * .6;
      #endif
      // the water itself: deep, lighter where a wave stands up, lit through where the sun shines into it
      vec3 deep = uWater * uLight * .55, light = (uWater * 1.9 + vec3(.01, .06, .05)) * uLight;
      float up = clamp(vH * .35 + .35, 0., 1.);
      #ifdef BREAKER
        up = .45 + vThin * .55;
      #endif
      float through = pow(max(dot(-V, uSunDir), 0.), 3.) * (.3 + up);
      vec3 body = mix(deep, light, up * .6) + uSun * light * through * .9;
      #ifdef BREAKER
        body = mix(deep, light, .2 + vThin * .5) + uSun * light * through * vThin * .9 + uHor * uLight * .05;
      #endif
      #ifdef BREAKER
        // the thin lip of a breaking wave glows with the sun behind it
        float back = pow(max(dot(-V, uSunDir) * .5 + .5, 0.), 2.);
        float lump = .55 + .45 * fbm3(vec2(vW.x / 100. * .12, vFoam * 1.7 + vW.z / 100. * .05));
        body += (uWater * 3. + vec3(.05, .3, .24)) * uLight * smoothstep(.2, .9, vThin) * lump * (.15 + 1.7 * back);
        F *= 1. - vThin * .6;
      #endif
      vec3 col = mix(body, refl, F);
      // the sun on the water: its reflection, and glints that come and go
      float spec=pow(max(dot(Rf,uSunDir),0.),mix(mix(1300.,300.,clamp(uChop,0.,1.)),170.,smoothstep(.08,.42,footprint)));
      // World-space capillary glints move continuously. No random change
      // every sixth of a second, which caused flicker in animated shots.
      vec2 gp = vW.xz / 100. * 22. + uTime * vec2(.17,-.11);
      vec2 cell = floor(gp), fp = fract(gp) - .5;
      float glint = step(.985, h21(cell)) * (1.-smoothstep(0.,.14,length(fp))) * pow(max(dot(Rf, uSunDir), 0.), 35.) * fd*fineAA;
      col += uSun * (spec*mix(18.,9.,clamp(uChop,0.,1.))+glint*.8) * uDisk;
      // foam on the crests, and on a breaking wave's face
      // Native Y is the negative of Riptide Z; both sample the same field.
      vec2 foamDrift=vec2(p.x,-p.y)+uTime*vec2(.16,.06);
      vec2 foamMicro=texture2D(uFoamAtlas,foamDrift/2.).rg;
      float bubbles=foamMicro.r,foamPatch=foamMicro.g;
      float foam=smoothstep(.29,.73,vFoam)*(.10+.90*foamPatch)*bubbles+smoothstep(.85,.995,vFoam)*foamPatch*.23;
      #ifdef BREAKER
        foam = 0.;
        // streaks of foam pulled down the face, and whitewater where the lip lands
        float streak = fbm(vec2(vFoam * 2.4 + vW.x / 100. * .02, vW.x / 100. * .35) * vec2(5., 1.));
        foam = max(foam, smoothstep(.5, .68, streak) * smoothstep(.5, .62, vFoam) * smoothstep(.95, .8, vFoam) * smoothstep(.15, .6, vCurl));
        foam = max(foam, smoothstep(.55, .7, fbm(vW.xz / 100. * .6)) * smoothstep(.78, .86, vFoam) * smoothstep(.95, .88, vFoam) * smoothstep(.6, .9, vCurl));
        foam = max(foam, smoothstep(.85, 1., vThin) * .9 * smoothstep(.2, .6, vCurl));
      #endif
      col = mix(col, (uSun * .7 + uHor * .6) * uLight * 1.2, clamp(foam, 0., 1.));
      gl_FragColor = vec4(fogged(col, vW), 1.);
    }`;
  function oceanMesh(uniforms) {
    uniforms.uFoamAtlas.value=OceanSpectrum.foamTexture(T);
    // Same single-centre radial grid as the native surface. No repeated
    // centre vertices or degenerate first-ring triangles.
    const grid=OceanSpectrum.grid(172,192),pos=new Float32Array(grid.count*3);
    for(let i=0;i<grid.count;i++){pos[i*3]=grid.px[i]*M;pos[i*3+2]=grid.pz[i]*M}
    const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(pos,3));g.setIndex(new T.BufferAttribute(grid.indices,1));
    const mat = new T.ShaderMaterial({ uniforms, fog: false,
      vertexShader: `${WAVES} uniform float uTime; varying vec3 vW; varying float vH, vThin, vFoam, vCurl; varying vec3 vN;
        void main() { vec3 w = vec3(position.x + cameraPosition.x, uGround, position.z + cameraPosition.z);
          float far=length(position.xz)/100.;vec2 sh;float crest;vec3 s=sea(w.xz/100.,uTime,far,sh,crest);
          w.y+=(s.x-far*far/(2.*6371000.)*smoothstep(500.,1000.,far))*100.;w.xz+=sh*100.*(1.-smoothstep(100.,400.,far));vH=s.x;vW=w;vN=normalize(vec3(-s.y,1.,-s.z));vThin=0.;vFoam=crest;vCurl=0.;
          gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.); }`,
      fragmentShader: `${NOISE}${SKY}${WAVES}${WATER_FRAG}` });
    const m = new T.Mesh(g, mat); m.frustumCulled = false; m.receiveShadow = false; return m;
  }

  // ----- a breaking wave: a wall of water along its crest, its lip thrown forward as it curls -----
  // Its shape across (forward and up, in units of its height): the back, the crest, the face, and the lip from the crest.
  const cr = (p0, p1, p2, p3, t) => { const t2 = t * t, t3 = t2 * t;
    return .5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3); };
  function bodyProfile(c, n) {
    const P = [[-3.4, -.12], [-1.7, .35], [-.7, .8], [-.12, 1 + .04 * c], [.1 - .06 * c, .93], [.24 - .14 * c, .68], [.5 - .18 * c, .34], [1.0, .04], [1.6, -.16]];
    const out = [];
    for (let i = 0; i < n; i++) { const f = i / (n - 1) * (P.length - 1), s = Math.min(P.length - 2, Math.floor(f)), t = f - s;
      const a = P[Math.max(0, s - 1)], b = P[s], d = P[s + 1], e = P[Math.min(P.length - 1, s + 2)];
      out.push([cr(a[0], b[0], d[0], e[0], t), cr(a[1], b[1], d[1], e[1], t), i / (n - 1)]); }
    return out;
  }
  function lipProfile(c, n) {
    const len = .12 + 1.35 * c, th = .15 + 1.95 * c, Rr = len / Math.max(.05, th), u0 = -.12, v0 = 1 + .04 * c, out = [];
    for (let i = 0; i < n; i++) { const f = i / (n - 1), ph = -.15 + f * th;
      out.push([u0 + Rr * (Math.sin(ph) + Math.sin(.15)), v0 - Rr * (1 - Math.cos(ph)) + Rr * (1 - Math.cos(.15)), f]); }
    return out;
  }
  function breakerGeometry(H, curl) {
    const NX = 150, NB = 44, NL = 22, span = 150, pos = [], thin = [], foam = [], cl = [], idx = [];
    const lumpy = xn => 1 + .16 * Math.sin(xn * 13.1 + 1.3) + .08 * Math.sin(xn * 31.7 + .4);
    const heightAt = xn => H * lumpy(xn) * (.18 + .82 * Math.pow(T.MathUtils.smoothstep(xn, 0, .85), 1.4)) * T.MathUtils.smoothstep(xn, 0, .06) * (1 - T.MathUtils.smoothstep(xn, .96, 1));
    const curlAt = xn => clamp(curl * 1.25 + (xn - .72) * .9 + .1 * Math.sin(xn * 9.3), 0, 1);
    const sheet = (rows, prof, isLip) => {
      const base = pos.length / 3;
      for (let i = 0; i <= NX; i++) {
        const xn = i / NX, x = (xn - .72) * span, h = Math.max(.05, heightAt(xn)), c = curlAt(xn), pr = prof(c, rows);
        for (const [u, v, f] of pr) {
          pos.push(x * M, v * h * M, u * h * M);
          thin.push(isLip ? .55 + .45 * f : clamp((v - .78) * 1.4, 0, .3) * (u > -.3 ? 1 : .4));
          foam.push(isLip ? 1 : f); cl.push(c);
        }
      }
      for (let i = 0; i < NX; i++) for (let j = 0; j < rows - 1; j++) {
        const a = base + i * rows + j, b = a + rows; idx.push(a, b, a + 1, a + 1, b, b + 1); }
    };
    sheet(NB, bodyProfile, false); sheet(NL, lipProfile, true);
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('aThin', new T.Float32BufferAttribute(thin, 1));
    g.setAttribute('aFoam', new T.Float32BufferAttribute(foam, 1)); g.setAttribute('aCurl', new T.Float32BufferAttribute(cl, 1));
    g.setIndex(idx); g.computeVertexNormals();
    return g;
  }
  function breakerMesh(uniforms) {
    const mat = new T.ShaderMaterial({ uniforms, side: T.DoubleSide, fog: false, defines: { BREAKER: 1 },
      vertexShader: `uniform float uTime; attribute float aThin, aFoam, aCurl; varying vec3 vW; varying float vH, vThin, vFoam, vCurl; varying vec3 vN;
        void main() { vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; vH = position.y / 100.; vThin = aThin; vFoam = aFoam; vCurl = aCurl;
          vN = normalize(mat3(modelMatrix) * normal); if (dot(vN, cameraPosition - w.xyz) < 0.) vN = -vN;
          gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `${NOISE}${SKY}${WAVES}${WATER_FRAG}` });
    const m = new T.Mesh(new T.BufferGeometry(), mat); m.frustumCulled = false; return m;
  }

  // ----- textures for the ground and the finishes, painted once -----
  const TEX = {};
  function canvasTex(key, size, paint, repeat = 1, color = false) {
    if (TEX[key]) return TEX[key];
    const cv = document.createElement('canvas'); cv.width = cv.height = size; const g = cv.getContext('2d'); paint(g, size, rng(key.length * 7919 + size));
    const t = new T.CanvasTexture(cv); t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(repeat, repeat); t.anisotropy = 8;
    if (color) t.colorSpace = T.SRGBColorSpace;
    return TEX[key] = t;
  }
  const blotches = (g, n, rand, s, r0, r1, a0, a1, light) => { for (let i = 0; i < n; i++) { const x = rand() * s, y = rand() * s, r = r0 + rand() * (r1 - r0);
    const gr = g.createRadialGradient(x, y, 0, x, y, r), a = a0 + rand() * (a1 - a0), c = light ? 255 : 0;
    gr.addColorStop(0, `rgba(${c},${c},${c},${a})`); gr.addColorStop(1, `rgba(${c},${c},${c},0)`); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); } };
  const speckle = (g, s, rand, n, a) => { for (let i = 0; i < n; i++) { const v = rand() > .5 ? 255 : 0; g.fillStyle = `rgba(${v},${v},${v},${a * rand()})`; g.fillRect(rand() * s, rand() * s, 1 + rand() * 1.5, 1 + rand() * 1.5); } };
  const PAINT = {
    // rainbow foil shards on black: the holographic finish
    holo: (g, s, r) => { g.fillStyle = '#05050a'; g.fillRect(0, 0, s, s);
      for (let i = 0; i < 520; i++) { const x = r() * s, y = r() * s, a = 6 + r() * 46, h = Math.floor(r() * 360);
        g.fillStyle = r() < .12 ? `rgba(255,255,255,${.5 + r() * .5})` : `hsla(${h},${80 + r() * 20}%,${45 + r() * 25}%,${.55 + r() * .45})`;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - .5) * a * 2, y + (r() - .5) * a); g.lineTo(x + (r() - .5) * a, y + (r() - .5) * a * 2); g.closePath(); g.fill(); } },
    // powder coat that has been handled: fine grain, rubbed patches
    worn: (g, s, r) => { g.fillStyle = '#8a8a8a'; g.fillRect(0, 0, s, s); blotches(g, 60, r, s, 10, 70, .05, .22, true); blotches(g, 50, r, s, 6, 40, .05, .2, false); speckle(g, s, r, s * s / 6, .5); },
    // pebbled leatherette
    pebble: (g, s, r) => { g.fillStyle = '#808080'; g.fillRect(0, 0, s, s); for (let i = 0; i < s * s / 30; i++) { const x = r() * s, y = r() * s, rr = 1.5 + r() * 3;
      const gr = g.createRadialGradient(x - rr * .3, y - rr * .3, 0, x, y, rr); gr.addColorStop(0, 'rgba(255,255,255,.5)'); gr.addColorStop(1, 'rgba(0,0,0,.35)');
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, rr, 0, 7); g.fill(); } },
    brushed: (g, s, r) => { g.fillStyle = '#7a7a7a'; g.fillRect(0, 0, s, s); for (let i = 0; i < s * 3; i++) { const v = 90 + r() * 90; g.fillStyle = `rgba(${v},${v},${v},.35)`; g.fillRect(0, r() * s, s, .6 + r()); } },
    concrete: (g, s, r) => { g.fillStyle = '#909090'; g.fillRect(0, 0, s, s); blotches(g, 120, r, s, 8, 60, .05, .18, true); blotches(g, 120, r, s, 8, 60, .05, .2, false); speckle(g, s, r, s * s / 3, .45); },
    wood: (g, s, r) => { g.fillStyle = '#808080'; g.fillRect(0, 0, s, s); for (let y = 0; y < s; y++) { const v = 128 + Math.sin(y * .21 + Math.sin(y * .031) * 6) * 40 + (r() - .5) * 30;
      g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(0, y, s, 1); } },
    soil: (g, s, r) => { g.fillStyle = '#9a7650'; g.fillRect(0, 0, s, s); blotches(g, 160, r, s, 10, 80, .05, .2, true); blotches(g, 200, r, s, 6, 60, .05, .25, false); speckle(g, s, r, s * s / 2, .4); },
    sand: (g, s, r) => { g.fillStyle = '#c99a62'; g.fillRect(0, 0, s, s); for (let y = 0; y < s; y += 3) { g.strokeStyle = `rgba(80,50,20,${.08 + r() * .08})`; g.beginPath();
      for (let x = 0; x <= s; x += 8) g.lineTo(x, y + Math.sin(x * .05 + y * .2) * 2); g.stroke(); } speckle(g, s, r, s * s / 3, .3); },
    // white stone with grey veins that wander and split
    marble: (g, s, r) => { g.fillStyle = '#d8d8d8'; g.fillRect(0, 0, s, s); blotches(g, 70, r, s, 30, 140, .03, .1, false); blotches(g, 50, r, s, 30, 120, .04, .12, true);
      for (let i = 0; i < 9; i++) { let x = r() * s, y = r() * s, a = r() * 6.3; const w = .6 + r() * 2.2, n = 80 + r() * 160;
        g.strokeStyle = `rgba(60,60,64,${.18 + r() * .3})`; g.lineWidth = w; g.beginPath(); g.moveTo(x, y);
        for (let j = 0; j < n; j++) { a += (r() - .5) * .5; x += Math.cos(a) * 3; y += Math.sin(a) * 3; g.lineTo(x, y); }
        g.stroke(); } },
    // carbon fibre: a twill of tows, each lit along its length
    carbon: (g, s, r) => { const n = 16, c = s / n; g.fillStyle = '#101010'; g.fillRect(0, 0, s, s);
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const across = ((i + j) >> 1) % 2 === 0, x = i * c, y = j * c;
        const gr = across ? g.createLinearGradient(x, y, x, y + c) : g.createLinearGradient(x, y, x + c, y);
        gr.addColorStop(0, '#1a1a1a'); gr.addColorStop(.5, '#5a5a5a'); gr.addColorStop(1, '#1a1a1a'); g.fillStyle = gr; g.fillRect(x + .5, y + .5, c - 1, c - 1); } },
    floor: (g, s, r) => { g.fillStyle = '#7d7d7d'; g.fillRect(0, 0, s, s); blotches(g, 80, r, s, 20, 120, .02, .08, true); blotches(g, 80, r, s, 20, 120, .02, .08, false); speckle(g, s, r, s * s / 8, .15); },
  };
  const tex = (kind, repeat = 1, color = false) => canvasTex(kind + (color ? ':c' : ''), kind === 'brushed' || kind === 'wood' ? 512 : 512, PAINT[kind], repeat, color);

  // ----- finishes for props -----
  const FINISHES = {
    'worn-metal': { color: '#4a4a4c', metalness: .5, roughness: .66, map: 'worn', bump: 'worn', bumpScale: 1.6, tint: 'worn' },
    leatherette: { color: '#2c2c2e', metalness: 0, roughness: .72, map: 'pebble', bump: 'pebble', bumpScale: 2.5, tint: 'pebble' },
    aluminium: { color: '#b8bbc0', metalness: 1, roughness: .32, map: 'brushed', bump: 'brushed', bumpScale: .3 },
    chrome: { color: '#f2f2f2', metalness: 1, roughness: .06 },
    steel: { color: '#6c6e72', metalness: 1, roughness: .45, map: 'worn', bump: 'worn', bumpScale: .25 },
    rubber: { color: '#121212', metalness: 0, roughness: .92, bump: 'concrete', bumpScale: .3 },
    plastic: { color: '#d8d8d8', metalness: 0, roughness: .42, clearcoat: .25 },
    paint: { color: '#c0392b', metalness: 0, roughness: .35, clearcoat: 1, clearcoatRoughness: .12 },
    glass: { color: '#ffffff', metalness: 0, roughness: 0, transmission: 1, thickness: 20, ior: 1.5 },
    lens: { color: '#06060a', metalness: .3, roughness: .04, clearcoat: 1, iridescence: 1, iridescenceIOR: 1.6, iridescenceThicknessRange: [200, 600] },
    wood: { color: '#93653d', metalness: 0, roughness: .65, map: 'wood', bump: 'wood', bumpScale: .4, tint: 'wood' },
    concrete: { color: '#a3a29c', metalness: 0, roughness: .92, map: 'concrete', bump: 'concrete', bumpScale: .8, tint: 'concrete' },
    rust: { color: '#8a4e2e', metalness: .3, roughness: .85, map: 'worn', bump: 'worn', bumpScale: 1, tint: 'worn' },
    gold: { color: '#f2c36b', metalness: 1, roughness: .22 },
    glow: { color: '#ff3b30', emissive: 3 },
    // shards of rainbow foil on black, faceted, catching every light and faintly lit from within: a glitch skin
    holo: { color: '#ffffff', metalness: .55, roughness: .22, clearcoat: .8, iridescence: 1, iridescenceIOR: 1.9, iridescenceThicknessRange: [120, 900],
      tint: 'holo', glowMap: .55, flat: true },
    // for product shots: backdrops, plinths and what products are made of
    paper: { color: '#efede8', metalness: 0, roughness: .96 },
    plaster: { color: '#e6e1d8', metalness: 0, roughness: .86, bump: 'concrete', bumpScale: .12 },
    frosted: { color: '#ffffff', metalness: 0, roughness: .38, transmission: 1, thickness: 20, ior: 1.5 },
    ceramic: { color: '#f3f0ea', metalness: 0, roughness: .22, clearcoat: .7, clearcoatRoughness: .08 },
    'soft-touch': { color: '#2a2a2d', metalness: 0, roughness: .78 },
    satin: { color: '#9aa3ad', metalness: 1, roughness: .3 },
    copper: { color: '#d98b5f', metalness: 1, roughness: .24 },
    'rose-gold': { color: '#e9b7a2', metalness: 1, roughness: .2 },
    pearl: { color: '#f2eee8', metalness: .1, roughness: .28, clearcoat: 1, clearcoatRoughness: .06, iridescence: .7, iridescenceIOR: 1.5, iridescenceThicknessRange: [250, 520] },
    velvet: { color: '#5b2340', metalness: 0, roughness: 1, sheen: 1, sheenRoughness: .45 },
    marble: { color: '#ffffff', metalness: 0, roughness: .18, clearcoat: .5, clearcoatRoughness: .05, tint: 'marble' },
    carbon: { color: '#ffffff', metalness: .35, roughness: .32, clearcoat: 1, clearcoatRoughness: .04, tint: 'carbon', map: 'carbon' },
    liquid: { color: '#c7782f', metalness: 0, roughness: .06, clearcoat: 1, clearcoatRoughness: .02 },
  };
  const matCache = new Map();
  function finish(name, color, emissive, P) {
    if (typeof name === 'string' && name.startsWith('lib:') && World.finishHook) return World.finishHook(name.slice(4), color, P, emissive);
    const key = `${name}|${color || ''}|${emissive ?? ''}`; if (matCache.has(key)) return matCache.get(key);
    const F = FINISHES[name] || FINISHES.plastic, c = lin(color || F.color);
    const m = new T.MeshPhysicalMaterial({ color: c, metalness: F.metalness ?? 0, roughness: F.roughness ?? .5, clearcoat: F.clearcoat || 0,
      clearcoatRoughness: F.clearcoatRoughness ?? .1, transmission: F.transmission || 0, thickness: F.thickness || 0, ior: F.ior || 1.5,
      iridescence: F.iridescence || 0, iridescenceIOR: F.iridescenceIOR || 1.3, envMapIntensity: 1 });
    if (F.iridescenceThicknessRange) m.iridescenceThicknessRange = F.iridescenceThicknessRange;
    if (F.map) m.roughnessMap = tex(F.map, 2);
    if (F.tint) m.map = tex(F.tint, 2, true);
    if (F.bump) { m.bumpMap = tex(F.bump, 2); m.bumpScale = F.bumpScale || .5; }
    if (F.emissive || emissive) { m.emissive = c; m.emissiveIntensity = emissive ?? F.emissive; }
    if (F.glowMap && m.map) { m.emissive = new T.Color(1, 1, 1); m.emissiveMap = m.map; m.emissiveIntensity = F.glowMap; }
    if (F.flat) m.flatShading = true;
    if (F.sheen) { m.sheen = F.sheen; m.sheenRoughness = F.sheenRoughness ?? .5; m.sheenColor = c.clone().lerp(new T.Color(1, 1, 1), .45); }
    matCache.set(key, m); return m;
  }

  // Per-object surface overrides. Keep one material per edited prop instead of caching
  // a whole new material for every slider position or frame of an animated finish.
  const MATERIAL_FIELDS = {
    roughness: ['Roughness', 1, 'Broaden reflections from polished to matte.'],
    metalness: ['Metallic', 1, 'Blend from dielectric to metal.'],
    clearcoat: ['Clear coat', 1, 'Add a glossy top layer.'],
    transmission: ['Transmission', 1, 'Let light pass through the surface.'],
    glow: ['Emission', 8, 'Make the tinted surface emit light.'],
  };
  const MATERIAL_TYPES = new Set(['box', 'cylinder', 'sphere', 'cone', 'torus', 'capsule', 'truss', 'mesh']);
  const materialByPart = new WeakMap();
  const materialProps = P => MATERIAL_TYPES.has(P.type);
  function baseMaterial(P) {
    // User glow is applied to the per-prop clone, never to the shared finish cache.
    return finish(P.finish || 'plastic', P.color, undefined, P);
  }
  function materialValue(P, k, t, base = baseMaterial(P)) {
    const original = k === 'glow' ? (base.emissive?.getHex() || base.emissiveMap ? base.emissiveIntensity : 0) : base[k];
    const v = keyed(P, k, t, P[k] ?? original ?? 0);
    return clamp(typeof v === 'number' && Number.isFinite(v) ? v : original || 0, 0, MATERIAL_FIELDS[k][1]);
  }
  function partMaterial(P, t) {
    const base = baseMaterial(P);
    if (!materialProps(P) || !Object.keys(MATERIAL_FIELDS).some(k => P[k] != null || P.keys?.[k]?.length)) return base;
    let item = materialByPart.get(P);
    if (!item || item.base !== base) {
      item?.material.dispose();
      item = { base, material: base.clone() }; materialByPart.set(P, item);
    }
    const m = item.material;
    for (const k of Object.keys(MATERIAL_FIELDS)) if (k !== 'glow') m[k] = materialValue(P, k, t, base);
    if (P.glow != null || P.keys?.glow?.length) {
      m.emissive.copy(base.emissiveMap ? base.emissive : base.color);
      m.emissiveIntensity = materialValue(P, 'glow', t, base);
    } else {
      m.emissive.copy(base.emissive);
      m.emissiveIntensity = base.emissiveIntensity;
    }
    return m;
  }

  // ----- props: built from parts, in metres -----
  // {type, at: [x, y, z], turn: [x, y, z]°, size: [w, h, d], finish, color, children: [...]}, y up and z towards the
  // camera, from the spot on the ground the camera looks at
  const PARTS = ['box', 'cylinder', 'sphere', 'cone', 'torus', 'capsule', 'truss', 'label', 'light', 'group'];
  const geomCache = new Map();
  const cyl = (r0, r1, h, n = 48) => new T.CylinderGeometry(r0, r1, h, n, 1);
  function truss(w, h, d, bays, rod, taper) {
    const parts = [], leg = (a, b) => { const v = new T.Vector3().subVectors(b, a), g = cyl(rod, rod, v.length(), 8);
      g.translate(0, v.length() / 2, 0); g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), v.clone().normalize())); g.translate(a.x, a.y, a.z); parts.push(g); };
    const at = (sx, sz, f) => { const k = 1 - taper * f; return new T.Vector3(sx * w / 2 * k, f * h, sz * d / 2 * k); };
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (const [sx, sz] of corners) leg(at(sx, sz, 0), at(sx, sz, 1));
    for (let i = 0; i <= bays; i++) { const f = i / bays;
      for (let c = 0; c < 4; c++) { const [ax, az] = corners[c], [bx, bz] = corners[(c + 1) % 4]; leg(at(ax, az, f), at(bx, bz, f));
        if (i < bays) leg(at(ax, az, f), at(bx, bz, (i + 1) / bays)); } }
    const g = T.BufferGeometryUtils.mergeGeometries(parts.map(p => p.index ? p.toNonIndexed() : p)); parts.forEach(p => p.dispose());
    g.translate(0, -h / 2, 0); return g;
  }
  function labelTexture(text, color, bg) {
    const key = `label|${text}|${color}|${bg}`; if (TEX[key]) return TEX[key];
    const lines = String(text || '').split('\n'), cv = document.createElement('canvas'); cv.width = 512; cv.height = 256;
    const g = cv.getContext('2d'); g.fillStyle = bg || '#050505'; g.fillRect(0, 0, 512, 256);
    g.fillStyle = color || '#f2f2f2'; g.font = `600 ${Math.floor(200 / Math.max(2, lines.length))}px ui-monospace, Menlo, monospace`; g.textBaseline = 'top';
    lines.forEach((l, i) => g.fillText(l, 24, 20 + i * 220 / Math.max(2, lines.length)));
    const t = new T.CanvasTexture(cv); t.colorSpace = T.SRGBColorSpace; return TEX[key] = t;
  }
  function partGeometry(P) {
    const s = (P.size || [1, 1, 1]).map(v => Math.max(.001, +v || 1)), key = JSON.stringify([P.type, s, P.round, P.bays, P.rod, P.taper, P.r2, P.sides]);
    if (geomCache.has(key)) return geomCache.get(key);
    let g;
    const [w, h, d] = s;
    if (P.type === 'box') { const r = Math.min(+P.round || 0, w / 2, h / 2, d / 2); g = r > .0005 ? new T.RoundedBoxGeometry(w, h, d, 4, r) : new T.BoxGeometry(w, h, d); }
    else if (P.type === 'cylinder') g = cyl(w / 2, (P.r2 != null ? +P.r2 : w / 2), h, P.sides || 64);
    else if (P.type === 'cone') g = cyl(0, w / 2, h, P.sides || 64);
    else if (P.type === 'sphere') { g = new T.SphereGeometry(.5, 48, 24); g.scale(w, h, d); }
    else if (P.type === 'torus') g = new T.TorusGeometry(w / 2, Math.max(.001, d / 2), 24, 96);
    else if (P.type === 'capsule') g = new T.CapsuleGeometry(w / 2, Math.max(0, h - w), 8, 24);
    else if (P.type === 'truss') g = truss(w, h, d, Math.max(1, Math.round(P.bays || 8)), +P.rod || .02, +P.taper || 0);
    else if (P.type === 'label') g = new T.PlaneGeometry(w, h);
    else g = new T.BufferGeometry();
    geomCache.set(key, g); return g;
  }
  const labelMats = new Map();
  // A prop's transform at T: its keyframes where it has them ({at: [{t, v, ease}], turn: …, scale: …}), else its value.
  // A place keyed three times or more moves along a smooth curve through its keys (unless its path is 'straight').
  function keyed(P, prop, t, base) {
    const ks = P.keys?.[prop]; if (!Array.isArray(ks) || !ks.length) return base;
    const mix = (a, b, f) => Array.isArray(a) ? a.map((x, i) => (+x || 0) + ((+b?.[i] || 0) - (+x || 0)) * f) : (+a || 0) + ((+b || 0) - (+a || 0)) * f;
    if (t <= ks[0].t) return ks[0].v;
    const smooth = prop === 'at' && ks.length >= 3 && P.path !== 'straight';
    for (let i = 0; i < ks.length - 1; i++) { const a = ks[i], b = ks[i + 1];
      if (t > b.t) continue;
      const u = (typeof easeFn === 'function' ? easeFn(a) : x => x)((t - a.t) / (b.t - a.t || 1));
      if (!smooth) return mix(a.v, b.v, u);
      const p0 = (ks[i - 1] || a).v, p3 = (ks[i + 2] || b).v;
      return a.v.map((_, j) => cr(+p0[j] || 0, +a.v[j] || 0, +b.v[j] || 0, +p3[j] || 0, u));
    }
    return ks[ks.length - 1].v;
  }
  // Where a prop is at T. One on a road (a mountain road world's: see terrain.js) is placed by how far along it is,
  // `road` in metres (keyed to drive it), `lane` metres to the right of the middle and `lift` above it; any other by
  // its place, `at`.
  function placeOf(P, t) {
    // a person given directions (see motion.js): where the directions have them by now
    if (P.plan && World.planAt) { const m = World.planAt(P, t); if (m) return m.at; }
    if (P.road != null && World.roadAt) { const r = World.roadAt(+keyed(P, 'road', t, +P.road || 0) || 0, +P.lane || 0);
      return [r[0], r[1] + (+P.lift || 0), r[2]]; }
    return keyed(P, 'at', t, P.at || [0, 0, 0]);
  }
  // where a prop stands at T and which way it faces, in metres
  function standing(P, t) {
    const at = placeOf(P, t), turn = keyed(P, 'turn', t, P.turn || [0, 0, 0]), spin = P.spin || [0, 0, 0], e = new T.Euler(...[0, 1, 2].map(i => deg((+turn[i] || 0) + (+spin[i] || 0) * t)), 'YXZ');
    const h = P.plan && World.planAt?.(P, t) ? World.planAt(P, t).yaw : P.face === 'travel' ? heading(P, t) : null; if (h != null) e.y = P.plan ? h : h + deg(+turn[1] || 0);
    return new T.Matrix4().makeRotationFromEuler(e).setPosition(+at[0] || 0, +at[1] || 0, +at[2] || 0);
  }
  // which way a prop is going at T: for 'face the way it travels'
  function heading(P, t) {
    if (P.plan && World.planAt) { const m = World.planAt(P, t); if (m) return m.yaw; }
    if (P.road != null && World.roadAt) {
      const s0 = +keyed(P, 'road', t - .05, +P.road || 0) || 0, s1 = +keyed(P, 'road', t + .05, +P.road || 0) || 0;
      const y = World.roadAt(s0, +P.lane || 0).yaw; return s1 < s0 ? y + Math.PI : y;
    }
    const a = keyed(P, 'at', t - .05, P.at || [0, 0, 0]), b = keyed(P, 'at', t + .05, P.at || [0, 0, 0]);
    const dx = (+b[0] || 0) - (+a[0] || 0), dz = (+b[2] || 0) - (+a[2] || 0);
    return Math.hypot(dx, dz) < 1e-5 ? null : Math.atan2(dx, dz);
  }
  const scale3 = v => Array.isArray(v) ? [0, 1, 2].map(i => +v[i] || 1) : [+v || 1, +v || 1, +v || 1];
  // the lights a prop can be; what they are drawn with is kept, as props are built again each frame they move
  const lightBits = new Map(), bulbGeo = new T.SphereGeometry(.03, 16, 8);
  // A light's power can be keyed ({power: [{t, v}]}), down to 0 for off. "panel": [w, d] in metres also draws the
  // fitting: a flat panel facing down that glows as bright as the light is, and goes dark with it.
  const panelMats = new Map();
  function lightOf(P, t = 0) {
    const pw = keyed(P, 'power', t, P.power), c = lin(P.color || '#ffffff'), power = pw === undefined || pw === null || pw === '' ? 100 : Math.max(0, +pw || 0);
    let l;
    if (P.light === 'spot') { l = new T.SpotLight(c, power * 40, 0, deg(clamp(+P.angle || 35, 1, 89)), clamp(+(P.soft ?? 40) / 100, 0, 1), 2);
      l.target.position.set(0, 0, 1); l.add(l.target); }
    else l = new T.PointLight(c, power * 40, 0, 2);
    l.castShadow = P.shadows !== false; l.shadow.mapSize.set(1024, 1024); l.shadow.bias = -.0005; l.shadow.radius = 3;
    const bk = c.getHexString(); if (!lightBits.has(bk)) lightBits.set(bk, new T.MeshBasicMaterial({ color: c }));
    if (Array.isArray(P.panel)) {
      // the fitting: dark when the light is off, glowing (and blooming) when it is on
      const k = Math.round(Math.min(1, power / 100) * 20) / 20, mk = `${bk}|${k}`, w = +P.panel[0] || .6, d = +P.panel[1] || .6;
      if (!panelMats.has(mk)) panelMats.set(mk, new T.MeshBasicMaterial({ color: k ? c.clone().multiplyScalar(.15 + k * 2.2) : new T.Color(.03, .03, .032), toneMapped: !k }));
      const pg = `panel|${w}|${d}`; if (!lightBits.has(pg)) lightBits.set(pg, new T.PlaneGeometry(w, d).rotateX(Math.PI / 2));
      const m = new T.Mesh(lightBits.get(pg), panelMats.get(mk)); m.scale.setScalar(M); m.userData.bulb = true; l.add(m);
      if (!power) l.intensity = 0;
    } else if (power) {
      const bulb = new T.Mesh(bulbGeo, lightBits.get(bk)); bulb.scale.setScalar(M); bulb.userData.bulb = true; l.add(bulb);
    }
    // a beam: the light seen in the air, a soft cone fading away from the lamp
    if (P.light === 'spot' && +P.beam > 0) {
      const len = clamp(+P.reach || 8, .5, 60), a = deg(clamp(+P.angle || 35, 1, 89)), r = Math.tan(a) * len;
      const gk = `cone|${len}|${r.toFixed(3)}`, mk = `beam|${gk}|${c.getHexString()}|${P.beam}|${power}`;
      if (!lightBits.has(gk)) { const g = new T.ConeGeometry(r, len, 48, 1, true); g.translate(0, -len / 2, 0); g.rotateX(-Math.PI / 2); lightBits.set(gk, g); }
      const g = lightBits.get(gk);
      if (!lightBits.has(mk)) lightBits.set(mk, new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, fog: false,
        uniforms: { uCol: { value: c.clone().multiplyScalar(clamp(+P.beam / 100, 0, 3) * power / 100) }, uLen: { value: len } },
        vertexShader: 'varying float vD; varying vec3 vN, vV; void main() { vD = position.z; vec4 mv = modelViewMatrix * vec4(position, 1.); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
        fragmentShader: 'uniform vec3 uCol; uniform float uLen; varying float vD; varying vec3 vN, vV; void main() { float along = clamp(vD / uLen, 0., 1.); float edge = pow(abs(dot(vN, vV)), 1.5); gl_FragColor = vec4(uCol * (1. - along) * (1. - along) * edge * .35, 1.); }' }));
      const cone = new T.Mesh(g, lightBits.get(mk)); cone.scale.setScalar(M); cone.userData.bulb = true; cone.userData.legacyLightCone = true; l.add(cone);
    }
    return l;
  }
  function buildPart(P, t) {
    if (!P || typeof P !== 'object' || P.hidden) return null;
    const node = new T.Group(), at = placeOf(P, t), turn = keyed(P, 'turn', t, P.turn || [0, 0, 0]), spin = P.spin || [0, 0, 0];
    node.position.set((+at[0] || 0) * M, ((+at[1] || 0) + (+P.bob || 0) * Math.sin(t * 2.1 + (+at[0] || 0))) * M, (+at[2] || 0) * M);
    node.rotation.set(deg((+turn[0] || 0) + (+spin[0] || 0) * t), deg((+turn[1] || 0) + (+spin[1] || 0) * t), deg((+turn[2] || 0) + (+spin[2] || 0) * t), 'YXZ');
    if (P.plan && World.planAt?.(P, t)) node.rotation.y = World.planAt(P, t).yaw;
    else if (P.face === 'travel') { const h = heading(P, t); if (h != null) node.rotation.y = h + deg(+turn[1] || 0); }
    node.scale.set(...scale3(keyed(P, 'scale', t, P.scale ?? 1)));
    node.userData.partId = P.id;
    if (P.type === 'light') node.add(lightOf(P, t));
    else if (P.type && P.type !== 'group' && (PARTS.includes(P.type) || custom[P.type])) {
      let mat;
      // a label can change what it says over time: "screens" [{t, text}], as a screen in the scene does
      if (P.type === 'label') { let text = P.text; for (const x of Array.isArray(P.screens) ? P.screens : []) if (x && (+x.t || 0) <= t + 1e-6) text = x.text ?? text;
        const key = `${text}|${P.color}|${P.background}`;
        mat = labelMats.get(key) || new T.MeshBasicMaterial({ map: labelTexture(text, P.color, P.background) }); labelMats.set(key, mat); }
      else mat = materialProps(P) ? partMaterial(P, t) : finish(P.finish, P.color, P.glow, P);
      // a picture it wears (texpaint.js)
      if (P.tex && typeof TexPaint !== 'undefined') mat = TexPaint.material(P, mat);
      // another layer's picture, live, as a screen shows it (livepic.js)
      if (P.texLayer != null && World.livePicture) mat = World.livePicture(P, mat, t);
      const g = custom[P.type] ? custom[P.type](P, t) : partGeometry(P);
      if (g?.isObject3D) { g.traverse(x => { if (x.isMesh) { x.castShadow = x.receiveShadow = !x.userData.noShadow; x.userData.partId = P.id; } }); node.add(g); }
      else if (g && P.type==='mesh' && P.armature?.weights && typeof Armature!=='undefined' && Mesh.state.editing!==P.id) {
        try {node.add(Armature.skin(P,g,mat,t));} catch(err){const mesh=new T.Mesh(g,mat);mesh.scale.setScalar(M);mesh.userData.partId=P.id;mesh.userData.armatureError=err.message;node.add(mesh);}
      }
      else if (g) { const mesh = new T.Mesh(g, mat); mesh.scale.setScalar(M); mesh.castShadow = mesh.receiveShadow = P.type !== 'label'; mesh.userData.partId = P.id; node.add(mesh); }
    }
    for (const C of Array.isArray(P.children) ? P.children : []) { const k = buildPart(C, t); if (k) node.add(k); }
    return node;
  }
  // other parts, added by later modules: a mesh of one's own, a model from the library (type -> make(P))
  const custom = {};
  // Props keep the ids they are picked by: every prop without one gets one.
  function ensureIds(list) {
    let n = 0;
    const walk = arr => { for (const P of Array.isArray(arr) ? arr : []) { if (P && typeof P === 'object') { if (!P.id) P.id = 'p' + Date.now().toString(36) + (n++).toString(36) + Math.random().toString(36).slice(2, 5); walk(P.children); } } };
    walk(list); return list;
  }
  function findPart(list, id, parent = null) {
    for (const P of Array.isArray(list) ? list : []) { if (P?.id === id) return { P, list, parent };
      const f = findPart(P?.children, id, P); if (f) return f; }
    return null;
  }
  // props that move by themselves: keyed, spinning, bobbing, playing a clip, or alive (cars, people, crowds, effects)
  const modelFaceActive=P=>P?.type==='model'&&(P.voice||(typeof P.say==='string'&&P.say.trim())||(Array.isArray(P.say)&&P.say.some(l=>l?.text))||P.blink===true||P.blink==='on');
  const faceAnimated=list=>Array.isArray(list)&&list.some(P=>modelFaceActive(P)||faceAnimated(P?.children));
  const animated = list => faceAnimated(list)||JSON.stringify(list || []).match(/"(keys|spin|bob|clip|clipKeys|poseKeys|actions|plan|screens)"|"type":"(car|person|crowd|fx|rain|blockclouds|blocky|toon|whale|orbit)"/);
  const node = (n, sp) => { n.position.set(sp.x[0] * M, sp.x[1] * M, sp.x[2] * M); n.quaternion.set(sp.q[0], sp.q[1], sp.q[2], sp.q[3]); if (sp.s) n.scale.setScalar(sp.s); };
  // Retain stable, time-independent prop subtrees when a camera or another
  // prop moves. Unknown/custom animated kinds deliberately stay on the rebuild path.
  const stableKinds = new Set(['box', 'cylinder', 'sphere', 'cone', 'torus', 'capsule', 'truss', 'label', 'model', 'group']);
  function stableProp(P) {
    if (!P || !stableKinds.has(P.type) || P.act || P.road != null || P.face === 'travel' || (custom[P.type] && P.type !== 'model')) return false;
    if (P.keys || P.spin || P.bob || P.clip || P.clipKeys?.length || P.poseKeys || P.actions || P.plan || P.screens || modelFaceActive(P)) return false;
    return !Array.isArray(P.children) || P.children.every(stableProp);
  }
  function buildProps(list, t, B = null) {
    const root = new T.Group(), next = new Map();
    const arr = Array.isArray(list) ? list : [];
    for (let i = 0; i < arr.length; i++) {
      const P = arr[i]; if (!P || P.hidden) continue;
      // Physics has the last word, even for an otherwise static primitive.
      const sp = World.simPose?.(P, t);
      const key = B && !sp && stableProp(P) ? JSON.stringify(P) + '#' + World.version : null;
      const old = key !== null && B.propCache?.get(i);
      const n = old && old.key === key ? old.node : buildPart(P, t);
      if (!n) continue;
      if (sp) node(n, sp);
      if (P.id) n.userData.propId = P.id;
      if (key !== null) next.set(i, { key, node: n });
      root.add(n);
    }
    if (B) B.propCache = next;
    return root;
  }

  // ---- world-anchored clumps of wheat, with detailed near and lean far meshes ----
  function fieldMesh(share,height,color,center) {
    const group=new T.Group(),uniforms={uTime:{value:0},uWind:{value:4},uF1:{value:1.7},uF2:{value:3.1}};
    const c=lin(color),cc=new T.Color(),m4=new T.Matrix4(),q=new T.Quaternion();
    group.userData.uniforms=uniforms;group.userData.crop=[];
    for(let lod=0;lod<3;lod++){
      const points=FieldData.points(...center,share,height,lod);
      if(!points.length)continue;
      group.userData.crop.push({lod,points});
      // Keep sculpted ears only close to the camera; farther stalks use
      // progressively cheaper silhouettes with the same absolute placement.
      const buckets=lod===0?[points.filter(p=>Math.hypot(p.x-center[0],p.z-center[1])<6),points.filter(p=>Math.hypot(p.x-center[0],p.z-center[1])>=6)]:[points];
      for(let level=0;level<buckets.length;level++){
      const visible=buckets[level];if(!visible.length)continue;
      const p=FieldData.template(lod,7,false,lod===0&&level===0),g=new T.BufferGeometry();
      g.setAttribute('position',new T.BufferAttribute(p.position,3));g.setIndex(new T.BufferAttribute(p.index,1));g.computeVertexNormals();
      const cols=new Float32Array(p.tone.length*3);
      for(let i=0;i<p.tone.length;i++)cols.set([p.tone[i],p.tone[i],p.tone[i]],i*3);
      g.setAttribute('color',new T.BufferAttribute(cols,3));
      const mat=new T.MeshStandardMaterial({color:0xffffff,roughness:.76,side:T.DoubleSide,vertexColors:true});
      mat.onBeforeCompile=sh=>{Object.assign(sh.uniforms,uniforms);
        sh.vertexShader='uniform float uTime,uWind,uF1,uF2;\n'+sh.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
          vec4 ip=instanceMatrix*vec4(0.,0.,0.,1.);
          float ph=floor(mod(ip.x*.0116+ip.z*.0078,6.2831853)/6.2831853*8.)*6.2831853/8.;
          float sway=(sin(uTime*uF1+ph)*.6+sin(uTime*uF2+ph*2.7)*.25)*uWind*.018*position.y*position.y;
          transformed.x+=sway;transformed.z+=sway*.4;`);};
      // Keep shallow tile batches so the GPU can skip clumps outside
      // the shot instead of drawing the whole ring of wheat.
      const tiles=new Map(),tileSize=[8,14,28][lod];
      for(const p of visible){const key=Math.floor(p.x/tileSize)+','+Math.floor(p.z/tileSize);if(!tiles.has(key))tiles.set(key,[]);tiles.get(key).push(p)}
      for(const list of tiles.values()){
        const mesh=new T.InstancedMesh(g,mat,list.length);
        for(let i=0;i<list.length;i++){
          const a=list[i];m4.compose(new T.Vector3(a.x*M,a.y*M,a.z*M),q,new T.Vector3(M*a.h,M*a.h,M*a.h));mesh.setMatrixAt(i,m4);
          cc.copy(c).offsetHSL((a.tint-.5)*.035,(a.tint-.5)*.09,(a.tint-.5)*.14);mesh.setColorAt(i,cc);
        }
        mesh.castShadow=lod<2;mesh.receiveShadow=true;mesh.computeBoundingSphere();mesh.boundingSphere.radius+=Math.max(1,height)*M;group.add(mesh);
      }
      }
    }
    return group;
  }

  // ----- the ground under everything but the ocean -----
  function duneMaterial(color,libFinish) {
    const normal=canvasTex('dune-ripple-normal',512,(ctx,s)=>{
      const image=ctx.createImageData(s,s),data=image.data,step=1/s;
      for(let y=0;y<s;y++)for(let x=0;x<s;x++){
        const u=x/s,v=y/s,du=(Dunes.ripple(u+step,v)-Dunes.ripple(u-step,v))/(2*step)*.0032/2.4,
          dv=(Dunes.ripple(u,v+step)-Dunes.ripple(u,v-step))/(2*step)*.0032/2.4,
          n=1/Math.hypot(du,dv,1),i=(y*s+x)*4;
        data[i]=128-127*du*n;data[i+1]=128+127*dv*n;data[i+2]=128+127*n;data[i+3]=255;
      }
      ctx.putImageData(image,0,0);
    });
    const map=canvasTex('dune-colour-grain',512,(ctx,s,rand)=>{
      const image=ctx.createImageData(s,s),data=image.data;
      for(let y=0;y<s;y++)for(let x=0;x<s;x++){
        const v=239+9*(Dunes.ripple(x/s,y/s)-.5)+(rand()-.5)*12,i=(y*s+x)*4;
        data[i]=v;data[i+1]=v;data[i+2]=v;data[i+3]=255;
      }
      ctx.putImageData(image,0,0);
    },1,true);
    const mat=new T.MeshStandardMaterial({color:lin(color),roughness:.86,metalness:0,map,normalMap:normal,normalScale:new T.Vector2(.72,.72)});
    // The slow windward climb retains ripples; the lee avalanche
    // face has a smoother surface. One varying, no extra texture.
    mat.onBeforeCompile=sh=>{
      sh.vertexShader='varying float vDuneLee;\n'+sh.vertexShader.replace('#include <beginnormal_vertex>','#include <beginnormal_vertex>\n vDuneLee=smoothstep(.10,.55,dot(normalize(normal),vec3(.925,0.,.38)));');
      const maps=T.ShaderChunk.normal_fragment_maps;
      sh.fragmentShader='varying float vDuneLee;\n'+sh.fragmentShader.replace('#include <normal_fragment_maps>',maps.replace('mapN.xy *= normalScale;','mapN.xy *= normalScale * (1. - .82 * vDuneLee);'));
    };
    mat.customProgramCacheKey=()=> 'dune-ripple-lee-v1';
    const lib=libFinish&&World.finishHook?World.finishHook(libFinish.replace(/^lib:/,''),null,{size:[2.4,1,2.4],tile:2,ground:true}):null;
    if(lib){mat.dispose();return lib}
    return mat;
  }
  function duneMesh(color,libFinish,center) {
    const {position,uv,indices}=Dunes.grid(...center,M),g=new T.BufferGeometry();
    g.setAttribute('position',new T.BufferAttribute(position,3));g.setAttribute('uv',new T.BufferAttribute(uv,2));g.setIndex(new T.BufferAttribute(indices,1));g.computeVertexNormals();
    const m=new T.Mesh(g,duneMaterial(color,libFinish));m.receiveShadow=true;m.frustumCulled=false;return m;
  }
  function groundMesh(kind, color, libFinish, center=null, cropShare=0, cropHeight=.9) {
    const size=8000*M;
    let g;
    if(kind==='field'&&center){
      const data=Dunes.grid(...center,M,true),v=data.position,uv=data.uv;
      for(let i=0;i<v.length/3;i++){const x=v[i*3]/M,z=v[i*3+2]/M;v[i*3+1]=FieldData.canopy(x,z,Math.hypot(x-center[0],z-center[1]),cropShare,cropHeight)*M;uv[i*2]=x/8000+.5;uv[i*2+1]=z/8000+.5}
      g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(v,3));g.setAttribute('uv',new T.BufferAttribute(uv,2));g.setIndex(new T.BufferAttribute(data.indices,1));g.computeVertexNormals();
    }else{g=new T.PlaneGeometry(size,size,2,2);g.rotateX(-Math.PI/2)}
    const pt=kind==='floor'?'floor':'soil',rep=kind==='floor'?2000:3000;
    const mat=new T.MeshStandardMaterial({color:lin(color),roughness:kind==='floor'?.45:.95,metalness:0,map:tex(pt,rep,true),bumpMap:tex(pt,rep),bumpScale:kind==='floor'?.2:1.2});
    const lib=libFinish&&World.finishHook?World.finishHook(libFinish.replace(/^lib:/,''),null,{size:[size/M,1,size/M],tile:2,ground:true}):null;
    const m=new T.Mesh(g,lib||mat);if(lib)mat.dispose();m.receiveShadow=true;m.frustumCulled=false;return m;
  }

  // ----- dust in the air, catching the light -----
  function dustPoints(count, seed = 3) {
    const pos = new Float32Array(count * 3), rand = rng(seed);
    for (let i = 0; i < count; i++) { pos[i * 3] = rand(); pos[i * 3 + 1] = rand(); pos[i * 3 + 2] = rand(); }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3));
    const mat = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uWind: { value: 2 }, uCol: { value: new T.Color() }, uCenter: { value: new T.Vector3() }, uSize: { value: 1 } },
      vertexShader: `uniform float uTime, uWind, uSize; uniform vec3 uCenter; varying float vA;
        void main() { vec3 box = vec3(36., 9., 36.) * 100.;
          vec3 p = position * box + vec3(uTime * uWind * 18., sin(uTime * .4 + position.x * 30.) * 20., uTime * 9.) + vec3(sin(uTime * .7 + position.z * 40.), cos(uTime * .5 + position.y * 50.), 0.) * 30.;
          p = mod(p, box) - box * vec3(.5, 0., .5) + uCenter;
          vec4 mv = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp(uSize * 900. / -mv.z, 1., 24.); vA = smoothstep(80000., 400., -mv.z) * (.4 + .6 * fract(position.x * 91.)); }`,
      fragmentShader: `uniform vec3 uCol; varying float vA; void main() { float d = length(gl_PointCoord - .5); gl_FragColor = vec4(uCol * smoothstep(.5, 0., d) * vA, 1.); }` });
    const p = new T.Points(g, mat); p.frustumCulled = false; return p;
  }

  // ----- the camera: the world's own (eye height, looking around, travel, lens), moved by a camera layer -----
  // the props from the top down to ID, for where it is in the world
  function chain(list, id, up = []) {
    for (const P of Array.isArray(list) ? list : []) { if (P?.id === id) return [...up, P]; const f = chain(P?.children, id, [...up, P]); if (f) return f; }
    return null;
  }
  function partMatrix(o, id, tw) {
    const parts = chain(o.objects, id); if (!parts) return null;
    const m = new T.Matrix4().makeTranslation(0, -(+o.eye || 1.7) * M, 0), q = new T.Quaternion(), e = new T.Euler();
    for (const P of parts) {
      // a body the simulation moves is where it has got to; a cloth or an arm drawn in place is aimed at by where it stands
      const sp = P === parts[0] && World.simPose?.(P, tw, o);
      if (sp && !sp.own) { m.multiply(new T.Matrix4().compose(new T.Vector3(sp.x[0] * M, sp.x[1] * M, sp.x[2] * M), new T.Quaternion(...sp.q), new T.Vector3(...scale3(sp.s ?? keyed(P, 'scale', tw, P.scale ?? 1))))); continue; }
      const at = placeOf(P, tw), turn = keyed(P, 'turn', tw, P.turn || [0, 0, 0]), spin = P.spin || [0, 0, 0];
      e.set(deg((+turn[0] || 0) + (+spin[0] || 0) * tw), deg((+turn[1] || 0) + (+spin[1] || 0) * tw), deg((+turn[2] || 0) + (+spin[2] || 0) * tw), 'YXZ');
      if (P.plan && World.planAt?.(P, tw)) e.y = World.planAt(P, tw).yaw;
      else if (P.face === 'travel') { const h = heading(P, tw); if (h != null) e.y = h + deg(+turn[1] || 0); }
      q.setFromEuler(e);
      m.multiply(new T.Matrix4().compose(new T.Vector3((+at[0] || 0) * M, ((+at[1] || 0) + (+P.bob || 0) * Math.sin(tw * 2.1 + (+at[0] || 0))) * M, (+at[2] || 0) * M), q,
        new T.Vector3(...scale3(keyed(P, 'scale', tw, P.scale ?? 1)))));
    }
    return { m, P: parts[parts.length - 1] };
  }
  // the camera prop that films at T: the one the shot list last cut to, or before any cut the world's default camera
  // (a cut to none goes back to the world's own camera)
  function shotAt(o, t) {
    const list = Array.isArray(o.shots) ? o.shots : []; let cur = null;
    for (const s of list) if (+s.t <= t + 1e-6 && (!cur || +s.t >= +cur.t)) cur = s;
    if (!cur) return o.defaultCam && findPart(o.objects, o.defaultCam)?.P?.type === 'camera' ? o.defaultCam : null;
    return cur.cam ? cur.cam : null;
  }
  // a camera prop as the camera: where it stands, what it looks at, its lens, focus and the shake of a hand holding it
  function propCamera(o, id, tw) {
    const f = partMatrix(o, id, tw); if (!f || f.P.type !== 'camera') return null;
    const P = f.P, lens = clamp(+P.lens || 35, 6, 400), cam = new T.PerspectiveCamera(2 * Math.atan(12 / lens) * 180 / Math.PI, S.w / S.h, 5, 4e6);
    f.m.decompose(cam.position, cam.quaternion, new T.Vector3());
    // how high on what it looks at it aims: "aim" in metres, or "face", "body" or "feet" for a character; else the
    // middle of a prop's size
    const aimY = Q => { const a = P.aim, h = World.aimHeight?.(Q, a);
      if (a !== undefined && a !== null && a !== '' && isFinite(+a)) return +a * M;
      if (h != null) return h * M;
      return (+(Q.size?.[1]) || 0) * M / 2; };
    // following a prop: standing off from it by "offset" (metres, along the world's axes), a beat behind it ("lag"
    // seconds, smoothing its moves), and looking at it unless it is told to look at something else
    const follow = P.follow ? partMatrix(o, P.follow, tw) : null;
    if (follow) {
      const lag = clamp(+(P.lag ?? .3) || 0, 0, 3), p = new T.Vector3(), sum = new T.Vector3(), off = keyed(P, 'offset', tw, P.offset || [0, 1.5, 4]);
      for (let i = 0; i < 5; i++) { partMatrix(o, P.follow, tw - lag * i / 4).m.decompose(p, new T.Quaternion(), new T.Vector3()); sum.add(p); }
      sum.multiplyScalar(1 / 5); cam.position.set(sum.x + (+off[0] || 0) * M, sum.y + (+off[1] || 0) * M, sum.z + (+off[2] || 0) * M);
    }
    const lookId = P.lookAt || (follow ? P.follow : null);
    const look = lookId ? partMatrix(o, lookId, tw) : null, ahead = new T.Vector3();
    if (look) { look.m.decompose(ahead, new T.Quaternion(), new T.Vector3()); ahead.y += aimY(look.P); cam.up.set(0, 1, 0); cam.lookAt(ahead); cam.rotateZ(deg(-(+(P.turn?.[2]) || 0))); }
    else if (P.face === 'travel') { const h = heading(P, tw); if (h != null) { cam.rotation.set(deg(+(P.turn?.[0]) || 0), h + Math.PI, deg(+(P.turn?.[2]) || 0), 'YXZ'); } }
    // a hand-held camera wanders a little, the same way every time
    const sh = clamp(+P.shake || 0, 0, 100) / 100;
    if (sh) { const n = (a, b, c) => Math.sin(tw * a + b) * .6 + Math.sin(tw * c + b * 2.3) * .4;
      cam.rotateX(deg(n(1.7, .3, 4.3) * 1.4 * sh)); cam.rotateY(deg(n(1.3, 1.1, 3.7) * 1.6 * sh)); cam.rotateZ(deg(n(.9, 2.1, 2.9) * .8 * sh));
      cam.position.y += n(2.3, .7, 5.1) * 1.5 * sh; }
    cam.updateMatrixWorld(); cam.updateProjectionMatrix();
    const fwd = new T.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
    const focusAt = P.focusOn ? partMatrix(o, P.focusOn, tw) : look;
    let d = +P.focus > 0 ? +P.focus * M : 1000;
    if (focusAt) { const p = new T.Vector3(); focusAt.m.decompose(p, new T.Quaternion(), new T.Vector3()); p.y += aimY(focusAt.P); d = Math.max(10, p.distanceTo(cam.position)); }
    cam.userData.d = d; cam.userData.focus = d; cam.userData.target = cam.position.clone().addScaledVector(fwd, d);
    if (+P.dof > 0) cam.userData.dof = +P.dof;
    if (+P.aperture > 0) cam.userData.aperture = +P.aperture;
    // A physical focus plane is perpendicular to the optical axis; the
    // Euclidean distance to an off-centre prop is not the focus distance.
    let axial = +P.focus > 0 ? +P.focus * M : d;
    if (!(+P.focus > 0) && focusAt) {
      const p = new T.Vector3(); focusAt.m.decompose(p,new T.Quaternion(),new T.Vector3());
      p.y += aimY(focusAt.P); const depth = p.sub(cam.position).dot(fwd);
      if (depth > 0) axial = depth;
    }
    cam.userData.focusAxial = axial;
    cam.userData.prop = id;
    return cam;
  }
  // world time: the timeline's time, slowed or sped by the world's speed (%, keyed for ramps)
  const paceMemo = new Map();
  // the world's own time at the film's T: the film's time, at the world's speed; or, with a clock, the time its clock
  // started at when the layer came on, run on from there (as a clip plays on from its in point), so a world can be
  // cut in anywhere and its action still starts where it should
  function worldTime(L, t) {
    if (!L) return t;
    const c = L.p?.clock, from = c === '' || c == null || !isFinite(+c) ? null : Math.max(0, +c);
    const base = from == null ? 0 : (+L.in || 0), u = Math.max(0, t - base);
    if (!L.keys?.pace?.length) { const p = L.p?.pace; return (from ?? 0) + u * (p == null || p === '' || !isFinite(+p) ? 100 : Math.max(0, +p)) / 100; }
    const key = JSON.stringify(L.keys.pace) + '|' + t + '|' + from + '|' + base, hit = paceMemo.get(L.id);
    if (hit?.key === key) return hit.v;
    let v = from ?? 0; const dt = 1 / 120;
    for (let x = 0; x < u; x += dt) v += Math.max(0, +val(L, 'pace', base + Math.min(u, x + dt / 2)) || 0) / 100 * Math.min(dt, u - x);
    paceMemo.set(L.id, { key, v }); return v;
  }
  function camera(t, o, L = null) {
    const shot = shotAt(o, t); if (shot) { const c = propCamera(o, shot, worldTime(L, t)); if (c) return c; }
    const C = R().cameraState(t), lens = clamp(+o.lens || 35, 6, 400), zoom = Math.max(.05, +C.zoom || 1);
    const half = Math.atan(12 / lens), d0 = (S.h / 2) / Math.tan(half);
    // high up the ground is far off: what the camera can see stretches with the eye's height (the eye's own arms are
    // drawn apart, so the near limit can grow too)
    const up = Math.max(0, +o.eye || 0) * M;
    const cam = new T.PerspectiveCamera(2 * Math.atan(Math.tan(half) / zoom) * 180 / Math.PI, S.w / S.h, clamp(up * 2e-5, 5, 2000), Math.max(4e6, up * 40));
    const a = deg((+C.orbit || 0) + (+o.heading || 0)), b = deg(C.tilt), d = Math.max(1, d0 - (+C.dolly || 0)), tr = (+o.travel || 0) * M;
    const tx = C.x - S.w / 2 - Math.sin(a) * tr, ty = -(C.y - S.h / 2), tz = -Math.cos(a) * tr;
    cam.position.set(tx + d * Math.sin(a) * Math.cos(b), ty + d * Math.sin(b), tz + d * Math.cos(a) * Math.cos(b));
    cam.up.set(0, 1, 0); cam.lookAt(tx, ty, tz); cam.rotateX(deg(o.pitch)); if (C.rotation) cam.rotateZ(-deg(C.rotation));
    cam.updateMatrixWorld(); cam.updateProjectionMatrix(); cam.userData.target = new T.Vector3(tx, ty, tz); cam.userData.d = d;
    return cam;
  }

  function optics(cam, o) {
    const focus = cam.userData.focusAxial ?? cam.userData.focus ?? (o.focus > 0 ? o.focus * M : cam.userData.d || 1000);
    return LensOptics.describe(cam.userData.aperture ?? o.aperture, cam.fov, cam.aspect, focus/M, M);
  }

  // ----- which world a layer is in: a 3D shape or model above a world layer, up to the next one -----
  function worldOf(L, t) {
    if (L.type !== 'shape3d' && L.type !== 'model') return null;
    const i = S.layers.indexOf(L);
    for (let j = i - 1; j >= 0; j--) { const W = S.layers[j]; if (W.type === 'world' && visibleAt(W, t) && !W.hidden) return W; }
    return null;
  }
  const members = (W, t) => { const i = S.layers.indexOf(W), out = [];
    if (i < 0) return out;   // a world outside the stack (Model mode's workshop) holds only its own props
    for (let j = i + 1; j < S.layers.length; j++) { const L = S.layers[j]; if (L.type === 'world') break;
      if ((L.type === 'shape3d' || L.type === 'model') && visibleAt(L, t) && !L.hidden) out.push(L); }
    return out; };

  // ----- one renderer, one composer: the world through its lens -----
  let renderer = null, failed = !T, composer = null, passes = null, pmrem = null;
  function gl() {
    if (renderer || failed) return renderer;
    try {
      renderer = new T.WebGLRenderer({ antialias: false, alpha: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
      renderer.outputColorSpace = T.SRGBColorSpace; renderer.toneMapping = T.ACESFilmicToneMapping;
      renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFShadowMap;
      pmrem = new T.PMREMGenerator(renderer);
    } catch (e) { failed = true; renderer = null; console.warn('3D worlds are off: this browser has no WebGL.', e); }
    return renderer;
  }
  // Light shafts: the bright sky streaked out from the sun across what stands in front of it (in the light, before
  // tone mapping).
  const RAYS = { uniforms: { tDiffuse: { value: null }, tDepth: { value: null }, uSun: { value: new T.Vector2(.5, .5) }, uOn: { value: 0 },
      uTint: { value: new T.Color(1, .9, .7) }, uAspect: { value: 1 }, uTime: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform sampler2D tDiffuse, tDepth; uniform vec2 uSun; uniform float uOn, uAspect, uTime; uniform vec3 uTint; varying vec2 vUv;
      float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233)) + uTime) * 43758.5453); }
      // what lets light through here: open sky (nothing drawn), as bright as it is
      vec3 open(vec2 p) { if (p.x < 0. || p.y < 0. || p.x > 1. || p.y > 1.) return vec3(0.);
        if (texture2D(tDepth, p).x < 1.) return vec3(0.);
        vec3 c = texture2D(tDiffuse, p).rgb; return c * smoothstep(.25, 1.6, dot(c, vec3(.3, .59, .11))); }
      void main() { vec4 base = texture2D(tDiffuse, vUv); if (uOn <= 0.) { gl_FragColor = base; return; }
        // marched toward the sun (or as far as the picture's edge), jittered so 64 steps read as a smooth shaft
        vec2 toSun = uSun - vUv; float len = length(toSun); vec2 d = toSun / 64. * min(1., 1.4 / max(len, 1e-3));
        vec2 p = vUv + d * h(vUv * 911.); float w = 1.; vec3 acc = vec3(0.);
        for (int i = 0; i < 64; i++) { p += d; acc += open(p) * w; w *= .972; }
        // the shafts are brightest looking toward the light, and fade away from it
        float near = 1. / (1. + 1.2 * length((vUv - uSun) * vec2(uAspect, 1.)));
        gl_FragColor = vec4(base.rgb + acc / 64. * uOn * 2.4 * uTint * near, base.a); }` };
  const FILM = { uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uGrain: { value: 0 }, uFringe: { value: 0 }, uAspect: { value: 1 },
      uSun: { value: new T.Vector2(.5, .5) }, uFlare: { value: 0 }, uStreak: { value: 0 }, uStar: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform sampler2D tDiffuse; uniform float uTime, uGrain, uFringe, uAspect, uFlare, uStreak, uStar; uniform vec2 uSun; varying vec2 vUv;
      float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main() { vec2 c = vUv - .5; vec2 off = c * dot(c, c) * uFringe * .06;
        vec3 col = vec3(texture2D(tDiffuse, vUv - off).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv + off).b);
        // anamorphic streaks: bright lights smeared sideways, blue
        if (uStreak > 0.) { vec3 s = vec3(0.); for (int i = -12; i <= 12; i++) { vec3 q = texture2D(tDiffuse, vUv + vec2(float(i) * .012, 0.)).rgb;
            s += max(q - .96, 0.) * (1. - abs(float(i)) / 13.); } col += s * vec3(.35, .55, 1.) * uStreak * .9; }
        // a flare: ghosts of the sun along the line through the middle, as bright as the sun shows
        if (uFlare > 0.) { float vis = smoothstep(.75, 1., dot(texture2D(tDiffuse, uSun).rgb, vec3(.33)));
          vec2 axis = vec2(.5) - uSun; vec3 f = vec3(0.);
          for (int i = 1; i <= 5; i++) { float k = float(i) * .42 - .25; vec2 g = uSun + axis * k * 2.; float r = .02 + .03 * fract(float(i) * .37);
            vec2 dd = (vUv - g) * vec2(uAspect, 1.); f += vec3(.9, .6 + .1 * float(i), .4 + .12 * float(i)) * smoothstep(r, r * .3, length(dd)) * .18; }
          vec2 ds = (vUv - uSun) * vec2(uAspect, 1.); f += vec3(1., .85, .6) * .25 / (1. + 90. * length(ds)) + vec3(.4, .6, 1.) * smoothstep(.006, 0., abs(ds.y)) * smoothstep(.6, 0., abs(ds.x)) * .6;
          col += f * vis * uFlare; }
        // a sunstar: a lens stopped down makes the sun a star of spikes, two for each of its seven blades, fringed with
        // colour at their tips; as strong as how much of the sun shows (through leaves, past a ridge: partly)
        if (uStar > 0.) { float vis = 0.;
          for (int i = 0; i < 9; i++) { vec2 o = vec2(mod(float(i), 3.) - 1., floor(float(i) / 3.) - 1.) * .004; vis += step(.97, dot(texture2D(tDiffuse, uSun + o).rgb, vec3(.33))); }
          vis /= 9.;
          vec2 dd = (vUv - uSun) * vec2(uAspect, 1.); float r = length(dd), a = atan(dd.y, dd.x) + .21;
          float spikes = 0.; for (int k = 0; k < 14; k++) { float ang = float(k) * 3.14159 / 7.; float da = abs(mod(a - ang + 3.14159, 6.28318) - 3.14159);
            spikes += exp(-da * da * (900. + 4000. * r)) * (k % 2 == 0 ? 1. : .7); }
          float fall = exp(-r * 9.) * .9 + .1 / (1. + r * 60.);
          vec3 tint = mix(vec3(1., .96, .88), vec3(.55, .75, 1.1) + vec3(.6, -.1, -.4) * sin(r * 90.), smoothstep(.04, .2, r) * .5);
          col += tint * spikes * fall * vis * uStar * 1.4 + vec3(1., .95, .85) * vis * uStar * .35 / (1. + r * r * 2500.); }
        float n = h(vUv * vec2(1931., 1931. / uAspect) + fract(uTime * 7.31)) - .5;
        float l = dot(col, vec3(.299, .587, .114));
        col += n * uGrain * .16 * (1. - abs(l - .45) * 1.1);
        gl_FragColor = vec4(col, 1.); }` };
  // Exponential height fog, as film and game engines draw air: thick low down, thinning with height, so a valley
  // fills with haze while the peaks stand clear of it, and lit by the sun where one looks towards it. Worked out
  // for every pixel from its depth: how much air lies along the ray to it, with the density falling off with
  // height (the integral of a e^-b(h) along the ray, in closed form), in the light, before tone mapping.
  const HAZE = { uniforms: { tDiffuse: { value: null }, tDepth: { value: null }, uOn: { value: 0 }, uDensity: { value: 0 }, uFall: { value: 250 },
      uGround: { value: 0 }, uGlow: { value: 0 }, uProjInv: { value: new T.Matrix4() }, uCamWorld: { value: new T.Matrix4() }, uCamPos: { value: new T.Vector3() },
      uSunDir: { value: new T.Vector3(0, 1, 0) }, uFogCol: { value: new T.Color() }, uFogToward: { value: new T.Color() }, uFogAway: { value: new T.Color() }, uSunCol: { value: new T.Color() } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform sampler2D tDiffuse, tDepth; uniform float uOn, uDensity, uFall, uGround, uGlow; uniform mat4 uProjInv, uCamWorld;
      uniform vec3 uCamPos, uSunDir, uFogCol, uFogToward, uFogAway, uSunCol; varying vec2 vUv;
      void main() { vec4 base = texture2D(tDiffuse, vUv); if (uOn <= 0.) { gl_FragColor = base; return; }
        float z = texture2D(tDepth, vUv).x; bool sky = z >= 1.;
        vec4 v = uProjInv * vec4(vUv * 2. - 1., (sky ? .5 : z) * 2. - 1., 1.); v /= v.w;
        vec3 dir = normalize((uCamWorld * vec4(v.xyz, 1.)).xyz - uCamPos);
        float dist = sky ? 1e5 : length((uCamWorld * v).xyz - uCamPos) / 100.;     // metres; the sky is as far as the air goes
        float b = 1. / max(uFall, 1.), h = (uCamPos.y - uGround) / 100., dh = dir.y * dist;
        float k = abs(b * dh) > 1e-4 ? (1. - exp(clamp(-b * dh,-50.,50.))) / (b * dh) : 1.;
        float amount = 1. - exp(-uDensity * exp(-b * max(h, 0.)) * dist * k);
        // the sky is fogged only where it meets the land, so its clouds and blue overhead stay
        if (sky) amount *= smoothstep(.3, 0., dir.y) * .85;
        float toSun = max(dot(dir, uSunDir), 0.);
        float az=clamp(dot(dir.xz,uSunDir.xz)/max(1e-6,length(dir.xz)*length(uSunDir.xz)),-1.,1.);
        vec3 ambient=uFogCol+(uFogToward-uFogCol)*pow(max(az,0.),2.)+(uFogAway-uFogCol)*max(-az,0.);
        vec3 fogc=ambient+uSunCol*(pow(toSun,6.)*.6+pow(toSun,40.)*1.4)*uGlow;
        gl_FragColor=vec4(mix(base.rgb,fogc,clamp(amount,0.,1.)),base.a); }` };
  function lens(W, H, scene, cam) {
    if (!composer) {
      composer = new T.EffectComposer(renderer, new T.WebGLRenderTarget(W, H, { type: T.HalfFloatType }));
      // the depth of what was drawn, for the height fog to know how far each pixel is: in full floats, as a mountain
      // 20 km off is a hair's breadth from the sky in an ordinary depth buffer, and would be fogged as sky
      for (const rt of [composer.renderTarget1, composer.renderTarget2]) rt.depthTexture = new T.DepthTexture(W, H, T.FloatType);
      const render = new T.RenderPass(scene, cam), ao = new T.GTAOPass(scene, cam, W, H),
        bokeh = new T.BokehPass(scene, cam, { focus: 1000, aperture: 0, maxblur: .01 }),
        bloom = new T.UnrealBloomPass(new T.Vector2(W, H), .3, .6, .82), out = new T.OutputPass(), film = new T.ShaderPass(FILM), rays = new T.ShaderPass(RAYS), drawRays = rays.render.bind(rays);
      // Retain Three's existing 41-tap fast bokeh blur, but use the physical
      // depth ratio for explicit f-stops instead of an arbitrary distance
      // difference. Legacy projects take the exact original shader branch.
      bokeh.uniforms.uPhysical = {value:0};
      bokeh.materialBokeh.fragmentShader = bokeh.materialBokeh.fragmentShader
        .replace('uniform float aperture;', 'uniform float aperture; uniform float uPhysical;')
        .replace('factor * aperture', '(uPhysical > .5 ? factor / max(-viewZ, .00001) : factor) * aperture');
      rays.render = (rr, w, r, dt, m) => { rays.uniforms.tDepth.value = r.depthTexture; drawRays(rr, w, r, dt, m); };
      // glows (halos, light pools, flares: sprites and see-through, additive things) are not surfaces: the contact
      // shade must not see them, or it draws each one as a dark square
      const drawAo = ao.render.bind(ao);
      ao.render = (...a) => {
        const hidden = [];
        ao.scene?.traverse(n => { if (!n.visible) return; const m = n.material, ms = Array.isArray(m) ? m : [m];
          if (n.isSprite || n.isPoints || n.userData.fine || ((n.isMesh || n.isLine) && ms.some(x => x && (x.blending === T.AdditiveBlending || (x.transparent && !x.depthWrite))))) { n.visible = false; hidden.push(n); } });
        try { drawAo(...a); } finally { for (const n of hidden) n.visible = true; }
      };
      const volume = World.volumePass(), haze = new T.ShaderPass(HAZE), drawHaze = haze.render.bind(haze);
      haze.render = (rr, w, r, dt, m) => { haze.uniforms.tDepth.value = r.depthTexture; drawHaze(rr, w, r, dt, m); };
      // what is right in front of the eye, drawn over the world with its own camera and depth: first person's
      // own arms and body (pov.js), sharp at a few centimetres however far off the ground below is
      const view = new T.RenderPass(new T.Scene(), new T.PerspectiveCamera()); view.clear = false; view.clearDepth = true; view.enabled = false;
      // a pixel gone to infinity or not-a-number (a highlight past what half floats hold, a shader dividing by
      // nothing) is black on its own, but bloom would spread it over the whole picture: such pixels are mended from
      // their neighbours, and the brightest kept within range, before the glow is worked out
      const clean = new T.ShaderPass({ uniforms: { tDiffuse: { value: null }, uPx: { value: new T.Vector2(1 / W, 1 / H) } },
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
        fragmentShader: `uniform sampler2D tDiffuse; uniform vec2 uPx; varying vec2 vUv;
          bool bad(vec3 c) { return any(isnan(c)) || any(isinf(c)); }
          void main() { vec4 c = texture2D(tDiffuse, vUv);
            if (bad(c.rgb)) { vec3 s = vec3(0.); float n = 0.;
              for (int i = 0; i < 8; i++) { float a = float(i) * .785398; for (float r = 2.; r < 40.; r *= 2.) {
                vec3 q = texture2D(tDiffuse, vUv + vec2(cos(a), sin(a)) * uPx * r).rgb; if (!bad(q)) { s += q; n += 1.; break; } } }
              c.rgb = n > 0. ? s / n : vec3(0.); }
            gl_FragColor = vec4(min(c.rgb, vec3(3e4)), c.a); }` });
      // the eye's own arms go on after the glow: the bright sky's bloom is the world's, not drawn over them
      // a film look's own pass (ink lines, a grade, brush strokes: filmlook.js), on the full range of light, before the glow
      const style = World.filmLook?.pass(W, H) || null;
      for (const p of [render, volume, haze, ao, bokeh, rays, clean, style, bloom, view, out, film]) if (p) composer.addPass(p);
      passes = { render, volume, clean, haze, ao, view, bokeh, rays, bloom, out, film, style };
    }
    // fine hair needs its edges worked out from several samples a pixel; anything else doesn't pay for them
    let fine = 0; scene.traverse(n => { if (n.userData.fine) fine = typeof Human !== 'undefined' && Human?.hair ? Human.hair.samples : 4; }); if (composer.renderTarget1.samples !== fine) for (const rt of [composer.renderTarget1, composer.renderTarget2]) { rt.samples = fine; rt.dispose(); }
    composer.setSize(W, H); passes.clean.uniforms.uPx.value.set(1 / W, 1 / H);
    for (const p of [passes.render, passes.ao, passes.bokeh]) { p.scene = scene; p.camera = cam; }
    return passes;
  }

  // ----- what stays between frames: a world's sky, ground, props, by what they were built from -----
  const built = new Map();      // world layer id -> { scene, parts, keys }
  let worldUse=0;
  const warmWorldLimit=4;
  function worldFor(L) {
    let B = built.get(L.id);
    if (!B) { const uniforms = { ...skyUniforms(), ...OceanSpectrum.uniforms(T), uWaves: { value: .6 }, uChop: { value: .5 }, uWaveQ: { value: .6 },uFoamAtlas:{value:null}, uGround: { value: 0 }, uWater: { value: new T.Color() }, uLight: { value: 1 } };
      const scene = new T.Scene(), sun = new T.DirectionalLight(0xffffff, 3), hemi = new T.HemisphereLight(0xffffff, 0x444444, .6);
      sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0004; sun.shadow.normalBias = 2; sun.shadow.radius = 4;
      const sc = sun.shadow.camera; sc.left = sc.bottom = -2500; sc.right = sc.top = 2500; sc.near = 10; sc.far = 40000;
      scene.add(sun, sun.target, hemi);
      const sky = skyMesh(uniforms); scene.add(sky);
      B = { scene, uniforms, sun, hemi, sky, keys: {} }; built.set(L.id, B); }
    if(!B.sky){B.sky=skyMesh(B.uniforms);B.scene.add(B.sky);}
    B.lastUse=++worldUse;B.cold=false;
    return B;
  }
  // swap a part when what it is built from changed
  function rebuild(B, name, key, make) {
    if (B.keys[name] === key) return B[name];
    if (B[name]) { const old=B[name];if(name==='shapedLand'&&typeof Native!=='undefined')Native.releaseTerrainTransport?.(old);B.scene.remove(old);if(B.solid)B.solid=B.solid.filter(x=>x!==old);const disposed=new Set();old.traverse?.(x => {
      if(!(x.isMesh||x.isPoints)||x.userData.keep)return;
      // Instance transform/color buffers belong to the instance object,
      // not its shared source geometry. Three releases them on dispose.
      if(x.isInstancedMesh)x.dispose?.();
      for(const d of [x.geometry,...(Array.isArray(x.material)?x.material:[x.material]),...(x._worldOwnedTextures||[])])if(d&&!disposed.has(d)){d.dispose?.();disposed.add(d)}
    }); }
    B.keys[name] = key; B[name] = key == null ? null : make();
    if (B[name]) B.scene.add(B[name]);
    return B[name];
  }
  // The shared asset may be removed while several sequences are cold/warm.
  // Release only its owned sculpted terrain samplers immediately.
  function releaseShapedSurface(id){
    for(const B of built.values())if(B.shapedLand?._surfaceAsset===id){
      delete B.keys.shapedLand;rebuild(B,'shapedLand',null,()=>null);B.stageRevision=(B.stageRevision||0)+1;
    }
  }
  // PMREM owns a render target (texture plus framebuffer), not only
  // its texture. Dispose the actual target when the sky changes or is cold.
  function releaseEnvironment(B) {
    if(B.scene.environment===B.env)B.scene.environment=null;
    if(B.envTarget)B.envTarget.dispose();else B.env?.dispose?.();
    B.envTarget=null;B.env=null;B.envKey=null;
  }
  // Keep costly procedural environment parts warm for the most recent
  // worlds and all worlds visible in the frame. User props/models,
  // project assets, their textures, and held editing states are not purged.
  function trimWorldEnvironment(current,t) {
    const active=new Set([current.id]);
    if(typeof S!=='undefined')for(const L of S.layers||[])if(L.type==='world'&&!L.hidden&&visibleAt(L,t))active.add(L.id);
    const warm=[...built.entries()].filter(([,B])=>!B.cold);
    const limit=Math.max(warmWorldLimit,active.size+1),cold=warm.filter(([id,B])=>!active.has(id)&&!B.hold).sort((a,b)=>a[1].lastUse-b[1].lastUse);
    let n=warm.length;
    for(const [id,B] of cold){
      if(n<=limit)break;
      for(const key of ['land','shapedLand','wheat','ocean','breaker','dust','mountainLand','mountainRoad','mountainPines','mountainMeadow','glacierGround','liquidSand','liquidTop','liquidStream']){
        if(B[key]){delete B.keys[key];rebuild(B,key,null,()=>null);}
      }
      if(typeof FieldPath!=='undefined')FieldPath.release(B);
      if(typeof Liquid!=='undefined')Liquid.release(id);
      if(B.sky){B.scene.remove(B.sky);B.sky.geometry.dispose();B.sky.material.dispose();B.sky=null;}
      releaseEnvironment(B);
      for(const k of ['map','mapPass'])if(B.sun.shadow[k]){B.sun.shadow[k].dispose();B.sun.shadow[k]=null;}
      B.sun.shadow.needsUpdate=true;B.stageRevision=(B.stageRevision||0)+1;B.cold=true;n--;
    }
  }
  const sunDir = o => { if (o._night > 0 && o._moon) o = { sunEl: o._moon.el, sunAz: o._moon.az }; const e = deg(clamp(+o.sunEl, -10, 90)), a = deg(o.sunAz); return new T.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)).normalize(); };

  // the sky as light: what metal and glass reflect, made again only when the sky changes
  // (later modules add to what it reflects: a product studio's backdrop and the panels of its soft lights)
  function environment(B, o) {
    const extra = World.envHooks.map(h => h(o)).filter(Boolean);
    const drift=o.clouds>0?Math.round(B.uniforms.uTime.value*(+o.wind||0)/50):0;
    const key = [o.sky, Math.round(o.sunEl), Math.round(o.sunAz), Math.round(o.sunPower||0), Math.round(o.clouds / 10),drift,Math.round((o._night || 0) * 20), ...extra.map(x => x.key)].join('|');
    if (B.envKey === key) return B.env;
    if (!pmrem) return null;     // staged to be drawn elsewhere (the server): no light from the sky needed here
    const s = new T.Scene(), m = skyMesh(B.uniforms); m.scale.setScalar(100); s.add(m);
    for (const x of extra) x.add(s, m);
    const target=pmrem.fromScene(s,0,.1,1000);releaseEnvironment(B);B.envTarget=target;B.env=target.texture;B.envKey=key;
    s.traverse(n => { if (n.isMesh) { n.geometry.dispose(); n.material.dispose(); } });
    return B.env;
  }

  // Set the world up as it is at T: its sky, light, ground, props and the 3D layers in it. What films it is separate.
  function stage(L, o, t, k = 1) {
    const Rr = renderer, B = worldFor(L), U = B.uniforms, lk = look(o), cam = camera(t, o, L), ground = -(+o.eye || 1.7) * M;
    // An editor can reuse its own camera-only view, but another draw may have
    // changed this scene's guides, props or layers in the meantime.
    B.stageRevision = (B.stageRevision || 0) + 1;
    // what moves by itself in the world moves on world time, slowed or sped by its speed
    const tl = t; t = worldTime(L, t); void tl;
    const sun = sunDir(o), elev = clamp(sun.y * 4 + .15, 0, 1);
    // the sky
    U.uSunDir.value.copy(sun); U.uZen.value.copy(lk.zen); U.uHor.value.copy(lk.hor); U.uSun.value.copy(lk.skySun).multiplyScalar((o.sunPower ?? 100) / 100);
    U.uLit.value.copy(lk.lit); U.uShade.value.copy(lk.shade); U.uPhys.value = lk.air ? lk.airMix ?? 1 : 0; U.uAir.value = lk.air?.tex || null; U.uClouds.value = o.sky === 'studio' || o.sky === 'space' ? 0 : clamp((o.sky === 'overcast' ? Math.max(80, o.clouds) : +o.clouds) / 100, 0, 1);
    if(U.uClouds.value>0&&!o.hdri&&window.RiptideCloudAtlas){U.uCloudAtlas.value=window.RiptideCloudAtlas.texture(T);U.uCloudAtlasReady.value=1;}else{U.uCloudAtlasReady.value=0;U.uCloudAtlas.value=null;}
    U.uTime.value = t; U.uWind.value = +o.wind || 0; U.uStars.value = o._stars != null ? o._stars : o.sky === 'night' ? 1 : o.sky === 'space' ? 2 : 0; U.uDisk.value = lk.disk; U.uFog.value = Math.max(0, +o.fog || 0) / 100 * .02;
    U.uGround.value = ground; U.uWaves.value = Math.max(0, +o.waves || 0); U.uChop.value = clamp((+o.chop || 0) / 100, 0, 1.5); U.uWaveQ.value = OceanSpectrum.waveQ(U.uWaves.value,U.uChop.value);
    U.uWater.value.copy(lin(o.water)); U.uLight.value = lk.uLight ?? (lk.air ? .2 + .9 * lk.light : .35 + .9 * elev * lk.power);
    B.sky.position.copy(cam.position);
    // the light: the sun, and the sky all round
    B.sun.color.copy(lk.sunTint);
    // The same cloud field that obscures the visible solar disc also reduces
    // direct preview light, without multiplying the soft reflected sky.
    const cloudData=U.uCloudAtlasReady.value?U.uCloudAtlas.value?.image?.data:null;
    const cloudTransmission=cloudData?window.RiptideCloudAtlas.transmission(cloudData,U.uCloudAtlas.value.image.width,sun,t,U.uWind.value,U.uClouds.value):1;
    B.sun.intensity = 3.2 * lk.light * (o.sunPower ?? 100) / 100 * cloudTransmission;
    B.sun.castShadow = B.sun.intensity > .0001;
    const stage = new T.Vector3(cam.userData.target.x, ground, cam.userData.target.z);
    B.sun.position.copy(stage).addScaledVector(sun, 20000); B.sun.target.position.copy(stage); B.sun.target.updateMatrixWorld();
    B.hemi.color.copy(lk.zen).lerp(lk.hor, .5); B.hemi.groundColor.copy(lin(o.ground === 'ocean' ? o.water : o.groundColor)).multiplyScalar(.6); B.hemi.intensity = .5 + .4 * lk.power;
    B.scene.environment = environment(B, o); B.scene.environmentIntensity = .55 + .45 * lk.power;
    // a sky photo (an HDRI from the library) lights and backs the world instead
    const photo = o.hdri && World.hdriHook ? World.hdriHook(B, o) : false;
    B.sky.visible = !photo;
    if (photo) {
      // Imported HDR radiance is illumination, not just a backdrop.
      // Avoid a second invented sun/hemi fill; practical lights are unchanged.
      B.sun.intensity = 0; B.sun.castShadow = false; B.hemi.intensity = 0;
    } else {
      if (B.hdrSky) { B.hdrSky.visible = false; B.hdrSky.material.uniforms.photo.value = null; }
      B.scene.background = null; B.scene.backgroundIntensity = 1;
      B.scene.backgroundRotation.set(0, 0, 0); B.scene.environmentRotation.set(0, 0, 0);
    }
    const fogC = lk.fog;
    B.scene.fog = o.fog > 0 ? new T.FogExp2(fogC, (+o.fog / 100) * .02 / M) : null;
    // the ground
    rebuild(B, 'ocean', o.ground === 'ocean' ? 'ocean' : null, () => oceanMesh(U));
    // a field far off is the colour of what grows in it
    const soil = o.ground === 'field' ? '#' + lin(o.groundColor).lerp(lin(o.plants), .45).getHexString(T.SRGBColorSpace) : o.groundColor;
    const duneCenter=o.ground==='desert'?((typeof Liquid!=='undefined'&&Liquid.groundAnchor(L,o))||Dunes.center(cam.position.x/M,cam.position.z/M)):null;
    B.duneCenter=duneCenter;
    const cropCenter=o.ground==='field'?FieldData.center(cam.position.x/M,cam.position.z/M):null;
    const cropShare=cropCenter?clamp(+o.grass,0,100)/100:0,cropHeight=Math.max(.05,+o.grassH||.9);
    rebuild(B,'land',['field','desert','floor'].includes(o.ground)?o.ground+soil+(o.floorFinish||'')+(duneCenter?.join(',')||cropCenter?.join(',')||'')+(cropCenter?cropShare+'|'+cropHeight:''):null,
      ()=>duneCenter?duneMesh(soil,o.floorFinish,duneCenter):groundMesh(o.ground,soil,o.floorFinish,cropCenter,cropShare,cropHeight));
    if (B.land) B.land.position.set(0, ground, 0);
    const share=o.ground==='field'?clamp(+o.grass,0,100)/100:0;
    if(!share&&typeof FieldPath !== 'undefined')FieldPath.release(B);
    const fieldCenter=share?cropCenter:null;
    const wheat=rebuild(B,'wheat',share?[share,(+o.grassH).toFixed(3),o.plants,...fieldCenter].join('|'):null,
      ()=>fieldMesh(share,Math.max(.05,+o.grassH||.9),o.plants,fieldCenter));
    if (wheat) { const u = wheat.userData.uniforms; wheat.position.set(0, ground, 0); u.uTime.value = t;
      // the wheat's own sway (worlds from before it follow the wind); looped, each speed is a whole number of swings over the video
      u.uWind.value = Math.max(0, +(o.sway ?? o.wind) || 0);
      const fit=f=>FieldData.frequency(Math.max(.1,World.worldTime(L,S.dur)),true,f);
      u.uF1.value = o.swayLoop ? fit(1.7) : 1.7; u.uF2.value = o.swayLoop ? fit(3.1) : 3.1; }
    // a breaking wave
    const swell = o.ground === 'ocean' ? Math.max(0, +o.swell || 0) : 0;
    const br = rebuild(B, 'breaker', swell > 0 ? 'breaker' : null, () => breakerMesh(U));
    if (br) { const key = `${swell.toFixed(2)}|${(+o.curl).toFixed(3)}`;
      if (br.userData.key !== key) { br.geometry.dispose(); br.geometry = breakerGeometry(swell, clamp(+o.curl, 0, 1)); br.userData.key = key; }
      br.position.set(0, ground - .35 * M, -(+o.waveDist || 0) * M); br.rotation.set(0, deg(o.waveAngle), 0); }
    // dust
    const motes = Math.round(clamp(+o.dust || 0, 0, 100) * 40), dust = rebuild(B, 'dust', motes ? motes : null, () => dustPoints(motes));
    if (dust) { const u = dust.material.uniforms; u.uTime.value = t; u.uWind.value = +o.wind || 0; u.uCenter.value.set(stage.x, ground, stage.z);
      u.uCol.value.copy(lk.sunTint).multiplyScalar(.6 * Math.min(1, lk.light) + .1); u.uSize.value = 1.4; }
    // props: built again when they change, or every frame when they move with time; not while one is held
    // (people who look at the camera look again when it moves)
    const objKey = JSON.stringify(o.objects || []), eyed = objKey.includes('"eyes":"');
    const pkey = objKey + (animated(o.objects) ? '@' + t : '') + (World.simTag?.(o, t) ?? '') + (eyed ? '|' + cam.position.toArray().map(v => Math.round(v)).join() : '') + '#' + World.version;
    if ((B.propsKey !== pkey || !B.props) && B.hold !== true) {
      const previous = B.props;
      // what the props see while they are built: the camera and the world, for a person's eyes (people.js)
      World.stageCtx = { cam, o, t };
      try { B.props = buildProps(o.objects, t, B); } finally { World.stageCtx = null; }
      // Reused nodes have already moved to the new root. Dispose lights only
      // in the discarded subtrees (not those in retained imported models).
      if (previous) { B.scene.remove(previous); previous.traverse(n => { if (n.isLight) n.dispose?.(); if(n.userData.customArmatureMesh){n.geometry.dispose();n.skeleton.dispose();} }); }
      B.propsKey = pkey; B.scene.add(B.props); }
    B.props.position.set(0, ground, 0);
    // guides (camera props) show only in the scene editor's own views
    B.props.traverse(n => { if (n.userData.guide) n.visible = !!World.showGuides;
      if (n.userData.legacyLightCone) n.visible = !(+o.volume > 0);
      if (n.isSpotLight) { const far = +o.volume > 0 ? Math.max(500, clamp(+o.volumeReach || 20, 2, 60) * M + n.getWorldPosition(new T.Vector3()).distanceTo(cam.position)) : 500;
        if (n.shadow.camera.far !== far) { n.shadow.camera.far = far; n.shadow.camera.updateProjectionMatrix(); } } });
    // the 3D shapes and models above it
    // (kept as they are while the scene editor's gizmo holds one, so it is not swapped from under it)
    if (!(B.hold === true && B.members?.length)) {
      for (const m of B.members || []) { B.scene.remove(m); m.userData.dispose?.(); }
      B.members = [];
      for (const M2 of members(L, tl)) { const os = state(M2, tl), obj = R().object(M2, os, tl, k, drawContent); if (!obj) continue;
        obj.userData.layerId = M2.id;
        obj.traverse(x => { if (x.isMesh) { x.castShadow = x.receiveShadow = true; } }); B.scene.add(obj); B.members.push(obj); }
    }
    applyFilmResponse(Rr, o);
    for (const h of World.stageHooks) h({ L, B, o, t, ground, cam, k, Rr });
    trimWorldEnvironment(L,tl);
    return { B, cam, ground };
  }
  function draw(c, L, o, t) {
    const Rr = gl(); if (!Rr) return false;
    const bx = boxOf(o), k = c.getTransform().a || 1, W = Math.max(1, Math.min(8192, Math.round(bx.w * k))), H = Math.max(1, Math.min(8192, Math.round(bx.h * k)));
    if (Rr.domElement.width !== W || Rr.domElement.height !== H) Rr.setSize(W, H, false);
    const { B, cam } = stage(L, o, t, k);
    fitLens(cam, bx);
    // a frame already finished another way (path traced, for an export)
    const done = finished.get(L.id);
    if (done && done.key === frameKey(L, o, t)) { const q = c.imageSmoothingQuality; c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high'; c.drawImage(done.canvas, bx.x, bx.y, bx.w, bx.h); c.imageSmoothingQuality = q; }
    else { sharpShadow(built.get(L.id), 2048); c.drawImage(film(B, cam, o, t, W, H), bx.x, bx.y, bx.w, bx.h); }
    if (!bx.fit) bars(c, o);
    return true;
  }
  // where a world draws: the whole frame (cropped to its box by the canvas), or, fitted, its picture made for its own
  // box, at that box's shape (a picture in the picture, a split screen, a grid of shots)
  function boxOf(o) {
    if (o.boxed === true || o.boxed === 'true') {
      const sc = (+o.scale || 1), w = (o.w ?? S.w) * sc * (+o.sx || 1), h = (o.h ?? S.h) * sc * (+o.sy || 1);
      if (w > 2 && h > 2) return { fit: true, x: (o.x ?? S.w / 2) - w / 2, y: (o.y ?? S.h / 2) - h / 2, w, h };
    }
    return { fit: false, x: 0, y: 0, w: S.w, h: S.h };
  }
  function fitLens(cam, bx) { if (bx.fit && cam) { cam.aspect = bx.w / bx.h; cam.updateProjectionMatrix(); } }
  // black bars top and bottom, for a wider picture than the canvas
  function bars(c, o) {
    const r = +o.letterbox; if (!(r > 0) || S.w / S.h >= r) return;
    const h = (S.h - S.w / r) / 2; c.save(); c.globalAlpha = 1; c.filter = 'none'; c.fillStyle = '#000'; c.fillRect(0, 0, S.w, h); c.fillRect(0, S.h - h, S.w, h); c.restore();
  }
  // Frames finished before they are kept, for an export (or an agent's look): path traced, and with motion blur, a
  // frame made of moments across the shutter's time, laid over each other.
  const finished = new Map();
  // film grain is per pixel, so a frame drawn larger and shrunk would average it away: it is drawn that much stronger
  let grainK = 1;
  // what a frame is made of: a layer's state, less the notes the canvas leaves on it while drawing (its time, as _t),
  // or a frame finished for an export would never match the one drawn and the export would get the plain one
  const stateKey = o => JSON.stringify(o, (k, v) => k[0] === '_' ? undefined : v);
  const frameKey = (L, o, t) => `${t}|${stateKey(o)}|${World.version}`;
  // what the frame needs loaded (a model, a person's body, a texture) is asked for by building it once; then the
  // frame waits for it, up to half a minute, so it is never filmed with a stand-in
  async function loaded(t) {
    if (gl()) {
      for (const L of S.layers) if (L.type === 'world' && !L.hidden && visibleAt(L, t)) { try { stage(L, state(L, t), t); } catch (_) { /* drawn as it can be */ } }
      for (let i = 0; i < 600 && World.pending > 0; i++) await new Promise(r => setTimeout(r, 50));
    }
  }
  async function prepareFrame(t) {
    const active=new Set(S.layers.filter(L=>L.type==='world'&&!L.hidden&&visibleAt(L,t)).map(L=>L.id));
    for(const [id,done] of finished)if(!active.has(id)){done.canvas.width=1;done.canvas.height=1;finished.delete(id);}
    await loaded(t);
    for (const L of S.layers) {
      if (L.type !== 'world' || L.hidden || !visibleAt(L, t)) continue;
      const o = state(L, t);
      // Native.prepareFrame has already traced this frame at the requested quality.
      // Do not render (and retain) a second supersampled WebGL image that Native.draw will never use.
      if (o.render === 'native' && typeof Native !== 'undefined' && Native) { finished.delete(L.id); continue; }
      const path = o.render === 'path' && World.traceFrame, shutter = clamp(+o.shutter || 0, 0, 360);
      // supersampled: a kept frame is drawn at twice the size, every edge, thin line and highlight worked out from
      // four samples a pixel, and shrunk as it is placed (path tracing already gathers many samples a pixel, and a
      // frame filmed all round is laid out from pictures sharper than itself)
      const ss = path || panoOn(o) ? 1 : clamp(Math.round(+(World.supersample ?? 2)) || 1, 1, 3);
      if (!path && !shutter && ss < 2) { finished.delete(L.id); continue; }
      if (!gl()) return;
      const bx = boxOf(o), W = Math.min(8192, Math.round(bx.w * ss)), H = Math.min(8192, Math.round(bx.h * ss)), n = shutter ? (path ? 4 : 10) : 1, fps = (typeof exportOpts !== 'undefined' && +exportOpts.fps) || 30;
      grainK = W / bx.w;
      const cv = finished.get(L.id)?.canvas || document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d');
      for (let i = 0; i < n; i++) {
        const ts = n === 1 ? t : Math.max(0, t + ((i + .5) / n - .5) * (shutter / 360) / fps), os = n === 1 ? o : state(L, ts);
        if (renderer.domElement.width !== W || renderer.domElement.height !== H) renderer.setSize(W, H, false);
        const st = stage(L, os, ts); fitLens(st.cam, bx);
        // the sun's shadow in a kept frame: twice as fine, so the edge of a shadow close to the lens is not stepped
        sharpShadow(built.get(L.id), ss > 1 ? 4096 : 2048);
        // a 360 or dome frame is filmed in six directions and laid out flat (pano.js); the path tracer films through a lens
        let src = renderer.domElement;
        if (path && !os.pass && !panoOn(os) && !(typeof Stereo !== 'undefined' && Stereo.on(os))) await World.traceFrame(L, os, ts, st.B, st.cam, W, H, Math.max(1, Math.round((+os.samples || 128) / n)));
        else src = film(st.B, st.cam, os, ts, W, H);
        // kept before the page gets a turn: the editor's own view draws into the same canvas, at its own size
        g.globalAlpha = 1 / (i + 1); g.drawImage(src, 0, 0, W, H);
        if (!path) await new Promise(r => setTimeout(r, 0));
      }
      grainK = 1;
      finished.set(L.id, { key: frameKey(L, o, t), canvas: cv });
    }
  }
  function sharpShadow(B, n) {
    const sh = B?.sun?.shadow; if (!sh || sh.mapSize.x === n) return;
    sh.mapSize.set(n, n); sh.map?.dispose(); sh.map = null;
  }
  // the staged world filmed as the frame needs it: through its lens, or all round (360, a dome, a little planet: pano.js),
  // and the canvas that holds the picture
  const panoOn = o => typeof Pano !== 'undefined' && Pano.on(o);
  function film(B, cam, o, t, W, H) {
    if (panoOn(o)) return Pano.shoot(cam, o, W, H, (c2, o2, F) => { if (renderer.domElement.width !== F || renderer.domElement.height !== F) renderer.setSize(F, F, false); shoot(B, c2, o2, t, F, F); return renderer.domElement; });
    // in 3D through the lens (stereo.js): filmed from two eyes
    if (typeof Stereo !== 'undefined' && Stereo.on(o)) return Stereo.shoot(cam, o, W, H, (c2, w, h) => { if (renderer.domElement.width !== w || renderer.domElement.height !== h) renderer.setSize(w, h, false); shoot(B, c2, o, t, w, h); return renderer.domElement; });
    shoot(B, cam, o, t, W, H); return renderer.domElement;
  }
  // film the staged world through its lens, into the renderer's canvas
  function shoot(B, cam, o, t, W, H) {
    const Rr = renderer;
    if (o.pass && World.passShoot) return World.passShoot({ renderer: Rr, B, cam, o, t, W, H });
    applyFilmResponse(Rr, o);
    const P = lens(W, H, B.scene, cam);
    World.configureVolume(P.volume, B, cam, o);
    const V = World.viewModel?.(B, cam, o, t); P.view.enabled = !!V; if (V) { P.view.scene = V.scene; P.view.camera = V.camera; }
    P.ao.enabled = o.ao > 0; if (P.ao.enabled) { P.ao.blendIntensity = clamp(o.ao / 100, 0, 1); P.ao.updateGtaoMaterial?.({ radius: 60, distanceExponent: 1, thickness: 40, scale: 1 }); }
    // a camera prop's own focus and depth of field, else the world's
    const dof = cam.userData.dof ?? o.dof, focus = cam.userData.focus ?? (o.focus > 0 ? o.focus * M : cam.userData.d);
    P.bokeh.enabled = dof > 0; P.bokeh.uniforms.focus.value = focus; P.bokeh.uniforms.aperture.value = clamp(dof / 100, 0, 2) * 3e-5;
    P.bokeh.uniforms.maxblur.value = .004 + .016 * clamp(dof / 100, 0, 1.5);
    const optical = optics(cam,o);
    P.bokeh.uniforms.uPhysical.value = optical ? 1 : 0;
    P.bokeh.uniforms.aspect.value = cam.aspect;
    if (optical) {
      P.bokeh.enabled = true;
      P.bokeh.uniforms.focus.value = optical.focus * M;
      P.bokeh.uniforms.aperture.value = optical.previewCoefficient;
      // Bound the cheap screen-space gather; very large blur uses true
      // aperture rays in Path traced or Photoreal rather than sparse taps.
      P.bokeh.uniforms.maxblur.value = .25;
    }
    // height fog: the sky's horizon colour, lit by how high the sun is; brighter towards the sun
    const hz = P.haze.uniforms, lk = look(o), elev = clamp(sunDir(o).y * 4 + .15, 0, 1);
    P.haze.enabled = +o.haze > 0 && !P.volume.enabled; hz.uOn.value = P.haze.enabled ? 1 : 0; hz.uDensity.value = clamp(+o.haze || 0, 0, 100) * 4e-5;
    hz.uFall.value = Math.max(1, +o.hazeFall || 250); hz.uGlow.value = clamp((o.hazeGlow == null ? 60 : +o.hazeGlow) / 100, 0, 3);
    hz.uGround.value = -(+o.eye || 1.7) * M; cam.updateMatrixWorld(); hz.uProjInv.value.copy(cam.projectionMatrixInverse); hz.uCamWorld.value.copy(cam.matrixWorld);
    hz.uCamPos.value.setFromMatrixPosition(cam.matrixWorld); hz.uSunDir.value.copy(sunDir(o));
    if(lk.air) {
      const mean=lk.fog.clone().lerp(lk.zen,.15),c=v=>new T.Color(v[0],v[1],v[2]).lerp(lk.zen,.15);
      const direct=clamp((o.sunPower??100)/100,0,1)*(lk.airMix??1)*(1-.18*clamp((+o.clouds||0)/100,0,1));
      hz.uFogCol.value.copy(mean).lerp(c(lk.air.side),direct);
      hz.uFogToward.value.copy(mean).lerp(c(lk.air.hor),direct);
      hz.uFogAway.value.copy(mean).lerp(c(lk.air.anti),direct);
      hz.uGlow.value*=.55; // directional Mie colour already in the ambient
    }else{
      hz.uFogCol.value.copy(lk.hor).lerp(lk.zen,.15).multiplyScalar((.35+.9*elev)*lk.power*.75);
      hz.uFogToward.value.copy(hz.uFogCol.value);hz.uFogAway.value.copy(hz.uFogCol.value);
    }
    hz.uSunCol.value.copy(lk.sunTint).multiplyScalar(lk.light*(o.sunPower??100)/100);
    P.bloom.enabled = o.bloom > 0; P.bloom.strength = clamp(o.bloom / 100, 0, 3) * .6; P.bloom.radius = .55; P.bloom.threshold = 1.1;
    // a soft knee, not a cliff: a real sky's glow round a low sun is above the threshold over a wide area, and a hard
    // cut there drew the glow's edge as a line
    if (P.bloom.highPassUniforms?.smoothWidth) P.bloom.highPassUniforms.smoothWidth.value = 1.5;
    const fu = P.film.uniforms; fu.uTime.value = t; fu.uGrain.value = clamp(o.grain / 100, 0, 2) * grainK; fu.uFringe.value = clamp(o.fringe / 100, 0, 3); fu.uAspect.value = W / H;
    // where the sun is on the picture, for light shafts and a flare
    const sp = cam.position.clone().addScaledVector(sunDir(o), 1e5).project(cam), seen = sp.z < 1 && Math.abs(sp.x) < 1.3 && Math.abs(sp.y) < 1.3;
    const su = new T.Vector2((sp.x + 1) / 2, (sp.y + 1) / 2);
    // shafts need the light to be in front of the eye, but not on the picture: light pouring in from above a cave mouth
    const ahead = sp.z < 1 && Math.abs(sp.x) < 3.5 && Math.abs(sp.y) < 3.5;
    P.rays.enabled = (+o.godrays > 0) && !(+o.volume > 0) && ahead; P.rays.uniforms.uSun.value.copy(su); P.rays.uniforms.uOn.value = clamp(+o.godrays / 100, 0, 2);
    P.rays.uniforms.uAspect.value = W / H; P.rays.uniforms.uTime.value = t % 10;
    P.rays.uniforms.uTint.value.copy(lk.sunTint);
    fu.uSun.value.copy(su); fu.uFlare.value = seen && !o.hdri ? clamp(+o.flare / 100, 0, 2) : 0; fu.uStar.value = seen ? clamp(+o.star / 100 || 0, 0, 2) : 0; fu.uStreak.value = clamp(+o.streaks / 100, 0, 2);
    if (P.style) World.filmLook.shoot({ pass: P.style, B, cam, o, t, W, H, renderer: Rr });
    composer.render();
  }
  // the camera that films a 3D layer standing in a world, for where it lands on the canvas
  R3D.worldCamera = (L, t) => { const W = worldOf(L, t); return W ? camera(t, state(W, t), W) : null; };

  // ----- scenes to start from -----
  // Each sets a world's settings and props, and keys a slow camera move across the composition.
  const rig = () => {
    const body = { type: 'box', at: [0, 1.32, 0], size: [.34, .27, .3], round: .025, finish: 'worn-metal', children: [] };
    return [
      { type: 'group', at: [0, 0, 0], turn: [0, 28, 0], children: [
        body,
        { type: 'box', at: [0, 1.475, .02], size: [.32, .035, .32], round: .01, finish: 'worn-metal' },
        { type: 'box', at: [-.07, 1.53, .02], size: [.035, .08, .035], round: .008, finish: 'worn-metal' },
        { type: 'box', at: [.07, 1.53, .02], size: [.035, .08, .035], round: .008, finish: 'worn-metal' },
        { type: 'box', at: [0, 1.585, .02], size: [.2, .035, .045], round: .012, finish: 'worn-metal' },
        { type: 'sphere', at: [.05, 1.625, .02], size: [.045, .045, .045], finish: 'paint', color: '#3a0c0c' },
        { type: 'label', at: [-.171, 1.36, .05], turn: [0, -90, 0], size: [.09, .055, 1], text: '24.00 1/50\nISO 800\n4K  REC', color: '#e8e8e8' },
        { type: 'box', at: [-.171, 1.36, -.012], size: [.006, .012, .012], finish: 'glow', color: '#ff1a10', glow: 1.6 },
        { type: 'cylinder', at: [0, 1.32, .2], turn: [90, 0, 0], size: [.13, .1, 1], finish: 'leatherette' },
        { type: 'cylinder', at: [0, 1.32, .265], turn: [90, 0, 0], size: [.118, .04, 1], finish: 'rubber' },
        { type: 'torus', at: [0, 1.32, .247], size: [.124, 1, .008], finish: 'aluminium' },
        { type: 'cylinder', at: [0, 1.32, .287], turn: [90, 0, 0], size: [.1, .006, 1], finish: 'lens' },
        { type: 'box', at: [0, 1.32, .42], size: [.26, .22, .006], finish: 'worn-metal' },
        { type: 'box', at: [0, 1.435, .47], turn: [-8, 0, 0], size: [.3, .006, .2], finish: 'worn-metal' },
        { type: 'box', at: [.145, 1.32, .47], turn: [0, 8, 0], size: [.006, .24, .2], finish: 'worn-metal' },
        { type: 'box', at: [-.145, 1.32, .47], turn: [0, -8, 0], size: [.006, .24, .2], finish: 'worn-metal' },
        { type: 'box', at: [0, 1.205, .47], turn: [8, 0, 0], size: [.3, .006, .2], finish: 'worn-metal' },
        { type: 'cylinder', at: [-.05, 1.19, .2], turn: [90, 0, 0], size: [.015, .5, 1], finish: 'aluminium' },
        { type: 'cylinder', at: [.05, 1.19, .2], turn: [90, 0, 0], size: [.015, .5, 1], finish: 'aluminium' },
        { type: 'cylinder', at: [-.13, 1.19, .05], turn: [0, 0, 90], size: [.06, .05, 1], finish: 'aluminium' },
        { type: 'box', at: [0, 1.14, 0], size: [.1, .1, .12], round: .01, finish: 'worn-metal' },
        { type: 'box', at: [0, 1.05, 0], size: [.24, .09, .2], round: .02, finish: 'worn-metal' },
        { type: 'truss', at: [0, 1.0, -.6], turn: [90, 0, 0], size: [.22, 2.4, .05], bays: 14, rod: .006, finish: 'steel' },
        { type: 'cylinder', at: [0, .5, -1.6], size: [.09, 1, 1], finish: 'aluminium' },
      ] },
      { type: 'truss', at: [9, 0, -13], size: [2.2, 22, 2.2], bays: 16, rod: .05, taper: .55, finish: 'steel' },
    ];
  };
  const PRESETS = {
    wave: { label: 'Golden wave', hint: 'An ocean breaker at sunset',
      p: { sky: 'sunset', sunEl: 6, sunAz: -8, sunPower: 110, clouds: 58, wind: 5, ground: 'ocean', water: '#0a4a40', waves: .55, chop: 70,
        swell: 9, curl: .35, waveDist: 32, waveAngle: -50, fog: 4, dust: 0, eye: 1.4, heading: 0, pitch: 6, travel: 0, lens: 26, focus: 0, dof: 0,
        exposure: 0, bloom: 40, grain: 22, fringe: 18, ao: 0, objects: [] },
      keys: d => ({ curl: [[0, .3, 'sineInOut'], [d, .95]], travel: [[0, 0, 'linear'], [d, 4]], heading: [[0, -2, 'sineInOut'], [d, 4]] }) },
    rig: { label: 'Camera rig in a field', hint: 'Worn metal, haze, dust, shallow focus',
      p: { sky: 'haze', sunEl: 26, sunAz: 120, sunPower: 90, clouds: 20, wind: 3, ground: 'field', groundColor: '#8c6c48', plants: '#b39545', grass: 70, grassH: .85, sway: 3,
        fog: 45, dust: 60, eye: 1.4, heading: -43, pitch: -2, travel: 0, lens: 45, focus: 0, dof: 70, exposure: .1, bloom: 30, grain: 30, fringe: 25, ao: 60, objects: rig() },
      camera: h => ({ dolly: Math.round(h / 2 / (12 / 45) - 135), tilt: 5 }),
      keys: d => ({ heading: [[0, -50, 'sineInOut'], [d, -36]] }) },
    studio: { label: 'Studio', hint: 'A soft-lit floor for your 3D shapes and models',
      p: { sky: 'studio', sunEl: 42, sunAz: 130, sunPower: 100, clouds: 0, wind: 0, ground: 'floor', groundColor: '#4a4c54', fog: 0, dust: 0,
        eye: 1.6, heading: 0, pitch: -6, travel: 0, lens: 50, focus: 0, dof: 25, exposure: .5, bloom: 20, grain: 10, fringe: 8, ao: 50, objects: [] } },
    desert: { label: 'Desert at dusk', hint: 'Dunes, a monolith, the last light',
      p: { sky: 'dusk', sunEl: 4, sunAz: -30, sunPower: 120, clouds: 30, wind: 6, ground: 'desert', groundColor: '#c48a52', fog: 10, dust: 25,
        eye: 1.7, heading: 0, pitch: 3, travel: 0, lens: 32, focus: 0, dof: 0, exposure: .2, bloom: 40, grain: 20, fringe: 12, ao: 0,
        objects: [{ type: 'box', at: [0, 3, -18], size: [1.4, 6, .4], finish: 'concrete', color: '#2a2622' },
          // the slot the water pours from
          { type: 'box', at: [0, 3, -17.79], size: [.42, .1, .02], finish: 'paint', color: '#050505' },
          // water pouring from it, onto the dune
          { type: 'liquid', name: 'Water', at: [0, 0, -17.76], kind: 'water', from: 'pour', flow: 70, height: 3, width: .42, carve: 60 }] },
      keys: d => ({ travel: [[0, 0, 'sineInOut'], [d, 8]] }) },
    bigsun: { label: 'Sun on the sea', hint: 'A long lens on the setting sun, its road of light across the water',
      p: { sky: 'sunset', sunEl: .8, sunAz: 0, sunPower: 110, clouds: 16, wind: 3, ground: 'ocean', water: '#0b3540', waves: .45, chop: 55,
        swell: 0, fog: 1, dust: 0, eye: 2.4, heading: 0, pitch: .3, travel: 0, lens: 200, focus: 0, dof: 0,
        exposure: -2.6, bloom: 25, grain: 16, fringe: 8, ao: 0, objects: [] },
      keys: d => ({ sunEl: [[0, 1, 'linear'], [d, .35]] }) },
    afterglow: { label: 'Afterglow', hint: 'The sea just after sunset: a red band on the horizon, clouds lit pink from below',
      p: { sky: 'dusk', sunEl: -1.2, sunAz: 0, sunPower: 100, clouds: 48, wind: 2, ground: 'ocean', water: '#0a2b3a', waves: .5, chop: 35,
        swell: 0, fog: 2, dust: 0, eye: 1.6, heading: 0, pitch: 9, travel: 0, lens: 24, focus: 0, dof: 0,
        exposure: .15, bloom: 30, grain: 14, fringe: 6, ao: 0, objects: [] },
      keys: d => ({ sunEl: [[0, -.8, 'linear'], [d, -1.8]], heading: [[0, -2, 'sineInOut'], [d, 2]] }) },
    goldfield: { label: 'Golden field', hint: 'Wheat against a low sun, dust hanging in the light',
      p: { sky: 'sunset', sunEl: 3, sunAz: 12, sunPower: 115, clouds: 25, wind: 3, ground: 'field', groundColor: '#8c6c48', plants: '#c9a24f', grass: 75, grassH: .95, sway: 3,
        fog: 3, dust: 20, eye: 1.2, heading: 0, pitch: 2, travel: 0, lens: 50, focus: 0, dof: 45, exposure: -1.2, bloom: 30, grain: 18, fringe: 8, ao: 0,
        godrays: 35, objects: [] },
      keys: d => ({ travel: [[0, 0, 'sineInOut'], [d, 3]], sunEl: [[0, 3.4, 'linear'], [d, 2.4]] }) },
    night: { label: 'Night sea', hint: 'Moonlight on dark water',
      p: { sky: 'night', sunEl: 14, sunAz: 5, sunPower: 100, clouds: 25, wind: 3, ground: 'ocean', water: '#041a24', waves: .8, chop: 40,
        swell: 0, fog: 3, dust: 0, eye: 2.2, heading: 0, pitch: 3, travel: 0, lens: 35, focus: 0, dof: 0, exposure: .4, bloom: 60, grain: 25, fringe: 10, ao: 0, objects: [] },
      keys: d => ({ heading: [[0, -4, 'sineInOut'], [d, 4]] }) },
    orbits: { label: 'Orbits', hint: 'The Earth at night, satellites on their orbits, the reach of their signals',
      p: { sky: 'space', sunEl: 20, sunAz: 140, sunPower: 60, clouds: 0, wind: 0, ground: 'none', fog: 0, dust: 0,
        eye: 1.7, heading: 0, pitch: 0, travel: 0, lens: 40, focus: 0, dof: 0, exposure: .2, bloom: 55, grain: 6, fringe: 0, ao: 0,
        // the camera stays still: the whole system turns slowly, which reads as the camera going round it
        objects: [{ type: 'group', name: 'Earth and orbits', at: [0, 1.7, -6.6], turn: [14, 0, 0], children: [{ type: 'group', name: 'Turning', spin: [0, -4, 0], children: [
          { type: 'globe', name: 'Earth', turn: [0, 200, 0], spin: [0, 1.5, 0], size: [2.4, 2.4, 2.4], pin: { lat: 40.7, lon: -74, label: 'New York' } },
          { type: 'orbit', name: 'Orbit A', radius: 2.6, tilt: 62, turn: [0, 10, 0], count: 2, period: 30, labels: ['PRN 9', 'PRN 26'] },
          { type: 'orbit', name: 'Orbit B', radius: 2.65, tilt: 58, turn: [0, 70, 0], count: 2, period: 30, phase: 75, labels: ['PRN 3'] },
          { type: 'orbit', name: 'Orbit C', radius: 2.7, tilt: 55, turn: [0, 130, 0], count: 2, period: 30, phase: 150, labels: ['PRN 14'] },
          { type: 'orbit', name: 'Orbit D', radius: 2.6, tilt: 64, turn: [0, 190, 0], count: 1, period: 30, phase: 220 },
          { type: 'orbit', name: 'Orbit E', radius: 2.65, tilt: 52, turn: [0, 250, 0], count: 1, period: 30, phase: 290 },
          { type: 'orbit', name: 'Orbit F', radius: 2.7, tilt: 60, turn: [0, 310, 0], count: 1, period: 30, phase: 330 },
          { type: 'orbit', name: 'Far ring', radius: 4.6, tilt: 8, opacity: .14, color: '#c8c2b4' }] }] }] },
      keys: d => ({ heading: [[0, -3, 'sineInOut'], [d, 3]] }) },
  };

  const World = { LETTERBOXES, RENDERS, SKIES, GROUNDS, tex, duneMaterial, stateKey, applyFilmResponse,
    CHOICES: { sky: SKIES, ground: GROUNDS, glacierRelief: [['surveyed','Surveyed mountain relief'],['procedural','Procedural valley']], render: RENDERS, filmResponse: [['legacy', 'Original look'], ['agx', 'Neutral film (AgX)']], proj: PROJS, stereo: [['none', 'Off'], ['anaglyph', 'Red and cyan glasses'], ['sbs', 'Side by side'], ['tb', 'Top and bottom']], style: LOOKS, letterbox: LETTERBOXES, hands: HANDS, pov: [['false', 'Off'], ['true', 'On']], boxed: [['false', 'Cropped to it'], ['true', 'Fitted in it']] }, FIELDS, DEFAULTS, LABELS, COLORS, NUMBERS, GROUPS, STEP, PRESETS, PARTS, FINISHES: Object.keys(FINISHES), FINISH_LOOKS: FINISHES,
    GLSL: { NOISE, SKY }, airFor, look, sunDir,
    shows, draw, stage, shoot, worldOf, camera, optics, gl, ensureIds, findPart, finish, custom, M, lin, deg, partGeometry, materialProps, materialValue, MATERIAL_FIELDS, keyed, heading, placeOf, standing, rng, rebuild,
    get renderer() { return renderer; }, get available() { return !!T; }, prepareFrame, loaded, bars, worldTime, propCamera, shotAt, partMatrix,releaseShapedSurface,
    // Read-only counts for renderer diagnostics; pixel bytes are a lower-
    // bound estimate of the RGBA backing stores, not a GPU-memory reading.
    cacheStats:()=>({warm:[...built.values()].filter(B=>!B.cold).length,total:built.size,prepared:finished.size,
      preparedPixelBytes:[...finished.values()].reduce((n,x)=>n+x.canvas.width*x.canvas.height*4,0)}),
    // bumped when something props are built from finishes loading (a model, a texture), so they are built again
    version: 0, stageHooks: [], envHooks: [], dayNight };
  return World;
})();
