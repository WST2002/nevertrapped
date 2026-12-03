// @vitest-environment jsdom
// Feature: monster-lab, Property 8: Select_Logic reaches any in-budget target through wait/press/wait/press only
// **Validates: Requirements 4.1, 4.3**
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { runSelectStep } from '../../src/shared/selectLogic';
import { makeHarness, type GroupDef } from '../helpers/engineHarness';

const arbGroups: fc.Arbitrary<GroupDef[]> = fc
  .array(fc.integer({ min: 1, max: 4 }), { minLength: 1, maxLength: 4 })
  .map((sizes) => sizes.map((n, gi) => ({ id: `g${gi}`, labels: Array.from({ length: n }, (_, i) => `Word ${gi}-${i}`) })));

const arbCase = arbGroups.chain((groups) =>
  fc.record({
    groups: fc.constant(groups),
    gi: fc.nat(groups.length - 1),
    pick: fc.nat(),
    byLabel: fc.boolean(),
  }),
);

describe('Feature: monster-lab, Property 8: Select_Logic reaches any in-budget target through wait/press/wait/press only', () => {
  it('selects the target with only Space presses: resume, group press, item press', async () => {
    await fc.assert(
      fc.asyncProperty(arbCase, async ({ groups, gi, pick, byLabel }) => {
        const g = groups[gi]!;
        const ii = pick % g.labels.length;
        const itemId = `${g.id}/i${ii}`;
        // Exactly the presses needed: resume, group, item.
        const h = makeHarness(groups, { budget: 3 });
        const inputs: string[] = [];
        const record = (e: Event) => inputs.push(`${e.type}:${(e as KeyboardEvent).key}`);
        for (const t of ['keydown', 'keyup', 'click', 'pointerdown', 'mousedown', 'touchstart'])
          document.addEventListener(t, record, true);
        try {
          const r = await runSelectStep(h.driver, byLabel ? g.labels[ii]! : itemId, { homeScreenId: 'home' });
          expect(r).toEqual({ status: 'passed' });
          expect(h.driver.counter.used).toBe(3);

          // No input other than the switch key.
          expect(inputs.filter((i) => !/^key(down|up): $/.test(i)).filter((i) => !i.startsWith('click:'))).toEqual([]);
          expect(inputs.filter((i) => i.startsWith('keydown')).length).toBe(3);

          const ev = h.engine.getEvents();
          expect(ev.filter((e) => e.type === 'resume').length).toBe(1);
          expect(ev.filter((e) => e.type === 'enter').map((e) => e.targetId)).toEqual([g.id]);
          expect(ev.filter((e) => e.type === 'activate').map((e) => e.targetId)).toEqual([itemId]);
          expect(ev.some((e) => e.type === 'back' || e.type === 'pause')).toBe(false);

          // Each press came while the wanted highlight was showing.
          const enterIdx = ev.findIndex((e) => e.type === 'enter');
          const beforeEnter = ev.slice(0, enterIdx).filter((e) => e.type === 'highlight' || e.type === 'resume').at(-1)!;
          expect(beforeEnter.targetId).toBe(g.id);
          const activateIdx = ev.findIndex((e) => e.type === 'activate');
          const beforeActivate = ev.slice(enterIdx + 1, activateIdx).filter((e) => e.type === 'highlight' || e.type === 'enter').at(-1)!;
          expect(beforeActivate.targetId).toBe(itemId);
        } finally {
          for (const t of ['keydown', 'keyup', 'click', 'pointerdown', 'mousedown', 'touchstart'])
            document.removeEventListener(t, record, true);
          h.destroy();
        }
      }),
      { numRuns: 100 },
    );
  }, 600_000);
});
