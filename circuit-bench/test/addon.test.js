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

test('a state machine is judged by the strings it accepts', () => {
  const Machine = require('../app/machine-logic.js');
  const move = (from, symbol, to) => ({ from, symbol, to });
  const ends01 = {
    states: [{ id: 's1' }, { id: 's2' }, { id: 's3', accept: true }],
    moves: [move('s1', '0', 's2'), move('s1', '1', 's1'), move('s2', '0', 's2'), move('s2', '1', 's3'), move('s3', '0', 's2'), move('s3', '1', 's1')],
  };
  const data = { pattern: '(0|1)*01' };
  assert.equal(Machine.grade(data, ends01).right, true);
  assert.match(Machine.grade(data, { ...ends01, moves: ends01.moves.slice(0, 5) }).note, /should accept|should reject/);
  assert.match(Machine.grade({ ...data, max_states: 2 }, ends01).note, /at most 2/);
  assert.throws(() => Machine.read({ pattern: '(0|1' }), /Cannot read/);
  assert.throws(() => Machine.read({ pattern: '.*' }), /only the alphabet/);
});
