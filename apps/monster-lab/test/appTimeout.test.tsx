import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// A ghost that never finishes, to reach the 60-second guard.
vi.mock('../src/ghost/ghostUser', async (orig) => {
  const real = await orig<typeof import('../src/ghost/ghostUser')>();
  return { ...real, runGhost: () => new Promise(() => {}) };
});

import { App } from '../src/App';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance', 'Date'] });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  document.body.innerHTML = '';
});

describe('60-second guard', () => {
  it('stops a stuck run, shows the message and restarts with Try again', async () => {
    render(<App />);
    fireEvent.click(screen.getByText('No monster'));
    fireEvent.click(screen.getByText('Release the ghost user'));
    expect(screen.getByText('The ghost user is trying the task')).toBeInTheDocument();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(screen.getByText('The ghost user stopped. Try again.')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Try again'));
    expect(screen.getByText('The ghost user is trying the task')).toBeInTheDocument();
    expect(screen.queryByText('The ghost user stopped. Try again.')).toBeNull();
  });
});
