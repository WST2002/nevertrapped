// Three dialogs that look alike to a mouse user:
// - "Clear" opens a modal confirm dialog by replacing the scan tree. The
//   engine does not manage it, so it has no Back item: a known trap, even
//   though the task can be finished by pressing Yes.
// - "Call" opens a modal dialog with engine.openDialog, which adds a Back
//   item that closes it and returns focus: the correct pattern.
// - "Tips" shows a non-modal role="dialog" panel; the scan tree stays as it is.
// Two more modal dialogs stay hidden the whole time.
import type { ScanTreeSpec } from '@nevertrapped/scan-core';
import { button, el, section, start } from '../shared/fixture';

const app = document.getElementById('app')!;
const status = el('p', { 'data-testid': 'status' });

const yes = button('Yes', 'yes', () => {
  confirm.hidden = true;
  status.textContent = 'Cleared';
  engine.setTree(home);
  engine.resume();
});
const confirm = el('div', { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Clear the sentence?', hidden: '' });
confirm.append(el('p', {}, 'Clear the sentence?'), yes);

const callNow = button('Call now', 'call-now', () => {
  engine.closeDialog();
  call.hidden = true;
  status.textContent = 'Calling Mum';
});
const call = el('div', { role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'call-title', hidden: '' });
call.append(el('h2', { id: 'call-title' }, 'Call Mum now?'), callNow);

const tips = el('div', { role: 'dialog', 'aria-label': 'Tips', hidden: '' });
tips.append(el('p', {}, 'Press the switch when the item you want lights up.'));

const saved = el('div', { role: 'alertdialog', 'aria-label': 'Saved', hidden: '' }, 'Saved.');
const closed = el('dialog', { 'aria-label': 'Closed' }, 'Closed dialog.');

const openClear = button('Clear', 'clear', () => {
  confirm.hidden = false;
  engine.setTree({ screenId: 'confirm', isHome: true, groups: [{ id: 'confirm', element: confirm, items: [{ id: 'yes', element: yes }] }] });
  engine.resume();
});
const openCall = button('Call', 'call', () => {
  call.hidden = false;
  engine.openDialog({ screenId: 'call', isHome: true, groups: [{ id: 'call', element: call, items: [{ id: 'call-now', element: callNow }] }] });
});
const showTips = button('Tips', 'tips', () => {
  tips.hidden = false;
});

const main = section('Main', openClear, openCall, showTips);
app.append(el('h1', {}, 'Dialogs'), status, main, tips, confirm, call, saved, closed);

const home: ScanTreeSpec = {
  screenId: 'home',
  isHome: true,
  groups: [{ id: 'main', element: main, items: [{ id: 'clear', element: openClear }, { id: 'call', element: openCall }, { id: 'tips', element: showTips }] }],
};
const engine = start(home);
// Back inside a dialog opened with openDialog closes it: hide the dialog too.
engine.onEvent((e) => {
  if (e.type === 'back' && engine.isDialogOpen()) call.hidden = true;
});
