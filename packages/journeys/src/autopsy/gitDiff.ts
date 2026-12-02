import { execFileSync } from 'node:child_process';
import type { ChangedFiles } from './autopsyBuilder';

export interface GitLike {
  /** Current HEAD commit, or null when not a git repository or no commit yet. */
  currentCommit(): string | null;
  /** Tracked files that differ from `sinceCommit` (`git diff --name-only`). */
  diffNameOnly(sinceCommit: string): string[] | 'commit-not-found';
  /** New files git does not track yet, minus ignored ones (`git ls-files --others --exclude-standard`). */
  untrackedFiles(): string[];
}

export const NO_LAST_PASS_NOTE = 'No earlier passing run is recorded.';
export const CANNOT_COMPARE_NOTE = 'The commit of the last passing run was not found, so the run cannot be compared.';

/**
 * Files changed since the last passing run: tracked changes plus new
 * untracked files (a trap is often added in a brand new file). Sorted, no
 * duplicates.
 */
export function getChangedFiles(git: GitLike, lastPass: { exists: boolean; commit?: string }): ChangedFiles {
  if (!lastPass.exists) return { note: NO_LAST_PASS_NOTE };
  const commit = lastPass.commit?.trim();
  if (!commit) return { note: CANNOT_COMPARE_NOTE };
  const diff = git.diffNameOnly(commit);
  if (diff === 'commit-not-found') return { note: CANNOT_COMPARE_NOTE };
  return [...new Set([...diff, ...git.untrackedFiles()])].sort();
}

function run(cwd: string, args: string[]): string | null {
  try {
    return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  } catch {
    return null;
  }
}

const splitZ = (out: string) => out.split('\0').filter((l) => l.length > 0);

/** Shells out to git. Never throws. Paths are relative to the repository top. */
export function nodeGit(cwd: string): GitLike {
  const top = () => run(cwd, ['rev-parse', '--show-toplevel'])?.trim() || null;
  return {
    currentCommit() {
      const out = run(cwd, ['rev-parse', '--verify', 'HEAD']);
      return out ? out.trim() : null;
    },
    diffNameOnly(sinceCommit) {
      if (!/^[0-9a-fA-F]{4,64}$/.test(sinceCommit)) return 'commit-not-found';
      const root = top();
      if (!root) return 'commit-not-found';
      if (run(root, ['cat-file', '-e', `${sinceCommit}^{commit}`]) === null) return 'commit-not-found';
      const out = run(root, ['diff', '--name-only', '-z', sinceCommit]);
      if (out === null) return 'commit-not-found';
      return splitZ(out);
    },
    untrackedFiles() {
      const root = top();
      if (!root) return [];
      const out = run(root, ['ls-files', '--others', '--exclude-standard', '-z']);
      return out === null ? [] : splitZ(out);
    },
  };
}