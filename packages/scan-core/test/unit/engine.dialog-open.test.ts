import { describe, expect, it } from 'vitest';
import { ScanEngine } from '../../src/engine';
import { createFakeScheduler } from '../helpers/fakeScheduler';

function button(parent: HTMLElement, label: string): HTMLButtonElement {
  const el = document.createElement('button');
  el.textContent = label;
  el.getBoundingClientRect = () =>
    ({ width: 100, height: 50, top: 0, left: 0, right: 100, bottom: 50, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
  parent.appendChild(el);
  return el;
}

describe('isDialogOpen', () => {
  function build() {
    const root = document.createElement('div');
    document.body.appendChild(root);
    const a = button(root, 'Hello');
    const ok = button(root, 'OK');
    const engine = new ScanEngine({ root, scheduler: createFakeScheduler() });
    engine.setTree({
      screenId: 'home',
      isHome: true,
      groups: [{ id: 'g1', element: root, items: [{ id: 'a', element: a }] }],
    });
    engine.start();
    return { root, ok, engine };
  }

  it('is false with no dialog, true while one is open, false after it closes', () => {
    const { root, ok, engine } = build();
    expect(engine.isDialogOpen()).toBe(false);
    engine.openDialog({ screenId: 'd', groups: [{ id: 'dg', element: null, items: [{ id: 'ok', element: ok }] }] });
    expect(engine.isDialogOpen()).toBe(true);
    engine.closeDialog();
    expect(engine.isDialogOpen()).toBe(false);
    engine.destroy();
    root.remove();
  });

  it('is false after setTree replaces the screen, even one marked as home', () => {
    const { root, ok, engine } = build();
    engine.openDialog({ screenId: 'd', groups: [{ id: 'dg', element: null, items: [{ id: 'ok', element: ok }] }] });
    engine.setTree({ screenId: 'other', isHome: true, groups: [{ id: 'x', element: null, items: [{ id: 'ok', element: ok }] }] });
    expect(engine.isDialogOpen()).toBe(false);
    engine.destroy();
    expect(engine.isDialogOpen()).toBe(false);
    root.remove();
  });
});