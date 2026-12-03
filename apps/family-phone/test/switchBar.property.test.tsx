import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import fc from 'fast-check';
import { ScanEngine } from '@nevertrapped/scan-core';
import { App } from '../src/App';

const NUM_RUNS = 8;
const keyArb = fc.constantFrom(' ', 'Enter');
const nameOf = (key: string) => (key === ' ' ? 'SPACE' : 'ENTER');

let engine: ScanEngine;
let restoreRect: () => void;

beforeEach(() => {
  localStorage.clear();
  const original = HTMLElement.prototype.getBoundingClientRect;
  HTMLElement.prototype.getBoundingClientRect = () =>
    ({ x: 0, y: 0, top: 0, left: 0, right: 100, bottom: 40, width: 100, height: 40, toJSON: () => ({}) }) as DOMRect;
  restoreRect = () => {
    HTMLElement.prototype.getBoundingClientRect = original;
  };
});

afterEach(() => {
  cleanup();
  engine?.destroy();
  restoreRect();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

type Place = 'start' | 'home' | 'music' | 'emergency' | 'settings' | 'call-dialog';
const allPlaces: Place[] = ['start', 'home', 'music', 'emergency', 'settings', 'call-dialog'];
// Places where one press does not change screen, so the same bar stays mounted.
const stablePlaces: Place[] = ['home', 'music', 'emergency', 'settings'];

function setup(key: string, place: Place): void {
  engine = new ScanEngine({ scanSpeedMs: 1000, switchKey: key, budget: 12, debounceMs: 0 });
  engine.start();
  render(<App engine={engine} />);
  if (place === 'start') return;
  act(() => engine.press());
  if (place === 'home') return;
  if (place === 'music') act(() => screen.getByText('Calm music').click());
  else if (place === 'emergency') act(() => screen.getByText('Emergency contact').click());
  else if (place === 'settings') act(() => screen.getByText('Settings').click());
  else act(() => screen.getByText('Video call family').click());
}

describe('switch bar (Family Phone)', () => {
  /**
   * Feature: ui-polish-pass, Property 7.
   * **Validates: Requirements 6.1, 6.2, 6.3, 6.7, 7.3, 7.4**
   */
  it('is fixed to the bottom in CSS and labeled for the active key on every screen', () => {
    const css = readFileSync(resolve(__dirname, '../src/styles.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const block = /\n\.switch-area\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(block).toMatch(/position\s*:\s*fixed/);
    expect(block).toMatch(/bottom\s*:\s*0/);

    fc.assert(
      fc.property(keyArb, fc.constantFrom(...allPlaces), (key, place) => {
        setup(key, place);
        const areas = screen.getAllByTestId('switch-area');
        expect(areas).toHaveLength(1);
        const text = areas[0].textContent;
        if (place === 'start') expect(text).toBe(`Press ${nameOf(key)} or tap here to start`);
        else expect(text).toBe(`Press ${nameOf(key)} or tap here`);
        cleanup();
        engine.destroy();
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('shows the paused wording instead while scanning is paused', () => {
    fc.assert(
      fc.property(keyArb, (key) => {
        setup(key, 'home');
        act(() => engine.pause());
        expect(screen.getByTestId('switch-area').textContent).toBe('Scanning is paused. Press to start again.');
        cleanup();
        engine.destroy();
      }),
      { numRuns: 4 },
    );
  });

  /**
   * Feature: ui-polish-pass, Property 8.
   * **Validates: Requirements 6.4, 6.5**
   */
  it('a tap runs engine.press once, like the key, and both flash', () => {
    fc.assert(
      fc.property(keyArb, fc.constantFrom(...stablePlaces), (key, place) => {
        setup(key, place);
        const spy = vi.spyOn(engine, 'press');
        const area = screen.getByTestId('switch-area');

        act(() => {
          fireEvent.click(area);
        });
        expect(spy).toHaveBeenCalledTimes(1);
        expect(screen.getByTestId('switch-area').classList.contains('is-pressed')).toBe(true);

        cleanup();
        engine.destroy();
        setup(key, place);
        const keySpy = vi.spyOn(engine, 'press');
        act(() => {
          fireEvent.keyDown(document, { key });
        });
        expect(keySpy).toHaveBeenCalledTimes(1);
        expect(screen.getByTestId('switch-area').classList.contains('is-pressed')).toBe(true);
        cleanup();
        engine.destroy();
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
