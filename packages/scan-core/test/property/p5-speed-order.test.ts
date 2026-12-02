// Feature: scan-core, Property 5: Speed Does Not Change Order
// **Validates: Requirements 17.1**
import fc from 'fast-check';
import { describe, it, expect } from 'vitest';
import type { ScanEvent } from '../../src/engine';
import { arbEventSeq, arbScanTree, arbSpeedPair, type EventAction } from '../helpers/arbitraries';
import { buildEngine, type EngineRig, type GenTree } from '../helpers/treeHarness';

const SEED = 20240617;
const NUM_RUNS = 150;

/** Wraps the fake Scheduler so a test can jump to the next due timer, whatever the speed. */
function trackTimers(rig: EngineRig): () => void {
  const { sched } = rig;
  const pending = new Map<number, number>();
  const setT = sched.setTimeout.bind(sched);
  const clearT = sched.clearTimeout.bind(sched);
  sched.setTimeout = (cb, ms) => {
    const id = setT(() => {
      pending.delete(id as number);
      cb();
    }, ms);
    pending.set(id as number, sched.now() + Math.max(0, ms));
    return id;
  };
  sched.clearTimeout = (id) => {
    pending.delete(id as number);
    clearT(id);
  };
  return () => {
    if (pending.size === 0) return;
    sched.advanceBy(Math.max(0, Math.min(...pending.values()) - sched.now()));
  };
}

interface Run {
  events: ScanEvent[];
}

/** Runs a state-relative action list. `onStep` runs before each action. */
function run(
  tree: GenTree,
  speed: number,
  actions: EventAction[],
  onStep?: (index: number, rig: EngineRig) => void,
): Run {
  const rig = buildEngine(tree, { scanSpeedMs: speed });
  const advance = trackTimers(rig);
  rig.engine.start();
  actions.forEach((action, i) => {
    onStep?.(i, rig);
    if (action === 'press') rig.engine.press();
    else advance();
  });
  return { events: rig.engine.getEvents().slice() };
}

const highlightIds = (r: Run) => r.events.filter((e) => e.type === 'highlight').map((e) => e.targetId);
const withoutTime = (r: Run) => r.events.map(({ t: _t, ...rest }) => rest);

function expectSameOrder(a: Run, b: Run): void {
  // Identical highlight target-id sequences.
  expect(highlightIds(b)).toEqual(highlightIds(a));
  // Every event is identical except for its timestamp.
  expect(withoutTime(b)).toEqual(withoutTime(a));
  // Timestamps never go backwards at either speed.
  for (const r of [a, b]) {
    for (let i = 1; i < r.events.length; i++) {
      expect(r.events[i]!.t).toBeGreaterThanOrEqual(r.events[i - 1]!.t);
    }
  }
}

describe('Property 5: Speed Does Not Change Order', () => {
  it('two scan speeds give the same highlight target-id sequence, with only t differing', () => {
    fc.assert(
      fc.property(
        arbScanTree(),
        arbEventSeq({ maxLength: 60 }),
        arbSpeedPair(),
        (tree, actions, [slow, fast]) => {
          expectSameOrder(run(tree, slow, actions), run(tree, fast, actions));
        },
      ),
      { seed: SEED, numRuns: NUM_RUNS },
    );
  }, 120_000);

  it('changing the speed part way through does not change the order', () => {
    fc.assert(
      fc.property(
        arbScanTree(),
        arbEventSeq({ maxLength: 60 }),
        arbSpeedPair(),
        fc.nat(60),
        (tree, actions, [first, second], at) => {
          const steady = run(tree, first, actions);
          const changed = run(tree, first, actions, (i, rig) => {
            if (i === at) rig.engine.setScanSpeed(second);
          });
          expectSameOrder(steady, changed);
        },
      ),
      { seed: SEED, numRuns: NUM_RUNS },
    );
  }, 120_000);
});
