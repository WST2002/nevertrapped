// Imports by package name on purpose: this proves `main`/`types` and the
// index.ts exports resolve through the npm workspace link.
import { describe, expect, it } from 'vitest';
import * as api from '@nevertrapped/scan-core';
import {
  BudgetExceededError,
  defaultScheduler,
  DialogAlreadyOpenError,
  HomeMissingError,
  MIN_ITEM_SIZE,
  ScanEngine,
  ScanTreeValidationError,
  UnplaceableControlError,
  type Scheduler,
} from '@nevertrapped/scan-core';
import { createFakeScheduler } from '../helpers/fakeScheduler';

function button(parent: HTMLElement, label: string): { el: HTMLButtonElement; clicks: () => number } {
  const el = document.createElement('button');
  el.textContent = label;
  el.getBoundingClientRect = () =>
    ({ width: 100, height: 50, top: 10, left: 20, right: 120, bottom: 60, x: 20, y: 10, toJSON: () => ({}) }) as DOMRect;
  let count = 0;
  el.addEventListener('click', () => {
    count++;
  });
  parent.appendChild(el);
  return { el, clicks: () => count };
}

function pressKey(sched: ReturnType<typeof createFakeScheduler>, key = ' '): void {
  sched.advanceBy(10);
  document.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  document.dispatchEvent(new KeyboardEvent('keyup', { key, bubbles: true }));
}

describe('public exports (by package name)', () => {
  it('exports every runtime value', () => {
    expect(typeof ScanEngine).toBe('function');
    expect(defaultScheduler).toBeDefined();
    expect(typeof defaultScheduler.now).toBe('function');
    expect(MIN_ITEM_SIZE).toBe(44);
    for (const E of [
      HomeMissingError,
      UnplaceableControlError,
      BudgetExceededError,
      DialogAlreadyOpenError,
      ScanTreeValidationError,
    ]) {
      expect(typeof E).toBe('function');
      expect(E.prototype).toBeInstanceOf(Error);
    }
  });

  it('has no unexpected undefined runtime export', () => {
    for (const [name, value] of Object.entries(api)) {
      expect(value, name).toBeDefined();
    }
    expect(Object.keys(api).sort()).toEqual(
      [
        'BudgetExceededError',
        'DialogAlreadyOpenError',
        'HomeMissingError',
        'DEFAULT_SCAN_SPEED_MS',
        'MAX_SCAN_SPEED_MS',
        'MIN_ITEM_SIZE',
        'MIN_SCAN_SPEED_MS',
        'ScanEngine',
        'ScanTreeValidationError',
        'UnplaceableControlError',
        'defaultScheduler',
      ].sort(),
    );
  });

  it('constructs and starts an engine on a small tree', () => {
    const root = document.createElement('div');
    document.body.appendChild(root);
    const a = button(root, 'Yes');
    const engine = new ScanEngine({ root, scheduler: createFakeScheduler() as Scheduler });
    engine.setTree({
      screenId: 'home',
      isHome: true,
      groups: [{ id: 'g1', element: root, items: [{ id: 'a', element: a.el }] }],
    });
    engine.start();
    expect(engine.getState()).toBe('Paused');
    expect(engine.getFocusId()).toBe('g1');
    engine.destroy();
    root.remove();
  });
});

