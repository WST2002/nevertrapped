// Saved settings for Family Phone. Stored in localStorage as one JSON object.
// Pattern copied from Talk Board's settings store (no import from it).
import { MAX_SCAN_SPEED_MS, MIN_SCAN_SPEED_MS } from '@nevertrapped/scan-core';

export interface FamilySettings {
  contactName: string;
  phoneNumber: string;
  callLink: string;
  scanSpeedMs: number; // kept within [MIN_SCAN_SPEED_MS, MAX_SCAN_SPEED_MS]
  switchKey: ' ' | 'Enter';
  pauseOnStart: boolean;
}

export const DEFAULT_SETTINGS: FamilySettings = {
  contactName: 'Family',
  phoneNumber: '',
  callLink: '',
  scanSpeedMs: 1000,
  switchKey: ' ',
  pauseOnStart: false,
};

export const STORAGE_KEY = 'family-phone:settings';

function clampSpeed(value: unknown): number {
  const n =
    typeof value === 'number' && Number.isFinite(value) ? value : DEFAULT_SETTINGS.scanSpeedMs;
  return Math.min(MAX_SCAN_SPEED_MS, Math.max(MIN_SCAN_SPEED_MS, n));
}

/** Never throws. Missing, corrupt or wrongly typed fields fall back to defaults. */
export function loadSettings(storage?: Pick<Storage, 'getItem'>): FamilySettings {
  try {
    const store = storage ?? localStorage;
    const raw = store.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return { ...DEFAULT_SETTINGS };
    const p = parsed as Record<string, unknown>;
    return {
      contactName: typeof p.contactName === 'string' ? p.contactName : DEFAULT_SETTINGS.contactName,
      phoneNumber: typeof p.phoneNumber === 'string' ? p.phoneNumber : DEFAULT_SETTINGS.phoneNumber,
      callLink: typeof p.callLink === 'string' ? p.callLink : DEFAULT_SETTINGS.callLink,
      scanSpeedMs: clampSpeed(p.scanSpeedMs),
      switchKey: p.switchKey === 'Enter' ? 'Enter' : ' ',
      pauseOnStart: p.pauseOnStart === true,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

/** Never throws. Clamps the scan speed before writing. */
export function saveSettings(settings: FamilySettings, storage?: Pick<Storage, 'setItem'>): void {
  try {
    const store = storage ?? localStorage;
    store.setItem(
      STORAGE_KEY,
      JSON.stringify({ ...settings, scanSpeedMs: clampSpeed(settings.scanSpeedMs) }),
    );
  } catch {
    // Unwritable storage: keep working for this visit.
  }
}
