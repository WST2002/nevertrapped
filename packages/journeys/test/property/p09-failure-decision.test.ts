// Feature: monster-lab, Property 9: Failure reason always comes from the Shared_Core decision table
// Validates: Requirements 4.4
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { PressBudgetExceededError } from '../../src/runner/press';
import type { EngineView, SnapItem, TreeSnapshot } from '../../src/runner/types';
import { decideFailureReason, hasRouteHome, runSelectStep } from '../../src/shared';
import type { SelectDriver } from '../../src/shared/driverContract';

const HOME = 'home';
const QUERY = 'Target';

interface Scenario {
  view: EngineView | null;
  onHomeScreen: boolean;
  dialogOpen: boolean;
  homeItem: 'none' | 'usable' | 'hidden';
  target: 'absent' | 'usable' | 'hidden' | 'disabled';
  lookup: { exists: boolean; state?: { hidden: boolean; disabled: boolean } };
  paused: boolean;
  used: number;
  budget: number;
}

const arbScenario: fc.Arbitrary<Scenario> = fc
  .record({
    nullView: fc.boolean(),
    onHomeScreen: fc.boolean(),
    dialogOpen: fc.boolean(),
    homeItem: fc.constantFrom<Scenario['homeItem']>('none', 'usable', 'hidden'),
    target: fc.constantFrom<Scenario['target']>('absent', 'usable', 'hidden', 'disabled'),
    lookupExists: fc.boolean(),
    lookupState: fc.record({ hidden: fc.boolean(), disabled: fc.boolean() }),
    paused: fc.boolean(),
    budget: fc.integer({ min: 0, max: 20 }),
    usedOffset: fc.nat(20),
  })
  .map((r) => {
    const budget = r.budget;
    const used = Math.min(budget, r.usedOffset);
    return {
      view: r.nullView ? null : ({} as EngineView),
      onHomeScreen: r.onHomeScreen,
      dialogOpen: r.dialogOpen,
      homeItem: r.homeItem,
      target: r.target,
      lookup: r.lookupExists ? { exists: true, state: r.lookupState } : { exists: false },
      paused: r.paused,
      used,
      budget,
    };
  });

function buildTree(s: Scenario): TreeSnapshot {
  const items: SnapItem[] = [];
  if (s.homeItem !== 'none') {
    items.push({ id: 'g1/home', kind: 'home', label: 'Home', hidden: s.homeItem === 'hidden', disabled: false });
  }
  const groups: TreeSnapshot['groups'] = [{ id: 'g1', items }];
  if (s.target !== 'absent') {
    groups.push({
      id: 'g2',
      items: [
        {
          id: 'g2/target',
          kind: 'action',
          label: QUERY,
          hidden: s.target === 'hidden',
          disabled: s.target === 'disabled',
        },
      ],
    });
  }
  return { screenId: s.onHomeScreen ? HOME : 'other', isHome: s.onHomeScreen, isDialogOpen: s.dialogOpen, groups };
}

function makeDriver(s: Scenario, view: EngineView | null) {
  let clock = 0;
  const counter = { used: s.used, budget: s.budget };
  const driver: SelectDriver = {
    read: async () => view,
    eventsSince: async () => [],
    lookup: async () => s.lookup,
    pageState: async () => ({}) as never,
    press: async () => {
      throw new PressBudgetExceededError(counter.used, counter.budget);
    },
    counter,
    msSinceLastPress: () => 1_000_000,
    now: () => clock,
    wait: async (ms) => {
      clock += ms;
    },
  };
  return { driver, counter };
}

describe('Property 9: Failure reason always comes from the Shared_Core decision table', () => {
  it('Feature: monster-lab, Property 9: a failed select step reports decideFailureReason of the facts it observed', async () => {
    await fc.assert(
      fc.asyncProperty(arbScenario, async (s) => {
        const tree = buildTree(s);
        const view: EngineView | null = s.view
          ? {
              tree,
              state: s.paused ? 'Paused' : 'ScanningGroups',
              focusId: null,
              lastSeq: 0,
              dwellAgeMs: 0,
              scanSpeedMs: 1000,
              debounceMs: 0,
            }
          : null;
        const { driver, counter } = makeDriver(s, view);
        const result = await runSelectStep(driver, QUERY, { homeScreenId: HOME });

        // The facts, stated from the scenario and not from the step's internals.
        const routeHome = view ? hasRouteHome(tree, HOME) : false;
        const targetState =
          s.target === 'absent' ? undefined : { hidden: s.target === 'hidden', disabled: s.target === 'disabled' };
        let expected;
        if (!view) {
          expected = decideFailureReason({
            resolved: 'not-found',
            hasRouteHome: false,
            pressesUsed: counter.used,
            pressBudget: counter.budget,
            aboutToPress: false,
          });
        } else if (s.target === 'absent') {
          expected = decideFailureReason({
            resolved: s.lookup.exists ? 'outside-tree' : 'not-found',
            ...(s.lookup.state ? { targetElementState: s.lookup.state } : {}),
            hasRouteHome: routeHome,
            pressesUsed: counter.used,
            pressBudget: counter.budget,
            aboutToPress: false,
          });
        } else {
          // Paused with a usable target: the step tries to press, and the press is refused.
          const aboutToPress = s.paused && s.target === 'usable';
          expected = decideFailureReason({
            resolved: 'in-tree',
            targetElementState: targetState!,
            hasRouteHome: routeHome,
            pressesUsed: counter.used,
            pressBudget: counter.budget,
            aboutToPress,
          });
        }

        expect(result.status).toBe('failed');
        if (result.status === 'failed') expect(result.reason).toBe(expected);
      }),
      { numRuns: 200 },
    );
  });
});
