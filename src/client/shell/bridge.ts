// The daily shell's bridge: the only module the page loads. It asks the server for the day and the
// player's record, writes them where the prototype's Core reads them (the address and localStorage),
// loads Core and the game's scripts in order, then hooks Core.store (saved to the server) and
// Core.report (a finished day goes to /api/done). If the server cannot be reached the game still
// plays from local state; errors go to the console only.
import { showLoginPrompt } from '@devvit/web/client';
import {
  DEFAULT_VARIANT,
  type CommentResponse,
  type DayResult,
  type DoneResponse,
  type InitResponse,
  type PlayerRecord,
  type Stats,
  type StatsResponse,
} from '../../shared/api';
import { todayDay } from '../../shared/day';
import { GAME_SCRIPTS, mountGame } from '../game/game';
import type { CommentOutcome, CoreApi, Finish, Shell } from './types';
import './shell.css';

const CORE_SCRIPT = '/core/core.js';
/** Core's own localStorage key (public/core/core.js, "var KEY"). */
const CORE_KEY = 'gotd-prototypes';
/** A logged-out finish, kept until the player logs in (Reddit's login reloads the page). */
const PENDING_KEY = 'gotd-shell-pending';
/** The shell's own record key: today's finishes, { day, finishes: { [variant]: KeptFinish } }. */
const FINISHED_KEY = 'shell:finished';
type KeptFinish = DayResult & { share: string | null };
const INIT_TIMEOUT_MS = 2500;
const SAVE_DEBOUNCE_MS = 800;

async function api<T>(path: string, body?: unknown, timeoutMs = 8000): Promise<{ status: number; data: T | null }> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetch(`/api/${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: ctl.signal,
      keepalive: path === 'store',
    });
    const data = res.ok ? ((await res.json()) as T) : null;
    return { status: res.status, data };
  } finally {
    clearTimeout(timer);
  }
}

function readJson(key: string): Record<string, unknown> {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(key) ?? 'null');
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // A frame that refuses storage still plays; the record lives in memory and on the server.
  }
}

function loadScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.async = false;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error(`could not load ${src}`));
    document.body.appendChild(s);
  });
}

/** Keeps any options already on the address (tut=0, mute=1 for tests) and sets the day. */
function setAddress(day: number): void {
  const keep = location.hash
    .replace(/^#/, '')
    .split('&')
    .filter((p) => p && !/^(day|embed)=/.test(p));
  history.replaceState(null, '', `#${[`day=${day}`, 'embed=0', ...keep].join('&')}`);
}

