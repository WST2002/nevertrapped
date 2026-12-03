# Implementation Plan: Talk Board

## Overview

Build `apps/talk-board` (`@nevertrapped/talk-board`) in TypeScript with Vite and React, driven by `@nevertrapped/scan-core` and checked by `@nevertrapped/journeys`. Work goes from pure modules (sentence, settings, speech), to the UI wired to the scan engine, to cross-screen checks, to the five journeys, and ends with the full root test run, the build and the journey run.

Rules for every task:

- After each task, run the Talk Board tests: `npm test --workspace apps/talk-board -- --run`. Fix the code until they pass before moving on.
- Never weaken, skip, comment out or delete a test or a journey to make it pass. Fix the code instead. This includes `.skip`, `.todo`, lowered run counts, loosened assertions and raised `maxPresses`.
- Property tests use Vitest + fast-check with at least 100 runs each. Tag each one: `Feature: talk-board, Property {n}: {property text}`.
- UI tests use Vitest + Testing Library (jsdom).
- All UI text follows `writing.md`: plain English, large type, no developer terms, no medical, legal or certification claims.

## Tasks

- [x] 1. Set up the package
  - [x] 1.1 Create the `apps/talk-board` package skeleton
    - Add `package.json` (`@nevertrapped/talk-board`, private, type module, scripts `dev`, `build`, `test`), dependencies and dev dependencies from the design.
    - Add `vite.config.ts` with `base: './'` and `build.outDir: 'dist'`, `tsconfig.json` extending the repo base config, and a Vitest config using `jsdom` with a setup file that loads `@testing-library/jest-dom`.
    - Add `index.html` with `#root`, a stub `src/main.tsx` and `src/theme.css`, and one smoke test so the test command runs.
    - Run `npm install` at the root so the workspace is linked.
    - Run the Talk Board tests.
    - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.6_

