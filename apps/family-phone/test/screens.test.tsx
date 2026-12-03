import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { ScanEngine } from '@nevertrapped/scan-core';
import { App } from '../src/App';
import { appEventLog } from '../src/eventLog';
import { DEFAULT_SETTINGS, saveSettings } from '../src/settings/settingsStore';

let engine: ScanEngine;
let restoreRect: () => void;
let openSpy: MockInstance<typeof window.open>;
let contexts: FakeContext[];

class FakeContext {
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

beforeEach(() => {
  localStorage.clear();
  contexts = [];
  // jsdom has no layout, so scan-core would treat every item as hidden.
  const original = HTMLElement.prototype.getBoundingClientRect;
  HTMLElement.prototype.getBoundingClientRect = () =>
    ({ x: 0, y: 0, top: 0, left: 0, right: 100, bottom: 40, width: 100, height: 40, toJSON: () => ({}) }) as DOMRect;
  restoreRect = () => {
    HTMLElement.prototype.getBoundingClientRect = original;
  };
  openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);
  engine = new ScanEngine({ scanSpeedMs: 1000, switchKey: ' ', budget: 12 });
  engine.start();
});

afterEach(() => {
  cleanup();
  engine.destroy();
  restoreRect();
  openSpy.mockRestore();
  delete (window as unknown as WithAudio).AudioContext;
});

function ids(): string[] {
  return (engine.getTree()?.groups ?? []).flatMap((g) => g.items.map((i) => i.id));
}

function events(): string[] {
  return appEventLog.getEvents().map((e) => e.text);
}

function goHome() {
  render(<App engine={engine} />);
  act(() => engine.press());
}

function open(label: string) {
  act(() => screen.getByText(label).click());
}

/** Presses the switch until the highlight is on `id` inside the current group, then selects it. */
function selectInGroup(id: string) {
  for (let i = 0; i < 8 && engine.getFocusId() !== id; i++) act(() => engine.advance());
  expect(engine.getFocusId()).toBe(id);
  act(() => engine.press());
}

const LINK = 'https://meet.example.com/family';

