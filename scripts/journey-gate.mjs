#!/usr/bin/env node
// Journey gate: build all workspaces, then run the ghost-user journeys.
// Shared by the Kiro PreToolUse hook and the git pre-commit hook.
import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// npm is resolved from PATH. On Windows, npm is npm.cmd and Node refuses to
// spawn it without a shell (EINVAL). The args are fixed literals, so a shell is safe.
function runNpm(args) {
  const result = spawnSync('npm', args, {
    shell: process.platform === 'win32',
    stdio: 'inherit',
    cwd: root,
  });
  if (result.error) {
    console.error(`journey-gate: failed to run npm ${args.join(' ')}: ${result.error.message}`);
    process.exit(1);
  }
  if (result.status === null) {
    console.error(
      `journey-gate: npm ${args.join(' ')} was terminated by signal ${result.signal ?? 'unknown'}`,
    );
    process.exit(1);
  }
  return result.status;
}

function blocked(code) {
  console.error(`journey-gate: blocked (exit ${code})`);
  process.exit(code);
}

console.error('journey-gate: building workspaces');
const buildStatus = runNpm(['run', 'build', '--workspaces', '--if-present']);
if (buildStatus !== 0) blocked(buildStatus);

console.error('journey-gate: running journeys');
const journeysStatus = runNpm(['run', 'journeys']);
if (journeysStatus !== 0) blocked(journeysStatus);

process.exit(0);
