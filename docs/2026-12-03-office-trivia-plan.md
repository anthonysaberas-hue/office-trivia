# Office Trivia Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the push-your-luck trivia game described in `docs/2026-12-03-office-trivia-design.md`. It is a host-run browser app with a projector window, plus a 150-row `questions.xlsx`.

**Architecture:** The app is plain HTML, CSS and JavaScript loaded as classic `<script>` tags, so it runs from `file://` with no server. The rules live in `game.js` as pure state transitions, `reduce(state, action, env) → newState`, which Node tests exercise directly. `questions.js` turns spreadsheet rows into a question bank. `view.js` renders the projector "stage" as an HTML string that both windows use. `app.js` (host window) owns the state, Undo, autosave and a `postMessage` link to `display.js` (projector window).

**Tech Stack:** Vanilla JS (ES2020), Node 24 built-in test runner (`node --test`), SheetJS 0.18.5 (vendored) for `.xlsx`, Edge or Chrome. Headless Edge plus the Chrome DevTools Protocol for a `file://` smoke test.

**Conventions**
- All paths are relative to `C:\Users\anthony.saber\Downloads\office-trivia\`, and all commands run from that folder.
- Every shared module ends with `if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.X = api;`. That way the same file works in Node (`require`) and in the browser (global).
- Commit messages end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## File map

| File | Responsibility |
|---|---|
| `game.js` | Rules and state transitions only. No DOM. |
| `questions.js` | `parseRows(rows)`: spreadsheet rows to a bank plus warnings. No DOM. |
| `view.js` | `renderStage(state)`, `renderTitle()`, `updateTimers()`, `esc()`: HTML for the projector stage. |
| `styles.css` | All styling. The stage uses container units (`cqw`) so it looks the same at any size. |
| `index.html` + `app.js` | Host window: setup, controls, Undo, autosave, opening and feeding the display. |
| `display.html` + `display.js` | Projector window: renders whatever the host sends. |
| `vendor/xlsx.full.min.js` | SheetJS, vendored for offline use. |
| `tools/questions-draft.json` | Question source used only to generate the first `questions.xlsx`. |
| `tools/build-questions.js` | Writes `questions.xlsx` from the draft (refuses to overwrite without `--force`). |
| `tools/smoke-file.js` | `file://` smoke test in headless Edge. |
| `tests/questions.test.js`, `tests/game.test.js`, `tests/questions-draft.test.js` | Node tests. |
| `HOST-GUIDE.md` | One-page guide for the host. |

---

### Task 1: Project setup

**Files:**
- Create: `.gitignore`, `vendor/xlsx.full.min.js`
- Create or modify: `C:\Users\anthony.saber\Downloads\.claude\launch.json`

- [ ] **Step 1: Initialise git and the folders**

```powershell
cd C:\Users\anthony.saber\Downloads\office-trivia
git init
New-Item -ItemType Directory -Force vendor, tools, tests | Out-Null
git config user.email; git config user.name
```
Expected: `Initialized empty Git repository…`, then the configured email and name. If either is empty, stop and ask the user; don't make one up.

- [ ] **Step 2: Write `.gitignore`**

```
node_modules/
*.tmp
~$*.xlsx
```

- [ ] **Step 3: Vendor SheetJS and check it loads in Node**

```powershell
curl.exe -sSfL -o vendor/xlsx.full.min.js https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js
node -e "console.log(require('./vendor/xlsx.full.min.js').version)"
```
Expected: `0.18.5`

- [ ] **Step 4: Add a preview server for browser checks**

Read `C:\Users\anthony.saber\Downloads\.claude\launch.json` if it exists, then add this entry to its `configurations` array. If the file doesn't exist, create it with this content:

```json
{
  "version": "0.0.1",
  "configurations": [
    {
      "name": "office-trivia",
      "runtimeExecutable": "python",
      "runtimeArgs": ["-m", "http.server", "8123", "--directory", "office-trivia"],
      "port": 8123
    }
  ]
}
```

- [ ] **Step 5: Commit**

```powershell
git add .gitignore vendor docs
git commit -m "chore: project setup, design spec and plan, vendored SheetJS 0.18.5" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Question parser (`questions.js`)

**Files:**
- Create: `questions.js`
- Test: `tests/questions.test.js`

- [ ] **Step 1: Write the failing tests**

`tests/questions.test.js`:
```js
const test = require('node:test');
const assert = require('node:assert/strict');
const Q = require('../questions.js');

function rows({ categories = ['Geo', 'Hist'], perTile = 3, surprise = 6 } = {}) {
  const out = [];
  for (const c of categories) for (const l of ['Easy', 'Medium', 'Hard']) for (let i = 1; i <= perTile; i++)
    out.push({ Category: c, Level: l, Question: `${c} ${l} ${i}?`, Answer: `${c}-${l}-${i}`, 'Host note': '' });
  for (let i = 1; i <= surprise; i++) out.push({ Category: 'Surprise', Level: 'Hard', Question: `Surprise ${i}?`, Answer: `S${i}`, 'Host note': '' });
  return out;
}

test('builds categories in sheet order and tiles with points', () => {
  const b = Q.parseRows(rows());
  assert.deepEqual(b.categories, ['Geo', 'Hist']);
  assert.equal(b.tiles['1-Medium'].points, 2);
  assert.equal(b.tiles['0-Hard'].questions.length, 3);
  assert.equal(b.questions[b.tiles['0-Easy'].questions[0]].question, 'Geo Easy 1?');
  assert.equal(b.tiles.surprise.points, 5);
  assert.equal(b.tiles.surprise.questions.length, 6);
  assert.deepEqual(b.warnings, []);
});

test('ignores rows with no question and warns about problems', () => {
  const b = Q.parseRows([
    { Category: 'Geo', Level: 'easy', Question: 'Q1?', Answer: 'A1', 'Host note': '' },
    { Category: 'Our Office', Level: 'Easy', Question: '', Answer: '', 'Host note': '' },
    { Category: 'Geo', Level: 'Expert', Question: 'Q2?', Answer: 'A2', 'Host note': '' },
    { Category: 'Geo', Level: 'Hard', Question: 'Q3?', Answer: '', 'Host note': '' },
    { Category: 'Surprise', Level: 'Easy', Question: 'Q4?', Answer: 'A4', 'Host note': 'CHECK: year' },
  ]);
  assert.deepEqual(b.categories, ['Geo']);
  assert.equal(b.tiles['0-Easy'].level, 'Easy');
  assert.deepEqual(b.warnings, [
    'Row 4: Level "Expert" is not Easy, Medium or Hard, so the row was skipped.',
    'Row 5: missing Answer, so the row was skipped.',
    'Row 6: a Surprise question with Level "Easy" counts as Hard.',
    'Row 6: CHECK: year',
    'Geo / Easy has 1 question (3 expected).',
  ]);
});

