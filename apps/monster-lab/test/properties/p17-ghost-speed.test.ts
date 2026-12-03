import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import fc from 'fast-check';
import { MAX_SCAN_SPEED_MS, MIN_SCAN_SPEED_MS } from '@nevertrapped/scan-core';
import { TASK_COPY_SCREEN_ID } from '../../src/taskCopy/buildTaskCopySpec';
import { createTaskEngine, runGhost } from '../../src/ghost/ghostUser';
import { noMonster } from '../../src/monsters/control';

const realRect = HTMLElement.prototype.getBoundingClientRect;
beforeAll(() => {
  HTMLElement.prototype.getBoundingClientRect = () =>
    ({ width: 100, height: 64, top: 0, left: 0, right: 100, bottom: 64, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
});
afterAll(() => {
  HTMLElement.prototype.getBoundingClientRect = realRect;
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance', 'Date'] });
});
afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = '';
});

describe('Feature: monster-lab, Property 17: Ghost_Speed is enforced regardless of prior settings', () => {
  it('**Validates: Requirements 9.3** a new Ghost_Run sets the scan speed to 1000 ms', async () => {
    await fc.assert(
      fc.asyncProperty(fc.integer({ min: MIN_SCAN_SPEED_MS, max: MAX_SCAN_SPEED_MS }), async (prior) => {
        const build = noMonster.buildVariant('control');
        document.body.appendChild(build.container);
        const engine = createTaskEngine(build);
        engine.setScanSpeed(prior);
        expect(engine.getConfig().scanSpeedMs).toBe(prior);
        const p = runGhost(engine, TASK_COPY_SCREEN_ID, build).catch(() => undefined);
        expect(engine.getConfig().scanSpeedMs).toBe(1000);
        engine.destroy();
        await vi.advanceTimersByTimeAsync(0);
        void p;
        document.body.innerHTML = '';
      }),
      { numRuns: 100 },
    );
  }, 280_000);
});
