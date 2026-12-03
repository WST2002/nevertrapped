import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { ScanEngine } from '@nevertrapped/scan-core';
import { App } from '../src/App';
import { appEventLog } from '../src/eventLog';

let engine: ScanEngine;
let restoreRect: () => void;

beforeEach(() => {
  // jsdom has no layout, so scan-core would treat every item as hidden.
  const original = HTMLElement.prototype.getBoundingClientRect;
  HTMLElement.prototype.getBoundingClientRect = () =>
    ({ x: 0, y: 0, top: 0, left: 0, right: 100, bottom: 40, width: 100, height: 40, toJSON: () => ({}) }) as DOMRect;
  restoreRect = () => {
    HTMLElement.prototype.getBoundingClientRect = original;
  };
  engine = new ScanEngine({ scanSpeedMs: 1000, switchKey: ' ', budget: 12 });
  engine.start();
});

afterEach(() => {
  cleanup();
  engine.destroy();
  restoreRect();
});

function ids(): string[] {
  return (engine.getTree()?.groups ?? []).flatMap((g) => g.items.map((i) => i.id));
}

describe('App screens', () => {
  it('starts on the Start_Screen with one Switch_Area outside every scan group', () => {
    render(<App engine={engine} />);
    expect(screen.getByText('Press SPACE or tap here to start')).toBeTruthy();
    const area = screen.getByTestId('switch-area');
    expect(area.closest('[data-scan-group]')).toBeNull();
    expect(document.querySelectorAll('[data-testid="switch-area"]')).toHaveLength(1);
  });

  it('moves to the Home_Screen on the first press, with the right scan order', () => {
    render(<App engine={engine} />);
    act(() => engine.press());
    expect(screen.getByText('Video call family')).toBeTruthy();
    const groups = engine.getTree()!.groups;
    expect(groups.map((g) => g.id)).toEqual(['actions', 'settings']);
    expect(groups[0].items.map((i) => i.id)).toEqual([
      'actions/call',
      'actions/music',
      'actions/emergency',
      'actions/__pause',
      'actions/__back',
    ]);
    expect(groups[1].items.map((i) => i.id)).toEqual(['settings/settings', 'settings/__pause', 'settings/__back']);
    expect(document.querySelectorAll('[data-testid="switch-area"]')).toHaveLength(1);
  });

  it('each other screen has a Home item, a Switch_Area, and a way back home', () => {
    render(<App engine={engine} />);
    act(() => engine.press());
    // "Video call family" opens a dialog instead of a screen (Requirement 4.1).
    for (const label of ['Calm music', 'Emergency contact', 'Settings']) {
      act(() => screen.getByText(label).click());
      expect(ids()).toContain('main/home');
      expect(ids()).toContain('main/__back');
      expect(screen.getByTestId('switch-area')).toBeTruthy();
      act(() => screen.getByText('Home').click());
      expect(screen.getByText('Video call family')).toBeTruthy();
    }
  });

  it('opens the Call_Dialog without a link: fallback text, only Back, one Switch_Area', () => {
    localStorage.clear();
    render(<App engine={engine} />);
    act(() => engine.press());
    act(() => screen.getByText('Video call family').click());
    const text = 'No call link yet. Ask your family to add one in Settings.';
    expect(screen.getByText(text)).toBeTruthy();
    expect(engine.isDialogOpen()).toBe(true);
    expect(ids()).not.toContain('main/call-now');
    expect(ids()).toContain('main/__back');
    expect(document.querySelectorAll('[data-testid="switch-area"]')).toHaveLength(1);
    expect(appEventLog.getEvents().map((e) => e.text)).toContain(text);
  });
});
