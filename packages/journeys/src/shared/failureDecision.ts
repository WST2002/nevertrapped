import type { ResolvedTarget } from '../runner/resolveTarget';
import type { ElementState, FailureReason, TreeSnapshot } from '../runner/types';

export interface DecisionInput {
  resolved: ResolvedTarget['kind'];
  /** DOM state of the target element. Absent when no element was found. */
  targetElementState?: ElementState;
  hasRouteHome: boolean;
  pressesUsed: number;
  pressBudget: number;
  aboutToPress: boolean;
}

export interface PrecedenceRow {
  rank: number;
  reason: FailureReason;
  rule: string;
  when(input: DecisionInput): boolean;
}

const notInTree = (i: DecisionInput) => i.resolved !== 'in-tree';
const unusable = (i: DecisionInput) => !!i.targetElementState && (i.targetElementState.hidden || i.targetElementState.disabled);
const overBudget = (i: DecisionInput) => i.aboutToPress && i.pressesUsed + 1 > i.pressBudget;

/**
 * The precedence table. The first row whose condition holds gives the reason.
 * Faults in the screen come before the press budget, because fixing the
 * screen is the real repair.
 *
 * Row 1 sits above "not in any scan group" on purpose: on a screen with no
 * way home, the target is missing because the user is trapped there, not
 * because the target lacks a group.
 */
export const FAILURE_PRECEDENCE: readonly PrecedenceRow[] = [
  {
    rank: 1,
    reason: 'focus lost / no route back',
    rule: 'The target is not on the current screen, and this screen has no way home.',
    when: (i) => notInTree(i) && !i.hasRouteHome,
  },
  {
    rank: 2,
    reason: 'not in any scan group',
    rule: 'The target is not in any scan group of the current screen.',
    when: notInTree,
  },
  {
    rank: 3,
    reason: 'hidden or disabled',
    rule: 'The target is in a scan group but is hidden or disabled.',
    when: unusable,
  },
  {
    rank: 4,
    reason: 'focus lost / no route back',
    rule: 'The current screen has no way home.',
    when: (i) => !i.hasRouteHome,
  },
  {
    rank: 5,
    reason: 'press budget exceeded',
    rule: 'The next press would go over maxPresses.',
    when: overBudget,
  },
  {
    rank: 6,
    reason: 'focus lost / no route back',
    rule: 'The highlight stopped before it reached a usable target.',
    when: () => true,
  },
];

/** Exactly one reason: the first matching row of FAILURE_PRECEDENCE. */
export function decideFailureReason(input: DecisionInput): FailureReason {
  return FAILURE_PRECEDENCE.find((row) => row.when(input))!.reason;
}

/**
 * A screen has a route home when it is the home screen the journey started
 * on, when it is a dialog opened with `openDialog` (its Back closes it), or
 * when its first group has a usable Home item.
 */
export function hasRouteHome(snapshot: TreeSnapshot | null, homeScreenId: string): boolean {
  if (!snapshot) return false;
  if (snapshot.screenId === homeScreenId) return true;
  if (snapshot.isDialogOpen) return true;
  const first = snapshot.groups[0];
  return !!first && first.items.some((i) => i.kind === 'home' && !i.hidden && !i.disabled);
}