- [x] 2. Build the pure modules and test them
  - [x] 2.1 Implement phrase data and sentence helpers
    - Create `src/data/phrases.ts` with the four Phrase_Groups in the specified order and a slug helper for item ids.
    - Create `src/state/sentenceStore.ts` working on a phrase list: `appendPhrase`, `undoPhrase` (removes only the last phrase, empty stays empty), `clearSentence` and `formatSentence`.
    - Run the Talk Board tests.
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 3.1, 3.4, 3.9, 3.10, 3.11_

  - [x] 2.2 Write unit tests for sentence building
    - Cover appending in order, the first phrase with no leading space, Clear, and the exact phrase lists and order per group.
    - Cover the empty-sentence placeholder text and the "Choose a phrase first" caption text as constants used by the UI.
    - Cover `undoPhrase`: one undo removes only the last phrase, repeated undo walks back to empty, undo on an empty list returns an empty list.
    - Run the Talk Board tests.
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 3.1, 3.4, 3.5, 3.7, 3.9, 3.10, 3.11, 12.1, 12.9_

  - [x] 2.3 Write property tests for appending and undo
    - **Property 1: Appending a phrase grows the sentence correctly**
    - **Property 20: Undo removes only the last phrase and undoes an append**
    - **Validates: Requirements 3.1, 3.2, 3.9, 3.10**
    - Run the Talk Board tests.

  - [x] 2.4 Implement the settings store
    - Create `src/state/settingsStore.ts` with `Settings`, `DEFAULT_SETTINGS`, speed constants, `clampSpeedToStep`, `loadSettings`, `saveSettings` and a `formatSeconds` helper.
    - Store only `scanSpeedMs` and `switchKey`. Never store a pause value.
    - Wrap storage access in try/catch so unreadable or unwritable storage keeps the visit working.
    - Run the Talk Board tests.
    - _Requirements: 5.3, 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7_

  - [x] 2.5 Write unit tests for settings persistence and speed steps
    - Cover saving, loading, defaults on empty storage, out-of-range speeds, non-numeric speed, unknown key, malformed JSON, and storage that throws on read and on write.
    - Cover the stored record holding no pause value.
    - Cover the Scan_Speed steps and limits: 0.6 to 3.0 in steps of 0.2, and the "1.0 seconds" format.
    - Run the Talk Board tests.
    - _Requirements: 5.3, 5.4, 5.5, 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 12.2, 12.4_

  - [x] 2.6 Write property test for loading stored settings
    - **Property 10: Loading with an out-of-range or invalid stored value falls back correctly, and never restores a pause**
    - **Validates: Requirements 6.3, 6.4, 6.5, 6.7**
    - Run the Talk Board tests.

  - [x] 2.7 Implement the speech service
    - Create `src/speech/speechService.ts` with `VOICE_WAIT_MS` (1500), `pickVoice` (first voice whose `lang` starts with "en", any case) and `createSpeechService({ synth, setTimeout, clearTimeout, waitMs })` returning `{ speak(text, onNoVoice), dispose() }`, as in the design.
    - Keep a voice state of `unknown`, `ready` or `none`. A missing `speechSynthesis` or `speak` function is `none`. An empty first `getVoices()` is `unknown`, not `none`. On `voiceschanged` read the list again: non-empty is `ready`, empty is `none`, and the listener stays on so later voices turn `none` back to `ready`. When the 1.5 s timer ends while still `unknown`, read the list once more, then `ready` or `none`.
    - `speak` while `unknown` keeps only the newest request and runs it when the state settles. When `ready`, call `cancel()`, set the English voice if there is one, then `speak()`. A thrown error or `none` calls `onNoVoice()`.
    - Run the Talk Board tests.
    - _Requirements: 4.1, 4.5, 4.6, 4.8, 4.11, 4.12, 4.13, 4.14, 4.15_

  - [x] 2.8 Write unit and property tests for speech
    - Use a fake `speechSynthesis` and Vitest fake timers. Cover a normal voice (one utterance with the whole sentence), a missing API, a thrown error, and a repeated Speak calling `cancel()` first.
    - Cover voices that arrive late: empty at load, `voiceschanged` at 800 ms with an `en-GB` and a `fr-FR` voice; a Speak at 0 ms is spoken after 800 ms with the `en-GB` voice and no `onNoVoice` call.
    - Cover voices that never arrive: empty list and no event; a Speak at 0 ms calls `onNoVoice` after 1.5 s; a Speak after that calls it at once.
    - Cover an empty list after `voiceschanged` (`none`), voices that arrive after `none` (next Speak speaks), and no English voice (browser default voice).
    - **Property 22: The chosen voice is English whenever one exists**
    - **Validates: Requirements 4.11, 4.12, 4.13**
    - Run the Talk Board tests.
    - _Requirements: 4.1, 4.5, 4.6, 4.8, 4.11, 4.12, 4.13, 4.14, 4.15, 12.3, 12.10_

- [~] 3. Checkpoint - Ensure all tests pass
  - Run `npm test --workspace apps/talk-board -- --run`. Ensure all tests pass, ask the user if questions arise.

