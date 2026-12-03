import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const sharedDir = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'src', 'shared');
const files = readdirSync(sharedDir).filter((f) => f.endsWith('.ts'));

const SPEC_RE = /(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)['"]([^'"]+)['"]/g;
const FORBIDDEN = /^(?:node:|playwright(?:-core)?(?:\/|$)|@playwright\/|vite(?:\/|$)|vitest(?:\/|$))/;
const NODE_BUILTINS = new Set(['fs', 'path', 'os', 'child_process', 'crypto', 'url', 'http', 'https', 'net', 'stream', 'util', 'events', 'process', 'buffer', 'worker_threads']);

describe('Shared_Core imports', () => {
  it('finds the shared source files', () => {
    expect(files).toContain('index.ts');
  });

  for (const f of files) {
    it(`${f} imports no Node, Playwright or Vite module`, () => {
      const text = readFileSync(join(sharedDir, f), 'utf8');
      const specs = [...text.matchAll(SPEC_RE)].map((m) => m[1]!);
      const bad = specs.filter((s) => FORBIDDEN.test(s) || NODE_BUILTINS.has(s));
      expect(bad).toEqual([]);
    });
  }
});
