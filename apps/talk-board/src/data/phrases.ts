export interface PhraseGroup {
  id: string;
  label: string;
  phrases: string[];
}

export const PHRASE_GROUPS: PhraseGroup[] = [
  {
    id: 'needs',
    label: 'Needs',
    phrases: ['I am thirsty', 'I am hungry', 'I need the toilet', 'I am in pain', 'I am cold', 'I am hot'],
  },
  {
    id: 'feelings',
    label: 'Feelings',
    phrases: ['happy', 'tired', 'scared', 'bored', 'thank you'],
  },
  {
    id: 'people',
    label: 'People',
    phrases: ['Mum', 'Dad', 'nurse', 'doctor', 'my friend'],
  },
  {
    id: 'quick-replies',
    label: 'Quick replies',
    phrases: ['Yes', 'No', 'Wait', 'I need help', 'Please repeat'],
  },
];

/** Stable local item id for a phrase: lower case, words joined by "-". */
export function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}
