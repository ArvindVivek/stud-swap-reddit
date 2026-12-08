// The /api contract between the shell's bridge (src/client/shell) and the server. Same for every game.

/** A day's result, as the game reports it: Core.report('done', { score, mark }). */
export type Mark = 1 | 2 | 3;
export type DayResult = { score: number; mark: Mark };

/** The game's saved record (Core.store), a flat JSON object. Capped at RECORD_MAX_BYTES. */
export type PlayerRecord = Record<string, unknown>;
export const RECORD_MAX_BYTES = 8 * 1024;
export const COMMENT_MAX_CHARS = 500;

export type Stats = {
  /** Players who finished today's puzzle. */
  players: number;
  /** How many of them ended on each mark. */
  markCounts: { 1: number; 2: number; 3: number };
  /** Percent of the other players this result beat (0-100); null until there is a result. */
  beatPct: number | null;
  /** The viewer's live daily streak; 0 when logged out. */
  streak: number;
};

/** GET /api/init */
export type InitResponse = {
  day: number;
  username: string | null;
  /** null when logged out. */
  record: PlayerRecord | null;
  stats: Stats;
  /** The viewer's first result for this day, if they finished it before. */
  result: DayResult | null;
  /** True once the viewer has shared this day as a comment. */
  commented: boolean;
};

/** POST /api/store, body { record } */
export type StoreResponse = { ok: true };

/** POST /api/done, body { day, score, mark } */
export type DoneResponse = { stats: Stats; result: DayResult; recorded: boolean };

/** POST /api/comment, body { text } */
export type CommentResponse = { ok: true; commentId: string };

export type ApiError = { ok: false; code: 'login' | 'bad' | 'conflict' | 'server'; error: string };
