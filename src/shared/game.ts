// The one game-specific file the server reads. Porting another prototype swaps this file
// (and src/client/game/*, public/game/*, src/client/index.html). See docs/DAILY-SHELL.md.

export type GameConfig = {
  /** Short id, used in Redis keys and the localStorage-free record. */
  slug: string;
  /** The name players see. */
  name: string;
  /** True when a smaller score is the better day (Stud Swap's score is the swaps it took). */
  lowerScoreIsBetter: boolean;
  /** The largest score a day can report. Scores outside 0..maxScore are refused. */
  maxScore: number;
  /** The daily post's title. */
  postTitle(day: number): string;
  /** The text Reddit shows where the app cannot run. */
  textFallback(day: number): string;
  /** The moderator menu item; devvit.json repeats these two strings and a unit test keeps them in step. */
  menuLabel: string;
  menuDescription: string;
};

export const GAME: GameConfig = {
  slug: 'studswap',
  name: 'Stud Swap',
  lowerScoreIsBetter: true,
  // A day counts the swaps taken. The client reports at most this many, so a long wander still counts.
  maxScore: 99,
  postTitle: (day) => `Stud Swap #${day}: no color twice in any line`,
  textFallback: (day) =>
    `Stud Swap #${day}. Swap plastic studs until no color stands twice in any row or column, in as few swaps as you can. Pick 3x3, 4x4 or 5x5. Open this post in the Reddit app or on reddit.com to play.`,
  menuLabel: "Post today's Stud Swap",
  menuDescription: "Stud Swap: post today's puzzle (only once per day)",
};
