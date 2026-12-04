/* Adds tools/questions-extra.json to an existing questions.xlsx without touching the rows already in it.
   New questions go right after the last row of their category + level. Each Our Office level gets blank rows
   until it has 5. Writes a backup next to the file first. Usage: node tools/merge-extra.js [path-to-xlsx] */
const fs = require('node:fs');
const path = require('node:path');
const XLSX = require('../vendor/xlsx.full.min.js');

const file = path.resolve(process.argv[2] || path.join(__dirname, '..', 'questions.xlsx'));
const extra = JSON.parse(fs.readFileSync(path.join(__dirname, 'questions-extra.json'), 'utf8'));
const HEADER = ['Category', 'Level', 'Question', 'Answer', 'Host note'];
const PER_TILE = 5;

const wb = XLSX.read(fs.readFileSync(file), { type: 'buffer' });
const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '', blankrows: true });
if (HEADER.some((h, i) => String(rows[0][i]).trim() !== h)) throw new Error('Unexpected header row: ' + rows[0].join(' | '));

const body = rows.slice(1);
const norm = (s) => String(s).trim().toLowerCase();
const already = new Set(body.map((r) => norm(r[2])).filter(Boolean));
const dupes = extra.filter((q) => already.has(norm(q.question)));
if (dupes.length) throw new Error(`${dupes.length} new questions are already in the sheet (merge was probably run before).`);

// Insert after the last row of each group, working from the bottom so earlier indexes stay valid.
const groups = new Map();
body.forEach((r, i) => groups.set(norm(r[0]) + '|' + norm(r[1]), i));
const inserts = [];
for (const [key, lastIndex] of groups) {
  const [cat, level] = key.split('|');
  if (cat === 'surprise') continue;
  let add;
  if (cat === 'our office') {
    const have = body.filter((r) => norm(r[0]) === cat && norm(r[1]) === level).length;
    const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
    add = Array.from({ length: Math.max(0, PER_TILE - have) }, () => ['Our Office', cap(level), '', '', '']);
  } else {
    add = extra.filter((q) => norm(q.category) === cat && norm(q.level) === level).map((q) => [q.category, q.level, q.question, q.answer, q.note || '']);
  }
  if (add.length) inserts.push({ at: lastIndex + 1, add });
}
inserts.sort((a, b) => b.at - a.at).forEach(({ at, add }) => body.splice(at, 0, ...add));

const placed = extra.filter((q) => body.some((r) => norm(r[2]) === norm(q.question))).length;
if (placed !== extra.length) throw new Error(`Only ${placed} of ${extra.length} new questions found a matching category/level in the sheet.`);

const backup = file.replace(/\.xlsx$/i, `.backup-${Date.now()}.xlsx`);
fs.copyFileSync(file, backup);
const ws = XLSX.utils.aoa_to_sheet([HEADER, ...body]);
ws['!cols'] = [{ wch: 22 }, { wch: 9 }, { wch: 80 }, { wch: 32 }, { wch: 45 }];
ws['!autofilter'] = { ref: `A1:E${body.length + 1}` };
const out = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(out, ws, 'Questions');
fs.writeFileSync(file, XLSX.write(out, { type: 'buffer', bookType: 'xlsx' }));
console.log(`Added ${placed} questions; sheet now has ${body.length} rows. Backup: ${backup}`);
