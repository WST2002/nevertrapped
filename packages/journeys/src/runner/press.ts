/**
 * The only place the runner sends input. One press is a keydown of the switch
 * key, a hold, then a keyup. Nothing else: no clicks, no pointer events, no
 * other keys. The key is always released, even when the hold or the first
 * keyup fails, so a failed press never leaves the switch held down.
 */

export interface PageLike {
  keyboard: {
    down(key: string): Promise<void>;
    up(key: string): Promise<void>;
  };
}

export interface PressCounter {
  used: number;
  budget: number;
}

export interface Clock {
  wait(ms: number): Promise<void>;
}

export const PRESS_HOLD_MS = 80;

/** Playwright's name for the Space key. The page sees `key === ' '`. */
export const SWITCH_KEY = 'Space';

export class PressBudgetExceededError extends Error {
  constructor(
    readonly used: number,
    readonly budget: number,
  ) {
    super(`One more press would go over the budget of ${budget} (used ${used}).`);
    this.name = 'PressBudgetExceededError';
  }
}

export function wouldExceed(counter: PressCounter): boolean {
  return counter.used + 1 > counter.budget;
}

/** Sends keyup; if that fails, tries once more before giving up. */
async function releaseKey(page: PageLike, key: string): Promise<void> {
  try {
    await page.keyboard.up(key);
  } catch {
    await page.keyboard.up(key);
  }
}

/**
 * One switch press. Throws before sending anything if it would go over budget.
 * Counts exactly one press for each keydown that was sent.
 */
export async function press(page: PageLike, switchKey: string, counter: PressCounter, clock: Clock): Promise<void> {
  if (wouldExceed(counter)) throw new PressBudgetExceededError(counter.used, counter.budget);
  try {
    await page.keyboard.down(switchKey);
  } catch (err) {
    // The keydown may or may not have reached the page. It is not counted,
    // but a keyup is still sent so the key cannot stay held.
    await releaseKey(page, switchKey).catch(() => {});
    throw err;
  }
  counter.used += 1;
  try {
    await clock.wait(PRESS_HOLD_MS);
  } finally {
    await releaseKey(page, switchKey);
  }
}

export const realClock: Clock = {
  wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};