import { expectationOf, isSelectStep, type ExpectStep, type SelectStep, type Step } from '../loader/journeySchema';
import type { ScanDriver } from './driver';
import { matchesExpectation } from './expect';
import { factsOf, runSelectStep, scannableGroupCount, type FailureFacts, type SelectOptions, type StepResult } from '../shared/selectLogic';
import { EXPECT_TIMEOUT_MS, POLL_MS } from './waitForEvent';

export { runSelectStep, scannableGroupCount };
export type { FailureFacts, SelectOptions, StepResult };
export interface StepRunnerDeps {
  runSelectStep(step: SelectStep, index: number): Promise<StepResult>;
  runExpectStep(step: ExpectStep, index: number): Promise<StepResult>;
}

/** Runs steps in order and stops at the first failure; later steps are not run. */
export async function runSteps(steps: readonly Step[], deps: StepRunnerDeps): Promise<StepResult[]> {
  const results: StepResult[] = [];
  let failed = false;
  for (let i = 0; i < steps.length; i++) {
    if (failed) {
      results.push({ status: 'not-run' });
      continue;
    }
    const step = steps[i]!;
    let r: StepResult;
    try {
      r = isSelectStep(step) ? await deps.runSelectStep(step, i) : await deps.runExpectStep(step, i);
    } catch (err) {
      r = { status: 'failed', note: `The step stopped with an error: ${err instanceof Error ? err.message : String(err)}` };
    }
    results.push(r);
    if (r.status !== 'passed') failed = true;
  }
  return results;
}

/** Passes when the page shows the value within the time limit. */
export async function runExpectStep(
  driver: ScanDriver,
  step: ExpectStep,
  timeoutMs = EXPECT_TIMEOUT_MS,
  pollMs = POLL_MS,
): Promise<StepResult> {
  const expected = expectationOf(step);
  const end = driver.now() + timeoutMs;
  for (;;) {
    const state = await driver.pageState();
    if (matchesExpectation(state, expected)) return { status: 'passed' };
    if (driver.now() >= end) {
      const view = await driver.read();
      return { status: 'failed', expected, facts: factsOf(view) };
    }
    await driver.wait(pollMs);
  }
}
