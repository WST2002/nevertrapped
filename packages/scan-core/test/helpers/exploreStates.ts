/**
 * Breadth-first explorer of the engine's abstract state space, used by the
 * No Dead Ends property.
 *
 * The abstract state is (screen or dialog, level, focus stable id, paused,
 * post-activate). Every state has two edges: a Press, and a timer advance
 * through the fake Scheduler. A real engine is driven for every step. To
 * reach a state the explorer replays its path from a fresh engine (the
 * engine has no snapshot API).
 */
import { ScanEngine, type ScanState } from '../../src/engine';
import type { Scheduler } from '../../src/scheduler';
import type { ScanRoot, ScanTreeSpec } from '../../src/tree';
import { createFakeScheduler } from './fakeScheduler';
import {
  createContainer,
  removeContainer,
  toSpec,
  type BuiltTree,
  type GenTree,
} from './treeHarness';

export type Action = 'press' | 'advance';
export const ACTIONS: readonly Action[] = ['press', 'advance'];

export interface AbstractState {
  /** Screen id, or the dialog's id while a dialog is open. */
  screenId: string;
  level: 'group' | 'item';
  focusId: string;
  paused: boolean;
  postActivate: boolean;
}

export function stateKey(s: AbstractState): string {
  return [s.screenId, s.level, s.focusId, s.paused ? 'paused' : 'live', s.postActivate ? 'post' : 'idle'].join('|');
}

/** The parts of an engine the classifier reads. */
export interface EngineView {
  getState(): ScanState | string;
  getFocusId(): string | null;
  getTree(): ScanRoot | null;
}

export type Classified = { ok: true; state: AbstractState } | { ok: false; reason: string };

/** Maps an engine's current values to an abstract state, or says why it cannot. */
export function classifyEngine(view: EngineView): Classified {
  const tree = view.getTree();
  const focusId = view.getFocusId();
  const engineState = view.getState();
  if (!tree) return { ok: false, reason: 'no tree is installed' };
  if (focusId === null) return { ok: false, reason: 'no focus' };
  const isItem = tree.groups.some((g) => g.items.some((i) => i.id === focusId));
  const isGroup = tree.groups.some((g) => g.id === focusId);
  if (isItem === isGroup) {
    return {
      ok: false,
      reason: isItem ? `focus "${focusId}" is both a group and an item` : `focus "${focusId}" is not in the tree`,
    };
  }
  const base = { screenId: tree.screenId, focusId };
  switch (engineState) {
    case 'Paused':
      return {
        ok: true,
        state: { ...base, level: isItem ? 'item' : 'group', paused: true, postActivate: false },
      };
    case 'ScanningGroups':
      if (!isGroup) return { ok: false, reason: `ScanningGroups with item focus "${focusId}"` };
      return { ok: true, state: { ...base, level: 'group', paused: false, postActivate: false } };
    case 'ScanningItems':
      if (!isItem) return { ok: false, reason: `ScanningItems with group focus "${focusId}"` };
      return { ok: true, state: { ...base, level: 'item', paused: false, postActivate: false } };
    case 'PostActivate':
      if (!isItem) return { ok: false, reason: `PostActivate with group focus "${focusId}"` };
      return { ok: true, state: { ...base, level: 'item', paused: false, postActivate: true } };
    default:
      return { ok: false, reason: `unknown engine state "${String(engineState)}"` };
  }
}

export interface DialogHook {
  /** The dialog's tree. Its screen id must differ from the other trees. */
  tree: GenTree;
  /** Local key `groupId/itemId` of the main-tree item whose click opens the dialog. */
  openerId: string;
  /** Optional `groupId/itemId` of a dialog item whose click closes the dialog. */
  closerId?: string;
}

export interface ExploreOptions {
  /** Stop adding states beyond this many. Default 2000. */
  maxStates?: number;
  /** Scan speed in ms (also the post-activate delay). Default 1000. */
  scanSpeedMs?: number;
  dialog?: DialogHook;
  /**
   * The home screen, when the explored tree is not it. Clicking a Home item
   * then installs this tree. Without it, the explored tree is the home screen.
   */
  homeTree?: GenTree;
}

