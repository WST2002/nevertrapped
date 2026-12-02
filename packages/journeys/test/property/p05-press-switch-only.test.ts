// Feature: journey-verifier, Property 5: Press dispatch only ever sends the switch key, never a click
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { press, PRESS_HOLD_MS } from '../../src/runner/press';
import { recordingPage } from '../helpers/fakePage';

describe('Property 5: Press dispatch only ever sends the switch key, never a click', () => {
  it('N presses give exactly N keydown/hold/keyup triples of the switch key and nothing else', async () => {
    await fc.assert(
      fc.asyncProperty(fc.nat(15), fc.constantFrom('Space', 'Enter', 'F2'), async (n, key) => {
        const { page, clock, calls } = recordingPage();
        const counter = { used: 0, budget: n };
        for (let i = 0; i < n; i++) await press(page, key, counter, clock);
        const expected = Array.from({ length: n }, () => [
          { kind: 'down', arg: key },
          { kind: 'wait', arg: PRESS_HOLD_MS },
          { kind: 'up', arg: key },
        ]).flat();
        expect(calls).toEqual(expected);
      }),
      { numRuns: 100 },
    );
  });
});