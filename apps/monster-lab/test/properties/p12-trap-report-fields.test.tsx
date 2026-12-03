import { cleanup, render } from '@testing-library/react';
import fc from 'fast-check';
import { afterEach, describe, expect, it } from 'vitest';
import { AUTOPSY_LABELS, buildAutopsy, showValue, type AutopsyObservations } from '@nevertrapped/journeys/shared-core';
import { PLAIN_HINTS, PLAIN_REASONS, TrapReportCard, describeStep } from '../../src/components/TrapReportCard';

afterEach(() => cleanup());

const REASONS = [
  'not in any scan group',
  'hidden or disabled',
  'focus lost / no route back',
  'press budget exceeded',
] as const;

const text = fc.string({ maxLength: 12 });
const opt = <T,>(a: fc.Arbitrary<T>) => fc.option(a, { nil: undefined });

const observations = fc.record({
  journeyName: fc.string({ minLength: 1, maxLength: 12 }),
  app: fc.string({ minLength: 1, maxLength: 12 }),
  stepIndex: fc.integer({ min: 0, max: 20 }),
  screenId: opt(text),
  lastHighlightedGroupId: opt(text),
  lastHighlightedItemId: opt(text),
  selectFailure: opt(
    fc.record({
      target: text,
      reason: fc.constantFrom(...REASONS),
      pressesUsed: fc.integer({ min: 0, max: 12 }),
      pressBudget: fc.integer({ min: 1, max: 12 }),
    }),
  ),
  note: opt(text),
});

describe('Feature: monster-lab, Property 12: Trap_Report shows exactly its observed facts, in plain English, Reason first', () => {
  /** Validates: Requirements 6.2, 6.3, 6.4 */
  it('rows follow the observed facts, absent facts have no row, Reason text is from Shared_Core', () => {
    fc.assert(
      fc.property(observations, (o) => {
        cleanup();
        const obs = { ...o, step: { select: 'Go' } } as unknown as AutopsyObservations;
        const autopsy = buildAutopsy(obs);
        const { container } = render(<TrapReportCard autopsy={autopsy} />);

        const keysIn = (sel: string) =>
          Array.from(container.querySelectorAll(`${sel} > .report__row`)).map((r) => r.getAttribute('data-field'));
        const sf = o.selectFailure;
        const main = [
          ...(sf ? ['failureReason'] : []),
          'step',
          ...(sf ? ['repairHint', 'pressesUsed', 'target'] : []),
          ...(o.note !== undefined ? ['note'] : []),
        ];
        const details = [
          ...(sf ? ['check'] : []),
          ...(o.screenId !== undefined ? ['screenId'] : []),
          ...(o.lastHighlightedGroupId !== undefined ? ['lastHighlightedGroupId'] : []),
          ...(o.lastHighlightedItemId !== undefined ? ['lastHighlightedItemId'] : []),
          'journeyName',
        ];
        expect(keysIn('.report:not(.report--details)')).toEqual(main);
        expect(keysIn('.report--details')).toEqual(details);

        const value = (k: string) => container.querySelector(`[data-field="${k}"] dd`)?.textContent;
        const label = (k: string) => container.querySelector(`[data-field="${k}"] dt`)?.textContent;
        expect(value('step')).toBe(describeStep(autopsy.step));
        expect(value('journeyName')).toBe(showValue(o.journeyName));
        for (const k of ['screenId', 'lastHighlightedGroupId', 'lastHighlightedItemId', 'note', 'journeyName'] as const) {
          if (container.querySelector(`[data-field="${k}"]`)) expect(label(k)).toBe(AUTOPSY_LABELS[k]);
        }
        if (o.lastHighlightedItemId !== undefined) expect(value('lastHighlightedItemId')).toBe(showValue(o.lastHighlightedItemId));
        if (o.note !== undefined) expect(value('note')).toBe(showValue(o.note));
        if (sf) {
          expect(label('failureReason')).toBe(AUTOPSY_LABELS.failureReason);
          // Plain words in the Reason row; the Shared_Core term stays under Details as "Check".
          expect(value('failureReason')).toBe(PLAIN_REASONS[sf.reason]);
          expect(label('check')).toBe('Check');
          expect(value('check')).toBe(sf.reason);
          expect(value('repairHint')).toBe(PLAIN_HINTS[sf.reason](showValue(sf.target)));
          expect(value('pressesUsed')).toBe(`${sf.pressesUsed} of ${sf.pressBudget}`);
          expect(value('target')).toBe(showValue(sf.target));
        }
        for (const k of ['app', 'stepIndex', 'pressBudget', 'expectedKind', 'expectedValue', 'changedFiles', 'changedFilesNote']) {
          expect(container.querySelector(`[data-field="${k}"]`)).toBeNull();
        }
      }),
      { numRuns: 100 },
    );
  });
});
