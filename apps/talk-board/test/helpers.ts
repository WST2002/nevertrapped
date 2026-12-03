/**
 * Shared jsdom helpers for Talk Board UI tests.
 *
 * - `stubLayout` gives every element a real size, so scan-core sees items.
 * - `useScanTimers` fakes timers and the clock the engine reads.
 * - `probeEngine` captures the engine the app creates and counts its presses.
 * - `pressKey`, `tapSwitchArea`, `scanTo` and `selectByScanning` drive the app
 *   with the switch only, the way a person would.
 */
import { act, fireEvent, screen } from '@testing-library/react';
import { ScanEngine, type ScanEvent, type ScanEventType } from '@nevertrapped/scan-core';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { vi, type MockInstance } from 'vitest';

/** Size given to every element by `stubLayout`, in px. Meets the 64 px minimum. */
export const STUB_RECT = { width: 320, height: 64 } as const;

/**
 * jsdom has no layout, so `getBoundingClientRect` returns zeros and scan-core
 * treats every item as hidden. This gives each element a non-zero box.
 * Returns a function that puts the original back.
 */
export function stubLayout(): () => void {
  const original = HTMLElement.prototype.getBoundingClientRect;
  HTMLElement.prototype.getBoundingClientRect = function getBoundingClientRect(): DOMRect {
    const { width, height } = STUB_RECT;
    return {
      x: 0,
      y: 0,
      top: 0,
      left: 0,
      right: width,
      bottom: height,
      width,
      height,
      toJSON: () => ({}),
    } as DOMRect;
  };
  return () => {
    HTMLElement.prototype.getBoundingClientRect = original;
  };
}

/** Fake timers that also fake the clock scan-core uses for debounce. */
export function useScanTimers(): void {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date', 'performance'] });
}

/** Moves fake time forward inside `act`, so React updates are flushed. */
export function advance(ms: number): void {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

export interface EngineProbe {
  /** The engine the app created. Throws if the app has not started it yet. */
  engine(): ScanEngine;
  /** Spy on `engine.press()`. Counts presses from keys and taps. */
  press(): MockInstance;
  /** Events of one type, from the engine's own log. */
  events(type: ScanEventType): ScanEvent[];
  restore(): void;
}

/**
 * Captures each engine the app starts. Call before `render`. The spy on
 * `press` calls through, so behavior is unchanged.
 */
export function probeEngine(): EngineProbe {
  let current: ScanEngine | null = null;
  let pressSpy: MockInstance | null = null;
  const originalStart = ScanEngine.prototype.start;
  const startSpy = vi.spyOn(ScanEngine.prototype, 'start').mockImplementation(function (this: ScanEngine) {
    current = this;
    pressSpy = vi.spyOn(this, 'press');
    originalStart.call(this);
  });
  return {
    engine() {
      if (!current) throw new Error('The app has not started its engine yet.');
      return current;
    },
    press() {
      if (!pressSpy) throw new Error('The app has not started its engine yet.');
      return pressSpy;
    },
    events(type) {
      return this.engine().getEvents().filter((e) => e.type === type);
    },
    restore() {
      startSpy.mockRestore();
      current = null;
      pressSpy = null;
    },
  };
}

/** One key press: key down, then key up. Returns false if the page would have acted on it (e.g. scrolled). */
export function pressKey(key = ' '): boolean {
  const notPrevented = fireEvent.keyDown(document, { key });
  fireEvent.keyUp(document, { key });
  return notPrevented;
}

/** One tap on the Switch_Area. */
export function tapSwitchArea(): void {
  fireEvent.pointerDown(screen.getByTestId('switch-area'));
}

/**
 * Lets the highlight move until it reaches `id`, one small step at a time.
 * Throws if it never gets there, so a trapped control fails loudly.
 */
export function scanTo(engine: ScanEngine, id: string, maxMs = 60_000): void {
  for (let waited = 0; engine.getFocusId() !== id; waited += 100) {
    if (waited > maxMs) throw new Error(`The highlight never reached "${id}". It is on "${engine.getFocusId()}".`);
    advance(100);
  }
}

/** Waits for the highlight, steps past the press debounce, then presses once. */
export function pressOn(engine: ScanEngine, id: string): void {
  scanTo(engine, id);
  advance(300);
  pressKey();
}

/** Selects one item with the switch only: press on its group, then press on the item. */
export function selectByScanning(engine: ScanEngine, groupId: string, itemId: string): void {
  pressOn(engine, groupId);
  pressOn(engine, `${groupId}/${itemId}`);
  // Let the short pause after a selection finish, so the next call starts calm.
  advance(engine.getConfig().postSelectDelayMs + 100);
}

/** Moves from the Start screen to Home with one key press. */
export function goHome(engine: ScanEngine): void {
  advance(300);
  pressKey();
  scanTo(engine, 'needs');
}

/** Reads the CSS the app ships, so tests check the real values. */
export function readThemeCss(): string {
  return readFileSync(resolve(__dirname, '../src/theme.css'), 'utf8');
}

/** Height of the Switch_Area as a percent of the viewport, for the Start screen or any other. */
export function switchAreaPercent(variant: 'start' | 'bar'): number {
  const css = readThemeCss();
  const read = (block: RegExp): number => {
    const match = css.match(block);
    if (!match) throw new Error('--switch-area-height not found in theme.css');
    return Number(match[1]);
  };
  return variant === 'start'
    ? read(/\.shell\[data-screen='start'\]\s*\{[^}]*--switch-area-height:\s*([\d.]+)dvh/)
    : read(/:root\s*\{[^}]*--switch-area-height:\s*([\d.]+)dvh/);
}
