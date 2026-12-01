import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makePuzzle, freshGame, applyAction, activePuzzle, isExposed, replay, spell, possibleWords, findHint, familiarEndgameRescue, utcDate, HINT_COOLDOWN, type Action, type Game } from '../src/shared/game';
import { WORDS } from '../src/shared/wordbook';

function flatPuzzle(letters: string) {
  return { ...makePuzzle('2026-11-25'), tiles: [...letters].map((letter, id) => ({ id, letter, x: id * 100, y: 0, z: 0, tilt: 0 })) };
}
test('365 daily boards contain 36 letters and each has a legal empty-deck/empty-tray solution', () => {
  for (let day = 0; day < 365; day++) {
    const puzzle = makePuzzle(utcDate(new Date(Date.UTC(2026, 10, 11 + day)))); let game = freshGame();
    assert.equal(puzzle.tiles.length, 36);
    for (const ids of puzzle.solution) {
      assert.ok(WORDS.has(spell(puzzle, ids)));
      for (const id of ids) { assert.ok(isExposed(activePuzzle(puzzle, game), game.taken, id)); game = applyAction(puzzle, game, { type: 'pick', id }); }
      game = applyAction(puzzle, game, { type: 'submit', ids });
    }
    assert.equal(game.status, 'won', puzzle.date); assert.equal(game.tray.length, 0); assert.equal(game.taken.length, activePuzzle(puzzle, game).tiles.length);
  }
});
test('daily generation is reproducible and uses UTC', () => {
  assert.deepEqual(makePuzzle('2026-11-25'), makePuzzle('2026-11-25'));
  assert.notDeepEqual(makePuzzle('2026-11-25').tiles, makePuzzle('2026-11-26').tiles);
  assert.equal(utcDate(new Date('2026-11-26T00:01:00+08:00')), '2026-11-25');
});
test('covered tiles and repeated picks are rejected', () => {
  const puzzle = makePuzzle('2026-11-25');
  assert.throws(() => applyAction(puzzle, freshGame(), { type: 'pick', id: puzzle.tiles.find(t => !isExposed(puzzle, [], t.id))!.id }), /Uncover/);
  const id = puzzle.solution[0]![0]!; const game = applyAction(puzzle, freshGame(), { type: 'pick', id });
  assert.throws(() => applyAction(puzzle, game, { type: 'pick', id }), /Uncover/);
});
test('SPFTNEL stays full and playable because LENT is present', () => {
  const puzzle = flatPuzzle('SPFTNELABCDEFGHIJK'); let game = freshGame();
  for (let id = 0; id < 7; id++) game = applyAction(puzzle, game, { type: 'pick', id });
  assert.equal(game.status, 'playing'); assert.equal(game.tray.length, 7); assert.ok(possibleWords(puzzle, game.tray).includes('LENT'));
  assert.throws(() => applyAction(puzzle, game, { type: 'pick', id: 7 }), /tray is full/);
});
test('SPFIAMD contains DAMP and PAID and must not fail', () => {
  const puzzle = flatPuzzle('SPFIAMDABCDEFGHIJK'); let game = freshGame();
  for (let id = 0; id < 7; id++) game = applyAction(puzzle, game, { type: 'pick', id });
  assert.equal(game.status, 'playing'); const words = possibleWords(puzzle, game.tray); assert.ok(words.includes('DAMP')); assert.ok(words.includes('PAID'));
});
test('a genuinely unplayable full tray fails', () => {
  const puzzle = flatPuzzle('BBBBBBBABCDEFGHIJK'); let game = freshGame();
  for (let id = 0; id < 7; id++) game = applyAction(puzzle, game, { type: 'pick', id });
  assert.equal(game.status, 'lost');
});

