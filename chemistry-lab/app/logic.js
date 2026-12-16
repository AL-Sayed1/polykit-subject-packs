// Chemistry rules, with no page code: parsing formulas and equations, and comparing a drawn molecule with a SMILES.
(function attachChemistry(root) {
  'use strict';

  // ---------------------------------------------------------------- equations
  /** "Ca(OH)2" -> { Ca: 1, O: 2, H: 2 }. Also hydrates ("CuSO4·5H2O"). Throws on anything else. */
  function atomsOf(formula) {
    const total = {};
    for (const part of String(formula).split(/[·.*]/)) {
      const lead = /^(\d+)(?=[A-Z([])/.exec(part);
      const times = lead ? Number(lead[1]) : 1;
      const s = lead ? part.slice(lead[1].length) : part;
      const stack = [{}];
      const re = /([A-Z][a-z]?)(\d*)|([([])|([)\]])(\d*)/g;
      let used = 0;
      let m;
      while ((m = re.exec(s))) {
        if (m.index !== used) break;
        used = re.lastIndex;
        if (m[1]) stack.at(-1)[m[1]] = (stack.at(-1)[m[1]] || 0) + Number(m[2] || 1);
        else if (m[3]) stack.push({});
        else {
          if (stack.length < 2) throw new Error(`Unmatched bracket in ${formula}`);
          const group = stack.pop();
          for (const [el, n] of Object.entries(group)) stack.at(-1)[el] = (stack.at(-1)[el] || 0) + n * Number(m[5] || 1);
        }
      }
      if (!s || used !== s.length || stack.length !== 1) throw new Error(`Cannot read the formula ${formula}`);
      for (const [el, n] of Object.entries(stack[0])) total[el] = (total[el] || 0) + n * times;
    }
    return total;
  }

  /** "H2 + O2 -> H2O" -> { left: ['H2', 'O2'], right: ['H2O'] }. Coefficients already written are ignored. */
  function parseEquation(text) {
    const sides = String(text || '').split(/->|→|=/);
    if (sides.length !== 2) throw new Error('Write the equation as reactants -> products.');
    const [left, right] = sides.map((side) => side.split(/\s+\+\s+/).map((t) => t.trim().replace(/^\d+\s*/, '')));
    for (const f of [...left, ...right]) atomsOf(f);
    return { left, right };
  }

  function totals(formulas, coefficients) {
    const out = {};
    formulas.forEach((f, i) => {
      for (const [el, n] of Object.entries(atomsOf(f))) out[el] = (out[el] || 0) + n * coefficients[i];
    });
    return out;
  }

  const gcd = (a, b) => (b ? gcd(b, a % b) : a);

  /** Are these whole-number coefficients (left side then right) a balanced equation in lowest terms? */
  function checkBalance(equation, coefficients) {
    const { left, right } = parseEquation(equation);
    const all = coefficients.map(Number);
    if (all.length !== left.length + right.length || all.some((n) => !Number.isInteger(n) || n < 1)) {
      return { right: false, note: 'Give every substance a whole number, 1 or more.' };
    }
    const a = totals(left, all.slice(0, left.length));
    const b = totals(right, all.slice(left.length));
    const off = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((el) => (a[el] || 0) !== (b[el] || 0));
    if (off.length) return { right: false, note: off.map((el) => `${el}: ${a[el] || 0} on the left, ${b[el] || 0} on the right`).join('; ') };
    if (all.reduce(gcd) !== 1) return { right: false, note: 'Balanced, but the numbers can all be divided down.' };
    return { right: true };
  }

  /** The smallest coefficients, or null when the equation has no single answer. Gaussian elimination in fractions. */
  function solveBalance(equation) {
    const { left, right } = parseEquation(equation);
    const all = [...left, ...right].map(atomsOf);
    const elements = [...new Set(all.flatMap((a) => Object.keys(a)))];
    const rows = elements.map((el) => all.map((a, i) => (a[el] || 0) * (i < left.length ? 1 : -1)));
    const n = all.length;
    const pivots = [];
    let r = 0;
    for (let c = 0; c < n && r < rows.length; c += 1) {
      const p = rows.findIndex((row, i) => i >= r && Math.abs(row[c]) > 1e-9);
      if (p < 0) continue;
      [rows[r], rows[p]] = [rows[p], rows[r]];
      rows[r] = rows[r].map((v) => v / rows[r][c]);
      rows.forEach((row, i) => {
        if (i !== r) rows[i] = row.map((v, j) => v - row[c] * rows[r][j]);
      });
      pivots.push(c);
      r += 1;
    }
    const free = [...Array(n).keys()].filter((c) => !pivots.includes(c));
    if (free.length !== 1) return null;
    const x = Array(n).fill(0);
    x[free[0]] = 1;
    pivots.forEach((c, i) => { x[c] = -rows[i][free[0]]; });
    for (let k = 1; k <= 1000; k += 1) {
      const scaled = x.map((v) => v * k);
      if (scaled.every((v) => v > 0.5 && Math.abs(v - Math.round(v)) < 1e-6)) return scaled.map(Math.round);
    }
    return null;
  }

  // ---------------------------------------------------------------- molecules
  const VALENCE = { B: [3], C: [4], N: [3, 5], O: [2], P: [3, 5], S: [2, 4, 6], F: [1], Cl: [1], Br: [1], I: [1] };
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
    return { atoms, bonds };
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

  root.ChemistryLogic = { atomsOf, parseEquation, checkBalance, solveBalance, parseSmiles, withHydrogens, hydrogens, formulaOf, sameMolecule };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.ChemistryLogic;
})(typeof window !== 'undefined' ? window : globalThis);
