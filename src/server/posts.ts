import type { DailyStore } from './daily-service';

type PostStore = Pick<DailyStore, 'get' | 'set' | 'del'>;
const POST_KEY = 'underword:game-post';
const LOCK_KEY = 'underword:game-post-lock';

// Installation events can be delivered again or overlap with an upgrade.
export async function ensureGamePost(store: PostStore, create: () => Promise<string>, now = Date.now, uuid: () => string = () => crypto.randomUUID()): Promise<string | null> {
  const existing = await store.get(POST_KEY);
  if (existing) return existing;
  const claim = uuid();
  await store.set(LOCK_KEY, claim, { nx: true, expiration: new Date(now() + 300000) });
  if (await store.get(LOCK_KEY) !== claim) return null;
  try {
    const cached = await store.get(POST_KEY);
    if (cached) return cached;
    const permalink = await create();
    await store.set(POST_KEY, permalink);
    return permalink;
  } finally {
    if (await store.get(LOCK_KEY) === claim) await store.del(LOCK_KEY);
  }
}
