/**
 * Second real-user and judge retest.
 */
import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { declared, find, goHome, open, useAppEnv } from './retest2Setup';

useAppEnv();

describe('Settings layout and wording', () => {
  it('field labels line up with the group labels', () => {
    expect(declared(find('.settings-fields')!.body, 'padding')).toBe('0 8px');
  });

  it('the Settings pause button does not repeat the engine step name', () => {
    goHome();
    open('Settings');
    expect(screen.getByRole('button', { name: 'Pause scanning now' }).getAttribute('data-scan-id')).toBe('options/pause-scanning');
  });
});

