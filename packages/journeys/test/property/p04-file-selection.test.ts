// Feature: journey-verifier, Property 4: File selection follows the glob exactly
import fc from 'fast-check';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { journeyFilesOf, listAppsWithJourneys, loadJourneys } from '../../src/loader/journeyLoader';
import { arbName } from '../helpers/arbitraries';
import { memoryFs } from '../helpers/memoryFs';

const arbFile = fc.tuple(arbName, fc.constantFrom('.json', '.txt', '.json.bak', '')).map(([n, e]) => n + e);
const arbApp = fc.record({
  name: arbName,
  hasJourneys: fc.boolean(),
  files: fc.uniqueArray(arbFile, { maxLength: 5 }),
  nestedJson: fc.boolean(),
  sideJson: fc.boolean(),
});

describe('Property 4: File selection follows the glob exactly', () => {
  it('reads exactly the .json files directly inside each selected app journeys folder', () => {
    fc.assert(
      fc.property(fc.uniqueArray(arbApp, { selector: (a) => a.name, maxLength: 5 }), (apps) => {
        const root = join('/repo', 'apps');
        const files: Record<string, string> = {};
        const dirs: string[] = [root];
        const expected = new Map<string, string[]>();
        for (const a of apps) {
          dirs.push(join(root, a.name));
          if (a.sideJson) files[join(root, a.name, 'other.json')] = '{}';
          if (!a.hasJourneys) continue;
          const jdir = join(root, a.name, 'journeys');
          dirs.push(jdir);
          if (a.nestedJson) files[join(jdir, 'nested', 'deep.json')] = '{}';
          const exp: string[] = [];
          for (const f of a.files) {
            files[join(jdir, f)] = JSON.stringify({ name: 'n', app: a.name, maxPresses: 3, steps: [{ select: 'x' }] });
            if (f.endsWith('.json')) exp.push(join(jdir, f));
          }
          expected.set(a.name, exp);
        }
        const fs = memoryFs(files, dirs);
        const withJourneys = listAppsWithJourneys(fs, root);
        expect(withJourneys).toEqual([...expected.keys()].sort());
        for (const [app, exp] of expected) {
          expect(new Set(journeyFilesOf(fs, root, app))).toEqual(new Set(exp));
        }
        const r = loadJourneys(fs, root, withJourneys);
        const read = new Set(r.loaded.map((l) => l.filePath));
        expect(read).toEqual(new Set([...expected.values()].flat()));
        expect(new Set(r.emptyApps)).toEqual(new Set([...expected].filter(([, f]) => f.length === 0).map(([a]) => a)));
      }),
      { numRuns: 200 },
    );
  });
});