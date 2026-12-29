const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { loadAddon } = require(process.env.PKADDON_HARNESS);
const Model = require('../shared/model');
const moodle = require('../main/moodle');
const { CodeRunnerService, compareOutput } = require('../main/runner');
const { validateCustomToolchains, splitCommand } = require('../main/customToolchains');
const { installHint } = require('../main/hints');
const { CODERUNNER_REVIEW_QUESTIONS, FUNCTION_PRELOAD, FUNCTION_SAMPLE, JAVA_SAMPLE } = require('./fixtures/reviews');

const DIR = path.join(__dirname, '..');
const TYPE = 'coderunner:code';
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'coderunner-test-'));

// Node is always there to run code with.
const sum = (language = 'nodejs') => ({
  id: 'c1', type: TYPE, prompt: 'Square', answerText: '',
  data: Model.data({ language, testCases: [
    { code: 'console.log(sq(3))', expected: '9', useAsExample: true },
    { code: 'console.log(sq(4))', expected: '16', hidden: true },
  ] }),
});

test('card data keeps its fields and gives each test the same id every time', () => {
  const data = sum().data;
  assert.equal(data.code_template, 'function');
  assert.equal(data.test_cases[0].use_as_example, true);
  assert.deepEqual(Model.data(Model.read(data)), data);
  assert.equal(Model.read({ moodle_type: 'cpp_program' }).language, 'cpp');
});

test('the runner checks output, hides hidden tests and cleans up', async () => {
  const dataDir = tmp();
  const runner = new CodeRunnerService({ dataDir, electron: false });
  const card = Model.view(sum());
  const res = await runner.runTests({ language: 'nodejs', source: 'function sq(x) { return x * x; }', testCases: card.testCases });
  assert.equal(res.passCount, 2);
  for (const key of ['expected', 'got', 'code']) assert.equal(key in res.results[1], false, `hidden result leaks ${key}`);
  const loop = await runner.runTests({ language: 'nodejs', source: 'for (;;) {}', testCases: card.testCases.slice(0, 1), timeLimitSec: 1 });
  assert.equal(loop.results[0].timedOut, true);
  assert.equal(compareOutput('a \n', 'a', 'trim'), true);
  assert.equal(compareOutput('a ', 'a', 'exact'), false);
  const left = path.join(dataDir, 'coderunner_tmp');
  assert.equal(fs.existsSync(left) ? fs.readdirSync(left).length : 0, 0);
});

test('a program that stops with an error does not pass, whatever it printed', async () => {
  const runner = new CodeRunnerService({ dataDir: tmp(), electron: false });
  const passed = async (source, testCases) => (await runner.runTests({ language: 'nodejs', source, testCases })).results.map((r) => r.passed);
  assert.deepEqual(await passed('const f = () => 1;', [{ code: 'if (f() !== 2) throw new Error("wrong")', expected: '' }, { code: 'console.log(f())', expected: '1' }]), [false, true]);
  assert.deepEqual(await passed('console.log("ok"); process.kill(process.pid, "SIGKILL");', [{ expected: 'ok' }]), [false]);
  assert.deepEqual(await passed('console.log("ok"); process.exitCode = 3;', [{ expected: 'ok' }]), [true], 'as void main() in C does');
});

test('a language set up on another computer and not found here leaves the built-in one working', async () => {
  const runner = new CodeRunnerService({ dataDir: tmp(), electron: false });
  const customToolchains = [{ id: 'nodejs', label: 'My Node', fileName: 'a.js', run: '/only/on/the/laptop/node {file}' }, { id: 'wren', label: 'Wren', fileName: 'a.wren', run: '/only/on/the/laptop/wren {file}' }];
  const res = await runner.runTests({ language: 'nodejs', source: 'console.log("ok")', testCases: [{ expected: 'ok' }], customToolchains });
  assert.equal(res.passCount, 1);
  const { languages } = await runner.detect({ customToolchains });
  assert.deepEqual(languages.filter((l) => ['nodejs', 'wren'].includes(l.id)).map((l) => [l.id, l.custom, l.available]), [['nodejs', false, true], ['wren', true, false]]);
});

test('what it builds stays out of the folder that is backed up and synced', async () => {
  const h = await loadAddon(DIR, { quiet: true, decks: [{ id: 'd1', title: 'Code', cards: [sum()] }] });
  try {
    await h.invoke('acknowledge');
    const res = await h.invoke('run', { deckId: 'd1', cardId: 'c1', source: 'function sq(x) { return x * x; }', scope: 'all' });
    assert.equal(res.success, true);
    assert.deepEqual(fs.readdirSync(h.dataDir).filter((f) => f.startsWith('coderunner')), []);
  } finally {
    await h.close();
  }
});

