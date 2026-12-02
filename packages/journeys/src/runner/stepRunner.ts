import { expectationOf, isSelectStep, type ExpectKind, type ExpectStep, type SelectStep, type Step } from '../loader/journeySchema';
import { decideFailureReason, hasRouteHome, type DecisionInput } from './decideFailureReason';
import type { ScanDriver } from './driver';
import { matchesExpectation } from './expect';
import { PressBudgetExceededError, wouldExceed } from './press';
import { resolveTarget } from './resolveTarget';
import type { EngineView, FailureReason, TreeSnapshot } from './types';
import { EXPECT_TIMEOUT_MS, POLL_MS, STALL_FACTOR, waitForEvent } from './waitForEvent';

/** Facts seen at the moment a step failed. */
export interface FailureFacts {
  screenId?: string;
  lastHighlightedGroupId?: string;
  lastHighlightedItemId?: string;
}

export type StepResult =
  | { status: 'passed' }
  | {
      status: 'failed';
      reason?: FailureReason;
      target?: string;
      expected?: { kind: ExpectKind; value: string };
      facts?: FailureFacts;
      note?: string;
    }
  | { status: 'not-run' };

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

function factsOf(v: EngineView | null): FailureFacts {
  const f: FailureFacts = {};
  if (v?.tree) f.screenId = v.tree.screenId;
  if (v?.lastHighlightedGroupId !== undefined) f.lastHighlightedGroupId = v.lastHighlightedGroupId;
  if (v?.lastHighlightedItemId !== undefined) f.lastHighlightedItemId = v.lastHighlightedItemId;
  return f;
}

/** Groups the engine visits: those with a usable item other than Back. */
export function scannableGroupCount(tree: TreeSnapshot): number {
  return tree.groups.filter((g) => g.items.some((i) => i.kind !== 'back' && !i.hidden && !i.disabled)).length;
}

export interface SelectOptions {
  /** Screen id of the home screen the journey started on. */
  homeScreenId: string;
  /** No new scan event for this long, while scanning, means the scan stalled. Default 3 scan steps. */
  highlightTimeoutMs?: number;
  pollMs?: number;
}

/**
 * Selects one target with the switch only: wait for the target's group to be
 * highlighted and press, then wait for the target item and press, then wait
 * for the engine to report the activation. Resumes if paused, and leaves a
 * different group through its Back item.
 */
export async function runSelectStep(driver: ScanDriver, query: string, opts: SelectOptions): Promise<StepResult> {
  const pollMs = opts.pollMs ?? POLL_MS;
  let seenSeq = -2;
  let lastProgressAt = driver.now();
  const startedAt = driver.now();
  let view: EngineView | null = null;

  const fail = (reason: FailureReason): StepResult => ({ status: 'failed', reason, target: query, facts: factsOf(view) });

  for (;;) {
    view = await driver.read();
    if (!view || !view.tree) {
      return fail(decideFailureReason({ resolved: 'not-found', hasRouteHome: false, pressesUsed: driver.counter.used, pressBudget: driver.counter.budget, aboutToPress: false }));
    }
    const tree = view.tree;
    const speed = view.scanSpeedMs;
    const stallMs = opts.highlightTimeoutMs ?? STALL_FACTOR * speed;
    if (view.lastSeq !== seenSeq) {
      seenSeq = view.lastSeq;
      lastProgressAt = driver.now();
    }
    const decide = (resolved: DecisionInput['resolved'], state: DecisionInput['targetElementState'], aboutToPress: boolean) =>
      decideFailureReason({
        resolved,
        ...(state ? { targetElementState: state } : {}),
        hasRouteHome: hasRouteHome(tree, opts.homeScreenId),
        pressesUsed: driver.counter.used,
        pressBudget: driver.counter.budget,
        aboutToPress,
      });

    const resolved = resolveTarget(tree, query, () => false);
    if (resolved.kind !== 'in-tree') {
      const found = await driver.lookup(query);
      return fail(decide(found.exists ? 'outside-tree' : 'not-found', found.state, false));
    }
    const itemState = { hidden: resolved.item.hidden, disabled: resolved.item.disabled };
    const stuck = (): StepResult => fail(decide('in-tree', itemState, false));
    if (itemState.hidden || itemState.disabled) return stuck();

    // Which highlight are we waiting for, and is it there now?
    let wanted: string | null = null;
    let isFinal = false;
    if (view.state === 'Paused') {
      wanted = 'resume';
    } else if (view.state === 'ScanningGroups') {
      wanted = resolved.groupId;
    } else if (view.state === 'ScanningItems') {
      const inGroup = tree.groups.find((g) => g.items.some((i) => i.id === view!.focusId));
      if (inGroup && inGroup.id === resolved.groupId) {
        wanted = resolved.itemId;
        isFinal = true;
      } else if (inGroup) {
        wanted = inGroup.items.find((i) => i.kind === 'back')?.id ?? null;
      }
    }

    const onTarget = wanted === 'resume' || (wanted !== null && view.focusId === wanted);
    if (onTarget) {
      const gap = view.debounceMs + 40;
      const margin = Math.max(150, speed * 0.3);
      // With one scannable group the highlight cannot move at group level,
      // and scan-core logs no new highlight event, so any moment is safe.
      const stationary = view.state === 'ScanningGroups' && scannableGroupCount(tree) <= 1;
      const anyTime = wanted === 'resume' || stationary;
      const fresh = anyTime || (view.dwellAgeMs !== null && view.dwellAgeMs <= speed - margin);
      const sinceLast = driver.msSinceLastPress();
      if (fresh && sinceLast < gap) {
        const remaining = gap - sinceLast;
        if (anyTime || (view.dwellAgeMs ?? 0) + remaining <= speed - margin) {
          await driver.wait(remaining);
          continue;
        }
      } else if (fresh) {
        if (wouldExceed(driver.counter)) return fail(decide('in-tree', itemState, true));
        const before = view.lastSeq;
        try {
          await driver.press();
        } catch (err) {
          if (err instanceof PressBudgetExceededError) return fail(decide('in-tree', itemState, true));
          throw err;
        }
        lastProgressAt = driver.now();
        if (isFinal) {
          const activated = await waitForEvent(driver, 'activate', resolved.itemId, before, 1000);
          if (activated) return { status: 'passed' };
        }
        continue;
      }
    }

    const scanning = view.state === 'ScanningGroups' || view.state === 'ScanningItems';
    if (scanning && driver.now() - lastProgressAt > stallMs) return stuck();
    const itemCount = tree.groups.reduce((n, g) => n + g.items.length, 0);
    const limit = (tree.groups.length + itemCount + 4) * speed * 3 + 5000;
    if (driver.now() - startedAt > limit) return stuck();
    await driver.wait(pollMs);
  }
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