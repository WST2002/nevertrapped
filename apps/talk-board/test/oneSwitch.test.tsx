/**
 * One-switch rules on every Talk Board screen: Back in every group, Home on
 * every non-home screen, and every control reachable within the press budget.
 * Reads the real scan tree from the engine, so it needs no long timer runs.
 */
import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { eligibleItemsOf, openScreen, type TalkBoardScreen } from './oneSwitchSupport';
import type { ScanRoot } from '@nevertrapped/scan-core';
import { reachCost, maxReachCost, isGroupSkipped } from '../../../packages/scan-core/src/tree';
import { App } from '../src/App';
import { probeEngine, stubLayout, useScanTimers, type EngineProbe } from './helpers';

let probe: EngineProbe;
let restoreLayout: () => void;

beforeEach(() => {
  localStorage.clear();
  restoreLayout = stubLayout();
  useScanTimers();
  probe = probeEngine();
});

afterEach(() => {
  cleanup();
  probe.restore();
  restoreLayout();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const SCREENS: TalkBoardScreen[] = ['start', 'home', 'settings'];
const EXPECTED_MAX_COST: Record<TalkBoardScreen, number> = { start: 5, home: 12, settings: 7 };

describe('Back, Home and reachability', () => {
  describe.each(SCREENS)('the %s screen', (name) => {
    it('gives every group a Back item as its last item', () => {
      render(<App />);
      const tree = openScreen(probe.engine(), name);
      expect(tree.groups.length).toBeGreaterThan(0);
      for (const group of tree.groups) {
        const last = group.items[group.items.length - 1]!;
        expect(last.kind, `group "${group.id}"`).toBe('back');
        expect(group.backItem).toBe(last);
      }
    });

    it(`needs at most 12 presses for any control (highest is ${EXPECTED_MAX_COST[name]})`, () => {
      render(<App />);
      const tree: ScanRoot = openScreen(probe.engine(), name);
      expect(maxReachCost(tree)).toBe(EXPECTED_MAX_COST[name]);
      expect(maxReachCost(tree)).toBeLessThanOrEqual(12);
      for (const group of tree.groups) {
        expect(isGroupSkipped(group), `group "${group.id}" is skipped`).toBe(false);
        for (const item of eligibleItemsOf(group)) {
          expect(reachCost(tree, item), item.id).toBeLessThanOrEqual(12);
        }
      }
    });
  });

  it('puts a Home item in the first group of every screen except Start and Home', () => {
    render(<App />);
    const settings = openScreen(probe.engine(), 'settings');
    expect(settings.isHome).toBe(false);
    expect(settings.firstGroup.items.some((i) => i.kind === 'home')).toBe(true);
    expect(settings.firstGroup.id).toBe('nav');
  });
});
