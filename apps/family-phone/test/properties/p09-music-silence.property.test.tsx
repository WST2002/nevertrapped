import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import fc from 'fast-check';
import { ScanEngine } from '@nevertrapped/scan-core';
import { App } from '../../src/App';

let contexts: FakeContext[] = [];

class FakeContext {
  currentTime = 0;
  destination = {};
  oscillators: Array<{ start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn> }> = [];
  gain = {
    value: 0,
    setValueAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
    cancelScheduledValues: vi.fn(),
  };
  resume = vi.fn(() => Promise.resolve());
  close = vi.fn(() => Promise.resolve());
  constructor() {
    contexts.push(this);
  }
  createGain() {
    return { gain: this.gain, connect: vi.fn() };
  }
  createOscillator() {
    const osc = {
      type: '',
      frequency: { value: 0 },
      connect: vi.fn(),
      start: vi.fn(),
      stop: vi.fn(),
    };
    this.oscillators.push(osc);
    return osc;
  }
}

type WithAudio = { AudioContext?: unknown };
// The Music_Screen's way back is its Home item (the engine's Back_Item only
// returns to group-level scanning and stays on the screen).
type Route = 'stop' | 'home' | 'home-by-switch' | 'unmount' | 'stop-then-home';
const routes: Route[] = ['stop', 'home', 'home-by-switch', 'unmount', 'stop-then-home'];

let restoreRect: () => void;

beforeEach(() => {
  localStorage.clear();
  contexts = [];
  const original = HTMLElement.prototype.getBoundingClientRect;
  HTMLElement.prototype.getBoundingClientRect = () =>
    ({ x: 0, y: 0, top: 0, left: 0, right: 100, bottom: 40, width: 100, height: 40, toJSON: () => ({}) }) as DOMRect;
  restoreRect = () => {
    HTMLElement.prototype.getBoundingClientRect = original;
  };
  (window as unknown as WithAudio).AudioContext = FakeContext;
  // Only timers are faked; React's scheduler and promises keep running normally.
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
});

afterEach(() => {
  cleanup();
  restoreRect();
  vi.useRealTimers();
  delete (window as unknown as WithAudio).AudioContext;
  localStorage.clear();
});

function click(label: string): void {
  act(() => screen.getByText(label).click());
}

function run(route: Route, elapsedMs: number): void {
  const engine = new ScanEngine({ scanSpeedMs: 1000, switchKey: ' ', budget: 12, debounceMs: 0 });
  engine.start();
  const { unmount } = render(<App engine={engine} />);
  try {
    act(() => engine.press()); // Start_Screen -> Home_Screen
    click('Calm music');
    expect(contexts).toHaveLength(1);
    const ctx = contexts[0];
    expect(ctx.oscillators.length).toBeGreaterThan(0);

    // Immediately, during the fade-in, or after the fade-in has finished.
    act(() => {
      vi.advanceTimersByTime(elapsedMs);
    });

    if (route === 'stop') click('Stop');
    else if (route === 'home') click('Home');
    else if (route === 'home-by-switch') {
      // Switch only: enter the group, step to Home, select it.
      for (let i = 0; i < 8 && engine.getFocusId() !== 'main'; i++) act(() => engine.advance());
      expect(engine.getFocusId()).toBe('main');
      act(() => engine.press());
      for (let i = 0; i < 8 && engine.getFocusId() !== 'main/home'; i++) act(() => engine.advance());
      expect(engine.getFocusId()).toBe('main/home');
      act(() => engine.press());
      expect(screen.getByText('Video call family')).toBeTruthy();
    } else if (route === 'unmount') unmount();
    else {
      click('Stop');
      click('Home');
    }

    // The master gain is ramped to 0 over the fade-out.
    const ramps = ctx.gain.linearRampToValueAtTime.mock.calls;
    expect(ramps[ramps.length - 1][0]).toBe(0);

    // After the fade-out window every oscillator is stopped and the context is closed.
    act(() => {
      vi.advanceTimersByTime(1200);
    });
    for (const osc of ctx.oscillators) {
      expect(osc.stop).toHaveBeenCalled();
    }
    expect(ctx.close).toHaveBeenCalled();
  } finally {
    cleanup();
    engine.destroy();
    contexts = [];
  }
}

describe('Property 9: Stop and leaving the Music_Screen always silence audio', () => {
  // Feature: family-phone, Property 9: Stop and leaving the Music_Screen always silence audio
  // Validates: Requirements 5.3, 5.4, 12.2
  it('every way of leaving, at any point in playback, ramps to 0 then stops and closes', () => {
    fc.assert(
      fc.property(fc.constantFrom(...routes), fc.integer({ min: 0, max: 3000 }), (route, elapsedMs) => {
        run(route, elapsedMs);
      }),
      { numRuns: 100 },
    );
  });
});
