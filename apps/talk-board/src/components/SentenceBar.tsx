export const SENTENCE_PLACEHOLDER = 'Your sentence will show here';

export function SentenceBar({ sentence }: { sentence: string }) {
  return (
    <div className="sentence-bar" data-testid="sentence">
      {sentence === '' ? SENTENCE_PLACEHOLDER : sentence}
    </div>
  );
}
