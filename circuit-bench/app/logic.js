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

  /** "(A AND B) OR NOT C" -> (values) => boolean. NOT binds tightest, then AND/NAND, then XOR/XNOR, then OR/NOR. */
  function compile(text, inputs) {
    const tokens = String(text || '').toUpperCase().match(/[A-Z0-9_]+|\(|\)|\S/g) || [];
    const names = new Map(inputs.map((n) => [n.toUpperCase(), n]));
    let i = 0;
    const level = (ops, next) => () => {
      let f = next();
      while (ops.includes(tokens[i])) {
        const gate = GATES[tokens[i++]];
        const a = f;
        const b = next();
        f = (v) => gate.run(a(v), b(v));
      }
      return f;
    };
    const unary = () => {
      const t = tokens[i++];
      if (t === 'NOT') {
        const f = unary();
        return (v) => !f(v);
      }
      if (t === '(') {
        const f = or();
        if (tokens[i++] !== ')') throw new Error('A bracket is not closed.');
        return f;
      }
      if (names.has(t)) {
        const name = names.get(t);
        return (v) => Boolean(v[name]);
      }
      throw new Error(t === undefined ? 'The expression ends too soon.' : `"${t}" is not one of the inputs or gates.`);
    };
    const and = level(['AND', 'NAND'], unary);
    const xor = level(['XOR', 'XNOR'], and);
    const or = level(['OR', 'NOR'], xor);
    const result = or();
    if (i !== tokens.length) throw new Error(`Unexpected "${tokens[i]}" in the expression.`);
    return result;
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

  root.CircuitLogic = { GATES, compile, read, rows, simulate, grade };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.CircuitLogic;
})(typeof window !== 'undefined' ? window : globalThis);
