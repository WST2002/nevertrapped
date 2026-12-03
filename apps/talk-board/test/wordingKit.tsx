/**
 * Wording, network use and scan order.
 * Requirements: 5.14, 8.12, 8.13, 9.5.
 *
 * Fast checks: render each screen and read its text, stub every network API,
 * and compare scan order across speeds.
 */
import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, expect, vi } from 'vitest';
import type { ScanEngine } from '@nevertrapped/scan-core';
import { App } from '../src/App';
import { PHRASE_GROUPS, slugify } from '../src/data/phrases';
import { STORAGE_KEY } from '../src/state/settingsStore';
import {
  advance,
  goHome,
  pressOn,
  probeEngine,
  selectByScanning,
  stubLayout,
  useScanTimers,
  type EngineProbe,
} from './helpers';

/** Words the user must never see (Requirement 8.12 and writing rules). */
export const DEVELOPER_TERMS: RegExp[] = [
  /scan\s*group/i,
  /scan\s*item/i,
  /scan\s*root/i,
  /\binvariants?\b/i,
  /\bjourneys?\b/i,
  /\bautopsy\b/i,
  /property[-\s]?based/i,
  /\bghost\b/i,
  /\brobot\b/i,
  /\bAI\b/,
  /\bdata-scan/i,
  /\bundefined\b/,
  /\bnull\b/,
  /\[object /,
];

/** Claims the user must never see (Requirement 8.13). */
export const CLAIM_TERMS: RegExp[] = [
  /\bmedical(ly)?\b/i,
  /\bclinical(ly)?\b/i,
  /\btherap(y|ies|eutic)\b/i,
  /\btreatment\b/i,
  /\bdiagnos/i,
  /\bcertif/i,
  /\bapproved\b/i,
  /\bFDA\b/,
  /\bCE[-\s]?marked\b/i,
  /\bHIPAA\b/i,
  /\blegal(ly)?\b/i,
  /\bcure[sd]?\b/i,
];

let probe: EngineProbe;
let restoreLayout: () => void;

/** Registers the shared setup and cleanup. Call once at the top of a test file. */
export function setupWordingLifecycle(): void {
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
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    delete (window as unknown as { speechSynthesis?: unknown }).speechSynthesis;
  });
}

export function currentProbe(): EngineProbe {
  return probe;
}

/** All text a person can see or hear on the page: text, labels, titles, alt text. */
export function visibleText(root: HTMLElement = document.body): string {
  const parts = [root.textContent ?? ''];
  root.querySelectorAll<HTMLElement>('[aria-label],[title],[alt],[placeholder]').forEach((el) => {
    for (const attr of ['aria-label', 'title', 'alt', 'placeholder']) {
      const v = el.getAttribute(attr);
      if (v) parts.push(v);
    }
  });
  return parts.join('\n');
}

/** Renders each reachable screen and state and returns the text of each. */
export function collectScreenTexts(): Record<string, string> {
  const texts: Record<string, string> = {};
  render(<App />);
  const engine = probe.engine();
  texts.start = visibleText();
  goHome(engine);
  texts.home = visibleText();

  selectByScanning(engine, 'needs', slugify(PHRASE_GROUPS[0].phrases[0]));
  selectByScanning(engine, 'actions', 'speak');
  advance(2000); // past the voice wait, so the sound note shows
  texts.homeSpoken = visibleText();

  selectByScanning(engine, 'actions', 'clear');
  selectByScanning(engine, 'actions', 'speak');
  texts.homeEmptySpeak = visibleText();

  selectByScanning(engine, 'actions', 'settings');
  texts.settings = visibleText();

  selectByScanning(engine, 'nav', 'faster');
  for (let i = 0; i < 3; i++) selectByScanning(engine, 'nav', 'faster');
  texts.settingsFastest = visibleText();
  for (let i = 0; i < 13; i++) selectByScanning(engine, 'nav', 'slower');
  texts.settingsSlowest = visibleText();

  selectByScanning(engine, 'pause-group', 'pause-scanning');
  texts.settingsPaused = visibleText();
  return texts;
}

/** Network APIs a static, offline app must never touch. */
export function stubNetwork() {
  const fetchStub = vi.fn(() => Promise.reject(new Error('network is off')));
  const beacon = vi.fn(() => false);
  const xhr = vi.fn();
  const ws = vi.fn();
  const es = vi.fn();
  vi.stubGlobal('fetch', fetchStub);
  vi.stubGlobal('XMLHttpRequest', xhr);
  vi.stubGlobal('WebSocket', ws);
  vi.stubGlobal('EventSource', es);
  Object.defineProperty(navigator, 'sendBeacon', { value: beacon, configurable: true, writable: true });
  return { fetchStub, beacon, xhr, ws, es };
}

export function expectQuiet(n: ReturnType<typeof stubNetwork>) {
  expect(n.fetchStub).not.toHaveBeenCalled();
  expect(n.beacon).not.toHaveBeenCalled();
  expect(n.xhr).not.toHaveBeenCalled();
  expect(n.ws).not.toHaveBeenCalled();
  expect(n.es).not.toHaveBeenCalled();
}

/** Highlight order for one full cycle of the groups on the current screen. */
function groupCycle(engine: ScanEngine, speedMs: number, groups: number): string[] {
  const seen: string[] = [];
  const off = engine.onEvent((e) => {
    if (e.type === 'highlight') seen.push(e.targetId);
  });
  advance(speedMs * (groups + 1) + 50);
  off();
  return seen;
}

/** The order of every group and item in the tree, and the first highlights at one speed. */
export function scanOrderAt(speedMs: number): { home: unknown; settings: unknown } {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ scanSpeedMs: speedMs, switchKey: ' ' }));
  render(<App />);
  const engine = probe.engine();
  goHome(engine);
  const shape = () =>
    engine.getTree()!.groups.map((g) => [g.id, ...g.items.map((i) => i.id)]);
  const home = { tree: shape(), cycle: groupCycle(engine, speedMs, engine.getTree()!.groups.length) };
  pressOn(engine, 'actions');
  pressOn(engine, 'actions/settings');
  advance(engine.getConfig().postSelectDelayMs + 100);
  const settings = { tree: shape(), cycle: groupCycle(engine, speedMs, engine.getTree()!.groups.length) };
  cleanup();
  probe.restore();
  probe = probeEngine();
  return { home, settings };
}

