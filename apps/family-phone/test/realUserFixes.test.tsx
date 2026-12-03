/**
 * Fixes found by a real-user pass on desktop (1440x900) and phone (390x844 touch).
 */
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { ScanEngine } from '@nevertrapped/scan-core';
import { FAMILY_PHONE_HOW_IT_WORKS_LINE } from '@nevertrapped/ui-theme';
import { App, NEW_TAB_TEXT, NO_CALL_LINK_TEXT } from '../src/App';
import { barLabel, startLabel } from '../src/components/SwitchArea';
import { DEFAULT_SETTINGS, saveSettings } from '../src/settings/settingsStore';
import { declared, parseRules, readCss } from './cssRules';

const rules = parseRules(readCss('../src/styles.css'));
const find = (sel: string) => rules.find((r) => r.selectors.includes(sel) && r.media.length === 0);

let engine: ScanEngine;
let restoreRect: () => void;
let openSpy: MockInstance<typeof window.open>;

beforeEach(() => {
  localStorage.clear();
  const original = HTMLElement.prototype.getBoundingClientRect;
  HTMLElement.prototype.getBoundingClientRect = () =>
    ({ x: 0, y: 0, top: 0, left: 0, right: 100, bottom: 40, width: 100, height: 40, toJSON: () => ({}) }) as DOMRect;
  restoreRect = () => {
    HTMLElement.prototype.getBoundingClientRect = original;
  };
  openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);
  engine = new ScanEngine({ scanSpeedMs: 1000, switchKey: ' ', budget: 12, debounceMs: 0 });
  engine.start();
});

afterEach(() => {
  cleanup();
  engine.destroy();
  restoreRect();
  openSpy.mockRestore();
  localStorage.clear();
});

function goHome() {
  render(<App engine={engine} />);
  act(() => engine.press());
}

/** From Home: enter the actions group and select Video call family. */
function openCallDialog() {
  goHome();
  act(() => engine.press());
  expect(engine.getFocusId()).toBe('actions/call');
  act(() => engine.press());
  expect(engine.isDialogOpen()).toBe(true);
}

