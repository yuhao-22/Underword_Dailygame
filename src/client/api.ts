import type { Action } from '../shared/game';
import type { Session, DailyInit, DailyOutcome, Standing } from '../shared/daily';
export type { Session, DailyOutcome, Standing } from '../shared/daily';

export const IS_REDDIT = import.meta.env.MODE === 'reddit';

async function request<T>(path: string, data?: unknown): Promise<T> {
  const response = await fetch(`/api/${path}`, {
    method: data === undefined ? 'GET' : 'POST',
    headers: data === undefined ? {} : { 'Content-Type': 'application/json' },
    ...(data === undefined ? {} : { body: JSON.stringify(data) }),
    signal: AbortSignal.timeout(12000),
  });
  const body = await response.json();
  if (!response.ok) throw new Error(body.error || 'Reddit services are temporarily unavailable.');
  return body as T;
}
export const api = {
  init: () => request<DailyInit>('init'),
  start: () => request<Session>('session', {}),
  finish: (session: Session, actions: Action[]) => request<DailyOutcome>('finish', { sessionId: session.id, date: session.date, actions }),
  leaderboard: (date: string) => request<{ entries: Standing[] }>(`leaderboard?date=${encodeURIComponent(date)}`),
  forget: () => request<{ deleted: boolean }>('forget', {}),
};
