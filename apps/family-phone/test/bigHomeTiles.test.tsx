/**
 * Home actions are big tiles with a large picture above the words,
 * so older people and people with a tremor can see them from across the room.
 */
import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { declared, goHome, rules, useAppEnv } from './retest2Setup';
import { px } from './cssRules';

useAppEnv();

const ACTIONS = [
  ['Video call family', '📹'],
  ['Calm music', '🎵'],
  ['Emergency contact', '🆘'],
] as const;

const tileRule = (sel: string, media?: string) =>
  rules.find((r) => r.selectors.includes(sel) && (media ? r.media.some((m) => m.includes(media)) : r.media.length === 0));

describe('Big Home tiles', () => {
  it('each main action shows a hidden-from-readers picture and keeps its label as the name', () => {
    goHome();
    for (const [label, icon] of ACTIONS) {
      const button = screen.getByRole('button', { name: label });
      const pic = button.querySelector('.scan-item-icon');
      expect(pic?.textContent).toBe(icon);
      expect(pic?.getAttribute('aria-hidden')).toBe('true');
      expect(button.getAttribute('aria-label')).toBe(label);
    }
  });

  it('the main actions sit in the tile group; Settings stays a normal button without a picture', () => {
    goHome();
    const group = document.querySelector('[data-scan-group="actions"]')!;
    expect(group.classList.contains('scan-group-tiles')).toBe(true);
    const settings = screen.getByRole('button', { name: 'Settings' });
    expect(settings.querySelector('.scan-item-icon')).toBeNull();
    expect(settings.closest('.scan-group-tiles')).toBeNull();
  });

  it('wide screens: three columns of tiles at least 200px tall with 40px+ text', () => {
    const group = tileRule('.scan-group-tiles');
    expect(declared(group!.body, 'display')).toBe('grid');
    expect(declared(group!.body, 'grid-template-columns')).toBe('repeat(3, minmax(0, 1fr))');
    const tile = tileRule('.scan-group-tiles .scan-item');
    expect(px(declared(tile!.body, 'min-height'))).toBeGreaterThanOrEqual(200);
    expect(px(declared(tile!.body, 'font-size'))).toBeGreaterThanOrEqual(40);
    const icon = tileRule('.scan-item-icon');
    expect(px(declared(icon!.body, 'font-size'))).toBeGreaterThanOrEqual(64);
  });

  it('tablets: tile words never break inside a word', () => {
    const tile = tileRule('.scan-group-tiles .scan-item', 'max-width: 900px');
    expect(declared(tile!.body, 'overflow-wrap')).toBe('normal');
    expect(px(declared(tile!.body, 'font-size'))).toBeGreaterThanOrEqual(32);
  });

  it('phones: tiles stack in one column, picture beside the words, still 80px+ and 14px+ text', () => {
    const group = tileRule('.scan-group-tiles', 'max-width: 480px');
    expect(declared(group!.body, 'grid-template-columns')).toBe('1fr');
    const tile = tileRule('.scan-group-tiles .scan-item', 'max-width: 480px');
    expect(px(declared(tile!.body, 'min-height'))).toBeGreaterThanOrEqual(80);
    expect(px(declared(tile!.body, 'font-size'))).toBeGreaterThanOrEqual(14);
    expect(declared(tile!.body, 'flex-direction')).toBe('row');
  });
});
