# Stud Swap (Reddit Game of the Day 2026)

A daily plastic-brick swap puzzle as a Devvit Web app (0.15.x). Copied from the daily shell in `../birdsong` (see its `docs/DAILY-SHELL.md`), plus per-size variants.

## Layout
- `public/game/logic.js`: the rules. `make(day, n)` gives the seeded plate for a day at size n (3, 4 or 5), with exact par.
- `public/game/ui.js`: the page. Views: start (size picker), play, result. Talks to the shell only through `window.StudHost` (set by `src/client/game/game.ts`) and `window.StudUI.stats`.
- `src/client/shell/*`, `src/server/*`: the shell. Changed from birdsong: `variant` ("3" | "4" | "5") on `POST /api/done`, `GET /api/stats?day=N&variant=V`, per-variant Redis keys, one streak and one comment per player and day.
- `tests/game/studswap.test.cjs`: rules for 30 days x 3 sizes. Runs `logic.js` through `vm` because the repo is `"type": "module"`.
- `tests/e2e/studswap.spec.ts`: full days at each size, 390x512 and 320 wide, mocked `/api`. Use `E2E_PORT=4511`.

## Gotchas
- Today's finished sizes are kept in `Core.store` under `today` ({ day, res }) so a reload reopens the result. Keep it small: the record is capped at 8 KB.
- A tap within 400 ms of the win is ignored on purpose (`S.lock`); tests wait 450 ms.
- Run devvit commands from the repo root; `npm --prefix` cannot find `devvit.json`.
- `npm run gate` = rules test, unit, types, lint, build, e2e.
