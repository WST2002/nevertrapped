import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { App } from '../../src/App';
import { MONSTERS } from '../../src/monsters';
import type { MonsterDef } from '../../src/monsters';

const realRect = HTMLElement.prototype.getBoundingClientRect;
beforeAll(() => {
  HTMLElement.prototype.getBoundingClientRect = () =>
    ({ width: 100, height: 64, top: 0, left: 0, right: 100, bottom: 64, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
});
afterAll(() => {
  HTMLElement.prototype.getBoundingClientRect = realRect;
});
afterEach(() => {
  cleanup();
  document.body.innerHTML = '';
  delete window.__neverTrapped;
});

/** Structure of a Task_Copy DOM: scan ids/labels, hidden state and whether it sits inside a scan group. */
function describeDom(root: Element): unknown[] {
  return Array.from(root.querySelectorAll<HTMLElement>('[data-scan-group], [data-scan-id]')).map((el) => ({
    group: el.getAttribute('data-scan-group'),
    id: el.getAttribute('data-scan-id'),
    label: el.getAttribute('data-scan-label') ?? el.getAttribute('aria-label') ?? el.textContent,
    hidden: el.style.display === 'none' || el.hasAttribute('hidden') || el.hasAttribute('disabled'),
    inGroup: el.hasAttribute('data-scan-group') || el.closest('[data-scan-group]') !== null,
  }));
}

function describeSpec(spec: unknown): unknown {
  return JSON.parse(JSON.stringify(spec));
}

function expectedKind(m: MonsterDef) {
  return m.id === 'no-monster' ? 'control' : 'broken';
}

describe('Feature: monster-lab, Property 2: Chosen card determines the shown Variant', () => {
  it('**Validates: Requirements 1.4** the Task_Copy shows the chosen Monster\'s start Variant', () => {
    fc.assert(
      fc.property(fc.constantFrom(...MONSTERS), (monster) => {
        cleanup();
        document.body.innerHTML = '';
        delete window.__neverTrapped;
        const { container } = render(<App />);
        const card = container.querySelector<HTMLElement>(`.monster-card[aria-label="${monster.title}"]`);
        expect(card).not.toBeNull();
        act(() => {
          fireEvent.click(card!);
        });
        const shown = container.querySelector('[data-testid="task-copy"]')!;
        const fresh = monster.buildVariant(expectedKind(monster));
        expect(shown.firstElementChild).not.toBeNull();
        expect(describeDom(shown)).toEqual(describeDom(fresh.container));
        expect(shown.firstElementChild!.outerHTML).toBe(fresh.container.outerHTML);
        expect(describeSpec(fresh.spec)).toEqual(describeSpec(monster.buildVariant(expectedKind(monster)).spec));
        // No other Monster's Variant is shown.
        for (const other of MONSTERS) {
          if (other.id === monster.id) continue;
          const o = other.buildVariant(expectedKind(other));
          if (o.container.outerHTML !== fresh.container.outerHTML) {
            expect(shown.firstElementChild!.outerHTML).not.toBe(o.container.outerHTML);
          }
        }
      }),
      { numRuns: 100 },
    );
  });
});
