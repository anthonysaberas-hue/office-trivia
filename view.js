/* Office Trivia: renders the projector stage as HTML. Shared by the host and display windows.
   The stage never shows an answer before state.revealed is true. */
(function (root) {
  'use strict';
  const G = root.TriviaGame;
  const TIMER = '<div class="timer" data-timer></div>';

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function teamTag(state, i) {
    const t = state.teams[i];
    return `<span class="team-tag" style="--team:${esc(t.color)}">${esc(t.name)}</span>`;
  }

  function scoreboard(state) {
    const playing = !['over', 'tiebreak', 'rules'].includes(state.phase);
    const scores = state.teams.map((t, i) =>
      `<div class="score ${playing && i === state.active ? 'active' : ''}" style="--team:${esc(t.color)}">` +
      `<span class="score-name">${esc(t.name)}</span><span class="score-pts">${t.score}</span></div>`).join('');
    const pot = playing
      ? `<div class="pot"><span>Pot</span><strong>${state.pot}</strong>${state.lastRound ? '<span class="last">Last round</span>' : ''}</div>`
      : '';
    return `<header class="bar">${scores}${pot}</header>`;
  }

  const left = (t) => t.questions.length - t.used;
  const dots = (t) => '●'.repeat(left(t)) + '○'.repeat(t.used);

  function tileButton(state, id, level, points) {
    const t = state.tiles[id];
    if (!t) return '<button class="tile empty" disabled>–</button>';
    const open = left(t) > 0;
    return `<button class="tile lvl-${level.toLowerCase()} ${open ? '' : 'empty'}" data-tile="${id}" ${open ? '' : 'disabled'}>` +
      `<span class="pts">${points}</span><span class="dots">${dots(t)}</span></button>`;
  }

  function board(state) {
    const cards = state.categories.map((cat, ci) => {
      const levels = G.LEVELS.map((l) => tileButton(state, G.tileId(ci, l), l, G.POINTS[l])).join('');
      return `<div class="card"><div class="card-title">${esc(cat)}</div><div class="card-levels">${levels}</div></div>`;
    }).join('');
    const s = state.tiles[G.SURPRISE_ID];
    const surprise = s
      ? `<button class="tile surprise ${left(s) ? '' : 'empty'}" data-tile="${G.SURPRISE_ID}" ${left(s) ? '' : 'disabled'}>` +
        `★ SURPRISE · ${G.SURPRISE_POINTS} pts <span class="dots">${dots(s)}</span></button>`
      : '';
    const canRandom = G.canRandom(state);
    const random = `<button class="tile random ${canRandom ? '' : 'empty'}" data-random ${canRandom ? '' : 'disabled'}>` +
      `🎲 RANDOM · double points${state.randomUsed ? ' <span class="dots">used this turn</span>' : ''}</button>`;
    const who = state.teams[state.active];
    const streak = state.correctThisTurn ? ` · question ${state.correctThisTurn + 1} of ${G.TURN_CAP}` : '';
    return `<div class="turn" style="--team:${esc(who.color)}">${esc(who.name)}: pick a tile${streak}</div>` +
      `<div class="grid">${cards}</div><div class="specials">${random}${surprise}</div>`;
  }

  function questionHead(q, points, random) {
    const label = q.category === 'Surprise' ? '★ Surprise!' : `${esc(q.category)} · ${q.level}`;
    const pts = points ? ` · <strong>${points} pts${random ? ` (×${G.RANDOM_MULTIPLIER})` : ''}</strong>` : '';
    return `<div class="q-head">${random ? '🎲 Random! · ' : ''}${label}${pts}</div>` +
      `<div class="q-text">${esc(q.question)}</div>`;
  }

  const answer = (q) => `<div class="answer">${esc(q.answer)}</div>`;

  function outcomeText(state) {
    const o = state.outcome;
    if (!o) return '';
    if (o.kind === 'autobank') return `${teamTag(state, o.team)} banks ${o.value} automatically`;
    if (o.kind === 'steal') return `${teamTag(state, o.team)} steals ${o.value}!`;
    return `Nobody stole the ${o.value} points`;
  }

  function rules() {
    return `<div class="rules"><h2>How to play</h2><ul>
      <li>On your turn, pick any tile: <b>Easy 1</b> · <b>Medium 2</b> · <b>Hard 3</b> · <b>★ Surprise 5</b></li>
      <li>Feeling lucky? Once per turn, hit <b>🎲 Random</b>: a random category and level for <b>double points</b>.</li>
      <li>You have <b>30 seconds</b>. A right answer puts the points in your <b>pot</b>.</li>
      <li>Then <b>bank</b> (the points are safe and your turn ends) or <b>risk</b> (pick another tile).</li>
      <li>A wrong answer loses the pot. Other teams buzz in to <b>steal</b> the pot plus the question's value. They get 5 seconds and no penalty for missing.</li>
      <li>5 right answers in a row bank automatically.</li>
      <li>The highest banked score wins.</li></ul></div>`;
  }

  function over(state) {
    const w = state.teams[state.winner];
    const ranking = state.teams.map((t, i) => ({ t, i }))
      .sort((a, b) => b.t.score - a.t.score || (b.i === state.winner) - (a.i === state.winner));
    const rows = ranking.map(({ t }, k) =>
      `<li style="--team:${esc(t.color)}"><span>${k + 1}. ${esc(t.name)}</span><strong>${t.score}</strong></li>`).join('');
    const awards = G.awards(state).map((a) =>
      `<div class="award"><div class="award-title">${esc(a.title)}</div>${teamTag(state, a.team)}<div class="award-detail">${esc(a.detail)}</div></div>`).join('');
    const tb = state.tiebreak;
    const tbAnswer = tb && tb.qid && state.revealed && state.questions[tb.qid]
      ? `<div class="answer">Tiebreaker answer: ${esc(state.questions[tb.qid].answer)}</div>` : '';
    return `<div class="winner" style="--team:${esc(w.color)}">🏆 ${esc(w.name)} wins!</div>${tbAnswer}<ol class="ranking">${rows}</ol><div class="awards">${awards}</div>`;
  }

  function tiebreak(state) {
    const tb = state.tiebreak;
    const q = tb.qid ? state.questions[tb.qid] : null;
    return `<div class="banner steal">Tiebreaker!</div><div class="steal-who">${tb.teams.map((i) => teamTag(state, i)).join(' vs ')}</div>` +
      (q ? questionHead(q, 0) : '<div class="q-text">The host asks the final question</div>') +
      (tb.answering !== null ? `<div class="steal-who">${teamTag(state, tb.answering)} is answering</div>${TIMER}` : '<div class="steal-who">Buzz in!</div>');
  }

  function renderTitle() {
    return '<div class="title-screen"><h1>Office Trivia</h1><p>Push your luck</p></div>';
  }

  function renderStage(state) {
    if (!state) return renderTitle();
    const q = state.current ? state.questions[state.current.qid] : null;
    const pts = state.current ? state.current.points : 0;
    let body = '';
    switch (state.phase) {
      case 'rules': body = rules(); break;
      case 'board': body = board(state); break;
      case 'question': body = questionHead(q, pts, state.current.random) + TIMER; break;
      case 'decide': body = questionHead(q, pts, state.current.random) + answer(q) + `<div class="banner good">Correct! Pot is ${state.pot}. Bank it or risk it?</div>`; break;
      case 'steal': {
        const st = state.steal;
        const who = st.answering !== null ? `${teamTag(state, st.answering)} is answering` : 'Buzz in!';
        body = questionHead(q, pts, state.current.random) + `<div class="banner steal">Steal for ${st.value}!</div><div class="steal-who">${who}</div>` + (st.answering !== null ? TIMER : '');
        break;
      }
      case 'reveal': body = questionHead(q, pts, state.current.random) + answer(q) + `<div class="banner">${outcomeText(state)}</div>`; break;
      case 'tiebreak': body = tiebreak(state); break;
      case 'over': body = over(state); break;
    }
    return scoreboard(state) + `<main class="body phase-${state.phase}">${body}</main>`;
  }

  function updateTimers(doc, state, now) {
    const el = doc.querySelector('[data-timer]');
    if (!el || !state || !state.timer) return;
    const r = G.timerRemaining(state.timer, now);
    el.textContent = Math.ceil(r);
    el.classList.toggle('low', r > 0 && r <= state.timer.duration / 3);
    el.classList.toggle('done', r <= 0);
    el.classList.toggle('paused', state.timer.remaining !== null);
  }

  // Shrinks the question text until the stage body fits, so long questions never spill over the scoreboard.
  // Call after every render and on window resize.
  function fitText(doc) {
    const body = doc.querySelector('.stage .body');
    const q = body && body.querySelector('.q-text');
    if (!q) return;
    q.style.fontSize = '';
    let size = parseFloat(getComputedStyle(q).fontSize);
    for (let i = 0; i < 40 && size > 12 && body.scrollHeight > body.clientHeight + 1; i++) {
      size *= 0.92;
      q.style.fontSize = size + 'px';
    }
  }

  root.TriviaView = { renderStage, renderTitle, updateTimers, fitText, esc };
})(window);
