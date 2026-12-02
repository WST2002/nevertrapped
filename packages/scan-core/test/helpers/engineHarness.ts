import { afterEach, vi, type Mock } from 'vitest';
import { ScanEngine, type ScanEngineOptions, type ScanEvent } from '../../src/engine';
import type { Scheduler } from '../../src/scheduler';
import type { ScanTreeSpec } from '../../src/tree';
import { createFakeScheduler, type FakeScheduler } from './fakeScheduler';

const hidden = new WeakSet<HTMLElement>();

export interface TestItem {
  el: HTMLButtonElement;
  clicks: Mock;
}

/** jsdom has no layout, so size is mocked. Items are 100x50 unless hidden. */
export function makeItem(parent: HTMLElement, id: string): TestItem {
  const el = document.createElement('button');
  el.id = id;
  el.getBoundingClientRect = () => {
    const on = !hidden.has(el);
    const width = on ? 100 : 0;
    const height = on ? 50 : 0;
    return {
      width,
      height,
      top: 0,
      left: 0,
      right: width,
      bottom: height,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    } as DOMRect;
  };
  const clicks = vi.fn();
  el.addEventListener('click', clicks);
  parent.appendChild(el);
  return { el, clicks };
}

/** Makes the element report zero size (ineligible) or normal size. */
export function setShown(item: TestItem, shown: boolean): void {
  if (shown) hidden.delete(item.el);
  else hidden.add(item.el);
}

let touchCount = 0;
/** Causes a DOM mutation the engine's observer will see. */
export function touch(container: HTMLElement): void {
  container.setAttribute('data-touch', String(touchCount++));
}

/** Lets MutationObserver callbacks run (they queue as microtasks / host tasks). */
export function flushMutations(): Promise<void> {
  return new Promise((resolve) => globalThis.setTimeout(resolve, 0));
}

/** A scheduler whose clearTimeout does nothing, so cancelled callbacks still fire. */
export function leaky(fake: FakeScheduler): FakeScheduler {
  return {
    now: () => fake.now(),
    setTimeout: (cb, ms) => fake.setTimeout(cb, ms),
    clearTimeout: () => {},
    advanceBy: (ms) => fake.advanceBy(ms),
    pendingCount: () => fake.pendingCount(),
  };
}

const engines: ScanEngine[] = [];
const containers: HTMLElement[] = [];

afterEach(() => {
  for (const e of engines.splice(0)) e.destroy();
  for (const c of containers.splice(0)) c.remove();
  vi.restoreAllMocks();
});

export function track(engine: ScanEngine): ScanEngine {
  engines.push(engine);
  return engine;
}

export interface Harness {
  sched: FakeScheduler;
  container: HTMLElement;
  engine: ScanEngine;
  a: TestItem;
  b: TestItem;
  c: TestItem;
  spec: ScanTreeSpec;
  events: ScanEvent[];
  /** Event types and targets recorded since the last call to `since(n)`. */
  since(n: number): Array<[string, string]>;
}

/**
 * Home screen: group g1 (a, b, Pause, Back) and group g2 (c, Back).
 * The engine is not started.
 */
export function setup(opts: ScanEngineOptions = {}, scheduler?: FakeScheduler): Harness {
  const sched = scheduler ?? createFakeScheduler();
  const container = document.createElement('div');
  document.body.appendChild(container);
  containers.push(container);
  const engine = track(new ScanEngine({ scheduler: sched as Scheduler, root: container, scanSpeedMs: 1000, ...opts }));
  const a = makeItem(container, 'a');
  const b = makeItem(container, 'b');
  const c = makeItem(container, 'c');
  const spec: ScanTreeSpec = {
    screenId: 'home',
    isHome: true,
    groups: [
      { id: 'g1', element: null, items: [{ id: 'a', element: a.el }, { id: 'b', element: b.el }] },
      { id: 'g2', element: null, items: [{ id: 'c', element: c.el }] },
    ],
  };
  engine.setTree(spec);
  const events: ScanEvent[] = [];
  engine.onEvent((e) => events.push(e));
  return {
    sched,
    container,
    engine,
    a,
    b,
    c,
    spec,
    events,
    since: (n) => engine.getEvents().slice(n).map((e) => [e.type, e.targetId]),
  };
}

/** A dialog with two groups: d1 (ok, Pause, Back) and d2 (no, Back). */
export function makeDialog(container: HTMLElement): {
  spec: ScanTreeSpec;
  ok: TestItem;
  no: TestItem;
} {
  const ok = makeItem(container, 'ok');
  const no = makeItem(container, 'no');
  return {
    ok,
    no,
    spec: {
      screenId: 'dlg',
      groups: [
        { id: 'd1', element: null, items: [{ id: 'ok', element: ok.el }] },
        { id: 'd2', element: null, items: [{ id: 'no', element: no.el }] },
      ],
    },
  };
}

/** Start, resume, and press into group g1 (focus on g1/a, item level). */
export function enterG1(h: Harness): void {
  h.engine.start();
  h.engine.press();
  h.engine.press();
}