describe('Call_Dialog and Call_Screen', () => {
  it('with a link: asks "Call <name> now?", offers Call now and Back', () => {
    saveSettings({ ...DEFAULT_SETTINGS, contactName: 'Asha', callLink: LINK });
    goHome();
    open('Video call family');
    expect(screen.getByText('Call Asha now?')).toBeTruthy();
    expect(screen.getByText('Call now')).toBeTruthy();
    expect(engine.isDialogOpen()).toBe(true);
    expect(ids()).toContain('main/call-now');
    expect(ids()).toContain('main/__back');
    expect(openSpy).not.toHaveBeenCalled();
    expect(events()).toContain('Call Asha now?');
  });

  it('Call now opens the link once and the Call_Screen says who is being called', () => {
    saveSettings({ ...DEFAULT_SETTINGS, contactName: 'Asha', callLink: LINK });
    goHome();
    open('Video call family');
    open('Call now');
    expect(openSpy).toHaveBeenCalledTimes(1);
    expect(openSpy).toHaveBeenCalledWith(LINK, '_blank', 'noopener');
    expect(screen.getByText('Opening video call with Asha...')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(ids()).toContain('main/home');
    expect(events()).toContain('Opening video call with Asha...');
  });

  it('without a link: fallback text, no Call now, nothing opened', () => {
    goHome();
    open('Video call family');
    expect(screen.getByText('No call link yet. Ask your family to add one in Settings.')).toBeTruthy();
    expect(screen.queryByText('Call now')).toBeNull();
    expect(ids()).not.toContain('main/call-now');
    expect(ids()).toContain('main/__back');
    expect(openSpy).not.toHaveBeenCalled();
  });

  it('closing the dialog with Back returns the highlight to the Video call item', () => {
    saveSettings({ ...DEFAULT_SETTINGS, contactName: 'Asha', callLink: LINK });
    goHome();
    act(() => engine.press()); // enter the first group: Video call family
    expect(engine.getFocusId()).toBe('actions/call');
    act(() => engine.press()); // select it: the dialog opens
    expect(engine.isDialogOpen()).toBe(true);
    act(() => engine.press()); // enter the dialog's group
    selectInGroup('main/__back');
    expect(engine.isDialogOpen()).toBe(false);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(engine.getFocusId()).toBe('actions/call');
    expect(openSpy).not.toHaveBeenCalled();
  });

  it('without a link, Back also closes the dialog and returns to Video call', () => {
    goHome();
    act(() => engine.press());
    act(() => engine.press());
    expect(engine.isDialogOpen()).toBe(true);
    act(() => engine.press());
    selectInGroup('main/__back');
    expect(engine.isDialogOpen()).toBe(false);
    expect(engine.getFocusId()).toBe('actions/call');
  });
});

describe('Music_Screen', () => {
  function lastRamp(ctx: FakeContext) {
    const calls = ctx.gain.linearRampToValueAtTime.mock.calls;
    return calls[calls.length - 1];
  }

  beforeEach(() => {
    (window as unknown as WithAudio).AudioContext = FakeContext;
  });

  it('starts the sound and shows "Music playing"', () => {
    goHome();
    open('Calm music');
    expect(screen.getByText('Music playing')).toBeTruthy();
    expect(contexts).toHaveLength(1);
    expect(contexts[0].oscillators.length).toBeGreaterThan(0);
    expect(lastRamp(contexts[0])?.[0]).not.toBe(0);
    expect(ids()).toContain('main/play-stop');
    expect(ids()).toContain('main/home');
    expect(events()).toContain('Music playing');
  });

  it('Stop fades the sound out and shows "Music stopped"', () => {
    goHome();
    open('Calm music');
    open('Stop');
    expect(screen.getByText('Music stopped')).toBeTruthy();
    expect(lastRamp(contexts[0])?.[0]).toBe(0);
    expect(events()).toContain('Music stopped');
  });

  it('leaving the screen with Home stops the sound', () => {
    goHome();
    open('Calm music');
    open('Home');
    expect(screen.getByText('Video call family')).toBeTruthy();
    expect(lastRamp(contexts[0])?.[0]).toBe(0);
  });

  it('Stop then leaving does not stop twice', () => {
    goHome();
    open('Calm music');
    open('Stop');
    const rampCalls = contexts[0].gain.linearRampToValueAtTime.mock.calls.length;
    open('Home');
    expect(contexts[0].gain.linearRampToValueAtTime.mock.calls).toHaveLength(rampCalls);
  });

  it('without Web Audio: shows the message, no Stop, Home still works', () => {
    delete (window as unknown as WithAudio).AudioContext;
    goHome();
    open('Calm music');
    const text = 'Sound is not available on this device.';
    expect(screen.getByText(text)).toBeTruthy();
    expect(screen.queryByText('Stop')).toBeNull();
    expect(ids()).toContain('main/home');
    expect(events()).toContain(text);
    open('Home');
    expect(screen.getByText('Video call family')).toBeTruthy();
  });
});

describe('Emergency_Screen', () => {
  it('with a number: shows the name and a tel: link, and logs it', () => {
    saveSettings({ ...DEFAULT_SETTINGS, contactName: 'Asha', phoneNumber: '+1 (555) 010-2030' });
    goHome();
    open('Emergency contact');
    expect(screen.getByText('Asha')).toBeTruthy();
    const link = screen.getByRole('link');
    expect(link.getAttribute('href')).toBe('tel:+15550102030');
    expect(link.textContent).toBe('Call Asha: +1 (555) 010-2030');
    expect(ids()).toContain('main/phone');
    expect(ids()).toContain('main/home');
    expect(events()).toContain('Asha +1 (555) 010-2030');
  });

  it('without a number: shows the fallback text, no link, and logs it', () => {
    goHome();
    open('Emergency contact');
    const text = 'No phone number yet. Ask your family to add one in Settings.';
    expect(screen.getByText(text)).toBeTruthy();
    expect(screen.queryByRole('link')).toBeNull();
    expect(ids()).not.toContain('main/phone');
    expect(ids()).toContain('main/home');
    expect(events()).toContain(text);
  });
});

describe('Settings_Screen scan tree', () => {
  it('leaves the text fields out of the spec passed to engine.setTree', () => {
    const setTree = vi.spyOn(engine, 'setTree');
    goHome();
    open('Settings');
    const spec = setTree.mock.calls[setTree.mock.calls.length - 1][0];
    expect(spec.screenId).toBe('settings');
    const items = spec.groups.flatMap((g) => g.items);
    expect(items.length).toBeGreaterThan(0);
    const inputs = document.querySelectorAll('input');
    expect(inputs).toHaveLength(3);
    for (const item of items) {
      expect(item.element?.tagName).not.toBe('INPUT');
      expect(item.element?.querySelector('input')).toBeNull();
      expect(/name|phone|link/i.test(item.id)).toBe(false);
    }
    for (const group of spec.groups) {
      for (const input of Array.from(inputs)) {
        expect(group.element?.contains(input)).toBe(false);
      }
    }
  });
});
