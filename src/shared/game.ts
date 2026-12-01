import { WORDS, HINT_WORDS, wordsFromLetters, DICTIONARY_VERSION, MIN_WORD_LENGTH } from './wordbook';

export type Tile = { id: number; letter: string; x: number; y: number; z: number; tilt: number };
export type Puzzle = { id: string; date: string; number: number; theme: string; description: string; words: string[]; tiles: Tile[]; solution: number[][] };
export type Action = { type: 'pick'; id: number } | { type: 'submit'; ids: number[] } | { type: 'undo' } | { type: 'hint'; at: number } | { type: 'rescue' } | { type: 'require-three-letters' };
export type Snapshot = { taken: number[]; tray: number[]; cleared: number[]; words: string[]; status: 'playing' | 'won' | 'lost' };
export type Game = Snapshot & { rescue: Tile[]; undosLeft: number; hintReadyAt: number; hintsUsed: number; attempts: number; minimumWordLength: 1 | 3 };
export const TILE_SIZE = 64;
export const CAPACITY = 7;
export const INITIAL_TILE_COUNT = 36;
export const HINT_COOLDOWN = 120000;
const FAMILIAR_WORDS = new Set([...HINT_WORDS, 'FAKE']);
const LEGACY_FAMILIAR_WORDS = new Set([...FAMILIAR_WORDS, 'A', 'I']);

export const THEMES = [
  { name: 'The Glasshouse', description: '', words: ['FLOWER', 'GARDEN', 'SPROUT', 'PETALS', 'LEAVES', 'FOREST'] },
  { name: 'The Night Market', description: '', words: ['MARKET', 'ORANGE', 'SPICES', 'BASKET', 'COFFEE', 'CHERRY'] },
  { name: 'The Tidal Pool', description: '', words: ['ISLAND', 'OCEANS', 'SHELLS', 'CORALS', 'SAILOR', 'SUNSET'] },
  { name: 'The Quiet Library', description: '', words: ['READER', 'WRITER', 'POETRY', 'QUILLS', 'NOVELS', 'BOOKED'] },
  { name: 'The Woodland Path', description: '', words: ['FOREST', 'BRANCH', 'ACORNS', 'LEAVES', 'STREAM', 'MEADOW'] },
];

function seedHash(str: string) {
  let h = 2166136261;
  for (const c of str) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}
