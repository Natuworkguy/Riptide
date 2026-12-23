// ---------- Comments: notes pinned to a spot on the canvas and a moment on the timeline, for reviewing together ----------
// Press C (or the speech bubble over the canvas) and click where something needs saying: a numbered pin goes there,
// at the playhead's moment, with what you type. Its pin shows from that moment for two seconds (or until the end you
// give it), so a note on a cut or a word turns up as the video plays; a tick on the timeline marks each one. A click
// on a pin opens it to reply, resolve or delete. The list (the bubble's menu) has every comment, a click going to it,
// and copies or saves them all as text with their times, for whoever makes the changes. Comments are kept in the
// project file and are never in an export. Agents use list_comments, add_comment, reply_comment, resolve_comment.
const Comments = (() => {
  const SHOW = 2;
  let placing = false, showDone = false, openId = null;
  const all = () => (S.comments ||= []);
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const who = () => localStorage.getItem('riptide.commentName') || '';
  async function name() {
    let n = who(); if (n) return n;
    n = await UI.prompt('Your name on comments', 'You', 'Save'); if (n == null) return null;
    n = n.trim() || 'You'; localStorage.setItem('riptide.commentName', n); return n;
  }
  const when = t => { const s = (Date.now() - t) / 1000; if (s < 45) return 'just now'; if (s < 3600) return `${Math.round(s / 60) || 1} min ago`; if (s < 86400) return `${Math.round(s / 3600)} h ago`; return new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }); };
  const shownAt = (c, t) => (showDone || !c.done) && t >= c.t - 1 / FPS / 2 && t <= (c.end ?? c.t + SHOW);
  // a pin's place on the screen
  const screen = c => { const r = cv.getBoundingClientRect(); return [r.left + c.x / S.w * r.width, r.top + c.y / S.h * r.height]; };
  function add({ text, t = time, x = S.w / 2, y = S.h / 2, by = 'You', end } = {}) {
    text = String(text || '').trim(); if (!text) throw new Error('A comment needs words');
    const list = all(), n = Math.max(0, ...list.map(c => c.n || 0)) + 1;
    const c = { id: 'cm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), n, t: frame(Math.max(0, Math.min(S.dur, +t || 0))), x: Math.max(0, Math.min(S.w, +x)), y: Math.max(0, Math.min(S.h, +y)), text, by, at: Date.now(), done: false, replies: [] };
    if (end != null && +end > c.t) c.end = Math.min(S.dur, +end);
    list.push(c); list.sort((a, b) => a.t - b.t || a.n - b.n); refresh(); return c;
  }
  const find = q => { const list = all(); const s = String(q ?? '').replace(/^#/, ''); return list.find(c => c.id === s) || list.find(c => String(c.n) === s); };

  // ----- on the canvas -----
  // eslint-disable-next-line no-global-assign
  const render0 = render; render = function (showUI = true, ...a) {
    const r = render0.call(this, showUI, ...a);
    if (!showUI || !S.comments?.length) return r;
    const k = S.w / (cv.getBoundingClientRect().width || 1), c = ctx;
    c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.font = `700 ${11 * k}px Inter, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
    for (const m of S.comments) {
      if (!shownAt(m, time) && m.id !== openId) continue;
      const R = 11 * k, x = m.x, y = m.y - R * 1.4;
      // a round speech bubble whose point is on the spot
      c.beginPath(); c.moveTo(m.x, m.y); c.lineTo(x - R * .55, y + R * .7); c.arc(x, y, R, Math.PI * .72, Math.PI * .28); c.closePath();
      c.fillStyle = m.done ? '#8a8f98' : m.id === openId ? '#ffffff' : '#ffb020'; c.shadowColor = 'rgba(0,0,0,.45)'; c.shadowBlur = 6 * k; c.fill(); c.shadowBlur = 0;
      c.lineWidth = 1.5 * k; c.strokeStyle = 'rgba(0,0,0,.55)'; c.stroke();
      c.fillStyle = '#1a1a1a'; c.fillText(String(m.n), x, y + .5 * k);
    }
    c.restore(); return r;
  };
  const pinAt = (px, py) => { const k = S.w / (cv.getBoundingClientRect().width || 1); let best = null, bd = 16 * k;
    for (const m of S.comments || []) { if (!shownAt(m, time) && m.id !== openId) continue; const d = Math.hypot(px - m.x, py - (m.y - 15 * k)); if (d < bd) { bd = d; best = m; } } return best; };
  cv.addEventListener('pointerdown', async e => {
    if (e.button !== 0) return;
    const [px, py] = toCanvas(e);
    if (placing) {
      e.stopImmediatePropagation(); e.preventDefault(); setPlacing(false);
      const by = await name(); if (by == null) return;
      compose(px, py, by); return;
    }
    const m = pinAt(px, py); if (!m) return;
    e.stopImmediatePropagation(); e.preventDefault(); openThread(m);
  }, true);
  cv.addEventListener('pointermove', e => { if (placing) return; const [px, py] = toCanvas(e); cv.classList.toggle('overpin', !!pinAt(px, py)); });
  function setPlacing(v) { placing = v; cv.classList.toggle('placing', v); $('#cmBtn')?.classList.toggle('on', v); if (v) status('Click where the comment goes (Esc to stop)'); }
  addEventListener('keydown', e => { if (placing && e.key === 'Escape') setPlacing(false); });

  // a point on the screen to hang a popover from
  function anchorAt(x, y) { let a = document.getElementById('cmAnchor'); if (!a) { a = document.createElement('div'); a.id = 'cmAnchor'; a.style.cssText = 'position:fixed;width:1px;height:1px;pointer-events:none'; document.body.appendChild(a); } a.style.left = x + 'px'; a.style.top = y + 'px'; return a; }
  function compose(px, py, by) {
    const n = document.createElement('div'); n.className = 'cmpop';
    n.innerHTML = `<div class="cmhead"><b>New comment</b><span>at ${fmtTime(time)}</span></div>
      <textarea rows="3" placeholder="Say what should change"></textarea>
      <div class="cmbtns"><button class="btn primary" data-cpost>Post</button><button class="btn" data-ccancel>Cancel</button></div>`;
    const ta = n.querySelector('textarea');
    const post = () => { const text = ta.value.trim(); if (!text) return ta.focus(); const c = add({ text, x: px, y: py, by }); UI.close(); openId = null; render(); status(`Comment ${c.n} added at ${fmtTime(c.t)}`); };
    n.addEventListener('click', e => { if (e.target.closest('[data-cpost]')) post(); else if (e.target.closest('[data-ccancel]')) UI.close(); });
    ta.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); post(); } e.stopPropagation(); });
    const [sx, sy] = screen({ x: px, y: py }); UI.popover(anchorAt(sx, sy), n); setTimeout(() => ta.focus(), 30);
  }
  function openThread(m) {
    openId = m.id; render();
    const n = document.createElement('div'); n.className = 'cmpop';
    const msg = (by, at, text) => `<div class="cmmsg"><div class="cmby"><b>${esc(by)}</b><small>${esc(when(at))}</small></div><p>${esc(text)}</p></div>`;
    n.innerHTML = `<div class="cmhead"><b>Comment ${m.n}</b><span>at ${fmtTime(m.t)}${m.done ? ', resolved' : ''}</span></div>
      ${msg(m.by, m.at, m.text)}${(m.replies || []).map(r => msg(r.by, r.at, r.text)).join('')}
      <textarea rows="2" placeholder="Reply"></textarea>
      <div class="cmbtns"><button class="btn primary" data-creply>Reply</button><button class="btn" data-cdone>${m.done ? 'Open again' : 'Resolve'}</button><button class="ib" data-cdel title="Delete this comment">${ICON.trash}</button></div>`;
    const ta = n.querySelector('textarea');
    const reply = async () => { const text = ta.value.trim(); if (!text) return ta.focus(); const by = await name(); if (by == null) return; m.replies.push({ by, text, at: Date.now() }); refresh(); openThread(m); };
    n.addEventListener('click', async e => {
      if (e.target.closest('[data-creply]')) reply();
      else if (e.target.closest('[data-cdone]')) { m.done = !m.done; refresh(); UI.close(); status(m.done ? `Comment ${m.n} resolved` : `Comment ${m.n} open again`); }
      else if (e.target.closest('[data-cdel]')) { S.comments = all().filter(c => c !== m); UI.close(); refresh(); status(`Comment ${m.n} deleted`); }
    });
    ta.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); reply(); } e.stopPropagation(); });
    const [sx, sy] = screen(m); UI.popover(anchorAt(sx, sy), n, () => { openId = null; render(); });
  }

  // ----- the list -----
  function asText() {
    const list = all(); if (!list.length) return '';
    return `${projectName}: ${list.length} comment${list.length > 1 ? 's' : ''}\n\n` + list.map(c => `#${c.n} at ${fmtTime(c.t)}${c.done ? ' (resolved)' : ''}, ${c.by}: ${c.text}` + (c.replies || []).map(r => `\n    ${r.by}: ${r.text}`).join('')).join('\n');
  }
  function openList(anchor = $('#cmBtn')) {
    const n = document.createElement('div'); n.className = 'cmpop cmlist';
    const paint = () => {
      const list = all().filter(c => showDone || !c.done), done = all().filter(c => c.done).length;
      n.innerHTML = `<div class="cmhead"><b>Comments</b><button class="btn" data-cnew>Add a comment</button></div>
        ${list.length ? `<div class="cmrows">${list.map(c => `<button class="cmrow${c.done ? ' done' : ''}" data-cgo="${esc(c.id)}"><b>${c.n}</b><span>${esc(c.text)}</span><small>${fmtTime(c.t)}</small></button>`).join('')}</div>`
          : `<p class="note">${all().length ? 'Every comment is resolved.' : 'No comments yet. Add one, then click where it goes on the canvas.'}</p>`}
        <div class="cmbtns">${done ? `<button class="btn" data-cshow>${showDone ? 'Hide' : 'Show'} resolved (${done})</button>` : ''}${all().length ? '<button class="btn" data-ccopy>Copy as text</button><button class="btn" data-csave>Save as a file</button>' : ''}</div>`;
    };
    n.addEventListener('click', async e => {
      const go = e.target.closest('[data-cgo]');
      if (go) { const m = find(go.dataset.cgo); if (m) { UI.close(); seek(m.t); openThread(m); } }
      else if (e.target.closest('[data-cnew]')) { UI.close(); setPlacing(true); }
      else if (e.target.closest('[data-cshow]')) { showDone = !showDone; paint(); render(); }
      else if (e.target.closest('[data-ccopy]')) { try { await navigator.clipboard.writeText(asText()); status('Comments copied as text'); } catch { status('Could not copy: the browser said no'); } }
      else if (e.target.closest('[data-csave]')) { const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([asText()], { type: 'text/plain' })), download: `${projectName} comments.txt` }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); status('Saved the comments as a text file'); }
    });
    paint(); UI.popover(anchor, n);
  }

  // ----- on the timeline: a tick for each comment -----
  // eslint-disable-next-line no-global-assign
  const tracks0 = renderTracks; renderTracks = function (...a) {
    const r = tracks0.apply(this, a); const rl = document.querySelector('#tlc .ruler .tln') || document.querySelector('#tlc .tln');
    if (rl) for (const m of S.comments || []) { if (m.done && !showDone) continue;
      const k = document.createElement('div'); k.className = 'cmk' + (m.done ? ' done' : ''); k.style.left = t2x(m.t) + 'px'; k.textContent = m.n; k.title = `Comment ${m.n}: ${m.text}`;
      k.addEventListener('pointerdown', e => { e.stopPropagation(); seek(m.t); setTimeout(() => openThread(m), 30); }); rl.append(k); }
    return r;
  };

  // ----- the button over the canvas, and commands -----
  ICON.comment ||= ic('<path d="M3 3.5h10a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H7l-3 2.5v-2.5H3a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1Z"/>');
  const btn = document.createElement('button'); btn.className = 'ib'; btn.id = 'cmBtn'; btn.dataset.tip = 'Comments  C'; btn.innerHTML = ICON.comment;
  (document.getElementById('rulersBtn') || document.getElementById('guides'))?.after(btn); btn.onclick = () => openList(btn);
  const cmd = (label, keys, run) => { const c = { group: 'Review', label, keys: keys ? [keys] : [], run }; COMMANDS.push(c); for (const k of c.keys) BINDINGS.set(k, c); };
  cmd('Add a comment', 'c', () => setPlacing(!placing));
  cmd('Comments…', '', () => openList());
  cmd('Next comment', '', () => { const m = all().find(c => !c.done && c.t > time + 1e-6) || all().find(c => !c.done); if (!m) return status('No open comments'); seek(m.t); openThread(m); });

  // ----- agents -----
  const brief = c => ({ id: c.id, number: c.n, time: c.t, end: c.end ?? null, x: Math.round(c.x), y: Math.round(c.y), by: c.by, text: c.text, resolved: !!c.done, replies: (c.replies || []).map(r => ({ by: r.by, text: r.text })) });
  const need = a => { const m = find(a?.comment); if (!m) throw new Error(`No comment ${JSON.stringify(a?.comment)}: give its number or id (list_comments lists them)`); return m; };
  Object.assign(LIVE.ops, {
    list_comments: a => ({ ok: true, comments: all().filter(c => a?.resolved == null || !!c.done === !!a.resolved).map(brief) }),
    add_comment: a => { const c = add({ text: a?.text, t: a?.time ?? time, x: a?.x ?? S.w / 2, y: a?.y ?? S.h / 2, by: a?.by || 'Agent', end: a?.end }); return { ok: true, message: `comment ${c.n} at ${fmtTime(c.t)}`, comment: brief(c) }; },
    reply_comment: a => { const m = need(a), text = String(a?.text || '').trim(); if (!text) throw new Error('A reply needs words'); m.replies.push({ by: a?.by || 'Agent', text, at: Date.now() }); refresh(); return { ok: true, comment: brief(m) }; },
    resolve_comment: a => { const m = need(a); m.done = a?.resolved !== false; refresh(); return { ok: true, message: `comment ${m.n} ${m.done ? 'resolved' : 'open again'}`, comment: brief(m) }; },
  });
  return { add, list: all, asText, openList, openThread, setPlacing, get placing() { return placing; } };
})();
