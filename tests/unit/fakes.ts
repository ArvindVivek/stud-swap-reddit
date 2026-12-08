// In-memory stand-ins for the server's ports: just enough Redis, a Reddit that records what it was
// asked to do, and a settable clock.
import type { Deps, Platform, RedisLike } from '../../src/server/core/ports';

export function fakeRedis(): RedisLike {
  const strings = new Map<string, string>();
  const hashes = new Map<string, Map<string, string>>();
  const hash = (k: string) => hashes.get(k) ?? hashes.set(k, new Map()).get(k)!;
  return {
    async get(k) {
      return strings.get(k);
    },
    async set(k, v) {
      strings.set(k, v);
      return 'OK';
    },
    async expire() {},
    async hGet(k, f) {
      return hash(k).get(f);
    },
    async hGetAll(k) {
      return Object.fromEntries(hash(k));
    },
    async hSet(k, fv) {
      let added = 0;
      for (const [f, v] of Object.entries(fv)) {
        if (!hash(k).has(f)) added++;
        hash(k).set(f, v);
      }
      return added;
    },
    async hSetNX(k, f, v) {
      if (hash(k).has(f)) return 0;
      hash(k).set(f, v);
      return 1;
    },
    async hIncrBy(k, f, n) {
      const v = Number(hash(k).get(f) ?? 0) + n;
      hash(k).set(f, String(v));
      return v;
    },
    async hDel(k, fs) {
      return fs.filter((f) => hash(k).delete(f)).length;
    },
  };
}

export type Recorded = { posts: { title: string; day: number }[]; comments: { postId: string; text: string }[] };

export function fakePlatform(opts: { commentThrows?: boolean } = {}): Platform & { log: Recorded } {
  const log: Recorded = { posts: [], comments: [] };
  return {
    log,
    async createDailyPost({ title, day }) {
      log.posts.push({ title, day });
      return `t3_post${log.posts.length}`;
    },
    async commentAsUser(postId, text) {
      if (opts.commentThrows) throw new Error('reddit down');
      log.comments.push({ postId, text });
      return `t1_c${log.comments.length}`;
    },
  };
}

/** Deps with a clock tests can move: `at(iso)` sets the instant. Starts at noon Pacific on `date`. */
export function fakeDeps(date: string, opts: { commentThrows?: boolean } = {}) {
  let now = new Date(`${date}T20:00:00Z`);
  const platform = fakePlatform(opts);
  const deps: Deps = { redis: fakeRedis(), platform, now: () => now };
  return {
    deps,
    platform,
    at(iso: string) {
      now = new Date(iso);
    },
  };
}
