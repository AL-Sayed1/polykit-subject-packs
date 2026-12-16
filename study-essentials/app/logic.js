// Study Essentials rules, with no page code: diagram links, typed labels and lists, and highlighted words.
(function attachEssentials(root) {
  'use strict';

  /** Case, accents, punctuation, spacing and a leading "the", "a" or "an" do not matter. */
  const norm = (s) => String(s ?? '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/[^\p{L}\p{N}+#]+/gu, ' ').trim().replace(/^(the|a|an) /, '');

  /** "plasma membrane|cell membrane" lists the accepted spellings; the first is the one shown. */
  const accepted = (item) => String(item ?? '').split('|').map((s) => s.trim()).filter(Boolean);
  const shown = (item) => accepted(item)[0] || '';
  const single = (s) => (s.length > 3 ? s.replace(/s$/, '') : s);
  const matches = (typed, item) => {
    const t = single(norm(typed));
    return Boolean(t) && accepted(item).some((a) => single(norm(a)) === t);
  };

  // ---------------------------------------------------------------- connect the diagram
  /** "Rain -> River" or "Rain -> River: runoff" (the text after the colon is a note and is not graded). */
  function parseLinks(lines) {
    const links = [];
    for (const line of lines || []) {
      const parts = String(line).split(/->|→/);
      if (parts.length !== 2) throw new Error(`Write each arrow as "From -> To": ${line}`);
      const [from, to] = [parts[0].trim(), parts[1].split(':')[0].trim()];
      if (!from || !to || from === to) throw new Error(`An arrow needs two different boxes: ${line}`);
      if (!links.some((l) => l[0] === from && l[1] === to)) links.push([from, to]);
    }
    if (!links.length) throw new Error('Add at least one arrow.');
    return links;
  }

  /** The boxes of a card, in a fixed order that does not follow the answer. */
  function nodesOf(data) {
    const names = [...new Set([...parseLinks(data.links).flat(), ...(data.extra || []).map((s) => String(s).trim()).filter(Boolean)])];
    if (names.length > 10) throw new Error('A diagram has at most 10 boxes.');
    return names.sort((a, b) => a.localeCompare(b));
  }

  function gradeLinks(data, drawn) {
    const want = parseLinks(data.links);
    const has = (list, [a, b]) => list.some((l) => l[0] === a && l[1] === b);
    const found = want.filter((l) => has(drawn, l)).length;
    const wrong = drawn.filter((l) => !has(want, l)).length;
    const right = found === want.length && !wrong;
    return { right, note: right ? '' : `${found} of ${want.length} arrows right${wrong ? `, ${wrong} that should not be there` : ''}` };
  }

  // ---------------------------------------------------------------- hidden labels
  const IMAGE_RE = /^data:image\/(png|jpeg|webp|gif|svg\+xml)[;,]/;
  function boxesOf(data) {
    if (!IMAGE_RE.test(String(data.image || ''))) throw new Error('Add a picture.');
    const boxes = Array.isArray(data.boxes) ? data.boxes : [];
    if (!boxes.length || boxes.length > 20) throw new Error('Cover between 1 and 20 labels.');
    for (const b of boxes) {
      if (![b.x, b.y, b.w, b.h].every(Number.isFinite) || b.w <= 0 || b.h <= 0 || !shown(b.label)) throw new Error('Every box needs a place, a size and a label.');
    }
    return boxes;
  }

  function gradeLabels(data, texts) {
    const each = boxesOf(data).map((b, i) => matches(texts[i], b.label));
    const found = each.filter(Boolean).length;
    return { right: found === each.length, note: `${found} of ${each.length} labels right` };
  }

  // ---------------------------------------------------------------- list them all
  function listOf(data) {
    const items = (data.items || []).map((s) => String(s).trim()).filter((s) => shown(s));
    if (items.length < 2) throw new Error('A list needs at least two items.');
    const need = data.need > 0 ? Math.min(Math.floor(data.need), items.length) : items.length;
    return { items, need };
  }

  /** Each item counts once. A few wrong lines are forgiven, so that guessing everything does not pass. */
  function gradeList(data, typed) {
    const { items, need } = listOf(data);
    const found = items.map(() => false);
    let wrong = 0;
    for (const line of typed.map((s) => String(s).trim()).filter(Boolean)) {
      const i = items.findIndex((item, k) => !found[k] && matches(line, item));
      if (i >= 0) found[i] = true;
      else if (!items.some((item) => matches(line, item))) wrong += 1;
    }
    const count = found.filter(Boolean).length;
    const right = count >= need && wrong <= Math.max(1, Math.floor(need / 4));
    return { right, note: `${count} of ${need} needed${wrong ? `, ${wrong} not on the list` : ''}` };
  }

  // ---------------------------------------------------------------- highlight the text
  /** "The [[mitochondrion]] makes ATP." -> words, and the word numbers of each marked phrase. */
  function parseMarked(text) {
    const words = [];
    const phrases = [];
    let open = null;
    for (const piece of String(text || '').split(/(\[\[|\]\]|\n)/)) {
      if (piece === '[[') open = [];
      else if (piece === ']]') {
        if (open?.length) phrases.push(open);
        open = null;
      } else if (piece === '\n') {
        if (words.length) words[words.length - 1].br = true;
      } else {
        for (const w of piece.split(/\s+/).filter(Boolean)) {
          // Punctuation straight after a marked phrase belongs to its last word, not to a new one.
          if (!open && words.length && /^[.,;:!?)\]'"”’]+$/.test(w)) words[words.length - 1].text += w;
          else {
            if (open) open.push(words.length);
            words.push({ text: w });
          }
        }
      }
    }
    if (open) throw new Error('A [[ is not closed.');
    if (!phrases.length) throw new Error('Put [[double brackets]] around what should be highlighted.');
    return { words, phrases };
  }

  /** Every marked phrase needs most of its words picked, with next to nothing picked outside them. */
  function gradeHighlight(data, picked) {
    const { phrases } = parseMarked(data.text);
    const chosen = new Set(picked);
    const target = new Set(phrases.flat());
    const found = phrases.filter((p) => p.filter((i) => chosen.has(i)).length >= Math.ceil(p.length * 0.6)).length;
    const stray = [...chosen].filter((i) => !target.has(i)).length;
    const right = found === phrases.length && stray <= Math.floor(target.size / 8);
    return { right, note: `${found} of ${phrases.length} found${stray ? `, ${stray} extra ${stray === 1 ? 'word' : 'words'}` : ''}` };
  }

  root.EssentialsLogic = { matches, shown, parseLinks, nodesOf, gradeLinks, boxesOf, gradeLabels, listOf, gradeList, parseMarked, gradeHighlight };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.EssentialsLogic;
})(typeof window !== 'undefined' ? window : globalThis);
