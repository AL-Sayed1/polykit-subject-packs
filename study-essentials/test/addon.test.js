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

test('labels forgive capitals and plurals but not the wrong box', () => {
  assert.equal(Logic.matches('C', 'C++'), false);
  assert.equal(Logic.matches('the Nuclei', 'nuclei|nucleus'), true);
  const card = example('labels').data;
  assert.equal(Logic.gradeLabels(card, ['circle', 'square']).right, true);
  assert.equal(Logic.gradeLabels(card, ['square', 'circle']).right, false);
});

test('Study Hub: each type is answered in Exam Mode', async () => {
  const h = await loadAddon(DIR, { quiet: true });
  try {
    const open = (name) => h.app.question(name, { mode: 'exam', card: example(name) });
    const labels = open('labels');
    [...labels.stage.querySelectorAll('[data-i]')].forEach((el, i) => h.app.type(el, ['Circle', 'Square'][i]));
    assert.equal(labels.grade().kind, 'correct');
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

test('a box may have a time or a ratio in its name', () => {
  const Logic = require('../app/logic.js');
  assert.deepEqual(Logic.parseLinks(['Mix 1:2 -> Wait until 10:30: slowly']), [['Mix 1:2', 'Wait until 10:30']]);
});

test('the answer to a diagram keeps its arrows off each other', () => {
  const crossings = (order, links) => {
    const ends = links.map((l) => l.map((x) => order.indexOf(x)).sort((a, b) => a - b));
    return ends.flatMap(([a, b], i) => ends.slice(i + 1).filter(([c, d]) => (a < c && c < b && b < d) || (c < a && a < d && d < b))).length;
  };
  const order = (links, extra) => Logic.untangled(Logic.nodesOf({ links, extra }), Logic.parseLinks(links));
  assert.deepEqual(order(['Rain -> River', 'River -> Sea', 'Sea -> Cloud']), ['Rain', 'River', 'Sea', 'Cloud']);
  const tangled = ['A -> D', 'B -> E', 'C -> F', 'D -> B', 'E -> C'];
  assert.equal(crossings(order(tangled, ['Z']), Logic.parseLinks(tangled)), 0);
  assert.equal(order(tangled, ['Z']).length, 7);
});
