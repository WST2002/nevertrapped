/**
 * Everything the step logic needs from a page, behind one small interface.
 * Built from an `evaluate` function (Playwright's `page.evaluate`, or plain
 * eval in tests) plus the press choke point.
 */
import type { ScanEvent } from '@nevertrapped/scan-core';
import type { PageState } from './expect';
import { eventsSinceJs, findOnPageJs, PAGE_STATE_JS, READ_VIEW_JS } from './pageScripts';
import { press, SWITCH_KEY, type Clock, type PageLike, type PressCounter } from './press';
import type { EngineView, PageLookup } from './types';

export interface ScanDriver {
  read(): Promise<EngineView | null>;
  eventsSince(seq: number): Promise<ScanEvent[]>;
  lookup(query: string): Promise<PageLookup>;
  pageState(): Promise<PageState>;
  /** One switch press. Throws PressBudgetExceededError when over budget. */
  press(): Promise<void>;
  readonly counter: PressCounter;
  msSinceLastPress(): number;
  now(): number;
  wait(ms: number): Promise<void>;
}

export interface DriverParts {
  evaluate(js: string): Promise<unknown>;
  page: PageLike;
  clock: Clock & { now(): number };
  counter: PressCounter;
  switchKey?: string;
}

export function createDriver(parts: DriverParts): ScanDriver {
  let lastPressAt = -Infinity;
  const key = parts.switchKey ?? SWITCH_KEY;
  return {
    counter: parts.counter,
    read: async () => (await parts.evaluate(READ_VIEW_JS)) as EngineView | null,
    eventsSince: async (seq) => (await parts.evaluate(eventsSinceJs(seq))) as ScanEvent[],
    lookup: async (q) => (await parts.evaluate(findOnPageJs(q))) as PageLookup,
    pageState: async () => (await parts.evaluate(PAGE_STATE_JS)) as PageState,
    press: async () => {
      await press(parts.page, key, parts.counter, parts.clock);
      lastPressAt = parts.clock.now();
    },
    msSinceLastPress: () => parts.clock.now() - lastPressAt,
    now: () => parts.clock.now(),
    wait: (ms) => parts.clock.wait(ms),
  };
}