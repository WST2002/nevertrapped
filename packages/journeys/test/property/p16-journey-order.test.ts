// Feature: journey-verifier, Property 16: Journey file ordering is lexicographic by file name
import fc from 'fast-check';
import { basename, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { orderJourneyFiles } from '../../src/loader/journeyLoader';
import { arbName } from '../helpers/arbitraries';

describe('Property 16: Journey file ordering is lexicographic by file name', () => {
  it('sorts by file name with plain string order and keeps every file', () => {
    fc.assert(
      fc.property(fc.uniqueArray(arbName, { maxLength: 10 }), (names) => {
        const paths = names.map((n) => join('/apps', 'a', 'journeys', `${n}.json`));
        const out = orderJourneyFiles(paths);
        expect([...out].sort()).toEqual([...paths].sort());
        for (let i = 1; i < out.length; i++) expect(basename(out[i - 1]!) <= basename(out[i]!)).toBe(true);
      }),
      { numRuns: 200 },
    );
  });
});