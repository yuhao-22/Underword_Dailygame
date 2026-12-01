import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dailyService, type DailyStore } from '../src/server/daily-service';
import { makePuzzle, freshGame, applyAction, isExposed, utcDate, type Action, type Game } from '../src/shared/game';
import { WORDS } from '../src/shared/wordbook';

class MemoryStore implements DailyStore {
  values = new Map<string, string>(); sets = new Map<string, Map<string, number>>();
  async get(key: string) { return this.values.get(key); }
  async set(key: string, value: string, opts?: { nx?: boolean; expiration?: Date }) { if (opts?.nx && this.values.has(key)) return ''; this.values.set(key, value); return 'OK'; }
  async del(...keys: string[]) { for (const key of keys) this.values.delete(key); }
  async zAdd(key: string, ...members: { member: string; score: number }[]) { const set = this.sets.get(key) ?? new Map(); for (const row of members) set.set(row.member, row.score); this.sets.set(key, set); }
  async zRange(key: string, start: number, stop: number) { return [...(this.sets.get(key) ?? new Map())].map(([member, score]) => ({ member, score })).sort((a, b) => a.score - b.score || a.member.localeCompare(b.member)).slice(start, stop + 1); }
  async zRem(key: string, members: string[]) { for (const member of members) this.sets.get(key)?.delete(member); }
  async zRank(key: string, member: string) { const rank = (await this.zRange(key, 0, 999)).findIndex(row => row.member === member); return rank < 0 ? undefined : rank; }
  async expire() { /* Clock rollover tests use distinct date keys. */ }
}
function winningLog(date: string): Action[] {
  return makePuzzle(date).solution.flatMap(ids => [...ids.map(id => ({ type: 'pick' as const, id })), { type: 'submit' as const, ids }]);
}
function losingLog(date: string): Action[] {
  const puzzle = makePuzzle(date); const seen = new Set<string>();
  function search(game: Game, actions: Action[]): Action[] | null {
    if (actions.length === 7) return game.status === 'lost' ? actions : null;
    const key = [...game.taken].sort((a, b) => a - b).join(','); if (seen.has(key)) return null; seen.add(key);
    for (const tile of puzzle.tiles.filter(t => !'AEIOUY'.includes(t.letter) && isExposed(puzzle, game.taken, t.id))) {
      const action = { type: 'pick' as const, id: tile.id }; const found = search(applyAction(puzzle, game, action), [...actions, action]); if (found) return found;
    }
    return null;
  }
  const result = search(freshGame(), []); assert.ok(result, 'A legal no-word tray fixture must exist'); return result;
}
test('simultaneous starts share one canonical attempt and timer', async () => {
  const store = new MemoryStore(); let id = 0;
  const daily = dailyService(store, () => Date.parse('2026-11-25T12:00:00Z'), () => String(++id));
  const sessions = await Promise.all([daily.start('t2_a'), daily.start('t2_a'), daily.start('t2_a')]);
  assert.equal(new Set(sessions.map(s => s.id)).size, 1); assert.equal(new Set(sessions.map(s => s.startedAt)).size, 1);
  assert.deepEqual((await daily.init('t2_a')).session, sessions[0]);
});

