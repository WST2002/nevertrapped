/**
 * UI polish pass, Property 11 for Family Phone: no developer term or
 * prohibited claim on the Start screen or Home.
 */
import { afterEach, describe, it } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import fc from 'fast-check';
import { ScanEngine } from '@nevertrapped/scan-core';
import { FAMILY_PHONE_HOW_IT_WORKS_LINE } from '@nevertrapped/ui-theme';
import { App, START_NOTE_TEXT, START_WHO_FOR_TEXT } from '../src/App';

const TERMS: RegExp[] = [
  /scan\s*group/i, /scan\s*item/i, /scan\s*root/i, /\binvariants?\b/i, /\bjourneys?\b/i, /\bautopsy\b/i,
  /property[-\s]?based/i, /\bghost\b/i, /\brobot\b/i, /\bAI\b/, /\bdata-scan/i, /\bundefined\b/, /\bnull\b/,
  /\bmedical(ly)?\b/i, /\bclinical(ly)?\b/i, /\btherap(y|ies|eutic)\b/i, /\btreatment\b/i, /\bdiagnos/i,
  /\bcertif/i, /\bapproved\b/i, /\bFDA\b/, /\blegal(ly)?\b/i, /\bcure[sd]?\b/i,
];

afterEach(cleanup);

describe('Property 11: Family Phone wording', () => {
  // Feature: ui-polish-pass, Property 11: No screen of either app ever shows a developer term or a prohibited claim
  // **Validates: Requirements 7.7, 9.2, 9.4**
  it('Start, Home and the shared lines contain no banned term', () => {
    const original = HTMLElement.prototype.getBoundingClientRect;
    HTMLElement.prototype.getBoundingClientRect = () =>
      ({ x: 0, y: 0, top: 0, left: 0, right: 100, bottom: 40, width: 100, height: 40, toJSON: () => ({}) }) as DOMRect;
    const engine = new ScanEngine({ scanSpeedMs: 1000, switchKey: ' ', budget: 12 });
    engine.start();
    try {
      const texts: string[] = [START_WHO_FOR_TEXT, START_NOTE_TEXT, FAMILY_PHONE_HOW_IT_WORKS_LINE];
      const { container } = render(<App engine={engine} />);
      texts.push(container.textContent ?? '');
      act(() => engine.press());
      texts.push(container.textContent ?? '');
      fc.assert(
        fc.property(fc.constantFrom(...texts), fc.constantFrom(...TERMS), (text, term) => !term.test(text)),
        { numRuns: 100 },
      );
    } finally {
      engine.destroy();
      HTMLElement.prototype.getBoundingClientRect = original;
    }
  });
});