describe('wiring: real keydown to activation', () => {
  function build() {
    const sched = createFakeScheduler();
    const root = document.createElement('div');
    document.body.appendChild(root);
    const group = document.createElement('div');
    group.setAttribute('aria-label', 'Phrases');
    root.appendChild(group);
    const a = button(group, 'Hello');
    const engine = new ScanEngine({
      root,
      scheduler: sched as Scheduler,
      debounceMs: 0,
      scanSpeedMs: 1000,
    });
    engine.setTree({
      screenId: 'home',
      isHome: true,
      groups: [{ id: 'g1', element: group, items: [{ id: 'a', element: a.el }] }],
    });
    engine.start();
    return { sched, root, group, a, engine };
  }

  it('drives resume, enter and activate, with one click and visible feedback', () => {
    const { sched, root, group, a, engine } = build();
    const overlay = document.querySelector<HTMLElement>('[data-scan-highlight]')!;
    const live = document.querySelector<HTMLElement>('[data-scan-live]')!;
    expect(overlay).not.toBeNull();
    expect(live).not.toBeNull();
    expect(root.contains(overlay)).toBe(false);
    expect(live.textContent).toBe('');

    pressKey(sched);
    expect(engine.getEvents().map((e) => e.type)).toEqual(['highlight', 'resume']);
    expect(engine.getState()).toBe('ScanningGroups');

    pressKey(sched);
    expect(engine.getEvents().map((e) => [e.type, e.targetId])).toEqual([
      ['highlight', 'g1'],
      ['resume', 'g1'],
      ['enter', 'g1'],
      ['highlight', 'g1/a'],
    ]);
    expect(document.activeElement).toBe(a.el);
    expect(overlay.style.display).toBe('block');
    expect(live.textContent).toBe('Opened Phrases.');
    expect(a.clicks()).toBe(0);

    pressKey(sched);
    expect(a.clicks()).toBe(1);
    expect(engine.getEvents().at(-1)).toMatchObject({ type: 'activate', targetId: 'g1/a' });
    expect(live.textContent).toBe('Chose Hello.');
    expect(engine.getState()).toBe('PostActivate');
    expect(group.isConnected).toBe(true);
    engine.destroy();
    root.remove();
  });

  it('shows Pause and Back on screen while a group is open, and no stale button stays focused', () => {
    const { sched, root, group, a, engine } = build();
    const overlay = document.querySelector<HTMLElement>('[data-scan-highlight]')!;
    const live = document.querySelector<HTMLElement>('[data-scan-live]')!;
    const step = (kind: string) => group.querySelector<HTMLElement>(`[data-scan-step="${kind}"]`);
    expect(step('back')).toBeNull();

    pressKey(sched); // resume
    pressKey(sched); // enter the group: Hello
    expect(document.activeElement).toBe(a.el);
    expect(step('pause')?.textContent).toBe('Pause scanning');
    expect(step('back')?.textContent).toBe('Back');
    // As tall as the group's first item (50px here).
    expect(step('pause')!.style.minHeight).toBe('50px');

    sched.advanceBy(1000);
    expect(engine.getFocusId()).toBe('g1/__pause');
    expect(document.activeElement).not.toBe(a.el);
    expect(step('pause')!.hasAttribute('data-scan-step-on')).toBe(true);
    expect(live.textContent).toBe('Pause scanning.');

    sched.advanceBy(1000);
    expect(engine.getFocusId()).toBe('g1/__back');
    expect(step('back')!.hasAttribute('data-scan-step-on')).toBe(true);
    expect(live.textContent).toBe('Back.');
    expect(overlay.style.display).toBe('block');

    // Pressing Back returns to the group: the markers go and nothing stays focused.
    pressKey(sched);
    expect(engine.getFocusId()).toBe('g1');
    expect(step('back')).toBeNull();
    expect(step('pause')).toBeNull();
    expect(group.contains(document.activeElement)).toBe(false);
    expect(a.clicks()).toBe(0);
    engine.destroy();
    root.remove();
  });

  it('after a choice the highlight returns to the group with no button still focused', () => {
    const { sched, root, group, a, engine } = build();
    pressKey(sched);
    pressKey(sched);
    pressKey(sched); // choose Hello
    expect(a.clicks()).toBe(1);
    sched.advanceBy(1000); // post-select delay ends
    expect(engine.getFocusId()).toBe('g1');
    expect(group.contains(document.activeElement)).toBe(false);
    engine.destroy();
    root.remove();
  });

  it('ignores a held key: auto-repeat does not press again', () => {
    const { sched, root, a, engine } = build();
    sched.advanceBy(10);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', cancelable: true }));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', repeat: true, cancelable: true }));
    expect(engine.getEvents().map((e) => e.type)).toEqual(['highlight', 'resume']);
    expect(a.clicks()).toBe(0);
    engine.destroy();
    root.remove();
  });

  it('destroy removes the overlay, live region and key listeners', () => {
    const { sched, root, engine } = build();
    pressKey(sched);
    const before = engine.getEvents().length;
    engine.destroy();
    expect(document.querySelector('[data-scan-highlight]')).toBeNull();
    expect(document.querySelector('[data-scan-live]')).toBeNull();
    pressKey(sched);
    expect(engine.getEvents().length).toBe(before);
    expect(sched.pendingCount()).toBe(0);
    root.remove();
  });

  it('destroy before start leaves nothing behind and start afterwards is a no-op', () => {
    const engine = new ScanEngine({ scheduler: createFakeScheduler() as Scheduler });
    engine.destroy();
    engine.start();
    expect(document.querySelector('[data-scan-highlight]')).toBeNull();
    expect(document.querySelector('[data-scan-live]')).toBeNull();
  });
});
