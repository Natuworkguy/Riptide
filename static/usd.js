// USD out: a 3D model or a whole world as a .usdz file, the packed form of Universal Scene Description that phones'
// augmented reality views open as they are, and that 3D apps, game engines and film pipelines read. Every shape is a
// mesh with its normals and texture coordinates, placed where it stands, with a physically based material (its
// colour, metalness, roughness, glow and see-through, and its picture as a texture where it has one); the file is in
// metres with Y up. Export, USDZ in the model maker's menu, or Export Scene as USDZ… on a world's right-click menu.
// Agents use export_scene with format usdz.
const Usd = (() => {
  // places to a hundredth of a millimetre, directions and picture places to what the eye can see
  const f = (v, k = 1e5) => { const r = Math.round(v * k) / k; return Object.is(r, -0) ? '0' : String(r); };
  const name = (s, i) => (String(s || '').replace(/[^A-Za-z0-9_]/g, '_').replace(/^(?=\d)/, '_') || 'Node') + (i != null ? `_${i}` : '');
  const col = c => `(${f(c.r)}, ${f(c.g)}, ${f(c.b)})`;
  // a texture's picture as PNG bytes, as drawn (pictures, canvases and bitmaps draw; raw pixel data is copied in)
  async function png(img) {
    try {
      const w = img.naturalWidth || img.videoWidth || img.width, h = img.naturalHeight || img.videoHeight || img.height; if (!w || !h) return null;
      const k = Math.min(1, 2048 / Math.max(w, h)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
      const x = c.getContext('2d');
      if (img.data && !(img instanceof HTMLElement) && !(typeof ImageBitmap !== 'undefined' && img instanceof ImageBitmap)) {
        if (!(img.data instanceof Uint8Array || img.data instanceof Uint8ClampedArray) || img.data.length < w * h * 4) return null;
        const t = document.createElement('canvas'); t.width = w; t.height = h; t.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(img.data.buffer, img.data.byteOffset, w * h * 4), w, h), 0, 0);
        x.drawImage(t, 0, 0, c.width, c.height);
      } else x.drawImage(img, 0, 0, c.width, c.height);
      const b = await new Promise(r => c.toBlob(r, 'image/png')); return b ? new Uint8Array(await b.arrayBuffer()) : null;
    } catch { return null; }
  }
  // the scene under ROOT as a USD text layer, and the textures it names
  // FLOOR false leaves out a flat floor wider than a kilometre (a studio's endless floor would cover the room it is shown in)
  async function build(root, o = {}) {
    const T = window.RiptideThree; root.updateMatrixWorld(true);
    const inv = root.parent ? new T.Matrix4().copy(root.parent.matrixWorld).invert() : new T.Matrix4(), mats = new Map(), tex = new Map(), files = [], meshes = [], out = [];
    root.traverse(n => { if (n.isMesh && n.geometry?.attributes?.position) { let v = true; for (let p = n; p; p = p === root ? null : p.parent) if (p.visible === false) v = false; if (v) meshes.push(n); } });
    const file = async map => { const img = map?.image; if (!img) return null; let t = tex.get(img);
      if (t === undefined) { const bytes = await png(img); t = bytes ? `textures/${name('texture', tex.size)}.png` : null; tex.set(img, t); if (bytes) files.push([t, bytes]); } return t; };
    const matName = async m => {
      if (mats.has(m)) return mats.get(m).id;
      const id = name(m.name || 'Material', mats.size), M = { id, m, texId: null, maps: {} }; mats.set(m, M);
      M.texId = await file(m.map);
      for (const k of ['roughnessMap', 'metalnessMap', 'normalMap', 'emissiveMap', 'aoMap']) { const t = await file(m[k]); if (t) M.maps[k] = t; }
      return id;
    };
    const v = new T.Vector3(), q = new T.Vector3(), lo = new T.Vector3(), hi = new T.Vector3(), u = new T.Vector3(), eps = 1e-3;
    let count = 0, floors = 0;
    for (const n of meshes) {
      if (o.floor === false && !n.isInstancedMesh) { if (!n.geometry.boundingBox) n.geometry.computeBoundingBox(); const b = n.geometry.boundingBox.clone().applyMatrix4(new T.Matrix4().multiplyMatrices(inv, n.matrixWorld));
        if (b.max.y - b.min.y < .01 && Math.max(b.max.x - b.min.x, b.max.z - b.min.z) > 1000) { floors++; continue; } }
      const g = n.geometry, P = g.attributes.position, N = g.attributes.normal, UV = g.attributes.uv, X = g.index;
      const list = Array.isArray(n.material) ? n.material : [n.material], first = list[0];
      const lead = first && (first.map || first.normalMap || first.roughnessMap || first.metalnessMap || first.emissiveMap), tm = lead ? (lead.updateMatrix(), lead.matrix) : null, flipV = lead && lead.flipY === false;
      // an instanced shape is one mesh with every copy in it, each where it stands
      const copies = n.isInstancedMesh ? n.count : 1, Ms = [];
      for (let c = 0; c < copies; c++) { const W = new T.Matrix4().multiplyMatrices(inv, n.matrixWorld); if (n.isInstancedMesh) { const I = new T.Matrix4(); n.getMatrixAt(c, I); W.multiply(I); } Ms.push(W); }
      const skin = n.isSkinnedMesh && n.skeleton && typeof n.applyBoneTransform === 'function'; if (skin) n.skeleton.update();
      const pts = [], nrm = [], st = [], idx = [], subsets = [];
      lo.set(Infinity, Infinity, Infinity); hi.set(-Infinity, -Infinity, -Infinity);
      const tris = Math.floor((X ? X.count : P.count) / 3); if (!tris) continue;
      for (let c = 0; c < copies; c++) {
        const W = Ms[c], nm = new T.Matrix3().getNormalMatrix(W), base = c * P.count, flip = W.determinant() < 0;
        for (let j = 0; j < P.count; j++) {
          v.fromBufferAttribute(P, j); if (N) q.fromBufferAttribute(N, j);
          // a posed person: each corner where its bones put it, and its normal turned with it
          if (skin) { const p0 = v.clone(); n.applyBoneTransform(j, v); if (N) { u.copy(p0).addScaledVector(q, eps); n.applyBoneTransform(j, u); q.copy(u).sub(v); } }
          v.applyMatrix4(W); lo.min(v); hi.max(v); pts.push(`(${f(v.x)}, ${f(v.y)}, ${f(v.z)})`);
          if (N) { q.applyMatrix3(nm).normalize(); nrm.push(`(${f(q.x, 1e3)}, ${f(q.y, 1e3)}, ${f(q.z, 1e3)})`); }
          if (UV) { u.set(UV.getX(j), UV.getY(j), 1); if (tm) u.applyMatrix3(tm); st.push(`(${f(u.x, 1e4)}, ${f(flipV ? 1 - u.y : u.y, 1e4)})`); }
        }
        // a mirrored placement turns the faces inside out: their corners are written the other way round
        for (let t = 0; t < tris; t++) { const k = t * 3, a = base + (X ? X.getX(k) : k), b = base + (X ? X.getX(k + 1) : k + 1), d = base + (X ? X.getX(k + 2) : k + 2); idx.push(...(flip ? [a, d, b] : [a, b, d])); }
      }
      // several materials on one shape: each part of the faces gets its own
      const ids = [];
      for (const m of list) ids.push(m ? await matName(m) : null);
      if (list.length > 1 && g.groups?.length) for (const [k, G] of g.groups.entries()) {
        const mid = ids[G.materialIndex ?? 0]; if (!mid) continue;
        const faces = []; for (let c = 0; c < copies; c++) for (let t = Math.floor(G.start / 3); t < Math.min(tris, Math.floor((G.start + G.count) / 3)); t++) faces.push(c * tris + t);
        if (faces.length) subsets.push(`        def GeomSubset "part_${k}" (
            prepend apiSchemas = ["MaterialBindingAPI"]
        )
        {
            uniform token elementType = "face"
            uniform token familyName = "materialBind"
            int[] indices = [${faces.join(', ')}]
            rel material:binding = </Root/Materials/${mid}>
        }`);
      }
      const mid = ids[0], m = first;
      out.push(`    def Mesh "${name(n.name || 'Shape', count++)}" (
        prepend apiSchemas = ["MaterialBindingAPI"]
    )
    {
        float3[] extent = [(${f(lo.x)}, ${f(lo.y)}, ${f(lo.z)}), (${f(hi.x)}, ${f(hi.y)}, ${f(hi.z)})]
        int[] faceVertexCounts = [${Array(tris * copies).fill(3).join(', ')}]
        int[] faceVertexIndices = [${idx.join(', ')}]
        point3f[] points = [${pts.join(', ')}]${nrm.length ? `
        normal3f[] normals = [${nrm.join(', ')}] (
            interpolation = "vertex"
        )` : ''}${st.length ? `
        texCoord2f[] primvars:st = [${st.join(', ')}] (
            interpolation = "vertex"
        )` : ''}
        uniform token subdivisionScheme = "none"
        uniform bool doubleSided = ${m && m.side === T.DoubleSide ? 1 : 0}${mid ? `
        rel material:binding = </Root/Materials/${mid}>` : ''}${subsets.length ? `
        uniform token subsetFamily:materialBind:familyType = "nonOverlapping"
${subsets.join('\n')}` : ''}
    }`);
    }
    const wrap = w => w === T.ClampToEdgeWrapping ? 'clamp' : w === T.MirroredRepeatWrapping ? 'mirror' : 'repeat';
    // one texture reader: its file, how it wraps, what it is multiplied by and added to, and which outputs are used
    const reader = (base, nm, file, map, space, scale, bias, outs) => `
            def Shader "${nm}"
            {
                uniform token info:id = "UsdUVTexture"
                asset inputs:file = @${file}@
                token inputs:sourceColorSpace = "${space}"
                float2 inputs:st.connect = <${base}/Coords.outputs:result>
                token inputs:wrapS = "${wrap(map.wrapS)}"
                token inputs:wrapT = "${wrap(map.wrapT)}"
                float4 inputs:scale = (${scale.map(v => f(v)).join(', ')})${bias ? `
                float4 inputs:bias = (${bias.map(v => f(v)).join(', ')})` : ''}${outs.map(o => `
                ${o === 'rgb' ? 'float3' : 'float'} outputs:${o}`).join('')}
            }`;
    const matText = [...mats.values()].map(({ id, m, texId, maps }) => {
      const c = m.color || new T.Color(1, 1, 1), e = m.emissive || new T.Color(0, 0, 0), ei = m.emissiveIntensity ?? 1, tr = +m.transmission || 0, op = Math.min(m.transparent ? (m.opacity ?? 1) : 1, tr > 0 ? Math.max(.1, 1 - tr * .85) : 1);
      const base = `/Root/Materials/${id}`, cut = texId && (m.alphaTest > 0 || m.transparent), any = texId || Object.keys(maps).length;
      const R = maps.roughnessMap, Mt = maps.metalnessMap, same = R && R === Mt, readers = [];
      if (texId) readers.push(reader(base, 'Picture', texId, m.map, 'sRGB', [c.r, c.g, c.b, op], null, ['rgb', 'a']));
      // a packed roughness and metal picture (roughness in green, metal in blue) is read once
      if (same) readers.push(reader(base, 'RoughMetal', R, m.roughnessMap, 'raw', [1, m.roughness ?? 1, m.metalness ?? 1, 1], null, ['g', 'b']));
      else { if (R) readers.push(reader(base, 'Rough', R, m.roughnessMap, 'raw', [1, m.roughness ?? 1, 1, 1], null, ['g']));
        if (Mt) readers.push(reader(base, 'Metal', Mt, m.metalnessMap, 'raw', [1, 1, m.metalness ?? 1, 1], null, ['b'])); }
      if (maps.normalMap) readers.push(reader(base, 'Bump', maps.normalMap, m.normalMap, 'raw', [2, 2, 2, 1], [-1, -1, -1, 0], ['rgb']));
      if (maps.emissiveMap) readers.push(reader(base, 'Glow', maps.emissiveMap, m.emissiveMap, 'sRGB', [e.r * ei, e.g * ei, e.b * ei, 1], null, ['rgb']));
      if (maps.aoMap) readers.push(reader(base, 'Shade', maps.aoMap, m.aoMap, 'raw', [m.aoMapIntensity ?? 1, 1, 1, 1], null, ['r']));
      const rough = same ? `float inputs:roughness.connect = <${base}/RoughMetal.outputs:g>` : R ? `float inputs:roughness.connect = <${base}/Rough.outputs:g>` : `float inputs:roughness = ${f(m.roughness ?? .5)}`;
      const metal = same ? `float inputs:metallic.connect = <${base}/RoughMetal.outputs:b>` : Mt ? `float inputs:metallic.connect = <${base}/Metal.outputs:b>` : `float inputs:metallic = ${f(m.metalness ?? 0)}`;
      return `        def Material "${id}"
        {
            token outputs:surface.connect = <${base}/Surface.outputs:surface>
            def Shader "Surface"
            {
                uniform token info:id = "UsdPreviewSurface"
                ${texId ? `color3f inputs:diffuseColor.connect = <${base}/Picture.outputs:rgb>` : `color3f inputs:diffuseColor = ${col(c)}`}
                ${maps.emissiveMap ? `color3f inputs:emissiveColor.connect = <${base}/Glow.outputs:rgb>` : `color3f inputs:emissiveColor = (${f(e.r * ei)}, ${f(e.g * ei)}, ${f(e.b * ei)})`}
                ${metal}
                ${rough}${maps.normalMap ? `
                normal3f inputs:normal.connect = <${base}/Bump.outputs:rgb>` : ''}${maps.aoMap ? `
                float inputs:occlusion.connect = <${base}/Shade.outputs:r>` : ''}
                ${cut ? `float inputs:opacity.connect = <${base}/Picture.outputs:a>` : `float inputs:opacity = ${f(op)}`}${m.alphaTest > 0 ? `
                float inputs:opacityThreshold = ${f(m.alphaTest)}` : ''}${m.clearcoat > 0 ? `
                float inputs:clearcoat = ${f(m.clearcoat)}
                float inputs:clearcoatRoughness = ${f(m.clearcoatRoughness ?? 0)}` : ''}${tr > 0 ? `
                float inputs:ior = ${f(m.ior ?? 1.5)}` : ''}
                token outputs:surface
            }${any ? `
            def Shader "Coords"
            {
                uniform token info:id = "UsdPrimvarReader_float2"
                string inputs:varname = "st"
                float2 outputs:result
            }` : ''}${readers.join('')}
        }`; }).join('\n');
    const usda = `#usda 1.0
(
    defaultPrim = "Root"
    metersPerUnit = 1
    upAxis = "Y"
    doc = "Made with Riptide"
)

def Xform "Root" (
    kind = "component"
)
{
${out.join('\n')}
    def Scope "Materials"
    {
${matText}
    }
}
`;
    return { usda, files, meshes: out.length, materials: mats.size, textures: tex.size, floors };
  }
  // ----- the .usdz package: an uncompressed zip, the scene first, every file's bytes starting on a 64-byte boundary -----
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = b => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  function zip(entries) {
    const enc = new TextEncoder(), parts = [], central = []; let off = 0;
    for (const [nm, data] of entries) {
      const nb = enc.encode(nm), crc = crc32(data);
      // the extra field pads the header so the file's bytes start on a multiple of 64
      let pad = (64 - ((off + 30 + nb.length + 4) % 64)) % 64; const extra = new Uint8Array(4 + pad); const ev = new DataView(extra.buffer); ev.setUint16(0, 0x1986, true); ev.setUint16(2, pad, true);
      const h = new Uint8Array(30), d = new DataView(h.buffer);
      d.setUint32(0, 0x04034b50, true); d.setUint16(4, 20, true); d.setUint16(6, 0, true); d.setUint16(8, 0, true); d.setUint16(10, 0, true); d.setUint16(12, 0x21, true);
      d.setUint32(14, crc, true); d.setUint32(18, data.length, true); d.setUint32(22, data.length, true); d.setUint16(26, nb.length, true); d.setUint16(28, extra.length, true);
      parts.push(h, nb, extra, data);
      const c = new Uint8Array(46), cd = new DataView(c.buffer);
      cd.setUint32(0, 0x02014b50, true); cd.setUint16(4, 20, true); cd.setUint16(6, 20, true); cd.setUint16(8, 0, true); cd.setUint16(10, 0, true); cd.setUint16(12, 0, true); cd.setUint16(14, 0x21, true);
      cd.setUint32(16, crc, true); cd.setUint32(20, data.length, true); cd.setUint32(24, data.length, true); cd.setUint16(28, nb.length, true); cd.setUint16(30, 0, true); cd.setUint16(32, 0, true);
      cd.setUint16(34, 0, true); cd.setUint16(36, 0, true); cd.setUint32(38, 0, true); cd.setUint32(42, off, true);
      central.push(c, nb);
      off += 30 + nb.length + extra.length + data.length;
    }
    const cdSize = central.reduce((a, b) => a + b.length, 0), end = new Uint8Array(22), ed = new DataView(end.buffer);
    ed.setUint32(0, 0x06054b50, true); ed.setUint16(8, entries.length, true); ed.setUint16(10, entries.length, true); ed.setUint32(12, cdSize, true); ed.setUint32(16, off, true);
    const all = new Uint8Array(off + cdSize + 22); let at = 0; for (const p of [...parts, ...central, end]) { all.set(p, at); at += p.length; } return all;
  }
  async function usdz(root, o) {
    const r = await build(root, o);
    return { bytes: zip([['scene.usda', new TextEncoder().encode(r.usda)], ...r.files]), ...r };
  }
  return { build, usdz, zip, crc32 };
})();
