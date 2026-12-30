// A baseline grid, as in a layout app: even lines down every page, so the lines of text in columns and boxes side by
// side sit on the same lines, and a page's text looks set, not placed. A text with Align to baseline grid on has the
// foot of each line (its baseline) on the grid: its first line on the first grid line at or below where it was, and
// its lines as far apart as the grid, or two or more grid lines when its own spacing is wider. Edit > Baseline
// grid… sets how far apart the lines are and where the first one is from the top of the page, shows the grid on the
// pages, and lines up every text at once. Pictures, PDFs and videos keep where the lines fall. A text in a frame that
// lays out its contents by itself is left as it is, as the frame already places it. Agents use baseline_grid.
const BaselineGrid = (() => {
  const cfg = () => (S.bgrid ||= { on: true, step: 18, start: 72, show: false });
  if (typeof Pages !== 'undefined') Pages.SHARED.add('bgrid');
  // where the foot of the letters sits below the middle a line is drawn at, for this font and size
  const feet = new Map(); let mc = null;
  function foot(o) {
    const k = `${o.font}|${o.weight}|${o.italic}|${o.size}`; if (feet.has(k)) return feet.get(k);
    mc ||= document.createElement('canvas').getContext('2d'); mc.font = Fonts.css(o); mc.textBaseline = 'middle';
    const m = mc.measureText('H'), v = Number.isFinite(m.alphabeticBaseline) ? -m.alphabeticBaseline : Number.isFinite(m.actualBoundingBoxDescent) ? m.actualBoundingBoxDescent : (+o.size || 16) * .3;
    if (feet.size > 400) feet.clear(); feet.set(k, v); return v;
  }
  // the page a text is on, and its top in the text's own coordinates
  const laidOut = L => { let G = typeof groupOf === 'function' ? groupOf(L) : null, n = 0; while (G && n++ < 32) { if (G.p.layout && G.p.layout !== 'none') return true; G = groupOf(G); } return false; };
  function pageTop(L) {
    let G = typeof groupOf === 'function' ? groupOf(L) : null, n = 0; while (G && !G.p.frame && n++ < 32) G = groupOf(G);
    if (!G) return 0; return (G.p.ay ?? G.p.y) - Math.abs(G.p.h0 ?? G.p.h) / 2;
  }
  // a text's state knows the grid it sits on (also while it is being edited, so its lines do not jump)
  const state0 = state;
  state = function (L, t) {
    const o = state0(L, t);
    if (L?.type === 'text' && o.bgrid && cfg().on !== false && !o.words && !laidOut(L) && (+o.rotation || 0) === 0 && Math.abs((+o.scale || 1) - 1) < 1e-6 && Math.abs(Math.abs(+o.sy || 1) - 1) < 1e-6) {
      const c = cfg(); o._bg = { top: pageTop(L), step: Math.max(2, +c.step || 18), start: +c.start || 0 };
    }
    return o;
  };
  // the lines' places, moved down onto the grid
  const lineYs0 = lineYs;
  lineYs = function (o, lines) {
    const Y = lineYs0(o, lines); const g = o?._bg; if (!g || !Y?.ys?.length) return Y;
    const { top, step, start } = g, bo = foot(o), base0 = top + start, y = +o.y || 0;
    const up = b => base0 + Math.ceil((b - base0) / step - 1e-6) * step;
    const out = []; let shift = 0, prevOld = null, prevNew = null;
    for (let i = 0; i < Y.ys.length; i++) {
      const old = y + Y.ys[i] + bo;
      // a line higher than the one before starts a new column: it is set again from its own place
      if (prevOld != null && old <= prevOld + 1e-6) shift = 0;
      let b = up(old + shift); if (prevNew != null && old > prevOld && b < prevNew + step - 1e-6) b = up(prevNew + step);
      shift = b - old; out.push(b - bo - y); prevOld = old; prevNew = b;
    }
    // as tall as reaches over every line, round the same middle
    const lh = lineH(o), reach = Math.max(...out.map(v => Math.abs(v) + lh / 2), Y.h / 2);
    return { ...Y, ys: out, h: Y._cols || o._cols ? Math.max(Y.h, reach * 2) : reach * 2 };
  };

  // ----- the grid on the pages, in the editor -----
  (window.UI_MARKS ||= []).push((c, k) => {
    const s = cfg(); if (!s.show || s.on === false) return;
    const pages = S.layers.filter(L => L.type === 'group' && L.p.frame && !L.hidden && L.parent == null), step = Math.max(2, +s.step || 18);
    c.save(); c.lineWidth = 1 / Math.max(.05, k); c.strokeStyle = 'rgba(0, 170, 220, 0.35)';
    const list = pages.length ? pages : [{ p: { x: S.w / 2, y: S.h / 2, w: S.w, h: S.h }, _canvas: true }];
    for (const F of list) { const o = F._canvas ? F.p : state(F, time), w = Math.abs(o.w), h = Math.abs(o.h), x0 = o.x - w / 2, y0 = o.y - h / 2;
      c.beginPath(); for (let yy = y0 + (+s.start || 0); yy <= y0 + h + 1e-6; yy += step) { c.moveTo(x0, yy); c.lineTo(x0 + w, yy); } c.stroke(); }
    c.restore();
  });

  // ----- the window -----
  const texts = () => S.layers.filter(L => L.type === 'text' && L.p.fnArea == null && !L.p.words);
  function open() {
    const w = document.createElement('div'); w.className = 'modal-wrap';
    const draw = () => { const s = cfg(), on = texts().filter(L => L.p.bgrid).length;
      w.innerHTML = `<div class="modal bgrid"><h3>Baseline grid</h3>
        <p class="bg-note">${on} text${on === 1 ? '' : 's'} on the grid. A text's right-click menu puts it on the grid or takes it off.</p>
        <div class="bg-row"><span>Lines apart</span><input class="mfield" type="number" min="2" step="0.5" data-s="step" value="${s.step}"><span class="bg-unit">px</span></div>
        <div class="bg-row"><span>First line from the top</span><input class="mfield" type="number" min="0" step="1" data-s="start" value="${s.start}"><span class="bg-unit">px</span></div>
        <div class="bg-flags"><label><input type="checkbox" data-s="show" ${s.show ? 'checked' : ''}> Show the grid on the pages</label><label><input type="checkbox" data-s="on" ${s.on !== false ? 'checked' : ''}> Texts follow it</label></div>
        <div class="mbtns"><button class="btn" data-a="none">Take every text off</button><button class="btn" data-a="all">Put every text on it</button><button class="btn primary" data-a="close">Done</button></div></div>`; };
    draw(); document.body.appendChild(w);
    w.addEventListener('pointerdown', e => { if (e.target === w) w.remove(); });
    w.addEventListener('change', e => { const k = e.target.dataset.s; if (!k) return; const s = cfg();
      if (k === 'show' || k === 'on') s[k] = e.target.checked; else { const v = +e.target.value; if (Number.isFinite(v)) s[k] = k === 'step' ? Math.max(2, v) : Math.max(0, v); }
      WRAPS.clear(); commit(); refresh(); draw(); });
    w.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (!b) return;
      if (b.dataset.a === 'close') return w.remove();
      if (b.dataset.a === 'all') for (const L of texts()) L.p.bgrid = true;
      if (b.dataset.a === 'none') for (const L of texts()) delete L.p.bgrid;
      WRAPS.clear(); commit(); refresh(); draw(); });
  }
  COMMANDS.push({ group: 'Edit', label: 'Baseline grid…', keys: [], run: open });
  (window.LAYER_MENU ||= []).push(L => L.type === 'text' && !L.p.words && L.p.fnArea == null ? [{ label: L.p.bgrid ? 'Off the baseline grid' : 'Align to baseline grid', check: !!L.p.bgrid, act: () => { if (L.p.bgrid) delete L.p.bgrid; else L.p.bgrid = true; WRAPS.clear(); commit(); refresh(); } }] : []);

  // ----- for agents -----
  Object.assign(LIVE.ops, {
    baseline_grid: a => {
      a ||= {}; const s = cfg();
      if (a.step != null) s.step = Math.max(2, +a.step || 18); if (a.start != null) s.start = Math.max(0, +a.start || 0);
      if (a.show != null) s.show = !!a.show; if (a.on != null) s.on = !!a.on;
      const pick = v => v === 'all' || v === true ? texts() : [].concat(v).map(x => S.layers.find(l => l.type === 'text' && (String(l.id) === String(x) || l.name === x))).filter(Boolean);
      if (a.align != null) for (const L of pick(a.align)) L.p.bgrid = true;
      if (a.release != null) for (const L of pick(a.release)) delete L.p.bgrid;
      WRAPS.clear(); commit(); refresh();
      return { ok: true, step: s.step, start: s.start, showing: !!s.show, following: s.on !== false, on_grid: texts().filter(L => L.p.bgrid).map(L => L.name) };
    },
  });
  return { open, foot, pageTop };
})();
