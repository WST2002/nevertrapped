import { describe, expect, it } from 'vitest';
import { createFakeScheduler } from '../helpers/fakeScheduler';
import {
  enterG1,
  flushMutations,
  leaky,
  makeDialog,
  setup,
  touch,
  type Harness,
} from '../helpers/engineHarness';

function leakySetup(opts = {}): Harness {
  return setup(opts, leaky(createFakeScheduler()));
}

describe('stale timer callbacks are ignored (scheduler never cancels)', () => {
  it('a stale dwell after setTree', () => {
    const h = leakySetup();
    h.engine.start();
    h.engine.press(); // dwell pending
    h.engine.setTree(h.spec);
    const n = h.engine.getEvents().length;
    h.sched.advanceBy(5000);
    expect(h.engine.getEvents()).toHaveLength(n);
    expect(h.engine.getState()).toBe('Paused');
    expect(h.engine.getFocusId()).toBe('g1');
  });

  it('a stale post-activate after setTree', () => {
    const h = leakySetup();
    enterG1(h);
    h.engine.press();
    expect(h.engine.getState()).toBe('PostActivate');
    h.engine.setTree(h.spec);
    const n = h.engine.getEvents().length;
    h.sched.advanceBy(5000);
    expect(h.engine.getEvents()).toHaveLength(n);
    expect(h.engine.getState()).toBe('Paused');
  });

  it('a stale rebuild after setTree', async () => {
    const h = leakySetup();
    h.engine.start();
    touch(h.container);
    await flushMutations();
    h.engine.setTree(h.spec);
    const tree = h.engine.getTree();
    h.sched.advanceBy(0);
    expect(h.engine.getTree()).toBe(tree);
  });

  it('a stale rebuild after rebuild()', async () => {
    const h = leakySetup();
    h.engine.start();
    touch(h.container);
    await flushMutations();
    h.engine.rebuild();
    const tree = h.engine.getTree();
    h.sched.advanceBy(0);
    expect(h.engine.getTree()).toBe(tree);
  });

  it('a stale dwell after pause()', () => {
    const h = leakySetup();
    h.engine.start();
    h.engine.press();
    h.engine.pause();
    const n = h.engine.getEvents().length;
    h.sched.advanceBy(5000);
    expect(h.engine.getEvents()).toHaveLength(n);
    expect(h.engine.getState()).toBe('Paused');
    expect(h.engine.getFocusId()).toBe('g1');
  });

  it('pause() during PostActivate is ignored and the post-activate delay still finishes', () => {
    const h = leakySetup({ postSelectDelayMs: 300 });
    enterG1(h);
    h.engine.press();
    h.engine.pause();
    expect(h.engine.getState()).toBe('PostActivate');
    h.sched.advanceBy(300);
    expect(h.engine.getState()).toBe('ScanningGroups');
    expect(h.engine.getFocusId()).toBe('g1');
  });

  it('a pending rebuild is kept across pause()', async () => {
    const h = leakySetup();
    h.engine.start();
    h.engine.press();
    const before = h.engine.getTree();
    touch(h.container);
    await flushMutations();
    h.engine.pause();
    h.sched.advanceBy(0);
    expect(h.engine.getTree()).not.toBe(before);
    expect(h.engine.getState()).toBe('Paused');
  });

  it('a stale dwell after a dialog opens and closes', () => {
    const h = leakySetup();
    const d = makeDialog(h.container);
    h.engine.start();
    h.engine.press(); // dwell due at 1000
    h.sched.advanceBy(400);
    h.engine.openDialog(d.spec); // new dwell due at 1400
    h.sched.advanceBy(600); // old dwell fires at 1000 and must do nothing
    expect(h.engine.getFocusId()).toBe('d1');
    h.engine.closeDialog(); // new dwell due at 2000
    expect(h.engine.getFocusId()).toBe('g1');
    h.sched.advanceBy(999); // stale ones at 1400 do nothing
    expect(h.engine.getFocusId()).toBe('g1');
    h.sched.advanceBy(1);
    expect(h.engine.getFocusId()).toBe('g2');
  });

  it('a stale post-activate after a dialog opens', () => {
    const h = leakySetup({ postSelectDelayMs: 300 });
    const d = makeDialog(h.container);
    enterG1(h);
    h.engine.press();
    expect(h.engine.getState()).toBe('PostActivate');
    h.engine.openDialog(d.spec);
    const n = h.engine.getEvents().length;
    h.sched.advanceBy(300);
    expect(h.engine.getEvents()).toHaveLength(n);
    expect(h.engine.getState()).toBe('ScanningGroups');
    expect(h.engine.getFocusId()).toBe('d1');
  });

  it('a dialog opened by a click handler cancels the post-activate timer', () => {
    const h = leakySetup({ postSelectDelayMs: 300 });
    const d = makeDialog(h.container);
    h.a.el.addEventListener('click', () => h.engine.openDialog(d.spec));
    enterG1(h);
    h.engine.press();
    expect(h.engine.getState()).toBe('ScanningGroups');
    const n = h.engine.getEvents().length;
    h.sched.advanceBy(300);
    expect(h.engine.getEvents()).toHaveLength(n);
    expect(h.engine.getFocusId()).toBe('d1');
  });

  it('a stale rebuild after a dialog opens and closes', async () => {
    const h = leakySetup();
    const d = makeDialog(h.container);
    h.engine.start();
    touch(h.container);
    await flushMutations();
    h.engine.openDialog(d.spec);
    const dialogTree = h.engine.getTree();
    h.sched.advanceBy(0);
    expect(h.engine.getTree()).toBe(dialogTree);

    touch(h.container);
    await flushMutations();
    h.engine.closeDialog();
    const screenTree = h.engine.getTree();
    h.sched.advanceBy(0);
    expect(h.engine.getTree()).toBe(screenTree);
  });
});

