import type { PointerEvent } from 'react';

export interface SwitchAreaProps {
  variant: 'start' | 'bar';
  /** Called once per tap. */
  onPress: () => void;
  /** Words on the bar. Defaults to the start or bar wording. */
  text?: string;
}

/**
 * The big tap target. It is not a scan item: no tabIndex, no data-scan-id.
 * It acts on pointerdown and cancels the follow-up click, so one tap is one press.
 */
export function SwitchArea({ variant, onPress, text }: SwitchAreaProps) {
  const handle = (e: PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    onPress();
  };
  return (
    <div className="switch-area" data-testid="switch-area" data-variant={variant} onPointerDown={handle}>
      {text ?? (variant === 'start' ? 'Press SPACE to start' : 'Tap here')}
    </div>
  );
}