test('one- and two-letter dictionary entries cannot keep a full tray playable', () => {
  const puzzle = flatPuzzle('QQQQQIIABCDEFG'); let game = freshGame();
  assert.ok(WORDS.has('QI'));
  assert.deepEqual(possibleWords(puzzle, [0, 1, 2, 3, 4, 5, 6]), []);
  for (let id = 0; id < 7; id++) game = applyAction(puzzle, game, { type: 'pick', id });
  assert.equal(game.status, 'lost');
});
test('invalid submissions say Word not found without changing any letters', () => {
  const puzzle = flatPuzzle('BBBBBBBABCDEFGHIJK'); let game = freshGame();
  for (let id = 0; id < 3; id++) game = applyAction(puzzle, game, { type: 'pick', id });
  const original = structuredClone(game);
  assert.throws(() => applyAction(puzzle, game, { type: 'submit', ids: [0, 1, 2] }), /^Error: Word not found$/);
  assert.deepEqual(game, original);
  assert.throws(() => applyAction(puzzle, game, { type: 'submit', ids: [0, 0, 0] }));
});
test('undo returns only the most recent unsubmitted tile and is limited to two uses', () => {
  const puzzle = makePuzzle('2026-11-25'); let game = freshGame();
  const picks = puzzle.solution[0]!.slice(0, 3);
  for (const id of picks) game = applyAction(puzzle, game, { type: 'pick', id });
  game = applyAction(puzzle, game, { type: 'undo' }); assert.deepEqual(game.tray, picks.slice(0, 2)); assert.ok(!game.taken.includes(picks[2]!));
  game = applyAction(puzzle, game, { type: 'undo' }); assert.equal(game.undosLeft, 0);
  assert.throws(() => applyAction(puzzle, game, { type: 'undo' }), /Both undos/);
});
test('undo cannot restore a submitted word or its cleared letters', () => {
  const puzzle = makePuzzle('2026-11-25'); let game = freshGame(); const ids = puzzle.solution[0]!;
  for (const id of ids) game = applyAction(puzzle, game, { type: 'pick', id });
  game = applyAction(puzzle, game, { type: 'submit', ids });
  assert.throws(() => applyAction(puzzle, game, { type: 'undo' }), /No unsubmitted/); assert.equal(game.cleared.length, 6);
});
test('one hint recharges after exactly 120 seconds; charges cannot stack', () => {
  const puzzle = makePuzzle('2026-11-25'); let game = applyAction(puzzle, freshGame(), { type: 'hint', at: 0 });
  assert.equal(game.hintReadyAt, HINT_COOLDOWN);
  assert.throws(() => applyAction(puzzle, game, { type: 'hint', at: HINT_COOLDOWN - 1 }), /recharging/);
  game = applyAction(puzzle, game, { type: 'hint', at: HINT_COOLDOWN }); assert.equal(game.hintsUsed, 2);
  game = applyAction(puzzle, game, { type: 'hint', at: HINT_COOLDOWN * 10 });
  assert.throws(() => applyAction(puzzle, game, { type: 'hint', at: HINT_COOLDOWN * 10 }), /recharging/);
});
test('retry actions are rejected, including after a failed attempt', () => {
  const puzzle = flatPuzzle('BBBBBBBABCDEFGHIJK');
  const retry = { type: 'retry' } as unknown as Action;
  assert.throws(() => applyAction(puzzle, freshGame(), retry), /Unknown action/);
  let game = freshGame(); for (let id = 0; id < 7; id++) game = applyAction(puzzle, game, { type: 'pick', id });
  assert.equal(game.status, 'lost'); assert.throws(() => applyAction(puzzle, game, retry), /Come back tomorrow/);
});
test('rescue completes a one-letter endgame and winning requires clearing the rescue tiles too', () => {
  const puzzle = flatPuzzle('CATZ');
  let game: Game = { ...freshGame(), taken: [0, 1, 2, 3], tray: [0, 1, 2, 3] };
  game = applyAction(puzzle, game, { type: 'submit', ids: [0, 1, 2] });
  assert.equal(game.status, 'playing'); assert.ok(game.rescue.length > 0); assert.equal(game.tray.length, 1);
  const hint = findHint(puzzle, game)!; assert.ok(hint);
  for (const id of hint.ids.filter(id => !game.tray.includes(id))) game = applyAction(puzzle, game, { type: 'pick', id });
  game = applyAction(puzzle, game, { type: 'submit', ids: hint.ids });
  assert.equal(game.status, 'won'); assert.equal(game.tray.length, 0); assert.equal(game.cleared.length, activePuzzle(puzzle, game).tiles.length);
});
test('one- and two-letter leftovers across the alphabet can finish using rescue letters', () => {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  for (const first of alphabet) for (const second of ['', ...alphabet]) {
    const puzzle = flatPuzzle('CAT' + first + second);
    let game: Game = { ...freshGame(), taken: puzzle.tiles.map(t => t.id), tray: puzzle.tiles.map(t => t.id) };
    game = applyAction(puzzle, game, { type: 'submit', ids: [0, 1, 2] });
    for (let turn = 0; game.status === 'playing' && turn < 10; turn++) {
      const hint = findHint(puzzle, game); assert.ok(hint, `No continuation for ${first}${second}`);
      let needed = hint.ids.filter(id => !game.tray.includes(id));
      while (needed.length) { const id = needed.find(id => isExposed(activePuzzle(puzzle, game), game.taken, id))!; assert.notEqual(id, undefined); game = applyAction(puzzle, game, { type: 'pick', id }); needed = needed.filter(n => n !== id); }
      game = applyAction(puzzle, game, { type: 'submit', ids: hint.ids });
    }
    assert.equal(game.status, 'won', `${first}${second}`); assert.equal(game.tray.length, 0);
  }
});

