import { describe, it, expect } from 'vitest';
import {
  DEFAULT_SETTINGS,
  MAX_SPEED_MS,
  MIN_SPEED_MS,
  SPEED_STEP_MS,
  STORAGE_KEY,
  clampSpeedToStep,
  formatSeconds,
  loadSettings,
  saveSettings,
} from '../src/state/settingsStore';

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

describe('settings persistence', () => {
  it('returns defaults on empty storage', () => {
    expect(loadSettings(memoryStorage())).toEqual(DEFAULT_SETTINGS);
    expect(DEFAULT_SETTINGS).toEqual({ scanSpeedMs: 1000, switchKey: ' ' });
  });

  it('saves and loads speed and key', () => {
    const s = memoryStorage();
    saveSettings({ scanSpeedMs: 1800, switchKey: 'Enter' }, s);
    expect(loadSettings(s)).toEqual({ scanSpeedMs: 1800, switchKey: 'Enter' });
  });

  it('stores only speed and key, never a pause value', () => {
    const s = memoryStorage();
    saveSettings(
      { scanSpeedMs: 1200, switchKey: ' ', paused: true } as never,
      s,
    );
    const stored = JSON.parse(s.data.get(STORAGE_KEY)!);
    expect(Object.keys(stored).sort()).toEqual(['scanSpeedMs', 'switchKey']);
  });

  it('never restores a pause value from storage', () => {
    const s = memoryStorage(
      JSON.stringify({ scanSpeedMs: 1000, switchKey: ' ', paused: true, pausedByUser: true }),
    );
    const loaded = loadSettings(s);
    expect(Object.keys(loaded).sort()).toEqual(['scanSpeedMs', 'switchKey']);
  });

  it('clamps out-of-range speeds on load', () => {
    expect(loadSettings(memoryStorage(JSON.stringify({ scanSpeedMs: 100, switchKey: ' ' }))).scanSpeedMs).toBe(600);
    expect(loadSettings(memoryStorage(JSON.stringify({ scanSpeedMs: 99999, switchKey: ' ' }))).scanSpeedMs).toBe(3000);
    expect(loadSettings(memoryStorage(JSON.stringify({ scanSpeedMs: -5, switchKey: ' ' }))).scanSpeedMs).toBe(600);
  });

  it('falls back to the default speed for a non-numeric speed', () => {
    for (const bad of ['fast', null, true, {}, [], '1000']) {
      const s = memoryStorage(JSON.stringify({ scanSpeedMs: bad, switchKey: 'Enter' }));
      expect(loadSettings(s)).toEqual({ scanSpeedMs: 1000, switchKey: 'Enter' });
    }
  });

  it('falls back to the default key for an unknown key', () => {
    for (const bad of ['a', 'Tab', '', 5, null]) {
      const s = memoryStorage(JSON.stringify({ scanSpeedMs: 1400, switchKey: bad }));
      expect(loadSettings(s)).toEqual({ scanSpeedMs: 1400, switchKey: ' ' });
    }
  });

  it('falls back to defaults for malformed JSON', () => {
    expect(loadSettings(memoryStorage('{not json'))).toEqual(DEFAULT_SETTINGS);
    expect(loadSettings(memoryStorage('null'))).toEqual(DEFAULT_SETTINGS);
  });

  it('keeps working when storage throws on read', () => {
    expect(loadSettings({ getItem: throwing })).toEqual(DEFAULT_SETTINGS);
  });

  it('keeps working when storage throws on write', () => {
    expect(() =>
      saveSettings({ scanSpeedMs: 1000, switchKey: ' ' }, { setItem: throwing }),
    ).not.toThrow();
  });

  it('returns a fresh object so callers cannot change the defaults', () => {
    const a = loadSettings(memoryStorage());
    a.scanSpeedMs = 2000;
    expect(DEFAULT_SETTINGS.scanSpeedMs).toBe(1000);
  });
});

describe('scan speed steps and limits', () => {
  it('uses 0.6 to 3.0 seconds in steps of 0.2', () => {
    expect(MIN_SPEED_MS).toBe(600);
    expect(MAX_SPEED_MS).toBe(3000);
    expect(SPEED_STEP_MS).toBe(200);
    const steps: number[] = [];
    for (let ms = MIN_SPEED_MS; ms <= MAX_SPEED_MS; ms += SPEED_STEP_MS) steps.push(ms);
    expect(steps).toHaveLength(13);
    for (const ms of steps) expect(clampSpeedToStep(ms)).toBe(ms);
  });

  it('rounds to the nearest step and clamps to the limits', () => {
    expect(clampSpeedToStep(690)).toBe(600);
    expect(clampSpeedToStep(710)).toBe(800);
    expect(clampSpeedToStep(0)).toBe(600);
    expect(clampSpeedToStep(5000)).toBe(3000);
  });

  it('formats seconds with one decimal', () => {
    expect(formatSeconds(1000)).toBe('1.0 seconds');
    expect(formatSeconds(600)).toBe('0.6 seconds');
    expect(formatSeconds(3000)).toBe('3.0 seconds');
    expect(formatSeconds(1800)).toBe('1.8 seconds');
  });
});
