// ---------- Form fields: PDFs a reader can fill in ----------
// Any box, oval, drawn shape or text can be made a form field (its right-click menu, or Form field in its panel):
// words on one line or several, a tick box, one of a set (buttons with the same name, where picking one clears the
// others) or a pick from a list. Exported as a PDF (any of the PDF exports), each field sits where its layer is, ready
// to type in, tick and pick in any PDF reader, with its name, its starting words or choice, and whether it must be
// filled. A shape stays as the field's look (a box, an underline, a round button); a text layer becomes the field
// itself, its words the starting words, in its size, colour and alignment. In the editor fields show a faint dashed
// edge. Agents use form_field.
const PdfForm = (() => {
  const KINDS = [['none', 'Not a field'], ['text', 'Words, one line'], ['lines', 'Words, several lines'], ['check', 'Tick box'], ['radio', 'One of a set'], ['choice', 'Pick from a list']];
  const KEYS = ['ffKind', 'ffName', 'ffValue', 'ffOptions', 'ffOn', 'ffNeeded', 'ffSize'];
  const TYPES = ['rect', 'ellipse', 'text', 'path', 'polygon', 'star', 'blob'];
  Object.assign(DEFAULTS, { ffKind: 'none', ffName: '', ffValue: '', ffOptions: '', ffOn: false, ffNeeded: false, ffSize: 0 });
  for (const T of TYPES) if (PROPS[T]) PROPS[T].push(...KEYS);
  Object.assign(LABEL, { ffKind: 'Field', ffName: 'Name', ffValue: 'Starts as', ffOptions: 'Choices', ffOn: 'Ticked', ffNeeded: 'Required', ffSize: 'Letters px' });
  GROUPS.push(['Form field', KEYS]);
  FRAME_CHOICES.ffKind = KINDS;
  { const F = (window.FLAGS ||= new Set()); F.add('ffOn'); F.add('ffNeeded'); }
  // names, starting words and choices in boxes that take words (a list of choices one to a line, or with commas)
  { const T = (window.TEXT_AREAS ||= new Map()); T.set('ffName', 1); T.set('ffValue', 2); T.set('ffOptions', 3); }
  { const W = (window.WIDE_PROPS ||= new Set()); for (const k of ['ffKind', 'ffName', 'ffValue', 'ffOptions']) W.add(k); }
  const kind = L => L?.p?.ffKind && L.p.ffKind !== 'none' && TYPES.includes(L.type) ? L.p.ffKind : null;
  const SHOW = (window.PROP_SHOW ||= {});
  SHOW.ffName = SHOW.ffNeeded = L => !!kind(L);
  SHOW.ffValue = L => ['text', 'lines', 'radio', 'choice'].includes(kind(L)) && !(L.type === 'text' && ['text', 'lines'].includes(kind(L)));
  SHOW.ffOptions = L => kind(L) === 'choice';
  SHOW.ffOn = L => ['check', 'radio'].includes(kind(L));
  SHOW.ffSize = L => ['text', 'lines', 'choice'].includes(kind(L)) && L.type !== 'text';
  // a text layer that is a field is drawn by the field, not in the page's picture
  const hides = L => L?.type === 'text' && ['text', 'lines', 'choice'].includes(kind(L));

  // ----- what each field is, on a page -----
  const rgb = c => { const h = (typeof resolveColor === 'function' ? resolveColor(c) : c) || '#000000', m = /^#?([\da-f]{2})([\da-f]{2})([\da-f]{2})/i.exec(h); return m ? [1, 2, 3].map(i => +(parseInt(m[i], 16) / 255).toFixed(3)) : [0, 0, 0]; };
  function gather({ on, clip, area, t }) {
    const out = [];
    for (const L of S.layers) {
      const k = kind(L); if (!k || !on(L)) continue;
      const b = box(L, t), G = groupOf(L), o = state(L, t);
      const R = clip(area([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => { const x = b.x + u * b.ex, y = b.y + v * b.ey; return G ? toGroup(G, t, x, y) : [x, y]; }))); if (!R) continue;
      const ky = G ? Math.abs(groupScale(G, t).ky) : 1, isText = L.type === 'text';
      const size = isText ? Math.abs(+o.size * (o.scale ?? 1) * (o.sy ?? 1)) * ky : Math.max(0, +L.p.ffSize || 0);
      const words = isText && (k === 'text' || k === 'lines') ? String(o.text ?? '') : String(L.p.ffValue ?? '');
      out.push({ id: L.id, r: R, kind: k, name: String(L.p.ffName || '').trim() || L.name || `Field ${L.id}`, tip: L.name || '', value: words, needed: !!L.p.ffNeeded, on: !!L.p.ffOn,
        options: String(L.p.ffOptions || '').split(/\s*[,\n]\s*/).map(x => x.trim()).filter(Boolean), size: +size.toFixed(2),
        colour: isText && typeof o.fill === 'string' && o.fill[0] === '#' ? rgb(o.fill) : [0, 0, 0], align: isText ? ({ center: 1, right: 2 }[o.align] || 0) : 0 });
    }
    return out;
  }

  // ----- in the file -----
  const enc = new TextEncoder();
  const hexText = s => '<FEFF' + Array.from(String(s), ch => { const c = ch.codePointAt(0);
    if (c > 0xffff) { const v = c - 0x10000; return (0xd800 + (v >> 10)).toString(16).padStart(4, '0') + (0xdc00 + (v & 0x3ff)).toString(16).padStart(4, '0'); }
    return c.toString(16).padStart(4, '0'); }).join('').toUpperCase() + '>';
  // a name object: anything outside plain letters written as #xx
  const pdfName = s => '/' + (Array.from(enc.encode(String(s) || 'Choice'), b => (b > 32 && b < 127 && !'#()<>[]{}/%'.includes(String.fromCharCode(b))) ? String.fromCharCode(b) : '#' + b.toString(16).padStart(2, '0')).join(''));
  // the standard Helvetica's widths for the drawn starting words (readers draw them again as people type)
  const HW = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];
  const latin = s => Array.from(String(s), ch => { const c = ch.codePointAt(0); return c >= 32 && c < 127 || c >= 160 && c < 256 ? ch : '?'; }).join('');
  const widthOf = (s, sz) => Array.from(s).reduce((a, ch) => a + (HW[ch.charCodeAt(0) - 32] ?? 556), 0) / 1000 * sz;
  const lit = s => '(' + s.replace(/[\\()]/g, ch => '\\' + ch) + ')';
  const bytes = s => Uint8Array.from(s, ch => ch.charCodeAt(0) & 255);
  const f = v => +(+v).toFixed(3);
  // the words as drawn before anyone types: one line set in the middle, or lines from the top
  function wordsLook(q, w, h) {
    const lines = q.kind === 'lines' ? String(q.value).split('\n') : [String(q.value).split('\n')[0]];
    const sz = q.size > 0 ? q.size : q.kind === 'lines' ? 12 : Math.max(4, Math.min(12, h * .6)), pad = Math.min(4, Math.max(1, h / 6));
    const draw = lines.map((ln, i) => { const s = latin(ln), y = q.kind === 'lines' ? h - pad - sz * .88 - i * sz * 1.15 : (h - sz * .72) / 2 + sz * .02, wd = widthOf(s, sz);
      const x = q.align === 1 ? (w - wd) / 2 : q.align === 2 ? w - pad - wd : pad; return y > -sz ? `1 0 0 1 ${f(x)} ${f(y)} Tm ${lit(s)} Tj` : ''; }).filter(Boolean).join(' ');
    return { sz, body: `/Tx BMC q 1 1 ${f(w - 2)} ${f(h - 2)} re W n BT /Helv ${f(sz)} Tf ${q.colour.join(' ')} rg ${draw} ET Q EMC` };
  }
  // a tick drawn as a line, so it looks the same in every reader whatever fonts it has
  const tickLook = (w, h) => { const s = Math.min(w, h), x0 = (w - s) / 2, y0 = (h - s) / 2, P = (u, v) => `${f(x0 + u * s)} ${f(y0 + v * s)}`;
    return `q 0 G ${f(s * .13)} w 1 J 1 j ${P(.22, .52)} m ${P(.42, .3)} l ${P(.8, .76)} l S Q`; };
  const dotLook = (w, h) => { const r = Math.min(w, h) * .27, cx = w / 2, cy = h / 2, k = r * .5523;
    return `q 0 g ${f(cx + r)} ${f(cy)} m ${f(cx + r)} ${f(cy + k)} ${f(cx + k)} ${f(cy + r)} ${f(cx)} ${f(cy + r)} c ${f(cx - k)} ${f(cy + r)} ${f(cx - r)} ${f(cy + k)} ${f(cx - r)} ${f(cy)} c ${f(cx - r)} ${f(cy - k)} ${f(cx - k)} ${f(cy - r)} ${f(cx)} ${f(cy - r)} c ${f(cx + k)} ${f(cy - r)} ${f(cx + r)} ${f(cy - k)} ${f(cx + r)} ${f(cy)} c f Q`; };
  // every field's objects, numbered from NEXT: the two fonts, then per field its widget (and a set's own field) and looks
  function plan(pages, next, pageObj, rectOf) {
    const objs = [], widgets = pages.map(() => []), fields = [], H = next++, Z = next++;
    objs.push({ n: H, body: '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding /Name /Helv >>' });
    objs.push({ n: Z, body: '<< /Type /Font /Subtype /Type1 /BaseFont /ZapfDingbats /Name /ZaDb >>' });
    const look = (w, h, body, fonts) => { const n = next++, s = bytes(body); objs.push({ n, body: `<< /Type /XObject /Subtype /Form /BBox [0 0 ${f(w)} ${f(h)}] /Resources << /Font << ${fonts} >> >> /Length ${s.length} >>`, stream: s }); return n; };
    // names are the file's own: a second field of the same name (outside a set) gets a number
    const used = new Map(), sets = new Map(), unique = name => { const c = used.get(name) || 0; used.set(name, c + 1); return c ? `${name} ${c + 1}` : name; };
    pages.forEach((p, i) => (p.fields || []).forEach(q => {
      const R = rectOf(p, q.r), w = R[2] - R[0], h = R[3] - R[1], need = q.needed ? 2 : 0, P = `/P ${pageObj(i)} 0 R`, rect = `/Rect [${R.join(' ')}]`;
      if (q.kind === 'radio') {
        // one of a set: the set is one field, each button its widget, on as its own choice
        const nm = q.name.replace(/\./g, '_'); let S0 = sets.get(nm);
        if (!S0) { S0 = { n: next++, kids: [], value: null, need: 0, name: unique(nm) }; sets.set(nm, S0); fields.push(S0.n); }
        const choice = String(q.value || '').trim() || `Choice ${S0.kids.length + 1}`, on = pdfName(choice), yes = look(w, h, dotLook(w, h), ''), off = look(w, h, '', ''), n = next++;
        if (q.on && S0.value == null) S0.value = on; S0.need |= need;
        objs.push({ n, body: `<< /Type /Annot /Subtype /Widget /Parent ${S0.n} 0 R ${rect} ${P} /F 4 /AS ${q.on && S0.value === on ? on : '/Off'} /MK << /CA (l) >> /DA (/ZaDb 0 Tf 0 g) /AP << /N << ${on} ${yes} 0 R /Off ${off} 0 R >> >> >>` });
        S0.kids.push(n); widgets[i].push(n); return;
      }
      const n = next++, name = unique(q.name.replace(/\./g, '_')), common = `/Type /Annot /Subtype /Widget /T ${hexText(name)}${q.tip && q.tip !== name ? ` /TU ${hexText(q.tip)}` : ''} ${rect} ${P} /F 4`;
      if (q.kind === 'check') {
        const yes = look(w, h, tickLook(w, h), ''), off = look(w, h, '', '');
        objs.push({ n, body: `<< ${common} /FT /Btn /Ff ${need} /V ${q.on ? '/Yes' : '/Off'} /AS ${q.on ? '/Yes' : '/Off'} /MK << /CA (4) >> /DA (/ZaDb 0 Tf 0 g) /AP << /N << /Yes ${yes} 0 R /Off ${off} 0 R >> >> >>` });
      } else {
        const choice = q.kind === 'choice', value = choice ? (q.options.includes(q.value) ? q.value : '') : q.value, L0 = wordsLook({ ...q, value }, w, h), ap = look(w, h, L0.body, `/Helv ${H} 0 R`);
        const da = `(/Helv ${f(L0.sz)} Tf ${q.colour.join(' ')} rg)`, ff = need | (q.kind === 'lines' ? 4096 : 0) | (choice ? 131072 : 0);
        objs.push({ n, body: `<< ${common} /FT ${choice ? '/Ch' : '/Tx'} /Ff ${ff}${choice ? ` /Opt [${q.options.map(hexText).join(' ')}]` : ''}${value ? ` /V ${hexText(value)} /DV ${hexText(value)}` : ''} /DA ${da} /Q ${q.align} /AP << /N ${ap} 0 R >> >>` });
      }
      widgets[i].push(n); fields.push(n);
    }));
    for (const [, S0] of sets) objs.push({ n: S0.n, body: `<< /FT /Btn /Ff ${49152 | S0.need} /T ${hexText(S0.name)} /V ${S0.value || '/Off'} /Kids [${S0.kids.map(k => `${k} 0 R`).join(' ')}] >>` });
    objs.sort((a, b) => a.n - b.n);
    const acroForm = `/AcroForm << /Fields [${fields.map(k => `${k} 0 R`).join(' ')}] /DA (/Helv 0 Tf 0 g) /DR << /Font << /Helv ${H} 0 R /ZaDb ${Z} 0 R >> >> >>`;
    return { objs, widgets, acroForm, next };
  }
  window.PDF_FORM = { gather, plan, hides };

  // ----- in the editor: a faint dashed edge round each field -----
  (window.UI_MARKS ||= []).push((c, k) => {
    const list = S.layers.filter(L => kind(L) && !L.hidden && visibleAt(L, time)); if (!list.length) return;
    c.save(); c.lineWidth = k; c.setLineDash([4 * k, 3 * k]); c.strokeStyle = 'rgba(80, 140, 255, 0.7)';
    for (const L of list) { const b = box(L, time), G = groupOf(L), pts = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => { const x = b.x + u * b.ex, y = b.y + v * b.ey; return G ? toGroup(G, time, x, y) : [x, y]; });
      c.beginPath(); pts.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.closePath(); c.stroke();
      // how it starts in the PDF: a tick, a picked button, the starting words in a box
      const K = kind(L), [x0, y0] = pts[0], w = Math.hypot(pts[1][0] - x0, pts[1][1] - y0), h = Math.hypot(pts[3][0] - x0, pts[3][1] - y0), m = Math.min(w, h);
      c.save(); c.setLineDash([]); c.translate(x0, y0); c.rotate(Math.atan2(pts[1][1] - y0, pts[1][0] - x0));
      if (K === 'check' && L.p.ffOn) { c.strokeStyle = '#000'; c.lineWidth = m * .13; c.lineCap = c.lineJoin = 'round'; const P = (u, v) => [(w - m) / 2 + u * m, (h - m) / 2 + (1 - v) * m];
        c.beginPath(); c.moveTo(...P(.22, .52)); c.lineTo(...P(.42, .3)); c.lineTo(...P(.8, .76)); c.stroke(); }
      if (K === 'radio' && L.p.ffOn) { c.fillStyle = '#000'; c.beginPath(); c.arc(w / 2, h / 2, m * .27, 0, Math.PI * 2); c.fill(); }
      if (L.type !== 'text' && ['text', 'lines', 'choice'].includes(K) && L.p.ffValue && (K !== 'choice' || String(L.p.ffOptions || '').split(/\s*[,\n]\s*/).includes(String(L.p.ffValue)))) {
        const sz = +L.p.ffSize > 0 ? +L.p.ffSize : K === 'lines' ? 12 : Math.max(4, Math.min(12, h * .6)), pad = Math.min(4, Math.max(1, h / 6));
        c.fillStyle = '#000'; c.font = `${sz}px Helvetica, Arial, sans-serif`; c.textBaseline = 'alphabetic'; c.beginPath(); c.rect(1, 1, w - 2, h - 2); c.clip();
        const lines = K === 'lines' ? String(L.p.ffValue).split('\n') : [String(L.p.ffValue).split('\n')[0]];
        lines.forEach((ln, i) => c.fillText(ln, pad, K === 'lines' ? pad + sz * .88 + i * sz * 1.15 : h - ((h - sz * .72) / 2 + sz * .02))); }
      c.restore(); }
    c.restore();
  });
  (window.LAYER_MENU ||= []).push(L => {
    if (!TYPES.includes(L.type)) return [];
    const set = (p, msg) => { Object.assign(L.p, p); commit(); refresh(true); status(msg); };
    return kind(L) ? [{ label: 'Not a form field', act: () => set({ ffKind: 'none' }, `${L.name} is no longer a form field`) }]
      : [{ label: 'Make it a form field', act: () => set({ ffKind: L.type === 'ellipse' && Math.abs(L.p.w - L.p.h) < 2 && L.p.w < 60 ? 'radio' : L.type === 'rect' && L.p.w < 60 && L.p.h < 60 ? 'check' : 'text', ffName: L.p.ffName || L.name }, `${L.name} is a form field in PDFs: see Form field in its panel`) }];
  });
  COMMANDS.push({ group: 'Edit', label: 'Make the picked into form fields (for PDFs)', keys: [], run: () => {
    const Ls = selLayers().filter(L => TYPES.includes(L.type)); if (!Ls.length) return status('Pick the boxes or texts to fill in first');
    for (const L of Ls) if (!kind(L)) Object.assign(L.p, { ffKind: L.type === 'rect' && L.p.w < 60 && L.p.h < 60 ? 'check' : 'text', ffName: L.p.ffName || L.name });
    commit(); refresh(true); status(`${Ls.length} form field${Ls.length === 1 ? '' : 's'}: PDFs made from here can be filled in`);
  } });

  // ----- for agents -----
  Object.assign(LIVE.ops, {
    form_field: a => {
      if (a?.list) return { ok: true, fields: S.layers.filter(kind).map(L => ({ layer: L.name, id: L.id, kind: L.p.ffKind, name: L.p.ffName || L.name, starts_as: L.type === 'text' && ['text', 'lines'].includes(L.p.ffKind) ? L.p.text : L.p.ffValue, choices: L.p.ffOptions || undefined, ticked: L.p.ffOn || undefined, required: L.p.ffNeeded || undefined })) };
      const L = S.layers.find(l => String(l.id) === String(a?.layer) || l.name === a?.layer); if (!L) throw new Error(`No layer ${JSON.stringify(a?.layer)}`);
      if (!TYPES.includes(L.type)) throw new Error(`${L.name} is a ${L.type}: fields are boxes, ovals, drawn shapes or text`);
      const k = a.kind ?? (kind(L) || 'text'); if (!KINDS.some(([v]) => v === k)) throw new Error(`kind is ${KINDS.map(([v]) => v).join(', ')}`);
      const p = { ffKind: k };
      if (a.name != null) p.ffName = String(a.name); else if (!L.p.ffName) p.ffName = L.name;
      if (a.starts_as != null) { if (L.type === 'text' && (k === 'text' || k === 'lines')) p.text = String(a.starts_as); else p.ffValue = String(a.starts_as); }
      if (a.choices != null) p.ffOptions = [].concat(a.choices).join(', ');
      if (a.ticked != null) p.ffOn = !!a.ticked;
      if (a.required != null) p.ffNeeded = !!a.required;
      if (a.letter_size != null) p.ffSize = Math.max(0, +a.letter_size || 0);
      Object.assign(L.p, p); commit(); refresh(true);
      return { ok: true, layer: L.name, kind: k, name: L.p.ffName || L.name };
    },
  });
  return { KINDS, gather, plan, hides };
})();
