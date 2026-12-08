// Records the promo video's frames: the real game, run inside a themed feed page (stage.html), captured with Chrome's
// screencast (Page.startScreencast) at 2x device pixels, so text stays crisp. Run it with `npm run video`.
//
// It writes, under test-results/video/:  frames/*.jpg, frames.json (each frame's time), events.json (what happened and
// when, for the sound effects) and the config's own meta. tools/make-video.mjs turns those into demo.mp4.
// Generic on purpose: everything about a game lives in video.config.ts.
import { chromium, type Frame, type Locator, type Page } from 'playwright-core';
import { createServer } from 'node:http';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from './video.config.ts';

export type EventRecord = { t: number; type: string; data?: Record<string, number | string> };
export type Cut = { from: number; to: number };

/** What a beat script may do. Times are milliseconds; the recording is real time, so a wait is on screen. */
export type Helpers = {
  page: Page;
  /** The game's own frame, for evaluate(). */
  game: Frame;
  /** Locators inside the game's frame. */
  inGame(selector: string): Locator;
  /** The game's frame has the same origin, so its own scripts can be asked directly. */
  wait(ms: number): Promise<void>;
  /** Shows a caption (7 words at most) in the panel; null clears it. */
  caption(text: string | null): Promise<void>;
  /** Marks the start of a beat. The contact sheet takes its frame `sample` seconds later (captions need a moment to fade in). */
  beat(name: string, sample?: number): void;
  /** Starts a jump cut: all that happens until the returned function is called is left out of the video and its sound. */
  cut(): () => void;
  /** Moves the pointer to the target, ripples, logs a 'tap' event, then taps it for real. */
  tap(target: Locator, type?: string): Promise<void>;
  /** Logs an event for the sound effects (type names map to sounds in the config). */
  log(type: string, data?: Record<string, number | string>): void;
  /** Calls a function on the stage page (stage.html's window.stage). */
  stage(fn: string, ...args: unknown[]): Promise<void>;
};

export type SfxRule = {
  /** Names in the game's sound file (window.SOUNDS) to play, taken in turn. */
  files: string[];
  /** 0 to 1. */
  volume: number;
  /** Seconds after the logged time. The game plays some sounds a moment after the tap. */
  delay?: number;
  /** Raise the pitch by this many semitones (a number in the event's data named `semi` adds to it). */
  semi?: number;
};

export type VideoConfig = {
  slug: string;
  name: string;
  pitch: string;
  sub: string;
  user: string;
  postTitle: string;
  postUrl: string;
  /** The app's address in the built client, with its options. */
  gameUrl: string;
  accent: string;
  /** The accent as r, g, b, for the soft glow behind the stage. */
  glow: string;
  outroLine: string;
  outroBy: string;
  /** What the mocked /api answers: honest, with no invented players. */
  api: { username: string; day: number; stats: { players: number; markCounts: { 1: number; 2: number; 3: number }; beatPct: number; streak: number } };
  /** Path of the game's sound file, and what its events sound like. */
  soundsFile: string;
  sfx: Record<string, SfxRule>;
  /** One line for docs/media/CREDITS.md about where the clips come from. */
  sfxCredit: string;
  music: { bpm: number; root: number; seed: number; mood: 'bright' | 'calm' | 'tense' };
  youtube: { title: string; description: string; tags: string[] };
  beats(h: Helpers): Promise<void>;
};

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const DIST = join(ROOT, 'dist/client/');
const OUT = join(ROOT, 'test-results/video/');
const PORT = Number(process.env.VIDEO_PORT ?? 4342);
const TYPES: Record<string, string> = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.json': 'application/json', '.txt': 'text/plain', '.ttf': 'font/ttf',
};

function serve() {
  const stage = readFileSync(fileURLToPath(new URL('./stage.html', import.meta.url)));
  return createServer((req, res) => {
    const path = normalize(decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname)).replace(/^([/\\])+/, '');
    if (path.includes('..')) return void res.writeHead(400).end();
    if (path === 'stage.html') return void res.writeHead(200, { 'Content-Type': 'text/html' }).end(stage);
    try {
      res.writeHead(200, { 'Content-Type': TYPES[extname(path)] ?? 'application/octet-stream' }).end(readFileSync(join(DIST, path || 'index.html')));
    } catch {
      res.writeHead(404).end('not found');
    }
  }).listen(PORT);
}

