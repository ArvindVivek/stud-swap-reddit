import { describe, expect, it } from 'vitest';
import { dayOfDate, pacificDate, todayDay } from '../../src/shared/day';
import { RECORD_MAX_BYTES } from '../../src/shared/api';
import {
  advanceStreak,
  bindDay,
  comment,
  done,
  ensureDailyPost,
  init,
  liveStreak,
  rankOf,
  saveRecord,
  variantOf,
  variantStats,
} from '../../src/server/core/daily';
import { fakeDeps } from './fakes';

const alice = { userId: 't2_alice', username: 'alice' };
const bob = { userId: 't2_bob', username: 'bob' };
const cara = { userId: 't2_cara', username: 'cara' };

describe('day numbering', () => {
  it('puzzle #1 is 2026-12-08 in Pacific time', () => {
    expect(dayOfDate('2026-12-08')).toBe(1);
    expect(dayOfDate('2026-12-09')).toBe(2);
    expect(dayOfDate('2027-01-07')).toBe(31);
  });
  it('rolls over at Pacific midnight, not UTC midnight', () => {
    // 07:59 UTC on Dec 9 is 23:59 Dec 8 in Los Angeles.
    expect(pacificDate(new Date('2026-12-09T07:59:00Z'))).toBe('2026-12-08');
    expect(todayDay(new Date('2026-12-09T07:59:00Z'))).toBe(1);
    expect(todayDay(new Date('2026-12-09T08:00:00Z'))).toBe(2);
  });
  it('dates before launch count as puzzle 1', () => {
    expect(dayOfDate('2026-12-01')).toBe(1);
  });
});

describe('post to day binding', () => {
  it('uses the day the post was made for', () => {
    const { deps } = fakeDeps('2026-12-12'); // day 5
    expect(bindDay(deps, { day: 3 })).toBe(3);
  });
  it('falls back to today for a post without a day, a bad day or a future day', () => {
    const { deps } = fakeDeps('2026-12-12');
    expect(bindDay(deps, undefined)).toBe(5);
    expect(bindDay(deps, { day: 'x' })).toBe(5);
    expect(bindDay(deps, { day: 0 })).toBe(5);
    expect(bindDay(deps, { day: 9 })).toBe(5);
  });
  it('creates the daily post once with the day in its data', async () => {
    const { deps, platform } = fakeDeps('2026-12-10');
    const a = await ensureDailyPost(deps, 3);
    const b = await ensureDailyPost(deps, 3);
    expect(a).toEqual({ postId: 't3_post1', created: true });
    expect(b).toEqual({ postId: 't3_post1', created: false });
    expect(platform.log.posts).toEqual([{ title: 'Stud Swap #3: no color twice in any line', day: 3 }]);
  });
});

describe('done', () => {
  it('is idempotent per user per day: the first result counts', async () => {
    const { deps } = fakeDeps('2026-12-08');
    const first = await done(deps, alice, 1, { day: 1, score: 2, mark: 3 });
    const again = await done(deps, alice, 1, { day: 1, score: 6, mark: 1 });
    if ('ok' in first || 'ok' in again) throw new Error('unexpected error');
    expect(first.recorded).toBe(true);
    expect(again.recorded).toBe(false);
    expect(again.result).toEqual({ score: 2, mark: 3 });
    expect(again.stats.players).toBe(1);
    expect(again.stats.markCounts).toEqual({ 1: 0, 2: 0, 3: 1 });
  });
  it('refuses a result for another day or out of range', async () => {
    const { deps } = fakeDeps('2026-12-08');
    expect(await done(deps, alice, 1, { day: 2, score: 2, mark: 3 })).toMatchObject({ ok: false, code: 'bad' });
    expect(await done(deps, alice, 1, { day: 1, score: 100, mark: 3 })).toMatchObject({ ok: false, code: 'bad' });
    expect(await done(deps, alice, 1, { day: 1, score: 2, mark: 4 })).toMatchObject({ ok: false, code: 'bad' });
  });
  it('logged out: gets stats, is not counted', async () => {
    const { deps } = fakeDeps('2026-12-08');
    await done(deps, alice, 1, { day: 1, score: 4, mark: 2 });
    const r = await done(deps, null, 1, { day: 1, score: 2, mark: 3 });
    if ('ok' in r) throw new Error('unexpected error');
    expect(r.recorded).toBe(false);
    expect(r.stats.players).toBe(1);
    expect(r.stats.beatPct).toBe(100);
    expect(r.stats.streak).toBe(0);
  });
});

