import { useEffect, useRef, useState } from 'react';
import type { PointerEvent } from 'react';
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

export function switchKeyName(key: string): string {
  return key === ' ' ? 'SPACE' : key === 'Enter' ? 'ENTER' : key.toUpperCase();
}

export function barLabel(key: string, paused: boolean): string {
  if (paused) return 'Scanning is paused. Press to start again.';
  return `Tap here or press ${switchKeyName(key)}`;
}

export function startLabel(key: string): string {
  return `Press ${switchKeyName(key)} or tap here to start`;
}

/**
 * The big tap target. It is not a scan item: no tabIndex, no data-scan-id.
 * It acts on pointerdown and cancels the follow-up click, so one tap is one press.
 * The pressed flash is a class toggled on the element, so a press never
 * re-renders the screen.
 */
export function SwitchArea({ variant, onPress, engine = null }: SwitchAreaProps) {
  const start = variant === 'start';
  const key = engine?.getConfig().switchKey ?? ' ';
  const [paused, setPaused] = useState(() => !start && engine?.getState() === 'Paused');
  const ref = useRef<HTMLDivElement | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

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

  const handle = (e: PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    flash();
    onPress();
  };

  return (
    <div
      ref={ref}
      className={start ? 'switch-area switch-area-start' : 'switch-area'}
      data-testid="switch-area"
      data-variant={variant}
      onPointerDown={handle}
    >
      {start ? startLabel(key) : barLabel(key, paused)}
    </div>
  );
}
