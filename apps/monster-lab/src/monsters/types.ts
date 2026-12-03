import type { ScanEngine, ScanTreeSpec } from '@nevertrapped/scan-core';
import type { decideFailureReason } from '@nevertrapped/journeys/shared-core';

/** One of the four failure reasons, as the Shared_Core names them. */
export type FailureReason = ReturnType<typeof decideFailureReason>;

export type MonsterId =
  | 'surprise-popup'
  | 'hidden-button'
  | 'focus-thief'
  | 'endless-list'
  | 'no-monster';

export type VariantKind = 'broken' | 'fixed' | 'control';

/** One build of the Task_Copy: its DOM, and the scan tree spec read from it. */
export interface VariantBuild {
  container: HTMLElement;
  spec: ScanTreeSpec;
  /** Called once with the Task_Engine, for variants that must open a dialog. */
  attach?: (engine: ScanEngine) => void;
}

export interface MonsterDef {
  id: MonsterId;
  title: string;
  description: string;
  /** Absent only for 'no-monster'. */
  fixNote?: string;
  /** Absent only for 'no-monster'. */
  expectedFailureReason?: FailureReason;
  buildVariant(kind: VariantKind): VariantBuild;
}
