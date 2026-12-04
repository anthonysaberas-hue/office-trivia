/* Office Trivia: host window. Owns the game state, Undo, autosave and the link to the display window. */
(function () {
  'use strict';
  const G = window.TriviaGame;
  const Q = window.TriviaQuestions;
  const V = window.TriviaView;
  const esc = V.esc;
  const SAVE_KEY = 'office-trivia-save-v1';
  const UNDO_LIMIT = 50;

  let state = null;
  let history = [];
  let hideAnswers = false;
  let muted = false;
  let displayWin = null;
  let beepedFor = null;
  let audio = null;
  const setup = { names: ['', '', '', ''], bank: null, fileName: '', error: '' };
  const app = document.getElementById('app');
  const env = () => ({ now: Date.now(), rng: Math.random });

  // ---------- state, Undo, autosave ----------
  function showSaveBanner() {
    let el = document.getElementById('save-banner');
    if (!el) {
      el = document.createElement('div');
      el.id = 'save-banner';
      el.setAttribute('role', 'alert');
      el.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:9999;background:#c62828;color:#fff;padding:6px 12px;font:600 14px sans-serif;text-align:center';
      el.textContent = 'Autosave failed: the browser storage is full. Undo history was trimmed.';
      document.body.appendChild(el);
    }
  }
  function save() {
    const write = () => localStorage.setItem(SAVE_KEY, JSON.stringify({ state, history, hideAnswers, muted }));
    try { write(); return; }
    catch (e) { console.warn('Autosave failed', e); }
    showSaveBanner(); // stays visible until the page is reloaded
    history = history.slice(-10);
    try { write(); } catch (e) { console.warn('Autosave failed again after trimming Undo history', e); }
  }
  function loadSave() {
    try { return JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); } catch (e) { return null; }
  }
  function changed() { save(); render(); sendToDisplay(); }

  function dispatch(action) {
    if (!state) return;
    const next = G.reduce(state, action, env());
    if (next === state) return;
    history.push(state);
    if (history.length > UNDO_LIMIT) history.shift();
    state = next;
    changed();
  }

  function undo() {
    if (!history.length) return;
    state = history.pop();
    // A restored running timer would show 0; give the team a fresh clock instead.
    if (state.timer && state.timer.remaining === null) state = G.reduce(state, { type: 'TIMER_RESTART' }, env());
    changed();
  }

  function startGame(names, bank) {
    state = G.createGame(names, bank, env());
    history = [];
    changed();
  }

  function resume() {
    const saved = loadSave();
    if (!saved || !saved.state) return;
    state = saved.state;
    history = saved.history || [];
    hideAnswers = !!saved.hideAnswers;
    muted = !!saved.muted;
    // Don't beep for a timer that had already run out before the reload.
    beepedFor = state.timer && state.timer.remaining === null && Date.now() >= state.timer.endsAt ? state.timer.endsAt : null;
    changed();
  }

  function newGame() {
    if (state && state.phase !== 'over' && !confirm('End this game and go back to setup?')) return;
    state = null;
    history = [];
    try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* ignore */ }
    render();
    sendToDisplay();
  }

  function onStart() {
    const names = setup.names.map((n) => n.trim()).filter(Boolean);
    if (names.length < 2) setup.error = 'Enter at least 2 team names.';
    else if (new Set(names.map((n) => n.toLowerCase())).size !== names.length) setup.error = 'Team names must be different.';
    else if (!setup.bank) setup.error = 'Load the questions file first.';
    else {
      const saved = loadSave();
      if (saved && saved.state && saved.state.phase !== 'over' && !confirm('Starting a new game will replace the saved game. Continue?')) return;
      setup.error = '';
      return startGame(names, setup.bank);
    }
    render();
  }

  // ---------- display window ----------
  function openDisplay() {
    displayWin = window.open('display.html', 'office-trivia-display', 'width=1280,height=720');
  }
  function sendToDisplay() {
    if (displayWin && !displayWin.closed) displayWin.postMessage({ type: 'state', state }, '*');
  }
  window.addEventListener('message', (e) => {
    if (e.source && e.data && e.data.type === 'display-ready') {
      displayWin = e.source;
      e.source.postMessage({ type: 'state', state }, '*'); // reply only to the window that asked
    }
  });

  // ---------- sound ----------
  function beep() {
    if (muted) return;
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.type = 'square';
      osc.frequency.value = 440;
      gain.gain.value = 0.15;
      osc.connect(gain);
      gain.connect(audio.destination);
      osc.start();
      osc.stop(audio.currentTime + 0.6);
    } catch (e) { /* no audio available */ }
  }

  // ---------- questions file ----------
  function readFile(file) {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const wb = XLSX.read(new Uint8Array(reader.result), { type: 'array' });
        // blankrows keeps fully empty rows so "Row N" in warnings matches the Excel row number.
        const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '', blankrows: true });
        setup.bank = Q.parseRows(rows);
        setup.fileName = file.name;
        setup.error = Object.keys(setup.bank.questions).length ? '' :
          'No questions found. The first row must have the headers Category, Level, Question, Answer, Host note.';
        if (setup.error) setup.bank = null;
      } catch (err) {
        setup.bank = null;
        setup.error = 'Could not read that file: ' + err.message;
      }
      render();
    };
    reader.readAsArrayBuffer(file);
  }

  // ---------- rendering ----------
  function render() { if (state) renderGame(); else renderSetup(); }

  function renderSetup() {
    const saved = loadSave();
    const b = setup.bank;
    const resumeBox = saved && saved.state
      ? `<div class="resume"><span>Saved game found: ${saved.state.teams.map((t) => esc(t.name)).join(', ')}</span>` +
        `<span><button class="btn primary" data-action="resume">Resume game</button> <button class="btn" data-action="discard-save">Discard</button></span></div>`
      : '';
    const inputs = setup.names.map((n, i) =>
      `<input type="text" maxlength="20" data-name-index="${i}" value="${esc(n)}" placeholder="Team ${i + 1}${i < 2 ? '' : ' (optional)'}">`).join('');
    let summary = '';
    if (b) {
      const total = Object.keys(b.questions).length;
      const surprise = b.tiles[Q.SURPRISE_ID] ? b.tiles[Q.SURPRISE_ID].questions.length : 0;
      summary = `<div class="summary">✔ ${esc(setup.fileName)}: ${b.categories.length} categories, ${total - surprise} questions + ${surprise} Surprise</div>` +
        (b.warnings.length ? `<ul class="warnings">${b.warnings.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>` : '');
    }
    app.innerHTML = `<div class="setup"><h1>Office Trivia · Host</h1>${resumeBox}
      <section><h2>1 · Teams</h2>${inputs}</section>
      <section><h2>2 · Questions</h2><label class="drop" id="drop">Drop <strong>questions.xlsx</strong> here, or click to choose it<input type="file" id="file" accept=".xlsx" hidden></label>${summary}</section>
      <section><h2>3 · Projector</h2><button class="btn" data-action="open-display">Open display window</button>
        <p class="hint">Drag the new window onto the projector, then double-click it to go full screen.</p></section>
      ${setup.error ? `<p class="error">${esc(setup.error)}</p>` : ''}
      <button class="btn primary" data-action="start">Start game</button></div>`;
  }

  function btn(action, label, cls = '', attrs = '') {
    return `<button class="btn ${cls}" data-action="${action}" ${attrs}>${label}</button>`;
  }
  function teamBtn(action, i) {
    const t = state.teams[i];
    return `<button class="btn team" style="--team:${esc(t.color)}" data-action="${action}" data-team="${i}">${esc(t.name)}</button>`;
  }
  function timerBtns() {
    const paused = state.timer && state.timer.remaining !== null;
    return btn('timer-toggle', paused ? '▶ Resume timer' : '⏸ Pause timer') + btn('timer-restart', '↺ Restart timer');
  }

  function currentQid() {
    if (state.phase === 'tiebreak') return state.tiebreak.qid;
    return state.current ? state.current.qid : null;
  }

  function answerBox() {
    const qid = currentQid();
    if (!qid) return '';
    if (hideAnswers) return '<div class="host-answer hidden">Answers hidden. Use the printed sheet.</div>';
    const q = state.questions[qid];
    return `<div class="host-answer"><div class="label">Answer</div><div class="value">${esc(q.answer)}</div>` +
      (q.note ? `<div class="note">${esc(q.note)}</div>` : '') + '</div>';
  }

  function controls() {
    const s = state;
    switch (s.phase) {
      case 'rules': return btn('begin', 'Show the board →', 'primary');
      case 'board': return `<p class="hint">${esc(s.teams[s.active].name)} picks a tile. Click it on the board.</p>`;
      case 'question': return btn('correct', '✔ Correct', 'good') + btn('wrong', '✘ Wrong', 'bad') + timerBtns();
      case 'decide': return btn('bank', `Bank ${s.pot}`, 'good') + btn('risk', 'Risk it', 'bad');
      case 'steal': {
        const st = s.steal;
        if (st.answering === null) return '<p class="hint">Who buzzed first?</p>' + G.eligibleStealers(s).map((i) => teamBtn('steal-select', i)).join('') + btn('no-steal', 'No steal');
        return `<p class="hint">${esc(s.teams[st.answering].name)} answers for ${st.value}</p>` + btn('steal-correct', '✔ Correct', 'good') + btn('steal-wrong', '✘ Wrong', 'bad') + timerBtns();
      }
      case 'reveal': return btn('next', 'Next team →', 'primary');
      case 'tiebreak': {
        const tb = s.tiebreak;
        let h = '';
        if (!tb.qid) h += '<p class="hint">No Hard questions left. Ask one of your own, then pick the winner.</p>';
        else if (tb.answering === null) h += '<p class="hint">Who buzzed first?</p>' + tb.teams.filter((i) => !tb.tried.includes(i)).map((i) => teamBtn('tb-select', i)).join('');
        else h += btn('tb-correct', '✔ Correct', 'good') + btn('tb-wrong', '✘ Wrong', 'bad') + timerBtns();
        return h + '<p class="hint">Or declare the winner:</p>' + tb.teams.map((i) => teamBtn('tb-win', i)).join('');
      }
      case 'over': return btn('new-game', 'New game', 'primary');
      default: return '';
    }
  }

  function tools() {
    const s = state;
    const adjust = s.teams.map((t, i) =>
      `<div class="adj-row" style="--team:${esc(t.color)}"><span>${esc(t.name)}: ${t.score}</span>` +
      `<button data-action="adjust" data-team="${i}" data-delta="-1">−1</button><button data-action="adjust" data-team="${i}" data-delta="1">+1</button></div>`).join('');
    const ended = s.phase === 'over' || s.phase === 'tiebreak';
    return `<div class="tools">${adjust}
      ${btn('undo', `↶ Undo (${history.length})`, '', history.length ? '' : 'disabled')}
      ${btn('last-round', s.lastRound ? 'Last round is on' : 'Last round', '', s.lastRound || ended ? 'disabled' : '')}
      ${btn('open-display', 'Open display')}
      ${btn('toggle-hide', hideAnswers ? 'Show answers' : 'Hide answers')}
      ${btn('toggle-mute', muted ? 'Unmute' : 'Mute')}
      ${btn('end-now', 'End game now', 'danger', ended ? 'disabled' : '')}
      ${btn('new-game', 'New game', 'danger')}</div>`;
  }

  function renderGame() {
    app.innerHTML = `<div class="host-layout"><div class="stage-wrap"><div class="stage" id="stage">${V.renderStage(state)}</div></div>` +
      `<aside class="panel">${answerBox()}<div class="controls">${controls()}</div>${tools()}</aside></div>`;
    V.updateTimers(document, state, Date.now());
    V.fitText(document);
  }
  window.addEventListener('resize', () => { if (state) V.fitText(document); });

  // ---------- events ----------
  const SIMPLE = {
    begin: 'BEGIN', correct: 'CORRECT', wrong: 'WRONG', bank: 'BANK', risk: 'RISK', next: 'NEXT',
    'steal-correct': 'STEAL_CORRECT', 'steal-wrong': 'STEAL_WRONG', 'no-steal': 'NO_STEAL',
    'timer-toggle': 'TIMER_TOGGLE', 'timer-restart': 'TIMER_RESTART', 'tb-correct': 'TB_CORRECT', 'tb-wrong': 'TB_WRONG',
  };
  const WITH_TEAM = { 'steal-select': 'STEAL_SELECT', 'tb-select': 'TB_SELECT', 'tb-win': 'TB_WIN' };

  document.addEventListener('click', (e) => {
    if (e.detail > 1) return; // ignore the 2nd click of a double-click
    const tile = e.target.closest('[data-tile]');
    if (tile && state) return dispatch({ type: 'PICK', tileId: tile.dataset.tile });
    if (e.target.closest('[data-random]') && state) return dispatch({ type: 'PICK_RANDOM' });
    const el = e.target.closest('[data-action]');
    if (!el) return;
    const a = el.dataset.action;
    const team = Number(el.dataset.team);
    if (SIMPLE[a]) return dispatch({ type: SIMPLE[a] });
    if (WITH_TEAM[a]) return dispatch({ type: WITH_TEAM[a], team });
    switch (a) {
      case 'adjust': return dispatch({ type: 'ADJUST', team, delta: Number(el.dataset.delta) });
      case 'last-round':
        if (confirm('Start the last round? Play continues until every team has had the same number of turns.')) dispatch({ type: 'LAST_ROUND' });
        return;
      case 'end-now':
        if (confirm('End the game now? Any unbanked pot is lost.')) dispatch({ type: 'END_NOW' });
        return;
      case 'undo': return undo();
      case 'open-display': return openDisplay();
      case 'toggle-hide': hideAnswers = !hideAnswers; save(); return render();
      case 'toggle-mute': muted = !muted; save(); return render();
      case 'new-game': return newGame();
      case 'start': return onStart();
      case 'resume': return resume();
      case 'discard-save':
        if (!confirm('Delete the saved game? This cannot be undone.')) return;
        try { localStorage.removeItem(SAVE_KEY); } catch (err) { /* ignore */ }
        return render();
    }
  });

  document.addEventListener('input', (e) => {
    const i = e.target.dataset && e.target.dataset.nameIndex;
    if (i !== undefined) setup.names[Number(i)] = e.target.value;
  });
  document.addEventListener('change', (e) => {
    if (e.target.id === 'file' && e.target.files[0]) readFile(e.target.files[0]);
  });
  window.addEventListener('dragover', (e) => {
    e.preventDefault();
    const drop = document.getElementById('drop');
    if (drop) drop.classList.toggle('over', !!e.target.closest('#drop'));
  });
  window.addEventListener('drop', (e) => {
    e.preventDefault();
    const drop = document.getElementById('drop');
    if (drop) drop.classList.remove('over');
    if (drop && e.target.closest('#drop') && e.dataTransfer.files[0]) readFile(e.dataTransfer.files[0]);
  });

  // ---------- timer tick ----------
  setInterval(() => {
    if (!state) return;
    V.updateTimers(document, state, Date.now());
    const t = state.timer;
    if (t && t.remaining === null && Date.now() >= t.endsAt && beepedFor !== t.endsAt) { beepedFor = t.endsAt; beep(); }
  }, 200);

  // Hook used only by tools/smoke-file.js.
  window.__trivia = { get state() { return state; }, dispatch, startGame, openDisplay };

  render();
})();
