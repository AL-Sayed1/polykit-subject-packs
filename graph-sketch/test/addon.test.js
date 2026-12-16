const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const Graph = require('../app/logic.js');
const { loadAddon } = require(process.env.PKADDON_HARNESS);
const DIR = path.join(__dirname, '..');

const sketch = (f, from, to) => [Array.from({ length: 101 }, (_, i) => {
  const x = from + ((to - from) * i) / 100;
  return [x, f(x)];
})];

test('expressions are read without eval', () => {
  assert.equal(Graph.compile('x^2 - 4')(3), 5);
  assert.equal(Graph.compile('y = 2x(x + 1)')(2), 12);
  assert.equal(Graph.compile('-x^2')(3), -9);
  assert.equal(Math.round(Graph.compile('3sin(pi/2)')(0)), 3);
  assert.throws(() => Graph.compile('alert(1)'), /not something/);
  assert.throws(() => Graph.compile('x +'), /ends too soon/);
});

test('a sketch passes only when it follows the curve', () => {
  const data = { expression: 'x^2 - 4', x_min: -4, x_max: 4, y_min: -5, y_max: 6 };
  const truth = (x) => x * x - 4;
  assert.equal(Graph.gradeSketch(data, sketch(truth, -4, 4)).right, true);
  assert.equal(Graph.gradeSketch(data, sketch((x) => truth(x) + 0.4, -4, 4)).right, true, 'a slightly shaky hand');
  assert.equal(Graph.gradeSketch(data, sketch((x) => -truth(x), -4, 4)).right, false);
  assert.match(Graph.gradeSketch(data, sketch(truth, 0, 4)).note, /whole grid/);
  const scribble = [...sketch(() => 5, -4, 4), ...sketch(truth, -4, 4), ...sketch(() => -4, -4, 4)];
  assert.equal(Graph.gradeSketch(data, scribble).right, false, 'covering the grid does not pass');
});

test('market shifts move price and quantity the right way', () => {
  assert.deepEqual(Graph.outcome('supply', 'left'), { price: 'up', quantity: 'down' });
  assert.deepEqual(Graph.outcome('demand', 'right'), { price: 'up', quantity: 'up' });
  const data = { curve: 'supply', direction: 'left' };
  assert.equal(Graph.gradeShift(data, { curve: 'supply', direction: 'left', price: 'up', quantity: 'down' }).right, true);
  assert.equal(Graph.gradeShift(data, { curve: 'demand', direction: 'left', price: 'up', quantity: 'down' }).right, false);
});

test('Study Hub: the shift question in Exam Mode', async () => {
  const h = await loadAddon(DIR, { quiet: true });
  try {
    const q = h.app.question('shift', { mode: 'exam', card: { prompt: 'Frost', data: { curve: 'supply', direction: 'left' } } });
    const press = (key, value) => q.stage.querySelector(`[data-key="${key}"][data-value="${value}"]`).click();
    press('curve', 'supply');
    press('direction', 'left');
    assert.equal(q.isAnswered(), false);
    press('price', 'up');
    press('quantity', 'down');
    assert.equal(q.grade().kind, 'correct');
  } finally {
    await h.close();
  }
});
