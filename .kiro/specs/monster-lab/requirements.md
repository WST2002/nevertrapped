# Requirements Document

## Introduction

Monster Lab is a demo app in the NeverTrapped repository. It shows a visitor, in about a minute, what happens when a screen traps a person who can press only one switch, and how a small code change frees them.

The visitor picks a monster card. Each monster is one trap placed into a small copy of the Talk Board task "Say I am thirsty". The visitor then releases the Ghost_User, a simulated one-switch user. The Ghost_User presses the switch at a fixed fast speed and drives the real Scan_Engine from `@nevertrapped/scan-core`, with a visible cursor and a press counter. When the Ghost_User gets stuck, the app shows a big "USER TRAPPED" card with a Trap_Report. The visitor then taps "Show the fix", which swaps in the fixed variant with a one-line explanation of the code change. The Ghost_User runs again, finishes, and the app shows an "ESCAPED" card with the presses used.

Monster Lab lives in `apps/monster-lab` as the package `@nevertrapped/monster-lab`. It uses Vite, React and TypeScript, and is a static site with no server, no login and no database. No `packages/ui-theme` exists, so Monster Lab reuses the styles and layout conventions of `apps/talk-board` (`theme.css`, `ScreenShell`, `ScanGroupView`, `SwitchArea`) by copying them into the app. Halloween styling (ghost, monster names, dark theme) appears only in Monster Lab, never in Talk Board, Family Phone or the shared packages.

The decision logic that the CLI journey runner uses to pick a select path and to name a failure reason moves into shared, browser-safe code in `@nevertrapped/journeys`. The CLI runner and the in-page Ghost_User both use it, so the page and the CLI always give the same reason for the same facts. All existing tests and journeys stay green.

Monster Lab is a communication aid prototype demo. It makes no medical, legal or certification claim.

## Glossary

