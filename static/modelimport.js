// Model files selected by the user. Package a split glTF with its companion
// buffers/textures without reading paths or fetching external references.
const ModelImport = (() => {
  const MAX = 150e6, MAX_TRIANGLES = 1000000;
  const ACCEPT = '.glb,.gltf,.fbx,.obj,.stl,.bin,.png,.jpg,.jpeg,.webp,.avif,.ktx2';
  const TYPES = { png:'image/png', jpg:'image/jpeg', jpeg:'image/jpeg', webp:'image/webp',
    avif:'image/avif', ktx2:'image/ktx2', bin:'application/octet-stream' };
  const ready = new WeakSet();
  const embedded = uri => typeof uri === 'string' && /^data:[^,]*,/i.test(uri);
  function relative(uri) {
    let path;
    try { path = decodeURIComponent(uri).replace(/\\/g, '/'); }
    catch (_) { throw new Error('Invalid model resource name'); }
    if (!path || /^(?:[a-z][a-z0-9+.-]*:|\/)/i.test(path) || /[?#\0]/.test(path) ||
        path.split('/').includes('..')) throw new Error('Model references an external path: select the companion files or export a self-contained GLB');
    return path.split('/').filter(p => p && p !== '.').join('/');
  }
  function companion(uri, files, model) {
    const wanted = relative(uri), filename = wanted.split('/').pop();
    const root = (model.webkitRelativePath || '').split('/').slice(0,-1).join('/');
    const exact = files.filter(f => f !== model && f.webkitRelativePath && f.webkitRelativePath === (root ? root + '/' : '') + wanted);
    const matches = exact.length ? exact : files.filter(f => f !== model && f.name === filename);
    if (matches.length !== 1) throw new Error(matches.length ? `More than one file is named "${filename}"; choose the matching model folder`
      : `Missing "${wanted}" for ${model.name}. Select the .gltf, its .bin and textures together (or export one .glb).`);
    return matches[0];
  }
  const dataURL = (file, mime) => new Promise((ok, no) => {
    const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(new Error(`Could not read ${file.name}`));
    r.readAsDataURL(new Blob([file], { type: mime }));
  });
  async function prepare(input) {
    const files = [...input], used = new Set(), output = new Map();
    for (const file of files) {
      if (!/\.gltf$/i.test(file.name) || ready.has(file)) continue;
      if (file.size > MAX) throw new Error(`${file.name} is over 150 MB`);
      let doc; try { doc = JSON.parse(await file.text()); } catch (_) { throw new Error(`${file.name} is not a readable glTF document`); }
      if (!doc || typeof doc !== 'object' || !/^2(?:\.|$)/.test(String(doc.asset?.version || ''))) throw new Error(`${file.name} is not glTF 2.0`);
      const items = [...(Array.isArray(doc.buffers) ? doc.buffers : []), ...(Array.isArray(doc.images) ? doc.images : [])];
      const pending = [], seen = new Set(); let total = file.size;
      for (const item of items) {
        if (!item || item.uri === undefined || embedded(item.uri)) continue;
        if (typeof item.uri !== 'string') throw new Error('Invalid glTF resource reference');
        const selected = companion(item.uri, files, file);
        const isBuffer = doc.buffers?.includes(item), ext = selected.name.split('.').pop().toLowerCase();
        const mime = isBuffer ? 'application/octet-stream' : (TYPES[ext] || selected.type);
        if (!isBuffer && !mime?.startsWith('image/')) throw new Error(`Unsupported texture file ${selected.name}`);
        // Every resource is embedded; budget for the base64 expansion.
        total += Math.ceil(selected.size / 3) * 4 + 128;
        if (total > MAX) throw new Error('The complete embedded glTF is over 150 MB; export a smaller GLB');
        pending.push({item, selected, mime}); seen.add(selected);
      }
      for (const {item,selected,mime} of pending) item.uri = await dataURL(selected, mime);
      // Keep buffers, skins, animations, node transforms and materials exactly
      // as authored. Refuse unknown external URI extensions too: no network
      // requests should be required to reopen the imported project.
      const stack = [doc];
      while (stack.length) {
        const x = stack.pop(); if (!x || typeof x !== 'object') continue;
        for (const [k,v] of Object.entries(x)) {
          if (k === 'uri' && typeof v === 'string' && !embedded(v)) throw new Error(`${file.name} has an unsupported external reference; export one .glb`);
          if (v && typeof v === 'object') stack.push(v);
        }
      }
      const packed = pending.length ? new File([JSON.stringify(doc)], file.name, {type:'model/gltf+json'}) : file;
      if (packed.size > MAX) throw new Error('The complete glTF is over 150 MB');
      ready.add(packed); output.set(file, packed); for (const f of seen) used.add(f);
    }
    return files.filter(f => !used.has(f) || output.has(f)).map(f => output.get(f) || f);
  }
  // STL has no prescribed units or textures. Use millimetres (the Riptide
  // print export convention) and Z-up; convert once to a metre-scale Y-up
  // mesh. Explicit bounded allocation for both common encodings.
  function stlGeometry(T, data) {
    const dv = new DataView(data), bytes = data.byteLength;
    let positions;
    const count = bytes >= 84 ? dv.getUint32(80,true) : 0;
    if (count > 0 && bytes === 84 + count * 50) {
      if (count > MAX_TRIANGLES) throw new Error('STL is over one million triangles');
      positions = new Float32Array(count * 9);
      for (let i=0;i<count;i++) for(let j=0;j<9;j++) positions[i*9+j] = dv.getFloat32(84+i*50+12+j*4,true);
    } else {
      if (bytes > 50e6) throw new Error('ASCII STL is too large');
      const text = new TextDecoder().decode(data);
      if (!/^\s*solid(?:\s|$)/i.test(text) || !/\bendsolid\b/i.test(text)) throw new Error('Unreadable STL mesh');
      const nums = [];
      const re = /^\s*vertex\s+([-+\d.eE]+)\s+([-+\d.eE]+)\s+([-+\d.eE]+)\s*$/gmi;
      let m; while ((m = re.exec(text))) {
        if (nums.length >= MAX_TRIANGLES*9) throw new Error('STL is over one million triangles');
        nums.push(Number(m[1]),Number(m[2]),Number(m[3]));
      }
      const faces = (text.match(/^\s*facet\s+normal\b/gmi) || []).length;
      if (!nums.length || nums.length % 9 || faces !== nums.length/9) throw new Error('STL contains incomplete triangles');
      positions = Float32Array.from(nums);
    }
    for (let i=0;i<positions.length;i+=3) {
      const [x,y,z]=[positions[i],positions[i+1],positions[i+2]];
      if (![x,y,z].every(Number.isFinite)) throw new Error('STL contains invalid vertices');
      positions[i]=x*.001;positions[i+1]=z*.001;positions[i+2]=-y*.001;
    }
    const geo=new T.BufferGeometry();geo.setAttribute('position',new T.BufferAttribute(positions,3));geo.computeVertexNormals();
    return geo;
  }
  function stl(T,data) {
    const g = new T.Group();
    g.add(new T.Mesh(stlGeometry(T,data),new T.MeshStandardMaterial({color:0xb4b4b4,roughness:.7,metalness:0})));
    return g;
  }
  return { ACCEPT, prepare, stl, stlGeometry, prepared: f => ready.has(f) };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = ModelImport;
