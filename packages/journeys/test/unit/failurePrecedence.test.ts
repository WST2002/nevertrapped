import { describe, expect, it } from 'vitest';
import { decideFailureReason, FAILURE_PRECEDENCE, type DecisionInput } from '../../src/runner/decideFailureReason';
import type { FailureReason } from '../../src/runner/types';

describe('failure reason precedence table', () => {
  it('has the documented rows in order, ending with a catch-all', () => {
    expect(FAILURE_PRECEDENCE.map((r) => [r.rank, r.reason])).toEqual([
      [1, 'focus lost / no route back'],
      [2, 'not in any scan group'],
      [3, 'hidden or disabled'],
      [4, 'focus lost / no route back'],
      [5, 'press budget exceeded'],
      [6, 'focus lost / no route back'],
    ]);
    const last = FAILURE_PRECEDENCE.at(-1)!;
    expect(last.when({ resolved: 'in-tree', hasRouteHome: true, pressesUsed: 0, pressBudget: 9, aboutToPress: false })).toBe(true);
    for (const r of FAILURE_PRECEDENCE) expect(r.rule.length).toBeGreaterThan(10);
  });

  type Resolved = DecisionInput['resolved'];
  type ElState = 'absent' | 'usable' | 'hidden' | 'disabled' | 'hidden+disabled';
  type Budget = 'not pressing' | 'within budget' | 'over budget';

  const resolvedValues: Resolved[] = ['in-tree', 'outside-tree', 'not-found'];
  const elStates: ElState[] = ['absent', 'usable', 'hidden', 'disabled', 'hidden+disabled'];
  const budgets: Budget[] = ['not pressing', 'within budget', 'over budget'];

  function input(resolved: Resolved, el: ElState, route: boolean, budget: Budget): DecisionInput {
    const i: DecisionInput = {
      resolved,
      hasRouteHome: route,
      pressesUsed: budget === 'over budget' ? 5 : 2,
      pressBudget: 5,
      aboutToPress: budget !== 'not pressing',
    };
    if (el !== 'absent') i.targetElementState = { hidden: el.startsWith('hidden'), disabled: el.includes('disabled') };
    return i;
  }

  /** The table read by hand for one combination. */
  function expected(resolved: Resolved, el: ElState, route: boolean, budget: Budget): FailureReason {
    if (resolved !== 'in-tree') return route ? 'not in any scan group' : 'focus lost / no route back';
    if (el === 'hidden' || el === 'disabled' || el === 'hidden+disabled') return 'hidden or disabled';
    if (!route) return 'focus lost / no route back';
    if (budget === 'over budget') return 'press budget exceeded';
    return 'focus lost / no route back';
  }

  const combos = resolvedValues.flatMap((r) => elStates.flatMap((e) => [true, false].flatMap((route) => budgets.map((b) => [r, e, route, b] as const))));

  it('covers all 90 combinations', () => {
    expect(combos).toHaveLength(90);
  });

  it.each(combos)('resolved=%s, element=%s, routeHome=%s, %s', (r, e, route, b) => {
    expect(decideFailureReason(input(r, e, route, b))).toBe(expected(r, e, route, b));
  });

  // The conflicts named one by one, so each tie-break is visible.
  it.each<[string, DecisionInput, FailureReason]>([
    ['outside every group AND over budget', input('outside-tree', 'usable', true, 'over budget'), 'not in any scan group'],
    ['outside every group AND hidden', input('outside-tree', 'hidden', true, 'not pressing'), 'not in any scan group'],
    ['not found on a trapped screen', input('not-found', 'absent', false, 'not pressing'), 'focus lost / no route back'],
    ['outside every group on a trapped screen AND over budget', input('outside-tree', 'usable', false, 'over budget'), 'focus lost / no route back'],
    ['hidden AND trapped screen', input('in-tree', 'hidden', false, 'not pressing'), 'hidden or disabled'],
    ['disabled AND over budget', input('in-tree', 'disabled', true, 'over budget'), 'hidden or disabled'],
    ['trapped screen AND over budget', input('in-tree', 'usable', false, 'over budget'), 'focus lost / no route back'],
    ['usable target, over budget', input('in-tree', 'usable', true, 'over budget'), 'press budget exceeded'],
    ['usable target, highlight stalled', input('in-tree', 'usable', true, 'not pressing'), 'focus lost / no route back'],
  ])('%s', (_name, i, reason) => {
    expect(decideFailureReason(i)).toBe(reason);
  });
});