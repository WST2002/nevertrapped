// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import type { ScanDriver } from '../../src/runner/driver';
import type { PageState } from '../../src/runner/expect';
import { runExpectStep, runSelectStep } from '../../src/runner/stepRunner';
import type { EngineView } from '../../src/runner/types';
import { makeHarness, stubRect } from '../helpers/engineHarness';

function fakeDriver(over: Partial<ScanDriver> & { view?: EngineView; state?: (t: number) => PageState }): ScanDriver & { t: () => number } {
  let t = 0;
  return {
    counter: { used: 0, budget: 10 },
    read: async () => over.view ?? null,
    eventsSince: async () => [],
    lookup: async () => ({ exists: false }),
    pageState: async () => over.state!(t),
    modalDialog: async () => null,
    press: async () => {},
    msSinceLastPress: () => Infinity,
    now: () => t,
    wait: async (ms) => {
      t += ms;
    },
    t: () => t,
    ...over,
  };
}

const noMatch: PageState = { visibleText: [''], visibleTestIds: {}, lastSpoken: null };

describe('expect step timing', () => {
  it('fails once 3 seconds pass without the value', async () => {
    const d = fakeDriver({ state: () => noMatch });
    const r = await runExpectStep(d, { expect: { text: 'Hello' } });
    expect(r).toMatchObject({ status: 'failed', expected: { kind: 'text', value: 'Hello' } });
    expect(d.t()).toBeGreaterThanOrEqual(3000);
    expect(d.t()).toBeLessThan(3100);
  });

  it('passes when the value shows just before 3 seconds', async () => {
    const d = fakeDriver({ state: (t) => (t >= 2900 ? { ...noMatch, lastSpoken: 'Hello' } : noMatch) });
    const r = await runExpectStep(d, { expect: { spoken: 'Hello' } });
    expect(r).toEqual({ status: 'passed' });
    expect(d.t()).toBeLessThan(3000);
  });
});

describe('select step: stall', () => {
  it('decides the reason when no new highlight comes for 3 scan steps', async () => {
    const view: EngineView = {
      tree: { screenId: 'home', isHome: true, isDialogOpen: false, groups: [
        { id: 'a', items: [{ id: 'a/x', kind: 'action', label: 'X', hidden: false, disabled: false }] },
        { id: 'b', items: [{ id: 'b/y', kind: 'action', label: 'Y', hidden: false, disabled: false }] },
      ] },
      state: 'ScanningGroups',
      focusId: 'a',
      lastSeq: 5,
      dwellAgeMs: 0,
      scanSpeedMs: 600,
      debounceMs: 250,
    };
    const d = fakeDriver({ view });
    const r = await runSelectStep(d, 'Y', { homeScreenId: 'home' });
    expect(r).toMatchObject({ status: 'failed', reason: 'focus lost / no route back', target: 'Y', facts: { screenId: 'home' } });
    expect(d.t()).toBeGreaterThan(1800);
    expect(d.t()).toBeLessThan(1900);
  });
});

describe('select step: injected highlight timeout', () => {
  it('uses highlightTimeoutMs instead of 3 scan steps', async () => {
    const view: EngineView = {
      tree: { screenId: 'home', isHome: true, isDialogOpen: false, groups: [
        { id: 'a', items: [{ id: 'a/x', kind: 'action', label: 'X', hidden: false, disabled: false }] },
        { id: 'b', items: [{ id: 'b/y', kind: 'action', label: 'Y', hidden: false, disabled: false }] },
      ] },
      state: 'ScanningGroups',
      focusId: 'a',
      lastSeq: 5,
      dwellAgeMs: 0,
      scanSpeedMs: 600,
      debounceMs: 250,
    };
    const d = fakeDriver({ view });
    const r = await runSelectStep(d, 'Y', { homeScreenId: 'home', highlightTimeoutMs: 500 });
    expect(r).toMatchObject({ status: 'failed', reason: 'focus lost / no route back' });
    expect(d.t()).toBeGreaterThan(500);
    expect(d.t()).toBeLessThan(600);
  });

  it('uses an injected expectation timeout', async () => {
    const d = fakeDriver({ state: () => noMatch });
    const r = await runExpectStep(d, { expect: { text: 'Hello' } }, 400);
    expect(r.status).toBe('failed');
    expect(d.t()).toBeGreaterThanOrEqual(400);
    expect(d.t()).toBeLessThan(500);
  });
});

