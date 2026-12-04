import fc from 'fast-check';
import type { AutopsyObservations } from '../../src/autopsy/autopsyBuilder';
import { FAILURE_REASONS } from '../../src/runner/types';
import type { ExpectKind } from '../../src/loader/journeySchema';
import { arbNonEmpty, arbStep } from './arbitraries';

const opt = <T>(a: fc.Arbitrary<T>) => fc.option(a, { nil: undefined });

/** Text with newlines, quotes, colons, backslashes, tabs, spaces and non-ASCII. */
export const arbTricky: fc.Arbitrary<string> = fc.oneof(
  arbNonEmpty,
  fc.stringOf(fc.constantFrom('a', 'B', ' ', ':', ': ', '"', "'", '\n', '\r\n', '\\', '\t', '-', '(none)', '{', 'é', '\u2028'), { minLength: 1, maxLength: 10 }),
  fc.fullUnicodeString({ minLength: 1, maxLength: 6 }),
  fc.constantFrom('Reason: fake', 'line one\nline two', '"quoted"', '  padded  ', 'a: b: c', '    - not a file'),
);

export const arbObservations: fc.Arbitrary<AutopsyObservations> = fc
  .record({
    journeyName: arbTricky,
    app: arbTricky,
    stepIndex: fc.nat(20),
    step: arbStep,
    screenId: opt(arbTricky),
    lastHighlightedGroupId: opt(arbTricky),
    lastHighlightedItemId: opt(arbTricky),
    kind: fc.constantFrom('select', 'expect', 'dialog', 'none'),
    dialogName: fc.oneof(fc.constant(''), arbTricky),
    dialogTarget: opt(arbTricky),
    target: arbTricky,
    reason: fc.constantFrom(...FAILURE_REASONS),
    pressesUsed: fc.nat(50),
    pressBudget: fc.nat(50),
    expectValue: arbTricky,
    expectKind: fc.constantFrom<ExpectKind[]>('text', 'testId', 'spoken'),
    changedFiles: opt(fc.oneof(fc.array(fc.oneof(fc.stringMatching(/^[a-z/]{1,12}\.ts$/), arbTricky), { maxLength: 4 }), arbTricky.map((note) => ({ note })))),
    note: opt(arbTricky),
  })
  .map((r) => {
    const o: AutopsyObservations = { journeyName: r.journeyName, app: r.app, stepIndex: r.stepIndex, step: r.step };
    if (r.screenId !== undefined) o.screenId = r.screenId;
    if (r.lastHighlightedGroupId !== undefined) o.lastHighlightedGroupId = r.lastHighlightedGroupId;
    if (r.lastHighlightedItemId !== undefined) o.lastHighlightedItemId = r.lastHighlightedItemId;
    if (r.kind === 'select') o.selectFailure = { target: r.target, reason: r.reason, pressesUsed: r.pressesUsed, pressBudget: r.pressBudget };
    if (r.kind === 'dialog') {
      o.unmanagedDialog = { name: r.dialogName, pressesUsed: r.pressesUsed, pressBudget: r.pressBudget };
      if (r.dialogTarget !== undefined) o.unmanagedDialog.target = r.dialogTarget;
    }
    if (r.kind === 'expect') o.expectFailure = { value: r.expectValue, kind: r.expectKind };
    if (r.changedFiles !== undefined) o.changedFiles = r.changedFiles;
    if (r.note !== undefined) o.note = r.note;
    return o;
  });