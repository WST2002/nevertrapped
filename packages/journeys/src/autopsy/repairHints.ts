import type { FailureReason } from '../runner/types';

/** One fixed hint per reason. Nothing else is ever offered as a hint. */
export const REPAIR_HINTS: Readonly<Record<FailureReason, string>> = Object.freeze({
  'not in any scan group':
    'Add this control to a ScanGroup as a ScanItem so the highlight can reach it.',
  'hidden or disabled':
    'Show and enable this control before the journey needs it, or change the journey if it should stay off.',
  'focus lost / no route back':
    'Give this screen a Home item in its first group, or open it with openDialog so its Back item returns to where the user was.',
  'press budget exceeded':
    'Move this control earlier in the scan order, or split the screen so it takes fewer presses.',
});
/** What the autopsy says when a modal dialog on screen is not managed by the scan engine. */
export const UNMANAGED_DIALOG_NOTE =
  'A dialog is on screen that the scan engine does not manage, so it has no Back item that closes it.';

/** The fixed hint for an unmanaged dialog, given in place of the reason's own hint. */
export const UNMANAGED_DIALOG_HINT =
  'Open the dialog with engine.openDialog(...) so it gets a Back item that closes it and returns focus.';
