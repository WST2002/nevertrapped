import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const here = dirname(fileURLToPath(import.meta.url));
const pkgDir = join(here, '..', '..');
const repoRoot = join(pkgDir, '..', '..');
const readJson = (p: string) => JSON.parse(readFileSync(p, 'utf8'));

describe('package wiring', () => {
  const pkg = readJson(join(pkgDir, 'package.json'));
  const root = readJson(join(repoRoot, 'package.json'));

  it('is the @nevertrapped/journeys TypeScript package', () => {
    expect(pkg.name).toBe('@nevertrapped/journeys');
    expect(pkg.main).toBe('src/index.ts');
    expect(pkg.exports['.']).toBe('./src/index.ts');
    expect(pkg.exports['./page-hook']).toBe('./src/pageHook.ts');
  });

  it('is a member of the root npm workspaces', () => {
    expect(root.workspaces).toContain('packages/*');
  });

  it('uses Playwright for the browser and Vitest for tests', () => {
    expect(pkg.dependencies.playwright).toBeDefined();
    expect(pkg.devDependencies.vitest).toBeDefined();
    expect(pkg.devDependencies['fast-check']).toBeDefined();
  });

  it('has a root journeys script that starts the CLI', () => {
    expect(root.scripts.journeys).toContain('packages/journeys/src/cli/index.ts');
  });
});

describe('page-hook export', () => {
  it('resolves by package name', async () => {
    const mod = await import('@nevertrapped/journeys/page-hook');
    expect(typeof mod.installNeverTrappedHook).toBe('function');
    const main = await import('@nevertrapped/journeys');
    expect(main.installNeverTrappedHook).toBe(mod.installNeverTrappedHook);
  });
});