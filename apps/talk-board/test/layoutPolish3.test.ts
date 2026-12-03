/**
 * Fixes from the third judge retest: nothing moves when a group opens, and the
 * highlight ring never covers the next tile.
 */
import { describe, expect, it } from 'vitest';
import { declared, parseRules, px, readCss } from './cssRules';

const rules = parseRules(readCss('../src/theme.css'));
const rule = (selector: string, media = '') =>
  rules.find(
    (r) =>
      r.selectors.includes(selector) &&
      (media === '' ? r.media.length === 0 : r.media.some((m) => m.includes(media))),
  );

/** How far the ring reaches past the tile edge: half the grow plus the scaled outline. */
const ringReach = (tileWidth: number, scale: number) => (tileWidth * (scale - 1)) / 2 + (2 + 6) * scale;

describe('the Back and Pause row never widens the Actions on wide screens', () => {
  it('the row inside the actions takes the column width without asking for more', () => {
    const r = rule('.home-top [data-scan-steps]', 'min-width: 1001px');
    expect(r).toBeDefined();
    expect(declared(r!.body, 'contain')).toBe('inline-size');
  });

  it('the row adds no gap beside the tiles, so the Actions keep their width', () => {
    expect(declared(rule('.home-top .scan-group', 'min-width: 1001px')!.body, 'column-gap')).toBe('0');
    expect(declared(rule('.home-top .scan-items', 'min-width: 1001px')!.body, 'display')).toBe('flex');
  });

  it('the top block always has room for two tile rows, so the phrases never move down', () => {
    expect(declared(rule('.home-top', 'min-width: 1001px')!.body, 'min-height')).toMatch(
      /calc\(2 \* var\(--item-min-size\)/,
    );
  });
});

describe('the highlight ring stays clear of the next tile', () => {
  const groupGap = px(declared(rule('.scan-group')!.body, 'gap'));
  const tileGap = px(declared(rule('.phrase-grid .scan-items')!.body, 'gap'));

  it('groups and phrase tiles leave at least 12px between tiles', () => {
    expect(groupGap).toBeGreaterThanOrEqual(12);
    expect(tileGap).toBeGreaterThanOrEqual(12);
  });

  it('desktop tiles stay inside the gap: actions (about 120px) at 1.04, phrase tiles (about 190px) grow less', () => {
    const phrase = rule('.phrase-grid .scan-item:focus', 'min-width: 1001px');
    expect(phrase!.media.join(' ')).toContain('prefers-reduced-motion: no-preference');
    const scale = Number(/scale\(([\d.]+)\)/.exec(declared(phrase!.body, 'transform') ?? '')?.[1]);
    expect(ringReach(120, 1.04)).toBeLessThan(groupGap);
    expect(ringReach(190, scale)).toBeLessThan(tileGap);
  });

  it('wide tiles on phones, tablets and the settings screen grow less', () => {
    const phone = rule('.scan-item:focus', 'max-width: 1000px');
    const settings = rule(".shell[data-screen='settings'] .scan-item:focus", 'no-preference');
    const scaleOf = (body: string) => Number(/scale\(([\d.]+)\)/.exec(declared(body, 'transform') ?? '')?.[1]);
    expect(phone && settings).toBeTruthy();
    expect(phone!.media.join(' ')).toContain('prefers-reduced-motion: no-preference');
    expect(settings!.media.join(' ')).toContain('prefers-reduced-motion: no-preference');
    // Phone tiles are about 340px wide; settings tiles up to about 700px beside a neighbour.
    expect(ringReach(340, scaleOf(phone!.body))).toBeLessThan(groupGap);
    expect(ringReach(340, scaleOf(phone!.body))).toBeLessThan(tileGap);
    expect(ringReach(700, scaleOf(settings!.body))).toBeLessThan(groupGap);
  });
});
