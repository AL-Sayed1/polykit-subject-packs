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
//   editor: { initial() -> draft, draw(host, draft), collect(draft) -> { data, answerText } | { error } },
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
        q.helpers.revealPracticeCard?.(q.card, 3);
      });
      return true;
    }

    return {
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
          host.innerHTML = '<div class="study-essentials-editor"></div>';
          spec.editor.draw(host.querySelector('.study-essentials-editor'), draft);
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

  /** A labelled input bound to draft[key]. */
  function field(host, draft, key, label, { placeholder = '', type = 'text', options = null } = {}) {
    const wrap = host.ownerDocument.createElement('label');
    wrap.className = 'study-essentials-field';
    wrap.innerHTML = options
      ? `<span>${esc(label)}</span><select class="select">${options.map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join('')}</select>`
      : `<span>${esc(label)}</span><input class="input" type="${esc(type)}" placeholder="${esc(placeholder)}" />`;
    const input = wrap.querySelector(options ? 'select' : 'input');
    input.value = draft[key] ?? (options ? options[0][0] : '');
    const save = () => { draft[key] = type === 'number' && input.value !== '' ? Number(input.value) : input.value; };
    if (options) save();
    input.addEventListener('input', save);
    input.addEventListener('change', save);
    host.appendChild(wrap);
    return input;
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
    svgPoint,
    type: definition,
  };
})(window);
