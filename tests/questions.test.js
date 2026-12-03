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

test('categories match case-insensitively and whitespace-insensitively, keeping the first spelling', () => {
  const b = Q.parseRows([
    { Category: 'History', Level: 'Easy', Question: 'H1?', Answer: 'a' },
    { Category: 'history ', Level: 'Easy', Question: 'H2?', Answer: 'b' },
    { Category: 'HISTORY', Level: 'Easy', Question: 'H3?', Answer: 'c' },
  ]);
  assert.deepEqual(b.categories, ['History']);
  assert.equal(Object.keys(b.tiles).length, 1);
  assert.equal(b.tiles['0-Easy'].category, 'History');
  assert.equal(b.tiles['0-Easy'].questions.length, 3);
  assert.equal(b.questions[b.tiles['0-Easy'].questions[1]].category, 'History');
  assert.deepEqual(b.warnings, []);
});

test('headers match ignoring case and all whitespace, including Host note', () => {
  const b = Q.parseRows([
    { 'CATEGORY': 'Geo', 'level': 'Easy', ' Question ': 'Q?', 'Answer': 'A', 'HostNote': 'CHECK: x' },
  ]);
  const qid = b.tiles['0-Easy'].questions[0];
  assert.equal(b.questions[qid].note, 'CHECK: x');
});
