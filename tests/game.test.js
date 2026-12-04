const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('../game.js');
const Q = require('../questions.js');

const env = (now = 0) => ({ now, rng: () => 0 });

function rows({ categories = ['Geo', 'Hist'], perTile = 3, surprise = 6 } = {}) {
  const out = [];
  for (const c of categories) for (const l of ['Easy', 'Medium', 'Hard']) for (let i = 1; i <= perTile; i++)
    out.push({ Category: c, Level: l, Question: `${c} ${l} ${i}?`, Answer: `${c}-${l}-${i}`, 'Host note': '' });
  for (let i = 1; i <= surprise; i++) out.push({ Category: 'Surprise', Level: 'Hard', Question: `Surprise ${i}?`, Answer: `S${i}`, 'Host note': '' });
  return out;
}

// rng always 0, so team 0 starts.
function newGame(teams = ['Red', 'Blue', 'Gold'], opts) {
  const s = G.createGame(teams, Q.parseRows(rows(opts)), env());
  return G.reduce(s, { type: 'BEGIN' }, env());
}

// Applies actions in order and fails if any of them is ignored.
function play(s, ...actions) {
  for (const a of actions) {
    const action = typeof a === 'string' ? { type: a } : a;
    const next = G.reduce(s, action, env());
    assert.notEqual(next, s, `${action.type} was ignored in phase "${s.phase}"`);
    s = next;
  }
  return s;
}
const pick = (tileId) => ({ type: 'PICK', tileId });
const bankTurn = (s, tile) => play(s, pick(tile), 'CORRECT', 'BANK');

test('starts on the rules screen with the rng-chosen team, then shows the board', () => {
  const s0 = G.createGame(['Red', 'Blue'], Q.parseRows(rows()), { now: 0, rng: () => 0.99 });
  assert.equal(s0.phase, 'rules');
  assert.equal(s0.active, 1);
  assert.equal(G.reduce(s0, { type: 'BEGIN' }, env()).phase, 'board');
});

test('correct adds the value to the pot; bank moves it to the score and ends the turn', () => {
  let s = play(newGame(), pick('0-Medium'), 'CORRECT');
  assert.equal(s.phase, 'decide');
  assert.equal(s.pot, 2);
  assert.equal(s.teams[0].score, 0);
  s = play(s, 'BANK');
  assert.equal(s.teams[0].score, 2);
  assert.equal(s.pot, 0);
  assert.equal(s.active, 1);
  assert.equal(s.phase, 'board');
});

test('risk keeps the same team and the pot keeps growing', () => {
  const s = play(newGame(), pick('0-Easy'), 'CORRECT', 'RISK', pick('1-Hard'), 'CORRECT');
  assert.equal(s.active, 0);
  assert.equal(s.pot, 4);
  assert.equal(s.correctThisTurn, 2);
});

test('a tile serves its questions in order and cannot be picked once empty', () => {
  let s = play(newGame(), pick('0-Easy'));
  assert.equal(s.questions[s.current.qid].question, 'Geo Easy 1?');
  s = play(s, 'CORRECT', 'RISK', pick('0-Easy'), 'CORRECT', 'RISK', pick('0-Easy'), 'CORRECT', 'RISK');
  assert.equal(G.reduce(s, pick('0-Easy'), env()), s);
});

test('the 5th correct answer in a turn banks automatically', () => {
  let s = play(newGame(),
    pick('0-Hard'), 'CORRECT', 'RISK', pick('0-Hard'), 'CORRECT', 'RISK',
    pick('1-Hard'), 'CORRECT', 'RISK', pick('1-Hard'), 'CORRECT', 'RISK', pick('0-Easy'), 'CORRECT');
  assert.equal(s.phase, 'reveal');
  assert.equal(s.teams[0].score, 13);
  assert.deepEqual(s.outcome, { kind: 'autobank', team: 0, value: 13 });
  s = play(s, 'NEXT');
  assert.equal(s.active, 1);
});

