/**
 * A tap on the switch bar on a touch screen: one tap is one press.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SwitchArea } from '../src/components/SwitchArea';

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

});
