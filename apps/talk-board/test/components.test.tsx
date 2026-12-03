import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ScanEngine } from '@nevertrapped/scan-core';
import { FLASH_MS, SwitchArea, barLabel, switchKeyName } from '../src/components/SwitchArea';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Caption } from '../src/components/Caption';
import { ScanGroupView } from '../src/components/ScanGroupView';
import { ScreenShell } from '../src/components/ScreenShell';
import { SentenceBar } from '../src/components/SentenceBar';

afterEach(cleanup);

describe('shared components', () => {
  it('shows the placeholder in an empty sentence bar and the sentence otherwise', () => {
    const { rerender } = render(<SentenceBar sentence="" />);
    expect(screen.getByTestId('sentence')).toHaveTextContent('Your sentence will show here');
    rerender(<SentenceBar sentence="I am thirsty" />);
    expect(screen.getByTestId('sentence')).toHaveTextContent('I am thirsty');
  });

  it('renders the caption as plain text, not a dialog', () => {
    render(<Caption caption={{ text: 'Hello', soundNote: true }} />);
    expect(screen.getByTestId('caption')).toHaveTextContent('Hello Sound is not available on this device.');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('renders items with group/item ids and the label as the accessible name', () => {
    const onSelect = vi.fn();
    render(<ScanGroupView id="needs" items={[{ id: 'i-am-thirsty', label: 'I am thirsty', onSelect }]} />);
    const button = screen.getByRole('button', { name: 'I am thirsty' });
    expect(button).toHaveAttribute('data-scan-id', 'needs/i-am-thirsty');
    fireEvent.click(button);
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it('keeps the Switch_Area outside the scan items and presses once per pointerdown', () => {
    const onPress = vi.fn();
    render(
      <ScreenShell screen="home" onSwitchPress={onPress}>
        <ScanGroupView id="g" items={[]} />
      </ScreenShell>,
    );
    const area = screen.getByTestId('switch-area');
    expect(area.textContent).toBe('Tap here or press SPACE');
    expect(area).not.toHaveAttribute('data-scan-id');
    expect(area).not.toHaveAttribute('tabindex');
    expect(area.closest('main')).toBeNull();
    fireEvent.pointerDown(area);
    fireEvent.click(area);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('shows the start text on the Start screen', () => {
    render(
      <ScreenShell screen="start" onSwitchPress={() => {}}>
        <span />
      </ScreenShell>,
    );
    expect(screen.getByTestId('switch-area').textContent).toBe('Press SPACE or tap here to start');
  });

  it('names the Enter key on the start area and on the bar', () => {
    const engine = new ScanEngine({ scanSpeedMs: 1000, switchKey: 'Enter', budget: 12 });
    engine.start(); // starts Paused
    const { rerender } = render(
      <ScreenShell screen="start" onSwitchPress={() => {}} engine={engine}>
        <span />
      </ScreenShell>,
    );
    const area = screen.getByTestId('switch-area');
    expect(area.textContent).toBe('Press ENTER or tap here to start');
    expect(area).toHaveClass('switch-area-start');
    rerender(
      <ScreenShell screen="home" onSwitchPress={() => {}} engine={engine}>
        <span />
      </ScreenShell>,
    );
    expect(screen.getByTestId('switch-area').textContent).toBe('Scanning is paused. Press to start again.');
    expect(screen.getByTestId('switch-area')).not.toHaveClass('switch-area-start');
    expect(barLabel('Enter', false)).toBe('Tap here or press ENTER');
    expect(barLabel(' ', true)).toBe('Scanning is paused. Press to start again.');
    expect(switchKeyName('Enter')).toBe('ENTER');
    engine.destroy();
  });

  it('flashes when the switch key is pressed or the area is tapped, then clears', () => {
    vi.useFakeTimers();
    try {
      const engine = new ScanEngine({ scanSpeedMs: 1000, switchKey: 'Enter', budget: 12 });
      render(<SwitchArea variant="bar" onPress={() => {}} engine={engine} />);
      const area = screen.getByTestId('switch-area');
      act(() => {
        fireEvent.keyDown(document, { key: 'Enter' });
      });
      expect(area).toHaveClass('is-pressed');
      act(() => {
        vi.advanceTimersByTime(FLASH_MS);
      });
      expect(area).not.toHaveClass('is-pressed');
      act(() => {
        fireEvent.keyDown(document, { key: ' ' });
      });
      expect(area).not.toHaveClass('is-pressed');
      act(() => {
        fireEvent.pointerDown(area);
      });
      expect(area).toHaveClass('is-pressed');
      engine.destroy();
    } finally {
      vi.useRealTimers();
    }
  });
});
