import { Hono, type Context } from 'hono';
import { context, reddit } from '@devvit/web/server';
import type { ApiError } from '../../shared/api';
import { deps } from '../core/platform';
import { bindDay, comment, done, init, saveRecord, variantStats } from '../core/daily';
import type { Viewer } from '../core/ports';

export const api = new Hono();

async function viewer(): Promise<Viewer> {
  const userId = context.userId;
  if (!userId) return null;
  const username = context.username ?? (await reddit.getCurrentUsername()) ?? 'player';
  return { userId, username };
}

const postDay = () => bindDay(deps, context.postData);

async function body(c: Context): Promise<Record<string, unknown>> {
  try {
    const b: unknown = await c.req.json();
    return b && typeof b === 'object' ? (b as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function reply<T extends object>(c: Context, r: T | ApiError) {
  if (!('ok' in r) || r.ok !== false) return c.json(r, 200);
  console.error(`api ${c.req.path}: ${r.error}`);
  const status = r.code === 'login' ? 401 : r.code === 'conflict' ? 409 : r.code === 'server' ? 500 : 400;
  return c.json<ApiError>(r, status);
}

function crash(c: Context, e: unknown) {
  console.error(`api ${c.req.path} failed`, e);
  return c.json<ApiError>({ ok: false, code: 'server', error: 'server error' }, 500);
}

api.get('/init', async (c) => {
  try {
    return c.json(await init(deps, postDay(), await viewer()));
  } catch (e) {
    return crash(c, e);
  }
});

api.get('/stats', async (c) => {
  try {
    if (Number(c.req.query('day')) !== postDay()) return reply(c, { ok: false, code: 'bad', error: 'not this post\'s day' });
    return reply(c, await variantStats(deps, await viewer(), postDay(), c.req.query('variant')));
  } catch (e) {
    return crash(c, e);
  }
});

api.post('/store', async (c) => {
  try {
    return reply(c, await saveRecord(deps, await viewer(), await body(c)));
  } catch (e) {
    return crash(c, e);
  }
});

api.post('/done', async (c) => {
  try {
    return reply(c, await done(deps, await viewer(), postDay(), await body(c)));
  } catch (e) {
    return crash(c, e);
  }
});

api.post('/comment', async (c) => {
  try {
    return reply(c, await comment(deps, await viewer(), context.postId, postDay(), await body(c)));
  } catch (e) {
    return crash(c, e);
  }
});
