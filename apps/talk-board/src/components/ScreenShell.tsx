import type { ReactNode, Ref } from 'react';
import type { ScanEngine } from '@nevertrapped/scan-core';
import { SwitchArea } from './SwitchArea';

export type ScreenName = 'start' | 'home' | 'settings';

export interface ScreenShellProps {
  screen: ScreenName;
  onSwitchPress: () => void;
  children: ReactNode;
  /** Lets the app read the real controls inside the Content_Area. */
  contentRef?: Ref<HTMLElement>;
  /** The scan engine, so the bar can name the switch key and show the paused state. */
  engine?: ScanEngine | null;
}

/** Content area (scrolls vertically) above the Switch_Area row. */
export function ScreenShell({ screen, onSwitchPress, children, contentRef, engine }: ScreenShellProps) {
  return (
    <div className="shell" data-screen={screen}>
      <main className="content" ref={contentRef}>{children}</main>
      <SwitchArea variant={screen === 'start' ? 'start' : 'bar'} onPress={onSwitchPress} engine={engine} />
    </div>
  );
}
