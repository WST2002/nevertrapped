import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fc from 'fast-check';

const here = path.dirname(fileURLToPath(import.meta.url));
const scriptPath = path.resolve(here, '..', 'hooks', 'ghost-user-check.mjs');
const TIMEOUT = 120_000;
// Reduced run count: each case spawns several real processes (script, npm shim, node).
const NUM_RUNS = 20;

let tmp: string;

beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ghost-user-check-'));
  fs.writeFileSync(
    path.join(tmp, 'stub.mjs'),
    `import fs from 'node:fs';
if (process.argv.slice(2).includes('build')) {
  fs.appendFileSync(process.env.STUB_LOG, 'build\\n');
  console.log('STUB-BUILD line');
  process.exit(Number(process.env.STUB_BUILD_EXIT ?? 0));
}
fs.appendFileSync(process.env.STUB_LOG, 'journeys\\n');
console.log('STUB-AUTOPSY line');
process.exit(Number(process.env.STUB_JOURNEYS_EXIT ?? 0));
`,
  );
  fs.writeFileSync(path.join(tmp, 'npm'), '#!/bin/sh\nexec node "$(dirname "$0")/stub.mjs" "$@"\n');
  fs.chmodSync(path.join(tmp, 'npm'), 0o755);
  fs.writeFileSync(path.join(tmp, 'npm.cmd'), '@echo off\r\nnode "%~dp0stub.mjs" %*\r\n');
});

afterAll(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

function runCheck(changed: string[], journeysExit: number, buildExit = 0) {
  const log = path.join(tmp, `log-${Math.random().toString(36).slice(2)}.txt`);
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (v !== undefined && k.toLowerCase() !== 'path') env[k] = v;
  }
  const newPath = tmp + path.delimiter + (process.env.PATH ?? process.env.Path ?? '');
  env.PATH = newPath;
  if (process.platform === 'win32') env.Path = newPath;
  env.STUB_JOURNEYS_EXIT = String(journeysExit);
  env.STUB_BUILD_EXIT = String(buildExit);
  env.STUB_LOG = log;
  env.GHOST_CHANGED_FILES = changed.join('\n');
  const result = spawnSync(process.execPath, [scriptPath], { env, input: '', encoding: 'utf8' });
  const calls = fs.existsSync(log)
    ? fs.readFileSync(log, 'utf8').split(/\r?\n/).filter(Boolean)
    : [];
  const ran = calls.includes('journeys');
  return { status: result.status, stdout: result.stdout ?? '', stderr: result.stderr ?? '', ran, calls };
}

const inScope = fc.constantFrom(
  'apps/x/main.ts',
  'apps/x/src/deep/file.ts',
  'packages/y/index.ts',
  'packages/y/src/a/b.ts',
);
const outOfScope = fc.constantFrom('docs/a.md', 'README.md', 'scripts/z.mjs', '.kiro/hooks/a.json');
const isInScope = (p: string) => p.startsWith('apps/') || p.startsWith('packages/');

describe('ghost-user-check', () => {
  // Feature: kiro-hooks-trap-hunter, Property 3: Stop-time run/skip decision matches the agent-scope membership of the changed-path set
  // **Validates: Requirements 2.2, 2.3, 2.4, 2.5**
  it('Feature: kiro-hooks-trap-hunter, Property 3: Stop-time run/skip decision matches the agent-scope membership of the changed-path set', () => {
    fc.assert(
      fc.property(fc.array(fc.oneof(inScope, outOfScope), { minLength: 0, maxLength: 5 }), (paths) => {
        const r = runCheck(paths, 0);
        expect(r.ran).toBe(paths.some(isInScope));
      }),
      { numRuns: NUM_RUNS },
    );
  }, TIMEOUT);

  // Feature: ui-polish-pass, Property 12: Running the Ghost_User_Check always runs the Build_Step before any journey, and a failing Build_Step blocks every journey
  // **Validates: Requirements 13.1, 13.2, 13.3, 13.4, 13.5, 13.6, 13.7, 13.8, 13.9, 13.10**
  it('Feature: ui-polish-pass, Property 12: build runs before any journey, and a failing build blocks every journey', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 3 }),
        fc.integer({ min: 0, max: 1 }),
        fc.array(inScope, { minLength: 1, maxLength: 3 }),
        (buildExit, journeysExit, paths) => {
          const r = runCheck(paths, journeysExit, buildExit);
          expect(r.calls[0]).toBe('build');
          expect(r.calls.filter((c) => c === 'build')).toHaveLength(1);
          if (buildExit !== 0) {
            expect(r.calls).toEqual(['build']);
            expect(r.status).not.toBe(0);
            const parsed = JSON.parse(r.stdout);
            expect(parsed.decision).toBe('block');
            expect(parsed.reason).toContain('STUB-BUILD');
          } else {
            expect(r.calls).toEqual(['build', 'journeys']);
            expect(r.status).toBe(0);
            if (journeysExit !== 0) {
              expect(JSON.parse(r.stdout).reason).toContain('STUB-AUTOPSY');
            } else {
              expect(r.stdout).not.toContain('"decision"');
            }
          }
        },
      ),
      { numRuns: NUM_RUNS },
    );
  }, TIMEOUT);

  it('both scripts import the shared runBuildStep module and spawn npm run build no other way', () => {
    const gate = fs.readFileSync(path.resolve(here, '..', 'journey-gate.mjs'), 'utf8');
    const check = fs.readFileSync(scriptPath, 'utf8');
    const lib = fs.readFileSync(path.resolve(here, '..', 'lib', 'runBuildStep.mjs'), 'utf8');
    for (const src of [gate, check]) {
      expect(src).toMatch(/import\s*\{\s*runBuildStep\s*\}\s*from\s*'[^']*lib\/runBuildStep\.mjs'/);
      expect(src).not.toMatch(/['"]build['"]/);
    }
    expect(lib).toContain("['run', 'build', '--workspaces', '--if-present']");
  });

  it('blocks with the autopsy when an in-scope change has failing journeys', () => {
    const r = runCheck(['apps/x/main.ts'], 1);
    expect(r.status).toBe(0);
    const parsed = JSON.parse(r.stdout);
    expect(parsed.decision).toBe('block');
    expect(parsed.reason).toContain('STUB-AUTOPSY');
    expect(parsed.reason).toContain('Do not weaken, skip or delete any journey or test');
  }, TIMEOUT);

  it('does not block when an in-scope change has passing journeys', () => {
    const r = runCheck(['packages/y/index.ts'], 0);
    expect(r.status).toBe(0);
    expect(r.stdout).not.toContain('"decision"');
  }, TIMEOUT);
});
