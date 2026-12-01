import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ensureGamePost } from '../src/server/posts';

function memoryStore() {
  const values = new Map<string, string>();
  return {
    values,
    async get(key: string) { return values.get(key); },
    async set(key: string, value: string, options?: { nx?: boolean }) { if (!options?.nx || !values.has(key)) values.set(key, value); },
    async del(...keys: string[]) { for (const key of keys) values.delete(key); },
  };
}

test('repeat installations and upgrades reuse the existing game post', async () => {
  const store = memoryStore(); let calls = 0;
  const create = async () => { calls++; return '/r/example/comments/abc/underword/'; };
  const first = await ensureGamePost(store, create);
  assert.equal(await ensureGamePost(store, create), first); assert.equal(calls, 1);
});

test('overlapping installation requests create only one game post', async () => {
  const store = memoryStore(); let calls = 0; let sequence = 0;
  const create = async () => { calls++; return '/r/example/comments/abc/underword/'; };
  const links = await Promise.all([ensureGamePost(store, create, Date.now, () => String(++sequence)), ensureGamePost(store, create, Date.now, () => String(++sequence))]);
  assert.equal(calls, 1); assert.equal(links.filter(Boolean).length, 1);
});

test('a failed post request releases its lock so installation can retry', async () => {
  const store = memoryStore();
  await assert.rejects(ensureGamePost(store, async () => { throw new Error('Reddit unavailable'); }), /Reddit unavailable/);
  assert.equal(store.values.size, 0);
  assert.equal(await ensureGamePost(store, async () => '/r/example/comments/abc/underword/'), '/r/example/comments/abc/underword/');
});
