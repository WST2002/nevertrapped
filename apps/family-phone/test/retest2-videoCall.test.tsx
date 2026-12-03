/**
 * Fixes from the second real-user and judge retest (desktop 1440x900, phone 390x844, tablet 768x1024).
 */
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { ScanEngine } from '@nevertrapped/scan-core';
import { App, callLinkToOpen, phoneOpeningText } from '../src/App';
import { appEventLog } from '../src/eventLog';
import { barLabel, startLabel } from '../src/components/SwitchArea';
import { DEFAULT_SETTINGS, saveSettings } from '../src/settings/settingsStore';
import { declared, parseRules, readCss } from './cssRules';

const rules = parseRules(readCss('../src/styles.css'));
const find = (sel: string) => rules.find((r) => r.selectors.includes(sel) && r.media.length === 0);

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
    const osc = { type: '', frequency: { value: 0 }, connect: vi.fn(), start: vi.fn(), stop: vi.fn() };
    this.oscillators.push(osc);
    return osc;
  }
}

type WithAudio = { AudioContext?: unknown };

beforeEach(() => {
  localStorage.clear();
  contexts = [];
  const original = HTMLElement.prototype.getBoundingClientRect;
  HTMLElement.prototype.getBoundingClientRect = () =>
    ({ x: 0, y: 0, top: 0, left: 0, right: 100, bottom: 40, width: 100, height: 40, toJSON: () => ({}) }) as DOMRect;
  restoreRect = () => {
    HTMLElement.prototype.getBoundingClientRect = original;
  };
  openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);
  engine = new ScanEngine({ scanSpeedMs: 1000, switchKey: ' ', budget: 12, debounceMs: 0 });
  engine.start();
});

afterEach(() => {
  cleanup();
  engine.destroy();
  restoreRect();
  openSpy.mockRestore();
  delete (window as unknown as WithAudio).AudioContext;
  localStorage.clear();
});

function goHome() {
  render(<App engine={engine} />);
  act(() => engine.press());
}

function open(label: string) {
  act(() => screen.getByText(label).click());
}

function treeItem(id: string) {
  return engine.getTree()!.groups.flatMap((g) => g.items).find((i) => i.id === id);
}

describe('Video call opens straight into the call', () => {
  it('Jitsi links skip the pre-join page and carry a display name', () => {
    expect(callLinkToOpen('https://meet.jit.si/family-room', 'Family Phone')).toBe(
      'https://meet.jit.si/family-room#config.prejoinConfig.enabled=false&userInfo.displayName=%22Family%20Phone%22',
    );
    expect(callLinkToOpen('https://meet.jit.si/room#config.startWithAudioMuted=true', 'A "B"')).toBe(
      'https://meet.jit.si/room#config.startWithAudioMuted=true&config.prejoinConfig.enabled=false&userInfo.displayName=%22A%20%5C%22B%5C%22%22',
    );
  });

  it('other links are opened unchanged', () => {
    for (const link of ['https://meet.example.com/x', 'https://zoom.us/j/1', 'https://meet.jit.si.evil.com/a', 'not a link']) {
      expect(callLinkToOpen(link, 'Family Phone')).toBe(link);
    }
  });

  it('the screen says the call is opening, not that it is calling', () => {
    saveSettings({ ...DEFAULT_SETTINGS, contactName: 'Riya', callLink: 'https://meet.jit.si/family-room' });
    goHome();
    open('Video call family');
    open('Call now');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Opening video call with Riya...');
    expect(screen.queryByText(/Calling/)).toBeNull();
    expect(openSpy).toHaveBeenCalledWith(callLinkToOpen('https://meet.jit.si/family-room', 'Family Phone'), '_blank', 'noopener');
  });

  it('Settings explains which link works, using the saved name', () => {
    saveSettings({ ...DEFAULT_SETTINGS, contactName: 'Riya' });
    goHome();
    open('Settings');
    const hint = screen.getByText('Use a link that joins straight away. Riya must open the same link.');
    const input = document.querySelector<HTMLInputElement>('input[name=callLink]')!;
    expect(input.getAttribute('aria-describedby')).toBe(hint.id);
  });
});

