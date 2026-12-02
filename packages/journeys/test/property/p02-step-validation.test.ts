// Feature: journey-verifier, Property 2: Step validation matches the shape rules exactly
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { validateStep } from '../../src/loader/journeySchema';
import { arbStep } from '../helpers/arbitraries';

function referenceValid(v: unknown): boolean {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false;
  const keys = Object.keys(v);
  if (keys.length !== 1) return false;
  const o = v as Record<string, unknown>;
  if (keys[0] === 'select') return typeof o.select === 'string' && o.select.length > 0;
  if (keys[0] === 'expect') {
    const e = o.expect;
    if (typeof e !== 'object' || e === null || Array.isArray(e)) return false;
    const ek = Object.keys(e);
    if (ek.length !== 1 || !['text', 'testId', 'spoken'].includes(ek[0]!)) return false;
    const val = (e as Record<string, unknown>)[ek[0]!];
    return typeof val === 'string' && val.length > 0;
  }
  return false;
}

const arbLeaf = fc.oneof(fc.string({ maxLength: 3 }), fc.integer(), fc.constant(null), fc.boolean());
const arbExpectBody = fc.dictionary(fc.constantFrom('text', 'testId', 'spoken', 'other'), arbLeaf, { maxKeys: 3 });
const arbStepLike = fc.oneof(
  arbStep,
  fc.dictionary(fc.constantFrom('select', 'expect', 'click'), fc.oneof(arbLeaf, arbExpectBody), { maxKeys: 3 }),
  fc.anything(),
);

describe('Property 2: Step validation matches the shape rules exactly', () => {
  it('accepts every well-formed step', () => {
    fc.assert(fc.property(arbStep, fc.nat(20), (s, i) => {
      expect(validateStep(s, i).valid).toBe(true);
    }), { numRuns: 200 });
  });

  it('is valid iff the shape rules hold; invalid results name a field under steps[i]', () => {
    fc.assert(
      fc.property(arbStepLike, fc.nat(20), (v, i) => {
        const r = validateStep(v, i);
        expect(r.valid).toBe(referenceValid(v));
        if (!r.valid) expect(r.firstInvalidField!.startsWith(`steps[${i}]`)).toBe(true);
      }),
      { numRuns: 500 },
    );
  });
});