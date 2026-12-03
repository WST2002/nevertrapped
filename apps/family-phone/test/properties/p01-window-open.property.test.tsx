import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import fc from 'fast-check';
import { ScanEngine } from '@nevertrapped/scan-core';
import { App } from '../../src/App';
import { DEFAULT_SETTINGS, saveSettings } from '../../src/settings/settingsStore';

let engine: ScanEngine;
let restoreRect: () => void;
let openSpy: MockInstance<typeof window.open>;
let fetchSpy: ReturnType<typeof vi.fn>;
let xhrSpy: MockInstance<typeof XMLHttpRequest.prototype.open>;
let originalFetch: typeof globalThis.fetch | undefined;

beforeEach(() => {
  localStorage.clear();
  // jsdom has no layout, so scan-core would treat every item as hidden.
  const original = HTMLElement.prototype.getBoundingClientRect;
  HTMLElement.prototype.getBoundingClientRect = () =>
    ({ x: 0, y: 0, top: 0, left: 0, right: 100, bottom: 40, width: 100, height: 40, toJSON: () => ({}) }) as DOMRect;
  restoreRect = () => {
    HTMLElement.prototype.getBoundingClientRect = original;
  };
  openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);
  originalFetch = globalThis.fetch;
  fetchSpy = vi.fn(() => Promise.reject(new Error('network is not allowed in this test')));
  globalThis.fetch = fetchSpy as unknown as typeof globalThis.fetch;
  xhrSpy = vi.spyOn(XMLHttpRequest.prototype, 'open').mockImplementation(() => undefined);
});

afterEach(() => {
  cleanup();
  engine?.destroy();
  localStorage.clear();
  restoreRect();
  openSpy.mockRestore();
  xhrSpy.mockRestore();
  if (originalFetch) globalThis.fetch = originalFetch;
  else delete (globalThis as { fetch?: unknown }).fetch;
});

function startApp() {
  engine = new ScanEngine({ scanSpeedMs: 1000, switchKey: ' ', budget: 12 });
  engine.start();
  render(<App engine={engine} />);
  act(() => engine.press()); // Start_Screen -> Home_Screen
}

function click(scanId: string): boolean {
  const el = document.querySelector<HTMLElement>(`[data-scan-id="${scanId}"]`);
  if (!el) return false;
  act(() => el.click());
  return true;
}

function runOnce(contactName: string, callLink: string) {
  saveSettings({ ...DEFAULT_SETTINGS, contactName, callLink });
  startApp();

  // Every action other than "Call now" never calls window.open.
  expect(click('actions/call')).toBe(true); // opens the dialog
  expect(openSpy).not.toHaveBeenCalled();

  if (callLink !== '') {
    expect(click('main/call-now')).toBe(true);
    expect(openSpy).toHaveBeenCalledTimes(1);
    expect(openSpy.mock.calls[0][0]).toBe(callLink);
  } else {
    expect(document.querySelector('[data-scan-id="main/call-now"]')).toBeNull();
    expect(openSpy).not.toHaveBeenCalled();
  }
  expect(fetchSpy).not.toHaveBeenCalled();
  expect(xhrSpy).not.toHaveBeenCalled();

  cleanup();
  engine.destroy();
  openSpy.mockClear();

  // Fresh app: the other actions never call window.open.
  startApp();
  for (const id of ['actions/music', 'actions/emergency', 'settings/settings']) {
    expect(click(id)).toBe(true);
    click('main/home');
  }
  expect(openSpy).not.toHaveBeenCalled();
  expect(fetchSpy).not.toHaveBeenCalled();
  expect(xhrSpy).not.toHaveBeenCalled();
}

describe('family-phone properties', () => {
  // Feature: family-phone, Property 1: Only window.open is ever called to reach the Call_Link
  // **Validates: Requirements 1.4, 4.3**
  it('Property 1: only window.open is ever called to reach the Call_Link', () => {
    fc.assert(
      fc.property(
        fc.string({ maxLength: 20 }),
        fc.oneof(fc.constant(''), fc.string({ maxLength: 60 }), fc.webUrl()),
        (contactName, callLink) => {
          try {
            runOnce(contactName, callLink);
          } finally {
            cleanup();
            engine?.destroy();
            localStorage.clear();
            openSpy.mockClear();
            fetchSpy.mockClear();
            xhrSpy.mockClear();
          }
        },
      ),
      { numRuns: 100 },
    );
  });
});