test('an older F/K/E endgame gets A and finishes with the familiar word FAKE', () => {
  const puzzle = flatPuzzle('CATFKE');
  const oldActions: Action[] = [...puzzle.tiles.map(tile => ({ type: 'pick' as const, id: tile.id })), { type: 'submit', ids: [0, 1, 2] }];
  const previous = replay(puzzle, oldActions);
  assert.equal(spell(activePuzzle(puzzle, previous), previous.tray), 'FKE');
  assert.equal(previous.rescue.length, 0, 'Older move logs must not gain unrecorded tiles');
  assert.ok(possibleWords(puzzle, previous.tray).includes('KEF'));
  assert.deepEqual(familiarEndgameRescue(puzzle, previous), ['A']);

  const assisted = applyAction(puzzle, previous, { type: 'rescue' });
  assert.equal(assisted.status, 'playing'); assert.equal(assisted.undosLeft, 2);
  assert.deepEqual(previous.rescue, [], 'Assistance must not mutate the saved prior state');
  assert.deepEqual(assisted.tray, previous.tray); assert.deepEqual(assisted.cleared, previous.cleared);
  assert.equal(assisted.rescue[0]!.letter, 'A');
  assert.equal(isExposed(activePuzzle(puzzle, assisted), assisted.taken, 6), true);
  assert.throws(() => applyAction(puzzle, assisted, { type: 'rescue' }), /No finishing letters/);
  const hint = findHint(puzzle, assisted)!;
  assert.equal(hint.word, 'FAKE', 'A familiar reachable word should take priority over KEF');
  const picked = applyAction(puzzle, assisted, { type: 'pick', id: 6 });
  const completed = applyAction(puzzle, picked, { type: 'submit', ids: hint.ids });
  assert.equal(completed.status, 'won'); assert.equal(completed.tray.length, 0);
  assert.equal(completed.cleared.length, 7);
  assert.deepEqual(replay(puzzle, [...oldActions, { type: 'rescue' }, { type: 'pick', id: 6 }, { type: 'submit', ids: hint.ids }]), completed);
});

test('familiar assistance only applies to a non-full final tray that needs it', () => {
  for (const letters of ['CAT', 'FKEFKEF']) {
    const puzzle = flatPuzzle(letters);
    const game = { ...freshGame(), taken: puzzle.tiles.map(tile => tile.id), tray: puzzle.tiles.map(tile => tile.id) };
    assert.equal(familiarEndgameRescue(puzzle, game), null, letters);
    assert.throws(() => applyAction(puzzle, game, { type: 'rescue' }), /No finishing letters/);
  }
  const puzzle = flatPuzzle('FKEA');
  const game = { ...freshGame(), taken: [0, 1, 2], tray: [0, 1, 2] };
  assert.equal(familiarEndgameRescue(puzzle, game), null, 'An existing deck needs no extra letters');
  assert.throws(() => applyAction(puzzle, freshGame(), { type: 'rescue' }), /No finishing letters/);
});

test('K/A/H and single A or I receive rescue letters for words of at least three letters', () => {
  for (const letters of ['KAH', 'A', 'I']) {
    const puzzle = flatPuzzle(letters);
    let game: Game = { ...freshGame(), taken: puzzle.tiles.map(tile => tile.id), tray: puzzle.tiles.map(tile => tile.id) };
    assert.deepEqual(possibleWords(puzzle, game.tray), [], letters);
    game = applyAction(puzzle, game, { type: 'rescue' });
    for (let turn = 0; game.status === 'playing' && turn < 10; turn++) {
      const hint = findHint(puzzle, game); assert.ok(hint, letters); assert.ok(hint.word.length >= 3);
      for (const id of hint.ids.filter(id => !game.tray.includes(id))) game = applyAction(puzzle, game, { type: 'pick', id });
      game = applyAction(puzzle, game, { type: 'submit', ids: hint.ids });
    }
    assert.equal(game.status, 'won', letters); assert.equal(game.tray.length, 0);
  }
});

