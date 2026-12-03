import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { contrastRatio } from '../src/contrast';

const css = readFileSync(fileURLToPath(new URL('../src/tokens.css', import.meta.url)), 'utf8');

const TOKENS = ['background', 'surface', 'text', 'muted', 'accent', 'highlight'] as const;
type Mode = 'light' | 'dark';

function declarations(block: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of block.matchAll(/--([a-z-]+)\s*:\s*([^;]+);/g)) out[m[1]] = m[2].trim();
  return out;
}

const mediaStart = css.indexOf('@media (prefers-color-scheme: dark)');
const lightBlock = css.slice(0, mediaStart);
const darkBlock = css.slice(mediaStart);
const palettes: Record<Mode, Record<string, string>> = {
  light: declarations(lightBlock),
  dark: declarations(darkBlock),
};

// Every named pair that must reach 7:1 (foreground token, background token).
const PAIRS: Array<[string, string]> = [
  ['text', 'background'],
  ['text', 'surface'],
  ['muted', 'background'],
  ['muted', 'surface'],
  ['accent', 'background'],
  ['accent', 'surface'],
  ['highlight', 'highlight-bg'],
];

describe('ui-theme tokens', () => {
  it('has a dark block after a light block', () => {
    expect(mediaStart).toBeGreaterThan(0);
  });

  it.each(['light', 'dark'] as Mode[])('%s block defines all six tokens', (mode) => {
    for (const t of TOKENS) expect(palettes[mode][t], `--${t} in ${mode}`).toBeTruthy();
  });

  it('light mode item highlight is #FFD400 with black text', () => {
    expect(palettes.light['highlight-bg'].toLowerCase()).toBe('#ffd400');
    expect(palettes.light['highlight'].toLowerCase()).toBe('#000000');
  });

  // **Validates: Requirements 3.2, 3.3, 3.6, 3.7, 3.8, 3.9, 8.6**
  it('every named pair is at least 7:1 in light and dark mode', () => {
    fc.assert(
      fc.property(fc.constantFrom<Mode>('light', 'dark'), fc.constantFrom(...PAIRS), (mode, [fg, bg]) => {
        const p = palettes[mode];
        const ratio = contrastRatio(p[fg], p[bg]);
        expect(ratio, `${mode}: --${fg} ${p[fg]} on --${bg} ${p[bg]}`).toBeGreaterThanOrEqual(7);
      }),
      { numRuns: 50 },
    );
  });
});
