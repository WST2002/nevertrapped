import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import fc from 'fast-check';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { buildAutopsy } from '@nevertrapped/journeys/shared-core';

// runGhost resolves with whatever result the current property run generated.
let nextResult: unknown;
vi.mock('../../src/ghost/ghostUser', async (orig) => {
  const real = await orig<typeof import('../../src/ghost/ghostUser')>();
  return { ...real, runGhost: () => Promise.resolve(nextResult) };
});

import { App } from '../../src/App';
import { MONSTERS } from '../../src/monsters';

const realRect = HTMLElement.prototype.getBoundingClientRect;
beforeAll(() => {
  HTMLElement.prototype.getBoundingClientRect = () =>
    ({ width: 100, height: 64, top: 0, left: 0, right: 100, bottom: 64, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
});
afterAll(() => {
  HTMLElement.prototype.getBoundingClientRect = realRect;
});

const trapped = (n: number) => ({
  outcome: 'trapped' as const,
  pressesUsed: n,
  pressBudget: 12,
  autopsy: buildAutopsy({
    journeyName: 'Say I am thirsty',
    app: 'monster-lab',
    stepIndex: 1,
    step: { select: 'Speak' },
    screenId: 'home',
    selectFailure: { target: 'Speak', reason: 'hidden or disabled', pressesUsed: n, pressBudget: 12 },
  }),
});
const escaped = (n: number) => ({ outcome: 'escaped' as const, pressesUsed: n, pressBudget: 12 });

describe('Feature: monster-lab, Property 13: Displayed press numbers always match engine counters', () => {
  /** Validates: Requirements 6.5, 8.2 */
  it('cards and Press_Counter show the run pressesUsed and a budget of 12', async () => {
    const ids = MONSTERS.map((m) => m.id);
    await fc.assert(
      fc.asyncProperty(
        fc.constantFrom(...ids),
        fc.boolean(),
        fc.integer({ min: 0, max: 12 }),
        async (id, isTrapped, n) => {
          cleanup();
          delete (window as unknown as { __neverTrapped?: unknown }).__neverTrapped;
          document.body.innerHTML = '';
          nextResult = isTrapped ? trapped(n) : escaped(n);
          const { container } = render(<App />);
          fireEvent.click(container.querySelector<HTMLElement>(`.monster-card[data-scan-id="monsters/${id}"]`)!);
          fireEvent.click(screen.getByText('Release the ghost user'));

          if (isTrapped) {
            await waitFor(() => expect(screen.getByTestId('trap-report-card')).toBeTruthy());
            const card = screen.getByTestId('trap-report-card');
            expect(card.querySelector('[data-field="pressesUsed"] dd')!.textContent).toBe(String(n));
            expect(card.querySelector('[data-field="pressBudget"] dd')!.textContent).toBe('12');
          } else {
            await waitFor(() => expect(screen.getByTestId('escaped-card')).toBeTruthy());
            expect(screen.getByTestId('escaped-card').textContent).toContain(`Presses used: ${n} of 12`);
          }
          expect(screen.getByTestId('press-counter').textContent).toContain(`Presses: ${n} of 12`);
          cleanup();
        },
      ),
      { numRuns: 100 },
    );
  });
});
