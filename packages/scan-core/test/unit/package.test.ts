import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// Vitest runs with the package root as cwd.
const pkg = JSON.parse(
  readFileSync(resolve(process.cwd(), 'package.json'), 'utf8'),
) as { name: string; dependencies?: Record<string, string> };

const UI_FRAMEWORKS = [
  'react',
  'react-dom',
  'preact',
  'vue',
  'svelte',
  'solid-js',
  'lit',
  '@angular/core',
  'angular',
  'jquery',
];

describe('scan-core package', () => {
  it('is named @nevertrapped/scan-core', () => {
    expect(pkg.name).toBe('@nevertrapped/scan-core');
  });

  it('has no UI-framework runtime dependencies', () => {
    const deps = Object.keys(pkg.dependencies ?? {});
    for (const name of UI_FRAMEWORKS) {
      expect(deps).not.toContain(name);
    }
  });
});
