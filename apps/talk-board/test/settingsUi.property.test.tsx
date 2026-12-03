/**
 * Property tests for settings behaviour, through the real UI, driven with the
 * switch only (presses on the real scan engine, fake timers).
 *
 * Each run renders a fresh app, so these use 30 runs instead of 100. That is
 * above the floor of 25 and keeps the file fast.
 */
import { cleanup, render, screen } from '@testing-library/react';
import fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ScanEngine } from '@nevertrapped/scan-core';
import { App } from '../src/App';
import {
  MAX_SPEED_MS,
  MIN_SPEED_MS,
  SPEED_STEP_MS,
  STORAGE_KEY,
  formatSeconds,
  loadSettings,
  saveSettings,
  type Settings,
  type SwitchKey,
} from '../src/state/settingsStore';
import { advance, pressKey, probeEngine, scanTo, stubLayout, tapSwitchArea, useScanTimers, type EngineProbe } from './helpers';

const NUM_RUNS = 30;

let probe: EngineProbe | undefined;
let restoreLayout: () => void;

beforeEach(() => {
  restoreLayout = stubLayout();
  useScanTimers();
});

afterEach(() => {
  cleanup();
  probe?.restore();
  restoreLayout();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

// ---- Driving the app with the switch only ------------------------------------------------------

const speedArb = fc
  .integer({ min: MIN_SPEED_MS / SPEED_STEP_MS, max: MAX_SPEED_MS / SPEED_STEP_MS })
  .map((n) => n * SPEED_STEP_MS);
const keyArb = fc.constantFrom<SwitchKey>(' ', 'Enter');
const settingsArb: fc.Arbitrary<Settings> = fc.record({ scanSpeedMs: speedArb, switchKey: keyArb });
type Step = 'slower' | 'faster';
const stepsArb = fc.array(fc.constantFrom<Step>('slower', 'faster'), { maxLength: 6 });

/** Waits for the highlight on `id`, then presses the engine's own switch key once. */
function pressOn(engine: ScanEngine, id: string): void {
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
  pressOn(engine, groupId);
  pressOn(engine, `${groupId}/${itemId}`);
  advance(engine.getConfig().postSelectDelayMs + 100);
}

/** Starts a fresh app with the given saved settings and goes Start, Home, Settings. */
function freshSettings(saved: Settings): ScanEngine {
  cleanup();
  probe?.restore();
  localStorage.clear();
  saveSettings(saved);
  probe = probeEngine();
  render(<App />);
  const engine = probe.engine();
  advance(300);
  pressKey(saved.switchKey);
  scanTo(engine, 'needs');
  select(engine, 'actions', 'settings');
  expect(engine.getTree()?.screenId).toBe('settings');
  return engine;
}

/** The engine the app is using now. A new Switch_Key replaces it. */
const liveEngine = () => probe!.engine();
const speedText = () => screen.getByTestId('speed').textContent;
const stored = () => JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');

/** What one Slower or Faster press should do to a speed. */
function model(speed: number, step: Step): { speed: number; note: string | null } {
  const next = speed + (step === 'slower' ? SPEED_STEP_MS : -SPEED_STEP_MS);
  if (next > MAX_SPEED_MS) return { speed, note: 'This is the slowest speed' };
  if (next < MIN_SPEED_MS) return { speed, note: 'This is the fastest speed' };
  return { speed: next, note: null };
}

describe('settings in the UI', () => {
  // Feature: talk-board, Property 6: The displayed scan speed always matches the stored value, in the fixed format
  // **Validates: Requirements 5.3, 5.4**
  it('Property 6: the displayed scan speed always matches the stored value, in the fixed format', () => {
    fc.assert(
      fc.property(settingsArb, stepsArb, (saved, steps) => {
        const engine = freshSettings(saved);
        const check = () => {
          const shown = speedText()!;
          const match = shown.match(/^Scan speed: (\d\.\d seconds)$/);
          expect(match).not.toBeNull();
          expect(match![1]).toBe(formatSeconds(stored().scanSpeedMs));
          expect(match![1]).toBe(formatSeconds(liveEngine().getConfig().scanSpeedMs));
        };
        check();
        for (const step of steps) {
          select(engine, 'nav', step);
          check();
        }
      }),
      { numRuns: NUM_RUNS },
    );
  });

  // Feature: talk-board, Property 7: Slower and Faster move by one step and clamp at the bounds
  // **Validates: Requirements 5.5, 5.6, 5.7, 5.8**
  it('Property 7: Slower and Faster move by one step and clamp at the bounds', () => {
    fc.assert(
      fc.property(settingsArb, stepsArb, (saved, steps) => {
        const engine = freshSettings(saved);
        let speed = saved.scanSpeedMs;
        for (const step of steps) {
          const expected = model(speed, step);
          select(engine, 'nav', step);
          speed = expected.speed;
          expect(liveEngine().getConfig().scanSpeedMs).toBe(speed);
          expect(speedText()).toBe(`Scan speed: ${formatSeconds(speed)}`);
          expect(speed).toBeGreaterThanOrEqual(MIN_SPEED_MS);
          expect(speed).toBeLessThanOrEqual(MAX_SPEED_MS);
          const note = screen.queryByTestId('speed-note');
          if (expected.note) expect(note?.textContent).toBe(expected.note);
          else expect(note).toBeNull();
        }
      }),
      { numRuns: NUM_RUNS },
    );
  });

  // Feature: talk-board, Property 8: Choosing a Switch_Key makes it the only accepted key
  // **Validates: Requirements 5.10, 5.11, 6.2**
  it('Property 8: choosing a Switch_Key makes it the only accepted key', () => {
    fc.assert(
      fc.property(settingsArb, keyArb, (saved, chosen) => {
        const engine = freshSettings(saved);
        select(engine, 'switch-key', chosen === ' ' ? 'space' : 'enter');
        const live = liveEngine();
        expect(live.getConfig().switchKey).toBe(chosen);
        expect(live.getTree()?.screenId).toBe('settings');
        expect(live.getState()).toBe('ScanningGroups');

        const other: SwitchKey = chosen === ' ' ? 'Enter' : ' ';
        scanTo(live, 'nav');
        advance(300);
        expect(live.getFocusId()).toBe('nav');
        // The other key does nothing at all.
        pressKey(other);
        expect(live.getState()).toBe('ScanningGroups');
        expect(live.getFocusId()).toBe('nav');
        // The chosen key is accepted, straight away (the ignored key started no debounce).
        pressKey(chosen);
        expect(live.getState()).toBe('ScanningItems');
      }),
      { numRuns: NUM_RUNS },
    );
  });

  // Feature: talk-board, Property 9: Changing scan speed or switch key round-trips through the Settings_Store
  // **Validates: Requirements 6.1, 6.2**
  it('Property 9: changing scan speed or switch key round-trips through the Settings_Store', () => {
    fc.assert(
      fc.property(settingsArb, stepsArb, keyArb, (saved, steps, chosen) => {
        const engine = freshSettings(saved);
        let speed = saved.scanSpeedMs;
        for (const step of steps) {
          select(engine, 'nav', step);
          speed = model(speed, step).speed;
        }
        select(liveEngine(), 'switch-key', chosen === ' ' ? 'space' : 'enter');
        const expected: Settings = { scanSpeedMs: speed, switchKey: chosen };

        // Saved exactly, and nothing else is saved.
        expect(stored()).toEqual(expected);
        expect(loadSettings()).toEqual(expected);

        // A fresh visit restores them.
        cleanup();
        probe!.restore();
        probe = probeEngine();
        render(<App />);
        const fresh = probe.engine();
        expect(fresh.getConfig().scanSpeedMs).toBe(speed);
        expect(fresh.getConfig().switchKey).toBe(chosen);
        advance(300);
        pressKey(chosen);
        scanTo(fresh, 'needs');
        select(fresh, 'actions', 'settings');
        expect(speedText()).toBe(`Scan speed: ${formatSeconds(speed)}`);
        const keyItem = (id: string) => document.querySelector(`[data-scan-id="switch-key/${id}"]`)!.textContent!;
        expect(keyItem(chosen === ' ' ? 'space' : 'enter')).toContain('(current choice)');
        expect(keyItem(chosen === ' ' ? 'enter' : 'space')).not.toContain('(current choice)');
      }),
      { numRuns: NUM_RUNS },
    );
  });

  // Feature: talk-board, Property 23: A Resume_Press selects nothing and restarts at a known position
  // **Validates: Requirements 1.3, 5.13, 5.15, 7.10**
  it('Property 23: a Resume_Press selects nothing and restarts at a known position', () => {
    fc.assert(
      fc.property(settingsArb, stepsArb, fc.constantFrom('key', 'tap'), fc.integer({ min: 0, max: 5000 }), (saved, steps, how, idle) => {
        const engine = freshSettings(saved);
        let speed = saved.scanSpeedMs;
        for (const step of steps) {
          select(engine, 'nav', step);
          speed = model(speed, step).speed;
        }

        select(engine, 'pause-group', 'pause-scanning');
        const live = liveEngine();
        expect(live.getState()).toBe('Paused');
        expect(live.getFocusId()).toBe('nav');
        expect(screen.getByTestId('paused-note').textContent).toBe('Scanning is paused. Press to start again.');
        advance(idle + 300);
        expect(live.getState()).toBe('Paused');

        const activates = live.getEvents().filter((e) => e.type === 'activate').length;
        const resumes = live.getEvents().filter((e) => e.type === 'resume').length;

        if (how === 'key') pressKey(live.getConfig().switchKey);
        else tapSwitchArea();

        expect(live.getEvents().filter((e) => e.type === 'resume')).toHaveLength(resumes + 1);
        expect(live.getEvents().filter((e) => e.type === 'activate')).toHaveLength(activates);
        expect(live.getState()).toBe('ScanningGroups');
        expect(live.getFocusId()).toBe('nav');
        expect(screen.queryByTestId('paused-note')).toBeNull();
        // Nothing was chosen: same screen, same speed, same key.
        expect(live.getTree()?.screenId).toBe('settings');
        expect(speedText()).toBe(`Scan speed: ${formatSeconds(speed)}`);
        expect(stored()).toEqual({ scanSpeedMs: speed, switchKey: saved.switchKey });
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
