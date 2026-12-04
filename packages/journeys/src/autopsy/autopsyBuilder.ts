import type { ExpectKind, Step } from '../loader/journeySchema';
import type { FailureReason } from '../runner/types';
import { REPAIR_HINTS, UNMANAGED_DIALOG_HINT, UNMANAGED_DIALOG_NOTE } from './repairHints';

export type ChangedFiles = string[] | { note: string };

export interface Autopsy {
  journeyName: string;
  app: string;
  stepIndex: number;
  step: Step;
  screenId?: string;
  lastHighlightedGroupId?: string;
  lastHighlightedItemId?: string;
  /** Accessible name of a modal dialog the scan engine does not manage. */
  dialogName?: string;
  target?: string;
  failureReason?: FailureReason;
  pressesUsed?: number;
  pressBudget?: number;
  repairHint?: string;
  expectedValue?: string;
  expectedKind?: ExpectKind;
  changedFiles?: string[];
  changedFilesNote?: string;
  /** A fact about why the journey could not run, e.g. the app is not built. */
  note?: string;
}

export interface AutopsyObservations {
  journeyName: string;
  app: string;
  stepIndex: number;
  step: Step;
  screenId?: string;
  lastHighlightedGroupId?: string;
  lastHighlightedItemId?: string;
  selectFailure?: { target: string; reason: FailureReason; pressesUsed: number; pressBudget: number };
  expectFailure?: { value: string; kind: ExpectKind };
  /** A modal dialog was on screen after the step, and the engine did not open it. */
  unmanagedDialog?: { name: string; target?: string; pressesUsed: number; pressBudget: number };
  changedFiles?: ChangedFiles;
  note?: string;
}

/** Builds the autopsy from observed facts only. Unobserved fields are left out. */
export function buildAutopsy(obs: AutopsyObservations): Autopsy {
  const a: Autopsy = {
    journeyName: obs.journeyName,
    app: obs.app,
    stepIndex: obs.stepIndex,
    step: obs.step,
  };
  if (obs.screenId !== undefined) a.screenId = obs.screenId;
  if (obs.lastHighlightedGroupId !== undefined) a.lastHighlightedGroupId = obs.lastHighlightedGroupId;
  if (obs.lastHighlightedItemId !== undefined) a.lastHighlightedItemId = obs.lastHighlightedItemId;
  if (obs.selectFailure) {
    a.target = obs.selectFailure.target;
    a.failureReason = obs.selectFailure.reason;
    a.pressesUsed = obs.selectFailure.pressesUsed;
    a.pressBudget = obs.selectFailure.pressBudget;
    a.repairHint = REPAIR_HINTS[obs.selectFailure.reason];
  } else if (obs.unmanagedDialog) {
    const d = obs.unmanagedDialog;
    if (d.name) a.dialogName = d.name;
    if (d.target !== undefined) a.target = d.target;
    a.failureReason = 'focus lost / no route back';
    a.pressesUsed = d.pressesUsed;
    a.pressBudget = d.pressBudget;
    a.repairHint = UNMANAGED_DIALOG_HINT;
  } else if (obs.expectFailure) {
    a.expectedValue = obs.expectFailure.value;
    a.expectedKind = obs.expectFailure.kind;
  }
  if (obs.changedFiles !== undefined) {
    if (Array.isArray(obs.changedFiles)) a.changedFiles = [...obs.changedFiles];
    else a.changedFilesNote = obs.changedFiles.note;
  }
  if (obs.unmanagedDialog) a.note = UNMANAGED_DIALOG_NOTE;
  else if (obs.note !== undefined) a.note = obs.note;
  return a;
}