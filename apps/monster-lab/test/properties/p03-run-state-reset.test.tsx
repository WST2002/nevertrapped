import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import fc from 'fast-check';
import { App } from '../../src/App';
import { MONSTERS } from '../../src/monsters';
import type { MonsterDef } from '../../src/monsters';

// The property is about App state, not the ghost, so the ghost run is a controllable stub.
// Its mode decides how the next run ends: 'trapped', 'escaped' or 'hang' (still in progress).
const ghost = vi.hoisted(() => ({ mode: 'hang' as 'trapped' | 'escaped' | 'hang' }));
vi.mock('../../src/ghost/ghostUser', async (orig) => {
  const real = await orig<typeof import('../../src/ghost/ghostUser')>();
  return {
    ...real,
    runGhost: async (_e: unknown, _id: string, _b: unknown, onPress?: (n: number) => void) => {
      onPress?.(5);
      if (ghost.mode === 'hang') return new Promise(() => {});
      if (ghost.mode === 'escaped') return { outcome: 'escaped', pressesUsed: 5, pressBudget: 12 };
      return {
        outcome: 'trapped',
        pressesUsed: 5,
        pressBudget: 12,
        autopsy: { journeyName: 'j', app: 'monster-lab', stepIndex: 0, step: { select: 'x' }, failureReason: 'not in any scan group' },
      };
    },
  };
});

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

type Prior = 'none' | 'running' | 'trapped' | 'escaped';

function kindOf(m: MonsterDef) {
  return m.id === 'no-monster' ? 'control' : 'broken';
}

async function flush() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(50);
  });
}

describe('Feature: monster-lab, Property 3: Choosing a new card resets run state', () => {
  it('**Validates: Requirements 1.6, 2.5, 7.8** a new card clears the result card, zeroes the counter and shows its start Variant', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.constantFrom<Prior>('none', 'running', 'trapped', 'escaped'),
        fc.constantFrom(...MONSTERS),
        fc.constantFrom(...MONSTERS),
        async (prior, first, next) => {
          cleanup();
          document.body.innerHTML = '';
          delete window.__neverTrapped;
          const { container } = render(<App />);
          const card = (m: MonsterDef) =>
            container.querySelector<HTMLElement>(`.monster-card[aria-label="${m.title}"]`)!;
          const clickText = (t: string) => {
            const el = Array.from(container.querySelectorAll<HTMLElement>('[data-scan-id]')).find((e) =>
              e.textContent?.includes(t),
            );
            expect(el).toBeDefined();
            act(() => {
              fireEvent.click(el!);
            });
          };

          if (prior !== 'none') {
            ghost.mode = prior === 'running' ? 'hang' : prior;
            act(() => {
              fireEvent.click(card(first));
            });
            clickText('Release the ghost user');
            await flush();
            if (prior === 'trapped') expect(container.querySelector('[data-testid="trap-report-card"]')).not.toBeNull();
            if (prior === 'escaped') expect(container.querySelector('[data-testid="escaped-card"]')).not.toBeNull();
            expect(container.querySelector('[data-testid="press-counter"]')!.textContent).toBe('Presses: 5 of 12');
          }

          act(() => {
            fireEvent.click(card(next));
          });
          await flush();

          expect(container.querySelector('[data-testid="trap-report-card"]')).toBeNull();
          expect(container.querySelector('[data-testid="escaped-card"]')).toBeNull();
          expect(container.querySelector('[data-testid="press-counter"]')!.textContent).toBe('Presses: 0 of 12');
          const shown = container.querySelector('[data-testid="task-copy"]')!;
          expect(shown.firstElementChild!.outerHTML).toBe(next.buildVariant(kindOf(next)).container.outerHTML);
        },
      ),
      { numRuns: 100 },
    );
  }, 120_000);
});
