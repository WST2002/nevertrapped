import '../cards.css';

export interface EscapedCardProps {
  pressesUsed: number;
  pressBudget?: number;
  /** True for the No_Monster run: there was no trap to fix. */
  nothingBlocked?: boolean;
}

/** The ESCAPED_Card. State is shown by the heading text and a symbol, not colour alone. */
export function EscapedCard({ pressesUsed, pressBudget = 12, nothingBlocked = false }: EscapedCardProps) {
  return (
    <section className="result-card result-card--escaped" aria-labelledby="escaped-heading" data-testid="escaped-card">
      <h2 id="escaped-heading" className="result-card__heading">
        <span aria-hidden="true" className="result-card__symbol">
          {'\u2714'}
        </span>{' '}
        ESCAPED
      </h2>
      {nothingBlocked ? <p className="result-card__note">Nothing blocked the ghost user.</p> : null}
      <p className="result-card__presses">{`Presses used: ${pressesUsed} of ${pressBudget}`}</p>
    </section>
  );
}
