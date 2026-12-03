import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import fc from 'fast-check';
import { ScanEngine } from '@nevertrapped/scan-core';
import { App } from '../../src/App';
import { STORAGE_KEY } from '../../src/settings/settingsStore';

type Place = 'home' | 'call-dialog' | 'call-screen' | 'music' | 'emergency' | 'settings';
const places: Place[] = ['home', 'call-dialog', 'call-screen', 'music', 'emergency', 'settings'];
const BUDGET = 12;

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
  if (place === 'home') return;
  act(() => {
    if (place === 'music') screen.getByText('Calm music').click();
    else if (place === 'emergency') screen.getByText('Emergency contact').click();
    else if (place === 'settings') screen.getByText('Settings').click();
    else screen.getByText('Video call family').click();
  });
  if (place === 'call-screen') act(() => screen.getByText('Call now').click());
}

/**
 * Uses only the switch from a fresh screen: counts the resume, every Highlight
 * advance, the press that enters the group and the press that selects the
 * item (the final press is counted, not sent, so the screen stays put).
 * Returns null if the Highlight never reaches the item.
 */
function countPresses(engine: ScanEngine, itemId: string, groupId: string): number | null {
  let count = 0;
  if (engine.getState() === 'Paused') {
    act(() => engine.resume());
    count++;
  }
  for (let step = 0; step < 60; step++) {
    const state = engine.getState();
    const focus = engine.getFocusId();
    if (state === 'ScanningItems' && focus === itemId) return count + 1;
    if (state === 'ScanningGroups' && focus === groupId) act(() => engine.press());
    else act(() => engine.advance());
    count++;
  }
  return null;
}

describe('Property 13: Every enabled item is reachable within the press budget', () => {
  // Feature: family-phone, Property 13: Every enabled item is reachable within the press budget
  // Validates: Requirements 8.3
  it('every item on every screen and dialog is reached within 12 presses', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...places),
        fc.boolean(),
        fc.boolean(),
        fc.boolean(),
        fc.integer({ min: 600, max: 3000 }),
        fc.nat(),
        (place, withLink, phoneSaved, pauseOnStart, scanSpeedMs, pick) => {
          localStorage.setItem(
            STORAGE_KEY,
            JSON.stringify({
              callLink: withLink || place === 'call-screen' ? 'https://example.com/meet' : '',
              phoneNumber: phoneSaved ? '+1 555 0100' : '',
              pauseOnStart,
              scanSpeedMs,
            }),
          );
          vi.spyOn(window, 'open').mockImplementation(() => null);
          const engine = new ScanEngine({ scanSpeedMs, switchKey: ' ', budget: BUDGET, debounceMs: 0 });
          engine.start();
          try {
            render(<App engine={engine} />);
            act(() => engine.press());
            openPlace(place);

            const tree = engine.getTree()!;
            expect(tree.screenId).toBe(place === 'home' ? 'home' : place === 'call-dialog' ? 'call-dialog' : place);
            expect(engine.getMaxReachCost()).toBeLessThanOrEqual(BUDGET);

            const targets = tree.groups
              .filter((g) => !g.items.every((i) => i.kind === 'back'))
              .flatMap((g) => g.items.map((item) => ({ item, group: g })));
            const { item, group } = targets[pick % targets.length]!;
            const presses = countPresses(engine, item.id, group.id);
            expect(presses).not.toBeNull();
            expect(presses!).toBeLessThanOrEqual(BUDGET);
          } finally {
            cleanup();
            engine.destroy();
            vi.restoreAllMocks();
            localStorage.clear();
          }
        },
      ),
      { numRuns: 150 },
    );
  }, 180_000);
});
