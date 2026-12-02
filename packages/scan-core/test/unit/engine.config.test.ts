import { describe, expect, it, vi } from 'vitest';
import { resolveConfig, resolveScanSpeed } from '../../src/engine';

describe('scan speed resolution', () => {
  it.each([
    [undefined, 1000, true],
    [Number.NaN, 1000, true],
    ['fast', 1000, true],
    [599, 600, false],
    [600, 600, false],
    [3000, 3000, false],
    [3001, 3000, false],
  ])('resolves %s to %s (warns: %s)', (input, expected, warns) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(resolveScanSpeed(input)).toBe(expected);
    expect(warn).toHaveBeenCalledTimes(warns ? 1 : 0);
  });

  it('is applied by resolveConfig', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(resolveConfig({ scanSpeedMs: 5000 }).scanSpeedMs).toBe(3000);
    expect(resolveConfig({}).scanSpeedMs).toBe(1000);
  });
});

describe('debounce resolution', () => {
  it.each([
    [-1, 0],
    [0, 0],
    [1000, 1000],
    [1001, 1000],
    [undefined, 250],
  ])('resolves %s to %s', (input, expected) => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(resolveConfig({ debounceMs: input }).debounceMs).toBe(expected);
  });
});

describe('other config', () => {
  it('defaults the post-select delay to the scan speed', () => {
    expect(resolveConfig({ scanSpeedMs: 1500 }).postSelectDelayMs).toBe(1500);
    expect(resolveConfig({ scanSpeedMs: 1500, postSelectDelayMs: 300 }).postSelectDelayMs).toBe(300);
  });

  it('defaults keys and budget', () => {
    const c = resolveConfig({});
    expect(c.switchKey).toBe(' ');
    expect(c.extraSwitchKey).toBeNull();
    expect(c.budget).toBe(Infinity);
  });
});
