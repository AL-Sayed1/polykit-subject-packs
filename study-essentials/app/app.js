// Study Essentials: four Study Hub question types for any subject.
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
  const textarea = (host, draft, key, label, placeholder) => {
    const wrap = host.ownerDocument.createElement('label');
    wrap.className = 'study-essentials-field';
    wrap.innerHTML = `<span>${esc(label)}</span><textarea class="textarea" rows="5" placeholder="${esc(placeholder)}"></textarea>`;
    const input = wrap.querySelector('textarea');
    input.value = draft[key] || '';
    input.addEventListener('input', () => { draft[key] = input.value; });
    host.appendChild(wrap);
  };

  // ---------------------------------------------------------------- connect the diagram
  const W = 640;
  const H = 400;
  const BOX_W = 128;
  const BOX_H = 38;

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
      const label = name.length > 19 ? `${name.slice(0, 18)}…` : name;
      return `<g data-node="${i}"><title>${esc(name)}</title><rect x="${x - BOX_W / 2}" y="${y - BOX_H / 2}" width="${BOX_W}" height="${BOX_H}" rx="8" class="study-essentials-node${i === picked ? ' is-picked' : ''}" /><text x="${x}" y="${y + 4}" text-anchor="middle" font-size="12">${esc(label)}</text></g>`;
    }).join('');
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Diagram">${boxes}${arrows}</svg>`;
  }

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
      const nodes = Logic.nodesOf(data);
      return `${diagram(nodes, ring(nodes.length), Logic.parseLinks(data.links), -1, 'right')}<div>${esc(arrowsText(Logic.parseLinks(data.links)))}</div>`;
    },
    editor: {
      initial: () => ({ links: [] }),
      draw(host, draft) {
        draft.linksText ??= (draft.links || []).join('\n');
        draft.extraText ??= (draft.extra || []).join(', ');
        textarea(host, draft, 'linksText', 'Arrows, one per line', 'Evaporation -> Condensation\nCondensation -> Rain');
        Kit.field(host, draft, 'extraText', 'Extra boxes that connect to nothing (optional, separated by commas)');
      },
      collect(draft) {
        const data = { links: lines(draft.linksText) };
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
    editor: {
      initial: () => ({ image: '', boxes: [] }),
      draw: drawLabelEditor,
      collect(draft) {
        const data = { image: draft.image, boxes: (draft.boxes || []).map((b) => ({ x: b.x, y: b.y, w: b.w, h: b.h, label: String(b.label || '').trim() })) };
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
    host.innerHTML = `<label class="study-essentials-field"><span>Picture (a slide, a diagram, a screenshot)</span><input type="file" class="input" accept="image/*" /></label>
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

  // ---------------------------------------------------------------- list them all
  api.study.registerQuestionType({ name: 'list', label: 'List them all', ...Kit.type({
    name: 'list',
    label: 'List them all',
    problem: (data) => attempt(() => Logic.listOf(data)),
    draw(board, { data, answer, readOnly, onChange }) {
      const { items, need } = Logic.listOf(data);
      board.innerHTML = `<p class="study-essentials-hint">One per line, in any order. ${need < items.length ? `Name any ${need} of ${items.length}.` : `There are ${items.length}.`}</p>
        <textarea class="textarea study-essentials-list" rows="${Math.min(10, need + 1)}" ${readOnly ? 'disabled' : ''} aria-label="Your list"></textarea>`;
      const input = board.querySelector('textarea');
      input.value = (answer?.typed || []).join('\n');
      input.addEventListener('input', () => onChange({ typed: input.value.split('\n') }));
    },
    answered: (a) => Array.isArray(a.typed) && a.typed.some((t) => String(t).trim()),
    check: (data, a) => ({ ...Logic.gradeList(data, a.typed), userText: a.typed.map((t) => t.trim()).filter(Boolean).join(', '), correctText: Logic.listOf(data).items.map(Logic.shown).join(', ') }),
    solution: (data) => `<ul>${Logic.listOf(data).items.map((i) => `<li>${esc(Logic.shown(i))}</li>`).join('')}</ul>`,
    editor: {
      initial: () => ({ items: [] }),
      draw(host, draft) {
        draft.itemsText ??= (draft.items || []).join('\n');
        textarea(host, draft, 'itemsText', 'Items, one per line. Separate other accepted spellings with |', 'Product\nPrice\nPlace\nPromotion');
        Kit.field(host, draft, 'need', 'How many must be named (empty for all)', { type: 'number' });
      },
      collect(draft) {
        const data = { items: lines(draft.itemsText) };
        if (draft.need > 0) data.need = draft.need;
        const error = attempt(() => Logic.listOf(data));
        return error ? { error } : { data, answerText: data.items.map(Logic.shown).join(', ') };
      },
    },
  }) });

  // ---------------------------------------------------------------- highlight the text
  const passage = (words, cls) => `<div class="study-essentials-passage">${words.map((w, i) => `<button type="button" class="study-essentials-word ${cls(i)}" data-word="${i}">${esc(w.text)}</button>${w.br ? '<br />' : ' '}`).join('')}</div>`;

  api.study.registerQuestionType({ name: 'highlight', label: 'Highlight the text', ...Kit.type({
    name: 'highlight',
    label: 'Highlight the text',
    problem: (data) => attempt(() => Logic.parseMarked(data.text)),
    draw(board, { data, answer, readOnly, onChange }) {
      const { words } = Logic.parseMarked(data.text);
      const chosen = new Set(answer?.picked || []);
      board.innerHTML = `${readOnly ? '' : '<p class="study-essentials-hint">Click words to highlight them, or drag across several.</p>'}${passage(words, (i) => (chosen.has(i) ? 'is-picked' : ''))}`;
      if (readOnly) return;
      let painting = null;
      let painted = false;
      const set = (el, on) => {
        const i = Number(el.dataset.word);
        if (chosen.has(i) === on) return;
        if (on) chosen.add(i);
        else chosen.delete(i);
        el.classList.toggle('is-picked', on);
        el.setAttribute('aria-pressed', String(on));
        onChange({ picked: [...chosen].sort((a, b) => a - b) });
      };
      const box = board.querySelector('.study-essentials-passage');
      // A drag paints; a single click (mouse or keyboard) toggles. `painted` stops a drag's click from undoing it.
      let first = null;
      box.addEventListener('pointerdown', (e) => {
        first = e.target.closest('[data-word]');
        painted = false;
        painting = first ? !chosen.has(Number(first.dataset.word)) : null;
      });
      box.addEventListener('pointerover', (e) => {
        const word = e.target.closest('[data-word]');
        if (painting === null || !word || word === first || !e.buttons) return;
        painted = true;
        set(first, painting);
        set(word, painting);
      });
      box.addEventListener('pointerup', () => { painting = null; });
      box.addEventListener('click', (e) => {
        const word = e.target.closest('[data-word]');
        if (word && !painted) set(word, !chosen.has(Number(word.dataset.word)));
        painted = false;
      });
    },
    answered: (a) => Array.isArray(a.picked) && a.picked.length > 0,
    check(data, a) {
      const { words, phrases } = Logic.parseMarked(data.text);
      const text = (list) => list.map((i) => words[i]?.text).filter(Boolean).join(' ');
      return { ...Logic.gradeHighlight(data, a.picked), userText: text(a.picked), correctText: phrases.map(text).join('; ') };
    },
    solution(data) {
      const { words, phrases } = Logic.parseMarked(data.text);
      const target = new Set(phrases.flat());
      return passage(words, (i) => (target.has(i) ? 'is-right' : ''));
    },
    editor: {
      initial: () => ({ text: '' }),
      draw(host, draft) {
        textarea(host, draft, 'text', 'Passage, with [[double brackets]] around what should be highlighted', 'The cell uses [[mitochondria]] to release energy.');
      },
      collect(draft) {
        const data = { text: String(draft.text || '').trim() };
        const error = attempt(() => Logic.parseMarked(data.text));
        if (error) return { error };
        const { words, phrases } = Logic.parseMarked(data.text);
        return { data, answerText: phrases.map((p) => p.map((i) => words[i].text).join(' ')).join('; ') };
      },
    },
  }) });

  api.help.addPages([{
    id: 'study-essentials-help',
    title: 'Study Essentials',
    summary: 'Four question types for any subject.',
    icon: 'book',
    sections: [
      { id: 'connect', title: 'Connect the diagram', blocks: [['p', 'Click a box, then the box its arrow points to. Click an arrow to remove it, and drag boxes to tidy up. Every arrow has to be there, pointing the right way, and no others.']] },
      { id: 'labels', title: 'Hidden labels', blocks: [['p', 'Type what is under each numbered box. Capitals, punctuation and a final s do not matter.'], ['p', 'To make a card, choose a picture, drag across each label to cover it, and type what it says.']] },
      { id: 'list', title: 'List them all', blocks: [['p', 'Type one item per line, in any order. The result shows how many you got. A line that is not on the list is forgiven once or twice, so guessing everything does not pass.']] },
      { id: 'highlight', title: 'Highlight the text', blocks: [['p', 'Click words, or drag across them. Each wanted phrase needs most of its words, with little or nothing extra.'], ['p', 'To make a card, paste a passage and put [[double brackets]] around what should be highlighted.']] },
      { id: 'cards', title: 'Making cards', blocks: [['p', 'In a Study Hub deck, add a card and choose one of the Study Essentials types. You can also ask an AI assistant connected to PolyKit to write them. Hidden labels needs a picture, which is easiest to add yourself.']] },
    ],
  }]);
});
