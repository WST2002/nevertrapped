/**
 * Second real-user and judge retest.
 */
import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { callLinkToOpen } from '../src/App';
import { DEFAULT_SETTINGS, saveSettings } from '../src/settings/settingsStore';
import { env, goHome, open, useAppEnv } from './retest2Setup';

useAppEnv();

describe('Video call opens straight into the call', () => {
  it('Jitsi links skip the pre-join page and carry a display name', () => {
    expect(callLinkToOpen('https://meet.jit.si/family-room', 'Family Phone')).toBe(
      'https://meet.jit.si/family-room#config.prejoinConfig.enabled=false&userInfo.displayName=%22Family%20Phone%22',
    );
    expect(callLinkToOpen('https://meet.jit.si/room#config.startWithAudioMuted=true', 'A "B"')).toBe(
      'https://meet.jit.si/room#config.startWithAudioMuted=true&config.prejoinConfig.enabled=false&userInfo.displayName=%22A%20%5C%22B%5C%22%22',
    );
  });

  it('other links are opened unchanged', () => {
    for (const link of ['https://meet.example.com/x', 'https://zoom.us/j/1', 'https://meet.jit.si.evil.com/a', 'not a link']) {
      expect(callLinkToOpen(link, 'Family Phone')).toBe(link);
    }
  });

  it('the screen says the call is opening, not that it is calling', () => {
    saveSettings({ ...DEFAULT_SETTINGS, contactName: 'Riya', callLink: 'https://meet.jit.si/family-room' });
    goHome();
    open('Video call family');
    open('Call now');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Opening video call with Riya...');
    expect(screen.queryByText(/Calling/)).toBeNull();
    expect(env.openSpy).toHaveBeenCalledWith(callLinkToOpen('https://meet.jit.si/family-room', 'Family Phone'), '_blank', 'noopener');
  });

  it('Settings explains which link works, using the saved name', () => {
    saveSettings({ ...DEFAULT_SETTINGS, contactName: 'Riya' });
    goHome();
    open('Settings');
    const hint = screen.getByText('Use a link that joins straight away. Riya opens the same link first and signs in, so the call can start.');
    const input = document.querySelector<HTMLInputElement>('input[name=callLink]')!;
    expect(input.getAttribute('aria-describedby')).toBe(hint.id);
  });
});

