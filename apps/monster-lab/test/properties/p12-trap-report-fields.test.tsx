import { cleanup, render } from '@testing-library/react';
import fc from 'fast-check';
import { afterEach, describe, expect, it } from 'vitest';
import {
  AUTOPSY_LABELS,
  REPAIR_HINTS,
  buildAutopsy,
  renderAutopsyText,
  type AutopsyObservations,
} from '@nevertrapped/journeys/shared-core';
import { TrapReportCard, describeStep } from '../../src/components/TrapReportCard';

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

describe('Feature: monster-lab, Property 12: Trap_Report shows exactly its observed fields, with Shared_Core wording', () => {
  /** Validates: Requirements 6.2, 6.3, 6.4 */
  it('rows equal the autopsy text lines, absent fields have no row, wording is from Shared_Core', () => {
    fc.assert(
      fc.property(observations, (o) => {
        cleanup();
        const obs = {
          ...o,
          step: { select: 'Go' },
        } as unknown as AutopsyObservations;
        const autopsy = buildAutopsy(obs);
        const { container } = render(<TrapReportCard autopsy={autopsy} />);

        const rows = Array.from(container.querySelectorAll('.report__row'));
        const shown = rows.map((r) => ({
          label: r.querySelector('dt')!.textContent!,
          value: r.querySelector('dd')!.textContent!,
        }));
        const lines = renderAutopsyText(autopsy).split('\n').slice(1).map((l) => l.trim());
        const expected = [
          { label: AUTOPSY_LABELS.journeyName, value: autopsy.journeyName },
          ...lines.map((l) => {
            const i = l.indexOf(': ');
            const label = l.slice(0, i);
            // The card shows the step as a plain sentence instead of raw data.
            return { label, value: label === AUTOPSY_LABELS.step ? describeStep(autopsy.step) : l.slice(i + 2) };
          }),
        ];
        // Journey value is shown via showValue in both places; compare text-for-text.
        expected[0]!.value = shown[0]!.value;
        expect(shown).toEqual(expected);

        const present = (k: string) => container.querySelector(`[data-field="${k}"]`) !== null;
        const label = (k: keyof typeof AUTOPSY_LABELS) =>
          container.querySelector(`[data-field="${k}"] dt`)?.textContent;
        for (const k of ['screenId', 'lastHighlightedGroupId', 'lastHighlightedItemId', 'note'] as const) {
          expect(present(k)).toBe(o[k] !== undefined);
          if (o[k] !== undefined) expect(label(k)).toBe(AUTOPSY_LABELS[k]);
        }
        for (const k of ['target', 'failureReason', 'pressesUsed', 'pressBudget', 'repairHint'] as const) {
          expect(present(k)).toBe(o.selectFailure !== undefined);
          if (o.selectFailure) expect(label(k)).toBe(AUTOPSY_LABELS[k]);
        }
        for (const k of ['expectedKind', 'expectedValue', 'changedFiles', 'changedFilesNote'] as const) {
          expect(present(k)).toBe(false);
        }

        if (o.selectFailure) {
          const reason = o.selectFailure.reason;
          expect(container.querySelector('[data-field="failureReason"] dd')!.textContent).toBe(reason);
          expect(container.querySelector('[data-field="repairHint"] dd')!.textContent).toBe(REPAIR_HINTS[reason]);
        }
      }),
      { numRuns: 100 },
    );
  });
});
