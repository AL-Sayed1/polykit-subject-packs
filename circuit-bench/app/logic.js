// Logic circuit rules, with no page code: Boolean expressions, simulating a built circuit and comparing truth tables.
(function attachCircuit(root) {
  'use strict';

  const GATES = {
    AND: { pins: 2, run: (a, b) => a && b },
    OR: { pins: 2, run: (a, b) => a || b },
    NOT: { pins: 1, run: (a) => !a },
    NAND: { pins: 2, run: (a, b) => !(a && b) },
    NOR: { pins: 2, run: (a, b) => !(a || b) },
    XOR: { pins: 2, run: (a, b) => a !== b },
    XNOR: { pins: 2, run: (a, b) => a === b },
  };

  /**
   * "(A AND B) OR NOT C" -> { op: 'OR', args: [{ op: 'AND', args: [{ input: 'A' }, { input: 'B' }] }, ...] }.
   * NOT binds tightest, then AND/NAND, then XOR/XNOR, then OR/NOR.
   */
  function parse(text, inputs) {
    const tokens = String(text || '').toUpperCase().match(/[A-Z0-9_]+|\(|\)|\S/g) || [];
    const names = new Map(inputs.map((n) => [n.toUpperCase(), n]));
    let i = 0;
    const level = (ops, next) => () => {
      let tree = next();
      while (ops.includes(tokens[i])) tree = { op: tokens[i++], args: [tree, next()] };
      return tree;
    };
    const unary = () => {
      const t = tokens[i++];
      if (t === 'NOT') return { op: 'NOT', args: [unary()] };
      if (t === '(') {
        const tree = or();
        if (tokens[i++] !== ')') throw new Error('A bracket is not closed.');
        return tree;
      }
      if (names.has(t)) return { input: names.get(t) };
      throw new Error(t === undefined ? 'The expression ends too soon.' : `"${t}" is not one of the inputs or gates.`);
    };
    const and = level(['AND', 'NAND'], unary);
    const xor = level(['XOR', 'XNOR'], and);
    const or = level(['OR', 'NOR'], xor);
    const result = or();
    if (i !== tokens.length) throw new Error(`Unexpected "${tokens[i]}" in the expression.`);
    return result;
  }

  /** An expression as (values) => boolean. */
  function compile(text, inputs) {
    const runner = (tree) => {
      if (tree.input) return (v) => Boolean(v[tree.input]);
      const args = tree.args.map(runner);
      return (v) => GATES[tree.op].run(...args.map((f) => f(v)));
    };
    return runner(parse(text, inputs));
  }

  /** The card's inputs, outputs and allowed gates, checked. */
  function read(data) {
    const inputs = (data.inputs || []).map(String);
    const outputs = Object.keys(data.outputs || {});
    const allowed = data.allowed?.length ? data.allowed.map((g) => String(g).toUpperCase()) : Object.keys(GATES);
    if (inputs.length < 1 || inputs.length > 4 || new Set(inputs.map((n) => n.toUpperCase())).size !== inputs.length) throw new Error('It needs 1 to 4 inputs with different names.');
    if (inputs.some((n) => !/^[A-Za-z][A-Za-z0-9_]{0,5}$/.test(n) || GATES[n.toUpperCase()])) throw new Error('Input names are short words such as A or Cin.');
    if (outputs.length < 1 || outputs.length > 3) throw new Error('It needs 1 to 3 outputs.');
    if (allowed.some((g) => !GATES[g])) throw new Error('One of the allowed gates does not exist.');
    const wanted = Object.fromEntries(outputs.map((name) => [name, compile(data.outputs[name], inputs)]));
    return { inputs, outputs, allowed, wanted, maxGates: data.max_gates > 0 ? data.max_gates : 0 };
  }

  const rows = (inputs) => Array.from({ length: 2 ** inputs.length }, (_, n) => Object.fromEntries(inputs.map((name, k) => [name, Boolean((n >> (inputs.length - 1 - k)) & 1)])));

  /**
   * A circuit is { gates: [{ id, type }], wires: [{ from, to, pin }] } where from is an input name or gate id and to a
   * gate id or "out:<name>". Returns the value of an output for one row; throws on a loose pin or a loop.
   */
  function simulate(circuit, values, output) {
    const gates = new Map(circuit.gates.map((g) => [g.id, g]));
    const seen = new Set();
    const source = (to, pin) => {
      const wire = circuit.wires.find((w) => w.to === to && w.pin === pin);
      if (!wire) throw new Error(to.startsWith('out:') ? `Output ${to.slice(4)} is not connected.` : `A ${gates.get(to).type} gate has a loose input.`);
      return value(wire.from);
    };
    const value = (node) => {
      if (Object.hasOwn(values, node)) return values[node];
      const gate = gates.get(node);
      if (seen.has(node)) throw new Error('The circuit loops back into itself.');
      seen.add(node);
      const args = Array.from({ length: GATES[gate.type].pins }, (_, pin) => source(node, pin));
      seen.delete(node);
      return GATES[gate.type].run(...args);
    };
    return source(`out:${output}`, 0);
  }

  function grade(data, circuit) {
    const card = read(data);
    const banned = circuit.gates.find((g) => !card.allowed.includes(g.type));
    if (banned) return { right: false, note: `${banned.type} gates are not allowed here.` };
    if (card.maxGates && circuit.gates.length > card.maxGates) return { right: false, note: `Use at most ${card.maxGates} gates; you used ${circuit.gates.length}.` };
    try {
      for (const row of rows(card.inputs)) {
        for (const output of card.outputs) {
          const got = simulate(circuit, row, output);
          if (got !== card.wanted[output](row)) {
            const when = card.inputs.map((n) => `${n}=${+row[n]}`).join(', ');
            return { right: false, note: `With ${when}, ${output} is ${+got} but should be ${+!got}.` };
          }
        }
      }
    } catch (err) {
      return { right: false, note: err.message };
    }
    return { right: true };
  }

  // How a gate is made when the card does not allow it. The first way that ends in allowed gates is taken.
  const NOT = (a) => ({ op: 'NOT', args: [a] });
  const two = (op) => (a, b) => ({ op, args: [a, b] });
  const [AND, OR, NAND, NOR, XOR] = ['AND', 'OR', 'NAND', 'NOR', 'XOR'].map(two);
  const INSTEAD = {
    NOT: [(a) => NAND(a, a), (a) => NOR(a, a)],
    AND: [(a, b) => NOT(NAND(a, b)), (a, b) => NOR(NOT(a), NOT(b)), (a, b) => NOT(OR(NOT(a), NOT(b)))],
    OR: [(a, b) => NOT(NOR(a, b)), (a, b) => NAND(NOT(a), NOT(b)), (a, b) => NOT(AND(NOT(a), NOT(b)))],
    NAND: [(a, b) => NOT(AND(a, b))],
    NOR: [(a, b) => NOT(OR(a, b))],
    XOR: [(a, b) => NAND(NAND(a, NAND(a, b)), NAND(b, NAND(a, b))), (a, b) => AND(OR(a, b), NAND(a, b))],
    XNOR: [(a, b) => NOT(XOR(a, b))],
  };
  /** The same expression with allowed gates only, or null. `ready` holds the parts that are done; `tried` what is being replaced. */
  function withAllowed(tree, allowed, ready = new Set(), tried = []) {
    if (tree.input || ready.has(tree)) return tree;
    const args = tree.args.map((t) => withAllowed(t, allowed, ready, tried));
    if (!args.every(Boolean)) return null;
    if (allowed.includes(tree.op)) {
      const out = { op: tree.op, args };
      ready.add(out);
      return out;
    }
    if (tried.includes(tree.op)) return null;
    for (const way of INSTEAD[tree.op]) {
      const out = withAllowed(way(...args), allowed, ready, [...tried, tree.op]);
      if (out) return out;
    }
    return null;
  }

  /**
   * A circuit that answers the card, laid out to be drawn: { width, height, inputs, outputs (name -> {x, y}), gates, wires },
   * where a wire's `via` holds the points it passes on its way. Null when the card's gates or their limit do not allow
   * one made straight from its expressions.
   */
  function solve(data) {
    const card = read(data);
    const gates = [];
    const wires = [];
    const made = new Map();
    const done = new Map();
    const add = (tree) => {
      if (tree.input) return tree.input;
      if (!done.has(tree)) done.set(tree, gateFor(tree));
      return done.get(tree);
    };
    const gateFor = (tree) => {
      const from = tree.args.map(add);
      const key = `${tree.op}(${[...from].sort().join(',')})`;
      if (!made.has(key)) {
        const id = `#${gates.length + 1}`;
        gates.push({ id, type: tree.op });
        from.forEach((source, pin) => wires.push({ from: source, to: id, pin }));
        made.set(key, id);
      }
      return made.get(key);
    };
    for (const name of card.outputs) {
      const tree = withAllowed(parse(data.outputs[name], card.inputs), card.allowed);
      if (!tree) return null;
      wires.push({ from: add(tree), to: `out:${name}`, pin: 0 });
    }
    if (gates.length > 16 || !grade(data, { gates, wires }).right) return null;
    return layout(card, gates, wires);
  }

  /** Columns from left to right by how many gates come before; a wire that skips a column gets a place in it. */
  function layout(card, gates, wires) {
    const level = new Map(card.inputs.map((n) => [n, 0]));
    for (const g of gates) level.set(g.id, 1 + Math.max(...wires.filter((w) => w.to === g.id).map((w) => level.get(w.from))));
    const last = Math.max(0, ...level.values()) + 1;
    for (const name of card.outputs) level.set(`out:${name}`, last);
    const columns = Array.from({ length: last + 1 }, () => []);
    for (const [id, l] of level) columns[l].push({ id, near: [] });
    const slot = new Map(columns.flat().map((s) => [s.id, s]));
    const paths = wires.map((w) => {
      const path = [slot.get(w.from)];
      for (let l = level.get(w.from) + 1; l < level.get(w.to); l += 1) {
        const id = `${w.from}|${l}`;
        if (!slot.has(id)) {
          slot.set(id, { id, near: [], bend: true });
          columns[l].push(slot.get(id));
        }
        path.push(slot.get(id));
      }
      path.push(slot.get(w.to));
      for (let i = 1; i < path.length; i += 1) {
        path[i].near.push(path[i - 1]);
        path[i - 1].near.push(path[i]);
      }
      return path;
    });
    const most = Math.max(...columns.map((c) => c.length));
    const height = Math.max(200, 30 + most * 62);
    const width = Math.max(480, 220 + (last - 1) * 118);
    const spread = (column) => column.forEach((s, i) => { s.y = Math.round((height * (i + 1)) / (column.length + 1)); });
    columns.forEach(spread);
    // Inputs and outputs keep the card's order; between them, each part moves to the middle of what it is joined to.
    for (let turn = 0; turn < 12; turn += 1) {
      for (const column of turn % 2 ? [...columns].reverse() : columns) {
        if (column === columns[0] || column === columns[last]) continue;
        for (const s of column) s.want = s.near.reduce((sum, n) => sum + n.y, 0) / (s.near.length || 1);
        column.sort((a, b) => a.want - b.want);
        spread(column);
      }
    }
    // Then neighbours in a column swap places for as long as that takes away a crossing.
    const joints = new Set(paths.flatMap((path) => path.slice(1).map((to, i) => [path[i], to])));
    const crossings = () => {
      const list = [...joints];
      let n = 0;
      list.forEach(([a, b], i) => list.slice(i + 1).forEach(([c, d]) => {
        if (a.l === c.l && (a.y - c.y) * (b.y - d.y) < 0) n += 1;
      }));
      return n;
    };
    columns.forEach((column, l) => column.forEach((s) => { s.l = l; }));
    for (let now = crossings(), better = now > 0; better;) {
      better = false;
      for (const column of columns.slice(1, last)) {
        for (let i = 0; i < column.length; i += 1) {
          for (let k = i + 1; k < column.length; k += 1) {
            const swap = () => {
              [column[i], column[k]] = [column[k], column[i]];
              spread(column);
            };
            swap();
            const then = crossings();
            if (then < now) {
              now = then;
              better = true;
            } else swap();
          }
        }
      }
    }
    const left = 34 + 8.5 * Math.min(14, Math.max(3, ...card.inputs.map((n) => n.length)));
    const right = width - (34 + 8.5 * Math.min(14, Math.max(3, ...card.outputs.map((n) => n.length))));
    columns.forEach((column, l) => column.forEach((s) => { s.x = Math.round(left + ((right - left) * l) / last); }));
    const at = (id) => ({ x: slot.get(id).x, y: slot.get(id).y });
    // Every gate reads the same either way round, so the higher wire takes the higher pin.
    for (const g of gates) {
      const into = wires.map((w, k) => ({ w, y: paths[k][paths[k].length - 2].y })).filter((x) => x.w.to === g.id);
      into.sort((a, b) => a.y - b.y).forEach((x, pin) => { x.w.pin = pin; });
    }
    return {
      width,
      height,
      inputs: Object.fromEntries(card.inputs.map((n) => [n, at(n)])),
      outputs: Object.fromEntries(card.outputs.map((n) => [n, at(`out:${n}`)])),
      gates: gates.map((g) => ({ ...g, ...at(g.id) })),
      wires: wires.map((w, k) => ({ ...w, via: paths[k].slice(1, -1).map((s) => ({ x: s.x, y: s.y })) })),
    };
  }

  root.CircuitLogic = { GATES, compile, read, rows, simulate, grade, solve };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.CircuitLogic;
})(typeof window !== 'undefined' ? window : globalThis);
