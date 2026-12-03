import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = resolve(__dirname, '..', '..');
const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'));

describe('visual check script', () => {
  it('defines test:visual', () => {
    expect(pkg.scripts['test:visual']).toBe('tsx packages/visual-check/src/run.ts');
  });

  it('keeps visual check out of test and test:scripts', () => {
    expect(pkg.scripts.test).not.toContain('visual');
    expect(pkg.scripts['test:scripts']).not.toContain('visual');
  });

  it('git-ignores the screenshot folder', () => {
    const lines = readFileSync(resolve(root, '.gitignore'), 'utf8')
      .split(/\r?\n/)
      .map((l) => l.trim());
    expect(lines).toContain('.visual-check/');
  });
});
