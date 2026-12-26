// State machine rules, with no page code: the drawn machine must agree with a pattern on every short string.
(function attachMachine(root) {
  'use strict';

  const LONGEST = 8;

  /** The card's alphabet and pattern, checked. The pattern is a regular expression over the alphabet: ( ) | * + ? */
  function read(data) {
    const alphabet = [...new Set(String(data.alphabet || '01'))];
    if (alphabet.length > 3 || alphabet.some((c) => !/^[A-Za-z0-9]$/.test(c))) throw new Error('The alphabet is 1 to 3 letters or digits.');
    const pattern = String(data.pattern || '').replace(/\s+/g, '');
    if (!pattern || pattern.length > 60 || [...pattern].some((c) => !alphabet.includes(c) && !'()|*+?'.includes(c))) {
      throw new Error('The pattern may use only the alphabet and ( ) | * + ?');
    }
    let regex;
    try {
      regex = new RegExp(`^(?:${pattern})$`);
    } catch {
      throw new Error('Cannot read that pattern.');
    }
    if (![...strings(alphabet)].some((s) => regex.test(s))) throw new Error(`The pattern must accept at least one string of ${LONGEST} symbols or fewer.`);
    return { alphabet, pattern, regex, maxStates: data.max_states > 0 ? data.max_states : 0 };
  }

  function* strings(alphabet) {
    let level = [''];
    for (let length = 0; length <= LONGEST; length += 1) {
      yield* level;
      level = level.flatMap((s) => alphabet.map((c) => s + c));
    }
  }

  /** machine: { states: [{ id, accept }], moves: [{ from, to, symbol }] }. The first state is the start. */
  function accepts(machine, text) {
    let at = machine.states[0]?.id;
    for (const symbol of text) {
      at = machine.moves.find((m) => m.from === at && m.symbol === symbol)?.to;
      if (at === undefined) return false;
    }
    return Boolean(machine.states.find((s) => s.id === at)?.accept);
  }

  function grade(data, machine) {
    const card = read(data);
    if (card.maxStates && machine.states.length > card.maxStates) return { right: false, note: `Use at most ${card.maxStates} states.` };
    for (const text of strings(card.alphabet)) {
      const want = card.regex.test(text);
      if (accepts(machine, text) !== want) {
        return { right: false, note: `It should ${want ? 'accept' : 'reject'} ${text ? `"${text}"` : 'the empty string'}, and does not.` };
      }
    }
    return { right: true };
  }

  /** A few short strings on each side, to show what the pattern means. */
  function examples(data) {
    const card = read(data);
    const yes = [];
    const no = [];
    for (const text of strings(card.alphabet)) {
      const list = card.regex.test(text) ? yes : no;
      if (list.length < 5) list.push(text || 'empty');
      if (yes.length === 5 && no.length === 5) break;
    }
    return { yes, no };
  }

  /**
   * The smallest machine for the card, or null when it needs more than `most` states. Two beginnings are the same state
   * when the same endings finish them; a state that can never accept is left out, as a missing move rejects too.
   */
  function solve(data, most = 8) {
    const card = read(data);
    const endings = [...strings(card.alphabet)].filter((s) => s.length <= 5);
    const after = (text) => endings.map((end) => +card.regex.test(text + end)).join('');
    const ids = new Map([[after(''), 's1']]);
    const states = [{ id: 's1', accept: card.regex.test('') }];
    const moves = [];
    const queue = [['', 's1']];
    while (queue.length) {
      const [text, from] = queue.shift();
      for (const symbol of card.alphabet) {
        const key = after(text + symbol);
        if (!key.includes('1')) continue;
        if (!ids.has(key)) {
          if (states.length === most) return null;
          ids.set(key, `s${states.length + 1}`);
          states.push({ id: ids.get(key), accept: card.regex.test(text + symbol) });
          queue.push([text + symbol, ids.get(key)]);
        }
        moves.push({ from, to: ids.get(key), symbol });
      }
    }
    const machine = { states, moves };
    return grade({ ...data, max_states: 0 }, machine).right ? machine : null;
  }

  root.MachineLogic = { read, accepts, grade, examples, solve };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.MachineLogic;
})(typeof window !== 'undefined' ? window : globalThis);
