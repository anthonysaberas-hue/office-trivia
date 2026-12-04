/* Office Trivia: the game rules as pure state transitions.
   No DOM code here. Used by the browser (window.TriviaGame) and by Node tests (require). */
(function (root) {
  'use strict';

  const POINTS = { Easy: 1, Medium: 2, Hard: 3 };
  const LEVELS = ['Easy', 'Medium', 'Hard'];
  const SURPRISE_ID = 'surprise';
  const SURPRISE_POINTS = 5;
  const TURN_CAP = 5;
  const RANDOM_MULTIPLIER = 2;
  const QUESTION_SECONDS = 30;
  const STEAL_SECONDS = 5;
  const TEAM_COLORS = ['#ff6b4a', '#2ec4b6', '#ffd23f', '#9b5de5'];

  const clone = (x) => JSON.parse(JSON.stringify(x));
  const tileId = (categoryIndex, level) => categoryIndex + '-' + level;

  function shuffle(list, rng) {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function startTimer(seconds, now) {
    return { duration: seconds, endsAt: now + seconds * 1000, remaining: null };
  }

  function timerRemaining(timer, now) {
    if (!timer) return 0;
    if (timer.remaining !== null) return timer.remaining;
    return Math.max(0, (timer.endsAt - now) / 1000);
  }

  function questionsLeft(state) {
    return Object.values(state.tiles).reduce((n, t) => n + (t.questions.length - t.used), 0);
  }

  function eligibleStealers(state) {
    if (!state.steal) return [];
    return state.teams.map((_, i) => i).filter((i) => i !== state.steal.missedBy && !state.steal.tried.includes(i));
  }

  function recordBank(s, team, value) {
    if (!s.stats.biggestBank || value > s.stats.biggestBank.value) s.stats.biggestBank = { team, value };
  }

  function bankPot(s) {
    const value = s.pot;
    if (value > 0) {
      s.teams[s.active].score += value;
      recordBank(s, s.active, value);
    }
    s.pot = 0;
    return value;
  }

  function leaders(s) {
    const top = Math.max(...s.teams.map((t) => t.score));
    return s.teams.map((_, i) => i).filter((i) => s.teams[i].score === top);
  }

  function drawTiebreak(s, env) {
    const hard = Object.values(s.tiles).filter((t) => t.level === 'Hard' && t.id !== SURPRISE_ID && t.used < t.questions.length);
    s.tiebreak.tried = [];
    s.tiebreak.answering = null;
    s.revealed = false;
    s.timer = null;
    if (!hard.length) { s.tiebreak.qid = null; return; }
    const tile = hard[Math.floor(env.rng() * hard.length)];
    s.tiebreak.qid = tile.questions[tile.used];
    tile.used += 1;
  }

  function finish(s, env) {
    s.current = null; s.steal = null; s.timer = null; s.outcome = null; s.pot = 0;
    const top = leaders(s);
    if (top.length === 1) { s.winner = top[0]; s.phase = 'over'; return s; }
    s.tiebreak = { teams: top, tried: [], answering: null, qid: null };
    s.phase = 'tiebreak';
    drawTiebreak(s, env);
    return s;
  }

  // Tiles the Random button can land on: any regular tile with questions left.
  function randomCandidates(state) {
    return Object.values(state.tiles).filter((t) => t.id !== SURPRISE_ID && t.used < t.questions.length);
  }

  function canRandom(state) {
    return state.phase === 'board' && !state.randomUsed && randomCandidates(state).length > 0;
  }

  function endTurn(s, env) {
    s.turnsTaken[s.active] += 1;
    s.pot = 0; s.correctThisTurn = 0; s.current = null; s.revealed = false;
    s.outcome = null; s.steal = null; s.timer = null; s.randomUsed = false;
    const next = (s.active + 1) % s.teams.length;
    if (questionsLeft(s) === 0 || (s.lastRound && next === s.firstTeam)) return finish(s, env);
    s.active = next;
    s.phase = 'board';
    return s;
  }

  function createGame(teamNames, bank, env) {
    if (teamNames.length < 2 || teamNames.length > 4) throw new Error('Need 2 to 4 teams');
    const tiles = {};
    for (const t of Object.values(bank.tiles)) {
      tiles[t.id] = {
        id: t.id, category: t.category, level: t.level, points: t.points, used: 0,
        questions: t.id === SURPRISE_ID ? shuffle(t.questions, env.rng) : t.questions.slice(),
      };
    }
    const first = Math.floor(env.rng() * teamNames.length);
    return {
      phase: 'rules',
      teams: teamNames.map((name, i) => ({ name, score: 0, color: TEAM_COLORS[i] })),
      categories: bank.categories.slice(),
      questions: clone(bank.questions),
      tiles,
      firstTeam: first,
      active: first,
      turnsTaken: teamNames.map(() => 0),
      pot: 0,
      correctThisTurn: 0,
      randomUsed: false,
      current: null,
      revealed: false,
      outcome: null,
      steal: null,
      tiebreak: null,
      timer: null,
      lastRound: false,
      winner: null,
      stats: { biggestBank: null, biggestCrash: null, steals: teamNames.map(() => 0), stolen: teamNames.map(() => 0) },
    };
  }

  function reduce(state, action, env) {
    const s = clone(state);
    const now = env.now;
    switch (action.type) {
      case 'BEGIN':
        if (s.phase !== 'rules') return state;
        s.phase = 'board';
        return s;

      case 'PICK':
      case 'PICK_RANDOM': {
        if (s.phase !== 'board') return state;
        const random = action.type === 'PICK_RANDOM';
        let tile;
        if (random) {
          // Once per turn: a random open regular tile (never Surprise) for double points.
          const open = randomCandidates(s);
          if (s.randomUsed || !open.length) return state;
          tile = open[Math.floor(env.rng() * open.length)];
          s.randomUsed = true;
        } else {
          tile = s.tiles[action.tileId];
          if (!tile || tile.used >= tile.questions.length) return state;
        }
        s.current = { qid: tile.questions[tile.used], tileId: tile.id, points: random ? tile.points * RANDOM_MULTIPLIER : tile.points, random };
        tile.used += 1;
        s.revealed = false;
        s.outcome = null;
        s.phase = 'question';
        s.timer = startTimer(QUESTION_SECONDS, now);
        return s;
      }

      case 'CORRECT': {
        if (s.phase !== 'question') return state;
        s.pot += s.current.points;
        s.correctThisTurn += 1;
        s.revealed = true;
        s.timer = null;
        if (s.correctThisTurn >= TURN_CAP || questionsLeft(s) === 0) {
          const team = s.active;
          const value = bankPot(s);
          s.outcome = { kind: 'autobank', team, value };
          s.phase = 'reveal';
        } else {
          s.phase = 'decide';
        }
        return s;
      }

      case 'BANK':
        if (s.phase !== 'decide') return state;
        bankPot(s);
        return endTurn(s, env);

      case 'RISK':
        if (s.phase !== 'decide') return state;
        s.phase = 'board';
        s.current = null;
        s.revealed = false;
        return s;

      case 'WRONG': {
        if (s.phase !== 'question') return state;
        const lost = s.pot;
        if (lost > 0 && (!s.stats.biggestCrash || lost > s.stats.biggestCrash.value)) s.stats.biggestCrash = { team: s.active, value: lost };
        s.steal = { value: lost + s.current.points, missedBy: s.active, tried: [], answering: null };
        s.pot = 0;
        s.timer = null;
        s.phase = 'steal';
        return s;
      }

      case 'STEAL_SELECT': {
        if (s.phase !== 'steal' || s.steal.answering !== null) return state;
        if (!eligibleStealers(s).includes(action.team)) return state;
        s.steal.answering = action.team;
        s.timer = startTimer(STEAL_SECONDS, now);
        return s;
      }

      case 'STEAL_CORRECT': {
        if (s.phase !== 'steal' || s.steal.answering === null) return state;
        const team = s.steal.answering;
        const value = s.steal.value;
        s.teams[team].score += value;
        s.stats.steals[team] += 1;
        s.stats.stolen[team] += value;
        recordBank(s, team, value);
        s.steal.answering = null;
        s.outcome = { kind: 'steal', team, value };
        s.timer = null;
        s.revealed = true;
        s.phase = 'reveal';
        return s;
      }

      case 'STEAL_WRONG':
        if (s.phase !== 'steal' || s.steal.answering === null) return state;
        s.steal.tried.push(s.steal.answering);
        s.steal.answering = null;
        s.timer = null;
        if (eligibleStealers(s).length === 0) {
          s.outcome = { kind: 'nosteal', value: s.steal.value };
          s.revealed = true;
          s.phase = 'reveal';
        }
        return s;

      case 'NO_STEAL':
        if (s.phase !== 'steal') return state;
        s.steal.answering = null;
        s.outcome = { kind: 'nosteal', value: s.steal.value };
        s.timer = null;
        s.revealed = true;
        s.phase = 'reveal';
        return s;

      case 'NEXT':
        if (s.phase !== 'reveal') return state;
        return endTurn(s, env);

      case 'LAST_ROUND':
        if (s.lastRound || s.phase === 'over' || s.phase === 'tiebreak') return state;
        s.lastRound = true;
        return s;

      case 'END_NOW':
        // Host ends the game immediately. Any unbanked pot is lost; a tie for first still plays a tiebreaker.
        if (s.phase === 'over' || s.phase === 'tiebreak') return state;
        return finish(s, env);

      case 'ADJUST': {
        const team = s.teams[action.team];
        if (!team || s.phase === 'over') return state;
        const score = Math.max(0, team.score + action.delta);
        if (score === team.score) return state;
        team.score = score;
        return s;
      }

      case 'TIMER_TOGGLE':
        if (!s.timer) return state;
        if (s.timer.remaining === null) {
          s.timer.remaining = timerRemaining(s.timer, now);
        } else if (s.timer.remaining <= 0) {
          return state; // stays paused at 0; nothing to re-arm
        } else {
          s.timer.endsAt = now + s.timer.remaining * 1000;
          s.timer.remaining = null;
        }
        return s;

      case 'TIMER_RESTART':
        if (!s.timer) return state;
        s.timer = startTimer(s.timer.duration, now);
        return s;

      case 'TB_SELECT': {
        const tb = s.tiebreak;
        if (s.phase !== 'tiebreak' || !tb.qid || tb.answering !== null) return state;
        if (!tb.teams.includes(action.team) || tb.tried.includes(action.team)) return state;
        tb.answering = action.team;
        s.timer = startTimer(STEAL_SECONDS, now);
        return s;
      }

      case 'TB_CORRECT':
        if (s.phase !== 'tiebreak' || s.tiebreak.answering === null) return state;
        s.winner = s.tiebreak.answering;
        s.revealed = true;
        s.timer = null;
        s.phase = 'over';
        return s;

      case 'TB_WRONG': {
        const tb = s.tiebreak;
        if (s.phase !== 'tiebreak' || tb.answering === null) return state;
        tb.tried.push(tb.answering);
        tb.answering = null;
        s.timer = null;
        if (tb.teams.every((t) => tb.tried.includes(t))) drawTiebreak(s, env);
        return s;
      }

      case 'TB_WIN':
        if (s.phase !== 'tiebreak' || !s.tiebreak.teams.includes(action.team)) return state;
        s.winner = action.team;
        s.timer = null;
        s.phase = 'over';
        return s;

      default:
        return state;
    }
  }

  function awards(state) {
    const st = state.stats;
    const out = [];
    if (st.biggestBank) out.push({ title: 'Biggest bank', team: st.biggestBank.team, detail: `${st.biggestBank.value} points in one go` });
    let thief = -1;
    st.steals.forEach((n, i) => {
      if (n > 0 && (thief === -1 || n > st.steals[thief] || (n === st.steals[thief] && st.stolen[i] > st.stolen[thief]))) thief = i;
    });
    if (thief !== -1) {
      const n = st.steals[thief];
      out.push({ title: 'Best thief', team: thief, detail: `${n} steal${n === 1 ? '' : 's'}, ${st.stolen[thief]} points` });
    }
    if (st.biggestCrash) out.push({ title: 'Boldest crash', team: st.biggestCrash.team, detail: `lost a pot of ${st.biggestCrash.value}` });
    return out;
  }

  const api = {
    POINTS, LEVELS, SURPRISE_ID, SURPRISE_POINTS, TURN_CAP, QUESTION_SECONDS, STEAL_SECONDS, RANDOM_MULTIPLIER,
    tileId, createGame, reduce, timerRemaining, questionsLeft, eligibleStealers, awards, canRandom,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.TriviaGame = api;
})(typeof window !== 'undefined' ? window : globalThis);
