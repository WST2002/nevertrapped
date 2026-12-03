/**
 * Wording, network use and scan order.
 * Requirements: 5.14, 8.12, 8.13, 9.5.
 *
 * Fast checks: render each screen and read its text, stub every network API,
 * and compare scan order across speeds. The heavier property runs are in
 * wording.property.test.tsx.
 */
import { render } from '@testing-library/react';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { PHRASE_GROUPS, slugify } from '../src/data/phrases';
import { advance, goHome, selectByScanning } from './helpers';
import {
  CLAIM_TERMS,
  DEVELOPER_TERMS,
  collectScreenTexts,
  currentProbe,
  expectQuiet,
  scanOrderAt,
  setupWordingLifecycle,
  stubNetwork,
} from './wordingKit';

setupWordingLifecycle();
const probe = { engine: () => currentProbe().engine() };

describe('wording (Requirements 8.12, 8.13)', () => {
  it('shows plain text on every screen: no developer words, no claims', () => {
    const texts = collectScreenTexts();
    expect(texts.start).toContain('Press SPACE or tap here to start');
    expect(texts.home).toContain('communication aid prototype');
    expect(texts.homeSpoken).toContain('Sound is not available on this device.');
    expect(texts.settingsFastest).toContain('This is the fastest speed');
    expect(texts.settingsSlowest).toContain('This is the slowest speed');
    expect(texts.settingsPaused).toContain('Scanning is paused. Press to start again.');
    for (const [name, text] of Object.entries(texts)) {
      for (const term of [...DEVELOPER_TERMS, ...CLAIM_TERMS]) {
        expect(text, ` matched ${term}`).not.toMatch(term);
      }
    }
  });
  it('keeps every phrase free of banned words', () => {
    for (const g of PHRASE_GROUPS) {
      const all = [g.label, ...g.phrases].join('\n');
      for (const term of [...DEVELOPER_TERMS, ...CLAIM_TERMS]) expect(all).not.toMatch(term);
    }
  });
});

describe('network use (Requirement 9.5)', () => {
  it('makes no network call while building, speaking and changing settings', () => {
    const net = stubNetwork();
    render(<App />);
    const engine = probe.engine();
    goHome(engine);
    selectByScanning(engine, 'needs', slugify(PHRASE_GROUPS[0].phrases[0]));
    selectByScanning(engine, 'actions', 'speak');
    advance(2000);
    selectByScanning(engine, 'actions', 'settings');
    selectByScanning(engine, 'nav', 'faster');
    selectByScanning(engine, 'switch-key', 'enter');
    expectQuiet(net);
  });

  it('makes no network call when speech works', () => {
    const net = stubNetwork();
    const speak = vi.fn();
    (window as unknown as { speechSynthesis: unknown }).speechSynthesis = {
      getVoices: () => [{ lang: 'en-US', name: 'Test' }],
      speak,
      cancel: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    };
    vi.stubGlobal(
      'SpeechSynthesisUtterance',
      class {
        constructor(public text: string) {}
      },
    );
    render(<App />);
    const engine = probe.engine();
    goHome(engine);
    selectByScanning(engine, 'needs', slugify(PHRASE_GROUPS[0].phrases[0]));
    selectByScanning(engine, 'actions', 'speak');
    expect(speak).toHaveBeenCalledTimes(1);
    expectQuiet(net);
  });

  it('has no network code in the source files', () => {
    const root = resolve(__dirname, '../src');
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.(ts|tsx)$/.test(name)) files.push(p);
      }
    };
    walk(root);
    expect(files.length).toBeGreaterThan(5);
    for (const f of files) {
      const code = readFileSync(f, 'utf8');
      expect(code, f).not.toMatch(/\bfetch\s*\(|XMLHttpRequest|sendBeacon|WebSocket|EventSource/);
    }
  });
});

describe('scan order across speeds (Requirement 5.14)', () => {
  it('scans Home and Settings in the same order at the slowest, default and fastest speed', () => {
    const base = scanOrderAt(1000);
    expect(scanOrderAt(600)).toEqual(base);
    expect(scanOrderAt(3000)).toEqual(base);
  });
});
