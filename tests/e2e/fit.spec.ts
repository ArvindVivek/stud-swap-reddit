import { expect, test, type Page, type Route } from '@playwright/test';

// Text fit on every screen at every size the post can be shown at. Motion is reduced so each screen is drawn
// in its end state and the specs do not wait for animations (the other specs cover the motion).
// Contact-sheet screenshots land in test-results/matrix.
const DAY = 1;
const SIZES: { w: number; h: number; dpr: number }[] = [
  { w: 320, h: 480, dpr: 2 },
  { w: 360, h: 640, dpr: 3 },
  { w: 375, h: 667, dpr: 2 },
  { w: 390, h: 512, dpr: 2 },
  { w: 390, h: 844, dpr: 3 },
  { w: 414, h: 896, dpr: 2 },
  { w: 430, h: 932, dpr: 3 },
  { w: 844, h: 390, dpr: 2 },
  { w: 552, h: 512, dpr: 1 },
  { w: 717, h: 640, dpr: 2 },
  { w: 768, h: 1024, dpr: 1 },
  { w: 1280, h: 800, dpr: 1 },
  { w: 1920, h: 1080, dpr: 2 },
];

async function mockApi(page: Page): Promise<void> {
  const stats = { players: 1234, markCounts: { 1: 10, 2: 200, 3: 1024 }, beatPct: 87, streak: 14 };
  await page.route('**/api/**', async (route: Route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/', '');
    const json = (d: unknown) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(d) });
    if (path === 'init') return json({ day: DAY, username: 'tester', record: {}, stats: null, commented: false });
    if (path === 'done' || path === 'stats') return json({ stats });
    return json({ ok: true });
  });
}

type Problem = string;

/** Every visible text in #frame fits its element and its box; nothing scrolls sideways; controls are on screen. */
async function fit(page: Page, minStud?: number): Promise<Problem[]> {
  return page.evaluate((minStudPx) => {
    const bad: string[] = [];
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const frame = document.getElementById('frame')!;
    const doc = document.documentElement;
    if (doc.scrollWidth > doc.clientWidth + 1) bad.push(`page scrolls sideways (${doc.scrollWidth} > ${doc.clientWidth})`);
    if (doc.scrollHeight > doc.clientHeight + 1) bad.push(`page scrolls down (${doc.scrollHeight} > ${doc.clientHeight})`);
    const hidden = (el: Element) => !!el.closest('[hidden], .fx-layer, #boot');
    const boxOf = (el: HTMLElement): HTMLElement => {
      for (let e: HTMLElement | null = el; e && e !== document.body; e = e.parentElement) {
        const cs = getComputedStyle(e);
        const bg = cs.backgroundColor;
        const filled = bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent';
        const border = ['Top', 'Right', 'Bottom', 'Left'].some((s) => parseFloat(cs.getPropertyValue(`border-${s.toLowerCase()}-width`)) > 0 && cs.getPropertyValue(`border-${s.toLowerCase()}-style`) !== 'none');
        if (filled || border || cs.backgroundImage !== 'none') return e;
      }
      return frame;
    };
    for (const el of Array.from(frame.querySelectorAll<HTMLElement>('*'))) {
      if (hidden(el)) continue;
      const own = Array.from(el.childNodes).filter((n) => n.nodeType === 3 && n.textContent!.trim());
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none') continue;
      const name = `${el.id ? '#' + el.id : el.tagName.toLowerCase() + '.' + el.className}: "${el.textContent!.trim().slice(0, 30)}"`;
      if (own.length) {
        // The font's own ascent and descent can reach past a tight line-height (the look sets 25 px lines on 24 px
        // capitals). That is not text spilling out, so the vertical checks allow a third of the font size; a wrapped
        // second line is a whole line and is still caught.
        const slack = Math.ceil(parseFloat(cs.fontSize) * 0.3);
        if (cs.display !== 'inline') {
          if (el.scrollWidth > el.clientWidth + 1) bad.push(`${name} text is wider than its element (${el.scrollWidth} > ${el.clientWidth})`);
          if (el.scrollHeight > el.clientHeight + slack) bad.push(`${name} text is taller than its element (${el.scrollHeight} > ${el.clientHeight})`);
        }
        const r = document.createRange();
        r.selectNodeContents(el);
        const tr = r.getBoundingClientRect();
        const box = boxOf(el).getBoundingClientRect();
        if (tr.left < box.left - 1 || tr.right > box.right + 1 || tr.top < box.top - slack || tr.bottom > box.bottom + slack)
          bad.push(`${name} text spills out of its box`);
        if (tr.left < -1 || tr.right > vw + 1 || tr.top < -1 || tr.bottom > vh + 1) bad.push(`${name} text is outside the window`);
      }
      if (el.tagName === 'BUTTON' || el.classList.contains('stud')) {
        const b = el.getBoundingClientRect();
        if (b.width && (b.left < -1 || b.right > vw + 1 || b.top < -1 || b.bottom > vh + 1)) bad.push(`${name} control is outside the window`);
        if (el.classList.contains('stud') && minStudPx && el.closest('#board') && Math.min(b.width, b.height) < minStudPx) bad.push(`stud is ${Math.round(b.width)} px, under ${minStudPx}`);
      }
    }
    return bad;
  }, minStud);
}