test('keeps only the first 16 categories and accepts loose header names', () => {
  const many = [];
  for (let i = 1; i <= 17; i++) for (const l of ['Easy', 'Medium', 'Hard']) for (let k = 0; k < 3; k++)
    many.push({ ' category ': `C${i}`, LEVEL: l, Question: `C${i} ${l} ${k}?`, Answer: 'x' });
  const b = Q.parseRows(many);
  assert.equal(b.categories.length, 16);
  assert.deepEqual(b.warnings, ['Category "C17" is past the first 16, so it was skipped.']);
});
```

- [ ] **Step 2: Run the tests and confirm they fail**

Run: `node --test tests/questions.test.js`
Expected: FAIL with `Cannot find module '../questions.js'`

- [ ] **Step 3: Implement `questions.js`**

```js
/* Office Trivia: turns spreadsheet rows into a question bank. No DOM code here. */
(function (root) {
  'use strict';

  const LEVELS = ['Easy', 'Medium', 'Hard'];
  const POINTS = { Easy: 1, Medium: 2, Hard: 3 };
  const SURPRISE_ID = 'surprise';
  const SURPRISE_POINTS = 5;
  const MAX_CATEGORIES = 16;

  // Reads a column by header name, ignoring case and surrounding spaces.
  function cell(row, name) {
    for (const key of Object.keys(row)) {
      if (String(key).trim().toLowerCase() === name) return String(row[key] == null ? '' : row[key]).trim();
    }
    return '';
  }

  function matchLevel(raw) {
    return LEVELS.find((l) => l.toLowerCase() === raw.toLowerCase()) || null;
  }

  // rows: objects keyed by header (SheetJS sheet_to_json). Row 1 of the sheet is the header.
  function parseRows(rows) {
    const categories = [];
    const questions = {};
    const tiles = {};
    const warnings = [];
    const skippedCategories = new Set();

    rows.forEach((row, i) => {
      const line = i + 2;
      const question = cell(row, 'question');
      if (!question) return;
      const category = cell(row, 'category');
      const answer = cell(row, 'answer');
      const note = cell(row, 'host note');
      const rawLevel = cell(row, 'level');

      const missing = [!category && 'Category', !answer && 'Answer'].filter(Boolean);
      if (missing.length) {
        warnings.push(`Row ${line}: missing ${missing.join(' and ')}, so the row was skipped.`);
        return;
      }

      const surprise = category.toLowerCase() === 'surprise';
      let level = matchLevel(rawLevel);
      let id;
      if (surprise) {
        if (rawLevel && level !== 'Hard') warnings.push(`Row ${line}: a Surprise question with Level "${rawLevel}" counts as Hard.`);
        level = 'Hard';
        id = SURPRISE_ID;
      } else {
        if (!level) {
          warnings.push(`Row ${line}: Level "${rawLevel}" is not Easy, Medium or Hard, so the row was skipped.`);
          return;
        }
        let ci = categories.indexOf(category);
        if (ci === -1) {
          if (categories.length >= MAX_CATEGORIES) {
            if (!skippedCategories.has(category)) {
              skippedCategories.add(category);
              warnings.push(`Category "${category}" is past the first 16, so it was skipped.`);
            }
            return;
          }
          categories.push(category);
          ci = categories.length - 1;
        }
        id = ci + '-' + level;
      }

      const name = surprise ? 'Surprise' : category;
      if (!tiles[id]) tiles[id] = { id, category: name, level, points: surprise ? SURPRISE_POINTS : POINTS[level], questions: [] };
      const qid = 'r' + line;
      questions[qid] = { id: qid, category: name, level, question, answer, note };
      tiles[id].questions.push(qid);
      if (/CHECK:/i.test(note)) warnings.push(`Row ${line}: ${note}`);
    });

    for (const t of Object.values(tiles)) {
      const n = t.questions.length;
      if (t.id !== SURPRISE_ID && n !== 3) warnings.push(`${t.category} / ${t.level} has ${n} question${n === 1 ? '' : 's'} (3 expected).`);
    }
    return { categories, questions, tiles, warnings };
  }

  const api = { parseRows, SURPRISE_ID };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.TriviaQuestions = api;
})(typeof window !== 'undefined' ? window : globalThis);
```

- [ ] **Step 4: Run the tests and confirm they pass**

Run: `node --test tests/questions.test.js`
Expected: `# pass 3`, `# fail 0`

- [ ] **Step 5: Commit**

```powershell
git add questions.js tests/questions.test.js
git commit -m "feat: parse spreadsheet rows into a question bank with warnings" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Game rules (`game.js`)

**Files:**
- Create: `game.js`
- Test: `tests/game.test.js`

**State shape**, so later tasks can rely on it:
```
phase: 'rules' | 'board' | 'question' | 'decide' | 'steal' | 'reveal' | 'tiebreak' | 'over'
teams: [{ name, score, color }]          categories: [name]      questions: { qid: {id, category, level, question, answer, note} }
tiles: { tileId: { id, category, level, points, questions: [qid], used } }   // tileId = '<catIndex>-<Level>' or 'surprise'
firstTeam, active, turnsTaken: [n]       pot, correctThisTurn
current: { qid, tileId, points } | null  revealed: bool
outcome: { kind: 'autobank'|'steal'|'nosteal', team?, value } | null
steal: { value, missedBy, tried: [team], answering: team|null } | null
tiebreak: { teams: [team], tried: [team], answering: team|null, qid: qid|null } | null
timer: { duration, endsAt, remaining: null|seconds-left-while-paused } | null
lastRound: bool   winner: team|null
stats: { biggestBank: {team, value}|null, biggestCrash: {team, value}|null, steals: [n], stolen: [n] }
```
**Actions:** `BEGIN`, `PICK {tileId}`, `CORRECT`, `WRONG`, `BANK`, `RISK`, `STEAL_SELECT {team}`, `STEAL_CORRECT`, `STEAL_WRONG`, `NO_STEAL`, `NEXT`, `LAST_ROUND`, `ADJUST {team, delta}`, `TIMER_TOGGLE`, `TIMER_RESTART`, `TB_SELECT {team}`, `TB_CORRECT`, `TB_WRONG`, `TB_WIN {team}`.
`reduce` returns **the same object** when an action isn't allowed in the current phase. Otherwise it returns a new object and never changes its input. `env = { now: ms, rng: () => [0,1) }`.

- [ ] **Step 1: Write the test helpers and turn tests**

`tests/game.test.js`:
```js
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
```

- [ ] **Step 2: Add the steal tests to the same file**

```js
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
```

- [ ] **Step 3: Add the end-of-game, award, timer and safety tests to the same file**

```js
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
  assert.equal(G.reduce(s, { type: 'ADJUST', team: 1, delta: -1 }, env()).teams[1].score, 0);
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
```

- [ ] **Step 4: Run the tests and confirm they fail**

Run: `node --test tests/game.test.js`
Expected: FAIL with `Cannot find module '../game.js'`

- [ ] **Step 5: Implement `game.js`**

```js
/* Office Trivia: the game rules as pure state transitions.
   No DOM code here. Used by the browser (window.TriviaGame) and by Node tests (require). */
