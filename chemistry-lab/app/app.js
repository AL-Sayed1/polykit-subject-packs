// Chemistry Lab: two Study Hub question types, drawing molecules and electron dot structures.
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

  // ---------------------------------------------------------------- draw a molecule
  const ELEMENTS = ['C', 'N', 'O', 'S', 'P', 'F', 'Cl', 'Br', 'I'];
  const WIDTH = 640;
  const HEIGHT = 340;
  const PAPER = '.chemistry-lab-bond{stroke:#111;stroke-width:2}.chemistry-lab-hit{stroke:none}.chemistry-lab-atom{fill:#fff;stroke:#bbb}.chemistry-lab-dot{fill:#111}';
  const copy = (mol) => ({ atoms: (mol?.atoms || []).map((a) => ({ ...a })), bonds: (mol?.bonds || []).map((b) => [...b]) });

  /** Where an atom's lone pairs go: each in the widest gap left by its bonds and the pairs before it. */
  function pairsAround(mol, i) {
    const a = mol.atoms[i];
    const taken = mol.bonds.filter((b) => b[0] === i || b[1] === i).map(([p, q]) => {
      const other = mol.atoms[p === i ? q : p];
      return (Math.atan2(other.y - a.y, other.x - a.x) * 180) / Math.PI;
    });
    const gap = (angle) => Math.min(360, ...taken.map((t) => Math.abs(((angle - t + 540) % 360) - 180)));
    const dotsAt = [];
    for (let k = 0; k < (a.pairs || 0); k += 1) {
      const angle = [270, 90, 180, 0, 225, 315, 135, 45].reduce((best, c) => (gap(c) > gap(best) ? c : best));
      taken.push(angle);
      const rad = (angle * Math.PI) / 180;
      for (const side of [-4, 4]) dotsAt.push([+(a.x + Math.cos(rad) * 25 - Math.sin(rad) * side).toFixed(1), +(a.y + Math.sin(rad) * 25 + Math.cos(rad) * side).toFixed(1)]);
    }
    return dotsAt;
  }

  /** dots: a Lewis structure, with hydrogens drawn as atoms and lone pairs as pairs of dots. */
  function picture(mol, selected, dots) {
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
      const h = dots ? 0 : counted?.atoms[i].h;
      const label = `${a.el}${h ? `H${h > 1 ? h : ''}` : ''}`;
      const pairs = dots ? pairsAround(mol, i).map(([px, py]) => `<circle cx="${px}" cy="${py}" r="2.6" class="chemistry-lab-dot" />`).join('') : '';
      return `<g data-atom="${i}"><circle cx="${a.x}" cy="${a.y}" r="17" class="chemistry-lab-atom${i === selected ? ' is-selected' : ''}" /><text x="${a.x}" y="${a.y + 5}" text-anchor="middle" font-size="13">${esc(label)}</text>${pairs}</g>`;
    }).join('');
    return `<svg viewBox="0 0 ${WIDTH} ${HEIGHT}" role="img" aria-label="Molecule drawing">${lines}${circles}</svg>`;
  }

  function drawMolecule(board, { answer, readOnly, onChange }, dots = false) {
    const elements = dots ? ['H', ...ELEMENTS] : ELEMENTS;
    let mol = copy(answer);
    let element = 'C';
    let selected = -1;
    let note = '';
    const tools = readOnly ? '' : `<div class="chemistry-lab-tools">${elements.map((e) => `<button type="button" class="btn btn-sm" data-element="${e}">${e}</button>`).join('')}
      ${dots ? '<button type="button" class="btn btn-sm" data-element="pair">Lone pair</button>' : ''}<button type="button" class="btn btn-sm" data-element="erase">Erase</button><button type="button" class="btn btn-ghost btn-sm" data-clear>Clear</button></div>
      <p class="chemistry-lab-hint">Click to place an atom. Click an atom to select it, then click an empty spot to grow from it. Click a second, unjoined atom to join them, or a bond to make it double or triple. Click the selected atom again to change its element. ${dots ? 'Draw every hydrogen. Pick Lone pair and click an atom to add pairs of dots.' : 'Hydrogens fill in by themselves.'}</p>`;
    board.innerHTML = `${tools}<div class="chemistry-lab-canvas"></div>`;
    const canvas = board.querySelector('.chemistry-lab-canvas');
    const redraw = () => {
      canvas.innerHTML = picture(mol, selected, dots) + (note ? `<p class="chemistry-lab-hint">${esc(note)}</p>` : '');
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
      if (element === 'pair') {
        if (atom) {
          const i = Number(atom.dataset.atom);
          next.atoms[i].pairs = ((next.atoms[i].pairs || 0) + 1) % 5;
          change(next);
        }
      } else if (element === 'erase') {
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

  /** A SMILES as a molecule laid out for the board, or null while it cannot be read. */
  const drawnFrom = (smiles) => {
    try {
      return Chem.layout(Chem.parseSmiles(smiles), WIDTH, HEIGHT);
    } catch {
      return null;
    }
  };

  /** The card editor: draw the answer, or type it as SMILES. Each keeps the other up to date. */
  function moleculeEditor(host, draft) {
    const holder = host.ownerDocument.createElement('div');
    holder.className = 'chemistry-lab-board';
    const caption = host.ownerDocument.createElement('span');
    caption.className = 'field-label';
    caption.textContent = 'Draw the answer';
    host.append(caption, holder);
    let typed;
    const board = (answer) => drawMolecule(holder, {
      answer,
      readOnly: false,
      onChange(mol) {
        try {
          draft.smiles = Chem.toSmiles(mol);
          draft.problem = '';
        } catch (err) {
          draft.smiles = '';
          draft.problem = err.message;
        }
        typed.value = draft.smiles;
      },
    });
    board(draft.smiles ? drawnFrom(draft.smiles) : null);
    typed = Kit.field(host, draft, 'smiles', 'Or type it as SMILES', { placeholder: 'CC(=O)O', hint: 'Ethanol is CCO, carbon dioxide O=C=O, benzene c1ccccc1.' });
    typed.addEventListener('input', () => {
      draft.problem = '';
      const mol = drawnFrom(typed.value);
      if (mol || !typed.value.trim()) board(mol);
    });
  }

  const moleculeCard = (draft, answerText) => {
    const smiles = String(draft.smiles || '').trim();
    if (!smiles) return { error: draft.problem || 'Draw the molecule.' };
    const error = attempt(() => Chem.parseSmiles(smiles));
    return error ? { error } : { data: { smiles }, answerText: answerText(smiles) };
  };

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
    solution: (data) => `${picture(drawnFrom(data.smiles), -1)}<div>${subscript(Chem.formulaOf(Chem.parseSmiles(data.smiles)))}, written as SMILES <code>${esc(data.smiles)}</code></div>`,
    print: (data) => ({
      blocks: [Kit.space()],
      answer: [{ kind: 'text', text: `${Chem.formulaOf(Chem.parseSmiles(data.smiles))}, written as SMILES ${data.smiles}` }, Kit.drawing(picture(drawnFrom(data.smiles), -1), PAPER)],
    }),
    editor: {
      initial: () => ({ smiles: '' }),
      ownPreview: true,
      draw: moleculeEditor,
      collect: (draft) => moleculeCard(draft, (smiles) => `${Chem.formulaOf(Chem.parseSmiles(smiles))} (${smiles})`),
    },
  }) });

  const dotText = (mol) => `${Chem.formulaOf(mol)} with ${mol.atoms.reduce((n, a) => n + (a.pairs || 0), 0)} lone pairs`;
  const structure = (smiles) => Chem.dotStructure(smiles, WIDTH, HEIGHT);
  /** The answer in words: how many lone pairs each kind of atom that has any needs. */
  const dotAnswer = (smiles) => {
    const mol = structure(smiles);
    const needs = [...new Set(mol.atoms.filter((a) => a.pairs).map((a) => `${a.el} has ${a.pairs}`))];
    return `${Chem.formulaOf(mol)}. Lone pairs: ${needs.length ? needs.join(', ') : 'none'}`;
  };
  const dotPicture = (smiles) => picture(structure(smiles), -1, true);

  api.study.registerQuestionType({ name: 'dots', label: 'Electron dot structure', ...Kit.type({
    name: 'dots',
    label: 'Electron dot structure',
    problem: (data) => attempt(() => Chem.parseSmiles(data.smiles)),
    draw: (board, state) => drawMolecule(board, state, true),
    answered: (answer) => Array.isArray(answer.atoms) && answer.atoms.length > 0,
    check: (data, answer) => ({ ...Chem.gradeDots(data.smiles, answer), userText: dotText(answer), correctText: dotAnswer(data.smiles) }),
    solution: (data) => `${dotPicture(data.smiles)}<div>${esc(dotAnswer(data.smiles))}</div>`,
    print: (data) => ({
      blocks: [{ kind: 'note', text: 'Draw every atom, bond and lone pair.' }, Kit.space()],
      answer: [{ kind: 'text', text: dotAnswer(data.smiles) }, Kit.drawing(dotPicture(data.smiles), PAPER)],
    }),
    editor: {
      initial: () => ({ smiles: '' }),
      draw: moleculeEditor,
      collect: (draft) => moleculeCard(draft, dotAnswer),
    },
  }) });

  api.help.addPages([
    {
      "id": "chemistry-lab-help",
      "title": "Chemistry Lab",
      "summary": "Draw molecules and electron dot structures in the Study Hub.",
      "icon": "flask",
      "sections": [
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
          "id": "dots",
          "title": "Electron dot structures",
          "blocks": [
            [
              "p",
              "Draw the atoms and bonds as for a molecule, but include every hydrogen. Then pick Lone pair and click an atom to add pairs of dots; a fifth click clears them."
            ],
            [
              "p",
              "It is right when the atoms are joined correctly and every atom has the right number of lone pairs."
            ]
          ]
        },
        {
          "id": "cards",
          "title": "Making cards",
          "blocks": [
            [
              "p",
              "In a Study Hub deck, add a card and choose one of the Chemistry Lab types. Draw the answer, or type it as SMILES, for example CC(=O)O. The formula and lone pairs are worked out for you."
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
