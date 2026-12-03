import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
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
const originalWidth = window.innerWidth;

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
  Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: originalWidth });
});

function byText(text: string): HTMLElement {
  return document.evaluate(`//*[text()='${text}']`, document, null, 9, null).singleNodeValue as HTMLElement;
}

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
  if (place === 'music') act(() => byText('Calm music').click());
  else if (place === 'emergency') act(() => byText('Emergency contact').click());
  else if (place === 'settings') act(() => byText('Settings').click());
  else {
    act(() => byText('Video call family').click());
    if (place === 'call-screen') act(() => byText('Call now').click());
  }
}

function setWidth(width: number): void {
  Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: width });
  act(() => {
    window.dispatchEvent(new Event('resize'));
  });
}

describe('Property 15: No horizontal scroll and a working Switch_Area at any viewport width', () => {
  // Feature: family-phone, Property 15: No horizontal scroll and a working Switch_Area at any viewport width
  // **Validates: Requirements 9.3, 9.7, 9.8**
  it('holds for every screen at any width from 360 to 1920', () => {
    fc.assert(
      fc.property(fc.integer({ min: 360, max: 1920 }), fc.constantFrom(...places), (width, place) => {
        try {
          setWidth(width);
          goTo(place);
          expect(window.innerWidth).toBe(width);

          // No sideways scroll: CSS rules (jsdom has no layout).
          for (const sel of ['html', 'body', '#root']) {
            const body = rule(sel);
            expect(body).toMatch(/overflow-x:\s*hidden/);
            expect(body).toMatch(/max-width:\s*100%/);
          }
          const screenRule = rule(place === 'call-dialog' ? '.dialog' : '.screen');
          expect(screenRule).toMatch(/overflow-x:\s*hidden/);
          // Never wider than the viewport; a screen may also cap its column width.
          expect(screenRule).toMatch(/max-width:\s*(100%|min\(100%,\s*\d+px\))/);
          // Long text wraps instead of widening the page.
          expect(rule('p')).toMatch(/overflow-wrap:\s*anywhere/);
          expect(rule('h1')).toMatch(/overflow-wrap:\s*anywhere/);
          expect(rule('.scan-group')).toMatch(/flex-wrap:\s*wrap/);

          // Switch_Area is fixed, full width, at least 20vh, and content clears it.
          const bar = rule('.switch-area');
          expect(bar).toMatch(/position:\s*fixed/);
          expect(bar).toMatch(/width:\s*100%/);
          expect(Number(/min-height:\s*(\d+(?:\.\d+)?)vh/.exec(bar)?.[1])).toBeGreaterThanOrEqual(20);
          const padBottom = /padding:[^;]*calc\(\s*(\d+(?:\.\d+)?)vh/.exec(screenRule)?.[1];
          expect(Number(padBottom)).toBeGreaterThanOrEqual(20);

          // A tap on the Switch_Area still calls press.
          const area = document.querySelector('[data-testid="switch-area"]') as HTMLElement;
          expect(area).not.toBeNull();
          const spy = vi.spyOn(engine, 'press');
          fireEvent.click(area);
          expect(spy).toHaveBeenCalledTimes(1);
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
