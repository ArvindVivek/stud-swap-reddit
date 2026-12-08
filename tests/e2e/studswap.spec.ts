import { expect, test, type Page, type Route } from '@playwright/test';

// Full days at each size against a mocked /api, at Reddit's inline frame (390x512) and a narrow phone (320).
// Screenshots land in test-results/shots for a human to look at.
const SHOTS = 'test-results/shots';
const DAY = 1;

type Stats = { players: number; markCounts: { 1: number; 2: number; 3: number }; beatPct: number | null; streak: number };
type Mock = { username: string | null; failApi?: boolean; commented?: boolean; posted: Record<string, unknown[]> };

const stats = (players: number, beatPct: number | null, streak: number): Stats => ({
  players,
  markCounts: { 1: 0, 2: players - 1, 3: 1 },
  beatPct,
  streak,
});

async function mockApi(page: Page, m: Mock): Promise<void> {
  await page.route('**/api/**', async (route: Route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace('/api/', '');
    const post = route.request().method() === 'POST';
    const body: unknown = post ? (route.request().postDataJSON() as unknown) : null;
    (m.posted[path] ??= []).push(body);
    if (m.failApi) return route.fulfill({ status: 503, body: '' });
    const json = (data: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
    if (path === 'init') {
      return json({
        day: DAY,
        username: m.username,
        record: {},
        stats: null,
        commented: m.commented ?? false,
      });
    }
    if (path === 'done') {
      const b = body as { score: number; mark: 1 | 2 | 3 };
      return json({ stats: stats(1234, 87, m.username ? 4 : 0), result: { score: b.score, mark: b.mark }, recorded: m.username !== null });
    }
    if (path === 'stats') return json({ stats: stats(1234, 87, m.username ? 4 : 0) });
    if (path === 'store') return json({ ok: true });
    if (path === 'comment') return json({ ok: true, commentId: 't1_x' });
    return json({}, 404);
  });
}

/** Console errors and page errors; the mock's own 503s and the shell's logged failures are expected when failApi. */
function watchErrors(page: Page, allowApiFailures: boolean): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return;
    const t = msg.text();
    if (allowApiFailures && (/status of 503/.test(t) || /^shell:/.test(t))) return;
    errors.push(t);
  });
  return errors;
}

/** Plays today's plate at one size with real taps, using the stored shortest run of swaps. */
async function playSize(page: Page, n: number): Promise<void> {
  await expect(page.locator('body')).not.toHaveClass(/booting/);
  await page.locator(`.size[data-size="${n}"]`).click();
  await expect(page.locator('#board .stud')).toHaveCount(n * n);
  const moves = await page.evaluate(
    ([d, size]) => (window as unknown as { StudSwap: { make(d: number, n: number): { moves: number[][] } } }).StudSwap.make(d as number, size as number).moves,
    [DAY, n],
  );
  for (const [a, b] of moves as number[][]) {
    await page.locator('#board .stud').nth(a!).click();
    await page.locator('#board .stud').nth(b!).click();
    await page.waitForTimeout(330);
  }
  await expect(page.locator('#result')).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(450); // a tap that lands within 400 ms of the win is meant for the skip, and does nothing
}

/** Every element with text inside #frame fits its own box, the panel it sits in, and the frame. */
async function overflowing(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const frameEl = document.getElementById('frame')!;
    const frame = frameEl.getBoundingClientRect();
    const bad: string[] = [];
    const out = (r: DOMRect, box: DOMRect) => r.left < box.left - 1 || r.right > box.right + 1 || r.top < box.top - 1 || r.bottom > box.bottom + 1;
    for (const el of Array.from(document.querySelectorAll<HTMLElement>('#frame *'))) {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height || el.closest('[hidden]') || el.closest('.fx-layer') || !el.textContent?.trim()) continue;
      const name = `${el.id || el.className || el.tagName}: ${el.textContent.trim().slice(0, 40)}`;
      const clipped = el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1;
      if (clipped && getComputedStyle(el).overflow !== 'visible') bad.push(`clipped ${name}`);
      if (out(r, frame)) bad.push(`outside the frame ${name}`);
      const panel = el.offsetParent;
      if (panel instanceof HTMLElement && panel !== frameEl && panel.closest('#frame') && out(r, panel.getBoundingClientRect()))
        bad.push(`outside its panel ${name}`);
    }
    return bad;
  });
}

