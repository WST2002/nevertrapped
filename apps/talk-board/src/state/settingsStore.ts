// Saved settings: scan speed and switch key only. There is no pause value here,
// so a pause choice can never be restored on the next visit.

export type SwitchKey = ' ' | 'Enter';

export interface Settings {
  scanSpeedMs: number;
  switchKey: SwitchKey;
}

export const DEFAULT_SETTINGS: Settings = { scanSpeedMs: 1000, switchKey: ' ' };
export const SPEED_STEP_MS = 200;
export const MIN_SPEED_MS = 600;
export const MAX_SPEED_MS = 3000;
export const STORAGE_KEY = 'nevertrapped.talk-board.settings.v1';

/** Nearest multiple of the step, kept within the allowed range. */
export function clampSpeedToStep(ms: number): number {
  const stepped = Math.round(ms / SPEED_STEP_MS) * SPEED_STEP_MS;
  return Math.min(MAX_SPEED_MS, Math.max(MIN_SPEED_MS, stepped));
}

/** Example: 1000 -> "1.0 seconds". */
export function formatSeconds(ms: number): string {
  return `${(ms / 1000).toFixed(1)} seconds`;
}

export function loadSettings(storage?: Pick<Storage, 'getItem'>): Settings {
  try {
    const store = storage ?? localStorage;
    const raw = store.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<Record<string, unknown>>;
    const speed =
      typeof parsed.scanSpeedMs === 'number' && Number.isFinite(parsed.scanSpeedMs)
        ? clampSpeedToStep(parsed.scanSpeedMs)
        : DEFAULT_SETTINGS.scanSpeedMs;
    const key: SwitchKey =
      parsed.switchKey === ' ' || parsed.switchKey === 'Enter'
        ? parsed.switchKey
        : DEFAULT_SETTINGS.switchKey;
    return { scanSpeedMs: speed, switchKey: key };
  } catch {
    // Unreadable storage: keep working with defaults for this visit.
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: Settings, storage?: Pick<Storage, 'setItem'>): void {
  try {
    const store = storage ?? localStorage;
    store.setItem(
      STORAGE_KEY,
      JSON.stringify({ scanSpeedMs: settings.scanSpeedMs, switchKey: settings.switchKey }),
    );
  } catch {
    // Unwritable storage: keep working for this visit.
  }
}
