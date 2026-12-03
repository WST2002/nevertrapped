import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';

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

describe('Monster Lab app', () => {
  it('shows the five cards, the disclaimer and "Pick a monster first"', () => {
    render(<App />);
    expect(screen.getByText('Pick a monster first')).toBeInTheDocument();
    expect(screen.getByText('Monster Lab is a communication aid prototype demo.')).toBeInTheDocument();
    expect(document.querySelectorAll('.monster-card')).toHaveLength(5);
    expect(screen.getByText('Presses: 0 of 12')).toBeInTheDocument();
    expect(window.__neverTrapped).toBeDefined();
  });

  it('keeps the app unchanged when released with no card chosen', () => {
    render(<App />);
    fireEvent.click(screen.getByText('Release the ghost user'));
    expect(screen.getByText('Pick a monster first')).toBeInTheDocument();
    expect(screen.queryByText('The ghost user is trying the task')).toBeNull();
  });

  it('flows from card to USER TRAPPED, Show the fix and ESCAPED', async () => {
    render(<App />);
    fireEvent.click(screen.getByText('Hidden button'));
    expect(screen.getByText('Chosen')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Release the ghost user'));
    expect(screen.getByText('The ghost user is trying the task')).toBeInTheDocument();
    // A second release is ignored.
    fireEvent.click(screen.getByText('Release the ghost user'));
    await until(() => !!screen.queryByText(/USER TRAPPED/));
    expect(screen.getByText(/USER TRAPPED/)).toBeInTheDocument();

    fireEvent.click(screen.getByText('Show the fix'));
    expect(screen.queryByText(/USER TRAPPED/)).toBeNull();
    expect(screen.getByTestId('fix-note')).toBeInTheDocument();
    await until(() => !!screen.queryByText(/ESCAPED/));
    expect(screen.getByText(/ESCAPED/)).toBeInTheDocument();

    fireEvent.click(screen.getByText('Try another monster'));
    expect(screen.getByText('Pick a monster first')).toBeInTheDocument();
    expect(screen.queryByText(/ESCAPED/)).toBeNull();
  });

  it('reaches ESCAPED for No monster with Space presses only', async () => {
    render(<App />);
    const press = async () => {
      fireEvent.keyDown(document, { key: ' ' });
      fireEvent.keyUp(document, { key: ' ' });
      await advance(300);
    };
    const hook = () => window.__neverTrapped!;
    const waitFocus = async (id: string) => {
      for (let i = 0; i < 20 && hook().getFocusId() !== id; i++) await advance(1000);
      expect(hook().getFocusId()).toBe(id);
    };
    await press(); // resume
    await waitFocus('monsters');
    await press(); // enter the group
    await waitFocus('monsters/no-monster');
    await press(); // choose
    await waitFocus('release');
    await press();
    await waitFocus('release/release');
    await press();
    await until(() => !!screen.queryByText(/ESCAPED/));
    expect(screen.getByText(/ESCAPED/)).toBeInTheDocument();
  });
});
