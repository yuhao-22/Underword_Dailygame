import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { serve } from '@hono/node-server';
import { createServer, getServerPort, context, redis, reddit } from '@devvit/web/server';
import { makePuzzle, type Action } from '../shared/game';
import { dailyService, DailyError } from './daily-service';
import { ensureGamePost } from './posts';

const app = new Hono();
const daily = dailyService(redis);
app.use('/api/*', bodyLimit({ maxSize: 262144 }));
app.use('/api/*', async (c, next) => { c.header('Cache-Control', 'no-store'); await next(); });
app.onError((error, c) => c.json({ error: error.message || 'This request could not be completed.' }, error instanceof DailyError ? error.status : 400));
app.get('/api/init', async c => c.json(await daily.init(context.userId, context.username)));
app.post('/api/session', async c => {
  if (!context.userId) return c.json({ error: 'Log in to Reddit for an account-based daily attempt.' }, 401);
  return c.json(await daily.start(context.userId));
});
app.post('/api/finish', async c => {
  if (!context.userId) return c.json({ error: 'A Reddit account is required to verify this result.' }, 401);
  const body = await c.req.json<{ sessionId: string; date: string; actions: Action[] }>();
  return c.json(await daily.finish(context.userId, context.username ?? '[deleted]', body));
});
app.get('/api/leaderboard', async c => {
  if (!context.userId) return c.json({ entries: [] });
  return c.json({ entries: await daily.leaderboard(context.userId, c.req.query('date')) });
});
app.post('/api/forget', async c => { if (context.userId) await daily.forget(context.userId); return c.json({ deleted: true }); });
app.post('/internal/triggers/account-delete', async c => {
  const body = await c.req.json<{ userId: string }>();
  if (body.userId && /^t2_[a-z0-9]+$/.test(body.userId)) await daily.forget(body.userId, true);
  return c.json({ status: 'ok' });
});
app.post('/internal/triggers/ensure-game-post', async c => {
  const permalink = await ensureGamePost(redis, async () => {
    if (!context.subredditName) throw new Error('The game must be installed in a subreddit.');
    const post = await reddit.submitCustomPost({
      subredditName: context.subredditName,
      title: 'Underword — The Daily Word Dig',
      textFallback: { text: 'Uncover layered letters, make English words, and clear the deck and tray. A fresh timed challenge every day.' },
    });
    console.info('Underword game post created:', post.permalink);
    return post.permalink;
  });
  if (permalink) console.info('Underword game post:', permalink);
  return c.json({ status: 'ok' });
});
app.post('/internal/menu/create-post', async c => {
  const puzzle = makePuzzle();
  if (!context.subredditName) throw new Error('Open this action from an installed subreddit.');
  const post = await reddit.submitCustomPost({
    subredditName: context.subredditName,
    title: `Underword · ${puzzle.date} · Daily word challenge`,
    textFallback: { text: 'One daily attempt. Uncover layered letters, make English words, and clear the deck and tray. Open this interactive Reddit post to play.' },
  });
  return c.json({ navigateTo: post.permalink });
});
serve({ fetch: app.fetch, createServer, port: getServerPort() });
