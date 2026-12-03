// Feature: scan-core, Property 7: Valid Focus
// **Validates: Requirements 19.1, 7.3, 8.2**
import fc from 'fast-check';
import { describe, it, expect } from 'vitest';
import { applyPageChange, arbEventSeq, arbPageChanges, arbScanTree } from '../helpers/arbitraries';
import { flushMutations, touch } from '../helpers/engineHarness';
import { buildEngine } from '../helpers/treeHarness';
import type { ScanEngine } from '../../src/engine';
import type { ScanItem } from '../../src/tree';

const SEED = 20240707;
const NUM_RUNS = 150;

/** Independent eligibility oracle, written from the DOM state only. */
function oracleEligible(el: HTMLElement): boolean {
  if (!el.isConnected) return false;
  const r = el.getBoundingClientRect();
  if (r.width <= 0 || r.height <= 0) return false;
  if ((el as HTMLButtonElement).disabled) return false;
  if (el.getAttribute('aria-disabled') === 'true') return false;
  for (let n: HTMLElement | null = el; n; n = n.parentElement) {
    if (n.hasAttribute('inert')) return false;
    if (n.style.display === 'none') return false;
    if (n !== el && n.tagName === 'FIELDSET' && n.hasAttribute('disabled')) return false;
  }
  return true;
}

function itemEligible(item: ScanItem): boolean {
  if (item.kind === 'back' || item.kind === 'pause') return true;
  return item.element !== null && oracleEligible(item.element);
}

/** Group and item ids in scan order, taken before a page change. */
type OrderSnapshot = Array<{ id: string; itemIds: string[] }>;

function snapshotOrder(engine: ScanEngine): OrderSnapshot {
  return (engine.getTree()?.groups ?? []).map((g) => ({ id: g.id, itemIds: g.items.map((i) => i.id) }));
}

/**
 * Expected focus after a page change, from the pre-change order by stable id and
 * the DOM-oracle eligibility after the change. Returns null when the rule does
 * not pin down one target (no tree).
 *
 * Item focus: same id if still eligible, else the next eligible item of the same
 * group in the old order, wrapping. Group focus (or group gone): same group if
 * it still has an eligible real item (or is the first group), else the next such group in the
 * old order, wrapping.
 */
function expectedFocus(engine: ScanEngine, before: string, old: OrderSnapshot): string | null {
  const tree = engine.getTree();
  if (!tree) return null;
  const itemsNow = new Map<string, ScanItem>();
  for (const g of tree.groups) for (const i of g.items) itemsNow.set(i.id, i);
  const groupNow = (id: string) => tree.groups.find((g) => g.id === id);
  const scannable = (id: string): boolean => {
    const g = groupNow(id);
    return !!g && (g === tree.firstGroup || g.items.some((i) => i.element !== null && itemEligible(i)));
  };

  const oldGroupIndex = old.findIndex((g) => g.id === before || g.itemIds.includes(before));
  if (oldGroupIndex < 0) return null;
  const oldGroup = old[oldGroupIndex]!;
  const wasItem = oldGroup.itemIds.includes(before);

  if (wasItem && groupNow(oldGroup.id)) {
    const k = oldGroup.itemIds.indexOf(before);
    const n = oldGroup.itemIds.length;
    const members = groupNow(oldGroup.id)!.items;
    // Keep by stable id when the old item is still there and eligible.
    for (let step = 0; step <= n; step++) {
      const id = oldGroup.itemIds[(k + step) % n]!;
      const it = itemsNow.get(id);
      if (it && members.includes(it) && itemEligible(it)) return id;
    }
  }
  if (!wasItem && scannable(oldGroup.id)) return oldGroup.id;
  for (let step = wasItem ? 0 : 1; step <= old.length; step++) {
    const g = old[(oldGroupIndex + step) % old.length]!;
    if (scannable(g.id)) return g.id;
  }
  return tree.firstGroup.id;
}

/** Returns a description of what is wrong with the current focus, or null. */
function focusProblem(engine: ScanEngine): string | null {
  const tree = engine.getTree();
  const id = engine.getFocusId();
  if (!tree || id === null) return `no focus (tree=${tree ? 'yes' : 'no'}, id=${String(id)})`;
  const group = tree.groups.find((g) => g.id === id);
  if (group) {
    const scannable = group === tree.firstGroup || group.items.some((i) => i.element !== null && itemEligible(i));
    return scannable ? null : `group ${id} has nothing eligible`;
  }
  for (const g of tree.groups) {
    const item = g.items.find((i) => i.id === id);
    if (item) return itemEligible(item) ? null : `item ${id} is not eligible`;
  }
  return `focus ${id} is not in the current tree`;
}

describe('Property 7: Valid Focus', () => {
  it('the highlight always points at an existing, eligible target and moves on by stable id', async () => {
    await fc.assert(
      fc.asyncProperty(
        arbScanTree(),
        arbPageChanges(),
        arbEventSeq({ maxLength: 40 }),
        async (tree, changes, actions) => {
          const rig = buildEngine(tree);
          const { engine, sched, built } = rig;
          const problems: string[] = [];
          const check = (label: string): void => {
            const p = focusProblem(engine);
            if (p) problems.push(`${label}: ${p}`);
          };

          engine.start();
          check('start');
          let c = 0;
          for (let i = 0; i < actions.length; i++) {
            if (i % 3 === 0 && c < changes.length) {
              const before = engine.getFocusId();
              const wasItem = engine.getState() === 'ScanningItems';
              const oldOrder = snapshotOrder(engine);
              if (applyPageChange(tree, built, changes[c++]!)) {
                // Keep by stable id: a focused item that is still eligible stays focused.
                const keep =
                  wasItem && before !== null
                    ? (engine.getTree()?.groups.flatMap((g) => [...g.items]) ?? []).find(
                        (it) => it.id === before,
                      )
                    : undefined;
                engine.rebuild();
                check(`rebuild after change ${c - 1}`);
                if (before !== null) {
                  const want = expectedFocus(engine, before, oldOrder);
                  if (want !== null && engine.getFocusId() !== want) {
                    problems.push(
                      `after change ${c - 1}: focus was ${before}, expected ${want}, got ${String(engine.getFocusId())}`,
                    );
                  }
                }
                if (keep && itemEligible(keep) && engine.getFocusId() !== before) {
                  problems.push(`focus left still-eligible ${before} for ${engine.getFocusId()}`);
                }
                // Same change seen through the observer path.
                touch(built.container);
                await flushMutations();
                sched.advanceBy(0);
                check(`observer after change ${c - 1}`);
              }
            }
            if (actions[i] === 'press') engine.press();
            else sched.advanceBy(engine.getConfig().scanSpeedMs);
            check(`step ${i} (${actions[i]})`);
          }

          expect(problems).toEqual([]);
        },
      ),
      { seed: SEED, numRuns: NUM_RUNS },
    );
  }, 120_000);
});
