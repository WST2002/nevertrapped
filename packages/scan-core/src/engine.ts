/**
 * The scanning state machine: config, focus, press and advance handling,
 * pause/resume and the event log. Pure TypeScript; the only DOM contact is
 * `element.click()` on real items.
 */
import { defaultScheduler, GenerationTimer, type Scheduler } from './scheduler';
import {
  buildScanTree,
  eligibleItems,
  isEligible,
  HomeMissingError,
  isGroupSkipped,
  maxReachCost,
  type ScanGroup,
  type ScanItem,
  type ScanRoot,
  stableId,
  type ScanTreeSpec,
} from './tree';

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

export type SwitchKey = ' ' | string;

export interface ScanEngineOptions {
  switchKey?: SwitchKey;
  extraSwitchKey?: SwitchKey | null;
  scanSpeedMs?: number;
  debounceMs?: number;
  postSelectDelayMs?: number;
  scheduler?: Scheduler;
  budget?: number;
  root?: HTMLElement | Document;
}

export type ScanEventType =
  | 'highlight'
  | 'enter'
  | 'activate'
  | 'back'
  | 'pause'
  | 'resume'
  | 'integration-error';

export interface ScanEvent {
  /** Monotonic integer from 0. */
  seq: number;
  /** `Scheduler.now()` when the event was recorded. */
  t: number;
  type: ScanEventType;
  targetId: string;
}

export type ScanState = 'Paused' | 'ScanningGroups' | 'ScanningItems' | 'PostActivate';

export interface ResolvedConfig {
  switchKey: SwitchKey;
  extraSwitchKey: SwitchKey | null;
  scanSpeedMs: number;
  debounceMs: number;
  postSelectDelayMs: number;
  budget: number;
}

/** Thrown by openDialog when a dialog is already open (one level only). */
export class DialogAlreadyOpenError extends Error {
  constructor() {
    super('A dialog is already open. Close it before opening another.');
    this.name = 'DialogAlreadyOpenError';
  }
}

interface DialogSnapshot {
  tree: ScanRoot;
  spec: ScanTreeSpec;
  level: 'group' | 'item';
  focusId: string;
}

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

export const DEFAULT_SCAN_SPEED_MS = 1000;
export const MIN_SCAN_SPEED_MS = 600;
export const MAX_SCAN_SPEED_MS = 3000;
export const DEFAULT_DEBOUNCE_MS = 250;
export const MAX_DEBOUNCE_MS = 1000;

function isUsableNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

/** Scan speed: unusable values give 1000 ms with a warning; others are clamped to 600–3000. */
export function resolveScanSpeed(value: unknown): number {
  if (!isUsableNumber(value)) {
    console.warn(
      `scan-core: scan speed ${String(value)} is not a number. Using ${DEFAULT_SCAN_SPEED_MS} ms.`,
    );
    return DEFAULT_SCAN_SPEED_MS;
  }
  return clamp(value, MIN_SCAN_SPEED_MS, MAX_SCAN_SPEED_MS);
}

export function resolveConfig(opts: ScanEngineOptions = {}): ResolvedConfig {
  const scanSpeedMs = resolveScanSpeed(opts.scanSpeedMs);
  const debounceMs = isUsableNumber(opts.debounceMs)
    ? clamp(opts.debounceMs, 0, MAX_DEBOUNCE_MS)
    : DEFAULT_DEBOUNCE_MS;
  const postSelectDelayMs = isUsableNumber(opts.postSelectDelayMs)
    ? Math.max(0, opts.postSelectDelayMs)
    : scanSpeedMs;
  const budget =
    typeof opts.budget === 'number' && !Number.isNaN(opts.budget) ? opts.budget : Infinity;
  return {
    switchKey: opts.switchKey ?? ' ',
    extraSwitchKey: opts.extraSwitchKey ?? null,
    scanSpeedMs,
    debounceMs,
    postSelectDelayMs,
    budget,
  };
}

// ---------------------------------------------------------------------------
// Engine
// ---------------------------------------------------------------------------

export class ScanEngine {
  private readonly config: ResolvedConfig;
  private readonly scheduler: Scheduler;
  private readonly timer: GenerationTimer;
  /** Separate timer for batched live rebuilds. */
  private readonly rebuildTimer: GenerationTimer;
  private readonly root: HTMLElement | Document | undefined;
  private observer: MutationObserver | null = null;
  private destroyed = false;
  private readonly destroyCallbacks: Array<() => void> = [];
  /** Spec of the active tree (screen, or dialog while one is open). */
  private spec: ScanTreeSpec | null = null;
  private snapshot: DialogSnapshot | null = null;

