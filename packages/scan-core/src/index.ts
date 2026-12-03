/**
 * Public API of scan-core.
 *
 * `ScanEngine` here is the core engine from `engine.ts` plus the browser
 * wiring: `start()` listens for the switch key and routes engine events to
 * the focus manager, the Highlight overlay and the live region.
 */
import { A11yManager, type HighlightTarget } from './a11y';
import {
  ScanEngine as CoreScanEngine,
  type ScanEngineOptions,
  type ScanEvent,
} from './engine';
import { PressHandler } from './input';
import { defaultScheduler, type Scheduler } from './scheduler';

/** Smallest width and height, in px, for every ScanItem. The app must meet this. */
export const MIN_ITEM_SIZE = 44;

export class ScanEngine extends CoreScanEngine {
  private readonly wiringScheduler: Scheduler;
  private wired = false;
  private gone = false;
  private lastItemElement: HTMLElement | null = null;

  constructor(opts: ScanEngineOptions = {}) {
    super(opts);
    this.wiringScheduler = opts.scheduler ?? defaultScheduler;
  }

  /** Attaches the key listeners and the visual feedback, then starts Paused. */
  override start(): void {
    if (!this.wired && !this.gone) {
      this.wired = true;
      this.wire();
    }
    super.start();
  }

  override destroy(): void {
    this.gone = true;
    super.destroy();
  }

  private wire(): void {
    const config = this.getConfig();
    const a11y = new A11yManager();
    const press = new PressHandler({
      onPress: () => this.press(),
      switchKey: config.switchKey,
      extraSwitchKeys: config.extraSwitchKey,
      debounceMs: config.debounceMs,
      scheduler: this.wiringScheduler,
    });
    press.attach();

    const unsubscribe = this.onEvent((e) => this.showEvent(a11y, e));
    this.onDestroy(() => {
      unsubscribe();
      press.detach();
      a11y.destroy();
      this.lastItemElement = null;
    });
  }

  private showEvent(a11y: A11yManager, e: ScanEvent): void {
    const tree = this.getTree();
    if (e.type === 'highlight') {
      if (!tree) return;
      const group = tree.groups.find((g) => g.id === e.targetId);
      if (group) {
        this.lastItemElement = null;
        a11y.highlight({ element: null, groupElement: group.element });
        return;
      }
      for (const g of tree.groups) {
        const item = g.items.find((i) => i.id === e.targetId);
        if (item) {
          this.lastItemElement = item.element;
          const groupSteps = g.items.flatMap((i) => (i.kind === 'back' || i.kind === 'pause' ? [i.kind] : []));
          const groupFirstItem = g.items.find((i) => i.element !== null)?.element ?? null;
          const target: HighlightTarget = { element: item.element, groupElement: g.element, groupSteps, groupFirstItem };
          if (item.kind === 'back' || item.kind === 'pause') target.step = item.kind;
          a11y.highlight(target);
          return;
        }
      }
    } else if (e.type === 'enter') {
      const group = tree?.groups.find((g) => g.id === e.targetId);
      a11y.announceEnter(group?.element ?? null);
    } else if (e.type === 'activate') {
      a11y.announceActivate(this.lastItemElement);
    }
  }
}

export {
  DialogAlreadyOpenError,
  DEFAULT_SCAN_SPEED_MS,
  MIN_SCAN_SPEED_MS,
  MAX_SCAN_SPEED_MS,
} from './engine';
export type {
  ResolvedConfig,
  ScanEngineOptions,
  ScanEvent,
  ScanEventType,
  ScanState,
  SwitchKey,
} from './engine';
export {
  BudgetExceededError,
  HomeMissingError,
  ScanTreeValidationError,
  UnplaceableControlError,
} from './tree';
export type {
  ItemKind,
  ItemSpecKind,
  ScanGroup,
  ScanGroupSpec,
  ScanItem,
  ScanItemSpec,
  ScanRoot,
  ScanTreeSpec,
} from './tree';
export { defaultScheduler } from './scheduler';
export type { Scheduler } from './scheduler';
