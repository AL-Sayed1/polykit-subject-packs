// Graph Sketch: three Study Hub question types: sketch a function, match a curve, and draw a force diagram (forces.js).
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
  // The colours a graph has on paper.
  const PAPER = '.graph-sketch-grid{stroke:#ddd;fill:none}.graph-sketch-axis{stroke:#555;stroke-width:1.5}.graph-sketch-line,.graph-sketch-truth{fill:none;stroke:#1a56db;stroke-width:3}.graph-sketch-truth{stroke:#15803d}.graph-sketch-truth-head{fill:#15803d}.graph-sketch-body{fill:#eee;stroke:#111;stroke-width:2}.graph-sketch-ground{stroke:#555;stroke-width:3}.graph-sketch-target{fill:none;stroke:#444;stroke-width:4;stroke-dasharray:10 7}.graph-sketch-mark{fill:#111}';
  const sheet = (inner) => Kit.drawing(`<svg viewBox="0 0 ${W} ${H}">${inner}</svg>`, PAPER);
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
        // No number where the frame would cut it.
        const label = n !== 0 && (axis === 'x' ? px(n) > 12 && px(n) < W - 12 : py(n) > 14 && py(n) < H - 2);
        lines.push(axis === 'x'
          ? `<line x1="${px(n)}" y1="0" x2="${px(n)}" y2="${H}" class="${cls}" />${label ? `<text x="${px(n)}" y="${zeroY + 12}" font-size="10" text-anchor="middle">${n}</text>` : ''}`
          : `<line x1="0" y1="${py(n)}" x2="${W}" y2="${py(n)}" class="${cls}" />${label ? `<text x="${zeroX + 4}" y="${py(n) - 3}" font-size="10">${n}</text>` : ''}`);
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

  /** Only the curve of truePath, to lay over a grid that is already drawn. */
  const curve = (data, expression, cls) => {
    const svg = truePath({ ...data, expression });
    return svg.slice(svg.indexOf('<path'), svg.lastIndexOf('</svg>')).replace('graph-sketch-truth', cls);
  };

  const graphData = (draft) => {
    const data = { expression: String(draft.expression || '').trim() };
    for (const key of ['x_min', 'x_max', 'y_min', 'y_max']) if (Number.isFinite(draft[key])) data[key] = draft[key];
    return data;
  };
  const graphProblem = (data) => (data.expression ? attempt(() => {
    Graph.compile(data.expression);
    Graph.windowOf(data);
  }) : 'Type the function.');

  /** The edges of the grid, two to a row, and a button that fits the height to the curve. */
  function windowFields(host, draft) {
    const inputs = {};
    for (const [a, b] of [['x_min', 'x_max'], ['y_min', 'y_max']]) {
      const row = Kit.grid(host);
      for (const key of [a, b]) inputs[key] = Kit.field(row, draft, key, `${key[0]} ${key.endsWith('min') ? 'from' : 'to'}`, { type: 'number' });
    }
    const fit = host.ownerDocument.createElement('button');
    fit.type = 'button';
    fit.className = 'btn btn-sm graph-sketch-fit';
    fit.textContent = 'Fit the y axis to the curve';
    fit.addEventListener('click', () => {
      const range = Graph.fitY(graphData(draft));
      if (!range) return;
      for (const key of ['y_min', 'y_max']) {
        draft[key] = range[key];
        inputs[key].value = range[key];
      }
    });
    host.appendChild(fit);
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
      canvas.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Your graph">${p.grid}${readOnly ? curve(data, data.expression, 'graph-sketch-truth') : ''}${all.map((s) => `<path d="${pathOf(s, p)}" class="graph-sketch-line" />`).join('')}</svg>`;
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
      if (e.button > 0) return;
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
    // The answered board already has the right curve over the sketch.
    solution: (data) => `<div>y = ${esc(data.expression)}, in green</div>`,
    print: (data) => ({
      blocks: [sheet(plane(Graph.windowOf(data)).grid)],
      answer: [{ kind: 'text', text: `y = ${data.expression}` }, Kit.drawing(truePath(data), PAPER)],
    }),
    editor: {
      initial: () => ({ expression: '', x_min: -5, x_max: 5, y_min: -5, y_max: 5 }),
      preview: (data) => `<div>y = ${esc(data.expression)}</div>${truePath(data)}`,
      draw(host, draft) {
        Kit.field(host, draft, 'expression', 'Function of x', { placeholder: 'x^2 - 4', hint: 'Use + - * / ^, brackets, sqrt, sin, cos, ln, exp and pi.' });
        windowFields(host, draft);
      },
      collect(draft) {
        const data = graphData(draft);
        const error = graphProblem(data);
        return error ? { error } : { data, answerText: `y = ${data.expression}` };
      },
    },
  }) });


  // ---------------------------------------------------------------- match the curve
  const marksOf = (data) => Graph.marks(data);
  const dotsOn = (p, marks) => marks.map(([x, y]) => `<circle cx="${p.px(x)}" cy="${p.py(y)}" r="5" class="graph-sketch-mark" />`).join('');

  function drawMatch(board, { data, answer, readOnly, onChange }) {
    const p = plane(Graph.windowOf(data));
    const points = data.show === 'points';
    const live = data.plot !== 'after';
    board.innerHTML = `<p class="graph-sketch-hint">Type an equation whose graph ${points ? 'passes through every point' : 'covers the dashed curve'}.${live ? ' Your line is drawn as you type.' : ''}</p>
      <label class="graph-sketch-equation"><span>y =</span><input class="input" type="text" autocomplete="off" spellcheck="false" placeholder="(x - 2)^2 + 1" ${readOnly ? 'disabled' : ''} aria-label="Your equation" /></label>
      <p class="graph-sketch-hint graph-sketch-typo"></p><div class="graph-sketch-canvas graph-sketch-plot"></div>`;
    const input = board.querySelector('input');
    const typo = board.querySelector('.graph-sketch-typo');
    const canvas = board.querySelector('.graph-sketch-canvas');
    input.value = answer?.typed || '';
    const redraw = () => {
      let mine = '';
      typo.textContent = '';
      // With "plot after checking", the line appears only once the answer is locked.
      if (input.value.trim() && (live || readOnly)) {
        try {
          mine = curve(data, input.value, 'graph-sketch-line');
        } catch (err) {
          typo.textContent = err.message;
        }
      }
      const target = points ? dotsOn(p, marksOf(data)) : curve(data, data.expression, 'graph-sketch-target');
      canvas.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Graph to match">${p.grid}${target}${mine}</svg>`;
    };
    redraw();
    if (readOnly) return;
    input.addEventListener('input', () => {
      redraw();
      onChange({ typed: input.value });
    });
  }

  api.study.registerQuestionType({ name: 'match', label: 'Match the curve', ...Kit.type({
    name: 'match',
    label: 'Match the curve',
    problem: (data) => graphProblem(data),
    draw: drawMatch,
    answered: (a) => Boolean(String(a.typed || '').trim()),
    check: (data, a) => ({ ...Graph.gradeMatch(data, a.typed), userText: `y = ${a.typed}`, correctText: `y = ${data.expression}` }),
    solution: (data) => `<div>y = ${esc(data.expression)}</div>${truePath(data)}`,
    print(data) {
      const p = plane(Graph.windowOf(data));
      const points = data.show === 'points';
      return {
        blocks: [
          { kind: 'note', text: `Write an equation whose graph ${points ? 'passes through every point' : 'covers the dashed curve'}.` },
          sheet(p.grid + (points ? dotsOn(p, marksOf(data)) : curve(data, data.expression, 'graph-sketch-target'))),
          { kind: 'text', text: 'y = ______________________________' },
        ],
        answer: [{ kind: 'text', text: `y = ${data.expression}` }, Kit.drawing(truePath(data), PAPER)],
      };
    },
    editor: {
      initial: () => ({ expression: '', x_min: -5, x_max: 5, y_min: -5, y_max: 5, show: 'curve', plot: 'live' }),
      preview: (data) => {
        const p = plane(Graph.windowOf(data));
        const target = data.show === 'points' ? dotsOn(p, marksOf(data)) : curve(data, data.expression, 'graph-sketch-target');
        return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="What the student sees">${p.grid}${target}</svg>`;
      },
      draw(host, draft) {
        Kit.field(host, draft, 'expression', 'Equation to match: y =', { placeholder: '(x - 2)^2 + 1', hint: 'Any equivalent equation is accepted.' });
        const row = Kit.grid(host);
        Kit.field(row, draft, 'show', 'The student sees', { options: [['curve', 'The curve'], ['points', 'Points on it']] });
        Kit.field(row, draft, 'plot', 'Their line is drawn', { options: [['live', 'As they type'], ['after', 'After checking']] });
        windowFields(host, draft);
      },
      collect(draft) {
        const data = { ...graphData(draft), show: draft.show, plot: draft.plot };
        const error = graphProblem(data) || (data.show === 'points' && marksOf(data).length < 3 ? 'Too little of the curve is inside the grid to mark points.' : '');
        return error ? { error } : { data, answerText: `y = ${data.expression}` };
      },
    },
  }) });

  window.GraphSketchForces(api, PAPER);

  api.help.addPages([
    {
      "id": "graph-sketch-help",
      "title": "Graph Sketch",
      "summary": "Sketch functions, match curves and draw force diagrams in the Study Hub.",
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
          "id": "match",
          "title": "Match the curve",
          "blocks": [
            [
              "p",
              "Type an equation in x until its graph covers the dashed curve, or passes through every point. Any equivalent equation is accepted."
            ],
            [
              "p",
              "Write powers with ^, for example (x - 2)^2 + 1. Some cards draw your line only after you check."
            ]
          ]
        },
        {
          "id": "forces",
          "title": "Force diagrams",
          "blocks": [
            [
              "p",
              "Pick a force, then click where its arrow should end. Longer arrows mean bigger forces. Draw only the forces that act."
            ],
            [
              "p",
              "Directions have to be within about 10 degrees, and the lengths in roughly the right proportion."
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
    }
  ]);
});
