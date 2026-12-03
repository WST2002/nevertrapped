import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isWebAudioAvailable, startCalmMusic } from '../src/audio/calmMusic';

interface FakeOsc {
  type: string;
  frequency: { value: number };
  connect: ReturnType<typeof vi.fn>;
  start: ReturnType<typeof vi.fn>;
  stop: ReturnType<typeof vi.fn>;
}

let contexts: FakeContext[];

class FakeContext {
  currentTime = 0;
  destination = {};
  oscillators: FakeOsc[] = [];
  gain = {
    value: 0,
    setValueAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
    cancelScheduledValues: vi.fn(),
  };
  resume = vi.fn(() => Promise.resolve());
  close = vi.fn(() => Promise.resolve());
  constructor() {
    contexts.push(this);
  }
  createGain() {
    return { gain: this.gain, connect: vi.fn() };
  }
  createOscillator(): FakeOsc {
    const osc: FakeOsc = {
      type: '',
      frequency: { value: 0 },
      connect: vi.fn(),
      start: vi.fn(),
      stop: vi.fn(),
    };
    this.oscillators.push(osc);
    return osc;
  }
}

describe('calmMusic', () => {
  beforeEach(() => {
    contexts = [];
    vi.useFakeTimers();
    (window as unknown as { AudioContext: unknown }).AudioContext = FakeContext;
  });

  afterEach(() => {
    vi.useRealTimers();
    delete (window as unknown as { AudioContext?: unknown }).AudioContext;
  });

  it('reports availability from the presence of AudioContext', () => {
    expect(isWebAudioAvailable()).toBe(true);
    delete (window as unknown as { AudioContext?: unknown }).AudioContext;
    expect(isWebAudioAvailable()).toBe(false);
  });

  it('starts sine oscillators and fades in over one second', () => {
    startCalmMusic();
    const ctx = contexts[0];
    expect(ctx.oscillators.length).toBeGreaterThan(0);
    for (const osc of ctx.oscillators) {
      expect(osc.type).toBe('sine');
      expect(osc.start).toHaveBeenCalledTimes(1);
      expect(osc.stop).not.toHaveBeenCalled();
    }
    expect(ctx.gain.linearRampToValueAtTime).toHaveBeenCalledWith(expect.any(Number), 1);
  });

  it('throws when Web Audio is missing', () => {
    delete (window as unknown as { AudioContext?: unknown }).AudioContext;
    expect(() => startCalmMusic()).toThrow();
  });

  it('stop fades out, then stops every oscillator and closes the context', () => {
    const handle = startCalmMusic();
    const ctx = contexts[0];
    handle.stop();
    expect(ctx.gain.linearRampToValueAtTime).toHaveBeenLastCalledWith(0, 1);
    expect(ctx.oscillators[0].stop).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1100);
    for (const osc of ctx.oscillators) {
      expect(osc.stop).toHaveBeenCalledTimes(1);
    }
    expect(ctx.close).toHaveBeenCalledTimes(1);
  });

  it('a second stop is safe and does nothing more', () => {
    const handle = startCalmMusic();
    const ctx = contexts[0];
    handle.stop();
    expect(() => handle.stop()).not.toThrow();
    vi.advanceTimersByTime(2000);
    expect(() => handle.stop()).not.toThrow();
    vi.advanceTimersByTime(2000);
    for (const osc of ctx.oscillators) {
      expect(osc.stop).toHaveBeenCalledTimes(1);
    }
    expect(ctx.close).toHaveBeenCalledTimes(1);
  });

  it('survives an oscillator that is already stopped', () => {
    const handle = startCalmMusic();
    contexts[0].oscillators[0].stop.mockImplementation(() => {
      throw new Error('already stopped');
    });
    handle.stop();
    expect(() => vi.advanceTimersByTime(1100)).not.toThrow();
    expect(contexts[0].close).toHaveBeenCalledTimes(1);
  });
});
