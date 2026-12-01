import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';

await mkdir('artifacts', { recursive: true });
const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
try {
  const page = await browser.newPage(); const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    globalThis.devvit = { entrypoints: { game: 'http://127.0.0.1:5173/index.html' }, context: {} };
    globalThis.launchRequests = [];
    addEventListener('message', event => { if (event.data?.immersiveMode) globalThis.launchRequests.push(event.data.immersiveMode); });
  });
  for (const viewport of [{ width: 320, height: 432 }, { width: 390, height: 512 }, { width: 680, height: 512 }]) {
    await page.setViewportSize(viewport); await page.goto('http://127.0.0.1:5173/launch.html');
    await page.evaluate(() => document.fonts.ready);
    assert.equal(await page.evaluate(() => document.documentElement.scrollHeight > innerHeight || document.documentElement.scrollWidth > innerWidth), false);
    assert.equal(await page.locator('[data-tile]').count(), 0);
    assert.equal(await page.evaluate(() => localStorage.length), 0, 'The feed preview must not start or spend a daily attempt');
    await page.getByRole('button', { name: 'Play today’s challenge' }).click();
    await page.waitForFunction(() => globalThis.launchRequests.length > 0);
    const request = await page.evaluate(() => globalThis.launchRequests.at(-1));
    assert.equal(request.entryUrl, 'http://127.0.0.1:5173/index.html'); assert.equal(request.title, 'Underword');
    assert.equal(await page.locator('#launch-error').isHidden(), true);
    await page.screenshot({ path: `artifacts/reddit-launch-${viewport.width}.png` });
  }
  assert.deepEqual(errors, []);
  console.log('Reddit launch checks passed: feed bounds, trusted click opens expanded game, and no attempt starts in the preview.');
} finally { await browser.close(); }
