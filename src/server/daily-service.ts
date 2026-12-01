import { activePuzzle, makePuzzle, replay, utcDate, type Action } from '../shared/game';
import type { Session, DailyOutcome, DailyInit, Standing } from '../shared/daily';

export interface DailyStore {
  get(key: string): Promise<string | undefined>;
  set(key: string, value: string, options?: { nx?: boolean; expiration?: Date }): Promise<unknown>;
  del(...keys: string[]): Promise<unknown>;
  zAdd(key: string, ...members: { member: string; score: number }[]): Promise<unknown>;
  zRange(key: string, start: number, stop: number, options: { by: 'rank' }): Promise<{ member: string; score: number }[]>;
  zRem(key: string, members: string[]): Promise<unknown>;
  zRank(key: string, member: string): Promise<number | undefined>;
  expire(key: string, seconds: number): Promise<unknown>;
}
export class DailyError extends Error { constructor(message: string, public status: 400 | 401 | 403 | 409 = 400) { super(message); } }
const NS = 'uw4';
const TTL = 30 * 86400;
const key = (kind: string, date: string, user?: string) => `${NS}:${kind}:${date}${user ? ':' + user : ''}`;
type StoredOutcome = DailyOutcome & { username: string; sessionId: string };

export function dailyService(store: DailyStore, now = Date.now, uuid: () => string = () => crypto.randomUUID()) {
  const expiration = () => new Date(now() + TTL * 1000);
  async function rankedResult(date: string, user: string): Promise<DailyOutcome | null> {
    const raw = await store.get(key('r', date, user)); if (!raw) return null;
    const result = JSON.parse(raw) as StoredOutcome;
    const rank = result.won ? await store.zRank(key('board', date), user) : undefined;
    return { won: result.won, elapsed: result.elapsed, words: result.words, cleared: result.cleared, total: result.total, rank: rank === undefined ? null : rank + 1 };
  }
  return {
    async init(user?: string, username = 'Guest'): Promise<DailyInit> {
      const date = utcDate(new Date(now()));
      if (!user) return { date, canPlay: true, accountBased: false, username, session: null, result: null, forfeited: false };
      const [raw, claim, result] = await Promise.all([store.get(key('s', date, user)), store.get(key('claim', date, user)), rankedResult(date, user)]);
      const forfeited = claim === 'erased';
      return { date, canPlay: !result && !forfeited, accountBased: true, username, session: raw && !result && !forfeited ? JSON.parse(raw) as Session : null, result, forfeited };
    },
    async start(user: string): Promise<Session> {
      const date = utcDate(new Date(now()));
      if (await store.get(key('r', date, user))) throw new DailyError('You have already played today. Come back tomorrow.', 409);
      const candidate: Session = { id: uuid(), date, startedAt: now(), ranked: true, minimumWordLength: 3 };
      const claimKey = key('claim', date, user);
      await store.set(claimKey, JSON.stringify(candidate), { nx: true, expiration: new Date(Date.parse(date) + 86400000) });
      const canonical = await store.get(claimKey);
      if (!canonical || canonical === 'erased') throw new DailyError('Today’s attempt has already been used.', 409);
      await store.set(key('s', date, user), canonical, { nx: true, expiration: expiration() });
      return JSON.parse(canonical) as Session;
    },
    async finish(user: string, username: string, body: { sessionId: string; date: string; actions: Action[] }): Promise<DailyOutcome> {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(body.date ?? '') || !Array.isArray(body.actions) || body.actions.length > 5000) throw new DailyError('Invalid attempt report.');
      if (await store.get(key('claim', body.date, user)) === 'erased') throw new DailyError('Today’s attempt has already been used.', 409);
      const raw = await store.get(key('s', body.date, user)); if (!raw) throw new DailyError('This daily session is unavailable.');
      const session = JSON.parse(raw) as Session;
      if (session.id !== body.sessionId || session.date !== body.date) throw new DailyError('This report does not match your attempt.');
      let stored = await store.get(key('r', body.date, user));
      if (!stored) {
        const elapsed = now() - session.startedAt;
        if (elapsed < 0 || elapsed > 86400000) throw new DailyError('This attempt has expired.');
        if (body.actions.some(action => action.type === 'hint' && action.at > elapsed)) throw new DailyError('Invalid hint timing.');
        const puzzle = makePuzzle(body.date); const game = replay(puzzle, body.actions, session.minimumWordLength ?? 1);
        if (game.status === 'playing') throw new DailyError('This attempt is still in progress.');
        const candidate: StoredOutcome = { won: game.status === 'won', elapsed, words: game.words.length, cleared: game.cleared.length, total: activePuzzle(puzzle, game).tiles.length, rank: null, sessionId: session.id, username };
        await store.set(key('r', body.date, user), JSON.stringify(candidate), { nx: true, expiration: expiration() });
        stored = await store.get(key('r', body.date, user));
      }
      if (!stored) throw new DailyError('Could not save today’s result.');
      const result = JSON.parse(stored) as StoredOutcome;
      if (result.sessionId !== session.id) throw new DailyError('This attempt already has a result.', 409);
      if (result.won) {
        await store.set(key('p', body.date, user), JSON.stringify({ username: result.username, elapsed: result.elapsed, words: result.words }), { expiration: expiration() });
        await store.zAdd(key('board', body.date), { member: user, score: result.elapsed });
        await store.expire(key('board', body.date), TTL);
      }
      return (await rankedResult(body.date, user))!;
    },
    async leaderboard(user: string, date = utcDate(new Date(now()))): Promise<Standing[]> {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > utcDate(new Date(now()))) throw new DailyError('Invalid leaderboard date.');
      if (!await store.get(key('r', date, user)) && await store.get(key('claim', date, user)) !== 'erased') throw new DailyError('Finish today’s attempt to see the leaderboard.', 403);
      const top = await store.zRange(key('board', date), 0, 19, { by: 'rank' });
      const rows = await Promise.all(top.map(async (row, index) => {
        const raw = await store.get(key('p', date, row.member));
        return raw ? { ...JSON.parse(raw) as { username: string; elapsed: number; words: number }, rank: index + 1, me: row.member === user } : null;
      }));
      return rows.filter((row): row is Standing => row !== null);
    },
    async forget(user: string, accountDeleted = false) {
      const today = utcDate(new Date(now()));
      const hadAttempt = Boolean(await store.get(key('claim', today, user)) || await store.get(key('s', today, user)) || await store.get(key('r', today, user)));
      if (hadAttempt && !accountDeleted) await store.set(key('claim', today, user), 'erased', { expiration: new Date(Date.parse(today) + 86400000) });
      for (let day = 0; day <= 31; day++) {
        const date = utcDate(new Date(now() - day * 86400000));
        await Promise.all(['uw', 'uw2', 'uw3', NS].flatMap(prefix => [
          store.del(`${prefix}:s:${date}:${user}`, `${prefix}:r:${date}:${user}`, `${prefix}:p:${date}:${user}`),
          store.zRem(`${prefix}:board:${date}`, [user]),
          ...(accountDeleted ? [store.del(`${prefix}:claim:${date}:${user}`)] : []),
        ]));
      }
    },
  };
}
