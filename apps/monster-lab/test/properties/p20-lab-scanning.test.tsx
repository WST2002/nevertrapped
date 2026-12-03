import { act, cleanup, fireEvent, render } from '@testing-library/react';
import fc from 'fast-check';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

// The Ghost_Run never finishes, so every sampled time point is "during a run".
vi.mock('../../src/ghost/ghostUser', async (orig) => {
  const real = await orig<typeof import('../../src/ghost/ghostUser')>();
  return { ...real, runGhost: () => new Promise(() => {}) };
});

import { App, RUN_TIMEOUT_MS } from '../../src/App';
import { MONSTERS } from '../../src/monsters';

// Feature: monster-lab, Property 20: Lab_Engine waits during a Ghost_Run, and the run always ends by itself
// **Validates: Requirements 10.7**

const LAB_SCAN_MS = 1000;

const realRect = HTMLElement.prototype.getBoundingClientRect;
beforeAll(() => {
  HTMLElement.prototype.getBoundingClientRect = () =>
    ({ width: 100, height: 64, top: 0, left: 0, right: 100, bottom: 64, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
});
afterAll(() => {
  HTMLElement.prototype.getBoundingClientRect = realRect;
});

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

describe('Feature: monster-lab, Property 20: Lab_Engine waits during a Ghost_Run, and the run always ends by itself', () => {
  it('presses during a run change nothing, and the Lab scans again when the run ends', async () => {
    const ids = MONSTERS.map((m) => m.id);
    await fc.assert(
      fc.asyncProperty(
        fc.constantFrom(...ids),
        // Chunks of generated length, each followed by a press or not; their total stays below the 60 s run guard.
        fc.array(fc.tuple(fc.integer({ min: 1, max: 1500 }), fc.boolean()), { minLength: 1, maxLength: 25 }),
        async (id, chunks) => {
          cleanup();
          delete window.__neverTrapped;
          document.body.innerHTML = '';
          vi.useFakeTimers({
            toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance', 'Date'],
          });
          try {
            render(<App />);
            const hook = () => window.__neverTrapped!;
            const press = async () => {
              fireEvent.keyDown(document, { key: ' ' });
              fireEvent.keyUp(document, { key: ' ' });
              await advance(300);
            };
            const waitFocus = async (target: string) => {
              for (let i = 0; i < 30 && hook().getFocusId() !== target; i++) await advance(500);
              expect(hook().getFocusId()).toBe(target);
            };
            await press(); // resume the Lab_Engine
            await waitFocus('monsters');
            await press();
            await waitFocus(`monsters/${id}`);
            await press(); // pick the card
            await waitFocus('release');
            await press();
            await waitFocus('release/release');
            await press(); // release the ghost user
            await advance(2 * LAB_SCAN_MS); // let the post-select pause finish

            const pressed = document.querySelector('.monster-card[data-scan-id="monsters/' + id + '"]')!;
            let elapsed = 0;
            for (const [chunk, withPress] of chunks) {
              if (elapsed + chunk + 300 > RUN_TIMEOUT_MS - 2000) break;
              await advance(chunk);
              elapsed += chunk;
              if (withPress) {
                await press();
                elapsed += 300;
              }
              expect(document.querySelector('[data-testid="running-note"]')).not.toBeNull();
              expect(hook().getState()).toBe('Paused');
              expect(pressed.textContent).toContain('Chosen');
            }
            // The run never finishes here, so the 60 s guard ends it and the Lab scans again.
            await advance(RUN_TIMEOUT_MS);
            expect(document.querySelector('[data-testid="running-note"]')).toBeNull();
            expect(document.querySelector('[data-testid="stopped-note"]')).not.toBeNull();
            expect(['ScanningGroups', 'ScanningItems']).toContain(hook().getState());
          } finally {
            cleanup();
            vi.useRealTimers();
            delete window.__neverTrapped;
          }
        },
      ),
      { numRuns: 100 },
    );
  }, 280_000);
});
