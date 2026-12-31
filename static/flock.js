// Flocks for a world, as one prop: birds, gulls, crows, a starling murmuration, bats, butterflies or a school of fish.
// Each one steers by what its near neighbours do (keeping clear of the closest, turning the way the others are
// heading, closing in on the middle of those round it) and wanders a little of its own accord, so the flock wheels,
// splits and comes together again as a real one does, inside the prop's box (Size m), which turns them back at its
// sides. Birds beat their wings when they climb and glide when they fall; fish wag their tails; butterflies flutter.
// Worked out from the start of the film, so every frame and export shows the same flight, and a seed gives another.
// Agents use add_flock.
(() => {
  const T = window.RiptideThree, M = World.M, RATE = 20, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  // speed m/s, how far a creature sees its neighbours m, how close is too close m, how much it wanders, its length m,
  // the colours, the box it keeps to m, how many
  const KINDS = {
    birds: { label: 'Birds', speed: 8, see: 4, near: 1.2, wander: .25, len: .3, span: .55, cols: ['#4a4038', '#5a4d40', '#3c342d'], size: [60, 16, 60], count: 40, wings: 'bird' },
    gulls: { label: 'Gulls', speed: 7, see: 5, near: 2, wander: .35, len: .45, span: 1.1, cols: ['#f1f1ee', '#dcdcd8', '#c8cacd'], size: [70, 18, 70], count: 18, wings: 'bird' },
    crows: { label: 'Crows', speed: 7, see: 5, near: 1.6, wander: .4, len: .45, span: .9, cols: ['#15161a', '#1e1f24'], size: [60, 16, 60], count: 24, wings: 'bird' },
    starlings: { label: 'Starlings (a murmuration)', speed: 11, see: 6, near: .9, wander: .06, len: .2, span: .38, cols: ['#121317', '#1b1c20'], size: [80, 30, 80], count: 400, wings: 'bird' },
    bats: { label: 'Bats', speed: 6, see: 3, near: 1, wander: .9, len: .12, span: .35, cols: ['#2a2220', '#352b28'], size: [30, 10, 30], count: 30, wings: 'bat' },
    butterflies: { label: 'Butterflies', speed: 1.4, see: 1.2, near: .4, wander: 1.4, len: .05, span: .1, cols: ['#f08c1e', '#3d7be0', '#f4d23c', '#ffffff', '#c8325a'], size: [8, 2.5, 8], count: 12, wings: 'fly' },
    fish: { label: 'A school of fish', speed: 1.6, see: 1.6, near: .35, wander: .1, len: .25, span: .06, cols: ['#a9b8c4', '#8fa3b3', '#c2cdd6'], size: [12, 3, 12], count: 120, wings: 'fish' },
  };
  const kindOf = P => KINDS[P.flock] || KINDS.birds;
  const rnd = seed => { let s = (seed >>> 0) || 1; return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296; };
  const hashOf = str => { let h = 2166136261; for (const ch of String(str)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return h >>> 0; };
  const sizeOf = P => (Array.isArray(P.size) ? P.size : kindOf(P).size).map((v, i) => Math.max(.5, +v || kindOf(P).size[i]));
  const countOf = P => clamp(Math.round(+P.count || kindOf(P).count), 1, 800);
  const speedOf = P => Math.max(.05, +P.speed > 0 ? +P.speed : kindOf(P).speed);

  // ----- the flight, worked out in steps of a twentieth of a second, with a copy kept every 50 steps to go back to -----
  const runs = new Map();
  function runOf(P) {
    const K = kindOf(P), N = countOf(P), box = sizeOf(P), sp = speedOf(P), key = JSON.stringify([P.flock, N, box, sp, +P.seed || 0, P.id || '']);
    let R = runs.get(key); if (R) return R;
    const r = rnd(hashOf(key)), x = new Float32Array(N * 3), v = new Float32Array(N * 3);
    // they start together, in a ball about as wide as they need, heading much the same way
    const ball = Math.min(Math.min(...box) * .35, Math.cbrt(N) * K.near * 1.6), head = r() * Math.PI * 2;
    for (let i = 0; i < N; i++) { let p; do { p = [r() * 2 - 1, r() * 2 - 1, r() * 2 - 1]; } while (p[0] * p[0] + p[1] * p[1] + p[2] * p[2] > 1);
      for (let k = 0; k < 3; k++) x[i * 3 + k] = p[k] * ball * (k === 1 ? .5 : 1);
      const a = head + (r() - .5) * 1.4; v[i * 3] = Math.cos(a) * sp; v[i * 3 + 1] = (r() - .5) * sp * .1; v[i * 3 + 2] = Math.sin(a) * sp; }
    R = { K, N, box, sp, step: 0, x, v, prev: x.slice(), keep: new Map([[0, { x: x.slice(), v: v.slice() }]]), rs: hashOf(key) };
    runs.set(key, R); if (runs.size > 12) runs.delete(runs.keys().next().value); return R;
  }
  function advance(R) {
    const { K, N, box, sp, x, v } = R, dt = 1 / RATE, see = K.see, near = K.near, cell = see, grid = new Map();
    const rr = rnd(R.rs ^ Math.imul(R.step + 1, 2654435761));
    for (let i = 0; i < N; i++) { const k = Math.floor(x[i * 3] / cell) + ',' + Math.floor(x[i * 3 + 1] / cell) + ',' + Math.floor(x[i * 3 + 2] / cell); let a = grid.get(k); if (!a) grid.set(k, a = []); a.push(i); }
    const nv = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      const px = x[i * 3], py = x[i * 3 + 1], pz = x[i * 3 + 2], cx = Math.floor(px / cell), cy = Math.floor(py / cell), cz = Math.floor(pz / cell);
      let n = 0, ax = 0, ay = 0, az = 0, mx = 0, my = 0, mz = 0, sx = 0, sy = 0, sz = 0;
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
        const list = grid.get((cx + a) + ',' + (cy + b) + ',' + (cz + c)); if (!list) continue;
        for (const j of list) { if (j === i) continue; const dx = x[j * 3] - px, dy = x[j * 3 + 1] - py, dz = x[j * 3 + 2] - pz, d2 = dx * dx + dy * dy + dz * dz;
          if (d2 > see * see) continue; n++; ax += v[j * 3]; ay += v[j * 3 + 1]; az += v[j * 3 + 2]; mx += dx; my += dy; mz += dz;
          if (d2 < near * near) { const d = Math.sqrt(d2) || 1e-3, f = (near - d) / near / d; sx -= dx * f; sy -= dy * f; sz -= dz * f; } }
      }
      let fx = 0, fy = 0, fz = 0;
      // turning the way the others head, closing in on their middle, and keeping clear of the closest
      if (n) { fx += (ax / n - v[i * 3]) * 2.4 + mx / n * 1.1; fy += (ay / n - v[i * 3 + 1]) * 2.4 + my / n * 1.1; fz += (az / n - v[i * 3 + 2]) * 2.4 + mz / n * 1.1; }
      fx += sx * sp * 4; fy += sy * sp * 4; fz += sz * sp * 4;
      // a wander of its own, and the box's sides turning it back (more the further out it goes)
      const w = K.wander * sp * 2; fx += (rr() - .5) * w; fy += (rr() - .5) * w * .5; fz += (rr() - .5) * w;
      const pos = [px, py, pz];
      for (let k = 0; k < 3; k++) { const h = box[k] / 2, o = Math.abs(pos[k]) - h * .6; if (o > 0) { const f = -Math.sign(pos[k]) * (o / (h * .4)) ** 2 * sp * 3; if (k === 0) fx += f; else if (k === 1) fy += f; else fz += f; } }
      let vx = v[i * 3] + fx * dt, vy = v[i * 3 + 1] + fy * dt, vz = v[i * 3 + 2] + fz * dt;
      // flying things fly at about their speed, and mostly level
      vy *= K.wings === 'fly' ? .95 : .9;
      const s = Math.hypot(vx, vy, vz) || 1e-3, want = clamp(s, sp * .7, sp * 1.3); vx *= want / s; vy *= want / s; vz *= want / s;
      nv[i * 3] = vx; nv[i * 3 + 1] = vy; nv[i * 3 + 2] = vz;
    }
    R.prev = x.slice();
    for (let i = 0; i < N * 3; i++) { v[i] = nv[i]; x[i] += nv[i] * dt; }
    R.step++;
    if (R.step % 50 === 0) R.keep.set(R.step, { x: x.slice(), v: v.slice() });
  }
  // the flock at step S: from the nearest copy kept at or before it
  function at(R, S) {
    if (S < R.step) { let best = 0; for (const k of R.keep.keys()) if (k < S && k > best) best = k; const c = R.keep.get(best); R.x.set(c.x); R.v.set(c.v); R.prev = c.x.slice(); R.step = best; }
    let guard = 0; while (R.step < S && guard++ < 20000) advance(R);
  }

  // ----- how they look -----
  const geos = {}, mats = new Map();
  function geo(kind) {
    if (geos[kind]) return geos[kind];
    let g;
    if (kind === 'body') { g = new T.SphereGeometry(.5, 8, 6); g.scale(.28, .28, 1); }
    else if (kind === 'wingL' || kind === 'wingR') { const s = kind === 'wingL' ? -1 : 1, p = [0, 0, -.25, 0, 0, .2, s * 1, 0, .05, s * 1, 0, .05, 0, 0, .2, s * .55, 0, .3];
      g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.computeVertexNormals(); }
    else if (kind === 'flyL' || kind === 'flyR') { const s = kind === 'flyL' ? -1 : 1, p = [0, 0, -.1, s * .9, 0, -.55, s * 1, 0, .25, 0, 0, -.1, s * 1, 0, .25, s * .45, 0, .75, 0, 0, -.1, s * .45, 0, .75, 0, 0, .35];
      g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.computeVertexNormals(); }
    else if (kind === 'fish') { g = new T.SphereGeometry(.5, 10, 8); g.scale(.16, .42, 1); }
    else if (kind === 'tail') { const p = [0, 0, 0, 0, .35, .4, 0, -.35, .4]; g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.computeVertexNormals(); }
    return (geos[kind] = g);
  }
  function mat(kind) {
    if (mats.has(kind)) return mats.get(kind);
    const m = kind === 'fish' ? new T.MeshStandardMaterial({ color: 0xffffff, metalness: .6, roughness: .3 }) : new T.MeshStandardMaterial({ color: 0xffffff, roughness: .85, side: T.DoubleSide });
    mats.set(kind, m); return m;
  }
  const tmp = new T.Object3D(), up = new T.Vector3(0, 1, 0), dir = new T.Vector3(), col = new T.Color();
  World.custom.flock = (P, t = 0) => {
    const R = runOf(P), K = R.K, N = R.N, f = Math.max(0, t) * RATE, S = Math.floor(f), u = f - S;
    at(R, S + 1);
    const a = R.prev, b = R.x, g = new T.Group(), sc = clamp(+P.creature || 1, .2, 5), L = K.len * sc * M, r = rnd(hashOf(P.id || 'flock'));
    const parts = K.wings === 'fish' ? [['fish', 'fish'], ['tail', 'fish']] : K.wings === 'fly' ? [['flyL', 'wing'], ['flyR', 'wing']] : [['body', 'body'], ['wingL', 'wing'], ['wingR', 'wing']];
    const meshes = parts.map(([k, m]) => { const im = new T.InstancedMesh(geo(k), mat(m), N); im.castShadow = true; im.receiveShadow = false; im.frustumCulled = false; g.add(im); return { k, im }; });
    const phase = [], hue = []; for (let i = 0; i < N; i++) { phase.push(r() * Math.PI * 2); hue.push(K.cols[Math.floor(r() * K.cols.length)]); }
    for (let i = 0; i < N; i++) {
      const x = a[i * 3] + (b[i * 3] - a[i * 3]) * u, y = a[i * 3 + 1] + (b[i * 3 + 1] - a[i * 3 + 1]) * u, z = a[i * 3 + 2] + (b[i * 3 + 2] - a[i * 3 + 2]) * u;
      dir.set(b[i * 3] - a[i * 3], b[i * 3 + 1] - a[i * 3 + 1], b[i * 3 + 2] - a[i * 3 + 2]); if (dir.lengthSq() < 1e-12) dir.set(0, 0, 1); dir.normalize();
      const climb = dir.y, tt = t + phase[i] / 6;
      // wings: beating when climbing or slow, held out to glide when falling; fluttering for butterflies; a wagging tail
      const flapRate = K.wings === 'bat' ? 9 : K.wings === 'fly' ? 11 : K.len > .4 ? 3.2 : 5.5;
      const glide = K.wings === 'bird' ? clamp(.6 - climb * 4 + Math.sin(tt * .7) * .5, 0, 1) : 0;
      const flap = Math.sin(tt * flapRate * Math.PI * 2 + phase[i]) * (K.wings === 'fly' ? 1.1 : .75) * (1 - glide * .85) + (K.wings === 'bird' ? glide * .08 : 0);
      tmp.position.set(x * M, y * M, z * M); tmp.lookAt(x * M + dir.x, y * M + dir.y, z * M + dir.z);
      const base = tmp.quaternion.clone(); col.set(hue[i]);
      for (const { k, im } of meshes) {
        tmp.quaternion.copy(base); tmp.position.set(x * M, y * M, z * M);
        if (k === 'body') tmp.scale.setScalar(L);
        else if (k === 'wingL' || k === 'flyL') { tmp.rotateZ(-flap); tmp.scale.set(K.span * sc * M / 2, 1, K.len * sc * M * (k === 'flyL' ? 1 : .8)); }
        else if (k === 'wingR' || k === 'flyR') { tmp.rotateZ(flap); tmp.scale.set(K.span * sc * M / 2, 1, K.len * sc * M * (k === 'flyR' ? 1 : .8)); }
        else if (k === 'fish') { tmp.rotateY(Math.sin(t * 6 + phase[i]) * .08); tmp.scale.setScalar(L); }
        else if (k === 'tail') { tmp.rotateY(Math.sin(t * 6 + phase[i]) * .5); tmp.translateZ(-L * .48); tmp.scale.setScalar(L * .6); }
        tmp.updateMatrix(); im.setMatrixAt(i, tmp.matrix); im.setColorAt(i, col);
      }
    }
    for (const { im } of meshes) { im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; }
    return g;
  };
  World.partDefaults ||= {};
  World.partDefaults.flock = P => ({ size: kindOf(P).size });

  // ----- adding one, and its settings -----
  if (typeof SceneEd !== 'undefined') {
    SceneEd.add('flock', { type: 'flock', flock: 'birds', at: [0, 14, -30] }, 'Flock of birds');
    SceneEd.add('school', { type: 'flock', flock: 'fish', at: [0, -2, -6] }, 'School of fish');
    const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    SceneEd.extras.push({
      rerender: (P, k) => P?.type === 'flock' && k === 'flock',
      inspector(P) {
        if (P?.type !== 'flock') return ''; const K = kindOf(P);
        return `<div class="hd">Flock</div>
          <label class="f wide"><span>What</span><select data-k="flock">${Object.entries(KINDS).map(([k, x]) => `<option value="${k}"${(P.flock || 'birds') === k ? ' selected' : ''}>${esc(x.label)}</option>`).join('')}</select></label>
          <label class="f"><span>How many</span><input type="number" step="1" data-k="count" value="${countOf(P)}"></label>
          <label class="f"><span>Speed m/s</span><input type="number" step=".1" data-k="speed" value="${speedOf(P)}"></label>
          <label class="f"><span>Creature size</span><input type="number" step=".1" data-k="creature" value="${+P.creature || 1}"></label>
          <label class="f"><span>Seed</span><input type="number" step="1" data-k="seed" value="${+P.seed || 0}"></label>
          <p class="note">They keep inside the box of Size m round where it stands, wheeling and turning as a real ${K.wings === 'fish' ? 'school' : 'flock'} does. Another seed gives another flight.</p>`;
      },
    });
  }
  // ----- agents -----
  LIVE.ops.add_flock = a => {
    const L = S.layers.find(l => l.type === 'world' && (a?.layer == null || String(l.id) === String(a.layer) || l.name === a.layer)); if (!L) throw new Error('There is no 3D world');
    const kind = a?.kind ?? 'birds'; if (!KINDS[kind]) throw new Error(`kind is ${Object.keys(KINDS).join(', ')}`);
    const K = KINDS[kind], P = { type: 'flock', flock: kind, name: a.name || K.label.replace(/ \(.*\)/, ''), at: Array.isArray(a.at) ? a.at.map(Number) : kind === 'fish' ? [0, -2, -6] : [0, K.size[1] / 2 + 4, -K.size[2] / 2] };
    if (a.count != null) { if (!(+a.count >= 1 && +a.count <= 800)) throw new Error('count is 1 to 800'); P.count = Math.round(+a.count); }
    if (a.speed != null) P.speed = Math.max(.05, +a.speed || K.speed); if (a.size != null) P.size = a.size.map(Number); if (a.seed != null) P.seed = Math.round(+a.seed) || 0; if (a.creature_size != null) P.creature = clamp(+a.creature_size || 1, .2, 5);
    (L.p.objects ||= []).push(P); World.ensureIds([P]); commit(); refresh(true); if (typeof SceneEd !== 'undefined' && SceneEd.open_) SceneEd.refreshUI();
    return { ok: true, prop: P.id, name: P.name, kind, count: countOf(P), size: sizeOf(P), at: P.at };
  };
  window.Flock = { KINDS, runOf, at };
})();
