import fc from 'fast-check';
import type { SnapGroup, SnapItem, TreeSnapshot } from '../../src/runner/types';

/** Snapshot trees shaped like scan-core's: stable ids `group/local`, Pause in group 1, Back last. */
export const arbSnapshot: fc.Arbitrary<TreeSnapshot> = fc
  .record({
    screenId: fc.stringMatching(/^[a-z]{1,6}$/),
    isHome: fc.boolean(),
    isDialogOpen: fc.boolean(),
    groups: fc.uniqueArray(
      fc.record({
        id: fc.stringMatching(/^g[a-z0-9]{0,4}$/),
        items: fc.uniqueArray(
          fc.record({
            local: fc.stringMatching(/^[a-z][a-z0-9]{0,5}$/),
            label: fc.stringMatching(/^[A-Za-z][A-Za-z ]{0,10}$/),
            kind: fc.constantFrom('action', 'action', 'home'),
            hidden: fc.boolean(),
            disabled: fc.boolean(),
          }),
          { selector: (i) => i.local, minLength: 0, maxLength: 5 },
        ),
      }),
      { selector: (g) => g.id, minLength: 1, maxLength: 4 },
    ),
  })
  .map((s) => ({
    screenId: s.screenId,
    isHome: s.isHome,
    isDialogOpen: s.isDialogOpen,
    groups: s.groups.map((g, gi): SnapGroup => {
      const items: SnapItem[] = g.items.map((i) => ({
        id: `${g.id}/${i.local}`,
        kind: i.kind as SnapItem['kind'],
        label: i.label,
        hidden: i.hidden,
        disabled: i.disabled,
      }));
      if (gi === 0) items.push({ id: `${g.id}/__pause`, kind: 'pause', label: 'Pause', hidden: false, disabled: false });
      items.push({ id: `${g.id}/__back`, kind: 'back', label: 'Back', hidden: false, disabled: false });
      return { id: g.id, items };
    }),
  }));