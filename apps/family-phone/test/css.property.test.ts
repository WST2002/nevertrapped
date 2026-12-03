import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import { applicable, cascade, declared, parseRules, px, readCss } from './cssRules';

const css = readCss('../src/styles.css');
const rules = parseRules(css);
const find = (sel: string) => rules.find((r) => r.selectors.includes(sel) && r.media.length === 0)!;
const tile = find('.scan-item');
const HIGHLIGHT = ['.scan-item:focus', '.scan-item:focus-visible', '.scan-item[data-scan-highlight]'];

describe('family-phone shipped CSS', () => {
  // Feature: ui-polish-pass, Property 1: Tiles meet the minimum size, radius, border and padding
  // **Validates: Requirements 2.1, 2.2, 2.3**
  it('tiles are at least 72px tall with 16px radius, 2px border and 16px padding', () => {
    expect(px(declared(find(':root').body, '--item-min-size'))).toBeGreaterThanOrEqual(72);
    expect(declared(tile.body, 'min-height')).toBe('var(--item-min-size)');
    expect(px(declared(tile.body, 'border')?.split(' ')[0])).toBe(2);
    expect(declared(tile.body, 'border-radius')).toBe('var(--tile-radius)');
    expect(px(declared(find(':root').body, '--tile-radius'))).toBe(16);
    const [vertical, horizontal] = declared(tile.body, 'padding')!.split(/\s+/).map(px);
    expect(vertical).toBeGreaterThanOrEqual(16);
    expect(horizontal ?? vertical).toBeGreaterThanOrEqual(16);
    // The narrow-phone rule keeps the same minimum padding.
    const narrow = rules.find((r) => r.selectors.includes('.scan-item') && r.media.length > 0)!;
    expect(px(declared(narrow.body, 'padding'))).toBeGreaterThanOrEqual(16);
  });

  // Feature: ui-polish-pass, Property 4: Scale emphasis follows the reduced-motion preference
  // **Validates: Requirements 3.4, 3.5**
  it('highlighted item scales by 1.04 unless reduced motion is on', () => {
    fc.assert(
      fc.property(fc.boolean(), fc.constantFrom(...HIGHLIGHT), (reducedMotion, selector) => {
        const t = cascade(applicable(rules, { reducedMotion }), [selector], 'transform');
        if (reducedMotion) expect(t).toBe('none');
        else expect(t).toBe('scale(1.04)');
      }),
    );
  });

  // Feature: ui-polish-pass, Property 9: Content never sits under the switch bar
  // **Validates: Requirements 6.6, 7.5**
  it('every screen leaves bottom room at least as tall as the switch bar', () => {
    const bar = find('.switch-area');
    expect(declared(bar.body, 'position')).toBe('fixed');
    const barVh = Number(/(\d+(?:\.\d+)?)vh/.exec(declared(bar.body, 'min-height')!)![1]);
    const itemMin = px(declared(find(':root').body, '--item-min-size'));
    const bottomPadding = (sel: string) => {
      const m = /calc\(\s*(\d+(?:\.\d+)?)vh\s*\+\s*(\d+)px\s*\)\s*$/.exec(declared(find(sel).body, 'padding')!);
      return { vh: Number(m![1]), fixed: Number(m![2]) };
    };
    const startBar = rules.find((r) => r.selectors.includes('.switch-area.switch-area-start'))!;
    expect(declared(startBar.body, 'min-height')).toContain('calc(3 * var(--item-min-size))');
    const startPad = rules.find((r) => r.selectors.includes(".shell[data-screen='start'] .screen"));
    fc.assert(
      fc.property(fc.integer({ min: 480, max: 1400 }), (viewportHeight) => {
        for (const sel of ['.screen', '.dialog']) {
          const p = bottomPadding(sel);
          expect((p.vh / 100) * viewportHeight + p.fixed).toBeGreaterThanOrEqual((barVh / 100) * viewportHeight);
        }
        // The taller start-screen bar needs its own matching padding.
        const startBarHeight = Math.max((barVh / 100) * viewportHeight, 3 * itemMin);
        const p = bottomPadding('.screen');
        // The start padding uses the same max() as the bar, plus a fixed margin.
        const m = startPad && /^calc\(max\(var\(--switch-area-height\), 3 \* var\(--item-min-size\)\) \+ (\d+)px\)$/.exec(declared(startPad.body, 'padding-bottom')!);
        const startPadding = m ? startBarHeight + Number(m[1]) : (p.vh / 100) * viewportHeight + p.fixed;
        expect(startPadding).toBeGreaterThanOrEqual(startBarHeight);
      }),
    );
  });

  it('uses the system font stack, a 32px base, line height 1.3 and no remote URLs', () => {
    const html = find('html');
    expect(declared(html.body, 'font-family')).toMatch(/^system-ui/);
    expect(declared(html.body, 'line-height')).toBe('1.3');
    expect(px(declared(html.body, 'font-size'))).toBe(32);
    expect(declared(find(':root').body, '--base-size')).toBe('32px');
    expect(css).not.toMatch(/https?:\/\//);
    expect(css).not.toMatch(/@font-face/);
    expect(css.match(/@import\s+[^;]+;/g)).toEqual(['@import "@nevertrapped/ui-theme/tokens.css";']);
  });
});
