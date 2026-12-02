import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
// @ts-expect-error - .mjs module without type declarations
import { matchesWatchedPath, matchesAgentScopePath } from '../lib/matchesWatchedPath.mjs';

// Feature: kiro-hooks-trap-hunter, Property 1: Save-time dispatch decision matches the watched-path scope
// **Validates: Requirements 1.2, 1.3, 1.5**

const seg = fc
  .string({ minLength: 1, maxLength: 8 })
  .filter((s) => !s.includes('/') && !s.includes('\\'));
const rest = fc.array(seg, { minLength: 1, maxLength: 4 });
const notSrc = seg.filter((s) => s !== 'src');
const otherRoot = seg.filter((s) => s !== 'apps' && s !== 'packages' && s !== '.');

const opts = { numRuns: 100 };
const fwd = (parts: string[]) => parts.join('/');
const back = (parts: string[]) => parts.join('\\');

describe('Feature: kiro-hooks-trap-hunter, Property 1: Save-time dispatch decision matches the watched-path scope', () => {
  it('apps/<a>/<rest> matches both', () => {
    fc.assert(
      fc.property(seg, rest, (a, r) => {
        const parts = ['apps', a, ...r];
        for (const join of [fwd, back]) {
          const p = join(parts);
          expect(matchesWatchedPath(p)).toBe(true);
          expect(matchesAgentScopePath(p)).toBe(true);
        }
      }),
      opts,
    );
  });

  it('packages/<p>/src/<rest> matches both', () => {
    fc.assert(
      fc.property(seg, rest, (p, r) => {
        const parts = ['packages', p, 'src', ...r];
        for (const join of [fwd, back]) {
          const s = join(parts);
          expect(matchesWatchedPath(s)).toBe(true);
          expect(matchesAgentScopePath(s)).toBe(true);
        }
      }),
      opts,
    );
  });

  it('packages/<p>/<notSrc>/<rest> is agent scope only', () => {
    fc.assert(
      fc.property(seg, notSrc, rest, (p, n, r) => {
        const parts = ['packages', p, n, ...r];
        for (const join of [fwd, back]) {
          const s = join(parts);
          expect(matchesWatchedPath(s)).toBe(false);
          expect(matchesAgentScopePath(s)).toBe(true);
        }
      }),
      opts,
    );
  });

  it('paths with other first segment match neither', () => {
    fc.assert(
      fc.property(otherRoot, fc.array(seg, { maxLength: 4 }), (first, r) => {
        const parts = [first, ...r];
        for (const join of [fwd, back]) {
          const s = join(parts);
          expect(matchesWatchedPath(s)).toBe(false);
          expect(matchesAgentScopePath(s)).toBe(false);
        }
      }),
      opts,
    );
  });
});
