// A known fault: the Help button is on the page but in no scan group.
import { button, el, section, start } from '../shared/fixture';

const app = document.getElementById('app')!;
const answer = el('p', { 'data-testid': 'answer' });
const hello = button('Hello', 'hello', () => {
  answer.textContent = 'Hello';
});
const help = button('Help', 'help', () => {
  answer.textContent = 'Help is on the way';
});
const main = section('Main', hello);
app.append(el('h1', {}, 'Greetings'), answer, main, help);

start({ screenId: 'home', isHome: true, groups: [{ id: 'main', element: main, items: [{ id: 'hello', element: hello }] }] });