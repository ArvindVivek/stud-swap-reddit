// The /api contract between the shell's bridge (src/client/shell) and the server. Frozen: the same for
// every game built on the shell.

/** A day's result, as the game reports it: Core.report('done', { score, mark, variant?, share }). share
 *  (the game's own share line) stays in the client; the server is sent { day, score, mark, variant? }. */
export type Mark = 1 | 2 | 3;
export type DayResult = { score: number; mark: Mark };

/** A game mode played separately each day (Stud Swap's "3", "4", "5"). The default is "". */
export const DEFAULT_VARIANT = '';
export const VARIANT_MAX_CHARS = 16;

/** The game's saved record (Core.store), a flat JSON object. Capped at RECORD_MAX_BYTES. */
export type PlayerRecord = Record<string, unknown>;
export const RECORD_MAX_BYTES = 16 * 1024;
export const COMMENT_MAX_CHARS = 500;

export type Stats = {
  /** Players who finished this day's puzzle (in this variant). */
  players: number;
  /** How many of them ended on each mark. */
  markCounts: { 1: number; 2: number; 3: number };
  /** Percent of the other players the viewer's result beat (0-100); 0 when the viewer has no result. */
  beatPct: number;
  /** The viewer's live daily streak; 0 when logged out. A day counts if any variant was finished. */
  streak: number;
};

/** GET /api/init. stats are today's for the default variant, or null if the viewer has not played it. */
export type InitResponse = {
  day: number;
  username: string | null;
  /** {} when logged out or new. */
  record: PlayerRecord;
  stats: Stats | null;
  /** True once the player has shared today's result as a comment; false logged out. */
  commented: boolean;
};

/** GET /api/stats?day=N&variant=V */
export type StatsResponse = { stats: Stats };

/** POST /api/store, body { record } */
export type StoreResponse = { ok: true };

/** POST /api/done, body { day, score, mark, variant? }. Idempotent per user+day+variant: the first
 *  result counts. */
export type DoneResponse = { stats: Stats };

/** POST /api/comment, body { text }: comments as the user on the current post. */
export type CommentResponse = { ok: boolean };

export type ApiError = { ok: false; code: 'login' | 'bad' | 'conflict' | 'server'; error: string };
