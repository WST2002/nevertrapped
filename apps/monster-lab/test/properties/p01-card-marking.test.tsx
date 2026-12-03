import { cleanup, fireEvent, render } from '@testing-library/react';
import fc from 'fast-check';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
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

const css = readFileSync(resolve(__dirname, '../../src/theme.css'), 'utf8');

describe('Feature: monster-lab, Property 1: Choosing a card marks only that card', () => {
  it('the chosen outline rule is a thick border keyed on data-chosen', () => {
    const rule = /\.monster-card\[data-chosen='true'\]\s*{[^}]*border:\s*var\(--outline-width\)/.exec(css);
    expect(rule).not.toBeNull();
    const width = /--outline-width:\s*(\d+)px/.exec(css);
    expect(Number(width?.[1])).toBeGreaterThanOrEqual(4);
  });

  /** Validates: Requirements 1.3 */
  it('after each selection exactly the last-clicked card is chosen', () => {
    const ids = MONSTERS.map((m) => m.id);
    fc.assert(
      fc.property(fc.array(fc.constantFrom(...ids), { minLength: 1, maxLength: 6 }), (picks) => {
        cleanup();
        document.body.innerHTML = '';
        const { container } = render(<App />);
        const card = (id: string) =>
          container.querySelector<HTMLElement>(`.monster-card[data-scan-id="monsters/${id}"]`)!;
        for (const id of picks) {
          fireEvent.click(card(id));
          for (const other of ids) {
            const el = card(other);
            const isChosen = other === id;
            expect(el.getAttribute('data-chosen')).toBe(isChosen ? 'true' : 'false');
            expect(el.getAttribute('aria-pressed')).toBe(isChosen ? 'true' : 'false');
            expect(el.querySelector('.monster-card-chosen')?.textContent ?? null).toBe(isChosen ? 'Chosen' : null);
          }
          expect(container.querySelectorAll('.monster-card[data-chosen="true"]')).toHaveLength(1);
          expect(container.querySelectorAll('.monster-card-chosen')).toHaveLength(1);
        }
        cleanup();
      }),
      { numRuns: 100 },
    );
  });
});