async function goalOnOneLine(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const el = document.getElementById('goal')!;
    const r = document.createRange();
    r.selectNodeContents(el);
    return r.getClientRects().length === 1 && r.getBoundingClientRect().width <= el.clientWidth;
  });
}

for (const n of [3, 4, 5]) {
  test(`logged in, ${n}x${n}: a full day ends on the stats line, shares, and offers another size`, async ({ page }, info) => {
    const m: Mock = { username: 'tester', posted: {} };
    const errors = watchErrors(page, false);
    await mockApi(page, m);
    await page.goto('/index.html#tut=0');
    await expect(page.locator('body')).not.toHaveClass(/booting/);
    await expect(page.locator('.size')).toHaveCount(3);
    expect(await overflowing(page)).toEqual([]);
    if (n === 3) await page.screenshot({ path: `${SHOTS}/start-${info.project.name}.png` });

    await playSizeChecked(page, n, info.project.name);
    expect(m.posted['done']).toEqual([expect.objectContaining({ day: DAY, variant: String(n), mark: 3 })]);

    await expect(page.locator('#stats')).toHaveText('1,234 played today · you did better than 87% · streak 4');
    expect(await overflowing(page)).toEqual([]);
    await page.screenshot({ path: `${SHOTS}/end-${n}-${info.project.name}.png` });

    await page.locator('#share').click();
    await expect(page.locator('#share')).toHaveText('Shared');
    const sent = m.posted['comment']?.[0] as { text: string };
    expect(sent.text).toMatch(new RegExp(`^Stud Swap #${DAY} \\((Easy|Medium|Hard) ${n}x${n}\\): \\d+ swaps?, par \\d+ ●●●$`));

    await page.locator('#again').click();
    await expect(page.locator('.size')).toHaveCount(3);
    await expect(page.locator(`.size[data-size="${n}"] .pip.on`)).toHaveCount(3);
    expect(await overflowing(page)).toEqual([]);
    expect(errors).toEqual([]);
  });
}

async function playSizeChecked(page: Page, n: number, project: string): Promise<void> {
  await expect(page.locator('body')).not.toHaveClass(/booting/);
  await page.locator(`.size[data-size="${n}"]`).click();
  await expect(page.locator('#board .stud')).toHaveCount(n * n);
  expect(await goalOnOneLine(page)).toBe(true);
  expect(await overflowing(page)).toEqual([]);
  await page.screenshot({ path: `${SHOTS}/play-${n}-${project}.png` });
  await page.goto('/index.html#tut=0');
  await playSize(page, n);
}

test('logged out: the day still plays and asks to log in to keep the streak', async ({ page }, info) => {
  const m: Mock = { username: null, posted: {} };
  const errors = watchErrors(page, false);
  await mockApi(page, m);
  await page.goto('/index.html#tut=0');
  await playSize(page, 4);
  await expect(page.locator('#stats')).toContainText('1,234 played today · you did better than 87%');
  await expect(page.locator('#stats .line')).not.toContainText('streak');
  await expect(page.locator('#login')).toHaveText('Log in to keep your streak');
  expect(await overflowing(page)).toEqual([]);
  await page.screenshot({ path: `${SHOTS}/end-logged-out-${info.project.name}.png` });
  expect(errors).toEqual([]);
});

