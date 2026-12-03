/**
 * Second real-user and judge retest.
 */
import { describe, expect, it } from 'vitest';
import { barLabel, startLabel } from '../src/components/SwitchArea';
import { declared, find, goHome, open, rules, useAppEnv } from './retest2Setup';

useAppEnv();

describe('Same layout and bar wording everywhere', () => {
  it('every screen and the dialog use one centred column', () => {
    expect(declared(find('.screen')!.body, 'max-width')).toBe('min(100%, 960px)');
    expect(declared(find('.screen')!.body, 'margin')).toBe('0 auto');
    expect(declared(find('.dialog-content')!.body, 'max-width')).toBe('928px');
    expect(declared(find('.dialog-content')!.body, 'margin')).toBe('0 auto');
    goHome();
    open('Video call family');
    expect(document.querySelector('.dialog > .dialog-content > .dialog-text')).toBeTruthy();
  });

  it('keyboard bar says Press SPACE or tap here; touch says Tap here', () => {
    expect(barLabel(' ', false, false)).toBe('Press SPACE or tap here');
    expect(barLabel('Enter', false, false)).toBe('Press ENTER or tap here');
    expect(barLabel(' ', false, true)).toBe('Tap here');
    expect(startLabel(' ', false)).toBe('Press SPACE or tap here to start');
    expect(startLabel(' ', true)).toBe('Tap here to start');
  });

  it('short phone screens fit all four Home buttons above the bar', () => {
    const short = rules.find((r) => r.selectors.includes('.how-it-works') && r.media.some((m) => m.includes('max-height')));
    expect(short && declared(short.body, 'font-size')).toBe('24px');
  });
});
