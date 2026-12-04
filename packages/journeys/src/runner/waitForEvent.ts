import type { ScanEvent, ScanEventType } from '@nevertrapped/scan-core';
import type { SelectDriver } from '../shared/driverContract';

export const POLL_MS = 20;
/** How long an expect step may take to show its value. */
export const EXPECT_TIMEOUT_MS = 3000;
/** No new highlight for this many scan steps (while scanning) means the scan stalled. */
export const STALL_FACTOR = 3;

/** Polls `check` until it returns a value or `timeoutMs` passes. */
export async function pollUntil<T>(
  driver: Pick<SelectDriver, 'now' | 'wait'>,
  check: () => Promise<T | undefined>,
  timeoutMs: number,
  pollMs = POLL_MS,
): Promise<T | undefined> {
  const end = driver.now() + timeoutMs;
  for (;;) {
    const v = await check();
    if (v !== undefined) return v;
    if (driver.now() >= end) return undefined;
    await driver.wait(pollMs);
  }
}

/** Waits for an event of `type` on `targetId` after `afterSeq`. */
export async function waitForEvent(
  driver: SelectDriver,
  type: ScanEventType,
  targetId: string,
  afterSeq: number,
  timeoutMs: number,
): Promise<ScanEvent | undefined> {
  return pollUntil(
    driver,
    async () => (await driver.eventsSince(afterSeq)).find((e) => e.type === type && e.targetId === targetId),
    timeoutMs,
  );
}