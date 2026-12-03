import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { BudgetExceededError } from '../../src/tree';
import {
  DEFAULT_BUDGET,
  arbDialogTree,
  arbEventSeq,
  arbOversizedTree,
  arbPageChanges,
  arbScanTree,
  arbSpeedPair,
} from '../helpers/arbitraries';
import { createContainer, buildEngine, referenceMaxReachCost, toSpec, ITEM_FAULTS } from '../helpers/treeHarness';
import type { GenTree } from '../helpers/treeHarness';

const SEED = 20240607;
const N = 300;

function sample<T>(arb: fc.Arbitrary<T>, n = N): T[] {
  return fc.sample(arb, { numRuns: n, seed: SEED });
}

describe('arbScanTree', () => {
  it('produces trees that pass setTree validation within budget', () => {
    for (const tree of sample(arbScanTree())) {
      expect(referenceMaxReachCost(tree, DEFAULT_BUDGET)).toBeLessThanOrEqual(DEFAULT_BUDGET);
      const { engine } = buildEngine(tree, { budget: DEFAULT_BUDGET });
      expect(engine.getMaxReachCost()).toBe(referenceMaxReachCost(tree, DEFAULT_BUDGET));
    }
  });

  it('respects a smaller budget and size bounds', () => {
    for (const tree of sample(arbScanTree({ budget: 8, maxGroups: 2, maxItemsPerGroup: 2 }), 100)) {
      expect(tree.groups.length).toBeLessThanOrEqual(2);
      expect(referenceMaxReachCost(tree, 8)).toBeLessThanOrEqual(8);
      buildEngine(tree, { budget: 8 });
    }
  });

  it('puts an eligible Home item first in non-home screens, and honours isHome', () => {
    for (const tree of sample(arbScanTree({ isHome: false }), 100)) {
      expect(tree.isHome).toBe(false);
      const first = tree.groups[0]!.items[0]!;
      expect(first.kind).toBe('home');
      expect(first.fault).toBeUndefined();
    }
    for (const tree of sample(arbScanTree({ isHome: true }), 50)) expect(tree.isHome).toBe(true);
  });

  it('uses unique group ids and unique item ids per group', () => {
    for (const tree of sample(arbScanTree(), 100)) {
      expect(new Set(tree.groups.map((g) => g.id)).size).toBe(tree.groups.length);
      for (const g of tree.groups) {
        expect(new Set(g.items.map((i) => i.id)).size).toBe(g.items.length);
      }
    }
  });

  it('produces every kind of ineligible item, both item kinds, and Back-only groups', () => {
    const trees = sample(arbScanTree({ isHome: true }));
    const faults = new Set<string>();
    const kinds = new Set<string>();
    let backOnly = 0;
    let withEligible = 0;
    for (const tree of trees) {
      tree.groups.forEach((g, gi) => {
        for (const i of g.items) {
          if (i.fault) faults.add(i.fault);
          kinds.add(i.kind ?? 'action');
        }
        if (g.items.every((i) => i.fault !== undefined)) {
          if (gi > 0) backOnly++;
        } else withEligible++;
      });
    }
    for (const f of ITEM_FAULTS) expect(faults.has(f)).toBe(true);
    expect(kinds).toEqual(new Set(['action', 'home']));
    expect(backOnly).toBeGreaterThan(0);
    expect(withEligible).toBeGreaterThan(0);
  });

  it('builds mock elements that match each fault', () => {
    const tree: GenTree = {
      screenId: 'home',
      isHome: true,
      groups: [{ id: 'g0', items: [{ id: 'i0' }, ...ITEM_FAULTS.map((f, n) => ({ id: `f${n}`, fault: f }))] }],
    };
    const built = toSpec(tree, createContainer());
    expect(built.items.get('g0/i0')!.el.isConnected).toBe(true);
    expect(built.items.get('g0/f0')!.el.isConnected).toBe(true);
    expect(built.items.get('g0/f3')!.el.isConnected).toBe(false);
  });
});

describe('arbOversizedTree', () => {
  it('produces trees over budget that setTree rejects', () => {
    for (const tree of sample(arbOversizedTree(), 50)) {
      expect(referenceMaxReachCost(tree, DEFAULT_BUDGET)).toBeGreaterThan(DEFAULT_BUDGET);
      expect(() => buildEngine(tree, { budget: DEFAULT_BUDGET })).toThrow(BudgetExceededError);
    }
  });
});

describe('arbDialogTree', () => {
  it('produces a valid tree, a valid dialog, and an eligible opener', () => {
    const cases = sample(arbDialogTree({ maxGroups: 2 }), 100);
    const vias = new Set<string>();
    const invalidate = new Set<boolean>();
    for (const c of cases) {
      const { engine, built } = buildEngine(c.tree, { budget: DEFAULT_BUDGET });
      expect(built.items.get(c.openerId)).toBeDefined();
      const [g, i] = c.openerId.split('/');
      const item = c.tree.groups.find((x) => x.id === g)!.items.find((x) => x.id === i)!;
      expect(item.fault).toBeUndefined();
      expect(item.kind).not.toBe('home');
      if (c.closerId) {
        const [dg, di] = c.closerId.split('/');
        const d = c.dialog.groups.find((x) => x.id === dg)!.items.find((x) => x.id === di)!;
        expect(d.fault).toBeUndefined();
      }
      const dialogBuilt = toSpec(c.dialog);
      engine.start();
      expect(() => engine.openDialog(dialogBuilt.spec)).not.toThrow();
      vias.add(c.closeVia);
      invalidate.add(c.invalidatePrior);
    }
    expect(vias).toEqual(new Set(['api', 'back', 'remove']));
    expect(invalidate).toEqual(new Set([true, false]));
  });
});

describe('arbEventSeq, arbSpeedPair, arbPageChanges', () => {
  it('stay in their documented ranges and cover every value', () => {
    const seqs = sample(arbEventSeq({ maxLength: 10 }), 100);
    const actions = new Set(seqs.flat());
    expect(actions).toEqual(new Set(['advance', 'press']));
    for (const s of seqs) expect(s.length).toBeLessThanOrEqual(10);

    for (const [a, b] of sample(arbSpeedPair())) {
      for (const v of [a, b]) {
        expect(v).toBeGreaterThanOrEqual(600);
        expect(v).toBeLessThanOrEqual(3000);
      }
    }

    const types = new Set(sample(arbPageChanges()).flat().map((c) => c.type));
    expect(types).toEqual(new Set(['add', 'remove', 'reorder', 'hide', 'disable', 'enable']));
  });
});
