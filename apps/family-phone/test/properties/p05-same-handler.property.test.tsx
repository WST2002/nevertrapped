import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import fc from 'fast-check';
import { ScanEngine } from '@nevertrapped/scan-core';
import { App } from '../../src/App';
import { STORAGE_KEY } from '../../src/settings/settingsStore';

type Place = 'start' | 'home' | 'call-screen' | 'music' | 'emergency' | 'settings' | 'call-dialog';
const places: Place[] = ['start', 'home', 'call-screen', 'music', 'emergency', 'settings', 'call-dialog'];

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

function goTo(engine: ScanEngine, place: Place): void {
  if (place === 'call-screen') {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ callLink: 'https://example.com/meet' }));
    vi.spyOn(window, 'open').mockImplementation(() => null);
  }
  render(<App engine={engine} />);
  if (place === 'start') return;
  act(() => engine.press());
  if (place === 'home') return;
  if (place === 'music') act(() => screen.getByText('Calm music').click());
  else if (place === 'emergency') act(() => screen.getByText('Emergency contact').click());
  else if (place === 'settings') act(() => screen.getByText('Settings').click());
  else {
    act(() => screen.getByText('Video call family').click());
    if (place === 'call-screen') act(() => screen.getByText('Call now').click());
  }
}

interface Outcome {
  state: string;
  focus: unknown;
  dialog: boolean;
  events: unknown[];
  screen: string | null;
}

function run(place: Place, prefix: number, pauseFirst: boolean, via: 'key' | 'tap'): Outcome {
  const engine = new ScanEngine({ scanSpeedMs: 1000, switchKey: ' ', budget: 12, debounceMs: 0 });
  engine.start();
  try {
    goTo(engine, place);
    for (let i = 0; i < prefix; i++) act(() => engine.press());
    if (pauseFirst) act(() => engine.pause());
    const events: unknown[] = [];
    // Drop the wall-clock timestamp; everything else must match exactly.
    engine.onEvent((e) => {
      const { t: _t, ...rest } = e as unknown as { t?: number } & Record<string, unknown>;
      events.push(rest);
    });
    act(() => {
      if (via === 'key') {
        fireEvent.keyDown(document, { key: ' ' });
        fireEvent.keyUp(document, { key: ' ' });
      } else {
        fireEvent.click(screen.getByTestId('switch-area'));
      }
    });
    return {
      state: engine.getState(),
      focus: engine.getFocusId(),
      dialog: engine.isDialogOpen(),
      events,
      screen: document.querySelector('[data-screen]')?.getAttribute('data-screen') ?? null,
    };
  } finally {
    cleanup();
    engine.destroy();
    vi.restoreAllMocks();
    localStorage.clear();
  }
}

describe('Property 5: Switch_Area and Switch_Key reach the same Press_Handler', () => {
  // Feature: family-phone, Property 5: Switch_Area and Switch_Key reach the same Press_Handler
  // Validates: Requirements 2.9
  it('a tap and a key press give the same state and events from the same start', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...places),
        fc.integer({ min: 0, max: 3 }),
        fc.boolean(),
        (place, prefix, pauseFirst) => {
          const byKey = run(place, prefix, pauseFirst, 'key');
          const byTap = run(place, prefix, pauseFirst, 'tap');
          expect(byTap).toEqual(byKey);
        },
      ),
      { numRuns: 100 },
    );
  });
});
