'use strict';

// Moodle qtype_coderunner attempt-review parser.
//
// DOM markers recorded from a local Moodle 5.0 + qtype_coderunner 5.10 review (synthetic quiz):
//   .que.coderunner                              question wrapper
//   .formulation > div.clearfix                  question text (CodeRunner does not use .qtext)
//   table.coderunnerexamples                     "For example" table; headers Test | Input | Result (columns vary)
//   input.answer_reset_btn[data-reload-text]     the answer preload (starter code)
//   textarea.coderunner-answer[name$="_answer"]  the person's last answer; data-lang="Python" (Ace display name)
//   table.coderunner-test-results                visible test results; headers Test | Input | Expected | Got
//   .rightanswer textarea[name$="_sampleanswer"] the author's solution (only when the review shows it)
//   .generalfeedback                             general feedback
// Hidden tests never appear in the review and are never invented here.

const { normalizeLanguageId } = require('../shared/languages');
const Model = require('../shared/model');

const lines = (value) => String(value || '').replace(/\r\n?/g, '\n');
const source = (value) => lines(value).replace(/^\n/, '').replace(/\s+$/, '');

function cellText($, el) {
  const $el = $(el);
  const pre = $el.find('pre').first();
  return lines(pre.length ? pre.text() : $el.text()).replace(/\s+$/, '');
}

/** A CodeRunner table as [{ code, stdin, expected }], read by its header names. */
function readTable($, $table, expectedHeader) {
  if (!$table || !$table.length) return [];
  const headers = [];
  $table.find('thead tr').first().children('th, td').each((i, th) => {
    headers[i] = String($(th).text() || '').trim().toLowerCase();
  });
  const iCode = headers.indexOf('test');
  const iStdin = headers.indexOf('input');
  const iExpected = headers.indexOf(expectedHeader);
  if (iExpected < 0) return [];
  const rows = [];
  $table.find('tbody tr').each((_, tr) => {
    const cells = $(tr).children('td, th').toArray();
    const cell = (i) => (i >= 0 && cells[i] ? cellText($, cells[i]) : '');
    if (!cells.length) return;
    rows.push({ code: cell(iCode), stdin: cell(iStdin), expected: cell(iExpected) });
  });
  return rows;
}

/** The study card for one question of a quiz review, or null to leave it to PolyKit. */
function parse(ctx, type) {
  const { $, slot, aid, rawType, feedback, rightAnswerRaw, extractCleanQuestionHtml, htmlToCleanText } = ctx;
  if (!$ || !$('textarea.coderunner-answer, table.coderunnerexamples, table.coderunner-test-results').length) return null;

  const $qtext = $('.qtext').length ? $('.qtext').first() : $('.formulation').first().children('div.clearfix').first();
  const promptHtml = $qtext.length && typeof extractCleanQuestionHtml === 'function' ? extractCleanQuestionHtml($qtext) : ctx.promptHtml || '';
  const prompt = ($qtext.length && typeof htmlToCleanText === 'function' ? htmlToCleanText($qtext.html() || '') : '') || String(ctx.basePrompt || '').trim();
  if (!prompt) return null;

  const $answer = $('textarea.coderunner-answer').filter((_, el) => /_answer$/.test(String($(el).attr('name') || ''))).first();
  const language = normalizeLanguageId($answer.attr('data-lang') || $('textarea.coderunner-answer').first().attr('data-lang') || '') || 'python3';
  const $sample = $('.rightanswer textarea[name$="_sampleanswer"], .rightanswer textarea.coderunner-answer').first();
  const sampleAnswer = $sample.length ? source($sample.text()) : '';
  const lastAnswer = $answer.length ? source($answer.text()) : '';

  const examples = readTable($, $('table.coderunnerexamples').first(), 'result').map((t) => ({ ...t, useAsExample: true }));
  const results = readTable($, $('table.coderunner-test-results').first(), 'expected');
  const key = (t) => `${t.code}\u0000${t.stdin}`;
  const seen = new Set(examples.map(key));
  const extra = results.filter((t) => !seen.has(key(t)) && seen.add(key(t))).map((t) => ({ ...t, useAsExample: false }));
  const testCases = [...examples, ...extra].filter((t) => t.expected || t.code || t.stdin);
  if (!testCases.length && !sampleAnswer) return null;

  const general = $('.generalfeedback').length && typeof htmlToCleanText === 'function' ? htmlToCleanText($('.generalfeedback').html() || '') : '';
  const data = Model.data({
    language,
    codeTemplate: testCases.some((t) => t.code.trim()) ? 'function' : 'program',
    answerPreload: lines($('.answer_reset_btn').first().attr('data-reload-text')),
    sampleAnswer,
    testCases,
  });
  // The same question with the same tests is the same card, even if a later review shows its solution too.
  const matchKey = `${language}|${data.test_cases.map((t) => t.id).sort().join(',')}`;
  return {
    type,
    slot,
    prompt,
    ...(promptHtml ? { promptHtml } : {}),
    answerText: sampleAnswer,
    explanation: general || feedback || rightAnswerRaw || '',
    data,
    source: { kind: 'moodle_quiz', attemptId: aid, moodleType: rawType, matchKey, ...(lastAnswer ? { lastAnswer } : {}) },
  };
}

module.exports = { parse, readTable };
