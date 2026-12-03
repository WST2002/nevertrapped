/**
 * UI polish pass: Properties 10 and 11, plus examples for the Home order,
 * the Start screen and the sentence placeholder.
 */
import { cleanup, render, screen } from '@testing-library/react';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { HOW_IT_WORKS_LINE } from '@nevertrapped/ui-theme';
import { App } from '../src/App';
import { SentenceBar, SENTENCE_PLACEHOLDER as BAR_PLACEHOLDER } from '../src/components/SentenceBar';
import { PHRASE_GROUPS } from '../src/data/phrases';
import { SENTENCE_PLACEHOLDER, START_NOTE_TEXT, START_WHO_FOR_TEXT } from '../src/data/text';
import { appendPhrase, formatSentence } from '../src/state/sentenceStore';
import { goHome } from './helpers';
import { CLAIM_TERMS, DEVELOPER_TERMS, collectScreenTexts, currentProbe, setupWordingLifecycle } from './wordingKit';
import { applicable, cascade, parseRules, readCss } from './cssRules';

setupWordingLifecycle();

const allPhrases = PHRASE_GROUPS.flatMap((g) => g.phrases);
const EXTRA_TERMS: RegExp[] = [/scan group/i, /ScanItem/, /ScanRoot/, /invariant/i, /autopsy/i, /journey/i, /\bAI\b/, /robot/i];

describe('Property 10: sentence growth and wrapping', () => {
  // Feature: ui-polish-pass, Property 10: Appending a phrase always extends the sentence by exactly that phrase, and long sentences wrap without hiding words
  // **Validates: Requirements 8.3, 8.4**
  it('shows the earlier text plus exactly the new phrase, and the CSS wraps long text', () => {
    fc.assert(
      fc.property(fc.array(fc.constantFrom(...allPhrases), { maxLength: 12 }), fc.constantFrom(...allPhrases), (before, next) => {
        const previous = formatSentence(before);
        const after = appendPhrase(before, next);
        expect(after).toEqual([...before, next]);
        const expected = formatSentence(after);
        expect(expected).toBe(previous === '' ? next : `${previous} ${next}`);

        const { unmount, getByTestId } = render(<SentenceBar sentence={expected} />);
        expect(getByTestId('sentence').textContent).toBe(expected);
        unmount();
      }),
      { numRuns: 100 },
    );

    const rules = applicable(parseRules(readCss('../src/theme.css')), { reducedMotion: false });
    const sel = ['.sentence-bar'];
    expect(cascade(rules, sel, 'overflow-wrap')).toMatch(/anywhere|break-word/);
    expect(cascade(rules, sel, 'white-space') ?? 'normal').not.toMatch(/nowrap|pre\b/);
    expect(cascade(rules, sel, 'text-overflow')).toBeUndefined();
    expect(cascade(rules, sel, 'overflow') ?? 'visible').not.toMatch(/hidden|clip/);
    expect(cascade(rules, sel, 'max-height')).toBeUndefined();
  });
});

describe('Property 11: wording on every screen', () => {
  // Feature: ui-polish-pass, Property 11: No screen of either app ever shows a developer term or a prohibited claim
  // **Validates: Requirements 7.7, 9.1, 9.4**
  it('no screen text, how-it-works line or start line has a banned term', () => {
    const texts = [
      ...Object.values(collectScreenTexts()),
      HOW_IT_WORKS_LINE,
      START_WHO_FOR_TEXT,
      START_NOTE_TEXT,
    ];
    const terms = [...DEVELOPER_TERMS, ...CLAIM_TERMS, ...EXTRA_TERMS];
    fc.assert(
      fc.property(fc.constantFrom(...texts), fc.constantFrom(...terms), (text, term) => !term.test(text)),
      { numRuns: 200 },
    );
  });
});

describe('Talk Board start screen, Home and placeholder', () => {
  it('Start shows the name heading, one who-it-is-for line and the prototype note', () => {
    render(<App />);
    expect(screen.getByRole('heading', { level: 1, name: 'Talk Board' })).toBeTruthy();
    expect(screen.getByText(START_WHO_FOR_TEXT)).toBeTruthy();
    expect(screen.getByText('Communication aid prototype')).toBe(screen.getByText(START_NOTE_TEXT));
    cleanup();
  });

  it('Home lists the sentence bar, then the actions, then the phrases, with the how-it-works line', () => {
    const { container } = render(<App />);
    goHome(currentProbe().engine());
    expect(screen.getByText(HOW_IT_WORKS_LINE)).toBeTruthy();
    const bar = container.querySelector('.sentence-bar')!;
    const actions = container.querySelector('[data-scan-group="actions"]')!;
    const grid = container.querySelector('.phrase-grid')!;
    const before = (a: Element, b: Element) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(before(bar, actions)).toBe(true);
    expect(before(actions, grid)).toBe(true);
    const labels = Array.from(actions.querySelectorAll('[data-scan-id]')).map((e) => e.textContent?.trim());
    expect(labels).toEqual(['Speak', 'Undo', 'Clear', 'Settings']);
  });

  it('shows the shared placeholder when the sentence is empty', () => {
    expect(SENTENCE_PLACEHOLDER).toBe('Your sentence will show here');
    expect(BAR_PLACEHOLDER).toBe(SENTENCE_PLACEHOLDER);
    const { getByTestId } = render(<SentenceBar sentence="" />);
    expect(getByTestId('sentence').textContent).toBe(SENTENCE_PLACEHOLDER);
  });
});
