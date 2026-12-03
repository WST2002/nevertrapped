import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { MAX_SCAN_SPEED_MS, MIN_SCAN_SPEED_MS, type ScanEngine } from '@nevertrapped/scan-core';
import { ScanGroupView, type ScanItemView } from '../components/ScanGroupView';
import { loadSettings, saveSettings } from '../settings/settingsStore';

export type SwitchKeyChoice = ' ' | 'Enter';

/** How much one "Faster" or "Slower" choice changes the scan speed. */
export const SPEED_STEP_MS = 200;
export const SAVED_TEXT = 'Saved.';

export function formatSeconds(ms: number): string {
  return `${(ms / 1000).toFixed(1)} seconds`;
}

/** Under the call link: which link works with one switch, and that the other person opens it first to start the call. */
export function callLinkHint(contactName: string): string {
  const who = contactName.trim() || 'The other person';
  return `Use a link that joins straight away. ${who} opens the same link first and signs in, so the call can start.`;
}

function clampSpeed(ms: number): number {
  return Math.min(MAX_SCAN_SPEED_MS, Math.max(MIN_SCAN_SPEED_MS, ms));
}

/**
 * Typing in a text field must never count as a switch press. The engine
 * listens on `document`, so the keys stop here and the field types normally.
 */
function keepKeysInField(e: KeyboardEvent<HTMLInputElement>): void {
  e.stopPropagation();
}

export interface SettingsScreenProps {
  engine: ScanEngine;
  goHome: () => void;
  /** Called after Save when the Switch_Key changed, so the app can use the new key. */
  onSwitchKeyChange?: (key: SwitchKeyChoice) => void;
  /** Pauses scanning now. The first press afterwards only resumes. */
  onPauseScanning?: () => void;
}

/**
 * The Settings_Screen. The three text fields are plain inputs outside every
 * scan group, so they are never scanned. Scanned items: Home, Scan_Speed,
 * Switch_Key, pause, and Save (plus the engine's own Back and Pause items).
 */
export function SettingsScreen({ engine, goHome, onSwitchKeyChange, onPauseScanning }: SettingsScreenProps) {
  const [initial] = useState(() => loadSettings());
  const [contactName, setContactName] = useState(initial.contactName);
  const [phoneNumber, setPhoneNumber] = useState(initial.phoneNumber);
  const [callLink, setCallLink] = useState(initial.callLink);
  const [speedMs, setSpeedMs] = useState(initial.scanSpeedMs);
  const [switchKey, setSwitchKey] = useState<SwitchKeyChoice>(initial.switchKey);
  const [saved, setSaved] = useState(false);
  const savedRef = useRef<HTMLParagraphElement | null>(null);

  // The note sits below Save, which is the last control: scroll it above the switch bar.
  useEffect(() => {
    if (saved) savedRef.current?.scrollIntoView?.({ block: 'nearest' });
  }, [saved]);

  const change = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setSaved(false);
  };
  const setSpeed = change(setSpeedMs);
  const setKey = change(setSwitchKey);

  const onSave = () => {
    const previous = loadSettings();
    const speed = clampSpeed(speedMs);
    saveSettings({ ...previous, contactName, phoneNumber, callLink, scanSpeedMs: speed, switchKey });
    // Speed only changes the timing, never the scan order.
    engine.setScanSpeed(speed);
    setSpeedMs(speed);
    setSaved(true);
    if (switchKey !== previous.switchKey) onSwitchKeyChange?.(switchKey);
  };

  const mark = (key: SwitchKeyChoice, name: string) => (switchKey === key ? `${name} (chosen)` : name);

  const homeItems: ScanItemView[] = [{ id: 'home', label: 'Home', onSelect: goHome }];
  const speedItems: ScanItemView[] = [
    { id: 'faster', label: 'Faster scanning', onSelect: () => setSpeed(clampSpeed(speedMs - SPEED_STEP_MS)) },
    { id: 'slower', label: 'Slower scanning', onSelect: () => setSpeed(clampSpeed(speedMs + SPEED_STEP_MS)) },
  ];
  const keyItems: ScanItemView[] = [
    { id: 'key-space', label: mark(' ', 'Use the Space key'), onSelect: () => setKey(' ') },
    { id: 'key-enter', label: mark('Enter', 'Use the Enter key'), onSelect: () => setKey('Enter') },
    { id: 'pause-scanning', label: 'Pause scanning now', onSelect: () => onPauseScanning?.() },
  ];
  const saveItems: ScanItemView[] = [{ id: 'save', label: 'Save', onSelect: onSave }];

  return (
    <>
      <h1>Settings</h1>
      <ScanGroupView id="main" items={homeItems} />
      <div className="settings-fields">
        <label className="settings-field">
          Name
          <input
            type="text"
            name="contactName"
            value={contactName}
            onChange={(e) => change(setContactName)(e.target.value)}
            onKeyDown={keepKeysInField}
            onKeyUp={keepKeysInField}
          />
        </label>
        <label className="settings-field">
          Phone number
          <input
            type="tel"
            name="phoneNumber"
            value={phoneNumber}
            onChange={(e) => change(setPhoneNumber)(e.target.value)}
            onKeyDown={keepKeysInField}
            onKeyUp={keepKeysInField}
          />
        </label>
        <label className="settings-field">
          Video call link
          <input
            type="text"
            name="callLink"
            aria-describedby="call-link-hint"
            value={callLink}
            onChange={(e) => change(setCallLink)(e.target.value)}
            onKeyDown={keepKeysInField}
            onKeyUp={keepKeysInField}
          />
        </label>
        <p className="settings-hint" id="call-link-hint">
          {callLinkHint(contactName)}
        </p>
      </div>
      <ScanGroupView id="speed" label={`Scan speed: ${formatSeconds(speedMs)}`} items={speedItems} />
      <ScanGroupView id="options" label="Switch key and pause" items={keyItems} />
      <ScanGroupView id="save" items={saveItems} />
      {saved ? (
        <p data-testid="saved-note" ref={savedRef}>
          {SAVED_TEXT}
        </p>
      ) : null}
    </>
  );
}
