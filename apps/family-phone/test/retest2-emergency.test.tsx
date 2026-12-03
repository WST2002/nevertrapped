/**
 * Second real-user and judge retest.
 */
import { describe, expect, it } from 'vitest';
import { act, screen } from '@testing-library/react';
import { phoneOpeningText } from '../src/App';
import { DEFAULT_SETTINGS, saveSettings } from '../src/settings/settingsStore';
import { declared, find, goHome, open, rules, useAppEnv } from './retest2Setup';

useAppEnv();

describe('Emergency call gives feedback', () => {
  it('selecting the number says the phone app is opening', () => {
    saveSettings({ ...DEFAULT_SETTINGS, contactName: 'Riya', phoneNumber: '+91 98765 43210' });
    goHome();
    open('Emergency contact');
    expect(screen.queryByText(phoneOpeningText('Riya', '+91 98765 43210'))).toBeNull();
    const link = document.querySelector<HTMLAnchorElement>('a[href^="tel:"]')!;
    link.addEventListener('click', (e) => e.preventDefault()); // jsdom cannot follow tel: links
    act(() => link.click());
    expect(phoneOpeningText('Riya', '+91 98765 43210')).toBe('Opening your phone app to call Riya...');
    expect(phoneOpeningText('', '+91 98765 43210')).toBe('Opening your phone app to call +91 98765 43210...');
    expect(screen.getByTestId('phone-opening').textContent).toBe('Opening your phone app to call Riya...');
    expect(screen.getByTestId('phone-opening').getAttribute('aria-live')).toBe('polite');
  });

  it('the number is not underlined and both items share one size', () => {
    expect(declared(find('.scan-item')!.body, 'text-decoration')).toBe('none');
    const sizeRule = (narrow: boolean) =>
      rules.find(
        (r) => r.selectors.includes(".shell[data-screen='emergency'] .scan-item") && (r.media.length > 0) === narrow,
      );
    expect(declared(sizeRule(false)!.body, 'font-size')).toBe('64px');
    expect(declared(sizeRule(true)!.body, 'font-size')).toBe('48px');
    // No other narrow rule gives the number a different size from Home.
    expect(rules.some((r) => r.media.length > 0 && r.selectors.includes('.emergency-call') && declared(r.body, 'font-size'))).toBe(false);
  });
});

