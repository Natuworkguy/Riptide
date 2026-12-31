// Rules: a 3D world's props told what to do when something happens, for games and walk-throughs with no code. In the
// scene editor, pick a prop and add a rule under Rules: When (you come near it, you walk away from it, you press E by
// it, the walk starts, some seconds after the start, every few seconds, or a count reaching a number), Then one or
// more things to do, each after a wait if you like: move a prop (this one or any other) to a place near where it was
// built over some seconds, turn it, hide it, show it, say some words, add to or set a count (shown in a corner), take
// you to a prop, or end the walk as a win or a loss. A gate that rises when you press E by a lever, a lift that goes up
// and comes back, coins that count to a door that opens at five, a timer that ends the run. Rules work in the Walk view
// (Shift V) and in a world exported as a game. Every walk starts afresh, and the props themselves never change.
// A prop can also move by itself (Moves by itself, under Rules): a guard walks its route and chases you when it
// sees you (in front of it, near enough, nothing in the way, or close enough to hear you behind it), loses you when
// you get out of sight for a while and goes back to its round; a chaser roams and comes for you from any side; others
// run from you, follow you about or wander. It goes round walls, keeps to the ground, and when it catches you you
// lose, go back to the start, or its own rules say what happens (It sees you and It catches you are two more Whens).
// Health: a prop set to Hurts you (under In Walk) takes some of your health when you touch it, a Health pickup gives
// some back, and a Checkpoint is where you come back to, full again, when your health runs out (or you lose, if a
// prop that hurts says so); a guard or chaser can hurt you rather than end the walk. Health shows as hearts.
// Agents use set_rules and set_mind, and set_behaviour for what hurts, heals and saves.
const Rules = (() => {
  const M = World.M;
  const WHEN = [['near', 'You come near'], ['leave', 'You walk away'], ['press', 'You press E'], ['start', 'The walk starts'], ['after', 'After a wait'], ['every', 'Every so often'], ['count', 'A count reaches'], ['sees', 'It sees you'], ['caught', 'It catches you']];
  const DO = [['move', 'Move'], ['turn', 'Turn'], ['hide', 'Hide'], ['show', 'Show'], ['toggle', 'Show or hide'], ['say', 'Say'], ['add', 'Add to a count'], ['set', 'Set a count'], ['teleport', 'Take you to'], ['back', 'Back to the start'], ['hurt', 'Take health'], ['heal', 'Give health'], ['win', 'Win'], ['lose', 'Lose']];
  const MINDS = [['', 'No'], ['guard', 'A guard on a round'], ['chaser', 'A chaser'], ['flee', 'Runs from you'], ['follow', 'Follows you'], ['wander', 'Wanders about']];
  const CATCH = [['lose', 'You lose'], ['back', 'Back to the start'], ['hurt', 'Takes health'], ['rules', 'Only its rules']];
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

  // ----- the engine: it uses nothing of the editor's, so an exported game page carries the same one -----
  // ITEMS: [{ id, name, node, base: { p, q, v }, rules, act }]; HOOKS: say(text, secs), end(win, text), teleport(at)
  function engine(T, M) {
    let R = null;
    const up = new T.Vector3(0, 1, 0), ease = u => u * u * (3 - 2 * u);
    const lerpAt = (a, b, t0, d, t) => { const u = d > 0 ? Math.min(1, Math.max(0, (t - t0) / d)) : 1, e = ease(u); return Array.isArray(a) ? a.map((v, i) => v + (b[i] - v) * e) : a + (b - a) * e; };
    const offOf = s => lerpAt(s.from, s.to, s.mt, s.md, R.t), angOf = s => lerpAt(s.a0, s.a1, s.at, s.ad, R.t);
    const find = (it, target) => target == null || target === '' ? it : R.by.get(String(target)) || R.by.get('name:' + String(target).toLowerCase()) || null;
    // offsets are kept in the world's own units; the prop's parent may count in others (a game page's world is scaled)
    const tmp = new T.Vector3(), scaleOf = n => n?.parent ? (n.parent.updateMatrixWorld(true), n.parent.getWorldScale(tmp).x || 1) : 1;
    function where(it, out = new T.Vector3()) {
      const s = R.st.get(it), o = offOf(s), k = scaleOf(it.node), a = s.ai ? s.ai.p : [0, 0, 0]; out.set(it.base.p.x + (o[0] + a[0]) / k, it.base.p.y + (o[1] + a[1]) / k, it.base.p.z + (o[2] + a[2]) / k);
      if (it.node?.parent) out.applyMatrix4(it.node.parent.matrixWorld); return out;
    }
    function start(items, hooks) {
      R = { t: 0, items, hooks: hooks || {}, by: new Map(), st: new Map(), counts: new Map(), queue: [], inside: new Map(), fired: new Set(), last: new Map(), ended: false, home: null, maxHealth: 0, hurtAt: -9, taken: new Set(), cp: null };
      for (const it of items) { R.by.set(String(it.id), it); if (it.name) R.by.set('name:' + String(it.name).toLowerCase(), it);
        R.st.set(it, { from: [0, 0, 0], to: [0, 0, 0], mt: 0, md: 0, a0: 0, a1: 0, at: 0, ad: 0, hid: null }); }
      for (const it of items) if (it.mind?.kind) wake(it);
      // health: once anything can hurt you, you start full
      const hurts = items.filter(it => ['hazard', 'heal'].includes(it.hp?.kind) || it.mind?.onCatch === 'hurt' || (it.rules || []).some(r => (r.do || []).some(a => a.act === 'hurt' || a.act === 'heal')));
      if (hurts.length) { R.maxHealth = Math.max(1, ...hurts.map(it => Math.round(+it.hp?.health || 0)).filter(Boolean), 3); R.counts.set('Health', R.maxHealth); R.outLose = hurts.some(it => it.hp?.out === 'lose'); }
      for (const it of items) (it.rules || []).forEach((r, k) => { if (r.when === 'start') fire(it, r, k); });
      drain();
    }
    function fire(it, r, k) {
      const key = it.id + '/' + k; if (r.once && R.fired.has(key)) return; R.fired.add(key);
      for (const a of r.do || []) R.queue.push({ at: R.t + Math.max(0, +a.after || 0), it, a });
      R.queue.sort((x, y) => x.at - y.at);
    }
    function count(name, v) {
      const was = R.counts.get(name) || 0; R.counts.set(name, v);
      for (const it of R.items) (it.rules || []).forEach((r, k) => { if (r.when !== 'count' || String(r.count || 'Score') !== name) return; const n = +r.reach || 0; if ((was < n && v >= n) || (was > n && v <= n)) fire(it, r, k); });
    }
    function run(it, a) {
      if (R.ended) return; const tg = find(it, a.target), s = tg && R.st.get(tg), secs = Math.max(0, +a.secs || 0);
      switch (a.act) {
        case 'move': if (s) { s.from = offOf(s); s.to = [+a.x || 0, +a.y || 0, +a.z || 0].map(v => v * M); s.mt = R.t; s.md = secs; } break;
        case 'turn': if (s) { s.a0 = angOf(s); s.a1 = (+a.deg || 0) * Math.PI / 180; s.at = R.t; s.ad = secs; } break;
        case 'hide': if (s) s.hid = true; break;
        case 'show': if (s) s.hid = false; break;
        case 'toggle': if (s) s.hid = !(s.hid ?? !tg.base.v); break;
        case 'say': R.hooks.say?.(String(a.text || ''), secs || 3); break;
        case 'add': { const n = String(a.count || 'Score'); count(n, (R.counts.get(n) || 0) + (a.amount == null || a.amount === '' ? 1 : +a.amount || 0)); break; }
        case 'set': { const n = String(a.count || 'Score'); count(n, +a.amount || 0); break; }
        case 'teleport': if (tg) R.hooks.teleport?.(where(tg)); break;
        case 'hurt': hurt(a.amount == null || a.amount === '' ? 1 : +a.amount || 0); break;
        case 'heal': heal(a.amount == null || a.amount === '' ? 1 : +a.amount || 0); break;
        case 'back': if (R.home) { R.hooks.teleport?.(R.home.clone()); for (const x of R.items) { const A = R.st.get(x).ai; if (A && (x.mind.kind === 'guard' || x.mind.kind === 'chaser')) { A.state = 'back'; A.caught = R.t; A.can = false; } } } break;
        case 'win': case 'lose': R.ended = true; R.hooks.end?.(a.act === 'win', String(a.text || (a.act === 'win' ? 'You win' : 'Try again'))); break;
      }
    }
    // ----- props that move by themselves -----
    const box = new T.Box3(), v3 = new T.Vector3(), wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
    function wake(it) {
      const q = it.base.q.clone(); if (it.node?.parent) { it.node.parent.updateMatrixWorld(true); q.premultiply(it.node.parent.getWorldQuaternion(new T.Quaternion())); }
      const f = new T.Vector3(0, 0, 1).applyQuaternion(q); it.yaw0 = Math.atan2(f.x, f.z) + (+it.mind.face || 0) * Math.PI / 180;
      const at = where(it, new T.Vector3()); box.setFromObject(it.node); const sz = box.getSize(v3);
      it.bottom = box.isEmpty() ? 0 : at.y - box.min.y; it.hgt = Math.max(.3 * M, box.isEmpty() ? M : sz.y); it.rad = Math.max(.2 * M, box.isEmpty() ? .3 * M : Math.max(sz.x, sz.z) / 2);
      it.floor0 = R.hooks.floor?.(at.x, at.y - it.bottom, at.z, it.node) ?? null; it.home = [at.x, at.z];
      const route = (Array.isArray(it.mind.route) && it.mind.route.length ? it.mind.route : [[0, 0]]).map(r => [at.x + (+r[0] || 0) * M, at.z + (+r[1] || 0) * M]);
      R.st.get(it).ai = { p: [0, 0, 0], yaw: 0, state: 'calm', seen: -1e9, last: null, wp: route.length > 1 ? 1 : 0, route, wait: 0, caught: -1e9, goal: null, look: 0, can: false, stuck: 0, prev: null, roamAt: 0 };
    }
    const num = (v, d) => v == null || v === '' || !Number.isFinite(+v) ? d : +v;
    function think(it, dt, feet) {
      const s = R.st.get(it), A = s.ai, m = it.mind; if (!A || s.hid === true || (s.hid == null && !it.base.v)) return;
      const kind = m.kind, hunts = kind === 'guard' || kind === 'chaser', walk = Math.max(.1, num(m.walk, 1.4)) * M, run = Math.max(.1, num(m.run, kind === 'flee' ? 3.8 : 3.4)) * M;
      const sight = Math.max(.5, num(m.sight, kind === 'flee' ? 6 : 12)) * M, fov = Math.max(10, Math.min(360, num(m.fov, kind === 'guard' ? 120 : 360))), hear = Math.max(0, num(m.hear, 2.5)) * M;
      const reach = Math.max(.3, num(m.catch, .9)) * M, forget = Math.max(.5, num(m.forget, 4)), roam = Math.max(0, num(m.roam, kind === 'wander' ? 6 : kind === 'chaser' ? 4 : 0)) * M;
      const at = where(it, new T.Vector3()), dx = feet.x - at.x, dz = feet.z - at.z, d = Math.hypot(dx, dz), level = Math.abs(feet.y - (at.y - it.bottom)) <= 2.5 * M;
      // seeing you, ten times a second: near enough, in front of it or close enough to hear, and nothing in the way
      A.look -= dt;
      if (A.look <= 0 && kind !== 'wander') { A.look = .1; let can = d <= sight && level;
        if (can && hunts && d > hear) can = Math.abs(wrap(Math.atan2(dx, dz) - (it.yaw0 + A.yaw))) * 2 <= fov * Math.PI / 180;
        if (can && hunts && R.hooks.clear) can = R.hooks.clear(new T.Vector3(at.x, at.y - it.bottom + it.hgt * .85, at.z), new T.Vector3(feet.x, feet.y + 1.5 * M, feet.z), it.node) !== false;
        A.can = can; }
      let goal = null, speed = walk, stop = .15 * M;
      if (hunts) {
        if (A.can && R.t - A.caught > 2) { A.seen = R.t; A.last = [feet.x, feet.z]; if (A.state !== 'chase') { A.state = 'chase'; for (const [k, r] of (it.rules || []).entries()) if (r.when === 'sees') fire(it, r, k); } }
        else if (A.state === 'chase' && R.t - A.seen > forget) A.state = 'back';
        if (A.state === 'chase') { goal = A.can ? [feet.x, feet.z] : A.last; speed = run; stop = A.can ? 0 : .3 * M;
          if (A.can && d <= reach && level) { A.caught = R.t; A.state = 'back'; A.can = false; caught(it); return; }
          // at the last place it saw you: it looks about
          if (!A.can && Math.hypot(A.last[0] - at.x, A.last[1] - at.z) < .4 * M) { A.yaw += 1.6 * dt; goal = null; } }
      } else if (kind === 'flee') { if (A.can) { A.state = 'chase'; const k = 1 / Math.max(1e-6, d); goal = [at.x - dx * k * 4 * M, at.z - dz * k * 4 * M]; speed = run; } else if (A.state === 'chase') A.state = 'calm'; }
      else if (kind === 'follow') { const keep = Math.max(1, num(m.near, 2.5)) * M; if (d > keep && level) { goal = [feet.x, feet.z]; stop = keep * .8; speed = d > keep * 2 ? run : walk; } }
      if (!goal && A.state === 'back') { const r = A.route[A.wp] || it.home; goal = kind === 'guard' ? r : it.home; if (Math.hypot(goal[0] - at.x, goal[1] - at.z) < .3 * M) A.state = 'calm'; }
      if (!goal && A.state === 'calm') {
        if (kind === 'guard' && A.route.length > 1) { if (A.wait > 0) A.wait -= dt; else { const r = A.route[A.wp]; if (Math.hypot(r[0] - at.x, r[1] - at.z) < .3 * M) { A.wp = (A.wp + 1) % A.route.length; A.wait = Math.max(0, num(m.pause, 1)); } else goal = r; } }
        else if (roam > 0 && kind !== 'follow') { if (!A.goal || R.t >= A.roamAt && Math.hypot(A.goal[0] - at.x, A.goal[1] - at.z) < .3 * M) { const a = Math.random() * Math.PI * 2, rr = roam * Math.sqrt(Math.random()); A.goal = [it.home[0] + Math.sin(a) * rr, it.home[1] + Math.cos(a) * rr]; A.roamAt = R.t + 1 + Math.random() * 2; }
          if (R.t >= A.roamAt - 1) goal = A.goal; }
      }
      if (!goal) return;
      const gx = goal[0] - at.x, gz = goal[1] - at.z, gd = Math.hypot(gx, gz); if (gd <= stop) return;
      // it turns to face where it goes, then walks; a wall in the way is walked along to one side until it is past
      // its end (the side towards where it is going, kept while it is in the way), and grazed walls are slid along
      const foot = new T.Vector3(at.x, at.y - it.bottom, at.z); let want = Math.atan2(gx, gz);
      if (R.hooks.ahead) {
        if (A.sideUntil > R.t) want = A.sideAng;
        else { const probe = new T.Vector3(Math.sin(want), 0, Math.cos(want)).multiplyScalar(.3 * M), n = R.hooks.ahead(foot, probe, it.node, it.rad, it.hgt);
          if (n && -(probe.x * n.x + probe.z * n.z) / probe.length() > .6) {
            const side = A.side || ((gx * -n.z + gz * n.x) >= 0 ? 1 : -1); let tx = -n.z * side, tz = n.x * side;
            if (R.hooks.ahead(foot, new T.Vector3(tx, 0, tz).multiplyScalar(.5 * M), it.node, it.rad, it.hgt)) { tx = -tx; tz = -tz; A.side = -side; } else A.side = side;
            A.sideAng = Math.atan2(tx, tz); A.sideUntil = R.t + 1.2; want = A.sideAng;
          } else A.side = 0; }
      }
      const diff = wrap(want - (it.yaw0 + A.yaw)), rate = (speed > walk ? 7 : 3.5) * dt; A.yaw += Math.max(-rate, Math.min(rate, diff));
      const f = it.yaw0 + A.yaw, go = Math.min(gd - stop, speed * dt) * Math.max(0, Math.cos(diff)); if (go <= 0) return;
      const mv = new T.Vector3(Math.sin(f) * go, 0, Math.cos(f) * go);
      if (R.hooks.ahead) for (let k = 0; k < 2; k++) { const n = R.hooks.ahead(foot, mv, it.node, it.rad, it.hgt); if (!n) break; const into = mv.x * n.x + mv.z * n.z; if (into < 0) { mv.x -= n.x * into; mv.z -= n.z * into; } else break; }
      A.p[0] += mv.x; A.p[2] += mv.z;
      if (it.floor0 != null && R.hooks.floor) { const fy = R.hooks.floor(at.x + mv.x, at.y - it.bottom + .6 * M, at.z + mv.z, it.node); if (fy != null && Number.isFinite(fy)) A.p[1] = fy - it.floor0; }
      // a guard that can't get to the next point of its round goes on to the one after
      if (kind === 'guard' && A.state === 'calm') { A.stuck = mv.length() < go * .2 ? A.stuck + dt : 0; if (A.stuck > 1.5) { A.stuck = 0; A.wp = (A.wp + 1) % A.route.length; } }
    }
    // health taken and given; at none, back to the last checkpoint full again (or the walk is lost)
    function heal(n) { if (!R.maxHealth) R.maxHealth = 3; count('Health', Math.min(R.maxHealth, (R.counts.get('Health') ?? R.maxHealth) + n)); }
    function hurt(n) {
      if (!R.maxHealth) { R.maxHealth = 3; R.counts.set('Health', 3); }
      const h = Math.max(0, (R.counts.get('Health') ?? R.maxHealth) - n); count('Health', h); R.hurtAt = R.t; R.hooks.hurt?.(n, h);
      if (h <= 0 && !R.ended) { if (R.outLose) R.queue.unshift({ at: R.t, it: R.items[0], a: { act: 'lose', text: 'Out of health' } });
        else { R.queue.unshift({ at: R.t, it: R.items[0], a: { act: 'back' } }, { at: R.t, it: R.items[0], a: { act: 'say', text: R.cp ? 'Back to the checkpoint' : 'Back to the start', secs: 2 } }); count('Health', R.maxHealth); } }
    }
    function caught(it) {
      const how = it.mind.onCatch || 'lose', rs = (it.rules || []).map((r, k) => [r, k]).filter(([r]) => r.when === 'caught');
      for (const [r, k] of rs) fire(it, r, k);
      if (how === 'lose' && !R.queue.some(q => q.it === it && (q.a.act === 'lose' || q.a.act === 'win'))) R.queue.unshift({ at: R.t, it, a: { act: 'lose', text: it.mind.text || 'Caught' } });
      else if (how === 'back') R.queue.unshift({ at: R.t, it, a: { act: 'back' } }, { at: R.t, it, a: { act: 'say', text: it.mind.text || 'Caught', secs: 2 } });
      else if (how === 'hurt') hurt(Math.max(1, Math.round(+it.mind.damage || 1)));
    }
    function drain() { while (R.queue.length && R.queue[0].at <= R.t + 1e-9 && !R.ended) { const q = R.queue.shift(); run(q.it, q.a); } }
    // each step of the walk: who is near what, the clocks, what was pressed
    function step(dt, feet, pressed) {
      if (!R || R.ended) return; R.t += dt; const at = new T.Vector3(); if (!R.home) R.home = feet.clone();
      for (const it of R.items) if (it.mind?.kind) think(it, dt, feet);
      for (const it of R.items) { const k = it.hp?.kind; if (k !== 'hazard' && k !== 'checkpoint' && k !== 'heal') continue; const s = R.st.get(it); if (s.hid === true) continue;
        // touching: the feet within its box, widened by Near on each side
        where(it, at); box.setFromObject(it.node); if (box.isEmpty()) continue; const pad = Math.max(0, num(it.hp.near, k === 'hazard' ? .2 : .5)) * M;
        if (feet.x < box.min.x - pad || feet.x > box.max.x + pad || feet.z < box.min.z - pad || feet.z > box.max.z + pad || feet.y < box.min.y - .5 * M || feet.y > box.max.y + .6 * M) continue;
        if (k === 'hazard' && R.t - R.hurtAt >= 1) hurt(Math.max(1, Math.round(+it.hp.damage || 1)));
        else if (k === 'checkpoint' && R.cp !== it.id) { R.cp = it.id; R.home = new T.Vector3(at.x, feet.y, at.z); if (R.maxHealth) count('Health', R.maxHealth); R.hooks.say?.(it.hp.text || 'Checkpoint', 2); }
        else if (k === 'heal' && !R.taken.has(it.id) && R.maxHealth && (R.counts.get('Health') ?? 0) < R.maxHealth) { R.taken.add(it.id); s.hid = true; heal(Math.max(1, Math.round(+it.hp.amount || 1))); } }
      for (const it of R.items) (it.rules || []).forEach((r, k) => {
        const key = it.id + '/' + k;
        if (r.when === 'near' || r.when === 'leave' || r.when === 'press') {
          where(it, at); const d = Math.hypot(feet.x - at.x, feet.z - at.z), inside = d <= Math.max(.2, +r.near || 2) * M && Math.abs(feet.y - at.y) <= 2.5 * M, was = R.inside.get(key) || false;
          R.inside.set(key, inside);
          if (r.when === 'near' && inside && !was) fire(it, r, k);
          else if (r.when === 'leave' && !inside && was) fire(it, r, k);
          else if (r.when === 'press' && inside && pressed) fire(it, r, k);
        } else if (r.when === 'after') { if (!R.fired.has(key) && R.t >= Math.max(0, +r.secs || 0)) fire(it, { ...r, once: true }, k); }
        else if (r.when === 'every') { const p = Math.max(.1, +r.secs || 1), l = R.last.get(key) ?? 0; if (R.t - l >= p) { R.last.set(key, R.t); fire(it, { ...r, once: false }, k); } }
      });
      drain();
    }
    // the props where the rules have them: HAS_OWN marks a node that something else (a door) has already placed this frame
    function place() {
      if (!R) return;
      for (const it of R.items) { const n = it.node; if (!n) continue; const s = R.st.get(it), o = offOf(s), a = angOf(s);
        if (!it.act) { n.position.copy(it.base.p); n.quaternion.copy(it.base.q); n.visible = it.base.v; }
        const A = s.ai, ox = o[0] + (A ? A.p[0] : 0), oy = o[1] + (A ? A.p[1] : 0), oz = o[2] + (A ? A.p[2] : 0), yaw = a + (A ? A.yaw : 0);
        if (ox || oy || oz) { const k = scaleOf(n); n.position.add(new T.Vector3(ox / k, oy / k, oz / k)); }
        if (yaw) n.quaternion.premultiply(new T.Quaternion().setFromAxisAngle(up, yaw));
        if (s.hid != null) n.visible = !s.hid; }
    }
    // what the screen shows: a press to make nearby, the counts
    function hint(feet) {
      if (!R || R.ended) return null; const at = new T.Vector3();
      for (const it of R.items) for (const r of it.rules || []) if (r.when === 'press') { where(it, at); if (Math.hypot(feet.x - at.x, feet.z - at.z) <= Math.max(.2, +r.near || 2) * M && Math.abs(feet.y - at.y) <= 2.5 * M) return it.name || 'it'; }
      return null;
    }
    const alert = () => { if (!R || R.ended) return null; let out = null; for (const it of R.items) { const A = R.st.get(it).ai; if (A && A.state === 'chase' && (it.mind.kind === 'guard' || it.mind.kind === 'chaser')) { if (A.can) return 'seen'; out = 'search'; } } return out; };
    const minds = () => R ? R.items.filter(it => R.st.get(it).ai).map(it => { const A = R.st.get(it).ai, w = where(it, new T.Vector3()); return { id: it.id, name: it.name, state: A.state, sees: A.can, at: [w.x / M, w.z / M] }; }) : [];
    return { start, step, place, hint, alert, minds, get maxHealth() { return R?.maxHealth || 0; }, get hurtAt() { return R ? R.t - R.hurtAt : 99; }, get counts() { return R ? [...R.counts] : []; }, get time() { return R?.t || 0; }, get ended() { return !!R?.ended; }, get on() { return !!R; }, stop() { R = null; } };
  }

  // ----- in the editor's Walk view -----
  const E = engine(window.RiptideThree, M);
  let started = false, pressed = false, said = null, endCard = null, el = null, its = [], lastB = null;
  const objs = () => SceneEd.layer?.p?.objects || [];
  const flat = (list = objs(), out = []) => { for (const P of list || []) { if (P && !P.hidden) out.push(P); if (P?.children?.length) flat(P.children, out); } return out; };
  const nodeOf = (B, P) => { let hit = null; B?.props?.traverse(n => { if (!hit && n.userData.partId === P.id && !n.isMesh) hit = n; }); return hit; };
  const baseOf = n => (n.userData.base ||= { p: n.position.clone(), q: n.quaternion.clone(), v: n.visible });
  const HEALTH_ACTS = ['hazard', 'checkpoint', 'heal'];
  const anyRules = () => flat().some(P => P.rules?.length || P.mind?.kind || HEALTH_ACTS.includes(P.act?.kind));
  // the props the rules speak of: those with rules and every prop a rule names
  function items(B) {
    const ps = flat(), out = [], named = new Set();
    for (const P of ps) for (const r of P.rules || []) for (const a of r.do || []) if (a.target != null && a.target !== '') named.add(String(a.target).toLowerCase());
    for (const P of ps) { if (!P.rules?.length && !P.mind?.kind && !HEALTH_ACTS.includes(P.act?.kind) && !named.has(String(P.id).toLowerCase()) && !named.has(String(P.name || '').toLowerCase())) continue;
      const n = nodeOf(B, P); if (!n) continue; out.push({ id: P.id, name: P.name || P.type, node: n, base: baseOf(n), rules: P.rules || [], act: !!P.act?.kind && !HEALTH_ACTS.includes(P.act.kind), hp: HEALTH_ACTS.includes(P.act?.kind) ? P.act : null, mind: P.mind?.kind ? P.mind : null }); }
    return out;
  }
  addEventListener('keydown', e => { if (e.code === 'KeyE' && SceneEd.open_ && SceneEd.api?.view === 'walk' && started) pressed = true; }, true);
  // what a prop that moves by itself sees and bumps into: the stage's props and land, not itself
  const T3 = window.RiptideThree, ray = new T3.Raycaster(), DOWN = new T3.Vector3(0, -1, 0);
  const solidsOf = () => [lastB?.props, ...(lastB?.members || []), ...(lastB?.solid || [])].filter(Boolean);
  const showing = o => { for (let q = o; q; q = q.parent) if (!q.visible || q.userData?.guide) return false; return true; };
  const within = (o, n) => { for (let q = o; q; q = q.parent) if (q === n) return true; return false; };
  function hitFrom(o, d, far, self) { ray.set(o, d); ray.far = far; return ray.intersectObjects(solidsOf(), true).find(h => h.object.isMesh && showing(h.object) && !within(h.object, self)) || null; }
  const looks = {
    clear: (a, b, self) => { const d = b.clone().sub(a), L = d.length(); return L < 1e-6 || !hitFrom(a, d.multiplyScalar(1 / L), L, self); },
    ahead: (foot, mv, self, rad, hgt) => { const L = mv.length(); if (L < 1e-9) return null; const dir = mv.clone().multiplyScalar(1 / L); let best = null;
      for (const h of [Math.min(.4 * M, hgt * .4), Math.min(1.1 * M, hgt * .85)]) { const x = hitFrom(foot.clone().setY(foot.y + h), dir, L + rad + .05 * M, self); if (x && x.face && (!best || x.distance < best.distance)) best = x; }
      if (!best) return null; const n = best.face.normal.clone().transformDirection(best.object.matrixWorld); n.y = 0; return n.lengthSq() ? n.normalize() : null; },
    floor: (x, y, z, self) => { const h = hitFrom(new T3.Vector3(x, y, z), DOWN, 60 * M, self); return h ? h.point.y : 0; },
  };
  function staged(B, view) {
    if (view !== 'walk') { lastB = B; routes(B); return; }
    clearRoutes();
    if (!started && anyRules()) { started = true; said = null; endCard = null;
      lastB = B; E.start(its = items(B), { ...looks, say: (text, secs) => { said = { text, until: performance.now() + secs * 1000 }; }, end: (win, text) => { endCard = { win, text, secs: E.time }; hud(); },
        teleport: at => { const cam = SceneEd.api?.cam; if (cam) cam.position.set(at.x, at.y + 1.7 * M, at.z); } }); }
    if (!started) return;
    // a rebuilt stage has new nodes: the rules follow them
    if (B !== lastB) { lastB = B; for (const it of its) { const n = nodeOf(B, { id: it.id }); if (n) { it.node = n; it.base = baseOf(n); } } }
    E.place();
  }
  function walked(feet, walker, dt) { if (!started) return; E.step(dt, feet, pressed); pressed = false; E.place(); hud(feet); }
  function hud(feet) {
    const vp = SceneEd.wrap?.querySelector('.vp'); if (!vp) return;
    if (!el || !vp.contains(el)) { el = document.createElement('div'); el.className = 'rulehud'; vp.appendChild(el); }
    if (!started) { el.hidden = true; return; }
    const parts = [], cs = E.counts, now = performance.now(), h = feet && E.hint(feet);
    const al = E.alert(); if (al && !endCard) parts.push(`<div class="rh-alert ${al}">${al === 'seen' ? 'Spotted' : 'Searching'}</div>`);
    const mh = E.maxHealth, hearts = v => `<span class="rh-hearts${E.hurtAt < .4 ? ' hit' : ''}">${'♥'.repeat(Math.max(0, Math.min(mh, v)))}<i>${'♥'.repeat(Math.max(0, mh - v))}</i></span>`;
    if (cs.length) parts.push(`<div class="rh-counts">${cs.map(([n, v]) => n === 'Health' && mh ? hearts(v) : `<span>${esc(n)}: ${esc(v)}</span>`).join('')}</div>`);
    if (h && !endCard) parts.push(`<div class="rh-hint"><b>E</b> ${esc(h)}</div>`);
    if (said && said.until > now && !endCard) parts.push(`<div class="rh-say">${esc(said.text)}</div>`);
    if (endCard) parts.push(`<div class="rh-end ${endCard.win ? 'win' : 'lose'}"><b>${esc(endCard.text)}</b><span>${Math.floor(endCard.secs / 60)}:${String(Math.floor(endCard.secs % 60)).padStart(2, '0')}</span></div>`);
    el.innerHTML = parts.join(''); el.hidden = !parts.length;
  }
  // a guard's round, drawn in the build view (a guide, so never in the film)
  let drawn = [];
  function clearRoutes() { for (const o of drawn) { o.parent?.remove(o); o.traverse(x => x.geometry?.dispose()); } drawn = []; }
  function routes(B) {
    clearRoutes(); if (!B?.props || !SceneEd.open_) return;
    for (const P of flat()) { const r = P.mind?.kind === 'guard' && Array.isArray(P.mind.route) ? P.mind.route : null; if (!r || r.length < 2) continue;
      const n = nodeOf(B, P); if (!n) continue; n.updateMatrixWorld(true); const bx = new T3.Box3().setFromObject(n), w = n.getWorldPosition(new T3.Vector3()), y = (bx.isEmpty() ? w.y : bx.min.y) + .04 * M;
      const pts = [...r, r[0]].map(q => new T3.Vector3(w.x + (+q[0] || 0) * M, y, w.z + (+q[1] || 0) * M));
      const line = new T3.Line(new T3.BufferGeometry().setFromPoints(pts), new T3.LineBasicMaterial({ color: SceneEd.selected?.id === P.id ? 0xffb020 : 0xc89040, depthTest: false, transparent: true, opacity: .9 }));
      let root = B.props; while (root.parent) root = root.parent;
      line.renderOrder = 999; line.userData.guide = true; root.add(line); drawn.push(line);
      for (const q of pts.slice(0, -1)) { const dot = new T3.Mesh(new T3.SphereGeometry(.09 * M, 10, 8), new T3.MeshBasicMaterial({ color: 0xffb020, depthTest: false })); dot.position.copy(q); dot.renderOrder = 999; dot.userData.guide = true; line.add(dot); }
    }
  }
  function view(v) { started = false; pressed = false; said = null; endCard = null; lastB = null; its = []; E.stop(); if (el) el.hidden = true; }

  // ----- the inspector: a prop's rules -----
  const pick = (name, v, opts, attrs) => `<select ${attrs}>${opts.map(([k, l]) => `<option value="${esc(k)}"${String(v ?? '') === String(k) ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  const num = (lab, v, attrs, step = .5) => `<label class="f"><span>${lab}</span><input type="number" step="${step}" value="${esc(v)}" ${attrs}></label>`;
  const txt = (lab, v, attrs, ph = '') => `<label class="f wide"><span>${lab}</span><input type="text" value="${esc(v)}" placeholder="${esc(ph)}" ${attrs}></label>`;
  // a prop that moves by itself: what kind, and the settings that kind uses
  const routeText = r => (Array.isArray(r) ? r : []).map(q => `${+q[0] || 0} ${+q[1] || 0}`).join(', ');
  const parseRoute = t => String(t || '').split(/[,;]/).map(x => x.trim().split(/\s+/).map(Number)).filter(q => q.length >= 2 && q.every(Number.isFinite)).map(q => [q[0], q[1]]);
  function mindHTML(P) {
    const m = P.mind || {}, k = m.kind || '', A = f => `data-mind="${f}"`;
    let h = `<div class="hd">Moves by itself</div><label class="f wide"><span>Moves</span>${pick('kind', k, MINDS, A('kind'))}</label>`;
    if (!k) return h + `<p class="note">A guard walks a round and chases you when it sees you; a chaser comes for you from any side. Others run from you, follow you or wander, in the Walk view and an exported game.</p>`;
    h += `<div class="rule">`;
    if (k === 'guard') h += txt('Round m', routeText(m.route || [[0, 0], [6, 0]]), A('route'), 'across along, across along');
    if (k !== 'guard' && k !== 'follow') h += num('Roams m', m.roam ?? (k === 'wander' ? 6 : k === 'chaser' ? 4 : 0), A('roam'));
    if (k !== 'flee') h += num('Walks m/s', m.walk ?? 1.4, A('walk'), .1);
    if (k !== 'wander') h += num('Runs m/s', m.run ?? (k === 'flee' ? 3.8 : 3.4), A('run'), .1);
    if (k === 'guard' || k === 'chaser' || k === 'flee') h += num(k === 'flee' ? 'Runs from m' : 'Sees m', m.sight ?? (k === 'flee' ? 6 : 12), A('sight'));
    if (k === 'guard' || k === 'chaser') h += num('View °', m.fov ?? (k === 'guard' ? 120 : 360), A('fov'), 10) + num('Hears m', m.hear ?? 2.5, A('hear')) + num('Catches m', m.catch ?? .9, A('catch'), .1) + num('Forgets s', m.forget ?? 4, A('forget'))
      + `<label class="f wide"><span>On a catch</span>${pick('onCatch', m.onCatch || 'lose', CATCH, A('onCatch'))}</label>` + (m.onCatch === 'hurt' ? num('Takes hearts', m.damage ?? 1, A('damage'), 1) : m.onCatch === 'rules' ? '' : txt('Says', m.text ?? '', A('text'), 'Caught'));
    if (k === 'guard') h += num('Waits s', m.pause ?? 1, A('pause'));
    if (k === 'follow') h += num('Keeps near m', m.near ?? 2.5, A('near'));
    h += num('Front °', m.face ?? 0, A('face'), 15) + `</div>`;
    return h;
  }
  function inspector(P) {
    if (!P || ['camera', 'light'].includes(P.type)) return '';
    const others = [['', 'This prop'], ...flat().filter(Q => Q.id !== P.id && Q.type !== 'camera' && Q.type !== 'light').map(Q => [String(Q.id), Q.name || Q.type])];
    let h = mindHTML(P) + `<div class="hd">Rules</div>`;
    (P.rules || []).forEach((r, k) => {
      const A = `data-rule="%" data-r="${k}"`, a = s => A.replace('%', s);
      h += `<div class="rule"><label class="f wide"><span>When</span>${pick('when', r.when, WHEN, a('when'))}</label>`;
      if (['near', 'leave', 'press'].includes(r.when)) h += num('Near m', r.near ?? 2, a('near'));
      if (r.when === 'after' || r.when === 'every') h += num('Seconds', r.secs ?? (r.when === 'every' ? 5 : 10), a('secs'));
      if (r.when === 'count') h += txt('Count', r.count ?? 'Score', a('count')) + num('Reaches', r.reach ?? 5, a('reach'), 1);
      if (!['start', 'after', 'count'].includes(r.when)) h += `<label class="f chk"><span>Only once</span><input type="checkbox"${r.once ? ' checked' : ''} ${a('once')}></label>`;
      (r.do || []).forEach((d, j) => {
        const B = `data-rule="%" data-r="${k}" data-a="${j}"`, b = s => B.replace('%', s);
        h += `<div class="ract"><label class="f wide"><span>${j ? 'Then also' : 'Then'}</span>${pick('act', d.act, DO, b('act'))}</label>`;
        const tg = d.target == null || d.target === '' ? '' : String(flat().find(Q => String(Q.id) === String(d.target) || Q.name === d.target)?.id ?? d.target);
        if (['move', 'turn', 'hide', 'show', 'toggle', 'teleport'].includes(d.act)) h += `<label class="f wide"><span>Which</span>${pick('target', tg, others, b('target'))}</label>`;
        if (d.act === 'move') h += num('Across m', d.x ?? 0, b('x')) + num('Up m', d.y ?? 0, b('y')) + num('Along m', d.z ?? 0, b('z'));
        if (d.act === 'turn') h += num('To °', d.deg ?? 90, b('deg'), 5);
        if (d.act === 'move' || d.act === 'turn') h += num('Over s', d.secs ?? 1, b('secs'));
        if (d.act === 'say') h += txt('Words', d.text ?? '', b('text'), 'What it says') + num('For s', d.secs ?? 3, b('secs'));
        if (d.act === 'add' || d.act === 'set') h += txt('Count', d.count ?? 'Score', b('count')) + num(d.act === 'add' ? 'Add' : 'To', d.amount ?? (d.act === 'add' ? 1 : 0), b('amount'), 1);
        if (d.act === 'hurt' || d.act === 'heal') h += num('Hearts', d.amount ?? 1, b('amount'), 1);
        if (d.act === 'win' || d.act === 'lose') h += txt('Says', d.text ?? '', b('text'), d.act === 'win' ? 'You win' : 'Try again');
        h += num('Wait s', d.after ?? 0, b('after')) + `<div class="acts"><button class="tb small" data-rule-dela="${k}:${j}">Take this out</button></div></div>`;
      });
      h += `<div class="acts"><button class="tb small" data-rule-adda="${k}">+ Then also</button><button class="tb small" data-rule-del="${k}">Remove the rule</button></div></div>`;
    });
    h += `<div class="acts"><button class="tb small" data-rule-add="1">+ Add a rule</button></div>`;
    if (!(P.rules || []).length) h += `<p class="note">Make this prop do something when you come near, press E by it, or a count reaches a number, in the Walk view and in an exported game.</p>`;
    return h;
  }
  function input(i, P) {
    if (i.dataset.mind) { const f = i.dataset.mind;
      if (f === 'kind') { if (i.value) { P.mind = { ...(P.mind || {}), kind: i.value }; if (i.value === 'guard' && !P.mind.route) P.mind.route = [[0, 0], [6, 0]]; } else delete P.mind; SceneEd.refreshUI(); }
      else if (P.mind) { if (f === 'route') P.mind.route = parseRoute(i.value); else if (f === 'onCatch' || f === 'text') { P.mind[f] = i.value; if (f === 'onCatch') SceneEd.refreshUI(); } else { const v = +i.value; if (Number.isFinite(v)) P.mind[f] = v; } }
      return true; }
    const f = i.dataset.rule; if (!f) return false;
    const r = P.rules?.[+i.dataset.r]; if (!r) return true; const o = i.dataset.a != null ? r.do?.[+i.dataset.a] : r; if (!o) return true;
    if (f === 'once') o.once = i.checked; else if (['when', 'act', 'target', 'text', 'count'].includes(f)) { o[f] = i.value; if (f === 'target' && i.value && !Number.isNaN(+i.value)) o.target = +i.value; }
    else { const v = +i.value; if (Number.isFinite(v)) o[f] = v; }
    return true;
  }
  function click(b) {
    const P = SceneEd.selected; if (!P) return false; const d = b.dataset;
    if (d.ruleAdd) (P.rules ||= []).push({ when: 'press', near: 2, do: [{ act: 'say', text: 'Hello' }] });
    else if (d.ruleAdda != null) P.rules?.[+d.ruleAdda]?.do.push({ act: 'move', y: 2, secs: 1 });
    else if (d.ruleDel != null) { P.rules.splice(+d.ruleDel, 1); if (!P.rules.length) delete P.rules; }
    else if (d.ruleDela) { const [k, j] = d.ruleDela.split(':').map(Number); P.rules?.[k]?.do.splice(j, 1); }
    else return false;
    refresh(); SceneEd.refreshUI(); return true;
  }
  SceneEd.extras.push({ staged, walked, view, inspector, input, click });
  document.head.appendChild(Object.assign(document.createElement('style'), { textContent: `
.sced .insp .rule{margin:8px 0 12px;padding:10px 12px;border:1px solid var(--line);border-radius:8px}
.sced .insp .rule .ract{margin:10px 0 0;padding:10px 0 0;border-top:1px solid var(--line)}
.sced .insp .rule .acts{margin-top:10px}
.sced .insp .f.chk input{flex:none;width:16px;height:16px;margin:0;padding:0}
.rulehud{position:absolute;inset:0;pointer-events:none;z-index:4;font-family:Inter,sans-serif}
.rulehud .rh-counts{position:absolute;top:54px;right:14px;display:flex;flex-direction:column;gap:6px;align-items:flex-end}
.rulehud .rh-counts span{padding:6px 10px;border-radius:6px;background:rgba(0,0,0,.55);color:#fff;font-size:13px;font-weight:600}
.rulehud .rh-hearts{color:#ff4d5e!important;font-size:16px!important;letter-spacing:2px}.rulehud .rh-hearts i{font-style:normal;color:rgba(255,255,255,.25)}.rulehud .rh-hearts.hit{background:rgba(190,30,40,.8)!important}
.rulehud .rh-hint{position:absolute;bottom:110px;left:50%;transform:translateX(-50%);display:flex;gap:8px;align-items:center;padding:8px 12px;border-radius:8px;background:rgba(0,0,0,.6);color:#fff;font-size:14px}
.rulehud .rh-hint b{display:inline-grid;place-items:center;width:22px;height:22px;border-radius:5px;background:#fff;color:#111;font-size:13px}
.rulehud .rh-say{position:absolute;bottom:56px;left:50%;transform:translateX(-50%);max-width:70%;padding:10px 16px;border-radius:8px;background:rgba(0,0,0,.65);color:#fff;font-size:15px;line-height:1.4;text-align:center}
.rulehud .rh-end{position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);display:flex;flex-direction:column;align-items:center;gap:8px;padding:20px 28px;border-radius:10px;background:rgba(0,0,0,.7);color:#fff}
.rulehud .rh-alert{position:absolute;top:54px;left:50%;transform:translateX(-50%);padding:6px 12px;border-radius:6px;background:rgba(0,0,0,.6);color:#fff;font-size:13px;font-weight:700;letter-spacing:.02em}
.rulehud .rh-alert.seen{background:rgba(190,30,40,.85)}
.rulehud .rh-end b{font-size:24px}.rulehud .rh-end span{font-size:14px;color:#ddd}` }));

  // ----- agents -----
  LIVE.ops.set_rules = a => {
    const L = S.layers.find(l => l.type === 'world' && (a?.layer == null || String(l.id) === String(a.layer) || l.name === a.layer)); if (!L) throw new Error('There is no 3D world');
    const ps = []; (function walk(xs) { for (const P of xs || []) { ps.push(P); walk(P.children); } })(L.p.objects);
    const P = ps.find(q => String(q.id) === String(a?.prop) || q.name === a?.prop); if (!P) throw new Error(`No prop ${JSON.stringify(a?.prop)} in ${L.name}`);
    const rules = Array.isArray(a.rules) ? a.rules : []; const W = new Set(WHEN.map(w => w[0])), D = new Set(DO.map(d => d[0]));
    for (const r of rules) { if (!W.has(r.when)) throw new Error(`when is ${[...W].join(', ')}`); if (!Array.isArray(r.do) || !r.do.length) throw new Error('each rule needs a do list');
      for (const d of r.do) { if (!D.has(d.act)) throw new Error(`act is ${[...D].join(', ')}`); if (d.target != null && d.target !== '' && !ps.some(q => String(q.id) === String(d.target) || q.name === d.target)) throw new Error(`No prop ${JSON.stringify(d.target)} to act on`); } }
    if (rules.length) { P.rules = JSON.parse(JSON.stringify(rules)); for (const r of P.rules) for (const d of r.do) if (d.target != null && d.target !== '') d.target = ps.find(q => String(q.id) === String(d.target) || q.name === d.target).id; }
    else delete P.rules;
    commit(); refresh(true); if (SceneEd.open_) SceneEd.refreshUI();
    return { ok: true, prop: P.id, name: P.name || P.type, rules: (P.rules || []).length };
  };
  LIVE.ops.set_mind = a => {
    const L = S.layers.find(l => l.type === 'world' && (a?.layer == null || String(l.id) === String(a.layer) || l.name === a.layer)); if (!L) throw new Error('There is no 3D world');
    const ps = []; (function walk(xs) { for (const P of xs || []) { ps.push(P); walk(P.children); } })(L.p.objects);
    const P = ps.find(q => String(q.id) === String(a?.prop) || q.name === a?.prop); if (!P) throw new Error(`No prop ${JSON.stringify(a?.prop)} in ${L.name}`);
    if (!P.id) World.ensureIds?.([P]);
    const kind = a.kind ?? 'guard'; if (!['none', ...MINDS.map(m => m[0]).filter(Boolean)].includes(kind)) throw new Error(`kind is ${MINDS.map(m => m[0]).filter(Boolean).join(', ')} or none`);
    if (kind === 'none') delete P.mind;
    else {
      const m = { kind };
      if (a.route != null) { if (!Array.isArray(a.route) || a.route.some(q => !Array.isArray(q) || q.length < 2 || !q.every(v => Number.isFinite(+v)))) throw new Error('route is a list of [across, along] points in metres from where the prop stands'); m.route = a.route.map(q => [+q[0], +q[1]]); }
      else if (kind === 'guard') m.route = [[0, 0], [6, 0]];
      if (a.on_catch != null) { if (!CATCH.some(c => c[0] === a.on_catch)) throw new Error(`on_catch is ${CATCH.map(c => c[0]).join(', ')}`); m.onCatch = a.on_catch; }
      for (const [k, f] of [['walk', 'walk'], ['run', 'run'], ['sight', 'sight'], ['fov', 'fov'], ['hear', 'hear'], ['catch', 'catch'], ['forget', 'forget'], ['roam', 'roam'], ['pause', 'pause'], ['near', 'near'], ['face', 'face'], ['damage', 'damage']])
        if (a[k] != null) { const v = +a[k]; if (!Number.isFinite(v) || (k !== 'face' && v < 0)) throw new Error(`${k} is a number`); m[f] = v; }
      if (a.text != null) m.text = String(a.text);
      P.mind = m;
    }
    commit(); refresh(true); if (SceneEd.open_) SceneEd.refreshUI();
    return { ok: true, prop: P.id, name: P.name || P.type, mind: P.mind || null };
  };
  return { engine, WHEN, DO, MINDS, E };
})();
