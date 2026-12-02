/**
 * The page hook contract: `window.__neverTrapped`.
 *
 * An app (or a test fixture) installs it once, after creating its scan
 * engine. The journey runner reads the scan tree, the engine state and the
 * event log through it, and sets the scan speed. The runner never clicks.
 *
 * This file only imports types, so it is safe to bundle into a browser app.
 */
import type { ScanEngine } from '@nevertrapped/scan-core';

export interface NeverTrappedHook {
  getTree: ScanEngine['getTree'];
  getState: ScanEngine['getState'];
  getFocusId: ScanEngine['getFocusId'];
  getEvents: ScanEngine['getEvents'];
  setScanSpeed: ScanEngine['setScanSpeed'];
  getConfig: ScanEngine['getConfig'];
  isDialogOpen: ScanEngine['isDialogOpen'];
  /** Present only when the installer was given `getLastSpoken`. */
  getLastSpoken?: () => string | null;
}

export interface InstallHookOptions {
  /** The app's own accessor for the text it last sent to speech output. */
  getLastSpoken?: () => string | null;
}

declare global {
  interface Window {
    __neverTrapped?: NeverTrappedHook;
  }
}

/** Installs the hook on `window`. Call once, after the engine is created. */
export function installNeverTrappedHook(
  engine: ScanEngine,
  options: InstallHookOptions = {},
  win: Window = window,
): NeverTrappedHook {
  const hook: NeverTrappedHook = {
    getTree: engine.getTree.bind(engine),
    getState: engine.getState.bind(engine),
    getFocusId: engine.getFocusId.bind(engine),
    getEvents: engine.getEvents.bind(engine),
    setScanSpeed: engine.setScanSpeed.bind(engine),
    getConfig: engine.getConfig.bind(engine),
    isDialogOpen: engine.isDialogOpen.bind(engine),
  };
  if (options.getLastSpoken) hook.getLastSpoken = options.getLastSpoken;
  win.__neverTrapped = hook;
  return hook;
}