export interface StateNode {
  key: string;
  state: AbstractState;
  /** A shortest path of actions from the initial state. */
  path: Action[];
  /** Target state key per action. `null` when exploration stopped before it was seen. */
  edges: Record<Action, string | null>;
}

export interface UnmodelledState {
  /** Actions from the initial state that led to it. */
  path: Action[];
  reason: string;
}

export interface ExploreResult {
  initialKey: string;
  homeScreenId: string;
  states: Map<string, StateNode>;
  unmodelled: UnmodelledState[];
  /** True when `maxStates` was reached and some states were not explored. */
  truncated: boolean;
  maxStates: number;
  /** Shortest number of steps to Home, per state key. States with no path are absent. */
  homeDistance: Map<string, number>;
  /** Keys of states that have no path to Home. */
  stuck: string[];
  /** The largest value in `homeDistance` (0 when there are no states). */
  longestHomePath: number;
  /** Shortest action path from a state to Home, or null when there is none. */
  pathToHome(key: string): Action[] | null;
}

export function isHomeState(s: AbstractState, homeScreenId: string): boolean {
  return s.screenId === homeScreenId && s.level === 'group' && !s.paused && !s.postActivate;
}

interface Run {
  engine: ScanEngine;
  advance(): void;
  errors: string[];
}

export function exploreStates(tree: GenTree, opts: ExploreOptions = {}): ExploreResult {
  const maxStates = opts.maxStates ?? 2000;
  const scanSpeedMs = opts.scanSpeedMs ?? 1000;
  const container = createContainer();
  const main = toSpec(tree, container);
  const dialogBuilt: BuiltTree | null = opts.dialog ? toSpec(opts.dialog.tree, container) : null;
  const homeBuilt: BuiltTree | null = opts.homeTree ? toSpec(opts.homeTree, container) : null;
  const homeScreenId = opts.homeTree ? opts.homeTree.screenId : tree.screenId;

  let current: Run | null = null;
  const guard = (errors: string[], fn: () => void) => () => {
    try {
      fn();
    } catch (err) {
      errors.push(err instanceof Error ? err.message : String(err));
    }
  };
  // App behaviour attached to clicks. The listeners follow the engine of the current replay.
  const listeners: Array<[HTMLElement, () => void]> = [];
  const hook = (el: HTMLElement | undefined, run: (r: Run) => void) => {
    if (!el) return;
    const fn = () => {
      const r = current;
      if (r) guard(r.errors, () => run(r))();
    };
    el.addEventListener('click', fn);
    listeners.push([el, fn]);
  };
  if (opts.dialog && dialogBuilt) {
    const dialogSpec: ScanTreeSpec = dialogBuilt.spec;
    hook(main.items.get(opts.dialog.openerId)?.el, (r) => r.engine.openDialog(dialogSpec));
    if (opts.dialog.closerId) {
      hook(dialogBuilt.items.get(opts.dialog.closerId)?.el, (r) => r.engine.closeDialog());
    }
  }
  if (homeBuilt) {
    const homeSpec = homeBuilt.spec;
    for (const built of [main, dialogBuilt]) {
      if (!built) continue;
      built.spec.groups.forEach((g) =>
        g.items.forEach((i) => {
          if (i.kind === 'home') hook(i.element, (r) => r.engine.setTree(homeSpec));
        }),
      );
    }
  }

  function freshRun(): Run {
    const sched = createFakeScheduler();
    const engine = new ScanEngine({
      scheduler: sched as Scheduler,
      root: container,
      scanSpeedMs,
      postSelectDelayMs: scanSpeedMs,
    });
    const run: Run = { engine, advance: () => sched.advanceBy(scanSpeedMs), errors: [] };
    current = run;
    engine.setTree(main.spec);
    engine.start();
    return run;
  }

  /** Replays `path` from a fresh engine, then reports what the engine looks like. */
  function replay(path: readonly Action[]): Classified {
    const run = freshRun();
    try {
      for (const action of path) {
        if (action === 'press') run.engine.press();
        else run.advance();
      }
      if (run.errors.length > 0) return { ok: false, reason: `app hook failed: ${run.errors.join('; ')}` };
      return classifyEngine(run.engine);
    } catch (err) {
      return { ok: false, reason: `engine threw: ${err instanceof Error ? err.message : String(err)}` };
    } finally {
      run.engine.destroy();
      current = null;
    }
  }

  const states = new Map<string, StateNode>();
  const unmodelled: UnmodelledState[] = [];
  let truncated = false;

  try {
    const initial = replay([]);
    if (!initial.ok) {
      unmodelled.push({ path: [], reason: initial.reason });
      return finish('', states, unmodelled, truncated, maxStates, homeScreenId);
    }
    const initialKey = stateKey(initial.state);
    states.set(initialKey, {
      key: initialKey,
      state: initial.state,
      path: [],
      edges: { press: null, advance: null },
    });
    const queue: string[] = [initialKey];
    for (let head = 0; head < queue.length; head++) {
      const node = states.get(queue[head]!)!;
      for (const action of ACTIONS) {
        const path = [...node.path, action];
        const result = replay(path);
        if (!result.ok) {
          unmodelled.push({ path, reason: result.reason });
          continue;
        }
        const key = stateKey(result.state);
        node.edges[action] = key;
        if (states.has(key)) continue;
        if (states.size >= maxStates) {
          truncated = true;
          node.edges[action] = null;
          continue;
        }
        states.set(key, { key, state: result.state, path, edges: { press: null, advance: null } });
        queue.push(key);
      }
    }
    return finish(initialKey, states, unmodelled, truncated, maxStates, homeScreenId);
  } finally {
    for (const [el, fn] of listeners) el.removeEventListener('click', fn);
    removeContainer(container);
  }
}

