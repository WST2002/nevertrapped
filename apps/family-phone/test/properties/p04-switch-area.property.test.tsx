import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import fc from 'fast-check';
import { ScanEngine } from '@nevertrapped/scan-core';
import { App } from '../../src/App';
import { STORAGE_KEY } from '../../src/settings/settingsStore';

const css = readFileSync(resolve(__dirname, '../../src/styles.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

function rule(selector: string): string {
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (m[1].split(',').map((s) => s.trim()).includes(selector)) return m[2];
  }
  throw new Error(`no rule for ${selector}`);
}

type Place = 'start' | 'home' | 'call-screen' | 'music' | 'emergency' | 'settings' | 'call-dialog';
const places: Place[] = ['start', 'home', 'call-screen', 'music', 'emergency', 'settings', 'call-dialog'];

let engine: ScanEngine;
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
  engine?.destroy();
  restoreRect();
  localStorage.clear();
  vi.restoreAllMocks();
});

function goTo(place: Place): void {
  if (place === 'call-screen') {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ callLink: 'https://example.com/meet' }));
    vi.spyOn(window, 'open').mockImplementation(() => null);
  }
  engine = new ScanEngine({ scanSpeedMs: 1000, switchKey: ' ', budget: 12, debounceMs: 0 });
  engine.start();
  render(<App engine={engine} />);
  if (place === 'start') return;
  act(() => engine.press());
  if (place === 'home') return;
  if (place === 'music') act(() => (document.evaluate("//*[text()='Calm music']", document, null, 9, null).singleNodeValue as HTMLElement).click());
  else if (place === 'emergency') act(() => (document.evaluate("//*[text()='Emergency contact']", document, null, 9, null).singleNodeValue as HTMLElement).click());
  else if (place === 'settings') act(() => (document.evaluate("//*[text()='Settings']", document, null, 9, null).singleNodeValue as HTMLElement).click());
  else {
    act(() => (document.evaluate("//*[text()='Video call family']", document, null, 9, null).singleNodeValue as HTMLElement).click());
    if (place === 'call-screen') act(() => (document.evaluate("//*[text()='Call now']", document, null, 9, null).singleNodeValue as HTMLElement).click());
  }
}

describe('Property 4: Switch_Area exists, is sized, and is outside every scan group, on every screen', () => {
  // Feature: family-phone, Property 4: Switch_Area exists, is sized, and is outside every scan group, on every screen
  // **Validates: Requirements 2.6, 2.7, 2.8, 8.6**
  it('holds for every screen and dialog', () => {
    fc.assert(
      fc.property(fc.constantFrom(...places), (place) => {
        try {
          goTo(place);
          const areas = document.querySelectorAll('[data-testid="switch-area"]');
          expect(areas).toHaveLength(1);
          const area = areas[0];
          expect(area.closest('[data-scan-group]')).toBeNull();
          expect(area.closest('[data-scan-id]')).toBeNull();
          expect(area.querySelector('[data-scan-id]')).toBeNull();
          expect(area.querySelector('[data-scan-group]')).toBeNull();
          // Sizing via the CSS rule (jsdom has no layout).
          const body = rule('.switch-area');
          const vh = Number(/min-height:\s*(\d+(?:\.\d+)?)vh/.exec(body)?.[1]);
          expect(vh).toBeGreaterThanOrEqual(20);
          expect(area.classList.contains('switch-area')).toBe(true);
        } finally {
          cleanup();
          engine?.destroy();
          localStorage.clear();
          vi.restoreAllMocks();
        }
      }),
      { numRuns: 100 },
    );
  });
});
