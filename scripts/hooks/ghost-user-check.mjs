// Kiro Stop hook action: run the ghost-user journeys when agent-scope files changed.
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { matchesAgentScopePath } from '../lib/matchesWatchedPath.mjs';
import { runBuildStep } from '../lib/runBuildStep.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

// Do not wait on stdin.
try {
  process.stdin.on('error', () => {});
  process.stdin.destroy();
} catch {
  // ignore
}

function gitLines(args) {
  const r = spawnSync('git', args, { cwd: root, encoding: 'utf8' });
  if (r.error || r.status !== 0) return null;
  return String(r.stdout || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
}

function getChangedFiles() {
  const override = process.env.GHOST_CHANGED_FILES;
  if (override !== undefined) {
    return override
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
  }
  const diff = gitLines(['diff', '--name-only', 'HEAD']);
  const untracked = gitLines(['ls-files', '--others', '--exclude-standard']);
  if (diff === null || untracked === null) return [];
  return [...diff, ...untracked];
}

const changed = getChangedFiles();
if (!changed.some((p) => matchesAgentScopePath(p))) {
  process.exit(0);
}

// Build first so journeys never run against stale or missing dist output.
const build = runBuildStep({ cwd: root });
if (build.error || build.status !== 0) {
  const buildDetails = build.error
    ? `Failed to run the build: ${build.error.message}`
    : build.output.trim();
  const buildReason =
    'Ghost user check could not build the apps, so no journey was run. Build output:\n\n' +
    buildDetails +
    '\n\nFix the build error. Do not weaken, skip or delete any journey or test.';
  process.stdout.write(JSON.stringify({ decision: 'block', reason: buildReason }));
  process.exit(1);
}

const run = spawnSync('npm', ['run', 'journeys'], {
  cwd: root,
  encoding: 'utf8',
  shell: process.platform === 'win32',
  maxBuffer: 16 * 1024 * 1024,
});

if (!run.error && run.status === 0) {
  console.log('Ghost user check: all journeys passed.');
  process.exit(0);
}

const details = run.error
  ? `Failed to run npm: ${run.error.message}`
  : `${run.stdout || ''}${run.stderr || ''}`.trim();
const reason =
  'Ghost user check failed. Trap autopsy:\n\n' +
  details +
  '\n\nFix the app code so this journey passes. Do not weaken, skip or delete any journey or test.';

process.stdout.write(JSON.stringify({ decision: 'block', reason }));
process.exit(0);
