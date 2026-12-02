import { afterEach, describe, expect, it, vi } from 'vitest';
import { GenerationTimer, defaultScheduler } from '../../src/scheduler';
import type { Scheduler } from '../../src/scheduler';
import { createFakeScheduler } from '../helpers/fakeScheduler';

// Requirements: 11.1

describe('fake scheduler', () => {
  it('fires callbacks only when virtual time advances far enough', () => {
    const s = createFakeScheduler();
    const cb = vi.fn();
    s.setTimeout(cb, 100);
    expect(cb).not.toHaveBeenCalled();
    s.advanceBy(99);
    expect(cb).not.toHaveBeenCalled();
    expect(s.now()).toBe(99);
    s.advanceBy(1);
    expect(cb).toHaveBeenCalledTimes(1);
  });

  it('does not fire a cleared callback', () => {
    const s = createFakeScheduler();
    const cb = vi.fn();
    const id = s.setTimeout(cb, 10);
    s.clearTimeout(id);
    s.advanceBy(50);
    expect(cb).not.toHaveBeenCalled();
  });
});

describe('GenerationTimer', () => {
  it('runs the callback once after the delay', () => {
    const s = createFakeScheduler();
    const timer = new GenerationTimer(s);
    const cb = vi.fn();
    timer.schedule(cb, 100);
    expect(timer.isPending).toBe(true);
    s.advanceBy(100);
    expect(cb).toHaveBeenCalledTimes(1);
    expect(timer.isPending).toBe(false);
  });

  it('keeps at most one callback pending', () => {
    const s = createFakeScheduler();
    const timer = new GenerationTimer(s);
    const first = vi.fn();
    const second = vi.fn();
    timer.schedule(first, 100);
    timer.schedule(second, 100);
    expect(s.pendingCount()).toBe(1);
    s.advanceBy(100);
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('cancel removes the pending callback', () => {
    const s = createFakeScheduler();
    const timer = new GenerationTimer(s);
    const cb = vi.fn();
    timer.schedule(cb, 100);
    timer.cancel();
    expect(s.pendingCount()).toBe(0);
    expect(timer.isPending).toBe(false);
    s.advanceBy(200);
    expect(cb).not.toHaveBeenCalled();
  });

  it('ignores a stale callback even if the host timer still fires it', () => {
    // A scheduler whose clearTimeout does nothing, so old callbacks still fire.
    const callbacks: Array<() => void> = [];
    const leaky: Scheduler = {
      now: () => 0,
      setTimeout: (cb) => callbacks.push(cb),
      clearTimeout: () => {},
    };
    const timer = new GenerationTimer(leaky);
    const stale = vi.fn();
    const current = vi.fn();
    timer.schedule(stale, 10);
    timer.schedule(current, 10);
    callbacks.forEach((cb) => cb());
    expect(stale).not.toHaveBeenCalled();
    expect(current).toHaveBeenCalledTimes(1);
  });

  it('ignores a callback that fires after cancel', () => {
    const callbacks: Array<() => void> = [];
    const leaky: Scheduler = {
      now: () => 0,
      setTimeout: (cb) => callbacks.push(cb),
      clearTimeout: () => {},
    };
    const timer = new GenerationTimer(leaky);
    const cb = vi.fn();
    timer.schedule(cb, 10);
    timer.cancel();
    callbacks.forEach((fire) => fire());
    expect(cb).not.toHaveBeenCalled();
  });

  it('never uses setInterval', () => {
    const spy = vi.spyOn(globalThis, 'setInterval');
    const s = createFakeScheduler();
    const timer = new GenerationTimer(s);
    timer.schedule(() => timer.schedule(() => {}, 10), 10);
    s.advanceBy(100);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});

describe('defaultScheduler', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('delegates setTimeout and clearTimeout to the host timers', () => {
    vi.useFakeTimers();
    const cb = vi.fn();
    defaultScheduler.setTimeout(cb, 100);
    vi.advanceTimersByTime(99);
    expect(cb).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(cb).toHaveBeenCalledTimes(1);

    const cancelled = vi.fn();
    const id = defaultScheduler.setTimeout(cancelled, 100);
    defaultScheduler.clearTimeout(id);
    vi.advanceTimersByTime(200);
    expect(cancelled).not.toHaveBeenCalled();
  });

  it('reads time from performance.now', () => {
    const spy = vi.spyOn(performance, 'now').mockReturnValue(1234);
    expect(defaultScheduler.now()).toBe(1234);
    expect(spy).toHaveBeenCalled();
  });
});