- [x] 4. Build the screens and wire the scan engine
  - [x] 4.1 Add theme and shared components
    - Fill `src/theme.css` with the light and dark palettes, 28 px base text, 44 px caption, 64 px minimum item size, 6 px outline variable, and `overflow-x: hidden` guards. No `:hover` rules that reveal or enable controls.
    - Create `SentenceBar` (`data-testid="sentence"`, placeholder when empty), `Caption` (`data-testid="caption"`, plain text, never a dialog), `ScanGroupView`, `SwitchArea` and `ScreenShell` (renders items with `data-scan-id="group/item"` and the visible label as the accessible name).
    - `SwitchArea` is a `div` with `data-testid="switch-area"`, no `tabIndex` and no `data-scan-id`. It calls `onPress` once on `pointerdown` and calls `preventDefault()` so the follow-up click is not a second press. Text: "Press SPACE to start" on Start, "Tap here" on Home and Settings.
    - `ScreenShell` is a CSS grid: a `main` Content_Area (`overflow-y: auto`, `overflow-x: hidden`) above the Switch_Area row. `--switch-area-height` is `22dvh` (at least 20 percent) and `50dvh` on Start. Keep every Scan_Item and text inside the Content_Area.
    - Run the Talk Board tests.
    - _Requirements: 1.4, 1.5, 1.8, 1.9, 1.10, 1.11, 1.12, 3.5, 7.8, 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 8.7, 8.9, 8.10, 8.11, 10.3, 10.4, 10.5_

  - [x] 4.2 Implement the app shell, Start screen and Home screen
    - In `src/App.tsx`, create the engine with loaded settings and `budget: 12`, call `engine.start()` once (starts Paused), and rebuild the tree with `setTree` in a layout effect, wrapped in try/catch so the previous screen stays scannable.
    - Build the Start screen: the 50 percent Switch_Area with "Press SPACE to start" (a tap calls `engine.press()`), and a `start` group with one `begin` ("Start") item. Subscribe to `engine.onEvent`: a `resume` event while the screen is `start` calls `setScreen('home')`, because a press on a Paused engine only resumes. `begin` calls the same `setScreen('home')`. Prevent Space from scrolling and ignore key repeat.
    - Build the Home screen inside `ScreenShell` with its Switch_Area bar: four phrase groups, Sentence_Bar, Caption area and the actions group (Speak, Undo, Clear, Settings, in that order), scanned in the specified order. Add the "communication aid prototype" about line.
    - Keep the phrase list as state (`string[]`) and derive the Sentence with `formatSentence`. Undo calls `undoPhrase` and does nothing else: it does not touch the Caption or Last_Spoken, and on an empty list it sets no state and raises no error. It does not call `setTree`.
    - Add a `highlight` event listener that calls `scrollIntoView({ block: 'nearest' })` on the highlighted element.
    - On phrase select, append to the phrase list, rebuild with `setTree` and call `engine.resume()` so the highlight returns to the first group without a visible pause. Clear empties the phrase list and the caption, then rebuilds with `setTree` and `engine.resume()` so the highlight returns to `needs`. Speak and Undo leave the tree alone, so the highlight returns to the `actions` group at group level after the post-select delay.
    - On every screen change, call `setTree` and then `engine.resume()` in the same tick, because `setTree` leaves the engine Paused. The only exception is after the user selects "Pause scanning".
    - Mount `<App/>` in `src/main.tsx`.
    - Run the Talk Board tests.
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9, 1.10, 1.11, 1.12, 1.13, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.9, 3.10, 3.11, 3.12, 3.13, 3.14, 3.15, 7.6, 7.9, 7.10, 8.14_

  - [x] 4.3 Write Testing Library tests for the Start and Home screens
    - Cover: "Press SPACE to start" and Paused on load; a first press (key or tap) shows Home with the highlight on `needs`; held-key repeat counts once; Space does not scroll.
    - Switch_Area test for the Start screen: it is shown at 50 percent height, is not in the scan tree, and one `pointerdown` makes exactly one `engine.press()`.
    - Switch_Area test for the Home screen: it is shown as a bottom bar of at least 20 percent height, is not in the scan tree, has no `data-scan-id`, and one `pointerdown` makes exactly one `engine.press()` and acts like a Space key press.
    - Undo tests: one undo removes only the last phrase; repeated undo walks back to the placeholder; undo on an empty sentence changes nothing (no error, Caption and Last_Spoken as before); Undo stays visible and selectable while empty; the actions group order is Speak, Undo, Clear, Settings.
    - Cover: phrase groups render in order; selecting phrases builds the sentence in order; Clear empties it, shows the placeholder and puts the highlight on `needs`; Speak stays visible and selectable while empty; the about line reads "communication aid prototype".
    - Run the Talk Board tests.
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9, 1.10, 2.1, 2.2, 2.3, 2.4, 2.6, 3.1, 3.2, 3.4, 3.5, 3.6, 3.9, 3.10, 3.11, 3.12, 3.13, 3.14, 8.14, 12.1, 12.8, 12.9_

  - [x] 4.4 Write property tests for sentence building in the UI
    - **Property 2: Clearing always empties the sentence and the caption**
    - **Property 3: Selecting a phrase always returns the Highlight to the first group**
    - **Property 21: Undo on an empty sentence changes nothing**
    - **Property 24: Each action leaves the highlight where the design says**
    - **Validates: Requirements 2.7, 2.8, 3.3, 3.4, 3.5, 3.11, 3.12, 3.14, 3.15**
    - Run the Talk Board tests.

  - [x] 4.5 Wire Speak, Caption, Last_Spoken and the page hook
    - Speak with an empty sentence shows "Choose a phrase first" and speaks nothing.
    - Speak with a sentence shows it in the Caption at 40 px or more and records Last_Spoken straight away, then calls `speech.speak(sentence, onNoVoice)`. `onNoVoice` adds the Sound_Note "Sound is not available on this device." to the Caption only if that Speak is still the latest (compare a counter token). Create the speech service once at app load so the voice wait starts then. Never pause the engine. Keep the sentence in the bar and the Caption until Clear or the next Speak.
    - After `engine.start()`, call `installNeverTrappedHook(engine, { getLastSpoken })` from `@nevertrapped/journeys/page-hook`. `getLastSpoken` returns `''` before any speech.
    - Run the Talk Board tests.
    - _Requirements: 3.7, 3.8, 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8, 4.9, 4.10, 4.11, 4.12, 4.13, 4.14, 4.15, 7.8, 10.1, 10.2, 10.5, 10.7_

  - [x] 4.6 Write Testing Library tests for speech and the page hook
    - Cover: a normal voice (one utterance, Caption shows the sentence, Last_Spoken set); voices that arrive late (Caption shows the sentence at once, no Sound_Note, speech starts when voices arrive); voices that never arrive (Caption shows the sentence and, after 1.5 s, the Sound_Note; Last_Spoken set at once); a missing API; a speech error (Caption stays, Sound_Note shown, scanning continues); a repeated Speak (cancel then speak again); the empty-sentence Speak.
    - Cover: the Caption is plain text and no dialog opens; `window.__neverTrapped` exists after start with a `getLastSpoken` function; `data-testid` values "sentence" and "caption" exist.
    - Run the Talk Board tests.
    - _Requirements: 3.7, 4.1, 4.2, 4.3, 4.5, 4.6, 4.7, 4.8, 4.9, 7.8, 10.1, 10.2, 10.5, 10.7, 12.3_

  - [x] 4.7 Write property tests for speaking and the page hook
    - **Property 4: Speak never changes the sentence shown in the bar**
    - **Property 5: Speaking a non-empty sentence records it and shows it, with or without a voice**
    - **Property 18: The page hook always reflects the live engine and the current Last_Spoken**
    - **Validates: Requirements 3.8, 4.1, 4.2, 4.3, 4.6, 4.7, 4.8, 4.10, 10.2, 10.6, 10.7**
    - Run the Talk Board tests.

  - [x] 4.8 Implement the Settings screen, persistence and key change
    - Build the Settings screen inside `ScreenShell` with its Switch_Area bar: first group with Home, "Slower" and "Faster"; a group with "Space" and "Enter" with "(current choice)" in the label text; a group with "Pause scanning". Show the speed as `formatSeconds` and the boundary messages "This is the slowest speed" and "This is the fastest speed".
    - Slower and Faster step by 0.2 s within 0.6 to 3.0, call `engine.setScanSpeed(ms)`, and call `saveSettings`.
    - On a Switch_Key change, save it, build a new engine with that key (same speed and `budget: 12`), carry over the tree and screen, destroy the old engine, and call `installNeverTrappedHook` again for the new engine.
    - "Pause scanning" must not call `engine.pause()`, which does nothing inside a click handler because the engine is in `PostActivate`. Set `pausedByUser`, call `engine.setTree(settingsSpec)` and do not call `resume()`: the engine is then Paused with the highlight on `nav`. Show "Scanning is paused. Press to start again." until a `resume` event clears it. The next press, key or tap, only resumes and restarts on `nav`. Home returns to the Home screen.
    - Run the Talk Board tests.
    - _Requirements: 1.8, 1.9, 1.10, 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 5.8, 5.9, 5.10, 5.11, 5.12, 5.13, 5.15, 6.1, 6.2, 6.7, 7.2, 7.4, 7.10, 10.6_

  - [x] 4.9 Write Testing Library tests for the Settings screen
    - Cover: Settings items and key choices are shown; the current key is marked by text; Slower and Faster change the shown value and the engine speed; both limit messages; choosing Enter makes Enter the only accepted key; Pause scanning shows its message, the engine is Paused with the highlight on `nav`, and the next press (key or tap) only resumes: no item is selected and scanning restarts on `nav`; changes are saved and a fresh load restores them; Home returns to the Home screen; app loads Paused even if an earlier visit paused.
    - Switch_Area test for the Settings screen: it is shown as a bottom bar of at least 20 percent height, is not in the scan tree, and one `pointerdown` makes exactly one `engine.press()`.
    - Resume tests (`test/resume.test.tsx`, real engine): a press while Paused on each screen emits one `resume` event, no `activate` and no click; after the engine's own Pause item a press resumes on that Pause item.
    - Run the Talk Board tests.
    - _Requirements: 1.4, 1.8, 1.9, 1.10, 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 5.8, 5.9, 5.10, 5.11, 5.12, 5.13, 5.15, 6.1, 6.2, 6.7, 7.4, 12.2, 12.4, 12.8, 12.11_

  - [x] 4.10 Write property tests for settings behaviour
    - **Property 6: The displayed scan speed always matches the stored value, in the fixed format**
    - **Property 7: Slower and Faster move by one step and clamp at the bounds**
    - **Property 8: Choosing a Switch_Key makes it the only accepted key**
    - **Property 9: Changing scan speed or switch key round-trips through the Settings_Store**
    - **Property 23: A Resume_Press selects nothing and restarts at a known position**
    - **Validates: Requirements 1.3, 5.3, 5.4, 5.5, 5.6, 5.7, 5.8, 5.10, 5.13, 5.15, 6.1, 6.2, 7.10**
    - Run the Talk Board tests.

