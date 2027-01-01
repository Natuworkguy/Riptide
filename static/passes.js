// Render passes: a 3D world filmed as what compositing needs beside the picture, through the same camera, frame for
// frame. A world's Pass setting (in its Lens settings) films it as Depth (near white, far black, over the range of
// what is in view, or between Nearest and Farthest metres), Facing (each surface's normal as colour), Props (each
// prop a flat colour of its own, the set a dark grey, for picking things out), or a Matte of one prop (white where it
// shows, black where anything stands in front of it or it is not). Pictures, videos and image sequences export the
// pass as they would the picture, and Make passes copies the world once for each, hidden, ready to export or to use
// as a matte or a depth map for other layers. Agents use render_pass.
const Passes = (() => {
  const T = window.RiptideThree;
  const KINDS = [['', 'Picture'], ['depth', 'Depth'], ['normal', 'Facing'], ['objects', 'Props'], ['matte', 'Matte of a prop']];
  World.CHOICES.pass = KINDS;
  const propsOf = o => (Array.isArray(o?.objects) ? o.objects : []).filter(P => P && typeof P === 'object' && P.id && P.type !== 'camera');
  const nameOf = P => P.name || P.label || P.kind || P.type || 'Prop';
  // the props of the world being looked at, for Matte of
  Object.defineProperty(World.CHOICES, 'passProp', { enumerable: false, configurable: true, get() {
    const L = typeof cur === 'function' ? cur() : null, o = L?.type === 'world' ? L.p : null;
    return [['', 'Every prop'], ...propsOf(o).map(P => [P.id, nameOf(P)])]; } });
  if (!T) return { KINDS };

  // ----- the materials a pass films with, made once for each kind of surface -----
  const U = { near: { value: 1 }, far: { value: 100 } };
  const MAPALPHA = '#ifdef USE_MAP\n  diffuseColor.a *= texture2D( map, vMapUv ).a;\n#endif';
  const made = new Map();
  function flat(src, kind, hex) {
    const k = `${kind}|${hex}|${src?.map && src.alphaTest > 0 ? src.map.uuid + ':' + src.alphaTest : ''}|${src?.side ?? 0}`;
    if (made.has(k)) return made.get(k);
    const cut = src?.map && src.alphaTest > 0;
    const m = new T.MeshBasicMaterial({ color: kind === 'depth' ? 0xffffff : hex, map: cut ? src.map : null, alphaTest: cut ? src.alphaTest : 0, side: src?.side ?? T.FrontSide, fog: false, toneMapped: false });
    m.onBeforeCompile = sh => {
      // a cut-out (a leaf, a fence) keeps its holes, and nothing else of its picture
      sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', MAPALPHA);
      if (kind === 'depth') { Object.assign(sh.uniforms, { uNear: U.near, uFar: U.far });
        sh.vertexShader = 'varying float vViewZ;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n  vViewZ = -mvPosition.z;');
        sh.fragmentShader = 'uniform float uNear, uFar;\nvarying float vViewZ;\n' + sh.fragmentShader.replace('#include <dithering_fragment>', '#include <dithering_fragment>\n  float dz = clamp((vViewZ - uNear) / max(1e-3, uFar - uNear), 0.0, 1.0);\n  gl_FragColor = vec4(vec3(1.0 - dz), 1.0);'); }
    };
    m.customProgramCacheKey = () => 'rpass-' + kind + (cut ? '-cut' : '');
    made.set(k, m); return m;
  }
  const facing = new Map();
  const normalOf = src => { const k = String(src?.side ?? 0); if (!facing.has(k)) facing.set(k, new T.MeshNormalMaterial({ side: src?.side ?? T.FrontSide })); return facing.get(k); };
  // a colour for each prop: far apart round the colour wheel, the same every frame
  const hue = i => { const c = new T.Color(); c.setHSL((i * 0.6180339887) % 1, 0.8, 0.55); return c.getHex(); };

  // what a mesh belongs to: a prop, a 3D layer standing in the world, or the set (ground, water, terrain)
  function owner(x) { for (let n = x; n; n = n.parent) { if (n.userData?.propId) return 'p:' + n.userData.propId; if (n.userData?.layerId != null) return 'l:' + n.userData.layerId; } return null; }

  World.passShoot = ({ renderer: R, B, cam, o, t, W, H }) => {
    const scene = B.scene, kind = o.pass, keep = { bg: scene.background, fog: scene.fog, env: scene.environment, tm: R.toneMapping, mats: [], vis: [] };
    const ids = propsOf(o).map(P => P.id), want = o.passProp ? 'p:' + o.passProp : null;
    cam.updateMatrixWorld(); const inv = cam.matrixWorldInverse;
    let near = Infinity, far = 0; const sph = new T.Sphere();
    scene.traverse(x => {
      if (!x.visible) return;
      if (x === B.sky || x.isPoints || x.isLine || x.isSprite) { keep.vis.push(x); x.visible = false; return; }
      if (!x.isMesh) return;
      const who = owner(x), src = Array.isArray(x.material) ? x.material[0] : x.material;
      let m;
      if (kind === 'depth') m = flat(src, 'depth', 0xffffff);
      else if (kind === 'normal') m = normalOf(src);
      else if (kind === 'objects') { const i = who?.startsWith('p:') ? ids.indexOf(who.slice(2)) : -1; m = flat(src, 'c', who == null ? 0x303030 : i >= 0 ? hue(i) : hue(ids.length + (parseInt(String(who).slice(2), 10) || 0))); }
      else m = flat(src, 'c', (want ? who === want : who?.startsWith('p:') || who?.startsWith('l:')) ? 0xffffff : 0x000000);
      keep.mats.push([x, x.material]); x.material = Array.isArray(x.material) ? x.material.map(() => m) : m;
      // the depth's range: what is in view, leaving out the ground and sky that run to the horizon
      if (kind === 'depth' && x.geometry) { if (!x.geometry.boundingSphere) x.geometry.computeBoundingSphere();
        sph.copy(x.geometry.boundingSphere).applyMatrix4(x.matrixWorld); if (sph.radius > 60 * World.M) return;
        const z = -sph.center.clone().applyMatrix4(inv).z; if (z + sph.radius <= 0) return; near = Math.min(near, Math.max(cam.near, z - sph.radius)); far = Math.max(far, z + sph.radius); }
    });
    if (kind === 'depth') {
      // the ground counts from where it first shows at the foot of the picture
      const gy = B.props?.position?.y ?? 0, d0 = new T.Vector3(0, -1, 0.5).unproject(cam).sub(cam.position).normalize();
      if (d0.y < -1e-4 && cam.position.y > gy) { const hit = cam.position.clone().addScaledVector(d0, (gy - cam.position.y) / d0.y), z = -hit.applyMatrix4(inv).z; if (z > 0) near = Math.min(near, Math.max(cam.near, z)); }
      U.near.value = +o.passNear > 0 ? +o.passNear * World.M : Number.isFinite(near) ? near : cam.near;
      U.far.value = +o.passFar > 0 ? +o.passFar * World.M : far > U.near.value ? far : U.near.value + 50 * World.M;
      if (U.far.value <= U.near.value) U.far.value = U.near.value + World.M;
    }
    scene.background = new T.Color(0x000000); scene.fog = null; scene.environment = null; R.toneMapping = T.NoToneMapping;
    try { R.setRenderTarget(null); R.render(scene, cam); }
    finally {
      for (const [x, m] of keep.mats) x.material = m; for (const x of keep.vis) x.visible = true;
      scene.background = keep.bg; scene.fog = keep.fog; scene.environment = keep.env; R.toneMapping = keep.tm;
    }
    return { near: U.near.value / World.M, far: U.far.value / World.M };
  };

  // a pass is the world as filmed and nothing more: the layer's own colour work and lens effects drawn over the
  // picture (grades, curves, adjustments, colour fringes) are left off it, while its mask and place stay
  const KEEP = new Set(typeof MASK !== 'undefined' ? [...MASK, 'mpts'] : []);
  const OFF = [...(typeof ADJUST !== 'undefined' ? ADJUST : []), ...(typeof FINISH !== 'undefined' ? FINISH : []), ...(typeof DEVP !== 'undefined' ? DEVP : []), 'zblur', 'rays'].filter(k => !KEEP.has(k));
  const state0 = state;
  state = function (L, t) {
    const o = state0(L, t);
    if (L?.type === 'world' && o.pass) { for (const k of OFF) if (k in DEFAULTS) o[k] = DEFAULTS[k]; o.fringe = 0; o.caR = 0; o.caB = 0; o.lensBend = 0; }
    return o;
  };

  // ----- one copy of the world for each pass -----
  function make(L, kinds) {
    const out = [];
    for (const k of kinds) { if (!k) continue;
      // a copy in the same place, just above it, so the pass lines up with the picture
      const D = JSON.parse(JSON.stringify(L)); D.id = uid++; S.layers.splice(S.layers.indexOf(L) + 1, 0, D);
      D.p.pass = k; D.name = `${L.name} ${KINDS.find(q => q[0] === k)?.[1] || k}`; D.hidden = true; out.push(D); }
    refresh(true); return out;
  }
  (window.LAYER_MENU ||= []).push(L => L.type === 'world' && !L.p.pass ? [{ label: 'Make passes (depth, facing, props, matte)', act: () => { const ds = make(L, ['depth', 'normal', 'objects', 'matte']); status(`Made ${ds.length} hidden copies of ${L.name}, each filming one pass`); } }] : []);

  // ----- for agents -----
  Object.assign(LIVE.ops, {
    render_pass: a => {
      const L = S.layers.find(l => l.type === 'world' && (String(l.id) === String(a?.layer) || l.name === a?.layer)) || (a?.layer == null ? S.layers.find(l => l.type === 'world') : null);
      if (!L) throw new Error(`No world ${JSON.stringify(a?.layer)}`);
      const pick = v => { const s = String(v ?? '').toLowerCase(); return s === 'picture' || s === '' || s === 'none' ? '' : s === 'facing' || s === 'normals' ? 'normal' : s === 'props' || s === 'ids' ? 'objects' : ['depth', 'normal', 'objects', 'matte'].includes(s) ? s : null; };
      if (a.make) { const ks = (Array.isArray(a.make) ? a.make : ['depth', 'normal', 'objects', 'matte']).map(pick).filter(Boolean); const ds = make(L, ks); commit(); return { ok: true, made: ds.map(D => ({ layer: D.name, id: D.id, pass: D.p.pass })) }; }
      if (a.pass !== undefined) { const k = pick(a.pass); if (k == null) throw new Error('pass is picture, depth, facing, props or matte'); L.p.pass = k; }
      if (a.prop !== undefined) { const P = a.prop ? propsOf(L.p).find(q => q.id === a.prop || nameOf(q) === a.prop) : null; if (a.prop && !P) throw new Error(`No prop ${JSON.stringify(a.prop)} in ${L.name}`); L.p.passProp = P ? P.id : ''; }
      if (a.near != null) L.p.passNear = Math.max(0, +a.near || 0); if (a.far != null) L.p.passFar = Math.max(0, +a.far || 0);
      commit(); refresh();
      return { ok: true, layer: L.name, pass: KINDS.find(q => q[0] === (L.p.pass || ''))?.[1], ...(L.p.pass === 'matte' ? { matte_of: L.p.passProp ? nameOf(propsOf(L.p).find(q => q.id === L.p.passProp) || {}) : 'every prop' } : {}) };
    },
  });
  return { KINDS, make };
})();
