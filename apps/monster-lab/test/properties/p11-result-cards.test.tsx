import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import fc from 'fast-check';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { buildAutopsy } from '@nevertrapped/journeys/shared-core';

type Result = import('../../src/ghost/ghostUser').GhostRunResult;
let nextResult: Result;
vi.mock('../../src/ghost/ghostUser', async (orig) => {
  const real = await orig<typeof import('../../src/ghost/ghostUser')>();
  return { ...real, runGhost: () => Promise.resolve(nextResult) };
});

import { App } from '../../src/App';
import { MONSTERS } from '../../src/monsters';

const REASONS = [
  'not in any scan group',
  'hidden or disabled',
  'focus lost / no route back',
  'press budget exceeded',
] as const;

const realRect = HTMLElement.prototype.getBoundingClientRect;
beforeAll(() => {
  HTMLElement.prototype.getBoundingClientRect = () =>
    ({ width: 100, height: 64, top: 0, left: 0, right: 100, bottom: 64, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
});
afterAll(() => {
  HTMLElement.prototype.getBoundingClientRect = realRect;
});

const resultArb: fc.Arbitrary<Result> = fc.oneof(
  fc.record({ used: fc.integer({ min: 0, max: 12 }) }).map(
    ({ used }): Result => ({ outcome: 'escaped', pressesUsed: used, pressBudget: 12 }),
  ),
  fc.record({ reason: fc.constantFrom(...REASONS), used: fc.integer({ min: 0, max: 12 }) }).map(
    ({ reason, used }): Result => ({
      outcome: 'trapped',
      pressesUsed: used,
      pressBudget: 12,
      autopsy: buildAutopsy({
        journeyName: 'Say I am thirsty',
        app: 'monster-lab',
        stepIndex: 0,
        step: { select: 'I am thirsty' },
        selectFailure: { target: 'I am thirsty', reason, pressesUsed: used, pressBudget: 12 },
      }),
    }),
  ),
);

describe('Feature: monster-lab, Property 11: USER_TRAPPED_Card appears for every failing outcome', () => {
  /** Validates: Requirements 6.1, 8.1 */
  it('trapped shows only USER TRAPPED, escaped shows only ESCAPED', async () => {
    const ids = MONSTERS.map((m) => m.id);
    await fc.assert(
      fc.asyncProperty(fc.constantFrom(...ids), resultArb, async (id, result) => {
        cleanup();
        delete (window as unknown as { __neverTrapped?: unknown }).__neverTrapped;
        document.body.innerHTML = '';
        nextResult = result;
        const { container } = render(<App />);
        fireEvent.click(container.querySelector<HTMLElement>(`.monster-card[data-scan-id="monsters/${id}"]`)!);
        fireEvent.click(screen.getByText('Release the ghost user'));

        const [shown, hidden] =
          result.outcome === 'trapped' ? (['trap-report-card', 'escaped-card'] as const) : (['escaped-card', 'trap-report-card'] as const);
        await waitFor(() => expect(screen.getAllByTestId(shown)).toHaveLength(1));
        expect(screen.queryAllByTestId(hidden)).toHaveLength(0);
        const heading = result.outcome === 'trapped' ? 'USER TRAPPED' : 'ESCAPED';
        expect(screen.getByTestId(shown).querySelector('h2')!.textContent).toContain(heading);
        cleanup();
      }),
      { numRuns: 100 },
    );
  }, 120_000);
});
