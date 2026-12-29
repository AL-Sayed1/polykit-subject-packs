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
    click('[data-to="#1"]');
    click('[data-from="#1"]');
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

test('Study Hub: an input may be called g1, and a gate put back takes the free place', async () => {
  const h = await loadAddon(DIR, { quiet: true });
  try {
    const q = h.app.question('logic', { mode: 'exam', card: { prompt: 'Invert', data: { inputs: ['g1'], outputs: { Q: 'NOT g1' } } } });
    const click = (selector) => h.app.fire(q.stage.querySelector(selector), 'click');
    for (const step of ['[data-add="NOT"]', '[data-from="g1"]', '[data-to="#1"]', '[data-from="#1"]', '[data-to="out:Q"]']) click(step);
    assert.equal(q.grade().kind, 'correct');
    click('[data-add="AND"]');
    click('[data-erase]');
    click('[data-gate="#1"]');
    click('[data-add="OR"]');
    const places = JSON.parse(q.answer()).gates.map((g) => `${g.x},${g.y}`);
    assert.equal(new Set(places).size, places.length);
  } finally {
    await h.close();
  }
});

test('the answer to a state machine card is a machine that passes', () => {
  const Machine = require('../app/machine-logic.js');
  for (const [pattern, states] of [['(0|1)*01', 3], ['0*', 1], ['(0|1)(0|1)', 3], ['1(01)*', 2], ['((0|1)(0|1))*', 2]]) {
    const machine = Machine.solve({ pattern });
    assert.equal(Machine.grade({ pattern }, machine).right, true, pattern);
    assert.equal(machine.states.length, states, pattern);
  }
  assert.equal(Machine.solve({ pattern: '0000000' }, 4), null, 'too large to draw');
  assert.throws(() => Machine.read({ pattern: '00000000001' }), /at least one string/);
});

test('the answer is drawn with the gates the card allows, and it is a right answer', () => {
  const cards = [
    halfAdder,
    { inputs: ['A', 'B', 'Cin'], outputs: { Sum: 'A XOR B XOR Cin', Cout: '(A AND B) OR (Cin AND (A XOR B))' } },
    { inputs: ['A', 'B'], outputs: { Q: 'A XOR B' }, allowed: ['NAND'] },
    { inputs: ['A', 'B'], outputs: { Q: 'A AND B' }, allowed: ['NOR'] },
    { inputs: ['A', 'B'], outputs: { Q: 'NOT (A AND B)' }, allowed: ['OR', 'NOT'] },
    { inputs: ['A', 'B'], outputs: { Q: 'A', R: 'NOT B' } },
  ];
  for (const card of cards) {
    const circuit = Circuit.solve(card);
    assert.equal(Circuit.grade(card, circuit).right, true, JSON.stringify(card));
    for (const g of circuit.gates) {
      assert.ok(g.x > 60 && g.x < circuit.width - 60 && g.y >= 22 && g.y <= circuit.height - 22, 'inside the picture');
      assert.ok(!circuit.gates.some((o) => o !== g && Math.abs(o.x - g.x) < 74 && Math.abs(o.y - g.y) < 50), 'gates do not touch');
    }
  }
  assert.equal(Circuit.solve(cards[1]).gates.length, 5, 'A XOR B is built once');
  assert.equal(Circuit.solve({ inputs: ['A', 'B'], outputs: { Q: 'A AND B' }, allowed: ['XOR'] }), null);
  assert.equal(Circuit.solve({ inputs: ['A', 'B'], outputs: { Q: 'A XOR B' }, allowed: ['NAND'], max_gates: 3 }), null);
});
