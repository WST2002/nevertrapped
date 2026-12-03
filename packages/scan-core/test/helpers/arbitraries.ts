/**
 * fast-check arbitraries for the property tests.
 *
 * Everything here produces plain data (`GenTree` and friends from
 * `treeHarness.ts`). Mock elements are built later by `toSpec`.
 *
 * Trees are valid by construction: group ids are `g0, g1, ...`, item ids are
 * `i0, i1, ...`, every non-home screen has an eligible Home item first in
 * its first group, and `referenceMaxReachCost(tree) <= budget`.
 *
 * "Removed at runtime" items appear in two ways. An item with the `detached`
 * fault is already off the page when the tree is installed. The `remove`
 * page change (see `arbPageChanges`) takes an item off the page later.
 */
import fc from 'fast-check';
import { setShown } from './engineHarness';
import {
  ITEM_FAULTS,
  referenceMaxReachCost,
  type BuiltTree,
  type GenGroup,
  type GenItem,
  type GenTree,
  type ItemFault,
} from './treeHarness';

export const DEFAULT_BUDGET = 12;

export interface ArbTreeOptions {
  /** Highest allowed `referenceMaxReachCost`. Default 12. */
  budget?: number;
  /** Most groups per tree. Default 4. Use 1 to 2 for state-space searches. */
  maxGroups?: number;
  /** Most items per group, not counting the Home item. Default 4. */
  maxItemsPerGroup?: number;
  /** Force the tree to be a home screen (true) or not (false). Random when omitted. */
  isHome?: boolean;
  /** Screen id. Default `home` for home screens, `screen` otherwise. */
  screenId?: string;
}

// ---------------------------------------------------------------------------
// Trees
// ---------------------------------------------------------------------------

const arbFault: fc.Arbitrary<ItemFault | undefined> = fc.oneof(
  { weight: 4, arbitrary: fc.constant(undefined) },
  { weight: 3, arbitrary: fc.constantFrom(...ITEM_FAULTS) },
);

const arbKind: fc.Arbitrary<GenItem['kind']> = fc.oneof(
  { weight: 5, arbitrary: fc.constant<GenItem['kind']>('action') },
  { weight: 1, arbitrary: fc.constant<GenItem['kind']>('home') },
);

/** Items before ids are assigned. */
type RawItem = Omit<GenItem, 'id'>;

function arbRawGroup(maxItems: number): fc.Arbitrary<RawItem[]> {
  const normal = fc.array(fc.record({ kind: arbKind, fault: arbFault }), {
    minLength: 1,
    maxLength: Math.max(1, maxItems),
  });
  // A group where nothing is eligible: only Back is left (a Back-only group).
  const backOnly = fc.array(
    fc.record({ kind: arbKind, fault: fc.constantFrom<ItemFault>(...ITEM_FAULTS) }),
    { minLength: 1, maxLength: Math.max(1, Math.min(2, maxItems)) },
  );
  return fc.oneof({ weight: 5, arbitrary: normal }, { weight: 1, arbitrary: backOnly });
}

function clean(item: RawItem): RawItem {
  const out: RawItem = {};
  if (item.kind !== undefined) out.kind = item.kind;
  if (item.fault !== undefined) out.fault = item.fault;
  return out;
}

/** Assigns ids, and puts an eligible Home item first in the first group of non-home screens. */
function assemble(raw: RawItem[][], isHome: boolean, screenId: string): GenTree {
  const groups: GenGroup[] = raw.map((items, gi) => {
    const list = items.map(clean);
    if (!isHome && gi === 0) list.unshift({ kind: 'home' });
    return { id: `g${gi}`, items: list.map((it, ii) => ({ id: `i${ii}`, ...it })) };
  });
  return { screenId, isHome, groups };
}

/** Always-valid trees within a reach-cost budget. */
export function arbScanTree(opts: ArbTreeOptions = {}): fc.Arbitrary<GenTree> {
  const budget = opts.budget ?? DEFAULT_BUDGET;
  const maxGroups = Math.max(1, opts.maxGroups ?? 4);
  const maxItems = Math.max(1, opts.maxItemsPerGroup ?? 4);
  const arbIsHome = opts.isHome === undefined ? fc.boolean() : fc.constant(opts.isHome);
  return fc
    .tuple(arbIsHome, fc.array(arbRawGroup(maxItems), { minLength: 1, maxLength: maxGroups }))
    .map(([isHome, raw]) => assemble(raw, isHome, opts.screenId ?? (isHome ? 'home' : 'screen')))
    .filter((tree) => referenceMaxReachCost(tree, budget) <= budget);
}

/**
 * Trees whose reach cost is above `budget`: the first group holds `budget`
 * eligible items (plus Pause and Back), so its last item costs `budget + 4`.
 */
export function arbOversizedTree(budget: number = DEFAULT_BUDGET): fc.Arbitrary<GenTree> {
  return fc
    .tuple(fc.integer({ min: 0, max: 3 }), fc.array(arbRawGroup(3), { minLength: 0, maxLength: 2 }))
    .map(([extra, rest]) => {
      const first: RawItem[] = Array.from({ length: budget + extra }, () => ({}));
      return assemble([first, ...rest], true, 'home');
    })
    .filter((tree) => referenceMaxReachCost(tree, budget) > budget);
}

// ---------------------------------------------------------------------------
// Events, speeds, page changes
// ---------------------------------------------------------------------------

export type EventAction = 'advance' | 'press';

