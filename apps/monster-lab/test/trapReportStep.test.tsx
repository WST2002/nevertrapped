import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { buildAutopsy } from '@nevertrapped/journeys/shared-core';
import { TrapReportCard, describeStep } from '../src/components/TrapReportCard';

afterEach(cleanup);

describe('The Step row of the trap report is plain English', () => {
  it.each([
    [{ select: 'Speak' }, 'Choose "Speak"'],
    [{ expect: { text: 'I am thirsty' } }, 'Check it says "I am thirsty"'],
    [{ expect: { spoken: 'I am thirsty' } }, 'Check it speaks "I am thirsty"'],
    [{ expect: { testId: 'caption' } }, 'Check "caption" is on screen'],
  ] as const)('%j reads %s', (step, text) => {
    expect(describeStep(step)).toBe(text);
  });

  it('shows the sentence on the card, not the raw step data', () => {
    const autopsy = buildAutopsy({
      journeyName: 'Say I am thirsty',
      app: 'monster-lab',
      stepIndex: 1,
      step: { select: 'Speak' },
      screenId: 'task-copy',
      selectFailure: { target: 'Speak', reason: 'hidden or disabled', pressesUsed: 3, pressBudget: 12 },
    });
    const { container } = render(<TrapReportCard autopsy={autopsy} />);
    const value = container.querySelector('[data-field="step"] dd')!.textContent;
    expect(value).toBe('Choose "Speak"');
    expect(container.textContent).not.toContain('{');
  });
});
