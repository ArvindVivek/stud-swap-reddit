// The daily shell's server logic, free of Devvit imports so it runs under vitest with fakes.
import { GAME } from '../../shared/game';
import { isDayNumber, todayDay } from '../../shared/day';
import {
  COMMENT_MAX_CHARS,
  RECORD_MAX_BYTES,
  type ApiError,
  type DayResult,
  type DoneResponse,
  type InitResponse,
  type Mark,
  type PlayerRecord,
  type Stats,
} from '../../shared/api';
import type { Deps, Viewer } from './ports';

// Per-day data is kept a season, then expires; the player's own hash (record, streak) lives on.
const DAY_TTL = 60 * 86_400;
// A post job that died holding the lock frees it after this long.
const LOCK_MS = 60_000;

const p = GAME.slug;
// A variant is a way to play the day (Stud Swap's three sizes). Each has its own results and stats; the streak
// and the comment belong to the player and the day, whatever the variant.
const tail = (variant: string) => (variant ? `:${variant}` : '');
export const k = {
  post: (day: number) => `${p}:post:${day}`,
  done: (day: number, variant = '') => `${p}:done:${day}${tail(variant)}`,
  any: (day: number) => `${p}:any:${day}`,
  marks: (day: number, variant = '') => `${p}:marks:${day}${tail(variant)}`,
  dist: (day: number, variant = '') => `${p}:dist:${day}${tail(variant)}`,
  comment: (day: number) => `${p}:comment:${day}`,
  user: (userId: string) => `${p}:user:${userId}`,
};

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

/** A variant is short lowercase letters and digits; none at all is the plain day. */
export function variantOf(v: unknown): string | null {
  if (v === undefined || v === null || v === '') return '';
  return typeof v === 'string' && /^[a-z0-9]{1,8}$/.test(v) ? v : null;
}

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
  mine: DayResult | null,
  counted: boolean,
  streak: number,
  variant = '',
): Promise<Stats> {
  const [marks, dist] = await Promise.all([deps.redis.hGetAll(k.marks(day, variant)), deps.redis.hGetAll(k.dist(day, variant))]);
  const n = (v: string | undefined) => Number(v ?? 0) || 0;
  const players = n(marks.players);
  const markCounts = { 1: n(marks['1']), 2: n(marks['2']), 3: n(marks['3']) };
  let beatPct: number | null = null;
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

export async function init(deps: Deps, day: number, viewer: Viewer): Promise<InitResponse> {
  if (!viewer) {
    return { day, username: null, record: null, stats: await dayStats(deps, day, null, false, 0), result: null, commented: false };
  }
  const { redis } = deps;
  const [rawRecord, rawStreak, rawResult, commentId] = await Promise.all([
    redis.hGet(k.user(viewer.userId), 'record'),
    redis.hGet(k.user(viewer.userId), 'streak'),
    redis.hGet(k.done(day), viewer.userId),
    redis.hGet(k.comment(day), viewer.userId),
  ]);
  const result = parse<DayResult>(rawResult);
  const streak = liveStreak(parse<StreakRecord>(rawStreak), today(deps));
  return {
    day,
    username: viewer.username,
    record: parse<PlayerRecord>(rawRecord) ?? {},
    stats: await dayStats(deps, day, result, !!result, streak),
    result,
    commented: !!commentId,
  };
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
 * A finished day. The first result a player sends for a day is the one that counts; later sends get
 * the stats for that first result. Logged-out players get stats without being counted.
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
  if (!viewer) return { stats: await dayStats(deps, day, sent, false, 0, variant), result: sent, recorded: false };

  const { redis } = deps;
  const first = (await redis.hSetNX(k.done(day, variant), viewer.userId, JSON.stringify(sent))) === 1;
  let result = sent;
  let streakRec: StreakRecord | null;
  if (first) {
    await Promise.all([
      redis.hIncrBy(k.marks(day, variant), 'players', 1),
      redis.hIncrBy(k.marks(day, variant), String(sent.mark), 1),
      redis.hIncrBy(k.dist(day, variant), String(rankOf(sent)), 1),
      redis.hSetNX(k.any(day), viewer.userId, '1'),
    ]);
    await Promise.all([k.done(day, variant), k.marks(day, variant), k.dist(day, variant), k.any(day)].map((key) => redis.expire(key, DAY_TTL)));
    streakRec = advanceStreak(await streakOf(deps, viewer.userId), day);
    await redis.hSet(k.user(viewer.userId), { streak: JSON.stringify(streakRec) });
  } else {
    result = parse<DayResult>(await redis.hGet(k.done(day, variant), viewer.userId)) ?? sent;
    streakRec = await streakOf(deps, viewer.userId);
  }
  const streak = liveStreak(streakRec, today(deps));
  return { stats: await dayStats(deps, day, result, true, streak, variant), result, recorded: first };
}

/** The stats of one variant of a day, seen from the viewer's own result there (if they have one). */
export async function variantStats(deps: Deps, viewer: Viewer, day: number, variant: unknown): Promise<{ stats: Stats } | ApiError> {
  const v = variantOf(variant);
  if (v === null) return fail('bad', 'bad variant');
  if (!viewer) return { stats: await dayStats(deps, day, null, false, 0, v) };
  const [raw, rawStreak] = await Promise.all([deps.redis.hGet(k.done(day, v), viewer.userId), streakOf(deps, viewer.userId)]);
  const mine = parse<DayResult>(raw);
  return { stats: await dayStats(deps, day, mine, !!mine, liveStreak(rawStreak, today(deps)), v) };
}

/** Posts the player's share line as a comment on the post, once per player per day. */
export async function comment(
  deps: Deps,
  viewer: Viewer,
  postId: string | undefined,
  day: number,
  body: { text?: unknown },
): Promise<{ ok: true; commentId: string } | ApiError> {
  if (!viewer) return fail('login', 'log in to comment');
  if (!postId) return fail('bad', 'no post');
  const text = typeof body.text === 'string' ? body.text.trim() : '';
  if (!text || text.length > COMMENT_MAX_CHARS) return fail('bad', 'bad comment text');
  if (!(await deps.redis.hGet(k.any(day), viewer.userId))) return fail('bad', 'finish the day first');
  const { redis } = deps;
  if (!(await redis.hSetNX(k.comment(day), viewer.userId, 'pending'))) return fail('conflict', 'already shared');
  try {
    const commentId = await deps.platform.commentAsUser(postId, text);
    await redis.hSet(k.comment(day), { [viewer.userId]: commentId });
    await redis.expire(k.comment(day), DAY_TTL);
    return { ok: true, commentId };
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
