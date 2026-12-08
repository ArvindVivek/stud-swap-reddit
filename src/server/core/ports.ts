// The narrow slices of Redis and the Reddit API the shell uses. The real `redis` from
// @devvit/web/server fits RedisLike as is; tests pass an in-memory fake (tests/unit/fakes.ts).

export type RedisLike = {
  get(key: string): Promise<string | undefined>;
  set(key: string, value: string): Promise<string>;
  expire(key: string, seconds: number): Promise<void>;
  hGet(key: string, field: string): Promise<string | undefined>;
  hGetAll(key: string): Promise<Record<string, string>>;
  hSet(key: string, fieldValues: { [field: string]: string }): Promise<number>;
  hSetNX(key: string, field: string, value: string): Promise<number>;
  hIncrBy(key: string, field: string, value: number): Promise<number>;
  hDel(key: string, fields: string[]): Promise<number>;
};

/** Everything the shell asks of Reddit itself, wrapped so tests can record it. */
export type Platform = {
  /** Creates the day's post, bound to its puzzle number; returns its id (t3_...). */
  createDailyPost(input: { title: string; day: number; textFallback: string }): Promise<string>;
  /** A top-level comment on the post, from the user's account (explicit tap only). */
  commentAsUser(postId: string, text: string): Promise<string>;
};

export type Deps = { redis: RedisLike; platform: Platform; now: () => Date };

/** Who is looking: null when logged out. */
export type Viewer = { userId: string; username: string } | null;
