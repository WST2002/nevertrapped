/**
 * Scan tree model: builder, validation, eligibility and reach cost.
 * Pure TypeScript. The only DOM contact is reading element state.
 */

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type ItemKind = 'action' | 'home' | 'pause' | 'back';

/** Kinds an app may supply. `pause` and `back` are engine-owned. */
export type ItemSpecKind = 'action' | 'home' | 'pause';

export interface ScanItemSpec {
  /** App-provided local id; input to the stable id. */
  id: string;
  element: HTMLElement;
  kind?: ItemSpecKind;
}

export interface ScanGroupSpec {
  id: string;
  element: HTMLElement | null;
  items: ScanItemSpec[];
}

export interface ScanTreeSpec {
  screenId: string;
  isHome?: boolean;
  groups: ScanGroupSpec[];
}

export interface ScanItem {
  /** Stable id: `groupId/localId`. */
  readonly id: string;
  readonly kind: ItemKind;
  /** `null` for the engine-owned Back and Pause items. */
  readonly element: HTMLElement | null;
  readonly group: ScanGroup;
}

export interface ScanGroup {
  readonly id: string;
  readonly element: HTMLElement | null;
  /**
   * Real items, then Pause, then Back last. Every group has Pause, except a
   * later group where it would push that group's Back over the budget.
   */
  readonly items: ReadonlyArray<ScanItem>;
  readonly backItem: ScanItem;
  /** The first group of its screen: always scanned, always has Pause. */
  readonly isFirst: boolean;
}

export interface ScanRoot {
  readonly screenId: string;
  readonly isHome: boolean;
  readonly groups: ReadonlyArray<ScanGroup>;
  readonly firstGroup: ScanGroup;
}

export interface BuildOptions {
  /** Maximum allowed `maxReachCost`. Default Infinity. */
  budget?: number;
}

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

export class HomeMissingError extends Error {
  readonly screenId: string;
  constructor(screenId: string) {
    super(
      `Screen "${screenId}" is not the home screen, so its first group needs an eligible Home item. None was found.`,
    );
    this.name = 'HomeMissingError';
    this.screenId = screenId;
  }
}

export class UnplaceableControlError extends Error {
  readonly controlId: string;
  readonly groupId: string | null;
  /** Stable ids of the controls that were placed before the failure. */
  readonly placed: ReadonlyArray<string>;
  constructor(
    controlId: string,
    groupId: string | null,
    reason: string,
    placed: ReadonlyArray<string>,
  ) {
    super(
      `Control "${controlId}"${groupId === null ? '' : ` in group "${groupId}"`} cannot be placed: ${reason}`,
    );
    this.name = 'UnplaceableControlError';
    this.controlId = controlId;
    this.groupId = groupId;
    this.placed = placed;
  }
}

export class BudgetExceededError extends Error {
  readonly maxReachCost: number;
  readonly budget: number;
  constructor(maxReachCost: number, budget: number) {
    super(`maxReachCost ${maxReachCost} exceeds the budget of ${budget}.`);
    this.name = 'BudgetExceededError';
    this.maxReachCost = maxReachCost;
    this.budget = budget;
  }
}

/** Structural problems: no groups, duplicate ids. */
export class ScanTreeValidationError extends Error {
  readonly screenId: string;
  constructor(screenId: string, message: string) {
    super(`Screen "${screenId}": ${message}`);
    this.name = 'ScanTreeValidationError';
    this.screenId = screenId;
  }
}

// ---------------------------------------------------------------------------
// Eligibility
// ---------------------------------------------------------------------------

function isDisplayedAndVisible(el: HTMLElement): boolean {
  const withCheck = el as HTMLElement & {
    checkVisibility?: (options?: Record<string, boolean>) => boolean;
  };
  if (typeof withCheck.checkVisibility === 'function') {
    return withCheck.checkVisibility({ checkVisibilityCSS: true });
  }
  // Fallback: display:none on self or any ancestor; visibility on self
  // (computed visibility is inherited and may be overridden by a child).
  const view = el.ownerDocument.defaultView;
  if (!view) return false;
  for (let node: HTMLElement | null = el; node; node = node.parentElement) {
    if (view.getComputedStyle(node).display === 'none') return false;
  }
  const vis = view.getComputedStyle(el).visibility;
  return vis !== 'hidden' && vis !== 'collapse';
}

