import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import fc from 'fast-check';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// Counts the runs that start. The run never finishes, so every extra release
// happens "while a run is already in progress".
const runs: Array<{ build: unknown }> = [];
vi.mock('../../src/ghost/ghostUser', async (orig) => {
  const real = await orig<typeof import('../../src/ghost/ghostUser')>();
  return {
    ...real,
    runGhost: (_engine: unknown, _screen: string, build: unknown) => {
      runs.push({ build });
      return new Promise(() => {});
    },
  };
});

import { App } from '../../src/App';
import { MONSTERS } from '../../src/monsters';

const realRect = HTMLElement.prototype.getBoundingClientRect;
beforeAll(() => {
  HTMLElement.prototype.getBoundingClientRect = () =>
    ({ width: 100, height: 64, top: 0, left: 0, right: 100, bottom: 64, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
});
afterAll(() => {
  HTMLElement.prototype.getBoundingClientRect = realRect;
});
beforeEach(() => {
  runs.length = 0;
});

describe('Feature: monster-lab, Property 4: Release starts exactly one run against the shown Variant', () => {
  /** Validates: Requirements 2.2, 2.4 */
  it('any number of extra releases during a run starts no further run', () => {
    const ids = MONSTERS.map((m) => m.id);
    fc.assert(
      fc.property(fc.constantFrom(...ids), fc.integer({ min: 1, max: 5 }), (id, extra) => {
        cleanup();
        delete (window as unknown as { __neverTrapped?: unknown }).__neverTrapped;
        document.body.innerHTML = '';
        runs.length = 0;
        const { container } = render(<App />);
        fireEvent.click(container.querySelector<HTMLElement>(`.monster-card[data-scan-id="monsters/${id}"]`)!);

        const shownBuild = (container.querySelector('[data-testid="task-copy"]') as HTMLElement).firstElementChild;
        fireEvent.click(screen.getByText('Release the ghost user'));
        for (let i = 0; i < extra; i++) fireEvent.click(screen.getByText('Release the ghost user'));

        expect(runs).toHaveLength(1);
        const started = runs[0].build as { container: HTMLElement };
        // The run targets the Variant that was shown at the first release.
        expect(container.querySelector('[data-testid="task-copy"]')!.contains(started.container)).toBe(true);
        // Same kind of Variant as was shown before the release (a fresh copy of it), and
        // it is still the one on screen after the extra releases.
        expect(shownBuild?.textContent).toBe(started.container.textContent);
        expect(container.querySelector('.monster-card[data-chosen="true"]')?.getAttribute('data-scan-id')).toBe(
          `monsters/${id}`,
        );
        expect(screen.getAllByText('The ghost user is trying the task')).toHaveLength(1);
        cleanup();
      }),
      { numRuns: 100 },
    );
  });
});