describe('Call dialog sits over the page', () => {
  it('is a full-screen fixed layer above the content with its own scroll', () => {
    const dialog = find('.dialog')!;
    expect(declared(dialog.body, 'position')).toBe('fixed');
    expect(declared(dialog.body, 'inset')).toBe('0');
    const barZ = Number(declared(find('.switch-area')!.body, 'z-index'));
    expect(Number(declared(dialog.body, 'z-index'))).toBeGreaterThan(barZ);
    expect(declared(dialog.body, 'overflow-y')).toBe('auto');
  });

  it('with no link: the message plus a visible Go back, which is the first item after one press', () => {
    openCallDialog();
    expect(screen.getByRole('dialog').textContent).toContain(NO_CALL_LINK_TEXT);
    const goBack = screen.getByRole('button', { name: 'Go back' });
    expect(goBack.getAttribute('data-scan-id')).toBe('main/go-back');
    act(() => engine.press()); // enter the dialog's group
    expect(engine.getFocusId()).toBe('main/go-back');
    expect(engine.getState()).toBe('ScanningItems');
    act(() => engine.press()); // select Go back
    expect(engine.isDialogOpen()).toBe(false);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(engine.getFocusId()).toBe('actions/call');
  });

  it('with a link: Call now and a visible Back; Back closes the dialog', () => {
    saveSettings({ ...DEFAULT_SETTINGS, contactName: 'Asha', callLink: 'https://meet.example.com/x' });
    openCallDialog();
    expect(screen.getByRole('button', { name: 'Call now' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Back' }).getAttribute('data-scan-id')).toBe('main/back');
    act(() => engine.press());
    expect(engine.getFocusId()).toBe('main/call-now');
    act(() => engine.advance());
    expect(engine.getFocusId()).toBe('main/back');
    act(() => engine.press());
    expect(engine.isDialogOpen()).toBe(false);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(engine.getFocusId()).toBe('actions/call');
    expect(openSpy).not.toHaveBeenCalled();
  });
});

describe('Nothing hides under the switch bar', () => {
  it('scrolling keeps a highlighted item fully above the bar', () => {
    expect(declared(find('html')!.body, 'scroll-padding-bottom')).toBe('var(--switch-area-height)');
    expect(declared(find('.dialog')!.body, 'scroll-padding-bottom')).toBe('var(--switch-area-height)');
    const margin = rules.find((r) => r.selectors.includes('.scan-item') && r.selectors.includes('.scan-group'));
    expect(margin && declared(margin.body, 'scroll-margin-bottom')).toBe('24px');
  });
});

describe('Wording', () => {
  it('says that each choice takes two presses', () => {
    expect(FAMILY_PHONE_HOW_IT_WORKS_LINE).toBe(
      'A highlight moves by itself. Press when it is on a group to open it, then press again on what you want.',
    );
  });

  it('on a touch screen the bar just says Tap here', () => {
    expect(barLabel(' ', false, true)).toBe('Tap here');
    expect(barLabel(' ', false, false)).toBe('Press SPACE or tap here');
    expect(startLabel(' ', true)).toBe('Tap here to start');
    expect(startLabel(' ', false)).toBe('Press SPACE or tap here to start');
  });

  it('the bar reads the coarse pointer from the device', () => {
    const original = window.matchMedia;
    window.matchMedia = ((q: string) => ({ matches: q === '(pointer: coarse)', media: q })) as typeof window.matchMedia;
    try {
      goHome();
      expect(screen.getByTestId('switch-area').textContent).toBe('Tap here');
    } finally {
      window.matchMedia = original;
    }
  });
});

describe('Calling screen', () => {
  it('says the call opens in a new tab and keeps Home', () => {
    saveSettings({ ...DEFAULT_SETTINGS, contactName: 'Asha', callLink: 'https://meet.example.com/x' });
    openCallDialog();
    act(() => engine.press());
    act(() => engine.press()); // Call now
    expect(screen.getByText('Opening video call with Asha...')).toBeTruthy();
    expect(NEW_TAB_TEXT).toBe('The call opens in a new tab. A helper can close it.');
    expect(screen.getByText(NEW_TAB_TEXT)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Home' })).toBeTruthy();
  });

  it('music and calling buttons are big and line up with the heading on the left', () => {
    const big = find('.scan-group-big .scan-item')!;
    expect(declared(big.body, 'min-height')).toBe('calc(2 * var(--item-min-size))');
    expect(declared(find('.scan-group-big')!.body, 'justify-content')).toBe('flex-start');
  });
});

describe('Emergency contact', () => {
  it('labels the number button with the saved name and keeps the number on one line', () => {
    saveSettings({ ...DEFAULT_SETTINGS, contactName: 'Riya', phoneNumber: '+91 98765 43210' });
    goHome();
    act(() => screen.getByText('Emergency contact').click());
    const link = document.querySelector<HTMLAnchorElement>('a[href^="tel:"]')!;
    expect(link.textContent).toBe('Call Riya: +91 98765 43210');
    expect(link.querySelector('.emergency-number')?.textContent).toBe('+91 98765 43210');
    expect(declared(find('.emergency-number')!.body, 'white-space')).toBe('nowrap');
  });
});

describe('Settings', () => {
  it('after Save, brings the Saved note into view', () => {
    const calls: Element[] = [];
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (this: Element) {
      calls.push(this);
    };
    try {
      goHome();
      act(() => screen.getByText('Settings').click());
      act(() => screen.getByRole('button', { name: 'Save' }).click());
      const note = screen.getByTestId('saved-note');
      expect(calls).toContain(note);
    } finally {
      Element.prototype.scrollIntoView = original;
    }
  });


  it('shows the scan speed once', () => {
    goHome();
    act(() => screen.getByText('Settings').click());
    const main = document.querySelector('main')!;
    expect(main.textContent!.match(/Scan speed/g)).toHaveLength(1);
    expect(screen.getByText('Scan speed: 1.0 seconds').className).toBe('scan-group-label');
  });
});
