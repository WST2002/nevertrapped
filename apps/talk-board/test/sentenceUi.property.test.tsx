/**
 * Property tests for sentence building through the real UI, driven with the
 * switch only (key presses on the real scan engine, fake timers).
 *
 * Each run renders a fresh app, so these use 40 runs instead of 100. That is
 * above the floor of 25 and keeps the file fast.
 */
import { cleanup, render, screen } from '@testing-library/react';
import fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ScanEngine } from '@nevertrapped/scan-core';
import { App, MESSAGE_MS } from '../src/App';
import { PHRASE_GROUPS, slugify } from '../src/data/phrases';
import { CHOOSE_PHRASE_FIRST, SENTENCE_PLACEHOLDER } from '../src/data/text';
import { formatSentence } from '../src/state/sentenceStore';
import {
  advance,
  goHome,
  pressKey,
  scanTo,
  probeEngine,
  stubLayout,
  useScanTimers,
  type EngineProbe,
} from './helpers';

const NUM_RUNS = 40;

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
});

/** Starts a fresh app on the Home screen, throwing away the previous run. */
function freshHome(): ScanEngine {
  cleanup();
  probe?.restore();
  localStorage.clear();
  probe = probeEngine();
  render(<App />);
  const engine = probe.engine();
  goHome(engine);
  return engine;
}

const sentenceEl = () => screen.getByTestId('sentence');
const captionEl = () => screen.getByTestId('caption');

type Phrase = { group: string; text: string };
const phraseArb: fc.Arbitrary<Phrase> = fc.constantFrom(
  ...PHRASE_GROUPS.flatMap((g) => g.phrases.map((text) => ({ group: g.id, text }))),
);

type Op = { kind: 'phrase'; phrase: Phrase } | { kind: 'speak' } | { kind: 'undo' } | { kind: 'clear' };
const opArb: fc.Arbitrary<Op> = fc.oneof(
  { weight: 3, arbitrary: phraseArb.map((phrase): Op => ({ kind: 'phrase', phrase })) },
  { weight: 1, arbitrary: fc.constant<Op>({ kind: 'speak' }) },
  { weight: 1, arbitrary: fc.constant<Op>({ kind: 'undo' }) },
  { weight: 1, arbitrary: fc.constant<Op>({ kind: 'clear' }) },
);
const historyArb = fc.array(opArb, { maxLength: 4 });
/** Idle time before the next action, so the highlight starts in different places. */
const idleArb = fc.integer({ min: 0, max: 30 }).map((n) => n * 100);

/**
 * Waits for the highlight to reach `id`, then presses once it has stayed there
 * for 300 ms (past the press debounce). If the highlight moves on while
 * waiting, it waits for the next visit. This keeps idle time from making the
 * test press at the wrong moment.
 */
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
function run(engine: ScanEngine, op: Op): void {
  if (op.kind === 'phrase') selectByScanning(engine, op.phrase.group, slugify(op.phrase.text));
  else selectByScanning(engine, 'actions', op.kind);
}