describe('destroy', () => {
  it('leaves nothing pending with a pending dwell', () => {
    const h = setup();
    h.engine.start();
    h.engine.press();
    expect(h.sched.pendingCount()).toBe(1);
    h.engine.destroy();
    expect(h.sched.pendingCount()).toBe(0);
  });

  it('leaves nothing pending with a pending post-activate timer', () => {
    const h = setup();
    enterG1(h);
    h.engine.press();
    expect(h.engine.getState()).toBe('PostActivate');
    expect(h.sched.pendingCount()).toBe(1);
    h.engine.destroy();
    expect(h.sched.pendingCount()).toBe(0);
  });

  it('leaves nothing pending with a pending rebuild timer', async () => {
    const h = setup();
    h.engine.start();
    touch(h.container);
    await flushMutations();
    expect(h.sched.pendingCount()).toBe(1);
    h.engine.destroy();
    expect(h.sched.pendingCount()).toBe(0);
  });

  it('stops observing the page', async () => {
    const h = setup();
    h.engine.start();
    h.engine.destroy();
    touch(h.container);
    await flushMutations();
    expect(h.sched.pendingCount()).toBe(0);
  });

  it('late callbacks do nothing and no event is logged afterwards', async () => {
    const h = leakySetup();
    h.engine.start();
    h.engine.press(); // dwell
    touch(h.container);
    await flushMutations(); // rebuild
    h.engine.destroy();
    const events = h.engine.getEvents();
    const n = events.length;
    h.sched.advanceBy(10000);
    h.engine.press();
    h.engine.advance();
    h.engine.pause();
    h.engine.resume();
    h.engine.setTree(h.spec);
    expect(h.engine.getEvents()).toHaveLength(n);
    expect(h.events).toHaveLength(n);
    expect(h.engine.getTree()).toBeNull();
    expect(h.engine.getState()).toBe('Paused');
  });

  it('late post-activate callback does nothing', () => {
    const h = leakySetup({ postSelectDelayMs: 300 });
    enterG1(h);
    h.engine.press();
    h.engine.destroy();
    const n = h.engine.getEvents().length;
    h.sched.advanceBy(300);
    expect(h.engine.getEvents()).toHaveLength(n);
  });

  it('keeps the event log readable and runs destroy callbacks once', () => {
    const h = setup();
    let calls = 0;
    h.engine.onDestroy(() => calls++);
    h.engine.start();
    h.engine.destroy();
    h.engine.destroy();
    expect(calls).toBe(1);
    expect(h.engine.getEvents()).toHaveLength(1);
  });
});
