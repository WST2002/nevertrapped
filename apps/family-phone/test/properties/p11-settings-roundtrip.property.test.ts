import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { MAX_SCAN_SPEED_MS, MIN_SCAN_SPEED_MS } from '@nevertrapped/scan-core';
import {
  DEFAULT_SETTINGS,
  STORAGE_KEY,
  loadSettings,
  saveSettings,
  type FamilySettings,
} from '../../src/settings/settingsStore';

function memoryStorage(initial?: string) {
  const data = new Map<string, string>();
  if (initial !== undefined) data.set(STORAGE_KEY, initial);
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
}

const expectedSpeed = (v: unknown): number => {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : DEFAULT_SETTINGS.scanSpeedMs;
  return Math.min(MAX_SCAN_SPEED_MS, Math.max(MIN_SCAN_SPEED_MS, n));
};

// Any number, including out-of-range and non-finite ones.
const anySpeed = fc.oneof(
  fc.double({ noNaN: false }),
  fc.integer({ min: -10000, max: 10000 }),
  fc.integer({ min: MIN_SCAN_SPEED_MS, max: MAX_SCAN_SPEED_MS }),
  fc.constantFrom(NaN, Infinity, -Infinity, MIN_SCAN_SPEED_MS, MAX_SCAN_SPEED_MS),
);

const validSettings: fc.Arbitrary<FamilySettings> = fc.record({
  contactName: fc.string(),
  phoneNumber: fc.string(),
  callLink: fc.string(),
  scanSpeedMs: anySpeed,
  switchKey: fc.constantFrom(' ' as const, 'Enter' as const),
  pauseOnStart: fc.boolean(),
});

// Each field is either valid, wrongly typed/corrupt, or absent.
const field = <T>(valid: fc.Arbitrary<T>) =>
  fc.oneof(
    { weight: 3, arbitrary: valid.map((v) => ({ present: true as const, value: v as unknown })) },
    { weight: 2, arbitrary: fc.jsonValue().map((v) => ({ present: true as const, value: v as unknown })) },
    { weight: 1, arbitrary: fc.constant({ present: false as const, value: undefined as unknown }) },
  );

const rawSettings = fc.record({
  contactName: field(fc.string()),
  phoneNumber: field(fc.string()),
  callLink: field(fc.string()),
  scanSpeedMs: field(anySpeed),
  switchKey: field(fc.constantFrom(' ', 'Enter')),
  pauseOnStart: field(fc.boolean()),
});

describe('Property 11: settings save/load round trip', () => {
  // Feature: family-phone, Property 11: Settings save/load round trip with clamping and defaults
  // **Validates: Requirements 7.5, 7.6, 7.7, 7.8**
  it('save then load preserves valid fields and clamps scanSpeedMs', () => {
    fc.assert(
      fc.property(validSettings, (settings) => {
        const storage = memoryStorage();
        saveSettings(settings, storage);
        const loaded = loadSettings(storage);
        expect(loaded).toEqual({ ...settings, scanSpeedMs: expectedSpeed(settings.scanSpeedMs) });
        expect(loaded.scanSpeedMs).toBeGreaterThanOrEqual(MIN_SCAN_SPEED_MS);
        expect(loaded.scanSpeedMs).toBeLessThanOrEqual(MAX_SCAN_SPEED_MS);
      }),
      { numRuns: 200 },
    );
  });

  // Feature: family-phone, Property 11: Settings save/load round trip with clamping and defaults
  // **Validates: Requirements 7.5, 7.6, 7.7, 7.8**
  it('missing or corrupt stored fields fall back to defaults; speed stays in range', () => {
    fc.assert(
      fc.property(rawSettings, (raw) => {
        const obj: Record<string, unknown> = {};
        for (const [k, f] of Object.entries(raw)) if (f.present) obj[k] = f.value;
        const loaded = loadSettings(memoryStorage(JSON.stringify(obj)));
        const get = (k: keyof typeof raw) => (raw[k].present ? raw[k].value : undefined);
        const str = (k: 'contactName' | 'phoneNumber' | 'callLink') => {
          const v = get(k);
          return typeof v === 'string' ? v : DEFAULT_SETTINGS[k];
        };
        expect(loaded.contactName).toBe(str('contactName'));
        expect(loaded.phoneNumber).toBe(str('phoneNumber'));
        expect(loaded.callLink).toBe(str('callLink'));
        expect(loaded.scanSpeedMs).toBe(expectedSpeed(get('scanSpeedMs')));
        expect(loaded.switchKey).toBe(get('switchKey') === 'Enter' ? 'Enter' : DEFAULT_SETTINGS.switchKey);
        expect(loaded.pauseOnStart).toBe(get('pauseOnStart') === true);
        expect(loaded.scanSpeedMs).toBeGreaterThanOrEqual(MIN_SCAN_SPEED_MS);
        expect(loaded.scanSpeedMs).toBeLessThanOrEqual(MAX_SCAN_SPEED_MS);
      }),
      { numRuns: 200 },
    );
  });

  // Feature: family-phone, Property 11: Settings save/load round trip with clamping and defaults
  // **Validates: Requirements 7.5, 7.6, 7.7, 7.8**
  it('unparseable or non-object storage content yields the defaults', () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.string().filter((s) => {
            try {
              const v = JSON.parse(s);
              return typeof v === 'object' && v !== null;
            } catch {
              return true;
            }
          }),
          fc.jsonValue().filter((v) => typeof v !== 'object' || v === null).map((v) => JSON.stringify(v)),
        ),
        (rawText) => {
          let parsedObject = false;
          try {
            const v = JSON.parse(rawText);
            parsedObject = typeof v === 'object' && v !== null;
          } catch {
            /* not JSON */
          }
          fc.pre(!parsedObject);
          expect(loadSettings(memoryStorage(rawText))).toEqual(DEFAULT_SETTINGS);
        },
      ),
      { numRuns: 100 },
    );
  });
});
