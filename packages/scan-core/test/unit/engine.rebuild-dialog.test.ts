import { describe, expect, it, vi } from 'vitest';
import { DialogAlreadyOpenError, ScanEngine } from '../../src/engine';
import type { ScanTreeSpec } from '../../src/tree';
import {
  enterG1,
  flushMutations,
  makeDialog,
  makeItem,
  setShown,
  setup,
  touch,
  track,
} from '../helpers/engineHarness';
import { createFakeScheduler } from '../helpers/fakeScheduler';

async function rebuildNow(h: ReturnType<typeof setup>): Promise<void> {
  touch(h.container);
  await flushMutations();
  h.sched.advanceBy(0);
}

describe('live rebuild', () => {
  it('keeps the highlight on the same id and logs nothing extra', async () => {
    const h = setup();
    enterG1(h);
    h.engine.advance();
    expect(h.engine.getFocusId()).toBe('g1/b');
    const before = h.engine.getTree();
    const n = h.engine.getEvents().length;
    await rebuildNow(h);
    expect(h.engine.getTree()).not.toBe(before);
    expect(h.engine.getFocusId()).toBe('g1/b');
    expect(h.engine.getEvents()).toHaveLength(n);
    expect(h.engine.getState()).toBe('ScanningItems');
  });

  it('batches many mutations into one scheduled rebuild', async () => {
    const h = setup();
    h.engine.start();
    const base = h.sched.pendingCount();
    touch(h.container);
    touch(h.container);
    h.container.appendChild(document.createElement('span'));
    await flushMutations();
    expect(h.sched.pendingCount()).toBe(base + 1);
  });

  it('moves to the next eligible item when the focused one is hidden', async () => {
    const h = setup();
    enterG1(h);
    h.engine.advance();
    setShown(h.b, false);
    const n = h.engine.getEvents().length;
    await rebuildNow(h);
    expect(h.engine.getFocusId()).toBe('g1/__pause');
    expect(h.since(n)).toEqual([['highlight', 'g1/__pause']]);
  });

  it('moves off a removed element and never highlights it', async () => {
    const h = setup();
    enterG1(h);
    h.engine.advance();
    h.b.el.remove();
    await rebuildNow(h);
    expect(h.engine.getFocusId()).toBe('g1/__pause');
    const tree = h.engine.getTree()!;
    const removed = tree.groups.flatMap((g) => g.items).find((i) => i.element === h.b.el);
    expect(removed?.id).not.toBe(h.engine.getFocusId());
  });

  it('moves to the next scannable group when the focused group is skipped', async () => {
    const h = setup();
    h.engine.start();
    h.engine.press();
    h.engine.advance();
    expect(h.engine.getFocusId()).toBe('g2');
    setShown(h.c, false);
    const n = h.engine.getEvents().length;
    await rebuildNow(h);
    expect(h.engine.getFocusId()).toBe('g1');
    expect(h.since(n)).toEqual([['highlight', 'g1']]);
  });

  it('logs an integration error when Home becomes ineligible, and keeps the old tree', async () => {
    const sched = createFakeScheduler();
    const container = document.createElement('div');
    document.body.appendChild(container);
    const home = makeItem(container, 'home');
    const x = makeItem(container, 'x');
    const spec: ScanTreeSpec = {
      screenId: 'inner',
      groups: [
        {
          id: 'g1',
          element: null,
          items: [
            { id: 'home', element: home.el, kind: 'home' },
            { id: 'x', element: x.el },
          ],
        },
      ],
    };
    const engine = track(new ScanEngine({ scheduler: sched, root: container }));
    engine.setTree(spec);
    engine.start();
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    const oldTree = engine.getTree();
    setShown(home, false);
    touch(container);
    await flushMutations();
    sched.advanceBy(0);
    expect(err).toHaveBeenCalledTimes(1);
    const last = engine.getEvents().at(-1)!;
    expect(last).toMatchObject({ type: 'integration-error', targetId: 'g1/home' });
    expect(engine.getTree()).toBe(oldTree);
    container.remove();
  });
});

describe('dialogs', () => {
  it('takes focus on open and restores a group-level target on close', () => {
    const h = setup();
    const d = makeDialog(h.container);
    h.engine.start();
    h.engine.press();
    h.engine.advance();
    expect(h.engine.getFocusId()).toBe('g2');
    const n = h.engine.getEvents().length;
    h.engine.openDialog(d.spec);
    expect(h.engine.getFocusId()).toBe('d1');
    expect(h.engine.getState()).toBe('ScanningGroups');
    expect(h.since(n)).toEqual([['highlight', 'd1']]);
    h.engine.closeDialog();
    expect(h.engine.getFocusId()).toBe('g2');
    expect(h.engine.getState()).toBe('ScanningGroups');
    expect(h.since(n + 1)).toEqual([['highlight', 'g2']]);
  });

  it('restores an item-level target on close', () => {
    const h = setup();
    const d = makeDialog(h.container);
    enterG1(h);
    h.engine.advance();
    h.engine.openDialog(d.spec);
    h.engine.closeDialog();
    expect(h.engine.getFocusId()).toBe('g1/b');
    expect(h.engine.getState()).toBe('ScanningItems');
  });

  it('goes to the first group when the prior target is ineligible', () => {
    const h = setup();
    const d = makeDialog(h.container);
    enterG1(h);
    h.engine.advance();
    h.engine.openDialog(d.spec);
    setShown(h.b, false);
    h.engine.closeDialog();
    expect(h.engine.getFocusId()).toBe('g1');
    expect(h.engine.getState()).toBe('ScanningGroups');
  });

  it('throws when a second dialog is opened', () => {
    const h = setup();
    const d = makeDialog(h.container);
    const d2 = makeDialog(h.container);
    h.engine.start();
    h.engine.openDialog(d.spec);
    expect(() => h.engine.openDialog(d2.spec)).toThrow(DialogAlreadyOpenError);
    expect(h.engine.getFocusId()).toBe('d1');
  });

  it('Back inside a dialog closes it', () => {
    const h = setup();
    const d = makeDialog(h.container);
    enterG1(h);
    h.engine.openDialog(d.spec);
    h.engine.press();
    expect(h.engine.getFocusId()).toBe('d1/ok');
    h.engine.advance();
    h.engine.advance();
    expect(h.engine.getFocusId()).toBe('d1/__back');
    const n = h.engine.getEvents().length;
    h.engine.press();
    expect(h.since(n)).toEqual([
      ['back', 'd1/__back'],
      ['highlight', 'g1/a'],
    ]);
    expect(h.engine.getTree()!.screenId).toBe('home');
  });

  it('closes when the app removes the dialog', async () => {
    const h = setup();
    const d = makeDialog(h.container);
    h.engine.start();
    h.engine.openDialog(d.spec);
    d.ok.el.remove();
    d.no.el.remove();
    touch(h.container);
    await flushMutations();
    h.sched.advanceBy(0);
    expect(h.engine.getTree()!.screenId).toBe('home');
    expect(h.engine.getFocusId()).toBe('g1');
  });

  it('refuses to open a dialog before a screen tree is set', () => {
    const engine = track(new ScanEngine({ scheduler: createFakeScheduler() }));
    const container = document.createElement('div');
    const d = makeDialog(container);
    expect(() => engine.openDialog(d.spec)).toThrow();
  });
});
