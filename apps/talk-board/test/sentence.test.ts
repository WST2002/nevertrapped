import { describe, expect, it } from 'vitest';
import { PHRASE_GROUPS, slugify } from '../src/data/phrases';
import { CHOOSE_PHRASE_FIRST, SENTENCE_PLACEHOLDER } from '../src/data/text';
import {
  appendPhrase,
  clearSentence,
  formatSentence,
  undoPhrase,
} from '../src/state/sentenceStore';

describe('phrase groups', () => {
  it('lists the four groups in order', () => {
    expect(PHRASE_GROUPS.map((g) => g.label)).toEqual(['Needs', 'Feelings', 'People', 'Quick replies']);
  });

  it('has the exact phrases in order for each group', () => {
    const byLabel = Object.fromEntries(PHRASE_GROUPS.map((g) => [g.label, g.phrases]));
    expect(byLabel['Needs']).toEqual([
      'I am thirsty',
      'I am hungry',
      'I need the toilet',
      'I am in pain',
      'I am cold',
      'I am hot',
    ]);
    expect(byLabel['Feelings']).toEqual(['happy', 'tired', 'scared', 'bored', 'thank you']);
    expect(byLabel['People']).toEqual(['Mum', 'Dad', 'nurse', 'doctor', 'my friend']);
    expect(byLabel['Quick replies']).toEqual(['Yes', 'No', 'Wait', 'I need help', 'Please repeat']);
  });

  it('makes a stable slug for item ids', () => {
    expect(slugify('I need the toilet')).toBe('i-need-the-toilet');
  });
});

describe('sentence building', () => {
  it('appends phrases in order', () => {
    let list: string[] = [];
    list = appendPhrase(list, 'I am thirsty');
    list = appendPhrase(list, 'I am hungry');
    expect(list).toEqual(['I am thirsty', 'I am hungry']);
    expect(formatSentence(list)).toBe('I am thirsty I am hungry');
  });

  it('puts no leading space before the first phrase', () => {
    expect(formatSentence(appendPhrase([], 'Yes'))).toBe('Yes');
  });

  it('does not change the list it was given', () => {
    const before = ['Yes'];
    appendPhrase(before, 'No');
    expect(before).toEqual(['Yes']);
  });

  it('formats an empty list as an empty string', () => {
    expect(formatSentence([])).toBe('');
  });

  it('clears to an empty list', () => {
    expect(clearSentence()).toEqual([]);
    expect(formatSentence(clearSentence())).toBe('');
  });
});

describe('undoPhrase', () => {
  it('removes only the last phrase', () => {
    expect(undoPhrase(['I am thirsty', 'I am hungry'])).toEqual(['I am thirsty']);
  });

  it('walks back to empty with repeated undo', () => {
    let list = ['a', 'b', 'c'];
    list = undoPhrase(list);
    expect(list).toEqual(['a', 'b']);
    list = undoPhrase(list);
    list = undoPhrase(list);
    expect(list).toEqual([]);
  });

  it('returns an empty list when undoing an empty list', () => {
    expect(undoPhrase([])).toEqual([]);
  });

  it('does not change the list it was given', () => {
    const before = ['a', 'b'];
    undoPhrase(before);
    expect(before).toEqual(['a', 'b']);
  });
});

describe('UI text constants', () => {
  it('holds the placeholder and the empty-speak caption', () => {
    expect(SENTENCE_PLACEHOLDER).toBe('Your sentence will show here');
    expect(CHOOSE_PHRASE_FIRST).toBe('Choose a phrase first');
  });
});
