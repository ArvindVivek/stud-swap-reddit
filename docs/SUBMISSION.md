# Devpost submission: Stud Swap

Copy each field into the Devpost form as is.

## Project overview

**Project name** (60 characters max)

Stud Swap: Daily Plate

**Elevator pitch** (200 characters max)

Swap plastic studs until no color shows up twice in any row or column, in as few swaps as you can. There's a new plate every day in three sizes, and you see how you did against the subreddit.

## Project details

**About the project**

```markdown
## Inspiration

I wanted a daily puzzle you could understand in the second or two it takes to scroll past a post, but one that still makes you stop and plan a few moves ahead. A plate of plastic bricks felt right for that, because everyone already knows what a messy pile of colored studs looks like, and the whole rule fits in one line: no color twice in any row or column.

The other half came from Reddit itself, since a daily puzzle is more fun when everyone in the comments is solving the exact same thing.

## What it does

Each day's post holds one plate in three sizes, and every size is its own puzzle with its own par. Every plate is guaranteed to be solvable, and it is the same plate for every player that day.

- Easy is a 3x3 plate, Medium is 4x4 and Hard is 5x5, and you pick one from the start screen.
- You tap a stud to lift it and tap another one to swap the two.
- A clash gets a white cross, and each color also carries its own mark, so color is never the only thing telling you what's wrong.
- Some studs are glued down and never move, which is where most of the planning comes from.
- Your score is the number of swaps you used compared with par, which is the fewest swaps the plate can be solved in.

When you finish, the end screen shows how many people played that size, the share of them you beat, and your daily streak. "Share as a comment" posts your result in the thread as you, and "Try another size" takes you back to the size picker.

## How I built it

The game is plain HTML, CSS and JavaScript drawn for Reddit's 390x512 inline post, and it runs inside Devvit Web. The plates come from a seeded generator, so a day's number and a size are all it needs to rebuild the exact same plate on anyone's phone, and nothing about the puzzle has to be stored on the server.

Around the game sits a daily shell that I wrote first for another game of mine, Birdsong, and then reused here with support for several sizes a day.

- The server is Hono on Redis, and it keeps one result per player, day and size, so a second finish never overwrites the first, plus the stats and the streak.
- Comments are posted as the player, and only once per player per day.
- A daily scheduler posts the new plate just after midnight Pacific.
- The tests check the rules for 30 days at all three sizes, cover the server, and play a full day at each size in a real browser at 390x512 and at 320 wide.

## Challenges I ran into

Honestly the hardest part was making par truthful. It would have been easy to estimate it, but a score against a wrong par is worse than no score at all, so the game searches every valid plate that fits the glued studs to find the true minimum, and then checks that answer a second way in the tests.

Fitting a 5x5 plate into a phone-sized post took more passes than I expected. I also wanted it to survive a bad connection, so if the server can't be reached the plate still plays and the result stays on the device.

## Accomplishments I'm proud of

I'm proud that par is exact on every plate, because it means "you matched par" actually means something when people compare in the comments. I'm also happy with the accessibility side, since the per-color marks make the puzzle playable without relying on color at all, which matters a lot for a game that's literally about colors.

## What I learned

It turned out that a shared daily plate is already a social game before you add anything else. A short line of numbers under your result and one tap to share it are enough to get people comparing, which surprised me.

## What's next

The first thing I'd like to add is a calendar of past plates. Right now a new player only ever sees today's puzzle, and since every plate is rebuilt from its day number anyway, opening an older day costs nothing on the server, so newcomers could catch up on the plates they missed.

I'd also like to add a weekly plate with more glue. Glued studs are where the real planning happens, because they force you to route every swap around them, so a harder plate once a week would give regular players a bigger challenge to talk about in the thread while the everyday sizes stay friendly for someone who's just scrolling by.
```

**Built with**

devvit, devvit-web, typescript, javascript, html, css, hono, redis, vite, vitest, playwright

**"Try it out" links**

- Demo post: https://www.reddit.com/r/stud_swap_daily_dev/comments/1yfq6l7
- App page: https://developers.reddit.com/apps/stud-swap-daily
- Source: https://github.com/ArvindVivek/stud-swap-reddit (public)

**Video demo link:** use your YouTube link for `docs/media/demo.mp4` (the title and description are in `docs/media/YOUTUBE.md`).

## Additional info

- **Reddit username:** u/Individual-Job-9355
- **developers.reddit.com app page:** https://developers.reddit.com/apps/stud-swap-daily
- **Link to test post:** https://www.reddit.com/r/stud_swap_daily_dev/comments/1yfq6l7
- **Is this submission a ported game?** No, N/A
- **Link to the original game:** N/A

## Media

All four images are 1500x1000 and were made from the running app. The results screen in `gallery-3.png` shows the honest first-player state, with no made-up crowd numbers.

- `media/thumbnail.png`
- `media/gallery-1.png` to `media/gallery-3.png`