- **Monster_Lab**: The web app in `apps/monster-lab`.
- **Talk_Board**: The existing app in `apps/talk-board`.
- **Scan_Engine**: The one-switch engine from `@nevertrapped/scan-core`. It moves the highlight and turns presses into selections.
- **Lab_Engine**: The Scan_Engine instance that scans the Monster_Lab controls (monster cards, release, fix and reset actions). A visitor or the journey runner drives it with the Switch_Key.
- **Task_Engine**: A second Scan_Engine instance that scans the Task_Copy. Only the Ghost_User presses it.
- **Switch_Key**: The Space key. One keydown counts as one press.
- **Task_Copy**: The small copy of the Talk Board "Say I am thirsty" task shown inside Monster_Lab. It has a phrase group "Needs" with the phrase "I am thirsty", and an action group with the item "Speak".
- **Task_Goal**: The Ghost_User selects "I am thirsty", then selects "Speak", and the Task_Copy then shows the spoken text "I am thirsty".
- **Monster**: One trap variant of the Task_Copy. There are four: Surprise_Popup, Hidden_Button, Focus_Thief and Endless_List.
- **No_Monster**: The control run. The Task_Copy has no trap.
- **Variant**: One build of the Task_Copy. Each Monster has a Broken_Variant and a Fixed_Variant. No_Monster has one Variant, the Control_Variant.
- **Broken_Variant**: The Variant that contains the trap.
- **Fixed_Variant**: The Variant that has the code change applied.
- **Control_Variant**: The Task_Copy without any trap.
- **Surprise_Popup**: The Monster whose Broken_Variant opens a dialog without a Back item after the first phrase is selected. Its expected Failure_Reason is "focus lost / no route back".
- **Hidden_Button**: The Monster whose Broken_Variant sets the "Speak" item to `display: none`. Its expected Failure_Reason is "hidden or disabled".
- **Focus_Thief**: The Monster whose Broken_Variant puts the "Speak" item outside every Scan_Group. Its expected Failure_Reason is "not in any scan group".
- **Endless_List**: The Monster whose Broken_Variant holds 40 items in the "Needs" list, shown a few per page with a "More" item first on each page, so "I am thirsty" cannot be reached within the Press_Budget. Its expected Failure_Reason is "press budget exceeded".
- **Monster_Card**: A selectable card in Monster_Lab that shows a Monster name and a one-line plain-English description. There are five cards: the four Monsters and No_Monster.
- **Ghost_User**: The simulated one-switch user inside Monster_Lab. It sends presses to the Task_Engine.
- **Ghost_Cursor**: The visible marker that shows which group or item the Ghost_User is about to press, or has just pressed. It is the Task_Engine's highlight box, drawn dashed in the ghost colour with a label; there is no second marker beside it.
- **Press_Counter**: The visible text "Presses: N of B", where N is the presses sent so far and B is the Press_Budget.
- **Press_Budget**: The most presses the Ghost_User may use for the Task_Goal. It is 12, the same as the Talk_Board journey "Say I am thirsty".
- **Ghost_Speed**: The fixed scan speed of the Task_Engine during a run. It is 1000 ms per highlight, slow enough for a visitor to follow. Before each press the Ghost_User lets the highlight stay 0.7 seconds on the control, like a person reacting, and it stays on its last moment for 1.5 seconds before the run ends.
- **Ghost_Run**: One run of the Ghost_User against one Variant, from the first press until the Ghost_User finishes or gets stuck.
- **Select_Logic**: The pure, browser-safe decision code that, from a tree snapshot and a target name, decides whether to wait, press, or stop. It is the same logic as the select step of the journey runner: wait for the target's group highlight, press, wait for the target item highlight, press.
- **Failure_Reason**: One of the four values "not in any scan group", "hidden or disabled", "focus lost / no route back", "press budget exceeded", as defined in `packages/journeys`.
- **Failure_Decision**: The pure function `decideFailureReason` and its precedence table, which gives exactly one Failure_Reason from the facts.
- **Shared_Core**: The browser-safe module in `@nevertrapped/journeys` that holds the Select_Logic, the Failure_Decision, the repair hints and the Trap_Report text labels. It has no import of Node, Playwright or Vite.
- **Journey_Runner**: The CLI runner in `packages/journeys`, started with `npm run journeys`.
- **Trap_Report**: The set of facts shown on the USER_TRAPPED_Card, built from real Ghost_Run evidence only: reason, step, a plain-English hint, presses used against Press_Budget, target, and, under a small "Details" line, screen, last highlighted group, last highlighted item and journey. It holds the same facts as the CLI output, with plain names for screens, groups and items instead of ids.
- **USER_TRAPPED_Card**: The large card headed "USER TRAPPED" that shows the Trap_Report.
- **ESCAPED_Card**: The large card headed "ESCAPED" that shows the presses used and the Press_Budget.
- **Fix_Note**: The one-line plain-English explanation of the code change that turns a Broken_Variant into its Fixed_Variant.
- **Seed**: The fixed number that Monster_Lab uses wherever a value could otherwise vary, so that every Ghost_Run of the same Variant gives the same result.
- **Small_Viewport**: A viewport 390 px wide and 844 px high.
- **Large_Viewport**: A viewport 1440 px wide and 900 px high.
- **Page_Hook**: The `window.__neverTrapped` object that the Journey_Runner reads. In Monster_Lab it points at the Lab_Engine.

## Requirements

### Requirement 1: Pick a monster

**User Story:** As a visitor, I want to pick one of five monster cards, so that I can choose which trap to see.

#### Acceptance Criteria

