// Feature: journey-verifier, Property 11: Failure reason decision is total, exclusive, and matches the evidence
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { decideFailureReason, type DecisionInput } from '../../src/runner/decideFailureReason';
import { FAILURE_REASONS, type FailureReason } from '../../src/runner/types';

const arbInput: fc.Arbitrary<DecisionInput> = fc.record(
  {
    resolved: fc.constantFrom<DecisionInput['resolved'][]>('in-tree', 'outside-tree', 'not-found'),
    targetElementState: fc.record({ hidden: fc.boolean(), disabled: fc.boolean() }),
    hasRouteHome: fc.boolean(),
    pressesUsed: fc.nat(30),
    pressBudget: fc.nat(30),
    aboutToPress: fc.boolean(),
  },
  { requiredKeys: ['resolved', 'hasRouteHome', 'pressesUsed', 'pressBudget', 'aboutToPress'] },
);

/** Independent statement of the precedence table, as nested conditions. */
function reference(i: DecisionInput): FailureReason {
  const inTree = i.resolved === 'in-tree';
  if (!inTree) return i.hasRouteHome ? 'not in any scan group' : 'focus lost / no route back';
  const s = i.targetElementState;
  if (s && (s.hidden || s.disabled)) return 'hidden or disabled';
  if (!i.hasRouteHome) return 'focus lost / no route back';
  if (i.aboutToPress && i.pressesUsed + 1 > i.pressBudget) return 'press budget exceeded';
  return 'focus lost / no route back';
}

describe('Property 11: Failure reason decision is total, exclusive, and matches the evidence', () => {
  it('returns exactly one of the four reasons, chosen by the precedence table', () => {
    fc.assert(
      fc.property(arbInput, (input) => {
        const r = decideFailureReason(input);
        expect(FAILURE_REASONS).toContain(r);
        expect(r).toBe(reference(input));
      }),
      { numRuns: 500 },
    );
  });

  it('is deterministic', () => {
    fc.assert(
      fc.property(arbInput, (i) => {
        expect(decideFailureReason(i)).toBe(decideFailureReason({ ...i }));
      }),
    );
  });
});