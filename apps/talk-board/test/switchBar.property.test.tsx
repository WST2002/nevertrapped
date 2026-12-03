import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import fc from 'fast-check';
import { ScanEngine } from '@nevertrapped/scan-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SwitchArea, FLASH_MS } from '../src/components/SwitchArea';
import { parseRules, readCss } from './cssRules';

const NUM_RUNS = 8;
const keyArb = fc.constantFrom(' ', 'Enter');
const nameOf = (key: string) => (key === ' ' ? 'SPACE' : 'ENTER');

let engines: ScanEngine[] = [];
const realRect = HTMLElement.prototype.getBoundingClientRect;

beforeEach(() => {
  // jsdom has no layout, so scan-core would treat every element as hidden.
  HTMLElement.prototype.getBoundingClientRect = () =>
    ({ x: 0, y: 0, top: 0, left: 0, right: 100, bottom: 40, width: 100, height: 40, toJSON: () => ({}) }) as DOMRect;
});
function makeEngine(key: string): ScanEngine {
  const e = new ScanEngine({ scanSpeedMs: 1000, switchKey: key, budget: 12, debounceMs: 0 });
  engines.push(e);
  return e;
}

afterEach(() => {
  cleanup();
  engines.forEach((e) => e.destroy());
  engines = [];
  HTMLElement.prototype.getBoundingClientRect = realRect;
  vi.useRealTimers();
});

describe('switch bar (Talk Board)', () => {
  /**
   * Feature: ui-polish-pass, Property 7.
   * **Validates: Requirements 6.1, 6.2, 6.3, 6.7, 7.3, 7.4**
   */
  it('is fixed to the bottom in CSS and labeled for the active key', () => {
    const rules = parseRules(readCss('../src/theme.css'));
    const bar = rules.filter((r) => r.selectors.includes('.switch-area') && r.media.length === 0);
    const body = bar.map((r) => r.body).join(';');
    expect(body).toMatch(/position\s*:\s*fixed/);
    expect(body).toMatch(/bottom\s*:\s*0/);

    fc.assert(
      fc.property(keyArb, fc.constantFrom('start', 'bar'), fc.boolean(), (key, variant, paused) => {
        cleanup();
        const engine = makeEngine(key);
        // A real one-button home screen so the engine can actually scan.
        const group = document.createElement('div');
        const button = document.createElement('button');
        group.appendChild(button);
        document.body.appendChild(group);
        engine.setTree({ screenId: 'home', isHome: true, groups: [{ id: 'g', element: group, items: [{ id: 'b', element: button }] }] });
        engine.start();
        engine.press(); // the first press resumes: scanning runs
        expect(engine.getState()).toBe('ScanningGroups');
        if (paused) engine.pause();
        render(<SwitchArea variant={variant as 'start' | 'bar'} onPress={() => {}} engine={engine} />);
        const text = screen.getByTestId('switch-area').textContent;
        if (variant === 'start') expect(text).toBe(`Press ${nameOf(key)} or tap here to start`);
        else if (paused) expect(text).toBe('Scanning is paused. Press to start again.');
        else expect(text).toBe(`Tap here or press ${nameOf(key)}`);
        cleanup();
        group.remove();
      }),
      { numRuns: NUM_RUNS },
    );
  });

  /**
   * Feature: ui-polish-pass, Property 8.
   * **Validates: Requirements 6.4, 6.5**
   */
  it('a pointer press calls the handler once and flashes; a switch key flashes too', () => {
    fc.assert(
      fc.property(keyArb, fc.constantFrom('start', 'bar'), (key, variant) => {
        vi.useFakeTimers();
        cleanup();
        const engine = makeEngine(key);
        const onPress = vi.fn();
        render(<SwitchArea variant={variant as 'start' | 'bar'} onPress={onPress} engine={engine} />);
        const area = screen.getByTestId('switch-area');

        act(() => {
          fireEvent.pointerDown(area);
        });
        expect(onPress).toHaveBeenCalledTimes(1);
        expect(area.classList.contains('is-pressed')).toBe(true);
        act(() => {
          vi.advanceTimersByTime(FLASH_MS + 1);
        });
        expect(area.classList.contains('is-pressed')).toBe(false);

        act(() => {
          fireEvent.keyDown(document, { key });
        });
        expect(area.classList.contains('is-pressed')).toBe(true);
        act(() => {
          vi.advanceTimersByTime(FLASH_MS + 1);
        });
        expect(area.classList.contains('is-pressed')).toBe(false);
        cleanup();
        vi.useRealTimers();
      }),
      { numRuns: NUM_RUNS },
    );
  });
});


