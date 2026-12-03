export interface PhraseGroup {
  id: string;
  label: string;
  /** One emoji per group, shown on every phrase tile. Decorative. */
  icon: string;
  phrases: string[];
  /** One emoji per phrase, shown on its tile. Decorative. */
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
    phraseIcons: { happy: '😊', tired: '😴', scared: '😨', bored: '😐', 'thank you': '🙂' },
  },
  {
    id: 'people',
    label: 'People',
    icon: '👪',
    phrases: ['Mum', 'Dad', 'nurse', 'doctor', 'my friend'],
    phraseIcons: { Mum: '👩', Dad: '👨', nurse: '🧑‍⚕️', doctor: '🩺', 'my friend': '🧑‍🤝‍🧑' },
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
