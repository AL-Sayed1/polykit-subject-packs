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

test('forces need the right names, directions and proportions', () => {
  const Force = require('../app/forces-logic.js');
  const data = { forces: ['Weight: down 10', 'Normal: up 10', 'Push: right 4'] };
  const drawn = (w, n, p) => [{ name: 'Weight', angle: 270, size: w }, { name: 'Normal', angle: 90, size: n }, { name: 'Push', angle: 0, size: p }];
  assert.equal(Force.gradeForces(data, drawn(150, 145, 62)).right, true);
  assert.match(Force.gradeForces(data, drawn(150, 150, 150)).note, /Push is too long/);
  assert.match(Force.gradeForces(data, drawn(150, 150, 60).slice(1)).note, /missing/);
  assert.match(Force.gradeForces(data, [...drawn(150, 150, 60), { name: 'Tension', angle: 0, size: 9 }]).note, /does not act/);
  assert.throws(() => Force.parseForces(['Weight down']), /Name: direction size/);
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


test('any equivalent equation matches the curve, a near one does not', () => {
  const data = { expression: '(x - 2)^2 - 3', x_min: -2, x_max: 6, y_min: -4, y_max: 6 };
  assert.equal(Graph.gradeMatch(data, 'x^2 - 4x + 1').right, true);
  assert.equal(Graph.gradeMatch(data, 'y = (x-2)(x-2) - 3').right, true);
  assert.equal(Graph.gradeMatch(data, '(x - 2)^2 - 2.9').right, false);
  assert.equal(Graph.gradeMatch({ expression: 'sqrt(x)' }, 'sqrt(abs(x))').right, false, 'defined in different places');
  assert.match(Graph.gradeMatch(data, 'x^').note, /ends too soon/);
  assert.equal(Graph.gradeMatch({ ...data, show: 'points' }, 'x^2 - 4x + 1').right, true);
  assert.equal(Graph.marks(data).length, 5);
  assert.deepEqual(Graph.fitY({ expression: 'x', x_min: 0, x_max: 10 }), { y_min: -1, y_max: 11 });
});

test('Study Hub: typing an equation in Exam Mode', async () => {
  const h = await loadAddon(DIR, { quiet: true });
  try {
    const q = h.app.question('match', { mode: 'exam', card: { prompt: 'Line', data: { expression: '2x + 1' } } });
    h.app.type(q.stage.querySelector('input'), '1 + 2*x');
    assert.equal(q.grade().kind, 'correct');
  } finally {
    await h.close();
  }
});

test('an equation pasted with typographic signs is read', () => {
  const Graph = require('../app/logic.js');
  assert.equal(Graph.compile('y = 2·x² − 4')(3), 14);
});
