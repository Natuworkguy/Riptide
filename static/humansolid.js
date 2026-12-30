// ---------- made people as plain meshes ----------
// The fast preview draws a made person's skin, eyes, cloth and hair with shaders of its own, which the path tracer,
// the native renderer and a glTF file know nothing about. For those, each person stands in as ordinary meshes, posed
// as they are at that moment: skin with its colour and roughness as pictures, eyes painted, hair as ribbons.
if (typeof Human !== 'undefined' && Human) (() => {
  const T = window.RiptideThree, { clamp, mix } = Human, CM = Human.CM;
  const v = new T.Vector3(), n = new T.Vector3(), m = new T.Matrix4(), d_ = new T.Vector3(), acc = new T.Vector3(), nacc = new T.Vector3();
  // a hem or a cuff that was taken up is cut there, so the cloth ends in a clean line
  function trimmed(mesh, idx, lists, used) {
    const cut = mesh.material.userData.cloth?.trim?.value, R = mesh.geometry.attributes.rest; if (!cut || !(cut.x > 0 || cut.y < 900)) return;
    const left = new Float32Array(used.size), at = new Map(), out = []; for (const [i, k] of used) left[k] = Human.wear.left(R.getX(i), R.getY(i), R.getZ(i), cut);
    const between = (a, b) => { if (a > b) [a, b] = [b, a]; const key = a * 1048576 + b; let k = at.get(key); if (k == null) { k = lists[0][0].length / 3; at.set(key, k); const f = left[a] / (left[a] - left[b]); for (const [L, n] of lists) if (L.length) for (let c = 0; c < n; c++) L.push(L[a * n + c] * (1 - f) + L[b * n + c] * f); } return k; };
    for (let i = 0; i < idx.length; i += 3) { const p = []; for (let e = 0; e < 3; e++) { const a = idx[i + e], b = idx[i + (e + 1) % 3]; if (left[a] >= 0) p.push(a); if (left[a] >= 0 !== left[b] >= 0) p.push(between(a, b)); } for (let e = 2; e < p.length; e++) out.push(p[0], p[e - 1], p[e]); }
    idx.length = 0; for (const k of out) idx.push(k);
  }
  // a skinned mesh as it stands: its points moved by its bones, in the world
  function posed(mesh) {
    const g = mesh.geometry, P = g.attributes.position, N = g.attributes.normal, I = g.attributes.skinIndex, W = g.attributes.skinWeight, used = new Map(), idx = [], pos = [], nor = [], uv = [], col = [], src = g.index.array, sk = mesh.skeleton, U = g.attributes.uv, C = g.attributes.color, info = g.attributes.clothInfo;
    sk.update(); const B = sk.boneMatrices;
    for (const i of src) { let k = used.get(i); if (k == null) { k = used.size; used.set(i, k); acc.set(0, 0, 0); nacc.set(0, 0, 0); v.fromBufferAttribute(P, i); n.fromBufferAttribute(N, i); if (g.morphTargetsRelative) g.morphAttributes.position?.forEach((D, k) => { const f = mesh.morphTargetInfluences?.[k]; if (f) { v.addScaledVector(d_.fromBufferAttribute(D, i), f); n.addScaledVector(d_.fromBufferAttribute(g.morphAttributes.normal[k], i), f); } });
      for (let a = 0; a < 4; a++) { const w = W.getComponent(i, a); if (!w) continue; m.fromArray(B, I.getComponent(i, a) * 16); const e = m.elements; acc.x += (e[0] * v.x + e[4] * v.y + e[8] * v.z + e[12]) * w; acc.y += (e[1] * v.x + e[5] * v.y + e[9] * v.z + e[13]) * w; acc.z += (e[2] * v.x + e[6] * v.y + e[10] * v.z + e[14]) * w; nacc.x += (e[0] * n.x + e[4] * n.y + e[8] * n.z) * w; nacc.y += (e[1] * n.x + e[5] * n.y + e[9] * n.z) * w; nacc.z += (e[2] * n.x + e[6] * n.y + e[10] * n.z) * w; }
      nacc.normalize(); pos.push(acc.x, acc.y, acc.z); nor.push(nacc.x, nacc.y, nacc.z); if (U) uv.push(U.getX(i), U.getY(i)); if (C) col.push(C.getX(i), C.getY(i), C.getZ(i)); else if (info) { const o = .45 + .55 * info.getY(i); col.push(o, o, o); } } idx.push(k); }
    trimmed(mesh, idx, [[pos, 3], [nor, 3], [uv, 2], [col, 3]], used);
    const o = new T.BufferGeometry(); o.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); o.setAttribute('normal', new T.Float32BufferAttribute(nor, 3)); if (uv.length) o.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); if (col.length) o.setAttribute('color', new T.Float32BufferAttribute(col, 3)); o.setIndex(idx); return o;
  }
  // a drawn texture read back as pictures
  function pictures(pack, part) {
    const p = pack[part]; if (p.flat) return p.flat; const R = World.renderer, W = p.color.width, px = new Uint8Array(W * W * 4), scene = new T.Scene(), cam = new T.Camera(), was = R.getRenderTarget(), tm = R.toneMapping; R.toneMapping = T.NoToneMapping;
    const pass = (frag, u, space) => { const t = new T.WebGLRenderTarget(W, W, { depthBuffer: false }), q = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({ uniforms: u, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: 'varying vec2 u;uniform sampler2D a;' + frag, depthTest: false, blending: T.NoBlending, toneMapped: false })); q.frustumCulled = false; scene.add(q); R.setRenderTarget(t); R.render(scene, cam); R.readRenderTargetPixels(t, 0, 0, W, W, px); scene.remove(q); t.dispose(); q.material.dispose();
      const c = document.createElement('canvas'); c.width = c.height = W; const x = c.getContext('2d'), im = x.createImageData(W, W); for (let y = 0; y < W; y++) im.data.set(px.subarray((W - 1 - y) * W * 4, (W - y) * W * 4), y * W * 4); x.putImageData(im, 0, 0); const tex = new T.CanvasTexture(c); tex.colorSpace = space; tex.anisotropy = 4; return tex; };
    const map = pass('void main(){vec3 c=texture2D(a,u).rgb;gl_FragColor=vec4(mix(c*12.92,1.055*pow(max(c,vec3(0.)),vec3(1./2.4))-.055,step(.0031308,c)),1.);}', { a: { value: p.color.texture } }, T.SRGBColorSpace);
    const rough = pass('void main(){float r=texture2D(a,u).a;gl_FragColor=vec4(0.,r,0.,1.);}', { a: { value: p.color.texture } }, T.NoColorSpace);
    R.setRenderTarget(was); R.toneMapping = tm; return p.flat = { map, rough };
  }
  // hair as ribbons lying on the head: the same strands as the shader draws, fewer and a little wider
  const fr = x => x - Math.floor(x), hh = x => fr(Math.sin(x * 12.9898) * 43758.5453), sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  function ribbons(mesh, most) {
    const U = mesh.material.userData.hair, L = U.hairList.value.image.data, G = U.guides.value.image, n_ = U.hairN.value, cols = G.width / n_, many = U.hairMany.value, take = Math.min(many, most), seg = Math.min(mesh.geometry.userData.seg || 8, 14), own = mesh.material.defines.HAIR_OWN, wave = U.hairWave.value, set = U.hairSet.value, wide = U.hairWide.value * Math.sqrt(many / take) * 1.25, mv = U.hairMove.value?.image.data, chest = U.hairChest.value;
    const at = (g, u, o) => { const x = u * (n_ - 1), i = Math.min(Math.floor(x), n_ - 2), f = x - i, r = ((g % 4096) * G.width + Math.floor(g / 4096) * n_ + i) * 4, d = G.data; for (let a = 0; a < 4; a++) o[a] = d[r + a] * (1 - f) + d[r + 4 + a] * f; return o; };
    const A = [0, 0, 0, 0], B = [0, 0, 0, 0], C = [0, 0, 0, 0], E = [0, 0, 0, 0], F = [0, 0, 0, 0], t = new T.Vector3(), b = new T.Vector3(), q = new T.Vector3(), out = new T.Vector3(), nx = new T.Vector3();
    const point = (s, u) => { const o = s * 12, g0 = L[o], r = L[o + 6], r2 = L[o + 7]; if (own) { at(g0, u, A); out.set(A[0], A[1], A[2]); if (mv) { const k = s * 8; out.x += mix(mv[k], mv[k + 4], u); out.y += mix(mv[k + 1], mv[k + 5], u); out.z += mix(mv[k + 2], mv[k + 6], u); } return out; }
      const cut = L[o + 3], X = u * cut, lk = set.x * sm(0, .5, X), w1 = L[o + 4] * (1 - lk * .85), w2 = L[o + 5] * (1 - lk * .85), w0 = 1 - w1 - w2; at(g0, X, A); at(L[o + 1], X, B); at(L[o + 2], X, C); at(g0, Math.min(1, X + .03), E); at(g0, Math.max(0, X - .03), F);
      out.set(A[0] * w0 + B[0] * w1 + C[0] * w2, A[1] * w0 + B[1] * w1 + C[1] * w2, A[2] * w0 + B[2] * w1 + C[2] * w2); const arc = A[3] * w0 + B[3] * w1 + C[3] * w2; t.set(E[0] - F[0], E[1] - F[1], E[2] - F[2]).normalize(); b.crossVectors(t, q.copy(out).normalize()).normalize(); q.crossVectors(b, t);
      const h = mix(1, .34, lk); out.x += L[o + 8] * h; out.y += L[o + 9] * h; out.z += L[o + 10] * h; const ph = hh(g0 + .5) * 6.283 + (r - .5) * mix(2.6, .55, set.x), on = sm(wave.z, wave.z + .28, X) * Math.min(1, arc / 1.2), am = wave.x * on * (.75 + .5 * hh(g0 + 7.3)), s_ = arc * wave.y * 6.2832 * (.85 + .3 * hh(g0 + 3.1)) + ph; out.addScaledVector(q, am * Math.cos(s_)).addScaledVector(b, am * Math.sin(s_) * wave.w);
      const k = set.y * ((r2 > .955 ? 2.2 : 0) + 1) * sm(0, 1, X) * Math.min(1, arc * .5); out.addScaledVector(b, k * (Math.sin(arc * .55 + r * 40) + .5 * Math.sin(arc * 1.7 + r2 * 70))).addScaledVector(q, k * (Math.cos(arc * .47 + r2 * 55) + .4 * Math.sin(arc * 2.1 + r * 90) + .35));
      const w = sm(-4, -20, out.y) * sm(4, 16, arc); if (w > 0) { q.copy(out).applyMatrix4(chest); out.lerp(q, w); } return out; };
    const pos = new Float32Array(take * (seg + 1) * 6), nor = new Float32Array(pos.length), col = new Float32Array(pos.length), idx = new Uint32Array(take * seg * 6), row = Array.from({ length: seg + 1 }, () => new T.Vector3()); let ii = 0;
    for (let j = 0; j < take; j++) { const s = Math.floor(j * many / take), r = L[s * 12 + 6], dyed = !own && L[s * 12 + 11] > .5, base = dyed ? U.hairAccent.value : U.hairColor.value, tipC = dyed ? base : U.hairTip.value, rootC = dyed ? base : U.hairRoot.value, shade = .74 + .52 * r; for (let i = 0; i <= seg; i++) row[i].copy(point(s, i / seg));
      for (let i = 0; i <= seg; i++) { t.copy(row[Math.min(seg, i + 1)]).sub(row[Math.max(0, i - 1)]).normalize(); nx.copy(row[i]).multiply(q.set(1, .55, 1)).normalize(); b.crossVectors(t, nx).normalize(); nx.crossVectors(b, t); b.applyAxisAngle(t, (r - .5) * 1.6); const u = i / seg, w = wide * (1 - .75 * sm(1 - set.z, 1, u)), o = (j * (seg + 1) + i) * 6; for (const k of [0, 1]) { const g = k ? 1 : -1, z = o + k * 3; pos[z] = row[i].x + b.x * w * g; pos[z + 1] = row[i].y + b.y * w * g; pos[z + 2] = row[i].z + b.z * w * g; nor[z] = nx.x; nor[z + 1] = nx.y; nor[z + 2] = nx.z; const c0 = sm(0, .12, u), c1 = sm(.45, 1, u) * .8; col[z] = mix(mix(rootC.r, base.r, c0), tipC.r, c1) * shade; col[z + 1] = mix(mix(rootC.g, base.g, c0), tipC.g, c1) * shade; col[z + 2] = mix(mix(rootC.b, base.b, c0), tipC.b, c1) * shade; }
        if (i < seg) { const a = (j * (seg + 1) + i) * 2; idx[ii++] = a; idx[ii++] = a + 1; idx[ii++] = a + 2; idx[ii++] = a + 1; idx[ii++] = a + 3; idx[ii++] = a + 2; } } }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('normal', new T.BufferAttribute(nor, 3)); g.setAttribute('color', new T.BufferAttribute(col, 3)); g.setIndex(new T.BufferAttribute(idx, 1)); return g;
  }
  // an eye's look as a picture of it from the front
  function eyePicture(U) {
    const n_ = 512, c = document.createElement('canvas'); c.width = c.height = n_; const x = c.getContext('2d'), im = x.createImageData(n_, n_), I = U.irisMap.value.image, a = U.inner.value, b = U.outer.value, ir = U.eyeSet.value.x, pu = U.eyeSet.value.y, enc = q => 255 * (q <= .0031308 ? q * 12.92 : 1.055 * q ** (1 / 2.4) - .055);
    for (let y = 0; y < n_; y++) for (let i = 0; i < n_; i++) { const X = ((i + .5) / n_ - .5) * 2.6, Y = (.5 - (y + .5) / n_) * 2.6, r = Math.hypot(X, Y), k = (y * n_ + i) * 4, q = r / ir; let R = .62, G = .57, B = .52;
      if (q < 1.1) { const s = q < pu ? .25 * q / pu : .25 + .75 * (q - pu) / (1 - pu), px = clamp(Math.floor((.5 + .5 * X / Math.max(r, 1e-5) * s) * 512), 0, 511), py = clamp(Math.floor((.5 + .5 * Y / Math.max(r, 1e-5) * s) * 512), 0, 511), o = (py * 512 + px) * 4, d = I.data, m_ = sm(.12, .8, d[o + 2] / 255), f = clamp(1 + 3.1 * (d[o] / 255 - .42), .18, 2.6) * mix(.5, 1.12, d[o + 1] / 255) * mix(.2, 1, sm(1, .8, q)), p = 1 - sm(pu - .01, pu + .03, q), w = 1 - sm(.93, 1.1, q); R = mix(R, mix(mix(a.r, b.r, m_) * f, .002, p), w); G = mix(G, mix(mix(a.g, b.g, m_) * f, .002, p), w); B = mix(B, mix(mix(a.b, b.b, m_) * f, .002, p), w); }
      im.data[k] = enc(R); im.data[k + 1] = enc(G); im.data[k + 2] = enc(B); im.data[k + 3] = 255; } x.putImageData(im, 0, 0); const t_ = new T.CanvasTexture(c); t_.colorSpace = T.SRGBColorSpace; return t_;
  }
  // every made person under ROOT stood in for; what it returns puts them back
  function solid(root, scene, hairs = 9000) {
    const people = []; root.traverse(g => { if (g.visible && g.userData.human) people.push(g); }); if (!people.length) return () => {}; const hidden = [], added = new T.Group(); added.name = 'People'; root.updateMatrixWorld(true);
    const put = (g, mat, name, w) => { const q = new T.Mesh(g, mat); q.name = name; if (w) { q.matrixAutoUpdate = false; q.matrix.copy(w); } q.castShadow = q.receiveShadow = true; added.add(q); };
    for (const g of people) { const kit = g.userData.human; g.traverse(q => { if (!q.isMesh || !q.visible) return; let done = false;
      if (q.name === 'face' || q.name === 'body') { if (kit.skin) { const P = pictures(kit.skin, q.name); put(posed(q), new T.MeshPhysicalMaterial({ name: 'Skin', map: P.map, roughnessMap: P.rough, roughness: 1, ior: 1.42 }), q.name); } done = true; }
      else if (q.isSkinnedMesh) { if (!['tear', 'lidshade'].includes(q.name)) { const s = q.material, o = posed(q), k = new T.MeshPhysicalMaterial({ name: s.name, color: s.color, roughness: s.roughness, clearcoat: s.clearcoat, clearcoatRoughness: s.clearcoatRoughness, sheen: s.sheen, sheenRoughness: s.sheenRoughness, sheenColor: s.sheenColor, side: s.side, vertexColors: !!o.attributes.color }); if (/^Wear/.test(q.name)) k.side = T.DoubleSide; put(o, k, q.name); } done = true; }
      else if (/EyeBall$/.test(q.name)) { put(q.geometry.clone(), new T.MeshPhysicalMaterial({ name: 'Eye', map: eyePicture(q.material.userData.eye), roughness: .06, clearcoat: 1, clearcoatRoughness: .01 }), q.name, q.matrixWorld); done = true; }
      else if (q.userData.fine) { q.onBeforeShadow(null, null, null, {}); const long = q.name === 'HairStrands'; put(ribbons(q, long ? hairs : hairs * .6), new T.MeshPhysicalMaterial({ name: q.name, vertexColors: true, roughness: .36, sheen: .3, sheenRoughness: .4, side: T.DoubleSide }), q.name, q.matrixWorld); done = true; }
      if (done) { q.visible = false; hidden.push(q); } }); }
    // (the meshes are placed in the world, so whatever they hang from is undone)
    const host = scene || root; host.add(added); added.applyMatrix4(host.matrixWorld.clone().invert()); added.updateMatrixWorld(true);
    return Object.assign(() => { for (const q of hidden) q.visible = true; added.parent?.remove(added); added.traverse(q => { if (q.isMesh) { q.geometry.dispose(); q.material.dispose(); } }); }, { added });
  }
  Human.solid = solid;
})();
