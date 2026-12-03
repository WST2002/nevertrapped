import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { TASK_COPY_SCREEN_ID } from '../src/taskCopy/buildTaskCopySpec';
import { createTaskEngine, runGhost, type GhostRunResult } from '../src/ghost/ghostUser';
import type { MonsterDef, VariantKind } from '../src/monsters/types';
import { surprisePopup } from '../src/monsters/surprisePopup';
import { hiddenButton } from '../src/monsters/hiddenButton';
import { focusThief } from '../src/monsters/focusThief';
import { endlessList } from '../src/monsters/endlessList';
import { noMonster } from '../src/monsters/control';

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

async function ghostRun(monster: MonsterDef, kind: VariantKind): Promise<GhostRunResult> {
  const build = monster.buildVariant(kind);
  document.body.appendChild(build.container);
  const engine = createTaskEngine(build);
  let done = false;
  const p = runGhost(engine, TASK_COPY_SCREEN_ID, build).finally(() => {
    done = true;
  });
  // One scan step (600 ms) per advance; timers inside a step still fire in order.
  for (let i = 0; i < 2000 && !done; i++) await vi.advanceTimersByTimeAsync(600);
  const result = await p;
  engine.destroy();
  return result;
}

describe('Ghost_User', () => {
  const broken: Array<[MonsterDef, string]> = [
    [surprisePopup, 'focus lost / no route back'],
    [hiddenButton, 'hidden or disabled'],
    [focusThief, 'not in any scan group'],
    [endlessList, 'press budget exceeded'],
  ];

  it.each(broken.map(([m, r]) => [m.id, m, r] as const))('%s broken variant is trapped with its own reason', async (_id, monster, reason) => {
    const r = await ghostRun(monster, 'broken');
    expect(r.outcome).toBe('trapped');
    expect(r.autopsy?.failureReason).toBe(reason);
    expect(monster.expectedFailureReason).toBe(reason);
    expect(r.pressBudget).toBe(12);
    expect(r.pressesUsed).toBeLessThanOrEqual(12);
  });

  it('Endless_List uses exactly the 12-press budget on six Mores', async () => {
    const r = await ghostRun(endlessList, 'broken');
    expect(r.pressesUsed).toBe(12);
  });

  const escaping: Array<[MonsterDef, VariantKind]> = [
    [surprisePopup, 'fixed'],
    [hiddenButton, 'fixed'],
    [focusThief, 'fixed'],
    [endlessList, 'fixed'],
    [noMonster, 'control'],
  ];

  it.each(escaping.map(([m, k]) => [m.id + ' ' + k, m, k] as const))('%s variant escapes within 12 presses', async (_id, monster, kind) => {
    const r = await ghostRun(monster, kind);
    expect(r.autopsy).toBeUndefined();
    expect(r.outcome).toBe('escaped');
    expect(r.pressesUsed).toBeLessThanOrEqual(12);
  });

  it.each(([
    [surprisePopup, 'broken'],
    [hiddenButton, 'broken'],
    [focusThief, 'fixed'],
    [endlessList, 'broken'],
    [noMonster, 'control'],
  ] as Array<[MonsterDef, VariantKind]>).map(([m, k]) => [m.id + ' ' + k, m, k] as const))('%s: two runs give the same result and press count', async (_id, monster, kind) => {
    const a = await ghostRun(monster, kind);
    document.body.innerHTML = '';
    const b = await ghostRun(monster, kind);
    expect(b).toEqual(a);
    expect(b.pressesUsed).toBe(a.pressesUsed);
  });

  it('sets the scan speed to Ghost_Speed (1000 ms) at the start of a run', async () => {
    const build = noMonster.buildVariant('control');
    document.body.appendChild(build.container);
    const engine = createTaskEngine(build);
    engine.setScanSpeed(2500);
    let done = false;
    const p = runGhost(engine, TASK_COPY_SCREEN_ID, build).finally(() => {
      done = true;
    });
    expect(engine.getConfig().scanSpeedMs).toBe(1000);
    for (let i = 0; i < 20000 && !done; i++) await vi.advanceTimersByTimeAsync(50);
    expect((await p).outcome).toBe('escaped');
    engine.destroy();
  });
});