- [~] 5. Checkpoint - Ensure all tests pass
  - Run `npm test --workspace apps/talk-board -- --run`. Ensure all tests pass, ask the user if questions arise.

- [x] 6. Check every screen against the one-switch rules
  - [x] 6.1 Write tests for Back, Home and reachability
    - Unit test: every Scan_Group on every screen has a Back item, and every screen except Start and Home has a Home item in its first group.
    - Check `maxReachCost` of each screen's tree is 12 or less, with Undo in the actions group: Home 11, Settings 7, Start 5.
    - **Property 11: Every Scan_Item on every Talk Board screen is reachable within the press budget**
    - **Property 12: Every non-home screen has a reachable Home item that returns to the Home_Screen**
    - **Validates: Requirements 2.8, 7.1, 7.2, 7.3, 7.4, 7.5**
    - Fix the app code if any check fails. Run the Talk Board tests.
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 7.7, 7.9, 12.5_

  - [x] 6.2 Write tests for size, contrast and layout
    - **Property 13: Every rendered Scan_Item meets the minimum size and carries a correct stable id**
    - **Property 14: Theme text and highlight colors meet the required contrast in both palettes**
    - **Property 15: No screen scrolls horizontally at the supported viewport widths**
    - **Validates: Requirements 8.1, 8.2, 8.3, 8.5, 8.6, 8.7, 8.9, 8.10, 10.3, 10.4**
    - Read the palettes and `--switch-area-height` from `theme.css` so the test checks the real values (Switch_Area at least 20 percent, 50 percent on Start, no horizontal overflow at 360 px and 1920 px with the bar shown). Fix the CSS or components if any check fails. Run the Talk Board tests.
    - _Requirements: 1.5, 1.9, 1.11, 1.12, 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 8.7, 8.8, 8.9, 8.10, 8.11, 10.3, 10.4_

  - [x] 6.3 Write tests for wording, network use and scan order
    - **Property 16: No developer or test vocabulary ever appears in rendered UI text**
    - **Property 17: No sentence or phrase data is ever sent over the network**
    - **Property 19: Scan order is identical across every supported scan speed**
    - **Validates: Requirements 5.14, 8.12, 9.5**
    - Also test that no text makes a medical, legal or certification claim. Fix the app code if any check fails. Run the Talk Board tests.
    - _Requirements: 5.14, 8.12, 8.13, 9.5_

