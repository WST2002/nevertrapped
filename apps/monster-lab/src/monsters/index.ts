import { endlessList } from './endlessList';
import { focusThief } from './focusThief';
import { hiddenButton } from './hiddenButton';
import { noMonster } from './control';
import { surprisePopup } from './surprisePopup';
import type { MonsterDef } from './types';

/** The five Monster_Cards, in display order. */
export const MONSTERS: readonly MonsterDef[] = [surprisePopup, hiddenButton, focusThief, endlessList, noMonster];

export type { FailureReason, MonsterDef, MonsterId, VariantBuild, VariantKind } from './types';
export { buildControlVariant } from './control';
