import { cleanup, fireEvent, render, screen } from '@testing-library/react';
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
    expect(area).toHaveTextContent('Tap here');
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
    expect(screen.getByTestId('switch-area')).toHaveTextContent('Press SPACE to start');
  });
});
