// @vitest-environment jsdom
// Feature: journey-verifier, Property 8: Select-step sequencing presses exactly once per highlight stage, or once immediately if already highlighted
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { runSelectStep } from '../../src/runner/stepRunner';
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

describe('Property 8: Select-step sequencing presses exactly once per highlight stage, or once immediately if already highlighted', () => {
  it('from Paused: one resume, one press on the group, one on the item, then the activation', async () => {
    await fc.assert(
      fc.asyncProperty(arbCase, async ({ groups, gi, pick, byLabel }) => {
        const g = groups[gi]!;
        const ii = pick % g.labels.length;
        const itemId = `${g.id}/i${ii}`;
        const h = makeHarness(groups);
        try {
          const r = await runSelectStep(h.driver, byLabel ? g.labels[ii]! : itemId, { homeScreenId: 'home' });
          expect(r).toEqual({ status: 'passed' });
          expect(h.driver.counter.used).toBe(3);
          const ev = h.engine.getEvents();
          expect(ev.filter((e) => e.type === 'resume').length).toBe(1);
          expect(ev.filter((e) => e.type === 'enter').map((e) => e.targetId)).toEqual([g.id]);
          expect(ev.filter((e) => e.type === 'activate').map((e) => e.targetId)).toEqual([itemId]);
          expect(ev.some((e) => e.type === 'back' || e.type === 'pause')).toBe(false);
          // The enter press came while the group was highlighted.
          const enterIdx = ev.findIndex((e) => e.type === 'enter');
          const before = ev.slice(0, enterIdx).filter((e) => e.type === 'highlight' || e.type === 'resume').at(-1)!;
          expect(before.targetId).toBe(g.id);
          for (const [id, b] of h.buttons) expect(b.clicks).toBe(id === itemId ? 1 : 0);
        } finally {
          h.destroy();
        }
      }),
      { numRuns: 100 },
    );
  }, 180_000);

  it('already on the item: exactly one press, then the activation', async () => {
    await fc.assert(
      fc.asyncProperty(arbCase, async ({ groups, gi, pick }) => {
        const g = groups[gi]!;
        const ii = pick % g.labels.length;
        const itemId = `${g.id}/i${ii}`;
        const h = makeHarness(groups);
        try {
          h.engine.press(); // resume
          while (h.engine.getFocusId() !== g.id) h.engine.advance();
          h.engine.press(); // enter
          while (h.engine.getFocusId() !== itemId) h.engine.advance();
          const seqBefore = h.engine.getEvents().length;
          const r = await runSelectStep(h.driver, itemId, { homeScreenId: 'home' });
          expect(r).toEqual({ status: 'passed' });
          expect(h.driver.counter.used).toBe(1);
          const after = h.engine.getEvents().slice(seqBefore);
          expect(after[0]).toMatchObject({ type: 'activate', targetId: itemId });
          expect(h.buttons.get(itemId)!.clicks).toBe(1);
        } finally {
          h.destroy();
        }
      }),
      { numRuns: 100 },
    );
  }, 180_000);
});