- [x] 7. Add the journeys
  - [x] 7.1 Create the five journey files
    - Add `journeys/say-i-am-thirsty.json`, `journeys/say-i-need-help.json`, `journeys/change-scan-speed-and-return-home.json`, `journeys/build-and-clear-a-sentence.json` and `journeys/undo-the-last-phrase.json` exactly as in the design, each with `"app": "talk-board"` and `"maxPresses": 12`. Select only Scan_Items (no group names).
    - Press counts from the design: 5, 5, 7, 7 and 9, all within 12. Build and clear selects "I am thirsty", "I am hungry", "Clear" and expects the empty placeholder. Undo the last phrase selects "I am thirsty", "I am hungry", "Undo", "Speak" and expects spoken "I am thirsty".
    - Run the Talk Board tests.
    - _Requirements: 11.1, 11.2, 11.3, 11.4, 11.5, 11.7, 11.8, 11.9, 11.10_

  - [x] 7.2 Write a test that validates the journey files
    - Parse each file with `validateJourney`. The package root `@nevertrapped/journeys` exports only the page hook, and its `exports` map blocks deep imports, so import it by relative path: `../../../packages/journeys/src/loader/journeySchema`. Check all five names, the `app` value, `maxPresses` of 12 or less, the expected steps, and that every `select` names an item that exists in the Home or Settings tree.
    - Run the Talk Board tests.
    - _Requirements: 11.1, 11.2, 11.3, 11.4, 11.5, 11.8, 11.9, 11.10_

