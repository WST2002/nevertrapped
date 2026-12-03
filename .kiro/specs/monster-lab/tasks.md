# Implementation Plan: Monster Lab

## Overview

The language is TypeScript (Vite, React, vitest, fast-check), the same stack as `apps/talk-board`. The plan first moves the Select_Logic and Failure_Decision into a browser-safe Shared_Core in `packages/journeys`, with the CLI runner using it. It then scaffolds `apps/monster-lab`, builds the monsters and the Ghost_User, builds the UI and wires it into the App, and adds the journey. The last task is a final check that reports test and journey numbers.

Test sub-tasks are optional (marked `*`). Each Correctness Property from the design is its own sub-task.

## Tasks

- [x] 1. Extract the Shared_Core in `packages/journeys`
  - [x] 1.1 Create `packages/journeys/src/shared/` and make the CLI use it
    - Add `driverContract.ts` (`SelectDriver`), `selectLogic.ts` (`runSelectStep` moved from `runner/stepRunner.ts`), `failureDecision.ts` (`decideFailureReason`, `hasRouteHome`, `FAILURE_PRECEDENCE`, moved from `runner/decideFailureReason.ts`) and `index.ts`
    - Make `ScanDriver` a type alias of `SelectDriver`; make `stepRunner.ts` and `runner/decideFailureReason.ts` thin re-exports so every existing public import path still works
    - Re-export the autopsy labels, repair hints and `buildAutopsy` from the Shared_Core index so Monster_Lab needs one import path
    - Add the `"./shared-core": "./src/shared/index.ts"` export to `packages/journeys/package.json`
    - The Shared_Core must import no Node, Playwright or Vite module, and must contain no Halloween wording
    - Run the existing `packages/journeys` tests and confirm none was edited
    - _Requirements: 4.4, 4.5, 4.6, 4.7, 4.8, 12.3, 13.8_

  - [x]* 1.2 Write unit test that the Shared_Core imports no Node, Playwright or Vite module
    - Add a source-text check over `packages/journeys/src/shared/*.ts`, in the style of the existing Node-import test in `packages/journeys`
    - _Requirements: 4.6, 13.7_

  - [x]* 1.3 Write property test for Select_Logic
    - **Property 8: Select_Logic reaches any in-budget target through wait/press/wait/press only**
    - **Validates: Requirements 4.1, 4.3**

  - [x]* 1.4 Write property test for the failure decision
    - **Property 9: Failure reason always comes from the Shared_Core decision table**
    - **Validates: Requirements 4.4**

- [x] 2. Scaffold `apps/monster-lab`
  - [x] 2.1 Create the package and base files
    - Add `package.json` (`@nevertrapped/monster-lab`, scripts `dev`, `build`, `test`, same dependencies as talk-board), `tsconfig.json`, `vite.config.ts`, `vitest.config.ts`, `index.html` and `src/main.tsx`
    - Copy (do not import) `ScreenShell.tsx`, `ScanGroupView.tsx`, `SwitchArea.tsx` and the base of `theme.css` from `apps/talk-board` into `apps/monster-lab/src`
    - Make the base theme dark only, with no light theme; scan items at least 64 px high; a `prefers-reduced-motion: reduce` block that removes animation and transitions
    - Add the sentence "Monster Lab is a communication aid prototype demo." to the page shell
    - Leave `apps/talk-board` and `apps/family-phone` untouched; run `npm install` so the workspace is linked
    - _Requirements: 9.4, 11.3, 11.4, 11.6, 11.8, 12.1, 12.2, 12.4_

