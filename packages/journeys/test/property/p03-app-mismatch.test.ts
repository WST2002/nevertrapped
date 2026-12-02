// Feature: journey-verifier, Property 3: App-name mismatch is always flagged
import fc from 'fast-check';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { appMismatch, loadJourneys } from '../../src/loader/journeyLoader';
import { arbJourney, arbName } from '../helpers/arbitraries';
import { memoryFs } from '../helpers/memoryFs';

describe('Property 3: App-name mismatch is always flagged', () => {
  it('flags a mismatch iff the folder name and the app field differ', () => {
    fc.assert(
      fc.property(arbName, arbJourney, fc.boolean(), (folder, journey, same) => {
        const j = { ...journey, app: same ? folder : journey.app };
        expect(appMismatch(folder, j.app)).toBe(folder !== j.app);
        const root = join('/r', 'apps');
        const fs = memoryFs({ [join(root, folder, 'journeys', 'a.json')]: JSON.stringify(j) });
        const r = loadJourneys(fs, root, [folder]);
        if (folder === j.app) {
          expect(r.errors).toEqual([]);
          expect(r.loaded).toHaveLength(1);
        } else {
          expect(r.loaded).toEqual([]);
          expect(r.errors).toHaveLength(1);
          expect(r.errors[0]!.field).toBe('app');
        }
      }),
      { numRuns: 200 },
    );
  });
});