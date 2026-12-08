# Devpost submission: Stud Swap

Copy each field into the Devpost form as is.

## Project overview

**Project name** (60 characters max)

Stud Swap: Daily Plate

**Elevator pitch** (200 characters max)

Swap plastic studs until no color stands twice in any row or column, in as few swaps as you can. A new plate every day in three sizes, and a line showing how you did against the subreddit.

## Project details

**About the project**

```markdown
## Inspiration

We wanted a daily puzzle that reads at a glance and still rewards a plan. A plate of plastic bricks is easy to understand: no color twice in any row or column.

## What it does

Each day's post holds one plate in three sizes: Easy (3x3), Medium (4x4) and Hard (5x5). Every size has its own plate, and every plate can be fixed.

- Tap a stud to lift it, tap another to swap. A clash gets a white cross, and each color has its own mark, so color is never the only sign.
- Some studs are glued down and never move.
- The score is your swaps against par. Par is exact: the game checks every valid plate that fits the glued studs.
- The end screen shows how many people played, the share of them you beat, and your streak. "Share as a comment" posts your result, and "Try another size" returns to the three sizes.

## How we built it

- Devvit Web, with the game as plain HTML, CSS and JavaScript at 390x512.
- A seeded dice makes each day and size from its number alone, so everyone gets the same plate.
- A Hono and Redis server keeps one result per player, day and size, plus the stats and the streak, and posts comments as the player.
- A daily scheduler posts the new plate at midnight Pacific.
- Tests cover the rules for 30 days at all three sizes, the server, and a full day at each size in a real browser at two widths.

## Challenges

- Proving par is exact: we search every valid plate and check the result a second way.
- Making 5x5 readable in a phone-sized post.
- If the server cannot be reached, the plate still plays and the result stays on the device.

## What we learned

A shared daily plate is already a social game. A line of numbers under your result, and one tap to share it, makes people compare.

## What's next

A calendar of past plates, and a weekly plate with more glue.
```

**Built with**

devvit, devvit-web, typescript, javascript, html, css, hono, redis, vite, vitest, playwright

**"Try it out" links**

- Demo post: TODO, the day's post on https://www.reddit.com/r/stud_swap_daily_dev/ (owner to confirm; the subreddit must be public)
- App page: https://developers.reddit.com/apps/stud-swap-daily
- Source: https://github.com/ArvindVivek/stud-swap-reddit (private)

**Video demo link:** leave empty (optional).

## Additional info

- **Reddit username:** u/Individual-Job-9355
- **developers.reddit.com app page:** https://developers.reddit.com/apps/stud-swap-daily
- **Link to test post:** TODO, the post on https://www.reddit.com/r/stud_swap_daily_dev/ (owner to confirm)
- **Is this submission a ported game?** No, N/A
- **Link to the original game:** N/A

## Media

All four images are 1500x1000 and made from the running app. The results screen in `gallery-3.png` shows the honest first-player state (no made-up crowd numbers).

- `media/thumbnail.png`
- `media/gallery-1.png` to `media/gallery-3.png`
