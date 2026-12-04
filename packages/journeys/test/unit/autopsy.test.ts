import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildAutopsy } from '../../src/autopsy/autopsyBuilder';
import { getChangedFiles, nodeGit } from '../../src/autopsy/gitDiff';
import { REPAIR_HINTS, UNMANAGED_DIALOG_HINT, UNMANAGED_DIALOG_NOTE } from '../../src/autopsy/repairHints';
import { renderAutopsyText } from '../../src/autopsy/renderText';
import { FAILURE_REASONS } from '../../src/runner/types';

describe('repair hint table', () => {
  it('has exactly one sentence for each of the four reasons and nothing else', () => {
    expect(Object.keys(REPAIR_HINTS).sort()).toEqual([...FAILURE_REASONS].sort());
    for (const r of FAILURE_REASONS) {
      expect(REPAIR_HINTS[r].length).toBeGreaterThan(10);
      expect(REPAIR_HINTS[r].endsWith('.')).toBe(true);
    }
    expect(new Set(Object.values(REPAIR_HINTS)).size).toBe(4);
    expect(Object.isFrozen(REPAIR_HINTS)).toBe(true);
  });

  it('makes no medical, legal or certification claims', () => {
    const all = [...Object.values(REPAIR_HINTS), UNMANAGED_DIALOG_HINT, UNMANAGED_DIALOG_NOTE].join(' ').toLowerCase();
    for (const word of ['medical', 'certif', 'legal', 'therapy', 'clinical', 'approved']) expect(all).not.toContain(word);
  });
});

describe('autopsy examples', () => {
  it('a select failure: JSON and text', () => {
    const a = buildAutopsy({
      journeyName: 'Say hello',
      app: 'dialog-trap',
      stepIndex: 1,
      step: { select: 'Say hello' },
      screenId: 'note',
      lastHighlightedGroupId: 'note',
      lastHighlightedItemId: 'note/ok',
      selectFailure: { target: 'Say hello', reason: 'focus lost / no route back', pressesUsed: 4, pressBudget: 12 },
      changedFiles: ['apps/talk-board/src/Dialog.tsx'],
    });
    expect(a).toEqual({
      journeyName: 'Say hello',
      app: 'dialog-trap',
      stepIndex: 1,
      step: { select: 'Say hello' },
      screenId: 'note',
      lastHighlightedGroupId: 'note',
      lastHighlightedItemId: 'note/ok',
      target: 'Say hello',
      failureReason: 'focus lost / no route back',
      pressesUsed: 4,
      pressBudget: 12,
      repairHint: REPAIR_HINTS['focus lost / no route back'],
      changedFiles: ['apps/talk-board/src/Dialog.tsx'],
    });
    expect(renderAutopsyText(a)).toBe(
      [
        'Journey: Say hello',
        '  App: dialog-trap',
        '  Step number: 2',
        '  Step: {"select":"Say hello"}',
        '  Target: Say hello',
        '  Reason: focus lost / no route back',
        '  Screen: note',
        '  Last highlighted group: note',
        '  Last highlighted item: note/ok',
        '  Presses used: 4',
        '  Press budget: 12',
        '  Files changed since the last passing run:',
        '    - apps/talk-board/src/Dialog.tsx',
        `  Hint: ${REPAIR_HINTS['focus lost / no route back']}`,
      ].join('\n'),
    );
  });

  it('an expect failure has no reason and no hint', () => {
    const a = buildAutopsy({
      journeyName: 'j',
      app: 'a',
      stepIndex: 0,
      step: { expect: { spoken: 'Hi' } },
      expectFailure: { value: 'Hi', kind: 'spoken' },
      changedFiles: { note: 'No earlier passing run is recorded.' },
    });
    expect(a.failureReason).toBeUndefined();
    expect(a.repairHint).toBeUndefined();
    const text = renderAutopsyText(a);
    expect(text).toContain('  Expected kind: spoken\n  Expected value: Hi');
    expect(text).toContain('  Compared with the last passing run: No earlier passing run is recorded.');
    expect(text).not.toContain('Hint:');
  });
});

describe('nodeGit', () => {
  it('reads HEAD, lists changed files, and reports unknown commits without throwing', () => {
    const dir = mkdtempSync(join(tmpdir(), 'nt-git-'));
    try {
      const g = (...args: string[]) => execFileSync('git', ['-c', 'user.email=t@example.com', '-c', 'user.name=t', ...args], { cwd: dir, stdio: 'ignore' });
      const git = nodeGit(dir);
      expect(git.currentCommit()).toBeNull();
      g('init', '-q');
      expect(git.currentCommit()).toBeNull();
      writeFileSync(join(dir, 'a.txt'), '1');
      g('add', 'a.txt');
      g('commit', '-q', '-m', 'one');
      const head = git.currentCommit()!;
      expect(head).toMatch(/^[0-9a-f]{40}$/);
      expect(git.diffNameOnly(head)).toEqual([]);
      writeFileSync(join(dir, 'a.txt'), '2');
      expect(git.diffNameOnly(head)).toEqual(['a.txt']);
      expect(git.diffNameOnly('0123456789abcdef0123456789abcdef01234567')).toBe('commit-not-found');
      expect(git.diffNameOnly('not a hash; rm')).toBe('commit-not-found');

      // A new file git does not track yet is listed too, merged and sorted.
      writeFileSync(join(dir, '.gitignore'), 'ignored.txt\n');
      writeFileSync(join(dir, 'ignored.txt'), 'x');
      mkdirSync(join(dir, 'src'));
      writeFileSync(join(dir, 'src', 'TrapDialog.tsx'), 'export {}');
      expect(git.diffNameOnly(head)).toEqual(['a.txt']);
      expect(git.untrackedFiles().sort()).toEqual(['.gitignore', 'src/TrapDialog.tsx']);
      expect(getChangedFiles(git, { exists: true, commit: head })).toEqual(['.gitignore', 'a.txt', 'src/TrapDialog.tsx']);
      // Paths are the same when asked from a subfolder.
      expect(getChangedFiles(nodeGit(join(dir, 'src')), { exists: true, commit: head })).toEqual(['.gitignore', 'a.txt', 'src/TrapDialog.tsx']);    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});