// Everything about Stud Swap's promo video: the words, the sounds, the music and the scripted play.
// capture.ts and tools/make-video.mjs are generic; another game copies them and rewrites only this file.
import type { Helpers, VideoConfig } from './capture.ts';

const DAY = 1;
const SIZE = 4; // Medium

type Plan = { moves: number[][]; par: number; glued: number; cleared: number[] };

export const config: VideoConfig = {
  slug: 'stud-swap',
  name: 'Stud Swap',
  pitch: 'Swap studs. No color twice in any line.',
  sub: 'r/stud_swap_daily_dev',
  user: 'u/Individual-Job-9355',
  postTitle: 'Stud Swap #1: no color twice in any line',
  postUrl: 'https://www.reddit.com/r/stud_swap_daily_dev/comments/1yfq6l7',
  gameUrl: '/index.html#tut=0',
  accent: '#FFCC2F',
  glow: '255, 204, 47',
  outroLine: 'New puzzle every day on Reddit',
  outroBy: 'Built on Devvit',
  // The first player of the day, as the server really answers: no one else has finished, so no invented numbers.
  api: { username: 'Individual-Job-9355', day: DAY, stats: { players: 1, markCounts: { 1: 0, 2: 0, 3: 1 }, beatPct: 100, streak: 1 } },
  soundsFile: 'public/game/sounds.js',
  // The game's own clips. Some play a moment after the tap: two studs fly for 240 ms, then land.
  sfx: {
    tap: { files: ['tap1', 'tap2'], volume: 0.9 },
    swap: { files: ['place'], volume: 0.8, delay: 0.27 },
    clear: { files: ['right'], volume: 0.9, delay: 0.32 },
    wrong: { files: ['wrong'], volume: 0.9 },
    win: { files: ['clatter'], volume: 0.9, delay: 0.27 },
    jingle: { files: ['win'], volume: 0.9, delay: 0.57 },
    stamp: { files: ['place'], volume: 0.8, delay: 0.9, semi: 5 },
    comment: { files: ['step'], volume: 0.8 },
  },
  sfxCredit:
    'The game\'s own clips: OwlishMedia 87 Clickety Clips (CC0), Kenney UI sound effects and 85 Short music jingles (CC0), bart 68 Workshop Sounds (CC0). Full table in docs/ASSET-CREDITS.md.',
  music: { bpm: 104, root: 0, seed: 7, mood: 'bright' },
  youtube: {
    title: 'Stud Swap: a daily brick puzzle on Reddit (Devvit)',
    description:
      'Swap plastic studs until no color stands twice in any row or column, in as few swaps as you can. A new plate every day in three sizes.\nPlay it in the post: https://www.reddit.com/r/stud_swap_daily_dev/comments/1yfq6l7\nBuilt on Devvit for the Reddit Game of the Day hackathon.',
    tags: ['Stud Swap', 'Devvit', 'Reddit', 'puzzle game', 'daily puzzle', 'brick puzzle', 'web game', 'hackathon'],
  },

  async beats(h: Helpers) {
    // what a size holds today: the stored shortest run, which stud is glued, and how many crosses each swap clears
    const planFor = async (size: number) =>
      (await h.game.evaluate(
        ([d, n]) => {
          const L = (window as unknown as { StudSwap: { make(d: number, n: number): { plate: number[]; glued: boolean[]; par: number; moves: number[][] }; swap(p: number[], a: number, b: number): number[]; clashCount(p: number[]): number } }).StudSwap;
          const p = L.make(d, n);
          let cur = p.plate.slice();
          const cleared: number[] = [];
          for (const [a, b] of p.moves) {
            const next = L.swap(cur, a!, b!);
            cleared.push(L.clashCount(cur) - L.clashCount(next));
            cur = next;
          }
          return { moves: p.moves, par: p.par, glued: p.glued.findIndex(Boolean), cleared };
        },
        [DAY, size] as const,
      )) as Plan;
    const stud = (i: number) => h.inGame('#board .stud').nth(i);
    const lift = (plan: Plan, k: number) => h.tap(stud(plan.moves[k]![0]!));
    const swap = async (plan: Plan, k: number) => {
      await h.tap(stud(plan.moves[k]![1]!));
      h.log('swap');
      if (plan.cleared[k]! > 0) h.log('clear', { semi: k });
    };
    const plan = await planFor(SIZE);
    const hard = await planFor(5);

    // 1. the title card: the name, the pitch and a large live view of the game
    h.beat('title', 2);
    await h.wait(3600);
    await h.stage('intro', false);
    await h.wait(800);

    // 2. the post slides into the feed and is tapped open
    h.beat('feed', 2.8);
    await h.stage('slideIn');
    await h.wait(1000);
    await h.caption('A new puzzle every day');
    await h.wait(1900);
    await h.tap(h.page.locator('#go'));
    await h.stage('openApp');
    await h.wait(1100);

    // 3. how to play, with the real moves
    h.beat('how', 2);
    await h.caption('Pick a size to start');
    await h.wait(1000);
    await h.tap(h.inGame(`.size[data-size="${SIZE}"]`));
    await h.wait(1000);
    await h.caption('Tap a stud to lift it');
    await lift(plan, 0);
    await h.wait(900);
    await h.caption('Tap another to swap them');
    await h.wait(700);
    await swap(plan, 0);
    await h.wait(1500);
    await h.caption('No color twice in any line');
    await h.wait(2200);
    await h.caption('Glued studs never move');
    await h.wait(500);
    await h.tap(stud(plan.glued), 'wrong');
    await h.wait(1700);

    // 4. the rest of the day, to the end
    h.beat('play', 2);
    await h.caption('Clear every cross to win');
    for (let k = 1; k < plan.moves.length; k++) {
      await lift(plan, k);
      await h.wait(350);
      await swap(plan, k);
      if (k < plan.moves.length - 1) await h.wait(600);
    }
    h.log('win');
    h.log('jingle');

    // 5. the win, the result and the share, with the comment appearing under a card that stays whole
    h.beat('win', 1.8);
    await h.caption(`Solved in ${plan.moves.length} swaps. Par ${plan.par}`);
    await h.inGame('#result').waitFor({ state: 'visible', timeout: 10000 });
    h.beat('result', 1.9);
    h.log('stamp');
    await h.caption('See how you did');
    await h.wait(2300);
    h.beat('share', 1.2);
    await h.caption('Share it as a comment');
    await h.wait(600);
    await h.tap(h.inGame('#share'));
    await h.wait(700);
    await h.stage('comments', false);
    await h.wait(1500);
    h.beat('comment', 0.4);
    await h.wait(2000);
    await h.stage('comments', true);
    await h.wait(1200);

    // 6. a quick Hard round: the first swaps, then a jump cut to the win
    h.beat('hard', 2);
    await h.caption('Want more? Try Hard');
    await h.wait(500);
    await h.tap(h.inGame('#again'));
    await h.wait(900);
    await h.tap(h.inGame('.size[data-size="5"]'));
    await h.wait(1000);
    for (let k = 0; k < hard.moves.length - 1; k++) {
      await lift(hard, k);
      await h.wait(350);
      await swap(hard, k);
      await h.wait(500);
    }
    const last = hard.moves.length - 1;
    const endCut = h.cut();
    await lift(hard, last);
    await swap(hard, last);
    endCut();
    h.log('win');
    h.log('jingle');
    await h.caption('Bigger plate, same rules');
    await h.inGame('#result').waitFor({ state: 'visible', timeout: 10000 });
    h.log('stamp');
    await h.wait(1900);

    // 7. the closing card
    h.beat('outro', 2.8);
    await h.caption(null);
    await h.stage('outro', true);
    await h.wait(3800);
  },
};
