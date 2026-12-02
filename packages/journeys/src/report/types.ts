import type { Autopsy } from '../autopsy/autopsyBuilder';
import type { Step } from '../loader/journeySchema';
import type { FailureReason } from '../runner/types';

export type StepStatus = 'passed' | 'failed' | 'not-run';

export interface StepRecord {
  index: number;
  step: Step;
  status: StepStatus;
  reason?: FailureReason;
}

export interface JourneyRunResult {
  name: string;
  app: string;
  file?: string;
  maxPresses: number;
  pressesUsed: number;
  passed: boolean;
  steps: StepRecord[];
  autopsy?: Autopsy;
}

export interface RunReport {
  startedAt: string;
  endedAt: string;
  apps: string[];
  journeys: JourneyRunResult[];
}

export function journeyPassed(j: Pick<JourneyRunResult, 'steps'>): boolean {
  return j.steps.length > 0 && j.steps.every((s) => s.status === 'passed');
}