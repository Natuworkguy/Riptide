// Blend: steps between two shapes, each a little more like the second, as a vector app's blend tool makes them: a
// row of circles turning into a star, one colour fading into another, a ribbon of outlines for a 3D look. Select two
// shapes (pen shapes and lines, rectangles, ellipses, stars, polygons, blobs) and run Blend; the steps go in a group
// between them in the stack. The blend stays live: move, turn, recolour, reshape or animate either end and the steps
// follow, frame by frame. Steps under the group's Blend sets how many; Release blend turns the steps into plain pen
// shapes; deleting an end releases it too. Agents use blend.
const Blend = (() => {
  const SHAPES = new Set(['path', 'rect', 'ellipse', 'star', 'polygon', 'blob', 'arc', 'wave']);
  Object.assign(DEFAULTS, { blendN: 0, blendA: 0, blendB: 0, blendStep: 0 });
  Object.assign(LABEL, { blendN: 'Steps' });
  PROPS.group.push('blendN');
  GROUPS.push(['Blend', ['blendN']]);

  // a shape's outline as curves on the canvas at t: pieces of { closed, s, c: [[c1x, c1y, c2x, c2y, x, y]] }
  const ap = (M, x, y) => { const q = M.transformPoint({ x, y }); return [q.x, q.y]; };
  function outline(A, t) {
    const o = state(A, t); let d, M;
    if (A.type === 'path') {
      const [vx, vy, vw, vh] = viewBox(o.vb); d = o.pathd;
      M = Puppet.mat(A, t).translate(-o.w / 2, -o.h / 2).scale(o.w / vw, o.h / vh).translate(-vx, -vy);
    } else { d = Bend.shapeD(A, o); M = Puppet.mat(A, t); }
    const P = Morph.pieces(d || '');
    const mapped = P.map(p => ({ closed: p.closed, s: ap(M, ...p.s), c: p.c.map(c => [...ap(M, c[0], c[1]), ...ap(M, c[2], c[3]), ...ap(M, c[4], c[5])]) }));
    // its line's width on the canvas: Stroke width is in the layer's own pixels, grown or shrunk with the layer
    const Ml = Puppet.mat(A, t), k = Math.sqrt(Math.abs(Ml.a * Ml.d - Ml.b * Ml.c)) || 1;
    return { o, pieces: mapped, sw: (+o.strokeWidth || 0) * k, filled: A.type === 'path' ? !!o.pfill : true };
  }
  const f2 = v => Math.round(v * 100) / 100;
  const dOf = pieces => pieces.map(p => `M${f2(p.s[0])} ${f2(p.s[1])}` + p.c.map(c => ` C${f2(c[0])} ${f2(c[1])} ${f2(c[2])} ${f2(c[3])} ${f2(c[4])} ${f2(c[5])}`).join('') + (p.closed ? ' Z' : '')).join(' ');
  const hex = c => { const v = resolveColor(c); return /^#[0-9a-f]{6}$/i.test(v) ? v : null; };
  function mixColour(a, b, k) {
    const A = hex(a), B = hex(b); if (!A || !B) return k < .5 ? a : b;
    const p = s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16));
    const x = p(A), y = p(B); return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * k).toString(16).padStart(2, '0')).join('');
  }
  const endsOf = G => [S.layers.find(l => l.id === +G.p.blendA), S.layers.find(l => l.id === +G.p.blendB)];

  // a step drawn at t: its share K of the way from one end to the other, in its group's own space
  function stepState(L, t, o) {
    const G = groupOf(L); if (!G || !G.p.blendA) return o;
    const [A, B] = endsOf(G); if (!A || !B) return o;
    const n = Math.max(1, Math.round(+G.p.blendN || 1)), k = Math.max(1, Math.min(n, +L.p.blendStep)) / (n + 1);
    const a = outline(A, t), b = outline(B, t);
    const d = Morph.between(dOf(a.pieces), dOf(b.pieces), k), P = Morph.pieces(d);
    // into the group's own space (a moved or turned group still puts its steps between the ends)
    const g = (x, y) => fromGroup(G, t, x, y);
    const loc = P.map(p => ({ closed: p.closed, s: g(...p.s), c: p.c.map(c => [...g(c[0], c[1]), ...g(c[2], c[3]), ...g(c[4], c[5])]) }));
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of loc) for (const [x, y] of [p.s, ...p.c.flatMap(c => [[c[0], c[1]], [c[2], c[3]], [c[4], c[5]]])]) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    if (!isFinite(x0)) return o;
    const w = Math.max(.01, x1 - x0), h = Math.max(.01, y1 - y0), gs = groupScale(G, t), gk = Math.sqrt(Math.abs(gs.kx * gs.ky)) || 1;
    const fillA = a.filled ? a.o.fill : null, fillB = b.filled ? b.o.fill : null;
    return { ...o, pathd: dOf(loc), vb: `${f2(x0)} ${f2(y0)} ${f2(w)} ${f2(h)}`, x: x0 + w / 2, y: y0 + h / 2, w, h, rotation: 0, scale: 1, sx: 1, sy: 1,
      pfill: !!(fillA || fillB), fill: mixColour(fillA || fillB, fillB || fillA, k), stroke: mixColour(a.o.stroke, b.o.stroke, k),
      strokeWidth: (a.sw + (b.sw - a.sw) * k) / gk, opacity: (+a.o.opacity + (+b.o.opacity - +a.o.opacity) * k), reveal: 1, erase: 0, ink: 0, marker: 0, grad: 'none' };
  }

  // the steps a blend group holds kept to its Steps, numbered from the first end; an end gone releases it
  function sync() {
    for (const G of S.layers.filter(l => l.type === 'group' && l.p.blendA)) {
      const [A, B] = endsOf(G);
      if (!A || !B) { release(G, true); continue; }
      const n = Math.max(1, Math.min(50, Math.round(+G.p.blendN || 1))); if (+G.p.blendN !== n) G.p.blendN = n;
      let kids = groupKids(G).filter(K => K.p.blendStep);
      if (kids.length === n) continue;
      while (kids.length > n) { const K = kids.pop(); S.layers = S.layers.filter(l => l !== K); }
      while (kids.length < n) { const K = makeLayer('path', { x: G.p.x, y: G.p.y, w: 10, h: 10, pathd: 'M0 0', vb: '0 0 10 10', blendStep: 1, locked: true }, 'Step'); S.layers.pop();
        K.parent = G.id; K.locked = true; S.layers.splice(S.layers.indexOf(G), 0, K); kids.push(K); }
      // the first end's side of the stack first
      const up = S.layers.indexOf(A) < S.layers.indexOf(B);
      kids.forEach((K, i) => { K.p.blendStep = up ? i + 1 : n - i; K.name = `Step ${K.p.blendStep}`; });
    }
  }
  // steps made plain pen shapes where they are now, the group an ordinary group
  function release(G, quiet) {
    for (const K of groupKids(G).filter(K => K.p.blendStep)) {
      const o = stepState(K, time, state(K, time));
      Object.assign(K.p, { pathd: o.pathd, vb: o.vb, x: o.x, y: o.y, w: o.w, h: o.h, rotation: 0, scale: 1, sx: 1, sy: 1, pfill: o.pfill, fill: o.fill, stroke: o.stroke, strokeWidth: o.strokeWidth, opacity: o.opacity, blendStep: 0 });
      K.locked = false;
    }
    G.p.blendA = 0; G.p.blendB = 0; G.p.blendN = 0;
    if (!quiet) { refresh(); status(`${G.name}: its steps are plain shapes now`); }
  }

  function make(A, B, n = 5) {
    if (!A || !B) throw new Error('Select two shapes to blend between');
    if (A === B) throw new Error('Pick two different shapes');
    for (const L of [A, B]) {
      if (!SHAPES.has(L.type)) throw new Error(`${L.name} is not a shape: blend works on pen shapes and lines, rectangles, ellipses, stars, polygons and blobs`);
      if (L.parent != null) throw new Error(`${L.name} is inside a group: take it out to blend it`);
      if (L.p.blendStep) throw new Error(`${L.name} is a step of another blend`);
    }
    n = Math.round(+n); if (!(n >= 1 && n <= 50)) throw new Error('Steps is 1 to 50');
    // the group goes just above the lower end, its steps inside it
    const lowI = Math.min(S.layers.indexOf(A), S.layers.indexOf(B));
    const G = makeLayer('group', { x: S.w / 2, y: S.h / 2, w: S.w, h: S.h, ax: S.w / 2, ay: S.h / 2, w0: S.w, h0: S.h, fill: '#8b8b98', blendA: A.id, blendB: B.id, blendN: n }, 'Blend');
    S.layers.pop(); S.layers.splice(lowI + 1, 0, G); G.name = `Blend ${A.name} to ${B.name}`;
    sync(); tidyGroups();
    // the group's box round its steps
    const u = unionBox(groupKids(G));
    if (u) Object.assign(G.p, { x: u.x, y: u.y, ax: u.x, ay: u.y, w: Math.max(1, u.ex * 2), h: Math.max(1, u.ey * 2), w0: Math.max(1, u.ex * 2), h0: Math.max(1, u.ey * 2) });
    setSelection([G.id]); refresh(); status(`${n} step${n > 1 ? 's' : ''} from ${A.name} to ${B.name}: change either end and they follow`);
    return G;
  }
  async function ask(A, B) {
    const v = await UI.prompt('How many steps between them?', '5', 'Blend'); if (v == null) return;
    try { make(A, B, parseInt(v, 10)); } catch (e) { status(e.message); }
  }

  document.addEventListener('click', e => { const b = e.target.closest('[data-blend]'); if (!b) return; const G = cur(); if (G?.type === 'group' && G.p.blendA) release(G); });
  const items = L => {
    const two = selLayers(); const out = [];
    if (two.length === 2 && two.every(x => SHAPES.has(x.type))) out.push({ label: 'Blend between these two…', act: () => ask(two[0], two[1]) });
    if (L?.type === 'group' && L.p.blendA) out.push({ label: 'Release blend', act: () => release(L) });
    return out;
  };
  const addCmd = (group, label, keys, run_) => { const c = { group, label, keys: keys ? keys.split('|') : [], run: run_ }; COMMANDS.push(c); for (const k of c.keys) BINDINGS.set(k, c); };
  addCmd('Shape', 'Blend: steps between the two selected shapes', '', () => { const two = selLayers(); if (two.length !== 2) return status('Select two shapes to blend between'); ask(two[0], two[1]); });
  addCmd('Shape', 'Release blend: its steps become plain shapes', '', () => { const G = cur(); if (G?.type !== 'group' || !G.p.blendA) return status('Select a blend first'); release(G); });

  Object.assign(LIVE.ops, {
    blend: a => {
      const find = v => S.layers.find(l => l.id === +v) || S.layers.find(l => l.name === v);
      if (a.release != null) { const G = find(a.release); if (!G || !G.p.blendA) throw new Error(`No blend ${JSON.stringify(a.release)}`); release(G); return { ok: true, message: `${G.name} released` }; }
      if (a.group != null) { const G = find(a.group); if (!G || !G.p.blendA) throw new Error(`No blend ${JSON.stringify(a.group)}`); const n = Math.round(+a.steps); if (!(n >= 1 && n <= 50)) throw new Error('steps is 1 to 50'); G.p.blendN = n; refresh(); return { ok: true, message: `${G.name}: ${n} steps` }; }
      const A = find(a.from), B = find(a.to); if (!A) throw new Error(`No layer ${JSON.stringify(a.from)}`); if (!B) throw new Error(`No layer ${JSON.stringify(a.to)}`);
      const G = make(A, B, a.steps ?? 5); return { ok: true, message: `${G.blendN || G.p.blendN} steps from ${A.name} to ${B.name}`, group: G.id, steps: groupKids(G).map(K => K.id) };
    },
  });
  return { stepState, sync, make, release, items, outline };
})();
