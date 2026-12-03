/**
 * Adapts the live Task_Engine to the Shared_Core driver contract. The ghost
 * and the engine share one JS realm, so reads go straight to the engine and
 * a press calls `engine.press()`, the same entry point a Switch_Key uses.
 */
import type { ScanEngine } from '@nevertrapped/scan-core';
import {
  PressBudgetExceededError,
  wouldExceed,
  type EngineView,
  type PageLookup,
  type PageState,
  type PressCounter,
  type SelectDriver,
  type SnapItem,
} from '@nevertrapped/journeys/shared-core';

export const TASK_COPY_SELECTOR = '[data-testid="task-copy"]';

function isVisible(el: Element | null): boolean {
  if (!el || !el.isConnected) return false;
  if (el.closest('[hidden]')) return false;
  const view = el.ownerDocument.defaultView;
  if (!view) return false;
  for (let n: Element | null = el; n; n = n.parentElement) {
    if (view.getComputedStyle(n).display === 'none') return false;
  }
  const v = view.getComputedStyle(el).visibility;
  return v !== 'hidden' && v !== 'collapse';
}

function isDisabled(el: Element | null): boolean {
  if (!el) return false;
  if ((el as HTMLButtonElement).disabled === true) return true;
  if (el.getAttribute('aria-disabled') === 'true') return true;
  if (el.closest('[inert]')) return true;
  return !!el.closest('fieldset[disabled]');
}

function labelOf(el: Element | null): string {
  return ((el && (el.getAttribute('aria-label') || el.textContent)) || '').trim();
}

function readView(engine: ScanEngine): EngineView {
  const tree = engine.getTree();
  const snap = tree
    ? {
        screenId: tree.screenId,
        isHome: tree.isHome,
        isDialogOpen: engine.isDialogOpen(),
        groups: tree.groups.map((g) => ({
          id: g.id,
          items: g.items.map(
            (i): SnapItem => ({
              id: i.id,
              kind: i.kind,
              label: i.kind === 'back' ? 'Back' : i.kind === 'pause' ? 'Pause' : labelOf(i.element),
              hidden: i.element ? !isVisible(i.element) : false,
              disabled: i.element ? isDisabled(i.element) : false,
            }),
          ),
        })),
      }
    : null;

  const events = engine.getEvents();
  const last = events.length ? events[events.length - 1] : null;
  let dwell = null;
  for (let k = events.length - 1; k >= 0; k--) {
    const t = events[k].type;
    if (t === 'highlight' || t === 'resume' || t === 'enter' || t === 'back') {
      dwell = events[k];
      break;
    }
  }
  const groupIds = new Set(tree ? tree.groups.map((g) => g.id) : []);
  const itemIds = new Set(tree ? tree.groups.flatMap((g) => g.items.map((i) => i.id)) : []);
  let lastGroup: string | undefined;
  let lastItem: string | undefined;
  for (let k = events.length - 1; k >= 0 && (lastGroup === undefined || lastItem === undefined); k--) {
    const e = events[k];
    if (e.type !== 'highlight') continue;
    const isGroup = groupIds.has(e.targetId) || (!itemIds.has(e.targetId) && e.targetId.indexOf('/') < 0);
    if (isGroup) {
      if (lastGroup === undefined) lastGroup = e.targetId;
    } else if (lastItem === undefined) lastItem = e.targetId;
  }

  const cfg = engine.getConfig();
  const view: EngineView = {
    tree: snap,
    state: engine.getState(),
    focusId: engine.getFocusId(),
    lastSeq: last ? last.seq : -1,
    dwellAgeMs: dwell ? performance.now() - dwell.t : null,
    scanSpeedMs: cfg.scanSpeedMs,
    debounceMs: cfg.debounceMs,
  };
  if (lastGroup !== undefined) view.lastHighlightedGroupId = lastGroup;
  if (lastItem !== undefined) view.lastHighlightedItemId = lastItem;
  return view;
}

/** Looks in the Task_Copy container for a control by data-scan-id, id, or visible name. */
function lookupInTaskCopy(query: string): PageLookup {
  const root = document.querySelector(TASK_COPY_SELECTOR);
  if (!root) return { exists: false };
  const norm = (s: string) => s.trim().toLowerCase();
  let el: Element | null = null;
  for (const c of root.querySelectorAll('[data-scan-id]')) {
    if (c.getAttribute('data-scan-id') === query) {
      el = c;
      break;
    }
  }
  if (!el) {
    for (const c of root.querySelectorAll('[id]')) {
      if (c.id === query) {
        el = c;
        break;
      }
    }
  }
  if (!el) {
    const cands = root.querySelectorAll(
      'button, a[href], [role="button"], input[type="button"], input[type="submit"], [data-scan-id]',
    );
    for (const c of cands) {
      if (norm(labelOf(c)) === norm(query)) {
        el = c;
        break;
      }
    }
  }
  if (!el) return { exists: false };
  return { exists: true, state: { hidden: !isVisible(el), disabled: isDisabled(el) } };
}

function readPageState(): PageState {
  const root = document.querySelector<HTMLElement>(TASK_COPY_SELECTOR);
  const text = root ? root.innerText || root.textContent || '' : '';
  const ids: Record<string, true> = {};
  if (root) {
    for (const el of root.querySelectorAll('[data-testid]')) {
      const id = el.getAttribute('data-testid');
      if (id && isVisible(el)) ids[id] = true;
    }
  }
  return { visibleText: [text], visibleTestIds: ids, lastSpoken: null };
}

/** Time of the last highlight move (highlight, resume, enter or back), or null. */
function lastMoveAt(engine: ScanEngine): number | null {
  const events = engine.getEvents();
  for (let k = events.length - 1; k >= 0; k--) {
    const t = events[k].type;
    if (t === 'highlight' || t === 'resume' || t === 'enter' || t === 'back') return events[k].t;
  }
  return null;
}

/**
 * `onPress`, when given, is called after each press with the presses used so
 * far, so a view can show live progress. It does not change the run.
 * `dwellMs`: before a press, the ghost waits until the highlight has stayed
 * this long, like a person who sees the highlight and then presses. Keep it
 * below the scan speed so the highlight is still on the same control.
 */
export function createGhostDriver(
  engine: ScanEngine,
  counter: PressCounter,
  onPress?: (used: number) => void,
  dwellMs = 0,
): SelectDriver {
  let lastPressAt = -Infinity;
  const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
  return {
    counter,
    read: async () => readView(engine),
    eventsSince: async (seq) => engine.getEvents().filter((e) => e.seq > seq),
    lookup: async (q) => lookupInTaskCopy(q),
    pageState: async () => readPageState(),
    press: async () => {
      if (wouldExceed(counter)) throw new PressBudgetExceededError(counter.used, counter.budget);
      const moved = lastMoveAt(engine);
      const age = moved === null ? Infinity : performance.now() - moved;
      if (age < dwellMs) await wait(dwellMs - age);
      counter.used += 1;
      engine.press();
      lastPressAt = performance.now();
      onPress?.(counter.used);
    },
    msSinceLastPress: () => performance.now() - lastPressAt,
    now: () => performance.now(),
    wait,
  };
}
