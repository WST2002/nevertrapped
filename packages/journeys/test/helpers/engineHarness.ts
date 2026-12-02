// Use from a jsdom test file. A real scan-core engine with a fake clock, read
// through the same in-page scripts the browser runner uses.
import { vi } from 'vitest';
import { ScanEngine, type ScanTreeSpec } from '@nevertrapped/scan-core';
import { installNeverTrappedHook } from '../../src/pageHook';
import { createDriver, type ScanDriver } from '../../src/runner/driver';
import type { PageLike } from '../../src/runner/press';
import { createFakeScheduler, type FakeScheduler } from './fakeScheduler';

export interface GroupDef {
  id: string;
  labels: string[];
}

export interface Harness {
  engine: ScanEngine;
  sched: FakeScheduler;
  driver: ScanDriver;
  buttons: Map<string, { el: HTMLButtonElement; clicks: number }>;
  root: HTMLElement;
  destroy(): void;
}

export function stubRect(el: HTMLElement): void {
  el.getBoundingClientRect = () =>
    ({ width: 120, height: 60, top: 0, left: 0, right: 120, bottom: 60, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
}

export function makeHarness(groups: GroupDef[], opts: { budget?: number; screenId?: string; isHome?: boolean } = {}): Harness {
  const sched = createFakeScheduler();
  const spy = vi.spyOn(performance, 'now').mockImplementation(() => sched.now());
  const root = document.createElement('div');
  document.body.appendChild(root);
  const buttons = new Map<string, { el: HTMLButtonElement; clicks: number }>();
  const spec: ScanTreeSpec = { screenId: opts.screenId ?? 'home', isHome: opts.isHome ?? true, groups: [] };
  for (const g of groups) {
    const gel = document.createElement('div');
    root.appendChild(gel);
    const items = g.labels.map((label, i) => {
      const el = document.createElement('button');
      el.textContent = label;
      stubRect(el);
      gel.appendChild(el);
      const rec = { el, clicks: 0 };
      el.addEventListener('click', () => rec.clicks++);
      buttons.set(`${g.id}/i${i}`, rec);
      return { id: `i${i}`, element: el };
    });
    spec.groups.push({ id: g.id, element: gel, items });
  }
  const engine = new ScanEngine({ root, scheduler: sched, scanSpeedMs: 600 });
  engine.setTree(spec);
  engine.start();
  installNeverTrappedHook(engine);
  const toKey = (k: string) => (k === 'Space' ? ' ' : k);
  const page: PageLike = {
    keyboard: {
      down: async (k) => void document.dispatchEvent(new KeyboardEvent('keydown', { key: toKey(k), bubbles: true, cancelable: true })),
      up: async (k) => void document.dispatchEvent(new KeyboardEvent('keyup', { key: toKey(k), bubbles: true, cancelable: true })),
    },
  };
  const driver = createDriver({
    // eslint-disable-next-line no-eval
    evaluate: async (js) => (0, eval)(js),
    page,
    clock: { wait: async (ms) => sched.advanceBy(ms), now: () => sched.now() },
    counter: { used: 0, budget: opts.budget ?? 50 },
  });
  return {
    engine,
    sched,
    driver,
    buttons,
    root,
    destroy() {
      engine.destroy();
      root.remove();
      delete window.__neverTrapped;
      spy.mockRestore();
    },
  };
}