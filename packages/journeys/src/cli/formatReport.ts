import { renderAutopsyText } from '../autopsy/renderText';
import type { Step } from '../loader/journeySchema';
import { journeyPassed, type JourneyRunResult, type RunReport, type StepStatus } from '../report/types';

export const STEP_MARKS: Readonly<Record<StepStatus, string>> = {
  passed: '[pass]   ',
  failed: '[FAIL]   ',
  'not-run': '[not run]',
};

export function describeStep(step: Step): string {
  if ('select' in step) return `select ${JSON.stringify(step.select)}`;
  const [kind, value] = Object.entries(step.expect)[0]!;
  return `expect ${kind} ${JSON.stringify(value)}`;
}

/** One journey: a pass or fail line, one marked line per step, and the autopsy on failure. */
export function formatJourneyResult(r: JourneyRunResult): string {
  const ok = journeyPassed(r);
  const lines = [`${ok ? 'PASS' : 'FAIL'}  ${r.name} (${r.app}): ${r.pressesUsed} of ${r.maxPresses} presses used`];
  for (const s of r.steps) {
    const why = s.reason ? ` (${s.reason})` : '';
    lines.push(`  ${STEP_MARKS[s.status]} ${s.index + 1}. ${describeStep(s.step)}${why}`);
  }
  if (!ok && r.autopsy) lines.push('', renderAutopsyText(r.autopsy));
  return lines.join('\n');
}

export function formatSummary(report: RunReport): string {
  const passed = report.journeys.filter(journeyPassed).length;
  return `${passed} of ${report.journeys.length} journeys passed.`;
}

export function exitCode(report: RunReport): 0 | 1 {
  return report.journeys.every(journeyPassed) ? 0 : 1;
}