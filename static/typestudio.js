// Typography Studio: a small, editable type system for title cards and kinetic
// sequences. The preview and insertion share the same layout and keyframes.
// Nothing is added to the project until the user chooses Add to project.
const TypeStudio = (() => {
  const THEMES = {
    signal: { label: 'Signal', note: 'Bold sans, a single bright accent', paper: '#171923', ink: '#f8f9fc', accent: '#b5f458', face: 'Arial', weight: 800, body: 'Arial' },
    editorial: { label: 'Editorial', note: 'Warm ivory, confident serif', paper: '#f5f0e6', ink: '#22201c', accent: '#923d2e', face: 'Georgia', weight: 400, body: 'Arial' },
    product: { label: 'Product', note: 'Cool black, clean blue highlights', paper: '#10141c', ink: '#f7f9fd', accent: '#91caff', face: 'Inter', weight: 600, body: 'Inter' },
    poster: { label: 'Poster', note: 'Vermilion with high-contrast type', paper: '#862d25', ink: '#fff8ed', accent: '#ffe095', face: 'Arial', weight: 800, body: 'Arial' },
  };
  const MOTIONS = { rise: 'Lift & settle', tracking: 'Tracking settle', punch: 'Quick scale', cut: 'Still / hard cut' };
  const round = n => Math.round(n * 1000) / 1000;
  const finite = (name, value, min, max) => {
    if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) throw new Error(`${name}: use a number from ${min} to ${max}`);
    return value;
  };
  const words = (v, name, maximum, required = false) => {
    if (v == null && !required) return '';
    if (typeof v !== 'string') throw new Error(`${name}: enter text`);
    const text = v.trim();
    if (required && !text) throw new Error(`${name}: enter text`);
    if (text.length > maximum) throw new Error(`${name}: at most ${maximum} characters; split long copy into beats`);
    return text;
  };
  const key = (t, v, ease = 'linear') => ({ t: round(t), v: round(v), ease });
  const measure = () => document.createElement('canvas').getContext('2d');
  // The same wrap, font, spacing and metrics as the editor's actual text.
  // Binary search fits long headlines or multi-line copy into the safe area.
  function fit(c, props, maxW, maxH, maxSize, tracking = false) {
    const sample = size => {
      const p = { ...DEFAULTS, ...props, size, wrapW: maxW, spacing: props.spacingFactor * size };
      setFont(c, p);
      const lines = caseText(p).split('\n');
      const widths = lines.map(l => c.measureText(l).width + (tracking ? Math.max(0, [...l].length - 1) * size * .025 : 0));
      return { p, width: Math.max(0, ...widths), height: lineYs(p, lines).h };
    };
    let lo = .5, hi = Math.max(.5, maxSize);
    for (let i = 0; i < 19; i++) {
      const mid = (lo + hi) / 2, m = sample(mid);
      if (m.width <= maxW && m.height <= maxH) lo = mid; else hi = mid;
    }
    const result = sample(Math.floor(lo * 100) / 100);
    if (result.width > maxW + .1 || result.height > maxH + .1 || result.p.size < Math.min(maxSize, 3))
      throw new Error('This text does not fit at a readable size. Shorten it or split it into more beats.');
    delete result.p.spacingFactor;
    // Store only the properties authored here, not a second copy of defaults.
    return { props: { ...props, size: result.p.size, spacing: result.p.spacing, wrapW: maxW }, height: result.height };
  }
  const style = (font, weight, fill, align, spacingFactor = 0, lineh = 110) =>
    ({ font, weight, fill, align, spacingFactor, lineh, italic: false, strokeWidth: 0 });
  function move(item, motion, start, end, distance, fadeOut) {
    const keys = item.keys, p = item.p, d = end - start, enter = Math.min(.46, d * .32), exit = Math.min(.16, d * .17);
    item.in = round(start); item.out = round(end);
    if (motion === 'cut') { if (fadeOut) item.out = round(end - .001); return; }
    keys.opacity = [key(start, 0, 'easeOut'), key(start + Math.min(.19, enter), 1)];
    if (motion === 'rise') keys.y = [key(start, p.y + distance, 'quartOut'), key(start + enter, p.y)];
    if (motion === 'punch') keys.scale = [key(start, .92, 'quartOut'), key(start + enter, 1)];
    if (motion === 'tracking') keys.spacing = [key(start, p.spacing + p.size * .025, 'quartOut'), key(start + enter, p.spacing)];
    if (fadeOut) keys.opacity.push(key(end - exit, 1, 'easeIn'), key(end, 0));
  }
  function plan(a, w = S.w, h = S.h) {
    if (!a || typeof a !== 'object' || Array.isArray(a)) throw new Error('Choose typography settings');
    finite('Canvas width', w, 1, 16384); finite('Canvas height', h, 1, 16384);
    const kind = a.kind ?? 'sequence', theme = a.theme ?? 'product', motion = a.motion ?? 'rise', align = a.align ?? 'center';
    if (!['sequence', 'title'].includes(kind)) throw new Error('kind: sequence or title');
    if (!Object.hasOwn(THEMES, theme)) throw new Error('theme: ' + Object.keys(THEMES).join(', '));
    if (!Object.hasOwn(MOTIONS, motion)) throw new Error('motion: ' + Object.keys(MOTIONS).join(', '));
    if (!['center', 'left'].includes(align)) throw new Error('align: center or left');
    if (a.background != null && typeof a.background !== 'boolean') throw new Error('background: true or false');
    const skin = THEMES[theme], start = finite('Start (seconds)', a.start ?? 0, 0, 599), unit = Math.min(w, h), safe = w * .82;
    let at = start, made = [], cuts = [];
    const c = measure(), add = (type, p, name) => { const clean = { ...p }; delete clean.spacingFactor;
      const item = { type, name, p: clean, keys: {} }; made.push(item); return item; };
    if (kind === 'sequence') {
      if (!Array.isArray(a.beats) || !a.beats.length || a.beats.length > 24) throw new Error('Enter 1–24 beats, one phrase per beat');
      for (const [i, b] of a.beats.entries()) {
        if (!b || typeof b !== 'object' || Array.isArray(b)) throw new Error(`Beat ${i + 1}: use text, duration and optional accent`);
        const text = words(b.text, `Beat ${i + 1}`, 180, true);
        if (b.accent != null && typeof b.accent !== 'boolean') throw new Error(`Beat ${i + 1}: accent must be true or false`);
        const d = finite(`Beat ${i + 1} seconds`, b.duration ?? a.seconds ?? 1.6, .5, 30), end = round(at + d);
        const f = fit(c, { text, ...style(skin.face, skin.weight, b.accent ? skin.accent : skin.ink, align, -.018, 102) },
          safe, h * .52, unit * .225, motion === 'tracking');
        const L = add('text', { ...f.props, x: w / 2, y: h / 2 }, `Beat ${String(i + 1).padStart(2, '0')} · ${text.replace(/\n/g, ' ').slice(0, 42)}`);
        move(L, motion, at, end, Math.min(unit * .055, h * .06), i !== a.beats.length - 1);
        cuts.push({ at: round(at), duration: round(end - at), text });
        at = end;
      }
    } else {
      const headline = words(a.headline, 'Headline', 240, true), kicker = words(a.kicker, 'Kicker', 80), detail = words(a.detail, 'Detail', 420);
      const d = finite('Title seconds', a.seconds ?? 4, 1, 60);
      at = round(start + d);
      const lines = [];
      if (kicker) lines.push({ role: 'Kicker', fit: fit(c, { text: kicker, ...style(skin.body, 700, skin.accent, align, .10, 115) }, safe, h * .12, unit * .039, motion === 'tracking') });
      lines.push({ role: 'Headline', fit: fit(c, { text: headline, ...style(skin.face, skin.weight, skin.ink, align, -.025, 104) }, safe, h * .38, unit * .165, motion === 'tracking') });
      if (detail) lines.push({ role: 'Detail', fit: fit(c, { text: detail, ...style(skin.body, 400, skin.ink, align, 0, 130) }, safe, h * .19, unit * .043, motion === 'tracking') });
      const gap = unit * .045, block = lines.reduce((v, l) => v + l.fit.height, 0) + gap * (lines.length - 1);
      let top = (h - block) / 2;
      lines.forEach((line, i) => {
        const L = add('text', { ...line.fit.props, x: w / 2, y: top + line.fit.height / 2 }, `Title · ${line.role}`);
        const first = motion === 'cut' ? start : start + i * Math.min(.13, d * .09);
        move(L, motion, first, at, unit * .035, false);
        top += line.fit.height + gap;
      });
      cuts.push({ at: start, duration: d, text: headline });
    }
    if (at > 600) throw new Error('The sequence exceeds the 600-second timeline. Choose an earlier start or shorter beats.');
    if (a.background !== false) made.unshift({ type: 'rect', name: 'Typography · Background', p: { x: w / 2, y: h / 2, w, h, fill: skin.paper, strokeWidth: 0 }, keys: {}, in: round(start), out: round(at) });
    return { kind, theme, start: round(start), end: round(at), duration: round(at - start), width: w, height: h, layers: made, cuts, background: a.background !== false };
  }
  // One transaction: validate and compute everything before touching S. The
  // generated result is ordinary editable layers with the timeline's keys.
  function insert(a) {
    if (S.mode === 'model') throw new Error('Switch to Video or Image mode first');
    const opts = { ...a, start: a?.start ?? time };
    if (S.mode === 'image') {
      if (opts.kind !== 'title') throw new Error('Kinetic sequences need Video mode');
      opts.start = 0; opts.motion = 'cut';
    }
    const m = plan(opts), ids = [], oldDuration = S.dur, oldLayers = S.layers.length, oldUid = uid;
    try {
      S.dur = Math.max(S.dur, Math.ceil(m.end * FPS) / FPS);
      for (const spec of m.layers) {
        const L = makeLayer(spec.type, spec.p, spec.name);
        L.in = spec.in; L.out = spec.out; L.keys = structuredClone(spec.keys);
        ids.push(L.id);
      }
    } catch (e) {
      S.layers.splice(oldLayers); S.dur = oldDuration; uid = oldUid; throw e;
    }
    // Do not seek via seek(), which records a separate history step.
    if (playing) togglePlay();
    // Land on the first settled title, not a blank entrance frame or a
    // later beat that's outside the current time range.
    const hero = m.kind === 'title' ? m.layers.findIndex(L => L.name === 'Title · Headline') : m.layers.findIndex(L => L.type === 'text');
    time = m.start + Math.min(1, m.cuts[0].duration * .55);
    setSelection([ids[hero]]); tab = 'props'; refresh(); syncAudio(true);
    status(`Added ${m.kind === 'title' ? 'a title card' : m.cuts.length + ' type beats'} · ${ids.length} editable layers · Undo removes them all`);
    return { ok: true, ids, start: m.start, end: m.end, duration: m.duration, beats: m.cuts };
  }

  // This preview uses the same text painter and key interpolation as the
  // editor, but no project layers or history are changed.
  function preview(canvas, m, t) {
    const ctx = canvas.getContext('2d'), k = Math.min(1, 640 / m.width, 400 / m.height);
    const w = Math.max(1, Math.round(m.width * k)), h = Math.max(1, Math.round(m.height * k));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    ctx.setTransform(w / m.width, 0, 0, h / m.height, 0, 0);
    ctx.clearRect(0, 0, m.width, m.height);
    if (!m.background) { ctx.fillStyle = '#32353a'; ctx.fillRect(0, 0, m.width, m.height); }
    for (const [i, spec] of m.layers.entries()) {
      if (t < spec.in - .00001 || t > spec.out + .00001) continue;
      const L = { ...spec, id: -10000 - i, p: { ...DEFAULTS, ...spec.p } };
      const o = { ...L.p };
      for (const key of Object.keys(L.keys)) o[key] = val(L, key, t);
      if (o.opacity <= 0) continue;
      ctx.save(); ctx.globalAlpha = o.opacity; ctx.translate(o.x, o.y); ctx.scale(o.scale, o.scale);
      drawContent(ctx, L, o, t); ctx.restore();
    }
  }

  function open() {
    if (S.mode === 'model') return status('Switch to Video or Image mode for typography');
    if (document.querySelector('.typestudio')) return;
    const owner = S, w = document.createElement('div');
    w.className = 'modal-wrap typestudio';
    w.innerHTML = `<div class="modal ts-dialog" role="dialog" aria-modal="true" aria-label="Typography Studio">
      <div class="ts-header"><div><h3>Typography Studio</h3><p>Design expressive type, then edit every layer and keyframe.</p></div><button class="ib ts-close" aria-label="Close">×</button></div>
      <div class="ts-columns"><form class="ts-form">
        <label>Format<select name="kind" class="mfield"><option value="sequence">Kinetic type sequence</option><option value="title">Title card / poster</option></select></label>
        <div class="ts-sequence"><label>One phrase per beat<textarea name="beats" rows="6" class="mfield" spellcheck="true">A new point of view.\n*See it differently.\nMake it yours.</textarea></label><small>Put * at the start of a beat to use the accent colour.</small></div>
        <div class="ts-title" hidden><label>Kicker<input name="kicker" class="mfield" value="DESIGNED FOR EVERY DAY"></label><label>Headline<textarea name="headline" rows="2" class="mfield">Made for the way you move.</textarea></label><label>Detail<textarea name="detail" rows="2" class="mfield">Thoughtful design. A little more freedom.</textarea></label></div>
        <fieldset class="ts-themes"><legend>Type and colour</legend>${Object.entries(THEMES).map(([id, t]) => `<label class="ts-theme" style="--paper:${t.paper};--ink:${t.ink};--accent:${t.accent}"><input type="radio" name="theme" value="${id}" ${id === 'product' ? 'checked' : ''}><span><b>Aa</b><strong>${t.label}</strong><small>${t.note}</small></span></label>`).join('')}</fieldset>
        <div class="ts-row"><label>Alignment<select name="align" class="mfield"><option value="center">Centered</option><option value="left">Left aligned</option></select></label><label>Motion<select name="motion" class="mfield">${Object.entries(MOTIONS).map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select></label></div>
        <div class="ts-row ts-timing"><label><span data-seconds>Seconds per beat</span><input type="number" name="seconds" class="mfield" min=".5" max="30" step=".1" value="1.6"></label><label>Start (seconds)<input type="number" name="start" class="mfield" min="0" max="599" step=".1"></label></div>
        <label class="ts-check"><input type="checkbox" name="background" checked> Add a background layer</label>
      </form><section class="ts-preview"><div class="ts-view"><canvas aria-label="Type preview"></canvas></div><div class="ts-transport"><button type="button" class="tb" data-play>Play preview</button><input type="range" min="0" max="1" step=".01" value=".5" aria-label="Preview time"><output>0.0 s</output></div>
        <div class="ts-beats" aria-label="Preview beats"></div><p class="ts-summary"></p><p class="ts-error" role="alert" hidden></p></section></div>
      <footer class="mbtns"><button class="btn" data-guide>Learn in the Guide Library</button><button class="btn ts-close">Cancel</button><button class="btn primary" data-add-type>Add to project</button></footer></div>`;
    document.body.appendChild(w);
    const form = w.querySelector('form'), f = form.elements, canvas = w.querySelector('canvas'), slider = w.querySelector('input[type=range]'), out = w.querySelector('output');
    const play = w.querySelector('[data-play]'), error = w.querySelector('.ts-error'), confirm = w.querySelector('[data-add-type]');
    const mode = S.mode === 'image'; f.start.value = mode ? '0' : round(time);
    if (mode) { f.kind.value = 'title'; f.kind.disabled = true; f.motion.value = 'cut'; f.motion.disabled = true; f.start.disabled = true; }
    let m, raf = 0, active = false, last = 0, previewAt = 0;
    const read = () => ({
      kind: f.kind.value, theme: f.theme.value, align: f.align.value, motion: f.motion.value, seconds: Number(f.seconds.value), start: Number(f.start.value), background: f.background.checked,
      kicker: f.kicker.value, headline: f.headline.value, detail: f.detail.value,
      beats: f.beats.value.split('\n').map(s => s.trim()).filter(Boolean).map(text => ({ accent: text.startsWith('*'), text: text.replace(/^\*\s*/, ''), duration: Number(f.seconds.value) })),
    });
    const pause = () => { active = false; cancelAnimationFrame(raf); play.textContent = 'Play preview'; };
    const draw = () => { if (!m) return; const t = +slider.value; preview(canvas, m, m.start + t); out.textContent = t.toFixed(1) + ' s';
      w.querySelectorAll('.ts-beats button').forEach((b, i) => b.classList.toggle('on', m.start + t >= m.cuts[i].at - .001 && m.start + t <= m.cuts[i].at + m.cuts[i].duration + .001)); };
    const tick = now => { if (!active || !w.isConnected) return pause(); if (last) { previewAt = Math.min(+slider.max, previewAt + (now - last) / 1000); slider.value = String(previewAt); } last = now; draw(); if (previewAt >= +slider.max) pause(); else raf = requestAnimationFrame(tick); };
    const refreshPreview = (typeChange = false) => {
      pause(); const title = f.kind.value === 'title';
      w.querySelector('.ts-title').hidden = !title; w.querySelector('.ts-sequence').hidden = title;
      w.querySelector('[data-seconds]').textContent = title ? 'Title length (sec)' : 'Seconds per beat';
      f.seconds.min = title ? '1' : '.5'; f.seconds.max = title ? '60' : '30';
      if (typeChange) f.seconds.value = title ? '4' : '1.6';
      try {
        m = plan(read(), owner.w, owner.h); error.hidden = true; confirm.disabled = false; play.disabled = false;
        slider.max = String(Math.max(0, m.duration - .001)); slider.value = String(Math.min(+slider.max, title ? 1 : m.cuts[0].duration * .55));
        const beats = w.querySelector('.ts-beats'); beats.replaceChildren(...m.cuts.map((beat, i) => {
          const b = document.createElement('button'); b.type = 'button'; b.className = 'tb'; b.textContent = `${i + 1} · ${beat.text.replace(/\n/g, ' ').slice(0, 26)}`; b.title = beat.text;
          b.onclick = () => { pause(); slider.value = String(Math.min(+slider.max, beat.at - m.start + beat.duration * .55)); draw(); }; return b;
        }));
        w.querySelector('.ts-summary').textContent = `${m.layers.length} editable layers · ${m.duration.toFixed(1)} s · ${owner.w} × ${owner.h}. Adds at the playhead; existing layers are kept.`; draw();
      } catch (e) { m = null; confirm.disabled = true; play.disabled = true; error.textContent = e.message; error.hidden = false; w.querySelector('.ts-beats').replaceChildren(); w.querySelector('.ts-summary').textContent = ''; }
    };
    const close = () => { pause(); w.remove(); removeEventListener('keydown', escape, true); };
    const escape = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); close(); } };
    addEventListener('keydown', escape, true);
    form.addEventListener('submit', e => e.preventDefault());
    form.addEventListener('input', e => refreshPreview(e.target === f.kind));
    slider.oninput = () => { pause(); draw(); };
    play.onclick = () => { if (active) return pause(); if (!m) return; if (+slider.value >= +slider.max) slider.value = '0'; active = true; last = 0; previewAt = +slider.value; play.textContent = 'Pause preview'; raf = requestAnimationFrame(tick); };
    w.addEventListener('click', e => { if (e.target === w || e.target.closest('.ts-close')) close(); });
    w.querySelector('[data-guide]').onclick = () => { close(); Guides.open('typography-studio'); };
    confirm.onclick = () => {
      if (S !== owner) { close(); return status('The project changed; open Typography Studio again.'); }
      try { insert(read()); close(); } catch (e) { error.textContent = e.message; error.hidden = false; }
    };
    refreshPreview(mode);
    f.beats.focus(); if (mode) f.headline.focus();
  }
  COMMANDS.push({ group: 'Text', label: 'Typography Studio: titles and kinetic type…', keys: [], run: open });
  document.getElementById('typeStudio')?.addEventListener('click', open);
  Object.assign(LIVE.ops, { make_typography: insert });
  return { THEMES, MOTIONS, plan, insert, open, preview };
})();