function isInert(el: HTMLElement): boolean {
  for (let node: HTMLElement | null = el; node; node = node.parentElement) {
    if ((node as HTMLElement & { inert?: boolean }).inert === true) return true;
    if (node.hasAttribute('inert')) return true;
  }
  return false;
}

function isDisabled(el: HTMLElement): boolean {
  if (el.hasAttribute('disabled') && 'disabled' in el) return true;
  if ((el as HTMLElement & { disabled?: boolean }).disabled === true) return true;
  // A disabled fieldset disables descendants, except inside its first legend.
  let fieldset: HTMLElement | null = el.parentElement;
  while (fieldset) {
    if (fieldset.tagName === 'FIELDSET' && fieldset.hasAttribute('disabled')) {
      const legend = Array.from(fieldset.children).find(
        (c) => c.tagName === 'LEGEND',
      );
      if (!(legend && legend.contains(el))) return true;
    }
    fieldset = fieldset.parentElement;
  }
  return false;
}

function isElementEligible(el: HTMLElement): boolean {
  if (!el.isConnected) return false;
  const rect = el.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return false;
  if (!isDisplayedAndVisible(el)) return false;
  if (isInert(el)) return false;
  if (isDisabled(el)) return false;
  if (el.getAttribute('aria-disabled') === 'true') return false;
  return true;
}

/**
 * The single eligibility check used everywhere. Back and Pause are always
 * eligible; real items are checked against their element.
 */
export function isEligible(item: ScanItem): boolean {
  if (item.kind === 'back' || item.kind === 'pause') return true;
  return item.element !== null && isElementEligible(item.element);
}

// ---------------------------------------------------------------------------
// Builder
// ---------------------------------------------------------------------------

export const BACK_LOCAL_ID = '__back';
export const PAUSE_LOCAL_ID = '__pause';

const RESERVED_IDS: ReadonlySet<string> = new Set([BACK_LOCAL_ID, PAUSE_LOCAL_ID]);

export function stableId(groupId: string, localId: string): string {
  return `${groupId}/${localId}`;
}

/**
 * Builds and validates a scan tree. Transactional: it either returns a
 * complete valid tree or throws, so the caller keeps its previous tree.
 */
export function buildScanTree(spec: ScanTreeSpec, options: BuildOptions = {}): ScanRoot {
  const screenId = spec.screenId;
  const isHome = spec.isHome === true;

  if (!Array.isArray(spec.groups) || spec.groups.length === 0) {
    throw new ScanTreeValidationError(screenId, 'a screen needs at least one group.');
  }

  const groupIds = new Set<string>();
  for (const g of spec.groups) {
    if (groupIds.has(g.id)) {
      throw new ScanTreeValidationError(screenId, `duplicate group id "${g.id}".`);
    }
    groupIds.add(g.id);
  }

  const placed: string[] = [];
  const seenElements = new Set<HTMLElement>();
  const groups: ScanGroup[] = [];

  spec.groups.forEach((gs, groupIndex) => {
    const itemIds = new Set<string>();
    const items: ScanItem[] = [];

    const group: ScanGroup = {
      id: gs.id,
      element: gs.element,
      items,
      // assigned below; the object is built before items are filled in
      backItem: undefined as unknown as ScanItem,
      isFirst: groupIndex === 0,
    };

    for (const is of gs.items) {
      const fail = (reason: string): never => {
        throw new UnplaceableControlError(is?.id ?? '(no id)', gs.id, reason, [...placed]);
      };
      if (!is || typeof is.id !== 'string' || is.id === '') fail('it has no id.');
      if (RESERVED_IDS.has(is.id)) fail(`"${is.id}" is reserved for the engine.`);
      if (!is.element) fail('it has no element.');
      const kind = is.kind ?? 'action';
      if (kind !== 'action' && kind !== 'home') {
        fail(`kind "${String(kind)}" cannot be supplied by the app.`);
      }
      if (seenElements.has(is.element)) fail('its element is already placed in the tree.');
      if (itemIds.has(is.id)) {
        throw new ScanTreeValidationError(
          screenId,
          `duplicate item id "${is.id}" in group "${gs.id}".`,
        );
      }
      itemIds.add(is.id);
      seenElements.add(is.element);
      const id = stableId(gs.id, is.id);
      items.push({ id, kind: kind as 'action' | 'home', element: is.element, group });
      placed.push(id);
    }

    items.push({
      id: stableId(gs.id, PAUSE_LOCAL_ID),
      kind: 'pause',
      element: null,
      group,
    });
    const backItem: ScanItem = {
      id: stableId(gs.id, BACK_LOCAL_ID),
      kind: 'back',
      element: null,
      group,
    };
    items.push(backItem);
    (group as { backItem: ScanItem }).backItem = backItem;
    groups.push(group);
  });

  const root: ScanRoot = {
    screenId,
    isHome,
    groups,
    firstGroup: groups[0]!,
  };

  const budget = options.budget ?? Infinity;
  dropPauseOverBudget(root, budget);

  if (!isHome) {
    const hasHome = root.firstGroup.items.some((i) => i.kind === 'home' && isEligible(i));
    if (!hasHome) throw new HomeMissingError(screenId);
  }

  const max = maxReachCost(root);
  if (max > budget) throw new BudgetExceededError(max, budget);

  return root;
}

