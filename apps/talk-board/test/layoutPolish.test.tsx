/**
 * Small layout fixes: the enlarged highlight and the group outline never cover
 * nearby text.
 */
import { describe, expect, it } from 'vitest';
import { parseRules, readCss, declared, px } from './cssRules';

const rules = parseRules(readCss('../src/theme.css'));

describe('small layout fixes', () => {
  it('leaves room between a group name and its first tile for the enlarged highlight', () => {
    // Narrow screens: the name has a row of its own.
    const narrow = rules.find((r) => r.selectors.includes('.phrase-grid .scan-group-label') && r.media.length === 0);
    expect(declared(narrow?.body ?? '', 'flex')).toBe('0 0 100%');
    // Wide screens: the name sits in a column, with room on its right.
    const wide = rules.find(
      (r) => r.selectors.includes('.phrase-grid .scan-group-label') && r.media.some((m) => m.includes('min-width: 1001px')),
    );
    expect(px(declared(wide?.body ?? '', 'margin-right'))).toBeGreaterThanOrEqual(16);
  });

  it('leaves room above the actions for the group outline', () => {
    const rule = rules.find((r) => r.selectors.includes('.home-header') && r.media.length === 0);
    expect(px(declared(rule?.body ?? '', 'margin-bottom'))).toBeGreaterThanOrEqual(12);
  });

  it('keeps the closing note close to the tiles, so a caption never pushes it under the switch bar', () => {
    const rule = rules.find((r) => r.selectors.includes('.footer-note') && r.media.length === 0);
    expect(declared(rule?.body ?? '', 'margin')).toBe('8px 0 0');
  });
});
