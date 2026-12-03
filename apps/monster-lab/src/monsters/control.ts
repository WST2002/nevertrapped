import { buildTaskCopySpec, createTaskCopyDom } from '../taskCopy/buildTaskCopySpec';
import type { MonsterDef, VariantBuild } from './types';

/** The plain Task_Copy with no trap. */
export function buildControlVariant(): VariantBuild {
  const container = createTaskCopyDom();
  return { container, spec: buildTaskCopySpec(container) };
}

export const noMonster: MonsterDef = {
  id: 'no-monster',
  title: 'No monster',
  description: 'Nothing goes wrong. The ghost user just says the phrase.',
  buildVariant: () => buildControlVariant(),
};
