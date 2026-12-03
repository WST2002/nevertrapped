import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import fc from 'fast-check';
import { TASK_COPY_SCREEN_ID } from '../../src/taskCopy/buildTaskCopySpec';
import { createTaskEngine, runGhost, type GhostRunResult } from '../../src/ghost/ghostUser';
import type { MonsterDef, VariantKind } from '../../src/monsters/types';
import { surprisePopup } from '../../src/monsters/surprisePopup';
import { hiddenButton } from '../../src/monsters/hiddenButton';
import { focusThief } from '../../src/monsters/focusThief';
import { endlessList } from '../../src/monsters/endlessList';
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

async function ghostRun(monster: MonsterDef, kind: VariantKind): Promise<GhostRunResult> {
  const build = monster.buildVariant(kind);
  document.body.appendChild(build.container);
  const engine = createTaskEngine(build);
  let done = false;
  const p = runGhost(engine, TASK_COPY_SCREEN_ID, build).finally(() => {
    done = true;
  });
  for (let i = 0; i < 2000 && !done; i++) await vi.advanceTimersByTimeAsync(600);
  const result = await p;
  engine.destroy();
  document.body.innerHTML = '';
  return result;
}

const variants: Array<[MonsterDef, VariantKind]> = [
  [surprisePopup, 'broken'],
  [hiddenButton, 'broken'],
  [focusThief, 'broken'],
  [endlessList, 'broken'],
  [surprisePopup, 'fixed'],
  [hiddenButton, 'fixed'],
  [focusThief, 'fixed'],
  [endlessList, 'fixed'],
  [noMonster, 'control'],
];

describe('Feature: monster-lab, Property 16: Repeated runs on the same Variant are deterministic', () => {
  it('**Validates: Requirements 9.2** two fresh runs give identical outcome, pressesUsed and autopsy', async () => {
    // The domain is only 9 values and each run takes seconds, so 9 sampled runs
    // (two ghost runs each) keep wall time low; constantFrom hits most variants.
    await fc.assert(
      fc.asyncProperty(fc.constantFrom(...variants), async ([monster, kind]) => {
        const a = await ghostRun(monster, kind);
        const b = await ghostRun(monster, kind);
        expect(b.outcome).toBe(a.outcome);
        expect(b.pressesUsed).toBe(a.pressesUsed);
        expect(b).toEqual(a);
      }),
      { numRuns: 9 },
    );
  }, 280_000);
});
