// ---------- Animated SVG ----------
// File > Export as animated SVG: the film (or the picked layers) as one SVG that plays by itself in any browser and
// on web pages, sharp at any size. Each layer is looked at moment by moment: one that never changes is written once;
// one that only moves, turns, grows or fades is written once and moved by the file's own animation; one that changes
// in other ways (its colour, its shape, its words) is written as each look it takes, shown in turn. Layers SVG cannot
// draw go in as pictures, as in Export as SVG. It loops, or plays once and holds its last moment. Agents use
// export_animated_svg.
const SvgAnim = (() => {
  const r4 = v => Math.round(v * 1e4) / 1e4, pc = v => r4(v * 100) + '%';
  // one moment's drawing, its pieces and the shapes it refers to, with names of its own so moments never clash
  function moment(t, k, ids, transparent) {
    const parts = [], r = Design.svgOf({ ids, t, transparent, parts }), P = `m${k}_`;
    const rename = s => s.replace(/\bid="([^"]+)"/g, (m, id) => `id="${P}${id}"`).replace(/url\(#([^)]+)\)/g, (m, id) => `url(#${P}${id})`).replace(/href="#([^"]+)"/g, (m, id) => `href="#${P}${id}"`);
    const defs = new Map(); for (const d of r.defs) { const s = rename(d), m = /\bid="([^"]+)"/.exec(s); if (m) defs.set(m[1], s); }
    return { P, box: r.box, defs, parts: new Map(parts.map(q => [q.k, rename(q.s)])), order: parts.map(q => q.k) };
  }
  const refsOf = (s, M) => { const out = new Set(), walk = x => { for (const m of x.matchAll(/(?:url\(#|href="#)([^)"]+)/g)) if (!out.has(m[1]) && M.defs.has(m[1])) { out.add(m[1]); walk(M.defs.get(m[1])); } }; walk(s); return [...out]; };
  // the same look at two moments: the piece and what it refers to, with each moment's own names put aside
  const lookOf = (s, M) => [s, ...refsOf(s, M).map(id => M.defs.get(id))].join('').split(M.P).join('m#_');
  const MAT = /transform="matrix\(([^)]+)\)"/g, OPA = / opacity="([\d.]+)"/g;
  const mats = s => [...s.matchAll(MAT)].map(m => m[1].trim().split(/[\s,]+/).map(Number));
  const bare = s => s.replace(MAT, 'transform="M"').replace(OPA, '');
  const imageAt = s => { const m = /^<image x="([-\d.]+)" y="([-\d.]+)" width="([-\d.]+)" height="([-\d.]+)"(.*)$/s.exec(s); return m ? { x: +m[1], y: +m[2], rest: `${m[3]}|${m[4]}|${m[5]}` } : null; };
  const mul = (A, B) => [A[0] * B[0] + A[2] * B[1], A[1] * B[0] + A[3] * B[1], A[0] * B[2] + A[2] * B[3], A[1] * B[2] + A[3] * B[3], A[0] * B[4] + A[2] * B[5] + A[4], A[1] * B[4] + A[3] * B[5] + A[5]];
  const inv = A => { const d = A[0] * A[3] - A[1] * A[2]; if (Math.abs(d) < 1e-12) return null; return [A[3] / d, -A[1] / d, -A[2] / d, A[0] / d, (A[2] * A[5] - A[3] * A[4]) / d, (A[1] * A[4] - A[0] * A[5]) / d]; };
  const near = (A, B) => A.every((v, i) => Math.abs(v - B[i]) <= 1e-3 * Math.max(1, Math.abs(v), Math.abs(B[i])));

  function make({ fps = 24, start = 0, end = S.dur, ids = null, transparent = false, loop = true } = {}) {
    const N = Math.max(1, Math.min(1200, Math.round((end - start) * fps))), D = N / fps, Ms = [];
    for (let k = 0; k < N; k++) Ms.push(moment(start + k / fps, k, ids, transparent));
    // every piece in drawing order: the page, then each frame's fill and clip before its first layer, the layers,
    // and each frame's end where the frame itself stands in the list
    const at = new Map(S.layers.map((L, i) => [String(L.id), i])), firstIn = id => { const i = S.layers.findIndex(L => String(groupOf(L)?.id) === id || String(L.id) === id); return i < 0 ? 1e9 : i; };
    const rank = key => { if (key === 'bg') return -1; const [kind, id] = key.includes(':') ? key.split(':') : ['L', key.slice(1)];
      return kind === 'fill' ? firstIn(id) * 4 : kind === 'open' ? firstIn(id) * 4 + 1 : kind === 'close' ? (at.get(id) ?? 1e9) * 4 + 3 : (at.get(id) ?? 1e9) * 4 + 2; };
    const order = [...new Set(Ms.flatMap(M => M.order))].sort((p, q) => rank(p) - rank(q));
    const defsOut = new Map(), css = [], body = []; let still = 0, moved = 0, looks = 0, an = 0;
    const take = (s, M) => { for (const id of refsOf(s, M)) defsOut.set(id, M.defs.get(id)); return s; };
    const anim = (name, frames, timing) => { css.push(`@keyframes ${name}{${frames.join('')}}`); return `animation:${name} ${r4(D)}s ${timing} ${loop ? 'infinite' : '1 forwards'}`; };
    for (const key of order) {
      const seq = Ms.map(M => M.parts.has(key) ? { s: M.parts.get(key), M } : null), first = seq.find(Boolean); if (!first) continue;
      // frames' own fills and their clipping are taken as they first come
      if (!key.startsWith('L')) { body.push(take(first.s, first.M)); continue; }
      const looksAll = seq.map(q => q ? lookOf(q.s, q.M) : null);
      if (looksAll.every(l => l === looksAll[0])) { body.push(take(first.s, first.M)); still++; continue; }
      // the same drawing, only moved, turned, grown or faded: written once, its place and fade kept moment by moment
      const shape = seq.map(q => q ? lookOf(bare(q.s), q.M) : null).filter(Boolean), img0 = imageAt(first.s);
      let rel = null;
      if (shape.every(l => l === shape[0])) {
        const base = mats(first.s), B0 = base.length ? inv(base[0]) : null;
        if (B0) { rel = seq.map(q => { if (!q) return null; const m = mats(q.s); if (m.length !== base.length) return undefined; const R = mul(m[0], B0); return m.every((x, j) => near(x, mul(R, base[j]))) ? R : undefined; });
          if (rel.some(R => R === undefined)) rel = null; }
      } else if (img0 && seq.every(q => !q || imageAt(q.s)?.rest === img0.rest)) rel = seq.map(q => q ? (({ x, y }) => [1, 0, 0, 1, x - img0.x, y - img0.y])(imageAt(q.s)) : null);
      if (rel) {
        const name = 'a' + ++an, op = seq.map(q => q ? (q.s.match(/ opacity="([\d.]+)"/)?.[1] ?? 1) : 0).map(Number), frames = [];
        seq.forEach((q, k) => { const R = rel[k] || rel.find(Boolean); frames.push(`${pc(k / N)}{transform:matrix(${R.map(r4).join(',')});opacity:${r4(op[k])}}`); });
        { const k = N - 1, R = rel[k] || rel.find(Boolean); frames.push(`100%{transform:matrix(${R.map(r4).join(',')});opacity:${r4(op[k])}}`); }
        body.push(`<g style="${anim(name, frames, 'linear')}">${take(first.s.replace(OPA, ''), first.M)}</g>`); moved++; continue;
      }
      // a look of its own at each change, each shown in its turn
      let k = 0;
      while (k < N) { if (!seq[k]) { k++; continue; } let j = k + 1; while (j < N && looksAll[j] === looksAll[k]) j++;
        const name = 'a' + ++an, frames = [`0%{opacity:${k === 0 ? 1 : 0}}`];
        if (k > 0) frames.push(`${pc(k / N)}{opacity:1}`); if (j < N) frames.push(`${pc(j / N)}{opacity:0}`); frames.push(`100%{opacity:${j >= N ? 1 : 0}}`);
        body.push(`<g style="${anim(name, frames, 'step-end')}">${take(seq[k].s, seq[k].M)}</g>`); looks++; k = j; }
    }
    const [x, y, w, h] = Ms[0].box;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${r4(w)}" height="${r4(h)}" viewBox="${r4(x)} ${r4(y)} ${r4(w)} ${r4(h)}">`
      + (css.length ? `<style>${css.join('')}</style>` : '') + (defsOut.size ? `<defs>${[...defsOut.values()].join('')}</defs>` : '') + body.join('') + '</svg>';
    return { svg, seconds: r4(D), moments: N, still, moved, looks };
  }
  async function exportNow(picked) {
    const ids = picked ? selLayers().map(L => L.id) : null; if (picked && !ids.length) return status('Select the layers to export first');
    status('Making the animated SVG…'); await Fonts.ready(S.layers);
    try { const r = make({ ids }), blob = new Blob([r.svg], { type: 'image/svg+xml' });
      const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `${projectName}${picked ? '-selection' : ''}-animated.svg` }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      status(`Saved ${a.download}: ${r.still} still, ${r.moved} moving, ${r.looks} looks shown in turn`); return r; }
    catch (e) { status(e.message); }
  }
  COMMANDS.push({ group: 'File', label: 'Export as animated SVG', keys: [], run: () => exportNow(false) });
  COMMANDS.push({ group: 'File', label: 'Export selection as animated SVG', keys: [], run: () => exportNow(true) });
  LIVE.ops.export_animated_svg = async a => {
    await Fonts.ready(S.layers);
    const ids = a?.layers?.length ? a.layers.map(v => (S.layers.find(l => String(l.id) === String(v) || l.name === v) || (() => { throw new Error(`No layer ${JSON.stringify(v)}`); })()).id) : null;
    const fps = [10, 12, 15, 24, 25, 30, 60].includes(+a?.fps) ? +a.fps : 24, start = Math.max(0, +a?.start || 0), end = Math.min(S.dur, a?.end != null ? +a.end : S.dur);
    if (!(end > start)) throw new Error('The end must come after the start');
    return { ok: true, ...make({ fps, start, end, ids, transparent: !!a?.transparent, loop: a?.loop !== false }) };
  };
  return { make, exportNow };
})();
