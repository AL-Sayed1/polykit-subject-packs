// Settings → Study → CodeRunner: the compilers found on this computer, and custom ones. Nothing is detected (which
// runs `<tool> --version`) until the person opens the panel.
(function attachCodeRunnerSettings(global) {
  'use strict';

  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const api = () => global.CodeRunnerBridge || null;

  let panel = null; // <details>, collapsed until the user expands it
  let root = null; // body inside the panel
  let mounted = false;
  let customs = [];
  let editing = null; // index into customs, or -1 for new
  let typed = null; // the form as last typed, so a refused save does not empty it

  const blankCustom = () => ({ id: '', label: '', highlight: 'plain', fileName: 'main.txt', compile: '', run: '', functionTemplate: '' });

  function exampleRun() {
    return /^Mac/.test(global.navigator.platform || '') ? '/opt/homebrew/bin/fpc {file} -o{exe}' : 'C:\\FPC\\bin\\i386-win32\\fpc.exe {file} -o{exe}';
  }

  let lastDetected = null;

  function render(detected, message = '') {
    if (!root) return;
    lastDetected = detected;
    const L = global.CodeRunnerLanguages;
    const rows = (detected?.languages || [])
      .map(
        (l) => `<tr>
          <td>${esc(l.label)}${l.custom ? ' <span class="coderunner-tag">custom</span>' : ''}</td>
          <td>${l.available ? `<span class="coderunner-badge is-ok">✓</span> ${esc(l.version || 'installed')}` : '<span class="coderunner-badge is-bad">✗</span> Not installed'}</td>
          <td>${l.available ? `<code class="coderunner-cmd">${esc(l.command || '')}</code>` : `<button type="button" class="btn btn-xs" data-cr-help="${esc(l.id)}">How to install</button>`}</td>
        </tr>`
      )
      .join('');
    const famOptions = (sel) =>
      [['plain', 'Plain text'], ...(L ? L.LANGUAGES.map((x) => [x.id, x.label]) : [])]
        .map(([v, label]) => `<option value="${esc(v)}" ${v === sel ? 'selected' : ''}>${esc(label)}</option>`)
        .join('');
    const form = editing === null ? '' : (() => {
      const c = typed || (editing >= 0 ? customs[editing] : blankCustom());
      return `
        <div class="coderunner-custom-form" data-cr-form>
          <div class="coderunner-ed-row">
            <label><span class="field-label">Language id</span><input class="input mono" data-k="id" value="${esc(c.id)}" placeholder="pascal" /></label>
            <label><span class="field-label">Name</span><input class="input" data-k="label" value="${esc(c.label)}" placeholder="Free Pascal" /></label>
            <label><span class="field-label">Syntax colouring</span><select class="input" data-k="highlight">${famOptions(c.highlight)}</select></label>
            <label><span class="field-label">Source file name</span><input class="input mono" data-k="fileName" value="${esc(c.fileName)}" placeholder="main.pas" /></label>
          </div>
          <label><span class="field-label">Compile command (optional)</span><input class="input mono" data-k="compile" value="${esc(c.compile)}" placeholder="${esc(exampleRun())}" /></label>
          <label><span class="field-label">Run command</span><input class="input mono" data-k="run" value="${esc(c.run)}" placeholder="{exe}" /></label>
          <label><span class="field-label">Function template (optional — {{ANSWER}} and {{TEST}} placeholders)</span><textarea class="input mono" rows="3" data-k="functionTemplate" spellcheck="false">${esc(c.functionTemplate)}</textarea></label>
          <div class="coderunner-hint-body">Placeholders: <code>{file}</code> source path, <code>{dir}</code> temp folder, <code>{exe}</code> output program, <code>{stem}</code> file name without extension, <code>{class}</code> Java-style class name. Commands run directly (no shell), with arguments split on spaces; wrap arguments containing spaces in double quotes.</div>
          <div class="wrap-flex"><button type="button" class="btn btn-sm btn-primary" data-cr-save>Save toolchain</button><button type="button" class="btn btn-sm" data-cr-cancel>Cancel</button></div>
        </div>`;
    })();
    root.innerHTML = `
      <div class="coderunner-hint-body">CodeRunner questions are checked on this computer with the compilers and interpreters you have installed. Code runs with your user account's permissions in a temporary folder with a time limit.</div>
      <div class="wrap-flex"><button type="button" class="btn btn-sm" data-cr-detect>${detected ? 'Check again' : 'Detect installed compilers'}</button></div>
      ${message ? `<div class="coderunner-status" aria-live="polite">${esc(message)}</div>` : ''}
      ${detected ? `<table class="coderunner-table"><thead><tr><th>Language</th><th>Status</th><th></th></tr></thead><tbody>${rows}</tbody></table>` : ''}
      <div class="coderunner-help-host hidden"></div>
      <div class="coderunner-ed-tests-head"><span class="field-label">Custom toolchains</span><button type="button" class="btn btn-sm" data-cr-new>+ Add toolchain</button></div>
      <div class="coderunner-custom-list">
        ${customs.length ? customs.map((c, i) => `<div class="coderunner-custom-item"><span><strong>${esc(c.label || c.id)}</strong> <code>${esc(c.id)}</code></span><span class="wrap-flex"><button type="button" class="btn btn-xs" data-cr-edit="${i}">Edit</button><button type="button" class="btn btn-xs btn-danger" data-cr-del="${i}">Remove</button></span></div>`).join('') : '<div class="coderunner-empty">No custom toolchains. Add one to grade a language PolyKit doesn\'t know, or to use a specific compiler.</div>'}
      </div>
      ${form}`;
    wire(detected);
  }

  async function persist(next, detected) {
    const res = await api()?.saveToolchains?.(next).catch((e) => ({ success: false, message: String(e?.message || e) }));
    if (res?.success) {
      customs = res.toolchains || next;
      editing = null;
      typed = null;
      render(detected, 'Custom toolchains saved.');
    } else {
      render(detected, res?.message || 'Could not save the toolchain.');
    }
  }

  function wire(detected) {
    root.querySelector('[data-cr-detect]')?.addEventListener('click', () => detect(true));
    root.querySelector('[data-cr-new]')?.addEventListener('click', () => {
      editing = -1;
      typed = null;
      render(detected);
    });
    root.querySelectorAll('[data-cr-edit]').forEach((b) =>
      b.addEventListener('click', () => {
        editing = Number(b.dataset.crEdit);
        typed = null;
        render(detected);
      })
    );
    root.querySelectorAll('[data-cr-del]').forEach((b) =>
      b.addEventListener('click', () => persist(customs.filter((_, i) => i !== Number(b.dataset.crDel)), detected))
    );
    root.querySelector('[data-cr-cancel]')?.addEventListener('click', () => {
      editing = null;
      typed = null;
      render(detected);
    });
    root.querySelector('[data-cr-save]')?.addEventListener('click', () => {
      const form = root.querySelector('[data-cr-form]');
      const item = blankCustom();
      form.querySelectorAll('[data-k]').forEach((el) => (item[el.dataset.k] = el.value));
      typed = item;
      const next = customs.slice();
      if (editing >= 0) next[editing] = item;
      else next.push(item);
      persist(next, detected);
    });
    root.querySelectorAll('[data-cr-help]').forEach((b) =>
      b.addEventListener('click', () => {
        const info = (detected?.languages || []).find((l) => l.id === b.dataset.crHelp);
        const host = root.querySelector('.coderunner-help-host');
        if (info && host && global.CodeRunnerUi) {
          global.CodeRunnerUi.renderToolchainHint(host, { languageId: info.id, label: info.label, hint: info.hint }, esc, {
            onRecheck: () => detect(true),
            onCustom: () => {
              editing = -1;
              render(detected);
            },
          });
        }
      })
    );
  }

  async function detect(refresh) {
    render(null, 'Checking installed compilers…');
    const res = await api()?.detect?.({ refresh }).catch(() => null);
    render(res?.success ? res : null, res?.success ? '' : res?.message || 'Detection failed.');
  }

  async function mount() {
    if (mounted || !root) return;
    mounted = true;
    const tc = await api()?.getToolchains?.().catch(() => null);
    customs = Array.isArray(tc?.toolchains) ? tc.toolchains : [];
    detect(false);
  }

  /** card: the element this addon added to Settings. */
  function init(card, openSettings) {
    panel = card.querySelector('details');
    root = card.querySelector('.coderunner-panel-body');
    panel.addEventListener('toggle', () => {
      if (panel.open) mount();
    });
    global.CodeRunnerSettings.open = () => {
      openSettings();
      editing = -1;
      panel.open = true;
      if (mounted) render(lastDetected);
      else mount();
    };
  }

  global.CodeRunnerSettings = {
    html: `<details class="coderunner-panel">
      <summary class="coderunner-summary"><span>Compilers and custom toolchains</span></summary>
      <div class="coderunner-panel-body"></div>
    </details>`,
    init,
    open: () => {},
  };
})(window);
