// What a programming question holds. Used by the page (<script>) and the main module (require).
// A card stores these in card.data (snake_case, as addon.json declares them); the code works with camelCase.
(function attachCodeRunnerModel(root) {
  'use strict';

  const nodeRequire = typeof require === 'function' ? require : null; // the main module; the page uses the global
  const L = nodeRequire ? nodeRequire('./languages.js') : root.CodeRunnerLanguages;

  const MAX_SOURCE_CHARS = 64 * 1024;
  const MAX_TEST_CASES = 50;
  const MAX_TEST_FIELD_CHARS = 16 * 1024;
  const DEFAULT_TIME_LIMIT_SEC = 5;
  const MAX_TIME_LIMIT_SEC = 20;

  const pick = (raw, ...keys) => keys.map((k) => raw[k]).find((v) => v !== undefined && v !== null);

  function clip(value, max) {
    const s = String(value ?? '').replace(/\r\n?/g, '\n');
    return s.length > max ? s.slice(0, max) : s;
  }

  /** The same test gets the same id every time, so pulling a quiz again adds only the tests that are new. */
  function testId(code, stdin) {
    let hash = 2166136261;
    for (const ch of `${code}\u0000${stdin}`) hash = Math.imul(hash ^ ch.codePointAt(0), 16777619) >>> 0;
    return `tc_${hash.toString(36)}`;
  }

  function tests(list) {
    if (!Array.isArray(list)) return [];
    const seen = new Set();
    return list.slice(0, MAX_TEST_CASES).map((t) => {
      const raw = t && typeof t === 'object' ? t : {};
      const code = clip(pick(raw, 'code', 'testcode', 'test_code') ?? '', MAX_TEST_FIELD_CHARS).replace(/\s+$/, '');
      const stdin = clip(pick(raw, 'stdin', 'input') ?? '', MAX_TEST_FIELD_CHARS);
      let id = /^[A-Za-z0-9_-]{1,40}$/.test(String(raw.id || '')) ? String(raw.id) : testId(code, stdin);
      while (seen.has(id)) id = `${id}_`;
      seen.add(id);
      const mark = Number(raw.mark);
      return {
        id,
        code,
        stdin,
        expected: clip(pick(raw, 'expected', 'expected_output', 'expectedOutput', 'output') ?? '', MAX_TEST_FIELD_CHARS),
        hidden: Boolean(raw.hidden),
        mark: Number.isFinite(mark) && mark > 0 ? Math.min(mark, 100) : 1,
        useAsExample: Boolean(pick(raw, 'use_as_example', 'useAsExample')),
      };
    });
  }

  /** Accepts card.data (snake_case) or camelCase fields; fills in what is missing. */
  function read(raw = {}) {
    const moodleType = String(pick(raw, 'moodle_type', 'moodleCoderunnerType') || '').trim().toLowerCase();
    const fromMoodle = L.parseCoderunnerType(moodleType);
    const testCases = tests(pick(raw, 'test_cases', 'testCases'));
    const template = String(pick(raw, 'code_template', 'codeTemplate') || fromMoodle.codeTemplate || '').toLowerCase();
    const limit = Number(pick(raw, 'time_limit_sec', 'timeLimitSec'));
    const memory = Number(pick(raw, 'memory_limit_mb', 'memoryLimitMb'));
    return {
      language: L.normalizeLanguageId(raw.language) || fromMoodle.language || 'python3',
      codeTemplate: template === 'program' || template === 'function' ? template : testCases.some((t) => t.code.trim()) ? 'function' : 'program',
      answerPreload: clip(pick(raw, 'answer_preload', 'answerPreload') ?? '', MAX_SOURCE_CHARS),
      sampleAnswer: clip(pick(raw, 'sample_answer', 'sampleAnswer') ?? '', MAX_SOURCE_CHARS),
      testCases,
      timeLimitSec: Number.isFinite(limit) && limit > 0 ? Math.min(Math.max(1, Math.round(limit)), MAX_TIME_LIMIT_SEC) : DEFAULT_TIME_LIMIT_SEC,
      memoryLimitMb: Number.isFinite(memory) && memory > 0 ? Math.min(Math.round(memory), 4096) : 0,
      compareMode: String(pick(raw, 'compare_mode', 'compareMode') || '').toLowerCase() === 'exact' ? 'exact' : 'trim',
      moodleType,
    };
  }

  /** The card.data for a set of fields. */
  function data(fields) {
    const f = read(fields);
    return {
      language: f.language,
      code_template: f.codeTemplate,
      answer_preload: f.answerPreload,
      sample_answer: f.sampleAnswer,
      test_cases: f.testCases.map(({ useAsExample, ...t }) => ({ ...t, use_as_example: useAsExample })),
      time_limit_sec: f.timeLimitSec,
      compare_mode: f.compareMode,
      ...(f.memoryLimitMb ? { memory_limit_mb: f.memoryLimitMb } : {}),
      ...(f.moodleType ? { moodle_type: f.moodleType } : {}),
    };
  }

  /** A card as the question, the editor and the printer read it. */
  const view = (card) => ({ ...read(card?.data || {}), id: card?.id, deckId: card?.deckId || null, explanation: card?.explanation || '', answerText: card?.answerText || '' });

  const api = { read, data, view, MAX_SOURCE_CHARS, MAX_TEST_CASES };
  root.CodeRunnerModel = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