async function main() {
  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(join(OUT, 'frames'), { recursive: true });
  const server = serve();
  const browser = await chromium.launch();
  // A 1920x1080 window at 2x device pixels: everything is drawn at 3840x2160 and the screencast brings it down to
  // 1920x1080, so edges and text are sharp.
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  const events: EventRecord[] = [];
  const beats: { t: number; name: string; sample: number }[] = [];
  const cuts: Cut[] = [];
  let t0 = 0;
  const now = () => Date.now() / 1000 - t0;
  const failures: string[] = [];
  page.on('pageerror', (e) => failures.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') failures.push(`console: ${m.text()}`);
  });

  const { api } = config;
  await ctx.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/', '');
    const json = (d: unknown) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(d) });
    if (path === 'init') return json({ day: api.day, username: api.username, record: {}, stats: null, commented: false });
    if (path === 'done' || path === 'stats') return json({ stats: api.stats });
    if (path === 'comment') {
      const text = (route.request().postDataJSON() as { text: string }).text;
      events.push({ t: now(), type: 'comment' });
      await page.evaluate(([t, u]) => (window as unknown as { stage: { comment(t: string, u: string): void } }).stage.comment(t!, u!), [text, config.user]);
      return json({ ok: true });
    }
    return json({ ok: true });
  });

  await page.goto(`http://localhost:${PORT}/stage.html`);
  await page.evaluate((c) => (window as unknown as { stage: { init(c: unknown): void } }).stage.init(c), {
    name: config.name, pitch: config.pitch, sub: config.sub, user: config.user, postTitle: config.postTitle,
    gameUrl: config.gameUrl, accent: config.accent, glow: config.glow, outroLine: config.outroLine, outroBy: config.outroBy,
  });
  const game = page.frame({ name: 'game' })!;
  await game.waitForSelector('.size', { timeout: 15000 });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(800);

  // the screencast: every frame is kept with its own time
  const cdp = await ctx.newCDPSession(page);
  const frames: { file: string; ts: number }[] = [];
  cdp.on('Page.screencastFrame', (f) => {
    const file = `frames/${String(frames.length).padStart(6, '0')}.jpg`;
    writeFileSync(join(OUT, file), Buffer.from(f.data, 'base64'));
    frames.push({ file, ts: f.metadata.timestamp ?? Date.now() / 1000 });
    void cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId });
  });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 95, maxWidth: 1920, maxHeight: 1080, everyNthFrame: 1 });
  // a first change makes the first frame: the stage's own title card
  await page.evaluate(() => (window as unknown as { stage: { intro(on: boolean): void } }).stage.intro(true));
  while (!frames.length) await page.waitForTimeout(20);
  t0 = frames[0]!.ts;

  const h: Helpers = {
    page, game,
    inGame: (s) => page.frameLocator('#game').locator(s),
    wait: (ms) => page.waitForTimeout(ms),
    caption: async (text) => {
      if (text && text.trim().split(/\s+/).length > 7) throw new Error(`caption over 7 words: ${text}`);
      await page.evaluate((c) => (window as unknown as { stage: { caption(c: string | null): void } }).stage.caption(c), text);
    },
    beat: (name, sample = 1.2) => void beats.push({ t: now(), name, sample }),
    cut: () => {
      const from = now();
      return () => void cuts.push({ from, to: now() });
    },
    log: (type, data) => void events.push({ t: now(), type, data }),
    stage: async (fn, ...args) => {
      await page.evaluate(([f, a]) => (window as unknown as { stage: Record<string, (...x: unknown[]) => void> }).stage[f as string]!(...(a as unknown[])), [fn, args] as const);
    },
    tap: async (target, type = 'tap') => {
      const box = await target.boundingBox();
      if (!box) throw new Error('nothing to tap');
      const x = box.x + box.width / 2;
      const y = box.y + box.height / 2;
      await h.stage('cursor', x, y);
      await page.waitForTimeout(520);
      await h.stage('ripple', x, y);
      events.push({ t: now(), type });
      await target.click();
    },
  };

  await config.beats(h);

  const end = Date.now() / 1000;
  await cdp.send('Page.stopScreencast');
  await browser.close();
  server.close();
  writeFileSync(join(OUT, 'frames.json'), JSON.stringify({ t0, end, frames }));
  writeFileSync(join(OUT, 'events.json'), JSON.stringify({ events, beats, cuts, duration: end - t0 }, null, 1));
  writeFileSync(join(OUT, 'config.json'), JSON.stringify({ ...config, beats: undefined }, null, 1));
  console.log(`captured ${frames.length} frames over ${(end - t0).toFixed(1)} s, ${events.length} events`);
  if (failures.length) {
    console.error(failures.join('\n'));
    process.exit(1);
  }
}

await main();
