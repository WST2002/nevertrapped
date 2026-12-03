import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
// @ts-ignore - plain .mjs module without types
import { isGitCommitCommand } from '../lib/isGitCommitCommand.mjs';

type Segment = { text: string; isCommit: boolean };

const unrelated: fc.Arbitrary<Segment> = fc
  .constantFrom('npm test', 'echo hi', 'git status', 'ls -la', 'git log --oneline', 'git commit-tree abc')
  .map((text) => ({ text, isCommit: false }));

const commit: fc.Arbitrary<Segment> = fc
  .record({
    gitPath: fc.constantFrom('git', '/usr/bin/git'),
    flags: fc.array(fc.constantFrom('-C dir', '-c a=b', '--no-pager'), { maxLength: 3 }),
    args: fc.constantFrom('', '-m msg', '--amend', '-am fix'),
  })
  .map(({ gitPath, flags, args }) => ({
    text: [gitPath, ...flags, 'commit', args].filter(Boolean).join(' '),
    isCommit: true,
  }));

const segment = fc.oneof(unrelated, commit);
const joiner = fc.constantFrom(' && ', ' || ', '; ', ' | ', '\n');

const chain = fc
  .tuple(segment, fc.array(fc.tuple(joiner, segment), { maxLength: 4 }))
  .map(([first, rest]) => ({
    command: first.text + rest.map(([j, s]) => j + s.text).join(''),
    expected: first.isCommit || rest.some(([, s]) => s.isCommit),
  }));

describe('isGitCommitCommand', () => {
  // Feature: kiro-hooks-trap-hunter, Property 4: Git-commit detection matches the shell command's structure, independent of chaining and flags
  // **Validates: Requirements 3.2, 3.3**
  it('is true iff at least one segment is a git commit', () => {
    fc.assert(
      fc.property(chain, ({ command, expected }) => isGitCommitCommand(command) === expected),
      { numRuns: 200 },
    );
  });

  it.each(['git commit-tree abc', 'git log --grep commit', 'echo git commit', 'git status', ''])(
    'is false for %j',
    (cmd) => {
      expect(isGitCommitCommand(cmd)).toBe(false);
    },
  );

  it('is false for non-strings', () => {
    for (const v of [undefined, null, 42, {}, ['git commit']]) {
      expect(isGitCommitCommand(v)).toBe(false);
    }
  });

  it('is true for a commit chained after cd with a quoted semicolon', () => {
    expect(isGitCommitCommand('cd x && git commit -m "a; b"')).toBe(true);
  });
});
