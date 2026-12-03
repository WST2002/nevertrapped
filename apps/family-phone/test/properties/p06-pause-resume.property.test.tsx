import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import fc from 'fast-check';
import { ScanEngine } from '@nevertrapped/scan-core';
import { App } from '../../src/App';
import { STORAGE_KEY } from '../../src/settings/settingsStore';

type Place = 'home' | 'call-screen' | 'music' | 'emergency' | 'settings' | 'call-dialog';
const places: Place[] = ['home', 'call-screen', 'music', 'emergency', 'settings', 'call-dialog'];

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

type Via = 'key' | 'tap';

function press(via: Via): void {
  act(() => {
    if (via === 'key') {
      fireEvent.keyDown(document, { key: ' ' });
      fireEvent.keyUp(document, { key: ' ' });
    } else {
      fireEvent.click(screen.getByTestId('switch-area'));
    }
  });
}

interface Snap {
  state: string;
  focus: unknown;
  dialog: boolean;
  screen: string | null;
}

function snap(engine: ScanEngine): Snap {
  return {
    state: engine.getState(),
    focus: engine.getFocusId(),
    dialog: engine.isDialogOpen(),
    screen: document.querySelector('[data-screen]')?.getAttribute('data-screen') ?? null,
  };
}

interface Result {
  paused: Snap;
  afterFirst: Snap;
  firstTypes: string[];
  afterSecond: Snap;
  secondTypes: string[];
  skipped: boolean;
}

function run(place: Place, prefix: number, via: Via, pauseFirst: boolean): Result {
  const engine = new ScanEngine({ scanSpeedMs: 1000, switchKey: ' ', budget: 12, debounceMs: 0 });
  engine.start();
  try {
    goTo(engine, place);
    for (let i = 0; i < prefix; i++) act(() => engine.press());
    const scanning = engine.getState() === 'ScanningGroups' || engine.getState() === 'ScanningItems';
    if (!scanning) {
      const s = snap(engine);
      return { paused: s, afterFirst: s, firstTypes: [], afterSecond: s, secondTypes: [], skipped: true };
    }
    if (pauseFirst) act(() => engine.pause());
    const paused = snap(engine);
    const types: string[] = [];
    engine.onEvent((e) => types.push(e.type));
    press(via);
    const afterFirst = snap(engine);
    const firstTypes = types.splice(0);
    press(via);
    const afterSecond = snap(engine);
    return { paused, afterFirst, firstTypes, afterSecond, secondTypes: types.splice(0), skipped: false };
  } finally {
    cleanup();
    engine.destroy();
    vi.restoreAllMocks();
    localStorage.clear();
  }
}

describe('Property 6: The first press after a pause only resumes', () => {
  // Feature: family-phone, Property 6: The first press after a pause only resumes
  // Validates: Requirements 3.4, 3.5, 8.5
  it('first press resumes on the same highlight with no activate; second press is ordinary', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...places),
        fc.integer({ min: 0, max: 3 }),
        fc.constantFrom<Via>('key', 'tap'),
        (place, prefix, via) => {
          const r = run(place, prefix, via, true);
          fc.pre(!r.skipped);
          expect(r.paused.state).toBe('Paused');
          // First press: scanning again, same highlight, nothing activated.
          expect(r.afterFirst.state).not.toBe('Paused');
          expect(r.afterFirst.focus).toBe(r.paused.focus);
          expect(r.afterFirst.screen).toBe(r.paused.screen);
          expect(r.afterFirst.dialog).toBe(r.paused.dialog);
          expect(r.firstTypes).not.toContain('activate');
          expect(r.firstTypes).toEqual(['resume']);

          // Second press: same result as one ordinary press on a never-paused engine.
          const ordinary = run(place, prefix, via, false);
          expect(ordinary.afterFirst).toEqual(r.afterSecond);
          expect(ordinary.firstTypes).toEqual(r.secondTypes);
        },
      ),
      { numRuns: 100 },
    );
  });
});
