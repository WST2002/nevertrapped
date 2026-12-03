import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ScanEngine } from '@nevertrapped/scan-core';
import { App } from '../src/App';
import {
  advance,
  goHome,
  pressKey,
  pressOn,
  probeEngine,
  scanTo,
  stubLayout,
  tapSwitchArea,
  useScanTimers,
  type EngineProbe,
} from './helpers';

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

const presses = [
  ['key', () => pressKey()],
  ['tap', () => tapSwitchArea()],
] as const;

/** Home, paused with the engine's own Pause item. */
function pauseOnHome(): ScanEngine {
  render(<App />);
  const engine = probe.engine();
  goHome(engine);
  pressOn(engine, 'needs');
  pressOn(engine, 'needs/__pause');
  return engine;
}

/** Settings, paused with the app's Pause scanning item. */
function pauseOnSettings(): ScanEngine {
  render(<App />);
  const engine = probe.engine();
  goHome(engine);
  pressOn(engine, 'actions');
  pressOn(engine, 'actions/settings');
  scanTo(engine, 'nav');
  pressOn(engine, 'pause-group');
  pressOn(engine, 'pause-group/pause-scanning');
  return engine;
}

/**
 * Presses once while Paused and checks that it only resumed.
 * On the Start screen the app itself then moves to Home and resumes the new
 * screen, so only resumes on the paused screen's own highlight are counted.
 * `resumeTarget` is where scanning goes on; by default where it paused.
 */
function expectOnlyResume(engine: ScanEngine, act: () => void, resumeTarget: string | null = engine.getFocusId()): void {
  expect(engine.getState()).toBe('Paused');
  const click = vi.spyOn(HTMLElement.prototype, 'click');
  const resumedOn = () => probe.events('resume').filter((e) => e.targetId === resumeTarget).length;
  const resumed = resumedOn();
  const activated = probe.events('activate').length;
  advance(300);
  act();
  expect(resumedOn()).toBe(resumed + 1);
  expect(probe.events('activate')).toHaveLength(activated);
  expect(click).not.toHaveBeenCalled();
  expect(engine.getState()).not.toBe('Paused');
}

describe('Resume while Paused', () => {
  describe.each(presses)('a %s', (_name, act) => {
    it('on the Start screen only resumes', () => {
      render(<App />);
      const engine = probe.engine();
      expect(document.querySelector('[data-screen="start"]')).not.toBeNull();
      expectOnlyResume(engine, act);
      // The press only resumed; the app itself then moves on to Home.
      expect(document.querySelector('[data-screen="home"]')).not.toBeNull();
    });

    it("on Home after the engine Pause item resumes on the group's first item", () => {
      const engine = pauseOnHome();
      expect(engine.getFocusId()).toBe('needs/__pause');
      // Resuming from the Pause step starts again on the group's first item.
      expectOnlyResume(engine, act, 'needs/i-am-thirsty');
      expect(engine.getState()).toBe('ScanningItems');
      expect(engine.getFocusId()).toBe('needs/i-am-thirsty');
      const resume = probe.events('resume').at(-1)!;
      expect(resume.targetId).toBe('needs/i-am-thirsty');
      expect(document.querySelector('[data-screen="home"]')).not.toBeNull();
    });

    it('on Settings after Pause scanning only resumes', () => {
      const engine = pauseOnSettings();
      expect(engine.getFocusId()).toBe('nav');
      expectOnlyResume(engine, act);
      expect(engine.getFocusId()).toBe('nav');
      expect(document.querySelector('[data-screen="settings"]')).not.toBeNull();
    });
  });
});
