import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const css = readFileSync(resolve(__dirname, '../src/styles.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** Returns the declaration body of the first rule whose selector list contains `selector`. */
function rule(selector: string): string {
  const re = /([^{}]+)\{([^{}]*)\}/g;
  for (const m of css.matchAll(re)) {
    const selectors = m[1].split(',').map((s) => s.trim());
    if (selectors.includes(selector)) return m[2];
  }
  throw new Error(`no rule for ${selector}`);
}

function px(body: string, prop: string): number {
  const m = new RegExp(`(?:^|[;\\s])${prop}\\s*:\\s*(\\d+)px`).exec(body);
  if (!m) throw new Error(`no ${prop} in px`);
  return Number(m[1]);
}

describe('family-phone styles', () => {
  it('uses text of at least 32px', () => {
    expect(px(rule('html'), 'font-size')).toBeGreaterThanOrEqual(32);
    expect(px(rule('.scan-item'), 'font-size')).toBeGreaterThanOrEqual(32);
    expect(px(rule('.dialog-text'), 'font-size')).toBeGreaterThanOrEqual(32);
  });

  it('shows emergency text at 64px or more', () => {
    expect(px(rule('.emergency-text'), 'font-size')).toBeGreaterThanOrEqual(64);
  });

  it('keeps the switch area at least 20vh tall and fixed', () => {
    const body = rule('.switch-area');
    expect(body).toMatch(/min-height:\s*20vh/);
    expect(body).toMatch(/position:\s*fixed/);
  });

  it('leaves room under content for the switch area', () => {
    expect(rule('.screen')).toMatch(/padding:[^;]*20vh/);
  });

  it('draws a thick focus outline', () => {
    expect(css).toMatch(/--outline-width:\s*(\d+)px/);
    const width = Number(/--outline-width:\s*(\d+)px/.exec(css)![1]);
    expect(width).toBeGreaterThanOrEqual(6);
    expect(rule('.scan-item:focus')).toMatch(/outline:\s*var\(--outline-width\)\s+solid/);
    expect(css).toContain('[data-scan-highlight]');
  });

  it('never scrolls sideways', () => {
    expect(rule('html')).toMatch(/overflow-x:\s*hidden/);
    expect(rule('.screen')).toMatch(/overflow-x:\s*hidden/);
  });

  it('has no hover-only rules', () => {
    expect(css).not.toContain(':hover');
  });
});
