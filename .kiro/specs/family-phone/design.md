# Design Document

## Overview

Family_Phone is a static Vite + React + TypeScript app at `apps/family-phone/` (package `@nevertrapped/family-phone`). It is the second app built on the `@nevertrapped/scan-core` engine, after Talk Board, and shares no code or dependency with `apps/talk-board`. It offers three actions from a Home_Screen — start a video call, play calm music, show an emergency contact — plus a Settings_Screen for a family member to configure the contact details and scanning options.

The app follows the same shape as the `packages/journeys/test/fixtures/*` sample pages: build a plain DOM tree with React, describe it to scan-core as a `ScanTreeSpec` with `data-scan-id` on every real control, call `engine.setTree(...)` / `engine.start()`, and install the journeys page hook. Every screen and dialog also renders a Switch_Area, a fixed bottom bar outside every `ScanGroup`, so touch/mouse users always have a press affordance.

## Architecture

Family_Phone is a client-only, single-page React app driven entirely by `@nevertrapped/scan-core`'s `ScanEngine`. There is no server and no router library: a small `App.tsx` state machine (`screen: 'start' | 'home' | 'call-screen' | 'music' | 'emergency' | 'settings'`, plus a boolean "call dialog open") decides which screen component is mounted and calls `engine.setTree(...)` (or `engine.openDialog`/`closeDialog` for the Call_Dialog) whenever it changes. Each mounted screen component is responsible for its own `ScanTreeSpec`, its own Switch_Area, and any screen-specific side effects (starting/stopping Calm_Music, recording App_Event_Log entries). The engine, the Settings_Store, and the App_Event_Log are the only pieces of shared state; everything else is local component state or derived from the current screen.

```
index.html → main.tsx
  creates ScanEngine (switchKey from Settings_Store)
  engine.start()
  installFamilyPhoneHook(engine)
  renders <App engine={engine} />

App.tsx
  owns: current screen id, settings (from Settings_Store), call-dialog-open flag
  on screen change: engine.setTree(screenSpec) or engine.openDialog/closeDialog
  renders the active screen component, which renders its own <SwitchArea/>
```

This mirrors the shape already used by every fixture under `packages/journeys/test/fixtures/*/main.ts`: build DOM, describe a `ScanTreeSpec`, call `setTree`/`start`, install the hook — Family_Phone is the same pattern expressed as React components instead of raw DOM calls, with one `ScanEngine` instance for the lifetime of the app (created once in `main.tsx`, never recreated on screen changes).

## Package layout

```
apps/family-phone/
  package.json              name: "@nevertrapped/family-phone"
  index.html
  vite.config.ts
  tsconfig.json
  vitest.config.ts
  journeys/
    start-a-video-call.json
    play-and-stop-calm-music.json
    show-emergency-contact-and-go-home.json
  src/
    main.tsx                 React root, installs the hook after engine.start()
    App.tsx                   screen router + ScanEngine lifecycle
    engine/
      useScanEngine.ts        creates/destroys the ScanEngine, exposes it via context
      pressHandler.ts         App-level Press_Handler wrapper (resume guard, Switch_Area)
    screens/
      StartScreen.tsx
      HomeScreen.tsx
      CallDialog.tsx
      CallScreen.tsx
      MusicScreen.tsx
      EmergencyScreen.tsx
      SettingsScreen.tsx
    components/
      SwitchArea.tsx
      ScanGroupView.tsx        thin wrapper that registers a group+items with the tree builder
    audio/
      calmMusic.ts             Web Audio calm-music module
    settings/
      settingsStore.ts         load/save/clamp, localStorage
      types.ts                 FamilySettings type + defaults
    eventLog/
      appEvents.ts              App_Event_Log: push/read, wired into the Page_Hook
    hook.ts                    installNeverTrappedHook wiring + getLastSpoken-style extra accessor
  test/
    unit/                      Vitest + Testing Library
    property/                  Vitest + fast-check
```

`apps/` does not exist yet in the workspace. `package.json`'s `workspaces` field is already `["packages/*", "apps/*"]`, so creating `apps/family-phone/package.json` is enough for npm workspaces to pick it up — no root config change needed. `apps/family-phone/tsconfig.json` extends `../../tsconfig.base.json` the same way `packages/journeys/tsconfig.json` does, adding `"jsx": "react-jsx"` and DOM lib (already present in the base). `vite.config.ts` is a plain `@vitejs/plugin-react` static build with no server-side code, `base: './'` so `dist` is host-root-agnostic. `vitest.config.ts` mirrors `packages/scan-core/vitest.config.ts`: `environment: 'jsdom'`, `include: ['test/**/*.test.ts', 'test/**/*.test.tsx']`.

Dependencies: `@nevertrapped/scan-core` and `@nevertrapped/journeys` (for `@nevertrapped/journeys/page-hook`) as workspace deps (`"*"`, resolved by npm workspaces), `react`/`react-dom`. Dev deps: `vite`, `@vitejs/plugin-react`, `vitest`, `jsdom`, `@testing-library/react`, `@testing-library/user-event`, `fast-check`, `typescript`.

## Components and Interfaces

