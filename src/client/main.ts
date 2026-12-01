import './styles.css';
import './reddit-layout.css';
import { createIcons, Layers2, Sprout, CircleHelp, Timer, MousePointer2, Delete, Check, Undo2, Lightbulb, BookOpen, X, Copy } from 'lucide';
import { applyAction, freshGame, makePuzzle, activePuzzle, isExposed, spell, formatTime, findHint, familiarEndgameRescue, replay, utcDate, HINT_COOLDOWN, type Action, type Game, type Puzzle } from '../shared/game';
import { api, IS_REDDIT, type Session, type DailyOutcome, type Standing } from './api';

if (IS_REDDIT) document.documentElement.classList.add('reddit-game');

const iconSet = { Layers2, Sprout, CircleHelp, Timer, MousePointer2, Delete, Check, Undo2, Lightbulb, BookOpen, X, Copy };
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const iconize = () => createIcons({ icons: iconSet, attrs: { 'stroke-width': 1.6 } });
const esc = (value: string) => value.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
type SavedDig = { puzzleId: string; actions: Action[]; startedAt: number; stoppedAt: number; session: Session | null; forfeited: boolean; outcome: DailyOutcome | null; prototypeReplay?: boolean };
type Result = { date: string; elapsed: number; words: string[]; won?: boolean; letters?: number };
const PREFIX = 'underword-v1:';
let puzzle: Puzzle = makePuzzle();
let game: Game = freshGame();
let actions: Action[] = [{ type: 'require-three-letters' }];
let draft: number[] = [];
let startedAt = 0;
let stoppedAt = 0;
let accountBased = false;
let prototypeReplay = false;
let forfeited = false;
let connectionError = false;
let busy = true;
let session: Session | null = null;
let outcome: DailyOutcome | null = null;
let hint: ReturnType<typeof findHint> = null;
let submissionError = '';
let toastTimer: ReturnType<typeof setTimeout>;
let verification = '';
let standings: Standing[] | null = null;
let loadingStandings = false;
let lastExposed = new Set<number>();
let firstDeal = true;
const modal = $<HTMLDialogElement>('modal');
const boardNow = () => activePuzzle(puzzle, game);
const ended = () => forfeited || Boolean(outcome) || game.status !== 'playing';
const dailyKey = () => `daily-attempt:${puzzle.date}`;

function read<T>(key: string, fallback: T): T {
  try { const value = localStorage.getItem(PREFIX + key); return value ? JSON.parse(value) as T : fallback; } catch { return fallback; }
}
function write(key: string, value: unknown) {
  try { localStorage.setItem(PREFIX + key, JSON.stringify(value)); } catch { /* Server enforcement still applies on Reddit. */ }
}
function save() { write(dailyKey(), { puzzleId: puzzle.id, actions, startedAt, stoppedAt, session, forfeited, outcome, prototypeReplay } satisfies SavedDig); }
function assistEndgame() {
  if (ended() || connectionError || !familiarEndgameRescue(puzzle, game)) return false;
  const action: Action = { type: 'rescue' };
  game = applyAction(puzzle, game, action); actions.push(action); hint = null;
  return true;
}
function results(): Result[] { const rows = read<Result[]>('results', []); return Array.isArray(rows) ? rows : []; }
function elapsed() { return outcome?.elapsed ?? (startedAt ? Math.max(0, (stoppedAt || Date.now()) - startedAt) : 0); }
function currentOutcome(): DailyOutcome {
  return outcome ?? { won: game.status === 'won', elapsed: elapsed(), words: game.words.length, cleared: game.cleared.length, total: boardNow().tiles.length, rank: null };
}
function toast(message: string) {
  clearTimeout(toastTimer); $('toast').textContent = message; $('toast').classList.add('visible');
  toastTimer = setTimeout(() => $('toast').classList.remove('visible'), 3500);
}
function openModal(title: string, content: string, kicker = 'UNDERWORD') {
  $('modal-kicker').textContent = kicker;
  $('modal-content').innerHTML = `<h2 class="modal-title">${title}</h2>${content}`;
  iconize(); if (!modal.open) modal.showModal();
}
function closeModal() { modal.close(); }
$('close-modal').addEventListener('click', closeModal);
modal.addEventListener('click', e => { if (e.target === modal) { const r = modal.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) closeModal(); } });

