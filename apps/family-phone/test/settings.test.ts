import { describe, it, expect } from 'vitest';
import { MAX_SCAN_SPEED_MS, MIN_SCAN_SPEED_MS } from '@nevertrapped/scan-core';
import {
  DEFAULT_SETTINGS,
  STORAGE_KEY,
  loadSettings,
  saveSettings,
  type FamilySettings,
} from '../src/settings/settingsStore';

function memoryStorage(initial?: string) {
  const data = new Map<string, string>();
  if (initial !== undefined) data.set(STORAGE_KEY, initial);
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
}

const throwing = () => {
  throw new Error('storage unavailable');
};

const custom: FamilySettings = {
  contactName: 'Asha',
  phoneNumber: '555 0100',
  callLink: 'https://meet.example.com/abc',
  scanSpeedMs: 1800,
  switchKey: 'Enter',
  pauseOnStart: true,
};

describe('family settings persistence', () => {
  it('returns defaults on empty storage', () => {
    expect(loadSettings(memoryStorage())).toEqual(DEFAULT_SETTINGS);
  });

  it('keeps every field across a reload', () => {
    const s = memoryStorage();
    saveSettings(custom, s);
    // A "reload" is a fresh load from the same storage.
    expect(loadSettings(s)).toEqual(custom);
  });

  it('falls back to defaults for malformed JSON or non-objects', () => {
    for (const raw of ['{not json', 'null', '5', '"text"']) {
      expect(loadSettings(memoryStorage(raw))).toEqual(DEFAULT_SETTINGS);
    }
  });

  it('fills missing fields with defaults', () => {
    const s = memoryStorage(JSON.stringify({ contactName: 'Ravi' }));
    expect(loadSettings(s)).toEqual({ ...DEFAULT_SETTINGS, contactName: 'Ravi' });
  });

  it('falls back per field for wrongly typed values', () => {
    const s = memoryStorage(
      JSON.stringify({
        contactName: 5,
        phoneNumber: null,
        callLink: {},
        scanSpeedMs: '1000',
        switchKey: 'Tab',
        pauseOnStart: 'yes',
      }),
    );
    expect(loadSettings(s)).toEqual(DEFAULT_SETTINGS);
  });

  it('keeps working when storage throws', () => {
    expect(loadSettings({ getItem: throwing })).toEqual(DEFAULT_SETTINGS);
    expect(() => saveSettings(custom, { setItem: throwing })).not.toThrow();
  });

  it('returns a fresh object so callers cannot change the defaults', () => {
    const a = loadSettings(memoryStorage());
    a.scanSpeedMs = 2000;
    expect(DEFAULT_SETTINGS.scanSpeedMs).toBe(1000);
  });
});

describe('family settings scan speed limits', () => {
  const loadSpeed = (v: number) =>
    loadSettings(memoryStorage(JSON.stringify({ scanSpeedMs: v }))).scanSpeedMs;

  it('clamps below the minimum and above the maximum on load', () => {
    expect(loadSpeed(MIN_SCAN_SPEED_MS - 1)).toBe(MIN_SCAN_SPEED_MS);
    expect(loadSpeed(-5)).toBe(MIN_SCAN_SPEED_MS);
    expect(loadSpeed(MAX_SCAN_SPEED_MS + 1)).toBe(MAX_SCAN_SPEED_MS);
    expect(loadSpeed(99999)).toBe(MAX_SCAN_SPEED_MS);
  });

  it('keeps in-range speeds unchanged', () => {
    expect(loadSpeed(MIN_SCAN_SPEED_MS)).toBe(MIN_SCAN_SPEED_MS);
    expect(loadSpeed(MAX_SCAN_SPEED_MS)).toBe(MAX_SCAN_SPEED_MS);
    expect(loadSpeed(1400)).toBe(1400);
  });

  it('clamps before writing', () => {
    const low = memoryStorage();
    saveSettings({ ...custom, scanSpeedMs: 10 }, low);
    expect(JSON.parse(low.data.get(STORAGE_KEY)!).scanSpeedMs).toBe(MIN_SCAN_SPEED_MS);

    const high = memoryStorage();
    saveSettings({ ...custom, scanSpeedMs: 50000 }, high);
    expect(JSON.parse(high.data.get(STORAGE_KEY)!).scanSpeedMs).toBe(MAX_SCAN_SPEED_MS);
  });

  it('uses the default speed for non-finite values', () => {
    const s = memoryStorage();
    saveSettings({ ...custom, scanSpeedMs: Number.NaN }, s);
    expect(loadSettings(s).scanSpeedMs).toBe(DEFAULT_SETTINGS.scanSpeedMs);
  });
});