1. THE Monster_Lab SHALL show five Monster_Cards named "Surprise popup", "Hidden button", "Focus thief", "Endless list" and "No monster".
2. THE Monster_Lab SHALL show on each Monster_Card a one-line plain-English description of what that Monster does to the Task_Copy.
3. WHEN the visitor selects a Monster_Card, THE Monster_Lab SHALL mark that card as chosen with a thick outline and the text "Chosen", and SHALL clear the mark from every other card.
4. WHEN the visitor selects a Monster_Card, THE Monster_Lab SHALL show the Broken_Variant of that Monster in the Task_Copy, or the Control_Variant for No_Monster, in its start state.
5. WHILE no Monster_Card is chosen, THE Monster_Lab SHALL show the message "Pick a monster first" next to the release action.
6. WHEN the visitor selects a different Monster_Card after a Ghost_Run, THE Monster_Lab SHALL remove the USER_TRAPPED_Card or ESCAPED_Card, reset the Press_Counter to 0, and show the Broken_Variant of the newly chosen Monster.
7. WHEN the visitor selects a Monster_Card, THE Monster_Lab SHALL move the Lab_Engine highlight on to "Release the ghost user".

### Requirement 2: Release the ghost user

**User Story:** As a visitor, I want to release the ghost user with one action, so that I can watch it try the task.

#### Acceptance Criteria

1. THE Monster_Lab SHALL show a release action labelled "Release the ghost user".
2. WHEN the visitor selects "Release the ghost user" while a Monster_Card is chosen, THE Monster_Lab SHALL start one Ghost_Run against the shown Variant.
3. IF the visitor selects "Release the ghost user" while no Monster_Card is chosen, THEN THE Monster_Lab SHALL keep the app unchanged and show the message "Pick a monster first".
4. WHILE a Ghost_Run is in progress, THE Monster_Lab SHALL ignore a second selection of "Release the ghost user", and SHALL show the text "The ghost user is trying the task".
5. WHEN a Ghost_Run starts, THE Monster_Lab SHALL set the Press_Counter to 0 and remove any earlier USER_TRAPPED_Card or ESCAPED_Card.

### Requirement 3: Ghost cursor and press counter

**User Story:** As a visitor, I want to see the ghost user's cursor and press counter, so that I can follow what it does.

#### Acceptance Criteria

1. WHILE a Ghost_Run is in progress, THE Monster_Lab SHALL show the Ghost_Cursor on the group or item that the Task_Engine highlights.
2. WHEN the Ghost_User sends a press to the Task_Engine, THE Monster_Lab SHALL increase the Press_Counter by 1 within 100 ms.
3. THE Monster_Lab SHALL show the Press_Counter in the form "Presses: N of 12" at all times on the Task_Copy panel.
4. THE Monster_Lab SHALL mark the Ghost_Cursor with a label holding a ghost symbol and the text "Ghost user", so that the cursor is identifiable without colour.
5. WHEN a press selects the "Speak" item, THE Task_Copy SHALL show the spoken text "I am thirsty" in a caption.
6. WHILE a Ghost_Run is in progress, THE Monster_Lab SHALL hide the Lab_Engine highlight, so that only the Ghost_Cursor moves, and SHALL show it again when the run ends.

### Requirement 4: Real engine and shared select logic

**User Story:** As a maintainer, I want the ghost to use the real scan engine and the same select logic as the CLI runner, so that what the page shows is what the guard would report.

#### Acceptance Criteria

1. THE Ghost_User SHALL send every press to the Task_Engine through the same press entry point that a Switch_Key keydown uses.
2. THE Task_Engine SHALL be created with a Press_Budget of 12 and a scan speed of Ghost_Speed.
3. WHEN the Ghost_User selects a target, THE Ghost_User SHALL use the Select_Logic from the Shared_Core: wait for the group of the target to be highlighted, press, wait for the target item to be highlighted, press.
4. WHEN the Ghost_User cannot continue the Select_Logic, THE Ghost_User SHALL take the Failure_Reason from the Failure_Decision in the Shared_Core.
5. THE Journey_Runner SHALL use the Select_Logic and the Failure_Decision from the Shared_Core, with no second copy of either in `packages/journeys` or `apps/monster-lab`.
6. THE Shared_Core SHALL import no Node module, no Playwright module and no Vite module, so that a browser bundle can include it.
7. WHEN the Select_Logic or the Failure_Decision moves into the Shared_Core, THE `packages/journeys` package SHALL keep every existing public import path working, so that every existing test in `packages/journeys` passes without being changed.
8. THE Select_Logic SHALL take the time source, the press action and the tree reader as inputs, so that the Journey_Runner can supply a Playwright page and Monster_Lab can supply the Task_Engine.