test('custom toolchains take no shell syntax; install commands fit the system', () => {
  assert.deepEqual(splitCommand('fpc "my file" -o{exe}'), ['fpc', 'my file', '-o{exe}']);
  assert.equal(validateCustomToolchains([{ id: 'x', fileName: 'a.x', run: 'x {file} | sh' }]).ok, false);
  assert.equal(validateCustomToolchains([{ id: 'x', fileName: '../a.x', run: 'x {file}' }]).ok, false);
  assert.match(installHint('python3', { platform: 'win32' }).installCommand, /winget/);
  assert.doesNotMatch(JSON.stringify(installHint('python3', { platform: 'darwin' })), /winget/);
});

test('running code needs the one-time consent, and reads the tests from the saved card', async () => {
  const h = await loadAddon(DIR, { quiet: true, decks: [{ id: 'd1', title: 'Code', cards: [sum()] }] });
  try {
    const run = { deckId: 'd1', cardId: 'c1', source: 'function sq(x) { return x * x; }', scope: 'all' };
    assert.equal((await h.invoke('run', run)).code, 'needs_ack');
    await h.invoke('acknowledge');
    const res = await h.invoke('run', { ...run, testCases: [{ code: '1', expected: '1' }] });
    assert.equal(res.result.passCount, 2);
    assert.equal(res.result.total, 2);
    assert.match((await h.invoke('run', { ...run, cardId: 'nope' })).message, /not found/);
    assert.match((await h.invoke('run', { ...run, source: 'x'.repeat(70000) })).message, /too long/);
  } finally {
    await h.close();
  }
});

test('practice: the first Check counts, even though it has to ask before running code', async () => {
  const card = sum();
  card.deckId = 'd1';
  const h = await loadAddon(DIR, { quiet: true, decks: [{ id: 'd1', title: 'Code', cards: [card] }] });
  try {
    const q = h.app.question('code', { mode: 'practice', card });
    const input = q.stage.querySelector('textarea');
    input.value = 'function sq(x) { return x * x; }';
    h.app.fire(input, 'input');
    const until = async (selector) => {
      for (let i = 0; i < 200 && !q.stage.querySelector(selector); i += 1) await new Promise((r) => setTimeout(r, 50));
      return q.stage.querySelector(selector);
    };
    h.app.fire(q.stage.querySelector('[data-cr-check]'), 'click');
    h.app.fire(await until('[data-cr-ack]'), 'click');
    assert.ok(await until('.coderunner-banner.is-ok'));
    await new Promise((r) => setTimeout(r, 50));
    assert.deepEqual(q.accuracy, [true]);
    assert.equal(q.revealed.at(-1).rating, 3);
  } finally {
    await h.close();
  }
});

test('Exam Mode: the answer is kept and self-graded; a printed card gives nothing away', async () => {
  const h = await loadAddon(DIR, { quiet: true });
  try {
    const card = sum();
    card.data.sample_answer = 'const secret = 1;';
    const q = h.app.question('code', { mode: 'exam', card });
    assert.equal(q.isAnswered(), false);
    assert.equal(q.grade().kind, 'ungraded');
    assert.equal(q.grade(true).kind, 'correct');
    assert.equal(q.grade(false).kind, 'wrong');
  } finally {
    await h.close();
  }
});

// Moodle pages are read with cheerio, which comes with PolyKit.
const cheerio = (() => {
  try {
    return require(require.resolve('cheerio', { paths: [path.resolve(process.env.PKADDON_HARNESS, '../../../../../..')] }));
  } catch {
    return null;
  }
})();

const review = (question) => {
  const $ = cheerio.load(question.html);
  return moodle.parse({
    $, slot: question.slot, aid: 7, rawType: 'coderunner', basePrompt: '', promptHtml: '', feedback: '', rightAnswerRaw: '',
    extractCleanQuestionHtml: (el) => el.html(), htmlToCleanText: (html) => cheerio.load(html).text().trim(),
  }, TYPE);
};

test('a Moodle review becomes a programming card', { skip: !cheerio && 'needs PolyKit\'s node_modules' }, () => {
  const [python, cpp, java] = CODERUNNER_REVIEW_QUESTIONS.map(review);
  const py = Model.read(python.data);
  assert.equal(python.type, TYPE);
  assert.equal(py.language, 'python3');
  assert.equal(py.codeTemplate, 'function');
  assert.equal(py.answerPreload, FUNCTION_PRELOAD);
  assert.equal(py.sampleAnswer, FUNCTION_SAMPLE);
  assert.deepEqual(py.testCases.map((t) => [t.expected, t.useAsExample]), [['3', true], ['0', true], ['5', false]]);
  assert.match(python.source.lastAnswer, /len\(\[c for c in text/);
  assert.match(python.explanation, /Lower-case the text/);
  assert.equal(Model.read(cpp.data).language, 'cpp');
  assert.deepEqual(Model.read(cpp.data).testCases.map((t) => [t.stdin, t.expected]), [['3 4', '7'], ['10 -2', '8']]);
  assert.equal(Model.read(java.data).sampleAnswer, JAVA_SAMPLE);
  assert.equal(review({ slot: 1, html: '<div class="qtext">Write sum()</div>' }), null);
});
