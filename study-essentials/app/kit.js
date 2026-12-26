// Shared by every pack (edit kit/kit.js, then run `node tools/build.js`; each pack's app/kit.js is a copy).
// One question type = how to draw an answer, how to check it by rule, and how to edit a card. The kit does the three
// Study Hub modes (practice, Exam Mode, review), grading and the card editor around that.
//
// spec: {
//   name, label,
//   problem(data) -> '' or why the card cannot be asked,
//   draw(board, { data, answer, readOnly, onChange(answer) }),   answer is null until the person does something
//   answered(answer, data) -> boolean,
//   check(data, answer) -> { right, userText, correctText, note? },
//   solution(data) -> HTML of the right answer (already escaped),
//   editor: {
//     initial() -> draft, draw(host, draft), collect(draft) -> { data, answerText } | { error },
//     preview?(data) -> HTML (default: solution), ownPreview?: true when draw() already shows the result,
//   },
// }
(function attachKit(root) {
  'use strict';

  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);
  const parse = (value) => {
    if (value && typeof value === 'object') return value;
    try {
      return JSON.parse(value);
    } catch {
      return null;
    }
  };
  const dataOf = (card) => (card && card.data && typeof card.data === 'object' ? card.data : {});

  function definition(spec) {
    let draft = spec.editor.initial();
    let editorHost = null;

    const result = (card, saved) => {
      const answer = parse(saved);
      const data = dataOf(card);
      if (spec.problem(data) || !answer || !spec.answered(answer, data)) {
        return { right: false, userText: 'No answer', correctText: card.answerText || '' };
      }
      return spec.check(data, answer);
    };

    function render(q) {
      const data = dataOf(q.card);
      q.stage.innerHTML = `${q.headerHtml || ''}<div class="study-essentials-q">
        <div class="study-essentials-board"></div>
        <div class="study-essentials-actions"></div>
        <div class="study-essentials-feedback" role="status" aria-live="polite"></div>
      </div>`;
      const board = q.stage.querySelector('.study-essentials-board');
      const actions = q.stage.querySelector('.study-essentials-actions');
      const feedback = q.stage.querySelector('.study-essentials-feedback');
      const problem = spec.problem(data);
      if (problem) {
        feedback.innerHTML = `<p class="study-essentials-bad">This card cannot be asked: ${esc(problem)}</p>`;
        return true;
      }
      const show = (res, withSolution) => {
        const head = res ? `<p class="${res.right ? 'study-essentials-good' : 'study-essentials-bad'}">${res.right ? 'Correct' : 'Not yet'}${res.note ? `: ${esc(res.note)}` : ''}</p>` : '';
        const solution = withSolution ? `<div class="study-essentials-solution"><strong>Answer</strong>${spec.solution(data)}</div>` : '';
        const explain = withSolution && q.card.explanation ? `<p>${esc(q.card.explanation)}</p>` : '';
        feedback.innerHTML = head + solution + explain;
        if (withSolution && !q.isReview) feedback.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
      };

      if (q.isReview) {
        const answer = parse(q.userAns);
        spec.draw(board, { data, answer, readOnly: true, onChange() {} });
        show(result(q.card, answer), true);
        return true;
      }

      if (q.isExam) {
        spec.draw(board, {
          data,
          answer: parse(q.examAnswers.get(q.card.id)),
          readOnly: false,
          onChange(answer) {
            q.examAnswers.set(q.card.id, JSON.stringify(answer));
            q.updateExamProgress?.();
          },
        });
        return true;
      }

      let current = null;
      let done = false;
      actions.innerHTML = '<button type="button" class="btn btn-primary study-essentials-check">Check Answer</button><button type="button" class="btn btn-ghost study-essentials-reveal">Show Answer</button>';
      const check = actions.querySelector('.study-essentials-check');
      const reveal = actions.querySelector('.study-essentials-reveal');
      const finish = () => {
        done = true;
        check.disabled = true;
        reveal.disabled = true;
        spec.draw(board, { data, answer: current, readOnly: true, onChange() {} });
      };
      spec.draw(board, { data, answer: null, readOnly: false, onChange(answer) { current = answer; } });
      check.addEventListener('click', () => {
        if (done) return;
        if (!current || !spec.answered(current, data)) {
          feedback.innerHTML = '<p class="study-essentials-bad">Give an answer first.</p>';
          return;
        }
        const res = spec.check(data, current);
        finish();
        show(res, !res.right);
        q.helpers.recordSessionAccuracy?.(res.right);
        q.helpers.revealPracticeCard?.(q.card, res.right ? 3 : 1);
      });
      reveal.addEventListener('click', () => {
        if (done) return;
        finish();
        show(null, true);
        // An untouched board says nothing next to a drawn answer.
        board.hidden = !(current && spec.answered(current, data)) && Boolean(feedback.querySelector('.study-essentials-solution svg, .study-essentials-solution img'));
        q.helpers.revealPracticeCard?.(q.card, 3);
      });
      return true;
    }

    return {
      ...(spec.print ? {
        print(card) {
          const data = dataOf(card);
          if (spec.problem(data)) return { blocks: [{ kind: 'lines', count: 6 }], answer: [{ kind: 'text', text: card.answerText || '' }] };
          return spec.print(data, card);
        },
      } : {}),
      name: spec.name,
      label: spec.label,
      render,
      isAnswered: (card, saved) => {
        const answer = parse(saved);
        return Boolean(answer) && spec.answered(answer, dataOf(card));
      },
      grade: (card, saved) => {
        const res = result(card, saved);
        return { kind: res.right ? 'correct' : 'wrong', userText: res.userText, correctText: res.correctText };
      },
      editor: {
        // PolyKit hands every card being edited to every editor, so take only this type's.
        populate(card) {
          draft = card && String(card.type).endsWith(`:${spec.name}`) && card.data ? JSON.parse(JSON.stringify(card.data)) : spec.editor.initial();
          editorHost = null;
        },
        render(host) {
          editorHost = host;
          host.innerHTML = '<div class="study-essentials-editor"><div class="study-essentials-fields"></div><div class="study-essentials-preview" aria-live="polite"></div></div>';
          const root_ = host.querySelector('.study-essentials-editor');
          const preview = host.querySelector('.study-essentials-preview');
          spec.editor.draw(host.querySelector('.study-essentials-fields'), draft);
          let shown = '';
          // Says what is still missing, or shows the card's answer, as the person types.
          const update = () => {
            const out = spec.editor.collect(draft);
            let html;
            if (out.error) html = `<p class="study-essentials-hint">Still needed: ${esc(out.error)}</p>`;
            else if (spec.editor.ownPreview) html = '<p class="study-essentials-good">Ready to save.</p>';
            else html = `<span class="field-label">Preview of the answer</span><div class="study-essentials-solution">${(spec.editor.preview || spec.solution)(out.data)}</div>`;
            if (html !== shown) {
              preview.innerHTML = html;
              shown = html;
            }
          };
          for (const type of ['input', 'change', 'click', 'pointerup']) root_.addEventListener(type, () => setTimeout(update, 0));
          update();
        },
        collect(card) {
          if (!editorHost) return { error: 'Open the card fields first.' };
          const out = spec.editor.collect(draft);
          if (out.error) return { error: out.error };
          return { ...card, data: out.data, answerText: out.answerText };
        },
      },
    };
  }

  /** An SVG for a printed deck. It is shown there as a picture, so its look has to be inside it. */
  function drawing(svg, css = '') {
    const [, , w, h] = String(svg.match(/viewBox="([^"]+)"/)?.[1] || '0 0 640 400').split(/\s+/).map(Number);
    const sized = svg.replace('<svg', `<svg width="640" height="${Math.round((640 * h) / w)}"`);
    return { kind: 'drawing', svg: sized.replace('>', `><style>text{font-family:sans-serif;fill:#111}${css}</style>`) };
  }
  /** An empty frame to draw in by hand. */
  const space = (height = 260) => drawing(`<svg viewBox="0 0 640 ${height}"><rect x="1" y="1" width="638" height="${height - 2}" rx="8" fill="none" stroke="#999" stroke-dasharray="6 5" /></svg>`);

  const element = (host, tag, className, html = '') => {
    const el = host.ownerDocument.createElement(tag);
    el.className = className;
    el.innerHTML = html;
    host.appendChild(el);
    return el;
  };
  const control = ({ type = 'text', placeholder = '', options = null }) => (options
    ? `<select class="select">${options.map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join('')}</select>`
    : type === 'area'
      ? `<textarea class="textarea" rows="5" placeholder="${esc(placeholder)}"></textarea>`
      : `<input class="input" type="${esc(type)}" ${type === 'number' ? 'step="any"' : ''} placeholder="${esc(placeholder)}" />`);
  const bind = (input, target, key, type) => {
    input.value = target[key] ?? (input.tagName === 'SELECT' ? input.options[0].value : '');
    const save = () => { target[key] = type === 'number' && input.value !== '' ? Number(input.value) : input.value; };
    if (input.tagName === 'SELECT') save();
    input.addEventListener('input', save);
    input.addEventListener('change', save);
  };

  /** A captioned input, select or textarea (type 'area') bound to draft[key], with an optional line of help. */
  function field(host, draft, key, label, options = {}) {
    const wrap = element(host, 'label', 'study-essentials-field', `<span class="field-label">${esc(label)}</span>${control(options)}${options.hint ? `<span class="study-essentials-hint">${esc(options.hint)}</span>` : ''}`);
    const input = wrap.querySelector('input, select, textarea');
    bind(input, draft, key, options.type);
    return input;
  }

  /** A row of related fields, side by side. */
  const grid = (host) => element(host, 'div', 'study-builder-grid');

  /** An editable list of objects: one line per item, with a button to add and to remove. Changes `list` in place. */
  function rows(host, list, { label, columns, add, hint = '', blank = () => ({}) }) {
    const wrap = element(host, 'div', 'study-essentials-rows', `<span class="field-label">${esc(label)}</span>${hint ? `<span class="study-essentials-hint">${esc(hint)}</span>` : ''}<div class="study-essentials-lines"></div><button type="button" class="btn btn-sm study-essentials-add">+ ${esc(add)}</button>`);
    const lines = wrap.querySelector('.study-essentials-lines');
    const draw = () => {
      lines.innerHTML = '';
      list.forEach((item, i) => {
        const line = element(lines, 'div', 'study-essentials-line', `${columns.map((c) => control(c)).join('')}<button type="button" class="btn btn-ghost btn-sm" aria-label="Remove line ${i + 1}">✕</button>`);
        line.querySelectorAll('input, select').forEach((input, k) => {
          input.setAttribute('aria-label', `${columns[k].label} ${i + 1}`);
          bind(input, item, columns[k].key, columns[k].type);
        });
        line.querySelector('button').addEventListener('click', () => {
          list.splice(i, 1);
          draw();
        });
      });
    };
    wrap.querySelector('.study-essentials-add').addEventListener('click', () => {
      list.push(blank());
      draw();
      lines.lastElementChild.querySelector('input, select').focus();
    });
    draw();
  }

  /** Where a pointer is, in an SVG's own viewBox units. */
  function svgPoint(e, svg) {
    // The screen matrix is exact however the picture is sized; the box arithmetic is for places that have none.
    const matrix = svg.getScreenCTM?.();
    if (matrix && root.DOMPoint) {
      const p = new root.DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse());
      return { x: p.x, y: p.y };
    }
    const r = svg.getBoundingClientRect();
    const box = String(svg.getAttribute('viewBox') || '0 0 100 100').split(/\s+/).map(Number);
    if (!r.width || !r.height) return { x: Number(e.clientX) || 0, y: Number(e.clientY) || 0 };
    return { x: box[0] + ((e.clientX - r.left) / r.width) * box[2], y: box[1] + ((e.clientY - r.top) / r.height) * box[3] };
  }

  root.StudyEssentialsKit = {
    esc,
    field,
    grid,
    rows,
    svgPoint,
    drawing,
    space,
    type: definition,
  };
})(window);
