import { useEffect, useRef, useState } from 'react';
import type { ScanEngine } from '@nevertrapped/scan-core';

export interface SwitchAreaProps {
  engine: ScanEngine;
  /** True on the start screen: a taller bar with the start wording. */
  start?: boolean;
}

/** How long the pressed flash stays on. At least 150 ms so it can be seen. */
export const FLASH_MS = 200;

export function switchKeyName(key: string): string {
  return key === ' ' ? 'SPACE' : key === 'Enter' ? 'ENTER' : key.toUpperCase();
}

/** A touch screen has no key to name, so the bar only says "Tap here". */
export function barLabel(key: string, paused: boolean, touch = false): string {
  if (paused) return 'Scanning is paused. Press to start again.';
  return touch ? 'Tap here' : `Press ${switchKeyName(key)} or tap here`;
}

export function startLabel(key: string, touch = false): string {
  return touch ? 'Tap here to start' : `Press ${switchKeyName(key)} or tap here to start`;
}

function keepFocus(e: { preventDefault: () => void }): void {
  e.preventDefault();
}

function isTouchScreen(): boolean {
  return window.matchMedia?.('(pointer: coarse)').matches ?? false;
}

/**
 * The big tap bar at the bottom of every screen and dialog.
 * It is not a scan item: no tabIndex, no data-scan-id, and it is never
 * placed inside a scan group. A click calls engine.press(), the same
 * Press_Handler the Switch_Key uses. Height (min-height: 20vh) is set in CSS.
 * Pressing down on the bar never moves focus, so a tap keeps the highlighted
 * button's fill instead of leaving only its ring.
 */
export function SwitchArea({ engine, start = false }: SwitchAreaProps) {
  const key = engine.getConfig().switchKey;
  const [paused, setPaused] = useState(() => engine.getState() === 'Paused');
  const [pressed, setPressed] = useState(false);
  const [touch] = useState(isTouchScreen);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flash = () => {
    if (timer.current !== null) clearTimeout(timer.current);
    setPressed(true);
    timer.current = setTimeout(() => {
      timer.current = null;
      setPressed(false);
    }, FLASH_MS);
  };

  useEffect(() => {
    setPaused(engine.getState() === 'Paused');
    const off = engine.onEvent(() => setPaused(engine.getState() === 'Paused'));
    const onKey = (e: KeyboardEvent) => {
      if (e.key === key && !e.repeat) flash();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      off();
      document.removeEventListener('keydown', onKey);
      if (timer.current !== null) clearTimeout(timer.current);
    };
  }, [engine, key]);

  const text = start ? startLabel(key, touch) : barLabel(key, paused, touch);
  const classes = ['switch-area'];
  if (start) classes.push('switch-area-start');
  if (pressed) classes.push('is-pressed');

  return (
    <div
      className={classes.join(' ')}
      role="button"
      aria-label="Press"
      data-testid="switch-area"
      onPointerDown={keepFocus}
      onMouseDown={keepFocus}
      onClick={() => {
        flash();
        engine.press();
      }}
    >
      {text}
    </div>
  );
}