  private tree: ScanRoot | null = null;
  private started = false;
  private state: ScanState = 'Paused';
  /** Always set once a tree is installed. */
  private group: ScanGroup | null = null;
  /** Set when the Highlight is on an item (item level). */
  private item: ScanItem | null = null;
  /** Item that was just activated, while in PostActivate. */
  private activated: ScanItem | null = null;

  private readonly events: ScanEvent[] = [];
  private readonly listeners = new Set<(e: ScanEvent) => void>();

  constructor(opts: ScanEngineOptions = {}) {
    this.config = resolveConfig(opts);
    this.scheduler = opts.scheduler ?? defaultScheduler;
    this.timer = new GenerationTimer(this.scheduler);
    this.rebuildTimer = new GenerationTimer(this.scheduler);
    this.root = opts.root ?? (typeof document !== 'undefined' ? document : undefined);
  }

  // ----- public API -------------------------------------------------------

  getConfig(): Readonly<ResolvedConfig> {
    return this.config;
  }

  getState(): ScanState {
    return this.state;
  }

  /** Id of the group or item the Highlight is on, or null with no tree. */
  getFocusId(): string | null {
    if (this.item) return this.item.id;
    return this.group ? this.group.id : null;
  }

  getTree(): ScanRoot | null {
    return this.tree;
  }

  /** True while a dialog opened with `openDialog` is showing. Its Back item closes it. */
  isDialogOpen(): boolean {
    return this.snapshot !== null;
  }

  /**
   * Builds and validates the whole candidate before installing it. On any
   * error the previous tree stays in place. Resets to Paused on the first
   * eligible group.
   */
  setTree(spec: ScanTreeSpec): void {
    if (this.destroyed) return;
    const candidate = buildScanTree(spec, { budget: this.config.budget });
    this.timer.cancel();
    this.rebuildTimer.cancel();
    this.tree = candidate;
    this.spec = spec;
    this.snapshot = null;
    this.activated = null;
    this.focusFirstGroup();
    this.state = 'Paused';
    if (this.started) this.emit('highlight', this.group!.id);
  }

  /** Starts Paused on the first eligible group. */
  start(): void {
    if (this.destroyed || this.started) return;
    this.started = true;
    this.startObserver();
    if (this.tree) {
      this.focusFirstGroup();
      this.state = 'Paused';
      this.emit('highlight', this.group!.id);
    }
  }

  getMaxReachCost(): number {
    return this.tree ? maxReachCost(this.tree) : 0;
  }

  /** One accepted Press. */
  press(): void {
    if (this.destroyed || !this.started || !this.tree) return;
    switch (this.state) {
      case 'Paused':
        this.resume();
        return;
      case 'PostActivate':
        return;
      case 'ScanningGroups':
        this.enterGroup();
        return;
      case 'ScanningItems':
        this.pressItem();
        return;
    }
  }

  /** One Highlight advance. Does nothing while Paused or in PostActivate. */
  advance(): void {
    if (this.destroyed || !this.started || !this.tree) return;
    if (this.state === 'ScanningGroups') {
      this.advanceGroup();
      this.scheduleAdvance();
    } else if (this.state === 'ScanningItems') {
      this.advanceItem();
      this.scheduleAdvance();
    }
  }

  pause(): void {
    if (this.destroyed || !this.started || !this.tree) return;
    if (this.state !== 'ScanningGroups' && this.state !== 'ScanningItems') return;
    this.timer.cancel();
    this.state = 'Paused';
    this.emit('pause', this.getFocusId()!);
  }

  resume(): void {
    if (this.destroyed || !this.started || !this.tree || this.state !== 'Paused') return;
    // Paused on Pause or Back: go on from the group's first real item, not the step.
    const onStep = this.item !== null && (this.item.kind === 'pause' || this.item.kind === 'back');
    const firstReal = onStep ? eligibleItems(this.group!).find((i) => i.element !== null) : undefined;
    if (firstReal) this.item = firstReal;
    this.state = this.item ? 'ScanningItems' : 'ScanningGroups';
    this.emit('resume', this.getFocusId()!);
    if (firstReal) this.emit('highlight', firstReal.id);
    this.scheduleAdvance();
  }

  /**
   * Clamps the value. The pending dwell keeps its remaining time; the new
   * interval applies from the next advance.
   */
  setScanSpeed(ms: number): void {
    if (this.destroyed) return;
    this.config.scanSpeedMs = resolveScanSpeed(ms);
  }

  /** Rebuilds the active tree from its spec now and reconciles the Highlight. */
  rebuild(): void {
    if (this.destroyed || !this.tree || !this.spec) return;
    this.rebuildTimer.cancel();
    if (this.snapshot && this.isDialogRemoved()) this.closeDialog();
    let next = this.tree;
    try {
      next = buildScanTree(this.spec, { budget: this.config.budget });
    } catch (err) {
      this.reportIntegrationError(err);
    }
    this.reconcile(next);
  }

