import type { ReactNode, Ref } from 'react';
import { SwitchArea } from './SwitchArea';

export type ScreenName = 'start' | 'home' | 'settings';

export interface ScreenShellProps {
  screen: ScreenName;
  onSwitchPress: () => void;
  children: ReactNode;
  /** Lets the app read the real controls inside the Content_Area. */
  contentRef?: Ref<HTMLElement>;
  /** Words on the Switch_Area bar. */
  switchText?: string;
}

/** Required wording (spec: Monster Lab requirement 11.8). */
export const DISCLAIMER = 'Monster Lab is a communication aid prototype demo.';
/** Who the page is for. */
export const AUDIENCE = 'It is made for developers. It is not a medical device.';

/** Content area (scrolls vertically) above the Switch_Area row. */
export function ScreenShell({ screen, onSwitchPress, children, contentRef, switchText }: ScreenShellProps) {
  return (
    <div className="shell" data-screen={screen}>
      <main className="content" ref={contentRef}>
        <p className="disclaimer">
          <span>{DISCLAIMER}</span> <span>{AUDIENCE}</span>
        </p>
        {children}
      </main>
      <SwitchArea variant={screen === 'start' ? 'start' : 'bar'} onPress={onSwitchPress} text={switchText} />
    </div>
  );
}
