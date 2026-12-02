// Feature: journey-verifier, Property 9: Expectation matching is exact per kind
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { ExpectKind } from '../../src/loader/journeySchema';
import { matchesExpectation, type PageState } from '../../src/runner/expect';

const arbWord = fc.stringMatching(/^[a-z]{1,5}$/);
const arbState: fc.Arbitrary<PageState> = fc.record({
  visibleText: fc.array(fc.array(arbWord, { maxLength: 4 }).map((w) => w.join(' ')), { maxLength: 4 }),
  visibleTestIds: fc.uniqueArray(arbWord, { maxLength: 4 }).map((ids) => Object.fromEntries(ids.map((i) => [i, true as const]))),
  lastSpoken: fc.option(arbWord, { nil: null }),
});

describe('Property 9: Expectation matching is exact per kind', () => {
  it('matches iff the value appears in the source for its kind', () => {
    fc.assert(
      fc.property(arbState, fc.constantFrom<ExpectKind[]>('text', 'testId', 'spoken'), fc.oneof(arbWord, fc.constant('toString')), (state, kind, value) => {
        const expected =
          kind === 'text'
            ? state.visibleText.some((t) => t.includes(value))
            : kind === 'testId'
              ? Object.keys(state.visibleTestIds).includes(value)
              : state.lastSpoken === value;
        expect(matchesExpectation(state, { kind, value })).toBe(expected);
      }),
      { numRuns: 300 },
    );
  });

  it('never matches spoken when nothing was spoken', () => {
    expect(matchesExpectation({ visibleText: ['Hello'], visibleTestIds: {}, lastSpoken: null }, { kind: 'spoken', value: 'Hello' })).toBe(false);
  });
});