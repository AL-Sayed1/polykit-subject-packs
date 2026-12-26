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
      // One more for the atom's share of the ring's double bonds, unless it has a double bond outside the ring (C=O).
      const shares = atom.aromatic && ['C', 'N', 'P'].includes(atom.el) && !(atom.el !== 'C' && mine.length === 3) && !mine.some((b) => b[2] === 2);
      const sum = mine.reduce((total, b) => total + (b[2] === AROMATIC ? 1 : b[2]), 0) + (shares ? 1 : 0);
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
    // A ring joined to one already found counts its shared bond as either, so naphthalene is aromatic however it is drawn.
    const alternates = (ring) => [1, 2].some((first) => ring.every((b, i) => b[2] === AROMATIC || b[2] === (i % 2 ? 3 - first : first)));
    let found = true;
    while (found) {
      found = false;
      for (const ring of rings) {
        if (ring.every((b) => b[2] === AROMATIC) || !alternates(ring)) continue;
        ring.forEach((b) => { b[2] = AROMATIC; });
        found = true;
      }
    }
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

  // The usual order without carbon: NH3, HCl, SO2, and hydrogen first in water and the acids (H2O, H2SO4).
  const ORDER = ['B', 'P', 'N', 'H', 'S', 'I', 'Br', 'Cl', 'O', 'F'];

  function formulaOf(mol) {
    const count = {};
    for (const a of mol.atoms) {
      count[a.el] = (count[a.el] || 0) + 1;
      if (a.h) count.H = (count.H || 0) + a.h;
    }
    const keys = Object.keys(count).sort((a, b) => {
      const rank = (x) => (count.C ? (x === 'C' ? 0 : x === 'H' ? 1 : 2) : x === 'H' && count.O ? -1 : ORDER.indexOf(x));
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

  // ---------------------------------------------------------------- drawing a molecule from its SMILES
  /** Aromatic bonds written as single and double ones, so the molecule can be drawn. */
  function kekule(mol) {
    const bonds = mol.bonds.map((b) => [...b]);
    const ring = bonds.filter((b) => b[2] === AROMATIC);
    const used = mol.atoms.map((a, i) => a.h + bonds.reduce((n, b) => n + (b[0] === i || b[1] === i ? Math.floor(b[2]) : 0), 0));
    const open = new Set(mol.atoms.map((_, i) => i).filter((i) => ring.some((b) => b[0] === i || b[1] === i) && !(VALENCE[mol.atoms[i].el] || []).includes(used[i])));
    const pair = () => {
      const [i] = open;
      if (i === undefined) return true;
      for (const b of ring) {
        const other = b[0] === i ? b[1] : b[1] === i ? b[0] : -1;
        if (other < 0 || !open.has(other)) continue;
        open.delete(i);
        open.delete(other);
        b[2] = 2;
        if (pair()) return true;
        b[2] = AROMATIC;
        open.add(i);
        open.add(other);
      }
      return false;
    };
    pair();
    for (const b of ring) if (b[2] === AROMATIC) b[2] = 1;
    return { atoms: mol.atoms.map((a) => ({ ...a })), bonds };
  }

  /** The smallest ring through each bond, as lists of atoms in order. */
  function ringsOf(mol, next) {
    const rings = new Map();
    for (const [a, b] of mol.bonds) {
      const from = new Map([[a, -1]]);
      const queue = [a];
      while (queue.length && !from.has(b)) {
        const at = queue.shift();
        for (const to of next[at]) {
          if (from.has(to) || (at === a && to === b)) continue;
          from.set(to, at);
          queue.push(to);
        }
      }
      if (!from.has(b)) continue;
      const ring = [];
      for (let at = b; at !== -1; at = from.get(at)) ring.push(at);
      rings.set([...ring].sort((x, y) => x - y).join(), ring);
    }
    return [...rings.values()].sort((x, y) => x.length - y.length);
  }

  /** Places every atom for a drawing `width` by `height`: rings as regular polygons, chains as a zigzag. */
  function layout(source, width, height) {
    const mol = kekule(source);
    const next = mol.atoms.map(() => []);
    for (const [a, b] of mol.bonds) {
      next[a].push(b);
      next[b].push(a);
    }
    const rings = ringsOf(mol, next);
    const at = mol.atoms.map(() => null);
    const order = (a, b) => mol.bonds.find((x) => (x[0] === a && x[1] === b) || (x[0] === b && x[1] === a))[2];
    const queue = [];
    const put = (i, x, y) => {
      if (at[i]) return;
      at[i] = { x, y };
      queue.push(i);
    };
    const middle = (list) => list.reduce((m, p) => ({ x: m.x + p.x / list.length, y: m.y + p.y / list.length }), { x: 0, y: 0 });
    /** A ring around the centre, starting with `ring[0]` at `angle` from it. */
    const polygon = (ring, centre, angle, turn) => {
      const r = 0.5 / Math.sin(Math.PI / ring.length);
      ring.forEach((i, k) => put(i, centre.x + r * Math.cos(angle + (turn * 2 * Math.PI * k) / ring.length), centre.y + r * Math.sin(angle + (turn * 2 * Math.PI * k) / ring.length)));
    };
    const startingAt = (ring, i) => [...ring.slice(ring.indexOf(i)), ...ring.slice(0, ring.indexOf(i))];
    /** Rings that share a bond with what is already drawn go on its empty side. */
    const fuse = () => {
      for (let again = true; again;) {
        again = false;
        for (const ring of rings) {
          if (ring.every((i) => at[i])) continue;
          const k = ring.findIndex((i, n) => at[i] && at[ring[(n + 1) % ring.length]]);
          if (k < 0) continue;
          const [p, q] = [at[ring[k]], at[ring[(k + 1) % ring.length]]];
          const mid = middle([p, q]);
          const away = Math.sqrt(Math.max(0, 0.25 / Math.sin(Math.PI / ring.length) ** 2 - 0.25));
          const sides = [1, -1].map((s) => ({ x: mid.x - s * (q.y - p.y) * away, y: mid.y + s * (q.x - p.x) * away }));
          const room = (c) => Math.min(...at.filter(Boolean).filter((o) => o !== p && o !== q).map((o) => Math.hypot(o.x - c.x, o.y - c.y)), 99);
          const centre = room(sides[0]) >= room(sides[1]) ? sides[0] : sides[1];
          const a = Math.atan2(p.y - centre.y, p.x - centre.x);
          const b = Math.atan2(q.y - centre.y, q.x - centre.x);
          polygon(startingAt(ring, ring[k]), centre, a, Math.sin(b - a) >= 0 ? 1 : -1);
          again = true;
        }
      }
    };
    const first = rings[0];
    if (first) polygon(first, { x: 0, y: 0 }, -Math.PI / 2, 1);
    else put(Math.max(0, next.findIndex((n) => n.length === 1)), 0, 0);
    fuse();
    const bend = new Map();
    while (queue.length) {
      const i = queue.shift();
      const here = at[i];
      const placed = next[i].filter((j) => at[j]);
      const todo = next[i].filter((j) => !at[j]);
      if (!todo.length) continue;
      let angles;
      if (placed.length === 1) {
        const back = Math.atan2(at[placed[0]].y - here.y, at[placed[0]].x - here.x);
        const straight = order(i, placed[0]) === 3 || todo.some((j) => order(i, j) === 3) || (order(i, placed[0]) === 2 && todo.length === 1 && order(i, todo[0]) === 2);
        const side = bend.get(i) ?? 1;
        const steps = todo.length === 1 ? [straight ? 180 : 120 * side] : todo.length === 2 ? [120 * side, -120 * side] : todo.map((_, k) => (360 / (todo.length + 1)) * (k + 1));
        angles = steps.map((s) => back + (s * Math.PI) / 180);
        todo.forEach((j) => bend.set(j, -side));
      } else if (!placed.length) angles = todo.map((_, k) => (todo.length === 2 ? (k ? Math.PI * (5 / 6) : Math.PI / 6) : -Math.PI / 6 + (2 * Math.PI * k) / todo.length));
      else {
        // Out of a ring: share the widest gap.
        const taken = placed.map((j) => Math.atan2(at[j].y - here.y, at[j].x - here.x)).sort((a, b) => a - b);
        const gaps = taken.map((a, k) => [(k + 1 < taken.length ? taken[k + 1] : taken[0] + 2 * Math.PI) - a, a]).sort((a, b) => b[0] - a[0]);
        angles = todo.map((_, k) => gaps[0][1] + (gaps[0][0] * (k + 1)) / (todo.length + 1));
      }
      todo.forEach((j, k) => {
        if (at[j]) return;
        put(j, here.x + Math.cos(angles[k]), here.y + Math.sin(angles[k]));
        const ring = rings.find((r) => r.includes(j) && !r.includes(i) && r.every((n) => n === j || !at[n]));
        if (ring) {
          const r = 0.5 / Math.sin(Math.PI / ring.length);
          polygon(startingAt(ring, j), { x: at[j].x + Math.cos(angles[k]) * r, y: at[j].y + Math.sin(angles[k]) * r }, angles[k] + Math.PI, 1);
        }
        fuse();
      });
    }
    // Push apart atoms that landed on each other, and pull in bonds that a bridged ring stretched.
    for (let round = 0; round < 200; round += 1) {
      for (let i = 0; i < at.length; i += 1) {
        for (let j = i + 1; j < at.length; j += 1) {
          const d = Math.hypot(at[j].x - at[i].x, at[j].y - at[i].y);
          const push = next[i].includes(j) ? (1 - d) / 4 : Math.max(0, 0.75 - d) / 4;
          if (Math.abs(push) < 1e-4) continue;
          const angle = d > 1e-3 ? Math.atan2(at[j].y - at[i].y, at[j].x - at[i].x) : i + 1;
          at[i].x -= Math.cos(angle) * push;
          at[i].y -= Math.sin(angle) * push;
          at[j].x += Math.cos(angle) * push;
          at[j].y += Math.sin(angle) * push;
        }
      }
    }
    const [xs, ys] = [at.map((p) => p.x), at.map((p) => p.y)];
    const box = { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
    const scale = Math.min(70, (width - 80) / (box.w || 1), (height - 80) / (box.h || 1));
    mol.atoms.forEach((a, i) => {
      a.x = Math.round(width / 2 + (at[i].x - box.x - box.w / 2) * scale);
      a.y = Math.round(height / 2 + (at[i].y - box.y - box.h / 2) * scale);
    });
    return mol;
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
      if (pairs !== left / 2) return { right: false, note: `One ${el} has ${pairs} lone ${pairs === 1 ? 'pair' : 'pairs'} and needs ${left / 2}.` };
    }
    return { right: true };
  }

  /** The dot structure itself: every hydrogen an atom, every atom with its lone pairs, placed for a drawing. */
  function dotStructure(smiles, width, height) {
    const mol = layout(explicit(parseSmiles(smiles)), width, height);
    mol.atoms.forEach((a, i) => { a.pairs = Math.max(0, Math.floor((OUTER[a.el] - bondsOn(mol, i)) / 2)); });
    return mol;
  }

  root.ChemistryLogic = { parseSmiles, withHydrogens, hydrogens, formulaOf, sameMolecule, explicit, gradeDots, toSmiles, layout, dotStructure };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.ChemistryLogic;
})(typeof window !== 'undefined' ? window : globalThis);
