// Feature: scan-core, Property 1: Reachable
// **Validates: Requirements 13.1, 13.2**
import fc from 'fast-check';
import { describe, it, expect } from 'vitest';
import { BudgetExceededError } from '../../src/tree';
import { arbOversizedTree, arbScanTree } from '../helpers/arbitraries';
import { buildEngine, referenceMaxReachCost } from '../helpers/treeHarness';

const SEED = 20240611;
const NUM_RUNS = 150;

describe('Property 1: Reachable (maxReachCost within budget)', () => {
  it('engine maxReachCost equals the independent reference and is within budget', () => {
    fc.assert(
      fc.property(fc.integer({ min: 8, max: 20 }).chain((budget) => fc.tuple(fc.constant(budget), arbScanTree({ budget }))), ([budget, tree]) => {
        const expected = referenceMaxReachCost(tree, budget);
        const { engine } = buildEngine(tree, { budget });
        expect(engine.getMaxReachCost()).toBe(expected);
        expect(engine.getMaxReachCost()).toBeLessThanOrEqual(budget);
      }),
      { seed: SEED, numRuns: NUM_RUNS },
    );
  });

  it('setTree throws BudgetExceededError for oversized trees', () => {
    fc.assert(
      fc.property(fc.integer({ min: 8, max: 20 }).chain((budget) => fc.tuple(fc.constant(budget), arbOversizedTree(budget))), ([budget, tree]) => {
        expect(referenceMaxReachCost(tree, budget)).toBeGreaterThan(budget);
        expect(() => buildEngine(tree, { budget })).toThrow(BudgetExceededError);
      }),
      { seed: SEED, numRuns: NUM_RUNS },
    );
  });
});