### Requirement 5: Four monsters and a control

**User Story:** As a visitor, I want each monster to trap the ghost in its own way, so that I can see the four classic traps.

#### Acceptance Criteria

1. WHEN the Ghost_User selects "I am thirsty" in the Surprise_Popup Broken_Variant, THE Task_Copy SHALL open a dialog that has no Back item and no Home item.
2. WHEN the Surprise_Popup dialog is open, THE Ghost_Run SHALL end with the Failure_Reason "focus lost / no route back" for the target "Speak".
3. WHEN a Ghost_Run starts on the Hidden_Button Broken_Variant, THE Task_Copy SHALL hold the "Speak" item in the Scan_Group with `display: none` set, and the Ghost_Run SHALL end with the Failure_Reason "hidden or disabled" for the target "Speak".
4. WHEN a Ghost_Run starts on the Focus_Thief Broken_Variant, THE Task_Copy SHALL place the "Speak" control on the page outside every Scan_Group, and the Ghost_Run SHALL end with the Failure_Reason "not in any scan group" for the target "Speak".
5. WHEN a Ghost_Run starts on the Endless_List Broken_Variant, THE Task_Copy SHALL hold 40 items in the "Needs" list, shown a few per page with a "More" item that shows the next page, and the Ghost_Run SHALL end with the Failure_Reason "press budget exceeded" for the target "I am thirsty".
6. THE Endless_List Broken_Variant SHALL place "I am thirsty" on the last page, and each press needed to select "More" SHALL count against the Press_Budget, so that the presses needed to reach "I am thirsty" exceed 12.
7. WHEN a Ghost_Run ends on a Broken_Variant, THE Ghost_Run SHALL end with exactly one Failure_Reason, and that Failure_Reason SHALL be the expected Failure_Reason of that Monster.
8. WHEN a Ghost_Run ends on the Control_Variant, THE Ghost_Run SHALL finish the Task_Goal within 12 presses.

### Requirement 6: USER TRAPPED card

**User Story:** As a visitor, I want a big "USER TRAPPED" card when the ghost gets stuck, so that I understand at once what went wrong.

#### Acceptance Criteria

1. WHEN a Ghost_Run ends with a Failure_Reason, THE Monster_Lab SHALL show the USER_TRAPPED_Card with the heading "USER TRAPPED".
2. THE USER_TRAPPED_Card SHALL show the Trap_Report rows in this order: Reason, Step, Hint, Presses (as "N of 12"), Target, and, when the Ghost_User got stuck on a control on the way to the Target, Stuck on; then, under a small "Details" line, Check, Screen, Last highlighted group, Last highlighted item and Journey. It SHALL show screens, groups and items by plain names (for example "Phrase screen", "Phrase list", "Popup", and the button text of an item), not by ids.
3. THE USER_TRAPPED_Card SHALL take its field labels from the Shared_Core. Its Reason row SHALL say the Failure_Reason in plain English: "The popup has no way back" (focus lost / no route back), "The scan never lands on the button" (not in any scan group), "The button is switched off" (hidden or disabled), "Too many presses needed" (press budget exceeded). The Failure_Reason text from the Shared_Core SHALL stay on the card as the first Details row, "Check", so it matches the CLI output. The card SHALL show a plain-English Hint per Failure_Reason with no developer or API names, for example "Add a Back button to the popup that returns to the phrase list."
4. THE Monster_Lab SHALL fill each Trap_Report field only from facts observed during the Ghost_Run, and SHALL omit a field that was not observed.
5. THE USER_TRAPPED_Card SHALL show the Press_Budget as the number 12 and the presses used as the number of presses the Ghost_User sent.
6. WHEN the USER_TRAPPED_Card appears, THE Monster_Lab SHALL move the Lab_Engine focus to the "Show the fix" item, and SHALL keep the card heading and the next action on screen until the visitor presses the switch.
7. THE USER_TRAPPED_Card SHALL convey the trapped state with the heading text and a symbol, not with colour alone.
8. WHILE the viewport is the Small_Viewport, THE Monster_Lab SHALL show the Reason row together with the next action, without scrolling, as soon as the USER_TRAPPED_Card appears.

