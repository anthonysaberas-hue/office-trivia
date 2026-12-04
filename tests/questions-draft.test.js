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
  const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '', blankrows: true });
  // 15 categories x 3 levels x 5, plus 15 Our Office rows (filled or blank), plus 6 Surprise.
  assert.equal(rows.length, 246);
  const bank = Q.parseRows(rows);
  // Our Office (16th) only appears once the organisers have filled some of it in.
  assert.deepEqual(bank.categories.slice(0, 15), BOARD);
  BOARD.forEach((c, i) => LEVELS.forEach((l) => assert.equal(bank.tiles[`${i}-${l}`].questions.length, 5, `${c} / ${l}`)));
  assert.equal(bank.tiles.surprise.questions.length, 6);
  // Allowed: CHECK: notes, and reminders about an empty or partly filled Our Office.
  const allowed = (w) => w.includes('CHECK:') || w.startsWith('Only 15 categories') || w.startsWith('Our Office');
  assert.deepEqual(bank.warnings.filter((w) => !allowed(w)), []);
});
