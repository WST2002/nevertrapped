import { buildTaskCopySpec, createTaskCopyDom } from '../taskCopy/buildTaskCopySpec';
import type { MonsterDef, VariantBuild, VariantKind } from './types';

/** Broken: "Speak" has `display: none`. Fixed: "Speak" is shown. */
function buildHiddenButton(kind: VariantKind): VariantBuild {
  const container = createTaskCopyDom({ speak: kind === 'broken' ? 'hidden' : 'actions' });
  return { container, spec: buildTaskCopySpec(container) };
}

export const hiddenButton: MonsterDef = {
  id: 'hidden-button',
  title: 'Hidden button',
  description: 'The Speak button is switched off, so it can never be reached.',
  fixNote: 'The Speak button is now shown instead of hidden.',
  expectedFailureReason: 'hidden or disabled',
  buildVariant: buildHiddenButton,
};
