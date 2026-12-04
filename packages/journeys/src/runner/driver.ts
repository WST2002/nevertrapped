/**
 * Everything the step logic needs from a page, behind one small interface.
 * Built from an `evaluate` function (Playwright's `page.evaluate`, or plain
 * eval in tests) plus the press choke point.
 */
import type { ScanEvent } from '@nevertrapped/scan-core';
import type { SelectDriver } from '../shared/driverContract';
import type { PageState } from './expect';
import type { ModalDialog } from './dialogCheck';
import { eventsSinceJs, findOnPageJs, MODAL_DIALOG_JS, PAGE_STATE_JS, READ_VIEW_JS } from './pageScripts';
import { press, SWITCH_KEY, type Clock, type PageLike, type PressCounter } from './press';
import type { EngineView, PageLookup } from './types';

export interface ScanDriver extends SelectDriver {
  /** The first visible modal dialog on the page, or null. */
  modalDialog(): Promise<ModalDialog | null>;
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
    modalDialog: async () => (await parts.evaluate(MODAL_DIALOG_JS)) as ModalDialog | null,
    press: async () => {
      await press(parts.page, key, parts.counter, parts.clock);
      lastPressAt = parts.clock.now();
    },
    msSinceLastPress: () => parts.clock.now() - lastPressAt,
    now: () => parts.clock.now(),
    wait: (ms) => parts.clock.wait(ms),
  };
}