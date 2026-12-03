import { describe, expect, it } from 'vitest';
import { validateJourney } from '../../src/loader/journeySchema';

const base = { name: 'Call', app: 'family-phone', maxPresses: 12, steps: [{ select: 'Video call family' }] };

describe('optional journey storage field', () => {
  it('accepts a journey without storage', () => {
    expect(validateJourney(base)).toEqual({ valid: true });
  });

  it('accepts string values', () => {
    const storage = { 'family-phone:settings': '{"callLink":"https://example.com/call"}' };
    expect(validateJourney({ ...base, storage })).toEqual({ valid: true });
  });

  it('accepts an empty storage object', () => {
    expect(validateJourney({ ...base, storage: {} })).toEqual({ valid: true });
  });

  it('rejects storage that is not an object', () => {
    expect(validateJourney({ ...base, storage: 'x' })).toEqual({ valid: false, firstInvalidField: 'storage' });
    expect(validateJourney({ ...base, storage: [] })).toEqual({ valid: false, firstInvalidField: 'storage' });
  });

  it('rejects a non-string value and names the key', () => {
    expect(validateJourney({ ...base, storage: { a: 1 } })).toEqual({ valid: false, firstInvalidField: 'storage.a' });
  });
});