test('Surprise questions are worth 5', () => {
  assert.equal(play(newGame(), pick(G.SURPRISE_ID), 'CORRECT').pot, 5);
});

test('wrong loses the pot and opens a steal worth pot + question value', () => {
  const s = play(newGame(), pick('0-Hard'), 'CORRECT', 'RISK', pick('1-Hard'), 'WRONG');
  assert.equal(s.phase, 'steal');
  assert.equal(s.pot, 0);
  assert.equal(s.steal.value, 6);
  assert.equal(s.teams[0].score, 0);
});

test('a miss on the first question still makes a steal worth that question', () => {
  assert.equal(play(newGame(), pick('0-Medium'), 'WRONG').steal.value, 2);
});

test('a Surprise miss adds 5 to the steal value', () => {
  assert.equal(play(newGame(), pick('0-Easy'), 'CORRECT', 'RISK', pick(G.SURPRISE_ID), 'WRONG').steal.value, 6);
});

test('a steal banks for the stealer, then play passes to the team after the one that missed', () => {
  let s = play(newGame(), pick('0-Hard'), 'WRONG', { type: 'STEAL_SELECT', team: 2 }, 'STEAL_CORRECT');
  assert.equal(s.teams[2].score, 3);
  assert.equal(s.phase, 'reveal');
  assert.deepEqual(s.outcome, { kind: 'steal', team: 2, value: 3 });
  s = play(s, 'NEXT');
  assert.equal(s.active, 1);
});

test('the team that missed cannot steal, and each team gets one try', () => {
  let s = play(newGame(), pick('0-Hard'), 'WRONG');
  assert.equal(G.reduce(s, { type: 'STEAL_SELECT', team: 0 }, env()), s);
  s = play(s, { type: 'STEAL_SELECT', team: 1 }, 'STEAL_WRONG');
  assert.equal(s.phase, 'steal');
  assert.deepEqual(G.eligibleStealers(s), [2]);
  assert.equal(G.reduce(s, { type: 'STEAL_SELECT', team: 1 }, env()), s);
  s = play(s, { type: 'STEAL_SELECT', team: 2 }, 'STEAL_WRONG');
  assert.equal(s.phase, 'reveal');
  assert.deepEqual(s.outcome, { kind: 'nosteal', value: 3 });
  assert.deepEqual(s.teams.map((t) => t.score), [0, 0, 0]);
});

test('no steal ends the steal with nobody scoring', () => {
  const s = play(newGame(), pick('0-Easy'), 'WRONG', 'NO_STEAL');
  assert.equal(s.phase, 'reveal');
  assert.deepEqual(s.outcome, { kind: 'nosteal', value: 1 });
});

test('a steal gives the answering team 5 seconds', () => {
  const s = G.reduce(play(newGame(), pick('0-Easy'), 'WRONG'), { type: 'STEAL_SELECT', team: 1 }, env(0));
  assert.equal(G.timerRemaining(s.timer, 0), 5);
});

test('last round gives every team the same number of turns', () => {
  let s = newGame();                 // Red starts
  s = bankTurn(s, '0-Easy');         // Red +1
  s = play(s, 'LAST_ROUND');         // pressed during Blue's turn
  s = bankTurn(s, '0-Medium');       // Blue +2
  assert.equal(s.phase, 'board');
  assert.equal(s.active, 2);
  s = bankTurn(s, '0-Hard');         // Gold +3, next would be Red again, so the game ends
  assert.equal(s.phase, 'over');
  assert.equal(s.winner, 2);
  assert.deepEqual(s.turnsTaken, [1, 1, 1]);
});

