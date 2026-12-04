import type { Autopsy } from './autopsyBuilder';

/** The label used for each autopsy field in the readable text. */
export const AUTOPSY_LABELS = {
  journeyName: 'Journey',
  app: 'App',
  stepIndex: 'Step number',
  step: 'Step',
  note: 'What happened',
  dialogName: 'Dialog',
  target: 'Target',
  failureReason: 'Reason',
  expectedKind: 'Expected kind',
  expectedValue: 'Expected value',
  screenId: 'Screen',
  lastHighlightedGroupId: 'Last highlighted group',
  lastHighlightedItemId: 'Last highlighted item',
  pressesUsed: 'Presses used',
  pressBudget: 'Press budget',
  changedFiles: 'Files changed since the last passing run',
  changedFilesNote: 'Compared with the last passing run',
  repairHint: 'Hint',
} as const satisfies Record<keyof Autopsy, string>;

const PLAIN = /^[^\u0000-\u001f\u007f"\\\u2028\u2029]+$/;

/**
 * Plain values are shown as they are. A value that is empty, has spaces at
 * either end, or holds a quote, backslash, newline or other control
 * character is shown as a JSON string, so it can never run into the next line.
 */
export function showValue(v: string): string {
  return v === v.trim() && PLAIN.test(v) ? v : JSON.stringify(v);
}

/** The readable form of an autopsy. One labeled line per fact in the JSON form. */
export function renderAutopsyText(a: Autopsy): string {
  const L = AUTOPSY_LABELS;
  const lines = [`${L.journeyName}: ${showValue(a.journeyName)}`];
  const field = (label: string, value: string) => lines.push(`  ${label}: ${value}`);
  field(L.app, showValue(a.app));
  field(L.stepIndex, String(a.stepIndex + 1));
  field(L.step, JSON.stringify(a.step));
  if (a.note !== undefined) field(L.note, showValue(a.note));
  if (a.dialogName !== undefined) field(L.dialogName, showValue(a.dialogName));
  if (a.target !== undefined) field(L.target, showValue(a.target));
  if (a.failureReason !== undefined) field(L.failureReason, a.failureReason);
  if (a.expectedKind !== undefined) field(L.expectedKind, a.expectedKind);
  if (a.expectedValue !== undefined) field(L.expectedValue, showValue(a.expectedValue));
  if (a.screenId !== undefined) field(L.screenId, showValue(a.screenId));
  if (a.lastHighlightedGroupId !== undefined) field(L.lastHighlightedGroupId, showValue(a.lastHighlightedGroupId));
  if (a.lastHighlightedItemId !== undefined) field(L.lastHighlightedItemId, showValue(a.lastHighlightedItemId));
  if (a.pressesUsed !== undefined) field(L.pressesUsed, String(a.pressesUsed));
  if (a.pressBudget !== undefined) field(L.pressBudget, String(a.pressBudget));
  if (a.changedFiles !== undefined) {
    if (a.changedFiles.length === 0) field(L.changedFiles, '(none)');
    else {
      lines.push(`  ${L.changedFiles}:`);
      for (const f of a.changedFiles) lines.push(`    - ${showValue(f)}`);
    }
  }
  if (a.changedFilesNote !== undefined) field(L.changedFilesNote, showValue(a.changedFilesNote));
  if (a.repairHint !== undefined) field(L.repairHint, a.repairHint);
  return lines.join('\n');
}