/** State-relative actions: each one acts on whatever the engine is doing now. */
export function arbEventSeq(
  opts: { minLength?: number; maxLength?: number } = {},
): fc.Arbitrary<EventAction[]> {
  return fc.array(fc.constantFrom<EventAction>('advance', 'press'), {
    minLength: opts.minLength ?? 0,
    maxLength: opts.maxLength ?? 40,
  });
}

/** Two scan speeds in 600 to 3000 ms. */
export function arbSpeedPair(): fc.Arbitrary<[number, number]> {
  return fc.tuple(fc.integer({ min: 600, max: 3000 }), fc.integer({ min: 600, max: 3000 }));
}

export type PageChangeType = 'add' | 'remove' | 'reorder' | 'hide' | 'disable' | 'enable';

export interface PageChange {
  type: PageChangeType;
  /** Picks a non-Home item: index modulo the number of such items. */
  target: number;
}

export function arbPageChanges(
  opts: { maxLength?: number } = {},
): fc.Arbitrary<PageChange[]> {
  return fc.array(
    fc.record({
      type: fc.constantFrom<PageChangeType>('add', 'remove', 'reorder', 'hide', 'disable', 'enable'),
      target: fc.nat(1000),
    }),
    { maxLength: opts.maxLength ?? 12 },
  );
}

/**
 * Applies one change to the mock elements of `built`. Home items are never
 * touched, so a screen keeps its way home. Returns false when nothing
 * could be changed (the tree has no other items). The change reaches the
 * engine through its MutationObserver, so the caller must trigger and
 * flush a rebuild (for example with `touch` and `flushMutations`).
 */
export function applyPageChange(tree: GenTree, built: BuiltTree, change: PageChange): boolean {
  const keys: string[] = [];
  for (const g of tree.groups) {
    for (const item of g.items) if (item.kind !== 'home') keys.push(`${g.id}/${item.id}`);
  }
  if (keys.length === 0) return false;
  const mock = built.items.get(keys[change.target % keys.length]!);
  if (!mock) return false;
  const el = mock.el;
  switch (change.type) {
    case 'add':
      if (!el.isConnected) built.container.appendChild(el);
      break;
    case 'remove':
      el.remove();
      break;
    case 'reorder':
      if (el.isConnected) built.container.appendChild(el);
      break;
    case 'hide':
      setShown(mock, false);
      break;
    case 'disable':
      el.disabled = true;
      break;
    case 'enable':
      el.disabled = false;
      el.removeAttribute('aria-disabled');
      el.removeAttribute('inert');
      setShown(mock, true);
      if (el.parentElement !== built.container) built.container.appendChild(el);
      break;
  }
  return true;
}

// ---------------------------------------------------------------------------
// Dialog trees
// ---------------------------------------------------------------------------

export type DialogCloseVia = 'api' | 'back' | 'remove';

export interface DialogCase {
  /** The screen the dialog opens over. */
  tree: GenTree;
  /** The dialog. A home-style tree (no Home item needed). Screen id is `dialog`. */
  dialog: GenTree;
  /** `groupId/itemId` of an eligible main-tree item whose click opens the dialog. */
  openerId: string;
  /** `groupId/itemId` of an eligible dialog action item that closes it, if any. */
  closerId?: string;
  /** How the dialog is closed. */
  closeVia: DialogCloseVia;
  /** Make the prior focus target ineligible before the dialog closes. */
  invalidatePrior: boolean;
}

const isEligibleAction = (item: GenItem) => item.fault === undefined && item.kind !== 'home';

function firstEligibleAction(tree: GenTree): string | undefined {
  for (const g of tree.groups) {
    const item = g.items.find(isEligibleAction);
    if (item) return `${g.id}/${item.id}`;
  }
  return undefined;
}

/** Makes sure `tree` has an eligible action item, adding one to the last group if needed. */
function withOpener(tree: GenTree): GenTree {
  if (firstEligibleAction(tree)) return tree;
  const groups = tree.groups.map((g, gi, all) =>
    gi === all.length - 1
      ? { ...g, items: [...g.items, { id: `i${g.items.length}` } as GenItem] }
      : g,
  );
  return { ...tree, groups };
}

/** A tree, a dialog, and how to open and close it. Take the same small bounds as `arbScanTree`. */
export function arbDialogTree(opts: ArbTreeOptions = {}): fc.Arbitrary<DialogCase> {
  const budget = opts.budget ?? DEFAULT_BUDGET;
  const mainOpts: ArbTreeOptions = { ...opts, isHome: true, screenId: 'home' };
  const dialogOpts: ArbTreeOptions = {
    ...opts,
    isHome: true,
    screenId: 'dialog',
    maxGroups: Math.min(opts.maxGroups ?? 3, 3),
  };
  return fc
    .record({
      main: arbScanTree(mainOpts),
      dialog: arbScanTree(dialogOpts),
      closeVia: fc.constantFrom<DialogCloseVia>('api', 'back', 'remove'),
      invalidatePrior: fc.boolean(),
    })
    .map(({ main, dialog, closeVia, invalidatePrior }): DialogCase => {
      const tree = withOpener(main);
      const closer = firstEligibleAction(dialog);
      return {
        tree,
        dialog,
        openerId: firstEligibleAction(tree)!,
        ...(closer ? { closerId: closer } : {}),
        closeVia,
        invalidatePrior,
      };
    })
    .filter((c) => referenceMaxReachCost(c.tree, budget) <= budget);
}
