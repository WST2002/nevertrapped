import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { TASK_COPY_SCREEN_ID } from '../src/taskCopy/buildTaskCopySpec';
import { GHOST_PRESS_DWELL_MS, GHOST_SPEED_MS, RESULT_HOLD_MS, createTaskEngine, runGhost } from '../src/ghost/ghostUser';
import { MONSTERS, type VariantKind } from '../src/monsters';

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

describe('A run is slow enough to watch', () => {
  it('moves the ghost highlight once a second and holds the last moment for 1.5 s', () => {
    expect(GHOST_SPEED_MS).toBe(1000);
    expect(RESULT_HOLD_MS).toBe(1500);
  });

  const variants: Array<[string, VariantKind]> = MONSTERS.flatMap((m): Array<[string, VariantKind]> =>
    m.id === 'no-monster' ? [[m.id, 'control']] : [[m.id, 'broken'], [m.id, 'fixed']],
  );
  it.each(variants)('%s %s: every press waits 0.7 s on the highlight it acts on', async (id, kind) => {
    const build = MONSTERS.find((m) => m.id === id)!.buildVariant(kind);
    document.body.appendChild(build.container);
    const engine = createTaskEngine(build);
    const gaps: number[] = [];
    let done = false;
    const p = runGhost(engine, TASK_COPY_SCREEN_ID, build, () => {
      const now = performance.now();
      // The press itself adds events at `now`; look at the last move before it.
      const moves = engine
        .getEvents()
        .filter((e) => e.t < now && ['highlight', 'resume', 'enter', 'back'].includes(e.type));
      gaps.push(now - moves[moves.length - 1]!.t);
    }).finally(() => {
      done = true;
    });
    for (let i = 0; i < 400 && !done; i++) await vi.advanceTimersByTimeAsync(100);
    await p;
    engine.destroy();
    expect(gaps.length).toBeGreaterThan(0);
    for (const g of gaps) expect(g).toBeGreaterThanOrEqual(GHOST_PRESS_DWELL_MS);
    expect(GHOST_PRESS_DWELL_MS).toBe(700);
  });

  it.each(variants)('%s %s: ends by itself in under 20 s, at least 1.5 s after the last press', async (id, kind) => {
    const build = MONSTERS.find((m) => m.id === id)!.buildVariant(kind);
    document.body.appendChild(build.container);
    const engine = createTaskEngine(build);
    const start = performance.now();
    let lastPressAt = start;
    let endedAt = -1;
    const p = runGhost(engine, TASK_COPY_SCREEN_ID, build, () => {
      lastPressAt = performance.now();
    }).then((r) => {
      endedAt = performance.now();
      return r;
    });
    for (let i = 0; i < 400 && endedAt < 0; i++) await vi.advanceTimersByTimeAsync(100);
    await p;
    engine.destroy();
    expect(endedAt).toBeGreaterThan(0);
    expect(endedAt - start).toBeLessThan(20_000);
    expect(endedAt - lastPressAt).toBeGreaterThanOrEqual(RESULT_HOLD_MS);
  });
});
