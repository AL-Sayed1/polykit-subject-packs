// Force diagram: pick a force, then click where its arrow should end. Called from app.js.
window.GraphSketchForces = function registerForces(api, paper) {
  'use strict';
  const Kit = window.GraphSketchKit;
  const Logic = window.ForceLogic;
  const { esc } = Kit;
  const W = 600;
  const H = 400;
  const C = { x: 300, y: 200 };
  const SCENES = { block: 'Block on the floor', ramp: 'Block on a ramp', hanging: 'Hanging mass' };
  const attempt = (fn) => {
    try {
      fn();
      return '';
    } catch (err) {
      return err.message;
    }
  };
  const namesOf = (data) => [...new Set([...Logic.parseForces(data.forces).map((f) => f.name), ...(data.extra || [])])].sort((a, b) => a.localeCompare(b));

  function scene(data) {
    if (data.scene === 'hanging') return `<line x1="200" y1="30" x2="400" y2="30" class="graph-sketch-ground" /><line x1="300" y1="30" x2="300" y2="200" class="graph-sketch-ground" /><circle cx="300" cy="200" r="26" class="graph-sketch-body" />`;
    if (data.scene === 'ramp') {
      const angle = Number.isFinite(data.angle) ? data.angle : 30;
      // The ramp rises to the right and passes under the block's lower face.
      return `<g transform="rotate(${-angle} ${C.x} ${C.y})"><line x1="80" y1="232" x2="520" y2="232" class="graph-sketch-ground" /><rect x="268" y="168" width="64" height="64" class="graph-sketch-body" /></g><text x="20" y="385" font-size="13">Ramp at ${esc(angle)}°</text>`;
    }
    return `<line x1="80" y1="232" x2="520" y2="232" class="graph-sketch-ground" /><rect x="268" y="168" width="64" height="64" class="graph-sketch-body" />`;
  }

  function arrow(force, length, cls) {
    const rad = (force.angle * Math.PI) / 180;
    const ux = Math.cos(rad);
    const uy = -Math.sin(rad);
    const x = C.x + ux * length;
    const y = C.y + uy * length;
    return `<line x1="${C.x}" y1="${C.y}" x2="${x}" y2="${y}" class="${cls}" /><path d="M${x} ${y} L${x - ux * 12 - uy * 6} ${y - uy * 12 + ux * 6} L${x - ux * 12 + uy * 6} ${y - uy * 12 - ux * 6} Z" class="${cls}-head" /><text x="${x + ux * 10}" y="${y + uy * 14 + 4}" font-size="13" text-anchor="${ux > 0.3 ? 'start' : ux < -0.3 ? 'end' : 'middle'}">${esc(force.name)}</text>`;
  }

  const picture = (data, arrows) => `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Force diagram">${[40, 80, 120, 160].map((r) => `<circle cx="${C.x}" cy="${C.y}" r="${r}" class="graph-sketch-grid" fill="none" />`).join('')}${scene(data)}${arrows}</svg>`;

  const solved = (data) => {
    const forces = Logic.parseForces(data.forces);
    const scale = 150 / Math.max(...forces.map((f) => f.size));
    return picture(data, forces.map((f) => arrow(f, f.size * scale, 'graph-sketch-truth')).join(''));
  };

  const words = (forces) => forces.map((f) => `${f.name} at ${f.angle}°`).join('; ');

  api.study.registerQuestionType({ name: 'forces', label: 'Force diagram', ...Kit.type({
    name: 'forces',
    label: 'Force diagram',
    problem: (data) => attempt(() => Logic.parseForces(data.forces)),
    draw(board, { data, answer, readOnly, onChange }) {
      const names = namesOf(data);
      let drawn = (answer?.drawn || []).map((d) => ({ ...d }));
      let picked = '';
      board.innerHTML = `${readOnly ? '' : `<p class="graph-sketch-hint">Pick a force, then click where its arrow should end. Longer arrows mean bigger forces; the rings help you compare. Only draw the forces that act.</p><div class="graph-sketch-tools">${names.map((n) => `<button type="button" class="btn btn-sm" data-force="${esc(n)}">${esc(n)}</button>`).join('')}<button type="button" class="btn btn-ghost btn-sm" data-remove>Remove arrow</button></div>`}<div class="graph-sketch-canvas"></div>`;
      const canvas = board.querySelector('.graph-sketch-canvas');
      const redraw = () => {
        canvas.innerHTML = picture(data, drawn.map((d) => arrow(d, d.size, 'graph-sketch-line')).join(''));
        board.querySelectorAll('[data-force]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.force === picked)));
        const remove = board.querySelector('[data-remove]');
        if (remove) remove.disabled = !drawn.some((d) => d.name === picked);
      };
      redraw();
      if (readOnly) return;
      const changed = () => {
        redraw();
        onChange({ drawn });
      };
      board.querySelectorAll('[data-force]').forEach((b) => b.addEventListener('click', () => {
        picked = b.dataset.force;
        redraw();
      }));
      board.querySelector('[data-remove]').addEventListener('click', () => {
        drawn = drawn.filter((d) => d.name !== picked);
        changed();
      });
      canvas.addEventListener('click', (e) => {
        if (!picked) return;
        const at = Kit.svgPoint(e, canvas.querySelector('svg'));
        const size = Math.round(Math.hypot(at.x - C.x, at.y - C.y));
        if (size < 20) return;
        const degrees = (Math.atan2(C.y - at.y, at.x - C.x) * 180) / Math.PI;
        const force = { name: picked, angle: (Math.round(degrees / 5) * 5 + 360) % 360, size };
        drawn = [...drawn.filter((d) => d.name !== picked), force];
        changed();
      });
    },
    answered: (a) => Array.isArray(a.drawn) && a.drawn.length > 0,
    check: (data, a) => ({ ...Logic.gradeForces(data, a.drawn), userText: words(a.drawn), correctText: words(Logic.parseForces(data.forces)) }),
    solution: (data) => solved(data),
    print: (data) => ({
      blocks: [{ kind: 'bank', title: 'Draw the forces that act, from', items: namesOf(data) }, Kit.drawing(picture(data, ''), paper)],
      answer: [{ kind: 'text', text: words(Logic.parseForces(data.forces)) }, Kit.drawing(solved(data), paper)],
    }),
    editor: {
      initial: () => ({ scene: 'block', forces: [] }),
      draw(host, draft) {
        if (!draft.rows) {
          const WORDS = { 0: 'right', 90: 'up', 180: 'left', 270: 'down' };
          draft.rows = (draft.forces?.length ? Logic.parseForces(draft.forces) : []).map((f) => ({ name: f.name, direction: WORDS[f.angle] || 'other', degrees: WORDS[f.angle] ? '' : f.angle, size: f.size }));
          if (!draft.rows.length) draft.rows.push({ name: 'Weight', direction: 'down', size: 10 });
          draft.extraText = (draft.extra || []).join(', ');
        }
        const row = Kit.grid(host);
        Kit.field(row, draft, 'scene', 'Picture', { options: Object.entries(SCENES) });
        Kit.field(row, draft, 'angle', 'Ramp angle (ramp only)', { type: 'number', placeholder: '30' });
        Kit.rows(host, draft.rows, {
          label: 'Forces that act',
          hint: 'Name, direction, degrees (only for "Other": 0 is right, 90 is up), and size compared with the others.',
          add: 'Add force',
          blank: () => ({ name: '', direction: 'up', size: 10 }),
          columns: [
            { key: 'name', label: 'Force name', placeholder: 'Name' },
            { key: 'direction', label: 'Direction', options: [['up', 'Up'], ['down', 'Down'], ['left', 'Left'], ['right', 'Right'], ['other', 'Other']] },
            { key: 'degrees', label: 'Degrees', type: 'number', placeholder: 'Degrees' },
            { key: 'size', label: 'Size', type: 'number', placeholder: 'Size' },
          ],
        });
        Kit.field(host, draft, 'extraText', 'Wrong choices to offer (optional)', { placeholder: 'Tension, Drag', hint: 'Names that do not act here, separated by commas.' });
      },
      collect(draft) {
        const rows = (draft.rows || []).filter((r) => String(r.name || '').trim());
        if (!rows.length) return { error: 'Name at least one force.' };
        const data = { scene: draft.scene, forces: rows.map((r) => `${String(r.name).trim()}: ${r.direction === 'other' ? r.degrees : r.direction} ${r.size}`) };
        if (draft.scene === 'ramp' && Number.isFinite(draft.angle)) data.angle = draft.angle;
        const extra = String(draft.extraText || '').split(',').map((s) => s.trim()).filter(Boolean);
        if (extra.length) data.extra = extra;
        const error = attempt(() => Logic.parseForces(data.forces));
        return error ? { error: 'Give every force its own name, a direction and a size above 0.' } : { data, answerText: words(Logic.parseForces(data.forces)) };
      },
    },
  }) });
};
