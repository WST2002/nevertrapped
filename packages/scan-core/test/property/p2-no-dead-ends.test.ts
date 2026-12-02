// Feature: scan-core, Property 2: No Dead Ends
// **Validates: Requirements 14.1**
import fc from 'fast-check';
import { describe, it, expect } from 'vitest';
import { arbDialogTree, arbScanTree } from '../helpers/arbitraries';
import { exploreStates, type ExploreResult } from '../helpers/exploreStates';

const SEED = 20240612;
const NUM_RUNS = 100;
const MAX_STATES = 5000;
const SMALL = { maxGroups: 2, maxItemsPerGroup: 2 } as const;

let longest = 0;
let longestLabel = '';

function check(label: string, r: ExploreResult, describeCase: () => string): void {
  const ctx = () => `${label}: ${describeCase()}`;
  // Exploration must be complete, otherwise the verdict means nothing.
  expect(r.truncated, `exploration hit the ${MAX_STATES}-state bound. ${ctx()}`).toBe(false);
  expect(r.unmodelled, `unmodelled states. ${ctx()}`).toEqual([]);
  expect(
    r.stuck.map((k) => ({ state: k, reachedBy: r.states.get(k)!.path })),
    `states with no path to Home. ${ctx()}`,
  ).toEqual([]);
  expect(r.states.size).toBeGreaterThan(0);
  if (r.longestHomePath > longest) {
    longest = r.longestHomePath;
    longestLabel = label;
  }
}

describe('Property 2: No Dead Ends', () => {
  it('every reachable state of a home screen has a path to Home', () => {
    fc.assert(
      fc.property(arbScanTree({ ...SMALL, isHome: true }), (tree) => {
        check('home screen', exploreStates(tree, { maxStates: MAX_STATES }), () => JSON.stringify(tree));
      }),
      { seed: SEED, numRuns: NUM_RUNS },
    );
  });

  it('every reachable state of a non-home screen has a path to Home', () => {
    fc.assert(
      fc.property(
        arbScanTree({ ...SMALL, isHome: false }),
        arbScanTree({ ...SMALL, isHome: true }),
        (tree, homeTree) => {
          check('non-home screen', exploreStates(tree, { maxStates: MAX_STATES, homeTree }), () =>
            JSON.stringify({ tree, homeTree }),
          );
        },
      ),
      { seed: SEED, numRuns: NUM_RUNS },
    );
  });

  it('every reachable state with a dialog has a path to Home', () => {
    fc.assert(
      fc.property(arbDialogTree(SMALL), (c) => {
        const r = exploreStates(c.tree, {
          maxStates: MAX_STATES,
          dialog: { tree: c.dialog, openerId: c.openerId, ...(c.closerId ? { closerId: c.closerId } : {}) },
        });
        check('dialog', r, () => JSON.stringify(c));
      }),
      { seed: SEED, numRuns: NUM_RUNS },
    );
  });

  it('reports the longest shortest path to Home', () => {
    console.info(`Longest shortest path to Home: ${longest} steps (${longestLabel})`);
    expect(longest).toBeGreaterThanOrEqual(0);
  });
});
