const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const Chem = require('../app/logic.js');
const { loadAddon } = require(process.env.PKADDON_HARNESS);
const DIR = path.join(__dirname, '..');

test('equations are balanced by counting atoms, in lowest terms', () => {
  assert.deepEqual(Chem.atomsOf('Ca(OH)2'), { Ca: 1, O: 2, H: 2 });
  assert.deepEqual(Chem.atomsOf('CuSO4·5H2O'), { Cu: 1, S: 1, O: 9, H: 10 });
  assert.deepEqual(Chem.solveBalance('C3H8 + O2 -> CO2 + H2O'), [1, 5, 3, 4]);
  assert.deepEqual(Chem.solveBalance('KMnO4 + HCl -> KCl + MnCl2 + H2O + Cl2'), [2, 16, 2, 2, 8, 5]);
  assert.equal(Chem.checkBalance('H2 + O2 -> H2O', [2, 1, 2]).right, true);
  assert.equal(Chem.checkBalance('H2 + O2 -> H2O', [4, 2, 4]).right, false);
  assert.match(Chem.checkBalance('H2 + O2 -> H2O', [1, 1, 1]).note, /O: 2 on the left, 1 on the right/);
  assert.throws(() => Chem.parseEquation('H2 + O2'), /reactants -> products/);
});

test('a drawn molecule matches its SMILES whatever the drawing order, and isomers do not', () => {
  const draw = (els, bonds) => Chem.withHydrogens({ atoms: els.split(' ').map((el) => ({ el })), bonds });
  const ethanol = Chem.parseSmiles('CCO');
  assert.equal(Chem.formulaOf(ethanol), 'C2H6O');
  assert.equal(Chem.sameMolecule(draw('O C C', [[0, 1, 1], [1, 2, 1]]), ethanol), true);
  assert.equal(Chem.sameMolecule(draw('C O C', [[0, 1, 1], [1, 2, 1]]), ethanol), false, 'dimethyl ether');
  const benzene = Chem.parseSmiles('c1ccccc1');
  assert.equal(Chem.formulaOf(benzene), 'C6H6');
  const ring = (orders) => draw('C C C C C C', orders.map((o, i) => [i, (i + 1) % 6, o]));
  assert.equal(Chem.sameMolecule(ring([2, 1, 2, 1, 2, 1]), benzene), true);
  assert.equal(Chem.sameMolecule(ring([1, 2, 1, 2, 1, 2]), benzene), true);
  assert.equal(Chem.sameMolecule(ring([1, 1, 1, 1, 1, 1]), benzene), false, 'cyclohexane');
  assert.equal(Chem.formulaOf(Chem.parseSmiles('c1cc[nH]c1')), 'C4H5N');
  assert.equal(Chem.formulaOf(Chem.parseSmiles('c1ccncc1')), 'C5H5N');
  assert.equal(Chem.formulaOf(Chem.parseSmiles('CC(=O)Oc1ccccc1C(=O)O')), 'C9H8O4');
  assert.throws(() => Chem.parseSmiles('C(C'), /Cannot read/);
  assert.equal(draw('F C', [[0, 1, 2]]), null, 'too many bonds');
});

test('Study Hub: balance in practice and Exam Mode', async () => {
  const h = await loadAddon(DIR, { quiet: true });
  try {
    const card = { prompt: 'Balance it', data: { equation: 'H2 + O2 -> H2O' } };
    const type = (q, values) => [...q.stage.querySelectorAll('input')].forEach((el, i) => h.app.type(el, String(values[i])));
    const practice = h.app.question('balance', { card });
    type(practice, [2, 1, 2]);
    practice.stage.querySelector('.chemistry-lab-check').click();
    assert.deepEqual(practice.accuracy, [true]);
    assert.equal(practice.revealed[0].rating, 3);
    const exam = h.app.question('balance', { mode: 'exam', card });
    type(exam, [1, 1, 1]);
    assert.equal(exam.isAnswered(), true);
    assert.equal(exam.grade().kind, 'wrong');
    assert.equal(exam.grade().correctText, '2H2 + O2 → 2H2O');
    const review = h.app.question('balance', { mode: 'review', card, answer: exam.answer() });
    assert.match(review.stage.textContent, /Not yet/);
  } finally {
    await h.close();
  }
});

test('Study Hub: clicking out a molecule answers the question', async () => {
  const h = await loadAddon(DIR, { quiet: true });
  try {
    const q = h.app.question('molecule', { mode: 'exam', card: { prompt: 'Draw ethane', data: { smiles: 'CC' } } });
    const svg = () => q.stage.querySelector('svg');
    h.app.fire(svg(), 'click');
    h.app.fire(svg(), 'click');
    assert.equal(JSON.parse(q.answer()).bonds.length, 1);
    assert.equal(q.grade().kind, 'correct');
  } finally {
    await h.close();
  }
});
