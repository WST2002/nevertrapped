// Pure helpers on the list of chosen phrases. The Sentence is derived from the
// list, so Undo never has to guess where a phrase ends.

export function appendPhrase(phrases: readonly string[], phrase: string): string[] {
  return [...phrases, phrase];
}

/** Removes only the last phrase. An empty list stays empty. */
export function undoPhrase(phrases: readonly string[]): string[] {
  return phrases.slice(0, -1);
}

export function clearSentence(): string[] {
  return [];
}

/** Phrases joined in order with one space. '' for an empty list. */
export function formatSentence(phrases: readonly string[]): string {
  return phrases.join(' ');
}