async function moves(page: Page, n: number): Promise<number[][]> {
  return page.evaluate(
    ([d, size]) => (window as unknown as { StudSwap: { make(d: number, n: number): { moves: number[][] } } }).StudSwap.make(d as number, size as number).moves,
    [DAY, n],
  );
}

for (const [i, s] of SIZES.entries()) {
  test.describe(`${s.w}x${s.h} @${s.dpr}x`, () => {
    test.use({ viewport: { width: s.w, height: s.h }, deviceScaleFactor: s.dpr, reducedMotion: 'reduce' });

    test('every screen fits', async ({ page }) => {
      const tag = `${s.w}x${s.h}`;
      const shot = (name: string) => page.screenshot({ path: `test-results/matrix/${tag}-${name}.png` });
      await mockApi(page);
      await page.goto('/index.html#tut=0');
      await expect(page.locator('body')).not.toHaveClass(/booting/);
      await expect(page.locator('.size')).toHaveCount(3);
      const problems: Problem[] = [];
      const check = async (what: string, minStud?: number) => {
        for (const p of await fit(page, minStud)) problems.push(`${what}: ${p}`);
      };
      await check('start');
      await shot('start');

      for (const n of [3, 4, 5]) {
        await page.locator(`.size[data-size="${n}"]`).click();
        await expect(page.locator('#board .stud')).toHaveCount(n * n);
        await check(`play ${n}x${n}`, 40);
        if (n === 5 || n === 3) await shot(`play${n}`);
        const run = await moves(page, n);
        for (const [a, b] of run) {
          await page.locator('#board .stud').nth(a!).click();
          await page.locator('#board .stud').nth(b!).click();
        }
        await expect(page.locator('#result')).toBeVisible();
        await page.waitForTimeout(450);
        await expect(page.locator('#stats')).toContainText('1,234 played today');
        await check(`result ${n}x${n}`);
        if (n === 5) await shot('result5');
        await page.locator('#again').click();
        await expect(page.locator('.size')).toHaveCount(3);
        await check(`start after ${n}x${n}`);
      }

      await page.locator('#help').click();
      await expect(page.locator('.tut')).toBeVisible();
      await check('help');
      await shot('help');
      expect(problems, `viewport ${tag}`).toEqual([]);
      expect(i).toBeGreaterThanOrEqual(0);
    });
  });
}

test.describe('the fit check itself', () => {
  test.use({ viewport: { width: 390, height: 512 }, reducedMotion: 'reduce' });
  test('catches a label that runs past its button and a stud that is too small', async ({ page }) => {
    await mockApi(page);
    await page.goto('/index.html#tut=0');
    await page.locator('.size[data-size="5"]').click();
    expect(await fit(page, 40)).toEqual([]);
    expect((await fit(page, 80)).some((p) => /stud is/.test(p))).toBe(true);
    await page.evaluate(() => {
      document.getElementById('help')!.textContent = 'A label far too long for this brick';
    });
    expect((await fit(page)).some((p) => /help/.test(p))).toBe(true);
  });
});
