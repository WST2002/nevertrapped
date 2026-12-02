import { button, el, section, start } from '../shared/fixture';

const app = document.getElementById('app')!;
let words = '';
let lastSpoken: string | null = null;
const sentence = el('p', { 'data-testid': 'sentence' });
const said = el('p', { 'data-testid': 'said' });

const thirsty = button('I am thirsty', 'thirsty', () => {
  words = 'I am thirsty';
  sentence.textContent = words;
});
const hungry = button('I am hungry', 'hungry', () => {
  words = 'I am hungry';
  sentence.textContent = words;
});
const speak = button('Speak', 'speak', () => {
  if (!words) return;
  lastSpoken = words;
  said.textContent = `Said: ${words}`;
});
const clear = button('Clear', 'clear', () => {
  words = '';
  sentence.textContent = '';
});

const needs = section('Needs', thirsty, hungry);
const talk = section('Talk', speak, clear);
app.append(el('h1', {}, 'Talk'), sentence, said, needs, talk);

start(
  {
    screenId: 'home',
    isHome: true,
    groups: [
      { id: 'needs', element: needs, items: [{ id: 'thirsty', element: thirsty }, { id: 'hungry', element: hungry }] },
      { id: 'talk', element: talk, items: [{ id: 'speak', element: speak }, { id: 'clear', element: clear }] },
    ],
  },
  { getLastSpoken: () => lastSpoken },
);