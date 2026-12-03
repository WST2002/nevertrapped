import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import fc from 'fast-check';
import { MAX_SCAN_SPEED_MS, MIN_SCAN_SPEED_MS, ScanEngine } from '@nevertrapped/scan-core';
import { App } from '../../src/App';
import { STORAGE_KEY } from '../../src/settings/settingsStore';

type Place = 'home' | 'call-dialog' | 'call-screen' | 'music' | 'emergency' | 'settings';
const places: Place[] = ['home', 'call-dialog', 'call-screen', 'music', 'emergency', 'settings'];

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
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ callLink: 'https://example.com/meet' }));
  vi.spyOn(window, 'open').mockImplementation(() => null);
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

interface Order {
  screenId: string;
  /** Group ids with their item ids, in tree order. */
  tree: Array<{ group: string; back: string; items: string[] }>;
  /** Highlight ids seen by repeated advance(), first at group level, then inside the first group. */
  highlights: Array<string | null>;
}

function snapshot(engine: ScanEngine): Order {
  const t = engine.getTree()!;
  const tree = t.groups.map((g) => ({
    group: g.id,
    back: g.backItem.id,
    items: g.items.map((i) => i.id),
  }));
  if (engine.getState() === 'Paused') act(() => engine.resume());
  const highlights: Array<string | null> = [];
  const groupSteps = t.groups.length * 2 + 1;
  for (let i = 0; i < groupSteps; i++) {
    act(() => engine.advance());
    highlights.push(engine.getFocusId() as string | null);
  }
  if (engine.getState() === 'ScanningGroups') {
    act(() => engine.press());
    const inner = (t.groups[0]?.items.length ?? 0) * 2 + 3;
    for (let i = 0; i < inner; i++) {
      act(() => engine.advance());
      highlights.push(engine.getFocusId() as string | null);
    }
  }
  return { screenId: t.screenId, tree, highlights };
}

function withApp<T>(place: Place, startMs: number, body: (engine: ScanEngine) => T): T {
  const engine = new ScanEngine({ scanSpeedMs: startMs, switchKey: ' ', budget: 12, debounceMs: 0 });
  engine.start();
  try {
    goTo(engine, place);
    return body(engine);
  } finally {
    cleanup();
    engine.destroy();
    vi.restoreAllMocks();
    localStorage.clear();
  }
}

const speed = fc.integer({ min: MIN_SCAN_SPEED_MS, max: MAX_SCAN_SPEED_MS });

describe('Property 12: Scan speed never changes scan order', () => {
  // Feature: family-phone, Property 12: Scan speed never changes scan order
  // Validates: Requirements 7.9
  it('engine.setScanSpeed leaves the tree and highlight order unchanged', () => {
    fc.assert(
      fc.property(fc.constantFrom(...places), speed, speed, (place, a, b) => {
        const first = withApp(place, a, (engine) => snapshot(engine));
        const second = withApp(place, a, (engine) => {
          engine.setScanSpeed(b);
          return snapshot(engine);
        });
        expect(second).toEqual(first);
      }),
      { numRuns: 100 },
    );
  }, 180_000);

  // Feature: family-phone, Property 12: Scan speed never changes scan order
  // Validates: Requirements 7.9
  it('changing speed with Faster/Slower and Save on the Settings screen keeps every screen order', () => {
    const clicks = fc.array(fc.constantFrom('Faster scanning', 'Slower scanning'), { minLength: 1, maxLength: 6 });
    fc.assert(
      fc.property(fc.constantFrom(...places), clicks, (place, labels) => {
        const before = withApp(place, 1000, (engine) => snapshot(engine));
        const savedMs = withApp('settings', 1000, (engine) => {
          const treeOrder = () =>
            engine.getTree()!.groups.map((g) => [g.id, g.backItem.id, ...g.items.map((i) => i.id)]);
          const settingsBefore = treeOrder();
          for (const label of labels) act(() => screen.getByText(label).click());
          act(() => screen.getByText('Save').click());
          expect(treeOrder()).toEqual(settingsBefore);
          const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as { scanSpeedMs: number };
          return saved.scanSpeedMs;
        });
        expect(savedMs).toBeGreaterThanOrEqual(MIN_SCAN_SPEED_MS);
        expect(savedMs).toBeLessThanOrEqual(MAX_SCAN_SPEED_MS);
        // Now the chosen screen, run with the saved (changed) speed.
        const speedAfter = withApp(place, savedMs, (engine) => snapshot(engine));
        expect(speedAfter).toEqual(before);
      }),
      { numRuns: 100 },
    );
  }, 180_000);
});
