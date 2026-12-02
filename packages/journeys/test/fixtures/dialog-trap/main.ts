// A known trap: the note dialog replaces the whole scan tree and marks itself
// as home, so it has no Home item and no Back that closes it.
import { button, el, section, start } from '../shared/fixture';

const app = document.getElementById('app')!;
const greeting = el('p', { 'data-testid': 'greeting' });
const ok = button('OK', 'ok');
const dialog = el('div', { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Note', hidden: '' });
dialog.append(el('h2', {}, 'Note'), el('p', {}, 'Your note is saved.'), ok);

const sayHello = button('Say hello', 'say-hello', () => {
  greeting.textContent = 'Hello';
});
const openNote = button('Open note', 'open-note', () => {
  dialog.hidden = false;
  engine.setTree({ screenId: 'note', isHome: true, groups: [{ id: 'note', element: dialog, items: [{ id: 'ok', element: ok }] }] });
});

const main = section('Main', openNote, sayHello);
app.append(el('h1', {}, 'Notes'), greeting, main, dialog);

const engine = start({
  screenId: 'home',
  isHome: true,
  groups: [{ id: 'main', element: main, items: [{ id: 'open-note', element: openNote }, { id: 'say-hello', element: sayHello }] }],
});