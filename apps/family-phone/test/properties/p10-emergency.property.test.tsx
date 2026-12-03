import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import fc from 'fast-check';
import { ScanEngine } from '@nevertrapped/scan-core';
import { App, NO_PHONE_TEXT } from '../../src/App';
import { STORAGE_KEY } from '../../src/settings/settingsStore';

const css = readFileSync(resolve(__dirname, '../../src/styles.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** Font size in px of the CSS rule for `.emergency-text`. */
function emergencyFontSizePx(): number {
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!m[1].split(',').some((s) => s.trim() === '.emergency-text')) continue;
    const size = /(?:^|[;\s])font-size\s*:\s*(\d+)px/.exec(m[2]);
    if (size) return Number(size[1]);
  }
  throw new Error('no px font-size for .emergency-text');
}

beforeEach(() => {
  localStorage.clear();
  const original = HTMLElement.prototype.getBoundingClientRect;
  HTMLElement.prototype.getBoundingClientRect = () =>
    ({ x: 0, y: 0, top: 0, left: 0, right: 100, bottom: 40, width: 100, height: 40, toJSON: () => ({}) }) as DOMRect;
  (globalThis as { __restoreRect?: () => void }).__restoreRect = () => {
    HTMLElement.prototype.getBoundingClientRect = original;
  };
});

afterEach(() => {
  cleanup();
  (globalThis as { __restoreRect?: () => void }).__restoreRect?.();
  localStorage.clear();
});

// A phone number is either empty/blank or has at least one digit, so a `tel:` link can be built.
const phoneChar = fc.constantFrom(...'0123456789+*#,; -().'.split(''));
const phoneArb = fc.oneof(
  fc.constantFrom('', ' ', '   '),
  fc.tuple(fc.array(phoneChar, { maxLength: 6 }), fc.constantFrom(...'0123456789'.split('')), fc.array(phoneChar, { maxLength: 6 })).map(
    ([a, d, b]) => [...a, d, ...b].join(''),
  ),
);
const nameArb = fc.string({ minLength: 0, maxLength: 20 });

function showEmergency(name: string, phone: string): ScanEngine {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ contactName: name, phoneNumber: phone }));
  const engine = new ScanEngine({ scanSpeedMs: 1000, switchKey: ' ', budget: 12, debounceMs: 0 });
  engine.start();
  render(<App engine={engine} />);
  act(() => engine.press());
  act(() => screen.getByText('Emergency contact').click());
  return engine;
}

describe('Property 10: Emergency_Screen renders the stored contact at readable size', () => {
  // Feature: family-phone, Property 10: Emergency_Screen renders the stored contact at readable size
  // Validates: Requirements 6.1, 6.2, 6.3
  it('shows the name, a tel: link or the fallback, all at 64px or more', () => {
    expect(emergencyFontSizePx()).toBeGreaterThanOrEqual(64);
    fc.assert(
      fc.property(nameArb, phoneArb, (name, phone) => {
        const engine = showEmergency(name, phone);
        try {
          const root = document.querySelector('[data-screen="emergency"]')!;
          expect(root).not.toBeNull();
          const texts = Array.from(root.querySelectorAll<HTMLElement>('.emergency-text'));
          const link = root.querySelector<HTMLAnchorElement>('a[href^="tel:"]');

          // Contact_Name is shown at the large size.
          expect(texts.some((el) => el.tagName === 'P' && el.textContent === name)).toBe(true);

          const trimmed = phone.trim();
          if (trimmed !== '') {
            const expected = `tel:${trimmed.replace(/[^\d+*#,;]/g, '')}`;
            expect(link).not.toBeNull();
            expect(link!.getAttribute('href')).toBe(expected);
            const prefix = name.trim() ? `Call ${name.trim()}: ` : 'Call ';
            expect(link!.textContent).toBe(`${prefix}${trimmed}`);
            expect(link!.hasAttribute('data-scan-id')).toBe(true);
            expect(link!.classList.contains('emergency-text')).toBe(true);
            expect(root.textContent).not.toContain(NO_PHONE_TEXT);
          } else {
            expect(link).toBeNull();
            expect(
              texts.some((el) => el.textContent === NO_PHONE_TEXT),
            ).toBe(true);
          }
          // Every one of those elements gets the 64px rule.
          expect(emergencyFontSizePx()).toBeGreaterThanOrEqual(64);
        } finally {
          cleanup();
          engine.destroy();
          localStorage.clear();
        }
      }),
      { numRuns: 100 },
    );
  });
});
