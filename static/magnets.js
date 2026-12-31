// ---------- magnets: forces between permanent magnets, and between a magnet and steel ----------
// A magnet is a block or a disc (or ring-less cylinder) of a grade (N35 to N52 neodymium, ferrite, samarium cobalt),
// magnetized through its thickness along its own up. It is worked out the way magnet makers' own calculators do it:
// each pole face carries a sheet of magnetic charge (the magnet's remanence over the vacuum permeability), and the
// force between two magnets is the pull and push between their sheets. Between two sheets that face each other
// square on with their edges lined up, the force is exact (Akoun and Yonnet's closed form); a disc's face is cut into
// thin strips of the same area so it can use it too. Sheets at an angle are summed over a grid of points. Steel (a
// thick, flat, unsaturated sheet of it) pulls as a mirror image of the magnet with its poles swapped would.
//
// What it leaves out, so results are given as a range: the grade's own spread of remanence (a 1.28 to 1.32 T N42
// pulls 5% more or less, force going as the square), a magnet's slight give to other magnets' fields (recoil
// permeability about 1.05: a few percent close up), steel that is thin, rough, painted or saturated (it pulls less,
// often much less), and heat (neodymium loses about 0.12% of its strength per degree over 20 °C).
const Magnets = (() => {
  const MU0 = 4e-7 * Math.PI;
  // remanence (tesla) of common grades, lowest to highest, from the grade tables (IEC 60404-8-1)
  const GRADES = { N35: [1.17, 1.21], N38: [1.21, 1.25], N40: [1.25, 1.28], N42: [1.28, 1.32], N45: [1.32, 1.38], N48: [1.38, 1.42],
    N50: [1.40, 1.45], N52: [1.42, 1.48], 'Samarium cobalt': [1.02, 1.05], Ferrite: [.385, .40] };
  const brOf = g => { const r = GRADES[g] || GRADES.N42; return (r[0] + r[1]) / 2; };
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const len = a => Math.hypot(a[0], a[1], a[2]);
  function qrot(q, v) {
    const [x, y, z, w] = q, tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
    return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx];
  }

  // ----- a magnet's two pole faces, as rectangles in its own frame (metres): centre, half sizes along x and z, sign -----
  // SHAPE: { kind: 'block', w, d, t } (w along x, d along z, t its thickness along y, the way it is magnetized) or
  // { kind: 'disc', d, t }. N: how finely a face is cut (pieces across).
  function faces(shape, n = 3) {
    const out = [];
    for (const s of [1, -1]) {
      const y = s * shape.t / 2;
      if (shape.kind === 'disc') {
        // strips across the disc, each as long as makes its area the disc's own there
        const R = shape.d / 2, k = Math.max(4, n * 2);
        for (let i = 0; i < k; i++) {
          const x0 = -R + 2 * R * i / k, x1 = x0 + 2 * R / k, F = x => x * Math.sqrt(Math.max(0, R * R - x * x)) + R * R * Math.asin(Math.max(-1, Math.min(1, x / R)));
          const area = F(x1) - F(x0), half = area / (x1 - x0) / 2;
          // and each strip cut along its length too, so close up the force is found piece by piece
          const m = Math.max(1, Math.round(n / 2));
          for (let j = 0; j < m; j++) out.push({ c: [(x0 + x1) / 2, y, -half + half * (2 * j + 1) / m], a: (x1 - x0) / 2, b: half / m, s });
        }
      } else {
        for (let i = 0; i < n; i++) for (let j = 0; j < n; j++)
          out.push({ c: [-shape.w / 2 + shape.w * (i + .5) / n, y, -shape.d / 2 + shape.d * (j + .5) / n], a: shape.w / 2 / n, b: shape.d / 2 / n, s });
      }
    }
    return out;
  }
  // the faces where they are in the world: centre, its two edge directions and its normal (the magnet's up)
  function placeFaces(fs, x, q) {
    const ux = qrot(q, [1, 0, 0]), uy = qrot(q, [0, 1, 0]), uz = qrot(q, [0, 0, 1]);
    return fs.map(f => ({ c: add(x, qrot(q, f.c)), u: ux, v: uz, n: uy, a: f.a, b: f.b, s: f.s }));
  }

  // ----- between two sheets of charge -----
  // Akoun and Yonnet (1984): the force between two parallel rectangles of uniform charge with their edges lined up, sheet
  // 2 at (al, be, ga) from sheet 1 in sheet 1's axes, half sizes a, b and A, B. Returned per unit of J1 J2 / (4 pi mu0),
  // as the force on sheet 2.
  const EPS = 1e-12;
  function ay(al, be, ga, a, b, A, B) {
    let fx = 0, fy = 0, fz = 0; const w = Math.abs(ga) < 1e-9 ? (ga < 0 ? -1e-9 : 1e-9) : ga;
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) for (let k = 0; k < 2; k++) for (let l = 0; l < 2; l++) {
      const u = al + (j ? -A : A) - (i ? -a : a), v = be + (l ? -B : B) - (k ? -b : b), r = Math.sqrt(u * u + v * v + w * w), sg = (i + j + k + l) % 2 ? -1 : 1;
      const lu = Math.log(Math.max(r - u, EPS)), lv = Math.log(Math.max(r - v, EPS)), at = Math.atan(u * v / (r * w));
      fx += sg * (.5 * (v * v - w * w) * lu + u * v * lv + v * w * at + .5 * r * u);
      fy += sg * (.5 * (u * u - w * w) * lv + u * v * lu + u * w * at + .5 * r * v);
      fz += sg * (-u * w * lu - v * w * lv + u * v * at - r * w);
    }
    return [fx, fy, fz];
  }
  // the field of sheet F (per unit of its charge, times 4 pi) at the point P, exactly: what a sheet at an angle feels is
  // summed over a grid of points on it in this field
  const lnw = (w, R) => w >= 0 ? Math.log(w + R) : Math.log(Math.max(R * R - w * w, 1e-30) / (R - w));
  function fieldRect(F, P) {
    const d = sub(P, F.c), X = dot(d, F.u), Y = dot(d, F.v), Z = dot(d, F.n);
    let hx = 0, hy = 0, hz = 0;
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
      const xi = i ? F.a : -F.a, yj = j ? F.b : -F.b, u = X - xi, v = Y - yj, R = Math.sqrt(u * u + v * v + Z * Z) || 1e-15, sg = (i + j) % 2 ? -1 : 1;
      // across: d/dx of 1/R summed along y; along: the same the other way; out of the sheet: the angle it fills
      hx -= (i ? -1 : 1) * (j ? -1 : 1) * lnw(v, R);
      hy -= (j ? -1 : 1) * (i ? -1 : 1) * lnw(u, R);
      hz += sg * Math.atan2(u * v, Z * R);
    }
    return add(add(mul(F.u, hx), mul(F.v, hy)), mul(F.n, hz));
  }
  // the same by summing a grid of points (for checking): force on sheet G from sheet F
  function grid(F, G, k) {
    let f = [0, 0, 0]; const dA = 4 * F.a * F.b / (k * k), dB = 4 * G.a * G.b / (k * k);
    for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) {
      const p = add(F.c, add(mul(F.u, F.a * (2 * (i + .5) / k - 1)), mul(F.v, F.b * (2 * (j + .5) / k - 1))));
      for (let m = 0; m < k; m++) for (let n = 0; n < k; n++) {
        const q = add(G.c, add(mul(G.u, G.a * (2 * (m + .5) / k - 1)), mul(G.v, G.b * (2 * (n + .5) / k - 1)))), d = sub(q, p), r = len(d);
        if (r > 1e-9) f = add(f, mul(d, dA * dB / (r * r * r)));
      }
    }
    return f;
  }
  // force on sheet G from sheet F, in newtons (JF, JG: the sheets' charge, as remanence in tesla, with its sign)
  function sheets(F, G, JF, JG) {
    const k = JF * JG / (4 * Math.PI * MU0);
    const par = Math.abs(dot(F.n, G.n)) > 1 - 1e-9, lined = par && (Math.abs(dot(F.u, G.u)) > 1 - 1e-9 || Math.abs(dot(F.u, G.v)) > 1 - 1e-9);
    if (lined) {
      const d = sub(G.c, F.c), swap = Math.abs(dot(F.u, G.u)) < .5, A = swap ? G.b : G.a, B = swap ? G.a : G.b;
      const f = ay(dot(d, F.u), dot(d, F.v), dot(d, F.n), F.a, F.b, A, B);
      return mul(add(add(mul(F.u, f[0]), mul(F.v, f[1])), mul(F.n, f[2])), k);
    }
    // at an angle: G cut into a grid of points, each pushed by F's exact field where it is
    const dist = len(sub(G.c, F.c)), size = Math.max(G.a, G.b), n = dist > 8 * size ? 1 : dist > 3 * size ? 3 : 6, dA = 4 * G.a * G.b / (n * n);
    let f = [0, 0, 0];
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const q = add(G.c, add(mul(G.u, G.a * (2 * (i + .5) / n - 1)), mul(G.v, G.b * (2 * (j + .5) / n - 1))));
      f = add(f, mul(fieldRect(F, q), dA));
    }
    return mul(f, k);
  }

  // ----- between two magnets: force on M2 and the turning about each one's middle -----
  // a magnet here: { faces (from placeFaces), x (its middle), J (remanence, tesla) }
  function pair(M1, M2) {
    let F = [0, 0, 0], T2 = [0, 0, 0], T1 = [0, 0, 0];
    for (const f of M1.faces) for (const g of M2.faces) {
      const p = sheets(f, g, M1.J * f.s, M2.J * g.s);
      F = add(F, p); T2 = add(T2, cross(sub(g.c, M2.x), p)); T1 = add(T1, cross(sub(f.c, M1.x), mul(p, -1)));
    }
    return { F, T1, T2 };
  }
  // a magnet and a thick flat sheet of steel (POINT on its surface, N its normal out toward the magnet): the pull of
  // the magnet's mirror image with its poles swapped, on the magnet
  function steel(M, point, n) {
    const mirror = p => sub(p, mul(n, 2 * dot(sub(p, point), n))), flip = v => sub(v, mul(n, 2 * dot(v, n)));
    const img = M.faces.map(f => ({ c: mirror(f.c), u: flip(f.u), v: flip(f.v), n: flip(f.n), a: f.a, b: f.b, s: -f.s }));
    let F = [0, 0, 0], T = [0, 0, 0];
    for (const g of img) for (const f of M.faces) { const p = sheets(g, f, M.J * g.s, M.J * f.s); F = add(F, p); T = add(T, cross(sub(f.c, M.x), p)); }
    return { F, T };
  }
  // a magnet's moment (A m²), for far away and for showing
  const moment = (shape, J) => J / MU0 * (shape.kind === 'disc' ? Math.PI * shape.d * shape.d / 4 : shape.w * shape.d) * shape.t;
  // the far-field pull of two magnets on one axis, pointing the same way (the dipole formula): a check, and for far apart
  const dipoleAxial = (m1, m2, z) => 3 * MU0 * m1 * m2 / (2 * Math.PI * z ** 4);
  // a disc magnet's field on its axis, Z from its face (the closed form magnet makers publish)
  const discAxis = (J, d, t, z) => { const R = d / 2; return J / 2 * ((z + t) / Math.sqrt(R * R + (z + t) ** 2) - z / Math.sqrt(R * R + z * z)); };
  // a block magnet's field on its axis
  const blockAxis = (J, w, d, t, z) => { const a = w / 2, b = d / 2, f = h => Math.atan(a * b / (h * Math.sqrt(a * a + b * b + h * h)));
    return J / Math.PI * (f(z) - f(z + t)); };

  // the dipole pull between two magnets far apart (moments M1, M2 in A m², R from 1 to 2): force on 2, turning of 2
  function dipole(m1, m2, r) {
    const d = len(r), n = mul(r, 1 / d), a = dot(m1, n), b = dot(m2, n), k = 3 * MU0 / (4 * Math.PI * d ** 4);
    const F = mul(add(add(add(mul(m2, a), mul(m1, b)), mul(n, dot(m1, m2))), mul(n, -5 * a * b)), k);
    const B = mul(sub(mul(n, 3 * a), m1), MU0 / (4 * Math.PI * d ** 3));
    return { F, T: cross(m2, B) };
  }
  // a ball of steel (soft, unsaturated) and a sheet of magnetic charge: what the sheet's charges see is the ball's image
  // charges (Kelvin's: -q a/d at a²/d from the middle, +q a/d at the middle, so the ball keeps no charge of its own)

  // ----- in a simulated world (Dynamics): magnets on bodies, steel bodies and sheets -----
  // W.addMagnet({ body, shape, grade or J, p, q }): a magnet fixed to BODY (null: fixed in the world) at P, turned Q in
  // the body's own frame (it is magnetized along its own up). W.addSteel({ body, half: [x, y, z], p, q }): a steel
  // block (BODY null: fixed), drawn on as a thick flat sheet by the face of it nearest each magnet that is over it.
  // Each magnet's force and turning (and each block's) are kept on it as .force and .torque, in newtons.
  function attach(W, D) {
    const mags = [], steels = [];
    W.magnets = mags; W.steels = steels;
    W.addMagnet = o => {
      const m = { body: o.body || null, shape: o.shape, grade: o.grade || 'N42', J: o.J ?? brOf(o.grade), p: o.p || [0, 0, 0], q: o.q || [0, 0, 0, 1],
        near: faces(o.shape, 3), some: faces(o.shape, 2), mid: faces(o.shape, 1), user: o.user, force: [0, 0, 0], torque: [0, 0, 0] };
      m.size = Math.max(o.shape.w || o.shape.d || 0, o.shape.d || 0, o.shape.t || 0); m.moment = moment(o.shape, m.J);
      if (m.body) m.body.noSleep = true; mags.push(m); return m;
    };
    W.addSteel = o => { const st = { body: o.body || null, half: o.half, p: o.p || [0, 0, 0], q: o.q || [0, 0, 0, 1], user: o.user, force: [0, 0, 0] }; steels.push(st); return st; };
    const poseOf = (b, p, q) => { if (!b) return { x: p, q }; const P = W.pose(b); return { x: add(P.x, qrot(P.q, p)), q: D.qmul(P.q, q) }; };
    // a pair's forces kept in the first one's own frame, used again while the two have not moved against each other
    // by more than a thousandth of their gap (a magnet resting on steel is worked out once, not every step)
    const memo = new Map();
    function cached(key, xa, qa, xb, qb, gap, make) {
      const iq = D.qconj(qa), rx = qrot(iq, sub(xb, xa)), rq = D.qmul(iq, qb), c = memo.get(key);
      if (c && len(sub(rx, c.rx)) < 1e-3 * Math.max(gap, 1e-3) && Math.abs(Math.abs(dot4(rq, c.rq)) - 1) < 1e-9) return c.out.map(v => qrot(qa, v));
      const out = make(); memo.set(key, { rx, rq, out: out.map(v => qrot(iq, v)) }); return out;
    }
    const dot4 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
    const kick = (b, F, T, at, h) => { if (!b) return; W.push(b, F, add(T, cross(sub(at, b.x), F)), h); };
    // steps enough that no magnet closes more than a fiftieth of its gap to another (or to steel) in one
    W.want.push(() => {
      let need = 0; const dt = W.dt;
      for (const m of mags) if (m.body) { const b = m.body; b.magAcc = b.magV ? len(sub(b.v, b.magV)) / dt : 0; b.magV = b.v.slice(); }
      for (let i = 0; i < mags.length; i++) { const A = mags[i], xa = poseOf(A.body, A.p, A.q).x, va = A.body ? A.body.v : [0, 0, 0];
        for (let j = i + 1; j < mags.length; j++) { const B = mags[j]; if (!A.body && !B.body) continue; const xb = poseOf(B.body, B.p, B.q).x, vb = B.body ? B.body.v : [0, 0, 0];
          // how fast they may be closing by the frame's end (by how fast their speeds changed over the last frame: the pull
          // itself may be held by a contact), and how small the gap may be by then
          const acc = (A.body ? A.body.magAcc || 0 : 0) + (B.body ? B.body.magAcc || 0 : 0), v = len(sub(vb, va)) + acc * dt;
          const gap = Math.max(len(sub(xb, xa)) - (A.shape.t + B.shape.t) / 2 - v * dt, 2e-4); need = Math.max(need, Math.ceil(v * dt / (gap * .02))); }
        for (const st of steels) if (A.body || st.body) { const P = poseOf(st.body, st.p, st.q), d = len(sub(xa, P.x)) - (A.shape.t / 2) - Math.min(...st.half);
          const v = len(sub(va, st.body ? st.body.v : [0, 0, 0])) + (A.body ? A.body.magAcc || 0 : 0) * dt;
          need = Math.max(need, Math.ceil(v * dt / (Math.max(d - v * dt, 2e-4) * .02))); } }
      return need;
    });
    W.forces.push(h => {
      if (!mags.length) return;
      const ps = mags.map(m => { const P = poseOf(m.body, m.p, m.q); m.force = [0, 0, 0]; m.torque = [0, 0, 0]; return { m, x: P.x, q: P.q, up: qrot(P.q, [0, 1, 0]) }; });
      const faceOf = (e, fine) => ({ faces: placeFaces(fine === true || fine === 'near' ? e.m.near : fine === 'some' ? e.m.some : e.m.mid, e.x, e.q), x: e.x, J: e.m.J });
      for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) {
        const A = ps[i], B = ps[j]; if (A.m.body && A.m.body === B.m.body) continue;
        const r = sub(B.x, A.x), d = len(r), s2 = Math.max(A.m.size, B.m.size);
        let F, T1, T2;
        if (d > 10 * s2) { const f = dipole(mul(A.up, A.m.moment), mul(B.up, B.m.moment), r), g = dipole(mul(B.up, B.m.moment), mul(A.up, A.m.moment), mul(r, -1)); F = f.F; T2 = f.T; T1 = g.T; }
        else { const fine = d < 2.5 * s2 ? 'near' : d < 5 * s2 ? 'some' : 'mid';
          [F, T1, T2] = cached(i + ':' + j, A.x, A.q, B.x, B.q, d - (A.m.shape.t + B.m.shape.t) / 2, () => { const res = pair(faceOf(A, fine), faceOf(B, fine)); return [res.F, res.T1, res.T2]; }); }
        B.m.force = add(B.m.force, F); A.m.force = sub(A.m.force, F); B.m.torque = add(B.m.torque, T2); A.m.torque = add(A.m.torque, T1);
      }
      // steel: each block's nearest face to each magnet, where the magnet is over it
      for (const st of steels) {
        const P = poseOf(st.body, st.p, st.q); st.force = [0, 0, 0];
        for (const e of ps) {
          const d = qrot(D.qconj(P.q), sub(e.x, P.x)); let best = null;
          for (let k = 0; k < 3; k++) { const out = Math.abs(d[k]) - st.half[k]; if (out < -e.m.size) continue; if (!best || out > best.out) best = { k, out, s: Math.sign(d[k]) || 1 }; }
          if (!best || best.out > 10 * e.m.size) continue;
          const o = [0, 1, 2].filter(k => k !== best.k); if (o.some(k => Math.abs(d[k]) > st.half[k] + e.m.size * .25)) continue;
          const nl = [0, 0, 0]; nl[best.k] = best.s; const n = qrot(P.q, nl), pt = add(P.x, qrot(P.q, mul(nl, st.half[best.k])));
          const [rF, rT] = cached('s' + steels.indexOf(st) + ':' + ps.indexOf(e), P.x, P.q, e.x, e.q, best.out, () => { const r = steel(faceOf(e, best.out < 2.5 * e.m.size ? 'near' : best.out < 5 * e.m.size ? 'some' : 'mid'), pt, n); return [r.F, r.T]; }), res = { F: rF, T: rT };
          e.m.force = add(e.m.force, res.F); e.m.torque = add(e.m.torque, res.T);
          if (st.body) { st.force = sub(st.force, res.F); kick(st.body, mul(res.F, -1), [0, 0, 0], sub(e.x, mul(n, 2 * dot(sub(e.x, pt), n))), h); }
        }
      }
      for (const e of ps) if (e.m.body) kick(e.m.body, e.m.force, e.m.torque, e.x, h);
    });
    return W;
  }

  const api = { MU0, GRADES, brOf, attach, dipole, faces, placeFaces, sheets, pair, steel, moment, dipoleAxial, discAxis, blockAxis, ay, grid, fieldRect };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  return api;
})();
