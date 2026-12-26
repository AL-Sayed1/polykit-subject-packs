// Circuit Bench: two Study Hub question types, wiring logic gates (below) and building state machines (machine.js).
PolyKitAddons.register('circuit-bench', async (api) => {
  'use strict';
  const Kit = window.CircuitBenchKit;
  const Circuit = window.CircuitLogic;
  const { esc } = Kit;
  const W = 640;
  const H = 340;
  const attempt = (fn) => {
    try {
      fn();
      return '';
    } catch (err) {
      return err.message;
    }
  };
  const describe = (data) => Object.entries(data.outputs).map(([name, e]) => `${name} = ${e}`).join('; ');

  function truthTable(data) {
    const card = Circuit.read(data);
    const head = [...card.inputs, ...card.outputs].map((n) => `<th>${esc(n)}</th>`).join('');
    const body = Circuit.rows(card.inputs).map((row) => `<tr>${card.inputs.map((n) => `<td>${+row[n]}</td>`).join('')}${card.outputs.map((o) => `<td><strong>${+card.wanted[o](row)}</strong></td>`).join('')}</tr>`).join('');
    return `<table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
  }

  function drawBench(board, { data, answer, readOnly, onChange }) {
    const card = Circuit.read(data);
    let gates = (answer?.gates || []).map((g) => ({ ...g }));
    let wires = (answer?.wires || []).map((w) => ({ ...w }));
    let picked = '';
    let erasing = false;
    const rowY = (i, n) => (H * (i + 1)) / (n + 1);
    // Room for the longest name on each side.
    const room = (names) => 34 + 8.5 * Math.min(14, Math.max(...names.map((n) => n.length)));
    const inX = Math.max(64, room(card.inputs));
    const outX = W - Math.max(60, room(card.outputs));
    const place = (node) => {
      const input = card.inputs.indexOf(node);
      if (input >= 0) return { x: inX - 14, y: rowY(input, card.inputs.length) };
      return gates.find((g) => g.id === node);
    };
    const pinAt = (to, pin) => {
      if (to.startsWith('out:')) return { x: outX, y: rowY(card.outputs.indexOf(to.slice(4)), card.outputs.length) };
      const g = gates.find((x) => x.id === to);
      return { x: g.x - 36, y: Circuit.GATES[g.type].pins === 1 ? g.y : g.y + (pin ? 11 : -11) };
    };
    const svg = () => {
      const dot = (p, attrs, cls) => `<circle cx="${p.x}" cy="${p.y}" r="7" class="circuit-bench-pin ${cls}" ${attrs} />`;
      const wired = wires.map((w, k) => {
        const a = place(w.from);
        const from = { x: a.x + (card.inputs.includes(w.from) ? 14 : 36), y: a.y };
        const to = pinAt(w.to, w.pin);
        return `<path d="M${from.x} ${from.y} C${from.x + 50} ${from.y} ${to.x - 50} ${to.y} ${to.x} ${to.y}" class="circuit-bench-wire" data-wire="${k}" />`;
      }).join('');
      const ins = card.inputs.map((n, i) => {
        const y = rowY(i, card.inputs.length);
        return `<text x="18" y="${y + 5}" font-size="14">${esc(n)}</text>${dot({ x: inX, y }, `data-from="${esc(n)}"`, picked === n ? 'is-picked' : '')}`;
      }).join('');
      const outs = card.outputs.map((n, i) => {
        const y = rowY(i, card.outputs.length);
        return `${dot({ x: outX, y }, `data-to="out:${esc(n)}" data-pin="0"`, '')}<text x="${outX + 18}" y="${y + 5}" font-size="14">${esc(n.length > 14 ? `${n.slice(0, 13)}…` : n)}</text>`;
      }).join('');
      const bodies = gates.map((g) => `<g data-gate="${g.id}"><rect x="${g.x - 30}" y="${g.y - 22}" width="60" height="44" rx="8" class="circuit-bench-gate" /><text x="${g.x}" y="${g.y + 4}" text-anchor="middle" font-size="12">${g.type}</text></g>
        ${Array.from({ length: Circuit.GATES[g.type].pins }, (_, pin) => dot(pinAt(g.id, pin), `data-to="${g.id}" data-pin="${pin}"`, '')).join('')}
        ${dot({ x: g.x + 36, y: g.y }, `data-from="${g.id}"`, picked === g.id ? 'is-picked' : '')}`).join('');
      return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Logic circuit">${wired}${ins}${outs}${bodies}</svg>`;
    };

    const tools = readOnly ? '' : `<div class="circuit-bench-tools">${card.allowed.map((t) => `<button type="button" class="btn btn-sm" data-add="${t}">+ ${t}</button>`).join('')}
      <button type="button" class="btn btn-sm" data-erase aria-pressed="false">Erase</button><button type="button" class="btn btn-ghost btn-sm" data-clear>Clear</button></div>
      <p class="circuit-bench-hint">Add gates and drag them into place. Click a dot on the right of an input or gate, then the dot it should feed. Click a wire to remove it.${card.maxGates ? ` Use at most ${card.maxGates} gates.` : ''}</p>`;
    board.innerHTML = `${truthTable(data)}${tools}<div class="circuit-bench-canvas"></div>`;
    const canvas = board.querySelector('.circuit-bench-canvas');
    const redraw = () => {
      canvas.innerHTML = svg();
      board.querySelector('[data-erase]')?.setAttribute('aria-pressed', String(erasing));
    };
    redraw();
    if (readOnly) return;
    const changed = () => {
      redraw();
      onChange({ gates, wires });
    };

    board.querySelector('.circuit-bench-tools').addEventListener('click', (e) => {
      const btn = e.target.closest('button');
      if (!btn) return;
      if (btn.dataset.add) {
        if (gates.length >= 16) return;
        // An input can be called anything a word can, so a gate's id starts with a mark no input can have.
        const id = `#${Math.max(0, ...gates.map((g) => Number(g.id.slice(1)))) + 1}`;
        // The first free place, three to a row, far enough apart that no two gates’ dots touch.
        const slots = Array.from({ length: 16 }, (_, n) => ({ x: 200 + (n % 3) * 130 + Math.floor(n / 9) * 24, y: 70 + (Math.floor(n / 3) % 3) * 100 + Math.floor(n / 9) * 24 }));
        const free = slots.find((s) => !gates.some((g) => Math.abs(g.x - s.x) < 20 && Math.abs(g.y - s.y) < 20)) || slots[gates.length];
        gates.push({ id, type: btn.dataset.add, ...free });
        erasing = false;
        changed();
      } else if (btn.hasAttribute('data-erase')) {
        erasing = !erasing;
        redraw();
      } else {
        gates = [];
        wires = [];
        picked = '';
        changed();
      }
    });

    let drag = '';
    let moved = false;
    canvas.addEventListener('pointerdown', (e) => {
      drag = e.target.closest('[data-gate]')?.dataset.gate || '';
      moved = false;
    });
    canvas.addEventListener('pointermove', (e) => {
      const gate = drag && gates.find((g) => g.id === drag);
      if (!gate) return;
      const at = Kit.svgPoint(e, canvas.querySelector('svg'));
      if (!moved && Math.hypot(at.x - gate.x, at.y - gate.y) < 6) return;
      moved = true;
      gate.x = Math.round(Math.min(W - 110, Math.max(120, at.x)));
      gate.y = Math.round(Math.min(H - 26, Math.max(26, at.y)));
      redraw();
    });
    for (const type of ['pointerup', 'pointerleave', 'pointercancel']) {
      canvas.addEventListener(type, () => {
        if (drag && moved) onChange({ gates, wires });
        drag = '';
      });
    }
    canvas.addEventListener('click', (e) => {
      const from = e.target.closest('[data-from]');
      const to = e.target.closest('[data-to]');
      const wire = e.target.closest('[data-wire]');
      const gate = e.target.closest('[data-gate]');
      if (from) {
        picked = picked === from.dataset.from ? '' : from.dataset.from;
        redraw();
      } else if (to && picked) {
        const target = to.dataset.to;
        const pin = Number(to.dataset.pin);
        if (target !== picked) {
          wires = wires.filter((w) => !(w.to === target && w.pin === pin));
          wires.push({ from: picked, to: target, pin });
          picked = '';
          changed();
        }
      } else if (wire) {
        wires.splice(Number(wire.dataset.wire), 1);
        changed();
      } else if (gate && erasing) {
        const id = gate.dataset.gate;
        gates = gates.filter((g) => g.id !== id);
        wires = wires.filter((w) => w.from !== id && w.to !== id);
        picked = '';
        changed();
      }
    });
  }

  api.study.registerQuestionType({ name: 'logic', label: 'Build a logic circuit', ...Kit.type({
    name: 'logic',
    label: 'Build a logic circuit',
    problem: (data) => attempt(() => Circuit.read(data)),
    draw: drawBench,
    answered: (a) => Array.isArray(a.wires) && a.wires.length > 0,
    check(data, answer) {
      const res = Circuit.grade(data, answer);
      return { ...res, userText: `A circuit with ${answer.gates.length} ${answer.gates.length === 1 ? 'gate' : 'gates'}`, correctText: describe(data) };
    },
    solution: (data) => `<div>${esc(describe(data))}</div>`,
    print(data) {
      const card = Circuit.read(data);
      const table = [[...card.inputs, ...card.outputs], ...Circuit.rows(card.inputs).map((row) => [...card.inputs.map((n) => String(+row[n])), ...card.outputs.map((o) => String(+card.wanted[o](row)))])];
      return {
        blocks: [
          { kind: 'rows', rows: table },
          { kind: 'note', text: `Draw a circuit for this table using ${card.allowed.join(', ')}${card.maxGates ? `, at most ${card.maxGates} gates` : ''}.` },
          Kit.space(),
        ],
        answer: [{ kind: 'text', text: describe(data) }],
      };
    },
    editor: {
      initial: () => ({ inputs: ['A', 'B'], outputs: {} }),
      preview: (data) => truthTable(data),
      draw(host, draft) {
        if (!draft.rows) {
          draft.inputsText = (draft.inputs || []).join(', ');
          draft.rows = Object.entries(draft.outputs || {}).map(([name, expression]) => ({ name, expression }));
          if (!draft.rows.length) draft.rows.push({ name: 'Q', expression: '' });
          draft.gates = draft.allowed?.length ? [...draft.allowed] : Object.keys(Circuit.GATES);
        }
        Kit.field(host, draft, 'inputsText', 'Inputs', { placeholder: 'A, B', hint: 'Up to 4 short names, separated by commas.' });
        Kit.rows(host, draft.rows, {
          label: 'Outputs',
          hint: 'What each output should be, using AND, OR, NOT, XOR, NAND, NOR, XNOR and brackets.',
          add: 'Add output',
          blank: () => ({ name: '', expression: '' }),
          columns: [{ key: 'name', label: 'Output name', placeholder: 'Sum' }, { key: 'expression', label: 'Expression', placeholder: 'A XOR B' }],
        });
        const gates = host.ownerDocument.createElement('div');
        gates.className = 'circuit-bench-field';
        gates.innerHTML = `<span class="field-label">Gates the student may use</span><div class="circuit-bench-tools">${Object.keys(Circuit.GATES).map((g) => `<button type="button" class="btn btn-sm" data-gate-choice="${g}" aria-pressed="${draft.gates.includes(g)}">${g}</button>`).join('')}</div>`;
        gates.addEventListener('click', (e) => {
          const button = e.target.closest('[data-gate-choice]');
          if (!button) return;
          const gate = button.dataset.gateChoice;
          draft.gates = draft.gates.includes(gate) ? draft.gates.filter((g) => g !== gate) : [...draft.gates, gate];
          button.setAttribute('aria-pressed', String(draft.gates.includes(gate)));
        });
        host.appendChild(gates);
        Kit.field(host, draft, 'max_gates', 'Most gates allowed (optional)', { type: 'number' });
      },
      collect(draft) {
        const data = {
          inputs: String(draft.inputsText || '').split(/[\s,]+/).filter(Boolean),
          outputs: Object.fromEntries((draft.rows || []).filter((r) => String(r.name || '').trim()).map((r) => [r.name.trim(), String(r.expression || '').trim()])),
        };
        if (!draft.gates?.length) return { error: 'Allow at least one gate.' };
        if (draft.gates.length < Object.keys(Circuit.GATES).length) data.allowed = draft.gates;
        if (draft.max_gates > 0) data.max_gates = draft.max_gates;
        const error = attempt(() => Circuit.read(data));
        return error ? { error } : { data, answerText: describe(data) };
      },
    },
  }) });

  window.CircuitBenchMachine(api);

  api.help.addPages([
    {
      "id": "circuit-bench-help",
      "title": "Circuit Bench",
      "summary": "Build logic circuits and state machines in the Study Hub.",
      "icon": "cpu",
      "sections": [
        {
          "id": "build",
          "title": "Building a circuit",
          "blocks": [
            [
              "p",
              "Add gates and drag them where you like. Click the dot on the right of an input or gate, then the dot it should feed."
            ],
            [
              "p",
              "Click a wire to remove it. Turn on Erase and click a gate to remove the gate."
            ],
            [
              "p",
              "Your circuit is tried on every row of the truth table, so any circuit that behaves correctly passes."
            ]
          ]
        },
        {
          "id": "machine",
          "title": "State machines",
          "blocks": [
            [
              "p",
              "Add states; the first is the start. Pick a symbol, click the state the arrow leaves, then the one it goes to. Use Accepting to mark the states that accept."
            ],
            [
              "p",
              "Your machine is tried on every string up to 8 symbols long, so any machine that behaves correctly passes. A missing arrow rejects."
            ]
          ]
        },
        {
          "id": "cards",
          "title": "Making cards",
          "blocks": [
            [
              "p",
              "In a Study Hub deck, add a card and choose one of the Circuit Bench types. List the inputs, then each output as an expression, for example Sum = A XOR B; Carry = A AND B. You can limit the gates."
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
