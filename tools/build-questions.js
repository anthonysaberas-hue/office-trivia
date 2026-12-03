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