describe('sentence building in the UI', () => {
  // Feature: talk-board, Property 2: Clearing always empties the sentence and the caption
  // **Validates: Requirements 3.4, 3.5**
  it('Property 2: Clear always empties the sentence and the caption', () => {
    fc.assert(
      fc.property(historyArb, idleArb, (history, idle) => {
        const engine = freshHome();
        for (const op of history) run(engine, op);
        advance(idle);
        pressOn(engine, 'actions');
        pressOn(engine, 'actions/clear');
        expect(sentenceEl().textContent).toBe(SENTENCE_PLACEHOLDER);
        expect(captionEl().textContent).toBe('');
      }),
      { numRuns: NUM_RUNS },
    );
  });

  // Feature: talk-board, Property 3: Selecting a phrase always returns the Highlight to the first group
  // **Validates: Requirements 2.7, 2.8, 3.3**
  it('Property 3: choosing a phrase returns the highlight to the first group, still scanning', () => {
    fc.assert(
      fc.property(historyArb, idleArb, phraseArb, (history, idle, phrase) => {
        const engine = freshHome();
        for (const op of history) run(engine, op);
        const before = sentenceEl().textContent === SENTENCE_PLACEHOLDER ? [] : [sentenceEl().textContent!];
        advance(idle);
        pressOn(engine, phrase.group);
        pressOn(engine, `${phrase.group}/${slugify(phrase.text)}`);
        // Straight after the press: no waiting for the engine's own delay.
        expect(engine.getFocusId()).toBe('needs');
        expect(engine.getState()).toBe('ScanningGroups');
        const expected = before.length === 0 ? phrase.text : `${before[0]} ${phrase.text}`;
        expect(sentenceEl().textContent).toBe(expected);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  // Feature: talk-board, Property 21: Undo on an empty sentence changes nothing
  // **Validates: Requirements 3.11, 3.12**
  it('Property 21: Undo on an empty sentence changes nothing, and Undo never touches the caption', () => {
    fc.assert(
      fc.property(fc.array(phraseArb, { maxLength: 3 }), fc.boolean(), idleArb, (phrases, speak, idle) => {
        const engine = freshHome();
        const error = vi.spyOn(console, 'error').mockImplementation(() => {});
        for (const p of phrases) run(engine, { kind: 'phrase', phrase: p });
        // Speak with whatever is there (an empty sentence gives the "choose a phrase" caption).
        if (speak) run(engine, { kind: 'speak' });

        // Non-empty: Undo removes one phrase and leaves the caption alone.
        if (phrases.length > 0) {
          const captionBefore = captionEl().textContent;
          run(engine, { kind: 'undo' });
          expect(captionEl().textContent).toBe(captionBefore);
          expect(sentenceEl().textContent).toBe(formatSentence(phrases.slice(0, -1).map((p) => p.text)) || SENTENCE_PLACEHOLDER);
          for (let i = 1; i < phrases.length; i++) run(engine, { kind: 'undo' });
          expect(captionEl().textContent).toBe(captionBefore);
        }

        // Now empty: more Undo changes nothing.
        expect(sentenceEl().textContent).toBe(SENTENCE_PLACEHOLDER);
        // "Choose a phrase first" is a short message: it shows, then clears by itself.
        if (speak && phrases.length === 0) {
          expect(captionEl().textContent).toBe(CHOOSE_PHRASE_FIRST);
          advance(MESSAGE_MS);
        }
        const captionBefore = captionEl().textContent;
        if (speak && phrases.length === 0) expect(captionBefore).toBe('');
        const setTree = vi.spyOn(engine, 'setTree');
        advance(idle);
        run(engine, { kind: 'undo' });
        expect(sentenceEl().textContent).toBe(SENTENCE_PLACEHOLDER);
        expect(captionEl().textContent).toBe(captionBefore);
        expect(setTree).not.toHaveBeenCalled();
        expect(error).not.toHaveBeenCalled();
      }),
      { numRuns: NUM_RUNS },
    );
  });

  // Feature: talk-board, Property 24: Each action leaves the highlight where the design says
  // **Validates: Requirements 3.3, 3.14, 3.15**
  it('Property 24: each action leaves the highlight where the design says', () => {
    const actionArb = fc.oneof(
      phraseArb.map((phrase): Op => ({ kind: 'phrase', phrase })),
      fc.constantFrom<Op>({ kind: 'clear' }, { kind: 'undo' }, { kind: 'speak' }),
    );
    fc.assert(
      fc.property(historyArb, idleArb, actionArb, (history, idle, action) => {
        const engine = freshHome();
        for (const op of history) run(engine, op);
        advance(idle);
        if (action.kind === 'phrase') pressOn(engine, action.phrase.group);
        else pressOn(engine, 'actions');
        pressOn(
          engine,
          action.kind === 'phrase' ? `${action.phrase.group}/${slugify(action.phrase.text)}` : `actions/${action.kind}`,
        );
        // Phrase and Clear rebuild the screen and restart scanning at once. Undo and Speak keep the
        // screen, so the highlight comes back after the short pause that follows a selection.
        const toFirstGroup = action.kind === 'phrase' || action.kind === 'clear';
        if (!toFirstGroup) advance(engine.getConfig().postSelectDelayMs + 10);
        const expected = toFirstGroup ? 'needs' : 'actions';
        expect(engine.getState()).toBe('ScanningGroups');
        expect(engine.getFocusId()).toBe(expected);
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
