import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { REPAIR_HINTS, renderAutopsyText } from '@nevertrapped/journeys/shared-core';
import { TASK_COPY_SCREEN_ID } from '../src/taskCopy/buildTaskCopySpec';
import { createTaskEngine, runGhost } from '../src/ghost/ghostUser';
import type { MonsterDef } from '../src/monsters/types';
import { surprisePopup } from '../src/monsters/surprisePopup';
import { hiddenButton } from '../src/monsters/hiddenButton';
import { focusThief } from '../src/monsters/focusThief';
import { endlessList } from '../src/monsters/endlessList';
import { TrapReportCard, describeStep } from '../src/components/TrapReportCard';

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
  cleanup();
  vi.useRealTimers();
  document.body.innerHTML = '';
});

async function brokenAutopsy(monster: MonsterDef) {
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
  return result.autopsy!;
}

describe('Trap_Report wording matches renderAutopsyText (Step as a sentence)', () => {
  it.each([surprisePopup, hiddenButton, focusThief, endlessList].map((m) => [m.id, m] as const))(
    '%s: card rows equal the autopsy text lines, in order',
    async (_id, monster) => {
      const autopsy = await brokenAutopsy(monster);
      expect(autopsy).toBeDefined();
      vi.useRealTimers();
      const { container } = render(<TrapReportCard autopsy={autopsy} />);
      const shown = Array.from(container.querySelectorAll('.report__row')).map((r) => ({
        label: r.querySelector('dt')!.textContent!,
        value: r.querySelector('dd')!.textContent!,
      }));
      const lines = renderAutopsyText(autopsy).split('\n').slice(1).map((l) => l.trim());
      const expected = [{ label: 'Journey', value: autopsy.journeyName }, ...lines.map((l) => {
        const i = l.indexOf(': ');
        const label = l.slice(0, i);
        // The card shows the step as a plain sentence instead of raw data.
        return { label, value: label === 'Step' ? describeStep(autopsy.step) : l.slice(i + 2) };
      })];
      expect(shown).toEqual(expected);

      const reason = autopsy.failureReason!;
      const hint = container.querySelector('[data-field="repairHint"] dd')!.textContent;
      expect(container.querySelector('[data-field="failureReason"] dd')!.textContent).toBe(reason);
      expect(hint).toBe(REPAIR_HINTS[reason]);
      expect(hint).toBe(autopsy.repairHint);
    },
  );
});
