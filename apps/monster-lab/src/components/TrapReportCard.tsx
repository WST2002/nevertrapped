import type { ReactNode } from 'react';
import { AUTOPSY_LABELS, showValue, type Autopsy } from '@nevertrapped/journeys/shared-core';
import type { TrapNames } from '../ghost/ghostUser';
import type { FailureReason } from '../monsters';
import '../cards.css';

/** A journey step as a short plain sentence, e.g. Choose "Speak". */
export function describeStep(step: Autopsy['step']): string {
  if ('select' in step) return `Choose "${step.select}"`;
  const e = step.expect;
  if ('text' in e) return `Check it says "${e.text}"`;
  if ('spoken' in e) return `Check it speaks "${e.spoken}"`;
  return `Check "${e.testId}" is on screen`;
}

/** Plain names for the screens of the Task_Copy. */
const SCREEN_NAMES: Readonly<Record<string, string>> = { 'task-copy': 'Phrase screen', 'task-dialog': 'Popup' };
/** Plain names for the groups of the Task_Copy. */
const GROUP_NAMES: Readonly<Record<string, string>> = { needs: 'Phrase list', actions: 'Action buttons', dialog: 'Popup' };

/** What went wrong, in plain words, for the Reason row. */
export const PLAIN_REASONS: Readonly<Record<FailureReason, string>> = {
  'focus lost / no route back': 'The popup has no way back',
  'not in any scan group': 'The scan never lands on the button',
  'hidden or disabled': 'The button is switched off',
  'press budget exceeded': 'Too many presses needed',
};

/** What to change, in plain words, for each reason. `target` is the control the ghost wanted. */
export const PLAIN_HINTS: Readonly<Record<FailureReason, (target: string) => string>> = {
  'focus lost / no route back': () => 'Add a Back button to the popup that returns to the phrase list.',
  'not in any scan group': (t) => `Put the ${t} button in a scan group so the highlight can land on it.`,
  'hidden or disabled': (t) => `Show the ${t} button. While it is hidden, the highlight skips it.`,
  'press budget exceeded': (t) => `Split the long list into short groups so "${t}" takes fewer presses.`,
};

type Row = { key: string; label: string; value: ReactNode };

/**
 * The Trap_Report in plain English. `main` leads with Reason, Step and Hint;
 * `details` starts with the Shared_Core reason ("Check", as the CLI names it)
 * and then where it happened. A field that was not observed has no row.
 */
export function trapReportRows(a: Autopsy, names: TrapNames = {}): { main: Row[]; details: Row[] } {
  const L = AUTOPSY_LABELS;
  const main: Row[] = [];
  const details: Row[] = [];
  const add = (rows: Row[], key: string, label: string, value: ReactNode) => rows.push({ key, label, value });
  const target = a.target ?? ('select' in a.step ? a.step.select : undefined);

  if (a.failureReason !== undefined) add(main, 'failureReason', L.failureReason, PLAIN_REASONS[a.failureReason]);
  add(main, 'step', L.step, describeStep(a.step));
  if (a.failureReason !== undefined) add(main, 'repairHint', L.repairHint, PLAIN_HINTS[a.failureReason](showValue(target ?? '')));
  if (a.pressesUsed !== undefined) {
    add(main, 'pressesUsed', 'Presses', a.pressBudget !== undefined ? `${a.pressesUsed} of ${a.pressBudget}` : String(a.pressesUsed));
  }
  if (a.target !== undefined) add(main, 'target', L.target, showValue(a.target));
  if (names.stuckOn !== undefined) add(main, 'stuckOn', 'Stuck on', showValue(names.stuckOn));
  if (a.note !== undefined) add(main, 'note', L.note, showValue(a.note));
  if (a.expectedKind !== undefined) add(main, 'expectedKind', L.expectedKind, a.expectedKind);
  if (a.expectedValue !== undefined) add(main, 'expectedValue', L.expectedValue, showValue(a.expectedValue));

  if (a.failureReason !== undefined) add(details, 'check', 'Check', a.failureReason);
  if (a.screenId !== undefined) add(details, 'screenId', L.screenId, SCREEN_NAMES[a.screenId] ?? showValue(a.screenId));
  if (a.lastHighlightedGroupId !== undefined) {
    add(details, 'lastHighlightedGroupId', L.lastHighlightedGroupId, GROUP_NAMES[a.lastHighlightedGroupId] ?? showValue(a.lastHighlightedGroupId));
  }
  if (a.lastHighlightedItemId !== undefined) {
    add(details, 'lastHighlightedItemId', L.lastHighlightedItemId, showValue(names.lastItem ?? a.lastHighlightedItemId));
  }
  add(details, 'journeyName', L.journeyName, showValue(a.journeyName));
  if (a.changedFiles !== undefined) {
    add(
      details,
      'changedFiles',
      L.changedFiles,
      a.changedFiles.length === 0 ? '(none)' : (
        <ul className="report-files">
          {a.changedFiles.map((f) => (
            <li key={f}>{showValue(f)}</li>
          ))}
        </ul>
      ),
    );
  }
  if (a.changedFilesNote !== undefined) add(details, 'changedFilesNote', L.changedFilesNote, showValue(a.changedFilesNote));
  return { main, details };
}

function Rows({ rows, className }: { rows: Row[]; className: string }) {
  return (
    <dl className={className}>
      {rows.map((r) => (
        <div className="report__row" key={r.key} data-field={r.key}>
          <dt>{r.label}</dt>
          <dd>{r.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The USER_TRAPPED_Card. State is shown by the heading text and a symbol, not colour alone. */
export function TrapReportCard({ autopsy, names }: { autopsy: Autopsy; names?: TrapNames }) {
  const { main, details } = trapReportRows(autopsy, names);
  return (
    <section className="result-card result-card--trapped" aria-labelledby="trapped-heading" data-testid="trap-report-card">
      <h2 id="trapped-heading" className="result-card__heading">
        <span aria-hidden="true" className="result-card__symbol">
          {'\u26D4'}
        </span>{' '}
        USER TRAPPED
      </h2>
      <Rows rows={main} className="report" />
      <p className="report__details-label">Details</p>
      <Rows rows={details} className="report report--details" />
    </section>
  );
}
