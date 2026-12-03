/**
 * Fixes from the second real-user and judge retest.
 */
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { PHRASE_GROUPS, tileLabel } from '../src/data/phrases';
import { START_HOW_TEXT } from '../src/data/text';
import { parseRules, readCss, declared } from './cssRules';
import {
  advance,
  goHome,
  pressKey,
  probeEngine,
  scanTo,
  selectByScanning,
  stubLayout,
  tapSwitchArea,
  useScanTimers,
  type EngineProbe,
} from './helpers';

const rules = parseRules(readCss('../src/theme.css'));
/** The rule for `selector`: outside any @media when `media` is empty, else inside a matching one. */
const rule = (selector: string, media = '') =>
  rules.find(
    (r) =>
      r.selectors.includes(selector) &&
      (media === '' ? r.media.length === 0 : r.media.some((m) => m.includes(media))),
  );

let probe: EngineProbe;
let restoreLayout: () => void;

beforeEach(() => {
  localStorage.clear();
  restoreLayout = stubLayout();
  useScanTimers();
  probe = probeEngine();
});

afterEach(() => {
  cleanup();
  probe.restore();
  restoreLayout();
  vi.useRealTimers();
});

const sentence = () => screen.getByTestId('sentence');
const caption = () => screen.getByTestId('caption');

/** The text a sighted user sees: everything outside visually hidden parts. */
function drawnText(el: HTMLElement): string {
  if (el.classList.contains('visually-hidden')) return '';
  const copy = el.cloneNode(true) as HTMLElement;
  copy.querySelectorAll('.visually-hidden').forEach((n) => n.remove());
  return copy.textContent ?? '';
}

describe('switch bar taps use the same debounce as the key', () => {
  it('two taps 80 ms apart on a group only enter the group', () => {
    render(<App />);
    const engine = probe.engine();
    goHome(engine);
    scanTo(engine, 'feelings');
    advance(300);
    act(() => tapSwitchArea());
    advance(80);
    act(() => tapSwitchArea());
    advance(1200);
    expect(probe.events('enter').map((e) => e.targetId)).toEqual(['feelings']);
    expect(probe.events('activate')).toHaveLength(0);
    expect(sentence()).toHaveTextContent('Your sentence will show here');
  });

  it('a key press and a tap 80 ms later count as one press', () => {
    render(<App />);
    const engine = probe.engine();
    goHome(engine);
    scanTo(engine, 'needs');
    advance(300);
    pressKey();
    advance(80);
    act(() => tapSwitchArea());
    advance(1200);
    expect(probe.events('enter').map((e) => e.targetId)).toEqual(['needs']);
    expect(probe.events('activate')).toHaveLength(0);
  });

  it('taps further apart than the debounce still each count', () => {
    render(<App />);
    const engine = probe.engine();
    goHome(engine);
    scanTo(engine, 'needs');
    advance(300);
    act(() => tapSwitchArea());
    advance(400);
    act(() => tapSwitchArea());
    expect(probe.events('activate')).toHaveLength(1);
    expect(sentence()).toHaveTextContent('I am thirsty');
  });
});

describe('scrolling keeps the whole highlight in sight', () => {
  it('scrolls without smooth motion, so the highlight is never half hidden mid-scroll', () => {
    const calls: unknown[] = [];
    const real = HTMLElement.prototype.scrollIntoView;
    HTMLElement.prototype.scrollIntoView = function (arg?: boolean | ScrollIntoViewOptions) {
      calls.push(arg);
    };
    try {
      render(<App />);
      const engine = probe.engine();
      goHome(engine);
      advance(3000);
      expect(calls.length).toBeGreaterThan(0);
      for (const c of calls) expect((c as ScrollIntoViewOptions).behavior ?? 'auto').toBe('auto');
    } finally {
      HTMLElement.prototype.scrollIntoView = real;
    }
  });

  it('leaves room for the 6 px outline, its 2 px offset and the slight growth', () => {
    render(<App />);
    goHome(probe.engine());
    const main = document.querySelector('main') as HTMLElement;
    expect(parseFloat(main.style.scrollPaddingBottom)).toBeGreaterThanOrEqual(27);
    expect(parseFloat(main.style.scrollPaddingTop)).toBeGreaterThanOrEqual(27);
  });
});

