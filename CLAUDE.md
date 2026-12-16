# polykit-subject-packs

Six PolyKit addons in one repository. Read README.md for layout and build.

- `app/kit.js` and `styles/kit.css` in each pack are generated from `kit/`. Edit `kit/`, then run `node tools/build.js`.
- Grading rules live in each pack's `app/logic.js`, with no page code, and are tested in `test/`.
- App scripts: classic scripts, no `eval` or `new Function`, no network, no remote assets. Escape text before `innerHTML`.
- The checker finds question types by `api.study.registerQuestionType({ name: '...' ...` in the pack's own script, so keep that call literal.
- `coderunner/` is its own design (no kit): the only pack with a main module, and the only one that starts programs. Code runs only from a click, after the person allows it; never from MCP, and never through a shell.
- Every question type has `print(card)`, so printed decks draw it.
- Git: every commit is new on top of `main` (never amend, squash, rebase or force-push), authored by AL-Sayed1, with no co-author or "Generated with" lines.
