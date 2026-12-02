// Feature: journey-verifier, Property 1: Journey validation matches the field rules exactly
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { validateJourney, validateStep } from '../../src/loader/journeySchema';
import { arbJourney, arbStep } from '../helpers/arbitraries';

/** Independent reference for the first invalid field. */
function expectedFirstInvalid(v: Record<string, unknown>): string | undefined {
  if (!(typeof v.name === 'string' && v.name.length > 0)) return 'name';
  if (typeof v.app !== 'string') return 'app';
  const m = v.maxPresses;
  if (!(typeof m === 'number' && Number.isInteger(m) && m > 0)) return 'maxPresses';
  if (!(Array.isArray(v.steps) && v.steps.length > 0)) return 'steps';
  for (let i = 0; i < v.steps.length; i++) {
    const r = validateStep(v.steps[i], i);
    if (!r.valid) return r.firstInvalidField;
  }
  return undefined;
}

const arbAnyValue = fc.oneof(
  fc.constant(undefined),
  fc.constant(null),
  fc.string({ maxLength: 4 }),
  fc.integer({ min: -3, max: 30 }),
  fc.double({ noNaN: false }),
  fc.boolean(),
  fc.array(fc.oneof(arbStep, fc.anything()), { maxLength: 3 }),
);

describe('Property 1: Journey validation matches the field rules exactly', () => {
  it('accepts every well-formed journey', () => {
    fc.assert(
      fc.property(arbJourney, (j) => {
        expect(validateJourney(j)).toEqual({ valid: true });
      }),
      { numRuns: 200 },
    );
  });

  it('reports valid iff all rules hold, and names the first failing field in order', () => {
    fc.assert(
      fc.property(
        arbJourney,
        fc.record({ name: arbAnyValue, app: arbAnyValue, maxPresses: arbAnyValue, steps: arbAnyValue }, { requiredKeys: [] }),
        fc.subarray(['name', 'app', 'maxPresses', 'steps']),
        (base, replacements, keys) => {
          const value: Record<string, unknown> = { ...base };
          for (const k of keys) {
            if (k in replacements) value[k] = (replacements as Record<string, unknown>)[k];
            else delete value[k];
          }
          const expected = expectedFirstInvalid(value);
          const r = validateJourney(value);
          if (expected === undefined) expect(r).toEqual({ valid: true });
          else expect(r).toEqual({ valid: false, firstInvalidField: expected });
        },
      ),
      { numRuns: 300 },
    );
  });

  it('rejects non-objects at the root', () => {
    for (const v of [null, 1, 'x', [], undefined]) {
      expect(validateJourney(v)).toEqual({ valid: false, firstInvalidField: '(root)' });
    }
  });
});