import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import { applicable, cascade, declared, parseRules, px, readCss } from './cssRules';

const css = readCss('../src/theme.css');
const rules = parseRules(css);
const tile = rules.find((r) => r.selectors.includes('.scan-item'))!;

describe('talk-board shipped CSS', () => {
  // Feature: ui-polish-pass, Property 1: Tiles meet the minimum size, radius, border and padding
  // **Validates: Requirements 2.1, 2.2, 2.3**
  it('tiles are at least 72px tall with 16px radius, 2px border and 16px padding', () => {
    const root = rules.find((r) => r.selectors.includes(':root'))!;
    expect(px(declared(root.body, '--item-min-size'))).toBeGreaterThanOrEqual(72);
    expect(declared(tile.body, 'min-height')).toBe('var(--item-min-size)');
    expect(px(declared(tile.body, 'border')?.split(' ')[0])).toBe(2);
    expect(px(declared(tile.body, 'border-radius'))).toBe(16);
    const [vertical, horizontal] = declared(tile.body, 'padding')!.split(/\s+/).map(px);
    expect(vertical).toBeGreaterThanOrEqual(16);
    expect(horizontal ?? vertical).toBeGreaterThanOrEqual(16);
  });

  // Feature: ui-polish-pass, Property 4: Scale emphasis follows the reduced-motion preference
  // **Validates: Requirements 3.4, 3.5**
  it('highlighted item scales by 1.04 unless reduced motion is on', () => {
    fc.assert(
      fc.property(fc.boolean(), (reducedMotion) => {
        const t = cascade(applicable(rules, { reducedMotion }), ['.scan-item:focus', '.scan-item:focus-visible'], 'transform');
        if (reducedMotion) expect(t).toBe('none');
        else expect(t).toBe('scale(1.04)');
      }),
    );
  });

  // Feature: ui-polish-pass, Property 6: Column count is a non-decreasing function of viewport width
  // **Validates: Requirements 5.4**
  it('the number of tiles per row never shrinks as the viewport widens', () => {
    const group = rules.find((r) => r.selectors.includes('.scan-group'))!;
    expect(declared(group.body, 'flex-wrap')).toBe('wrap');
    const basis = px(declared(tile.body, 'flex')!.split(/\s+/)[2]);
    const gap = px(declared(group.body, 'gap'));
    const groupPad = px(declared(group.body, 'padding'));
    const contentPad = px(declared(rules.find((r) => r.selectors.includes('.content'))!.body, 'padding'));
    const columns = (width: number) =>
      Math.max(1, Math.floor((width - 2 * (groupPad + contentPad) + gap) / (basis + gap)));
    fc.assert(
      fc.property(fc.integer({ min: 320, max: 2560 }), fc.integer({ min: 0, max: 800 }), (w, extra) => {
        expect(columns(w + extra)).toBeGreaterThanOrEqual(columns(w));
      }),
    );
    expect(columns(1440)).toBeGreaterThan(columns(390));
  });

  // Feature: ui-polish-pass, Property 9: Content never sits under the switch bar
  // **Validates: Requirements 6.6**
  it('the switch bar is fixed and takes exactly the grid row below the scrolling content', () => {
    const shell = rules.find((r) => r.selectors.includes('.shell'))!;
    const bar = rules.find((r) => r.selectors.includes('.switch-area'))!;
    expect(declared(bar.body, 'position')).toBe('fixed');
    expect(declared(bar.body, 'bottom')).toBe('0');
    expect(declared(bar.body, 'min-height')).toBe('var(--switch-area-height)');
    expect(declared(shell.body, 'grid-template-rows')).toBe('minmax(0, 1fr) var(--switch-area-height)');
    expect(declared(rules.find((r) => r.selectors.includes('.content'))!.body, 'overflow-y')).toBe('auto');
  });

  it('uses the system font stack, a 28px base, line height 1.3 and no remote URLs', () => {
    const html = rules.find((r) => r.selectors.includes('html'))!;
    expect(declared(html.body, 'font-family')).toMatch(/^system-ui/);
    expect(declared(html.body, 'line-height')).toBe('1.3');
    const root = rules.find((r) => r.selectors.includes(':root'))!;
    expect(declared(root.body, '--base-size')).toBe('28px');
    expect(css).not.toMatch(/https?:\/\//);
    expect(css).not.toMatch(/@font-face/);
    expect(css.match(/@import\s+[^;]+;/g)).toEqual(["@import '@nevertrapped/ui-theme/tokens.css';"]);
  });
});
