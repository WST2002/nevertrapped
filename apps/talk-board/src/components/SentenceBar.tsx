import { SENTENCE_PLACEHOLDER } from '../data/text';

export { SENTENCE_PLACEHOLDER };

/** `spoken`: the sentence was just spoken, so the bar shows it as the caption. */
export function SentenceBar({ sentence, spoken = false }: { sentence: string; spoken?: boolean }) {
  return (
    <div className={spoken ? 'sentence-bar is-spoken' : 'sentence-bar'} data-testid="sentence">
      {sentence === '' ? SENTENCE_PLACEHOLDER : sentence}
    </div>
  );
}
