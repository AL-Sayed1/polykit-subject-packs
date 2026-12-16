const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const Chem = require('../app/logic.js');
const { loadAddon } = require(process.env.PKADDON_HARNESS);
const DIR = path.join(__dirname, '..');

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

test('a dot structure needs every atom and lone pair', () => {
  const water = { atoms: [{ el: 'O', pairs: 2 }, { el: 'H' }, { el: 'H' }], bonds: [[0, 1, 1], [0, 2, 1]] };
  assert.equal(Chem.gradeDots('O', water).right, true);
  assert.match(Chem.gradeDots('O', { ...water, atoms: [{ el: 'O', pairs: 1 }, { el: 'H' }, { el: 'H' }] }).note, /needs 2/);
  assert.match(Chem.gradeDots('O', { atoms: [{ el: 'O', pairs: 2 }], bonds: [] }).note, /every hydrogen/);
  const ring = [0, 1, 2, 3, 4, 5].map((i) => [i, (i + 1) % 6, 1]).concat([0, 1, 2, 3, 4, 5].map((i) => [i, i + 6, 1]));
  const single = { atoms: [...Array(6).fill({ el: 'C' }), ...Array(6).fill({ el: 'H' })], bonds: ring };
  assert.equal(Chem.gradeDots('c1ccccc1', single).right, false, 'benzene needs its double bonds');
  assert.equal(Chem.gradeDots('c1ccccc1', { ...single, bonds: ring.map((b, i) => (i < 6 && i % 2 === 0 ? [b[0], b[1], 2] : b)) }).right, true);
});

test('a drawn answer is written as SMILES that reads back as the same molecule', () => {
  for (const smiles of ['CCO', 'CC(=O)O', 'C1CCCCC1', 'CC(C)(C)C#N', 'O=C=O', 'C1CC2CCC1C2']) {
    const mol = Chem.parseSmiles(smiles);
    const drawn = { atoms: mol.atoms.map((a) => ({ el: a.el })), bonds: mol.bonds };
    const back = Chem.parseSmiles(Chem.toSmiles(drawn));
    assert.equal(Chem.sameMolecule(Chem.withHydrogens(drawn), back), true, smiles);
  }
  const kekule = Chem.parseSmiles('C1=CC=CC=C1');
  const other = { atoms: Array(6).fill({ el: 'C' }), bonds: [1, 2, 1, 2, 1, 2].map((o, i) => [i, (i + 1) % 6, o]) };
  assert.equal(Chem.sameMolecule(Chem.withHydrogens(other), kekule), true, 'either drawing of benzene');
  assert.throws(() => Chem.toSmiles({ atoms: [{ el: 'C' }, { el: 'C' }], bonds: [] }), /one molecule/);
});
