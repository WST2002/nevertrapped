import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { focusThief } from '../src/monsters/focusThief';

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
  delete window.__neverTrapped;
});

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

async function until(check: () => boolean, stepMs = 600, maxSteps = 400) {
  for (let i = 0; i < maxSteps && !check(); i++) await advance(stepMs);
}

describe('Monster Lab full flow (Focus thief)', () => {
  it('goes card -> USER TRAPPED -> Show the fix -> ESCAPED with the expected details', async () => {
    render(<App />);
    fireEvent.click(screen.getByText(focusThief.title));
    expect(screen.getByText('Chosen')).toBeInTheDocument();

    fireEvent.click(screen.getByText('Release the ghost user'));
    await until(() => !!screen.queryByText(/USER TRAPPED/));
    expect(screen.getByText(/USER TRAPPED/)).toBeInTheDocument();
    expect(screen.getByTestId('trap-report-card')).toHaveTextContent(focusThief.expectedFailureReason ?? '');

    fireEvent.click(screen.getByText('Show the fix'));
    expect(screen.queryByText(/USER TRAPPED/)).toBeNull();
    expect(screen.getByTestId('press-counter')).toHaveTextContent('Presses: 0 of 12');
    expect(screen.getByTestId('fix-note').textContent).toBe(focusThief.fixNote);

    await until(() => !!screen.queryByText(/ESCAPED/));
    expect(screen.getByText(/ESCAPED/)).toBeInTheDocument();
    const text = screen.getByTestId('escaped-card').textContent ?? '';
    const m = /Presses used: (\d+) of 12/.exec(text);
    expect(m).not.toBeNull();
    expect(Number(m![1])).toBeLessThanOrEqual(12);
  });
});