test('the game ends when the last question is answered correctly', () => {
  let s = newGame(['Red', 'Blue'], { categories: ['Geo'], perTile: 1, surprise: 0 });
  s = bankTurn(s, '0-Easy');         // Red 1
  s = bankTurn(s, '0-Medium');       // Blue 2
  s = play(s, pick('0-Hard'), 'CORRECT');
  assert.equal(s.phase, 'reveal');
  assert.equal(s.outcome.kind, 'autobank');
  s = play(s, 'NEXT');
  assert.equal(s.phase, 'over');
  assert.equal(s.winner, 0);         // Red 4, Blue 2
});

test('a miss on the last question still plays the steal before the game ends', () => {
  let s = newGame(['Red', 'Blue'], { categories: ['Geo'], perTile: 1, surprise: 0 });
  s = bankTurn(s, '0-Easy');
  s = bankTurn(s, '0-Medium');
  s = play(s, pick('0-Hard'), 'WRONG');
  assert.equal(s.phase, 'steal');
  s = play(s, { type: 'STEAL_SELECT', team: 1 }, 'STEAL_CORRECT', 'NEXT');
  assert.equal(s.phase, 'over');
  assert.equal(s.winner, 1);         // Blue 5, Red 1
});

test('a tie for first goes to a tiebreaker on an unused, non-Surprise Hard question', () => {
  let s = newGame(['Red', 'Blue']);
  s = bankTurn(s, '0-Medium');
  s = play(s, 'LAST_ROUND');
  s = bankTurn(s, '1-Medium');
  assert.equal(s.phase, 'tiebreak');
  assert.deepEqual(s.tiebreak.teams, [0, 1]);
  const q = s.questions[s.tiebreak.qid];
  assert.equal(q.level, 'Hard');
  assert.notEqual(q.category, 'Surprise');
  const first = s.tiebreak.qid;
  s = play(s, { type: 'TB_SELECT', team: 0 }, 'TB_WRONG', { type: 'TB_SELECT', team: 1 }, 'TB_WRONG');
  assert.notEqual(s.tiebreak.qid, first, 'a new question is drawn when every tied team misses');
  s = play(s, { type: 'TB_SELECT', team: 1 }, 'TB_CORRECT');
  assert.equal(s.phase, 'over');
  assert.equal(s.winner, 1);
});

test('with no Hard questions left, the host declares the tiebreak winner', () => {
  let s = newGame(['Red', 'Blue'], { categories: ['Geo'], perTile: 1, surprise: 0 });
  s = bankTurn(s, '0-Hard');                                                    // Red 3
  s = play(s, pick('0-Easy'), 'CORRECT', 'RISK', pick('0-Medium'), 'CORRECT', 'NEXT'); // Blue 3, board empty
  assert.equal(s.phase, 'tiebreak');
  assert.equal(s.tiebreak.qid, null);
  assert.equal(G.reduce(s, { type: 'TB_SELECT', team: 0 }, env()), s);
  s = play(s, { type: 'TB_WIN', team: 0 });
  assert.equal(s.phase, 'over');
  assert.equal(s.winner, 0);
});

test('awards: biggest bank, best thief and boldest crash', () => {
  let s = play(newGame(),
    pick('0-Hard'), 'CORRECT', 'RISK', pick('1-Hard'), 'CORRECT', 'RISK', pick('0-Easy'), 'WRONG', // Red crashes a pot of 6
    { type: 'STEAL_SELECT', team: 1 }, 'STEAL_CORRECT', 'NEXT');                                   // Blue steals 7
  s = bankTurn(s, '0-Medium');                                                                     // Blue banks 2
  assert.deepEqual(G.awards(s), [
    { title: 'Biggest bank', team: 1, detail: '7 points in one go' },
    { title: 'Best thief', team: 1, detail: '1 steal, 7 points' },
    { title: 'Boldest crash', team: 0, detail: 'lost a pot of 6' },
  ]);
});

test('awards nobody qualifies for are left out', () => {
  assert.deepEqual(G.awards(newGame()), []);
});