describe('select step: reasons on a real engine', () => {
  it('leaves another group through its Back item to reach the target', async () => {
    const h = makeHarness([{ id: 'a', labels: ['One', 'Two'] }, { id: 'b', labels: ['Three'] }]);
    try {
      h.engine.press();
      h.engine.press(); // inside group a
      expect(h.engine.getState()).toBe('ScanningItems');
      const r = await runSelectStep(h.driver, 'Three', { homeScreenId: 'home' });
      expect(r).toEqual({ status: 'passed' });
      const ev = h.engine.getEvents();
      expect(ev.some((e) => e.type === 'back' && e.targetId === 'a/__back')).toBe(true);
      expect(ev.filter((e) => e.type === 'activate').map((e) => e.targetId)).toEqual(['b/i0']);
    } finally {
      h.destroy();
    }
  });

  it('presses on a screen with one group even when the highlight event is old (no new event comes)', async () => {
    const h = makeHarness([{ id: 'words', labels: ['First', 'Second', 'Third'] }]);
    try {
      h.engine.press(); // resume
      h.sched.advanceBy(5000); // many scan steps pass; one group means no new highlight event
      const before = h.engine.getEvents().length;
      expect(h.engine.getState()).toBe('ScanningGroups');
      const r = await runSelectStep(h.driver, 'Third', { homeScreenId: 'home' });
      expect(r).toEqual({ status: 'passed' });
      expect(h.driver.counter.used).toBe(2);
      expect(h.engine.getEvents().slice(before).filter((e) => e.type === 'activate').map((e) => e.targetId)).toEqual(['words/i2']);
    } finally {
      h.destroy();
    }
  });

  it('on a one-group screen, the press that would go over budget gives "press budget exceeded"', async () => {
    const h = makeHarness([{ id: 'words', labels: ['First', 'Second', 'Third'] }], { budget: 2 });
    try {
      await h.driver.press(); // resume, counted
      h.sched.advanceBy(5000);
      const r = await runSelectStep(h.driver, 'Third', { homeScreenId: 'home' });
      expect(r).toMatchObject({ status: 'failed', reason: 'press budget exceeded' });
      expect(h.driver.counter.used).toBe(2);
    } finally {
      h.destroy();
    }
  });

  it('a hidden target gives "hidden or disabled"', async () => {
    const h = makeHarness([{ id: 'a', labels: ['Hello', 'Goodbye'] }]);
    try {
      h.buttons.get('a/i1')!.el.hidden = true;
      const r = await runSelectStep(h.driver, 'Goodbye', { homeScreenId: 'home' });
      expect(r).toMatchObject({ status: 'failed', reason: 'hidden or disabled' });
      expect(h.driver.counter.used).toBe(0);
    } finally {
      h.destroy();
    }
  });

  it('a disabled target gives "hidden or disabled"', async () => {
    const h = makeHarness([{ id: 'a', labels: ['Hello', 'Goodbye'] }]);
    try {
      h.buttons.get('a/i1')!.el.disabled = true;
      const r = await runSelectStep(h.driver, 'a/i1', { homeScreenId: 'home' });
      expect(r).toMatchObject({ status: 'failed', reason: 'hidden or disabled' });
    } finally {
      h.destroy();
    }
  });

  it('a control on the page but outside every group gives "not in any scan group"', async () => {
    const h = makeHarness([{ id: 'a', labels: ['Hello'] }]);
    try {
      const help = document.createElement('button');
      help.textContent = 'Help';
      stubRect(help);
      h.root.appendChild(help);
      const r = await runSelectStep(h.driver, 'Help', { homeScreenId: 'home' });
      expect(r).toMatchObject({ status: 'failed', reason: 'not in any scan group', target: 'Help', facts: { screenId: 'home', lastHighlightedGroupId: 'a' } });
    } finally {
      h.destroy();
    }
  });

  it('a name that is nowhere on a screen with a way home gives "not in any scan group"', async () => {
    const h = makeHarness([{ id: 'a', labels: ['Hello'] }]);
    try {
      const r = await runSelectStep(h.driver, 'Nowhere', { homeScreenId: 'home' });
      expect(r).toMatchObject({ status: 'failed', reason: 'not in any scan group' });
    } finally {
      h.destroy();
    }
  });

  it('a screen with no route home that hides the target gives "focus lost / no route back"', async () => {
    const h = makeHarness([{ id: 'note', labels: ['OK'] }], { screenId: 'note', isHome: true });
    try {
      const r = await runSelectStep(h.driver, 'Say hello', { homeScreenId: 'home' });
      expect(r).toMatchObject({ status: 'failed', reason: 'focus lost / no route back', facts: { screenId: 'note' } });
    } finally {
      h.destroy();
    }
  });

  it('stops before the press that would go over budget', async () => {
    const h = makeHarness([{ id: 'a', labels: ['One', 'Two', 'Three'] }], { budget: 2 });
    try {
      const r = await runSelectStep(h.driver, 'Three', { homeScreenId: 'home' });
      expect(r).toMatchObject({ status: 'failed', reason: 'press budget exceeded' });
      expect(h.driver.counter.used).toBe(2);
      expect(h.engine.getEvents().some((e) => e.type === 'activate')).toBe(false);
    } finally {
      h.destroy();
    }
  });
});