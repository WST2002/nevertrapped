import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ScanEngine } from '@nevertrapped/scan-core';
import { App } from '../src/App';
import { loadSettings } from '../src/settings/settingsStore';

let engine: ScanEngine;
let restoreRect: () => void;

beforeEach(() => {
  localStorage.clear();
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

function openSettings(onSwitchKeyChange?: (k: ' ' | 'Enter') => void) {
  render(<App engine={engine} onSwitchKeyChange={onSwitchKeyChange} />);
  act(() => engine.press());
  act(() => screen.getByText('Settings').click());
}

describe('Settings_Screen', () => {
  it('scans the options but leaves the text fields out of the scan', () => {
    openSettings();
    expect(ids()).toEqual(
      expect.arrayContaining(['main/home', 'speed/faster', 'speed/slower', 'options/key-space', 'options/key-enter', 'options/pause-scanning', 'save/save', 'save/__back']),
    );
    const inputs = document.querySelectorAll('input');
    expect(inputs).toHaveLength(3);
    inputs.forEach((el) => {
      expect(el.hasAttribute('data-scan-id')).toBe(false);
      expect(el.closest('[data-scan-group]')).toBeNull();
    });
    expect(ids().some((id) => /name|phone|link/i.test(id))).toBe(false);
  });

  it('typing a space in a field types it and does not press the switch', () => {
    openSettings();
    const press = vi.spyOn(engine, 'press');
    const field = document.querySelector<HTMLInputElement>('input[name="contactName"]')!;
    const event = new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true });
    act(() => {
      field.dispatchEvent(event);
    });
    expect(press).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
  });

  it('Save stores the settings, applies the speed, keeps the scan order, and reports a key change', () => {
    const onKey = vi.fn();
    openSettings(onKey);
    const before = ids();
    const field = document.querySelector<HTMLInputElement>('input[name="contactName"]')!;
    fireEvent.change(field, { target: { value: 'Asha' } });
    act(() => screen.getByText('Slower scanning').click());
    act(() => screen.getByText('Use the Enter key').click());
    act(() => screen.getByText('Save').click());
    const saved = loadSettings();
    expect(saved.contactName).toBe('Asha');
    expect(saved.scanSpeedMs).toBe(1200);
    expect(saved.switchKey).toBe('Enter');
    expect(engine.getConfig().scanSpeedMs).toBe(1200);
    expect(onKey).toHaveBeenCalledWith('Enter');
    expect(ids()).toEqual(before);
  });

  it('keeps the speed within 0.6 to 3.0 seconds', () => {
    openSettings();
    for (let i = 0; i < 20; i++) act(() => screen.getByText('Faster scanning').click());
    act(() => screen.getByText('Save').click());
    expect(loadSettings().scanSpeedMs).toBe(600);
  });

  it('Pause scanning pauses, and the first press only resumes', () => {
    openSettings();
    act(() => screen.getByText('Pause scanning now').click());
    expect(engine.getState()).toBe('Paused');
    act(() => engine.press());
    expect(engine.getState()).not.toBe('Paused');
    expect(screen.getByText('Settings')).toBeTruthy();
  });
});
