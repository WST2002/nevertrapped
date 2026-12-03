import type { ScanEngine, ScanTreeSpec } from '@nevertrapped/scan-core';
import { buildTaskCopySpec, createTaskCopyDom } from '../taskCopy/buildTaskCopySpec';
import type { MonsterDef, VariantBuild, VariantKind } from './types';

function makeDialogButton(label: string): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'scan-item';
  b.textContent = label;
  return b;
}

/**
 * Builds the Surprise_Popup variant. Selecting "I am thirsty" opens a dialog
 * with an "OK" item. The broken popup replaces the screen tree and has no Back
 * and no Home item. The fixed popup is a real dialog (`openDialog`) with a
 * "Back" item that closes it.
 */
function buildSurprisePopup(kind: VariantKind): VariantBuild {
  const fixed = kind === 'fixed';
  let engine: ScanEngine | null = null;

  const dialog = document.createElement('div');
  dialog.className = 'task-dialog';
  dialog.dataset.testid = 'task-dialog';
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-label', 'Note');
  dialog.hidden = true;

  const message = document.createElement('p');
  message.textContent = 'Your note is saved.';
  const ok = makeDialogButton('OK');
  ok.dataset.testid = 'dialog-ok';
  dialog.append(message, ok);

  const items: ScanTreeSpec['groups'][number]['items'] = [{ id: 'ok', element: ok }];
  if (fixed) {
    const back = makeDialogButton('Back');
    back.dataset.testid = 'dialog-back';
    back.addEventListener('click', () => {
      dialog.hidden = true;
      engine?.closeDialog();
    });
    dialog.appendChild(back);
    items.push({ id: 'back', element: back });
  }
  const dialogSpec: ScanTreeSpec = {
    screenId: 'task-dialog',
    isHome: true,
    groups: [{ id: 'dialog', element: dialog, items }],
  };

  const container = createTaskCopyDom({
    onPhrase: () => {
      if (!engine || engine.isDialogOpen()) return;
      dialog.hidden = false;
      if (fixed) {
        engine.openDialog(dialogSpec);
      } else {
        // Broken: the popup replaces the whole screen tree. scan-core adds an
        // engine-owned Back item to dialogs opened with openDialog, and the
        // Shared_Core counts an open dialog as having a route home, so the
        // trap uses setTree instead (like the journeys dialog-trap fixture).
        engine.setTree(dialogSpec);
        engine.resume();
      }
    },
  });
  container.appendChild(dialog);

  return {
    container,
    spec: buildTaskCopySpec(container),
    attach: (e) => {
      engine = e;
    },
  };
}

export const surprisePopup: MonsterDef = {
  id: 'surprise-popup',
  title: 'Surprise popup',
  description: 'A note pops up after the phrase is chosen and covers everything.',
  fixNote: 'The popup now has a Back item that returns to the phrase list.',
  expectedFailureReason: 'focus lost / no route back',
  buildVariant: buildSurprisePopup,
};
