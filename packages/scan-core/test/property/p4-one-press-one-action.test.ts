// Feature: scan-core, Property 4: One Press, One Action
// **Validates: Requirements 16.1, 3.4, 3.5**
import fc from 'fast-check';
import { describe, it, expect } from 'vitest';
import { arbEventSeq, arbScanTree } from '../helpers/arbitraries';
import { buildEngine } from '../helpers/treeHarness';

const SEED = 20240614;
const NUM_RUNS = 150;
const ACTION_TYPES = ['enter', 'activate', 'back', 'pause', 'resume'];

describe('Property 4: One Press, One Action', () => {
  it('each accepted press gives at most one action event and at most one click', () => {
    fc.assert(
      fc.property(arbScanTree(), arbEventSeq({ maxLength: 60 }), (tree, actions) => {
        const rig = buildEngine(tree);
        const { engine, sched, built } = rig;
        engine.start();
        const clicksById = () => new Map([...built.items].map(([id, m]) => [id, m.clicks.mock.calls.length]));

        for (const action of actions) {
          const eventsBefore = engine.getEvents().length;
          const totalBefore = built.totalClicks();
          const perItemBefore = clicksById();

          if (action === 'press') engine.press();
          else sched.advanceBy(engine.getConfig().scanSpeedMs);

          const fresh = engine.getEvents().slice(eventsBefore);
          const actionEvents = fresh.filter((e) => ACTION_TYPES.includes(e.type));
          const clicks = built.totalClicks() - totalBefore;

          // At most one action event and one click per press.
          expect(actionEvents.length).toBeLessThanOrEqual(1);
          expect(clicks).toBeLessThanOrEqual(1);

          if (action === 'advance') {
            // A timer advance is not a press: no action event, no click.
            expect(actionEvents).toEqual([]);
            expect(clicks).toBe(0);
            continue;
          }

          const type = actionEvents[0]?.type;
          // Back, Pause, enter and resume never click.
          if (type === 'back' || type === 'pause' || type === 'enter' || type === 'resume') {
            expect(clicks).toBe(0);
          }
          // No action event means no click.
          if (type === undefined) expect(clicks).toBe(0);
          // An activation clicks exactly the activated item, once.
          if (type === 'activate') {
            expect(clicks).toBe(1);
            const target = actionEvents[0]!.targetId;
            const after = clicksById();
            const changed = [...after].filter(([id, n]) => n !== perItemBefore.get(id));
            expect(changed.map(([id]) => id)).toEqual([target]);
          }
          // A click with no activation would be a stray click.
          if (clicks === 1) expect(type).toBe('activate');
        }
      }),
      { seed: SEED, numRuns: NUM_RUNS },
    );
  }, 120_000);
});