  /** Opens a dialog (one level). It takes the scan focus. */
  openDialog(spec: ScanTreeSpec): void {
    if (this.destroyed) return;
    if (this.snapshot) throw new DialogAlreadyOpenError();
    if (!this.tree || !this.spec) {
      throw new Error('Set a screen tree before opening a dialog.');
    }
    const dialogSpec: ScanTreeSpec = { ...spec, isHome: true };
    const dialogTree = buildScanTree(dialogSpec, { budget: this.config.budget });
    this.snapshot = {
      tree: this.tree,
      spec: this.spec,
      level: this.item ? 'item' : 'group',
      focusId: this.getFocusId()!,
    };
    this.timer.cancel();
    this.rebuildTimer.cancel();
    this.activated = null;
    this.tree = dialogTree;
    this.spec = dialogSpec;
    this.focusFirstGroup();
    if (this.started) {
      this.state = 'ScanningGroups';
      this.emit('highlight', this.group!.id);
      this.scheduleAdvance();
    }
  }

  /** Closes the open dialog and restores the saved target if still eligible. */
  closeDialog(): void {
    if (this.destroyed || !this.snapshot) return;
    const snap = this.snapshot;
    this.snapshot = null;
    this.timer.cancel();
    this.rebuildTimer.cancel();
    this.activated = null;
    this.tree = snap.tree;
    this.spec = snap.spec;
    let group: ScanGroup | null = null;
    let item: ScanItem | null = null;
    if (snap.level === 'item') {
      for (const g of snap.tree.groups) {
        const found = g.items.find((i) => i.id === snap.focusId && isEligible(i));
        if (found) {
          group = g;
          item = found;
        }
      }
    } else {
      const g = snap.tree.groups.find((x) => x.id === snap.focusId);
      if (g && !isGroupSkipped(g)) group = g;
    }
    if (!group) {
      this.focusFirstGroup();
    } else {
      this.group = group;
      this.item = item;
    }
    if (this.started) {
      this.state = this.item ? 'ScanningItems' : 'ScanningGroups';
      this.emit('highlight', this.getFocusId()!);
      this.scheduleAdvance();
    }
  }

