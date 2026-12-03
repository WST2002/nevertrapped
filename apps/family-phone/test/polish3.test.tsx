/**
 * Third judge retest: honest call-link hint, the bar keeps the highlight on
 * touch, and one size and one alignment for single buttons on every screen.
 */
import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, screen } from '@testing-library/react';
import { callLinkHint } from '../src/screens/SettingsScreen';
import { DEFAULT_SETTINGS, saveSettings } from '../src/settings/settingsStore';
import { declared, env, find, goHome, open, rules, useAppEnv } from './retest2Setup';
import { px } from './cssRules';

useAppEnv();

describe('Call link hint', () => {
  it('says the other person opens the link first and signs in', () => {
    expect(callLinkHint('Riya')).toBe(
      'Use a link that joins straight away. Riya opens the same link first and signs in, so the call can start.',
    );
    expect(callLinkHint('  ')).toBe(
      'Use a link that joins straight away. The other person opens the same link first and signs in, so the call can start.',
    );
  });
});

describe('Tapping the bar keeps the highlight', () => {
  it('mouse down and pointer down on the bar do not move focus', () => {
    goHome();
    const bar = screen.getByTestId('switch-area');
    expect(fireEvent.mouseDown(bar)).toBe(false);
    expect(fireEvent.pointerDown(bar)).toBe(false);
  });

  it('a focused button stays focused when the bar is pressed down', () => {
    goHome();
    const settings = screen.getByRole('button', { name: 'Settings' });
    settings.focus();
    fireEvent.pointerDown(screen.getByTestId('switch-area'));
    fireEvent.mouseDown(screen.getByTestId('switch-area'));
    expect(document.activeElement).toBe(settings);
  });

  it('a tap still presses once', () => {
    goHome();
    const spy = vi.spyOn(env.engine, 'press');
    const bar = screen.getByTestId('switch-area');
    act(() => {
      fireEvent.pointerDown(bar);
      fireEvent.mouseDown(bar);
      fireEvent.click(bar);
    });
    expect(spy).toHaveBeenCalledTimes(1);
  });
});

describe('Single buttons are big and every screen lines up the same way', () => {
  it('every button is at least 88px tall and 280px wide on wide screens', () => {
    const item = find('.scan-item')!;
    expect(declared(item.body, 'min-height')).toBe('var(--item-min-size)');
    expect(px(declared(find(':root')!.body, '--item-min-size'))).toBeGreaterThanOrEqual(88);
    expect(px(declared(item.body, 'min-width'))).toBeGreaterThanOrEqual(280);
  });

  it('Home tiles drop the button minimum width so three tiles fit a tablet grid', () => {
    const tile = rules.find((r) => r.selectors.includes('.scan-group-tiles .scan-item') && r.media.length === 0)!;
    expect(declared(tile.body, 'min-width')).toBe('0');
  });

  it('a group with one button uses big bold 40px text', () => {
    const single = find('.scan-group-single .scan-item')!;
    expect(px(declared(single.body, 'font-size'))).toBeGreaterThanOrEqual(40);
    expect(declared(find('.scan-item')!.body, 'font-weight')).toBe('bold');
  });

  it('Settings on Home and Home on Settings are single big buttons', () => {
    goHome();
    expect(screen.getByRole('button', { name: 'Settings' }).closest('.scan-group-single')).toBeTruthy();
    open('Settings');
    expect(screen.getByRole('button', { name: 'Home' }).closest('.scan-group-single')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Save' }).closest('.scan-group-single')).toBeTruthy();
  });

  it('the call dialog uses the same big buttons as the music screen', () => {
    saveSettings({ ...DEFAULT_SETTINGS, callLink: 'https://example.com/call' });
    goHome();
    open('Video call family');
    expect(screen.getByRole('button', { name: 'Call now' }).closest('.scan-group-big')).toBeTruthy();
  });

  it('the dialog without a link shows Go back as a big button', () => {
    goHome();
    open('Video call family');
    expect(screen.getByRole('button', { name: 'Go back' }).closest('.scan-group-big')).toBeTruthy();
  });

  it('no screen centres its heading or text: all screens are left-aligned', () => {
    const centred = rules.filter((r) => declared(r.body, 'text-align') === 'center');
    for (const r of centred) {
      for (const sel of r.selectors) {
        expect(sel).not.toMatch(/\.screen$|h1$|\.dialog(-content)?$|\.dialog-text$/);
      }
    }
  });
});
