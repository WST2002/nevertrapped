/**
 * A tap on the switch bar on a touch screen: one tap is one press.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SwitchArea, barLabel, startLabel } from '../src/components/SwitchArea';

function stubCoarsePointer(coarse: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: coarse && query.includes('pointer: coarse'),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('switch bar on a touch screen', () => {
  it('cancels the touch end, so the tap is not repeated as a click on the tile that appears under the finger', () => {
    render(<SwitchArea variant="start" onPress={() => {}} />);
    const area = screen.getByTestId('switch-area');
    fireEvent.pointerDown(area, { pointerType: 'touch' });
    const notPrevented = fireEvent.touchEnd(area);
    expect(notPrevented).toBe(false);
  });

  it("still lets the scanner's own click reach the chosen item after a tap", () => {
    const chosen = vi.fn();
    const item = document.createElement('button');
    item.addEventListener('click', chosen);
    document.body.appendChild(item);
    render(<SwitchArea variant="bar" onPress={() => item.click()} />);
    fireEvent.pointerDown(screen.getByTestId('switch-area'), { pointerType: 'touch' });
    expect(chosen).toHaveBeenCalledTimes(1);
    item.click();
    expect(chosen).toHaveBeenCalledTimes(2);
    item.remove();
  });

  it('says only "Tap here" when the screen is touch only', () => {
    expect(barLabel(' ', false, true)).toBe('Tap here');
    expect(barLabel('Enter', false, true)).toBe('Tap here');
    expect(barLabel(' ', false, false)).toBe('Tap here or press SPACE');
    expect(startLabel(' ', true)).toBe('Tap here to start');
    expect(startLabel(' ', false)).toBe('Press SPACE or tap here to start');
  });

  it('shows the touch wording in the bar on a coarse pointer', () => {
    stubCoarsePointer(true);
    render(<SwitchArea variant="bar" onPress={() => {}} />);
    expect(screen.getByTestId('switch-area').textContent).toBe('Tap here');
  });

  it('keeps the key wording on a fine pointer', () => {
    stubCoarsePointer(false);
    render(<SwitchArea variant="bar" onPress={() => {}} />);
    expect(screen.getByTestId('switch-area').textContent).toBe('Tap here or press SPACE');
  });
});
