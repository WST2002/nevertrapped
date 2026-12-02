import fc from 'fast-check';
import { buildAutopsy } from '../../src/autopsy/autopsyBuilder';
import type { JourneyRunResult, RunReport, StepRecord } from '../../src/report/types';
import { FAILURE_REASONS } from '../../src/runner/types';
import { arbNonEmpty, arbStep } from './arbitraries';

/** A journey result with a consistent step vector: passes, then at most one failure, then not-run. */
export const arbJourneyResult: fc.Arbitrary<JourneyRunResult> = fc
  .record({
    name: arbNonEmpty,
    app: arbNonEmpty,
    steps: fc.array(arbStep, { minLength: 1, maxLength: 6 }),
    failAt: fc.option(fc.nat(6), { nil: undefined }),
    reason: fc.option(fc.constantFrom(...FAILURE_REASONS), { nil: undefined }),
    maxPresses: fc.integer({ min: 1, max: 40 }),
    pressesUsed: fc.nat(40),
  })
  .map((r) => {
    const failAt = r.failAt !== undefined && r.failAt < r.steps.length ? r.failAt : undefined;
    const steps: StepRecord[] = r.steps.map((step, index) => {
      if (failAt === undefined || index < failAt) return { index, step, status: 'passed' };
      if (index === failAt) return r.reason ? { index, step, status: 'failed', reason: r.reason } : { index, step, status: 'failed' };
      return { index, step, status: 'not-run' };
    });
    const res: JourneyRunResult = {
      name: r.name,
      app: r.app,
      maxPresses: r.maxPresses,
      pressesUsed: r.pressesUsed,
      passed: failAt === undefined,
      steps,
    };
    if (failAt !== undefined) {
      res.autopsy = buildAutopsy({
        journeyName: r.name,
        app: r.app,
        stepIndex: failAt,
        step: r.steps[failAt]!,
        ...(r.reason ? { selectFailure: { target: 'x', reason: r.reason, pressesUsed: r.pressesUsed, pressBudget: r.maxPresses } } : {}),
      });
    }
    return res;
  });

export const arbReport: fc.Arbitrary<RunReport> = fc.record({
  startedAt: fc.date({ min: new Date(2020, 0, 1), max: new Date(2030, 0, 1) }).map((d) => d.toISOString()),
  endedAt: fc.date({ min: new Date(2020, 0, 1), max: new Date(2030, 0, 1) }).map((d) => d.toISOString()),
  apps: fc.array(arbNonEmpty, { maxLength: 3 }),
  journeys: fc.array(arbJourneyResult, { maxLength: 5 }),
});