(function (root) {
  'use strict';

  const POINTS = { Easy: 1, Medium: 2, Hard: 3 };
  const LEVELS = ['Easy', 'Medium', 'Hard'];
  const SURPRISE_ID = 'surprise';
  const SURPRISE_POINTS = 5;
  const TURN_CAP = 5;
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

  function endTurn(s, env) {
    s.turnsTaken[s.active] += 1;
    s.pot = 0; s.correctThisTurn = 0; s.current = null; s.revealed = false;
    s.outcome = null; s.steal = null; s.timer = null;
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

      case 'PICK': {
        if (s.phase !== 'board') return state;
        const tile = s.tiles[action.tileId];
        if (!tile || tile.used >= tile.questions.length) return state;
        s.current = { qid: tile.questions[tile.used], tileId: tile.id, points: tile.points };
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

      case 'ADJUST': {
        const team = s.teams[action.team];
        if (!team || s.phase === 'over' || s.phase === 'tiebreak') return state;
        team.score = Math.max(0, team.score + action.delta);
        return s;
      }

      case 'TIMER_TOGGLE':
        if (!s.timer) return state;
        if (s.timer.remaining === null) {
          s.timer.remaining = timerRemaining(s.timer, now);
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
    POINTS, LEVELS, SURPRISE_ID, SURPRISE_POINTS, TURN_CAP, QUESTION_SECONDS, STEAL_SECONDS,
    tileId, createGame, reduce, timerRemaining, questionsLeft, eligibleStealers, awards,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.TriviaGame = api;
})(typeof window !== 'undefined' ? window : globalThis);
```

- [ ] **Step 6: Run all tests and confirm they pass**

Run: `node --test tests/`
Expected: `# fail 0`, with all 3 parser tests and all 23 game tests passing.

- [ ] **Step 7: Commit**

```powershell
git add game.js tests/game.test.js
git commit -m "feat: game rules (pot, bank/risk, turn cap, steals, last round, tiebreak, awards, timer)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Stage rendering (`view.js`) and `styles.css`

**Files:**
- Create: `view.js`, `styles.css`

There's no Node test here because this is DOM and markup. It gets checked in the browser in Task 7.

- [ ] **Step 1: Write `view.js`**

```js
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
    return `<span class="team-tag" style="--team:${t.color}">${esc(t.name)}</span>`;
  }

  function scoreboard(state) {
    const playing = !['over', 'tiebreak', 'rules'].includes(state.phase);
    const scores = state.teams.map((t, i) =>
      `<div class="score ${playing && i === state.active ? 'active' : ''}" style="--team:${t.color}">` +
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
    const who = state.teams[state.active];
    const streak = state.correctThisTurn ? ` · question ${state.correctThisTurn + 1} of ${G.TURN_CAP}` : '';
    return `<div class="turn" style="--team:${who.color}">${esc(who.name)}: pick a tile${streak}</div>` +
      `<div class="grid">${cards}</div>${surprise}`;
  }

  function questionHead(q, points) {
    const label = q.category === 'Surprise' ? '★ Surprise!' : `${esc(q.category)} · ${q.level}`;
    return `<div class="q-head">${label}${points ? ` · <strong>${points} pts</strong>` : ''}</div>` +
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
      `<li style="--team:${t.color}"><span>${k + 1}. ${esc(t.name)}</span><strong>${t.score}</strong></li>`).join('');
    const awards = G.awards(state).map((a) =>
      `<div class="award"><div class="award-title">${esc(a.title)}</div>${teamTag(state, a.team)}<div class="award-detail">${esc(a.detail)}</div></div>`).join('');
    return `<div class="winner" style="--team:${w.color}">🏆 ${esc(w.name)} wins!</div><ol class="ranking">${rows}</ol><div class="awards">${awards}</div>`;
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
      case 'question': body = questionHead(q, pts) + TIMER; break;
      case 'decide': body = questionHead(q, pts) + answer(q) + `<div class="banner good">Correct! Pot is ${state.pot}. Bank it or risk it?</div>`; break;
      case 'steal': {
        const st = state.steal;
        const who = st.answering !== null ? `${teamTag(state, st.answering)} is answering` : 'Buzz in!';
        body = questionHead(q, pts) + `<div class="banner steal">Steal for ${st.value}!</div><div class="steal-who">${who}</div>` + (st.answering !== null ? TIMER : '');
        break;
      }
      case 'reveal': body = questionHead(q, pts) + answer(q) + `<div class="banner">${outcomeText(state)}</div>`; break;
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

  root.TriviaView = { renderStage, renderTitle, updateTimers, esc };
})(window);
```

- [ ] **Step 2: Write `styles.css`**

```css
:root {
  --bg: #12101c; --surface: #1c1930; --surface-2: #262241; --line: #3a3460;
  --ink: #f5f2ea; --muted: #a49fbd;
  --easy: #2fb874; --medium: #f0a020; --hard: #e5484d; --surprise: #a855f7;
  --good: #2fb874; --bad: #e5484d; --gold: #f5c518;
}
* { box-sizing: border-box; }
html, body { margin: 0; min-height: 100%; background: var(--bg); color: var(--ink); font-family: "Segoe UI", system-ui, sans-serif; }
button { font: inherit; color: inherit; cursor: pointer; }
button:disabled { cursor: default; opacity: .4; }

/* ---------- Stage: shared by the host preview and the projector ---------- */
.stage { container-type: inline-size; aspect-ratio: 16 / 9; width: 100%; display: flex; flex-direction: column; overflow: hidden;
  background: radial-gradient(circle at 50% 0%, #2a2350 0%, var(--bg) 70%); border-radius: .6cqw; }
.bar { display: flex; gap: 1cqw; padding: 1.2cqw 1.6cqw; }
.score { flex: 1; display: flex; justify-content: space-between; align-items: center; padding: .6cqw 1.2cqw; border-radius: .8cqw;
  background: var(--surface); border-bottom: .4cqw solid var(--team); font-size: 1.8cqw; }
.score.active { background: var(--team); color: #111; font-weight: 700; }
.score-pts { font-size: 2.4cqw; font-weight: 800; }
.pot { display: flex; flex-direction: column; align-items: center; justify-content: center; min-width: 12cqw; padding: .4cqw 1.2cqw;
  border-radius: .8cqw; background: var(--gold); color: #111; font-size: 1.4cqw; }
.pot strong { font-size: 2.6cqw; line-height: 1; }
.pot .last { font-size: 1cqw; font-weight: 700; text-transform: uppercase; }
.body { flex: 1; min-height: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 1.4cqw;
  padding: 0 3cqw 2cqw; text-align: center; }
.body.phase-board { justify-content: flex-start; gap: .8cqw; padding: 0 1.6cqw 1.4cqw; }
.turn { font-size: 1.8cqw; font-weight: 700; color: var(--team); }
.grid { flex: 1; min-height: 0; width: 100%; display: grid; grid-template-columns: repeat(4, 1fr); grid-auto-rows: 1fr; gap: .8cqw; }
.card { min-height: 0; display: flex; flex-direction: column; gap: .4cqw; padding: .5cqw .6cqw; border-radius: .8cqw; background: var(--surface); }
.card-title { font-size: 1.35cqw; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.card-levels { flex: 1; display: grid; grid-template-columns: repeat(3, 1fr); gap: .4cqw; }
.tile { border: 0; border-radius: .6cqw; display: flex; flex-direction: column; align-items: center; justify-content: center; color: #111; font-weight: 800; }
.tile .pts { font-size: 1.8cqw; line-height: 1; }
.tile .dots { font-size: .9cqw; letter-spacing: .1cqw; }
.lvl-easy { background: var(--easy); }
.lvl-medium { background: var(--medium); }
.lvl-hard { background: var(--hard); }
.tile.empty { background: var(--surface-2); color: var(--muted); }
.tile.surprise { width: 100%; flex-direction: row; gap: 2cqw; padding: .8cqw; font-size: 2cqw; color: #fff;
  background: linear-gradient(90deg, var(--surprise), #ec4899); }
.tile.surprise.empty { background: var(--surface-2); color: var(--muted); }
.tile:not(:disabled):hover { filter: brightness(1.15); }
.q-head { font-size: 2cqw; color: var(--muted); text-transform: uppercase; letter-spacing: .15cqw; }
.q-head strong { color: var(--gold); }
.q-text { max-width: 85cqw; font-size: 3.6cqw; font-weight: 700; line-height: 1.2; }
.answer { font-size: 3cqw; font-weight: 800; color: var(--good); background: rgba(47, 184, 116, .12); padding: .8cqw 2cqw; border-radius: .8cqw; }
.banner { font-size: 2.6cqw; font-weight: 800; padding: .8cqw 2.4cqw; border-radius: 1cqw; background: var(--surface-2); }
.banner.good { background: var(--good); color: #111; }
.banner.steal { background: var(--bad); color: #fff; animation: pulse 1s ease-in-out infinite alternate; }
.steal-who { font-size: 2.2cqw; }
.team-tag { display: inline-block; padding: .2cqw 1cqw; border-radius: .6cqw; background: var(--team); color: #111; font-weight: 800; }
.timer { min-width: 10cqw; font-size: 6cqw; font-weight: 800; font-variant-numeric: tabular-nums; }
.timer.low { color: var(--medium); }
.timer.done { color: var(--bad); animation: pulse .4s infinite alternate; }
.timer.paused { opacity: .45; }
.rules { max-width: 80cqw; text-align: left; font-size: 1.9cqw; line-height: 1.45; }
.rules h2 { margin: 0 0 1cqw; text-align: center; font-size: 3.4cqw; }
.winner { font-size: 5cqw; font-weight: 900; color: var(--team); }
.ranking { list-style: none; margin: 0; padding: 0; width: 50cqw; display: flex; flex-direction: column; gap: .6cqw; }
.ranking li { display: flex; justify-content: space-between; padding: .6cqw 1.4cqw; border-radius: .8cqw; background: var(--surface);
  border-left: .6cqw solid var(--team); font-size: 2.2cqw; }
.awards { display: flex; gap: 1.4cqw; }
.award { display: flex; flex-direction: column; align-items: center; gap: .5cqw; padding: 1cqw 1.6cqw; border-radius: 1cqw; background: var(--surface); font-size: 1.6cqw; }
.award-title { font-weight: 800; color: var(--gold); }
.award-detail { color: var(--muted); }
.title-screen { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; }
.title-screen h1 { margin: 0; font-size: 7cqw; }
.title-screen p { font-size: 2.4cqw; color: var(--muted); }
@keyframes pulse { from { transform: scale(1); } to { transform: scale(1.04); } }

/* ---------- Projector window ---------- */
body.display { height: 100vh; display: grid; place-items: center; overflow: hidden; }
body.display .stage { width: min(100vw, 177.78vh); border-radius: 0; }
body.display .tile { pointer-events: none; }

/* ---------- Host window ---------- */
.host-layout { display: grid; grid-template-columns: 1fr 340px; gap: 16px; padding: 16px; min-height: 100vh; }
.stage-wrap { min-width: 0; }
.panel { display: flex; flex-direction: column; gap: 14px; }
.host-answer { padding: 12px 14px; border: 2px solid var(--good); border-radius: 10px; background: var(--surface); }
.host-answer .label { font-size: 12px; letter-spacing: .08em; text-transform: uppercase; color: var(--muted); }
.host-answer .value { font-size: 22px; font-weight: 800; color: var(--good); }
.host-answer .note { margin-top: 6px; font-size: 14px; }
.host-answer.hidden { border-color: var(--line); color: var(--muted); }
.controls, .tools { display: flex; flex-direction: column; gap: 8px; }
.tools { margin-top: auto; padding-top: 14px; border-top: 1px solid var(--line); }
.btn { padding: 10px 14px; border: 1px solid var(--line); border-radius: 8px; background: var(--surface-2); font-weight: 600; text-align: left; }
.btn.primary { background: var(--gold); color: #111; border-color: transparent; font-size: 18px; }
.btn.good { background: var(--good); color: #111; border-color: transparent; font-size: 20px; }
.btn.bad { background: var(--bad); color: #fff; border-color: transparent; font-size: 20px; }
.btn.team { border-left: 8px solid var(--team); }
.btn.danger { color: var(--bad); }
.hint { margin: 0; font-size: 14px; color: var(--muted); }
.adj-row { display: grid; grid-template-columns: 1fr 44px 44px; gap: 6px; align-items: center; padding-left: 8px; border-left: 6px solid var(--team); font-size: 14px; }
.adj-row button { padding: 4px; border: 1px solid var(--line); border-radius: 6px; background: var(--surface-2); }

/* ---------- Setup ---------- */
.setup { max-width: 720px; margin: 0 auto; padding: 32px 16px; display: flex; flex-direction: column; gap: 22px; }
.setup h1 { margin: 0; }
.setup h2 { margin: 0 0 8px; font-size: 16px; letter-spacing: .08em; text-transform: uppercase; color: var(--muted); }
.setup input[type=text] { width: 100%; margin-bottom: 8px; padding: 10px 12px; border: 1px solid var(--line); border-radius: 8px; background: var(--surface); color: var(--ink); font: inherit; }
.drop { display: block; padding: 24px; border: 2px dashed var(--line); border-radius: 12px; text-align: center; cursor: pointer; }
.drop.over { border-color: var(--gold); }
.summary { margin-top: 8px; font-size: 14px; }
.warnings { max-height: 160px; overflow: auto; margin: 8px 0 0; padding-left: 18px; font-size: 13px; color: var(--medium); }
.error { color: var(--bad); }
.resume { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 14px; border: 1px solid var(--gold); border-radius: 10px; }
@media (max-width: 900px) { .host-layout { grid-template-columns: 1fr; } }
```

- [ ] **Step 3: Commit**

```powershell
git add view.js styles.css
git commit -m "feat: projector stage rendering and styles" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Host window (`index.html`, `app.js`)

**Files:**
- Create: `index.html`, `app.js`

- [ ] **Step 1: Write `index.html`**

```html
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Office Trivia · Host</title>
  <link rel="stylesheet" href="styles.css">
</head>
<body class="host">
  <div id="app"></div>
  <script src="vendor/xlsx.full.min.js"></script>
  <script src="game.js"></script>
  <script src="questions.js"></script>
  <script src="view.js"></script>
  <script src="app.js"></script>
</body>
</html>
```

- [ ] **Step 2: Write `app.js`**

```js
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
  function save() {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify({ state, history, hideAnswers, muted })); }
    catch (e) { console.warn('Autosave failed', e); }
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
    beepedFor = state.timer ? state.timer.endsAt : null;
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
    else { setup.error = ''; return startGame(names, setup.bank); }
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
    if (e.data && e.data.type === 'display-ready') { displayWin = e.source; sendToDisplay(); }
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
    return `<button class="btn team" style="--team:${t.color}" data-action="${action}" data-team="${i}">${esc(t.name)}</button>`;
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
      `<div class="adj-row" style="--team:${t.color}"><span>${esc(t.name)}: ${t.score}</span>` +
      `<button data-action="adjust" data-team="${i}" data-delta="-1">−1</button><button data-action="adjust" data-team="${i}" data-delta="1">+1</button></div>`).join('');
    const ended = s.phase === 'over' || s.phase === 'tiebreak';
    return `<div class="tools">${adjust}
      ${btn('undo', `↶ Undo (${history.length})`, '', history.length ? '' : 'disabled')}
      ${btn('last-round', s.lastRound ? 'Last round is on' : 'Last round', '', s.lastRound || ended ? 'disabled' : '')}
      ${btn('open-display', 'Open display')}
      ${btn('toggle-hide', hideAnswers ? 'Show answers' : 'Hide answers')}
      ${btn('toggle-mute', muted ? 'Unmute' : 'Mute')}
      ${btn('new-game', 'New game', 'danger')}</div>`;
  }

  function renderGame() {
    app.innerHTML = `<div class="host-layout"><div class="stage-wrap"><div class="stage" id="stage">${V.renderStage(state)}</div></div>` +
      `<aside class="panel">${answerBox()}<div class="controls">${controls()}</div>${tools()}</aside></div>`;
    V.updateTimers(document, state, Date.now());
  }

  // ---------- events ----------
  const SIMPLE = {
    begin: 'BEGIN', correct: 'CORRECT', wrong: 'WRONG', bank: 'BANK', risk: 'RISK', next: 'NEXT',
    'steal-correct': 'STEAL_CORRECT', 'steal-wrong': 'STEAL_WRONG', 'no-steal': 'NO_STEAL',
    'timer-toggle': 'TIMER_TOGGLE', 'timer-restart': 'TIMER_RESTART', 'tb-correct': 'TB_CORRECT', 'tb-wrong': 'TB_WRONG',
  };
  const WITH_TEAM = { 'steal-select': 'STEAL_SELECT', 'tb-select': 'TB_SELECT', 'tb-win': 'TB_WIN' };

  document.addEventListener('click', (e) => {
    const tile = e.target.closest('[data-tile]');
    if (tile && state) return dispatch({ type: 'PICK', tileId: tile.dataset.tile });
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
      case 'undo': return undo();
      case 'open-display': return openDisplay();
      case 'toggle-hide': hideAnswers = !hideAnswers; save(); return render();
      case 'toggle-mute': muted = !muted; save(); return render();
      case 'new-game': return newGame();
      case 'start': return onStart();
      case 'resume': return resume();
      case 'discard-save':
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
```

- [ ] **Step 3: Commit**

```powershell
git add index.html app.js
git commit -m "feat: host window with controls, undo, autosave and display link" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Projector window (`display.html`, `display.js`)

**Files:**
- Create: `display.html`, `display.js`

- [ ] **Step 1: Write `display.html`**

```html
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Office Trivia</title>
  <link rel="stylesheet" href="styles.css">
</head>
<body class="display">
  <div class="stage" id="stage"></div>
  <script src="game.js"></script>
  <script src="view.js"></script>
  <script src="display.js"></script>
</body>
</html>
```

- [ ] **Step 2: Write `display.js`**

```js
/* Office Trivia: projector window. Renders whatever state the host window sends. */
(function () {
  'use strict';
  const V = window.TriviaView;
  const stage = document.getElementById('stage');
  let state = null;

  function render() {
    stage.innerHTML = state ? V.renderStage(state) : V.renderTitle();
    V.updateTimers(document, state, Date.now());
  }

  window.addEventListener('message', (e) => {
    if (e.data && e.data.type === 'state') { state = e.data.state; render(); }
  });
  setInterval(() => V.updateTimers(document, state, Date.now()), 200);

  document.addEventListener('dblclick', () => {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {});
    else document.exitFullscreen();
  });

  render();
  if (window.opener) window.opener.postMessage({ type: 'display-ready' }, '*');
})();
```

- [ ] **Step 3: Commit**

```powershell
git add display.html display.js
git commit -m "feat: projector display window" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: Browser checks

**Files:**
- Create: `tools/smoke-file.js`, `tools/sample-questions.xlsx` (test fixture)

- [ ] **Step 1: Make a small fixture spreadsheet for the browser checks**

```powershell
node -e "const X=require('./vendor/xlsx.full.min.js');const cats=['Geography','History','Science & Nature','Space','Movies & TV','Music','Sports','Food & Drink','Technology','Pop Culture & Internet','Brands & Business','Language & Words','Lebanon','Animals','Riddles & Logic','Our Office'];const r=[['Category','Level','Question','Answer','Host note']];for(const c of cats)for(const l of ['Easy','Medium','Hard'])for(let i=1;i<=3;i++)r.push([c,l,c+' '+l+' question '+i+'?','Answer '+i,i===1?'Also accept: answer one':'']);for(let i=1;i<=6;i++)r.push(['Surprise','Hard','Surprise question '+i+'?','Surprise answer '+i,'']);const wb=X.utils.book_new();X.utils.book_append_sheet(wb,X.utils.aoa_to_sheet(r),'Questions');require('fs').writeFileSync('tools/sample-questions.xlsx',X.write(wb,{type:'buffer',bookType:'xlsx'}));console.log(r.length-1)"
```
Expected: `150`

- [ ] **Step 2: Check the UI in the preview browser** (served over http, for layout and flow)

Use `preview_start` with `office-trivia`, then go to `http://localhost:8123/index.html`. Check each of these and fix anything that fails before moving on:
1. The setup screen renders with no console errors (`preview_console_logs` level `error`).
2. Load `tools/sample-questions.xlsx` by running `fetch` → `File` → `DataTransfer` on `#file` in `preview_eval`, then dispatching `change`. The summary reads `16 categories, 144 questions + 6 Surprise`.
3. Type 3 team names and click Start. The stage shows How to play. Click Show the board: a 4×4 grid plus the Surprise bar, with nothing overflowing at 1280×720 (`preview_resize` to 1280×720 and screenshot).
4. Play these turns: Correct → Bank. Correct → Risk → Wrong → steal with a second team → Correct. A Surprise tile → Wrong → No steal. Undo twice, then reload the page and confirm the **Resume game** box restores the scores.
5. Click Last round and play until the Winner screen with awards.
6. Toggle Hide answers: the answer box shows the hidden message.
7. Take a `preview_screenshot` each of the board, a question, a steal and the winner screen to show the user.

- [ ] **Step 3: Write `tools/smoke-file.js`** (checks the `file://` behaviour that the http preview can't)

```js
/* Opens the app over file:// in headless Edge and checks what only matters outside a web server:
   the scripts load, autosave works, and the host → display window link carries state. */
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 9333;
const root = path.resolve(__dirname, '..');
const fileUrl = (f) => 'file:///' + path.join(root, f).replace(/\\/g, '/');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'trivia-smoke-'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function listTargets() {
  for (let i = 0; i < 50; i++) {
    try { return await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); } catch { await sleep(200); }
  }
  throw new Error('Edge did not open its debugging port');
}

function connect(wsUrl) {
  const ws = new WebSocket(wsUrl);
  const pending = new Map();
  let id = 0;
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); } };
  return new Promise((resolve, reject) => {
    ws.onerror = reject;
    ws.onopen = () => resolve({
      evaluate(expression) {
        return new Promise((r) => {
          const n = ++id;
          pending.set(n, r);
          ws.send(JSON.stringify({ id: n, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } }));
        }).then((d) => {
          const ex = d.result.exceptionDetails;
          if (ex) throw new Error((ex.exception && ex.exception.description) || ex.text);
          return d.result.result.value;
        });
      },
      close() { ws.close(); },
    });
  });
}

async function main() {
  const edge = spawn(EDGE, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
    '--no-first-run', '--disable-popup-blocking', fileUrl('index.html')], { stdio: 'ignore' });
  const results = [];
  const check = (name, ok, detail) => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`); };
  try {
    await sleep(1500);
    const hostTarget = (await listTargets()).find((t) => t.type === 'page' && t.url.endsWith('index.html'));
    const host = await connect(hostTarget.webSocketDebuggerUrl);
    check('host scripts loaded', await host.evaluate('!!(window.TriviaGame && window.TriviaQuestions && window.TriviaView && window.XLSX && window.__trivia)'));
    await host.evaluate(`(() => {
      const rows = [];
      for (const l of ['Easy', 'Medium', 'Hard']) for (let i = 1; i <= 3; i++) rows.push({ Category: 'Geo', Level: l, Question: 'Geo ' + l + ' ' + i + '?', Answer: 'A' + i });
      window.__trivia.startGame(['Smoke Red', 'Smoke Blue'], TriviaQuestions.parseRows(rows));
      window.__trivia.openDisplay();
    })()`);
    await sleep(1500);
    check('game autosaved to localStorage', await host.evaluate(`localStorage.getItem('office-trivia-save-v1') !== null`));
    const displayTarget = (await listTargets()).find((t) => t.type === 'page' && t.url.endsWith('display.html'));
    check('display window opened', !!displayTarget);
    if (displayTarget) {
      const display = await connect(displayTarget.webSocketDebuggerUrl);
      const text = await display.evaluate(`document.getElementById('stage').textContent`);
      check('display shows the game', text.includes('Smoke Red'), text.slice(0, 60));
      await host.evaluate(`window.__trivia.dispatch({ type: 'BEGIN' })`);
      await sleep(500);
      check('display follows host actions', (await display.evaluate(`document.querySelectorAll('#stage .card').length`)) === 1);
      display.close();
    }
    host.close();
  } finally {
    spawnSync('taskkill', ['/pid', String(edge.pid), '/T', '/F']);
  }
  if (results.includes(false)) process.exit(1);
}

main().catch((e) => { console.error(e); process.exit(1); });
```

- [ ] **Step 4: Run the smoke test**

Run: `node tools/smoke-file.js`
Expected: five `PASS` lines and exit code 0. If `display window opened` fails, popups from `file://` are blocked. In that case, change `openDisplay()` to show a one-line instruction to allow popups for this page, document that in HOST-GUIDE, and re-run.

- [ ] **Step 5: Commit**

```powershell
git add tools/smoke-file.js tools/sample-questions.xlsx
git commit -m "test: file:// smoke test in headless Edge and sample question fixture" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 8: Question bank (`questions.xlsx`)

**Files:**
- Create: `tools/questions-draft.json`, `tools/build-questions.js`, `questions.xlsx`
- Test: `tests/questions-draft.test.js`

**Draft format:** a JSON array of `{ "category", "level", "question", "answer", "note", "lebanese" }`. `note` may be `""`, and `lebanese` is `true` for questions with a Lebanese angle. Example:
```json
{ "category": "Food & Drink", "level": "Easy", "question": "Which salad is made mostly of finely chopped parsley, bulgur, tomato and mint?", "answer": "Tabbouleh", "note": "Also accept: tabouli", "lebanese": true }
```

**Writing rules (from the spec §5.3):**
- 15 categories × Easy/Medium/Hard × 3, plus 6 `Surprise` (all `Hard`), for **141** rows. "Our Office" is not drafted.
- Lebanese angle: all 9 in Lebanon. Food & Drink and Music: exactly 1 per level. Geography, History, Movies & TV, Sports, Brands & Business, Language & Words: exactly 1 per category, with the levels spread out. Surprise: exactly 1. That's **22** in total, and none anywhere else.
- Difficulty: Easy = most of the room knows it, Medium = about half, Hard = about one team in four.
- Off limits: politics, religion and sects, the civil war, recent crises, and anything divisive. Lebanon history questions stop at 1943.
- No time-sensitive facts ("current", "latest", "reigning", records that change). The answers must be right on event day.
- One short, unambiguous answer each. Put accepted alternatives in `note` as `Also accept: …`, and anything not fully certain as `CHECK: <what to verify>`.
- Questions are spoken aloud, so keep them under about 25 words and don't rely on images.
- Surprise: 6 different offbeat topics that don't overlap the board categories (for example word origins, odd records that can't change, "which came first?").

- [ ] **Step 1: Write the failing draft test**

`tests/questions-draft.test.js`:
```js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const draft = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'tools', 'questions-draft.json'), 'utf8'));
const BOARD = ['Geography', 'History', 'Science & Nature', 'Space', 'Movies & TV', 'Music', 'Sports', 'Food & Drink',
  'Technology', 'Pop Culture & Internet', 'Brands & Business', 'Language & Words', 'Lebanon', 'Animals', 'Riddles & Logic'];
const LEVELS = ['Easy', 'Medium', 'Hard'];
const ONE_PER_LEVEL = ['Food & Drink', 'Music'];
const ONE_PER_CATEGORY = ['Geography', 'History', 'Movies & TV', 'Sports', 'Brands & Business', 'Language & Words'];
const of = (cat, level) => draft.filter((q) => q.category === cat && (!level || q.level === level));
const xlsxPath = path.join(__dirname, '..', 'questions.xlsx');

test('every row has the required fields', () => {
  for (const q of draft) {
    for (const k of ['category', 'level', 'question', 'answer']) assert.ok(String(q[k] || '').trim(), `${JSON.stringify(q)} is missing ${k}`);
    assert.equal(typeof q.lebanese, 'boolean', q.question);
  }
});

test('15 board categories with 3 questions per level, plus 6 Hard Surprise questions', () => {
  for (const c of BOARD) for (const l of LEVELS) assert.equal(of(c, l).length, 3, `${c} / ${l}`);
  assert.equal(of('Surprise').length, 6);
  assert.ok(of('Surprise').every((q) => q.level === 'Hard'));
  const known = new Set([...BOARD, 'Surprise']);
  assert.deepEqual(draft.filter((q) => !known.has(q.category)), []);
  assert.equal(draft.length, 141);
});

test('no duplicate questions', () => {
  const seen = new Set();
  for (const q of draft) {
    const key = q.question.trim().toLowerCase();
    assert.ok(!seen.has(key), `duplicate: ${q.question}`);
    seen.add(key);
  }
});

test('the Lebanese touch matches the spec', () => {
  assert.ok(of('Lebanon').every((q) => q.lebanese), 'all Lebanon questions');
  for (const c of ONE_PER_LEVEL) for (const l of LEVELS) assert.equal(of(c, l).filter((q) => q.lebanese).length, 1, `${c} / ${l}`);
  for (const c of ONE_PER_CATEGORY) assert.equal(of(c).filter((q) => q.lebanese).length, 1, c);
  assert.equal(of('Surprise').filter((q) => q.lebanese).length, 1, 'Surprise');
  const others = BOARD.filter((c) => c !== 'Lebanon' && !ONE_PER_LEVEL.includes(c) && !ONE_PER_CATEGORY.includes(c));
  for (const c of others) assert.equal(of(c).filter((q) => q.lebanese).length, 0, c);
  assert.equal(draft.filter((q) => q.lebanese).length, 22);
});

test('questions.xlsx loads cleanly into the game', { skip: !fs.existsSync(xlsxPath) && 'questions.xlsx not built yet' }, () => {
  const XLSX = require('../vendor/xlsx.full.min.js');
  const Q = require('../questions.js');
  const wb = XLSX.read(fs.readFileSync(xlsxPath), { type: 'buffer' });
  const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '' });
  assert.equal(rows.length, 150);
  const bank = Q.parseRows(rows);
  assert.deepEqual(bank.categories, BOARD);
  assert.equal(bank.tiles.surprise.questions.length, 6);
  assert.deepEqual(bank.warnings.filter((w) => !w.includes('CHECK:')), []);
});
```

- [ ] **Step 2: Run it and confirm it fails**

Run: `node --test tests/questions-draft.test.js`
Expected: FAIL with `ENOENT … questions-draft.json`

- [ ] **Step 3: Draft the questions into `tools/questions-draft.json`**

Write all 141 entries following the writing rules above, working one category at a time in board order and then Surprise. After each category, re-run the test to check the counts so far. Mid-draft failures that only concern categories you haven't written yet are expected.

- [ ] **Step 4: Fact-check pass**

Send a reviewer subagent `tools/questions-draft.json` and the writing rules, without your own verdicts. Ask it to report every question where the answer is wrong, ambiguous, time-sensitive, too easy or hard for its level, or off-limits. Fix each finding, or add `CHECK: …` to its `note` when it can't be settled.

- [ ] **Step 5: Run the draft tests and confirm they pass** (the xlsx test is skipped)

Run: `node --test tests/questions-draft.test.js`
Expected: 4 pass, 1 skipped, 0 fail

- [ ] **Step 6: Write `tools/build-questions.js`**

```js
/* Writes questions.xlsx from tools/questions-draft.json. Run once; after that the spreadsheet is the source of truth.
   Refuses to overwrite an existing questions.xlsx unless run with --force. */
const fs = require('node:fs');
const path = require('node:path');
const XLSX = require('../vendor/xlsx.full.min.js');

const out = path.join(__dirname, '..', 'questions.xlsx');
if (fs.existsSync(out) && !process.argv.includes('--force')) {
  console.error('questions.xlsx already exists (it may contain edits). Re-run with --force to overwrite it.');
  process.exit(1);
}

const draft = JSON.parse(fs.readFileSync(path.join(__dirname, 'questions-draft.json'), 'utf8'));
const ORDER = ['Geography', 'History', 'Science & Nature', 'Space', 'Movies & TV', 'Music', 'Sports', 'Food & Drink',
  'Technology', 'Pop Culture & Internet', 'Brands & Business', 'Language & Words', 'Lebanon', 'Animals', 'Riddles & Logic', 'Our Office'];
const LEVELS = ['Easy', 'Medium', 'Hard'];

const rows = [['Category', 'Level', 'Question', 'Answer', 'Host note']];
for (const cat of ORDER) {
  for (const level of LEVELS) {
    if (cat === 'Our Office') { for (let i = 0; i < 3; i++) rows.push([cat, level, '', '', '']); continue; }
    for (const q of draft.filter((d) => d.category === cat && d.level === level)) rows.push([cat, level, q.question, q.answer, q.note || '']);
  }
}
for (const q of draft.filter((d) => d.category === 'Surprise')) rows.push(['Surprise', 'Hard', q.question, q.answer, q.note || '']);

const ws = XLSX.utils.aoa_to_sheet(rows);
ws['!cols'] = [{ wch: 22 }, { wch: 9 }, { wch: 80 }, { wch: 32 }, { wch: 45 }];
ws['!autofilter'] = { ref: `A1:E${rows.length}` };
const wb = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(wb, ws, 'Questions');
fs.writeFileSync(out, XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));
console.log(`Wrote questions.xlsx with ${rows.length - 1} rows`);
```

- [ ] **Step 7: Build the spreadsheet and run every test**

```powershell
node tools/build-questions.js
node --test tests/
```
Expected: `Wrote questions.xlsx with 150 rows`, then every test passing, including `questions.xlsx loads cleanly into the game`.

- [ ] **Step 8: Check the spreadsheet opens in Excel**

```powershell
$x = New-Object -ComObject Excel.Application; $wb = $x.Workbooks.Open("$PWD\questions.xlsx", 0, $true); "$($wb.Sheets.Item(1).UsedRange.Rows.Count) rows"; $wb.Close($false); $x.Quit()
```
Expected: `151 rows` (the header plus 150).

- [ ] **Step 9: Commit**

```powershell
git add tools/questions-draft.json tools/build-questions.js tests/questions-draft.test.js questions.xlsx
git commit -m "feat: drafted question bank (141 questions + 9 Our Office rows) as questions.xlsx" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 9: Host guide

**Files:**
- Create: `HOST-GUIDE.md`

- [ ] **Step 1: Write `HOST-GUIDE.md`**

```markdown
# Office Trivia: Host Guide

## Before the event
1. Open **questions.xlsx** in Excel and read every question. Fix anything you disagree with.
2. Rows whose **Host note** starts with `CHECK:` need a fact check. Fix the row, then delete the `CHECK:` text.
3. Fill in the 9 **Our Office** rows (3 Easy, 3 Medium, 3 Hard). A row with an empty Question is skipped.
4. Save as .xlsx and print the sheet as a backup answer key.
5. Do a 10-minute dry run on the room's projector.

## On the day
1. Connect the laptop to the projector and press **Win+P → Extend**.
2. Double-click **index.html** to open it in Edge.
3. Enter the team names (2–4) and drop **questions.xlsx** onto the box. Read any warnings it shows.
4. Click **Open display window**, drag the new window onto the projector, and double-click it to go full screen.
5. Click **Start game**. The projector shows *How to play*. Explain the rules, then click **Show the board**.

## Running a turn
| Moment | What you click |
|---|---|
| Team names a tile | Click the tile on the board in your window |
| They answer | **Correct** or **Wrong** (you call it when the timer runs out) |
| After a correct answer | **Bank** or **Risk it**, as the team decides |
| Steal | Click the team that buzzed first, then **Correct** or **Wrong**. After a wrong answer, pick the next team that buzzed, or **No steal** |
| Answer shown | **Next team** |

The answer and any notes appear in your window only. The projector shows the answer after the question is resolved.

## Fixing mistakes
- **Undo** steps back through up to 50 clicks.
- **−1 / +1** next to each team adjusts a score by hand.
- If the browser closes or refreshes, open index.html again and click **Resume game**.

## If the projector can only mirror your screen
Click **Hide answers** and judge from the printed sheet.

## Ending
About 10 minutes before the end, click **Last round**. Play continues until every team has had the same number of turns, then the winner and awards appear. A tie for first goes to a buzz-in tiebreaker.
```

- [ ] **Step 2: Commit**

```powershell
git add HOST-GUIDE.md
git commit -m "docs: host guide" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 10: Final verification

- [ ] **Step 1: Run every automated check**

```powershell
node --test tests/
node tools/smoke-file.js
```
Expected: all tests pass, then 5 `PASS` lines.

- [ ] **Step 2: Play a full game in the preview with the real `questions.xlsx`**

Repeat Task 7, Step 2 using `questions.xlsx`. Confirm the summary reads `15 categories, 135 questions + 6 Surprise` and that the Lebanon card appears 13th on the board.

- [ ] **Step 3: Publish on GitHub Pages** (the user chose a public repo with everything in it, including questions.xlsx)

```powershell
gh repo create office-trivia --public --source . --push --description "Push-your-luck office trivia game"
gh api -X POST repos/anthonysaberas-hue/office-trivia/pages -f "source[branch]=master" -f "source[path]=/"
gh api repos/anthonysaberas-hue/office-trivia/pages --jq .html_url
```
Expected: `https://anthonysaberas-hue.github.io/office-trivia/`. Wait for the first Pages build (`gh api repos/anthonysaberas-hue/office-trivia/pages/builds/latest --jq .status` shows `built`), then open the URL in the preview, load `questions.xlsx`, open the display window, and play one turn. Add the URL to the top of HOST-GUIDE.md ("Open https://anthonysaberas-hue.github.io/office-trivia/, or double-click index.html when there's no internet"), then commit and push.

- [ ] **Step 4: Report to the user**

Tell them what was built, the screenshots, how many questions carry `CHECK:`, and what they still have to do: review the questions, fill in Our Office, and do a dry run on the real projector.
