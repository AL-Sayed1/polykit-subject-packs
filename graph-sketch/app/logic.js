// Graph rules, with no page code: reading expressions (no eval), and grading a sketched curve or a market shift.
(function attachGraph(root) {
  'use strict';

  const FUNCTIONS = { sin: Math.sin, cos: Math.cos, tan: Math.tan, sqrt: Math.sqrt, abs: Math.abs, ln: Math.log, log: Math.log10, exp: Math.exp };
  const CONSTANTS = { pi: Math.PI, e: Math.E };

  /** "x^2 - 4" -> (x) => number. + - * / ^, brackets, 2x, sin cos tan sqrt abs ln log exp, pi, e. */
  function compile(text) {
    const source = String(text || '').replace(/^\s*(y|f\(x\))\s*=/i, '');
    const tokens = source.match(/\d*\.?\d+|[a-z]+|[-+*/^()]|\S/gi) || [];
    let i = 0;
    const peek = () => tokens[i];
    const take = (t) => {
      if (tokens[i] !== t) throw new Error(`Expected ${t} in the expression.`);
      i += 1;
    };
    const sum = () => {
      let f = product();
      while (peek() === '+' || peek() === '-') {
        const op = tokens[i++];
        const a = f;
        const b = product();
        f = op === '+' ? (x) => a(x) + b(x) : (x) => a(x) - b(x);
      }
      return f;
    };
    const product = () => {
      let f = signed();
      for (;;) {
        const t = peek();
        const a = f;
        if (t === '*' || t === '/') {
          i += 1;
          const b = signed();
          f = t === '*' ? (x) => a(x) * b(x) : (x) => a(x) / b(x);
        } else if (t !== undefined && /^([a-z(]|\d|\.)/i.test(t)) {
          const b = power();
          f = (x) => a(x) * b(x);
        } else return f;
      }
    };
    const signed = () => {
      if (peek() === '-') {
        i += 1;
        const f = signed();
        return (x) => -f(x);
      }
      if (peek() === '+') i += 1;
      return power();
    };
    const power = () => {
      const base = atom();
      if (peek() !== '^') return base;
      i += 1;
      const exponent = signed();
      return (x) => base(x) ** exponent(x);
    };
    const atom = () => {
      const t = tokens[i++];
      if (t === undefined) throw new Error('The expression ends too soon.');
      if (/^(\d|\.\d)/.test(t)) {
        const n = Number(t);
        return () => n;
      }
      if (t === '(') {
        const f = sum();
        take(')');
        return f;
      }
      const word = t.toLowerCase();
      if (word === 'x') return (x) => x;
      if (Object.hasOwn(CONSTANTS, word)) return () => CONSTANTS[word];
      if (Object.hasOwn(FUNCTIONS, word)) {
        take('(');
        const f = sum();
        take(')');
        return (x) => FUNCTIONS[word](f(x));
      }
      throw new Error(`"${t}" is not something a graph can use.`);
    };
    const result = sum();
    if (i !== tokens.length) throw new Error(`Unexpected "${tokens[i]}" in the expression.`);
    return result;
  }

  /** The viewing window of a card, with defaults. */
  function windowOf(data) {
    const pick = (v, d) => (Number.isFinite(v) ? v : d);
    const view = { xMin: pick(data.x_min, -5), xMax: pick(data.x_max, 5), yMin: pick(data.y_min, -5), yMax: pick(data.y_max, 5) };
    if (!(view.xMax > view.xMin && view.yMax > view.yMin)) throw new Error('Each axis needs a minimum below its maximum.');
    return view;
  }

  /**
   * Compares sketched strokes ([[x, y], ...] each) with the function at 60 places across the window. Passing needs the
   * curve drawn over most of where it is visible, within tolerance there, and through the y-intercept and zeros.
   */
  function gradeSketch(data, strokes) {
    const f = compile(data.expression);
    const view = windowOf(data);
    const tolerance = (view.yMax - view.yMin) * 0.09;
    const drawnAt = (x) => {
      const values = [];
      for (const stroke of strokes || []) {
        for (let k = 1; k < stroke.length; k += 1) {
          const [x1, y1] = stroke[k - 1];
          const [x2, y2] = stroke[k];
          if (x >= Math.min(x1, x2) && x <= Math.max(x1, x2)) values.push(x2 === x1 ? y2 : y1 + ((x - x1) / (x2 - x1)) * (y2 - y1));
        }
      }
      return values;
    };
    const visible = (y) => Number.isFinite(y) && y >= view.yMin && y <= view.yMax;
    const near = (x, y) => drawnAt(x).some((v) => Math.abs(v - y) <= tolerance);
    let wanted = 0;
    let covered = 0;
    let close = 0;
    const zeros = [];
    const step = (view.xMax - view.xMin) / 60;
    for (let k = 0; k < 60; k += 1) {
      const x = view.xMin + step * (k + 0.5);
      const y = f(x);
      const before = f(x - step);
      if (Number.isFinite(y) && Number.isFinite(before) && y * before < 0 && Math.abs(y - before) < view.yMax - view.yMin) zeros.push(x - step * (y / (y - before)));
      if (!visible(y)) continue;
      wanted += 1;
      const values = drawnAt(x);
      if (!values.length) continue;
      covered += 1;
      // Every value drawn here has to be near, so a scribble over the whole grid does not pass.
      if (values.every((v) => Math.abs(v - y) <= tolerance * 1.5) && near(x, y)) close += 1;
    }
    if (!wanted) return { right: false, note: 'The curve is outside this window.' };
    if (covered / wanted < 0.8) return { right: false, note: 'Draw the curve across the whole grid.' };
    if (close / wanted < 0.8) return { right: false, note: `Only ${Math.round((close / wanted) * 100)}% of your curve is close enough.` };
    const points = [];
    if (view.xMin <= 0 && view.xMax >= 0 && visible(f(0))) points.push([0, f(0)]);
    for (const z of zeros) if (visible(0)) points.push([z, 0]);
    const missed = points.filter(([x, y]) => !near(x, y));
    if (missed.length) return { right: false, note: `The shape is close, but it should pass through (${missed.map(([x, y]) => `${+x.toFixed(2)}, ${+y.toFixed(2)}`).join(') and (')}).` };
    return { right: true };
  }

  const SHIFTS = ['left', 'right'];
  /** What a shift does to the equilibrium price and quantity. */
  function outcome(curve, direction) {
    const up = direction === 'right';
    if (curve === 'demand') return { price: up ? 'up' : 'down', quantity: up ? 'up' : 'down' };
    return { price: up ? 'down' : 'up', quantity: up ? 'up' : 'down' };
  }

  function gradeShift(data, answer) {
    const want = outcome(data.curve, data.direction);
    if (answer.curve !== data.curve) return { right: false, note: `It is the ${data.curve} curve that moves.` };
    if (answer.direction !== data.direction) return { right: false, note: `The ${data.curve} curve moves ${data.direction}, not ${answer.direction}.` };
    if (answer.price !== want.price || answer.quantity !== want.quantity) return { right: false, note: `The shift is right: now price goes ${want.price} and quantity goes ${want.quantity}.` };
    return { right: true };
  }

  root.GraphLogic = { compile, windowOf, gradeSketch, gradeShift, outcome, SHIFTS };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.GraphLogic;
})(typeof window !== 'undefined' ? window : globalThis);