test('existing short-word moves can resume, but all moves after the rule update require three letters', () => {
  const puzzle = flatPuzzle('ATFKE');
  const previousActions: Action[] = [...puzzle.tiles.map(tile => ({ type: 'pick' as const, id: tile.id })), { type: 'submit', ids: [0, 1] }];
  assert.throws(() => replay(puzzle, previousActions), /Minimum 3 letters/);
  const previous = replay(puzzle, previousActions, 1);
  const updated = applyAction(puzzle, previous, { type: 'require-three-letters' });
  assert.deepEqual(updated.words, ['AT']); assert.deepEqual(updated.tray, previous.tray);
  assert.equal(updated.undosLeft, previous.undosLeft);
  assert.throws(() => applyAction(puzzle, updated, { type: 'submit', ids: [2, 3] }), /Minimum 3 letters/);
  const actions: Action[] = [...previousActions, { type: 'require-three-letters' }, { type: 'rescue' }];
  const assisted = replay(puzzle, actions, 1); const hint = findHint(puzzle, assisted)!;
  assert.equal(hint.word, 'FAKE');
  actions.push({ type: 'pick', id: 5 }, { type: 'submit', ids: hint.ids });
  assert.equal(replay(puzzle, actions, 1).status, 'won');
});

test('rare dictionary words remain valid submissions and can still end an older attempt', () => {
  const puzzle = flatPuzzle('FKE');
  const game = { ...freshGame(), taken: [0, 1, 2], tray: [0, 1, 2] };
  const completed = applyAction(puzzle, game, { type: 'submit', ids: [1, 2, 0] });
  assert.equal(completed.words[0], 'KEF'); assert.equal(completed.status, 'won');
});
test('replay rejects forged completion, extra undos, premature hints, and post-win moves', () => {
  const puzzle = makePuzzle('2026-11-25'); const actions: Action[] = [];
  for (const ids of puzzle.solution) { for (const id of ids) actions.push({ type: 'pick', id }); actions.push({ type: 'submit', ids }); }
  assert.equal(replay(puzzle, actions).status, 'won'); assert.throws(() => replay(puzzle, [...actions, { type: 'pick', id: 0 }]));
  assert.throws(() => replay(puzzle, [{ type: 'submit', ids: puzzle.solution[0]! }]));
  assert.throws(() => replay(puzzle, Array(5001).fill({ type: 'undo' })));
});

test('a full dictionary accepts ROTATE, RELIVE, inflections, and three-letter words', () => {
  assert.ok(WORDS.size > 274000);
  for (const word of ['ROTATE', 'RELIVE', 'ROTATED', 'RELIVED', 'CAT', 'DOG']) {
    assert.ok(WORDS.has(word), word);
    const puzzle = flatPuzzle(word + 'ZZZZZZZZ');
    const ids = [...word].map((_, id) => id);
    const game: Game = { ...freshGame(), taken: ids, tray: ids };
    const submitted = applyAction(puzzle, game, { type: 'submit', ids });
    assert.equal(submitted.words[0], word); assert.equal(submitted.tray.length, 0);
  }
});

test('short submissions prompt Minimum 3 letters without consuming or changing letters', () => {
  for (const word of ['A', 'I', 'AT', 'IN', 'GO', 'TO', 'ZZ']) {
    const puzzle = flatPuzzle(word + 'ABCDEFGH'); const ids = [...word].map((_, id) => id);
    const game: Game = { ...freshGame(), taken: ids, tray: ids }; const before = structuredClone(game);
    assert.throws(() => applyAction(puzzle, game, { type: 'submit', ids }), /^Error: Minimum 3 letters$/);
    assert.deepEqual(game, before);
    assert.deepEqual(possibleWords(puzzle, ids), []);
  }
});
test('anagram lookup respects repeated-letter counts and agrees with the dictionary', () => {
  const puzzle = flatPuzzle('ROTATES'); const words = possibleWords(puzzle, puzzle.tiles.map(t => t.id));
  assert.ok(words.includes('ROTATE')); assert.ok(words.includes('ROTATES')); assert.ok(!words.includes('ROTATED'));
  for (const word of words) assert.ok(WORDS.has(word));
});

test('the scattered deck has irregular coordinates, real overlaps, and safe screen bounds', () => {
  const puzzle = makePuzzle('2026-11-25');
  assert.ok(new Set(puzzle.tiles.map(t => Math.round(t.x))).size > 12);
  assert.ok(new Set(puzzle.tiles.map(t => Math.round(t.y))).size > 12);
  assert.ok(puzzle.tiles.some(t => !isExposed(puzzle, [], t.id)));
  for (const tile of puzzle.tiles) { assert.ok(tile.x >= 0 && tile.x + 64 <= 420); assert.ok(tile.y >= 0 && tile.y + 64 <= 323); }
});