/** Reverse BFS from every Home state over the recorded edges. */
function finish(
  initialKey: string,
  states: Map<string, StateNode>,
  unmodelled: UnmodelledState[],
  truncated: boolean,
  maxStates: number,
  homeScreenId: string,
): ExploreResult {
  const reverse = new Map<string, Array<{ from: string; action: Action }>>();
  for (const node of states.values()) {
    for (const action of ACTIONS) {
      const to = node.edges[action];
      if (to === null) continue;
      let list = reverse.get(to);
      if (!list) reverse.set(to, (list = []));
      list.push({ from: node.key, action });
    }
  }
  const homeDistance = new Map<string, number>();
  const next = new Map<string, { action: Action; to: string }>();
  const queue: string[] = [];
  for (const node of states.values()) {
    if (isHomeState(node.state, homeScreenId)) {
      homeDistance.set(node.key, 0);
      queue.push(node.key);
    }
  }
  for (let head = 0; head < queue.length; head++) {
    const key = queue[head]!;
    const dist = homeDistance.get(key)!;
    for (const edge of reverse.get(key) ?? []) {
      if (homeDistance.has(edge.from)) continue;
      homeDistance.set(edge.from, dist + 1);
      next.set(edge.from, { action: edge.action, to: key });
      queue.push(edge.from);
    }
  }
  const stuck = [...states.keys()].filter((k) => !homeDistance.has(k));
  let longestHomePath = 0;
  for (const d of homeDistance.values()) longestHomePath = Math.max(longestHomePath, d);
  return {
    initialKey,
    homeScreenId,
    states,
    unmodelled,
    truncated,
    maxStates,
    homeDistance,
    stuck,
    longestHomePath,
    pathToHome(key) {
      if (!homeDistance.has(key)) return null;
      const path: Action[] = [];
      for (let hop = next.get(key); hop; hop = next.get(hop.to)) path.push(hop.action);
      return path;
    },
  };
}

/** Replays `path` from the initial state of `tree` and returns the abstract state reached. */
export function runPath(tree: GenTree, path: readonly Action[], scanSpeedMs = 1000): Classified {
  const container = createContainer();
  const built = toSpec(tree, container);
  const sched = createFakeScheduler();
  const engine = new ScanEngine({
    scheduler: sched as Scheduler,
    root: container,
    scanSpeedMs,
    postSelectDelayMs: scanSpeedMs,
  });
  try {
    engine.setTree(built.spec);
    engine.start();
    for (const action of path) {
      if (action === 'press') engine.press();
      else sched.advanceBy(scanSpeedMs);
    }
    return classifyEngine(engine);
  } finally {
    engine.destroy();
    removeContainer(container);
  }
}
