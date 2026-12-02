// Feature: journey-verifier, Property 15: App selection is exactly "has a journeys folder", optionally filtered by name
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { join } from 'node:path';
import { listAppsWithJourneys } from '../../src/loader/journeyLoader';
import { selectApps } from '../../src/cli/selectApps';
import { arbName } from '../helpers/arbitraries';
import { memoryFs } from '../helpers/memoryFs';

describe('Property 15: App selection is exactly "has a journeys folder", optionally filtered by name', () => {
  it('selects all known apps, one requested app, or reports the unknown name with the known list', () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(fc.record({ name: arbName, has: fc.boolean() }), { selector: (a) => a.name, maxLength: 6 }),
        fc.option(arbName, { nil: undefined }),
        (apps, requested) => {
          const root = join('/r', 'apps');
          const dirs = [root, ...apps.map((a) => join(root, a.name)), ...apps.filter((a) => a.has).map((a) => join(root, a.name, 'journeys'))];
          const known = listAppsWithJourneys(memoryFs({}, dirs), root);
          const expectedKnown = apps.filter((a) => a.has).map((a) => a.name).sort();
          expect(known).toEqual(expectedKnown);
          const sel = selectApps(known, requested);
          if (requested === undefined) expect(sel).toEqual({ apps: expectedKnown });
          else if (expectedKnown.includes(requested)) expect(sel).toEqual({ apps: [requested] });
          else expect(sel).toEqual({ error: 'unknown-app', requested, known: expectedKnown });
        },
      ),
      { numRuns: 200 },
    );
  });
});