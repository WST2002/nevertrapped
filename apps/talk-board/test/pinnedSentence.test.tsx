/**
 * On a phone the sentence and the spoken words stay pinned at the top, and the
 * highlighted item is never hidden under them or under the switch bar.
 */
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { parseRules, readCss, declared, px } from './cssRules';
import { goHome, probeEngine, selectByScanning, stubLayout, useScanTimers, type EngineProbe } from './helpers';

const rules = parseRules(readCss('../src/theme.css'));
const NARROW = '(max-width: 1000px)';

function narrowRule(selector: string) {
  return rules.find((r) => r.selectors.includes(selector) && r.media.includes(NARROW));
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('sentence and spoken words stay in sight', () => {
  let probe: EngineProbe;
  let restoreLayout: () => void;

  beforeEach(() => {
    localStorage.clear();
    restoreLayout = stubLayout();
    useScanTimers();
    probe = probeEngine();
  });

  afterEach(() => {
    probe.restore();
    restoreLayout();
  });

  it('shows the spoken caption right under the sentence bar, in one pinned block', () => {
    render(<App />);
    const engine = probe.engine();
    goHome(engine);
    selectByScanning(engine, 'needs', 'i-am-thirsty');
    selectByScanning(engine, 'actions', 'speak');
    const sentence = screen.getByTestId('sentence');
    const caption = screen.getByTestId('caption');
    expect(caption).toHaveTextContent('I am thirsty');
    const dock = sentence.closest('[data-pinned]');
    expect(dock).not.toBeNull();
    expect(caption.closest('[data-pinned]')).toBe(dock);
    expect(sentence.nextElementSibling).toBe(caption);
  });

  it('pins the sentence block to the top of the content on narrow screens', () => {
    expect(declared(narrowRule('.sentence-dock')?.body ?? '', 'position')).toBe('sticky');
    expect(declared(narrowRule('.sentence-dock')?.body ?? '', 'top')).toBeDefined();
    // The wrapper must not limit how far the pinned block can stick.
    expect(declared(narrowRule('.home-top')?.body ?? '', 'display')).toBe('contents');
  });

  it('pins the Settings title on narrow screens', () => {
    const rule = rules.find(
      (r) => r.selectors.includes(".shell[data-screen='settings'] .content > h1") && r.media.includes(NARROW),
    );
    expect(declared(rule?.body ?? '', 'position')).toBe('sticky');
  });

  it('keeps the highlighted item clear of the pinned block and the switch bar', () => {
    render(<App />);
    const engine = probe.engine();
    goHome(engine);
    const main = document.querySelector('main')!;
    const dock = document.querySelector<HTMLElement>('[data-pinned]')!;
    // jsdom loads no style sheet, so give the block the pinned position the phone CSS gives it.
    dock.style.position = 'sticky';
    Object.defineProperty(dock, 'offsetHeight', { configurable: true, value: 120 });
    act(() => {
      window.dispatchEvent(new Event('resize'));
    });
    expect(px(main.style.scrollPaddingTop)).toBeGreaterThanOrEqual(120);
    expect(px(main.style.scrollPaddingBottom)).toBeGreaterThan(0);
  });
});
