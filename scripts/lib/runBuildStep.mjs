// The one shared Build_Step: `npm run build --workspaces --if-present`.
// Used by scripts/journey-gate.mjs and scripts/hooks/ghost-user-check.mjs.
import { spawnSync } from 'node:child_process';

/**
 * Runs the build for every workspace.
 * By default output is captured. Pass `stdio: 'inherit'` to stream it instead.
 * Returns { status, output, error, signal }. `status` is 1 when the process
 * did not exit normally (spawn error or signal).
 *
 * npm is resolved from PATH. On Windows, npm is npm.cmd and Node refuses to
 * spawn it without a shell (EINVAL). The args are fixed literals, so a shell is safe.
 */
export function runBuildStep({ cwd, npmPath = 'npm', stdio } = {}) {
  const inherit = stdio === 'inherit';
  const result = spawnSync(npmPath, ['run', 'build', '--workspaces', '--if-present'], {
    shell: process.platform === 'win32',
    cwd,
    ...(inherit ? { stdio: 'inherit' } : { encoding: 'utf8' }),
  });
  return {
    status: result.status ?? 1,
    output: `${result.stdout ?? ''}${result.stderr ?? ''}`,
    error: result.error,
    signal: result.signal,
  };
}
