export interface PhraseGroup {
  id: string;
  label: string;
  /** One emoji per group, shown on every phrase tile. Decorative. */
  icon: string;
  /** The text each phrase adds to the sentence. Its tile shows `tileLabel(text)`. */
  phrases: string[];
  /** One emoji per phrase, keyed by its tile label, shown on its tile. Decorative. */
  phraseIcons: Record<string, string>;
}

export const PHRASE_GROUPS: PhraseGroup[] = [
  {
    id: 'needs',
    label: 'Needs',
    icon: '🥤',
    phrases: ['I am thirsty', 'I am hungry', 'I need the toilet', 'I am in pain', 'I am cold', 'I am hot'],
    phraseIcons: { 'I am thirsty': '🥤', 'I am hungry': '🍽️', 'I need the toilet': '🚻', 'I am in pain': '🤕', 'I am cold': '🥶', 'I am hot': '🥵' },
  },
  {
    id: 'feelings',
    label: 'Feelings',
    icon: '😊',
    phrases: ['happy', 'tired', 'scared', 'bored', 'thank you'],
    phraseIcons: { Happy: '😊', Tired: '😴', Scared: '😨', Bored: '😐', 'Thank you': '🙂' },
  },
  {
    id: 'people',
    label: 'People',
    icon: '👪',
    phrases: ['Mum', 'Dad', 'nurse', 'doctor', 'my friend'],
    phraseIcons: { Mum: '👩', Dad: '👨', Nurse: '🧑‍⚕️', Doctor: '🩺', 'My friend': '🧑‍🤝‍🧑' },
  },
  {
    id: 'quick-replies',
    label: 'Quick replies',
    icon: '💬',
    phrases: ['Yes', 'No', 'Wait', 'I need help', 'Please repeat'],
    phraseIcons: { Yes: '👍', No: '👎', Wait: '✋', 'I need help': '🆘', 'Please repeat': '🔁' },
  },
];

/** Stable local item id for a phrase: lower case, words joined by "-". */
export function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** The label on a phrase tile: the phrase text with a capital first letter. */
export function tileLabel(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
