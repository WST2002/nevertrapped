// Feature: journey-verifier, Property 13: Changed-files lookup reflects the Last_Pass_File state
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { CANNOT_COMPARE_NOTE, getChangedFiles, NO_LAST_PASS_NOTE, type GitLike } from '../../src/autopsy/gitDiff';

const arbPath = fc.stringMatching(/^[a-c]{1,2}\/[a-c]{1,2}\.ts$/);

describe('Property 13: Changed-files lookup reflects the Last_Pass_File state', () => {
  it('returns tracked changes plus untracked files (sorted, no duplicates), or the right note', () => {
    fc.assert(
      fc.property(
        fc.boolean(),
        fc.boolean(),
        fc.stringMatching(/^[0-9a-f]{7,40}$/),
        fc.array(arbPath, { maxLength: 5 }),
        fc.array(arbPath, { maxLength: 5 }),
        (exists, found, commit, files, untracked) => {
          const asked: string[] = [];
          const git: GitLike = {
            currentCommit: () => 'head',
            diffNameOnly: (c) => {
              asked.push(c);
              return found ? files : 'commit-not-found';
            },
            untrackedFiles: () => untracked,
          };
          const r = getChangedFiles(git, exists ? { exists, commit } : { exists });
          if (!exists) {
            expect(r).toEqual({ note: NO_LAST_PASS_NOTE });
            expect(asked).toEqual([]);
          } else if (!found) {
            expect(r).toEqual({ note: CANNOT_COMPARE_NOTE });
          } else {
            const expected = Array.from(new Set([...files, ...untracked])).sort();
            expect(r).toEqual(expected);
            expect(asked).toEqual([commit]);
            const list = r as string[];
            for (let i = 1; i < list.length; i++) expect(list[i - 1]! < list[i]!).toBe(true);
          }
        },
      ),
      { numRuns: 300 },
    );
  });
});