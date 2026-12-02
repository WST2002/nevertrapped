import type { Scheduler } from '../../src/scheduler';

export interface FakeScheduler extends Scheduler {
  /** Moves virtual time forward, firing due callbacks in time order. */
  advanceBy(ms: number): void;
  /** Number of callbacks waiting to fire. */
  pendingCount(): number;
}

export function createFakeScheduler(start = 0): FakeScheduler {
  let time = start;
  let nextId = 1;
  const pending = new Map<number, { at: number; cb: () => void }>();

  function nextDue(limit: number): [number, { at: number; cb: () => void }] | null {
    let best: [number, { at: number; cb: () => void }] | null = null;
    for (const entry of pending) {
      if (entry[1].at > limit) continue;
      if (!best || entry[1].at < best[1].at || (entry[1].at === best[1].at && entry[0] < best[0])) {
        best = entry;
      }
    }
    return best;
  }

  return {
    now: () => time,
    setTimeout(cb, ms) {
      const id = nextId++;
      pending.set(id, { at: time + Math.max(0, ms), cb });
      return id;
    },
    clearTimeout(id) {
      pending.delete(id);
    },
    advanceBy(ms) {
      const target = time + ms;
      for (let due = nextDue(target); due; due = nextDue(target)) {
        pending.delete(due[0]);
        time = Math.max(time, due[1].at);
        due[1].cb();
      }
      time = target;
    },
    pendingCount: () => pending.size,
  };
}
