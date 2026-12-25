// Upright: a photo's perspective put straight, as when a building shot from the street leans back and its sides
// close in toward the top, or a poster shot from one side is narrower at its far edge. Vertical and Horizontal (in
// the Perspective group of a picture or clip) stretch one end of the picture until upright lines stand parallel;
// Auto measures the picture's own near-upright and near-level edges and picks both. The picture keeps filling its
// box (the edges that would come in are cut), and crop, straighten and healing work on the result. Agents use
// upright.
const Upright = (() => {
  Object.assign(DEFAULTS, { persV: 0, persH: 0 });
  Object.assign(LABEL, { persV: 'Vertical', persH: 'Horizontal' });
  for (const ty of ['image', 'video']) if (PROPS[ty] && !PROPS[ty].includes('persV')) PROPS[ty].push('persV', 'persH');
  if (!GROUPS.some(g => g[0] === 'Perspective')) GROUPS.splice(Math.max(0, GROUPS.findIndex(g => g[0] === 'Crop') + 1), 0, ['Perspective', ['persV', 'persH']]);
  const num = v => isFinite(+v) ? +v : 0, clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const on = o => Math.abs(num(o.persV)) > .05 || Math.abs(num(o.persH)) > .05;

  // where the picture's corners come from, as fractions of it: one end drawn in so that end is stretched out
  function quad(v, h) {
    const kv = clamp(num(v), -100, 100) / 100 * .45, kh = clamp(num(h), -100, 100) / 100 * .45;
    const top = Math.max(0, kv), bot = Math.max(0, -kv), lef = Math.max(0, kh), rig = Math.max(0, -kh);
    // TL, TR, BR, BL in 0..1 picture space (y down)
    return [[top / 2, lef / 2], [1 - top / 2, rig / 2], [1 - bot / 2, 1 - rig / 2], [bot / 2, 1 - lef / 2]];
  }
  // the 3 by 3 map taking the unit square's corners to the four given (rows, last entry 1)
  function homography(Q) {
    const P = [[0, 0], [1, 0], [1, 1], [0, 1]], A = [], b = [];
    for (let i = 0; i < 4; i++) { const [x, y] = P[i], [u, w] = Q[i];
      A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u); A.push([0, 0, 0, x, y, 1, -w * x, -w * y]); b.push(w); }
    // Gaussian elimination with pivoting
    for (let c = 0; c < 8; c++) { let p = c; for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
      [A[c], A[p]] = [A[p], A[c]]; [b[c], b[p]] = [b[p], b[c]];
      for (let r = 0; r < 8; r++) if (r !== c) { const f = A[r][c] / A[c][c]; for (let k = c; k < 8; k++) A[r][k] -= f * A[c][k]; b[r] -= f * b[c]; } }
    const h = b.map((v, i) => v / A[i][i]); return [h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1];
  }
  const apply = (H, x, y) => { const z = H[6] * x + H[7] * y + H[8]; return [(H[0] * x + H[1] * y + H[2]) / z, (H[3] * x + H[4] * y + H[5]) / z]; };

  // ----- drawing: on the graphics card, else on the processor -----
  const VS = `#version 300 es
in vec2 p; out vec2 uv; void main() { uv = p * .5 + .5; gl_Position = vec4(p, 0., 1.); }`;
  const FS = `#version 300 es
precision highp float; in vec2 uv; out vec4 col; uniform sampler2D src; uniform mat3 H;
void main() { vec2 o = vec2(uv.x, 1. - uv.y); vec3 s = H * vec3(o, 1.); s.xy /= s.z; col = texture(src, vec2(s.x, 1. - s.y)); }`;
  let gl = null, prog = null, tex = null, uH = null, failed = false;
  function setup() {
    if (gl || failed) return !!gl;
    try { const cv = document.createElement('canvas'); gl = cv.getContext('webgl2', { premultipliedAlpha: false, preserveDrawingBuffer: true }); if (!gl) throw 0;
      const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
      prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog); if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw 0;
      gl.useProgram(prog); const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      const at = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
      tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); uH = gl.getUniformLocation(prog, 'H'); return true;
    } catch { gl = null; failed = true; return false; }
  }
  function gpu(src, H, W, Hh, out) {
    if (!setup()) return null; const cv = gl.canvas; if (cv.width !== W || cv.height !== Hh) { cv.width = W; cv.height = Hh; } gl.viewport(0, 0, W, Hh);
    gl.bindTexture(gl.TEXTURE_2D, tex); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src); gl.generateMipmap(gl.TEXTURE_2D);
    // the map's rows go in as a column-major matrix
    gl.uniformMatrix3fv(uH, false, new Float32Array([H[0], H[3], H[6], H[1], H[4], H[7], H[2], H[5], H[8]])); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    const g = out.getContext('2d'); g.clearRect(0, 0, W, Hh); g.drawImage(cv, 0, 0); return out;
  }
  function cpu(src, H, W, Hh, out) {
    const sw = src.videoWidth || src.naturalWidth || src.width, shh = src.videoHeight || src.naturalHeight || src.height; if (!sw || !shh) return null;
    const k = Math.min(1, 1600 / Math.max(W, Hh)), w = Math.max(2, Math.round(W * k)), h = Math.max(2, Math.round(Hh * k));
    const sc = document.createElement('canvas'); sc.width = sw; sc.height = shh; const sg = sc.getContext('2d', { willReadFrequently: true }); sg.drawImage(src, 0, 0); const S0 = sg.getImageData(0, 0, sw, shh).data;
    const tmp = document.createElement('canvas'); tmp.width = w; tmp.height = h; const tg = tmp.getContext('2d'), D = tg.createImageData(w, h);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const [u, v] = apply(H, (i + .5) / w, (j + .5) / h), x = clamp(u * sw - .5, 0, sw - 1.001), y = clamp(v * shh - .5, 0, shh - 1.001), x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0, o = (j * w + i) * 4;
      for (let c = 0; c < 4; c++) { const a = S0[(y0 * sw + x0) * 4 + c], b = S0[(y0 * sw + x0 + 1) * 4 + c], cc = S0[((y0 + 1) * sw + x0) * 4 + c], d = S0[((y0 + 1) * sw + x0 + 1) * 4 + c];
        D.data[o + c] = (a * (1 - fx) + b * fx) * (1 - fy) + (cc * (1 - fx) + d * fx) * fy; }
    }
    tg.putImageData(D, 0, 0); out.getContext('2d').clearRect(0, 0, W, Hh); out.getContext('2d').drawImage(tmp, 0, 0, W, Hh); return out;
  }
  // the picture made upright, at its own size (no more than 4096 across); a still keeps its result until a setting changes
  const KEEP = new Map();
  function frame(L, o, img) {
    if (!on(o) || !img || (L.type !== 'image' && L.type !== 'video')) return null;
    const sw = img.videoWidth || img.naturalWidth || img.width, shh = img.videoHeight || img.naturalHeight || img.height; if (!sw || !shh) return null;
    const k = Math.min(1, 4096 / Math.max(sw, shh)), W = Math.round(sw * k), Hh = Math.round(shh * k), H = homography(quad(o.persV, o.persH));
    const still = L.type === 'image', key = still ? JSON.stringify([L.p.asset, o.persV, o.persH, W, Hh, img.src?.length]) : null;
    const was = KEEP.get(L.id); if (still && was?.key === key) return was.cv;
    const out = (!still && was?.cv) || document.createElement('canvas'); if (out.width !== W || out.height !== Hh) { out.width = W; out.height = Hh; }
    let r = null; try { r = (window.__uprightCpu ? null : gpu(img, H, W, Hh, out)) || cpu(img, H, W, Hh, out); } catch { r = cpu(img, H, W, Hh, out); }
    KEEP.set(L.id, { key, cv: out }); return r;
  }
  (window.FRAME_FIXES ||= []).push(frame);

  // ----- Auto: the picture's edges, and the settings that stand its upright edges straight and its level ones level -----
  function edges(img) {
    const sw = img.videoWidth || img.naturalWidth || img.width, shh = img.videoHeight || img.naturalHeight || img.height, k = Math.min(1, 640 / Math.max(sw, shh));
    const w = Math.max(16, Math.round(sw * k)), h = Math.max(16, Math.round(shh * k)), c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, w, h); const d = g.getImageData(0, 0, w, h).data, Y = new Float32Array(w * h);
    for (let i = 0; i < Y.length; i++) Y[i] = d[i * 4] * .299 + d[i * 4 + 1] * .587 + d[i * 4 + 2] * .114;
    // gradients, then their products summed over a small square round each pixel (the structure tensor): the edge's
    // direction from those is steady along a line, where one pixel's own gradient wavers with the steps of its pixels
    const GX = new Float32Array(w * h), GY = new Float32Array(w * h);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x;
      GX[i] = (Y[i - w + 1] + 2 * Y[i + 1] + Y[i + w + 1]) - (Y[i - w - 1] + 2 * Y[i - 1] + Y[i + w - 1]); GY[i] = (Y[i + w - 1] + 2 * Y[i + w] + Y[i + w + 1]) - (Y[i - w - 1] + 2 * Y[i - w] + Y[i - w + 1]); }
    const integ = f => { const I = new Float64Array((w + 1) * (h + 1)); for (let y = 0; y < h; y++) { let r = 0; for (let x = 0; x < w; x++) { r += f(y * w + x); I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + r; } } return I; };
    const Ixx = integ(i => GX[i] * GX[i]), Iyy = integ(i => GY[i] * GY[i]), Ixy = integ(i => GX[i] * GY[i]), R = 3;
    const box = (I, x, y) => I[(y + R + 1) * (w + 1) + x + R + 1] - I[(y - R) * (w + 1) + x + R + 1] - I[(y + R + 1) * (w + 1) + x - R] + I[(y - R) * (w + 1) + x - R];
    const pts = [];
    for (let y = R + 1; y < h - R - 1; y++) for (let x = R + 1; x < w - R - 1; x++) {
      const i = y * w + x, m = Math.hypot(GX[i], GY[i]); if (m < 60) continue;
      const a = box(Ixx, x, y), b = box(Iyy, x, y), c = box(Ixy, x, y), tr = a + b; if (!(tr > 0)) continue;
      // line-like only: one direction holds most of the change round here (corners and texture are left out)
      if (Math.hypot(a - b, 2 * c) / tr < .85) continue;
      const phi = .5 * Math.atan2(2 * c, a - b);
      // the edge runs across the gradient
      pts.push([x / w, y / h, -Math.sin(phi), Math.cos(phi), m]);
    }
    pts.sort((a, b) => b[4] - a[4]); return { pts: pts.slice(0, 6000), w, h };
  }
  // how far from upright (or level) a picture's near-upright (near-level) edges stand, weighted by strength and counted
  // so that edges well off (a window's corner, a slanted roof) weigh little: the most edges standing exactly upright wins
  function score(E, which) {
    let s = 0, n = 0;
    for (const [, , dx, dy, m] of E.pts) { const off = which === 'v' ? dx : dy; if (Math.abs(off) >= .342) continue; const q = off * off; s += m * q / (q + .0025); n += m; }
    return n ? s / n : 0;
  }
  // each try is the picture itself made upright, small, and its edges read again: what it looks like is what counts
  function auto(img) {
    const sw = img.videoWidth || img.naturalWidth || img.width, shh = img.videoHeight || img.naturalHeight || img.height, k = Math.min(1, 480 / Math.max(sw, shh));
    const small = document.createElement('canvas'); small.width = Math.max(16, Math.round(sw * k)); small.height = Math.max(16, Math.round(shh * k)); small.getContext('2d').drawImage(img, 0, 0, small.width, small.height);
    const E0 = edges(small); if (E0.pts.length < 50) throw new Error('This picture has too few straight edges to stand upright');
    const out = document.createElement('canvas'); out.width = small.width; out.height = small.height; const memo = new Map();
    const look = (v, h) => { const key = v.toFixed(1) + ',' + h.toFixed(1); if (memo.has(key)) return memo.get(key); const H = homography(quad(v, h));
      try { (window.__uprightCpu ? null : gpu(small, H, out.width, out.height, out)) || cpu(small, H, out.width, out.height, out); } catch { cpu(small, H, out.width, out.height, out); }
      const E = edges(out), r = { v: score(E, 'v'), h: score(E, 'h') }; memo.set(key, r); return r; };
    const best = (f, lo, hi, st) => { let b = 0, bs = Infinity; for (let x = Math.max(-100, lo); x <= Math.min(100, hi) + 1e-9; x += st) { const s = f(x); if (s < bs - 1e-12) { bs = s; b = x; } } return b; };
    let bv = 0, bh = 0;
    for (let pass = 0; pass < 2; pass++) {
      bv = best(v => look(v, bh).v, -100, 100, 10); bv = best(v => look(v, bh).v, bv - 10, bv + 10, 2); bv = best(v => look(v, bh).v, bv - 2, bv + 2, .5);
      bh = best(h => look(bv, h).h, -100, 100, 10); bh = best(h => look(bv, h).h, bh - 10, bh + 10, 2); bh = best(h => look(bv, h).h, bh - 2, bh + 2, .5);
    }
    // a setting that hardly helps is left at none, so a picture that is already straight stays as it was
    const z = look(0, 0), r = look(bv, bh); if (z.v - r.v < .01 && z.h - r.h < .01) { bv = 0; bh = 0; }
    return { v: Math.round(bv * 10) / 10, h: Math.round(bh * 10) / 10, edges: E0.pts.length, off_upright_before: Math.round(z.v * 1000) / 1000, off_upright_after: Math.round(look(bv, bh).v * 1000) / 1000, tries: memo.size };
  }
  const srcOf = L => L.type === 'image' ? imageFor(L.p.asset) : L.type === 'video' ? videoFrame(L, time) : null;
  function runAuto(L, only) {
    const img = srcOf(L); if (!img) throw new Error(`${L.name} has not loaded yet`);
    const r = auto(img); if (only !== 'h') setProp(L, 'persV', r.v); if (only !== 'v') setProp(L, 'persH', r.h); commit(); refresh(); return r;
  }
  (window.LAYER_MENU ||= []).push(L => L.type === 'image' || L.type === 'video' ? [{ label: 'Stand it upright (perspective)', act: () => { try { const r = runAuto(L); status(`${L.name}: Vertical ${r.v}, Horizontal ${r.h}`); } catch (e) { status(e.message); } } }] : []);
  COMMANDS.push({ group: 'Colour', label: 'Stand the picture upright (auto perspective)', keys: [], run: () => { const L = cur(); if (!L || (L.type !== 'image' && L.type !== 'video')) return status('Select a picture or clip first'); try { const r = runAuto(L); status(`${L.name}: Vertical ${r.v}, Horizontal ${r.h}`); } catch (e) { status(e.message); } } });

  LIVE.ops.upright = a => {
    const L = S.layers.find(l => l.id === +a.layer) || S.layers.find(l => l.name === a.layer); if (!L) throw new Error(`No layer ${JSON.stringify(a.layer)}`);
    if (L.type !== 'image' && L.type !== 'video') throw new Error(`${L.name} is not a picture or clip`);
    for (const k of ['vertical', 'horizontal']) if (a[k] != null && !(+a[k] >= -100 && +a[k] <= 100)) throw new Error(`${k} is -100 to 100`);
    if (a.vertical == null && a.horizontal == null) { const r = runAuto(L, a.only); return { ok: true, message: `${L.name} stood upright: Vertical ${r.v}, Horizontal ${r.h}`, ...r }; }
    if (a.vertical != null) setProp(L, 'persV', +a.vertical); if (a.horizontal != null) setProp(L, 'persH', +a.horizontal); commit(); refresh();
    return { ok: true, message: `${L.name}: Vertical ${L.p.persV}, Horizontal ${L.p.persH}` };
  };
  // a picture drawn through a map from the output's unit square to the picture's (on the graphics card, else not)
  function warp(src, H, W, Hh, out) { try { return (window.__uprightCpu ? null : gpu(src, H, W, Hh, out)) || cpu(src, H, W, Hh, out); } catch { return cpu(src, H, W, Hh, out); } }
  return { frame, quad, homography, apply, auto, on, edges, score, warp };
})();
