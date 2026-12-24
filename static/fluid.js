// ---------- Fluids: smoke, fire and ink that flow ----------
// A Fluid layer (Add, Fluid) is a real fluid worked out on the graphics card: what pours from its source is carried
// by its own swirling flow, pushed by Speed, lifted by Rise, curled by Swirl, blown by Wind and fading by Fade. Kind
// sets the look: Smoke (soft and rising, in Fill's colour), Fire (hot at the source, burning through orange to dark
// as it rises), Ink (Fill and Fill 2 curling through each other, as in water), Magic (colours that change as they
// pour, glowing). The source sits at Source X % and Source Y % of the box, pointing along Angle, Size wide, giving
// Amount; or it comes from another layer (From), so a rocket trails its own smoke. Every number keys. Each frame is
// worked out from the layer's start, at sixty steps a second, so scrubbing, playing and exporting give the same
// frames; it keeps a copy every second so going back is quick.
const Fluid = (() => {
  const KEYS = ['flKind', 'flFrom', 'flX', 'flY', 'flAngle', 'flSpeed', 'flSize', 'flAmount', 'flRise', 'flSwirl', 'flFade', 'flWind', 'flInk2', 'flRes'];
  const KINDS = [['smoke', 'Smoke'], ['fire', 'Fire'], ['ink', 'Ink'], ['magic', 'Magic']];
  const RES = [['low', 'Fast'], ['medium', 'Good'], ['high', 'Fine']];
  Object.assign(DEFAULTS, { flKind: 'smoke', flFrom: '', flX: 50, flY: 85, flAngle: -90, flSpeed: 60, flSize: 6, flAmount: 60, flRise: 40, flSwirl: 30, flFade: 30, flWind: 0, flInk2: '#ff5a36', flRes: 'medium' });
  Object.assign(LABEL, { flKind: 'Kind', flFrom: 'From', flX: 'Source X %', flY: 'Source Y %', flAngle: 'Angle°', flSpeed: 'Speed', flSize: 'Size %', flAmount: 'Amount', flRise: 'Rise', flSwirl: 'Swirl', flFade: 'Fade', flWind: 'Wind', flInk2: 'Second ink', flRes: 'Detail' });
  PROPS.fluid = [...FLAT, 'w', 'h', 'fill', ...KEYS, ...PHYS];
  COLORS.push('flInk2');
  GROUPS.splice(1, 0, ['Fluid', KEYS]);
  ANIM.push('flX', 'flY', 'flAngle', 'flSpeed', 'flSize', 'flAmount', 'flRise', 'flSwirl', 'flFade', 'flWind');
  FRAME_CHOICES.flKind = KINDS; FRAME_CHOICES.flRes = RES;
  NEW_LAYER.fluid = { w: 1080, h: 1080, fill: '#d9dde3', name: 'Fluid' };
  FRAMED_TYPES.add('fluid');
  ICON.fluid = ic('<path d="M8 13.5c2.2 0 3.5-1.6 3.5-3.4 0-2.6-3.5-4.4-3.5-8.1-1 2.6-4 4.6-4 7.6 0 2.1 1.6 3.9 4 3.9z"/>');
  const RATE = 60, DT = 1 / RATE;

  // ----- the graphics card -----
  let gl = null, glc = null, quad = null, P = {}, half = null;
  const VERT = `#version 300 es
in vec2 p; out vec2 uv; void main() { uv = p * 0.5 + 0.5; gl_Position = vec4(p, 0.0, 1.0); }`;
  const FRAG = {
    // exactly, texel for texel: the flow is chaotic, so the smallest change in a copy would grow into another frame
    copy: `uniform sampler2D A; void main() { o = texelFetch(A, ivec2(gl_FragCoord.xy), 0); }`,
    // what is at a place now came from upstream a moment ago
    advect: `uniform sampler2D V, A; uniform vec2 tv; uniform float dt, fade; void main() { vec2 q = uv - dt * texture(V, uv).xy * tv; o = texture(A, q) / (1.0 + fade * dt); }`,
    splat: `uniform sampler2D A; uniform vec2 at; uniform vec3 val; uniform float r, aspect; void main() { vec2 d = uv - at; d.x *= aspect; o = texture(A, uv) + vec4(val * exp(-dot(d, d) / r), 0.0); }`,
    curl: `uniform sampler2D V; uniform vec2 tv; void main() { float L = texture(V, uv - vec2(tv.x, 0)).y, R = texture(V, uv + vec2(tv.x, 0)).y, B = texture(V, uv - vec2(0, tv.y)).x, T = texture(V, uv + vec2(0, tv.y)).x; o = vec4(0.5 * (R - L - T + B), 0, 0, 1); }`,
    vort: `uniform sampler2D V, C; uniform vec2 tv; uniform float k, dt; void main() { float L = texture(C, uv - vec2(tv.x, 0)).x, R = texture(C, uv + vec2(tv.x, 0)).x, B = texture(C, uv - vec2(0, tv.y)).x, T = texture(C, uv + vec2(0, tv.y)).x, c = texture(C, uv).x;
      vec2 f = 0.5 * vec2(abs(T) - abs(B), abs(R) - abs(L)); f /= length(f) + 1e-4; f *= k * c; f.y *= -1.0; o = vec4(texture(V, uv).xy + f * dt, 0, 1); }`,
    // smoke and fire rise where they are thick, and the wind blows across
    lift: `uniform sampler2D V, D; uniform float rise, wind, dt; void main() { vec4 d = texture(D, uv); float m = max(d.r, max(d.g, d.b)); o = vec4(texture(V, uv).xy + vec2(wind, rise * m) * dt, 0, 1); }`,
    div: `uniform sampler2D V; uniform vec2 tv; void main() { float L = texture(V, uv - vec2(tv.x, 0)).x, R = texture(V, uv + vec2(tv.x, 0)).x, B = texture(V, uv - vec2(0, tv.y)).y, T = texture(V, uv + vec2(0, tv.y)).y; vec2 c = texture(V, uv).xy;
      if (uv.x - tv.x < 0.0) L = -c.x; if (uv.x + tv.x > 1.0) R = -c.x; if (uv.y - tv.y < 0.0) B = -c.y; if (uv.y + tv.y > 1.0) T = -c.y; o = vec4(0.5 * (R - L + T - B), 0, 0, 1); }`,
    press: `uniform sampler2D Pr, Dv; uniform vec2 tv; void main() { float L = texture(Pr, uv - vec2(tv.x, 0)).x, R = texture(Pr, uv + vec2(tv.x, 0)).x, B = texture(Pr, uv - vec2(0, tv.y)).x, T = texture(Pr, uv + vec2(0, tv.y)).x; o = vec4((L + R + B + T - texture(Dv, uv).x) * 0.25, 0, 0, 1); }`,
    grad: `uniform sampler2D Pr, V; uniform vec2 tv; void main() { float L = texture(Pr, uv - vec2(tv.x, 0)).x, R = texture(Pr, uv + vec2(tv.x, 0)).x, B = texture(Pr, uv - vec2(0, tv.y)).x, T = texture(Pr, uv + vec2(0, tv.y)).x; o = vec4(texture(V, uv).xy - 0.5 * vec2(R - L, T - B), 0, 1); }`,
    scale: `uniform sampler2D A; uniform float k; void main() { o = texture(A, uv) * k; }`,
    // fire's heat (red) cools into smoke (green) as it goes
    cool: `uniform sampler2D A; uniform float c; void main() { vec4 d = texture(A, uv); float m = d.r * c; o = vec4(d.r - m, d.g + m * 0.7, d.b, d.a); }`,
    // the look: what is in the fluid, as colour and cover
    show: `uniform sampler2D D; uniform int kind; uniform vec3 c1; void main() { vec4 d = texture(D, uv);
      if (kind == 1) { float h = clamp(d.r, 0.0, 2.0), s = clamp(d.g, 0.0, 1.5);
        vec3 fire = mix(vec3(0.55, 0.04, 0.0), vec3(1.0, 0.42, 0.05), smoothstep(0.1, 0.6, h)); fire = mix(fire, vec3(1.0, 0.92, 0.7), smoothstep(0.7, 1.4, h));
        float af = smoothstep(0.03, 0.45, h), as = 0.6 * smoothstep(0.02, 0.9, s); o = vec4(fire * af + c1 * 0.45 * as * (1.0 - af), clamp(af + as * (1.0 - af), 0.0, 1.0)); }
      else if (kind == 0) { float a = clamp(d.r * 1.2, 0.0, 1.0); o = vec4(c1 * a, a); }
      else { vec3 c = max(d.rgb, vec3(0.0)); float a = clamp(max(c.r, max(c.g, c.b)), 0.0, 1.0); o = vec4(min(c, vec3(a)), a); } }`,
  };
  function setup() {
    if (gl !== null) return !!gl;
    glc = document.createElement('canvas'); gl = glc.getContext('webgl2', { premultipliedAlpha: true, preserveDrawingBuffer: true, alpha: true }) || false;
    if (!gl) return false;
    half = !!gl.getExtension('EXT_color_buffer_float') || !!gl.getExtension('EXT_color_buffer_half_float');
    if (!half) { gl = false; return false; }
    gl.getExtension('OES_texture_float_linear');
    quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const v = sh(gl.VERTEX_SHADER, VERT);
    for (const [n, src] of Object.entries(FRAG)) {
      const f = sh(gl.FRAGMENT_SHADER, `#version 300 es\nprecision highp float; precision highp sampler2D; in vec2 uv; out vec4 o;\n${src}`);
      const pr = gl.createProgram(); gl.attachShader(pr, v); gl.attachShader(pr, f); gl.bindAttribLocation(pr, 0, 'p'); gl.linkProgram(pr);
      if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr));
      const U = {}; for (const m of src.matchAll(/uniform\s+\w+\s+([^;]+);/g)) for (const nm of m[1].split(',')) { const k = nm.trim(); U[k] = gl.getUniformLocation(pr, k); }
      P[n] = { pr, U };
    }
    return true;
  }
  function target(w, h, fmt) {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    const [inF, f, ty] = fmt === 2 ? [gl.RG16F, gl.RG, gl.HALF_FLOAT] : fmt === 1 ? [gl.R16F, gl.RED, gl.HALF_FLOAT] : [gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT];
    gl.texImage2D(gl.TEXTURE_2D, 0, inF, w, h, 0, f, ty, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    return { t, fb, w, h, fmt };
  }
  const pair = (w, h, fmt) => { const a = target(w, h, fmt), b = target(w, h, fmt); return { read: a, write: b, swap() { [this.read, this.write] = [this.write, this.read]; } }; };
  const free = T => { if (!T) return; gl.deleteTexture(T.t); gl.deleteFramebuffer(T.fb); };
  // run a program into a target, with textures bound in order
  function run(name, into, tex = {}, uni = {}) {
    const { pr, U } = P[name]; gl.useProgram(pr);
    gl.bindFramebuffer(gl.FRAMEBUFFER, into ? into.fb : null); gl.viewport(0, 0, into ? into.w : glc.width, into ? into.h : glc.height);
    let unit = 0; for (const [k, T] of Object.entries(tex)) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, T.t); gl.uniform1i(U[k], unit++); }
    for (const [k, v] of Object.entries(uni)) { if (U[k] == null) continue; if (Array.isArray(v)) (v.length === 2 ? gl.uniform2f : gl.uniform3f).call(gl, U[k], ...v); else if (k === 'kind') gl.uniform1i(U[k], v); else gl.uniform1f(U[k], v); }
    gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  // ----- one layer's fluid: its flow, what it carries, where it is in time, and a copy every second -----
  const SIMS = new Map();
  const SIZES = { low: [64, 256], medium: [128, 512], high: [192, 1024] };
  function dims(o, aspect) {
    const [s, d] = SIZES[o.flRes] || SIZES.medium, f = n => aspect >= 1 ? [Math.round(n * aspect), n] : [n, Math.round(n / aspect)];
    const [sw, sh] = f(s), [dw, dh] = f(d), cap = (w, h, m) => { const k = Math.min(1, m / Math.max(w, h)); return [Math.max(8, Math.round(w * k)), Math.max(8, Math.round(h * k))]; };
    return [...cap(sw, sh, s * 2), ...cap(dw, dh, d * 2)];
  }
  // what the result depends on: its own settings and keys, and the place of the layer it comes from
  function sig(L) {
    const F = L.p.flFrom ? S.layers.find(l => String(l.id) === String(L.p.flFrom)) : null, pick = (X, ks) => ks.map(k => [X.p[k], X.keys?.[k]]);
    return JSON.stringify([pick(L, [...KEYS, 'fill', 'w', 'h', 'in']), F ? pick(F, ['x', 'y', 'in', 'out']) : null]);
  }
  function simFor(L, o) {
    const aspect = Math.max(.05, Math.abs(o.w) / Math.max(1, Math.abs(o.h))), [sw, sh, dw, dh] = dims(o, aspect), key = `${sw}x${sh}|${dw}x${dh}`;
    let s = SIMS.get(L.id);
    if (s && s.key !== key) { drop(L.id); s = null; }
    if (!s) { s = { key, sw, sh, dw, dh, aspect, vel: pair(sw, sh, 2), dye: pair(dw, dh, 0), pr: pair(sw, sh, 1), dv: target(sw, sh, 1), cu: target(sw, sh, 1), frame: 0, snaps: new Map(), every: RATE, sig: '' }; SIMS.set(L.id, s); }
    const g = sig(L); if (g !== s.sig) { reset(s); s.sig = g; }
    return s;
  }
  function reset(s) { for (const T of [s.vel.read, s.vel.write, s.dye.read, s.dye.write, s.pr.read, s.pr.write]) { gl.bindFramebuffer(gl.FRAMEBUFFER, T.fb); gl.viewport(0, 0, T.w, T.h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
    for (const sn of s.snaps.values()) { free(sn.vel); free(sn.dye); } s.snaps.clear(); s.frame = 0; s.every = RATE; }
  function drop(id) { const s = SIMS.get(id); if (!s) return; for (const T of [s.vel.read, s.vel.write, s.dye.read, s.dye.write, s.pr.read, s.pr.write, s.dv, s.cu]) free(T); for (const sn of s.snaps.values()) { free(sn.vel); free(sn.dye); } SIMS.delete(id); }
  // where the source is at time t, in the box from 0 to 1 (up is 1)
  function source(L, o, t) {
    const F = o.flFrom ? S.layers.find(l => String(l.id) === String(o.flFrom)) : null, w = Math.abs(o.w), h = Math.abs(o.h);
    if (F && F !== L) { try { const q = state(F, t), M = Puppet.mat(L, t).inverse(), pnt = M.transformPoint({ x: q.x, y: q.y }); return [pnt.x / w + .5, .5 - pnt.y / h]; } catch { /* the layer it came from is gone */ } }
    return [(+o.flX || 0) / 100, 1 - (+o.flY || 0) / 100];
  }
  const hexRGB = c => { const m = /^#?([0-9a-f]{6})/i.exec(resolveColor(c) || ''); if (!m) return [1, 1, 1]; const n = parseInt(m[1], 16); return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; };
  // one step of the fluid at local time t
  function step(L, s, t) {
    const o = state(L, t + lin(L)), kind = o.flKind || 'smoke', tv = [1 / s.sw, 1 / s.sh], [sx, sy] = source(L, o, t + lin(L));
    // the source wavers a little, so the flow never runs in one straight line
    const wob = 14 * Math.sin(2 * Math.PI * 0.7 * t + 1.3) + 7 * Math.sin(2 * Math.PI * 1.9 * t + 0.4), a = ((+o.flAngle || 0) + wob) * Math.PI / 180;
    const speed = (+o.flSpeed || 0) * 4, r = ((+o.flSize || 6) / 100) ** 2 * 0.5, amt = Math.max(0, +o.flAmount || 0) / 100 * (1 + 0.15 * Math.sin(2 * Math.PI * 1.3 * t));
    run('splat', s.vel.write, { A: s.vel.read }, { at: [sx, sy], val: [Math.cos(a) * speed, -Math.sin(a) * speed, 0], r, aspect: s.aspect }); s.vel.swap();
    let col;
    if (kind === 'fire') col = [amt * 1.4, amt * 0.9, 0];
    else if (kind === 'smoke') col = [amt * .8, 0, 0];
    else if (kind === 'ink') { const k = 0.5 + 0.5 * Math.sin(2 * Math.PI * 0.25 * t), A = hexRGB(o.fill), B = hexRGB(o.flInk2); col = A.map((v, i) => (v * k + B[i] * (1 - k)) * amt); }
    else { const hue = (t * 0.15) % 1, c = [0, 2, 4].map(off => 0.5 + 0.5 * Math.cos(2 * Math.PI * (hue + off / 6))); col = c.map(v => v * amt * 1.2); }
    run('splat', s.dye.write, { A: s.dye.read }, { at: [sx, sy], val: col, r: r * (kind === 'fire' ? .7 : 1), aspect: s.aspect }); s.dye.swap();
    // fire cools as it rises (the heat in red), leaving smoke (green) behind
    const rise = (+o.flRise || 0) * (kind === 'fire' ? 3 : kind === 'smoke' ? 1.5 : .4), wind = (+o.flWind || 0) * 3;
    if (rise || wind) { run('lift', s.vel.write, { V: s.vel.read, D: s.dye.read }, { rise, wind, dt: DT }); s.vel.swap(); }
    const k = (+o.flSwirl || 0) * 0.6; if (k) { run('curl', s.cu, { V: s.vel.read }, { tv }); run('vort', s.vel.write, { V: s.vel.read, C: s.cu }, { tv, k, dt: DT }); s.vel.swap(); }
    run('div', s.dv, { V: s.vel.read }, { tv });
    // pressure starts from nothing each step, so a step depends only on the flow and what it carries (which the
    // copies keep), and going back to a copy gives the same frames
    run('scale', s.pr.write, { A: s.pr.read }, { k: 0 }); s.pr.swap();
    for (let i = 0; i < 28; i++) { run('press', s.pr.write, { Pr: s.pr.read, Dv: s.dv }, { tv }); s.pr.swap(); }
    run('grad', s.vel.write, { Pr: s.pr.read, V: s.vel.read }, { tv }); s.vel.swap();
    run('advect', s.vel.write, { V: s.vel.read, A: s.vel.read }, { tv, dt: DT, fade: 0.2 }); s.vel.swap();
    const fade = (+o.flFade || 0) / 100 * (kind === 'fire' ? 2.6 : 0.9);
    run('advect', s.dye.write, { V: s.vel.read, A: s.dye.read }, { tv, dt: DT, fade }); s.dye.swap();
    if (kind === 'fire') { run('cool', s.dye.write, { A: s.dye.read }, { c: 1.4 * DT }); s.dye.swap(); }
  }
  // copies kept within about 160 MB of the graphics card's memory: when they would pass it, every other one goes
  // and they are kept twice as far apart from then on, so the whole length stays quick to go back through
  function snap(s) { const sn = { vel: target(s.sw, s.sh, 2), dye: target(s.dw, s.dh, 0) }; run('copy', sn.vel, { A: s.vel.read }); run('copy', sn.dye, { A: s.dye.read }); s.snaps.set(s.frame, sn);
    const most = Math.max(4, Math.floor(160e6 / (s.sw * s.sh * 4 + s.dw * s.dh * 8)));
    if (s.snaps.size > most) { for (const k of [...s.snaps.keys()]) if ((k / s.every) % 2 === 1) { const x = s.snaps.get(k); free(x.vel); free(x.dye); s.snaps.delete(k); } s.every *= 2; } }
  // the fluid at frame f: from where it is, or the latest copy before f, or the start
  function seek(L, s, f) {
    if (f < s.frame) { let best = -1; for (const k of s.snaps.keys()) if (k <= f && k > best) best = k;
      if (best >= 0) { const sn = s.snaps.get(best); run('copy', s.vel.read, { A: sn.vel }); run('copy', s.dye.read, { A: sn.dye }); s.frame = best; }
      else { const keep = s.sig; reset(s); s.sig = keep; } }
    let n = 0; while (s.frame < f && n < 6000) { step(L, s, s.frame * DT); s.frame++; n++; if (s.frame % s.every === 0 && !s.snaps.has(s.frame)) snap(s); }
  }
  function draw(c, L, o, t) {
    const w = Math.max(1, Math.abs(+o.w || 1)), h = Math.max(1, Math.abs(+o.h || 1));
    try { if (!setup()) throw new Error('Fluids need a graphics card'); } catch (e) {
      c.save(); c.fillStyle = '#8b93a1'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `${Math.max(12, Math.min(w, h) * .04)}px system-ui, sans-serif`; c.fillText(e.message || 'Fluids need a graphics card', 0, 0, w * .9); c.restore(); return; }
    // the fluids of layers that are gone are let go of
    for (const id of [...SIMS.keys()]) if (!S.layers.some(l => l.id === id)) drop(id);
    const s = simFor(L, o); seek(L, s, Math.max(0, Math.round(t * RATE)));
    if (glc.width !== s.dw || glc.height !== s.dh) { glc.width = s.dw; glc.height = s.dh; }
    const kind = { smoke: 0, fire: 1, ink: 2, magic: 3 }[o.flKind] ?? 0;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, s.dw, s.dh); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    run('show', null, { D: s.dye.read }, { kind, c1: hexRGB(o.fill) });
    const prev = c.globalCompositeOperation; if (kind === 3) c.globalCompositeOperation = 'lighter';
    c.drawImage(glc, -w / 2, -h / 2, w, h); c.globalCompositeOperation = prev;
  }
  (window.DRAW_TYPES || (window.DRAW_TYPES = {})).fluid = (c, L, o, t) => draw(c, L, o, t);
  // the layer it comes from: any other layer
  const PANEL = window.PANEL_HTML || (window.PANEL_HTML = {});
  const fromName = L => { const F = L.p.flFrom ? S.layers.find(l => String(l.id) === String(L.p.flFrom)) : null; return F ? F.name : 'Its own place'; };
  PANEL.flFrom = L => `<div class="row wide"><label>From</label><button class="selectbtn" data-flfrom="1"><span>${esc(fromName(L))}</span></button></div>`;
  (window.WIDE_PROPS || (window.WIDE_PROPS = new Set())).add('flKind');
  const SHOW = window.PROP_SHOW || (window.PROP_SHOW = {});
  SHOW.flX = SHOW.flY = (L, o) => !o.flFrom;
  SHOW.flInk2 = (L, o) => o.flKind === 'ink';
  document.getElementById('props')?.addEventListener('click', e => { const b = e.target.closest('[data-flfrom]'), L = cur(); if (!b || !L || L.type !== 'fluid') return;
    UI.menu(b, [{ value: '', label: 'Its own place (Source X and Y)' }, ...S.layers.filter(X => X !== L && X.type !== 'camera').map(X => ({ value: String(X.id), label: X.name }))], String(L.p.flFrom || ''), v => { L.p.flFrom = v; commit(); refresh(true); render(); }); });
  COMMANDS.push({ group: 'Add', label: 'Fluid (smoke, fire or ink that flows)', keys: [], run: () => { NEW_LAYER.fluid.w = S.w; NEW_LAYER.fluid.h = S.h; newLayer('fluid'); } });
  Object.assign(LIVE.ops, {
    fluid: a => {
      let L = a.layer != null ? (S.layers.find(l => l.id === +a.layer) || S.layers.find(l => l.name === a.layer)) : null;
      if (a.layer != null && !L) throw new Error(`No layer ${JSON.stringify(a.layer)}`);
      if (L && L.type !== 'fluid') throw new Error(`${L.name} is not a fluid layer`);
      if (a.kind != null && !KINDS.some(k => k[0] === a.kind)) throw new Error(`kind is ${KINDS.map(k => k[0]).join(', ')}`);
      let from = a.from;
      if (from != null && from !== '') { const F = S.layers.find(l => l.id === +from || l.name === from); if (!F) throw new Error(`No layer ${JSON.stringify(from)} for it to come from`); from = String(F.id); }
      if (!L) L = makeLayer('fluid', { ...NEW_LAYER.fluid, w: a.w ?? S.w, h: a.h ?? S.h, x: a.x ?? S.w / 2, y: a.y ?? S.h / 2 }, a.name || 'Fluid');
      const map = { kind: 'flKind', x_pct: 'flX', y_pct: 'flY', angle: 'flAngle', speed: 'flSpeed', size: 'flSize', amount: 'flAmount', rise: 'flRise', swirl: 'flSwirl', fade: 'flFade', wind: 'flWind', detail: 'flRes' };
      for (const [k, p] of Object.entries(map)) if (a[k] != null) { if (ANIM.includes(p)) setProp(L, p, +a[k]); else L.p[p] = a[k]; }
      if (from != null) L.p.flFrom = from; if (a.fill) L.p.fill = a.fill; if (a.fill2) L.p.flInk2 = a.fill2;
      commit(); refresh(true); render();
      return { ok: true, layer: L.id, message: `${L.name}: ${KINDS.find(k => k[0] === L.p.flKind)[1].toLowerCase()} flowing${setup() ? '' : ' (this computer has no graphics card for it, so it shows a note instead)'}` };
    },
  });
  return { KINDS, draw, drop, get sims() { return SIMS; } };
})();
