# Stud Swap (Reddit Game of the Day 2026)

A daily plastic-brick swap puzzle as a Devvit Web app (0.15.x). Copied from the daily shell in `../birdsong` (see its `docs/DAILY-SHELL.md`), plus per-size variants.

## Layout
- `public/game/logic.js`: the rules. `make(day, n)` gives the seeded plate for a day at size n (3, 4 or 5), with exact par.
- `public/game/ui.js`: the page. Views: start (size picker), play, result. Talks to the shell only through `window.StudHost` (set by `src/client/game/game.ts`) and `window.StudUI.stats`.
- `src/client/shell/*`, `src/server/*`: the shared daily shell, copied from birdsong-reddit at 97ec76a (variants built in). Do not edit; Stud Swap code lives in public/game, src/client/game, src/shared/game.ts.
- `tests/game/studswap.test.cjs`: rules for 30 days x 3 sizes. Runs `logic.js` through `vm` because the repo is `"type": "module"`.
- `tests/e2e/studswap.spec.ts`: full days at each size, 390x512 and 320 wide, mocked `/api`. Port 4332 (per game, set in playwright.config.ts).

## Gotchas
- Today's finished sizes are kept in `Core.store` under `today` ({ day, res }) so a reload reopens the result. Keep it small: the record is capped at 8 KB.
- A tap within 400 ms of the win is ignored on purpose (`S.lock`); tests wait 450 ms.
- Run devvit via `npm --prefix <repo> run upload|dev|install-sub`, never `cd`.
- `npm run gate` = rules test, unit, types, lint, build, e2e.
- A finished size is kept with `last`, so a reload reopens on its end screen.
- Never `pkill` by name. `pkill -f tests/e2e/serve.mjs` from another game's agent once killed this repo's e2e server mid-run (connection refused on 4332). Stop only the process you started, by its own PID.
- Never upload or push on a red gate; rerun first.

## Copying the video pipeline to another game

`npm run video` = `npm run build`, then `video:capture` (records), then `video:make` (mixes). It writes `docs/media/demo.mp4` (1920x1080, 30 fps, H.264 + AAC, about -14 LUFS, true peak under -1 dBFS), `YOUTUBE.md` and `CREDITS.md`. Nothing else in the repo changes.

**Copy these files as they are** (generic; do not edit):
- `tests/e2e/video/stage.html`: the dark feed page (post card, caption panel, comment panel, title and closing cards, pointer). Laid out at 1920x1080; the game runs in an iframe at the address in the config.
- `tests/e2e/video/capture.ts`: serves `dist/client` plus the stage, mocks `/api`, records Chrome screencast frames and the event log into `test-results/video/`. Port `VIDEO_PORT` (default 4342): give each game its own if they run together.
- `tools/make-video.mjs`: frames to silent video, the game's own clips at the logged event times over synthesized music, two-pass loudnorm plus a limiter, AAC at 256k, ffprobe and ebur128 facts, contact sheet, YOUTUBE.md, CREDITS.md.

**Write these for the game:**
- `tests/e2e/video/video.config.ts`: the only game-specific file. Fill every field of `VideoConfig` (type in capture.ts): name, pitch, sub, user, postTitle, postUrl, gameUrl (address inside the built client, with options such as `#tut=0`), accent and glow (r, g, b), outroLine, outroBy, api (honest mocked answers: init day, username, stats of the first player), soundsFile (the game's `public/game/sounds.js`, which must set `window.SOUNDS` to name to data-URI wav), sfx (event type to clip names, volume, delay, semitones), sfxCredit, music (bpm, root, seed, mood), youtube, and `beats(h)`, the scripted play. Captions are at most 7 words (capture.ts throws otherwise) and each should hold 1.5 s or more: set `h.beat(name, sample)` so the contact sheet samples a beat after its caption has faded in. Use `h.cut()` for a jump cut. Log sound events with `h.log(type)` right after the tap that causes them.
- If the game's page ids differ (`#go` is the stage's, the rest are the game's own), only `beats` and `gameUrl` need to change.

**Also copy these edits:**
- `package.json` scripts: `"video:capture": "node tests/e2e/video/capture.ts"`, `"video:make": "node tools/make-video.mjs"`, `"video": "npm run build && npm run video:capture && npm run video:make"`.
- `tools/tsconfig.tests.json`: add `"rewriteRelativeImportExtensions": true` under compilerOptions (capture.ts imports `./video.config.ts`).
- `.gitignore`: `test-results/` is already there; the frames live in `test-results/video/`. Add `docs/media/demo.mp4` only if it passes 20 MB.
- Needs ffmpeg and ffprobe on the PATH, Node 24 or later (runs the .ts files directly), and `playwright-core` (comes with `@playwright/test`).

**Verify before pushing:** ffprobe facts printed by `video:make` (45 to 70 s, under 60 MB, 1920x1080, -14 LUFS, true peak under -1); view `test-results/video/contact-sheet.jpg` and the `beatNN.jpg` frames; compare `test-results/video/sfx-placed.json` with the onsets of `sfx-stem.wav` (`silencedetect=noise=-45dB:d=0.12`, each event that starts a cluster (events within 0.35 s of the one before merge into one onset) should have a silence_end within about 30 ms; Stud Swap: worst 11 ms). Capture time varies with machine load (the same script gave 57 to 72 s), so trim waits if the result nears 70 s.

**Gotchas:** Chrome's screencast sends a frame only when something changes, so a still stage could show a stale frame under load. `stage.html` has a 2 px corner pixel (`#tick`) that flips colour every 100 ms to keep frames coming; keep it when copying. The screencast frame size follows the window, not the device scale, so the window itself must be 1920x1080 (a 1280x720 window at 2x gives blurry 720p). AAC can overshoot the limiter by about 2.5 dB at 192k: keep 256k and the limiter at 0.55. Never `pkill` by name (it kills other games' servers).
