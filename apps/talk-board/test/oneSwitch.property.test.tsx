/**
 * Property tests for the one-switch rules on Talk Board screens.
 * Each screen is rendered once and reached with the switch only; the
 * properties then run over its real scan tree and every scan speed.
 */
import { cleanup, render } from '@testing-library/react';
import fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { MAX_SPEED_MS, MIN_SPEED_MS, SPEED_STEP_MS } from '../src/state/settingsStore';
import { reachCost } from '../../../packages/scan-core/src/tree';
import { eligibleItemsOf, openScreen, type TalkBoardScreen } from './oneSwitchSupport';
import type { ScanEngine } from '@nevertrapped/scan-core';
import { advance, pressKey, probeEngine, scanTo, stubLayout, useScanTimers, type EngineProbe } from './helpers';

const NUM_RUNS = 100;
const PRESS_BUDGET = 12;

let probe: EngineProbe | undefined;
let restoreLayout: () => void;

beforeEach(() => {
  restoreLayout = stubLayout();
  useScanTimers();
});

afterEach(() => {
  cleanup();
  probe?.restore();
  probe = undefined;
  restoreLayout();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/**
 * Presses once while the highlight is on `id`. At fast speeds the highlight
 * can move on during the wait before the press, so this checks it is still
 * there and otherwise waits for it to come round again.
 */
function pressWhenOn(engine: ScanEngine, id: string): void {
  for (let tries = 0; tries < 5; tries++) {
    scanTo(engine, id);
    advance(300);
    if (engine.getFocusId() === id) {
      pressKey(engine.getConfig().switchKey);
      return;
    }
  }
  throw new Error(`The highlight would not stay on "${id}".`);
}

function select(engine: ScanEngine, groupId: string, itemId: string): void {
  pressWhenOn(engine, groupId);
  pressWhenOn(engine, `${groupId}/${itemId}`);
  advance(engine.getConfig().postSelectDelayMs + 100);
}

const speedArb = fc
  .integer({ min: MIN_SPEED_MS / SPEED_STEP_MS, max: MAX_SPEED_MS / SPEED_STEP_MS })
  .map((n) => n * SPEED_STEP_MS);

describe('one-switch rules on every screen', () => {
  it.each<TalkBoardScreen>(['start', 'home', 'settings'])(
    'Property 11: every Scan_Item on the %s screen is reachable within the press budget',
    (name) => {
      // Feature: talk-board, Property 11: Every Scan_Item on every Talk Board screen is reachable within the press budget
      // **Validates: Requirements 7.1, 7.2, 7.3, 7.4, 7.5**
      localStorage.clear();
      probe = probeEngine();
      render(<App />);
      const engine = probe.engine();
      const tree = openScreen(engine, name);
      const items = tree.groups.flatMap((g) => eligibleItemsOf(g));
      expect(items.length).toBeGreaterThan(0);
      fc.assert(
        fc.property(fc.constantFrom(...items), speedArb, (item, speed) => {
          engine.setScanSpeed(speed);
          const current = engine.getTree()!;
          // Speed never rebuilds or reorders the tree.
          expect(current).toBe(tree);
          const cost = reachCost(current, item);
          expect(Number.isFinite(cost), `${item.id} is not reachable`).toBe(true);
          expect(cost, `${item.id} needs ${cost} presses`).toBeLessThanOrEqual(PRESS_BUDGET);
          expect(engine.getMaxReachCost()).toBeLessThanOrEqual(PRESS_BUDGET);
        }),
        { numRuns: NUM_RUNS },
      );
    },
    120_000,
  );

  it('Property 12: every non-home screen has a reachable Home item that returns to the Home_Screen', () => {
    // Feature: talk-board, Property 12: Every non-home screen has a reachable Home item that returns to the Home_Screen
    // **Validates: Requirements 2.8, 7.2, 7.4**
    localStorage.clear();
    probe = probeEngine();
    render(<App />);
    const engine = probe.engine();
    openScreen(engine, 'settings');
    fc.assert(
      fc.property(speedArb, (speed) => {
        // Every run starts on Settings.
        if (engine.getTree()!.screenId !== 'settings') select(engine, 'actions', 'settings');
        engine.setScanSpeed(speed);
        const tree = engine.getTree()!;
        expect(tree.screenId).toBe('settings');
        expect(tree.isHome).toBe(false);
        const home = tree.firstGroup.items.find((i) => i.kind === 'home');
        expect(home, 'Settings has no Home item in its first group').toBeDefined();
        expect(reachCost(tree, home!)).toBeLessThanOrEqual(PRESS_BUDGET);

        select(engine, tree.firstGroup.id, home!.id.slice(tree.firstGroup.id.length + 1));
        expect(engine.getTree()!.screenId).toBe('home');
        expect(document.querySelector('[data-screen="home"]')).not.toBeNull();
        expect(document.querySelector('[data-screen="settings"]')).toBeNull();
      }),
      { numRuns: NUM_RUNS },
    );
  }, 600_000);
});