- [~] 8. Checkpoint - Ensure all tests pass
  - Run `npm test --workspace apps/talk-board -- --run`. Ensure all tests pass, ask the user if questions arise.

- [x] 9. Final verification
  - [x] 9.1 Run the root tests
    - Run `npm test` at the repo root.
    - If anything fails, fix the code and run again. Never weaken, skip or delete a test.
    - Report the numbers: test files passed and total, tests passed and total, per workspace (`scan-core`, `journeys`, `talk-board`).
    - _Requirements: 12.6, 12.7_

  - [x] 9.2 Build the Talk Board app
    - Run `npm run build --workspace apps/talk-board`.
    - Check that `apps/talk-board/dist/index.html` exists and uses relative asset paths. Fix the code if the build fails.
    - Report the result: exit code, the built files and their sizes.
    - _Requirements: 9.3, 9.6_

  - [x] 9.3 Run the journeys
    - Run `npm run journeys -- --app talk-board` against the fresh build.
    - If a journey fails, read the autopsy, fix the app code, rebuild with 9.2 and run again. Never edit a journey to make it pass, and never raise `maxPresses`.
    - Report the numbers: journeys passed out of 5, and presses used against `maxPresses` for each journey.
    - _Requirements: 11.6, 11.7, 11.8, 11.9, 11.10_

## Notes

- Test sub-tasks are required for this spec, so none are marked optional.
- Each task ends with a Talk Board test run. Tasks 9.1 to 9.3 are the final gate and must report real numbers from the command output.
- Never weaken, skip or delete a test or journey. Fix the code.
- This is a communication aid prototype. It makes no medical, legal or certification claim.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["2.1", "2.4", "2.7"] },
    { "id": 2, "tasks": ["2.2", "2.3", "2.5", "2.6", "2.8"] },
    { "id": 3, "tasks": ["4.1"] },
    { "id": 4, "tasks": ["4.2"] },
    { "id": 5, "tasks": ["4.3", "4.4"] },
    { "id": 6, "tasks": ["4.5"] },
    { "id": 7, "tasks": ["4.6", "4.7"] },
    { "id": 8, "tasks": ["4.8"] },
    { "id": 9, "tasks": ["4.9", "4.10"] },
    { "id": 10, "tasks": ["6.1", "6.2", "6.3"] },
    { "id": 11, "tasks": ["7.1"] },
    { "id": 12, "tasks": ["7.2"] },
    { "id": 13, "tasks": ["9.1"] },
    { "id": 14, "tasks": ["9.2"] },
    { "id": 15, "tasks": ["9.3"] }
  ]
}
```
