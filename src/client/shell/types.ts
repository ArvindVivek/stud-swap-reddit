// What the bridge hands the game's adapter (src/client/game/game.ts), and the slice of the
// prototype's Core (public/core/core.js) the bridge hooks.
import type { DayResult, InitResponse, Stats } from '../../shared/api';

export type CoreApi = {
  opts: { day: number; w: number; embed: boolean; demo: string };
  store: { get(k: string, fallback?: unknown): unknown; set(k: string, v: unknown): void };
  report(type: string, data?: Record<string, unknown>): void;
  ready: Promise<unknown>;
};

declare global {
  interface Window {
    Core?: CoreApi;
  }
}

/** What arrives when the player finishes today's puzzle. variant is "" unless the game reported one;
 *  stats is null when the server could not be reached. restored is true when the finish was made
 *  before this page opened (a reopened post): the game is expected to be on its end screen already. */
export type Finish = { result: DayResult; variant: string; stats: Stats | null; share: string | null; restored: boolean };

export type CommentOutcome = 'ok' | 'login' | 'already' | 'error';

export type Shell = {
  /** Today's puzzle number for this post. */
  day: number;
  /** null when logged out, or when the server could not be reached. */
  username: string | null;
  /** The /api/init answer; null when the server could not be reached (the game still plays). */
  init: InitResponse | null;
  /** Calls back once per finish of today's puzzle (not for practice or other days), and once more
   *  per kept finish when a post is reopened after finishing (restored: true). */
  onFinish(cb: (f: Finish) => void): void;
  /** A day+variant's stats from GET /api/stats (default: this post's day, variant ""); null offline. */
  fetchStats(variant?: string, day?: number): Promise<Stats | null>;
  /** Posts text as a comment on this post from the player's account. */
  shareAsComment(text: string): Promise<CommentOutcome>;
  /** Opens Reddit's login flow (a page reload). The record is saved first. */
  promptLogin(): void;
};