async function boot(): Promise<void> {
  let init: InitResponse | null = null;
  try {
    init = (await api<InitResponse>('init', undefined, INIT_TIMEOUT_MS)).data;
  } catch (e) {
    console.error('shell: /api/init failed, playing offline', e);
  }
  const day = init?.day ?? todayDay(new Date());
  const loggedIn = !!init?.username;
  setAddress(day);

  // The record: the server's copy under whatever this browser kept (local wins: it is never older
  // within one app version, and localStorage is wiped on every new version).
  const record: PlayerRecord = { ...(init?.record ?? {}), ...readJson(CORE_KEY) };
  writeJson(CORE_KEY, record);

  let saveTimer: ReturnType<typeof setTimeout> | null = null;
  const saveNow = () => {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = null;
    if (!loggedIn) return;
    api('store', { record }).catch((e: unknown) => console.error('shell: /api/store failed', e));
  };
  const save = () => {
    if (!loggedIn) return;
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(saveNow, SAVE_DEBOUNCE_MS);
  };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && saveTimer) saveNow();
  });
  window.addEventListener('pagehide', () => {
    if (saveTimer) saveNow();
  });
  if (loggedIn && JSON.stringify(record) !== JSON.stringify(init?.record ?? {})) save();

  const finishers: ((f: Finish) => void)[] = [];
  const emit = (f: Finish) => finishers.forEach((cb) => cb(f));

  const postDone = async (result: DayResult, variant: string, share: string | null) => {
    let stats = null;
    try {
      const r = await api<DoneResponse>('done', { day, ...result, ...(variant ? { variant } : {}) });
      stats = r.data?.stats ?? null;
      if (r.data && loggedIn) writeJson(PENDING_KEY, null);
    } catch (e) {
      console.error('shell: /api/done failed', e);
    }
    emit({ result, variant, stats, share, restored: false });
  };

  // A finish from before a login reload counts now. /api/done keeps the first result per
  // user+day+variant, so this never overwrites one the server already has.
  const pending = readJson(PENDING_KEY);
  if (loggedIn && pending.day === day) {
    const v = typeof pending.variant === 'string' && pending.variant ? { variant: pending.variant } : {};
    api<DoneResponse>('done', { day, score: pending.score, mark: pending.mark, ...v })
      .then(() => writeJson(PENDING_KEY, null))
      .catch((e: unknown) => console.error('shell: pending /api/done failed', e));
  }

  await loadScript(CORE_SCRIPT);
  const core = window.Core as CoreApi;

  const get = core.store.get.bind(core.store);
  const set = core.store.set.bind(core.store);
  core.store.get = (k, fallback) => get(k, k in record ? record[k] : fallback);
  core.store.set = (k, v) => {
    set(k, v);
    if (core.opts.demo) return;
    record[k] = v;
    save();
  };

  // The first day the game reports is today's; a later, different day is a replay of another day.
  const report = core.report.bind(core);
  let todays: number | null = null;
  let current: number | null = null;
  core.report = (type, data = {}) => {
    report(type, data);
    if (core.opts.demo) return;
    if (type === 'day' && typeof data.day === 'number') {
      current = data.day;
      if (todays === null) todays = data.day;
    }
    if (type === 'done' && current === todays && (data.mark === 1 || data.mark === 2 || data.mark === 3) && typeof data.score === 'number') {
      const result: DayResult = { score: data.score, mark: data.mark };
      const variant = typeof data.variant === 'string' ? data.variant : DEFAULT_VARIANT;
      const shareLine = typeof data.share === 'string' ? data.share : null;
      if (!loggedIn) writeJson(PENDING_KEY, { day, ...result, variant });
      // Kept in the record (and saved at once) so reopening the post shows this finish again.
      const kept = finishedToday(record, day);
      core.store.set(FINISHED_KEY, { day, finishes: { ...kept, [variant]: { ...result, share: shareLine } } });
      saveNow();
      void postDone(result, variant, shareLine);
    }
  };

  const shell: Shell = {
    day,
    username: init?.username ?? null,
    init,
    onFinish: (cb) => finishers.push(cb),
    async fetchStats(variant = DEFAULT_VARIANT, forDay = day): Promise<Stats | null> {
      try {
        const q = new URLSearchParams({ day: String(forDay), variant });
        return (await api<StatsResponse>(`stats?${q.toString()}`)).data?.stats ?? null;
      } catch (e) {
        console.error('shell: /api/stats failed', e);
        return null;
      }
    },
    async shareAsComment(text): Promise<CommentOutcome> {
      try {
        const r = await api<CommentResponse>('comment', { text });
        if (r.status === 200 && r.data?.ok) return 'ok';
        if (r.status === 401) return 'login';
        if (r.status === 409) return 'already';
        console.error(`shell: /api/comment answered ${r.status}`);
        return 'error';
      } catch (e) {
        console.error('shell: /api/comment failed', e);
        return 'error';
      }
    },
    promptLogin() {
      saveNow();
      try {
        showLoginPrompt();
      } catch (e) {
        console.error('shell: login prompt failed', e);
      }
    },
  };

  for (const src of GAME_SCRIPTS) await loadScript(src);
  mountGame(shell, core);
  await core.ready;
  requestAnimationFrame(() => document.body.classList.remove('booting'));
  if (!core.opts.demo) await replayFinishes(shell, emit, finishedToday(record, day));
}

/** Today's finishes kept in the record, by variant; {} on another day or a malformed entry. */
function finishedToday(record: PlayerRecord, day: number): Record<string, KeptFinish> {
  const v = record[FINISHED_KEY] as { day?: unknown; finishes?: unknown } | undefined;
  if (!v || typeof v !== 'object' || v.day !== day || !v.finishes || typeof v.finishes !== 'object') return {};
  const out: Record<string, KeptFinish> = {};
  for (const [variant, f] of Object.entries(v.finishes as Record<string, unknown>)) {
    const k = f as Partial<KeptFinish> | null;
    if (k && (k.mark === 1 || k.mark === 2 || k.mark === 3) && typeof k.score === 'number')
      out[variant] = { score: k.score, mark: k.mark, share: typeof k.share === 'string' ? k.share : null };
  }
  return out;
}

/** A reopened post: the finishes already made today reach the game again, with fresh stats, so its
 *  end screen shows the stats line and Share. Nothing is posted to /api/done again. */
async function replayFinishes(shell: Shell, emit: (f: Finish) => void, kept: Record<string, KeptFinish>): Promise<void> {
  for (const [variant, f] of Object.entries(kept)) {
    const stats =
      variant === DEFAULT_VARIANT && shell.init?.stats ? shell.init.stats : await shell.fetchStats(variant);
    emit({ result: { score: f.score, mark: f.mark }, variant, stats, share: f.share, restored: true });
  }
}

boot().catch((e: unknown) => {
  console.error('shell: boot failed', e);
  document.body.classList.remove('booting');
});
