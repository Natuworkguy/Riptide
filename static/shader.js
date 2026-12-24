// Shader layers: a layer drawn by a fragment shader you write in GLSL, the way creative coders, VJs and motion
// designers make generative patterns, glitches and their own effects. Add Shader (the palette) and edit its Code in
// the panel, written in the common mainImage form: mainImage(out vec4 fragColor, in vec2 fragCoord), with iResolution (its size in
// pixels), iTime (seconds into the layer), iFrame, and Knob 1 to 4 as u1 to u4, numbers you can key, link to a MIDI
// knob or make follow the music. Takes what is under on: iChannel0 is the picture under the layer's box, so the code
// can be an effect (invert it, ripple it, sort its colours). Ctrl or Cmd Enter (or leaving the box) runs it; a mistake
// shows under the code with its line, and the last code that worked keeps drawing. It runs on the graphics card, the
// same each time a moment plays, so it exports as it shows. Agents use shader_layer.
const Shader = (() => {
  const KNOBS = ['u1', 'u2', 'u3', 'u4'], KEYS = ['shCode', 'shUnder', ...KNOBS];
  const START = `// fragCoord: the pixel; iResolution: the size; iTime: seconds; u1 to u4: Knob 1 to 4
void mainImage(out vec4 fragColor, in vec2 fragCoord) {
  vec2 uv = (fragCoord - 0.5 * iResolution.xy) / iResolution.y;
  float t = iTime * (0.3 + u1);
  float r = length(uv), a = atan(uv.y, uv.x);
  vec3 col = 0.5 + 0.5 * cos(t + vec3(0.0, 2.0, 4.0) + r * (4.0 + 12.0 * u2) - a * floor(1.0 + 6.0 * u3));
  col *= smoothstep(1.2, 0.2 + u4, r);
  fragColor = vec4(col, 1.0);
}`;
  Object.assign(DEFAULTS, { shCode: START, shUnder: false, u1: .5, u2: .5, u3: .5, u4: .5 });
  Object.assign(LABEL, { shCode: 'Code', shUnder: 'Takes what is under', u1: 'Knob 1', u2: 'Knob 2', u3: 'Knob 3', u4: 'Knob 4' });
  PROPS.shader = [...FLAT, 'w', 'h', ...KEYS, ...PHYS];
  GROUPS.splice(1, 0, ['Shader', KEYS]);
  ANIM.push(...KNOBS);
  (window.FLAGS || (window.FLAGS = new Set())).add('shUnder');
  NEW_LAYER.shader = { w: 1920, h: 1080, name: 'Shader' };
  FRAMED_TYPES.add('shader');
  ICON.shader = ic('<path d="M5 4.5L2.5 8 5 11.5M11 4.5L13.5 8 11 11.5M9.2 3.5l-2.4 9"/>');
  // ----- the graphics card: one canvas, a program for each piece of code -----
  let gl = null, glc = null, quad = null, tex = null, under = null;
  const programs = new Map(), errors = new Map();      // code -> program; code -> its error, for the panel
  function setup() {
    if (gl !== null) return !!gl;
    glc = document.createElement('canvas'); gl = glc.getContext('webgl2', { premultipliedAlpha: false, preserveDrawingBuffer: true }) || false;
    if (!gl) return false;
    quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    under = document.createElement('canvas'); return true;
  }
  const HEAD = `#version 300 es
precision highp float;
uniform vec3 iResolution; uniform float iTime; uniform int iFrame; uniform sampler2D iChannel0; uniform float u1, u2, u3, u4;
out vec4 riptideOut;
`, HEAD_LINES = HEAD.split('\n').length - 1;
  const VERT = `#version 300 es
in vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }`;
  // a program for CODE, or the error it gives, its line numbers counted in the code as written
  function program(code) {
    if (programs.has(code)) return programs.get(code); if (errors.has(code)) return null;
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const v = sh(gl.VERTEX_SHADER, VERT), f = sh(gl.FRAGMENT_SHADER, HEAD + code + '\nvoid main() { vec4 c = vec4(0.0); mainImage(c, gl_FragCoord.xy); riptideOut = c; }\n');
    if (!gl.getShaderParameter(f, gl.COMPILE_STATUS)) {
      const log = (gl.getShaderInfoLog(f) || 'It did not compile').replace(/ERROR: \d+:(\d+):/g, (m, n) => `Line ${Math.max(1, +n - HEAD_LINES)}:`).trim();
      errors.set(code, log); if (errors.size > 40) errors.delete(errors.keys().next().value); return null; }
    const P = gl.createProgram(); gl.attachShader(P, v); gl.attachShader(P, f); gl.bindAttribLocation(P, 0, 'p'); gl.linkProgram(P);
    if (!gl.getProgramParameter(P, gl.LINK_STATUS)) { errors.set(code, gl.getProgramInfoLog(P) || 'It did not link'); return null; }
    const U = {}; for (const n of ['iResolution', 'iTime', 'iFrame', 'iChannel0', ...KNOBS]) U[n] = gl.getUniformLocation(P, n);
    const out = { P, U }; programs.set(code, out); if (programs.size > 24) { const k = programs.keys().next().value; gl.deleteProgram(programs.get(k).P); programs.delete(k); }
    return out;
  }
  const lastGood = new Map();             // layer id -> the code that last worked on it
  // ----- what is under: the frame being drawn, as it stands when this layer's turn comes -----
  const frames = [];
  const drawn = renderScene;
  // eslint-disable-next-line no-global-assign
  renderScene = function (c, ...rest) { frames.push(c); try { return drawn.call(this, c, ...rest); } finally { frames.pop(); } };
  // ----- drawing, centred on 0,0 at the layer's own size -----
  function draw(c, L, o, t) {
    const w = Math.max(1, +o.w || 1), h = Math.max(1, +o.h || 1), M = c.getTransform(), k = Math.hypot(M.a, M.b) || 1;
    const fail = msg => { c.save(); c.fillStyle = '#16181c'; c.fillRect(-w / 2, -h / 2, w, h); c.fillStyle = '#8b93a1'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.font = `${Math.max(12, Math.min(w, h) * .05)}px system-ui, sans-serif`; c.fillText(msg, 0, 0, w * .9); c.restore(); };
    if (!setup()) return fail('Shaders need a graphics card');
    let code = String(o.shCode ?? START), pr = program(code);
    if (!pr) { const good = lastGood.get(L.id); pr = good ? program(good) : null; if (!pr) return fail('The shader has a mistake: see its Code'); } else lastGood.set(L.id, code);
    const pw = Math.max(1, Math.min(2048, Math.round(w * k))), ph = Math.max(1, Math.min(2048, Math.round(h * k)));
    if (glc.width !== pw || glc.height !== ph) { glc.width = pw; glc.height = ph; }
    gl.viewport(0, 0, pw, ph); gl.useProgram(pr.P);
    gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.uniform3f(pr.U.iResolution, pw, ph, 1); gl.uniform1f(pr.U.iTime, Math.max(0, t)); gl.uniform1i(pr.U.iFrame, Math.round(Math.max(0, t) * (S.fps || 30)));
    KNOBS.forEach(n => gl.uniform1f(pr.U[n], Number.isFinite(+o[n]) ? +o[n] : .5));
    // what is under the layer's box, read from the frame, as its first channel
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(pr.U.iChannel0, 0);
    const F = frames[frames.length - 1];
    if (o.shUnder && F) {
      const pts = [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]].map(([x, y]) => [M.a * x + M.c * y + M.e, M.b * x + M.d * y + M.f]);
      const x0 = Math.min(...pts.map(p => p[0])), y0 = Math.min(...pts.map(p => p[1])), x1 = Math.max(...pts.map(p => p[0])), y1 = Math.max(...pts.map(p => p[1]));
      under.width = pw; under.height = ph; const ug = under.getContext('2d'); ug.clearRect(0, 0, pw, ph);
      if (x1 > x0 && y1 > y0) ug.drawImage(F.canvas, x0, y0, x1 - x0, y1 - y0, 0, 0, pw, ph);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, under); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    } else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 0]));
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    c.drawImage(glc, -w / 2, -h / 2, w, h);
  }
  (window.DRAW_TYPES || (window.DRAW_TYPES = {})).shader = (c, L, o, t) => draw(c, L, o, t);
  // ----- the code in the panel: a box to write in, run with Ctrl or Cmd Enter or on leaving it -----
  const PANEL = window.PANEL_HTML || (window.PANEL_HTML = {});
  const errOf = L => { const code = String(L.p.shCode ?? START); if (!setup()) return 'Shaders need a graphics card'; program(code); return errors.get(code) || ''; };
  PANEL.shCode = L => { const err = errOf(L);
    return `<div class="shcode" data-shcode><textarea class="mono" rows="14" spellcheck="false" data-shtext>${esc(L.p.shCode ?? START)}</textarea>
      ${err ? `<pre class="sherr">${esc(err)}</pre>` : ''}<div class="btnrow"><button class="tb small" data-shrun title="Ctrl or Cmd Enter">Run the code</button><button class="tb small" data-shreset title="Start again from the example">Start again</button></div>
      <p class="note">Write mainImage(out vec4 fragColor, in vec2 fragCoord), the form most shader examples use, with iResolution, iTime, iFrame, iChannel0 (what is under, with Takes what is under on) and u1 to u4 for Knob 1 to 4.</p></div>`; };
  document.head.append(Object.assign(document.createElement('style'), { textContent: '.shcode{display:flex;flex-direction:column;gap:8px;grid-column:1/-1}.shcode textarea{width:100%;min-height:220px;font:12px/1.45 ui-monospace,Menlo,monospace;tab-size:2;resize:vertical;white-space:pre;overflow-wrap:normal;overflow-x:auto}.shcode .sherr{margin:0;padding:8px 10px;border-radius:6px;background:rgba(232,85,61,.14);color:#ff8a75;font:11px/1.4 ui-monospace,Menlo,monospace;white-space:pre-wrap}.shcode .btnrow{justify-content:flex-start}.shcode .btnrow .tb{flex:none;padding:0 12px}' }));
  const props = document.getElementById('props');
  function run(L, code) { if (code === L.p.shCode) return; setProp(L, 'shCode', code); commit(); refresh(); const e = errOf(L); status(e ? `${L.name}: ${e.split('\n')[0]}` : `${L.name}: the shader runs`); }
  props.addEventListener('keydown', e => { const ta = e.target.closest?.('[data-shtext]'), L = cur(); if (!ta || !L) return;
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); run(L, ta.value); }
    else if (e.key === 'Tab') { e.preventDefault(); const s = ta.selectionStart; ta.setRangeText('  ', s, ta.selectionEnd, 'end'); }
    e.stopPropagation(); }, true);
  props.addEventListener('change', e => { const ta = e.target.closest?.('[data-shtext]'), L = cur(); if (ta && L) { e.stopPropagation(); run(L, ta.value); } }, true);
  props.addEventListener('click', e => { const L = cur(); if (!L) return;
    if (e.target.closest('[data-shrun]')) { const ta = props.querySelector('[data-shtext]'); if (ta) run(L, ta.value); }
    if (e.target.closest('[data-shreset]')) run(L, START); });
  COMMANDS.push({ group: 'Add', label: 'Shader (a layer drawn by GLSL code you write)', keys: [], run: () => { NEW_LAYER.shader.w = S.w; NEW_LAYER.shader.h = S.h; newLayer('shader'); } });
  Object.assign(LIVE.ops, {
    // LAYER: a shader layer (made if left out); CODE: its mainImage; UNDER: iChannel0 is what is under it; KNOBS: up to
    // four numbers for u1 to u4
    shader_layer: a => {
      let L = a.layer != null ? (S.layers.find(l => l.id === +a.layer) || S.layers.find(l => l.name === a.layer)) : null;
      if (a.layer != null && !L) throw new Error(`No layer ${JSON.stringify(a.layer)}`);
      if (L && L.type !== 'shader') throw new Error(`${L.name} is not a shader layer`);
      if (a.knobs != null && !(Array.isArray(a.knobs) && a.knobs.length <= 4 && a.knobs.every(v => Number.isFinite(+v)))) throw new Error('knobs is up to four numbers, for u1 to u4');
      if (a.code != null && typeof a.code !== 'string') throw new Error('code is the shader as text');
      if (!L) L = makeLayer('shader', { ...NEW_LAYER.shader, w: S.w, h: S.h, x: S.w / 2, y: S.h / 2 }, a.name || 'Shader');
      if (a.code != null) L.p.shCode = a.code; if (a.under != null) L.p.shUnder = !!a.under; (a.knobs || []).forEach((v, i) => setProp(L, KNOBS[i], +v));
      commit(); refresh(); const err = errOf(L);
      if (err) return { ok: false, message: `${L.name}: the code has a mistake, and the last code that worked keeps drawing`, error: err, layer: L.id };
      return { ok: true, message: `${L.name}: the shader runs`, layer: L.id };
    },
  });
  return { draw, START, errOf };
})();
