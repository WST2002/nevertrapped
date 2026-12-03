import { render, screen, fireEvent } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MonsterCard } from '../src/components/MonsterCard';
import { TaskCopyPanel } from '../src/components/TaskCopyPanel';

describe('MonsterCard', () => {
  it('shows "Chosen" only when chosen and reports selection', () => {
    const onSelect = vi.fn();
    const { rerender } = render(
      <MonsterCard scanId="m/a" title="Hidden button" description="Hides Speak." chosen={false} onSelect={onSelect} />,
    );
    expect(screen.queryByText('Chosen')).toBeNull();
    fireEvent.click(screen.getByRole('button'));
    expect(onSelect).toHaveBeenCalledTimes(1);
    rerender(<MonsterCard scanId="m/a" title="Hidden button" description="Hides Speak." chosen onSelect={onSelect} />);
    expect(screen.getByText('Chosen')).toBeTruthy();
    expect(screen.getByText('Hidden button')).toBeTruthy();
    expect(screen.getByText('Hides Speak.')).toBeTruthy();
  });
});

describe('TaskCopyPanel', () => {
  it('mounts the container under task-copy, shows the counter and marks the cursor target', () => {
    const container = document.createElement('div');
    container.innerHTML =
      '<div data-scan-group="actions"><button data-scan-id="actions/speak">Speak</button></div>';
    const { rerender } = render(
      <TaskCopyPanel container={container} pressesUsed={3} highlightId="actions/speak" running />,
    );
    expect(screen.getByText('Presses: 3 of 12')).toBeTruthy();
    // The ghost box label marks the ghost; the panel adds no separate pill.
    expect(screen.queryByText('Ghost')).toBeNull();
    expect(document.querySelector('[data-testid="task-copy"]')?.contains(container)).toBe(true);
    expect(container.querySelector('[data-ghost-cursor="true"]')?.textContent).toBe('Speak');
    rerender(<TaskCopyPanel container={container} pressesUsed={4} highlightId="actions" running />);
    expect(screen.getByText('Presses: 4 of 12')).toBeTruthy();
    expect(container.querySelectorAll('[data-ghost-cursor]').length).toBe(1);
    expect(container.querySelector('[data-ghost-cursor]')?.getAttribute('data-scan-group')).toBe('actions');
  });
});
