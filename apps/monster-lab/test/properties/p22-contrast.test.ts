// Feature: monster-lab, Property 22: Theme colour pairs meet contrast minimums
// **Validates: Requirements 11.5**
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

const theme = readFileSync(resolve(__dirname, '../../src/theme.css'), 'utf8');
const cards = readFileSync(resolve(__dirname, '../../src/cards.css'), 'utf8');

const vars = new Map<string, string>();
for (const m of theme.matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)) vars.set(m[1], m[2]);

function colour(ref: string): string {
  if (ref.startsWith('#')) return ref;
  const v = vars.get(ref);
  if (!v) throw new Error(`Unknown colour variable --${ref}`);
  return v;
}

function channel(c: number): number {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}
function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
}
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

interface Pair {
  name: string;
  fg: string;
  bg: string;
  min: number;
}
const text = (name: string, fg: string, bg: string): Pair => ({ name, fg: colour(fg), bg: colour(bg), min: 4.5 });
const outline = (name: string, fg: string, bg: string): Pair => ({ name, fg: colour(fg), bg: colour(bg), min: 3 });

// Every colour pair used by the rules in theme.css and cards.css.
const CARD = '#1b1226';
const pairs: Pair[] = [
  // theme.css text
  text('body --text on --bg', 'text', 'bg'),
  text('.scan-item --text on --item-bg', 'text', 'item-bg'),
  text('.caption --text on --caption-bg', 'text', 'caption-bg'),
  text('.switch-area --switch-text on --switch-bg', 'switch-text', 'switch-bg'),
  text('.monster-card-description --muted on --item-bg', 'muted', 'item-bg'),
  text('.monster-card-chosen --chosen-text on --item-bg', 'chosen-text', 'item-bg'),
  text('.task-copy-panel --text on --panel-bg', 'text', 'panel-bg'),
  text('.ghost-cursor --ghost-text on --ghost', 'ghost-text', 'ghost'),
  // theme.css outlines and borders
  outline('.scan-item border --item-border on --bg', 'item-border', 'bg'),
  outline('.scan-item border --item-border on --item-bg', 'item-border', 'item-bg'),
  outline('.task-copy-panel border --item-border on --bg', 'item-border', 'bg'),
  outline('.task-copy-panel border --item-border on --panel-bg', 'item-border', 'panel-bg'),
  outline('chosen --outline on --bg', 'outline', 'bg'),
  outline('chosen --outline on --item-bg', 'outline', 'item-bg'),
  outline('ghost-cursor --ghost on --bg', 'ghost', 'bg'),
  outline('ghost-cursor --ghost on --item-bg', 'ghost', 'item-bg'),
  outline('ghost-cursor --ghost on --panel-bg', 'ghost', 'panel-bg'),
  // cards.css
  text('.result-card text on card', '#f2ecff', CARD),
  text('.report dt label on card', '#cfc4e6', CARD),
  text('trapped heading on card', '#ff9a8f', CARD),
  text('escaped heading on card', '#8ee6ab', CARD),
  outline('.result-card border on --bg', '#cfc4e6', 'bg'),
  outline('.result-card border on card', '#cfc4e6', CARD),
  outline('trapped border on --bg', '#ff9a8f', 'bg'),
  outline('trapped border on card', '#ff9a8f', CARD),
  outline('escaped border on --bg', '#8ee6ab', 'bg'),
  outline('escaped border on card', '#8ee6ab', CARD),
  outline('.report__row border on card', '#cfc4e6', CARD),
];

describe('Feature: monster-lab, Property 22: theme colour pairs meet contrast minimums', () => {
  it('parses the expected variables and card colours from the CSS', () => {
    for (const name of ['bg', 'text', 'muted', 'item-bg', 'item-border', 'panel-bg', 'outline', 'chosen-text', 'ghost', 'ghost-text', 'switch-bg', 'switch-text', 'caption-bg']) {
      expect(vars.has(name), name).toBe(true);
    }
    expect(cards).toContain(CARD);
  });

  it('every text pair is at least 4.5:1 and every outline pair at least 3:1', () => {
    fc.assert(
      fc.property(fc.constantFrom(...pairs), (p) => {
        const ratio = contrast(p.fg, p.bg);
        expect(ratio, `${p.name} (${p.fg} on ${p.bg}) = ${ratio.toFixed(2)}`).toBeGreaterThanOrEqual(p.min);
      }),
      { numRuns: pairs.length * 3 },
    );
  });

  it('contrast function is symmetric, 21 for black/white and 1 for equal colours', () => {
    const hex = fc.integer({ min: 0, max: 0xffffff }).map((n) => '#' + n.toString(16).padStart(6, '0'));
    fc.assert(
      fc.property(hex, hex, (a, b) => {
        expect(contrast(a, b)).toBeCloseTo(contrast(b, a), 10);
        expect(contrast(a, a)).toBeCloseTo(1, 10);
        expect(contrast(a, b)).toBeGreaterThanOrEqual(1);
      }),
    );
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 10);
  });
});
