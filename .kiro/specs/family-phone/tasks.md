# Implementation Plan: family-phone

## Overview

Build `apps/family-phone/` (`@nevertrapped/family-phone`) as a static Vite + React + TypeScript app on `@nevertrapped/scan-core`, following design.md. Tasks run in dependency order: scaffold, Settings_Store, App_Event_Log and hook, Calm_Music, SwitchArea, screens and App wiring, CSS, journeys, optional property tests, and a final checkpoint. Tests use Vitest, Testing Library, and jsdom. The implementation language is TypeScript, as set in the design.

**Instructions for the implementer:**

- Implement all tasks without stopping for review.
- Never weaken, skip, or delete a test or journey. Fix the code instead.
- Do not depend on, import from, or edit `apps/talk-board`.
- A pre-existing uncommitted change to `packages/journeys/src/cli/index.ts` exists. Do not revert it.
- Every task ends by running the tests for the code it touched.

## Tasks

- [x] 1. Scaffold `apps/family-phone`
  - [x] 1.1 Create the package files
    - Create `apps/family-phone/package.json` named `@nevertrapped/family-phone` with scripts `build`, `test` (`vitest`), and `dev`
    - Add workspace dependencies `@nevertrapped/scan-core` and `@nevertrapped/journeys`, plus `react`, `react-dom`, and the dev dependencies listed in design.md
    - Create `tsconfig.json` extending `../../tsconfig.base.json`
    - Create `vite.config.ts` with `base: './'`, `vitest.config.ts` with the jsdom environment, and `index.html`
    - Add a minimal `src/main.tsx` so the build succeeds
    - _Requirements: 1.1, 1.2, 1.3_
  - [x] 1.2 Install and confirm the workspace runs
    - Run `npm install` at the repo root
    - Run the workspace test command with `--run` and `npm run build --workspace apps/family-phone`, and confirm both run
    - Run the tests
    - _Requirements: 1.3, 12.7_

- [x] 2. Implement Settings_Store
  - [x] 2.1 Implement `src/settings/settingsStore.ts`
    - Define `FamilySettings`, `DEFAULT_SETTINGS`, `loadSettings`, and `saveSettings` with key `family-phone:settings`
    - Clamp `scanSpeedMs` on save and load using `MIN_SCAN_SPEED_MS` and `MAX_SCAN_SPEED_MS` from scan-core
    - Make `loadSettings` never throw. Fall back to defaults field by field.
    - _Requirements: 7.5, 7.6, 7.7, 7.8_
  - [x] 2.2 Write unit tests for Settings_Store (required)
    - Test persistence across a reload, defaults for missing or corrupt data, and clamping below and above the limits
    - Run the tests
    - _Requirements: 7.5, 7.6, 7.7, 7.8, 12.3_

- [x] 3. Implement App_Event_Log and hook wiring
  - [x] 3.1 Implement the event log and hook
    - Implement `src/eventLog.ts` (ordered list of app events) and `src/hook.ts` with `installFamilyPhoneHook(engine)` using `installNeverTrappedHook`
    - Wire `main.tsx` to create one engine, call `engine.start()`, and then install the hook
    - _Requirements: 10.1, 10.6_
  - [x] 3.2 Write unit tests for the event log and hook (required)
    - Test event order, exposure through `window.__neverTrapped`, and that the hook is installed after `engine.start()`
    - Run the tests
    - _Requirements: 10.1, 10.6_

- [x] 4. Implement Calm_Music
  - [x] 4.1 Implement `src/audio/calmMusic.ts`
    - Generate a soft sine chord with Web Audio, with a 1 second fade in and a 1 second fade out, and no audio files
    - Provide `start`, `stop`, and an availability check. `stop` must be safe to call twice.
    - _Requirements: 5.1, 5.3, 5.5, 5.6_
  - [x] 4.2 Write unit tests with a mocked AudioContext (required)
    - Test that music starts, that stop stops it, and that a double stop is safe
    - Run the tests
    - _Requirements: 5.1, 5.3, 12.2_

