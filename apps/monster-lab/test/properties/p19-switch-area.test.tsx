import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import fc from 'fast-check';
import { ScanEngine } from '@nevertrapped/scan-core';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../src/App';

// Feature: monster-lab, Property 19: Switch_Area taps register one press each
// **Validates: Requirements 10.6**

const realRect = HTMLElement.prototype.getBoundingClientRect;
beforeAll(() => {
  HTMLElement.prototype.getBoundingClientRect = () =>
    ({ width: 100, height: 64, top: 0, left: 0, right: 100, bottom: 64, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
});
afterAll(() => {
  HTMLElement.prototype.getBoundingClientRect = realRect;
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance', 'Date'] });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
  document.body.innerHTML = '';
  delete window.__neverTrapped;
});

describe('Feature: monster-lab, Property 19: Switch_Area taps register one press each', () => {
  it('N taps (pointerdown, each followed by its click) reach the Lab_Engine as exactly N presses', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(fc.integer({ min: 300, max: 1500 }), { minLength: 0, maxLength: 12 }),
        fc.boolean(),
        async (gaps, withClick) => {
          const pressSpy = vi.spyOn(ScanEngine.prototype, 'press');
          try {
            render(<App />);
            const area = screen.getByTestId('switch-area');
            for (const gap of gaps) {
              // Ghost and App-internal presses happen in timers or effects, so the presses
              // made synchronously by the tap are exactly the ones the tap registered.
              const before = pressSpy.mock.calls.length;
              fireEvent.pointerDown(area);
              expect(pressSpy.mock.calls.length - before).toBe(1);
              // A real tap also fires pointerup and a click; they must not count again.
              if (withClick) {
                fireEvent.pointerUp(area);
                fireEvent.click(area);
                expect(pressSpy.mock.calls.length - before).toBe(1);
              }
              await act(async () => {
                await vi.advanceTimersByTimeAsync(gap);
              });
            }
          } finally {
            cleanup();
            pressSpy.mockRestore();
            document.body.innerHTML = '';
            delete window.__neverTrapped;
          }
        },
      ),
      // Each run mounts the whole App and advances fake timers, so 50 runs keep the file well under a minute.
      { numRuns: 50 },
    );
  });
});

