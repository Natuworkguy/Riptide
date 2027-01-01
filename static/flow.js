// Text that flows on: give a wrapped text a Box height, and the words that do not fit go on into another text layer,
// box to box, as a magazine or a brochure carries an article across columns and pages. The next box takes the words
// in its own font, size and width, and can flow on again. Pick two texts and right-click (or the palette) to send the
// first one's words on into the second; Stop flowing on brings them back. The last box shows a red mark while words
// are still left over. Agents use text_flow.
const Flow = (() => {
  Object.assign(DEFAULTS, { flowH: 0, flowTo: null, flowFrom: null, flowKeep: false });
  Object.assign(LABEL, { flowH: 'Box height', flowKeep: 'Keep lines together' });
  if (PROPS.text && !PROPS.text.includes('flowH')) PROPS.text.splice(PROPS.text.indexOf('wrapW') + 1, 0, 'flowH', 'flowKeep');
  for (const g of GROUPS) if (g[0] === 'Text' && !g[1].includes('flowH')) g[1].splice(g[1].indexOf('wrapW') + 1, 0, 'flowH', 'flowKeep');
  (window.FLAGS || (window.FLAGS = new Set())).add('flowKeep');
  window.PROP_SHOW = window.PROP_SHOW || {};
  PROP_SHOW.flowH = (L, o) => +o.wrapW > 0 && !o.words;
  // keep lines together: no paragraph's first line left alone at a box's foot, none's last line alone at the next
  // box's top, and a short one-line paragraph (a heading) never ending a box while more follows
  PROP_SHOW.flowKeep = (L, o) => +o.wrapW > 0 && +o.flowH > 0 && !o.words;
  // a box that only takes words from another shows no Text of its own to edit
  const prevText = PROP_SHOW.text; PROP_SHOW.text = (L, o) => !from(L) && (!prevText || prevText(L, o));

  const byId = id => id == null ? null : S.layers.find(l => l.id === +id);
  // the box this one's words come from, while it still sends them here
  function from(L) { const A = byId(L?.p?.flowFrom); return A && A.type === 'text' && +A.p.flowTo === L.id ? A : null; }
  function to(L) { const B = byId(L?.p?.flowTo); return B && B.type === 'text' && +B.p.flowFrom === L.id ? B : null; }
  // the whole run of boxes, first to last
  function chain(L) { let A = L; const seen = new Set([A.id]); while (from(A) && !seen.has(from(A).id)) { A = from(A); seen.add(A.id); }
    const out = [A]; let B = A; while (to(B) && !out.includes(to(B))) { B = to(B); out.push(B); } return out; }

  // what a box keeps and what goes on: the lines whose bottoms fit in its height, cut at a line's start
  const CUTS = new Map();
  function cut(o) {
    const H = +o.flowH; if (!(H > 0) || !(+o.wrapW > 0) || o.words || typeof o.text !== 'string') return null;
    const key = JSON.stringify([o.text, o.marks, o.font, o.size, o.weight, o.fstretch, o.italic, o.tcase, o.lineh, o.paraGap, o.wrapW, o.spacing, o.tabs, o.tabW, o.list, o.listIndent, H, !!o.flowKeep]);
    if (CUTS.has(key)) return CUTS.get(key);
    const plain = { ...o, flowH: 0, _flow: null }, ls = caseText(plain).split('\n'), Y = lineYs(plain, ls), lh = lineH(plain);
    const top = -Y.h / 2; let k = 0;
    for (let i = 0; i < ls.length; i++) { const h = lh * (Y.sc ? Y.sc[i] : 1); if (Y.ys[i] + h / 2 - top <= H + .5) k = i + 1; else break; }
    if (o.flowKeep && k > 0 && k < ls.length) k = keep(plain, ls, k);
    let at = 0; for (let i = 0; i < k; i++) at += ls[i].length + 1;
    const r = k >= ls.length ? null : { keep: Math.max(0, at - 1), rest: at };
    CUTS.set(key, r); if (CUTS.size > 300) CUTS.delete(CUTS.keys().next().value); return r;
  }
  // the cut moved up so lines stay together; never so far that the box is left empty
  function keep(o, ls, k0) {
    const soft = softEnds(o), starts = i => i === 0 || !soft[i - 1], ends = i => i === ls.length - 1 || !soft[i];
    let k = k0;
    for (let round = 0; round < 6 && k > 0 && k < ls.length; round++) {
      const before = k;
      if (starts(k - 1) && !ends(k - 1)) k--;                                       // a first line alone at the foot
      else if (ends(k) && !starts(k)) k--;                                          // a last line alone at the next top
      else if (starts(k - 1) && ends(k - 1) && ls[k - 1].trim().length <= 60 && k > 1) k--;   // a heading ending the box
      if (k === before) break;
    }
    return k > 0 ? k : k0;
  }
  const slice = (marks, a, b) => Array.isArray(marks) ? marks.map(m => ({ ...m, a: Math.max(m.a, a) - a, b: Math.min(m.b, b) - a })).filter(m => m.b > m.a) : marks;
  // a box's words and its own cut: the words it was sent (or its own), the lines that fit, what goes on
  function apply(L, o, t) {
    const A = from(L);
    if (A) { const r = rest(A, t); o = { ...o, text: r.text, marks: r.marks, _fields: r.fields }; }
    if (typeof editingId !== 'undefined' && editingId === L.id) return o;
    const c = cut(o); if (!c && !(+o.flowH > 0)) return o;
    const text = String(o.text), F = Array.isArray(o._fields) ? o._fields : [];
    const kept = c ? text.slice(0, c.keep).replace(/\u00AD$/, '-') : text;
    return { ...o, text: kept, marks: c ? slice(o.marks, 0, c.keep) : o.marks, _fields: c ? F.filter(f => f.b <= c.keep) : o._fields,
      _flow: { h: +o.flowH, rest: c ? text.slice(c.rest) : '', restMarks: c ? slice(o.marks, c.rest, text.length) : [], restFields: c ? F.filter(f => f.a >= c.rest).map(f => ({ ...f, a: f.a - c.rest, b: f.b - c.rest })) : [] } };
  }
  // what goes on from a box at a time
  const busy = new Set();
  function rest(A, t) {
    if (busy.has(A.id)) return { text: '', marks: [], fields: [] };
    busy.add(A.id); try { const o = state(A, t); return { text: o._flow?.rest || '', marks: o._flow?.restMarks || [], fields: o._flow?.restFields || [] }; } finally { busy.delete(A.id); }
  }
  // a box with a height: its lines from its top, and its size the box's own
  function ys(o, Y) { const H = o._flow?.h; if (!(H > 0)) return Y; const d = -H / 2 + Y.h / 2; return { ...Y, ys: Y.ys.map(v => v + d), h: H }; }

  // ----- linking -----
  function link(A, B) {
    if (!A || !B || A.type !== 'text' || B.type !== 'text') throw new Error('Pick two text layers: the first flows on into the second');
    if (A === B) throw new Error('A text cannot flow into itself');
    if (chain(B).includes(A)) throw new Error(`${B.name} already flows on into ${A.name}, so that would go round in a circle`);
    if (from(B) && from(B) !== A) throw new Error(`${B.name} already takes words from ${from(B).name}; stop that first`);
    const old = to(A); if (old && old !== B) old.p.flowFrom = null;
    A.p.flowTo = B.id; B.p.flowFrom = A.id;
    // a box needs a width and a height to fill; one without gets its present size
    for (const X of [A, B]) { if (!(+X.p.wrapW > 0)) X.p.wrapW = Math.max(100, Math.round(bounds(X, time).w)); if (!(+X.p.flowH > 0)) X.p.flowH = Math.max(Math.round(lineH(state(X, time))), Math.round(bounds(X, time).h)); }
    // the second box's own words are kept on it, unseen while it takes the first one's, and come back when unlinked
    return { from: A.name, into: B.name };
  }
  function unlink(A) { const B = to(A); A.p.flowTo = null; if (B) B.p.flowFrom = null; return B; }
  // left over after the last box, in letters
  function overflow(L, t = time) { const last = chain(L).at(-1); return (state(last, t)._flow?.rest || '').length; }

  // ----- the editor: ports on boxes, a line between them, red while words are left -----
  (window.UI_MARKS ||= []).push((c, k) => {
    for (const L of S.layers) {
      if (L.type !== 'text' || L.hidden || !(+L.p.flowH > 0 || from(L)) || !visibleAt(L, time)) continue;
      const o = state(L, time); if (!(o._flow?.h > 0)) continue;
      const w = +o.wrapW * Math.abs(o.scale * o.sx), h = o._flow.h * Math.abs(o.scale * o.sy), left = !!o._flow.rest && !to(L), s = 10 * k;
      c.save(); if (groupOf(L)) groupTransform(c, groupOf(L), time); c.translate(o.x, o.y); c.rotate(o.rotation * Math.PI / 180);
      const picked = typeof multi !== 'undefined' && (sel === L.id || multi?.has?.(L.id));
      if (picked || left) { c.setLineDash([4 * k, 3 * k]); c.strokeStyle = left ? '#e8553d' : 'rgba(76,141,255,.7)'; c.lineWidth = k; c.strokeRect(-w / 2, -h / 2, w, h); c.setLineDash([]); }
      // the out port: a plus while words are left, an arrow on when they go on
      c.fillStyle = '#fff'; c.strokeStyle = left ? '#e8553d' : '#4c8dff'; c.lineWidth = 1.5 * k;
      c.fillRect(w / 2 - s, h / 2 - s, s, s); c.strokeRect(w / 2 - s, h / 2 - s, s, s);
      c.beginPath(); if (left) { c.moveTo(w / 2 - s / 2, h / 2 - s + 2 * k); c.lineTo(w / 2 - s / 2, h / 2 - 2 * k); c.moveTo(w / 2 - s + 2 * k, h / 2 - s / 2); c.lineTo(w / 2 - 2 * k, h / 2 - s / 2); }
      else if (to(L)) { c.moveTo(w / 2 - s + 2 * k, h / 2 - s / 2); c.lineTo(w / 2 - 2 * k, h / 2 - s / 2); c.lineTo(w / 2 - s / 2 - k, h / 2 - s + 2.5 * k); }
      c.stroke(); c.restore();
    }
  });

  // copies: a link between two copied boxes joins the copies; one to a box left behind is dropped
  (window.ON_COPIES ||= []).push(made => { for (const c of made.values()) for (const k of ['flowTo', 'flowFrom']) if (c.p?.[k] != null) c.p[k] = made.get(+c.p[k])?.id ?? null; });

  // ----- menus and commands -----
  const picked = () => (typeof multi !== 'undefined' && multi?.size > 1 ? [...multi] : [sel]).map(byId).filter(Boolean);
  function linkPicked() {
    const P = picked().filter(l => l.type === 'text');
    if (P.length < 2) return status('Pick two or more text layers, in the order the words should flow');
    // in the order they were picked, or top to bottom, left to right if picked together
    const ord = P.length === 2 && P[0].id === sel ? [P[0], P[1]] : P.slice().sort((a, b) => { const oa = state(a, time), ob = state(b, time); return Math.abs(oa.x - ob.x) > 40 ? oa.x - ob.x : oa.y - ob.y; });
    try { for (let i = 0; i + 1 < ord.length; i++) link(ord[i], ord[i + 1]); commit(); refresh(); status(`${ord[0].name} now flows on through ${ord.length - 1} more box${ord.length > 2 ? 'es' : ''}`); }
    catch (e) { status(e.message); }
  }
  (window.LAYER_MENU ||= []).push(L => {
    if (L.type !== 'text') return [];
    const out = [], P = picked().filter(l => l.type === 'text');
    if (P.length >= 2) out.push({ label: 'Flow the words on through these boxes', act: linkPicked });
    if (to(L)) out.push({ label: `Stop flowing on into ${to(L).name}`, act: () => { unlink(L); commit(); refresh(); } });
    if (from(L)) out.push({ label: `Stop taking words from ${from(L).name}`, act: () => { unlink(from(L)); commit(); refresh(); } });
    return out;
  });
  if (typeof COMMANDS !== 'undefined') COMMANDS.push({ group: 'Text', label: 'Flow the words on through the picked text boxes', keys: [], run: linkPicked });

  // ----- for agents -----
  const find = v => S.layers.find(l => l.id === +v) || S.layers.find(l => l.name === v);
  LIVE.ops.text_flow = a => {
    const ids = [].concat(a.layers ?? a.id ?? []); if (!ids.length) throw new Error('layers: the text boxes in order, the first holding the words');
    const Ls = ids.map(v => { const L = find(v); if (!L) throw new Error(`No layer ${v}`); if (L.type !== 'text') throw new Error(`${L.name} is not a text layer`); return L; });
    if (a.height != null && !(+a.height > 0)) throw new Error('height is the box height in px, above 0');
    if (a.stop) { for (const L of Ls) { unlink(L); if (from(L)) unlink(from(L)); } commit(); refresh(); return { ok: true, message: `stopped the flow on ${Ls.map(l => l.name).join(', ')}` }; }
    if (Ls.length < 2 && a.height == null) throw new Error('Give two or more boxes to flow through, or a height for one');
    if (a.height != null) for (const L of Ls) L.p.flowH = +a.height;
    if (a.keep != null) for (const L of Ls) L.p.flowKeep = !!a.keep;
    for (let i = 0; i + 1 < Ls.length; i++) link(Ls[i], Ls[i + 1]);
    commit(); refresh();
    const left = overflow(Ls[0]), C = chain(Ls[0]);
    return { ok: true, message: `${C[0].name} flows through ${C.length} box${C.length > 1 ? 'es' : ''}${left ? `; ${left} letters still do not fit` : ''}`, boxes: C.map(l => ({ id: l.id, name: l.name, shows: String(state(l, time).text) })), left_over: left };
  };
  return { apply, ys, cut, link, unlink, from, to, chain, overflow };
})();
