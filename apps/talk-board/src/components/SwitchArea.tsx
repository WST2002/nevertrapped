import { useEffect, useRef, useState } from 'react';
import type { PointerEvent, TouchEvent } from 'react';
import type { ScanEngine } from '@nevertrapped/scan-core';

export interface SwitchAreaProps {
  variant: 'start' | 'bar';
  /** Called once per tap. */
  onPress: () => void;
  /** Lets the labels follow the switch key and the paused state. Without it: SPACE, not paused. */
  engine?: ScanEngine | null;
}

/** How long the pressed flash stays on. At least 150 ms so it can be seen. */
export const FLASH_MS = 200;

/** How long after a tap a click from the same finger is still ignored. */
export const GHOST_CLICK_MS = 800;

export function switchKeyName(key: string): string {
  return key === ' ' ? 'SPACE' : key === 'Enter' ? 'ENTER' : key.toUpperCase();
}

/** A touch-only screen (a phone or tablet) has no key to press, so its labels only say "Tap". */
export function barLabel(key: string, paused: boolean, touchOnly = false): string {
  if (paused) return 'Scanning is paused. Press to start again.';
  return touchOnly ? 'Tap here' : `Tap here or press ${switchKeyName(key)}`;
}

export function startLabel(key: string, touchOnly = false): string {
  return touchOnly ? 'Tap here to start' : `Press ${switchKeyName(key)} or tap here to start`;
}

const COARSE_POINTER = '(pointer: coarse)';

function isTouchOnly(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia(COARSE_POINTER).matches;
}

/**
 * The big tap target. It is not a scan item: no tabIndex, no data-scan-id.
 * It acts on pointerdown only, so one tap is one press. A press can change the
 * screen under the finger, so the touch end is cancelled and, for a short
 * moment, a real click outside the bar is dropped: the tile that appears where
 * the finger lifts is never chosen by mistake. The scanner's own clicks are
 * not real (untrusted) clicks, so they always go through.
 * The pressed flash is a class toggled on the element, so a press never
 * re-renders the screen.
 */
export function SwitchArea({ variant, onPress, engine = null }: SwitchAreaProps) {
  const start = variant === 'start';
  const key = engine?.getConfig().switchKey ?? ' ';
  const [paused, setPaused] = useState(() => !start && engine?.getState() === 'Paused');
  const ref = useRef<HTMLDivElement | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ghostUntil = useRef(0);
  const [touchOnly, setTouchOnly] = useState(isTouchOnly);

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia(COARSE_POINTER);
    const update = () => setTouchOnly(query.matches);
    query.addEventListener?.('change', update);
    return () => query.removeEventListener?.('change', update);
  }, []);

  const flash = () => {
    const el = ref.current;
    if (!el) return;
    if (timer.current !== null) clearTimeout(timer.current);
    el.classList.add('is-pressed');
    timer.current = setTimeout(() => {
      timer.current = null;
      el.classList.remove('is-pressed');
    }, FLASH_MS);
  };

  // The start label does not show the paused state, so only the bar follows it.
  useEffect(() => {
    if (start || !engine) return;
    setPaused(engine.getState() === 'Paused');
    return engine.onEvent(() => setPaused(engine.getState() === 'Paused'));
  }, [engine, start]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === key && !e.repeat) flash();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      if (timer.current !== null) clearTimeout(timer.current);
    };
  }, [key]);

  useEffect(() => {
    const dropGhostClick = (e: MouseEvent) => {
      if (!e.isTrusted || Date.now() > ghostUntil.current) return;
      if (ref.current && e.target instanceof Node && ref.current.contains(e.target)) return;
      ghostUntil.current = 0;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener('click', dropGhostClick, true);
    return () => window.removeEventListener('click', dropGhostClick, true);
  }, []);

  const handle = (e: PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    flash();
    onPress();
    ghostUntil.current = Date.now() + GHOST_CLICK_MS;
  };

  const endTouch = (e: TouchEvent<HTMLDivElement>) => {
    if (e.cancelable) e.preventDefault();
  };

  return (
    <div
      ref={ref}
      className={start ? 'switch-area switch-area-start' : 'switch-area'}
      data-testid="switch-area"
      data-variant={variant}
      onPointerDown={handle}
      onTouchEnd={endTouch}
    >
      {start ? startLabel(key, touchOnly) : barLabel(key, paused, touchOnly)}
    </div>
  );
}
