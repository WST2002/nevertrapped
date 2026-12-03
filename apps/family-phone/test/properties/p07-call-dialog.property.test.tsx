import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import fc from 'fast-check';
import { ScanEngine } from '@nevertrapped/scan-core';
import { App, NO_CALL_LINK_TEXT } from '../../src/App';
import { STORAGE_KEY } from '../../src/settings/settingsStore';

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
  restoreRect();
  localStorage.clear();
});

function openDialog(contactName: string, callLink: string): { text: string; labels: string[] } {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ contactName, callLink }));
  const engine = new ScanEngine({ scanSpeedMs: 1000, switchKey: ' ', budget: 12, debounceMs: 0 });
  engine.start();
  try {
    render(<App engine={engine} />);
    act(() => engine.press());
    act(() => screen.getByText('Video call family').click());
    const dialog = screen.getByRole('dialog');
    const text = dialog.querySelector('.dialog-text')?.textContent ?? '';
    // Back is an engine-owned item with no element, so read the dialog's scan tree.
    const tree = engine.getTree();
    const labels = (tree?.groups ?? [])
      .flatMap((g) => g.items)
      .filter((i) => i.kind !== 'pause')
      .map((i) => (i.kind === 'back' ? 'Back' : (i.element?.textContent ?? '').trim()));
    return { text, labels };
  } finally {
    cleanup();
    engine.destroy();
    localStorage.clear();
  }
}

describe('Property 7: Call_Dialog renders the correct branch for any stored link', () => {
  // Feature: family-phone, Property 7: Call_Dialog renders the correct branch for any stored link
  // Validates: Requirements 4.2, 4.4
  it('shows the call question with Call now and Back for a link, else the fallback with only Back', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 30 }), fc.string({ maxLength: 40 }), (contactName, callLink) => {
        const { text, labels } = openDialog(contactName, callLink);
        if (callLink !== '') {
          expect(text).toBe(`Call ${contactName} now?`);
          expect(labels).toContain('Call now');
          expect(labels).toContain('Back');
        } else {
          expect(text).toBe(NO_CALL_LINK_TEXT);
          expect(labels).not.toContain('Call now');
          expect(labels).toContain('Back');
        }
        expect(labels.filter((l) => l === 'Back')).toHaveLength(1);
      }),
      { numRuns: 100 },
    );
  });

  it('covers the empty link explicitly', () => {
    const { text, labels } = openDialog('Asha', '');
    expect(text).toBe(NO_CALL_LINK_TEXT);
    expect(labels.filter((l) => l !== 'Back')).toEqual([]);
  });
});
