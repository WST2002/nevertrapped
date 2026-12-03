/**
 * Shared harness for property tests: a plain description of a generated
 * tree (`GenTree`), mock elements, a converter to a real `ScanTreeSpec`, an
 * engine builder on the fake Scheduler, and an independent reference for
 * `maxReachCost`.
 */
import { afterEach } from 'vitest';
import { ScanEngine, type ScanEngineOptions, type ScanEvent } from '../../src/engine';
import type { Scheduler } from '../../src/scheduler';
import type { ScanTreeSpec } from '../../src/tree';
import { makeItem, setShown, track, type TestItem } from './engineHarness';
import { createFakeScheduler, type FakeScheduler } from './fakeScheduler';

// ---------------------------------------------------------------------------
// Generated tree description (what arbitraries produce)
// ---------------------------------------------------------------------------

/** Why an item is not eligible. No fault means the item is eligible. */
export type ItemFault =
  | 'hidden'
  | 'ancestor-hidden'
  | 'inert'
  | 'detached'
  | 'disabled'
  | 'fieldset-disabled'
  | 'aria-disabled';

export const ITEM_FAULTS: readonly ItemFault[] = [
  'hidden',
  'ancestor-hidden',
  'inert',
  'detached',
  'disabled',
  'fieldset-disabled',
  'aria-disabled',
];

export interface GenItem {
  /** Local id, unique within its group. */
  id: string;
  kind?: 'action' | 'home';
  fault?: ItemFault;
}

export interface GenGroup {
  id: string;
  items: GenItem[];
}

export interface GenTree {
  screenId: string;
  isHome?: boolean;
  groups: GenGroup[];
}

// ---------------------------------------------------------------------------
// Mock elements and conversion to a spec
// ---------------------------------------------------------------------------

/** A mock element: a button that counts clicks and has a mocked size. */
export type MockItem = TestItem;

export interface BuiltTree {
  spec: ScanTreeSpec;
  container: HTMLElement;
  /** Mock elements by stable id (`groupId/localId`). */
  items: Map<string, MockItem>;
  /** Total `click()` calls across every item. */
  totalClicks(): number;
}

const containers: HTMLElement[] = [];

afterEach(() => {
  for (const c of containers.splice(0)) c.remove();
});

export function createContainer(): HTMLElement {
  const container = document.createElement('div');
  document.body.appendChild(container);
  containers.push(container);
  return container;
}

export function removeContainer(container: HTMLElement): void {
  container.remove();
  const i = containers.indexOf(container);
  if (i >= 0) containers.splice(i, 1);
}

/** Creates one mock element in `parent` and applies `fault` to it. */
export function createMockItem(parent: HTMLElement, id: string, fault?: ItemFault): MockItem {
  let holder = parent;
  if (fault === 'ancestor-hidden') {
    holder = document.createElement('div');
    holder.style.display = 'none';
    parent.appendChild(holder);
  } else if (fault === 'fieldset-disabled') {
    holder = document.createElement('fieldset');
    holder.setAttribute('disabled', '');
    parent.appendChild(holder);
  }
  const item = makeItem(holder, id);
  switch (fault) {
    case 'hidden':
      setShown(item, false);
      break;
    case 'inert':
      item.el.setAttribute('inert', '');
      break;
    case 'detached':
      item.el.remove();
      break;
    case 'disabled':
      item.el.disabled = true;
      break;
    case 'aria-disabled':
      item.el.setAttribute('aria-disabled', 'true');
      break;
    default:
      break;
  }
  return item;
}

/** Builds mock elements for `tree` and returns the matching `ScanTreeSpec`. */
export function toSpec(tree: GenTree, container: HTMLElement = createContainer()): BuiltTree {
  const items = new Map<string, MockItem>();
  const spec: ScanTreeSpec = {
    screenId: tree.screenId,
    isHome: tree.isHome === true,
    groups: tree.groups.map((g) => ({
      id: g.id,
      element: null,
      items: g.items.map((gi) => {
        const mock = createMockItem(container, `${tree.screenId}-${g.id}-${gi.id}`, gi.fault);
        items.set(`${g.id}/${gi.id}`, mock);
        return { id: gi.id, element: mock.el, kind: gi.kind ?? 'action' };
      }),
    })),
  };
  return {
    spec,
    container,
    items,
    totalClicks: () => {
      let n = 0;
      for (const m of items.values()) n += m.clicks.mock.calls.length;
      return n;
    },
  };
}

// ---------------------------------------------------------------------------
// Engine on the fake Scheduler
// ---------------------------------------------------------------------------

export interface BuildEngineOptions extends ScanEngineOptions {
  /** Start the engine after installing the tree. Default false. */
  start?: boolean;
}

export interface EngineRig {
  engine: ScanEngine;
  sched: FakeScheduler;
  built: BuiltTree;
  /** Events as they are emitted. */
  events: ScanEvent[];
}

/** Builds an engine for `tree` on a fake Scheduler. It is destroyed after the test. */
export function buildEngine(tree: GenTree, opts: BuildEngineOptions = {}): EngineRig {
  const { start, ...engineOpts } = opts;
  const sched = createFakeScheduler();
  const built = toSpec(tree);
  const engine = track(
    new ScanEngine({
      scheduler: sched as Scheduler,
      root: built.container,
      scanSpeedMs: 1000,
      ...engineOpts,
    }),
  );
  engine.setTree(built.spec);
  const events: ScanEvent[] = [];
  engine.onEvent((e) => events.push(e));
  if (start) engine.start();
  return { engine, sched, built, events };
}

// ---------------------------------------------------------------------------
// Independent reference for maxReachCost
// ---------------------------------------------------------------------------

/**
 * Highest reach cost, computed from the generated description only. It does
 * not use tree.ts and never calls `getMaxReachCost()`.
 *
 * Scan order in a group: eligible real items, then Pause, then Back. A group
 * that has no eligible real item is skipped unless it is the first group.
 * The first group always has Pause; a later group has it only when its Back
 * still costs no more than `budget` with it. Cost of the item at position
 * `p` in the `i`-th scanned group is `i + p + 3`.
 */
export function referenceMaxReachCost(tree: GenTree, budget = Infinity): number {
  let best = 0;
  let scannedBefore = 0;
  tree.groups.forEach((group, index) => {
    const real = group.items.filter((item) => item.fault === undefined).length;
    if (real === 0 && index !== 0) return; // only Pause and Back are eligible: skipped
    const withPause = real + 2;
    const pauseFits = index === 0 || scannedBefore + (withPause - 1) + 3 <= budget;
    const positions = pauseFits ? withPause : real + 1;
    best = Math.max(best, scannedBefore + (positions - 1) + 3);
    scannedBefore += 1;
  });
  return best;
}
