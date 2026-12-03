import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { PHRASE_GROUPS } from '../src/data/phrases';
import { appendPhrase, undoPhrase, formatSentence } from '../src/state/sentenceStore';

const allPhrases = PHRASE_GROUPS.flatMap((g) => g.phrases);
const phraseArb = fc.constantFrom(...allPhrases);
const listArb = fc.array(phraseArb, { maxLength: 20 });

describe('sentence properties', () => {
  // Feature: talk-board, Property 1: Appending a phrase grows the sentence correctly
  // **Validates: Requirements 3.1, 3.2**
  it('Property 1: appending a phrase grows the sentence correctly', () => {
    fc.assert(
      fc.property(listArb, phraseArb, (list, phrase) => {
        const before = [...list];
        const next = appendPhrase(list, phrase);
        const expected = list.length === 0 ? phrase : formatSentence(list) + ' ' + phrase;
        expect(formatSentence(next)).toBe(expected);
        expect(next).toEqual([...list, phrase]);
        expect(list).toEqual(before);
      }),
      { numRuns: 100 },
    );
  });

  // Feature: talk-board, Property 20: Undo removes only the last phrase and undoes an append
  // **Validates: Requirements 3.9, 3.10**
  describe('Property 20: undo removes only the last phrase and undoes an append', () => {
    it('undo after append returns the original list', () => {
      fc.assert(
        fc.property(listArb, phraseArb, (list, phrase) => {
          expect(undoPhrase(appendPhrase(list, phrase))).toEqual(list);
        }),
        { numRuns: 100 },
      );
    });

    it('undo on a non-empty list drops only the last element', () => {
      fc.assert(
        fc.property(fc.array(phraseArb, { minLength: 1, maxLength: 20 }), (list) => {
          const before = [...list];
          const result = undoPhrase(list);
          expect(result).toEqual(list.slice(0, -1));
          expect(formatSentence(result)).toBe(formatSentence(list.slice(0, -1)));
          expect(list).toEqual(before);
        }),
        { numRuns: 100 },
      );
    });

    it('undoing n times on a list of length n gives the empty list and an empty sentence', () => {
      fc.assert(
        fc.property(listArb, (list) => {
          let current: string[] = list;
          for (let i = 0; i < list.length; i++) current = undoPhrase(current);
          expect(current).toEqual([]);
          expect(formatSentence(current)).toBe('');
        }),
        { numRuns: 100 },
      );
    });
  });
});
