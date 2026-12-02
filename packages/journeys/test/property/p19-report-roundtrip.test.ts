// Feature: journey-verifier, Property 19: Report round-trips every run's facts and fully replaces the prior report
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { writeReport } from '../../src/report/reportWriter';
import { arbReport } from '../helpers/reportArb';
import { memoryReportFs } from '../helpers/memoryReportFs';

describe("Property 19: Report round-trips every run's facts and fully replaces the prior report", () => {
  it('reading after two writes gives exactly the second report', () => {
    fc.assert(
      fc.property(arbReport, arbReport, (first, second) => {
        const rfs = memoryReportFs();
        writeReport(rfs, '.journeys/report.json', first);
        writeReport(rfs, '.journeys/report.json', second);
        expect(JSON.parse(rfs.files.get('.journeys/report.json')!)).toEqual(JSON.parse(JSON.stringify(second)));
        expect(rfs.files.size).toBe(1);
      }),
      { numRuns: 200 },
    );
  });
});