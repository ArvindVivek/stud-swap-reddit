import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GAME } from '../../src/shared/game';

// devvit.json cannot import src/shared/game.ts, so this keeps the two in step.
describe('game config', () => {
  const devvit = JSON.parse(readFileSync(new URL('../../devvit.json', import.meta.url), 'utf8')) as {
    menu: { items: { label: string; description: string }[] };
  };
  it('devvit.json menu item matches GAME', () => {
    expect(devvit.menu.items[0]?.label).toBe(GAME.menuLabel);
    expect(devvit.menu.items[0]?.description).toBe(GAME.menuDescription);
  });
  it('post title names the game and the day, then a 3-6 word hook', () => {
    const t = GAME.postTitle(7);
    expect(t.startsWith(`${GAME.name} #7: `)).toBe(true);
    const words = t.split(': ')[1]?.trim().split(/\s+/).length ?? 0;
    expect(words).toBeGreaterThanOrEqual(3);
    expect(words).toBeLessThanOrEqual(6);
  });
});
