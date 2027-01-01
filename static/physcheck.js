// ---------- Check the physics: Riptide's simulation against answers known in advance ----------
// Each check sets up something whose answer is worked out exactly by hand or from a published closed form (a pendulum's
// period, how far a sliding box goes, a magnet's field on its axis), runs Riptide's own solver on it, and says how
// far off it came out. It is the same solver every world, part and drop test uses, so this is what a result in Riptide
// can be trusted to. Run from the palette (Check the physics) or by agents (check_physics); tests/physics_test.js runs
// it on every change. A pass means within the stated tolerance, not identical: no simulation is.
const PhysCheck = (() => {
  const D = typeof Dynamics !== 'undefined' ? Dynamics : require('./dynamics.js');
  const MG = typeof Magnets !== 'undefined' ? Magnets : require('./magnets.js');
  const g = 9.81;
  const sphere = r => [{ kind: 'sphere', r }], box = (x, y, z) => [{ kind: 'poly', poly: D.boxPoly(x / 2, y / 2, z / 2), r: 0 }];
  const W0 = (o = {}) => D.world({ dt: 1 / 60, substeps: 16, ground: null, ...o });
  const run = (W, secs, each) => { const n = Math.round(secs / W.dt); for (let i = 0; i < n; i++) { W.step(); each?.(W.time); } };
  const K = k => { let a = 1, b = Math.sqrt(1 - k * k); for (let i = 0; i < 20; i++) [a, b] = [(a + b) / 2, Math.sqrt(a * b)]; return Math.PI / (2 * a); };
  // each: [group, what, unit, tolerance (fraction, or an absolute limit for a known 0), () => [got, known, where the answer comes from]]
  const CHECKS = [
    ['Motion', 'Free fall: how far in 1 s', 'm', .002, () => { const W = W0(), b = W.addBody({ shapes: sphere(.05), x: [0, 100, 0], mass: 1, linDamp: 0, angDamp: 0 }); run(W, 1); return [100 - b.x[1], g / 2, 'd = g t² / 2']; }],
    ['Motion', 'Thrown at 45°, 10 m/s: how far it lands', 'm', .003, () => { const W = W0(), b = W.addBody({ shapes: sphere(.02), v: [10 * Math.SQRT1_2, 10 * Math.SQRT1_2, 0], mass: 1, linDamp: 0, angDamp: 0 }); let prev = b.x.slice(), land = null;
      run(W, 2, t => { if (land == null && b.x[1] < 0 && prev[1] >= 0 && t > .1) land = prev[0] + (b.x[0] - prev[0]) * prev[1] / (prev[1] - b.x[1]); prev = b.x.slice(); }); return [land, 100 / g, 'range = v² sin 2θ / g']; }],
    ['Motion', 'Spinning box, no forces: its spin kept after 10 s', 'kg m²/s', .01, () => { const W = W0({ gravity: [0, 0, 0] }), b = W.addBody({ shapes: box(.3, .2, .1), w: [10, .1, .1], mass: 1, linDamp: 0, angDamp: 0 }); b.noSleep = true;
      const L = () => { const wl = D.qrot(D.qconj(b.q), b.w), I = b.invI.map(v => 1 / v); return D.len(D.qrot(b.q, [I[0] * wl[0], I[1] * wl[1], I[2] * wl[2]])); }; const L0 = L(); run(W, 10); return [L(), L0, 'angular momentum is kept']; }],
    ...[5, 60].map(deg => ['Joints', `Pendulum 1 m, let go at ${deg}°: its period`, 's', .003, () => {
      const W = W0(), a = deg * Math.PI / 180, b = W.addBody({ shapes: sphere(.005), x: [Math.sin(a), -Math.cos(a), 0], mass: 1, linDamp: 0, angDamp: 0 }); b.noSleep = true;
      W.addJoint({ kind: 'ball', a: b, b: null, anchor: [0, 0, 0] }); const cr = []; let px = b.x[0];
      run(W, 12, t => { if (px > 0 && b.x[0] <= 0) cr.push(t - W.dt * b.x[0] / (b.x[0] - px)); px = b.x[0]; });
      return [(cr[cr.length - 1] - cr[0]) / (cr.length - 1), 4 * Math.sqrt(1 / g) * K(Math.sin(a / 2)), 'T = 4 √(L/g) K(sin θ/2)']; }]),
    ['Joints', 'Pendulum 1 m, 30°: energy kept over 12 s', 'J', .005, () => { const W = W0(), a = Math.PI / 6, b = W.addBody({ shapes: sphere(.05), x: [Math.sin(a), -Math.cos(a), 0], mass: 1, linDamp: 0, angDamp: 0 }); b.noSleep = true;
      W.addJoint({ kind: 'ball', a: b, b: null, anchor: [0, 0, 0] }); const E = () => .5 * D.dot(b.v, b.v) + .2 * .05 * .05 * D.dot(b.w, b.w) + g * (b.x[1] + 1), E0 = E(); run(W, 12); return [E(), E0, 'no friction: energy is kept']; }],
    ['Joints', 'Spring 100 N/m with 1 kg: its period', 's', .003, () => { const W = W0({ gravity: [0, 0, 0] }), b = W.addBody({ shapes: sphere(.01), x: [.6, 0, 0], mass: 1, linDamp: 0, angDamp: 0 }); b.noSleep = true;
      W.addJoint({ kind: 'spring', a: b, b: null, anchor: [.6, 0, 0], anchorB: [0, 0, 0], length: .5, k: 100 }); const cr = []; let px = .1;
      run(W, 6.3, t => { const x = b.x[0] - .5; if (px > 0 && x <= 0) cr.push(t); px = x; }); return [(cr[cr.length - 1] - cr[0]) / (cr.length - 1), 2 * Math.PI * Math.sqrt(1 / 100), 'T = 2π √(m/k)']; }],
    ['Joints', 'Spring: its swing after 10 periods', 'm', .02, () => { const W = W0({ gravity: [0, 0, 0] }), b = W.addBody({ shapes: sphere(.01), x: [.6, 0, 0], mass: 1, linDamp: 0, angDamp: 0 }); b.noSleep = true;
      W.addJoint({ kind: 'spring', a: b, b: null, anchor: [.6, 0, 0], anchorB: [0, 0, 0], length: .5, k: 100 }); let amp = 0; run(W, 6.3, t => { if (t > 5.67) amp = Math.max(amp, Math.abs(b.x[0] - .5)); }); return [amp, .1, 'no damping: the swing is kept']; }],
    ['Joints', 'Motor holding a 2 kg, 1 m arm level: its torque', 'N m', .01, () => { const W = W0(), b = W.addBody({ shapes: box(1, .05, .05), x: [.5, 0, 0], mass: 2, linDamp: 0, angDamp: 0 });
      const j = W.addJoint({ kind: 'hinge', a: b, b: null, anchor: [0, 0, 0], axis: [0, 0, 1], target: 0, stiffness: 1 }); run(W, 2); return [Math.abs(j.torque), 2 * g * .5, 'τ = m g L / 2']; }],
    ['Contacts', 'Box sliding at 4 m/s, friction 0.5: where it stops', 'm', .02, () => { const W = W0({ ground: 0 }); W.groundFriction = .5; W.groundBounce = 0;
      const b = W.addBody({ shapes: box(.2, .2, .2), x: [0, .1, 0], v: [4, 0, 0], mass: 1, friction: .5, bounce: 0, linDamp: 0, angDamp: 0 }); run(W, 2); return [b.x[0], 16 / (2 * .5 * g), 'd = v² / (2 μ g)']; }],
    ...[[35, 'slides down in 1 s'], [20, 'stays put for 2 s']].map(([deg, what]) => ['Contacts', `Box on a ${deg}° slope, friction 0.5: ${what}`, 'm', deg === 20 ? -.001 : .02, () => {
      const W = W0(), a = deg * Math.PI / 180, q = D.qaxis([0, 0, 1], a), n = [-Math.sin(a), Math.cos(a), 0]; W.groundFriction = .5;
      W.addBody({ shapes: box(20, 1, 4), x: D.mul(n, -.5), q, fixed: true, friction: .5, bounce: 0 });
      const b = W.addBody({ shapes: box(.2, .2, .2), x: D.mul(n, .1), q, mass: 1, friction: .5, bounce: 0, linDamp: 0, angDamp: 0 }), x0 = b.x.slice(); run(W, deg === 20 ? 2 : 1);
      const d = -D.dot(D.sub(b.x, x0), [Math.cos(a), Math.sin(a), 0]); return deg === 20 ? [d, 0, 'held: tan 20° is under the friction'] : [d, .5 * g * (Math.sin(a) - .5 * Math.cos(a)), 'd = g (sin θ − μ cos θ) t² / 2']; }]),
    ['Contacts', 'Ball rolling down a 20° slope: how far in 1 s', 'm', .02, () => { const W = W0(), a = 20 * Math.PI / 180, q = D.qaxis([0, 0, 1], a), n = [-Math.sin(a), Math.cos(a), 0];
      W.addBody({ shapes: box(20, 1, 4), x: D.mul(n, -.5), q, fixed: true, friction: 1, bounce: 0 });
      const b = W.addBody({ shapes: sphere(.1), x: D.mul(n, .1), mass: 1, friction: 1, bounce: 0, linDamp: 0, angDamp: 0 }), x0 = b.x.slice(); run(W, 1);
      return [-D.dot(D.sub(b.x, x0), [Math.cos(a), Math.sin(a), 0]), .5 * 5 / 7 * g * Math.sin(a), 'a = 5/7 g sin θ (a solid ball rolls)']; }],
    ['Contacts', 'Ball dropped 1 m, bounce 0.5: how high it comes back', 'm', .03, () => { const W = W0({ ground: 0 }); W.groundBounce = 0;
      const b = W.addBody({ shapes: sphere(.05), x: [0, 1.05, 0], mass: .1, bounce: .5, friction: .5, linDamp: 0, angDamp: 0 }); let hit = false, top = 0;
      run(W, 1.5, () => { if (b.v[1] > 0) hit = true; if (hit) top = Math.max(top, b.x[1] - .05); }); return [top, .25, 'h = e² h₀']; }],
    ['Contacts', 'Equal balls meeting head on, bounce 1: the hit one moves at', 'm/s', .02, () => { const W = W0({ gravity: [0, 0, 0] });
      W.addBody({ shapes: sphere(.05), v: [2, 0, 0], mass: 1, bounce: 1, linDamp: 0, angDamp: 0 }); const b = W.addBody({ shapes: sphere(.05), x: [.3, 0, 0], mass: 1, bounce: 1, linDamp: 0, angDamp: 0 }); run(W, .5); return [b.v[0], 2, 'momentum and energy are kept']; }],
    ['Contacts', 'Stack of 10 boxes: furthest any moves in 5 s', 'mm', -2, () => { const W = W0({ ground: 0 }), bs = [];
      for (let i = 0; i < 10; i++) bs.push(W.addBody({ shapes: box(.1, .1, .1), x: [0, .05 + i * .1, 0], mass: .5, friction: .6, bounce: 0 })); run(W, 5);
      return [1000 * Math.max(...bs.map((b, i) => Math.hypot(b.x[0], b.x[1] - (.05 + i * .1), b.x[2]))), 0, 'a stack at rest stays put']; }],
    // magnets
    ...[.5, 5, 30].map(z => ['Magnets', `Disc magnet 10 × 5 mm, N42: field on its axis ${z} mm out`, 'T', .005, () => fieldCheck({ kind: 'disc', d: .01, t: .005 }, z / 1000, MG.discAxis(MG.brOf('N42'), .01, .005, z / 1000), 'B = Br/2 [(z+L)/√(R²+(z+L)²) − z/√(R²+z²)]')]),
    ...[1, 20].map(z => ['Magnets', `Block magnet 20 × 10 × 5 mm, N42: field on its axis ${z} mm out`, 'T', .005, () => fieldCheck({ kind: 'block', w: .02, d: .01, t: .005 }, z / 1000, MG.blockAxis(MG.brOf('N42'), .02, .01, .005, z / 1000), 'B = Br/π [atan(ab/(z√(a²+b²+z²))) − …]')]),
    ['Magnets', 'Two 10 × 5 mm discs 100 mm apart: their pull', 'mN', .01, () => { const s = { kind: 'disc', d: .01, t: .005 }, J = MG.brOf('N42'), m = MG.moment(s, J); return [twoDiscs(.1) * 1000, MG.dipoleAxial(m, m, .105) * 1000, 'F = 3 μ0 m² / (2π z⁴), far apart']; }],
    ['Magnets', 'Two 10 × 5 mm discs 3 mm apart: their pull', 'N', .015, () => [twoDiscs(.003), polarDiscs(.003), 'a fine sum over the true discs']],
    ['Magnets', 'Disc let go 20 mm from another: its energy on arrival', 'J', .03, () => { const s = { kind: 'disc', d: .01, t: .005 }, J = MG.brOf('N42'), W = D.world({ dt: 1 / 240, substeps: 16, gravity: [0, 0, 0], ground: null }); MG.attach(W, D);
      W.addMagnet({ body: null, shape: s, J }); const b = W.addBody({ shapes: [{ kind: 'poly', poly: D.cylPoly(.005, .005, .005, 32), r: 0 }], x: [0, .025, 0], mass: .003, linDamp: 0, angDamp: 0 }); W.addMagnet({ body: b, shape: s, J });
      for (let i = 0; i < 4000 && b.x[1] - .005 > .005; i++) W.step(); const ge = b.x[1] - .005; let work = 0; const N = 400; for (let i = 0; i < N; i++) work += twoDiscs(ge + (.02 - ge) * (i + .5) / N) * (.02 - ge) / N;
      return [.5 * .003 * D.dot(b.v, b.v), work, 'the work its pull did on the way']; }],
    ['Magnets', 'Magnet on a rod held up by a repelling one: where it rests', 'mm', .01, () => { const s = { kind: 'disc', d: .01, t: .005 }, J = MG.brOf('N42'), m = .06, W = D.world({ dt: 1 / 120, substeps: 16, ground: null }); MG.attach(W, D);
      W.addMagnet({ body: null, shape: s, J, q: [1, 0, 0, 0] }); const b = W.addBody({ shapes: [{ kind: 'poly', poly: D.cylPoly(.005, .005, .005, 32), r: 0 }], x: [0, .03, 0], mass: m, linDamp: 0, angDamp: 0 }); W.addMagnet({ body: b, shape: s, J });
      W.addJoint({ kind: 'slider', a: b, b: null, anchor: b.x.slice(), axis: [0, 1, 0] }); for (let i = 0; i < 900; i++) { W.step(); b.v = b.v.map(v => v * .97); }
      let lo = .0001, hi = .05; for (let i = 0; i < 40; i++) { const x = (lo + hi) / 2; if (twoDiscs(x) > m * g) lo = x; else hi = x; } return [(b.x[1] - .005) * 1000, (lo + hi) / 2 * 1000, 'where the push equals its weight']; }],
  ];
  // the field of a magnet's sheets at a point on its axis, from the force on a tiny probe there
  function fieldCheck(shape, z, known, src) {
    const J = MG.brOf('N42'), fs = MG.placeFaces(MG.faces(shape, 6), [0, 0, 0], [0, 0, 0, 1]), a = 1e-5, probe = { c: [0, shape.t / 2 + z, 0], u: [1, 0, 0], v: [0, 0, 1], n: [0, 1, 0], a, b: a };
    let f = 0; for (const s of fs) f += MG.sheets(s, probe, J * s.s, 1)[1];
    return [f * MG.MU0 / (4 * a * a), known, src];
  }
  function twoDiscs(gap) { const s = { kind: 'disc', d: .01, t: .005 }, J = MG.brOf('N42'), m = x => ({ faces: MG.placeFaces(MG.faces(s, 3), [0, x, 0], [0, 0, 0, 1]), x: [0, x, 0], J }); return -MG.pair(m(0), m(.005 + gap)).F[1]; }
  function polarDiscs(gap, n = 30) { const R = .005, t = .005, J = MG.brOf('N42'), pts = [];
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const r = R * Math.sqrt((i + .5) / n), th = 2 * Math.PI * (j + .5) / n; pts.push([r * Math.cos(th), r * Math.sin(th)]); }
    const q = J / MG.MU0 * Math.PI * R * R / pts.length; let F = 0;
    for (const [z1, s1] of [[t, 1], [0, -1]]) for (const [z2, s2] of [[2 * t + gap, 1], [t + gap, -1]]) for (const p of pts) for (const r of pts) { const dz = z2 - z1, dx = r[0] - p[0], dy = r[1] - p[1]; F += s1 * s2 * q * q * dz / Math.pow(dx * dx + dy * dy + dz * dz, 1.5); }
    return -MG.MU0 / (4 * Math.PI) * F; }

  // run them all (or those whose name has ONLY in it): [{ group, what, unit, got, known, source, off (%), ok }]
  function runAll(only) {
    const out = [];
    for (const [group, what, unit, tol, fn] of CHECKS) {
      if (only && !what.toLowerCase().includes(String(only).toLowerCase())) continue;
      let got, known, src; try { [got, known, src] = fn(); } catch (e) { out.push({ group, what, unit, got: null, known: null, source: String(e.message || e), off: null, ok: false }); continue; }
      const absolute = tol < 0, off = absolute ? null : Math.abs(got - known) / Math.abs(known) * 100, ok = absolute ? Math.abs(got - known) <= -tol : off <= tol * 100 + 1e-9;
      out.push({ group, what, unit, got: +(+got).toPrecision(5), known: +(+known).toPrecision(5), source: src, off: off == null ? null : +off.toFixed(off < .1 ? 3 : 2), within: absolute ? `${-tol} ${unit}` : `${+(tol * 100).toFixed(1)}%`, ok });
    }
    return out;
  }

  // ----- in the app: the palette command, a window with the table, and agents -----
  if (typeof window !== 'undefined' && typeof COMMANDS !== 'undefined') {
    const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
    const show = () => {
      document.querySelector('.physcheck')?.remove();
      const w = document.createElement('div'); w.className = 'modal-wrap physcheck';
      w.innerHTML = `<div class="modal pc"><div class="hd">Check the physics</div><p class="pc-lead">Running Riptide's solver on things whose answers are known in advance…</p><div class="pc-body"></div><div class="acts"><button class="btn" data-x>Close</button></div></div>`;
      document.body.appendChild(w); w.querySelector('[data-x]').onclick = () => w.remove();
      setTimeout(() => {
        const rows = runAll(), ok = rows.filter(r => r.ok).length;
        w.querySelector('.pc-lead').textContent = `${ok} of ${rows.length} come out within their tolerance. The same solver runs every world, part and drop test.`;
        let h = '<table><tr><th>What</th><th>Riptide</th><th>Known</th><th>Off by</th><th></th></tr>', last = '';
        for (const r of rows) { if (r.group !== last) { h += `<tr class="g"><td colspan="5">${esc(r.group)}</td></tr>`; last = r.group; }
          h += `<tr title="${esc(r.source)}"><td>${esc(r.what)}</td><td>${esc(r.got)} ${esc(r.unit)}</td><td>${esc(r.known)} ${esc(r.unit)}</td><td>${r.off == null ? '' : r.off + '%'}</td><td class="${r.ok ? 'ok' : 'no'}">${r.ok ? 'Pass' : 'Off'}</td></tr>`; }
        w.querySelector('.pc-body').innerHTML = h + '</table><p class="note">Hover a row for where its answer comes from. A pass means within its tolerance, not the same: no simulation is. Real parts also differ from their drawings, materials from their data sheets, and magnets within their grade.</p>';
      }, 50);
    };
    const css = document.createElement('style');
    css.textContent = `.physcheck .pc{width:min(820px,92vw);max-height:86vh;display:flex;flex-direction:column;gap:12px;padding:18px}
.physcheck .pc-body{overflow:auto}.physcheck table{width:100%;border-collapse:collapse;font-size:12.5px}
.physcheck th,.physcheck td{text-align:left;padding:6px 8px;border-bottom:1px solid rgba(255,255,255,.07)}.physcheck th{color:var(--mut,#999);font-weight:500}
.physcheck tr.g td{padding-top:14px;font-weight:600;color:var(--mut,#aaa);border-bottom:none}.physcheck td.ok{color:#58c27d}.physcheck td.no{color:#e0655a}
.physcheck .note{margin-top:10px}.physcheck .acts{display:flex;gap:8px;justify-content:flex-start}`;
    document.head.appendChild(css);
    COMMANDS.push({ group: '3D', label: 'Check the physics against known answers', keys: [], run: show });
    if (typeof LIVE !== 'undefined') LIVE.ops.check_physics = a => { const rows = runAll(a?.only); return { passed: rows.filter(r => r.ok).length, of: rows.length, checks: rows }; };
  }
  const api = { CHECKS, runAll };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  return api;
})();