describe('stats math', () => {
  it('ranks by mark first, then fewer swaps for Stud Swap', () => {
    expect(rankOf({ mark: 3, score: 3 })).toBeGreaterThan(rankOf({ mark: 2, score: 4 }));
    expect(rankOf({ mark: 3, score: 1 })).toBeGreaterThan(rankOf({ mark: 3, score: 2 }));
    expect(rankOf({ mark: 2, score: 6 })).toBeGreaterThan(rankOf({ mark: 1, score: 6 }));
  });
  it('beatPct counts the other players strictly worse', async () => {
    const { deps } = fakeDeps('2026-12-08');
    await done(deps, alice, 1, { day: 1, score: 6, mark: 1 }); // lost
    await done(deps, bob, 1, { day: 1, score: 4, mark: 2 });
    const c = await done(deps, cara, 1, { day: 1, score: 2, mark: 3 });
    if ('ok' in c) throw new Error('unexpected error');
    expect(c.stats.players).toBe(3);
    expect(c.stats.markCounts).toEqual({ 1: 1, 2: 1, 3: 1 });
    expect(c.stats.beatPct).toBe(100);
    const b = await init(deps, 1, bob);
    expect(b.stats.beatPct).toBe(50);
    const a = await init(deps, 1, alice);
    expect(a.stats.beatPct).toBe(0);
  });
  it('ties are not beaten', async () => {
    const { deps } = fakeDeps('2026-12-08');
    await done(deps, alice, 1, { day: 1, score: 3, mark: 3 });
    const b = await done(deps, bob, 1, { day: 1, score: 3, mark: 3 });
    if ('ok' in b) throw new Error('unexpected error');
    expect(b.stats.beatPct).toBe(0);
  });
  it('the first player of the day beat everyone there was', async () => {
    const { deps } = fakeDeps('2026-12-08');
    const a = await done(deps, alice, 1, { day: 1, score: 5, mark: 2 });
    if ('ok' in a) throw new Error('unexpected error');
    expect(a.stats.beatPct).toBe(100);
  });
});

describe('streaks', () => {
  it('grow on consecutive days, reset after a gap, and survive a replay', async () => {
    const t = fakeDeps('2026-12-08');
    await done(t.deps, alice, 1, { day: 1, score: 2, mark: 3 });
    t.at('2026-12-09T20:00:00Z');
    const d2 = await done(t.deps, alice, 2, { day: 2, score: 2, mark: 3 });
    if ('ok' in d2) throw new Error('unexpected error');
    expect(d2.stats.streak).toBe(2);
    t.at('2026-12-12T20:00:00Z');
    expect((await init(t.deps, 5, alice)).stats.streak).toBe(0);
    const d5 = await done(t.deps, alice, 5, { day: 5, score: 2, mark: 3 });
    if ('ok' in d5) throw new Error('unexpected error');
    expect(d5.stats.streak).toBe(1);
  });
  it('pure helpers', () => {
    expect(advanceStreak(null, 4)).toEqual({ last: 4, streak: 1, best: 1 });
    expect(advanceStreak({ last: 4, streak: 3, best: 3 }, 4)).toEqual({ last: 4, streak: 3, best: 3 });
    expect(advanceStreak({ last: 4, streak: 3, best: 3 }, 2)).toEqual({ last: 4, streak: 3, best: 3 });
    expect(liveStreak({ last: 4, streak: 3, best: 3 }, 5)).toBe(3);
    expect(liveStreak({ last: 4, streak: 3, best: 3 }, 6)).toBe(0);
  });
});

describe('store', () => {
  it('saves and returns the record through init', async () => {
    const { deps } = fakeDeps('2026-12-08');
    expect(await saveRecord(deps, alice, { record: { mute: true, 'tut:stud-swap': true } })).toEqual({ ok: true });
    expect((await init(deps, 1, alice)).record).toEqual({ mute: true, 'tut:stud-swap': true });
  });
  it('caps the size and refuses non-objects and logged-out saves', async () => {
    const { deps } = fakeDeps('2026-12-08');
    const big = { blob: 'x'.repeat(RECORD_MAX_BYTES) };
    expect(await saveRecord(deps, alice, { record: big })).toMatchObject({ ok: false, code: 'bad' });
    expect(await saveRecord(deps, alice, { record: [1, 2] })).toMatchObject({ ok: false, code: 'bad' });
    expect(await saveRecord(deps, alice, { record: 'hi' })).toMatchObject({ ok: false, code: 'bad' });
    expect(await saveRecord(deps, null, { record: {} })).toMatchObject({ ok: false, code: 'login' });
    expect((await init(deps, 1, alice)).record).toEqual({});
  });
});

