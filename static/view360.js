// 360 footage: a picture or clip shot all round (an equirectangular frame, twice as wide as tall) shown as a view
// into it, turned, tilted and zoomed like a camera inside it, with every setting keyable for a move through the
// scene: a flat view, a little planet or a fisheye. Turn on 360 footage on a picture or clip, then set Look across,
// Look up, Tilt and Field of view (or drag on the canvas with Alt and Shift held). Drawn on the graphics card, with a slower
// fallback without one. Agents use view_360.
const View360 = (() => {
  const K = ['v360', 'v360Proj', 'v360Yaw', 'v360Pitch', 'v360Roll', 'v360Fov'];
  Object.assign(DEFAULTS, { v360: false, v360Proj: 'flat', v360Yaw: 0, v360Pitch: 0, v360Roll: 0, v360Fov: 90 });
  Object.assign(LABEL, { v360: '360 footage', v360Proj: 'View', v360Yaw: 'Look across °', v360Pitch: 'Look up °', v360Roll: 'Tilt °', v360Fov: 'Field of view °' });
  for (const ty of ['image', 'video']) if (PROPS[ty] && !PROPS[ty].includes('v360')) PROPS[ty].push(...K);
  if (!GROUPS.some(g => g[0] === '360 footage')) GROUPS.splice(Math.max(0, GROUPS.findIndex(g => g[0] === 'Crop') + 1), 0, ['360 footage', K]);
  for (const k of ['v360Yaw', 'v360Pitch', 'v360Roll', 'v360Fov']) if (!ANIM.includes(k)) ANIM.push(k);
  (window.FLAGS || (window.FLAGS = new Set())).add('v360');
  window.PROP_SHOW = window.PROP_SHOW || {};
  for (const k of K.slice(1)) PROP_SHOW[k] = (L, o) => !!o.v360;
  FRAME_CHOICES.v360Proj = [['flat', 'Flat view'], ['planet', 'Little planet'], ['fisheye', 'Fisheye']];
  const PROJ = { flat: 0, planet: 1, fisheye: 2 };
  const on = o => !!o?.v360;
  const num = (v, d) => isFinite(+v) ? +v : d;
  const view = o => ({ proj: PROJ[o.v360Proj] ?? 0, yaw: num(o.v360Yaw, 0), pitch: Math.max(-90, Math.min(90, num(o.v360Pitch, 0))), roll: num(o.v360Roll, 0), fov: Math.max(10, Math.min(o.v360Proj === 'flat' || !o.v360Proj ? 170 : 360, num(o.v360Fov, 90))) });
  // the out size: the layer's own box, no bigger than 2048 across
  const sizeOf = o => { const w = Math.max(2, Math.abs(+o.w || 2)), h = Math.max(2, Math.abs(+o.h || 2)), k = Math.min(1, 2048 / Math.max(w, h)); return [Math.round(w * k), Math.round(h * k)]; };

  // ----- on the graphics card -----
  const VS = `#version 300 es
in vec2 p; out vec2 uv; void main() { uv = p; gl_Position = vec4(p, 0., 1.); }`;
  const FS = `#version 300 es
precision highp float; in vec2 uv; out vec4 col; uniform sampler2D src; uniform float aspect, fov, yaw, pitch, roll; uniform int proj;
const float PI = 3.14159265358979;
mat3 rx(float a) { float c = cos(a), s = sin(a); return mat3(1., 0., 0., 0., c, -s, 0., s, c); }
mat3 ry(float a) { float c = cos(a), s = sin(a); return mat3(c, 0., -s, 0., 1., 0., s, 0., c); }
mat3 rz(float a) { float c = cos(a), s = sin(a); return mat3(c, s, 0., -s, c, 0., 0., 0., 1.); }
void main() {
  vec2 q = vec2(uv.x, uv.y / aspect); vec3 d;
  if (proj == 0) { d = normalize(vec3(q * tan(fov / 2.), 1.)); }
  else { float r = length(q), th = proj == 1 ? 2. * atan(r * tan(fov / 4.)) : r * fov / 2.; if (th > PI) { col = vec4(0.); return; }
    vec2 dir = r > 0. ? q / r : vec2(0.); d = vec3(dir * sin(th), cos(th)); }
  d = ry(yaw) * rx(pitch) * rz(roll) * d;
  float lon = atan(d.x, d.z), lat = asin(clamp(d.y, -1., 1.));
  // sharp all the way to the poles and across the seam: the step across the picture shrinks toward the poles,
  // where the whole width is one point, and wraps at the back
  vec2 t = vec2(.5 + lon / (2. * PI), .5 + lat / PI), dx = dFdx(t), dy = dFdy(t);
  dx.x -= floor(dx.x + .5); dy.x -= floor(dy.x + .5); float k = cos(lat); dx.x *= k; dy.x *= k;
  col = textureGrad(src, vec2(fract(t.x), t.y), dx, dy);
}`;
  let gl = null, prog = null, tex = null, U = null, glFailed = false;
  function setup() {
    if (gl || glFailed) return !!gl;
    try {
      const cv = document.createElement('canvas'); gl = cv.getContext('webgl2', { premultipliedAlpha: false, preserveDrawingBuffer: true }); if (!gl) throw 0;
      const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
      prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
      gl.useProgram(prog); const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      const at = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
      tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      U = Object.fromEntries(['aspect', 'fov', 'yaw', 'pitch', 'roll', 'proj', 'src'].map(n => [n, gl.getUniformLocation(prog, n)]));
      return true;
    } catch (e) { gl = null; glFailed = true; return false; }
  }
  const rad = d => d * Math.PI / 180;
  function gpu(src, v, W, H) {
    if (!setup()) return null;
    const cv = gl.canvas; if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; } gl.viewport(0, 0, W, H);
    gl.bindTexture(gl.TEXTURE_2D, tex); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src); gl.generateMipmap(gl.TEXTURE_2D);
    // the picture goes in bottom row first, so up in the scene is up in the texture
    gl.uniform1f(U.aspect, W / H); gl.uniform1f(U.fov, rad(v.fov)); gl.uniform1f(U.yaw, rad(v.yaw)); gl.uniform1f(U.pitch, rad(v.pitch)); gl.uniform1f(U.roll, rad(v.roll)); gl.uniform1i(U.proj, v.proj); gl.uniform1i(U.src, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    const out = OUT.get(key0) || document.createElement('canvas'); OUT.set(key0, out); if (out.width !== W || out.height !== H) { out.width = W; out.height = H; } const g = out.getContext('2d'); g.clearRect(0, 0, W, H); g.drawImage(cv, 0, 0); return out;
  }
  const OUT = new Map(); let key0 = 0;
  // ----- without one: the same sums, smaller -----
  function cpu(src, v, W, H) {
    const k = Math.min(1, 640 / Math.max(W, H)), w = Math.max(2, Math.round(W * k)), h = Math.max(2, Math.round(H * k));
    const sw = src.videoWidth || src.naturalWidth || src.width, shh = src.videoHeight || src.naturalHeight || src.height; if (!sw || !shh) return null;
    const sc = document.createElement('canvas'), s2 = Math.min(1, 2048 / sw); sc.width = Math.round(sw * s2); sc.height = Math.round(shh * s2); const g = sc.getContext('2d', { willReadFrequently: true }); g.drawImage(src, 0, 0, sc.width, sc.height);
    const S0 = g.getImageData(0, 0, sc.width, sc.height).data, SW = sc.width, SH = sc.height;
    const out = document.createElement('canvas'); out.width = w; out.height = h; const og = out.getContext('2d'), D = og.createImageData(w, h);
    const [cy, sy] = [Math.cos(rad(v.yaw)), Math.sin(rad(v.yaw))], [cp, sp] = [Math.cos(rad(v.pitch)), Math.sin(rad(v.pitch))], [cr, sr] = [Math.cos(rad(v.roll)), Math.sin(rad(v.roll))], f = rad(v.fov), A = w / h;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const ux = (i + .5) / w * 2 - 1, uy = (1 - (j + .5) / h * 2) / A; let x, y, z;
      if (v.proj === 0) { const t = Math.tan(f / 2); x = ux * t; y = uy * t; z = 1; const n = Math.hypot(x, y, z); x /= n; y /= n; z /= n; }
      else { const r = Math.hypot(ux, uy), th = v.proj === 1 ? 2 * Math.atan(r * Math.tan(f / 4)) : r * f / 2; if (th > Math.PI) continue; const s = Math.sin(th), dx = r > 0 ? ux / r : 0, dy = r > 0 ? uy / r : 0; x = dx * s; y = dy * s; z = Math.cos(th); }
      // roll about z, pitch about x, yaw about y (as the card does)
      let x1 = x * cr - y * sr, y1 = x * sr + y * cr, z1 = z;
      let y2 = y1 * cp + z1 * sp, z2 = -y1 * sp + z1 * cp, x2 = x1;
      const x3 = x2 * cy + z2 * sy, z3 = -x2 * sy + z2 * cy, y3 = y2;
      const lon = Math.atan2(x3, z3), lat = Math.asin(Math.max(-1, Math.min(1, y3)));
      let u = (.5 + lon / (2 * Math.PI)) * SW - .5, vv = (.5 - lat / Math.PI) * SH - .5; u = ((u % SW) + SW) % SW; vv = Math.max(0, Math.min(SH - 1.001, vv));
      const u0 = Math.floor(u), v0 = Math.floor(vv), fu = u - u0, fv = vv - v0, u1 = (u0 + 1) % SW, o = (j * w + i) * 4;
      for (let ch = 0; ch < 4; ch++) { const a = S0[(v0 * SW + u0) * 4 + ch], b = S0[(v0 * SW + u1) * 4 + ch], c = S0[((v0 + 1) * SW + u0) * 4 + ch], d = S0[((v0 + 1) * SW + u1) * 4 + ch];
        D.data[o + ch] = (a * (1 - fu) + b * fu) * (1 - fv) + (c * (1 - fu) + d * fu) * fv; }
    }
    og.putImageData(D, 0, 0); return out;
  }
  // the view of a layer's picture at a moment; kept for a still picture until something changes
  const KEEP = new Map();
  function frame(L, o, src, t) {
    if (!on(o) || !src) return null;
    const v = view(o), [W, H] = sizeOf(o), still = L.type === 'image';
    const key = still ? JSON.stringify([L.p.asset, v, W, H]) : null;
    if (key && KEEP.get(L.id)?.key === key) return KEEP.get(L.id).cv;
    // a still keeps its own picture; a clip's view is drawn afresh into one canvas of its own each frame
    key0 = still ? 's' + L.id + ':' + Math.random() : 'v' + L.id;
    let cv = null; try { cv = (window.__view360cpu ? null : gpu(src, v, W, H)) || cpu(src, v, W, H); } catch { cv = cpu(src, v, W, H); }
    if (still) OUT.delete(key0);
    if (key && cv) KEEP.set(L.id, { key, cv }); return cv;
  }

  // ----- Alt+Shift-drag on the canvas: look around -----
  let drag = null;
  const cvEl = typeof cv !== 'undefined' ? cv : null;
  if (cvEl) {
    cvEl.addEventListener('pointerdown', e => {
      if (!e.altKey || !e.shiftKey) return; const L = typeof cur === 'function' ? cur() : null; if (!L || !on(state(L, time))) return;
      e.preventDefault(); e.stopImmediatePropagation(); const o = state(L, time);
      drag = { L, x: e.clientX, y: e.clientY, yaw: num(o.v360Yaw, 0), pitch: num(o.v360Pitch, 0), fov: num(o.v360Fov, 90), w: cvEl.getBoundingClientRect().width }; cvEl.setPointerCapture(e.pointerId);
    }, true);
    cvEl.addEventListener('pointermove', e => { if (!drag) return; e.stopImmediatePropagation(); const k = drag.fov / drag.w * 1.5;
      setProp(drag.L, 'v360Yaw', Math.round((((drag.yaw - (e.clientX - drag.x) * k) + 540) % 360 - 180) * 10) / 10);
      setProp(drag.L, 'v360Pitch', Math.round(Math.max(-90, Math.min(90, drag.pitch + (e.clientY - drag.y) * k)) * 10) / 10); render(); }, true);
    cvEl.addEventListener('pointerup', e => { if (!drag) return; e.stopImmediatePropagation(); drag = null; commit(); refresh(); }, true);
  }

  // ----- for agents -----
  const find = v => S.layers.find(l => l.id === +v) || S.layers.find(l => l.name === v);
  LIVE.ops.view_360 = a => {
    const L = find(a.id); if (!L) throw new Error(`No layer ${a.id}`);
    if (L.type !== 'image' && L.type !== 'video') throw new Error(`${L.name} is not a picture or clip`);
    if (a.view != null && !(a.view in PROJ)) throw new Error('view is flat, planet or fisheye');
    const set = { v360: a.on !== false };
    if (a.view != null) set.v360Proj = a.view;
    for (const [k, p, lo, hi] of [['look_across', 'v360Yaw', -360, 360], ['look_up', 'v360Pitch', -90, 90], ['tilt', 'v360Roll', -360, 360], ['fov', 'v360Fov', 10, 360]]) {
      if (a[k] == null) continue; const n = +a[k]; if (!isFinite(n) || n < lo || n > hi) throw new Error(`${k} is ${lo} to ${hi}`); set[p] = n; }
    // a planet looks straight down with a wide view, unless told otherwise
    if (set.v360Proj === 'planet' && a.look_up == null) set.v360Pitch = -90;
    if (set.v360Proj === 'planet' && a.fov == null) set.v360Fov = 250;
    if (set.v360Proj === 'fisheye' && a.fov == null) set.v360Fov = 180;
    const t0 = time; if (a.at != null) time = +a.at;
    try { for (const [k, v] of Object.entries(set)) { if (a.at != null && ANIM.includes(k)) { if (!L.keys[k]?.length) setKey(L, k, lin(L), L.p[k]); setKey(L, k, time, v); } else setProp(L, k, v); } } finally { time = t0; }
    commit(); refresh();
    const o = state(L, a.at ?? time);
    return { ok: true, message: set.v360 ? `${L.name} now shows a ${o.v360Proj === 'planet' ? 'little planet' : o.v360Proj === 'fisheye' ? 'fisheye' : 'flat'} view of its 360 footage` : `${L.name} shows its whole frame again`, view: { view: o.v360Proj, look_across: o.v360Yaw, look_up: o.v360Pitch, tilt: o.v360Roll, fov: o.v360Fov } };
  };
  return { frame, on, view, gpu, cpu };
})();
