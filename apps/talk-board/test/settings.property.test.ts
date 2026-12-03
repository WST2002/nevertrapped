import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import {
  DEFAULT_SETTINGS,
  MAX_SPEED_MS,
  MIN_SPEED_MS,
  SPEED_STEP_MS,
  STORAGE_KEY,
  loadSettings,
} from '../src/state/settingsStore';

function fakeStorage(raw: string) {
  const data = new Map<string, string>([[STORAGE_KEY, raw]]);
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    data,
  };
}

const nonNumeric = fc.oneof(
  fc.string(),
  fc.constant(null),
  fc.boolean(),
  fc.array(fc.integer(), { maxLength: 3 }),
  fc.constant({}),
);

// Feature: talk-board, Property 10: Loading with an out-of-range or invalid stored value falls back correctly, and never restores a pause
describe('Property 10: loading stored settings', () => {
  it('**Validates: Requirements 6.3, 6.4, 6.5, 6.7** numeric speeds load as the nearest valid step', () => {
    fc.assert(
      fc.property(
        fc.double({ min: -100000, max: 100000, noNaN: true }),
        fc.oneof(fc.constant(' '), fc.constant('Enter'), fc.string()),
        fc.boolean(),
        (speed, key, paused) => {
          const storage = fakeStorage(
            JSON.stringify({ scanSpeedMs: speed, switchKey: key, paused, scanPaused: paused }),
          );
          const loaded = loadSettings(storage);
          expect(loaded.scanSpeedMs).toBeGreaterThanOrEqual(MIN_SPEED_MS);
          expect(loaded.scanSpeedMs).toBeLessThanOrEqual(MAX_SPEED_MS);
          expect(loaded.scanSpeedMs % SPEED_STEP_MS).toBe(0);
          if (speed >= MIN_SPEED_MS && speed <= MAX_SPEED_MS) {
            expect(Math.abs(loaded.scanSpeedMs - speed)).toBeLessThanOrEqual(SPEED_STEP_MS / 2);
          } else if (speed < MIN_SPEED_MS) {
            expect(loaded.scanSpeedMs).toBe(MIN_SPEED_MS);
          } else {
            expect(loaded.scanSpeedMs).toBe(MAX_SPEED_MS);
          }
          const expectedKey = key === ' ' || key === 'Enter' ? key : DEFAULT_SETTINGS.switchKey;
          expect(loaded.switchKey).toBe(expectedKey);
          // Never restores a pause, and the store is not changed by loading.
          expect(Object.keys(loaded).sort()).toEqual(['scanSpeedMs', 'switchKey']);
          expect(JSON.parse(storage.data.get(STORAGE_KEY)!)).toHaveProperty('scanSpeedMs');
        },
      ),
      { numRuns: 200 },
    );
  });

  it('**Validates: Requirements 6.4, 6.5** non-numeric speeds and unknown keys fall back to defaults', () => {
    fc.assert(
      fc.property(nonNumeric, nonNumeric, (speed, key) => {
        const storage = fakeStorage(JSON.stringify({ scanSpeedMs: speed, switchKey: key }));
        const loaded = loadSettings(storage);
        expect(loaded).toEqual(DEFAULT_SETTINGS);
      }),
      { numRuns: 200 },
    );
  });

  it('**Validates: Requirements 6.7** arbitrary stored text never yields a pause or extra fields', () => {
    fc.assert(
      fc.property(fc.string(), (raw) => {
        const loaded = loadSettings(fakeStorage(raw));
        expect(Object.keys(loaded).sort()).toEqual(['scanSpeedMs', 'switchKey']);
        expect(loaded.scanSpeedMs).toBeGreaterThanOrEqual(MIN_SPEED_MS);
        expect(loaded.scanSpeedMs).toBeLessThanOrEqual(MAX_SPEED_MS);
        expect([' ', 'Enter']).toContain(loaded.switchKey);
      }),
      { numRuns: 200 },
    );
  });
});