- [x] 3. Implement the monsters and the Task_Copy
  - [x] 3.1 Add monster types, the control variant and the Task_Copy builder
    - `monsters/types.ts` (`MonsterId`, `VariantKind`, `MonsterDef`), `monsters/control.ts`, `taskCopy/buildTaskCopySpec.ts`
    - The Task_Copy has a "Needs" group with "I am thirsty" and an action group with "Speak"; selecting "Speak" shows the caption "I am thirsty"
    - Use no `Math.random`, current date or network
    - _Requirements: 3.5, 5.8, 9.1_

  - [x] 3.2 Implement Surprise_Popup and Hidden_Button
    - `monsters/surprisePopup.ts`: the broken variant opens a dialog with no Back and no Home item after "I am thirsty" is selected (guard with `engine.isDialogOpen()`); the fixed variant adds a Back item that closes the dialog
    - `monsters/hiddenButton.ts`: the broken variant sets `display: none` on "Speak"; the fixed variant shows it
    - Include the title, one-line description and Fix_Note for each
    - _Requirements: 1.1, 1.2, 5.1, 5.2, 5.3, 7.4, 7.5_

  - [x] 3.3 Implement Focus_Thief and Endless_List
    - `monsters/focusThief.ts`: the broken variant puts "Speak" outside every scan group and out of the tree spec; the fixed variant puts it inside the action group
    - In task 4.2 the ghost must press "More" with `runSelectStep` until "I am thirsty" is in the tree (see design.md, Endless_List)
    - `monsters/endlessList.ts`: the broken variant is a paged list (40 items in total, 5 per page, a "More" item that swaps the page via `engine.setTree`, "I am thirsty" on the last page) so reaching it costs more than 12 presses; the fixed variant splits the list into short groups with the phrase in the first group so the Task_Goal costs 12 or fewer
    - Include the title, one-line description and Fix_Note for each
    - _Requirements: 1.1, 1.2, 5.4, 5.5, 5.6, 7.6, 7.7_

  - [x] 3.4 Add the monster registry
    - `monsters/index.ts` exports `MONSTERS` (five cards in display order) with expected Failure_Reasons: Surprise_Popup "focus lost / no route back", Hidden_Button "hidden or disabled", Focus_Thief "not in any scan group", Endless_List "press budget exceeded"
    - Descriptions and Fix_Notes use plain English with no developer words
    - _Requirements: 1.1, 1.2, 5.7, 7.3, 11.7_

- [x] 4. Implement the Ghost_User
  - [x] 4.1 Implement the Task_Engine driver
    - `ghost/ghostDriver.ts`: `createGhostDriver(engine, counter)` returns a `SelectDriver` that reads the live engine, presses through `engine.press()`, throws the press-budget error before an over-budget press, and uses `performance.now()` and `setTimeout`
    - `lookup()` scans the Task_Copy container in the live DOM
    - _Requirements: 4.1, 4.2, 4.8, 3.2_

  - [x] 4.2 Implement the Ghost run
    - `ghost/ghostUser.ts`: export `createTaskEngine` (fresh engine, budget 12, `scanSpeedMs` 1000 set at the start of every run) and `runGhost(engine, homeScreenId)`
    - Select "I am thirsty", then "Speak", through the Shared_Core `runSelectStep`; on failure build the Autopsy with `buildAutopsy` from observed facts only; on an unexpected error return a trapped result with a `note`
    - Return `GhostRunResult` (`outcome`, `pressesUsed`, `pressBudget`, `autopsy`)
    - _Requirements: 4.2, 4.3, 4.4, 5.7, 6.4, 9.2, 9.3_

  - [x]* 4.3 Write unit tests for the monsters and the Ghost_User
    - One test per Monster on the broken variant: the Failure_Reason equals the expected one and no other
    - One test per Monster on the fixed variant, and one on the control: the Task_Goal finishes within 12 presses
    - One test that two runs on the same variant give the same result and press count
    - Files under `apps/monster-lab/test/monsters/` and `apps/monster-lab/test/ghostUser.test.ts`
    - _Requirements: 5.2, 5.3, 5.4, 5.5, 5.8, 7.9, 13.1, 13.2, 13.3, 13.4_

  - [x]* 4.4 Write property test for each monster's expected reason
    - **Property 10: Each Monster's Broken_Variant yields exactly its own expected reason**
    - **Validates: Requirements 5.2, 5.3, 5.4, 5.5, 5.7**

  - [x]* 4.5 Write property test for fixed and control variants
    - **Property 15: Every Fixed_Variant (and the Control_Variant) finishes within budget**
    - **Validates: Requirements 5.8, 7.9**

  - [x]* 4.6 Write property test for deterministic runs
    - **Property 16: Repeated runs on the same Variant are deterministic**
    - **Validates: Requirements 9.2**

  - [x]* 4.7 Write property test for Ghost_Speed
    - **Property 17: Ghost_Speed is enforced regardless of prior settings**
    - **Validates: Requirements 9.3**

- [x] 5. Checkpoint - Core logic works
  - Run the `packages/journeys` tests and the Monster_Lab tests written so far. Fix any failure before continuing.

