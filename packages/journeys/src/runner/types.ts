/** Plain data shared by the runner parts. Everything here is JSON-safe. */
import type { ScanState } from '@nevertrapped/scan-core';

export type FailureReason =
  | 'not in any scan group'
  | 'hidden or disabled'
  | 'focus lost / no route back'
  | 'press budget exceeded';

export const FAILURE_REASONS: readonly FailureReason[] = [
  'not in any scan group',
  'hidden or disabled',
  'focus lost / no route back',
  'press budget exceeded',
];

export type SnapItemKind = 'action' | 'home' | 'pause' | 'back';

export interface SnapItem {
  id: string;
  kind: SnapItemKind;
  /** aria-label, else trimmed text. "Back" and "Pause" for engine items. */
  label: string;
  hidden: boolean;
  disabled: boolean;
}

export interface SnapGroup {
  id: string;
  items: SnapItem[];
}

/** A copy of the engine's current scan tree, read through the page hook. */
export interface TreeSnapshot {
  screenId: string;
  isHome: boolean;
  isDialogOpen: boolean;
  groups: SnapGroup[];
}

export interface PageLookup {
  exists: boolean;
  state?: ElementState;
}

export interface ElementState {
  hidden: boolean;
  disabled: boolean;
}

/** What one read of the page tells the runner about the scan engine. */
export interface EngineView {
  tree: TreeSnapshot | null;
  state: ScanState;
  focusId: string | null;
  /** seq of the newest event, or -1. */
  lastSeq: number;
  /** ms since the current dwell started (last highlight, resume, enter or back). */
  dwellAgeMs: number | null;
  lastHighlightedGroupId?: string;
  lastHighlightedItemId?: string;
  scanSpeedMs: number;
  debounceMs: number;
}