test('score adjustment never goes below 0', () => {
  const s = play(newGame(), { type: 'ADJUST', team: 1, delta: 1 }, { type: 'ADJUST', team: 1, delta: -1 });
  assert.equal(s.teams[1].score, 0);
  const same = G.reduce(s, { type: 'ADJUST', team: 1, delta: -1 }, env());
  assert.equal(same, s, 'a -1 at 0 changes nothing, so it is ignored (no empty Undo step)');
});

test('scores can still be corrected during a tiebreaker, but not after the winner is shown', () => {
  let s = newGame(['Red', 'Blue']);
  s = bankTurn(s, '0-Medium');
  s = play(s, 'LAST_ROUND');
  s = bankTurn(s, '1-Medium');
  assert.equal(s.phase, 'tiebreak');
  s = play(s, { type: 'ADJUST', team: 0, delta: 1 });
  assert.equal(s.teams[0].score, 3);
  s = play(s, { type: 'TB_WIN', team: 0 });
  assert.equal(G.reduce(s, { type: 'ADJUST', team: 1, delta: 1 }, env()), s);
});

test('the question timer runs 30 s and can pause, resume and restart', () => {
  let s = G.reduce(newGame(), pick('0-Easy'), env(1000));
  assert.equal(G.timerRemaining(s.timer, 11000), 20);
  s = G.reduce(s, { type: 'TIMER_TOGGLE' }, env(11000));
  assert.equal(G.timerRemaining(s.timer, 99000), 20);
  s = G.reduce(s, { type: 'TIMER_TOGGLE' }, env(50000));
  assert.equal(G.timerRemaining(s.timer, 55000), 15);
  s = G.reduce(s, { type: 'TIMER_RESTART' }, env(60000));
  assert.equal(G.timerRemaining(s.timer, 60000), 30);
  assert.equal(G.timerRemaining(s.timer, 999999), 0);
});

function deepFreeze(o) {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); Object.values(o).forEach(deepFreeze); }
  return o;
}

test('reduce never changes the state it is given (Undo depends on this)', () => {
  let s = newGame(['Red', 'Blue']);
  const script = [pick('0-Easy'), 'TIMER_TOGGLE', 'TIMER_RESTART', 'CORRECT', 'RISK', pick('0-Hard'), 'WRONG',
    { type: 'STEAL_SELECT', team: 1 }, 'STEAL_WRONG', 'NEXT', { type: 'ADJUST', team: 0, delta: 1 },
    pick('1-Easy'), 'CORRECT', 'BANK', 'LAST_ROUND', pick('1-Medium'), 'WRONG', 'NO_STEAL', 'NEXT'];
  for (const a of script) { deepFreeze(s); s = play(s, a); }
});

test('END_NOW mid-turn ends the game and loses the unbanked pot', () => {
  let s = newGame(['Red', 'Blue']);
  s = play(s, pick('0-Easy'), 'CORRECT', 'BANK'); // Red banks 1, Blue's turn
  s = play(s, pick('0-Hard'), 'CORRECT'); // Blue has a pot of 3 in the decide phase
  assert.equal(s.phase, 'decide');
  assert.equal(s.pot, 3);
  s = play(s, 'END_NOW');
  assert.equal(s.phase, 'over');
  assert.equal(s.winner, 0);
  assert.equal(s.pot, 0);
  assert.deepEqual(s.teams.map((t) => t.score), [1, 0]);
});

test('END_NOW with a tie for first goes to the tiebreaker, and the pot is still lost', () => {
  let s = newGame(['Red', 'Blue']);
  s = play(s, pick('0-Medium'), 'CORRECT');
  assert.equal(s.pot, 2);
  s = play(s, 'END_NOW');
  assert.equal(s.phase, 'tiebreak');
  assert.deepEqual(s.tiebreak.teams, [0, 1]);
  assert.equal(s.pot, 0);
  assert.deepEqual(s.teams.map((t) => t.score), [0, 0]);
});

