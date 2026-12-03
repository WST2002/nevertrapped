import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { TASK_COPY_SCREEN_ID } from '../src/taskCopy/buildTaskCopySpec';
import { createTaskEngine, runGhost, type GhostRunResult } from '../src/ghost/ghostUser';
import type { MonsterDef } from '../src/monsters/types';
import { surprisePopup } from '../src/monsters/surprisePopup';
import { hiddenButton } from '../src/monsters/hiddenButton';
import { focusThief } from '../src/monsters/focusThief';
import { endlessList } from '../src/monsters/endlessList';
import { TrapReportCard } from '../src/components/TrapReportCard';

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

async function brokenRun(monster: MonsterDef): Promise<GhostRunResult> {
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
  return result;
}

function showCard(result: GhostRunResult) {
  vi.useRealTimers();
  const { container } = render(<TrapReportCard autopsy={result.autopsy!} names={result.names} />);
  const rows = Array.from(container.querySelectorAll('.report__row'));
  const field = (k: string) => container.querySelector(`[data-field="${k}"] dd`)?.textContent ?? null;
  return { container, keys: rows.map((r) => r.getAttribute('data-field')), field };
}

const API_WORDS = /ScanGroup|ScanItem|openDialog|Home item|scan order|journey/i;

describe('The trap card reads as plain English', () => {
  it.each([
    [surprisePopup, 'The popup has no way back', 'Add a Back button to the popup that returns to the phrase list.', 'Popup'],
    [hiddenButton, 'The button is switched off', null, 'Phrase screen'],
    [focusThief, 'The scan never lands on the button', 'Put the Speak button in a scan group so the highlight can land on it.', 'Phrase screen'],
    [endlessList, 'Too many presses needed', null, 'Phrase screen'],
  ] as const)('%s: Reason, Step and Hint first, presses as "N of 12", plain names', async (monster, reason, hint, screenName) => {
    const result = await brokenRun(monster);
    const { container, keys, field } = showCard(result);
    expect(keys.slice(0, 3)).toEqual(['failureReason', 'step', 'repairHint']);
    expect(field('failureReason')).toBe(reason);
    expect(field('check')).toBe(monster.expectedFailureReason);
    expect(field('pressesUsed')).toBe(`${result.pressesUsed} of 12`);
    expect(keys).not.toContain('pressBudget');
    expect(keys).not.toContain('app');
    expect(keys).not.toContain('stepIndex');
    expect(field('repairHint')).not.toMatch(API_WORDS);
    if (hint) expect(field('repairHint')).toBe(hint);
    expect(field('screenId')).toBe(screenName);
    // No raw ids such as "needs/more" or "task-copy" anywhere on the card.
    expect(container.textContent).not.toMatch(/\b[a-z]+(-[a-z]+)*\/[a-z-]+\b|task-copy|task-dialog|monster-lab/);
  });

  it('Endless list: the target is the phrase, and the card says where it got stuck', async () => {
    const result = await brokenRun(endlessList);
    const { field } = showCard(result);
    expect(field('step')).toBe('Choose "I am thirsty"');
    expect(field('target')).toBe('I am thirsty');
    expect(field('stuckOn')).toBe('More');
    expect(field('lastHighlightedGroupId')).toBe('Phrase list');
    expect(field('lastHighlightedItemId')).toBe('More');
  });

  it('Hidden button: the last item is shown by its button text', async () => {
    const result = await brokenRun(hiddenButton);
    const { field } = showCard(result);
    expect(field('target')).toBe('Speak');
    expect(field('lastHighlightedItemId')).toBe('I am thirsty');
  });
});
