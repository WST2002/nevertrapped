import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fc from 'fast-check';

const here = path.dirname(fileURLToPath(import.meta.url));
const gatePath = path.resolve(here, '..', 'journey-gate.mjs');
const TIMEOUT = 120_000;
// Reduced run count: each case spawns several real processes (gate, npm shim, node).
const NUM_RUNS = 25;

let tmp: string;

beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'journey-gate-'));
  fs.writeFileSync(
    path.join(tmp, 'stub.mjs'),
    `import fs from 'node:fs';
const args = process.argv.slice(2);
let code = 0;
if (args.includes('build')) {
  fs.appendFileSync(process.env.STUB_LOG, 'build\\n');
  code = Number(process.env.STUB_BUILD_EXIT ?? 0);
} else if (args.includes('journeys')) {
  fs.appendFileSync(process.env.STUB_LOG, 'journeys\\n');
  console.log('AUTOPSY-MARKER');
  code = Number(process.env.STUB_JOURNEYS_EXIT ?? 0);
}
process.exit(code);
`,
  );
  fs.writeFileSync(path.join(tmp, 'npm'), '#!/bin/sh\nexec node "$(dirname "$0")/stub.mjs" "$@"\n');
  fs.chmodSync(path.join(tmp, 'npm'), 0o755);
  fs.writeFileSync(path.join(tmp, 'npm.cmd'), '@echo off\r\nnode "%~dp0stub.mjs" %*\r\n');
});

afterAll(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

function runGate(buildExit: number, journeysExit: number) {
  const log = path.join(tmp, `log-${Math.random().toString(36).slice(2)}.txt`);
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (v !== undefined && k.toLowerCase() !== 'path') env[k] = v;
  }
  const newPath = tmp + path.delimiter + (process.env.PATH ?? process.env.Path ?? '');
  env.PATH = newPath;
  if (process.platform === 'win32') env.Path = newPath;
  env.STUB_BUILD_EXIT = String(buildExit);
  env.STUB_JOURNEYS_EXIT = String(journeysExit);
  env.STUB_LOG = log;
  const result = spawnSync(process.execPath, [gatePath], { env, encoding: 'utf8' });
  const steps = fs.existsSync(log)
    ? fs.readFileSync(log, 'utf8').split(/\r?\n/).filter(Boolean)
    : [];
  return { status: result.status, stdout: result.stdout ?? '', stderr: result.stderr ?? '', steps };
}

describe('journey-gate', () => {
  it('stops with the build exit code and skips journeys when build fails', () => {
    const r = runGate(3, 0);
    expect(r.status).toBe(3);
    expect(r.steps).toEqual(['build']);
  }, TIMEOUT);

  it('exits 0 and runs build then journeys when both succeed', () => {
    const r = runGate(0, 0);
    expect(r.status).toBe(0);
    expect(r.steps).toEqual(['build', 'journeys']);
  }, TIMEOUT);

  it('exits 1 and surfaces the autopsy when journeys fail', () => {
    const r = runGate(0, 1);
    expect(r.status).toBe(1);
    expect(r.stdout).toContain('AUTOPSY-MARKER');
  }, TIMEOUT);

  // Feature: kiro-hooks-trap-hunter, Property 5: The build step gates the journeys step
  // **Validates: Requirements 4.1, 4.2, 4.3, 4.4**
  it('Feature: kiro-hooks-trap-hunter, Property 5: The build step gates the journeys step', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 5 }), (buildCode) => {
        const r = runGate(buildCode, 0);
        expect(r.steps.includes('journeys')).toBe(buildCode === 0);
        if (buildCode !== 0) expect(r.status).toBe(buildCode);
      }),
      { numRuns: NUM_RUNS },
    );
  }, TIMEOUT);

  // Feature: kiro-hooks-trap-hunter, Property 6: The Journey_Gate's final exit code always equals the journeys step's exit code
  // **Validates: Requirements 6.1, 6.2, 6.3, 6.4, 6.5**
  it("Feature: kiro-hooks-trap-hunter, Property 6: The Journey_Gate's final exit code always equals the journeys step's exit code", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 120 }), (journeysCode) => {
        const r = runGate(0, journeysCode);
        expect(r.status).toBe(journeysCode);
        expect(r.stdout).toContain('AUTOPSY-MARKER');
      }),
      { numRuns: NUM_RUNS },
    );
  }, TIMEOUT);
});
