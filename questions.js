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