- [x] 5. Implement SwitchArea and Press_Handler
  - [x] 5.1 Implement the SwitchArea component
    - Create `src/components/SwitchArea.tsx`. Its click handler calls `engine.press()`, the same Press_Handler the Switch_Key uses.
    - Keep it outside every scan group and give it `min-height: 20vh` in CSS
    - _Requirements: 2.6, 2.7, 2.8, 2.9, 8.6_
  - [x] 5.2 Write unit tests for the Switch_Area (required)
    - These tests need the screens from task 6, so write them after task 6.5 is done
    - Test that the Switch_Area exists on every screen and dialog, that it is outside the scan groups, and that a tap calls the same handler as the key
    - Test that after a pause the first press only resumes and the second press selects
    - Run the tests
    - _Requirements: 2.6, 2.8, 2.9, 3.4, 3.5, 12.4, 12.5, 12.6_

- [x] 6. Implement screens and App wiring
  - [x] 6.1 Implement `App.tsx`, Start_Screen, and Home_Screen
    - Build the screen state machine in `App.tsx`
    - Start_Screen shows "Press SPACE to start". Home_Screen scan order is Video call family, Calm music, Emergency contact, then Settings as its own group.
    - Render a SwitchArea on each screen
    - _Requirements: 2.1, 2.2, 2.6, 3.1, 3.2_
  - [x] 6.2 Implement Call_Dialog and Call_Screen
    - Open Call_Dialog with `engine.openDialog`, with and without a Call_Link, and return focus to the Video call item on close
    - Call_Screen calls `window.open(callLink, '_blank', 'noopener')`, shows "Opening video call with <Contact_Name>...", and has a Back item
    - Record App_Event_Log events for both
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 10.2, 10.3_
  - [x] 6.3 Implement Music_Screen
    - Show "Music playing" with Stop first and Back second, and record the event
    - Stop sound on leaving by any route, including unmount
    - Show "Sound is not available on this device." with Back when Web Audio is missing
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 10.4_
  - [x] 6.4 Implement Emergency_Screen
    - Show Contact_Name and Phone_Number with a `tel:` link item, or the fallback text when there is no number
    - Record the App_Event_Log event
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 10.5_
  - [x] 6.5 Implement Settings_Screen
    - Add text fields for Contact_Name, Phone_Number, and Call_Link that are not scanned. Scan only Save and Back as items for them.
    - Add scannable Scan_Speed, Switch_Key (Space or Enter), and pause options. Save through Settings_Store and apply the speed and key to the engine without changing scan order.
    - _Requirements: 2.5, 7.1, 7.2, 7.3, 7.4, 7.5, 7.9_
  - [x] 6.6 Write unit tests for the screens (required)
    - Test Call_Dialog with and without a Call_Link, music start, stop and leave stopping sound, the emergency screen, and the settings screen (text fields absent from the spec passed to `engine.setTree`)
    - Run the tests
    - _Requirements: 4.2, 4.4, 5.3, 5.4, 6.1, 6.3, 7.4, 12.1, 12.2_

- [x] 7. Implement CSS
  - [x] 7.1 Write `src/styles.css`
    - Text at least 32 px and Emergency text at least 64 px, high contrast, and a thick focus outline
    - No horizontal scroll from 360 px to 1920 px, and `.screen` bottom padding so the Switch_Area hides no content
    - Add a unit test that checks the key CSS rules where jsdom can, then run the tests
    - _Requirements: 6.1, 9.1, 9.2, 9.3, 9.6, 9.7, 9.8_

- [x] 8. Add journeys
  - [x] 8.1 Write three journey files in `apps/family-phone/journeys/`
    - "Start a video call", "Play and stop calm music", and "Show emergency contact and go home", each with `maxPresses`
    - _Requirements: 11.1_
  - [x] 8.2 Build and run the journeys
    - Build `dist`, then run `npm run journeys -- --app family-phone`
    - Fix the app code on failure. Never weaken, skip, or delete a journey.
    - Run the tests
    - _Requirements: 8.3, 11.2, 11.3_