- [x] 6. Build the UI and wire it together
  - [x] 6.1 Build the Task_Copy panel components
    - `components/MonsterCard.tsx` (title, description, thick outline plus the text "Chosen"), `components/GhostCursor.tsx` (ghost symbol and the text "Ghost"), `components/TaskCopyPanel.tsx` (hosts the Task_Engine tree, the cursor and "Presses: N of 12")
    - Add the Halloween styling to `theme.css`, with contrast of at least 4.5:1 for text and 3:1 for highlight outlines, and no cursor movement under reduced motion
    - _Requirements: 1.2, 1.3, 3.1, 3.3, 3.4, 11.5, 11.6, 12.1_

  - [x] 6.2 Build the result cards
    - `components/TrapReportCard.tsx`: heading "USER TRAPPED" with a symbol; one row per field present on the Autopsy; labels, reason and hint text from the Shared_Core; "Presses used" and "Press budget" shown as numbers
    - `components/EscapedCard.tsx`: heading "ESCAPED" with a symbol and "Presses used: N of 12"
    - Styles go in a separate `src/cards.css`
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.7, 8.1, 8.2, 8.3_

  - [x] 6.3 Wire `App.tsx`
    - State machine `picking`, `running`, `trapped`, `escaped`; the Lab_Engine scans the five cards, "Release the ghost user", "Show the fix", "Try another monster" and "Try again" (shown after the 60-second timeout), each group with a visible Back item
    - Messages: "Pick a monster first"; "The ghost user is trying the task" (ignore a second release); card selection resets the result card and Press_Counter
    - "Show the fix" swaps in the Fixed_Variant, shows the Fix_Note, clears the card, resets the counter and starts a new run; "Try another monster" returns to no card chosen
    - Move Lab_Engine focus to "Show the fix" when trapped
    - Space is one press with key repeat ignored and no page scroll; Switch_Area; install the Page_Hook on the Lab_Engine; pause the Lab_Engine during a run and resume it on the result
    - 60-second guard that destroys the Task_Engine and shows "The ghost user stopped. Try again." with a "Try again" action
    - Install trees with the try/catch pattern from Talk Board's `installTree`
    - _Requirements: 1.3, 1.4, 1.5, 1.6, 2.1, 2.2, 2.3, 2.4, 2.5, 3.2, 6.1, 6.6, 7.1, 7.2, 7.3, 7.8, 8.1, 8.4, 8.5, 9.5, 10.1, 10.2, 10.3, 10.4, 10.5, 10.6, 10.7, 11.1, 11.2, 11.7_

  - [x] 6.4 Add the Monster Lab journey
    - `apps/monster-lab/journeys/run-the-control-and-see-escaped.json` with `"app": "monster-lab"`, named "Run the control and see ESCAPED": select "No monster", select "Release the ghost user", expect the text "ESCAPED", with a `maxPresses` the Switch_Key can reach
    - Check how the Journey_Runner finds apps and builds `dist`, and extend its app lookup only if it does not already pick up `monster-lab`
    - _Requirements: 14.1, 14.2, 14.3, 14.4, 14.5_

- [x] 7. Write the UI tests
  - [x]* 7.1 Write unit test for Trap_Report wording
    - Check that the card has the fields and wording `renderAutopsyText` gives for the same facts
    - _Requirements: 6.2, 6.3, 13.5_

  - [x]* 7.2 Write unit test for the full flow
    - For one Monster: pick card, "Release the ghost user", USER TRAPPED, "Show the fix", ESCAPED
    - _Requirements: 13.6, 6.1, 7.2, 8.1_

  - [x]* 7.3 Write structural unit tests for the app
    - Five cards with titles and descriptions; "Pick a monster first"; release label and in-progress text; ghost cursor text; caption on "Speak"; focus on "Show the fix"; "Try another monster"; No_Monster never shows USER TRAPPED; 60-second timeout message; Space does not scroll; Page_Hook installed; disclaimer sentence; dark theme only; reduced-motion CSS; no horizontal scroll at the Small_Viewport and Large_Viewport
    - _Requirements: 1.1, 1.2, 1.5, 2.1, 2.3, 2.4, 3.4, 3.5, 6.6, 7.1, 8.4, 8.5, 9.5, 10.4, 10.5, 11.1, 11.2, 11.4, 11.6, 11.8_

  - [x]* 7.4 Write source-text unit tests for separation rules
    - Halloween wording appears only under `apps/monster-lab` and not in the Shared_Core; no file in `apps/monster-lab` imports from `apps/talk-board`; no `Math.random`, date or network use in `apps/monster-lab/src`
    - _Requirements: 9.1, 12.1, 12.3, 12.4_

  - [x]* 7.5 Write unit test for the journey file
    - Check name, `"app": "monster-lab"`, the steps and `maxPresses`
    - _Requirements: 14.1, 14.2, 14.3_

  - [x]* 7.6 Write property test for card marking
    - **Property 1: Choosing a card marks only that card**
    - **Validates: Requirements 1.3**

  - [x]* 7.7 Write property test for the shown Variant
    - **Property 2: Chosen card determines the shown Variant**
    - **Validates: Requirements 1.4**

  - [x]* 7.8 Write property test for run-state reset
    - **Property 3: Choosing a new card resets run state**
    - **Validates: Requirements 1.6, 2.5, 7.8**

  - [x]* 7.9 Write property test for a single run per release
    - **Property 4: Release starts exactly one run against the shown Variant**
    - **Validates: Requirements 2.2, 2.4**

  - [x]* 7.10 Write property test for the press counter step
    - **Property 5: Every press increases the counter by exactly one**
    - **Validates: Requirements 3.2**

  - [x]* 7.11 Write property test for the press counter text
    - **Property 6: Press counter text format holds for every value**
    - **Validates: Requirements 3.3**

  - [x]* 7.12 Write property test for the Ghost_Cursor
    - **Property 7: Ghost_Cursor tracks the Task_Engine's highlight**
    - **Validates: Requirements 3.1**

  - [x]* 7.13 Write property test for result cards
    - **Property 11: USER_TRAPPED_Card appears for every failing outcome**
    - **Validates: Requirements 6.1, 8.1**

  - [x]* 7.14 Write property test for Trap_Report fields
    - **Property 12: Trap_Report shows exactly its observed facts, in plain English, Reason first**
    - **Validates: Requirements 6.2, 6.3, 6.4**

  - [x]* 7.15 Write property test for displayed press numbers
    - **Property 13: Displayed press numbers always match engine counters**
    - **Validates: Requirements 6.5, 8.2**

  - [x]* 7.16 Write property test for "Show the fix"
    - **Property 14: "Show the fix" swaps only the chosen Monster's own Fixed_Variant**
    - **Validates: Requirements 7.2, 7.3, 7.4, 7.5, 7.6, 7.7**

  - [x]* 7.17 Write property test for Switch_Key handling
    - **Property 18: Lab_Engine key handling matches scan-core's own press contract**
    - **Validates: Requirements 10.3**

  - [x]* 7.18 Write property test for Switch_Area taps
    - **Property 19: Switch_Area taps register one press each**
    - **Validates: Requirements 10.6**

  - [x]* 7.19 Write property test for continuous Lab_Engine scanning
    - **Property 20: Lab_Engine waits during a Ghost_Run, and the run always ends by itself**
    - **Validates: Requirements 10.7**

  - [x]* 7.20 Write property test for Scan_Item size
    - **Property 21: Every Scan_Item meets the minimum size**
    - **Validates: Requirements 11.3**

  - [x]* 7.21 Write property test for theme contrast
    - **Property 22: Theme colour pairs meet contrast minimums**
    - **Validates: Requirements 11.5**

  - [x]* 7.22 Write property test for plain wording
    - **Property 23: No developer jargon reaches the visitor**
    - **Validates: Requirements 11.7**

