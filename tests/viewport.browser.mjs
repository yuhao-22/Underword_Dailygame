import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';

await mkdir('artifacts', { recursive: true });
const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
try {
  const errors = [];
  for (const { width, height, scale = 1 } of [{ width: 694, height: 595, scale: 1.5 }, { width: 840, height: 480 }, { width: 1662, height: 862, scale: 1.5 }, { width: 2560, height: 1440 }, { width: 1440, height: 900 }, { width: 1280, height: 720 }, { width: 1024, height: 768 }, { width: 768, height: 1024 }, { width: 390, height: 844 }, { width: 320, height: 740 }]) {
    const viewport = { width, height };
    const page = await browser.newPage({ viewport, deviceScaleFactor: scale, reducedMotion: 'reduce' });
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/api/init', route => route.fulfill({ json: { date: '2026-11-25', canPlay: true, accountBased: false, username: 'Guest', session: null, result: null, forfeited: false } }));
    await page.goto('http://127.0.0.1:5173/index.html'); await page.locator('[data-tile]').first().waitFor(); await page.evaluate(() => document.fonts.ready);
    assert.equal(await page.locator('html.reddit-game').count(), 1, 'Run the Vite server with --mode reddit');
    async function checkVisible() {
      assert.equal(await page.evaluate(() => document.documentElement.scrollHeight > innerHeight + 1 || document.documentElement.scrollWidth > innerWidth + 1), false, `Page scroll at ${viewport.width}×${viewport.height}`);
      for (const selector of ['#board', '#tray', '#submit-word', '#undo', '#hint', '#privacy']) {
        const bounds = await page.locator(selector).boundingBox();
        assert.ok(bounds && bounds.y >= 0 && bounds.y + bounds.height <= viewport.height + 1, `${selector} outside ${viewport.width}×${viewport.height}: ${JSON.stringify(bounds)}`);
      }
      const boardBounds = await page.locator('#board').boundingBox();
      assert.ok(boardBounds.width <= 680.5, 'Full-screen should not make the deck grow without a limit');
      if (width >= 620 && width < 900 && width >= height) {
        assert.ok(boardBounds.width >= 280, 'A small desktop modal must leave enough room for the deck');
        const trayBounds = await page.locator('.tray-section').boundingBox();
        assert.ok(trayBounds.x > boardBounds.x + boardBounds.width - 2, 'The compact desktop tray should sit beside the deck');
      }
      const lettering = await page.locator('.tile.exposed').first().evaluate(tile => ({ fontSize: parseFloat(getComputedStyle(tile).fontSize), width: tile.getBoundingClientRect().width }));
      assert.ok(lettering.fontSize <= 32.1 && lettering.fontSize <= lettering.width * .6, `Oversized tile lettering: ${JSON.stringify(lettering)}`);
    }
    await checkVisible();
    await page.locator('.tile.exposed').first().click(); assert.equal(await page.locator('.tray-slot.filled').count(), 1);
    await checkVisible();
    await page.screenshot({ path: `artifacts/reddit-game-${width}x${height}.png` });
    if (width === 694 || width === 390) {
      await page.locator('.tile.exposed').first().click();
      const trayIds = await page.locator('.tray-slot.filled').evaluateAll(tiles => tiles.map(tile => tile.dataset.tray));
      for (const id of trayIds) await page.locator(`[data-tray="${id}"]`).click();
      assert.equal(await page.locator('#word-status').innerText(), '');
      await page.locator('#submit-word').click();
      assert.equal(await page.locator('#word-status').innerText(), 'Minimum 3 letters');
      assert.equal(await page.locator('#toast').innerText(), 'Minimum 3 letters');
      assert.equal(await page.locator('.tray-slot.filled').count(), 2);
      await checkVisible();
      await page.screenshot({ path: `artifacts/minimum-three-${width}.png` });
    }
    await page.close();
  }
  const resultPage = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  resultPage.on('pageerror', error => errors.push(error.message));
  await resultPage.route('**/api/init', route => route.fulfill({ json: { date: '2026-11-25', canPlay: true, accountBased: false, username: 'Guest', session: null, result: null, forfeited: false } }));
  await resultPage.goto('http://127.0.0.1:5173/index.html'); await resultPage.locator('[data-tile]').first().waitFor();
  const puzzle = await resultPage.evaluate(async () => (await import('/src/shared/game.ts')).makePuzzle('2026-11-25'));
  for (const ids of puzzle.solution) {
    for (const id of ids) await resultPage.locator(`[data-tile="${id}"]`).click();
    await resultPage.keyboard.type(ids.map(id => puzzle.tiles[id].letter).join('')); await resultPage.keyboard.press('Enter');
  }
  await resultPage.locator('#daily-results').waitFor({ state: 'visible' });
  assert.equal(await resultPage.locator('body.game-ended').count(), 1);
  assert.match(await resultPage.locator('#daily-results').innerText(), /Deck cleared/);
  await resultPage.locator('#copy-result').scrollIntoViewIfNeeded(); assert.equal(await resultPage.locator('#copy-result').isVisible(), true);
  assert.equal(await resultPage.evaluate(() => getComputedStyle(document.body).overflowY), 'auto');
  assert.deepEqual(errors, []);
  console.log('Reddit viewport checks passed: desktop and mobile controls stay visible together; completed results remain accessible.');
} finally { await browser.close(); }
