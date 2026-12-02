// The engine starts paused. The first press resumes scanning; it counts.
import { button, el, section, start } from '../shared/fixture';

const app = document.getElementById('app')!;
const status = el('p', { 'data-testid': 'status' });
const go = button('Start', 'start', () => {
  status.textContent = 'Started';
});
const main = section('Main', go);
app.append(el('h1', {}, 'Ready'), status, main);

start({ screenId: 'home', isHome: true, groups: [{ id: 'main', element: main, items: [{ id: 'start', element: go }] }] });