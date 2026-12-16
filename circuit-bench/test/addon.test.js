const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const Circuit = require('../app/logic.js');
const { loadAddon } = require(process.env.PKADDON_HARNESS);
const DIR = path.join(__dirname, '..');

const halfAdder = { inputs: ['A', 'B'], outputs: { Sum: 'A XOR B', Carry: 'A AND B' } };
const built = {
  gates: [{ id: 'g1', type: 'XOR' }, { id: 'g2', type: 'AND' }],
  wires: [
    { from: 'A', to: 'g1', pin: 0 }, { from: 'B', to: 'g1', pin: 1 }, { from: 'A', to: 'g2', pin: 0 }, { from: 'B', to: 'g2', pin: 1 },
    { from: 'g1', to: 'out:Sum', pin: 0 }, { from: 'g2', to: 'out:Carry', pin: 0 },
  ],
};

test('a circuit is right only when every row of the truth table matches', () => {
  assert.equal(Circuit.grade(halfAdder, built).right, true);
  const swapped = { ...built, gates: [{ id: 'g1', type: 'OR' }, built.gates[1]] };
  assert.match(Circuit.grade(halfAdder, swapped).note, /With A=1, B=1, Sum is 1 but should be 0/);
  assert.match(Circuit.grade(halfAdder, { ...built, wires: built.wires.slice(1) }).note, /loose input/);
  assert.match(Circuit.grade({ ...halfAdder, allowed: ['NAND'] }, built).note, /not allowed/);
  assert.match(Circuit.grade({ ...halfAdder, max_gates: 1 }, built).note, /at most 1/);
  const loop = { gates: [{ id: 'g1', type: 'NOT' }], wires: [{ from: 'g1', to: 'g1', pin: 0 }, { from: 'g1', to: 'out:Q', pin: 0 }] };
  assert.match(Circuit.grade({ inputs: ['A'], outputs: { Q: 'NOT A' } }, loop).note, /loops/);
  assert.equal(Circuit.compile('a or b and not c', ['A', 'B', 'C'])({ A: false, B: true, C: false }), true);
});

test('Study Hub: wiring a NOT gate answers the question', async () => {
  const h = await loadAddon(DIR, { quiet: true });
  try {
    const q = h.app.question('logic', { mode: 'exam', card: { prompt: 'Invert', data: { inputs: ['A'], outputs: { Q: 'NOT A' } } } });
    const click = (selector) => h.app.fire(q.stage.querySelector(selector), 'click');
    click('[data-add="NOT"]');
    click('[data-from="A"]');
    click('[data-to="g1"]');
    click('[data-from="g1"]');
    click('[data-to="out:Q"]');
    assert.equal(q.grade().kind, 'correct');
  } finally {
    await h.close();
  }
});
