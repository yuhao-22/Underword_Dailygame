# Underword — The Daily Word Dig

A daily Reddit word puzzle that turns a short break into vocabulary practice, strategic thinking, and friendly competition.

Uncover a layered deck of letters, build English words, and make room in a seven-slot tray. Every word clears tiles and brings you closer to an empty deck. Everyone receives the same daily puzzle, while each player's choices create a different route through it.

**Uncover letters. Make words. Leave nothing behind.**

[Play on Reddit](https://www.reddit.com/r/underword___daily_dev/comments/1y99k2k/underword_the_daily_word_dig/) · [Devvit app](https://developers.reddit.com/apps/underword---dailydig)

## Why Underword?

Underword is designed to give Reddit communities a shared daily challenge: a few minutes of word discovery, a reason to plan ahead, and a completed time to compare with other players. Its overlapping tiles make each pick matter, because collecting a letter also reveals what lies beneath it.

## Screenshots

<table>
  <tr>
    <td width="50%" valign="top">
      <a href="docs/screenshots/starting-board.png"><img src="docs/screenshots/starting-board.png" alt="The updated Underword desktop board with 36 overlapping letters and an empty tray beside the deck" width="420"></a>
      <p><strong>Starting board — Your daily word dig starts here.</strong><br>Explore 36 layered letters, plan your picks, and clear the deck.</p>
    </td>
    <td width="50%" valign="top">
      <a href="docs/screenshots/gameplay.png"><img src="docs/screenshots/gameplay.png" alt="Underword on Reddit in full-screen view with REST selected in the seven-slot letter tray" width="420"></a>
      <p><strong>Gameplay — Every slot counts.</strong><br>Build words from your seven-slot tray to free space and uncover more letters.</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <a href="docs/screenshots/hints.png"><img src="docs/screenshots/hints.png" alt="A hint highlighting MARK in the full tray while the circular hint recharge counts down" width="420"></a>
      <p><strong>Hints — A little help for your next word.</strong><br>Hints highlight useful letters and recharge every two minutes.</p>
    </td>
    <td width="50%" valign="top">
      <a href="docs/screenshots/results.png"><img src="docs/screenshots/results.png" alt="A completed Reddit daily challenge showing 02:38, 38 letters cleared, 10 words found, and daily rank number one" width="420"></a>
      <p><strong>Results — Every word adds up.</strong><br>Review your completion time, words discovered, and daily rank.</p>
    </td>

  </tr>
</table>

## How to play

1. Pick an uncovered letter tile to move it into your tray. Covered tiles become available as you remove the layers above them.
2. Tap letters in your tray in word order, then press **Submit word**.
3. Submit dictionary words of **at least three letters**. A shorter submission shows **Minimum 3 letters**; an unrecognized word shows **Word not found**.
4. Manage the tray's **seven slots**. A full tray stays playable if a valid word can be made from its letters. A full tray with no valid word ends the attempt.
5. Clear **both the deck and the tray** to complete the challenge. Completed runs are ranked by time.

Picking a letter commits it to the tray. Changing or clearing a word selection does not return its tiles to the deck.

## Features

- **One shared puzzle each UTC day**: 36 starting letters arranged in irregular, overlapping piles.
- **One scored daily attempt per Reddit account**: finishing or failing opens the day's results and community leaderboard.
- **A broad English dictionary**: word validity is checked only when you submit; the button does not reveal whether your selection is a word.
- **Two undos**: each returns the latest unsubmitted letter to the deck.
- **Recharging hints**: a hint highlights a possible word's tiles, with another available after a two-minute circular countdown.
- **Rescue letters**: near the end, extra letters help resolve leftovers that cannot form a finishing word. These letters must also be cleared, and the seven-slot limit still applies.
- **Desktop and mobile layouts**: the game adapts to Reddit's expanded view and available screen space.
- **Server-checked results**: the Reddit server replays moves and checks tile access, words, tray capacity, and tool limits before saving a result.

## Built with

| Area | Technology |
| --- | --- |
| Game and interface | TypeScript, HTML, CSS |
| Build tooling | Vite |
| Reddit integration | Devvit Web |
| Server routes | Hono |
| Daily sessions and standings | Reddit Redis |
| Browser checks | Playwright with Microsoft Edge |
| Word list | `an-array-of-english-words` |
| Visual assets | Lucide icons, Lora and DM Sans fonts |

## Run locally

Use Node.js 24 for the recommended Devvit CLI environment. Local browser development also supports Node.js 22.

```bash
git clone https://github.com/yuhao-22/Underword_Dailygame.git
cd Underword_Dailygame
npm ci
npm run dev
```

Open the local URL printed by Vite, normally `http://127.0.0.1:5173`.

The standalone browser prototype stores progress on the device and includes an unranked **Try again** button for demonstrations. Demo replays preserve the first daily result. The Reddit build uses account-based daily attempts and omits this replay button.

## Test and build

```bash
npm test
npm run build
```

With the local development server running:

```bash
npm run test:browser
```

The browser test scripts currently use Microsoft Edge at its Windows installation path. Update `executablePath` in the scripts under `tests/` if you use a different browser or operating system.

Tests cover a full year of solvable daily boards, word validation, the three-letter minimum, rescue-assisted endgames, hints, undos, saved progress, daily limits, and server standings.

## Test on Reddit

This project is configured for the registered app `underword---dailydig` and development community `r/underword___daily_dev`. Uploading or installing it requires the appropriate Reddit account permissions.

```bash
npm run login:reddit
npm run dev:reddit
```

To build the Reddit version:

```bash
npm run build:reddit
```

For a project registered under a different Reddit app, update `name` and `dev.subreddit` in `devvit.json` to match that app and its test community.

To check the Reddit layout locally, start this server:

```bash
node node_modules/vite/bin/vite.js --host 127.0.0.1 --mode reddit
```

Then, in another terminal:

```bash
npm run test:viewport
npm run test:launch
```

The viewport test checks desktop and mobile sizes. The launch test checks the feed preview and the request to open Reddit's expanded game view.

## Project structure

```text
src/
  client/       Game interface, feed preview, and responsive styles
  shared/       Puzzle generation, game rules, and dictionary lookup
  server/       Daily sessions, result validation, standings, and game posts
scripts/        Server bundling and third-party license copying
tests/          Game, server, and browser checks
public/         Static assets
devvit.json     Reddit app configuration
```

## Prototype status

Underword was built as a Reddit hackathon prototype. Further work includes broader testing on Reddit mobile clients, cross-device progress synchronization, competitive hardening, and more feedback to help players discover unfamiliar words.

## Credits

- English word list: `an-array-of-english-words`, MIT.
- Icons: Lucide, ISC.
- Fonts: Lora and DM Sans, SIL Open Font License.

The build copies these third-party license notices into `dist/client/licenses/`.
