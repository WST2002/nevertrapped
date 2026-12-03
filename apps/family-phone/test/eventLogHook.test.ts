import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ScanEngine } from '@nevertrapped/scan-core';
import { appEventLog, createAppEventLog } from '../src/eventLog';
import { installFamilyPhoneHook } from '../src/hook';

describe('App_Event_Log', () => {
  it('starts empty', () => {
    expect(createAppEventLog().getEvents()).toEqual([]);
  });

  it('keeps events in the order they were recorded, with increasing seq', () => {
    const log = createAppEventLog();
    log.record('Calling Asha...');
    log.record('Music playing');
    log.record('Emergency contact');
    const events = log.getEvents();
    expect(events.map((e) => e.text)).toEqual([
      'Calling Asha...',
      'Music playing',
      'Emergency contact',
    ]);
    expect(events.map((e) => e.seq)).toEqual([0, 1, 2]);
    expect(events[1].t).toBeGreaterThanOrEqual(events[0].t);
    expect(events[2].t).toBeGreaterThanOrEqual(events[1].t);
  });

  it('returns a copy, so callers cannot change the log', () => {
    const log = createAppEventLog();
    log.record('one');
    log.getEvents().push({ seq: 99, t: 0, text: 'x' });
    expect(log.getEvents()).toHaveLength(1);
  });

  it('keeps separate logs independent', () => {
    const a = createAppEventLog();
    const b = createAppEventLog();
    a.record('only a');
    expect(b.getEvents()).toEqual([]);
  });
});

describe('installFamilyPhoneHook', () => {
  let engine: ScanEngine;

  beforeEach(() => {
    delete window.__neverTrapped;
    delete window.__familyPhoneEvents;
    engine = new ScanEngine({ scanSpeedMs: 1000, switchKey: 'Space', budget: 12 });
  });

  afterEach(() => {
    engine.destroy();
    delete window.__neverTrapped;
    delete window.__familyPhoneEvents;
  });

  it('exposes the engine as window.__neverTrapped', () => {
    engine.start();
    installFamilyPhoneHook(engine);
    const hook = window.__neverTrapped;
    expect(hook).toBeDefined();
    expect(hook!.getConfig()).toEqual(engine.getConfig());
    expect(hook!.getState()).toBe(engine.getState());
    expect(hook!.getEvents()).toEqual(engine.getEvents());
    hook!.setScanSpeed(2000);
    expect(engine.getConfig().scanSpeedMs).toBe(2000);
  });

  it('exposes the shared app event log as window.__familyPhoneEvents', () => {
    installFamilyPhoneHook(engine);
    expect(window.__familyPhoneEvents).toBe(appEventLog);
    const before = appEventLog.getEvents().length;
    appEventLog.record('Music playing');
    const events = window.__familyPhoneEvents!.getEvents();
    expect(events).toHaveLength(before + 1);
    expect(events[events.length - 1].text).toBe('Music playing');
  });
});

describe('main.tsx wiring', () => {
  beforeEach(() => {
    vi.resetModules();
    delete window.__neverTrapped;
    delete window.__familyPhoneEvents;
    document.body.innerHTML = '<div id="root"></div>';
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.doUnmock('../src/hook');
    delete window.__neverTrapped;
    delete window.__familyPhoneEvents;
  });

  it('installs the hook after engine.start(), once, with the one engine', async () => {
    // Modules were reset, so spy on the same copy of scan-core that main.tsx will load.
    const core = await import('@nevertrapped/scan-core');
    const startSpy = vi.spyOn(core.ScanEngine.prototype, 'start');
    const installSpy = vi.fn();
    vi.doMock('../src/hook', () => ({ installFamilyPhoneHook: installSpy }));

    const main = await import('../src/main');

    expect(startSpy).toHaveBeenCalledTimes(1);
    expect(installSpy).toHaveBeenCalledTimes(1);
    expect(installSpy.mock.calls[0][0]).toBe(main.engine);
    expect(startSpy.mock.invocationCallOrder[0]).toBeLessThan(
      installSpy.mock.invocationCallOrder[0],
    );
    main.engine.destroy();
  });

  it('leaves window.__neverTrapped set after loading the app', async () => {
    const main = await import('../src/main');
    expect(window.__neverTrapped).toBeDefined();
    expect(window.__familyPhoneEvents).toBeDefined();
    main.engine.destroy();
  });
});
