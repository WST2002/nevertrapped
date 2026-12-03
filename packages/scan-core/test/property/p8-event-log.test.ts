// Feature: scan-core, Property 8: Event Log Integrity
// **Validates: Requirements 11.2, 11.3, 11.4**
import fc from 'fast-check';
import { describe, it, expect } from 'vitest';
import { ScanEngine, type ScanEventType, type ScanState } from '../../src/engine';
import { arbEventSeq, arbScanTree } from '../helpers/arbitraries';
import { createFakeScheduler } from '../helpers/fakeScheduler';
import { buildEngine } from '../helpers/treeHarness';

const SEED = 20240615;
const NUM_RUNS = 150;
const VALID_TYPES: readonly ScanEventType[] = [
  'highlight',
  'enter',
  'activate',
  'back',
  'pause',
  'resume',
];

interface Expected {
  type: ScanEventType;
  targetId: string;
}

describe('Property 8: Event Log Integrity', () => {
  it('records the matching event for each transition, in order, with valid fields', () => {
    fc.assert(
      fc.property(arbScanTree(), arbEventSeq({ maxLength: 60 }), (tree, actions) => {
        const { engine, sched, built, events: streamed } = buildEngine(tree);

        // Nothing recorded yet: the log is empty, and calls before start() add nothing.
        expect(engine.getEvents()).toEqual([]);
        engine.press();
        sched.advanceBy(engine.getConfig().scanSpeedMs);
        expect(engine.getEvents()).toEqual([]);

        // start() records one highlight on the first group.
        engine.start();
        expect(engine.getState()).toBe('Paused');
        const startFocus = engine.getFocusId()!;
        expect(engine.getEvents().map((e) => [e.type, e.targetId])).toEqual([
          ['highlight', startFocus],
        ]);

        for (const action of actions) {
          const logBefore = engine.getEvents().length;
          const stateBefore: ScanState = engine.getState();
          const focusBefore = engine.getFocusId()!;
          const clicksBefore = built.totalClicks();
          const timeBefore = sched.now();

          if (action === 'press') engine.press();
          else sched.advanceBy(engine.getConfig().scanSpeedMs);

          const stateAfter: ScanState = engine.getState();
          const focusAfter = engine.getFocusId()!;
          const timeAfter = sched.now();
          const fresh = engine.getEvents().slice(logBefore);

          // Expected events, derived from the observed state before and after.
          const expected: Expected[] = [];
          if (action === 'press') {
            if (stateBefore === 'Paused') {
              expect(stateAfter).not.toBe('Paused');
              expected.push({ type: 'resume', targetId: focusAfter });
              // Resuming from Pause or Back starts on the group's first real item.
              if (focusAfter !== focusBefore) expected.push({ type: 'highlight', targetId: focusAfter });
            } else if (stateBefore === 'ScanningGroups') {
              if (stateAfter === 'ScanningItems') {
                expected.push({ type: 'enter', targetId: focusBefore });
                expected.push({ type: 'highlight', targetId: focusAfter });
              } else {
                expect(stateAfter).toBe('ScanningGroups');
              }
            } else if (stateBefore === 'ScanningItems') {
              if (stateAfter === 'Paused') {
                expected.push({ type: 'pause', targetId: focusBefore });
              } else if (stateAfter === 'PostActivate') {
                expected.push({ type: 'activate', targetId: focusBefore });
                expect(built.totalClicks() - clicksBefore).toBe(1);
              } else {
                expect(stateAfter).toBe('ScanningGroups');
                expected.push({ type: 'back', targetId: focusBefore });
                expected.push({ type: 'highlight', targetId: focusAfter });
              }
            }
            // PostActivate: the press is ignored.
          } else if (stateBefore === 'PostActivate') {
            expect(stateAfter).toBe('ScanningGroups');
            expected.push({ type: 'highlight', targetId: focusAfter });
          } else if (stateBefore !== 'Paused' && focusAfter !== focusBefore) {
            expected.push({ type: 'highlight', targetId: focusAfter });
          }

          expect(fresh.map((e) => ({ type: e.type, targetId: e.targetId }))).toEqual(expected);

          // seq continues from the previous entry, t comes from the Scheduler.
          fresh.forEach((e, i) => {
            expect(e.seq).toBe(logBefore + i);
            expect(e.t).toBeGreaterThanOrEqual(timeBefore);
            expect(e.t).toBeLessThanOrEqual(timeAfter);
            if (action === 'press') expect(e.t).toBe(timeAfter);
          });
        }

        // Whole-log checks.
        const log = engine.getEvents();
        log.forEach((e, i) => {
          expect(e.seq).toBe(i);
          expect(Number.isInteger(e.seq)).toBe(true);
          expect(VALID_TYPES).toContain(e.type);
          expect(typeof e.targetId).toBe('string');
          expect(e.targetId.length).toBeGreaterThan(0);
          expect(Number.isFinite(e.t)).toBe(true);
          if (i > 0) expect(e.t).toBeGreaterThanOrEqual(log[i - 1]!.t);
        });
        // Listeners saw the same entries in the same order.
        expect(streamed).toEqual(log);
        // getEvents() returns a copy; the log itself is not changed by callers.
        engine.getEvents().length = 0;
        expect(engine.getEvents()).toEqual(log);
      }),
      { seed: SEED, numRuns: NUM_RUNS },
    );
  }, 120_000);

  it('returns an empty list when nothing was recorded', () => {
    const engine = new ScanEngine({ scheduler: createFakeScheduler() });
    expect(engine.getEvents()).toEqual([]);
    engine.start();
    engine.press();
    expect(engine.getEvents()).toEqual([]);
    engine.destroy();
  });
});
