import { describe, expect, it } from 'vitest';
import { enterG1, setShown, setup } from '../helpers/engineHarness';

describe('start and timing', () => {
  it('starts Paused on the first group and logs one highlight', () => {
    const h = setup();
    expect(h.engine.getState()).toBe('Paused');
    expect(h.engine.getFocusId()).toBe('g1');
    expect(h.engine.getEvents()).toEqual([]);
    h.engine.start();
    expect(h.engine.getState()).toBe('Paused');
    expect(h.since(0)).toEqual([['highlight', 'g1']]);
  });

  it('first press emits only resume', () => {
    const h = setup();
    h.engine.start();
    h.engine.press();
    expect(h.since(1)).toEqual([['resume', 'g1']]);
    expect(h.engine.getState()).toBe('ScanningGroups');
  });

  it('ignores press and advance before start', () => {
    const h = setup();
    h.engine.press();
    h.engine.advance();
    expect(h.engine.getEvents()).toEqual([]);
  });

  it('advances after exactly the scan speed', () => {
    const h = setup({ scanSpeedMs: 1000 });
    h.engine.start();
    h.engine.press();
    h.sched.advanceBy(999);
    expect(h.engine.getFocusId()).toBe('g1');
    h.sched.advanceBy(1);
    expect(h.engine.getFocusId()).toBe('g2');
    h.sched.advanceBy(1000);
    expect(h.engine.getFocusId()).toBe('g1');
  });

  it('keeps the remaining dwell when the speed changes mid-dwell', () => {
    const h = setup({ scanSpeedMs: 1000 });
    h.engine.start();
    h.engine.press();
    h.sched.advanceBy(400);
    h.engine.setScanSpeed(2000);
    h.sched.advanceBy(599);
    expect(h.engine.getFocusId()).toBe('g1');
    h.sched.advanceBy(1);
    expect(h.engine.getFocusId()).toBe('g2');
    h.sched.advanceBy(1999);
    expect(h.engine.getFocusId()).toBe('g2');
    h.sched.advanceBy(1);
    expect(h.engine.getFocusId()).toBe('g1');
  });

  it('clamps speed changes', () => {
    const h = setup();
    h.engine.setScanSpeed(100);
    expect(h.engine.getConfig().scanSpeedMs).toBe(600);
    h.engine.setScanSpeed(9000);
    expect(h.engine.getConfig().scanSpeedMs).toBe(3000);
  });
});

