import type { ReactNode, Ref } from 'react';
import { SwitchArea } from './SwitchArea';

export type ScreenName = 'start' | 'home' | 'settings';

export interface ScreenShellProps {
  screen: ScreenName;
  onSwitchPress: () => void;
  children: ReactNode;
  /** Lets the app read the real controls inside the Content_Area. */
  contentRef?: Ref<HTMLElement>;
}

export const DISCLAIMER = 'Monster Lab is a communication aid prototype demo.';

/** Content area (scrolls vertically) above the Switch_Area row. */
export function ScreenShell({ screen, onSwitchPress, children, contentRef }: ScreenShellProps) {
  return (
    <div className="shell" data-screen={screen}>
      <main className="content" ref={contentRef}>
        <p className="disclaimer">{DISCLAIMER}</p>
        {children}
      </main>
      <SwitchArea variant={screen === 'start' ? 'start' : 'bar'} onPress={onSwitchPress} />
    </div>
  );
}
