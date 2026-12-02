// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { ScanEngine } from '@nevertrapped/scan-core';
import { installNeverTrappedHook } from '../../src/pageHook';

function build() {
  const root = document.createElement('div');
  document.body.appendChild(root);
  const btn = document.createElement('button');
  btn.textContent = 'Hello';
  btn.getBoundingClientRect = () =>
    ({ width: 100, height: 50, top: 0, left: 0, right: 100, bottom: 50, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
  root.appendChild(btn);
  const engine = new ScanEngine({ root, scanSpeedMs: 1000 });
  engine.setTree({ screenId: 'home', isHome: true, groups: [{ id: 'g1', element: root, items: [{ id: 'hello', element: btn }] }] });
  engine.start();
  return { root, engine };
}

let cleanup: (() => void) | null = null;
afterEach(() => {
  cleanup?.();
  cleanup = null;
  delete window.__neverTrapped;
});

describe('installNeverTrappedHook', () => {
  it('puts every engine method on window.__neverTrapped, bound to the engine', () => {
    const { root, engine } = build();
    cleanup = () => {
      engine.destroy();
      root.remove();
    };
    installNeverTrappedHook(engine);
    const hook = window.__neverTrapped!;
    expect(hook).toBeDefined();
    expect(hook.getTree()).toBe(engine.getTree());
    expect(hook.getState()).toBe('Paused');
    expect(hook.getFocusId()).toBe('g1');
    expect(hook.getEvents()).toEqual(engine.getEvents());
    expect(hook.isDialogOpen()).toBe(false);
    hook.setScanSpeed(600);
    expect(engine.getConfig().scanSpeedMs).toBe(600);
    expect(hook.getConfig().scanSpeedMs).toBe(600);
    // Detached calls still work: the methods are bound.
    const { getState, getFocusId } = hook;
    expect(getState()).toBe('Paused');
    expect(getFocusId()).toBe('g1');
  });

  it('has no getLastSpoken when no option is given', () => {
    const { root, engine } = build();
    cleanup = () => {
      engine.destroy();
      root.remove();
    };
    installNeverTrappedHook(engine);
    expect('getLastSpoken' in window.__neverTrapped!).toBe(false);
  });

  it('exposes getLastSpoken when supplied, returning the app value', () => {
    const { root, engine } = build();
    cleanup = () => {
      engine.destroy();
      root.remove();
    };
    let spoken: string | null = null;
    installNeverTrappedHook(engine, { getLastSpoken: () => spoken });
    expect(window.__neverTrapped!.getLastSpoken!()).toBeNull();
    spoken = 'I am thirsty';
    expect(window.__neverTrapped!.getLastSpoken!()).toBe('I am thirsty');
  });
});