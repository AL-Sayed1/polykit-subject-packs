// Study Essentials: two Study Hub question types for any subject.
PolyKitAddons.register('study-essentials', async (api) => {
  'use strict';
  const Kit = window.StudyEssentialsKit;
  const Logic = window.EssentialsLogic;
  const { esc } = Kit;
  const attempt = (fn) => {
    try {
      fn();
      return '';
    } catch (err) {
      return err.message;
    }
  };
  const lines = (s) => String(s || '').split('\n').map((l) => l.trim()).filter(Boolean);

  // ---------------------------------------------------------------- connect the diagram
  const W = 640;
  const H = 400;
  const BOX_W = 128;
  const BOX_H = 38;

  /** A box's name on one line, or on two when it is long. */
  function nameLines(name) {
    if (name.length <= 19) return [name];
    const cut = name.lastIndexOf(' ', 19) > 0 ? name.lastIndexOf(' ', 19) : 18;
    const rest = name.slice(cut).trim();
    return [name.slice(0, cut), rest.length > 19 ? `${rest.slice(0, 18)}…` : rest];
  }

  function diagram(nodes, places, links, picked, kind = 'mine') {
    const arrows = links.map(([a, b], k) => {
      const p = places[nodes.indexOf(a)];
      const q = places[nodes.indexOf(b)];
      if (!p || !q) return '';
      const len = Math.hypot(q.x - p.x, q.y - p.y) || 1;
      const ux = (q.x - p.x) / len;
      const uy = (q.y - p.y) / len;
      // Stop at the edges of both boxes, and keep the two directions of a pair apart.
      const edge = Math.min(BOX_W / 2 / (Math.abs(ux) || 1e-6), BOX_H / 2 / (Math.abs(uy) || 1e-6)) + 4;
      const x1 = p.x + ux * edge - uy * 5;
      const y1 = p.y + uy * edge + ux * 5;
      const x2 = q.x - ux * edge - uy * 5;
      const y2 = q.y - uy * edge + ux * 5;
      const head = `M${x2} ${y2} L${x2 - ux * 11 - uy * 6} ${y2 - uy * 11 + ux * 6} L${x2 - ux * 11 + uy * 6} ${y2 - uy * 11 - ux * 6} Z`;
      return `<g data-link="${k}" class="study-essentials-${kind}"><line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="study-essentials-arrow" /><path d="${head}" class="study-essentials-head" /><line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="study-essentials-hit" /></g>`;
    }).join('');
    const boxes = nodes.map((name, i) => {
      const { x, y } = places[i];
      const label = nameLines(name);
      const text = label.map((line, k) => `<text x="${x}" y="${y + 4 + (label.length === 2 ? k * 14 - 7 : 0)}" text-anchor="middle" font-size="12">${esc(line)}</text>`).join('');
      return `<g data-node="${i}"><title>${esc(name)}</title><rect x="${x - BOX_W / 2}" y="${y - BOX_H / 2}" width="${BOX_W}" height="${BOX_H}" rx="8" class="study-essentials-node${i === picked ? ' is-picked' : ''}" />${text}</g>`;
    }).join('');
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Diagram">${boxes}${arrows}</svg>`;
  }

  const PAPER = '.study-essentials-node{fill:#fff;stroke:#555;stroke-width:2}.study-essentials-arrow{stroke:#15803d;stroke-width:2.5}.study-essentials-head{fill:#15803d}.study-essentials-hit{stroke:none}';
  const ring = (n) => Array.from({ length: n }, (_, i) => {
    const angle = (2 * Math.PI * i) / n - Math.PI / 2;
    return { x: Math.round(W / 2 + Math.cos(angle) * 230), y: Math.round(H / 2 + Math.sin(angle) * 165) };
  });

  function drawDiagram(board, { data, answer, readOnly, onChange }) {
    const nodes = Logic.nodesOf(data);
    const places = ring(nodes.length);
    (answer?.places || []).forEach((p, i) => { if (places[i]) places[i] = { ...p }; });
    let links = (answer?.links || []).map((l) => [...l]);
    let picked = -1;
    board.innerHTML = `${readOnly ? '' : '<p class="study-essentials-hint">Click a box, then the box its arrow points to. Click an arrow to remove it. Drag boxes to tidy up.</p><div class="study-essentials-tools"><button type="button" class="btn btn-ghost btn-sm" data-clear>Clear arrows</button></div>'}<div class="study-essentials-canvas"></div>`;
    const canvas = board.querySelector('.study-essentials-canvas');
    const redraw = () => { canvas.innerHTML = diagram(nodes, places, links, picked); };
    redraw();
    if (readOnly) return;
    const changed = () => {
      redraw();
      onChange({ links, places });
    };
    board.querySelector('[data-clear]').addEventListener('click', () => {
      links = [];
      picked = -1;
      changed();
    });
    let drag = -1;
    let moved = false;
    canvas.addEventListener('pointerdown', (e) => {
      const node = e.target.closest('[data-node]');
      drag = node ? Number(node.dataset.node) : -1;
      moved = false;
    });
    canvas.addEventListener('pointermove', (e) => {
      if (drag < 0 || !e.buttons) return;
      const at = Kit.svgPoint(e, canvas.querySelector('svg'));
      if (!moved && Math.hypot(at.x - places[drag].x, at.y - places[drag].y) < 8) return;
      moved = true;
      places[drag] = { x: Math.round(Math.min(W - BOX_W / 2, Math.max(BOX_W / 2, at.x))), y: Math.round(Math.min(H - BOX_H / 2, Math.max(BOX_H / 2, at.y))) };
      redraw();
    });
    canvas.addEventListener('pointerup', () => { drag = -1; });
    canvas.addEventListener('click', (e) => {
      if (moved) {
        moved = false;
        return;
      }
      const node = e.target.closest('[data-node]');
      const link = e.target.closest('[data-link]');
      if (node) {
        const i = Number(node.dataset.node);
        if (picked < 0) picked = i;
        else if (picked === i) picked = -1;
        else {
          const arrow = [nodes[picked], nodes[i]];
          if (!links.some((l) => l[0] === arrow[0] && l[1] === arrow[1])) links.push(arrow);
          picked = -1;
          changed();
          return;
        }
        redraw();
      } else if (link) {
        links.splice(Number(link.dataset.link), 1);
        changed();
      }
    });
  }

  const arrowsText = (links) => links.map(([a, b]) => `${a} → ${b}`).join('; ');

  api.study.registerQuestionType({ name: 'connect', label: 'Connect the diagram', ...Kit.type({
    name: 'connect',
    label: 'Connect the diagram',
    problem: (data) => attempt(() => Logic.nodesOf(data)),
    draw: drawDiagram,
    answered: (a) => Array.isArray(a.links) && a.links.length > 0,
    check: (data, a) => ({ ...Logic.gradeLinks(data, a.links), userText: arrowsText(a.links), correctText: arrowsText(Logic.parseLinks(data.links)) }),
    solution(data) {
      const links = Logic.parseLinks(data.links);
      const nodes = Logic.untangled(Logic.nodesOf(data), links);
      return `${diagram(nodes, ring(nodes.length), links, -1, 'right')}<div>${esc(arrowsText(links))}</div>`;
    },
    print(data) {
      const nodes = Logic.nodesOf(data);
      const links = Logic.parseLinks(data.links);
      const sheet = (boxes, arrows) => Kit.drawing(diagram(boxes, ring(boxes.length), arrows, -1), PAPER);
      return {
        blocks: [{ kind: 'note', text: 'Draw the arrows.' }, sheet(nodes, [])],
        answer: [{ kind: 'text', text: arrowsText(links) }, sheet(Logic.untangled(nodes, links), links)],
      };
    },
    editor: {
      initial: () => ({ links: [] }),
      draw(host, draft) {
        if (!draft.rows) {
          draft.rows = draft.links?.length ? Logic.parseLinks(draft.links).map(([from, to]) => ({ from, to })) : [{ from: '', to: '' }, { from: '', to: '' }];
          draft.extraText = (draft.extra || []).join(', ');
        }
        Kit.rows(host, draft.rows, {
          label: 'Arrows',
          hint: 'Type the box each arrow starts at and the box it points to. Use the same name for the same box.',
          add: 'Add arrow',
          // A new arrow usually carries on from the last one.
          blank: () => ({ from: draft.rows[draft.rows.length - 1]?.to || '', to: '' }),
          columns: [{ key: 'from', label: 'From', placeholder: 'From' }, { key: 'to', label: 'To', placeholder: 'To' }],
        });
        Kit.field(host, draft, 'extraText', 'Extra boxes that connect to nothing (optional)', { placeholder: 'Sunlight, Wind', hint: 'Separated by commas.' });
      },
      collect(draft) {
        const links = (draft.rows || []).filter((r) => String(r.from || '').trim() && String(r.to || '').trim()).map((r) => `${r.from.trim()} -> ${r.to.trim()}`);
        const data = { links };
        const extra = String(draft.extraText || '').split(',').map((s) => s.trim()).filter(Boolean);
        if (extra.length) data.extra = extra;
        const error = attempt(() => Logic.nodesOf(data));
        return error ? { error } : { data, answerText: arrowsText(Logic.parseLinks(data.links)) };
      },
    },
  }) });

  // ---------------------------------------------------------------- hidden labels
  const percent = (b) => `left:${Number(b.x)}%;top:${Number(b.y)}%;width:${Number(b.w)}%;height:${Number(b.h)}%`;
  const picture = (image, inner) => `<div class="study-essentials-picture"><img src="${esc(image)}" alt="Picture with hidden labels" draggable="false" />${inner}</div>`;
  const covers = (boxes, text = (b, i) => i + 1, cls = '') => boxes.map((b, i) => `<span class="study-essentials-cover ${cls}" style="${percent(b)}">${esc(text(b, i))}</span>`).join('');

  api.study.registerQuestionType({ name: 'labels', label: 'Hidden labels', ...Kit.type({
    name: 'labels',
    label: 'Hidden labels',
    problem: (data) => attempt(() => Logic.boxesOf(data)),
    draw(board, { data, answer, readOnly, onChange }) {
      const boxes = Logic.boxesOf(data);
      const texts = boxes.map((_, i) => answer?.texts?.[i] || '');
      board.innerHTML = `${picture(data.image, covers(boxes))}<div class="study-essentials-answers">${boxes.map((_, i) => `<label><span>${i + 1}</span><input class="input" data-i="${i}" value="${esc(texts[i])}" ${readOnly ? 'disabled' : ''} autocomplete="off" /></label>`).join('')}</div>`;
      board.querySelectorAll('[data-i]').forEach((input) => input.addEventListener('input', () => {
        texts[Number(input.dataset.i)] = input.value;
        onChange({ texts });
      }));
    },
    answered: (a) => Array.isArray(a.texts) && a.texts.some((t) => String(t).trim()),
    check(data, a) {
      const boxes = Logic.boxesOf(data);
      return { ...Logic.gradeLabels(data, a.texts), userText: boxes.map((_, i) => `${i + 1}. ${a.texts[i] || '-'}`).join('; '), correctText: boxes.map((b, i) => `${i + 1}. ${Logic.shown(b.label)}`).join('; ') };
    },
    solution: (data) => picture(data.image, covers(Logic.boxesOf(data), (b) => Logic.shown(b.label), 'is-open')),
    print(data) {
      const boxes = Logic.boxesOf(data);
      return {
        blocks: [
          { kind: 'picture', src: data.image, zones: boxes.map((b, i) => ({ x: b.x, y: b.y, w: b.w, h: b.h, label: String(i + 1) })) },
          { kind: 'rows', rows: boxes.map((_, i) => [String(i + 1), '']) },
        ],
        answer: [{ kind: 'rows', rows: boxes.map((b, i) => [String(i + 1), Logic.shown(b.label)]) }],
      };
    },
    editor: {
      initial: () => ({ image: '', boxes: [] }),
      ownPreview: true,
      draw: drawLabelEditor,
      collect(draft) {
        const data = { image: draft.image, boxes: (draft.boxes || []).map((b) => ({ x: b.x, y: b.y, w: b.w, h: b.h, label: String(b.label || '').trim() })) };
        if (!data.image) return { error: 'Choose a picture.' };
        const error = attempt(() => Logic.boxesOf(data));
        return error ? { error } : { data, answerText: data.boxes.map((b) => Logic.shown(b.label)).join(', ') };
      },
    },
  }) });

  /** A card holds 512 KB, so a chosen picture is scaled down until it fits comfortably. */
  function shrink(file, done) {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        for (const [side, quality] of [[1200, 0.85], [1000, 0.75], [800, 0.7], [600, 0.6]]) {
          const scale = Math.min(1, side / Math.max(img.width, img.height));
          canvas.width = Math.round(img.width * scale);
          canvas.height = Math.round(img.height * scale);
          const g = canvas.getContext('2d');
          g.fillStyle = '#fff';
          g.fillRect(0, 0, canvas.width, canvas.height);
          g.drawImage(img, 0, 0, canvas.width, canvas.height);
          const url = canvas.toDataURL('image/jpeg', quality);
          if (url.length < 380000) return done(url);
        }
        return done('', 'That picture is too large. Crop it and try again.');
      };
      img.onerror = () => done('', 'That file is not a picture.');
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  }

  function drawLabelEditor(host, draft) {
    draft.boxes ??= [];
    host.innerHTML = `<label class="study-essentials-field"><span class="field-label">Picture (a slide, a diagram, a screenshot)</span><input type="file" class="input" accept="image/*" /></label>
      <p class="study-essentials-hint">Drag across each label to cover it, then type what it says. Separate other accepted spellings with |.</p>
      <div class="study-essentials-stage"></div><div class="study-essentials-answers"></div>`;
    const stage = host.querySelector('.study-essentials-stage');
    const list = host.querySelector('.study-essentials-answers');
    const redraw = (problem = '') => {
      stage.innerHTML = problem ? `<p class="study-essentials-bad">${esc(problem)}</p>` : draft.image ? picture(draft.image, covers(draft.boxes)) : '';
      list.innerHTML = draft.boxes.map((b, i) => `<label><span>${i + 1}</span><input class="input" data-i="${i}" value="${esc(b.label || '')}" placeholder="What is under box ${i + 1}" /><button type="button" class="btn btn-ghost btn-sm" data-remove="${i}">Remove</button></label>`).join('');
    };
    redraw();
    host.querySelector('input[type="file"]').addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (file) {
        shrink(file, (url, problem) => {
          draft.image = url;
          draft.boxes = [];
          redraw(problem);
        });
      }
    });
    list.addEventListener('input', (e) => {
      const i = e.target.dataset.i;
      if (i !== undefined) draft.boxes[Number(i)].label = e.target.value;
    });
    list.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-remove]');
      if (!btn) return;
      draft.boxes.splice(Number(btn.dataset.remove), 1);
      redraw();
    });
    let start = null;
    const at = (e) => {
      const r = stage.querySelector('.study-essentials-picture').getBoundingClientRect();
      const clamp = (v) => Math.min(100, Math.max(0, v));
      return { x: clamp(((e.clientX - r.left) / (r.width || 1)) * 100), y: clamp(((e.clientY - r.top) / (r.height || 1)) * 100) };
    };
    stage.addEventListener('pointerdown', (e) => {
      if (!draft.image || draft.boxes.length >= 20 || !e.target.closest('.study-essentials-picture')) return;
      start = at(e);
      e.preventDefault();
    });
    stage.addEventListener('pointerup', (e) => {
      if (!start) return;
      const end = at(e);
      const box = { x: +Math.min(start.x, end.x).toFixed(1), y: +Math.min(start.y, end.y).toFixed(1), w: +Math.abs(end.x - start.x).toFixed(1), h: +Math.abs(end.y - start.y).toFixed(1), label: '' };
      start = null;
      if (box.w < 1.5 || box.h < 1.5) return;
      draft.boxes.push(box);
      redraw();
      list.querySelector(`[data-i="${draft.boxes.length - 1}"]`)?.focus();
    });
  }

  api.help.addPages([{
    id: 'study-essentials-help',
    title: 'Study Essentials',
    summary: 'Two question types for any subject.',
    icon: 'book',
    sections: [
      { id: 'connect', title: 'Connect the diagram', blocks: [['p', 'Click a box, then the box its arrow points to. Click an arrow to remove it, and drag boxes to tidy up. Every arrow has to be there, pointing the right way, and no others.']] },
      { id: 'labels', title: 'Hidden labels', blocks: [['p', 'Also known as image occlusion. Type what is under each numbered box. Capitals, punctuation and a final s do not matter.'], ['p', 'To make a card, choose a picture, drag across each label to cover it, and type what it says.']] },
      { id: 'cards', title: 'Making cards', blocks: [['p', 'In a Study Hub deck, add a card and choose one of the Study Essentials types. You can also ask an AI assistant connected to PolyKit to write them. Hidden labels needs a picture, which is easiest to add yourself.']] },
    ],
  }]);
});