### Requirement 7: Show the fix

**User Story:** As a visitor, I want to apply the fix and see a plain explanation, so that I learn what code change frees the user.

#### Acceptance Criteria

1. WHILE the USER_TRAPPED_Card is shown, THE Monster_Lab SHALL show an action labelled "Show the fix".
2. WHEN the visitor selects "Show the fix", THE Monster_Lab SHALL replace the Broken_Variant with the Fixed_Variant of the same Monster in the Task_Copy.
3. WHEN the visitor selects "Show the fix", THE Monster_Lab SHALL show the Fix_Note of that Monster as one line of plain English.
4. THE Fix_Note of Surprise_Popup SHALL say that the dialog now has a Back item that returns to the phrase list.
5. THE Fix_Note of Hidden_Button SHALL say that the Speak button is now shown instead of hidden.
6. THE Fix_Note of Focus_Thief SHALL say that the Speak button now sits inside a scan group.
7. THE Fix_Note of Endless_List SHALL say that the long list is now split into short groups so that the phrase is reached in fewer presses.
8. WHEN the visitor selects "Show the fix", THE Monster_Lab SHALL remove the USER_TRAPPED_Card, set the Press_Counter to 0, and start a new Ghost_Run on the Fixed_Variant.
9. WHEN a Ghost_Run on a Fixed_Variant ends, THE Ghost_Run SHALL finish the Task_Goal within 12 presses.

### Requirement 8: ESCAPED card

**User Story:** As a visitor, I want a big "ESCAPED" card when the ghost finishes, so that I see the happy ending.

#### Acceptance Criteria

1. WHEN a Ghost_Run finishes the Task_Goal, THE Monster_Lab SHALL show the ESCAPED_Card with the heading "ESCAPED".
2. THE ESCAPED_Card SHALL show the text "Presses used: N of 12", where N is the number of presses the Ghost_User sent. After a No_Monster run it SHALL also show the line "Nothing blocked the ghost user."
3. THE ESCAPED_Card SHALL convey the escaped state with the heading text and a symbol, not with colour alone.
4. WHEN the ESCAPED_Card appears, THE Monster_Lab SHALL show an action labelled "Try another monster" with the Lab_Engine focus on it, and SHALL keep the card heading and that action on screen until the visitor presses the switch. Selecting it returns the app to the state of Requirement 1 with no Monster_Card chosen, and the scan starts on the Monsters group.
5. WHEN the visitor selects No_Monster and releases the Ghost_User, THE Monster_Lab SHALL show the ESCAPED_Card without showing the USER_TRAPPED_Card.

### Requirement 9: Repeatable runs

**User Story:** As a visitor, I want every run to look the same each time, so that a demo never surprises me.

#### Acceptance Criteria

1. THE Monster_Lab SHALL produce no value from `Math.random`, the current date or the network in any Variant or Ghost_Run.
2. WHEN a Ghost_Run is repeated on the same Variant in a fresh page load, THE Monster_Lab SHALL end with the same Failure_Reason, or the same finish, and the same number of presses used.
3. THE Monster_Lab SHALL set the Task_Engine scan speed to Ghost_Speed at the start of every Ghost_Run, regardless of any saved setting.
4. THE Monster_Lab SHALL work with no server, so that it runs from the static files in `apps/monster-lab/dist`.
5. IF a Ghost_Run does not end within 60 seconds, THEN THE Monster_Lab SHALL stop the Ghost_User and show the message "The ghost user stopped. Try again." with an action "Try again".

