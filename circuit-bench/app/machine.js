// State machine: add states, then draw a move for each symbol. Called from app.js.
window.CircuitBenchMachine = function registerMachine(api) {
  'use strict';
  const Kit = window.CircuitBenchKit;
  const Logic = window.MachineLogic;
  const { esc } = Kit;
  const W = 640;
  const H = 360;
  const R = 24;
  const PAPER = '.circuit-bench-wire{fill:none;stroke:#111;stroke-width:2}.circuit-bench-head{fill:#111}.circuit-bench-hit{fill:none;stroke:none}.circuit-bench-state{fill:#fff;stroke:#111;stroke-width:2}.circuit-bench-accept{fill:none;stroke:#111;stroke-width:1.5}';
  // The first three make a triangle, so the arrows between them stay clear of each other.
  const SLOTS = [[140, 250], [320, 100], [500, 250], [320, 290], [140, 100], [500, 100], [320, 195], [580, 180]];
  const attempt = (fn) => {
    try {
      fn();
      return '';
    } catch (err) {
      return err.message;
    }
  };

  function picture(machine, picked) {
    const at = (id) => machine.states.find((s) => s.id === id);
    const groups = new Map();
    for (const m of machine.moves) {
      const key = `${m.from} ${m.to}`;
      groups.set(key, [...(groups.get(key) || []), m.symbol]);
    }
    const arrows = [...groups].map(([key, symbols]) => {
      const [from, to] = key.split(' ');
      const p = at(from);
      const q = at(to);
      let d;
      let label;
      let tip;
      let dir;
      if (from === to) {
        d = `M${p.x - 12} ${p.y - 21} C${p.x - 40} ${p.y - 74} ${p.x + 40} ${p.y - 74} ${p.x + 12} ${p.y - 21}`;
        label = { x: p.x, y: p.y - 66 };
        tip = { x: p.x + 12, y: p.y - 21 };
        dir = { x: -0.47, y: 0.88 };
      } else {
        const len = Math.hypot(q.x - p.x, q.y - p.y) || 1;
        // Bowed to one side, so the two directions of a pair do not overlap.
        const bend = { x: (p.x + q.x) / 2 - ((q.y - p.y) / len) * 36, y: (p.y + q.y) / 2 + ((q.x - p.x) / len) * 36 };
        const toward = (a, b) => {
          const n = Math.hypot(b.x - a.x, b.y - a.y) || 1;
          return { x: (b.x - a.x) / n, y: (b.y - a.y) / n };
        };
        const out = toward(p, bend);
        dir = toward(bend, q);
        tip = { x: q.x - dir.x * R, y: q.y - dir.y * R };
        d = `M${p.x + out.x * R} ${p.y + out.y * R} Q${bend.x} ${bend.y} ${tip.x} ${tip.y}`;
        label = { x: (p.x + 2 * bend.x + q.x) / 4, y: (p.y + 2 * bend.y + q.y) / 4 };
      }
      const head = `M${tip.x} ${tip.y} L${tip.x - dir.x * 11 - dir.y * 6} ${tip.y - dir.y * 11 + dir.x * 6} L${tip.x - dir.x * 11 + dir.y * 6} ${tip.y - dir.y * 11 - dir.x * 6} Z`;
      return `<g data-move="${esc(key)}"><path d="${d}" class="circuit-bench-wire" /><path d="${head}" class="circuit-bench-head" /><text x="${label.x}" y="${label.y - 4}" text-anchor="middle" font-size="15">${esc(symbols.sort().join(', '))}</text><path d="${d}" class="circuit-bench-hit" /></g>`;
    }).join('');
    const states = machine.states.map((s, i) => `<g data-state="${s.id}"><circle cx="${s.x}" cy="${s.y}" r="${R}" class="circuit-bench-state${s.id === picked ? ' is-picked' : ''}" />${s.accept ? `<circle cx="${s.x}" cy="${s.y}" r="${R - 5}" class="circuit-bench-accept" />` : ''}<text x="${s.x}" y="${s.y + 5}" text-anchor="middle" font-size="13">q${i}</text>${i === 0 ? `<path d="M${s.x - 62} ${s.y} L${s.x - R - 4} ${s.y} m-9 -6 l9 6 l-9 6" class="circuit-bench-wire" />` : ''}</g>`).join('');
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="State machine">${arrows}${states}</svg>`;
  }

  function drawMachine(board, { data, answer, readOnly, onChange }) {
    const card = Logic.read(data);
    let machine = { states: (answer?.states || []).map((s) => ({ ...s })), moves: (answer?.moves || []).map((m) => ({ ...m })) };
    let tool = card.alphabet[0];
    let picked = '';
    const { yes, no } = Logic.examples(data);
    const button = (value, label) => `<button type="button" class="btn btn-sm" data-tool="${value}">${esc(label)}</button>`;
    board.innerHTML = `<p class="circuit-bench-hint">Accept, for example: ${esc(yes.join(', '))}. Reject, for example: ${esc(no.join(', '))}.</p>${readOnly ? '' : `<p class="circuit-bench-hint">The first state is the start. Pick a symbol, click the state it leaves, then the state it goes to (the same one for a loop).${card.maxStates ? ` Use at most ${card.maxStates} states.` : ''}</p><div class="circuit-bench-tools"><button type="button" class="btn btn-sm" data-add-state>+ State</button>${card.alphabet.map((c) => button(c, `Draw ${c}`)).join('')}${button('accept', 'Accepting')}${button('erase', 'Erase')}<button type="button" class="btn btn-ghost btn-sm" data-clear>Clear</button></div>`}<div class="circuit-bench-canvas"></div>`;
    const canvas = board.querySelector('.circuit-bench-canvas');
    const redraw = () => {
      canvas.innerHTML = picture(machine, picked);
      board.querySelectorAll('[data-tool]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tool === tool)));
      const add = board.querySelector('[data-add-state]');
      if (add) add.disabled = machine.states.length >= Math.min(SLOTS.length, card.maxStates || SLOTS.length);
    };
    redraw();
    if (readOnly) return;
    const changed = () => {
      redraw();
      onChange(machine);
    };
    board.querySelector('.circuit-bench-tools').addEventListener('click', (e) => {
      const btn = e.target.closest('button');
      if (!btn) return;
      if (btn.hasAttribute('data-add-state')) {
        const slot = SLOTS.find(([x, y]) => !machine.states.some((s) => s.x === x && s.y === y));
        if (!slot) return;
        const id = `s${Math.max(0, ...machine.states.map((s) => Number(s.id.slice(1)))) + 1}`;
        machine.states.push({ id, x: slot[0], y: slot[1], accept: false });
        changed();
      } else if (btn.dataset.tool) {
        tool = btn.dataset.tool;
        picked = '';
        redraw();
      } else {
        machine = { states: [], moves: [] };
        picked = '';
        changed();
      }
    });
    canvas.addEventListener('click', (e) => {
      const state = e.target.closest('[data-state]')?.dataset.state;
      const move = e.target.closest('[data-move]')?.dataset.move;
      if (tool === 'erase') {
        if (state) {
          machine.states = machine.states.filter((s) => s.id !== state);
          machine.moves = machine.moves.filter((m) => m.from !== state && m.to !== state);
          changed();
        } else if (move) {
          machine.moves = machine.moves.filter((m) => `${m.from} ${m.to}` !== move);
          changed();
        }
      } else if (!state) return;
      else if (tool === 'accept') {
        const found = machine.states.find((s) => s.id === state);
        found.accept = !found.accept;
        changed();
      } else if (!picked) {
        picked = state;
        redraw();
      } else {
        // One move per state and symbol: a new one replaces the old.
        machine.moves = [...machine.moves.filter((m) => !(m.from === picked && m.symbol === tool)), { from: picked, to: state, symbol: tool }];
        picked = '';
        changed();
      }
    });
  }

  /** One right machine, drawn, or '' when it is too large to draw. */
  const solved = (data) => {
    const machine = Logic.solve(data, SLOTS.length);
    return machine ? picture({ ...machine, states: machine.states.map((s, i) => ({ ...s, x: SLOTS[i][0], y: SLOTS[i][1] })) }, '') : '';
  };
  const describe = (data) => `a machine for ${data.pattern} over ${data.alphabet || '01'}`;

  api.study.registerQuestionType({ name: 'machine', label: 'Build a state machine', ...Kit.type({
    name: 'machine',
    label: 'Build a state machine',
    problem: (data) => attempt(() => Logic.read(data)),
    draw: drawMachine,
    answered: (a) => Array.isArray(a.states) && a.states.length > 0,
    check: (data, a) => ({ ...Logic.grade(data, a), userText: `A machine with ${a.states.length} ${a.states.length === 1 ? 'state' : 'states'}`, correctText: describe(data) }),
    solution: (data) => `${solved(data)}<div>${solved(data) ? 'For example. ' : ''}Any ${esc(describe(data).replace(/^a /, ''))}. It accepts ${esc(Logic.examples(data).yes.join(', '))} and so on.</div>`,
    print(data) {
      const { yes, no } = Logic.examples(data);
      return {
        blocks: [
          { kind: 'note', text: `Accept, for example: ${yes.join(', ')}. Reject, for example: ${no.join(', ')}. Mark the start state, and double-circle the accepting ones.` },
          Kit.space(),
        ],
        answer: [{ kind: 'text', text: `Any ${describe(data).replace(/^a /, '')}.` }, ...(solved(data) ? [Kit.drawing(solved(data), PAPER)] : [])],
      };
    },
    editor: {
      initial: () => ({ alphabet: '01', pattern: '' }),
      preview(data) {
        const { yes, no } = Logic.examples(data);
        return `<div>Accepts: ${esc(yes.join(', ') || 'nothing')}</div><div>Rejects: ${esc(no.join(', ') || 'nothing')}</div>`;
      },
      draw(host, draft) {
        Kit.field(host, draft, 'pattern', 'Strings the machine should accept', { placeholder: '(0|1)*01', hint: 'A pattern: | means or, ( ) groups, * any number of times, + at least once, ? optional. "(0|1)*01" is every string ending in 01. Check the examples below.' });
        const row = Kit.grid(host);
        Kit.field(row, draft, 'alphabet', 'Symbols', { placeholder: '01' });
        Kit.field(row, draft, 'max_states', 'Most states (optional)', { type: 'number' });
      },
      collect(draft) {
        const data = { alphabet: String(draft.alphabet || '01').trim(), pattern: String(draft.pattern || '').trim() };
        if (!data.pattern) return { error: 'Type the pattern.' };
        if (draft.max_states > 0) data.max_states = draft.max_states;
        const error = attempt(() => Logic.read(data));
        return error ? { error } : { data, answerText: describe(data) };
      },
    },
  }) });
};
