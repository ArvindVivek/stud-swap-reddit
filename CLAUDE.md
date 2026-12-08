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
- Promo video: `npm run video` (build, capture, mux) writes docs/media/demo.mp4, YOUTUBE.md and CREDITS.md. `tests/e2e/video/capture.ts` and `tools/make-video.mjs` are generic; the game's words, sounds and scripted play are in `tests/e2e/video/video.config.ts`. Capture uses a 1920x1080 window at 2x with Chrome's screencast (a 1280x720 window gives blurry 720p frames). Do not run two captures at once (port VIDEO_PORT, default 4342).
