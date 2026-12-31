// Rules: a 3D world's props told what to do when something happens, for games and walk-throughs with no code. In the
// scene editor, pick a prop and add a rule under Rules: When (you come near it, you walk away from it, you press E by
// it, the walk starts, some seconds after the start, every few seconds, or a count reaching a number), Then one or
// more things to do, each after a wait if you like: move a prop (this one or any other) to a place near where it was
// built over some seconds, turn it, hide it, show it, say some words, add to or set a count (shown in a corner), take
// you to a prop, or end the walk as a win or a loss. A gate that rises when you press E by a lever, a lift that goes up
// and comes back, coins that count to a door that opens at five, a timer that ends the run. Rules work in the Walk view
// (Shift V) and in a world exported as a game. Every walk starts afresh, and the props themselves never change.
// Agents use set_rules.
const Rules = (() => {
  const M = World.M;
  const WHEN = [['near', 'You come near'], ['leave', 'You walk away'], ['press', 'You press E'], ['start', 'The walk starts'], ['after', 'After a wait'], ['every', 'Every so often'], ['count', 'A count reaches']];
  const DO = [['move', 'Move'], ['turn', 'Turn'], ['hide', 'Hide'], ['show', 'Show'], ['toggle', 'Show or hide'], ['say', 'Say'], ['add', 'Add to a count'], ['set', 'Set a count'], ['teleport', 'Take you to'], ['win', 'Win'], ['lose', 'Lose']];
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
      const s = R.st.get(it), o = offOf(s), k = scaleOf(it.node); out.set(it.base.p.x + o[0] / k, it.base.p.y + o[1] / k, it.base.p.z + o[2] / k);
      if (it.node?.parent) out.applyMatrix4(it.node.parent.matrixWorld); return out;
    }
    function start(items, hooks) {
      R = { t: 0, items, hooks: hooks || {}, by: new Map(), st: new Map(), counts: new Map(), queue: [], inside: new Map(), fired: new Set(), last: new Map(), ended: false };
      for (const it of items) { R.by.set(String(it.id), it); if (it.name) R.by.set('name:' + String(it.name).toLowerCase(), it);
        R.st.set(it, { from: [0, 0, 0], to: [0, 0, 0], mt: 0, md: 0, a0: 0, a1: 0, at: 0, ad: 0, hid: null }); }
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
      for (const it of R.items) (it.rules || []).forEach((r, k) => { if (r.when !== 'count' || String(r.count || 'Score') !== name) return; const n = +r.reach || 0; if (was < n && v >= n) fire(it, r, k); });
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
        case 'win': case 'lose': R.ended = true; R.hooks.end?.(a.act === 'win', String(a.text || (a.act === 'win' ? 'You win' : 'Try again'))); break;
      }
    }
    function drain() { while (R.queue.length && R.queue[0].at <= R.t + 1e-9 && !R.ended) { const q = R.queue.shift(); run(q.it, q.a); } }
    // each step of the walk: who is near what, the clocks, what was pressed
    function step(dt, feet, pressed) {
      if (!R || R.ended) return; R.t += dt; const at = new T.Vector3();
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
        if (o[0] || o[1] || o[2]) { const k = scaleOf(n); n.position.add(new T.Vector3(o[0] / k, o[1] / k, o[2] / k)); }
        if (a) n.quaternion.premultiply(new T.Quaternion().setFromAxisAngle(up, a));
        if (s.hid != null) n.visible = !s.hid; }
    }
    // what the screen shows: a press to make nearby, the counts
    function hint(feet) {
      if (!R || R.ended) return null; const at = new T.Vector3();
      for (const it of R.items) for (const r of it.rules || []) if (r.when === 'press') { where(it, at); if (Math.hypot(feet.x - at.x, feet.z - at.z) <= Math.max(.2, +r.near || 2) * M && Math.abs(feet.y - at.y) <= 2.5 * M) return it.name || 'it'; }
      return null;
    }
    return { start, step, place, hint, get counts() { return R ? [...R.counts] : []; }, get time() { return R?.t || 0; }, get ended() { return !!R?.ended; }, get on() { return !!R; }, stop() { R = null; } };
  }

  // ----- in the editor's Walk view -----
  const E = engine(window.RiptideThree, M);
  let started = false, pressed = false, said = null, endCard = null, el = null, its = [], lastB = null;
  const objs = () => SceneEd.layer?.p?.objects || [];
  const flat = (list = objs(), out = []) => { for (const P of list || []) { if (P && !P.hidden) out.push(P); if (P?.children?.length) flat(P.children, out); } return out; };
  const nodeOf = (B, P) => { let hit = null; B?.props?.traverse(n => { if (!hit && n.userData.partId === P.id && !n.isMesh) hit = n; }); return hit; };
  const baseOf = n => (n.userData.base ||= { p: n.position.clone(), q: n.quaternion.clone(), v: n.visible });
  const anyRules = () => flat().some(P => P.rules?.length);
  // the props the rules speak of: those with rules and every prop a rule names
  function items(B) {
    const ps = flat(), out = [], named = new Set();
    for (const P of ps) for (const r of P.rules || []) for (const a of r.do || []) if (a.target != null && a.target !== '') named.add(String(a.target).toLowerCase());
    for (const P of ps) { if (!P.rules?.length && !named.has(String(P.id).toLowerCase()) && !named.has(String(P.name || '').toLowerCase())) continue;
      const n = nodeOf(B, P); if (!n) continue; out.push({ id: P.id, name: P.name || P.type, node: n, base: baseOf(n), rules: P.rules || [], act: !!P.act?.kind }); }
    return out;
  }
  addEventListener('keydown', e => { if (e.code === 'KeyE' && SceneEd.open_ && SceneEd.api?.view === 'walk' && started) pressed = true; }, true);
  function staged(B, view) {
    if (view !== 'walk') return;
    if (!started && anyRules()) { started = true; said = null; endCard = null;
      lastB = B; E.start(its = items(B), { say: (text, secs) => { said = { text, until: performance.now() + secs * 1000 }; }, end: (win, text) => { endCard = { win, text, secs: E.time }; hud(); },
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
    if (cs.length) parts.push(`<div class="rh-counts">${cs.map(([n, v]) => `<span>${esc(n)}: ${esc(v)}</span>`).join('')}</div>`);
    if (h && !endCard) parts.push(`<div class="rh-hint"><b>E</b> ${esc(h)}</div>`);
    if (said && said.until > now && !endCard) parts.push(`<div class="rh-say">${esc(said.text)}</div>`);
    if (endCard) parts.push(`<div class="rh-end ${endCard.win ? 'win' : 'lose'}"><b>${esc(endCard.text)}</b><span>${Math.floor(endCard.secs / 60)}:${String(Math.floor(endCard.secs % 60)).padStart(2, '0')}</span></div>`);
    el.innerHTML = parts.join(''); el.hidden = !parts.length;
  }
  function view(v) { started = false; pressed = false; said = null; endCard = null; lastB = null; its = []; E.stop(); if (el) el.hidden = true; }

  // ----- the inspector: a prop's rules -----
  const pick = (name, v, opts, attrs) => `<select ${attrs}>${opts.map(([k, l]) => `<option value="${esc(k)}"${String(v ?? '') === String(k) ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  const num = (lab, v, attrs, step = .5) => `<label class="f"><span>${lab}</span><input type="number" step="${step}" value="${esc(v)}" ${attrs}></label>`;
  const txt = (lab, v, attrs, ph = '') => `<label class="f wide"><span>${lab}</span><input type="text" value="${esc(v)}" placeholder="${esc(ph)}" ${attrs}></label>`;
  function inspector(P) {
    if (!P || ['camera', 'light'].includes(P.type)) return '';
    const others = [['', 'This prop'], ...flat().filter(Q => Q.id !== P.id && Q.type !== 'camera' && Q.type !== 'light').map(Q => [String(Q.id), Q.name || Q.type])];
    let h = `<div class="hd">Rules</div>`;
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
.rulehud .rh-hint{position:absolute;bottom:110px;left:50%;transform:translateX(-50%);display:flex;gap:8px;align-items:center;padding:8px 12px;border-radius:8px;background:rgba(0,0,0,.6);color:#fff;font-size:14px}
.rulehud .rh-hint b{display:inline-grid;place-items:center;width:22px;height:22px;border-radius:5px;background:#fff;color:#111;font-size:13px}
.rulehud .rh-say{position:absolute;bottom:56px;left:50%;transform:translateX(-50%);max-width:70%;padding:10px 16px;border-radius:8px;background:rgba(0,0,0,.65);color:#fff;font-size:15px;line-height:1.4;text-align:center}
.rulehud .rh-end{position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);display:flex;flex-direction:column;align-items:center;gap:8px;padding:20px 28px;border-radius:10px;background:rgba(0,0,0,.7);color:#fff}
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
  return { engine, WHEN, DO, E };
})();
