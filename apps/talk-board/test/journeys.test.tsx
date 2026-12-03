import { cleanup, render } from '@testing-library/react';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { validateJourney } from '../../../packages/journeys/src/loader/journeySchema';
import { App } from '../src/App';
import { probeEngine, stubLayout, useScanTimers, type EngineProbe } from './helpers';
import { openScreen } from './oneSwitchSupport';

const JOURNEYS_DIR = resolve(__dirname, '../journeys');

type Step = { select: string } | { expect: Record<string, string> };
interface JourneyFile {
  name: string;
  app: string;
  maxPresses: number;
  steps: Step[];
}

const EXPECTED: Record<string, { name: string; steps: Step[] }> = {
  'say-i-am-thirsty.json': {
    name: 'Say I am thirsty',
    steps: [{ select: 'I am thirsty' }, { select: 'Speak' }, { expect: { spoken: 'I am thirsty' } }],
  },
  'say-i-need-help.json': {
    name: 'Say I need help',
    steps: [{ select: 'I need help' }, { select: 'Speak' }, { expect: { spoken: 'I need help' } }],
  },
  'change-scan-speed-and-return-home.json': {
    name: 'Change scan speed and return home',
    steps: [
      { select: 'Settings' },
      { select: 'Slower' },
      { expect: { text: '1.2 seconds' } },
      { select: 'Home' },
      { expect: { testId: 'sentence' } },
    ],
  },
  'build-and-clear-a-sentence.json': {
    name: 'Build and clear a sentence',
    steps: [
      { select: 'I am thirsty' },
      { select: 'I am hungry' },
      { expect: { text: 'I am thirsty I am hungry' } },
      { select: 'Clear' },
      { expect: { text: 'Your sentence will show here' } },
    ],
  },
  'undo-the-last-phrase.json': {
    name: 'Undo the last phrase',
    steps: [
      { select: 'I am thirsty' },
      { select: 'I am hungry' },
      { select: 'Undo' },
      { select: 'Speak' },
      { expect: { spoken: 'I am thirsty' } },
    ],
  },
};

const read = (file: string): JourneyFile => JSON.parse(readFileSync(resolve(JOURNEYS_DIR, file), 'utf8'));

let probe: EngineProbe;
let restoreLayout: () => void;
let labels: Set<string> | undefined;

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

/** Reads the visible labels of every scan item on the Home and Settings screens. */
function collectLabels(): Set<string> {
  const found = new Set<string>();
  for (const name of ['home', 'settings'] as const) {
    const { unmount } = render(<App />);
    openScreen(probe.engine(), name);
    document.querySelectorAll('[data-scan-id]').forEach((el) => {
      // Same rule as the journey runner: the accessible name first, then the text.
      const text = (el.getAttribute('aria-label') || el.textContent)?.trim();
      if (text) found.add(text);
    });
    unmount();
  }
  return found;
}

describe('Talk Board journey files', () => {
  it('has exactly the five journey files', () => {
    expect(readdirSync(JOURNEYS_DIR).filter((f) => f.endsWith('.json')).sort()).toEqual(Object.keys(EXPECTED).sort());
  });

  describe.each(Object.keys(EXPECTED))('%s', (file) => {
    it('is valid and has the expected name, app, budget and steps', () => {
      const journey = read(file);
      expect(validateJourney(journey)).toEqual({ valid: true });
      expect(journey.name).toBe(EXPECTED[file]!.name);
      expect(journey.app).toBe('talk-board');
      expect(journey.maxPresses).toBeLessThanOrEqual(12);
      expect(journey.steps).toEqual(EXPECTED[file]!.steps);
    });

    it('selects only items that exist on the Home or Settings screen', () => {
      labels ??= collectLabels();
      for (const step of read(file).steps) {
        if ('select' in step) expect(labels, `no item named "${step.select}"`).toContain(step.select);
      }
    });
  });
});