describe('comment', () => {
  it('posts once per user per day, only after finishing', async () => {
    const { deps, platform } = fakeDeps('2026-12-08');
    expect(await comment(deps, alice, 't3_p', 1, { text: 'Stud Swap #1 (Medium 4x4): 2 swaps, par 2 ●●●' })).toMatchObject({ code: 'bad' });
    await done(deps, alice, 1, { day: 1, score: 2, mark: 3 });
    expect(await comment(deps, alice, 't3_p', 1, { text: 'Stud Swap #1 (Medium 4x4): 2 swaps, par 2 ●●●' })).toEqual({ ok: true, commentId: 't1_c1' });
    expect(await comment(deps, alice, 't3_p', 1, { text: 'again' })).toMatchObject({ code: 'conflict' });
    expect(platform.log.comments).toEqual([{ postId: 't3_p', text: 'Stud Swap #1 (Medium 4x4): 2 swaps, par 2 ●●●' }]);
    expect((await init(deps, 1, alice)).commented).toBe(true);
  });
  it('refuses logged-out, empty and overlong text, and frees the slot when Reddit fails', async () => {
    const { deps } = fakeDeps('2026-12-08', { commentThrows: true });
    await done(deps, alice, 1, { day: 1, score: 2, mark: 3 });
    expect(await comment(deps, null, 't3_p', 1, { text: 'x' })).toMatchObject({ code: 'login' });
    expect(await comment(deps, alice, 't3_p', 1, { text: '  ' })).toMatchObject({ code: 'bad' });
    expect(await comment(deps, alice, 't3_p', 1, { text: 'x'.repeat(501) })).toMatchObject({ code: 'bad' });
    await expect(comment(deps, alice, 't3_p', 1, { text: 'hi' })).rejects.toThrow('reddit down');
    expect((await init(deps, 1, alice)).commented).toBe(false);
  });
});

describe('variants (the three board sizes)', () => {
  it('keeps results and stats apart per variant, and counts one streak day for all of them', async () => {
    const { deps } = fakeDeps('2026-12-08');
    const a3 = await done(deps, alice, 1, { day: 1, score: 3, mark: 3, variant: '3' });
    const a4 = await done(deps, alice, 1, { day: 1, score: 7, mark: 1, variant: '4' });
    const b4 = await done(deps, bob, 1, { day: 1, score: 5, mark: 2, variant: '4' });
    if ('ok' in a3 || 'ok' in a4 || 'ok' in b4) throw new Error('unexpected error');
    expect(a3.recorded && a4.recorded && b4.recorded).toBe(true);
    expect(a3.stats.players).toBe(1);
    expect(b4.stats.players).toBe(2);
    expect(b4.stats.beatPct).toBe(100);
    expect(a3.stats.streak).toBe(1);
    expect(a4.stats.streak).toBe(1);
  });
  it('is idempotent per user, day and variant', async () => {
    const { deps } = fakeDeps('2026-12-08');
    await done(deps, alice, 1, { day: 1, score: 3, mark: 3, variant: '5' });
    const again = await done(deps, alice, 1, { day: 1, score: 9, mark: 1, variant: '5' });
    if ('ok' in again) throw new Error('unexpected error');
    expect(again.recorded).toBe(false);
    expect(again.result).toEqual({ score: 3, mark: 3 });
    expect(again.stats.players).toBe(1);
  });
  it('serves the stats of one variant, from the viewer\'s own result there', async () => {
    const { deps } = fakeDeps('2026-12-08');
    await done(deps, alice, 1, { day: 1, score: 9, mark: 1, variant: '4' });
    await done(deps, bob, 1, { day: 1, score: 4, mark: 3, variant: '4' });
    const a = await variantStats(deps, alice, 1, '4');
    const none = await variantStats(deps, alice, 1, '3');
    const out = await variantStats(deps, null, 1, '4');
    if ('ok' in a || 'ok' in none || 'ok' in out) throw new Error('unexpected error');
    expect(a.stats.players).toBe(2);
    expect(a.stats.beatPct).toBe(0);
    expect(none.stats.players).toBe(0);
    expect(none.stats.beatPct).toBeNull();
    expect(out.stats).toMatchObject({ players: 2, beatPct: null, streak: 0 });
  });
  it('refuses a variant that is not short lowercase letters and digits', async () => {
    const { deps } = fakeDeps('2026-12-08');
    expect(variantOf('4')).toBe('4');
    expect(variantOf(undefined)).toBe('');
    expect(variantOf('A:b')).toBeNull();
    expect(variantOf(4)).toBeNull();
    expect(await done(deps, alice, 1, { day: 1, score: 3, mark: 3, variant: '../x' })).toMatchObject({ ok: false, code: 'bad' });
    expect(await variantStats(deps, alice, 1, 'x y')).toMatchObject({ ok: false, code: 'bad' });
  });
  it('lets a player who finished any variant share once', async () => {
    const { deps } = fakeDeps('2026-12-08');
    await done(deps, alice, 1, { day: 1, score: 3, mark: 3, variant: '5' });
    expect(await comment(deps, alice, 't3_p', 1, { text: 'Stud Swap #1 (Hard 5x5): 3 swaps, par 3 ●●●' })).toMatchObject({ ok: true });
  });
});
