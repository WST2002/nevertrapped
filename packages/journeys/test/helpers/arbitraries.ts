import fc from 'fast-check';
import type { Journey, Step } from '../../src/loader/journeySchema';

export const arbNonEmpty = fc.string({ minLength: 1, maxLength: 12 });

export const arbSelectStep: fc.Arbitrary<Step> = arbNonEmpty.map((s) => ({ select: s }));
export const arbExpectStep: fc.Arbitrary<Step> = fc
  .tuple(fc.constantFrom('text', 'testId', 'spoken'), arbNonEmpty)
  .map(([k, v]) => ({ expect: { [k]: v } }) as Step);
export const arbStep: fc.Arbitrary<Step> = fc.oneof(arbSelectStep, arbExpectStep);

export const arbJourney: fc.Arbitrary<Journey> = fc.record({
  name: arbNonEmpty,
  app: fc.string({ maxLength: 10 }),
  maxPresses: fc.integer({ min: 1, max: 100 }),
  steps: fc.array(arbStep, { minLength: 1, maxLength: 6 }),
});

/** A safe folder or file name segment. */
export const arbName = fc.stringMatching(/^[a-z][a-z0-9-]{0,7}$/);