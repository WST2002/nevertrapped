import type { ReactNode, Ref } from 'react';
import type { ScanEngine } from '@nevertrapped/scan-core';
import { SwitchArea } from './SwitchArea';

export type ScreenName = 'start' | 'home' | 'call-screen' | 'music' | 'emergency' | 'settings';

export interface ScreenShellProps {
  screen: ScreenName;
  engine: ScanEngine;
  children: ReactNode;
  /** Lets the app read the real controls inside the content area. */
  contentRef?: Ref<HTMLElement>;
  /** True while a dialog is open: the dialog then shows the one Switch_Area. */
  hideSwitchArea?: boolean;
}

/** Screen content, then one Switch_Area outside every scan group. */
export function ScreenShell({ screen, engine, children, contentRef, hideSwitchArea }: ScreenShellProps) {
  return (
    <div className="shell" data-screen={screen}>
      <main className="screen" ref={contentRef}>
        {children}
      </main>
      {hideSwitchArea ? null : <SwitchArea engine={engine} start={screen === 'start'} />}
    </div>
  );
}
