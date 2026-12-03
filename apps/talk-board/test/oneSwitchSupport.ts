/** Shared by the one-switch tests: move to a screen with the switch only and read its scan tree. */
import type { ScanEngine, ScanRoot } from '@nevertrapped/scan-core';
import { eligibleItems } from '../../../packages/scan-core/src/tree';
import { goHome, selectByScanning } from './helpers';

export type TalkBoardScreen = 'start' | 'home' | 'settings';

export const eligibleItemsOf = eligibleItems;

/** Moves to the screen by pressing only, then returns the engine's scan tree for it. */
export function openScreen(engine: ScanEngine, name: TalkBoardScreen): ScanRoot {
  if (name !== 'start') {
    goHome(engine);
    if (name === 'settings') selectByScanning(engine, 'actions', 'settings');
  }
  const tree = engine.getTree();
  if (!tree) throw new Error(`The ${name} screen has no scan tree.`);
  const expected = name === 'start' ? 'start' : name;
  if (tree.screenId !== expected) throw new Error(`Expected the ${expected} screen but found ${tree.screenId}.`);
  return tree;
}
