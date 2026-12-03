/**
 * Size, contrast and layout checks (task 6.2).
 *
 * jsdom has no real geometry, so these tests read the real values from
 * `src/theme.css` (palettes, sizes, the Switch_Area height, overflow rules)
 * and check the rendered markup of every screen.
 */
import { cleanup, render } from '@testing-library/react';
import fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import {
  goHome,
  probeEngine,
  readThemeCss,
  selectByScanning,
  stubLayout,
  switchAreaPercent,
  useScanTimers,
  type EngineProbe,
} from './helpers';

// ---------- CSS reading ----------

type Palette = Record<string, string>;

/** Body of the first `{ ... }` block that follows `selector` (no nested braces). */
function blockAfter(css: string, selector: RegExp): string {
  const match = css.match(new RegExp(`${selector.source}\\s*\\{([^{}]*)\\}`));
  if (!match) throw new Error(`Block not found in theme.css: ${selector}`);
  return match[1]!;
}

function declarations(body: string): Palette {
  const out: Palette = {};
  for (const m of body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) out[m[1]!] = m[2]!.trim();
  return out;
}

function palettes(): { light: Palette; dark: Palette } {
  const css = readThemeCss();
  const light = declarations(blockAfter(css, /:root/));
  const darkBody = css.match(/@media\s*\(prefers-color-scheme:\s*dark\)\s*\{\s*:root\s*\{([^{}]*)\}/);
  if (!darkBody) throw new Error('Dark palette not found in theme.css');
  return { light, dark: { ...light, ...declarations(darkBody[1]!) } };
}

function px(value: string | undefined): number {
  const m = value?.match(/^([\d.]+)px$/);
  if (!m) throw new Error(`Not a px value: ${value}`);
  return Number(m[1]);
}

// ---------- Contrast math (WCAG 2.x) ----------

function channel(c: number): number {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string): number {
  const m = hex.match(/^#([0-9a-f]{6})$/i);
  if (!m) throw new Error(`Not a 6-digit hex color: ${hex}`);
  const n = parseInt(m[1]!, 16);
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

/** The scan engine draws its highlight in black or white, whichever contrasts more with the item. */
function engineHighlightColor(background: string): string {
  return contrast('#000000', background) >= contrast('#ffffff', background) ? '#000000' : '#ffffff';
}

// ---------- Rendering each screen ----------

let probe: EngineProbe;
let restoreLayout: () => void;

beforeEach(() => {
  localStorage.clear();
  restoreLayout = stubLayout();
  useScanTimers();
  probe = probeEngine();
});

afterEach(() => {
  cleanup();
  probe.restore();
  restoreLayout();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

type ScreenName = 'start' | 'home' | 'settings';
const SCREENS: readonly ScreenName[] = ['start', 'home', 'settings'];

function showScreen(name: ScreenName) {
  render(<App />);
  const engine = probe.engine();
  if (name !== 'start') goHome(engine);
  if (name === 'settings') selectByScanning(engine, 'actions', 'settings');
  expect(engine.getTree()?.screenId).toBe(name);
  return engine;
}

// ---------- Property 13 ----------

describe('Property 13: every rendered Scan_Item meets the minimum size and carries a correct stable id', () => {
  // Feature: talk-board, Property 13: Every rendered Scan_Item meets the minimum size and carries a correct stable id
  // **Validates: Requirements 8.2, 8.11**
  const css = readThemeCss();

  it('the theme sets a minimum item size of at least 64 px and the item rule uses it for width and height', () => {
    expect(px(palettes().light['--item-min-size'])).toBeGreaterThanOrEqual(64);
    const rule = blockAfter(css, /\.scan-item/);
    expect(rule).toMatch(/min-width:\s*var\(--item-min-size\)/);
    expect(rule).toMatch(/min-height:\s*var\(--item-min-size\)/);
  });

  it('shows no hover-only rules', () => {
    expect(css).not.toMatch(/:hover/);
  });

  it.each(SCREENS)('on the %s screen every item has a "group/item" id that matches the scan tree', (name) => {
    const engine = showScreen(name);
    const tree = engine.getTree()!;
    const treeIds = new Set(tree.groups.flatMap((g) => g.items.filter((i) => i.element).map((i) => i.id)));
    const els = Array.from(document.querySelectorAll<HTMLElement>('[data-scan-id]'));
    expect(els.length).toBeGreaterThan(0);

    const seen = new Set<string>();
    for (const el of els) {
      const id = el.getAttribute('data-scan-id')!;
      expect(id).toMatch(/^[a-z0-9-]+\/[a-z0-9-]+$/);
      expect(seen.has(id), `duplicate id ${id}`).toBe(false);
      seen.add(id);
      expect(treeIds.has(id), `${id} is not in the scan tree`).toBe(true);
      expect(el.classList.contains('scan-item'), `${id} is missing the item size rule`).toBe(true);
      expect(el.closest('main'), `${id} is outside the content area`).not.toBeNull();
      expect(el.textContent!.trim().length, `${id} has no visible label`).toBeGreaterThan(0);
    }
    // Every item the tree owns an element for is rendered with that id.
    for (const id of treeIds) expect(seen.has(id), `${id} is not rendered`).toBe(true);
  });
});

// ---------- Property 14 ----------

describe('Property 14: theme text and highlight colors meet the required contrast in both palettes', () => {
  // Feature: talk-board, Property 14: Theme text and highlight colors meet the required contrast in both palettes
  // **Validates: Requirements 8.1, 8.3, 8.4, 8.5, 8.6, 8.7**
  const { light, dark } = palettes();
  const both = { light, dark } as const;

  const textPairs: ReadonlyArray<[string, string]> = [
    ['--text', '--bg'],
    ['--text', '--item-bg'],
    ['--text', '--caption-bg'],
    ['--switch-text', '--switch-bg'],
  ];
  const outlinePairs: ReadonlyArray<[string, string]> = [
    ['--outline', '--bg'],
    ['--outline', '--item-bg'],
    // The Switch_Area is never a Scan_Item, so the highlight never lands on it (Requirement 1.10).
    ['--item-border', '--bg'],
  ];

  it('text and its background have a contrast of at least 7:1 in both palettes', () => {
    fc.assert(
      fc.property(fc.constantFrom('light', 'dark' as const), fc.constantFrom(...textPairs), (mode, [fg, bg]) => {
        const p = both[mode as 'light' | 'dark'];
        expect(contrast(p[fg]!, p[bg]!), `${mode}: ${fg} on ${bg}`).toBeGreaterThanOrEqual(7);
      }),
      { numRuns: 100 },
    );
  });

  it('the outline and borders have a contrast of at least 3:1 against what surrounds them in both palettes', () => {
    fc.assert(
      fc.property(fc.constantFrom('light', 'dark' as const), fc.constantFrom(...outlinePairs), (mode, [fg, bg]) => {
        const p = both[mode as 'light' | 'dark'];
        expect(contrast(p[fg]!, p[bg]!), `${mode}: ${fg} on ${bg}`).toBeGreaterThanOrEqual(3);
      }),
      { numRuns: 100 },
    );
  });

  it('the highlight the engine draws has a contrast of at least 3:1 against items and the page', () => {
    for (const mode of ['light', 'dark'] as const) {
      const p = both[mode];
      for (const bg of ['--bg', '--item-bg', '--caption-bg']) {
        expect(contrast(engineHighlightColor(p[bg]!), p[bg]!), `${mode}: highlight on ${bg}`).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it('the outline is at least 6 px thick', () => {
    expect(px(light['--outline-width'])).toBeGreaterThanOrEqual(6);
  });

  it('the dark palette is a different palette from the light one', () => {
    expect(dark['--bg']).not.toBe(light['--bg']);
    expect(dark['--text']).not.toBe(light['--text']);
  });

  it('every font size in the theme is at least 28 px, and the caption is at least 40 px', () => {
    const css = readThemeCss();
    const sizes = Array.from(css.matchAll(/font-size:\s*([^;]+);/g)).map((m) => m[1]!.trim());
    expect(sizes.length).toBeGreaterThan(0);
    for (const raw of sizes) {
      const resolved = raw.startsWith('var(') ? light[raw.slice(4, -1)] : raw;
      expect(px(resolved), `font-size: ${raw}`).toBeGreaterThanOrEqual(28);
    }
    expect(px(light['--caption-size'])).toBeGreaterThanOrEqual(40);
    expect(blockAfter(css, /\.caption/)).toMatch(/font-size:\s*var\(--caption-size\)/);
  });
});

// ---------- Property 15 ----------

describe('Property 15: no screen scrolls horizontally at the supported viewport widths', () => {
  // Feature: talk-board, Property 15: No screen scrolls horizontally at the supported viewport widths
  // **Validates: Requirements 1.5, 1.9, 1.11, 1.12, 8.9, 8.10**
  const css = readThemeCss();

  it('the Switch_Area is at least 20 percent of the height on Home and Settings, and at least 50 percent on Start', () => {
    expect(switchAreaPercent('bar')).toBeGreaterThanOrEqual(20);
    expect(switchAreaPercent('start')).toBeGreaterThanOrEqual(50);
  });

  it('the shell is a grid with a content row above the Switch_Area row, filling the viewport height', () => {
    const shell = blockAfter(css, /\.shell/);
    expect(shell).toMatch(/display:\s*grid/);
    expect(shell).toMatch(/grid-template-rows:\s*minmax\(0,\s*1fr\)\s+var\(--switch-area-height\)/);
    expect(shell).toMatch(/height:\s*100dvh/);
    expect(shell).toMatch(/max-width:\s*100%/);
  });

  it('the page and the content area hide horizontal overflow and let the content scroll vertically', () => {
    expect(blockAfter(css, /html,\s*body,\s*#root/)).toMatch(/overflow-x:\s*hidden/);
    const content = blockAfter(css, /\.content/);
    expect(content).toMatch(/overflow-y:\s*auto/);
    expect(content).toMatch(/overflow-x:\s*hidden/);
    expect(content).toMatch(/min-width:\s*0/);
  });

  it('groups wrap, items never grow wider than their container, and long text wraps', () => {
    expect(blockAfter(css, /\.scan-group/)).toMatch(/flex-wrap:\s*wrap/);
    expect(blockAfter(css, /\.scan-item/)).toMatch(/max-width:\s*100%/);
    expect(blockAfter(css, /\.sentence-bar/)).toMatch(/overflow-wrap:\s*anywhere/);
    expect(blockAfter(css, /\.caption/)).toMatch(/overflow-wrap:\s*anywhere/);
    expect(css).toMatch(/\*\s*\{\s*box-sizing:\s*border-box/);
  });

  it('the Switch_Area spans the full width and no rule fixes a width that could exceed 360 px', () => {
    expect(blockAfter(css, /\.switch-area/)).toMatch(/(^|[\s;])width:\s*100%/);
    for (const m of css.matchAll(/(?:^|[\s;{])(?:min-)?width:\s*([\d.]+)px/g)) {
      expect(Number(m[1]), `fixed width ${m[0].trim()}`).toBeLessThanOrEqual(360);
    }
    // Item minimum width plus group padding and content padding fits a 360 px viewport.
    const itemMin = px(palettes().light['--item-min-size']);
    expect(itemMin + 2 * 8 + 2 * 16).toBeLessThanOrEqual(360);
  });

  it.each(SCREENS)('the %s screen has the Switch_Area as the last row, outside the content, at any width', (name) => {
    showScreen(name);
    const shell = document.querySelector<HTMLElement>('.shell')!;
    const content = shell.querySelector('main')!;
    const area = document.querySelector<HTMLElement>('[data-testid="switch-area"]')!;
    expect(shell.getAttribute('data-screen')).toBe(name);
    expect(shell.lastElementChild).toBe(area);
    expect(content.contains(area)).toBe(false);
    // No inline style fixes a size, so the CSS above is the only layout rule.
    expect(shell.querySelectorAll('[style*="width"]').length).toBe(0);
  });
});
