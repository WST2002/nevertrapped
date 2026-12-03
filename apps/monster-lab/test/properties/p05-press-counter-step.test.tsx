import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import fc from 'fast-check';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { PressBudgetExceededError, type PressCounter } from '@nevertrapped/journeys/shared-core';
import { App } from '../../src/App';
import { createGhostDriver } from '../../src/ghost/ghostDriver';
import { createTaskEngine, runGhost } from '../../src/ghost/ghostUser';
import { TASK_COPY_SCREEN_ID } from '../../src/taskCopy/buildTaskCopySpec';
import type { MonsterDef, VariantKind } from '../../src/monsters/types';
import { surprisePopup } from '../../src/monsters/surprisePopup';
import { hiddenButton } from '../../src/monsters/hiddenButton';
import { focusThief } from '../../src/monsters/focusThief';
import { endlessList } from '../../src/monsters/endlessList';
import { noMonster } from '../../src/monsters/control';

// Feature: monster-lab, Property 5: Every press increases the counter by exactly one
// **Validates: Requirements 3.2**

const realRect = HTMLElement.prototype.getBoundingClientRect;
beforeAll(() => {
  HTMLElement.prototype.getBoundingClientRect = () =>
    ({ width: 100, height: 64, top: 0, left: 0, right: 100, bottom: 64, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
});
afterAll(() => {
  HTMLElement.prototype.getBoundingClientRect = realRect;
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance', 'Date'] });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  document.body.innerHTML = '';
  delete window.__neverTrapped;
});

const VARIANTS: Array<[MonsterDef, VariantKind]> = [
  [surprisePopup, 'broken'],
  [hiddenButton, 'broken'],
  [focusThief, 'broken'],
  [endlessList, 'broken'],
  [surprisePopup, 'fixed'],
  [hiddenButton, 'fixed'],
  [focusThief, 'fixed'],
  [endlessList, 'fixed'],
  [noMonster, 'control'],
];

describe('Feature: monster-lab, Property 5: Every press increases the counter by exactly one', () => {
  it('driver: each press raises counter.used by one, synchronously with onPress; over-budget press throws uncounted', async () => {
    await fc.assert(
      fc.asyncProperty(fc.integer({ min: 0, max: 12 }), fc.integer({ min: 0, max: 16 }), async (budget, attempts) => {
        const build = noMonster.buildVariant('control');
        document.body.appendChild(build.container);
        const engine = createTaskEngine(build);
        const counter: PressCounter = { used: 0, budget };
        const seen: number[] = [];
        const driver = createGhostDriver(engine, counter, (used) => {
          // Called inside press(): the counter already holds the new value.
          expect(counter.used).toBe(used);
          seen.push(used);
        });
        try {
          for (let i = 0; i < attempts; i++) {
            const before = counter.used;
            if (before >= budget) {
              await expect(driver.press()).rejects.toBeInstanceOf(PressBudgetExceededError);
              expect(counter.used).toBe(before);
              expect(seen.length).toBe(before);
            } else {
              await driver.press();
              expect(counter.used).toBe(before + 1);
              expect(seen[seen.length - 1]).toBe(before + 1);
            }
          }
          expect(seen).toEqual(Array.from({ length: Math.min(attempts, budget) }, (_, k) => k + 1));
        } finally {
          engine.destroy();
          document.body.innerHTML = '';
        }
      }),
      { numRuns: 100 },
    );
  });

  // The domain is only 9 variants, so each one runs exactly once instead of random repeats.
  it('ghost run: onPress values step 1, 2, 3, ... and the last equals pressesUsed', async () => {
    for (const [monster, kind] of VARIANTS) {
      const build = monster.buildVariant(kind);
      document.body.appendChild(build.container);
      const engine = createTaskEngine(build);
      const seen: number[] = [];
      let done = false;
      const p = runGhost(engine, TASK_COPY_SCREEN_ID, build, (used) => seen.push(used)).finally(() => {
        done = true;
      });
      for (let i = 0; i < 2000 && !done; i++) await vi.advanceTimersByTimeAsync(600);
      const result = await p;
      engine.destroy();
      document.body.innerHTML = '';
      expect(seen).toEqual(Array.from({ length: seen.length }, (_, k) => k + 1));
      expect(seen.length).toBe(result.pressesUsed);
      expect(result.pressesUsed).toBeLessThanOrEqual(12);
    }
  }, 180_000);

  it('App: the displayed counter never jumps by more than one between updates', async () => {
    render(<App />);
    fireEvent.click(screen.getByText(noMonster.title));
    fireEvent.click(screen.getByText('Release the ghost user'));
    const counterEl = screen.getByTestId('press-counter');
    const read = () => Number(/Presses: (\d+) of 12/.exec(counterEl.textContent ?? '')![1]);
    const values: number[] = [read()];
    const observer = new MutationObserver(() => {
      const v = read();
      if (v !== values[values.length - 1]) values.push(v);
    });
    observer.observe(counterEl, { childList: true, characterData: true, subtree: true });
    for (let i = 0; i < 400 && !screen.queryByText(/ESCAPED/); i++) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(100);
      });
      const v = read();
      if (v !== values[values.length - 1]) values.push(v);
    }
    observer.disconnect();
    expect(screen.queryByText(/ESCAPED/)).not.toBeNull();
    expect(values.length).toBeGreaterThan(1);
    for (let k = 1; k < values.length; k++) expect(values[k]).toBe(values[k - 1] + 1);
  });
});
