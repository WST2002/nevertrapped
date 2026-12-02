import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import fc from 'fast-check';

const here = path.dirname(fileURLToPath(import.meta.url));
const hookPath = path.resolve(here, '..', 'hooks', 'journey-gate-hook.mjs');
const TIMEOUT = 120_000;
// Reduced run count: each case spawns real processes (hook + stub gate).
const NUM_RUNS = 25;

let tmp: string;
let stubPath: string;
let logPath: string;

function runHook(stdin: string, gateExit = 0) {
  return spawnSync(process.execPath, [hookPath], {
    input: stdin,
    encoding: 'utf8',
    timeout: 60_000,
    env: {
      ...process.env,
      JOURNEY_GATE_SCRIPT: stubPath,
      STUB_LOG: logPath,
      STUB_GATE_EXIT: String(gateExit),
    },
  });
}

const commandEvent = (command: string) => JSON.stringify({ tool_input: { command } });

beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'journey-gate-hook-'));
  stubPath = path.join(tmp, 'stub-gate.mjs');
  logPath = path.join(tmp, 'stub.log');
  fs.writeFileSync(
    stubPath,
    `import fs from 'node:fs';
fs.appendFileSync(process.env.STUB_LOG, 'ran\\n');
console.log('STUB-AUTOPSY');
process.exit(Number(process.env.STUB_GATE_EXIT ?? 0));
`,
  );
});

beforeEach(() => {
  fs.rmSync(logPath, { force: true });
});

afterAll(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe('journey-gate-hook', () => {
  // Feature: kiro-hooks-trap-hunter, Property 7: The Journey_Gate_Hook's exit code is a deterministic function of the Journey_Gate's exit code
  // **Validates: Requirements 3.2, 3.3**
  it(
    'Property 7: hook exits 0 iff the gate exits 0, otherwise 2 with autopsy on stderr',
    () => {
      fc.assert(
        fc.property(fc.integer({ min: 0, max: 120 }), (gateCode) => {
          fs.rmSync(logPath, { force: true });
          const res = runHook(commandEvent('git commit -m x'), gateCode);
          expect(fs.existsSync(logPath)).toBe(true);
          if (gateCode === 0) {
            expect(res.status).toBe(0);
          } else {
            expect(res.status).toBe(2);
            expect(res.stderr).toContain('STUB-AUTOPSY');
          }
        }),
        { numRuns: NUM_RUNS },
      );
    },
    TIMEOUT,
  );

  // **Validates: Requirements 3.4**
  it(
    'non-commit command exits 0 without running the gate',
    () => {
      const res = runHook(commandEvent('npm test'), 1);
      expect(res.status).toBe(0);
      expect(fs.existsSync(logPath)).toBe(false);
    },
    TIMEOUT,
  );

  // **Validates: Requirements 3.4**
  it(
    'invalid JSON stdin exits 0 without running the gate',
    () => {
      const res = runHook('not json {', 1);
      expect(res.status).toBe(0);
      expect(fs.existsSync(logPath)).toBe(false);
    },
    TIMEOUT,
  );
});
