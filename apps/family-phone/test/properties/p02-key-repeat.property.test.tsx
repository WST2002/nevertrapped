import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent } from '@testing-library/react';
import fc from 'fast-check';
import { ScanEngine } from '@nevertrapped/scan-core';

// Feature: family-phone, Property 2: Switch_Key repeat and extra keys never add extra presses
// **Validates: Requirements 2.3, 2.4**

type KeyName = ' ' | 'Enter' | 'a' | 'Tab' | 'ArrowDown' | 'Escape';
type Op = { kind: 'down' | 'up'; key: KeyName; repeat: boolean };

const keyArb = fc.constantFrom<KeyName>(' ', 'Enter', 'a', 'Tab', 'ArrowDown', 'Escape');
const opArb: fc.Arbitrary<Op> = fc.record({
  kind: fc.constantFrom<'down' | 'up'>('down', 'up'),
  key: keyArb,
  repeat: fc.boolean(),
});

let engine: ScanEngine | null = null;

afterEach(() => {
  engine?.destroy();
  engine = null;
  vi.restoreAllMocks();
});

describe('Property 2: Switch_Key repeat and extra keys never add extra presses', () => {
  it('accepted presses equal the non-repeated keydowns of the Switch_Key only', () => {
    fc.assert(
      fc.property(fc.constantFrom<' ' | 'Enter'>(' ', 'Enter'), fc.array(opArb, { maxLength: 60 }), (switchKey, ops) => {
        // debounceMs 0 so only repeat and key filtering decide what is accepted.
        engine = new ScanEngine({ scanSpeedMs: 1000, switchKey, budget: 12, debounceMs: 0 });
        engine.start();
        const accepted = vi.spyOn(engine, 'press');

        let expected = 0;
        let held = false;
        for (const op of ops) {
          if (op.kind === 'down') {
            if (op.key === switchKey && !op.repeat && !held) expected += 1;
            // A repeat event is ignored outright; it does not mark the key as held.
            if (op.key === switchKey && !op.repeat) held = true;
            act(() => {
              fireEvent.keyDown(document, { key: op.key, repeat: op.repeat });
            });
          } else {
            if (op.key === switchKey) held = false;
            act(() => {
              fireEvent.keyUp(document, { key: op.key });
            });
          }
        }

        expect(accepted).toHaveBeenCalledTimes(expected);
        engine.destroy();
        engine = null;
        vi.restoreAllMocks();
      }),
      { numRuns: 100 },
    );
  });
});
