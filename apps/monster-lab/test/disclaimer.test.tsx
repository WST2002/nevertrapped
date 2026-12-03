import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ScreenShell } from '../src/components/ScreenShell';

afterEach(cleanup);

describe('The top line says who Monster Lab is for', () => {
  it('keeps the required sentence and adds that it is a developer demo, not a medical device', () => {
    render(
      <ScreenShell screen="home" onSwitchPress={() => {}}>
        <p>content</p>
      </ScreenShell>,
    );
    expect(screen.getByText('Monster Lab is a communication aid prototype demo.')).toBeInTheDocument();
    expect(screen.getByText('It is made for developers. It is not a medical device.')).toBeInTheDocument();
    const line = document.querySelector('.disclaimer')!.textContent;
    expect(line).toBe('Monster Lab is a communication aid prototype demo. It is made for developers. It is not a medical device.');
  });
});
