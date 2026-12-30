// Patch layers: live visuals made by joining boxes, the way VJs and visual artists patch video: sources (noise,
// stripes, a shape, a gradient, a colour, another layer's picture, what is under the layer, and Feedback, the
// patch's own last frame) run through effects (colour, invert, threshold, posterize, blur, edges, kaleidoscope,
// mirror, move and turn, pixels, scroll, waves) and get combined (mix, blend, displace one by another, mask) into
// the Out box, on the graphics card, every frame. Any number on a box can follow Knob 1 to 4 of the layer, which can
// be keyed, follow the music or be linked to a MIDI knob. Edit the patch from its panel: drag from a box's right
// dot to another's left dot to join them, click a joined dot to part them, pick a box to set its numbers. Without
// Feedback a patch is the same each time a moment plays and exports as it shows; Feedback builds up as it plays.
// Agents use patch_layer.
const Patch = (() => {
  const KNOBS = ['u1', 'u2', 'u3', 'u4'];
  // each box: what it is, its inputs, its numbers [slot, label, min, max, step, default], and what it does on the card
  // (uv is 0..1 across the layer; A(uv) and B(uv) are its inputs; P and Q its numbers; T seconds; R the size in pixels)
  const OPS = {
    noise: { group: 'Sources', name: 'Noise', ins: 0, ps: [['P.x', 'Scale', 1, 40, .5, 6], ['P.y', 'Speed', 0, 4, .05, .4], ['P.z', 'Detail', 1, 6, 1, 4], ['P.w', 'Contrast %', 10, 300, 5, 100]],
      glsl: `float n = fbm(uv * P.x * vec2(R.x / R.y, 1.0) + vec2(T * P.y, T * P.y * 0.7), int(P.z)); n = clamp((n - 0.5) * P.w / 100.0 + 0.5, 0.0, 1.0); return vec4(vec3(n), 1.0);` },
    osc: { group: 'Sources', name: 'Stripes', ins: 0, ps: [['P.x', 'Stripes', 1, 80, .5, 12], ['P.y', 'Speed', -4, 4, .05, .5], ['P.z', 'Turn°', -180, 180, 1, 0], ['P.w', 'Colour split', 0, 3, .05, 1]],
      glsl: `float a = radians(P.z); vec2 d = vec2(cos(a), sin(a)); float x = dot(uv - 0.5, d) * P.x * 6.2832 + T * P.y * 6.2832; return vec4(0.5 + 0.5 * sin(vec3(x, x + P.w * 2.094, x + P.w * 4.189)), 1.0);` },
    shape: { group: 'Sources', name: 'Shape', ins: 0, ps: [['P.x', 'Sides (0 round)', 0, 12, 1, 0], ['P.y', 'Size %', 1, 100, 1, 40], ['P.z', 'Soft %', 0, 50, .5, 2], ['P.w', 'Turn°', -180, 180, 1, 0]],
      glsl: `vec2 p = (uv - 0.5) * vec2(R.x / R.y, 1.0); float a = radians(P.w); p = mat2(cos(a), -sin(a), sin(a), cos(a)) * p; float r = P.y / 200.0, d;
        if (P.x < 2.5) d = length(p) - r; else { float k = 6.2832 / floor(P.x), an = atan(p.x, p.y) + 3.1416; d = cos(floor(0.5 + an / k) * k - an) * length(p) - r; }
        float s = max(1.0 / R.y, P.z / 200.0); return vec4(vec3(1.0 - smoothstep(-s, s, d)), 1.0);` },
    gradient: { group: 'Sources', name: 'Gradient', ins: 0, ps: [['P.x', 'Turn°', -180, 180, 1, 0], ['P.y', 'Hue shift speed', 0, 2, .02, .1], ['Q', 'From', 'colour', '', '', '#ff3d7f'], ['Q2', 'To', 'colour', '', '', '#3d7fff']],
      glsl: `float a = radians(P.x); float f = clamp(dot(uv - 0.5, vec2(cos(a), sin(a))) + 0.5, 0.0, 1.0); vec3 c = mix(Q.rgb, Q2.rgb, f); return vec4(hueShift(c, T * P.y * 6.2832), 1.0);` },
    solid: { group: 'Sources', name: 'Colour', ins: 0, ps: [['Q', 'Colour', 'colour', '', '', '#ffffff']], glsl: `return vec4(Q.rgb, 1.0);` },
    layer: { group: 'Sources', name: 'Layer', ins: 0, ps: [['layer', 'Layer', 'layer']], tex: 'layer', glsl: `return A(uv);` },
    under: { group: 'Sources', name: 'Under', ins: 0, ps: [], tex: 'under', glsl: `return A(uv);` },
    feedback: { group: 'Sources', name: 'Feedback', ins: 0, ps: [], tex: 'feedback', glsl: `return A(uv);` },
    colour: { group: 'Effects', name: 'Colour', ins: 1, ps: [['P.x', 'Hue°', -180, 180, 1, 0], ['P.y', 'Saturation %', 0, 300, 1, 100], ['P.z', 'Brightness %', 0, 300, 1, 100], ['P.w', 'Contrast %', 0, 300, 1, 100]],
      glsl: `vec4 c = A(uv); vec3 k = hueShift(c.rgb, radians(P.x)); float l = dot(k, vec3(0.2126, 0.7152, 0.0722)); k = mix(vec3(l), k, P.y / 100.0) * P.z / 100.0; k = (k - 0.5) * P.w / 100.0 + 0.5; return vec4(clamp(k, 0.0, 1.0), c.a);` },
    invert: { group: 'Effects', name: 'Invert', ins: 1, ps: [], glsl: `vec4 c = A(uv); return vec4(1.0 - c.rgb, c.a);` },
    threshold: { group: 'Effects', name: 'Threshold', ins: 1, ps: [['P.x', 'Level %', 0, 100, 1, 50], ['P.y', 'Soft %', 0, 50, .5, 2]],
      glsl: `vec4 c = A(uv); float l = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722)), s = max(0.001, P.y / 100.0); return vec4(vec3(smoothstep(P.x / 100.0 - s, P.x / 100.0 + s, l)), c.a);` },
    posterize: { group: 'Effects', name: 'Posterize', ins: 1, ps: [['P.x', 'Levels', 2, 32, 1, 5]], glsl: `vec4 c = A(uv); return vec4(floor(c.rgb * P.x) / (P.x - 1.0), c.a);` },
    blur: { group: 'Effects', name: 'Blur', ins: 1, ps: [['P.x', 'Amount px', 0, 60, .5, 6]],
      glsl: `vec4 s = vec4(0.0); float w = 0.0; vec2 px = P.x / R; for (int i = -3; i <= 3; i++) for (int j = -3; j <= 3; j++) { float k = exp(-float(i * i + j * j) / 8.0); s += A(uv + vec2(i, j) * px / 3.0) * k; w += k; } return s / w;` },
    edges: { group: 'Effects', name: 'Edges', ins: 1, ps: [['P.x', 'Strength', 0, 10, .1, 2]],
      glsl: `vec2 e = 1.0 / R; float tl = lum(A(uv + vec2(-e.x, e.y))), t = lum(A(uv + vec2(0, e.y))), tr = lum(A(uv + e)), l = lum(A(uv - vec2(e.x, 0))), r = lum(A(uv + vec2(e.x, 0))), bl = lum(A(uv - e)), b = lum(A(uv - vec2(0, e.y))), br = lum(A(uv + vec2(e.x, -e.y)));
        float gx = tr + 2.0 * r + br - tl - 2.0 * l - bl, gy = tl + 2.0 * t + tr - bl - 2.0 * b - br; return vec4(vec3(clamp(length(vec2(gx, gy)) * P.x, 0.0, 1.0)), 1.0);` },
    kaleid: { group: 'Effects', name: 'Kaleidoscope', ins: 1, ps: [['P.x', 'Sides', 2, 24, 1, 6], ['P.y', 'Turn speed', -2, 2, .02, 0]],
      glsl: `vec2 p = uv - 0.5; float r = length(p), a = atan(p.y, p.x) + T * P.y, k = 6.2832 / P.x; a = mod(a, k); a = abs(a - k / 2.0); return A(0.5 + r * vec2(cos(a), sin(a)));` },
    mirror: { group: 'Effects', name: 'Mirror', ins: 1, ps: [['P.x', 'Across (0 sides, 1 top, 2 both)', 0, 2, 1, 0]],
      glsl: `vec2 p = uv; if (P.x < 0.5 || P.x > 1.5) p.x = 0.5 - abs(p.x - 0.5); if (P.x > 0.5) p.y = 0.5 - abs(p.y - 0.5); return A(p);` },
    transform: { group: 'Effects', name: 'Move and turn', ins: 1, ps: [['P.x', 'Zoom %', 10, 400, 1, 100], ['P.y', 'Turn°', -180, 180, 1, 0], ['P.z', 'Across %', -100, 100, 1, 0], ['P.w', 'Down %', -100, 100, 1, 0]],
      glsl: `vec2 p = (uv - 0.5) * vec2(R.x / R.y, 1.0); float a = radians(P.y); p = mat2(cos(a), sin(a), -sin(a), cos(a)) * p / (P.x / 100.0); p /= vec2(R.x / R.y, 1.0); return A(fract(p + 0.5 - vec2(P.z, -P.w) / 100.0));` },
    pixelate: { group: 'Effects', name: 'Pixels', ins: 1, ps: [['P.x', 'Size px', 1, 120, 1, 12]], glsl: `vec2 s = max(1.0, P.x) / R; return A((floor(uv / s) + 0.5) * s);` },
    scroll: { group: 'Effects', name: 'Scroll', ins: 1, ps: [['P.x', 'Across a second', -2, 2, .01, .1], ['P.y', 'Down a second', -2, 2, .01, 0]], glsl: `return A(fract(uv - vec2(P.x, -P.y) * T));` },
    wave: { group: 'Effects', name: 'Waves', ins: 1, ps: [['P.x', 'Amount %', 0, 20, .1, 2], ['P.y', 'Waves', 0, 40, .5, 6], ['P.z', 'Speed', -4, 4, .05, 1]],
      glsl: `return A(uv + vec2(sin(uv.y * P.y * 6.2832 + T * P.z * 6.2832), cos(uv.x * P.y * 6.2832 + T * P.z * 6.2832)) * P.x / 100.0);` },
    mix: { group: 'Combine', name: 'Mix', ins: 2, ps: [['P.x', 'B %', 0, 100, 1, 50]], glsl: `return mix(A(uv), B(uv), P.x / 100.0);` },
    blend: { group: 'Combine', name: 'Blend', ins: 2, ps: [['P.x', 'Mode', 'mode'], ['P.y', 'Amount %', 0, 100, 1, 100]],
      glsl: `vec4 a = A(uv), b = B(uv); vec3 c = P.x < 0.5 ? a.rgb + b.rgb : P.x < 1.5 ? a.rgb * b.rgb : P.x < 2.5 ? 1.0 - (1.0 - a.rgb) * (1.0 - b.rgb) : P.x < 3.5 ? abs(a.rgb - b.rgb) : P.x < 4.5 ? max(a.rgb, b.rgb) : min(a.rgb, b.rgb);
        return vec4(mix(a.rgb, clamp(c, 0.0, 1.0), P.y / 100.0), max(a.a, b.a));` },
    displace: { group: 'Combine', name: 'Displace', ins: 2, ps: [['P.x', 'Amount %', 0, 50, .5, 5]], glsl: `vec4 d = B(uv); return A(uv + (d.rg - 0.5) * P.x / 50.0);` },
    mask: { group: 'Combine', name: 'Mask', ins: 2, ps: [['P.x', 'Flip (0 or 1)', 0, 1, 1, 0]], glsl: `vec4 a = A(uv); float m = lum(B(uv)); if (P.x > 0.5) m = 1.0 - m; return vec4(a.rgb * m, a.a * m);` },
    out: { group: '', name: 'Out', ins: 1, ps: [], glsl: `return A(uv);` },
  };
  const MODES = [['0', 'Add'], ['1', 'Multiply'], ['2', 'Screen'], ['3', 'Difference'], ['4', 'Lighten'], ['5', 'Darken']];
  const KEYS = ['ptNodes', ...KNOBS.map(k => 'pt' + k)];
  // starting patches
  const nid = (() => { let n = 0; return () => 'n' + Date.now().toString(36) + (n++).toString(36); })();
  const node = (op, x, y, params = {}, ins = []) => ({ id: nid(), op, x, y, params: { ...Object.fromEntries((OPS[op].ps || []).filter(p => p[2] !== 'layer').map(p => [p[0], p[5]])), ...params }, ins });
  const PRESETS = {
    tunnel: () => { const s = node('shape', 34, 40, { 'P.x': 6, 'P.y': 18 }), g = node('gradient', 34, 200), m = node('mask', 224, 110, {}, []), f = node('feedback', 34, 360), t = node('transform', 224, 330, { 'P.x': 96, 'P.y': 3 }), c = node('colour', 413, 330, { 'P.x': 8, 'P.z': 97 }), b = node('blend', 413, 140, { 'P.x': 4 }), o = node('out', 602, 140);
      m.ins = [g.id, s.id]; t.ins = [f.id]; c.ins = [t.id]; b.ins = [c.id, m.id]; o.ins = [b.id]; return [s, g, m, f, t, c, b, o]; },
    kaleid: () => { const n = node('noise', 34, 60, { 'P.x': 4 }), o1 = node('osc', 34, 220, { 'P.x': 9 }), d = node('displace', 224, 140, { 'P.x': 12 }), k = node('kaleid', 413, 140, { 'P.x': 8, 'P.y': .1 }), o = node('out', 602, 140);
      d.ins = [o1.id, n.id]; k.ins = [d.id]; o.ins = [k.id]; return [n, o1, d, k, o]; },
    glitch: () => { const u = node('under', 34, 140), p = node('pixelate', 224, 60, { 'P.x': 16 }), w = node('wave', 224, 220, { 'P.x': 1.5, 'P.y': 18, 'P.z': 2 }), b = node('blend', 413, 140, { 'P.x': 3, 'P.y': 70 }), o = node('out', 602, 140);
      p.ins = [u.id]; w.ins = [u.id]; b.ins = [w.id, p.id]; o.ins = [b.id]; return [u, p, w, b, o]; },
    field: () => { const n = node('noise', 34, 140, { 'P.x': 3, 'P.y': .25 }), t = node('threshold', 224, 140, { 'P.x': 55, 'P.y': 3 }), g = node('gradient', 224, 300), m = node('blend', 413, 200, { 'P.x': 1 }), o = node('out', 602, 200);
      t.ins = [n.id]; m.ins = [t.id, g.id]; o.ins = [m.id]; return [n, t, g, m, o]; },
  };
  const PRESET_NAMES = [['tunnel', 'Feedback tunnel'], ['kaleid', 'Kaleidoscope'], ['glitch', 'Glitch what is under'], ['field', 'Noise field']];

  Object.assign(DEFAULTS, { ptNodes: null, ptu1: .5, ptu2: .5, ptu3: .5, ptu4: .5 });
  Object.assign(LABEL, { ptNodes: 'Patch', ptu1: 'Knob 1', ptu2: 'Knob 2', ptu3: 'Knob 3', ptu4: 'Knob 4' });
  PROPS.patch = [...FLAT, 'w', 'h', ...KEYS, ...PHYS];
  GROUPS.splice(1, 0, ['Patch', KEYS]);
  ANIM.push(...KNOBS.map(k => 'pt' + k));
  NEW_LAYER.patch = { w: 1920, h: 1080, name: 'Patch' };
  FRAMED_TYPES.add('patch');
  ICON.patch = ic('<rect x="2" y="3" width="4" height="3" rx="1"/><rect x="10" y="10" width="4" height="3" rx="1"/><path d="M6 4.5c3 0 1 7 4 7"/>');
  const nodesOf = L => { if (!Array.isArray(L.p.ptNodes) || !L.p.ptNodes.length) L.p.ptNodes = PRESETS.tunnel(); return L.p.ptNodes; };

  // ----- the graphics card -----
  let gl = null, glc = null, quad = null;
  const HEAD = `#version 300 es
precision highp float;
uniform sampler2D iA, iB; uniform vec2 R; uniform float T; uniform vec4 P, Q, Q2; in vec2 v; out vec4 o;
vec4 A(vec2 p) { return texture(iA, p); } vec4 B(vec2 p) { return texture(iB, p); }
float lum(vec4 c) { return dot(c.rgb, vec3(0.2126, 0.7152, 0.0722)); }
vec3 hueShift(vec3 c, float a) { const vec3 k = vec3(0.57735); float ca = cos(a); return c * ca + cross(k, c) * sin(a) + k * dot(k, c) * (1.0 - ca); }
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f); return mix(mix(h21(i), h21(i + vec2(1, 0)), u.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), u.x), u.y); }
float fbm(vec2 p, int n) { float a = 0.5, s = 0.0, w = 0.0; for (int i = 0; i < 6; i++) { if (i >= n) break; s += a * vn(p); w += a; p = p * 2.03 + 17.1; a *= 0.5; } return s / max(w, 1e-4); }
`;
  const VERT = `#version 300 es
in vec2 p; out vec2 v; void main() { v = p * 0.5 + 0.5; gl_Position = vec4(p, 0.0, 1.0); }`;
  const programs = new Map();
  function setup() {
    if (gl !== null) return !!gl;
    glc = document.createElement('canvas'); gl = glc.getContext('webgl2', { premultipliedAlpha: false, preserveDrawingBuffer: true }) || false; if (!gl) return false;
    quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    return true;
  }
  function program(op) {
    if (programs.has(op)) return programs.get(op);
    const sh = (t, src) => { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.warn('patch', op, gl.getShaderInfoLog(s)); return s; };
    const P = gl.createProgram(); gl.attachShader(P, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(P, sh(gl.FRAGMENT_SHADER, HEAD + `vec4 run(vec2 uv) { ${OPS[op].glsl} }\nvoid main() { o = run(v); }`));
    gl.bindAttribLocation(P, 0, 'p'); gl.linkProgram(P);
    const U = {}; for (const n of ['iA', 'iB', 'R', 'T', 'P', 'Q', 'Q2']) U[n] = gl.getUniformLocation(P, n);
    const out = gl.getProgramParameter(P, gl.LINK_STATUS) ? { P, U } : null; programs.set(op, out); return out;
  }
  const texture = (w, h) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); return t; };
  // each layer's boxes' pictures, and its last frame for Feedback
  const store = new Map();
  function targets(key, w, h) {
    let s = store.get(key); if (s && (s.w !== w || s.h !== h)) { for (const q of s.map.values()) { gl.deleteTexture(q.t); gl.deleteFramebuffer(q.f); } gl.deleteTexture(s.fb.t); gl.deleteFramebuffer(s.fb.f); s = null; }
    if (!s) { const mk = () => { const t = texture(w, h), f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return { t, f }; };
      s = { w, h, map: new Map(), mk, fb: mk(), up: new Map(), blank: texture(1, 1) }; store.set(key, s); }
    return s;
  }
  const hex = (v, d = '#ffffff') => { const m = /^#?([0-9a-f]{6})/i.exec(String(v || d)) || /^#?([0-9a-f]{6})/i.exec(d); const n = parseInt(m[1], 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };
  // a number on a box: its own, or a knob of the layer across its range
  function value(n, p, o) {
    const def = OPS[n.op].ps.find(q => q[0] === p); const k = n.bind?.[p];
    if (k && KNOBS.includes(k) && def && typeof def[2] === 'number') { const u = Number.isFinite(+o['pt' + k]) ? +o['pt' + k] : .5; return def[2] + (def[3] - def[2]) * Math.max(0, Math.min(1, u)); }
    const v = n.params?.[p]; return Number.isFinite(+v) ? +v : def && Number.isFinite(+def[5]) ? +def[5] : 0;
  }
  // the order to make the boxes in: what each needs first, from Out back
  function order(nodes) {
    const by = new Map(nodes.map(n => [n.id, n])), out = nodes.find(n => n.op === 'out'), seen = new Set(), list = [];
    const visit = (n, path) => { if (!n || seen.has(n.id) || path.has(n.id)) return; path.add(n.id); for (const i of n.ins || []) visit(by.get(i), path); path.delete(n.id); seen.add(n.id); list.push(n); };
    visit(out, new Set()); return { list, by, out };
  }
  // the frame being drawn, for Under
  const frames = [];
  const drawn = renderScene;
  renderScene = function (c, ...rest) { frames.push(c); try { return drawn.call(this, c, ...rest); } finally { frames.pop(); } };
  const scratch = document.createElement('canvas');
  function upload(s, key, src) {
    let t = s.up.get(key); if (!t) { t = texture(1, 1); s.up.set(key, t); }
    gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); return t;
  }
  function render(L, o, t, pw, ph, M, w, h, key = L.id) {
    const nodes = nodesOf(L), { list, out } = order(nodes); if (!out) return false;
    const s = targets(key, pw, ph);
    gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.viewport(0, 0, pw, ph);
    for (const n of list) {
      const op = OPS[n.op]; if (!op) continue; const pr = program(n.op); if (!pr) continue;
      if (!s.map.has(n.id)) s.map.set(n.id, s.mk());
      // what goes in: other boxes' pictures, or for a source, its picture from outside
      let a = s.blank, b = s.blank;
      if (op.tex === 'feedback') a = s.fb.t;
      else if (op.tex === 'under') { const F = frames[frames.length - 1]; if (F) { const pts = [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]].map(([x, y]) => [M.a * x + M.c * y + M.e, M.b * x + M.d * y + M.f]);
          const x0 = Math.min(...pts.map(p => p[0])), y0 = Math.min(...pts.map(p => p[1])), x1 = Math.max(...pts.map(p => p[0])), y1 = Math.max(...pts.map(p => p[1]));
          scratch.width = pw; scratch.height = ph; const g = scratch.getContext('2d'); g.clearRect(0, 0, pw, ph); if (x1 > x0 && y1 > y0) g.drawImage(F.canvas, x0, y0, x1 - x0, y1 - y0, 0, 0, pw, ph); a = upload(s, n.id, scratch); } }
      else if (op.tex === 'layer') { const src = S.layers.find(l => String(l.id) === String(n.params?.layer)); if (src && src !== L && src.type !== 'patch') {
          scratch.width = pw; scratch.height = ph; const g = scratch.getContext('2d'); g.clearRect(0, 0, pw, ph);
          g.setTransform(pw / w, 0, 0, ph / h, -((+o.x || 0) - w / 2) * pw / w, -((+o.y || 0) - h / 2) * ph / h); try { drawLayer(g, src, t + lin(L)); } catch (e) { } g.setTransform(1, 0, 0, 1, 0, 0); a = upload(s, n.id, scratch); } }
      else { const i0 = n.ins?.[0] && s.map.get(n.ins[0]), i1 = n.ins?.[1] && s.map.get(n.ins[1]); if (i0) a = i0.t; if (i1) b = i1.t; }
      gl.bindFramebuffer(gl.FRAMEBUFFER, s.map.get(n.id).f); gl.useProgram(pr.P);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, a); gl.uniform1i(pr.U.iA, 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, b); gl.uniform1i(pr.U.iB, 1);
      gl.uniform2f(pr.U.R, pw, ph); gl.uniform1f(pr.U.T, Math.max(0, t));
      gl.uniform4f(pr.U.P, value(n, 'P.x', o), value(n, 'P.y', o), value(n, 'P.z', o), value(n, 'P.w', o));
      gl.uniform4f(pr.U.Q, ...hex(n.params?.Q, op.ps.find(q => q[0] === 'Q')?.[5]), 1); gl.uniform4f(pr.U.Q2, ...hex(n.params?.Q2, op.ps.find(q => q[0] === 'Q2')?.[5]), 1);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    // Out to the screen, and kept for Feedback
    const res = s.map.get(out.id); if (!res) return false;
    const cp = program('out');
    for (const f of [s.fb.f, null]) { gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.useProgram(cp.P); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, res.t); gl.uniform1i(cp.U.iA, 0); gl.uniform2f(cp.U.R, pw, ph); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
    return true;
  }
  function draw(c, L, o, t) {
    const w = Math.max(1, +o.w || 1), h = Math.max(1, +o.h || 1), M = c.getTransform(), k = Math.hypot(M.a, M.b) || 1;
    if (!setup()) { c.save(); c.fillStyle = '#16181c'; c.fillRect(-w / 2, -h / 2, w, h); c.restore(); return; }
    const pw = Math.max(1, Math.min(2048, Math.round(w * k))), ph = Math.max(1, Math.min(2048, Math.round(h * k)));
    if (glc.width !== pw || glc.height !== ph) { glc.width = pw; glc.height = ph; }
    if (render(L, o, t, pw, ph, M, w, h)) c.drawImage(glc, -w / 2, -h / 2, w, h);
  }
  (window.DRAW_TYPES ||= {}).patch = (c, L, o, t) => draw(c, L, o, t);

  // ----- the editor -----
  const esc = s => String(s ?? '').replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
  const PANEL = window.PANEL_HTML || (window.PANEL_HTML = {});
  PANEL.ptNodes = L => { const ns = nodesOf(L); return `<div class="pt-panel"><div class="btnrow"><button class="tb small" data-ptedit>Edit the patch…</button></div><p class="note">${ns.length} boxes: ${esc(ns.filter(n => n.op !== 'out').map(n => OPS[n.op]?.name).join(', '))}.</p></div>`; };
  const props = document.getElementById('props');
  props.addEventListener('click', e => { if (e.target.closest('[data-ptedit]')) { const L = cur(); if (L?.type === 'patch') open(L); } });
  function open(L) {
    const w = document.createElement('div'); w.className = 'modal-wrap';
    w.innerHTML = `<div class="modal patched"><div class="pt-top"><h3>${esc(L.name)}</h3><span class="pt-adds"></span><select class="mfield pt-preset"><option value="">Start from…</option>${PRESET_NAMES.map(([k, n]) => `<option value="${k}">${esc(n)}</option>`).join('')}</select><button class="btn primary" data-a="close">Done</button></div>
      <div class="pt-body"><div class="pt-graph"><svg class="pt-wires"></svg><div class="pt-nodes"></div></div><div class="pt-side"><canvas class="pt-preview" width="320" height="180"></canvas><div class="pt-params"></div></div></div></div>`;
    document.body.appendChild(w);
    const graph = w.querySelector('.pt-graph'), wires = w.querySelector('.pt-wires'), box = w.querySelector('.pt-nodes'), side = w.querySelector('.pt-params'), pv = w.querySelector('.pt-preview');
    const adds = w.querySelector('.pt-adds');
    adds.innerHTML = ['Sources', 'Effects', 'Combine'].map(g => `<select class="mfield" data-add><option value="">Add ${g.toLowerCase()}…</option>${Object.entries(OPS).filter(([, d]) => d.group === g).map(([k, d]) => `<option value="${k}">${esc(d.name)}</option>`).join('')}</select>`).join('');
    let pick = null, drag = null, wire = null;
    const save = () => { commit(); refresh(); };
    const nodes = () => nodesOf(L);
    const portXY = (n, kind, i) => { const el = box.querySelector(`[data-n="${n.id}"] [data-port="${kind}${kind === 'in' ? i : ''}"]`); if (!el) return [n.x, n.y]; const r = el.getBoundingClientRect(), g = graph.getBoundingClientRect(); return [r.left + r.width / 2 - g.left + graph.scrollLeft, r.top + r.height / 2 - g.top + graph.scrollTop]; };
    const curve = (a, b) => { const dx = Math.max(40, Math.abs(b[0] - a[0]) / 2); return `M${a[0]},${a[1]} C${a[0] + dx},${a[1]} ${b[0] - dx},${b[1]} ${b[0]},${b[1]}`; };
    function drawWires(extra) {
      const ns = nodes(), by = new Map(ns.map(n => [n.id, n])); let s = '';
      for (const n of ns) (n.ins || []).forEach((id, i) => { const f = by.get(id); if (f) s += `<path d="${curve(portXY(f, 'out'), portXY(n, 'in', i))}"/>`; });
      if (extra) s += `<path class="pt-live" d="${curve(extra[0], extra[1])}"/>`;
      wires.innerHTML = s; const W = Math.max(graph.scrollWidth, 900), H = Math.max(graph.scrollHeight, 500); wires.setAttribute('width', W); wires.setAttribute('height', H);
    }
    function drawNodes() {
      box.innerHTML = nodes().map(n => { const d = OPS[n.op]; if (!d) return '';
        const ins = Array.from({ length: d.ins }, (_, i) => `<span class="pt-port in ${n.ins?.[i] ? 'on' : ''}" data-port="in${i}" title="${d.ins > 1 ? (i ? 'B' : 'A') : 'In'}${n.ins?.[i] ? ': click to part' : ''}"></span>`).join('');
        return `<div class="pt-node ${pick === n.id ? 'on' : ''} ${n.op === 'out' ? 'out' : ''}" data-n="${n.id}" style="left:${n.x}px;top:${n.y}px"><span class="pt-ins">${ins}</span><span class="pt-name">${esc(d.name)}</span>${n.op !== 'out' ? '<span class="pt-port out" data-port="out" title="Drag to another box"></span>' : ''}</div>`; }).join('');
      drawWires();
    }
    function drawSide() {
      const n = nodes().find(q => q.id === pick); if (!n) { side.innerHTML = '<p class="note">Pick a box to set its numbers. Drag from a box\'s right dot to another\'s left dot to join them.</p>'; return; }
      const d = OPS[n.op];
      side.innerHTML = `<h4>${esc(d.name)}</h4>${d.ps.map(p => {
        if (p[2] === 'colour') return `<label class="pt-p"><span>${esc(p[1])}</span><input type="color" data-p="${p[0]}" value="${esc(n.params?.[p[0]] || p[5])}"></label>`;
        if (p[2] === 'layer') return `<label class="pt-p"><span>${esc(p[1])}</span><select class="mfield" data-p="layer"><option value="">Pick a layer…</option>${S.layers.filter(l => l !== L && l.type !== 'patch').map(l => `<option value="${l.id}" ${String(n.params?.layer) === String(l.id) ? 'selected' : ''}>${esc(l.name)}</option>`).join('')}</select></label>`;
        if (p[2] === 'mode') return `<label class="pt-p"><span>${esc(p[1])}</span><select class="mfield" data-p="${p[0]}">${MODES.map(([v, t]) => `<option value="${v}" ${String(n.params?.[p[0]] ?? 0) === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`;
        const v = n.params?.[p[0]] ?? p[5], b = n.bind?.[p[0]] || '';
        return `<div class="pt-p"><span>${esc(p[1])}</span><input type="range" min="${p[2]}" max="${p[3]}" step="${p[4]}" value="${v}" data-p="${p[0]}" ${b ? 'disabled' : ''}><input class="mfield pt-num" type="number" min="${p[2]}" max="${p[3]}" step="${p[4]}" value="${v}" data-p="${p[0]}" ${b ? 'disabled' : ''}>
          <select class="mfield pt-knob" data-bind="${p[0]}" title="Follow a knob of the layer">${[['', 'Own'], ...KNOBS.map((k, i) => [k, 'Knob ' + (i + 1)])].map(([kv, kt]) => `<option value="${kv}" ${b === kv ? 'selected' : ''}>${kt}</option>`).join('')}</select></div>`; }).join('') || '<p class="note">This box has no numbers.</p>'}
        ${n.op !== 'out' ? '<div class="btnrow"><button class="btn" data-a="remove">Remove the box</button></div>' : ''}`;
    }
    drawNodes(); drawSide();
    // the picture, live, while the window is open
    let live = true; const tick = () => { if (!live || !document.body.contains(w)) return;
      try { const o = state(L, time), pw = 320, ph = Math.max(1, Math.round(320 * (+o.h || 1) / (+o.w || 1))); if (pv.height !== ph) pv.height = ph;
        if (setup()) { if (glc.width !== pw || glc.height !== ph) { glc.width = pw; glc.height = ph; } if (render(L, o, Math.max(0, time - lin(L)), pw, ph, new DOMMatrix([pw / (+o.w || 1), 0, 0, ph / (+o.h || 1), 0, 0]), +o.w || 1, +o.h || 1, L.id + ':view')) { const g = pv.getContext('2d'); g.clearRect(0, 0, pv.width, pv.height); g.drawImage(glc, 0, 0, pv.width, pv.height); } } } catch (e) { }
      requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
    const close = () => { live = false; w.remove(); refresh(); };
    w.addEventListener('pointerdown', e => {
      if (e.target === w) return close();
      const port = e.target.closest('[data-port]'), nd = e.target.closest('[data-n]');
      if (port && nd && port.dataset.port === 'out') { e.preventDefault(); const n = nodes().find(q => q.id === nd.dataset.n); wire = { from: n }; graph.setPointerCapture?.(e.pointerId); return; }
      if (port && nd && port.dataset.port.startsWith('in')) { const n = nodes().find(q => q.id === nd.dataset.n), i = +port.dataset.port.slice(2); if (n.ins?.[i]) { n.ins[i] = null; save(); drawNodes(); } return; }
      if (nd && e.target.closest('.pt-graph')) { const n = nodes().find(q => q.id === nd.dataset.n); pick = n.id; drag = { n, x: e.clientX, y: e.clientY, x0: n.x, y0: n.y, moved: false }; drawNodes(); drawSide(); }
    });
    w.addEventListener('pointermove', e => {
      if (drag) { drag.n.x = Math.max(0, Math.round(drag.x0 + e.clientX - drag.x)); drag.n.y = Math.max(0, Math.round(drag.y0 + e.clientY - drag.y)); drag.moved = true; const el = box.querySelector(`[data-n="${drag.n.id}"]`); if (el) { el.style.left = drag.n.x + 'px'; el.style.top = drag.n.y + 'px'; } drawWires(); }
      if (wire) { const g = graph.getBoundingClientRect(); drawWires([portXY(wire.from, 'out'), [e.clientX - g.left + graph.scrollLeft, e.clientY - g.top + graph.scrollTop]]); }
    });
    w.addEventListener('pointerup', e => {
      if (drag) { if (drag.moved) save(); drag = null; }
      if (wire) { const hit = document.elementFromPoint(e.clientX, e.clientY), port = hit?.closest?.('[data-port^="in"]'), nd = hit?.closest?.('[data-n]');
        if (port && nd) { const to = nodes().find(q => q.id === nd.dataset.n), i = +port.dataset.port.slice(2); if (to && to !== wire.from && !feeds(to, wire.from)) { (to.ins ||= [])[i] = wire.from.id; save(); } }
        wire = null; drawNodes(); }
    });
    // a join that would make a loop is not made (Feedback is the way round)
    function feeds(a, b) { const by = new Map(nodes().map(n => [n.id, n])), seen = new Set(), st = [b]; while (st.length) { const n = st.pop(); if (!n || seen.has(n.id)) continue; if (n.id === a.id) return true; seen.add(n.id); for (const i of n.ins || []) st.push(by.get(i)); } return false; }
    w.addEventListener('input', e => { const p = e.target.dataset.p; if (!p) return; const n = nodes().find(q => q.id === pick); if (!n) return;
      n.params ||= {}; n.params[p] = e.target.type === 'range' || e.target.type === 'number' ? +e.target.value : e.target.value;
      side.querySelectorAll(`[data-p="${p}"]`).forEach(x => { if (x !== e.target && (x.type === 'range' || x.type === 'number')) x.value = e.target.value; }); });
    w.addEventListener('change', e => {
      if (e.target.matches('[data-add]')) { const op = e.target.value; e.target.value = ''; if (!OPS[op]) return; const n = node(op, 40 + graph.scrollLeft, 40 + graph.scrollTop + 24 * (nodes().length % 6)); nodes().push(n); pick = n.id; save(); drawNodes(); drawSide(); return; }
      if (e.target.matches('.pt-preset')) { const k = e.target.value; e.target.value = ''; if (!PRESETS[k]) return; L.p.ptNodes = PRESETS[k](); store.delete(L.id); store.delete(L.id + ':view'); pick = null; save(); drawNodes(); drawSide(); return; }
      if (e.target.dataset.bind) { const n = nodes().find(q => q.id === pick); if (!n) return; n.bind ||= {}; if (e.target.value) n.bind[e.target.dataset.bind] = e.target.value; else delete n.bind[e.target.dataset.bind]; save(); drawSide(); return; }
      if (e.target.dataset.p) save();
    });
    w.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (!b) return;
      if (b.dataset.a === 'close') return close();
      if (b.dataset.a === 'remove') { const ns = nodes(), i = ns.findIndex(q => q.id === pick); if (i < 0 || ns[i].op === 'out') return; const gone = ns[i].id; ns.splice(i, 1); for (const n of ns) n.ins = (n.ins || []).map(x => x === gone ? null : x); pick = null; save(); drawNodes(); drawSide(); } });
    w.addEventListener('keydown', e => { if ((e.key === 'Delete' || e.key === 'Backspace') && pick && !e.target.closest('input, select, textarea')) { e.preventDefault(); w.querySelector('[data-a="remove"]')?.click(); } e.stopPropagation(); });
  }

  COMMANDS.push({ group: 'Add', label: 'Patch (live visuals from boxes joined together)', keys: [], run: () => { NEW_LAYER.patch.w = S.w; NEW_LAYER.patch.h = S.h; newLayer('patch'); const L = cur(); if (L?.type === 'patch') { nodesOf(L); commit(); open(L); } } });

  // ----- for agents -----
  Object.assign(LIVE.ops, {
    patch_layer: a => {
      a ||= {};
      let L = a.layer != null ? S.layers.find(l => String(l.id) === String(a.layer) || l.name === a.layer) : null;
      if (a.layer != null && !L) throw new Error(`No layer ${JSON.stringify(a.layer)}`); if (L && L.type !== 'patch') throw new Error(`${L.name} is not a patch layer`);
      // a new patch: a starting one, or only the Out box when the boxes are given
      if (!L) { L = makeLayer('patch', { ...NEW_LAYER.patch, w: S.w, h: S.h, x: S.w / 2, y: S.h / 2 }, a.name || 'Patch'); L.p.ptNodes = a.add && !a.preset ? [node('out', 600, 200)] : PRESETS.tunnel(); }
      if (a.preset) { if (!PRESETS[a.preset]) throw new Error(`No starting patch ${a.preset}; there are ${Object.keys(PRESETS).join(', ')}`); L.p.ptNodes = PRESETS[a.preset](); store.delete(L.id); }
      const ns = nodesOf(L), find = id => ns.find(n => n.id === id || OPS[n.op]?.name.toLowerCase() === String(id).toLowerCase() || n.op === id);
      const made = [];
      for (const q of [].concat(a.add || [])) { if (!OPS[q.op] || q.op === 'out') throw new Error(`No box ${q.op}; there are ${Object.keys(OPS).filter(k => k !== 'out').join(', ')}`);
        const n = node(q.op, +q.x || 40 + 40 * made.length, +q.y || 400); Object.assign(n.params, q.params || {}); if (q.op === 'layer' && q.layer != null) { const src = S.layers.find(l => String(l.id) === String(q.layer) || l.name === q.layer); if (!src) throw new Error(`No layer ${q.layer}`); n.params.layer = src.id; }
        n.ins = (q.inputs || []).map(i => find(i)?.id || made.find(m => m.as === i)?.n.id || null); ns.push(n); made.push({ as: q.as ?? null, n }); }
      for (const q of [].concat(a.set || [])) { const n = find(q.box); if (!n) throw new Error(`No box ${q.box}`); Object.assign(n.params ||= {}, q.params || {}); if (q.knobs) { n.bind ||= {}; for (const [p, k] of Object.entries(q.knobs)) { if (k) n.bind[p] = k; else delete n.bind[p]; } } }
      for (const q of [].concat(a.join || [])) { const f = find(q.from) || made.find(m => m.as === q.from)?.n, to = find(q.to) || made.find(m => m.as === q.to)?.n; if (!f || !to) throw new Error('join needs from and to boxes'); (to.ins ||= [])[+q.slot || 0] = f.id; }
      if (a.remove) { const n = find(a.remove); if (!n || n.op === 'out') throw new Error(`No box ${a.remove} to remove`); ns.splice(ns.indexOf(n), 1); for (const m of ns) m.ins = (m.ins || []).map(x => x === n.id ? null : x); }
      if (Array.isArray(a.knobs)) a.knobs.slice(0, 4).forEach((v, i) => setProp(L, 'pt' + KNOBS[i], +v));
      commit(); refresh();
      return { ok: true, layer: L.id, name: L.name, boxes: ns.map(n => ({ id: n.id, box: n.op, name: OPS[n.op]?.name, inputs: n.ins || [], numbers: n.params, knobs: n.bind || {} })),
        kinds: Object.fromEntries(Object.entries(OPS).filter(([k]) => k !== 'out').map(([k, d]) => [k, { name: d.name, inputs: d.ins, numbers: d.ps.map(p => ({ key: p[0], name: p[1], ...(typeof p[2] === 'number' ? { from: p[2], to: p[3] } : { kind: p[2] }) })) }])), presets: Object.keys(PRESETS) };
    },
  });
  return { OPS, PRESETS, draw, render, open, order };
})();
