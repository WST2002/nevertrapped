import { cleanup, render, screen } from '@testing-library/react';
import fc from 'fast-check';
import { describe, it } from 'vitest';
import { TaskCopyPanel } from '../../src/components/TaskCopyPanel';

// Feature: monster-lab, Property 6: Press counter text format holds for every value
describe('Feature: monster-lab, Property 6', () => {
  it('shows exactly "Presses: N of 12" for every N', () => {
    // **Validates: Requirements 3.3**
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 12 }), (n) => {
        cleanup();
        const container = document.createElement('div');
        render(<TaskCopyPanel container={container} pressesUsed={n} highlightId={null} running={false} />);
        const text = screen.getByTestId('press-counter').textContent;
        cleanup();
        return text === `Presses: ${n} of 12`;
      }),
      { numRuns: 100 },
    );
  });
});
