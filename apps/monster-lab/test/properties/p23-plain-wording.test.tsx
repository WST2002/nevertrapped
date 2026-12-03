import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import fc from 'fast-check';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { buildAutopsy } from '@nevertrapped/journeys/shared-core';

// 'pending' never resolves (a running or stopped run); anything else resolves as the run result.
let nextResult: unknown;
vi.mock('../../src/ghost/ghostUser', async (orig) => {
  const real = await orig<typeof import('../../src/ghost/ghostUser')>();
  return { ...real, runGhost: () => (nextResult === 'pending' ? new Promise(() => {}) : Promise.resolve(nextResult)) };
});

import { App, RUN_TIMEOUT_MS } from '../../src/App';
import { MONSTERS } from '../../src/monsters';

const realRect = HTMLElement.prototype.getBoundingClientRect;
beforeAll(() => {
  HTMLElement.prototype.getBoundingClientRect = () =>
    ({ width: 100, height: 64, top: 0, left: 0, right: 100, bottom: 64, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
});
afterAll(() => {
  HTMLElement.prototype.getBoundingClientRect = realRect;
});

const trapped = (n: number, target: string) => ({
  outcome: 'trapped' as const,
  pressesUsed: n,
  pressBudget: 12,
  autopsy: buildAutopsy({
    journeyName: 'Say I am thirsty',
    app: 'monster-lab',
    stepIndex: 1,
    step: { select: target },
    screenId: 'home',
    selectFailure: { target, reason: 'hidden or disabled', pressesUsed: n, pressBudget: 12 },
  }),
});
const escaped = (n: number) => ({ outcome: 'escaped' as const, pressesUsed: n, pressBudget: 12 });

const BANNED = [/ScanItem/i, /ScanGroup/i, /ScanRoot/i, /invariant/i, /property-based/i, /autopsy/i, /undefined/, /\bnull\b/, /\bNaN\b/, /\[object Object\]/];
const CAMEL = /\b[a-z]+[A-Z][A-Za-z]*\b/;
// Trap_Report values that are ids or raw data, not sentences.
const DATA_FIELDS = ['step', 'screenId', 'lastHighlightedGroupId', 'lastHighlightedItemId', 'target', 'changedFiles', 'journeyName', 'app'];

/** Visible text and aria-labels, without Trap_Report field labels and id-valued fields. */
function visibleStrings(root: HTMLElement): string[] {
  const clone = root.cloneNode(true) as HTMLElement;
  clone.querySelectorAll('dt').forEach((n) => n.remove());
  DATA_FIELDS.forEach((f) => clone.querySelectorAll(`[data-field="${f}"]`).forEach((n) => n.remove()));
  const out: string[] = [];
  const walker = document.createTreeWalker(clone, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const t = (n.textContent ?? '').trim();
    if (t) out.push(t);
  }
  clone.querySelectorAll('[aria-label],[title],[alt]').forEach((el) => {
    for (const a of ['aria-label', 'title', 'alt']) {
      const v = el.getAttribute(a);
      if (v) out.push(v);
    }
  });
  return out;
}

type Phase = 'picking' | 'chosen' | 'running' | 'trapped' | 'escaped' | 'stopped';

describe('Feature: monster-lab, Property 23: No developer jargon reaches the visitor', () => {
  /** Validates: Requirements 11.7 */
  it('visible text and aria-labels contain no developer words in any phase', async () => {
    const ids = MONSTERS.map((m) => m.id);
    await fc.assert(
      fc.asyncProperty(
        fc.constantFrom<Phase>('picking', 'chosen', 'running', 'trapped', 'escaped', 'stopped'),
        fc.constantFrom(...ids),
        fc.integer({ min: 0, max: 12 }),
        fc.constantFrom('Speak', 'Call', 'Home', 'Back'),
        async (phase, id, n, target) => {
          cleanup();
          delete (window as unknown as { __neverTrapped?: unknown }).__neverTrapped;
          document.body.innerHTML = '';
          nextResult = phase === 'trapped' ? trapped(n, target) : phase === 'escaped' ? escaped(n) : 'pending';
          const fake = phase === 'stopped';
          if (fake) vi.useFakeTimers();
          try {
            const { container } = render(<App />);
            if (phase !== 'picking') {
              fireEvent.click(container.querySelector<HTMLElement>(`.monster-card[data-scan-id="monsters/${id}"]`)!);
            }
            if (phase === 'running' || phase === 'trapped' || phase === 'escaped' || phase === 'stopped') {
              fireEvent.click(screen.getByText('Release the ghost user'));
            }
            if (phase === 'trapped') await waitFor(() => expect(screen.getByTestId('trap-report-card')).toBeTruthy());
            if (phase === 'escaped') await waitFor(() => expect(screen.getByTestId('escaped-card')).toBeTruthy());
            if (phase === 'stopped') {
              act(() => {
                vi.advanceTimersByTime(RUN_TIMEOUT_MS + 1);
              });
              expect(screen.getByTestId('stopped-note')).toBeTruthy();
            }
            for (const s of visibleStrings(container)) {
              for (const re of BANNED) expect(s, `phase ${phase}`).not.toMatch(re);
              expect(s, `phase ${phase}`).not.toMatch(CAMEL);
            }
          } finally {
            cleanup();
            if (fake) vi.useRealTimers();
          }
        },
      ),
      { numRuns: 100 },
    );
  });
});
