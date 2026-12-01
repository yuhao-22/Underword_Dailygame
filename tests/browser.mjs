import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';

await mkdir('artifacts', { recursive: true });
const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
const errors = [];
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1100 }, reducedMotion: 'reduce' });
  const page = await context.newPage(); page.on('pageerror', error => errors.push(error.message));
  await page.clock.install({ time: new Date('2026-11-25T14:00:00Z') });
  await page.goto('http://127.0.0.1:5173/'); await page.locator('[data-tile]').first().waitFor(); await page.evaluate(() => document.fonts.ready);
  assert.equal(await page.locator('[data-tile]').count(), 36);
  assert.equal(await page.locator('#daily-number,#restart,.footer-flower').count(), 0);
  assert.doesNotMatch(await page.locator('body').innerText(), /A little wordplay|Spell a dictionary word|Same puzzle for everyone/);
  const buttonColor = await page.locator('#submit-word').evaluate(el => getComputedStyle(el).backgroundColor); assert.equal(buttonColor, 'rgb(49, 94, 72)');
  assert.equal(await page.locator('#word-status').innerText(), '');
  await page.screenshot({ path: 'artifacts/desktop-v4.png', fullPage: true });
  const puzzle = await page.evaluate(async () => (await import('/src/shared/game.ts')).makePuzzle());
  const ids = puzzle.solution[0];
  for (const id of ids.slice(0, 3)) await page.locator(`[data-tile="${id}"]`).click();
  await page.locator('#undo').click(); await page.locator('#undo').click(); assert.equal(await page.locator('#undo-label').innerText(), 'Undo ×0');
  assert.equal(await page.locator('.tray-slot.filled').count(), 1);
  for (const id of ids.slice(1)) await page.locator(`[data-tile="${id}"]`).click();
  const beforeShortSubmit = await page.evaluate(() => localStorage.getItem('underword-v1:daily-attempt:2026-11-25'));
  for (const [length, method] of [[2, 'click'], [1, 'enter']]) {
    if (await page.locator('#clear-draft').isEnabled()) await page.locator('#clear-draft').click();
    for (const id of ids.slice(0, length)) await page.locator(`[data-tray="${id}"]`).click();
    assert.equal(await page.locator('#word-status').innerText(), '');
    if (method === 'click') await page.locator('#submit-word').click(); else await page.keyboard.press('Enter');
    assert.equal(await page.locator('#word-status').innerText(), 'Minimum 3 letters');
    assert.equal(await page.locator('#toast').innerText(), 'Minimum 3 letters');
    assert.equal(await page.locator('.tray-slot.filled').count(), 6);
    assert.equal(await page.locator('#submit-word').evaluate(el => getComputedStyle(el).backgroundColor), buttonColor);
    assert.equal(await page.evaluate(() => localStorage.getItem('underword-v1:daily-attempt:2026-11-25')), beforeShortSubmit);
  }
  await page.locator('#clear-draft').click();
  const olderShortWordSave = await page.evaluate(async saved => {
    const { makePuzzle, replay } = await import('/src/shared/game.ts');
    const { WORDS } = await import('/src/shared/wordbook.ts');
    const state = JSON.parse(saved); const p = makePuzzle('2026-11-25'); const ids = p.solution[0];
    const pair = ids.flatMap(a => ids.filter(b => a !== b && WORDS.has(p.tiles[a].letter + p.tiles[b].letter)).map(b => [a, b]))[0];
    if (!pair) throw new Error('No legacy two-letter word fixture');
    state.actions = state.actions.filter(action => action.type !== 'require-three-letters');
    state.actions.push({ type: 'submit', ids: pair });
    const game = replay(p, state.actions, 1);
    return { state, word: game.words[0], traySize: game.tray.length };
  }, beforeShortSubmit);
  const olderContext = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  await olderContext.addInitScript(saved => {
    const key = 'underword-v1:daily-attempt:2026-11-25';
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(saved));
  }, olderShortWordSave.state);
  const olderPage = await olderContext.newPage(); olderPage.on('pageerror', error => errors.push(error.message));
  await olderPage.clock.install({ time: new Date('2026-11-25T14:01:00Z') });
  await olderPage.goto('http://127.0.0.1:5173/'); await olderPage.locator('.tray-slot.filled').first().waitFor();
  assert.equal(await olderPage.locator('.word-chip').innerText(), olderShortWordSave.word);
  assert.equal(await olderPage.locator('.tray-slot.filled').count(), olderShortWordSave.traySize);
  assert.equal(await olderPage.locator('#undo-label').innerText(), 'Undo ×0');
  const migratedLog = await olderPage.evaluate(() => JSON.parse(localStorage.getItem('underword-v1:daily-attempt:2026-11-25')).actions);
  assert.deepEqual(migratedLog.slice(0, -1), olderShortWordSave.state.actions);
  assert.equal(migratedLog.at(-1).type, 'require-three-letters');
  for (const tile of await olderPage.locator('.tray-slot.filled').all().then(tiles => tiles.slice(0, 2))) await tile.click();
  await olderPage.locator('#submit-word').click(); assert.equal(await olderPage.locator('#word-status').innerText(), 'Minimum 3 letters');
  const oldTimer = await olderPage.locator('#timer').innerText(); await olderPage.clock.fastForward(2000);
  assert.notEqual(await olderPage.locator('#timer').innerText(), oldTimer);
  await olderPage.reload(); await olderPage.locator('.tray-slot.filled').first().waitFor();
  assert.equal(await olderPage.locator('.word-chip').innerText(), olderShortWordSave.word);
  await olderContext.close();
  const invalid = await page.evaluate(async ids => {
    const { WORDS } = await import('/src/shared/wordbook.ts'); const { makePuzzle, spell } = await import('/src/shared/game.ts'); const p = makePuzzle();
    for (const a of ids) for (const b of ids) for (const c of ids) if (a !== b && b !== c && a !== c && !WORDS.has(spell(p, [a, b, c]))) return [a, b, c];
    throw new Error('No invalid fixture');
  }, ids);
  for (const id of invalid) await page.locator(`[data-tray="${id}"]`).click();
  assert.equal(await page.locator('#word-status').innerText(), '');
  await page.locator('#submit-word').click(); assert.equal(await page.locator('#word-status').innerText(), 'Word not found');
  assert.equal(await page.locator('#submit-word').evaluate(el => getComputedStyle(el).backgroundColor), buttonColor);
  await page.locator('#hint').click(); assert.equal(await page.locator('#hint').isDisabled(), true);
  assert.equal(await page.locator('.tray-slot.hinted').count(), 6); assert.equal((await page.locator('#word-draft').innerText()).length, 6);
  await page.clock.fastForward(60000); const offset = await page.locator('#hint-ring').evaluate(el => Number(el.style.strokeDashoffset)); assert.ok(offset > 49 && offset < 52);
  await page.reload(); await page.locator('.tray-slot.filled').first().waitFor(); assert.equal(await page.locator('.tray-slot.filled').count(), 6); assert.equal(await page.locator('#undo-label').innerText(), 'Undo ×0'); assert.equal(await page.locator('#hint').isDisabled(), true);
  await page.clock.fastForward(60000); assert.equal(await page.locator('#hint').isEnabled(), true);
  await page.locator('#hint').click(); await page.locator('#submit-word').click();
  for (const word of puzzle.solution.slice(1)) {
    for (const id of word) await page.locator(`[data-tile="${id}"]`).click();
    await page.keyboard.type(word.map(id => puzzle.tiles[id].letter).join('')); await page.keyboard.press('Enter');
  }
  await page.locator('#daily-results').waitFor({ state: 'visible' });
  assert.match(await page.locator('#daily-results').innerText(), /Deck cleared/); assert.match(await page.locator('#daily-results').innerText(), /Today’s leaderboard/);
  assert.equal(await page.locator('.standings-table tr.me').count(), 1); assert.equal(await page.locator('#game').isHidden(), true);
  assert.equal(await page.locator('#play-again,#restart').count(), 0);
  assert.equal(await page.locator('#prototype-retry').innerText(), 'Try again');
  assert.match(await page.locator('.prototype-demo-note').innerText(), /Prototype demonstration only/);
  const time = await page.locator('#timer').innerText(); await page.clock.fastForward(2200); assert.equal(await page.locator('#timer').innerText(), time);
  await page.screenshot({ path: 'artifacts/result-v4.png', fullPage: true });
  await page.locator('#daily-results').screenshot({ path: 'artifacts/prototype-try-again.png' });
  await page.reload(); await page.locator('#daily-results').waitFor({ state: 'visible' }); assert.equal(await page.locator('#game').isHidden(), true);
  assert.match(await page.locator('#daily-results').innerText(), /Deck cleared/);
  const secondTab = await context.newPage(); await secondTab.clock.install({ time: new Date('2026-11-25T14:05:00Z') }); await secondTab.goto('http://127.0.0.1:5173/'); await secondTab.locator('#daily-results').waitFor({ state: 'visible' }); assert.equal(await secondTab.locator('#game').isHidden(), true); await secondTab.close();
  const originalDailyResults = await page.evaluate(() => localStorage.getItem('underword-v1:results'));
  const originalStanding = await page.locator('.standings-table tr.me td:last-child').innerText();
  await page.locator('#prototype-retry').click();
  await page.locator('#game').waitFor({ state: 'visible' });
  assert.equal(await page.locator('[data-tile]').count(), 36); assert.equal(await page.locator('#timer').innerText(), '00:00');
  assert.equal(await page.locator('#undo-label').innerText(), 'Undo ×2'); assert.equal(await page.locator('#hint').isEnabled(), true);
  assert.equal(await page.locator('#mode-name').innerText(), 'Prototype demo');
  for (const [index, word] of puzzle.solution.entries()) {
    for (const [letterIndex, id] of word.entries()) {
      await page.locator(`[data-tile="${id}"]`).click();
      if (index === 0 && letterIndex === 0) {
        await page.clock.fastForward(5000); await page.reload(); await page.locator('.tray-slot.filled').waitFor();
        assert.equal(await page.locator('#mode-name').innerText(), 'Prototype demo'); assert.equal(await page.locator('.tray-slot.filled').count(), 1);
      }
    }
    await page.keyboard.type(word.map(id => puzzle.tiles[id].letter).join('')); await page.keyboard.press('Enter');
  }
  await page.locator('#daily-results').waitFor({ state: 'visible' });
  assert.equal(await page.locator('.daily-result-label').innerText(), 'PROTOTYPE DEMO RESULT');
  assert.equal(await page.evaluate(() => localStorage.getItem('underword-v1:results')), originalDailyResults);
  assert.equal(await page.locator('.standings-table tr.me td:last-child').innerText(), originalStanding);
  assert.equal(await page.locator('#prototype-retry').isVisible(), true);
  await page.clock.fastForward(11 * 3600000); await page.locator('#next-day').waitFor({ state: 'visible' }); await page.locator('#next-day').click();
  await page.locator('[data-tile]').first().waitFor(); await page.locator('#game').waitFor({ state: 'visible' }); assert.equal(await page.locator('[data-tile]').count(), 36); assert.equal(await page.locator('#timer').innerText(), '00:00');
  assert.equal(await page.locator('#mode-name').innerText(), 'Daily challenge');
  for (const size of [{ width: 390, height: 844 }, { width: 320, height: 740 }, { width: 768, height: 1024 }]) {
    await page.setViewportSize(size); await page.screenshot({ path: `artifacts/deck-v4-${size.width}.png`, fullPage: true });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `Overflow at ${size.width}`);
  }
  const context2 = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const failedPage = await context2.newPage(); failedPage.on('pageerror', error => errors.push(error.message));
  await failedPage.clock.install({ time: new Date('2026-11-25T14:00:00Z') }); await failedPage.goto('http://127.0.0.1:5173/'); await failedPage.locator('[data-tile]').first().waitFor();
  const failedActions = await failedPage.evaluate(async () => {
    const { makePuzzle, freshGame, applyAction, isExposed } = await import('/src/shared/game.ts'); const p = makePuzzle(); const seen = new Set();
    function search(g, path) {
      if (path.length === 7) return g.status === 'lost' ? path : null;
      const key = [...g.taken].sort((a, b) => a - b).join(','); if (seen.has(key)) return null; seen.add(key);
      for (const t of p.tiles.filter(t => !'AEIOUY'.includes(t.letter) && isExposed(p, g.taken, t.id))) { const a = { type: 'pick', id: t.id }; const found = search(applyAction(p, g, a), [...path, a]); if (found) return found; }
      return null;
    }
    return search(freshGame(), []);
  });
  assert.ok(failedActions);
  for (const action of failedActions) await failedPage.locator(`[data-tile="${action.id}"]`).click();
  await failedPage.locator('#daily-results').waitFor({ state: 'visible' }); assert.match(await failedPage.locator('#daily-results').innerText(), /Today’s attempt has ended/);
  const failedTime = await failedPage.locator('#timer').innerText(); await failedPage.clock.fastForward(5000); assert.equal(await failedPage.locator('#timer').innerText(), failedTime);
  assert.equal(await failedPage.locator('.standings-table').count(), 0); await failedPage.reload(); await failedPage.locator('#daily-results').waitFor({ state: 'visible' }); assert.equal(await failedPage.locator('#game').isHidden(), true);
  await failedPage.locator('#privacy').click(); await failedPage.locator('#forget-data').click(); await failedPage.locator('#delete-confirm').click();
  await failedPage.locator('#daily-results').waitFor({ state: 'visible' }); assert.match(await failedPage.locator('#daily-results').innerText(), /attempt is closed/);
  await failedPage.reload(); await failedPage.locator('#daily-results').waitFor({ state: 'visible' }); assert.equal(await failedPage.locator('#game').isHidden(), true);

  const legacyFixture = await page.evaluate(async () => {
    const { makePuzzle, replay, spell, findWordTiles, utcDate } = await import('/src/shared/game.ts');
    let p;
    for (let day = 0; day < 365; day++) {
      const candidate = makePuzzle(utcDate(new Date(Date.UTC(2026, 10, 1 + day))));
      if (candidate.words.at(-1) === 'FOREST') { p = candidate; break; }
    }
    if (!p) throw new Error('No FOREST endgame fixture');
    const first = p.solution[0][0];
    const actions = [{ type: 'pick', id: first }, { type: 'undo' }, { type: 'pick', id: first }, { type: 'undo' }];
    for (const ids of p.solution.slice(0, -1)) actions.push(...ids.map(id => ({ type: 'pick', id })), { type: 'submit', ids });
    const last = p.solution.at(-1);
    actions.push(...last.map(id => ({ type: 'pick', id })), { type: 'submit', ids: findWordTiles(p, last, 'SORT') });
    const game = replay(p, actions, 1);
    if (spell(p, game.tray) !== 'FE' || game.rescue.length) throw new Error('Legacy fixture must have only F/E remaining');
    return { date: p.date, saved: { puzzleId: p.id, actions, startedAt: Date.parse(p.date + 'T12:00:00Z'), stoppedAt: 0, session: null, forfeited: false, outcome: null } };
  });
  const rescueContext = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  await rescueContext.addInitScript(fixture => {
    const key = 'underword-v1:daily-attempt:' + fixture.date;
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(fixture.saved));
  }, legacyFixture);
  const rescuePage = await rescueContext.newPage(); rescuePage.on('pageerror', error => errors.push(error.message));
  await rescuePage.clock.install({ time: new Date(legacyFixture.date + 'T14:00:00Z') });
  await rescuePage.goto('http://127.0.0.1:5173/'); await rescuePage.locator('.rescue-tile').waitFor();
  assert.equal(await rescuePage.locator('.rescue-tile').count(), 1);
  assert.equal(await rescuePage.locator('.tray-slot.filled').count(), 2);
  assert.equal(await rescuePage.locator('#undo-label').innerText(), 'Undo ×0');
  assert.equal(await rescuePage.locator('#timer').innerText(), '120:00');
  const rescueLog = await rescuePage.evaluate(date => JSON.parse(localStorage.getItem('underword-v1:daily-attempt:' + date)).actions, legacyFixture.date);
  assert.deepEqual(rescueLog.slice(0, -2), legacyFixture.saved.actions);
  assert.equal(rescueLog.at(-2).type, 'require-three-letters'); assert.equal(rescueLog.at(-1).type, 'rescue');
  await rescuePage.reload(); await rescuePage.locator('.rescue-tile').waitFor();
  assert.equal(await rescuePage.locator('.rescue-tile').count(), 1, 'Reload must not add a second set of letters');
  await rescuePage.locator('#hint').click(); assert.match(await rescuePage.locator('#context-hint').innerText(), /Hint: ELF/);
  await rescuePage.screenshot({ path: 'artifacts/familiar-endgame-mobile.png', fullPage: true });
  await rescuePage.locator('.rescue-tile').click(); assert.equal(await rescuePage.locator('#word-draft').innerText(), 'ELF');
  await rescuePage.locator('#submit-word').click(); await rescuePage.locator('#daily-results').waitFor({ state: 'visible' });
  assert.match(await rescuePage.locator('#daily-results').innerText(), /Deck cleared/);
  assert.match(await rescuePage.locator('.result-stats').innerText(), /37\/37/);
  assert.deepEqual(errors, []);
  console.log('Browser checks passed: daily limits and standings, demo replay, tools, responsive layout, legacy endgame assistance, preserved timer and undos, and rescue-assisted completion.');
} finally { await browser.close(); }
