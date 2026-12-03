// Focus manager, Highlight overlay and live region (Requirement 10).
// Everything here is vanilla DOM. The overlay and live region are appended to
// `document.body`, outside the app root, so they never trigger rebuilds.

/** Minimum Highlight outline width in px (Requirement 10.1). */
export const MIN_OUTLINE_PX = 4;
/** Minimum contrast between outline and the item's own background. */
export const MIN_CONTRAST = 3;

const OUTLINE_PX = 6;
const OUTLINE_OFFSET_PX = 2;
const LABEL_MAX = 80;

type Rgba = { r: number; g: number; b: number; a: number };

const BLACK = '#000000';
const WHITE = '#ffffff';

/** Parses `rgb()`, `rgba()` and `#rgb`/`#rrggbb`. Returns null otherwise. */
export function parseColor(input: string): Rgba | null {
  const s = input.trim().toLowerCase();
  if (s === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
  let m = /^#([0-9a-f]{3})$/.exec(s);
  if (m) {
    const [r, g, b] = m[1].split('').map((c) => parseInt(c + c, 16));
    return { r, g, b, a: 1 };
  }
  m = /^#([0-9a-f]{6})$/.exec(s);
  if (m) {
    const n = parseInt(m[1], 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255, a: 1 };
  }
  m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/.exec(s);
  if (m) {
    let a = 1;
    if (m[4] !== undefined) a = m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
    return { r: +m[1], g: +m[2], b: +m[3], a };
  }
  return null;
}

function luminance({ r, g, b }: Rgba): number {
  const f = (v: number): number => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

/** WCAG contrast ratio between two CSS colours. Returns 1 when unparseable. */
export function contrastRatio(a: string, b: string): number {
  const ca = parseColor(a);
  const cb = parseColor(b);
  if (!ca || !cb) return 1;
  const la = luminance(ca);
  const lb = luminance(cb);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Background colour the item sits on: first non-transparent ancestor, else white. */
export function effectiveBackground(el: Element | null, win: Window): string {
  for (let node: Element | null = el; node; node = node.parentElement) {
    const c = parseColor(win.getComputedStyle(node).backgroundColor);
    if (c && c.a > 0) return `rgb(${c.r}, ${c.g}, ${c.b})`;
  }
  return WHITE;
}

/** Black or white, whichever contrasts more with the background (always ≥ 4.5:1). */
export function pickOutlineColor(background: string): string {
  return contrastRatio(BLACK, background) >= contrastRatio(WHITE, background) ? BLACK : WHITE;
}

/** The engine-owned steps of a group. They have no element of their own in the app. */
export type EngineStep = 'back' | 'pause';

/** What the user sees for each engine-owned step. */
export const STEP_TEXT: Readonly<Record<EngineStep, string>> = {
  pause: 'Pause scanning',
  back: 'Back',
};

/** What the Highlight is on. Synthetic Back and Pause have no element. */
export interface HighlightTarget {
  element: HTMLElement | null;
  /** Used for the overlay when `element` is null. */
  groupElement: HTMLElement | null;
  /**
   * The engine-owned steps of the group whose items are being scanned, in
   * scan order. They are shown as visible markers at the end of the group.
   * Leave out at group level: the markers are then removed.
   */
  groupSteps?: ReadonlyArray<EngineStep>;
  /** The engine-owned step the Highlight is on, when `element` is null. */
  step?: EngineStep;
}

/** Smallest size of a Back / Pause marker, in px (at least the 44 px item minimum). */
const MIN_MARKER_PX = 48;
const MIN_MARKER_FONT_PX = 20;

/** Marker look. Colours are fixed so the contrast holds in light and dark themes. */
const MARKER_OFF = { color: '#000000', background: '#ffffff', border: '4px dashed #000000' };
const MARKER_ON = { color: '#000000', background: '#ffd400', border: '4px solid #000000' };

function styleMarker(el: HTMLElement, on: boolean): void {
  const look = on ? MARKER_ON : MARKER_OFF;
  el.style.color = look.color;
  el.style.backgroundColor = look.background;
  el.style.border = look.border;
  if (on) el.setAttribute('data-scan-step-on', '');
  else el.removeAttribute('data-scan-step-on');
}

export interface A11yOptions {
  doc?: Document;
  win?: Window;
}

function labelOf(el: HTMLElement | null | undefined): string {
  if (!el) return '';
  const text = (el.getAttribute('aria-label') ?? el.textContent ?? '').replace(/\s+/g, ' ').trim();
  return text.length > LABEL_MAX ? `${text.slice(0, LABEL_MAX - 1)}…` : text;
}

export class A11yManager {
  private readonly doc: Document;
  private readonly win: Window;
  private overlay: HTMLElement | null;
  private liveRegion: HTMLElement | null;
  private current: HTMLElement | null = null;
  /** The element this manager focused last; only this one is ever blurred. */
  private focused: HTMLElement | null = null;
  /** Visible Back / Pause markers of the group whose items are being scanned. */
  private readonly markers = new Map<EngineStep, HTMLElement>();
  private markerHost: HTMLElement | null = null;
  /** Holder on the page for a group that has no element of its own. */
  private floatingHost: HTMLElement | null = null;
  /** Box the overlay was last put on, and the pending frame that re-checks it. */
  private placed: { top: number; left: number; width: number; height: number } | null = null;
  private frame: number | null = null;
  private destroyed = false;

  constructor(opts: A11yOptions = {}) {
    this.doc = opts.doc ?? document;
    this.win = opts.win ?? this.doc.defaultView ?? window;

    const overlay = this.doc.createElement('div');
    overlay.setAttribute('data-scan-highlight', '');
    overlay.setAttribute('aria-hidden', 'true');
    const s = overlay.style;
    s.position = 'fixed';
    s.boxSizing = 'border-box';
    s.pointerEvents = 'none';
    s.zIndex = '2147483647';
    s.display = 'none';
    s.outlineStyle = 'solid';
    s.outlineWidth = `${OUTLINE_PX}px`;
    s.outlineOffset = `${OUTLINE_OFFSET_PX}px`;
    s.transition = this.prefersReducedMotion() ? 'none' : 'top 120ms, left 120ms, width 120ms, height 120ms';
    this.overlay = overlay;

    const live = this.doc.createElement('div');
    live.setAttribute('data-scan-live', '');
    live.setAttribute('role', 'status');
    live.setAttribute('aria-live', 'polite');
    live.setAttribute('aria-atomic', 'true');
    const l = live.style;
    l.position = 'absolute';
    l.width = '1px';
    l.height = '1px';
    l.overflow = 'hidden';
    l.clip = 'rect(0 0 0 0)';
    l.whiteSpace = 'nowrap';
    this.liveRegion = live;

    this.doc.body.appendChild(overlay);
    this.doc.body.appendChild(live);
    this.win.addEventListener('resize', this.reposition);
    this.win.addEventListener('scroll', this.reposition, true);
  }

  private prefersReducedMotion(): boolean {
    return typeof this.win.matchMedia === 'function' &&
      this.win.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  /**
   * Moves real focus (without scrolling) and the overlay to the target. A
   * target with no element takes focus off the button this manager focused
   * last, so no stale button still looks chosen. While a group's items are
   * scanned, its Back and Pause steps are shown as markers at its end.
   */
  highlight(target: HighlightTarget): void {
    if (this.destroyed || !this.overlay) return;
    if (target.element) {
      target.element.focus({ preventScroll: true });
      this.focused = target.element;
    } else {
      this.dropFocus();
    }
    if (target.groupSteps && target.groupSteps.length > 0) {
      this.showMarkers(target.groupElement, target.groupSteps);
    } else {
      this.removeMarkers();
    }
    const marker = !target.element && target.step ? (this.markers.get(target.step) ?? null) : null;
    for (const el of this.markers.values()) styleMarker(el, el === marker);
    this.current = target.element ?? marker ?? target.groupElement;
    if (marker && target.step) {
      if (typeof marker.scrollIntoView === 'function') marker.scrollIntoView({ block: 'nearest' });
      this.say(`${STEP_TEXT[target.step]}.`);
    }
    this.place(true);
  }

  /** Hides the Highlight (for example when nothing is eligible). */
  clearHighlight(): void {
    this.current = null;
    this.removeMarkers();
    if (this.overlay) this.overlay.style.display = 'none';
  }

  private dropFocus(): void {
    const el = this.focused;
    this.focused = null;
    if (el && this.doc.activeElement === el) el.blur();
  }

  private showMarkers(groupElement: HTMLElement | null, steps: ReadonlyArray<EngineStep>): void {
    const host = groupElement ?? this.floatingHost;
    const unchanged =
      host !== null &&
      this.markerHost === host &&
      this.markers.size === steps.length &&
      steps.every((step) => this.markers.get(step)?.parentElement === host);
    if (unchanged) return;
    this.removeMarkers();
    const target = groupElement ?? this.getFloatingHost();
    this.markerHost = target;
    // As large as the app's own text in the group, never below MIN_MARKER_FONT_PX.
    const appFont = parseFloat(this.win.getComputedStyle(target).fontSize);
    const fontPx = Math.max(MIN_MARKER_FONT_PX, Number.isFinite(appFont) ? appFont : 0);
    for (const step of steps) {
      const el = this.doc.createElement('div');
      el.setAttribute('data-scan-step', step);
      // The live region speaks it; the marker itself is for sighted users.
      el.setAttribute('aria-hidden', 'true');
      el.textContent = STEP_TEXT[step];
      const s = el.style;
      s.boxSizing = 'border-box';
      s.display = 'inline-flex';
      s.alignItems = 'center';
      s.justifyContent = 'center';
      s.flex = '0 0 auto';
      s.alignSelf = 'stretch';
      s.minHeight = `${Math.max(MIN_MARKER_PX, Math.round(fontPx * 2))}px`;
      s.minWidth = `${MIN_MARKER_PX}px`;
      s.padding = '8px 20px';
      s.margin = '0';
      s.borderRadius = '16px';
      s.fontFamily = 'inherit';
      s.fontSize = `${fontPx}px`;
      s.fontWeight = '700';
      s.lineHeight = '1.2';
      s.whiteSpace = 'nowrap';
      s.pointerEvents = 'none';
      s.userSelect = 'none';
      styleMarker(el, false);
      target.appendChild(el);
      this.markers.set(step, el);
    }
  }

  private removeMarkers(): void {
    for (const el of this.markers.values()) el.remove();
    this.markers.clear();
    this.markerHost = null;
    this.floatingHost?.remove();
    this.floatingHost = null;
  }

  /** A fixed strip at the top of the page for a group with no element. */
  private getFloatingHost(): HTMLElement {
    if (this.floatingHost) return this.floatingHost;
    const host = this.doc.createElement('div');
    host.setAttribute('data-scan-steps', '');
    const s = host.style;
    s.position = 'fixed';
    s.top = '16px';
    s.left = '50%';
    s.transform = 'translateX(-50%)';
    s.display = 'flex';
    s.gap = '12px';
    s.zIndex = '2147483646';
    s.pointerEvents = 'none';
    this.doc.body.appendChild(host);
    this.floatingHost = host;
    return host;
  }

  /** The element the overlay currently surrounds, if any. */
  getHighlightedElement(): HTMLElement | null {
    return this.current;
  }

  /** Scroll (any container, caught in capture) and resize: follow at once, no animation. */
  private readonly reposition = (): void => {
    this.place(false);
  };

  /**
   * Puts the overlay on the current target. Only a move to a new target is
   * animated; following the same target (scroll, layout shift) is instant so
   * the box never trails behind it.
   */
  private place(animate: boolean): void {
    const overlay = this.overlay;
    if (!overlay) return;
    const el = this.current;
    if (!el || !el.isConnected) {
      overlay.style.display = 'none';
      this.placed = null;
      return;
    }
    const rect = el.getBoundingClientRect();
    const s = overlay.style;
    s.transition =
      animate && !this.prefersReducedMotion() ? 'top 120ms, left 120ms, width 120ms, height 120ms' : 'none';
    s.display = 'block';
    s.top = `${rect.top}px`;
    s.left = `${rect.left}px`;
    s.width = `${rect.width}px`;
    s.height = `${rect.height}px`;
    s.outlineColor = pickOutlineColor(effectiveBackground(el, this.win));
    this.placed = { top: rect.top, left: rect.left, width: rect.width, height: rect.height };
    this.watch();
  }

  /**
   * Checks the target's box once per frame while something is highlighted.
   * This catches moves that fire no scroll or resize event: a smooth scroll
   * between events, a caption or bar appearing above, a font loading.
   */
  private watch(): void {
    if (this.frame !== null || this.destroyed || typeof this.win.requestAnimationFrame !== 'function') return;
    this.frame = this.win.requestAnimationFrame(() => {
      this.frame = null;
      if (this.destroyed || !this.current) return;
      const was = this.placed;
      if (!this.current.isConnected) {
        this.place(false);
        return;
      }
      const r = this.current.getBoundingClientRect();
      if (!was || r.top !== was.top || r.left !== was.left || r.width !== was.width || r.height !== was.height) {
        this.place(false);
      } else {
        this.watch();
      }
    });
  }

  /** Announces that a group was entered. */
  announceEnter(groupElement?: HTMLElement | null): void {
    const label = labelOf(groupElement);
    this.say(label ? `Opened ${label}.` : 'Opened a group of choices.');
  }

  /** Announces that an item was chosen. */
  announceActivate(itemElement?: HTMLElement | null): void {
    const label = labelOf(itemElement);
    this.say(label ? `Chose ${label}.` : 'Chosen.');
  }

  private say(text: string): void {
    if (this.destroyed || !this.liveRegion) return;
    this.liveRegion.textContent = text;
  }

  /** Removes the overlay and live region and stops listening. */
  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.win.removeEventListener('resize', this.reposition);
    this.win.removeEventListener('scroll', this.reposition, true);
    if (this.frame !== null && typeof this.win.cancelAnimationFrame === 'function') {
      this.win.cancelAnimationFrame(this.frame);
    }
    this.frame = null;
    this.removeMarkers();
    this.focused = null;
    this.overlay?.remove();
    this.liveRegion?.remove();
    this.overlay = null;
    this.liveRegion = null;
    this.current = null;
  }

  /** Test and integration access to the created elements. */
  getOverlayElement(): HTMLElement | null {
    return this.overlay;
  }

  getLiveRegionElement(): HTMLElement | null {
    return this.liveRegion;
  }
}
