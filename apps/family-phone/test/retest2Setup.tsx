/**
 * Shared setup for the tests of the second real-user and judge retest
 * (desktop 1440x900, phone 390x844, tablet 768x1024).
 */
import { afterEach, beforeEach, vi, type MockInstance } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { ScanEngine } from '@nevertrapped/scan-core';
import { App } from '../src/App';
import { declared, parseRules, readCss } from './cssRules';

export const rules = parseRules(readCss('../src/styles.css'));
export const find = (sel: string) => rules.find((r) => r.selectors.includes(sel) && r.media.length === 0);
export { declared };

/** A Web Audio stand-in that records every context the app makes. */
export class FakeContext {
  static made: FakeContext[] = [];
  currentTime = 0;
  destination = {};
  oscillators: Array<{ stop: ReturnType<typeof vi.fn> }> = [];
  gain = {
    value: 0,
    setValueAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
    cancelScheduledValues: vi.fn(),
  };
  resume = vi.fn(() => Promise.resolve());
  close = vi.fn(() => Promise.resolve());
  constructor() {
    FakeContext.made.push(this);
  }
  createGain() {
    return { gain: this.gain, connect: vi.fn() };
  }
  createOscillator() {
    const osc = { type: '', frequency: { value: 0 }, connect: vi.fn(), start: vi.fn(), stop: vi.fn() };
    this.oscillators.push(osc);
    return osc;
  }
}

type WithAudio = { AudioContext?: unknown };

export const env: { engine: ScanEngine; openSpy: MockInstance<typeof window.open> } = {} as never;

/** Fresh storage, a started engine, layout for jsdom and a stubbed window.open around every test. */
export function useAppEnv(opts: { audio?: boolean } = {}) {
  let restoreRect: () => void;
  beforeEach(() => {
    localStorage.clear();
    FakeContext.made = [];
    if (opts.audio) (window as unknown as WithAudio).AudioContext = FakeContext;
    const original = HTMLElement.prototype.getBoundingClientRect;
    HTMLElement.prototype.getBoundingClientRect = () =>
      ({ x: 0, y: 0, top: 0, left: 0, right: 100, bottom: 40, width: 100, height: 40, toJSON: () => ({}) }) as DOMRect;
    restoreRect = () => {
      HTMLElement.prototype.getBoundingClientRect = original;
    };
    env.openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);
    env.engine = new ScanEngine({ scanSpeedMs: 1000, switchKey: ' ', budget: 12, debounceMs: 0 });
    env.engine.start();
  });
  afterEach(() => {
    cleanup();
    env.engine.destroy();
    restoreRect();
    env.openSpy.mockRestore();
    delete (window as unknown as WithAudio).AudioContext;
    localStorage.clear();
  });
}

/** Renders the app and presses once to go from Start to Home. */
export function goHome() {
  render(<App engine={env.engine} />);
  act(() => env.engine.press());
}

export function open(label: string) {
  act(() => screen.getByText(label).click());
}

export function treeItem(id: string) {
  return env.engine.getTree()!.groups.flatMap((g) => g.items).find((i) => i.id === id);
}
