// The daily shell's server logic, free of Devvit imports so it runs under vitest with fakes.
import { GAME } from '../../shared/game';
import { isDayNumber, todayDay } from '../../shared/day';
import {
  COMMENT_MAX_CHARS,
  DEFAULT_VARIANT,
  RECORD_MAX_BYTES,
  VARIANT_MAX_CHARS,
  type ApiError,
  type CommentResponse,
  type DayResult,
  type DoneResponse,
  type InitResponse,
  type Mark,
  type PlayerRecord,
  type Stats,
  type StatsResponse,
} from '../../shared/api';
import type { Deps, Viewer } from './ports';

// Per-day data is kept a season, then expires; the player's own hash (record, streak) lives on.
const DAY_TTL = 60 * 86_400;
// A post job that died holding the lock frees it after this long.
const LOCK_MS = 60_000;

const p = GAME.slug;
// Per-variant keys end in ":<variant>"; the default variant "" keeps the plain key.
const dv = (day: number, v: string) => (v ? `${day}:${v}` : `${day}`);
export const k = {
  post: (day: number) => `${p}:post:${day}`,
  done: (day: number, v: string) => `${p}:done:${dv(day, v)}`,
  marks: (day: number, v: string) => `${p}:marks:${dv(day, v)}`,
  dist: (day: number, v: string) => `${p}:dist:${dv(day, v)}`,
  /** Players who finished any variant of the day (gates the share comment). */
  played: (day: number) => `${p}:played:${day}`,
  comment: (day: number) => `${p}:comment:${day}`,
  user: (userId: string) => `${p}:user:${userId}`,
};

/** A variant from a request: a short string, "" when absent. null when malformed. */
export function variantOf(v: unknown): string | null {
  if (v === undefined || v === null) return DEFAULT_VARIANT;
  if (typeof v !== 'string' || v.length > VARIANT_MAX_CHARS || !/^[\w-]*$/.test(v)) return null;
  return v;
}

const fail = (code: ApiError['code'], error: string): ApiError => ({ ok: false, code, error });

function parse<T>(raw: string | null | undefined): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function today(deps: Deps): number {
  return todayDay(deps.now());
}

/** The day a post plays: the day it was posted for, else today. A future day is never served. */
export function bindDay(deps: Deps, postData: unknown): number {
  const d = (postData as { day?: unknown } | null | undefined)?.day;
  const t = today(deps);
  return isDayNumber(d) && d <= t ? d : t;
}

// ---- results and stats -------------------------------------------------------------------------

export function isResult(b: { score?: unknown; mark?: unknown }): b is DayResult {
  return (
    typeof b.score === 'number' &&
    Number.isInteger(b.score) &&
    b.score >= 0 &&
    b.score <= GAME.maxScore &&
    (b.mark === 1 || b.mark === 2 || b.mark === 3)
  );
}

/** One number per result, larger is better: the mark first, then the score in the game's direction. */
export function rankOf(r: DayResult): number {
  const s = GAME.lowerScoreIsBetter ? GAME.maxScore - r.score : r.score;
  return r.mark * (GAME.maxScore + 1) + s;
}

type StreakRecord = { last: number; streak: number; best: number };

/** The streak after finishing `day`. Finishing a day twice, or an older day late, never moves it. */
export function advanceStreak(prev: StreakRecord | null, day: number): StreakRecord {
  if (!prev) return { last: day, streak: 1, best: 1 };
  const gap = day - prev.last;
  if (gap <= 0) return prev;
  const streak = gap === 1 ? prev.streak + 1 : 1;
  return { last: day, streak, best: Math.max(prev.best, streak) };
}

/** The streak to show today: alive if the last finish was today or yesterday, else 0. */
export function liveStreak(rec: StreakRecord | null, today: number): number {
  if (!rec) return 0;
  const gap = today - rec.last;
  return gap === 0 || gap === 1 ? rec.streak : 0;
}

/**
 * The day's numbers, seen from `mine` (the viewer's result, if any). `counted` says whether `mine` is
 * already in the tallies (a logged-in finish), so the viewer is not compared with themself.
 */
