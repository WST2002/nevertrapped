import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { buildAutopsy } from '@nevertrapped/journeys/shared-core';
import { TrapReportCard } from '../src/components/TrapReportCard';
import { EscapedCard } from '../src/components/EscapedCard';

describe('result cards', () => {
  it('TrapReportCard leads with Reason, Step and Hint, then presses and target, with where it happened under Details', () => {
    const autopsy = buildAutopsy({
      journeyName: 'Say I am thirsty',
      app: 'monster-lab',
      stepIndex: 1,
      step: { select: 'Speak' },
      screenId: 'task-copy',
      lastHighlightedGroupId: 'actions',
      selectFailure: { target: 'Speak', reason: 'hidden or disabled', pressesUsed: 2, pressBudget: 12 },
    });
    const { container } = render(<TrapReportCard autopsy={autopsy} />);
    expect(container.querySelector('h2')!.textContent).toContain('USER TRAPPED');
    const rows = (sel: string) =>
      Array.from(container.querySelectorAll(`${sel} > .report__row`)).map(
        (r) => `${r.querySelector('dt')!.textContent}: ${r.querySelector('dd')!.textContent}`,
      );
    expect(rows('.report:not(.report--details)')).toEqual([
      'Reason: The button is switched off',
      'Step: Choose "Speak"',
      'Hint: Show the Speak button. While it is hidden, the highlight skips it.',
      'Presses: 2 of 12',
      'Target: Speak',
    ]);
    expect(container.querySelector('.report__details-label')!.textContent).toBe('Details');
    expect(rows('.report--details')).toEqual([
      'Check: hidden or disabled',
      'Screen: Phrase screen',
      'Last highlighted group: Action buttons',
      'Journey: Say I am thirsty',
    ]);
    expect(container.querySelector('[data-field="lastHighlightedItemId"]')).toBeNull();
    expect(container.textContent).not.toContain('monster-lab');
  });

  it('EscapedCard shows heading, symbol and presses', () => {
    const { container } = render(<EscapedCard pressesUsed={4} pressBudget={12} />);
    expect(container.querySelector('h2')!.textContent).toContain('ESCAPED');
    expect(container.querySelector('.result-card__symbol')).not.toBeNull();
    expect(container.textContent).toContain('Presses used: 4 of 12');
  });
});
