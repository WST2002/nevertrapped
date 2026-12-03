import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import fc from 'fast-check';
import { ScanEngine } from '@nevertrapped/scan-core';
import { App } from '../../src/App';

let restoreRect: () => void;

beforeEach(() => {
  localStorage.clear();
  // jsdom has no layout, so scan-core would treat every item as hidden.
  const original = HTMLElement.prototype.getBoundingClientRect;
  HTMLElement.prototype.getBoundingClientRect = () =>
    ({ x: 0, y: 0, top: 0, left: 0, right: 100, bottom: 40, width: 100, height: 40, toJSON: () => ({}) }) as DOMRect;
  restoreRect = () => {
    HTMLElement.prototype.getBoundingClientRect = original;
  };
});

afterEach(() => {
  cleanup();
  restoreRect();
  vi.restoreAllMocks();
});

const configuredKey = fc.constantFrom(' ', 'Enter');
const pressedKey = fc.oneof(
  fc.constantFrom(' ', 'Enter'),
  fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz'.split('')),
);

describe('Feature: family-phone, Property 3: Only the configured Switch_Key is accepted', () => {
  // **Validates: Requirements 2.5**
  it('a press is accepted if and only if the pressed key equals the configured Switch_Key', () => {
    fc.assert(
      fc.property(configuredKey, pressedKey, (switchKey, pressed) => {
        const engine = new ScanEngine({ scanSpeedMs: 1000, switchKey, budget: 12, debounceMs: 0 });
        engine.start();
        try {
          const spy = vi.spyOn(engine, 'press');
          render(<App engine={engine} />);
          act(() => {
            fireEvent.keyDown(document, { key: pressed });
            fireEvent.keyUp(document, { key: pressed });
          });
          expect(spy.mock.calls.length > 0).toBe(pressed === switchKey);
          expect(spy.mock.calls.length).toBe(pressed === switchKey ? 1 : 0);
        } finally {
          cleanup();
          engine.destroy();
        }
      }),
      { numRuns: 100 },
    );
  });
});
