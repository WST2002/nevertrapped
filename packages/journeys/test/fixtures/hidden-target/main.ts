// A known fault: "Goodbye" is a scan item, but it is hidden right after load.
import { button, el, section, start } from '../shared/fixture';

const app = document.getElementById('app')!;
const said = el('p', { 'data-testid': 'said' });
const hello = button('Hello', 'hello', () => {
  said.textContent = 'Hello';
});
const goodbye = button('Goodbye', 'goodbye', () => {
  said.textContent = 'Goodbye';
});
const main = section('Main', hello, goodbye);
app.append(el('h1', {}, 'Greetings'), said, main);

start({
  screenId: 'home',
  isHome: true,
  groups: [{ id: 'main', element: main, items: [{ id: 'hello', element: hello }, { id: 'goodbye', element: goodbye }] }],
});
goodbye.hidden = true;