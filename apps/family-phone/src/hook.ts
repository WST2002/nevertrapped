import { installNeverTrappedHook } from '@nevertrapped/journeys/page-hook';
import type { ScanEngine } from '@nevertrapped/scan-core';
import { appEventLog, type AppEventLog } from './eventLog';

declare global {
  interface Window {
    __familyPhoneEvents?: AppEventLog;
  }
}

/**
 * Exposes the engine as `window.__neverTrapped` and the app events as
 * `window.__familyPhoneEvents`. Call once, after `engine.start()`.
 */
export function installFamilyPhoneHook(engine: ScanEngine): void {
  installNeverTrappedHook(engine);
  window.__familyPhoneEvents = appEventLog;
}