function seeded(seed: number) {
  return () => {
    let t = seed += 0x6D2B79F5;
    t = Math.imul(t ^ t >>> 15, t | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function shuffled<T>(items: T[], random: () => number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [copy[i], copy[j]] = [copy[j], copy[i]]; }
  return copy;
}
export function utcDate(now = new Date()) { return now.toISOString().slice(0, 10); }
export function overlaps(a: Tile, b: Tile) {
  return Math.abs(a.x - b.x) < TILE_SIZE - 2 && Math.abs(a.y - b.y) < TILE_SIZE - 2;
}
export function isExposed(puzzle: Puzzle, taken: readonly number[], id: number) {
  const tile = puzzle.tiles[id];
  return Boolean(tile && !taken.includes(id) && !puzzle.tiles.some(other => other.z > tile.z && !taken.includes(other.id) && overlaps(tile, other)));
}
export function makePuzzle(date = utcDate()): Puzzle {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) throw new Error('Invalid puzzle date');
  const day = Math.floor((Date.parse(date) - Date.parse('2026-11-11')) / 86400000);
  const theme = THEMES[((day + 1) % THEMES.length + THEMES.length) % THEMES.length];
  const random = seeded(seedHash(`${DICTIONARY_VERSION}:scatter-v4:${date}`));
  const tiles: Tile[] = [];
  const layouts = [
    [[26, 35], [100, 20], [248, 20], [322, 36], [57, 110], [138, 91], [216, 94], [293, 112], [29, 210], [111, 192], [238, 192], [320, 211]],
    [[42, 54], [122, 50], [232, 51], [310, 57], [82, 132], [162, 124], [242, 132], [47, 220], [124, 205], [202, 216], [285, 222], [170, 40]],
    [[23, 81], [99, 24], [178, 59], [300, 30], [70, 163], [149, 132], [232, 121], [315, 159], [28, 235], [116, 222], [224, 227], [300, 246]],
  ];
  const mirror = random() > .5;
  for (let z = 0; z < 3; z++) {
    for (const [x, y] of layouts[z]!) {
      const id = tiles.length;
      tiles.push({ id, letter: '', x: (mirror ? 356 - x! : x!) + (random() - .5) * 9, y: y! + (random() - .5) * 9, z: id, tilt: (random() - .5) * 5 });
    }
  }
  const puzzle: Puzzle = { id: `uw4-${date}`, date, number: Math.max(1, day + 1), theme: theme.name, description: theme.description, words: shuffled(theme.words, random), tiles, solution: [] };
  // Allocate words along a legal removal order. Unlike random letter bags this always has a complete solution.
  const taken: number[] = [];
  for (const word of puzzle.words) {
    const ids: number[] = [];
    for (const letter of word) {
      const options = tiles.filter(tile => isExposed(puzzle, taken, tile.id));
      const maxZ = Math.max(...options.map(t => t.z));
      const preferred = options.filter(t => t.z === maxZ);
      const tile = preferred[Math.floor(random() * preferred.length)]!;
      tile.letter = letter; taken.push(tile.id); ids.push(tile.id);
    }
    puzzle.solution.push(ids);
  }
  return puzzle;
}
export function freshGame(minimumWordLength: 1 | 3 = MIN_WORD_LENGTH): Game { return { taken: [], tray: [], cleared: [], words: [], status: 'playing', rescue: [], undosLeft: 2, hintReadyAt: 0, hintsUsed: 0, attempts: 1, minimumWordLength }; }
function snapshot(game: Game): Snapshot { return { taken: [...game.taken], tray: [...game.tray], cleared: [...game.cleared], words: [...game.words], status: game.status }; }
export function activePuzzle(puzzle: Puzzle, game: Game): Puzzle { return { ...puzzle, tiles: [...puzzle.tiles, ...game.rescue] }; }
export function spell(puzzle: Puzzle, ids: readonly number[]) { return ids.map(id => puzzle.tiles[id]?.letter ?? '').join(''); }
export function possibleWords(puzzle: Puzzle, tray: readonly number[], minimumWordLength: 1 | 3 = MIN_WORD_LENGTH) {
  return wordsFromLetters(spell(puzzle, tray), minimumWordLength);
}
export function applyAction(puzzle: Puzzle, game: Game, action: Action): Game {
  if (game.status !== 'playing') throw new Error('Today’s attempt has ended. Come back tomorrow.');
  // An explicit boundary preserves accepted moves and rescue tile IDs from older saves.
  // New sessions already require three letters; this action can never lower the minimum.
  if (action.type === 'require-three-letters') return { ...game, minimumWordLength: MIN_WORD_LENGTH };
  if (action.type === 'hint') {
    if (!Number.isFinite(action.at) || action.at < 0 || action.at < game.hintReadyAt) throw new Error('Your next hint is still recharging.');
    return { ...game, hintsUsed: game.hintsUsed + 1, hintReadyAt: action.at + HINT_COOLDOWN };
  }
  if (action.type === 'undo') {
    if (game.undosLeft <= 0) throw new Error('Both undos have been used.');
    const id = game.tray.at(-1);
    if (id === undefined) throw new Error('No unsubmitted letter to return.');
    return { ...game, taken: game.taken.filter(tile => tile !== id), tray: game.tray.slice(0, -1), undosLeft: game.undosLeft - 1 };
  }
  if (action.type === 'rescue') {
    const letters = familiarEndgameRescue(puzzle, game);
    if (!letters) throw new Error('No finishing letters are needed.');
    const next = { ...game, rescue: [...game.rescue] };
    appendRescueTiles(activePuzzle(puzzle, game), next, letters);
    return next;
  }
  const board = activePuzzle(puzzle, game);
  const next: Game = { ...game, ...snapshot(game), rescue: [...game.rescue] };
  if (action.type === 'pick') {
    if (!Number.isInteger(action.id) || !isExposed(board, game.taken, action.id)) throw new Error('Uncover this letter by lifting the tiles above it.');
    if (game.tray.length >= CAPACITY) throw new Error('Your tray is full. Make a word to free some space.');
    next.taken.push(action.id); next.tray.push(action.id);
    if (next.tray.length === CAPACITY && possibleWords(board, next.tray, game.minimumWordLength).length === 0) next.status = 'lost';
  } else if (action.type === 'submit') {
    const ids = action.ids;
    if (!Array.isArray(ids) || ids.length === 0 || ids.length > game.tray.length || new Set(ids).size !== ids.length || ids.some(id => !Number.isInteger(id) || !game.tray.includes(id))) throw new Error('Choose letters from your tray.');
    if (ids.length < game.minimumWordLength) throw new Error('Minimum 3 letters');
    const word = spell(board, ids);
    if (!WORDS.has(word)) throw new Error('Word not found');
    next.tray = game.tray.filter(id => !ids.includes(id)); next.cleared.push(...ids); next.words.push(word);
    if (next.cleared.length === board.tiles.length && next.tray.length === 0) next.status = 'won';
  } else { throw new Error('Unknown action'); }
  if (next.status === 'playing') addEndgameRescue(puzzle, next, action.type === 'submit');
  return next;
}
export function replay(puzzle: Puzzle, actions: Action[], minimumWordLength: 1 | 3 = MIN_WORD_LENGTH) {
  if (!Array.isArray(actions) || actions.length > 5000) throw new Error('Invalid move log');
  return actions.reduce((game, action) => applyAction(puzzle, game, action), freshGame(minimumWordLength));
}
export function formatTime(ms: number) {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(seconds / 60).toString().padStart(2, '0')}:${(seconds % 60).toString().padStart(2, '0')}`;
}
export function findWordTiles(puzzle: Puzzle, ids: readonly number[], word: string): number[] | null {
  const pool = [...ids]; const result: number[] = [];
  for (const letter of word) { const index = pool.findIndex(id => puzzle.tiles[id]?.letter === letter); if (index < 0) return null; result.push(pool.splice(index, 1)[0]!); }
  return result;
}
// Find a safe next word from the current board and tray, checking the actual layering and capacity.
export function findHint(puzzle: Puzzle, game: Game): { word: string; ids: number[] } | null {
  puzzle = activePuzzle(puzzle, game);
  const vocabulary = game.minimumWordLength === 1 ? LEGACY_FAMILIAR_WORDS : FAMILIAR_WORDS;
  const trayWords = possibleWords(puzzle, game.tray, game.minimumWordLength).sort((a, b) => b.length - a.length);
  const already = trayWords.find(word => vocabulary.has(word));
  if (already) return { word: already, ids: findWordTiles(puzzle, game.tray, already)! };
  const candidates = [...puzzle.words, ...vocabulary];
  for (const word of candidates) {
    const needed: Record<string, number> = {};
    const trayPool = [...game.tray];
    for (const letter of word) {
      const index = trayPool.findIndex(id => puzzle.tiles[id]!.letter === letter);
      if (index >= 0) trayPool.splice(index, 1);
      else needed[letter] = (needed[letter] ?? 0) + 1;
    }
    const required = Object.values(needed).reduce((a, b) => a + b, 0);
    if (game.tray.length + required > CAPACITY) continue;
    let visits = 0;
    function search(taken: number[], selected: number[]): number[] | null {
      if (selected.length === required) return selected;
      if (++visits > 1500) return null;
      for (const tile of puzzle.tiles) {
        if (!needed[tile.letter] || !isExposed(puzzle, taken, tile.id)) continue;
        needed[tile.letter]!--;
        const found = search([...taken, tile.id], [...selected, tile.id]);
        needed[tile.letter]!++;
        if (found) return found;
      }
      return null;
    }
    const selected = search([...game.taken], []);
    if (selected) return { word, ids: findWordTiles(puzzle, [...game.tray, ...selected], word)! };
  }
  // Prefer a familiar word reachable from the board before falling back to an obscure tray entry.
  const fallback = trayWords[0];
  return fallback ? { word: fallback, ids: findWordTiles(puzzle, game.tray, fallback)! } : null;
}

// Record this assistance explicitly so older saved move logs keep exactly the same tile IDs.
// Dictionary membership still decides legal submissions and full-tray failure.
export function familiarEndgameRescue(puzzle: Puzzle, game: Game): string[] | null {
  const board = activePuzzle(puzzle, game);
  if (game.status !== 'playing' || !game.tray.length || game.tray.length >= CAPACITY || game.taken.length !== board.tiles.length) return null;
  const vocabulary = game.minimumWordLength === 1 ? LEGACY_FAMILIAR_WORDS : FAMILIAR_WORDS;
  if (possibleWords(board, game.tray, game.minimumWordLength).some(word => vocabulary.has(word))) return null;
  return finishingLetters([...spell(board, game.tray)], CAPACITY - game.tray.length, vocabulary);
}

function finishingLetters(available: string[], free: number, vocabulary: Iterable<string> = HINT_WORDS): string[] | null {
  let best: { missing: string[]; used: number } | null = null;
  for (const word of vocabulary) {
    const pool = [...available]; const missing: string[] = []; let used = 0;
    for (const letter of word) { const at = pool.indexOf(letter); if (at < 0) missing.push(letter); else { pool.splice(at, 1); used++; } }
    if (!used || !missing.length || missing.length > free || missing.length > 3) continue;
    if (!best || missing.length < best.missing.length || (missing.length === best.missing.length && used > best.used)) best = { missing, used };
  }
  return best?.missing ?? null;
}

function appendRescueTiles(board: Puzzle, game: Game, letters: string[]) {
  const nextZ = Math.max(...board.tiles.map(tile => tile.z)) + 1;
  letters.forEach((letter, i) => game.rescue.push({ id: board.tiles.length + i, letter, x: 106 + i * 68, y: 113, z: nextZ, tilt: 0 }));
}

function canPartition(letters: string, minimumWordLength: 1 | 3): boolean {
  const memo = new Map<string, boolean>();
  function solve(pool: string): boolean {
    if (!pool.length) return true;
    if (memo.has(pool)) return memo.get(pool)!;
    for (const word of wordsFromLetters(pool, minimumWordLength)) {
      if (!word.includes(pool[0]!)) continue;
      let rest = pool;
      for (const c of word) { const at = rest.indexOf(c); if (at < 0) { rest = '!'; break; } rest = rest.slice(0, at) + rest.slice(at + 1); }
      if (rest !== '!' && solve(rest)) { memo.set(pool, true); return true; }
    }
    memo.set(pool, false); return false;
  }
  return solve([...letters].sort().join(''));
}

// A short leftover pool need not partition into English words after an arbitrary valid
// submission. Add actual, exposed finishing letters rather than silently discarding leftovers.
function addEndgameRescue(puzzle: Puzzle, game: Game, afterSubmission: boolean) {
  const board = activePuzzle(puzzle, game);
  const remaining = board.tiles.filter(tile => !game.cleared.includes(tile.id));
  if (!remaining.length || remaining.length > 7) return;
  const deckEmpty = game.taken.length === board.tiles.length;
  if (!afterSubmission && !deckEmpty) return;
  const trayWords = possibleWords(board, game.tray, game.minimumWordLength);
  if (canPartition(remaining.map(t => t.letter).join(''), game.minimumWordLength) && !(deckEmpty && !trayWords.length)) return;
  if (deckEmpty && trayWords.length) return;
  const available = game.tray.length ? game.tray.map(id => board.tiles[id]!.letter) : remaining.filter(t => isExposed(board, game.taken, t.id)).map(t => t.letter);
  const free = CAPACITY - game.tray.length;
  const letters = finishingLetters(available, free);
  if (!letters) {
    if (deckEmpty && !trayWords.length) game.status = 'lost';
    return;
  }
  // Leave existing tiles untouched. These top-layer letters are additions, not undo moves.
  appendRescueTiles(board, game, letters);
}
