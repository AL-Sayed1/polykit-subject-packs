// Graph Sketch: two Study Hub question types, sketching a function and shifting supply or demand.
PolyKitAddons.register('graph-sketch', async (api) => {
  'use strict';
  const Kit = window.GraphSketchKit;
  const Graph = window.GraphLogic;
  const { esc } = Kit;
  const W = 600;
  const H = 400;
  const attempt = (fn) => {
    try {
      fn();
      return '';
    } catch (err) {
      return err.message;
    }
  };
  const niceStep = (span) => {
    const raw = span / 10;
    const unit = 10 ** Math.floor(Math.log10(raw));
    return [1, 2, 5, 10].map((m) => m * unit).find((s) => s >= raw);
  };

  // ---------------------------------------------------------------- sketch a function
  function plane(view) {
    const px = (x) => ((x - view.xMin) / (view.xMax - view.xMin)) * W;
    const py = (y) => H - ((y - view.yMin) / (view.yMax - view.yMin)) * H;
    const lines = [];
    for (const axis of ['x', 'y']) {
      const [lo, hi] = axis === 'x' ? [view.xMin, view.xMax] : [view.yMin, view.yMax];
      const step = niceStep(hi - lo);
      for (let v = Math.ceil(lo / step) * step; v <= hi + step / 1000; v += step) {
        const n = +v.toFixed(6);
        const cls = Math.abs(n) < 1e-9 ? 'graph-sketch-axis' : 'graph-sketch-grid';
        const zeroY = Math.min(H - 4, Math.max(12, py(0)));
        const zeroX = Math.min(W - 24, Math.max(4, px(0)));
        lines.push(axis === 'x'
          ? `<line x1="${px(n)}" y1="0" x2="${px(n)}" y2="${H}" class="${cls}" />${n ? `<text x="${px(n)}" y="${zeroY + 12}" font-size="10" text-anchor="middle">${n}</text>` : ''}`
          : `<line x1="0" y1="${py(n)}" x2="${W}" y2="${py(n)}" class="${cls}" />${n ? `<text x="${zeroX + 4}" y="${py(n) - 3}" font-size="10">${n}</text>` : ''}`);
      }
    }
    return { px, py, grid: lines.join('') };
  }

  const pathOf = (stroke, p) => stroke.map(([x, y], i) => `${i ? 'L' : 'M'}${p.px(x).toFixed(1)} ${p.py(y).toFixed(1)}`).join('');

  function truePath(data) {
    const f = Graph.compile(data.expression);
    const view = Graph.windowOf(data);
    const p = plane(view);
    const span = view.yMax - view.yMin;
    let d = '';
    let pen = false;
    let last = 0;
    for (let k = 0; k <= 300; k += 1) {
      const x = view.xMin + ((view.xMax - view.xMin) * k) / 300;
      const y = f(x);
      const show = Number.isFinite(y) && y > view.yMin - span && y < view.yMax + span && !(pen && Math.abs(y - last) > span);
      if (show) d += `${pen ? 'L' : 'M'}${p.px(x).toFixed(1)} ${p.py(y).toFixed(1)}`;
      pen = show;
      last = y;
    }
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="The correct graph">${p.grid}<path d="${d}" class="graph-sketch-truth" /></svg>`;
  }

  function drawSketch(board, { data, answer, readOnly, onChange }) {
    const view = Graph.windowOf(data);
    const p = plane(view);
    let strokes = (answer?.strokes || []).map((s) => s.map((pt) => [...pt]));
    let current = null;
    board.innerHTML = `${readOnly ? '' : '<div class="graph-sketch-tools"><button type="button" class="btn btn-sm" data-undo>Undo</button><button type="button" class="btn btn-ghost btn-sm" data-clear>Clear</button></div><p class="graph-sketch-hint">Draw the curve with your mouse, finger or pen.</p>'}<div class="graph-sketch-canvas"></div>`;
    const canvas = board.querySelector('.graph-sketch-canvas');
    const redraw = () => {
      const all = current ? [...strokes, current] : strokes;
      canvas.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Your graph">${p.grid}${all.map((s) => `<path d="${pathOf(s, p)}" class="graph-sketch-line" />`).join('')}</svg>`;
    };
    redraw();
    if (readOnly) return;
    const point = (e) => {
      const at = Kit.svgPoint(e, canvas.querySelector('svg'));
      return [+(view.xMin + (at.x / W) * (view.xMax - view.xMin)).toFixed(3), +(view.yMax - (at.y / H) * (view.yMax - view.yMin)).toFixed(3)];
    };
    const end = () => {
      if (!current) return;
      if (current.length > 1) strokes.push(current);
      current = null;
      redraw();
      onChange({ strokes });
    };
    canvas.addEventListener('pointerdown', (e) => {
      current = [point(e)];
      canvas.setPointerCapture?.(e.pointerId);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!current) return;
      current.push(point(e));
      redraw();
    });
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
    board.querySelector('[data-undo]').addEventListener('click', () => {
      strokes.pop();
      redraw();
      onChange({ strokes });
    });
    board.querySelector('[data-clear]').addEventListener('click', () => {
      strokes = [];
      redraw();
      onChange({ strokes });
    });
  }

  api.study.registerQuestionType({ name: 'function', label: 'Sketch a graph', ...Kit.type({
    name: 'function',
    label: 'Sketch a graph',
    problem: (data) => attempt(() => {
      Graph.compile(data.expression);
      Graph.windowOf(data);
    }),
    draw: drawSketch,
    answered: (answer) => Array.isArray(answer.strokes) && answer.strokes.length > 0,
    check(data, answer) {
      const res = Graph.gradeSketch(data, answer.strokes);
      return { ...res, userText: res.right ? 'A matching sketch' : 'A sketch that does not match', correctText: `y = ${data.expression}` };
    },
    solution: (data) => `<div>y = ${esc(data.expression)}</div>${truePath(data)}`,
    editor: {
      initial: () => ({ expression: '', x_min: -5, x_max: 5, y_min: -5, y_max: 5 }),
      draw(host, draft) {
        Kit.field(host, draft, 'expression', 'Function of x', { placeholder: 'x^2 - 4' });
        for (const [key, label] of [['x_min', 'x from'], ['x_max', 'x to'], ['y_min', 'y from'], ['y_max', 'y to']]) Kit.field(host, draft, key, label, { type: 'number' });
      },
      collect(draft) {
        const data = { expression: String(draft.expression || '').trim() };
        for (const key of ['x_min', 'x_max', 'y_min', 'y_max']) if (Number.isFinite(draft[key])) data[key] = draft[key];
        const error = attempt(() => {
          Graph.compile(data.expression);
          Graph.windowOf(data);
        });
        return error ? { error } : { data, answerText: `y = ${data.expression}` };
      },
    },
  }) });

  // ---------------------------------------------------------------- shift supply or demand
  const market = (curve, direction) => {
    const move = direction === 'right' ? 90 : direction === 'left' ? -90 : 0;
    const line = (name, x1, y1, x2, y2) => {
      const base = `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="graph-sketch-${name}" /><text x="${x2 + 6}" y="${y2}" font-size="12">${name === 'demand' ? 'D' : 'S'}</text>`;
      if (curve !== name || !move) return base;
      return `${base}<line x1="${x1 + move}" y1="${y1}" x2="${x2 + move}" y2="${y2}" class="graph-sketch-${name} graph-sketch-moved" /><text x="${x2 + move + 6}" y="${y2}" font-size="12">${name === 'demand' ? 'D′' : 'S′'}</text>`;
    };
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Supply and demand">
      <line x1="60" y1="20" x2="60" y2="360" class="graph-sketch-axis" /><line x1="60" y1="360" x2="580" y2="360" class="graph-sketch-axis" />
      <text x="14" y="30" font-size="12">Price</text><text x="520" y="385" font-size="12">Quantity</text>
      ${line('demand', 150, 60, 460, 320)}${line('supply', 150, 320, 460, 60)}</svg>`;
  };

  function drawShift(board, { answer, readOnly, onChange }) {
    const state = { ...(answer || {}) };
    const row = (label, key, options) => `<div class="graph-sketch-tools"><span>${label}</span>${options.map(([v, t]) => `<button type="button" class="btn btn-sm" data-key="${key}" data-value="${v}" ${readOnly ? 'disabled' : ''}>${t}</button>`).join('')}</div>`;
    board.innerHTML = `${row('Which curve moves?', 'curve', [['demand', 'Demand'], ['supply', 'Supply']])}${row('Which way?', 'direction', [['left', 'Left'], ['right', 'Right']])}
      <div class="graph-sketch-canvas"></div>${row('Price goes', 'price', [['up', 'Up'], ['down', 'Down']])}${row('Quantity goes', 'quantity', [['up', 'Up'], ['down', 'Down']])}`;
    const redraw = () => {
      board.querySelector('.graph-sketch-canvas').innerHTML = market(state.curve, state.direction);
      board.querySelectorAll('[data-key]').forEach((b) => b.setAttribute('aria-pressed', String(state[b.dataset.key] === b.dataset.value)));
    };
    redraw();
    board.querySelectorAll('[data-key]').forEach((b) => b.addEventListener('click', () => {
      state[b.dataset.key] = b.dataset.value;
      redraw();
      onChange({ ...state });
    }));
  }

  const sentence = (a) => `${a.curve} shifts ${a.direction}; price ${a.price}, quantity ${a.quantity}`;
  const fullAnswer = (data) => ({ curve: data.curve, direction: data.direction, ...Graph.outcome(data.curve, data.direction) });

  api.study.registerQuestionType({ name: 'shift', label: 'Shift supply or demand', ...Kit.type({
    name: 'shift',
    label: 'Shift supply or demand',
    problem: (data) => (['demand', 'supply'].includes(data.curve) && Graph.SHIFTS.includes(data.direction) ? '' : 'It needs a curve (demand or supply) and a direction (left or right).'),
    draw: drawShift,
    answered: (a) => Boolean(a.curve && a.direction && a.price && a.quantity),
    check: (data, answer) => ({ ...Graph.gradeShift(data, answer), userText: sentence(answer), correctText: sentence(fullAnswer(data)) }),
    solution: (data) => `<div>${esc(sentence(fullAnswer(data)))}</div>${market(data.curve, data.direction)}`,
    editor: {
      initial: () => ({ curve: 'demand', direction: 'right' }),
      draw(host, draft) {
        Kit.field(host, draft, 'curve', 'Curve that moves', { options: [['demand', 'Demand'], ['supply', 'Supply']] });
        Kit.field(host, draft, 'direction', 'Direction', { options: [['right', 'Right (more)'], ['left', 'Left (less)']] });
      },
      collect: (draft) => ({ data: { curve: draft.curve, direction: draft.direction }, answerText: sentence(fullAnswer(draft)) }),
    },
  }) });

  api.help.addPages([{
    "id": "graph-sketch-help",
    "title": "Graph Sketch",
    "summary": "Sketch functions and shift supply and demand in the Study Hub.",
    "icon": "activity",
    "sections": [
      {
        "id": "function",
        "title": "Sketching a function",
        "blocks": [
          [
            "p",
            "Draw the curve across the whole grid with a mouse, finger or pen. Use Undo to remove your last line."
          ],
          [
            "p",
            "It does not need to be neat. It has to stay close to the curve and pass through the points where the curve crosses the axes."
          ]
        ]
      },
      {
        "id": "shift",
        "title": "Supply and demand",
        "blocks": [
          [
            "p",
            "Pick the curve that moves and which way, then say what happens to price and to quantity."
          ]
        ]
      },
      {
        "id": "cards",
        "title": "Making cards",
        "blocks": [
          [
            "p",
            "In a Study Hub deck, add a card and choose one of the Graph Sketch types. For a graph, type the function (for example x^2 - 4) and choose a window that shows its shape."
          ],
          [
            "p",
            "You can also ask an AI assistant connected to PolyKit to write these cards for you."
          ]
        ]
      }
    ]
  }]);
});
