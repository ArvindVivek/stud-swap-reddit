// The live wiring: Devvit Redis, the Reddit API and the wall clock.
import { context, reddit, redis } from '@devvit/web/server';
import type { Deps, Platform } from './ports';

const isT3 = (id: string): id is `t3_${string}` => id.startsWith('t3_');

function subreddit(): string {
  const name = context.subredditName;
  if (!name) throw new Error('no subreddit in context');
  return name;
}

export const redditPlatform: Platform = {
  async createDailyPost({ title, day, textFallback }) {
    const post = await reddit.submitCustomPost({
      subredditName: subreddit(),
      title,
      entry: 'default',
      postData: { day },
      textFallback: { text: textFallback },
    });
    return post.id;
  },

  async commentAsUser(postId, text) {
    if (!isT3(postId)) throw new Error(`not a post id: ${postId}`);
    const comment = await reddit.submitComment({ id: postId, text, runAs: 'USER' });
    return comment.id;
  },
};

export const deps: Deps = { redis, platform: redditPlatform, now: () => new Date() };