### Requirement 10: One-switch Monster Lab

**User Story:** As a person who can press only one switch, I want to operate Monster Lab with one key, so that the demo is itself free of traps.

#### Acceptance Criteria

1. THE Monster_Lab SHALL make every Monster_Card, "Release the ghost user", "Show the fix", "Try another monster" and "Try again" a Scan_Item inside a Scan_Group of the Lab_Engine.
2. THE Monster_Lab SHALL give every Scan_Group of the Lab_Engine a visible Back item.
3. WHEN the visitor presses the Switch_Key, THE Monster_Lab SHALL treat the keydown as one press of the Lab_Engine, and SHALL ignore key repeat.
4. WHEN the visitor presses Space, THE Monster_Lab SHALL keep the page from scrolling.
5. THE Monster_Lab SHALL install the Page_Hook on the Lab_Engine, so that the Journey_Runner can read it.
6. THE Monster_Lab SHALL show a Switch_Area that counts a tap or click as one press of the Lab_Engine, as Talk_Board does.
7. WHILE a Ghost_Run is in progress, THE Monster_Lab SHALL keep the Lab_Engine paused and SHALL ignore presses, so that a press can never cancel the run. Every Ghost_Run ends by itself (finish, trap, or the 60-second stop of 9.5), and THE Monster_Lab SHALL resume the Lab_Engine scanning when it ends.
8. THE Switch_Area SHALL say "Press Space or tap here" on a device with a fine pointer and "Tap here" on a touch device, SHALL add "to start" while the Lab_Engine is paused, and SHALL ask the visitor to wait while a Ghost_Run is in progress.

### Requirement 11: Fits phone and desktop

**User Story:** As a visitor on a phone or a desktop, I want the app to fit my screen, so that I can read everything.

#### Acceptance Criteria

1. WHILE the viewport is the Small_Viewport, THE Monster_Lab SHALL show every Monster_Card, the Task_Copy, the Press_Counter and the result card without horizontal scrolling.
2. WHILE the viewport is the Large_Viewport, THE Monster_Lab SHALL show every Monster_Card, the Task_Copy, the Press_Counter and the result card without horizontal scrolling.
3. THE Monster_Lab SHALL size each Scan_Item at least 64 px high.
4. THE Monster_Lab SHALL use the dark theme only, with no light theme.
5. THE Monster_Lab SHALL give every text and its background a contrast ratio of at least 4.5:1, and every highlight outline and its background a contrast ratio of at least 3:1.
6. WHERE the visitor's system sets `prefers-reduced-motion: reduce`, THE Monster_Lab SHALL show no animation or transition, and SHALL move the Ghost_Cursor from one target to the next without movement.
7. THE Monster_Lab SHALL write all visible text in plain English, in short sentences, with no developer words such as "ScanItem", "ScanGroup", "invariant" or "property-based". The Trap_Report field labels from the Shared_Core are the one exception.
9. THE Monster_Lab SHALL show, under the title, the line "The ghost user tries to say 'I am thirsty'. If it gets stuck, you see why, then the fix." Its how-to line SHALL say "Press Space, or tap the yellow bar, when the white box is on what you want." on a device with a fine pointer and "Tap the yellow bar when the white box is on what you want." on a touch device.
10. WHILE the viewport is the Large_Viewport, THE Monster_Lab SHALL show "Release the ghost user" on the first screen without scrolling.
8. THE Monster_Lab SHALL show the sentence "Monster Lab is a communication aid prototype demo." on the page.

### Requirement 12: Halloween kept inside the app

**User Story:** As a maintainer, I want Halloween styling kept inside Monster Lab, so that the other apps and the shared packages stay calm and plain.

#### Acceptance Criteria

