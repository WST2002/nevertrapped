import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ScanEngine } from '@nevertrapped/scan-core';
import { App } from '../src/App';
import { SENTENCE_PLACEHOLDER } from '../src/data/text';
import { STORAGE_KEY } from '../src/state/settingsStore';
import {
  advance,
  goHome,
  pressKey,
  pressOn,
  probeEngine,
  scanTo,
  stubLayout,
  switchAreaPercent,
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

const speed = () => screen.getByTestId('speed');
const stored = () => JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');

/** Renders the app and opens Settings with the switch only. */
function renderSettings(): ScanEngine {
  render(<App />);
  goHome(probe.engine());
  const engine = probe.engine();
  pressOn(engine, 'actions');
  pressOn(engine, 'actions/settings');
  scanTo(engine, 'nav');
  expect(document.querySelector('[data-screen="settings"]')).not.toBeNull();
  return engine;
}

/** Picks one item in a Settings group with the switch only. */
function choose(group: string, item: string): void {
  const engine = probe.engine();
  pressOn(engine, group);
  pressOn(engine, `${group}/${item}`);
  advance(engine.getConfig().postSelectDelayMs + 100);
}

describe('Settings screen', () => {
  it('shows Home, Slower, Faster, both key choices and Pause scanning now', () => {
    renderSettings();
    for (const name of ['Home', 'Slower', 'Faster', 'Pause scanning now']) {
      expect(screen.getByRole('button', { name })).toBeVisible();
    }
    expect(screen.getByRole('button', { name: /^Space/ })).toBeVisible();
    expect(screen.getByRole('button', { name: /^Enter/ })).toBeVisible();
    expect(speed()).toHaveTextContent('1.0 seconds');
  });

  it('marks the current key with text, and moves the mark when the key changes', () => {
    renderSettings();
    expect(screen.getByRole('button', { name: 'Space (current choice)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Enter' })).toBeInTheDocument();
    choose('switch-key', 'enter');
    expect(screen.getByRole('button', { name: 'Enter (current choice)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Space' })).toBeInTheDocument();
  });

  it('Slower and Faster change the shown value and the engine speed by 0.2 seconds', () => {
    const engine = renderSettings();
    choose('nav', 'slower');
    expect(speed()).toHaveTextContent('1.2 seconds');
    expect(engine.getConfig().scanSpeedMs).toBe(1200);
    choose('nav', 'faster');
    choose('nav', 'faster');
    expect(speed()).toHaveTextContent('0.8 seconds');
    expect(engine.getConfig().scanSpeedMs).toBe(800);
  });

  it('says so at the slowest speed and does not go past 3.0 seconds', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ scanSpeedMs: 3000, switchKey: ' ' }));
    const engine = renderSettings();
    expect(speed()).toHaveTextContent('3.0 seconds');
    choose('nav', 'slower');
    expect(screen.getByText('This is the slowest speed')).toBeInTheDocument();
    expect(speed()).toHaveTextContent('3.0 seconds');
    expect(engine.getConfig().scanSpeedMs).toBe(3000);
    expect(stored().scanSpeedMs).toBe(3000);
  });

  it('says so at the fastest speed and does not go below 0.6 seconds', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ scanSpeedMs: 600, switchKey: ' ' }));
    const engine = renderSettings();
    expect(speed()).toHaveTextContent('0.6 seconds');
    choose('nav', 'faster');
    expect(screen.getByText('This is the fastest speed')).toBeInTheDocument();
    expect(speed()).toHaveTextContent('0.6 seconds');
    expect(engine.getConfig().scanSpeedMs).toBe(600);
    expect(stored().scanSpeedMs).toBe(600);
  });

  it('choosing Enter makes Enter the only accepted key', () => {
    renderSettings();
    choose('switch-key', 'enter');
    const engine = probe.engine();
    const press = probe.press();
    press.mockClear();
    advance(300);
    pressKey(' ');
    expect(press).not.toHaveBeenCalled();
    advance(300);
    pressKey('Enter');
    expect(press).toHaveBeenCalledTimes(1);
    // Same screen, still scanning, and the new engine is the one in use.
    expect(document.querySelector('[data-screen="settings"]')).not.toBeNull();
    expect(engine.getState()).not.toBe('Paused');
  });

  it('saves speed and key, and a fresh load restores them', () => {
    renderSettings();
    choose('nav', 'slower');
    choose('switch-key', 'enter');
    expect(stored()).toEqual({ scanSpeedMs: 1200, switchKey: 'Enter' });
    expect(Object.keys(stored()).sort()).toEqual(['scanSpeedMs', 'switchKey']);

    cleanup();
    probe.restore();
    probe = probeEngine();
    render(<App />);
    const engine = probe.engine();
    expect(engine.getConfig().scanSpeedMs).toBe(1200);
    expect(engine.getConfig().switchKey).toBe('Enter');
    advance(300);
    pressKey('Enter');
    scanTo(engine, 'needs');
    for (const id of ['actions', 'actions/settings']) {
      scanTo(engine, id);
      advance(300);
      pressKey('Enter');
    }
    expect(speed()).toHaveTextContent('1.2 seconds');
    expect(screen.getByRole('button', { name: 'Enter (current choice)' })).toBeInTheDocument();
  });

  it('Home returns to the Home screen', () => {
    renderSettings();
    const engine = probe.engine();
    pressOn(engine, 'nav');
    pressOn(engine, 'nav/home');
    expect(document.querySelector('[data-screen="home"]')).not.toBeNull();
    expect(screen.getByTestId('sentence')).toHaveTextContent(SENTENCE_PLACEHOLDER);
    expect(probe.engine().getFocusId()).toBe('needs');
  });

  describe('Pause scanning', () => {
    it('pauses with the highlight on "nav" and shows its message', () => {
      const engine = renderSettings();
      pressOn(engine, 'pause-group');
      pressOn(engine, 'pause-group/pause-scanning');
      expect(screen.getByTestId('paused-note').textContent).toBe('Scanning is paused. Press to start again.');
      expect(screen.getByTestId('switch-area').textContent).toBe('Scanning is paused. Press to start again.');
      expect(engine.getState()).toBe('Paused');
      expect(engine.getFocusId()).toBe('nav');
      advance(10_000);
      expect(engine.getState()).toBe('Paused');
      expect(engine.getFocusId()).toBe('nav');
    });

    it.each([
      ['key', () => pressKey()],
      ['tap', () => tapSwitchArea()],
    ])('the next %s only resumes, selects nothing, and restarts on "nav"', (_name, act) => {
      const engine = renderSettings();
      pressOn(engine, 'pause-group');
      pressOn(engine, 'pause-group/pause-scanning');
      const activated = probe.events('activate').length;
      const resumed = probe.events('resume').length;
      const speedBefore = speed().textContent;

      advance(300);
      act();

      expect(probe.events('resume')).toHaveLength(resumed + 1);
      expect(probe.events('activate')).toHaveLength(activated);
      expect(engine.getState()).toBe('ScanningGroups');
      expect(engine.getFocusId()).toBe('nav');
      expect(screen.queryByText('Scanning is paused. Press to start again.')).toBeNull();
      expect(document.querySelector('[data-screen="settings"]')).not.toBeNull();
      expect(speed().textContent).toBe(speedBefore);
    });

    it('is not remembered: a fresh load starts paused on the Start screen', () => {
      const engine = renderSettings();
      pressOn(engine, 'pause-group');
      pressOn(engine, 'pause-group/pause-scanning');
      expect(Object.keys(stored())).not.toContain('paused');

      cleanup();
      probe.restore();
      probe = probeEngine();
      render(<App />);
      expect(probe.engine().getState()).toBe('Paused');
      expect(screen.getByTestId('switch-area').textContent).toBe('Press SPACE or tap here to start');
    });
  });

  describe('Switch_Area', () => {
    it('is a bottom bar of at least 20 percent, outside the scan tree, and one pointerdown is one press', () => {
      const engine = renderSettings();
      const area = screen.getByTestId('switch-area');
      expect(area).toHaveAttribute('data-variant', 'bar');
      expect(area.textContent).toBe('Tap here or press SPACE');
      expect(area).not.toHaveAttribute('data-scan-id');
      expect(area).not.toHaveAttribute('tabindex');
      expect(switchAreaPercent('bar')).toBeGreaterThanOrEqual(20);
      expect(document.querySelector('.shell')!.lastElementChild).toBe(area);
      expect(area.closest('main')).toBeNull();
      for (const g of engine.getTree()!.groups) {
        expect(g.element?.contains(area)).toBe(false);
        expect(g.items.some((i) => i.element === area)).toBe(false);
      }

      const press = probe.press();
      press.mockClear();
      advance(300);
      const eventsBefore = engine.getEvents().length;
      tapSwitchArea();
      expect(press).toHaveBeenCalledTimes(1);
      // Same result as a Space press: enter the first group.
      expect(engine.getEvents().slice(eventsBefore).map((e) => [e.type, e.targetId])).toEqual([
        ['enter', 'nav'],
        ['highlight', 'nav/home'],
      ]);
    });

    it('a Space press gives the same result as the tap', () => {
      const engine = renderSettings();
      advance(300);
      const eventsBefore = engine.getEvents().length;
      pressKey();
      expect(engine.getEvents().slice(eventsBefore).map((e) => [e.type, e.targetId])).toEqual([
        ['enter', 'nav'],
        ['highlight', 'nav/home'],
      ]);
    });
  });
});
