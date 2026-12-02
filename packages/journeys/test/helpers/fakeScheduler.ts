import type { Scheduler } from '@nevertrapped/scan-core';

export interface FakeScheduler extends Scheduler {
  advanceBy(ms: number): void;
}

export function createFakeScheduler(start = 1000): FakeScheduler {
  let time = start;
  let nextId = 1;
  const pending = new Map<number, { at: number; cb: () => void }>();
  const nextDue = (limit: number) => {
    let best: [number, { at: number; cb: () => void }] | null = null;
    for (const e of pending) {
      if (e[1].at > limit) continue;
      if (!best || e[1].at < best[1].at || (e[1].at === best[1].at && e[0] < best[0])) best = e;
    }
    return best;
  };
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
      for (let d = nextDue(target); d; d = nextDue(target)) {
        pending.delete(d[0]);
        time = Math.max(time, d[1].at);
        d[1].cb();
      }
      time = target;
    },
  };
}