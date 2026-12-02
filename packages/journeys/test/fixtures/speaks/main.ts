// Speaks a phrase and exposes it through the hook's getLastSpoken accessor.
import { button, el, section, start } from '../shared/fixture';

const app = document.getElementById('app')!;
let lastSpoken: string | null = null;
const said = el('p', { 'data-testid': 'said' });
const hello = button('Say hello', 'say-hello', () => {
  lastSpoken = 'Hello, how are you?';
  said.textContent = lastSpoken;
});
const thanks = button('Say thank you', 'say-thanks', () => {
  lastSpoken = 'Thank you';
  said.textContent = lastSpoken;
});
const talk = section('Talk', hello, thanks);
app.append(el('h1', {}, 'Talk'), said, talk);

start(
  { screenId: 'home', isHome: true, groups: [{ id: 'talk', element: talk, items: [{ id: 'say-hello', element: hello }, { id: 'say-thanks', element: thanks }] }] },
  { getLastSpoken: () => lastSpoken },
);