function renderTiles() {
  const board = boardNow(); const nextExposed = new Set<number>();
  $('tiles').innerHTML = board.tiles.filter(tile => !game.taken.includes(tile.id)).map(tile => {
    const exposed = isExposed(board, game.taken, tile.id); if (exposed) nextExposed.add(tile.id);
    const animation = firstDeal ? 'dealt' : exposed && !lastExposed.has(tile.id) ? 'newly-uncovered' : '';
    return `<button class="tile ${exposed ? 'exposed' : 'covered'} ${animation} ${hint?.ids.includes(tile.id) ? 'hinted' : ''} ${tile.id >= puzzle.tiles.length ? 'rescue-tile' : ''}" data-tile="${tile.id}" style="left:${tile.x / 420 * 100}%;top:${tile.y / 323 * 100}%;z-index:${tile.z + 2};--tilt:${tile.tilt}deg;--deal-delay:${tile.id * 7}ms" aria-label="${tile.letter}, ${exposed ? 'uncovered' : 'covered'}${tile.id >= puzzle.tiles.length ? ', rescue letter' : ''}" aria-disabled="${!exposed || ended() || connectionError}" ${!exposed ? 'tabindex="-1"' : ''} ${ended() || connectionError ? 'disabled' : ''}><span>${tile.letter}</span></button>`;
  }).join('');
  firstDeal = false; lastExposed = nextExposed;
  $('remaining').textContent = String(board.tiles.length - game.cleared.length);
  $('progress-fill').style.width = (game.cleared.length / board.tiles.length * 100) + '%';
  const progress = document.querySelector('.game-progress')!;
  progress.setAttribute('aria-valuenow', String(game.cleared.length)); progress.setAttribute('aria-valuemax', String(board.tiles.length));
}
function renderTray() {
  const board = boardNow();
  $('tray').innerHTML = Array.from({ length: 7 }, (_, i) => {
    const id = game.tray[i]; if (id === undefined) return '<div class="tray-slot empty" aria-hidden="true"></div>';
    const order = draft.indexOf(id);
    return `<button class="tray-slot filled ${order >= 0 ? 'selected' : ''} ${hint?.ids.includes(id) ? 'hinted' : ''}" data-tray="${id}" aria-label="${board.tiles[id]!.letter}${order >= 0 ? `, selected as letter ${order + 1}; tap to deselect` : ', tap to add to word'}" aria-pressed="${order >= 0}">${board.tiles[id]!.letter}${order >= 0 ? `<small class="order-badge" aria-hidden="true">${order + 1}</small>` : ''}</button>`;
  }).join('');
  $('tray-capacity').textContent = `${game.tray.length} / 7 slots`;
  $('tray-capacity').classList.toggle('warning', game.tray.length >= 6);
  $('word-draft').textContent = spell(board, draft);
  if (!draft.length) $('word-draft').innerHTML = '<span class="draft-placeholder">Tap tray letters to spell a word</span>';
  $('word-status').textContent = submissionError;
  $('word-status').className = submissionError ? 'submission-error' : '';
  $<HTMLButtonElement>('submit-word').disabled = !draft.length || busy || ended() || connectionError;
  $<HTMLButtonElement>('clear-draft').disabled = !draft.length;
}
function updateClocks() {
  const time = elapsed(); $('timer').textContent = formatTime(time);
  const remaining = Math.max(0, game.hintReadyAt - time);
  const button = $<HTMLButtonElement>('hint');
  button.disabled = remaining > 0 || ended() || busy || connectionError;
  button.setAttribute('aria-label', remaining > 0 ? `Next hint in ${Math.ceil(remaining / 1000)} seconds` : 'Use one hint. Recharges in two minutes.');
  $('hint-label').textContent = remaining > 0 ? formatTime(remaining + 999) : 'Hint ×1';
  $('hint-ring').style.strokeDashoffset = String(100 * (1 - remaining / HINT_COOLDOWN));
  button.classList.toggle('recharging', remaining > 0);
  const countdown = $('next-challenge-countdown');
  if (countdown) {
    const left = Math.max(0, Date.parse(puzzle.date) + 86400000 - Date.now());
    countdown.textContent = left ? `${Math.floor(left / 3600000).toString().padStart(2, '0')}:${formatTime(left % 3600000)}` : 'Ready now';
    if (!left) { const next = $<HTMLButtonElement>('next-day'); next.hidden = false; next.onclick = () => location.reload(); }
  }
}
function render() {
  document.body.classList.toggle('active-dig', Boolean(startedAt) && !ended());
  document.body.classList.toggle('game-ended', ended());
  $('game').hidden = ended(); document.querySelector<HTMLElement>('.sidebar')!.hidden = ended(); $('daily-results').hidden = !ended();
  renderTiles(); renderTray();
  $('mode-name').textContent = prototypeReplay ? 'Prototype demo' : 'Daily challenge'; $('undo-label').textContent = `Undo ×${game.undosLeft}`;
  document.querySelector<HTMLElement>('.daily-limit')!.textContent = prototypeReplay ? 'Demo replay · unranked' : 'One attempt today';
  $<HTMLButtonElement>('undo').disabled = !game.tray.length || game.undosLeft <= 0 || ended() || busy || connectionError;
  $('word-count').textContent = String(game.words.length);
  $('word-list').innerHTML = game.words.length ? game.words.map(word => `<span class="word-chip">${word}</span>`).join('') : '<div class="words-empty"><i data-lucide="book-open"></i><p>Your words will appear here.</p></div>';
  const message = connectionError ? 'Could not connect to Reddit. Refresh to resume your daily attempt.' : hint ? `Hint: ${hint.word}. Pick the outlined letters as they become uncovered.` : game.tray.length === 7 ? 'Your tray is full. Submit a word to free space.' : game.tray.length ? 'Tap tray letters in word order, then submit.' : startedAt ? 'Pick an uncovered letter.' : prototypeReplay ? 'Demo replay. Tap an uncovered letter to start.' : 'One attempt today. Tap an uncovered letter to start.';
  $('context-hint').innerHTML = `<i data-lucide="mouse-pointer-2"></i><span>${esc(message)}</span>`;
  if (ended()) renderDailyResult();
  iconize(); updateClocks();
}
function renderDailyResult() {
  const result = currentOutcome();
  const firstResult = results().find(row => row.date === puzzle.date);
  const scored = firstResult ?? (!prototypeReplay ? { won: result.won, elapsed: result.elapsed, words: game.words } : null);
  const rows = standings ?? (!accountBased && scored && scored.won !== false ? [{ rank: 1, username: 'You', elapsed: scored.elapsed, words: scored.words.length, me: true }] : []);
  $('daily-results').innerHTML = `<div class="daily-result-top"><div><span class="daily-result-label">TODAY’S RESULT</span><h2>${forfeited ? 'Today’s attempt is closed.' : result.won ? 'Deck cleared.' : 'Today’s attempt has ended.'}</h2></div><strong class="daily-result-clock">${formatTime(result.elapsed)}</strong></div>${result.won ? '' : `<p class="modal-text">${forfeited ? 'Your attempt has already been used for today.' : 'The remaining letters could not form a word. Come back for a fresh challenge tomorrow.'}</p>`}<div class="result-stats"><div><strong>${result.cleared}/${result.total}</strong><span>letters cleared</span></div><div><strong>${result.words}</strong><span>words found</span></div><div><strong>${result.rank ? '#' + result.rank : result.won ? 'Completed' : 'Not cleared'}</strong><span>${result.rank ? 'daily rank' : 'result'}</span></div></div><div class="result-words">${game.words.map(w => `<span class="word-chip">${w}</span>`).join('')}</div><div class="next-challenge"><span>Next daily challenge</span><strong id="next-challenge-countdown"></strong></div><div class="standings-header"><h3>Today’s leaderboard</h3><span>${accountBased ? 'Reddit community' : 'This device'}</span></div>${rows.length ? `<table class="standings-table"><thead><tr><th>Rank</th><th>Player</th><th>Time</th></tr></thead><tbody>${rows.map(r => `<tr class="${r.me ? 'me' : ''}"><td>${r.rank}</td><td>${esc(r.username)}${r.me && r.username !== 'You' ? ' · You' : ''}</td><td>${formatTime(r.elapsed)}</td></tr>`).join('')}</tbody></table>` : `<p class="standings-empty">${loadingStandings ? 'Loading today’s standings…' : accountBased ? 'No completed times to show yet.' : 'No completed time on this device today.'}</p>`}<p class="result-status">${esc(verification || (accountBased ? 'One attempt per account each UTC day.' : 'This preview records one attempt per device. Shared rankings are available in the Reddit build.'))}</p><div class="result-actions"><button id="copy-result" class="primary-button"><i data-lucide="copy"></i>Copy result</button>${accountBased ? '<button id="refresh-standings" class="secondary-button">Refresh standings</button>' : ''}<button id="next-day" class="secondary-button" hidden>Play today’s challenge</button></div>`;
  $('copy-result').onclick = () => { void copyResult(); };
  if (prototypeReplay) document.querySelector<HTMLElement>('.daily-result-label')!.textContent = 'PROTOTYPE DEMO RESULT';
  if (!IS_REDDIT) {
    const retry = document.createElement('button');
    retry.id = 'prototype-retry'; retry.className = 'secondary-button'; retry.textContent = 'Try again';
    retry.title = 'Restart the puzzle for prototype demonstration'; retry.onclick = startPrototypeReplay;
    document.querySelector('#daily-results .result-actions')!.insertBefore(retry, $('next-day'));
    const note = document.createElement('p'); note.className = 'prototype-demo-note';
    note.textContent = 'Prototype demonstration only. Replays do not replace your daily result.';
    document.querySelector('#daily-results .result-actions')!.after(note);
  }
  const refresh = $('refresh-standings'); if (refresh) refresh.onclick = () => { void refreshStandings(); };
  iconize(); updateClocks();
}
async function refreshStandings() {
  if (!accountBased || loadingStandings) return;
  loadingStandings = true; renderDailyResult();
  try { standings = (await api.leaderboard(puzzle.date)).entries; }
  catch { verification = 'Standings are temporarily unavailable. Refresh to try again.'; }
  finally { loadingStandings = false; renderDailyResult(); }
}
function setEdition() {
  $('edition-date').textContent = new Date(puzzle.date + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  $('environment-note').textContent = prototypeReplay ? 'Prototype demonstration · unranked replay' : accountBased ? 'One daily attempt per Reddit account' : 'Prototype · one daily attempt on this device';
}
function startPrototypeReplay() {
  if (IS_REDDIT || !ended()) return;
  prototypeReplay = true;
  game = freshGame(); actions = [{ type: 'require-three-letters' }]; draft = []; startedAt = 0; stoppedAt = 0;
  session = null; outcome = null; hint = null; submissionError = ''; verification = '';
  forfeited = false; connectionError = false; busy = false; standings = null; loadingStandings = false;
  firstDeal = true; lastExposed = new Set();
  save(); setEdition(); closeModal(); render();
  $('game').scrollIntoView({ behavior: 'instant', block: 'start' });
}
async function ensureStarted() {
  if (startedAt) return;
  const latest = read<SavedDig | null>(dailyKey(), null);
  if (latest?.startedAt || latest?.forfeited) throw new Error('Today’s attempt has already started. Refresh to resume it.');
  if (accountBased) { session = await api.start(); startedAt = session.startedAt; }
  else startedAt = Date.now();
}
async function perform(action: Action): Promise<boolean> {
  if (busy || ended() || connectionError) return false;
  busy = true; let success = false;
  try {
    const rescueBefore = game.rescue.length;
    const next = applyAction(puzzle, game, action); await ensureStarted();
    game = next; actions.push(action); submissionError = '';
    assistEndgame();
    if (action.type === 'submit') hint = null;
    draft = hint?.ids.every(id => game.tray.includes(id)) ? [...hint.ids] : [];
    if (game.status !== 'playing') stoppedAt = Date.now();
    save(); success = true;
    if (game.rescue.length > rescueBefore) toast('Rescue letters added. Use them to finish the remaining letters.');
  } catch (error) {
    const message = error instanceof Error ? error.message : 'That move could not be made.';
    if (action.type === 'submit') submissionError = message;
    toast(message);
  } finally { busy = false; render(); }
  if (game.status !== 'playing') await finish();
  return success;
}
async function finish() {
  const result = currentOutcome();
  const all = results();
  if (!prototypeReplay && !all.some(row => row.date === puzzle.date)) write('results', [{ date: puzzle.date, elapsed: result.elapsed, won: result.won, words: [...game.words], letters: result.total }, ...all].slice(0, 30));
  verification = prototypeReplay ? 'Demo replay completed. Your first daily result is unchanged.' : session?.ranked ? 'Verifying today’s result…' : 'Today’s attempt is complete. Shared community rankings are available in the Reddit build.';
  render();
  if (session?.ranked) {
    try { outcome = await api.finish(session, actions); stoppedAt = startedAt + outcome.elapsed; save(); verification = outcome.won ? 'Your completed time is verified.' : 'Today’s attempt has been recorded. No replay is available.'; }
    catch { verification = 'Could not verify the result. Reopen Today’s dig to retry saving it.'; }
    render(); await refreshStandings();
  }
}
$('tiles').addEventListener('click', e => { const b = (e.target as Element).closest<HTMLElement>('[data-tile]'); if (b) void perform({ type: 'pick', id: Number(b.dataset.tile) }); });
$('tray').addEventListener('click', e => {
  const b = (e.target as Element).closest<HTMLElement>('[data-tray]'); if (!b || ended()) return;
  const id = Number(b.dataset.tray); draft = draft.includes(id) ? draft.filter(item => item !== id) : [...draft, id]; submissionError = ''; renderTray();
});
$('clear-draft').addEventListener('click', () => { draft = []; submissionError = ''; renderTray(); });
$('submit-word').addEventListener('click', () => { void perform({ type: 'submit', ids: [...draft] }); });
$('undo').addEventListener('click', () => { void perform({ type: 'undo' }); });
$('hint').addEventListener('click', () => { void (async () => {
  if (busy || ended() || elapsed() < game.hintReadyAt) return;
  const candidate = findHint(puzzle, game);
  if (!candidate) { toast('No immediate hint found. Your hint has not been used.'); return; }
  if (await perform({ type: 'hint', at: elapsed() })) { hint = candidate; if (hint.ids.every(id => game.tray.includes(id))) draft = [...hint.ids]; toast(`Hint: ${hint.word}. Its letters are highlighted.`); render(); }
})(); });
async function copyResult() {
  const result = currentOutcome();
  const text = `Underword · ${puzzle.date}\n${result.won ? 'Deck cleared' : 'Not cleared'} · ${formatTime(result.elapsed)}\n${result.cleared}/${result.total} letters · ${result.words} words\n${prototypeReplay ? 'Prototype demo replay · unranked' : accountBased && outcome ? 'Verified daily attempt' : 'Daily preview attempt'}`;
  try { await navigator.clipboard.writeText(text); toast('Result copied.'); }
  catch { openModal('Copy your result.', '<textarea class="copy-box" id="copy-text" rows="5" readonly></textarea>'); const area = $<HTMLTextAreaElement>('copy-text'); area.value = text; area.focus(); area.select(); }
}
$('help-nav').addEventListener('click', () => {
  openModal('One day. One attempt.', '<ol class="modal-steps"><li><strong>Collect uncovered letters.</strong>Your tray holds seven letters. Removing a tile reveals the overlapping piles below.</li><li><strong>Spell, then submit.</strong>Words must contain at least three letters and appear in the bundled dictionary. Only Submit checks your guess.</li><li><strong>Clear the deck and tray.</strong>A full tray with no possible word ends today’s attempt. Finishing or failing opens the leaderboard. There are no retries.</li></ol><p class="modal-text">Two undos return the latest unsubmitted letter. Hints highlight a word and recharge every two minutes. Rescue letters help with leftover-letter endgames. Refreshing resumes an unfinished attempt; it does not restart the timer.</p><p class="modal-note">The next challenge arrives at 00:00 UTC. On Reddit, the daily limit is tied to your account; this browser preview stores the limit on this device. Keyboard: type tray letters, Enter to submit, Backspace to edit selection.</p><div class="modal-button-row"><button id="got-it" class="primary-button">Play</button></div>'); $('got-it').onclick = closeModal;
});
$('today-nav').addEventListener('click', () => { if (ended()) { if (session && !outcome) void finish(); $('daily-results').scrollIntoView({ behavior: 'instant' }); } else $('game').scrollIntoView({ behavior: 'instant' }); });
function streak(all: Result[]) {
  const dates = new Set(all.filter(r => r.won !== false).map(r => r.date)); let date = new Date(utcDate() + 'T00:00:00Z'); if (!dates.has(utcDate(date))) date = new Date(date.getTime() - 86400000);
  let count = 0; while (dates.has(utcDate(date))) { count++; date = new Date(date.getTime() - 86400000); } return count;
}
$('notes-nav').addEventListener('click', () => {
  const all = results(); openModal('Your results.', `<p class="modal-text">Daily attempts saved on this device.</p><div class="stats-grid"><div><strong>${all.filter(r => r.won !== false).length}</strong><span>daily clears</span></div><div><strong>${streak(all)}</strong><span>day streak</span></div><div><strong>${all.reduce((n, r) => n + r.words.length, 0)}</strong><span>words found</span></div></div>${all.slice(0, 7).map(r => `<div class="score-row"><span>${r.won === false ? '·' : '✓'}</span><span>${esc(r.date)}${r.won === false ? ' · Not cleared' : ''}</span><span>${formatTime(r.elapsed)}</span></div>`).join('') || '<p class="modal-text">Your first daily result will appear here.</p>'}`);
});
$('privacy').addEventListener('click', () => {
  openModal('Data & credits.', `<p class="modal-text">${accountBased ? 'Reddit retains your account ID, username, start time, and result for up to 30 days. Move logs are checked on receipt and not retained.' : 'This preview stores today’s attempt and up to 30 daily results on this device.'} Nothing is posted on your behalf.</p><p class="modal-text">A minimal used-attempt marker remains until the next UTC day if you delete game data, so erasure does not grant another attempt today.</p><p class="modal-text">English dictionary: an-array-of-english-words, MIT. Fonts: Lora and DM Sans, SIL Open Font License. Icons: Lucide, ISC.</p><div class="modal-button-row"><button id="forget-data" class="secondary-button danger-button">Forget my game data</button></div>`);
  $('forget-data').onclick = () => {
    openModal('Forget your game data?', '<p class="modal-text">This deletes saved progress, results, and retained server game data. A used-attempt marker lasts until tomorrow. This cannot be undone.</p><div class="modal-button-row"><button id="delete-confirm" class="secondary-button danger-button">Delete game data</button><button id="delete-cancel" class="primary-button">Keep my data</button></div>'); $('delete-cancel').onclick = closeModal;
    $('delete-confirm').onclick = () => { void (async () => {
      try {
        const used = Boolean(startedAt) || ended(); if (IS_REDDIT) await api.forget();
        for (const key of Object.keys(localStorage)) if (key.startsWith(PREFIX)) localStorage.removeItem(key);
        game = freshGame(); actions = [{ type: 'require-three-letters' }]; draft = []; hint = null; startedAt = 0; stoppedAt = 0; session = null; outcome = null; prototypeReplay = false; forfeited = used; standings = []; verification = ''; save(); closeModal(); render(); toast('Saved game data removed.');
      } catch { toast('Could not remove all data. Please try again.'); }
    })(); };
  };
});
$('report').addEventListener('click', () => { openModal('Report an issue.', '<p class="modal-text">In a Reddit playtest, leave feedback on the game post. For this preview, report it in the Codex chat where the game was created. Include the date and what happened.</p>'); });
document.addEventListener('keydown', e => {
  if (modal.open || ended() || busy || connectionError || e.ctrlKey || e.metaKey || e.altKey || (e.target instanceof HTMLElement && ['INPUT', 'TEXTAREA'].includes(e.target.tagName))) return;
  if (e.key === 'Enter' && draft.length) { e.preventDefault(); void perform({ type: 'submit', ids: [...draft] }); }
  else if (e.key === 'Backspace') { e.preventDefault(); draft.pop(); submissionError = ''; renderTray(); }
  else if (e.key === 'Escape') { draft = []; submissionError = ''; renderTray(); }
  else if (/^[a-z]$/i.test(e.key)) { const board = boardNow(); const id = game.tray.find(id => !draft.includes(id) && board.tiles[id]!.letter === e.key.toUpperCase()); if (id !== undefined) { draft.push(id); submissionError = ''; renderTray(); } }
});
async function boot() {
  if (IS_REDDIT) {
    try { const info = await api.init(); puzzle = makePuzzle(info.date); accountBased = info.accountBased; session = info.session; outcome = info.result; forfeited = info.forfeited; }
    catch { connectionError = true; }
  }
  const saved = read<SavedDig | null>(dailyKey(), null);
  if (saved) {
    try {
      if (saved.forfeited || saved.puzzleId !== puzzle.id) forfeited = true;
      else { game = replay(puzzle, saved.actions, 1); actions = saved.actions; startedAt = saved.startedAt; stoppedAt = saved.stoppedAt || 0; session ??= saved.session; if (!accountBased) outcome = saved.outcome; prototypeReplay = !IS_REDDIT && Boolean(saved.prototypeReplay); }
    } catch { forfeited = true; }
  }
  if (!ended() && !connectionError && game.minimumWordLength === 1) {
    const action: Action = { type: 'require-three-letters' };
    game = applyAction(puzzle, game, action); actions.push(action); save();
  }
  if (assistEndgame()) { save(); toast('Rescue letters added. Use them to finish the remaining letters.'); }
  busy = false; setEdition(); render();
  if (game.status !== 'playing' && !outcome && !forfeited) await finish();
  else if (ended() && accountBased) await refreshStandings();
}
window.addEventListener('storage', event => { if (event.key === PREFIX + dailyKey()) location.reload(); });
setInterval(updateClocks, 200);
void boot();