- [x] 9. Optional property-based tests
  - [x]* 9.1 Write property test for Property 1
    - **Property 1: Only window.open is ever called to reach the Call_Link**
    - **Validates: Requirements 1.4, 4.3**
  - [x]* 9.2 Write property test for Property 2
    - **Property 2: Switch_Key repeat and extra keys never add extra presses**
    - **Validates: Requirements 2.3, 2.4**
  - [x]* 9.3 Write property test for Property 3
    - **Property 3: Only the configured Switch_Key is accepted**
    - **Validates: Requirements 2.5**
  - [x]* 9.4 Write property test for Property 4
    - **Property 4: Switch_Area exists, is sized, and is outside every scan group, on every screen**
    - **Validates: Requirements 2.6, 2.7, 2.8, 8.6**
  - [x]* 9.5 Write property test for Property 5
    - **Property 5: Switch_Area and Switch_Key reach the same Press_Handler**
    - **Validates: Requirements 2.9**
  - [x]* 9.6 Write property test for Property 6
    - **Property 6: The first press after a pause only resumes**
    - **Validates: Requirements 3.4, 3.5, 8.5**
  - [x]* 9.7 Write property test for Property 7
    - **Property 7: Call_Dialog renders the correct branch for any stored link**
    - **Validates: Requirements 4.2, 4.4**
  - [x]* 9.8 Write property test for Property 8
    - **Property 8: Back always returns to Home_Screen**
    - **Validates: Requirements 4.5, 6.4, 8.1**
  - [x]* 9.9 Write property test for Property 9
    - **Property 9: Stop and leaving the Music_Screen always silence audio**
    - **Validates: Requirements 5.3, 5.4, 12.2**
  - [x]* 9.10 Write property test for Property 10
    - **Property 10: Emergency_Screen renders the stored contact at readable size**
    - **Validates: Requirements 6.1, 6.2, 6.3**
  - [x]* 9.11 Write property test for Property 11
    - **Property 11: Settings save/load round trip with clamping and defaults**
    - **Validates: Requirements 7.5, 7.6, 7.7, 7.8**
  - [x]* 9.12 Write property test for Property 12
    - **Property 12: Scan speed never changes scan order**
    - **Validates: Requirements 7.9**
  - [x]* 9.13 Write property test for Property 13
    - **Property 13: Every enabled item is reachable within the press budget**
    - **Validates: Requirements 8.3**
  - [x]* 9.14 Write property test for Property 14
    - **Property 14: Dynamic screen text is both logged and visible**
    - **Validates: Requirements 10.2, 10.3, 10.5, 10.6**
  - [x]* 9.15 Write property test for Property 15
    - **Property 15: No horizontal scroll and a working Switch_Area at any viewport width**
    - **Validates: Requirements 9.3, 9.7, 9.8**

- [x] 10. Final checkpoint
  - Run `npm test` at the repo root, `npm run build --workspace apps/family-phone`, and `npm run journeys -- --app family-phone`
  - Report the test count, the build result, and the number of journeys passed
  - Ensure all tests pass, ask the user if questions arise.
  - _Requirements: 13.1, 13.2, 12.7, 12.8_

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP. All other tasks are required.
- Task 5.2 is listed under task 5 but is written after task 6.5, because it needs the screens.
- Property tests use fast-check with at least 100 runs each.
- Each task references specific requirements for traceability.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2"] },
    { "id": 2, "tasks": ["2.1"] },
    { "id": 3, "tasks": ["2.2", "3.1", "4.1"] },
    { "id": 4, "tasks": ["3.2", "4.2", "5.1"] },
    { "id": 5, "tasks": ["6.1"] },
    { "id": 6, "tasks": ["6.2"] },
    { "id": 7, "tasks": ["6.3"] },
    { "id": 8, "tasks": ["6.4"] },
    { "id": 9, "tasks": ["6.5"] },
    { "id": 10, "tasks": ["5.2", "6.6", "7.1"] },
    { "id": 11, "tasks": ["8.1"] },
    { "id": 12, "tasks": ["8.2"] },
    { "id": 13, "tasks": ["9.1", "9.2", "9.3", "9.4", "9.5", "9.6", "9.7", "9.8", "9.9", "9.10", "9.11", "9.12", "9.13", "9.14", "9.15"] }
  ]
}
```
