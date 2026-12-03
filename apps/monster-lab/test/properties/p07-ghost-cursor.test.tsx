import { cleanup, render } from '@testing-library/react';
import fc from 'fast-check';
import { afterEach, describe, expect, it } from 'vitest';
import { TaskCopyPanel } from '../../src/components/TaskCopyPanel';
import type { MonsterDef, VariantKind } from '../../src/monsters/types';
import { surprisePopup } from '../../src/monsters/surprisePopup';
import { hiddenButton } from '../../src/monsters/hiddenButton';
import { focusThief } from '../../src/monsters/focusThief';
import { endlessList } from '../../src/monsters/endlessList';
import { noMonster } from '../../src/monsters/control';

// Feature: monster-lab, Property 7: Ghost_Cursor tracks the Task_Engine's highlight
// **Validates: Requirements 3.1**

afterEach(() => {
  cleanup();
  document.body.innerHTML = '';
});

const VARIANTS: Array<[MonsterDef, VariantKind]> = [
  [surprisePopup, 'broken'],
  [hiddenButton, 'broken'],
  [focusThief, 'broken'],
  [endlessList, 'broken'],
  [surprisePopup, 'fixed'],
  [hiddenButton, 'fixed'],
  [focusThief, 'fixed'],
  [endlessList, 'fixed'],
  [noMonster, 'control'],
];

describe('Feature: monster-lab, Property 7: Ghost_Cursor tracks the Task_Engine highlight', () => {
  it('after every highlight the cursor marker is on exactly the highlighted element', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: VARIANTS.length - 1 }),
        fc.array(fc.nat(), { minLength: 1, maxLength: 20 }),
        (variantIdx, picks) => {
          const [monster, kind] = VARIANTS[variantIdx];
          const container = monster.buildVariant(kind).container;
          const ids: string[] = [];
          container.querySelectorAll('[data-scan-id], [data-scan-group]').forEach((el) => {
            const id = el.getAttribute('data-scan-id') ?? el.getAttribute('data-scan-group');
            if (id) ids.push(id);
          });
          expect(ids.length).toBeGreaterThan(0);
          const first = ids[picks[0] % ids.length];
          const { rerender } = render(
            <TaskCopyPanel container={container} pressesUsed={0} highlightId={first} running />,
          );
          try {
            picks.forEach((p, i) => {
              const id = ids[p % ids.length];
              rerender(<TaskCopyPanel container={container} pressesUsed={i} highlightId={id} running />);
              const marked = container.querySelectorAll('[data-ghost-cursor="true"]');
              expect(marked.length).toBe(1);
              const el = marked[0];
              expect(el.getAttribute('data-scan-id') === id || el.getAttribute('data-scan-group') === id).toBe(true);
            });
            // Cursor disappears when the run stops.
            rerender(<TaskCopyPanel container={container} pressesUsed={0} highlightId={first} running={false} />);
            expect(container.querySelectorAll('[data-ghost-cursor]').length).toBe(0);
          } finally {
            cleanup();
          }
        },
      ),
      { numRuns: 100 },
    );
  });
});
