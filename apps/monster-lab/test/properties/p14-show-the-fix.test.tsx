import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import fc from 'fast-check';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildAutopsy, type AutopsyObservations } from '@nevertrapped/journeys/shared-core';

// The first run resolves trapped (with a real autopsy); later runs never finish.
const runs: Array<{ build: { container: HTMLElement } }> = [];
vi.mock('../../src/ghost/ghostUser', async (orig) => {
  const real = await orig<typeof import('../../src/ghost/ghostUser')>();
  return {
    ...real,
    runGhost: (_engine: unknown, _screen: string, build: { container: HTMLElement }) => {
      runs.push({ build });
      if (runs.length > 1) return new Promise(() => {});
      const autopsy = buildAutopsy({
        journeyName: 'Monster Lab',
        app: 'monster-lab',
        stepIndex: 1,
        step: { select: 'Speak' },
        selectFailure: { target: 'Speak', reason: 'hidden or disabled', pressesUsed: 12, pressBudget: 12 },
      } as unknown as AutopsyObservations);
      return Promise.resolve({ outcome: 'trapped', pressesUsed: 12, pressBudget: 12, autopsy });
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

/** Structure of a build: tags, text and state attributes. Ignores styling the Task_Copy panel adds. */
function signature(root: HTMLElement): string {
  return [root, ...Array.from(root.querySelectorAll('*'))]
    .map((el) => {
      const own = Array.from(el.childNodes)
        .filter((n) => n.nodeType === 3)
        .map((n) => n.textContent)
        .join('');
      const state = ['disabled', 'hidden', 'aria-hidden', 'role', 'tabindex']
        .filter((a) => el.hasAttribute(a))
        .join(',');
      return `${el.tagName}|${own}|${state}`;
    })
    .join('\n');
}

const FOUR = MONSTERS.filter((m) => m.id !== 'no-monster');

/** Requirement 7.4 to 7.7 wording, per Monster id. */
const WORDING: Record<string, RegExp[]> = {
  'surprise-popup': [/Back item/i, /phrase list/i],
  'hidden-button': [/Speak button/i, /shown instead of hidden/i],
  'focus-thief': [/Speak button/i, /inside a scan group/i],
  'endless-list': [/short groups/i, /fewer presses/i],
};

describe('Feature: monster-lab, Property 14: "Show the fix" swaps only the chosen Monster\'s own Fixed_Variant', () => {
  /** Validates: Requirements 7.2, 7.3, 7.4, 7.5, 7.6, 7.7 */
  it('shows that Monster\'s own fixed variant and fix note, and starts a run on it', async () => {
    expect(FOUR.map((m) => m.id).sort()).toEqual(Object.keys(WORDING).sort());
    await fc.assert(
      fc.asyncProperty(fc.constantFrom(...FOUR.map((m) => m.id)), async (id) => {
        cleanup();
        delete (window as unknown as { __neverTrapped?: unknown }).__neverTrapped;
        document.body.innerHTML = '';
        runs.length = 0;
        const monster = FOUR.find((m) => m.id === id)!;
        const { container } = render(<App />);
        fireEvent.click(container.querySelector<HTMLElement>(`.monster-card[data-scan-id="monsters/${id}"]`)!);
        fireEvent.click(screen.getByText('Release the ghost user'));
        await act(async () => {
          await Promise.resolve();
        });
        expect(screen.getByText(/USER TRAPPED/)).toBeInTheDocument();
        expect(runs).toHaveLength(1);

        fireEvent.click(screen.getByText('Show the fix'));

        // Result card is gone, a new run started on a build placed in the Task_Copy.
        expect(screen.queryByText(/USER TRAPPED/)).toBeNull();
        expect(runs).toHaveLength(2);
        const taskCopy = container.querySelector('[data-testid="task-copy"]') as HTMLElement;
        const started = runs[1].build.container;
        expect(taskCopy.contains(started)).toBe(true);

        // Own fixed variant: same markup as a fresh fixed build, unlike the broken one and
        // unlike every other Monster's fixed build.
        const fresh = monster.buildVariant('fixed').container;
        expect(signature(started)).toBe(signature(fresh));
        // (Some Monsters' fixed pages are legitimately identical markup, e.g. a shown Speak
        // button, so "not another Monster's variant" is checked through the Fix_Note below.)

        // Fix_Note: the Monster's own text, in the Req 7.4-7.7 wording, one line.
        const note = screen.getByTestId('fix-note').textContent ?? '';
        expect(note).toBe(monster.fixNote);
        for (const re of WORDING[id]!) expect(note).toMatch(re);
        expect(note).not.toContain('\n');
        for (const other of FOUR) {
          if (other.id !== id) expect(note).not.toBe(other.fixNote);
        }
        expect(screen.getByTestId('press-counter')).toHaveTextContent('Presses: 0 of 12');
        cleanup();
      }),
      { numRuns: 100 },
    );
  }, 120_000);
});
