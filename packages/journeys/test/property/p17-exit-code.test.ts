// Feature: journey-verifier, Property 17: Exit code reflects overall pass/fail
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { exitCode } from '../../src/cli/formatReport';
import { arbReport } from '../helpers/reportArb';

describe('Property 17: Exit code reflects overall pass/fail', () => {
  it('is 1 iff any journey has a step that did not pass', () => {
    fc.assert(
      fc.property(arbReport, (report) => {
        const anyFailed = report.journeys.some((j) => j.steps.some((s) => s.status !== 'passed'));
        expect(exitCode(report)).toBe(anyFailed ? 1 : 0);
      }),
      { numRuns: 300 },
    );
  });
});