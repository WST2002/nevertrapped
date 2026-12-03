import { SENTENCE_PLACEHOLDER } from '../data/text';

export { SENTENCE_PLACEHOLDER };

export function SentenceBar({ sentence }: { sentence: string }) {
  return (
    <div className="sentence-bar" data-testid="sentence">
      {sentence === '' ? SENTENCE_PLACEHOLDER : sentence}
    </div>
  );
}