export async function dayStats(
  deps: Deps,
  day: number,
  variant: string,
  mine: DayResult | null,
  counted: boolean,
  streak: number,
): Promise<Stats> {
  const [marks, dist] = await Promise.all([
    deps.redis.hGetAll(k.marks(day, variant)),
    deps.redis.hGetAll(k.dist(day, variant)),
  ]);
  const n = (v: string | undefined) => Number(v ?? 0) || 0;
  const players = n(marks.players);
  const markCounts = { 1: n(marks['1']), 2: n(marks['2']), 3: n(marks['3']) };
  let beatPct = 0;
  if (mine) {
    const me = rankOf(mine);
    const worse = Object.entries(dist).reduce((sum, [rank, c]) => (Number(rank) < me ? sum + n(c) : sum), 0);
    const others = counted ? players - 1 : players;
    beatPct = others > 0 ? Math.round((worse / others) * 100) : 100;
  }
  return { players, markCounts, beatPct, streak };
}

async function streakOf(deps: Deps, userId: string): Promise<StreakRecord | null> {
  return parse<StreakRecord>(await deps.redis.hGet(k.user(userId), 'streak'));
}

// ---- the endpoints -----------------------------------------------------------------------------

/** The viewer's own view of a day+variant: their first result (if any) and their live streak. */
async function viewOf(deps: Deps, viewer: Viewer, day: number, variant: string) {
  if (!viewer) return { result: null, streak: 0 };
  const [rawResult, rawStreak] = await Promise.all([
    deps.redis.hGet(k.done(day, variant), viewer.userId),
    deps.redis.hGet(k.user(viewer.userId), 'streak'),
  ]);
  return { result: parse<DayResult>(rawResult), streak: liveStreak(parse<StreakRecord>(rawStreak), today(deps)) };
}

/** Day, viewer, saved record, the default variant's stats once the viewer has finished it, and
 *  whether they already shared today (a share still being posted counts). */
export async function init(deps: Deps, day: number, viewer: Viewer): Promise<InitResponse> {
  if (!viewer) return { day, username: null, record: {}, stats: null, commented: false };
  const [rawRecord, { result, streak }, shared] = await Promise.all([
    deps.redis.hGet(k.user(viewer.userId), 'record'),
    viewOf(deps, viewer, day, DEFAULT_VARIANT),
    deps.redis.hGet(k.comment(day), viewer.userId),
  ]);
  return {
    day,
    username: viewer.username,
    record: parse<PlayerRecord>(rawRecord) ?? {},
    stats: result ? await dayStats(deps, day, DEFAULT_VARIANT, result, true, streak) : null,
    commented: !!shared,
  };
}

/** GET /api/stats: a day+variant's numbers, seen from the viewer's own result there if they have one. */
export async function statsFor(
  deps: Deps,
  viewer: Viewer,
  postDay: number,
  query: { day?: string; variant?: string },
): Promise<StatsResponse | ApiError> {
  const day = query.day === undefined || query.day === '' ? postDay : Number(query.day);
  const variant = variantOf(query.variant);
  if (!Number.isInteger(day) || day < 1 || day > today(deps)) return fail('bad', 'bad day');
  if (variant === null) return fail('bad', 'bad variant');
  const { result, streak } = await viewOf(deps, viewer, day, variant);
  return { stats: await dayStats(deps, day, variant, result, !!result, streak) };
}

/** Saves the player's record blob. Refuses anything that is not a flat object under the cap. */
export async function saveRecord(deps: Deps, viewer: Viewer, body: { record?: unknown }): Promise<{ ok: true } | ApiError> {
  if (!viewer) return fail('login', 'log in to save');
  const r = body.record;
  if (!r || typeof r !== 'object' || Array.isArray(r)) return fail('bad', 'record must be an object');
  const json = JSON.stringify(r);
  if (new TextEncoder().encode(json).length > RECORD_MAX_BYTES) return fail('bad', 'record too large');
  await deps.redis.hSet(k.user(viewer.userId), { record: json });
  return { ok: true };
}

/**
 * A finished day+variant. The first result a player sends for it is the one that counts; later sends
 * get the stats for that first result. The streak counts a day once, whichever variant finished it.
 * Logged-out players get stats without being counted.
 */
