/**
 * Property tests for speaking and the page hook, through the real UI, driven
 * with the switch only (key presses on the real scan engine, fake timers).
 *
 * Each run renders a fresh app, so these use 30 runs instead of 100. That is
 * above the floor of 25 and keeps the file fast.
 */
import { cleanup, render, screen } from '@testing-library/react';
import fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ScanEngine } from '@nevertrapped/scan-core';
import { App } from '../src/App';
import { SOUND_NOTE } from '../src/components/Caption';
import { PHRASE_GROUPS, slugify } from '../src/data/phrases';
import { SENTENCE_PLACEHOLDER } from '../src/data/text';
import { VOICE_WAIT_MS } from '../src/speech/speechService';
import { advance, goHome, pressKey, probeEngine, scanTo, stubLayout, useScanTimers, type EngineProbe } from './helpers';

const NUM_RUNS = 30;

let probe: EngineProbe;
let restoreLayout: () => void;

beforeEach(() => {
  restoreLayout = stubLayout();
  useScanTimers();
});

afterEach(() => {
  cleanup();
  probe?.restore();
  restoreLayout();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// ---- Fake speech, installed on the page before the app starts ----------------------------------

/** How speech behaves on the device in a run. */
type Voice = 'normal' | 'missing' | 'throws' | 'never';
const voiceArb = fc.constantFrom<Voice>('normal', 'missing', 'throws', 'never');
const hasVoice = (v: Voice) => v === 'normal';

class FakeUtterance {
  voice: unknown;
  constructor(public text: string) {}
}

interface FakeSynth {
  spoken: string[];
  cancel: ReturnType<typeof vi.fn>;
}

function installSpeech(mode: Voice): FakeSynth {
  const spoken: string[] = [];
  const cancel = vi.fn();
  vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance);
  if (mode === 'missing') {
    vi.stubGlobal('speechSynthesis', undefined);
  } else {
    const target = new EventTarget();
    vi.stubGlobal('speechSynthesis', {
      getVoices: () => (mode === 'never' ? [] : [{ lang: 'en-GB', name: 'English' }]),
      cancel,
      speak: (u: FakeUtterance) => {
        if (mode === 'throws') throw new Error('speech failed');
        spoken.push(u.text);
      },
      addEventListener: target.addEventListener.bind(target),
      removeEventListener: target.removeEventListener.bind(target),
    });
  }
  return { spoken, cancel };
}

// ---- Driving the app with the switch only ------------------------------------------------------

/** Starts a fresh app on the Home screen, throwing away the previous run. */
function freshHome(mode: Voice): { engine: ScanEngine; synth: FakeSynth } {
  cleanup();
  probe?.restore();
  localStorage.clear();
  const synth = installSpeech(mode);
  probe = probeEngine();
  render(<App />);
  const engine = probe.engine();
  goHome(engine);
  return { engine, synth };
}

const sentenceEl = () => screen.getByTestId('sentence');
const captionEl = () => screen.getByTestId('caption');

/** Waits for the highlight to stay on `id` for 300 ms (past the press debounce), then presses once. */
function pressOn(engine: ScanEngine, id: string): void {
  for (let tries = 0; tries < 5; tries++) {
    scanTo(engine, id);
    advance(300);
    if (engine.getFocusId() === id) {
      pressKey();
      return;
    }
  }
  throw new Error(`The highlight would not stay on "${id}".`);
}

/** Selects one item with the switch only, then lets the short pause after a selection end. */
function selectByScanning(engine: ScanEngine, groupId: string, itemId: string): void {
  pressOn(engine, groupId);
  pressOn(engine, `${groupId}/${itemId}`);
  advance(engine.getConfig().postSelectDelayMs + 100);
}

type Phrase = { group: string; text: string };
const phraseArb: fc.Arbitrary<Phrase> = fc.constantFrom(
  ...PHRASE_GROUPS.flatMap((g) => g.phrases.map((text) => ({ group: g.id, text }))),
);
const sentenceArb = fc.array(phraseArb, { minLength: 1, maxLength: 3 });

function choose(engine: ScanEngine, phrases: Phrase[]): string {
  for (const p of phrases) selectByScanning(engine, p.group, slugify(p.text));
  return phrases.map((p) => p.text).join(' ');
}

function speak(engine: ScanEngine): void {
  selectByScanning(engine, 'actions', 'speak');
}

/** After a Speak with no voice, the Sound_Note may appear once the voice wait is over. */
function settleVoiceWait(): void {
  advance(VOICE_WAIT_MS + 100);
}

const lastSpoken = () => window.__neverTrapped?.getLastSpoken?.();

describe('speaking in the UI', () => {
  // Feature: talk-board, Property 4: Speak never changes the sentence shown in the bar
  // **Validates: Requirements 3.8, 4.10**
  it('Property 4: Speak never changes the sentence shown in the bar', () => {
    fc.assert(
      fc.property(voiceArb, sentenceArb, fc.integer({ min: 1, max: 3 }), (mode, phrases, times) => {
        const { engine } = freshHome(mode);
        const sentence = choose(engine, phrases);
        expect(sentenceEl().textContent).toBe(sentence);
        for (let i = 0; i < times; i++) {
          speak(engine);
          expect(sentenceEl().textContent).toBe(sentence);
        }
        settleVoiceWait();
        expect(sentenceEl().textContent).toBe(sentence);
        expect(sentenceEl().textContent).not.toBe(SENTENCE_PLACEHOLDER);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  // Feature: talk-board, Property 5: Speaking a non-empty sentence records it and shows it, with or without a voice
  // **Validates: Requirements 4.1, 4.2, 4.3, 4.6, 4.7, 4.8**
  it('Property 5: speaking records the sentence and shows it, with or without a voice', () => {
    fc.assert(
      fc.property(voiceArb, sentenceArb, (mode, phrases) => {
        const { engine, synth } = freshHome(mode);
        const sentence = choose(engine, phrases);
        expect(lastSpoken()).toBe('');

        speak(engine);
        // Recorded and shown straight away, whatever the device can do.
        expect(lastSpoken()).toBe(sentence);
        expect(captionEl().textContent).toContain(sentence);
        settleVoiceWait();

        if (hasVoice(mode)) {
          expect(synth.spoken).toEqual([sentence]);
          expect(captionEl().textContent).toBe(sentence);
        } else {
          expect(synth.spoken).toEqual([]);
          expect(captionEl().textContent).toBe(`${sentence} ${SOUND_NOTE}`);
        }
        // Speaking never stops the scan.
        expect(lastSpoken()).toBe(sentence);
        expect(engine.getState()).toBe('ScanningGroups');
        expect(screen.queryByRole('dialog')).toBeNull();
      }),
      { numRuns: NUM_RUNS },
    );
  });
});

describe('page hook in the UI', () => {
  type Op = { kind: 'phrase'; phrase: Phrase } | { kind: 'speak' } | { kind: 'settings' };
  const opArb: fc.Arbitrary<Op> = fc.oneof(
    { weight: 3, arbitrary: phraseArb.map((phrase): Op => ({ kind: 'phrase', phrase })) },
    { weight: 2, arbitrary: fc.constant<Op>({ kind: 'speak' }) },
    { weight: 1, arbitrary: fc.constant<Op>({ kind: 'settings' }) },
  );

  // Feature: talk-board, Property 18: The page hook always reflects the live engine and the current Last_Spoken
  // **Validates: Requirements 10.2, 10.6, 10.7**
  it('Property 18: the page hook always reflects the live engine and the current Last_Spoken', () => {
    fc.assert(
      fc.property(voiceArb, fc.array(opArb, { maxLength: 5 }), (mode, ops) => {
        const { engine } = freshHome(mode);
        const hookMatches = () => {
          const hook = window.__neverTrapped;
          expect(hook).toBeDefined();
          expect(hook!.getTree()).toBe(engine.getTree());
          expect(hook!.getState()).toBe(engine.getState());
          expect(hook!.getFocusId()).toBe(engine.getFocusId());
          expect(hook!.getEvents()).toEqual(engine.getEvents());
          expect(typeof hook!.getLastSpoken).toBe('function');
        };

        // Before any Speak.
        hookMatches();
        expect(lastSpoken()).toBe('');

        const chosen: string[] = [];
        let expected = '';
        for (const op of ops) {
          if (op.kind === 'phrase') {
            selectByScanning(engine, op.phrase.group, slugify(op.phrase.text));
            chosen.push(op.phrase.text);
          } else if (op.kind === 'speak') {
            speak(engine);
            // An empty Speak records nothing; a real one records the sentence.
            if (chosen.length > 0) expected = chosen.join(' ');
          } else {
            // Home to Settings and back, with the switch only.
            selectByScanning(engine, 'actions', 'settings');
            expect(engine.getTree()?.screenId).toBe('settings');
            hookMatches();
            expect(lastSpoken()).toBe(expected);
            selectByScanning(engine, 'nav', 'home');
            expect(engine.getTree()?.screenId).toBe('home');
          }
          hookMatches();
          expect(lastSpoken()).toBe(expected);
        }
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
