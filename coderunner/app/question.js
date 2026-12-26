// The question in practice, Exam Mode and the exam review. Code is only ever run by pressing a button; the main
// module reads the tests from the saved card, so the page sends nothing but the person's source.
(function attachCodeRunnerQuestion(global) {
  'use strict';

  const langs = () => global.CodeRunnerLanguages;
  const editorApi = () => global.CodeRunnerEditor;
  const api = () => global.CodeRunnerBridge || null;

  function escHtml(esc, v) {
    return esc(String(v ?? ''));
  }

  function codeBlock(value, language, esc) {
    const ed = editorApi();
    return ed ? ed.highlightBlockHtml(value, language) : `<pre class="coderunner-code-static"><code>${escHtml(esc, value)}</code></pre>`;
  }

  function exampleTests(card) {
    return (card.testCases || []).filter((t) => t.useAsExample && !t.hidden);
  }

  function renderExamplesTable(card, esc) {
    const ex = exampleTests(card);
    if (!ex.length) return '';
    const showCode = ex.some((t) => String(t.code || '').trim());
    const showStdin = ex.some((t) => String(t.stdin || '').trim());
    return `
      <div class="coderunner-section-label">For example</div>
      <table class="coderunner-table">
        <thead><tr>${showCode ? '<th>Test</th>' : ''}${showStdin ? '<th>Input</th>' : ''}<th>Result</th></tr></thead>
        <tbody>
          ${ex
            .map(
              (t) => `<tr>${showCode ? `<td>${codeBlock(t.code, card.language, esc)}</td>` : ''}${
                showStdin ? `<td><pre class="coderunner-pre">${escHtml(esc, t.stdin)}</pre></td>` : ''
              }<td><pre class="coderunner-pre">${escHtml(esc, t.expected)}</pre></td></tr>`
            )
            .join('')}
        </tbody>
      </table>`;
  }

  function metaLine(card, esc) {
    const total = (card.testCases || []).length;
    const hidden = (card.testCases || []).filter((t) => t.hidden).length;
    const label = langs() ? langs().languageLabel(card.language) : card.language;
    return `<div class="coderunner-meta"><span class="coderunner-lang">${escHtml(esc, label)}</span><span>${total} test${total === 1 ? '' : 's'}${
      hidden ? ` · ${hidden} hidden` : ''
    }</span><span>${Number(card.timeLimitSec || 5)} s limit</span></div>`;
  }

  // OS-specific install panel for a missing toolchain. `hint` comes from the main process and is already
  // tailored to this OS (winget on Windows, Homebrew on macOS); nothing here mentions the other OS.
  function renderToolchainHint(host, info, esc, { onRecheck, onCustom } = {}) {
    const hint = info.hint || {};
    const label = info.label || info.languageId || 'this language';
    const installerLabel = hint.installer === 'winget' ? 'Install with winget' : hint.installer === 'brew' ? 'Install with Homebrew' : '';
    host.classList.remove('hidden');
    host.innerHTML = `
      <div class="coderunner-hint" role="alert">
        <div class="coderunner-hint-title">${escHtml(esc, label)} isn't installed on this computer</div>
        <div class="coderunner-hint-body">${escHtml(esc, hint.summary || `PolyKit needs ${label} to check this question locally.`)}</div>
        ${hint.installCommand ? `<div class="coderunner-hint-cmd"><code>${escHtml(esc, hint.installCommand)}</code><button type="button" class="btn btn-sm" data-cr-copy>Copy</button></div>` : ''}
        <div class="wrap-flex coderunner-hint-actions">
          ${hint.docsUrl ? '<button type="button" class="btn btn-sm btn-primary" data-cr-docs>Open download page</button>' : ''}
          ${installerLabel && hint.canAutoInstall ? `<button type="button" class="btn btn-sm" data-cr-install>${escHtml(esc, installerLabel)}</button>` : ''}
          <button type="button" class="btn btn-sm" data-cr-recheck>Check again</button>
          <button type="button" class="btn btn-sm" data-cr-custom>Use my own compiler…</button>
        </div>
        <div class="coderunner-hint-status" aria-live="polite"></div>
      </div>`;
    const status = host.querySelector('.coderunner-hint-status');
    host.querySelector('[data-cr-copy]')?.addEventListener('click', async () => {
      try {
        await global.navigator.clipboard.writeText(hint.installCommand);
        status.textContent = 'Command copied.';
      } catch {
        status.textContent = 'Copy failed — select the command and copy it manually.';
      }
    });
    host.querySelector('[data-cr-docs]')?.addEventListener('click', () => api()?.openDocs?.(hint.docsUrl));
    host.querySelector('[data-cr-install]')?.addEventListener('click', async () => {
      const res = await api()?.install?.({ languageId: info.languageId }).catch(() => null);
      status.textContent = res?.message || (res?.success ? 'Installer started.' : 'Could not start the installer.');
    });
    host.querySelector('[data-cr-recheck]')?.addEventListener('click', async () => {
      status.textContent = 'Checking…';
      await api()?.detect?.({ refresh: true }).catch(() => null);
      if (onRecheck) onRecheck();
      else status.textContent = '';
    });
    host.querySelector('[data-cr-custom]')?.addEventListener('click', () => {
      if (onCustom) onCustom();
      else global.CodeRunnerSettings?.open();
    });
  }

  function renderAckNotice(host, esc, onAccept) {
    host.classList.remove('hidden');
    host.innerHTML = `
      <div class="coderunner-hint" role="alert">
        <div class="coderunner-hint-title">Run code on this computer?</div>
        <div class="coderunner-hint-body">PolyKit checks your answer by running it locally with your user account's permissions. There is no sandbox, so only run code you trust. Each run uses a temporary folder that is deleted afterwards, with a time limit and output cap.</div>
        <div class="wrap-flex coderunner-hint-actions"><button type="button" class="btn btn-sm btn-primary" data-cr-ack>I understand, run it</button></div>
      </div>`;
    host.querySelector('[data-cr-ack]')?.addEventListener('click', async () => {
      await api()?.acknowledge?.().catch(() => null);
      host.classList.add('hidden');
      host.innerHTML = '';
      onAccept();
    });
  }

  function renderResults(host, result, card, esc) {
    if (!result) {
      host.innerHTML = '';
      return;
    }
    if (result.status === 'compile_error') {
      host.innerHTML = `<div class="coderunner-banner is-bad">Compilation failed</div><pre class="coderunner-pre coderunner-stderr">${escHtml(esc, result.compileOutput || '')}</pre>`;
      return;
    }
    const rows = (result.results || [])
      .map((r, i) => {
        const ok = r.passed;
        const badge = `<span class="coderunner-badge ${ok ? 'is-ok' : 'is-bad'}">${ok ? '✓' : '✗'}</span>`;
        if (r.hidden) {
          return `<tr class="${ok ? 'is-ok' : 'is-bad'}"><td colspan="3">Hidden test ${i + 1}${r.timedOut ? ' (timed out)' : ''}</td><td>${badge}</td></tr>`;
        }
        const tc = (card.testCases || []).find((t) => t.id === r.id) || {};
        const input = tc.code || tc.stdin || '';
        const got = r.timedOut ? `${r.got || ''}\n[time limit exceeded]` : r.got;
        return `<tr class="${ok ? 'is-ok' : 'is-bad'}"><td>${input ? codeBlock(input, tc.code ? card.language : 'plain', esc) : '—'}</td><td><pre class="coderunner-pre">${escHtml(
          esc,
          r.expected
        )}</pre></td><td><pre class="coderunner-pre">${escHtml(esc, got)}</pre>${r.stderr ? `<pre class="coderunner-pre coderunner-stderr">${escHtml(esc, r.stderr)}</pre>` : ''}</td><td>${badge}</td></tr>`;
      })
      .join('');
    const all = result.passCount === result.total && result.total > 0;
    host.innerHTML = `
      <div class="coderunner-banner ${all ? 'is-ok' : 'is-bad'}">${all ? 'All tests passed' : `Passed ${result.passCount} of ${result.total} tests`}${
        result.scope === 'examples' ? ' (examples only)' : ''
      }</div>
      <table class="coderunner-table coderunner-results-table">
        <thead><tr><th>Test</th><th>Expected</th><th>Got</th><th></th></tr></thead>
        <tbody>${rows}</tbody>
      </table>`;
  }

  // Shared runner: handles acknowledgement, missing toolchains and errors. onResult gets the run's result, also when the
  // person first had to allow it or install a compiler.
  async function runCode({ card, source, scope, noticeHost, resultsHost, esc, setBusy, onResult = () => {} }) {
    const again = () => runCode({ card, source, scope, noticeHost, resultsHost, esc, setBusy, onResult });
    const cr = api();
    if (!cr) {
      noticeHost.classList.remove('hidden');
      noticeHost.innerHTML = '<div class="coderunner-hint">Local code checking is unavailable in this build.</div>';
      return;
    }
    setBusy(true);
    let res;
    try {
      res = await cr.run({ deckId: card.deckId || null, cardId: card.id, source, scope });
    } catch (err) {
      res = { success: false, message: String(err?.message || err) };
    } finally {
      setBusy(false);
    }
    if (res?.code === 'needs_ack') {
      renderAckNotice(noticeHost, esc, again);
      return;
    }
    if (!res?.success) {
      noticeHost.classList.remove('hidden');
      noticeHost.innerHTML = `<div class="coderunner-hint">${escHtml(esc, res?.message || 'Could not run the code.')}</div>`;
      return;
    }
    const result = res.result;
    if (result.status === 'toolchain_missing' || result.status === 'unsupported_language') {
      renderToolchainHint(noticeHost, result.toolchain || { languageId: card.language, label: card.language }, esc, { onRecheck: again });
      resultsHost.innerHTML = '';
      return;
    }
    noticeHost.classList.add('hidden');
    noticeHost.innerHTML = '';
    renderResults(resultsHost, { ...result, scope }, card, esc);
    onResult(result);
  }

  function ratingForRatio(ratio) {
    if (ratio >= 1) return 3;
    if (ratio >= 0.5) return 2;
    return 1;
  }

  function render(q, deps) {
    const { stage, headerHtml, examAnswers, userAns, updateExamProgress, helpers } = q;
    const card = global.CodeRunnerModel.view(q.card);
    const { isExam, isReview } = q;
    const { recordSessionAccuracy, revealPracticeCard } = helpers || {};
    const { esc, hydrateMedia } = deps;
    const ed = editorApi();
    const checkKey = /^Mac/.test(global.navigator.platform || '') ? '⌘+Enter' : 'Ctrl+Enter';

    if (isReview) {
      const code = String(userAns ?? '');
      stage.innerHTML = `
        ${headerHtml}
        <div class="coderunner-q">
          ${metaLine(card, esc)}
          <div class="coderunner-section-label">Your answer</div>
          ${code.trim() ? codeBlock(code, card.language, esc) : '<div class="coderunner-empty">No answer entered</div>'}
          ${card.sampleAnswer ? `<div class="coderunner-section-label">Sample answer</div>${codeBlock(card.sampleAnswer, card.language, esc)}` : ''}
          ${code.trim() ? '<div class="wrap-flex coderunner-toolbar"><button type="button" class="btn btn-sm" data-cr-review-run>Run all tests</button></div>' : ''}
          <div class="coderunner-notice hidden"></div>
          <div class="coderunner-results"></div>
        </div>`;
      hydrateMedia(stage);
      const btn = stage.querySelector('[data-cr-review-run]');
      btn?.addEventListener('click', () =>
        runCode({
          card,
          source: code,
          scope: 'all',
          noticeHost: stage.querySelector('.coderunner-notice'),
          resultsHost: stage.querySelector('.coderunner-results'),
          esc,
          setBusy: (b) => {
            btn.disabled = b;
            btn.textContent = b ? 'Running…' : 'Run all tests';
          },
        })
      );
      return true;
    }

    const initial = isExam ? String(examAnswers?.get(card.id) ?? card.answerPreload ?? '') : String(card.answerPreload || '');
    stage.innerHTML = `
      ${headerHtml}
      <div class="coderunner-q">
        ${metaLine(card, esc)}
        ${renderExamplesTable(card, esc)}
        <div class="coderunner-section-label">Answer</div>
        <div class="coderunner-editor-host"></div>
        <div class="wrap-flex coderunner-toolbar">
          <button type="button" class="btn btn-sm" data-cr-run>Run examples</button>
          <button type="button" class="btn btn-sm btn-primary" data-cr-check>Check</button>
          <button type="button" class="btn btn-sm" data-cr-reset>Reset</button>
          ${isExam ? '' : '<button type="button" class="btn btn-sm" id="btn-practice-reveal">Show answer</button>'}
          <span class="coderunner-kbd-hint">${escHtml(esc, checkKey)} to check</span>
        </div>
        <div class="coderunner-notice hidden"></div>
        <div class="coderunner-results"></div>
        <div id="study-q-feedback" class="hidden study-feedback-box"></div>
      </div>`;
    hydrateMedia(stage);

    const host = stage.querySelector('.coderunner-editor-host');
    const noticeHost = stage.querySelector('.coderunner-notice');
    const resultsHost = stage.querySelector('.coderunner-results');
    const runBtn = stage.querySelector('[data-cr-run]');
    const checkBtn = stage.querySelector('[data-cr-check]');
    let editor = null;
    let textarea = null;
    const getSource = () => (editor ? editor.getValue() : textarea?.value || '');
    const onChange = (v) => {
      if (isExam) {
        examAnswers?.set(card.id, v);
        updateExamProgress?.();
      }
    };

    const doCheck = async () => {
      if (!checkBtn || checkBtn.disabled) return;
      await runCode({
        card,
        source: getSource(),
        scope: 'all',
        noticeHost,
        resultsHost,
        esc,
        setBusy: (b) => {
          checkBtn.disabled = b;
          if (runBtn) runBtn.disabled = b;
          checkBtn.textContent = b ? 'Checking…' : 'Check';
        },
        onResult(result) {
          if (isExam) return;
          const ratio = result.total ? result.passCount / result.total : 0;
          recordSessionAccuracy?.(ratio >= 1);
          revealSample(true);
          revealPracticeCard?.(q.card, ratingForRatio(ratio));
        },
      });
    };

    if (ed) {
      editor = ed.create(host, {
        value: initial,
        language: card.language,
        onChange,
        onRunShortcut: doCheck,
        ariaLabel: `${langs() ? langs().languageLabel(card.language) : 'Code'} answer`,
      });
    } else {
      host.innerHTML = `<textarea class="input mono coderunner-fallback" rows="12" spellcheck="false">${escHtml(esc, initial)}</textarea>`;
      textarea = host.querySelector('textarea');
      textarea.addEventListener('input', () => onChange(textarea.value));
    }

    function revealSample(afterCheck) {
      const fb = stage.querySelector('#study-q-feedback');
      if (!fb) return;
      fb.classList.remove('hidden');
      fb.innerHTML = `${card.sampleAnswer ? `<strong>Sample answer</strong>${codeBlock(card.sampleAnswer, card.language, esc)}` : `<strong>${afterCheck ? 'No sample answer stored for this question.' : 'No sample answer stored — compare with the tests above.'}</strong>`}${
        card.explanation ? `<div class="coderunner-explanation">${escHtml(esc, card.explanation)}</div>` : ''
      }`;
      stage.querySelector('#btn-practice-reveal')?.classList.add('hidden');
    }

    runBtn?.addEventListener('click', () =>
      runCode({
        card,
        source: getSource(),
        scope: 'examples',
        noticeHost,
        resultsHost,
        esc,
        setBusy: (b) => {
          runBtn.disabled = b;
          if (checkBtn) checkBtn.disabled = b;
          runBtn.textContent = b ? 'Running…' : 'Run examples';
        },
      })
    );
    checkBtn?.addEventListener('click', doCheck);
    stage.querySelector('[data-cr-reset]')?.addEventListener('click', () => {
      if (editor) editor.setValue(card.answerPreload || '');
      else if (textarea) textarea.value = card.answerPreload || '';
      onChange(getSource());
      resultsHost.innerHTML = '';
    });
    stage.querySelector('#btn-practice-reveal')?.addEventListener('click', () => {
      revealSample(false);
      revealPracticeCard?.(q.card, 3);
    });
    return true;
  }

  global.CodeRunnerUi = { render, renderToolchainHint, renderResults, codeBlock, ratingForRatio };
})(window);
