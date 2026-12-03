import type { ReactNode } from 'react';
import { AUTOPSY_LABELS, showValue, type Autopsy } from '@nevertrapped/journeys/shared-core';
import '../cards.css';

/** A journey step as a short plain sentence, e.g. Choose "Speak". */
export function describeStep(step: Autopsy['step']): string {
  if ('select' in step) return `Choose "${step.select}"`;
  const e = step.expect;
  if ('text' in e) return `Check it says "${e.text}"`;
  if ('spoken' in e) return `Check it speaks "${e.spoken}"`;
  return `Check "${e.testId}" is on screen`;
}

/**
 * One row per field present on the Autopsy, in the same order and wording as
 * renderAutopsyText, except the Step row, which is a plain sentence here.
 */
export function trapReportRows(a: Autopsy): Array<{ key: string; label: string; value: ReactNode }> {
  const L = AUTOPSY_LABELS;
  const rows: Array<{ key: string; label: string; value: ReactNode }> = [];
  const add = (key: string, label: string, value: ReactNode) => rows.push({ key, label, value });
  add('journeyName', L.journeyName, showValue(a.journeyName));
  add('app', L.app, showValue(a.app));
  add('stepIndex', L.stepIndex, String(a.stepIndex + 1));
  add('step', L.step, describeStep(a.step));
  if (a.note !== undefined) add('note', L.note, showValue(a.note));
  if (a.target !== undefined) add('target', L.target, showValue(a.target));
  if (a.failureReason !== undefined) add('failureReason', L.failureReason, a.failureReason);
  if (a.expectedKind !== undefined) add('expectedKind', L.expectedKind, a.expectedKind);
  if (a.expectedValue !== undefined) add('expectedValue', L.expectedValue, showValue(a.expectedValue));
  if (a.screenId !== undefined) add('screenId', L.screenId, showValue(a.screenId));
  if (a.lastHighlightedGroupId !== undefined) add('lastHighlightedGroupId', L.lastHighlightedGroupId, showValue(a.lastHighlightedGroupId));
  if (a.lastHighlightedItemId !== undefined) add('lastHighlightedItemId', L.lastHighlightedItemId, showValue(a.lastHighlightedItemId));
  if (a.pressesUsed !== undefined) add('pressesUsed', L.pressesUsed, String(a.pressesUsed));
  if (a.pressBudget !== undefined) add('pressBudget', L.pressBudget, String(a.pressBudget));
  if (a.changedFiles !== undefined) {
    add(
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
  if (a.changedFilesNote !== undefined) add('changedFilesNote', L.changedFilesNote, showValue(a.changedFilesNote));
  if (a.repairHint !== undefined) add('repairHint', L.repairHint, a.repairHint);
  return rows;
}

/** The USER_TRAPPED_Card. State is shown by the heading text and a symbol, not colour alone. */
export function TrapReportCard({ autopsy }: { autopsy: Autopsy }) {
  return (
    <section className="result-card result-card--trapped" aria-labelledby="trapped-heading" data-testid="trap-report-card">
      <h2 id="trapped-heading" className="result-card__heading">
        <span aria-hidden="true" className="result-card__symbol">
          {'\u26D4'}
        </span>{' '}
        USER TRAPPED
      </h2>
      <dl className="report">
        {trapReportRows(autopsy).map((r) => (
          <div className="report__row" key={r.key} data-field={r.key}>
            <dt>{r.label}</dt>
            <dd>{r.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
