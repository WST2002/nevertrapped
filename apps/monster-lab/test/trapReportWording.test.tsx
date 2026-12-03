import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { renderAutopsyText } from '@nevertrapped/journeys/shared-core';
import { TASK_COPY_SCREEN_ID } from '../src/taskCopy/buildTaskCopySpec';
import { createTaskEngine, runGhost } from '../src/ghost/ghostUser';
import type { MonsterDef } from '../src/monsters/types';
import { surprisePopup } from '../src/monsters/surprisePopup';
import { hiddenButton } from '../src/monsters/hiddenButton';
import { focusThief } from '../src/monsters/focusThief';
import { endlessList } from '../src/monsters/endlessList';
import { PLAIN_HINTS, PLAIN_REASONS, TrapReportCard, describeStep } from '../src/components/TrapReportCard';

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
  for (let i = 0; i < 2000 && !done; i++) await vi.advanceTimersByTimeAsync(500);
  const result = await p;
  engine.destroy();
  document.body.innerHTML = '';
  return result.autopsy!;
}

describe('Trap_Report holds the facts of renderAutopsyText (plain names, Step as a sentence)', () => {
  it.each([surprisePopup, hiddenButton, focusThief, endlessList].map((m) => [m.id, m] as const))(
    '%s: every fact line of the autopsy text has a row on the card',
    async (_id, monster) => {
      const autopsy = await brokenAutopsy(monster);
      expect(autopsy).toBeDefined();
      vi.useRealTimers();
      const { container } = render(<TrapReportCard autopsy={autopsy} />);
      const shown = new Map(
        Array.from(container.querySelectorAll('.report__row')).map((r) => [
          r.querySelector('dt')!.textContent!,
          r.querySelector('dd')!.textContent!,
        ]),
      );
      const facts = new Map(
        renderAutopsyText(autopsy)
          .split('\n')
          .map((l) => l.trim())
          .map((l) => [l.slice(0, l.indexOf(': ')), l.slice(l.indexOf(': ') + 2)] as const),
      );
      // App and Step number are left out; Press budget is shown inside "Presses".
      for (const label of facts.keys()) {
        if (['App', 'Step number', 'Presses used', 'Press budget'].includes(label)) continue;
        expect(shown.has(label), label).toBe(true);
      }
      expect(shown.get('Step')).toBe(describeStep(autopsy.step));
      // The CLI reason is shown under Details as "Check"; the Reason row says it in plain words.
      expect(shown.get('Check')).toBe(facts.get('Reason'));
      expect(shown.get('Check')).toBe(monster.expectedFailureReason);
      expect(shown.get('Reason')).toBe(PLAIN_REASONS[monster.expectedFailureReason!]);
      expect(shown.get('Target')).toBe(facts.get('Target'));
      expect(shown.get('Presses')).toBe(`${facts.get('Presses used')} of ${facts.get('Press budget')}`);
      expect(shown.get('Hint')).toBe(PLAIN_HINTS[autopsy.failureReason!](autopsy.target!));
    },
  );
});
