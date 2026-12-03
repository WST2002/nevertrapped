import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  A11yManager,
  MIN_CONTRAST,
  MIN_OUTLINE_PX,
  contrastRatio,
  effectiveBackground,
  parseColor,
  pickOutlineColor,
} from '../../src/a11y';

function mockReducedMotion(reduce: boolean): void {
  window.matchMedia = ((q: string) => ({
    matches: reduce && q.includes('prefers-reduced-motion'),
    media: q,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;
}

let mgr: A11yManager | null = null;

beforeEach(() => {
  document.body.innerHTML = '<div id="app"><button id="b1">Yes</button><button id="b2">No</button></div>';
  mockReducedMotion(false);
});

afterEach(() => {
  mgr?.destroy();
  mgr = null;
  // @ts-expect-error remove the mock
  delete window.matchMedia;
});

describe('colour helpers', () => {
  it('parses hex, rgb, rgba and transparent', () => {
    expect(parseColor('#fff')).toEqual({ r: 255, g: 255, b: 255, a: 1 });
    expect(parseColor('#102030')).toEqual({ r: 16, g: 32, b: 48, a: 1 });
    expect(parseColor('rgb(1, 2, 3)')).toEqual({ r: 1, g: 2, b: 3, a: 1 });
    expect(parseColor('rgba(1, 2, 3, 0.5)')).toEqual({ r: 1, g: 2, b: 3, a: 0.5 });
    expect(parseColor('transparent')?.a).toBe(0);
    expect(parseColor('banana')).toBeNull();
  });

  it('computes known WCAG ratios', () => {
    expect(contrastRatio('#000', '#fff')).toBeCloseTo(21, 5);
    expect(contrastRatio('#fff', '#fff')).toBeCloseTo(1, 5);
    expect(contrastRatio('nope', '#fff')).toBe(1);
  });

  it('effectiveBackground uses the first opaque ancestor, else white', () => {
    const app = document.getElementById('app')!;
    const b1 = document.getElementById('b1')!;
    app.style.backgroundColor = 'rgb(10, 20, 30)';
    expect(effectiveBackground(b1, window)).toBe('rgb(10, 20, 30)');
    app.style.backgroundColor = '';
    document.body.style.backgroundColor = '';
    expect(effectiveBackground(b1, window)).toBe('#ffffff');
    expect(effectiveBackground(null, window)).toBe('#ffffff');
  });
});

describe('Highlight overlay outline (Req 10.1)', () => {
  const backgrounds = ['#ffffff', '#000000', '#808080', '#ffcc00'];

  it.each(backgrounds)('outline is >= 4px and >= 3:1 on %s', (bg) => {
    const b1 = document.getElementById('b1')!;
    b1.style.backgroundColor = bg;
    mgr = new A11yManager();
    mgr.highlight({ element: b1, groupElement: null });
    const overlay = mgr.getOverlayElement()!;
    expect(overlay.style.display).toBe('block');
    expect(parseFloat(overlay.style.outlineWidth)).toBeGreaterThanOrEqual(MIN_OUTLINE_PX);
    expect(overlay.style.outlineStyle).toBe('solid');
    const color = overlay.style.outlineColor;
    expect(contrastRatio(color, bg)).toBeGreaterThanOrEqual(MIN_CONTRAST);
    expect(color).toBeTruthy();
    expect(pickOutlineColor(bg)).toBeTruthy();
  });

  it('inherits an ancestor background for the contrast choice', () => {
    document.getElementById('app')!.style.backgroundColor = '#000000';
    mgr = new A11yManager();
    mgr.highlight({ element: document.getElementById('b1')!, groupElement: null });
    expect(contrastRatio(mgr.getOverlayElement()!.style.outlineColor, '#000000')).toBeGreaterThanOrEqual(3);
  });
});

describe('focus following (Req 10.3)', () => {
  it('moves document.activeElement to the highlighted element without scrolling', () => {
    mgr = new A11yManager();
    const b1 = document.getElementById('b1')!;
    const b2 = document.getElementById('b2')!;
    const spy1 = vi.spyOn(b1, 'focus');
    const spy2 = vi.spyOn(b2, 'focus');
    mgr.highlight({ element: b1, groupElement: null });
    expect(document.activeElement).toBe(b1);
    mgr.highlight({ element: b2, groupElement: null });
    expect(document.activeElement).toBe(b2);
    expect(spy1).toHaveBeenCalledWith({ preventScroll: true });
    expect(spy2).toHaveBeenCalledWith({ preventScroll: true });
  });

  it('a target with no element highlights the group and takes focus off the last button', () => {
    mgr = new A11yManager();
    const b1 = document.getElementById('b1')!;
    const app = document.getElementById('app')!;
    mgr.highlight({ element: b1, groupElement: null });
    mgr.highlight({ element: null, groupElement: app });
    // No stale button may still look chosen (its :focus style) while the group is highlighted.
    expect(document.activeElement).not.toBe(b1);
    expect(app.contains(document.activeElement)).toBe(false);
    expect(mgr.getHighlightedElement()).toBe(app);
    expect(mgr.getOverlayElement()!.style.display).toBe('block');
  });

  it('leaves focus alone when the focused control was not put there by the highlight', () => {
    mgr = new A11yManager();
    const outside = document.createElement('input');
    document.body.appendChild(outside);
    outside.focus();
    mgr.highlight({ element: null, groupElement: document.getElementById('app') });
    expect(document.activeElement).toBe(outside);
    outside.remove();
  });

  it('hides the overlay on clearHighlight and when the target is detached', () => {
    mgr = new A11yManager();
    const b1 = document.getElementById('b1')!;
    mgr.highlight({ element: b1, groupElement: null });
    mgr.clearHighlight();
    expect(mgr.getOverlayElement()!.style.display).toBe('none');
    mgr.highlight({ element: b1, groupElement: null });
    b1.remove();
    window.dispatchEvent(new Event('resize'));
    expect(mgr.getOverlayElement()!.style.display).toBe('none');
  });
});

describe('visible Back and Pause steps', () => {
  const markers = (root: ParentNode = document) =>
    Array.from(root.querySelectorAll<HTMLElement>('[data-scan-step]'));

  it('shows Pause and Back at the end of the group while its items are scanned', () => {
    mgr = new A11yManager();
    const app = document.getElementById('app')!;
    mgr.highlight({ element: document.getElementById('b1'), groupElement: app, groupSteps: ['pause', 'back'] });
    const shown = markers(app);
    expect(shown.map((m) => m.getAttribute('data-scan-step'))).toEqual(['pause', 'back']);
    expect(shown.map((m) => m.textContent)).toEqual(['Pause scanning', 'Back']);
    // They sit after the app's own controls, so the scan order on screen reads the same.
    expect(app.lastElementChild).toBe(shown[1]);
    // Not app controls: no scan id, no button role, hidden from the accessibility tree.
    for (const m of shown) {
      expect(m.tagName).not.toBe('BUTTON');
      expect(m.hasAttribute('data-scan-id')).toBe(false);
      expect(m.getAttribute('role')).toBeNull();
      expect(m.getAttribute('aria-hidden')).toBe('true');
    }
  });

  it('draws the highlight on the Back marker, drops focus from the last button and announces it', () => {
    mgr = new A11yManager();
    const app = document.getElementById('app')!;
    const b2 = document.getElementById('b2')!;
    const steps = ['back'] as const;
    mgr.highlight({ element: b2, groupElement: app, groupSteps: steps });
    expect(document.activeElement).toBe(b2);
    mgr.highlight({ element: null, groupElement: app, step: 'back', groupSteps: steps });
    const back = markers(app)[0]!;
    expect(mgr.getHighlightedElement()).toBe(back);
    expect(document.activeElement).not.toBe(b2);
    expect(back.hasAttribute('data-scan-step-on')).toBe(true);
    expect(mgr.getLiveRegionElement()!.textContent).toBe('Back.');
  });

  it('draws the highlight on the Pause marker and announces it', () => {
    mgr = new A11yManager();
    const app = document.getElementById('app')!;
    const steps = ['pause', 'back'] as const;
    mgr.highlight({ element: document.getElementById('b2'), groupElement: app, groupSteps: steps });
    mgr.highlight({ element: null, groupElement: app, step: 'pause', groupSteps: steps });
    const [pause, back] = markers(app);
    expect(mgr.getHighlightedElement()).toBe(pause);
    expect(pause!.hasAttribute('data-scan-step-on')).toBe(true);
    expect(back!.hasAttribute('data-scan-step-on')).toBe(false);
    expect(mgr.getLiveRegionElement()!.textContent).toBe('Pause scanning.');
    // Moving on to Back moves the "on" state with it.
    mgr.highlight({ element: null, groupElement: app, step: 'back', groupSteps: steps });
    expect(pause!.hasAttribute('data-scan-step-on')).toBe(false);
    expect(back!.hasAttribute('data-scan-step-on')).toBe(true);
  });

  it('markers are large, readable and high contrast, on and off', () => {
    mgr = new A11yManager();
    const app = document.getElementById('app')!;
    const steps = ['pause', 'back'] as const;
    mgr.highlight({ element: null, groupElement: app, step: 'back', groupSteps: steps });
    for (const m of markers(app)) {
      expect(parseFloat(m.style.minHeight)).toBeGreaterThanOrEqual(44);
      expect(parseFloat(m.style.minWidth)).toBeGreaterThanOrEqual(44);
      expect(parseFloat(m.style.fontSize)).toBeGreaterThanOrEqual(16);
      expect(contrastRatio(m.style.color, m.style.backgroundColor)).toBeGreaterThanOrEqual(7);
    }
  });

  it('markers use the group text size when it is larger', () => {
    mgr = new A11yManager();
    const app = document.getElementById('app')!;
    app.style.fontSize = '28px';
    mgr.highlight({ element: null, groupElement: app, step: 'back', groupSteps: ['back'] });
    const [back] = markers(app);
    expect(back!.style.fontSize).toBe('28px');
    expect(parseFloat(back!.style.minHeight)).toBeGreaterThanOrEqual(56);
  });

  it('removes the markers when the highlight goes back to group level, and moves them with the group', () => {
    mgr = new A11yManager();
    const app = document.getElementById('app')!;
    const other = document.createElement('div');
    document.body.appendChild(other);
    mgr.highlight({ element: null, groupElement: app, step: 'back', groupSteps: ['back'] });
    expect(markers()).toHaveLength(1);
    mgr.highlight({ element: null, groupElement: app });
    expect(markers()).toHaveLength(0);
    mgr.highlight({ element: document.getElementById('b1'), groupElement: app, groupSteps: ['back'] });
    mgr.highlight({ element: null, groupElement: other, step: 'back', groupSteps: ['back'] });
    expect(markers(app)).toHaveLength(0);
    expect(markers(other)).toHaveLength(1);
    mgr.clearHighlight();
    expect(markers()).toHaveLength(0);
    other.remove();
  });

  it('a group with no element still shows its markers on the page', () => {
    mgr = new A11yManager();
    mgr.highlight({ element: null, groupElement: null, step: 'back', groupSteps: ['back'] });
    const [back] = markers();
    expect(back?.textContent).toBe('Back');
    expect(back!.isConnected).toBe(true);
    expect(mgr.getHighlightedElement()).toBe(back);
  });

  it('destroy removes the markers', () => {
    mgr = new A11yManager();
    mgr.highlight({ element: null, groupElement: document.getElementById('app'), step: 'back', groupSteps: ['back'] });
    mgr.destroy();
    expect(markers()).toHaveLength(0);
  });
});

describe('overlay follows its target', () => {
  let top = 100;
  function movable(el: HTMLElement): void {
    el.getBoundingClientRect = () =>
      ({ top, left: 20, width: 100, height: 50, right: 120, bottom: top + 50, x: 20, y: top, toJSON: () => ({}) }) as DOMRect;
  }
  const nextFrame = () => new Promise<void>((r) => window.requestAnimationFrame(() => r()));

  beforeEach(() => {
    top = 100;
  });

  it('moves at once, with no lagging animation, when any scroll container scrolls', () => {
    mgr = new A11yManager();
    const scroller = document.createElement('div');
    document.body.appendChild(scroller);
    const b1 = document.getElementById('b1')!;
    scroller.appendChild(b1);
    movable(b1);
    mgr.highlight({ element: b1, groupElement: null });
    const overlay = mgr.getOverlayElement()!;
    expect(overlay.style.top).toBe('100px');
    top = 40;
    scroller.dispatchEvent(new Event('scroll')); // scroll does not bubble; caught in capture
    expect(overlay.style.top).toBe('40px');
    expect(overlay.style.transition).toBe('none');
    scroller.remove();
  });

  it('keeps up with a layout shift that fires no scroll or resize event', async () => {
    mgr = new A11yManager();
    const b1 = document.getElementById('b1')!;
    movable(b1);
    mgr.highlight({ element: b1, groupElement: null });
    const overlay = mgr.getOverlayElement()!;
    top = 260; // e.g. a caption appeared above, or a smooth scroll is under way
    await nextFrame();
    await nextFrame();
    expect(overlay.style.top).toBe('260px');
    expect(overlay.style.transition).toBe('none');
  });

  it('stops watching once destroyed', async () => {
    mgr = new A11yManager();
    const b1 = document.getElementById('b1')!;
    movable(b1);
    mgr.highlight({ element: b1, groupElement: null });
    const overlay = mgr.getOverlayElement()!;
    mgr.destroy();
    top = 300;
    await nextFrame();
    await nextFrame();
    expect(overlay.style.top).toBe('100px');
  });
});

describe('reduced motion (Req 10.4)', () => {
  it('has no transition when reduce is set', () => {
    mockReducedMotion(true);
    mgr = new A11yManager();
    mgr.highlight({ element: document.getElementById('b1')!, groupElement: null });
    const t = mgr.getOverlayElement()!.style.transition;
    expect(t === 'none' || t === '' || t.includes('none')).toBe(true);
  });

  it('animates the overlay when reduce is not set', () => {
    mgr = new A11yManager();
    mgr.highlight({ element: document.getElementById('b1')!, groupElement: null });
    expect(mgr.getOverlayElement()!.style.transition).toContain('120ms');
  });
});

describe('live region (Req 10.5)', () => {
  it('is polite and only changes on enter and activate', () => {
    mgr = new A11yManager();
    const live = mgr.getLiveRegionElement()!;
    expect(live.getAttribute('aria-live')).toBe('polite');
    expect(live.textContent).toBe('');

    // Highlight moves and clears do not announce.
    mgr.highlight({ element: document.getElementById('b1')!, groupElement: null });
    mgr.clearHighlight();
    expect(live.textContent).toBe('');

    const app = document.getElementById('app')!;
    app.setAttribute('aria-label', 'Greetings');
    mgr.announceEnter(app);
    expect(live.textContent).toBe('Opened Greetings.');

    mgr.highlight({ element: document.getElementById('b2')!, groupElement: null });
    expect(live.textContent).toBe('Opened Greetings.');

    mgr.announceActivate(document.getElementById('b1'));
    expect(live.textContent).toBe('Chose Yes.');
  });

  it('uses plain fallback wording with no developer terms', () => {
    mgr = new A11yManager();
    const live = mgr.getLiveRegionElement()!;
    mgr.announceEnter();
    expect(live.textContent).toBe('Opened a group of choices.');
    mgr.announceActivate();
    expect(live.textContent).toBe('Chosen.');
    expect(live.textContent).not.toMatch(/ScanGroup|ScanItem|ScanRoot/);
  });

  it('truncates very long labels', () => {
    mgr = new A11yManager();
    const b = document.getElementById('b1')!;
    b.textContent = 'x'.repeat(200);
    mgr.announceActivate(b);
    expect(mgr.getLiveRegionElement()!.textContent!.length).toBeLessThan(100);
  });
});

describe('placement and destroy', () => {
  it('puts overlay and live region outside the app root', () => {
    mgr = new A11yManager();
    const app = document.getElementById('app')!;
    expect(app.contains(mgr.getOverlayElement())).toBe(false);
    expect(app.contains(mgr.getLiveRegionElement())).toBe(false);
    expect(mgr.getOverlayElement()!.parentElement).toBe(document.body);
  });

  it('observing the app root sees no mutations from highlight or announcements', async () => {
    mgr = new A11yManager();
    const records: MutationRecord[] = [];
    const mo = new MutationObserver((r) => records.push(...r));
    mo.observe(document.getElementById('app')!, { subtree: true, childList: true, attributes: true, characterData: true });
    mgr.highlight({ element: null, groupElement: document.getElementById('app') });
    mgr.announceActivate(document.getElementById('b1'));
    await Promise.resolve();
    records.push(...mo.takeRecords());
    mo.disconnect();
    expect(records).toHaveLength(0);
  });

  it('destroy removes the elements, is idempotent, and later calls are no-ops', () => {
    mgr = new A11yManager();
    const overlay = mgr.getOverlayElement()!;
    const live = mgr.getLiveRegionElement()!;
    mgr.destroy();
    mgr.destroy();
    expect(overlay.isConnected).toBe(false);
    expect(live.isConnected).toBe(false);
    expect(mgr.getOverlayElement()).toBeNull();
    expect(mgr.getLiveRegionElement()).toBeNull();
    expect(() => {
      mgr!.highlight({ element: document.getElementById('b1')!, groupElement: null });
      mgr!.announceEnter();
      mgr!.announceActivate();
      mgr!.clearHighlight();
    }).not.toThrow();
    expect(document.querySelector('[data-scan-highlight]')).toBeNull();
    expect(document.querySelector('[data-scan-live]')).toBeNull();
  });
});
