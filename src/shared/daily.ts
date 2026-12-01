export type Session = { id: string; date: string; startedAt: number; ranked: boolean; minimumWordLength?: 3 };
export type DailyOutcome = { won: boolean; elapsed: number; words: number; cleared: number; total: number; rank: number | null };
export type Standing = { rank: number; username: string; elapsed: number; words: number; me: boolean };
export type DailyInit = { date: string; canPlay: boolean; accountBased: boolean; username: string; session: Session | null; result: DailyOutcome | null; forfeited: boolean };
