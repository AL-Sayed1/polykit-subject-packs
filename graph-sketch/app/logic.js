// Graph rules, with no page code: reading expressions (no eval), and grading a sketched curve or a market shift.
(function attachGraph(root) {
  'use strict';

  const FUNCTIONS = { sin: Math.sin, cos: Math.cos, tan: Math.tan, sqrt: Math.sqrt, abs: Math.abs, ln: Math.log, log: Math.log10, exp: Math.exp };
  const CONSTANTS = { pi: Math.PI, e: Math.E };

  /** "x^2 - 4" -> (x) => number. + - * / ^, brackets, 2x, sin cos tan sqrt abs ln log exp, pi, e. */
  function compile(text) {
    // Accept what a phone keyboard or a pasted equation has: − × · ÷ ² ³.
    const source = String(text || '').replace(/^\s*(y|f\(x\))\s*=/i, '')
      .replace(/[−–]/g, '-').replace(/[×·]/g, '*').replace(/÷/g, '/').replace(/²/g, '^2').replace(/³/g, '^3');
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

  /** Five points of the curve that are inside the grid, evenly spread. */
  function marks(data) {
    const f = compile(data.expression);
    const view = windowOf(data);
    const inside = [];
    const step = (view.xMax - view.xMin) / 20;
    for (let k = 1; k < 20; k += 1) {
      const x = +(view.xMin + step * k).toFixed(6);
      const y = f(x);
      if (Number.isFinite(y) && y >= view.yMin && y <= view.yMax) inside.push([x, y]);
    }
    if (inside.length <= 5) return inside;
    return [0, 1, 2, 3, 4].map((i) => inside[Math.round((i * (inside.length - 1)) / 4)]);
  }

  /** A y range that shows the curve, or null when there is nothing to show. */
  function fitY(data) {
    let f;
    try {
      f = compile(data.expression);
    } catch {
      return null;
    }
    const from = Number.isFinite(data.x_min) ? data.x_min : -5;
    const to = Number.isFinite(data.x_max) ? data.x_max : 5;
    const values = Array.from({ length: 101 }, (_, i) => f(from + ((to - from) * i) / 100)).filter((v) => Number.isFinite(v) && Math.abs(v) < 1e6);
    if (!values.length) return null;
    const low = Math.min(...values);
    const high = Math.max(...values);
    const margin = Math.max(1, (high - low) * 0.1);
    return { y_min: Math.floor(low - margin), y_max: Math.ceil(high + margin) };
  }

  /** The typed equation against the card's: the same curve, or through the same points when only points are shown. */
  function gradeMatch(data, typed) {
    let mine;
    try {
      mine = compile(typed);
    } catch (err) {
      return { right: false, note: err.message };
    }
    const view = windowOf(data);
    const close = (a, b) => Math.abs(a - b) <= (view.yMax - view.yMin) * 0.002;
    if (data.show === 'points') {
      const points = marks(data);
      const hit = points.filter(([x, y]) => close(mine(x), y)).length;
      return { right: hit === points.length, note: hit === points.length ? '' : `Your line passes through ${hit} of ${points.length} points.` };
    }
    const want = compile(data.expression);
    let off = 0;
    for (let k = 0; k < 200; k += 1) {
      const x = view.xMin + ((view.xMax - view.xMin) * (k + 0.5)) / 200;
      const a = want(x);
      const b = mine(x);
      if (Number.isFinite(a) !== Number.isFinite(b) || (Number.isFinite(a) && !close(a, b) && Math.abs(a - b) > Math.abs(a) * 1e-6)) off += 1;
    }
    return { right: off === 0, note: off === 0 ? '' : 'Your line is not the same curve.' };
  }

  root.GraphLogic = { compile, windowOf, gradeSketch, marks, fitY, gradeMatch };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.GraphLogic;
})(typeof window !== 'undefined' ? window : globalThis);
