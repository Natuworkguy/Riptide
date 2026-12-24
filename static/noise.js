// Fractal noise: a layer of cloudy, smoky or marbled pattern, the motion designer's all-purpose texture (fog,
// fire's flicker, a moving background, a displacement map, light leaks, water caustics). Add Fractal noise (the
// palette, or Add) and set it in its panel: Kind (Clouds, soft and rolling; Turbulent, ridged like smoke or marble;
// Cells, like a stone floor or skin), Scale px (the size of its biggest shapes), Detail (how many finer layers lie
// over them), Contrast and Brightness, Evolve° (where it is in its flow: key it, or give it Evolve °/s to churn on
// its own), Drift X and Y (key them to slide it), Dark and Light (the colours it runs between), Invert, and
// See-through (its darks clear, so it can lie over anything as fog or light). Drawn on the graphics card where there
// is one, the same each time a moment plays. Agents use fractal_noise.
const Noise = (() => {
  const KEYS = ['nKind', 'nScale', 'nDetail', 'nContrast', 'nBright', 'nEvolve', 'nSpeed', 'nX', 'nY', 'nLo', 'nHi', 'nInvert', 'nClear'];
  Object.assign(DEFAULTS, { nKind: 'clouds', nScale: 220, nDetail: 5, nContrast: 100, nBright: 0, nEvolve: 0, nSpeed: 0, nX: 0, nY: 0, nLo: '#000000', nHi: '#ffffff', nInvert: false, nClear: false });
  Object.assign(LABEL, { nKind: 'Kind', nScale: 'Scale px', nDetail: 'Detail', nContrast: 'Contrast %', nBright: 'Brightness', nEvolve: 'Evolve°', nSpeed: 'Evolve °/s', nX: 'Drift X', nY: 'Drift Y',
    nLo: 'Dark', nHi: 'Light', nInvert: 'Invert', nClear: 'See-through' });
  FRAME_CHOICES.nKind = [['clouds', 'Clouds'], ['turbulent', 'Turbulent'], ['cells', 'Cells']];
  PROPS.noise = [...FLAT, 'w', 'h', ...KEYS, ...PHYS];
  GROUPS.splice(1, 0, ['Fractal noise', KEYS]);
  ANIM.push('nScale', 'nDetail', 'nContrast', 'nBright', 'nEvolve', 'nX', 'nY'); COLORS.push('nLo', 'nHi');
  const F = window.FLAGS || (window.FLAGS = new Set()); F.add('nInvert'); F.add('nClear');
  NEW_LAYER.noise = { w: 1920, h: 1080, name: 'Fractal noise' };
  FRAMED_TYPES.add('noise');
  ICON.noise = ic('<path d="M2.5 9c1.5-3 3-3 4.5 0s3 3 4.5 0M2.5 5.5c1.5-2 3-2 4.5 0s3 2 4.5 0M2.5 12.5c1.5-2 3-2 4.5 0s3 2 4.5 0"/>');

  // ---- the pattern on the graphics card ----
  const FRAG = `#version 300 es
precision highp float;
uniform vec2 uSize; uniform float uScale, uDetail, uContrast, uBright, uEvolve, uInvert, uClear; uniform int uKind; uniform vec2 uOff; uniform vec3 uLo, uHi;
out vec4 col;
vec3 h3(vec3 p) { p = vec3(dot(p, vec3(127.1, 311.7, 74.7)), dot(p, vec3(269.5, 183.3, 246.1)), dot(p, vec3(113.5, 271.9, 124.6))); return -1.0 + 2.0 * fract(sin(p) * 43758.5453123); }
float grad(vec3 p) { vec3 i = floor(p), f = fract(p), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(mix(dot(h3(i), f), dot(h3(i + vec3(1,0,0)), f - vec3(1,0,0)), u.x), mix(dot(h3(i + vec3(0,1,0)), f - vec3(0,1,0)), dot(h3(i + vec3(1,1,0)), f - vec3(1,1,0)), u.x), u.y),
             mix(mix(dot(h3(i + vec3(0,0,1)), f - vec3(0,0,1)), dot(h3(i + vec3(1,0,1)), f - vec3(1,0,1)), u.x), mix(dot(h3(i + vec3(0,1,1)), f - vec3(0,1,1)), dot(h3(i + vec3(1,1,1)), f - vec3(1,1,1)), u.x), u.y), u.z); }
// cells: how far a point is from the wall between the two nearest cell middles (0 on the wall), so the cells read as
// stones with grout between them
float cells(vec3 p) { vec3 i = floor(p), f = fract(p); float d1 = 8.0, d2 = 8.0;
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec3 o = vec3(x, y, z), r = o + .5 + .45 * h3(i + o) - f; float d = dot(r, r);
    if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d; } return sqrt(d2) - sqrt(d1); }
void main() {
  vec2 px = vec2(gl_FragCoord.x, uSize.y - gl_FragCoord.y) * (1.0 / uSize) ;
  vec3 p = vec3((px * uSize + uOff) / uScale, uEvolve);
  float v = 0.0, amp = 1.0, sum = 0.0, n = max(1.0, uDetail);
  for (int k = 0; k < 10; k++) { float fk = float(k); if (fk >= ceil(n)) break; float w = amp * clamp(n - fk, 0.0, 1.0);
    float s = uKind == 2 ? clamp(cells(p) * 1.8, 0.0, 1.0) : uKind == 1 ? 1.0 - abs(grad(p)) * 2.0 : grad(p) * 1.15 + .5;
    v += s * w; sum += w; amp *= .5; p = p * 2.0 + vec3(17.3, 9.1, 3.7); }
  v /= sum; if (uKind == 1) v = v * v;
  v = (v - .5) * uContrast + .5 + uBright; v = clamp(v, 0.0, 1.0); if (uInvert > .5) v = 1.0 - v;
  vec3 c = mix(uLo, uHi, v); col = uClear > .5 ? vec4(c * v, v) : vec4(c, 1.0);
}`;
  let gl = null, glc = null, prog = null, U = null, failed = false;
  function setup() {
    if (gl || failed) return gl;
    try {
      glc = document.createElement('canvas'); gl = glc.getContext('webgl2', { premultipliedAlpha: true, preserveDrawingBuffer: true });
      if (!gl) throw new Error('no WebGL2');
      const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
      prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, '#version 300 es\nin vec2 a; void main() { gl_Position = vec4(a, 0.0, 1.0); }')); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
      gl.linkProgram(prog); if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
      const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(prog, 'a'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      U = Object.fromEntries(['uSize', 'uScale', 'uDetail', 'uContrast', 'uBright', 'uEvolve', 'uInvert', 'uClear', 'uKind', 'uOff', 'uLo', 'uHi'].map(n => [n, gl.getUniformLocation(prog, n)]));
    } catch (e) { failed = true; gl = null; console.warn('Fractal noise falls back to the processor:', e.message); }
    return gl;
  }
  const rgb = h => { const m = /^#?([0-9a-f]{6})$/i.exec(String(h || '')); const n = m ? parseInt(m[1], 16) : 0; return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };
  const KIND = { clouds: 0, turbulent: 1, cells: 2 };
  // the settings at a moment, as the shader takes them; W by H pixels drawn for a layer W0 by H0 in its own pixels
  function params(o, t, W, H, W0, H0) {
    const k = W / Math.max(1, W0);
    return { size: [W, H], scale: Math.max(2, +o.nScale || 220) * k, detail: Math.max(1, Math.min(10, +o.nDetail || 1)), contrast: Math.max(0, +(o.nContrast ?? 100)) / 100,
      bright: (+o.nBright || 0) / 100, evolve: ((+o.nEvolve || 0) + (+o.nSpeed || 0) * t) / 360, invert: o.nInvert ? 1 : 0, clear: o.nClear ? 1 : 0,
      kind: KIND[o.nKind] ?? 0, off: [(+o.nX || 0) * k, (+o.nY || 0) * k], lo: rgb(o.nLo), hi: rgb(o.nHi) };
  }
  // the pattern for layer settings O at T, W by H pixels: a canvas
  const cpu = document.createElement('canvas');
  function render(o, t, W, H, W0, H0) {
    const P = params(o, t, W, H, W0, H0);
    if (setup()) {
      glc.width = W; glc.height = H; gl.viewport(0, 0, W, H); gl.useProgram(prog);
      gl.uniform2f(U.uSize, W, H); gl.uniform1f(U.uScale, P.scale); gl.uniform1f(U.uDetail, P.detail); gl.uniform1f(U.uContrast, P.contrast); gl.uniform1f(U.uBright, P.bright);
      gl.uniform1f(U.uEvolve, P.evolve); gl.uniform1f(U.uInvert, P.invert); gl.uniform1f(U.uClear, P.clear); gl.uniform1i(U.uKind, P.kind); gl.uniform2f(U.uOff, ...P.off);
      gl.uniform3f(U.uLo, ...P.lo); gl.uniform3f(U.uHi, ...P.hi);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.drawArrays(gl.TRIANGLES, 0, 3);
      return glc;
    }
    // no graphics card: worked out on the processor, smaller (a quarter of the size each way, at most 480 wide), with
    // Cells drawn as Clouds
    const s = Math.min(.25, 480 / W), w = Math.max(8, Math.round(W * s)), h = Math.max(8, Math.round(H * s));
    cpu.width = w; cpu.height = h; const g = cpu.getContext('2d'), img = g.createImageData(w, h), d = img.data;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let v = 0, amp = 1, sum = 0; let px = ((x + .5) / s + P.off[0]) / P.scale, py = ((y + .5) / s + P.off[1]) / P.scale, pz = P.evolve;
      for (let q = 0; q < Math.ceil(P.detail); q++) { const wq = amp * Math.min(1, P.detail - q), n = vnoise(px, py, pz);
        v += (P.kind === 1 ? 1 - Math.abs(n) * 2 : n * 1.15 + .5) * wq; sum += wq; amp *= .5; px = px * 2 + 17.3; py = py * 2 + 9.1; pz = pz * 2 + 3.7; }
      v /= sum; if (P.kind === 1) v *= v; v = Math.max(0, Math.min(1, (v - .5) * P.contrast + .5 + P.bright)); if (P.invert) v = 1 - v;
      const j = (y * w + x) * 4; for (let c = 0; c < 3; c++) d[j + c] = 255 * (P.lo[c] + (P.hi[c] - P.lo[c]) * v) * (P.clear ? v : 1); d[j + 3] = P.clear ? 255 * v : 255;
    }
    g.putImageData(img, 0, 0); return cpu;
  }
  // a smooth value noise for the fallback, -0.5 to 0.5
  const hsh = (x, y, z) => { const v = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return v - Math.floor(v); };
  function vnoise(x, y, z) { const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z), fx = x - ix, fy = y - iy, fz = z - iz, s = t => t * t * (3 - 2 * t), u = s(fx), v = s(fy), w = s(fz);
    const L = (a, b, t) => a + (b - a) * t, c = (i, j, k) => hsh(ix + i, iy + j, iz + k);
    return L(L(L(c(0, 0, 0), c(1, 0, 0), u), L(c(0, 1, 0), c(1, 1, 0), u), v), L(L(c(0, 0, 1), c(1, 0, 1), u), L(c(0, 1, 1), c(1, 1, 1), u), v), w) - .5; }

  // drawn centred on 0,0 at the layer's size, sharp at the size it is shown
  function draw(c, o, t) {
    const M = c.getTransform(), k = Math.min(4, Math.max(.05, Math.hypot(M.a, M.b))), W0 = Math.max(1, +o.w || 1), H0 = Math.max(1, +o.h || 1);
    const W = Math.max(2, Math.min(4096, Math.round(W0 * k))), H = Math.max(2, Math.min(4096, Math.round(H0 * k)));
    c.drawImage(render(o, t, W, H, W0, H0), -W0 / 2, -H0 / 2, W0, H0);
  }

  const addCmd = (group, label, keys, run_) => { const c2 = { group, label, keys: keys ? keys.split('|') : [], run: run_ }; COMMANDS.push(c2); for (const k of c2.keys) BINDINGS.set(k, c2); };
  addCmd('Add', 'Fractal noise (clouds, smoke, marble or cells that can churn)', '', () => { NEW_LAYER.noise.w = S.w; NEW_LAYER.noise.h = S.h; newLayer('noise'); });
  Object.assign(LIVE.ops, {
    fractal_noise: a => {
      let L = a.layer != null ? (S.layers.find(l => l.id === +a.layer) || S.layers.find(l => l.name === a.layer)) : null;
      if (a.layer != null && !L) throw new Error(`No layer ${JSON.stringify(a.layer)}`);
      if (L && L.type !== 'noise') throw new Error(`${L.name} is not a fractal noise layer`);
      if (a.kind != null && !(a.kind in KIND)) throw new Error('kind is clouds, turbulent or cells');
      for (const c of ['dark', 'light']) if (a[c] != null && !/^#[0-9a-f]{6}$/i.test(a[c])) throw new Error(`${c} is a hex colour like #000000`);
      const set = { nKind: a.kind, nScale: a.scale, nDetail: a.detail, nContrast: a.contrast, nBright: a.brightness, nEvolve: a.evolve, nSpeed: a.evolve_speed, nX: a.drift_x, nY: a.drift_y, nLo: a.dark, nHi: a.light, nInvert: a.invert, nClear: a.see_through };
      const lim = { nScale: [2, 5000], nDetail: [1, 10], nContrast: [0, 1000], nBright: [-100, 100], nEvolve: [-1e6, 1e6], nSpeed: [-36000, 36000], nX: [-1e6, 1e6], nY: [-1e6, 1e6] };
      for (const [k, v] of Object.entries(set)) if (v != null && lim[k] && !(+v >= lim[k][0] && +v <= lim[k][1])) throw new Error(`${LABEL[k]} is ${lim[k][0]} to ${lim[k][1]}`);
      if (!L) L = makeLayer('noise', { ...NEW_LAYER.noise, w: a.w ?? S.w, h: a.h ?? S.h, x: a.x ?? S.w / 2, y: a.y ?? S.h / 2 }, a.name || 'Fractal noise');
      for (const [k, v] of Object.entries(set)) if (v != null) setProp(L, k, lim[k] ? +v : typeof v === 'boolean' ? v : v);
      refresh(); return { ok: true, message: `${L.name}: ${FRAME_CHOICES.nKind.find(c => c[0] === (L.p.nKind || 'clouds'))[1].toLowerCase()} noise, ${L.p.nScale} px`, layer: L.id, gpu: !!setup() };
    },
  });
  return { draw, render, params, get gpu() { return !!setup(); } };
})();
