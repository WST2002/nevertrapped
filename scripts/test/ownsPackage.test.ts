import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
// @ts-ignore - plain .mjs module without types
import { ownsPackage, owningWorkspace } from '../lib/ownsPackage.mjs';

const seg = fc.stringMatching(/^[a-zA-Z0-9_-]{1,10}$/);
const rest = fc.array(seg, { minLength: 1, maxLength: 4 });
const opts = { numRuns: 100 };

describe('Feature: kiro-hooks-trap-hunter, Property 2: Owning-package resolution is correct for every path under a package\'s src/', () => {
  it('packages/<name>/src/<rest> resolves to the package', () => {
    fc.assert(
      fc.property(seg, rest, (name, r) => {
        const p = ['packages', name, 'src', ...r].join('/');
        expect(ownsPackage(p)).toBe(name);
        expect(owningWorkspace(p)).toBe('packages/' + name);
      }),
      opts,
    );
  });

  it('paths not under packages/*/src/** yield null from ownsPackage', () => {
    const notSrc = seg.filter((s) => s !== 'src');
    const notPackages = seg.filter((s) => s !== 'packages');
    const other = fc.oneof(
      fc.tuple(notPackages, rest).map(([a, r]) => [a, ...r].join('/')),
      fc.tuple(seg, notSrc, rest).map(([n, d, r]) => ['packages', n, d, ...r].join('/')),
      seg.map((n) => `packages/${n}`),
      seg.map((n) => `packages/${n}/src`),
      seg.map((n) => `packages/${n}/src/`),
    );
    fc.assert(fc.property(other, (p) => { expect(ownsPackage(p)).toBeNull(); }), opts);
  });

  it('apps/<a>/<rest> resolves to apps/<a>', () => {
    fc.assert(
      fc.property(seg, rest, (a, r) => {
        const p = ['apps', a, ...r].join('/');
        expect(owningWorkspace(p)).toBe('apps/' + a);
        expect(ownsPackage(p)).toBeNull();
      }),
      opts,
    );
  });

  it('backslash and ./ variants give the same results', () => {
    const path = fc.oneof(
      fc.tuple(seg, rest).map(([n, r]) => ['packages', n, 'src', ...r].join('/')),
      fc.tuple(seg, rest).map(([a, r]) => ['apps', a, ...r].join('/')),
      fc.tuple(seg, rest).map(([a, r]) => ['misc', a, ...r].join('/')),
    );
    fc.assert(
      fc.property(path, (p) => {
        const variants = [p.replace(/\//g, '\\'), './' + p, '.\\' + p, './' + p.replace(/\//g, '\\')];
        for (const v of variants) {
          expect(ownsPackage(v)).toBe(ownsPackage(p));
          expect(owningWorkspace(v)).toBe(owningWorkspace(p));
        }
      }),
      opts,
    );
  });
});
