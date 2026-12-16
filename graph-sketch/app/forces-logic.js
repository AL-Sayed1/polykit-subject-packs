// Force diagram rules, with no page code.
(function attachForces(root) {
  'use strict';

  const WORDS = { right: 0, up: 90, left: 180, down: 270 };

  /** "Weight: down 10" or "Normal: 120 8.7" (degrees, 0 is right and 90 is up; then the relative size). */
  function parseForces(lines) {
    const forces = (lines || []).map((line) => {
      const m = /^\s*(.+?)\s*:\s*(up|down|left|right|-?\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s*$/i.exec(String(line));
      if (!m || !(Number(m[3]) > 0)) throw new Error(`Write each force as "Name: direction size": ${line}`);
      const word = m[2].toLowerCase();
      return { name: m[1], angle: (((word in WORDS ? WORDS[word] : Number(word)) % 360) + 360) % 360, size: Number(m[3]) };
    });
    if (!forces.length || forces.length > 6) throw new Error('A diagram has 1 to 6 forces.');
    if (new Set(forces.map((f) => f.name.toLowerCase())).size !== forces.length) throw new Error('Give every force its own name.');
    return forces;
  }

  const apart = (a, b) => Math.abs(((a - b + 540) % 360) - 180);

  /** drawn: [{ name, angle, size }] with sizes in any unit; only their proportions count. */
  function gradeForces(data, drawn) {
    const want = parseForces(data.forces);
    const extra = drawn.filter((d) => !want.some((w) => w.name === d.name));
    if (extra.length) return { right: false, note: `${extra[0].name} does not act here.` };
    const missing = want.filter((w) => !drawn.some((d) => d.name === w.name));
    if (missing.length) return { right: false, note: `${missing.length} ${missing.length === 1 ? 'force is' : 'forces are'} missing.` };
    const of = (w) => drawn.find((d) => d.name === w.name);
    const turned = want.find((w) => apart(of(w).angle, w.angle) > 10);
    if (turned) return { right: false, note: `${turned.name} points the wrong way.` };
    const scale = want.reduce((n, w) => n + of(w).size, 0) / want.reduce((n, w) => n + w.size, 0);
    const sized = want.find((w) => Math.abs(of(w).size - scale * w.size) > 0.25 * scale * w.size);
    if (sized) return { right: false, note: `Compare the lengths again: ${sized.name} is too ${of(sized).size > scale * sized.size ? 'long' : 'short'} next to the others.` };
    return { right: true };
  }

  root.ForceLogic = { parseForces, gradeForces };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.ForceLogic;
})(typeof window !== 'undefined' ? window : globalThis);
