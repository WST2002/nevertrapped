import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import fc from 'fast-check';
import { TASK_COPY_SCREEN_ID } from '../../src/taskCopy/buildTaskCopySpec';
import { createTaskEngine, runGhost, type GhostRunResult } from '../../src/ghost/ghostUser';
import type { MonsterDef } from '../../src/monsters/types';
import { surprisePopup } from '../../src/monsters/surprisePopup';
import { hiddenButton } from '../../src/monsters/hiddenButton';
import { focusThief } from '../../src/monsters/focusThief';
import { endlessList } from '../../src/monsters/endlessList';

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

async function ghostRunBroken(monster: MonsterDef): Promise<GhostRunResult> {
  const build = monster.buildVariant('broken');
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

const MONSTERS: readonly MonsterDef[] = [surprisePopup, hiddenButton, focusThief, endlessList];

async function expectOwnReason(monster: MonsterDef): Promise<void> {
  const r = await ghostRunBroken(monster);
  expect(monster.expectedFailureReason).toBeDefined();
  expect(r.outcome).toBe('trapped');
  expect(r.autopsy?.failureReason).toBe(monster.expectedFailureReason);
  // "and no other value": the reason differs from every other monster's expected reason.
  for (const other of MONSTERS) {
    if (other.id !== monster.id) expect(r.autopsy?.failureReason).not.toBe(other.expectedFailureReason);
  }
}

describe('Feature: monster-lab, Property 10: Each Monster\'s Broken_Variant yields exactly its own expected reason', () => {
  // Validates: Requirements 5.2, 5.3, 5.4, 5.5, 5.7
  // The domain is only the four monsters, and each real-engine ghost run takes seconds
  // (Endless_List up to ~26 s), so 100 runs are not affordable. The exhaustive loop below
  // covers the whole domain; the fast-check property adds a small randomized sample.
  it('holds for every monster (exhaustive loop)', async () => {
    for (const m of MONSTERS) await expectOwnReason(m);
  }, 240_000);

  it('holds for monsters drawn by fast-check (numRuns reduced, see comment above)', async () => {
    await fc.assert(
      fc.asyncProperty(fc.constantFrom(...MONSTERS), async (m) => {
        await expectOwnReason(m);
      }),
      { numRuns: 2 },
    );
  }, 240_000);
});
