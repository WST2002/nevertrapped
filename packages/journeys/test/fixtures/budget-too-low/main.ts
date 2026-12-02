// Reaching "Third" takes 3 presses (resume, open the group, choose). Its journey allows 2.
import { button, el, section, start } from '../shared/fixture';

const app = document.getElementById('app')!;
const chosen = el('p', { 'data-testid': 'chosen' });
const pick = (word: string) => () => {
  chosen.textContent = word;
};
const first = button('First', 'first', pick('First'));
const second = button('Second', 'second', pick('Second'));
const third = button('Third', 'third', pick('Third'));
const main = section('Words', first, second, third);
app.append(el('h1', {}, 'Words'), chosen, main);

start({
  screenId: 'home',
  isHome: true,
  groups: [{ id: 'words', element: main, items: [{ id: 'first', element: first }, { id: 'second', element: second }, { id: 'third', element: third }] }],
});