test('new Reddit sessions enforce three letters on the server and older sessions can migrate accepted history', async () => {
  const store = new MemoryStore(); const daily = dailyService(store, () => Date.parse('2026-11-25T12:00:00Z'));
  const session = await daily.start('t2_new'); assert.equal(session.minimumWordLength, 3);
  const puzzle = makePuzzle(session.date); const ids = puzzle.solution[0]!;
  const pair = ids.flatMap(a => ids.filter(b => a !== b && WORDS.has(puzzle.tiles[a]!.letter + puzzle.tiles[b]!.letter)).map(b => [a, b]))[0]!;
  assert.ok(pair, 'A valid two-letter dictionary entry must exist in the fixture');
  const oldActions: Action[] = [...ids.map(id => ({ type: 'pick' as const, id })), { type: 'submit', ids: pair }];
  await assert.rejects(daily.finish('t2_new', 'new', { sessionId: session.id, date: session.date, actions: oldActions }), /Minimum 3 letters/);
  const older = await daily.start('t2_old'); const { minimumWordLength: _minimum, ...legacy } = older;
  await store.set(`uw4:s:${older.date}:t2_old`, JSON.stringify(legacy));
  await assert.rejects(daily.finish('t2_old', 'old', { sessionId: older.id, date: older.date, actions: oldActions }), /still in progress/);
  const remaining = ids.filter(id => !pair.includes(id));
  const updatedActions: Action[] = [...oldActions, { type: 'require-three-letters' }, { type: 'submit', ids: remaining.slice(0, 2) }];
  await assert.rejects(daily.finish('t2_old', 'old', { sessionId: older.id, date: older.date, actions: updatedActions }), /Minimum 3 letters/);
  assert.equal((await daily.init('t2_old')).result, null);
});
test('a completed win is idempotent, blocks a second attempt, and appears in standings', async () => {
  const store = new MemoryStore(); let clock = Date.parse('2026-11-25T12:00:00Z'); const daily = dailyService(store, () => clock);
  const session = await daily.start('t2_a');
  await assert.rejects(daily.leaderboard('t2_a'), /Finish/);
  clock += 65000; const body = { sessionId: session.id, date: session.date, actions: winningLog(session.date) };
  const result = await daily.finish('t2_a', 'player_a', body); assert.equal(result.won, true); assert.equal(result.rank, 1); assert.equal(result.elapsed, 65000);
  clock += 30000; assert.deepEqual(await daily.finish('t2_a', 'player_a', body), result);
  assert.equal((await daily.init('t2_a')).canPlay, false); await assert.rejects(daily.start('t2_a'), /already played/);
  assert.deepEqual((await daily.leaderboard('t2_a')).map(row => row.username), ['player_a']);
});
test('a failed attempt also consumes the day and cannot later be replaced by a win', async () => {
  const store = new MemoryStore(); let clock = Date.parse('2026-11-25T12:00:00Z'); const daily = dailyService(store, () => clock);
  const session = await daily.start('t2_a'); clock += 12000;
  const failed = await daily.finish('t2_a', 'player_a', { sessionId: session.id, date: session.date, actions: losingLog(session.date) });
  assert.equal(failed.won, false); assert.equal((await daily.init('t2_a')).canPlay, false);
  await assert.rejects(daily.start('t2_a'), /already played/);
  const retried = await daily.finish('t2_a', 'player_a', { sessionId: session.id, date: session.date, actions: winningLog(session.date) });
  assert.deepEqual(retried, failed); assert.deepEqual(await daily.leaderboard('t2_a'), []);
});
test('standings compare real users by server time and a new UTC date unlocks play', async () => {
  const store = new MemoryStore(); let clock = Date.parse('2026-11-25T12:00:00Z'); const daily = dailyService(store, () => clock);
  const a = await daily.start('t2_a'); const b = await daily.start('t2_b'); clock += 25000;
  await daily.finish('t2_b', 'faster', { sessionId: b.id, date: b.date, actions: winningLog(b.date) }); clock += 20000;
  await daily.finish('t2_a', 'slower', { sessionId: a.id, date: a.date, actions: winningLog(a.date) });
  assert.deepEqual((await daily.leaderboard('t2_a')).map(row => [row.username, row.rank]), [['faster', 1], ['slower', 2]]);
  clock = Date.parse('2026-11-26T00:00:01Z'); assert.equal((await daily.init('t2_a')).canPlay, true); assert.equal((await daily.start('t2_a')).date, utcDate(new Date(clock)));
});
test('erasure removes scores without granting another daily attempt; account deletion removes the marker', async () => {
  const store = new MemoryStore(); let clock = Date.parse('2026-11-25T12:00:00Z'); const daily = dailyService(store, () => clock);
  const session = await daily.start('t2_a'); clock += 20000;
  await daily.finish('t2_a', 'player_a', { sessionId: session.id, date: session.date, actions: winningLog(session.date) });
  await daily.forget('t2_a'); assert.equal((await daily.init('t2_a')).forfeited, true); await assert.rejects(daily.start('t2_a'), /already been used/);
  assert.equal(store.values.size, 1); await daily.forget('t2_a', true); assert.equal(store.values.size, 0);
});
