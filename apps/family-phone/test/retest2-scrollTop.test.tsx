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

describe('Every screen opens at the top', () => {
  it('scrolls to the top when the screen changes', () => {
    const set = vi.fn();
    const root = document.documentElement;
    Object.defineProperty(root, 'scrollTop', { configurable: true, get: () => 0, set });
    try {
      goHome();
      set.mockClear();
      open('Settings');
      expect(set).toHaveBeenCalledWith(0);
    } finally {
      delete (root as unknown as { scrollTop?: number }).scrollTop;
    }
  });

  it('the highlight top border is never cut off', () => {
    const margin = rules.find((r) => r.selectors.includes('.scan-item') && r.selectors.includes('.scan-group'));
    expect(margin && declared(margin.body, 'scroll-margin-top')).toBe('24px');
  });
});

