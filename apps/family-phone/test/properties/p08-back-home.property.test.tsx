import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import fc from 'fast-check';
import { ScanEngine } from '@nevertrapped/scan-core';
import { App } from '../../src/App';
import { STORAGE_KEY } from '../../src/settings/settingsStore';

type Place = 'call-dialog' | 'call-screen' | 'music' | 'emergency' | 'settings';
const places: Place[] = ['call-dialog', 'call-screen', 'music', 'emergency', 'settings'];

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
  vi.restoreAllMocks();
  localStorage.clear();
});

/** Opens `place` from the Home_Screen using the app's own controls. */
function openPlace(place: Place): void {
  act(() => {
    if (place === 'music') screen.getByText('Calm music').click();
    else if (place === 'emergency') screen.getByText('Emergency contact').click();
    else if (place === 'settings') screen.getByText('Settings').click();
    else screen.getByText('Video call family').click();
  });
  if (place === 'call-screen') act(() => screen.getByText('Call now').click());
}

/**
 * Uses only the switch: advances the Highlight and presses when it is on the
 * wanted item (entering its group first). Returns false if it never got there.
 */
function pressUntilSelected(engine: ScanEngine, itemId: string): boolean {
  const groupOf = engine.getTree()!.groups.find((g) => g.items.some((i) => i.id === itemId))!;
  if (engine.getState() === 'Paused') act(() => engine.resume());
  for (let step = 0; step < 40; step++) {
    const focus = engine.getFocusId();
    const state = engine.getState();
    if (state === 'ScanningItems' && focus === itemId) {
      act(() => engine.press());
      return true;
    }
    if (state === 'ScanningGroups' && focus === groupOf.id) act(() => engine.press());
    else act(() => engine.advance());
  }
  return false;
}

describe('Property 8: Back always returns to Home_Screen', () => {
  // Feature: family-phone, Property 8: Back always returns to Home_Screen
  // Validates: Requirements 4.5, 6.4, 8.1
  it('the way home from any screen or dialog lands on the Home_Screen', () => {
    fc.assert(
      fc.property(fc.constantFrom(...places), fc.boolean(), fc.boolean(), (place, withLink, phoneSaved) => {
        localStorage.setItem(
          STORAGE_KEY,
          JSON.stringify({
            callLink: withLink || place === 'call-screen' ? 'https://example.com/meet' : '',
            phoneNumber: phoneSaved ? '+1 555 0100' : '',
          }),
        );
        vi.spyOn(window, 'open').mockImplementation(() => null);
        const engine = new ScanEngine({ scanSpeedMs: 1000, switchKey: ' ', budget: 12, debounceMs: 0 });
        engine.start();
        try {
          render(<App engine={engine} />);
          act(() => engine.press());
          openPlace(place);

          const tree = engine.getTree()!;
          const target =
            place === 'call-dialog'
              ? tree.groups.map((g) => g.backItem.id)[0]!
              : tree.groups.flatMap((g) => g.items).find((i) => i.kind === 'home')!.id;
          expect(pressUntilSelected(engine, target)).toBe(true);

          expect(engine.isDialogOpen()).toBe(false);
          expect(engine.getTree()!.screenId).toBe('home');
          expect(screen.getByText('Video call family')).toBeTruthy();
          expect(document.querySelector('[role="dialog"]')).toBeNull();
          expect(document.querySelector('[data-screen]')?.getAttribute('data-screen')).toBe('home');
        } finally {
          cleanup();
          engine.destroy();
          vi.restoreAllMocks();
          localStorage.clear();
        }
      }),
      { numRuns: 100 },
    );
  }, 180_000);
});
