// Chemistry rules, with no page code: parsing formulas and equations, and comparing a drawn molecule with a SMILES.
(function attachChemistry(root) {
  'use strict';

  // ---------------------------------------------------------------- molecules
  const VALENCE = { H: [1], B: [3], C: [4], N: [3, 5], O: [2], P: [3, 5], S: [2, 4, 6], F: [1], Cl: [1], Br: [1], I: [1] };
  const AROMATIC = 1.5;

  /** Implicit hydrogens of an atom whose drawn bond orders add up to `used`; null when that is too many bonds. */
  function hydrogens(element, used) {
    const fit = (VALENCE[element] || []).find((v) => v >= used);
    return fit === undefined ? null : fit - used;
  }

  /**
   * A small SMILES reader: the elements above, branches, ring closures, -, =, # and aromatic (lower case) atoms.
   * No charges, isotopes or stereochemistry. Returns { atoms: [{ el, h, aromatic }], bonds: [[i, j, order]] }.
   */
  function parseSmiles(text) {
    const s = String(text || '').trim();
    const atoms = [];
    const bonds = [];
    const branches = [];
    const rings = new Map();
    let prev = -1;
    let order = 0;
    const join = (a, b, o) => bonds.push([a, b, o || (atoms[a].aromatic && atoms[b].aromatic ? AROMATIC : 1)]);
    const re = /\[([A-Z][a-z]?|[cnops])(H\d*)?\]|Cl|Br|[BCNOPSFI]|[cnops]|[-=#]|\(|\)|%\d\d|\d/g;
    let used = 0;
    let m;
    while ((m = re.exec(s))) {
      if (m.index !== used) break;
      used = re.lastIndex;
      const t = m[0];
      if (t === '(') branches.push(prev);
      else if (t === ')') {
        if (!branches.length) throw new Error('Unmatched ) in the SMILES.');
        prev = branches.pop();
      } else if (t === '-' || t === '=' || t === '#') order = { '-': 1, '=': 2, '#': 3 }[t];
      else if (/^[%\d]/.test(t)) {
        const key = t.replace('%', '');
        const open = rings.get(key);
        if (prev < 0) throw new Error('A ring number needs an atom before it.');
        if (open) {
          join(open.atom, prev, order || open.order);
          rings.delete(key);
        } else rings.set(key, { atom: prev, order });
        order = 0;
      } else {
        const symbol = m[1] || t;
        const aromatic = symbol === symbol.toLowerCase();
        const el = aromatic ? symbol.toUpperCase() : symbol;
        if (!VALENCE[el]) throw new Error(`${el} is not supported.`);
        atoms.push({ el, aromatic, h: m[1] ? Number(m[2] ? m[2].slice(1) || 1 : 0) : null });
        if (prev >= 0) join(prev, atoms.length - 1, order);
        prev = atoms.length - 1;
        order = 0;
      }
    }
    if (!atoms.length || used !== s.length || branches.length || rings.size) throw new Error('Cannot read that SMILES (no charges or stereo marks).');
    atoms.forEach((atom, i) => {
      if (atom.h !== null) return;
      const mine = bonds.filter((b) => b[0] === i || b[1] === i);
      const sum = mine.reduce((total, b) => total + (b[2] === AROMATIC ? 1 : b[2]), 0) + (atom.aromatic && ['C', 'N', 'P'].includes(atom.el) && !(atom.el !== 'C' && mine.length === 3) ? 1 : 0);
      const h = hydrogens(atom.el, sum);
      if (h === null) throw new Error(`Too many bonds on ${atom.el}.`);
      atom.h = h;
    });
    return aromatise({ atoms, bonds });
  }

  /** A six-ring written with alternating bonds is aromatic too, so that either way of drawing it is accepted. */
  function aromatise(mol) {
    const next = mol.atoms.map(() => []);
    mol.bonds.forEach((b) => {
      next[b[0]].push([b[1], b]);
      next[b[1]].push([b[0], b]);
    });
    const rings = [];
    const walk = (start, at, path, used) => {
      for (const [to, bond] of next[at]) {
        if (used.includes(bond)) continue;
        if (to === start && used.length === 5) rings.push([...used, bond]);
        else if (to > start && used.length < 5 && !path.includes(to)) walk(start, to, [...path, to], [...used, bond]);
      }
    };
    mol.atoms.forEach((_, i) => walk(i, i, [i], []));
    const alternating = rings.filter((ring) => {
      const orders = ring.map((b) => b[2]);
      return orders.every((o) => o === 1 || o === 2) && orders.every((o, i) => o !== orders[(i + 1) % 6]);
    });
    alternating.flat().forEach((b) => { b[2] = AROMATIC; });
    return mol;
  }

  /** The SMILES of a drawn molecule, so a card can be made by drawing its answer. Every atom must be joined. */
  function toSmiles(drawn) {
    if (!drawn.atoms.length) throw new Error('Draw the molecule.');
    const next = drawn.atoms.map(() => []);
    drawn.bonds.forEach((b, k) => {
      next[b[0]].push({ to: b[1], k, order: b[2] });
      next[b[1]].push({ to: b[0], k, order: b[2] });
    });
    const seen = new Set();
    const tree = new Set();
    const closing = new Map();
    const span = (i) => {
      seen.add(i);
      for (const e of next[i]) {
        if (!seen.has(e.to)) {
          tree.add(e.k);
          span(e.to);
        }
      }
    };
    span(0);
    if (seen.size !== drawn.atoms.length) throw new Error('Join every atom into one molecule.');
    drawn.bonds.forEach((_, k) => { if (!tree.has(k)) closing.set(k, closing.size + 1); });
    const mark = { 1: '', 2: '=', 3: '#' };
    const written = new Set();
    const write = (i) => {
      written.add(i);
      let out = drawn.atoms[i].el;
      for (const e of next[i]) {
        if (closing.has(e.k)) {
          const n = closing.get(e.k);
          out += `${mark[e.order]}${n > 9 ? `%${n}` : n}`;
        }
      }
      const children = next[i].filter((e) => tree.has(e.k) && !written.has(e.to));
      children.forEach((e, k) => {
        const branch = mark[e.order] + write(e.to);
        out += k < children.length - 1 ? `(${branch})` : branch;
      });
      return out;
    };
    return write(0);
  }

  /** A drawn molecule { atoms: [{ el }], bonds: [[i, j, order]] } with its hydrogens counted, or null if impossible. */
  function withHydrogens(drawn) {
    const atoms = [];
    for (let i = 0; i < drawn.atoms.length; i += 1) {
      const used = drawn.bonds.reduce((total, b) => total + (b[0] === i || b[1] === i ? b[2] : 0), 0);
      const h = hydrogens(drawn.atoms[i].el, used);
      if (h === null) return null;
      atoms.push({ el: drawn.atoms[i].el, h });
    }
    return { atoms, bonds: drawn.bonds };
  }

  function formulaOf(mol) {
    const count = {};
    for (const a of mol.atoms) {
      count[a.el] = (count[a.el] || 0) + 1;
      if (a.h) count.H = (count.H || 0) + a.h;
    }
    const keys = Object.keys(count).sort((a, b) => {
      const rank = (x) => (count.C && x === 'C' ? 0 : count.C && x === 'H' ? 1 : 2);
      return rank(a) - rank(b) || a.localeCompare(b);
    });
    return keys.map((k) => `${k}${count[k] > 1 ? count[k] : ''}`).join('');
  }

  /**
   * Same molecule? Backtracking match of atoms (element and hydrogen count) and bonds. An aromatic bond in the target
   * matches a drawn single or double bond, so either Kekulé drawing of a ring is right.
   */
  function sameMolecule(drawn, target) {
    if (!drawn || drawn.atoms.length !== target.atoms.length || drawn.bonds.length !== target.bonds.length) return false;
    const table = (mol) => {
      const out = mol.atoms.map(() => new Map());
      for (const [a, b, o] of mol.bonds) {
        out[a].set(b, o);
        out[b].set(a, o);
      }
      return out;
    };
    const d = table(drawn);
    const t = table(target);
    const map = new Map();
    const taken = new Set();
    const fits = (i, j) => {
      if (drawn.atoms[i].el !== target.atoms[j].el || drawn.atoms[i].h !== target.atoms[j].h || d[i].size !== t[j].size) return false;
      for (const [other, order] of d[i]) {
        if (!map.has(other)) continue;
        const want = t[j].get(map.get(other));
        if (want === undefined || !(want === order || (want === AROMATIC && order < 3))) return false;
      }
      return true;
    };
    let steps = 0;
    const walk = (i) => {
      if (i === drawn.atoms.length) return true;
      for (let j = 0; j < target.atoms.length; j += 1) {
        steps += 1;
        if (steps > 200000) return false;
        if (taken.has(j) || !fits(i, j)) continue;
        map.set(i, j);
        taken.add(j);
        if (walk(i + 1)) return true;
        map.delete(i);
        taken.delete(j);
      }
      return false;
    };
    return walk(0);
  }

  // ---------------------------------------------------------------- electron dot structures
  const OUTER = { H: 1, B: 3, C: 4, N: 5, O: 6, F: 7, P: 5, S: 6, Cl: 7, Br: 7, I: 7 };

  /** The target with every hydrogen as an atom of its own, as a dot structure draws it. */
  function explicit(mol) {
    const atoms = mol.atoms.map((a) => ({ el: a.el, h: 0 }));
    const bonds = mol.bonds.map((b) => [...b]);
    mol.atoms.forEach((a, i) => {
      for (let k = 0; k < a.h; k += 1) {
        bonds.push([i, atoms.length, 1]);
        atoms.push({ el: 'H', h: 0 });
      }
    });
    return { atoms, bonds };
  }

  const bondsOn = (mol, i) => mol.bonds.reduce((n, b) => n + (b[0] === i || b[1] === i ? b[2] : 0), 0);

  /** drawn: { atoms: [{ el, pairs }], bonds }. The atoms must be joined correctly and each carry its lone pairs. */
  function gradeDots(smiles, drawn) {
    const target = explicit(parseSmiles(smiles));
    const bare = { atoms: drawn.atoms.map((a) => ({ el: a.el, h: 0 })), bonds: drawn.bonds };
    if (!sameMolecule(bare, target)) {
      const got = formulaOf(bare);
      const want = formulaOf(target);
      return { right: false, note: got === want ? 'Right atoms, but they are joined differently.' : `You drew ${got}; the molecule is ${want}. Draw every hydrogen.` };
    }
    for (let i = 0; i < drawn.atoms.length; i += 1) {
      const { el, pairs = 0 } = drawn.atoms[i];
      const left = OUTER[el] - bondsOn(drawn, i);
      if (left < 0 || left % 2) return { right: false, note: `The bonds on one ${el} do not add up.` };
      if (pairs !== left / 2) return { right: false, note: `One ${el} has ${pairs} lone pairs and needs ${left / 2}.` };
    }
    return { right: true };
  }

  root.ChemistryLogic = { parseSmiles, withHydrogens, hydrogens, formulaOf, sameMolecule, explicit, gradeDots, toSmiles };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.ChemistryLogic;
})(typeof window !== 'undefined' ? window : globalThis);
