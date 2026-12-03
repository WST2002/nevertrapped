import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildAutopsy } from '@nevertrapped/journeys/shared-core';

// Each run waits until the test settles it with `finishRun`.
let finishRun: ((r: unknown) => void) | null = null;
vi.mock('../src/ghost/ghostUser', async (orig) => {
  const real = await orig<typeof import('../src/ghost/ghostUser')>();
  return {
    ...real,
    runGhost: () =>
      new Promise((resolve) => {
        finishRun = resolve;
      }),
  };
});

import { App } from '../src/App';

const trappedResult = {
  outcome: 'trapped' as const,
  pressesUsed: 3,
  pressBudget: 12,
  autopsy: buildAutopsy({
    journeyName: 'Say I am thirsty',
    app: 'monster-lab',
    stepIndex: 1,
    step: { select: 'Speak' },
    screenId: 'task-copy',
    selectFailure: { target: 'Speak', reason: 'hidden or disabled', pressesUsed: 3, pressBudget: 12 },
  }),
};
const escapedResult = { outcome: 'escaped' as const, pressesUsed: 4, pressBudget: 12 };

const realRect = HTMLElement.prototype.getBoundingClientRect;
const scrolled: Element[] = [];
let pointerFine = false;
beforeAll(() => {
  HTMLElement.prototype.getBoundingClientRect = () =>
    ({ width: 100, height: 64, top: 0, left: 0, right: 100, bottom: 64, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolled.push(this);
  };
  window.matchMedia = ((query: string) => ({
    matches: query.includes('pointer: fine') ? pointerFine : false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
});
afterAll(() => {
  HTMLElement.prototype.getBoundingClientRect = realRect;
  delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
  delete (window as { matchMedia?: unknown }).matchMedia;
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance', 'Date'] });
  scrolled.length = 0;
  finishRun = null;
  pointerFine = false;
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  document.body.innerHTML = '';
  delete window.__neverTrapped;
});

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

const lab = () => window.__neverTrapped!;

async function pressSpace() {
  fireEvent.keyDown(document, { key: ' ' });
  fireEvent.keyUp(document, { key: ' ' });
  await advance(300);
}

async function waitFocus(target: string) {
  for (let i = 0; i < 40 && lab().getFocusId() !== target; i++) await advance(250);
  expect(lab().getFocusId()).toBe(target);
}

/** Picks Hidden button and releases the ghost user, with the switch only. */
async function startRunWithSwitch() {
  await pressSpace(); // resume
  await waitFocus('monsters');
  await pressSpace();
  await waitFocus('monsters/hidden-button');
  await pressSpace();
  // Picking a monster moves the scan on to the release action.
  await waitFocus('release/release');
  await pressSpace();
  expect(screen.getByTestId('running-note')).toBeInTheDocument();
}

/** The Lab's own highlight box (not the ghost user's). */
const labBox = () => document.querySelector<HTMLElement>('[data-scan-highlight]:not([data-ghost-highlight])')!;

async function settle(result: unknown) {
  await act(async () => {
    finishRun!(result);
    await vi.advanceTimersByTimeAsync(0);
  });
}

/** True when the element is inside the Next group or a result card. */
function inResultArea(el: Element): boolean {
  return !!el.closest('[data-scan-group="next"], [data-testid="trap-report-card"], [data-testid="escaped-card"], [data-testid="fix-note"]');
}

describe('The result stays on screen until the user acts', () => {
  it.each([
    ['escaped', escapedResult, 'next/try-another'],
    ['trapped', trappedResult, 'next/show-fix'],
  ] as const)('%s: the highlight starts on the next action and nothing scrolls away', async (_name, result, first) => {
    render(<App />);
    await startRunWithSwitch();
    await settle(result);
    expect(lab().getFocusId()).toBe(first);
    scrolled.length = 0;
    // Ten seconds with no press: the highlight cycles, but the view never leaves the result.
    for (let i = 0; i < 40; i++) await advance(250);
    expect(scrolled.filter((el) => !inResultArea(el))).toEqual([]);
    expect(lab().getFocusId()?.startsWith('next/')).toBe(true);
  });

  it('after "Try another monster" the scan starts on the monsters', async () => {
    render(<App />);
    await startRunWithSwitch();
    await settle(escapedResult);
    await waitFocus('next/try-another');
    await pressSpace();
    expect(screen.queryByTestId('escaped-card')).toBeNull();
    expect(lab().getFocusId()).toBe('monsters');
    expect(lab().getState()).toBe('ScanningGroups');
  });
});

describe('Picking a monster', () => {
  it('moves the scan straight to "Release the ghost user"', async () => {
    render(<App />);
    await pressSpace(); // resume
    await waitFocus('monsters');
    await pressSpace();
    await waitFocus('monsters/hidden-button');
    await pressSpace();
    expect(lab().getFocusId()).toBe('release/release');
    expect(lab().getState()).toBe('ScanningItems');
  });
});

describe('No monster result', () => {
  it('says nothing blocked the ghost user', async () => {
    render(<App />);
    fireEvent.click(screen.getByText('No monster'));
    fireEvent.click(screen.getByText('Release the ghost user'));
    await settle(escapedResult);
    expect(screen.getByTestId('escaped-card')).toHaveTextContent('Nothing blocked the ghost user.');
  });

  it('a fixed run does not say it', async () => {
    render(<App />);
    fireEvent.click(screen.getByText('Hidden button'));
    fireEvent.click(screen.getByText('Release the ghost user'));
    await settle(trappedResult);
    fireEvent.click(screen.getByText('Show the fix'));
    await settle(escapedResult);
    expect(screen.getByTestId('escaped-card')).not.toHaveTextContent('Nothing blocked');
  });
});

describe('The Lab waits while the ghost user runs', () => {
  it('hides the Lab highlight during a run and shows it again on the result', async () => {
    render(<App />);
    expect(document.body.hasAttribute('data-ghost-run')).toBe(false);
    await startRunWithSwitch();
    expect(document.body.hasAttribute('data-ghost-run')).toBe(true);
    expect(labBox()).toBeTruthy();
    await settle(trappedResult);
    expect(document.body.hasAttribute('data-ghost-run')).toBe(false);
  });

  it('pauses during a run, ignores presses, and scans again on the result', async () => {
    render(<App />);
    await startRunWithSwitch();
    await advance(2000);
    expect(lab().getState()).toBe('Paused');
    for (let i = 0; i < 5; i++) {
      await pressSpace();
      fireEvent.pointerDown(screen.getByTestId('switch-area'));
      await advance(700);
      expect(lab().getState()).toBe('Paused');
      expect(screen.getByTestId('running-note')).toBeInTheDocument();
    }
    expect(document.querySelector('.monster-card[data-scan-id="monsters/hidden-button"]')!.textContent).toContain('Chosen');
    await settle(trappedResult);
    expect(screen.getByTestId('trap-report-card')).toBeInTheDocument();
    expect(['ScanningGroups', 'ScanningItems']).toContain(lab().getState());
  });

  it('a run that never ends is stopped, and the Lab scans again', async () => {
    render(<App />);
    await startRunWithSwitch();
    await advance(61_000);
    expect(screen.getByTestId('stopped-note')).toBeInTheDocument();
    expect(['ScanningGroups', 'ScanningItems']).toContain(lab().getState());
  });
});

describe('First visit', () => {
  it('says what the ghost user tries to do', () => {
    render(<App />);
    expect(
      screen.getByText("The ghost user tries to say 'I am thirsty'. If it gets stuck, you see why, then the fix."),
    ).toBeInTheDocument();
  });

  it('desktop bar: names Space and tells how to start while paused', async () => {
    pointerFine = true;
    render(<App />);
    const bar = screen.getByTestId('switch-area');
    expect(bar.textContent).toBe('Press Space or tap here to start');
    await pressSpace();
    expect(bar.textContent).toBe('Press Space or tap here');
  });

  it('desktop how-to line names Space', () => {
    pointerFine = true;
    render(<App />);
    expect(document.querySelector('.how-to')!.textContent).toBe(
      'Press Space, or tap the yellow bar, when the white box is on what you want.',
    );
  });

  it('touch how-to line says tap, not Space', () => {
    render(<App />);
    expect(document.querySelector('.how-to')!.textContent).toBe('Tap the yellow bar when the white box is on what you want.');
  });

  it('touch bar: says tap, and how to start while paused', async () => {
    render(<App />);
    const bar = screen.getByTestId('switch-area');
    expect(bar.textContent).toBe('Tap here to start');
    fireEvent.pointerDown(bar);
    await advance(300);
    expect(bar.textContent).toBe('Tap here');
  });
});