| Component / module | Responsibility |
|---|---|
| `main.tsx` | Creates the single `ScanEngine`, starts it, installs the Page_Hook, mounts `App` |
| `App.tsx` | Screen router; owns `FamilySettings` state; calls `setTree`/`openDialog`/`closeDialog` |
| `StartScreen.tsx` | "Press SPACE to start"; its own tiny home tree |
| `HomeScreen.tsx` | The four-item/one-settings-group tree; renders Switch_Area |
| `CallDialog.tsx` | Built and opened via `engine.openDialog`; renders Switch_Area |
| `CallScreen.tsx` | "Opening video call with `<Contact_Name>`..."; calls `window.open`; renders Switch_Area |
| `MusicScreen.tsx` | Starts/stops Calm_Music; renders Switch_Area |
| `EmergencyScreen.tsx` | Shows contact/phone or fallback; renders Switch_Area |
| `SettingsScreen.tsx` | Edits `FamilySettings`; Save calls `settingsStore.saveSettings` |
| `components/SwitchArea.tsx` | The one bottom-bar component every screen/dialog renders |
| `components/ScanGroupView.tsx` | Thin helper that collects refs into a `ScanGroupSpec` |
| `engine/pressHandler.ts` | Exposes `engine.press` as the single Press_Handler for Switch_Area clicks |
| `audio/calmMusic.ts` | `isWebAudioAvailable`, `startCalmMusic` → `CalmMusicHandle` |
| `settings/settingsStore.ts` | `loadSettings`, `saveSettings`, clamping, defaults |
| `eventLog/appEvents.ts` | `createAppEventLog` → `record`, `getEvents` |
| `hook.ts` | `installFamilyPhoneHook(engine)`, wires journeys' `installNeverTrappedHook` |

### Key interfaces

```ts
// engine/pressHandler.ts
export function createPressHandler(engine: ScanEngine): () => void;

// audio/calmMusic.ts
export interface CalmMusicHandle { stop(): void }
export function isWebAudioAvailable(): boolean;
export function startCalmMusic(): CalmMusicHandle;

// settings/settingsStore.ts
export function loadSettings(storage?: Storage): FamilySettings;
export function saveSettings(settings: FamilySettings, storage?: Storage): void;

// eventLog/appEvents.ts
export interface AppEvent { seq: number; t: number; text: string }
export function createAppEventLog(): { record(text: string): void; getEvents(): AppEvent[] };

// hook.ts
export function installFamilyPhoneHook(engine: ScanEngine): void;
```

## Data Models

```ts
// settings/types.ts
export interface FamilySettings {
  contactName: string;
  phoneNumber: string;
  callLink: string;
  scanSpeedMs: number;        // clamped to [MIN_SCAN_SPEED_MS, MAX_SCAN_SPEED_MS] from scan-core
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
```

```ts
// eventLog/appEvents.ts
export interface AppEvent {
  seq: number;    // monotonic, 0-based
  t: number;      // performance.now() at record time
  text: string;   // the exact text also rendered on screen
}
```

Family_Phone introduces no other persisted or transmitted data shape: the only externally visible state is `FamilySettings` (in `localStorage`, key `"family-phone:settings"`) and the scan-core `ScanTreeSpec`/`ScanRoot` structures already defined in `packages/scan-core/src/tree.ts`, which Family_Phone builds per screen but does not extend.

## Screen and dialog trees

Every screen/dialog builds one `ScanTreeSpec` (from `@nevertrapped/scan-core`) with `screenId`, `isHome` only for the Home_Screen (and for the Start_Screen, which has its own tiny tree), and one or more `ScanGroupSpec`s. Scan-core appends a Pause item to the first group and a Back item to every group automatically; the Home item is supplied by the app wherever `isHome` is not true.

Group and item ids are short, stable local ids; scan-core turns them into `groupId/localId`. `data-scan-id` on each control's DOM element is set to that same local id (the convention used throughout `packages/journeys/test/fixtures/*`), so the journey runner's `findOnPageJs`/`resolveTarget` can find controls by id or by visible label.

```
Start_Screen            screenId: "start", isHome: true
  group "main"
    item "start"   (kind: action — "Press SPACE to start" text, whole screen area is one big control)
                    -- no Home item needed; isHome: true

Home_Screen              screenId: "home", isHome: true
  group "actions"
    item "call"     (action) "Video call family"
    item "music"    (action) "Calm music"
    item "emergency"(action) "Emergency contact"
  group "settings"
    item "settings" (action) "Settings"

Call_Dialog (opened via engine.openDialog)   screenId: "call-dialog"
  group "main"
    item "call-now" (action) "Call now"        -- only when Call_Link is stored
                                                -- Back item is added by scan-core either way

Call_Screen               screenId: "call", isHome: false
  group "main"
    item "home"     (kind: "home") hidden element or a visible "Home" control
                                                -- Back item added by scan-core

Music_Screen               screenId: "music", isHome: false
  group "main"
    item "home"     (kind: "home")
    item "play-stop" (action) "Stop" / "Play" -- before Back, per Requirement 5.2 and 5.3a

Emergency_Screen            screenId: "emergency", isHome: false
  group "main"
    item "home"     (kind: "home")
    item "call-tel" (action) tel: link          -- only when Phone_Number is stored

Settings_Screen             screenId: "settings", isHome: false
  group "main"
    item "home"     (kind: "home")
  group "options"
    item "scan-speed" (action) opens/steps Scan_Speed
    item "switch-key" (action) toggles Space/Enter
    item "pause"      (action) pause toggle
  group "save"
    item "save"      (action) "Save"
                                                -- Save/Back are the only items scanned for the
                                                -- fields group; the three text <input>s are never
                                                -- passed into any ScanGroupSpec (Requirement 7.4)
```

