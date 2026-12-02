import { describe, expect, it } from 'vitest';
import { press, PRESS_HOLD_MS, type PageLike } from '../../src/runner/press';

interface Opts {
  downFails?: boolean;
  upFailures?: number;
}

function keyboardPage(opts: Opts = {}) {
  let held = false;
  let upFailuresLeft = opts.upFailures ?? 0;
  const calls: string[] = [];
  const page: PageLike = {
    keyboard: {
      async down() {
        calls.push('down');
        if (opts.downFails) throw new Error('keydown failed');
        held = true;
      },
      async up() {
        calls.push('up');
        if (upFailuresLeft > 0) {
          upFailuresLeft--;
          throw new Error('keyup failed');
        }
        held = false;
      },
    },
  };
  return { page, calls, isHeld: () => held };
}

const okClock = { wait: async () => {} };
const failingClock = {
  wait: async (ms: number) => {
    expect(ms).toBe(PRESS_HOLD_MS);
    throw new Error('wait failed');
  },
};

describe('press always releases the switch key', () => {
  it('releases the key when the hold wait fails, and counts the press once', async () => {
    const k = keyboardPage();
    const counter = { used: 0, budget: 5 };
    await expect(press(k.page, 'Space', counter, failingClock)).rejects.toThrow('wait failed');
    expect(k.isHeld()).toBe(false);
    expect(k.calls).toEqual(['down', 'up']);
    expect(counter.used).toBe(1);
  });

  it('retries a failing keyup so the key is released', async () => {
    const k = keyboardPage({ upFailures: 1 });
    const counter = { used: 0, budget: 5 };
    await press(k.page, 'Space', counter, okClock);
    expect(k.isHeld()).toBe(false);
    expect(k.calls).toEqual(['down', 'up', 'up']);
    expect(counter.used).toBe(1);
  });

  it('releases the key when both the wait and the first keyup fail, and reports the wait error', async () => {
    const k = keyboardPage({ upFailures: 1 });
    const counter = { used: 2, budget: 5 };
    await expect(press(k.page, 'Space', counter, failingClock)).rejects.toThrow('wait failed');
    expect(k.isHeld()).toBe(false);
    expect(counter.used).toBe(3);
  });

  it('reports an error when keyup keeps failing, still counting the sent keydown once', async () => {
    const k = keyboardPage({ upFailures: 5 });
    const counter = { used: 0, budget: 5 };
    await expect(press(k.page, 'Space', counter, okClock)).rejects.toThrow('keyup failed');
    expect(k.calls).toEqual(['down', 'up', 'up']);
    expect(counter.used).toBe(1);
  });

  it('does not count a press whose keydown failed, but still sends a keyup', async () => {
    const k = keyboardPage({ downFails: true });
    const counter = { used: 0, budget: 5 };
    await expect(press(k.page, 'Space', counter, okClock)).rejects.toThrow('keydown failed');
    expect(counter.used).toBe(0);
    expect(k.calls).toEqual(['down', 'up']);
    expect(k.isHeld()).toBe(false);
  });

  it('counts one press per keydown over many presses', async () => {
    const k = keyboardPage();
    const counter = { used: 0, budget: 4 };
    for (let i = 0; i < 4; i++) await press(k.page, 'Space', counter, okClock);
    expect(k.calls.filter((c) => c === 'down')).toHaveLength(4);
    expect(counter.used).toBe(4);
    expect(k.isHeld()).toBe(false);
  });
});