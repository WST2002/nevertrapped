import '../cards.css';

/** The ESCAPED_Card. State is shown by the heading text and a symbol, not colour alone. */
export function EscapedCard({ pressesUsed, pressBudget = 12 }: { pressesUsed: number; pressBudget?: number }) {
  return (
    <section className="result-card result-card--escaped" aria-labelledby="escaped-heading" data-testid="escaped-card">
      <h2 id="escaped-heading" className="result-card__heading">
        <span aria-hidden="true" className="result-card__symbol">
          {'\u2714'}
        </span>{' '}
        ESCAPED
      </h2>
      <p className="result-card__presses">{`Presses used: ${pressesUsed} of ${pressBudget}`}</p>
    </section>
  );
}