The Call_Dialog is opened with `engine.openDialog(spec)` rather than `setTree`, so scan-core's dialog snapshot/restore mechanism satisfies Requirement 4.6 ("closing the dialog returns focus to the Video call item") and the dialog-focus invariant for free — this does not need app-level code, only calling `openDialog`/`closeDialog` (via the Back item, which scan-core already treats specially when `isDialogOpen()`).

The Call_Screen, Music_Screen, Emergency_Screen and Settings_Screen are not dialogs — they are full-tree replacements installed with `setTree`, so each must supply its own eligible `home` item in its first group (scan-core's `HomeMissingError` enforces this at build time, which is the mechanism backing Requirement 8.1/8.2 "Route_Home from every screen").

## Press_Handler

A single function is the only place a press is accepted, for both the Switch_Key and the Switch_Area:

```ts
// src/engine/pressHandler.ts
export interface PressHandlerDeps {
  engine: ScanEngine;
  justResumedRef: { current: boolean };
}

/** The one function both the key listener and the Switch_Area call. */
export function handlePress({ engine, justResumedRef }: PressHandlerDeps): void {
  if (engine.getState() === 'Paused') {
    engine.resume();
    justResumedRef.current = true;
    return;
  }
  engine.press();
}
```

scan-core's own `PressHandler` (in `packages/scan-core/src/input.ts`) already does the keydown/debounce/repeat-filtering work and calls a single `onPress` callback once per accepted key press — Requirement 2.3 (ignore key repeat) and "Space never scrolls" (2.4) are already guaranteed by that class and by scan-core's `ScanEngine.start()` wiring (`packages/scan-core/src/index.ts`), which constructs its own internal `PressHandler` from `getConfig().switchKey`. Family_Phone does not re-implement key handling: it configures `switchKey` from the stored setting (`' '` or `'Enter'`) when constructing the engine, and the app-level `handlePress` above is wired as the engine's internal `onPress` is not directly reachable from outside — instead the app calls `engine.press()` itself is avoided; the design uses the *public* surface scan-core actually exposes:

- The engine built by `new ScanEngine({ switchKey, scanSpeedMs, ... })` already attaches its own key listener in `start()` and calls its *own* private press handling, which already does the "first press after pause only resumes" check (`engine.press()`'s `case 'Paused': this.resume(); return;` in `packages/scan-core/src/engine.ts`). So the pause-resume guard described in Requirement 3.4 is **already implemented inside scan-core's `press()`** — a Paused engine's next `press()` call always calls `resume()` and returns, never falling through to select an item in the same call. Family_Phone's app-level `Press_Handler` therefore has one job scan-core does not do: routing a Switch_Area tap into the *same* `engine.press()` call that the key listener triggers, since the Switch_Area is plain DOM outside scan-core's own listener target (`document`).

Revised, minimal design:

```ts
// src/engine/pressHandler.ts
/** The one function both the key listener and the Switch_Area call. */
export function createPressHandler(engine: ScanEngine) {
  return function handlePress(): void {
    engine.press();
  };
}
```

- The Switch_Key path: scan-core's internal `PressHandler` already listens on `document` and calls the engine's private press logic directly; Family_Phone does not attach a second key listener. `switchKey`/`extraSwitchKey` are passed into `new ScanEngine({ switchKey: settings.switchKey })` so Space or Enter is accepted per Requirement 2.5, and `extraSwitchKey` is left unset (only one key is ever active, matching "the default is Space" / "either Space or Enter").
- The Switch_Area path: `SwitchArea.tsx`'s `onPointerUp`/`onClick` calls the *same* `handlePress` function — `createPressHandler(engine)` — which calls `engine.press()`. Because `engine.press()` is the single public entry point scan-core exposes for "one accepted press", and its `Paused` branch always resumes-only, the pause-guard (Requirement 3.4) holds automatically for the Switch_Area too, with no extra app-level flag needed. This resolves the open question: **no app-level wrapper or state flag is needed for the pause guard** — `ScanEngine.press()` already is that wrapper. The one piece of app wiring is making sure Switch_Area taps call `engine.press()` directly (not `document`'s key event path), which is just: `<div className="switch-area" onClick={handlePress} />` where `handlePress = engine.press.bind(engine)` (optionally wrapped to ignore taps while `engine.getState() === 'PostActivate'`, matching "one press selects at most one item").

```ts
// src/components/SwitchArea.tsx
export function SwitchArea({ engine }: { engine: ScanEngine }): JSX.Element {
  return (
    <div
      className="switch-area"
      role="button"
      aria-label="Press"
      data-testid="switch-area"
      onClick={() => engine.press()}
    />
  );
}
```

Every screen/dialog component renders exactly one `<SwitchArea engine={engine} />`, always as a sibling of the screen's groups, never inside a `ScanGroupSpec`/`ScanItemSpec` passed to `setTree`/`openDialog` (Requirement 2.8).

## Switch_Area layout

```css
.switch-area {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  min-height: 20vh;
  width: 100%;
  /* high-contrast, large target; never hides page content because page
     content has matching bottom padding, see below */
}

.screen {
  padding-bottom: max(20vh, 160px); /* keeps content clear of the fixed bar: Req 9.7 */
}
```

`min-height: 20vh` satisfies Requirement 2.7 directly (CSS `vh` is always a true percentage of the current viewport height, so this holds at every viewport width/height per Requirement 9.8). Every screen component wraps its content in a `.screen` container with matching bottom padding so the Switch_Area never covers content (Requirement 9.7). The Switch_Area markup is emitted once per screen/dialog component (`StartScreen`, `HomeScreen`, `CallDialog`, `CallScreen`, `MusicScreen`, `EmergencyScreen`, `SettingsScreen` each render it), satisfying "on every screen and dialog" (Requirement 2.6) by construction rather than by a shared layout — because the Call_Dialog is a dialog overlay rendered while the Home_Screen is still mounted underneath, its own Switch_Area is the one on top (z-index above the dialog content, below none).

## Pause handling

As established above, the pause-guard requirement (3.4/3.5) is satisfied by scan-core's existing `ScanEngine.press()`:

```ts
// packages/scan-core/src/engine.ts (existing, unmodified)
press(): void {
  if (this.destroyed || !this.started || !this.tree) return;
  switch (this.state) {
    case 'Paused':
      this.resume();      // <-- first press after pause: resume only, never selects
      return;
    case 'PostActivate':
      return;              // <-- a press during the post-activate delay is dropped (Req 8.5)
    case 'ScanningGroups':
      this.enterGroup();
      return;
    case 'ScanningItems':
      this.pressItem();    // <-- second press after resume: selects normally
      return;
  }
}
```

No app-level wrapper, flag, or re-implementation is needed: Family_Phone's `Press_Handler` is exactly `engine.press` called from two input sources (scan-core's own internal key listener, and the Switch_Area's click handler calling `engine.press()` directly). The only app responsibility is never calling any *other* engine method (such as `advance()` or reaching into `pressItem` internals) from a UI event — every control, including the Pause toggle in Settings, calls `engine.pause()` / relies on the user's next press to resume, matching the documented contract in `packages/scan-core/README.md`.

## Settings_Store

```ts
// src/settings/types.ts
export interface FamilySettings {
  contactName: string;
  phoneNumber: string;
  callLink: string;
  scanSpeedMs: number;   // stored/edited in seconds in the UI, persisted in ms
  switchKey: ' ' | 'Enter';
  pauseOnStart: boolean;
}

export const DEFAULT_SETTINGS: FamilySettings = {
  contactName: 'Family',
  phoneNumber: '',
  callLink: '',
  scanSpeedMs: 1000,       // scan-core's DEFAULT_SCAN_SPEED_MS
  switchKey: ' ',
  pauseOnStart: false,
};
```

```ts
// src/settings/settingsStore.ts
import { MIN_SCAN_SPEED_MS, MAX_SCAN_SPEED_MS } from '@nevertrapped/scan-core';

const STORAGE_KEY = 'family-phone:settings';

function clampSpeed(value: unknown): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? value : DEFAULT_SETTINGS.scanSpeedMs;
  return Math.min(MAX_SCAN_SPEED_MS, Math.max(MIN_SCAN_SPEED_MS, n));
}

export function loadSettings(storage: Storage = localStorage): FamilySettings {
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<FamilySettings>;
    return {
      contactName: typeof parsed.contactName === 'string' ? parsed.contactName : DEFAULT_SETTINGS.contactName,
      phoneNumber: typeof parsed.phoneNumber === 'string' ? parsed.phoneNumber : DEFAULT_SETTINGS.phoneNumber,
      callLink: typeof parsed.callLink === 'string' ? parsed.callLink : DEFAULT_SETTINGS.callLink,
      scanSpeedMs: clampSpeed(parsed.scanSpeedMs),
      switchKey: parsed.switchKey === 'Enter' ? 'Enter' : ' ',
      pauseOnStart: parsed.pauseOnStart === true,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: FamilySettings, storage: Storage = localStorage): void {
  storage.setItem(STORAGE_KEY, JSON.stringify({ ...settings, scanSpeedMs: clampSpeed(settings.scanSpeedMs) }));
}
```

This reuses scan-core's own exported `MIN_SCAN_SPEED_MS`/`MAX_SCAN_SPEED_MS` (600/3000) rather than redefining the 0.6–3.0 s bounds, so Settings_Store and the Scan_Engine can never disagree about the valid range. `loadSettings` never throws: a missing key, unparseable JSON, or a field of the wrong type all fall back to `DEFAULT_SETTINGS` field-by-field (Requirement 7.7), and any numeric `scanSpeedMs` (including out-of-range, `NaN`-free ones) is clamped on both save and load (Requirement 7.8, belt-and-suspenders in case older data was written before clamping).

## Calm_Music (Web Audio)

```ts
// src/audio/calmMusic.ts
export interface CalmMusicHandle {
  stop(): void;
}

const CHORD_HZ = [220, 277.18, 329.63]; // A3, C#4, E4 — a soft A major triad
const FADE_S = 1;

export function isWebAudioAvailable(): boolean {
  return typeof AudioContext !== 'undefined' || typeof (window as any).webkitAudioContext !== 'undefined';
}

export function startCalmMusic(): CalmMusicHandle {
  const Ctx = (window.AudioContext ?? (window as any).webkitAudioContext) as typeof AudioContext;
  const ctx = new Ctx();
  const master = ctx.createGain();
  master.gain.setValueAtTime(0, ctx.currentTime);
  master.gain.linearRampToValueAtTime(0.2, ctx.currentTime + FADE_S);
  master.connect(ctx.destination);

  const oscillators = CHORD_HZ.map((hz) => {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = hz;
    osc.connect(master);
    osc.start();
    return osc;
  });

  let stopped = false;
  return {
    stop(): void {
      if (stopped) return;
      stopped = true;
      const now = ctx.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setValueAtTime(master.gain.value, now);
      master.gain.linearRampToValueAtTime(0, now + FADE_S);
      setTimeout(() => {
        oscillators.forEach((o) => o.stop());
        ctx.close().catch(() => {});
      }, FADE_S * 1000 + 50);
    },
  };
}
```

`MusicScreen.tsx` calls `isWebAudioAvailable()` first (Requirement 5.5's fallback branch); if available, it calls `startCalmMusic()` once on mount, keeps the `CalmMusicHandle` in a ref, and calls `.stop()`:
- when the user selects Stop (Requirement 5.3),
- from a `useEffect` cleanup function, so **any** unmount — Back, Home navigation, or the engine replacing the tree — calls `.stop()` exactly once (Requirement 5.4; `stopped` guards double-stop so Stop-then-navigate-away is safe).

No audio files are fetched or bundled; only oscillator/gain nodes are used, so `npm run build --workspace apps/family-phone` never emits an audio asset (Requirement 5.6).

## App_Event_Log and Page_Hook wiring

```ts
// src/eventLog/appEvents.ts
export interface AppEvent {
  seq: number;
  t: number;
  text: string;
}

export function createAppEventLog() {
  const events: AppEvent[] = [];
  return {
    record(text: string): void {
      events.push({ seq: events.length, t: performance.now(), text });
    },
    getEvents(): AppEvent[] {
      return events.slice();
    },
  };
}
```

```ts
// src/hook.ts
import { installNeverTrappedHook } from '@nevertrapped/journeys/page-hook';
import type { ScanEngine } from '@nevertrapped/scan-core';
import { createAppEventLog } from './eventLog/appEvents';

export const appEventLog = createAppEventLog();

export function installFamilyPhoneHook(engine: ScanEngine): void {
  installNeverTrappedHook(engine, {
    // Family_Phone never "speaks"; getLastSpoken is Talk Board's concept.
    // The App_Event_Log is exposed as an app-owned extension on the same
    // window object, read by tests directly (not by the journey runner,
    // which only reads scan-core's own events + visible text/testIds).
  });
  (window as any).__familyPhoneEvents = appEventLog;
}
```

Per `packages/journeys/README.md`, the journey runner's `expect: { text: ... }` step reads `document.body.innerText` (see `PAGE_STATE_JS` in `pageScripts.ts`), not an app-defined event log. So Requirement 10's App_Event_Log is an **app-level** record (for the "tester" story and any future autopsy tooling) that is separate from, and does not replace, the plain visible text each screen already renders — a journey's `{ "expect": { "text": "Opening video call with Mum..." } }` step passes because `CallScreen` renders that literal text in the DOM, exactly like the `speaks` fixture renders `said.textContent`. Each screen calls `appEventLog.record(text)` with the exact text it also renders, at the moment it becomes visible:
- `CallDialog` records the dialog's shown text (the question or the "No call link yet…" fallback) when it mounts.
- `CallScreen` records `"Opening video call with <Contact_Name>..."` when it mounts.
- `MusicScreen` records `"Music playing"` once playback starts.
- `EmergencyScreen` records its shown text (contact name + phone number, or the "No phone number yet…" fallback) when it mounts.

`main.tsx` calls `engine.start()`, then `installFamilyPhoneHook(engine)`, matching the order documented in `packages/journeys/README.md` ("Install it once, after starting the engine").

## Error handling

- **Missing/invalid settings data**: `loadSettings` never throws (try/catch around `JSON.parse`, per-field type guards); always returns a complete `FamilySettings`.
- **Missing Call_Link / Phone_Number**: handled as documented UI branches (Call_Dialog's "No call link yet…", Emergency_Screen's "No phone number yet…"), not thrown errors.
- **Web Audio unavailable**: `isWebAudioAvailable()` is checked before constructing an `AudioContext`; `MusicScreen` renders the "Sound is not available on this device." branch instead of calling `startCalmMusic()`.
- **scan-core build errors** (`HomeMissingError`, `UnplaceableControlError`, `BudgetExceededError`, `ScanTreeValidationError`): these only fire on a developer mistake in a screen's tree spec (e.g. forgetting a Home item); they are allowed to throw during development/tests and are caught by the existing scan-core unit/property tests plus this app's own tree-construction tests — they are not user-facing runtime errors.
- **`window.open` failure/popup block**: `CallScreen` calls `window.open(callLink, '_blank', 'noopener')` and does not depend on its return value for navigation — the Call_Screen's own text and Back control are shown regardless of whether the browser allowed the popup, so a blocked popup never traps the user.

## Testing strategy

### Unit / example tests (Vitest + Testing Library, jsdom)

- Start_Screen shows "Press SPACE to start"; one Switch_Key press shows Home_Screen.
- Home_Screen's scan order is exactly call → music → emergency, then a separate settings group.
- Call_Dialog: with a stored Call_Link shows "Call <Contact_Name> now?" / Call now / Back; without one shows the fallback text with only Back (Requirement 12.1).
- Call_Screen: selecting "Call now" calls a mocked `window.open` with the exact stored link and shows "Opening video call with <Contact_Name>...".
- Music_Screen: starting shows "Music playing"; Stop and unmount each stop all sound (mocked `AudioContext`, Requirement 12.2); Web-Audio-unavailable fallback text.
- Settings round trip across a reload (construct store, save, reload module/state, read back) (Requirement 12.3).
- Switch_Area exists on every screen/dialog and its stylesheet rule sets `min-height: 20vh` (Requirement 12.4) — asserted via `getComputedStyle` in jsdom with the app's real CSS loaded, or by asserting the CSS custom property/class is present if jsdom cannot compute `vh` reliably.
- A tap on the Switch_Area and a Switch_Key press both route through `engine.press()` and produce the same resulting engine state for a given starting state (Requirement 12.5).
- After `engine.pause()`, the first press (either input) only resumes (state unchanged, no `activate` event); the second press selects normally (Requirement 12.6).
- Emergency_Screen: with/without a Phone_Number, the `tel:` link presence and the fallback text.
- Settings_Screen: the three text fields are never included in the `ScanGroupSpec` passed to `engine.setTree` (assert on the spec object the component builds, not just the rendered DOM).

### Property-based tests (Vitest + fast-check, ≥ 100 runs each)

**Feature: family-phone, Property 1: Only window.open is ever called to reach the Call_Link**
For any stored Call_Link string (including empty) and Contact_Name, selecting "Call now" when a Call_Link is stored calls a mocked `window.open` with exactly that link and triggers no `fetch`/`XMLHttpRequest`, and selecting any other action in the app never calls `window.open` at all.
**Validates: Requirements 1.4, 4.3**

**Feature: family-phone, Property 2: Switch_Key repeat and extra keys never add extra presses**
For any generated sequence of keydown/keyup events (including repeated keydowns without an intervening keyup, and keys other than the configured Switch_Key), the number of accepted presses recorded by the engine's event log equals the number of non-repeated keydowns of the configured Switch_Key only.
**Validates: Requirements 2.3, 2.4**

**Feature: family-phone, Property 3: Only the configured Switch_Key is accepted**
For any choice of `switchKey` setting (Space or Enter) and any key pressed from `{Space, Enter, a letter key}`, a press is accepted if and only if the pressed key equals the configured Switch_Key.
**Validates: Requirements 2.5**

**Feature: family-phone, Property 4: Switch_Area exists, is sized, and is outside every scan group, on every screen**
For any screen or dialog in the app's enumerated screen set, the rendered Switch_Area element exists, has a `min-height` of at least 20% of the viewport height, and is not a descendant of, and not registered as, any group or item in that screen's `ScanTreeSpec`.
**Validates: Requirements 2.6, 2.7, 2.8, 8.6**

**Feature: family-phone, Property 5: Switch_Area and Switch_Key reach the same Press_Handler**
For any screen and any engine state on that screen, clicking the Switch_Area produces the same resulting engine state (and the same sequence of emitted events) as pressing the Switch_Key once from that same starting state.
**Validates: Requirements 2.9**

**Feature: family-phone, Property 6: The first press after a pause only resumes**
For any screen's tree and any paused state, the first press (from either input) leaves the engine scanning with the same highlighted id it had when paused and emits no `activate` event; the second press afterward behaves exactly as an ordinary press (enters a group or activates the highlighted item).
**Validates: Requirements 3.4, 3.5, 8.5**

**Feature: family-phone, Property 7: Call_Dialog renders the correct branch for any stored link**
For any Contact_Name and any Call_Link (including the empty string), the Call_Dialog shows "Call `<Contact_Name>` now?" with items "Call now" and "Back" when the Call_Link is non-empty, and shows the fallback text with only "Back" when it is empty.
**Validates: Requirements 4.2, 4.4**

**Feature: family-phone, Property 8: Back always returns to Home_Screen**
For any screen or dialog reachable from Home_Screen (Call_Dialog, Call_Screen, Music_Screen, Emergency_Screen, Settings_Screen), activating that screen's Back item (or, for the dialog, its Back) returns the app to the Home_Screen.
**Validates: Requirements 4.5, 6.4, 8.1**

**Feature: family-phone, Property 9: Stop and leaving the Music_Screen always silence audio**
For any point during playback (immediately after start, during the fade-in, after the fade-in completes) and for any route of leaving the Music_Screen (Stop, Back, navigating Home, unmounting), no oscillator remains started and the audio context is closed or the master gain is ramped to 0 within the fade-out window.
**Validates: Requirements 5.3, 5.4, 12.2**

**Feature: family-phone, Property 10: Emergency_Screen renders the stored contact at readable size**
For any stored Contact_Name and Phone_Number (including empty), the Emergency_Screen shows the Contact_Name, shows a `tel:` link item built from the Phone_Number when it is non-empty (and omits it, showing the fallback text, when empty), and renders both at a computed font-size of at least 64px.
**Validates: Requirements 6.1, 6.2, 6.3**

**Feature: family-phone, Property 11: Settings save/load round trip with clamping and defaults**
For any generated `FamilySettings` object, including values with out-of-range `scanSpeedMs` (below 600 or above 3000, including non-finite numbers) and objects missing or corrupting individual fields, saving then loading returns a `FamilySettings` where every present, valid field is preserved, every missing/invalid field falls back to its documented default, and `scanSpeedMs` is always within [600, 3000].
**Validates: Requirements 7.5, 7.6, 7.7, 7.8**

**Feature: family-phone, Property 12: Scan speed never changes scan order**
For any screen's tree and any two valid scan speeds in [600, 3000] ms, the sequence of highlighted group/item ids produced by repeatedly calling `advance()` is identical for both speeds.
**Validates: Requirements 7.9**

**Feature: family-phone, Property 13: Every enabled item is reachable within the press budget**
For any screen or dialog tree the app builds, `buildScanTree` with the app's chosen budget does not throw `BudgetExceededError`, i.e. every eligible item's `reachCost` is within the Press_Limit used by that screen's journeys.
**Validates: Requirements 8.3**

**Feature: family-phone, Property 14: Dynamic screen text is both logged and visible**
For any Contact_Name, Phone_Number, and Call_Link used to render the Call_Dialog, Call_Screen, or Emergency_Screen, the exact text shown is present both in the App_Event_Log and in the page's visible text (`document.body.innerText`) once that screen is mounted.
**Validates: Requirements 10.2, 10.3, 10.5, 10.6**

**Feature: family-phone, Property 15: No horizontal scroll and a working Switch_Area at any viewport width**
For any viewport width in [360, 1920] px, the document has no horizontal scrollbar (`scrollWidth <= clientWidth`) and a click on the Switch_Area still triggers a press.
**Validates: Requirements 9.3, 9.7, 9.8**

### Property reflection

- Properties originally drafted for 4.6 (dialog closing restores focus) and 8.2/8.4/8.5 (Back item present, hidden/disabled items unselectable, one press one select) are **not** restated as app-level properties: they are scan-core's own guarantees, already covered by `packages/scan-core/test/property/p3-hidden-disabled-safe.test.ts`, `p4-one-press-one-action.test.ts`, and `p6-dialog-focus.test.ts`. Restating them here would just re-test scan-core through an extra layer of indirection with no new app-specific risk.
- The original separate properties for "Back in dialog returns home" (4.5) and "Back on Emergency_Screen returns home" (6.4) and "Route_Home from every screen" (8.1) are merged into one Property 8, since 4.5/6.4 are instances of the general home-reachability statement.
- The original separate properties for dialog text (10.2), call-screen text (10.3), and emergency text (10.5) are merged into one Property 14, since all three are the same "shown text appears in the log and on the page" statement applied to different screens.
- The original separate properties for "no horizontal scroll" (9.3) and "Switch_Area keeps working across widths" (9.8, overlapping 9.7) are merged into one Property 15.

### Test infrastructure (jsdom mocks)

- **`AudioContext`**: a hand-written fake (`createGain`, `createOscillator`, `currentTime`, `close`) installed on `window`/`globalThis` for the Music_Screen tests and Property 9, since jsdom does not implement Web Audio. `isWebAudioAvailable()` is tested both with the fake present and with `AudioContext` deleted from `globalThis` (Requirement 5.5).
- **`window.open`**: `vi.spyOn(window, 'open').mockImplementation(() => null)` for Property 1 and the Call_Screen unit tests, asserted on call args, not on any real navigation.
- **`localStorage`**: jsdom provides a real `localStorage`; tests clear it in `beforeEach` and also exercise a `Storage`-shaped in-memory fake (matching `settingsStore.ts`'s injectable `storage` parameter) so Property 11 can run against corrupted/missing-key scenarios without mutating the shared jsdom storage.
- **Viewport width** (Property 15): `Object.defineProperty(document.documentElement, 'clientWidth', ...)` plus a `resize` dispatch, or the same Testing-Library pattern already usable in jsdom; no real browser is required since the check is purely numeric (`scrollWidth`/`clientWidth`) and CSS-rule based (`min-height: 20vh` resolved against a mocked `innerHeight`).
- Engine-level tests reuse the same pattern as `packages/journeys/test/fixtures/*/main.ts`: build a real `ScanEngine` with a fake/manual `Scheduler` (scan-core exports `Scheduler`) where precise control over `advance()` timing is needed (Properties 2, 6, 12), avoiding real timers in fast-check runs.

### Journeys

Three journey files under `apps/family-phone/journeys/`, following the schema documented in `packages/journeys/README.md` (`name`, `app: "family-phone"`, `maxPresses`, `steps` of `select`/`expect`). `maxPresses` for each is the tree's actual `reachCost` to the last target plus the activation presses already accounted for in `reachCost` (`i + p + 3` per `packages/scan-core/src/tree.ts`), summed step by step, with a small margin for the resume-then-select pause interaction:

- **`start-a-video-call.json`**: Start_Screen press (1) → Home_Screen reach "call" (reachCost from `home` tree, group 0 item 0: `0+0+3=3`) → Call_Dialog reach "call-now" (`0+0+3=3`) → expect Call_Screen text → Back (`+? ` reach to its Back item, `0+ (n-1) +3`). Estimated `maxPresses: 12` (matches the example budget used for Talk Board journeys in `DESIGN.md` §4.3), to be confirmed against the actual built tree's `getMaxReachCost()` once implemented.
- **`play-and-stop-calm-music.json`**: Start_Screen (1) → Home_Screen reach "music" (group 0 item 1: `0+1+3=4`) → expect "Music playing" → select "Stop" (reach to Stop, which is placed before Back: `0+0+3=3`) → Back to Home. Estimated `maxPresses: 10`.
- **`show-emergency-contact-and-go-home.json`**: Start_Screen (1) → Home_Screen reach "emergency" (group 0 item 2: `0+2+3=5`) → expect contact text → Back to Home. Estimated `maxPresses: 10`.

Each estimate is a starting budget; the implementation task should call the real `engine.getMaxReachCost()` for each screen the journey visits and set `maxPresses` to the sum of the per-step `reachCost`s actually produced, so the journey's budget reflects the tree as built rather than a hand-estimate. Journeys run with `npm run journeys -- --app family-phone` per `packages/journeys/README.md`, against `apps/family-phone/dist` built first with `npm run build --workspace apps/family-phone`.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Only window.open is ever called to reach the Call_Link

For any stored Call_Link string (including empty) and Contact_Name, selecting "Call now" when a Call_Link is stored calls a mocked `window.open` with exactly that link and triggers no network request, and selecting any other action never calls `window.open`.

**Validates: Requirements 1.4, 4.3**

### Property 2: Switch_Key repeat and extra keys never add extra presses

For any generated sequence of keydown/keyup events, including repeated keydowns without an intervening keyup and keys other than the configured Switch_Key, the number of accepted presses equals the number of non-repeated keydowns of the configured Switch_Key only.

**Validates: Requirements 2.3, 2.4**

### Property 3: Only the configured Switch_Key is accepted

For any choice of Switch_Key setting (Space or Enter) and any key pressed, a press is accepted if and only if the pressed key equals the configured Switch_Key.

**Validates: Requirements 2.5**

### Property 4: Switch_Area exists, is sized, and is outside every scan group, on every screen

For any screen or dialog in the app, the rendered Switch_Area exists, has a min-height of at least 20 percent of the viewport height, and is not part of any Scan_Group or Scan_Item in that screen's tree.

**Validates: Requirements 2.6, 2.7, 2.8, 8.6**

### Property 5: Switch_Area and Switch_Key reach the same Press_Handler

For any screen and any engine state on that screen, clicking the Switch_Area produces the same resulting engine state and emitted events as pressing the Switch_Key once from that same starting state.

**Validates: Requirements 2.9**

### Property 6: The first press after a pause only resumes

For any screen's tree and any paused state, the first press from either input leaves the engine scanning with the same highlighted id it had when paused and activates nothing; the second press behaves as an ordinary press.

**Validates: Requirements 3.4, 3.5, 8.5**

### Property 7: Call_Dialog renders the correct branch for any stored link

For any Contact_Name and any Call_Link including the empty string, the Call_Dialog shows the call question with "Call now" and "Back" when the link is non-empty, and shows the fallback text with only "Back" when it is empty.

**Validates: Requirements 4.2, 4.4**

### Property 8: Back always returns to Home_Screen

For any screen or dialog reachable from Home_Screen, activating that screen's Back item returns the app to the Home_Screen.

**Validates: Requirements 4.5, 6.4, 8.1**

### Property 9: Stop and leaving the Music_Screen always silence audio

For any point during playback and any route of leaving the Music_Screen, no oscillator remains started and all sound is silenced within the fade-out window.

**Validates: Requirements 5.3, 5.4, 12.2**

### Property 10: Emergency_Screen renders the stored contact at readable size

For any stored Contact_Name and Phone_Number including empty values, the Emergency_Screen shows the Contact_Name, shows a tel: link built from a non-empty Phone_Number or the fallback text when empty, and renders both at a computed font-size of at least 64px.

**Validates: Requirements 6.1, 6.2, 6.3**

### Property 11: Settings save/load round trip with clamping and defaults

For any generated settings object, including out-of-range scan speeds and objects with missing or corrupted fields, saving then loading preserves every valid field, substitutes the documented default for every missing or invalid field, and always returns a scan speed within 600 to 3000 ms.

**Validates: Requirements 7.5, 7.6, 7.7, 7.8**

### Property 12: Scan speed never changes scan order

For any screen's tree and any two valid scan speeds, the sequence of highlighted group and item ids is identical regardless of which speed is active.

**Validates: Requirements 7.9**

### Property 13: Every enabled item is reachable within the press budget

For any screen or dialog tree the app builds, every eligible item's reach cost is within the Press_Limit used by that screen's journeys.

**Validates: Requirements 8.3**

### Property 14: Dynamic screen text is both logged and visible

For any Contact_Name, Phone_Number, and Call_Link used to render the Call_Dialog, Call_Screen, or Emergency_Screen, the exact text shown is present both in the App_Event_Log and in the page's visible text once that screen is mounted.

**Validates: Requirements 10.2, 10.3, 10.5, 10.6**

### Property 15: No horizontal scroll and a working Switch_Area at any viewport width

For any viewport width from 360 to 1920 px, the document has no horizontal scrollbar and a click on the Switch_Area still triggers a press.

**Validates: Requirements 9.3, 9.7, 9.8**
