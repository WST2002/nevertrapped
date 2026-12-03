import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import fc from 'fast-check';
import { ScanEngine } from '@nevertrapped/scan-core';
import { App } from '../../src/App';

let calls: Array<{ el: Element; arg: ScrollIntoViewOptions }>;
let reduced = false;
let restoreRect: () => void;
const realScroll = (HTMLElement.prototype as { scrollIntoView?: unknown }).scrollIntoView;
const realMatchMedia = window.matchMedia;

beforeEach(() => {
  localStorage.clear();
  const original = HTMLElement.prototype.getBoundingClientRect;
  HTMLElement.prototype.getBoundingClientRect = () =>
    ({ x: 0, y: 0, top: 0, left: 0, right: 100, bottom: 40, width: 100, height: 40, toJSON: () => ({}) }) as DOMRect;
  restoreRect = () => {
    HTMLElement.prototype.getBoundingClientRect = original;
  };
  calls = [];
  HTMLElement.prototype.scrollIntoView = function (this: Element, arg?: boolean | ScrollIntoViewOptions) {
    calls.push({ el: this, arg: arg as ScrollIntoViewOptions });
  };
  window.matchMedia = ((query: string) =>
    ({
      matches: query.includes('prefers-reduced-motion') && reduced,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
    }) as unknown as MediaQueryList) as typeof window.matchMedia;
});

afterEach(() => {
  cleanup();
  restoreRect();
  (HTMLElement.prototype as { scrollIntoView?: unknown }).scrollIntoView = realScroll;
  window.matchMedia = realMatchMedia;
  vi.restoreAllMocks();
  localStorage.clear();
});

function makeEngine(): ScanEngine {
  const engine = new ScanEngine({ scanSpeedMs: 1000, switchKey: ' ', budget: 12, debounceMs: 0 });
  engine.start();
  return engine;
}

describe('Property 5: highlight moves scroll the target into view (Family Phone)', () => {
  // Feature: ui-polish-pass, Property 5
  // **Validates: Requirements 4.1, 4.2, 4.4, 4.5**
  it('scrolls each highlighted element with block nearest and the motion-preference behavior', () => {
    fc.assert(
      fc.property(fc.boolean(), fc.integer({ min: 1, max: 12 }), (reduce, steps) => {
        reduced = reduce;
        const engine = makeEngine();
        const { unmount } = render(<App engine={engine} />);
        try {
          act(() => engine.press()); // leaves the Start screen
          const seen: Element[] = [];
          const off = engine.onEvent((e) => {
            if (e.type !== 'highlight') return;
            const tree = engine.getTree()!;
            const group = tree.groups.find((g) => g.id === e.targetId);
            const item = tree.groups.flatMap((g) => g.items).find((i) => i.id === e.targetId);
            const el = (group ? group.element : item?.element) as Element | undefined;
            if (el) seen.push(el);
          });
          calls = [];
          for (let i = 0; i < steps; i++) act(() => engine.advance());
          off();

          expect(seen.length).toBeGreaterThan(0);
          expect(calls).toHaveLength(seen.length);
          calls.forEach((c, i) => {
            expect(c.el).toBe(seen[i]);
            expect(c.arg).toEqual({ block: 'nearest', behavior: reduce ? 'auto' : 'smooth' });
          });
        } finally {
          unmount();
          engine.destroy();
        }
      }),
      { numRuns: 8 },
    );
  });

  it('does not scroll the page for a key press that is not the switch key', () => {
    const engine = makeEngine();
    render(<App engine={engine} />);
    act(() => engine.press());
    calls = [];
    const before = window.scrollY;
    fireEvent.keyDown(document, { key: 'a' });
    fireEvent.keyUp(document, { key: 'a' });
    expect(calls).toHaveLength(0);
    expect(window.scrollY).toBe(before);
    cleanup();
    engine.destroy();
  });

  it('still works when matchMedia is missing (uses smooth)', () => {
    (window as { matchMedia?: unknown }).matchMedia = undefined;
    const engine = makeEngine();
    render(<App engine={engine} />);
    act(() => engine.press());
    calls = [];
    act(() => engine.advance());
    expect(calls.length).toBeGreaterThan(0);
    expect(calls[0].arg).toEqual({ block: 'nearest', behavior: 'smooth' });
    cleanup();
    engine.destroy();
  });
});
