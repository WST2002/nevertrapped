/** Injectable time source and timer. The engine never touches host timers directly. */
export interface Scheduler {
  now(): number;
  setTimeout(cb: () => void, ms: number): number;
  clearTimeout(id: number): void;
}

/** Uses `performance.now` and the host timers, looked up at call time. */
export const defaultScheduler: Scheduler = {
  now: () => performance.now(),
  setTimeout: (cb, ms) => globalThis.setTimeout(cb, ms) as unknown as number,
  clearTimeout: (id) => globalThis.clearTimeout(id as unknown as ReturnType<typeof setTimeout>),
};

/**
 * Holds at most one pending callback. Each `schedule` or `cancel` bumps a
 * generation counter, so a callback from an earlier generation does nothing.
 * Never uses `setInterval`.
 */
export class GenerationTimer {
  private generation = 0;
  private pendingId: number | null = null;

  constructor(private readonly scheduler: Scheduler) {}

  /** Replaces any pending callback with `cb`, to run after `ms`. */
  schedule(cb: () => void, ms: number): void {
    this.cancel();
    const gen = this.generation;
    this.pendingId = this.scheduler.setTimeout(() => {
      if (gen !== this.generation) return;
      this.pendingId = null;
      cb();
    }, ms);
  }

  /** Drops the pending callback, if any, and invalidates it. */
  cancel(): void {
    this.generation++;
    if (this.pendingId !== null) {
      this.scheduler.clearTimeout(this.pendingId);
      this.pendingId = null;
    }
  }

  get isPending(): boolean {
    return this.pendingId !== null;
  }
}
