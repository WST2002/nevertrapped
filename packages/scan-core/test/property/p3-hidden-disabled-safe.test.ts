// Feature: scan-core, Property 3: Hidden or Disabled Safe
// **Validates: Requirements 15.1, 7.1, 7.2**
import fc from 'fast-check';
import { describe, it, expect } from 'vitest';
import { applyPageChange, arbEventSeq, arbPageChanges, arbScanTree } from '../helpers/arbitraries';
import { flushMutations, touch } from '../helpers/engineHarness';
import { buildEngine } from '../helpers/treeHarness';

const SEED = 20240613;
const NUM_RUNS = 150;

/**
 * Independent eligibility oracle, written from the DOM state only (it does not
 * use tree.ts). Mock elements report size through getBoundingClientRect.
 */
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

describe('Property 3: Hidden or Disabled Safe', () => {
  it('every highlighted or activated item is eligible at that moment', async () => {
    await fc.assert(
      fc.asyncProperty(
        arbScanTree(),
        arbPageChanges(),
        arbEventSeq({ maxLength: 40 }),
        async (tree, changes, actions) => {
          const rig = buildEngine(tree);
          const { engine, sched, built } = rig;
          const violations: string[] = [];

          // Check each highlight / activate at the moment it is emitted.
          engine.onEvent((e) => {
            if (e.type !== 'highlight' && e.type !== 'activate') return;
            const mock = built.items.get(e.targetId);
            if (!mock) return; // synthetic Back / Pause or a group: always eligible or not an item
            if (!oracleEligible(mock.el)) violations.push(`${e.type} ${e.targetId} (seq ${e.seq})`);
          });
          // A click must only reach an eligible element.
          for (const [id, mock] of built.items) {
            mock.el.addEventListener('click', () => {
              if (!oracleEligible(mock.el)) violations.push(`click ${id}`);
            });
          }

          engine.start();
          let c = 0;
          for (let i = 0; i < actions.length; i++) {
            if (i % 3 === 0 && c < changes.length) {
              if (applyPageChange(tree, built, changes[c++]!)) {
                touch(built.container);
                await flushMutations();
                sched.advanceBy(0);
              }
            }
            if (actions[i] === 'press') engine.press();
            else sched.advanceBy(engine.getConfig().scanSpeedMs);
          }

          expect(violations).toEqual([]);
        },
      ),
      { seed: SEED, numRuns: NUM_RUNS },
    );
  }, 120_000);
});