describe('caption', () => {
  it('does not show the spoken words twice: the sentence bar shows them as spoken', () => {
    render(<App />);
    const engine = probe.engine();
    goHome(engine);
    selectByScanning(engine, 'needs', 'i-am-thirsty');
    selectByScanning(engine, 'actions', 'speak');
    expect(caption()).toHaveTextContent('I am thirsty');
    expect(drawnText(caption())).not.toContain('I am thirsty');
    expect(sentence()).toHaveClass('is-spoken');
  });

  it('shows the caption again once the sentence changes after speaking', () => {
    render(<App />);
    const engine = probe.engine();
    goHome(engine);
    selectByScanning(engine, 'needs', 'i-am-thirsty');
    selectByScanning(engine, 'actions', 'speak');
    selectByScanning(engine, 'needs', 'i-am-hungry');
    expect(drawnText(caption())).toContain('I am thirsty');
    expect(sentence()).not.toHaveClass('is-spoken');
  });

  it('clears "Choose a phrase first" after about 3 seconds', () => {
    render(<App />);
    const engine = probe.engine();
    goHome(engine);
    selectByScanning(engine, 'actions', 'speak');
    expect(caption()).toHaveTextContent('Choose a phrase first');
    advance(3200);
    expect(caption().textContent).toBe('');
  });

  it('uses the base text size for the caption on phones and tablets', () => {
    expect(declared(rule('.caption', 'max-width: 1000px')?.body ?? '', 'font-size')).toBe('var(--base-size)');
  });

  it('reserves the caption height on wide screens, so rows never jump mid-scan', () => {
    const body = rule('.sentence-dock', 'min-width: 1001px')?.body ?? '';
    expect(declared(body, 'display')).toBe('grid');
    expect(declared(body, 'grid-template-rows')).toMatch(/minmax\(calc\(var\(--caption-size\)/);
  });
});

describe('phrase tiles', () => {
  it('lays the tiles out in an even grid with the icon above the text', () => {
    expect(declared(rule('.phrase-grid .scan-items')?.body ?? '', 'display')).toBe('grid');
    expect(declared(rule('.phrase-grid .scan-items')?.body ?? '', 'grid-template-columns')).toMatch(
      /repeat\(auto-fill,\s*minmax\(/,
    );
    expect(declared(rule('.phrase-grid .scan-item')?.body ?? '', 'flex-direction')).toBe('column');
    expect(declared(rule('.phrase-grid .scan-item')?.body ?? '', 'text-wrap')).toBe('balance');
  });

  it("puts the engine's step markers on their own row after the tiles", () => {
    const body = rule('.phrase-grid .scan-items')?.body ?? '';
    expect(declared(body, 'flex')).toMatch(/calc\(100%/);
  });

  it('starts every tile label with a capital letter', () => {
    render(<App />);
    goHome(probe.engine());
    for (const g of PHRASE_GROUPS) {
      for (const text of g.phrases) {
        const label = tileLabel(text);
        expect(label[0]).toBe(label[0].toUpperCase());
        expect(screen.getByRole('button', { name: label })).toBeInTheDocument();
      }
    }
  });

  it('keeps the spoken text as it was: a tile labelled "Happy" adds "happy"', () => {
    render(<App />);
    const engine = probe.engine();
    goHome(engine);
    selectByScanning(engine, 'feelings', 'happy');
    expect(sentence().textContent).toBe('happy');
  });
});

describe('start screen', () => {
  it('says how scanning works', () => {
    render(<App />);
    expect(START_HOW_TEXT).toBe('A highlight moves by itself. Press when it is on what you want.');
    expect(screen.getByText(START_HOW_TEXT)).toBeInTheDocument();
  });

  it('keeps room between the prototype note and the Start button', () => {
    const margin = declared(rule('.start-note')?.body ?? '', 'margin') ?? '';
    expect(parseFloat(margin.split(/\s+/)[2] ?? '0')).toBeGreaterThanOrEqual(16);
  });
});

describe('settings', () => {
  it('names its own pause item "Pause scanning now", so it is not mixed up with the pause step', () => {
    render(<App />);
    const engine = probe.engine();
    goHome(engine);
    selectByScanning(engine, 'actions', 'settings');
    expect(screen.getByRole('button', { name: 'Pause scanning now' })).toBeInTheDocument();
  });
});

describe('open group', () => {
  it('keeps the open-group look while the highlight is on a Back or Pause step, where nothing has focus', () => {
    const r = rules.find((x) => x.selectors.includes('.scan-group:has(> [data-scan-steps])') && x.media.length === 0);
    expect(r?.selectors).toContain('.scan-group:focus-within');
    expect(declared(r?.body ?? '', 'outline')).toMatch(/var\(--outline-width\)/);
  });
});
