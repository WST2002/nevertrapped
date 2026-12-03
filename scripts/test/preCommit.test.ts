import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fc from 'fast-check';

const here = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(here, '..', '..');
const hookSrc = path.join(rootDir, '.githooks', 'pre-commit');
const TIMEOUT = 120_000;
// Reduced run count: each run spawns real processes (sh, git, node).
const NUM_RUNS = 20;

function findSh(): string | null {
  const probe = spawnSync('sh', ['-c', 'exit 0'], { encoding: 'utf8' });
  if (!probe.error && probe.status === 0) return 'sh';
  if (process.platform !== 'win32') return null;
  const where = spawnSync('where', ['git'], { encoding: 'utf8' });
  if (where.error || where.status !== 0) return null;
  for (const line of where.stdout.split(/\r?\n/).filter(Boolean)) {
    const dir = path.dirname(line.trim());
    for (const rel of [['..', 'bin', 'sh.exe'], ['..', 'usr', 'bin', 'sh.exe']]) {
      const candidate = path.resolve(dir, ...rel);
      if (fs.existsSync(candidate)) return candidate;
    }
  }
  return null;
}

const shPath = findSh();
const tmpDirs: string[] = [];

function makeTmp(prefix: string): string {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tmpDirs.push(d);
  return d;
}

let hookRepo: string;

beforeAll(() => {
  hookRepo = makeTmp('precommit-hook-');
  spawnSync('git', ['init'], { cwd: hookRepo });
  fs.mkdirSync(path.join(hookRepo, '.githooks'), { recursive: true });
  fs.copyFileSync(hookSrc, path.join(hookRepo, '.githooks', 'pre-commit'));
  fs.mkdirSync(path.join(hookRepo, 'scripts'), { recursive: true });
  fs.writeFileSync(
    path.join(hookRepo, 'scripts', 'journey-gate.mjs'),
    'process.exit(Number(process.env.STUB_GATE_EXIT));\n',
  );
}, TIMEOUT);

afterAll(() => {
  for (const d of tmpDirs) fs.rmSync(d, { recursive: true, force: true });
});

describe('pre-commit hook', () => {
  // Feature: kiro-hooks-trap-hunter, Property 8: hook exit code equals gate exit code
  // **Validates: Requirements 5.1, 5.2, 5.3**
  it.skipIf(!shPath)(
    'exit code always equals the Journey_Gate exit code' +
      (shPath ? '' : ' (skipped: no sh found on PATH or in Git for Windows install)'),
    () => {
      fc.assert(
        fc.property(fc.integer({ min: 0, max: 120 }), (code) => {
          const r = spawnSync(shPath as string, ['.githooks/pre-commit'], {
            cwd: hookRepo,
            env: { ...process.env, STUB_GATE_EXIT: String(code) },
            encoding: 'utf8',
          });
          expect(r.error).toBeUndefined();
          expect(r.status).toBe(code);
        }),
        { numRuns: NUM_RUNS },
      );
    },
    TIMEOUT,
  );
});

describe('hooks:install', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
  const script: string = pkg.scripts['hooks:install'];

  // **Validates: Requirements 5.4**
  it('root package.json defines hooks:install', () => {
    expect(script).toBe('git config core.hooksPath .githooks');
  });

  // **Validates: Requirements 5.4**
  it(
    'running the script command sets core.hooksPath in a fresh repo',
    () => {
      const args = script.split(' ');
      expect(args).toEqual(['git', 'config', 'core.hooksPath', '.githooks']);

      const repo = makeTmp('precommit-install-');
      expect(spawnSync('git', ['init'], { cwd: repo }).status).toBe(0);
      const set = spawnSync('git', args.slice(1), { cwd: repo });
      expect(set.status).toBe(0);
      const get = spawnSync('git', ['config', 'core.hooksPath'], { cwd: repo, encoding: 'utf8' });
      expect(get.stdout.trim()).toBe('.githooks');
    },
    TIMEOUT,
  );
});