1. THE Monster_Lab SHALL hold all ghost, monster and Halloween styling and wording inside `apps/monster-lab`.
2. THE Monster_Lab SHALL leave the files of `apps/talk-board` and `apps/family-phone` unchanged in behaviour and in styling.
3. THE Shared_Core SHALL contain no Halloween wording.
4. THE Monster_Lab SHALL copy the Talk_Board styles it needs into `apps/monster-lab` and SHALL NOT import any file from `apps/talk-board`.

### Requirement 13: Monster tests

**User Story:** As a maintainer, I want tests that prove each monster gives its own reason, so that the demo stays honest.

#### Acceptance Criteria

1. THE Monster_Lab test suite SHALL include one unit test for each of the four Monsters that runs the Ghost_User on the Broken_Variant and checks that the Failure_Reason equals that Monster's expected Failure_Reason, and equals no other Failure_Reason.
2. THE Monster_Lab test suite SHALL include one unit test for each of the four Monsters that runs the Ghost_User on the Fixed_Variant and checks that the Task_Goal finishes within 12 presses.
3. THE Monster_Lab test suite SHALL include a unit test that runs the Ghost_User on the Control_Variant and checks that the Task_Goal finishes within 12 presses.
4. THE Monster_Lab test suite SHALL include a unit test that checks that two Ghost_Runs on the same Variant give the same Failure_Reason or finish, and the same number of presses.
5. THE Monster_Lab test suite SHALL include a unit test that checks that the Trap_Report on the USER_TRAPPED_Card holds every fact that `renderAutopsyText` gives for the same facts (App and Step number left out, Press budget shown inside Presses), with the same Reason, Target and press numbers.
6. THE Monster_Lab test suite SHALL include a unit test for the flow from a Monster_Card to "Release the ghost user", USER TRAPPED, "Show the fix" and ESCAPED, for one Monster.
7. THE `packages/journeys` test suite SHALL include a unit test for the Shared_Core that checks that it has no import of Node, Playwright or Vite.
8. THE Monster_Lab SHALL keep every existing test in the repository, and no existing test SHALL be changed to weaken it, skipped or deleted.

### Requirement 14: Monster Lab journey

**User Story:** As a maintainer, I want a journey for Monster Lab, so that the guard checks the demo itself.

#### Acceptance Criteria

1. THE Monster_Lab SHALL include a journey file named "Run the control and see ESCAPED" in `apps/monster-lab/journeys`, with `"app": "monster-lab"`.
2. THE journey "Run the control and see ESCAPED" SHALL select "No monster", select "Release the ghost user", follow the run by expecting the text "The ghost user is trying the task" and each Press_Counter value "Presses: 1 of 12" to "Presses: 4 of 12", and expect the text "ESCAPED". (Each expect step waits at most 3 seconds, and a run at Ghost_Speed takes longer than that.)
3. THE journey "Run the control and see ESCAPED" SHALL use a `maxPresses` value that the Journey_Runner reaches with the Switch_Key only.
4. WHEN `npm run journeys` runs, THE Journey_Runner SHALL run the Monster_Lab journey together with the existing journeys of Talk_Board and Family_Phone, and every journey SHALL pass.
5. IF `apps/monster-lab/dist` does not exist, THEN THE Journey_Runner SHALL report the Monster_Lab journey as failed with the existing "app is not built" note.

### Requirement 15: Final checks

**User Story:** As a maintainer, I want a final check with reported numbers, so that I know the work is done and nothing else broke.

#### Acceptance Criteria

1. WHEN the work is complete, THE maintainer SHALL run the TypeScript check for every workspace and see no error.
2. WHEN the work is complete, THE maintainer SHALL run the Monster_Lab tests and the existing tests of `packages/scan-core`, `packages/journeys`, `apps/talk-board` and `apps/family-phone`, and see every test pass.
3. WHEN the work is complete, THE maintainer SHALL run `vite build` for `apps/monster-lab` and see the build succeed.
4. WHEN the work is complete, THE maintainer SHALL run `npm run journeys` and see every journey pass.
5. WHEN the work is complete, THE final report SHALL state the number of tests passed and the number of journeys passed for each run.
