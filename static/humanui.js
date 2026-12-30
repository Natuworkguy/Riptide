// ---------- the people maker: a panel in the 3D editor ----------
// Pick or roll a face, then move its sliders: face, build, skin, eyes, hair, beard, make-up and clothes. All of it is
// kept in the person's "who", so a person copies, saves and animates like any other prop. Expressions are "mood" (or
// "expression", by movement).
if (typeof Human !== 'undefined' && Human && typeof SceneEd !== 'undefined') (S_ => {
  const { clamp, num } = Human, H = Human.hair, W = Human.wear, S = Human.skin, r3 = v => Math.round(v * 1000) / 1000;
  const FACE = { Eyes: [['eyeSize', 'Size'], ['eyeSpacing', 'Apart'], ['eyeTilt', 'Tilt'], ['eyeDepth', 'Set deep'], ['browHeight', 'Brow height'], ['browRidge', 'Brow ridge']], Nose: [['noseWidth', 'Width'], ['noseLength', 'Length'], ['noseSize', 'Sticks out'], ['noseTip', 'Tip up'], ['noseBridge', 'Bridge']],
    Mouth: [['mouthWidth', 'Width'], ['upperLip', 'Upper lip'], ['lowerLip', 'Lower lip'], ['mouthHeight', 'Height']], 'Jaw and cheeks': [['jawWidth', 'Jaw width'], ['chinLength', 'Chin length'], ['chinForward', 'Chin forward'], ['chinWidth', 'Chin width'], ['cheekbones', 'Cheekbones'], ['cheekFullness', 'Full cheeks'], ['faceLength', 'Face length'], ['forehead', 'Forehead']], Ears: [['earSize', 'Size'], ['earOut', 'Stick out']] };
  const BODY = [['weight', 'Weight'], ['curves', 'Curves'], ['shoulderWidth', 'Shoulders'], ['chest', 'Chest'], ['waist', 'Waist'], ['belly', 'Belly'], ['hips', 'Hips'], ['seat', 'Seat'], ['arms', 'Arm size'], ['thighs', 'Thighs'], ['calves', 'Calves'], ['legs', 'Leg length'], ['reach', 'Arm length'], ['torso', 'Back length'], ['neck', 'Neck length']];
  const PRESETS = [['A woman, thirty', { seed: 3, fem: 1, age: 30, skin: { tone: 20 }, hair: { style: 'wavy', color: 'chestnut' }, wear: { top: { kind: 'sweater', color: '#e4ddd0' }, bottom: { kind: 'jeans' } } }], ['A man, thirty five', { seed: 11, fem: -1, age: 35, skin: { tone: 30 }, hair: { style: 'sidepart', color: 'dark brown', beard: 'stubble' }, wear: { top: { kind: 'shirt', color: '#c9d6e2' }, bottom: { kind: 'slim' } } }],
    ['Curls and a big smile', { seed: 5, fem: 1, age: 26, skin: { tone: 68 }, hair: { style: 'curly', color: 'black' }, wear: { top: { kind: 'tee', color: '#c25b3f' }, bottom: { kind: 'trousers' } } }], ['Silver hair', { seed: 27, fem: -1, age: 68, skin: { tone: 22 }, hair: { style: 'quiff', color: 'white', beard: 'full' }, wear: { top: { kind: 'sweater', color: '#2f4a68' }, bottom: { kind: 'trousers' } } }],
    ['A sharp bob', { seed: 9, fem: 1, age: 29, skin: { tone: 28 }, hair: { style: 'bob', color: 'black' }, wear: { top: { kind: 'dress', color: '#1d2b3a' }, shoes: { kind: 'loafers' } } }], ['Coils and a goatee', { seed: 14, fem: -1, age: 31, skin: { tone: 86 }, hair: { style: 'coils', color: 'black', beard: 'goatee' }, wear: { top: { kind: 'hoodie', color: '#8a8f94' }, bottom: { kind: 'joggers', color: '#22252b' } } }]];
  const esc_ = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const at = (o, path) => path.split('.').reduce((a, k) => a?.[k], o);
  const put = (o, path, v) => { const ks = path.split('.'), last = ks.pop(); for (const k of ks) { if (typeof o[k] === 'string') o[k] = { kind: o[k] }; o = o[k] ||= {}; } if (v === '' || v == null) delete o[last]; else o[last] = v; };
  const open = new Set(['start', 'face']);
  const slide = (w, path, label, lo, hi, step, d = 0) => { const v = num(at(w, path), d); return `<label class="f hum"><span>${label}</span><input type="range" min="${lo}" max="${hi}" step="${step}" value="${v}" data-human="${path}"><output>${r3(v)}</output></label>`; };
  const pick = (w, path, label, list, v) => `<label class="f hum"><span>${label}</span><select data-human="${path}">${list.map(([k, l]) => `<option value="${esc_(k)}"${k === v ? ' selected' : ''}>${esc_(l)}</option>`).join('')}</select></label>`;
  const tint = (path, label, v) => `<label class="f hum"><span>${label}</span><input type="color" value="${v}" data-human="${path}"></label>`;
  const hex = c => { try { return '#' + new window.RiptideThree.Color(c).getHexString(); } catch { return '#888888'; } };
  const box = (id, label, body) => `<details class="human-part" data-human-part="${id}"${open.has(id) ? ' open' : ''}><summary>${label}</summary><div class="human-in">${body}</div></details>`;
  let timer = 0;
  const redraw = () => { clearTimeout(timer); timer = setTimeout(() => { SceneEd.redraw(); if (typeof render === 'function') render(); }, 140); };
  const keep = () => SceneEd.record();
  SceneEd.extras.push({
    inspectorTop(P) {
      if (P.type !== 'person' || P.body !== 'human') return '';
      const w = P.who || {}, L = S.lookOf(w), hs = H.styleOf(w), O = W.outfit(w), list = o => Object.entries(o).map(([k, v]) => [k, v.name || v]), hc = H.colorOf(w);
      const hand = k => Human.byHand?.[k](w) || '';
      const gl = (typeof w.wear?.glasses === 'string' ? w.wear.glasses : w.wear?.glasses?.kind) || 'none';
      const cutTo = slot => { if (slot === 'shoes') return ''; const e = W.ends(O[slot].kind); return slide(w, `wear.${slot}.hem`, 'Shorter', 0, Math.max(1, Math.round(W.room(O[slot].kind).hem)), .5) + (e.sleeve > 8 ? slide(w, `wear.${slot}.sleeve`, 'Sleeves shorter', 0, Math.round(W.room(O[slot].kind).sleeve), .5) : '') + slide(w, `wear.${slot}.close`, 'Closer fit', -60, 95, 1) + (slot === 'top' && O.top.kind !== 'dress' ? pick(w, 'wear.top.tuck', 'Tucked in', [['', 'As usual'], ['1', 'Yes'], ['0', 'No']], w.wear?.top?.tuck == null ? '' : +w.wear.top.tuck ? '1' : '0') : ''); };
      const wear = (slot, label) => pick(w, `wear.${slot}.kind`, label, list(W.WEARS[slot]), O[slot].kind) + (O[slot].kind === 'none' ? '' : tint(`wear.${slot}.color`, 'Colour', hex(O[slot].color)) + (slot === 'shoes' ? tint('wear.shoes.color2', 'Sole', hex(O.shoes.color2 || '#ece9e2')) : pick(w, `wear.${slot}.pattern`, 'Pattern', list(W.PATTERNS), O[slot].pattern) + (O[slot].pattern !== 'plain' ? tint(`wear.${slot}.color2`, 'Second colour', hex(O[slot].color2 || '#f2efe8')) + slide(w, `wear.${slot}.scale`, 'Pattern size', .3, 3, .1, 1) : '')) + cutTo(slot));
      return `<div class="hd">Who they are</div><div class="human-maker">
        ${box('start', 'Start from', `<div class="acts"><button class="tb small" data-human-act="roll">Someone new</button><button class="tb small" data-human-act="near">Someone like them</button><button class="tb small" data-human-act="clear">Undo the sliders</button></div>
          ${pick(w, '_preset', 'A person', [['', 'Choose one'], ...PRESETS.map(([l], i) => [String(i), l])], '')}
          ${slide(w, 'seed', 'Number', 0, 999, 1)}${slide(w, 'fem', 'Man to woman', -1, 1, .05)}${slide(w, 'age', 'Age', 18, 85, 1, 28)}${slide(w, 'variety', 'How distinct', 0, 1.6, .05, 1)}`)}
        ${box('face', 'Face', hand('face') + Object.entries(FACE).map(([g, l]) => `<div class="human-sub">${g}</div>` + l.map(([k, n]) => slide(w, 'face.' + k, n, -4, 4, .1)).join('')).join(''))}
        ${box('body', 'Build', BODY.map(([k, n]) => slide(w, 'body.' + k, n, -2, 2, .05)).join(''))}
        ${box('skin', 'Skin', slide(w, 'skin.tone', 'Tone', 0, 100, 1, Math.round(L.tone)) + slide(w, 'skin.redness', 'Redness', -60, 100, 1) + slide(w, 'skin.blush', 'Blush', 0, 120, 1, 45) + slide(w, 'skin.freckles', 'Freckles', 0, 100, 1, Math.round(L.freckle * 100)) + slide(w, 'skin.spots', 'Moles', 0, 100, 1, 40) + slide(w, 'skin.pores', 'Pores', 0, 100, 1, 50) + slide(w, 'skin.shine', 'Shine', 0, 100, 1, 35))}
        ${box('eyes', 'Eyes, brows and lashes', pick(w, 'eyes.color', 'Eye colour', [['', 'Their own'], ...Object.keys(S.EYES).map(k => [k, k[0].toUpperCase() + k.slice(1)])], w.eyes?.color || '') + slide(w, 'eyes.pupil', 'Pupils', 15, 75, 1, 34) + slide(w, 'lids', 'Heavy lids', -30, 100, 1) + slide(w, 'brows.thickness', 'Brow thickness', -90, 100, 1) + slide(w, 'lashes.length', 'Lash length', -90, 100, 1))}
        ${box('hair', 'Hair', hand('hair') + pick(w, 'hair.style', 'Style', list(H.STYLES), hs) + pick(w, 'hair.color', 'Natural colour', [...(H.COLORS[hc] ? [] : [['', 'Your own']]), ...Object.keys(H.COLORS).map(k => [k, k[0].toUpperCase() + k.slice(1)])], H.COLORS[hc] ? hc : '') + tint('hair.color', 'Any colour', hex(H.COLORS[hc] || hc)) + slide(w, 'hair.length', 'Length', -60, 60, 1) + slide(w, 'hair.volume', 'Volume', -80, 120, 1) + slide(w, 'hair.density', 'Thickness', 20, 160, 1, 100) + slide(w, 'hair.wave', 'Wave', 0, 100, 1) + slide(w, 'hair.locks', 'Gathered', -80, 60, 1) + slide(w, 'hair.frizz', 'Flyaway', -50, 150, 1) + slide(w, 'hair.line', 'Hairline back', -60, 100, 1) + pick(w, 'hair.flip', 'Parting side', [['', 'As cut'], ['1', 'The other side']], w.hair?.flip ? '1' : ''))}
        ${box('beard', 'Beard', pick(w, 'hair.beard', 'Style', list(H.BEARDS).sort((a, b) => (b[0] === 'none') - (a[0] === 'none')), w.hair?.beard || 'none') + slide(w, 'hair.beardLength', 'Length', -80, 100, 1) + slide(w, 'hair.shadow', 'Shaved shadow', 0, 100, 1))}
        ${box('makeup', 'Make-up and nails', tint('nails.color', 'Nail colour', hex(w.nails?.color || '#d9a79a')) + slide(w, 'nails.length', 'Nail length', 0, 100, 1) + tint('makeup.lips', 'Lips', hex(w.makeup?.lips || '#a03038')) + slide(w, 'makeup.lipsAmount', 'Lip amount', 0, 100, 1, w.makeup?.lips ? 80 : 0) + tint('makeup.shadow', 'Eye shadow', hex(w.makeup?.shadow || '#6b4a3a')) + slide(w, 'makeup.shadowAmount', 'Shadow amount', 0, 100, 1, w.makeup?.shadow ? 50 : 0) + tint('makeup.blush', 'Blusher', hex(w.makeup?.blush || '#d06a60')) + slide(w, 'makeup.blushAmount', 'Blusher amount', 0, 100, 1, w.makeup?.blush ? 50 : 0))}
        ${box('wear', 'Clothes', pick(w, 'wear.live', 'Cloth', [['', 'Follows the body'], ['1', 'Moves live']], +w.wear?.live ? '1' : '') + hand('wear') + `<div class="human-sub">Top</div>${wear('top', 'Wears')}<div class="human-sub">Over it</div>${wear('over', 'Wears')}${O.top.kind === 'dress' ? '' : `<div class="human-sub">Bottom</div>${wear('bottom', 'Wears')}`}<div class="human-sub">Shoes</div>${wear('shoes', 'Wears')}<div class="human-sub">Glasses</div>${pick(w, 'wear.glasses.kind', 'Wears', list(Human.glasses.KINDS), gl)}${gl === 'none' ? '' : tint('wear.glasses.color', 'Frame', hex(w.wear?.glasses?.color || (gl === 'thin' ? '#b9a27a' : '#1b1715')))}`)}
      </div>`;
    },
    input(el, P) {
      const path = el.dataset.human; if (!path || P?.type !== 'person') return false; const w = P.who ||= {};
      if (path === '_preset') { if (el.value !== '') { P.who = structuredClone(PRESETS[+el.value][1]); SceneEd.refreshUI(); redraw(); } return false; }
      let v = el.type === 'range' ? +el.value : el.value; put(w, path, v);
      if (path.startsWith('makeup.') && path.endsWith('Amount')) { const k = path.slice(7, -6); w.makeup[k] ||= { lips: '#a03038', shadow: '#6b4a3a', blush: '#d06a60' }[k]; }
      const out = el.parentElement.querySelector('output'); if (out) out.textContent = r3(+el.value);
      redraw(); return false;
    },
    click(b) {
      const a = b.dataset.humanAct; if (!a) return false; const P = SceneEd.selected; if (P?.type !== 'person') return false; const w = P.who ||= {};
      if (a === 'roll') P.who = { seed: Math.floor(Math.random() * 1000), fem: w.fem ?? (Math.random() < .5 ? 1 : -1), age: w.age ?? 20 + Math.floor(Math.random() * 35) };
      if (a === 'near') { w.face ||= {}; for (const l of Object.values(FACE)) for (const [k] of l) w.face[k] = r3(clamp(num(w.face[k], 0) + (Math.random() - .5) * 1.6, -4, 4)); }
      if (a === 'clear') { delete w.face; delete w.body; delete w.raw; if (w.hair) delete w.hair.strokes; }
      SceneEd.refreshUI(); redraw(); keep(); return true;
    },
  });
  document.addEventListener('toggle', e => { const k = e.target?.dataset?.humanPart; if (k) open[e.target.open ? 'add' : 'delete'](k); }, true);
  // choices that change which rows show redraw the panel
  document.addEventListener('change', e => { const p = e.target?.dataset?.human; if (!p) return; setTimeout(keep, 0); });
  SceneEd.add('madeperson', { type: 'person', body: 'human', who: { seed: 3, fem: 1, age: 30 }, name: 'Person', eyes: 'camera', mood: 'smile' }, 'Person: any face, hair and clothes');
  // for agents: make a person, or change one, by the same numbers as the panel
  const LISTS = () => ({ face: Object.values(FACE).flat().map(x => x[0]), body: BODY.map(x => x[0]), skin: ['tone', 'redness', 'blush', 'freckles', 'spots', 'pores', 'shine'], eyes: Object.keys(S.EYES), hair: Object.keys(H.STYLES), hairColors: Object.keys(H.COLORS), beard: Object.keys(H.BEARDS), wear: { ...Object.fromEntries(Object.entries(W.WEARS).map(([k, o]) => [k, Object.keys(o)])), glasses: Object.keys(Human.glasses.KINDS) }, patterns: Object.keys(W.PATTERNS) });
  if (typeof LIVE !== 'undefined') LIVE.ops.make_person = a => {
    a = a || {}; const L = a.layer ? S_().layers.find(x => x.id === a.layer || x.name === a.layer) : (SceneEd.open_ && SceneEd.layer) || S_().layers.find(x => x.type === 'world');
    if (a.list) return { ok: true, ...LISTS() };
    if (!L || L.type !== 'world') return { ok: false, error: 'no 3D world: add one first (add_world)' };
    const who = a.who || {}, K = LISTS(), bad = Object.keys(who.face || {}).find(k => !K.face.includes(k)) || Object.keys(who.body || {}).find(k => !K.body.includes(k)); if (bad) return { ok: false, error: `no slider called "${bad}": face takes ${K.face.join(', ')}; body takes ${K.body.join(', ')}` };
    if (who.hair?.style && !H.STYLES[who.hair.style]) return { ok: false, error: `no hairstyle "${who.hair.style}": use ${K.hair.join(', ')}` };
    for (const [slot, p] of Object.entries(who.wear || {})) { const k = typeof p === 'string' ? p : p?.kind; if (k && W.WEARS[slot] && !W.WEARS[slot][k]) return { ok: false, error: `nothing called "${k}" to wear as ${slot}: use ${K.wear[slot].join(', ')}` }; }
    let P = null; const walk = l => { for (const Q of l || []) { if (!P && Q?.type === 'person' && a.person && (Q.id === a.person || Q.name === a.person)) P = Q; walk(Q?.children); } }; walk(L.p.objects);
    if (!P) { P = { type: 'person', name: a.person || 'Person', move: 'idle', eyes: 'camera' }; (L.p.objects ||= []).push(P); }
    P.body = 'human'; const merge = (o, n) => { for (const [k, v] of Object.entries(n)) if (v && typeof v === 'object' && !Array.isArray(v)) merge(o[k] = typeof o[k] === 'object' && o[k] ? o[k] : {}, v); else if (v == null) delete o[k]; else o[k] = v; return o; };
    P.who = merge(P.who || {}, who); for (const k of ['at', 'height', 'mood', 'eyes', 'say', 'gesture', 'move', 'expression']) if (a[k] != null) P[k] = a[k]; if (a.face != null) P.turn = [0, +a.face || 0, 0];
    World.ensureIds(L.p.objects); if (typeof refresh === 'function') refresh(); SceneEd.refreshUI?.();
    return { ok: true, id: P.id, layer: L.id, who: P.who, message: `made "${P.name}"` };
  };
  Human.ui = { PRESETS, FACE, BODY };
})(() => S);
