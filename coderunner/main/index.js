'use strict';

// CodeRunner's main module: runs a person's code against a saved card's tests, and nothing else. Code runs ONLY from
// the `run` handler (a Run or Check button). The tests, language and limits are always read from the person's deck;
// the page sends only the source. Install commands come from hints.js; the page never sends a command.

const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const { CodeRunnerService } = require('./runner');
const { installHint } = require('./hints');
const { resolveCommand } = require('./toolchains');
const { validateCustomToolchains } = require('./customToolchains');
const moodle = require('./moodle');
const Model = require('../shared/model');

const ID_MAX = 128;
const SETTINGS_FILE = 'settings.json';
const isId = (v) => typeof v === 'string' && v.length > 0 && v.length <= ID_MAX;

let runner = null;

exports.activate = async (api) => {
  // Programs built here run only on this kind of computer, so they are kept where nothing is backed up or synced.
  runner = new CodeRunnerService({ dataDir: api.cache.dir });
  runner.cleanupStale();
  for (const old of ['coderunner_tmp', 'coderunner_cache']) { // up to 1.0.3
    try { fs.rmSync(path.join(api.dataDir, old), { recursive: true, force: true }); } catch (err) { api.log.warn('old folder', err.message); }
  }
  const platform = process.platform;
  const questionType = api.study.typeId('code');

  function settings() {
    const raw = api.data.readJson(SETTINGS_FILE, {}) || {};
    const custom = validateCustomToolchains(Array.isArray(raw.customToolchains) ? raw.customToolchains : []);
    return { warningAcknowledged: raw.warningAcknowledged === true, customToolchains: custom.ok ? custom.toolchains : [] };
  }
  const save = (patch) => api.data.writeJson(SETTINGS_FILE, { version: 1, ...settings(), ...patch });

  function findCard(deckId, cardId) {
    const ids = isId(deckId) ? [deckId] : [];
    for (const d of api.study.decks() || []) if (d.id !== deckId) ids.push(d.id);
    for (const id of ids) {
      const card = api.study.deck(id)?.cards?.find((c) => c.id === cardId);
      if (card) return { deckId: id, card };
    }
    return null;
  }

  const answer = (fn) => async (...args) => {
    try {
      return { success: true, ...(await fn(...args)) };
    } catch (err) {
      return { success: false, message: String(err?.message || err), ...(err?.code ? { code: err.code } : {}) };
    }
  };
  const fail = (message, code) => Object.assign(new Error(message), code ? { code } : {});

  api.study.registerQuestionParser('moodle', 'coderunner', (ctx) => moodle.parse(ctx, questionType));

  api.ipc.handle('detect', answer(async (opts) => runner.detect({ customToolchains: settings().customToolchains, refresh: Boolean(opts?.refresh) })));

  api.ipc.handle('run', answer(async (payload = {}) => {
    const { deckId = null, cardId, source, scope = 'all' } = payload || {};
    if (!isId(cardId)) throw fail('A card id is required.');
    if (typeof source !== 'string') throw fail('Source code must be a string.');
    if (source.length > Model.MAX_SOURCE_CHARS) throw fail(`Code is too long (max ${Model.MAX_SOURCE_CHARS / 1024} KB).`);
    if (scope !== 'all' && scope !== 'examples') throw fail('scope must be "all" or "examples".');
    const cfg = settings();
    if (!cfg.warningAcknowledged) throw fail('Confirm that PolyKit may run code on this computer.', 'needs_ack');
    const hit = findCard(deckId, cardId);
    if (!hit) throw fail('Card not found.');
    if (hit.card.type !== questionType) throw fail('This card is not a programming question.');
    const card = Model.view(hit.card);
    const runKey = `${hit.deckId}::${cardId}`;
    if (runner.isRunning(runKey)) throw fail('This question is already running.', 'busy');
    const result = await runner.runTests({
      language: card.language,
      source,
      testCases: card.testCases,
      codeTemplate: card.codeTemplate,
      timeLimitSec: card.timeLimitSec,
      compareMode: card.compareMode,
      scope,
      customToolchains: cfg.customToolchains,
      runKey,
    });
    if (result.status === 'error' || result.status === 'busy') throw fail(result.message, result.status);
    return { result: { ...result, scope } };
  }));

  api.ipc.handle('acknowledge', answer(async () => {
    save({ warningAcknowledged: true });
    return {};
  }));

  api.ipc.handle('getToolchains', answer(async () => {
    const s = settings();
    return { toolchains: s.customToolchains, warningAcknowledged: s.warningAcknowledged, platform };
  }));

  api.ipc.handle('saveToolchains', answer(async (list) => {
    const v = validateCustomToolchains(list);
    if (!v.ok) throw fail(v.message);
    save({ customToolchains: v.toolchains });
    return { toolchains: v.toolchains };
  }));

  api.ipc.handle('openDocs', answer(async (url) => {
    if (!/^https:\/\//.test(String(url || ''))) throw fail('Not a download page.');
    await api.electron.shell.openExternal(String(url));
    return {};
  }));

  // One-click installer: winget on Windows, Homebrew (in Terminal) on macOS, after a native confirmation.
  api.ipc.handle('install', answer(async (payload = {}) => {
    const languageId = String(payload?.languageId || '');
    if (!/^[a-z][a-z0-9_+#-]{0,31}$/.test(languageId)) throw fail('Unknown language.');
    const hint = installHint(languageId, { platform });
    if (!hint.canAutoInstall || !hint.packageId) {
      throw fail(hint.docsUrl ? 'Use the download page to install this toolchain.' : 'No installer is available for this language.');
    }
    const tool = platform === 'win32' ? 'winget' : 'Homebrew';
    const confirm = await api.electron.dialog.showMessageBox({
      type: 'question',
      buttons: ['Install', 'Cancel'],
      defaultId: 0,
      cancelId: 1,
      title: 'Install toolchain',
      message: `Install ${hint.packageId} with ${tool}?`,
      detail: `${platform === 'win32' ? 'A command window' : 'A Terminal window'} opens and runs:\n${hint.installCommand}\n\nWhen it finishes, choose Check again in PolyKit.`,
    });
    if (!confirm || confirm.response !== 0) throw fail('Install cancelled.');
    const detached = { detached: true, stdio: 'ignore', shell: false };
    if (platform === 'win32') {
      const winget = resolveCommand('winget', { platform, searchPath: process.env.PATH || '' }) || 'winget';
      const child = spawn(winget, ['install', '--id', hint.packageId, '-e', '--source', 'winget', '--accept-package-agreements', '--accept-source-agreements'], { ...detached, windowsHide: false });
      child.on('error', () => {});
      child.unref();
      return { message: 'winget is installing in a separate window. Choose Check again when it finishes.' };
    }
    if (platform === 'darwin') {
      const brew = ['/opt/homebrew/bin/brew', '/usr/local/bin/brew'].find((p) => resolveCommand(p, { platform, searchPath: '' }));
      if (!brew) throw fail('Homebrew is not installed. Install it from https://brew.sh, or use the download page.');
      // packageId matches hints.js's PACKAGE_ID_RE (no quotes, spaces or shell characters), so it is safe here.
      const cmd = `${path.posix.normalize(brew)} install ${hint.cask ? '--cask ' : ''}${hint.packageId}`;
      const child = spawn('osascript', ['-e', 'tell application "Terminal" to activate', '-e', `tell application "Terminal" to do script "${cmd}"`], detached);
      child.on('error', () => {});
      child.unref();
      return { message: 'Homebrew is installing in Terminal. Choose Check again when it finishes.' };
    }
    throw fail('Automatic install is not available on this system.');
  }));
};

exports.deactivate = () => {
  runner?.cancelAll?.();
  runner = null;
};
