import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ScanEngine } from '@nevertrapped/scan-core';
import { createTaskEngine } from '../src/ghost/ghostUser';
import { noMonster } from '../src/monsters/control';

const theme = readFileSync(resolve(__dirname, '../src/theme.css'), 'utf8');

/** The body of the first CSS rule whose selector is exactly `selector`. */
function rule(selector: string): string {
  const at = theme.indexOf(`${selector} {`);
  expect(at, `rule ${selector}`).toBeGreaterThanOrEqual(0);
  return theme.slice(at, theme.indexOf('}', at));
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('The ghost user box differs from the Lab highlight', () => {
  it('marks only the box the ghost user drives', () => {
    const lab = new ScanEngine({ scanSpeedMs: 1000 });
    lab.start();
    const build = noMonster.buildVariant('control');
    document.body.appendChild(build.container);
    const ghost = createTaskEngine(build);

    const boxes = Array.from(document.querySelectorAll('[data-scan-highlight]'));
    expect(boxes).toHaveLength(2);
    expect(boxes[0].hasAttribute('data-ghost-highlight')).toBe(false);
    expect(boxes[1].hasAttribute('data-ghost-highlight')).toBe(true);

    ghost.destroy();
    lab.destroy();
  });

  it('draws the ghost box dashed in the ghost colour, with a "Ghost user" label of at least 14 px', () => {
    const box = rule('[data-scan-highlight][data-ghost-highlight]');
    expect(box).toMatch(/outline-style:\s*dashed\s*!important/);
    expect(box).toMatch(/outline-color:\s*var\(--ghost\)\s*!important/);

    const label = rule('[data-scan-highlight][data-ghost-highlight]::after');
    expect(label).toMatch(/content:\s*'Ghost user'/);
    expect(label).toMatch(/color:\s*var\(--ghost-text\)/);
    expect(label).toMatch(/background:\s*var\(--ghost\)/);
    const size = Number(/font-size:\s*(\d+)px/.exec(label)?.[1]);
    expect(size).toBeGreaterThanOrEqual(14);
  });
});
