// Feature: journey-verifier, Property 12: Autopsy contains exactly the fields observed, shaped by step kind
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { buildAutopsy } from '../../src/autopsy/autopsyBuilder';
import { REPAIR_HINTS, UNMANAGED_DIALOG_HINT, UNMANAGED_DIALOG_NOTE } from '../../src/autopsy/repairHints';
import { arbObservations } from '../helpers/autopsyArb';

describe('Property 12: Autopsy contains exactly the fields observed, shaped by step kind', () => {
  it('keeps observed facts, adds the hint only for select failures and unmanaged dialogs, and omits the rest', () => {
    fc.assert(
      fc.property(arbObservations, (obs) => {
        const a = buildAutopsy(obs);
        expect(a.journeyName).toBe(obs.journeyName);
        expect(a.app).toBe(obs.app);
        expect(a.stepIndex).toBe(obs.stepIndex);
        expect(a.step).toEqual(obs.step);

        const expectedKeys = new Set(['journeyName', 'app', 'stepIndex', 'step']);
        for (const k of ['screenId', 'lastHighlightedGroupId', 'lastHighlightedItemId', 'note'] as const) {
          if (k === 'note' && obs.unmanagedDialog) continue;
          if (obs[k] !== undefined) {
            expectedKeys.add(k);
            expect(a[k]).toBe(obs[k]);
          }
        }
        if (obs.selectFailure) {
          for (const k of ['target', 'failureReason', 'pressesUsed', 'pressBudget', 'repairHint']) expectedKeys.add(k);
          expect(a.target).toBe(obs.selectFailure.target);
          expect(a.failureReason).toBe(obs.selectFailure.reason);
          expect(a.pressesUsed).toBe(obs.selectFailure.pressesUsed);
          expect(a.pressBudget).toBe(obs.selectFailure.pressBudget);
          expect(a.repairHint).toBe(REPAIR_HINTS[obs.selectFailure.reason]);
        }
        if (obs.unmanagedDialog) {
          const d = obs.unmanagedDialog;
          for (const k of ['note', 'failureReason', 'pressesUsed', 'pressBudget', 'repairHint']) expectedKeys.add(k);
          expect(a.note).toBe(UNMANAGED_DIALOG_NOTE);
          expect(a.failureReason).toBe('focus lost / no route back');
          expect(a.pressesUsed).toBe(d.pressesUsed);
          expect(a.pressBudget).toBe(d.pressBudget);
          expect(a.repairHint).toBe(UNMANAGED_DIALOG_HINT);
          if (d.name) {
            expectedKeys.add('dialogName');
            expect(a.dialogName).toBe(d.name);
          }
          if (d.target !== undefined) {
            expectedKeys.add('target');
            expect(a.target).toBe(d.target);
          }
        }
        if (obs.expectFailure) {
          expectedKeys.add('expectedValue');
          expectedKeys.add('expectedKind');
          expect(a.expectedValue).toBe(obs.expectFailure.value);
          expect(a.expectedKind).toBe(obs.expectFailure.kind);
          expect('failureReason' in a).toBe(false);
          expect('repairHint' in a).toBe(false);
        }
        if (obs.changedFiles !== undefined) {
          if (Array.isArray(obs.changedFiles)) {
            expectedKeys.add('changedFiles');
            expect(a.changedFiles).toEqual(obs.changedFiles);
          } else {
            expectedKeys.add('changedFilesNote');
            expect(a.changedFilesNote).toBe(obs.changedFiles.note);
          }
        }
        expect(new Set(Object.keys(a))).toEqual(expectedKeys);
        for (const v of Object.values(a)) expect(v).not.toBeUndefined();
      }),
      { numRuns: 300 },
    );
  });
});