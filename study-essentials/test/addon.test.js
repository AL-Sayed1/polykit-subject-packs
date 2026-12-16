const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const Logic = require('../app/logic.js');
const manifest = require('../addon.json');
const { loadAddon } = require(process.env.PKADDON_HARNESS);
const DIR = path.join(__dirname, '..');
const example = (name) => manifest.questionTypes.find((q) => q.name === name).example;

test('a diagram is right only with exactly the wanted arrows', () => {
  const data = { links: ['A -> B', 'B -> C: then'], extra: ['D'] };
  assert.deepEqual(Logic.nodesOf(data), ['A', 'B', 'C', 'D']);
  assert.equal(Logic.gradeLinks(data, [['B', 'C'], ['A', 'B']]).right, true);
  assert.equal(Logic.gradeLinks(data, [['B', 'A'], ['B', 'C']]).right, false, 'direction matters');
  assert.match(Logic.gradeLinks(data, [['A', 'B'], ['B', 'C'], ['C', 'D']]).note, /should not be there/);
  assert.throws(() => Logic.parseLinks(['A to B']), /From -> To/);
});

test('lists and labels forgive spelling variants but not guessing', () => {
  const data = { items: ['Product', 'Price', 'Place', 'Promotion|Advertising'] };
  assert.equal(Logic.gradeList(data, ['advertising', 'PRICES', 'the place', 'product.']).right, true);
  assert.equal(Logic.gradeList(data, ['price', 'price', 'price', 'place']).right, false, 'repeats count once');
  assert.equal(Logic.gradeList({ ...data, need: 2 }, ['price', 'place']).right, true);
  assert.equal(Logic.gradeList({ ...data, need: 2 }, ['price', 'place', 'x', 'y', 'z']).right, false);
  assert.equal(Logic.matches('C', 'C++'), false);
  const card = example('labels').data;
  assert.equal(Logic.gradeLabels(card, ['circle', 'square']).right, true);
  assert.equal(Logic.gradeLabels(card, ['square', 'circle']).right, false);
});

test('highlighting needs every phrase and little else', () => {
  const data = { text: 'Plants take in [[oxygen]] to make food, mostly in their [[roots]] .' };
  const { words, phrases } = Logic.parseMarked(data.text);
  assert.equal(words.at(-1).text, 'roots.');
  assert.equal(Logic.gradeHighlight(data, phrases.flat()).right, true);
  assert.equal(Logic.gradeHighlight(data, phrases[0]).right, false);
  assert.equal(Logic.gradeHighlight(data, words.map((_, i) => i)).right, false, 'highlighting everything fails');
});

test('Study Hub: each type is answered in Exam Mode', async () => {
  const h = await loadAddon(DIR, { quiet: true });
  try {
    const open = (name) => h.app.question(name, { mode: 'exam', card: example(name) });
    const list = open('list');
    h.app.type(list.stage.querySelector('textarea'), 'price\nplace\nproduct\npromotion');
    assert.equal(list.grade().kind, 'correct');
    const labels = open('labels');
    [...labels.stage.querySelectorAll('[data-i]')].forEach((el, i) => h.app.type(el, ['Circle', 'Square'][i]));
    assert.equal(labels.grade().kind, 'correct');
    const highlight = open('highlight');
    for (const word of ['oxygen', 'roots.']) {
      h.app.fire([...highlight.stage.querySelectorAll('[data-word]')].find((b) => b.textContent === word), 'click');
    }
    assert.equal(highlight.grade().kind, 'correct');
    const connect = open('connect');
    const nodes = Logic.nodesOf(example('connect').data);
    for (const [a, b] of Logic.parseLinks(example('connect').data.links)) {
      for (const name of [a, b]) h.app.fire(connect.stage.querySelector(`[data-node="${nodes.indexOf(name)}"]`), 'click');
    }
    assert.equal(connect.grade().kind, 'correct');
  } finally {
    await h.close();
  }
});
