import { defaultScheduler, type Scheduler } from './scheduler';

export interface PressHandlerOptions {
  /** Called once for each accepted Press. */
  onPress: () => void;
  /** Main switch key (`KeyboardEvent.key`). Default Space (' '). */
  switchKey?: string;
  /** Extra switch keys. Only the first one is used. */
  extraSwitchKeys?: readonly string[] | string | null;
  /** Minimum ms between accepted Presses. Default 250. */
  debounceMs?: number;
  scheduler?: Scheduler;
  /** Where key events are heard. Default `document`. */
  target?: Document | HTMLElement;
  /** Window used for the blur reset. Default `window`. */
  win?: Window;
}

const DEFAULT_DEBOUNCE_MS = 250;

function normalizeKey(key: string): string {
  return key === 'Spacebar' ? ' ' : key;
}

function isTextEntry(el: EventTarget | null): boolean {
  if (!el || !(el as Node).nodeType) return false;
  const node = el as HTMLElement;
  const tag = node.tagName;
  if (tag === 'TEXTAREA') return true;
  if (tag === 'INPUT') {
    const type = ((node as HTMLInputElement).type || 'text').toLowerCase();
    // Buttons, checkboxes and similar do not take typed text.
    return !['button', 'submit', 'reset', 'checkbox', 'radio', 'image', 'file', 'range', 'color'].includes(type);
  }
  return node.isContentEditable === true || node.getAttribute?.('contenteditable') === 'true' ||
    node.getAttribute?.('contenteditable') === '';
}

/** Turns raw keyboard events into accepted Presses. */
export class PressHandler {
  private readonly keys: string[];
  private readonly debounceMs: number;
  private readonly scheduler: Scheduler;
  private readonly target: Document | HTMLElement;
  private readonly win: Window | undefined;
  private readonly onPress: () => void;
  private readonly held = new Set<string>();
  private lastAcceptedAt: number | null = null;
  private attached = false;

  constructor(opts: PressHandlerOptions) {
    this.onPress = opts.onPress;
    const extras = opts.extraSwitchKeys == null
      ? []
      : typeof opts.extraSwitchKeys === 'string'
        ? [opts.extraSwitchKeys]
        : [...opts.extraSwitchKeys];
    this.keys = [normalizeKey(opts.switchKey ?? ' ')];
    if (extras.length > 0) this.keys.push(normalizeKey(extras[0]));
    const d = opts.debounceMs;
    this.debounceMs = typeof d === 'number' && Number.isFinite(d) ? Math.max(0, d) : DEFAULT_DEBOUNCE_MS;
    this.scheduler = opts.scheduler ?? defaultScheduler;
    this.target = opts.target ?? document;
    this.win = opts.win ?? (typeof window !== 'undefined' ? window : undefined);
  }

  attach(): void {
    if (this.attached) return;
    this.attached = true;
    this.target.addEventListener('keydown', this.onKeyDown as EventListener);
    this.target.addEventListener('keyup', this.onKeyUp as EventListener);
    this.win?.addEventListener('blur', this.onBlur);
  }

  detach(): void {
    if (!this.attached) return;
    this.attached = false;
    this.target.removeEventListener('keydown', this.onKeyDown as EventListener);
    this.target.removeEventListener('keyup', this.onKeyUp as EventListener);
    this.win?.removeEventListener('blur', this.onBlur);
    this.held.clear();
  }

  private isSwitchKey(e: KeyboardEvent): string | null {
    const key = normalizeKey(e.key);
    return this.keys.includes(key) ? key : null;
  }

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    const key = this.isSwitchKey(e);
    if (key === null) return;
    if (!isTextEntry(e.target)) e.preventDefault();
    if (e.repeat || this.held.has(key)) return;
    this.held.add(key);
    const now = this.scheduler.now();
    if (this.lastAcceptedAt !== null && now - this.lastAcceptedAt < this.debounceMs) return;
    this.lastAcceptedAt = now;
    this.onPress();
  };

  private readonly onKeyUp = (e: KeyboardEvent): void => {
    const key = this.isSwitchKey(e);
    if (key === null) return;
    if (!isTextEntry(e.target)) e.preventDefault();
    this.held.delete(key);
  };

  private readonly onBlur = (): void => {
    this.held.clear();
  };
}