export async function done(
  deps: Deps,
  viewer: Viewer,
  postDay: number,
  body: { day?: unknown; score?: unknown; mark?: unknown; variant?: unknown },
): Promise<DoneResponse | ApiError> {
  if (body.day !== postDay) return fail('bad', 'not this post\'s day');
  const variant = variantOf(body.variant);
  if (variant === null) return fail('bad', 'bad variant');
  if (!isResult(body)) return fail('bad', 'bad result');
  const sent: DayResult = { score: body.score, mark: body.mark as Mark };
  const day = postDay;
  if (!viewer) return { stats: await dayStats(deps, day, variant, sent, false, 0) };

  const { redis } = deps;
  const doneKey = k.done(day, variant);
  const first = (await redis.hSetNX(doneKey, viewer.userId, JSON.stringify(sent))) === 1;
  let result = sent;
  let streakRec: StreakRecord | null;
  if (first) {
    const marksKey = k.marks(day, variant);
    const distKey = k.dist(day, variant);
    await Promise.all([
      redis.hIncrBy(marksKey, 'players', 1),
      redis.hIncrBy(marksKey, String(sent.mark), 1),
      redis.hIncrBy(distKey, String(rankOf(sent)), 1),
      redis.hSet(k.played(day), { [viewer.userId]: '1' }),
    ]);
    await Promise.all([doneKey, marksKey, distKey, k.played(day)].map((key) => redis.expire(key, DAY_TTL)));
    // advanceStreak leaves a day already counted (another variant) as it was.
    streakRec = advanceStreak(await streakOf(deps, viewer.userId), day);
    await redis.hSet(k.user(viewer.userId), { streak: JSON.stringify(streakRec) });
  } else {
    result = parse<DayResult>(await redis.hGet(doneKey, viewer.userId)) ?? sent;
    streakRec = await streakOf(deps, viewer.userId);
  }
  const streak = liveStreak(streakRec, today(deps));
  return { stats: await dayStats(deps, day, variant, result, true, streak) };
}

/** Posts the player's share line as a comment on the post, once per player per day. */
export async function comment(
  deps: Deps,
  viewer: Viewer,
  postId: string | undefined,
  day: number,
  body: { text?: unknown },
): Promise<CommentResponse | ApiError> {
  if (!viewer) return fail('login', 'log in to comment');
  if (!postId) return fail('bad', 'no post');
  const text = typeof body.text === 'string' ? body.text.trim() : '';
  if (!text || text.length > COMMENT_MAX_CHARS) return fail('bad', 'bad comment text');
  if (!(await deps.redis.hGet(k.played(day), viewer.userId))) return fail('bad', 'finish the day first');
  const { redis } = deps;
  if (!(await redis.hSetNX(k.comment(day), viewer.userId, 'pending'))) return fail('conflict', 'already shared');
  try {
    const commentId = await deps.platform.commentAsUser(postId, text);
    await redis.hSet(k.comment(day), { [viewer.userId]: commentId });
    await redis.expire(k.comment(day), DAY_TTL);
    return { ok: true };
  } catch (e) {
    await redis.hDel(k.comment(day), [viewer.userId]);
    throw e;
  }
}

// ---- the daily post ----------------------------------------------------------------------------

export type DailyPost = { postId: string; created: boolean } | null;

/**
 * Creates the day's post once, however many times the cron, the install trigger or a moderator asks
 * (triggers can fire more than once). Returns null while another call holds the lock.
 */
export async function ensureDailyPost(deps: Deps, day: number): Promise<DailyPost> {
  const { redis } = deps;
  const existing = await redis.hGet(k.post(day), 'post');
  if (existing) return { postId: existing, created: false };
  const now = deps.now().getTime();
  if (!(await redis.hSetNX(k.post(day), 'lock', String(now)))) {
    const held = Number(await redis.hGet(k.post(day), 'lock'));
    if (now - held < LOCK_MS) return null;
    await redis.hSet(k.post(day), { lock: String(now) });
  }
  try {
    const postId = await deps.platform.createDailyPost({
      title: GAME.postTitle(day),
      day,
      textFallback: GAME.textFallback(day),
    });
    await redis.hSet(k.post(day), { post: postId });
    return { postId, created: true };
  } finally {
    await redis.hDel(k.post(day), ['lock']);
  }
}
