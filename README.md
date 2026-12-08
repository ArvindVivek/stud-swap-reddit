# Stud Swap for Reddit

A daily plastic-brick puzzle as a Reddit post (Devvit Web 0.15.6, app `stud-swap-daily`). Swap studs until no color shows twice in any row or column, in as few swaps as you can. Each day has three plates, Easy (3x3), Medium (4x4) and Hard (5x5), and they are the same for everyone. Your streak and the subreddit's results are kept for each size.

- The game: `public/game/` (rules in `logic.js`, page in `ui.js`).
- The daily shell (server, bridge, stats, comments) comes from Birdsong for Reddit: https://github.com/ArvindVivek/birdsong-reddit (`docs/DAILY-SHELL.md`).
- Hackathon submission copy: `docs/SUBMISSION.md`. Image and sound credits: `docs/ASSET-CREDITS.md`.

```
npm install
npm run gate         # game rules, Vitest, types, lint, build, Playwright
npm run upload       # devvit upload
npm run install-sub -- <private subreddit>
npm run video        # the promo video, written to docs/media/demo.mp4
```
