import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ScanEngine } from '@nevertrapped/scan-core';
import { App } from '../src/App';
import { STORAGE_KEY } from '../src/settings/settingsStore';

let engine: ScanEngine;
let restoreRect: () => void;

beforeEach(() => {
  localStorage.clear();
  // jsdom has no layout, so scan-core would treat every item as hidden.
  const original = HTMLElement.prototype.getBoundingClientRect;
  HTMLElement.prototype.getBoundingClientRect = () =>
    ({ x: 0, y: 0, top: 0, left: 0, right: 100, bottom: 40, width: 100, height: 40, toJSON: () => ({}) }) as DOMRect;
  restoreRect = () => {
    HTMLElement.prototype.getBoundingClientRect = original;
  };
  // debounceMs 0 so several key presses in one test are all accepted.
  engine = new ScanEngine({ scanSpeedMs: 1000, switchKey: ' ', budget: 12, debounceMs: 0 });
  engine.start();
});

afterEach(() => {
  cleanup();
  engine.destroy();
  restoreRect();
  vi.restoreAllMocks();
});

function pressKey(): void {
  act(() => {
    fireEvent.keyDown(document, { key: ' ' });
    fireEvent.keyUp(document, { key: ' ' });
  });
}

function tap(): void {
  act(() => {
    fireEvent.click(screen.getByTestId('switch-area'));
  });
}

type Place = 'start' | 'home' | 'call-screen' | 'music' | 'emergency' | 'settings' | 'call-dialog';

function goTo(place: Place): void {
  render(<App engine={engine} />);
  if (place === 'start') return;
  act(() => engine.press()); // Start_Screen -> Home_Screen
  if (place === 'home') return;
  if (place === 'music') act(() => screen.getByText('Calm music').click());
  else if (place === 'emergency') act(() => screen.getByText('Emergency contact').click());
  else if (place === 'settings') act(() => screen.getByText('Settings').click());
  else {
    act(() => screen.getByText('Video call family').click());
    if (place === 'call-screen') act(() => screen.getByText('Call now').click());
  }
}

describe('Switch_Area on every screen and dialog', () => {
  const places: Place[] = ['start', 'home', 'call-screen', 'music', 'emergency', 'settings', 'call-dialog'];

  it.each(places)('%s has one Switch_Area outside every scan group', (place) => {
    if (place === 'call-screen') {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ callLink: 'https://example.com/meet' }));
      vi.spyOn(window, 'open').mockImplementation(() => null);
    }
    goTo(place);
    const areas = document.querySelectorAll('[data-testid="switch-area"]');
    expect(areas).toHaveLength(1);
    expect(areas[0].closest('[data-scan-group]')).toBeNull();
    expect(areas[0].querySelector('[data-scan-id]')).toBeNull();
    const owner = place === 'call-dialog' ? '[data-screen="call-dialog"]' : `[data-screen="${place}"]`;
    expect(areas[0].closest(owner)).not.toBeNull();
  });
});

describe('Switch_Area and Switch_Key share one handler', () => {
  it('a tap calls engine.press once', () => {
    goTo('start');
    const spy = vi.spyOn(engine, 'press');
    tap();
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('a Space keydown calls engine.press once', () => {
    goTo('start');
    const spy = vi.spyOn(engine, 'press');
    pressKey();
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('a tap and a key have the same effect on the engine', () => {
    goTo('home');
    pressKey();
    const afterKey = { state: engine.getState(), focus: engine.getFocusId() };
    // Same screen, fresh engine state: reset by reinstalling nothing; compare via a second run.
    cleanup();
    engine.destroy();
    engine = new ScanEngine({ scanSpeedMs: 1000, switchKey: ' ', budget: 12, debounceMs: 0 });
    engine.start();
    goTo('home');
    tap();
    expect({ state: engine.getState(), focus: engine.getFocusId() }).toEqual(afterKey);
  });
});

describe('first press after a pause only resumes', () => {
  function enterActionsAndPause(): string[] {
    goTo('home');
    const activated: string[] = [];
    engine.onEvent((e) => {
      if (e.type === 'activate') activated.push(e.targetId);
    });
    pressKey(); // enter the actions group; focus is on Video call family
    expect(engine.getState()).toBe('ScanningItems');
    act(() => engine.pause());
    expect(engine.getState()).toBe('Paused');
    return activated;
  }

  it.each([
    ['key', pressKey],
    ['tap', tap],
  ] as const)('with a %s: first press resumes, second press selects', (_name, press) => {
    const activated = enterActionsAndPause();
    press();
    expect(engine.getState()).toBe('ScanningItems');
    expect(activated).toEqual([]);
    expect(engine.isDialogOpen()).toBe(false);
    press();
    expect(activated).toEqual(['actions/call']);
    expect(engine.isDialogOpen()).toBe(true);
  });
});

describe('Switch_Area labels follow the Switch_Key', () => {
  function useEnterEngine(): void {
    engine.destroy();
    engine = new ScanEngine({ scanSpeedMs: 1000, switchKey: 'Enter', budget: 12, debounceMs: 0 });
    engine.start();
  }

  it('start screen shows the Space start label', () => {
    goTo('start');
    const area = screen.getByTestId('switch-area');
    expect(area.textContent).toBe('Press SPACE or tap here to start');
    expect(area.classList.contains('switch-area-start')).toBe(true);
  });

  it('start screen shows the Enter start label', () => {
    useEnterEngine();
    goTo('start');
    expect(screen.getByTestId('switch-area').textContent).toBe('Press ENTER or tap here to start');
  });

  it('home shows the Space label and no start class', () => {
    goTo('home');
    pressKey(); // enter the actions group so scanning runs
    const area = screen.getByTestId('switch-area');
    expect(area.textContent).toBe('Tap here or press SPACE');
    expect(area.classList.contains('switch-area-start')).toBe(false);
  });

  it('home shows the Enter label', () => {
    useEnterEngine();
    goTo('home');
    expect(screen.getByTestId('switch-area').textContent).toBe('Tap here or press ENTER');
  });

  it('shows the paused label while paused, then the normal label', () => {
    goTo('home');
    act(() => engine.pause());
    expect(screen.getByTestId('switch-area').textContent).toBe('Scanning is paused. Press to start again.');
    tap();
    expect(screen.getByTestId('switch-area').textContent).toBe('Tap here or press SPACE');
  });

  it('an Enter keydown calls engine.press once', () => {
    useEnterEngine();
    goTo('start');
    const spy = vi.spyOn(engine, 'press');
    act(() => {
      fireEvent.keyDown(document, { key: 'Enter' });
      fireEvent.keyUp(document, { key: 'Enter' });
    });
    expect(spy).toHaveBeenCalledTimes(1);
  });
});

describe('Switch_Area pressed flash', () => {
  it('flashes on a tap and lasts at least 150 ms', () => {
    vi.useFakeTimers();
    try {
      goTo('home');
      tap();
      const area = screen.getByTestId('switch-area');
      expect(area.classList.contains('is-pressed')).toBe(true);
      act(() => {
        vi.advanceTimersByTime(149);
      });
      expect(area.classList.contains('is-pressed')).toBe(true);
      act(() => {
        vi.advanceTimersByTime(100);
      });
      expect(area.classList.contains('is-pressed')).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('flashes on the Switch_Key', () => {
    goTo('home');
    act(() => {
      fireEvent.keyDown(document, { key: ' ' });
    });
    expect(screen.getByTestId('switch-area').classList.contains('is-pressed')).toBe(true);
  });
});
