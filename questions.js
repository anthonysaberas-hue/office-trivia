/* Office Trivia: turns spreadsheet rows into a question bank. No DOM code here. */
(function (root) {
  'use strict';

  const LEVELS = ['Easy', 'Medium', 'Hard'];
  const POINTS = { Easy: 1, Medium: 2, Hard: 3 };
  const SURPRISE_ID = 'surprise';
  const SURPRISE_POINTS = 5;
  const MAX_CATEGORIES = 16;
  const QUESTIONS_PER_TILE = 5;

  // Header names compare ignoring case and all whitespace ("Host note" == "HostNote").
  function headerKey(name) {
    return String(name).replace(/\s+/g, '').toLowerCase();
  }

  // Reads a column by header name, ignoring case and whitespace.
  function cell(row, name) {
    for (const key of Object.keys(row)) {
      if (headerKey(key) === name) return String(row[key] == null ? '' : row[key]).trim();
    }
    return '';
  }

  // Display form: inner whitespace collapsed, trimmed.
  function tidy(s) {
    return String(s).replace(/\s+/g, ' ').trim();
  }

  // Matching key for categories: whitespace collapsed, case ignored.
  function categoryKey(s) {
    return tidy(s).toLowerCase();
  }

  function matchLevel(raw) {
    return LEVELS.find((l) => l.toLowerCase() === raw.toLowerCase()) || null;
  }

  // rows: objects keyed by header (SheetJS sheet_to_json). Row 1 of the sheet is the header.
  function parseRows(rows) {
    const categories = [];
    const categoryIndex = new Map(); // categoryKey -> index in categories
    const questions = {};
    const tiles = {};
    const warnings = [];
    const skippedCategories = new Set();

    rows.forEach((row, i) => {
      const line = i + 2;
      const question = cell(row, 'question');
      if (!question) return;
      const category = tidy(cell(row, 'category'));
      const answer = cell(row, 'answer');
      const note = cell(row, 'hostnote');
      const rawLevel = cell(row, 'level');

      const missing = [!category && 'Category', !answer && 'Answer'].filter(Boolean);
      if (missing.length) {
        warnings.push(`Row ${line}: missing ${missing.join(' and ')}, so the row was skipped.`);
        return;
      }

      const key = categoryKey(category);
      const surprise = key === 'surprise';
      let level = matchLevel(rawLevel);
      let id;
      let name;
      if (surprise) {
        if (rawLevel && level !== 'Hard') warnings.push(`Row ${line}: a Surprise question with Level "${rawLevel}" counts as Hard.`);
        level = 'Hard';
        id = SURPRISE_ID;
        name = 'Surprise';
      } else {
        if (!level) {
          warnings.push(`Row ${line}: Level "${rawLevel}" is not Easy, Medium or Hard, so the row was skipped.`);
          return;
        }
        if (!categoryIndex.has(key)) {
          if (categories.length >= MAX_CATEGORIES) {
            if (!skippedCategories.has(key)) {
              skippedCategories.add(key);
              warnings.push(`Category "${category}" is past the first 16, so it was skipped.`);
            }
            return;
          }
          categories.push(category);
          categoryIndex.set(key, categories.length - 1);
        }
        const ci = categoryIndex.get(key);
        name = categories[ci];
        id = ci + '-' + level;
      }

      if (!tiles[id]) tiles[id] = { id, category: name, level, points: surprise ? SURPRISE_POINTS : POINTS[level], questions: [] };
      const qid = 'r' + line;
      questions[qid] = { id: qid, category: name, level, question, answer, note };
      tiles[id].questions.push(qid);
      if (/CHECK:/i.test(note)) warnings.push(`Row ${line}: ${note}`);
    });

    for (const t of Object.values(tiles)) {
      const n = t.questions.length;
      if (t.id !== SURPRISE_ID && n !== QUESTIONS_PER_TILE) warnings.push(`${t.category} / ${t.level} has ${n} question${n === 1 ? '' : 's'} (${QUESTIONS_PER_TILE} expected).`);
    }
    categories.forEach((cat, ci) => {
      for (const l of LEVELS) if (!tiles[ci + '-' + l]) warnings.push(`${cat} has no ${l} questions.`);
    });
    const surpriseCount = tiles[SURPRISE_ID] ? tiles[SURPRISE_ID].questions.length : 0;
    if (surpriseCount > 0 && surpriseCount !== 6) warnings.push(`Surprise has ${surpriseCount} questions (6 expected).`);
    if (categories.length < MAX_CATEGORIES) warnings.push(`Only ${categories.length} categories have questions; the board will have empty slots.`);
    return { categories, questions, tiles, warnings };
  }

  const api = { parseRows, SURPRISE_ID };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.TriviaQuestions = api;
})(typeof window !== 'undefined' ? window : globalThis);
