import { buildTaskCopySpec, createTaskCopyDom } from '../taskCopy/buildTaskCopySpec';
import type { MonsterDef, VariantBuild, VariantKind } from './types';

/**
 * Broken: "Speak" is on the page but outside every scan group, so it is not in
 * the tree spec and the scan never reaches it. Fixed: "Speak" sits inside the
 * action group.
 */
function buildFocusThief(kind: VariantKind): VariantBuild {
  const container = createTaskCopyDom({ speak: kind === 'fixed' ? 'actions' : 'outside' });
  return { container, spec: buildTaskCopySpec(container) };
}

export const focusThief: MonsterDef = {
  id: 'focus-thief',
  title: 'Focus thief',
  description: 'The Speak button is on the page, but the scan skips right past it.',
  fixNote: 'The Speak button now sits inside a scan group, so the scan can land on it.',
  expectedFailureReason: 'not in any scan group',
  buildVariant: buildFocusThief,
};