- [x] 8. Final checkpoint - Typecheck, tests, build and journeys
  - Run each step below from the repository root and record the exact numbers. Fix any failure and rerun that step before moving on.
  - Run `npx tsc --noEmit -p <workspace>` for every workspace (`packages/scan-core`, `packages/journeys`, `apps/talk-board`, `apps/family-phone`, `apps/monster-lab`, plus any other workspace in `packages/*` and `apps/*`) and confirm zero errors
  - Run the app tests with `npm test` (vitest in `--run` mode for every workspace, then the root script tests). Report tests passed, failed and skipped for `apps/monster-lab`, `packages/scan-core`, `packages/journeys`, `apps/talk-board` and `apps/family-phone`. Confirm no existing test was changed, skipped or deleted
  - Run `npm run build --workspace @nevertrapped/monster-lab` (`vite build`) and confirm it succeeds and `apps/monster-lab/dist` exists. Build the other apps too, since the Journey_Runner needs their `dist` folders
  - Run `npm run journeys` and report the number of journeys passed out of the total, including the Monster Lab journey
  - End with a report that states, for each run, the number of tests passed and the number of journeys passed
  - _Requirements: 13.8, 14.4, 15.1, 15.2, 15.3, 15.4, 15.5_

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP.
- Each task references specific requirements for traceability.
- Property tests use `fast-check` with at least 100 iterations and carry the tag "Feature: monster-lab, Property N".
- Properties 8 and 9 live in `packages/journeys/test/`; all other properties live in `apps/monster-lab/test/properties/`.
- Existing tests must not be edited, skipped or deleted.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "2.1"] },
    { "id": 1, "tasks": ["1.2", "1.3", "1.4", "3.1"] },
    { "id": 2, "tasks": ["3.2", "3.3", "4.1"] },
    { "id": 3, "tasks": ["3.4", "4.2"] },
    { "id": 4, "tasks": ["4.3", "4.4", "4.5", "4.6", "4.7", "6.1", "6.2"] },
    { "id": 5, "tasks": ["6.3"] },
    { "id": 6, "tasks": ["6.4", "7.1", "7.2", "7.3", "7.4", "7.6", "7.7", "7.8", "7.9", "7.10", "7.11", "7.12", "7.13", "7.14", "7.15", "7.16", "7.17", "7.18", "7.19", "7.20", "7.21", "7.22"] },
    { "id": 7, "tasks": ["7.5"] }
  ]
}
```
