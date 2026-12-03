import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import fc from 'fast-check';
import { ScanEngine } from '@nevertrapped/scan-core';
import { App, NO_CALL_LINK_TEXT, NO_PHONE_TEXT, callQuestion, callingText } from '../../src/App';
import { appEventLog } from '../../src/eventLog';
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
  vi.spyOn(window, 'open').mockImplementation(() => null);
});

afterEach(() => {
  cleanup();
  restoreRect();
  vi.restoreAllMocks();
  localStorage.clear();
});

const nameArb = fc.string({ maxLength: 20 });
const phoneChar = fc.constantFrom(...'0123456789+*#,; -().'.split(''));
const phoneArb = fc.oneof(
  fc.constantFrom('', ' ', '   '),
  fc
    .tuple(fc.array(phoneChar, { maxLength: 6 }), fc.constantFrom(...'0123456789'.split('')), fc.array(phoneChar, { maxLength: 6 }))
    .map(([a, d, b]) => [...a, d, ...b].join('')),
);
const linkArb = fc.string({ maxLength: 40 });

/** Texts logged since `start`, in order. */
function loggedSince(start: number): string[] {
  return appEventLog.getEvents().slice(start).map((e) => e.text);
}

function withApp(settings: Record<string, string>, run: (engine: ScanEngine, start: number) => void): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  const engine = new ScanEngine({ scanSpeedMs: 1000, switchKey: ' ', budget: 12, debounceMs: 0 });
  engine.start();
  const start = appEventLog.getEvents().length;
  try {
    render(<App engine={engine} />);
    act(() => engine.press());
    run(engine, start);
  } finally {
    cleanup();
    engine.destroy();
    localStorage.clear();
  }
}

describe('Property 14: Dynamic screen text is both logged and visible', () => {
  // Feature: family-phone, Property 14: Dynamic screen text is both logged and visible
  // Validates: Requirements 10.2, 10.3, 10.5, 10.6
  it('Call_Dialog text is in the log and on the page', () => {
    fc.assert(
      fc.property(nameArb, linkArb, (contactName, callLink) => {
        withApp({ contactName, callLink }, (_engine, start) => {
          act(() => screen.getByText('Video call family').click());
          const expected = callLink !== '' ? callQuestion(contactName) : NO_CALL_LINK_TEXT;
          const shown = screen.getByRole('dialog').querySelector('.dialog-text')?.textContent;
          expect(shown).toBe(expected);
          expect(document.body.textContent).toContain(expected);
          expect(loggedSince(start)).toContain(expected);
        });
      }),
      { numRuns: 100 },
    );
  });

  it('Call_Screen text is in the log and on the page', () => {
    fc.assert(
      fc.property(nameArb, linkArb.filter((l) => l !== ''), (contactName, callLink) => {
        withApp({ contactName, callLink }, (_engine, start) => {
          act(() => screen.getByText('Video call family').click());
          act(() => screen.getByText('Call now').click());
          const expected = callingText(contactName);
          expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(expected);
          expect(document.body.textContent).toContain(expected);
          expect(loggedSince(start)).toContain(expected);
        });
      }),
      { numRuns: 100 },
    );
  });

  it('Emergency_Screen text is in the log and on the page', () => {
    fc.assert(
      fc.property(nameArb, phoneArb, (contactName, phoneNumber) => {
        withApp({ contactName, phoneNumber }, (_engine, start) => {
          act(() => screen.getByText('Emergency contact').click());
          const phone = phoneNumber.trim();
          const body = document.body.textContent ?? '';
          const log = loggedSince(start);
          if (phone !== '') {
            const expected = `${contactName} ${phone}`;
            expect(body).toContain(contactName);
            expect(body).toContain(phone);
            expect(log).toContain(expected);
          } else {
            expect(body).toContain(NO_PHONE_TEXT);
            expect(body).toContain(contactName);
            expect(log).toContain(NO_PHONE_TEXT);
          }
        });
      }),
      { numRuns: 100 },
    );
  });
});
