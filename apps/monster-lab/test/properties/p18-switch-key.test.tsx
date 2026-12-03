import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ScanEngine } from '@nevertrapped/scan-core';
import fc from 'fast-check';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// A run that never finishes, so a Task_Engine stays alive while keys are fired.
vi.mock('../../src/ghost/ghostUser', async (orig) => {
  const real = await orig<typeof import('../../src/ghost/ghostUser')>();
  return { ...real, runGhost: () => new Promise(() => {}) };
});

import { App } from '../../src/App';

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
  vi.restoreAllMocks();
});

const DEBOUNCE_MS = 250; // scan-core's default; the Lab_Engine does not override it.

type Step =
  | { kind: 'down'; key: ' ' | 'Spacebar'; repeat: boolean }
  | { kind: 'up'; key: ' ' | 'Spacebar' }
  | { kind: 'other'; key: string; type: 'keydown' | 'keyup'; repeat: boolean }
  | { kind: 'blur' };

const spaceKey = fc.constantFrom<' ' | 'Spacebar'>(' ', ' ', 'Spacebar');
const stepArb: fc.Arbitrary<{ gap: number; step: Step }> = fc.record({
  gap: fc.oneof(fc.integer({ min: 0, max: 30 }), fc.integer({ min: 200, max: 300 }), fc.integer({ min: 0, max: 700 })),
  step: fc.oneof(
    { weight: 4, arbitrary: fc.record({ kind: fc.constant('down' as const), key: spaceKey, repeat: fc.boolean() }) },
    { weight: 3, arbitrary: fc.record({ kind: fc.constant('up' as const), key: spaceKey }) },
    {
      weight: 2,
      arbitrary: fc.record({
        kind: fc.constant('other' as const),
        key: fc.constantFrom('a', 'Enter', 'Tab', 'F24', 'ArrowDown'),
        type: fc.constantFrom<'keydown' | 'keyup'>('keydown', 'keyup'),
        repeat: fc.boolean(),
      }),
    },
    { weight: 1, arbitrary: fc.constant({ kind: 'blur' as const }) },
  ),
});

/** The documented PressHandler contract, written out independently. */
function expectedPresses(steps: Array<{ gap: number; step: Step }>): number {
  const held = new Set<string>();
  let last: number | null = null;
  let now = 0;
  let count = 0;
  for (const { gap, step } of steps) {
    now += gap;
    if (step.kind === 'blur') held.clear();
    else if (step.kind === 'up') held.delete(' ');
    else if (step.kind === 'down') {
      if (step.repeat || held.has(' ')) continue;
      held.add(' ');
      if (last !== null && now - last < DEBOUNCE_MS) continue;
      last = now;
      count++;
    }
  }
  return count;
}

function advance(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

describe('Feature: monster-lab, Property 18: Lab_Engine key handling matches scan-core press contract', () => {
  /** Validates: Requirements 10.3 */
  it.each([false, true])('registers one press per accepted non-repeat Space keydown (task run active: %s)', (withRun) => {
    fc.assert(
      fc.property(fc.array(stepArb, { minLength: 1, maxLength: 25 }), (steps) => {
        cleanup();
        delete (window as unknown as { __neverTrapped?: unknown }).__neverTrapped;
        document.body.innerHTML = '';
        const { container } = render(<App />);
        if (withRun) {
          fireEvent.click(container.querySelector<HTMLElement>('.monster-card[data-scan-id="monsters/no-monster"]')!);
          fireEvent.click(screen.getByText('Release the ghost user'));
          expect(screen.getByText('The ghost user is trying the task')).toBeInTheDocument();
        }
        // Counts presses per engine, told apart by switch key (Lab: Space, Task: F24).
        // The Lab's own move onto "Release the ghost user" after a pick (focusRelease) is
        // not a switch press, so it is left out of the count.
        const realPress = ScanEngine.prototype.press;
        const appPressIdx = new Set<number>();
        const spy = vi.spyOn(ScanEngine.prototype, 'press').mockImplementation(function (this: ScanEngine) {
          if (new Error().stack?.includes('focusRelease')) appPressIdx.add(spy.mock.calls.length - 1);
          return realPress.call(this);
        });
        let otherKeysUntouched = true;
        for (const { gap, step } of steps) {
          advance(gap);
          if (step.kind === 'down') fireEvent.keyDown(document, { key: step.key, repeat: step.repeat });
          else if (step.kind === 'up') fireEvent.keyUp(document, { key: step.key });
          else if (step.kind === 'other') {
            const ok =
              step.type === 'keydown'
                ? fireEvent.keyDown(document, { key: step.key, repeat: step.repeat })
                : fireEvent.keyUp(document, { key: step.key });
            // While a task run is active its Task_Engine owns F24 and swallows it; nothing else is swallowed.
            const taskKey = withRun && step.key === 'F24';
            if (!ok && !taskKey) otherKeysUntouched = false;
          } else fireEvent.blur(window);
        }
        const keyOf = (self: unknown) => (self as ScanEngine).getConfig().switchKey;
        const got = spy.mock.contexts.filter((c, i) => keyOf(c) === ' ' && !appPressIdx.has(i)).length;
        const taskPresses = spy.mock.contexts.filter((c) => keyOf(c) === 'F24').length;
        const f24Downs = steps.filter(({ step }) => step.kind === 'other' && step.type === 'keydown' && step.key === 'F24').length;
        spy.mockRestore();
        cleanup();
        // Other keys never count and are never swallowed by the Lab_Engine.
        expect(otherKeysUntouched).toBe(true);
        expect(got).toBe(expectedPresses(steps));
        // Space never reaches the Task_Engine: it can only be pressed by F24 keydowns.
        expect(taskPresses).toBeLessThanOrEqual(withRun ? f24Downs : 0);
      }),
      // 100 runs; a run of 25 key steps with the App mounted is quick.
      { numRuns: 100 },
    );
  });
});