describe('press behaviour', () => {
  it('entering a group focuses its first item', () => {
    const h = setup();
    h.engine.start();
    h.engine.press();
    h.engine.press();
    expect(h.engine.getState()).toBe('ScanningItems');
    expect(h.since(2)).toEqual([
      ['enter', 'g1'],
      ['highlight', 'g1/a'],
    ]);
  });

  it('Pause emits only pause, never clicks, and the next press resumes on the first real item', () => {
    const h = setup();
    enterG1(h);
    h.engine.advance();
    h.engine.advance();
    expect(h.engine.getFocusId()).toBe('g1/__pause');
    const n = h.engine.getEvents().length;
    h.engine.press();
    expect(h.since(n)).toEqual([['pause', 'g1/__pause']]);
    expect(h.engine.getState()).toBe('Paused');
    expect(h.a.clicks).not.toHaveBeenCalled();
    expect(h.b.clicks).not.toHaveBeenCalled();
    h.engine.press();
    expect(h.since(n + 1)).toEqual([
      ['resume', 'g1/a'],
      ['highlight', 'g1/a'],
    ]);
    expect(h.engine.getState()).toBe('ScanningItems');
    expect(h.a.clicks).not.toHaveBeenCalled();
    // Scanning goes on from there: the next advance is the second item.
    h.engine.advance();
    expect(h.engine.getFocusId()).toBe('g1/b');
  });

  it('resumes on the next eligible real item when the first one is hidden', () => {
    const h = setup();
    enterG1(h);
    h.engine.advance();
    h.engine.advance();
    h.engine.press();
    setShown(h.a, false);
    const n = h.engine.getEvents().length;
    h.engine.press();
    expect(h.since(n)).toEqual([
      ['resume', 'g1/b'],
      ['highlight', 'g1/b'],
    ]);
  });

  it('Pause in a later group pauses and resumes in that group', () => {
    const h = setup();
    h.engine.start();
    h.engine.press();
    h.engine.advance();
    expect(h.engine.getFocusId()).toBe('g2');
    h.engine.press();
    const g2 = h.engine.getTree()!.groups[1]!;
    const pause = g2.items.find((i) => i.kind === 'pause')!;
    while (h.engine.getFocusId() !== pause.id) h.engine.advance();
    const n = h.engine.getEvents().length;
    h.engine.press();
    expect(h.since(n)).toEqual([['pause', pause.id]]);
    h.engine.press();
    const firstReal = g2.items[0]!.id;
    expect(h.since(n + 1)).toEqual([
      ['resume', firstReal],
      ['highlight', firstReal],
    ]);
  });

  it('does not advance while paused', () => {
    const h = setup();
    h.engine.start();
    h.sched.advanceBy(10000);
    expect(h.engine.getEvents()).toHaveLength(1);
    expect(h.sched.pendingCount()).toBe(0);
  });

  it('activation clicks once, ignores presses in PostActivate, then returns to the group', () => {
    const h = setup({ postSelectDelayMs: 300 });
    enterG1(h);
    h.engine.press();
    expect(h.a.clicks).toHaveBeenCalledTimes(1);
    expect(h.engine.getState()).toBe('PostActivate');
    const n = h.engine.getEvents().length;
    expect(h.engine.getEvents()[n - 1]).toMatchObject({ type: 'activate', targetId: 'g1/a' });
    h.engine.press();
    h.engine.press();
    h.engine.advance();
    expect(h.engine.getEvents()).toHaveLength(n);
    expect(h.a.clicks).toHaveBeenCalledTimes(1);
    h.sched.advanceBy(299);
    expect(h.engine.getState()).toBe('PostActivate');
    h.sched.advanceBy(1);
    expect(h.engine.getState()).toBe('ScanningGroups');
    expect(h.engine.getFocusId()).toBe('g1');
    expect(h.since(n)).toEqual([['highlight', 'g1']]);
  });

  it('post-select delay defaults to the scan speed', () => {
    const h = setup({ scanSpeedMs: 1500 });
    enterG1(h);
    h.engine.press();
    h.sched.advanceBy(1499);
    expect(h.engine.getState()).toBe('PostActivate');
    h.sched.advanceBy(1);
    expect(h.engine.getState()).toBe('ScanningGroups');
  });

  it('returns to the group of the activated item', () => {
    const h = setup();
    h.engine.start();
    h.engine.press();
    h.engine.advance();
    h.engine.press();
    expect(h.engine.getFocusId()).toBe('g2/c');
    h.engine.press();
    expect(h.c.clicks).toHaveBeenCalledTimes(1);
    h.sched.advanceBy(1000);
    expect(h.engine.getFocusId()).toBe('g2');
    expect(h.engine.getState()).toBe('ScanningGroups');
  });

  it('Back returns to group level without clicking', () => {
    const h = setup();
    enterG1(h);
    h.engine.advance();
    h.engine.advance();
    h.engine.advance();
    expect(h.engine.getFocusId()).toBe('g1/__back');
    const n = h.engine.getEvents().length;
    h.engine.press();
    expect(h.since(n)).toEqual([
      ['back', 'g1/__back'],
      ['highlight', 'g1'],
    ]);
    expect(h.engine.getState()).toBe('ScanningGroups');
    expect(h.a.clicks).not.toHaveBeenCalled();
  });

  it('an item that became ineligible is not clicked', () => {
    const h = setup();
    enterG1(h);
    setShown(h.a, false);
    const n = h.engine.getEvents().length;
    h.engine.press();
    expect(h.a.clicks).not.toHaveBeenCalled();
    expect(h.since(n)).toEqual([['highlight', 'g1/b']]);
    expect(h.engine.getState()).toBe('ScanningItems');
  });
});

describe('event log shape', () => {
  it('has monotonic seq from 0, scheduler time, and valid types', () => {
    const h = setup();
    h.engine.start();
    h.engine.press();
    h.sched.advanceBy(1000);
    const events = h.engine.getEvents();
    expect(events.map((e) => e.seq)).toEqual(events.map((_e, i) => i));
    expect(events.map((e) => e.t)).toEqual([0, 0, 1000]);
    expect(events.map((e) => e.type)).toEqual(['highlight', 'resume', 'highlight']);
    expect(h.events).toEqual(events);
  });

  it('onEvent returns an unsubscribe function', () => {
    const h = setup();
    const seen: string[] = [];
    const off = h.engine.onEvent((e) => seen.push(e.type));
    h.engine.start();
    off();
    h.engine.press();
    expect(seen).toEqual(['highlight']);
  });
});
