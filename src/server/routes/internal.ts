// Moderator menu, install/upgrade triggers and the daily cron: all post today's puzzle, idempotently.
import { Hono, type Context } from 'hono';
import type { TriggerResponse, UiResponse } from '@devvit/web/shared';
import { context } from '@devvit/web/server';
import { GAME } from '../../shared/game';
import { deps } from '../core/platform';
import { ensureDailyPost, today } from '../core/daily';

export const internal = new Hono();

internal.post('/menu/post-today', async (c) => {
  try {
    const post = await ensureDailyPost(deps, today(deps));
    if (!post) return c.json<UiResponse>({ showToast: `Today's ${GAME.name} is being posted. Try again in a minute.` }, 200);
    const url = `https://reddit.com/r/${context.subredditName}/comments/${post.postId.replace(/^t3_/, '')}`;
    return c.json<UiResponse>(
      post.created ? { navigateTo: url } : { showToast: `Today's ${GAME.name} is already posted.`, navigateTo: url },
      200,
    );
  } catch (error) {
    console.error('post-today failed', error);
    return c.json<UiResponse>({ showToast: `Could not post today's ${GAME.name}. Try again soon.` }, 400);
  }
});

// Installing or upgrading the app makes sure today's post exists (once), and logs its link for `devvit logs`.
async function triggerPost(c: Context, what: string) {
  try {
    const post = await ensureDailyPost(deps, today(deps));
    const where = post ? `https://www.reddit.com/r/${context.subredditName}/comments/${post.postId.replace(/^t3_/, '')}` : 'pending';
    console.log(`${what} daily post #${today(deps)}: ${where}`);
    return c.json<TriggerResponse>({ status: 'success', message: `daily post ${post?.postId ?? 'pending'}` }, 200);
  } catch (error) {
    console.error(`${what} post failed`, error);
    return c.json<TriggerResponse>({ status: 'error', message: 'Failed to create post' }, 400);
  }
}
internal.post('/triggers/on-app-install', (c) => triggerPost(c, 'install'));
internal.post('/triggers/on-app-upgrade', (c) => triggerPost(c, 'upgrade'));

/** The cron fires just after Pacific midnight; the day is always computed, so a late or repeated run posts once. */
internal.post('/scheduler/daily-post', async (c) => {
  try {
    const post = await ensureDailyPost(deps, today(deps));
    console.log(`daily-post #${today(deps)}: ${post ? `${post.postId} created=${post.created}` : 'locked'}`);
    return c.json({ status: 'ok' }, 200);
  } catch (error) {
    console.error('daily-post failed', error);
    return c.json({ status: 'error' }, 500);
  }
});