  /** Stops everything and makes later calls no-ops. The event log stays readable. */
  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.timer.cancel();
    this.rebuildTimer.cancel();
    if (this.observer) this.observer.disconnect();
    this.observer = null;
    const callbacks = this.destroyCallbacks.splice(0);
    for (const cb of callbacks) cb();
    this.listeners.clear();
    this.tree = null;
    this.spec = null;
    this.snapshot = null;
    this.group = null;
    this.item = null;
    this.activated = null;
    this.state = 'Paused';
  }

  /** Registers cleanup to run once from `destroy()` (e.g. detaching listeners). */
  onDestroy(cb: () => void): void {
    if (this.destroyed) cb();
    else this.destroyCallbacks.push(cb);
  }

  onEvent(cb: (e: ScanEvent) => void): () => void {
    if (this.destroyed) return () => {};
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  }

  getEvents(): ScanEvent[] {
    return this.events.slice();
  }

  // ----- internals --------------------------------------------------------

  private emit(type: ScanEventType, targetId: string): void {
    if (this.destroyed) return;
    const event: ScanEvent = {
      seq: this.events.length,
      t: this.scheduler.now(),
      type,
      targetId,
    };
    this.events.push(event);
    for (const cb of Array.from(this.listeners)) cb(event);
  }

  private scheduleAdvance(): void {
    this.timer.schedule(() => this.advance(), this.config.scanSpeedMs);
  }

  private startObserver(): void {
    if (this.observer || !this.root || typeof MutationObserver === 'undefined') return;
    this.observer = new MutationObserver(() => this.scheduleRebuild());
    this.observer.observe(this.root, { childList: true, subtree: true, attributes: true });
  }

  /** Batches any number of mutations into one rebuild through the Scheduler. */
  private scheduleRebuild(): void {
    if (this.destroyed || !this.tree || this.rebuildTimer.isPending) return;
    this.rebuildTimer.schedule(() => this.rebuild(), 0);
  }

  /** True when the open dialog has real controls and all of them left the page. */
  private isDialogRemoved(): boolean {
    if (!this.spec) return false;
    const elements = this.spec.groups.flatMap((g) => g.items.map((i) => i.element));
    return elements.length > 0 && elements.every((el) => !el.isConnected);
  }

  private reportIntegrationError(err: unknown): void {
    const spec = this.spec;
    let targetId = spec ? spec.screenId : '';
    if (err instanceof HomeMissingError && spec && spec.groups[0]) {
      const home = spec.groups[0].items.find((i) => i.kind === 'home');
      if (home) targetId = stableId(spec.groups[0].id, home.id);
    }
    console.error(
      `scan-core: the screen could not be rebuilt. ${err instanceof Error ? err.message : String(err)}`,
    );
    this.emit('integration-error', targetId);
  }

  /** Installs `next` and keeps the Highlight on the same id, else the next eligible target. */
  private reconcile(next: ScanRoot): void {
    const oldTree = this.tree!;
    const oldGroup = this.group!;
    const oldItem = this.item;
    const oldFocusId = this.getFocusId();
    this.tree = next;

    let group: ScanGroup | undefined = next.groups.find((g) => g.id === oldGroup.id);
    let item: ScanItem | null = null;
    if (oldItem && group) {
      const items = group.items;
      let start = items.findIndex((i) => i.id === oldItem.id);
      if (start < 0) start = Math.min(Math.max(0, oldGroup.items.indexOf(oldItem)), items.length - 1);
      for (let step = 0; step < items.length; step++) {
        const candidate = items[(start + step) % items.length]!;
        if (isEligible(candidate)) {
          item = candidate;
          break;
        }
      }
    }
    if (!item) {
      if (!group || isGroupSkipped(group)) {
        const n = next.groups.length;
        const from = Math.max(0, oldTree.groups.indexOf(oldGroup));
        group = undefined;
        for (let step = 0; step < n; step++) {
          const candidate = next.groups[(from + step) % n]!;
          if (!isGroupSkipped(candidate)) {
            group = candidate;
            break;
          }
        }
        group = group ?? next.firstGroup;
      }
      if (oldItem && this.state === 'ScanningItems') this.state = 'ScanningGroups';
    }
    this.group = group!;
    this.item = item;
    if (this.started && this.getFocusId() !== oldFocusId) {
      this.emit('highlight', this.getFocusId()!);
    }
  }

  private scannableGroups(): ScanGroup[] {
    return this.tree ? this.tree.groups.filter((g) => !isGroupSkipped(g)) : [];
  }

  private focusFirstGroup(): void {
    const first = this.scannableGroups()[0] ?? this.tree!.firstGroup;
    this.group = first;
    this.item = null;
  }

  private advanceGroup(): void {
    const tree = this.tree!;
    const groups = tree.groups;
    const start = Math.max(0, groups.indexOf(this.group!));
    for (let step = 1; step <= groups.length; step++) {
      const candidate = groups[(start + step) % groups.length]!;
      if (isGroupSkipped(candidate)) continue;
      if (candidate !== this.group) {
        this.group = candidate;
        this.emit('highlight', candidate.id);
      }
      return;
    }
  }

  private advanceItem(): void {
    const group = this.group!;
    const items = group.items;
    const start = Math.max(0, this.item ? items.indexOf(this.item) : 0);
    for (let step = 1; step <= items.length; step++) {
      const candidate = items[(start + step) % items.length]!;
      if (!isEligible(candidate)) continue;
      if (candidate !== this.item) {
        this.item = candidate;
        this.emit('highlight', candidate.id);
      }
      return;
    }
  }

  private enterGroup(): void {
    const group = this.group!;
    const first = eligibleItems(group)[0];
    if (!first) return;
    this.item = first;
    this.state = 'ScanningItems';
    this.emit('enter', group.id);
    this.emit('highlight', first.id);
    this.scheduleAdvance();
  }

  private pressItem(): void {
    const item = this.item!;
    if (item.kind === 'back') {
      if (this.snapshot) {
        this.emit('back', item.id);
        this.closeDialog();
        return;
      }
      this.leaveToGroupLevel(item.group, 'back', item.id);
      return;
    }
    if (item.kind === 'pause') {
      this.timer.cancel();
      this.state = 'Paused';
      this.emit('pause', item.id);
      return;
    }
    // Real item: re-check eligibility right before acting.
    if (!isEligible(item)) {
      this.advanceItem();
      this.scheduleAdvance();
      return;
    }
    this.timer.cancel();
    this.state = 'PostActivate';
    this.activated = item;
    item.element!.click();
    this.emit('activate', item.id);
    // A click handler may have replaced the tree or paused synchronously.
    if (this.state !== 'PostActivate' || this.activated !== item) return;
    this.timer.schedule(() => this.finishPostActivate(), this.config.postSelectDelayMs);
  }

  private leaveToGroupLevel(group: ScanGroup, type: 'back' | null, targetId: string): void {
    if (type) this.emit(type, targetId);
    const target = isGroupSkipped(group) ? (this.scannableGroups()[0] ?? group) : group;
    this.group = target;
    this.item = null;
    this.state = 'ScanningGroups';
    this.emit('highlight', target.id);
    this.scheduleAdvance();
  }

  private finishPostActivate(): void {
    if (this.destroyed || this.state !== 'PostActivate' || !this.group) return;
    const group = this.group;
    this.activated = null;
    this.leaveToGroupLevel(group, null, group.id);
  }
}
