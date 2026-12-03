import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { buildAutopsy, renderAutopsyText } from '@nevertrapped/journeys/shared-core';
import { TrapReportCard, describeStep } from '../src/components/TrapReportCard';
import { EscapedCard } from '../src/components/EscapedCard';

describe('result cards', () => {
  it('TrapReportCard shows the same rows and wording as renderAutopsyText, with the step as a sentence', () => {
    const autopsy = buildAutopsy({
      journeyName: 'Say I am thirsty',
      app: 'monster-lab',
      stepIndex: 1,
      step: { select: 'Speak' },
      screenId: 'home',
      lastHighlightedGroupId: 'actions',
      selectFailure: { target: 'Speak', reason: 'hidden or disabled', pressesUsed: 2, pressBudget: 12 },
    });
    const { container } = render(<TrapReportCard autopsy={autopsy} />);
    expect(container.querySelector('h2')!.textContent).toContain('USER TRAPPED');
    const shown = Array.from(container.querySelectorAll('.report__row')).map(
      (r) => `${r.querySelector('dt')!.textContent}: ${r.querySelector('dd')!.textContent}`,
    );
    const expected = renderAutopsyText(autopsy)
      .split('\n')
      .slice(1)
      .map((l) => l.trim())
      .map((l) => (l.startsWith('Step: ') ? `Step: ${describeStep(autopsy.step)}` : l));
    const journey = `Journey: ${autopsy.journeyName}`;
    expect([journey, ...expected]).toEqual(shown);
    expect(container.querySelector('[data-field="lastHighlightedItemId"]')).toBeNull();
  });

  it('EscapedCard shows heading, symbol and presses', () => {
    const { container } = render(<EscapedCard pressesUsed={4} pressBudget={12} />);
    expect(container.querySelector('h2')!.textContent).toContain('ESCAPED');
    expect(container.querySelector('.result-card__symbol')).not.toBeNull();
    expect(container.textContent).toContain('Presses used: 4 of 12');
  });
});
