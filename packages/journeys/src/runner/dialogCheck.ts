/**
 * The unmanaged dialog check. A modal dialog the scan engine did not open
 * with `openDialog` has no Back item that closes it, so a switch user who
 * opened it by mistake cannot say no or go back.
 */
import { factsOf, type StepResult } from '../shared/selectLogic';
import type { ScanDriver } from './driver';
import type { EngineView } from './types';

/** A visible modal dialog on the page and its accessible name ('' when it has none). */
export interface ModalDialog {
  name: string;
}

/** How long a suspect dialog gets to be handed to the engine before it counts as a trap. */
export const DIALOG_SETTLE_MS = 100;

/** A modal dialog is on screen, and the engine has no dialog open. */
export function isUnmanagedDialog(dialog: ModalDialog | null, view: EngineView | null): boolean {
  return dialog !== null && view?.tree?.isDialogOpen !== true;
}

/**
 * Null when the screen is fine. A failed step result when a modal dialog is
 * on screen that the engine does not manage, both now and after a short
 * settle (an app may show the dialog a moment before it calls openDialog).
 */
export async function checkForUnmanagedDialog(driver: ScanDriver, settleMs = DIALOG_SETTLE_MS): Promise<StepResult | null> {
  if (!isUnmanagedDialog(await driver.modalDialog(), await driver.read())) return null;
  await driver.wait(settleMs);
  const dialog = await driver.modalDialog();
  const view = await driver.read();
  if (!dialog || !isUnmanagedDialog(dialog, view)) return null;
  return { status: 'failed', reason: 'focus lost / no route back', facts: factsOf(view), unmanagedDialog: { name: dialog.name } };
}
