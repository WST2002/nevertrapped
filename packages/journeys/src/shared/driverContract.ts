/** What the select logic needs from a page, with no browser or Node type in sight. */
import type { ScanEvent } from '@nevertrapped/scan-core';
import type { PageState } from '../runner/expect';
import type { PressCounter } from '../runner/press';
import type { EngineView, PageLookup } from '../runner/types';

export interface SelectDriver {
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
