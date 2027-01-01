// Voting, as a whiteboard runs it after a brainstorm: Start a vote (the palette, or a sticky note's right-click
// menu) gives everyone in the project a few votes each (3 unless set; working together, each person has their own).
// While it runs, a click on a note, a frame or any layer puts one of your votes on it, as a dot in its corner, and
// Alt-click takes one back; the bar at the canvas's top left counts how many you have left. Show results puts each
// one's total on it and lists the top ones; Pick the top picks the most voted, to move or mark; End vote stops it,
// keeping the totals on show until Clear votes. Votes are kept with the project. Agents use vote.
const Vote = (() => {
  let bar = null, showing = false;
  const me = () => (typeof Together !== 'undefined' && Together.room()?.name) || 'You';
  const top = L => { let X = L; for (let i = 0; i < 20 && X?.parent != null; i++) X = S.layers.find(l => l.id === X.parent) || X; return X; };
  const votesOn = L => Object.values(L.votes || {}).reduce((s, n) => s + n, 0);
  const myLeft = () => S.vote ? S.vote.each - S.layers.reduce((s, L) => s + (L.votes?.[me()] || 0), 0) : 0;
  const voted = () => S.layers.filter(L => votesOn(L) > 0).sort((a, b) => votesOn(b) - votesOn(a));
  // a note goes by its words, anything else by its name
  const nameOf = L => { const T = L.sticky ? S.layers.find(l => l.parent === L.id && l.type === 'text') : null, w = String(T?.p.text || '').replace(/\s+/g, ' ').trim(); return w ? (w.length > 28 ? w.slice(0, 27) + '…' : w) : L.name; };

  function cast(L, take = false, who = me()) {
    if (!S.vote) throw new Error('No vote is running: start one first'); L = top(L); if (!L) throw new Error('Nothing there to vote for');
    if (take) { if (!(L.votes?.[who] > 0)) return false; L.votes[who]--; if (!L.votes[who]) delete L.votes[who]; if (!Object.keys(L.votes).length) delete L.votes; }
    else { const used = S.layers.reduce((s, X) => s + (X.votes?.[who] || 0), 0); if (used >= S.vote.each) throw new Error(`No votes left: each has ${S.vote.each}`);
      (L.votes ||= {})[who] = (L.votes[who] || 0) + 1; }
    commit(); render(); drawBar(); return true;
  }
  function start(each = 3) { S.vote = { each: Math.max(1, Math.min(20, Math.round(+each || 3))), at: Date.now() }; showing = false; commit(); hook(true); drawBar(); render(); }
  function end() { if (!S.vote) return; delete S.vote; showing = true; commit(); hook(false); drawBar(); render(); }
  function clear() { for (const L of S.layers) delete L.votes; delete S.vote; showing = false; commit(); hook(false); drawBar(); render(); }
  function pickTop(n = 3) { const ls = voted(); if (!ls.length) throw new Error('Nothing has votes yet'); const cut = votesOn(ls[Math.min(n, ls.length) - 1]); const pick = ls.filter(L => votesOn(L) >= cut); setSelection(pick.map(L => L.id)); refresh(); return pick; }

  // ----- on the canvas: the dots, and the totals when shown -----
  (window.UI_MARKS ||= []).push((c, k) => {
    if (!S.vote && !showing) return;
    for (const L of S.layers) { const n = votesOn(L); if (!n || !visibleAt(L, time)) continue; const b = canvasBox(L, time), x = b.x + b.ex, y = b.y - b.ey, mine = L.votes?.[me()] || 0;
      c.save(); c.setTransform(1, 0, 0, 1, 0, 0);
      if (showing && !S.vote) { const s = String(n); c.font = `700 ${13 * k}px Inter, sans-serif`; const w = Math.max(22 * k, c.measureText(s).width + 12 * k), h = 22 * k;
        c.fillStyle = '#7c4dff'; c.beginPath(); c.roundRect(x - w + 4 * k, y - 4 * k, w, h, h / 2); c.fill(); c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(s, x - w / 2 + 4 * k, y - 4 * k + h / 2); }
      else for (let i = 0; i < n; i++) { const cx = x - 8 * k - (i % 6) * 13 * k, cy = y + 8 * k + Math.floor(i / 6) * 13 * k;
        c.fillStyle = i < mine ? '#7c4dff' : 'rgba(124,77,255,.45)'; c.strokeStyle = '#fff'; c.lineWidth = 1.5 * k; c.beginPath(); c.arc(cx, cy, 5 * k, 0, Math.PI * 2); c.fill(); c.stroke(); }
      c.restore(); }
  });
  function down(e) {
    if (!S.vote || e.button !== 0) return; const [x, y] = toCanvas(e), L = hitLayer(x, y); if (!L) return;
    e.preventDefault(); e.stopImmediatePropagation();
    try { const ok = cast(L, e.altKey); status(e.altKey ? (ok ? 'Took a vote back' : 'You have no vote there') : `Voted for ${nameOf(top(L))}: ${myLeft()} left`); } catch (err) { status(err.message); }
  }
  let hooked = false; function hook(on) { if (on && !hooked) { cv.addEventListener('pointerdown', down, true); hooked = true; } else if (!on && hooked) { cv.removeEventListener('pointerdown', down, true); hooked = false; } }

  // ----- the bar -----
  function drawBar() {
    if (!S.vote && !showing) { bar?.remove(); bar = null; return; }
    if (!bar) { bar = document.createElement('div'); bar.className = 'weave-bar vote-bar'; document.body.appendChild(bar);
      bar.addEventListener('click', e => { const a = e.target.closest('button')?.dataset.a; if (!a) return;
        try { if (a === 'end') end(); else if (a === 'show') { showing = !showing; drawBar(); render(); } else if (a === 'top') { const p = pickTop(3); status(`Picked ${p.map(nameOf).join(', ')}`); } else if (a === 'clear') clear(); } catch (err) { status(err.message); } }); }
    const ls = voted().slice(0, 3);
    bar.innerHTML = S.vote ? `<span>Vote: ${myLeft()} of ${S.vote.each} left</span><button class="btn" data-a="show">${showing ? 'Hide results' : 'Show results'}</button><button class="btn" data-a="end">End vote</button>`
      : `<span>Results${ls.length ? `: ${ls.map(L => `${nameOf(L)} ${votesOn(L)}`).join(', ')}` : ''}</span><button class="btn" data-a="top">Pick the top</button><button class="btn" data-a="clear">Clear votes</button>`;
    const r = cv.getBoundingClientRect(); bar.style.left = Math.max(8, r.left + 8) + 'px'; bar.style.top = Math.max(8, r.top + 8) + 'px';
  }
  // a project opened with a vote running (or another person's vote arriving) picks it up
  const commit0 = window.commit; window.commit = function (...a) { const r = commit0.apply(this, a); if (!!S.vote !== hooked) { hook(!!S.vote); drawBar(); } return r; };
  COMMANDS.push({ group: 'Edit', label: 'Start a vote', keys: [], run: async () => { const v = await UI.prompt('Votes each', '3', 'Start'); if (v != null) { start(+v); status(`Voting: click what you like, ${S.vote.each} votes each; Alt-click takes one back`); } } },
    { group: 'Edit', label: 'End the vote', keys: [], run: () => end() });
  (window.LAYER_MENU ||= []).push(L => L && (L.sticky || L.parent != null && S.layers.find(x => x.id === L.parent)?.sticky) ? [{ label: S.vote ? 'End the vote' : 'Start a vote', act: () => S.vote ? end() : start(3) }] : []);
  LIVE.ops.vote = async a => {
    const act = a?.action || 'results';
    if (act === 'start') { start(a.each ?? 3); return { ok: true, message: `voting: ${S.vote.each} votes each` }; }
    if (act === 'end') { end(); }
    if (act === 'clear') { clear(); return { ok: true, message: 'votes cleared' }; }
    if (act === 'cast' || act === 'take') { const L = S.layers.find(l => String(l.id) === String(a.layer) || l.name === a.layer); if (!L) throw new Error(`No layer ${JSON.stringify(a.layer)}`);
      const ok = cast(L, act === 'take', a.who || me()); if (!ok) throw new Error(`${a.who || me()} has no vote on ${nameOf(top(L))}`); }
    if (act === 'top') { const p = pickTop(a.count ?? 3); return { ok: true, picked: p.map(L => ({ layer: L.id, name: nameOf(L), votes: votesOn(L) })) }; }
    if (!['start', 'end', 'clear', 'cast', 'take', 'top', 'results'].includes(act)) throw new Error('action is start, cast, take, results, top, end or clear');
    return { ok: true, running: !!S.vote, each: S.vote?.each ?? null, left: S.vote ? myLeft() : null, results: voted().map(L => ({ layer: L.id, name: nameOf(L), votes: votesOn(L), by: L.votes })) };
  };
  return { start, end, clear, cast, pickTop, voted, votesOn };
})();