test('END_NOW works from the board, the question and the steal, but not once over or in the tiebreaker', () => {
  const base = newGame(['Red', 'Blue']);
  assert.equal(play(base, 'END_NOW').phase, 'tiebreak');
  assert.equal(play(base, pick('0-Easy'), 'END_NOW').phase, 'tiebreak');
  assert.equal(play(base, pick('0-Easy'), 'WRONG', 'END_NOW').phase, 'tiebreak');
  const tb = play(base, 'END_NOW');
  assert.equal(G.reduce(tb, { type: 'END_NOW' }, env()), tb);
  const over = play(newGame(['Red', 'Blue']), pick('0-Easy'), 'CORRECT', 'BANK', 'END_NOW');
  assert.equal(over.phase, 'over');
  assert.equal(G.reduce(over, { type: 'END_NOW' }, env()), over);
});

test('resuming a paused timer that is at 0 leaves it paused at 0', () => {
  let s = G.reduce(newGame(), pick('0-Easy'), env(1000));
  s = G.reduce(s, { type: 'TIMER_TOGGLE' }, env(40000)); // already past 31000, so pausing records 0
  assert.equal(s.timer.remaining, 0);
  const resumed = G.reduce(s, { type: 'TIMER_TOGGLE' }, env(50000));
  assert.equal(resumed.timer.remaining, 0);
  assert.equal(G.timerRemaining(resumed.timer, 99000), 0);
});

// ---------- Random: a random open tile for double points, once per turn ----------
const rnd = { type: 'PICK_RANDOM' };

test('Random picks an open regular tile at random and doubles its points', () => {
  const s = G.reduce(newGame(), rnd, { now: 0, rng: () => 0.99 }); // last open regular tile: Hist / Hard
  assert.equal(s.phase, 'question');
  assert.equal(s.current.tileId, '1-Hard');
  assert.equal(s.current.points, 6);
  assert.equal(s.current.random, true);
  assert.equal(s.tiles['1-Hard'].used, 1);
  assert.equal(play(s, 'CORRECT').pot, 6);
});

test('Random never picks Surprise or an empty tile', () => {
  let s = newGame(['Red', 'Blue'], { categories: ['Geo'], perTile: 1, surprise: 6 });
  s = play(s, pick('0-Easy'), 'CORRECT', 'BANK', pick('0-Medium'), 'CORRECT', 'BANK'); // only 0-Hard is left
  s = G.reduce(s, rnd, { now: 0, rng: () => 0.5 });
  assert.equal(s.current.tileId, '0-Hard');
  s = play(s, 'CORRECT', 'RISK');
  assert.equal(G.reduce(s, rnd, env()), s, 'no regular tiles left, only Surprise');
});

test('Random can be used once per turn, and again on the next turn', () => {
  let s = play(newGame(), rnd, 'CORRECT', 'RISK');
  assert.equal(s.randomUsed, true);
  assert.equal(G.reduce(s, rnd, env()), s, 'second Random in the same turn is ignored');
  s = play(s, pick('0-Easy'), 'CORRECT', 'BANK');
  assert.equal(s.active, 1);
  assert.equal(s.randomUsed, false);
  s = play(s, rnd);
  assert.equal(s.phase, 'question');
});

test('a missed Random question makes a steal worth the pot plus the doubled value', () => {
  const s = play(newGame(), pick('0-Easy'), 'CORRECT', 'RISK', { type: 'PICK_RANDOM' }, 'WRONG'); // rng 0 -> 0-Easy again, 1 x 2
  assert.equal(s.steal.value, 1 + 2);
});

test('Random counts toward the 5-correct turn cap', () => {
  const s = play(newGame(), rnd, 'CORRECT', 'RISK', pick('0-Easy'), 'CORRECT', 'RISK', pick('0-Easy'), 'CORRECT', 'RISK',
    pick('1-Easy'), 'CORRECT', 'RISK', pick('1-Easy'), 'CORRECT');
  assert.equal(s.phase, 'reveal');
  assert.equal(s.outcome.kind, 'autobank');
});
