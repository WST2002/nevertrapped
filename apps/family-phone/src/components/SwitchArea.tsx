import type { ScanEngine } from '@nevertrapped/scan-core';

export interface SwitchAreaProps {
  engine: ScanEngine;
}

/**
 * The big tap bar at the bottom of every screen and dialog.
 * It is not a scan item: no tabIndex, no data-scan-id, and it is never
 * placed inside a scan group. A click calls engine.press(), the same
 * Press_Handler the Switch_Key uses. Height (min-height: 20vh) is set in CSS.
 */
export function SwitchArea({ engine }: SwitchAreaProps) {
  return (
    <div
      className="switch-area"
      role="button"
      aria-label="Press"
      data-testid="switch-area"
      onClick={() => engine.press()}
    >
      Tap here
    </div>
  );
}
