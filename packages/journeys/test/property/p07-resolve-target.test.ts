// Feature: journey-verifier, Property 7: Target resolution finds an item by id or by label regardless of case or spacing
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { normalizeLabel, resolveTarget } from '../../src/runner/resolveTarget';
import { arbSnapshot } from '../helpers/snapshots';

const never = () => false;

function caseVariant(s: string, flips: boolean[]): string {
  return [...s].map((c, i) => (flips[i % Math.max(1, flips.length)] ? c.toUpperCase() : c.toLowerCase())).join('');
}

describe('Property 7: Target resolution finds an item by id or by label regardless of case or spacing', () => {
  it('finds any item by its exact stable id', () => {
    fc.assert(
      fc.property(arbSnapshot, fc.nat(), (snap, pick) => {
        const all = snap.groups.flatMap((g) => g.items.map((item) => ({ g, item })));
        const { g, item } = all[pick % all.length]!;
        expect(resolveTarget(snap, item.id, never)).toEqual({ kind: 'in-tree', groupId: g.id, itemId: item.id, item });
      }),
      { numRuns: 200 },
    );
  });

  it('finds an item by its label with any spacing and case, when labels are unique', () => {
    fc.assert(
      fc.property(
        arbSnapshot,
        fc.nat(),
        fc.array(fc.boolean(), { minLength: 1, maxLength: 8 }),
        fc.stringMatching(/^[ \t]{0,3}$/),
        fc.stringMatching(/^[ \t]{0,3}$/),
        (snap, pick, flips, pre, post) => {
          const all = snap.groups.flatMap((g) => g.items.map((item) => ({ g, item })));
          const labels = all.map((a) => normalizeLabel(a.item.label));
          const unique = all.filter((a) => labels.filter((l) => l === normalizeLabel(a.item.label)).length === 1);
          fc.pre(unique.length > 0);
          const { g, item } = unique[pick % unique.length]!;
          const query = pre + caseVariant(item.label, flips) + post;
          // Ids are matched before labels (tested below), so skip a query that is some item's id.
          fc.pre(!all.some((b) => b.item.id === query || b.item.id === `${b.g.id}/${query}`));
          expect(resolveTarget(snap, query, never)).toEqual({ kind: 'in-tree', groupId: g.id, itemId: item.id, item });
        },
      ),
      { numRuns: 200 },
    );
  });

  it('matches an exact id, then a local id, before any label', () => {
    const item = (id: string, label: string) => ({ id, kind: 'action' as const, label, hidden: false, disabled: false });
    const snap = {
      screenId: 'home',
      isHome: true,
      isDialogOpen: false,
      groups: [
        { id: 'g', items: [item('g/h', 'a')] },
        { id: 'ga', items: [item('ga/a', 'H'), item('ga/x', 'g/h')] },
      ],
    };
    expect(resolveTarget(snap, 'h', never)).toMatchObject({ itemId: 'g/h' });
    expect(resolveTarget(snap, 'H', never)).toMatchObject({ itemId: 'ga/a' });
    expect(resolveTarget(snap, 'g/h', never)).toMatchObject({ itemId: 'g/h' });
    expect(resolveTarget(snap, ' H ', never)).toMatchObject({ itemId: 'ga/a' });
  });

  it('reports outside-tree or not-found by the page lookup when nothing matches', () => {
    fc.assert(
      fc.property(arbSnapshot, fc.boolean(), (snap, onPage) => {
        const q = 'zz-not-a-real-control-9';
        expect(resolveTarget(snap, q, () => onPage)).toEqual({ kind: onPage ? 'outside-tree' : 'not-found' });
      }),
      { numRuns: 100 },
    );
  });
});