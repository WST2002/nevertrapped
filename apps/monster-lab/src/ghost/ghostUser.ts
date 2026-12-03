/**
 * The Ghost_User: a one-switch user that selects "I am thirsty", then "Speak",
 * on the Task_Engine. All decisions come from the Shared_Core.
 */
import { ScanEngine } from '@nevertrapped/scan-core';
import {
  buildAutopsy,
  runSelectStep,
  type Autopsy,
  type PressCounter,
  type SelectDriver,
  type StepResult,
} from '@nevertrapped/journeys/shared-core';
import type { VariantBuild } from '../monsters/types';
import { createGhostDriver } from './ghostDriver';

/** Ghost_Speed: ms per scan step. Slow enough for a visitor to follow. */
export const GHOST_SPEED_MS = 1000;
/** How long the highlight stays on a control before the ghost presses it. Below Ghost_Speed. */
export const GHOST_PRESS_DWELL_MS = 700;
/** How long the ghost stays on its last moment (stuck or done) before the run ends. */
export const RESULT_HOLD_MS = 1500;
/** Press_Budget for one run. This is the PressCounter budget, not scan-core's reach-cost `budget`. */
export const PRESS_BUDGET = 12;

const PHRASE = 'I am thirsty';
const SPEAK = 'Speak';
const MORE = 'More';
const BACK = 'Back';

export interface GhostRunResult {
  outcome: 'escaped' | 'trapped';
  pressesUsed: number;
  pressBudget: number;
  autopsy?: Autopsy;
  /** Plain names for the trap card. Only set when the run is trapped. */
  names?: TrapNames;
}

/** Visible names for facts the autopsy holds as ids. */
export interface TrapNames {
  /** The button text of the last highlighted item. */
  lastItem?: string;
  /** The control the ghost was trying to press when it got stuck, when that is not the target. */
  stuckOn?: string;
}

/** The button text of a highlighted item, read from the live tree or the variant's own controls. */
function itemLabel(engine: ScanEngine, build: VariantBuild | undefined, id: string | undefined): string | undefined {
  if (id === undefined) return undefined;
  const live = engine.getTree()?.groups.flatMap((g) => g.items).find((i) => i.id === id);
  if (live?.kind === 'back') return BACK;
  if (live?.kind === 'pause') return 'Pause scanning';
  const el =
    live?.element ??
    build?.spec.groups.flatMap((g) => g.items.map((i) => ({ id: `${g.id}/${i.id}`, element: i.element }))).find((i) => i.id === id)
      ?.element;
  const text = el?.textContent?.trim();
  return text ? text : undefined;
}

/** A fresh Task_Engine for one Variant, started and Paused on its first group. */
export function createTaskEngine(build: VariantBuild): ScanEngine {
  // The ghost presses with `engine.press()`. The switch key is one the visitor
  // cannot type, so a real Space press only reaches the Lab_Engine.
  const engine = new ScanEngine({ root: build.container, scanSpeedMs: GHOST_SPEED_MS, switchKey: 'F24' });
  engine.setTree(build.spec);
  build.attach?.(engine);
  const earlier = new Set(document.querySelectorAll('[data-scan-highlight]'));
  engine.start();
  // The box this engine draws is the ghost user's: mark it so it looks different from the Lab highlight.
  document.querySelectorAll('[data-scan-highlight]').forEach((box) => {
    if (!earlier.has(box)) box.setAttribute('data-ghost-highlight', '');
  });
  return engine;
}

type Failed = Extract<StepResult, { status: 'failed' }>;

async function treeLabels(driver: SelectDriver): Promise<string[]> {
  const view = await driver.read();
  return view?.tree ? view.tree.groups.flatMap((g) => g.items.map((i) => i.label.trim())) : [];
}

/**
 * Runs the Task_Goal. `build` is optional: when given, its `attach` hook is
 * called with the engine so Surprise_Popup and Endless_List can reach it.
 */
export async function runGhost(
  engine: ScanEngine,
  homeScreenId: string,
  build?: VariantBuild,
  /** Optional live progress: called after each press with the presses used so far. */
  onPress?: (used: number) => void,
): Promise<GhostRunResult> {
  const counter: PressCounter = { used: 0, budget: PRESS_BUDGET };
  engine.setScanSpeed(GHOST_SPEED_MS);
  build?.attach?.(engine);
  const driver = createGhostDriver(engine, counter, onPress, GHOST_PRESS_DWELL_MS);
  const opts = { homeScreenId };

  const hold = () => driver.wait(RESULT_HOLD_MS);

  /** `step` is the goal of this step; the failure may be on a control on the way to it (e.g. "More"). */
  const trapped = (stepIndex: number, step: string, failure: Failed | null, note?: string): GhostRunResult => {
    const f = failure?.facts ?? {};
    const stuckOn = failure?.target !== undefined && failure.target !== step ? failure.target : undefined;
    const lastItem = itemLabel(engine, build, f.lastHighlightedItemId);
    const names: TrapNames = {
      ...(lastItem !== undefined ? { lastItem } : {}),
      ...(stuckOn !== undefined ? { stuckOn } : {}),
    };
    const autopsy = buildAutopsy({
      journeyName: 'Say I am thirsty',
      app: 'monster-lab',
      stepIndex,
      step: { select: step },
      ...(f.screenId !== undefined ? { screenId: f.screenId } : {}),
      ...(f.lastHighlightedGroupId !== undefined ? { lastHighlightedGroupId: f.lastHighlightedGroupId } : {}),
      ...(f.lastHighlightedItemId !== undefined ? { lastHighlightedItemId: f.lastHighlightedItemId } : {}),
      ...(failure?.reason
        ? { selectFailure: { target: step, reason: failure.reason, pressesUsed: counter.used, pressBudget: counter.budget } }
        : {}),
      ...(note !== undefined ? { note } : {}),
    });
    return { outcome: 'trapped', pressesUsed: counter.used, pressBudget: PRESS_BUDGET, autopsy, names };
  };

  let stepIndex = 0;
  let goal = PHRASE;
  const attempt = async (): Promise<GhostRunResult> => {
    try {
      // Ghost rule: while the target is not in the current tree, page through
      // "More", or close an open dialog with its Back item. Real presses only.
      const clearWay = async (target: string, index: number): Promise<GhostRunResult | null> => {
        for (let guard = 0; guard < 100; guard++) {
          const labels = await treeLabels(driver);
          if (labels.includes(target)) return null;
          const next = labels.includes(MORE) ? MORE : engine.isDialogOpen() && labels.includes(BACK) ? BACK : null;
          if (!next) return null;
          const r = await runSelectStep(driver, next, opts);
          if (r.status === 'failed') return trapped(index, target, r);
        }
        return null;
      };

      const blockedFirst = await clearWay(PHRASE, 0);
      if (blockedFirst) return blockedFirst;
      const first = await runSelectStep(driver, PHRASE, opts);
      if (first.status === 'failed') return trapped(0, PHRASE, first);

      stepIndex = 1;
      goal = SPEAK;
      const blockedSecond = await clearWay(SPEAK, 1);
      if (blockedSecond) return blockedSecond;
      const second = await runSelectStep(driver, SPEAK, opts);
      if (second.status === 'failed') return trapped(1, SPEAK, second);
    } catch (err) {
      return trapped(stepIndex, goal, null, err instanceof Error ? err.message : String(err));
    }
    return { outcome: 'escaped', pressesUsed: counter.used, pressBudget: PRESS_BUDGET };
  };

  const result = await attempt();
  // Stay on the last moment so a visitor sees where the ghost stopped.
  await hold();
  return result;
}
