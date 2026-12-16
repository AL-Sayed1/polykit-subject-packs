// Chemistry Lab: two Study Hub question types, balancing equations and drawing molecules.
PolyKitAddons.register('chemistry-lab', async (api) => {
  'use strict';
  const Kit = window.ChemistryLabKit;
  const Chem = window.ChemistryLogic;
  const { esc } = Kit;
  const subscript = (formula) => esc(formula).replace(/([A-Za-z)\]])(\d+)/g, '$1<sub>$2</sub>');
  const attempt = (fn) => {
    try {
      fn();
      return '';
    } catch (err) {
      return err.message;
    }
  };

  // ---------------------------------------------------------------- balance an equation
  const written = (equation, numbers) => {
    const { left, right } = Chem.parseEquation(equation);
    const term = (f, i) => `${numbers[i] === 1 ? '' : numbers[i] ?? '?'}${f}`;
    return `${left.map(term).join(' + ')} → ${right.map((f, i) => term(f, i + left.length)).join(' + ')}`;
  };

  api.study.registerQuestionType({ name: 'balance', label: 'Balance an equation', ...Kit.type({
    name: 'balance',
    label: 'Balance an equation',
    problem: (data) => attempt(() => {
      if (!Chem.solveBalance(data.equation)) throw new Error('The equation has no single balanced form.');
    }),
    draw(board, { data, answer, readOnly, onChange }) {
      const { left, right } = Chem.parseEquation(data.equation);
      const values = answer?.numbers || [];
      const term = (f, i) => `<label class="chemistry-lab-term"><input class="input chemistry-lab-number" type="number" min="1" data-i="${i}" value="${esc(values[i] ?? '')}" ${readOnly ? 'disabled' : ''} aria-label="Number of ${esc(f)}" /><span>${subscript(f)}</span></label>`;
      board.innerHTML = `<div class="chemistry-lab-equation">${left.map(term).join('<span>+</span>')}<span>→</span>${right.map((f, i) => term(f, i + left.length)).join('<span>+</span>')}</div>
        <p class="chemistry-lab-hint">Type a number for every substance, including 1.</p>`;
      const inputs = [...board.querySelectorAll('[data-i]')];
      const read = () => onChange({ numbers: inputs.map((el) => (el.value === '' ? null : Number(el.value))) });
      inputs.forEach((el) => el.addEventListener('input', read));
    },
    answered: (answer) => Array.isArray(answer.numbers) && answer.numbers.every((n) => Number.isFinite(n) && n !== null),
    check(data, answer) {
      const res = Chem.checkBalance(data.equation, answer.numbers);
      return { ...res, userText: written(data.equation, answer.numbers), correctText: written(data.equation, Chem.solveBalance(data.equation)) };
    },
    solution: (data) => `<div>${subscript(written(data.equation, Chem.solveBalance(data.equation)))}</div>`,
    editor: {
      initial: () => ({ equation: '' }),
      draw(host, draft) {
        Kit.field(host, draft, 'equation', 'Equation (the numbers are worked out for you)', { placeholder: 'C3H8 + O2 -> CO2 + H2O' });
      },
      collect(draft) {
        const equation = String(draft.equation || '').trim();
        const error = attempt(() => {
          if (!Chem.solveBalance(equation)) throw new Error('That equation has no single balanced form. Check the formulas.');
        });
        return error ? { error } : { data: { equation }, answerText: written(equation, Chem.solveBalance(equation)) };
      },
    },
  }) });

  // ---------------------------------------------------------------- draw a molecule
  const ELEMENTS = ['C', 'N', 'O', 'S', 'P', 'F', 'Cl', 'Br', 'I'];
  const WIDTH = 640;
  const HEIGHT = 340;
  const copy = (mol) => ({ atoms: (mol?.atoms || []).map((a) => ({ ...a })), bonds: (mol?.bonds || []).map((b) => [...b]) });

  function picture(mol, selected) {
    const lines = mol.bonds.map(([a, b, order], k) => {
      const p = mol.atoms[a];
      const q = mol.atoms[b];
      const len = Math.hypot(q.x - p.x, q.y - p.y) || 1;
      const nx = (-(q.y - p.y) / len) * 5;
      const ny = ((q.x - p.x) / len) * 5;
      const offsets = order === 1 ? [0] : order === 2 ? [-0.6, 0.6] : [-1, 0, 1];
      const strokes = offsets.map((o) => `<line x1="${p.x + nx * o}" y1="${p.y + ny * o}" x2="${q.x + nx * o}" y2="${q.y + ny * o}" class="chemistry-lab-bond" />`).join('');
      return `<g data-bond="${k}">${strokes}<line x1="${p.x}" y1="${p.y}" x2="${q.x}" y2="${q.y}" class="chemistry-lab-hit" /></g>`;
    }).join('');
    const counted = Chem.withHydrogens(mol);
    const circles = mol.atoms.map((a, i) => {
      const h = counted?.atoms[i].h;
      const label = `${a.el}${h ? `H${h > 1 ? h : ''}` : ''}`;
      return `<g data-atom="${i}"><circle cx="${a.x}" cy="${a.y}" r="17" class="chemistry-lab-atom${i === selected ? ' is-selected' : ''}" /><text x="${a.x}" y="${a.y + 5}" text-anchor="middle" font-size="13">${esc(label)}</text></g>`;
    }).join('');
    return `<svg viewBox="0 0 ${WIDTH} ${HEIGHT}" role="img" aria-label="Molecule drawing">${lines}${circles}</svg>`;
  }

  function drawMolecule(board, { answer, readOnly, onChange }) {
    let mol = copy(answer);
    let element = 'C';
    let selected = -1;
    let note = '';
    const tools = readOnly ? '' : `<div class="chemistry-lab-tools">${ELEMENTS.map((e) => `<button type="button" class="btn btn-sm" data-element="${e}">${e}</button>`).join('')}
      <button type="button" class="btn btn-sm" data-element="erase">Erase</button><button type="button" class="btn btn-ghost btn-sm" data-clear>Clear</button></div>
      <p class="chemistry-lab-hint">Click to place an atom. Click an atom to select it, then click an empty spot to grow from it. Click a second, unjoined atom to join them, or a bond to make it double or triple. Click the selected atom again to change its element. Hydrogens fill in by themselves.</p>`;
    board.innerHTML = `${tools}<div class="chemistry-lab-canvas"></div>`;
    const canvas = board.querySelector('.chemistry-lab-canvas');
    const redraw = () => {
      canvas.innerHTML = picture(mol, selected) + (note ? `<p class="chemistry-lab-hint">${esc(note)}</p>` : '');
      board.querySelectorAll('[data-element]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.element === element)));
    };
    redraw();
    if (readOnly) return;

    // Keep a change only if no atom ends up with more bonds than it can have.
    const change = (next) => {
      if (!Chem.withHydrogens(next)) {
        note = 'That would give an atom too many bonds.';
        return false;
      }
      mol = next;
      note = '';
      onChange(mol);
      return true;
    };
    const cycle = (next, k) => {
      for (let step = 1; step <= 2; step += 1) {
        next.bonds[k][2] = ((mol.bonds[k][2] - 1 + step) % 3) + 1;
        if (Chem.withHydrogens(next)) break;
      }
      change(next);
    };
    board.querySelector('.chemistry-lab-tools').addEventListener('click', (e) => {
      const btn = e.target.closest('button');
      if (!btn) return;
      if (btn.dataset.element) element = btn.dataset.element;
      else {
        selected = -1;
        change({ atoms: [], bonds: [] });
      }
      redraw();
    });
    canvas.addEventListener('click', (e) => {
      const atom = e.target.closest('[data-atom]');
      const bond = e.target.closest('[data-bond]');
      const next = copy(mol);
      if (element === 'erase') {
        if (atom) {
          const i = Number(atom.dataset.atom);
          next.atoms.splice(i, 1);
          next.bonds = next.bonds.filter((b) => b[0] !== i && b[1] !== i).map(([a, b, o]) => [a > i ? a - 1 : a, b > i ? b - 1 : b, o]);
        } else if (bond) next.bonds.splice(Number(bond.dataset.bond), 1);
        selected = -1;
        change(next);
      } else if (atom) {
        // A click selects. A second click on the selected atom changes its element; a click on an atom not yet joined
        // to the selected one joins them (to close a ring).
        const i = Number(atom.dataset.atom);
        const joined = next.bonds.some((b) => (b[0] === selected && b[1] === i) || (b[0] === i && b[1] === selected));
        if (selected === i) {
          if (mol.atoms[i].el === element) selected = -1;
          else {
            next.atoms[i].el = element;
            change(next);
          }
        } else if (selected >= 0 && !joined) {
          next.bonds.push([selected, i, 1]);
          change(next);
          selected = -1;
        } else selected = i;
      } else if (bond) cycle(next, Number(bond.dataset.bond));
      else {
        const svg = canvas.querySelector('svg');
        const at = Kit.svgPoint(e, svg);
        next.atoms.push({ el: element, x: Math.round(at.x), y: Math.round(at.y) });
        if (selected >= 0) next.bonds.push([selected, next.atoms.length - 1, 1]);
        if (change(next)) selected = next.atoms.length - 1;
      }
      redraw();
    });
  }

  api.study.registerQuestionType({ name: 'molecule', label: 'Draw a molecule', ...Kit.type({
    name: 'molecule',
    label: 'Draw a molecule',
    problem: (data) => attempt(() => Chem.parseSmiles(data.smiles)),
    draw: drawMolecule,
    answered: (answer) => Array.isArray(answer.atoms) && answer.atoms.length > 0,
    check(data, answer) {
      const target = Chem.parseSmiles(data.smiles);
      const drawn = Chem.withHydrogens(answer);
      const right = Chem.sameMolecule(drawn, target);
      const got = drawn ? Chem.formulaOf(drawn) : 'an impossible structure';
      const want = Chem.formulaOf(target);
      const note = right ? '' : got === want ? 'Right formula, but the atoms are joined differently.' : `You drew ${got}; the answer is ${want}.`;
      return { right, note, userText: got, correctText: `${want} (${data.smiles})` };
    },
    solution: (data) => `<div>${subscript(Chem.formulaOf(Chem.parseSmiles(data.smiles)))}, written as SMILES <code>${esc(data.smiles)}</code></div>`,
    editor: {
      initial: () => ({ smiles: '' }),
      draw(host, draft) {
        const input = Kit.field(host, draft, 'smiles', 'Molecule as SMILES (ethanol is CCO, benzene is c1ccccc1)', { placeholder: 'CC(=O)O' });
        const preview = host.ownerDocument.createElement('p');
        preview.className = 'chemistry-lab-hint';
        host.appendChild(preview);
        const show = () => {
          if (!input.value.trim()) preview.textContent = '';
          else {
            const error = attempt(() => { preview.textContent = `Formula: ${Chem.formulaOf(Chem.parseSmiles(input.value))}`; });
            if (error) preview.textContent = error;
          }
        };
        input.addEventListener('input', show);
        show();
      },
      collect(draft) {
        const smiles = String(draft.smiles || '').trim();
        const error = attempt(() => Chem.parseSmiles(smiles));
        return error ? { error } : { data: { smiles }, answerText: `${Chem.formulaOf(Chem.parseSmiles(smiles))} (${smiles})` };
      },
    },
  }) });

  api.help.addPages([{
    "id": "chemistry-lab-help",
    "title": "Chemistry Lab",
    "summary": "Balance equations and draw molecules in the Study Hub.",
    "icon": "flask",
    "sections": [
      {
        "id": "balance",
        "title": "Balancing equations",
        "blocks": [
          [
            "p",
            "Type a number in front of every substance, including 1, then press Check Answer."
          ],
          [
            "p",
            "Atoms are counted on both sides. The numbers must be the smallest whole numbers that work."
          ]
        ]
      },
      {
        "id": "molecule",
        "title": "Drawing molecules",
        "blocks": [
          [
            "p",
            "Pick an element and click to place an atom. Click an atom to select it, then click an empty spot to add a bonded atom. To close a ring, select one atom and click another. Click the selected atom again to change it to the picked element."
          ],
          [
            "p",
            "Click a bond to make it double or triple. Hydrogens are filled in for you, so only draw the other atoms."
          ],
          [
            "p",
            "Where you put atoms does not matter, only how they are joined. For a ring of alternating bonds, either drawing is accepted."
          ]
        ]
      },
      {
        "id": "cards",
        "title": "Making cards",
        "blocks": [
          [
            "p",
            "In a Study Hub deck, add a card and choose one of the Chemistry Lab types. Write an equation such as C3H8 + O2 -> CO2 + H2O, or a molecule as SMILES. The numbers and the formula are worked out for you."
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
