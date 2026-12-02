// Feature: journey-verifier, Property 10: Step execution stops at the first failure and marks the rest not-run
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { runSteps, type StepResult } from '../../src/runner/stepRunner';
import { arbStep } from '../helpers/arbitraries';

describe('Property 10: Step execution stops at the first failure and marks the rest not-run', () => {
  it('passes before, fails at, and skips after the first failing step', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(arbStep, { minLength: 1, maxLength: 8 }),
        fc.option(fc.nat(10), { nil: undefined }),
        fc.boolean(),
        async (steps, failAtRaw, throws) => {
          const failAt = failAtRaw === undefined || failAtRaw >= steps.length ? undefined : failAtRaw;
          const calls: number[] = [];
          const outcome = async (i: number): Promise<StepResult> => {
            calls.push(i);
            if (i === failAt) {
              if (throws) throw new Error('boom');
              return { status: 'failed', note: 'x' };
            }
            return { status: 'passed' };
          };
          const results = await runSteps(steps, {
            runSelectStep: (_s, i) => outcome(i),
            runExpectStep: (_s, i) => outcome(i),
          });
          expect(results).toHaveLength(steps.length);
          const end = failAt ?? steps.length - 1;
          expect(calls).toEqual(Array.from({ length: end + 1 }, (_, i) => i));
          results.forEach((r, i) => {
            if (failAt === undefined || i < failAt) expect(r.status).toBe('passed');
            else if (i === failAt) expect(r.status).toBe('failed');
            else expect(r.status).toBe('not-run');
          });
        },
      ),
      { numRuns: 200 },
    );
  });
});