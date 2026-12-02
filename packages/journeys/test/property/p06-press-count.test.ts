// Feature: journey-verifier, Property 6: Every dispatched press increases Presses_Used by exactly one
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { press, PressBudgetExceededError } from '../../src/runner/press';
import { recordingPage } from '../helpers/fakePage';

describe('Property 6: Every dispatched press increases Presses_Used by exactly one', () => {
  it('adds one per press within budget; over budget it throws before sending anything', async () => {
    await fc.assert(
      fc.asyncProperty(fc.nat(20), fc.nat(20), fc.nat(25), async (start, extra, attempts) => {
        const budget = start + extra;
        const { page, clock, calls } = recordingPage();
        const counter = { used: start, budget };
        for (let i = 0; i < attempts; i++) {
          const before = counter.used;
          const callsBefore = calls.length;
          if (before + 1 > budget) {
            await expect(press(page, 'Space', counter, clock)).rejects.toBeInstanceOf(PressBudgetExceededError);
            expect(counter.used).toBe(before);
            expect(calls.length).toBe(callsBefore);
          } else {
            await press(page, 'Space', counter, clock);
            expect(counter.used).toBe(before + 1);
          }
        }
        expect(counter.used).toBe(Math.min(start + attempts, budget));
        expect(calls.filter((c) => c.kind === 'down').length).toBe(counter.used - start);
      }),
      { numRuns: 100 },
    );
  });
});