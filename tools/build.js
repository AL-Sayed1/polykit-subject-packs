// Copies the shared kit into each pack that uses it, then checks, tests and (with --pack) packs them with PolyKit's pkaddon.
// Needs PolyKit's source next to this folder (or POLYKIT_DIR).
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const PACKS = { 'chemistry-lab': 'ChemistryLab', 'graph-sketch': 'GraphSketch', atlas: 'Atlas', 'circuit-bench': 'CircuitBench', 'study-essentials': 'StudyEssentials', coderunner: null };
const CLI = path.join(process.env.POLYKIT_DIR || path.join(ROOT, '..', 'polykit'), 'ai-skill', 'skills', 'polykit-addon', 'scripts', 'pkaddon.js');

let failed = false;
for (const [id, name] of Object.entries(PACKS)) {
  const dir = path.join(ROOT, id);
  for (const [from, to] of name ? [['kit.js', 'app/kit.js'], ['kit.css', 'styles/kit.css']] : []) {
    const text = fs.readFileSync(path.join(ROOT, 'kit', from), 'utf8').replaceAll('__id__', id).replaceAll('__Name__', name);
    fs.writeFileSync(path.join(dir, to), text);
  }
  if (process.argv.includes('--sync-only')) continue;
  for (const command of ['check', 'test', ...(process.argv.includes('--pack') ? ['pack'] : [])]) {
    const res = spawnSync(process.execPath, [CLI, command, dir], { encoding: 'utf8' });
    const output = `${res.stdout}${res.stderr}`;
    if (res.status !== 0) {
      failed = true;
      console.log(`--- ${id}: ${command} failed\n${output}`);
    } else {
      console.log(`${id}: ${command} ok${/warning/i.test(output) && !/no errors\./.test(output) ? ' (see warnings)' : ''}`);
      if (/\bwarning\s+PK/i.test(output)) console.log(output);
    }
  }
}
process.exitCode = failed ? 1 : 0;
