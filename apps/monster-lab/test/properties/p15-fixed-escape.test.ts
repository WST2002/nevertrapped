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
  return result;
}

const variants: Array<[MonsterDef, VariantKind]> = [
  [surprisePopup, 'fixed'],
  [hiddenButton, 'fixed'],
  [focusThief, 'fixed'],
  [endlessList, 'fixed'],
  [noMonster, 'control'],
];

describe('Feature: monster-lab, Property 15: Every Fixed_Variant (and the Control_Variant) finishes within budget', () => {
  it('**Validates: Requirements 5.8, 7.9** finishes the Task_Goal in at most 12 presses', async () => {
    // The domain is only 5 values and each real-engine run takes seconds, so
    // 15 runs sampled with constantFrom cover every variant several times.
    await fc.assert(
      fc.asyncProperty(fc.constantFrom(...variants), async ([monster, kind]) => {
        const r = await ghostRun(monster, kind);
        expect(r.autopsy).toBeUndefined();
        expect(r.outcome).toBe('escaped');
        expect(r.pressesUsed).toBeLessThanOrEqual(12);
      }),
      { numRuns: 15 },
    );
  }, 280_000);
});
