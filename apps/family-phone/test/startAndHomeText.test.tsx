import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { ScanEngine } from '@nevertrapped/scan-core';
import { FAMILY_PHONE_HOW_IT_WORKS_LINE } from '@nevertrapped/ui-theme';
import { App, START_NOTE_TEXT, START_WHO_FOR_TEXT } from '../src/App';

const BANNED = /scan group|ScanItem|ScanRoot|invariant|autopsy|journey|\bAI\b|robot|medical|certified|clinical|therapy/i;

let engine: ScanEngine;
let restoreRect: () => void;

beforeEach(() => {
  localStorage.clear();
  const original = HTMLElement.prototype.getBoundingClientRect;
  HTMLElement.prototype.getBoundingClientRect = () =>
    ({ x: 0, y: 0, top: 0, left: 0, right: 100, bottom: 40, width: 100, height: 40, toJSON: () => ({}) }) as DOMRect;
  restoreRect = () => {
    HTMLElement.prototype.getBoundingClientRect = original;
  };
  engine = new ScanEngine({ scanSpeedMs: 1000, switchKey: ' ', budget: 12 });
  engine.start();
});

afterEach(() => {
  cleanup();
  engine.destroy();
  restoreRect();
});

describe('Start screen and Home wording', () => {
  it('Start shows the name, one who-it-is-for line and the prototype note', () => {
    const { container } = render(<App engine={engine} />);
    expect(screen.getByRole('heading', { name: 'Family Phone' })).toBeTruthy();
    expect(screen.getByText(START_WHO_FOR_TEXT)).toBeTruthy();
    expect(START_WHO_FOR_TEXT).toBe('For older people and anyone who finds small buttons hard.');
    expect(screen.getByText('Communication aid prototype')).toBe(screen.getByText(START_NOTE_TEXT));
    expect(container.textContent ?? '').not.toMatch(BANNED);
  });

  it('Home shows the Family Phone how-it-works line', () => {
    const { container } = render(<App engine={engine} />);
    act(() => engine.press());
    expect(FAMILY_PHONE_HOW_IT_WORKS_LINE).toBe(
      'A highlight moves by itself. Press when it is on a group to open it, then press again on what you want.',
    );
    expect(screen.getByText(FAMILY_PHONE_HOW_IT_WORKS_LINE)).toBeTruthy();
    expect(container.textContent ?? '').not.toMatch(BANNED);
  });
});
