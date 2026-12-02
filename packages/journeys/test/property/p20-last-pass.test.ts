// Feature: journey-verifier, Property 20: Last-pass commit is written exactly when the run fully passed and covered every app
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { updateLastPass } from '../../src/report/reportWriter';
import { arbReport } from '../helpers/reportArb';
import { memoryReportFs } from '../helpers/memoryReportFs';

describe('Property 20: Last-pass commit is written exactly when the run fully passed and covered every app', () => {
  it('writes the commit iff all passed, all apps ran, and there is a commit; otherwise leaves it alone', () => {
    fc.assert(
      fc.property(arbReport, fc.boolean(), fc.option(fc.stringMatching(/^[0-9a-f]{40}$/), { nil: null }), (report, ranAllApps, commit) => {
        const rfs = memoryReportFs();
        rfs.files.set('.journeys/last-pass', 'old\n');
        const outcome = updateLastPass(rfs, '.journeys/last-pass', report, { ranAllApps, currentCommit: commit });
        const allPassed = report.journeys.length > 0 && report.journeys.every((j) => j.steps.every((s) => s.status === 'passed'));
        const shouldWrite = allPassed && ranAllApps && commit !== null;
        expect(outcome === 'written').toBe(shouldWrite);
        expect(rfs.files.get('.journeys/last-pass')).toBe(shouldWrite ? `${commit}\n` : 'old\n');
      }),
      { numRuns: 300 },
    );
  });
});