test('server down: the game plays from local state and the end screen stays whole', async ({ page }, info) => {
  const m: Mock = { username: null, failApi: true, posted: {} };
  const errors = watchErrors(page, true);
  await mockApi(page, m);
  await page.goto('/index.html#tut=0');
  await playSize(page, 3);
  await expect(page.locator('#stats .line')).toHaveText('Your result is saved on this device.');
  await expect(page.locator('#share')).toBeVisible();
  expect(await overflowing(page)).toEqual([]);
  await page.screenshot({ path: `${SHOTS}/end-offline-${info.project.name}.png` });
  expect(errors).toEqual([]);
});

test('help opens the practice plate and gives the start screen back', async ({ page }) => {
  const m: Mock = { username: 'tester', posted: {} };
  await mockApi(page, m);
  await page.goto('/index.html#tut=1');
  await expect(page.locator('.tut')).toBeVisible();
  await page.locator('.tut-skip').click();
  await expect(page.locator('.size')).toHaveCount(3);
  await page.locator('#help').click();
  await expect(page.locator('#board .stud')).toHaveCount(9);
  await page.locator('.tut-skip').click();
  await expect(page.locator('.size')).toHaveCount(3);
});

test('a finished size reopens on its end screen after a reload', async ({ page }) => {
  const m: Mock = { username: 'tester', posted: {} };
  await mockApi(page, m);
  await page.goto('/index.html#tut=0');
  await playSize(page, 4);
  await page.reload();
  await expect(page.locator('#result')).toBeVisible();
  await expect(page.locator('#stats')).toHaveText('1,234 played today · you did better than 87% · streak 4');
  expect(m.posted['done']).toHaveLength(1);
});

test('a part-played board resumes after a reload with the same plate and swaps', async ({ page }) => {
  const m: Mock = { username: 'tester', posted: {} };
  await mockApi(page, m);
  await page.goto('/index.html#tut=0');
  await expect(page.locator('body')).not.toHaveClass(/booting/);
  await page.locator('.size[data-size="4"]').click();
  const moves = (await page.evaluate(
    (d) => (window as unknown as { StudSwap: { make(d: number, n: number): { moves: number[][] } } }).StudSwap.make(d, 4).moves,
    DAY,
  )) as number[][];
  await page.locator('#board .stud').nth(moves[0]![0]!).click();
  await page.locator('#board .stud').nth(moves[0]![1]!).click();
  await page.waitForTimeout(500);
  const before = await page.locator('#board .stud').evaluateAll((els) => els.map((e) => e.className));
  await page.reload();
  await expect(page.locator('body')).not.toHaveClass(/booting/);
  await expect(page.locator('#board .stud')).toHaveCount(16);
  await expect(page.locator('#swaps')).toHaveText('1');
  const after = await page.locator('#board .stud').evaluateAll((els) => els.map((e) => e.className.replace(' clash', '')));
  expect(after).toEqual(before.map((c) => c.replace(' clash', '')));
  for (const [a, b] of moves.slice(1)) {
    await page.locator('#board .stud').nth(a!).click();
    await page.locator('#board .stud').nth(b!).click();
    await page.waitForTimeout(330);
  }
  await expect(page.locator('#result')).toBeVisible({ timeout: 15_000 });
  expect(m.posted['done']).toHaveLength(1);
});

test('no control opens another day: the day stays put and nothing says next', async ({ page }) => {
  const m: Mock = { username: 'tester', posted: {} };
  await mockApi(page, m);
  await page.goto('/index.html#tut=0');
  await expect(page.locator('#day')).toHaveText('#' + DAY);
  await playSize(page, 3);
  await expect(page.locator('#day')).toHaveText('#' + DAY);
  await page.locator('#again').click();
  await expect(page.locator('#day')).toHaveText('#' + DAY);
  const labels = await page.locator('#frame button').allTextContents();
  expect(labels.filter((t) => /next|tomorrow|day/i.test(t))).toEqual([]);
  // the day always comes from the server, so an address that asks for a later one is overruled
  await page.goto('/index.html#tut=0&day=99');
  await expect(page.locator('#day')).toHaveText('#' + DAY);
  expect(m.posted['done']).toHaveLength(1);
});
