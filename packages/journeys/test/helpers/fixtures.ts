import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

export const FIXTURES = ['clean-pass', 'dialog-trap', 'outside-group', 'budget-too-low', 'hidden-target', 'paused-start', 'speaks', 'unmanaged-dialog'] as const;
export type FixtureName = (typeof FIXTURES)[number];

export const FIXTURES_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', 'fixtures');

export function fixtureDir(name: FixtureName): string {
  return join(FIXTURES_ROOT, name);
}

/** Builds one fixture into its own dist folder with `vite build`. */
export async function buildFixture(name: FixtureName): Promise<void> {
  const root = fixtureDir(name);
  await build({
    root,
    configFile: false,
    logLevel: 'warn',
    build: { outDir: join(root, 'dist'), emptyOutDir: true },
  });
}

export async function buildAllFixtures(): Promise<void> {
  for (const f of FIXTURES) await buildFixture(f);
}