// ---------------------------------------------------------------------------
// Group skipping and reach cost
// ---------------------------------------------------------------------------

/** Eligible items of a group, in scan order (Back last). */
export function eligibleItems(group: ScanGroup): ScanItem[] {
  return group.items.filter(isEligible);
}

/**
 * A group is skipped when it has no eligible real item (only its Pause and
 * Back steps are left). The first group is never skipped, so a screen always
 * has somewhere to pause.
 */
export function isGroupSkipped(group: ScanGroup): boolean {
  if (group.isFirst) return false;
  return eligibleItems(group).every((i) => i.kind === 'back' || i.kind === 'pause');
}

/**
 * Removes Pause from each later scanned group whose Back would otherwise cost
 * more than the budget. Pause sits just before Back, so taking it out lowers
 * that group's Back by one and changes nothing else.
 */
function dropPauseOverBudget(root: ScanRoot, budget: number): void {
  if (budget === Infinity) return;
  scannableGroups(root).forEach((group, i) => {
    if (group.isFirst) return;
    const positions = eligibleItems(group).length;
    if (i + (positions - 1) + 3 <= budget) return;
    const items = group.items as ScanItem[];
    const at = items.findIndex((item) => item.kind === 'pause');
    if (at >= 0) items.splice(at, 1);
  });
}

/** Groups the scanner visits, in order (Back-only groups excluded). */
export function scannableGroups(root: ScanRoot): ScanGroup[] {
  return root.groups.filter((g) => !isGroupSkipped(g));
}

/**
 * Highlight advances plus presses needed from the start state to activate
 * `item`: `i + p + 3` (resume, enter and activate presses plus `i` group
 * advances and `p` item advances). Returns Infinity when the item is not
 * eligible or sits in a skipped group.
 */
export function reachCost(root: ScanRoot, item: ScanItem): number {
  const groups = scannableGroups(root);
  const i = groups.indexOf(item.group);
  if (i < 0) return Infinity;
  const p = eligibleItems(item.group).indexOf(item);
  if (p < 0) return Infinity;
  return i + p + 3;
}

/** Maximum `reachCost` over eligible items in non-skipped groups. */
export function maxReachCost(root: ScanRoot): number {
  let max = 0;
  scannableGroups(root).forEach((group, i) => {
    eligibleItems(group).forEach((_item, p) => {
      max = Math.max(max, i + p + 3);
    });
  });
  return max;
}

/** Throws `BudgetExceededError` when `maxReachCost(root) > budget`. */
export function assertWithinBudget(root: ScanRoot, budget: number): void {
  const max = maxReachCost(root);
  if (max > budget) throw new BudgetExceededError(max, budget);
}
